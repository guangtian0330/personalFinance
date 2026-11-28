export const CATEGORY_FLOW_TYPES = ['income', 'expense'] as const;
export type CategoryFlowType = (typeof CATEGORY_FLOW_TYPES)[number];

export const DEFAULT_CATEGORIES = {
  income: [
    ['salary', 'Salary'],
    ['bonus', 'Bonus', 'salary'],
    ['self-employment', 'Self-employment'],
    ['other-income', 'Other income'],
  ],
  expense: [
    ['housing', 'Housing'],
    ['food', 'Food'],
    ['groceries', 'Groceries', 'food'],
    ['transportation', 'Transportation'],
    ['other-expense', 'Other expense'],
  ],
} as const satisfies Record<CategoryFlowType, readonly (readonly [string, string, string?])[]>;
