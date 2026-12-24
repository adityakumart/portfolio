import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  clearRRSession,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_EMPLOYEE_USER,
} from '../../portfolio/src/app/modules/rr/rr-test.helper';

test.describe('Standalone portfolio-rr - Root-Based RoadReady Routing', () => {
  test('renders RoadReady home page at / and navigates to /login without /user/rr prefix', async ({ page }) => {
    await clearRRSession(page);
    await setupRRRouteMocks(page);

    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const skipBtn = page.getByRole('button', { name: /Skip animation|Skip/i });
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click();
    }

    await expect(page.locator('header h2')).toHaveText('RoadReady Rentals');
    const loginLink = page.locator('header nav a.nav-login-btn');
    await expect(loginLink).toHaveAttribute('href', '/login');
    await loginLink.click();

    await page.waitForURL(/\/login$/);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('redirects non-RR portfolio/user routes back to RoadReady home page /', async ({ page }) => {
    await clearRRSession(page);
    await setupRRRouteMocks(page);

    for (const nonRrPath of ['/user', '/user/login', '/dev-tools', '/formbuilder', '/movies', '/game']) {
      await page.goto(nonRrPath);
      await page.waitForURL((url) => url.pathname === '/' || url.pathname === '/home', { timeout: 10000 });
      await expect(page.locator('header h2')).toHaveText('RoadReady Rentals');
    }
  });

  test('guards unauthenticated /dashboard to /login and role-restricted /announcements to /dashboard', async ({ page }) => {
    await clearRRSession(page);
    await setupRRRouteMocks(page);

    await page.goto('/dashboard');
    await page.waitForURL(/\/login$/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/login$/);

    await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
    await page.goto('/announcements');
    await page.waitForURL(/\/dashboard$/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('navigates all RoadReady sidebar links from root and sends empty X-RR-Route-Prefix header', async ({ page }) => {
    let capturedPrefixHeader: string | undefined;
    await setupRRRouteMocks(page);
    await page.route('**/api/rr/**', async (route) => {
      capturedPrefixHeader = route.request().headers()['x-rr-route-prefix'];
      await route.fallback();
    });

    await injectRRSession(page, { user: MOCK_ADMIN_USER });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('header.app-header .app-title')).toHaveText('RoadReady');
    await expect.poll(() => capturedPrefixHeader).toBe('');

    const activeRentalsItem = page.locator('aside .menu-item', { hasText: 'Active Rentals' }).first();
    await activeRentalsItem.click();
    await page.waitForURL(/\/booking\/list$/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/booking\/list$/);

    const vehiclesItem = page.locator('aside .menu-item', { hasText: 'Vehicles Inventory' }).first();
    await vehiclesItem.click();
    await page.waitForURL(/\/vehicle\/list$/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/vehicle\/list$/);
  });
});
