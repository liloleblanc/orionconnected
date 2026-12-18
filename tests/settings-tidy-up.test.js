'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// TIDY-UP (v24226): what was taken out of the old staff menu, and why it
// stays out.
//
// Taken out by decision, not by accident:
//   - the three Display Options tick boxes of Customize (Hide airline code in
//     flight #, Hide weather column, Airline column: emblem only). A fresh
//     browser showed them unticked and one click sent all three, switching
//     the other two off for the whole airport. The settings page sets them.
//   - Delete config of the Airport tab. One click wiped the whole look of the
//     airport while its warning named three things. The worker refuses it.
//   - four options that did nothing on any screen: Display Mode (Auto, Light,
//     Dark), Logo Position: Center (it drew as Left), the Accent swatch of
//     Custom Colors (nothing paints the accent), and Long name (nothing shows
//     it).
// Stored values are left as they are: nothing here deletes or rewrites them.
// The links between the menu and the settings page are held in
// menu-signed-in-only.test.js (the bar and the console) and
// settings-page.test.js (the page).
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU_HTML = read('fids-current', 'menu.html');
const MENU = read('fids-current', 'js', 'menu.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MOBILE_CSS = read('fids-current', 'css', 'mobile-display.css');
const BAGS_CSS = read('fids-current', 'css', 'baggage-display.css');
const PAGE = read('settings-site', 'public', 'settings.js');

// A function, by name, matched brace for brace, past strings and comments.
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'the source must define ' + name);
  const start = m.index + m[1].length;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}
// HTML comments are stripped until none is left, so a marker split around a
// comment cannot join into a new one.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');

// every page and script of the boards, for the ids that must be gone everywhere
function boardFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['logos', 'data', 'holidays', 'fonts', 'images', 'img', 'media', 'video', 'videos'].includes(e.name)) walk(p); }
      else if (/\.(html|js)$/.test(e.name)) out.push(p);
    }
  };
  walk(FC);
  return out;
}

// ── q4: the two risky things ───────────────────────────────────────────────

test('the three Display Options tick boxes are gone from Customize, and the two lists beside them stay', () => {
  const html = noComments(MENU_HTML);
  for (const id of ['cuHidePrefix', 'cuHideWeather', 'cuAirlineEmblem']) {
    assert.doesNotMatch(html, new RegExp('id="' + id + '"'), id + ' is not in the menu');
    assert.doesNotMatch(noComments(MENU), new RegExp(id), id + ' is not read or painted');
  }
  assert.doesNotMatch(html, /Hide airline code in flight #|Hide weather column|Airline column: emblem only/);
  // the section keeps its other two choices, and says where the three are now
  const at = html.indexOf('data-sec="display-opts">Display Options</div>');
  assert.ok(at > 0, 'the Display Options section stays');
  const sec = html.slice(at, html.indexOf('data-sec=', at + 30));
  assert.match(sec, /id="cuWxIcons"/, 'Weather icons stays');
  assert.match(sec, /id="cuFloor"/, 'the bottom of the board stays');
  assert.match(sec, /Flight numbers, the airline column and the weather column are set on the <a href="https:\/\/settings\.orionconnected\.com\/" target="_blank" rel="noopener noreferrer"/);
});

test('a save from Customize sends none of the three, nor a display mode, and leaves what this browser keeps of them', () => {
  // the fields the old menu sends to the airport
  const push = /\['theme', 'customColors', 'font', 'logoPosition', 'logoSize', 'wxIcons'\]\s*\.forEach\(/.exec(MENU);
  assert.ok(push, 'the list of fields the menu sends');
  assert.doesNotMatch(lift(MENU, '_cuReadForm'), /hideAirlinePrefix|hideWeather|airlineStyle|displayMode/, 'the form reads none of them');
  assert.doesNotMatch(lift(MENU, '_cuPaintForm'), /hideAirlinePrefix|hideWeather|airlineStyle|displayMode/, 'nor paints them');
  assert.match(MENU, /var _CU_VISITOR_LOOK = \['theme', 'customColors', 'font', 'logoPosition', 'wxIcons'\];/, 'nor offers to publish them');
  // a save merges the form over the copy this browser keeps, so a stored value stays as it was
  assert.match(lift(MENU, 'cuApplyAndSave'), /Object\.assign\(\{\}, saved, form\)|Object\.assign\(\{\}, _saved, form\)|Object\.assign\(\{\}, prev, form\)/);
  // the board still reads them: they are set on the settings page and kept per airport
  assert.match(CORE, /hasOwnProperty\.call\(_userCfg, 'hideAirlinePrefix'\)/, 'the board still reads hideAirlinePrefix');
  assert.match(CORE, /var _hideWx = _toggleVal\('hideWeather'\);/, 'and hideWeather');
  assert.match(CORE, /hasOwnProperty\.call\(_userCfgForStyle, 'airlineStyle'\)/, 'and airlineStyle');
});

// v24250 — Save airport config went too: the Airport tab of the old menu
// keeps the airline logo overrides only. The name and the logo of the airport
// are saved on the settings page (Airport), by an Admin or a Manager of it.
test('Delete config is gone from the Airport tab, and so is Save airport config: the settings page saves the name', () => {
  assert.doesNotMatch(noComments(MENU_HTML), /acDeleteAirportConfig|>Delete config</);
  assert.doesNotMatch(noComments(MENU_HTML), /acSaveAirportConfig|>Save airport config</);
  assert.doesNotMatch(noComments(MENU), /function acSaveAirportConfig\(/);
  assert.match(MENU_HTML, /<a href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>Airport<\/a>: the airport name, the airport logo and dry dock\./);
  assert.match(PAGE, /save\(airportChange\('name', code, \{ displayName: name \}/, 'the settings page saves the name');
  for (const f of boardFiles()) assert.doesNotMatch(noComments(fs.readFileSync(f, 'utf8')), /acDeleteAirportConfig/, path.relative(ROOT, f));
  assert.doesNotMatch(MENU, /method: 'DELETE'[^\n]*airport-config|airport-config[^\n]*method: 'DELETE'/);
});

// The worker over a store in memory, with a sign-in made up per run.
async function worker() {
  const { default: w } = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const mem = () => {
    const m = new Map();
    return { m, async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
      async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
      async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true }; } };
  };
  const password = crypto.randomBytes(9).toString('hex');
  const person = (role) => {
    const salt = crypto.randomBytes(16);
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256');
    return JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: hash.toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' });
  };
  const deleted = [];
  const env = {
    FIDS_USERS: mem(), FIDS_LIVE_FLIGHTS: mem(), CITY_BG_CACHE: mem(), JWT_SECRET: crypto.randomBytes(24).toString('hex'),
    FIDS_ASSETS: { async put() {}, async delete(k) { deleted.push(k); } }
  };
  env.FIDS_USERS.m.set('user:admin', person('admin'));
  env.FIDS_USERS.m.set('user:desk', person('operator'));
  const cfg = { displayName: 'Greater Moncton', longName: 'Kept as it is', displayMode: 'light', logoPosition: 'center', theme: 'custom',
    customColors: { accent: '#0d0d0d', hdr: '#111111', hdrText: '#ffffff', bg: '#000000', rowOdd: '#ffffff', rowEven: '#f4f4f5', text: '#111111' },
    hideAirlinePrefix: true, logo: { url: 'https://example.test/logo.png', r2Key: 'airport-logos/YQM.png' } };
  env.FIDS_USERS.m.set('airport:YQM', JSON.stringify(cfg));
  const call = (p, o = {}) => w.fetch(new Request('https://fids-proxy.test' + p, o), env, { waitUntil() {}, passThroughOnException() {} });
  const login = async (username) => (await (await call('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })).json()).token;
  return { env, call, login, cfg, deleted };
}

test('the worker refuses to delete an airport config, for an Admin too, and deletes nothing', async () => {
  const s = await worker();
  const before = s.env.FIDS_USERS.m.get('airport:YQM');
  const admin = await s.login('admin');
  assert.ok(admin, 'an Admin signed in');
  for (const [who, token] of [['an Admin', admin], ['an Operator', await s.login('desk')], ['nobody', '']]) {
    const res = await s.call('/api/airport-config/YQM', { method: 'DELETE', headers: token ? { Authorization: 'Bearer ' + token } : {} });
    assert.notEqual(res.status, 200, who + ': refused');
    assert.ok(res.status >= 400 && res.status < 500, who + ': ' + res.status);
    assert.equal(s.env.FIDS_USERS.m.get('airport:YQM'), before, who + ': the config is untouched');
  }
  const res = await s.call('/api/airport-config/YQM', { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin } });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('Allow'), 'GET, PUT', 'the 405 names the methods still taken');
  assert.match((await res.json()).error, /settings page/, 'the refusal says where each setting is changed');
  assert.deepEqual(s.deleted, [], 'and the logo file is still there');
  // the rest of the airport config still works: the boards read it, an Admin saves it
  const got = await (await s.call('/api/airport-config/YQM')).json();
  assert.equal(JSON.stringify(got).includes('Greater Moncton'), true);
  const put = await s.call('/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: 'Moncton' }) });
  assert.equal(put.status, 200);
  const kept = JSON.parse(s.env.FIDS_USERS.m.get('airport:YQM'));
  assert.equal(kept.displayName, 'Moncton');
  // a save that no longer names them leaves the stored values of the removed options as they were
  assert.equal(kept.longName, 'Kept as it is');
  assert.equal(kept.displayMode, 'light');
  assert.equal(kept.logoPosition, 'center');
  assert.equal(kept.customColors.accent, '#0d0d0d');
  assert.equal(kept.hideAirlinePrefix, true);
  const W = read('workers', 'fids-proxy.js');
  assert.doesNotMatch(W, /handleDeleteAirport/, 'the code that deleted it is gone');
  assert.match(W, /if \(apMatch && request\.method === "DELETE"\) return refuseDeleteAirport\(origin\);/);
});

// ── q11: the four options that did nothing ─────────────────────────────────

test('Display Mode (phone light or dark) is gone from the menu, the board and the phone styles', () => {
  const html = noComments(MENU_HTML);
  for (const id of ['cuModeAuto', 'cuModeLight', 'cuModeDark']) assert.doesNotMatch(html, new RegExp('id="' + id + '"'), id);
  assert.doesNotMatch(html, /cuSetDisplayMode|Display Mode/);
  for (const fn of ['cuSetDisplayMode', 'cuSetDisplayModeUI', '_cuApplyDisplayMode']) assert.doesNotMatch(MENU, new RegExp('function ' + fn + '\\('), fn);
  assert.doesNotMatch(noComments(MENU), /_cuCurrentMode|displayMode/);
  // the board no longer sets the attribute from it (render() set it to dep or arr at every draw)
  assert.doesNotMatch(lift(CORE, 'applyAirportConfigToBoard'), /_pref\('displayMode'\)/);
  assert.match(CORE, /document\.body\.dataset\.fidsMode = mode;/, 'the board still marks the direction of its rows');
  // and the two blocks of the phone styles that only served it are gone
  assert.doesNotMatch(noComments(MOBILE_CSS), /data-fids-mode="(light|dark)"/);
  for (const f of ['fids.html', 'bids.html', 'gids.html', 'traffic.html']) {
    assert.match(read('fids-current', f), /css\/mobile-display\.css\?v=314"/, f + ' asks for the new phone styles');
  }
});

test('Logo Position: Center is gone; an airport that saved it is shown Left, as its board draws it, and keeps it', () => {
  assert.doesNotMatch(noComments(MENU_HTML), /id="cuPosCenter"|cuSetPosition\('center'\)/);
  // v24236 — Default is gone too (it was never sent, so it undid nothing):
  // tests/q12-leftovers-and-fonts.test.js
  for (const id of ['cuPosLeft', 'cuPosRight']) assert.match(MENU_HTML, new RegExp('id="' + id + '"'), id + ' stays');
  assert.doesNotMatch(noComments(BAGS_CSS), /data-fids-logo-position="center"/);
  // the pills, run: a saved center lights Left and is kept as it is until another is picked
  const pills = {};
  for (const n of ['Left', 'Right']) pills['cuPos' + n] = { on: false, classList: { toggle(c, v) { pills['cuPos' + n].on = !!v; } } };
  const ctx = { document: { getElementById: (id) => pills[id] || null }, _cuCurrentPos: '' };
  vm.createContext(ctx);
  vm.runInContext(lift(MENU, 'cuSetPositionUI'), ctx);
  ctx.cuSetPositionUI('center');
  assert.deepEqual([pills.cuPosLeft.on, pills.cuPosRight.on], [true, false], 'Left is lit');
  assert.equal(ctx._cuCurrentPos, 'center', 'and the stored value is not changed by painting');
  ctx.cuSetPositionUI('right');
  assert.deepEqual([pills.cuPosLeft.on, pills.cuPosRight.on], [false, true]);
  ctx.cuSetPositionUI('');
  assert.deepEqual([pills.cuPosLeft.on, pills.cuPosRight.on], [true, false], 'nothing saved: Left, as the board draws it');
  assert.equal(ctx._cuCurrentPos, '', 'and nothing is saved by painting');
});

test('the Accent swatch is gone; a saved palette keeps its accent when the other colours are saved', () => {
  assert.doesNotMatch(noComments(MENU_HTML), /id="cuColAccent"|id="cuColAccentHex"|<label>Accent<\/label>/);
  // v24236 — the Header BG swatch (cuColHdr) is gone the same way:
  // tests/q12-leftovers-and-fonts.test.js
  for (const id of ['cuColHdrText', 'cuColBg', 'cuColRowOdd', 'cuColRowEven', 'cuColText']) assert.match(MENU_HTML, new RegExp('id="' + id + '"'), id + ' stays');
  assert.doesNotMatch(noComments(MENU), /cuColAccent/);
  // the editor, run: load a palette, read it back
  const inputs = {};
  for (const id of ['cuColHdrText', 'cuColBg', 'cuColRowOdd', 'cuColRowEven', 'cuColText']) { inputs[id] = { value: '' }; inputs[id + 'Hex'] = { value: '' }; }
  inputs.cuPresetName = { value: '' };
  const ctx = { document: { getElementById: (id) => inputs[id] || null }, _cuContrastAudit() {} };
  vm.createContext(ctx);
  vm.runInContext(/var _cuEditorAccent = '';/.exec(MENU)[0] + /var _cuEditorHdr = '';/.exec(MENU)[0] + lift(MENU, '_cuLoadPresetIntoEditor') + lift(MENU, '_cuReadColorsFromEditor')
    + ';this.load = _cuLoadPresetIntoEditor; this.readBack = _cuReadColorsFromEditor;', ctx);
  assert.equal(ctx.readBack().accent, '#eab308', 'nothing loaded: the old starting value of the swatch');
  ctx.load({ colors: { accent: '#0d0d0d', hdr: '#123456', bg: '#000000' } });
  const c = ctx.readBack();
  assert.equal(c.accent, '#0d0d0d', 'the stored accent rides along unchanged');
  assert.equal(c.hdr, '#123456');
  ctx.load({ colors: { hdr: '#222222' } });
  assert.equal(ctx.readBack().accent, '#eab308', 'a palette with no accent gets the old starting value');
  // the board code that reads an accent is left as it was (nothing visible paints it)
  assert.match(CORE, /--fids-banner-accent/);
});

// v24250 — the short name (Display Name) left the old menu as well: the
// settings page has it (Airport, Airport name), and sends it alone.
test('Long name is gone from the Airport tab; the name is the settings page one, and a saved long name is not sent or changed', () => {
  assert.doesNotMatch(noComments(MENU_HTML), /id="acLongName"|>Long name</);
  assert.doesNotMatch(noComments(MENU_HTML), /id="acDisplayName"/, 'the old menu has no name field');
  assert.doesNotMatch(noComments(MENU), /acLongName|longName|acDisplayName/);
  assert.match(PAGE, /type: 'text', id: 'name', class: 'field', maxlength: '60'/, 'the settings page field, 60 at most as before');
  assert.match(PAGE, /airportChange\('name', code, \{ displayName: name \}/, 'the name is sent alone');
  // nothing on a board or in the menu shows one
  for (const f of boardFiles()) assert.doesNotMatch(noComments(fs.readFileSync(f, 'utf8')), /longName|acLongName/, path.relative(ROOT, f));
});

test('the settings page offers none of the four options and none of what was taken out', () => {
  const src = noComments(PAGE);
  assert.doesNotMatch(src, /displayMode|longName|logoPosition|airport-config\/[^'"]*'[^\n]*DELETE/);
  // the three Display Options choices are offered there (that is where they are set now)
  for (const f of ['hideAirlinePrefix', 'hideWeather', 'airlineStyle']) assert.match(src, new RegExp(f), 'the settings page sets ' + f);
});

test('every id taken out is gone from every page and script of the boards', () => {
  const gone = ['cuHidePrefix', 'cuHideWeather', 'cuAirlineEmblem', 'cuModeAuto', 'cuModeLight', 'cuModeDark', 'cuPosCenter', 'cuColAccent', 'acLongName', 'acDeleteAirportConfig', 'cuSetDisplayMode'];
  const files = boardFiles();
  assert.ok(files.length > 20, files.length + ' files');
  for (const f of files) {
    const src = noComments(fs.readFileSync(f, 'utf8'));
    for (const id of gone) assert.equal(src.includes(id), false, path.relative(ROOT, f) + ' still names ' + id);
  }
});
