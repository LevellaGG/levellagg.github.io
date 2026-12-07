// Supabase client, Twitch sign-in, API wrappers
const ENVS = {
  // live site (GitHub Pages); never run seed.sql / reset.sql here
  prod: { url: 'https://ybsuxeviicgghipazycu.supabase.co', key: 'sb_publishable_6MnDn9uP9UtZslY1TvKOcw_HTcY88MF' },
  // test project with fake viewers and seed data; used on localhost
  dev: { url: 'https://wdoigvfdculiwzmuxyyj.supabase.co', key: 'sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV' },
};

// The environment is chosen when the site is served, not in the page:
// js/env.js sets window.LG_ENV. The committed file says 'prod' (what GitHub Pages
// serves); the local dev server replaces it ('npm run dev' -> dev, 'npm run dev:prod' -> prod).
// Only localhost may use dev, so the live site can never end up on the test project.
function pickEnv(hostname, requested) {
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return local && requested === 'dev' ? 'dev' : 'prod';
}

const GENERIC_ERROR = 'Что-то пошло не так, попробуй ещё раз';
function errorText(err) {
  const msg = String((err && err.message) || '');
  const code = err && err.code;
  if (msg.includes('not_admin')) return 'Только для админов';
  if (msg.includes('round_not_open') || code === '42501' || /row-level security/i.test(msg)) return 'Приём игр закрыт';
  if (msg.includes('round_already_open')) return 'Раунд уже открыт';
  if (msg.includes('round_not_closed')) return 'Сначала закрой приём';
  if (msg.includes('round_done')) return 'Раунд уже завершён';
  if (msg.includes('round_not_found')) return 'Раунд не найден';
  if (msg.includes('unauthorized')) return 'Войди через Twitch';
  if (msg.includes('no_votes_for_game')) return 'За эту игру никто не голосовал';
  return GENERIC_ERROR;
}

// If js/vendor/supabase.js failed to load, sb and api === null (check `if (!api)`)
const IS_BROWSER = typeof window !== 'undefined' && typeof supabase !== 'undefined';
const ENV = IS_BROWSER ? pickEnv(location.hostname, window.LG_ENV) : 'prod';
const sb = IS_BROWSER
  ? supabase.createClient(
      ENVS[ENV].url,
      ENVS[ENV].key,
      { auth: { detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } })
  : null;

const must = ({ data, error }) => { if (error) throw error; return data; };

// RLS on update/delete votes (status='open' in USING) silently returns 0 rows on a closed round
function requireRows(rows) {
  if (!rows || !rows.length) throw { message: 'round_not_open' };
  return rows;
}

const api = IS_BROWSER ? {
  async session() { return (await sb.auth.getSession()).data.session; },
  async signIn() {
    return must(await sb.auth.signInWithOAuth({
      provider: 'twitch',
      options: { redirectTo: location.origin + location.pathname + '?tab=choose' },
    }));
  },
  async signOut() { must(await sb.auth.signOut()); },
  async isAdmin() {
    const s = await api.session();
    if (!s) return false;
    const { data, error } = await sb.rpc('is_admin');
    return !error && data === true;
  },
  async profile(userId) {
    const { data } = await sb.from('profiles').select('id, twitch_name, avatar_url').eq('id', userId).maybeSingle();
    return data || null;
  },
  async currentRound() {
    return must(await sb.from('rounds').select('*').order('opened_at', { ascending: false }).limit(1).maybeSingle());
  },
  async tally(roundId) {
    return must(await sb.from('round_tally').select('*').eq('round_id', roundId).order('vote_count', { ascending: false }).order('first_at', { ascending: true }));
  },
  async rejectedIds(roundId) {
    const rows = must(await sb.from('round_rejections').select('igdb_id').eq('round_id', roundId));
    return rows.map(r => r.igdb_id);
  },
  async myVote(roundId) {
    const s = await api.session();
    if (!s) return null;
    const row = must(await sb.from('votes').select('igdb_id').eq('round_id', roundId).eq('user_id', s.user.id).maybeSingle());
    return row ? row.igdb_id : null;
  },
  // clients may only UPDATE igdb_id, so no upsert: update if a vote exists, else insert
  async vote(roundId, igdbId) {
    const s = await api.session();
    if (!s) throw new Error('not_signed_in');
    const existing = must(await sb.from('votes').select('igdb_id').eq('round_id', roundId).eq('user_id', s.user.id).maybeSingle());
    if (existing) {
      requireRows(must(await sb.from('votes').update({ igdb_id: igdbId }).eq('round_id', roundId).eq('user_id', s.user.id).select()));
    } else {
      must(await sb.from('votes').insert({ round_id: roundId, igdb_id: igdbId }));
    }
  },
  async withdraw(roundId) {
    const s = await api.session();
    if (!s) return;
    requireRows(must(await sb.from('votes').delete().eq('round_id', roundId).eq('user_id', s.user.id).select()));
  },
  async search(q) {
    // functions.invoke sends Authorization: Bearer <access_token> of the current session by itself
    const { data, error } = await sb.functions.invoke('igdb-search', { body: { q } });
    if (error) {
      if (error.context && error.context.status === 401) throw { message: 'unauthorized' };
      throw error;
    }
    return (data && data.games) || [];
  },
  async history() {
    const rounds = must(await sb.from('rounds').select('*').eq('status', 'done').order('opened_at', { ascending: false }));
    const ids = [...new Set(rounds.map(r => r.winner_igdb_id).filter(x => x != null))];
    let byId = new Map();
    if (ids.length) byId = new Map(must(await sb.from('games').select('*').in('igdb_id', ids)).map(g => [g.igdb_id, g]));
    return rounds.map(round => ({ round, winner: byId.get(round.winner_igdb_id) || null }));
  },
  async openRound(title) { return must(await sb.rpc('open_round', { p_title: title })); },
  async closeRound(id) { return must(await sb.rpc('close_round', { p_round: id })); },
  async reopenRound(id) { return must(await sb.rpc('reopen_round', { p_round: id })); },
  async rejectGame(roundId, igdbId) { return must(await sb.rpc('reject_game', { p_round: roundId, p_igdb: igdbId })); },
  async setWinner(roundId, igdbId) { return must(await sb.rpc('set_round_winner', { p_round: roundId, p_igdb: igdbId })); },
} : null;

// ---------- sign-in block in the header ----------
async function renderAuthBox() {
  const box = document.getElementById('authBox');
  if (!box || !api) return;
  const session = await api.session();
  if (!session) {
    box.innerHTML = '<button class="auth-btn" id="authIn">Войти через Twitch</button>';
    document.getElementById('authIn').addEventListener('click', () => api.signIn().catch(e => alert(errorText(e))));
    return;
  }
  const meta = session.user.user_metadata || {};
  const [profile, admin] = await Promise.all([api.profile(session.user.id).catch(() => null), api.isAdmin().catch(() => false)]);
  const name = (profile && profile.twitch_name) || meta.preferred_username || meta.name || meta.full_name || 'Зритель';
  const avatar = (profile && profile.avatar_url) || meta.avatar_url || meta.picture || '';
  box.innerHTML = `
    ${avatar && safeUrl(avatar) ? `<img class="auth-avatar" src="${esc(safeUrl(avatar))}" alt="">` : ''}
    <span class="auth-name">${esc(name)}</span>
    ${admin ? '<span class="auth-badge">админ</span>' : ''}
    <button class="auth-btn" id="authOut">Выйти</button>`;
  document.getElementById('authOut').addEventListener('click', () => api.signOut().catch(e => alert(errorText(e))));
}

if (IS_BROWSER) {
  // cancelling Twitch sign-in returns #error=... / ?error=... — remove it from the URL
  const _q = new URLSearchParams(location.search), _h = new URLSearchParams(location.hash.slice(1));
  if (_q.has('error') || _h.has('error')) {
    // a cancelled Twitch prompt (access_denied) is not worth a message; anything else is a real failure
    const _code = _q.get('error') || _h.get('error');
    const _desc = _q.get('error_description') || _h.get('error_description') || _code;
    if (_code !== 'access_denied') setTimeout(() => alert('Не удалось войти через Twitch: ' + _desc), 0);
    _q.delete('error'); _q.delete('error_code'); _q.delete('error_description');
    const qs = _q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (_h.has('error') ? '' : location.hash));
  }
  renderAuthBox();
  // don't call supabase queries synchronously inside the callback (deadlock) — defer them
  sb.auth.onAuthStateChange(() => setTimeout(() => {
    renderAuthBox();
    if (typeof state !== 'undefined' && state.tab === 'choose' && typeof renderChoose === 'function') renderChoose();
  }, 0));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ENVS, pickEnv, errorText, requireRows };
}
