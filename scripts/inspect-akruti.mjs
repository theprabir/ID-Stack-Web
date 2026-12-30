/**
 * Diagnostic for Akruti font and PSD identity.
 * Usage: node scripts/inspect-akruti.mjs <font-file> [...more fonts]
 * Prints the internal names and style fields of every font file, plus the
 * font records embedded in the sample PSDs.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const agpsd = require('ag-psd');

const NAME_IDS = { 1: 'family', 2: 'subfamily', 4: 'full', 6: 'postscript', 16: 'typoFamily', 17: 'typoSubfamily' };

function readNames(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4);
  let nameOffset = -1;
  let os2Offset = -1;
  let headOffset = -1;
  for (let i = 0; i < count; i += 1) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(
      bytes[rec],
      bytes[rec + 1],
      bytes[rec + 2],
      bytes[rec + 3]
    );
    if (tag === 'name') nameOffset = view.getUint32(rec + 8);
    if (tag === 'OS/2') os2Offset = view.getUint32(rec + 8);
    if (tag === 'head') headOffset = view.getUint32(rec + 8);
  }
  const out = {};
  if (nameOffset >= 0) {
    const records = view.getUint16(nameOffset + 2);
    const stringOffset = nameOffset + view.getUint16(nameOffset + 4);
    for (let i = 0; i < records; i += 1) {
      const rec = nameOffset + 6 + i * 12;
      const platform = view.getUint16(rec);
      const language = view.getUint16(rec + 4);
      const nameId = view.getUint16(rec + 6);
      if (!NAME_IDS[nameId]) continue;
      const length = view.getUint16(rec + 8);
      const offset = view.getUint16(rec + 10);
      const raw = bytes.subarray(stringOffset + offset, stringOffset + offset + length);
      let text;
      if (platform === 0 || platform === 3) {
        text = new TextDecoder('utf-16be').decode(raw);
      } else {
        text = new TextDecoder('latin1').decode(raw);
      }
      const key = NAME_IDS[nameId];
      const label = `${text} (p${platform},l${language})`;
      (out[key] ??= new Set()).add(label);
    }
  }
  for (const key of Object.keys(out)) out[key] = [...out[key]];
  if (os2Offset >= 0) {
    out.usWeightClass = view.getUint16(os2Offset + 4);
    out.usWidthClass = view.getUint16(os2Offset + 6);
    out.fsSelection = `0x${view.getUint16(os2Offset + 62).toString(16)}`;
  }
  if (headOffset >= 0) out.macStyle = `0x${view.getUint16(headOffset + 44).toString(16)}`;
  return out;
}

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  console.log(`\n=== ${basename(file)} (${bytes.length} bytes) ===`);
  try {
    console.log(JSON.stringify(readNames(bytes), null, 2));
  } catch (error) {
    console.log('failed:', error.message);
  }
}

for (const psdPath of ['sample-data/front.psd', 'sample-data/back.psd']) {
  console.log(`\n=== ${psdPath} ===`);
  const buffer = readFileSync(psdPath);
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const psd = agpsd.readPsd(arrayBuffer, {
    skipThumbnail: true,
    skipLinkedFilesData: true,
    skipLayerImageData: true,
    skipCompositeImageData: true,
  });
  const seen = new Map();
  const walk = (layers) => {
    for (const layer of layers ?? []) {
      for (const run of layer.text?.styleRuns ?? []) {
        const font = run.style?.font;
        if (!font) continue;
        const key = `${font.name}|${font.script}|${font.type}|${font.synthetic}`;
        if (!seen.has(key)) seen.set(key, { font, layers: [] });
        seen.get(key).layers.push(layer.name);
      }
      walk(layer.children);
    }
  };
  walk(psd.children);
  for (const entry of seen.values()) {
    console.log(JSON.stringify(entry));
  }
}

const allFontsDir = 'sample-data/AllFonts';
try {
  const hits = [];
  for (const file of readdirSync(allFontsDir)) {
    if (!/\.(ttf|otf)$/i.test(file)) continue;
    try {
      const names = readNames(readFileSync(join(allFontsDir, file)));
      const flat = JSON.stringify(names);
      if (/AkrutiOriBhuban|AOPBHU/i.test(flat) || /^AOPBHU/i.test(file)) {
        hits.push({ file, names });
      }
    } catch {
      // Not a parseable sfnt file.
    }
  }
  console.log('\n=== AkrutiOriBhuban / AOPBHU matches in AllFonts ===');
  for (const hit of hits) console.log(JSON.stringify(hit));
} catch (error) {
  console.log('AllFonts scan failed:', error.message);
}
