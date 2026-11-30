import type { AlgorithmParameters, CurrencyCode } from '@finpath/core';
import type {
  Goal,
  GoalDraft,
  GoalEvent,
  GoalState,
  ReservationEvent,
  ReservationRequest,
} from '@finpath/core';
import type {
  Account,
  BudgetDraft,
  BudgetLine,
  BudgetVariance,
  BudgetVersion,
  CategoryFlowType,
  JournalTransaction,
} from '@finpath/core';

export interface JournalCursor {
  readonly occurredAt: string;
  readonly id: string;
}

export interface JournalPage {
  readonly items: readonly JournalTransaction[];
  readonly hasMore: boolean;
}

export interface ImportJournalEntry {
  readonly transaction: JournalTransaction;
  readonly idempotencyKey: string;
  readonly requestHash: string;
}

export interface LedgerRepository {
  listAccounts(workspaceId: string): Promise<Account[]>;
  canCommitImport(workspaceId: string, actorId: string): Promise<boolean>;
  importAtomically(
    workspaceId: string,
    actorId: string,
    batchHash: string,
    entries: readonly ImportJournalEntry[],
  ): Promise<void>;
  findByIdempotencyKey(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<{
    readonly transaction: JournalTransaction;
    readonly requestHash: string | null;
  } | null>;
  getTransaction(workspaceId: string, transactionId: string): Promise<JournalTransaction>;
  listTransactions(
    workspaceId: string,
    limit: number,
    cursor?: JournalCursor,
  ): Promise<JournalPage>;
  createAtomically(
    transaction: JournalTransaction,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<void>;
}

export interface Category {
  readonly id: string;
  readonly workspaceId: string;
  readonly parentId: string | null;
  readonly flowType: CategoryFlowType;
  readonly slug: string;
  readonly name: string;
  readonly archivedAt: string | null;
}

export type NewCategory = Pick<Category, 'parentId' | 'flowType' | 'slug' | 'name'>;
export type CategoryEdit = { name: string; parentId?: string | null };

export interface CategoryRepository {
  list(workspaceId: string, initializeDefaults?: boolean): Promise<Category[]>;
  create(workspaceId: string, id: string, input: NewCategory): Promise<Category | undefined>;
  edit(workspaceId: string, id: string, input: CategoryEdit): Promise<Category | undefined>;
  archive(workspaceId: string, id: string, archivedAt: string): Promise<Category | undefined>;
}

export interface LifeEventBudgetGuard {
  readonly goal?: { readonly id: string; readonly version: number };
  readonly baseBudgetId: string | null;
  readonly baseBudgetRevision: number | null;
}

export interface BudgetRepository {
  createDraft(
    workspaceId: string,
    createdBy: string,
    id: string,
    input: BudgetDraft,
    guard?: LifeEventBudgetGuard,
    retirement?: { readonly effectiveAt: string; readonly snapshotJson: string },
  ): Promise<void>;
  replaceDraftLines(
    workspaceId: string,
    id: string,
    expectedRevision: number,
    lines: readonly BudgetLine[],
  ): Promise<void>;
  activate(
    workspaceId: string,
    id: string,
    expectedRevision: number,
    effectiveAt: string,
    expectedActiveVersion?: number,
  ): Promise<void>;
  get(workspaceId: string, id: string): Promise<BudgetVersion | null>;
  listRetirementTransitions(
    workspaceId: string,
  ): Promise<{ budgetId: string; snapshotJson: string }[]>;
  list(workspaceId: string): Promise<BudgetVersion[]>;
  getVariance(
    workspaceId: string,
    id: string,
    includeTransactions?: boolean,
  ): Promise<BudgetVariance | null>;
}

export interface OnboardingProfileRepository {
  read(
    workspaceId: string,
    actorId: string,
  ): Promise<{
    readonly currency: 'CAD' | 'CNY' | 'JPY';
    readonly timezone: string;
    readonly progressJson: string | null;
    readonly revision: number;
  } | null>;
  save(
    workspaceId: string,
    actorId: string,
    progressJson: string,
    expectedRevision?: number,
  ): Promise<boolean>;
}

export interface GoalRepository {
  create(workspaceId: string, actorId: string, draft: GoalDraft, at: string): Promise<void>;
  get(workspaceId: string, id: string): Promise<Goal | null>;
  list(workspaceId: string): Promise<Goal[]>;
  transition(
    workspaceId: string,
    actorId: string,
    id: string,
    expectedVersion: number,
    to: GoalState,
    reason: string,
    at: string,
  ): Promise<void>;
  history(workspaceId: string, id: string): Promise<GoalEvent[]>;
  completeCarPurchase(
    workspaceId: string,
    actorId: string,
    id: string,
    expectedVersion: number,
    at: string,
  ): Promise<void>;
}

export interface FundingPlanWorkspaceSnapshot {
  readonly token: string;
  readonly goals: readonly {
    id: string;
    state: GoalState;
    version: number;
    deadline: string | null;
    currency: CurrencyCode;
    targetMinor: bigint;
    createdAt: string | null;
  }[];
  readonly availableByAccount: ReadonlyMap<string, bigint>;
  readonly reservedByGoal: ReadonlyMap<string, bigint>;
}

export interface ReservationRepository {
  fundingPlanSnapshot(
    workspaceId: string,
    currency?: CurrencyCode,
    asOf?: string,
  ): Promise<FundingPlanWorkspaceSnapshot>;
  commit(
    workspaceId: string,
    actorId: string,
    request: ReservationRequest,
  ): Promise<ReservationEvent[]>;
  available(workspaceId: string, accountId: string): Promise<bigint>;
  history(workspaceId: string, accountId: string): Promise<ReservationEvent[]>;
}

type AcceptDecision = Readonly<{
  id: string;
  workspaceId: string;
  algorithmId: string;
  algorithmVersion: string;
  input: AlgorithmParameters;
  policy?: AlgorithmParameters;
  createdAt: string;
  acceptedAt: string;
  acceptedBy: string;
}>;

type DecisionTraceRecord = Readonly<{
  id: string;
  workspaceId: string;
  algorithmId: string;
  algorithmVersion: string;
  inputHash: string;
  inputSnapshot: string;
  policy: string;
  provenance: string;
  createdAt: string;
  acceptedAt: string;
  acceptedBy: string;
}>;

export interface DecisionTraceRepository {
  accept(decision: AcceptDecision): Promise<DecisionTraceRecord>;
  read(workspaceId: string, id: string): Promise<DecisionTraceRecord | undefined>;
}

export interface AcceptedFundingPlan {
  readonly id: string;
  readonly revision: number;
  readonly algorithmId: string;
  readonly algorithmVersion: string;
  readonly inputsHash: string;
  readonly acceptedAt: string;
  readonly acceptedBy: string;
  readonly proposalJson: string;
}

export interface FundingPlanRepository {
  currentRevision(workspaceId: string): Promise<number>;
  list(workspaceId: string): Promise<AcceptedFundingPlan[]>;
  read(workspaceId: string, id: string): Promise<AcceptedFundingPlan | undefined>;
  accept(
    plan: AcceptedFundingPlan & {
      readonly workspaceId: string;
      readonly currency: CurrencyCode;
      readonly snapshotToken: string;
      readonly inputSnapshot: string;
    },
  ): Promise<AcceptedFundingPlan>;
}

export interface ScenarioRepository {
  settings(workspaceId: string): Promise<{ timezone: string; currency: string } | undefined>;
  list(workspaceId: string): Promise<string[]>;
  save(input: {
    id: string;
    workspaceId: string;
    baselineHash: string;
    changesJson: string;
    snapshotJson: string;
    createdBy: string;
    createdAt: string;
  }): Promise<string>;
}

export interface ReportRepository {
  findFxRates(
    workspaceId: string,
    quoteCurrency: CurrencyCode,
    asOf: string,
  ): Promise<import('@finpath/core').FxRate[]>;
  saveFxRate(
    workspaceId: string,
    actorId: string,
    rate: import('@finpath/core').FxRate,
  ): Promise<'saved' | 'conflict'>;
  nativeMovements(
    workspaceId: string,
    exclusiveCutoff: string,
  ): Promise<import('@finpath/core').ReportMovement[]>;
}
