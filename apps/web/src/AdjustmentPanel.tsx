import type { AccountResponse, Adjustment, TransactionResponse } from '@finpath/contracts';
import { useRef, useState } from 'react';
import { ApiError, type createApiClient } from './api-client.js';
import { amountToMinorUnits, formatMinorUnits } from './ledger-view.js';

export function AdjustmentPanel({
  accounts,
  transactions,
  client,
  refresh,
}: {
  accounts: AccountResponse[];
  transactions: TransactionResponse[];
  client: ReturnType<typeof createApiClient>;
  refresh: () => void;
}) {
  const [action, setAction] = useState('refund');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ body: string; key: string; input: Adjustment } | null>(null);
  const card = action === 'card-settlement';
  const reverse = action === 'reverse';
  const reversed = new Set(
    transactions.filter((t) => t.kind === 'reversal').map((t) => t.reversalOfId),
  );
  const eligible = transactions.filter(
    (t) =>
      t.status === 'posted' &&
      !reversed.has(t.id) &&
      (reverse ? t.kind !== 'reversal' : t.kind === 'expense'),
  );
  const cards = accounts.filter((a) => a.kind === 'liability');
  const chosen = card ? (cards.find((a) => a.id === selected) ?? cards[0]) : undefined;
  const origin = card ? undefined : (eligible.find((t) => t.id === selected) ?? eligible[0]);
  const currency = chosen?.currency ?? origin?.postings[0]?.amount.currency;
  const options = accounts.filter(
    (a) => a.currency === currency && (a.kind === 'asset' || (!card && a.kind === 'liability')),
  );
  async function submit(form: HTMLFormElement) {
    if (!currency || busy) return;
    const values = new FormData(form);
    setMessage('');
    setBusy(true);
    try {
      const date = String(values.get('date'));
      const occurredAt = date ? new Date(date).toISOString() : new Date().toISOString();
      const description = String(values.get('description')).trim();
      let input: Adjustment;
      if (reverse && origin)
        input = {
          action: 'reverse',
          id: origin.id,
          data: { expectedVersion: 1, reason: description, occurredAt },
        };
      else {
        const amount = {
          currency,
          amountMinor: amountToMinorUnits(String(values.get('amount')), currency),
        };
        const account = String(values.get('account'));
        if (chosen)
          input = {
            action: 'card-settlement',
            data: {
              cardAccountId: chosen.id,
              cashAccountId: account,
              amount,
              occurredAt,
              description,
            },
          };
        else if (origin)
          input = {
            action: 'refund',
            id: origin.id,
            data: { refundAccountId: account, amount, occurredAt, description },
          };
        else return;
      }
      const body = JSON.stringify({ ...input, data: { ...input.data, occurredAt: date } });
      if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID(), input };
      await client.adjust(retry.current.input, retry.current.key);
      retry.current = null;
      form.reset();
      setSelected('');
      refresh();
      setMessage('已记入账本，未发起银行转账。');
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.error.code === 'RESERVATION_SHORTFALL'
          ? '余额已预留，请先释放足够资金。'
          : error instanceof ApiError && error.status === 409
            ? '账本已变化，请刷新后重试。'
            : '未能记账，请核对日期、金额、可退额度、欠款或原交易状态。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="adjustment-panel">
      <summary>退款、冲正与信用卡还款</summary>
      <label>
        账务操作
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setSelected('');
            setMessage('');
          }}
        >
          <option value="refund">支出退款</option>
          <option value="reverse">冲正交易</option>
          <option value="card-settlement">信用卡还款</option>
        </select>
      </label>
      {currency ? (
        <form
          key={action + (origin?.id ?? chosen?.id)}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <label>
            {card ? '信用卡账户' : '原交易'}
            <select value={chosen?.id ?? origin?.id} onChange={(e) => setSelected(e.target.value)}>
              {card
                ? cards.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {a.currency}
                    </option>
                  ))
                : eligible.map((t) => (
                    <option key={t.id} value={t.id}>
                      {new Date(t.occurredAt).toLocaleDateString()} · {t.description} ·{' '}
                      {t.postings[0] &&
                        formatMinorUnits(
                          BigInt(t.postings[0].amount.amountMinor),
                          t.postings[0].amount.currency,
                        )}{' '}
                      · {t.id.slice(-6)}
                    </option>
                  ))}
            </select>
          </label>
          {!reverse && (
            <>
              <label>
                {card ? '还款来源' : '退回账户'}
                <select required name="account">
                  {options.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {card ? '还款金额' : '退款金额'} · {currency}
                <input name="amount" required inputMode="decimal" />
              </label>
            </>
          )}
          <label>
            发生时间（留空为现在）
            <input name="date" type="datetime-local" step="1" />
          </label>
          <label>
            操作说明
            <input name="description" maxLength={200} required />
          </label>
          {reverse && (
            <label>
              <input type="checkbox" required />
              我确认新增反向分录，保留原交易
            </label>
          )}
          <button type="submit" disabled={busy || (!reverse && !options.length)}>
            {reverse ? '确认冲正' : card ? '记录还款' : '记录退款'}
          </button>
        </form>
      ) : (
        <p>{card ? '请先创建负债账户。' : '暂无符合条件的原交易。'}</p>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
