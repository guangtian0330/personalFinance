import {
  API_PREFIX,
  DashboardPreferencesSchema,
  FeaturePreferencesUpdateSchema,
  OnboardingPreferencesSchema,
  StoredOnboardingProgressSchema,
  type DashboardPreferences,
  OnboardingRequestSchema,
  OnboardingResponseSchema,
} from '@finpath/contracts';
import { createFeaturePolicy, recommendFeatures, type AuthContext } from '@finpath/core';
import type { OnboardingProfileRepository } from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { readJson } from './request.ts';

const initialProgress = { step: 1, completed: false, needs: [] } as const;
const policy = createFeaturePolicy();

export function registerOnboardingRoutes(
  app: Hono<ApiEnvironment>,
  repository: OnboardingProfileRepository | undefined,
): void {
  async function readProfile(auth: AuthContext) {
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const data = await repository.read(auth.workspaceId, auth.actorId);
    if (!data) throw new ApiFailure('NOT_FOUND');
    const stored = StoredOnboardingProgressSchema.parse(
      data.progressJson === null ? initialProgress : JSON.parse(data.progressJson),
    );
    const { declinedFeatureIds = [], enabledFeatureIds, ...onboarding } = stored;
    return {
      declinedFeatureIds,
      stored,
      preferences: OnboardingPreferencesSchema.parse({
        view: 'home',
        featureIds: enabledFeatureIds ?? policy.defaults(auth.workspaceId).enabledFeatureIds,
        reportingCurrency: data.currency,
        timezone: data.timezone,
        onboarding,
        revision: data.revision,
      }),
    };
  }

  const path = `${API_PREFIX}/private/preferences`;
  function dashboard(
    workspaceId: string,
    profile: Awaited<ReturnType<typeof readProfile>>,
  ): DashboardPreferences {
    const { preferences, declinedFeatureIds } = profile;
    return DashboardPreferencesSchema.parse({
      ...preferences,
      features: policy.describe({ workspaceId, enabledFeatureIds: preferences.featureIds }),
      recommendations: preferences.onboarding.completed
        ? recommendFeatures(preferences.onboarding.needs, declinedFeatureIds)
        : [],
    });
  }

  app.get(path, async (context) => {
    const auth = getAuthContext(context);
    const current = await readProfile(auth);
    return context.json(
      context.req.query('includeFeatures') === 'true'
        ? dashboard(auth.workspaceId, current)
        : current.preferences,
    );
  });

  app.put(path, async (context) => {
    const auth = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = FeaturePreferencesUpdateSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const current = await readProfile(auth);
    const revision = expectedRevision(context.req.header('If-Match'), current.preferences.revision);
    const featureIds = [...new Set(parsed.data.featureIds)];
    const states = new Map(
      policy
        .describe({ workspaceId: auth.workspaceId, enabledFeatureIds: featureIds })
        .map((state) => [state.featureId, state.status]),
    );
    const prior = new Set(current.preferences.featureIds);
    if (
      featureIds.some((id) => !states.has(id) || (!prior.has(id) && states.get(id) !== 'enabled'))
    ) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    const stored = StoredOnboardingProgressSchema.parse({
      ...current.stored,
      enabledFeatureIds: featureIds,
    });
    const saved = await repository.save(
      auth.workspaceId,
      auth.actorId,
      JSON.stringify(stored),
      revision,
    );
    if (!saved) throw new ApiFailure('CONFLICT');
    return context.json(dashboard(auth.workspaceId, await readProfile(auth)));
  });

  app.post(`${API_PREFIX}/private/onboarding`, async (context) => {
    const auth = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = OnboardingRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const current = await readProfile(auth);
    const revision = expectedRevision(context.req.header('If-Match'), current.preferences.revision);

    const { step, completed, declinedFeatureIds, includeRuleIds, ...answers } = parsed.data;
    const declined = [...new Set([...current.declinedFeatureIds, ...(declinedFeatureIds ?? [])])];
    const progress = StoredOnboardingProgressSchema.parse({
      ...answers,
      ...(current.stored.enabledFeatureIds === undefined
        ? {}
        : { enabledFeatureIds: current.stored.enabledFeatureIds }),
      needs: [...new Set(answers.needs)],
      ...(declined.length ? { declinedFeatureIds: declined } : {}),
      step: step ?? 3,
      completed: completed ?? true,
    });
    const saved = await repository.save(
      auth.workspaceId,
      auth.actorId,
      JSON.stringify(progress),
      revision,
    );
    if (!saved) throw new ApiFailure('CONFLICT');
    const updated = await readProfile(auth);
    const { onboarding } = updated.preferences;
    const recommendations = onboarding.completed
      ? recommendFeatures(onboarding.needs, updated.declinedFeatureIds)
      : [];
    return context.json(
      OnboardingResponseSchema.parse({
        recommendations: includeRuleIds
          ? recommendations
          : recommendations.map(({ featureId, reason }) => ({ featureId, reason })),
        preferences: updated.preferences,
      }),
    );
  });
}

function expectedRevision(match: string | undefined, current: number): number {
  const revision = match === undefined ? current : Number(/^"(0|[1-9]\d*)"$/.exec(match)?.[1]);
  if (!Number.isSafeInteger(revision)) throw new ApiFailure('INVALID_REQUEST');
  if (revision !== current) throw new ApiFailure('CONFLICT');
  return revision;
}
