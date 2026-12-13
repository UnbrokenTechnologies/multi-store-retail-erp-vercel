# Payment Engine & Provider Integration Architecture

## 1. Supported Providers & Modes
The `@multi-store-retail-erp/payment-engine` package implements a provider-independent adapter layer (`PaymentProviderAdapter`) for:
- `razorpay`
- `phonepe`
- `paytm`
- `pinelabs`
- `worldline`
- `cashfree`
- `bharatpe`

Execution modes: `MOCK` (default), `SANDBOX`, and `LIVE`.  
`SANDBOX` and `LIVE` modes explicitly reject payment initiation if merchant credentials are not configured; no undocumented live endpoints are called or invented.

## 2. Hybrid Split Payments
- A single invoice can combine `cash`, `upi`, `debit_card`, `credit_card`, `wallet`, `bank_transfer`, `gift_voucher`, `store_credit`, `loyalty_points`, and `credit_sale`.
- `validateHybridPayments()` verifies every tender line in integer minor units (paise) and guarantees an invoice is never marked `paid` until the full required tender is confirmed.

## 3. Dynamic UPI QR & EDC Terminals
- **Dynamic UPI QR**: Generates an order-bound `upi://pay?...` payload with exact `am` (INR amount), `tr` (order reference), and expiration window. QR scans, screenshots, or manual UTRs are never accepted as proof of payment—confirmation requires signed webhook verification or verified provider status polling.
- **EDC Card Terminals**: Terminal adapters send amount/reference to counter-assigned terminals (`payment_terminals`) and store only authorization references (`external_ref`, masked last-4), never PIN, CVV, or full PAN.

## 4. Webhook Security & Mock Scenarios
- `POST /api/v1/webhooks/payments/:tenantId/:provider` verifies `x-webhook-signature` using constant-time HMAC-SHA256 (`timingSafeEqual`) and prevents replay via `unique(tenant_id, provider_id, event_ref)` in `payment_webhooks`.
- Supported mock test scenarios: `success`, `failed`, `pending`, `timeout`, `duplicate_webhook`, `invalid_webhook`, `partial_payment`, `refund`, `settlement`, and `reconciliation`.
