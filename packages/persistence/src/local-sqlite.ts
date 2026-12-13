import { localSnapshots } from './local-snapshots.js';
import { defaultLocalDatabasePath, snapshotBeforeOpen } from './local-data.js';
export { defaultLocalDatabasePath, prepareLocalPath } from './local-data.js';
import { accountAdmin } from './account-admin.js';
import { backupAccess, readLocalBackup } from './backup.js';
import { createReportRepository } from './reports.js';
import type { ReportRepository } from './repository.js';
import { createScenarioRepository } from './scenarios.js';
import type { ScenarioRepository } from './repository.js';
import { createFundingPlanRepository } from './funding-plans.js';
import type { AlgorithmDefinition } from '@finpath/core';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/d1';
import { createDecisionTraceRepository } from './decision-trace.js';
import { createBudgetRepository } from './budgets.js';
import { createCategoryRepository } from './categories.js';
import { createOnboardingRepository } from './onboarding.js';
import { createGoalRepository } from './goals.js';
import type {
  DecisionTraceRepository,
  FundingPlanRepository,
  GoalRepository,
} from './repository.js';
import { createReservationRepository } from './reservations.js';
import type { ReservationRepository } from './repository.js';
import type { JournalTransaction } from '@finpath/core';
import { createLedgerRepository, createJournalAtomically } from './ledger.js';
import type {
  BudgetRepository,
  CategoryRepository,
  LedgerRepository,
  OnboardingProfileRepository,
} from './repository.js';
import { persistenceSchema } from './schema.js';
import type { PersistenceDatabase } from './accounts.js';

type SqliteRow = Record<string, string | number | bigint | null>;
type D1Result = {
  readonly success: true;
  readonly results: SqliteRow[];
  readonly meta: { readonly changes: number; readonly last_row_id: number };
};

class LocalD1Statement {
  constructor(
    private readonly database: DatabaseSync,
    private readonly query: string,
    private readonly values: readonly SQLInputValue[] = [],
  ) {}

  bind(...values: SQLInputValue[]) {
    return new LocalD1Statement(this.database, this.query, values);
  }

  runSync(): D1Result {
    const result = this.database.prepare(this.query).run(...this.values);
    return {
      success: true,
      results: [],
      meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
    };
  }

  async run(): Promise<D1Result> {
    return this.runSync();
  }

  async all(): Promise<D1Result> {
    const statement = this.database.prepare(this.query);
    statement.setReadBigInts(true);
    return {
      success: true,
      results: statement.all(...this.values) as SqliteRow[],
      meta: { changes: 0, last_row_id: 0 },
    };
  }

  async raw(): Promise<unknown[][]> {
    const statement = this.database.prepare(this.query);
    statement.setReadBigInts(true);
    return statement.all(...this.values).map((row) => Object.values(row));
  }
}

function createLocalD1Client(database: DatabaseSync, guard?: () => void) {
  return {
    prepare(query: string) {
      return new LocalD1Statement(database, query);
    },
    async batch(statements: readonly LocalD1Statement[]): Promise<D1Result[]> {
      database.exec('BEGIN IMMEDIATE');
      try {
        guard?.();
        const results = statements.map((statement) => statement.runSync());
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function findWorkspaceRoot(startDirectory: string): string {
  let current = resolve(startDirectory);
  while (true) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('FinPath workspace root could not be located.');
    current = parent;
  }
}

const localRoot = findWorkspaceRoot(dirname(fileURLToPath(import.meta.url)));
const migrationPaths = [
  new URL('../migrations/0000_m01_02_base_schema.sql', import.meta.url),
  new URL('../migrations/0001_m01_04_idempotency.sql', import.meta.url),
  new URL('../migrations/0002_m02_01_categories.sql', import.meta.url),
  new URL('../migrations/0003_m02_02_budgets.sql', import.meta.url),
  new URL('../migrations/0004_m03_02_onboarding.sql', import.meta.url),
  new URL('../migrations/0005_m04_01_goals.sql', import.meta.url),
  new URL('../migrations/0006_m04_03_reservations.sql', import.meta.url),
  new URL('../migrations/0007_m04_04_goal_quota.sql', import.meta.url),
  new URL('../migrations/0008_m04_06_reservation_withdrawal_guard.sql', import.meta.url),
  new URL('../migrations/0009_m05_01_decision_trace.sql', import.meta.url),
  new URL('../migrations/0010_m05_05_accepted_funding_plans.sql', import.meta.url),
  new URL('../migrations/0011_m06_02_scenarios.sql', import.meta.url),
  new URL('../migrations/0012_m06_04_retirement_transitions.sql', import.meta.url),
  new URL('../migrations/0013_m07_02_fx_rate_snapshots.sql', import.meta.url),
  new URL('../migrations/0014_m07_03_csv_import_batches.sql', import.meta.url),
  new URL('../migrations/0015_m08_04_deletion_requests.sql', import.meta.url),
];

export function legacyLocalDatabasePath(): string {
  return resolve(localRoot, '.local-data', 'finpath.sqlite3');
}

export function openLocalLedger(options: {
  readonly databasePath?: string;
  readonly seedDemoWorkspace: boolean;
  readonly algorithmRegistry?: readonly AlgorithmDefinition[];
}): {
  readonly recovery: ReturnType<ReturnType<typeof localSnapshots>['attach']>;
  readonly initializeOwner: (demo: boolean) => Promise<{ workspaceId: string; actorId: string }>;
  readonly resolveActiveMembership: (
    subject: string,
  ) => Promise<{ actorId: string; workspaceId: string } | null>;
  readonly allocationGuard: {
    version(ws: string): number;
    commit(
      expected: number,
      ...args: Parameters<ReservationRepository['commit']>
    ): ReturnType<ReservationRepository['commit']>;
  };
  readonly adjustments: {
    version(ws: string): number;
    links(ws: string, id: string): string[];
    post(tx: JournalTransaction, key: string, hash: string, version: number): Promise<void>;
  };
  readonly accountAdmin: ReturnType<typeof accountAdmin>;
  readonly setDeletionRequest: (
    workspaceId: string,
    actorId: string,
    state: 'pending' | 'cancelled',
  ) => boolean;
  readonly membershipRole: (workspaceId: string, actorId: string) => string | null;
  readonly ledger: LedgerRepository;
  readonly backup: {
    read: (workspaceId: string, actorId: string) => unknown;
    access: (workspaceId: string, actorId: string) => { cleanTarget: boolean } | null;
  };
  readonly decisions: DecisionTraceRepository;
  readonly fundingPlans: FundingPlanRepository;
  readonly scenarios: ScenarioRepository;
  readonly reports: ReportRepository;
  readonly categories: CategoryRepository;
  readonly budgets: BudgetRepository;
  readonly goals: GoalRepository;
  readonly reservations: ReservationRepository;
  readonly onboarding: OnboardingProfileRepository;
  close(): void;
} {
  const databasePath = resolve(
    options.databasePath ?? (process.env.FINPATH_SQLITE_PATH || defaultLocalDatabasePath()),
  );
  mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
  const snapshots = localSnapshots(databasePath);
  const initialSnapshot = snapshotBeforeOpen(databasePath, snapshots);
  const native = new DatabaseSync(databasePath);
  native.exec('PRAGMA foreign_keys = ON');
  native.exec('PRAGMA busy_timeout = 5000');
  native.exec('PRAGMA journal_mode = WAL');
  native.exec('PRAGMA synchronous = FULL');

  try {
    applyMigrations(native);
    if (options.seedDemoWorkspace) seedDemoWorkspace(native);
    const client = createLocalD1Client(native) as never;
    const database = drizzle(client, { schema: persistenceSchema }) as PersistenceDatabase;
    const backup = () => snapshots.capture(native, 'write');
    const budgets = createBudgetRepository(database);
    const version = (ws: string) =>
      Number(
        native.prepare('SELECT count(*) n FROM journal_transactions WHERE workspace_id=?').get(ws)
          ?.n,
      );
    // Journals, allocation events and goal revisions only advance.
    const allocationVersion = (ws: string) =>
      version(ws) +
      Number(
        native
          .prepare(`SELECT
      (SELECT COUNT(*) FROM allocation_events WHERE workspace_id=?) +
      (SELECT COALESCE(SUM(version),0) FROM goals WHERE workspace_id=?) AS n`)
          .get(ws, ws)?.n,
      );
    return {
      allocationGuard: {
        version: allocationVersion,
        commit(expected, ws, actorId, request) {
          backup();
          const guarded = createLocalD1Client(native, () => {
            if (allocationVersion(ws) !== expected) throw new Error('STALE_ALLOCATION');
          });
          return createReservationRepository(
            drizzle(guarded as never, { schema: persistenceSchema }) as PersistenceDatabase,
            true,
          ).commit(ws, actorId, request);
        },
      },
      recovery: snapshots.attach(native),
      accountAdmin: accountAdmin(native, backup),
      adjustments: {
        version,
        links(ws, id) {
          return native
            .prepare(`SELECT id FROM journal_transactions WHERE workspace_id=? AND
          (reversal_of_id=? OR reversal_of_id IN (SELECT id FROM journal_transactions WHERE workspace_id=? AND reversal_of_id=? AND kind='refund'))`)
            .all(ws, id, ws, id)
            .map((row) => String(row.id));
        },
        async post(tx, key, hash, expected) {
          backup();
          const guarded = createLocalD1Client(native, () => {
            if (
              version(tx.workspaceId) !== expected ||
              !native
                .prepare(
                  "SELECT 1 FROM memberships WHERE workspace_id=? AND user_id=? AND status='active' AND role IN ('owner','editor')",
                )
                .get(tx.workspaceId, tx.actorId)
            )
              throw new Error('STALE_JOURNAL');
            if (tx.kind === 'card_settlement') {
              const debit = tx.postings.find((p) => p.side === 'debit');
              if (!debit) throw new Error('INVALID_CARD');
              const rows = native
                .prepare(
                  'SELECT side,CAST(amount_minor AS TEXT) amount FROM postings WHERE workspace_id=? AND account_id=?',
                )
                .iterate(tx.workspaceId, debit.accountId);
              let debt = 0n;
              for (const row of rows)
                debt += (row.side === 'credit' ? 1n : -1n) * BigInt(String(row.amount));
              if (debit.amountMinor > debt) throw new Error('INVALID_CARD');
            }
          });
          await createJournalAtomically(
            drizzle(guarded as never, { schema: persistenceSchema }) as PersistenceDatabase,
            tx,
            key,
            hash,
          );
        },
      },
      async initializeOwner(demo) {
        if (
          demo &&
          !native.prepare('SELECT 1 FROM workspaces LIMIT 1').get() &&
          !native.prepare('SELECT 1 FROM users LIMIT 1').get()
        )
          seedDemoWorkspace(native);
        const owner = initializeOwner(native, demo);
        await createCategoryRepository(database).list(owner.workspaceId);
        if (!initialSnapshot && !snapshots.list().length) snapshots.capture(native, 'startup');
        return owner;
      },
      async resolveActiveMembership(subject) {
        const rows = native
          .prepare(`SELECT m.workspace_id, m.user_id FROM memberships m
          JOIN users u ON m.user_id = u.id WHERE u.auth_provider_subject = ?
          AND m.status = 'active' LIMIT 2`)
          .all(subject);
        const member = rows[0];
        if (rows.length !== 1 || !member) return null;
        return { actorId: String(member.user_id), workspaceId: String(member.workspace_id) };
      },
      setDeletionRequest(workspaceId, actorId, state) {
        return (
          native
            .prepare(`INSERT INTO deletion_requests(workspace_id,user_id,state,updated_at)
          SELECT workspace_id,user_id,?,CURRENT_TIMESTAMP FROM memberships
          WHERE workspace_id=? AND user_id=? AND role='owner' AND status='active'
          ON CONFLICT(workspace_id,user_id) DO UPDATE SET state=excluded.state,updated_at=excluded.updated_at`)
            .run(state, workspaceId, actorId).changes === 1
        );
      },
      membershipRole(workspaceId, actorId) {
        const member = native
          .prepare(
            "SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = 'active'",
          )
          .get(workspaceId, actorId);
        return member ? String(member.role) : null;
      },
      ledger: createLedgerRepository(database),
      backup: {
        read: (workspaceId, actorId) => readLocalBackup(native, workspaceId, actorId),
        access: (workspaceId, actorId) => backupAccess(native, workspaceId, actorId),
      },
      decisions: createDecisionTraceRepository(database, options.algorithmRegistry),
      fundingPlans: createFundingPlanRepository(database),
      scenarios: createScenarioRepository(database),
      reports: createReportRepository(database),
      categories: createCategoryRepository(database),
      budgets: {
        ...budgets,
        async createDraft(...args) {
          backup();
          return budgets.createDraft(...args);
        },
        async activate(...args) {
          backup();
          return budgets.activate(...args);
        },
        async replaceDraftLines(...args) {
          backup();
          return budgets.replaceDraftLines(...args);
        },
      },
      goals: createGoalRepository(database),
      reservations: createReservationRepository(database),
      onboarding: createOnboardingRepository(database),
      close() {
        native.close();
      },
    };
  } catch (error) {
    native.close();
    throw error;
  }
}

function applyMigrations(database: DatabaseSync): void {
  const hasBaseSchema = Boolean(
    database
      .prepare("SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'users'")
      .get(),
  );
  if (!hasBaseSchema) {
    executeMigration(database, migrationPaths[0]);
  }
  const journalColumns = database.prepare('PRAGMA table_info(journal_transactions)').all();
  if (!journalColumns.some((column) => column.name === 'request_hash')) {
    executeMigration(database, migrationPaths[1]);
  }
  database.exec('BEGIN IMMEDIATE');
  try {
    const postingColumns = database.prepare('PRAGMA table_info(postings)').all();
    if (!postingColumns.some((column) => column.name === 'category_id')) {
      executeMigration(database, migrationPaths[2]);
    }
    const budgetColumns = database.prepare('PRAGMA table_info(budget_versions)').all();
    if (budgetColumns.length === 0) executeMigration(database, migrationPaths[3]);
    const onboardingColumns = database.prepare('PRAGMA table_info(onboarding_profiles)').all();
    if (onboardingColumns.length === 0) executeMigration(database, migrationPaths[4]);
    if (database.prepare('PRAGMA table_info(goals)').all().length === 0)
      executeMigration(database, migrationPaths[5]);
    if (database.prepare('PRAGMA table_info(allocation_events)').all().length === 0)
      executeMigration(database, migrationPaths[6]);
    const hasGoalQuota = database
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'goal_events_active_limit'",
      )
      .get();
    if (!hasGoalQuota) executeMigration(database, migrationPaths[7]);
    const hasShortfallGuard = database
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'journal_reservation_shortfall'",
      )
      .get();
    if (!hasShortfallGuard) executeMigration(database, migrationPaths[8]);
    if (database.prepare('PRAGMA table_info(funding_plan_versions)').all().length === 0)
      executeMigration(database, migrationPaths[9]);
    if (database.prepare('PRAGMA table_info(funding_plan_acceptances)').all().length === 0)
      executeMigration(database, migrationPaths[10]);
    if (database.prepare('PRAGMA table_info(scenarios)').all().length === 0)
      executeMigration(database, migrationPaths[11]);
    if (database.prepare('PRAGMA table_info(retirement_transitions)').all().length === 0)
      executeMigration(database, migrationPaths[12]);
    if (database.prepare('PRAGMA table_info(fx_rate_snapshots)').all().length === 0)
      executeMigration(database, migrationPaths[13]);
    if (database.prepare('PRAGMA table_info(import_batches)').all().length === 0)
      executeMigration(database, migrationPaths[14]);
    if (!database.prepare('PRAGMA table_info(deletion_requests)').get())
      executeMigration(database, migrationPaths[15]);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function executeMigration(database: DatabaseSync, path: URL | undefined): void {
  if (!path) throw new Error('Required local ledger migration is missing.');
  const migration = readFileSync(path, 'utf8');
  for (const statement of migration.split('--> statement-breakpoint')) {
    if (statement.trim()) database.exec(statement);
  }
}

function seedDemoWorkspace(database: DatabaseSync): void {
  const workspaceId = 'synthetic-local-workspace';
  const exists = database
    .prepare('SELECT 1 AS present FROM workspaces WHERE id = ?')
    .get(workspaceId);
  if (exists) return;

  database.exec('BEGIN IMMEDIATE');
  try {
    database.prepare('INSERT INTO users (id) VALUES (?)').run('synthetic-local-developer');
    database
      .prepare(
        'INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by) VALUES (?, ?, ?, ?, ?)',
      )
      .run(
        workspaceId,
        'Local demo workspace',
        'CAD',
        'America/Toronto',
        'synthetic-local-developer',
      );
    database
      .prepare('INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)')
      .run(workspaceId, 'synthetic-local-developer', 'owner');
    const insert = database.prepare(
      'INSERT INTO accounts (id, workspace_id, name, account_kind, currency, liquidity_class) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const demoAccounts: readonly [string, string, string, 'CAD', string | null][] = [
      ['demo-checking-cad', '日常账户', 'asset', 'CAD', 'liquid'],
      ['demo-savings-cad', '储蓄账户', 'asset', 'CAD', 'liquid'],
      ['demo-card-cad', '信用卡', 'liability', 'CAD', null],
      ['demo-opening-equity-cad', '期初权益', 'equity', 'CAD', null],
      ['demo-salary-cad', '工资收入', 'income', 'CAD', null],
      ['demo-food-cad', '日常支出', 'expense', 'CAD', null],
    ];
    for (const [id, name, kind, currency, liquidity] of demoAccounts) {
      insert.run(id, workspaceId, name, kind, currency, liquidity);
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
function initializeOwner(db: DatabaseSync, demo: boolean) {
  const legacy = { workspaceId: 'synthetic-local-workspace', actorId: 'synthetic-local-developer' };
  const personal = { workspaceId: 'local-personal', actorId: 'local-owner' };
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT id FROM workspaces LIMIT 2').all();
    if (!existing.length && !demo) {
      if (db.prepare('SELECT id FROM users LIMIT 1').get())
        throw new Error('Unknown local identity');
      db.prepare('INSERT INTO users(id) VALUES (?)').run(personal.actorId);
      db.prepare(
        'INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES(?,?,?,?,?)',
      ).run(
        personal.workspaceId,
        '我的工作区',
        'CAD',
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        personal.actorId,
      );
      db.prepare("INSERT INTO memberships(workspace_id,user_id,role) VALUES(?,?,'owner')").run(
        personal.workspaceId,
        personal.actorId,
      );
    }
    const identity = existing[0]?.id === legacy.workspaceId ? legacy : personal;
    if (
      existing.length > 1 ||
      (demo && identity !== legacy) ||
      !db
        .prepare(`SELECT 1 FROM memberships m
      JOIN users u ON m.user_id=u.id JOIN workspaces w ON w.id=m.workspace_id
      WHERE m.workspace_id=? AND m.user_id=? AND m.status='active' AND m.role='owner'
      AND w.created_by=m.user_id AND u.auth_provider_subject IS NULL AND u.email_normalized IS NULL`)
        .get(identity.workspaceId, identity.actorId)
    )
      throw new Error('No unique local owner');
    db.exec('COMMIT');
    return Object.freeze(identity);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
