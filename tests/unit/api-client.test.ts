import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildApiUrl,
  getApiBaseUrl,
  getApiOrigin,
  normalizeApiBaseUrl,
} from '../../packages/config/src/index';
import { ApiClientError, apiFetch } from '../../packages/ui/src/lib/api-client';

describe('API URL Normalization and Error Classification', () => {
  const originalFetch = globalThis.fetch;
  const originalEnvUrl = process.env.NEXT_PUBLIC_API_URL;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalEnvUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalEnvUrl;
    }
    vi.restoreAllMocks();
  });

  it('normalizes NEXT_PUBLIC_API_URL without missing or duplicate /api/v1', () => {
    expect(normalizeApiBaseUrl(undefined)).toBe('http://127.0.0.1:4000/api/v1');
    expect(normalizeApiBaseUrl('http://127.0.0.1:4000')).toBe('http://127.0.0.1:4000/api/v1');
    expect(normalizeApiBaseUrl('http://127.0.0.1:4000/')).toBe('http://127.0.0.1:4000/api/v1');
    expect(normalizeApiBaseUrl('http://127.0.0.1:4000/api/v1/')).toBe('http://127.0.0.1:4000/api/v1');
    expect(normalizeApiBaseUrl('http://127.0.0.1:4000/api/v1/api/v1')).toBe(
      'http://127.0.0.1:4000/api/v1',
    );
    expect(getApiOrigin('http://127.0.0.1:4000/api/v1')).toBe('http://127.0.0.1:4000');

    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:4000';
    expect(getApiBaseUrl()).toBe('http://localhost:4000/api/v1');
  });

  it('builds endpoint URLs safely without duplicating /api/v1', () => {
    expect(buildApiUrl('/auth/login', 'http://127.0.0.1:4000')).toBe(
      'http://127.0.0.1:4000/api/v1/auth/login',
    );
    expect(buildApiUrl('auth/login', 'http://127.0.0.1:4000/api/v1')).toBe(
      'http://127.0.0.1:4000/api/v1/auth/login',
    );
    expect(buildApiUrl('/api/v1/auth/login', 'http://127.0.0.1:4000/api/v1')).toBe(
      'http://127.0.0.1:4000/api/v1/auth/login',
    );
    expect(buildApiUrl('/health', 'http://127.0.0.1:4000/api/v1/')).toBe(
      'http://127.0.0.1:4000/api/v1/health',
    );
  });

  it('distinguishes network failures from HTTP auth and validation errors', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:4000/api/v1';

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 0,
      kind: 'network',
      isNetworkError: true,
      isAuthError: false,
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Invalid email or password', statusCode: 401 }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      kind: 'auth',
      isAuthError: true,
      isNetworkError: false,
      message: 'Invalid email or password',
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: 'Validation failed',
          issues: [{ path: 'password', message: 'String must contain at least 6 character(s)' }],
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    try {
      await apiFetch('/auth/login', { method: 'POST', body: {} });
      expect.unreachable('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.kind).toBe('validation');
      expect(apiErr.isValidationError).toBe(true);
      expect(apiErr.message).toContain('password: String must contain at least 6 character(s)');
    }
  });
});
