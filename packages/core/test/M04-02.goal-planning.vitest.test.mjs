import { calculateGoalMonthlyNeed, classifyGoalHorizon } from '@finpath/core';
import { expect, it } from 'vitest';

const cad = (amountMinor) => ({ currency: 'CAD', amountMinor });

it('M04-02 computes the exact monthly gap and final-month remainder', () => {
  expect(calculateGoalMonthlyNeed(cad(1200000n), cad(0n), 12)).toEqual({
    status: 'scheduled',
    gap: cad(1200000n),
    minimumMonthly: cad(100000n),
  });
  expect(calculateGoalMonthlyNeed(cad(1n), cad(0n), 3).minimumMonthly).toEqual(cad(1n));
  expect(calculateGoalMonthlyNeed(cad(100n), cad(67n), 1).minimumMonthly).toEqual(cad(33n));
  expect(calculateGoalMonthlyNeed(cad(9223372036854775807n), cad(0n), 2).minimumMonthly).toEqual(
    cad(4611686018427387904n),
  );
});

it('M04-02 distinguishes overdue, missing and funded without dividing by zero', () => {
  expect(calculateGoalMonthlyNeed(cad(100n), cad(20n), 0)).toEqual({
    status: 'overdue',
    gap: cad(80n),
    minimumMonthly: null,
  });
  expect(calculateGoalMonthlyNeed(cad(100n), cad(20n), -1).status).toBe('overdue');
  expect(calculateGoalMonthlyNeed(cad(100n), cad(20n), null).status).toBe('unspecified');
  expect(calculateGoalMonthlyNeed(cad(100n), cad(110n), 0)).toEqual({
    status: 'funded',
    gap: cad(0n),
    minimumMonthly: cad(0n),
  });
  expect(() =>
    calculateGoalMonthlyNeed(cad(1n), { currency: 'JPY', amountMinor: 0n }, 1),
  ).toThrow();
  expect(() => calculateGoalMonthlyNeed(cad(1n), cad(0n), 1.5)).toThrow();
});

it('M04-02 classifies inclusive 3- and 5-year dates across leap-year boundaries', () => {
  const today = '2028-02-29';
  expect(classifyGoalHorizon(today, null)).toBe('unspecified');
  expect(classifyGoalHorizon(today, today)).toBe('short');
  expect(classifyGoalHorizon(today, '2031-02-28')).toBe('short');
  expect(classifyGoalHorizon(today, '2031-03-01')).toBe('medium');
  expect(classifyGoalHorizon(today, '2033-02-28')).toBe('medium');
  expect(classifyGoalHorizon(today, '2033-03-01')).toBe('long');
  expect(classifyGoalHorizon('2029-03-01', '2032-03-01')).toBe('short');
  expect(() => classifyGoalHorizon('2029-02-29', null)).toThrow();
});
