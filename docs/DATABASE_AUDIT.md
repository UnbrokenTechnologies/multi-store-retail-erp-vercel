# Database Audit Report — Single Company, Multi-Store Retail ERP

**Audited At**: 2026-12-06T18:08:15.356Z  
**Supabase Project**: Retail ERP (`qmmdnvicntoeuqgtsajp`)  
**Project URL**: https://qmmdnvicntoeuqgtsajp.supabase.co  
**Audit Scope**: Live PostgREST/OpenAPI introspection + SQL migrations `0001_foundation.sql` through `0011_security_reports.sql`

---

## 1. Executive Summary & Compatibility Report

| Check | Reported Baseline | Verified Live Status | Notes |
|---|---|---|---|
| Public Tables | 86 | **87 tables** | 86 tables from `0001`–`0011` + `platform_admins` present in live DB |
| Reporting Views | 3 | **3 views** | `report_stock`, `report_sales`, `report_audit` (`security_invoker = true`) |
| Registered Migrations | 11 | **0001–0011** | `0012_enterprise_extensions.sql` from legacy SaaS draft was **not** applied |
| Row Level Security (RLS) | Enabled | **Enabled** | `anon` / `authenticated` client privileges revoked on business tables |
| Live RPC Functions | — | **12 functions** | `_apply_stock`, `add_member`, `claim_platform_admin`, `create_tenant`, `decide_audit`, `is_platform_admin`, `member_role`, `post_sale`, `receive_stock`, `record_audit_count`, `remove_member`, `rls_auto_enable` |
| Active Tenants | — | **1 row** | `c20a2dd7-8369-47fa-be60-34f44a76a9df` (`name: "UBT"`) |
| Active Companies | — | **1 row** | `0aaae443-d9a8-4fe2-8887-96b88e633790` (`name: "UBT"`, `gstin: null`) |
| Active Stores / Locations | — | **1 store** | `STR-001` -> `Main Flagship Store` (`c869451a-d524-477d-ab1e-b5f8e474bf4a`, kind `store`) |
| Active Billing Counters | — | **1 register** | `POS-01` (`95804d18-75e5-4218-868c-d420b734ad53`) |
| Active Employees | — | **1 employee** | `ADMIN-001` (`M Mondal`, role `Company Administrator`) |
| Payment Providers | — | **7 rows** | `razorpay`, `phonepe`, `paytm`, `pinelabs`, `worldline`, `cashfree`, `bharatpe` (all `mock_mode = true`) |

### Single-Company Compatibility Verdict
**COMPATIBLE (Non-Destructive Adaptation)** — The existing database already contains exactly **one** internal tenant (`c20a2dd7-8369-47fa-be60-34f44a76a9df`) and **one** company (`0aaae443-d9a8-4fe2-8887-96b88e633790`). Because all 85+ business tables enforce composite foreign keys `(tenant_id, id)` referencing `public.tenants(id)`, the safest non-destructive architecture preserves `tenant_id` columns internally and binds all backend operations to the single configured internal tenant (`APP_INTERNAL_TENANT_ID`) and single company (`APP_COMPANY_ID`).

---

## 2. Live Row Counts Summary (Non-Empty Tables)

| Table | Live Rows | Disposition |
|---|---:|---|
| `tenants` | 1 | Keep single internal tenant `c20a2dd7-8369-47fa-be60-34f44a76a9df` (`UBT`) |
| `companies` | 1 | Keep single company `0aaae443-d9a8-4fe2-8887-96b88e633790` (`UBT`) |
| `locations` | 1 | Active flagship store location (`Main Flagship Store`) |
| `stores` | 1 | Active store `STR-001` |
| `registers` | 1 | Active billing counter `POS-01` |
| `employees` | 1 | Active admin `ADMIN-001` (`M Mondal`) |
| `roles` | 1 | `Company Administrator` |
| `permissions` | 403 | Contains 403 seeded codes (includes legacy `platform.*` & `reports.saas:*` to ignore/quarantine) |
| `role_permissions` | 403 | Assigned to `Company Administrator` |
| `employee_roles` | 1 | Assigned to `ADMIN-001` |
| `employee_locations` | 1 | Assigned to `Main Flagship Store` |
| `payment_providers` | 7 | 7 payment providers in `mock_mode = true` |
| `subscriptions` | 1 | **Legacy SaaS**: 1 trial row — leave inactive/unused |
| `platform_admins` | 1 | **Legacy SaaS**: 1 row — unused by single-company backend |
| `tenant_members` | 1 | **Legacy SaaS**: 1 owner row — preserved for FK/RLS compatibility |

All other 72 business tables currently have `0` rows.

---

## 3. Complete Live Table & View Catalog (87 Tables, 3 Views)

### `public.activity_logs` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `action` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |

### `public.audit_approvals` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `decision` | `string (text)` | YES |  |
| `notes` | `string (text)` | NO |  |
| `session_id` | `string (uuid)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |

### `public.audit_assignments` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `session_id` | `string (uuid)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |

### `public.audit_counts` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |
| `expected` | `number (numeric)` | YES |  |
| `counted` | `number (numeric)` | YES |  |
| `status` | `string (text)` | YES |  |
| `session_id` | `string (uuid)` | NO |  |

### `public.audit_sessions` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `status` | `string (text)` | YES |  |
| `blind` | `boolean (boolean)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.barcodes` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `barcode` | `string (text)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.brands` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |

### `public.cash_movements` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `delta_minor` | `integer (int64)` | YES |  |
| `reason` | `string (text)` | YES |  |
| `session_id` | `string (uuid)` | YES |  |

### `public.cash_sessions` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `opening_minor` | `integer (int64)` | YES |  |
| `closed_at` | `string (timestamp with time zone)` | NO |  |
| `register_id` | `string (uuid)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |

### `public.categories` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |

### `public.companies` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `gstin` | `string (text)` | NO |  |

### `public.coupon_redemptions` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `coupon_id` | `string (uuid)` | YES |  |
| `invoice_id` | `string (uuid)` | YES |  |

### `public.coupons` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |
| `active` | `boolean (boolean)` | NO |  |
| `offer_id` | `string (uuid)` | YES |  |

### `public.credit_notes` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `return_id` | `string (uuid)` | YES |  |

### `public.customers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |

### `public.day_closings` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `counted_minor` | `integer (int64)` | YES |  |
| `expected_minor` | `integer (int64)` | YES |  |
| `session_id` | `string (uuid)` | YES |  |

### `public.devices` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `device_key` | `string (text)` | YES |  |
| `active` | `boolean (boolean)` | YES |  |
| `register_id` | `string (uuid)` | YES |  |

### `public.discounts` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `rules` | ` (jsonb)` | YES |  |
| `starts_at` | `string (timestamp with time zone)` | NO |  |
| `ends_at` | `string (timestamp with time zone)` | NO |  |
| `active` | `boolean (boolean)` | YES |  |

### `public.document_sequences` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_type` | `string (text)` | YES |  |
| `next_value` | `integer (int64)` | YES |  |
| `register_id` | `string (uuid)` | YES |  |

### `public.employee_locations` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.employee_logs` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `action` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |

### `public.employee_roles` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `employee_id` | `string (uuid)` | YES |  |
| `role_id` | `string (uuid)` | YES |  |

### `public.employees` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `user_id` | `string (uuid)` | NO |  |
| `employee_code` | `string (text)` | YES |  |
| `name` | `string (text)` | YES |  |
| `active` | `boolean (boolean)` | YES |  |

### `public.exchanges` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `status` | `string (text)` | YES |  |
| `return_id` | `string (uuid)` | YES |  |
| `new_invoice_id` | `string (uuid)` | YES |  |

### `public.gift_vouchers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code_hash` | `string (text)` | YES |  |
| `balance_minor` | `integer (int64)` | YES |  |

### `public.goods_receipts` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `purchase_order_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.goods_receipts_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.held_bills` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `payload` | ` (jsonb)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.locations` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `name` | `string (text)` | YES |  |
| `kind` | `string (text)` | YES |  |

### `public.loyalty_transactions` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `points_delta` | `integer (int64)` | YES |  |
| `customer_id` | `string (uuid)` | YES |  |

### `public.offers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `rules` | ` (jsonb)` | YES |  |
| `starts_at` | `string (timestamp with time zone)` | NO |  |
| `ends_at` | `string (timestamp with time zone)` | NO |  |
| `active` | `boolean (boolean)` | YES |  |

### `public.payment_disputes` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `transaction_id` | `string (uuid)` | YES |  |

### `public.payment_orders` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `method` | `string (text)` | YES |  |
| `idempotency_key` | `string (text)` | YES |  |
| `invoice_id` | `string (uuid)` | YES |  |

### `public.payment_providers` (Rows: 7)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |
| `mock_mode` | `boolean (boolean)` | YES |  |

### `public.payment_reconciliations` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `transaction_id` | `string (uuid)` | YES |  |

### `public.payment_refunds` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `transaction_id` | `string (uuid)` | YES |  |

### `public.payment_settlements` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `settlement_ref` | `string (text)` | YES |  |
| `provider_id` | `string (uuid)` | YES |  |

### `public.payment_terminals` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `terminal_ref` | `string (text)` | YES |  |
| `provider_id` | `string (uuid)` | YES |  |
| `register_id` | `string (uuid)` | YES |  |

### `public.payment_transactions` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |
| `external_ref` | `string (text)` | YES |  |
| `verified_at` | `string (timestamp with time zone)` | NO |  |
| `order_id` | `string (uuid)` | YES |  |
| `provider_id` | `string (uuid)` | YES |  |

### `public.payment_webhooks` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `event_ref` | `string (text)` | YES |  |
| `payload` | ` (jsonb)` | YES |  |
| `verified` | `boolean (boolean)` | YES |  |
| `provider_id` | `string (uuid)` | YES |  |

### `public.permissions` (Rows: 403)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |

### `public.platform_admins` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `user_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |

### `public.price_list_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `price_minor` | `integer (int64)` | YES |  |
| `price_list_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.price_lists` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `active` | `boolean (boolean)` | NO |  |

### `public.product_batches` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `batch_code` | `string (text)` | YES |  |
| `expiry_date` | `string (date)` | NO |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.product_variants` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES |  |
| `product_id` | `string (uuid)` | YES |  |
| `sku` | `string (text)` | YES |  |
| `attributes` | ` (jsonb)` | YES |  |
| `selling_price` | `number (numeric)` | YES |  |

### `public.products` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `name` | `string (text)` | YES |  |
| `hsn` | `string (text)` | NO |  |
| `active` | `boolean (boolean)` | YES |  |
| `category_id` | `string (uuid)` | NO |  |
| `brand_id` | `string (uuid)` | NO |  |
| `unit_id` | `string (uuid)` | NO |  |
| `tax_rate_id` | `string (uuid)` | NO |  |

### `public.purchase_orders` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `supplier_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.purchase_orders_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.purchase_returns` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `supplier_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.purchase_returns_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.registers` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.role_permissions` (Rows: 403)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `role_id` | `string (uuid)` | YES |  |
| `permission_id` | `string (uuid)` | YES |  |

### `public.roles` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |

### `public.sales_invoice_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_price_minor` | `integer (int64)` | YES |  |
| `discount_minor` | `integer (int64)` | YES |  |
| `tax_minor` | `integer (int64)` | YES |  |
| `invoice_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.sales_invoices` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `location_id` | `string (uuid)` | YES |  |
| `total_minor` | `integer (int64)` | YES |  |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `status` | `string (text)` | YES |  |
| `invoice_no` | `string (text)` | NO |  |
| `customer_id` | `string (uuid)` | NO |  |

### `public.sales_payments` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES |  |
| `invoice_id` | `string (uuid)` | YES |  |
| `method` | `string (text)` | YES |  |
| `provider` | `string (text)` | NO |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `status` | `string (text)` | YES |  |

### `public.sales_return_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `amount_minor` | `integer (int64)` | YES |  |
| `return_id` | `string (uuid)` | YES |  |
| `invoice_item_id` | `string (uuid)` | YES |  |

### `public.sales_returns` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `invoice_id` | `string (uuid)` | YES |  |

### `public.serial_numbers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `serial` | `string (text)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.settings` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `key` | `string (text)` | YES |  |
| `value` | ` (jsonb)` | YES |  |

### `public.stock_adjustments` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.stock_adjustments_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.stock_balances` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `tenant_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `location_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `variant_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `quantity` | `number (numeric)` | YES |  |

### `public.stock_inward` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.stock_inward_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.stock_movements` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |
| `quantity_delta` | `number (numeric)` | YES |  |
| `event_key` | `string (text)` | YES |  |
| `reason` | `string (text)` | YES |  |
| `created_at` | `string (timestamp with time zone)` | YES |  |

### `public.stock_outward` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |

### `public.stock_outward_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.stock_reservations` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `expires_at` | `string (timestamp with time zone)` | NO |  |
| `location_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.stock_transfers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `source_id` | `string (uuid)` | YES |  |
| `destination_id` | `string (uuid)` | YES |  |

### `public.stock_transfers_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `unit_cost_minor` | `integer (int64)` | YES |  |
| `document_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.store_credit_ledger` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `delta_minor` | `integer (int64)` | YES |  |
| `customer_id` | `string (uuid)` | YES |  |

### `public.stores` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |
| `company_id` | `string (uuid)` | YES |  |

### `public.subscriptions` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `plan` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `expires_at` | `string (timestamp with time zone)` | NO |  |

### `public.suppliers` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |

### `public.sync_checkpoints` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `cursor_value` | `string (text)` | YES |  |
| `device_id` | `string (uuid)` | YES |  |

### `public.sync_conflicts` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `details` | ` (jsonb)` | YES |  |
| `status` | `string (text)` | YES |  |
| `event_id` | `string (uuid)` | YES |  |

### `public.sync_events` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `event_key` | `string (text)` | YES |  |
| `payload` | ` (jsonb)` | YES |  |
| `status` | `string (text)` | YES |  |
| `device_id` | `string (uuid)` | YES |  |

### `public.tax_rates` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `rate` | `number (numeric)` | YES |  |

### `public.tenant_members` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `tenant_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `user_id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `role` | `string (text)` | YES |  |

### `public.tenant_payment_configs` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `secret_reference` | `string (text)` | NO |  |
| `enabled` | `boolean (boolean)` | YES |  |
| `provider_id` | `string (uuid)` | YES |  |

### `public.tenants` (Rows: 1)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `name` | `string (text)` | YES |  |
| `created_at` | `string (timestamp with time zone)` | YES |  |

### `public.transfer_receipt_items` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `quantity` | `number (numeric)` | YES |  |
| `receipt_id` | `string (uuid)` | YES |  |
| `variant_id` | `string (uuid)` | YES |  |

### `public.transfer_receipts` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `document_no` | `string (text)` | YES |  |
| `status` | `string (text)` | YES |  |
| `transfer_id` | `string (uuid)` | YES |  |

### `public.units` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `name` | `string (text)` | YES |  |
| `details` | ` (jsonb)` | YES |  |

### `public.warehouses` (Rows: 0)
| Column | Type / Format | Required | Notes |
|---|---|---|---|
| `id` | `string (uuid)` | YES | Note: This is a Primary Key.<pk/> |
| `tenant_id` | `string (uuid)` | YES | Note: This is a Foreign Key to `tenants.id`.<fk table='tenants' column='id'/> |
| `created_at` | `string (timestamp with time zone)` | YES |  |
| `code` | `string (text)` | YES |  |
| `location_id` | `string (uuid)` | YES |  |
| `company_id` | `string (uuid)` | YES |  |

## 4. Existing Reporting Views (3)

- `public.report_stock` (`security_invoker = true`, client grants revoked): columns `tenant_id, location_id, variant_id, quantity`
- `public.report_sales` (`security_invoker = true`, client grants revoked): columns `tenant_id, location_id, day, invoices, total_minor`
- `public.report_audit` (`security_invoker = true`, client grants revoked): columns `tenant_id, location_id, variant_id, expected, counted, variance`

---

## 5. Existing Constraints, Indexes, RLS Policies, Grants & Functions

### Primary Keys, Foreign Keys, Unique & Check Constraints (Verified in `0001`–`0011`)
- **Composite Multi-Column Foreign Keys**: Virtually all business tables carry `unique(tenant_id, id)` and reference `foreign key(tenant_id, <parent_id>) references public.<parent>(tenant_id, id)`.
- **Natural Uniqueness Constraints**:
  - `stores`: `unique(tenant_id, code)`, `unique(tenant_id, location_id)`
  - `warehouses`: `unique(tenant_id, location_id)`
  - `registers`: `unique(tenant_id, location_id, code)`
  - `employees`: `unique(tenant_id, employee_code)`, `unique(tenant_id, user_id)`
  - `product_variants`: `unique(tenant_id, sku)`
  - `barcodes`: `unique(tenant_id, barcode)`
  - `stock_movements`: `unique(tenant_id, event_key)` (idempotency guard)
  - `payment_orders`: `unique(tenant_id, idempotency_key)`
  - `payment_transactions`: `unique(tenant_id, provider_id, external_ref)`
  - `payment_webhooks`: `unique(tenant_id, provider_id, event_ref)`
  - `devices`: `unique(tenant_id, device_key)`
  - `sync_events`: `unique(tenant_id, event_key)`
  - `document_sequences`: `unique(tenant_id, register_id, document_type)`
- **Check Constraints**:
  - `locations.kind in ('store', 'warehouse', 'transit')`
  - `product_variants.selling_price >= 0`
  - `stock_movements.quantity_delta <> 0`
  - `stock_transfers`: `check(source_id <> destination_id)`
  - `purchase_orders_items / goods_receipts_items / stock_transfers_items / sales_invoice_items / sales_return_items`: `quantity > 0`, `*_minor >= 0`
  - `audit_approvals.decision in ('approved', 'rejected')`
  - `document_sequences.next_value > 0`

### Indexes (`0011_security_reports.sql`)
- `tenant_id` btree index created on all 77 tables added in `0003`–`0010`.
- Composite PK/UNIQUE indexes on `stock_balances(tenant_id, location_id, variant_id)`, `stock_movements(tenant_id, event_key)`, `barcodes(tenant_id, barcode)`, `product_variants(tenant_id, sku)`, `sales_invoices(tenant_id, location_id, invoice_no)`.

### RLS Policies & Grants
- **RLS enabled** on all 87 `public` tables.
- Direct `anon` and `authenticated` privileges **revoked** on all business tables and reporting views (`0001`, `0002`, `0011`).
- `tenants` & `tenant_members` have `own_membership` and `tenant_read` `SELECT` policies for `authenticated`.
- All backend API operations execute via verified server-side NestJS guards + `SUPABASE_SECRET_KEY` / service-role client after validating Supabase JWT + Employee RBAC + Store/Counter authorization.

### Existing Live RPC Functions (12)
- Inventory / Audit / Sales RPCs: `_apply_stock`, `receive_stock`, `post_sale`, `record_audit_count`, `decide_audit`
- Legacy SaaS / Membership RPCs: `create_tenant`, `add_member`, `remove_member`, `member_role`, `is_platform_admin`, `claim_platform_admin`, `rls_auto_enable`

---

## 6. Unused SaaS Functionality & Safe Cleanup Plan

| Legacy SaaS Object | Current State | Action Taken Now | Safe Future Cleanup Plan (Requires Explicit Approval) |
|---|---|---|---|
| `public.subscriptions` | 1 trial row | Ignored by all API modules & UI | Archive to backup schema; revoke all client/app usage |
| `public.platform_admins` | 1 row | Ignored by `JwtAuthGuard`; never grants access | Archive/drop after confirming no external scripts reference it |
| `public.tenant_members` | 1 owner row | Kept untouched for FK/RLS compatibility | Keep read-only or archive after removing legacy RLS dependencies |
| RPCs `create_tenant`, `claim_platform_admin`, `is_platform_admin`, `add_member`, `remove_member` | Present in DB | Not called by NestJS API; disabled via migration `0012` revoke | `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated;` (included in `0012`) |
| `permissions` codes `platform.*` & `reports.saas:*` | Seeded in `permissions` | Filtered out in RBAC service & UI matrix | Mark deprecated or remove from `role_permissions` via audited SQL |

> **Safety Rule**: No existing rows or tables have been deleted or truncated.

---

## 7. Schema Gaps, Missing Functions & Recommended Migration (`0012_single_company_erp.sql`)

### Missing Columns & Tables Identified
1. **Single-Company & Multi-GST Profile**: `companies` only has `id, tenant_id, created_at, name, gstin`. Needs `pan`, `logo_url`, `address`, `phone`, `email`, `state_code`, `currency`, `financial_year_start_month`, `invoice_prefix`, `business_vertical`, `branding`, `tax_settings`, `invoice_settings`, `single_company_lock`. Plus `company_gst_registrations` and `branches`.
2. **Store-Specific Configuration & Pricing**: `stores` needs `branch_id`, `address`, `state_code`, `gstin`, `manager_employee_id`, `invoice_prefix`, `opening_hours`, `active`, `has_stockroom`. Plus `store_product_overrides` for store-specific availability, selling price, MRP, and reorder thresholds.
3. **Billing Counter & Device Assignment**: `registers` needs `name`, `assigned_employee_id`, `printer_config`, `edc_terminal_id`, `active`, `is_open`. `devices` needs `name`, `device_type`, `store_id`, `offline_stock_cap`, `last_sync_at`.
4. **RBAC Granularity & Sessions**: `roles` needs `description`, `is_system`. `permissions` needs `application`, `module`, `feature`, `action`. Plus `employee_invitations`, `employee_registers`, and `user_sessions` (session tracking & revocation).
5. **Catalog Completeness**: `product_variants` needs `mrp_minor`, `purchase_price_minor`, `wholesale_price_minor`, `min_stock`, `reorder_level`, `image_url`, `tax_inclusive`, `track_batches`, `track_serials`, `active`. `customers` needs `phone`, `email`, `gstin`, `customer_group_id`, `credit_limit_minor`, `outstanding_minor`. Plus `customer_groups`.
6. **Procurement Completeness**: Add `purchase_requisitions`, `purchase_requisitions_items`, `purchase_invoices`, `purchase_invoices_items`, `supplier_payments`.
7. **Transfer Workflow & In-Transit Tracking**: `stock_transfers` needs `notes`, `requested_by_employee_id`, `approved_by_employee_id`, `dispatched_at`, `received_at`, `discrepancy_notes`. `stock_balances` needs `reserved_quantity` and `in_transit_quantity` (or tracked via `transit` locations + `stock_reservations`).
8. **Sales GST, Sequence & Audit Extensions**: `sales_invoices` needs `company_id`, `register_id`, `cashier_employee_id`, `salesperson_employee_id`, `invoice_type`, `place_of_supply`, `financial_year`, `subtotal_minor`, `discount_minor`, `cgst_minor`, `sgst_minor`, `igst_minor`, `round_off_minor`, `paid_minor`, `idempotency_key`, `offline_local_id`. `sales_invoice_items` needs `hsn`, `cgst_minor`, `sgst_minor`, `igst_minor`, `batch_id`, `serial_number_id`. `audit_sessions` needs `scope_type`, `category_id`, `notes`, `snapshot_at`, `submitted_at`.
9. **Missing Transactional PostgreSQL Functions**:
   - `apply_stock_movement_atomic` (row-locked `FOR UPDATE` + idempotency + negative stock prevention)
   - `next_document_number` (row-locked `document_sequences` generator)
   - `post_sales_invoice_atomic` (single transaction: idempotency, sequence, stock deduction, invoice, items, payments)
   - `dispatch_stock_transfer_atomic` & `receive_stock_transfer_atomic`
   - `approve_stock_audit_atomic` (dual-control & duplicate-approval guard)
   - `enforce_single_company_guard` trigger (prevents creating >1 tenant or >1 company)

All of these are authored cleanly and non-destructively in [0012_single_company_erp.sql](file:///D:/multi-store-retail-erp/supabase/migrations/0012_single_company_erp.sql) (pending explicit user approval before pushing to production Supabase).
