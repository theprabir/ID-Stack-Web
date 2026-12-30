/**
 * Font file metadata reader (v0.7.8).
 *
 * Reads the OpenType `name`, `OS/2` and `head` tables so the app can talk
 * about the font's REAL identity: family, style, full name, PostScript name
 * and weight. File names are never used as font names.
 */

/** Internal font names and style facts read from a font binary */
export interface ParsedFontMetadata {
  family: string;
  style: string;
  fullName: string;
  postscriptName: string;
  aliases: string[];
  weight: number;
  width: number;
  italic: boolean;
  faceIndex: number;
}

const NAME_LABELS: Record<number, string> = {
  1: 'family',
  2: 'subfamily',
  4: 'full',
  6: 'postscript',
  16: 'typoFamily',
  17: 'typoSubfamily',
};

function tagAt(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function decodeRaw(bytes: Uint8Array, platform: number): string {
  if (platform === 0 || platform === 3) {
    let value = '';
    for (let index = 0; index + 1 < bytes.length; index += 2) {
      value += String.fromCharCode((bytes[index]! << 8) | bytes[index + 1]!);
    }
    return value;
  }
  let value = '';
  for (const byte of bytes) value += String.fromCharCode(byte);
  return value;
}

function faceOffsets(buffer: ArrayBuffer): { offsets: number[]; isCollection: boolean } {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12) throw new Error('Font file is too short.');
  const signature = tagAt(view, 0);
  if (signature === 'ttcf') {
    const count = view.getUint32(8);
    const offsets: number[] = [];
    for (let index = 0; index < count; index += 1) {
      offsets.push(view.getUint32(12 + index * 4));
    }
    return { offsets, isCollection: true };
  }
  return { offsets: [0], isCollection: false };
}

/** Number of faces in a TTF/OTF file or TTC collection */
export function fontFaceCount(buffer: ArrayBuffer): number {
  try {
    return faceOffsets(buffer).offsets.length;
  } catch {
    return 1;
  }
}

/**
 * Read the metadata of one face. For a TTC file, faceIndex selects the face.
 *
 * @param buffer - Font file bytes
 * @param faceIndex - Face index inside a collection (0 for a normal font)
 * @returns Internal names and style facts
 */
export function parseFontMetadata(buffer: ArrayBuffer, faceIndex = 0): ParsedFontMetadata {
  const view = new DataView(buffer);
  const { offsets } = faceOffsets(buffer);
  const base = offsets[faceIndex] ?? offsets[0] ?? 0;
  if (base + 12 > buffer.byteLength) throw new Error('Font face offset is outside the file.');
  const tableCount = view.getUint16(base + 4);
  let nameOffset = -1;
  let os2Offset = -1;
  let headOffset = -1;
  for (let index = 0; index < tableCount; index += 1) {
    const record = base + 12 + index * 16;
    if (record + 16 > buffer.byteLength) break;
    const tag = tagAt(view, record);
    const offset = view.getUint32(record + 8);
    if (tag === 'name') nameOffset = offset;
    else if (tag === 'OS/2') os2Offset = offset;
    else if (tag === 'head') headOffset = offset;
  }

  const names: Record<string, string[]> = {};
  if (nameOffset >= 0 && nameOffset + 6 <= buffer.byteLength) {
    const count = view.getUint16(nameOffset + 2);
    const stringOffset = nameOffset + view.getUint16(nameOffset + 4);
    const seen = new Set<string>();
    // Windows English records are the most reliable. Collect every record as
    // an alias, but prefer platform 3 / language 0x0409 for display.
    const records: { label: string; text: string; score: number }[] = [];
    for (let index = 0; index < count; index += 1) {
      const record = nameOffset + 6 + index * 12;
      if (record + 12 > buffer.byteLength) break;
      const platform = view.getUint16(record);
      const language = view.getUint16(record + 4);
      const nameId = view.getUint16(record + 6);
      const label = NAME_LABELS[nameId];
      if (!label) continue;
      const length = view.getUint16(record + 8);
      const offset = view.getUint16(record + 10);
      const start = stringOffset + offset;
      if (start + length > buffer.byteLength) continue;
      const text = decodeRaw(new Uint8Array(buffer, start, length), platform)
        .replace(/\u0000/g, '')
        .trim();
      if (!text) continue;
      const key = `${label}\u0000${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const score = (platform === 3 && language === 0x0409 ? 100 : platform === 3 ? 80 : platform === 0 ? 60 : 40) + (language === 0 ? 5 : 0);
      records.push({ label, text, score });
    }
    records.sort((left, right) => right.score - left.score);
    for (const record of records) (names[record.label] ??= []).push(record.text);
  }

  const first = (label: string): string => names[label]?.[0] ?? '';
  const family = first('typoFamily') || first('family');
  let style = first('typoSubfamily') || first('subfamily') || 'Regular';
  if (!family) throw new Error('Font has no readable family name.');
  const fullName = first('full') || `${family} ${style}`.trim();
  const postscriptName = first('postscript') || fullName;

  let weight = 0;
  let width = 5;
  let italic = false;
  if (os2Offset >= 0 && os2Offset + 64 <= buffer.byteLength) {
    weight = view.getUint16(os2Offset + 4);
    width = view.getUint16(os2Offset + 6);
    const selection = view.getUint16(os2Offset + 62);
    italic = (selection & 0x0001) !== 0 || (selection & 0x0200) !== 0;
  }
  if (headOffset >= 0 && headOffset + 46 <= buffer.byteLength) {
    const macStyle = view.getUint16(headOffset + 44);
    italic = italic || (macStyle & 0x0002) !== 0;
  }
  if (!weight) {
    if (/black|heavy/i.test(`${style} ${postscriptName}`)) weight = 900;
    else if (/bold/i.test(`${style} ${postscriptName}`)) weight = 700;
    else weight = 400;
  }
  italic = italic || /italic|oblique/i.test(`${style} ${postscriptName}`);
  if (/^(regular|normal|book|roman)$/i.test(style) && weight >= 600) {
    style = weight >= 900 ? 'Black' : weight >= 800 ? 'ExtraBold' : weight >= 600 ? 'Bold' : style;
  }

  const aliases = new Set<string>();
  for (const label of ['family', 'subfamily', 'full', 'postscript', 'typoFamily', 'typoSubfamily']) {
    for (const value of names[label] ?? []) aliases.add(value);
  }
  aliases.add(family);
  aliases.add(`${family} ${style}`);
  aliases.add(`${family}${style}`);

  return {
    family,
    style,
    fullName,
    postscriptName,
    aliases: [...aliases],
    weight,
    width,
    italic,
    faceIndex,
  };
}

/**
 * Extract one face from a TTC collection as a standalone sfnt font. The
 * browser FontFace API cannot select a collection face by index, so the app
 * rebuilds a small table directory that points at the original table bytes.
 *
 * @param buffer - Font file or collection bytes
 * @param faceIndex - Face to extract
 * @returns Standalone face bytes (or the original buffer for a single font)
 */
export function extractFontFace(buffer: ArrayBuffer, faceIndex = 0): ArrayBuffer {
  let parsed: { offsets: number[]; isCollection: boolean };
  try {
    parsed = faceOffsets(buffer);
  } catch {
    return buffer;
  }
  if (!parsed.isCollection) return buffer;
  const base = parsed.offsets[faceIndex] ?? parsed.offsets[0] ?? 0;
  const view = new DataView(buffer);
  if (base + 12 > buffer.byteLength) return buffer;
  const tableCount = view.getUint16(base + 4);
  const headerSize = 12 + tableCount * 16;
  let totalSize = headerSize;
  const tables: { record: number; sourceOffset: number; length: number }[] = [];
  for (let index = 0; index < tableCount; index += 1) {
    const record = base + 12 + index * 16;
    if (record + 16 > buffer.byteLength) break;
    const sourceOffset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    if (sourceOffset + length > buffer.byteLength) continue;
    tables.push({ record, sourceOffset, length });
    totalSize += (length + 3) & ~3;
  }
  const out = new Uint8Array(totalSize);
  const outView = new DataView(out.buffer);
  out.set(new Uint8Array(buffer, base, 12), 0);
  outView.setUint16(4, tables.length, false);
  let cursor = headerSize;
  tables.forEach((table, index) => {
    const destinationRecord = 12 + index * 16;
    out.set(new Uint8Array(buffer, table.record, 16), destinationRecord);
    outView.setUint32(destinationRecord + 8, cursor, false);
    out.set(new Uint8Array(buffer, table.sourceOffset, table.length), cursor);
    cursor += (table.length + 3) & ~3;
  });
  return out.buffer;
}
