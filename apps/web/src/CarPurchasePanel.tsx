import type {
  CarCostPreview,
  CarCostPreviewRequest,
  CategoryResponse,
  GoalResponse,
} from '@finpath/contracts';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits } from './ledger-view.js';

type Props = {
  client: ReturnType<typeof createApiClient>;
  goal: GoalResponse;
  onComplete: () => void;
};
const costs = [
  ['insurance', '保险'],
  ['maintenance', '维护'],
  ['parking', '停车'],
  ['charging', '充电'],
] as const;

export function CarPurchasePanel(props: Props) {
  const [open, setOpen] = useState(false);
  if (!['active', 'paused', 'funded', 'executing', 'completed'].includes(props.goal.state))
    return null;
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>购车与运营费用</summary>
      {open && <CarPurchaseForm {...props} />}
    </details>
  );
}

function CarPurchaseForm({ client, goal, onComplete }: Props) {
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [preview, setPreview] = useState<{
    input: CarCostPreviewRequest;
    result: CarCostPreview;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pending = useRef<HTMLParagraphElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const showCosts = goal.state === 'funded' || goal.state === 'completed';
  useEffect(() => {
    if (!showCosts) return;
    const controller = new AbortController();
    void client
      .getCarCostCategories(goal.id, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setCategories(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeedback('无法读取费用分类。');
      });
    return () => controller.abort();
  }, [client, goal.id, showCosts]);
  useEffect(() => {
    if (recording || preview) pending.current?.focus();
  }, [recording, preview]);

  async function operation(action: () => Promise<void>, failure: string) {
    setBusy(true);
    setFeedback('');
    try {
      await action();
    } catch {
      setFeedback(failure);
    } finally {
      setBusy(false);
    }
  }

  function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void operation(async () => {
      const input: CarCostPreviewRequest = {
        periodStart: `${data.get('period')}-01`,
        costs: costs.flatMap(([kind]) => {
          const amount = String(data.get(kind) ?? '').trim();
          return amount === ''
            ? []
            : [
                {
                  kind,
                  categoryId: String(data.get(`${kind}-category`) ?? ''),
                  amountMinor: amountToMinorUnits(amount, goal.currency),
                },
              ];
        }),
      };
      setPreview({ input, result: await client.previewCarCosts(goal.id, input) });
    }, '无法预览。请选择未来月份、费用金额及分类。');
  }

  return (
    <div>
      {goal.state !== 'completed' && (
        <button type="button" disabled={busy} onClick={() => setRecording(true)}>
          记录购车已完成
        </button>
      )}
      {recording && (
        <section aria-label="确认购车完成">
          <p ref={pending} tabIndex={-1}>
            确认这笔购车已完成？这里只记录目标状态。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void operation(async () => {
                await client.completeCarPurchase(goal);
                setRecording(false);
                onComplete();
              }, '无法记录完成。请确认目标已筹足并刷新后重试。')
            }
          >
            确认购车完成
          </button>
          <button type="button" disabled={busy} onClick={() => setRecording(false)}>
            返回
          </button>
        </section>
      )}
      {showCosts && (
        <form onSubmit={compare}>
          <label>
            费用开始月份 <input name="period" type="month" required />
          </label>
          {costs.map(([kind, name]) => (
            <div key={kind}>
              <label>
                {name}月费 <input name={kind} inputMode="decimal" />
              </label>
              <label>
                {name}预算分类{' '}
                <select name={`${kind}-category`}>
                  <option value="">选择分类</option>
                  {categories.map(({ id, name: category }) => (
                    <option key={id} value={id}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
          {categories.length === 0 && <p>请先在预算分类中准备费用类别。</p>}
          <button ref={launch} type="submit" disabled={busy || !categories.length}>
            预览运营费用
          </button>
        </form>
      )}
      {preview && (
        <section aria-label="确认运营费用预算">
          <p ref={pending} tabIndex={-1}>
            确认创建 {preview.result.periodStart.slice(0, 7)} 的预算草稿？
          </p>
          <ul>
            {preview.result.lines.map(({ categoryId, plannedMinor }) => (
              <li key={categoryId}>
                {categories.find(({ id }) => id === categoryId)?.name ?? categoryId}
                {' · '}
                {formatMinorUnits(BigInt(plannedMinor), preview.result.currency)}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void operation(async () => {
                await client.confirmCarCosts(goal.id, preview.result.previewHash, preview.input);
                setPreview(null);
                setFeedback('已创建运营费用预算草稿。');
              }, '无法接受预览。请重新预览后重试。')
            }
          >
            接受并创建预算草稿
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPreview(null);
              launch.current?.focus();
            }}
          >
            取消费用预览
          </button>
        </section>
      )}
      <p role="status">{feedback}</p>
    </div>
  );
}
