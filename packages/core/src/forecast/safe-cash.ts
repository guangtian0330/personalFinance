import { parseGoalDate } from '../goals/planning.js';
import { type CurrencyCode, getCurrencyScale, type Money, toJsonMoney } from '../money/index.js';

export interface SafeCashMonth {
  readonly month: string;
  readonly netReceipts: Money | null;
  readonly essentials: Money | null;
  readonly mandatoryDebt: Money | null;
}

export interface CommittedOutlay {
  readonly id: string;
  readonly startDate: string;
  readonly endDate?: string;
  readonly frequency: 'once' | 'annual';
  readonly amount: Money | null;
}

export interface SafeCashInput {
  readonly currency: CurrencyCode;
  readonly openingLiquid: Money | null;
  readonly essentialMonthlyOutflow: Money | null;
  readonly reserveMonths: number;
  readonly warningBuffer: Money;
  readonly floorViolationCritical: boolean;
  readonly months: readonly SafeCashMonth[];
  readonly committedOutlays: readonly CommittedOutlay[];
}

export type CashRisk = 'HEALTHY' | 'TIGHT' | 'CRITICAL' | 'UNCERTAIN';

const maxZero = (amount: bigint) => (amount < 0n ? 0n : amount);

function monthNumber(month: string): number {
  const date = parseGoalDate(`${month}-01`);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function annualOccurrence(start: Date, year: number): Date {
  const month = start.getUTCMonth();
  const endOfMonth = new Date(0);
  endOfMonth.setUTCFullYear(year, month + 1, 0);
  const occurrence = new Date(0);
  occurrence.setUTCFullYear(year, month, Math.min(start.getUTCDate(), endOfMonth.getUTCDate()));
  return occurrence;
}

function scheduleOutlays(outlays: readonly CommittedOutlay[]) {
  const identifiers = new Set<string>();
  return outlays.map((outlay) => {
    if (identifiers.has(outlay.id)) throw new RangeError('Committed outlay IDs must be unique');
    identifiers.add(outlay.id);
    const start = parseGoalDate(outlay.startDate);
    const end = outlay.endDate === undefined ? null : parseGoalDate(outlay.endDate);
    if (end !== null && end < start) throw new RangeError('Committed outlay ends before it starts');
    return { ...outlay, start, end };
  });
}

function occursInMonth(outlay: ReturnType<typeof scheduleOutlays>[number], month: string) {
  if (outlay.frequency === 'once') return outlay.startDate.slice(0, 7) === month;
  const firstDay = parseGoalDate(`${month}-01`);
  if (firstDay.getUTCMonth() !== outlay.start.getUTCMonth()) return false;
  const occurrence = annualOccurrence(outlay.start, firstDay.getUTCFullYear());
  return occurrence >= outlay.start && (outlay.end === null || occurrence <= outlay.end);
}

export function forecastSafeCash(input: SafeCashInput) {
  if (!Number.isSafeInteger(input.reserveMonths) || input.reserveMonths < 0) {
    throw new RangeError('Reserve months must be a nonnegative whole number');
  }
  getCurrencyScale(input.currency);
  const amount = (value: Money | null, signed = false) => {
    if (value === null) return null;
    toJsonMoney(value);
    if (value.currency !== input.currency) return null;
    if (!signed && value.amountMinor < 0n) throw new RangeError('Cash flows must be nonnegative');
    return value.amountMinor;
  };
  const warningBuffer = amount(input.warningBuffer);
  if (warningBuffer === null)
    throw new RangeError('Warning buffer must use the reporting currency');
  const monthlyEssentials = amount(input.essentialMonthlyOutflow);
  const floor = monthlyEssentials === null ? null : monthlyEssentials * BigInt(input.reserveMonths);
  let liquid = amount(input.openingLiquid, true);
  let previousMonth: number | null = null;
  const outlays = scheduleOutlays(input.committedOutlays);
  const requiresFx = (value: Money | null) => value !== null && value.currency !== input.currency;
  const openingOrFloorNeedsFx =
    requiresFx(input.openingLiquid) || requiresFx(input.essentialMonthlyOutflow);

  const projected = input.months.map((month) => {
    const ordinal = monthNumber(month.month);
    if (previousMonth !== null && ordinal !== previousMonth + 1) {
      throw new RangeError('Forecast months must be consecutive and ascending');
    }
    previousMonth = ordinal;
    const receipts = amount(month.netReceipts);
    const essentials = amount(month.essentials);
    const debt = amount(month.mandatoryDebt);
    const scheduled = outlays.filter((outlay) => occursInMonth(outlay, month.month));
    const committed = scheduled.reduce<bigint | null>((total, outlay) => {
      const value = amount(outlay.amount);
      return total === null || value === null ? null : total + value;
    }, 0n);
    const warnings = [];
    if (receipts === null) warnings.push('NET_RECEIPTS_UNKNOWN');
    if (
      openingOrFloorNeedsFx ||
      [month.netReceipts, month.essentials, month.mandatoryDebt].some(requiresFx) ||
      scheduled.some(({ amount }) => requiresFx(amount))
    ) {
      warnings.push('FX_CONVERSION_UNAVAILABLE');
    }
    if (essentials === null) warnings.push('ESSENTIALS_UNKNOWN');
    if (debt === null) warnings.push('MANDATORY_DEBT_UNKNOWN');
    if (committed === null) warnings.push('COMMITTED_OUTLAY_UNKNOWN');
    if (floor === null) warnings.push('RESERVE_FLOOR_UNKNOWN');
    if (liquid === null) warnings.push('OPENING_LIQUID_UNKNOWN');

    const opening = liquid;
    const cashFlow =
      receipts === null || essentials === null || debt === null || committed === null
        ? null
        : receipts - essentials - debt - committed;
    liquid = opening === null || cashFlow === null ? null : opening + cashFlow;
    const replenishment = floor === null || opening === null ? null : maxZero(floor - opening);
    const free = cashFlow === null || replenishment === null ? null : cashFlow - replenishment;
    const surplus = liquid === null || floor === null ? null : liquid - floor;

    let risk: CashRisk;
    if (
      receipts === 0n ||
      (liquid !== null && liquid < 0n) ||
      (input.floorViolationCritical && surplus !== null && surplus < 0n)
    ) {
      risk = 'CRITICAL';
    } else if (surplus === null || cashFlow === null) {
      risk = 'UNCERTAIN';
    } else {
      risk = surplus < warningBuffer || cashFlow < 0n ? 'TIGHT' : 'HEALTHY';
    }
    return {
      month: month.month,
      netReceiptsMinor: receipts,
      essentialsMinor: essentials,
      mandatoryDebtMinor: debt,
      committedMinor: committed,
      committedOutlayIds: scheduled.map(({ id }) => id),
      closingLiquidMinor: liquid,
      floorMinor: floor,
      freeMinor: free,
      surplus,
      risk,
      warnings,
    };
  });

  // Each additional reservation reduces available liquidity in every subsequent month.
  const riskOrder: Readonly<Record<CashRisk, number>> = {
    HEALTHY: 0,
    TIGHT: 1,
    UNCERTAIN: 2,
    CRITICAL: 3,
  };
  let horizonMinimum: bigint | null | undefined;
  let horizonRisk: CashRisk = 'HEALTHY';
  const limits = projected
    .map(({ surplus, risk }) => ({ surplus, risk }))
    .reverse()
    .map(({ surplus, risk }) => {
      if (surplus === null || horizonMinimum === null) {
        horizonMinimum = null;
      } else if (horizonMinimum === undefined || surplus < horizonMinimum) {
        horizonMinimum = surplus;
      }
      if (riskOrder[risk] > riskOrder[horizonRisk]) horizonRisk = risk;
      return { trough: horizonMinimum, horizonRisk };
    })
    .reverse();

  let retained = 0n;
  return projected.map(({ surplus: _surplus, risk: monthlyRisk, ...month }, index) => {
    const limit = limits[index];
    if (limit === undefined) throw new Error('Forecast horizon limit is missing');
    const { trough, horizonRisk: risk } = limit;
    if (trough == null || month.freeMinor === null) {
      return {
        ...month,
        monthlyRisk,
        risk,
        safeCapacityMinor: null,
        warnings: [...month.warnings, 'HORIZON_LIQUIDITY_UNKNOWN'],
      };
    }
    const room = maxZero(trough - retained);
    const free = maxZero(month.freeMinor);
    let safeCapacityMinor = free;
    if (room < safeCapacityMinor) safeCapacityMinor = room;
    retained += safeCapacityMinor;
    return { ...month, monthlyRisk, risk, safeCapacityMinor };
  });
}
