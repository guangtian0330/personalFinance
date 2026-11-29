import type { OnboardingPreferences, OnboardingProgress } from '@finpath/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type createApiClient } from './api-client.js';

const household = [
  ['individual', '个人'],
  ['shared', '共同管理'],
] as const;
const priorities = [
  ['track-spending', '记录日常收支'],
  ['plan-budget', '规划每月预算'],
  ['save-for-goal', '为目标储蓄'],
] as const;
const goals = [
  ['build-savings', '建立储蓄'],
  ['planned-purchase', '计划一笔购买'],
  ['reduce-debt', '减少债务'],
] as const;
const titles = [
  '你如何管理日常财务？',
  '你现在最想做什么？',
  '你近期有储蓄或支出目标吗？',
] as const;

export function OnboardingPanel({
  client,
  initialProfile,
  onProfileSaved,
}: {
  client: ReturnType<typeof createApiClient>;
  initialProfile: OnboardingPreferences | null;
  onProfileSaved: () => Promise<void>;
}) {
  const [open, setOpen] = useState(initialProfile?.onboarding.completed === false);
  const [profile, setProfile] = useState(initialProfile);
  const [progress, setProgress] = useState<OnboardingProgress | null>(
    initialProfile?.onboarding ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadCount, setLoadCount] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const updateLock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open || loadCount === 0) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void client
      .getOnboardingPreferences(controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setProfile(value);
        setProgress(value.onboarding);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('无法加载引导。请重试。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, open, loadCount]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Focus the new question after a saved step change.
  useEffect(() => {
    if (open && !loading) heading.current?.focus();
  }, [open, loading, progress?.step, progress?.completed]);

  async function save(value: OnboardingProgress) {
    if (!profile || updateLock.current) return;
    updateLock.current = true;
    setSaving(true);
    setError('');
    try {
      const updated = await client.saveOnboarding(value, profile.revision);
      await onProfileSaved();
      setProfile(updated);
      setProgress(updated.onboarding);
      if (updated.onboarding.completed) {
        setOpen(false);
        setNotice('引导已完成。你可以继续使用账本。');
      }
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 409
          ? '引导已在其他页面更新。请重新加载。'
          : '无法保存引导。你可以重试或继续使用账本。',
      );
    } finally {
      updateLock.current = false;
      setSaving(false);
    }
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress) void save(advance(progress));
  }

  function skipCurrent() {
    if (!progress) return;
    const { householdScope, needs, nearGoal, step } = progress;
    void save(
      advance({
        step,
        completed: false,
        needs: step === 2 ? [] : needs,
        ...(step !== 1 && householdScope ? { householdScope } : {}),
        ...(step !== 3 && nearGoal ? { nearGoal } : {}),
      }),
    );
  }

  return (
    <section className="onboarding-panel" aria-label="使用引导">
      {!open && (
        <>
          <button
            type="button"
            onClick={() => {
              setNotice('');
              setLoadCount((count) => count + 1);
              setOpen(true);
            }}
          >
            {profile?.onboarding.completed ? '编辑使用引导' : '开始使用引导'}
          </button>
          {notice && <p role="status">{notice}</p>}
        </>
      )}
      {open && (
        <>
          <div className="onboarding-header">
            <h2 tabIndex={-1} ref={heading}>
              使用引导
            </h2>
            <button type="button" disabled={saving} onClick={() => setOpen(false)}>
              返回账本
            </button>
          </div>
          {loading && <p role="status">正在载入引导…</p>}
          {error && <p role="alert">{error}</p>}
          {error && (
            <button type="button" onClick={() => setLoadCount(loadCount + 1)}>
              重新加载进度
            </button>
          )}
          {!loading &&
            progress &&
            profile &&
            (progress.completed ? (
              <button
                type="button"
                onClick={() => setProgress({ ...progress, completed: false, step: 1 })}
              >
                修改已保存答案
              </button>
            ) : (
              <form onSubmit={next}>
                <p>第 {progress.step} 步，共 3 步</p>
                <fieldset disabled={saving}>
                  <legend>{titles[progress.step - 1]}</legend>
                  {progress.step === 1 &&
                    household.map(([value, label]) => (
                      <label key={value}>
                        <input
                          type="radio"
                          name="household"
                          checked={progress.householdScope === value}
                          onChange={() => setProgress({ ...progress, householdScope: value })}
                        />{' '}
                        {label}
                      </label>
                    ))}
                  {progress.step === 2 &&
                    priorities.map(([value, label]) => (
                      <label key={value}>
                        <input
                          type="checkbox"
                          checked={progress.needs.includes(value)}
                          onChange={(event) =>
                            setProgress({
                              ...progress,
                              needs: event.target.checked
                                ? [...progress.needs, value]
                                : progress.needs.filter((item) => item !== value),
                            })
                          }
                        />{' '}
                        {label}
                      </label>
                    ))}
                  {progress.step === 3 &&
                    goals.map(([value, label]) => (
                      <label key={value}>
                        <input
                          type="radio"
                          name="near-goal"
                          checked={progress.nearGoal === value}
                          onChange={() => setProgress({ ...progress, nearGoal: value })}
                        />{' '}
                        {label}
                      </label>
                    ))}
                </fieldset>
                <div className="onboarding-actions">
                  {progress.step > 1 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        setProgress({ ...progress, step: progress.step === 3 ? 2 : 1 })
                      }
                    >
                      上一步
                    </button>
                  )}
                  <button type="submit" disabled={saving}>
                    {progress.step === 3 ? '完成引导' : '下一步'}
                  </button>
                  <button type="button" disabled={saving} onClick={skipCurrent}>
                    跳过本题
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void save({ ...profile.onboarding, step: 3, completed: true })}
                  >
                    跳过引导
                  </button>
                </div>
              </form>
            ))}
        </>
      )}
    </section>
  );
}

function advance(progress: OnboardingProgress): OnboardingProgress {
  return {
    ...progress,
    step: progress.step === 1 ? 2 : 3,
    completed: progress.step === 3,
  };
}
