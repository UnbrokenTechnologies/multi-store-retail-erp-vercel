'use client';

import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { cn } from '../lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white border border-[#1D4ED8] shadow-[0_1px_2px_rgba(29,78,216,0.28),inset_0_1px_0_rgba(255,255,255,0.16)]',
    secondary:
      'bg-[#0F172A] hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-800/80 dark:border-slate-700 shadow-xs',
    outline:
      'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/90 dark:hover:bg-slate-800/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
    danger:
      'bg-gradient-to-b from-[#DC2626] to-[#B91C1C] hover:from-[#B91C1C] hover:to-[#991B1B] text-white border border-[#B91C1C] shadow-[0_1px_2px_rgba(185,28,28,0.25)]',
    ghost:
      'bg-transparent hover:bg-slate-100/90 dark:hover:bg-slate-800/80 text-slate-700 dark:text-slate-200',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs rounded-lg',
    md: 'h-9 px-4 text-sm rounded-lg',
    lg: 'h-10 px-5 text-sm rounded-lg',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-slate-900/95 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-4px_rgba(15,23,42,0.04)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-3 rounded-t-xl',
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'text-[13.5px] font-semibold tracking-tight text-[#0F172A] dark:text-slate-100',
        className,
      )}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, containerClassName, label, id, ...props },
  ref,
) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  const control = (
    <input
      ref={ref}
      id={inputId}
      className={cn(
        'h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 shadow-[inset_0_1px_1px_rgba(15,23,42,0.02)] hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] transition-all',
        className,
      )}
      {...props}
    />
  );
  if (!label) return control;
  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      <label
        htmlFor={inputId}
        className="block text-[11px] font-semibold tracking-wide text-slate-600 dark:text-slate-300"
      >
        {label}
        {props.required ? <span className="text-[#DC2626] ml-0.5">*</span> : null}
      </label>
      {control}
    </div>
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  containerClassName?: string;
}

export function Select({ className, containerClassName, label, id, ...props }: SelectProps) {
  const autoId = React.useId();
  const selectId = id ?? autoId;
  const control = (
    <select
      id={selectId}
      className={cn(
        'h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-[#0F172A] dark:text-slate-100 shadow-[inset_0_1px_1px_rgba(15,23,42,0.02)] hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] transition-all',
        className,
      )}
      {...props}
    />
  );
  if (!label) return control;
  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      <label
        htmlFor={selectId}
        className="block text-[11px] font-semibold tracking-wide text-slate-600 dark:text-slate-300"
      >
        {label}
        {props.required ? <span className="text-[#DC2626] ml-0.5">*</span> : null}
      </label>
      {control}
    </div>
  );
}

export function Badge({
  children,
  variant = 'neutral',
  className,
}: {
  children: React.ReactNode;
  variant?: 'neutral' | 'primary' | 'success' | 'warning' | 'error';
  className?: string;
}) {
  const styles = {
    neutral:
      'bg-slate-100/90 text-slate-700 border border-slate-200/90 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    primary:
      'bg-blue-50/90 text-[#1D4ED8] border border-blue-200/80 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-900',
    success:
      'bg-emerald-50/90 text-[#15803D] border border-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-900',
    warning:
      'bg-amber-50/90 text-amber-800 border border-amber-200/80 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-900',
    error:
      'bg-red-50/90 text-[#B91C1C] border border-red-200/80 dark:bg-red-950/70 dark:text-red-300 dark:border-red-900',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-tight',
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="relative overflow-hidden border-t-2 border-t-[#2563EB] hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-[0_8px_24px_-8px_rgba(15,23,42,0.1)] transition-all duration-150">
      <CardContent className="p-4.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
            {label}
          </p>
          <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-white">
            {value}
          </p>
          {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{hint}</p>}
        </div>
        {icon && (
          <div className="rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50/80 dark:from-slate-800 dark:to-slate-800/80 p-2.5 text-[#2563EB] dark:text-blue-400 ring-1 ring-blue-200/60 dark:ring-slate-700 shrink-0">
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-12 px-6 text-center bg-slate-50/60 dark:bg-slate-900/30">
      <div className="h-11 w-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
        <Inbox className="h-5 w-5 text-slate-400" />
      </div>
      <h4 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/90 dark:border-red-900 dark:bg-red-950/40 px-4 py-3 text-sm text-[#DC2626] dark:text-red-300 shadow-xs">
      <div className="flex items-center gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4">
      <Card className="w-full max-w-md shadow-2xl">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="danger" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
