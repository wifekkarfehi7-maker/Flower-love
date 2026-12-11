# Skanini (code name: menuqr)

QR-code menus for cafés and restaurants in Tunisia. A venue builds its menu in
the dashboard; guests scan a table's QR code and read it on their phone, in
Arabic (RTL), French or English, and can order and leave a rating.

The product is called **Skanini** everywhere a person can see it (`SITE_NAME`
in `src/lib/config.ts`). "menuqr" survives only in internal identifiers — this
folder, the Supabase `project_id`, and localStorage keys such as
`menuqr-locale`, `menuqr-session`, `menuqr-book-sound`. Do not rename those:
it would reset every guest's language and visitor id and sign staff out.

## Stack

- Next.js 14 (App Router) + TypeScript (strict, `noUncheckedIndexedAccess`) + Tailwind.
- Supabase: Postgres, Auth, Storage, Realtime. **Row Level Security is the
  security boundary.** The app holds no service-role key; every query runs as
  `anon` or `authenticated` and the database decides.
- Hand-written DB types in `src/types/database.ts` — keep them in step with
  `supabase/migrations`.
- i18n: `src/lib/i18n/dictionaries/{ar,fr,en}.ts`. **Arabic is the source**: its
  shape is the `Dictionary` type, so a key missing in fr/en fails `tsc`.
- Prices are formatted by `formatPrice` as `12.500 DT` (dot, three decimals).

## Layout

```
src/app/menu/[slug]/        public menu (classic list or book; same URL)
src/app/dashboard/          venue dashboard (menu, orders, reviews, settings…)
src/app/admin/              platform admin (super_admin only)
src/components/public-menu/ classic menu, basket, receipt, rating sheet
src/components/book-menu/   the book-style menu (see below)
src/lib/menu/               menu data loading, themes, book page builder
supabase/migrations/        schema, RLS, grants — numbered, append-only
supabase/seed.sql           plans + demo venues (runs after migrations)
supabase/setup.sql          generated: migrations + seed in one file
supabase/tests/             authorization suite (plain Postgres)
e2e/flow.mjs                end-to-end suite (real browser, real stack)
scripts/                    one-off generators (demo illustrations)
```

## Commands

```bash
npm run dev            # http://localhost:3000
npm run typecheck
npm run lint
npm run build
```

Local Supabase (Docker): `supabase start` from this folder; put its URL and
anon key in `.env.local` (see `.env.example`).

Authorization suite — every assertion raises on failure:

```bash
PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres ./supabase/tests/run.sh
MENUQR_TEST_SETUP=1 …same…   # against setup.sql instead of the migrations
```

End-to-end (needs the local stack and a running app):

```bash
E2E_CHROME=/path/to/chromium npm run e2e          # against :3000
E2E_BASE=http://localhost:3001 … npm run e2e      # against another server
```

Don't edit `src/` while the e2e suite runs against `next dev`: a hot reload
wipes the guest's page in the middle of a check. Run it against a production
build in a copy of the folder (`next build && next start -p 3001`) instead.

## Database rules (these have each caused a real bug)

- **New tables** inherit Supabase's default privileges: full DML for `anon`.
  `0007_grants` revoked them for the tables that existed then; a table created
  later must `revoke all … from anon, authenticated` itself, then grant only
  what a policy backs. The suite sweeps every table for `anon` writes.
- **New functions** are granted EXECUTE to `anon` *directly*, so
  `revoke … from public` is not enough: write `revoke … from public, anon`.
  `0012_function_grants` lists the only functions a guest may call; the suite
  fails if any other function is callable by `anon`.
- A SECURITY DEFINER function that skips its owner check when
  `auth.uid() is null` is open to the whole internet through the API (that is
  exactly what an anonymous caller looks like). Allow the "no user" case only
  when `current_setting('role', true)` is not `anon`/`authenticated`, i.e. at
  the SQL editor — see `seed_demo_restaurant`.
- After changing a migration or `seed.sql`, run `./supabase/build-setup.sh` to
  regenerate `setup.sql`, then both suite modes.
- `create or replace function` cannot change OUT parameters; drop it first.
- psql does not interpolate `:'vars'` inside `do $$ … $$`; pass values with
  `set_config` / `current_setting`.

## Deployment

- Vercel project `menuqr` (Root Directory `menuqr`) builds production from the
  repository's default branch, `claude/wedding-invitations-platform-qzye1k`,
  which also holds an unrelated wedding app at the repository root. Work
  happens on `claude/qr-menu-saas-platform-kzmf1q` and is merged into the
  default branch to ship (a merge commit; never rewrite that branch).
- Hosted Supabase project: `skanini` (ref `jqiaisfnpgwnlhqbrahm`). Migrations
  are applied there with the Supabase tools, never by pasting secrets.
- The free Supabase plan pauses a project after about a week without traffic;
  the public menu then 404s and sign-in fails until it is restored.

## The book menu

A venue can switch its public menu from the classic list to a page-turning
book: **Dashboard → Settings → Menu → Menu style → Luxury book**, with optional
colours. Same `/menu/[slug]` URL, so printed QR codes keep working, with their
table.

Data (migration `0013_book_menu`):
- `restaurant_settings.menu_style` (`classic` | `book`, default classic).
- `restaurant_settings.book_theme` — optional `{cover, gold, accent, paper,
  ink}` overrides. The database accepts only those keys with `#rrggbb` values
  (they end up in a style attribute); `parseBookTheme` re-checks on render.
  `serializeBookTheme` stores only what differs from the defaults.
- `products.badges` (`signature`, `new`, `spicy`, `vegetarian` — fixed list)
  and `products.ingredients_{ar,fr,en}` (≤ 300 chars). Edited in the product
  dialog.

Code (`src/components/book-menu/`):
- `lazy-book-menu.tsx` — the book is its own chunk; classic venues never load
  it, its CSS or its fonts. (A `dynamic()` written in the server page did not
  split the bundle; it must stay in a client module.)
- `book-menu-entry.tsx` — `?view=list` shows the classic list (search, screen
  readers), keeping the table token.
- `book-menu.tsx` — measures the stage, picks one page (phone) or a spread
  (≥ 660 px), builds pages with `lib/menu/book-pages.ts` (sold-out dishes left
  out), loads photos only for the pages on screen and the next turns, tracks
  dish views, wires the basket / receipt / rating sheets (the classic menu's
  own components, dressed via `bookDialogStyle`), the bar and the keys
  (arrows, Home, End).
- `flip-engine.tsx` — wraps **page-flip 2.0.7 (pinned)**. Its patches rely on
  that exact version's method names:
  - `quietWhenIdle`: page-flip redraws every page every frame forever; the
    patch lets it rest between turns (idle: 0 style recalcs vs 60/s).
  - `onlyTapsAreGuarded`: page-flip's `disableFlipByClick` also blocked its
    own `flipPrev()`, so back, Arabic forward and backwards jumps did nothing.
    The guard is lifted for programmatic turns; the swipe window is 400 ms.
  - page-flip **moves the page elements**. React must never insert, remove or
    reorder pages after mount — the parent remounts the engine by `key` when
    the page list changes shape (language, spread, page count).
  - React routes events along its own tree, not the DOM's: the tap handlers
    sit on the element that is a React ancestor of both host and pages.
  - Arabic: pages are passed in reverse and the book opens from its last
    page, so it turns like an Arabic book (page-flip only turns LTR).
- `fade-engine.tsx` — `prefers-reduced-motion`: same controls, a fade.
- `book.module.css` — page interiors use container units (`cqw`/`cqh`) so a
  page keeps its proportions on any device; a size container query shortens
  the photo on wider pages. Textures are inline SVG noise; animations touch
  only opacity/transform and sit behind `prefers-reduced-motion`. Buttons'
  children get `pointer-events: none` because page-flip only lets a touch
  through when its target *is* the `<button>`/`<a>`.
- `use-flip-sound.ts` — synthesised page sound, off by default.

Performance, measured on the production build at a phone viewport (393×851,
DPR 2.75) over eight page turns: 60 fps with the CPU slowed 4× (0.2 % of
frames over 20 ms, no long tasks), 58 fps at 6×. CPU throttling does not
model a phone's GPU, so confirm on a real mid-range Android after changes to
the engine or the page styles.

Demo venues: `select public.seed_book_demos('<owner uuid>');` creates
`demo-cafe-yasmine` and `demo-dar-zahra` (book on, basket on, ordering off).
Illustrations in `public/demo/` come from
`python3 scripts/make-demo-illustrations.py public/demo`.

## Testing on a phone

The quickest is the live site: switch a venue to the book and open its menu
or scan one of its table QR codes. To test a local build on a phone on the
same Wi-Fi:

```bash
npm run dev -- -H 0.0.0.0          # serve on the local network
# on the phone: http://<computer's LAN IP>:3000/menu/<slug>
```

`.env.local` must then point `NEXT_PUBLIC_SUPABASE_URL` somewhere the phone
can reach (the hosted project, or the local stack at the computer's LAN IP
rather than 127.0.0.1), and `NEXT_PUBLIC_SITE_URL` at the LAN address so the
QR codes printed from that build open on the phone.

## Writing code here

- Comments say *why*, at the length the reason needs; match the surrounding
  density.
- Every user-facing string goes in all three dictionaries.
- Verify UI changes in a real browser (Playwright + the preinstalled
  Chromium), on a phone viewport and in Arabic, before calling them done.
