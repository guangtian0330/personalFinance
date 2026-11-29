import { expect, test } from 'vitest';
import { forecastSafeCash } from '../dist/index.js';

const cad = (amountMinor) => ({ currency: 'CAD', amountMinor });
const month = (date, changes = {}) => ({
  month: date,
  netReceipts: cad(500000n),
  essentials: cad(250000n),
  mandatoryDebt: cad(50000n),
  ...changes,
});
const forecast = (months, options = {}) =>
  forecastSafeCash({
    currency: 'CAD',
    openingLiquid: cad(1000000n),
    essentialMonthlyOutflow: cad(250000n),
    reserveMonths: 3,
    warningBuffer: cad(100000n),
    floorViolationCritical: false,
    committedOutlays: [],
    months,
    ...options,
  });

test('baseline and net-income shock produce the IT-004 capacity inputs without editing baseline', () => {
  const baseline = month('2026-01');
  const shock = { ...baseline, netReceipts: cad(400000n) };
  expect(forecast([baseline])[0]).toMatchObject({
    netReceiptsMinor: 500000n,
    freeMinor: 200000n,
    safeCapacityMinor: 200000n,
    risk: 'HEALTHY',
  });
  expect(forecast([shock])[0].safeCapacityMinor).toBe(100000n);
  expect(baseline.netReceipts).toEqual(cad(500000n));
});

test('counts annual and one-off commitments only in their scheduled workspace months', () => {
  const result = forecast([month('2027-01'), month('2027-02'), month('2027-03')], {
    committedOutlays: [
      {
        id: 'insurance',
        startDate: '2024-02-29',
        endDate: '2027-02-28',
        frequency: 'annual',
        amount: cad(30000n),
      },
      { id: 'one-off', startDate: '2027-03-01', frequency: 'once', amount: cad(10000n) },
    ],
  });
  expect(result.map(({ committedMinor }) => committedMinor)).toEqual([0n, 30000n, 10000n]);
  expect(result.map(({ safeCapacityMinor }) => safeCapacityMinor)).toEqual([
    200000n,
    170000n,
    190000n,
  ]);
});

test('a future cash trough caps earlier capacity, while reserve replenishment does not double debit liquidity', () => {
  const rows = forecast([month('2026-01'), month('2026-02', { netReceipts: cad(150000n) })], {
    openingLiquid: cad(750000n),
  });
  expect(rows).toMatchObject([
    {
      closingLiquidMinor: 950000n,
      safeCapacityMinor: 50000n,
      monthlyRisk: 'HEALTHY',
      risk: 'TIGHT',
    },
    { closingLiquidMinor: 800000n, safeCapacityMinor: 0n, risk: 'TIGHT' },
  ]);
  expect(forecast([month('2026-01')], { openingLiquid: cad(700000n) })[0]).toMatchObject({
    closingLiquidMinor: 900000n,
    freeMinor: 150000n,
    safeCapacityMinor: 150000n,
  });
});

test('known zero income and explicit critical floor policy differ from unknown income and FX', () => {
  expect(forecast([month('2026-01', { netReceipts: cad(0n) })])[0]).toMatchObject({
    risk: 'CRITICAL',
    safeCapacityMinor: 0n,
    freeMinor: -300000n,
  });
  for (const netReceipts of [null, { currency: 'JPY', amountMinor: 500000n }]) {
    expect(forecast([month('2026-01', { netReceipts })])[0]).toMatchObject({
      risk: 'UNCERTAIN',
      safeCapacityMinor: null,
      netReceiptsMinor: null,
      warnings: [
        'NET_RECEIPTS_UNKNOWN',
        ...(netReceipts === null ? [] : ['FX_CONVERSION_UNAVAILABLE']),
        'HORIZON_LIQUIDITY_UNKNOWN',
      ],
    });
  }
  expect(
    forecast([month('2026-01')], {
      floorViolationCritical: true,
      openingLiquid: cad(500000n),
    })[0],
  ).toMatchObject({ risk: 'CRITICAL', safeCapacityMinor: 0n });
  expect(forecast([month('2026-01'), month('2026-02', { essentials: null })])[0]).toMatchObject({
    safeCapacityMinor: null,
    monthlyRisk: 'HEALTHY',
    risk: 'UNCERTAIN',
    warnings: ['HORIZON_LIQUIDITY_UNKNOWN'],
  });
});

test('rejects month gaps and duplicate commitment identity', () => {
  expect(() => forecast([month('2026-01'), month('2026-03')])).toThrow(/consecutive/);
  const bill = { id: 'bill', startDate: '2026-01-01', frequency: 'annual', amount: cad(100n) };
  expect(() => forecast([month('2026-01')], { committedOutlays: [bill, bill] })).toThrow(/unique/);
});
