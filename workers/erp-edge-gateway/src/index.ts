/**
 * Cloudflare Worker Free Edge Gateway & IST Cron Dispatcher (Mode A — ₹0/month)
 * Designed strictly within Cloudflare Workers Free limits: 100k req/day, <=10ms CPU/request.
 */
export interface Env {
  UPSTREAM_API_ORIGIN?: string;
  CRON_SECRET?: string;
  ALLOWED_ORIGINS?: string;
}

function corsHeaders(origin: string | null, allowedList?: string): Record<string, string> {
  const allowed = (allowedList || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin =
    origin && (allowed.length === 0 || allowed.includes(origin)) ? origin : '';
  return allowOrigin
    ? {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type,x-webhook-signature',
      }
    : {};
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/health' || url.pathname === '/api/v1/edge-health') {
      return new Response(
        JSON.stringify({
          status: 'ok',
          gateway: 'cloudflare-workers-free',
          upstreamConfigured: Boolean(env.UPSTREAM_API_ORIGIN),
          timestamp: new Date().toISOString(),
        }),
        { headers: { 'Content-Type': 'application/json', ...cors } },
      );
    }

    if (!env.UPSTREAM_API_ORIGIN) {
      return new Response(
        JSON.stringify({
          error: 'UPSTREAM_API_ORIGIN not configured on Cloudflare Worker',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json', ...cors } },
      );
    }

    const targetUrl = `${env.UPSTREAM_API_ORIGIN.replace(/\/+$/, '')}${url.pathname}${url.search}`;
    const proxied = await fetch(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    });

    const headers = new Headers(proxied.headers);
    for (const [k, v] of Object.entries(cors)) {
      headers.set(k, v);
    }
    return new Response(proxied.body, {
      status: proxied.status,
      statusText: proxied.statusText,
      headers,
    });
  },

  async scheduled(controller: { cron: string }, env: Env): Promise<void> {
    if (!env.UPSTREAM_API_ORIGIN || !env.CRON_SECRET) return;
    const jobName = controller.cron === '30 18 * * *' ? 'daily-backup' : 'reconcile-and-retry';
    await fetch(`${env.UPSTREAM_API_ORIGIN.replace(/\/+$/, '')}/api/v1/internal/cron/${jobName}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });
  },
};
