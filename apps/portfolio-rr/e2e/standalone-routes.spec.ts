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

  test('renders fixed bottom theme toggle and profile icon in standalone RR sidebar while nav scrolls', async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_ADMIN_USER });

    await page.setViewportSize({ width: 1280, height: 520 });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    const sidebar = page.locator('aside.sidebar');
    const toggleBtn = sidebar.locator('li.menu-item-first .sidebar-toggle-btn');
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();
    await expect(sidebar).not.toHaveClass(/collapsed/);

    const sidebarScroll = sidebar.locator('.sidebar-scroll');
    const sidebarFooter = sidebar.locator('.sidebar-footer');
    await expect(sidebarFooter).toBeVisible();

    const layoutMetrics = await page.evaluate(() => {
      const asideEl = document.querySelector('aside.sidebar')!;
      const scrollEl = document.querySelector('aside.sidebar .sidebar-scroll')!;
      const footerEl = document.querySelector('aside.sidebar .sidebar-footer')!;
      const asideRect = asideEl.getBoundingClientRect();
      const footerRect = footerEl.getBoundingClientRect();
      return {
        scrollOverflowY: getComputedStyle(scrollEl).overflowY,
        footerWithinBottom: footerRect.bottom <= asideRect.bottom + 1,
      };
    });
    expect(layoutMetrics.scrollOverflowY).toBe('auto');
    expect(layoutMetrics.footerWithinBottom).toBe(true);

    const themeBtn = sidebarFooter.locator('button[aria-label="Toggle color theme"]');
    await expect(themeBtn).toBeVisible();
    const initialDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    await themeBtn.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(!initialDark);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('darkMode'))).toBe(String(!initialDark));

    const profileBtn = sidebarFooter.locator('button[aria-label="Open sidebar profile menu"]');
    await expect(profileBtn).toBeVisible();
    await profileBtn.click();
    await expect(page.getByRole('menuitem', { name: /View Profile/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Logout/i })).toBeVisible();
  });
});
