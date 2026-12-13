# Language Switch (RU / EN) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Translate the whole UI (plus site title, subtitle and About text) into Russian and English with an instant RU / EN toggle.

**Architecture:** ngx-translate with the messageformat compiler (ICU plurals). Both dictionaries are bundled JSON
served by a custom loader. A `LanguageService` resolves the language in an app initializer, exposes it as a signal
and offers a signal-aware `t()` for strings built in TypeScript. Pure core functions stop returning Russian text:
they return translation keys or take the translated pieces as arguments.

**Tech Stack:** Angular 22 (zoneless, standalone, signals), `@ngx-translate/core` 18, `ngx-translate-messageformat-compiler` 7.3, `@messageformat/core` 3, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-13-language-switch-design.md`

## Global Constraints

- Languages: exactly `ru` and `en`. Fallback language: `en`.
- Starting language: `localStorage['lang']` if it is `ru`/`en`; else `ru` if any of `navigator.languages` matches `/^ru\b/i`; else `en`.
- Switching never reloads the page; the choice is saved to `localStorage['lang']`.
- Browser tab title is the static `LevellaGG` in `src/index.html`; no code sets `document.title`.
- Providers go in `src/app/app.config.ts`; no `providedIn: 'root'`.
- Async in RxJS Observables, state in signals, no Promises.
- Code comments and commit messages in English; UI copy lives only in `src/i18n/*.json`.
- Tests: no UI/component tests. Only Node tests of pure modules and the dictionary files.
- Dictionary strings use ICU syntax (single braces: `{count}`, `{count, plural, ...}`), not `{{ }}`.
  Russian plurals use the categories `one`, `few`, `many`, `other`; English uses `one`, `other`.
- Per-game data (titles, tags, notes, link labels) is not translated.

## Review Focus

1. Switching language while a modal is open, on the wheel tab, or with a choose-tab error showing: every visible string, including error text and vote counts, changes without a reload. Checked by hand in Task 4, step "Manual check".
2. A first visit with `navigator.languages = ['uk-UA', 'ru-RU']` gets Russian; `['be-BY']` gets English; a saved `lang` beats the browser. Checked by hand in Task 1 with the DevTools sensor override and `localStorage`.
3. ICU syntax errors (a stray `{`, an apostrophe before a brace) silently fall back to the raw message. Pinned by the `i18n` test compiling every message in both locales (Task 1).
4. A key present in one dictionary only shows the raw key on the page in the other language. Pinned by the key parity test (Task 1), which every later task re-runs.
5. Russian plural forms at 1 / 2 / 5 / 11 / 21 (голос / голоса / голосов / голосов / голос). Pinned by the plural assertions in the `i18n` test (Tasks 2–4 add their keys to it).

---

## File Structure

- Create `src/i18n/ru.json`, `src/i18n/en.json`: the dictionaries, nested by area (`nav`, `site`, `hero`, `footer`, `status`, `months`, `links`, `archive`, `stats`, `choose`, `errors`, `auth`, `lang`, `common`).
- Create `src/app/core/lang.ts`: `Lang`, `LANGS`, `LOCALES`, `resolveLang()` (pure).
- Create `src/app/services/language.service.ts`: `LanguageService`, `BundledTranslateLoader`.
- Create `src/app/shell/lang-switch.component.ts`: the RU / EN toggle.
- Create `tests/i18n.test.mjs`: dictionary parity, ICU compile, plural spot checks.
- Modify `src/app/app.config.ts`, `src/index.html`, `public/data.json`, `src/app/core/types.ts`, `src/app/core/text.ts`, `src/app/core/errors.ts`, `src/app/core/rounds-core.ts`, `src/app/choose/choose-text.ts`, every component listed in the tasks below, `tests/rounds-core.test.mjs`.

---

### Task 1: Translation infrastructure and the toggle

**Files:**
- Create: `src/i18n/ru.json`, `src/i18n/en.json`, `src/app/core/lang.ts`, `src/app/services/language.service.ts`, `src/app/shell/lang-switch.component.ts`, `tests/i18n.test.mjs`
- Modify: `package.json`, `src/app/app.config.ts`, `src/index.html`, `src/app/shell/app.component.html`, `src/app/shell/app.component.ts`, `src/styles.scss`

**Interfaces:**
- Produces:
  - `src/app/core/lang.ts`: `type Lang = 'ru' | 'en'`; `LANGS: readonly Lang[] = ['ru', 'en']`; `LOCALES: Record<Lang, string> = { ru: 'ru-RU', en: 'en-US' }`; `resolveLang(saved: string | null, languages: readonly string[]): Lang`.
  - `LanguageService` (provided in `app.config.ts`):
    - `readonly lang: Signal<Lang>`: set only after `translate.use()` has emitted, so `instant()` already returns the new language when dependents recompute.
    - `init(): Observable<unknown>`: resolves the language, calls `use()`, sets `<html lang>`.
    - `setLang(l: Lang): void`: saves to `localStorage['lang']`, `use()`s it, updates `lang` and `<html lang>`.
    - `t(key: string, params?: Record<string, unknown>): string`: reads `this.lang()` then returns `translate.instant(key, params)`; calling it inside `computed()` makes the computed language-reactive.
    - `locale(): string`: `LOCALES[this.lang()]`.
  - Templates translate with the standalone `TranslatePipe` from `@ngx-translate/core`.

- [ ] **Step 1: Install dependencies**

Run: `npm install @ngx-translate/core@^18.1.0 ngx-translate-messageformat-compiler@^7.3.0 @messageformat/core@^3.2.0`
Expected: added to `dependencies`, no peer-dependency errors.

- [ ] **Step 2: Write the failing dictionary test `tests/i18n.test.mjs`**

Reads both JSON files with `fs` (`new URL('../src/i18n/ru.json', import.meta.url)`), flattens nested keys to dotted paths, and compiles every string with `new MessageFormat(locale)` from `@messageformat/core`.

```js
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
// Plural spot checks: a helper fmt(dict, locale, key, params) compiles and runs one message.
// Later tasks append their assertions here.
```

`resolveLang` is imported from `../src/app/core/lang.ts` (Node type stripping, as in the other tests).

- [ ] **Step 3: Run it to see it fail**

Run: `npm test`
Expected: FAIL, `src/i18n/ru.json` and `src/app/core/lang.ts` not found.

- [ ] **Step 4: Implement**

- `src/app/core/lang.ts` as in Interfaces.
- `src/i18n/ru.json` / `en.json`, starting keys: `lang.label` ("Язык" / "Language"), `lang.ru` ("RU"), `lang.en` ("EN").
- `src/app/services/language.service.ts`:
  - `BundledTranslateLoader implements TranslateLoader`: `getTranslation(lang)` returns `of(DICTS[lang as Lang] ?? DICTS.en)`, where `DICTS` imports both JSON files statically. If TypeScript rejects the JSON import, add `"resolveJsonModule": true` to `tsconfig.json`.
  - `LanguageService` as in Interfaces; `init()` reads `localStorage.getItem('lang')` and `navigator.languages ?? [navigator.language]`.
- `app.config.ts`:
  - `provideTranslateService({ loader: provideTranslateLoader(BundledTranslateLoader), compiler: provideTranslateCompiler(TranslateMessageFormatCompiler), fallbackLang: 'en' })`.
  - `LanguageService` in the providers list.
  - `provideAppInitializer(() => inject(LanguageService).init())`.
  - Check the exact option names against the installed `@ngx-translate/core` typings.
- `index.html`: `<title>LevellaGG</title>`; keep `lang="ru"`.
- `LangSwitchComponent` (`app-lang-switch`): two buttons, `RU` and `EN`, in a `role="group"` with `[attr.aria-label]="'lang.label' | translate"`. The active button gets `.active` and `aria-pressed="true"`; a click calls `setLang()`. Place it in `app.component.html` right before `<app-auth-box>`. Style it in `styles.scss` like the existing `.tab` buttons, compact.
- `app.component.ts`: delete the `document.title = ...` line.

- [ ] **Step 5: Run tests and build**

Run: `npm test` then `npm run build`
Expected: all tests PASS; build succeeds without new warnings.

- [ ] **Step 6: Manual check**

`npm start`, open http://localhost:8000:
- The toggle shows and switches `<html lang>`.
- Clear `localStorage.lang`, set DevTools > Sensors > Locale to `en-US`, reload: EN is active. With `ru-RU`: RU is active.
- After clicking EN and reloading, EN stays even with a `ru-RU` locale.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/i18n src/app/core/lang.ts src/app/services/language.service.ts src/app/shell src/app/app.config.ts src/index.html src/styles.scss tests/i18n.test.mjs
git commit -m "Add ngx-translate with bundled dictionaries and a RU/EN toggle"
```

---

### Task 2: Shell, site texts, About, footer

**Files:**
- Modify: `src/i18n/ru.json`, `src/i18n/en.json`, `src/app/shell/app.component.html`, `src/app/shell/app.component.ts`, `src/app/about/about.component.ts`, `src/app/core/types.ts`, `public/data.json`, `tests/i18n.test.mjs`

**Interfaces:**
- Consumes: `LanguageService.t()`, `LanguageService.locale()`, `TranslatePipe`.
- Produces: `Settings` without `siteTitle`, `subtitle` and `about` (it keeps `theme` and `updatedAt`).

**Keys** (the Russian value is the current string in the named place; the English value is a natural translation):
- `nav.archive`, `nav.vote`, `nav.stats`, `nav.about`: tab labels (`app.component.ts`). `nav.search`: the search placeholder.
- `site.title`, `site.subtitle`, `site.about`: Russian copied verbatim from `public/data.json` `settings` (keep `\n\n` paragraphs in `about`).
- `hero.games` ("игр всего"), `hero.rec` ("с записями"), `hero.years`: the word only, `{count, plural, one {год} few {года} many {лет} other {года}}` / `{count, plural, one {year} other {years}}`.
- `footer.updated`: `Обновлено {date}` / `Updated {date}`.

- [ ] **Step 1: Add the keys and the failing plural assertions to `tests/i18n.test.mjs`**

```js
assert.equal(fmt(ru, 'ru', 'hero.years', { count: 1 }), 'год');
assert.equal(fmt(ru, 'ru', 'hero.years', { count: 3 }), 'года');
assert.equal(fmt(ru, 'ru', 'hero.years', { count: 5 }), 'лет');
assert.equal(fmt(ru, 'ru', 'hero.years', { count: 21 }), 'год');
assert.equal(fmt(en, 'en', 'hero.years', { count: 1 }), 'year');
assert.equal(fmt(en, 'en', 'hero.years', { count: 2 }), 'years');
```

- [ ] **Step 2: Run** `npm test`. **Expected:** FAIL until the keys exist, then PASS once both JSON files have them.

- [ ] **Step 3: Wire the shell**

- Tabs become `{ id, key }`, rendered with `{{ t.key | translate }}`.
- Hero title and subtitle use `'site.title' | translate` and `'site.subtitle' | translate`; the `title` and `subtitle` computeds are removed.
- `heroStats` drops `yearsWord`; the template uses `'hero.years' | translate: { count: heroStats().years }`.
- `updatedText` becomes `lang.t('footer.updated', { date })`, with the date from `toLocaleDateString(lang.locale(), { day: 'numeric', month: 'long', year: 'numeric' })`.
- `AboutComponent` renders `'site.about' | translate` once `loaded()` is true; the fallback text is deleted.
- Remove `siteTitle`, `subtitle` and `about` from `Settings` and from `public/data.json`.

- [ ] **Step 4: Run** `npm test && npm run build`. **Expected:** PASS, build OK.

- [ ] **Step 5: Commit** — `git commit -m "Translate the shell, site texts and About"` (add only the files listed above).

---

### Task 3: Archive and stats tabs

**Files:**
- Modify: `src/i18n/*.json`, `src/app/core/text.ts`, `src/app/core/archive-core.ts`, `src/app/archive/*.component.ts`, `src/app/stats/stats.component.{ts,html}`, `tests/i18n.test.mjs`, `tests/common.test.mjs`

**Interfaces:**
- Produces, in `core/text.ts`:
  - `STATUSES: readonly GameStatus[] = ['completed', 'in_progress', 'dropped', 'planned']` replaces `STATUS`; labels come from key `status.<id>`.
  - `periodText(g: Game, months: readonly string[], now: string): string`: same output shape as today, with month `n` taken from `months[n - 1]`.
  - `linkSource(url: string): { cls: string; key: string }`, with keys `links.vkVideo`, `links.vk`, `links.youtube`, `links.twitch` and `links.generic`. Callers show `l.label` when it is set, otherwise the translated key.
  - `MONTHS_SHORT` and `plural()` are deleted once unused (check `npm test` and the build).
- `archive-core.ts` uses `STATUSES` for the status order.
- Components get month names as `computed(() => Array.from({ length: 12 }, (_, i) => lang.t('months.' + (i + 1))))`, and `now` as `lang.t('period.now')`.

**Keys:**
- `status.completed`, `status.in_progress`, `status.dropped`, `status.planned`.
- `months.1` … `months.12`: the current abbreviations `янв`…`дек` / `Jan`…`Dec`. Kept in the dictionaries rather than `Intl`, because Russian `Intl` gives mixed forms like `нояб.` and `июнь`.
- `period.now`: "сейчас" / "now".
- `links.*` (above): `VK Видео` / `VK Video`, `VK`, `YouTube`, `Twitch`, `Ссылка` / `Link`. Plus `links.watch`: "Смотреть" / "Watch".
- `archive.emptyTitle`, `archive.emptyHint`, `archive.found` (`Найдено: {shown} из {total}`), `archive.all` (year bar "Все").
- `archive.yearCount`: `{total, plural, ...}` producing "1 игра", "3 игры" and "5 игр", or with `shown` set, "2 из 5 игр". Use a `select` on `{filtered}` (`yes` / `other`) inside the message.
- `archive.tags` ("Теги:"), `archive.hasRec`, `archive.noRec` (chips), `archive.viewCards`, `archive.viewList`, `archive.noRecShort` ("нет записи"), `archive.rating` ("Оценка").
- `archive.modal.recordings` ("Записи прохождения"), `archive.modal.noRec` ("Записи этого прохождения нет."), `common.close` ("Закрыть").
- `archive.table.num` ("№"), `.when`, `.game`, `.tags`, `.status`, `.recs`.
- `stats.total`, `stats.overYears` (`за {count} {count, plural, ...}` / `over {count} {count, plural, one {year} other {years}}`), `stats.done`, `stats.donePct` (`{pct}% от всех`), `stats.recs`, `stats.recPct`, `stats.bestYear`, `stats.bestCount` (`{count} {count, plural, one {игра} few {игры} many {игр} other {игры}}`), `stats.byYear`, `stats.byTag`, `stats.noTags`, `stats.byStatus`, `stats.summary`, `stats.col.year`, `stats.col.games`, `stats.col.withRec`.

- [ ] **Step 1: Write the failing tests**
  - In `tests/i18n.test.mjs`, add `stats.bestCount` at counts 1 / 2 / 5 / 11 / 21: "1 игра", "2 игры", "5 игр", "11 игр", "21 игра". For English, 1 → "1 game" and 2 → "2 games".
  - Also add `archive.yearCount` with `{ total: 5, shown: 2, filtered: 'yes' }` → "2 из 5 игр".
  - In `tests/common.test.mjs`:

```js
test('periodText uses the given months and now word', () => {
  const m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  assert.equal(periodText({ year: 2026, month: 11, endYear: 2026, endMonth: 12, status: 'completed' }, m, 'now'), 'Nov – Dec 2026');
  assert.equal(periodText({ year: 2026, month: 11, endYear: 2027, endMonth: 1, status: 'completed' }, m, 'now'), 'Nov 2026 – Jan 2027');
  assert.equal(periodText({ year: 2026, month: 11, status: 'in_progress' }, m, 'now'), 'Nov 2026 – now');
});
test('linkSource returns a key', () => {
  assert.deepEqual(linkSource('https://vkvideo.ru/x'), { cls: 'vkv', key: 'links.vkVideo' });
  assert.deepEqual(linkSource('https://example.com'), { cls: '', key: 'links.generic' });
});
```

- [ ] **Step 2: Run** `npm test`. **Expected:** FAIL (old signatures, missing keys).
- [ ] **Step 3: Implement** the `text.ts` changes and add the keys. Switch every component listed in the Russian-string inventory under `src/app/archive` and `src/app/stats` to the pipe, or to `lang.t()` in computeds.
- [ ] **Step 4: Run** `npm test && npm run build`, then `grep -rnP "[\x{0400}-\x{04FF}]" src/app/archive src/app/stats src/app/core/text.ts`. **Expected:** tests and build pass; the grep finds only comments and the `ё→е` normalizers.
- [ ] **Step 5: Commit** — `git commit -m "Translate the archive and stats tabs"`.

---

### Task 4: Choose tab, errors, auth

**Files:**
- Modify: `src/i18n/*.json`, `src/app/core/errors.ts`, `src/app/core/rounds-core.ts`, `src/app/choose/choose-text.ts`, `src/app/choose/*.{ts,html}`, `src/app/auth-box/auth-box.component.ts`, `src/app/services/auth.service.ts`, `tests/rounds-core.test.mjs`, `tests/i18n.test.mjs`

**Interfaces:**
- Produces:
  - `errorKey(err: unknown): string` replaces `errorText`, returning `errors.notAdmin`, `errors.roundNotOpen`, `errors.roundAlreadyOpen`, `errors.roundNotClosed`, `errors.roundDone`, `errors.roundNotFound`, `errors.unauthorized`, `errors.noVotesForGame` or `errors.generic`. The matching rules are unchanged. `GENERIC_ERROR` becomes `GENERIC_ERROR_KEY = 'errors.generic'`.
  - `searchAction(...)` returns `{ kind, labelKey, disabled }`, with `labelKey` one of `choose.action.rejected`, `.mine`, `.support` or `.pick`.
  - `CHOOSE_CHIP` maps status to key: `choose.chip.open`, `.closed` or `.done`.
  - `chooseVotes()` is deleted. Templates use `'choose.votes' | translate: { count }`, and computeds use `lang.t('choose.votes', { count })`.
- Error signals (`store.error`, `store.loadError`, `store.searchError`, the winner modal's `error`) now hold keys. Templates render them with `| translate`. An empty key renders nothing, so keep the existing `[hidden]` guards.
- `alert()`/`confirm()` calls use `lang.t(...)`: `errors.*`, `choose.confirmReject` ("Отклонить игру?"), and `auth.signInFailed` (`Не удалось войти через Twitch: {desc}`).
- The auth fallback name: `AuthService` stores `''` when Twitch gives no name, and `AuthBoxComponent` shows `name || ('auth.viewer' | translate)` ("Зритель" / "Viewer").

**Keys:**
- All remaining strings from the inventory in `src/app/choose/*`, `auth-box` and `auth.service`, grouped under `choose.*` and `auth.*`:
  - `auth.signIn`, `auth.signOut`, `auth.admin`, `auth.viewer`, `auth.signInFailed`.
  - `choose.title`, `.unavailableTitle`, `.unavailableHint`, `.closedTitle`, `.closedHint`, `.signInCta`, `.noGames`, `.reload`, `.loading`.
  - `choose.search.placeholder`, `.searching`, `.nothing`, `.inArchive`.
  - `choose.mine.label`, `.edit`, `.withdraw`.
  - `choose.tally.empty`, `.title`, `.out`, `.winner`, `.yours`, `.support`, `.reject`.
  - `choose.admin.label`, `.close`, `.reopen`, `.open`, `.normal`, `.elim`, `.spin`.
  - `choose.winner.title`, `.save`, `.again`.
  - `choose.votes`: `{count, plural, one {# голос} few {# голоса} many {# голосов} other {# голоса}}` / `{count, plural, one {# vote} other {# votes}}`.

- [ ] **Step 1: Update the failing tests**
  - `tests/rounds-core.test.mjs`: `errorText` assertions become `errorKey` with the keys above, e.g. `errorKey({ code: '42501', message: 'x' }) === 'errors.roundNotOpen'` and `errorKey(null) === 'errors.generic'`. `searchAction` assertions use `labelKey`.
  - `tests/i18n.test.mjs`: `choose.votes` at 1 / 2 / 5 / 11 / 21 gives "1 голос", "2 голоса", "5 голосов", "11 голосов", "21 голос"; in English, 1 → "1 vote" and 2 → "2 votes".
- [ ] **Step 2: Run** `npm test`. **Expected:** FAIL.
- [ ] **Step 3: Implement** the Interfaces above and add the keys.
- [ ] **Step 4: Run** `npm test && npm run build`, then `grep -rnP "[\x{0400}-\x{04FF}]" src/app`. **Expected:** pass; the grep finds only comments and the `ё→е` normalizers.
- [ ] **Step 5: Manual check** (Review Focus 1)
  - On `npm start` (dev Supabase), open the wheel tab, cause an error (for example, pick while signed out), open a game modal on the archive tab and open the winner modal if a round allows it.
  - Toggle RU ↔ EN each time: every visible string, including the error line and vote counts, changes without a reload.
  - Sweep every tab in EN for leftover Russian or raw keys.
- [ ] **Step 6: Commit** — `git commit -m "Translate the choose tab, errors and auth"`.
