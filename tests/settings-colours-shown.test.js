'use strict';
// ═════════════════════════════════════════════════════════════════════════
// THE COLOURS CARD AND THE SAMPLE, DRAWN (v24280)
//
// The real settings page in Chrome (tests/render/settings-page.mjs: its own
// address, its own rules, the real server code, nothing from outside), read
// for what only a drawing shows:
// - the sample with every font, row size and switch, in English and French,
//   from a phone of 320 to a screen of 1440: no word cut, no two words
//   touching, nothing sideways, every column there;
// - what is painted is what was picked, and the same as colours.js says;
// - every way of the card, on a phone and on a computer, in both languages.
// It skips when no Chrome is installed, and outside CI unless PHONE_RENDER=1
// (a computer someone is working on).
// ═════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const COLOURS = require('../settings-site/public/colours.js');

const WIDTHS = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
// a word is cut when it is wider than its place; two words touch when less than 3 pixels (2 on a phone) are between them
const SAMPLE = `(() => {
  const out = [], board = document.querySelector('.board');
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page goes sideways');
  const wide = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
  for (const row of board.querySelectorAll('.flight')) {
    if (!row.getClientRects().length) continue;
    let end = -99;
    const b = board.getBoundingClientRect();
    for (const cell of row.children) {
      const box = cell.getBoundingClientRect(), w = wide(cell), what = row.className + ' "' + cell.textContent + '"';
      if (!box.width) { out.push('no room for ' + what); continue; }
      if (w.right > box.right + 0.6 || w.left < box.left - 0.6) out.push('cut: ' + what + ' by ' + Math.max(w.right - box.right, box.left - w.left).toFixed(1));
      if (w.left - end < (innerWidth < 500 ? 2 : 3)) out.push('touching: ' + what + ' ' + (w.left - end).toFixed(1));
      if (w.right > b.right) out.push('outside: ' + what);
      end = w.right;
    }
  }
  for (const n of board.querySelectorAll('.band b')) if (n.scrollWidth > n.clientWidth) out.push('cut: the band, ' + n.textContent);
  return out;
})()`;
const CARD = `(() => {
  const out = [], card = document.getElementById('card-colours'), edge = card.getBoundingClientRect();
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page goes sideways');
  for (const n of card.querySelectorAll('b, small, p, h3, label, button, .pairing > *, .mini')) {
    const r = n.getBoundingClientRect();
    if (!r.width || n.closest('.unseen')) continue;
    if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline') out.push('cut: ' + n.textContent.slice(0, 40));
    if (r.right > edge.right + 0.5) out.push('outside the card: ' + n.textContent.slice(0, 40));
    if (innerWidth < 800 && n.tagName === 'BUTTON' && r.height < 44) out.push('small to press (' + Math.round(r.height) + '): ' + n.textContent.slice(0, 40));
  }
  return out;
})()`;
// a value goes into page code only as plain text checked here, never through JSON.stringify
const lit = (s) => { s = String(s); if (!/^[\w#.,%() -]*$/.test(s)) throw new Error('not plain text for page code: ' + s); return "'" + s + "'"; };
const change = (id, value) => `(() => { const n = document.getElementById(${lit(id)}); if (${value === undefined}) n.checked = true; else n.value = ${lit(value === undefined ? '' : value)}; n.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

test('the Colours card and the sample, drawn at five widths in two languages', { timeout: 8 * 60 * 1000 }, async (t) => {
  if (!process.env.CI && process.env.PHONE_RENDER !== '1') { t.skip('CI only (PHONE_RENDER=1 runs it here)'); return; }
  const { open, logo, CHROME } = await import(pathToFileURL(path.join(__dirname, 'render', 'settings-page.mjs')).href);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const { lists } = (() => { const module = { exports: {} }, fs = require('node:fs'), at = path.join(__dirname, '..', 'settings-site', 'public');
    new Function('window', 'module', fs.readFileSync(path.join(at, 'settings.js'), 'utf8'))({ SETTINGS_COLOURS: COLOURS }, module); return module.exports; })();
  const fonts = lists.FONTS.flatMap((g) => g.items || [g]).filter((f) => !f.notDrawn).map((f) => f.value);
  assert.ok(fonts.length > 20, 'every font: ' + fonts.length);
  const p = await open({ airports: { SYD: { displayName: 'Sydney', logo: logo('syd') }, YQM: { displayName: 'Moncton', logo: logo('yqm'), rowPalette: 'airport' }, YXX: { displayName: 'Abbotsford' } } });
  const faults = [];
  // v24285 - the typeface first, then its weight or its width (a menu each)
  const pickFont = async (v) => {
    const g = lists.FONTS.find((x) => (x.items || [x]).some((f) => f.value === v));
    await p.js(change('font-face', g.group));
    if ((g.items || []).length > 1) await p.js(change('font', v));
  };
  const read = async (what, how) => { for (const f of await p.js(how)) faults.push(what + ': ' + f); };
  try {
    for (const lang of ['en', 'fr']) {
      await p.size(1440, 900); await p.load('SYD', lang);
      // the sample, in a set with every touch there is
      await p.press('way-complement');
      for (const [numbers, airline, weather] of [[0, 0, 0], [1, 1, 0], [0, 0, 1]]) {
        for (const [id, n] of [['numbers-', numbers], ['airline-', airline], ['weather-', weather]]) await p.js(change(id + n));
        // the switches with the usual font, then every font with everything on
        for (const font of numbers || weather ? ['bricolage'] : fonts) {
          await pickFont(font);
          for (const size of [0, 1, 2]) {
            await p.js(change('size-' + size));
            for (const [w, h] of WIDTHS) { await p.size(w, h); await p.still(); await read([lang, font, 'size ' + size, w, numbers, airline, weather].join(' '), SAMPLE); }
          }
        }
      }
      // every way, at a phone, a tablet and a computer
      await p.load('SYD', lang);
      for (const [w, h] of [[320, 640], [390, 844], [1024, 768], [1440, 900]]) {
        await p.size(w, h); await p.still(); await read([lang, w, 'the list'].join(' '), CARD);
        for (const way of ['match', 'complement', 'accent', 'one', 'own']) {
          await p.press('way-' + way); await p.still(); await read([lang, w, way].join(' '), CARD);
          await p.press('other-ways');
        }
      }
    }
    // what is painted: the picked set, by the rules the boards use
    await p.size(1440, 900); await p.load('SYD', 'en'); await p.press('way-complement'); await p.still();
    const address = /rowlook=([^&]+)/.exec(await p.js(`document.getElementById('open-board').href`))[1];
    const [odd, even, head, words, touch, touch2, line] = address.split('.').map((x) => (x === '-' ? '' : x.split('_').map((c) => '#' + c).join(' ')));
    const plan = COLOURS.painted({ odd, even, head, words, touch, touch2, line: line.split(' ') });
    const rgb = (h) => 'rgb(' + [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')';
    const painted = await p.js(`(() => { const of = (s, k) => getComputedStyle(document.querySelector('.board ' + s))[k]; return {
      titles: [of('.titles', 'backgroundColor'), of('.titles', 'color')],
      odd: [of('.odd', 'backgroundColor'), of('.odd', 'color'), of('.odd .to-code', 'color'), of('.odd .c4', 'color'), of('.odd', 'boxShadow')],
      even: [of('.even', 'backgroundColor'), of('.even', 'color'), of('.even .to-code', 'color'), of('.even .c4', 'color')],
      final: [of('.final', 'backgroundColor'), of('.final', 'color'), of('.final .to-code', 'color'), of('.final .c4', 'color'), of('.final', 'boxShadow')],
      delayed: [of('.delayed', 'backgroundColor'), of('.delayed', 'color')],
      line: [...document.querySelectorAll('.thin i')].map((n) => getComputedStyle(n).backgroundColor) }; })()`);
    const dark = rgb('#102437');
    assert.deepEqual(painted.titles, [rgb(plan.head), rgb(plan.titles)]);
    assert.deepEqual(painted.odd.slice(0, 4), [plan.odd, plan.on[0].words, plan.on[0].code, plan.on[0].gate].map(rgb));
    assert.ok(painted.odd[4].startsWith(rgb(plan.edge)) && /inset/.test(painted.odd[4]), 'the bar at the edge: ' + painted.odd[4]);
    assert.deepEqual(painted.even, [plan.even, plan.on[1].words, plan.on[1].code, plan.on[1].gate].map(rgb));
    assert.deepEqual(painted.final, [rgb('#f28c00'), dark, dark, dark, 'none'], 'a status row has no touch of the set');
    assert.deepEqual(painted.delayed, [rgb('#edbb00'), dark]);
    assert.deepEqual(painted.line, line.split(' ').map(rgb));
    assert.deepEqual(faults, [], faults.length + '\n' + faults.slice(0, 40).join('\n'));
    assert.deepEqual([p.errors, p.refused], [[], []], 'nothing broke the rules of the page, and nothing was asked from outside');
  } finally { p.close(); }
});
