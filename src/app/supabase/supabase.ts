import { Service } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { defer, from, map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ENVS, EnvName, pickEnv } from './env.ts';

@Service({ autoProvided: false })
export class Supabase {
  public readonly env: EnvName = pickEnv(location.hostname, environment.requestedEnv);
  // null if the client could not be created (the callers then fail with 'service_unavailable')
  public readonly client: SupabaseClient | null = this.createClient();

  private createClient(): SupabaseClient | null {
    try {
      return createClient(ENVS[this.env].url, ENVS[this.env].key, {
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
