import { test, expect } from '@playwright/test';
import {
  setupRRRouteMocks,
  injectRRSession,
  MOCK_ADMIN_USER,
  MOCK_MANAGER_USER,
} from '../../../../rr-test.helper';

test.describe('RR Module - Staff Registry Employee List Component', () => {
  test.beforeEach(async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_ADMIN_USER });
    await page.goto('/user/rr/employee/list');
    await page.waitForLoadState('domcontentloaded');
  });

  test('should render staff registry header and register new employee button', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Staff Registry' })).toBeVisible({ timeout: 15000 });

    const registerBtn = page.getByRole('button', { name: 'Register New Employee' });
    await expect(registerBtn).toBeVisible();
  });

  test('should render staff table with employee ID, role badges, and contact details', async ({ page }) => {
    const table = page.locator('table[hlmTable]');
    await expect(table).toBeVisible({ timeout: 15000 });

    // Table columns
    await expect(table.getByRole('columnheader', { name: 'Employee ID' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Staff Full Name' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Assigned Role' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Contact Phone' })).toBeVisible();

    // Record 1: Admin Operator
    await expect(table.getByText('RRA001').first()).toBeVisible();
    await expect(table.getByText('Admin Operator').first()).toBeVisible();
    await expect(table.getByRole('cell', { name: /^admin$/i }).first()).toBeVisible();
    await expect(table.getByText('9800000001').first()).toBeVisible();

    // Record 2: Desk Agent
    await expect(table.getByText('RRA002').first()).toBeVisible();
    await expect(table.getByText('Desk Agent').first()).toBeVisible();
    await expect(table.getByRole('cell', { name: /^employee$/i }).first()).toBeVisible();
    await expect(table.getByText('9800000002').first()).toBeVisible();

    // Record 4: Operations Manager
    await expect(table.getByText('RRA004').first()).toBeVisible();
    await expect(table.getByText('Operations Manager').first()).toBeVisible();
    await expect(table.getByRole('cell', { name: /^manager$/i }).first()).toBeVisible();
    await expect(table.getByText('9800000004').first()).toBeVisible();

    // Admin sees all staff records including admin, manager, and employees
    await expect(page.getByText('Showing 4 of 4 employees')).toBeVisible();
  });

  test('should allow admin to select all roles including System Administrator in registration modal', async ({ page }) => {
    await page.getByRole('button', { name: 'Register New Employee' }).click();

    const dialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });

    const roleSelect = dialog.locator('select[formcontrolname="role"]');
    await expect(roleSelect.locator('option[value="employee"]')).toBeAttached();
    await expect(roleSelect.locator('option[value="manager"]')).toBeAttached();
    await expect(roleSelect.locator('option[value="admin"]')).toBeAttached();

    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  test('should open employee registration modal on clicking Register New Employee', async ({ page }) => {
    const registerBtn = page.getByRole('button', { name: 'Register New Employee' });
    await registerBtn.click();

    const dialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByRole('heading', { name: /Register Staff Member|New Employee/i })).toBeVisible();

    // Inputs in form
    await expect(dialog.locator('input[formcontrolname="id"]')).toBeVisible();
    await expect(dialog.locator('input[formcontrolname="firstName"]')).toBeVisible();
    await expect(dialog.locator('input[formcontrolname="lastName"]')).toBeVisible();

    // Hidden password input
    const hiddenPasswordInput = dialog.locator('input[formcontrolname="password"]');
    await expect(hiddenPasswordInput).toBeAttached();
    await expect(hiddenPasswordInput).toHaveAttribute('type', 'hidden');

    // Close modal
    const closeBtn = dialog.locator('button[aria-label="Close dialog"], button:has([name="lucideX"]), button:has-text("Cancel")').first();
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
  });

  test('should display status column with Active and Pending Activation badges and activate button', async ({ page }) => {
    const table = page.locator('table[hlmTable]');
    await expect(table.getByRole('columnheader', { name: 'Status' })).toBeVisible();

    // Verify Active badge for active employees
    await expect(table.locator('td.sm\\:table-cell').getByText('Active', { exact: true }).first()).toBeVisible();

    // Verify Pending Activation badge for new employee RRA003
    await expect(table.locator('td.sm\\:table-cell').getByText('Pending Activation', { exact: true }).first()).toBeVisible();

    // Verify Activate button is present
    const activateBtn = table.locator('button[hlmTooltip="Activate Staff Member"]').first();
    await expect(activateBtn).toBeVisible();
    await activateBtn.click();
  });

  test('should show Reset Password button in modify staff record modal', async ({ page }) => {
    const table = page.locator('table[hlmTable]');
    const editBtn = table.locator('button[hlmTooltip="Modify Staff Record"]').first();
    await editBtn.click();

    const dialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByRole('heading', { name: /Modify Staff Record/i })).toBeVisible();

    // Verify Reset Password button is visible
    const resetBtn = dialog.getByRole('button', { name: /Reset Password/i });
    await expect(resetBtn).toBeVisible();

    // Close modal
    const cancelBtn = dialog.getByRole('button', { name: 'Cancel' });
    await cancelBtn.click();
  });

  test('should display initial credential choice (DOB vs Temporary Password) and allow generating temporary password', async ({ page }) => {
    const registerBtn = page.getByRole('button', { name: 'Register New Employee' });
    await registerBtn.click();

    const dialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });

    // Initial Credential selection card must be visible
    await expect(dialog.getByText('Initial Credential for First Login')).toBeVisible();
    await expect(dialog.getByLabel('Date of Birth (DOB)')).toBeVisible();
    await expect(dialog.getByText('User logs in with their Date of Birth (YYYY-MM-DD).')).toBeVisible();
    await expect(dialog.getByLabel('Temporary Password')).toBeVisible();

    // Select Temporary Password option
    await dialog.getByLabel('Temporary Password').click();

    // Temporary password input and action buttons become visible
    const tempPassInput = dialog.locator('input[placeholder="Temporary password"]');
    await expect(tempPassInput).toBeVisible();
    await expect(dialog.locator('button[hlmTooltip="Generate Random Password"]')).toBeVisible();
    await expect(dialog.locator('button[hlmTooltip="Copy to Clipboard"]')).toBeVisible();

    // Password must be auto-generated
    const initialVal = await tempPassInput.inputValue();
    expect(initialVal.length).toBeGreaterThan(6);

    // Clicking generate updates the password
    await dialog.locator('button[hlmTooltip="Generate Random Password"]').click();
    const updatedVal = await tempPassInput.inputValue();
    expect(updatedVal.length).toBeGreaterThan(6);

    // Close modal
    const closeBtn = dialog.locator('button[aria-label="Close dialog"], button:has-text("Cancel")').first();
    await closeBtn.click();
  });

  test('should open interactive Reset Password dialog from modify modal, support DOB and temp password, and show credential on reset', async ({ page }) => {
    const table = page.locator('table[hlmTable]');
    const editBtn = table.locator('button[hlmTooltip="Modify Staff Record"]').first();
    await editBtn.click();

    const editDialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(editDialog).toBeVisible({ timeout: 5000 });

    const resetBtn = editDialog.getByRole('button', { name: /Reset Password/i });
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    // Interactive Reset Password modal must open
    const resetDialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').last();
    await expect(resetDialog.getByRole('heading', { name: 'Reset User Password' })).toBeVisible();
    await expect(resetDialog.getByText("Reset to User's Date of Birth (DOB)")).toBeVisible();
    await expect(resetDialog.getByText("Generate New Temporary Password")).toBeVisible();

    // Select temporary password option
    await resetDialog.getByLabel("Generate New Temporary Password").click();
    const tempPassInput = resetDialog.locator('input[placeholder="Temporary password"]');
    await expect(tempPassInput).toBeVisible();

    // Click confirm reset
    const confirmBtn = resetDialog.getByRole('button', { name: /Confirm & Reset Password/i });
    await confirmBtn.click();

    // Success view with temporary password and copy button appears
    await expect(resetDialog.getByText('Password Reset Completed')).toBeVisible();
    await expect(resetDialog.getByRole('button', { name: 'Done' })).toBeVisible();

    // Close reset dialog
    await resetDialog.getByRole('button', { name: 'Done' }).click();
  });

  test('should allow manager role to access Staff Registry, display only manager and employees, and exclude admin', async ({ page }) => {
    await setupRRRouteMocks(page);
    await injectRRSession(page, { user: MOCK_MANAGER_USER });
    await page.goto('/user/rr/employee/list');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'Staff Registry' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Register New Employee' })).toBeVisible();

    const table = page.locator('table[hlmTable]');
    await expect(table).toBeVisible({ timeout: 15000 });

    // Manager and employees must be visible
    await expect(table.getByText('RRA002').first()).toBeVisible();
    await expect(table.getByText('Desk Agent').first()).toBeVisible();
    await expect(table.getByText('RRA003').first()).toBeVisible();
    await expect(table.getByText('New Staff').first()).toBeVisible();
    await expect(table.getByText('RRA004').first()).toBeVisible();
    await expect(table.getByText('Operations Manager').first()).toBeVisible();

    // Admin must be excluded from manager view
    await expect(table.getByText('RRA001')).toHaveCount(0);
    await expect(table.getByText('Admin Operator')).toHaveCount(0);
    await expect(page.getByText('Showing 3 of 3 employees')).toBeVisible();

    // Role dropdown for manager must exclude System Administrator
    await page.getByRole('button', { name: 'Register New Employee' }).click();
    const dialog = page.locator('dialog, [role="dialog"], .fixed.inset-0.z-50').first();
    await expect(dialog).toBeVisible({ timeout: 5000 });

    const roleSelect = dialog.locator('select[formcontrolname="role"]');
    await expect(roleSelect.locator('option[value="employee"]')).toBeAttached();
    await expect(roleSelect.locator('option[value="manager"]')).toBeAttached();
    await expect(roleSelect.locator('option[value="admin"]')).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });
});
