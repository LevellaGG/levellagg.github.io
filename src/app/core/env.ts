export type EnvName = 'prod' | 'dev';

export const ENVS: Record<EnvName, { url: string; key: string }> = {
  // live site (GitHub Pages); never run seed.sql / reset.sql here
  prod: { url: 'https://ybsuxeviicgghipazycu.supabase.co', key: 'sb_publishable_6MnDn9uP9UtZslY1TvKOcw_HTcY88MF' },
  // test project with fake viewers and seed data; used on localhost
  dev: { url: 'https://wdoigvfdculiwzmuxyyj.supabase.co', key: 'sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV' },
};

// Only localhost may use dev, so the live site can never end up on the test project.
export function pickEnv(hostname: string, requested: string): EnvName {
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return local && requested === 'dev' ? 'dev' : 'prod';
}
