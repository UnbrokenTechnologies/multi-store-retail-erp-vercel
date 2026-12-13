import { Module } from '@nestjs/common';
import { BackupController, BackupSettingsController } from './backup.controller';
import { BackupService } from './backup.service';

@Module({
  controllers: [BackupController, BackupSettingsController],
  providers: [BackupService],
  exports: [BackupService],
})
export class BackupModule {}
