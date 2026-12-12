import { sql } from 'drizzle-orm';
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const currencyCheck = sql`IN ('CAD', 'CNY', 'JPY')`;
const int64Money = customType<{ data: bigint; driverData: string }>({
  dataType: () => 'integer',
  toDriver: (value) => value.toString(),
  fromDriver: (value) => {
    const driverValue: unknown = value;
    if (typeof driverValue === 'number' && !Number.isSafeInteger(driverValue)) {
      throw new RangeError('SQLite returned an unsafe numeric amount; read int64 values as text');
    }
    return BigInt(driverValue as string | number | bigint);
  },
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  emailNormalized: text('email_normalized'),
  authProviderSubject: text('auth_provider_subject'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const workspaces = sqliteTable(
  'workspaces',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    reportingCurrency: text('reporting_currency').notNull(),
    timezone: text('timezone').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    check('workspaces_reporting_currency_ck', sql`${table.reportingCurrency} ${currencyCheck}`),
  ],
);

export const memberships = sqliteTable(
  'memberships',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    check('memberships_role_ck', sql`${table.role} IN ('owner', 'editor', 'viewer')`),
  ],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').notNull(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    name: text('name').notNull(),
    accountKind: text('account_kind').notNull(),
    currency: text('currency').notNull(),
    liquidityClass: text('liquidity_class'),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    uniqueIndex('accounts_workspace_id_currency_uq').on(
      table.workspaceId,
      table.id,
      table.currency,
    ),
    check(
      'accounts_kind_ck',
      sql`${table.accountKind} IN ('asset', 'liability', 'equity', 'income', 'expense')`,
    ),
    check('accounts_currency_ck', sql`${table.currency} ${currencyCheck}`),
    index('accounts_workspace_name_idx').on(table.workspaceId, table.name),
  ],
);

export const journalTransactions = sqliteTable(
  'journal_transactions',
  {
    id: text('id').notNull(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    actorId: text('actor_id').notNull(),
    kind: text('kind').notNull(),
    occurredAt: text('occurred_at').notNull(),
    status: text('status').notNull().default('posted'),
    description: text('description').notNull(),
    reversalOfId: text('reversal_of_id'),
    idempotencyKey: text('idempotency_key'),
    requestHash: text('request_hash'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    uniqueIndex('journal_transactions_idempotency_uq').on(table.workspaceId, table.idempotencyKey),
    foreignKey({
      columns: [table.workspaceId, table.reversalOfId],
      foreignColumns: [table.workspaceId, table.id],
      name: 'journal_transactions_reversal_fk',
    }),
    index('journal_transactions_workspace_occurred_idx').on(table.workspaceId, table.occurredAt),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    id: text('id').notNull(),
    parentId: text('parent_id'),
    flowType: text('flow_type', { enum: ['income', 'expense'] }).notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    archivedAt: text('archived_at'),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    uniqueIndex('categories_workspace_flow_slug_uq').on(
      table.workspaceId,
      table.flowType,
      table.slug,
    ),
    foreignKey({
      columns: [table.workspaceId, table.parentId],
      foreignColumns: [table.workspaceId, table.id],
    }),
    check('categories_flow_ck', sql`${table.flowType} IN ('income', 'expense')`),
  ],
);

export const postings = sqliteTable(
  'postings',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    transactionId: text('transaction_id').notNull(),
    accountId: text('account_id').notNull(),
    side: text('side').notNull(),
    categoryId: text('category_id'),
    amountMinor: int64Money('amount_minor').notNull(),
    currency: text('currency').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.workspaceId, table.transactionId],
      foreignColumns: [journalTransactions.workspaceId, journalTransactions.id],
      name: 'postings_workspace_transaction_fk',
    }),
    foreignKey({
      columns: [table.workspaceId, table.accountId, table.currency],
      foreignColumns: [accounts.workspaceId, accounts.id, accounts.currency],
      name: 'postings_workspace_account_currency_fk',
    }),
    check('postings_side_ck', sql`${table.side} IN ('debit', 'credit')`),
    check(
      'postings_amount_ck',
      sql`typeof(${table.amountMinor}) = 'integer' AND ${table.amountMinor} > 0`,
    ),
    check('postings_currency_ck', sql`${table.currency} ${currencyCheck}`),
    index('postings_workspace_account_idx').on(table.workspaceId, table.accountId),
    index('postings_workspace_transaction_idx').on(table.workspaceId, table.transactionId),
  ],
);

export const budgetVersions = sqliteTable(
  'budget_versions',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    id: text('id').notNull(),
    periodType: text('period_type', { enum: ['monthly', 'annual'] }).notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    currency: text('currency', { enum: ['CAD', 'CNY', 'JPY'] }).notNull(),
    version: integer('version').notNull(),
    revision: integer('revision').notNull().default(1),
    state: text('state', { enum: ['draft', 'active', 'superseded'] })
      .notNull()
      .default('draft'),
    effectiveAt: text('effective_at'),
    createdBy: text('created_by').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    uniqueIndex('budget_versions_number_uq').on(
      table.workspaceId,
      table.currency,
      table.periodType,
      table.periodStart,
      table.periodEnd,
      table.version,
    ),
    uniqueIndex('budget_versions_active_uq')
      .on(table.workspaceId, table.currency, table.periodType, table.periodStart, table.periodEnd)
      .where(sql`${table.state} = 'active'`),
    index('budget_versions_workspace_period_idx').on(
      table.workspaceId,
      table.periodStart,
      table.periodEnd,
    ),
    check('budget_versions_currency_ck', sql`${table.currency} ${currencyCheck}`),
    check(
      'budget_versions_state_ck',
      sql`
      (${table.state} = 'draft' AND ${table.effectiveAt} IS NULL)
      OR (${table.state} IN ('active', 'superseded') AND ${table.effectiveAt} IS NOT NULL)
    `,
    ),
    check('budget_versions_numbers_ck', sql`${table.version} >= 1 AND ${table.revision} >= 1`),
    check(
      'budget_versions_period_ck',
      sql`
      ${table.periodStart} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-01'
      AND ${table.periodEnd} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-01'
      AND COALESCE(
        (${table.periodType} = 'monthly' AND ${table.periodEnd} = date(${table.periodStart}, '+1 month'))
        OR (${table.periodType} = 'annual' AND substr(${table.periodStart}, 6) = '01-01'
          AND ${table.periodEnd} = date(${table.periodStart}, '+1 year')), 0
      )
    `,
    ),
  ],
);

export const budgetLines = sqliteTable(
  'budget_lines',
  {
    workspaceId: text('workspace_id').notNull(),
    versionId: text('version_id').notNull(),
    categoryId: text('category_id').notNull(),
    plannedMinor: int64Money('planned_minor').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.versionId, table.categoryId] }),
    foreignKey({
      columns: [table.workspaceId, table.versionId],
      foreignColumns: [budgetVersions.workspaceId, budgetVersions.id],
    }),
    foreignKey({
      columns: [table.workspaceId, table.categoryId],
      foreignColumns: [categories.workspaceId, categories.id],
    }),
    check(
      'budget_lines_amount_ck',
      sql`typeof(${table.plannedMinor}) = 'integer' AND ${table.plannedMinor} >= 0`,
    ),
  ],
);

export const onboardingProfiles = sqliteTable(
  'onboarding_profiles',
  {
    workspaceId: text('workspace_id').notNull(),
    actorId: text('actor_id').notNull(),
    progressJson: text('progress_json').notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.actorId] }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
    check('onboarding_profiles_revision_ck', sql`${table.revision} >= 1`),
  ],
);

export const goals = sqliteTable(
  'goals',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    id: text('id').notNull(),
    title: text('title').notNull(),
    goalType: text('goal_type', { enum: ['simple', 'composite'] }).notNull(),
    currency: text('currency', { enum: ['CAD', 'CNY', 'JPY'] }).notNull(),
    targetMinor: int64Money('target_minor').notNull(),
    deadline: text('deadline'),
    state: text('state').notNull().default('draft'),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    index('goals_workspace_state_idx').on(table.workspaceId, table.state),
    check('goals_type_ck', sql`${table.goalType} IN ('simple', 'composite')`),
    check('goals_currency_ck', sql`${table.currency} ${currencyCheck}`),
    check(
      'goals_target_ck',
      sql`typeof(${table.targetMinor}) = 'integer' AND ${table.targetMinor} > 0`,
    ),
  ],
);

export const goalComponents = sqliteTable(
  'goal_components',
  {
    workspaceId: text('workspace_id').notNull(),
    goalId: text('goal_id').notNull(),
    id: text('id').notNull(),
    title: text('title').notNull(),
    amountMinor: int64Money('amount_minor').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.goalId, table.id] }),
    foreignKey({
      columns: [table.workspaceId, table.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
    }),
    check(
      'goal_components_amount_ck',
      sql`typeof(${table.amountMinor}) = 'integer' AND ${table.amountMinor} > 0`,
    ),
  ],
);

export const goalEvents = sqliteTable(
  'goal_events',
  {
    workspaceId: text('workspace_id').notNull(),
    goalId: text('goal_id').notNull(),
    version: integer('version').notNull(),
    actorId: text('actor_id').notNull(),
    priorState: text('prior_state'),
    newState: text('new_state').notNull(),
    reason: text('rationale').notNull(),
    at: text('at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.goalId, table.version] }),
    foreignKey({
      columns: [table.workspaceId, table.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
  ],
);

export const allocationEvents = sqliteTable(
  'allocation_events',
  {
    workspaceId: text('workspace_id').notNull(),
    groupId: text('event_group_id').notNull(),
    ordinal: integer('ordinal').notNull(),
    accountId: text('source_account_id').notNull(),
    goalId: text('goal_id').notNull(),
    actorId: text('actor_id').notNull(),
    action: text('action', { enum: ['reserve', 'release'] }).notNull(),
    amountMinor: int64Money('amount_minor').notNull(),
    currency: text('currency', { enum: ['CAD', 'CNY', 'JPY'] }).notNull(),
    at: text('at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.groupId, table.ordinal] }),
    index('allocation_events_workspace_account_idx').on(table.workspaceId, table.accountId),
    foreignKey({
      columns: [table.workspaceId, table.accountId, table.currency],
      foreignColumns: [accounts.workspaceId, accounts.id, accounts.currency],
    }),
    foreignKey({
      columns: [table.workspaceId, table.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
    check(
      'allocation_event_amount_ck',
      sql`typeof(${table.amountMinor}) = 'integer' AND ${table.amountMinor} > 0`,
    ),
    check(
      'allocation_event_action_ck',
      sql`${table.action} IN ('reserve', 'release') AND ${table.ordinal} IN (0, 1)`,
    ),
  ],
);

export const fundingPlanVersions = sqliteTable(
  'funding_plan_versions',
  {
    id: text('id').notNull(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    algorithmId: text('algorithm_id').notNull(),
    algorithmVersion: text('algorithm_version').notNull(),
    inputHash: text('input_hash').notNull(),
    inputSnapshot: text('input_snapshot_json').notNull(),
    policy: text('policy_json').notNull(),
    provenance: text('provenance_json').notNull(),
    createdAt: text('created_at').notNull(),
    acceptedAt: text('accepted_at'),
    acceptedBy: text('accepted_by'),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    foreignKey({
      columns: [table.workspaceId, table.acceptedBy],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
    check(
      'funding_plan_acceptance_ck',
      sql`(${table.acceptedAt} IS NULL) = (${table.acceptedBy} IS NULL)`,
    ),
    check(
      'funding_plan_hash_ck',
      sql`length(${table.inputHash}) = 64 AND ${table.inputHash} NOT GLOB '*[^0-9a-f]*'`,
    ),
  ],
);

export const fundingPlanAcceptances = sqliteTable(
  'funding_plan_acceptances',
  {
    workspaceId: text('workspace_id').notNull(),
    planId: text('plan_id').notNull(),
    revision: integer('revision').notNull(),
    proposalJson: text('proposal_json').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.planId] }),
    uniqueIndex('funding_plan_acceptance_revision_uq').on(table.workspaceId, table.revision),
    foreignKey({
      columns: [table.workspaceId, table.planId],
      foreignColumns: [fundingPlanVersions.workspaceId, fundingPlanVersions.id],
    }),
    check('funding_plan_positive_revision_ck', sql`${table.revision} > 0`),
  ],
);

export const scenarios = sqliteTable(
  'scenarios',
  {
    id: text('id').notNull(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    baselineSnapshotId: text('baseline_snapshot_id').notNull(),
    changesJson: text('changes_json').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.id] }),
    foreignKey({
      columns: [table.workspaceId, table.createdBy],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
  ],
);
export const retirementTransitions = sqliteTable(
  'retirement_transitions',
  {
    workspaceId: text('workspace_id').notNull(),
    budgetId: text('budget_id').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.budgetId] }),
    foreignKey({
      columns: [table.workspaceId, table.budgetId],
      foreignColumns: [budgetVersions.workspaceId, budgetVersions.id],
    }),
  ],
);

export const fxRateSnapshots = sqliteTable(
  'fx_rate_snapshots',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    baseCurrency: text('base_currency').$type<'CAD' | 'CNY' | 'JPY'>().notNull(),
    quoteCurrency: text('quote_currency').$type<'CAD' | 'CNY' | 'JPY'>().notNull(),
    asOf: text('as_of').notNull(),
    rateDecimal: text('rate_decimal').notNull(),
    source: text('source').notNull(),
    actorId: text('actor_id').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.baseCurrency, table.quoteCurrency, table.asOf],
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
    check(
      'fx_rate_currency_ck',
      sql`${table.baseCurrency} ${currencyCheck} AND ${table.quoteCurrency} ${currencyCheck} AND ${table.baseCurrency} != ${table.quoteCurrency}`,
    ),
  ],
);

export const importBatches = sqliteTable(
  'import_batches',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id),
    hash: text('hash').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    committedRows: integer('committed_rows').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.hash] }),
    foreignKey({
      columns: [table.workspaceId, table.createdBy],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
  ],
);

export const deletionRequests = sqliteTable(
  'deletion_requests',
  {
    workspaceId: text('workspace_id').notNull(),
    userId: text('user_id').notNull(),
    state: text('state').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    foreignKey({
      columns: [t.workspaceId, t.userId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }),
    check('deletion_state', sql`${t.state} IN ('pending','cancelled')`),
  ],
);

export const persistenceSchema = {
  deletionRequests,
  users,
  workspaces,
  memberships,
  accounts,
  journalTransactions,
  categories,
  postings,
  budgetVersions,
  budgetLines,
  onboardingProfiles,
  goals,
  goalComponents,
  goalEvents,
  allocationEvents,
  fundingPlanVersions,
  fundingPlanAcceptances,
  scenarios,
  retirementTransitions,
  fxRateSnapshots,
  importBatches,
};
