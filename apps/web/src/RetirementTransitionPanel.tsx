import type {
  RetirementHistory,
  RetirementOptions,
  RetirementPreview,
  RetirementPreviewRequest,
} from '@finpath/contracts';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits } from './ledger-view.js';

const expenses = [
  ['housing', '住房'],
  ['food', '食品'],
  ['utilities', '公用事业'],
  ['transport', '交通'],
  ['medication', '药品'],
  ['care', '照护'],
  ['leisure', '休闲'],
  ['travel', '旅行'],
  ['tax', '税费'],
  ['familySupport', '家庭支持'],
] as const;
const incomes = [
  ['pension', '养老金'],
  ['employment', '工作收入'],
  ['other', '其他收入'],
] as const;
const stages = { accumulation: '积累', transition: '过渡', drawdown: '提取' };

type Client = ReturnType<typeof createApiClient>;
export function RetirementTransitionPanel({ client }: { client: Client }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>退休过渡预算</summary>
      {open && <RetirementForm client={client} />}
    </details>
  );
}

function RetirementForm({ client }: { client: Client }) {
  const [options, setOptions] = useState<RetirementOptions | null>(null);
  const [history, setHistory] = useState<RetirementHistory>([]);
  const [preview, setPreview] = useState<{
    request: RetirementPreviewRequest;
    result: RetirementPreview;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const confirm = useRef<HTMLParagraphElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      client.getRetirementOptions(controller.signal),
      client.getRetirementHistory(controller.signal),
    ])
      .then(([options, history]) => {
        if (!controller.signal.aborted) {
          setOptions(options);
          setHistory(history);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage('无法载入退休过渡资料。');
      });
    return () => controller.abort();
  }, [client]);

  useEffect(() => {
    if (preview) confirm.current?.focus();
  }, [preview]);

  async function run(action: () => Promise<void>, failure: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    const amount = (name: string) => amountToMinorUnits(field(name), options.currency);
    void run(async () => {
      setPreview(null);
      const request: RetirementPreviewRequest = {
        effectiveDate: `${field('effective')}-01`,
        drawdownDate: field('drawdown'),
        incomes: incomes.flatMap(([kind]) =>
          field(kind) === '' ? [] : [{ kind, amountMinor: amount(kind) }],
        ),
        expenses: expenses.flatMap(([kind]) =>
          field(kind) === ''
            ? []
            : [
                {
                  kind,
                  categoryId: field(`${kind}-category`),
                  amountMinor: amount(kind),
                },
              ],
        ),
      };
      setPreview({ request, result: await client.previewRetirement(request) });
    }, '无法预览。请选择未来生效月、较晚的提取日期，以及有效的金额和费用分类。');
  }

  return (
    <section aria-label="退休过渡方案">
      {options && (
        <form onSubmit={calculate}>
          <label>
            退休过渡生效月 <input name="effective" type="month" required />
          </label>
          <label>
            退休提取开始日 <input name="drawdown" type="date" required />
          </label>
          <fieldset>
            <legend>规划月收入（{options.currency}）</legend>
            {incomes.map(([kind, title]) => (
              <label key={kind}>
                {title}
                <input name={kind} inputMode="decimal" />
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>可选月预算（{options.currency}）</legend>
            {expenses.map(([kind, title]) => (
              <div key={kind}>
                <label>
                  {title}月预算 <input name={kind} inputMode="decimal" />
                </label>
                <label>
                  {title}费用分类{' '}
                  <select name={`${kind}-category`}>
                    <option value="">选择分类</option>
                    {options.categories.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </fieldset>
          <button ref={origin} type="submit" disabled={busy}>
            预览退休过渡
          </button>
        </form>
      )}
      {preview && (
        <section aria-label="确认退休过渡">
          <p ref={confirm} tabIndex={-1}>
            确认安排 {preview.result.effectiveDate} 生效的未来预算？
          </p>
          <RetirementSummary item={preview.result} options={options} />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const { budgetId } = await client.confirmRetirement(
                  preview.result.previewHash,
                  preview.request,
                );
                setHistory((previous) => [
                  { budgetId, snapshot: preview.result },
                  ...previous.filter((entry) => entry.budgetId !== budgetId),
                ]);
                setPreview(null);
                setMessage('已安排退休过渡预算。');
              }, '无法确认。请重新预览后重试。')
            }
          >
            确认退休过渡预算
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPreview(null);
              origin.current?.focus();
            }}
          >
            取消退休预览
          </button>
        </section>
      )}
      <p role="status">{message}</p>
      {history.map(({ budgetId, snapshot }) => (
        <details key={budgetId}>
          <summary>退休过渡计划 · {snapshot.effectiveDate}</summary>
          <RetirementSummary item={snapshot} options={options} />
        </details>
      ))}
    </section>
  );
}

function RetirementSummary({
  item,
  options,
}: {
  item: RetirementPreview;
  options: RetirementOptions | null;
}) {
  const titles = new Map(options?.categories.map(({ id, name }) => [id, name]));
  return (
    <>
      <p>当前阶段：{stages[item.stage]}</p>
      <p>
        过渡从 {item.effectiveDate} 开始。提取从 {item.drawdownDate} 开始。
      </p>
      <p>预计月收入 {formatMinorUnits(BigInt(item.projectedIncomeMinor), item.currency)}</p>
      <ul>
        {item.lines.map(({ categoryId, plannedMinor }) => (
          <li key={categoryId}>
            {titles.get(categoryId) ?? categoryId} ·{' '}
            {formatMinorUnits(BigInt(plannedMinor), item.currency)}
          </li>
        ))}
      </ul>
    </>
  );
}
