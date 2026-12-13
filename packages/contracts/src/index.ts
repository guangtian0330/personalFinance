import { z } from 'zod';

export const API_PREFIX = '/api/v1';

export const HealthResponseSchema = z.strictObject({
  status: z.literal('ok'),
  service: z.literal('finpath-api'),
});

export const HealthCheckRequestSchema = z.strictObject({
  check: z.literal('health'),
});

export const EmptyQuerySchema = z.strictObject({});

export const ErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'UNAUTHENTICATED',
  'NOT_FOUND',
  'CONFLICT',
  'UNPROCESSABLE_ENTITY',
  'GOAL_ACTIVE_LIMIT',
  'RESERVATION_SHORTFALL',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
]);

const CurrencySchema = z.enum(['CAD', 'CNY', 'JPY']);
const JournalKindSchema = z.enum([
  'income',
  'expense',
  'transfer',
  'refund',
  'reversal',
  'loan_payment',
  'card_settlement',
  'opening_balance',
]);
const AmountSchema = z.strictObject({
  amountMinor: z.string().regex(/^(0|[1-9]\d*)$/),
  currency: CurrencySchema,
});
const TimestampSchema = z.iso.datetime({ offset: false });
const DescriptionSchema = z.string().trim().min(1).max(200);

export const AccountResponseSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['asset', 'liability', 'equity', 'income', 'expense']),
  currency: CurrencySchema,
  liquidityClass: z.string().nullable(),
});

const CategoryIdSchema = z.string().min(1).max(128);
const CategoryNameSchema = z.string().trim().min(1).max(100);
const CategoryShape = {
  flowType: z.enum(['income', 'expense']),
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: CategoryNameSchema,
};
export const CreateCategoryRequestSchema = z.strictObject({
  ...CategoryShape,
  parentId: CategoryIdSchema.nullable().optional(),
});
export const EditCategoryRequestSchema = z.strictObject({
  name: CategoryNameSchema,
  parentId: CategoryIdSchema.nullable().optional(),
});
export const CategoryResponseSchema = z.object({
  ...CategoryShape,
  id: CategoryIdSchema,
  parentId: CategoryIdSchema.nullable(),
  archivedAt: TimestampSchema.nullable(),
});

const TransactionBaseShape = {
  occurredAt: TimestampSchema,
  description: DescriptionSchema,
  amount: AmountSchema,
};

export const CreateTransactionRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('income'),
    categoryId: CategoryIdSchema.optional(),
    ...TransactionBaseShape,
    cashAccountId: z.string().min(1),
    incomeAccountId: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('expense'),
    categoryId: CategoryIdSchema.optional(),
    ...TransactionBaseShape,
    expenseAccountId: z.string().min(1),
    paymentAccountId: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('transfer'),
    ...TransactionBaseShape,
    fromAccountId: z.string().min(1),
    toAccountId: z.string().min(1),
  }),
]);

export const PostingResponseSchema = z.strictObject({
  categoryId: CategoryIdSchema.optional(),
  id: z.string().min(1),
  accountId: z.string().min(1),
  side: z.enum(['debit', 'credit']),
  amount: AmountSchema,
});

export const TransactionResponseSchema = z.strictObject({
  id: z.string().min(1),
  kind: JournalKindSchema,
  occurredAt: TimestampSchema,
  status: z.enum(['posted', 'reversed']),
  description: DescriptionSchema,
  reversalOfId: z.string().nullable(),
  postings: z.array(PostingResponseSchema).min(2),
});

export const TransactionPageResponseSchema = z.strictObject({
  items: z.array(TransactionResponseSchema),
  nextCursor: z.string().nullable(),
});

export const TransactionQuerySchema = z.strictObject({
  pageSize: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .optional(),
  cursor: z.string().min(1).max(512).optional(),
});

export const ApiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: ErrorCodeSchema,
    message: z.string().min(1).max(160),
    details: z.strictObject({}),
    requestId: z.uuid(),
  }),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type HealthCheckRequest = z.infer<typeof HealthCheckRequestSchema>;
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

// Public messages are fixed here. Exception text and input values stay private.
export const API_ERRORS = {
  INVALID_REQUEST: { status: 400, message: 'Invalid request.' },
  UNAUTHENTICATED: { status: 401, message: 'Authentication required.' },
  NOT_FOUND: { status: 404, message: 'Resource not found.' },
  CONFLICT: { status: 409, message: 'The request conflicts with existing data.' },
  RESERVATION_SHORTFALL: {
    status: 409,
    message: 'Release enough reserved funds before trying again.',
  },
  GOAL_ACTIVE_LIMIT: { status: 409, message: 'This workspace already has three active goals.' },
  UNPROCESSABLE_ENTITY: { status: 422, message: 'The requested transaction is invalid.' },
  RATE_LIMITED: { status: 429, message: 'Please retry later.' },
  SERVICE_UNAVAILABLE: { status: 503, message: 'The financial service is unavailable.' },
  INTERNAL_ERROR: { status: 500, message: 'An unexpected error occurred.' },
} as const satisfies Record<ErrorCode, { status: number; message: string }>;

export type AccountResponse = z.infer<typeof AccountResponseSchema>;
export type CreateTransactionRequest = z.infer<typeof CreateTransactionRequestSchema>;
export type TransactionResponse = z.infer<typeof TransactionResponseSchema>;
export type TransactionPageResponse = z.infer<typeof TransactionPageResponseSchema>;

const BudgetPeriodShape = {
  periodType: z.enum(['monthly', 'annual']),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
};
const BudgetLineSchema = z.strictObject({
  categoryId: CategoryIdSchema,
  planned: AmountSchema,
});
export const BudgetDraftSchema = z.strictObject({
  ...BudgetPeriodShape,
  currency: CurrencySchema,
  lines: z.array(BudgetLineSchema),
});
export const BudgetVersionSchema = BudgetDraftSchema.extend({
  id: z.string().min(1),
  version: z.number().int().positive(),
  revision: z.number().int().positive(),
  state: z.enum(['draft', 'active', 'superseded']),
  effectiveAt: TimestampSchema.nullable(),
});

const SignedMinorSchema = z.string().regex(/^(0|-?[1-9]\d*)$/);
export const BudgetVarianceResponseSchema = z.strictObject({
  ...BudgetPeriodShape,
  currency: CurrencySchema,
  lines: z.array(
    z.strictObject({
      categoryId: CategoryIdSchema,
      plannedMinor: AmountSchema.shape.amountMinor,
      actualMinor: SignedMinorSchema,
      varianceMinor: SignedMinorSchema,
      transactionIds: z.array(z.string().min(1)).optional(),
    }),
  ),
});

export const BudgetListSchema = z.array(BudgetVersionSchema);
export const ActivateBudgetRequestSchema = z.strictObject({
  expectedVersion: z.number().int().positive(),
});
export const BudgetVarianceQuerySchema = z.strictObject({
  includeTransactions: z.literal('true').optional(),
});
export const CategoryListSchema = z.array(CategoryResponseSchema);
export type CategoryResponse = z.infer<typeof CategoryResponseSchema>;
export type BudgetDraftRequest = z.infer<typeof BudgetDraftSchema>;
export type BudgetVersionResponse = z.infer<typeof BudgetVersionSchema>;
export type BudgetVarianceResponse = z.infer<typeof BudgetVarianceResponseSchema>;

export const WorkspaceFeatureSchema = z.strictObject({
  featureId: z.string().min(1),
  status: z.enum(['enabled', 'available', 'comingSoon']),
  missingDependencies: z.array(z.string().min(1)),
});

const RecommendableFeatureSchema = z.enum(['transactions', 'budgets', 'goals']);
const DeclinedFeaturesSchema = z.array(RecommendableFeatureSchema).max(3).optional();
const OnboardingAnswersShape = {
  householdScope: z.enum(['individual', 'shared']).optional(),
  needs: z.array(z.enum(['track-spending', 'plan-budget', 'save-for-goal'])).max(3),
  nearGoal: z.enum(['build-savings', 'planned-purchase', 'reduce-debt']).optional(),
};
export const OnboardingRequestSchema = z.strictObject({
  ...OnboardingAnswersShape,
  declinedFeatureIds: DeclinedFeaturesSchema,
  includeRuleIds: z.literal(true).optional(),
  step: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  completed: z.boolean().optional(),
});
export const OnboardingProgressSchema = z.strictObject({
  ...OnboardingAnswersShape,
  step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  completed: z.boolean(),
});
export const StoredOnboardingProgressSchema = OnboardingProgressSchema.extend({
  enabledFeatureIds: z.array(z.string().min(1)).max(32).optional(),
  declinedFeatureIds: DeclinedFeaturesSchema,
});
export const OnboardingPreferencesSchema = z.strictObject({
  view: z.literal('home'),
  featureIds: z.array(z.string()),
  reportingCurrency: CurrencySchema,
  timezone: z.string().min(1),
  onboarding: OnboardingProgressSchema,
  revision: z.number().int().nonnegative(),
});
export const OnboardingResponseSchema = z.strictObject({
  recommendations: z.array(
    z.strictObject({
      featureId: z.string().min(1),
      reason: z.string().min(1),
      ruleId: z.string().min(1).optional(),
    }),
  ),
  preferences: OnboardingPreferencesSchema,
});
export type OnboardingProgress = z.infer<typeof OnboardingProgressSchema>;
export type OnboardingPreferences = z.infer<typeof OnboardingPreferencesSchema>;

export const DashboardQuerySchema = z.strictObject({
  includeFeatures: z.literal('true').optional(),
});
export const FeaturePreferencesUpdateSchema = z.strictObject({
  featureIds: z.array(z.string().min(1)).max(32),
});
export const DashboardPreferencesSchema = OnboardingPreferencesSchema.extend({
  features: z.array(WorkspaceFeatureSchema),
  recommendations: OnboardingResponseSchema.shape.recommendations,
});
export type DashboardPreferences = z.infer<typeof DashboardPreferencesSchema>;

export const GoalStateSchema = z.enum([
  'draft',
  'queued',
  'active',
  'paused',
  'funded',
  'executing',
  'completed',
  'cancelled',
]);
const PositiveMinorSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .max(19);
export const CreateGoalRequestSchema = z.strictObject({
  title: DescriptionSchema,
  type: z.enum(['simple', 'composite']),
  targetMinor: PositiveMinorSchema,
  currency: CurrencySchema,
  deadline: z.iso.date().nullable(),
  components: z
    .array(z.strictObject({ title: DescriptionSchema, targetMinor: PositiveMinorSchema }))
    .optional(),
});
export const TransitionGoalRequestSchema = z.strictObject({
  to: GoalStateSchema,
  reason: DescriptionSchema,
  expectedVersion: z.number().int().positive(),
});

export const GoalResponseSchema = z.strictObject({
  id: z.string().min(1),
  title: DescriptionSchema,
  type: z.enum(['simple', 'composite']),
  currency: CurrencySchema,
  targetMinor: PositiveMinorSchema,
  deadline: z.iso.date().nullable(),
  state: GoalStateSchema,
  version: z.number().int().positive(),
  components: z.array(
    z.strictObject({
      id: z.string().min(1),
      title: DescriptionSchema,
      targetMinor: PositiveMinorSchema,
    }),
  ),
});
export const GoalListSchema = z.array(GoalResponseSchema);
export type GoalResponse = z.infer<typeof GoalResponseSchema>;

export const GoalFundingPreviewRequestSchema = z.strictObject({
  sourceAccountId: z.string().min(1),
  goalId: z.string().min(1),
  amountMinor: PositiveMinorSchema,
  action: z.literal('reserve'),
});
export const GoalFundingPreviewResponseSchema = z.strictObject({
  feasible: z.boolean(),
  reasons: z.array(
    z.enum(['ACCOUNT_INELIGIBLE', 'CURRENCY_MISMATCH', 'GOAL_NOT_ACTIVE', 'INSUFFICIENT_FUNDS']),
  ),
});
export type CreateGoalRequest = z.infer<typeof CreateGoalRequestSchema>;
export type GoalFundingPreview = z.infer<typeof GoalFundingPreviewResponseSchema>;

const ForecastMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const ForecastMinorSchema = z
  .string()
  .regex(/^(0|[1-9]\d*)$/)
  .max(19);
const PriorityRatingSchema = z.number().int().min(1).max(5);
const FundingScenarioSchema = z.strictObject({
  asOf: z.iso.date(),
  currency: CurrencySchema,
  essentialMonthlyOutflow: ForecastMinorSchema.nullable(),
  reserveMonths: z.number().int().nonnegative().max(120),
  warningBuffer: ForecastMinorSchema,
  floorViolationCritical: z.boolean(),
  months: z
    .array(
      z.strictObject({
        month: ForecastMonthSchema,
        netReceipts: ForecastMinorSchema.nullable(),
        essentials: ForecastMinorSchema.nullable(),
        mandatoryDebt: ForecastMinorSchema.nullable(),
      }),
    )
    .min(1)
    .max(120),
  committedOutlays: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(120),
        startDate: z.iso.date(),
        endDate: z.iso.date().optional(),
        frequency: z.enum(['once', 'annual']),
        amount: ForecastMinorSchema.nullable(),
      }),
    )
    .max(240),
});

export const FundingPlanPreviewRequestSchema = z.strictObject({
  goalIds: z
    .array(z.string().min(1).max(120))
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
  includeConfirmation: z.literal(true).optional(),
  forecastHorizon: z.number().int().min(1).max(120),
  overrides: z
    .strictObject({
      cashFlow: FundingScenarioSchema.optional(),
      goalPolicies: z
        .record(
          z.string().min(1).max(120),
          z.strictObject({
            importance: PriorityRatingSchema.optional(),
            delayCost: PriorityRatingSchema.optional(),
            protectedMinor: ForecastMinorSchema.optional(),
          }),
        )
        .optional(),
      remainderGoalId: z.string().min(1).max(120).optional(),
    })
    .optional(),
});

const FundingPlanSnapshotV1Schema = z.strictObject({
  status: z.literal('ready'),
  algorithmId: z.literal('GOAL_ALLOC_RULES'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  inputsHash: z.string().regex(/^[0-9a-f]{64}$/),
  lines: z.array(
    z.strictObject({
      goalId: z.string().min(1),
      month: ForecastMonthSchema,
      proposedMinor: z.string().regex(/^\d+$/),
      shortfallMinor: z.string().regex(/^\d+$/),
      etaMonths: z.string().regex(/^\d+$/).nullable(),
      reasonCodes: z.array(z.string()),
    }),
  ),
  warnings: z.array(z.string()),
  assumptions: FundingPlanPreviewRequestSchema.shape.overrides,
});

export const FundingPlanPreviewResponseSchema = FundingPlanSnapshotV1Schema.extend({
  status: z.enum(['ready', 'insufficientData', 'infeasible']),
  version: z.literal('1.0.0'),
  confirmation: z
    .strictObject({
      planId: z.string().regex(/^[0-9a-f]{64}$/),
      expectedVersion: z.number().int().nonnegative(),
    })
    .optional(),
});
export type FundingPlanPreviewRequest = z.infer<typeof FundingPlanPreviewRequestSchema>;

export type FundingPlanPreview = z.infer<typeof FundingPlanPreviewResponseSchema>;
export const FundingPlanConfirmRequestSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  inputsHash: z.string().regex(/^[0-9a-f]{64}$/),
  previewRequest: FundingPlanPreviewRequestSchema,
});
export const AcceptedFundingPlanSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  revision: z.number().int().positive(),
  acceptedAt: TimestampSchema,
  acceptedBy: z.string().min(1),
  proposal: FundingPlanSnapshotV1Schema,
});
export const FundingPlanHistorySchema = z.array(AcceptedFundingPlanSchema);
export type AcceptedFundingPlanResponse = z.infer<typeof AcceptedFundingPlanSchema>;

export const ScenarioRequestSchema = z.strictObject({
  baseline: z.strictObject({
    asOf: TimestampSchema,
    currency: CurrencySchema,
    horizonMonths: z.number().int().min(1).max(120),
    reserveMonths: z.number().int().min(0).max(120),
    warningBufferMinor: ForecastMinorSchema,
    essentialMonthlyOutflowMinor: ForecastMinorSchema.nullable(),
    floorViolationCritical: z.boolean(),
    rules: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(120),
          kind: z.enum([
            'netReceipt',
            'essential',
            'mandatoryDebt',
            'irregular',
            'withheldPayroll',
          ]),
          frequency: z.enum(['once', 'monthly', 'quarterly', 'annual']),
          startDate: z.iso.date(),
          endDate: z.iso.date().optional(),
          amountMinor: ForecastMinorSchema.nullable(),
          confidence: z.enum(['verified', 'estimated', 'uncertain']),
        }),
      )
      .max(240),
  }),
  changes: z
    .strictObject({
      incomeShock: z
        .strictObject({
          ruleId: z.string().min(1).max(120),
          decreaseMinor: PositiveMinorSchema,
        })
        .optional(),
      deadlineDelay: z
        .strictObject({
          goalId: z.string().min(1).max(120),
          deadline: z.iso.date(),
        })
        .optional(),
    })
    .refine((changes) => changes.incomeShock !== undefined || changes.deadlineDelay !== undefined),
});
const ScenarioCashMonthSchema = z.strictObject({
  month: ForecastMonthSchema,
  netReceiptsMinor: z.string().nullable(),
  essentialsMinor: z.string().nullable(),
  mandatoryDebtMinor: z.string().nullable(),
  committedMinor: z.string().nullable(),
  freeMinor: z.string().nullable(),
  safeCapacityMinor: z.string().nullable(),
  closingLiquidMinor: z.string().nullable(),
  risk: z.enum(['HEALTHY', 'TIGHT', 'CRITICAL', 'UNCERTAIN']),
  warnings: z.array(z.string()),
});
export const ScenarioSnapshotSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  algorithmId: z.literal('SCENARIO_CASHFLOW'),
  version: z.literal('1.0.0'),
  baselineHash: z.string().regex(/^[0-9a-f]{64}$/),
  scenarioHash: z.string().regex(/^[0-9a-f]{64}$/),
  baseline: z.array(ScenarioCashMonthSchema),
  scenario: z.array(ScenarioCashMonthSchema),
  assumptions: ScenarioRequestSchema,
  provenance: z.literal('detachedScenario'),
  deadlineImpact: z
    .strictObject({
      goalId: z.string(),
      baseline: z.iso.date(),
      scenario: z.iso.date(),
    })
    .nullable(),
});
export const ScenarioListSchema = z.array(ScenarioSnapshotSchema);
export type ScenarioRequest = z.infer<typeof ScenarioRequestSchema>;

export const CarPurchaseRequestSchema = z.strictObject({
  expectedVersion: z.number().int().positive(),
});
export const CarCostPreviewRequestSchema = z.strictObject({
  periodStart: z.iso.date(),
  costs: z
    .array(
      z.strictObject({
        kind: z.enum(['insurance', 'maintenance', 'parking', 'charging']),
        categoryId: z.string().min(1).max(120),
        amountMinor: PositiveMinorSchema,
      }),
    )
    .min(1)
    .max(4)
    .refine((costs) => new Set(costs.map(({ kind }) => kind)).size === costs.length),
});
export const CarCostPreviewResponseSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  currency: CurrencySchema,
  lines: z.array(z.strictObject({ categoryId: z.string(), plannedMinor: ForecastMinorSchema })),
});
export const CarCostConfirmRequestSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  request: CarCostPreviewRequestSchema,
});
export const CarCostConfirmationSchema = z.strictObject({ budgetId: z.string().min(1) });
export type CarCostPreviewRequest = z.infer<typeof CarCostPreviewRequestSchema>;
export type CarCostPreview = z.infer<typeof CarCostPreviewResponseSchema>;
export const CarPurchaseResponseSchema = z.strictObject({ state: z.literal('completed') });

export const RetirementPreviewRequestSchema = z.strictObject({
  effectiveDate: z.iso.date(),
  drawdownDate: z.iso.date(),
  expenses: z
    .array(
      z.strictObject({
        kind: z.enum([
          'housing',
          'food',
          'utilities',
          'transport',
          'medication',
          'care',
          'leisure',
          'travel',
          'tax',
          'familySupport',
        ]),
        categoryId: z.string().min(1).max(120),
        amountMinor: ForecastMinorSchema,
      }),
    )
    .max(10)
    .refine((expenses) => new Set(expenses.map(({ kind }) => kind)).size === expenses.length),
  incomes: z
    .array(
      z.strictObject({
        kind: z.enum(['pension', 'employment', 'other']),
        amountMinor: ForecastMinorSchema,
      }),
    )
    .max(3)
    .refine((incomes) => new Set(incomes.map(({ kind }) => kind)).size === incomes.length),
});
const RetirementStageSchema = z.enum(['accumulation', 'transition', 'drawdown']);
const RetirementSnapshotSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  effectiveDate: z.iso.date(),
  effectiveAt: TimestampSchema,
  drawdownDate: z.iso.date(),
  periodEnd: z.iso.date(),
  currency: CurrencySchema,
  projectedIncomeMinor: z.string().regex(/^\d+$/),
  lines: z.array(z.strictObject({ categoryId: z.string(), plannedMinor: ForecastMinorSchema })),
  assumptions: RetirementPreviewRequestSchema,
});
export const RetirementPreviewResponseSchema = RetirementSnapshotSchema.extend({
  stage: RetirementStageSchema,
});
export const RetirementConfirmRequestSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  request: RetirementPreviewRequestSchema,
});
export const RetirementConfirmationSchema = z.strictObject({ budgetId: z.string().min(1) });
export const RetirementHistorySchema = z.array(
  z.strictObject({
    budgetId: z.string().min(1),
    snapshot: RetirementPreviewResponseSchema,
  }),
);
export type RetirementPreviewRequest = z.infer<typeof RetirementPreviewRequestSchema>;
export type RetirementPreview = z.infer<typeof RetirementPreviewResponseSchema>;
export type RetirementHistory = z.infer<typeof RetirementHistorySchema>;
export const RetirementOptionsSchema = z.strictObject({
  currency: CurrencySchema,
  categories: CategoryListSchema,
});
export type RetirementOptions = z.infer<typeof RetirementOptionsSchema>;

export const NetWorthQuerySchema = z
  .strictObject({
    asOf: z.iso.date(),
    reportingCurrency: CurrencySchema.optional(),
    compareAsOf: z.iso.date().optional(),
  })
  .refine(
    ({ asOf, compareAsOf, reportingCurrency }) =>
      compareAsOf === undefined || (reportingCurrency !== undefined && compareAsOf < asOf),
  );
export const FxRateSnapshotSchema = z
  .strictObject({
    baseCurrency: CurrencySchema,
    quoteCurrency: CurrencySchema,
    asOf: z.iso.date(),
    rateDecimal: z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,18})?$/),
    source: z.string().trim().min(1).max(100),
  })
  .refine(({ baseCurrency, quoteCurrency }) => baseCurrency !== quoteCurrency);

const SignedReportMinorSchema = z.string().regex(/^-?(0|[1-9]\d*)$/);
const ReportingValuationSchema = z.strictObject({
  currency: CurrencySchema,
  totalMinor: SignedReportMinorSchema.nullable(),
  missingCurrencies: z.array(CurrencySchema),
  rows: z.array(
    z.strictObject({
      currency: CurrencySchema,
      convertedMinor: SignedReportMinorSchema.nullable(),
      rate: FxRateSnapshotSchema.nullable(),
    }),
  ),
  investmentReturnMinor: z.null(),
  comparison: z
    .strictObject({
      asOf: z.iso.date(),
      priorTotalMinor: SignedReportMinorSchema.nullable(),
      netWorthMovementMinor: SignedReportMinorSchema.nullable(),
      fxMovementMinor: SignedReportMinorSchema.nullable(),
      unexplainedMovementMinor: SignedReportMinorSchema.nullable(),
      priorRates: z.array(FxRateSnapshotSchema),
      currentRates: z.array(FxRateSnapshotSchema),
      missingCurrencies: z.array(CurrencySchema),
    })
    .optional(),
});
export const NetWorthResponseSchema = z.strictObject({
  asOf: z.iso.date(),
  timezone: z.string().min(1),
  valuation: ReportingValuationSchema.optional(),
  totals: z.array(
    z.strictObject({
      currency: CurrencySchema,
      assetsMinor: SignedReportMinorSchema,
      liabilitiesMinor: SignedReportMinorSchema,
      netWorthMinor: SignedReportMinorSchema,
      recognizedExpenseMinor: SignedReportMinorSchema,
    }),
  ),
  accounts: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      kind: z.enum(['asset', 'liability']),
      currency: CurrencySchema,
      balanceMinor: SignedReportMinorSchema,
    }),
  ),
});
export type NetWorthResponse = z.infer<typeof NetWorthResponseSchema>;

export type FxRateSnapshot = z.infer<typeof FxRateSnapshotSchema>;

export const CsvRowDateSchema = z.union([
  z.iso.date(),
  z.iso.datetime({ offset: false, precision: 3 }),
]);
const CsvColumnSchema = z.number().int().min(0).max(23);
export const CsvImportRequestSchema = z.strictObject({
  csv: z.string().min(1).max(16384),
  mapping: z
    .strictObject({
      date: CsvColumnSchema,
      description: CsvColumnSchema,
      amount: CsvColumnSchema,
      currency: CsvColumnSchema,
      category: CsvColumnSchema,
      reference: CsvColumnSchema.optional(),
    })
    .refine((fields) => new Set(Object.values(fields)).size === Object.values(fields).length),
  cashAccountId: z.string().min(1).max(120),
  incomeAccountId: z.string().min(1).max(120),
  expenseAccountId: z.string().min(1).max(120),
});
export const CsvImportPreviewSchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  ready: z.boolean(),
  proposedPostings: z.number().int().nonnegative(),
  rows: z.array(
    z.strictObject({
      row: z.number().int().min(2),
      status: z.enum(['ready', 'duplicate', 'invalid']),
      candidateId: z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
      errors: z.array(
        z.enum([
          'COLUMN_COUNT',
          'DATE',
          'AMOUNT',
          'CURRENCY',
          'ACCOUNT',
          'CATEGORY',
          'DESCRIPTION',
          'DUPLICATE_CONFLICT',
        ]),
      ),
      spreadsheetSensitive: z.boolean(),
    }),
  ),
});
export const CsvImportCommitSchema = z.strictObject({
  request: CsvImportRequestSchema,
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const CsvImportResultSchema = z.strictObject({
  committed: z.number().int().nonnegative(),
  duplicates: z.number().int().nonnegative(),
});
export type CsvImportRequest = z.infer<typeof CsvImportRequestSchema>;
export type CsvImportPreview = z.infer<typeof CsvImportPreviewSchema>;

const BackupId = z.string().min(1).max(256);
const BackupAmount = z
  .string()
  .regex(/^(0|[1-9]\d{0,18})$/)
  .refine(
    (value) => value.length < 19 || (value.length === 19 && value <= '9223372036854775807'),
    'Amount outside int64 range',
  );
const BackupPositiveAmount = BackupAmount.refine((value) => value !== '0');
const BackupRows = <T extends z.ZodType>(row: T) => z.array(row).max(1000);
const BackupLabel = z.string().min(1).max(1000);
const BackupTimestamp = z.union([
  TimestampSchema,
  z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
]);

export const BackupV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  workspaceId: BackupId,
  accounts: BackupRows(
    AccountResponseSchema.extend({
      archivedAt: BackupTimestamp.nullable(),
      createdAt: BackupTimestamp,
    }),
  ),
  categories: BackupRows(
    z.strictObject({
      ...CategoryShape,
      id: CategoryIdSchema,
      parentId: CategoryIdSchema.nullable(),
      archivedAt: BackupTimestamp.nullable(),
    }),
  ),
  journals: BackupRows(
    TransactionResponseSchema.extend({
      actorId: BackupId,
      createdAt: BackupTimestamp,
      postings: z
        .array(
          PostingResponseSchema.extend({
            amount: AmountSchema.extend({ amountMinor: BackupPositiveAmount }),
          }),
        )
        .min(2)
        .max(1000),
    }),
  ),
  budgets: BackupRows(
    BudgetVersionSchema.extend({
      createdBy: BackupId,
      lines: BackupRows(
        BudgetLineSchema.extend({
          planned: AmountSchema.extend({ amountMinor: BackupAmount }),
        }),
      ),
    }),
  ),
  goals: BackupRows(
    GoalResponseSchema.extend({
      targetMinor: BackupPositiveAmount,
      components: BackupRows(
        GoalResponseSchema.shape.components.element.extend({
          targetMinor: BackupPositiveAmount,
        }),
      ),
      events: BackupRows(
        z.strictObject({
          version: z.number().int().positive(),
          actorId: BackupId,
          priorState: GoalStateSchema.nullable(),
          newState: GoalStateSchema,
          reason: BackupLabel,
          at: BackupTimestamp,
        }),
      ),
    }),
  ),
  allocations: BackupRows(
    z.strictObject({
      groupId: BackupId,
      ordinal: z.union([z.literal(0), z.literal(1)]),
      accountId: BackupId,
      goalId: BackupId,
      actorId: BackupId,
      action: z.enum(['reserve', 'release']),
      amountMinor: BackupPositiveAmount,
      currency: CurrencySchema,
      at: BackupTimestamp,
    }),
  ),
});

export const BackupValidationSchema = z.strictObject({
  schemaVersion: z.literal(1),
  status: z.literal('valid'),
  cleanTarget: z.boolean(),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  counts: z.strictObject({
    accounts: z.number().int().nonnegative(),
    journals: z.number().int().nonnegative(),
    postings: z.number().int().nonnegative(),
    budgets: z.number().int().nonnegative(),
    goals: z.number().int().nonnegative(),
    allocations: z.number().int().nonnegative(),
  }),
});

export type BackupV1 = z.infer<typeof BackupV1Schema>;
export type BackupValidation = z.infer<typeof BackupValidationSchema>;

// Account operation responses carry only the status and session cookie.
export const SessionStatusSchema = z.union([
  z.literal(204),
  z.literal(400),
  z.literal(403),
  z.literal(429),
  z.literal(503),
]);
const sessionEmail = z.email().max(254);
const sessionPassword = z.string().min(8).max(128);
export const SessionRequests = {
  'sign-up/email': z.strictObject({
    email: sessionEmail,
    password: sessionPassword,
    name: z.string().trim().min(1).max(128),
  }),
  'sign-in/email': z.strictObject({ email: sessionEmail, password: sessionPassword }),
  'sign-out': z.strictObject({}),
  'request-password-reset': z.strictObject({ email: sessionEmail }),
  'reset-password': z.strictObject({
    token: z.string().min(1).max(512),
    newPassword: sessionPassword,
  }),
};

export const DeletionRequestSchema = z.union([
  z.strictObject({ action: z.literal('request'), confirm: z.literal(true) }),
  z.strictObject({ action: z.literal('cancel') }),
]);
export const DeletionReceiptSchema = z.strictObject({
  state: z.enum(['pending', 'cancelled']),
  retention: z.literal('manual-review'),
});

const AccountNameSchema = z.string().trim().min(1).max(80);
export const NewAccountSchema = z
  .strictObject({
    name: AccountNameSchema,
    currency: CurrencySchema,
    kind: z.enum(['asset', 'liability', 'income', 'expense']),
    liquidityClass: z.enum(['liquid', 'restricted']).nullable().optional(),
    openingMinor: z
      .string()
      .regex(/^(0|[1-9]\d{0,17})$/)
      .default('0'),
  })
  .refine(
    (v) =>
      (v.kind === 'asset' || !v.liquidityClass) &&
      (v.openingMinor === '0' || v.kind === 'asset' || v.kind === 'liability'),
  );
export type NewAccount = z.infer<typeof NewAccountSchema>;
export const EditAccountSchema = z.union([
  z.strictObject({ name: AccountNameSchema }),
  z.strictObject({ archived: z.boolean() }),
]);
export type EditAccount = z.infer<typeof EditAccountSchema>;

const AdjustmentAmount = AmountSchema.extend({ amountMinor: z.string().regex(/^[1-9]\d{0,17}$/) });
export const RefundSchema = z.strictObject({
  occurredAt: TimestampSchema,
  description: DescriptionSchema,
  amount: AdjustmentAmount,
  refundAccountId: z.string().min(1),
});
export const ReverseSchema = z.strictObject({
  occurredAt: TimestampSchema,
  reason: DescriptionSchema,
  expectedVersion: z.literal(1),
});
export const SettlementSchema = z.strictObject({
  occurredAt: TimestampSchema,
  description: DescriptionSchema,
  amount: AdjustmentAmount,
  cardAccountId: z.string().min(1),
  cashAccountId: z.string().min(1),
});
export type Adjustment =
  | { action: 'refund'; id: string; data: z.infer<typeof RefundSchema> }
  | { action: 'reverse'; id: string; data: z.infer<typeof ReverseSchema> }
  | { action: 'card-settlement'; data: z.infer<typeof SettlementSchema> };

export const AllocationInputSchema = z
  .strictObject({
    sourceAccountId: z.string().min(1).max(128),
    goalId: z.string().min(1).max(128),
    action: z.enum(['reserve', 'release', 'reassign']),
    amountMinor: PositiveMinorSchema,
    destinationGoalId: z.string().min(1).max(128).optional(),
    confirmable: z.literal(true),
  })
  .refine((x) =>
    x.action === 'reassign'
      ? !!x.destinationGoalId && x.destinationGoalId !== x.goalId
      : x.destinationGoalId === undefined,
  );
export type AllocationInput = z.infer<typeof AllocationInputSchema>;
export const AllocationConfirmationSchema = z.strictObject({
  previewId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
});
export type AllocationConfirmation = z.infer<typeof AllocationConfirmationSchema>;
export const AllocationTotalsSchema = z.strictObject({
  available: z.string().regex(/^-?\d+$/),
  reserved: z.string().regex(/^\d+$/),
  goalReserved: z.string().regex(/^\d+$/),
});
export const AllocationPreviewSchema = AllocationTotalsSchema.extend({
  confirmation: AllocationConfirmationSchema.nullable(),
  shortfall: z.string().regex(/^\d+$/),
  reason: z.enum(['ineligible', 'insufficient']).nullable(),
});
export type AllocationPreview = z.infer<typeof AllocationPreviewSchema>;
export const AllocationResultSchema = z
  .array(
    z.strictObject({
      groupId: z.uuid(),
      goalId: z.string(),
      accountId: z.string(),
      action: z.enum(['release', 'reserve']),
      amountMinor: PositiveMinorSchema,
      currency: CurrencySchema,
    }),
  )
  .min(1)
  .max(2);

export const LocalSnapshotSchema = z.strictObject({
  id: z.string().max(180),
  kind: z.enum(['startup', 'write', 'export', 'rollback']),
  at: z.number().int(),
  bytes: z.number().int().nonnegative(),
});
export const LocalSnapshotListSchema = z.array(LocalSnapshotSchema);
export const LocalRestoreRequestSchema = z.strictObject({ id: z.string().min(1).max(180) });
export const LocalRestoreConfirmSchema = LocalRestoreRequestSchema.extend({ token: z.uuid() });
export const LocalRestorePreviewSchema = z.strictObject({
  token: z.uuid(),
  counts: z.strictObject({
    accounts: z.number(),
    transactions: z.number(),
    goals: z.number(),
    budgets: z.number(),
  }),
});
export type LocalSnapshot = z.infer<typeof LocalSnapshotSchema>;
export type LocalRestorePreview = z.infer<typeof LocalRestorePreviewSchema>;
