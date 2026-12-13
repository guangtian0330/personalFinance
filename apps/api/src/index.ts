import { registerAdjustments, type Adjustments } from './adjustments.ts';
import { registerAccounts, type AccountAdmin } from './accounts.ts';
import { registerPrivacy, type PrivacyDependencies } from './privacy.ts';
import { type BackupReader, registerBackupRoutes } from './backup.ts';
import { registerCsvImportRoutes } from './csv-import.ts';
import { registerReportRoutes } from './reports.ts';
import { registerRetirementRoutes } from './retirement.ts';
import { registerCarPurchaseRoutes } from './car-purchase.ts';
import { registerScenarioRoutes } from './scenarios.ts';
import { registerFundingPlanRoutes } from './funding-plans.ts';
import { hasDatabaseMessage, readJson } from './request.ts';
import { registerGoalRoutes } from './goals.ts';
import { registerOnboardingRoutes } from './onboarding.ts';
import {
  API_PREFIX,
  NetWorthQuerySchema,
  AccountResponseSchema,
  ActivateBudgetRequestSchema,
  BudgetDraftSchema,
  BudgetListSchema,
  BudgetVarianceQuerySchema,
  BudgetVarianceResponseSchema,
  BudgetVersionSchema,
  DashboardQuerySchema,
  CategoryResponseSchema,
  CreateCategoryRequestSchema,
  EditCategoryRequestSchema,
  CreateTransactionRequestSchema,
  EmptyQuerySchema,
  HealthCheckRequestSchema,
  HealthResponseSchema,
  TransactionPageResponseSchema,
  TransactionQuerySchema,
  TransactionResponseSchema,
  type AccountResponse,
  type CreateTransactionRequest,
  type TransactionResponse,
  type HealthResponse,
} from '@finpath/contracts';
import {
  createExpenseTransaction,
  createIncomeTransaction,
  createTransferTransaction,
  fromJsonMoney,
  toJsonMoney,
} from '@finpath/core';
import type { BudgetVersion, JournalTransaction } from '@finpath/core';
import type {
  BudgetRepository,
  CategoryRepository,
  FundingPlanRepository,
  LedgerRepository,
  GoalRepository,
  OnboardingProfileRepository,
  ReservationRepository,
  ReportRepository,
  ScenarioRepository,
} from '@finpath/persistence/repository';
import { Hono } from 'hono';
import { ApiFailure, errorResponse, type ApiEnvironment } from './errors.ts';
import {
  AuthConfigurationError,
  assertLocalMockRequest,
  createAuthProvider,
  getAuthContext,
  requireAuth,
  type AuthConfiguration,
} from './auth.ts';

export function createApp(
  authConfig: AuthConfiguration = { runtime: 'deployed' },
  dependencies: PrivacyDependencies & {
    readonly standaloneOwner?: { readonly actorId: string; readonly workspaceId: string };
    readonly loopbackPort?: number;
    readonly allocationGuard?: import('./allocations.ts').AllocationGuard;
    readonly adjustments?: Adjustments;
    readonly accountAdmin?: AccountAdmin;
    readonly membershipRole?: (workspaceId: string, actorId: string) => string | null;
    readonly ledger?: LedgerRepository;
    readonly backup?: BackupReader;
    readonly categories?: CategoryRepository;
    readonly budgets?: BudgetRepository;
    readonly goals?: GoalRepository;
    readonly reservations?: ReservationRepository;
    readonly reports?: ReportRepository;
    readonly scenarios?: ScenarioRepository;
    readonly fundingPlans?: FundingPlanRepository;
    readonly onboarding?: OnboardingProfileRepository;
  } = {},
) {
  // Construct before listening: unsafe mock configurations fail at startup.
  const standardProvider = createAuthProvider(authConfig);
  const owner = dependencies.standaloneOwner && Object.freeze({ ...dependencies.standaloneOwner });
  if (
    owner &&
    (authConfig.runtime !== 'local-node' ||
      authConfig.sessions ||
      authConfig.mockAuth === 'true' ||
      !dependencies.membershipRole ||
      !dependencies.loopbackPort)
  )
    throw new AuthConfigurationError();
  const authProvider = owner
    ? {
        authenticate: async () =>
          dependencies.membershipRole?.(owner.workspaceId, owner.actorId) === 'owner'
            ? owner
            : null,
      }
    : standardProvider;
  const loopbackPort = dependencies.loopbackPort;
  const localMock = authConfig.mockAuth === 'true';
  const app = new Hono<ApiEnvironment>();
  const health: HealthResponse = HealthResponseSchema.parse({
    status: 'ok',
    service: 'finpath-api',
  });

  app.use('*', async (context, next) => {
    const requestId = crypto.randomUUID();
    context.set('requestId', requestId);
    context.header('X-Request-Id', requestId);
    context.header('Cache-Control', 'no-store');
    context.set('auth', null);
    // Worker-style bindings arrive at dispatch, never from request headers.
    // A deployed handler cannot enable mock auth, even if labelled development.
    if (
      localMock &&
      [context.env?.APP_ENV, context.env?.NODE_ENV, context.env?.MOCK_AUTH].some(
        (value) => value !== undefined,
      )
    ) {
      throw new AuthConfigurationError();
    }
    createAuthProvider({ runtime: 'deployed', mockAuth: context.env?.MOCK_AUTH });
    await next();
  });

  app.onError((error, context) =>
    errorResponse(context, error instanceof ApiFailure ? error.code : 'INTERNAL_ERROR'),
  );
  app.notFound((context) => errorResponse(context, 'NOT_FOUND'));

  // Compatibility route keeps the M00-02 response and method semantics.
  app.get('/health', (context) => context.json(health));

  app.use(
    `${API_PREFIX}/private/*`,
    async (context, next) => {
      if (localMock || owner) assertLocalMockRequest(context.req.raw, loopbackPort);
      await next();
    },
    requireAuth(
      authProvider,
      authConfig.sessions !== undefined || !!owner,
      owner ? new URL('http://127.0.0.1:' + loopbackPort).origin : authConfig.sessions?.origin,
      dependencies.membershipRole,
    ),
  );

  app.use(`${API_PREFIX}/*`, async (context, next) => {
    // URLSearchParams preserves empty names that router query helpers may drop.
    const url = new URL(context.req.url);
    const query = uniqueQueryParams(url);
    const transactionList =
      url.pathname === `${API_PREFIX}/private/transactions` && context.req.method === 'GET';
    const varianceQuery =
      context.req.method === 'GET' &&
      /^\/api\/v1\/private\/budgets\/[^/]+\/variance$/.test(url.pathname);
    const netWorthQuery =
      context.req.method === 'GET' && url.pathname === `${API_PREFIX}/private/reports/net-worth`;
    const querySchema = netWorthQuery
      ? NetWorthQuerySchema
      : transactionList
        ? TransactionQuerySchema
        : varianceQuery
          ? BudgetVarianceQuerySchema
          : context.req.method === 'GET' && url.pathname === `${API_PREFIX}/private/preferences`
            ? DashboardQuerySchema
            : EmptyQuerySchema;
    const valid = query !== null && querySchema.safeParse(query).success;
    if (!valid) {
      throw new ApiFailure('INVALID_REQUEST');
    }
    await next();
  });

  registerAdjustments(app, dependencies, toTransactionResponse);
  registerAccounts(app, dependencies.accountAdmin);
  registerPrivacy(app, dependencies, authConfig.sessions?.origin);
  const sessionHost = authConfig.sessions;
  if (sessionHost?.handle) {
    const handle = sessionHost.handle.bind(sessionHost);
    app.post(`${API_PREFIX}/auth/*`, (context) => handle(context.req.raw));
  }

  registerOnboardingRoutes(app, dependencies.onboarding);
  registerGoalRoutes(
    app,
    dependencies.goals,
    dependencies.ledger,
    dependencies.reservations,
    dependencies.allocationGuard,
  );
  registerFundingPlanRoutes(app, dependencies.reservations, dependencies.fundingPlans);
  registerScenarioRoutes(app, dependencies.scenarios, dependencies.reservations);
  registerCarPurchaseRoutes(app, dependencies);
  registerRetirementRoutes(app, dependencies);
  registerReportRoutes(app, dependencies.reports, dependencies.scenarios);
  registerCsvImportRoutes(app, dependencies);
  registerBackupRoutes(app, dependencies.backup);

  app.get(`${API_PREFIX}/health`, (context) => context.json(health));

  // Protected, read-only smoke endpoint; no profile or financial API yet.
  app.get(`${API_PREFIX}/private/health`, (context) => {
    getAuthContext(context);
    return context.json(health);
  });

  app.get(`${API_PREFIX}/private/accounts`, async (context) => {
    const auth = getAuthContext(context);
    const ledger = requireLedger(dependencies.ledger);
    const accounts = await ledger.listAccounts(auth.workspaceId);
    const response: AccountResponse[] = accounts.map((account) =>
      AccountResponseSchema.parse({
        id: account.id,
        name: account.name,
        kind: account.kind,
        currency: account.currency,
        liquidityClass: account.liquidityClass,
      }),
    );
    return context.json(response);
  });

  const categoryPath = `${API_PREFIX}/private/categories`;
  app.get(categoryPath, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const categories = dependencies.categories;
    if (!categories) throw new ApiFailure('INTERNAL_ERROR');
    const items = await categories.list(
      workspaceId,
      !authConfig.sessions ||
        dependencies.membershipRole?.(workspaceId, getAuthContext(context).actorId) === 'owner',
    );
    return context.json(items.map((item) => CategoryResponseSchema.parse(item)));
  });

  app.post(categoryPath, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const categories = dependencies.categories;
    if (!categories) throw new ApiFailure('INTERNAL_ERROR');
    const parsed = CreateCategoryRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const category = await categoryWrite(() =>
      categories.create(workspaceId, crypto.randomUUID(), {
        ...parsed.data,
        parentId: parsed.data.parentId ?? null,
      }),
    );
    return context.json(CategoryResponseSchema.parse(category), 201);
  });

  app.patch(`${categoryPath}/:id`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const categories = dependencies.categories;
    if (!categories) throw new ApiFailure('INTERNAL_ERROR');
    const parsed = EditCategoryRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const { name, parentId } = parsed.data;
    const category = await categoryWrite(() =>
      categories.edit(workspaceId, context.req.param('id'), {
        name,
        ...(parentId === undefined ? {} : { parentId }),
      }),
    );
    return context.json(CategoryResponseSchema.parse(category));
  });

  app.post(`${categoryPath}/:id/archive`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const categories = dependencies.categories;
    if (!categories) throw new ApiFailure('INTERNAL_ERROR');
    const category = await categories.archive(
      workspaceId,
      context.req.param('id'),
      new Date().toISOString(),
    );
    if (!category) throw new ApiFailure('NOT_FOUND');
    return context.json(CategoryResponseSchema.parse(category));
  });

  const budgetsPath = `${API_PREFIX}/private/budgets`;
  app.get(budgetsPath, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const budgets = requireBudgets(dependencies.budgets);
    const versions = await budgets.list(workspaceId);
    return context.json(BudgetListSchema.parse(versions.map(toBudgetVersionResponse)));
  });

  app.post(budgetsPath, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    const budgets = requireBudgets(dependencies.budgets);
    const parsed = BudgetDraftSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const id = crypto.randomUUID();
    try {
      const lines = parsed.data.lines.map(({ categoryId, planned }) => ({
        categoryId,
        planned: fromJsonMoney(planned),
      }));
      await budgets.createDraft(workspaceId, actorId, id, { ...parsed.data, lines });
    } catch (error) {
      if (
        error instanceof RangeError ||
        error instanceof TypeError ||
        hasDatabaseMessage(error, 'budget lines require a draft')
      ) {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
      throw error;
    }
    const created = await budgets.get(workspaceId, id);
    if (!created) throw new ApiFailure('INTERNAL_ERROR');
    return context.json(toBudgetVersionResponse(created), 201);
  });

  app.post(`${budgetsPath}/:id/activate`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const budgets = requireBudgets(dependencies.budgets);
    const id = context.req.param('id');
    const parsed = ActivateBudgetRequestSchema.safeParse(await readJson(context.req.raw));
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const match = context.req.header('If-Match');
    const expectedActive =
      match === undefined ? undefined : Number(/^"(0|[1-9]\d*)"$/.exec(match)?.[1]);
    if (expectedActive !== undefined && !Number.isSafeInteger(expectedActive)) {
      throw new ApiFailure('INVALID_REQUEST');
    }
    const prior = await budgets.get(workspaceId, id);
    if (!prior) throw new ApiFailure('NOT_FOUND');
    if (prior.state === 'active' && prior.revision === parsed.data.expectedVersion + 1) {
      return context.json(toBudgetVersionResponse(prior));
    }
    try {
      await budgets.activate(
        workspaceId,
        id,
        parsed.data.expectedVersion,
        new Date().toISOString(),
        expectedActive,
      );
    } catch (error) {
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'invalid budget version transition') ||
        hasDatabaseMessage(error, 'UNIQUE constraint failed: budget_versions.')
      ) {
        const raced = await budgets.get(workspaceId, id);
        if (raced?.state === 'active' && raced.revision === parsed.data.expectedVersion + 1) {
          return context.json(toBudgetVersionResponse(raced));
        }
        throw new ApiFailure('CONFLICT');
      }
      if (hasDatabaseMessage(error, 'budget activation requires current expense categories')) {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
      throw error;
    }
    const active = await budgets.get(workspaceId, id);
    if (!active) throw new ApiFailure('INTERNAL_ERROR');
    return context.json(toBudgetVersionResponse(active));
  });

  app.get(`${API_PREFIX}/private/budgets/:id/variance`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const budgets = requireBudgets(dependencies.budgets);
    const includeTransactions = context.req.query('includeTransactions') === 'true';
    const report = await budgets.getVariance(
      workspaceId,
      context.req.param('id'),
      includeTransactions,
    );
    if (!report) throw new ApiFailure('NOT_FOUND');
    return context.json(
      BudgetVarianceResponseSchema.parse({
        ...report,
        lines: report.lines.map((line) => ({
          categoryId: line.categoryId,
          plannedMinor: line.plannedMinor.toString(),
          actualMinor: line.actualMinor.toString(),
          varianceMinor: line.varianceMinor.toString(),
          ...(includeTransactions ? { transactionIds: line.transactionIds ?? [] } : {}),
        })),
      }),
    );
  });

  app.get(`${API_PREFIX}/private/transactions`, async (context) => {
    const auth = getAuthContext(context);
    const ledger = requireLedger(dependencies.ledger);
    const parsedQuery = TransactionQuerySchema.safeParse(
      uniqueQueryParams(new URL(context.req.url)),
    );
    if (!parsedQuery.success) throw new ApiFailure('INVALID_REQUEST');
    const pageSize = Number(parsedQuery.data.pageSize ?? '50');
    if (pageSize > 100) throw new ApiFailure('INVALID_REQUEST');
    let cursor: { occurredAt: string; id: string } | undefined;
    if (parsedQuery.data.cursor) {
      const decoded = decodeCursor(parsedQuery.data.cursor);
      if (!decoded) throw new ApiFailure('INVALID_REQUEST');
      cursor = decoded;
    }
    const page = await ledger.listTransactions(auth.workspaceId, pageSize, cursor);
    const lastItem = page.items.at(-1);
    const nextCursor =
      page.hasMore && lastItem
        ? encodeCursor({ occurredAt: lastItem.occurredAt, id: lastItem.id })
        : null;
    const response = TransactionPageResponseSchema.parse({
      items: page.items.map(toTransactionResponse),
      nextCursor,
    });
    return context.json(response);
  });

  app.post(`${API_PREFIX}/private/transactions`, async (context) => {
    const auth = getAuthContext(context);
    const ledger = requireLedger(dependencies.ledger);
    if (
      context.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
    ) {
      throw new ApiFailure('INVALID_REQUEST');
    }
    const idempotencyKey = context.req.header('Idempotency-Key');
    if (!idempotencyKey || !/^[\x21-\x7E]{1,128}$/.test(idempotencyKey)) {
      throw new ApiFailure('INVALID_REQUEST');
    }
    let input: unknown;
    try {
      input = await context.req.json<unknown>();
    } catch {
      throw new ApiFailure('INVALID_REQUEST');
    }
    const parsed = CreateTransactionRequestSchema.safeParse(input);
    if (!parsed.success) throw new ApiFailure('INVALID_REQUEST');
    const request = parsed.data;
    const requestHash = await hashRequest(request);

    const previous = await ledger.findByIdempotencyKey(auth.workspaceId, idempotencyKey);
    if (previous) {
      if (previous.requestHash !== requestHash) throw new ApiFailure('CONFLICT');
      return context.json(
        TransactionResponseSchema.parse(toTransactionResponse(previous.transaction)),
        201,
      );
    }

    const accounts = await ledger.listAccounts(auth.workspaceId);
    const journalInput = {
      id: crypto.randomUUID(),
      workspaceId: auth.workspaceId,
      actorId: auth.actorId,
      occurredAt: request.occurredAt,
      description: request.description,
    };
    const amount = (() => {
      try {
        return fromJsonMoney(request.amount);
      } catch {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
    })();
    let transaction: JournalTransaction;
    try {
      if (request.kind === 'income') {
        transaction = createIncomeTransaction(
          {
            ...journalInput,
            amount,
            cashAccountId: request.cashAccountId,
            incomeAccountId: request.incomeAccountId,
          },
          accounts,
        );
      } else if (request.kind === 'expense') {
        transaction = createExpenseTransaction(
          {
            ...journalInput,
            amount,
            cashAccountId: request.paymentAccountId,
            expenseAccountId: request.expenseAccountId,
            paymentAccountId: request.paymentAccountId,
          },
          accounts,
        );
      } else {
        transaction = createTransferTransaction(
          {
            ...journalInput,
            amount,
            fromAccountId: request.fromAccountId,
            toAccountId: request.toAccountId,
          },
          accounts,
        );
      }
    } catch (error) {
      if (
        error instanceof RangeError &&
        error.message.includes('does not belong to this workspace')
      ) {
        throw new ApiFailure('NOT_FOUND');
      }
      if (error instanceof TypeError || error instanceof RangeError) {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
      throw error;
    }

    if (request.kind !== 'transfer' && request.categoryId !== undefined) {
      const categoryId = request.categoryId;
      const accountId =
        request.kind === 'income' ? request.incomeAccountId : request.expenseAccountId;
      transaction = {
        ...transaction,
        postings: transaction.postings.map((posting) =>
          posting.accountId === accountId ? { ...posting, categoryId } : posting,
        ),
      };
    }
    try {
      await ledger.createAtomically(transaction, idempotencyKey, requestHash);
    } catch (error) {
      // A concurrent request may have committed the same workspace/key first.
      const raced = await ledger.findByIdempotencyKey(auth.workspaceId, idempotencyKey);
      if (!raced) {
        if (hasDatabaseMessage(error, 'RESERVATION_SHORTFALL')) {
          throw new ApiFailure('RESERVATION_SHORTFALL');
        }
        if (hasDatabaseMessage(error, 'archived posting account')) throw new ApiFailure('CONFLICT');
        if (hasDatabaseMessage(error, 'invalid posting category')) {
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        }
        throw new ApiFailure('INTERNAL_ERROR');
      }
      if (raced.requestHash !== requestHash) throw new ApiFailure('CONFLICT');
      return context.json(
        TransactionResponseSchema.parse(toTransactionResponse(raced.transaction)),
        201,
      );
    }
    const saved = await ledger.getTransaction(auth.workspaceId, transaction.id);
    return context.json(TransactionResponseSchema.parse(toTransactionResponse(saved)), 201);
  });

  // Stateless example exercises the shared request contract and error path.
  app.post(`${API_PREFIX}/health/check`, async (context) => {
    const mediaType = context.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json') throw new ApiFailure('INVALID_REQUEST');

    let input: unknown;
    try {
      input = await context.req.json<unknown>();
    } catch {
      throw new ApiFailure('INVALID_REQUEST');
    }
    if (!HealthCheckRequestSchema.safeParse(input).success) {
      throw new ApiFailure('INVALID_REQUEST');
    }
    return context.json(health);
  });

  return app;
}

function requireLedger(ledger: LedgerRepository | undefined): LedgerRepository {
  if (!ledger) throw new ApiFailure('SERVICE_UNAVAILABLE');
  return ledger;
}

function uniqueQueryParams(url: URL): Record<string, string> | null {
  const entries: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (Object.hasOwn(entries, key)) return null;
    entries[key] = value;
  }
  return entries;
}

function toTransactionResponse(transaction: {
  id: string;
  kind: string;
  occurredAt: string;
  status: string;
  description: string;
  reversalOfId: string | null;
  postings: readonly {
    categoryId?: string;
    id: string;
    accountId: string;
    side: string;
    amountMinor: bigint;
    currency: string;
  }[];
}): TransactionResponse {
  return {
    id: transaction.id,
    kind: transaction.kind as TransactionResponse['kind'],
    occurredAt: transaction.occurredAt,
    status: transaction.status as TransactionResponse['status'],
    description: transaction.description,
    reversalOfId: transaction.reversalOfId,
    postings: transaction.postings.map((posting) => ({
      ...(posting.categoryId === undefined ? {} : { categoryId: posting.categoryId }),
      id: posting.id,
      accountId: posting.accountId,
      side: posting.side as 'debit' | 'credit',
      amount: toJsonMoney({
        amountMinor: posting.amountMinor,
        currency: posting.currency as 'CAD' | 'CNY' | 'JPY',
      }),
    })),
  };
}

async function hashRequest(request: CreateTransactionRequest): Promise<string> {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, item]) => [key, canonical(item)]),
    );
  };
  const bytes = new TextEncoder().encode(JSON.stringify(canonical(request)));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function encodeCursor(transaction: { occurredAt: string; id: string } | undefined): string {
  if (!transaction) throw new ApiFailure('INTERNAL_ERROR');
  const bytes = new TextEncoder().encode(JSON.stringify(transaction));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeCursor(value: string): { occurredAt: string; id: string } | null {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
    const base64 =
      value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const valueObject: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof valueObject !== 'object' || valueObject === null || Array.isArray(valueObject))
      return null;
    const cursor = valueObject as Record<string, unknown>;
    if (
      Object.keys(cursor).length !== 2 ||
      typeof cursor.occurredAt !== 'string' ||
      !cursor.occurredAt.endsWith('Z') ||
      Number.isNaN(Date.parse(cursor.occurredAt)) ||
      typeof cursor.id !== 'string' ||
      !cursor.id
    )
      return null;
    return { occurredAt: cursor.occurredAt, id: cursor.id };
  } catch {
    return null;
  }
}

function requireBudgets(budgets: BudgetRepository | undefined): BudgetRepository {
  if (!budgets) throw new ApiFailure('INTERNAL_ERROR');
  return budgets;
}

function toBudgetVersionResponse(budget: BudgetVersion) {
  const {
    id,
    periodType,
    periodStart,
    periodEnd,
    currency,
    state,
    version,
    revision,
    effectiveAt,
    lines,
  } = budget;
  return BudgetVersionSchema.parse({
    id,
    periodType,
    periodStart,
    periodEnd,
    currency,
    state,
    version,
    revision,
    effectiveAt,
    lines: lines.map(({ categoryId, planned }) => ({ categoryId, planned: toJsonMoney(planned) })),
  });
}

async function categoryWrite<T>(write: () => Promise<T | undefined>): Promise<T> {
  let category: T | undefined;
  try {
    category = await write();
  } catch (error) {
    if (hasDatabaseMessage(error, 'invalid category')) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    if (hasDatabaseMessage(error, 'UNIQUE constraint failed: categories.')) {
      throw new ApiFailure('CONFLICT');
    }
    throw error;
  }
  if (!category) throw new ApiFailure('NOT_FOUND');
  return category;
}

export default createApp();
