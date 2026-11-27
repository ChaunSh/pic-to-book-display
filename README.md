# PicToBookDisplay

Turn local image collections into interactive digital picture books on Windows.

PicToBookDisplay is a **local-first** desktop app: no account, no server, no network. You import
images in batches, arrange them into book pages, and read the result as a double-page book with
real 3D page turns. Image stickers live *inside* their page, so they turn with it, and projects
export to a portable `.ptbook` archive — either self-contained or manifest-only.

Built with **Tauri 2 + Svelte 5 + TypeScript** using a hand-written **Material 3 Expressive** design
system. Reading direction is fixed to left-to-right.

![Library](scripts/ui-shots/16-library-with-book.png)

![Editor](scripts/ui-shots/10-editor-sticker.png)

The editor at 150 % display scaling (production bundle, WebView2/Chromium rendering):

![Editor at 150% scaling](scripts/ui-shots/99-hidpi-editor.png)

---

## Feature overview

| Area | What it does |
|---|---|
| **Library** | Create, open, rename, duplicate, delete books; cover thumbnails, page counts, last-edited times, search. Self-heals missing thumbnails. |
| **Portable** | Optional single-folder mode: books, cache, temp files and the WebView2 profile all live in `<exe folder>\data` — nothing in `%LOCALAPPDATA%`. |
| **Import** | Sequential or odd/even import from files, folders or Explorer drag-and-drop. Natural filename or last-modified sorting (asc/desc), explicit blank-page placeholders in a live preview. |
| **Covers** | Independent front/back covers **and inside covers (封2 / 封3)**: image or solid colour, own stickers, own fit mode. Books saved before inside covers existed get blank ones automatically — no rewrite until you edit the book. |
| **Pages** | Drag to reorder, insert blank pages (colour picker), delete, replace image, per-page fitting. Numbers are always derived from order. |
| **Viewer** | Fixed LTR double-page spreads, 3D page turns driven by pointer, keyboard, buttons or wheel-free programmatic navigation. Front/back covers open and close with a thicker sheet. |
| **Zoom** | Page-level zoom (25 % steps / ×1.35), 100 % actual pixels, fit-to-window, drag panning with clamped bounds. |
| **Stickers** | Multiple per page, drag to move, corner handle to resize (aspect preserved), four layer operations, Delete/Backspace. Rendered inside the page container so they animate with the turn. |
| **Paper** | A3, A4, A5, A6, B4, B5, Letter, Legal plus the Chinese **16K** (185 × 260 mm) and **Large 16K** (210 × 285 mm) presets × portrait/landscape. Aspect ratio drives the viewer only — originals are never touched. |
| **Languages** | English and Simplified Chinese (简体中文), switchable from the library, editor and reader. The choice is remembered; a fresh install follows the Windows display language. |
| **Portability** | `.ptbook` export (embedded images or manifest-only) and import, with multi-folder filename relinking for missing/ambiguous resources. |
| **Persistence** | Debounced auto-save with atomic replace, index rebuild on startup, thumbnail cache, save-on-close. |

## Requirements

- Windows 10/11 (64-bit), Microsoft Edge WebView2 runtime.
- Node.js 20+ and npm.
- Rust 1.90+ (`cargo`, `rustup`). MSVC or the `x86_64-pc-windows-gnu` toolchain both work; the crate
  is an `rlib` so the MinGW linker does not hit the PE export-ordinal limit.

## Quick start

```powershell
npm install
npm run tauri:dev        # run the desktop app with hot reload
```

Build a release binary and installer:

```powershell
npm run tauri:build      # -> src-tauri/target/release/pictobookdisplay.exe
                         # -> src-tauri/target/release/bundle/nsis/*.exe
```

Build the portable bundle (every book, thumbnail and setting inside `data\` next to the exe):

```powershell
node scripts/make-portable.mjs   # -> dist-portable/PicToBookDisplay-portable/
Compress-Archive -Path "dist-portable/PicToBookDisplay-portable" `
                 -DestinationPath "dist-portable/PicToBookDisplay-portable.zip" -Force
```

Verification commands:

```powershell
npm run check            # svelte-check (0 errors / 0 warnings)
npm run test             # 131 Vitest unit tests (pagination, turn engine, import, manifest, relink, stickers, i18n, paper, image headers, inside covers, rendition ladder)
npm run test:core        # 22 Rust tests for the .ptbook archive, file core and portable resolution
npm run build            # production frontend bundle
npm run ui:check         # headless Edge + fake Tauri backend: drives the real UI, writes screenshots
npm run perf:real        # frame pacing on a real (large-scan) project from the app data dir
node scripts/make-portable.mjs   # assemble the portable folder
```

`npm run ui:check` exercises the actual production bundle end to end — language switch (English ⇄ 简体中文),
16K paper switching, import wizard → editor → drag turn → stickers → zoom → cover transitions → reader →
embedded export → manifest-only export → import → relink → import. It fails on any console error.

## Architecture

```text
src/
├── app/                 App shell + routes (Library / Editor / Reader)
├── components/
│   ├── book-viewer/     BookViewer (3D turn engine) + PageSurface renderer
│   ├── page-editor/     Page rail (drag reorder) + contextual property panel
│   ├── library/         Library cards
│   ├── import-wizard/   3-step import flow with preview
│   ├── export-dialog/   Export mode picker
│   ├── relink-dialog/   Multi-folder resource relinking
│   └── ui/              Material 3 Expressive component kit
├── features/
│   ├── page-turning/    pagination model + turn engine (pure, unit tested)
│   ├── image-import/    sorting + import plan builder (pure)
│   ├── stickers/        geometry + z-order operations (pure)
│   ├── project-io/      manifest build/parse, hydrate, import, export, validation
│   └── book-management/ book factory
├── services/            Tauri IPC, storage, thumbnails, image cache, linker, file dialogs
├── stores/              Svelte 5 rune stores (library, book, viewer, editor, ui)
├── i18n/                locale store, English + Simplified Chinese dictionaries, formatters
├── styles/              Material 3 tokens, colour roles, global styles
└── types/               Book / Page / Sticker / project / viewer types

src-tauri/
├── core/                ptbook-core: pure Rust paths, atomic files, .ptbook archive (unit tested)
└── src/                 Tauri commands + window setup
```

Business logic is deliberately independent of the UI: pagination, the turn engine, sorting, import
planning, sticker layering and manifest serialization are plain modules that run in Vitest; archive
validation and atomic writes live in a Rust crate with no Tauri dependency.

### Page-turn model

Every spread is derived from the ordered page array (`features/page-turning/model.ts`):

- front cover = `[— | 封面]`
- spread 0 = `[封2 | page 1]`
- spread *k* = `[page 2k | page 2k+1]`
- **封3** (inside back cover) is the right surface of the final spread when the page count is even.
  With an odd count the last leaf's back is 封3, so it gets its own spread as a lone left surface —
  exactly what a real book does when you flip the last leaf. A book without interior pages opens
  onto `[封2 | 封3]`.
- back cover = `[封底 | —]`

封2 and 封3 are ordinary surfaces: image or solid colour, their own fit mode, their own stickers,
and they are edited from the page rail or the properties panel like any other page.

A turn is described by one immutable plan:

| | sheet front | sheet back | under left | under right |
|---|---|---|---|---|
| forward | current right page | target left page | current left page | target right page |
| backward | target right page | current left page | target left page | current right page |

The sheet is anchored at the spine (`transform-origin: left center`) and rotates `0 → -180°`
(forward) or `-180° → 0°` (backward), so the same geometry handles covers, interior spreads and the
empty book. Progress is driven either by pointer travel or by a rAF animation with the same easing.

### Data locations

```text
%LOCALAPPDATA%/PicToBookDisplay/
├── library/
│   ├── index.json                 book summaries + cover thumbnail keys
│   └── books/<bookId>/project.json
├── cache/thumbnails/              canvas-generated page/cover thumbnails (content-hashed)
└── temp/
```

Writes use a temp file + atomic rename. Original image files are **never** modified, moved or
deleted by the app.

### IPC contract

| Command | Purpose |
|---|---|
| `app_info` | data/cache/thumbnail/temp directories |
| `read_bytes` | raw file bytes (ArrayBuffer) for originals — any path, read-only |
| `write_bytes`, `write_text_atomic`, `delete_path` | restricted to the app data directory |
| `read_text` | project/index JSON with `.bak` fallback |
| `list_subdirs`, `list_images_recursive`, `file_infos`, `path_exists` | discovery |
| `export_ptbook`, `inspect_ptbook`, `extract_ptbook` | validated ZIP handling |

Native dialogs come from `tauri-plugin-dialog`; OS file drops are delivered by Tauri as absolute
paths (HTML5 drag-and-drop cannot expose those, so it is used only for the sticker/page UI).

## Portable mode

The same binary runs in two modes:

| | Data root | How it is selected |
|---|---|---|
| Standard | `%LOCALAPPDATA%\PicToBookDisplay` | default |
| **Portable** | `<exe folder>\data` | a `portable.txt` **or** a `data` folder next to the executable |

`node scripts/make-portable.mjs` assembles `dist-portable/PicToBookDisplay-portable/` with

```
pictobookdisplay.exe
WebView2Loader.dll
portable.txt          marker
README.txt            how to move books / reset
data/                 library/  cache/  temp/  webview/
```

In portable mode the WebView2 profile (localStorage, GPU cache) is redirected too, so **nothing** is
written to `%LOCALAPPDATA%`. The window is therefore created from Rust instead of `tauri.conf.json`
(`WebviewWindowBuilder::data_directory`). If the folder turns out to be read-only (locked SD card), the
app falls back to the standard location instead of failing to save.

The library header shows the live data root — with a **便携版 / Portable** badge when portable — so it is
obvious where books are being written.

Moving an existing library in: close the app, copy `%LOCALAPPDATA%\PicToBookDisplay\library` into
`<portable folder>\data\library`, and start it again. The `cache` folder is disposable: cover thumbnails
and page renditions are regenerated on demand (the library store heals missing cover thumbnails in the
background). Page images are referenced by absolute path, so export an embedded `.ptbook` to carry a
book to a *different* machine.

## `.ptbook` format

A ZIP archive containing `manifest.json` and, when embedded, `assets/`. See
[docs/PTBOOK_FORMAT.md](docs/PTBOOK_FORMAT.md) for the schema and validation rules.

## Localization

All user-facing text lives in `src/i18n/en.ts` and `src/i18n/zh-CN.ts`. English is the typed source of
truth, so a missing Chinese key is a compile error; `tests/i18n.test.ts` additionally checks placeholder
parity, plural-form usage and that no message was left in English.

`t("key", { count })` interpolates `{placeholders}` and picks `singular|plural` forms when a `count` is
supplied (Chinese supplies a single form). Dates and lists use `Intl` with the active locale, and the
chosen language is stored in `localStorage` (`ptb-locale`); a fresh install follows
`navigator.language`.

![Chinese library](scripts/ui-shots/01b-library-zh.png)

## Large scans and page-turn performance

Page scans of 5000 × 7000 px (20–45 MB each) are common, and one decoded frame is
≈160 MB of RGBA. The viewer therefore never decodes originals just to show a page:

- **Display renditions** — pages and stickers are shown through cached WebP
  renditions (`cache/thumbnails/renditions/`). Each image has a size ladder
  (320 / 640 / 1024 / 2048 / 4096 px) and the smallest level that still covers
  its **rendered size in device pixels** is used, so a sticker that is dragged
  larger or a page zoomed in automatically sharpens; the original is decoded only
  beyond 4096 device px ("actual size").
- **Worker encoding** — `src/services/rendition-worker.ts` decodes, resizes and
  encodes off the main thread, so encoding never lands on an animation frame.
- **Idle-only generation** — rendition work waits while a sheet is turning, and
  only one is generated at a time.
- **Lazy rail thumbnails** — `PageThumb` generates only what is on screen.
- **Turn animation** — the rAF loop writes the sheet transform and the shading
  opacities straight onto the DOM (no framework render per frame); the sheet has
  a static shadow, and `mix-blend-mode` / `backdrop-filter` were removed from
  animating layers so the rotation stays on the compositor.
- **Stickers are always painted** — an image shows a shimmer placeholder until
  its rendition is decoded, so a sticker can never be hit-testable but blank.

Measured with `npm run perf:real` against the real 62-page book of 5400 × 7670
scans:

| Turn | Frames | Avg | p95 | Max | Long tasks |
|---|---|---|---|---|---|
| cold | 96 | 16.7 ms (60 fps) | 17.2 ms | 18.4 ms | none |
| warm | 96 | 16.7 ms (60 fps) | 17.1 ms | 17.6 ms | none |

## Testing

- `tests/*.test.ts` — 131 Vitest tests: the pagination table (0–6 pages, inside covers, first/final spreads),
  navigation symmetry, turn plans for every transition including both covers, drag progress and
  flick thresholds, natural/time sorting, odd/even merging, manifest redaction (no absolute paths),
  relinking statuses, sticker layering, the 16K presets, translation completeness and image-header
  parsing.
- `src-tauri/core` — 22 Rust tests: archive round-trip byte preservation, path traversal, duplicate
  entries, executable payloads, `.ptbook` extension enforcement, atomic replace, image walking and
  portable data-root resolution.
- `scripts/ui-check.mjs` — full UI regression run with screenshots in `scripts/ui-shots/`.
- `scripts/perf-real.mjs` — opens a real project from the app data directory (or a path argument),
  jumps to the heaviest spread and reports frame pacing plus long tasks during a page turn.

## Known limitations (v1.0)

- Windows only (WebView2). No macOS/Linux, no cloud sync, no PDF or printing.
- `.ptbook` manifest-only imports match by **filename only** (case-insensitive); identical names in
  different folders are reported as ambiguous instead of guessed.
- Thumbnail cache files are content-hashed but not garbage-collected; deleting
  `%LOCALAPPDATA%\PicToBookDisplay\cache` is always safe and just regenerates them.
- Read-only folders cannot receive exports; the save dialog will report the error.
