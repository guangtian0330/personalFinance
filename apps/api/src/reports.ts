import { API_PREFIX, NetWorthQuerySchema, NetWorthResponseSchema } from '@finpath/contracts';
import { nativeNetWorth } from '@finpath/core';
import type { ReportRepository, ScenarioRepository } from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { calendar, effectiveInstant } from './workspace-calendar.ts';

export function registerReportRoutes(
  app: Hono<ApiEnvironment>,
  reports?: ReportRepository,
  scenarios?: ScenarioRepository,
) {
  app.get(`${API_PREFIX}/private/reports/net-worth`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!reports || !scenarios) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const data = NetWorthQuerySchema.safeParse(context.req.query());
    if (!data.success) throw new ApiFailure('INVALID_REQUEST');
    const { asOf } = data.data;
    const settings = await scenarios.settings(workspaceId);
    if (!settings) throw new ApiFailure('NOT_FOUND');
    const after = new Date(`${asOf}T00:00:00.000Z`);
    after.setUTCDate(after.getUTCDate() + 1);
    let cutoff: string;
    try {
      const next = after.toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) throw new RangeError('Unsupported as-of date');
      const localDate = calendar(settings.timezone);
      effectiveInstant(asOf, localDate);
      cutoff = effectiveInstant(next, localDate, true);
    } catch (error) {
      if (error instanceof RangeError) throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
    const snapshot = nativeNetWorth(await reports.nativeMovements(workspaceId, cutoff));
    return context.json(
      NetWorthResponseSchema.parse({
        asOf,
        timezone: settings.timezone,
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
