# Coding rules

Angular 22 frontend in `src/app`, Supabase backend (SQL, RLS, edge functions) in the root `supabase/`.

## Folders: by domain, not by type

Group files by what they do and what they belong to, never into `components/`, `services/`, `models/` folders.

```
src/app/
  app.ts, app.html, app.config.ts   root component and providers
  layout/     view state (tab, modal, filters), theme
  auth/       sign-in state and the auth box
  about/      the About tab
  archive/    the games archive tab
    game/       the Game model and its card, table row, modal, text helpers
    filters/    filter logic and the filter/year bars
    stats/      the stats tab and its numbers
  voting/     the voting tab (rounds, picks, wheel)
    round/      the Round model, round rules, Supabase API, admin panel
    ballot/     search, my pick, tally
    wheel/      wheel component, canvas drawing, wheel math, winner modal
  supabase/   Supabase client, prod/dev project pick, error mapping (not the backend itself)
  shared/     supporting code that is not a feature of its own, flat (no subfolders): language service,
              language list and switch (dictionaries stay in src/i18n/*.json), cover, cover art, safe URLs
```

A new file goes into the domain it serves. Code used by several domains, or serving the whole app rather than one
feature, goes into `shared/` (or the domain that owns the data). Avoid generic file names like `utils.ts`,
`helpers.ts`, `common.ts`.

## Naming (Angular style guide, v20+)

- No type suffixes: `game-card.ts` with `export class GameCard`, not `game-card.component.ts` / `GameCardComponent`.
  The same applies to services, pipes and directives.
- Name a class by what it is or does, so names don't collide across a domain: `ArchiveTab` (component) vs.
  `ArchiveStore` (state), `RoundsApi` (data access), `VotingStore`.
- File names are kebab-case and match the class: `rounds-api.ts` → `RoundsApi`. The template and styles share the
  base name: `voting-tab.ts` + `voting-tab.html`.
- Pure logic that has no Angular imports gets a descriptive name (`round-rules.ts`, `wheel-math.ts`,
  `archive-filter.ts`) so `node --test` can import it directly.

## Components

- Templates go into a separate `.html` file next to the component (`templateUrl`). Inline `template` only for really
  small ones (a few lines, e.g. `about-tab.ts`, `cover.ts`).
- Selectors are plain elements: `app-archive`, never attribute selectors like `section[app-archive]` or
  `div[app-wheel]`. Put semantic wrappers (`<section>`, `<table>`) at the usage site or inside the template.
- A host that should take no box of its own gets `host: { style: 'display: contents' }`; a host that is a styled
  block gets its class (`host: { class: 'voting-admin' }`), and that class sets `display`, since custom elements are
  inline by default.

## Services and DI

- Decorate services with `@Service({ autoProvided: false })`, not `@Injectable`.
- Never auto-provide (`providedIn: 'root'` or a bare `@Service()`). Provide every service explicitly: app-wide
  singletons in `app.config.ts` `providers`, scoped ones in a component's `providers`.
- Use `inject()`, not constructor parameters.

## Defaults

- Prefer the framework's defaults and don't spell them out. In Angular 22 components are `OnPush` by default, so no
  `changeDetection` in `@Component` (use `ChangeDetectionStrategy.Eager` only where a component really needs it).
- A non-default setting is written only on purpose, e.g. `@Service({ autoProvided: false })` above.

## Classes

- Every class member has an explicit access modifier: `public`, `protected` or `private`. This includes `public`
  and constructors (`public constructor()`).
- Template-only members of a component are `protected`; inputs and outputs are `public`.

## State and async

- Signals for state, RxJS Observables for async work. Avoid Promises; wrap Promise APIs (supabase-js) in
  Observables (`query$`, `defer`).

## Text

- Code comments and PR descriptions are in English. UI copy lives in `src/i18n/*.json` (Russian and English).

## Tests

- No UI or component tests. Tests cover database rules (RLS, RPCs) and pure logic modules only (`tests/*.test.mjs`).
