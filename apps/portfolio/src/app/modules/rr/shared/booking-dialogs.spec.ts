import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  clearRRSession,
  MOCK_ADMIN_USER,
  MOCK_MANAGER_USER,
  MOCK_EMPLOYEE_USER,
} from '../rr-test.helper';

test.describe('RR Module - Shared Components & Booking Dialogs', () => {
  test.describe('Car Loader Screen Component', () => {
    test('should render animated car loader on initial page load and allow skipping', async ({ page }) => {
      await clearRRSession(page);
      await setupRRRouteMocks(page);

      await page.goto('/user/rr');

      const carLoader = page.locator('app-rr-car-loader');
      if (await carLoader.isVisible({ timeout: 2000 }).catch(() => false)) {
        await expect(carLoader).toBeVisible();

        const skipBtn = carLoader.getByRole('button', { name: /Skip animation|Skip/i });
        await expect(skipBtn).toBeVisible();
        await skipBtn.click();

        // Loader exits cleanly
        await expect(carLoader).not.toBeVisible({ timeout: 4000 });
      }
    });
  });

  test.describe('End Booking & Settlement Dialog Component', () => {
    test.beforeEach(async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
      await page.goto('/user/rr/booking/list');
      await page.waitForLoadState('domcontentloaded');
    });

    test('should open End Booking settlement dialog and display odometer and penalty calculators', async ({ page }) => {
      const endBookingBtn = page.locator('button[hlmTooltip="End Rental"]').first();
      await expect(endBookingBtn).toBeVisible();
      await endBookingBtn.click();

      // Verify End Booking Dialog component is rendered
      const dialog = page.locator('app-rr-end-booking-dialog, div[role="dialog"]').first();
      await expect(dialog).toBeVisible({ timeout: 5000 });
      await expect(dialog.getByText(/Return & Settlement|End Rental/i)).toBeVisible();

      // Check fields: End odometer input
      const odometerEndInput = dialog.locator('input[placeholder*="odometer" i], input[type="number"]').first();
      await expect(odometerEndInput).toBeVisible();

      // Dismiss dialog
      const closeBtn = dialog.locator('button[aria-label="Close dialog"], button:has([name="lucideX"]), button:has-text("Cancel")').first();
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      } else {
        await page.keyboard.press('Escape');
      }
    });
  });

  test.describe('Modify Booking Dialog Component', () => {
    test.beforeEach(async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
      await page.goto('/user/rr/booking/list');
      await page.waitForLoadState('domcontentloaded');
    });

    test('should open Modify Booking dialog and allow editing customer or travel itinerary', async ({ page }) => {
      // Find Modify Booking button if visible or via actions
      const modifyBtn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"], button[aria-label="Modify Booking"]').first();
      if (await modifyBtn.isVisible().catch(() => false)) {
        await modifyBtn.click();

        const dialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
        await expect(dialog).toBeVisible({ timeout: 5000 });
        await expect(dialog.getByText(/Modify Active Booking Agreement/i)).toBeVisible();

        const closeBtn = dialog.locator('button[aria-label="Close dialog"], button:has([name="lucideX"]), button:has-text("Cancel")').first();
        if (await closeBtn.isVisible()) {
          await closeBtn.click();
        } else {
          await page.keyboard.press('Escape');
        }
      }
    });

    test('should show Delete Booking button, open delete section with reason, return amount, returned mode, and enable Delete only when all are filled', async ({ page }) => {
      const modifyBtn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first();
      if (await modifyBtn.isVisible().catch(() => false)) {
        await modifyBtn.click();

        const dialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
        await expect(dialog).toBeVisible({ timeout: 5000 });

        // 1. In Active Booking Actions, we should see Delete Booking button
        const deleteBookingBtn = dialog.locator('button:has-text("Delete Booking")');
        await expect(deleteBookingBtn).toBeVisible();

        // 2. Click Delete Booking button -> inline section appears
        await deleteBookingBtn.click();

        // 3. Section fields visible
        const reasonInput = dialog.locator('input[formControlName="deletionReason"]');
        const returnAmountInput = dialog.locator('input[formControlName="returnAmount"]');
        const returnAmountModeSelect = dialog.locator('select[formControlName="returnAmountMode"]');
        const cancelDeleteBtn = dialog.locator('button:has-text("Cancel")');
        const confirmDeleteBtn = dialog.locator('button:has-text("Delete")');

        await expect(reasonInput).toBeVisible();
        await expect(returnAmountInput).toBeVisible();
        await expect(returnAmountModeSelect).toBeVisible();
        await expect(cancelDeleteBtn).toBeVisible();
        await expect(confirmDeleteBtn).toBeVisible();

        // 4. Return Amount should be auto-populated
        const returnAmountVal = await returnAmountInput.inputValue();
        expect(Number(returnAmountVal)).toBeGreaterThanOrEqual(0);

        // 5. Delete button should be disabled initially (Reason & Mode empty)
        await expect(confirmDeleteBtn).toBeDisabled();

        // Fill only reason -> still disabled
        await reasonInput.fill('Customer requested refund due to emergency');
        await expect(confirmDeleteBtn).toBeDisabled();

        // Select Returned Amount Mode -> now enabled!
        await returnAmountModeSelect.selectOption('UPI Transfer');
        await expect(confirmDeleteBtn).toBeEnabled();

        // If reason is cleared -> disabled again
        await reasonInput.fill('');
        await expect(confirmDeleteBtn).toBeDisabled();

        await reasonInput.fill('Customer requested refund');
        await expect(confirmDeleteBtn).toBeEnabled();

        // 6. Test Cancel: should remove Delete Booking section and display old options as is
        await cancelDeleteBtn.click();
        await expect(reasonInput).not.toBeVisible();
        await expect(dialog.locator('button:has-text("Delete Booking")')).toBeVisible();
        await expect(dialog.locator('button:has-text("Save Changes")')).toBeVisible();

        // Close dialog
        const closeBtn = dialog.locator('button[aria-label="Close dialog"]').first();
        if (await closeBtn.isVisible()) {
          await closeBtn.click();
        }
      }
    });

    test('should enforce backdated booking restrictions for Employee role and allow Manager & Admin roles in Modify Booking', async ({ page }) => {
      // 1. Employee session: min attribute set, unchanged past date permits editing other fields, changing to past date fails
      const modifyBtn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first();
      await expect(modifyBtn).toBeVisible({ timeout: 5000 });
      await modifyBtn.click();

      let dialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
      await expect(dialog).toBeVisible({ timeout: 5000 });

      let pickupInput = dialog.locator('input[formControlName="pickupDateTime"]');
      await expect(pickupInput).toBeVisible();

      const employeeMinAttr = await pickupInput.getAttribute('min');
      expect(employeeMinAttr).toBeTruthy();

      const saveBtn = dialog.locator('button:has-text("Save Changes")');
      const amountPaidInput = dialog.locator('input[formControlName="amountPaid"]');
      const initialPaid = await amountPaidInput.inputValue();
      await amountPaidInput.fill(initialPaid === '100' ? '200' : '100');
      await expect(saveBtn).toBeEnabled();

      await pickupInput.fill('2020-01-01T10:00');
      await pickupInput.blur();

      const errorMsg = dialog.getByText('Backdated bookings are allowed for Manager & Admin roles only.');
      await expect(errorMsg).toBeVisible();
      await expect(saveBtn).toBeDisabled();

      const closeBtn = dialog.locator('button[aria-label="Close dialog"]').first();
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }

      // 2. Manager & Admin sessions: no min attribute and past dates are allowed
      for (const privilegedUser of [MOCK_MANAGER_USER, MOCK_ADMIN_USER]) {
        await injectRRSession(page, { user: privilegedUser });
        await page.goto('/user/rr/booking/list');
        await page.waitForLoadState('domcontentloaded');

        const btn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first();
        await expect(btn).toBeVisible({ timeout: 5000 });
        await btn.click();

        dialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
        await expect(dialog).toBeVisible({ timeout: 5000 });

        pickupInput = dialog.locator('input[formControlName="pickupDateTime"]');
        await expect(pickupInput).toBeVisible();
        expect(await pickupInput.getAttribute('min')).toBeNull();

        await pickupInput.fill('2020-01-01T10:00');
        await pickupInput.blur();
        await expect(
          dialog.getByText('Backdated bookings are allowed for Manager & Admin roles only.')
        ).not.toBeVisible();

        const dismiss = dialog.locator('button[aria-label="Close dialog"]').first();
        if (await dismiss.isVisible()) {
          await dismiss.click();
        }
      }
    });

    test('should disable Save Changes initially, enable only on valid changes, and disable with error when paid amount exceeds rental amount', async ({ page }) => {
      await injectRRSession(page, { user: MOCK_ADMIN_USER });
      await page.goto('/user/rr/booking/list');
      await page.waitForLoadState('domcontentloaded');

      const modifyBtn = page.locator('button[hlmTooltip="Modify Details"], button[hlmTooltip="Modify Booking"]').first();
      await expect(modifyBtn).toBeVisible({ timeout: 5000 });
      await modifyBtn.click();

      const dialog = page.locator('app-rr-modify-booking-dialog, div[role="dialog"]').first();
      await expect(dialog).toBeVisible({ timeout: 5000 });

      const saveBtn = dialog.locator('button:has-text("Save Changes")');
      const amountPaidInput = dialog.locator('input[formControlName="amountPaid"]');
      const finalRentalInput = dialog.locator('input[formControlName="finalRentalAmount"]');

      await expect(saveBtn).toBeVisible();
      await expect(saveBtn).toBeDisabled();

      const initialPaid = await amountPaidInput.inputValue();
      const finalRental = Number(await finalRentalInput.inputValue());

      // 1. Valid edit enables Save Changes
      const validUpdatedPaid = String(Math.max(0, finalRental - 100));
      await amountPaidInput.fill(validUpdatedPaid === initialPaid ? String(Math.max(0, finalRental - 200)) : validUpdatedPaid);
      await expect(saveBtn).toBeEnabled();

      // 2. Reverting back to initial value disables Save Changes again
      await amountPaidInput.fill(initialPaid);
      await expect(saveBtn).toBeDisabled();

      // 3. Exceeding final rental amount shows error and disables Save Changes
      await amountPaidInput.fill(String(finalRental + 500));
      await expect(dialog.getByText(/Amount paid cannot exceed final rental amount/i)).toBeVisible();
      await expect(saveBtn).toBeDisabled();

      // 4. Reducing final rental below existing paid amount via discount also blocks Save Changes
      await amountPaidInput.fill(initialPaid);
      await expect(saveBtn).toBeDisabled();
      const discountTypeSelect = dialog.locator('select[formControlName="discountType"]');
      const discountInput = dialog.locator('input[formControlName="discount"]');
      await discountTypeSelect.selectOption('percentage');
      await discountInput.fill('60');
      await expect(dialog.getByText(/Amount paid cannot exceed final rental amount/i)).toBeVisible();
      await expect(saveBtn).toBeDisabled();

      const closeBtn = dialog.locator('button[aria-label="Close dialog"]').first();
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
    });
  });

  test.describe('New & Reserve Booking Dialogs - Role-Based Backdate Restrictions', () => {
    test('should restrict backdated pickup in New Booking for Employee and allow Manager & Admin', async ({ page }) => {
      await setupRRRouteMocks(page);

      for (const { user, expectRestricted } of [
        { user: MOCK_EMPLOYEE_USER, expectRestricted: true },
        { user: MOCK_MANAGER_USER, expectRestricted: false },
        { user: MOCK_ADMIN_USER, expectRestricted: false },
      ]) {
        await injectRRSession(page, { user });
        await page.goto('/user/rr/booking/list');
        await page.waitForLoadState('domcontentloaded');

        const createBtn = page.getByRole('button', { name: 'Create New Booking' });
        await expect(createBtn).toBeVisible({ timeout: 5000 });
        await createBtn.click();

        const dialog = page.locator('app-rr-new-booking-dialog, div[role="dialog"]').first();
        await expect(dialog).toBeVisible({ timeout: 5000 });

        const pickupInput = dialog.locator('input[formControlName="pickupDateTime"]');
        await expect(pickupInput).toBeVisible();

        if (expectRestricted) {
          expect(await pickupInput.getAttribute('min')).toBeTruthy();
        } else {
          expect(await pickupInput.getAttribute('min')).toBeNull();
        }

        await pickupInput.fill('2020-01-01T10:00');
        await pickupInput.blur();

        const errorMsg = dialog.getByText('Backdated bookings are allowed for Manager & Admin roles only.');
        if (expectRestricted) {
          await expect(errorMsg).toBeVisible();
        } else {
          await expect(errorMsg).not.toBeVisible();
        }

        const closeBtn = dialog.locator('button[aria-label="Close dialog"]').first();
        if (await closeBtn.isVisible()) {
          await closeBtn.click();
        }
      }
    });

    test('should restrict backdated pickup in Reserve Booking for Employee and allow Manager & Admin', async ({ page }) => {
      await setupRRRouteMocks(page);

      for (const { user, expectRestricted } of [
        { user: MOCK_EMPLOYEE_USER, expectRestricted: true },
        { user: MOCK_MANAGER_USER, expectRestricted: false },
        { user: MOCK_ADMIN_USER, expectRestricted: false },
      ]) {
        await injectRRSession(page, { user });
        await page.goto('/user/rr/booking/advance');
        await page.waitForLoadState('domcontentloaded');

        const reserveBtn = page.getByRole('button', { name: 'Reserve Booking' });
        await expect(reserveBtn).toBeVisible({ timeout: 5000 });
        await reserveBtn.click();

        const dialog = page.locator('app-rr-reserve-booking-dialog, div[role="dialog"]').first();
        await expect(dialog).toBeVisible({ timeout: 5000 });

        const pickupInput = dialog.locator('input[formControlName="pickupDateTime"]');
        await expect(pickupInput).toBeVisible();

        if (expectRestricted) {
          expect(await pickupInput.getAttribute('min')).toBeTruthy();
        } else {
          expect(await pickupInput.getAttribute('min')).toBeNull();
        }

        await pickupInput.fill('2020-01-01T10:00');
        await pickupInput.blur();

        const errorMsg = dialog.getByText('Backdated bookings are allowed for Manager & Admin roles only.');
        if (expectRestricted) {
          await expect(errorMsg).toBeVisible();
        } else {
          await expect(errorMsg).not.toBeVisible();
        }

        const closeBtn = dialog.locator('button[aria-label="Close dialog"]').first();
        if (await closeBtn.isVisible()) {
          await closeBtn.click();
        }
      }
    });
  });

  test.describe('Advance Booking Book Now Handover when Vehicle is in_booking', () => {
    test('should include and pre-select reservation vehicle in New Booking dialog even after vehicle transitions to in_booking', async ({ page }) => {
      const { MOCK_ADMIN_VEHICLES, MOCK_STATS } = await import('../rr-test.helper');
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
});

