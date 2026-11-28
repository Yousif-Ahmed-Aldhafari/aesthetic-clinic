import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ClinicalGovernanceController } from './clinical-governance.controller.js';
import { CdsGovernanceService } from './cds-governance.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [ClinicalGovernanceController],
  providers: [CdsGovernanceService],
  exports: [CdsGovernanceService],
})
export class ClinicalGovernanceModule {}
