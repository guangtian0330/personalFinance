export interface FeatureDefinition {
  readonly featureId: string;
  readonly status: 'available' | 'comingSoon';
  readonly dependencies: readonly string[];
  readonly defaultVisible: boolean;
  readonly access: 'workspace-member';
  readonly description: string;
  readonly entrypoint: string;
  readonly recommendationRuleIds: readonly string[];
}

export const FEATURE_MANIFEST = [
  {
    featureId: 'transactions',
    status: 'available',
    dependencies: [],
    defaultVisible: true,
    access: 'workspace-member',
    description: 'Record income, expenses and transfers.',
    entrypoint: 'transactions',
    recommendationRuleIds: ['need.track-spending'],
  },
  {
    featureId: 'budgets',
    status: 'available',
    dependencies: ['transactions'],
    defaultVisible: true,
    access: 'workspace-member',
    description: 'Plan spending and reconcile actual expense.',
    entrypoint: 'budgets',
    recommendationRuleIds: ['need.plan-budget'],
  },
  {
    featureId: 'goals',
    status: 'comingSoon',
    dependencies: [],
    defaultVisible: false,
    access: 'workspace-member',
    description: 'Plan and track savings goals.',
    entrypoint: 'goals',
    recommendationRuleIds: ['need.save-for-goal'],
  },
  {
    featureId: 'reports',
    status: 'comingSoon',
    dependencies: ['transactions'],
    defaultVisible: false,
    access: 'workspace-member',
    description: 'Review financial history and balances.',
    entrypoint: 'reports',
    recommendationRuleIds: [],
  },
] as const satisfies readonly FeatureDefinition[];

export interface WorkspaceFeaturePreferences {
  readonly workspaceId: string;
  readonly enabledFeatureIds: readonly string[];
}

export interface WorkspaceFeature {
  readonly featureId: string;
  readonly status: 'enabled' | 'available' | 'comingSoon';
  readonly missingDependencies: readonly string[];
}

export type FeatureChange =
  | { readonly ok: true; readonly preferences: WorkspaceFeaturePreferences }
  | {
      readonly ok: false;
      readonly reason: 'unknown-feature' | 'coming-soon' | 'missing-dependencies';
      readonly missingDependencies: readonly string[];
    };

export function createFeaturePolicy(definitions: readonly FeatureDefinition[] = FEATURE_MANIFEST) {
  const byId = new Map<string, FeatureDefinition>();
  for (const definition of definitions) {
    if (!definition.featureId || byId.has(definition.featureId)) {
      throw new RangeError(`Duplicate or empty feature ID: ${definition.featureId}`);
    }
    byId.set(definition.featureId, definition);
  }
  const ordered: FeatureDefinition[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string): void {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new RangeError(`Feature dependency cycle: ${id}`);
    const definition = byId.get(id);
    if (!definition) throw new RangeError(`Unknown feature dependency: ${id}`);
    visiting.add(id);
    for (const dependency of definition.dependencies) visit(dependency);
    visiting.delete(id);
    visited.add(id);
    ordered.push(definition);
  }
  for (const id of byId.keys()) visit(id);

  function describe(preferences: WorkspaceFeaturePreferences): WorkspaceFeature[] {
    const requested = new Set(preferences.enabledFeatureIds);
    const enabled = new Set<string>();
    const states = new Map<string, WorkspaceFeature>();
    for (const feature of ordered) {
      const { featureId, status, dependencies } = feature;
      const missingDependencies = dependencies.filter((dependency) => !enabled.has(dependency));
      if (status === 'available' && requested.has(featureId) && missingDependencies.length === 0) {
        enabled.add(featureId);
      }
      states.set(featureId, {
        featureId,
        status: enabled.has(featureId) ? 'enabled' : status,
        missingDependencies,
      });
    }
    return [...states.values()];
  }

  return {
    defaults(workspaceId: string): WorkspaceFeaturePreferences {
      return {
        workspaceId,
        enabledFeatureIds: ordered
          .filter((item) => item.defaultVisible)
          .map((item) => item.featureId),
      };
    },
    describe,
    setEnabled(
      preferences: WorkspaceFeaturePreferences,
      featureId: string,
      enable: boolean,
    ): FeatureChange {
      const feature = describe(preferences).find((item) => item.featureId === featureId);
      if (!feature) return { ok: false, reason: 'unknown-feature', missingDependencies: [] };
      if (enable && feature.status === 'comingSoon') {
        return {
          ok: false,
          reason: 'coming-soon',
          missingDependencies: feature.missingDependencies,
        };
      }
      if (enable && feature.missingDependencies.length) {
        return {
          ok: false,
          reason: 'missing-dependencies',
          missingDependencies: feature.missingDependencies,
        };
      }
      const next = new Set(preferences.enabledFeatureIds);
      if (enable) next.add(featureId);
      else next.delete(featureId);
      return { ok: true, preferences: { ...preferences, enabledFeatureIds: [...next] } };
    },
  };
}
