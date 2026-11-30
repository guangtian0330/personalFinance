import {
  API_PREFIX,
  FxRateSnapshotSchema,
  NetWorthQuerySchema,
  NetWorthResponseSchema,
} from '@finpath/contracts';
import {
  nativeNetWorth,
  rateFraction,
  type CurrencyCode,
  valueNativeSnapshot,
} from '@finpath/core';
import type { ReportRepository, ScenarioRepository } from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readJson } from './request.ts';
import { calendar, effectiveInstant } from './workspace-calendar.ts';

const decimal = (value: bigint | null) => value?.toString() ?? null;

export function registerReportRoutes(
  app: Hono<ApiEnvironment>,
  reports?: ReportRepository,
  scenarios?: ScenarioRepository,
) {
  app.post(`${API_PREFIX}/private/fx-rates`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!reports) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = FxRateSnapshotSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    try {
      rateFraction(body.data.rateDecimal);
      if ((await reports.saveFxRate(workspaceId, actorId, body.data)) === 'conflict') {
        throw new ApiFailure('CONFLICT');
      }
    } catch (error) {
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'FX snapshot requires an active owner or editor')
      ) {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
      throw error;
    }
    return context.json(body.data, 201);
  });

  app.get(`${API_PREFIX}/private/reports/net-worth`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!reports || !scenarios) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const data = NetWorthQuerySchema.safeParse(context.req.query());
    if (!data.success) throw new ApiFailure('INVALID_REQUEST');
    const { asOf, compareAsOf, reportingCurrency } = data.data;
    const settings = await scenarios.settings(workspaceId);
    if (!settings) throw new ApiFailure('NOT_FOUND');
    const localDate = calendar(settings.timezone);
    const snapshot = await nativeReport(reports, workspaceId, asOf, localDate);
    const valuation =
      reportingCurrency === undefined
        ? undefined
        : await valuationReport(
            reports,
            workspaceId,
            localDate,
            snapshot.totals,
            reportingCurrency,
            asOf,
            compareAsOf,
          );
    return context.json(
      NetWorthResponseSchema.parse({
        asOf,
        timezone: settings.timezone,
        ...(valuation === undefined ? {} : { valuation }),
        accounts: snapshot.accounts.map(({ balanceMinor, ...account }) => ({
          ...account,
          balanceMinor: balanceMinor.toString(),
        })),
        totals: snapshot.totals.map(
          ({ currency, assetsMinor, liabilitiesMinor, netWorthMinor, recognizedExpenseMinor }) => ({
            currency,
            assetsMinor: assetsMinor.toString(),
            liabilitiesMinor: liabilitiesMinor.toString(),
            netWorthMinor: netWorthMinor.toString(),
            recognizedExpenseMinor: recognizedExpenseMinor.toString(),
          }),
        ),
      }),
    );
  });
}

async function nativeReport(
  reports: ReportRepository,
  workspaceId: string,
  asOf: string,
  localDate: ReturnType<typeof calendar>,
) {
  const after = new Date(`${asOf}T00:00:00.000Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  try {
    const next = after.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) throw new RangeError('Unsupported as-of date');
    effectiveInstant(asOf, localDate);
    const cutoff = effectiveInstant(next, localDate, true);
    return nativeNetWorth(await reports.nativeMovements(workspaceId, cutoff));
  } catch (error) {
    if (error instanceof RangeError) throw new ApiFailure('UNPROCESSABLE_ENTITY');
    throw error;
  }
}

async function valuationReport(
  reports: ReportRepository,
  workspaceId: string,
  localDate: ReturnType<typeof calendar>,
  native: ReturnType<typeof nativeNetWorth>['totals'],
  currency: CurrencyCode,
  asOf: string,
  compareAsOf?: string,
) {
  const rates = await reports.findFxRates(workspaceId, currency, asOf);
  const current = valueNativeSnapshot(native, currency, rates, asOf);
  const basic = {
    currency,
    totalMinor: decimal(current.totalMinor),
    missingCurrencies: current.missingCurrencies,
    rows: current.rows.map(({ convertedMinor, ...row }) => ({
      ...row,
      convertedMinor: decimal(convertedMinor),
    })),
    investmentReturnMinor: null,
  };
  if (!compareAsOf) return basic;
  const [earlier, priorRates] = await Promise.all([
    nativeReport(reports, workspaceId, compareAsOf, localDate),
    reports.findFxRates(workspaceId, currency, compareAsOf),
  ]);
  const prior = valueNativeSnapshot(earlier.totals, currency, priorRates, compareAsOf);
  const repriced = valueNativeSnapshot(earlier.totals, currency, rates, asOf);
  const movement =
    current.totalMinor === null || prior.totalMinor === null
      ? null
      : current.totalMinor - prior.totalMinor;
  const fx =
    repriced.totalMinor === null || prior.totalMinor === null
      ? null
      : repriced.totalMinor - prior.totalMinor;
  return {
    ...basic,
    comparison: {
      asOf: compareAsOf,
      priorTotalMinor: decimal(prior.totalMinor),
      netWorthMovementMinor: decimal(movement),
      fxMovementMinor: decimal(fx),
      unexplainedMovementMinor: decimal(movement === null || fx === null ? null : movement - fx),
      priorRates: prior.rows.flatMap(({ rate }) => (rate ? [rate] : [])),
      currentRates: repriced.rows.flatMap(({ rate }) => (rate ? [rate] : [])),
      missingCurrencies: [
        ...new Set([
          ...current.missingCurrencies,
          ...prior.missingCurrencies,
          ...repriced.missingCurrencies,
        ]),
      ].sort(),
    },
  };
}
