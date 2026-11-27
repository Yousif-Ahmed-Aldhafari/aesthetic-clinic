import { ObservabilityModule } from './observability/observability.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';
import { AuditModule } from './audit/audit.module.js';
import { ClinicAdministrationController, PublicAssetController } from './identity/clinic-administration.controller.js';
import { PlatformFoundationController } from './identity/platform-foundation.controller.js';
import { AssetStore, LocalAssetStore } from './identity/asset-store.js';
import { GoogleCloudStorageAssetStore } from './identity/google-cloud-storage.asset-store.js';
import { ConfigService } from '@nestjs/config';
import type { Environment } from './config/environment.js';
import { AssetService } from './identity/asset.service.js';
import { DomainVerifier } from './identity/domain-verifier.js';
import { BillingController } from './billing/billing.controller.js';
import { QueueController } from './queue/queue.controller.js';
import { PublicQueueController } from './queue/public-queue.controller.js';
import { QueueStreams } from './queue/queue-streams.js';
import { AppointmentController } from './appointments/appointment.controller.js';
import { SchedulingController } from './appointments/scheduling.controller.js';
import { PatientController } from './patients/patient.controller.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';
import { validateEnvironment } from './config/environment.js';
import { SecretVaultService } from './config/secret-vault.service.js';
import { ConnectionManagementService } from './prisma/connection-management.service.js';
import { DistributedEventBusService } from './events/distributed-event-bus.js';
import { DistributedSessionCacheService } from './auth/distributed-session-cache.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PublicBrandingController } from './clinics/public-branding.controller.js';
import { PublicBrandingService } from './clinics/public-branding.service.js';
import { AuthModule } from './auth/auth.module.js';
import { ClinicContextController } from './clinics/clinic-context.controller.js';
import { ClinicalController } from './clinical/clinical.controller.js';
import { TreatmentController } from './treatments/treatment.controller.js';
import { ConsentController } from './consent/consent.controller.js';
import { ClinicalPhotoModule } from './clinical-photos/clinical-photo.module.js';
import { ClinicalFollowUpModule } from './clinical-followups/followup.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { PatientPortalModule } from './portal/patient-portal.module.js';
import { BranchModule } from './branches/branch.module.js';
import { CostingModule } from './costing/costing.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { SpecialtyModule } from './specialties/specialty.module.js';
import { ClinicalFoundationModule } from './clinical-foundation/clinical-foundation.module.js';
import { ClinicalOrdersModule } from './clinical-orders/clinical-orders.module.js';
import { ClinicalFormsModule } from './clinical-forms/clinical-forms.module.js';
import { KmsModule } from './kms/kms.module.js';
import { ClinicalGovernanceModule } from './clinical-governance/clinical-governance.module.js';
import { InteroperabilityModule } from './interoperability/interoperability.module.js';
import { DentistryModule } from './dentistry/dentistry.module.js';
import { PediatricsModule } from './pediatrics/pediatrics.module.js';
import { ObGynModule } from './obgyn/obgyn.module.js';
import { OphthalmologyEntModule } from './ophthalmology-ent/ophthalmology-ent.module.js';
import { OrthopedicsPhysiotherapyModule } from './orthopedics-physiotherapy/orthopedics-physiotherapy.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: resolve(import.meta.dirname, '../../../.env'),
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuthModule,
    AuditModule,
    PrivacyModule,
    ObservabilityModule,
    ClinicalPhotoModule,
    ClinicalFollowUpModule,
    InventoryModule,
    PatientPortalModule,
    BranchModule,
    CostingModule,
    IntegrationsModule,
    SpecialtyModule,
    ClinicalFoundationModule,
    ClinicalOrdersModule,
    ClinicalFormsModule,
    KmsModule,
    ClinicalGovernanceModule,
    InteroperabilityModule,
    DentistryModule,
    PediatricsModule,
    ObGynModule,
    OphthalmologyEntModule,
    OrthopedicsPhysiotherapyModule,
  ],
  controllers: [ConsentController,TreatmentController,ClinicalController,ClinicAdministrationController,PublicAssetController,PlatformFoundationController,BillingController,QueueController,PublicQueueController,AppointmentController,SchedulingController,PatientController, PublicBrandingController, ClinicContextController],
  providers: [
    LocalAssetStore,
    GoogleCloudStorageAssetStore,
    {
      provide: AssetStore,
      useFactory: (config: ConfigService<Environment, true>, local: LocalAssetStore, gcs: GoogleCloudStorageAssetStore) => {
        const choice = config.get('ASSET_STORE_PROVIDER' as any, { infer: true }) || process.env.ASSET_STORE_PROVIDER;
        if (choice === 'gcs' || choice === 'google-cloud-storage') return gcs;
        return local;
      },
      inject: [ConfigService, LocalAssetStore, GoogleCloudStorageAssetStore],
    },
    AssetService,
    DomainVerifier,
    QueueStreams,
    PublicBrandingService,
    SecretVaultService,
    ConnectionManagementService,
    DistributedEventBusService,
    DistributedSessionCacheService,
  ],
  exports: [SecretVaultService, ConnectionManagementService, DistributedEventBusService, DistributedSessionCacheService],
})
export class AppModule {}
