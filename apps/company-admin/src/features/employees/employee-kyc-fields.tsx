'use client';

import React from 'react';
import {
  Building,
  FileCheck2,
  GraduationCap,
  Landmark,
  ShieldCheck,
  Upload,
  UserCircle2,
  X,
} from 'lucide-react';
import { isValidAadhaar, isValidIfsc, isValidPan, normalizeAadhaar } from '@multi-store-retail-erp/utils';
import { Badge, Button, Input, Select } from '@multi-store-retail-erp/ui';

export interface EmployeeProfileData {
  employeeId?: string;
  email?: string | null;
  department?: string | null;
  designation?: string | null;
  dateOfJoining?: string | null;
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'intern';
  phone?: string | null;
  alternatePhone?: string | null;
  personalEmail?: string | null;
  dateOfBirth?: string | null;
  gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
  bloodGroup?: string | null;
  maritalStatus?: 'single' | 'married' | 'divorced' | 'widowed' | 'other' | null;
  fatherOrGuardianName?: string | null;
  qualification?: string | null;
  specialization?: string | null;
  passingYear?: string | null;
  address?: string | null;
  city?: string | null;
  stateName?: string | null;
  pincode?: string | null;
  permanentAddress?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  aadhaarNumber?: string | null;
  aadhaarFrontPhotoUrl?: string | null;
  aadhaarBackPhotoUrl?: string | null;
  panNumber?: string | null;
  panPhotoUrl?: string | null;
  employeePhotoUrl?: string | null;
  signatureUrl?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  uanNumber?: string | null;
  esicNumber?: string | null;
  updatedAt?: string;
}

export interface EmployeeKycFormState {
  department: string;
  designation: string;
  dateOfJoining: string;
  employmentType: 'full_time' | 'part_time' | 'contract' | 'intern';
  phone: string;
  alternatePhone: string;
  personalEmail: string;
  dateOfBirth: string;
  gender: '' | 'male' | 'female' | 'other' | 'prefer_not_to_say';
  bloodGroup: string;
  maritalStatus: '' | 'single' | 'married' | 'divorced' | 'widowed' | 'other';
  fatherOrGuardianName: string;
  qualification: string;
  specialization: string;
  passingYear: string;
  address: string;
  city: string;
  stateName: string;
  pincode: string;
  permanentAddress: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  aadhaarNumber: string;
  aadhaarFrontPhotoUrl: string;
  aadhaarBackPhotoUrl: string;
  panNumber: string;
  panPhotoUrl: string;
  employeePhotoUrl: string;
  signatureUrl: string;
  bankName: string;
  bankAccountNumber: string;
  ifscCode: string;
  uanNumber: string;
  esicNumber: string;
}

export function createEmptyEmployeeKycForm(): EmployeeKycFormState {
  return {
    department: 'Retail Operations',
    designation: 'Cashier',
    dateOfJoining: new Date().toISOString().slice(0, 10),
    employmentType: 'full_time',
    phone: '',
    alternatePhone: '',
    personalEmail: '',
    dateOfBirth: '',
    gender: '',
    bloodGroup: '',
    maritalStatus: '',
    fatherOrGuardianName: '',
    qualification: '',
    specialization: '',
    passingYear: '',
    address: '',
    city: '',
    stateName: '',
    pincode: '',
    permanentAddress: '',
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactPhone: '',
    aadhaarNumber: '',
    aadhaarFrontPhotoUrl: '',
    aadhaarBackPhotoUrl: '',
    panNumber: '',
    panPhotoUrl: '',
    employeePhotoUrl: '',
    signatureUrl: '',
    bankName: '',
    bankAccountNumber: '',
    ifscCode: '',
    uanNumber: '',
    esicNumber: '',
  };
}

export function profileToKycForm(profile?: EmployeeProfileData | null): EmployeeKycFormState {
  const empty = createEmptyEmployeeKycForm();
  if (!profile) return empty;
  return {
    department: profile.department ?? empty.department,
    designation: profile.designation ?? empty.designation,
    dateOfJoining: profile.dateOfJoining ?? '',
    employmentType: profile.employmentType ?? 'full_time',
    phone: profile.phone ?? '',
    alternatePhone: profile.alternatePhone ?? '',
    personalEmail: profile.personalEmail ?? '',
    dateOfBirth: profile.dateOfBirth ?? '',
    gender: profile.gender ?? '',
    bloodGroup: profile.bloodGroup ?? '',
    maritalStatus: profile.maritalStatus ?? '',
    fatherOrGuardianName: profile.fatherOrGuardianName ?? '',
    qualification: profile.qualification ?? '',
    specialization: profile.specialization ?? '',
    passingYear: profile.passingYear ?? '',
    address: profile.address ?? '',
    city: profile.city ?? '',
    stateName: profile.stateName ?? '',
    pincode: profile.pincode ?? '',
    permanentAddress: profile.permanentAddress ?? '',
    emergencyContactName: profile.emergencyContactName ?? '',
    emergencyContactRelation: profile.emergencyContactRelation ?? '',
    emergencyContactPhone: profile.emergencyContactPhone ?? '',
    aadhaarNumber: profile.aadhaarNumber ?? '',
    aadhaarFrontPhotoUrl: profile.aadhaarFrontPhotoUrl ?? '',
    aadhaarBackPhotoUrl: profile.aadhaarBackPhotoUrl ?? '',
    panNumber: profile.panNumber ?? '',
    panPhotoUrl: profile.panPhotoUrl ?? '',
    employeePhotoUrl: profile.employeePhotoUrl ?? '',
    signatureUrl: profile.signatureUrl ?? '',
    bankName: profile.bankName ?? '',
    bankAccountNumber: profile.bankAccountNumber ?? '',
    ifscCode: profile.ifscCode ?? '',
    uanNumber: profile.uanNumber ?? '',
    esicNumber: profile.esicNumber ?? '',
  };
}

export function kycFormToProfilePayload(form: EmployeeKycFormState): EmployeeProfileData {
  return {
    department: form.department.trim() || null,
    designation: form.designation.trim() || null,
    dateOfJoining: form.dateOfJoining || null,
    employmentType: form.employmentType,
    phone: form.phone.trim() || null,
    alternatePhone: form.alternatePhone.trim() || null,
    personalEmail: form.personalEmail.trim() || null,
    dateOfBirth: form.dateOfBirth || null,
    gender: form.gender || null,
    bloodGroup: form.bloodGroup || null,
    maritalStatus: form.maritalStatus || null,
    fatherOrGuardianName: form.fatherOrGuardianName.trim() || null,
    qualification: form.qualification.trim() || null,
    specialization: form.specialization.trim() || null,
    passingYear: form.passingYear.trim() || null,
    address: form.address.trim() || null,
    city: form.city.trim() || null,
    stateName: form.stateName.trim() || null,
    pincode: form.pincode.trim() || null,
    permanentAddress: form.permanentAddress.trim() || null,
    emergencyContactName: form.emergencyContactName.trim() || null,
    emergencyContactRelation: form.emergencyContactRelation.trim() || null,
    emergencyContactPhone: form.emergencyContactPhone.trim() || null,
    aadhaarNumber: form.aadhaarNumber.trim() ? normalizeAadhaar(form.aadhaarNumber) : null,
    aadhaarFrontPhotoUrl: form.aadhaarFrontPhotoUrl.trim() || null,
    aadhaarBackPhotoUrl: form.aadhaarBackPhotoUrl.trim() || null,
    panNumber: form.panNumber.trim() ? form.panNumber.trim().toUpperCase() : null,
    panPhotoUrl: form.panPhotoUrl.trim() || null,
    employeePhotoUrl: form.employeePhotoUrl.trim() || null,
    signatureUrl: form.signatureUrl.trim() || null,
    bankName: form.bankName.trim() || null,
    bankAccountNumber: form.bankAccountNumber.trim() || null,
    ifscCode: form.ifscCode.trim() ? form.ifscCode.trim().toUpperCase() : null,
    uanNumber: form.uanNumber.trim() || null,
    esicNumber: form.esicNumber.trim() || null,
  };
}

export function validateKycFormClient(form: EmployeeKycFormState): string | null {
  if (form.aadhaarNumber.trim() && !isValidAadhaar(form.aadhaarNumber)) {
    return 'Aadhaar number must be exactly 12 digits';
  }
  if (form.panNumber.trim() && !isValidPan(form.panNumber)) {
    return 'PAN number must match 10-character Indian PAN format (e.g. ABCDE1234F)';
  }
  if (form.ifscCode.trim() && !isValidIfsc(form.ifscCode)) {
    return 'IFSC code must match 11-character format (e.g. SBIN0001234)';
  }
  if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
    return 'Pincode must be exactly 6 digits';
  }
  if (form.uanNumber.trim() && !/^\d{12}$/.test(form.uanNumber.trim())) {
    return 'PF UAN must be 12 digits';
  }
  return null;
}

export function countUploadedKycDocs(profile?: EmployeeProfileData | null): number {
  if (!profile) return 0;
  return [
    profile.employeePhotoUrl,
    profile.aadhaarFrontPhotoUrl,
    profile.aadhaarBackPhotoUrl,
    profile.panPhotoUrl,
    profile.signatureUrl,
  ].filter(Boolean).length;
}

export const MAX_EMPLOYEE_DOC_BYTES = 300 * 1024;

export const INDIAN_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi (NCT)',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const INDIAN_BANKS = [
  'State Bank of India (SBI)',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank (PNB)',
  'Bank of Baroda',
  'Canara Bank',
  'Union Bank of India',
  'IndusInd Bank',
  'IDFC FIRST Bank',
  'Yes Bank',
  'Federal Bank',
  'Bandhan Bank',
  'Bank of India',
  'Indian Bank',
  'Central Bank of India',
  'UCO Bank',
  'Bank of Maharashtra',
  'Indian Overseas Bank',
  'Punjab & Sind Bank',
  'RBL Bank',
  'AU Small Finance Bank',
  'South Indian Bank',
  'Karnataka Bank',
  'IDBI Bank',
  'Karur Vysya Bank',
  'City Union Bank',
  'Equitas Small Finance Bank',
  'Ujjivan Small Finance Bank',
  'Paytm Payments Bank',
  'Airtel Payments Bank',
  'India Post Payments Bank',
  'Other',
] as const;

export async function readOptimizedImageDataUrl(
  file: File,
  maxBytes = MAX_EMPLOYEE_DOC_BYTES,
): Promise<string> {
  if (file.size > maxBytes) {
    throw new Error(
      `Photo size (${Math.ceil(file.size / 1024)} KB) exceeds the 300 KB upload limit`,
    );
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

interface DocumentUploadCardProps {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  onError: (msg: string) => void;
}

function DocumentUploadCard({
  id,
  label,
  hint,
  value,
  onChange,
  onError,
}: DocumentUploadCardProps) {
  async function handleFileChange(file?: File) {
    if (!file) return;
    try {
      const encoded = await readOptimizedImageDataUrl(file);
      onChange(encoded);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Failed to process ${label}`);
    }
  }

  return (
    <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-950/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
          {label}
        </label>
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] text-slate-400 hover:text-[#DC2626] inline-flex items-center gap-0.5 cursor-pointer"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        ) : (
          <Badge variant="neutral">Pending</Badge>
        )}
      </div>
      <div className="h-24 rounded-md border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden p-1">
        {value ? (
          <img src={value} alt={`${label} preview`} className="max-h-20 max-w-full object-contain rounded" />
        ) : (
          <span className="text-[11px] text-slate-400 text-center px-2">{hint}</span>
        )}
      </div>
      <Input
        id={id}
        label={`${label} URL (or Upload File)`}
        placeholder="https://... or upload below"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 text-xs"
      />
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${id}-file`}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload Photo (Max 300 KB)
          <input
            id={`${id}-file`}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {value && (
          <Badge variant="success">Uploaded</Badge>
        )}
      </div>
    </div>
  );
}

interface EmployeeCorporateProfileFieldsProps {
  idPrefix: string;
  value: EmployeeKycFormState;
  onChange: (next: EmployeeKycFormState) => void;
  onUploadError: (message: string) => void;
  includeWorkBasic?: boolean;
}

export function EmployeeCorporateProfileFields({
  idPrefix,
  value,
  onChange,
  onUploadError,
  includeWorkBasic = true,
}: EmployeeCorporateProfileFieldsProps) {
  function setField<K extends keyof EmployeeKycFormState>(key: K, fieldVal: EmployeeKycFormState[K]) {
    onChange({ ...value, [key]: fieldVal });
  }

  return (
    <div className="space-y-4">
      {includeWorkBasic && (
        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
            <Building className="h-3.5 w-3.5 text-[#2563EB]" />
            Department, Joining &amp; Emergency Contact
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <Select
              id={`${idPrefix}-department`}
              label="Department"
              value={value.department}
              onChange={(e) => setField('department', e.target.value)}
            >
              <option value="Retail Operations">Retail Operations</option>
              <option value="Billing & POS">Billing &amp; POS</option>
              <option value="Inventory & Warehouse">Inventory &amp; Warehouse</option>
              <option value="Purchasing & Merchandising">Purchasing &amp; Merchandising</option>
              <option value="Finance & Accounts">Finance &amp; Accounts</option>
              <option value="HR & Administration">HR &amp; Administration</option>
              <option value="Management">Management</option>
            </Select>
            <Input
              id={`${idPrefix}-doj`}
              label="Date of Joining"
              type="date"
              value={value.dateOfJoining}
              onChange={(e) => setField('dateOfJoining', e.target.value)}
            />
            <Select
              id={`${idPrefix}-employment-type`}
              label="Employment Type"
              value={value.employmentType}
              onChange={(e) =>
                setField('employmentType', e.target.value as EmployeeKycFormState['employmentType'])
              }
            >
              <option value="full_time">Full-Time Permanent</option>
              <option value="part_time">Part-Time</option>
              <option value="contract">Contractual</option>
              <option value="intern">Trainee / Intern</option>
            </Select>
            <Input
              id={`${idPrefix}-alt-phone`}
              label="Alternate Phone"
              placeholder="+91 98XXXXXXXX"
              value={value.alternatePhone}
              onChange={(e) => setField('alternatePhone', e.target.value)}
            />
            <Input
              id={`${idPrefix}-personal-email`}
              label="Personal Email"
              type="email"
              placeholder="personal@example.com"
              value={value.personalEmail}
              onChange={(e) => setField('personalEmail', e.target.value)}
            />
            <Input
              id={`${idPrefix}-emergency-name`}
              label="Emergency Contact Name"
              placeholder="Guardian / Spouse Name"
              value={value.emergencyContactName}
              onChange={(e) => setField('emergencyContactName', e.target.value)}
            />
            <Input
              id={`${idPrefix}-emergency-relation`}
              label="Emergency Relationship"
              placeholder="Spouse / Father / Mother"
              value={value.emergencyContactRelation}
              onChange={(e) => setField('emergencyContactRelation', e.target.value)}
            />
            <Input
              id={`${idPrefix}-emergency-phone`}
              label="Emergency Contact Phone"
              placeholder="+91 98XXXXXXXX"
              value={value.emergencyContactPhone}
              onChange={(e) => setField('emergencyContactPhone', e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Personal, Qualification & Address */}
      <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
          <GraduationCap className="h-3.5 w-3.5 text-[#2563EB]" />
          Personal Details, Qualification &amp; Residential Address
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <Input
            id={`${idPrefix}-dob`}
            label="Date of Birth"
            type="date"
            value={value.dateOfBirth}
            onChange={(e) => setField('dateOfBirth', e.target.value)}
          />
          <Select
            id={`${idPrefix}-gender`}
            label="Gender"
            value={value.gender}
            onChange={(e) => setField('gender', e.target.value as EmployeeKycFormState['gender'])}
          >
            <option value="">Select Gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
            <option value="prefer_not_to_say">Prefer not to say</option>
          </Select>
          <Select
            id={`${idPrefix}-blood-group`}
            label="Blood Group"
            value={value.bloodGroup}
            onChange={(e) => setField('bloodGroup', e.target.value)}
          >
            <option value="">Select Blood Group</option>
            <option value="A+">A+</option>
            <option value="A-">A-</option>
            <option value="B+">B+</option>
            <option value="B-">B-</option>
            <option value="O+">O+</option>
            <option value="O-">O-</option>
            <option value="AB+">AB+</option>
            <option value="AB-">AB-</option>
          </Select>
          <Select
            id={`${idPrefix}-marital-status`}
            label="Marital Status"
            value={value.maritalStatus}
            onChange={(e) =>
              setField('maritalStatus', e.target.value as EmployeeKycFormState['maritalStatus'])
            }
          >
            <option value="">Select Status</option>
            <option value="single">Single</option>
            <option value="married">Married</option>
            <option value="divorced">Divorced</option>
            <option value="widowed">Widowed</option>
            <option value="other">Other</option>
          </Select>
          <Input
            id={`${idPrefix}-father-name`}
            label="Father's / Mother's Name"
            placeholder="Guardian Full Name"
            value={value.fatherOrGuardianName}
            onChange={(e) => setField('fatherOrGuardianName', e.target.value)}
          />
          <Select
            id={`${idPrefix}-qualification`}
            label="Highest Qualification"
            value={value.qualification}
            onChange={(e) => setField('qualification', e.target.value)}
          >
            <option value="">Select Qualification</option>
            <option value="10th / Matriculation">10th / Matriculation</option>
            <option value="12th / Higher Secondary">12th / Higher Secondary</option>
            <option value="Diploma / ITI">Diploma / ITI</option>
            <option value="Graduate (B.A / B.Com / B.Sc / B.Tech)">
              Graduate (B.A / B.Com / B.Sc / B.Tech)
            </option>
            <option value="Post Graduate (MBA / M.Com / M.Sc / M.Tech)">
              Post Graduate (MBA / M.Com / M.Sc / M.Tech)
            </option>
            <option value="CA / CS / Professional">CA / CS / Professional</option>
            <option value="Doctorate / Other">Doctorate / Other</option>
          </Select>
          <Input
            id={`${idPrefix}-specialization`}
            label="Stream / University / Board"
            placeholder="e.g. B.Com Accounting, Mumbai Univ."
            value={value.specialization}
            onChange={(e) => setField('specialization', e.target.value)}
          />
          <Input
            id={`${idPrefix}-passing-year`}
            label="Passing Year"
            placeholder="e.g. 2021"
            maxLength={10}
            value={value.passingYear}
            onChange={(e) => setField('passingYear', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
          <Input
            id={`${idPrefix}-address`}
            label="Current Residential Address"
            placeholder="House No, Street, Locality"
            value={value.address}
            onChange={(e) => setField('address', e.target.value)}
            containerClassName="md:col-span-2"
          />
          <Input
            id={`${idPrefix}-city`}
            label="City / Town"
            placeholder="Mumbai"
            value={value.city}
            onChange={(e) => setField('city', e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Select
              id={`${idPrefix}-state`}
              label="State"
              value={value.stateName}
              onChange={(e) => setField('stateName', e.target.value)}
            >
              <option value="">Select State</option>
              {value.stateName &&
                !INDIAN_STATES_AND_UTS.includes(
                  value.stateName as (typeof INDIAN_STATES_AND_UTS)[number],
                ) && <option value={value.stateName}>{value.stateName}</option>}
              {INDIAN_STATES_AND_UTS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
            <Input
              id={`${idPrefix}-pincode`}
              label="Pincode"
              placeholder="400001"
              maxLength={6}
              value={value.pincode}
              onChange={(e) => setField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </div>
          <div className="md:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor={`${idPrefix}-permanent-address`}
                className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
              >
                Permanent Address
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px]"
                onClick={() => {
                  const full = [value.address, value.city, value.stateName, value.pincode]
                    .filter(Boolean)
                    .join(', ');
                  if (full) setField('permanentAddress', full);
                }}
              >
                Copy Current Address
              </Button>
            </div>
            <Input
              id={`${idPrefix}-permanent-address`}
              placeholder="Permanent home address (as per Aadhaar / Passport)"
              value={value.permanentAddress}
              onChange={(e) => setField('permanentAddress', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Statutory IDs, Bank Details & PF/ESIC */}
      <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
          <Landmark className="h-3.5 w-3.5 text-[#2563EB]" />
          Statutory KYC Identifiers &amp; Corporate Bank / PF Details
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <Input
            id={`${idPrefix}-aadhaar`}
            label="Aadhaar Number (12 Digits)"
            placeholder="123456789012"
            maxLength={14}
            value={value.aadhaarNumber}
            onChange={(e) => setField('aadhaarNumber', normalizeAadhaar(e.target.value).slice(0, 12))}
          />
          <Input
            id={`${idPrefix}-pan`}
            label="PAN Number (10 Chars)"
            placeholder="ABCDE1234F"
            maxLength={10}
            value={value.panNumber}
            onChange={(e) => setField('panNumber', e.target.value.toUpperCase().slice(0, 10))}
          />
          <Input
            id={`${idPrefix}-uan`}
            label="PF UAN Number (12 Digits)"
            placeholder="100XXXXXXXXX"
            maxLength={12}
            value={value.uanNumber}
            onChange={(e) => setField('uanNumber', e.target.value.replace(/\D/g, '').slice(0, 12))}
          />
          <Input
            id={`${idPrefix}-esic`}
            label="ESIC IP Number"
            placeholder="Optional ESIC No."
            value={value.esicNumber}
            onChange={(e) => setField('esicNumber', e.target.value)}
          />
          <Select
            id={`${idPrefix}-bank-name`}
            label="Bank Name"
            value={value.bankName}
            onChange={(e) => setField('bankName', e.target.value)}
          >
            <option value="">Select Bank</option>
            {value.bankName &&
              !INDIAN_BANKS.includes(value.bankName as (typeof INDIAN_BANKS)[number]) && (
                <option value={value.bankName}>{value.bankName}</option>
              )}
            {INDIAN_BANKS.map((bank) => (
              <option key={bank} value={bank}>
                {bank}
              </option>
            ))}
          </Select>
          <Input
            id={`${idPrefix}-bank-acc`}
            label="Bank Account Number"
            placeholder="Salary credit account number"
            value={value.bankAccountNumber}
            onChange={(e) => setField('bankAccountNumber', e.target.value)}
          />
          <Input
            id={`${idPrefix}-ifsc`}
            label="Bank IFSC Code"
            placeholder="e.g. HDFC0001234"
            maxLength={11}
            value={value.ifscCode}
            onChange={(e) => setField('ifscCode', e.target.value.toUpperCase().slice(0, 11))}
          />
        </div>
      </div>

      {/* Individual KYC Document & Photo Uploads */}
      <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
            <FileCheck2 className="h-3.5 w-3.5 text-[#2563EB]" />
            Individual Employee Photo, Signature &amp; KYC Document Scans (Max 300 KB / file)
          </div>
          <Badge variant="neutral">
            {[
              value.employeePhotoUrl,
              value.aadhaarFrontPhotoUrl,
              value.aadhaarBackPhotoUrl,
              value.panPhotoUrl,
              value.signatureUrl,
            ].filter(Boolean).length}{' '}
            / 5 Attached
          </Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <DocumentUploadCard
            id={`${idPrefix}-employee-photo`}
            label="Employee Photo"
            hint="Passport / profile photo"
            value={value.employeePhotoUrl}
            onChange={(v) => setField('employeePhotoUrl', v)}
            onError={onUploadError}
          />
          <DocumentUploadCard
            id={`${idPrefix}-aadhaar-front`}
            label="Aadhaar Front Photo"
            hint="Aadhaar card front side (photo & DOB)"
            value={value.aadhaarFrontPhotoUrl}
            onChange={(v) => setField('aadhaarFrontPhotoUrl', v)}
            onError={onUploadError}
          />
          <DocumentUploadCard
            id={`${idPrefix}-aadhaar-back`}
            label="Aadhaar Back Photo"
            hint="Aadhaar card back side (address & QR)"
            value={value.aadhaarBackPhotoUrl}
            onChange={(v) => setField('aadhaarBackPhotoUrl', v)}
            onError={onUploadError}
          />
          <DocumentUploadCard
            id={`${idPrefix}-pan-photo`}
            label="PAN Card Photo"
            hint="Clear scan/photo of PAN card"
            value={value.panPhotoUrl}
            onChange={(v) => setField('panPhotoUrl', v)}
            onError={onUploadError}
          />
          <DocumentUploadCard
            id={`${idPrefix}-signature`}
            label="Employee Signature"
            hint="Digital specimen signature image"
            value={value.signatureUrl}
            onChange={(v) => setField('signatureUrl', v)}
            onError={onUploadError}
          />
        </div>
      </div>
    </div>
  );
}

export function EmployeeAvatar({
  photoUrl,
  name,
}: {
  photoUrl?: string | null;
  name: string;
}) {
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        className="h-9 w-9 rounded-full object-cover border border-[#E2E8F0] dark:border-slate-700 shrink-0"
      />
    );
  }
  return (
    <div className="h-9 w-9 rounded-full bg-slate-100 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
      <UserCircle2 className="h-5 w-5 text-slate-400" />
    </div>
  );
}

export { ShieldCheck };
