import { toJsonMoney, type Money } from '../money/index.js';

export type GoalHorizon = 'short' | 'medium' | 'long' | 'unspecified';

export function classifyGoalHorizon(today: string, deadline: string | null): GoalHorizon {
  const asOf = parseGoalDate(today);
  if (deadline === null) return 'unspecified';
  const due = parseGoalDate(deadline);
  if (due <= anniversary(asOf, 3)) return 'short';
  if (due <= anniversary(asOf, 5)) return 'medium';
  return 'long';
}

export interface GoalMonthlyNeed {
  readonly status: 'funded' | 'overdue' | 'unspecified' | 'scheduled';
  readonly gap: Money;
  readonly minimumMonthly: Money | null;
}

export function calculateGoalMonthlyNeed(
  target: Money,
  reserved: Money,
  remainingMonths: number | null,
): GoalMonthlyNeed {
  toJsonMoney(target);
  toJsonMoney(reserved);
  if (
    target.currency !== reserved.currency ||
    target.amountMinor <= 0n ||
    reserved.amountMinor < 0n
  ) {
    throw new RangeError('Goal target and reserved amount must use one currency and valid amounts');
  }
  if (remainingMonths !== null && !Number.isSafeInteger(remainingMonths)) {
    throw new RangeError('Remaining months must be a whole safe integer');
  }
  const { currency } = target;
  const amountMinor =
    target.amountMinor > reserved.amountMinor ? target.amountMinor - reserved.amountMinor : 0n;
  const gap = { currency, amountMinor };
  if (amountMinor === 0n) return { status: 'funded', gap, minimumMonthly: gap };
  if (remainingMonths === null) return { status: 'unspecified', gap, minimumMonthly: null };
  if (remainingMonths <= 0) return { status: 'overdue', gap, minimumMonthly: null };
  const divisor = BigInt(remainingMonths);
  const monthlyMinor = (amountMinor + divisor - 1n) / divisor;
  return { status: 'scheduled', gap, minimumMonthly: { currency, amountMinor: monthlyMinor } };
}

export function parseGoalDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Invalid goal date');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError('Invalid goal date');
  }
  return date;
}

function anniversary(date: Date, years: number): Date {
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const monthEnd = new Date(0);
  monthEnd.setUTCFullYear(year, month + 1, 0);
  const anniversary = new Date(0);
  anniversary.setUTCFullYear(year, month, Math.min(date.getUTCDate(), monthEnd.getUTCDate()));
  return anniversary;
}
