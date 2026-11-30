import {
  API_PREFIX,
  CsvImportCommitSchema,
  type CsvImportPreview,
  CsvImportPreviewSchema,
  type CsvImportRequest,
  CsvImportRequestSchema,
  CsvImportResultSchema,
  CsvRowDateSchema,
} from '@finpath/contracts';
import {
  createExpenseTransaction,
  createIncomeTransaction,
  fromMajorDecimal,
  parseBoundedCsv,
  spreadsheetSensitiveText,
} from '@finpath/core';
import type { AuthContext } from '@finpath/core';
import type {
  CategoryRepository,
  ImportJournalEntry,
  LedgerRepository,
  ScenarioRepository,
} from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { hashInputs } from './audit-hash.ts';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage } from './request.ts';
import { calendar, effectiveInstant } from './workspace-calendar.ts';

type Dependencies = {
  ledger?: LedgerRepository;
  categories?: CategoryRepository;
  scenarios?: ScenarioRepository;
};
type PreviewRow = CsvImportPreview['rows'][number];

async function boundedJson(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json' ||
    !request.body
  ) {
    throw new ApiFailure('INVALID_REQUEST');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 131072) {
        await reader.cancel();
        throw new ApiFailure('INVALID_REQUEST');
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    throw new ApiFailure('INVALID_REQUEST');
  } finally {
    reader.releaseLock();
  }
}

export function registerCsvImportRoutes(app: Hono<ApiEnvironment>, dependencies: Dependencies) {
  const path = `${API_PREFIX}/private/imports/csv`;
  app.post(`${path}/preview`, async (context) => {
    const auth = getAuthContext(context);
    const body = CsvImportRequestSchema.safeParse(await boundedJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { report } = await prepareImport(dependencies, auth, body.data);
    return context.json(report);
  });
  app.post(`${path}/commit`, async (context) => {
    const auth = getAuthContext(context);
    const { ledger } = dependencies;
    if (!ledger) throw new ApiFailure('SERVICE_UNAVAILABLE');
    if (!(await ledger.canCommitImport(auth.workspaceId, auth.actorId)))
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    const body = CsvImportCommitSchema.safeParse(await boundedJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { report, entries } = await prepareImport(dependencies, auth, body.data.request);
    if (!report.ready) throw new ApiFailure('UNPROCESSABLE_ENTITY');
    if (report.previewHash !== body.data.previewHash) throw new ApiFailure('CONFLICT');
    if (entries.length > 0) {
      try {
        await ledger.importAtomically(auth.workspaceId, auth.actorId, report.previewHash, entries);
      } catch (error) {
        if (hasDatabaseMessage(error, 'import requires an active owner or editor'))
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        if (hasDatabaseMessage(error, 'RESERVATION_SHORTFALL'))
          throw new ApiFailure('RESERVATION_SHORTFALL');
        if (hasDatabaseMessage(error, 'invalid posting category')) throw new ApiFailure('CONFLICT');
        if (hasDatabaseMessage(error, 'UNIQUE constraint failed')) {
          const raced = await Promise.all(
            entries.map((entry) => alreadyImported(ledger, auth.workspaceId, entry)),
          );
          if (raced.every((status) => status === 'duplicate')) {
            return context.json(
              CsvImportResultSchema.parse({ committed: 0, duplicates: report.rows.length }),
            );
          }
          throw new ApiFailure('CONFLICT');
        }
        throw error;
      }
    }
    return context.json(
      CsvImportResultSchema.parse({
        committed: entries.length,
        duplicates: report.rows.length - entries.length,
      }),
    );
  });
}

async function alreadyImported(
  ledger: LedgerRepository,
  workspaceId: string,
  entry: ImportJournalEntry,
) {
  const prior = await ledger.findByIdempotencyKey(workspaceId, entry.idempotencyKey);
  if (!prior) return 'ready';
  return prior.requestHash === entry.requestHash && prior.transaction.id === entry.transaction.id
    ? 'duplicate'
    : 'conflict';
}

async function prepareImport(
  { ledger, categories, scenarios }: Dependencies,
  auth: AuthContext,
  input: CsvImportRequest,
) {
  if (!ledger || !categories || !scenarios) throw new ApiFailure('SERVICE_UNAVAILABLE');
  let records: string[][];
  try {
    records = parseBoundedCsv(input.csv);
  } catch {
    throw new ApiFailure('INVALID_REQUEST');
  }
  const [header, ...data] = records;
  if (
    !header ||
    Object.values(input.mapping).some((column) => column !== undefined && column >= header.length)
  ) {
    throw new ApiFailure('INVALID_REQUEST');
  }
  const [accounts, knownCategories, settings] = await Promise.all([
    ledger.listAccounts(auth.workspaceId),
    categories.list(auth.workspaceId, false),
    scenarios.settings(auth.workspaceId),
  ]);
  if (!settings) throw new ApiFailure('NOT_FOUND');
  const localDate = calendar(settings.timezone);
  const cash = accounts.find(({ id }) => id === input.cashAccountId);
  const income = accounts.find(({ id }) => id === input.incomeAccountId);
  const expense = accounts.find(({ id }) => id === input.expenseAccountId);
  const { mapping } = input;
  const rows: PreviewRow[] = [];
  const entries: ImportJournalEntry[] = [];
  const seen = new Set<string>();
  const rowKeyInputs = [];
  for (const [index, row] of data.entries()) {
    const text = row[mapping.description] ?? '';
    const errors: PreviewRow['errors'] = [];
    const evidence = {
      row: index + 2,
      errors,
      spreadsheetSensitive: spreadsheetSensitiveText(text),
    };
    if (row.length !== header.length) errors.push('COLUMN_COUNT');
    const date = CsvRowDateSchema.safeParse(row[mapping.date]?.trim());
    let occurredAt: string | undefined;
    if (date.success) {
      try {
        occurredAt = date.data.includes('T') ? date.data : effectiveInstant(date.data, localDate);
        if (!Number.isFinite(Date.parse(occurredAt))) occurredAt = undefined;
      } catch {}
    }
    if (!occurredAt) errors.push('DATE');
    const description = text.trim();
    if (!description || description.length > 200) errors.push('DESCRIPTION');

    const currency = row[mapping.currency]?.trim();
    if (
      cash?.kind !== 'asset' ||
      income?.kind !== 'income' ||
      expense?.kind !== 'expense' ||
      income.currency !== cash.currency ||
      expense.currency !== cash.currency
    )
      errors.push('ACCOUNT');
    if (!cash || currency !== cash.currency) errors.push('CURRENCY');
    let signed: bigint | undefined;
    if (cash && currency === cash.currency) {
      try {
        signed = fromMajorDecimal(row[mapping.amount]?.trim() ?? '', cash.currency).amountMinor;
        if (signed === 0n || signed === -(1n << 63n)) signed = undefined;
      } catch {}
      if (signed === undefined) errors.push('AMOUNT');
    }
    const kind = signed !== undefined && signed < 0n ? 'expense' : 'income';
    const rawCategory = row[mapping.category]?.trim();
    const category = knownCategories.find(
      ({ id, slug, flowType, archivedAt }) =>
        (id === rawCategory || slug === rawCategory) && flowType === kind && archivedAt === null,
    );
    if (!category) errors.push('CATEGORY');
    if (
      errors.length ||
      !cash ||
      !income ||
      !expense ||
      !occurredAt ||
      signed === undefined ||
      !category
    ) {
      rows.push({ ...evidence, status: 'invalid' });
      rowKeyInputs.push({ index, errors });
      continue;
    }

    const counter = kind === 'expense' ? expense : income;
    const candidateId = await hashInputs({
      workspaceId: auth.workspaceId,
      cash: cash.id,
      counter: counter.id,
      currency,
      occurredAt,
      description,
      signed,
      category: category.id,
      reference: mapping.reference === undefined ? '' : (row[mapping.reference]?.trim() ?? ''),
    });
    const input = {
      id: `csv-${candidateId}`,
      cashAccountId: cash.id,
      ...auth,
      occurredAt,
      description,
      amount: { currency: cash.currency, amountMinor: signed < 0n ? -signed : signed },
    };
    const transaction =
      kind === 'income'
        ? createIncomeTransaction({ ...input, incomeAccountId: counter.id }, accounts)
        : createExpenseTransaction(
            { ...input, paymentAccountId: cash.id, expenseAccountId: counter.id },
            accounts,
          );
    const entry = {
      transaction: {
        ...transaction,
        postings: transaction.postings.map((posting) =>
          posting.accountId === counter.id ? { ...posting, categoryId: category.id } : posting,
        ),
      },
      idempotencyKey: `csv-${candidateId}`,
      requestHash: candidateId,
    };
    const status = seen.has(candidateId)
      ? 'duplicate'
      : await alreadyImported(ledger, auth.workspaceId, entry);
    seen.add(candidateId);
    rowKeyInputs.push(candidateId);
    if (status === 'conflict') {
      errors.push('DUPLICATE_CONFLICT');
      rows.push({ ...evidence, status: 'invalid', candidateId });
    } else {
      rows.push({ ...evidence, status, candidateId });
      if (status === 'ready') entries.push(entry);
    }
  }
  const ready = rows.every(({ status }) => status !== 'invalid');
  const report = CsvImportPreviewSchema.parse({
    previewHash: await hashInputs({ workspaceId: auth.workspaceId, rowKeyInputs, mode: 'CSV_V1' }),
    ready,
    rows,
    proposedPostings: ready ? entries.length * 2 : 0,
  });
  return { entries, report };
}
