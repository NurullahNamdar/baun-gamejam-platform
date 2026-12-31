import { ApplicationsModule } from './applications/applications.module.js';
import { AuthModule } from './auth/auth.module.js';
import { EventsModule } from './events/events.module.js';
import { UsersModule } from './users/users.module.js';

export const FEATURE_MODULES = [AuthModule, UsersModule, EventsModule, ApplicationsModule];
