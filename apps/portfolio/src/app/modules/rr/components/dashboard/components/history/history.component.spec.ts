import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_EMPLOYEE_USER,
  MOCK_MANAGER_USER,
  MOCK_ADMIN_USER,
} from '../../../../rr-test.helper';

test.describe('RR Module - Rental History Logs Component', () => {
  test.describe('Staff View', () => {
    test.beforeEach(async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_EMPLOYEE_USER });
      await page.goto('/user/rr/history');
      await page.waitForLoadState('domcontentloaded');
    });

    test('should render history logs header with staff view badge', async ({ page }) => {
      await expect(page.getByRole('heading', { name: 'Rental History Logs' })).toBeVisible();
      await expect(page.getByText('My Bookings & Settlements (Staff View)')).toBeVisible();
    });

    test('should render filter toolbar controls for searching past records', async ({ page }) => {
      await expect(page.getByText('Search & Filter Logs')).toBeVisible();

      // Vehicle & customer search inputs
      const vehicleInput = page.locator('input[placeholder*="Vehicle name, reg no"]');
      await expect(vehicleInput).toBeVisible();
    });

    test('should display bookings created, ended, or cancelled by the employee in historical logs', async ({ page }) => {
      await page.route('**/api/rr/bookings?*', async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            total: 3,
            page: 1,
            limit: 10,
            totalPages: 1,
            bookings: [
              {
                _id: 'emp-created-1',
                id: 'RRB301',
                vehicleRegNo: 'AP-05-AA-1234',
                vehicleName: 'Swift Dzire',
                vehicleManufacturer: 'Maruti Suzuki',
                renterFirstName: 'Suresh',
                renterSecondName: 'Varma',
                renterPhone: '9876543210',
                finalRentalAmount: '3000',
                amountPaid: '3000',
                pendingAmount: '0',
                status: 'completed',
                bookedBy: 'RRA002',
                bookedByName: 'Desk Agent',
                bookedByRole: 'employee',
                endedBy: 'RRA001',
                endedByName: 'Admin Operator',
                endedByRole: 'admin',
                createdAt: '2026-06-01T08:00:00.000Z',
              },
              {
                _id: 'emp-ended-2',
                id: 'RRB302',
                vehicleRegNo: 'AP-05-BB-5678',
                vehicleName: 'Innova Crysta',
                vehicleManufacturer: 'Toyota',
                renterFirstName: 'Venkat',
                renterSecondName: 'Rao',
                renterPhone: '9440123456',
                finalRentalAmount: '5500',
                amountPaid: '5500',
                pendingAmount: '0',
                status: 'completed',
                bookedBy: 'RRA001',
                bookedByName: 'Admin Operator',
                bookedByRole: 'admin',
                endedBy: 'RRA002',
                endedByName: 'Desk Agent',
                endedByRole: 'employee',
                createdAt: '2026-06-02T08:00:00.000Z',
              },
              {
                _id: 'emp-cancelled-3',
                id: 'RRB303',
                vehicleRegNo: 'AP-05-CC-9012',
                vehicleName: 'Scorpio N',
                vehicleManufacturer: 'Mahindra',
                renterFirstName: 'Karthik',
                renterSecondName: 'Naidu',
                renterPhone: '9123456780',
                finalRentalAmount: '4000',
                amountPaid: '1000',
                pendingAmount: '0',
                status: 'cancelled',
                isDeleted: true,
                deletionReason: 'Cancelled by staff on customer call',
                bookedBy: 'RRA001',
                bookedByName: 'Admin Operator',
                bookedByRole: 'admin',
                deletedBy: 'RRA002',
                deletedByName: 'Desk Agent',
                deletedByRole: 'employee',
                deletedAt: '2026-06-03T09:00:00.000Z',
                createdAt: '2026-06-03T08:00:00.000Z',
              },
            ],
          }),
        });
      });

      await page.goto('/user/rr/history');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.getByText('RRB301')).toBeVisible();
      await expect(page.getByText('RRB302')).toBeVisible();
      await expect(page.getByText('RRB303')).toBeVisible();
      await expect(page.getByText('Cancelled:').first()).toBeVisible();
      await expect(page.getByText('Cancelled by staff on customer call')).toBeVisible();
    });
  });

  test.describe('Admin View', () => {
    test('should render admin badge for complete historical fleet archive', async ({ page }) => {
      await setupRRRouteMocks(page);
      await injectRRSession(page, { user: MOCK_ADMIN_USER });
      await page.goto('/user/rr/history');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.getByText('All Records (Admin View)')).toBeVisible();
    });
  });

  test.describe('Manager View', () => {
    test('should render manager badge and display all completed, cancelled, and reserved historical logs across all staff roles', async ({ page }) => {
      await setupRRRouteMocks(page);
      await page.route('**/api/rr/bookings?*', async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            total: 3,
            page: 1,
            limit: 10,
            totalPages: 1,
            bookings: [
              {
                _id: 'hist-admin-1',
                id: 'RRB201',
                vehicleRegNo: 'AP-05-BB-5678',
                vehicleName: 'Innova Crysta',
                vehicleManufacturer: 'Toyota',
                renterFirstName: 'Venkat',
                renterSecondName: 'Rao',
                renterPhone: '9440123456',
                finalRentalAmount: '7500',
                amountPaid: '7500',
                pendingAmount: '0',
                status: 'completed',
                bookedBy: 'RRA001',
                bookedByName: 'Admin Operator',
                bookedByRole: 'admin',
                endedBy: 'RRA001',
                endedByName: 'Admin Operator',
                endedByRole: 'admin',
                createdAt: '2025-11-01T05:45:00.000Z',
              },
              {
                _id: 'hist-emp-2',
                id: 'RRB202',
                vehicleRegNo: 'AP-05-AA-1234',
                vehicleName: 'Swift Dzire',
                vehicleManufacturer: 'Maruti Suzuki',
                renterFirstName: 'Suresh',
                renterSecondName: 'Varma',
                renterPhone: '9876543210',
                finalRentalAmount: '3000',
                amountPaid: '1000',
                pendingAmount: '0',
                status: 'cancelled',
                isDeleted: true,
                deletionReason: 'Customer cancelled trip',
                bookedBy: 'RRA002',
                bookedByName: 'Desk Agent',
                bookedByRole: 'employee',
                deletedBy: 'RRA001',
                deletedByName: 'Admin Operator',
                deletedByRole: 'admin',
                createdAt: '2026-03-10T07:30:00.000Z',
              },
              {
                _id: 'hist-mgr-3',
                id: 'RRB203',
                vehicleRegNo: 'AP-05-CC-9012',
                vehicleName: 'Scorpio N',
                vehicleManufacturer: 'Mahindra',
                renterFirstName: 'Karthik',
                renterSecondName: 'Naidu',
                renterPhone: '9123456780',
                finalRentalAmount: '5000',
                amountPaid: '2000',
                pendingAmount: '3000',
                status: 'reserved',
                bookedBy: 'RRA004',
                bookedByName: 'Operations Manager',
                bookedByRole: 'manager',
                createdAt: '2026-09-12T08:00:00.000Z',
              },
            ],
          }),
        });
      });

      await injectRRSession(page, { user: MOCK_MANAGER_USER });
      await page.goto('/user/rr/history');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.getByText('All Records (Manager View)')).toBeVisible();
      await expect(page.getByText('RRB201')).toBeVisible();
      await expect(page.getByText('RRB202')).toBeVisible();
      await expect(page.getByText('RRB203')).toBeVisible();
      await expect(page.getByText('Admin Operator').first()).toBeVisible();
      await expect(page.getByText('Desk Agent').first()).toBeVisible();
      await expect(page.getByText('Operations Manager').first()).toBeVisible();
      await expect(page.getByText('Customer cancelled trip')).toBeVisible();
    });
  });
});
