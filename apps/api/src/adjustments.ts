import {
  API_PREFIX,
  RefundSchema,
  ReverseSchema,
  SettlementSchema,
  TransactionResponseSchema,
  type Adjustment,
  type TransactionResponse,
} from '@finpath/contracts';
import {
  createExpenseRefundTransaction,
  createCardSettlementTransaction,
  createReversalTransaction,
  fromJsonMoney,
  type JournalTransaction,
} from '@finpath/core';
import type { openLocalLedger } from '@finpath/persistence/local-sqlite';
import type { LedgerRepository } from '@finpath/persistence/repository';
import type { Context, Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readBoundedJson } from './request.ts';
import { hashInputs } from './audit-hash.ts';
export type Adjustments = ReturnType<typeof openLocalLedger>['adjustments'];
export function registerAdjustments(
  app: Hono<ApiEnvironment>,
  deps: { ledger?: LedgerRepository; adjustments?: Adjustments },
  response: (tx: JournalTransaction) => TransactionResponse,
) {
  const path = `${API_PREFIX}/private/transactions`;
  async function submit(c: Context<ApiEnvironment>, input: Adjustment) {
    const { workspaceId, actorId } = getAuthContext(c);
    const { ledger, adjustments } = deps;
    if (!ledger || !adjustments) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const key = c.req.header('Idempotency-Key');
    if (!key || !/^[!-~]{1,128}$/.test(key)) throw new ApiFailure('INVALID_REQUEST');
    const hash = await hashInputs({ actorId, input });
    const replay = async () => {
      const prior = await ledger.findByIdempotencyKey(workspaceId, key);
      if (prior && prior.requestHash !== hash) throw new ApiFailure('CONFLICT');
      return prior?.transaction;
    };
    const send = (tx: JournalTransaction) =>
      c.json(TransactionResponseSchema.parse(response(tx)), 201);
    const existing = await replay();
    if (existing) return send(existing);
    const version = adjustments.version(workspaceId);
    const accounts = await ledger.listAccounts(workspaceId);
    const base = {
      workspaceId,
      actorId,
      id: crypto.randomUUID(),
      occurredAt: input.data.occurredAt,
      description: input.action === 'reverse' ? input.data.reason : input.data.description,
    };
    let tx: JournalTransaction;
    try {
      if (input.action === 'card-settlement') {
        tx = createCardSettlementTransaction(
          {
            ...base,
            amount: fromJsonMoney(input.data.amount),
            cashAccountId: input.data.cashAccountId,
            cardAccountId: input.data.cardAccountId,
          },
          accounts,
        );
      } else {
        const original = await ledger.getTransaction(workspaceId, input.id).catch((err) => {
          if (err instanceof RangeError) throw new ApiFailure('NOT_FOUND');
          throw err;
        });
        if (
          original.kind === 'reversal' ||
          Date.parse(base.occurredAt) < Date.parse(original.occurredAt)
        )
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        const links = await Promise.all(
          adjustments
            .links(workspaceId, input.id)
            .map((id) => ledger.getTransaction(workspaceId, id)),
        );
        if (links.some((t) => Date.parse(t.occurredAt) > Date.parse(base.occurredAt)))
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        const reversed = new Set(
          links.filter((t) => t.kind === 'reversal').map((t) => t.reversalOfId),
        );
        const priorTransactions = links.filter((t) => !reversed.has(t.id));
        if (input.action === 'reverse') {
          tx = createReversalTransaction(
            { ...base, original, priorTransactions },
            accounts,
          ).reversal;
        } else {
          const expense = original.postings.find((p) => p.side === 'debit');
          if (!expense) throw new ApiFailure('UNPROCESSABLE_ENTITY');
          tx = createExpenseRefundTransaction(
            {
              ...base,
              originalExpense: original,
              priorTransactions,
              expenseAccountId: expense.accountId,
              refundAccountId: input.data.refundAccountId,
              amount: fromJsonMoney(input.data.amount),
            },
            accounts,
          );
        }
      }
      await adjustments.post(tx, key, hash, version);
      return send(tx);
    } catch (error) {
      const raced = await replay();
      if (raced) return send(raced);
      if (hasDatabaseMessage(error, 'RESERVATION_SHORTFALL'))
        throw new ApiFailure('RESERVATION_SHORTFALL');
      if (
        hasDatabaseMessage(error, 'STALE_JOURNAL') ||
        hasDatabaseMessage(error, 'archived posting account')
      )
        throw new ApiFailure('CONFLICT');
      if (
        error instanceof RangeError ||
        error instanceof TypeError ||
        hasDatabaseMessage(error, 'INVALID_CARD')
      )
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
  }
  app.post(`${path}/:id/refund`, async (c) => {
    const parsed = RefundSchema.safeParse(await readBoundedJson(c.req.raw, 4096));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    return submit(c, { action: 'refund', id: c.req.param('id'), data: parsed.data });
  });
  app.post(`${path}/:id/reverse`, async (c) => {
    const parsed = ReverseSchema.safeParse(await readBoundedJson(c.req.raw, 4096));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    return submit(c, { action: 'reverse', id: c.req.param('id'), data: parsed.data });
  });
  app.post(`${path}/card-settlement`, async (c) => {
    const parsed = SettlementSchema.safeParse(await readBoundedJson(c.req.raw, 4096));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    return submit(c, { action: 'card-settlement', data: parsed.data });
  });
}
