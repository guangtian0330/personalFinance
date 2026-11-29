export type AlgorithmJson =
  | string
  | boolean
  | number
  | null
  | readonly AlgorithmJson[]
  | { readonly [key: string]: AlgorithmJson };

export type AlgorithmParameters = Readonly<Record<string, AlgorithmJson>>;

export type AlgorithmDefinition = Readonly<{
  id: string;
  version: string;
  specification: string;
  evidence: readonly ('ACCOUNTING_IDENTITY' | 'REFERENCE_METHOD' | 'PRODUCT_POLICY')[];
  defaultPolicy: AlgorithmParameters;
  validatePolicy?: (policy: AlgorithmParameters) => void;
}>;

export function parsePriorityWeights(policy: AlgorithmParameters) {
  const { importance, urgency, delayCost } = policy;
  if (
    Object.keys(policy).length !== 3 ||
    !isUnitDecimal(importance) ||
    !isUnitDecimal(urgency) ||
    !isUnitDecimal(delayCost)
  ) {
    throw new RangeError('Priority weights must be nonnegative decimal strings');
  }
  const scale = Math.max(
    ...[importance, urgency, delayCost].map((weight) => weight.split('.')[1]?.length ?? 0),
  );
  const scaled = (weight: string) => {
    const [whole, fraction = ''] = weight.split('.');
    return BigInt(whole + fraction.padEnd(scale, '0'));
  };
  const units = [scaled(importance), scaled(urgency), scaled(delayCost)] as const;
  const denominator = 10n ** BigInt(scale);
  if (units.reduce((sum, weight) => sum + weight, 0n) !== denominator) {
    throw new RangeError('Priority weights must sum to one');
  }
  return { units, denominator };
}

function isUnitDecimal(value: AlgorithmJson | undefined): value is string {
  return typeof value === 'string' && /^(?:0(?:\.[0-9]+)?|1(?:\.0+)?)$/.test(value);
}

export const PRIORITY_WEIGHT_POLICY = Object.freeze({
  importance: '0.45',
  urgency: '0.35',
  delayCost: '0.20',
});

export const ALGORITHM_REGISTRY: readonly AlgorithmDefinition[] = [
  {
    id: 'MONEY_MINOR_UNITS',
    version: '1.0.0',
    specification: 'REPORTS',
    evidence: ['ACCOUNTING_IDENTITY'],
    defaultPolicy: {},
  },
  {
    id: 'LEDGER_BALANCE',
    version: '1.0.0',
    specification: 'REPORTS',
    evidence: ['ACCOUNTING_IDENTITY'],
    defaultPolicy: {},
  },
  {
    id: 'BUDGET_VARIANCE',
    version: '1.0.0',
    specification: 'REPORTS',
    evidence: ['ACCOUNTING_IDENTITY'],
    defaultPolicy: {},
  },
  {
    id: 'GOAL_HORIZON',
    version: '1.0.0',
    specification: 'PRIORITY',
    evidence: ['PRODUCT_POLICY'],
    defaultPolicy: {},
  },
  {
    id: 'GOAL_MONTHLY_NEED',
    version: '1.0.0',
    specification: 'ALLOCATION',
    evidence: ['ACCOUNTING_IDENTITY'],
    defaultPolicy: {},
  },
  {
    id: 'GOAL_PRIORITY_MCDA',
    version: '1.0.0',
    specification: 'PRIORITY',
    evidence: ['REFERENCE_METHOD', 'PRODUCT_POLICY'],
    defaultPolicy: PRIORITY_WEIGHT_POLICY,
    validatePolicy: parsePriorityWeights,
  },
  {
    id: 'SAFE_CASH_FLOW',
    version: '1.0.0',
    specification: 'FORECAST',
    evidence: ['ACCOUNTING_IDENTITY', 'PRODUCT_POLICY'],
    defaultPolicy: {},
  },
  {
    id: 'GOAL_ALLOC_RULES',
    version: '1.0.0',
    specification: 'ALLOCATION',
    evidence: ['PRODUCT_POLICY'],
    defaultPolicy: {},
  },
  {
    id: 'SCENARIO_CASHFLOW',
    version: '1.0.0',
    specification: 'FORECAST',
    evidence: ['ACCOUNTING_IDENTITY'],
    defaultPolicy: {},
  },
  {
    id: 'FX_REPORTING',
    version: '1.0.0',
    specification: 'REPORTS',
    evidence: ['ACCOUNTING_IDENTITY', 'PRODUCT_POLICY'],
    defaultPolicy: {},
  },
];
