import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_MANAGER_USER,
  MOCK_EMPLOYEE_USER,
  MOCK_ADMIN_VEHICLES,
  MOCK_STATS,
} from '../../../../rr-test.helper';

test.describe('RR Module - Dashboard Stats View Component', () => {
  test.describe('Overview Metrics & Accordion Expansion', () => {
    test.beforeEach(async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
      await page.goto('/user/rr/dashboard');
      await page.waitForLoadState('domcontentloaded');
      await expect(
        page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' }).locator('.text-3xl')
      ).toHaveText('4', { timeout: 15000 });
    });

    test('should render dashboard heading and telemetry metric cards', async ({ page }) => {
      await expect(page.getByRole('heading', { name: 'Overview Dashboard' })).toBeVisible();

      // Check Metric summary cards
      const totalFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' });
      const availableCard = page.locator('div[hlmCard]').filter({ hasText: 'Available' });
      const bookingsCard = page.locator('div[hlmCard]').filter({ hasText: 'Active Bookings' });
      const maintenanceCard = page.locator('div[hlmCard]').filter({ hasText: 'In Service' });

      await expect(totalFleetCard).toBeVisible();
      await expect(availableCard).toBeVisible();
      await expect(bookingsCard).toBeVisible();
      await expect(maintenanceCard).toBeVisible();

      // Verify counts
      await expect(totalFleetCard.locator('.text-3xl')).toHaveText('4');
      await expect(availableCard.locator('.text-3xl')).toHaveText('2');
      await expect(bookingsCard.locator('.text-3xl')).toHaveText('2');
      await expect(maintenanceCard.locator('.text-3xl')).toHaveText('1');
    });

    test('should expand accordion on metric card click and filter vehicles by seating capacity', async ({ page }) => {
      const totalFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' });

      // Click Total Fleet card to expand accordion
      await totalFleetCard.click();

      // Accordion banner appears
      const accordionHeader = page.locator('h3:has-text("Total Fleet Inventory")');
      await expect(accordionHeader).toBeVisible({ timeout: 5000 });

      // Check Seating capacity filter pills inside accordion
      const filterAll = page.getByRole('button', { name: /All \(/i });
      const filter5Seater = page.getByRole('button', { name: /5\s*Seater/i });
      const filter7Seater = page.getByRole('button', { name: /7\s*Seater/i });

      await expect(filterAll).toBeVisible();
      await expect(filter5Seater).toBeVisible();
      await expect(filter7Seater).toBeVisible();

      // Filter by 5-Seater: Dzire should be visible, Innova Crysta should be hidden
      await filter5Seater.click();
      await expect(page.getByText('Swift Dzire')).toBeVisible();
      await expect(page.getByText('Innova Crysta')).not.toBeVisible();

      // Filter by 7-Seater: Innova Crysta should be visible, Swift Dzire should be hidden
      await filter7Seater.click();
      await expect(page.getByText('Innova Crysta')).toBeVisible();
      await expect(page.getByText('Swift Dzire')).not.toBeVisible();

      // Close accordion using close button
      const closeAccordionBtn = page.getByRole('button', { name: /Collapse View/i });
      await closeAccordionBtn.click();
      await expect(accordionHeader).not.toBeVisible();
    });

    test('should expand Active Bookings category and show active customer journeys', async ({ page }) => {
      const bookingsCard = page.locator('div[hlmCard]').filter({ hasText: 'Active Bookings' });
      await bookingsCard.click();

      // Accordion banner for bookings
      await expect(page.getByText('Active Customer Bookings')).toBeVisible({ timeout: 5000 });

      // Active booking cards displayed
      await expect(page.getByText('Suresh Varma')).toBeVisible();
      await expect(page.getByText('Venkat Rao')).toBeVisible();
    });

    test('should expand In Service category and display Next Available by date in listed vehicle cards', async ({ page }) => {
      const maintenanceCard = page.locator('div[hlmCard]').filter({ hasText: 'In Service' });
      await maintenanceCard.click();

      // Accordion banner for Fleet In Service & Maintenance
      await expect(page.getByText('Fleet In Service & Maintenance')).toBeVisible({ timeout: 5000 });

      // Scorpio N is in maintenance with availableBy: 2026-10-25
      const scorpioCard = page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' }).first();
      await expect(scorpioCard).toBeVisible();
      await expect(scorpioCard.getByText('IN SERVICE')).toBeVisible();
      await expect(scorpioCard.getByText(/Next Available by/i)).toBeVisible();
      await expect(scorpioCard.getByText('25-10-2026')).toBeVisible();
    });

    test('should expand In-Contract category and display Next Available by date without Update action for employee', async ({ page }) => {
      const contractCard = page.locator('div[hlmCard]').filter({ hasText: 'In-Contract' });
      await contractCard.click();

      // Accordion banner for In-Contract Fleet
      await expect(page.getByText('In-Contract Fleet')).toBeVisible({ timeout: 5000 });

      // Honda City is in contract with availableBy: 2026-11-15
      const cityCard = page.locator('app-rr-vehicle-card', { hasText: 'Honda City' }).first();
      await expect(cityCard).toBeVisible();
      await expect(cityCard.getByText('IN CONTRACT')).toBeVisible();
      await expect(cityCard.getByText(/Next Available by/i)).toBeVisible();
      await expect(cityCard.getByText('15-11-2026')).toBeVisible();
      await expect(cityCard.getByRole('button', { name: 'Update Date', exact: true })).toHaveCount(0);
      await expect(cityCard.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0);
    });

    test('should hide Operational Audit Stream and Update actions from employee across In Service and Total Fleet', async ({ page }) => {
      await expect(page.getByText('Operational Audit Stream')).not.toBeVisible();

      const maintenanceCard = page.locator('div[hlmCard]').filter({ hasText: 'In Service' });
      await maintenanceCard.click();

      const scorpioCard = page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' }).first();
      await expect(scorpioCard.getByRole('button', { name: 'Update Date', exact: true })).toHaveCount(0);
      await expect(scorpioCard.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0);

      // Total Fleet: Available has Book Now + Reserve, Remaining has Reserve only
      const totalFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' });
      await totalFleetCard.click();

      const dzireCard = page.locator('app-rr-vehicle-card', { hasText: 'Swift Dzire' }).first();
      await expect(dzireCard.getByRole('button', { name: 'Book Now' }).first()).toBeAttached();
      await expect(dzireCard.getByRole('button', { name: 'Reserve' }).first()).toBeAttached();

      const fleetScorpioCard = page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' }).first();
      await expect(fleetScorpioCard.getByRole('button', { name: 'Reserve' }).first()).toBeAttached();
      await expect(fleetScorpioCard.getByRole('button', { name: 'Book Now' })).toHaveCount(0);
      await expect(fleetScorpioCard.getByRole('button', { name: 'Update Date', exact: true })).toHaveCount(0);
      await expect(fleetScorpioCard.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0);

      // Available: Book Now only (no Reserve)
      const availableCard = page.locator('div[hlmCard]').filter({ hasText: 'Ready to rent' });
      await availableCard.click();
      const availDzireCard = page.locator('app-rr-vehicle-card', { hasText: 'Swift Dzire' }).first();
      await expect(availDzireCard.getByRole('button', { name: 'Book Now' }).first()).toBeAttached();
      await expect(availDzireCard.getByRole('button', { name: 'Reserve' })).toHaveCount(0);

      // Active Bookings: Modify, Agreement, Remind Customer, End Booking
      const bookingsCard = page.locator('div[hlmCard]').filter({ hasText: 'On the road' });
      await bookingsCard.click();
      const activeCard = page.locator('div[hlmCard]').filter({ hasText: 'Suresh Varma' }).first();
      await expect(activeCard.getByRole('button', { name: 'Modify' }).first()).toBeAttached();
      await expect(activeCard.getByRole('button', { name: 'Agreement' }).first()).toBeAttached();
      await expect(activeCard.getByRole('button', { name: 'Remind Customer' }).first()).toBeAttached();
      await expect(activeCard.getByRole('button', { name: 'End Booking' }).first()).toBeAttached();

      // Pending Payments: Modify and Remind Payment only
      const paymentsCard = page.locator('div[hlmCard]').filter({ hasText: 'Outstanding dues' });
      await paymentsCard.click();
      const paymentCard = page.locator('div[hlmCard]').filter({ hasText: 'Suresh Varma' }).first();
      await expect(paymentCard.getByRole('button', { name: 'Modify' }).first()).toBeAttached();
      await expect(paymentCard.getByRole('button', { name: 'Remind Payment' }).first()).toBeAttached();
      await expect(paymentCard.getByRole('button', { name: 'Agreement' })).toHaveCount(0);
      await expect(paymentCard.getByRole('button', { name: 'End Booking' })).toHaveCount(0);
    });

    test('should allow Manager to Update availability date on In Service and In Contract cards, and Mark Available when date is today or earlier', async ({ page }) => {
      const today = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const todayDmy = `${pad(today.getDate())}-${pad(today.getMonth() + 1)}-${today.getFullYear()}`;
      const future = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
      const futureDmy = `${pad(future.getDate())}-${pad(future.getMonth() + 1)}-${future.getFullYear()}`;
      const futureIso = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`;

      let currentVehicles = MOCK_ADMIN_VEHICLES.map((v) =>
        v.regNo === 'AP-05-CC-9012' || v.regNo === 'AP-05-DD-3456'
          ? { ...v, availableBy: futureIso, nextAvailableDate: futureIso }
          : { ...v }
      );
      let currentStats = { ...MOCK_STATS };
      const putPayloads: { regNo: string; body: Record<string, unknown> }[] = [];

      await page.route('**/api/rr/vehicles**', async (route) => {
        const req = route.request();
        if (req.method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(currentVehicles),
          });
          return;
        }
        if (req.method() === 'PUT') {
          const regNo = req.url().split('/').pop() || '';
          const body = req.postDataJSON() as Record<string, unknown>;
          putPayloads.push({ regNo, body });
          currentVehicles = currentVehicles.map((v) =>
            v.regNo === regNo ? { ...v, ...body } : v
          );
          if (body['status'] === 'available') {
            currentStats = {
              ...currentStats,
              maintenance: regNo === 'AP-05-CC-9012' ? Math.max(0, currentStats.maintenance - 1) : currentStats.maintenance,
              contract: regNo === 'AP-05-DD-3456' ? Math.max(0, currentStats.contract - 1) : currentStats.contract,
              available: currentStats.available + 1,
            };
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(currentVehicles.find((v) => v.regNo === regNo)),
          });
          return;
        }
        await route.fallback();
      });

      await page.route('**/api/rr/dashboard/stats*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(currentStats),
        });
      });

      await injectRRSession(page, { user: MOCK_MANAGER_USER });
      await page.reload();
      await page.waitForLoadState('domcontentloaded');
      await expect(
        page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' }).locator('.text-3xl')
      ).toHaveText('4', { timeout: 15000 });

      // 1. Verify Total Fleet hides Update even for Manager
      const totalFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' });
      await totalFleetCard.click();
      const fleetScorpio = page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' }).first();
      await expect(fleetScorpio.getByRole('button', { name: 'Update Date', exact: true })).toHaveCount(0);
      await expect(fleetScorpio.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0);

      // 2. Verify In Contract exposes Update for Manager and persists new date
      const contractCard = page.locator('div[hlmCard]').filter({ hasText: 'In-Contract' });
      await contractCard.click();
      const cityCard = page.locator('app-rr-vehicle-card', { hasText: 'Honda City' }).first();
      await expect(cityCard.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
      await cityCard.getByRole('button', { name: 'Update', exact: true }).click();

      let dialog = page.locator('app-rr-update-availability-dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('In Contract')).toBeVisible();
      await dialog.getByRole('button', { name: 'Save Available Date' }).click();
      await expect(dialog).not.toBeVisible();
      expect(putPayloads[0]).toEqual({
        regNo: 'AP-05-DD-3456',
        body: {
          availableBy: futureIso,
          nextAvailableDate: futureIso,
        },
      });

      // 3. Verify In Service exposes Update for Manager and switches to Mark Available when date <= today
      const maintenanceCard = page.locator('div[hlmCard]').filter({ hasText: 'In Service' });
      await maintenanceCard.click();

      const scorpioCard = page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' }).first();
      await expect(scorpioCard).toBeVisible();
      await scorpioCard.getByRole('button', { name: 'Update', exact: true }).click();

      dialog = page.locator('app-rr-update-availability-dialog');
      await expect(dialog).toBeVisible();

      // Future date initially -> shows Save Available Date
      const saveBtn = dialog.getByRole('button', { name: 'Save Available Date' });
      await expect(saveBtn).toBeVisible();

      // Enter today's date -> switches to Mark Available
      const dateInput = dialog.locator('input[placeholder="DD-MM-YYYY"]');
      await dateInput.fill(todayDmy);
      await dateInput.blur();

      const markAvailableBtn = dialog.getByRole('button', { name: 'Mark Available' });
      await expect(markAvailableBtn).toBeVisible();
      await expect(dialog.getByText(/Selected date is today or earlier/i)).toBeVisible();

      // Switching back to future date restores Save Available Date
      await dateInput.fill(futureDmy);
      await dateInput.blur();
      await expect(dialog.getByRole('button', { name: 'Save Available Date' })).toBeVisible();

      // Enter today's date and submit Mark Available
      await dateInput.fill(todayDmy);
      await dateInput.blur();
      await dialog.getByRole('button', { name: 'Mark Available' }).click();

      await expect(dialog).not.toBeVisible();
      expect(putPayloads).toHaveLength(2);
      expect(putPayloads[1]).toEqual({
        regNo: 'AP-05-CC-9012',
        body: {
          status: 'available',
          availableBy: null,
          nextAvailableDate: null,
        },
      });

      // Vehicle removed from In Service section and count decremented
      await expect(maintenanceCard.locator('.text-3xl')).toHaveText('0');
      await expect(page.locator('app-rr-vehicle-card', { hasText: 'Scorpio N' })).toHaveCount(0);
    });
  });

  test.describe('Manager Overview Audit Stream', () => {
    test('should display Operational Audit Stream for manager role', async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_MANAGER_USER });
      await page.goto('/user/rr/dashboard');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.getByText('Operational Audit Stream')).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('link', { name: /Full Audit Console/i })).toBeVisible();
    });
  });

  test.describe('Advance Booking Vehicle Status Lifecycle', () => {
    test('should show AVAILABLE in Total Fleet and RESERVED in Reserved Fleet before pickup starts, and ACTIVE BOOKING once in_booking at pickup start', async ({ page }) => {
      const preStartVehicles = MOCK_ADMIN_VEHICLES.map((v) =>
        v.regNo === 'AP-05-AA-1234' ? { ...v, status: 'available' as const } : { ...v }
      );
      const futureReservation = {
        id: 'RRB-ADV-101',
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
        pickupDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16),
        durationDays: '1',
        durationHours: '0',
        returnDateTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 16),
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
        vehicles: preStartVehicles,
        bookings: [futureReservation],
        stats: { ...MOCK_STATS, reserved: 1 },
      });
      await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
      await page.goto('/user/rr/dashboard');
      await page.waitForLoadState('domcontentloaded');
      await expect(
        page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' }).locator('.text-3xl')
      ).toHaveText('4', { timeout: 15000 });

      // 1. Before pickup starts, vehicle remains AVAILABLE in Total Fleet
      const totalFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Total Fleet' });
      await totalFleetCard.click();
      const dzireFleetCard = page.locator('app-rr-vehicle-card', { hasText: 'Swift Dzire' }).first();
      await expect(dzireFleetCard.getByText('AVAILABLE', { exact: true })).toBeVisible();

      // 2. Reserved Fleet shows RESERVED badge (not ACTIVE BOOKING) and Modify, Book Now, Remind actions
      const reservedFleetCard = page.locator('div[hlmCard]').filter({ hasText: 'Reserved Fleet' });
      await reservedFleetCard.click();
      const dzireReservedCard = page.locator('app-rr-vehicle-card', { hasText: 'Swift Dzire' }).first();
      await expect(dzireReservedCard.getByText('RESERVED', { exact: true })).toBeVisible();
      const reservedActionsContainer = dzireReservedCard.locator('..');
      await expect(reservedActionsContainer.getByRole('button', { name: 'Modify' })).toBeVisible();
      await expect(reservedActionsContainer.getByRole('button', { name: 'Book Now' })).toBeVisible();
      await expect(reservedActionsContainer.getByRole('button', { name: /Remind/i })).toBeVisible();

      // 3. Once advance booking start date arrives, backend transitions vehicle to in_booking -> shows ACTIVE BOOKING
      const startedVehicles = preStartVehicles.map((v) =>
        v.regNo === 'AP-05-AA-1234'
          ? { ...v, status: 'in_booking' as const, bookingId: 'RRB-ADV-101' }
          : v
      );
      await page.route('**/api/rr/vehicles*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(startedVehicles),
        });
      });

      await totalFleetCard.click();
      await expect(dzireFleetCard.getByText('ACTIVE BOOKING')).toBeVisible();
    });
  });
});
