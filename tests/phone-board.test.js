'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24029 — THE PHONE BOARD (fids.html under 800px: the #mobileView card list)
//
// Redone 2026-10-10 (it was in poor shape): a slim header (the logo on the
// light surface, no card behind it; the clock; the board's band), Departures |
// Arrivals tabs instead of the list flipping by itself, one scrolling list,
// the board's own clock (12-hour on a board that leads in English) with the
// wall board's "+1", and the place name never cut with "…".
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = rd('fids-current/js/fids-core.js');
const HTML = rd('fids-current/fids.html');
const CSS = rd('fids-current/css/phone.css');

function fn(name) {
  const at = CORE.search(new RegExp('\\nfunction ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  let i = CORE.indexOf('{', at), d = 0;
  for (; i < CORE.length; i++) { if (CORE[i] === '{') d++; else if (CORE[i] === '}' && --d === 0) return CORE.slice(at + 1, i + 1); }
  throw new Error(name);
}

test('the phone stylesheet is loaded last, and the guard scans it', () => {
  const links = [...HTML.matchAll(/<link rel="stylesheet" href="css\/([^"?]+)/g)].map((m) => m[1]);
  assert.equal(links[links.length - 1], 'phone.css');
  assert.match(rd('tests/i18n/policy.js'), /'fids-current\/css\/phone\.css'/);
  assert.match(CSS, /@media \(max-width: 800px\)/, 'the width fids.css shows #mobileView at');
});

test('the tabs choose Departures or Arrivals; the list never flips by itself', () => {
  assert.match(HTML, /<button class="m-tab" id="mTabDep" role="tab" onclick="fidsMobileTab\('dep'\)"><\/button>/);
  assert.match(HTML, /<button class="m-tab" id="mTabArr" role="tab" onclick="fidsMobileTab\('arr'\)"><\/button>/);
  assert.match(fn('fidsMobileTab'), /setViewMode\(m\)/);
  assert.match(fn('advancePage'), /^function advancePage\(\) \{\s*\/\/[^\n]*\n[^\n]*\n\s*if \(viewMode === 'rotate' && _fidsPhoneList\(\)\) return;/);
  const rm = fn('renderMobile');
  assert.match(rm, /tD\.textContent = TL\('dep'\); tA\.textContent = TL\('arr'\);/, 'their words from the store, in the phone\'s language');
  assert.match(rm, /const PER = _fidsPhoneList\(\) \? _M_PHONE_ROWS : MOBILE_ROWS;/, 'one scrolling list on a phone');
});

test('times in the board\'s own clock, with the wall board\'s +1', () => {
  const clock = new Function('window', 'fidsEscHtml', fn('_mClock') + '; return _mClock;');
  const en = clock({ fidsFormatTime12: () => '3:09 PM' }, String);
  assert.equal(en('15:09'), '3:09<span class="cc-ap">PM</span>');
  const fr = clock({ fidsFormatTime12: () => '15:09' }, String);
  assert.equal(fr('15:09'), '15:09', 'a board that leads in another language reads 24-hour');
  const day = new Function('window', fn('_mDayPlus') + '; return _mDayPlus;');
  const plus = day({ FIDSGateDate: { dayOffset: () => 1 } });
  assert.equal(plus({ _sortTs: 1 }, 'America/Moncton'), '<sup class="cc-dayplus">+1</sup>');
  assert.equal(day({ FIDSGateDate: { dayOffset: () => 0 } })({ _sortTs: 1 }, 'America/Moncton'), '');
  assert.match(fn('renderMobileCompactCard'), /const timeMain = _mClock\(f\.time\) \+ _mDayPlus\(f, tz\);/);
});

test('a place name is never cut, and its code stays with it', () => {
  assert.match(CSS, /\.cc-city \{[^}]*white-space: normal !important;[^}]*text-overflow: clip !important;/);
  assert.match(fn('renderMobileCompactCard'), /\.replace\(\/\\s\\\|\\s\/g, '\\u00a0\|\\u00a0'\)/);
});

test('the header is slim: the logo with nothing behind it, the clock, the band', () => {
  assert.match(CSS, /\.fids-airport-pill \{[^}]*background: none !important; box-shadow: none !important;/);
  assert.match(CSS, /\.fids-board-icon \{[^}]*background: none !important;/, 'no disc behind the board glyph');
  assert.match(CSS, /\.fids-banner \{[^}]*position: sticky !important;/);
});

// ── v24267 — THE CARD ──────────────────────────────────────────────────────
// What the time is; the time, big, with the status at the end of its line;
// under the time the gate, as big; beside the gate the airline with its
// flight number, then the place. The card is drawn here by the board's own
// code (its words, its clock and its flight number), over a stub of the look-ups.
const LS = (() => {
  const at = CORE.indexOf('\n  depTime:'), from = CORE.lastIndexOf('\nconst LS', at) < 0 ? -1 : CORE.lastIndexOf('\nconst LS', at);
  const word = (k) => { const m = new RegExp('\\n\\s*' + k + '\\s*:\\s*(\\{[^}]*\\})').exec(CORE.slice(from < 0 ? 0 : from)); assert.ok(m, k); return new Function('return ' + m[1])(); };
  return { depTime: word('depTime'), arrTime: word('arrTime'), gateDep: word('gateDep'), gateArr: word('gateArr') };
})();
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
function cards(lang) {
  const env = {
    window: {}, TOMORROW_WX: { SDQ: { current: { temp: -3 } } }, displayTemp: (t) => t + '°C',
    TLbi: (k) => LS[k][lang || 'en'], fidsEscHtml: (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    mkCardLogo: (code, name) => (code ? '<img class="lg" alt="' + (name || code) + '">' : (name ? '<span class="card-logo-fb">' + name + '</span>' : '')),
    _mobileBuildContext: (f) => ({ loc: 'x', cityDisplay: 'Santo Domingo | SDQ', acc: 'a', cls: 's-x', _hasGate: !!(f.gate && f.gate !== '—'), stTxt: f.st, flightDisplay: f.flight }),
    _mDayPlus: () => ''
  };
  const k = Object.keys(env);
  return new Function(...k, fn('_mClock') + fn('_fidsRowBelt') + fn('_mobilePlaceToGo') + fn('_mobileFlightNo') + fn('renderMobileCompactCard') + '; return renderMobileCompactCard;')(...k.map((x) => env[x]));
}
// The card as its boxes: a name for each element by its class, with its text
// and the boxes it stands in
function boxes(html) {
  const out = {}, open = []; let m;
  const re = /<(\/?)([a-z]+)((?:"[^"]*"|[^">])*)>|([^<]+)/g;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) { for (const o of open) o.text += m[4]; continue; }
    if (m[1]) { open.pop(); continue; }
    const c = /class="([^"]*)"/.exec(m[3]), e = { cls: c ? c[1].trim().split(/\s+/)[0] : m[2], text: '', attrs: m[3], within: open.map((o) => o.cls) };
    out[e.cls] = e; if (m[2] !== 'img') open.push(e);
  }
  assert.equal(open.length, 0, 'every box closed');
  for (const e of Object.values(out)) e.text = e.text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  return out;
}
const flight = (o) => Object.assign({ flight: 'AC8998', airline: 'AC', time: '15:09', upd: '16:25', status: 'delayed', st: 'Delayed · 16:25', gate: 'E71B', _locIata: 'SDQ' }, o);

test('every time on the card has its word: Departure or Arrival over the scheduled one, the status beside the new one', () => {
  for (const L of LANGS) {
    const draw = cards(L);
    for (const dep of [true, false]) {
      const html = draw(flight(), dep, 'YQM', 'America/Moncton', 0), b = boxes(html);
      assert.equal(b['cc-time-l'].text, LS[dep ? 'depTime' : 'arrTime'][L], L);
      assert.equal(b['cc-time-main'].text, '15:09');
      assert.ok(html.indexOf('cc-time-l') < html.indexOf('cc-time-main'), 'the word first');
      // the new time once, in the status, and no arrow to a time with nothing to say what it is
      assert.equal(html.split('16:25').length - 1, 1, 'the new time stands once');
      assert.equal(b['cc-status'].text, 'Delayed · 16:25');
      assert.doesNotMatch(html, /→|cc-time-arrow/);
    }
  }
  // every time printed is inside one of the two
  const b = boxes(cards()(flight(), true, 'YQM', 'America/Moncton', 0));
  for (const [k, e] of Object.entries(b)) if (/\d\d:\d\d/.test(e.text)) assert.ok(/^(mobile-compact|cc-time|cc-time-main|cc-mid|cc-status)$/.test(k), k);
});

test('the gate under its word; on arrivals the carousel, as the board prints it', () => {
  const draw = cards(), at = (o, dep) => boxes(draw(flight(o), dep, 'YQM', 'America/Moncton', 0));
  const says = (b) => (b['cc-gate'] ? b['cc-gate-l'].text + ' ' + b.bdi.text : '');
  assert.equal(says(at({}, true)), 'Gate E71B');
  assert.equal(says(at({ _belt: '4' }, false)), 'Carousel 4');
  assert.equal(says(at({ _belt: 'T3-12' }, false)), 'Carousel 12', 'without its terminal, as the Carousel column');
  assert.equal(says(at({ _belt: '4' }, true)), 'Gate E71B', 'a departure has no carousel');
  // the gate an arrival parks at keeps the word Gate: it was read as a carousel's number
  assert.equal(says(at({ _belt: '' }, false)), 'Gate E71B');
  for (const gate of ['', '—', null]) for (const dep of [true, false]) assert.equal(says(at({ gate }, dep)), '', 'nothing known: no word alone');
  for (const L of LANGS) assert.equal(boxes(cards(L)(flight({ _belt: '4' }), false, 'YQM', 'America/Moncton', 0))['cc-gate-l'].text, LS.gateArr[L], L);
  // right to left, a gate of two parts and a temperature keep their order
  assert.match(draw(flight(), true, 'YQM', 'America/Moncton', 0), /<b><bdi dir="ltr">E71B<\/bdi><\/b>/);
  assert.match(draw(flight(), true, 'YQM', 'America/Moncton', 0), /<span class="cc-meta-wx" dir="ltr">-3°C<\/span>/);
});

test('the flight number stands after its airline without the code of the airline', () => {
  const draw = cards(), no = (o) => boxes(draw(flight(o), true, 'YQM', 'America/Moncton', 0))['cc-meta-flight'];
  for (const [f, n] of [['AC8998', '8998'], ['AC 8998', '8998'], ['4N527', '527'], ['9K1234', '1234'], ['U28500', '8500'], ['B6123', '123'], ['EZY123', '123'], ['AC8800Z', '8800Z'], ['ac-77', '77'],
    ['527', '527'], ['N123AB', 'N123AB'], ['CGABC', 'CGABC'], ['', '']]) assert.equal(no({ flight: f }).text, n, f);
  // an airline by its name alone loses the code too; a flight with no airline to print keeps it
  assert.equal(no({ airline: '', _airlineName: 'Air North', flight: '4N527' }).text, '527');
  assert.equal(no({ airline: '', _airlineName: '', flight: 'QX2211' }).text, 'QX2211');
  // right after the airline, in its box, so a name of two lines keeps it after its last word
  assert.match(draw(flight(), true, 'YQM', 'America/Moncton', 0), /<div class="cc-logo-row"><img[^>]*><\/div>\s*<span class="cc-meta-flight">8998<\/span>\s*<\/div>/);
  const rules = CSS.replace(/(:not\(#_\))+/g, '');
  for (const sel of ['.cc-logo-row', '.card-logo-fb']) assert.match(rules, new RegExp('body \\.mobile-compact \\' + sel + ' \\{ display: inline !important;'), sel + ' runs on into the number');
});

// v24265 — a status pill stood on the airline's name or lettering: on a 390px phone with
// two languages one card in three had its name under "Delayed · En retard · 4:25 PM".
test('the status is never in a box with the airline: it stands on the line of the time, one layout for all', () => {
  const b = boxes(cards()(flight(), true, 'YQM', 'America/Moncton', 0));
  assert.deepEqual(b['cc-status'].within, ['mobile-compact', 'cc-mid']);
  for (const k of ['lg', 'cc-logo-row', 'cc-meta-flight']) assert.ok(b[k].within.includes('cc-top'), k);
  assert.ok(!b['cc-status'].within.includes('cc-top'));
  const rules = CSS.replace(/(:not\(#_\))+/g, '');
  assert.doesNotMatch(rules, /\.cc-status \{[^}]*(grid-column|position:|z-index)/, 'never laid over the name');
  assert.match(rules, /\.cc-status \{[^}]*margin-inline-start: auto !important;/, 'at the end of its line');
  // no second layout, and nothing that measures the list to choose one
  assert.doesNotMatch(CSS + CORE, /cc-tight|_fidsPhoneFit/);
  // the number, the time and the gate: 17 px beside the lettering, 24 and 24
  const px = (sel) => +new RegExp('body \\.mobile-compact ' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{[^}]*font-size: (\\d+)px').exec(rules)[1];
  assert.equal(px('.cc-time-main'), px('.cc-gate b'), 'the gate as big as the time');
  assert.ok(px('.cc-meta-flight') >= px('.card-logo-fb'), 'the number as big as the name');
});

test('the rules of the card before this one are gone', () => {
  const old = rd('fids-current/css/mobile-display.css');
  for (const c of ['cc-time-arrow', 'cc-meta-sep', 'cc-meta-gate']) for (const [n, t] of [['mobile-display.css', old], ['phone.css', CSS], ['fids-core.js', CORE]]) assert.ok(!t.includes(c), c + ' in ' + n);
  assert.doesNotMatch(old, /\.cc-meta \{/);
});

test('a status on two lines breaks between its phrases, never inside one', () => {
  const m = /const stWhole = (String\(stTxt[^\n]*);\n/.exec(CORE);
  const whole = new Function('stTxt', 'return ' + m[1] + ';');
  assert.equal(whole('Letzter Aufruf · Última chamada'), 'Letzter\u00a0Aufruf · Última\u00a0chamada');
  assert.equal(whole('Delayed · En retard · 4:25 PM'), 'Delayed · En\u00a0retard · 4:25\u00a0PM');
  assert.equal(whole('On time'), 'On\u00a0time');
  assert.equal(whole(''), '');
});

// v24268 — the tap as a person makes it: the card as it is drawn, its own onclick, the road of
// menu.js to the screen. The flight was rebuilt from the card, which carried no belt, so a card
// that read Carousel 2 answered "has no carousel yet"
const MENU = rd('fids-current/js/menu.js');
function menuFn(name) {
  const at = MENU.indexOf('\nfunction ' + name + '('); assert.ok(at >= 0, name + ' in menu.js');
  return MENU.slice(at + 1, MENU.indexOf('\n}\n', at) + 2);
}
function tapped(html, withMenu) {
  const tag = /<(?:div class="mobile-compact|tr)[^>]*>/.exec(html)[0];
  const at = {}; for (const m of tag.matchAll(/ ([a-z-]+)="([^"]*)"/g)) at[m[1]] = m[2].replace(/&quot;/g, '"');
  const el = { getAttribute: (k) => (k in at ? at[k] : null) }, out = { went: '', said: '' };
  const window = { location: { set href(v) { out.went = v; } } };
  const env = {
    window, el, event: { stopPropagation() {} }, document: { getElementById: (id) => (id === 'apSel' ? { value: 'YQM' } : null) },
    data: { dep: [{ gate: '4' }], arr: [] }, alert: (t) => { out.said = t; }, _flightToast: (t) => { out.said = t; },
    fidsBarNotYet: (dir, flight) => dir + ' ' + flight + ' not yet'
  };
  const k = Object.keys(env);
  new Function(...k, fn('_fidsBoardLink') + fn('fidsRowClick') + fn('fidsMobileCardClick')
    + (withMenu ? menuFn('_navigateToFlight') + menuFn('_menuBoardUrl') : '')
    + '; (function () { ' + at.onclick + ' }).call(el);')(...k.map((x) => env[x]));
  return out.went || out.said;
}

test('a tap on an arrival opens the carousel its card shows, never the gate the plane parks at', () => {
  const draw = cards();
  const tap = (o, dep, menu) => tapped(draw(flight(o), dep, 'YQM', 'America/Moncton', 0), menu);
  for (const menu of [true, false]) {
    assert.equal(tap({ gate: '4', _belt: '2' }, false, menu), 'bids.html?ap=YQM&belt=2');
    assert.equal(tap({ gate: '4', _belt: 'T3-12' }, false, menu), 'bids.html?ap=YQM&belt=T3-12', 'the screen is asked by the whole name of the belt');
    assert.equal(tap({ gate: '4', _belt: 'C-C4, C5' }, false, menu), 'bids.html?ap=YQM&belt=C-C4%2C%20C5', 'bags on two belts');
    for (const none of ['', null, '—']) assert.equal(tap({ gate: '4', _belt: none }, false, menu), 'arr AC8998 not yet', 'no carousel known: it says so, and the gate is not one');
    assert.equal(tap({ gate: '4', _belt: '2' }, true, menu), 'gids.html?ap=YQM&gate=4');
    assert.equal(tap({ gate: '', _belt: '2' }, true, menu), 'dep AC8998 not yet');
  }
});

test('a row of the wide board carries the same belt', () => {
  const m = /var _rowAttrs = ([\s\S]*?);\n/.exec(CORE);
  const row = (f, isDep) => new Function('f', 'isDep', '_rowDir', '_rowGate', fn('_fidsRowBelt') + '; return ' + m[1] + ';')(f, isDep, isDep ? 'dep' : 'arr', String(f.gate || ''));
  const tap = (f, isDep, menu) => tapped('<tr' + row(f, isDep) + '>', menu);
  for (const menu of [true, false]) {
    assert.equal(tap({ flight: 'AC8998', origin: 'Toronto', gate: '4', _belt: '2' }, false, menu), 'bids.html?ap=YQM&belt=2');
    assert.equal(tap({ flight: 'AC8998', origin: 'Toronto', gate: '4', _belt: null }, false, menu), 'arr AC8998 not yet');
    assert.equal(tap({ flight: 'AC8998', dest: 'Toronto', gate: '4', _belt: '2' }, true, menu), 'gids.html?ap=YQM&gate=4');
  }
  // what a feed writes in a belt stays inside its attribute
  assert.match(row({ flight: 'X1', gate: '', _belt: '2" onclick="x' }, false), / data-belt="2&quot; onclick=&quot;x"/);
});

test('one word for the carousel on the phone and the boards, in the nine languages', () => {
  const STORE = require('../fids-current/js/board-strings.js');
  for (const L of LANGS) assert.equal(STORE.bs('appBelt', L), STORE.bs('colBelt', L), L);
});

test('in the dark every status of the phone list has colours of its own', () => {
  const css = rd('fids-current/css/mobile-display.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const at = css.indexOf('(prefers-color-scheme: dark)');
  assert.ok(at > 0);
  const of = (t) => new Set([...t.matchAll(/\.cc-status\.(p-[a-z]+)/g)].map((m) => m[1]));
  const light = of(css.slice(0, at)), dark = of(css.slice(at));
  assert.ok(light.size >= 12, 'the statuses are read: ' + light.size);
  assert.deepEqual([...light].filter((c) => !dark.has(c)), []);
});

// v24286 — from 701px the wall board comes in (display-overrides.css,
// flight-display.css, menu.css and their scripts), while the card list runs to
// 800px (fids.css). A tablet held upright (744 or 768px) got a white clock on
// the white header, the date over the logo, the holiday band over all of it,
// no red strip in the Acadian season, the visitor bar. phone.css holds each of
// those at its 700px value, and the scripts take the same 800px from
// window.ocPhoneMaxW, which fids.html sets before any of them runs.
test('701 to 800px: the phone list stays the phone list, over every look', () => {
  const FIDSCSS = rd('fids-current/css/fids.css');
  const OVR = rd('fids-current/css/display-overrides.css');
  assert.match(FIDSCSS, /@media \(max-width: 800px\) \{\n  \/\* Hide desktop table \*\/\n  \.content-area \{ display: none !important; \}\n  \/\* Show mobile cards \*\/\n  #mobileView \{ display: flex !important; \}/, 'the card list runs to 800px');
  const at = CSS.indexOf('@media (min-width: 701px) and (max-width: 800px) {');
  assert.ok(at > 0, 'the 701 to 800px block');
  let d = 0, end = -1;
  for (let i = CSS.indexOf('{', at); i < CSS.length; i++) { if (CSS[i] === '{') d++; else if (CSS[i] === '}' && --d === 0) { end = i; break; } }
  const block = CSS.slice(at, end + 1).replace(/\/\*[\s\S]*?\*\//g, '');
  const ids = (sel) => (sel.match(/:not\(#_\)/g) || []).length + (sel.match(/#[A-Za-z]/g) || []).length;
  const rules = block.slice(block.indexOf('{') + 1).split('}').map((r) => r.slice(0, r.lastIndexOf('{'))).filter((r) => r.trim());
  const sels = rules.join(',').split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
  assert.ok(sels.length >= 30, sels.length + ' selectors');
  // the strongest rule of the wall board over the header (the holiday band), and every header selector here beats it
  const holiday = [...OVR.matchAll(/html body\[data-fids-holiday="(?:new-year|christmas-snow|thanksgiving-ca)"\][^{,]*/g)].map((m) => ids(m[0]));
  assert.ok(holiday.length >= 6);
  const strong = sels.filter((x) => /fids-banner|#mbarHotzone|^html(?::not\(#_\))+$/.test(x) || /^html:not\(\.fids-signed-in\)/.test(x));
  assert.ok(strong.length >= 25, strong.length);
  for (const x of strong) assert.ok(ids(x) >= 30 && ids(x) > Math.max(...holiday), x.slice(-70) + ': ' + ids(x) + ' ids, the holiday band has ' + Math.max(...holiday));
  // the rules that keep the selectors of their 700px source, on purpose
  for (const x of sels.filter((y) => !strong.includes(y))) assert.match(x, /^\.ctrl\b|#fidsFeedNotice \.ffn-half$|#panelEmpty\.fids-feed-down \.ffn-half$/, x);
  const N30 = ':not\\(#_\\)'.repeat(30);
  for (const rule of [
    /\.fids-banner \{ border-radius: 0 !important; background: var\(--ph-head\) !important; background-image: none !important; \}/,
    /\.fids-banner::after \{ display: none !important; \}/,
    /\.fids-banner #clockDate \{ display: none !important; \}/,
    /\.fids-banner \.fids-banner-time-block \{ justify-content: normal !important; border-radius: 0 !important; z-index: 2 !important; \}/,
    // the clock: the wall board paints it white with -webkit-text-fill-color
    /\.fids-banner :is\(\.fids-banner-time-block, \.fids-banner-time-block \*, \.fids-banner-time, \.fids-banner-date, \.fids-banner-time-text\) \{ -webkit-text-fill-color: currentColor !important; \}/,
    new RegExp('html body\\[data-fids-banner="silk"\\]' + N30 + ' \\.fids-banner :is\\(\\.fids-banner-time-block, \\.fids-banner-time-block \\*, \\.fids-banner-time, \\.fids-banner-date, \\.fids-banner-time-text\\) \\{ -webkit-text-fill-color: #14213a !important; \\}'),
    /\.fids-banner \.fids-airport-pill :is\(\.fids-airport-iata, \.fids-airport-name\) \{ -webkit-text-fill-color: currentColor !important; \}/,
    /#hdrBoard \{ display: block !important; flex-direction: row !important;/,
    /#hdrBoard > \.fbl-fr \{ display: inline !important; font-size: inherit !important; line-height: inherit !important;/,
    /#hdrBoard > \.fbl-fr::before \{ content: ' \\00b7 ' !important;/,
    /\.fids-banner \.fids-board-icon::before \{ content: '' !important; display: block !important; \}/,
    new RegExp('html body\\.fids-acadian' + N30 + ' \\.fids-banner \\.fids-banner-board \\{ background: #D21034 !important; \\}'),
    new RegExp('html body\\[data-fids-holiday="thanksgiving-ca"\\]' + N30 + ' \\.fids-banner \\.fids-board-icon \\{ width: 24px !important; height: 24px !important; \\}'),
    /html:not\(\.fids-signed-in\) body(?::not\(#_\)){30} #mbarHotzone \{ display: none !important;/,
    /html(?::not\(#_\)){30} \{ overflow-y: auto !important; \}/
  ]) assert.match(block, rule);
  // the colours held are the ones the 700px page draws
  assert.match(OVR, /body\[data-fids-banner="silk"\](?::not\(#_\))+ \.fids-banner-time-block \*,[\s\S]{0,1500}?color: #14213a !important;\n  -webkit-text-fill-color: #14213a !important;/, 'the silk ink of v23215');
  assert.match(OVR, /body\.fids-acadian \.fids-banner-board \{\n  background: #D21034 !important;\n\}/, 'the Acadian red strip');
  // every holiday layer the wall board puts in the band is hidden here
  const layers = new Set([...OVR.matchAll(/#fidsBanner > (?:div)?\.((?:xs|ny|tg)-[a-z-]+)/g)].map((m) => m[1]));
  assert.ok(layers.size >= 9, [...layers].join(' '));
  for (const l of layers) assert.ok(block.includes('.fids-banner > .' + l + ',') || block.includes('.fids-banner > .' + l + ' {'), 'hidden: ' + l);
});

test('the scripts take the 800px of the phone list from the page, and only fids.html sets it', () => {
  const head = HTML.slice(0, HTML.indexOf('</head>'));
  const set = head.indexOf('<script>window.ocPhoneMaxW = 800;</script>');
  assert.ok(set > 0, 'fids.html sets its phone width in its head');
  assert.ok(set < head.indexOf('js/board-strings.js'), 'before board-strings.js reads it');
  for (const page of ['gids.html', 'bids.html', 'traffic.html', 'app.html', 'menu.html', 'index.html']) {
    assert.doesNotMatch(rd('fids-current/' + page), /ocPhoneMaxW/, page + ' keeps its own widths');
  }
  const BS = rd('fids-current/js/board-strings.js');
  assert.match(BS, /if \(dw < \(family === 'fids' \? 800 : 700\) \|\| dw <= \(\+window\.ocPhoneMaxW \|\| 0\)\) return '';/, 'a saved design: not on the phone list');
  // the languages are not the layout: a tablet keeps the board pair it showed (one language under 700px only)
  assert.match(BS, /phone = \(window\.innerWidth \|\| document\.documentElement\.clientWidth\) < 700;\n\s+if \(phone\) \{/, 'the boot languages: one language under 700px, as before');
  assert.match(CORE, /function _ocPhonePage\(\) \{\n  try \{ var m = \+window\.ocPhoneMaxW \|\| 0, w = window\.innerWidth \|\| 0; return m > 0 && w > 0 && w <= m; \} catch \(e\) \{ return false; \}\n\}/);
  assert.match(CORE, /phone: \(window\.innerWidth \|\| document\.documentElement\.clientWidth\) < 700, phoneSaved/, 'the board languages: as before');
  assert.match(CORE, /var _isMobile = \(window\.innerWidth \|\| document\.documentElement\.clientWidth\) < 700;\n\s+if \(!_isMobile\) return;/, 'the language lock: under 700px, as before');
  assert.match(CORE, /if \(!mq\.matches \|\| _ocPhonePage\(\)\) return;/, 'the kiosk scroll pin leaves the phone list alone');
  assert.equal((CORE.match(/fr\.width < 700 \|\| _ocPhonePage\(\) \|\| H < 48/g) || []).length, 2, 'no fall leaves, no snow over the phone list');
  assert.match(CORE, /fr\.width >= 700 && !_ocPhonePage\(\) && H >= 48/, 'no New Year art over it');
  assert.match(rd('fids-current/js/board-design.js'), /return !!w && \(w < \(FAMILY === 'fids' \? 800 : 700\) \|\| w <= \(\+root\.ocPhoneMaxW \|\| 0\)\);/);
  assert.match(rd('fids-current/js/remembrance.js'), /if \(!look \|\| window\.innerWidth < 800 \|\| window\.innerWidth <= \(\+window\.ocPhoneMaxW \|\| 0\)\) \{ clear\(\); return; \}/);
  assert.match(rd('fids-current/js/menubar.js'), /var WIDE_PX = Math\.max\(700, \+window\.ocPhoneMaxW \|\| 0\);/);
  assert.match(rd('fids-current/js/fids-earth.js'), /function narrowPage\(pageW\) \{ return pageW < MIN_PAGE_W \|\| pageW <= \(\+root\.ocPhoneMaxW \|\| 0\); \}/, 'no planet under the phone list');
  // a turned TV is a wall board: its short side (720, 768, 800px) is never the phone list
  const rotAt = head.indexOf("Object.defineProperty(window, 'innerHeight', { get: function () { return w0; } });");
  assert.ok(rotAt > set, 'the turned TV script runs after the phone width is set');
  assert.match(head.slice(rotAt, rotAt + 600), /\} catch \(e2\) \{\}\n(?:\s*\/\/[^\n]*\n)+\s*window\.ocPhoneMaxW = 0;/, 'and sets it back to none');
  assert.match(CORE, /function _fidsPhoneList\(\) \{\n(?:\s*\/\/[^\n]*\n)+\s*try \{ if \(\/\\bfids-rot\(90\|270\)\\b\/\.test\(document\.documentElement\.className\)\) return false; \} catch \(e\) \{\}/, 'nor the phone list test of fids-core');
  assert.match(head, /window\.innerHeight > window\.innerWidth && window\.innerWidth > 800\)\) \{\n\s+de\.classList\.add\('fids-portrait'\);/, 'no portrait kiosk class on the phone list');
  assert.match(head, /get\('floor'\) !== 'classic' && \(window\.innerWidth \|\| 0\) >= 800 && \(window\.innerWidth \|\| 0\) > \(\+window\.ocPhoneMaxW \|\| 0\)\) \{/, 'no planet wait on the phone list');
  // the one test, run: 800 is the phone list on fids.html, and a page without the setting is no phone here
  const fn = CORE.slice(CORE.indexOf('function _ocPhonePage()'), CORE.indexOf('\n}\n', CORE.indexOf('function _ocPhonePage()')) + 2);
  const run = (w, m) => new Function('window', fn + '\nreturn _ocPhonePage();')({ innerWidth: w, ocPhoneMaxW: m });
  assert.deepEqual([390, 700, 744, 768, 800, 801, 1680].map((w) => run(w, 800)), [true, true, true, true, true, false, false]);
  assert.deepEqual([390, 700, 768].map((w) => run(w, undefined)), [false, false, false]);
});
