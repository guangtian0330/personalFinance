import { createFeaturePolicy, FEATURE_MANIFEST } from '@finpath/core';
import { describe, expect, it } from 'vitest';

describe('M03-01 workspace feature dependency policy', () => {
  it('hides dependents without clearing their preference and rejects impossible enables', () => {
    const policy = createFeaturePolicy();
    const initial = policy.defaults('synthetic-a');
    expect(
      policy
        .describe(initial)
        .slice(0, 2)
        .map(({ status }) => status),
    ).toEqual(['enabled', 'enabled']);
    const disabled = policy.setEnabled(initial, 'transactions', false);
    expect(disabled).toEqual({
      ok: true,
      preferences: { workspaceId: 'synthetic-a', enabledFeatureIds: ['budgets'] },
    });
    expect(policy.describe(disabled.preferences)).toContainEqual({
      featureId: 'budgets',
      status: 'available',
      missingDependencies: ['transactions'],
    });
    expect(policy.setEnabled(disabled.preferences, 'budgets', true)).toEqual({
      ok: false,
      reason: 'missing-dependencies',
      missingDependencies: ['transactions'],
    });
    expect(policy.setEnabled(initial, 'goals', true)).toMatchObject({
      ok: false,
      reason: 'coming-soon',
    });
    expect(policy.setEnabled(initial, 'unknown', true)).toMatchObject({
      ok: false,
      reason: 'unknown-feature',
    });
    const restored = policy.setEnabled(disabled.preferences, 'transactions', true);
    expect(policy.describe(restored.preferences)).toContainEqual({
      featureId: 'budgets',
      status: 'enabled',
      missingDependencies: [],
    });
    expect(initial).toEqual(policy.defaults('synthetic-a'));
    expect(policy.defaults('synthetic-b').workspaceId).toBe('synthetic-b');
  });

  it('rejects cycles and references to absent prerequisites regardless of input order', () => {
    const [transactions, budgets] = FEATURE_MANIFEST;
    expect(() => createFeaturePolicy([budgets])).toThrow(/unknown feature dependency/i);
    expect(() =>
      createFeaturePolicy([budgets, { ...transactions, dependencies: ['budgets'] }]),
    ).toThrow(/dependency cycle/i);
    expect(() => createFeaturePolicy([transactions, transactions])).toThrow(/duplicate/i);
    const reversed = createFeaturePolicy([budgets, transactions]);
    expect(reversed.describe(reversed.defaults('synthetic'))).toEqual([
      { featureId: 'transactions', status: 'enabled', missingDependencies: [] },
      { featureId: 'budgets', status: 'enabled', missingDependencies: [] },
    ]);
  });
});
