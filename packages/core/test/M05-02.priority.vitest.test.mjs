import { expect, test } from 'vitest';
import {
  assessGoalUrgency,
  calculatePriorityScore,
  rankPriorityCandidates,
} from '../dist/index.js';

const money = (amountMinor, currency = 'CAD') => ({ amountMinor, currency });
const today = '2026-01-01';
const candidate = {
  id: 'goal-a',
  createdAt: '2025-12-01T00:00:00.000Z',
  deadline: '2026-02-01',
  target: money(1200n),
  reserved: money(200n),
  remainingMonths: 2,
  monthlyCapacity: money(500n),
  importance: 4,
  delayCost: 3,
};

test('computes the documented scores with exact adjustable weights', () => {
  expect(calculatePriorityScore(3, 5, 4)).toBe('3.90');
  expect(calculatePriorityScore(5, 2, 3)).toBe('3.55');
  expect(calculatePriorityScore(2, 3, 1)).toBe('2.15');
  expect(
    calculatePriorityScore(1, 2, 1, {
      importance: '0.995',
      urgency: '0.005',
      delayCost: '0',
    }),
  ).toBe('1.01');
  expect(() => calculatePriorityScore(0, 3, 3)).toThrow(/ratings/);
  expect(() =>
    calculatePriorityScore(1, 2, 3, {
      importance: '0.45',
      urgency: '0.35',
      delayCost: '0.19',
    }),
  ).toThrow(/sum/);
});

test.each([
  [600n, '2026-02-01', 1],
  [599n, '2026-02-01', 2],
  [500n, '2026-02-01', 2],
  [499n, '2026-02-01', 3],
  [400n, '2026-01-31', 3],
  [399n, '2026-02-01', 4],
  [399n, '2026-01-31', 5],
  [0n, '2026-01-01', 5],
])(
  'assigns the exact band for monthly capacity %s and deadline %s',
  (capacity, deadline, rating) => {
    expect(
      assessGoalUrgency({ ...candidate, deadline, monthlyCapacity: money(capacity) }, today),
    ).toMatchObject({
      status: 'estimated',
      rating,
      gap: money(1000n),
      projectedMinor: capacity * 2n,
    });
  },
);

test('preserves non-scoring statuses and rejects incompatible capacity', () => {
  const funded = { ...candidate, id: 'funded', reserved: candidate.target, deadline: null };
  const overdue = { ...candidate, id: 'overdue', deadline: '2025-12-31', monthlyCapacity: null };
  const uncertain = { ...candidate, id: 'uncertain', monthlyCapacity: null };
  const { ranked, unranked } = rankPriorityCandidates([funded, overdue, uncertain], today);
  expect(ranked).toEqual([]);
  expect(unranked.map(({ evidence }) => evidence.status)).toEqual([
    'funded',
    'overdue',
    'uncertain',
  ]);
  expect(unranked.every(({ evidence }) => evidence.explanation && !('rating' in evidence))).toBe(
    true,
  );
  expect(() =>
    assessGoalUrgency({ ...candidate, monthlyCapacity: money(500n, 'JPY') }, today),
  ).toThrow(/same-currency/);
});

test('ranks exact scores and resolves ties by deadline, creation instant and ID', () => {
  expect(() =>
    rankPriorityCandidates([{ ...candidate, createdAt: '2025-12-01T00:00:00' }], today),
  ).toThrow(/canonical UTC/);
  const ties = [
    { ...candidate, id: 'late', deadline: '2026-02-02' },
    { ...candidate, id: 'new', createdAt: '2025-12-02T00:00:00.000Z' },
    { ...candidate, id: 'goal-b' },
    candidate,
  ];
  expect(rankPriorityCandidates(ties, today).ranked.map(({ id }) => id)).toEqual([
    'goal-a',
    'goal-b',
    'new',
    'late',
  ]);
  const higherUrgency = {
    ...candidate,
    id: 'higher-urgency',
    monthlyCapacity: money(400n),
    importance: 3,
  };
  expect(rankPriorityCandidates([higherUrgency, candidate], today).ranked[0].id).toBe(candidate.id);
  const altered = { importance: '0.004', urgency: '0.0045', delayCost: '0.9915' };
  const { ranked } = rankPriorityCandidates([higherUrgency, candidate], today, altered);
  expect(ranked.map(({ id, score }) => [id, score])).toEqual([
    ['higher-urgency', '3.00'],
    ['goal-a', '3.00'],
  ]);
});

test('one-point factor increases are monotone and small weight changes can reverse a tie', () => {
  const baseline = calculatePriorityScore(3, 3, 3);
  for (const factors of [
    [4, 3, 3],
    [3, 4, 3],
    [3, 3, 4],
  ]) {
    expect(calculatePriorityScore(...factors) > baseline).toBe(true);
  }
  const first = { ...candidate, importance: 4, delayCost: 4 };
  const second = {
    ...candidate,
    id: 'goal-b',
    deadline: '2026-01-31',
    monthlyCapacity: money(399n),
    importance: 3,
    delayCost: 1,
  };
  expect(rankPriorityCandidates([first, second], today).ranked[0].id).toBe(second.id);
  expect(
    rankPriorityCandidates([first, second], today, {
      importance: '0.46',
      urgency: '0.34',
      delayCost: '0.20',
    }).ranked[0].id,
  ).toBe(first.id);
});
