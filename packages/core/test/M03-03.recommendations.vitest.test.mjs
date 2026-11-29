import { FEATURE_MANIFEST, recommendFeatures } from '@finpath/core';
import { expect, it } from 'vitest';

it('M03-03 returns stable explanations for explicit needs in rule order', () => {
  expect(recommendFeatures([], [])).toEqual([]);
  expect(recommendFeatures(['synthetic-unsupported-answer'], [])).toEqual([]);
  const first = recommendFeatures(
    ['save-for-goal', 'track-spending', 'track-spending', 'plan-budget'],
    [],
  );
  expect(first.map(({ featureId, ruleId }) => [featureId, ruleId])).toEqual([
    ['transactions', 'need.track-spending'],
    ['budgets', 'need.plan-budget'],
    ['goals', 'need.save-for-goal'],
  ]);
  expect(recommendFeatures(['plan-budget', 'track-spending', 'save-for-goal'], [])).toEqual(first);
  for (const { featureId, ruleId, reason } of first) {
    expect(reason.trim()).not.toBe('');
    expect(
      FEATURE_MANIFEST.find((feature) => feature.featureId === featureId)?.recommendationRuleIds,
    ).toContain(ruleId);
  }
  expect(
    recommendFeatures(['plan-budget', 'track-spending', 'save-for-goal'], ['budgets']),
  ).toEqual(first.filter((item) => item.featureId !== 'budgets'));
});
