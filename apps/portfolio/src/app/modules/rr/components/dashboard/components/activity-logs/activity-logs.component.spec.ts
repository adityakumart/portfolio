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

  test('should allow manager role to access System Activity Logs and display all logs across roles by default', async ({ page }) => {
    const requestedUrls: string[] = [];
    await setupRRRouteMocks(page);
    await page.route('**/api/rr/logs*', async (route) => {
      requestedUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          total: 4,
          page: 1,
          limit: 15,
          totalPages: 1,
          logs: [
            {
              _id: 'log-old-admin',
              action: 'logged in',
              performedBy: 'Admin Operator (RRA001)',
              role: 'admin',
              user: 'Admin Operator (RRA001)',
              time: '2025-02-10T05:30:00.000Z',
              timestamp: '2025-02-10T05:30:00.000Z',
              details: 'Legacy admin audit entry',
            },
            {
              _id: 'log-old-emp',
              action: 'started booking',
              performedBy: 'Desk Agent (RRA002)',
              role: 'employee',
              user: 'Desk Agent (RRA002)',
              time: '2025-08-20T07:30:00.000Z',
              timestamp: '2025-08-20T07:30:00.000Z',
              details: 'Started rental booking for Swift Dzire',
            },
            {
              _id: 'log-mgr',
              action: 'updated vehicle',
              performedBy: 'Fleet Manager (RRA003)',
              role: 'manager',
              user: 'Fleet Manager (RRA003)',
              time: '2026-10-01T08:15:00.000Z',
              timestamp: '2026-10-01T08:15:00.000Z',
              details: 'Updated availability schedule for Scorpio N',
            },
            {
              _id: 'log-sys',
              action: 'auto-closed advance booking',
              performedBy: 'system',
              role: 'admin',
              user: 'system',
              time: '2026-10-02T09:00:00.000Z',
              timestamp: '2026-10-02T09:00:00.000Z',
              details: 'Scheduled idle reservation cleanup',
            },
          ],
        }),
      });
    });

    await injectRRSession(page, { user: MOCK_MANAGER_USER });
    await page.goto('/user/rr/activity-logs');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'System Activity Logs' })).toBeVisible();
    await expect(page.getByText('All Time').first()).toBeVisible();
    await expect(page.getByText('Legacy admin audit entry')).toBeVisible();
    await expect(page.getByText('Started rental booking for Swift Dzire')).toBeVisible();
    await expect(page.getByText('Updated availability schedule for Scorpio N')).toBeVisible();
    await expect(page.getByText('Scheduled idle reservation cleanup')).toBeVisible();

    expect(requestedUrls.length).toBeGreaterThan(0);
    const firstUrl = new URL(requestedUrls[0]);
    expect(firstUrl.searchParams.has('from')).toBe(false);
    expect(firstUrl.searchParams.has('to')).toBe(false);
  });
});
