import { type CurrencyCode, getCurrencyScale } from '../money/index.js';

export interface FxRate {
  readonly baseCurrency: CurrencyCode;
  readonly quoteCurrency: CurrencyCode;
  readonly asOf: string;
  readonly rateDecimal: string;
  readonly source: string;
}

export function rateFraction(decimal: string) {
  if (!/^(0|[1-9]\d{0,17})(\.\d{1,18})?$/.test(decimal)) {
    throw new RangeError('FX rate requires an exact decimal');
  }
  const [whole, fraction = ''] = decimal.split('.');
  const numerator = BigInt(whole + fraction);
  if (numerator <= 0n) throw new RangeError('FX rate must be positive');
  return { numerator, denominator: 10n ** BigInt(fraction.length) };
}

export function valueNativeMinor(amount: bigint, rate: FxRate): bigint {
  const { numerator, denominator } = rateFraction(rate.rateDecimal);
  const scaled = amount * numerator * 10n ** BigInt(getCurrencyScale(rate.quoteCurrency));
  const divisor = denominator * 10n ** BigInt(getCurrencyScale(rate.baseCurrency));
  const magnitude = scaled < 0n ? -scaled : scaled;
  const rounded = (magnitude * 2n + divisor) / (2n * divisor);
  return scaled < 0n ? -rounded : rounded;
}

export function valueNativeSnapshot(
  native: readonly { currency: CurrencyCode; netWorthMinor: bigint }[],
  quoteCurrency: CurrencyCode,
  rates: readonly FxRate[],
  asOf: string,
) {
  const rows = native.map(({ currency, netWorthMinor }) => {
    if (currency === quoteCurrency) return { currency, convertedMinor: netWorthMinor, rate: null };
    const rate =
      rates.find(
        (item) =>
          item.baseCurrency === currency &&
          item.quoteCurrency === quoteCurrency &&
          item.asOf === asOf,
      ) ?? null;
    return { currency, convertedMinor: rate ? valueNativeMinor(netWorthMinor, rate) : null, rate };
  });
  const missingCurrencies = rows
    .filter(({ convertedMinor }) => convertedMinor === null)
    .map(({ currency }) => currency);
  const totalMinor =
    missingCurrencies.length === 0
      ? rows.reduce((sum, { convertedMinor }) => sum + (convertedMinor ?? 0n), 0n)
      : null;
  return { rows, missingCurrencies, totalMinor };
}
