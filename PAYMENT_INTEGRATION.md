# Payment Gateway Integration (`PAYMENT_INTEGRATION.md`)

## Preserved Adapters (`@multi-store-retail-erp/payment-engine`)
- `razorpay`, `phonepe`, `paytm`, `pinelabs`, `worldline`, `cashfree`, `bharatpe`
- Supports `MOCK` (default), `SANDBOX`, and `LIVE` modes, cash, Dynamic UPI QR, debit/credit card EDC, split & hybrid tenders, refunds, settlements, and reconciliation.

## Serverless & Security Adaptations
- **Raw Body Signature Verification**: `apps/api/src/app.factory.ts` enables `rawBody: true`, and `WebhooksController` verifies HMAC-SHA256 against `req.rawBody` bytes.
- **Replay Protection**: `payment_webhooks` enforces `unique(tenant_id, provider_id, event_ref)` so duplicate webhooks return `{ ok: true, duplicate: true }` idempotently.
- **Rollback Safety**: Database rollbacks/reversals never auto-refund external real payments; non-cash payments generate explicit `nonCashSettlementWarnings` requiring verified provider reconciliation.
- **Static Outbound IP / Hardware Notes**: Some LIVE Indian payment gateways or bank IP-allowlist APIs require a fixed outbound IP (which Vercel Hobby/Cloudflare Free do not provide without an external NAT/static egress proxy or Mode B local office server with static broadband IP). Physical USB/TCP EDC terminals require local POS connectivity.
