import { Module } from '@nestjs/common';
import { BackupModule } from '../backup/backup.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MaintenanceController, RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';

@Module({
  imports: [BackupModule, InventoryModule],
  controllers: [RecoveryController, MaintenanceController],
  providers: [RecoveryService],
  exports: [RecoveryService],
})
export class RecoveryModule {}
