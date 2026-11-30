import type { AccountKind } from '../accounts/index.js';
import type { CurrencyCode } from '../money/index.js';

export interface ReportMovement {
  readonly accountId: string;
  readonly name: string;
  readonly kind: 'asset' | 'liability' | 'expense';
  readonly currency: CurrencyCode;
  readonly side: 'debit' | 'credit';
  readonly amountMinor: bigint;
}

export function nativeNetWorth(rows: readonly ReportMovement[]) {
  const accounts = new Map<
    string,
    { id: string; name: string; kind: AccountKind; currency: CurrencyCode; balanceMinor: bigint }
  >();
  const totals = new Map<
    CurrencyCode,
    { assetsMinor: bigint; liabilitiesMinor: bigint; recognizedExpenseMinor: bigint }
  >();
  for (const row of rows) {
    const positive = row.kind === 'liability' ? row.side === 'credit' : row.side === 'debit';
    const change = positive ? row.amountMinor : -row.amountMinor;
    const bucket = totals.get(row.currency) ?? {
      assetsMinor: 0n,
      liabilitiesMinor: 0n,
      recognizedExpenseMinor: 0n,
    };
    totals.set(row.currency, bucket);
    if (row.kind === 'expense') bucket.recognizedExpenseMinor += change;
    else {
      if (row.kind === 'asset') bucket.assetsMinor += change;
      else bucket.liabilitiesMinor += change;
      const account = accounts.get(row.accountId) ?? {
        id: row.accountId,
        name: row.name,
        kind: row.kind,
        currency: row.currency,
        balanceMinor: 0n,
      };
      account.balanceMinor += change;
      accounts.set(row.accountId, account);
    }
  }
  return {
    totals: [...totals.keys()].sort().flatMap((currency) => {
      const bucket = totals.get(currency);
      return bucket
        ? [{ currency, ...bucket, netWorthMinor: bucket.assetsMinor - bucket.liabilitiesMinor }]
        : [];
    }),
    accounts: [...accounts.values()].sort((left, right) =>
      left.id < right.id ? -1 : left.id === right.id ? 0 : 1,
    ),
  };
}
