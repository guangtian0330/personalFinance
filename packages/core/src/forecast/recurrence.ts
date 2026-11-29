import { parseGoalDate } from '../goals/planning.js';
import { type CurrencyCode, type Money, toJsonMoney } from '../money/index.js';
import { forecastSafeCash, type SafeCashInput } from './safe-cash.js';

export type ForecastEntryKind =
  | 'netReceipt'
  | 'essential'
  | 'mandatoryDebt'
  | 'irregular'
  | 'withheldPayroll';
export type ForecastConfidence = 'verified' | 'estimated' | 'uncertain';

export interface RecurringForecastRule {
  readonly id: string;
  readonly kind: ForecastEntryKind;
  readonly frequency: 'once' | 'monthly' | 'quarterly' | 'annual';
  readonly startDate: string;
  readonly endDate?: string;
  readonly amount: Money | null;
  readonly confidence: ForecastConfidence;
}

export interface PostedForecastEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly ruleId?: string;
  readonly kind: ForecastEntryKind;
  readonly amount: Money;
}

export interface MonthlyCashForecastInput
  extends Omit<SafeCashInput, 'months' | 'committedOutlays'> {
  readonly asOf: string;
  readonly timezone: string;
  readonly includeAsOfDate?: false;
  readonly horizonMonths: number;
  readonly rules: readonly RecurringForecastRule[];
  readonly posted: readonly PostedForecastEntry[];
}

const stepMonths = { once: 0, monthly: 1, quarterly: 3, annual: 12 } as const;
const monthOrdinal = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();

function calendarDate(ordinal: number, day: number) {
  const year = Math.floor(ordinal / 12);
  const month = ordinal % 12;
  const end = new Date(0);
  end.setUTCFullYear(year, month + 1, 0);
  const date = new Date(0);
  date.setUTCFullYear(year, month, Math.min(day, end.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

function localDate(instant: string, formatter: Intl.DateTimeFormat): string {
  const time = new Date(instant);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== instant) {
    throw new RangeError('Forecast instants must use canonical UTC ISO timestamps');
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(time).map(({ type, value }) => [type, value]),
  );
  return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}`;
}

function validateAmount(amount: Money | null) {
  if (amount === null) return;
  toJsonMoney(amount);
  if (amount.amountMinor < 0n) throw new RangeError('Forecast amounts cannot be negative');
}

function sumKind(
  sources: readonly RecurringForecastRule[],
  kind: ForecastEntryKind,
  currency: CurrencyCode,
): Money | null {
  let amountMinor = 0n;
  for (const { amount, confidence, kind: sourceKind } of sources) {
    if (sourceKind !== kind) continue;
    if (amount === null || confidence === 'uncertain' || currency !== amount.currency) return null;
    amountMinor += amount.amountMinor;
  }
  return { currency, amountMinor };
}

export function projectMonthlyCash(input: MonthlyCashForecastInput) {
  if (
    !Number.isSafeInteger(input.horizonMonths) ||
    input.horizonMonths < 1 ||
    input.horizonMonths > 120
  ) {
    throw new RangeError('Forecast horizon must be between 1 and 120 months');
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: input.timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const asOf = localDate(input.asOf, formatter);
  const firstMonth = monthOrdinal(parseGoalDate(asOf));
  const posted = input.posted
    .map(({ occurredAt, ...entry }) => {
      validateAmount(entry.amount);
      return {
        ...entry,
        occurredAt,
        date: localDate(occurredAt, formatter),
        provenance: 'posted' as const,
      };
    })
    .filter(({ occurredAt }) => occurredAt <= input.asOf);
  const settled = new Set(
    posted.map(({ ruleId, date, kind, amount }) =>
      JSON.stringify([ruleId, date, kind, amount.currency]),
    ),
  );
  const ids = new Set<string>();
  const rules = input.rules.map((rule) => {
    if (!rule.id || ids.has(rule.id)) throw new RangeError('Recurring rule IDs must be distinct');
    ids.add(rule.id);
    validateAmount(rule.amount);
    const start = parseGoalDate(rule.startDate);
    if (rule.endDate !== undefined && parseGoalDate(rule.endDate) < start) {
      throw new RangeError('Recurring rule ends before it starts');
    }
    return { rule, start, ordinal: monthOrdinal(start), cadence: stepMonths[rule.frequency] };
  });
  const rows = Array.from({ length: input.horizonMonths }, (_, index) => {
    const ordinal = firstMonth + index;
    const month = calendarDate(ordinal, 1).slice(0, 7);
    const projected = rules.flatMap(({ rule, start, ordinal: anchor, cadence }) => {
      const elapsed = ordinal - anchor;
      if (elapsed < 0 || (cadence === 0 ? elapsed !== 0 : elapsed % cadence !== 0)) return [];
      const date = calendarDate(ordinal, start.getUTCDate());
      if (
        date < asOf ||
        (input.includeAsOfDate === false && date === asOf) ||
        (rule.endDate !== undefined && date > rule.endDate) ||
        settled.has(
          JSON.stringify([rule.id, date, rule.kind, rule.amount?.currency ?? input.currency]),
        )
      )
        return [];
      return [{ ...rule, date, provenance: 'projected' as const }];
    });
    return {
      month,
      projected,
      posted: posted.filter(({ date }) => date.slice(0, 7) === month),
    };
  });

  const capacity = forecastSafeCash({
    ...input,
    months: rows.map(({ month, projected }) => ({
      month,
      netReceipts: sumKind(projected, 'netReceipt', input.currency),
      essentials: sumKind(projected, 'essential', input.currency),
      mandatoryDebt: sumKind(projected, 'mandatoryDebt', input.currency),
    })),
    committedOutlays: rows.flatMap(({ projected }) =>
      projected
        .filter(({ kind }) => kind === 'irregular')
        .map(({ id, date, amount, confidence }) => ({
          id: JSON.stringify([id, date]),
          startDate: date,
          frequency: 'once' as const,
          amount: confidence === 'uncertain' ? null : amount,
        })),
    ),
  });

  return {
    algorithmId: 'SCENARIO_CASHFLOW' as const,
    version: '1.0.0' as const,
    timezone: input.timezone,
    months: rows.map((row, index) => ({
      ...row,
      capacity: capacity[index],
      uncertainRuleIds: row.projected
        .filter(({ confidence }) => confidence === 'uncertain')
        .map(({ id }) => id),
      estimatedRuleIds: row.projected
        .filter(({ confidence }) => confidence === 'estimated')
        .map(({ id }) => id),
    })),
  };
}
