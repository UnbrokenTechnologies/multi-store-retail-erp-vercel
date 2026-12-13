import { expect, test } from '@playwright/test';

const APPS = [
  {
    name: 'Retail POS',
    url: `http://127.0.0.1:${process.env.E2E_POS_PORT || 3000}`,
    titleText: 'Retail POS Sign In',
  },
  {
    name: 'Back Office',
    url: `http://127.0.0.1:${process.env.E2E_BACK_OFFICE_PORT || 3001}`,
    titleText: 'Back Office Sign In',
  },
  {
    name: 'Stock Audit',
    url: `http://127.0.0.1:${process.env.E2E_STOCK_AUDIT_PORT || 3002}`,
    titleText: 'Stock Audit Sign In',
  },
  {
    name: 'Company Admin',
    url: `http://127.0.0.1:${process.env.E2E_COMPANY_ADMIN_PORT || 3003}`,
    titleText: 'Company Admin Sign In',
  },
];

for (const app of APPS) {
  test(`${app.name} renders single-company login screen without SaaS UI or errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto(app.url, { waitUntil: 'load' });
    await expect(page.getByText(app.titleText)).toBeVisible();
    await expect(page.getByText('Single-Company Multi-Store ERP')).toBeVisible();
    await expect(page.getByText('Multi-Tenant SaaS')).toHaveCount(0);
    await expect(page.getByPlaceholder('employee@company.com')).toBeVisible();

    const passwordInput = page.locator('#login-password');
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/${app.name.toLowerCase().replace(/\s+/g, '-')}.png`,
      });
    }
    expect(errors).toEqual([]);
  });
}

test('NestJS API health, single-company auth enforcement, and Swagger docs respond', async ({
  request,
}) => {
  const apiPort = process.env.E2E_API_PORT || 4000;
  const health = await request.get(`http://127.0.0.1:${apiPort}/api/v1/health`);
  expect(health.status()).toBe(200);
  const body = await health.json();
  expect(body.status).toBe('ok');

  const unauthCompanies = await request.get(`http://127.0.0.1:${apiPort}/api/v1/companies`);
  expect(unauthCompanies.status()).toBe(401);

  const docs = await request.get(`http://127.0.0.1:${apiPort}/api/docs`);
  expect(docs.status()).toBe(200);
});
