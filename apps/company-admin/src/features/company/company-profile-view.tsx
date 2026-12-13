'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, FileText, Globe, Image as ImageIcon, Landmark, ShieldCheck, Upload, X } from 'lucide-react';
import { getFinancialYearBounds } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';

interface CompanyItem {
  id: string;
  name: string;
  legalName?: string | null;
  gstin: string | null;
  pan?: string | null;
  cin?: string | null;
  tan?: string | null;
  udyamNumber?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  website?: string | null;
  address?: string | null;
  city?: string | null;
  stateName?: string | null;
  pincode?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  stateCode?: string;
  currency?: string;
  financialYearStartMonth?: number;
  invoicePrefix?: string;
  invoiceFooterNote?: string | null;
  termsAndConditions?: string | null;
  businessVertical?: string;
  bankDetails?: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    branch?: string;
    upiId?: string;
  };
  taxSettings?: {
    gstEnabled?: boolean;
    taxInclusiveDefault?: boolean;
  };
  invoiceSettings?: {
    enableRoundOff?: boolean;
    defaultPaperFormat?: string;
    showLogoOnInvoice?: boolean;
  };
  businessSettings?: {
    allowCrossStoreReturns?: boolean;
    allowNegativeStock?: boolean;
  };
  gstRegistrations?: Array<{
    id: string;
    gstin: string;
    stateCode: string;
    legalName: string;
    isPrimary: boolean;
  }>;
}

function readImageAsDataUrl(file: File, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(new Error(`Image file must be under ${Math.round(maxBytes / 1024)} KB`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function CompanyProfileView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();

  const companiesQuery = useQuery({
    queryKey: ['companies'],
    queryFn: () => apiFetch<CompanyItem[]>('/companies'),
  });

  const company = companiesQuery.data?.[0];

  // Identity & Branding
  const [companyName, setCompanyName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [vertical, setVertical] = useState('general_retail');
  const [website, setWebsite] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');

  // Statutory & Tax IDs
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [cin, setCin] = useState('');
  const [tan, setTan] = useState('');
  const [udyamNumber, setUdyamNumber] = useState('');
  const [stateCode, setStateCode] = useState('27');

  // Address & Support Contacts
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [country, setCountry] = useState('India');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');

  // Invoice, Currency, Tax & Operations
  const [currency, setCurrency] = useState('INR');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [defaultPaperFormat, setDefaultPaperFormat] = useState('80mm');
  const [invoiceFooterNote, setInvoiceFooterNote] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [gstEnabled, setGstEnabled] = useState(true);
  const [taxInclusiveDefault, setTaxInclusiveDefault] = useState(true);
  const [enableRoundOff, setEnableRoundOff] = useState(true);
  const [showLogoOnInvoice, setShowLogoOnInvoice] = useState(true);
  const [allowCrossStoreReturns, setAllowCrossStoreReturns] = useState(true);
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);

  // Bank & UPI
  const [bankName, setBankName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [upiId, setUpiId] = useState('');

  // Additional GST Registrations
  const [extraGstin, setExtraGstin] = useState('');
  const [extraStateCode, setExtraStateCode] = useState('29');
  const [extraLegalName, setExtraLegalName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!company) return;
    setCompanyName(company.name ?? '');
    setLegalName(company.legalName ?? '');
    setVertical(company.businessVertical ?? 'general_retail');
    setWebsite(company.website ?? '');
    setLogoUrl(company.logoUrl ?? '');
    setFaviconUrl(company.faviconUrl ?? '');

    setGstin(company.gstin ?? '');
    setPan(company.pan ?? '');
    setCin(company.cin ?? '');
    setTan(company.tan ?? '');
    setUdyamNumber(company.udyamNumber ?? '');
    setStateCode(company.stateCode ?? '27');

    setAddress(company.address ?? '');
    setCity(company.city ?? '');
    setStateName(company.stateName ?? '');
    setPincode(company.pincode ?? '');
    setCountry(company.country ?? 'India');
    setPhone(company.phone ?? '');
    setEmail(company.email ?? '');
    setSupportEmail(company.supportEmail ?? '');
    setSupportPhone(company.supportPhone ?? '');

    setCurrency(company.currency ?? 'INR');
    setInvoicePrefix(company.invoicePrefix ?? 'INV');
    setDefaultPaperFormat(company.invoiceSettings?.defaultPaperFormat ?? '80mm');
    setInvoiceFooterNote(company.invoiceFooterNote ?? '');
    setTermsAndConditions(company.termsAndConditions ?? '');
    setGstEnabled(company.taxSettings?.gstEnabled ?? true);
    setTaxInclusiveDefault(company.taxSettings?.taxInclusiveDefault ?? true);
    setEnableRoundOff(company.invoiceSettings?.enableRoundOff ?? true);
    setShowLogoOnInvoice(company.invoiceSettings?.showLogoOnInvoice ?? true);
    setAllowCrossStoreReturns(company.businessSettings?.allowCrossStoreReturns ?? true);
    setAllowNegativeStock(company.businessSettings?.allowNegativeStock ?? false);

    setBankName(company.bankDetails?.bankName ?? '');
    setAccountName(company.bankDetails?.accountName ?? '');
    setAccountNumber(company.bankDetails?.accountNumber ?? '');
    setIfsc(company.bankDetails?.ifsc ?? '');
    setBankBranch(company.bankDetails?.branch ?? '');
    setUpiId(company.bankDetails?.upiId ?? '');
  }, [company]);

  async function handleFileSelect(
    file: File | undefined,
    maxBytes: number,
    setter: (value: string) => void,
    label: string,
  ) {
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file, maxBytes);
      setter(dataUrl);
      pushToast({ title: `${label} ready`, description: 'Click Save All Company Settings to apply across apps.', variant: 'success' });
    } catch (err) {
      pushToast({ title: `${label} upload error`, description: err instanceof Error ? err.message : 'Invalid file', variant: 'error' });
    }
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/companies/profile', {
        method: 'PATCH',
        body: {
          name: companyName.trim(),
          legalName: legalName.trim() || null,
          businessVertical: vertical,
          website: website.trim() || null,
          logoUrl: logoUrl.trim() || null,
          faviconUrl: faviconUrl.trim() || null,
          gstin: gstin.trim() || null,
          pan: pan.trim() || null,
          cin: cin.trim() || null,
          tan: tan.trim() || null,
          udyamNumber: udyamNumber.trim() || null,
          stateCode: stateCode.trim() || '27',
          address: address.trim() || null,
          city: city.trim() || null,
          stateName: stateName.trim() || null,
          pincode: pincode.trim() || null,
          country: country.trim() || 'India',
          phone: phone.trim() || null,
          email: email.trim() || null,
          supportEmail: supportEmail.trim() || null,
          supportPhone: supportPhone.trim() || null,
          currency: currency.trim() || 'INR',
          financialYearStartMonth: 4,
          invoicePrefix: invoicePrefix.trim() || 'INV',
          invoiceFooterNote: invoiceFooterNote.trim() || null,
          termsAndConditions: termsAndConditions.trim() || null,
          bankDetails: {
            bankName: bankName.trim(),
            accountName: accountName.trim(),
            accountNumber: accountNumber.trim(),
            ifsc: ifsc.trim().toUpperCase(),
            branch: bankBranch.trim(),
            upiId: upiId.trim(),
          },
          taxSettings: {
            gstEnabled,
            defaultPlaceOfSupply: stateCode.trim() || '27',
            taxInclusiveDefault,
          },
          invoiceSettings: {
            enableRoundOff,
            defaultPaperFormat,
            showLogoOnInvoice,
          },
          businessSettings: {
            allowCrossStoreReturns,
            allowNegativeStock,
          },
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['companies'] }),
        qc.invalidateQueries({ queryKey: ['erp-company-branding'] }),
      ]);
      window.dispatchEvent(
        new CustomEvent('erp-branding-updated', {
          detail: {
            name: companyName.trim(),
            logoUrl: logoUrl.trim() || null,
            faviconUrl: faviconUrl.trim() || null,
          },
        }),
      );
      pushToast({
        title: 'Company settings saved',
        description: 'Name, legal details, tax IDs, logo, and favicon updated across workspaces.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Failed to update company settings',
        description: err instanceof Error ? err.message : 'Validation error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddGst(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/companies/gst-registrations', {
        method: 'POST',
        body: {
          gstin: extraGstin.toUpperCase(),
          stateCode: extraStateCode,
          legalName: extraLegalName || legalName || companyName,
        },
      });
      setExtraGstin('');
      setExtraLegalName('');
      await qc.invalidateQueries({ queryKey: ['companies'] });
      pushToast({ title: 'State GSTIN added', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to add GSTIN',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  if (companiesQuery.isLoading) return <LoadingSkeleton rows={6} />;

  const fy = getFinancialYearBounds(new Date(), 4);

  return (
    <div className="space-y-5">
      <form onSubmit={handleSaveCompany} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#2563EB]" />
              Company Settings &amp; Corporate Identity
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Central single-company configuration for branding, logo, favicon, statutory tax IDs (GSTIN/PAN/CIN), registered address, and invoice policies.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="primary">Single Company Authority</Badge>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save All Company Settings'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Company Name, Legal Name, Vertical & Website */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Company Name, Legal Entity &amp; Web Identity</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="Company Display / Trade Name"
                  required
                  placeholder="e.g. Urban Bazaar Retail"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
                <Input
                  label="Registered Legal Name"
                  placeholder="e.g. Urban Bazaar Retail Pvt. Ltd."
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Select
                  label="Business Vertical"
                  aria-label="Business vertical"
                  value={vertical}
                  onChange={(e) => setVertical(e.target.value)}
                >
                  <option value="general_retail">General Retail</option>
                  <option value="supermarket">Supermarket</option>
                  <option value="grocery">Grocery</option>
                  <option value="fashion">Fashion</option>
                  <option value="electronics">Electronics</option>
                  <option value="footwear">Footwear</option>
                  <option value="pharmacy">Pharmacy</option>
                  <option value="department">Department Store</option>
                  <option value="wholesale">Wholesale</option>
                </Select>
                <Input
                  label="Company Website"
                  placeholder="https://www.company.com"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Logo & Favicon Management */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Brand Logo &amp; Browser Favicon</CardTitle>
              </div>
              <Badge variant="neutral">Live Workspace Sync</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Company Logo</span>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        className="text-[11px] text-slate-400 hover:text-[#DC2626] inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Clear
                      </button>
                    )}
                  </div>
                  <div className="h-14 rounded border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden px-2">
                    {logoUrl ? (
                      <img src={logoUrl} alt="Company logo preview" className="max-h-12 object-contain" />
                    ) : (
                      <span className="text-[11px] text-slate-400">No logo set (uses RE badge)</span>
                    )}
                  </div>
                  <Input
                    label="Logo Image URL"
                    placeholder="https://... or upload below"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer">
                    <Upload className="h-3 w-3" />
                    Upload Logo (PNG/SVG/JPG, &lt;350KB)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files?.[0], 350 * 1024, setLogoUrl, 'Company Logo')}
                    />
                  </label>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Browser Favicon</span>
                    {faviconUrl && (
                      <button
                        type="button"
                        onClick={() => setFaviconUrl('')}
                        className="text-[11px] text-slate-400 hover:text-[#DC2626] inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Clear
                      </button>
                    )}
                  </div>
                  <div className="h-14 rounded border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center gap-2">
                    {faviconUrl ? (
                      <>
                        <img src={faviconUrl} alt="Favicon preview" className="h-7 w-7 object-contain rounded" />
                        <span className="text-[11px] text-slate-500">Tab Icon Preview</span>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-400">Default browser tab icon</span>
                    )}
                  </div>
                  <Input
                    label="Favicon URL"
                    placeholder="https://.../favicon.ico or upload"
                    value={faviconUrl}
                    onChange={(e) => setFaviconUrl(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer">
                    <Upload className="h-3 w-3" />
                    Upload Favicon (ICO/PNG/SVG, &lt;150KB)
                    <input
                      type="file"
                      accept="image/x-icon,image/vnd.microsoft.icon,image/png,image/svg+xml"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files?.[0], 150 * 1024, setFaviconUrl, 'Favicon')}
                    />
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Statutory & Tax Numbers (GST, PAN, CIN, TAN, Udyam) */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Tax &amp; Statutory Registrations (GST / PAN / CIN)</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="Primary GSTIN (15-char)"
                  maxLength={15}
                  placeholder="27AAACS1234A1Z5"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                />
                <Input
                  label="Corporate PAN (10-char)"
                  maxLength={10}
                  placeholder="AAACS1234A"
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="CIN (Corporate Identity No — 21-char)"
                  maxLength={21}
                  placeholder="L17110MH1973PLC019786"
                  value={cin}
                  onChange={(e) => setCin(e.target.value.toUpperCase())}
                />
                <Input
                  label="TAN (Tax Deduction Account No)"
                  maxLength={10}
                  placeholder="MUMS12345A"
                  value={tan}
                  onChange={(e) => setTan(e.target.value.toUpperCase())}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="MSME / Udyam Registration No"
                  maxLength={32}
                  placeholder="UDYAM-MH-01-0001234"
                  value={udyamNumber}
                  onChange={(e) => setUdyamNumber(e.target.value.toUpperCase())}
                />
                <Input
                  label="Home GST State Code"
                  maxLength={2}
                  placeholder="27"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Card 4: Registered Address & Contacts */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Registered Office Address &amp; Contact Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                label="Registered Street Address"
                placeholder="Building, Street, Landmark"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <Input label="City" placeholder="Mumbai" value={city} onChange={(e) => setCity(e.target.value)} />
                <Input label="State" placeholder="Maharashtra" value={stateName} onChange={(e) => setStateName(e.target.value)} />
                <Input label="PIN / ZIP Code" placeholder="400001" value={pincode} onChange={(e) => setPincode(e.target.value)} />
                <Input label="Country" placeholder="India" value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Corporate Phone" placeholder="+91 22 4000 0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <Input label="Corporate Email" type="email" placeholder="accounts@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Input label="Customer Support Phone" placeholder="+91 1800 ..." value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} />
                <Input label="Customer Support Email" type="email" placeholder="support@company.com" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
              </div>
            </CardContent>
          </Card>

          {/* Card 5: Financial Year, Invoice & Operational Policies */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Financial Year, Tax &amp; Invoice Configuration</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <Input label="Invoice Prefix" placeholder="INV" value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())} />
                <Input label="Currency" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
                <Select label="Default Print Paper" value={defaultPaperFormat} onChange={(e) => setDefaultPaperFormat(e.target.value)}>
                  <option value="80mm">80mm Thermal</option>
                  <option value="58mm">58mm Thermal</option>
                  <option value="A4">A4 Laser</option>
                </Select>
                <Input label="Financial Year" readOnly value={`${fy.shortLabel} (Apr–Mar)`} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} />
                  GST Tax Calculation Enabled
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={taxInclusiveDefault} onChange={(e) => setTaxInclusiveDefault(e.target.checked)} />
                  Tax-Inclusive Default MRP/Price
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={enableRoundOff} onChange={(e) => setEnableRoundOff(e.target.checked)} />
                  Auto Round-Off Invoice Total
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={showLogoOnInvoice} onChange={(e) => setShowLogoOnInvoice(e.target.checked)} />
                  Show Company Logo on Invoices
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={allowCrossStoreReturns} onChange={(e) => setAllowCrossStoreReturns(e.target.checked)} />
                  Allow Cross-Store Returns
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={allowNegativeStock} onChange={(e) => setAllowNegativeStock(e.target.checked)} />
                  Allow Negative Stock (Not recommended)
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="Invoice Footer Message"
                  placeholder="Thank you for shopping with us!"
                  value={invoiceFooterNote}
                  onChange={(e) => setInvoiceFooterNote(e.target.value)}
                />
                <Input
                  label="Invoice Terms & Conditions"
                  placeholder="Goods once sold subject to store return policy."
                  value={termsAndConditions}
                  onChange={(e) => setTermsAndConditions(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Card 6: Corporate Bank & Settlement Details */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[#2563EB]" />
                <CardTitle>Corporate Bank &amp; Settlement Details</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Bank Name" placeholder="HDFC Bank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
                <Input label="Account Holder Name" placeholder="Company Legal Name" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
                <Input label="Account Number" placeholder="Current Account No" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
                <Input label="IFSC Code" placeholder="HDFC0000001" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} />
                <Input label="Bank Branch" placeholder="Fort, Mumbai" value={bankBranch} onChange={(e) => setBankBranch(e.target.value)} />
                <Input label="Merchant Settlement UPI ID" placeholder="company@hdfcbank" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Saving All Settings...' : 'Save All Company Settings'}
          </Button>
        </div>
      </form>

      {/* Multi-State GST Registrations Card */}
      <Card>
        <CardHeader>
          <CardTitle>Additional State-Wise GST Registrations</CardTitle>
          <Badge variant="neutral">{company?.gstRegistrations?.length ?? 0} registered</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleAddGst} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <Input
              label="State GSTIN (15-char)"
              required
              maxLength={15}
              placeholder="29AAACS1234A1Z2"
              value={extraGstin}
              onChange={(e) => setExtraGstin(e.target.value.toUpperCase())}
            />
            <Input
              label="State Code"
              required
              maxLength={2}
              placeholder="29"
              value={extraStateCode}
              onChange={(e) => setExtraStateCode(e.target.value)}
            />
            <Input
              label="Registered Legal Trade Name"
              placeholder="Regional Branch Trade Name"
              value={extraLegalName}
              onChange={(e) => setExtraLegalName(e.target.value)}
            />
            <Button type="submit" variant="outline">
              Add State GSTIN
            </Button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
            {(company?.gstRegistrations ?? []).length === 0 ? (
              <div className="text-xs text-slate-500 col-span-3">
                No additional state GST registrations configured yet.
              </div>
            ) : (
              (company?.gstRegistrations ?? []).map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between text-xs border rounded px-3 py-2 border-[#E2E8F0] dark:border-slate-800"
                >
                  <div>
                    <div className="font-mono font-semibold">{g.gstin}</div>
                    <div className="text-slate-500">{g.legalName}</div>
                  </div>
                  <Badge variant="neutral">State {g.stateCode}</Badge>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
