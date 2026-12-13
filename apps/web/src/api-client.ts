import {
  type AllocationInput,
  type AllocationConfirmation,
  AllocationResultSchema,
  AllocationPreviewSchema,
  AllocationTotalsSchema,
  type Adjustment,
  type NewAccount,
  type EditAccount,
  API_ERRORS,
  API_PREFIX,
  BackupValidationSchema,
  type BackupValidation,
  CsvImportPreviewSchema,
  CsvImportResultSchema,
  type CsvImportPreview,
  type CsvImportRequest,
  NetWorthResponseSchema,
  FxRateSnapshotSchema,
  type FxRateSnapshot,
  type NetWorthResponse,
  RetirementConfirmationSchema,
  RetirementHistorySchema,
  RetirementOptionsSchema,
  RetirementPreviewResponseSchema,
  type RetirementHistory,
  type RetirementOptions,
  type RetirementPreview,
  type RetirementPreviewRequest,
  CarCostConfirmationSchema,
  CarCostPreviewResponseSchema,
  CarPurchaseResponseSchema,
  type CarCostPreview,
  type CarCostPreviewRequest,
  AcceptedFundingPlanSchema,
  FundingPlanHistorySchema,
  FundingPlanPreviewResponseSchema,
  type AcceptedFundingPlanResponse,
  type FundingPlanPreview,
  type FundingPlanPreviewRequest,
  AccountResponseSchema,
  BudgetListSchema,
  BudgetVarianceResponseSchema,
  BudgetVersionSchema,
  CategoryListSchema,
  type BudgetDraftRequest,
  type BudgetVarianceResponse,
  type BudgetVersionResponse,
  type CategoryResponse,
  CreateTransactionRequestSchema,
  ApiErrorResponseSchema,
  HealthCheckRequestSchema,
  HealthResponseSchema,
  GoalResponseSchema,
  GoalListSchema,
  GoalFundingPreviewResponseSchema,
  type CreateGoalRequest,
  type GoalResponse,
  type GoalFundingPreview,
  DashboardPreferencesSchema,
  type DashboardPreferences,
  OnboardingPreferencesSchema,
  OnboardingResponseSchema,
  type OnboardingPreferences,
  type OnboardingProgress,
  TransactionPageResponseSchema,
  TransactionResponseSchema,
  type AccountResponse,
  type CreateTransactionRequest,
  type ApiErrorResponse,
  type HealthCheckRequest,
  type HealthResponse,
  type TransactionPageResponse,
  type TransactionResponse,
} from '@finpath/contracts';

export class ApiError extends Error {
  readonly status: number;
  readonly error: ApiErrorResponse['error'];

  constructor(status: number, payload: ApiErrorResponse) {
    super(payload.error.message);
    this.name = 'ApiError';
    this.status = status;
    this.error = payload.error;
  }
}

export class InvalidApiResponseError extends Error {
  constructor() {
    super('Invalid API response.');
    this.name = 'InvalidApiResponseError';
  }
}

export function createApiClient(fetcher: typeof fetch = fetch) {
  async function request<T>(
    path: string,
    options: RequestInit,
    schema: { safeParse(value: unknown): { success: boolean; data?: T } },
    expectedStatus: number,
  ): Promise<T> {
    const response = await fetcher(`${API_PREFIX}${path}`, options);
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      // A cancelled body read is a transport outcome, not malformed JSON.
      options.signal?.throwIfAborted();
      throw new InvalidApiResponseError();
    }

    if (!response.ok) {
      const error = ApiErrorResponseSchema.safeParse(payload);
      if (!error.success || API_ERRORS[error.data.error.code].status !== response.status) {
        throw new InvalidApiResponseError();
      }
      throw new ApiError(response.status, error.data);
    }

    const parsed = schema.safeParse(payload);
    if (response.status !== expectedStatus || !parsed.success) throw new InvalidApiResponseError();
    return parsed.data as T;
  }

  return {
    getHealth(signal?: AbortSignal): Promise<HealthResponse> {
      return request(
        '/health',
        { cache: 'no-store', ...(signal ? { signal } : {}) },
        HealthResponseSchema,
        200,
      );
    },
    checkHealth(input: HealthCheckRequest, signal?: AbortSignal): Promise<HealthResponse> {
      const parsed = HealthCheckRequestSchema.safeParse(input);
      if (!parsed.success) return Promise.reject(new Error('Invalid health check request.'));
      return request(
        '/health/check',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
          cache: 'no-store',
          ...(signal ? { signal } : {}),
        },
        HealthResponseSchema,
        200,
      );
    },
    getDashboardPreferences(signal?: AbortSignal): Promise<DashboardPreferences> {
      return request(
        '/private/preferences?includeFeatures=true',
        { cache: 'no-store', signal: signal ?? null },
        DashboardPreferencesSchema,
        200,
      );
    },
    async declineRecommendation(
      profile: DashboardPreferences,
      featureId: string,
    ): Promise<DashboardPreferences> {
      await request(
        '/private/onboarding',
        jsonPost(
          { ...profile.onboarding, declinedFeatureIds: [featureId] },
          { 'If-Match': `"${profile.revision}"` },
        ),
        OnboardingResponseSchema,
        200,
      );
      return request(
        '/private/preferences?includeFeatures=true',
        { cache: 'no-store' },
        DashboardPreferencesSchema,
        200,
      );
    },
    saveFeaturePreferences(
      featureIds: readonly string[],
      revision: number,
    ): Promise<DashboardPreferences> {
      return request(
        '/private/preferences',
        {
          ...jsonPost({ featureIds }, { 'If-Match': `"${revision}"` }),
          method: 'PUT',
        },
        DashboardPreferencesSchema,
        200,
      );
    },
    getOnboardingPreferences(signal: AbortSignal): Promise<OnboardingPreferences> {
      return request(
        '/private/preferences',
        { cache: 'no-store', signal },
        OnboardingPreferencesSchema,
        200,
      );
    },
    async saveOnboarding(
      input: OnboardingProgress,
      revision: number,
    ): Promise<OnboardingPreferences> {
      const result = await request(
        '/private/onboarding',
        jsonPost(input, { 'If-Match': `"${revision}"` }),
        OnboardingResponseSchema,
        200,
      );
      return result.preferences;
    },
    getGoals(signal?: AbortSignal): Promise<GoalResponse[]> {
      return request(
        '/private/goals',
        { cache: 'no-store', signal: signal ?? null },
        GoalListSchema,
        200,
      );
    },
    createGoal(input: CreateGoalRequest): Promise<GoalResponse> {
      return request('/private/goals', jsonPost(input), GoalResponseSchema, 201);
    },
    transitionGoal(
      goal: GoalResponse,
      to: GoalResponse['state'],
      reason: string,
    ): Promise<GoalResponse> {
      return request(
        `/private/goals/${encodeURIComponent(goal.id)}/transition`,
        jsonPost({ to, expectedVersion: goal.version, reason }),
        GoalResponseSchema,
        200,
      );
    },
    allocationTotals(account: string, goal: string, signal: AbortSignal) {
      return request(
        '/private/goal-allocations/' +
          encodeURIComponent(account) +
          '/' +
          encodeURIComponent(goal) +
          '/totals',
        { signal, cache: 'no-store' },
        AllocationTotalsSchema,
        200,
      );
    },
    previewAllocation(input: AllocationInput) {
      return request(
        '/private/goal-allocations/preview',
        jsonPost(input),
        AllocationPreviewSchema,
        200,
      );
    },
    confirmAllocation(input: AllocationConfirmation) {
      return request(
        '/private/goal-allocations/confirm',
        jsonPost(input),
        AllocationResultSchema,
        200,
      );
    },
    previewGoalFunding(
      goalId: string,
      sourceAccountId: string,
      amountMinor: string,
    ): Promise<GoalFundingPreview> {
      return request(
        '/private/goal-allocations/preview',
        jsonPost({ goalId, sourceAccountId, amountMinor, action: 'reserve' }),
        GoalFundingPreviewResponseSchema,
        200,
      );
    },
    previewFundingPlan(input: FundingPlanPreviewRequest): Promise<FundingPlanPreview> {
      return request(
        '/private/funding-plans/preview',
        jsonPost(input),
        FundingPlanPreviewResponseSchema,
        200,
      );
    },
    confirmFundingPlan(
      id: string,
      expectedVersion: number,
      inputsHash: string,
      previewRequest: FundingPlanPreviewRequest,
    ): Promise<AcceptedFundingPlanResponse> {
      return request(
        `/private/funding-plans/${encodeURIComponent(id)}/confirm`,
        jsonPost({ expectedVersion, inputsHash, previewRequest }),
        AcceptedFundingPlanSchema,
        200,
      );
    },
    getFundingPlanHistory(signal?: AbortSignal): Promise<AcceptedFundingPlanResponse[]> {
      return request(
        '/private/funding-plans',
        { cache: 'no-store', signal: signal ?? null },
        FundingPlanHistorySchema,
        200,
      );
    },
    async completeCarPurchase(goal: GoalResponse): Promise<void> {
      await request(
        `/private/goals/${encodeURIComponent(goal.id)}/car-purchase`,
        jsonPost({ expectedVersion: goal.version }),
        CarPurchaseResponseSchema,
        200,
      );
    },
    getCarCostCategories(goalId: string, signal: AbortSignal): Promise<CategoryResponse[]> {
      return request(
        `/private/goals/${encodeURIComponent(goalId)}/car-costs/categories`,
        { signal },
        CategoryListSchema,
        200,
      );
    },
    previewCarCosts(goalId: string, input: CarCostPreviewRequest): Promise<CarCostPreview> {
      return request(
        `/private/goals/${encodeURIComponent(goalId)}/car-costs/preview`,
        jsonPost(input),
        CarCostPreviewResponseSchema,
        200,
      );
    },
    confirmCarCosts(
      goalId: string,
      previewHash: string,
      input: CarCostPreviewRequest,
    ): Promise<{ budgetId: string }> {
      return request(
        `/private/goals/${encodeURIComponent(goalId)}/car-costs/confirm`,
        jsonPost({ previewHash, request: input }),
        CarCostConfirmationSchema,
        200,
      );
    },
    getRetirementOptions(signal: AbortSignal): Promise<RetirementOptions> {
      return request(
        '/private/retirement-transitions/options',
        { signal },
        RetirementOptionsSchema,
        200,
      );
    },
    getRetirementHistory(signal?: AbortSignal): Promise<RetirementHistory> {
      return request(
        '/private/retirement-transitions',
        { signal: signal ?? null },
        RetirementHistorySchema,
        200,
      );
    },
    previewRetirement(input: RetirementPreviewRequest): Promise<RetirementPreview> {
      return request(
        '/private/retirement-transitions/preview',
        jsonPost(input),
        RetirementPreviewResponseSchema,
        200,
      );
    },
    confirmRetirement(
      previewHash: string,
      input: RetirementPreviewRequest,
    ): Promise<{ budgetId: string }> {
      return request(
        '/private/retirement-transitions/confirm',
        jsonPost({ previewHash, request: input }),
        RetirementConfirmationSchema,
        200,
      );
    },
    getNetWorth(
      asOf: string,
      options?: { reportingCurrency?: string; compareAsOf?: string },
    ): Promise<NetWorthResponse> {
      const query = new URLSearchParams({ asOf });
      if (options?.reportingCurrency) query.set('reportingCurrency', options.reportingCurrency);
      if (options?.compareAsOf) query.set('compareAsOf', options.compareAsOf);
      return request(
        `/private/reports/net-worth?${query}`,
        { cache: 'no-store' },
        NetWorthResponseSchema,
        200,
      );
    },
    saveFxRate(input: FxRateSnapshot): Promise<FxRateSnapshot> {
      return request('/private/fx-rates', jsonPost(input), FxRateSnapshotSchema, 201);
    },
    async downloadBackup(format: 'backup' | 'csv'): Promise<Blob> {
      const response = await fetcher(`${API_PREFIX}/private/exports/${format}`, {
        cache: 'no-store',
      });
      const contentType = format === 'backup' ? 'application/json' : 'text/csv';
      if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== contentType)
        throw new InvalidApiResponseError();
      return response.blob();
    },
    validateBackup(raw: string): Promise<BackupValidation> {
      return request(
        '/private/backups/validate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: raw,
        },
        BackupValidationSchema,
        200,
      );
    },
    previewCsv(input: CsvImportRequest): Promise<CsvImportPreview> {
      return request('/private/imports/csv/preview', jsonPost(input), CsvImportPreviewSchema, 200);
    },
    commitCsv(
      input: CsvImportRequest,
      previewHash: string,
    ): Promise<{ committed: number; duplicates: number }> {
      return request(
        '/private/imports/csv/commit',
        jsonPost({ request: input, previewHash }),
        CsvImportResultSchema,
        200,
      );
    },
    getCategories(signal?: AbortSignal): Promise<CategoryResponse[]> {
      return request(
        '/private/categories',
        { cache: 'no-store', signal: signal ?? null },
        CategoryListSchema,
        200,
      );
    },
    getBudgets(signal?: AbortSignal): Promise<BudgetVersionResponse[]> {
      return request(
        '/private/budgets',
        { cache: 'no-store', signal: signal ?? null },
        BudgetListSchema,
        200,
      );
    },
    getBudgetVariance(id: string, signal?: AbortSignal): Promise<BudgetVarianceResponse> {
      return request(
        `/private/budgets/${encodeURIComponent(id)}/variance?includeTransactions=true`,
        { cache: 'no-store', signal: signal ?? null },
        BudgetVarianceResponseSchema,
        200,
      );
    },
    createBudget(input: BudgetDraftRequest): Promise<BudgetVersionResponse> {
      return request('/private/budgets', jsonPost(input), BudgetVersionSchema, 201);
    },
    activateBudget(
      id: string,
      expectedVersion: number,
      expectedActive: number,
    ): Promise<BudgetVersionResponse> {
      return request(
        `/private/budgets/${encodeURIComponent(id)}/activate`,
        jsonPost({ expectedVersion }, { 'If-Match': `"${expectedActive}"` }),
        BudgetVersionSchema,
        200,
      );
    },
    adjust(input: Adjustment, key: string) {
      const action =
        input.action === 'card-settlement'
          ? input.action
          : `${encodeURIComponent(input.id)}/${input.action}`;
      return request(
        `/private/transactions/${action}`,
        jsonPost(input.data, { 'Idempotency-Key': key }),
        TransactionResponseSchema,
        201,
      );
    },
    getArchivedAccounts() {
      return request(
        '/private/accounts/archived',
        { cache: 'no-store' },
        AccountResponseSchema.array(),
        200,
      );
    },
    createAccount(input: NewAccount, key: string) {
      return request(
        '/private/accounts',
        jsonPost(input, { 'Idempotency-Key': key }),
        AccountResponseSchema,
        201,
      );
    },
    editAccount(id: string, input: EditAccount) {
      return request(
        `/private/accounts/${encodeURIComponent(id)}`,
        { ...jsonPost(input), method: 'PATCH' },
        AccountResponseSchema,
        200,
      );
    },
    getAccounts(signal?: AbortSignal): Promise<AccountResponse[]> {
      return request(
        '/private/accounts',
        { cache: 'no-store', ...(signal ? { signal } : {}) },
        { safeParse: (value) => AccountListSchema.safeParse(value) },
        200,
      );
    },
    getTransactions(
      cursor?: string | null,
      signal?: AbortSignal,
    ): Promise<TransactionPageResponse> {
      const query = new URLSearchParams({ pageSize: '100' });
      if (cursor) query.set('cursor', cursor);
      return request(
        `/private/transactions?${query.toString()}`,
        { cache: 'no-store', ...(signal ? { signal } : {}) },
        TransactionPageResponseSchema,
        200,
      );
    },
    createTransaction(
      input: CreateTransactionRequest,
      idempotencyKey: string,
      signal?: AbortSignal,
    ): Promise<TransactionResponse> {
      const parsed = CreateTransactionRequestSchema.safeParse(input);
      if (!parsed.success) return Promise.reject(new Error('Invalid transaction request.'));
      return request(
        '/private/transactions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(parsed.data),
          cache: 'no-store',
          ...(signal ? { signal } : {}),
        },
        TransactionResponseSchema,
        201,
      );
    },
  };
}

const AccountListSchema = {
  safeParse(value: unknown) {
    if (!Array.isArray(value)) return { success: false as const };
    const accounts = [];
    for (const account of value) {
      const parsed = AccountResponseSchema.safeParse(account);
      if (!parsed.success) return { success: false as const };
      accounts.push(parsed.data);
    }
    return { success: true as const, data: accounts };
  },
};

function jsonPost(input: unknown, headers: Record<string, string> = {}): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(input),
    cache: 'no-store',
  };
}
