import {
  API_PREFIX,
  OnboardingPreferencesSchema,
  StoredOnboardingProgressSchema,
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
    const { declinedFeatureIds = [], ...onboarding } = stored;
    return {
      declinedFeatureIds,
      preferences: OnboardingPreferencesSchema.parse({
        view: 'home',
        featureIds: policy.defaults(auth.workspaceId).enabledFeatureIds,
        reportingCurrency: data.currency,
        timezone: data.timezone,
        onboarding,
        revision: data.revision,
      }),
    };
  }

  app.get(`${API_PREFIX}/private/preferences`, async (context) =>
    context.json((await readProfile(getAuthContext(context))).preferences),
  );

  app.post(`${API_PREFIX}/private/onboarding`, async (context) => {
    const auth = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = OnboardingRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const current = await readProfile(auth);
    const match = context.req.header('If-Match');
    const revision =
      match === undefined
        ? current.preferences.revision
        : Number(/^"(0|[1-9]\d*)"$/.exec(match)?.[1]);
    if (!Number.isSafeInteger(revision)) throw new ApiFailure('INVALID_REQUEST');

    const { step, completed, declinedFeatureIds, includeRuleIds, ...answers } = parsed.data;
    const declined = [...new Set([...current.declinedFeatureIds, ...(declinedFeatureIds ?? [])])];
    const progress = StoredOnboardingProgressSchema.parse({
      ...answers,
      needs: [...new Set(answers.needs)],
      ...(declined.length ? { declinedFeatureIds: declined } : {}),
      step: step ?? 3,
      completed: completed ?? true,
    });
    // Merge decline state only against the same revision read above.
    if (revision !== current.preferences.revision) throw new ApiFailure('CONFLICT');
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
