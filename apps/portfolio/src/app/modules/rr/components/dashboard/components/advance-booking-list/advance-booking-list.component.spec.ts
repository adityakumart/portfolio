import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_EMPLOYEE_USER,
} from '../../../../rr-test.helper';

test.describe('RR Module - Advance Booking List Component', () => {
  test.beforeEach(async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
    await page.goto('/user/rr/booking/advance');
    await page.waitForLoadState('domcontentloaded');
  });

  test('should render advance booking header and Reserve Booking action button', async ({
    page,
  }) => {
    await expect(
      page.getByRole('heading', { name: 'Advance Booking' }),
    ).toBeVisible({ timeout: 10000 });

    const reserveBtn = page.getByRole('button', { name: 'Reserve Booking' });
    await expect(reserveBtn).toBeVisible();
  });

  test('should render search bar and total reservations count', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search reserved vehicle"]');
    await expect(searchInput).toBeVisible();

    await expect(page.getByText('Total Reservations:')).toBeVisible();
  });

  test('should render advance bookings table structure with columns', async ({ page }) => {
    const table = page.locator('table');
    await expect(table).toBeVisible();

    await expect(table.getByRole('columnheader', { name: 'Vehicle Details' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Customer Name' })).toBeVisible();
  });

  test('should open Reserve Booking dialog when clicking Reserve Booking button', async ({
    page,
  }) => {
    const reserveBtn = page.getByRole('button', { name: 'Reserve Booking' });
    await reserveBtn.click();

    // Dialog should open
    const dialog = page.locator('[role="dialog"], hlm-dialog, app-reserve-booking-dialog').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });
  });

  test('should open Close Advance Booking dialog when clicking Close button on a reservation row', async ({
    page,
  }) => {
    const closeBtn = page.getByRole('button', { name: 'Close' }).first();
    if (await closeBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await closeBtn.click();
      const closeDialog = page.locator('app-rr-close-advance-booking-dialog, [role="dialog"]').first();
      await expect(closeDialog).toBeVisible({ timeout: 5000 });
      await expect(closeDialog.getByText('Close Advance Booking')).toBeVisible();

      // Check the advance returned checkbox exists
      const returnCheckbox = closeDialog.locator('#isAdvanceReturnedCheckbox');
      await expect(returnCheckbox).toBeVisible();
    }
  });

  test('should pre-select reservation vehicle in Book Now dialog even when vehicle status is in_booking', async ({
    page,
  }) => {
    const { MOCK_ADMIN_VEHICLES, MOCK_STATS } = await import('../../../../rr-test.helper');
    const startedVehicles = MOCK_ADMIN_VEHICLES.map((v) =>
      v.regNo === 'AP-05-AA-1234'
        ? { ...v, status: 'in_booking' as const, bookingId: 'RRB-STARTED-1' }
        : { ...v }
    );
    const startedReservation = {
      id: 'RRB-STARTED-1',
      vehicleRegNo: 'AP-05-AA-1234',
      vehicleName: 'Swift Dzire',
      vehicleManufacturer: 'Maruti Suzuki',
      vehicleModel: '2024',
      vehicleOdometerStart: '45200',
      extraKmPrice: '12',
      extraHourPrice: '150',
      renterFirstName: 'Anil',
      renterSecondName: 'Sharma',
      renterFatherName: 'Ramesh Sharma',
      renterAadhar: '123456789012',
      renterDL: 'AP05202000012345',
      renterPhone: '9876500001',
      renterAddress: 'Kakinada',
      guarFirstName: 'Ravi',
      guarSecondName: 'Kumar',
      guarFatherName: 'Surya',
      guarPhone: '9876500002',
      guarAddress: 'Kakinada',
      pickupDateTime: new Date(Date.now() - 15 * 60 * 1000).toISOString().slice(0, 16),
      durationDays: '1',
      durationHours: '0',
      returnDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16),
      totalKmLimit: '300',
      travelPurpose: 'Trip',
      travelFrom: 'Hub',
      travelTo: 'Vizag',
      depositType: 'cash' as const,
      totalRentalAmount: '2500',
      discount: '0',
      discountType: 'none',
      finalRentalAmount: '2500',
      amountPaid: '500',
      pendingAmount: '2000',
      status: 'reserved' as const,
      createdAt: new Date().toISOString(),
    };

    await setupRRRouteMocks(page, {
      vehicles: startedVehicles,
      bookings: [startedReservation],
      stats: { ...MOCK_STATS, reserved: 1 },
    });
    await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
    await page.goto('/user/rr/booking/advance');
    await page.waitForLoadState('domcontentloaded');

    const bookNowBtn = page.getByRole('button', { name: 'Book Now' }).first();
    await expect(bookNowBtn).toBeVisible({ timeout: 5000 });
    await bookNowBtn.click();

    const dialog = page.locator('app-rr-new-booking-dialog, div[role="dialog"]').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });

    const vehicleSelect = dialog.locator('select[formControlName="vehicleRegNo"]');
    await expect(vehicleSelect).toHaveValue('AP-05-AA-1234');
  });
});
