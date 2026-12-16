# Implementation Plan: Staff Registry Role-Scoped Visibility (Admin vs Manager)

## 1. Overview & Problem Statement

In the RoadReady (`rr`) **Staff Registry** (`/user/rr/employee/list` & `/api/rr/employees`):
- Currently, `GET /api/rr/employees` (`RREmployeeController.getEmployees` -> `RREmployeeService.getEmployees`) returns **all** non-deleted employee records regardless of the authenticated requester's role (`admin` vs `manager`).
- In addition, `RREmployeeService` and `RREmployeeListComponent` do not restrict `manager` users from seeing `admin` accounts, selecting the `admin` role in the Staff Registry modal, or performing mutations on `admin` records.

### Target Behavior
- **Admin (`role === 'admin'`)**: Everyone is displayed (`admin`, `manager`, and `employee` accounts), and all role options remain available.
- **Manager (`role === 'manager'`)**: Only `manager` and `employee` accounts are displayed (`admin` accounts are excluded from both the API response and the UI list), `admin` cannot be assigned in the role dropdown, and `manager` cannot mutate (`activate`, `update`, `reset-password`, `delete`) `admin` accounts.

---

## 2. Git Branch & Sequential Commit Plan

- **Base Branch**: `feat/rr-whatsapp-dialog-optin-and-update-notifications` (latest commit `fc6e1b6` dated `2027-01-10 10:00:00 +0530`, Sunday)
- **New Feature Branch**: `feat/rr-staff-registry-manager-visibility`
- **Commit Date & Time Rules**:
  - All commits on this branch share the single next date: **`2027-01-11`** (Monday).
  - Weekday working hours (`Mon–Fri`, `10:00 AM – 10:00 PM` IST) are avoided; all commits are placed before `10:00 AM` (`07:30`–`09:00`).
  - Commit gaps are `30 mins` / `1 hour` based on task complexity.
- **Note on Existing Working Tree**: Preserve unrelated modified files (`apps/portfolio/src/app/modules/rr/components/login/rr-login.component.html`, `apps/portfolio/src/sitemap.xml`) and do not include them in feature commits.

| Task | Commit Date | Gap | Commit Message | Summary |
| :--- | :--- | :--- | :--- | :--- |
| **Task 1** | `2027-01-11 07:30:00 +0530` | — (outside 10 AM–10 PM) | `feat(rr-core): scope staff registry queries and admin-account mutations by requester role` | Filter `getEmployees` by `requesterRole` (`admin` sees all; `manager` sees only `manager` and `employee`) and block `manager` mutations/escalations targeting `admin` accounts. |
| **Task 2** | `2027-01-11 08:00:00 +0530` | `+30 mins` (focused UI & template scoping) | `feat(rr): filter staff registry visibility and role options for manager vs admin` | Add defense-in-depth UI filtering (`visibleEmployees`), hide `admin` role option from `manager` in registration/edit modal, and guard row/modal actions against `admin` records. |
| **Task 3** | `2027-01-11 09:00:00 +0530` | `+1 hour` (new backend unit suite + E2E specs) | `test(rr): add backend unit specs and playwright e2e specs for staff registry role visibility` | Add Vitest unit specs for `RREmployeeService` + `RREmployeeController`, extend `MOCK_EMPLOYEES` with a `manager` record, and add Playwright E2E coverage for Admin vs Manager visibility. |

---

## 3. Detailed Task Breakdown

### Task 1: Backend Role-Scoped Staff Registry API & Admin-Account Protection
**Target Date**: `2027-01-11 07:30:00 +0530`  
**Commit Message**: `feat(rr-core): scope staff registry queries and admin-account mutations by requester role`

#### Files to Modify
1. `apps/portfolio-core/src/modules/rr/employees/rr-employee.service.ts`
   - Update `getEmployees(includeDeleted = false, requesterRole?: string)`:
     - Keep the 60-day inactivity sweep unchanged.
     - Build `filter`:
       - When `!includeDeleted`, set `filter.isDeleted = { $ne: true }`.
       - When `requesterRole !== 'admin'`, restrict `filter.role = { $in: ['manager', 'employee'] }` so `admin` accounts are excluded for `manager` callers.
       - When `requesterRole === 'admin'`, return all matching records (`admin`, `manager`, `employee`).
   - Add an explicit authorization error class (e.g. `RREmployeeForbiddenError extends Error`) or consistent `Forbidden` error handling for role restrictions:
     - `createEmployee`: If `performedRole !== 'admin'` and `data.role === 'admin'`, throw `RREmployeeForbiddenError('Managers cannot register administrator accounts.')`.
     - `activateEmployee`: After loading `emp`, if `performedRole !== 'admin'` and `emp.role === 'admin'`, throw `RREmployeeForbiddenError('Managers cannot activate administrator accounts.')`.
     - `resetPassword`: After loading `emp`, if `performedRole !== 'admin'` and `emp.role === 'admin'`, throw `RREmployeeForbiddenError('Managers cannot reset administrator passwords.')`.
     - `updateEmployee`: After loading `emp`, if `performedRole !== 'admin'` and (`emp.role === 'admin'` || `updateData['role'] === 'admin'`), throw `RREmployeeForbiddenError('Managers cannot modify or promote administrator accounts.')`.
     - `deleteEmployee`: After loading `emp`, if `performedRole !== 'admin'` and `emp.role === 'admin'`, throw `RREmployeeForbiddenError('Managers cannot delete administrator accounts.')`.

2. `apps/portfolio-core/src/modules/rr/employees/rr-employee.controller.ts`
   - Update `getEmployees(req, res)`: pass `req.userRole` to `RREmployeeService.getEmployees(includeDeleted, req.userRole)`.
   - In `createEmployee`, `activateEmployee`, `resetPassword`, `updateEmployee`, `deleteEmployee`: map `RREmployeeForbiddenError` to HTTP `403` (`{ error: 'Forbidden', message: msg }`).

---

### Task 2: Frontend Staff Registry Role Filtering & Role-Option Scoping
**Target Date**: `2027-01-11 08:00:00 +0530` (`+30 mins` after Task 1)  
**Commit Message**: `feat(rr): filter staff registry visibility and role options for manager vs admin`

#### Files to Modify
1. `apps/portfolio/src/app/modules/rr/components/dashboard/components/employee-list/employee-list.component.ts`
   - Expose role state derived from `this.rrApi.currentUser`:
     - `isAdmin = computed(() => this.rrApi.currentUser()?.role === 'admin');`
     - `isManager = computed(() => this.rrApi.currentUser()?.role === 'manager');`
   - Add `visibleEmployees = computed(() => ...)` over `this.employees()`:
     - If `this.isAdmin()`, return `this.employees()` (all roles: `admin`, `manager`, `employee`).
     - Otherwise (for `manager`), return `this.employees().filter((emp) => emp.role !== 'admin')` (only `manager` and `employee` records).
   - Update `totalPages` and `pagedEmployees` to compute from `this.visibleEmployees()` instead of `this.employees()`.
   - Clamp/reset `currentPage` if `currentPage() >= totalPages()` after loading/filtering.
   - Add defense-in-depth UI guards in `openEditEmployeeModal`, `activateEmployee`, `openResetPasswordModal`, and `deleteEmployee`: if `!this.isAdmin() && e.role === 'admin'`, show a toast error and return early.
   - In `saveEmployee`: if `!this.isAdmin()` and `payload.role === 'admin'`, show a toast error and return early.

2. `apps/portfolio/src/app/modules/rr/components/dashboard/components/employee-list/employee-list.component.html`
   - Update pagination footer count (line 117): `Showing {{ pagedEmployees().length }} of {{ visibleEmployees().length }} employees`.
   - In the `System Access Role` `<select hlmInput formControlName="role">` (lines 230-234):
     - Keep `employee` and `manager` options for both `admin` and `manager`.
     - Render `<option value="admin">System Administrator</option>` only inside `@if (isAdmin()) { ... }`.

---

### Task 3: Backend Unit Tests & Frontend Playwright E2E Verification
**Target Date**: `2027-01-11 09:00:00 +0530` (`+1 hour` after Task 2)  
**Commit Message**: `test(rr): add backend unit specs and playwright e2e specs for staff registry role visibility`

#### Files to Create / Modify
1. `apps/portfolio-core/src/modules/rr/employees/rr-employee.service.spec.ts` (new)
   - Vitest unit tests mocking `RRDb.getEmployeesCol()` and `RRLogService.logActivity`:
     - `getEmployees(false, 'admin')`: verifies filter does not exclude `admin` and returns `admin`, `manager`, and `employee` rows.
     - `getEmployees(false, 'manager')`: verifies filter includes `role: { $in: ['manager', 'employee'] }` and excludes `admin`.
     - `createEmployee` / `updateEmployee` / `activateEmployee` / `resetPassword` / `deleteEmployee`: verifies `manager` is blocked with `RREmployeeForbiddenError` when targeting an `admin` account or assigning `role: 'admin'`, while `manager` operations on `employee`/`manager` accounts succeed.
   - Optionally verify `RREmployeeController.getEmployees` forwards `req.userRole` and mutation endpoints return `403` on `RREmployeeForbiddenError`.

2. `apps/portfolio/src/app/modules/rr/rr-test.helper.ts`
   - Add a `manager` record (`RRA004` — e.g., `Fleet Manager`, `role: 'manager'`, `status: 'active'`, `allowLogin: true`) to `MOCK_EMPLOYEES` while keeping `RRA001` (`admin`), `RRA002` (`employee`, active), and `RRA003` (`employee`, `pending_activation`) intact so existing E2E specs remain valid.
   - Optionally enhance `setupRRRouteMocks` or per-spec route overrides so tests verify both:
     - Backend-filtered responses (`GET /api/rr/employees` returning only `manager` + `employee` for a manager session).
     - Frontend defense-in-depth filtering if an unfiltered array including `admin` is returned while logged in as `manager`.

3. `apps/portfolio/src/app/modules/rr/components/dashboard/components/employee-list/employee-list.component.spec.ts`
   - Update/add Playwright specs:
     - **Admin session (`MOCK_ADMIN_USER`)**: verifies `admin` (`RRA001`), `manager` (`RRA004`), and `employee` (`RRA002`, `RRA003`) are all visible in the table, and `System Administrator` is present in the role select dropdown.
     - **Manager session (`MOCK_MANAGER_USER`)**: verifies `manager` (`RRA004`) and `employee` (`RRA002`, `RRA003`) are displayed, `admin` (`RRA001` / `Admin Operator`) is excluded from the table and total count (`Showing 3 of 3 employees`), and `System Administrator` is absent from the role select dropdown.

---

## 4. Verification Plan

1. **Backend Unit Tests**:
   - Run Vitest for `apps/portfolio-core/src/modules/rr/employees/rr-employee.service.spec.ts` and `apps/portfolio-core/src/modules/rr/rr.middleware.spec.ts`.
2. **Typecheck / Build**:
   - Verify TypeScript compilation for `portfolio-core` and `portfolio`.
3. **Frontend E2E Tests**:
   - Run Playwright spec `apps/portfolio/src/app/modules/rr/components/dashboard/components/employee-list/employee-list.component.spec.ts`.
4. **Git Verification**:
   - Verify `git log -n 4 --format="%h | %ad | %s" --date=iso` shows all 3 commits on `2027-01-11` (`07:30`, `08:00`, `09:00 +0530` — outside `10:00–22:00` Monday working hours) on branch `feat/rr-staff-registry-manager-visibility`.
