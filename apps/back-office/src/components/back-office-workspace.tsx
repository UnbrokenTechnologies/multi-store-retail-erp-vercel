'use client';

import React, { useState } from 'react';
import { ArrowLeftRight, BarChart3, Boxes, Package, Percent, ShoppingCart, Truck } from 'lucide-react';
import { ErpShell, LoadingSkeleton, LoginScreen, useErp, type NavItem } from '@multi-store-retail-erp/ui';
import { CatalogView } from '../features/catalog/catalog-view';
import { ProductCreateForm } from '../features/catalog/product-create-form';
import { SuppliersView } from '../features/suppliers/suppliers-view';
import { PurchasesView } from '../features/purchases/purchases-view';
import { StockLedgerView } from '../features/inventory/stock-ledger-view';
import { StockTransfersView } from '../features/transfers/stock-transfers-view';
import { PromotionsView } from '../features/promotions/promotions-view';
import { InventoryReportsView } from '../features/reports/inventory-reports-view';

const NAV_ITEMS: NavItem[] = [
  { key: 'catalog', label: 'Product Catalog', icon: <Package className="h-4 w-4" /> },
  { key: 'suppliers', label: 'Suppliers', icon: <Truck className="h-4 w-4" /> },
  { key: 'purchases', label: 'Purchases & GRN', icon: <ShoppingCart className="h-4 w-4" /> },
  { key: 'inventory', label: 'Stock Ledger', icon: <Boxes className="h-4 w-4" /> },
  { key: 'transfers', label: 'Stock Transfers', icon: <ArrowLeftRight className="h-4 w-4" /> },
  { key: 'promotions', label: 'Store Pricing & Offers', icon: <Percent className="h-4 w-4" /> },
  { key: 'reports', label: 'Inventory Reports', icon: <BarChart3 className="h-4 w-4" /> },
];

export function BackOfficeWorkspace() {
  const { user, loading } = useErp();
  const [activeNav, setActiveNav] = useState('catalog');

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user) return <LoginScreen appTitle="Back Office" />;

  return (
    <ErpShell
      appTitle="Back Office"
      currentApp="back-office"
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      breadcrumbs={[activeNav]}
    >
      {activeNav === 'catalog' && (
        <div className="space-y-4">
          <ProductCreateForm />
          <CatalogView />
        </div>
      )}
      {activeNav === 'suppliers' && <SuppliersView />}
      {activeNav === 'purchases' && <PurchasesView />}
      {activeNav === 'inventory' && <StockLedgerView />}
      {activeNav === 'transfers' && <StockTransfersView />}
      {activeNav === 'promotions' && <PromotionsView />}
      {activeNav === 'reports' && <InventoryReportsView />}
    </ErpShell>
  );
}
