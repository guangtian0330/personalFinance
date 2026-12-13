import {
  type CurrencyCode,
  type GoalState,
  reservationEvents,
  type ReservationEvent,
} from '@finpath/core';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { FundingPlanWorkspaceSnapshot, ReservationRepository } from './repository.js';
import { allocationEvents } from './schema.js';

export function createReservationRepository(
  db: PersistenceDatabase,
  atomicSingle = false,
): ReservationRepository {
  async function read(predicate: ReturnType<typeof and>): Promise<ReservationEvent[]> {
    const rows = await db
      .select({
        groupId: allocationEvents.groupId,
        ordinal: allocationEvents.ordinal,
        accountId: allocationEvents.accountId,
        goalId: allocationEvents.goalId,
        actorId: allocationEvents.actorId,
        action: allocationEvents.action,
        at: allocationEvents.at,
        currency: allocationEvents.currency,
        amountMinor: sql<string>`CAST(${allocationEvents.amountMinor} AS TEXT)`,
      })
      .from(allocationEvents)
      .where(predicate)
      .orderBy(
        asc(allocationEvents.at),
        asc(allocationEvents.groupId),
        asc(allocationEvents.ordinal),
      );
    return rows.map(({ ordinal, currency, amountMinor, ...row }) => ({
      ...row,
      ordinal: Number(ordinal),
      amount: { currency, amountMinor: BigInt(amountMinor) },
    }));
  }

  return {
    async fundingPlanSnapshot(workspaceId, currency, asOf) {
      // A single statement supplies every workspace fact from the same SQLite snapshot.
      const [{ token } = { token: '[]' }] = await db.all<{ token: string }>(sql`
        SELECT (${fundingSnapshotToken(workspaceId, currency, asOf)}) AS token
      `);
      const rows = JSON.parse(token) as [
        'goal' | 'liquid' | 'reserved',
        string,
        string,
        GoalState,
        string,
        string | null,
        CurrencyCode,
        string | null,
      ][];
      const goals: FundingPlanWorkspaceSnapshot['goals'][number][] = [];
      const availableByAccount = new Map<string, bigint>();
      const reservedByGoal = new Map<string, bigint>();
      for (const [kind, id, amount, state, version, deadline, currency, createdAt] of rows) {
        if (kind === 'goal') {
          goals.push({
            id,
            state,
            version: Number(version),
            deadline,
            currency,
            createdAt,
            targetMinor: BigInt(amount),
          });
          continue;
        }
        const balances = kind === 'liquid' ? availableByAccount : reservedByGoal;
        balances.set(id, (balances.get(id) ?? 0n) + BigInt(amount));
      }
      return { goals, availableByAccount, reservedByGoal, token };
    },
    async available(workspaceId, accountId) {
      const rows = await db.all<{ value: string }>(sql`
        SELECT CAST(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END AS TEXT) AS value
        FROM postings WHERE workspace_id = ${workspaceId} AND account_id = ${accountId}
        UNION ALL
        SELECT CAST(CASE action WHEN 'release' THEN amount_minor ELSE -amount_minor END AS TEXT) AS value
        FROM allocation_events WHERE workspace_id = ${workspaceId} AND source_account_id = ${accountId}
      `);
      return rows.reduce((total, row) => total + BigInt(row.value), 0n);
    },
    history(workspaceId, accountId) {
      return read(
        and(
          eq(allocationEvents.workspaceId, workspaceId),
          eq(allocationEvents.accountId, accountId),
        ),
      );
    },
    async commit(workspaceId, actorId, request) {
      const events = reservationEvents(actorId, request);
      const getGroup = () =>
        read(
          and(
            eq(allocationEvents.workspaceId, workspaceId),
            eq(allocationEvents.groupId, request.groupId),
            sql`EXISTS (
              SELECT 1 FROM memberships WHERE workspace_id = ${workspaceId}
                AND user_id = ${actorId} AND status = 'active' AND role IN ('owner', 'editor')
            )`,
          ),
        );
      const saved = await getGroup();
      if (saved.length) return assertSameEvents(saved, events);
      const queries = events.map(({ amount, ...event }) =>
        db.insert(allocationEvents).values({
          ...event,
          workspaceId,
          currency: amount.currency,
          amountMinor: amount.amountMinor,
        }),
      );
      try {
        const [first, second] = queries;
        if (!first) throw new RangeError('Reservation requires at least one event');
        if (second) await db.batch([first, second]);
        else if (atomicSingle) await db.batch([first]);
        else await first.run();
      } catch (error) {
        const raced = await getGroup();
        if (raced.length) return assertSameEvents(raced, events);
        throw error;
      }
      return events;
    },
  };
}

function assertSameEvents(saved: ReservationEvent[], expected: ReservationEvent[]) {
  const matches =
    saved.length === expected.length &&
    saved.every((event, index) => {
      const next = expected[index];
      return (
        next &&
        event.ordinal === next.ordinal &&
        event.actorId === next.actorId &&
        event.accountId === next.accountId &&
        event.goalId === next.goalId &&
        event.action === next.action &&
        event.amount.currency === next.amount.currency &&
        event.amount.amountMinor === next.amount.amountMinor
      );
    });
  if (!matches) throw new RangeError('Reservation operation ID was already used');
  return saved;
}

export function fundingSnapshotRows(workspaceId: string, currency?: CurrencyCode, asOf?: string) {
  return sql`
        WITH eligible AS (
          SELECT id FROM accounts WHERE workspace_id = ${workspaceId}
            AND account_kind = 'asset' AND currency = ${currency ?? null}
            AND liquidity_class = 'liquid' AND archived_at IS NULL
        )
        SELECT 'goal' AS kind, g.id, CAST(g.target_minor AS TEXT) AS amount,
               g.state, CAST(g.version AS TEXT) AS version, g.deadline, g.currency, e.at AS createdAt
          FROM goals g LEFT JOIN goal_events e
            ON e.workspace_id = g.workspace_id AND e.goal_id = g.id AND e.version = 1
          WHERE g.workspace_id = ${workspaceId}
        UNION ALL
        SELECT 'liquid', id, '0', NULL, NULL, NULL, NULL, NULL FROM eligible
        UNION ALL
        SELECT 'liquid', account_id,
               CAST(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END AS TEXT),
               NULL, NULL, NULL, NULL, NULL
          FROM postings AS p WHERE p.workspace_id = ${workspaceId}
            AND p.account_id IN (SELECT id FROM eligible)
            AND (${asOf ?? null} IS NULL OR EXISTS (
              SELECT 1 FROM journal_transactions AS jt
              WHERE jt.workspace_id = p.workspace_id AND jt.id = p.transaction_id
                AND jt.occurred_at <= ${asOf ?? null}
            ))
        UNION ALL
        SELECT 'liquid', source_account_id,
               CAST(CASE action WHEN 'release' THEN amount_minor ELSE -amount_minor END AS TEXT),
               NULL, NULL, NULL, NULL, NULL
          FROM allocation_events WHERE workspace_id = ${workspaceId}
            AND source_account_id IN (SELECT id FROM eligible)
            AND (${asOf ?? null} IS NULL OR at <= ${asOf ?? null})
        UNION ALL
        SELECT 'reserved', goal_id,
               CAST(CASE action WHEN 'reserve' THEN amount_minor ELSE -amount_minor END AS TEXT),
               NULL, NULL, NULL, NULL, NULL
          FROM allocation_events WHERE workspace_id = ${workspaceId} AND currency = ${currency ?? null}
            AND (${asOf ?? null} IS NULL OR at <= ${asOf ?? null})
      `;
}

export function fundingSnapshotToken(workspaceId: string, currency?: CurrencyCode, asOf?: string) {
  return sql`
    SELECT json_group_array(json_array(kind, id, amount, state, version, deadline, currency, createdAt))
    FROM (
      SELECT * FROM (${fundingSnapshotRows(workspaceId, currency, asOf)})
      ORDER BY kind, id, amount, state, version, deadline, currency, createdAt
    )
  `;
}
