import type { BudgetLine } from '../budgets/index.js';
import { addMoney, type CurrencyCode } from '../money/index.js';

export function carCostBudgetLines(
  currency: CurrencyCode,
  baseline: readonly BudgetLine[],
  costs: readonly { categoryId: string; amountMinor: bigint }[],
): BudgetLine[] {
  const totals = new Map(baseline.map(({ categoryId, planned }) => [categoryId, planned]));
  for (const { categoryId, amountMinor } of costs) {
    if (amountMinor <= 0n) throw new RangeError('Operating costs must be positive');
    const prior = totals.get(categoryId) ?? { currency, amountMinor: 0n };
    totals.set(categoryId, addMoney(prior, { currency, amountMinor }));
  }
  return [...totals.keys()].sort().flatMap((categoryId) => {
    const planned = totals.get(categoryId);
    return planned ? [{ categoryId, planned }] : [];
  });
}
