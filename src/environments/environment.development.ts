import type { Environment } from '../app/supabase/env.ts';

// `npm start`: the dev/test Supabase project with fake viewers and seed data. Works on localhost only.
export const environment: Environment = {
  production: false,
  supabase: { url: 'https://wdoigvfdculiwzmuxyyj.supabase.co', key: 'sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV' },
};
