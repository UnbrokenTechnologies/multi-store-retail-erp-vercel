# Smart Date-Wise Rollback & Transaction Reversal (`DATE_WISE_ROLLBACK.md`)

**Core Principle**: Never execute `DELETE FROM ... WHERE created_at >= ...`, never silently destroy valid subsequent transactions, never reuse issued GST invoice numbers, and never auto-refund external electronic payments on database rollback.

---

## 1. Asia/Kolkata Business Date Calculation

Implemented via [`getIstBusinessWindowUtc`](file:///D:/multi-store-retail-erp/packages/recovery-engine/src/index.ts#L54):
- Input `targetBusinessDate = "2026-12-12"` converts strictly in `UTC+05:30` (`Asia/Kolkata`):
  - Window Start: `2026-12-11T18:30:00.000Z` (`2026-12-12 00:00:00.000 IST`)
  - Window End: `2026-12-12T18:29:59.999Z` (`2026-12-12 23:59:59.999 IST`)
  - Target Closing Baseline: `2026-12-11` (`2026-12-11T18:29:59.999Z`)
- Subsequent transactions created on or after `2026-12-12T18:30:00.000Z` (`2026-12-13 IST`+) are counted in `preservedSubsequentInvoicesCount` and kept untouched.

---

## 2. Compensating Reversal Mechanics (`RecoveryService.executeRequest`)

When rolling back business date `2026-12-12`:
1. **Sales Invoices**:
   - Original `sales_invoices` row and GST `invoice_no` are preserved permanently; status transitions to `'reversed'`.
   - Issues an auditable compensating Credit Note (`credit_notes` with `CRN-REV-...` reference).
   - Restores store inventory atomically per line item via `InventoryService.applyMovement` using idempotency key `rev:<jobId>:inv:<invId>:item:<itemId>` and reason `'rollback_reversal'`.
2. **Standalone Inventory Movements**:
   - Non-sale movements in the window (inward/outward/adjustments not already `rev:`/`undo:`) create exact inverse `stock_movements` with reason `'rollback_reversal'`.
3. **Electronic Payments Safety**:
   - `nonCashSettlementWarnings` explicitly highlights every settled UPI / Card / Wallet payment (`razorpay`, `phonepe`, `paytm`, `pinelabs`, `worldline`, `cashfree`, `bharatpe`) in the preview and completion report.
   - Gateway refunds must be explicitly verified and executed through official provider workflows (`PaymentsModule` / `RefundsModule`); database rollback never fabricates gateway refunds.
4. **GST & Closed Financial Years**:
   - Requests touching `filedGstPeriods` or `closedFinancialYears` (`FY Apr-Mar`) block unless `allowClosedPeriodOverride` + dual-control approval are explicitly granted after accountant review.
