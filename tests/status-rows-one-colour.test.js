'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24198 — EVERY ROW OF ONE STATUS IS ONE COLOUR.
//
// The rows of the departures and arrivals boards alternate two shades (the
// zebra), and the same alternation was laid on the status rows: measured on
// the Moncton board at 1920x1080, two delayed rows were rgb(237,187,0) and
// rgb(249,212,76), two yellows for one status, which read on the board as a
// glitch. Cancelled rows alternated two reds (#A50D24, #D42341), diverted
// rows two more (#A61B2B, #DA3544), and the bags board striped its delayed
// and cancelled rows the same way. Now every row of one status is one colour,
// in every theme, light board or dark, at every airport and screen size; the
// plain rows keep their zebra; and two status rows side by side are told
// apart by the line every row carries (the inset line under each cell).
//
// HOW IT IS HELD. Nothing here can render a board, so the test stands up the
// rows render() writes (fids-core.js) and the bags rows of the belt board,
// and runs them through the cascade of every stylesheet the page loads, in
// the page's own order: a small CSS reader below (selectors, specificity,
// !important, @media), enough of the selector language for these sheets,
// and it fails loudly on a pseudo-class it does not know. For every state
// the sheets can tell apart (each theme they name, light board or not, the
// airports they name, a holiday, day or night) and every screen size their
// @media rules split on, the winning background and row line of a status row
// at an odd place must be the one it has at an even place.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FC = path.resolve(__dirname, '..', 'fids-current');
const read = (p) => fs.readFileSync(path.join(FC, p), 'utf8');
const CORE = read('js/fids-core.js');
const V2 = read('js/fids-v2.js');

// ── 1. A SMALL CSS READER ──────────────────────────────────────────────────

// the next of `stops` at the top level (outside strings and brackets)
function scanTo(s, i, to, stops) {
  let q = null, depth = 0;
  for (; i < to; i++) {
    const c = s[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (depth <= 0 && stops.includes(c)) return i;
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
  }
  return to;
}
function closeOf(s, open, to) {
  let q = null, depth = 0;
  for (let i = open; i < to; i++) {
    const c = s[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return to;
}
// every style rule of a sheet, in order: { src, line, order, sel, decls, media }
function sheetRules(text, src, out) {
  const s = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const nl = [0];
  for (let k = 0; k < s.length; k++) if (s[k] === '\n') nl.push(k + 1);
  const lineAt = (at) => {
    let lo = 0, hi = nl.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (nl[mid] <= at) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
  (function block(from, to, media) {
    let i = from;
    while (i < to) {
      const j = scanTo(s, i, to, '{;}');
      if (j >= to) break;
      const pre = s.slice(i, j).trim();
      if (s[j] !== '{') { i = j + 1; continue; }
      const close = closeOf(s, j, to);
      if (pre[0] === '@') {
        const name = (/^@([\w-]+)/.exec(pre) || [])[1] || '';
        if (name === 'media') block(j + 1, close, media.concat([pre.slice(6).trim()]));
        else if (name === 'supports' || name === 'layer') block(j + 1, close, media);
        // @keyframes, @font-face, @property, @page: no rules for elements
      } else if (pre) {
        out.push({ src, line: lineAt(i + s.slice(i, j).search(/\S/)), order: out.length, sel: pre, decls: declsOf(s.slice(j + 1, close)), media });
      }
      i = close + 1;
    }
  })(0, s.length, []);
  return out;
}
function declsOf(body) {
  const out = [];
  for (let i = 0; i < body.length;) {
    const j = scanTo(body, i, body.length, ';');
    const d = body.slice(i, j), k = d.indexOf(':');
    if (k > 0) {
      let v = d.slice(k + 1).trim();
      const imp = /!\s*important\s*$/i.test(v);
      if (imp) v = v.replace(/!\s*important\s*$/i, '').trim();
      out.push({ p: d.slice(0, k).trim().toLowerCase(), v, imp });
    }
    i = j + 1;
  }
  return out;
}

// @media at one screen size. A feature this does not know is false, and is
// listed (MEDIA_UNKNOWN) so the test can say so.
const MEDIA_UNKNOWN = new Set();
function mediaOk(list, vp) {
  return list.every((q) => q.split(',').some((one) => queryOk(one.trim().toLowerCase(), vp)));
}
function queryOk(t, vp) {
  let neg = false;
  if (/^not\s/.test(t)) { neg = true; t = t.slice(4); }
  t = t.replace(/^only\s+/, '');
  let ok = true;
  const type = /^([a-z]+)\b/.exec(t);
  if (type && type[1] !== 'and' && !['all', 'screen'].includes(type[1])) ok = false;
  for (const m of t.matchAll(/\(\s*([a-z-]+)\s*(?::\s*([^)]+))?\)/g)) {
    const f = m[1], v = (m[2] || '').trim();
    const px = (x) => (/em$/.test(x) ? parseFloat(x) * 16 : parseFloat(x));
    const ratio = (x) => { const r = x.split('/').map(Number); return r[0] / (r[1] || 1); };
    let r;
    switch (f) {
      case 'min-width': r = vp.w >= px(v); break;
      case 'max-width': r = vp.w <= px(v); break;
      case 'min-height': r = vp.h >= px(v); break;
      case 'max-height': r = vp.h <= px(v); break;
      case 'orientation': r = (v === 'portrait') === (vp.h > vp.w); break;
      case 'min-aspect-ratio': r = vp.w / vp.h >= ratio(v); break;
      case 'max-aspect-ratio': r = vp.w / vp.h <= ratio(v); break;
      // a board is a screen with no touch and no reduced motion
      case 'hover': case 'any-hover': r = v === 'hover'; break;
      case 'pointer': case 'any-pointer': r = v === 'fine'; break;
      case 'prefers-reduced-motion': r = v === 'no-preference'; break;
      case 'prefers-color-scheme': r = v === 'light'; break;
      default: r = false; MEDIA_UNKNOWN.add(f);
    }
    if (!r) ok = false;
  }
  return neg ? !ok : ok;
}

// selectors: a complex selector is [{ comb, c }], comb the combinator before
// its compound (null for the first); a compound is { tag, id, cls, attrs,
// ps (pseudo-classes), pe (a pseudo-element: never the element itself) }.
// Compounds are shared by their text, so each is matched once per element.
const IDENT = /^-?(?:[_a-zA-Z -￿]|\\.)(?:[-_a-zA-Z0-9 -￿]|\\.)*/;
const unesc = (x) => x.replace(/\\(.)/g, '$1');
const COMPOUNDS = new Map();
function splitTop(s) {
  const out = [];
  let depth = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i] || ''; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const ELEMENT_PSEUDO = ['before', 'after', 'first-line', 'first-letter', 'selection', 'placeholder', 'marker', 'backdrop'];
function parseComplex(text, relative) {
  const parts = [];
  let s = text.trim(), comb = null, c = null, i = 0, at = 0;
  if (relative) {
    const m = /^([>+~])\s*/.exec(s);
    comb = m ? m[1] : ' ';
    if (m) s = s.slice(m[0].length);
  }
  const flush = () => {
    if (!c) return;
    const key = s.slice(at, i).trim();
    if (COMPOUNDS.has(key)) c = COMPOUNDS.get(key); else COMPOUNDS.set(key, c);
    parts.push({ comb, c });
    c = null; comb = null;
  };
  while (i < s.length) {
    const ch = s[i];
    if (/[\s>+~]/.test(ch)) {
      let j = i, k = null;
      while (j < s.length && /[\s>+~]/.test(s[j])) { if (!/\s/.test(s[j])) k = s[j]; j++; }
      flush();
      comb = k || ' ';
      i = j;
      continue;
    }
    if (!c) { c = { tag: null, id: null, cls: [], attrs: [], ps: [], pe: false }; at = i; }
    if (ch === '*') { c.tag = '*'; i++; continue; }
    if (ch === '#' || ch === '.') {
      const m = IDENT.exec(s.slice(i + 1));
      if (!m) return null;
      if (ch === '#') c.id = unesc(m[0]); else c.cls.push(unesc(m[0]));
      i += 1 + m[0].length;
      continue;
    }
    if (ch === '[') {
      const j = scanTo(s, i + 1, s.length, ']');
      const a = /^\s*([-\w]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))\s*([iIsS])?)?\s*$/.exec(s.slice(i + 1, j));
      if (!a) return null;
      c.attrs.push({ n: a[1].toLowerCase(), op: a[2] || null, v: a[3] != null ? a[3] : a[4] != null ? a[4] : a[5], i: /i/i.test(a[6] || '') });
      i = j + 1;
      continue;
    }
    if (ch === ':') {
      const pe = s[i + 1] === ':';
      const m = IDENT.exec(s.slice(i + (pe ? 2 : 1)));
      if (!m) return null;
      const name = m[0].toLowerCase();
      i += (pe ? 2 : 1) + m[0].length;
      let arg = null;
      if (s[i] === '(') {
        const j = scanTo(s, i + 1, s.length, ')');
        arg = s.slice(i + 1, j);
        i = j + 1;
      }
      if (pe || ELEMENT_PSEUDO.includes(name)) { c.pe = true; continue; }
      const p = { n: name };
      if (['not', 'is', 'where', 'matches', '-webkit-any', 'any', 'has'].includes(name)) {
        p.list = splitTop(arg || '').map((x) => parseComplex(x, name === 'has'));
        if (!p.list.length || p.list.some((x) => !x)) return null;
      } else if (/^nth-/.test(name)) {
        const mm = /^\s*(even|odd|[-+]?\d*n(?:\s*[-+]\s*\d+)?|[-+]?\d+)\s*(?:of\s+(.+))?$/i.exec(arg || '');
        if (!mm) return null;
        p.ab = anb(mm[1]);
        if (mm[2]) { p.of = splitTop(mm[2]).map((x) => parseComplex(x, false)); if (p.of.some((x) => !x)) return null; }
      }
      c.ps.push(p);
      continue;
    }
    const m = IDENT.exec(s.slice(i));
    if (!m) return null;
    c.tag = m[0].toLowerCase();
    i += m[0].length;
  }
  flush();
  return parts.length ? parts : null;
}
function anb(t) {
  t = t.replace(/\s+/g, '').toLowerCase();
  if (t === 'even') return [2, 0];
  if (t === 'odd') return [2, 1];
  if (!t.includes('n')) return [0, parseInt(t, 10)];
  const [a, b] = t.split('n');
  return [a === '' || a === '+' ? 1 : a === '-' ? -1 : parseInt(a, 10), b ? parseInt(b, 10) : 0];
}
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
function specOf(parts) {
  let sp = [0, 0, 0];
  for (const { c } of parts) {
    if (c.id) sp[0]++;
    sp[1] += c.cls.length + c.attrs.length;
    if (c.tag && c.tag !== '*') sp[2]++;
    if (c.pe) sp[2]++;
    for (const p of c.ps) {
      if (p.n === 'where') continue;
      if (p.list) { sp = add3(sp, maxSpec(p.list)); continue; }
      sp[1]++;
      if (p.of) sp = add3(sp, maxSpec(p.of));
    }
  }
  return sp;
}
function maxSpec(list) {
  let best = [0, 0, 0];
  for (const x of list) { const s = specOf(x); if (cmp(s, best) > 0) best = s; }
  return best;
}

// the stand-in page: E(tag, { id, cls, attrs }, children)
function E(tag, o, kids) {
  const el = { tag, id: (o && o.id) || null, cls: new Set(((o && o.cls) || '').split(/\s+/).filter(Boolean)),
    attrs: new Map(Object.entries((o && o.attrs) || {})), parent: null, kids: [], memo: new Map() };
  for (const k of kids || []) { k.parent = el; el.kids.push(k); }
  return el;
}
// states a board in front of passengers is never in
const STATE_FALSE = new Set(['hover', 'focus', 'active', 'focus-within', 'focus-visible', 'visited', 'target', 'checked',
  'disabled', 'indeterminate', 'placeholder-shown', 'fullscreen', '-webkit-full-screen', 'popover-open', 'link', 'any-link',
  'lang', 'dir', 'playing', 'paused', 'invalid', 'valid', 'required', 'optional', 'read-only', 'autofill', '-webkit-autofill', 'modal', 'open']);
const PSEUDO_UNKNOWN = new Set();
const sibs = (el) => (el.parent ? el.parent.kids : [el]);
const nthOk = ([a, b], n) => (a === 0 ? n === b : (n - b) / a >= 0 && Number.isInteger((n - b) / a));
function matchCompound(el, c) {
  if (c.anchor) return el === c.anchor;
  let r = el.memo.get(c);
  if (r === undefined) { r = compoundOk(el, c); el.memo.set(c, r); }
  return r;
}
function compoundOk(el, c) {
  if (c.pe) return false;
  if (c.tag && c.tag !== '*' && c.tag !== el.tag) return false;
  if (c.id && c.id !== el.id) return false;
  for (const k of c.cls) if (!el.cls.has(k)) return false;
  for (const a of c.attrs) {
    let have = a.n === 'class' ? [...el.cls].join(' ') : a.n === 'id' ? el.id : el.attrs.get(a.n);
    if (have == null) return false;
    if (!a.op) continue;
    have = String(have);
    let v = a.v;
    if (a.i) { have = have.toLowerCase(); v = v.toLowerCase(); }
    const ok = a.op === '=' ? have === v : a.op === '~=' ? have.split(/\s+/).includes(v)
      : a.op === '|=' ? have === v || have.startsWith(v + '-') : a.op === '^=' ? v !== '' && have.startsWith(v)
        : a.op === '$=' ? v !== '' && have.endsWith(v) : v !== '' && have.includes(v);
    if (!ok) return false;
  }
  for (const p of c.ps) {
    const s = sibs(el);
    switch (p.n) {
      case 'not': if (p.list.some((x) => matches(el, x))) return false; break;
      case 'is': case 'where': case 'matches': case '-webkit-any': case 'any': if (!p.list.some((x) => matches(el, x))) return false; break;
      case 'has': if (!p.list.some((x) => hasOk(el, x))) return false; break;
      case 'root': if (el.tag !== 'html') return false; break;
      case 'empty': if (el.kids.length) return false; break;
      case 'first-child': if (s[0] !== el) return false; break;
      case 'last-child': if (s[s.length - 1] !== el) return false; break;
      case 'only-child': if (s.length !== 1) return false; break;
      case 'first-of-type': if (s.filter((x) => x.tag === el.tag)[0] !== el) return false; break;
      case 'last-of-type': { const t = s.filter((x) => x.tag === el.tag); if (t[t.length - 1] !== el) return false; break; }
      case 'nth-child': case 'nth-last-child': case 'nth-of-type': case 'nth-last-of-type': {
        let t = /of-type/.test(p.n) ? s.filter((x) => x.tag === el.tag) : s;
        if (p.of) t = t.filter((x) => p.of.some((y) => matches(x, y)));
        const i = t.indexOf(el);
        if (i < 0 || !nthOk(p.ab, /last/.test(p.n) ? t.length - i : i + 1)) return false;
        break;
      }
      default:
        if (!STATE_FALSE.has(p.n)) PSEUDO_UNKNOWN.add(p.n);
        return false;
    }
  }
  return true;
}
function matches(el, parts, k = parts.length - 1) {
  if (!matchCompound(el, parts[k].c)) return false;
  if (k === 0) return true;
  const comb = parts[k].comb;
  if (comb === '>') return !!el.parent && matches(el.parent, parts, k - 1);
  if (comb === ' ') { for (let a = el.parent; a; a = a.parent) if (matches(a, parts, k - 1)) return true; return false; }
  const s = sibs(el), i = s.indexOf(el);
  if (comb === '+') return i > 0 && matches(s[i - 1], parts, k - 1);
  for (let j = i - 1; j >= 0; j--) if (matches(s[j], parts, k - 1)) return true;
  return false;
}
function hasOk(el, rel) {
  const parts = [{ comb: null, c: { anchor: el } }].concat(rel);
  const pool = [];
  if (rel[0].comb === '+' || rel[0].comb === '~') { const s = sibs(el); pool.push(...s.slice(s.indexOf(el) + 1)); }
  else (function walk(x) { for (const k of x.kids) { pool.push(k); walk(k); } })(el);
  return pool.some((x) => matches(x, parts));
}

// ── 2. THE PAGES' STYLESHEETS ──────────────────────────────────────────────

// every <link rel=stylesheet> and <style> of a page, in the page's order
// (its scripts and comments set aside), then the theme rules fids-core.js
// writes itself (applyTheme's dynamicTheme, its ${...} values filled in)
function pageRules(page) {
  const out = [];
  const html = read(page).replace(/<script\b[\s\S]*?<\/script[^>]*>|<!--[\s\S]*?--!?>/gi, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of html.matchAll(/<link\b[^>]*>|<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (m[0].startsWith('<link')) {
      if (!/\brel=["']?stylesheet/i.test(m[0])) continue;
      assert.doesNotMatch(m[0], /\bmedia=/i, page + ': a stylesheet with a media attribute, which this reader does not apply: ' + m[0]);
      const href = (/\bhref=["']([^"']+)["']/.exec(m[0]) || [])[1];
      if (!href || /^(https?:)?\/\//.test(href)) continue;
      sheetRules(read(href.replace(/^\//, '').split('?')[0]), href.split('?')[0], out);
    } else sheetRules(m[1], page + ' <style>', out);
  }
  const a = CORE.indexOf("s.id = 'dynamicTheme';"), b = CORE.indexOf('s.textContent = `', a), e = CORE.indexOf('`;', b);
  assert.ok(a > 0 && b > a && e > b, 'the theme rules applyTheme writes');
  let n = 0;
  sheetRules(CORE.slice(b + 's.textContent = `'.length, e).replace(/\$\{[^}]*\}/g, () => '#' + (0x203040 + 0x010203 * (n++)).toString(16)), 'fids-core.js applyTheme', out);
  return out;
}
const PROPS = new Set(['background', 'background-color', 'background-image', 'box-shadow']);
// the rules that paint a ground or draw the row line, by their last compound
function indexRules(rules) {
  const idx = new Map(), unparsed = [];
  const keyOf = (c) => (c.id ? '#' + c.id : c.cls.length ? '.' + c.cls[0] : c.tag && c.tag !== '*' ? c.tag : '*');
  for (const r of rules) {
    const ds = r.decls.filter((d) => PROPS.has(d.p));
    if (!ds.length) continue;
    for (const s of splitTop(r.sel)) {
      const parts = parseComplex(s, false);
      if (!parts) { unparsed.push(r.src + ':' + r.line + ' ' + s); continue; }
      const x = { r, s, parts, spec: specOf(parts), ds };
      const k = keyOf(parts[parts.length - 1].c);
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push(x);
    }
  }
  return { idx, unparsed };
}
// the selectors that match an element, once per state (all sizes share them)
function matching(ix, el) {
  const cands = [].concat(ix.idx.get('*') || [], ix.idx.get(el.tag) || [], el.id ? ix.idx.get('#' + el.id) || [] : []);
  for (const k of el.cls) cands.push(...(ix.idx.get('.' + k) || []));
  return cands.filter((x) => matches(el, x.parts));
}
// the winning value of each longhand at one size: !important, then
// specificity, then order (the shorthand sets the colour and the image)
const mediaMemo = new Map();
function winners(list, vp) {
  const best = {};
  for (const x of list) {
    if (x.r.media.length) {
      const k = x.r.media.join(' | ') + '@' + vp.w + 'x' + vp.h;
      if (!mediaMemo.has(k)) mediaMemo.set(k, mediaOk(x.r.media, vp));
      if (!mediaMemo.get(k)) continue;
    }
    for (const d of x.ds) {
      for (const p of d.p === 'background' ? ['background-color', 'background-image'] : [d.p]) {
        const w = [d.imp ? 1 : 0].concat(x.spec, [x.r.order]);
        if (!best[p] || cmp(w, best[p].w) >= 0) best[p] = { w, v: d.v.replace(/\s+/g, ' '), at: x.r.src + ':' + x.r.line };
      }
    }
  }
  return best;
}
const LONGHANDS = ['background-color', 'background-image', 'box-shadow'];
const val = (w, p) => (w[p] ? w[p].v : 'none');

// ── 3. THE ROWS, AS THE BOARDS WRITE THEM ──────────────────────────────────

// the status rows: FIDS_STATUS_ROW_SEL (fids-core.js), the rows every
// painter leaves to the status grammar
const STATUS_SEL = (() => {
  const m = /var FIDS_STATUS_ROW_SEL = ('[^']*'(?:\s*\+\s*'[^']*')*)\s*;/.exec(CORE);
  assert.ok(m, 'FIDS_STATUS_ROW_SEL must exist');
  return vm.runInNewContext(m[1]);
})();
const TABLE_STATUS = [...STATUS_SEL.matchAll(/\btr\.(row-[\w-]+)/g)].map((m) => m[1]);
const BAGS_STATUS = [...STATUS_SEL.matchAll(/\.bidsv2-flight-row\.(bidsv2-row-[\w-]+)/g)].map((m) => m[1]);
// render()'s row class for each status (_ROW_CLS) and the status cell's
// class (fids-v2.js formatStatusCell's cssMap)
const ROW_CLS = (() => {
  const m = /const _ROW_CLS\s*=\s*(\{[^}]*\});/.exec(CORE);
  assert.ok(m, '_ROW_CLS must exist');
  return vm.runInNewContext('(' + m[1] + ')');
})();
const CELL_CLS = (() => {
  const m = /const cssMap = (\{[\s\S]*?\n\s*\});/.exec(V2);
  assert.ok(m, 'formatStatusCell must keep its cssMap');
  return vm.runInNewContext('(' + m[1].replace(/\/\/[^\n]*/g, '') + ')');
})();
// every status the board shows, with its row class ('' for a plain row)
const STATUSES = [...new Set(Object.keys(CELL_CLS).concat(Object.keys(ROW_CLS)))].map((k) => ({ k, row: ROW_CLS[k] || '', cell: CELL_CLS[k] || '' }));

// render()'s row: the airline, flight, weather, city, gate, the scheduled
// and revised times and the status, in a tbody, in the table, in the board.
// Three rows: an odd place, an even one, and an odd one again.
const CELLS = ['td-airline', 'td-flight fids-cell-flight', 'td-wx', 'td-dest', 'td-gate',
  'td-time fids-cell-time td-time-sched is-revised', 'td-time-rev fids-cell-time has-rev', 'td-status'];
const ROWS = 3;
function tablePage(state, st) {
  const row = () => E('tr', { cls: ('fids-row-clickable ' + st.row).trim(),
    attrs: { 'data-flight': 'AC8890', 'data-dir': 'dep', 'data-gate': '4', 'data-loc': 'Toronto', 'data-iata': 'YYZ' } },
  CELLS.map((c) => E('td', { cls: c === 'td-status' ? ('td-status ' + st.cell).trim() : c })));
  const rows = Array.from({ length: ROWS }, row);
  pageAround(state, E('div', { cls: 'content-area' }, [E('table', { id: 'fidsTable' }, [E('tbody', { id: 'tbody' }, rows)])]));
  return rows;
}
// the belt board's list (bidsv2): its header first, then the rows
function bagsPage(state, st) {
  const row = () => E('div', { cls: ('bidsv2-flight-row ' + st.row).trim() }, [
    E('div', { cls: 'bidsv2-col-flight' }, [E('div', { cls: 'bidsv2-airline-block' }), E('div', { cls: 'bidsv2-flight-meta' }, [E('div', { cls: 'bidsv2-flight-num' })])]),
    E('div', { cls: 'bidsv2-col-from' }), E('div', { cls: 'bidsv2-col-time' }),
    E('div', { cls: 'bidsv2-col-status ' + (st.row === 'bidsv2-row-delayed' ? 'bidsv2-status-delayed' : 'bidsv2-status-other') })]);
  const rows = Array.from({ length: ROWS }, row);
  pageAround(state, E('div', { id: 'baggageView' }, [E('div', { cls: 'bidsv2-screen' }, [E('div', { cls: 'bidsv2-flight-list' }, [E('div', { cls: 'bidsv2-list-header' })].concat(rows))])]));
  return rows;
}
function pageAround(state, content) {
  const body = E('body', { cls: state.bodyCls, attrs: state.body }, [E('div', { id: 'fidsBoard' }, [content])]);
  E('html', { cls: state.htmlCls }, [body]);
}

// THE STATES THE SHEETS TELL APART, read off the sheets themselves: each
// theme they name and none, light board or dark; at each, every airport they
// name, one they do not and none; and, one at a time, every other condition
// a rule on a row reads on the page (a holiday, the day class, a page).
function statesFor(rules, page) {
  const conds = { html: new Set(), body: new Set() };
  const themes = new Set([null]), aps = new Set(['YQM', 'MCO']);
  const ROWISH = /#fidsTable|\btbody\b|\btr\b|\btd\b|bidsv2-flight-row|bidsv2-flight-list|#baggageView|row-/;
  const walk = (parts, f) => { for (const { c } of parts) { f(c); for (const p of c.ps) for (const x of (p.list || []).concat(p.of || [])) walk(x, f); } };
  const note = (tag, a) => {
    if (a.n === 'data-fids-theme') { if (a.op === '=') themes.add(a.v); return; }
    if (a.n === 'data-fids-ap') { if (a.op === '=') aps.add(a.v); return; }
    conds[tag].add(a.op === '=' ? a.n + '=' + a.v : a.n);
  };
  for (const r of rules) {
    if (!r.decls.some((d) => PROPS.has(d.p))) continue;
    for (const s of splitTop(r.sel)) {
      if (!ROWISH.test(s)) continue;
      const parts = parseComplex(s, false);
      if (!parts) continue;
      walk(parts, (c) => {
        if (c.tag !== 'html' && c.tag !== 'body') return;
        for (const k of c.cls) conds[c.tag].add('.' + k);
        for (const a of c.attrs) note(c.tag, a);
        for (const p of c.ps) if (p.n === 'not') for (const x of p.list) for (const { c: y } of x) {
          for (const k of y.cls) conds[c.tag].add('.' + k);
          for (const a of y.attrs) note(c.tag, a);
        }
      });
    }
  }
  conds.body.delete('.fids-light-board');
  // the page as served: bids.html and gids.html name themselves on <body>
  const pageAttr = (/<body\b[^>]*\bdata-page="([^"]+)"/.exec(read(page)) || [])[1];
  if (pageAttr) conds.body.delete('data-page=' + pageAttr);
  const extras = [...conds.html].map((k) => ['html', k]).concat([...conds.body].map((k) => ['body', k]));
  const states = [];
  const make = (theme, light, ap, extra) => {
    const body = {};
    if (pageAttr) body['data-page'] = pageAttr;
    if (theme) body['data-fids-theme'] = theme;
    if (ap) body['data-fids-ap'] = ap;
    const htmlCls = [], bodyCls = light ? ['fids-light-board'] : [];
    if (extra) {
      const [tag, k] = extra;
      if (k[0] === '.') (tag === 'html' ? htmlCls : bodyCls).push(k.slice(1));
      else if (tag === 'body') { const [n, v] = k.split('='); body[n] = v == null ? '' : v; }
    }
    states.push({ name: [page, theme || 'no theme', light ? 'light board' : 'dark board', ap ? 'at ' + ap : 'no airport'].concat(extra ? [extra.join(' ')] : []).join(', '),
      body, bodyCls: bodyCls.join(' '), htmlCls: htmlCls.join(' ') });
  };
  for (const theme of themes) for (const light of [false, true]) {
    for (const ap of [...aps, 'ZZZ', null]) make(theme, light, ap, null);
    for (const extra of extras) make(theme, light, 'YQM', extra);
  }
  return { states, themes: [...themes], aps: [...aps], extras };
}
// the screen sizes the sheets split on: the three boards and a phone
const SIZES = [{ w: 1920, h: 1080 }, { w: 1280, h: 720 }, { w: 1080, h: 1920 }, { w: 414, h: 896 }];

const FIDS = pageRules('fids.html');
const BIDS = pageRules('bids.html');
const FIDS_IX = indexRules(FIDS);
const BIDS_IX = indexRules(BIDS);

// ONE SWEEP A BOARD: for every state, every kind of row at each of its
// places, at every size: the winning ground and line of the row and of each
// of its cells. [state][kind][size][row][element] -> winners. A plain row
// is read at the row alone, but the reference kind (`full`) whole.
function sweep(ix, states, build, kinds, full) {
  return states.map((state) => kinds.map((kind) => {
    const rows = build(state, kind);
    const whole = full(kind);
    const lists = rows.map((r) => (whole ? [r].concat(r.tag === 'tr' ? r.kids : []) : [r]).map((e) => matching(ix, e)));
    return SIZES.map((vp) => lists.map((l) => l.map((x) => winners(x, vp))));
  }));
}
const where = (w, p) => (w[p] ? w[p].v + ' (' + w[p].at + ')' : 'none');
const sizeName = (vp) => vp.w + 'x' + vp.h;

const TABLE = (() => {
  const { states, themes, aps, extras } = statesFor(FIDS, 'fids.html');
  // the reference row first: a plain Scheduled row
  const kinds = [STATUSES.find((s) => s.k === 'scheduled')].concat(STATUSES.filter((s) => s.k !== 'scheduled'));
  const full = (k) => k.k === 'scheduled' || TABLE_STATUS.includes(k.row);
  return { states, themes, aps, extras, kinds, res: sweep(FIDS_IX, states, tablePage, kinds, full) };
})();

// ── 4. THE TESTS ───────────────────────────────────────────────────────────

test('the reader reads every sheet the boards load, and every selector on a ground', () => {
  for (const [page, rules, ix] of [['fids.html', FIDS, FIDS_IX], ['bids.html', BIDS, BIDS_IX]]) {
    const srcs = new Set(rules.map((r) => r.src));
    for (const f of ['css/flight-display.css', 'css/display-overrides.css', 'css/baggage-display.css', 'css/fids.css']) assert.ok(srcs.has(f), page + ' loads ' + f);
    assert.ok(srcs.has(page + ' <style>'), page + ': its own <style> blocks');
    assert.ok(rules.length > 6000, page + ': ' + rules.length + ' rules');
    assert.deepEqual(ix.unparsed, [], page + ': selectors the reader could not parse');
  }
  // the reader against known answers: specificity, :not lists, nth, :has, :is
  const sp = (s) => specOf(parseComplex(s, false));
  assert.deepEqual(sp('html:not(#_):not(#_) body:not(#_) #fidsTable tbody tr.row-diverted:nth-child(n) > td'), [4, 2, 5]);
  assert.deepEqual(sp('body[data-fids-theme="navy"] #fidsTable tbody tr:nth-child(even)'), [1, 2, 3]);
  assert.deepEqual(sp('tbody tr:where(:not(.row-delayed)):nth-child(odd)'), [0, 1, 2]);
  assert.deepEqual(sp('#fidsTable tbody tr:is(.row-departed, .row-arrived)::before'), [1, 1, 3]);
  const tr = tablePage({ body: {}, bodyCls: '', htmlCls: '' }, { row: 'row-departed', cell: 'fids-status-departed' });
  const m = (s, el) => matches(el, parseComplex(s, false));
  assert.equal(m('#fidsTable tbody tr:nth-child(odd)', tr[0]), true);
  assert.equal(m('#fidsTable tbody tr:nth-child(odd)', tr[1]), false);
  assert.equal(m('#fidsTable tbody tr:nth-child(2n+1)', tr[2]), true);
  assert.equal(m('#fidsTable tbody tr:nth-child(n)', tr[1]), true);
  assert.equal(m('body #fidsTable tbody tr:has(td.fids-status-departed)', tr[1]), true);
  assert.equal(m('body #fidsTable tbody tr:has(> td.fids-status-arrived)', tr[1]), false);
  assert.equal(m('tr:not(.row-delayed):not(.row-departed)', tr[0]), false);
  assert.equal(m('tr:not(.row-delayed, .row-final)', tr[0]), true);
  assert.equal(m('tr:is(.row-departed, .row-arrived)', tr[0]), true);
  assert.equal(m('html body #fidsTable tbody tr:not(#_) > td', tr[0].kids[3]), true);
  assert.equal(m('#fidsTable tbody tr + tr', tr[0]), false);
  assert.equal(m('#fidsTable tbody tr + tr', tr[1]), true);
  assert.equal(m('#fidsTable tbody tr::after', tr[0]), false);
});

test('every status row of the departures and arrivals board is one colour, on every theme, board and screen', () => {
  const { states, themes, aps, kinds, res } = TABLE;
  for (const t of ['tus-teal', 'tus-teal-deep', 'mist', 'custom']) assert.ok(themes.includes(t), 'the themes a board can wear are swept: ' + themes.join(', '));
  assert.ok(aps.includes('YQM') && aps.includes('MCO'), 'Moncton and Orlando: ' + aps.join(', '));
  assert.ok(states.length >= 100, states.length + ' states');
  const striped = [], coloured = new Set();
  let held = 0;
  states.forEach((state, si) => kinds.forEach((kind, ki) => SIZES.forEach((vp, zi) => {
    const ws = res[si][ki][zi], plain = res[si][0][zi];
    // a status row is a row whose ground is not the plain row's at its place
    if (!ws.some((row, i) => val(row[0], 'background-color') !== val(plain[i][0], 'background-color'))) return;
    coloured.add(kind.row || kind.k);
    for (let e = 0; e < ws[0].length; e++) for (const p of LONGHANDS) {
      held++;
      const i = ws.findIndex((row) => val(row[e], p) !== val(ws[0][e], p));
      if (i > 0) striped.push(`${kind.k} (${kind.row}), ${state.name}, ${sizeName(vp)}, ${e ? CELLS[e - 1].split(' ')[0] : 'tr'} ${p}: row 1 ${where(ws[0][e], p)}, row ${i + 1} ${where(ws[i][e], p)}`);
    }
  })));
  assert.deepEqual(striped.slice(0, 12), [], striped.length + ' status cells take a second colour from their place on the board');
  assert.ok(held > 10000, held + ' grounds compared');
  // the sweep met every row the status grammar colours, and only those
  assert.deepEqual([...coloured].sort(), TABLE_STATUS.slice().sort(), 'the rows with a colour of their own are FIDS_STATUS_ROW_SEL');
});

test('the colours: one yellow, one red each, one orange, one slate, and the plain rows keep their zebra', () => {
  const { states, kinds, res } = TABLE;
  // the board as it stands at Moncton: the theme, light or dark, nothing else
  const pick = (theme, light) => states.findIndex((s) => s.body['data-fids-theme'] === theme && s.body['data-fids-ap'] === 'YQM'
    && s.bodyCls === (light ? 'fids-light-board' : '') && !s.htmlCls && Object.keys(s.body).length === 2);
  const grounds = (si, k) => res[si][kinds.findIndex((x) => x.k === k)][0].map((row) => val(row[0], 'background-color').toUpperCase());
  const dark = pick('tus-teal', false), light = pick('mist', true);
  assert.ok(dark >= 0 && light >= 0, 'the teal board and the mist board at Moncton');
  for (const [si, want] of [[dark, { delayed: '#EDBB00', cancelled: '#A50D24', diverted: '#A61B2B', 'final-call': '#F28C00', departed: '#262D36', arrived: '#262D36', 'gate-closed': '#262D36' }],
    [light, { delayed: '#EDBB00', cancelled: '#A50D24', diverted: '#A61B2B', 'final-call': '#F28C00', departed: '#AEB7C1', arrived: '#AEB7C1', 'gate-closed': '#AEB7C1' }]]) {
    for (const [k, colour] of Object.entries(want)) {
      const ki = kinds.findIndex((x) => x.k === k);
      for (const row of res[si][ki][0]) for (const w of row) assert.equal(val(w, 'background-color').toUpperCase(), colour, k + ' on ' + states[si].name + ', every cell');
    }
  }
  // the plain rows keep two shades: Scheduled, Boarding (its word is
  // coloured, not its row) and Early, on the teal board and the mist board
  for (const k of ['scheduled', 'boarding', 'early']) {
    assert.deepEqual(grounds(dark, k), ['#1E7EB8', '#2DA4C4', '#1E7EB8'], k + ' on the teal board');
    assert.deepEqual(grounds(light, k), ['#E7E3DD', '#DDD7D0', '#E7E3DD'], k + ' on the mist board');
  }
});

test('two status rows side by side are told apart by the line every row carries', () => {
  const { states, kinds, res } = TABLE;
  const missing = [];
  let held = 0;
  states.forEach((state, si) => kinds.forEach((kind, ki) => {
    if (!TABLE_STATUS.includes(kind.row)) return;
    SIZES.forEach((vp, zi) => {
      const ws = res[si][ki][zi], plain = res[si][0][zi];
      for (let i = 0; i < ws.length; i++) for (let e = 1; e < ws[i].length; e++) {
        held++;
        const line = val(ws[i][e], 'box-shadow');
        if (line !== val(plain[i][e], 'box-shadow') || !/^inset 0 -\d+px 0 /.test(line)) {
          missing.push(`${kind.k}, ${state.name}, ${sizeName(vp)}, row ${i + 1} ${CELLS[e - 1].split(' ')[0]}: ${where(ws[i][e], 'box-shadow')}`);
        }
      }
    });
  }));
  assert.deepEqual(missing.slice(0, 10), [], missing.length + ' cells of a status row without the line of the plain rows');
  assert.ok(held > 10000, held + ' cells read');
  // the line itself (display-overrides.css): an inset shadow, so a row keeps its height
  const ovr = read('css/display-overrides.css');
  assert.match(ovr, /html body #fidsTable tbody tr:not\(#_\) > td \{\n  box-shadow: inset 0 -2px 0 rgba\(9, 17, 28, 0\.55\) !important;\n\}/);
  assert.match(ovr, /html body \.bidsv2-flight-row:not\(#_\) \{\n  box-shadow: inset 0 -2px 0 rgba\(9, 17, 28, 0\.55\) !important;\n\}/);
});

test('every status row of the belt board is one colour too, with the line of the plain rows', () => {
  assert.deepEqual(BAGS_STATUS.slice().sort(), ['bidsv2-row-cancelled', 'bidsv2-row-delayed', 'bidsv2-row-diverted']);
  const kinds = [{ k: 'plain', row: '' }].concat(BAGS_STATUS.map((c) => ({ k: c, row: c })));
  for (const [page, ix, rules] of [['bids.html', BIDS_IX, BIDS], ['fids.html', FIDS_IX, FIDS]]) {
    const { states } = statesFor(rules, page);
    const res = sweep(ix, states, bagsPage, kinds, () => true);
    const bad = [];
    states.forEach((state, si) => kinds.forEach((kind, ki) => SIZES.forEach((vp, zi) => {
      if (!kind.row) return;
      const ws = res[si][ki][zi], plain = res[si][0][zi];
      for (const p of LONGHANDS) {
        const i = ws.findIndex((row) => val(row[0], p) !== val(ws[0][0], p));
        if (i > 0) bad.push(`${kind.row}, ${state.name}, ${sizeName(vp)} ${p}: row 1 ${where(ws[0][0], p)}, row ${i + 1} ${where(ws[i][0], p)}`);
      }
      for (let i = 0; i < ws.length; i++) {
        if (val(ws[i][0], 'box-shadow') !== val(plain[i][0], 'box-shadow')) bad.push(`${kind.row}, ${state.name}, ${sizeName(vp)}: row ${i + 1} line ${where(ws[i][0], 'box-shadow')}`);
      }
    })));
    assert.deepEqual(bad.slice(0, 10), [], page + ': ' + bad.length + ' belt rows striped or without their line');
  }
  // the colours, on the dark teal belt board at Moncton
  const dark = { body: { 'data-page': 'bids', 'data-fids-theme': 'tus-teal', 'data-fids-ap': 'YQM' }, bodyCls: '', htmlCls: '' };
  for (const [k, c] of [['bidsv2-row-delayed', '#EDBB00'], ['bidsv2-row-cancelled', '#A50D24'], ['bidsv2-row-diverted', '#A61B2B']]) {
    for (const r of bagsPage(dark, { row: k })) assert.equal(val(winners(matching(BIDS_IX, r), SIZES[0]), 'background-color').toUpperCase(), c, k);
  }
});

test('no stylesheet paints a status row by its place on the board', () => {
  // Read on every sheet and page under fids-current, not only the ones the
  // sweep loads: a compound that names a status row (outside :not) with a
  // place on the board (nth-child even or odd, first-child...) in a rule
  // that paints a ground.
  const STATUS_ROW = new Set(TABLE_STATUS.concat(BAGS_STATUS));
  const named = (c) => c.cls.concat(...c.ps.filter((p) => ['is', 'where', 'matches', '-webkit-any', 'any'].includes(p.n))
    .map((p) => [].concat(...p.list.map((x) => [].concat(...x.map((y) => y.c.cls))))));
  const placed = (c) => c.ps.some((p) => (p.ab ? !(p.ab[0] === 1 && p.ab[1] <= 1)
    : ['first-child', 'last-child', 'first-of-type', 'last-of-type', 'only-child'].includes(p.n)));
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(css|html)$/.test(e.name)) files.push(p);
    }
  })(FC);
  const bad = [];
  let seen = 0;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const sheets = f.endsWith('.css') ? [text] : [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
    for (const sheet of sheets) {
      for (const r of sheetRules(sheet, path.relative(FC, f), [])) {
        if (!r.decls.some((d) => /^background(-color|-image)?$/.test(d.p))) continue;
        for (const s of splitTop(r.sel)) {
          const parts = parseComplex(s, false);
          if (!parts) continue;
          for (const { c } of parts) {
            if (!named(c).some((k) => STATUS_ROW.has(k))) continue;
            seen++;
            if (placed(c)) bad.push(r.src + ':' + r.line + ' ' + s);
          }
        }
      }
    }
  }
  assert.ok(seen > 40, seen + ' status row grounds read');
  assert.deepEqual(bad, [], 'a status row painted by its place on the board');
});

test('the palettes a board is given leave every status row to the grammar', () => {
  // The airport palette (fids-core.js) writes zebra rules of its own at run
  // time; each skips exactly the rows of FIDS_STATUS_ROW_SEL. The theme rules
  // applyTheme writes are in the sweep above. The Customize preview (menu.js)
  // wrote some too until v24255: it writes none now.
  const nsF = (/var _nsF = '([^']+)'/.exec(CORE) || [])[1];
  const nsB = (/var _nsB = '([^']+)'/.exec(CORE) || [])[1];
  const of = (s) => [...String(s).matchAll(/:not\(\.([\w-]+)\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(of(nsF), TABLE_STATUS.slice().sort(), 'the palette zebra skips every status row of the board');
  assert.deepEqual(of(nsB), BAGS_STATUS.slice().sort(), 'and of the belts');
  let zebras = 0;
  for (const [file, src] of [['fids-core.js', CORE], ['menu.js', read('js/menu.js')]]) {
    for (const line of src.split('\n')) {
      if (!/:nth-child\((odd|even)\)/.test(line) || !/background/.test(line) || !/(tbody tr|bidsv2-flight-row)/.test(line)) continue;
      zebras++;
      if (/\$\{t\.row(Odd|Even)\}/.test(line)) continue;   // applyTheme, swept above
      assert.equal(file, 'fids-core.js', 'the menu writes no row rule: ' + line.trim().slice(0, 160));
      assert.match(line, /_nsF|_nsB/, file + ': a zebra written at run time skips the status rows: ' + line.trim().slice(0, 160));
    }
  }
  assert.ok(zebras >= 4, zebras + ' zebra rules written at run time');
});

test('no note beside the rules still describes a second stripe of a status row', () => {
  // The notes are read as much as the rules. A note that still names a colour
  // the even rows of a status took, the odd or even rule of a status row, or
  // a stripe of a Delayed, Cancelled or Diverted row sends the next edit
  // after a stripe that is gone. Read in the notes of every stylesheet the
  // two boards load, of the two pages, and of fids-core.js.
  const RETIRED = { '#F9D44C': 'the yellow of the even Delayed rows', '#D42341': 'the red of the even Cancelled rows', '#DA3544': 'the red of the even Diverted rows' };
  const PLACED = /row-(?:delayed|cancelled|diverted):nth-child\(\s*(?:odd|even|2n[^)]*)\)/i;
  const STRIPED = /\b(?:delayed|cancelled|diverted)\b[^.;:\n]{0,40}\bstripes?\b|\bstripes?\b[^.;:\n]{0,40}\b(?:delayed|cancelled|diverted)\b/i;
  const notes = [];
  const blockNotes = (text, src) => {
    let line = 1, from = 0;
    for (const m of text.matchAll(/\/\*[\s\S]*?\*\//g)) {
      for (let k = text.indexOf('\n', from); k >= 0 && k < m.index; k = text.indexOf('\n', k + 1)) line++;
      from = m.index;
      m[0].split('\n').forEach((l, i) => notes.push([src + ':' + (line + i), l]));
    }
  };
  const lineNotes = (text, src) => text.split('\n').forEach((l, i) => { if (/^\s*\/\//.test(l)) notes.push([src + ':' + (i + 1), l]); });
  const sheets = new Set();
  for (const page of ['fids.html', 'bids.html']) {
    const html = read(page);
    blockNotes(html, page);
    lineNotes(html, page);
    // scripts and comments are matched and skipped, so a link inside them is never read
    for (const m of html.matchAll(/<script\b[\s\S]*?<\/script[^>]*>|<!--[\s\S]*?--!?>|<link\b[^>]*>/gi)) {
      if (!/^<link\b/i.test(m[0])) continue;
      if (!/\brel=["']?stylesheet/i.test(m[0])) continue;
      const href = (/\bhref=["']([^"']+)["']/.exec(m[0]) || [])[1];
      if (href && !/^(https?:)?\/\//.test(href)) sheets.add(href.replace(/^\//, '').split('?')[0]);
    }
  }
  for (const href of sheets) blockNotes(read(href), href);
  blockNotes(CORE, 'js/fids-core.js');
  lineNotes(CORE, 'js/fids-core.js');
  const bad = [];
  for (const [at, l] of notes) {
    for (const [hex, what] of Object.entries(RETIRED)) if (l.toUpperCase().includes(hex)) bad.push(at + ' names ' + hex + ', ' + what + ' until v24198');
    const placed = PLACED.exec(l);
    if (placed) bad.push(at + ' names ' + placed[0] + ', a rule by place that v24198 took out');
    if (STRIPED.test(l)) bad.push(at + ' gives a status row a stripe: ' + l.trim());
  }
  assert.ok(sheets.size >= 10 && notes.length > 20000, sheets.size + ' sheets, ' + notes.length + ' lines of notes read');
  assert.deepEqual(bad, [], 'a note that still describes the second stripe of a status row');
});

test('the reader met no pseudo-class or media feature it does not know', () => {
  // (last: the sweeps above fill these)
  assert.deepEqual([...PSEUDO_UNKNOWN], [], 'teach the reader these pseudo-classes');
  assert.deepEqual([...MEDIA_UNKNOWN], [], 'teach the reader these media features');
});
