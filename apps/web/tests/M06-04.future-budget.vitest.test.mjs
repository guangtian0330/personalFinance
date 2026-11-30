import { expect, test } from 'vitest';
import { budgetVersionsForMonthAt } from '../src/budget-effective.ts';

test('the prior budget stays effective up to the scheduled retirement timestamp', () => {
  const period = { periodType: 'monthly', periodStart: '2099-02-01', currency: 'CAD' };
  const old = {
    ...period,
    id: 'old',
    state: 'superseded',
    version: 1,
    effectiveAt: '2099-01-01T05:00:00.000Z',
  };
  const future = {
    ...period,
    id: 'new',
    state: 'active',
    version: 2,
    effectiveAt: '2099-02-01T05:00:00.000Z',
  };
  const boundary = Date.parse(future.effectiveAt);
  expect(budgetVersionsForMonthAt([future, old], '2099-02', 'CAD', boundary - 1)).toEqual({
    active: old,
    scheduled: future,
  });
  expect(budgetVersionsForMonthAt([future, old], '2099-02', 'CAD', boundary)).toEqual({
    active: future,
    scheduled: undefined,
  });
  expect(budgetVersionsForMonthAt([future], '2099-02', 'CAD', boundary - 1)).toEqual({
    active: undefined,
    scheduled: future,
  });
});
