import { expect, test } from 'vitest';
import { proposeFundingPlan, rankPriorityCandidates } from '../dist/index.js';

const currency = 'CAD';
const money = (amountMinor) => ({ currency, amountMinor });

function nextInteger(seed) {
  let state = seed;
  return (maximum) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % maximum;
  };
}

test('bounded generated proposals preserve cash, per-goal gap, protected constraints and active slots', () => {
  const next = nextInteger(0x0506);
  const sampledActiveCounts = new Set();
  for (let sample = 0; sample < 120; sample += 1) {
    const activeCount = next(4);
    sampledActiveCounts.add(activeCount);
    const months = Array.from({ length: 1 + next(6) }, (_, index) => ({
      month: `2028-0${index + 1}`,
      capacityMinor: BigInt(next(901)),
    }));
    const count = 1 + next(6);
    const candidates = Array.from({ length: count }, (_, index) => ({
      id: `synthetic-${index}`,
      gapMinor: BigInt(1 + next(1001)),
      remainingMonths: 1 + next(9),
      active: index < activeCount,
      protectedMinor: next(4) === 0 ? BigInt(1 + next(201)) : 0n,
    }));
    const result = proposeFundingPlan(months, candidates, activeCount);
    expect(proposeFundingPlan(months, candidates, activeCount)).toEqual(result);
    if (result.status === 'infeasible') {
      expect(result.lines).toEqual([]);
      expect(result.warnings[0]).toMatch(/^PROTECTED_/);
      continue;
    }
    const used = new Set();
    for (const month of months) {
      const lines = result.lines.filter((line) => line.month === month.month);
      expect(
        lines.every(
          ({ proposedMinor, shortfallMinor }) =>
            BigInt(proposedMinor) >= 0n && BigInt(shortfallMinor) >= 0n,
        ),
      ).toBe(true);
      expect(
        lines.reduce((total, { proposedMinor }) => total + BigInt(proposedMinor), 0n),
      ).toBeLessThanOrEqual(month.capacityMinor);
      for (const line of lines) if (line.proposedMinor !== '0') used.add(line.goalId);
    }
    expect(used.size).toBeLessThanOrEqual(3);
    expect(
      activeCount + candidates.filter((goal) => !goal.active && used.has(goal.id)).length,
    ).toBeLessThanOrEqual(3);
    for (const goal of candidates) {
      const positive = result.lines
        .filter(({ goalId, proposedMinor }) => goalId === goal.id && proposedMinor !== '0')
        .map(({ proposedMinor }) => BigInt(proposedMinor));
      expect(positive.reduce((sum, value) => sum + value, 0n)).toBeLessThanOrEqual(goal.gapMinor);
      if (goal.protectedMinor > 0n)
        expect(positive.every((amount) => amount === goal.protectedMinor)).toBe(true);
    }
  }
  expect([...sampledActiveCounts].sort()).toEqual([0, 1, 2, 3]);
});

test('ranking preserves order under input permutation and explains a one-point weight sensitivity edge', () => {
  const at = '2028-01-01';
  const first = {
    id: 'first',
    createdAt: '2027-12-01T00:00:00.000Z',
    deadline: '2028-02-01',
    target: money(1000n),
    reserved: money(0n),
    monthlyCapacity: money(500n),
    remainingMonths: 2,
    importance: 4,
    delayCost: 4,
  };
  const second = {
    ...first,
    id: 'second',
    deadline: '2028-01-31',
    monthlyCapacity: money(399n),
    importance: 3,
    delayCost: 1,
  };
  const order = (input, policy) =>
    rankPriorityCandidates(input, at, policy).ranked.map(({ id, score, evidence }) => [
      id,
      score,
      evidence.rating,
    ]);
  const baseline = [
    ['second', '3.30', 5],
    ['first', '3.30', 2],
  ];
  expect(order([first, second])).toEqual(baseline);
  expect(order([second, first])).toEqual(baseline);
  expect(
    order([second, first], { importance: '0.46', urgency: '0.34', delayCost: '0.20' }),
  ).toEqual([
    ['first', '3.32', 2],
    ['second', '3.28', 5],
  ]);
});

test('one minor-unit remainder survives rounding and amounts beyond JS safe integer', () => {
  const gap = 9007199254740993n;
  const proposal = proposeFundingPlan(
    [
      { month: '2028-01', capacityMinor: gap },
      { month: '2028-02', capacityMinor: gap },
    ],
    [{ id: 'exact', gapMinor: gap, remainingMonths: 2, active: true, protectedMinor: 0n }],
    1,
  );
  expect(proposal.lines.map(({ proposedMinor }) => proposedMinor)).toEqual([
    '4503599627370497',
    '4503599627370496',
  ]);
});
