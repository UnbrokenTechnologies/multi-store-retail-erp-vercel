import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  jsonb,
  bigint,
  numeric,
  date,
  primaryKey,
} from 'drizzle-orm/pg-core';

// --- Organization (Single Company, Multi-Store) ---
// Note: tenants / tenant_members are preserved only for internal composite FK compatibility.
// Legacy SaaS tables (subscriptions, platform_admins) are intentionally inactive.

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tenantMembers = pgTable(
  'tenant_members',
  {
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id').notNull(),
    role: text('role').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.userId] })],
);

export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  gstin: text('gstin'),
});

export const locations = pgTable('locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
});

export const stores = pgTable('stores', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  code: text('code').notNull(),
  locationId: uuid('location_id').notNull(),
  companyId: uuid('company_id').notNull(),
});

export const warehouses = pgTable('warehouses', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  code: text('code').notNull(),
  locationId: uuid('location_id').notNull(),
  companyId: uuid('company_id').notNull(),
});

export const registers = pgTable('registers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  code: text('code').notNull(),
  locationId: uuid('location_id').notNull(),
});

export const settings = pgTable('settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  key: text('key').notNull(),
  value: jsonb('value').notNull(),
});

// --- RBAC & Employees ---

export const employees = pgTable('employees', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  userId: uuid('user_id'),
  employeeCode: text('employee_code').notNull(),
  name: text('name').notNull(),
  active: boolean('active').notNull().default(true),
});

export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  code: text('code').notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  roleId: uuid('role_id').notNull(),
  permissionId: uuid('permission_id').notNull(),
});

export const employeeRoles = pgTable('employee_roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  employeeId: uuid('employee_id').notNull(),
  roleId: uuid('role_id').notNull(),
});

export const employeeLocations = pgTable('employee_locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  employeeId: uuid('employee_id').notNull(),
  locationId: uuid('location_id').notNull(),
});

export const employeeLogs = pgTable('employee_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  action: text('action').notNull(),
  details: jsonb('details').notNull().default({}),
  employeeId: uuid('employee_id').notNull(),
});

// --- Catalog & Partners ---

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  details: jsonb('details').notNull().default({}),
});

export const brands = pgTable('brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  details: jsonb('details').notNull().default({}),
});

export const units = pgTable('units', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  details: jsonb('details').notNull().default({}),
});

export const taxRates = pgTable('tax_rates', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  rate: numeric('rate', { precision: 7, scale: 4 }).notNull(),
});

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  hsn: text('hsn'),
  active: boolean('active').notNull().default(true),
  categoryId: uuid('category_id'),
  brandId: uuid('brand_id'),
  unitId: uuid('unit_id'),
  taxRateId: uuid('tax_rate_id'),
});

export const productVariants = pgTable('product_variants', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  productId: uuid('product_id').notNull(),
  sku: text('sku').notNull(),
  attributes: jsonb('attributes').notNull().default({}),
  sellingPrice: numeric('selling_price', { precision: 18, scale: 2 }).notNull(),
});

export const barcodes = pgTable('barcodes', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  barcode: text('barcode').notNull(),
  variantId: uuid('variant_id').notNull(),
});

export const productBatches = pgTable('product_batches', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  batchCode: text('batch_code').notNull(),
  expiryDate: date('expiry_date'),
  variantId: uuid('variant_id').notNull(),
});

export const serialNumbers = pgTable('serial_numbers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  serial: text('serial').notNull(),
  variantId: uuid('variant_id').notNull(),
});

export const priceLists = pgTable('price_lists', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  active: boolean('active').default(true),
});

export const priceListItems = pgTable('price_list_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  priceListId: uuid('price_list_id').notNull(),
  variantId: uuid('variant_id').notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  details: jsonb('details').notNull().default({}),
});

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  name: text('name').notNull(),
  details: jsonb('details').notNull().default({}),
});

// --- Inventory & Sales Core ---

export const stockBalances = pgTable(
  'stock_balances',
  {
    tenantId: uuid('tenant_id').notNull(),
    locationId: uuid('location_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    quantity: numeric('quantity', { precision: 18, scale: 3 }).notNull().default('0'),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.locationId, t.variantId] })],
);

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  locationId: uuid('location_id').notNull(),
  variantId: uuid('variant_id').notNull(),
  quantityDelta: numeric('quantity_delta', { precision: 18, scale: 3 }).notNull(),
  eventKey: text('event_key').notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const salesInvoices = pgTable('sales_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  locationId: uuid('location_id').notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  status: text('status').notNull().default('draft'),
  invoiceNo: text('invoice_no'),
  customerId: uuid('customer_id'),
});

export const salesInvoiceItems = pgTable('sales_invoice_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  quantity: numeric('quantity', { precision: 18, scale: 3 }).notNull(),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
  taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
  invoiceId: uuid('invoice_id').notNull(),
  variantId: uuid('variant_id').notNull(),
});

export const salesPayments = pgTable('sales_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  invoiceId: uuid('invoice_id').notNull(),
  method: text('method').notNull(),
  provider: text('provider'),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  status: text('status').notNull(),
});

export const paymentProviders = pgTable('payment_providers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  code: text('code').notNull(),
  mockMode: boolean('mock_mode').notNull().default(true),
});

export const paymentOrders = pgTable('payment_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  status: text('status').notNull().default('draft'),
  method: text('method').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  invoiceId: uuid('invoice_id').notNull(),
});

export const auditSessions = pgTable('audit_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  status: text('status').notNull().default('draft'),
  blind: boolean('blind').notNull().default(true),
  locationId: uuid('location_id').notNull(),
});

export const auditCounts = pgTable('audit_counts', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  locationId: uuid('location_id').notNull(),
  variantId: uuid('variant_id').notNull(),
  expected: numeric('expected').notNull(),
  counted: numeric('counted').notNull(),
  status: text('status').notNull().default('pending'),
  sessionId: uuid('session_id'),
});

export const devices = pgTable('devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deviceKey: text('device_key').notNull(),
  active: boolean('active').notNull().default(true),
  registerId: uuid('register_id').notNull(),
});

export const syncEvents = pgTable('sync_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  eventKey: text('event_key').notNull(),
  payload: jsonb('payload').notNull(),
  status: text('status').notNull().default('draft'),
  deviceId: uuid('device_id').notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  action: text('action').notNull(),
  details: jsonb('details').notNull().default({}),
  employeeId: uuid('employee_id').notNull(),
});

// --- Single-Company Extensions (0012_single_company_erp.sql) ---

export const branches = pgTable('branches', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  companyId: uuid('company_id').notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  region: text('region'),
  address: text('address'),
  stateCode: text('state_code').notNull().default('27'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const companyGstRegistrations = pgTable('company_gst_registrations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  companyId: uuid('company_id').notNull(),
  gstin: text('gstin').notNull(),
  stateCode: text('state_code').notNull(),
  legalName: text('legal_name'),
  isPrimary: boolean('is_primary').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const storeProductOverrides = pgTable('store_product_overrides', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  locationId: uuid('location_id').notNull(),
  variantId: uuid('variant_id').notNull(),
  available: boolean('available').notNull().default(true),
  sellingPriceMinor: bigint('selling_price_minor', { mode: 'number' }),
  mrpMinor: bigint('mrp_minor', { mode: 'number' }),
  minStock: numeric('min_stock'),
  reorderLevel: numeric('reorder_level'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const purchaseRequisitions = pgTable('purchase_requisitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  documentNo: text('document_no').notNull(),
  locationId: uuid('location_id').notNull(),
  requestedByEmployeeId: uuid('requested_by_employee_id'),
  status: text('status').notNull().default('draft'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const purchaseInvoices = pgTable('purchase_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  documentNo: text('document_no').notNull(),
  supplierId: uuid('supplier_id').notNull(),
  locationId: uuid('location_id').notNull(),
  goodsReceiptId: uuid('goods_receipt_id'),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull().default(0),
  taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
  paidMinor: bigint('paid_minor', { mode: 'number' }).notNull().default(0),
  status: text('status').notNull().default('draft'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const supplierPayments = pgTable('supplier_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  supplierId: uuid('supplier_id').notNull(),
  purchaseInvoiceId: uuid('purchase_invoice_id'),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  method: text('method').notNull(),
  reference: text('reference'),
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userSessions = pgTable('user_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  employeeId: uuid('employee_id'),
  deviceLabel: text('device_label'),
  ipAddress: text('ip_address'),
  revoked: boolean('revoked').notNull().default(false),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
