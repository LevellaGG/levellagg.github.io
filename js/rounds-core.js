// Pure round logic (no DOM or network)
const _normTitle = typeof normalizeTitle === 'function' ? normalizeTitle : require('./common.js').normalizeTitle;

// 'none' | 'open-guest' | 'open-voter' | 'closed' | 'done'
function roundState(round, session, myVote) {
  if (!round) return 'none';
  if (round.status === 'done') return 'done';
  if (round.status === 'closed') return 'closed';
  return session ? 'open-voter' : 'open-guest';
}

// Whether a game with this title is in the archive (title or any of altTitles, comma-separated)
function archiveMatch(name, archiveGames) {
  const n = _normTitle(name);
  if (!n) return false;
  return (archiveGames || []).some(g =>
    _normTitle(g.title) === n ||
    String(g.altTitles || '').split(',').some(a => _normTitle(a) === n));
}

// Round game list: more votes rank higher, ties go to whichever was proposed first
function sortTally(rows) {
  return (rows || []).slice().sort((a, b) =>
    (Number(b.vote_count) - Number(a.vote_count)) ||
    (new Date(a.first_at) - new Date(b.first_at)));
}

// Small IGDB cover for search rows
function thumbUrl(url) {
  return String(url || '').replace('/t_cover_big/', '/t_cover_small/');
}

// Button for a search result: ctx = { tallyIds, rejectedIds, myVote }
function searchAction(igdbId, ctx) {
  ctx = ctx || {};
  if ((ctx.rejectedIds || []).includes(igdbId)) return { kind: 'rejected', label: 'Отклонена', disabled: true };
  if (ctx.myVote === igdbId) return { kind: 'mine', label: 'Твой выбор', disabled: true };
  if ((ctx.tallyIds || []).includes(igdbId)) return { kind: 'support', label: 'Поддержать', disabled: false };
  return { kind: 'pick', label: 'Выбрать', disabled: false };
}

// What the admin can do with the current round: 'open' | 'close' | 'reopen' | 'reopen-or-open'
// A closed round with no games can be neither spun nor finished, so we offer both reopening it and starting a new one.
function adminAction(round, gameCount) {
  if (!round || round.status === 'done') return 'open';
  if (round.status === 'open') return 'close';
  return gameCount === 0 ? 'reopen-or-open' : 'reopen';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { roundState, archiveMatch, sortTally, thumbUrl, searchAction, adminAction };
}
