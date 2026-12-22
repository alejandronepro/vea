# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project overview

**Vea** is an Electron + React + TypeScript desktop app for running the projection
screen at a Spanish-speaking Seventh-day Adventist church: hymns from the
Himnario Adventista, Bible passages, announcements, countdowns and media, routed
from a control window to a projector.

The operator is a volunteer, not an AV technician, working in a dim room once a
week. Two things drive every design decision: they must be able to tell what is
on the screen at a glance, and the fastest path to any piece of content should be
the same path — type what you want.

UI text is Spanish first (`language: 'es'`).

## Commands

- `npm run dev` — Vite dev server (5173) plus Electron, with `VEA_DEV=1` so the
  main process loads the renderer from Vite.
- `npm run build` — compiles the main process and builds the renderer into `dist/`.
- `npm start` — runs the built app from `dist/`. It does **not** use the dev server.
- `npm run typecheck` — both TypeScript projects.
- `npm run clean` — removes `dist/`.
- `npm run check` — builds, then runs `.devtools/release-check.mjs`: a sample
  service in the real app (hymn with its recording, countdown, End, Bible,
  search) that exits non-zero on any failure. Run it before every release.
- `npm run dist:mac` / `npm run dist:win` — packaged builds into `release/`.

There is no lint or unit-test command. Verification is done by driving the real
app: see **Checking your work** below.

## Architecture

### Processes

- **`src/main/`** — Electron main, split by concern:
  - `main.ts` — lifecycle only (single-instance lock, startup, crash logging).
  - `windows.ts` — the two windows (control and output), display tracking, and
    the last `OutputState`, which is replayed whenever the output window loads.
    The dev server is used only when `VEA_DEV=1`.
  - `store.ts` — the JSON store. Writes are atomic (temp file + fsync + rename)
    with a `.bak` rollover; a corrupt file falls back to the backup, then to
    defaults, then to importing 1.x data.
  - `protocols.ts` — `vea-file://` and `vea-hymn://`, streamed from disk with
    real HTTP range support. Requests are checked against a directory allowlist
    **and** a media-type allowlist.
  - `ipc.ts` — every handler treats its arguments as untrusted input.
  - `remote.ts` — the phone remote: an opt-in web page on the local network
    (Settings › Control remoto). Button presses go to the control window as
    commands; the control window sends back what the phone shows.
  - `inbox.ts` — files church members send from home: the page at
    `vea.valdezapps.com/enviar` (`deploy/web/site/enviar`) puts them in the
    church's mailbox (`deploy/web/inbox/inbox.py`), and Vea fetches them into
    the program planned for that day.
  - `paths.ts` — resource and data locations. 2.x writes to `userData/store`;
    `userData/vea-data` belongs to 1.x and is only ever read.
- **`src/main/preload.ts`** — the only bridge. Everything the renderer can do is
  in `VeaAPI` (`src/shared/ipc.ts`).
- **`src/shared/`** — types, the IPC contract, and the persisted schema with its
  migrations. No imports from `electron` or React.
- **`src/renderer/`** — one bundle, two surfaces. `#/output` mounts the projector
  view; anything else mounts the control surface.

### The one idea worth knowing

**Everything is a cue, and every cue becomes slides in one place.**

1.x had two presentation engines — one in the hymnal panel for ad-hoc picks and
one in the rundown context for live services. They drifted apart and fought over
the same `<audio>` element. In 2.x:

- A `Cue` (`src/shared/types.ts`) describes something projectable. A service is a
  list of cues; picking a hymn from the library is a deck of one.
- `src/renderer/domain/deck.ts` is the only code that turns a cue into slides.
- `src/renderer/state/playbackStore.ts` is the only engine: cursor, backing
  track, and timed auto-advance.
- `src/renderer/state/outputStore.ts` holds one `OutputState` object that fully
  describes the projector. It is pushed to main, which replays it on reload.

Because one object describes the screen, the control window's Preview and
Program monitors mount the *same* `OutputCanvas` component, scaled down. Preview
is not a picture of the slide; it is the slide.

Panels never touch the output store. They build a cue and call `sendCue` /
`addCueToService` in `src/renderer/state/actions.ts`, which applies the one rule
that decides what "send" means (straight to air, or staged first).

### Data

- `src/renderer/domain/hymnal-data.json` is **generated**, not hand-edited: 613
  hymns with `slideTexts` and `timing`. Nearly every slide is a single line, and
  `timing` has one mark per slide, so slides follow the recording line by line.
  The build scripts live in `scripts/` and are not part of the runtime.
- `public/bibles/{kjv,rvr}/` is fetched by `scripts/fetch-bibles.mjs` (`rvr` is
  the 1909 text, shown as RV1909); `public/bibles/rvr1960/` by
  `scripts/fetch-rvr1960.py`. All are loaded per book on demand.
- Bible references are stored as `"<bookIndex>:<chapter>:<verses>"`, so a
  reference survives a language change.

### Persistence

`src/shared/schema.ts` owns the stored shapes, the defaults and the migrations.
Every file is `{ version, data }`. When a stored shape changes, bump
`SCHEMA_VERSION` and add a step to `MIGRATIONS` — steps must be total.

1.x data is imported once, on first read of each key.

## Conventions

- Colour means state, never decoration: red is on air, amber is staged, teal is
  the operator's selection. Greys are chrome. Tokens are in
  `src/renderer/styles/tokens.css`; the Tailwind palette is *replaced*, not
  extended, so stray defaults like `indigo-500` cannot appear.
- The window is a dark floor (`.app-floor`) with three floating panes (`.pane`)
  on it; inside a pane, parts are split by hairlines (`rule-*`) and things to
  read or press are cards (`.card`). The floor's light turns warm red while the
  room is seeing something. The panel's typeface is Figtree; the projector
  keeps the theme's own (IBM Plex Sans by default).
- One row height (32px). Radius encodes elevation: 8px controls, 12px cards,
  16px panes and dialogs, 10px for a monitor's glass.
- Motion says where something came from and is defined once in `base.css`:
  `.view-in` (a page), `.stagger` (its cards), `.pop` + `.scrim` (dialogs),
  `.toast-in`, `.row-in`, `.press` (every button), and `Thumb` in `ui/` (the
  pill that slides to the chosen option). Only the live lamps loop. All of it
  stands down under `prefers-reduced-motion`.
- Copy is sentence case, active voice, and uses the same word for the same action
  throughout. Empty states say what to do next; errors say what to fix.
- `t()` reads module state. `useLanguage()` is called once at the App root, which
  is what makes a language change repaint the tree.

## Path aliases

`@/*` → `src/renderer/*`, `@shared/*` → `src/shared/*`, configured in both
`tsconfig.json` and `vite.config.ts`. `src/main` and `src/shared` compile
separately via `tsconfig.main.json` (CommonJS, into `dist/`).

## Checking your work

Type-checking is not enough: several real bugs in this codebase only appeared in
a production build (a conditional hook, a font size cleared by an effect). Drive
the built app instead.

`.devtools/` holds Playwright scripts that launch the real Electron app, identify
the control and output windows by their route, screenshot both, and report
console errors:

```bash
npm run build && node .devtools/tour.mjs /tmp/shots
```

Look at the screenshots. The output window is the product.
