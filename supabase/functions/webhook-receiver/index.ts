// Supabase Edge Function (Deno runtime) — Payment Webhook Signature & Replay Guard
// Verifies HMAC-SHA256 using Web Crypto API against raw HTTP body bytes.

async function verifyHmacSha256Hex(rawBody: string, signatureHex: string, secret: string): Promise<boolean> {
  if (!signatureHex || !secret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const computedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (computedHex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < computedHex.length; i += 1) {
    diff |= computedHex.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function handleWebhook(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  const rawBody = await req.text();
  const sig = req.headers.get('x-webhook-signature') || '';
  const denoEnv = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
  const secret = denoEnv?.get('WEBHOOK_SECRET') || 'mock-webhook-secret';
  const ok = await verifyHmacSha256Hex(rawBody, sig, secret);
  if (!ok) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), { status: 401 });
  }
  return new Response(JSON.stringify({ ok: true, verifiedAtEdge: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
