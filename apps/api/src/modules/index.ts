import { AuthModule } from './auth/auth.module.js';
import { CertificatesModule } from './certificates/certificates.module.js';
import { CommunityModule } from './community/community.module.js';
import { EventsModule } from './events/events.module.js';
import { JuryModule } from './jury/jury.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ShowcaseModule } from './showcase/showcase.module.js';
import { UsersModule } from './users/users.module.js';

/** JuryModule Jam, takım ve başvuru modüllerini; CertificatesModule eğitim ve hakedişi; ReportsModule bütçe ve lojistiği de getirir. */
export const FEATURE_MODULES = [AuthModule, UsersModule, EventsModule, JuryModule, CertificatesModule, CommunityModule, ReportsModule, ShowcaseModule, MaintenanceModule];
