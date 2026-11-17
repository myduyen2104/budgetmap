import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import type { Page as AxePage } from 'playwright-core';
import { randomUUID } from 'node:crypto';
import { copyFile, readFile } from 'node:fs/promises';

test('analytics, transaction drilldown, Wrapped PNG, and responsive layout', async ({ page }, testInfo) => {
  const username = `ana${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const password = 'AnalyticsE2e123!';

  await page.addInitScript(() => localStorage.setItem('budgetmap-install-dismissed', '1'));
  await page.goto('/register');
  await page.getByLabel('Tên tài khoản').fill(username);
  await page.getByRole('textbox', { name: 'Mật khẩu', exact: true }).fill(password);
  await page.getByRole('textbox', { name: 'Nhập lại mật khẩu', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Bắt đầu quản lý tiền' }).click();
  await expect(page).toHaveURL(/\/login\?registered=1/);
  await page.getByLabel('Tên tài khoản').fill(username);
  await page.getByRole('textbox', { name: 'Mật khẩu', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Bắt đầu quản lý tiền', exact: true }).click();
  await expect(page).toHaveURL(/\/profile\?welcome=1/);

  const demo = await page.evaluate(async () => {
    const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const today = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
    const current = `${today.year}-${today.month}-${today.day}`;
    const dates = (() => {
      const [year, month, day] = current.split('-').map(Number);
      const previous = new Date(Date.UTC(year, month - 2, 1));
      return {
        month: `${year}-${String(month).padStart(2, '0')}`,
        previousMonth: `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`,
        day: String(day).padStart(2, '0'),
        previousDay: String(Math.min(day, new Date(Date.UTC(previous.getUTCFullYear(), previous.getUTCMonth() + 1, 0)).getUTCDate())).padStart(2, '0'),
      };
    })();
    const request = async (path: string, body?: object) => {
      const response = await fetch(`/api${path}`, { method: body ? 'POST' : 'GET', credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      if (!response.ok) throw new Error(`${path}:${response.status}`);
      return response.json();
    };
    const wallet = await request('/wallets', { name: 'Analytics E2E wallet', type: 'CASH', initialBalance: '0.00' });
    const categories = await request('/categories');
    const expense = categories.items.find((category: { type: string }) => category.type === 'EXPENSE');
    const income = categories.items.find((category: { type: string }) => category.type === 'INCOME');
    if (!expense || !income) throw new Error('Default categories were not created.');
    for (const body of [
      { type: 'INCOME', amount: '500000.00', walletId: wallet.id, categoryId: income.id, transactionDate: `${dates.month}-${dates.day}`, note: 'Analytics E2E income' },
      { type: 'EXPENSE', amount: '35000.50', walletId: wallet.id, categoryId: expense.id, transactionDate: `${dates.month}-${dates.day}`, note: 'Analytics E2E first expense' },
      { type: 'EXPENSE', amount: '12000.00', walletId: wallet.id, categoryId: expense.id, transactionDate: `${dates.month}-${dates.day}`, note: 'Analytics E2E second expense' },
      { type: 'EXPENSE', amount: '100000.00', walletId: wallet.id, categoryId: expense.id, transactionDate: `${dates.previousMonth}-${dates.previousDay}`, note: 'Analytics E2E prior expense' },
    ]) await request('/transactions', body);
    return { ...dates, walletId: wallet.id, categoryName: expense.name };
  });

  const currentMonth = demo.month;
  const previousMonth = demo.previousMonth;
  const categoryName = demo.categoryName as string;
  await page.goto(`/analysis?month=${currentMonth}`);
  await expect(page.getByRole('heading', { name: 'Phân tích tài chính' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'So sánh chi tiêu' })).toBeVisible();
  await expect(page.locator('.analytics-category-row').filter({ hasText: categoryName })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Xu hướng tài chính' })).toBeVisible();
  await expect(page.getByRole('heading', { name: `Lịch chi tiêu · ${currentMonth.slice(5)}/${currentMonth.slice(0, 4)}` })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cơ cấu chi tiêu' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`month=${currentMonth}`));

  const accessibility = await new AxeBuilder({ page: page as unknown as AxePage }).analyze();
  expect(accessibility.violations, JSON.stringify(accessibility.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).slice(0, 4000)).toEqual([]);

  await page.getByRole('button', { name: 'Toàn tháng' }).click();
  await expect(page.getByRole('button', { name: 'Toàn tháng' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Cùng kỳ' }).click();
  await expect(page.getByRole('button', { name: 'Cùng kỳ' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Lọc theo ví').selectOption(demo.walletId as string);
  await expect(page.locator('.analytics-category-row').filter({ hasText: categoryName })).toBeVisible();
  await page.getByLabel('Lọc theo ví').selectOption('');
  await page.getByRole('button', { name: '3 tháng', exact: true }).click();
  await expect(page.locator('.analytics-data-table')).toBeAttached();

  const todayLabel = new RegExp(`${Number(demo.day)} tháng .*2 giao dịch chi`);
  await page.getByRole('button', { name: todayLabel }).click();
  const dailyDrawer = page.getByRole('dialog', { name: /Chi tiêu/ });
  await expect(dailyDrawer).toBeVisible();
  await expect(dailyDrawer.getByText('Analytics E2E first expense')).toBeVisible();
  await dailyDrawer.getByRole('button', { name: 'Đóng chi tiết giao dịch' }).click();

  await page.locator('.analytics-category-row').filter({ hasText: categoryName }).click();
  const drawer = page.getByRole('dialog', { name: categoryName });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('Analytics E2E first expense')).toBeVisible();
  await expect(drawer.getByText('Analytics E2E prior expense')).toBeVisible();
  await drawer.getByRole('link', { name: 'Mở giao dịch' }).first().click();
  await expect(page).toHaveURL(/\/transactions\?.*transactionId=/);
  await expect(page.getByRole('heading', { name: 'Sửa giao dịch' })).toBeVisible();
  await expect(page.getByLabel('Ghi chú')).toHaveValue(/Analytics E2E/);

  await page.goto(`/analysis?month=${currentMonth}&monthB=${previousMonth}&mode=same_period`);
  await expect(page.getByRole('heading', { name: 'Xu hướng tài chính' })).toBeVisible();
  for (const selector of ['.analytics-comparison-card', '.analytics-trend-card', '.analytics-heatmap-card', '.analytics-distribution-card']) {
    await expect(page.locator(selector)).toHaveAttribute('aria-busy', 'false');
  }
  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: '/tmp/budgetmap-analytics-desktop-1440.png', fullPage: true });
  }
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('heading', { name: 'Phân tích tài chính' })).toBeVisible();
    const overflow = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
    expect(overflow.document, `Analysis overflows at ${width}px`).toBeLessThanOrEqual(overflow.viewport + 1);
  }
  await page.setViewportSize({ width: 375, height: 844 });
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await page.screenshot({ path: `/tmp/budgetmap-analytics-${testInfo.project.name}-viewport.png` });
  await page.screenshot({ path: `/tmp/budgetmap-analytics-${testInfo.project.name}-375.png`, fullPage: true });

  await page.getByRole('link', { name: /Xem tổng kết tháng/ }).click();
  await expect(page).toHaveURL(/\/wrapped\?month=/);
  await expect(page.getByRole('heading', { name: `Tháng ${currentMonth.slice(5)}/${currentMonth.slice(0, 4)} của bạn` })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  for (let index = 0; index < 7; index++) await page.getByRole('button', { name: 'Tiếp' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '8');
  await expect(page.getByRole('radio', { name: 'Ẩn số tiền' })).toBeChecked();
  await expect(page.getByRole('heading', { name: 'Một bản tóm tắt để mang theo' })).toBeVisible();
  const wrappedAccessibility = await new AxeBuilder({ page: page as unknown as AxePage }).analyze();
  expect(wrappedAccessibility.violations, JSON.stringify(wrappedAccessibility.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).slice(0, 4000)).toEqual([]);

  await page.evaluate(() => {
    const texts: string[] = [];
    (window as unknown as { __wrappedCanvasTexts: string[] }).__wrappedCanvasTexts = texts;
    const context = CanvasRenderingContext2D.prototype;
    const original = context.fillText;
    context.fillText = function (text, x, y, maxWidth) {
      texts.push(String(text));
      return original.call(this, text, x, y, maxWidth);
    };
  });
  const privateDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải ảnh PNG' }).click();
  const privateDownload = await privateDownloadPromise;
  expect(privateDownload.suggestedFilename()).toBe(`budgetmap-wrapped-${currentMonth}.png`);
  const privatePath = await privateDownload.path();
  expect(privatePath).toBeTruthy();
  const privatePng = await readFile(privatePath!);
  expect(privatePng.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const privateCanvasText = await page.evaluate(() => (window as unknown as { __wrappedCanvasTexts: string[] }).__wrappedCanvasTexts.join(' '));
  expect(privateCanvasText).not.toMatch(/\d{1,3}(?:\.\d{3})+,\d{2}đ/);

  await page.getByRole('radio', { name: 'Hiện số tiền' }).check();
  await expect(page.getByText(/Chi tiêu ghi nhận thấp hơn tháng trước 52\.999,50đ/)).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải ảnh PNG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`budgetmap-wrapped-${currentMonth}.png`);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  await copyFile(filePath!, `/tmp/budgetmap-wrapped-${testInfo.project.name}.png`);
  const png = await readFile(filePath!);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.byteLength).toBeGreaterThan(10_000);
  const dimensions = await page.evaluate(async (base64) => {
    const blob = await fetch(`data:image/png;base64,${base64}`).then((response) => response.blob());
    const bitmap = await createImageBitmap(blob);
    const value = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return value;
  }, png.toString('base64'));
  expect(dimensions).toEqual({ width: 1200, height: 1600 });
  await page.getByRole('button', { name: 'Chuyển sáng tối' }).click();
  const darkAccessibility = await new AxeBuilder({ page: page as unknown as AxePage }).analyze();
  expect(darkAccessibility.violations, JSON.stringify(darkAccessibility.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).slice(0, 4000)).toEqual([]);
  const wrappedOverflow = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  expect(wrappedOverflow.document, 'Wrapped overflows on mobile').toBeLessThanOrEqual(wrappedOverflow.viewport + 1);
  await page.setViewportSize(testInfo.project.name === 'desktop' ? { width: 1440, height: 900 } : { width: 375, height: 844 });
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await page.screenshot({ path: `/tmp/budgetmap-wrapped-${testInfo.project.name}-viewport.png` });
  await page.screenshot({ path: `/tmp/budgetmap-wrapped-${testInfo.project.name}-375.png`, fullPage: true });
});

test('empty analytics and Wrapped keep explicit empty states', async ({ page }) => {
  const username = `empty${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const password = 'AnalyticsEmpty123!';
  await page.addInitScript(() => localStorage.setItem('budgetmap-install-dismissed', '1'));
  await page.goto('/register');
  await page.getByLabel('Tên tài khoản').fill(username);
  await page.getByRole('textbox', { name: 'Mật khẩu', exact: true }).fill(password);
  await page.getByRole('textbox', { name: 'Nhập lại mật khẩu', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Bắt đầu quản lý tiền' }).click();
  await expect(page).toHaveURL(/\/login\?registered=1/);
  await page.getByLabel('Tên tài khoản').fill(username);
  await page.getByRole('textbox', { name: 'Mật khẩu', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Bắt đầu quản lý tiền', exact: true }).click();
  await expect(page).toHaveURL(/\/profile\?welcome=1/);
  await page.goto('/analysis');
  await expect(page.getByText('Chưa có khoản chi để so sánh')).toBeVisible();
  await expect(page.getByText('Chưa ghi nhận khoản chi trong tháng này.')).toBeVisible();
  await page.goto('/wrapped');
  await page.getByRole('button', { name: 'Tiếp' }).click();
  await page.getByRole('button', { name: 'Tiếp' }).click();
  await expect(page.getByText('Chưa có giao dịch chi để tạo danh sách danh mục nổi bật.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/NaN|Infinity/);
});
