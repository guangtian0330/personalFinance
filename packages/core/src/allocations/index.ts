import { toJsonMoney, type Money } from '../money/index.js';

export type ReservationRequest = {
  readonly groupId: string;
  readonly accountId: string;
  readonly goalId: string;
  readonly amount: Money;
  readonly at: string;
} & (
  | { readonly action: 'reserve' | 'release' }
  | { readonly action: 'reassign'; readonly destinationGoalId: string }
);

export interface ReservationEvent {
  readonly groupId: string;
  readonly ordinal: number;
  readonly accountId: string;
  readonly goalId: string;
  readonly actorId: string;
  readonly action: 'reserve' | 'release';
  readonly amount: Money;
  readonly at: string;
}

export function reservationEvents(
  actorId: string,
  request: ReservationRequest,
): ReservationEvent[] {
  const { groupId, accountId, goalId, amount, at, action } = request;
  toJsonMoney(amount);
  if (
    !groupId.trim() ||
    !accountId.trim() ||
    !goalId.trim() ||
    !actorId.trim() ||
    amount.amountMinor <= 0n ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) ||
    new Date(at).toISOString() !== at
  ) {
    throw new RangeError('Invalid reservation inputs');
  }
  const common = { groupId, accountId, amount, at, actorId };
  if (action !== 'reassign') return [{ ...common, ordinal: 0, goalId, action }];
  if (!request.destinationGoalId.trim() || request.destinationGoalId === goalId) {
    throw new RangeError('A reassignment requires another goal');
  }
  return [
    { ...common, ordinal: 0, goalId, action: 'release' },
    { ...common, ordinal: 1, goalId: request.destinationGoalId, action: 'reserve' },
  ];
}
