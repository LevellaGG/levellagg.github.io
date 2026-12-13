import { Service } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { defer, from, map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { supabaseConfig } from './env.ts';

@Service({ autoProvided: false })
export class Supabase {
  // null if the config is not allowed on this host or the client could not be created
  // (the callers then fail with 'service_unavailable')
  public readonly client: SupabaseClient | null = this.createClient();

  private createClient(): SupabaseClient | null {
    const config = supabaseConfig(environment, location.hostname);
    if (!config) return null;
    try {
      return createClient(config.url, config.key, {
        auth: { detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
      });
    } catch {
      return null;
    }
  }
}

export const UNAVAILABLE = { message: 'service_unavailable' };

// Lazy, single-value Observable over a supabase-js call; throws `error` where the JS did.
export function query$<T>(call: () => PromiseLike<{ data: T; error: unknown }>): Observable<T> {
  return defer(() => from(call())).pipe(
    map(({ data, error }) => {
      if (error) throw error;
      return data;
    }),
  );
}
