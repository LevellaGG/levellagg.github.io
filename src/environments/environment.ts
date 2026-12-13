import type { Environment } from '../app/supabase/env.ts';

// Production build and `npm run start:prod`: the live Supabase project.
// Never run seed.sql / reset.sql on it. The key is the publishable one (safe in the browser), never service_role.
export const environment: Environment = {
  production: true,
  supabase: { url: 'https://ybsuxeviicgghipazycu.supabase.co', key: 'sb_publishable_6MnDn9uP9UtZslY1TvKOcw_HTcY88MF' },
};
