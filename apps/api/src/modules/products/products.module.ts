import { BadRequestException, Body, ConflictException, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreateProductSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('catalog.products:view', 'pos.billing:view', 'inventory.stock:view')
  @ApiOperation({ summary: 'List products with corporate hierarchy, variants, barcodes, and minor-unit pricing' })
  async list(@CurrentUser() user: AuthenticatedContext, @Query('search') search?: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    let q = db
      .from('product_variants')
      .select(
        'id, product_id, sku, selling_price, attributes, products(id, name, hsn, active, category_id, brand_id, tax_rate_id, categories(name), brands(name)), barcodes(barcode)',
      )
      .eq('tenant_id', tid);
    if (search) {
      q = q.ilike('sku', `%${search}%`);
    }
    const rows = unwrapSupabase(await q, 'List products');
    return rows.map((v) => {
      const prod = v.products as unknown as {
        id?: string;
        name?: string;
        hsn?: string | null;
        active?: boolean;
        categories?: { name?: string } | null;
        brands?: { name?: string } | null;
      } | null;
      const attrs = (v.attributes ?? {}) as Record<string, unknown>;
      const barcodeList = ((v.barcodes as unknown as Array<{ barcode?: string }> | null) ?? [])
        .map((b) => b.barcode)
        .filter((b): b is string => Boolean(b));
      const sellingPriceMinor = Math.round(Number(v.selling_price) * 100);
      return {
        id: prod?.id ?? v.product_id,
        variantId: v.id,
        productCode: (attrs.productCode as string | null) ?? null,
        sku: v.sku,
        name: prod?.name ?? v.sku,
        hsn: prod?.hsn ?? null,
        categoryName: prod?.categories?.name ?? (attrs.categoryName as string | null) ?? null,
        subCategory: (attrs.subCategory as string | null) ?? null,
        brandName: prod?.brands?.name ?? (attrs.brandName as string | null) ?? null,
        collection: (attrs.collection as string | null) ?? null,
        seasonality: (attrs.seasonality as string | null) ?? null,
        gender: (attrs.gender as string | null) ?? null,
        size: (attrs.size as string | null) ?? null,
        color: (attrs.color as string | null) ?? null,
        gstRatePercent: attrs.gstRatePercent !== undefined && attrs.gstRatePercent !== null ? Number(attrs.gstRatePercent) : null,
        purchasePriceMinor: Number(attrs.purchasePriceMinor ?? 0),
        mrpMinor: Number(attrs.mrpMinor ?? sellingPriceMinor),
        barcode: barcodeList[0] ?? null,
        barcodes: barcodeList,
        sellingPriceMinor,
        active: prod?.active ?? true,
        attributes: v.attributes,
      };
    });
  }

  private async resolveNamedTaxonomy(
    table: 'categories' | 'brands',
    tid: string,
    explicitId?: string,
    name?: string,
  ): Promise<string | null> {
    if (explicitId) return explicitId;
    const cleanName = name?.trim();
    if (!cleanName) return null;
    const db = this.supabaseService.admin;
    const { data: existing } = await db
      .from(table)
      .select('id, name')
      .eq('tenant_id', tid)
      .ilike('name', cleanName)
      .limit(1)
      .maybeSingle();
    if (existing?.id) return existing.id as string;
    const { data: created } = await db
      .from(table)
      .insert({ tenant_id: tid, name: cleanName, details: {} })
      .select('id')
      .single();
    return (created?.id as string) ?? null;
  }

  @Post()
  @RequirePermissions('catalog.products:create')
  @ApiOperation({ summary: 'Create a product with corporate retail attributes, primary variant SKU, and mandatory barcode(s)' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateProductSchema)) body: z.infer<typeof CreateProductSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const cleanBarcodes = Array.from(new Set(body.barcodes.map((b) => b.trim()).filter(Boolean)));
    if (cleanBarcodes.length === 0) {
      throw new BadRequestException('At least one valid barcode is required');
    }

    const { data: existingBarcodes } = await db
      .from('barcodes')
      .select('barcode')
      .eq('tenant_id', tid)
      .in('barcode', cleanBarcodes);
    if ((existingBarcodes ?? []).length > 0) {
      throw new ConflictException(
        `Barcode ${(existingBarcodes ?? [])[0]?.barcode} is already assigned to another product`,
      );
    }

    const [resolvedCategoryId, resolvedBrandId] = await Promise.all([
      this.resolveNamedTaxonomy('categories', tid, body.categoryId, body.categoryName),
      this.resolveNamedTaxonomy('brands', tid, body.brandId, body.brandName),
    ]);

    const product = unwrapSupabase(
      await db
        .from('products')
        .insert({
          tenant_id: tid,
          name: body.name.trim(),
          hsn: body.hsn?.trim() || null,
          active: true,
          category_id: resolvedCategoryId,
          brand_id: resolvedBrandId,
          unit_id: body.unitId ?? null,
          tax_rate_id: body.taxRateId ?? null,
        })
        .select()
        .single(),
      'Create product',
    );

    const variantAttributes = {
      productCode: body.productCode?.trim() || null,
      categoryName: body.categoryName?.trim() || null,
      subCategory: body.subCategory?.trim() || null,
      brandName: body.brandName?.trim() || null,
      collection: body.collection?.trim() || null,
      seasonality: body.seasonality?.trim() || null,
      gender: body.gender?.trim() || null,
      size: body.size?.trim() || null,
      color: body.color?.trim() || null,
      gstRatePercent: body.gstRatePercent ?? null,
      mrpMinor: body.mrpMinor ?? body.sellingPriceMinor,
      purchasePriceMinor: body.purchasePriceMinor ?? 0,
      wholesalePriceMinor: body.wholesalePriceMinor ?? 0,
      minStock: body.minStock,
      reorderLevel: body.reorderLevel,
      taxInclusive: body.taxInclusive,
    };

    const variant = unwrapSupabase(
      await db
        .from('product_variants')
        .insert({
          tenant_id: tid,
          product_id: product.id,
          sku: body.sku.trim(),
          selling_price: (body.sellingPriceMinor / 100).toFixed(2),
          attributes: variantAttributes,
        })
        .select()
        .single(),
      'Create variant',
    );

    unwrapSupabase(
      await db
        .from('barcodes')
        .insert(
          cleanBarcodes.map((barcode) => ({
            tenant_id: tid,
            barcode,
            variant_id: variant.id,
          })),
        )
        .select(),
      'Create barcodes',
    );

    return {
      id: product.id,
      variantId: variant.id,
      productCode: variantAttributes.productCode,
      sku: variant.sku,
      name: product.name,
      hsn: product.hsn,
      categoryName: variantAttributes.categoryName,
      subCategory: variantAttributes.subCategory,
      collection: variantAttributes.collection,
      seasonality: variantAttributes.seasonality,
      gender: variantAttributes.gender,
      size: variantAttributes.size,
      color: variantAttributes.color,
      purchasePriceMinor: variantAttributes.purchasePriceMinor,
      mrpMinor: variantAttributes.mrpMinor,
      gstRatePercent: variantAttributes.gstRatePercent,
      barcode: cleanBarcodes[0],
      barcodes: cleanBarcodes,
      sellingPriceMinor: body.sellingPriceMinor,
      active: true,
    };
  }

  @Patch(':id/status')
  @RequirePermissions('catalog.products:edit')
  @ApiOperation({ summary: 'Activate or deactivate a product' })
  async toggleStatus(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { active: boolean },
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('products')
        .update({ active: Boolean(body.active) })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Update product status',
    );
  }
}

@Module({ controllers: [ProductsController] })
export class ProductsModule {}
