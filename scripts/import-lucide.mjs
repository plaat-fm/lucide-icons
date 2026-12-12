// Replace svgs/ with the lucide icon set.
//
// Lucide draws with strokes; an icon font only takes filled outlines. The
// lucide-static package ships its own font with those outlines already made
// (font/lucide.svg), so each glyph is lifted from there, flipped from font
// space (1000 units, y up) into the 24x24 compass template, and written as
// svgs/<name>_<CODEPOINT>.svg, which generate-data.mjs turns into config.json.
//
// usage: node scripts/import-lucide.mjs [path/to/lucide-static]

import fs from 'node:fs';
import path from 'node:path';

import _ from 'lodash';
import SVGPath from 'svgpath';

const pkg = path.resolve(process.argv[2] || 'node_modules/lucide-static');
const svgDir = path.resolve('svgs');

const info = JSON.parse(fs.readFileSync(path.join(pkg, 'font/info.json'), 'utf8'));
const font = fs.readFileSync(path.join(pkg, 'font/lucide.svg'), 'utf8');

const unitsPerEm = Number(font.match(/units-per-em="(\d+)"/)?.[1] ?? 1000);
const ascent = Number(font.match(/ascent="(-?\d+)"/)?.[1] ?? unitsPerEm);
const scale = 24 / unitsPerEm;

// codepoint -> outline
const outlines = new Map();
for (const [, attrs] of font.matchAll(/<glyph\b([^>]*?)\/>/gs)) {
    const unicode = attrs.match(/unicode="&#x([0-9A-Fa-f]+);"/)?.[1];
    const d = attrs.match(/\bd="([^"]*)"/)?.[1];
    if (unicode && d && !outlines.has(unicode.toUpperCase())) {
        outlines.set(unicode.toUpperCase(), d);
    }
}

// Lucide keeps deprecated names as aliases sharing a codepoint. A font maps one
// glyph per codepoint, so every name after the first on a codepoint gets its own
// code in a separate private-use range, allocated in name order.
//
// Some aliases differ only in hyphenation (grid-3x3 / grid-3-x-3) and collapse to
// the same component name in generate-data.mjs; only the shorter name is kept.
const ALIAS_BASE = 0xf1000;
const byComponent = new Map();
for (const name of Object.keys(info)) {
    const component = _.camelCase(name).toLowerCase();
    const kept = byComponent.get(component);
    if (!kept || name.length < kept.length || (name.length === kept.length && name < kept)) {
        byComponent.set(component, name);
    }
}
const seen = new Set();
const entries = [];
const aliases = [];
for (const name of [...byComponent.values()].sort()) {
    const code = info[name].encodedCode.replace(/^\\/, '').toUpperCase();
    const d = outlines.get(code);
    if (!d) {
        console.warn(`skip ${name}: no outline for U+${code}`);
        continue;
    }
    if (seen.has(code)) {
        aliases.push({ name, d });
    } else {
        seen.add(code);
        entries.push({ name, code, d });
    }
}
aliases.forEach((alias, i) => entries.push({ ...alias, code: (ALIAS_BASE + i).toString(16).toUpperCase() }));

const template = (d) =>
    '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">' +
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="24" height="24" viewBox="0 0 24 24">' +
    `<path d="${d}" /></svg>`;

fs.rmSync(svgDir, { recursive: true, force: true });
fs.mkdirSync(svgDir);

for (const { name, code, d } of entries) {
    const path24 = new SVGPath(d)
        .matrix([scale, 0, 0, -scale, 0, ascent * scale])
        .abs()
        .round(3)
        .toString();
    fs.writeFileSync(path.join(svgDir, `${name}_${code}.svg`), template(path24));
}

console.log(`wrote ${entries.length} icons (${aliases.length} aliases) to ${svgDir}`);
