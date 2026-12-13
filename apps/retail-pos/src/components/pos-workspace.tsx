'use client';

import React, { useState } from 'react';
import { BarChart3, History, RotateCcw, ShoppingBag, Users, Wallet } from 'lucide-react';
import { ErpShell, LoadingSkeleton, LoginScreen, useErp, type NavItem } from '@multi-store-retail-erp/ui';
import { BillingPanel } from '../features/pos/billing-panel';
import { CustomersMembershipsView } from '../features/customers/customers-memberships-view';
import { InvoiceHistoryView } from '../features/invoices/invoice-history-view';
import { ReturnsExchangeView } from '../features/returns/returns-exchange-view';
import { CashRegisterView } from '../features/cash-register/cash-register-view';
import { PosReportsView } from '../features/reports/pos-reports-view';

const NAV_ITEMS: NavItem[] = [
  { key: 'billing', label: 'POS Billing', icon: <ShoppingBag className="h-4 w-4" /> },
  { key: 'customers', label: 'Customers & Memberships', icon: <Users className="h-4 w-4" /> },
  { key: 'invoices', label: 'Invoice History', icon: <History className="h-4 w-4" /> },
  { key: 'returns', label: 'Returns & Exchange', icon: <RotateCcw className="h-4 w-4" /> },
  { key: 'cash-register', label: 'Cash Register', icon: <Wallet className="h-4 w-4" /> },
  { key: 'reports', label: 'POS Reports', icon: <BarChart3 className="h-4 w-4" /> },
];

export function PosWorkspace() {
  const { user, loading } = useErp();
  const [activeNav, setActiveNav] = useState('billing');

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen appTitle="Retail POS" />;
  }

  return (
    <ErpShell
      appTitle="Retail POS"
      currentApp="retail-pos"
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      breadcrumbs={[activeNav]}
    >
      {activeNav === 'billing' && <BillingPanel />}
      {activeNav === 'customers' && <CustomersMembershipsView />}
      {activeNav === 'invoices' && <InvoiceHistoryView />}
      {activeNav === 'returns' && <ReturnsExchangeView />}
      {activeNav === 'cash-register' && <CashRegisterView />}
      {activeNav === 'reports' && <PosReportsView />}
    </ErpShell>
  );
}
