#!/usr/bin/env node
'use strict';
// ━━ THE WINTER SNOW FLAKES (stand-in art) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//
// Draws the snowflake panels of the Christmas "winter snow" look
// (fids-current/holidays/christmas/) as plain SVG: six-fold dendrite flakes
// of mixed sizes, scattered over one tile that repeats seamlessly both ways,
// in two colourings:
//   snowflakes-ice.svg   ice white, on the dark blue silk banner and the
//                        baggage band
//   snowflakes-blue.svg  winter blue, on the light gate band
// Each flake is drawn from its own six arms (a main arm with side branches
// at 60 degrees, plates or tips), so the art is our own drawing, made by
// this script, with no traced or copied artwork. The same seed always gives
// the same files. It is stand-in art: replaced one-for-one by the licensed
// file under the same names (docs/licenses/holiday-snowflakes.md).
//
//   node scripts/holiday/snowflakes.js          writes both files
//   node scripts/holiday/snowflakes.js --check  exits 1 if either differs

const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', '..', 'fids-current', 'holidays', 'christmas');
// one tile, in SVG units; the page draws it at 640px wide on a 1080p board
const TW = 640, TH = 200;

// a small seeded random (mulberry32), so the files never change by themselves
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (v) => Math.round(v * 10) / 10;

// ── the flakes: one arm each, drawn pointing up from the centre (0,0) on a
// radius of 50, then turned six times ──────────────────────────────────────
// an arm as a list of strokes (polylines) and plates (filled polygons)
function arm(kind) {
  const S = [], P = [];
  const side = (y, len, ang) => {
    const a = (ang || 60) * Math.PI / 180;
    S.push([[0, -y], [-Math.sin(a) * len, -y - Math.cos(a) * len]]);
    S.push([[0, -y], [Math.sin(a) * len, -y - Math.cos(a) * len]]);
  };
  if (kind === 'dendrite') {
    // a long arm with three pairs of branches, the inner ones longest
    S.push([[0, 0], [0, -50]]);
    side(15, 17); side(27, 14); side(38, 9);
    side(46, 4.5);
  } else if (kind === 'fern') {
    // close, short branches all along the arm, and a forked tip
    S.push([[0, 0], [0, -50]]);
    for (let y = 10; y <= 42; y += 6.5) side(y, 11 - (y - 10) * 0.2, 55);
    side(50, 5, 35);
  } else if (kind === 'plate') {
    // a hexagonal centre plate, a short arm and a small plate at the tip
    S.push([[0, -12], [0, -50]]);
    side(24, 10); side(34, 7);
    P.push([[0, -42], [4.2, -46], [0, -52], [-4.2, -46]]);
  } else if (kind === 'star') {
    // a plain arm with an arrow tip and one pair of long branches
    S.push([[0, 0], [0, -50]]);
    side(22, 15, 50);
    S.push([[-6, -40], [0, -50], [6, -40]]);
  } else if (kind === 'sector') {
    // a broad sector plate along the arm, with a spine
    P.push([[0, -6], [7, -22], [5, -34], [0, -46], [-5, -34], [-7, -22]]);
    S.push([[0, -4], [0, -50]]);
  } else {
    // 'twig': short arm with one pair of branches (the small flakes)
    S.push([[0, 0], [0, -50]]);
    side(26, 16);
  }
  return { S, P };
}
function flakeDef(id, kind) {
  const { S, P } = arm(kind);
  let d = '';
  for (const s of S) d += 'M' + s.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L');
  let pd = '';
  for (const p of P) pd += 'M' + p.map((q) => r1(q[0]) + ' ' + r1(q[1])).join('L') + 'Z';
  const sw = kind === 'twig' ? 5 : kind === 'fern' ? 3.2 : 3.8;
  // one arm, then the same arm turned five more times about the centre
  let g = '<g id="' + id + 'a"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/>'
    + (pd ? '<path d="' + pd + '" fill="currentColor"/>' : '') + '</g>';
  for (let k = 1; k < 6; k++) g += '<use href="#' + id + 'a" transform="rotate(' + k * 60 + ')"/>';
  if (kind === 'plate') g += '<path d="M0 -13L11.3 -6.5L11.3 6.5L0 13L-11.3 6.5L-11.3 -6.5Z" fill="none" stroke="currentColor" stroke-width="3"/>';
  else if (kind !== 'sector') g += '<circle r="' + (kind === 'twig' ? 6 : 4.5) + '" fill="currentColor"/>';
  return '<g id="' + id + '">' + g + '</g>';
}

// ── the scatter: big, medium and small flakes and fine snow, placed by a
// dart throw that keeps flakes from touching, repeated across the tile's
// edges so it tiles with no seam ───────────────────────────────────────────
const KINDS = ['dendrite', 'fern', 'plate', 'star', 'sector', 'twig'];
function scatter(seed) {
  const rand = rng(seed);
  const placed = [];
  const want = [
    // [count, size range in px across, kinds]
    [15, [44, 66], ['dendrite', 'fern', 'plate', 'dendrite', 'sector', 'fern', 'star']],
    [18, [22, 34], KINDS],
    [26, [10, 17], ['twig', 'star', 'dendrite', 'twig', 'plate']],
  ];
  for (const [n, [lo, hi], kinds] of want) {
    let made = 0, tries = 0;
    while (made < n && tries < 4000) {
      tries++;
      const s = lo + rand() * (hi - lo), x = rand() * TW, y = rand() * TH;
      let ok = true;
      for (const q of placed) {
        // the shortest distance on the repeating tile
        let dx = Math.abs(q.x - x), dy = Math.abs(q.y - y);
        dx = Math.min(dx, TW - dx); dy = Math.min(dy, TH - dy);
        if (Math.hypot(dx, dy) < (q.s + s) / 2 + 3) { ok = false; break; }
      }
      if (!ok) continue;
      placed.push({ x, y, s, k: kinds[made % kinds.length], rot: Math.round(rand() * 60) });
      made++;
    }
  }
  // fine snow: small dots in the gaps
  const dots = [];
  let tries = 0;
  while (dots.length < 60 && tries < 6000) {
    tries++;
    const x = rand() * TW, y = rand() * TH, rr = 0.9 + rand() * 1.6;
    let ok = true;
    for (const q of placed) {
      let dx = Math.abs(q.x - x), dy = Math.abs(q.y - y);
      dx = Math.min(dx, TW - dx); dy = Math.min(dy, TH - dy);
      if (Math.hypot(dx, dy) < q.s / 2 + 4) { ok = false; break; }
    }
    if (ok) dots.push({ x, y, w: rr < 1.5 ? 2 : rr < 2.1 ? 3 : 4 });
  }
  return { placed, dots };
}
// every copy of a flake that shows inside the tile (itself, and its copies
// one tile away across each edge it crosses)
function copies(x, y, half) {
  const out = [];
  for (const ox of [-TW, 0, TW]) for (const oy of [-TH, 0, TH]) {
    const cx = x + ox, cy = y + oy;
    if (cx + half < 0 || cx - half > TW || cy + half < 0 || cy - half > TH) continue;
    out.push([cx, cy]);
  }
  return out;
}

function svg(colours, note) {
  const { placed, dots } = scatter(20261201);
  let defs = '';
  for (const k of KINDS) defs += flakeDef('f' + k[0] + k[1], k);
  // three sizes, three shades: the big flakes brightest
  const groups = [[], [], []];
  for (const f of placed) {
    const id = 'f' + f.k[0] + f.k[1], lv = f.s >= 40 ? 0 : f.s >= 22 ? 1 : 2, k = f.s / 112;
    for (const [cx, cy] of copies(f.x, f.y, f.s * 0.56)) {
      groups[lv].push('<use href="#' + id + '" transform="translate(' + r1(cx) + ' ' + r1(cy) + ')rotate(' + f.rot + ')scale(' + k.toFixed(3) + ')"/>');
    }
  }
  const OP = ['.96', '.86', '.74'];
  let body = '';
  for (let i = 0; i < 3; i++) body += '<g color="' + colours[i] + '" opacity="' + OP[i] + '">' + groups[i].join('') + '</g>';
  // fine snow: round dots, drawn as zero-length strokes in three widths
  const dw = { 2: '', 3: '', 4: '' };
  for (const d of dots) for (const [cx, cy] of copies(d.x, d.y, d.w)) dw[d.w] += 'M' + r1(cx) + ' ' + r1(cy) + 'h0';
  for (const w of [2, 3, 4]) if (dw[w]) body += '<path d="' + dw[w] + '" stroke="' + colours[2] + '" stroke-width="' + w + '" stroke-linecap="round" opacity="' + (w === 2 ? '.8' : '.6') + '"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + TW + ' ' + TH + '" width="' + TW + '" height="' + TH + '">'
    + '<!-- STAND-IN ART, drawn for the boards by scripts/holiday/snowflakes.js: ' + note + ' Replaced one-for-one by the licensed file of the same name (docs/licenses/holiday-snowflakes.md). -->'
    + '<defs>' + defs + '</defs>' + body + '</svg>\n';
}

const FILES = {
  // large, medium, small flakes and the fine snow
  'snowflakes-ice.svg': svg(['#E1F0FF', '#F4FAFF', '#CFE4FA'], 'ice-white snowflakes, the silk banner and the baggage band.'),
  'snowflakes-blue.svg': svg(['#4682BE', '#5B93CB', '#3A72AC'], 'winter-blue snowflakes, the gate band.'),
};

const check = process.argv.includes('--check');
let bad = 0;
for (const [f, text] of Object.entries(FILES)) {
  const p = path.join(OUT, f);
  if (check) {
    const cur = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    if (cur !== text) { console.log('differs: ' + f); bad++; }
  } else {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(p, text);
    console.log(f + ' ' + text.length + ' bytes');
  }
}
process.exit(bad ? 1 : 0);
