import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from './supabase.service';

export interface SingleCompanyBinding {
  companyId: string;
  companyName: string;
  internalTenantId: string;
}

@Injectable()
export class SingleCompanyService {
  private cached: SingleCompanyBinding | null = null;

  constructor(private readonly supabaseService: SupabaseService) {}

  async getBinding(): Promise<SingleCompanyBinding> {
    if (this.cached) return this.cached;
    if (!this.supabaseService.isConfigured) {
      throw new InternalServerErrorException('Supabase is not configured');
    }

    const envCompanyId = process.env.APP_COMPANY_ID?.trim();
    const envTenantId = process.env.APP_INTERNAL_TENANT_ID?.trim();
    const db = this.supabaseService.admin;

    if (envCompanyId && envTenantId) {
      const { data: comp, error } = await db
        .from('companies')
        .select('id, name, tenant_id')
        .eq('id', envCompanyId)
        .eq('tenant_id', envTenantId)
        .maybeSingle();

      if (error || !comp) {
        throw new InternalServerErrorException(
          'Configured APP_COMPANY_ID / APP_INTERNAL_TENANT_ID not found in database',
        );
      }

      this.cached = {
        companyId: comp.id as string,
        companyName: comp.name as string,
        internalTenantId: comp.tenant_id as string,
      };
      return this.cached;
    }

    const { data: companies, error } = await db
      .from('companies')
      .select('id, name, tenant_id')
      .limit(2);

    if (error || !companies || companies.length !== 1) {
      throw new InternalServerErrorException(
        'Single-company ERP requires exactly one company record or explicit APP_COMPANY_ID pinning',
      );
    }

    this.cached = {
      companyId: companies[0].id as string,
      companyName: companies[0].name as string,
      internalTenantId: companies[0].tenant_id as string,
    };
    return this.cached;
  }

  invalidateCache(): void {
    this.cached = null;
  }
}
