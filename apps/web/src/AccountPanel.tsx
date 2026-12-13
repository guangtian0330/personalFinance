import { type AccountResponse, NewAccountSchema } from '@finpath/contracts';
import { useRef, useState } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { amountToMinorUnits } from './ledger-view.js';

export function AccountPanel({
  client,
  accounts,
  refresh,
}: {
  client: ReturnType<typeof createApiClient>;
  accounts: AccountResponse[];
  refresh: () => void;
}) {
  const [archived, setArchived] = useState<AccountResponse[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState('asset');
  const pending = useRef<{ body: string; key: string } | null>(null);
  async function load() {
    try {
      setArchived(await client.getArchivedAccounts());
    } catch {
      setMessage('归档列表加载失败，请重新展开。');
    }
  }
  async function save(change: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await change();
      setMessage('账户已保存。');
      refresh();
      await load();
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 409
          ? '账户状态冲突，请先结清余额或刷新。'
          : '保存失败，请检查名称、金额精度与权限后重试。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="account-admin"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>管理账户与期初余额</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          void save(async () => {
            const currency = String(data.get('currency')) as AccountResponse['currency'];
            const input = NewAccountSchema.parse({
              name: data.get('name'),
              kind,
              currency,
              liquidityClass: data.get('liquidity'),
              openingMinor: amountToMinorUnits(String(data.get('opening') || '0'), currency),
            });
            const body = JSON.stringify(input);
            if (pending.current?.body !== body)
              pending.current = { body, key: crypto.randomUUID() };
            await client.createAccount(input, pending.current.key);
            pending.current = null;
            form.reset();
            setKind('asset');
          });
        }}
      >
        <label>
          新账户名称
          <input name="name" required maxLength={80} />
        </label>
        <label>
          账户类型
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="asset">资产</option>
            <option value="liability">负债（含信用卡）</option>
            <option value="income">收入</option>
            <option value="expense">支出</option>
          </select>
        </label>
        <label>
          账户币种
          <select name="currency">
            {['CAD', 'CNY', 'JPY'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {kind === 'asset' && (
          <label>
            资金属性
            <select name="liquidity">
              <option value="liquid">可用</option>
              <option value="restricted">受限</option>
            </select>
          </label>
        )}
        {['asset', 'liability'].includes(kind) && (
          <label>
            {kind === 'asset' ? '期初余额' : '期初欠款'}（原币，非负）
            <input inputMode="decimal" name="opening" defaultValue="0" />
          </label>
        )}
        <small>类型、币种和期初金额保存后不可直接修改。归档资产或负债前请先结清。</small>
        <button disabled={busy} type="submit">
          创建账户
        </button>
      </form>
      <p role="status">{message}</p>
      {accounts
        .filter((a) => a.kind !== 'equity')
        .map((a) => (
          <form
            key={a.id + a.name}
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name'));
              void save(async () => {
                await client.editAccount(a.id, { name });
              });
            }}
          >
            <label>
              {a.name} · {a.currency}
              <input
                name="name"
                aria-label={`修改${a.name}名称`}
                required
                maxLength={80}
                defaultValue={a.name}
              />
            </label>
            <div>
              <button disabled={busy} type="submit">
                保存名称
              </button>{' '}
              <button
                disabled={busy}
                type="button"
                onClick={() =>
                  void save(async () => {
                    await client.editAccount(a.id, { archived: true });
                  })
                }
              >
                归档
              </button>
            </div>
          </form>
        ))}
      {archived.map((a) => (
        <button
          key={a.id}
          type="button"
          disabled={busy}
          onClick={() =>
            void save(async () => {
              await client.editAccount(a.id, { archived: false });
            })
          }
        >
          恢复账户 {a.name} · {a.currency}
        </button>
      ))}
    </details>
  );
}
