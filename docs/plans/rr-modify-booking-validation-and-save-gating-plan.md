# Implementation Plan: RR Modify Booking Paid Amount Validation & Save Button Gating

## 1. Overview & Objectives

This implementation plan addresses validation and save-button state behavior in the **Modify Active Booking Agreement** pop-up (`RRModifyBookingDialogComponent`) so that it matches the **New Booking** (`RRNewBookingDialogComponent`) paid-amount validation rules and enforces dirty/change gating on **Save Changes**.

> [!NOTE]
> **Dialog Target Note**: In the RR module, **Modify Active Booking Agreement** (`modify-booking-dialog`) is the pop-up containing `Total Rental Amount`, `Final Rental Amount`, `Amount Already Paid (Rs.)`, and the `Save Changes` button where excess paid amounts were previously allowed with a warning banner. (`update-availability-dialog` for `In Service / Maintenance` vehicles only edits the next available date and note, with no rental or paid amount fields.)
> If you also want the same `amountPaid <= finalRentalAmount` cap and edit-mode change gating applied to **Modify Advance Reservation** (`reserve-booking-dialog`), you can uncomment or add it to this plan before implementation.

### Requirements Covered
1. **Paid Amount Cap Validation (Matching New Booking)**:
   - Disallow `amountPaid` greater than `finalRentalAmount` using `Validators.max(finalRent)` (alongside `Validators.required` and `Validators.min(0)`).
   - Display inline destructive validation error messages under `Amount Already Paid (Rs.)` when invalid (including when `discount` or `duration` changes cause `amountPaid > finalRentalAmount`).
   - Clamp `pendingAmount` to `Math.max(0, finalRent - paid)` and remove the excess-advance-allowed warning block.
2. **Disable Save Button on Validation Error**:
   - Keep **Save Changes** disabled whenever `modifyBookingFormGroup.invalid` (e.g., when paid amount error or any other validation error is active).
3. **Enable Save Button Only When Changes Are Made**:
   - **Save Changes** must be **disabled initially** when the dialog opens.
   - Enable **Save Changes** only when at least one form value differs from the initial loaded state **and** the form is valid (`!modifyBookingFormGroup.invalid && hasFormChanges() && !isSubmitting()`).
   - If modified fields are reverted back to their initial values, **Save Changes** disables again.

---

## 2. Git Information, Branch Strategy & Commit Schedule (from Dec 4, 2026)

All related tasks are grouped into **one branch**, split into **3 sequential commits** starting from **04-12-2026** (`2026-12-04`):

- **Base Branch**: `fix/rr-api-contracts-pagination-and-activity-logs` (or current HEAD)
- **Feature / Fix Branch Name**: `fix/rr-modify-booking-validation-and-save-gating`

| Order | Task | Commit Timestamp | Commit Message |
| :--- | :--- | :--- | :--- |
| **Task 1** | Paid amount validation & error UI parity with New Booking | `2026-12-04 10:00:00 +0530` | `fix(rr): disallow paid amount exceeding final rental amount in modify booking dialog` |
| **Task 2** | Initial disable & change-detection gating for Save Changes | `2026-12-04 11:30:00 +0530` | `fix(rr): disable modify booking save button until form changes are made` |
| **Task 3** | E2E verification tests for validation & Save button gating | `2026-12-04 13:00:00 +0530` | `test(rr): add modify booking validation and save button gating e2e specs` |

---

## 3. Behavior Flow Diagram

```mermaid
flowchart TD
    A[Open Modify Booking Dialog] --> B[populateForm + initial recalculateModifyFinalAmount]
    B --> C[Capture initialFormSnapshot]
    C --> D[hasFormChanges = false -> Save Changes DISABLED]

    D --> E[User edits Duration / Discount / Paid Amount / Pickup]
    E --> F[recalculateModifyFinalAmount updates finalRent & Validators.max]
    F --> G{Form Valid?}
    G -->|No: e.g. amountPaid > finalRent| H[Show Destructive Error Message]
    H --> I[Save Changes DISABLED]
    G -->|Yes| J{Current Values != initialFormSnapshot?}
    J -->|No: reverted to initial| I
    J -->|Yes| K[Save Changes ENABLED]
```

---

## 4. Detailed Task Breakdown & Implementation Details

---

### Task 1: Paid Amount Validation & Error Display (Parity with New Booking)

- **Branch Name**: `fix/rr-modify-booking-validation-and-save-gating`
- **Commit Date**: `2026-12-04 10:00:00 +0530`
- **Commit Message**:
  ```text
  fix(rr): disallow paid amount exceeding final rental amount in modify booking dialog

  - Apply Validators.max(finalRent) to amountPaid during recalculation matching new-booking-dialog
  - Clamp pendingAmount to non-negative balance (Math.max(0, finalRent - paid))
  - Display inline validation errors for required, min, and max on amountPaid
  - Remove excess-advance warning banner and ensure Save Changes stays disabled on error
  ```
- **Files Touched**:
  - `apps/portfolio/src/app/modules/rr/shared/dialogs/modify-booking-dialog/modify-booking-dialog.component.ts`
  - `apps/portfolio/src/app/modules/rr/shared/dialogs/modify-booking-dialog/modify-booking-dialog.component.html`

- **Technical Changes**:
  1. In `modify-booking-dialog.component.ts` (`recalculateModifyFinalAmount`):
     - Read `paidVal = this.modifyBookingFormGroup.get('amountPaid')?.value` safely (`paidVal !== null && paidVal !== '' && !isNaN(Number(paidVal)) ? Number(paidVal) : 0`, matching `new-booking-dialog.component.ts`).
     - Clamp `pendingAmount` to `String(Math.max(0, finalRent - paid))`.
     - Update `paidCtrl` validators:
       ```typescript
       const paidCtrl = this.modifyBookingFormGroup.get('amountPaid');
       paidCtrl?.clearValidators();
       paidCtrl?.setValidators([
         Validators.required,
         Validators.min(0),
         Validators.max(finalRent),
       ]);
       paidCtrl?.updateValueAndValidity({ emitEvent: false });
       ```
     - Call `this.modifyBookingFormGroup.updateValueAndValidity({ emitEvent: false })` if needed so form-level `invalid` state reflects the updated control error immediately.
  2. In `modify-booking-dialog.component.html`:
     - Under the `Amount Already Paid (Rs.)` input, add the inline error block matching `new-booking-dialog.component.html` (triggered on `dirty || touched || hasError('max')` so both direct input and duration/discount reductions immediately surface the error):
       ```html
       @if (
         modifyBookingFormGroup.get('amountPaid')?.invalid &&
         (modifyBookingFormGroup.get('amountPaid')?.dirty ||
           modifyBookingFormGroup.get('amountPaid')?.touched ||
           modifyBookingFormGroup.get('amountPaid')?.hasError('max'))
       ) {
         @if (modifyBookingFormGroup.get('amountPaid')?.hasError('required')) {
           <span class="text-xs text-destructive">Amount paid is required (enter 0 if none).</span>
         } @else if (modifyBookingFormGroup.get('amountPaid')?.hasError('min')) {
           <span class="text-xs text-destructive">Must be at least 0.</span>
         } @else if (modifyBookingFormGroup.get('amountPaid')?.hasError('max')) {
           <span class="text-xs text-destructive">
             Amount paid cannot exceed final rental amount (₹{{ modifyBookingFormGroup.get('finalRentalAmount')?.value }}).
           </span>
         }
       }
       ```
     - Remove the amber `"Warning: Excess advance amount paid..."` block (`lines 114-119`) since excess payment is no longer permitted.

---

### Task 2: Disable Save Button Initially & Enable Only on Actual Changes

- **Branch Name**: `fix/rr-modify-booking-validation-and-save-gating`
- **Commit Date**: `2026-12-04 11:30:00 +0530`
- **Commit Message**:
  ```text
  fix(rr): disable modify booking save button until form changes are made

  - Capture normalized initial form snapshot after populating booking data
  - Track hasFormChanges signal via valueChanges and recalculation updates
  - Disable Save Changes button initially and when changes are reverted or form has errors
  - Guard submitModifyBooking against submitting when no changes exist
  ```
- **Files Touched**:
  - `apps/portfolio/src/app/modules/rr/shared/dialogs/modify-booking-dialog/modify-booking-dialog.component.ts`
  - `apps/portfolio/src/app/modules/rr/shared/dialogs/modify-booking-dialog/modify-booking-dialog.component.html`

- **Technical Changes**:
  1. In `modify-booking-dialog.component.ts`:
     - Add `private initialFormSnapshot = '';` and `hasFormChanges = signal(false);`.
     - Add a normalization helper `private getNormalizedFormSnapshot(): string` that reads `this.modifyBookingFormGroup.getRawValue()` and normalizes numeric/string fields consistently (e.g., `String(val ?? '')` so `'0'` vs `0` from `type="number"` inputs does not cause false-positive dirty states).
     - In `populateForm(booking)` (after `reset(...)` and `recalculateModifyFinalAmount()`):
       - Capture `this.initialFormSnapshot = this.getNormalizedFormSnapshot();`
       - Set `this.hasFormChanges.set(false);`
     - Subscribe to `this.modifyBookingFormGroup.valueChanges` (with `takeUntilDestroyed` or `DestroyRef`) and also call `this.syncFormChangesState()` at the end of `recalculateModifyFinalAmount()` (since `patchValue(..., { emitEvent: false })` updates derived fields):
       ```typescript
       private syncFormChangesState() {
         if (!this.initialFormSnapshot) {
           this.hasFormChanges.set(false);
           return;
         }
         this.hasFormChanges.set(
           this.getNormalizedFormSnapshot() !== this.initialFormSnapshot
         );
       }
       ```
     - Update `submitModifyBooking()` guard:
       ```typescript
       if (this.modifyBookingFormGroup.invalid || !this.hasFormChanges()) return;
       ```
  2. In `modify-booking-dialog.component.html`:
     - Update the **Save Changes** button `[disabled]` binding:
       ```html
       [disabled]="modifyBookingFormGroup.invalid || !hasFormChanges() || isSubmitting()"
       ```

---

### Task 3: Add E2E Tests for Paid Amount Validation & Save Button Gating

- **Branch Name**: `fix/rr-modify-booking-validation-and-save-gating`
- **Commit Date**: `2026-12-04 13:00:00 +0530`
- **Commit Message**:
  ```text
  test(rr): add modify booking validation and save button gating e2e specs

  - Verify Save Changes button is disabled when Modify Booking dialog first opens
  - Verify Save Changes enables on valid field edits and disables again when reverted
  - Verify entering amountPaid greater than finalRentalAmount displays error and disables Save Changes
  ```
- **Files Touched**:
  - `apps/portfolio/src/app/modules/rr/shared/booking-dialogs.spec.ts`

- **Technical Changes**:
  1. In `booking-dialogs.spec.ts` (inside the Modify Booking test suite):
     - Assert `Save Changes` button is `toBeDisabled()` right after opening the dialog.
     - Edit `amountPaid` (or `durationDays`) to a valid changed value -> assert `Save Changes` becomes `toBeEnabled()`.
     - Revert the field back to its initial value -> assert `Save Changes` returns to `toBeDisabled()`.
     - Enter `amountPaid` exceeding `finalRentalAmount` -> assert destructive error text (`cannot exceed final rental amount`) is visible and `Save Changes` is `toBeDisabled()`.

---

## 5. Optional Scope Extension (For Review Before Implementation)

- **`reserve-booking-dialog`** (`Modify Advance Reservation` / `Reserve Booking Desk`):
  - Currently also lacks `Validators.max(finalRent)` on `amountPaid` and change gating on `Update Reservation` in edit mode.
  - If you want this included in the same branch as **Task 4 (`2026-12-04 14:30:00 +0530`)**, add a note here when modifying this plan.

---

## 6. Verification Plan

1. **Typecheck**:
   - Run `npx nx typecheck portfolio` to confirm zero TypeScript or Angular template compilation errors.
2. **Playwright E2E Specs**:
   - Run `npx playwright test apps/portfolio/src/app/modules/rr/shared/booking-dialogs.spec.ts` (or the project's Playwright runner) to confirm all dialog tests pass.
3. **Git History Check**:
   - Verify single branch `fix/rr-modify-booking-validation-and-save-gating` with commits dated from `2026-12-04` using `git log --format="%h %ad %s" --date=iso`.
