import type { BudgetLine } from '../budgets/index.js';
import { parseGoalDate } from '../goals/planning.js';
import { addMoney, type CurrencyCode } from '../money/index.js';

export function retirementStageAt(date: string, transition: string, drawdown: string) {
  parseGoalDate(date);
  parseGoalDate(transition);
  parseGoalDate(drawdown);
  if (drawdown <= transition) throw new RangeError('Drawdown must follow transition');
  if (date < transition) return 'accumulation';
  return date < drawdown ? 'transition' : 'drawdown';
}

export function retirementBudgetLines(
  currency: CurrencyCode,
  baseline: readonly BudgetLine[],
  expenses: readonly { categoryId: string; amountMinor: bigint }[],
): BudgetLine[] {
  const selected = new Map<string, BudgetLine['planned']>();
  for (const { categoryId, amountMinor } of expenses) {
    selected.set(
      categoryId,
      addMoney(selected.get(categoryId) ?? { currency, amountMinor: 0n }, {
        currency,
        amountMinor,
      }),
    );
  }
  const result = new Map(baseline.map(({ categoryId, planned }) => [categoryId, planned]));
  for (const [categoryId, amount] of selected) result.set(categoryId, amount);
  return [...result.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left === right ? 0 : 1))
    .map(([categoryId, planned]) => ({ categoryId, planned }));
}
