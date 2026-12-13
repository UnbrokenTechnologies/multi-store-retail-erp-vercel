import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const SupplierSchema = z.object({
  name: z.string().min(2).max(150),
  gstin: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().optional(),
});

@ApiTags('Suppliers')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('suppliers.profiles:view', 'purchases.orders:view')
  @ApiOperation({ summary: 'List suppliers for active tenant' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('suppliers').select('*').eq('tenant_id', tid),
      'List suppliers',
    );
  }

  @Post()
  @RequirePermissions('suppliers.profiles:create')
  @ApiOperation({ summary: 'Create supplier profile' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(SupplierSchema)) body: z.infer<typeof SupplierSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('suppliers')
        .insert({
          tenant_id: tid,
          name: body.name,
          details: { gstin: body.gstin, phone: body.phone, email: body.email, address: body.address },
        })
        .select()
        .single(),
      'Create supplier',
    );
  }
}

@Module({ controllers: [SuppliersController] })
export class SuppliersModule {}
