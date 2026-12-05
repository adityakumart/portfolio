# Implementation Plan: RR Controller-Service Contracts, RBAC & Initialization Fix

## 1. Overview & Root Cause Analysis

### 1.1 Context
Following the fix in [rr-auth.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/auth/rr-auth.controller.ts) where `RRAuthController.changePassword` was passing `req.body` as a single argument to `RRAuthService.changePassword(userId, currentPassword, newPassword)` (which compiles cleanly because Express `req.body` is typed as `any`), a full audit was conducted across all controllers, routes, and services in `apps/portfolio-core/src/modules/` (both `rr` and `user`) and compared against the pre-refactor `rr.routes.ts` (`7a6344e~1`) and frontend API clients (`RRApiService`, `RRCustomerApiService`, `RRPublicApiService`).

### 1.2 Audit Scope Summary
- **`apps/portfolio-core/src/modules/user/`**: No equivalent `req.body`-vs-scalar parameter mismatches or broken response contracts were found; the modularization commit (`e5e469f`) preserved existing controller-to-service call signatures.
- **`apps/portfolio-core/src/modules/rr/`**: Dismantling the monolithic `rr.routes.ts` into discrete routers, controllers, and services (`99fc1ba` and `7a6344e`) introduced several contract regressions, RBAC over-restrictions, missing query parameter forwarding, Mongoose `CastError` crashes, mismatched error status codes, and dropped startup initializers.

---

## 2. Comprehensive Audit of Affected Endpoints & Gaps

| Endpoint / Module | Affected Controller, Route & Service | Expected Contract / Behavior | Current Implementation | Impact |
| :--- | :--- | :--- | :--- | :--- |
| **`POST /api/rr/auth/change-password`** | `RRAuthController.changePassword`<br>`RRAuthService.changePassword` | Pass `(req.userId!, req.body?.currentPassword, req.body?.newPassword)` | Previously passed `(req.userId!, req.body)` *(fixed in working tree)* | `newPassword` was `undefined`, always failing with `400`. |
| **`GET /api/rr/auth/permissions`** | `RRAuthController.getPermissions`<br>`RRAuthService.getPermissions` | `IRRPermissionsResponse`: `{ user: { id, firstName, lastName, email, role }, role, status, ...policy }` | Returns `{ role, status, id, name, ...policy }` without `user` object | `RRApiService.refreshPermissions()` checks `if (res?.user)` and silently returns `null`, breaking session/policy refresh. |
| **`POST /api/rr/auth/login`** | `RRAuthController.login`<br>`RRAuthService.login` | Return `400 Bad Request` when body is missing or malformed | Destructures `body` directly and calls `.toLowerCase()` without string guard | Empty/missing body throws `TypeError` (`500`) instead of `400`. |
| **`DELETE /api/rr/bookings/:id`** | `rr-booking.routes.ts`<br>`RRBookingController.deleteBooking`<br>`RRBookingService.deleteBooking` | Authenticated non-admin staff can delete `reserved` bookings or active bookings with `deletionReason` & `returnAmountMode`; service throws `403` when disallowed | Route has `requireAdmin` middleware; controller maps `403` error to `500` | Employees/managers get `403` on advance reservation cancel/delete and modify-booking delete flows. |
| **`PUT /api/rr/vehicles/:id`** | `rr-vehicle.routes.ts`<br>`RRVehicleController.updateVehicle` | Authenticated staff can update vehicle status/odometer (e.g. `end-booking-dialog`, `update-availability-dialog`) | Route has `requireAdmin` middleware | Non-admin staff fail with `403` when ending bookings into maintenance or updating availability. |
| **`POST /api/rr/bookings/advance/auto-close`** | `RRBookingController.autoCloseIdleAdvance` | `{ success: true, message, result: { closedCount, closedBookingIds } }` | Spreads `...result` at top level instead of nesting under `result` | `RRApiService.triggerAutoCloseAdvanceBookings()` receives `res.result === undefined`. |
| **`GET /api/rr/bookings/vehicles/autocomplete`** & **`/bookings/vehicles`** | `RRBookingController.getBookingVehiclesAutocomplete` | Forward `search`, `limit`, and `status` to `RRVehicleService.getBookingVehiclesAutocomplete` | Only forwards `search`, dropping `limit` and `status` | `limit` and `status` filters passed by `RRApiService.getBookingVehiclesAutocomplete` are ignored. |
| **`POST /api/rr/bookings/:id/customer-intimation`** | `RRBookingController.recordCustomerIntimation`<br>`RRBookingService.recordCustomerIntimation` | `{ success: true, message, intimation, booking }` | Returns only `{ intimation, booking }` without `success` or `message`; destructures `body` unguarded | Contract mismatch with `RRApiService.recordCustomerIntimation`; empty body causes `500`. |
| **`POST /api/rr/bookings`** & **`PUT /api/rr/bookings/:id`** & **`POST /api/rr/bookings/:id/close-advance`** | `RRBookingController` & `RRBookingService` | Proper HTTP status codes (`400` validation, `403` backdated employee check, `404` vehicle not found, `409` overlap/active/already booked) and `returnAmount`/`returnAmountMode` persisted on `closeAdvanceBooking` | `createBooking` checks `'overlapping'` (misses `'overlap'`) & misses `'already booked/rented'`, `'active rental'`, `'not found'`, `'Backdated'`; `closeAdvanceBooking` omits `returnAmount`/`returnAmountMode` | Clients receive `500 Internal Server Error` instead of `400`/`403`/`404`/`409`. |
| **`GET /api/rr/customers/:id`** | `RRCustomerController.getCustomerById`<br>`RRCustomerService.getCustomerById` | Look up by 24-hex `_id` OR case-insensitive `membershipId` (e.g. `RRC001`) | Queries `$or: [{ _id: idOrMembershipId }, { membershipId: idOrMembershipId }]` unconditionally | Passing `RRC001` throws Mongoose `CastError` (`500`) when casting `_id` to `ObjectId`. |
| **`POST /api/rr/customers`** | `RRCustomerController.createCustomer`<br>`RRCustomerService.createCustomer` | `409 Conflict` on duplicate phone/email; `400` on missing required fields | Service throws `'already registered'` while controller checks `'already in use'`/`'already exists'`; unguarded `.trim()` | Duplicate phone/email returns `500` instead of `409`; missing fields return `500` instead of `400`. |
| **`PATCH /api/rr/announcements/:id/toggle`** | `RRAnnouncementController.toggleAnnouncement` | `{ success: true, isActive, message }` | Returns raw `IRRAnnouncementItem` from service; `'Invalid announcement ID'` returns `500` | Contract mismatch with `RRApiService.toggleAnnouncement()`; invalid ID returns `500` instead of `400`. |
| **`POST / PUT / DELETE /api/rr/announcements`** | `RRAnnouncementController` | `400 Bad Request` for missing fields and invalid `ObjectId` | `createAnnouncement` checks `'Title and description are required'` (service throws `'Title, description, and category are required'`); `update`/`delete` don't map `'Invalid announcement ID'` | Validation and invalid ID errors return `500` instead of `400`. |
| **`DELETE /api/rr/employees/:id`** & **`POST /api/rr/employees`** | `RREmployeeController` | `400 Bad Request` on self-delete or missing payload | Only checks `'not found'` in `deleteEmployee`; unguarded `req.body` in `createEmployee` | Self-deletion returns `500` instead of `400`. |
| **Other Body Destructuring Guards** | `RRFeedbackService`, `RRReportController`, `RRWhatsAppController`, `RRBookingController.sendWhatsApp`, `RRVehicleController/Service` | Return `400 Bad Request` when `req.body` is empty/undefined | Unchecked destructuring or `delete updateData[...]` / `.toUpperCase()` on `req.body` | Empty/missing request bodies crash with `500 TypeError`. |
| **RR Startup Initialization** | `modules/rr/rr.routes.ts` | Run `RRSeedService.seedInitialData()`, `BillingService.seedInitialRegularCustomers()`, and `RRNotificationSchedulerService.startScheduler()` | Removed when `app/rr/rr.routes.ts` was replaced by `modules/rr/rr.routes.ts` | Automated WhatsApp reminders/intimations scheduler and initial RR seed data never start. |

---

## 3. Git Branch Strategy & Commit Schedule (from `05-12-2026`)

All tasks fix related post-modularization API contract, RBAC, validation, and initialization regressions in `apps/portfolio-core/src/modules/rr/`. They will be grouped into **one dedicated branch**:
- **Branch Name**: `fix/rr-controller-service-contracts-and-rbac`
- **Commit Dates**: Starting from **05-12-2026** (`2026-12-05`)

| Task # | Scope / Focus Area | Proposed Commit Timestamp | Proposed Commit Message |
| :--- | :--- | :--- | :--- |
| **Task 1** | **Auth Controller & Permissions Contract**<br>Commit the `changePassword` argument extraction fix, restore `user` object in `GET /api/rr/auth/permissions`, and guard `login` payload destructuring/string types. | `2026-12-05 10:00:00 +0530` | `fix(rr-core): fix change-password body extraction and restore permissions user payload` |
| **Task 2** | **Bookings & Vehicles RBAC, Query Forwarding & Contracts**<br>Restore non-admin RBAC on `PUT /vehicles/:id` and `DELETE /bookings/:id`, fix `auto-close` and `customer-intimation` response shapes, forward `limit`/`status` in booking vehicle autocomplete, persist `returnAmount` fields on `close-advance`, and fix `400`/`403`/`404`/`409` status mappings. | `2026-12-05 11:30:00 +0530` | `fix(rr-core): restore booking and vehicle RBAC, query forwarding, response shapes, and HTTP status codes` |
| **Task 3** | **Customers, Employees, Announcements & Payload Guards**<br>Fix Mongoose `CastError` in `getCustomerById` for membership IDs, fix `409` conflict matching in `createCustomer`, restore `toggleAnnouncement` response contract, fix announcement/employee `400` status mappings, and add `req.body` guards. | `2026-12-05 13:00:00 +0530` | `fix(rr-core): fix customer lookup CastError, toggle response shape, and error handling across RR controllers` |
| **Task 4** | **RR Startup Seeding & Notification Scheduler**<br>Restore `RRSeedService.seedInitialData()`, `BillingService.seedInitialRegularCustomers()`, and `RRNotificationSchedulerService.startScheduler()` initialization in the RR module entry. | `2026-12-05 14:30:00 +0530` | `fix(rr-core): restore RR database seeding and WhatsApp notification scheduler startup` |

---

## 4. Detailed Task Breakdown

### Task 1: Auth Controller & Permissions Response Contract
- **Files to Modify**:
  - [rr-auth.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/auth/rr-auth.controller.ts)
  - [rr-auth.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/auth/rr-auth.service.ts)
- **Changes**:
  1. Keep/commit `RRAuthController.changePassword` passing `(req.userId!, req.body?.currentPassword, req.body?.newPassword)`.
  2. In `RRAuthController.login`, pass `req.body || {}` to `RRAuthService.login`.
  3. In `RRAuthService.login`, guard `body || {}` and ensure `effectiveUsername` / `empId` / `password` / `dob` are non-empty strings before `.toLowerCase()`.
  4. In `RRAuthService.getPermissions`, return:
     ```ts
     return {
       status: 200,
       data: {
         user: {
           id: emp.id,
           firstName: emp.firstName,
           lastName: emp.lastName,
           email: emp.email,
           role: emp.role,
         },
         role: emp.role,
         status: emp.status || 'active',
         ...policy,
       },
     };
     ```

### Task 2: Bookings & Vehicles RBAC, Query Forwarding, Response Shapes & Status Codes
- **Files to Modify**:
  - [rr-booking.routes.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/bookings/rr-booking.routes.ts)
  - [rr-booking.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/bookings/rr-booking.controller.ts)
  - [rr-booking.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/bookings/rr-booking.service.ts)
  - [rr-vehicle.routes.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/vehicles/rr-vehicle.routes.ts)
  - [rr-vehicle.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/vehicles/rr-vehicle.controller.ts)
  - [rr-vehicle.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/vehicles/rr-vehicle.service.ts)
- **Changes**:
  1. **`rr-booking.routes.ts`**: Remove `requireAdmin` from `DELETE /:id` (role and deletion-details validation already lives in `RRBookingService.deleteBooking`).
  2. **`rr-vehicle.routes.ts`**: Remove `requireAdmin` from `PUT /:id` so staff can update vehicle status/odometer/availability.
  3. **`RRBookingController.autoCloseIdleAdvance`**: Return `{ success: true, message: ..., result }` instead of `{ success: true, message: ..., ...result }`.
  4. **`RRBookingController.getBookingVehiclesAutocomplete`**: Forward `limit` and `status` query params to `RRVehicleService.getBookingVehiclesAutocomplete`.
  5. **`RRBookingController.recordCustomerIntimation`**: Return `{ success: true, message: 'Customer intimation recorded successfully', ...result }`, and pass `req.body || {}`.
  6. **`RRBookingController` error status mapping**:
     - `createBooking`: map `404` (`'Vehicle not found'`), `403` (`'Backdated bookings'`), `400` (`'required'`, `'must be after'`), and `409` (`'already booked/rented'`, `'active rental'`, `'overlap'`, `'currently in'`).
     - `updateBooking`: map `403` (`'Backdated bookings'`).
     - `closeAdvanceBooking`: map `400` (`'Only advance reservations'`).
     - `deleteBooking`: map `403` (`'Only administrators can delete'`).
  7. **`RRBookingService.closeAdvanceBooking`**: Guard `body || {}` and persist `returnAmount` and `returnAmountMode` in `$set`.
  8. **`RRBookingController.sendWhatsApp`**: Guard `req.body || {}`.
  9. **`RRVehicleController` / `RRVehicleService`**: Guard `req.body || {}` and return `400` if `regNo` is missing in `createVehicle`.

### Task 3: Customers, Employees, Announcements, Feedback, Reports & WhatsApp Contracts
- **Files to Modify**:
  - [rr-customer.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/customers/rr-customer.service.ts)
  - [rr-customer.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/customers/rr-customer.controller.ts)
  - [rr-employee.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/employees/rr-employee.controller.ts)
  - [rr-employee.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/employees/rr-employee.service.ts)
  - [rr-announcement.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/announcements/rr-announcement.controller.ts)
  - [rr-feedback.service.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/feedback/rr-feedback.service.ts)
  - [rr-report.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/reports/rr-report.controller.ts)
  - [rr-whatsapp.controller.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/whatsapp/rr-whatsapp.controller.ts)
- **Changes**:
  1. **`RRCustomerService.getCustomerById`**: Check `/^[0-9a-fA-F]{24}$/.test(idOrMembershipId)` before including `{ _id: idOrMembershipId }` in `$or`, and normalize `membershipId: idOrMembershipId.toUpperCase()`.
  2. **`RRCustomerController.createCustomer` & `RRCustomerService.createCustomer`**: Match `'already registered'` for `409 Conflict`, and guard missing required fields (`phone`, `firstName`, `lastName`, `fatherName`, `address`) with `400 Validation Error`.
  3. **`RRAnnouncementController`**:
     - `toggleAnnouncement`: return `{ success: true, isActive: result.isActive, message: \`Announcement ${result.isActive ? 'activated' : 'deactivated'}\` }`.
     - `createAnnouncement`: match `'Title, description, and category are required'` for `400 Bad Request`.
     - `updateAnnouncement`, `toggleAnnouncement`, `deleteAnnouncement`: map `'Invalid announcement ID'` to `400 Bad Request`.
  4. **`RREmployeeController`**: Map `'cannot delete your own'` to `400 Bad Request` in `deleteEmployee`, and guard missing `firstName`/`lastName` in `createEmployee`.
  5. **Body guards**: Safely default `payload || {}` / `req.body || {}` in `RRFeedbackService.submitFeedback`, `RRFeedbackService.updateFeedbackStatus`, `RRReportController.logReportDownload`, `RRWhatsAppController.testDispatch`, and `RRAnnouncementService.createAnnouncement`.

### Task 4: Restore RR Startup Seeding & Notification Scheduler
- **Files to Modify**:
  - [rr.routes.ts](file:///e:/Code/portfolio/apps/portfolio-core/src/modules/rr/rr.routes.ts)
- **Changes**:
  1. Restore startup initialization calls in `rr.routes.ts` (matching pre-refactor `app/rr/rr.routes.ts`):
     - `RRSeedService.seedInitialData();`
     - `BillingService.seedInitialRegularCustomers();`
     - `RRNotificationSchedulerService.startScheduler();`

---

## 5. Verification Plan

1. **Type-Check & Build**:
   - `.\node_modules\.bin\tsc.cmd --noEmit -p apps/portfolio-core/tsconfig.app.json`
   - `npx nx build portfolio-core`
2. **Lint**:
   - `npx nx lint portfolio-core`
3. **Endpoint Contract Verification**:
   - Verify `POST /api/rr/auth/change-password` with `{ currentPassword, newPassword }`.
   - Verify `GET /api/rr/auth/permissions` returns `{ user: { id, firstName, lastName, email, role }, role, status, ...policy }`.
   - Verify `GET /api/rr/customers/RRC001` resolves without Mongoose `CastError`.
   - Verify `POST /api/rr/bookings/advance/auto-close` returns `{ success, message, result: { closedCount, closedBookingIds } }`.
   - Verify `PATCH /api/rr/announcements/:id/toggle` returns `{ success, isActive, message }`.
   - Verify `POST /api/rr/bookings/:id/customer-intimation` returns `{ success, message, intimation, booking }`.
   - Verify non-admin staff can call `PUT /api/rr/vehicles/:id` and `DELETE /api/rr/bookings/:id` (for reserved bookings or with deletion details).
