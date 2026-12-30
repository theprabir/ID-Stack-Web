import { describe, it, expect } from 'vitest';
import {
  matchPsdFont,
  matchFontFace,
  normaliseFontName,
  baseFamilyKeyOf,
  isSupportedFontFile,
  resolveFontFamily,
  importFontFiles,
} from '@/services/fontService';

/** Build a minimal sfnt font with real name/OS-2/head metadata for tests. */
function makeFontFile(input: {
  family: string;
  subfamily: string;
  postscript: string;
  weight: number;
  italic?: boolean;
}): ArrayBuffer {
  const names: [number, string][] = [
    [1, input.family],
    [2, input.subfamily],
    [4, `${input.family}${input.subfamily}`],
    [6, input.postscript],
  ];
  const encoded = names.map(([id, value]) => {
    const text = value;
    const bytes = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i += 1) {
      bytes[i * 2] = text.charCodeAt(i) >> 8;
      bytes[i * 2 + 1] = text.charCodeAt(i) & 0xff;
    }
    return { id, bytes };
  });
  const nameLength = 6 + encoded.length * 12 + encoded.reduce((sum, entry) => sum + entry.bytes.length, 0);
  const name = new Uint8Array(nameLength);
  const nameView = new DataView(name.buffer);
  nameView.setUint16(2, encoded.length, false);
  nameView.setUint16(4, 6 + encoded.length * 12, false);
  let stringCursor = 0;
  encoded.forEach((entry, index) => {
    const record = 6 + index * 12;
    nameView.setUint16(record, 3, false);
    nameView.setUint16(record + 2, 1, false);
    nameView.setUint16(record + 4, 0x0409, false);
    nameView.setUint16(record + 6, entry.id, false);
    nameView.setUint16(record + 8, entry.bytes.length, false);
    nameView.setUint16(record + 10, stringCursor, false);
    name.set(entry.bytes, 6 + encoded.length * 12 + stringCursor);
    stringCursor += entry.bytes.length;
  });
  const os2 = new Uint8Array(96);
  const os2View = new DataView(os2.buffer);
  os2View.setUint16(4, input.weight, false);
  os2View.setUint16(6, 5, false);
  os2View.setUint16(62, input.italic ? 1 : (input.weight >= 700 ? 0x20 : 0x40), false);
  const head = new Uint8Array(54);
  new DataView(head.buffer).setUint16(44, input.italic ? 2 : (input.weight >= 700 ? 1 : 0), false);

  const tables: [string, Uint8Array][] = [
    ['OS/2', os2],
    ['head', head],
    ['name', name],
  ];
  const headerSize = 12 + tables.length * 16;
  const total = headerSize + tables.reduce((sum, [, bytes]) => sum + ((bytes.length + 3) & ~3), 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000, false);
  view.setUint16(4, tables.length, false);
  let cursor = headerSize;
  tables.forEach(([tag, bytes], index) => {
    const record = 12 + index * 16;
    for (let i = 0; i < 4; i += 1) out[record + i] = tag.charCodeAt(i);
    view.setUint32(record + 8, cursor, false);
    view.setUint32(record + 12, bytes.length, false);
    out.set(bytes, cursor);
    cursor += (bytes.length + 3) & ~3;
  });
  return out.buffer;
}

describe('fontService — internal font names', () => {
  it('normalises lookup keys without changing display names', () => {
    expect(normaliseFontName('ArialMT')).toBe('arialmt');
    expect(normaliseFontName('Open Sans-Bold')).toBe('opensansbold');
  });

  it('strips style suffixes only for legacy base-key comparisons', () => {
    expect(baseFamilyKeyOf('Arial-BoldMT')).toBe('arial');
    expect(baseFamilyKeyOf('ArialMT')).toBe('arial');
    expect(baseFamilyKeyOf('HelveticaNeue-Light')).toBe('helveticaneue');
  });

  it('accepts supported font extensions and rejects other files', () => {
    expect(isSupportedFontFile(new File([], 'x.ttf'))).toBe(true);
    expect(isSupportedFontFile(new File([], 'x.ttc'))).toBe(true);
    expect(isSupportedFontFile(new File([], 'x.png'))).toBe(false);
    expect(isSupportedFontFile(new File([], 'x.psd'))).toBe(false);
  });
});

describe('fontService — Akruti master family and selected style (v0.7.8)', () => {
  it('resolves family-only PSD names by selected style, never by file name', async () => {
    const regularFile = new File(
      [makeFontFile({ family: 'AkrutiOriBhuban', subfamily: 'Normal', postscript: 'AkrutiOriBhubanNormal', weight: 400 })],
      'AOPBHU_N.TTF'
    );
    const boldFile = new File(
      [makeFontFile({ family: 'AkrutiOriBhuban', subfamily: 'Bold', postscript: 'AkrutiOriBhubanBold', weight: 700 })],
      'AOPBHU_B.TTF'
    );
    const imported = await importFontFiles([regularFile, boldFile]);
    expect(imported).toEqual(['AkrutiOriBhuban Normal', 'AkrutiOriBhuban Bold']);

    const bold = matchFontFace({ postScriptName: 'AkrutiOriBhuban', bold: true });
    expect(bold?.family).toBe('AkrutiOriBhuban');
    expect(bold?.style).toBe('Bold');
    expect(bold?.weight).toBe(700);
    expect(bold?.fileName).toBe('AOPBHU_B.TTF');

    const regular = matchFontFace({ postScriptName: 'AkrutiOriBhuban', bold: false });
    expect(regular?.style).toBe('Normal');
    expect(regular?.weight).toBe(400);

    const exactBold = matchFontFace({ postScriptName: 'AkrutiOriBhubanBold', bold: false });
    expect(exactBold?.style).toBe('Bold');
  });

  it('never shows the file name as the CSS family or falls back by base family', async () => {
    const css = resolveFontFamily('AkrutiOriBhuban', { bold: true });
    expect(css.startsWith('"IDStackFace_')).toBe(true);
    expect(css).not.toContain('AOPBHU');
    expect(matchFontFace({ postScriptName: 'AkrutiMissingFamily' })).toBeNull();
    expect(matchFontFace({ postScriptName: 'ArialNarrow' })).toBeNull();
  });

  it('keeps bundled Arial exact aliases and has no fuzzy fallback', () => {
    expect(matchPsdFont('ArialMT', ['Arial'])).toBe('Arial');
    expect(matchFontFace({ postScriptName: 'Arial-BoldMT' })?.weight).toBe(700);
    expect(resolveFontFamily('HelveticaNeue-Light')).toBe('sans-serif');
    expect(resolveFontFamily(undefined)).toBe('sans-serif');
  });
});
