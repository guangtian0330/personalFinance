import type {
  AcceptedFundingPlanResponse,
  FundingPlanPreview,
  FundingPlanPreviewRequest,
  GoalResponse,
} from '@finpath/contracts';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits } from './ledger-view.js';

type Client = ReturnType<typeof createApiClient>;
type Scenario = { label: string; request: FundingPlanPreviewRequest; proposal: FundingPlanPreview };

export function FundingPlanDisclosure({
  client,
  goals,
}: {
  client: Client;
  goals: readonly GoalResponse[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>资金计划比较与历史</summary>
      {open && <FundingPlanPanel client={client} goals={goals} />}
    </details>
  );
}

function FundingPlanPanel({ client, goals }: { client: Client; goals: readonly GoalResponse[] }) {
  const candidates = goals.filter(({ state }) => ['active', 'queued', 'paused'].includes(state));
  const [history, setHistory] = useState<AcceptedFundingPlanResponse[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [pending, setPending] = useState<Scenario | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [currency, setCurrency] = useState<GoalResponse['currency']>('CAD');
  const picked = candidates.filter((goal) => goal.currency === currency);
  const prompt = useRef<HTMLParagraphElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const locked = useRef(false);
  const hasAccepted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void client
      .getFundingPlanHistory(controller.signal)
      .then((records) => {
        if (!controller.signal.aborted) {
          setHistory((current) => {
            const merged = new Map(records.map((record) => [record.id, record]));
            for (const record of current) merged.set(record.id, record);
            return [...merged.values()].sort((left, right) => right.revision - left.revision);
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && !hasAccepted.current) setHistoryError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [client]);

  useEffect(() => {
    if (pending) prompt.current?.focus();
  }, [pending]);

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setScenarios([]);
    setPending(null);
    setMessage('');
    const data = new FormData(event.currentTarget);
    const value = (field: string) => String(data.get(field) ?? '');
    const amount = (field: string) => amountToMinorUnits(value(field), currency);
    try {
      const goalIds = data.getAll('funding-goal').map(String);
      if (goalIds.length === 0) throw new RangeError('No goals selected');
      const forecastHorizon = Number(value('horizon'));
      const asOf = value('date');
      const date = new Date(`${asOf.slice(0, 7)}-01T00:00:00.000Z`);
      const months = Array.from({ length: forecastHorizon }, (_, index) => {
        const projected = new Date(date);
        projected.setUTCMonth(projected.getUTCMonth() + index);
        return projected.toISOString().slice(0, 7);
      });
      const remainder = value('remainder');
      const goalPolicies = Object.fromEntries(
        goalIds.map((id) => [
          id,
          {
            importance: Number(value(`importance-${id}`)),
            delayCost: Number(value(`delay-${id}`)),
            ...(value(`protected-${id}`) ? { protectedMinor: amount(`protected-${id}`) } : {}),
          },
        ]),
      );
      const essentials = amount('essentials');
      const mandatoryDebt = amount('debt');
      const compareAmounts = [
        ['基准方案', amount('baseline')],
        ['替代方案', amount('alternative')],
      ] as const;
      const results = await Promise.all(
        compareAmounts.map(async ([label, netReceipts]) => {
          const request: FundingPlanPreviewRequest = {
            goalIds,
            forecastHorizon,
            includeConfirmation: true,
            overrides: {
              goalPolicies,
              ...(goalIds.includes(remainder) ? { remainderGoalId: remainder } : {}),
              cashFlow: {
                currency,
                asOf,
                essentialMonthlyOutflow: essentials,
                reserveMonths: Number(value('reserve')),
                warningBuffer: amount('warning-buffer'),
                floorViolationCritical: data.has('floor-critical'),
                months: months.map((label) => ({
                  month: label,
                  netReceipts,
                  essentials,
                  mandatoryDebt,
                })),
                committedOutlays: [],
              },
            },
          };
          return { label, request, proposal: await client.previewFundingPlan(request) };
        }),
      );
      setScenarios(results);
    } catch {
      setMessage('无法预览。请选择目标并检查日期、金额及评分。');
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  async function accept() {
    if (!pending?.proposal.confirmation || locked.current) return;
    const { planId, expectedVersion } = pending.proposal.confirmation;
    locked.current = true;
    setBusy(true);
    try {
      const accepted = await client.confirmFundingPlan(
        planId,
        expectedVersion,
        pending.proposal.inputsHash,
        pending.request,
      );
      hasAccepted.current = true;
      setHistory((records) => [accepted, ...records.filter(({ id }) => id !== accepted.id)]);
      setHistoryError(false);
      setPending(null);
      setScenarios([]);
      setMessage(`已保存资金计划版本 ${accepted.revision}。`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setPending(null);
        setScenarios([]);
        setMessage('目标、余额或已接受计划发生变化。请重新预览。');
      } else {
        setMessage('无法确认资金计划。请重试。');
      }
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  const titles = new Map(goals.map(({ id, title }) => [id, title]));
  return (
    <div className="funding-plans">
      <form onSubmit={compare}>
        <label>
          计划币种{' '}
          <select
            value={currency}
            onChange={(event) => {
              setCurrency(event.target.value as GoalResponse['currency']);
              setScenarios([]);
              setPending(null);
            }}
          >
            <option>CAD</option>
            <option>CNY</option>
            <option>JPY</option>
          </select>
        </label>
        <label>
          工作区计划日期 <input type="date" name="date" required />
        </label>
        <label>
          预测月数{' '}
          <input name="horizon" type="number" min="1" max="120" defaultValue="1" required />
        </label>
        <label>
          基准月净收入 <input name="baseline" inputMode="decimal" required />
        </label>
        <label>
          替代月净收入 <input name="alternative" inputMode="decimal" required />
        </label>
        <label>
          每月必要支出 <input name="essentials" inputMode="decimal" required />
        </label>
        <label>
          每月强制债务 <input name="debt" inputMode="decimal" required />
        </label>
        <label>
          储备月数 <input name="reserve" type="number" min="0" max="120" required />
        </label>
        <label>
          储备预警缓冲 <input name="warning-buffer" inputMode="decimal" defaultValue="0" required />
        </label>
        <label>
          <input name="floor-critical" type="checkbox" defaultChecked /> 储备不足视为严重风险
        </label>
        <fieldset>
          <legend>纳入比较的目标</legend>
          {picked.length === 0 && <p>该币种暂无可规划的目标。</p>}
          {picked.map((goal) => (
            <div key={goal.id}>
              <label>
                <input name="funding-goal" type="checkbox" value={goal.id} /> {goal.title}
              </label>
              <label>
                {goal.title}重要度（1–5）{' '}
                <input
                  name={`importance-${goal.id}`}
                  type="number"
                  min="1"
                  max="5"
                  defaultValue="3"
                  required
                />
              </label>
              <label>
                {goal.title}延迟成本（1–5）{' '}
                <input
                  name={`delay-${goal.id}`}
                  type="number"
                  min="1"
                  max="5"
                  defaultValue="3"
                  required
                />
              </label>
              <label>
                {goal.title}受保护月供（可选）{' '}
                <input name={`protected-${goal.id}`} inputMode="decimal" />
              </label>
            </div>
          ))}
        </fieldset>
        <label>
          剩余额度目标{' '}
          <select name="remainder">
            <option value="">保留为未分配</option>
            {picked.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy || picked.length === 0}>
          比较资金计划
        </button>
      </form>

      <p role="status">{message}</p>
      <div className="funding-plan-comparison">
        {scenarios.map((scenario) => (
          <article key={scenario.label}>
            <h3>{scenario.label}</h3>
            <ProposalSummary proposal={scenario.proposal} titles={titles} />
            {scenario.proposal.confirmation && (
              <button
                type="button"
                disabled={busy}
                onClick={(event) => {
                  origin.current = event.currentTarget;
                  setPending(scenario);
                }}
              >
                选择{scenario.label}
              </button>
            )}
          </article>
        ))}
      </div>
      {pending && (
        <section aria-label="确认资金计划">
          <p ref={prompt} tabIndex={-1}>
            保存{pending.label}为新的资金计划版本？此操作只记录计划。
          </p>
          <button type="button" disabled={busy} onClick={accept}>
            确认保存资金计划
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPending(null);
              origin.current?.focus();
            }}
          >
            取消计划确认
          </button>
        </section>
      )}
      <h3>已接受计划历史</h3>
      {historyError && <p role="alert">无法加载资金计划历史。</p>}
      {historyLoading && <p>正在加载资金计划历史。</p>}
      {!historyLoading && !historyError && history.length === 0 && <p>尚无已接受的资金计划。</p>}
      {history.map((record) => (
        <details key={record.id}>
          <summary>
            资金计划版本 {record.revision} · {record.acceptedAt.slice(0, 10)}
          </summary>
          <p>
            {record.proposal.algorithmId} {record.proposal.version} · 确认人 {record.acceptedBy}
          </p>
          <ProposalSummary proposal={record.proposal} titles={titles} />
        </details>
      ))}
    </div>
  );
}

const explanations: Record<string, string> = {
  FUNDING_SHORTFALL: '资金不足',
  DEADLINE_SHORTFALL: '截止日缺口',
  GOAL_LIMIT: '活跃目标名额不足',
  PAUSE_CANDIDATE: '可考虑暂停',
  PROTECTED_CONTRIBUTION: '受保护贡献保持不变',
  PROTECTED_CONTRIBUTION_CONFLICT: '预算无法维持受保护的贡献',
  PROTECTED_GOAL_LIMIT: '活跃目标名额无法容纳受保护目标',
  GOAL_DEADLINE_UNKNOWN: '缺少目标截止日',
};

function ProposalSummary({
  proposal,
  titles,
}: {
  proposal: Pick<FundingPlanPreview, 'assumptions' | 'status' | 'warnings' | 'lines'>;
  titles: ReadonlyMap<string, string>;
}) {
  const currency = proposal.assumptions?.cashFlow?.currency;
  return (
    <>
      {proposal.status === 'insufficientData' && <p>数据不足，无法计算分配额。</p>}
      {proposal.status === 'infeasible' && <p>当前条件下没有可行计划。</p>}
      {proposal.warnings.map((warning) => (
        <p key={warning}>{explanations[warning] ?? warning}</p>
      ))}
      {currency && (
        <ul>
          {proposal.lines.map((line) => (
            <li key={`${line.goalId}-${line.month}`}>
              {titles.get(line.goalId) ?? line.goalId} · {line.month} ·{' '}
              {formatMinorUnits(BigInt(line.proposedMinor), currency)}
              {line.shortfallMinor !== '0' &&
                ` · 缺口 ${formatMinorUnits(BigInt(line.shortfallMinor), currency)}`}
              {line.proposedMinor === '0' && ' · 本期未分配'}
              {line.etaMonths !== null && ` · 预计 ${line.etaMonths} 个月`}
              {line.reasonCodes.map((code) => ` · ${explanations[code] ?? code}`)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
