import {
  API_PREFIX,
  OnboardingPreferencesSchema,
  OnboardingProgressSchema,
  OnboardingRequestSchema,
  OnboardingResponseSchema,
} from '@finpath/contracts';
import { createFeaturePolicy, type AuthContext } from '@finpath/core';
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
  async function preferences(auth: AuthContext) {
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const data = await repository.read(auth.workspaceId, auth.actorId);
    if (!data) throw new ApiFailure('NOT_FOUND');
    const onboarding =
      data.progressJson === null
        ? initialProgress
        : OnboardingProgressSchema.parse(JSON.parse(data.progressJson));
    return OnboardingPreferencesSchema.parse({
      view: 'home',
      featureIds: policy.defaults(auth.workspaceId).enabledFeatureIds,
      reportingCurrency: data.currency,
      timezone: data.timezone,
      onboarding,
      revision: data.revision,
    });
  }

  app.get(`${API_PREFIX}/private/preferences`, async (context) =>
    context.json(await preferences(getAuthContext(context))),
  );

  app.post(`${API_PREFIX}/private/onboarding`, async (context) => {
    const auth = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = OnboardingRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const current = await preferences(auth);
    const match = context.req.header('If-Match');
    const revision =
      match === undefined ? current.revision : Number(/^"(0|[1-9]\d*)"$/.exec(match)?.[1]);
    if (!Number.isSafeInteger(revision)) throw new ApiFailure('INVALID_REQUEST');

    const { step, completed, ...answers } = parsed.data;
    const progress = OnboardingProgressSchema.parse({
      ...answers,
      needs: [...new Set(answers.needs)],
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
    return context.json(
      OnboardingResponseSchema.parse({
        recommendations: [],
        preferences: await preferences(auth),
      }),
    );
  });
}
