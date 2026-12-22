'use strict';
// ═════════════════════════════════════════════════════════════════════════
// THE ROW COLOURS, ALL THE WAY: THE PAGE, THE SERVER, THE BOARD (v24280)
//
// A way is picked by pressing it on the real settings page, the real server
// code stores it, and the real board in Chrome reads that record and paints it
// (tests/render/settings-page.mjs: nothing from outside, no port). For a logo
// of one blue, the logo of Sydney with its four colours, a logo all in red, a
// grey one, and own colours with one light row and one dark:
// - the board paints what the sample shows: the two rows, the titles, the
//   words, the airport code, the gate, the bar at the edge, the thin line;
// - every word of those rows and of the titles reads at 4.5 to 1, and each row
//   has the airline lettering made for its ground;
// - the rows of a status are what they are at an airport where nothing is
//   picked, and the sample shows those too;
// - nothing in the table moves;
// - "Back to the usual colours" gives the board of before.
// It skips when no Chrome is installed, and outside CI unless PHONE_RENDER=1
// (a computer someone is working on).
// ═════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const drawing = (...colours) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100">' + colours.map((c, i) => `<rect x="${i * 300 / colours.length}" y="10" width="${300 / colours.length}" height="80" fill="${c}"/>`).join('') + '</svg>';
const STATES = ['row-final', 'row-delayed', 'row-cancelled', 'row-diverted', 'row-departed', 'row-gate-closed'];

// the colours the sample shows: the titles, the first row of each kind, the two
// rows of a status, the line
const SAMPLE = `(() => {
  const of = (s) => getComputedStyle(document.querySelector('.board ' + s)), shade = (s) => (/rgb\\([^)]*\\)/.exec(s) || [''])[0];
  const row = (k) => ({ ground: of(k).backgroundColor, words: of(k).color, code: of(k + ' .to-code').color, gate: of(k + ' .c4').color, bar: shade(of(k).boxShadow) });
  return { titles: [of('.titles').backgroundColor, of('.titles').color], odd: row('.odd'), even: row('.even'), final: row('.final'), delayed: row('.delayed'),
    line: [...document.querySelectorAll('.board .thin i')].map((n) => getComputedStyle(n).backgroundColor) };
})()`;
// and the board: each normal row with the same, every word with its ground, the
// rows of a status in full, the line, and where everything stands
const BOARD = `(() => {
  const STATES = ${JSON.stringify([...STATES, 'row-arrived'])}, out = { rows: [], states: {}, low: [], words: 0, art: [], places: [] };
  const ink = (n) => getComputedStyle(n).webkitTextFillColor, num = (c) => c.match(/[\\d.]+/g).map(Number);
  const lum = (c) => num(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const groundOf = (n) => { for (; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (num(c)[3] !== 0) return c; } return 'rgb(0, 0, 0)'; };
  const read = (top) => {
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode());) {
      const n = t.parentElement, said = t.textContent.trim();
      if (!/[\\p{L}\\p{N}]/u.test(said) || !n.getClientRects().length || n.closest('.logo-monogram')) continue;   // (the square of an airline has its own colours)
      let see = 1; for (let k = n; k; k = k.parentElement) see *= +getComputedStyle(k).opacity;
      const at = contrast(ink(n), groundOf(n)); out.words++;
      if (at < 4.5 || see < 1 || num(ink(n))[3] < 1) out.low.push(said + ': ' + at.toFixed(2) + ' ' + ink(n) + ' on ' + groundOf(n) + ' seen at ' + see);
    }
  };
  const head = document.querySelector('#fidsTable thead th');
  out.titles = [getComputedStyle(head).backgroundColor, ink(head)];
  document.querySelectorAll('#fidsTable thead th').forEach((n) => { if (getComputedStyle(n).backgroundColor !== out.titles[0] || ink(n) !== out.titles[1]) out.low.push('a title of another colour: ' + n.textContent); read(n); });
  document.querySelectorAll('#fidsTable tbody tr').forEach((r, i) => {
    const state = STATES.find((s) => r.classList.contains(s)), q = (s) => r.querySelector(s);
    const shadow = getComputedStyle(r.cells[0]).boxShadow, bar = /^(rgb\\([^)]*\\)) (\\d\\S*) 0px 0px 0px inset/.exec(shadow);
    if (state) {
      out.states[state] = [getComputedStyle(r).backgroundColor, getComputedStyle(r).opacity, shadow, ...[...r.querySelectorAll('td, td *')].map((n) => ink(n) + ' ' + getComputedStyle(n).opacity)].join(' | ');
      if (!out[state]) out[state] = { ground: getComputedStyle(r).backgroundColor, words: ink(q('.td-flight')), code: ink(q('.dest-iata')), gate: ink(q('.td-gate')), bar: bar && parseFloat(bar[2]) ? bar[1] : '' };
      return;
    }
    const badge = q('.td-gate .gate-changed-badge');
    const one = { odd: i % 2 === 0, ground: getComputedStyle(r).backgroundColor, words: ink(q('.td-flight')), code: ink(q('.dest-iata')), gate: badge ? '' : ink(q('.td-gate')), bar: bar && parseFloat(bar[2]) ? bar[1] : '' };
    out.rows.push(one);
    for (const g of r.querySelectorAll('.td-airline img.fids-airline-wordmark')) out.art.push([one.ground, decodeURIComponent(g.getAttribute('src'))]);
    if (badge) out.badge = [getComputedStyle(badge).backgroundColor, ink(badge)];
    read(r);
  });
  const line = getComputedStyle(document.querySelector('.content-area'), '::before');
  out.line = line.content === 'none' ? [] : [...new Set(line.backgroundImage.match(/rgb\\([^)]*\\)/g) || [])];
  out.lineHigh = line.content === 'none' ? 0 : parseFloat(line.height);
  for (const n of document.querySelectorAll('#fidsTable, #fidsTable th, #fidsTable tbody tr, #fidsTable tbody tr:nth-child(4) td')) { const b = n.getBoundingClientRect(); out.places.push([b.left, b.top, b.width, b.height].map((v) => Math.round(v * 10) / 10).join(' ')); }
  // the strip a delayed row leaves at the left of every other row (half its border)
  out.strip = (/rgb\\([^)]*\\)/.exec(getComputedStyle(document.getElementById('fidsTable')).backgroundImage) || [''])[0];
  out.light = document.body.classList.contains('fids-light-board');
  return out;
})()`;

test('what is picked on the settings page is what the sample shows, what the server stores and what the board paints', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (!process.env.CI && process.env.PHONE_RENDER !== '1') { t.skip('CI only (PHONE_RENDER=1 runs it here)'); return; }
  const { open, logo, CHROME } = await import(pathToFileURL(path.join(__dirname, 'render', 'settings-page.mjs')).href);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const airports = {
    YQM: { displayName: 'Moncton', logo: logo('yqm'), rowPalette: 'airport', theme: 'custom', customColors: { rowOdd: '#004880', rowEven: '#8abcea', bg: '#474747', text: '#e1e1f9' } },
    SYD: { displayName: 'Sydney', logo: logo('syd') },
    YYC: { displayName: 'All red', logo: logo('allred') },
    YXX: { displayName: 'Grey', logo: logo('allgrey') },
    YOW: { displayName: 'No logo' }
  };
  const p = await open({ airports, airport: 'SYD', alarm: 540, drawn: { allred: drawing('#c8102e'), allgrey: drawing('#7d8287', '#4a4f54') } });
  const there = (id) => p.js(`!!document.getElementById(${JSON.stringify(id)})`);
  const save = async () => { await p.press('save-colours'); await p.until(`!document.getElementById('save-colours')`, 'the save'); };
  // a board in a tab of its own, read once and closed
  const board = async (code, then = '') => {
    const b = await p.board('fids?ap=' + code + '&holiday=off' + then);
    try { await b.still(); const seen = await b.js(BOARD); assert.deepEqual(b.errors, [], code); return seen; } finally { await b.close(); }
  };
  try {
    // the two flight lists (Canada, Sydney) with nothing picked, on dark rows and on light ones (Mist, a look of before)
    const both = () => Promise.all([board('YOW'), board('SYD')]), [canada, sydney] = await both();
    for (const code of ['YOW', 'SYD']) p.api.put(code, { ...airports[code], theme: 'mist' });
    const [canadaLight, sydneyLight] = await both();
    for (const code of ['YOW', 'SYD']) p.api.put(code, airports[code]);
    assert.deepEqual([canada, sydney, canadaLight, sydneyLight].map((b) => b.light), [false, false, true, true]);
    const usual = (code, pale) => (code === 'SYD' ? (pale ? sydneyLight : sydney) : pale ? canadaLight : canada);
    const picks = [
      ['YQM', 'complement', 'strong'], ['SYD', 'accent', 'light-rows'], ['YYC', 'match', 'quiet'], ['YXX', 'match', 'quiet'],
      ['YOW', 'own', 'by-hand', { odd: '#f5f8fb', even: '#00407a', head: '#222222', words: '#ffffff' }]
    ];
    const boards = [];
    for (const [code, way, option, own] of picks) {
      await p.load(code, 'en');
      if (await there('other-ways')) await p.press('other-ways');
      await p.press('way-' + way);
      if (own) for (const k in own) await p.js(`(() => { const n = document.getElementById('colour-${k}-code'); n.value = '${own[k]}'; n.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      else await p.press('option-' + option);
      await p.still();
      const sample = await p.js(SAMPLE), draft = /[?&]rowlook=[^&]+/.exec(await p.js(`document.getElementById('open-board').href`))[0].replace('?', '&');
      assert.equal(p.api.kept(code).rowColours, undefined, code + ': nothing is stored before Save');
      await save(); await p.still();
      const kept = p.api.kept(code), set = kept.rowColours;
      assert.deepEqual([set.way, set.option, kept.rowPalette, kept.theme || ''], [way, option, '', ''], code);
      assert.deepEqual(kept.customColors, airports[code].customColors, 'the older colours stay in the record');
      assert.deepEqual(await p.js(SAMPLE), sample, code + ': the sample is the same after Save');
      // two tabs at a time are enough: the stored record, and for one airport the address of the sample before Save
      const seen = { code, way, set, sample, board: board(code), draft: code === 'YQM' ? board('SYD', draft) : null };
      for (const b of [seen.board, seen.draft]) if (b) b.catch(() => {});   // (told where it is read, below)
      boards.push(seen);
      if (boards.length % 2 === 0) await Promise.all(boards.map((b) => b.board));
    }
    for (const { code, way, set, sample, board: b, draft } of boards) {
      const on = await b, at = code + ' ' + way;
      if (process.env.ROW_COLOURS_SAY) console.log(at, JSON.stringify({ set, sample, words: on.words, rows: on.rows.slice(0, 2), line: on.line, high: on.lineHigh, art: on.art }));
      // the picked set, the sample and the board are one
      const rgb = (h) => (h ? 'rgb(' + [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')' : '');
      assert.deepEqual([sample.odd.ground, sample.even.ground, sample.titles[0], sample.odd.bar, sample.even.bar, sample.line], [set.odd, set.even, set.head, set.touch2, set.touch2, set.line].map((c) => (Array.isArray(c) ? c.map(rgb) : rgb(c))), at + ': the sample');
      assert.deepEqual([on.titles, on.line], [sample.titles, [...new Set(sample.line)]], at + ': the titles and the line');
      assert.equal(on.strip, rgb(set.touch2 || set.odd), at + ': the strip left of the rows');
      assert.ok(on.rows.filter((r) => r.odd).length >= 4 && on.rows.filter((r) => !r.odd).length >= 4, at + ': normal rows of both kinds');
      for (const { odd, gate, ...row } of on.rows) {
        const { gate: shown, ...like } = odd ? sample.odd : sample.even;
        assert.deepEqual(row, like, at + (odd ? ': an odd row' : ': an even row'));
        if (gate) assert.equal(gate, shown, at + ': the gate');
      }
      assert.deepEqual(on.badge, canada.badge, at + ': a changed gate keeps its mark');
      assert.ok(on.lineHigh === 0 || (on.lineHigh >= 3 && on.lineHigh <= 5), at + ': the line is ' + on.lineHigh);
      assert.deepEqual(on.low, [], at + ': every word reads');
      assert.ok(on.words > 80, at + ': ' + on.words + ' words');
      // an airline lettering is the one for its ground: light letters on a dark row, dark ones on a light row
      for (const [ground, art] of on.art) {
        const [r, g, b2] = ground.match(/\d+/g), pale = 0.2126 * r + 0.7152 * g + 0.0722 * b2 > 140;
        assert.equal(/light|white/i.test(art.split('/').pop()) && pale, false, at + ': white letters on ' + ground + ', ' + art);
      }
      // the rows of a status: as with nothing picked, on the board and in the sample
      assert.deepEqual(Object.keys(on.states).sort(), [...STATES].sort(), at);
      assert.deepEqual(on.states, usual(code, on.light).states, at + ': the rows of a status');
      for (const k of ['final', 'delayed']) assert.deepEqual(on['row-' + k], sample[k], at + ': ' + k + ' in the sample');
      if (draft) {
        const d = await draft, look = ({ titles, rows, line, low }) => ({ titles, line, low, rows: rows.map((r) => ({ ...r, gate: '' })) });
        assert.deepEqual(look(d), look(on), 'the board opened before Save shows the same colours');
        assert.deepEqual(d.places, sydney.places, 'and nothing in the table moves for them');
      }
    }
    // red never fills a row
    for (const { code, set } of boards.filter((b) => b.code === 'YYC')) for (const c of [set.odd, set.even, set.head]) assert.ok(parseInt(c.slice(1, 3), 16) <= parseInt(c.slice(5, 7), 16), code + ' ' + c);
    const pale = await boards.find((b) => b.code === 'SYD').board;
    assert.equal(pale.light, true);
    assert.deepEqual(pale.places, sydney.places, 'light rows, a bar and a line: everything stands where it stood');
    // and back
    await p.load('SYD', 'en'); await p.press('other-ways'); await p.press('usual-colours'); await save();
    assert.equal(p.api.kept('SYD').rowColours || null, null);
    const again = await board('SYD');
    for (const k of ['titles', 'rows', 'states', 'line', 'strip', 'places']) assert.deepEqual(again[k], sydney[k], 'back to the usual colours: ' + k);
    assert.deepEqual([p.errors, p.refused], [[], []], 'nothing broke the rules of the page, and nothing was asked from outside');
  } finally { p.close(); }
});

// THE BOARD OPENED BEFORE SAVE, OVER AN OLDER LOOK. The card's link shows a
// pick not saved yet (?rowlook=) and Save stores no look of its own (theme
// empty), so over a look the record keeps from before (Mist at Sydney, own
// colours with the rows of the logo at Moncton) the board behind the link is
// the board after Save: its look, the page and the table behind the rows, the
// band, the ticker, the titles and where each column and its words stand.
const AROUND = `(() => {
  const cs = (s) => getComputedStyle(document.querySelector(s)), x = (n) => Math.round(n.getBoundingClientRect().left * 10) / 10;
  const ticker = document.querySelector('.ticker'), row = document.querySelector('#fidsTable tbody tr:nth-child(4)');
  return {
    theme: document.body.getAttribute('data-fids-theme'), light: document.body.classList.contains('fids-light-board'), set: document.body.hasAttribute('data-fids-row-set'),
    page: cs('body').backgroundColor + ' ' + cs('body').backgroundImage.slice(0, 300), table: cs('#fidsTable').backgroundColor + ' ' + cs('#fidsTable').backgroundImage.slice(0, 300),
    band: cs('body').getPropertyValue('--fids-banner-bg').trim(),
    ticker: ticker ? [getComputedStyle(ticker).color, getComputedStyle(ticker).backgroundColor] : null,
    titles: [...document.querySelectorAll('#fidsTable thead th')].map((n) => x(n) + ' ' + getComputedStyle(n).backgroundColor + ' ' + getComputedStyle(n).webkitTextFillColor),
    columns: [...row.cells].map((td) => x(td) + (td.firstElementChild ? ' ' + x(td.firstElementChild) : '')),
    rows: [...document.querySelectorAll('#fidsTable tbody tr')].slice(0, 12).map((r) => r.className.replace(/\\s*fids-row-clickable/, '') + ' ' + getComputedStyle(r).backgroundColor)
  };
})()`;

test('the board opened before Save is the board Save gives, over an older look of the airport', { timeout: 10 * 60 * 1000 }, async (t) => {
  if (!process.env.CI && process.env.PHONE_RENDER !== '1') { t.skip('CI only (PHONE_RENDER=1 runs it here)'); return; }
  const { open, logo, CHROME } = await import(pathToFileURL(path.join(__dirname, 'render', 'settings-page.mjs')).href);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const airports = {
    SYD: { displayName: 'Sydney', logo: logo('syd'), theme: 'mist' },
    YQM: { displayName: 'Moncton', logo: logo('yqm'), rowPalette: 'airport', theme: 'custom', customColors: { rowOdd: '#004880', rowEven: '#8abcea', bg: '#474747', text: '#e1e1f9', hdr: '#5a1f7a', hdrText: '#ffffff', accent: '#2cb8d3' } }
  };
  const p = await open({ airports, airport: 'SYD', alarm: 540 });
  const board = async (address) => {
    const b = await p.board(address);
    try { await b.still(); const seen = await b.js(AROUND); assert.deepEqual(b.errors, [], address); return seen; } finally { await b.close(); }
  };
  try {
    for (const [code, way, option, older] of [['SYD', 'accent', 'light-rows', 'mist'], ['YQM', 'complement', 'strong', 'custom']]) {
      const before = await board('fids?ap=' + code + '&holiday=off');
      assert.deepEqual([before.theme, before.set], [older, false], code + ': the older look, before');
      await p.load(code, 'en');
      if (await p.js(`!!document.getElementById('other-ways')`)) await p.press('other-ways');
      await p.press('way-' + way); await p.press('option-' + option); await p.still();
      const link = new URL(await p.js(`document.getElementById('open-board').href`));
      assert.match(link.search, /[?&]rowlook=[0-9a-f._-]+/, code + ': the link names the pick');
      const draft = await board(link.pathname.slice(1) + link.search + '&holiday=off');
      await p.press('save-colours'); await p.until(`!document.getElementById('save-colours')`, 'the save');
      assert.equal(p.api.kept(code).theme || '', '', code + ': Save keeps no look of its own');
      const saved = await board('fids?ap=' + code + '&holiday=off');
      assert.deepEqual([saved.theme, saved.set], ['tus-teal', true], code);
      assert.deepEqual(draft, saved, code + ' over ' + older + ': the board before Save is the board after it');
    }
    assert.deepEqual([p.errors, p.refused], [[], []], 'nothing broke the rules of the page, and nothing was asked from outside');
  } finally { p.close(); }
});
