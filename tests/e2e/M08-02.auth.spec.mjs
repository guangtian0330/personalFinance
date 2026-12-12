import { expect, test } from '@playwright/test';

test('account forms handle recovery without revealing input in feedback or navigation', async ({
  page,
}) => {
  const messages = [];
  page.on('console', (entry) => messages.push(entry.text()));
  await page.route('**/api/v1/auth/**', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(new URL(request.url()).search).toBe('');
    await route.fulfill({ status: request.url().endsWith('/reset-password') ? 400 : 204 });
  });
  await page.goto('/auth');
  await page.getByRole('button', { name: '找回密码', exact: true }).click();
  await page.getByLabel('邮箱').fill('fixture@example.invalid');
  await page.getByRole('button', { name: '确认找回密码' }).click();
  await expect(page.getByRole('status')).toContainText('查看重设码');
  const value = crypto.randomUUID();
  await page.getByLabel('重设码').fill(value);
  await page.getByLabel('新密码').fill(crypto.randomUUID());
  await page.getByRole('button', { name: '确认重设密码' }).click();
  await expect(page.getByRole('status')).toContainText('操作未完成');
  expect(messages.join('')).not.toContain(value);
  expect(page.url()).not.toContain(value);
});
