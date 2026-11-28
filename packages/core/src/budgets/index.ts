import { getCurrencyScale, toJsonMoney, type CurrencyCode, type Money } from '../money/index.js';

export interface BudgetPeriod {
  readonly periodType: 'monthly' | 'annual';
  readonly periodStart: string;
  readonly periodEnd: string;
}

export interface BudgetLine {
  readonly categoryId: string;
  readonly planned: Money;
}

export interface BudgetDraft extends BudgetPeriod {
  readonly currency: CurrencyCode;
  readonly lines: readonly BudgetLine[];
}

export interface BudgetVersion extends BudgetDraft {
  readonly id: string;
  readonly workspaceId: string;
  readonly createdBy: string;
  readonly version: number;
  readonly revision: number;
  readonly state: 'draft' | 'active' | 'superseded';
  readonly effectiveAt: string | null;
}

export function validateBudgetPeriod(period: BudgetPeriod): void {
  const { periodType, periodStart, periodEnd } = period;
  if (!/^[0-9]{4}-(0[1-9]|1[0-2])-01$/.test(periodStart)) {
    throw new RangeError('Budget period must start on the first day of a month');
  }
  const start = new Date(`${periodStart}T00:00:00.000Z`);
  const end = new Date(start);
  if (periodType === 'monthly') {
    end.setUTCMonth(end.getUTCMonth() + 1);
  } else if (periodType === 'annual' && start.getUTCMonth() === 0) {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    throw new RangeError('Annual budget periods must start on January 1');
  }
  if (end.getUTCFullYear() > 9999 || periodEnd !== end.toISOString().slice(0, 10)) {
    throw new RangeError('Budget period must end at the next month or year boundary');
  }
}

export function validateBudgetLines(currency: CurrencyCode, lines: readonly BudgetLine[]): void {
  getCurrencyScale(currency);
  const seen = new Set<string>();
  for (const line of lines) {
    toJsonMoney(line.planned);
    if (line.planned.currency !== currency || line.planned.amountMinor < 0n) {
      throw new RangeError('Budget line must be non-negative and match the budget currency');
    }
    if (!line.categoryId || seen.has(line.categoryId)) {
      throw new RangeError('Budget lines require distinct categories');
    }
    seen.add(line.categoryId);
  }
}
