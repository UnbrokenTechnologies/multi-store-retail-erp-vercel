// Optional Supabase Edge Function health endpoint (Deno runtime).
// Central ERP API runs in apps/api (NestJS).

export function handler(): Response {
  return new Response(
    JSON.stringify({ status: 'ok', service: 'retail-erp-edge', timestamp: new Date().toISOString() }),
    { headers: { 'Content-Type': 'application/json' } },
  );
}
