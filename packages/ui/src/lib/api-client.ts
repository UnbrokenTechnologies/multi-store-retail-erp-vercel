import { buildApiUrl, getApiBaseUrl, getApiOrigin } from '@multi-store-retail-erp/config';

export type ApiErrorKind = 'network' | 'auth' | 'validation' | 'http';

function classifyStatusKind(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status === 401 || status === 403) return 'auth';
  if (status === 400 || status === 422) return 'validation';
  return 'http';
}

function formatErrorPayload(status: number, json: Record<string, unknown>): string {
  const baseMessage =
    (Array.isArray(json.message) ? json.message.filter((v) => typeof v === 'string').join(', ') : null) ||
    (typeof json.message === 'string' && json.message) ||
    (typeof json.error === 'string' && json.error) ||
    `Request failed with status ${status}`;

  if (Array.isArray(json.issues) && json.issues.length > 0) {
    const issueDetails = json.issues
      .map((issue) => {
        if (!issue || typeof issue !== 'object') return null;
        const item = issue as { path?: unknown; message?: unknown };
        const path = typeof item.path === 'string' && item.path ? `${item.path}: ` : '';
        const msg = typeof item.message === 'string' ? item.message : '';
        return msg ? `${path}${msg}` : null;
      })
      .filter((v): v is string => Boolean(v));
    if (issueDetails.length > 0) {
      return `${baseMessage}: ${issueDetails.join('; ')}`;
    }
  }

  return baseMessage;
}

export class ApiClientError extends Error {
  public readonly kind: ApiErrorKind;

  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
    kind?: ApiErrorKind,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.kind = kind ?? classifyStatusKind(status);
  }

  get isNetworkError(): boolean {
    return this.kind === 'network';
  }

  get isAuthError(): boolean {
    return this.kind === 'auth';
  }

  get isValidationError(): boolean {
    return this.kind === 'validation';
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  token?: string | null;
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const targetUrl = buildApiUrl(path, baseUrl);
  const storedToken =
    typeof window !== 'undefined' ? window.sessionStorage.getItem('erp_access_token') : null;
  const authToken = options.token ?? storedToken;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      ...options,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    const apiOrigin = getApiOrigin(baseUrl);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError(
        `Request cancelled or timed out while reaching ${apiOrigin}.`,
        0,
        err,
        'network',
      );
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiClientError(
        `Network offline. Cannot reach the API at ${apiOrigin}.`,
        0,
        err,
        'network',
      );
    }
    const pageOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const originHint = pageOrigin ? ` from ${pageOrigin}` : '';
    throw new ApiClientError(
      `Cannot reach the API at ${apiOrigin}${originHint}. Start the API on port 4000, allow this origin in CORS_ORIGINS, and confirm NEXT_PUBLIC_API_URL.`,
      0,
      err,
      'network',
    );
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { message: text };
    }
  }

  if (!res.ok) {
    const kind = classifyStatusKind(res.status);
    throw new ApiClientError(formatErrorPayload(res.status, json), res.status, json, kind);
  }

  return json as T;
}
