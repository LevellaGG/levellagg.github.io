// Shape of src/environments/environment*.ts
export interface SupabaseConfig {
  url: string;
  key: string;
}

export interface Environment {
  production: boolean;
  supabase: SupabaseConfig;
}

// A non-production (dev/test) config works only on localhost, so a dev build deployed by mistake
// can never reach the test project from the live site; there it gets no client ('service_unavailable').
export function supabaseConfig(env: Environment, hostname: string): SupabaseConfig | null {
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return env.production || local ? env.supabase : null;
}
