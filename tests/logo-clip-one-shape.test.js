'use strict';

// v24207. A logo's clip is one shape. Safari draws a clip made of several
// shapes one shape at a time, and where two meet it leaves a hairline seam
// of the colour behind: the Air Canada Rouge "r" (rouge-r.svg, twelve thin
// rectangles cutting its top right) showed a line through the gate orb in
// Safari since August, never in Chrome. That clip is now one path.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const LOGOS = path.join(__dirname, '..', 'fids-current', 'logos');

function svgs(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) svgs(p, out);
    else if (e.name.endsWith('.svg')) out.push(p);
  }
  return out;
}

test('every clip in a logo is a single shape', () => {
  const bad = [];
  let clips = 0;
  for (const f of svgs(LOGOS, [])) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/<clipPath\b[^>]*>([\s\S]*?)<\/clipPath>/g)) {
      clips++;
      const shapes = m[1].match(/<(rect|path|circle|ellipse|polygon|polyline|use|text)\b/g) || [];
      if (shapes.length > 1) bad.push(path.relative(LOGOS, f) + ' (' + shapes.length + ' shapes)');
    }
  }
  assert.ok(clips > 100, clips + ' clips read');
  assert.deepEqual(bad, []);
});

test('the Rouge r is cut by one path, the same outline as before', () => {
  const s = fs.readFileSync(path.join(LOGOS, 'airlines', 'canadian', 'rouge-r.svg'), 'utf8');
  assert.match(s, /viewBox="7\.5 26\.5 34 38"/);
  assert.match(s, /<clipPath id="rcut"><path d="M6 25H40\.02V32\.6H39\.5V33\.1[^"]*V66H6Z"\/><\/clipPath>/);
  assert.match(s, /<g clip-path="url\(#rcut\)"><path fill="#A21C37" d="M175\.639 51\.236/);
});
