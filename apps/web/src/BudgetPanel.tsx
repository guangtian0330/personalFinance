import { budgetVersionsForMonthAt } from './budget-effective.js';
import type {
  BudgetDraftRequest,
  BudgetVarianceResponse,
  BudgetVersionResponse,
  CategoryResponse,
  TransactionResponse,
} from '@finpath/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits, localDateTimeValue } from './ledger-view.js';

type Currency = BudgetDraftRequest['currency'];
type Client = ReturnType<typeof createApiClient>;

export function BudgetPanel({
  client,
  transactions,
  onCategories,
}: {
  client: Client;
  transactions: readonly TransactionResponse[];
  onCategories: (categories: CategoryResponse[]) => void;
}) {
  const [selectedMonth, setMonth] = useState(() => localDateTimeValue().slice(0, 7));
  const [annual, setAnnual] = useState(false);
  const [year, setYear] = useState(() => selectedMonth.slice(0, 4));
  const month = annual ? year + '-01' : selectedMonth;
  const periodType = annual ? 'annual' : 'monthly';
  const valid = annual
    ? /^\d{4}$/.test(year) && Number(year) > 0 && Number(year) < 9999
    : /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '0001-01' && month <= '9999-11';
  const [currency, setCurrency] = useState<Currency>('CAD');
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [versions, setVersions] = useState<BudgetVersionResponse[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit reload after a user retry.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void Promise.all([
      client.getCategories(controller.signal),
      client.getBudgets(controller.signal),
    ])
      .then(([items, budgets]) => {
        if (controller.signal.aborted) return;
        setCategories(items.filter((item) => item.flowType === 'expense'));
        onCategories(items);
        setVersions(budgets);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('无法加载预算。请重试。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, onCategories, refresh]);

  const [now, setNow] = useState(() => Date.now());
  const { active, scheduled } = budgetVersionsForMonthAt(
    versions,
    month,
    currency,
    now,
    periodType,
  );
  const scheduledAt = scheduled?.effectiveAt;
  useEffect(() => {
    if (!scheduledAt) return;
    const wait = Math.max(0, Date.parse(scheduledAt) - Math.max(now, Date.now()));
    const timer = setTimeout(() => setNow(Date.now()), Math.min(wait, 2147483647));
    return () => clearTimeout(timer);
  }, [scheduledAt, now]);

  return (
    <section className="budget-panel" aria-label={annual ? '年度预算' : '月度预算'}>
      <div className="budget-controls">
        <label>
          预算期间
          <select
            disabled={saving}
            value={periodType}
            onChange={(e) => setAnnual(e.target.value === 'annual')}
          >
            <option value="monthly">按月</option>
            <option value="annual">按年</option>
          </select>
        </label>
        {annual ? (
          <label>
            预算年份
            <input
              type="number"
              min="1"
              max="9998"
              disabled={saving}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </label>
        ) : (
          <>
            <label htmlFor="budget-month">预算月份</label>
            <input
              id="budget-month"
              type="month"
              value={month}
              disabled={saving}
              min="0001-01"
              max="9999-11"
              onChange={(event) => setMonth(event.target.value)}
            />
          </>
        )}
        <details>
          <summary>高级选项</summary>
          <label htmlFor="budget-currency">预算币种</label>
          <select
            id="budget-currency"
            value={currency}
            disabled={saving}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          >
            <option value="CAD">CAD</option>
            <option value="CNY">CNY</option>
            <option value="JPY">JPY</option>
          </select>
        </details>
      </div>
      {loading && <p role="status">正在加载预算…</p>}
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setRefresh(refresh + 1)}>
            重试预算加载
          </button>
        </div>
      )}
      {scheduled && (
        <p role="status">
          未来预算版本 {scheduled.version} 已安排，将于 {scheduled.periodStart} 生效。
        </p>
      )}
      {!valid && (
        <p role="alert">{annual ? '请输入 0001 至 9998 的四位年份。' : '请选择有效月份。'}</p>
      )}
      {!loading && !error && valid && (
        <details key={'history' + periodType + month + currency}>
          <summary>预算版本历史</summary>
          <p>
            {annual ? year : month} · {currency} · 仅查看计划快照
          </p>
          {versions
            .filter(
              (v) =>
                v.periodType === periodType &&
                v.periodStart === month + '-01' &&
                v.currency === currency,
            )
            .sort((a, b) => b.version - a.version)
            .map((v) => (
              <article key={v.id} aria-label={'预算版本 ' + v.version}>
                <h3>
                  版本 {v.version} ·{' '}
                  {v.id === scheduled?.id
                    ? '待生效'
                    : v.id === active?.id
                      ? '生效中'
                      : v.state === 'draft'
                        ? '草稿'
                        : '已替代'}
                </h3>
                <ul>
                  {v.lines.map((l) => (
                    <li key={l.categoryId}>
                      {categories.find((c) => c.id === l.categoryId)?.name ?? l.categoryId} ·{' '}
                      {formatMinorUnits(BigInt(l.planned.amountMinor), currency)}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          {!versions.some(
            (v) =>
              v.periodType === periodType &&
              v.periodStart === month + '-01' &&
              v.currency === currency,
          ) && <p>暂无版本。</p>}
        </details>
      )}
      {!loading && !error && valid && (
        <PeriodBudget
          key={periodType + month + currency}
          periodType={periodType}
          client={client}
          month={month}
          currency={currency}
          categories={categories}
          active={active}
          hasScheduled={scheduled !== undefined}
          onSaving={setSaving}
          transactions={transactions}
          onSaved={(saved) =>
            setVersions((current) => [
              saved,
              ...current
                .filter((value) => value.id !== saved.id)
                .map((value) =>
                  value.state === 'active' &&
                  value.currency === saved.currency &&
                  value.periodType === saved.periodType &&
                  value.periodStart === saved.periodStart
                    ? { ...value, state: 'superseded' as const }
                    : value,
                ),
            ])
          }
        />
      )}
    </section>
  );
}

function PeriodBudget({
  periodType,
  client,
  month,
  currency,
  categories,
  active,
  hasScheduled,
  transactions,
  onSaved,
  onSaving,
}: {
  client: Client;
  periodType: BudgetVersionResponse['periodType'];
  month: string;
  currency: Currency;
  categories: readonly CategoryResponse[];
  active: BudgetVersionResponse | undefined;
  hasScheduled: boolean;
  transactions: readonly TransactionResponse[];
  onSaved: (version: BudgetVersionResponse) => void;
  onSaving: (saving: boolean) => void;
}) {
  const options = categories.filter((category) => !category.archivedAt);
  const [categoryId, setCategoryId] = useState(options[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [report, setReport] = useState<BudgetVarianceResponse | null>(null);
  const [reportError, setReportError] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportRefresh, setReportRefresh] = useState(0);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const locked = useRef(false);
  const draft = useRef<{ request: string; version: BudgetVersionResponse; base: number } | null>(
    null,
  );
  const activeId = active?.id;

  // A refreshed transaction list triggers an updated report for the same budget.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit report refresh triggers.
  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    setReport(null);
    setReportError('');
    setReportLoading(true);
    void client
      .getBudgetVariance(activeId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setReport(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReportError('无法加载预算差异。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setReportLoading(false);
      });
    return () => controller.abort();
  }, [activeId, client, reportRefresh, transactions]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !categoryId || hasScheduled) return;
    locked.current = true;
    onSaving(true);
    setSaving(true);
    setSaveError('');
    setNotice('');
    try {
      const amountMinor = amountToMinorUnits(amount, currency);
      if (BigInt(amountMinor) > 9223372036854775807n) throw new Error('INVALID_AMOUNT');
      const periodStart = `${month}-01`;
      const end = new Date(`${periodStart}T00:00:00Z`);
      end.setUTCMonth(end.getUTCMonth() + (periodType === 'annual' ? 12 : 1));
      const { active: latest, scheduled } = budgetVersionsForMonthAt(
        await client.getBudgets(),
        month,
        currency,
        Date.now(),
        periodType,
      );
      if (scheduled) throw new Error('SCHEDULED_BUDGET');
      const input: BudgetDraftRequest = {
        periodType,
        periodStart,
        periodEnd: end.toISOString().slice(0, 10),
        currency,
        lines: [
          ...(latest?.lines ?? []).filter((line) => line.categoryId !== categoryId),
          { categoryId, planned: { currency, amountMinor } },
        ],
      };
      const request = JSON.stringify(input);
      const base = latest?.version ?? 0;
      let saved: BudgetVersionResponse;
      if (latest && draft.current?.version.id === latest.id && draft.current.request === request) {
        saved = latest;
      } else {
        if (!draft.current || draft.current.request !== request || draft.current.base !== base) {
          draft.current = { request, version: await client.createBudget(input), base };
        }
        saved = await client.activateBudget(
          draft.current.version.id,
          draft.current.version.revision,
          base,
        );
      }
      draft.current = null;
      onSaved(saved);
      setNotice('预算已保存。');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) draft.current = null;
      setSaveError(
        failure instanceof Error && failure.message === 'INVALID_AMOUNT'
          ? '请输入该币种支持的有效预算金额。'
          : failure instanceof Error && failure.message === 'SCHEDULED_BUDGET'
            ? '该期间已有待生效预算。请刷新后查看。'
            : '预算暂时无法保存。请检查分类和金额后重试。',
      );
    } finally {
      locked.current = false;
      onSaving(false);
      setSaving(false);
    }
  }

  const total = report?.lines.reduce(
    (sum, line) => ({
      planned: sum.planned + BigInt(line.plannedMinor),
      actual: sum.actual + BigInt(line.actualMinor),
    }),
    { planned: 0n, actual: 0n },
  );
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const history = new Map(transactions.map((transaction) => [transaction.id, transaction]));

  return (
    <div className="budget-grid">
      <div>
        <h3>预算概览</h3>
        {!active && <p>{periodType === 'annual' ? '本年暂无生效预算。' : '本月暂无生效预算。'}</p>}
        {reportLoading && <p role="status">正在计算预算差异…</p>}
        {reportError && (
          <div>
            <p role="alert">{reportError}</p>
            <button type="button" onClick={() => setReportRefresh(reportRefresh + 1)}>
              重试计算
            </button>
          </div>
        )}
        {report && total && (
          <>
            <dl className="budget-totals">
              <div>
                <dt>计划</dt>
                <dd>{formatMinorUnits(total.planned, currency)}</dd>
              </div>
              <div>
                <dt>实际</dt>
                <dd>{formatMinorUnits(total.actual, currency)}</dd>
              </div>
              <div>
                <dt>差异</dt>
                <dd>
                  <Variance amount={total.actual - total.planned} currency={currency} />
                </dd>
              </div>
            </dl>
            <ul className="budget-lines">
              {report.lines.map((line) => (
                <li key={line.categoryId}>
                  <strong>{names.get(line.categoryId) ?? line.categoryId}</strong>
                  <div className="budget-line-figures">
                    <span>计划 {formatMinorUnits(BigInt(line.plannedMinor), currency)}</span>
                    <span>实际 {formatMinorUnits(BigInt(line.actualMinor), currency)}</span>
                    <Variance amount={BigInt(line.varianceMinor)} currency={currency} />
                  </div>
                  <details>
                    <summary>计入的交易（{line.transactionIds?.length ?? 0}）</summary>
                    <ul>
                      {line.transactionIds?.map((id) => {
                        const transaction = history.get(id);
                        return (
                          <li key={id}>
                            {transaction ? (
                              <>
                                {transaction.description} ·{' '}
                                <time dateTime={transaction.occurredAt}>
                                  {new Date(transaction.occurredAt).toLocaleString('zh-CN')}
                                </time>
                              </>
                            ) : (
                              id
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <form onSubmit={save}>
        <h3>设置分类预算</h3>
        <label htmlFor="budget-category">预算分类</label>
        <select
          id="budget-category"
          value={categoryId}
          disabled={saving || hasScheduled || options.length === 0}
          onChange={(event) => {
            setCategoryId(event.target.value);
            setSaveError('');
          }}
          required
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <label htmlFor="budget-amount">计划金额（{currency}）</label>
        <input
          id="budget-amount"
          inputMode="decimal"
          value={amount}
          required
          disabled={saving || hasScheduled}
          onChange={(event) => {
            setAmount(event.target.value);
            setSaveError('');
          }}
        />
        {saveError && <p role="alert">{saveError}</p>}
        {notice && <p role="status">{notice}</p>}
        <button type="submit" disabled={saving || hasScheduled || !categoryId}>
          {saving ? '正在保存预算…' : '保存预算'}
        </button>
      </form>
    </div>
  );
}

function Variance({ amount, currency }: { amount: bigint; currency: Currency }) {
  return (
    <strong className={amount > 0n ? 'budget-over' : undefined}>
      {amount > 0n ? '超支 +' : amount < 0n ? '低于计划 ' : ''}
      {formatMinorUnits(amount, currency)}
    </strong>
  );
}
