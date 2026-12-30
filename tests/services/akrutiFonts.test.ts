import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFontMetadata } from '@/services/fontMetadata';
import { importFontFiles, matchFontFace } from '@/services/fontService';

const regularPath = 'sample-data/AllFonts/AOPBHU_N.TTF';
const boldPath = 'sample-data/AllFonts/AOPBHU_B.TTF';
const hasAkrutiFiles = existsSync(regularPath) && existsSync(boldPath);

function arrayBufferOf(path: string): ArrayBuffer {
  const data = readFileSync(path);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

describe.skipIf(!hasAkrutiFiles)('real AkrutiOriBhuban font files (optional local fixture)', () => {
  it('reads the real internal names and style flags, not the file names', () => {
    const regular = parseFontMetadata(arrayBufferOf(regularPath));
    const bold = parseFontMetadata(arrayBufferOf(boldPath));
    expect(regular.family).toBe('AkrutiOriBhuban');
    expect(regular.style).toBe('Normal');
    expect(regular.postscriptName).toBe('AkrutiOriBhubanNormal');
    expect(regular.weight).toBe(400);
    expect(bold.family).toBe('AkrutiOriBhuban');
    expect(bold.style).toBe('Bold');
    expect(bold.postscriptName).toBe('AkrutiOriBhubanBold');
    expect(bold.weight).toBe(700);
  });

  it('selects the exact Regular or Bold face from the PSD style', async () => {
    const regularBytes = readFileSync(regularPath);
    const boldBytes = readFileSync(boldPath);
    await importFontFiles([
      new File([new Uint8Array(regularBytes)], 'AOPBHU_N.TTF'),
      new File([new Uint8Array(boldBytes)], 'AOPBHU_B.TTF'),
    ]);
    const bold = matchFontFace({ postScriptName: 'AkrutiOriBhuban', bold: true });
    const regular = matchFontFace({ postScriptName: 'AkrutiOriBhuban', bold: false });
    expect(`${bold?.postscriptName} ${bold?.weight}`).toBe('AkrutiOriBhubanBold 700');
    expect(`${regular?.postscriptName} ${regular?.weight}`).toBe('AkrutiOriBhubanNormal 400');
  });
});
