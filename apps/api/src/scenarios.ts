import {
  API_PREFIX,
  ScenarioListSchema,
  ScenarioRequestSchema,
  ScenarioSnapshotSchema,
} from '@finpath/contracts';
import { applyScenarioOverlay, fromJsonMoney, type MonthlyCashForecastInput } from '@finpath/core';
import type { ReservationRepository, ScenarioRepository } from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { canonicalJson, hashInputs } from './audit-hash.ts';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { forecastMonthlyCash } from './monthly-cash.ts';
import { hasDatabaseMessage, readJson } from './request.ts';

function summarize(result: Awaited<ReturnType<typeof forecastMonthlyCash>>) {
  return result.months.map(({ month, capacity }) => {
    if (!capacity) throw new Error('Missing monthly scenario capacity');
    return {
      month,
      netReceiptsMinor: capacity.netReceiptsMinor?.toString() ?? null,
      essentialsMinor: capacity.essentialsMinor?.toString() ?? null,
      mandatoryDebtMinor: capacity.mandatoryDebtMinor?.toString() ?? null,
      committedMinor: capacity.committedMinor?.toString() ?? null,
      freeMinor: capacity.freeMinor?.toString() ?? null,
      safeCapacityMinor: capacity.safeCapacityMinor?.toString() ?? null,
      closingLiquidMinor: capacity.closingLiquidMinor?.toString() ?? null,
      risk: capacity.risk,
      warnings: capacity.warnings,
    };
  });
}

export function registerScenarioRoutes(
  app: Hono<ApiEnvironment>,
  scenarios?: ScenarioRepository,
  reservations?: ReservationRepository,
) {
  const route = `${API_PREFIX}/private/scenarios`;
  app.get(route, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!scenarios) throw new ApiFailure('SERVICE_UNAVAILABLE');
    return context.json(
      ScenarioListSchema.parse((await scenarios.list(workspaceId)).map((row) => JSON.parse(row))),
    );
  });

  app.post(route, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!scenarios || !reservations) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = ScenarioRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { changes } = body.data;
    const baseline = {
      ...body.data.baseline,
      rules: [...body.data.baseline.rules].sort((left, right) =>
        left.id === right.id ? 0 : left.id < right.id ? -1 : 1,
      ),
    };
    const settings = await scenarios.settings(workspaceId);
    if (!settings) throw new ApiFailure('NOT_FOUND');
    if (settings.currency !== baseline.currency) throw new ApiFailure('UNPROCESSABLE_ENTITY');
    const source = await reservations.fundingPlanSnapshot(
      workspaceId,
      baseline.currency,
      baseline.asOf,
    );
    const target = changes.deadlineDelay
      ? source.goals.find(({ id }) => id === changes.deadlineDelay?.goalId)
      : undefined;
    if (changes.deadlineDelay && !target) throw new ApiFailure('NOT_FOUND');
    try {
      const money = (minor: string) => {
        try {
          return fromJsonMoney({ currency: baseline.currency, amountMinor: minor });
        } catch {
          throw new RangeError('Scenario amount is outside the supported money range');
        }
      };
      const input: MonthlyCashForecastInput = {
        asOf: baseline.asOf,
        timezone: settings.timezone,
        includeAsOfDate: false,
        horizonMonths: baseline.horizonMonths,
        currency: baseline.currency,
        reserveMonths: baseline.reserveMonths,
        warningBuffer: money(baseline.warningBufferMinor),
        essentialMonthlyOutflow:
          baseline.essentialMonthlyOutflowMinor === null
            ? null
            : money(baseline.essentialMonthlyOutflowMinor),
        floorViolationCritical: baseline.floorViolationCritical,
        openingLiquid:
          source.availableByAccount.size === 0
            ? null
            : {
                currency: baseline.currency,
                amountMinor: [...source.availableByAccount.values()].reduce(
                  (sum, amount) => sum + amount,
                  0n,
                ),
              },
        rules: baseline.rules.map(({ endDate, amountMinor, ...rule }) => ({
          ...rule,
          ...(endDate === undefined ? {} : { endDate }),
          amount: amountMinor === null ? null : money(amountMinor),
        })),
        posted: [],
      };
      const candidate = applyScenarioOverlay(input, target ? [target] : [], {
        ...(changes.incomeShock
          ? {
              incomeShock: {
                ruleId: changes.incomeShock.ruleId,
                decreaseMinor: money(changes.incomeShock.decreaseMinor).amountMinor,
              },
            }
          : {}),
        ...(changes.deadlineDelay ? { deadlineDelay: changes.deadlineDelay } : {}),
      });
      const [original, simulated] = await Promise.all([
        forecastMonthlyCash(input),
        forecastMonthlyCash(candidate.input),
      ]);
      const scenarioDeadline = candidate.goals[0]?.deadline;
      const deadlineImpact =
        target?.deadline && scenarioDeadline
          ? { goalId: target.id, baseline: target.deadline, scenario: scenarioDeadline }
          : null;
      const scenarioHash = await hashInputs({ forecastHash: simulated.inputHash, deadlineImpact });
      const id = await hashInputs({
        workspaceId,
        baselineHash: original.inputHash,
        scenarioHash,
        changes,
      });
      const snapshot = ScenarioSnapshotSchema.parse({
        id,
        algorithmId: simulated.algorithmId,
        version: simulated.version,
        baselineHash: original.inputHash,
        scenarioHash,
        assumptions: { baseline, changes },
        baseline: summarize(original),
        scenario: summarize(simulated),
        provenance: 'detachedScenario',
        deadlineImpact,
      });
      const stored = await scenarios.save({
        id,
        workspaceId,
        baselineHash: original.inputHash,
        changesJson: canonicalJson(changes),
        snapshotJson: canonicalJson(snapshot),
        createdBy: actorId,
        createdAt: new Date().toISOString(),
      });
      return context.json(ScenarioSnapshotSchema.parse(JSON.parse(stored)), 201);
    } catch (error) {
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'scenario creation requires an active owner or editor')
      ) {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
      throw error;
    }
  });
}
