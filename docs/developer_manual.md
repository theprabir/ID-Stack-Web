# ID Stack — Developer Manual

Everything a developer needs to run, understand, extend and maintain ID
Stack: toolchain, architecture, data flow, storage, rendering pipeline,
testing and release process.

> **Companion documents:** [User manual](user_manual.md) ·
> [Keyboard shortcuts](keyboard_shortcuts.md) ·
> [Troubleshooting guide](troubleshooting.md)

---

## Table of contents

1. [Technology stack](#1-technology-stack)
2. [Getting started](#2-getting-started)
3. [Repository layout](#3-repository-layout)
4. [Application architecture](#4-application-architecture)
5. [State management (Zustand stores)](#5-state-management-zustand-stores)
6. [Services (the core logic)](#6-services-the-core-logic)
7. [Data flow](#7-data-flow)
8. [Storage: IndexedDB schema](#8-storage-indexeddb-schema)
9. [PSD pipeline internals](#9-psd-pipeline-internals)
10. [CMYK export engine](#10-cmyk-export-engine)
11. [Imposition engine](#11-imposition-engine)
12. [Font system](#12-font-system)
13. [Testing](#13-testing)
14. [Performance & memory rules](#14-performance--memory-rules)
15. [Code conventions](#15-code-conventions)
16. [Releases & distribution](#16-releases--distribution)

---

## 1. Technology stack

| Concern | Library | Notes |
|---|---|---|
| Framework | **React 18 + TypeScript (strict)** | Functional components + hooks only |
| Build | **Vite 5** | ES2022 target, `@` → `src/` alias |
| UI | **Tailwind CSS 3 + shadcn/ui-style primitives** | `darkMode: 'class'`, design tokens in `tailwind.config.ts` |
| PSD parsing | **ag-psd 31** | Patched for CMYK (see [PSD pipeline](#9-psd-pipeline-internals)) |
| Excel parsing | **SheetJS (`xlsx`)** | First sheet, header row detection |
| PDF | **pdf-lib** | CMYK pages + GTS_PDFX OutputIntent |
| Colour | **@kittl/little-cms** (WASM) | sRGB → CMYK ICC transform; bundled Ghostscript `default_cmyk.icc` |
| JPEG | **jpeg-js** + custom APP14 patcher | True 4-component Adobe CMYK JPEG |
| ZIP | **jszip** | Batch packaging |
| Barcode/QR | **bwip-js** | Image-as-barcode placeholders (Code 128 / QR / EAN-13), LRU-cached symbol rendering sized to the layer box |
| State | **Zustand 5** | `persist` middleware where needed |
| Docs renderer | **react-markdown + remark-gfm** | Bundles `docs/*.md` via Vite `?raw` and renders them in the Documentation page |
| Storage | **Dexie 4** (IndexedDB) | Database `id-stack` |
| Desktop shell | **Tauri v2** (Rust + MSVC) | Native Windows window; every asset bundled locally for offline use |
| Dev-only PWA | **vite-plugin-pwa** (Workbox) | Used by the browser dev server only; the service worker is skipped inside Tauri |
| Tests | **Vitest + Testing Library + jsdom + fake-indexeddb** | `tests/**/*.test.{ts,tsx}` |

### Hard architectural rules (from AGENTS.md)

- **Zero backend.** No server, API, database, auth or accounts. Everything
  executes client-side inside the desktop app's webview.
- No native dependencies beyond the Tauri shell itself; everything else is
  JS/TS/WASM in the webview.
- ID Stack ships as a **Windows desktop application**. There is no hosted web
  version — releases are `.exe`/`.msi` artifacts attached to GitHub Releases.
- Heavy work must not block the main thread (yielding loops; a dedicated
  worker pool for JPEG encoding).
- No `any`; strict mode; ESLint + Prettier enforced.

---

## 2. Getting started

```bash
git clone https://github.com/theprabir/id-stack-web.git
cd id-stack-web
npm install
npm run tauri dev  # desktop window with hot reload (Vite on port 5210)
```

Desktop builds additionally need the **Rust** stable toolchain and the
**Visual Studio C++ Build Tools** (MSVC linker). `npm run dev` still serves the
UI in a browser at `http://localhost:5173/` for quick UI work; it is a
development aid, not a delivered target. (`tauri dev` passes `--port 5210` to
Vite, so the desktop dev server runs there.)

### Command reference

| Command | What it does |
|---|---|
| `npm run tauri dev` | Tauri desktop window + Vite dev server (hot reload, port 5210) |
| `npm run tauri build` | Windows `.exe` + `.msi`/`-setup.exe` installers in `src-tauri/target/release/` |
| `npm run dev` | Vite dev server with hot reload — http://localhost:5173/ (browser, development only) |
| `npm run build` | `tsc --noEmit` (full typecheck) **then** production build to `dist/` |
| `npm run preview` | Serves the production build |
| `npm test` | Vitest once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:coverage` | Coverage (v8 provider, HTML + text report) |
| `npm run typecheck` | `tsc --noEmit` only |
| `npm run lint` / `lint:fix` | ESLint (ts/tsx) |
| `npm run format` / `format:check` | Prettier over `src/**/*.{ts,tsx,css,json}` |

Node **≥ 18** required (`engines` in package.json).

### Vite config notes (`vite.config.ts`)

- `define.__APP_VERSION__` injects `package.json`'s version at build time —
  the single version source (consumed by `src/services/version.ts`).
- `resolve.alias`: `@` → `src`; **`ag-psd` →
  `node_modules/ag-psd/dist/psdReader.js`** so the CMYK patch and the app
  share one reader instance (see below).
- `optimizeDeps.include` pre-bundles that same deep CJS path.
- `worker.format: 'es'` — the export worker uses dynamic imports; IIFE would
  break the build.
- `build.rollupOptions.output.manualChunks`: react/react-dom/react-router in
  one chunk.
- Vitest block: jsdom environment, globals, `src/test/setup.ts`, coverage
  excludes UI primitives and `main.tsx`.

---

## 3. Repository layout

```
├── AGENTS.md / Architecture.md / Design.md / CHANGELOG.md
├── index.html                  # webview entry document
├── vite.config.ts              # build + test + dev-server PWA + aliases
├── src-tauri/                  # desktop shell: Rust crate, tauri.conf.json, capabilities, icons
├── scripts/tauri-cli.mjs       # MSVC-aware Tauri CLI wrapper (`npm run tauri`)
├── tailwind.config.ts / postcss.config.js
├── sample-data/                # demo source assets: front/back PSDs, employees.xlsx, photos, fonts
├── public/sample/              # the demo project served by "Open demo project"
├── screenshots/                # images used by the docs/README
├── scripts/                    # tauri-cli.mjs, generate-icons.mjs (app icons)
├── tests/                      # Vitest suites (mirror src structure)
│   ├── services/  stores/  utils/  components/
│   └── *.test.ts               # service, store, util and component suites
├── dist/                       # build output (gitignored)
└── src/
    ├── main.tsx                # bootstrap: desktop guards + fonts → React (SW only in browser dev)
    ├── App.tsx                 # router + layout (Header/Sidebar/Footer)
    ├── index.css               # Tailwind layers + theme tokens
    ├── assets/fonts/           # bundled Arimo faces (Arial-metric)
    ├── assets/profiles/        # default_cmyk.icc + lcms.wasm
    ├── components/
    │   ├── common/   # Header, Sidebar, Footer, ErrorBoundary, LoadingSpinner
    │   ├── ui/       # shadcn-style primitives (Button, Input, Select, …)
│   ├── data/     # ExcelImport, PhotoImport, ColumnMapping, DataPreview
    │   └── psd/      # PsdUploader, LayerPicker, PlaceholderControls, PsdCardPreview,
    │                 # BatchRunner, SheetPreview, ImpositionPanel, FontManager,
    │                 # SampleProjectLoader, StudioStepper
    ├── pages/        # IdStudioPage (/), DocumentationPage,
    │                 # SettingsPage, AboutPage
    ├── stores/       # Zustand: psdStore, dataStore, uiStore
    ├── services/     # business logic (see §6) — no React here
    ├── workers/      # exportWorker.ts (CMYK JPEG encoding)
    ├── hooks/        # useTheme, useFontFamilies, useRecentExports, useTaskbarProgress
    ├── constants/    # app.ts
    ├── types/        # psd.ts, data.ts (all data models)
    ├── utils/        # id.ts
    └── test/         # Vitest setup + shims
```

`components/data/index.ts` and friends are barrel exports; import via `@/components/data`.

---

## 4. Application architecture

### Routing (`src/App.tsx`)

```
/         IdStudioPage      ← production workflow (home)
/documentation DocumentationPage ← guides & references
/settings    SettingsPage
/about    AboutPage
*         → Navigate to /
```

The shell is `Header` (logo + theme toggle + global loading spinner) +
collapsible `Sidebar` + routed `<main>` (wrapped in one top-level
`ErrorBoundary`) + `Footer` (version chip from `services/version.ts`,
client-side badge, credit).

### Bootstrap sequence (`src/main.tsx`)

1. In a plain browser (dev server only) register the PWA service worker
   (`registerSW({ immediate: true })`). Inside Tauri it is skipped — the app
   already loads every asset from the bundled files — and the desktop shell
   guards plus the window-reveal call are installed instead.
2. `installGlobalErrorLogging()` — `window.onerror` and `unhandledrejection`
   are written to the rotating app log (release builds included), so a blank
   window leaves evidence instead of nothing.
3. `await bootstrapFonts()` — restore IndexedDB fonts + register bundled
   Arimo/Arial faces **before** React mounts, so the first canvas measurement
   and paint already have the right families.
4. Render `<ThemeProvider → ErrorBoundary → App>` inside
   `ReactDOM.createRoot` (StrictMode).

### Single pipeline (PSD-first)

ID Stack has **one** design pipeline: Photoshop files are the source of truth;
layers are parsed, the user marks placeholders, and generation re-composites
the design with row data. Rendering is plain Canvas 2D
(`psdCompositeService`), faithful to the PSD.

`dataStore` resolves placeholder keys from the PSD project's placeholder
layers.

---

## 5. State management (Zustand stores)

| Store | Owns | Notable behaviour |
|---|---|---|
| `usePsdStore` | `project {front, back, placeholders}`, parse state, batch state/control, imposition settings (`setPlaceholderFont` stores/clears the optional `fontFamily` override per placeholder) | `loadPsd(file, side)` parses and drops that side's old placeholders; imposition settings persist to IndexedDB (`psd-imposition-settings` key) with a raw-pixel sanity guard (>500 discarded); `saveProject` intentionally stores placeholders only — **PSD bytes are not persisted** |
| `useDataStore` | Excel data, photos, `mappings: Record<key, column>`, `photoMatchConfig/Result`, `validation` | `loadExcel` → parse → auto-map → validate; single `revalidate()` pipeline recomputes photo matching + validation; `autoMapColumns` matches keys to columns case-insensitively; photos are session-only (blob URLs) |
| `useUIStore` | theme, sidebarCollapsed, loading overlay | localStorage `id-stack-ui-preferences`; theme mirrored to IndexedDB by `ThemeProvider` |

Stores are plain `create()` (except the persisted ones) and never import
each other except `dataStore → psdStore` for placeholder resolution.

---

## 6. Services (the core logic)

All business logic lives in `src/services/` — framework-free, unit-testable
modules.

| Service | Responsibility |
|---|---|
| `psdService.ts` | ag-psd parsing: layer tree flattening, text extraction (engine data → design px), effects extraction, mask extraction, composite + per-layer raster blob URLs. Exports `parsePsdFile(file, side)` |
| `psdColorModePatch.ts` | Enables CMYK PSDs (ag-psd gates colour modes behind a whitelist); routes through `readPsdPatched` so exactly one reader instance exists |
| `psdCompositeService.ts` | `compositeDesign()` — the pixel-faithful renderer: draws layer rasters in z-order, substitutes text/photos on placeholder layers with full styling + effects + masks |
| `textStyleOracle.ts` + `inkScan.ts` | Parse-time calibration: measure the PSD's own raster of each text layer (size/weight/slant/colour/ink box/baseline) so substituted text lands exactly where the sample was |
| `excelService.ts` | `parseExcelFile` (SheetJS, header detection, column dedupe, blank-row skip), `getPreview`, `validateData` (duplicate IDs, missing required, missing photos, unmapped placeholders) |
| `photoService.ts` | Photo records with blob URLs, lenient matching (exact base name → fuzzy: spaces/underscores/case-insensitive), `processPhoto` centre-crop |
| `batchService.ts` | `runBatch()` orchestrator: per-row render → CMYK encode → ZIP; pause/resume/cancel via control ref; per-row error isolation; ETA; sheet mode streams through `SheetJobWriter` (one sheet of canvases alive at a time) |
| `sheetJobWriter.ts` | Streaming imposed-PDF writer: appends a page per finished sheet, encodes each card to CMYK JPEG and releases its canvas, buffers back faces as compressed bytes, rotates the document at a byte budget into numbered parts (card numbering), and returns no file when nothing was placed |
| `sampleProjectService.ts` | `loadDemoProject()` — one-click demo: fetch `public/sample/` assets, parse both PSDs, choose + rename placeholders, import/map the sheet, match photos, derive the card size |
| `batchNaming.ts` | `buildName(pattern, row)` — `{Row}` (3-digit padded), `{Column}`, `{{Column}}`, filename sanitisation |
| `cmykExportService.ts` | LittleCMS WASM init, sRGB→CMYK transform, 4-component JPEG encode (APP14 transform=0), direct CMYK PDF (ICCBased colour space + GTS_PDFX OutputIntent), double-sided PDF |
| `impositionService.ts` | `createImposedPdfBuilder()` (streaming pages, ICCBased CMYK XObjects, trim-aligned crop marks, bleed edge-strip fill, caller-supplied card numbers) + `buildSheetsPdf()` wrapper + `renderSheetPreview()` / `renderJobPreview()` (same geometry as the PDF; optional trim/safe-area guides and per-slot card numbers) + `cardPlacementPt()` (1:1 placement when the exact card size is known) |
| `impositionTypes.ts` | Pure geometry: `computeSheetLayout`, `arrangeSheets` (interleaved vs separate + duplex mirroring via `pairBacksForDuplex`), `deriveCardSizeFromDesign` (px ÷ DPI × 72 → unit), paper presets, `DEFAULT_IMPOSITION_SETTINGS` |
| `workerPool.ts` + `workers/exportWorker.ts` | JPEG compression off the main thread (main-thread fallback when workers unavailable) |
| `fontService.ts` | FontFace registry, IndexedDB persistence, bundled Arimo aliases (Arial/ArialMT/…), PostScript name matching (`matchPsdFont`, `resolveFontFamily`, `exactFontCss`), `preloadFontsForText` (awaited `document.fonts.load` before any measurement), name-table PostScript aliasing |
| `storageService.ts` | Dexie schema + typed table access (see §8) |
| `version.ts` | `__APP_VERSION__` passthrough |
| `exportService.ts` | `saveExport()` — native "Save as" via `@tauri-apps/plugin-dialog`, then `invoke('allow_export_path')` (grants that one file in the fs scope) + `writeFile`; the last folder is remembered and the last 12 exports are kept in localStorage. `revealExportPath()` shows a file in Explorer. Browser dev builds keep the anchor download |
| `diagnosticsService.ts` | `buildDiagnosticsArchive()` — JSZip bundle of `read_log_files` output, environment (app/shell versions, WebView2 user agent, OS, display) and a settings snapshot (imposition, font names/sizes, UI prefs, recent exports). No card data, no binaries |
| `appLog.ts` | `logMessage(level, message)` → `invoke('log_message')` (same rotating file as Rust) plus dev console; `installGlobalErrorLogging()` |
| `keepAwake.ts` | `setBatchActive(bool)` → `invoke('set_batch_active')`, which calls `SetThreadExecutionState` so Windows cannot sleep mid-batch |

### Desktop shell integration (Tauri 2, v0.7.5)

`src-tauri/` is a thin native shell around the same React bundle.

| Piece | What it does |
|---|---|
| Plugins | `single-instance` (registered **first**: a second launch un-minimizes and focuses `main` instead of opening a second webview over the same Dexie DB), `window-state` (size/position/maximized across launches), `dialog` (native save), `fs` (scoped writes), `log` |
| `allow_export_path` | Adds exactly the user-picked path to the fs plugin scope — the webview never gets blanket filesystem access |
| `reveal_path` | `explorer /select,<file>` (or opens the folder itself) for the "Open folder" buttons |
| `set_batch_active` | `SetThreadExecutionState(ES_CONTINUOUS \| ES_SYSTEM_REQUIRED)` while a batch runs |
| `log_message` / `log_directory` / `read_log_files` | Frontend → log file bridge, log-folder path, and the (1.5 MB tail per file, `.log`/`.txt` only) log reader behind **Export diagnostics** |
| `list_installed_fonts` / `read_installed_font` (v0.7.8) | DirectWrite catalog of installed faces (metadata only) and on-demand raw font bytes, restricted to catalog paths |
| Logging | Always on: `tauri-plugin-log` → `logs/id-stack.log` in the app log dir, 2 MB cap with `KeepOne` rotation; stdout too in debug builds |
| Window config | `additionalBrowserArgs` keeps the WebView2 defaults and adds `--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`, so a minimized batch keeps its timers |
| Capabilities | `core:window:allow-set-progress-bar` (taskbar progress), `core:app:allow-version`, `dialog:allow-save`, `fs:allow-write-file` |

`batchService.nextFrame()` yields through a timer while `document.hidden` and
races rAF with a timer otherwise — the loop never depends on a rendering
frame that a minimized window would not produce. **Sheets mode no longer yields
per card** (v0.7.7): the page pipeline already awaits worker round-trips and
page appends, so the 16.7 ms rAF yield was pure cost; cards mode still yields
every card.

---

## 7. Data flow

### Production (ID Studio)

```
PSD file ──parsePsdFile──▶ PsdDesign {layers, compositeUrl, layerRasters}
                                │
                    LayerPicker ─┴─▶ placeholders [{layerId, role, key}]
                                                │
Excel file ──parseExcelFile──▶ ExcelData        │      photos ──▶ PhotoRecord[]
 (SheetJS)                    {columns, rows}   │          (matchPhotos per mode)
                                │                │                │
                                └──▶ mappings {placeholder.key → column}
                                                │
                              validateData → ValidationResult (UI + gates)
                                                │
      selected row ──▶ compositeDesign(design, {placeholders, mappings, row,
                                                getPhoto}) ──▶ canvas
                                                │
              runBatch (all rows) ──▶ encodeCmykJpeg / encodeCmykPdf
                                    / encodeCmykPdfDoubleSided
                                    / SheetJobWriter (imposed, streamed)
                                                │
                                        JSZip ──▶ id-cards.zip
```

- **Live preview** and **batch** use the *same* `compositeDesign`, so what you
  preview is what ships.
- `dataStore.revalidate()` is the single source for photo assignments +
  validation; the preview, DataPreview panel and BatchRunner all read it.
- Generation yields to the browser between rows (`requestAnimationFrame`) and
  honours `paused`/`cancelled` control refs polled from the store.

---

## 8. Storage: IndexedDB schema

Database **`id-stack`** (Dexie, `src/services/storageService.ts`):

| Table (version) | Key | Contents |
|---|---|---|
| `keyValue` (v1) | `key` | Theme mirror, imposition settings (`psd-imposition-settings`), misc |
| `fonts` (v1) | `name`, indexed `fileName` | Uploaded font bytes (`ArrayBuffer`) for offline re-registration |
| `psdProjects` (v2) | `id` | Project record: placeholders + metadata. `frontPsd/backPsd` columns exist but are stored **null** by design (browser storage limits) |

localStorage keys: `id-stack-ui-preferences` (theme).

**Deliberate session-only state:** parsed PSDs (kept as blob URLs), Excel
rows, photos, mappings, batch results. Reloading the page means re-uploading
designs and data.

---

## 9. PSD pipeline internals

The hard-won details live in code comments; this section is the map.

### Parsing (`psdService.parsePsdFile`)

- `readPsdPatched` (CMYK-enabled reader). Layer rasters are kept
  (`skipThumbnail`, `skipLinkedFilesData`).
- **DPI** comes from `imageResources.resolutionInfo` (PPCM→PPI normalised,
  clamped to 36–2400, fallback 72). Every physical value (font points,
  effect distances, card size) converts through `px ÷ DPI × 72`.
- Layer tree is flattened **top-most first** with stable ids
  `"<side>/<group/…/name>"`.

### Text extraction — the unit contract

- Engine plain-number `fontSize` is **design pixels × the text transform's
  scale** — *not* points, *not* raw (multiplying by DPI/72 is the historical
  4.17× size bug). Unit-tagged `{units, value}` sizes convert through DPI.
- **Auto-leading** = 1.2 × size (the engine's leading sentinel is ignored).
- **ag-psd dedupe:** shared engine properties are hoisted out of
  `styleRuns` into `text.style`. Every property is coalesced
  run-first→layer-fallback (`coalesce()`); reading `styleRuns[0].style` alone
  loses data (the "Charmaine Patel" bug).
- Extracted per layer: PostScript font name, derived numeric weight
  (`deriveFontWeight`: Black/Heavy→900 … Light→300), colour (incl. CMYK fill
  conversion), bold/italic (faux flags + name lexemes), tracking
  (thousandths-of-em → px), leading, justification (per-paragraph runs
  honoured), horizontal/vertical scale (engine **fractions**, 1 = 100 %),
  baseline shift, caps (0/1/2), strikethrough, kerning, shapeType
  (`box` wraps at `boxWidth`; `point` never width-wraps), box bounds, text
  origin (transform tx/ty), engine stroke (only when `strokeFlag`), and
  resolved per-run segments (`PsdTextRun[]`).

### Engine-authoritative style (v0.7.8)

PSD engine data supplies font face, size, colour, weight, italic, alignment,
tracking, leading and effects. The old raster style oracle (ink size, weight,
slant and colour guesses) is no longer applied to text layers. It is kept as
diagnostic code only. The design preview (`row === null`) uses the untouched
PSD rasters. See `docs/troubleshooting.md` for user-facing symptoms.

### Compositing (`psdCompositeService.compositeDesign`)

- Layer canvases drawn in z-order with original opacity + blend mode
  (Photoshop → `GlobalCompositeOperation` map).
- **Placeholders**: text is re-drawn with the row value in the exact PSD
  face and engine style; photos centre-cropped into layer bounds. Both keep
  the layer's effects (drop/inner shadow, glows, stroke, colour/gradient
  overlay) and masks. Mapped text preflights its exact face; a missing face
  throws a clear error before painting.
- **Mask semantics**: reveal-all (fully white) masks are no-ops; real masks
  threshold luminance ≥128 inside the mask rect, honouring
  `defaultColor` outside it.
- **Text fitting (v0.7.8):** explicit PSD box text wraps within its authored
  box and then applies one **x-only compression** ratio per layout. There is
  no readability floor. Point text never auto-compresses. Font height,
  leading and baseline never change. Whole text segments paint once using
  native canvas `letterSpacing` for tracking, so Odia shaping survives.
- **Substitution semantics:** engine style runs are positional over the
  *sample* string; substituted values take the layer's engine style. Faux
  bold stroke and multiple shadows are preserved during horizontal fitting.

### CMYK PSD support

ag-psd only whitelists certain colour modes; `psdColorModePatch.ts` extends
the gate and must share **one** reader instance with `psdService` — hence the
Vite alias of `ag-psd` to `dist/psdReader.js`. `isCmykPatched()` is asserted
on every parse.

---

## 10. CMYK export engine

`cmykExportService.ts` — "print shop ready, no Photoshop step":

1. **ICC transform** — LittleCMS (WASM, `assets/profiles/lcms.wasm`) builds
   one sRGB→CMYK transform against the bundled Ghostscript
   `default_cmyk.icc` (perceptual intent). Canvas pixels are repacked to a
   tight RGB buffer, transformed to interleaved CMYK bytes. Since v0.7.7 the
   transform runs **inside each export worker**. The flags live in one place,
   `cmykTransformFlags.ts`, shared by the main thread and the workers so the
   fallback path can never diverge — and they are pinned to
   **`FLAGS_NOOPTIMIZE`**: printed CMYK must stay exactly what the app has
   always produced. Measured on the demo card, the exact pipeline costs
   149–151 ms versus 33–47 ms for an optimised CLUT, but the CLUT moves 52.6 %
   of samples by up to 8/255 (high-res grid: 36.1 % by up to 6/255), so it is
   not used. Any speed work must preserve these bytes.

   Because only ~14 % of a card differs between records, v0.7.8 transforms only
   what changes: the batch's first card becomes a **plate** (RGBA + its exact
   CMYK, primed into every worker), and `cmykPlateSplice.ts` copies the plate's
   CMYK for unchanged pixels while transforming the rest. This is exact — the
   transform is per-pixel and deterministic, so equal RGB implies equal CMYK —
   and it is proven by a unit test against a full transform, by a real-LittleCMS
   buffer comparison (all 2 672 800 bytes equal) and by byte-identical JPEGs.
   Never "optimise" this by quantising or approximating: the ink must not move.
2. **CMYK JPEG** — a custom 4-component encoder (jpeg-js only writes YCbCr)
   wraps the stream with an **Adobe APP14 marker, transform=0**, telling
   decoders the components are C,M,Y,K. Compression runs in the export
   worker pool (`encodeCardInWorker` takes the canvas's RGBA, the plate id and
   does both the ICC transform and the compression; `encodeJpegInWorker`
   remains for the raw-CMYK and fallback paths).
3. **CMYK PDF** — pdf-lib pages exactly canvas-sized (points); each image is
   a DeviceCMYK/ICCBased (N=4) FlateDecode XObject; the document carries a
   **GTS_PDFX OutputIntent** referencing the embedded profile. Producer
   string identifies ID Stack.
4. **Double-sided PDF** — front page 1, back page 2, one file per person.

Quality: JPG quality option (clamped 10–100) is batch-level; PDF is lossless
Flate.

---

## 11. Imposition engine

All geometry is in **PDF points** (`toPoints` per unit: mm/cm/in/pt).

- `computeSheetLayout(settings, aspect?, exactCardPt?)`: cell = card +
  2×bleed; grid = margin + gaps; centred on the page; returns
  columns/rows/perSheet + every slot's trim box. `null` when cards don't fit
  (UI shows ⚠).
- **Exact card size (v0.7.4)**: callers pass `artworkSizePt(widthPx, heightPx,
  dpi, direction)` → the trim size in **points, unrounded**. The layout and
  every image placement then use that one value, so the image lands on its
  slot at exactly **1.000×** — never scaled up or down. The
  `cardWidth`/`cardHeight` settings are only a fallback for callers that do
  not know the artwork size; the panel derives and displays them from the
  PSD (`deriveCardSizeFromDesign`, px ÷ DPI × 72) and disables the fields.
- **Bleed only reserves spacing, never scales and never paints**: the cell is
  card + 2×bleed, the trim box stays the artwork size, and the card image is
  painted exactly once at 1:1. Nothing is repeated into the band (the old
  `bleedFillOps` edge-strip copies are gone), so the PDF and the preview show
  identical pixels. Crop marks are drawn on the trim edges, offset outwards.
- `arrangeSheets(fronts, backs, layout, arrangement, duplex)`:
  - `interleaved` — front row r, backs row r+1, whole job one PDF
    (`sheet_Print.pdf`); only whole front rows are placed.
  - `separate` — fronts on front sheets, backs on back sheets; with
    `duplex`, `pairBacksForDuplex` mirrors each back's column so long-edge
    duplex pairs correctly (`sheet_Front_Back.pdf` / `sheet_Front.pdf` /
    `sheet_Back.pdf`).
  - **Never compact/filter the returned lists** — `null` entries keep true
    grid positions.
- `createImposedPdfBuilder(settings, options)` — one page per sheet: card
  images as ICCBased CMYK `DCTDecode` XObjects, trim-aligned crop marks, and
  optional **card** numbers supplied per slot by the caller (`addSheet(cards,
  cardNumbers)`, prefix/position/colour/size/margin from
  `settings.numbering`). There is no page/sheet numbering. Nothing from
  earlier pages is retained; `buildSheetsPdf` is the in-memory convenience
  wrapper (it accepts one `cardNumbers` array per sheet).
- **Streaming for large jobs**: `SheetJobWriter` (`services/sheetJobWriter.ts`)
  drives the builder — `putNext`/`put(card, number)`, `flushPage()` (encode +
  release the page's canvases), `putBack(encoded, number)` and `finish()`. Since
  v0.7.7 a page's cards encode **in parallel** through the worker pool and the
  append is serialised, so a caller may run one page ahead: encoding of page N
  overlaps rendering of page N+1 while `addSheet` still lands in sheet order
  (at most two pages of canvases exist at once). The
  number travels with its record to the back page, so both faces print the
  same value. It splits the document once it holds
  `DEFAULT_PART_BUDGET_BYTES` (96 MB of embedded JPEGs; halved when the part
  also carries back faces), continuing card numbering across parts, and names
  them `…_partNofM.pdf`. `finish()` on an empty job returns `[]` so the UI
  reports an error instead of offering a blank PDF.
- **Preview**: `renderSheetPreview(cards, settings, widthPx, {cardSizePt,
  proof, cardNumbers})` mirrors the PDF geometry; the proof option overlays the
  trim line and the 3 mm safe area only, and `cardNumbers` carries the printed
  number per slot (derived with `cardNumbersForSlots` from arranged record
  indices, exactly like `batchService`). **Nothing drawn by the preview is ever
  emitted into the PDF** — the builder writes images, crop marks and card
  numbers only (asserted by the "never draws preview guides" test).
  `SheetPreview` renders the current page, a debounced thumbnail strip (max
  120), zoom 50–300 % and page navigation.
- Settings persist per project in IndexedDB and are restored/merged over
  defaults on startup (`restoreImpositionSettings`), discarding the
  pre-v0.6.1 raw-pixel sizes via a >500 sanity limit.

---

## 12. Font system

- **Registry (v0.7.8)**: `fontService` stores one entry per FACE, not one per
  family. Each face has its own CSS alias, real weight, italic flag, aliases
  and source (`installed`, `uploaded` or `bundled`). The FontManager panel lists
  internal family names and styles, never file names.
- **Installed fonts**: `list_installed_fonts` (Rust/DirectWrite) enumerates
  local faces, including per-user fonts and TTC collections. Metadata only is
  sent to the webview. `read_installed_font` accepts only a path from that
  cached catalog and returns raw font bytes on demand.
- **Metadata**: `fontMetadata.ts` reads the font's own `name`, `OS/2` and
  `head` tables for family, style, full name, PostScript name, weight, width
  and italic. File names are never used as font identity. TTC faces are
  extracted into standalone sfnt bytes for the browser `FontFace` API.
- **Strict matching**: `matchFontFace` normalises names for lookup only. It
  matches an exact internal alias, then uses the PSD's real selected style
  and weight. A requested real Bold or Italic face must exist; a missing face
  is returned to the caller and blocks data rendering. Synthetic PSD bold or
  italic uses the selected regular base face. There is no fuzzy family or
  generic-font fallback for missing PSD faces.
- **Preload and preflight**: `preloadDesignFonts` loads every mapped text
  placeholder's exact face before measurement. `preflightDesignFonts` runs
  once at the start of `runBatch`, so a missing face stops the job before the
  first card is generated.
- **Persistence and fallback upload**: uploaded fonts are stored in IndexedDB
  and re-registered at bootstrap (`bootstrapFonts` in `main.tsx`, before first
  render). They are matched by the font's internal `name` table and remain an
  optional fallback when a font cannot be installed. Bundled Arimo faces keep
  Arial designs working offline.
- **Per-placeholder override (v0.7.4)**: `PsdPlaceholder.fontFamily` (set from
  the Font dropdown in `PlaceholderControls`, optional) renders that one text
  placeholder with the chosen loaded family instead of the PSD font.
- **Legacy fonts (Akruti/Odia, Kruti Dev)**: cell strings are drawn as stored
  (no Unicode conversion), in one shaped run per text segment. The old
  per-character painting path is gone because it broke conjuncts and vowel
  signs. Tracking uses native canvas `letterSpacing` so shaping is preserved.
  The font guard verifies the exact face is loaded before painting.
- **PDF output**: `buildSheetsPdf` rasterises the composited card (the same
  canvas the preview shows) into CMYK images, so legacy glyphs are baked
  into the PDF and print correctly on any device. Vector PDF text (card
  numbers) embeds the raw uploaded font buffer via `embedFont` when the
  family matches, falling back to Helvetica otherwise.
- **Engine-authoritative text**: PSD engine data supplies font face, size,
  colour, weight, italic, alignment and effects. Raster size/style guesses are
  disabled. The design preview (`row === null`) uses untouched PSD rasters.
- **Horizontal-only fitting**: explicit PSD text boxes wrap within their box
  and compress only the x-axis when a line is wider than the box. There is no
  readability floor. Point text never auto-compresses. Height and leading stay
  fixed.
- **Exact font shorthand**: `exactFontCss(bold, italic, sizePx, family,
  weight)` is the single source shared by measurement and painting.

---

## 13. Testing

```bash
npm test              # all suites
npm run test:coverage # v8 coverage report
```

- **Location**: `tests/`, mirrored to `src/` structure; `*.test.ts(x)`.
- **Environment**: jsdom + `src/test/setup.ts` (Blob.arrayBuffer, object-URL
  shims, 2D-context mock, Image load simulation, fake-indexeddb).
- **Suites worth studying**:
  - `tests/services/imposition*.test.ts`, `dpiCardSize.test.ts` — sheet
    geometry, duplex pairing, PSD-derived card sizes and the v0.7.4
    **exact 1:1 placement** contract (`cardPlacementPt`, bleed only extends).
  - `tests/services/sheetJobWriter.test.ts` — streaming output: a single PDF
    for a normal job, rotation into numbered parts without losing a sheet,
    back faces closing with their part, and no file when nothing was placed.
  - `tests/services/textMirror.test.ts`, `textCalibration.test.ts`,
    `textClipping.test.ts` — the PSD text contract regressions.
  - `tests/services/cmyk*.test.ts` — APP14 patching, PDF orientation.
  - `tests/stores/`, `tests/utils/` — store and pure-function suites.
- **Conventions**: pure services are tested without React; component tests
  use Testing Library; regression tests are added alongside every fixed bug
  (see CHANGELOG "Tests" sections) — keep that pattern.
- Coverage config lives in `vite.config.ts` (`include: src/**`, excludes
  `main.tsx`, `src/test/**`, `components/ui/**`, `*.d.ts`).

---

## 14. Performance & memory rules

- **Batch loop** yields with `requestAnimationFrame` between cards; pause
  polls every 150 ms. JPEG encode runs in the worker pool.
- **Sheet mode never accumulates canvases**: `SheetJobWriter.flushPage()`
  encodes the page and `releaseCanvas()`s each card immediately; back faces
  are buffered as compressed bytes; the PDF is serialised into a `Blob` and
  dropped at the part budget. Peak memory is therefore independent of the
  record count (500, 600 or 2000 records behave the same), and a huge job is
  delivered as numbered PDFs instead of one oversized document.
- **Blob URLs are leased memory**: photo blob URLs are revoked on
  remove/clear (`disposePhotos`); PSD layer rasters are per-session blob
  URLs; the preview image cache is bounded (`clearPreviewImageCache` on photo
  change).
- **Imposition previews** render at reduced scale (0.35) and cap sample rows
  (first 8) before painting the sheet preview.
- Targets (AGENTS.md): startup < 2 s, Excel import 1000 rows < 3 s, 100 cards
  < 30 s, no UI freezing, memory < 150 MB idle / < 800 MB batch.
- When adding features: no `setTimeout`-free busy loops, dispose worker-pool
  resources on teardown, never keep `File` references longer than needed.

---

## 15. Code conventions

- **TypeScript strict**, `noUncheckedIndexedAccess`, no `any` (ESLint error).
- Functional components + hooks; **components < 200 lines**, **hooks < 100**
  (split when larger). One component per file, PascalCase file = component.
- Barrel exports (`index.ts`) per component folder; `@/` alias imports.
- JSDoc on every exported function (services follow this throughout).
- async/await everywhere; no floating promises (`void` prefix when
  intentionally discarding).
- Tailwind utility classes only; theme colours come from CSS variables
  (`bg-surface-panel`, `text-muted-foreground`, `text-destructive`, …).
- Errors: every user-facing failure is caught and shown in the UI (parse
  errors, batch errors per row, preview errors). One global `ErrorBoundary`
  wraps the router.
- All strings are English literals today (i18n was removed in v0.3.1; the
  11-language goal from AGENTS.md is *not yet met* — re-introducing i18next
  would be a significant contribution).
- Prettier + ESLint must pass: `npm run lint:fix && npm run format`.

---

## 16. Releases & distribution

- **Version**: bump `package.json` `version` (or `npm version …`) — the
  footer chip and About page read `__APP_VERSION__` automatically.
- **CHANGELOG.md**: every release gets a Keep-a-Changelog entry including a
  "Tests" subsection.
- **Build & verify**:

  ```bash
  npm run lint && npm run typecheck && npm test
  npm run tauri build
  ```

  (`npm run tauri build` runs `npm run build` via `beforeBuildCommand`, which
  type-checks and produces `dist/` before the Rust bundle embeds it.)
- **Distribution**: ID Stack is delivered **only** as a Windows desktop
  application — there is no hosted or web deployment. Publish a GitHub Release
  for the version and attach the build artifacts:

  | Artifact | Path |
  |---|---|
  | Per-user setup | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
  | MSI | `src-tauri/target/release/bundle/msi/*.msi` |
  | Portable | `src-tauri/target/release/ID Stack.exe` |

  Users download from the Releases page and run the app offline; nothing is
  fetched at runtime.
- **Icons**: `scripts/generate-icons.mjs` regenerates the PNG sources, then
  `npm run tauri icon public/pwa-512x512.png` refreshes `src-tauri/icons/`
  when the logo changes.
- **Code signing**: release builds are currently unsigned, so Windows
  SmartScreen may prompt on first run. Adding an Authenticode certificate is
  the only change needed to remove that prompt.
- **WebView2**: the default `bundle.windows.webviewInstallMode`
  (`downloadBootstrapper`) fetches the runtime only when the target PC lacks
  it. Set it to `offlineInstaller` if releases must install on machines that
  have neither WebView2 nor internet access.
- When adding dependencies: pure JS/TS/WASM only (no native builds beyond the
  Tauri shell), and keep every asset bundle-resolvable — `.icc`/`.wasm` files
  are imported as URLs and bundled by Vite, so they work offline automatically.

---

*Maintained by Prabir kumar Das ([@theprabir](https://github.com/theprabir)).
PRs welcome — please include tests for behavioural changes.*
