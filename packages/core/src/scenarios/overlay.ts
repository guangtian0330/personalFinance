import { parseGoalDate } from '../goals/planning.js';
import type { MonthlyCashForecastInput } from '../forecast/recurrence.js';

export interface ScenarioGoal {
  readonly id: string;
  readonly deadline: string | null;
}

export function applyScenarioOverlay(
  baseline: MonthlyCashForecastInput,
  goals: readonly ScenarioGoal[],
  overlay: {
    readonly incomeShock?: { readonly ruleId: string; readonly decreaseMinor: bigint };
    readonly deadlineDelay?: { readonly goalId: string; readonly deadline: string };
  },
) {
  const { incomeShock, deadlineDelay } = overlay;
  if (!incomeShock && !deadlineDelay)
    throw new RangeError('At least one scenario change is required');

  let rules = baseline.rules;
  if (incomeShock) {
    const source = rules.find(({ id }) => id === incomeShock.ruleId);
    const decrease = incomeShock.decreaseMinor;
    if (
      source?.kind !== 'netReceipt' ||
      source.frequency !== 'monthly' ||
      source.amount === null ||
      source.confidence === 'uncertain' ||
      source.amount.currency !== baseline.currency ||
      decrease <= 0n ||
      decrease > source.amount.amountMinor
    ) {
      throw new RangeError('Income shock requires known monthly net income and a valid decrease');
    }
    const amount = { ...source.amount, amountMinor: source.amount.amountMinor - decrease };
    rules = rules.map((rule) => (rule.id === source.id ? { ...source, amount } : rule));
  }

  let scenarioGoals = goals;
  if (deadlineDelay) {
    const source = goals.find(({ id }) => id === deadlineDelay.goalId);
    parseGoalDate(deadlineDelay.deadline);
    if (!source || source.deadline === null || deadlineDelay.deadline <= source.deadline) {
      throw new RangeError('A deadline delay requires a later date for a dated goal');
    }
    scenarioGoals = goals.map((goal) =>
      goal.id === source.id ? { ...source, deadline: deadlineDelay.deadline } : goal,
    );
  }
  return { input: { ...baseline, rules }, goals: scenarioGoals };
}
