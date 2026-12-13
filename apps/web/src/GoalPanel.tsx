import { RetirementTransitionPanel } from './RetirementTransitionPanel.js';
import { CarPurchasePanel } from './CarPurchasePanel.js';
import { FundingPlanDisclosure } from './FundingPlanPanel.js';
import type {
  AccountResponse,
  AllocationConfirmation,
  AllocationInput,
  GoalResponse,
} from '@finpath/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits } from './ledger-view.js';

type Client = ReturnType<typeof createApiClient>;
type Currency = GoalResponse['currency'];
const states: Record<GoalResponse['state'], string> = {
  draft: '草稿',
  queued: '排队中',
  active: '活跃',
  paused: '已暂停',
  funded: '已筹足',
  executing: '执行中',
  completed: '已完成',
  cancelled: '已取消',
};
type ComponentInput = { key: string; title: string; amount: string };
type PendingTransition = { goal: GoalResponse; to: 'active' | 'cancelled' };

export function GoalPanel({
  client,
  accounts,
}: {
  client: Client;
  accounts: readonly AccountResponse[];
}) {
  const [revision, bump] = useState(0);
  const [goals, setGoals] = useState<GoalResponse[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<PendingTransition | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const [template, setTemplate] = useState('');
  const confirmation = useRef<HTMLParagraphElement>(null);
  const confirmationOrigin = useRef<HTMLButtonElement>(null);
  const [type, setType] = useState<GoalResponse['type']>('simple');
  const [title, setTitle] = useState('');
  const [currency, setCurrency] = useState<Currency>('CAD');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [components, setComponents] = useState<ComponentInput[]>([]);
  const active = goals.filter((goal) => goal.state === 'active').length;

  // biome-ignore lint/correctness/useExhaustiveDependencies: A user retry explicitly reloads goals.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void client
      .getGoals(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setGoals(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('无法加载目标。请重试。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, refresh]);

  useEffect(() => {
    if (pending) confirmation.current?.focus();
  }, [pending]);

  function preset(value: string) {
    setTemplate(value);
    if (value === 'car') {
      setType('simple');
      setTitle('购车');
      setComponents([]);
    } else if (value === 'wedding') {
      setType('composite');
      setTitle('婚礼');
      setComponents(
        ['仪式', '蜜月'].map((name) => ({ key: crypto.randomUUID(), title: name, amount: '' })),
      );
    }
  }

  async function perform(write: () => Promise<GoalResponse>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await write();
      setGoals((items) => [...items.filter((goal) => goal.id !== result.id), result]);
      setPending(null);
    } catch (failure) {
      if (failure instanceof ApiError && failure.error.code === 'GOAL_ACTIVE_LIMIT') {
        setError('已有 3 个活跃目标。暂停一个目标后可再激活。');
      } else if (failure instanceof ApiError && failure.status === 409) {
        setError('目标已更新，请刷新后重试。');
      } else {
        setError('无法保存目标。请检查金额、组件和目标状态。');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform(async () => {
      const result = await client.createGoal({
        title,
        type,
        currency,
        deadline: deadline || null,
        targetMinor: amountToMinorUnits(target, currency),
        ...(type === 'composite'
          ? {
              components: components.map((item) => ({
                title: item.title,
                targetMinor: amountToMinorUnits(item.amount, currency),
              })),
            }
          : {}),
      });
      setTemplate('');
      setTitle('');
      setDeadline('');
      setTarget('');
      setComponents([]);
      setType('simple');
      return result;
    });
  }

  function transition(goal: GoalResponse, to: GoalResponse['state']) {
    void perform(() => client.transitionGoal(goal, to, '用户在目标管理中确认'));
  }

  return (
    <section className="goal-panel" aria-label="目标管理">
      <p aria-live="polite">活跃目标 {active} / 3</p>
      {loading && <p role="status">正在加载目标…</p>}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        disabled={busy || loading}
        onClick={() => setRefresh((value) => value + 1)}
      >
        刷新目标
      </button>
      <form onSubmit={create}>
        <h3>创建目标</h3>
        <fieldset disabled={busy || loading}>
          <label htmlFor="goal-preset">目标模板</label>
          <select
            id="goal-preset"
            value={template}
            onChange={(event) => preset(event.target.value)}
          >
            <option value="">自定义</option>
            <option value="car">购车</option>
            <option value="wedding">婚礼</option>
          </select>
          <label htmlFor="goal-kind">目标类型</label>
          <select
            id="goal-kind"
            value={type}
            onChange={(event) => setType(event.target.value as GoalResponse['type'])}
          >
            <option value="simple">简单目标</option>
            <option value="composite">复合目标</option>
          </select>
          <label htmlFor="goal-title">目标名称</label>
          <input
            id="goal-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            maxLength={200}
          />
          <label htmlFor="goal-currency">目标币种</label>
          <select
            id="goal-currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          >
            <option>CAD</option>
            <option>CNY</option>
            <option>JPY</option>
          </select>
          <label htmlFor="goal-target">目标金额</label>
          <input
            id="goal-target"
            inputMode="decimal"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            required
          />
          <label htmlFor="goal-deadline">目标期限</label>
          <input
            id="goal-deadline"
            type="date"
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
          />
          {type === 'composite' && (
            <div>
              <h4>组成部分</h4>
              {components.map((item, index) => (
                <div key={item.key} className="goal-component">
                  <label htmlFor={`component-name-${item.key}`}>组件 {index + 1} 名称</label>
                  <input
                    id={`component-name-${item.key}`}
                    value={item.title}
                    required
                    onChange={(event) =>
                      setComponents((items) =>
                        items.map((part) =>
                          part.key === item.key ? { ...part, title: event.target.value } : part,
                        ),
                      )
                    }
                  />
                  <label htmlFor={`component-amount-${item.key}`}>组件 {index + 1} 金额</label>
                  <input
                    id={`component-amount-${item.key}`}
                    inputMode="decimal"
                    value={item.amount}
                    required
                    onChange={(event) =>
                      setComponents((items) =>
                        items.map((part) =>
                          part.key === item.key ? { ...part, amount: event.target.value } : part,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setComponents((items) => items.filter((part) => part.key !== item.key))
                    }
                  >
                    移除组件 {index + 1}
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setComponents((items) => [
                    ...items,
                    { key: crypto.randomUUID(), title: '', amount: '' },
                  ])
                }
              >
                添加组件
              </button>
            </div>
          )}
        </fieldset>
        <button type="submit" disabled={busy || loading}>
          保存目标
        </button>
      </form>

      <ul className="goal-items">
        {goals.map((goal) => (
          <li key={goal.id}>
            <article aria-label={goal.title}>
              <h3>{goal.title}</h3>
              <p>
                {states[goal.state]} · {formatMinorUnits(BigInt(goal.targetMinor), goal.currency)}
              </p>
              <p>期限 {goal.deadline ?? '未设定'}</p>
              {goal.components.length > 0 && (
                <ul>
                  {goal.components.map((item) => (
                    <li key={item.id}>
                      {item.title} · {formatMinorUnits(BigInt(item.targetMinor), goal.currency)}
                    </li>
                  ))}
                </ul>
              )}
              <div className="goal-actions">
                {goal.state === 'draft' && (
                  <button type="button" disabled={busy} onClick={() => transition(goal, 'queued')}>
                    加入队列
                  </button>
                )}
                {(goal.state === 'queued' || goal.state === 'paused') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(event) => {
                      confirmationOrigin.current = event.currentTarget;
                      setPending({ goal, to: 'active' });
                    }}
                  >
                    激活目标
                  </button>
                )}
                {goal.state === 'active' && (
                  <button type="button" disabled={busy} onClick={() => transition(goal, 'paused')}>
                    暂停目标
                  </button>
                )}
                {(['draft', 'queued', 'active', 'paused'] as const).some(
                  (state) => state === goal.state,
                ) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(event) => {
                      confirmationOrigin.current = event.currentTarget;
                      setPending({ goal, to: 'cancelled' });
                    }}
                  >
                    取消目标
                  </button>
                )}
              </div>
              {pending?.goal.id === goal.id && (
                <section aria-label="确认目标操作" className="goal-confirmation">
                  <p tabIndex={-1} ref={confirmation}>
                    {pending.to === 'active' ? '激活' : '取消'}「{pending.goal.title}」？
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => transition(pending.goal, pending.to)}
                  >
                    {pending.to === 'active' ? '确认激活' : '确认取消目标'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPending(null);
                      confirmationOrigin.current?.focus();
                    }}
                  >
                    返回目标
                  </button>
                </section>
              )}
              <FundingPreview
                goals={goals}
                revision={revision}
                refresh={() => bump((r) => r + 1)}
                goal={goal}
                accounts={accounts}
                client={client}
              />
              <CarPurchasePanel
                client={client}
                goal={goal}
                onComplete={() => setRefresh((value) => value + 1)}
              />
            </article>
          </li>
        ))}
      </ul>
      {!loading && goals.length === 0 && <p>暂无目标。</p>}
      <FundingPlanDisclosure client={client} goals={goals} />
      <RetirementTransitionPanel client={client} />
    </section>
  );
}

function FundingPreview({
  goal,
  accounts,
  client,
  goals,
  revision,
  refresh,
}: {
  goal: GoalResponse;
  accounts: readonly AccountResponse[];
  client: Client;
  goals: GoalResponse[];
  revision: number;
  refresh: () => void;
}) {
  const [source, setSource] = useState('');
  const [action, setAction] = useState<AllocationInput['action']>('reserve');
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [confirmation, setConfirmation] = useState<AllocationConfirmation | null>(null);
  const [message, setMessage] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const account = accounts.find((a) => a.id === source);
  const currency = account?.currency;
  const prefix = 'funding-' + goal.id;
  const labels = { reserve: '预留', release: '释放', reassign: '重新分配' };
  const targets = goals.filter(
    (g) => g.id !== goal.id && g.state === 'active' && g.currency === goal.currency,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: Refresh all account views after an allocation.
  useEffect(() => {
    const controller = new AbortController();
    setSummary('');
    if (currency)
      void client
        .allocationTotals(source, goal.id, controller.signal)
        .then((t) => {
          const fmt = (v: string) => formatMinorUnits(BigInt(v), currency);
          if (!controller.signal.aborted)
            setSummary(
              '账户已预留 ' +
                fmt(t.reserved) +
                ' · 本目标 ' +
                fmt(t.goalReserved) +
                ' · 可预留 ' +
                fmt(t.available),
            );
        })
        .catch(() => {
          if (!controller.signal.aborted) setSummary('无法读取预留总额，请重新选择账户。');
        });
    return () => controller.abort();
  }, [source, currency, goal.id, client, revision]);
  function reset() {
    setMessage([]);
    setConfirmation(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !account) return;
    setBusy(true);
    reset();
    try {
      const result = await client.previewAllocation({
        sourceAccountId: source,
        goalId: goal.id,
        action,
        amountMinor: amountToMinorUnits(amount, goal.currency),
        confirmable: true,
        ...(action === 'reassign' ? { destinationGoalId: destination } : {}),
      });
      if (result.reason === 'ineligible')
        setMessage([
          account.kind !== 'asset' || account.liquidityClass !== 'liquid'
            ? '该账户的资金不可用于预留。'
            : currency !== goal.currency
              ? '账户与目标币种不同。'
              : '目标处于活跃状态后才可预留。',
        ]);
      else if (result.reason === 'insufficient')
        setMessage([
          action === 'reserve' ? '账户可预留余额不足。' : '本目标可释放金额不足。',
          '缺口 ' + formatMinorUnits(BigInt(result.shortfall), goal.currency),
        ]);
      else {
        setConfirmation(result.confirmation);
        setMessage([
          action === 'reserve' ? '当前余额足够预留。' : '可执行本次操作。',
          account.name +
            ' · ' +
            labels[action] +
            ' ' +
            formatMinorUnits(BigInt(amountToMinorUnits(amount, goal.currency)), goal.currency) +
            (action === 'reassign'
              ? ' → ' + targets.find((g) => g.id === destination)?.title
              : '') +
            '。仅调整预留，不转账。',
        ]);
      }
    } catch {
      setMessage(['无法计算预览。请检查账户和金额。']);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!confirmation || busy) return;
    setBusy(true);
    try {
      await client.confirmAllocation(confirmation);
      setMessage(['已' + labels[action] + '，未转账。']);
      setAmount('');
      setConfirmation(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConfirmation(null);
        setMessage(['预览已失效，请核对最新预留后重新检查。']);
      } else setMessage(['提交结果未知，请核对总额或重试相同确认。']);
    } finally {
      refresh();
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>资金预览</summary>
      <form onSubmit={submit} onChange={reset}>
        <fieldset disabled={busy} style={{ minWidth: 0 }}>
          <legend>管理资金预留</legend>
          <label htmlFor={prefix + '-source'}>预览账户</label>
          <select
            id={prefix + '-source'}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            required
          >
            <option value="">选择账户</option>
            {accounts
              .filter((a) => a.kind === 'asset' || a.kind === 'liability')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
          </select>
          <p aria-live="polite">{summary}</p>
          <label>
            预留操作
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as AllocationInput['action'])}
            >
              <option value="reserve">预留</option>
              <option value="release">释放</option>
              <option value="reassign">重新分配</option>
            </select>
          </label>
          {action === 'reassign' && (
            <label>
              转入目标
              <select required value={destination} onChange={(e) => setDestination(e.target.value)}>
                <option value="">选择其他活跃目标</option>
                {targets.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label htmlFor={prefix + '-amount'}>预览金额</label>
          <input
            id={prefix + '-amount'}
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <button type="submit">
            {action === 'reserve' ? '检查可预留金额' : '检查' + labels[action] + '金额'}
          </button>
          <div role="status">
            {message.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {confirmation && (
            <button type="button" onClick={() => void confirm()}>
              确认{labels[action]}
            </button>
          )}
        </fieldset>
      </form>
    </details>
  );
}
