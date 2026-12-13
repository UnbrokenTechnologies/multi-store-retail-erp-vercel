'use client';

import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Layers, PackagePlus } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, useErp } from '@multi-store-retail-erp/ui';
import { createProduct } from '../../services/back-office.service';

const CATEGORY_PRESETS = ['Towel', 'Socks', 'T-Shirt', 'Innerwear', 'Athleisure', 'Shorts', 'Track Pants', 'Footwear', 'Accessories'];

const SUBCATEGORY_BY_CATEGORY: Record<string, string[]> = {
  Towel: ['Bath Towel', 'Face Towel', 'Hand Towel', 'Sports Towel'],
  Socks: ['Ankle Socks', 'Crew Socks', 'No-Show Socks', 'Sports Socks'],
  'T-Shirt': ['Round Neck T-Shirt', 'Polo T-Shirt', 'Gym Vest'],
  Innerwear: ['Briefs', 'Trunks', 'Boxers', 'Camisole'],
  Athleisure: ['Track Jacket', 'Training Tee', 'Performance Polo'],
};

const COLLECTION_PRESETS = ['USA Originals', 'Move', 'Athleisure', 'Core Basics', 'Pro Sport', 'Classics'];
const SEASONALITY_OPTIONS = ['All Year', 'Summer', 'Winter', 'Pre-Winter', 'Monsoon', 'Festive'];
const GENDER_OPTIONS = ['Men', 'Women', 'Unisex', 'Boys', 'Girls', 'Kids'];

export function ProductCreateForm() {
  const { pushToast } = useErp();
  const qc = useQueryClient();

  const [productCode, setProductCode] = useState('');
  const [name, setName] = useState('');
  const [categoryName, setCategoryName] = useState('Towel');
  const [subCategory, setSubCategory] = useState('Bath Towel');
  const [collection, setCollection] = useState('USA Originals');
  const [seasonality, setSeasonality] = useState('All Year');
  const [gender, setGender] = useState('Unisex');
  const [size, setSize] = useState('L');
  const [color, setColor] = useState('');
  const [brandName, setBrandName] = useState('');

  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [hsn, setHsn] = useState('');
  const [gstRatePercent, setGstRatePercent] = useState('5');
  const [purchaseRupees, setPurchaseRupees] = useState('280.99');
  const [mrpRupees, setMrpRupees] = useState('799');
  const [priceRupees, setPriceRupees] = useState('799');
  const [submitting, setSubmitting] = useState(false);

  const subCategoryOptions = useMemo(() => {
    const matched = SUBCATEGORY_BY_CATEGORY[categoryName.trim()];
    if (matched) return matched;
    return Object.values(SUBCATEGORY_BY_CATEGORY).flat();
  }, [categoryName]);

  const sizeOptions = useMemo(() => {
    const cat = categoryName.trim().toLowerCase();
    if (cat.includes('sock')) return ['FS', 'Free Size', 'M', 'L'];
    if (gender === 'Boys' || gender === 'Girls' || gender === 'Kids') {
      return ['8', '9', '10', '11', '12', 'S', 'M', 'L'];
    }
    return ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'FS'];
  }, [categoryName, gender]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) {
      pushToast({
        title: 'Barcode is required',
        description: 'Scan or enter a barcode before saving the product.',
        variant: 'error',
      });
      return;
    }

    const cleanCode = productCode.trim().toUpperCase();
    const cleanSize = size.trim().toUpperCase();
    const resolvedSku =
      sku.trim().toUpperCase() ||
      [cleanCode || 'PRD', cleanSize || 'STD', cleanBarcode.slice(-4)].join('-');

    setSubmitting(true);
    try {
      await createProduct({
        name: name.trim(),
        productCode: cleanCode || undefined,
        sku: resolvedSku,
        hsn: hsn.trim() || undefined,
        categoryName: categoryName.trim() || undefined,
        subCategory: subCategory.trim() || undefined,
        collection: collection.trim() || undefined,
        seasonality: seasonality.trim() || undefined,
        gender: gender.trim() || undefined,
        size: cleanSize || undefined,
        color: color.trim() || undefined,
        brandName: brandName.trim() || undefined,
        gstRatePercent: gstRatePercent !== '' ? Number(gstRatePercent) : undefined,
        purchasePriceMinor: Math.round(Number(purchaseRupees || 0) * 100),
        mrpMinor: Math.round(Number(mrpRupees || priceRupees || 0) * 100),
        sellingPriceMinor: Math.round(Number(priceRupees || mrpRupees || 0) * 100),
        barcodes: [cleanBarcode],
      });

      setName('');
      setProductCode('');
      setSku('');
      setBarcode('');
      setColor('');
      await qc.invalidateQueries({ queryKey: ['back-office-products'] });
      pushToast({
        title: 'Corporate product created',
        description: `${resolvedSku} (${cleanBarcode}) saved to central catalog.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Failed to save product',
        description: err instanceof Error ? err.message : 'Validation or database error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <PackagePlus className="h-4 w-4 text-[#2563EB]" />
          <div>
            <CardTitle>Add Corporate Product &amp; Variant Master</CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Define merchandising hierarchy (Category, Sub-Category, Collection, Seasonality, Gender, Size), product code, mandatory barcode, purchase cost, MRP, and GST.
            </p>
          </div>
        </div>
        <Badge variant="primary">Corporate Master</Badge>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Section 1: Merchandising Hierarchy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <Input
              label="Category"
              required
              list="erp-product-categories"
              placeholder="e.g. Towel, Socks"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
            />
            <Input
              label="Sub-Category"
              required
              list="erp-product-subcategories"
              placeholder="e.g. Bath Towel"
              value={subCategory}
              onChange={(e) => setSubCategory(e.target.value)}
            />
            <Input
              label="Collection"
              required
              list="erp-product-collections"
              placeholder="e.g. USA Originals"
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
            />
            <Select
              label="Seasonality"
              aria-label="Seasonality"
              value={seasonality}
              onChange={(e) => setSeasonality(e.target.value)}
            >
              {SEASONALITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </Select>
            <Select
              label="Gender"
              aria-label="Gender"
              value={gender}
              onChange={(e) => {
                const nextGender = e.target.value;
                setGender(nextGender);
                if (categoryName.trim().toLowerCase().includes('sock')) {
                  setSize('FS');
                } else if (nextGender === 'Boys' || nextGender === 'Girls' || nextGender === 'Kids') {
                  if (!['8', '9', '10', '11', '12'].includes(size)) setSize('8');
                }
              }}
            >
              {GENDER_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
            <Input
              label="Size"
              required
              list="erp-product-sizes"
              placeholder="S / M / L / FS / 8..12"
              value={size}
              onChange={(e) => setSize(e.target.value.toUpperCase())}
            />
          </div>

          {/* Section 2: Identifiers, Name & Barcode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <Input
              label="Product Code"
              required
              placeholder="e.g. T161 / RX98 / 2714"
              value={productCode}
              onChange={(e) => setProductCode(e.target.value.toUpperCase())}
            />
            <Input
              label="Product Name"
              required
              placeholder="e.g. USA Originals Bath Towel"
              value={name}
              onChange={(e) => setName(e.target.value)}
              containerClassName="lg:col-span-2"
            />
            <Input
              label="Variant SKU"
              required
              placeholder="e.g. T161-BT-L"
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
            />
            <Input
              label="Barcode"
              required
              placeholder="Scan or enter barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
            />
            <Input
              label="Color / Pattern"
              placeholder="e.g. Navy / Pack of 1"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>

          {/* Section 3: Corporate Costing, MRP, Selling Price & GST */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 items-end pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
            <Input
              label="Purchase Price (INR)"
              required
              type="number"
              min="0"
              step="0.01"
              placeholder="280.99"
              value={purchaseRupees}
              onChange={(e) => setPurchaseRupees(e.target.value)}
            />
            <Input
              label="MRP (INR)"
              required
              type="number"
              min="0"
              step="0.01"
              placeholder="799.00"
              value={mrpRupees}
              onChange={(e) => {
                setMrpRupees(e.target.value);
                if (!priceRupees || priceRupees === mrpRupees) {
                  setPriceRupees(e.target.value);
                }
              }}
            />
            <Input
              label="Selling Price (INR)"
              required
              type="number"
              min="0"
              step="0.01"
              placeholder="799.00"
              value={priceRupees}
              onChange={(e) => setPriceRupees(e.target.value)}
            />
            <Input
              label="HSN / SAC"
              placeholder="e.g. 6302"
              value={hsn}
              onChange={(e) => setHsn(e.target.value)}
            />
            <Select
              label="GST Slab (%)"
              aria-label="GST rate"
              value={gstRatePercent}
              onChange={(e) => setGstRatePercent(e.target.value)}
            >
              <option value="0">0% (Exempt)</option>
              <option value="5">5% GST</option>
              <option value="12">12% GST</option>
              <option value="18">18% GST</option>
              <option value="28">28% GST</option>
            </Select>
            <Input
              label="Brand (optional)"
              placeholder="e.g. USPA / Nike"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
            />
            <Button type="submit" disabled={submitting} className="w-full">
              <Layers className="h-4 w-4" />
              {submitting ? 'Saving...' : 'Save Product'}
            </Button>
          </div>

          <datalist id="erp-product-categories">
            {CATEGORY_PRESETS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <datalist id="erp-product-subcategories">
            {subCategoryOptions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <datalist id="erp-product-collections">
            {COLLECTION_PRESETS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <datalist id="erp-product-sizes">
            {sizeOptions.map((sz) => (
              <option key={sz} value={sz} />
            ))}
          </datalist>
        </form>
      </CardContent>
    </Card>
  );
}
