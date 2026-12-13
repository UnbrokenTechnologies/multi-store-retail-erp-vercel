'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Receipt,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { apiFetch } from '../lib/api-client';
import { useErp } from '../providers/erp-context';
import { Button, Input } from './primitives';
import { UnbrokenBrandBadge } from './unbroken-brand-badge';

export function LoginScreen({ appTitle }: { appTitle: string }) {
  const { login, pushToast } = useErp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [branding, setBranding] = useState<{
    name?: string | null;
    logoUrl?: string | null;
    faviconUrl?: string | null;
  }>({});

  useEffect(() => {
    let active = true;
    try {
      const cached = window.localStorage.getItem('erp_company_branding');
      if (cached) {
        const parsed = JSON.parse(cached) as {
          name?: string | null;
          logoUrl?: string | null;
          faviconUrl?: string | null;
        };
        if (parsed && (parsed.name || parsed.logoUrl || parsed.faviconUrl)) {
          setBranding(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }

    void apiFetch<{ name?: string | null; logoUrl?: string | null; faviconUrl?: string | null }>(
      '/companies/public-branding',
    )
      .then((remote) => {
        if (!active || !remote) return;
        if (remote.name || remote.logoUrl || remote.faviconUrl) {
          setBranding(remote);
          try {
            window.localStorage.setItem('erp_company_branding', JSON.stringify(remote));
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => null);

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!branding.faviconUrl || typeof document === 'undefined') return;
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = branding.faviconUrl;
  }, [branding.faviconUrl]);

  const companyDisplayName = branding.name?.trim() || 'RetailERP Enterprise';
  const companyMonogram = branding.name?.trim()
    ? branding.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('') || 'RE'
    : 'RE';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (resetMode) {
        await apiFetch('/auth/password-reset', {
          method: 'POST',
          body: { email: email.trim() },
        });
        pushToast({
          title: 'Password reset requested',
          description: 'Check your corporate inbox if the employee account exists.',
          variant: 'success',
        });
        setResetMode(false);
      } else {
        await login(email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F3F5F9] dark:bg-[#070C18]">
      <div
        className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#0A1628] via-[#0F2040] to-[#081224] text-white flex-col justify-between p-10 border-r border-slate-800/80 relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(circle at 14% 16%, rgba(37, 99, 235, 0.24), transparent 44%), radial-gradient(circle at 86% 84%, rgba(56, 189, 248, 0.12), transparent 40%), linear-gradient(155deg, #0A1628 0%, #0F2040 52%, #081224 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3.5">
            {branding.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={companyDisplayName}
                className="h-10 w-10 rounded-xl object-contain bg-white p-1 shrink-0 shadow-[0_6px_18px_rgba(15,23,42,0.35)] ring-1 ring-white/25"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] flex items-center justify-center font-bold text-sm tracking-tight text-white shadow-[0_6px_18px_rgba(37,99,235,0.45)] ring-1 ring-white/25 shrink-0">
                {companyMonogram}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[15px] font-semibold tracking-tight text-white truncate">
                {companyDisplayName}
              </div>
              <div className="text-[10.5px] uppercase tracking-[0.18em] text-blue-200/75 font-medium truncate">
                Single-Company Multi-Store ERP
              </div>
            </div>
          </div>

          <div className="mt-12 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-3.5 py-1 text-xs font-medium text-blue-200">
              <Building2 className="h-3.5 w-3.5 text-blue-300" />
              {appTitle} Portal
            </div>
            <h1 className="text-[30px] font-semibold tracking-tight leading-[1.2] text-white">
              Unified Multi-Store Retail Operations, Inventory &amp; GST Billing
            </h1>
            <p className="text-[13.5px] text-slate-300/90 leading-relaxed max-w-md">
              Built for smooth daily billing, central stock control, supplier purchasing, physical
              stock audits, and clear financial reporting across every store.
            </p>
          </div>

          <div className="mt-9 space-y-3 border-t border-white/10 pt-7">
            <div className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-3.5">
              <div className="h-8 w-8 rounded-lg bg-blue-500/15 border border-blue-400/20 flex items-center justify-center shrink-0 mt-0.5">
                <Store className="h-4 w-4 text-blue-300" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Dedicated Store &amp; Counter Access
                </div>
                <div className="text-xs text-slate-300/80 mt-0.5 leading-relaxed">
                  Team members access only their assigned store, billing counter, and approved responsibilities.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-3.5">
              <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-400/20 flex items-center justify-center shrink-0 mt-0.5">
                <Receipt className="h-4 w-4 text-emerald-300" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Accurate GST Billing &amp; Flexible Payments
                </div>
                <div className="text-xs text-slate-300/80 mt-0.5 leading-relaxed">
                  Automatic GST invoicing with Cash, UPI, Card, and split payment collection at every counter.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-3.5">
              <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-400/20 flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="h-4 w-4 text-sky-300" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Uninterrupted Billing Online or Offline
                </div>
                <div className="text-xs text-slate-300/80 mt-0.5 leading-relaxed">
                  Keep customer checkouts running smoothly even without internet, with automatic store updates later.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-300/85 border-t border-white/10 pt-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Authorized Company Personnel Only</span>
          </div>
          <span className="font-medium text-slate-400">Enterprise Edition</span>
        </div>
      </div>

      <div className="lg:col-span-7 relative flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[430px]">
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            {branding.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={companyDisplayName}
                className="h-9 w-9 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-lg bg-[#0F172A] flex items-center justify-center font-bold text-xs text-white shrink-0">
                {companyMonogram}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#0F172A] dark:text-white truncate">
                {companyDisplayName}
              </div>
              <div className="text-[11px] text-slate-500">{appTitle}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_12px_36px_-10px_rgba(15,23,42,0.12)] overflow-hidden">
            <div className="px-7 pt-7 pb-5 border-b border-[#E2E8F0] dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
                  <Building2 className="h-3.5 w-3.5" />
                  Company Portal
                </span>
                <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Employee Sign-In
                </span>
              </div>
              <h2 className="mt-3 text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
                {resetMode ? 'Reset Employee Password' : `${appTitle} Sign In`}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {resetMode
                  ? 'Enter your corporate email to receive a password reset link.'
                  : 'Sign in with your assigned employee credentials. Public sign-up is disabled.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="p-7 space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <Input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="employee@company.com"
                    className="h-10 pl-9"
                  />
                </div>
              </div>

              {!resetMode && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setResetMode(true)}
                      className="text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="h-10 pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs font-medium text-[#DC2626] dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full h-10 text-sm font-semibold" disabled={submitting}>
                <Lock className="h-4 w-4" />
                {submitting
                  ? 'Processing...'
                  : resetMode
                    ? 'Send Password Reset Link'
                    : 'Sign In to Workspace'}
              </Button>

              {resetMode && (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-xs"
                  onClick={() => setResetMode(false)}
                >
                  Back to Sign In
                </Button>
              )}
            </form>
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-500 dark:text-slate-400">
            All sign-in activity and store counter sessions are recorded for company audit compliance.
          </p>
        </div>

        <div className="mt-6 self-end lg:mt-0 lg:absolute lg:bottom-5 lg:right-6">
          <UnbrokenBrandBadge variant="corner" />
        </div>
      </div>
    </div>
  );
}
