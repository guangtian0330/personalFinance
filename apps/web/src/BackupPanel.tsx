import { LocalRecovery } from './LocalRecovery.js';
import type { BackupValidation } from '@finpath/contracts';
import { useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';

export function BackupPanel({ client }: { client: ReturnType<typeof createApiClient> }) {
  const [result, setResult] = useState<BackupValidation | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const lock = useRef(false);

  async function run(action: () => Promise<void>, failure: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setResult(null);
    setNotice('');
    try {
      await action();
    } catch {
      setNotice(failure);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function validate() {
    const selected = file.current?.files?.[0];
    if (!selected) return;
    return run(async () => {
      if (selected.size > 2 * 1024 * 1024) throw new RangeError();
      const report = await client.validateBackup(await selected.text());
      setResult(report);
      setNotice(
        report.cleanTarget
          ? '校验通过。目标工作区为空，未写入数据。'
          : '校验通过。目标工作区已有数据，未写入数据。',
      );
    }, '校验失败。请检查文件大小、备份版本、工作区和数据完整性。');
  }

  function download(format: 'backup' | 'csv', filename: string) {
    return run(async () => {
      const url = URL.createObjectURL(await client.downloadBackup(format));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, '无法下载数据。请检查工作区权限后重试。');
  }

  return (
    <details className="budget-disclosure">
      <summary>数据导出与备份</summary>
      <section aria-label="数据导出与备份">
        {document.documentElement.dataset.finpathLocal === 'true' && <LocalRecovery />}
        <p>备份包含工作区财务记录。请将下载文件存放在受保护的位置。</p>
        <ul>
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => void download('backup', 'finpath-backup-v1.json')}
            >
              下载 JSON 备份
            </button>
          </li>
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => void download('csv', 'finpath-journal-v1.csv')}
            >
              下载账本 CSV
            </button>
          </li>
        </ul>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void validate();
          }}
        >
          <label>
            本地 JSON 备份
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              required
              disabled={busy}
              onChange={() => {
                setResult(null);
                setNotice('');
              }}
            />
          </label>
          <button type="submit" disabled={busy}>
            校验备份
          </button>
        </form>
        <p role="status">{notice}</p>
        {result && (
          <p>
            账户 {result.counts.accounts}，交易 {result.counts.journals}，分录{' '}
            {result.counts.postings}，预算 {result.counts.budgets}，目标 {result.counts.goals}
            ，预留事件 {result.counts.allocations}。
          </p>
        )}
      </section>
    </details>
  );
}
