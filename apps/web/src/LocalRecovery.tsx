import {
  API_PREFIX,
  LocalRestorePreviewSchema,
  LocalSnapshotListSchema,
  type LocalSnapshot,
  type LocalRestorePreview,
} from '@finpath/contracts';
import { useRef, useState } from 'react';
const root = API_PREFIX + '/private/backups/local';
const labels = { startup: '启动前', write: '写入前', export: '手动导出', rollback: '恢复前' };
async function call(path: string, body?: object) {
  const response = await fetch(root + path, {
    cache: 'no-store',
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok) throw new Error('Snapshot operation failed');
  return response;
}
export function LocalRecovery() {
  const [list, setList] = useState<LocalSnapshot[]>([]);
  const [id, select] = useState('');
  const [preview, show] = useState<LocalRestorePreview | null>(null);
  const [notice, say] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    say('');
    show(null);
    try {
      await action();
    } catch {
      say('操作未确认。请刷新并核对当前数据和备份，再重新校验。');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function refresh() {
    select('');
    const snapshots = LocalSnapshotListSchema.parse(await (await call('')).json());
    setList(snapshots);
    if (!snapshots.length) say('暂无备份。可先下载完整备份。');
  }
  async function download() {
    const response = await call('/download', {});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download =
      response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ??
      'finpath.sqlite3';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    await refresh();
    say('已生成完整备份，请妥善保管下载文件。');
  }
  return (
    <section aria-label="单机完整备份">
      <h3>单机完整备份</h3>
      <p>SQLite 文件未加密，包含全部本机数据。仅可恢复本库备份目录中经校验的快照。</p>
      <button type="button" disabled={busy} onClick={() => void run(download)}>
        下载完整 SQLite 备份
      </button>
      <button type="button" disabled={busy} onClick={() => void run(refresh)}>
        查看可恢复备份
      </button>
      {list.length > 0 && (
        <>
          <label>
            选择快照
            <select
              style={{ maxWidth: '100%' }}
              value={id}
              disabled={busy}
              onChange={(e) => {
                select(e.target.value);
                show(null);
                say('');
              }}
            >
              <option value="">请选择</option>
              {list.map((item) => (
                <option key={item.id} value={item.id}>
                  {new Date(item.at).toLocaleString()} · {labels[item.kind]} · {item.bytes} B ·{' '}
                  {item.id.slice(-16, -8)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !id}
            onClick={() =>
              void run(async () =>
                show(
                  LocalRestorePreviewSchema.parse(await (await call('/preview', { id })).json()),
                ),
              )
            }
          >
            校验所选快照
          </button>
        </>
      )}
      {preview && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await call('/restore', { id, token: preview.token });
              window.location.reload();
            });
          }}
        >
          <p>
            校验通过。账户 {preview.counts.accounts}，交易 {preview.counts.transactions}，目标{' '}
            {preview.counts.goals}，预算版本 {preview.counts.budgets}。
          </p>
          <p>请关闭其他标签页。恢复将切换到所选快照并刷新页面。当前状态将另存为「恢复前」备份。</p>
          <label>
            <input type="checkbox" required />
            我确认恢复所选快照
          </label>
          <button type="submit" disabled={busy}>
            备份当前库并恢复
          </button>
          <button type="button" onClick={() => show(null)}>
            取消恢复
          </button>
        </form>
      )}
      <p role="status">{busy ? '正在处理，请勿关闭服务。' : notice}</p>
    </section>
  );
}
