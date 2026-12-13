'use client';

import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Award,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  CreditCard,
  DatabaseBackup,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Receipt,
  RotateCcw,
  Shield,
  ShoppingBag,
  Store,
  Users,
  Warehouse,
} from 'lucide-react';
import { ErpShell, LoadingSkeleton, LoginScreen, useErp, type NavItem } from '@multi-store-retail-erp/ui';
import { CompanyDashboardView } from '../features/dashboard/company-dashboard-view';
import { CompanyProfileView } from '../features/company/company-profile-view';
import { StoresCountersView } from '../features/stores/stores-counters-view';
import { WarehousesView } from '../features/warehouses/warehouses-view';
import { EmployeesView } from '../features/employees/employees-view';
import { AttendanceLeaveView } from '../features/hr/attendance-leave-view';
import { PayrollAdvancesView } from '../features/hr/payroll-advances-view';
import { PermissionMatrixView } from '../features/rbac/permission-matrix-view';
import { PaymentSettingsView } from '../features/payments/payment-settings-view';
import { CompanyReportsView } from '../features/reports/company-reports-view';
import { BackupRecoveryView } from '../features/backup-recovery/backup-recovery-view';

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Company Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { key: 'company', label: 'Company Settings', icon: <Building2 className="h-4 w-4" /> },
  { key: 'stores', label: 'Stores & Counters', icon: <Store className="h-4 w-4" /> },
  { key: 'warehouses', label: 'Warehouses', icon: <Warehouse className="h-4 w-4" /> },
  { key: 'employees', label: 'Employees & Salary', icon: <Users className="h-4 w-4" /> },
  { key: 'attendance', label: 'Attendance & Leave', icon: <CalendarCheck className="h-4 w-4" /> },
  { key: 'payroll', label: 'Payroll & Advances', icon: <Banknote className="h-4 w-4" /> },
  { key: 'rbac', label: 'Roles & Matrix', icon: <Shield className="h-4 w-4" /> },
  { key: 'payments', label: 'Payments & Devices', icon: <CreditCard className="h-4 w-4" /> },
  {
    key: 'reports',
    label: 'Reports',
    icon: <BarChart3 className="h-4 w-4" />,
    children: [
      { key: 'reports:overview', label: 'Summary & Stores', icon: <Store className="h-3.5 w-3.5" /> },
      { key: 'reports:sales', label: 'Sales & Products', icon: <IndianRupee className="h-3.5 w-3.5" /> },
      { key: 'reports:invoices', label: 'Sales Invoices', icon: <FileText className="h-3.5 w-3.5" /> },
      { key: 'reports:gst', label: 'GST Tax Summary', icon: <Receipt className="h-3.5 w-3.5" /> },
      { key: 'reports:returns', label: 'Sales Returns', icon: <RotateCcw className="h-3.5 w-3.5" /> },
      { key: 'reports:payments', label: 'Payments', icon: <CreditCard className="h-3.5 w-3.5" /> },
      { key: 'reports:memberships', label: 'Memberships', icon: <Award className="h-3.5 w-3.5" /> },
      { key: 'reports:purchases', label: 'Purchases & Suppliers', icon: <ShoppingBag className="h-3.5 w-3.5" /> },
      { key: 'reports:inventory', label: 'Stock & Valuation', icon: <Boxes className="h-3.5 w-3.5" /> },
      { key: 'reports:transfers', label: 'Transfers & Movements', icon: <ArrowLeftRight className="h-3.5 w-3.5" /> },
      { key: 'reports:audits', label: 'Stock Audits', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
      { key: 'reports:payroll', label: 'HR & Payroll', icon: <Banknote className="h-3.5 w-3.5" /> },
      { key: 'reports:activity', label: 'Activity Logs', icon: <Activity className="h-3.5 w-3.5" /> },
    ],
  },
  { key: 'backup-recovery', label: 'Backup & Recovery', icon: <DatabaseBackup className="h-4 w-4" /> },
];

export function CompanyAdminWorkspace() {
  const { user, loading } = useErp();
  const [activeNav, setActiveNav] = useState('dashboard');

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!user) return <LoginScreen appTitle="Company Admin" />;

  const reportChildren = NAV_ITEMS.find((n) => n.key === 'reports')?.children ?? [];
  const activeReportChild = reportChildren.find((c) => c.key === activeNav);
  const breadcrumbs = activeReportChild
    ? ['Reports', activeReportChild.label]
    : [activeNav];

  return (
    <ErpShell
      appTitle="Company Admin"
      currentApp="company-admin"
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      breadcrumbs={breadcrumbs}
    >
      {activeNav === 'dashboard' && <CompanyDashboardView />}
      {activeNav === 'company' && <CompanyProfileView />}
      {activeNav === 'stores' && <StoresCountersView />}
      {activeNav === 'warehouses' && <WarehousesView />}
      {activeNav === 'employees' && <EmployeesView />}
      {activeNav === 'attendance' && <AttendanceLeaveView />}
      {activeNav === 'payroll' && <PayrollAdvancesView />}
      {activeNav === 'rbac' && <PermissionMatrixView />}
      {activeNav === 'payments' && <PaymentSettingsView />}
      {(activeNav === 'reports' || activeNav.startsWith('reports:')) && (
        <CompanyReportsView activeReportKey={activeNav} />
      )}
      {activeNav === 'backup-recovery' && <BackupRecoveryView />}
    </ErpShell>
  );
}
