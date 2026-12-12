import { type FormEvent, useState } from 'react';
import { API_PREFIX, SessionRequests } from '@finpath/contracts';

const labels = {
  'sign-in/email': '登录',
  'sign-up/email': '注册',
  'request-password-reset': '找回密码',
  'reset-password': '重设密码',
  'sign-out': '退出登录',
};
type Action = keyof typeof labels;

export function SessionPanel() {
  const [action, setAction] = useState<Action>('sign-in/email');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`${API_PREFIX}/auth/${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(SessionRequests[action].parse(body)),
      });
      if (response.status !== 204) throw new Error();
      form.reset();
      if (action === 'sign-in/email' || action === 'sign-out') {
        window.location.replace(action === 'sign-out' ? '/auth' : '/');
        return;
      }
      setMessage(
        action === 'request-password-reset'
          ? '如果邮箱已注册，请查看重设码。'
          : action === 'sign-up/email'
            ? '注册请求已处理，请尝试登录。'
            : '密码已更新，请重新登录。',
      );
      setAction(action === 'request-password-reset' ? 'reset-password' : 'sign-in/email');
    } catch {
      setMessage('操作未完成，请检查输入或稍后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <h1>账户与登录</h1>
      <nav aria-label="账户操作">
        {(Object.keys(labels) as Action[]).map((item) => (
          <button
            type="button"
            key={item}
            disabled={busy}
            aria-pressed={item === action}
            onClick={() => {
              setAction(item);
              setMessage('');
            }}
          >
            {labels[item]}
          </button>
        ))}
      </nav>
      <form key={action} onSubmit={submit}>
        {action === 'sign-up/email' && (
          <label>
            显示名称
            <input name="name" required autoComplete="name" />
          </label>
        )}
        {action !== 'sign-out' && action !== 'reset-password' && (
          <label>
            邮箱
            <input name="email" type="email" required autoComplete="email" />
          </label>
        )}
        {action === 'reset-password' && (
          <label>
            重设码
            <input name="token" type="password" required autoComplete="one-time-code" />
          </label>
        )}
        {action !== 'sign-out' && action !== 'request-password-reset' && (
          <label>
            {action === 'reset-password' ? '新密码' : '密码'}
            <input
              type="password"
              required
              minLength={8}
              name={action === 'reset-password' ? 'newPassword' : 'password'}
              autoComplete={action === 'sign-in/email' ? 'current-password' : 'new-password'}
            />
          </label>
        )}
        <button type="submit" disabled={busy}>
          确认{labels[action]}
        </button>
      </form>
      <p role="status">{message}</p>
    </main>
  );
}
