import { toJsonMoney, type Money } from '../money/index.js';

export const GOAL_TRANSITIONS = {
  draft: ['queued', 'cancelled'],
  queued: ['active', 'cancelled'],
  active: ['paused', 'funded', 'cancelled'],
  paused: ['active', 'funded', 'cancelled'],
  funded: ['executing'],
  executing: ['completed'],
  completed: [],
  cancelled: [],
} as const;

export type GoalState = keyof typeof GOAL_TRANSITIONS;
export interface GoalComponent {
  readonly id: string;
  readonly title: string;
  readonly target: Money;
}
export interface GoalDraft {
  readonly id: string;
  readonly title: string;
  readonly goalType: 'simple' | 'composite';
  readonly target: Money;
  readonly deadline: string | null;
  readonly components: readonly GoalComponent[];
}
export interface Goal extends GoalDraft {
  readonly workspaceId: string;
  readonly state: GoalState;
  readonly version: number;
}
export interface GoalEvent {
  readonly actorId: string;
  readonly priorState: GoalState | null;
  readonly newState: GoalState;
  readonly version: number;
  readonly reason: string;
  readonly at: string;
}

export function canTransitionGoal(from: GoalState, to: GoalState): boolean {
  const allowed: readonly GoalState[] = GOAL_TRANSITIONS[from];
  return allowed.includes(to);
}

export function countsAsActiveGoal(item: Goal | GoalComponent): boolean {
  return 'state' in item && item.state === 'active';
}

export function validateGoalDraft(goal: GoalDraft): void {
  requireText(goal.id, 'Goal ID');
  requireText(goal.title, 'Title');
  requirePositiveMoney(goal.target);
  if (goal.deadline !== null) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(goal.deadline) ||
      new Date(`${goal.deadline}T00:00:00.000Z`).toISOString().slice(0, 10) !== goal.deadline
    ) {
      throw new RangeError('Invalid goal deadline');
    }
  }
  if (
    (goal.goalType === 'simple' && goal.components.length !== 0) ||
    (goal.goalType === 'composite' && goal.components.length === 0)
  ) {
    throw new RangeError('Goal type and components do not match');
  }
  const seen = new Set<string>();
  let componentTotal = 0n;
  for (const component of goal.components) {
    requireText(component.id, 'Component ID');
    requireText(component.title, 'Component title');
    requirePositiveMoney(component.target);
    if (component.target.currency !== goal.target.currency || seen.has(component.id)) {
      throw new RangeError('Components must use the goal currency and have distinct IDs');
    }
    seen.add(component.id);
    componentTotal += component.target.amountMinor;
  }
  if (goal.goalType === 'composite' && componentTotal !== goal.target.amountMinor) {
    throw new RangeError('Composite target must equal its component targets');
  }
}

function requireText(value: string, label: string) {
  if (!value.trim()) throw new RangeError(`${label} is required`);
}

function requirePositiveMoney(value: Money) {
  toJsonMoney(value);
  if (value.amountMinor <= 0n) throw new RangeError('Goal amounts must be positive');
}
