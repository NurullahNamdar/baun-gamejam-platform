import { AuthModule } from './auth/auth.module.js';
import { EventsModule } from './events/events.module.js';
import { JuryModule } from './jury/jury.module.js';
import { UsersModule } from './users/users.module.js';

/** JuryModule kendi zinciriyle Jam, takım ve başvuru modüllerini de getirir. */
export const FEATURE_MODULES = [AuthModule, UsersModule, EventsModule, JuryModule];
