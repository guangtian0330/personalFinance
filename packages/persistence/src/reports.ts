import type { ReportMovement } from '@finpath/core';
import { and, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { ReportRepository } from './repository.js';

import { fxRateSnapshots } from './schema.js';

export function createReportRepository(db: PersistenceDatabase): ReportRepository {
  return {
    findFxRates(workspaceId, quoteCurrency, asOf) {
      return db
        .select({
          baseCurrency: fxRateSnapshots.baseCurrency,
          quoteCurrency: fxRateSnapshots.quoteCurrency,
          asOf: fxRateSnapshots.asOf,
          rateDecimal: fxRateSnapshots.rateDecimal,
          source: fxRateSnapshots.source,
        })
        .from(fxRateSnapshots)
        .where(
          and(
            eq(fxRateSnapshots.workspaceId, workspaceId),
            eq(fxRateSnapshots.quoteCurrency, quoteCurrency),
            eq(fxRateSnapshots.asOf, asOf),
          ),
        )
        .orderBy(fxRateSnapshots.baseCurrency)
        .all();
    },
    async saveFxRate(workspaceId, actorId, rate) {
      await db
        .insert(fxRateSnapshots)
        .values({ workspaceId, actorId, ...rate })
        .onConflictDoNothing({
          target: [
            fxRateSnapshots.workspaceId,
            fxRateSnapshots.baseCurrency,
            fxRateSnapshots.quoteCurrency,
            fxRateSnapshots.asOf,
          ],
        });
      const [saved] = await this.findFxRates(workspaceId, rate.quoteCurrency, rate.asOf).then(
        (rates) => rates.filter(({ baseCurrency }) => baseCurrency === rate.baseCurrency),
      );
      return saved?.rateDecimal === rate.rateDecimal && saved.source === rate.source
        ? 'saved'
        : 'conflict';
    },
    async nativeMovements(workspaceId, exclusiveCutoff) {
      // Workspace end-of-day boundaries fall on whole UTC seconds.
      const rows = await db.all<Omit<ReportMovement, 'amountMinor'> & { amountMinor: string }>(sql`
        WITH recognized AS (
          SELECT p.account_id, p.side, p.amount_minor
          FROM journal_transactions j
          JOIN postings p ON p.workspace_id = j.workspace_id AND p.transaction_id = j.id
          WHERE j.workspace_id = ${workspaceId}
            AND CASE WHEN length(j.occurred_at) = 17
              THEN substr(j.occurred_at, 1, 16) || ':00'
              ELSE substr(j.occurred_at, 1, 19)
            END < substr(${exclusiveCutoff}, 1, 19)
            AND j.status IN ('posted', 'reversed')
        )
        SELECT a.id AS accountId, a.name, a.account_kind AS kind, a.currency,
               COALESCE(r.side, 'debit') AS side, CAST(COALESCE(r.amount_minor, 0) AS TEXT) AS amountMinor
        FROM accounts a LEFT JOIN recognized r ON r.account_id = a.id
        WHERE a.workspace_id = ${workspaceId} AND a.account_kind IN ('asset', 'liability', 'expense')
          AND (r.account_id IS NOT NULL OR (a.account_kind != 'expense'
            AND julianday(a.created_at) < julianday(${exclusiveCutoff})))
      `);
      return rows.map(({ amountMinor, ...row }) => ({ ...row, amountMinor: BigInt(amountMinor) }));
    },
  };
}
