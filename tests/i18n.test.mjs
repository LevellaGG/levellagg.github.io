import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MessageFormat from '@messageformat/core';
import { resolveLang } from '../src/app/core/lang.ts';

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
