import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MIN_STAKE, amountProblem, defaultAmount, parseAmount, quickAmounts, stakeAction } from '../src/app/voting/points/stake-rules.ts';

test('the default minimum stake is 3000', () => assert.equal(DEFAULT_MIN_STAKE, 3000));

test('parseAmount: whole positive numbers, spaces allowed', () => {
  assert.equal(parseAmount('3000'), 3000);
  assert.equal(parseAmount(' 10 000 '), 10000);
  assert.equal(parseAmount(4500), 4500);
  assert.ok(Number.isNaN(parseAmount('')));
  assert.ok(Number.isNaN(parseAmount('12.5')));
  assert.ok(Number.isNaN(parseAmount('abc')));
  assert.ok(Number.isNaN(parseAmount(null)));
});

test('amountProblem: a first stake of at least 3000, never more than the balance', () => {
  assert.equal(amountProblem(3000, { credits: 6000, current: 0, min: 3000 }), null);
  assert.equal(amountProblem(6000, { credits: 6000, current: 0, min: 3000 }), null);
  assert.equal(amountProblem(2999, { credits: 6000, current: 0, min: 3000 }), 'stake_too_small');
  assert.equal(amountProblem(6001, { credits: 6000, current: 0, min: 3000 }), 'not_enough_credits');
  assert.equal(amountProblem(0, { credits: 6000, current: 0, min: 3000 }), 'bad_amount');
  assert.equal(amountProblem(NaN, { credits: 6000, current: 0, min: 3000 }), 'bad_amount');
  // too small is said first: buying credits will not make 1000 a valid first stake
  assert.equal(amountProblem(1000, { credits: 500, current: 0, min: 3000 }), 'stake_too_small');
});

test('amountProblem: a raise can be any amount up to the balance', () => {
  assert.equal(amountProblem(1, { credits: 100, current: 3000, min: 3000 }), null);
  assert.equal(amountProblem(101, { credits: 100, current: 3000, min: 3000 }), 'not_enough_credits');
  assert.equal(amountProblem(-1, { credits: 100, current: 3000, min: 3000 }), 'bad_amount');
});

test('defaultAmount: 3000 for a first stake, 1000 (or what is left) for a raise', () => {
  assert.equal(defaultAmount(10000, 0, 3000), 3000);
  assert.equal(defaultAmount(1000, 0, 3000), 3000);
  assert.equal(defaultAmount(10000, 3000, 3000), 1000);
  assert.equal(defaultAmount(400, 3000, 3000), 400);
  assert.equal(defaultAmount(0, 3000, 3000), 1000);
});

test('stakeAction: rejected > mine > another game is yours > chosen > choose', () => {
  const ctx = { rejectedIds: [12], myVote: 11 };
  assert.deepEqual(stakeAction(12, ctx), { kind: 'rejected', labelKey: 'voting.action.rejected', disabled: true });
  assert.deepEqual(stakeAction(11, ctx), { kind: 'mine', labelKey: 'voting.action.mine', disabled: true });
  assert.deepEqual(stakeAction(10, ctx), { kind: 'other', labelKey: 'voting.action.other', disabled: true });
  assert.deepEqual(stakeAction(10, { myVote: null, chosen: 10 }), { kind: 'chosen', labelKey: 'voting.action.chosen', disabled: true });
  assert.deepEqual(stakeAction(10, { rejectedIds: [], myVote: null, chosen: 9 }), { kind: 'choose', labelKey: 'voting.action.choose', disabled: false });
  assert.equal(stakeAction(5, {}).kind, 'choose');
});

test('quickAmounts: sizes below the balance, then everything', () => {
  const amounts = (credits, current, min = 3000) => quickAmounts(credits, current, min).map(q => (q.all ? 'all:' : '') + q.amount);
  assert.deepEqual(amounts(12000, 0), ['3000', '5000', '10000', 'all:12000']);
  assert.deepEqual(amounts(6000, 0), ['3000', '5000', 'all:6000']);
  assert.deepEqual(amounts(3000, 0), ['all:3000']);
  assert.deepEqual(amounts(2000, 0), [], 'not enough for a first stake');
  assert.deepEqual(amounts(2000, 3000), ['1000', 'all:2000']);
  assert.deepEqual(amounts(0, 3000), []);
});

test('the admin\'s minimum: first stakes from it, raises still free', () => {
  assert.equal(amountProblem(1000, { credits: 5000, current: 0, min: 1000 }), null);
  assert.equal(amountProblem(4000, { credits: 5000, current: 0, min: 5000 }), 'stake_too_small');
  // a stake placed under a lower minimum can be raised by any amount
  assert.equal(amountProblem(1, { credits: 5000, current: 3000, min: 5000 }), null);
  assert.equal(defaultAmount(10000, 0, 1500), 1500);
  const amounts = (credits, current, min) => quickAmounts(credits, current, min).map(q => (q.all ? 'all:' : '') + q.amount);
  assert.deepEqual(amounts(12000, 0, 1000), ['1000', '3000', '5000', '10000', 'all:12000']);
  assert.deepEqual(amounts(12000, 0, 4000), ['4000', '5000', '10000', 'all:12000']);
  assert.deepEqual(amounts(3500, 0, 4000), []);
});
