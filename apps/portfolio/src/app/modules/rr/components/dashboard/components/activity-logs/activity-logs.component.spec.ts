import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_MANAGER_USER,
} from '../../../../rr-test.helper';

test.describe('RR Module - Activity Audit Logs Component', () => {
  test.beforeEach(async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_ADMIN_USER });
    await page.goto('/user/rr/activity-logs');
    await page.waitForLoadState('domcontentloaded');
  });

  test('should render system activity logs header, subtitle, and refresh button', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'System Activity Logs' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Real-time audit log of system operations')).toBeVisible();

    const refreshBtn = page.getByRole('button', { name: /Refresh/i });
    await expect(refreshBtn).toBeVisible();
  });

  test('should display audit logs table with logged actions and users', async ({ page }) => {
    const table = page.locator('table[hlmTable]');
    await expect(table).toBeVisible({ timeout: 15000 });

    // Verify logged actions from mock
    await expect(page.getByText('Started rental booking for Swift Dzire')).toBeVisible();
    await expect(page.getByText('Desk Agent (RRA002)').first()).toBeVisible();
    await expect(page.getByText('Admin Operator (RRA001)').first()).toBeVisible();
    await expect(page.getByText('MANAGER', { exact: true }).first()).toBeVisible();
  });

  test('should allow manager role to access System Activity Logs', async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_MANAGER_USER });
    await page.goto('/user/rr/activity-logs');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'System Activity Logs' })).toBeVisible();
    await expect(page.getByText('Updated availability schedule for Scorpio N')).toBeVisible();
  });
});
