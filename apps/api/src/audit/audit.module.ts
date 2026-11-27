import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuditService } from './audit.service.js';
import { AuditController } from './audit.controller.js';
import { AuditRetentionService } from './audit-retention.service.js';
import { AuditArchivalService } from './audit-archival.service.js';
import { AuditIntegrityVerifier } from './audit-integrity-verifier.js';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [AuditController],
  providers: [
    AuditService,
    AuditRetentionService,
    AuditArchivalService,
    AuditIntegrityVerifier,
  ],
  exports: [
    AuditService,
    AuditRetentionService,
    AuditArchivalService,
    AuditIntegrityVerifier,
  ],
})
export class AuditModule {}
