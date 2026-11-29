import { calculateGoalMonthlyNeed, parseGoalDate } from '../goals/planning.js';
import { type Money, toJsonMoney } from '../money/index.js';
import {
  type AlgorithmParameters,
  parsePriorityWeights,
  PRIORITY_WEIGHT_POLICY,
} from './registry.js';

export const PRIORITY_URGENCY_POLICY = Object.freeze({
  comfortablePercent: 120n,
  onTrackPercent: 100n,
  mildGapPercent: 80n,
  imminentDays: 30,
});

export type PriorityRating = 1 | 2 | 3 | 4 | 5;

export interface PriorityCandidate {
  readonly id: string;
  readonly createdAt: string;
  readonly deadline: string | null;
  readonly target: Money;
  readonly reserved: Money;
  readonly remainingMonths: number | null;
  readonly monthlyCapacity: Money | null;
  readonly importance: PriorityRating;
  readonly delayCost: PriorityRating;
}

const urgencyDescriptions = {
  1: 'Projected funding comfortably covers the remaining target.',
  2: 'Projected funding covers the remaining target.',
  3: 'Projected funding leaves a mild shortfall.',
  4: 'Projected funding leaves a material shortfall.',
  5: 'The deadline is imminent and projected funding leaves a material shortfall.',
} as const;

export function assessGoalUrgency(candidate: PriorityCandidate, localDate: string) {
  const today = parseGoalDate(localDate);
  const deadline = candidate.deadline === null ? null : parseGoalDate(candidate.deadline);
  const { gap } = calculateGoalMonthlyNeed(
    candidate.target,
    candidate.reserved,
    candidate.remainingMonths,
  );
  if (gap.amountMinor === 0n) {
    return { status: 'funded', gap, explanation: 'The target is already fully reserved.' } as const;
  }
  const daysRemaining =
    deadline === null ? null : (deadline.getTime() - today.getTime()) / 86400000;
  if (daysRemaining !== null && daysRemaining < 0) {
    return { status: 'overdue', gap, explanation: 'The deadline has already passed.' } as const;
  }
  const { monthlyCapacity, remainingMonths } = candidate;
  if (
    candidate.deadline === null ||
    daysRemaining === null ||
    monthlyCapacity === null ||
    remainingMonths === null
  ) {
    return {
      status: 'uncertain',
      gap,
      explanation:
        'Provide the deadline, remaining funding months and monthly capacity to estimate urgency.',
    } as const;
  }
  toJsonMoney(monthlyCapacity);
  if (
    monthlyCapacity.currency !== gap.currency ||
    monthlyCapacity.amountMinor < 0n ||
    remainingMonths < 0
  ) {
    throw new RangeError('Funding months and same-currency monthly capacity must be nonnegative');
  }
  const projectedMinor = monthlyCapacity.amountMinor * BigInt(remainingMonths);
  const coverage = projectedMinor * 100n;
  const rating = classifyCoverage(coverage, gap.amountMinor, daysRemaining);
  return {
    status: 'estimated',
    rating,
    gap,
    projectedMinor,
    daysRemaining,
    deadline: candidate.deadline,
    explanation: urgencyDescriptions[rating],
  } as const;
}

function classifyCoverage(coverage: bigint, gap: bigint, daysRemaining: number): PriorityRating {
  if (coverage >= gap * PRIORITY_URGENCY_POLICY.comfortablePercent) return 1;
  if (coverage >= gap * PRIORITY_URGENCY_POLICY.onTrackPercent) return 2;
  if (coverage >= gap * PRIORITY_URGENCY_POLICY.mildGapPercent) return 3;
  return daysRemaining <= PRIORITY_URGENCY_POLICY.imminentDays ? 5 : 4;
}

function scoreUnits(
  ratings: readonly [PriorityRating, PriorityRating, PriorityRating],
  weights: readonly [bigint, bigint, bigint],
): bigint {
  if (!ratings.every((rating) => Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
    throw new RangeError('Priority ratings must be integers from 1 to 5');
  }
  const [importance, urgency, delayCost] = ratings;
  return (
    weights[0] * BigInt(importance) + weights[1] * BigInt(urgency) + weights[2] * BigInt(delayCost)
  );
}

function displayScore(numerator: bigint, denominator: bigint): string {
  const hundredths = (numerator * 200n + denominator) / (2n * denominator);
  return `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, '0')}`;
}

export function calculatePriorityScore(
  importance: PriorityRating,
  urgency: PriorityRating,
  delayCost: PriorityRating,
  policy: AlgorithmParameters = PRIORITY_WEIGHT_POLICY,
): string {
  const { units, denominator } = parsePriorityWeights(policy);
  return displayScore(scoreUnits([importance, urgency, delayCost], units), denominator);
}

export function rankPriorityCandidates(
  candidates: readonly PriorityCandidate[],
  localDate: string,
  policy: AlgorithmParameters = PRIORITY_WEIGHT_POLICY,
) {
  const { units, denominator } = parsePriorityWeights(policy);
  const ranked = [];
  const unranked = [];
  for (const candidate of candidates) {
    const evidence = assessGoalUrgency(candidate, localDate);
    if (evidence.status !== 'estimated') {
      unranked.push({ id: candidate.id, evidence });
      continue;
    }
    const numerator = scoreUnits(
      [candidate.importance, evidence.rating, candidate.delayCost],
      units,
    );
    const createdAt = Date.parse(candidate.createdAt);
    if (!Number.isFinite(createdAt) || new Date(createdAt).toISOString() !== candidate.createdAt) {
      throw new RangeError('Goal creation timestamp must be a canonical UTC ISO string');
    }
    ranked.push({
      id: candidate.id,
      deadline: evidence.deadline,
      createdAt,
      evidence,
      numerator,
    });
  }
  ranked.sort((left, right) => {
    if (left.numerator !== right.numerator) return left.numerator > right.numerator ? -1 : 1;
    return (
      compareText(left.deadline, right.deadline) ||
      left.createdAt - right.createdAt ||
      compareText(left.id, right.id)
    );
  });
  return {
    ranked: ranked.map(({ id, numerator, evidence }) => ({
      id,
      score: displayScore(numerator, denominator),
      evidence,
    })),
    unranked,
  };
}

function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
