-- Optional demo tenant; no auth users or credentials created.
insert into public.tenants(id,name) values ('00000000-0000-4000-8000-000000000001','Demo Retail') on conflict do nothing;
insert into public.payment_providers(tenant_id,code) select '00000000-0000-4000-8000-000000000001'::uuid, code from unnest(array['razorpay','phonepe','paytm','pinelabs','worldline','cashfree','bharatpe']) as x(code) on conflict do nothing;
