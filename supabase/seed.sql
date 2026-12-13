-- Single-company seed helper (idempotent; preserves existing company/tenant if already seeded).
-- No demo multi-tenant accounts or auth passwords are created here.
insert into public.payment_providers(tenant_id, code, mock_mode)
select t.id, code, true
from public.tenants t
cross join unnest(array['razorpay','phonepe','paytm','pinelabs','worldline','cashfree','bharatpe']) as x(code)
limit 7
on conflict do nothing;
