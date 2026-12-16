import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_EMPLOYEE_USER,
  MOCK_ADMIN_VEHICLES,
  MOCK_STATS,
} from './rr-test.helper';

test.describe('RR Module - New Booking Consent Checkboxes & Agreement PDF', () => {
  test('should require mandatory booking-updates consent before printing/submitting and include selected clauses in Agreement PDF and payload', async ({
    page,
  }) => {
    // Capture PDF blobs passed to URL.createObjectURL during Print Agreement
    await page.addInitScript(() => {
      const w = window as unknown as {
        __capturedPdfTexts?: string[];
      };
      w.__capturedPdfTexts = [];
      const origCreateObjectURL = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (obj: Blob | MediaSource) => {
        if (obj instanceof Blob && obj.type === 'application/pdf') {
          obj.text().then((txt) => {
            w.__capturedPdfTexts?.push(txt);
          });
        }
        return origCreateObjectURL(obj);
      };
      window.open = () => null;
    });

    const toLocalInput = (date: Date) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };

    const reservation = {
      id: 'RRB-CONSENT-1',
      vehicleRegNo: 'AP-05-AA-1234',
      vehicleName: 'Swift Dzire',
      vehicleManufacturer: 'Maruti Suzuki',
      vehicleModel: '2024',
      vehicleOdometerStart: '35400',
      extraKmPrice: '12',
      extraHourPrice: '150',
      renterFirstName: 'Anil',
      renterSecondName: 'Sharma',
      renterFatherName: 'Ramesh Sharma',
      renterAadhar: '123456789012',
      renterDL: 'AP05202000012345',
      renterPhone: '9876500001',
      renterEmail: 'anil.sharma@example.com',
      renterAddress: 'Kakinada',
      guarFirstName: 'Ravi',
      guarSecondName: 'Kumar',
      guarFatherName: 'Surya',
      guarPhone: '9876500002',
      guarAddress: 'Kakinada',
      pickupDateTime: toLocalInput(new Date(Date.now() + 2 * 3600 * 1000)),
      durationDays: '1',
      durationHours: '0',
      returnDateTime: toLocalInput(new Date(Date.now() + 26 * 3600 * 1000)),
      totalKmLimit: '300',
      travelPurpose: 'Trip',
      travelFrom: 'Hub',
      travelTo: 'Vizag',
      depositType: 'cash' as const,
      cashAmount: '2000',
      totalRentalAmount: '2500',
      discount: '0',
      discountType: 'none',
      finalRentalAmount: '2500',
      amountPaid: '500',
      pendingAmount: '2000',
      status: 'reserved' as const,
      signedAgreementUrl: 'https://example.com/signed.pdf',
      bookingAttachments: {
        signedAgreement: 'https://example.com/signed.pdf',
        instrumentCluster: ['https://example.com/cluster.jpg'],
        vehicleImages: ['https://example.com/veh.jpg'],
        customerIds: ['https://example.com/id.jpg'],
        guaranteePersonIds: [],
        securityDepositImages: ['https://example.com/deposit.jpg'],
      },
      createdAt: new Date().toISOString(),
    };

    await setupRRRouteMocks(page, {
      vehicles: MOCK_ADMIN_VEHICLES,
      bookings: [reservation],
      stats: { ...MOCK_STATS, reserved: 1 },
    });

    let savedPayload: Record<string, unknown> | null = null;
    await page.route('**/api/rr/bookings/*', async (route) => {
      if (route.request().method() === 'PUT') {
        savedPayload = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...reservation, ...savedPayload, status: 'active' }),
        });
        return;
      }
      await route.fallback();
    });

    await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
    await page.goto('/user/rr/booking/advance');
    await page.waitForLoadState('domcontentloaded');

    await page.getByRole('button', { name: 'Book Now' }).first().click();
    const dialog = page.locator('app-rr-new-booking-dialog, div[role="dialog"]').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });

    const updatesCheckbox = dialog.locator('input[formControlName="agreeBookingUpdates"]');
    const offersCheckbox = dialog.locator('input[formControlName="agreeFutureOffers"]');
    const printBtn = dialog.locator('button[title="Print Draft Agreement"]');
    const createBtn = dialog.getByRole('button', { name: 'Create Booking' });

    await expect(updatesCheckbox).toBeVisible();
    await expect(offersCheckbox).toBeVisible();
    await expect(updatesCheckbox).not.toBeChecked();
    await expect(offersCheckbox).not.toBeChecked();

    // Mandatory checkbox unchecked => Print Agreement & Create Booking remain disabled
    await expect(printBtn).toBeDisabled();
    await expect(createBtn).toBeDisabled();

    // Check only mandatory checkbox #1
    await updatesCheckbox.check();
    await expect(printBtn).toBeEnabled();
    await expect(createBtn).toBeEnabled();

    // Print Agreement with only option #1 selected
    await printBtn.click();
    await page.waitForFunction(() => {
      const w = window as unknown as { __capturedPdfTexts?: string[] };
      return (w.__capturedPdfTexts?.length ?? 0) >= 1;
    });

    const firstPdfText = await page.evaluate(() => {
      const w = window as unknown as { __capturedPdfTexts?: string[] };
      return w.__capturedPdfTexts?.[0] ?? '';
    });
    expect(firstPdfText).toContain('Customer Communication Consent:');
    expect(firstPdfText).toContain('pending payment intimations');
    expect(firstPdfText).not.toContain('offers in the future');

    // Now also check optional checkbox #2 and re-print
    await offersCheckbox.check();
    await printBtn.click();
    await page.waitForFunction(() => {
      const w = window as unknown as { __capturedPdfTexts?: string[] };
      return (w.__capturedPdfTexts?.length ?? 0) >= 2;
    });

    const secondPdfText = await page.evaluate(() => {
      const w = window as unknown as { __capturedPdfTexts?: string[] };
      return w.__capturedPdfTexts?.[1] ?? '';
    });
    expect(secondPdfText).toContain('pending payment intimations');
    expect(secondPdfText).toContain('offers in the future');

    // Submit booking and verify consent flags in payload
    await createBtn.click();
    await expect.poll(() => savedPayload).not.toBeNull();
    expect(savedPayload?.['agreeBookingUpdates']).toBe(true);
    expect(savedPayload?.['agreeFutureOffers']).toBe(true);
  });
});
