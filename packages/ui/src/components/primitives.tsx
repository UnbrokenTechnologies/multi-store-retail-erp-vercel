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
      'bg-[#2563EB] hover:bg-[#1D4ED8] text-white border border-[#2563EB] shadow-[0_1px_2px_rgba(37,99,235,0.22)]',
    secondary:
      'bg-[#0F172A] hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 border border-transparent shadow-xs',
    outline:
      'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-[#CBD5E1] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-[0_1px_1px_rgba(15,23,42,0.03)]',
    danger: 'bg-[#DC2626] hover:bg-red-700 text-white border border-transparent shadow-xs',
    ghost: 'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-4 text-sm',
    lg: 'h-10 px-5 text-sm',
  };
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap',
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
        'rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.04)]',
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
        'px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/60 flex items-center justify-between gap-4 rounded-t-xl',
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
      className={cn('text-sm font-semibold tracking-tight text-[#0F172A] dark:text-slate-100', className)}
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
        'h-9 w-full rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB] transition-colors',
        className,
      )}
      {...props}
    />
  );
  if (!label) return control;
  return (
    <div className={cn('space-y-1', containerClassName)}>
      <label
        htmlFor={inputId}
        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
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
        'h-9 w-full rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-[#0F172A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB] transition-colors',
        className,
      )}
      {...props}
    />
  );
  if (!label) return control;
  return (
    <div className={cn('space-y-1', containerClassName)}>
      <label
        htmlFor={selectId}
        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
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
    neutral: 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    primary: 'bg-blue-50 text-[#2563EB] border border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-900',
    success: 'bg-emerald-50 text-[#16A34A] border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900',
    warning: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900',
    error: 'bg-red-50 text-[#DC2626] border border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-900',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold',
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
    <Card className="border-t-2 border-t-[#2563EB] hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
      <CardContent className="p-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-white">
            {value}
          </p>
          {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        {icon && (
          <div className="rounded-lg bg-blue-50/80 dark:bg-slate-800 p-2 text-[#2563EB] ring-1 ring-blue-100 dark:ring-slate-700">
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
        <div key={i} className="h-10 rounded-md bg-slate-200 dark:bg-slate-800" />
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
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] dark:border-slate-700 py-12 px-6 text-center bg-slate-50/50 dark:bg-slate-900/30">
      <Inbox className="h-9 w-9 text-slate-400 mb-3" />
      <h4 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">{description}</p>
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
    <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40 px-4 py-3 text-sm text-[#DC2626] dark:text-red-300">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">{description}</p>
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
