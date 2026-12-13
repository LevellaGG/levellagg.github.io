# Language switch (Russian / English)

## Why

The site is Russian-only. Visitors who don't read Russian should get an English site, and anyone can
switch the language on the fly, without a page reload.

## Goals

1. Two languages: Russian and English. All UI text, plus the site title (the header logo), subtitle and
   "About" text, is translated. The browser tab title is a fixed brand name, `LevellaGG`, in both languages.
2. First visit: Russian if any of `navigator.languages` starts with `ru`, English otherwise
   (including `uk`, `be`, `kk`: Russian is only for Russian-language browsers).
3. A RU / EN toggle switches the language instantly, without a reload. The choice is saved in
   `localStorage` and wins over the browser setting on later visits.
4. Plurals, dates and month names follow the current language.

## Non-goals / anti-goals

- No translation of per-game data (titles, tags, notes, link labels): it stays as entered.
- No per-language URLs (`/en/`, `?lang=`) and no separate builds per language.
- No UI/component tests (see the project's testing rule); a file-level check of the dictionaries is fine.

## Approaches considered

- **Own signal-based service with typed TS dictionaries**: no dependencies, build-time key checks, but
  non-standard. Rejected: the user wants an established mechanism.
- **Official `@angular/localize`**: translations are fixed at startup, one build per language, switching
  needs a reload and a deploy change. Rejected: no dynamic switching.
- **Transloco**: comparable to ngx-translate, less widespread. Not chosen.
- **ngx-translate (`@ngx-translate/core` 18) + `ngx-translate-messageformat-compiler` (ICU plurals)**: chosen.
  The de facto standard runtime library; ICU `{n, plural, ...}` syntax keeps plural rules in the dictionaries.

## Design

- Dependencies: `@ngx-translate/core`, `ngx-translate-messageformat-compiler`, `@messageformat/core`.
- Dictionaries: `src/i18n/ru.json` and `src/i18n/en.json`, imported into the bundle through a small custom
  `TranslateLoader` (no HTTP request, so no flash of untranslated keys on first load).
- Providers in `app.config.ts` via `provideTranslateService({ loader, compiler })`, no `providedIn: 'root'`.
- `LanguageService` (provided in `app.config.ts`):
  - picks the starting language (saved choice → browser → `en`) and calls `translate.use()` from a
    `provideAppInitializer` that returns the `use()` Observable, so the first render already uses the
    resolved language (no Russian-then-English flash);
  - exposes the current language as a signal (`'ru' | 'en'`);
  - keeps `<html lang>` in sync (the tab title is not touched);
  - `setLang()` saves to `localStorage` and switches.
- Templates use the standalone `TranslatePipe`; TS code that builds strings (statuses, error messages,
  chips, plural helpers, the "Updated …" footer, wheel canvas text) gets them from `TranslateService`
  or from computed signals that depend on the current language.
- Plurals: ICU syntax in the JSON, e.g. `"{count, plural, one {# голос} few {# голоса} other {# голосов}}"`.
  The hand-written Russian `plural()` helper goes away once nothing uses it.
- Dates and months: `Intl.DateTimeFormat` with the current language (`ru-RU` / `en-US`) instead of the
  hard-coded `MONTHS_SHORT` array and the fixed `'ru-RU'` in the footer.
- `data.json`: `settings.siteTitle`, `settings.subtitle` and `settings.about` are removed, and so are
  their fields in `Settings` and the "fill in About in the admin" fallback. `theme` and `updatedAt` stay.
- Toggle: a compact RU / EN control in the nav bar next to the auth box, styled like the existing tabs.
- `index.html`: `<title>LevellaGG</title>`, static and language-neutral, so nothing in the wrong language
  shows before bootstrap and link previews get the brand name. The code that sets `document.title` from
  `settings.siteTitle` is removed. `lang="ru"` stays as the pre-bootstrap default; the initializer sets it.
- Test: a Node test checks that `ru.json` and `en.json` have the same set of keys.

## Left to the builder

- Exact key names and file layout inside the JSON (grouped by area: `nav`, `archive`, `choose`, `stats`,
  `errors`, ...).
- English wording of every string, including the title/subtitle/About text (draft translations; the user
  reviews them in the PR).
- Exact toggle markup and styles, within the existing nav look.
