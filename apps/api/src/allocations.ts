import {
  API_PREFIX,
  AllocationConfirmationSchema,
  AllocationInputSchema,
  AllocationPreviewSchema,
  AllocationResultSchema,
  AllocationTotalsSchema,
} from '@finpath/contracts';
import { fromJsonMoney, type ReservationRequest } from '@finpath/core';
import type { openLocalLedger } from '@finpath/persistence/local-sqlite';
import type {
  GoalRepository,
  LedgerRepository,
  ReservationRepository,
} from '@finpath/persistence/repository';
import type { Context, Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { readJson, hasDatabaseMessage } from './request.ts';
export type AllocationGuard = ReturnType<typeof openLocalLedger>['allocationGuard'];

export function allocationRoutes(
  app: Hono<ApiEnvironment>,
  goals?: GoalRepository,
  ledger?: LedgerRepository,
  reservations?: ReservationRepository,
  guard?: AllocationGuard,
) {
  const path = API_PREFIX + '/private/goal-allocations';
  const pending = new Map<
    string,
    { ws: string; actor: string; request: ReservationRequest; version: number; expires: number }
  >();
  async function totals(
    ws: string,
    account: Awaited<ReturnType<LedgerRepository['listAccounts']>>[number],
    goalId: string,
  ) {
    const accountId = account.id;
    if (!reservations) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const history = await reservations.history(ws, accountId);
    let total = 0n,
      held = 0n;
    for (const event of history) {
      const delta =
        event.action === 'reserve' ? event.amount.amountMinor : -event.amount.amountMinor;
      total += delta;
      if (event.goalId === goalId) held += delta;
    }
    return AllocationTotalsSchema.parse({
      available:
        account.kind === 'asset' && account.liquidityClass === 'liquid'
          ? String(await reservations.available(ws, accountId))
          : '0',
      reserved: String(total),
      goalReserved: String(held),
    });
  }
  app.get(path + '/:account/:goal/totals', async (c) => {
    const { workspaceId: ws } = getAuthContext(c);
    if (!ledger || !goals || !guard) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const account = c.req.param('account') ?? '',
      goal = c.req.param('goal') ?? '';
    const version = guard.version(ws);
    const source = (await ledger.listAccounts(ws)).find((a) => a.id === account);
    if (!source || !(await goals.get(ws, goal))) throw new ApiFailure('NOT_FOUND');
    const result = await totals(ws, source, goal);
    if (version !== guard.version(ws)) throw new ApiFailure('CONFLICT');
    return c.json(result);
  });
  app.post(path + '/confirm', async (c) => {
    const { workspaceId: ws, actorId } = getAuthContext(c);
    if (!guard) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = AllocationConfirmationSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const entry = pending.get(parsed.data.previewId);
    if (
      !entry ||
      entry.ws !== ws ||
      entry.actor !== actorId ||
      entry.expires < Date.now() ||
      parsed.data.expectedVersion !== entry.version
    )
      throw new ApiFailure('CONFLICT');
    try {
      const events = await guard.commit(entry.version, ws, actorId, entry.request);
      return c.json(
        AllocationResultSchema.parse(
          events.map(({ goalId, groupId, accountId, action, amount }) => ({
            goalId,
            groupId,
            accountId,
            action,
            currency: amount.currency,
            amountMinor: String(amount.amountMinor),
          })),
        ),
      );
    } catch (err) {
      if (
        hasDatabaseMessage(err, 'STALE_ALLOCATION') ||
        hasDatabaseMessage(err, 'insufficient allocatable funds') ||
        hasDatabaseMessage(err, 'release exceeds goal reservation') ||
        hasDatabaseMessage(err, 'ineligible')
      )
        throw new ApiFailure('CONFLICT');
      throw err;
    }
  });
  return async (c: Context<ApiEnvironment>, body: unknown) => {
    const { workspaceId: ws, actorId } = getAuthContext(c);
    if (!goals || !ledger || !guard) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const parsed = AllocationInputSchema.safeParse(body);
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const {
      sourceAccountId: accountId,
      goalId,
      action,
      amountMinor,
      destinationGoalId,
    } = parsed.data;
    const version = guard.version(ws);
    const goal = await goals.get(ws, goalId);
    const dest = destinationGoalId ? await goals.get(ws, destinationGoalId) : goal;
    const account = (await ledger.listAccounts(ws)).find((a) => a.id === accountId);
    if (!goal || !account || !dest) throw new ApiFailure('NOT_FOUND');
    let amount: ReturnType<typeof fromJsonMoney>;
    try {
      amount = fromJsonMoney({ currency: account.currency, amountMinor });
    } catch {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    const current = await totals(ws, account, goalId);
    if (version !== guard.version(ws)) throw new ApiFailure('CONFLICT');
    const eligible =
      account.currency === goal.target.currency &&
      (action === 'release' ||
        (account.kind === 'asset' &&
          account.liquidityClass === 'liquid' &&
          dest.state === 'active' &&
          dest.target.currency === account.currency));
    const gap =
      amount.amountMinor - BigInt(action === 'reserve' ? current.available : current.goalReserved);
    const reason = !eligible ? 'ineligible' : gap > 0n ? 'insufficient' : null;
    const groupId = crypto.randomUUID();
    if (!reason) {
      const request: ReservationRequest = {
        accountId,
        groupId,
        goalId,
        amount,
        at: new Date().toISOString(),
        ...(action === 'reassign' ? { action, destinationGoalId: dest.id } : { action }),
      };
      for (const [id, entry] of pending) if (entry.expires < Date.now()) pending.delete(id);
      if (pending.size >= 512) throw new ApiFailure('SERVICE_UNAVAILABLE');
      pending.set(groupId, { ws, actor: actorId, version, request, expires: Date.now() + 300000 });
    }
    return c.json(
      AllocationPreviewSchema.parse({
        ...current,
        reason,
        shortfall: reason === 'insufficient' ? String(gap) : '0',
        confirmation: reason ? null : { previewId: groupId, expectedVersion: version },
      }),
    );
  };
}
