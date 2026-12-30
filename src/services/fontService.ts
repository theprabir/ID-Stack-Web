/**
 * Font catalog and face registry (v0.7.8).
 *
 * Every style is a separate FACE (for example AkrutiOriBhuban Normal and
 * AkrutiOriBhuban Bold). PSD font data is matched to an exact installed or
 * uploaded face. A missing face is reported; the app never substitutes a
 * different family or style by guessing.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  saveFontRecord,
  deleteFontRecord,
  listFontRecords,
  type FontRecord,
} from './storageService';
import { logMessage } from './appLog';
import { extractFontFace, parseFontMetadata, type ParsedFontMetadata } from './fontMetadata';
import arimoRegularUrl from '@/assets/fonts/arimo-regular.ttf?url';
import arimoBoldUrl from '@/assets/fonts/arimo-bold.ttf?url';
import arimoItalicUrl from '@/assets/fonts/arimo-italic.ttf?url';
import arimoBoldItalicUrl from '@/assets/fonts/arimo-bolditalic.ttf?url';

const FONT_EXTENSIONS = ['.ttf', '.otf', '.ttc', '.otc', '.woff', '.woff2'];

export type FontSource = 'installed' | 'uploaded' | 'bundled';

/** One selectable font face */
export interface FontFaceDescriptor {
  id: string;
  family: string;
  style: string;
  fullName: string;
  postscriptName: string;
  aliases: string[];
  weight: number;
  width: number;
  italic: boolean;
  source: FontSource;
  filePath?: string;
  faceIndex: number;
  fileName?: string;
}

/** A PSD layer's font request */
export interface PsdFontRequest {
  postScriptName?: string;
  fontWeight?: number;
  bold?: boolean;
  italic?: boolean;
  fauxBold?: boolean;
  fauxItalic?: boolean;
}

/** Result of resolving a PSD font request */
export interface PsdFontMatch {
  face?: FontFaceDescriptor;
  missing?: { requestedName: string; family: string; style: string };
}

interface FontFaceRecord {
  family: string;
  fontFace: FontFace;
  buffer: ArrayBuffer;
  loaded: boolean;
}

interface InstalledFontRecord {
  path: string;
  faceIndex: number;
  family: string;
  style: string;
  fullName: string;
  postscriptName: string;
  weight: number;
  stretch: number;
  italic: boolean;
}

interface BundledFace {
  family: string;
  style: string;
  fullName: string;
  postscriptName: string;
  weight: number;
  italic: boolean;
  url: string;
}

const BUNDLED_FACES: BundledFace[] = [
  { family: 'Arial', style: 'Regular', fullName: 'Arial', postscriptName: 'ArialMT', weight: 400, italic: false, url: arimoRegularUrl },
  { family: 'Arial', style: 'Bold', fullName: 'Arial Bold', postscriptName: 'Arial-BoldMT', weight: 700, italic: false, url: arimoBoldUrl },
  { family: 'Arial', style: 'Italic', fullName: 'Arial Italic', postscriptName: 'Arial-ItalicMT', weight: 400, italic: true, url: arimoItalicUrl },
  { family: 'Arial', style: 'Bold Italic', fullName: 'Arial Bold Italic', postscriptName: 'Arial-BoldItalicMT', weight: 700, italic: true, url: arimoBoldItalicUrl },
];

const descriptors = new Map<string, FontFaceDescriptor>();
const registeredFaces = new Map<string, FontFaceRecord>();
const loadingFaces = new Map<string, Promise<boolean>>();
const uploadedBuffers = new Map<string, ArrayBuffer>();
const bundledUrls = new Map<string, string>();
const listeners = new Set<() => void>();
let installedRecords: InstalledFontRecord[] = [];
let catalogPromise: Promise<void> | null = null;

function notify(): void {
  for (const listener of listeners) listener();
}

/** Subscribe to font catalog/load changes; returns an unsubscribe function */
export function subscribeToFonts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when the file looks like a font we can load */
export function isSupportedFontFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return FONT_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/**
 * Normalise an internal font name for lookup only. Display names keep their
 * original spelling and spacing.
 */
export function normaliseFontName(name: string): string {
  return name.toLowerCase().replace(/[\s\-_.]/g, '');
}

/** Base key retained for compatibility. Strict matching does not use it. */
export function baseFamilyKeyOf(name: string): string {
  return normaliseFontName(
    name
      .replace(/-(Bold|Italic|Oblique|Regular|Light|Medium|Heavy|Black|Thin|Condensed|Extended).*$/i, '')
      .replace(/(Bold|Italic|Oblique|Regular|Light|Medium|Heavy|Black|Thin)$/i, '')
      .replace(/MT$/i, '')
  );
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function cssAliasFor(id: string): string {
  return `IDStackFace_${stableHash(id)}`;
}

function addDescriptor(input: Omit<FontFaceDescriptor, 'aliases' | 'id'> & { id?: string; aliases?: string[] }): FontFaceDescriptor {
  const aliases = new Set<string>(input.aliases ?? []);
  aliases.add(input.family);
  aliases.add(input.fullName);
  aliases.add(input.postscriptName);
  aliases.add(`${input.family} ${input.style}`);
  aliases.add(`${input.family}${input.style}`);
  const id = input.id ?? `${input.source}:${normaliseFontName(input.postscriptName)}:${input.weight}:${input.italic ? 'i' : 'n'}:${input.faceIndex}`;
  const descriptor: FontFaceDescriptor = { ...input, id, aliases: [...aliases].filter(Boolean) };
  descriptors.set(id, descriptor);
  return descriptor;
}

function addBundledDescriptors(): void {
  for (const face of BUNDLED_FACES) {
    const id = `bundled:${normaliseFontName(face.postscriptName)}`;
    if (descriptors.has(id)) continue;
    addDescriptor({
      id,
      family: face.family,
      style: face.style,
      fullName: face.fullName,
      postscriptName: face.postscriptName,
      weight: face.weight,
      width: 5,
      italic: face.italic,
      source: 'bundled',
      faceIndex: 0,
    });
    bundledUrls.set(id, face.url);
  }
}

function descriptorFromInstalled(record: InstalledFontRecord): FontFaceDescriptor {
  const id = `installed:${normaliseFontName(record.path)}:${record.faceIndex}:${normaliseFontName(record.postscriptName || record.fullName)}`;
  return addDescriptor({
    id,
    family: record.family,
    style: record.style || (record.weight >= 600 ? 'Bold' : 'Regular'),
    fullName: record.fullName || `${record.family} ${record.style}`.trim(),
    postscriptName: record.postscriptName || record.fullName || record.family,
    weight: record.weight || 400,
    width: record.stretch || 5,
    italic: record.italic,
    source: 'installed',
    filePath: record.path,
    faceIndex: record.faceIndex,
  });
}

function descriptorFromParsed(
  metadata: ParsedFontMetadata,
  source: 'installed' | 'uploaded',
  options: { path?: string; fileName?: string; id?: string }
): FontFaceDescriptor {
  return addDescriptor({
    id: options.id,
    family: metadata.family,
    style: metadata.style,
    fullName: metadata.fullName,
    postscriptName: metadata.postscriptName,
    aliases: metadata.aliases,
    weight: metadata.weight,
    width: metadata.width,
    italic: metadata.italic,
    source,
    filePath: options.path,
    fileName: options.fileName,
    faceIndex: metadata.faceIndex,
  });
}

/**
 * List every installed face through DirectWrite. This sees system fonts,
 * per-user fonts and TTC faces without copying font bytes.
 */
export async function refreshInstalledFonts(force = false): Promise<void> {
  if (!isTauri()) return;
  if (catalogPromise && !force) return catalogPromise;
  const run = (async (): Promise<void> => {
    try {
      const records = await invoke<InstalledFontRecord[]>('list_installed_fonts');
      installedRecords = Array.isArray(records) ? records : [];
      for (const record of installedRecords) descriptorFromInstalled(record);
      notify();
    } catch (error) {
      logMessage(
        'warn',
        `Installed font catalog unavailable: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  })();
  catalogPromise = run;
  await run;
  if (catalogPromise === run) catalogPromise = null;
}

function sourcePriority(source: FontSource): number {
  return source === 'uploaded' ? 0 : source === 'installed' ? 1 : 2;
}

function styleDistance(face: FontFaceDescriptor, request: PsdFontRequest): number {
  const wantsItalic = request.italic === true || request.fauxItalic === true;
  const wantsBold = request.bold === true || request.fauxBold === true;
  const targetWeight = wantsBold ? 700 : (request.fontWeight ?? 400);
  let score = Math.abs(face.weight - targetWeight);
  if (face.italic !== wantsItalic) score += 1000;
  // A synthetic bold/italic flag means Photoshop emboldened the selected base
  // face; prefer the regular face in that case, not a different Bold face.
  if (request.fauxBold === true && face.weight >= 600) score += 5000;
  if (request.fauxItalic === true && face.italic) score += 5000;
  score += sourcePriority(face.source) * 10;
  return score;
}

function matchByStrictAlias(request: PsdFontRequest): FontFaceDescriptor | null {
  const name = (request.postScriptName ?? '').trim();
  addBundledDescriptors();
  if (!name) return null;
  const target = normaliseFontName(name);
  const candidates = [...descriptors.values()].filter((face) =>
    face.aliases.some((alias) => normaliseFontName(alias) === target)
  );
  if (candidates.length === 0) return null;
  candidates.sort((left, right) => styleDistance(left, request) - styleDistance(right, request));
  const best = candidates[0];
  if (!best) return null;
  // A real selected style must exist as a real face. Do not quietly use the
  // Regular face when the PSD chose Bold, or an upright face when it chose
  // Italic. Synthetic PSD bold/italic is different: it emboldens the selected
  // base face, so the Regular face is correct there.
  if (request.bold === true && request.fauxBold !== true && best.weight < 600) return null;
  if (request.italic === true && request.fauxItalic !== true && !best.italic) return null;
  return best;
}

/**
 * Match a PSD font request to an exact face. Matching uses only internal font
 * names and real style metadata. A family-only PSD name is resolved by the
 * PSD's selected style (bold/italic/weight), never by the file name.
 */
export function matchFontFace(request: PsdFontRequest): FontFaceDescriptor | null {
  return matchByStrictAlias(request);
}

/**
 * PSD-name-only matcher retained for callers that have no style data.
 * It never joins unrelated base families.
 */
export function matchPsdFont(psdName: string, loadedFamiliesList: string[] = []): string | null {
  const face = matchFontFace({ postScriptName: psdName });
  if (face) {
    if (loadedFamiliesList.length === 0) return face.family;
    const exact = loadedFamiliesList.find(
      (family) => normaliseFontName(family) === normaliseFontName(face.family)
    );
    return exact ?? null;
  }
  const target = normaliseFontName(psdName);
  for (const family of loadedFamiliesList) {
    if (normaliseFontName(family) === target) return family;
  }
  return null;
}

/** Resolve a PSD request to a face and make sure its FontFace is loaded. */
export async function ensurePsdFont(request: PsdFontRequest): Promise<PsdFontMatch> {
  let face = matchFontFace(request);
  if (!face && isTauri()) {
    // A font may have been installed after startup. Re-scan before failing.
    await refreshInstalledFonts(true);
    face = matchFontFace(request);
  }
  if (!face) {
    const requestedName = request.postScriptName?.trim() || 'Unknown font';
    return {
      missing: {
        requestedName,
        family: requestedName,
        style: request.bold || request.fauxBold ? 'Bold' : request.italic || request.fauxItalic ? 'Italic' : 'Regular',
      },
    };
  }
  const loaded = await loadFace(face);
  if (!loaded) {
    return {
      missing: {
        requestedName: request.postScriptName?.trim() || face.fullName,
        family: face.family,
        style: face.style,
      },
    };
  }
  return { face };
}

async function fetchFontBuffer(descriptor: FontFaceDescriptor): Promise<ArrayBuffer | null> {
  const uploaded = uploadedBuffers.get(descriptor.id);
  if (uploaded) return uploaded;
  if (descriptor.source === 'bundled') {
    const url = bundledUrls.get(descriptor.id);
    if (!url) return null;
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.arrayBuffer()) as ArrayBuffer;
  }
  if (descriptor.source === 'installed' && descriptor.filePath) {
    const bytes = await invoke<ArrayBuffer | Uint8Array | number[]>('read_installed_font', {
      path: descriptor.filePath,
    });
    if (bytes instanceof ArrayBuffer) return bytes;
    const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    return array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength) as ArrayBuffer;
  }
  return null;
}

async function loadFace(descriptor: FontFaceDescriptor): Promise<boolean> {
  const existing = registeredFaces.get(descriptor.id);
  if (existing?.loaded) return true;
  const pending = loadingFaces.get(descriptor.id);
  if (pending) return pending;
  const task = (async (): Promise<boolean> => {
    try {
      // Unit-test / server environments have no FontFace API. The face is
      // still resolvable so layout logic can be tested without a browser.
      if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
        registeredFaces.set(descriptor.id, {
          family: descriptor.family,
          fontFace: {} as FontFace,
          buffer: new ArrayBuffer(0),
          loaded: true,
        });
        notify();
        return true;
      }
      const fileBuffer = await fetchFontBuffer(descriptor);
      if (!fileBuffer) return false;
      const faceBuffer = extractFontFace(fileBuffer, descriptor.faceIndex);
      const alias = cssAliasFor(descriptor.id);
      const fontFace = new FontFace(alias, faceBuffer, {
        weight: String(descriptor.weight),
        style: descriptor.italic ? 'italic' : 'normal',
      });
      const loadedFace = await fontFace.load();
      document.fonts.add(loadedFace);
      registeredFaces.set(descriptor.id, {
        family: descriptor.family,
        fontFace: loadedFace,
        buffer: fileBuffer,
        loaded: true,
      });
      notify();
      return true;
    } catch (error) {
      logMessage(
        'warn',
        `Font face "${descriptor.family} ${descriptor.style}" failed to load: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return false;
    } finally {
      loadingFaces.delete(descriptor.id);
    }
  })();
  loadingFaces.set(descriptor.id, task);
  return task;
}

/** Import font files as uploaded fallback faces. Names come from the file. */
export async function importFontFiles(files: FileList | File[]): Promise<string[]> {
  const imported: string[] = [];
  for (const file of Array.from(files)) {
    if (!isSupportedFontFile(file)) continue;
    try {
      const buffer = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.woff') || lower.endsWith('.woff2')) {
        logMessage('warn', `Uploaded WOFF font "${file.name}" cannot be read for metadata; use TTF/OTF.`);
        continue;
      }
      const faceCount = Math.max(1, (() => {
        try {
          return new DataView(buffer).getUint32(8) && String.fromCharCode(...new Uint8Array(buffer, 0, 4)) === 'ttcf'
            ? new DataView(buffer).getUint32(8)
            : 1;
        } catch {
          return 1;
        }
      })());
      for (let faceIndex = 0; faceIndex < faceCount; faceIndex += 1) {
        const metadata = parseFontMetadata(buffer, faceIndex);
        const descriptor = descriptorFromParsed(metadata, 'uploaded', {
          fileName: file.name,
          id: `uploaded:${normaliseFontName(metadata.postscriptName)}:${metadata.weight}:${metadata.italic ? 'i' : 'n'}:${faceIndex}`,
        });
        uploadedBuffers.set(descriptor.id, buffer);
        const valid = await loadFace(descriptor);
        if (!valid) continue;
        try {
          await saveFontRecord({ name: descriptor.id, fileName: file.name, buffer, addedDate: new Date().toISOString() });
        } catch {
          logMessage('warn', `Font "${descriptor.family}" is available for this session but was not saved.`);
        }
        imported.push(`${descriptor.family} ${descriptor.style}`.trim());
      }
    } catch (error) {
      logMessage('warn', `Skipped font "${file.name}": ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  notify();
  return imported;
}

/** Canonical loaded family names (used by hooks and legacy callers) */
export function listLoadedFontFamilies(): string[] {
  const families = new Set<string>();
  for (const descriptor of descriptors.values()) {
    if (registeredFaces.get(descriptor.id)?.loaded) families.add(descriptor.family);
  }
  return [...families].sort((left, right) => left.localeCompare(right));
}

/** Catalog grouped by font family for the Font Manager panel */
export interface CatalogFamily {
  family: string;
  faces: { style: string; weight: number; italic: boolean; source: FontSource; loaded: boolean }[];
}
export function listCatalogFamilies(): CatalogFamily[] {
  const grouped = new Map<string, CatalogFamily>();
  for (const descriptor of descriptors.values()) {
    const key = descriptor.family.toLowerCase();
    const existing = grouped.get(key) ?? { family: descriptor.family, faces: [] };
    if (!existing.faces.some((face) => face.style === descriptor.style && face.weight === descriptor.weight && face.italic === descriptor.italic)) {
      existing.faces.push({
        style: descriptor.style,
        weight: descriptor.weight,
        italic: descriptor.italic,
        source: descriptor.source,
        loaded: registeredFaces.get(descriptor.id)?.loaded === true,
      });
    }
    // Prefer a non-bundled display spelling when the same family is installed.
    if (descriptor.source !== 'bundled') existing.family = descriptor.family;
    grouped.set(key, existing);
  }
  return [...grouped.values()].sort((left, right) => left.family.localeCompare(right.family));
}

/** Look up the loaded record for one exact face descriptor */
export function getFontRecord(faceId: string): FontFaceRecord | undefined {
  return registeredFaces.get(faceId);
}

/** Resolve one descriptor by its CSS alias (registry internal). */
export function faceWeightForCss(cssFamily: string): number | undefined {
  const alias = cssFamily.split(',')[0]?.trim().replace(/^["']|["']$/g, '');
  if (!alias) return undefined;
  for (const descriptor of descriptors.values()) {
    if (cssAliasFor(descriptor.id) === alias) return descriptor.weight;
  }
  return undefined;
}

/** Remove an uploaded font face from memory and persistent storage */
export async function removeFont(value: string): Promise<void> {
  for (const descriptor of [...descriptors.values()]) {
    if (descriptor.source !== 'uploaded') continue;
    if (descriptor.id !== value && descriptor.family !== value) continue;
    const record = registeredFaces.get(descriptor.id);
    if (record) document.fonts.delete(record.fontFace);
    registeredFaces.delete(descriptor.id);
    uploadedBuffers.delete(descriptor.id);
    descriptors.delete(descriptor.id);
    try {
      await deleteFontRecord(descriptor.id);
    } catch {
      // The in-session removal already happened.
    }
  }
  notify();
}

/** Restore uploaded fonts and bundled Arial-metric faces. */
export async function restoreFontsFromStorage(): Promise<string[]> {
  addBundledDescriptors();
  let records: FontRecord[] = [];
  try {
    records = await listFontRecords();
  } catch {
    records = [];
  }
  for (const record of records) {
    try {
      const lower = record.fileName.toLowerCase();
      if (lower.endsWith('.woff') || lower.endsWith('.woff2')) continue;
      const metadata = parseFontMetadata(record.buffer, 0);
      const descriptor = descriptorFromParsed(metadata, 'uploaded', {
        fileName: record.fileName,
        id: `uploaded:${normaliseFontName(metadata.postscriptName)}:${metadata.weight}:${metadata.italic ? 'i' : 'n'}:0`,
      });
      uploadedBuffers.set(descriptor.id, record.buffer);
      // v0.7.8 migrates old records keyed by file stem/family to the exact
      // face id. Without this, a removed upload could return on next launch
      // under its old key.
      if (record.name !== descriptor.id) {
        try {
          await saveFontRecord({ ...record, name: descriptor.id });
          await deleteFontRecord(record.name);
        } catch {
          // Migration is best-effort; the font still works this session.
        }
      }
    } catch {
      // A corrupt/old record is skipped; installed fonts remain available.
    }
  }
  await ensureBundledFonts();
  notify();
  return listLoadedFontFamilies();
}

/** Register the bundled Arial-compatible faces lazily as they are needed. */
export async function ensureBundledFonts(): Promise<void> {
  addBundledDescriptors();
  // Load the four faces so Arial-only designs work before first paint.
  for (const descriptor of descriptors.values()) {
    if (descriptor.source === 'bundled') await loadFace(descriptor);
  }
  notify();
}

/** Resolve a PSD font name (and optional style request) to a CSS family. */
export function resolveFontFamily(psdFontName: string | undefined, request?: PsdFontRequest): string {
  if (!psdFontName) return 'sans-serif';
  const face = matchFontFace({ ...(request ?? {}), postScriptName: psdFontName });
  if (!face) return 'sans-serif';
  return `"${cssAliasFor(face.id)}"`;
}

/** Resolve an exact face object to its registered CSS alias. */
export function cssFamilyForFace(face: FontFaceDescriptor): string {
  return `"${cssAliasFor(face.id)}"`;
}

/** True when the exact face is loaded and safe to paint */
export function fontGuard(cssFamily: string): boolean {
  const alias = cssFamily.split(',')[0]?.trim().replace(/^["']|["']$/g, '');
  if (!alias) return true;
  for (const descriptor of descriptors.values()) {
    if (cssAliasFor(descriptor.id) !== alias) continue;
    return registeredFaces.get(descriptor.id)?.loaded === true;
  }
  // A generic browser family (sans-serif) is not our managed face.
  return true;
}

/** Wait for a registered face by CSS alias */
export async function waitForFontLoading(_family: string, _timeoutMs = 5000): Promise<boolean> {
  return fontGuard(_family);
}

/** Build the CSS font shorthand for a run. */
export function exactFontCss(
  bold: boolean,
  italic: boolean,
  sizePx: number,
  family: string,
  weight?: number
): string {
  const style = italic ? 'italic ' : '';
  const resolvedWeight = weight ?? (bold ? 700 : 400);
  return `${style}${resolvedWeight} ${sizePx}px ${family}`;
}

/** Load the exact faces referenced by PSD text layers. */
export async function preloadDesignFonts(
  requests: { layerName: string; request: PsdFontRequest }[]
): Promise<{ layerName: string; requestedName: string; family: string; style: string }[]> {
  const missing: { layerName: string; requestedName: string; family: string; style: string }[] = [];
  for (const entry of requests) {
    const match = await ensurePsdFont(entry.request);
    if (match.missing) {
      missing.push({ layerName: entry.layerName, ...match.missing });
    }
  }
  return missing;
}

/** Legacy preload wrapper: exact aliases only, no fuzzy family matching. */
export async function preloadFontsForText(
  postScriptNames: (string | undefined)[],
  sizesPx: number[] = [16],
  boldItalicVariants: Array<{ bold: boolean; italic: boolean }> = [
    { bold: false, italic: false },
    { bold: true, italic: false },
  ]
): Promise<string[]> {
  const missing: string[] = [];
  void sizesPx;
  for (const name of [...new Set(postScriptNames.filter((value): value is string => Boolean(value)))]) {
    let found = false;
    for (const variant of boldItalicVariants) {
      const match = await ensurePsdFont({ postScriptName: name, ...variant });
      if (match.face) found = true;
    }
    if (!found) missing.push(name);
  }
  return missing;
}

/** Compatibility shim: font names are read from real bytes at registration. */
export function registerPostScriptAlias(_family: string, _buffer: ArrayBuffer): void {
  // v0.7.8 indexes aliases from the font's name table when it is loaded.
}

/** Bootstrap: uploaded fallback faces, bundled Arial faces and installed catalog. */
export async function bootstrapFonts(): Promise<void> {
  await restoreFontsFromStorage();
  await refreshInstalledFonts();
}

/** Diagnostic catalog count (used by the Font Manager status line) */
export function installedFontCount(): number {
  return installedRecords.length;
}
