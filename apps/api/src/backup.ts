import {
  API_PREFIX,
  type BackupV1,
  BackupV1Schema,
  BackupValidationSchema,
} from '@finpath/contracts';
import { canTransitionGoal, serializeSafeCsv } from '@finpath/core';
import type { Hono } from 'hono';
import { hashInputs } from './audit-hash.ts';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { readBoundedJson } from './request.ts';

export type BackupReader = {
  read(workspaceId: string, actorId: string): unknown;
  access(workspaceId: string, actorId: string): { cleanTarget: boolean } | null;
};
const backupByteLimit = 2 * 1024 * 1024;

export function registerBackupRoutes(app: Hono<ApiEnvironment>, backup?: BackupReader) {
  const prefix = `${API_PREFIX}/private`;
  function read(workspaceId: string, actorId: string) {
    if (!backup) throw new ApiFailure('SERVICE_UNAVAILABLE');
    let source: unknown;
    try {
      source = backup.read(workspaceId, actorId);
    } catch (error) {
      if (error instanceof RangeError) throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
    if (!source) throw new ApiFailure('NOT_FOUND');
    const result = BackupV1Schema.safeParse(source);
    if (!result.success || result.data.workspaceId !== workspaceId) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    return result.data;
  }

  app.get(`${prefix}/exports/backup`, (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    const text = JSON.stringify(read(workspaceId, actorId));
    if (new TextEncoder().encode(text).length > backupByteLimit) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    return context.body(text, 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="finpath-backup-v1.json"',
    });
  });

  app.get(`${prefix}/exports/csv`, (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    const { journals } = read(workspaceId, actorId);
    const rows = [
      [
        'Date',
        'Description',
        'Transaction',
        'Account',
        'Side',
        'Amount minor',
        'Currency',
        'Category',
      ],
    ];
    for (const journal of journals) {
      for (const posting of journal.postings) {
        rows.push([
          journal.occurredAt,
          journal.description,
          journal.id,
          posting.accountId,
          posting.side,
          posting.amount.amountMinor,
          posting.amount.currency,
          posting.categoryId ?? '',
        ]);
      }
    }
    const text = serializeSafeCsv(rows);
    if (new TextEncoder().encode(text).length > backupByteLimit) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    return context.body(text, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="finpath-journal-v1.csv"',
    });
  });

  app.post(`${prefix}/backups/validate`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!backup) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const access = backup.access(workspaceId, actorId);
    if (!access) throw new ApiFailure('NOT_FOUND');
    const body = BackupV1Schema.safeParse(await readBoundedJson(context.req.raw, backupByteLimit));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    if (body.data.workspaceId !== workspaceId) throw new ApiFailure('NOT_FOUND');
    const counts = reconcileBackup(body.data);
    if (!counts) throw new ApiFailure('UNPROCESSABLE_ENTITY');
    return context.json(
      BackupValidationSchema.parse({
        schemaVersion: 1,
        status: 'valid',
        cleanTarget: access.cleanTarget,
        digest: await hashInputs(body.data),
        counts,
      }),
    );
  });
}

function indexById<Row extends { id: string }>(rows: readonly Row[]) {
  return new Map(rows.map((row) => [row.id, row] as const));
}

function reconcileBackup(data: BackupV1) {
  const accounts = indexById(data.accounts);
  const categories = indexById(data.categories);
  const journals = indexById(data.journals);
  const goals = indexById(data.goals);
  if (
    accounts.size !== data.accounts.length ||
    categories.size !== data.categories.length ||
    journals.size !== data.journals.length ||
    goals.size !== data.goals.length ||
    indexById(data.budgets).size !== data.budgets.length
  )
    return null;

  const categorySlugs = new Set<string>();
  for (const category of data.categories) {
    const slug = JSON.stringify([category.flowType, category.slug]);
    if (categorySlugs.has(slug)) return null;
    categorySlugs.add(slug);
    const ancestors = new Set([category.id]);
    let parent = category.parentId;
    while (parent !== null) {
      const row = categories.get(parent);
      if (
        !row ||
        row.flowType !== category.flowType ||
        ancestors.has(row.id) ||
        ancestors.size >= 3
      )
        return null;
      ancestors.add(parent);
      parent = row.parentId;
    }
  }

  const postings = new Set<string>();
  const accountBalances = new Map<string, bigint>();
  for (const journal of data.journals) {
    const lineage = new Set([journal.id]);
    let original = journal.reversalOfId;
    while (original !== null) {
      const row = journals.get(original);
      if (!row || lineage.has(row.id)) return null;
      lineage.add(row.id);
      original = row.reversalOfId;
    }
    const totals = new Map<string, bigint>();
    for (const posting of journal.postings) {
      const account = accounts.get(posting.accountId);
      const { currency, amountMinor } = posting.amount;
      if (!account || account.currency !== currency || postings.has(posting.id)) return null;
      if (posting.categoryId && categories.get(posting.categoryId)?.flowType !== account.kind)
        return null;
      postings.add(posting.id);
      const signed = BigInt(amountMinor) * (posting.side === 'debit' ? 1n : -1n);
      totals.set(currency, (totals.get(currency) ?? 0n) + signed);
      accountBalances.set(account.id, (accountBalances.get(account.id) ?? 0n) + signed);
    }
    if ([...totals.values()].some((value) => value !== 0n)) return null;
  }

  const periods = new Set<string>();
  const activePeriods = new Set<string>();
  for (const budget of data.budgets) {
    const monthly = budget.periodType === 'monthly';
    const next = new Date(`${budget.periodStart}T00:00:00.000Z`);
    next.setUTCMonth(next.getUTCMonth() + (monthly ? 1 : 12));
    const scope = JSON.stringify([budget.currency, budget.periodType, budget.periodStart]);
    const version = JSON.stringify([scope, budget.version]);
    if (
      budget.periodStart.slice(-2) !== '01' ||
      (!monthly && budget.periodStart.slice(5) !== '01-01') ||
      next.toISOString().slice(0, 10) !== budget.periodEnd ||
      (budget.state === 'draft') !== (budget.effectiveAt === null) ||
      periods.has(version) ||
      (budget.state === 'active' && activePeriods.has(scope)) ||
      new Set(budget.lines.map(({ categoryId }) => categoryId)).size !== budget.lines.length ||
      budget.lines.some(
        ({ categoryId, planned }) =>
          categories.get(categoryId)?.flowType !== 'expense' ||
          planned.currency !== budget.currency,
      )
    )
      return null;
    periods.add(version);
    if (budget.state === 'active') activePeriods.add(scope);
  }

  if (data.goals.filter(({ state }) => state === 'active').length > 3) return null;
  for (const goal of data.goals) {
    if (
      indexById(goal.components).size !== goal.components.length ||
      (goal.type === 'simple' && goal.components.length > 0) ||
      (goal.type === 'composite' &&
        goal.components.reduce((sum, row) => sum + BigInt(row.targetMinor), 0n) !==
          BigInt(goal.targetMinor)) ||
      goal.events.length !== goal.version ||
      goal.events.at(-1)?.newState !== goal.state ||
      goal.events.some(
        (event, index) =>
          event.version !== index + 1 ||
          event.priorState !== (goal.events[index - 1]?.newState ?? null) ||
          (event.priorState === null
            ? event.newState !== 'draft'
            : !canTransitionGoal(event.priorState, event.newState)),
      )
    )
      return null;
  }

  const allocations = new Map(
    data.allocations.map((row) => [JSON.stringify([row.groupId, row.ordinal]), row]),
  );
  if (allocations.size !== data.allocations.length) return null;
  const reserves = new Map<string, bigint>();
  const accountReserves = new Map<string, bigint>();
  for (const row of data.allocations) {
    const account = accounts.get(row.accountId);
    const goal = goals.get(row.goalId);
    const scope = JSON.stringify([row.accountId, row.goalId]);
    if (
      account?.kind !== 'asset' ||
      account.currency !== row.currency ||
      goal?.currency !== row.currency
    )
      return null;
    if (row.ordinal === 1) {
      const released = allocations.get(JSON.stringify([row.groupId, 0]));
      if (
        row.action !== 'reserve' ||
        released?.action !== 'release' ||
        released.accountId !== row.accountId ||
        released.goalId === row.goalId ||
        released.actorId !== row.actorId ||
        released.amountMinor !== row.amountMinor ||
        released.currency !== row.currency ||
        released.at !== row.at
      )
        return null;
    }
    const amount = BigInt(row.amountMinor) * (row.action === 'reserve' ? 1n : -1n);
    reserves.set(scope, (reserves.get(scope) ?? 0n) + amount);
    accountReserves.set(account.id, (accountReserves.get(account.id) ?? 0n) + amount);
  }
  if ([...reserves.values()].some((amount) => amount < 0n)) return null;
  for (const [id, reserved] of accountReserves) {
    if (reserved > 0n && reserved > (accountBalances.get(id) ?? 0n)) return null;
  }

  return {
    accounts: accounts.size,
    journals: journals.size,
    postings: postings.size,
    budgets: data.budgets.length,
    goals: goals.size,
    allocations: allocations.size,
  };
}
