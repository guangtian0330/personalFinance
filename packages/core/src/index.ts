export type { AuthContext, AuthProvider } from './auth/index.js';
export type { Account, AccountKind } from './accounts/index.js';
export { ACCOUNT_KINDS } from './accounts/index.js';
export {
  createCardSettlementTransaction,
  createExpenseRefundTransaction,
  createExpenseTransaction,
  createIncomeTransaction,
  createJournalTransaction,
  createLoanPaymentTransaction,
  createReversalTransaction,
  createTransferTransaction,
  getAccountBalance,
  JOURNAL_KINDS,
} from './ledger/index.js';
export type {
  JournalInput,
  JournalKind,
  JournalReversal,
  JournalStatus,
  JournalTransaction,
  Posting,
  PostingDraft,
  PostingSide,
  TransactionAmounts,
} from './ledger/index.js';
export {
  addMoney,
  compareMoney,
  convertMinorUnits,
  fromJsonMoney,
  fromMajorDecimal,
  fromSafeMinorNumber,
  formatMajorDecimal,
  getCurrencyScale,
  subtractMoney,
  toJsonMoney,
} from './money/index.js';
export type { CurrencyCode, JsonMoney, Money } from './money/index.js';
export { CATEGORY_FLOW_TYPES, DEFAULT_CATEGORIES } from './categories/index.js';
export type { CategoryFlowType } from './categories/index.js';
export { validateBudgetLines, validateBudgetPeriod } from './budgets/index.js';
export type { BudgetDraft, BudgetLine, BudgetPeriod, BudgetVersion } from './budgets/index.js';
export { calculateBudgetVariance } from './budgets/variance.js';
export type { BudgetVariance, ExpenseMovement } from './budgets/variance.js';
export { createFeaturePolicy, FEATURE_MANIFEST } from './features/index.js';
export type {
  FeatureChange,
  FeatureDefinition,
  WorkspaceFeature,
  WorkspaceFeaturePreferences,
} from './features/index.js';
export { recommendFeatures } from './features/recommendations.js';
export {
  GOAL_TRANSITIONS,
  canTransitionGoal,
  countsAsActiveGoal,
  validateGoalDraft,
} from './goals/index.js';
export type { Goal, GoalComponent, GoalDraft, GoalEvent, GoalState } from './goals/index.js';
export { calculateGoalMonthlyNeed, classifyGoalHorizon } from './goals/planning.js';
export type { GoalHorizon, GoalMonthlyNeed } from './goals/planning.js';
export { reservationEvents } from './allocations/index.js';
export type { ReservationEvent, ReservationRequest } from './allocations/index.js';
export { ALGORITHM_REGISTRY, PRIORITY_WEIGHT_POLICY } from './algorithms/registry.js';
export type {
  AlgorithmDefinition,
  AlgorithmJson,
  AlgorithmParameters,
} from './algorithms/registry.js';
export {
  assessGoalUrgency,
  calculatePriorityScore,
  rankPriorityCandidates,
} from './algorithms/priority.js';
export type { PriorityCandidate, PriorityRating } from './algorithms/priority.js';
export { forecastSafeCash } from './forecast/safe-cash.js';
export type {
  CashRisk,
  CommittedOutlay,
  SafeCashInput,
  SafeCashMonth,
} from './forecast/safe-cash.js';
export { proposeFundingPlan } from './allocations/funding-plan.js';
export type { FundingCandidate } from './allocations/funding-plan.js';
export { projectMonthlyCash } from './forecast/recurrence.js';
export type {
  ForecastConfidence,
  ForecastEntryKind,
  MonthlyCashForecastInput,
  PostedForecastEntry,
  RecurringForecastRule,
} from './forecast/recurrence.js';
export { applyScenarioOverlay } from './scenarios/overlay.js';
export type { ScenarioGoal } from './scenarios/overlay.js';
export { carCostBudgetLines } from './life-events/car.js';
export { retirementBudgetLines, retirementStageAt } from './life-events/retirement.js';
export { nativeNetWorth } from './reports/net-worth.js';
export type { ReportMovement } from './reports/net-worth.js';
export { rateFraction, valueNativeMinor, valueNativeSnapshot } from './fx/valuation.js';
export type { FxRate } from './fx/valuation.js';
export { CSV_MAX_ROWS, parseBoundedCsv, spreadsheetSensitiveText } from './import/csv.js';

export { serializeSafeCsv } from './export/csv.js';
