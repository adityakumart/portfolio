import { test, expect, Page } from '@playwright/test';
import { DEFAULT_RR_WHATSAPP_CONFIG, IRRWhatsAppConfig } from '@portfolio/shared-types';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_BOOKINGS,
} from '../../../../rr-test.helper';

async function setupWhatsAppMocks(page: Page) {
  const reservedMock = {
    ...MOCK_BOOKINGS[0],
    id: 'RRB-RES-99',
    status: 'reserved' as const,
    pickupDateTime: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
    returnDateTime: new Date(Date.now() + 30 * 3600 * 1000).toISOString(),
    notifications: {
      reserveIntimation12hSentAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
  };

  await page.route('**/api/rr/bookings?*', async (route) => {
    const url = route.request().url();
    if (url.includes('status=reserved')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([reservedMock]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([...MOCK_BOOKINGS, reservedMock]),
    });
  });

  await page.route('**/api/rr/bookings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([...MOCK_BOOKINGS, reservedMock]),
    });
  });

  let savedConfig: IRRWhatsAppConfig = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));

  await page.route('**/api/rr/whatsapp/config*', async (route) => {
    if (route.request().method() === 'PUT') {
      const patch = route.request().postDataJSON() || {};
      savedConfig = { ...savedConfig, ...patch };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'WhatsApp configuration updated successfully.',
          config: savedConfig,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(savedConfig),
    });
  });

  await page.route('**/api/rr/bookings/*/whatsapp/preview*', async (route) => {
    const url = route.request().url();
    const templateType = new URL(url).searchParams.get('templateType') || 'active_reminder';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        bookingId: 'RRB-1001',
        templateType,
        template: savedConfig.templates[templateType as keyof typeof savedConfig.templates],
        compiledText: `Compiled preview for ${templateType}`,
        directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=Compiled',
        phone: '9876543210',
        customerName: 'Suresh Varma',
        provider: savedConfig.provider,
      }),
    });
  });

  await page.route('**/api/rr/bookings/*/whatsapp/send*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        provider: savedConfig.provider,
        message: 'WhatsApp notification dispatched successfully.',
        compiledText: 'Compiled preview',
        directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=Compiled',
      }),
    });
  });
}

test.describe('RR Module - WhatsApp Templates Admin & Card Actions', () => {
  test.beforeEach(async ({ page }) => {
    await setupRRRouteMocks(page);
    await setupWhatsAppMocks(page);
    await injectRRSession(page, { user: MOCK_ADMIN_USER });
  });

  test('should render all 6 scenarios, automation toggles including reserve confirmation, and gateway fields', async ({ page }) => {
    await page.goto('/user/rr/whatsapp-templates');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'WhatsApp Notifications & Templates' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Notification Scenarios (7 Active)')).toBeVisible();
    await expect(page.getByText('Simulated Customer Device Preview:')).toBeVisible();

    // Verify booking-backed card targets and tab placement badges
    await expect(page.getByText('On New Booking').first()).toBeVisible();
    await expect(page.getByText('Dashboard → Active Bookings').first()).toBeVisible();
    await expect(page.getByText('Dashboard → Reserved Fleet').first()).toBeVisible();
    await expect(page.getByText('Dashboard → Pending Payments').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Active Bookings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reserved Fleet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pending Payments' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'In Service' })).toHaveCount(0);

    // Verify sample interpolation toggle works
    await expect(page.getByText('Suresh Varma').first()).toBeVisible();
    await page.getByRole('button', { name: 'Show Raw Placeholders' }).click();
    await expect(page.getByText(/\{\{customerName\}\}/).first()).toBeVisible();

    // Verify Automated Trigger Rules tab includes all toggles including Booking Update Confirmation
    await page.getByRole('button', { name: /Automated Trigger Rules/i }).click();
    await expect(page.getByText('Active Booking Return Reminder (4 Hours Before)')).toBeVisible();
    await expect(page.getByText('Reserve Intimation (12 Hours & 4 Hours Before Pickup)')).toBeVisible();
    await expect(page.getByText('Pending Amount Due Reminder (Every 4 Hours Until Return)')).toBeVisible();
    await expect(page.getByText('Instant New Booking Confirmation')).toBeVisible();
    await expect(page.getByText('Instant Advance Reservation Confirmation')).toBeVisible();
    await expect(page.getByText('Instant Booking Update Confirmation')).toBeVisible();
    await expect(page.getByText('End Booking Tax Invoice (24-Hour Link)')).toBeVisible();

    // Turning off a global toggle in Tab 2 hides its template from Tab 1
    const bookingUpdateToggle = page
      .locator('div.pt-3', { hasText: 'Instant Booking Update Confirmation' })
      .locator('input[type="checkbox"]');
    await bookingUpdateToggle.uncheck();
    await page.getByRole('button', { name: /Personalized Templates/i }).click();
    await expect(page.getByText('Notification Scenarios (6 Active)')).toBeVisible();
    await expect(page.getByText('Booking Update Confirmation', { exact: true })).toHaveCount(0);

    // Verify Gateway & Test Console supports Twilio & Custom Webhook inputs
    await page.getByRole('button', { name: /Gateway & Test Console/i }).click();
    const providerSelect = page.locator('select').first();
    await providerSelect.selectOption('twilio');
    await expect(page.getByText('Twilio WhatsApp Credentials')).toBeVisible();
    await providerSelect.selectOption('custom_webhook');
    await expect(page.getByText('Custom Webhook Endpoint')).toBeVisible();
  });

  test('should open manual WhatsApp preview dialog from Dashboard Active Bookings card actions', async ({ page }) => {
    await page.goto('/user/rr/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // Expand Active Bookings section on dashboard
    await page.getByText('Active Bookings').first().click();

    const remindBtn = page.getByRole('button', { name: /Remind Customer/i }).first();
    await expect(remindBtn).toBeVisible({ timeout: 10000 });
    await remindBtn.click({ force: true });

    await expect(page.getByPlaceholder('Type message here...')).toHaveValue(
      'Compiled preview for active_reminder',
      { timeout: 5000 },
    );
    await expect(page.getByRole('button', { name: 'Return Reminder (4h)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reserve Intimation (Pickup)' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tax Invoice (24h Link)' })).toHaveCount(0);
  });

  test('should open manual WhatsApp preview dialog from Reserved Fleet and Pending Payments card actions', async ({ page }) => {
    await page.goto('/user/rr/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // Expand Reserved Fleet card on dashboard
    await page.getByText('Reserved Fleet').first().click();
    await expect(page.getByText('12h Sent').first()).toBeVisible({ timeout: 10000 });
    const reserveRemindBtn = page.getByRole('button', { name: /Remind/i }).first();
    await expect(reserveRemindBtn).toBeVisible({ timeout: 10000 });
    await reserveRemindBtn.click({ force: true });

    await expect(page.getByPlaceholder('Type message here...')).toHaveValue(
      'Compiled preview for reserve_intimation',
      { timeout: 5000 },
    );
    await expect(page.getByRole('button', { name: 'Reserve Intimation (Pickup)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return Reminder (4h)' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Expand Pending Payments card on dashboard
    await page.getByText('Pending Payments').first().click();
    const pendingRemindBtn = page.getByRole('button', { name: /Remind Payment/i }).first();
    await expect(pendingRemindBtn).toBeVisible({ timeout: 10000 });
    await pendingRemindBtn.click({ force: true });

    await expect(page.getByPlaceholder('Type message here...')).toHaveValue(
      'Compiled preview for pending_payment',
      { timeout: 5000 },
    );
  });
});
