# Single Company, Multi-Store Retail ERP — REST API Reference

Base URL (Development): `http://localhost:4000/api/v1`  
Interactive Swagger/OpenAPI UI: `http://localhost:4000/api/docs`

All endpoints (except `/health`, `/auth/login`, `/auth/refresh`, `/auth/password-reset`, and signed `/webhooks/payments/:tenantId/:provider`) require a valid Supabase Auth Bearer JWT and enforce single-company binding, employee active status, RBAC permissions, store authorization, and billing counter authorization server-side.

> **Excluded SaaS Endpoints**: There is no `TenantsModule` or `SubscriptionsModule`, and `POST /companies` returns `403 Forbidden`.

## Implemented NestJS Modules (37)

| Module | Base Path | Key Endpoints |
|---|---|---|
| `HealthModule` | `/health` | `GET /health` |
| `AuthModule` | `/auth` | `POST /login`, `POST /refresh`, `GET /me`, `POST /logout`, `POST /password-reset` |
| `CompaniesModule` | `/companies` | `GET /companies`, `PATCH /companies/profile`, `PATCH /companies/:id`, `POST /companies/gst-registrations` |
| `StoresModule` | `/stores` | `GET/POST /stores`, `PATCH /stores/:id`, `GET/POST /stores/branches`, `GET/POST /stores/:locationId/catalog-overrides` |
| `WarehousesModule` | `/warehouses` | `GET /warehouses`, `POST /warehouses` |
| `RegistersModule` | `/registers` | `GET /registers`, `POST /registers`, `PATCH /registers/:id` |
| `EmployeesModule` | `/employees` | `GET /employees`, `POST /employees/invite`, `PATCH /employees/:id/status`, `POST /employees/:id/revoke-sessions`, `GET /employees/:id/logs` |
| `HrModule` | `/hr` | `GET/POST /hr/salary-structures`, `GET/POST /hr/attendance`, `GET/POST /hr/leaves`, `PATCH /hr/leaves/:id/decision`, `GET/POST /hr/advances`, `PATCH /hr/advances/:id/decision`, `POST /hr/payroll/calculate|run`, `PATCH /hr/payroll/:id/approve`, `GET /hr/payroll` |
| `RolesModule` | `/roles` | `GET /roles`, `POST /roles`, `PATCH /roles/:id/permissions` |
| `PermissionsModule` | `/permissions` | `GET /permissions/catalog`, `GET /permissions` |
| `CategoriesModule` | `/categories` | `GET /categories`, `POST /categories` |
| `BrandsModule` | `/brands` | `GET /brands`, `POST /brands` |
| `ProductsModule` | `/products` | `GET /products`, `POST /products`, `PATCH /products/:id/status` |
| `SuppliersModule` | `/suppliers` | `GET /suppliers`, `POST /suppliers` |
| `CustomersModule` | `/customers` | `GET /customers`, `POST /customers`, `GET /customers/:id/ledger`, `POST /customers/:id/loyalty` |
| `LoyaltyModule` | `/loyalty` | `GET /loyalty/customers/:customerId/ledger`, `POST /loyalty/points`, `POST /loyalty/store-credit` |
| `PurchasesModule` | `/purchases` | `GET/POST /purchases/orders`, `PATCH /purchases/orders/:id/approve`, `POST /purchases/grn`, `POST /purchases/returns` |
| `InventoryModule` | `/inventory` | `GET /inventory/balances`, `GET /inventory/movements`, `POST /inventory/movements` |
| `StockInwardModule` | `/stock-inward` | `GET /stock-inward`, `POST /stock-inward` |
| `StockOutwardModule` | `/stock-outward` | `GET /stock-outward`, `POST /stock-outward` |
| `StockTransferModule` | `/stock-transfers` | `GET/POST /stock-transfers`, `PATCH /:id/approve|reject|cancel`, `POST /:id/dispatch`, `POST /dispatch`, `POST /:id/receive` |
| `BillingModule` | `/pos` | `GET /pos/catalog`, `POST /pos/preview`, `GET/POST /pos/held-bills`, `GET /pos/cash-sessions`, `POST /pos/cash-sessions/open|movement|close` |
| `TaxModule` | `/tax` | `GET /tax/rates`, `POST /tax/rates`, `POST /tax/preview` |
| `SalesModule` | `/pos/invoices` | `GET /pos/invoices`, `GET /pos/invoices/:id`, `POST /pos/invoices` |
| `ReturnsModule` | `/returns` | `GET /returns`, `POST /returns` |
| `ExchangesModule` | `/exchanges` | `GET /exchanges`, `POST /exchanges` |
| `DiscountsModule` | `/discounts` | `GET /discounts`, `POST /discounts` |
| `PromotionsModule` | `/promotions` | `GET /promotions/offers`, `POST /promotions/offers`, `POST /promotions/evaluate` |
| `PaymentsModule` | `/payments` | `GET /payments/providers`, `POST /payments/orders`, `GET /payments/orders/:id` |
| `WebhooksModule` | `/webhooks/payments` | `POST /webhooks/payments/:tenantId/:provider` |
| `RefundsModule` | `/refunds` | `GET /refunds`, `POST /refunds` |
| `ReconciliationModule` | `/reconciliation` | `GET /reconciliation`, `POST /reconciliation` |
| `StockAuditModule` | `/stock-audit` | `GET/POST /stock-audit/sessions`, `POST /stock-audit/counts`, `POST /stock-audit/sessions/:id/submit|decision` |
| `ReportsModule` | `/reports` | `GET /reports/company-dashboard`, `GET /reports/sales|stock|audit|gst` |
| `DevicesModule` | `/devices` | `GET /devices`, `POST /devices`, `POST /devices/offline-session`, `PATCH /devices/:id/status` |
| `SynchronizationModule` | `/sync` | `GET /sync/conflicts`, `POST /sync/events`, `POST /sync/conflicts/:id/resolve` |
| `SettingsModule` | `/settings` | `GET /settings`, `POST /settings` |
| `ActivityLogsModule` | `/activity-logs` | `GET /activity-logs` |
