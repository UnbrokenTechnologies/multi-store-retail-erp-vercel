'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Grid,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
} from 'lucide-react';
import { ERP_APPS, getAppUrl } from '@multi-store-retail-erp/config';
import type { AppCode } from '@multi-store-retail-erp/types';
import { getFinancialYearBounds } from '@multi-store-retail-erp/utils';
import { apiFetch } from '../lib/api-client';
import { useErp } from '../providers/erp-context';
import { cn } from '../lib/cn';
import { Badge, Input } from './primitives';
import { UnbrokenBrandBadge } from './unbroken-brand-badge';

export interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  children?: NavItem[];
}

interface StoreOption {
  id: string;
  code: string;
  location_id: string;
  locations?: { name: string; kind: string } | null;
}

interface RegisterOption {
  id: string;
  code: string;
  location_id: string;
}

export function ErpShell({
  appTitle,
  currentApp,
  navItems,
  activeNav,
  onSelectNav,
  breadcrumbs,
  onGlobalSearch,
  children,
}: {
  appTitle: string;
  currentApp: AppCode;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (key: string) => void;
  breadcrumbs?: string[];
  onGlobalSearch?: (query: string) => void;
  children: React.ReactNode;
}) {
  const { user, darkMode, toggleDarkMode, logout, selection, setSelection } = useErp();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [appsOpen, setAppsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [registers, setRegisters] = useState<RegisterOption[]>([]);
  const [branding, setBranding] = useState<{
    name?: string | null;
    logoUrl?: string | null;
    faviconUrl?: string | null;
  }>({});
  const [maintenanceStatus, setMaintenanceStatus] = useState<{
    maintenance?: { active: boolean; mode: string; reason: string };
    epoch?: { epochNumber: number; syncGeneration: string };
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      apiFetch<StoreOption[]>('/stores').catch(() => []),
      apiFetch<RegisterOption[]>('/registers').catch(() => []),
      apiFetch<{ name?: string; logoUrl?: string | null; faviconUrl?: string | null }>('/companies/branding').catch(
        () => null,
      ),
      apiFetch<{
        maintenance?: { active: boolean; mode: string; reason: string };
        epoch?: { epochNumber: number; syncGeneration: string };
      }>('/maintenance/status').catch(() => null),
    ]).then(([st, reg, brand, maint]) => {
      if (!active) return;
      setStores(st);
      setRegisters(reg);
      if (brand && (brand.name || brand.logoUrl || brand.faviconUrl)) {
        setBranding(brand);
        try {
          window.localStorage.setItem(
            'erp_company_branding',
            JSON.stringify({
              name: brand.name ?? null,
              logoUrl: brand.logoUrl ?? null,
              faviconUrl: brand.faviconUrl ?? null,
            }),
          );
        } catch {
          // ignore storage quota errors
        }
      }
      if (maint) {
        setMaintenanceStatus(maint);
      }
      if (!selection.locationId && st.length > 0) {
        setSelection({ locationId: st[0].location_id });
      }
      if (!selection.registerId && reg.length > 0) {
        setSelection({ registerId: reg[0].id });
      }
    });
    return () => {
      active = false;
    };
  }, [user?.employeeId]);

  useEffect(() => {
    const onMaintUpdate = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        maintenance?: { active: boolean; mode: string; reason: string };
        epoch?: { epochNumber: number; syncGeneration: string };
      }>).detail;
      if (detail) setMaintenanceStatus(detail);
    };
    window.addEventListener('erp-maintenance-updated', onMaintUpdate);
    return () => window.removeEventListener('erp-maintenance-updated', onMaintUpdate);
  }, []);

  useEffect(() => {
    const onBrandingUpdate = (evt: Event) => {
      const detail = (evt as CustomEvent<{ name?: string; logoUrl?: string | null; faviconUrl?: string | null }>).detail;
      if (detail) {
        setBranding(detail);
        try {
          window.localStorage.setItem(
            'erp_company_branding',
            JSON.stringify({
              name: detail.name ?? null,
              logoUrl: detail.logoUrl ?? null,
              faviconUrl: detail.faviconUrl ?? null,
            }),
          );
        } catch {
          // ignore storage quota errors
        }
      }
    };
    window.addEventListener('erp-branding-updated', onBrandingUpdate);
    return () => window.removeEventListener('erp-branding-updated', onBrandingUpdate);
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

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(event.target as Node)) {
        setAppsOpen(false);
        setNotifOpen(false);
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAppsOpen(false);
        setNotifOpen(false);
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const allowedApps = user?.allowedApps ?? [currentApp];
  const filteredRegisters = registers.filter(
    (r) => !selection.locationId || r.location_id === selection.locationId,
  );
  const activeFy = getFinancialYearBounds(new Date(), 4);

  const getInitials = (name?: string | null) => {
    if (!name) return 'ER';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('');
  };

  return (
    <div className="h-screen overflow-hidden flex bg-[#F3F5F9] dark:bg-[#070C18] text-[#0F172A] dark:text-slate-100">
      <aside
        data-erp-sidebar
        className={cn(
          'h-full overflow-hidden border-r border-slate-800/90 bg-gradient-to-b from-[#0B1220] via-[#0F172A] to-[#0B1324] text-slate-100 flex flex-col transition-all duration-200 shrink-0 shadow-[2px_0_12px_rgba(15,23,42,0.12)]',
          sidebarOpen ? 'w-64' : 'w-16',
        )}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800/90 bg-slate-950/30 shrink-0">
          {sidebarOpen && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              {branding.logoUrl ? (
                <img
                  src={branding.logoUrl}
                  alt={branding.name ?? 'Company logo'}
                  className="h-8 w-8 rounded-lg object-contain bg-white p-0.5 shrink-0 ring-1 ring-white/15"
                />
              ) : (
                <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] flex items-center justify-center font-bold text-white text-xs shrink-0 shadow-[0_2px_8px_rgba(37,99,235,0.45)] ring-1 ring-white/15">
                  RE
                </div>
              )}
              <div className="min-w-0">
                <div className="font-semibold text-[13.5px] tracking-tight truncate text-white">
                  {appTitle}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                  {branding.name || user?.companyName || 'Multi-Store Retail ERP'}
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            aria-label="Toggle sidebar"
            onClick={() => setSidebarOpen((p) => !p)}
            className="p-1.5 rounded-lg hover:bg-slate-800/90 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>

        <div data-erp-sidebar-scroll className="flex-1 min-h-0 px-2.5 py-3.5 overflow-y-auto overscroll-contain">
          {sidebarOpen && (
            <div className="px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Operations
            </div>
          )}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const childActive = Boolean(
                item.children?.some((child) => child.key === activeNav),
              );
              const active = item.key === activeNav || (!hasChildren && childActive);
              const isExpanded =
                expandedGroups[item.key] !== undefined ? expandedGroups[item.key] : childActive;

              if (hasChildren) {
                return (
                  <div key={item.key} className="space-y-1">
                    <button
                      type="button"
                      title={item.label}
                      aria-expanded={isExpanded}
                      onClick={() => {
                        if (!sidebarOpen) {
                          setSidebarOpen(true);
                          setExpandedGroups((prev) => ({ ...prev, [item.key]: true }));
                          if (!childActive && item.children?.[0]) {
                            onSelectNav(item.children[0].key);
                          }
                          return;
                        }
                        setExpandedGroups((prev) => ({ ...prev, [item.key]: !isExpanded }));
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-all cursor-pointer',
                        childActive || item.key === activeNav
                          ? 'bg-[#2563EB]/20 text-white font-medium border border-[#2563EB]/40 shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800/75 hover:text-white',
                      )}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        {sidebarOpen && <span className="truncate">{item.label}</span>}
                      </span>
                      {sidebarOpen &&
                        (isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ))}
                    </button>
                    {sidebarOpen && isExpanded && (
                      <div className="ml-3 pl-3 border-l border-slate-800/90 space-y-0.5 py-0.5">
                        {item.children!.map((child) => {
                          const isChildActive = child.key === activeNav;
                          return (
                            <button
                              key={child.key}
                              type="button"
                              title={child.label}
                              onClick={() => onSelectNav(child.key)}
                              className={cn(
                                'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] transition-all cursor-pointer text-left',
                                isChildActive
                                  ? 'bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white font-medium shadow-[0_2px_8px_-2px_rgba(37,99,235,0.45)]'
                                  : 'text-slate-300/90 hover:bg-slate-800/75 hover:text-white',
                              )}
                            >
                              <span className="shrink-0 opacity-85">{child.icon}</span>
                              <span className="truncate">{child.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => onSelectNav(item.key)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] transition-all cursor-pointer',
                    active
                      ? 'bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white font-medium shadow-[0_2px_8px_-2px_rgba(37,99,235,0.45)]'
                      : 'text-slate-300 hover:bg-slate-800/75 hover:text-white',
                  )}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {sidebarOpen && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {sidebarOpen && user && (
          <div className="p-3.5 border-t border-slate-800/90 bg-slate-950/40 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-[11px] font-bold text-blue-300 shrink-0">
                {getInitials(user.employeeName)}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-xs text-slate-100 truncate">
                  {user.employeeName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {user.roles.join(', ') || 'Authorized Employee'}
                </div>
              </div>
            </div>
            <div className="mt-2.5 pt-2 border-t border-slate-800/70 flex items-center gap-1.5 text-[11px] text-slate-400">
              <Building2 className="h-3 w-3 text-[#3B82F6] shrink-0" />
              <span className="truncate font-medium text-slate-300">{branding.name || user.companyName}</span>
            </div>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 shrink-0 border-b border-slate-200/80 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 lg:px-5 flex items-center justify-between gap-3 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Left: Single-line breadcrumbs + global search */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <nav
              aria-label="Breadcrumb"
              className="hidden md:flex items-center gap-1.5 text-[12.5px] text-slate-500 dark:text-slate-400 min-w-0 whitespace-nowrap"
            >
              <span className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
                {appTitle}
              </span>
              {(breadcrumbs ?? [activeNav]).map((crumb, idx, arr) => {
                const isLast = idx === arr.length - 1;
                return (
                  <React.Fragment key={`${crumb}-${idx}`}>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                    <span
                      className={cn(
                        'capitalize',
                        isLast
                          ? 'font-semibold text-[#0F172A] dark:text-slate-100 truncate'
                          : 'font-medium text-slate-600 dark:text-slate-300 shrink-0',
                      )}
                    >
                      {crumb.replace(/[:_-]/g, ' ')}
                    </span>
                  </React.Fragment>
                );
              })}
            </nav>

            <div className="md:hidden font-semibold text-sm text-[#0F172A] dark:text-slate-100 truncate">
              {appTitle}
            </div>

            <div className="relative hidden xl:block w-48 2xl:w-64 shrink-0 ml-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={globalQuery}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  onGlobalSearch?.(e.target.value);
                }}
                placeholder="Search SKU, invoice, module..."
                className="h-8 pl-8 pr-2.5 text-xs bg-slate-50/90 dark:bg-slate-950/80 border-slate-200/90 dark:border-slate-700/80 rounded-lg focus-visible:bg-white dark:focus-visible:bg-slate-950"
              />
            </div>

            <span
              title={`Active Financial Year: ${activeFy.startDate} to ${activeFy.endDate}`}
              className="hidden 2xl:inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              <CalendarRange className="h-3 w-3 text-[#2563EB] dark:text-blue-400 shrink-0" />
              {activeFy.label} · Apr–Mar
            </span>
          </div>

          {/* Right: Segmented Store/Counter + Utilities + Account Menu */}
          <div ref={headerMenuRef} className="flex items-center gap-2 shrink-0">
            {/* Unified Store & Counter Switcher */}
            {user && (stores.length > 0 || user.locationIds.length > 0) && (
              <div className="inline-flex items-center h-8 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/70 divide-x divide-slate-200/90 dark:divide-slate-700/80 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="relative flex items-center pl-2.5 pr-1">
                  <MapPin className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400 shrink-0 pointer-events-none" />
                  <select
                    aria-label="Active store"
                    value={selection.locationId ?? ''}
                    onChange={(e) => {
                      const nextLoc = e.target.value || null;
                      const firstReg = registers.find((r) => r.location_id === nextLoc)?.id ?? null;
                      setSelection({ locationId: nextLoc, registerId: firstReg });
                    }}
                    className="appearance-none bg-transparent h-8 pl-1.5 pr-5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none max-w-[150px] truncate cursor-pointer"
                  >
                    {stores.length > 0
                      ? stores.map((st) => (
                          <option key={st.id} value={st.location_id} className="bg-white dark:bg-slate-900">
                            {st.code} · {st.locations?.name ?? 'Store'}
                          </option>
                        ))
                      : user.locationIds.map((loc) => (
                          <option key={loc} value={loc} className="bg-white dark:bg-slate-900">
                            Store: {loc.slice(0, 8)}
                          </option>
                        ))}
                  </select>
                  <ChevronDown className="h-3 w-3 text-slate-400 pointer-events-none absolute right-1.5" />
                </div>

                {filteredRegisters.length > 0 && (
                  <div className="hidden xl:flex relative items-center pl-2.5 pr-1">
                    <Monitor className="h-3.5 w-3.5 text-slate-400 shrink-0 pointer-events-none" />
                    <select
                      aria-label="Active billing counter"
                      value={selection.registerId ?? ''}
                      onChange={(e) => setSelection({ registerId: e.target.value || null })}
                      className="appearance-none bg-transparent h-8 pl-1.5 pr-5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none max-w-[92px] truncate cursor-pointer"
                    >
                      {filteredRegisters.map((reg) => (
                        <option key={reg.id} value={reg.id} className="bg-white dark:bg-slate-900">
                          {reg.code}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="h-3 w-3 text-slate-400 pointer-events-none absolute right-1.5" />
                  </div>
                )}
              </div>
            )}

            <div className="h-5 w-px bg-slate-200/80 dark:bg-slate-800 hidden sm:block mx-0.5" />

            {/* Application Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAppsOpen((p) => !p);
                  setNotifOpen(false);
                  setUserMenuOpen(false);
                }}
                aria-label="Application switcher"
                title="Switch ERP Application"
                className={cn(
                  'h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                  appsOpen
                    ? 'border-[#2563EB]/40 bg-blue-50/70 text-[#2563EB] dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
                )}
              >
                <Grid className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
                <span className="hidden sm:inline">Apps</span>
              </button>
              {appsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 z-50">
                  <div className="px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Authorized ERP Applications
                  </div>
                  {ERP_APPS.filter((app) => allowedApps.includes(app.code)).map((app) => (
                    <a
                      key={app.code}
                      href={getAppUrl(app.code)}
                      className={cn(
                        'block rounded-lg px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors',
                        app.code === currentApp &&
                          'bg-blue-50/70 dark:bg-blue-950/50 text-[#2563EB]',
                      )}
                    >
                      <div className="font-semibold text-xs flex items-center justify-between">
                        <span>{app.name}</span>
                        <Badge variant={app.code === currentApp ? 'primary' : 'neutral'}>
                          :{app.defaultPort}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{app.description}</div>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications / System Status */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                title="System status & notifications"
                onClick={() => {
                  setNotifOpen((p) => !p);
                  setAppsOpen(false);
                  setUserMenuOpen(false);
                }}
                className={cn(
                  'relative h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                  notifOpen
                    ? 'bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100',
                )}
              >
                <Bell className="h-4 w-4" />
                <span
                  className={cn(
                    'absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ring-2 ring-white dark:ring-slate-900',
                    maintenanceStatus?.maintenance?.active ? 'bg-amber-500' : 'bg-emerald-500',
                  )}
                />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3.5 z-50 text-xs">
                  <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      System Status
                    </span>
                    <Badge variant={maintenanceStatus?.maintenance?.active ? 'warning' : 'success'}>
                      {maintenanceStatus?.maintenance?.active ? 'Maintenance' : 'Healthy'}
                    </Badge>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span>Company</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                        {branding.name || user?.companyName || 'Single Company'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Financial Year</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {activeFy.label} (Apr–Mar)
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Authorized Stores</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {stores.length || user?.storeIds.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Active Counter</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {filteredRegisters.find((r) => r.id === selection.registerId)?.code ?? 'None'}
                      </span>
                    </div>
                    {maintenanceStatus?.epoch && (
                      <div className="flex justify-between gap-2">
                        <span>Recovery Epoch</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          #{maintenanceStatus.epoch.epochNumber}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Switch */}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              title="Toggle light/dark mode"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* User Account Menu */}
            {user && (
              <div className="relative pl-1.5 border-l border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  aria-label="Account menu"
                  aria-expanded={userMenuOpen}
                  onClick={() => {
                    setUserMenuOpen((p) => !p);
                    setAppsOpen(false);
                    setNotifOpen(false);
                  }}
                  className={cn(
                    'h-8 pl-1 pr-2 rounded-full border inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
                    userMenuOpen
                      ? 'border-[#2563EB]/40 bg-blue-50/60 dark:bg-blue-950/40'
                      : 'border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800',
                  )}
                >
                  <span className="h-6 w-6 rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {getInitials(user.employeeName)}
                  </span>
                  <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
                    {user.employeeName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 z-50 text-xs">
                    <div className="px-2.5 py-2 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="h-8 w-8 rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(user.employeeName)}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {user.employeeName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {user.roles.join(', ') || 'Authorized Employee'}
                        </div>
                      </div>
                    </div>

                    <div className="px-2.5 py-2 space-y-1 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span>Company</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                          {branding.name || user.companyName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>Financial Year</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {activeFy.label}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          void logout();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <div data-erp-main-scroll className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {maintenanceStatus?.maintenance?.active && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0" />
                <span>
                  <strong>Maintenance Mode Active ({maintenanceStatus.maintenance.mode.replace('_', ' ')}):</strong>{' '}
                  {maintenanceStatus.maintenance.reason || 'Central backup / recovery validation in progress.'}
                </span>
              </div>
              {maintenanceStatus.epoch && (
                <Badge variant="warning">Epoch #{maintenanceStatus.epoch.epochNumber}</Badge>
              )}
            </div>
          )}
          <main className="p-6 lg:p-7 max-w-[1600px] w-full mx-auto">{children}</main>
        </div>

        <footer className="h-9 shrink-0 border-t border-slate-200/80 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm px-5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="truncate hidden sm:inline">
            {branding.name || user?.companyName || 'RetailERP Enterprise'} · FY {activeFy.label}
          </span>
          <UnbrokenBrandBadge variant="inline" className="ml-auto" />
        </footer>
      </div>
    </div>
  );
}
