import { reservationEvents, type ReservationEvent } from '@finpath/core';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { ReservationRepository } from './repository.js';
import { allocationEvents } from './schema.js';

export function createReservationRepository(db: PersistenceDatabase): ReservationRepository {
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
