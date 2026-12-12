import { test, expect } from '@playwright/test';
import { DEFAULT_RR_WHATSAPP_CONFIG } from '@portfolio/shared-types';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_BOOKINGS,
} from './rr-test.helper';

test.describe('RR Module - Automated WhatsApp Dialog Checkboxes & Save-on-Update', () => {
  test('should show default-checked "Send WhatsApp notification to Customer" checkbox in New, Reserve, End, and Modify dialogs when global is ON', async ({ page }) => {
    const reservedBooking = {
      ...MOCK_BOOKINGS[0],
      id: 'RRB-RES-001',
      status: 'reserved' as const,
      pickupDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16),
      returnDateTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 16),
    };
    await setupRRRouteMocks(page, { bookings: [...MOCK_BOOKINGS, reservedBooking] });
    await injectRRSession(page, { user: MOCK_ADMIN_USER });

    // 1. Booking List: New Booking, Modify Booking, End Booking
    await page.goto('/user/rr/booking/list');
    await page.waitForLoadState('domcontentloaded');

    await page.getByRole('button', { name: 'Create New Booking' }).click();
    const newDialog = page.locator('app-rr-new-booking-dialog, div[role="dialog"]').first();
    const newCheckbox = newDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(newCheckbox).toBeVisible({ timeout: 5000 });
    await expect(newCheckbox).toBeChecked();
    await newDialog.locator('button[aria-label="Close dialog"]').first().click();
    await expect(newDialog).not.toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0, { timeout: 5000 });

    const modifyBtn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first();
    await modifyBtn.click();
    const modifyDialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
    await expect(modifyDialog).toBeVisible({ timeout: 5000 });
    const modifyCheckbox = modifyDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(modifyCheckbox).toBeVisible({ timeout: 5000 });
    await expect(modifyCheckbox).toBeChecked();
    await modifyDialog.locator('button[aria-label="Close dialog"]').first().click();
    await expect(modifyDialog).not.toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0, { timeout: 5000 });
    await modifyBtn.evaluate((el) => (el as HTMLElement).blur());

    const endBtn = page.locator('button[hlmTooltip="End Rental"]').first();
    await endBtn.dispatchEvent('click');
    const endDialog = page.locator('app-rr-end-booking-dialog, div[role="dialog"]').first();
    await expect(endDialog).toBeVisible({ timeout: 5000 });
    const endCheckbox = endDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(endCheckbox).toBeVisible({ timeout: 5000 });
    await expect(endCheckbox).toBeChecked();
    await endDialog.locator('button[aria-label="Close dialog"]').first().click();
    await expect(endDialog).not.toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0, { timeout: 5000 });

    // 2. Advance Bookings: Reserve Booking (Create & Edit)
    await page.goto('/user/rr/booking/advance');
    await page.waitForLoadState('domcontentloaded');
    await page.getByRole('button', { name: 'Reserve Booking' }).click();
    let reserveDialog = page.locator('app-rr-reserve-booking-dialog, div[role="dialog"]').first();
    await expect(reserveDialog).toBeVisible({ timeout: 5000 });
    let reserveCheckbox = reserveDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(reserveCheckbox).toBeVisible({ timeout: 5000 });
    await expect(reserveCheckbox).toBeChecked();
    await reserveDialog.locator('button[aria-label="Close dialog"]').first().click();
    await expect(reserveDialog).not.toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0, { timeout: 5000 });

    const editReserveBtn = page.locator('button[hlmTooltip="Edit / Modify Reservation"]').first();
    await expect(editReserveBtn).toBeVisible({ timeout: 5000 });
    await editReserveBtn.click();
    reserveDialog = page.locator('app-rr-reserve-booking-dialog, div[role="dialog"]').first();
    await expect(reserveDialog).toBeVisible({ timeout: 5000 });
    reserveCheckbox = reserveDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(reserveCheckbox).toBeVisible({ timeout: 5000 });
    await expect(reserveCheckbox).toBeChecked();
    await reserveDialog.locator('button[aria-label="Close dialog"]').first().click();
    await expect(reserveDialog).not.toBeVisible({ timeout: 5000 });
  });

  test('should hide checkbox when Admin Global is OFF and trigger booking_updated on Modify Booking save when checked vs skip when unchecked', async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_ADMIN_USER });

    // Part A: Admin Global OFF hides the checkbox in Modify Booking
    const disabledCfg = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    disabledCfg.generalSettings.sendAutomaticBookingUpdate = false;
    disabledCfg.templates.booking_updated.enabled = false;
    await page.route('**/api/rr/whatsapp/config*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(disabledCfg),
      });
    });

    await page.goto('/user/rr/booking/list');
    await page.waitForLoadState('domcontentloaded');
    await page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first().click();
    let modifyDialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
    await expect(modifyDialog).toBeVisible({ timeout: 5000 });
    await expect(modifyDialog.getByLabel('Send WhatsApp notification to Customer')).toHaveCount(0);
    await modifyDialog.locator('button[aria-label="Close dialog"]').first().click();

    // Part B: Admin Global ON shows checkbox checked, sends booking_updated preview when saved checked
    await page.route('**/api/rr/whatsapp/config*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG),
      });
    });

    let savedPayloads: Array<Record<string, unknown>> = [];
    await page.route('**/api/rr/bookings/*', async (route) => {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        savedPayloads.push(body);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...body, id: body['id'] || 'RRB001' }),
        });
        return;
      }
      await route.fallback();
    });

    let previewTemplates: string[] = [];
    await page.route('**/api/rr/bookings/*/whatsapp/preview*', async (route) => {
      const url = new URL(route.request().url());
      const tpl = url.searchParams.get('templateType') || '';
      previewTemplates.push(tpl);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          provider: 'meta_cloud',
          templateType: tpl,
          autoSendEnabled: true,
          templateEnabled: true,
          phone: '9876543210',
          customerName: 'Suresh Varma',
          compiledText: 'Updated',
          directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=Updated',
        }),
      });
    });

    await page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first().click();
    modifyDialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
    const checkbox = modifyDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(checkbox).toBeChecked({ timeout: 5000 });

    await modifyDialog.locator('input[formControlName="amountPaid"]').fill('500');
    await modifyDialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(modifyDialog).not.toBeVisible({ timeout: 5000 });

    expect(savedPayloads[0]?.['sendWhatsAppNotification']).toBe(true);
    expect(previewTemplates).toContain('booking_updated');

    // Part C: Unchecking sends sendWhatsAppNotification: false and suppresses preview
    savedPayloads = [];
    previewTemplates = [];
    await page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first().click();
    modifyDialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
    const checkboxOptOut = modifyDialog.getByLabel('Send WhatsApp notification to Customer');
    await expect(checkboxOptOut).toBeChecked({ timeout: 5000 });
    await checkboxOptOut.uncheck();
    await modifyDialog.locator('input[formControlName="amountPaid"]').fill('600');
    await modifyDialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(modifyDialog).not.toBeVisible({ timeout: 5000 });

    expect(savedPayloads[0]?.['sendWhatsAppNotification']).toBe(false);
    expect(previewTemplates).toHaveLength(0);
  });
});
