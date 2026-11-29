import type { BudgetPeriod, BudgetVersion } from './index.js';

export interface ExpenseMovement {
  readonly transactionId: string;
  readonly occurredAt: string;
  readonly categoryId: string;
  readonly side: 'debit' | 'credit';
  readonly amountMinor: bigint;
}

export interface BudgetVarianceLine {
  readonly categoryId: string;
  readonly plannedMinor: bigint;
  readonly actualMinor: bigint;
  readonly varianceMinor: bigint;
  readonly transactionIds?: readonly string[];
}

export type BudgetVariance = BudgetPeriod & {
  readonly currency: BudgetVersion['currency'];
  readonly lines: readonly BudgetVarianceLine[];
};

export function calculateBudgetVariance(
  budget: BudgetVersion,
  movements: readonly ExpenseMovement[],
  parents: ReadonlyMap<string, string | null>,
  timezone: string,
  includeTransactions = false,
): BudgetVariance {
  const { periodType, periodStart, periodEnd, currency } = budget;
  const formatter = new Intl.DateTimeFormat('en-US', {
    calendar: 'gregory',
    numberingSystem: 'latn',
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    era: 'short',
  });

  const actuals = new Map(budget.lines.map(({ categoryId }) => [categoryId, 0n]));
  const transactionIds = new Map<string, Set<string>>();
  for (const movement of movements) {
    const date = localDate(formatter, movement.occurredAt);
    if (date < periodStart || date >= periodEnd) continue;
    const categoryId = closestBudgetedCategory(movement.categoryId, actuals, parents);
    if (categoryId === undefined) continue;
    const signedAmount = movement.side === 'debit' ? movement.amountMinor : -movement.amountMinor;
    actuals.set(categoryId, (actuals.get(categoryId) ?? 0n) + signedAmount);
    if (includeTransactions) {
      const ids = transactionIds.get(categoryId) ?? new Set();
      ids.add(movement.transactionId);
      transactionIds.set(categoryId, ids);
    }
  }
  return {
    periodType,
    periodStart,
    periodEnd,
    currency,
    lines: budget.lines.map(({ categoryId, planned }) => {
      const actualMinor = actuals.get(categoryId) ?? 0n;
      return {
        categoryId,
        plannedMinor: planned.amountMinor,
        actualMinor,
        varianceMinor: actualMinor - planned.amountMinor,
        ...(includeTransactions
          ? { transactionIds: [...(transactionIds.get(categoryId) ?? [])].sort() }
          : {}),
      };
    }),
  };
}

function closestBudgetedCategory(
  categoryId: string,
  actuals: ReadonlyMap<string, bigint>,
  parents: ReadonlyMap<string, string | null>,
): string | undefined {
  let current: string | null | undefined = categoryId;
  // The category hierarchy allows a maximum of three levels.
  for (let depth = 0; current && depth < 3; depth++) {
    if (actuals.has(current)) return current;
    current = parents.get(current);
  }
  return undefined;
}

function localDate(formatter: Intl.DateTimeFormat, occurredAt: string): string {
  const pieces = Object.fromEntries(
    formatter.formatToParts(new Date(occurredAt)).map(({ type, value }) => [type, value]),
  );
  const yearOfEra = Number(pieces.year);
  const year = pieces.era === 'BC' ? 1 - yearOfEra : yearOfEra;
  return `${String(year).padStart(4, '0')}-${pieces.month}-${pieces.day}`;
}
