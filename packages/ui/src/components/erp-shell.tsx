'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarRange,
  ChevronRight,
  Grid,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
  User,
} from 'lucide-react';
import { ERP_APPS, getAppUrl } from '@multi-store-retail-erp/config';
import type { AppCode } from '@multi-store-retail-erp/types';
import { getFinancialYearBounds } from '@multi-store-retail-erp/utils';
import { apiFetch } from '../lib/api-client';
import { useErp } from '../providers/erp-context';
import { cn } from '../lib/cn';
import { Badge, Button, Input, Select } from './primitives';

export interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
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
  const [appsOpen, setAppsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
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
      if (detail) setBranding(detail);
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

  const allowedApps = user?.allowedApps ?? [currentApp];
  const filteredRegisters = registers.filter(
    (r) => !selection.locationId || r.location_id === selection.locationId,
  );
  const activeFy = getFinancialYearBounds(new Date(), 4);

  return (
    <div className="h-screen overflow-hidden flex bg-[#F4F6FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100">
      <aside
        data-erp-sidebar
        className={cn(
          'h-full overflow-hidden border-r border-slate-800 bg-[#0F172A] text-slate-100 flex flex-col transition-all duration-200 shrink-0',
          sidebarOpen ? 'w-64' : 'w-16',
        )}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800/90 shrink-0">
          {sidebarOpen && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              {branding.logoUrl ? (
                <img
                  src={branding.logoUrl}
                  alt={branding.name ?? 'Company logo'}
                  className="h-7 w-7 rounded-md object-contain bg-white p-0.5 shrink-0"
                />
              ) : (
                <div className="h-7 w-7 rounded-md bg-[#2563EB] flex items-center justify-center font-bold text-white text-xs shrink-0">
                  RE
                </div>
              )}
              <div className="min-w-0">
                <div className="font-semibold text-sm tracking-tight truncate text-white">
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
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>

        <div data-erp-sidebar-scroll className="flex-1 min-h-0 px-2.5 py-3 overflow-y-auto overscroll-contain">
          {sidebarOpen && (
            <div className="px-2.5 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Operations
            </div>
          )}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = item.key === activeNav;
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => onSelectNav(item.key)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2 rounded-md text-[13px] transition-colors cursor-pointer',
                    active
                      ? 'bg-[#2563EB] text-white font-medium shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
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
          <div className="p-3.5 border-t border-slate-800 bg-slate-900/60 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Building2 className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
              <span className="truncate font-medium text-slate-200">{branding.name || user.companyName}</span>
            </div>
            <div className="mt-1.5 font-medium text-xs text-slate-100 truncate">
              {user.employeeName}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {user.roles.join(', ') || 'Authorized Employee'}
            </div>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 shrink-0 border-b border-[#E2E8F0] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-5 flex items-center justify-between gap-4 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-4 min-w-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-600 dark:text-slate-300">{appTitle}</span>
              {(breadcrumbs ?? [activeNav]).map((crumb) => (
                <React.Fragment key={crumb}>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-[#0F172A] dark:text-slate-100 capitalize">
                    {crumb.replace('-', ' ')}
                  </span>
                </React.Fragment>
              ))}
            </div>

            <span
              title={`Active Financial Year: ${activeFy.startDate} to ${activeFy.endDate}`}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-900 bg-blue-50/80 dark:bg-blue-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:text-blue-300 shrink-0"
            >
              <CalendarRange className="h-3 w-3" />
              {activeFy.label} · Apr–Mar
            </span>

            <div className="relative w-60 hidden lg:block">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <Input
                value={globalQuery}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  onGlobalSearch?.(e.target.value);
                }}
                placeholder="Search SKU, invoice, module..."
                className="h-8 pl-8 text-xs bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Store Switcher (filtered to authorized stores/locations) */}
            {user && (stores.length > 0 || user.locationIds.length > 0) && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
                <Select
                  aria-label="Active store"
                  value={selection.locationId ?? ''}
                  onChange={(e) => {
                    const nextLoc = e.target.value || null;
                    const firstReg = registers.find((r) => r.location_id === nextLoc)?.id ?? null;
                    setSelection({ locationId: nextLoc, registerId: firstReg });
                  }}
                  className="h-8 w-44 text-xs"
                >
                  {stores.length > 0
                    ? stores.map((st) => (
                        <option key={st.id} value={st.location_id}>
                          {st.code} · {st.locations?.name ?? 'Store'}
                        </option>
                      ))
                    : user.locationIds.map((loc) => (
                        <option key={loc} value={loc}>
                          Store: {loc.slice(0, 8)}
                        </option>
                      ))}
                </Select>
              </div>
            )}

            {/* Billing Counter Selector */}
            {user && filteredRegisters.length > 0 && (
              <div className="hidden xl:flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5 text-slate-400" />
                <Select
                  aria-label="Active billing counter"
                  value={selection.registerId ?? ''}
                  onChange={(e) => setSelection({ registerId: e.target.value || null })}
                  className="h-8 w-32 text-xs"
                >
                  {filteredRegisters.map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.code}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {/* Application Switcher */}
            <div className="relative">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAppsOpen((p) => !p)}
                aria-label="Application switcher"
              >
                <Grid className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="hidden sm:inline">Switch App</span>
              </Button>
              {appsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2 z-50">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Authorized ERP Applications
                  </div>
                  {ERP_APPS.filter((app) => allowedApps.includes(app.code)).map((app) => (
                    <a
                      key={app.code}
                      href={getAppUrl(app.code)}
                      className={cn(
                        'block rounded-md px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors',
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

            <div className="relative">
              <Button
                size="sm"
                variant="ghost"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => setNotifOpen((p) => !p)}
              >
                <Bell className="h-4 w-4" />
              </Button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 z-50 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                    System Status
                  </div>
                  <div className="text-slate-500 space-y-1">
                    <div>Company: {user?.companyName ?? 'Single Company'}</div>
                    <div>Authorized Stores: {stores.length || user?.storeIds.length || 0}</div>
                    <div>Active Counter: {filteredRegisters.find((r) => r.id === selection.registerId)?.code ?? 'None'}</div>
                    {maintenanceStatus?.epoch && (
                      <div>Recovery Epoch: #{maintenanceStatus.epoch.epochNumber}</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <Button
              size="sm"
              variant="ghost"
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              title="Toggle light/dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {user && (
              <div className="flex items-center gap-2 pl-2 border-l border-[#E2E8F0] dark:border-slate-800">
                <div className="hidden sm:flex items-center gap-1.5 text-xs px-2 py-1 rounded bg-slate-100 dark:bg-slate-800">
                  <User className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span className="font-medium">{user.employeeName}</span>
                </div>
                <Button size="sm" variant="outline" onClick={() => void logout()}>
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Sign out</span>
                </Button>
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
          <main className="p-6 max-w-[1600px] w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
