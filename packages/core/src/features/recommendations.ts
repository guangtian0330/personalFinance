const rules = [
  {
    need: 'track-spending',
    ruleId: 'need.track-spending',
    featureId: 'transactions',
    reason: '你选择了记录日常收支。收支账本可以集中记录这些交易。',
  },
  {
    need: 'plan-budget',
    ruleId: 'need.plan-budget',
    featureId: 'budgets',
    reason: '你选择了规划每月预算。预算可以比较计划金额和实际支出。',
  },
  {
    need: 'save-for-goal',
    ruleId: 'need.save-for-goal',
    featureId: 'goals',
    reason: '你选择了为目标储蓄。目标模块推出后可以跟踪储蓄进度。',
  },
] as const;

export function recommendFeatures(needs: readonly string[], declinedFeatureIds: readonly string[]) {
  const declared = new Set(needs);
  const declined = new Set(declinedFeatureIds);
  return rules
    .filter((rule) => declared.has(rule.need) && !declined.has(rule.featureId))
    .map(({ ruleId, featureId, reason }) => ({ ruleId, featureId, reason }));
}
