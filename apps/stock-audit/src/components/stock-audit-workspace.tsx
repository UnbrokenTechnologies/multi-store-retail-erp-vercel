'use client';

import React, { useState } from 'react';
import { BarChart3, CheckSquare, ClipboardCheck, ScanBarcode } from 'lucide-react';
import { ErpShell, LoadingSkeleton, LoginScreen, useErp, type NavItem } from '@multi-store-retail-erp/ui';
import { AuditSessionsView } from '../features/audit/audit-sessions-view';
import { AuditCountingView } from '../features/audit/audit-counting-view';
import { AuditApprovalsView } from '../features/audit/audit-approvals-view';
import { AuditReportsView } from '../features/audit/audit-reports-view';

const NAV_ITEMS: NavItem[] = [
  { key: 'sessions', label: 'Audit Sessions', icon: <ClipboardCheck className="h-4 w-4" /> },
  { key: 'counting', label: 'Barcode Counting', icon: <ScanBarcode className="h-4 w-4" /> },
  { key: 'approvals', label: 'Approvals & Variance', icon: <CheckSquare className="h-4 w-4" /> },
  { key: 'reports', label: 'Audit Reports', icon: <BarChart3 className="h-4 w-4" /> },
];

export function StockAuditWorkspace() {
  const { user, loading } = useErp();
  const [activeNav, setActiveNav] = useState('sessions');

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!user) return <LoginScreen appTitle="Stock Audit" />;

  return (
    <ErpShell
      appTitle="Stock Audit"
      currentApp="stock-audit"
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      breadcrumbs={[activeNav]}
    >
      {activeNav === 'sessions' && <AuditSessionsView />}
      {activeNav === 'counting' && <AuditCountingView />}
      {activeNav === 'approvals' && <AuditApprovalsView />}
      {activeNav === 'reports' && <AuditReportsView />}
    </ErpShell>
  );
}
