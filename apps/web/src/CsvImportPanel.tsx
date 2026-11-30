import type { AccountResponse, CsvImportPreview, CsvImportRequest } from '@finpath/contracts';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { createApiClient } from './api-client.js';

const statuses = { ready: '可导入', duplicate: '重复，将跳过', invalid: '无效' };
const columnLabels = [
  ['date', '日期'],
  ['description', '说明'],
  ['amount', '金额'],
  ['currency', '币种'],
  ['category', '分类'],
  ['reference', '参考编号（可选）'],
] as const;
const errors: Record<CsvImportPreview['rows'][number]['errors'][number], string> = {
  COLUMN_COUNT: '列数不一致',
  DATE: '日期无效',
  AMOUNT: '金额无效',
  CURRENCY: '币种不匹配',
  ACCOUNT: '账户不匹配',
  CATEGORY: '分类不匹配',
  DESCRIPTION: '说明无效',
  DUPLICATE_CONFLICT: '已有记录冲突',
};

export function CsvImportPanel({
  client,
  accounts,
  onImported,
}: {
  client: ReturnType<typeof createApiClient>;
  accounts: readonly AccountResponse[];
  onImported: () => void;
}) {
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<{
    request: CsvImportRequest;
    report: CsvImportPreview;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const stage = useRef<HTMLParagraphElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (preview) stage.current?.focus();
  }, [preview]);

  async function run(action: () => Promise<void>, message: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch {
      setNotice(message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const column = (key: string) => Number(data.get(key)) - 1;
    const request: CsvImportRequest = {
      csv,
      cashAccountId: String(data.get('cash')),
      incomeAccountId: String(data.get('income')),
      expenseAccountId: String(data.get('expense')),
      mapping: {
        date: column('date'),
        description: column('description'),
        amount: column('amount'),
        currency: column('currency'),
        category: column('category'),
        ...(data.get('reference') ? { reference: column('reference') } : {}),
      },
    };
    void run(async () => {
      setPreview(null);
      setPreview({ request, report: await client.previewCsv(request) });
    }, '无法预览。请检查 CSV 格式、大小和列号。');
  }

  return (
    <details className="budget-disclosure">
      <summary>CSV 导入</summary>
      <section aria-label="CSV 导入">
        <form onSubmit={inspect} onChange={() => setPreview(null)}>
          <p>
            首行为表头，每批最多 16 条。使用 ISO
            日期和原币金额，收入为正，支出为负。分类填工作区分类编号或标识。
          </p>
          <fieldset disabled={busy}>
            <legend>导入设置</legend>
            <label>
              选择本地 CSV 文件{' '}
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void run(async () => {
                    if (file.size > 65536) throw new RangeError();
                    setCsv(await file.text());
                  }, '无法读取该 CSV 文件。');
                }}
              />
            </label>
            <label>
              CSV 内容{' '}
              <textarea
                rows={6}
                maxLength={16384}
                required
                value={csv}
                onChange={(event) => setCsv(event.target.value)}
              />
            </label>
            <fieldset>
              <legend>列号（从 1 开始）</legend>
              {columnLabels.map(([name, label], index) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    type="number"
                    min="1"
                    max="24"
                    required={name !== 'reference'}
                    defaultValue={name === 'reference' ? '' : String(index + 1)}
                  />
                </label>
              ))}
            </fieldset>
            {(
              [
                ['cash', '资产账户', 'asset'],
                ['income', '正金额对方科目', 'income'],
                ['expense', '负金额对方科目', 'expense'],
              ] as const
            ).map(([name, title, kind]) => (
              <label key={name}>
                {title}
                <select name={name} required>
                  <option value="">选择账户</option>
                  {accounts
                    .filter((item) => item.kind === kind)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.currency}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </fieldset>
          <button ref={launch} type="submit" disabled={busy}>
            预览 CSV 导入
          </button>
        </form>
        {preview && (
          <section aria-label="CSV 导入预览">
            <p ref={stage} tabIndex={-1}>
              {preview.report.ready
                ? `将写入 ${preview.report.proposedPostings} 条分录。`
                : '存在无效行，本批无法导入。'}
            </p>
            <ul>
              {preview.report.rows.map((row) => (
                <li key={row.row}>
                  第 {row.row} 行 · {statuses[row.status]}
                  {row.errors.map((code) => ` · ${errors[code]}`)}
                  {row.status === 'duplicate' && row.candidateId && (
                    <details>
                      <summary>重复候选标识</summary>
                      <span style={{ overflowWrap: 'anywhere' }}>{row.candidateId}</span>
                    </details>
                  )}
                  {row.spreadsheetSensitive && ' · 导出时需保护此文本'}
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={busy || !preview.report.ready || preview.report.proposedPostings === 0}
              onClick={() =>
                void run(async () => {
                  const result = await client.commitCsv(
                    preview.request,
                    preview.report.previewHash,
                  );
                  setPreview(null);
                  setNotice(
                    `已导入 ${result.committed} 条，跳过 ${result.duplicates} 条重复记录。`,
                  );
                  if (result.committed) onImported();
                }, '导入未完成。请重新预览并检查重复记录或余额。')
              }
            >
              确认导入
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPreview(null);
                launch.current?.focus();
              }}
            >
              取消导入
            </button>
          </section>
        )}
        <p role="status">{notice}</p>
      </section>
    </details>
  );
}
