import { forecastMonthlyCash } from '../src/monthly-cash.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournalTransaction } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';

test('stored net income and future forecasts stay separated from ledger writes', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m06-01-'));
  const store = openLocalLedger({
    databasePath: join(folder, 'ledger.sqlite3'),
    seedDemoWorkspace: true,
  });
  const workspace = 'synthetic-local-workspace';
  const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
  const amount = money(200000n);
  const occurredAt = '2027-12-31T21:00:00.000Z';
  try {
    const tx = createJournalTransaction(
      {
        id: 'synthetic-net-pay',
        workspaceId: workspace,
        actorId: 'synthetic-local-developer',
        kind: 'income',
        occurredAt,
        description: 'Synthetic net payroll',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount },
          { accountId: 'demo-salary-cad', side: 'credit', amount },
        ],
      },
      await store.ledger.listAccounts(workspace),
    );
    await store.ledger.createAtomically(tx, 'synthetic-net-pay', 'synthetic-net-pay');
    const before = await store.ledger.listTransactions(workspace, 20);
    const opening = await store.reservations.available(workspace, 'demo-checking-cad');
    const input = {
      asOf: '2028-01-01T02:00:00.000Z',
      timezone: 'America/Toronto',
      horizonMonths: 2,
      currency: 'CAD',
      openingLiquid: money(opening),
      essentialMonthlyOutflow: money(0n),
      reserveMonths: 0,
      warningBuffer: money(0n),
      floorViolationCritical: true,
      rules: [
        {
          id: 'pay',
          kind: 'netReceipt',
          frequency: 'monthly',
          startDate: '2027-12-31',
          amount,
          confidence: 'verified',
        },
      ],
      posted: before.items.map(({ id, occurredAt, postings }) => ({
        id,
        occurredAt,
        ruleId: 'pay',
        kind: 'netReceipt',
        amount: money(
          postings.find(({ accountId }) => accountId === 'demo-checking-cad').amountMinor,
        ),
      })),
    };
    const result = await forecastMonthlyCash(input);
    expect(result.inputHash).toMatch(/^[0-9a-f]{64}$/);
    expect((await forecastMonthlyCash(structuredClone(input))).inputHash).toBe(result.inputHash);
    expect((await forecastMonthlyCash({ ...input, reserveMonths: 1 })).inputHash).not.toBe(
      result.inputHash,
    );
    expect(result.months[0]).toMatchObject({
      posted: [{ id: tx.id, provenance: 'posted' }],
      projected: [],
      capacity: { closingLiquidMinor: opening },
    });
    expect(result.months[1]).toMatchObject({
      posted: [],
      projected: [{ id: 'pay', date: '2028-01-31', provenance: 'projected' }],
      capacity: { netReceiptsMinor: 200000n, safeCapacityMinor: 200000n },
    });
    expect(await store.ledger.listTransactions(workspace, 20)).toEqual(before);
    expect(await store.reservations.available(workspace, 'demo-checking-cad')).toBe(opening);
  } finally {
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
