import { z } from 'zod';
import {
  isValidAadhaar,
  isValidCin,
  isValidGstin,
  isValidIfsc,
  isValidPan,
} from '@multi-store-retail-erp/utils';

export const UuidSchema = z.string().uuid();
export const NonNegativeMinorSchema = z.number().int().min(0);
export const PositiveMinorSchema = z.number().int().positive();
export const PositiveQuantitySchema = z.number().finite().positive();

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const SalaryStructureSchema = z.object({
  employeeId: UuidSchema,
  basicMinor: NonNegativeMinorSchema,
  hraMinor: NonNegativeMinorSchema.default(0),
  daMinor: NonNegativeMinorSchema.default(0),
  specialAllowanceMinor: NonNegativeMinorSchema.default(0),
  conveyanceMinor: NonNegativeMinorSchema.default(0),
  pfDeductionMinor: NonNegativeMinorSchema.default(0),
  esiDeductionMinor: NonNegativeMinorSchema.default(0),
  professionalTaxMinor: NonNegativeMinorSchema.default(0),
  tdsDeductionMinor: NonNegativeMinorSchema.default(0),
  overtimeHourlyRateMinor: NonNegativeMinorSchema.default(0),
  workingDaysBasis: z.enum(['calendar_days', 'fixed_26', 'fixed_30']).default('calendar_days'),
  annualLeaveQuota: z.number().int().min(0).default(12),
  sickLeaveQuota: z.number().int().min(0).default(6),
  casualLeaveQuota: z.number().int().min(0).default(6),
});

export const AttendanceMarkSchema = z.object({
  employeeId: UuidSchema,
  locationId: UuidSchema.optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  status: z.enum([
    'present',
    'half_day',
    'absent',
    'paid_leave',
    'unpaid_leave',
    'holiday',
    'weekly_off',
  ]),
  checkInTime: z.string().max(16).optional(),
  checkOutTime: z.string().max(16).optional(),
  overtimeMinutes: z.number().int().min(0).default(0),
  remarks: z.string().max(200).optional(),
});

export const LeaveRequestSchema = z.object({
  employeeId: UuidSchema.optional(),
  leaveType: z.enum(['annual', 'sick', 'casual', 'unpaid']),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(2).max(240),
});

export const AdvanceRequestSchema = z.object({
  employeeId: UuidSchema.optional(),
  amountMinor: PositiveMinorSchema,
  monthlyInstallmentMinor: NonNegativeMinorSchema.default(0),
  reason: z.string().min(2).max(240),
});

export const PayrollRunSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  employeeIds: z.array(UuidSchema).optional(),
});

const SafeAssetUrlSchema = z
  .string()
  .max(600_000, 'Asset URL or encoded image exceeds 600KB limit')
  .refine(
    (v) =>
      !v ||
      v.startsWith('https://') ||
      v.startsWith('http://') ||
      v.startsWith('data:image/') ||
      v.startsWith('/'),
    'Must be a valid http(s) URL, relative path, or image data URL',
  );

export const EmployeeKycProfileSchema = z.object({
  department: z.string().max(80).nullable().optional(),
  designation: z.string().max(80).nullable().optional(),
  dateOfJoining: z
    .string()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Date of joining must be YYYY-MM-DD')
    .nullable()
    .optional(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern']).optional(),
  phone: z.string().max(24).nullable().optional(),
  alternatePhone: z.string().max(24).nullable().optional(),
  personalEmail: z.union([z.string().email(), z.literal('')]).nullable().optional(),
  dateOfBirth: z
    .string()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Date of birth must be YYYY-MM-DD')
    .nullable()
    .optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).nullable().optional(),
  bloodGroup: z.string().max(8).nullable().optional(),
  maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed', 'other']).nullable().optional(),
  fatherOrGuardianName: z.string().max(120).nullable().optional(),
  qualification: z.string().max(120).nullable().optional(),
  specialization: z.string().max(160).nullable().optional(),
  passingYear: z.string().max(10).nullable().optional(),
  address: z.string().max(400).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  stateName: z.string().max(80).nullable().optional(),
  pincode: z
    .string()
    .refine((v) => !v || /^\d{6}$/.test(v.trim()), 'Pincode must be 6 digits')
    .nullable()
    .optional(),
  permanentAddress: z.string().max(400).nullable().optional(),
  emergencyContactName: z.string().max(120).nullable().optional(),
  emergencyContactRelation: z.string().max(60).nullable().optional(),
  emergencyContactPhone: z.string().max(24).nullable().optional(),
  aadhaarNumber: z
    .string()
    .refine((v) => !v || isValidAadhaar(v), 'Aadhaar number must be exactly 12 digits')
    .nullable()
    .optional(),
  aadhaarFrontPhotoUrl: SafeAssetUrlSchema.nullable().optional(),
  aadhaarBackPhotoUrl: SafeAssetUrlSchema.nullable().optional(),
  panNumber: z
    .string()
    .refine((v) => !v || isValidPan(v), 'PAN must be 10 characters (e.g. ABCDE1234F)')
    .nullable()
    .optional(),
  panPhotoUrl: SafeAssetUrlSchema.nullable().optional(),
  employeePhotoUrl: SafeAssetUrlSchema.nullable().optional(),
  signatureUrl: SafeAssetUrlSchema.nullable().optional(),
  bankName: z.string().max(120).nullable().optional(),
  bankAccountNumber: z.string().max(40).nullable().optional(),
  ifscCode: z
    .string()
    .refine((v) => !v || isValidIfsc(v), 'Invalid IFSC code (e.g. SBIN0001234)')
    .nullable()
    .optional(),
  uanNumber: z
    .string()
    .refine((v) => !v || /^\d{12}$/.test(v.trim()), 'UAN number must be 12 digits')
    .nullable()
    .optional(),
  esicNumber: z.string().max(30).nullable().optional(),
});

export const InviteEmployeeSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(120),
  employeeCode: z.string().min(2).max(40),
  designation: z.string().max(80).optional(),
  phone: z.string().max(24).optional(),
  password: z.string().min(12).optional(),
  roleIds: z.array(UuidSchema).min(1),
  locationIds: z.array(UuidSchema).min(1),
  registerIds: z.array(UuidSchema).optional(),
  salaryStructure: SalaryStructureSchema.omit({ employeeId: true }).optional(),
  profile: EmployeeKycProfileSchema.optional(),
});

export const UpdateEmployeeProfileSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  profile: EmployeeKycProfileSchema,
});

export const CreateRoleSchema = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(240).optional(),
  permissionCodes: z.array(z.string().min(2)).min(1),
});

export const UpdateCompanyProfileSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  legalName: z.string().max(180).nullable().optional(),
  gstin: z
    .string()
    .refine((v) => !v || isValidGstin(v), 'Invalid GSTIN format')
    .nullable()
    .optional(),
  pan: z
    .string()
    .refine((v) => !v || isValidPan(v), 'Invalid PAN format')
    .nullable()
    .optional(),
  cin: z
    .string()
    .refine((v) => !v || isValidCin(v), 'Invalid CIN format (21 chars, e.g. L17110MH1973PLC019786)')
    .nullable()
    .optional(),
  tan: z.string().max(10).nullable().optional(),
  udyamNumber: z.string().max(32).nullable().optional(),
  logoUrl: SafeAssetUrlSchema.nullable().optional(),
  faviconUrl: SafeAssetUrlSchema.nullable().optional(),
  website: z.string().max(200).nullable().optional(),
  address: z.string().max(400).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  stateName: z.string().max(80).nullable().optional(),
  pincode: z.string().max(16).nullable().optional(),
  country: z.string().max(80).nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  email: z.union([z.string().email(), z.literal('')]).nullable().optional(),
  supportEmail: z.union([z.string().email(), z.literal('')]).nullable().optional(),
  supportPhone: z.string().max(30).nullable().optional(),
  stateCode: z.string().length(2).optional(),
  currency: z.string().length(3).optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).optional(),
  invoicePrefix: z.string().min(1).max(16).optional(),
  invoiceFooterNote: z.string().max(400).nullable().optional(),
  termsAndConditions: z.string().max(800).nullable().optional(),
  bankDetails: z
    .object({
      bankName: z.string().max(120).optional(),
      accountName: z.string().max(120).optional(),
      accountNumber: z.string().max(40).optional(),
      ifsc: z.string().max(20).optional(),
      branch: z.string().max(120).optional(),
      upiId: z.string().max(80).optional(),
    })
    .optional(),
  businessVertical: z
    .enum([
      'supermarket',
      'grocery',
      'fashion',
      'electronics',
      'footwear',
      'pharmacy',
      'department',
      'wholesale',
      'general_retail',
    ])
    .optional(),
  branding: z.record(z.unknown()).optional(),
  taxSettings: z.record(z.unknown()).optional(),
  invoiceSettings: z.record(z.unknown()).optional(),
  businessSettings: z.record(z.unknown()).optional(),
});

export const CreateStoreSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(24),
  branchId: UuidSchema.optional(),
  address: z.string().max(400).optional(),
  phone: z.string().max(30).optional(),
  stateCode: z.string().length(2).default('27'),
  gstin: z
    .string()
    .refine((v) => !v || isValidGstin(v), 'Invalid GSTIN format')
    .optional(),
  managerEmployeeId: UuidSchema.optional(),
  invoicePrefix: z.string().max(16).optional(),
  openingHours: z.string().max(80).optional(),
  hasStockroom: z.boolean().default(false),
});

export const CreateRegisterSchema = z.object({
  locationId: UuidSchema,
  code: z.string().min(2).max(32),
  name: z.string().max(80).optional(),
  assignedEmployeeId: UuidSchema.optional(),
  printerConfig: z.record(z.unknown()).optional(),
});

export const CreateProductSchema = z.object({
  name: z.string().min(1).max(200),
  productCode: z.string().trim().max(48).optional(),
  sku: z.string().min(1).max(64),
  hsn: z.string().max(16).optional(),
  categoryId: UuidSchema.optional(),
  categoryName: z.string().trim().max(120).optional(),
  subCategory: z.string().trim().max(120).optional(),
  brandId: UuidSchema.optional(),
  brandName: z.string().trim().max(120).optional(),
  collection: z.string().trim().max(120).optional(),
  seasonality: z.string().trim().max(60).optional(),
  gender: z.string().trim().max(40).optional(),
  size: z.string().trim().max(40).optional(),
  color: z.string().trim().max(60).optional(),
  unitId: UuidSchema.optional(),
  taxRateId: UuidSchema.optional(),
  gstRatePercent: z.number().min(0).max(28).optional(),
  sellingPriceMinor: NonNegativeMinorSchema,
  mrpMinor: NonNegativeMinorSchema.optional(),
  purchasePriceMinor: NonNegativeMinorSchema.optional(),
  wholesalePriceMinor: NonNegativeMinorSchema.optional(),
  minStock: z.number().min(0).default(0),
  reorderLevel: z.number().min(0).default(0),
  taxInclusive: z.boolean().default(true),
  trackBatches: z.boolean().default(false),
  trackSerials: z.boolean().default(false),
  barcodes: z
    .array(z.string().trim().min(1, 'Barcode cannot be blank').max(64))
    .min(1, 'At least one barcode is required'),
});

export const StoreProductOverrideSchema = z.object({
  locationId: UuidSchema,
  variantId: UuidSchema,
  available: z.boolean().default(true),
  sellingPriceMinor: NonNegativeMinorSchema.nullable().optional(),
  mrpMinor: NonNegativeMinorSchema.nullable().optional(),
  minStock: z.number().min(0).nullable().optional(),
  reorderLevel: z.number().min(0).nullable().optional(),
});

export const StockMovementRequestSchema = z.object({
  locationId: UuidSchema,
  destinationLocationId: UuidSchema.optional(),
  kind: z.enum(['inward', 'outward', 'transfer', 'adjustment']),
  idempotencyKey: z.string().min(8).max(120),
  reason: z.string().min(2).max(200),
  items: z
    .array(
      z.object({
        variantId: UuidSchema,
        quantity: PositiveQuantitySchema,
        unitCostMinor: NonNegativeMinorSchema.default(0),
        batchId: UuidSchema.optional(),
        serialNumberId: UuidSchema.optional(),
      }),
    )
    .min(1),
});

export const PaymentSplitLineSchema = z.object({
  method: z.enum([
    'cash',
    'upi',
    'debit_card',
    'credit_card',
    'wallet',
    'bank_transfer',
    'gift_voucher',
    'store_credit',
    'loyalty_points',
    'credit_sale',
  ]),
  provider: z
    .enum(['razorpay', 'phonepe', 'paytm', 'pinelabs', 'worldline', 'cashfree', 'bharatpe'])
    .optional(),
  amountMinor: PositiveMinorSchema,
  reference: z.string().max(120).optional(),
});

export const CreatePosInvoiceSchema = z.object({
  locationId: UuidSchema,
  registerId: UuidSchema.optional(),
  salespersonEmployeeId: UuidSchema.optional(),
  customerId: UuidSchema.optional(),
  invoiceType: z.enum(['B2B', 'B2C']).default('B2C'),
  placeOfSupply: z.string().length(2).optional(),
  couponCode: z.string().max(40).optional(),
  cartDiscountMinor: NonNegativeMinorSchema.default(0),
  applyMembershipDiscount: z.boolean().default(false),
  enrollMembershipPlanId: z.string().min(2).max(80).optional(),
  idempotencyKey: z.string().min(8).max(120),
  items: z
    .array(
      z.object({
        variantId: UuidSchema,
        quantity: PositiveQuantitySchema,
        manualDiscountMinor: NonNegativeMinorSchema.default(0),
        overridePriceMinor: NonNegativeMinorSchema.optional(),
        batchId: UuidSchema.optional(),
        serialNumberId: UuidSchema.optional(),
      }),
    )
    .min(1),
  payments: z.array(PaymentSplitLineSchema),
});

export const MembershipPlanSchema = z.object({
  id: z.string().min(2).max(80).optional(),
  name: z.string().min(2).max(120),
  feeMinor: PositiveMinorSchema,
  discountPercent: z.number().finite().gt(0).max(50),
  maxDiscountMinor: NonNegativeMinorSchema.nullable().optional(),
  minCartMinor: NonNegativeMinorSchema.default(0),
  active: z.boolean().default(true),
});

export const MembershipChargeSchema = z.object({
  planId: z.string().min(2).max(80),
  locationId: UuidSchema.optional(),
  paymentMethod: z.enum(['cash', 'upi', 'debit_card', 'credit_card', 'wallet', 'bank_transfer']).default('cash'),
  amountMinor: PositiveMinorSchema,
  reference: z.string().max(120).optional(),
});

export const CreateReturnSchema = z.object({
  invoiceId: UuidSchema,
  locationId: UuidSchema,
  reason: z.string().min(2).max(200),
  refundMode: z.enum(['refund', 'credit_note', 'store_credit', 'exchange']),
  items: z
    .array(
      z.object({
        invoiceItemId: UuidSchema,
        quantity: PositiveQuantitySchema,
        damaged: z.boolean().default(false),
      }),
    )
    .min(1),
});

export const CreateAuditCountSchema = z.object({
  sessionId: UuidSchema,
  variantId: UuidSchema,
  countedQuantity: z.number().finite().min(0),
  batchId: UuidSchema.optional(),
  notes: z.string().max(240).optional(),
});

// =============================================================================
// Enterprise Backup, Restore, Smart Rollback & Disaster Recovery Schemas
// =============================================================================

export const BackupStorageProviderSchema = z.enum([
  'local_encrypted',
  'supabase_private',
  's3_compatible',
]);

export const BackupScheduleTypeSchema = z.enum([
  'daily',
  'weekly',
  'monthly',
  'fy_end',
  'manual',
  'pre_restore',
  'pre_migration',
  'pre_update',
  'store_closing',
  'local_hourly',
]);

export const UpdateBackupSettingsSchema = z.object({
  timezone: z.string().min(2).max(60).default('Asia/Kolkata'),
  autoDailyEnabled: z.boolean().default(true),
  dailyBackupTimeIst: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24h)')
    .default('00:00'),
  autoWeeklyEnabled: z.boolean().default(true),
  weeklyDayOfWeek: z.number().int().min(0).max(6).default(0), // 0 = Sunday
  autoMonthlyEnabled: z.boolean().default(true),
  autoFyEndEnabled: z.boolean().default(true),
  localPosHourlyEnabled: z.boolean().default(true),
  storeClosingBackupEnabled: z.boolean().default(true),
  storageProvider: BackupStorageProviderSchema.default('local_encrypted'),
  offsiteCopyEnabled: z.boolean().default(true),
  compressionEnabled: z.boolean().default(true),
  encryptionRequired: z.boolean().default(true),
  retentionDailyDays: z.number().int().min(7).max(3650).default(30),
  retentionWeeklyWeeks: z.number().int().min(4).max(520).default(12),
  retentionMonthlyMonths: z.number().int().min(3).max(120).default(12),
  retentionLocalPosDays: z.number().int().min(1).max(90).default(7),
  retentionPreRestoreDays: z.number().int().min(90).max(3650).default(90),
  retentionFinancialYears: z.number().int().min(5).max(15).default(8),
  storageQuotaMb: z.number().int().min(500).max(10_000_000).default(51200),
  rpoTargetHours: z.number().int().min(1).max(72).default(24),
  rtoTargetMinutes: z.number().int().min(5).max(1440).default(60),
  notifyOnSuccess: z.boolean().default(false),
  notifyOnFailure: z.boolean().default(true),
  notificationEmails: z.array(z.string().email()).max(10).default([]),
});

export const ManualBackupSchema = z.object({
  backupType: BackupScheduleTypeSchema.default('manual'),
  reason: z.string().trim().min(3).max(240).default('Administrator on-demand backup'),
  storageProvider: BackupStorageProviderSchema.optional(),
  includeNonDbManifest: z.boolean().default(true),
  locationId: UuidSchema.optional(),
});

export const RecoveryMethodSchema = z.enum([
  'smart_date_rollback',
  'transaction_reversal',
  'store_wise_recovery',
  'point_in_time_recovery',
  'full_database_restore',
]);

export const RecoveryScopeTypeSchema = z.enum([
  'company_date_range',
  'single_store',
  'multi_store',
  'all_stores',
  'terminal',
  'transaction',
  'full_database',
]);

export const RecoveryPreviewSchema = z.object({
  method: RecoveryMethodSchema,
  scopeType: RecoveryScopeTypeSchema,
  targetBusinessDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'targetBusinessDate must be YYYY-MM-DD')
    .optional(),
  fromBusinessDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'fromBusinessDate must be YYYY-MM-DD')
    .optional(),
  toBusinessDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'toBusinessDate must be YYYY-MM-DD')
    .optional(),
  targetTimestampIso: z.string().optional(),
  locationIds: z.array(UuidSchema).default([]),
  registerIds: z.array(UuidSchema).default([]),
  transactionEntityType: z
    .enum([
      'sales_invoice',
      'sales_return',
      'purchase_order',
      'goods_receipt',
      'purchase_return',
      'stock_inward',
      'stock_outward',
      'stock_transfer',
      'stock_adjustment',
      'cash_movement',
      'credit_note',
      'loyalty_transaction',
      'store_credit',
    ])
    .optional(),
  transactionIds: z.array(UuidSchema).default([]),
  restorePointId: z.string().min(2).max(120).optional(),
  reason: z.string().trim().min(5).max(400),
  expandCrossStoreScope: z.boolean().default(false),
  allowClosedPeriodOverride: z.boolean().default(false),
});

export const CreateRecoveryRequestSchema = RecoveryPreviewSchema.extend({
  planHash: z.string().min(16).max(128),
  idempotencyKey: z.string().min(8).max(120),
});

export const ApproveRecoveryRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().trim().max(300).optional(),
  mfaCode: z.string().trim().max(12).optional(),
});

export const ExecuteRecoveryRequestSchema = z.object({
  adminPassword: z.string().min(6).max(200),
  confirmationPhrase: z.string().trim().min(4).max(120),
  mfaCode: z.string().trim().max(12).optional(),
  idempotencyKey: z.string().min(8).max(120),
});

export const UndoRecoveryRequestSchema = z.object({
  reason: z.string().trim().min(5).max(300),
  adminPassword: z.string().min(6).max(200),
  confirmationPhrase: z.string().trim().min(4).max(120),
  idempotencyKey: z.string().min(8).max(120),
});

export const ResolveSyncQuarantineSchema = z.object({
  resolution: z.enum(['reconcile_post', 'reject_preserve_audit', 'manual_override_post']),
  notes: z.string().trim().min(3).max(300),
});

export const MaintenanceControlSchema = z.object({
  active: z.boolean(),
  mode: z.enum(['full_system', 'store_specific', 'terminal_specific', 'read_only']).default('full_system'),
  reason: z.string().trim().min(3).max(300),
  locationIds: z.array(UuidSchema).default([]),
  registerIds: z.array(UuidSchema).default([]),
  scheduledUntilIso: z.string().nullable().optional(),
  bypassIntegrityCheck: z.boolean().default(false),
});

export const LocalBackupReportSchema = z.object({
  deviceId: UuidSchema,
  locationId: UuidSchema,
  backupId: z.string().min(4).max(120),
  triggerType: z.enum(['hourly', 'day_closing', 'manual', 'pre_update', 'pre_migration']),
  storageType: z.enum(['sqlite', 'indexeddb']),
  checksumSha256: z.string().min(32).max(128),
  sizeBytes: z.number().int().nonnegative(),
  pendingOutboxCount: z.number().int().nonnegative(),
  verified: z.boolean(),
  encrypted: z.boolean(),
  recoveryEpoch: z.number().int().nonnegative().default(1),
  createdAtIso: z.string(),
});
