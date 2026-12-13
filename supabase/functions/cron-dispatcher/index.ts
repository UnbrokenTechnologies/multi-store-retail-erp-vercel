// Supabase Edge Function (Deno runtime) — Cron Dispatcher for Mode A Free Cloud
// Invoked by Supabase pg_cron + pg_net or Cloudflare Worker Cron.
// Verifies CRON_SECRET and forwards/dispatches scheduled jobs cleanly.

export async function handleCronDispatch(req: Request): Promise<Response> {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const cronSecret = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } })
    .Deno?.env.get('CRON_SECRET');
  const auth = req.headers.get('authorization') || '';
  const headerSecret = req.headers.get('x-cron-secret') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : headerSecret.trim();

  if (!cronSecret || token !== cronSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized cron call' }), { status: 401 });
  }

  const url = new URL(req.url);
  const cronName = url.searchParams.get('job') || 'daily-backup';
  const apiBase = (
    globalThis as { Deno?: { env: { get(k: string): string | undefined } } }
  ).Deno?.env.get('ERP_API_BASE_URL');

  if (!apiBase) {
    return new Response(
      JSON.stringify({
        ok: true,
        mode: 'edge_standby',
        cronName,
        note: 'Set ERP_API_BASE_URL in Supabase Edge Function secrets to forward to central API.',
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );
  }

  const target = `${apiBase.replace(/\/+$/, '')}/internal/cron/${encodeURIComponent(cronName)}`;
  const upstream = await fetch(target, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cronSecret}` },
  });
  const bodyText = await upstream.text();
  return new Response(bodyText, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json' },
  });
}
