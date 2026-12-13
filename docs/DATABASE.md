# Single Company, Multi-Store Retail ERP — Database Overview

- **Supabase Project**: Retail ERP (`qmmdnvicntoeuqgtsajp`)
- **Applied Migrations**: `0001_foundation.sql` through `0011_security_reports.sql` (preserved unmodified)
- **Live Verified Objects**: 87 `public` tables, 3 reporting views (`report_stock`, `report_sales`, `report_audit`), 12 RPC functions, RLS enabled on all `public` tables with direct `anon`/`authenticated` grants revoked.
- **Single-Company Binding**:
  - Internal Tenant ID: `c20a2dd7-8369-47fa-be60-34f44a76a9df` (`UBT`)
  - Single Company ID: `0aaae443-d9a8-4fe2-8887-96b88e633790` (`UBT`)
- **Recommended Additive Migration (Pending Explicit Approval)**: [0012_single_company_erp.sql](file:///D:/multi-store-retail-erp/supabase/migrations/0012_single_company_erp.sql)
- **Full Audit & Column Inventory**: See [DATABASE_AUDIT.md](file:///D:/multi-store-retail-erp/docs/DATABASE_AUDIT.md) and [DATABASE_ERD.md](file:///D:/multi-store-retail-erp/docs/DATABASE_ERD.md).
