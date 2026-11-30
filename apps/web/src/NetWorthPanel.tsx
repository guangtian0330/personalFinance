import type { FxRateSnapshot, NetWorthResponse } from '@finpath/contracts';
import { type FormEvent, useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';
import { formatMinorUnits } from './ledger-view.js';

export function NetWorthPanel({ client }: { client: ReturnType<typeof createApiClient> }) {
  const [report, setReport] = useState<NetWorthResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    const date = String(data.get('asOf') ?? '');
    const compareAsOf = String(data.get('compare') ?? '');
    try {
      setReport(await client.getNetWorth(date, { reportingCurrency: quote, compareAsOf }));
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
          <label>
            折算币种
            <select value={quote} onChange={(event) => setQuote(event.target.value)}>
              <option value="">仅显示原币</option>
              <option>CAD</option>
              <option>CNY</option>
              <option>JPY</option>
            </select>
          </label>
          {quote && (
            <label>
              对照日期（可选） <input type="date" name="compare" />
            </label>
          )}
          <button type="submit" disabled={busy}>
            查看净资产
          </button>
        </form>
        {busy && <p role="status">正在计算净资产…</p>}
        {error && <p role="alert">{error}</p>}
        <FxRateForm client={client} />
        {report && (
          <>
            <p>
              截至 {report.asOf} · {report.timezone}
            </p>
            {report.totals.length === 0 && <p>该日期没有可报告的余额。</p>}
            {report.valuation && <Valuation valuation={report.valuation} />}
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

function RateLabel({ rate }: { rate: FxRateSnapshot }) {
  return (
    <>
      {rate.asOf} · 1 {rate.baseCurrency} = {rate.rateDecimal} {rate.quoteCurrency} · 来源：
      {rate.source}
    </>
  );
}

function Valuation({ valuation }: { valuation: NonNullable<NetWorthResponse['valuation']> }) {
  const money = (amount: string | null) =>
    amount === null ? '数据不足' : formatMinorUnits(BigInt(amount), valuation.currency);
  const comparison = valuation.comparison;
  const rates = [
    ...new Map(
      [
        ...(comparison?.priorRates ?? []),
        ...(comparison?.currentRates ?? []),
        ...valuation.rows.flatMap(({ rate }) => (rate ? [rate] : [])),
      ].map((rate) => [`${rate.baseCurrency}:${rate.quoteCurrency}:${rate.asOf}`, rate]),
    ).entries(),
  ];
  return (
    <section aria-label="折算净资产">
      <h3>折算净资产（{valuation.currency}）</h3>
      <p>
        {valuation.totalMinor === null
          ? `缺少同日汇率：${valuation.missingCurrencies.join('、')}`
          : money(valuation.totalMinor)}
      </p>
      {rates.length > 0 && (
        <ul>
          {rates.map(([key, rate]) => (
            <li key={key}>
              <RateLabel rate={rate} />
            </li>
          ))}
        </ul>
      )}
      {comparison && comparison.missingCurrencies.length > 0 && (
        <p>对照缺少同日汇率：{comparison.missingCurrencies.join('、')}</p>
      )}
      {comparison && (
        <dl>
          <dt>净资产变动</dt>
          <dd>{money(comparison.netWorthMovementMinor)}</dd>
          <dt>汇率变动影响</dt>
          <dd>{money(comparison.fxMovementMinor)}</dd>
          <dt>未归因变动</dt>
          <dd>{money(comparison.unexplainedMovementMinor)}</dd>
        </dl>
      )}
      <p>投资回报：缺少估值或成本依据。</p>
    </section>
  );
}

function FxRateForm({ client }: { client: ReturnType<typeof createApiClient> }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus('');
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '');
    try {
      await client.saveFxRate({
        baseCurrency: value('base') as FxRateSnapshot['baseCurrency'],
        quoteCurrency: value('quote') as FxRateSnapshot['quoteCurrency'],
        asOf: value('date'),
        rateDecimal: value('rate'),
        source: value('source'),
      });
      setStatus('已保存同日汇率。重新查看净资产即可使用。');
    } catch {
      setStatus('无法保存汇率。请检查日期、币种、来源或已有快照。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>录入报表汇率</summary>
      <form onSubmit={submit}>
        <label>
          汇率日期 <input name="date" type="date" required />
        </label>
        <label>
          基础币种{' '}
          <select name="base" defaultValue="JPY">
            <option>CAD</option>
            <option>CNY</option>
            <option>JPY</option>
          </select>
        </label>
        <label>
          报价币种{' '}
          <select name="quote">
            <option>CAD</option>
            <option>CNY</option>
            <option>JPY</option>
          </select>
        </label>
        <label>
          每基础单位报价 <input name="rate" inputMode="decimal" required />
        </label>
        <label>
          汇率来源 <input name="source" maxLength={100} required />
        </label>
        <button type="submit" disabled={busy}>
          保存汇率快照
        </button>
        <p role="status">{status}</p>
      </form>
    </details>
  );
}
