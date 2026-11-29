import type { AccountResponse, DashboardPreferences } from '@finpath/contracts';
import { useRef, useState } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { formatMinorUnits } from './ledger-view.js';

const labels: Readonly<Record<string, string>> = {
  transactions: '收支账本',
  budgets: '预算',
  goals: '目标',
  reports: '报告',
};
const descriptions: Readonly<Record<string, string>> = {
  transactions: '记录和管理收入、支出与转账。',
  budgets: '设置分类计划，查看实际支出和差异。',
  goals: '为储蓄目标规划金额和期限。',
  reports: '查看财务历史与余额变化。',
};

interface DashboardProps {
  profile: DashboardPreferences | null | undefined;
  client: ReturnType<typeof createApiClient>;
  onPreferences: (profile: DashboardPreferences) => void;
  accounts: readonly AccountResponse[];
  balances: ReadonlyMap<string, bigint>;
  ledgerReady: boolean;
  showTransactions: boolean;
  showBudgets: boolean;
  onOpenBudgets: () => void;
  onOpenGoals: () => void;
}

export function Dashboard({
  profile,
  client,
  onPreferences,
  accounts,
  balances,
  ledgerReady,
  showTransactions,
  showBudgets,
  onOpenBudgets,
  onOpenGoals,
}: DashboardProps) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const catalog = useRef<HTMLDetailsElement>(null);
  const totals = new Map<AccountResponse['currency'], bigint>();
  if (showTransactions && ledgerReady) {
    for (const account of accounts) {
      if (account.kind !== 'asset' && account.kind !== 'liability') continue;
      const amount = balances.get(account.id) ?? 0n;
      totals.set(
        account.currency,
        (totals.get(account.currency) ?? 0n) + (account.kind === 'asset' ? amount : -amount),
      );
    }
  }
  const goalPriority =
    profile?.onboarding.completed &&
    profile.onboarding.needs.includes('save-for-goal') &&
    profile.recommendations.some((item) => item.featureId === 'goals');
  const recommended = new Map(
    profile?.recommendations.map((item) => [item.featureId, item.reason]),
  );

  function openCatalog() {
    if (!catalog.current) return;
    catalog.current.open = true;
    catalog.current.querySelector('summary')?.focus();
    catalog.current.scrollIntoView({ block: 'nearest' });
  }

  async function changePreference(id: string, change: boolean | 'decline') {
    if (!profile || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      if (change === 'decline') {
        const updated = await client.declineRecommendation(profile, id);
        onPreferences(updated);
        setMessage('已拒绝这项建议。');
      } else {
        const selected = new Set(profile.featureIds);
        if (change) selected.add(id);
        else selected.delete(id);
        const updated = await client.saveFeaturePreferences([...selected], profile.revision);
        onPreferences(updated);
        setMessage('功能偏好已保存。');
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        const latest = await client.getDashboardPreferences().catch(() => null);
        if (latest) onPreferences(latest);
        setError('偏好已更新。请核对后重试。');
      } else {
        setError('无法保存功能偏好。请检查所需模块后重试。');
      }
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <main id="dashboard" className="dashboard-panel" aria-labelledby="dashboard-title">
      <nav aria-label="主要导航" className="dashboard-nav">
        <a href="#dashboard-title">首页</a>
        {showTransactions && <a href="#transactions">收支</a>}
        {showBudgets && (
          <button type="button" aria-controls="budgets" onClick={onOpenBudgets}>
            预算
          </button>
        )}
        <button type="button" aria-controls="feature-catalog" onClick={openCatalog}>
          更多
        </button>
      </nav>
      <h2 id="dashboard-title" tabIndex={-1}>
        财务概览
      </h2>
      <div className="dashboard-cards">
        {showTransactions && (
          <article>
            <h3>账户概览</h3>
            {totals.size ? (
              <dl>
                {[...totals].map(([currency, amount]) => (
                  <div key={currency}>
                    <dt>{currency} 净余额</dt>
                    <dd>{formatMinorUnits(amount, currency)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>{ledgerReady ? '暂无账户余额。' : '账户数据准备好后会显示余额。'}</p>
            )}
          </article>
        )}
        {showBudgets && (
          <article>
            <h3>预算概览</h3>
            <button type="button" aria-controls="budgets" onClick={onOpenBudgets}>
              查看预算概览
            </button>
          </article>
        )}
        {goalPriority && (
          <article>
            <h3>储蓄目标</h3>
            <p>目标模块即将推出。</p>
            <button type="button" aria-controls="feature-catalog" onClick={openCatalog}>
              了解目标模块
            </button>
          </article>
        )}
        {!showTransactions && !showBudgets && !goalPriority && (
          <p>你可以在「更多」选择想在首页查看的模块。</p>
        )}
      </div>

      <details id="feature-catalog" ref={catalog}>
        <summary>功能目录</summary>
        {profile ? (
          <>
            {message && <p role="status">{message}</p>}
            {error && <p role="alert">{error}</p>}
            <ul className="feature-catalog">
              {profile.features.map((feature) => {
                const id = feature.featureId;
                const label = labels[id] ?? id;
                const selected = profile.featureIds.includes(id);
                const reason = recommended.get(id);
                const disabledReason = feature.missingDependencies
                  .map((dependency) => labels[dependency] ?? dependency)
                  .join('、');
                return (
                  <li key={id}>
                    <div>
                      <h3>{label}</h3>
                      <p>{descriptions[id]}</p>
                      {feature.status === 'comingSoon' ? (
                        <p>即将推出</p>
                      ) : feature.status === 'enabled' ? (
                        <p>已启用</p>
                      ) : (
                        <p>可发现{disabledReason ? ` · 需启用${disabledReason}` : ''}</p>
                      )}
                      {reason && feature.status !== 'enabled' && <p>推荐 · {reason}</p>}
                      {id === 'goals' && (
                        <button type="button" aria-controls="goal-management" onClick={onOpenGoals}>
                          打开目标管理预览
                        </button>
                      )}
                    </div>
                    {reason && feature.status !== 'enabled' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void changePreference(id, 'decline')}
                      >
                        拒绝{label}建议
                      </button>
                    )}
                    {feature.status !== 'comingSoon' && (
                      <button
                        type="button"
                        disabled={saving || (!selected && Boolean(disabledReason))}
                        onClick={() => void changePreference(id, !selected)}
                      >
                        {selected ? '停用' : '启用'}
                        {label}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p>登录并连接服务后可以管理功能。若已连接，请重新检查。</p>
        )}
      </details>
    </main>
  );
}
