import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MessageFormat from '@messageformat/core';
import { resolveLang } from '../src/app/shared/lang.ts';

const load = name => JSON.parse(readFileSync(new URL(`../src/i18n/${name}.json`, import.meta.url), 'utf8'));
const ru = load('ru');
const en = load('en');

// Flattens nested dictionaries to [dotted.key, value] pairs
function entries(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? entries(v, prefix + k + '.') : [[prefix + k, v]]);
}
const keys = dict => entries(dict).map(([k]) => k).sort();
const lookup = (dict, key) => key.split('.').reduce((o, k) => o?.[k], dict);

// Compiles and runs one message, the way the messageformat compiler does at runtime
function fmt(dict, locale, key, params = {}) {
  const msg = lookup(dict, key);
  assert.equal(typeof msg, 'string', `missing key ${key}`);
  return new MessageFormat(locale).compile(msg)(params);
}

test('ru and en have the same keys', () => assert.deepEqual(keys(en), keys(ru)));

test('every message compiles in its locale', () => {
  for (const [k, v] of entries(ru)) assert.doesNotThrow(() => new MessageFormat('ru').compile(v), k);
  for (const [k, v] of entries(en)) assert.doesNotThrow(() => new MessageFormat('en').compile(v), k);
});

test('every value is a non-empty string', () => {
  for (const [k, v] of [...entries(ru), ...entries(en)]) assert.ok(typeof v === 'string' && v.trim(), k);
});

test('resolveLang', () => {
  assert.equal(resolveLang('en', ['ru-RU']), 'en');
  assert.equal(resolveLang('ru', ['en-US']), 'ru');
  assert.equal(resolveLang(null, ['uk-UA', 'ru-RU']), 'ru');
  assert.equal(resolveLang(null, ['be-BY']), 'en');
  assert.equal(resolveLang(null, ['ru']), 'ru');
  assert.equal(resolveLang('de', []), 'en');
});

test('plurals: hero years', () => {
  assert.equal(fmt(ru, 'ru', 'hero.years', { count: 1 }), 'год');
  assert.equal(fmt(ru, 'ru', 'hero.years', { count: 3 }), 'года');
  assert.equal(fmt(ru, 'ru', 'hero.years', { count: 5 }), 'лет');
  assert.equal(fmt(ru, 'ru', 'hero.years', { count: 21 }), 'год');
  assert.equal(fmt(en, 'en', 'hero.years', { count: 1 }), 'year');
  assert.equal(fmt(en, 'en', 'hero.years', { count: 2 }), 'years');
});

test('plurals: game counts', () => {
  const ruCounts = { 1: '1 игра', 2: '2 игры', 5: '5 игр', 11: '11 игр', 21: '21 игра' };
  for (const [n, want] of Object.entries(ruCounts)) assert.equal(fmt(ru, 'ru', 'stats.bestCount', { count: Number(n) }), want);
  assert.equal(fmt(en, 'en', 'stats.bestCount', { count: 1 }), '1 game');
  assert.equal(fmt(en, 'en', 'stats.bestCount', { count: 2 }), '2 games');
  assert.equal(fmt(ru, 'ru', 'archive.yearCount', { total: 5, shown: 2, filtered: 'yes' }), '2 из 5 игр');
  assert.equal(fmt(ru, 'ru', 'archive.yearCount', { total: 1, shown: 1, filtered: 'no' }), '1 игра');
  assert.equal(fmt(en, 'en', 'archive.yearCount', { total: 5, shown: 2, filtered: 'yes' }), '2 of 5 games');
});

test('plurals: deaths and reloads', () => {
  const ruDeaths = { 0: '0 смертей', 1: '1 смерть', 2: '2 смерти', 5: '5 смертей', 11: '11 смертей', 21: '21 смерть' };
  for (const [n, want] of Object.entries(ruDeaths)) assert.equal(fmt(ru, 'ru', 'archive.modal.deaths', { count: Number(n) }), want);
  const ruReloads = { 1: '1 релоуд', 3: '3 релоуда', 5: '5 релоудов', 22: '22 релоуда' };
  for (const [n, want] of Object.entries(ruReloads)) assert.equal(fmt(ru, 'ru', 'archive.modal.reloads', { count: Number(n) }), want);
  assert.equal(fmt(en, 'en', 'archive.modal.deaths', { count: 1 }), '1 death');
  assert.equal(fmt(en, 'en', 'archive.modal.deaths', { count: 0 }), '0 deaths');
  assert.equal(fmt(en, 'en', 'archive.modal.reloads', { count: 1 }), '1 reload');
  assert.equal(fmt(en, 'en', 'archive.modal.reloads', { count: 4 }), '4 reloads');
});

test('plurals: votes', () => {
  const ruVotes = { 1: '1 голос', 2: '2 голоса', 5: '5 голосов', 11: '11 голосов', 21: '21 голос' };
  for (const [n, want] of Object.entries(ruVotes)) assert.equal(fmt(ru, 'ru', 'voting.votes', { count: Number(n) }), want);
  assert.equal(fmt(en, 'en', 'voting.votes', { count: 1 }), '1 vote');
  assert.equal(fmt(en, 'en', 'voting.votes', { count: 2 }), '2 votes');
});
