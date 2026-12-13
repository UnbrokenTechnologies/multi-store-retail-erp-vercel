import { Global, Module } from '@nestjs/common';
import { AppCacheService } from './app-cache.service';
import { MaintenanceService } from './maintenance.service';
import { SingleCompanyService } from './single-company.service';
import { SupabaseService } from './supabase.service';

@Global()
@Module({
  providers: [AppCacheService, SupabaseService, SingleCompanyService, MaintenanceService],
  exports: [AppCacheService, SupabaseService, SingleCompanyService, MaintenanceService],
})
export class CommonModule {}
