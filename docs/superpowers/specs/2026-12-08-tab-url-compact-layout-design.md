# Tab in the URL, smaller header, one-screen wheel tab

## Why

- Reloading the page or sharing a link always lands on «Игры»: the chosen tab lives only in memory.
- On the wheel tab the page scrolls: the header is ~460px tall and the round's games sit below the wheel,
  so there is little free space and you cannot see the wheel and the games at once.

## Goals

1. The current tab is in the URL as `?tab=archive|vote|stats|about`.
2. The header keeps its current design but is about half as tall, on every tab.
3. On the wheel tab (round closed or done) the wheel and the round's games fit on one screen with no page scroll.

## Non-goals / anti-goals

- No redesign of the header: globe, corner frames, grid floor, centred logo and stat tiles all stay.
- No change to the open-round state (search + cards): it may scroll as today.
- No change on phones beyond what falls out of the smaller header: the wheel tab stacks and scrolls as today.

## Approaches considered

- **Tab in the URL**
  - Hash (`#vote`): rejected because the Supabase implicit OAuth flow returns tokens in the hash.
  - Path (`/vote`): rejected because GitHub Pages needs a 404.html fallback.
  - Query (`?tab=vote`): chosen.
- **Header**
  - A one-row compact bar: rejected, the user wants the current design kept.
  - The same header scaled down: chosen, the mockup was approved.
- **Wheel tab**
  - Smaller header only: the list still starts below the screen.
  - The wheel alone at the top: you scroll to see who dropped out.
  - The wheel and the list side by side, the list column scrolling on its own: chosen, the user wants
    everything on one screen.

## Design

### 1. Tab in the URL

- URL names: `archive` (Игры), `vote` (Выбор игры), `stats`, `about`. The internal `Tab` ids are renamed to match.
- On load the tab is read from `?tab=`. If it is missing or unknown, the tab is `archive`.
- Switching tabs writes `?tab=<id>` with `history.pushState` (`archive` included, so every tab has its
  own explicit URL). Back/forward (`popstate`) switches the tab. Other query params and the hash are preserved.
- Twitch login: `redirectTo` includes `?tab=…`, so the tab survives the round-trip. The sessionStorage
  `lg-return-tab` workaround is removed.
  - Check: Supabase's redirect allow-list must accept the URL with the query. Verify on the dev project
    and, if needed, note the allow-list entry for prod.
- No Angular router: a small URL sync in `ViewStateService` is enough.

### 2. Smaller header

Values from the approved mockup (desktop):

- hero: `min-height: 0`, `padding-top: 18px`, `padding-bottom: 64px`
- logo: `font-size: clamp(28px, 4vw, 46px)`, `margin-top: 18px`
- subtitle: `margin-top: 8px`, `font-size: 13px`
- hero-top: `gap: 12px`
- stat tiles: number and label on one line, `padding: 3px 12px`, number `18px`
- globe: `180px`, `top: 10px`; globe-line: `12px`; corners: `72px`, `top: 18px`; floor: `height: 80px`

The ≤760px rules are adjusted so they don't make the header bigger than this again.

### 3. Wheel tab on one screen

Applies only while the wheel is shown (`st` is `closed` or `done` and the round has games), on wide screens.

- Title row and the admin bar (if admin) on top, full width.
- Below them, two columns filling the rest of the viewport height (viewport minus header, nav, title rows):
  - Left: the wheel block (current game name, canvas, controls). The canvas size follows the available height:
    the smaller of the column width and the free height.
  - Right: «Игры раунда» in a compact one-column list, then «Прошлые победители». The column scrolls inside
    itself (`overflow-y: auto`).
- The page itself does not scroll on a typical laptop (≈1440×900) or larger.
- Narrow screens (≤760px, or wherever two columns no longer fit) fall back to today's stacked layout.

## Left to the builder

- Exact breakpoint for the two-column fallback.
- How compact the tally cards become in the side column (cover size, which meta stays). Keep the slice-number
  badge, the vote count, the badges and the admin ✕ / «Поддержать» actions.
- Whether the footer stays visible on the wheel tab or moves under the fold (the page itself must not scroll
  beyond what fits; hiding/overlapping the footer there is acceptable).
- Redraw of the canvas when its size changes (window resize).

## Changes after the first build (decided with the user)

- «Прошлые победители» is removed from the vote tab (winners will move to the archive tab later;
  `RoundsService.history()` stays for that). The side column holds only «Игры раунда».
- The mode switch and Крутить moved from under the wheel into the admin bar, right-aligned.
- Rounds have no name in the UI: no title input, the heading is always «Выбор игры». The DB column
  `rounds.title` and `open_round(p_title)` are unchanged (new rounds get null).
- 48px of space under the one-screen layout.
