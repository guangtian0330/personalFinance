import { expect, test } from 'vitest';
import { projectMonthlyCash } from '../dist/index.js';

const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
const request = {
  asOf: '2028-01-01T02:00:00.000Z',
  timezone: 'America/Toronto',
  horizonMonths: 4,
  currency: 'CAD',
  openingLiquid: money(1000000n),
  essentialMonthlyOutflow: money(100000n),
  reserveMonths: 0,
  warningBuffer: money(0n),
  floorViolationCritical: false,
  posted: [],
};
const rule = (id, kind, amountMinor, options = {}) => ({
  id,
  kind,
  amount: money(amountMinor),
  frequency: 'monthly',
  confidence: 'verified',
  startDate: '2027-12-31',
  ...options,
});

test('local dates, anchored recurrence, inclusive stops and annual obligations compose with safe cash', () => {
  const output = projectMonthlyCash({
    ...request,
    rules: [
      rule('pay', 'netReceipt', 250000n),
      rule('payroll-withheld', 'withheldPayroll', 50000n),
      rule('essentials', 'essential', 50000n),
      rule('insurance', 'irregular', 10000n, {
        frequency: 'annual',
        startDate: '2024-02-29',
        endDate: '2028-02-29',
      }),
      rule('quarterly', 'irregular', 5000n, { frequency: 'quarterly', endDate: '2028-03-31' }),
      rule('once', 'irregular', 2000n, { frequency: 'once', startDate: '2028-01-15' }),
    ],
  });
  expect(output).toMatchObject({ algorithmId: 'SCENARIO_CASHFLOW', version: '1.0.0' });
  expect(
    output.months.map(({ projected }) => projected.find(({ id }) => id === 'pay').date),
  ).toEqual(['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31']);
  expect(output.months.map(({ capacity }) => capacity.committedMinor)).toEqual([
    5000n,
    2000n,
    10000n,
    5000n,
  ]);
  expect(output.months.map(({ capacity }) => capacity.netReceiptsMinor)).toEqual(
    Array(4).fill(250000n),
  );
  expect(output.months.map(({ capacity }) => capacity.freeMinor)).toEqual([
    195000n,
    198000n,
    190000n,
    195000n,
  ]);
  expect(
    output.months.every(({ projected }) =>
      projected.every(({ provenance }) => provenance === 'projected'),
    ),
  ).toBe(true);
});

test('an explicitly matched posted event stays separate from opening cash and uncertain receipts block capacity', () => {
  const posted = [
    {
      id: 'journal-pay',
      ruleId: 'pay',
      kind: 'netReceipt',
      occurredAt: '2028-01-01T01:00:00.000Z',
      amount: money(200000n),
    },
  ];
  const original = structuredClone(posted);
  const result = projectMonthlyCash({
    ...request,
    horizonMonths: 2,
    posted,
    rules: [
      rule('pay', 'netReceipt', 200000n, { frequency: 'once' }),
      rule('unverified', 'netReceipt', 10000n, {
        frequency: 'once',
        startDate: '2028-01-01',
        confidence: 'uncertain',
      }),
    ],
  });
  expect(result.months[0]).toMatchObject({
    month: '2027-12',
    posted: [{ id: 'journal-pay', provenance: 'posted' }],
    projected: [],
    capacity: { closingLiquidMinor: 1000000n, safeCapacityMinor: null },
  });
  expect(result.months[1]).toMatchObject({
    uncertainRuleIds: ['unverified'],
    capacity: { netReceiptsMinor: null, safeCapacityMinor: null },
  });
  expect(posted).toEqual(original);
});

test('rules exclude prior dates and reject invalid windows and time zones', () => {
  expect(
    projectMonthlyCash({
      ...request,
      timezone: 'UTC',
      horizonMonths: 1,
      rules: [
        rule('past', 'irregular', 800n, { frequency: 'once' }),
        rule('stopped', 'irregular', 900n, { endDate: '2028-01-15' }),
      ],
    }).months[0].projected,
  ).toEqual([]);
  expect(() => projectMonthlyCash({ ...request, rules: [], timezone: 'Invalid/Zone' })).toThrow(
    RangeError,
  );
  expect(() =>
    projectMonthlyCash({
      ...request,
      rules: [rule('invalid', 'irregular', 900n, { endDate: '2027-12-01' })],
    }),
  ).toThrow(/ends before/);
});
