import test from 'node:test';
import assert from 'node:assert/strict';
import { roundState, archiveMatch, sortTally, thumbUrl, searchAction, adminAction } from '../src/app/voting/round/round-rules.ts';
import { supabaseConfig } from '../src/app/supabase/env.ts';
import { environment as prod } from '../src/environments/environment.ts';
import { environment as dev } from '../src/environments/environment.development.ts';
import { archiveErrorKey, errorKey, pointsErrorKey, requireRows } from '../src/app/supabase/errors.ts';

const sess = { user: { id: 'u' } };

test('roundState: five states', () => {
  assert.equal(roundState(null, sess, null), 'none');
  assert.equal(roundState({ status: 'open' }, null, null), 'open-guest');
  assert.equal(roundState({ status: 'open' }, sess, null), 'open-voter');
  assert.equal(roundState({ status: 'closed' }, sess, 5), 'closed');
  assert.equal(roundState({ status: 'done' }, sess, 5), 'done');
});
test('roundState: done wins over session / guest', () => {
  assert.equal(roundState({ status: 'done' }, null, null), 'done');
});

const archive = [
  { title: 'The Last of Us', altTitles: 'TLOU, The Last of Us 1' },
  { title: 'Atomic Heart', altTitles: '' },
];
test('archiveMatch', () => {
  assert.equal(archiveMatch('The Last of Us 1', archive), true);
  assert.equal(archiveMatch('Atomic  heart', archive), true);
  assert.equal(archiveMatch('Doom', archive), false);
  assert.equal(archiveMatch('Doom', []), false);
});

test('supabaseConfig: dev only on localhost, prod everywhere', () => {
  assert.equal(supabaseConfig(dev, 'localhost'), dev.supabase);
  assert.equal(supabaseConfig(dev, '127.0.0.1'), dev.supabase);
  assert.equal(supabaseConfig(dev, 'levellagg.github.io'), null); // the live site never uses test
  assert.equal(supabaseConfig(prod, 'localhost'), prod.supabase);
  assert.equal(supabaseConfig(prod, 'levellagg.github.io'), prod.supabase);
  assert.ok(prod.supabase.url.startsWith('https://') && dev.supabase.url.startsWith('https://'));
  assert.notEqual(prod.supabase.url, dev.supabase.url);
});

test('errorKey mapping', () => {
  assert.equal(errorKey({ message: 'not_admin' }), 'errors.notAdmin');
  assert.equal(errorKey({ message: 'round_not_open' }), 'errors.roundNotOpen');
  assert.equal(errorKey({ code: '42501', message: 'x' }), 'errors.roundNotOpen');
  assert.equal(errorKey({ message: 'new row violates row-level security policy' }), 'errors.roundNotOpen');
  assert.equal(errorKey({ message: 'round_already_open' }), 'errors.roundAlreadyOpen');
  assert.equal(errorKey({ message: 'no_votes_for_game' }), 'errors.noVotesForGame');
  assert.equal(errorKey({ message: 'archive_bad_url' }), 'errors.archiveBadUrl');
  assert.equal(errorKey({ message: 'archive_bad_value' }), 'errors.archiveBadValue');
  assert.equal(errorKey({ message: 'archive_game_not_found' }), 'errors.archiveGameNotFound');
  assert.equal(errorKey({ message: 'boom' }), 'errors.generic');
  assert.equal(errorKey(null), 'errors.generic');
});

test('pointsErrorKey: the points-connect codes', () => {
  assert.equal(pointsErrorKey('twitch_app_mismatch'), 'points.errors.twitchAppMismatch');
  assert.equal(pointsErrorKey('reward_title_taken'), 'points.errors.rewardTitleTaken');
  assert.equal(pointsErrorKey('eventsub_secret_missing'), 'points.errors.eventsubSecretMissing');
  assert.equal(pointsErrorKey('not_admin'), 'errors.notAdmin');
  assert.equal(pointsErrorKey('unauthorized'), 'errors.unauthorized');
  assert.equal(pointsErrorKey('twitch_failed'), 'errors.generic');
  assert.equal(pointsErrorKey(undefined), 'errors.generic');
});

test('archiveErrorKey: a refused call means admins only', () => {
  assert.equal(archiveErrorKey({ code: '42501', message: 'permission denied for function archive_set_status' }), 'errors.notAdmin');
  assert.equal(archiveErrorKey({ message: 'not_admin' }), 'errors.notAdmin');
  assert.equal(archiveErrorKey({ message: 'archive_bad_url' }), 'errors.archiveBadUrl');
  assert.equal(archiveErrorKey({ message: 'boom' }), 'errors.generic');
});

test('requireRows: empty result means round closed', () => {
  assert.throws(() => requireRows([]), (e) => errorKey(e) === 'errors.roundNotOpen');
  assert.throws(() => requireRows(null), (e) => e.message === 'round_not_open');
  assert.deepEqual(requireRows([{ igdb_id: 1 }]), [{ igdb_id: 1 }]);
});

test('sortTally: vote_count desc, then first_at asc, no mutation', () => {
  const rows = [
    { igdb_id: 1, vote_count: 1, first_at: '2026-01-01T00:00:00Z' },
    { igdb_id: 2, vote_count: 3, first_at: '2026-01-03T00:00:00Z' },
    { igdb_id: 3, vote_count: 3, first_at: '2026-01-02T00:00:00Z' },
    { igdb_id: 4, vote_count: '2', first_at: '2026-01-01T00:00:00Z' },
  ];
  const copy = rows.slice();
  assert.deepEqual(sortTally(rows).map(r => r.igdb_id), [3, 2, 4, 1]);
  assert.deepEqual(rows, copy);
  assert.deepEqual(sortTally(null), []);
});

test('thumbUrl: t_cover_big -> t_cover_small, other urls untouched', () => {
  assert.equal(thumbUrl('https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg'),
    'https://images.igdb.com/igdb/image/upload/t_cover_small/abc.jpg');
  assert.equal(thumbUrl('https://x/y.jpg'), 'https://x/y.jpg');
  assert.equal(thumbUrl(null), '');
});

test('searchAction: rejected > mine > support > pick', () => {
  const ctx = { tallyIds: [10, 11], rejectedIds: [12], myVote: 11 };
  assert.deepEqual(searchAction(12, ctx), { kind: 'rejected', labelKey: 'voting.action.rejected', disabled: true });
  assert.deepEqual(searchAction(11, ctx), { kind: 'mine', labelKey: 'voting.action.mine', disabled: true });
  assert.deepEqual(searchAction(10, ctx), { kind: 'support', labelKey: 'voting.action.support', disabled: false });
  assert.deepEqual(searchAction(99, ctx), { kind: 'pick', labelKey: 'voting.action.pick', disabled: false });
  assert.equal(searchAction(5, {}).kind, 'pick');
});

test('adminAction by round status', () => {
  assert.equal(adminAction(null), 'open');
  assert.equal(adminAction({ status: 'done' }), 'open');
  assert.equal(adminAction({ status: 'open' }), 'close');
  assert.equal(adminAction({ status: 'closed' }), 'reopen');
});

test('adminAction: closed round with no games can be reopened or replaced', () => {
  assert.equal(adminAction({ status: 'closed' }, 0), 'reopen-or-open');
  assert.equal(adminAction({ status: 'closed' }, 3), 'reopen');
  assert.equal(adminAction({ status: 'open' }, 0), 'close');
  assert.equal(adminAction({ status: 'done' }, 0), 'open');
});

test('errorKey: RPC state codes and unauthorized', () => {
  assert.equal(errorKey({ message: 'round_not_closed' }), 'errors.roundNotClosed');
  assert.equal(errorKey({ message: 'round_done' }), 'errors.roundDone');
  assert.equal(errorKey({ message: 'round_not_found' }), 'errors.roundNotFound');
  assert.equal(errorKey({ message: 'unauthorized' }), 'errors.unauthorized');
  assert.equal(errorKey({ code: '42501', message: 'permission denied for table votes' }), 'errors.roundNotOpen');
});
