'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '../lib/cn';

export type ToastVariant = 'default' | 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    stripe: string;
    iconWrap: string;
    progress: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  default: {
    stripe: 'border-l-[#2563EB]',
    iconWrap: 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300',
    progress: 'bg-[#2563EB]',
    Icon: Info,
  },
  info: {
    stripe: 'border-l-[#2563EB]',
    iconWrap: 'bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-300',
    progress: 'bg-[#2563EB]',
    Icon: Info,
  },
  success: {
    stripe: 'border-l-[#16A34A]',
    iconWrap: 'bg-emerald-50 text-[#16A34A] dark:bg-emerald-950/70 dark:text-emerald-300',
    progress: 'bg-[#16A34A]',
    Icon: CheckCircle2,
  },
  warning: {
    stripe: 'border-l-[#F59E0B]',
    iconWrap: 'bg-amber-50 text-[#F59E0B] dark:bg-amber-950/70 dark:text-amber-300',
    progress: 'bg-[#F59E0B]',
    Icon: AlertTriangle,
  },
  error: {
    stripe: 'border-l-[#DC2626]',
    iconWrap: 'bg-red-50 text-[#DC2626] dark:bg-red-950/70 dark:text-red-300',
    progress: 'bg-[#DC2626]',
    Icon: XCircle,
  },
};

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}) {
  const variant: ToastVariant = toast.variant ?? 'default';
  const style = VARIANT_STYLES[variant];
  const Icon = style.Icon;
  const durationMs = toast.durationMs ?? (variant === 'error' ? 6000 : 4500);

  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(durationMs);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (paused) {
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
      return;
    }
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, remainingRef.current);
    return () => window.clearTimeout(timer);
  }, [paused, toast.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 24, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.96 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      data-toast-variant={variant}
      className={cn(
        'relative overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-slate-800 border-l-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18)] px-3.5 py-3 flex items-start gap-3 text-sm pointer-events-auto',
        style.stripe,
      )}
    >
      <div className={cn('h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5', style.iconWrap)}>
        <Icon className="h-4 w-4" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="font-semibold text-[13px] leading-snug text-[#0F172A] dark:text-slate-100">
          {toast.title}
        </div>
        {toast.description && (
          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 mt-0.5 break-words">
            {toast.description}
          </div>
        )}
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
            className="mt-1.5 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      {!paused && (
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: durationMs / 1000, ease: 'linear' }}
          style={{ transformOrigin: 'left' }}
          className={cn('absolute bottom-0 left-0 right-0 h-0.5 opacity-80', style.progress)}
        />
      )}
    </motion.div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-label="Notifications"
      className="fixed top-4 right-4 z-[70] flex flex-col gap-2.5 w-[calc(100vw-2rem)] sm:w-96 pointer-events-none"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
