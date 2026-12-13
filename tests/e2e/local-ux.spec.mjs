import { expect } from '@playwright/test';
import { test } from './local-fixture.mjs';
test('first expense can be classified with budgets closed, visible eyebrow labels have AA contrast', async ({
  localPage: page,
}) => {
  const category = page.getByLabel('预算归类（选填）');
  await expect(category).toBeVisible();
  await expect(page.locator('#budgets')).not.toHaveAttribute('open', '');
  await expect(page.getByText('未归类的支出不计入分类预算。')).toBeVisible();
  await category.selectOption('default:expense:groceries');
  await page.getByLabel('金额（CAD）').fill('10');
  await page.getByLabel('备注').fill('合成采购');
  const write = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/private/transactions'),
  );
  await page.getByText('保存记录', { exact: true }).click();
  expect((await write).postDataJSON().categoryId).toBe('default:expense:groceries');
  await expect(page.getByText(/记录已保存/)).toBeVisible();
  const ratios = await page.locator('.eyebrow:visible').evaluateAll((nodes) => {
    const luminance = (color) => {
      const [r, g, b] = color
        .match(/\d+/g)
        .slice(0, 3)
        .map((s) => Number(s) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return nodes.map((el) => {
      let bg = el;
      while (bg.parentElement && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)')
        bg = bg.parentElement;
      return (
        (luminance(getComputedStyle(bg).backgroundColor) + 0.05) /
        (luminance(getComputedStyle(el).color) + 0.05)
      );
    });
  });
  expect(ratios.length).toBeGreaterThan(0);
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
});
test('zero allocation explains the absence of funding', async ({ localPage: page }) => {
  const open = page.getByText('目标管理（预览）', { exact: true });
  await open.click();
  const panel = page.getByRole('region', { name: '目标管理' });
  await panel.getByLabel('目标模板').selectOption('car');
  await panel.getByLabel('目标金额').fill('12000');
  await panel.getByLabel('目标期限').fill('2028-12-31');
  await panel.getByRole('button', { name: '保存目标' }).click();
  const goal = panel.getByRole('article', { name: '购车' });
  await goal.getByRole('button', { name: '加入队列' }).click();

  const plans = panel.getByText('资金计划比较与历史', { exact: true });
  await plans.click();
  await panel.getByLabel('工作区计划日期').fill('2028-01-01');
  await panel.getByLabel('基准月净收入').fill('2000');
  await panel.getByLabel('替代月净收入').fill('1000');
  await panel.getByLabel('每月必要支出').fill('1000');
  await panel.getByLabel('每月强制债务').fill('0');
  await panel.getByLabel('储备月数').fill('0');
  await panel.getByLabel('储备预警缓冲').fill('50');
  await panel.getByRole('checkbox', { name: '储备不足视为严重风险' }).uncheck();
  await panel.getByRole('checkbox', { name: '购车' }).check();
  await panel.getByRole('button', { name: '比较资金计划' }).click();
  await expect(panel.getByText(/购车 · 2028-01 · CAD 0.00.*本期未分配/)).toBeVisible();
});
