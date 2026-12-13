'use client';

import React from 'react';
import { cn } from '../lib/cn';

/** Renders the clickable Unbroken Technologies brand emblem and label for bottom-right attribution. */
export function UnbrokenBrandBadge({
  variant = 'corner',
  className,
}: {
  variant?: 'corner' | 'inline';
  className?: string;
}) {
  return (
    <a
      href="https://www.unbroken-tech.in"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Powered by Unbroken Technologies (opens in new tab)"
      data-unbroken-brand
      className={cn(
        'inline-flex items-center gap-2 select-none whitespace-nowrap transition-all cursor-pointer group',
        variant === 'corner'
          ? 'rounded-full border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-1.5 shadow-[0_2px_10px_rgba(15,23,42,0.06)] hover:border-[#2563EB]/40 hover:shadow-[0_4px_14px_rgba(15,23,42,0.1)]'
          : 'hover:opacity-90',
        className,
      )}
    >
      <img
        src="/unbroken-logo.png"
        alt="Unbroken Technologies"
        className={cn('object-contain shrink-0', variant === 'corner' ? 'h-5 w-5' : 'h-4 w-4')}
      />
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
        Powered by{' '}
        <strong className="font-semibold text-[#0F172A] dark:text-slate-100 group-hover:text-[#2563EB] dark:group-hover:text-blue-400 transition-colors">
          Unbroken Technologies
        </strong>
      </span>
    </a>
  );
}
