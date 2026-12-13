import { Module } from '@nestjs/common';
import { BackupModule } from '../backup/backup.module';
import { InternalCronController, JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [BackupModule],
  controllers: [JobsController, InternalCronController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
