# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**Vea** is an Electron + React + TypeScript desktop app for routing church presentation
content (hymns, Bible verses, messages, countdowns, media, backgrounds) from a
control panel to a projector/external display. UI text is primarily Spanish
(default language `es`).

## Commands

- `npm run dev` — runs the Vite renderer dev server (port 5173) and Electron main process concurrently. This is the standard way to run the app during development.
- `npm run dev:renderer` — Vite dev server only.
- `npm run dev:main` — compile `src/main` and launch Electron only.
- `npm run build` — compile main process (`tsc -p tsconfig.main.json`) and build the renderer (`vite build`) into `dist/`.
- `npm start` — run `electron .` against the built `dist/` output.
- `npm run clean` — remove `dist/`.

There is no lint or test command configured.

## Architecture

### Two-process Electron structure

- `src/main/main.ts` — Electron main process. Creates and manages three `BrowserWindow`s:
  - **Control window** — primary display, loads route `/` (the `App` UI).
  - **Presentation window** — external display (or a floating 16:9 window if none), loads route `/presentation`, borderless/fullscreen/always-on-top when an external display exists.
  - **Offscreen preview window** — hidden, used only to render a payload and capture a screenshot for `LivePreviewPanel`.
  - Also registers two privileged custom protocols, `hymnal-audio://` and `hymnal-letra://`, for serving hymn audio (`assets/hymnal-audio/`) and OCR'd slide images (`Letra/`) from disk.
  - Hosts IPC handlers: `presentation:update`, `preview:capture`, `displays:list`/`presentation:setDisplay`, `dialog:openFile`, `db:load`/`db:save` (JSON files under Electron `userData/vea-data/`), and `hymnal:audioPath`.
- `src/main/preload.ts` — the **only** bridge between Node and the renderer, exposing `window.veaAPI` via `contextBridge`. All renderer↔main communication goes through this API (see `src/shared/types.ts` for the `VeaAPI` interface).
- `src/renderer/` — the React/Vite app, built and routed with `HashRouter` (`main.tsx`):
  - `/*` → `App.tsx` (control panel UI)
  - `/presentation` → `PresentationScreen.tsx` (rendered in both the presentation window and the offscreen preview window)

### Presentation data flow

1. Panels (e.g. `HymnalPanel`, `BiblePanel`, `MessagesPanel`) or `ViewsContext` build a `PresentationPayload` — a discriminated union (`type: 'hymn' | 'bible' | 'media' | 'message' | 'countdown' | 'background' | 'settings' | 'clear'`) defined in `src/shared/types.ts`.
2. `src/renderer/utils/presentationBus.ts` (`sendToScreen`) or `ViewsContext`'s `sendPresentation` injects `_clockSettings` into the payload, sends it via `window.veaAPI.sendToPresentation`, and notifies an in-process listener bus (`onPresentationEvent`) used by `ControlBar`/`LivePreviewPanel`.
3. Main process forwards `presentation:update` IPC messages verbatim to the presentation window (and, for previews, to the offscreen preview window which screenshots itself via `preview:capture`).
4. `PresentationScreen.tsx` receives the payload and renders it with `PresentationRenderer`, using fixed `PRESENTATION_WIDTH`/`PRESENTATION_HEIGHT` (1280×720, see `utils/presentationLayout.ts`) scaled via CSS transform — this same fixed-canvas approach is shared by the live preview so preview and output match pixel-for-pixel.

### Views / Service rundowns (`ViewsContext`)

- A **View** (`src/renderer/data/views.ts`) is a service rundown: an ordered list of `ViewItem`s (`hymn | bible | media | message | countdown | background`), each with a `ref` string the resolver interprets.
- `ViewsContext` (`src/renderer/context/ViewsContext.tsx`) owns view/group CRUD, soft-delete/archive/restore, scheduling metadata, and **live presentation state** (`isLive`, `isPaused`, `currentItemIndex`, `subIndex`, `completedItemIds`).
- `goLive`/`goNext`/`goPrevious`/`goToItem` advance through items and sub-slides (e.g. hymn stanzas), calling `resolvePresentationPayload` (`utils/presentationResolver.ts`) to turn a `ViewItem` into a `PresentationPayload`, then `sendPresentation`.
- Hymns with `timing` data auto-advance: `ViewsContext` plays audio from `hymnal-audio://{cantado|instrumental}/NNN.mp3` and uses the hymn's millisecond `timing` array to auto-advance slides in sync with playback, auto-moving to the next view item when audio ends.
- All views/groups/settings/downloads/backgrounds/message-presets persist via `window.veaAPI.dbLoad`/`dbSave` (`src/shared/constants.ts` `DB_KEYS`) to JSON files in Electron's `userData/vea-data/`. Views auto-purge soft-deleted items older than 3 months on load.

### Hymnal data

- `src/renderer/data/hymnal-data.json` is **generated** (not hand-edited) — 613 hymns with stanzas, chorus, timing, and OCR-derived `slideTexts`/`slideBlocks` that preserve the exact line breaks of the original Letra slide images.
- Generation pipeline lives in `scripts/`: `parse-hymnal.js` parses `himnario-adventista-main/*.txt` (+ timing HTML) into base hymn data; `extract-visual-lines.js` / `build-slide-texts.js` / `resplit-lines.js` use Tesseract OCR over `Letra/NNN/*.jpg` to derive `slideTexts`, `slideLineCounts`, and `slideBlocks`. These are one-off data-build scripts, not part of the app runtime.
- `src/renderer/data/hymnal.ts` exports `hymnal` (typed from the JSON) and `buildSlideSequence(hymn)`, which assembles the ordered title/stanza/chorus slide sequence — preferring `slideBlocks`/`slideTexts` when present, else falling back to proportional text splitting (`distributeSlots`/`splitTextBlock`).

### Bible data

- `public/bibles/{kjv,rvr}/{bookIndex}.json` + `meta.json` are fetched/generated via `scripts/fetch-bibles.mjs` from an external source and loaded lazily/cached at runtime by `src/renderer/data/bible-loader.ts` (`loadMeta`, `loadBook`, `getChapter`).
- `src/renderer/data/bible.ts` holds static book lists (EN/ES), version metadata, and chapter counts used for UI before async data loads.
- `utils/bibleUtils.ts` handles verse-range parsing (`1-3`, `1,3,5`, etc.) and superscript verse numbering for multi-verse display.

### Settings & i18n

- `SettingsContext` (`src/renderer/context/SettingsContext.tsx`) holds `AppSettings` (language, default Bible versions, clock, media/import directories, hymnal audio mode, presentation display selection), an audit log (`logAction`), downloads, message presets, and background assets — all persisted via `db:load`/`db:save`.
- `src/renderer/utils/i18n.ts` is a flat key→`{en, es}` translation dictionary with `setLanguage`/`t()`; the app language is driven by `settings.appLanguage` (default `es`).

### Path aliases

- `@/*` → `src/renderer/*`, `@shared/*` → `src/shared/*` (configured in both `tsconfig.json` and `vite.config.ts`).
- `src/main` is compiled separately via `tsconfig.main.json` (CommonJS, output to `dist/main`) since it's a Node/Electron context, while the renderer uses ESM/bundler resolution.
