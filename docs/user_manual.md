# ID Stack — User Manual

A complete, step-by-step guide to using **ID Stack**, the Windows desktop ID
card designer and batch printing studio. Everything runs on your own PC — no
account, no internet connection, no upload of your data to any server.

> **Companion documents:** [Keyboard shortcuts](keyboard_shortcuts.md) ·
> [Troubleshooting guide](troubleshooting.md)

---

## Table of contents

1. [What is ID Stack?](#1-what-is-id-stack)
2. [Getting started](#2-getting-started)
3. [The workspace at a glance](#3-the-workspace-at-a-glance)
4. [ID Studio — the main workflow](#4-psd-studio--the-main-workflow)
   - [Step 1 — Upload designs & data](#step-1--upload-designs--data)
   - [Step 2 — Choose placeholders](#step-2--choose-placeholders)
   - [Step 3 — Map columns & preview](#step-3--map-columns--preview)
   - [Step 4 — Generate & print](#step-4--generate--print)
   - [Working across steps](#working-across-steps)
5. [Documentation, Settings & About](#5-documentation-settings--about)
6. [Printing guide](#6-printing-guide)
7. [Privacy & offline use](#7-privacy--offline-use)
8. [Reference: supported files & limits](#8-reference-supported-files--limits)

---

## 1. What is ID Stack?

ID Stack produces **personalised ID cards in batches** from two ingredients:

| Ingredient | Example | Where it comes from |
|---|---|---|
| A layered **Photoshop design** (.psd) for the card's front and/or back | `ID Sample Front.psd` | Your designer (a sample is bundled in the repo's `sample-data/` folder) |
| A **spreadsheet** with one row per person | `employees.csv` | HR records, school registers, Excel/Google Sheets exports |
| *(optional)* **Photos**, one per person | `john_smith.jpg` | Any folder of images |

ID Stack reads the PSD, you mark which layers hold **variable** information
(name, photo, ID…), map those to spreadsheet columns, and it then renders one
finished card per row — exported as CMYK print files (JPG/PDF), imposed
print-ready sheets, or per-person double-sided PDFs, packaged in a ZIP.

**What it is not:** it does not replace Photoshop (you still design there), it
has no cloud, and it never sends your files anywhere.

### Core concepts

- **Design (PSD)** — a layered Photoshop file for one card face. Flat/merged
  images cannot be used; layers are what make substitution possible.
- **Placeholder** — a PSD layer (text or image) that you designate as
  "this changes per card". Each placeholder gets a **mapping key** (its layer
  name by default).
- **Mapping** — the link between a placeholder key and an Excel column.
- **Batch** — one run of generating all cards for all rows.
- **Imposition** — arranging multiple cards on a paper sheet with bleed, gaps,
  crop marks and numbering, for printing many cards per page.

---

## 2. Getting started

### Requirements

- **Windows 10 or Windows 11, 64-bit**
- Microsoft **WebView2 Runtime** — already present on Windows 11 and on most
  updated Windows 10 PCs. If it is missing, the setup can install it when the
  PC is online (see [Troubleshooting §1](troubleshooting.md#1-the-app-wont-start-or-looks-broken)).
- No other dependencies, and no internet connection is needed to *use* the app.

### Download and install

1. Open **[github.com/theprabir/id-stack-web/releases/latest](https://github.com/theprabir/id-stack-web/releases/latest)**.
2. Download one of the files in the **Assets** list:

   | File | What it is |
   |---|---|
   | `ID Stack_<version>_x64-setup.exe` | Per-user setup — recommended. Installs without administrator rights and adds Start-menu and desktop shortcuts. |
   | `ID Stack_<version>_x64_en-US.msi` | MSI package, for managed deployment or silent installs. |
   | `ID Stack.exe` | Portable — copy it anywhere and run it; nothing is installed. |

3. Run the downloaded file. Windows SmartScreen may ask for confirmation the
   first time ("More info" → "Run anyway") because the build is not code-signed.
4. Launch **ID Stack** from the Start menu, the desktop shortcut, or the
   portable `.exe`.

All application assets are bundled inside the app, so it is fully usable the
moment it starts — including on a PC that has never been online (see
[Privacy & offline use](#7-privacy--offline-use)).

### Updating

ID Stack does not update itself. To move to a newer release, download the
installer from the Releases page and run it — it replaces the installed
version in place; your settings, uploaded fonts and imposition preferences are
kept. The portable `.exe` is simply replaced by the new file.

### Have your files ready

1. **Layered PSD** for the front (and optionally the back) of the card, with
   layer names that match your spreadsheet headings where possible.
2. **Excel/CSV** with a **header row** (e.g. `Name, ID, Department`) and one
   row per person. Only the **first sheet** of a workbook is read.
3. *(Optional)* **Photos** named after the people, e.g. `Priya Sharma.jpg`.

> Tip: the repository's [`sample-data/`](https://github.com/theprabir/id-stack-web/tree/main/sample-data)
> folder contains a working example (front and back PSDs, `employees.xlsx` and
> a photos folder) you can use to try the whole flow end-to-end.

### Sample data bundled with the project

`sample-data/employees.xlsx` follows this shape:

| Name | Job Role | Employee ID | Email | Phone Number | photo | Barcode |
|---|---|---|---|---|---|---|

…with one row per employee. `Barcode` holds a 12-digit numeric code so the
demo's default EAN-13 symbol has something it can encode (`Employee ID` stays
alphanumeric, which EAN-13 cannot represent). Design your spreadsheet
similarly; column names are free-form — you map them in Step 3.

The **ABC Company employee card** (`sample-data/front.psd` and
`sample-data/back.psd`) is a complete real-world example: a layered front with
*Name*, *Job Role*, *ID No.*, *Email address* and *Phone number* text layers
plus a photo window, a separate back design, `employees.xlsx` and seven photos.
A copy of it ships with the app in `public/sample/`, so you can open it **in one
click** — see [Open the demo project](#step-1--upload-designs--data).

---

## 3. The workspace at a glance

The window has three fixed areas:

```
┌──────────────────────────────────────────────────────────┐
│ Header:  ID Stack logo ………………………………… theme toggle (🌙/☀️) │
├──────────┬───────────────────────────────────────────────┤
│ Sidebar  │  Page content                                 │
│ ID Studio│                                              │
│ Documentation │                                          │
│ Settings │                                               │
│ About    │                                               │
│ « / »    │                                               │
├──────────┴───────────────────────────────────────────────┤
│ Footer:  version · "100% client-side" · creator credit    │
└──────────────────────────────────────────────────────────┘
```

- **Header** — logo (click to go home) and the **theme toggle** (sun/moon).
  Dark is the default; the choice is remembered.
- **Sidebar** — the four pages. The bottom `«` / `»` button collapses it to
  icons only; the state is remembered.
- **Footer** — shows the running version, the "100% client-side" badge and a
  link to the creator.

### The four pages

| Page | Purpose |
|---|---|
| **ID Studio** | The guided 4-step production line: upload → placeholders → map & preview → generate. This is where cards are made. |
| **Documentation** | Guides and references: quick start, user manual, troubleshooting, shortcuts. |
| **Settings** | Color palette, dark/light theme, privacy info. |
| **About** | Version, author, project links. |

---

## 4. ID Studio — the main workflow

Open **ID Studio** (the home page). Four numbered steps run across the top;
click a step chip to jump (steps unlock as prerequisites are met — see
[Working across steps](#working-across-steps)). Steps 3 and 4 fit the
viewport — their panels scroll internally instead of the page.

### Step 1 — Upload designs & data

At the top of the step sits **Open the demo ID card** (a highlighted card).
Click **Open demo project** and the bundled employee card is loaded and wired in
one go: both PSDs are parsed, the employee sheet is imported, the placeholders
(name, job role, employee ID, email, phone, photo and an EAN-13 barcode)
are chosen and mapped, photos are matched and the card size is derived from the
design. The demo stops on **Choose Placeholders** with everything already
picked, so you can see how the step works and click **Next** through the
mapping and preview yourself. If a design or data is already loaded it asks for
confirmation first (the demo replaces them).

Below it, four cards:

**Front Design / Back Design (left)**
- Click the dashed area or **drag a `.psd` file** onto it.
- Parsing takes a moment ("Parsing PSD…" appears). When ready you'll see a
  small preview, the file name, pixel dimensions and layer count.
- Upload the front and back **from two separate PSD files** (one per side).
  - Design must be **layered** — a flattened PSD is rejected with a clear
    message.
- Use the **✕** button to remove a side (its placeholders go with it).

**Excel Data (left, below)**
- Click or drop a `.xlsx`, `.xls` or `.csv` file.
- After loading you'll see the file name, **row count and column count**.
- **Replace** swaps the file; **✕** removes it (mappings are reset with it).

**Photos (right)**
- Click or drop **multiple image files** (`.jpg .jpeg .png .webp .gif .bmp`).
- Thumbnails appear in a grid; hover one and click **✕** to remove it, or
  **Remove all** to clear.
- **Photo mapping mode** — how photos are matched to rows:
  - **By card-holder name** *(default)* — each row's values are compared with
    photo file names. Lenient: spaces, underscores, hyphens, dots and letter
    case are ignored, so `John_Smith.jpg` matches "John Smith" in the sheet.
  - **By Excel column** — pick the column that holds the photo file name
    (extension optional, path tolerated: `photos/john.jpg` works).
  - **Manual** — you assign each row's photo yourself in Step 3's Data &
    Validation panel.
- A line reports **"N of M photos matched to rows"** so you can spot gaps
  before generating.

**Fonts (right, below)**
- Since v0.7.8, ID Stack finds all installed Windows fonts automatically,
  including per-user fonts and faces inside `.ttc` collections. You do not
  need to upload a font that is already installed.
- Fonts are matched by their **internal family, style and PostScript name**,
  never by file name. The Fonts panel shows installed faces by family and
  style, for example `AkrutiOriBhuban — Normal` and `Bold`.
- Bold, italic and regular are separate faces. The PSD's selected style picks
  the exact face. If that face is missing, generation stops with a clear
  message instead of silently substituting another font.
- **Upload remains a fallback** for fonts that cannot be installed. Use the
  **Refresh** button after installing a font in Windows. Uploaded fonts persist
  on this PC and reload automatically.
- **Legacy fonts (Akruti, Kruti Dev, …):** these map characters by code
  position, so the Excel column must already hold text encoded for that
  font (as typed/exported in it). Draw each string as one shaped run so Odia
  conjuncts and vowel signs stay correct. Do not convert the data to Unicode
  for a legacy font.
- Arial designs have bundled Arial-compatible faces and work without any
  installed or uploaded font.

**Continue** to Step 2 once at least one design *or* an Excel file is loaded.

### Step 2 — Choose placeholders

One **Front Layers** and one **Back Layers** panel list every layer of that
side in Photoshop order, with a type icon (text / image / group):

- **Text layers** get a **Text** button → marks them as a *text placeholder*
  (e.g. Name, ID, Designation).
- **Image/shape layers with pixels** get a **Photo** button → marks them as a
  *photo placeholder* (the portrait window), and a **Barcode** button →
  marks them as a *barcode placeholder*: the demo image only defines the
  box, and each card gets a live barcode for that row's mapped value.
- **Barcode settings** appear below the layer list once a barcode is chosen:
  an **enable toggle** per placeholder (off = keep the demo image untouched),
  and — only while enabled — **symbology** (EAN-13, the default; Code 128
  or QR). EAN-13 needs 12–13 digits — use Code 128 for alphanumeric IDs,
  **bar colour** and **background**.
- Use the **Filter layers…** box to search by name or group path, and the
  **Hidden** checkbox to show layers hidden in the PSD.
- Chosen placeholders are highlighted and show an editable **mapping key**
  (a short field next to them). The key defaults to the layer name — rename it
  to match your Excel column heading if you like (e.g. `Employee Name` →
  `Name`); matching with columns is case-insensitive later.
- **Text placeholders also show a Font dropdown.** The default entry is
  **"PSD font (…)"**, which keeps the automatic behaviour: the font name
  embedded in the PSD is matched against the uploaded fonts and awaited before
  the first paint. Choosing any family from the list renders **that one field**
  with the chosen font instead — the fastest fix when a PSD references a font
  whose name can never match, or when one field needs a legacy (Akruti/Kruti
  Dev) font while the rest of the card does not. If the chosen font is removed
  from the Fonts panel the placeholder silently returns to the PSD font.
- Click **✕** to remove a placeholder again.

> **Practical tips**
> - Name layers sensibly in Photoshop (`Name`, `Photo`, `ID`) — the default
>   keys then auto-map to matching columns with one click of **Auto-map**.
> - Only mark layers that **change per person**. Everything else stays
>   pixel-identical to your design.

**Continue** to Step 3 once at least one placeholder is chosen.

### Step 3 — Map columns & preview

The left column holds the mapping and the data table; the right column holds
the live card preview.

**Column Mapping (left)**

A table with one row per placeholder:

- **Placeholder** — shown as `{{Key}}`.
- **Excel column** — a dropdown of your sheet's columns; choose one, or
  leave "Not mapped". With a row selected, an unmapped or empty field
  renders **blank** (no sample text is ever substituted for missing data);
  the pure design preview (no data row selected) keeps the PSD's original
  content.
- **Sample** — the first row's value, so you can eyeball the mapping.
- **Auto-map** — one click scores every placeholder × column pair with
  weighted fuzzy matching: **100** exact (case-insensitive), **80**
  substring, **60** synonym (built-in dictionary: `empname` → `Name`,
  `roll no` → `ID`, `profile` → `Photo`, …) and **40** for a shared keyword;
  anything scoring ≤ 40 is left unmapped on purpose. Run it after import,
  fix the leftovers by hand — validation re-runs immediately.

**Data & Validation (left, below)**

- A table of the first rows of your sheet. **Click a row** to preview that
  person's card on the right.
- A **validation report** sits above the table:
  - ✅ "All N rows valid" — green light.
  - ⚠ **Warnings** — e.g. unmapped placeholder, no photo found for a row,
    a row containing only an ID. Warnings do not block generation.
  - ✖ **Errors** — e.g. duplicate IDs or required fields empty in a row.
    Errors are listed with row numbers — fix them in your spreadsheet and
    re-import, or edit in Excel and use **Replace**.
- In **Manual** photo mode this panel also shows a **Manual photo
  assignment** list: each record with its current photo and a strip of all
  uploaded thumbnails to pick from, plus a **None** option.

**Live Preview (right)**

- **Front / Back** tabs above the preview switch faces.
- The preview is a real render: placeholders filled from the selected row,
  photos placed (fully transparent when a record has no photo — never the
  PSD's demo photo, and the photo's frame layer is hidden too so the card
  background shows through), fonts and effects applied — exactly what will
  be exported.
- "Showing row N" confirms which row you're looking at.

**Continue** to Step 4 once every placeholder is mapped (unmapped ones are
flagged in the validation report).

---

### Step 4 — Generate & print

All controls sit in the left column; the live imposed-sheet preview sits in
the right column — no scrolling between settings and preview. The panel
scrolls internally if needed.

**Output options (left)**:

| Option | Choices | Meaning |
|---|---|---|
| **Format** | `JPG (CMYK)` / `PDF (CMYK)` | All output is print-ready CMYK (ICC-corrected). PDF keeps vectors/precision for print shops. |
| **Sides** | Front + Back / Front only / Back only | Which faces to render. |
| **File naming** | text pattern | Tokens: `{Row}` = padded row number (001, 002…), `{ColumnName}` and `{{ColumnName}}` = the row's value from that column, e.g. `{Name}_{Row}` → `Alice_001`. Invalid filename characters are replaced with `_`. |
| **Output layout** | Cards / Sheets | *Cards* = one file per card (PDF doubles: front page 1, back page 2 in one file per person). *Sheets* = imposed print sheets — PDF format only. |

**Missing-photo controls (left, under the output options)**:

- **Include records without photos** — ON by default: every record is
  generated, and a missing photo leaves the image area fully transparent
  (the PSD's demo photo is never printed). Turn it OFF to process only
  records that have a matched photo — the Generate button then shows the
  reduced count. The toggle resets to ON each time you open Step 4.
- **Save missing-photo list (N)** — opens the native save dialog for those
  records (all of your columns) as a UTF-8 CSV that opens directly in Excel, so
  you can collect exactly the missing photos. Disabled while no photos are
  missing.

- Press **Generate N card(s)** to start.

**During generation:**

- A **progress bar** with "current / total", and a live **ETA** ("12s left" /
  "2 min left").
- You can **minimize the window or lock Windows** while it runs: the batch
  keeps going in the background, the taskbar button shows the live progress,
  and Windows is kept awake until the job ends. Come back whenever you like.
- **Pause** suspends the run; it becomes **Resume**.
- The **stop button** cancels; everything rendered so far is discarded.
- **Errors** (if any) appear in a red list with the row number and reason —
  one bad row never stops the others.

**When finished:** one **Save** button appears per file. Each opens the native
Windows "Save as" dialog, pre-filled with the file name and the folder you used
last time, so a job can go straight into its own project folder. After saving,
the panel shows the full path with an **Open folder** button (the file is
selected in Explorer). Inside the export you'll find one file per card (or per
person) named by your pattern — or, in Sheets mode, the imposed sheet PDFs
(`sheet_Print.pdf` for the combined layout, or `sheet_Front_Back.pdf` /
`sheet_Front.pdf` / `sheet_Back.pdf`). Very large sheet jobs are written as
**numbered parts** (`sheet_Print_part1of3.pdf`, `sheet_Print_part2of3.pdf`, …)
that continue the card numbering — each part has its own Save button. Keep them
together: they form one job. Everything you save is also listed under
**Settings → Exports** with its folder.

**Sheet layout (left, Sheets mode only)**

When Output layout = Sheets, the full **Imposition panel** appears under the
output options and the **live preview** renders right beside it (right
column) with real sample cards:

- **Paper** — A4 / A3 / Letter / Legal / Tabloid (11×17) / **Custom**
  (width + height fields appear), plus a **Landscape** checkbox.
- **Unit** — mm, cm, inch or pt (applies to every dimension below).
- **Card width/height** — locked, shown "(from PSD)": the card's true physical
  size is derived from the PSD's pixel dimensions and its declared DPI
  (pixels ÷ DPI × 72 pt). This exact value drives both the layout and the
  image placement, so a card prints at **1:1 — never scaled up or down**, and
  the bleed below extends the edge pixels outwards instead of shrinking or
  growing the artwork. Crop marks sit on the real cut line.
- **Card direction** — Portrait (tall) / Landscape (wide); swaps width/height
  at the true scale.
- **Arrangement** —
  - *Back below its front (one PDF)*: each card's back sits directly under
    its front on the same sheet (row 1 = fronts, row 2 = matching backs…).
    Ideal for cutting stacks; output is a single `sheet_Print.pdf`.
  - *Fronts & backs on separate sheets*: all fronts, then all backs — for
    duplex printers.
- **Bleed / Gap / Margin** — the card's bleed extension, space between cards
  and space around the sheet.
- **Crop marks** — toggle, then **mark length** and **mark offset**; the
  blue lines in the preview are the trim lines.
- **Card numbering** — mode (**Per sheet** / **Continuous** / **None**),
  position on the card (four corners), size, colour, margin, a **prefix**
  (e.g. `#`) and the **start** value. These options number *cards* — there is
  no page/sheet number.
- **Duplex pairing** — mirrors back columns so long-edge duplex printing
  lands each back exactly behind its front (separate-sheets layout).
- A live **fit summary** reads e.g. `2 × 5 = 10 cards per sheet · 4 sheet(s)`,
  or warns "⚠ Cards do not fit on this paper — reduce card size, bleed, gap or
  margin."

**Sheet preview (right column)**

- The preview re-renders instantly with your real cards as any setting
  changes; empty slots are dashed, and the solid blue outline is the trim
  (cut) line.
- **Page navigation** — a thumbnail strip under the preview shows *every*
  sheet of the job; click a thumbnail to jump to it. `‹` / `›` step one page,
  and the number field jumps directly ("Sheet 7 of 24"). Pages beyond the
  sample cards show the same layout with empty slots.
- **Zoom** — `−` / `+` run from 50 % to 300 %; **Fit** returns to 100 %. When
  zoomed in, the page area scrolls.
- **Trim & safe-area proof** — toggling it overlays the trim line (where the
  guillotine cuts, also always drawn in blue) and the **3 mm safe area**
  (dashed magenta — keep text and logos inside it). A small legend below the
  toggle names them and reminds you that the guides are **preview-only**: the
  exported PDF contains the cards, crop marks and numbering, never the blue
  box or the safe-area line.
- The preview and the PDF both show each card at its **trim size** — no bleed
  band is drawn or printed around it. The bleed setting only reserves spacing
  around the trim box, so the canvas is exactly what the cutter keeps, at
  100 % of the card's physical size.

**Card numbering**

Numbering is per **record**: the front and back of one person always carry the
same number, whether they sit one below the other on the same sheet or on
separate front/back sheets. The **start** value is the first number.

- **Per sheet** — every sheet restarts the sequence from **start**. A sheet
  holding five cards prints 1–5; the next sheet prints 1–5 again (a partial
  last sheet simply stops earlier).
- **Continuous** — the sequence runs through the whole job: sheet 1 prints
  1–5, sheet 2 prints 6–10, and split PDF parts keep counting. With `start`
  set to 100 the first card is `#100`.
- **None** — no numbers are printed.

The preview, the PDF and split parts all use the same rule, so paging through
the sheets shows exactly what will print.

### Working across steps

- All step panels **stay loaded** — you can move back and forth without losing
  anything; the step chips show what's reachable.
- Gates: Step 2 needs a design or data; Step 3 needs at least one placeholder;
  Step 4 needs data and placeholders.
- Changing the Excel file re-runs auto-map and validation automatically.
- Imposition settings **persist** between sessions (stored locally), so a
  re-run uses the same sheet layout.
- **Known limitation:** PSD files themselves are not persisted between
  sessions — re-upload them when you return (placeholders and settings are
  remembered).

---

## 5. Documentation, Settings & About

**Documentation** — the in-app guides hub: a quick-start summary of the PSD
Studio workflow plus the full guides rendered right inside the app — this
manual, the troubleshooting guide, the keyboard-shortcut reference, the
developer manual and the changelog. Guides open in place with a back button;
their markdown sources are bundled from the repository's `docs/` folder, so the
whole help centre works offline.

**Settings**

| Section | Setting | Notes |
|---|---|---|
| Appearance | **Color palette** | Classic / Warm Lime / Carbon Teal, each with its own dark and light mode. |
| Appearance | **Dark / Light** tiles | Same as the header toggle; applies instantly and is remembered. |
| Exports | **Recent exports** | The last 12 files you saved, with time, size and folder. **Show** reveals one in Explorer; **Clear list** forgets the list (the files stay on disk). |
| Diagnostics | **Export diagnostics (.zip)** | Bundles the local log, app/Windows/WebView2 versions and a settings snapshot for bug reports. Written where you choose — never uploaded. |
| Diagnostics | **Open log folder** | Opens `%LOCALAPPDATA%\com.idstack.desktop\logs`. |
| Privacy & data | Informational | "No server / Local storage / No account" — nothing to configure. |

**About** — current version chip, "100% Client-Side" badge, the author's
profile (GitHub / Instagram / copy email), featured projects and licence info.

---

## 6. Printing guide

### Getting the best print results

1. **Prefer CMYK PDF** for print shops; JPG (CMYK) works for quick runs.
   Both embed the ICC-corrected conversion — no Photoshop round-trip needed.
2. **Design at print size.** A standard CR80 card is 85.6 × 54 mm. Design the
   PSD at that physical size (e.g. 1011 × 638 px at 300 DPI). The imposition
   panel derives the true card size from your file automatically.
3. **Add bleed in the design** if your printer requires it; set the Bleed
   value in the imposition panel to match (3 mm is typical).
4. **Imposed sheets**: choose the arrangement that matches your process:
   - Cutting by hand → *Back below its front (one PDF)*, crop marks ON.
   - Duplex printer → *Fronts & backs on separate sheets* with **Duplex
     pairing** ON, print long-edge duplex at 100% scale ("Actual size").
5. **Numbering**: use *Card numbering* for sequential card IDs printed on the
   cards — Per sheet restarts on every sheet, Continuous runs through the job.

### Printer dialog checklist

- Paper size = the sheet size you imposed for (A4 etc.).
- Scale = **100% / Actual size** (never "Fit" — it breaks crop marks).
- Duplex = long-edge binding for separate-sheets mode with pairing on.

---

## 7. Privacy & offline use

- **100% local** — parsing, rendering, colour conversion and ZIP packaging all
  happen inside the app on your PC. There is no server, no analytics, no
  account, and no network request at any point.
- **Where your data lives:** Excel rows, photos and rendered cards exist only
  in the running app's memory and in the files you export. Uploaded fonts and
  imposition settings are stored in the app's local storage
  (**IndexedDB/localStorage** in the app's user-data folder) so they survive
  restarts — uninstalling the app, or clearing its data, removes them.
- **Offline:** everything the app needs is bundled in the installer or
  portable `.exe`. There is no first-run download and no cache to warm up, so
  it behaves identically on a network-free machine.
- **Exports** are saved wherever your download/save dialog points; ID Stack
  never uploads them. PSDs must still be re-uploaded per session (they are
  intentionally not persisted).

---

## 8. Reference: supported files & limits

| Item | Supported | Notes |
|---|---|---|
| Designs | Layered `.psd` (RGB or CMYK) | Flattened files rejected; layer rasters + effects + masks are honoured |
| Spreadsheets | `.xlsx`, `.xls`, `.csv` | First sheet only; row 1 must be the header; duplicate column names are de-duplicated automatically |
| Photos | `.jpg .jpeg .png .webp .gif .bmp` | Centre-cropped to the placeholder's aspect |
| Fonts | `.ttf .otf .woff .woff2` | Persisted locally; matched to PSD font names |
| Export | CMYK JPG, CMYK PDF (per card, per person double-sided, or imposed sheets) | Packaged as `id-cards.zip` in your Downloads/save location |
| Naming tokens | `{Row}`, `{Column}`, `{{Column}}` | e.g. `{Name}_{ID}` |
| Sheets | A4/A3/Letter/Legal/Tabloid/custom; mm/cm/in/pt; bleed, gap, margin, crop marks, numbering | Imposition panel |
| Barcodes | EAN-13 (default), Code 128, QR (bwip-js) | Any image layer as placeholder; per-placeholder toggle, colours, exact box size |

### Known limitations

- UI is English-only (multi-language support was removed in v0.3.1).
- One photo is matched per row; per-placeholder photo mapping is not
  available.
- PSD bytes are not persisted between sessions — re-upload per session.

---

*ID Stack is open source (MIT). Downloads, issues and feature requests:
[github.com/theprabir/id-stack-web](https://github.com/theprabir/id-stack-web).*
