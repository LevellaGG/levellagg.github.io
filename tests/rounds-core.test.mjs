import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { roundState, archiveMatch } = require('../js/rounds-core.js');
const { pickEnv, ENVS, errorText, requireRows } = require('../js/backend.js');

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

test('pickEnv branches', () => {
  assert.equal(pickEnv('localhost', 'dev'), 'dev');
  assert.equal(pickEnv('127.0.0.1', 'dev'), 'dev');
  assert.equal(pickEnv('localhost', 'prod'), 'prod');
  assert.equal(pickEnv('localhost', undefined), 'prod'); // no env.js -> the safe default is the committed one
  assert.equal(pickEnv('levellagg.github.io', 'prod'), 'prod');
  assert.equal(pickEnv('levellagg.github.io', 'dev'), 'prod'); // the live site never uses test
  assert.ok(ENVS.prod.url.startsWith('https://') && ENVS.dev.url.startsWith('https://'));
});

test('errorText mapping', () => {
  assert.equal(errorText({ message: 'not_admin' }), 'Только для админов');
  assert.equal(errorText({ message: 'round_not_open' }), 'Приём игр закрыт');
  assert.equal(errorText({ code: '42501', message: 'x' }), 'Приём игр закрыт');
  assert.equal(errorText({ message: 'new row violates row-level security policy' }), 'Приём игр закрыт');
  assert.equal(errorText({ message: 'round_already_open' }), 'Раунд уже открыт');
  assert.equal(errorText({ message: 'no_votes_for_game' }), 'За эту игру никто не голосовал');
  assert.equal(errorText({ message: 'boom' }), 'Что-то пошло не так, попробуй ещё раз');
  assert.equal(errorText(null), 'Что-то пошло не так, попробуй ещё раз');
});

test('requireRows: empty result means round closed', () => {
  assert.throws(() => requireRows([]), (e) => errorText(e) === 'Приём игр закрыт');
  assert.throws(() => requireRows(null), (e) => e.message === 'round_not_open');
  assert.deepEqual(requireRows([{ igdb_id: 1 }]), [{ igdb_id: 1 }]);
});

const { sortTally, thumbUrl, searchAction, adminAction } = require('../js/rounds-core.js');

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
  assert.deepEqual(searchAction(12, ctx), { kind: 'rejected', label: 'Отклонена', disabled: true });
  assert.deepEqual(searchAction(11, ctx), { kind: 'mine', label: 'Твой выбор', disabled: true });
  assert.deepEqual(searchAction(10, ctx), { kind: 'support', label: 'Поддержать', disabled: false });
  assert.deepEqual(searchAction(99, ctx), { kind: 'pick', label: 'Выбрать', disabled: false });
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

test('errorText: RPC state codes and unauthorized', () => {
  assert.equal(errorText({ message: 'round_not_closed' }), 'Сначала закрой приём');
  assert.equal(errorText({ message: 'round_done' }), 'Раунд уже завершён');
  assert.equal(errorText({ message: 'round_not_found' }), 'Раунд не найден');
  assert.equal(errorText({ message: 'unauthorized' }), 'Войди через Twitch');
  assert.equal(errorText({ code: '42501', message: 'permission denied for table votes' }), 'Приём игр закрыт');
});
