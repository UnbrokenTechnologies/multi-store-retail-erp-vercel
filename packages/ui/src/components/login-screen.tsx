'use client';

import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { apiFetch } from '../lib/api-client';
import { useErp } from '../providers/erp-context';
import { Button, Input } from './primitives';

export function LoginScreen({ appTitle }: { appTitle: string }) {
  const { login, pushToast } = useErp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        className="hidden lg:flex lg:col-span-5 bg-[#0B1220] text-white flex-col justify-between p-10 border-r border-slate-800/90 relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 15%, rgba(37, 99, 235, 0.22), transparent 45%), radial-gradient(circle at 85% 85%, rgba(29, 78, 216, 0.14), transparent 42%)',
        }}
      >
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] flex items-center justify-center font-bold text-sm tracking-tight text-white shadow-[0_4px_14px_rgba(37,99,235,0.45)] ring-1 ring-white/20">
              RE
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white">
                RetailERP Enterprise
              </div>
              <div className="text-[11px] uppercase tracking-widest text-slate-400">
                Single-Company Multi-Store ERP
              </div>
            </div>
          </div>

          <div className="mt-14 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
              <Terminal className="h-3.5 w-3.5" />
              {appTitle} Workspace
            </div>
            <h1 className="text-3xl font-semibold tracking-tight leading-tight text-white">
              Unified Multi-Store Retail Operations, Inventory &amp; GST Billing
            </h1>
            <p className="text-sm text-slate-300/90 leading-relaxed max-w-md">
              Internal enterprise ERP built for high-throughput POS counters, store-to-store stock
              transfers, physical stock audits, and role-governed financial control.
            </p>
          </div>

          <div className="mt-10 space-y-3 border-t border-white/10 pt-8">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <CheckCircle2 className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Store &amp; Billing Counter Access Control
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Server-verified JWT claims, store-level permissions, and audited session control.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <CheckCircle2 className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Exact Minor-Unit GST &amp; Hybrid Payments
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  CGST/SGST/IGST compliance, split tenders, and atomic stock ledger integrity.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <CheckCircle2 className="h-4 w-4 text-[#22C55E] mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Resilient Offline Desktop &amp; Browser POS
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Idempotent outbox synchronization with automated conflict detection.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#3B82F6]" />
            <span>Supabase Auth &amp; RLS Protected</span>
          </div>
          <span>v1.0 Enterprise</span>
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[430px]">
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            <div className="h-8 w-8 rounded-lg bg-[#0F172A] flex items-center justify-center font-bold text-xs text-white">
              RE
            </div>
            <div>
              <div className="text-sm font-semibold text-[#0F172A] dark:text-white">
                RetailERP Enterprise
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
            All sign-in activity, role permissions, and terminal sessions are logged for audit compliance.
          </p>
        </div>
      </div>
    </div>
  );
}
