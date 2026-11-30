import type { NetWorthResponse } from '@finpath/contracts';
import { type FormEvent, useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';
import { formatMinorUnits } from './ledger-view.js';

export function NetWorthPanel({ client }: { client: ReturnType<typeof createApiClient> }) {
  const [report, setReport] = useState<NetWorthResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const date = String(new FormData(event.currentTarget).get('asOf') ?? '');
    try {
      setReport(await client.getNetWorth(date));
    } catch {
      setError('无法加载该日期的净资产。请检查日期并重试。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <details className="budget-disclosure">
      <summary>净资产历史（预览）</summary>
      <section aria-label="净资产历史">
        <form onSubmit={run}>
          <label>
            净资产截至日期 <input type="date" name="asOf" required />
          </label>
          <button type="submit" disabled={busy}>
            查看净资产
          </button>
        </form>
        {busy && <p role="status">正在计算净资产…</p>}
        {error && <p role="alert">{error}</p>}
        {report && (
          <>
            <p>
              截至 {report.asOf} · {report.timezone}
            </p>
            {report.totals.length === 0 && <p>该日期没有可报告的余额。</p>}
            {report.totals.map((row) => {
              const money = (amount: string) => formatMinorUnits(BigInt(amount), row.currency);
              return (
                <section key={row.currency} aria-label={`${row.currency} 净资产`}>
                  <h3>{row.currency}</h3>
                  <dl>
                    <dt>资产</dt>
                    <dd>{money(row.assetsMinor)}</dd>
                    <dt>负债</dt>
                    <dd>{money(row.liabilitiesMinor)}</dd>
                    <dt>净资产</dt>
                    <dd>{money(row.netWorthMinor)}</dd>
                  </dl>
                  <ul>
                    {report.accounts
                      .filter(({ currency }) => currency === row.currency)
                      .map((account) => (
                        <li key={account.id}>
                          {account.name} · {account.kind === 'asset' ? '资产' : '负债'} ·{' '}
                          {money(account.balanceMinor)}
                        </li>
                      ))}
                  </ul>
                </section>
              );
            })}
          </>
        )}
      </section>
    </details>
  );
}
