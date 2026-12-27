/* ============================================================================
   settings-french.test.js - the settings page in English and in French.

   The page is settings-site/public/settings.js, with the words of the row
   colours in colours.js; its French is words-fr.js beside it, with the English sentence as the key. Held here:
   - every word the page writes has French, and every French entry is used,
     with the same {values} on both sides;
   - the French is written as Canadian French is, and a button named in a
     sentence has the name it has on the page;
   - the page is walked through in English, in French, and in a French where
     every one of our words is marked: no English is left, nothing that came
     from the server or a person is looked up, and what is sent is the same;
   - and a fourth time with the language changed after each step: nothing on
     the page stays in the language it was said in;
   - the language is the one picked in this browser, else the browser's, and
     changing it loses nothing.
   The stand-in browser and the real server are those of settings-page.test.js.
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = read('settings-site', 'public', 'settings.js');
const RULES = read('settings-site', 'public', 'colours.js');
const CSS = read('settings-site', 'public', 'settings.css');
const HTML = read('settings-site', 'public', 'index.html');
const WORKER = read('workers', 'fids-proxy.js');
const HOME = read('fids-current', 'js', 'home.js');
const FR = require('../settings-site/public/words-fr.js');
const BOARD = require('../fids-current/js/board-strings.js');

// The browser, the server and the page opener, without the tests under them.
const { make, open, walk, send, Element, NASTY, COLOURS, PNG_BYTES } = (() => {
  const src = read('tests', 'settings-page.test.js'), end = src.indexOf('// ═══ SAVING');
  assert.ok(end > 0, 'the stand-in browser comes before the first test');
  return new Function('require', '__dirname', src.slice(0, end) + '\nreturn { make, open, walk, send, Element, NASTY, COLOURS, PNG_BYTES };')(require, __dirname);
})();

/** The strings written in a script, comments and regular expressions left out. */
function literals(src) {
  const out = [];
  for (let i = 0, last = ''; i < src.length; i++) {
    const c = src[i];
    if (/\s/.test(c)) continue;
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out.push(new Function('return ' + src.slice(i, j + 1))());
      i = j; last = 'x'; continue;
    }
    if (c === '/' && /[(,=:[!&|?{};\n+]/.test(last)) {   // a regular expression, not a division
      let j = i + 1, set = false;
      while (set || src[j] !== '/') { if (src[j] === '\\') j++; else if (src[j] === '[') set = true; else if (src[j] === ']') set = false; j++; }
      i = j; last = 'x'; continue;
    }
    last = c;
  }
  return out;
}
const WRITTEN = [...new Set([...literals(PAGE), ...literals(RULES)])];
const fr = (english) => { assert.ok(Object.hasOwn(FR, english), 'no French for: ' + english); return FR[english]; };
const NBSP = '\u00A0';

// ═══ THE WORDS ═════════════════════════════════════════════════════════════

// Written on the page or sent, and not a word of ours to say: names that are
// the same in every language, and what only the browser or the server reads.
const NOT_SAID = new Set([
  'English', 'Français', 'Español', 'Deutsch', 'Italiano', 'Português',             // each language by its own name
  'Display Studio', 'Bricolage Grotesque', 'Possibility', 'AC Nord Display', 'AC Nord Text', 'Cabinet Grotesk',
  'Orion Nord', 'AC Heritage 1965',                                                  // v24298 - two more faces, names in every language
  'Toronto', 'Montréal', 'Esc',                                                      // the sample's cities; a key of the keyboard
  'Content-Type', 'Bearer ', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape', 'INPUT', 'TEXTAREA', 'SELECT', 'DELETE', 'PATCH',
  'use strict', 'not here: ', 'noopener noreferrer',
  '{what}'                                                                           // looked for in a sentence of the server (SERVER_SAYS)
]);
/** Is this literal words for a person (and not a class, a path, a code, the name of a font file)? */
const ASKS = (t) => /[A-Za-zÀ-ÿ]/.test(t) && !/^'/.test(t) && !/^[A-Z0-9]{2,4}$/.test(t) && !/^[MLAZ][\d. ]*$|^L60 60L$|^M-?[\d.]+[ ,]/.test(t) && (/^["{A-ZÀ-Þ]/.test(t) || /[a-z}] [a-z{]/i.test(t));

test('every word the page writes has French, and every French entry is used', () => {
  const { lists } = make({});
  // (a third word of an airport is its French name)
  const names = new Set([...lists.AIRPORTS, ...lists.AIRLINES].flat());
  // a class of two words is used in a class: '...' and has a rule in the stylesheet
  const isClass = (t) => /^[a-z-]+( [a-z-]+)+$/.test(t.trim()) && !Object.hasOwn(FR, t) && t.trim().split(' ').some((c) => CSS.includes('.' + c));
  const without = WRITTEN.filter((t) => ASKS(t) && !Object.hasOwn(FR, t) && !NOT_SAID.has(t) && !names.has(t) && !isClass(t));
  assert.deepEqual(without, [], 'no French yet (words-fr.js), or not a word of ours (NOT_SAID above)');
  const used = new Set(WRITTEN);
  assert.deepEqual(Object.keys(FR).filter((k) => !used.has(k)), [], 'French for words the page does not have');
  assert.deepEqual([...NOT_SAID].filter((t) => !used.has(t) || Object.hasOwn(FR, t) && t !== 'English'), [], 'NOT_SAID names only what is there');
  // the labels of the lists, whatever way they are written
  for (const [name, list] of Object.entries(lists)) {
    if (/^SERVER_/.test(name)) { list.forEach(fr); continue; }
    if (!Array.isArray(list) || /^(AIRPORTS|AIRLINES|BOARD_LANGS|COLOUR_KEYS|QUEBEC|ENGLISH_SPANISH)$/.test(name)) continue;
    for (const row of list.flatMap((x) => (x.items ? [{ label: x.group }, ...x.items] : [x]))) {
      for (const k of ['label', 'more', 'one', 'note']) if (typeof row[k] === 'string' && !NOT_SAID.has(row[k])) fr(row[k]);
    }
  }
});

test('each French sentence has the {values} of the English one', () => {
  const values = (t) => [...new Set(t.match(/\{\w+\}/g) || [])].sort();
  for (const [en, words] of Object.entries(FR)) {
    assert.deepEqual(values(words), values(en), en);
    assert.ok(words.trim() && words === words.trim(), en);
  }
});

test('the French is written as Canadian French is', () => {
  for (const [en, words] of Object.entries(FR)) {
    const at = en + ' -> ' + words;
    assert.doesNotMatch(words, /'|"/, 'the apostrophe is ’ and the quotation marks « »: ' + at);
    assert.doesNotMatch(words, /\s[?!;.,]/, 'no space before ? ! ; . ,: ' + at);
    assert.doesNotMatch(words, /[^\u00A0]:(?!\d|\/)/, 'a space that does not break before ":": ' + at);
    assert.doesNotMatch(words, /«(?!\u00A0)|[^\u00A0]»/, 'and inside « »: ' + at);
    assert.equal((words.match(/«/g) || []).length, (words.match(/»/g) || []).length, at);
    assert.doesNotMatch(words, /(?<!\p{L})(tu|ton|ta|tes|toi)(?!\p{L})/iu, 'vous: ' + at);
    assert.doesNotMatch(words, /  |\d\s(?:KB|MB)\b/, at);
    // it ends as the English does: a sentence with its full stop, a name without
    const end = (t) => (/(\.\.\.|[.?:,])$/.exec(t) || [''])[0];
    if (en !== 'Signed in as') assert.equal(end(words), end(en), at);
  }
  // a verb for a button: what is pressed is in the infinitive
  for (const press of ['Save', 'Cancel', 'Close', 'Remove', 'Remove it', 'Delete it', 'Take off', 'Change', 'Up', 'Down', 'Search', 'Undo it', 'Sign in', 'Sign out', 'Add', 'Add it', 'Add a screen', 'Add a file', 'Add a person', 'Upload', 'Try again', 'Tick all', 'Clear', 'Show', 'Hide', 'Change the font', 'Keep these as a set', 'Close without saving', 'Use this code', 'Stay here', 'Leave without saving', 'Back to the board']) {
    assert.match(fr(press), /^(Se |En |Tout )?\S+(er|ir|re)\b/, press);
  }
});

// Words that were on the page and say something else than the English, or
// that nobody says here. Each is a rule, so that a new sentence keeps it too.
test('the French says what the English says, in words that are said here', () => {
  for (const [en, words] of Object.entries(FR)) {
    const at = en + ' -> ' + words;
    assert.doesNotMatch(words, /derrière (la porte|\{name\})/, 'a picture is in the background of a screen, not behind a gate: ' + at);
    assert.doesNotMatch(words, /tou(t|te|s) seul/, 'what happens by itself is automatic: ' + at);
    assert.doesNotMatch(words, /Lecture (en cours|de|des)\b|Illisible/, 'the page loads, it does not read: ' + at);
    assert.doesNotMatch(words, /(?<!\p{L})à (\{n\}|d’autres|plusieurs|aucun|vos autres|tous les|n’importe quel) aéroports?/u, 'in some airports is dans: ' + at);
    assert.doesNotMatch(words, /(?<!\p{L})en session(?!\p{L})/u, 'a session is open: ' + at);
    assert.doesNotMatch(words, /design d’enregistrement/, 'a design of the check-in desk, and not of a recording: ' + at);
    assert.doesNotMatch(words, /Rien de vous| ni \{|un enregistrement\. Ce|d’ordre à lui/, at);
    // a picture is shown, and an ad runs: only a video, a list or a loop plays
    if (!/vidéo|liste|YouTube|jusqu’à la fin|en boucle/i.test(words)) assert.doesNotMatch(words, /(?<!\p{L})joue(nt)?(?!\p{L})/iu, at);
  }
  assert.equal(fr('Off: one look all day'), 'Non\u00A0: la même apparence jour et nuit', 'a board with no day and night, and not a day with one look');
  assert.match(fr('You were signed out before something was saved. It is lost if you go back to the board now.'), /avant que tout soit enregistré/);
});

test('a button, a card or a choice named in a sentence has the name it has on the page', () => {
  const named = [
    ['Save', /\b(press|presses) Save\b|until you press Save/], ['Change', /\bUse Change\b|press Change\b|Screens, Change,/], ['Add a screen', /press Add a screen/], ['Background', /Change, Background\./],
    ['Colours', /\bin Colours\b/], ['Airport', /\bUnder Airport\b|\bunder Airport\b/], ['Airport logo', /Airport, Airport logo\./],
    ['Screens', /\bopen Screens here\b|the Screens list|\bin Screens\b/], ['Media', /\bin Media\./],
    ['Every flight of the airline', /choose "Every flight of the airline"/], ['Classic', /\bClassic\b/], ['Earth, now', /^Earth, now is/],
    ['Day and night', /^Day and night is/], ['Colour', /is Colour by day/], ['Solid', /Solid at night/], ['Medium', /Medium and Small/], ['Small', /Medium and Small/], ['Large', /^Large fills/],
    ['Your own colours', /^Your own colours here are/], ['Final call', /\bsay Final call\b|, Final call or\b/], ['Delayed', /\band Delayed\b|\bor Delayed\b/], ['Upright', /^Upright when the TV/]
  ];
  for (const [name, says] of named) {
    const in_ = Object.keys(FR).filter((en) => en !== name && says.test(en));
    assert.ok(in_.length, 'a sentence that names ' + name);
    for (const en of in_) assert.ok(FR[en].toLowerCase().includes(fr(name).toLowerCase()), name + ' is ' + fr(name) + ' on the page: ' + FR[en]);
  }
});

test('the words the boards have are the words of the boards', () => {
  const same = (t) => t.replace(/[’']/g, '’').replace(/[—.?!]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  // a message is picked by its sentence: the very one the board scrolls
  const picks = { 'winter-delays': 'tickerPickWinter', 'de-icing': 'tickerPickDeicing', 'flight-delays': 'tickerPickDelays', 'security-time': 'tickerPickSecurity', 'belongings-check': 'tickerPickBelongings', 'thanks-patience': 'tickerPickPatience', 'pleasant-journey': 'tickerPickJourney' };
  const { lists } = make({});
  for (const m of lists.TICKER_MESSAGES) {
    if (m.value === 'welcome-city') { assert.match(BOARD.STR.tickerPickWelcome.fr, /^BIENVENUE À /); assert.equal(fr(m.label), 'Bienvenue à (nom de la ville)', 'the city comes after "à": its name has no article'); continue; }
    const board = BOARD.STR[picks[m.value]];
    assert.ok(board, m.value);
    assert.equal(same(m.label), same(board.en), m.value);
    assert.equal(same(fr(m.label)), same(board.fr), m.value);
  }
  for (const [en, words] of [['Gate', 'Porte'], ['Departures', 'Départs'], ['Belt', 'Carrousel'], ['Check-in', 'Enregistrement'], ['On time', 'À l’heure'], ['Final call', 'Dernier appel'], ['Delayed', 'En retard'], ['Flight', 'Vol'], ['Airline', 'Compagnie'], ['Status', 'Statut']]) {
    assert.equal(fr(en), words);
    assert.ok(Object.values(BOARD.STR).some((s) => s && typeof s.fr === 'string' && same(s.fr) === same(words)), words + ' is a word of the boards');
  }
});

// ═══ THE PAGE, WALKED THROUGH IN BOTH LANGUAGES ════════════════════════════

// In the third walk each of our words comes back between two marks, so what is
// outside them was written without asking for its French.
const ON = '\u2063', OFF = '\u2064';
const reached = new Set();
const MARKED = new Proxy({}, {
  getOwnPropertyDescriptor: (t, k) => { if (typeof k !== 'string' || !k) return undefined; reached.add(k); return { configurable: true, enumerable: true, value: 1 }; },
  get: (t, k) => ON + k + OFF
});
const outside = (text) => { let deep = 0, out = ''; for (const c of text) { if (c === ON) deep++; else if (c === OFF) deep--; else if (!deep) out += c; } assert.equal(deep, 0, 'a word cut in two: ' + text); return out; };
const marks = new RegExp('[' + ON + OFF + ']');
const cut = (n) => typeof n.data === 'string' && n.data.split(ON).length !== n.data.split(OFF).length;

const SECRET = crypto.randomBytes(12).toString('hex');
const DRAWN = ['aria-label', 'title', 'placeholder', 'alt', 'label'];

/** The page open in one language, with every word it draws kept on the way.
 *  `turning`: the language is changed, and changed back, after each wait. */
async function walked(how, language, french, turning) {
  const ui = await open({ ...how, language, french, signIn: false });
  const seen = new Set(), typed = new Set(), stale = new Set();
  const look = (into = seen, parts = [ui.doc]) => {
    into.add(ui.doc.title);
    for (const n of parts.flatMap((p) => [...walk(p)])) {
      // (a sentence with a link in it is several texts: it is read whole)
      if (!(n instanceof Element)) { if (typeof n.data === 'string') into.add(n.parentNode.childNodes.some(cut) ? n.parentNode.textContent : n.data); continue; }
      for (const k of DRAWN) { const v = n.getAttribute(k); if (v) into.add(v); }
      if (n.tagName === 'input' && n.value) typed.add(n.value);
    }
  };
  // in English, nothing said before is still in the marked French
  const turn = () => {
    if (!turning || !ui.has('speak-en')) return;
    // (signed out, the page waits hidden behind the sign-in box, and is drawn anew after it)
    const there = new Set(), open_ = ui.panels();
    ui.click('speak-en'); look(there, ui.$('app').hidden ? [ui.$('signin'), ui.$('layers'), ui.$('announcer')] : [ui.doc]); ui.click('speak-fr');
    for (const t of there) if (marks.test(t)) stale.add(t);
    assert.equal(ui.panels(), open_, 'a change of language closes no panel');
  };
  const then = (name) => (...a) => { const r = ui[name](...a); look(); return r; };
  const rest = async (ms) => { await ui.settled(ms); turn(); look(); };
  const at = { ...ui, look, seen, typed, stale, rest, click: then('click'), choose: then('choose'), type: then('type'), key: then('key'),
    pick: (id, value) => { const n = ui.$(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.value = value; send(n, 'change'); look(); },
    tick: (id, on) => { const n = ui.$(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = on; send(n, 'change'); look(); },
    // a save, or any press that asks the server
    press: async (id) => { at.click(id); await rest(); },
    go: async (section, id) => { at.click('nav-' + section); await ui.until(() => ui.has(id), section + ': #' + id); await rest(); },
    airport: async (code) => { send(ui.$('airport'), 'click'); at.type('airport', code); at.key('Enter', ui.$('airport')); await rest(); },
    find: (id, words) => { send(ui.$(id), 'click'); at.type(id, words); at.key('Enter', ui.$(id)); },
    file: (id, name, type, bytes = PNG_BYTES) => { const n = ui.$(id); n.files = [new File([bytes], name, { type })]; send(n, 'change'); look(); },
    enter: async (name, pass) => { await ui.signIn(name, pass); look(); await ui.until(() => ui.has('main'), 'the page'); await rest(); },
    breaks: (method, part, what) => ui.api.breaks(method ? (m, p) => (m === method && p.startsWith(part) ? what : null) : null) };
  look();
  return at;
}

/** The requests that change something, without what is made anew each time. */
const asked = (ui) => JSON.parse(JSON.stringify(ui.api.writes().map((w) => [w.method, w.path, w.body instanceof FormData ? [...w.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : [v.name, v.type, v.size]]) : w.body]))
  .replace(/p_\d{10,}_\w+/g, 'p_new').replace(/"(savedAt)":\d+/g, '"$1":0').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{20,}|[0-9a-z]{8}-[0-9a-f]{8}/g, 'made'));

// what is not ours: airports, airlines, the people, TVs and files of the walks
const { lists: LISTS } = make({});
const NAMES = [...LISTS.AIRPORTS, ...LISTS.AIRLINES].flat().concat(LISTS.BOARD_LANGS.map((l) => l.label), [...NOT_SAID], 'fids.orionconnected.com/screen', 'https://www.youtube.com/watch?v=...').sort((a, b) => b.length - a.length);
/** Every window closed, a TV window with picks not saved too (it asks first). */
const shut = (ui) => { for (let n = 0; ui.panels() && n < 9; n++) { ui.key('Escape'); if (ui.has('answer-yes')) ui.click('answer-yes'); } assert.equal(ui.panels(), 0, 'every window closed'); };

// longer keys first, so that a sentence is named before a word in it
const KEYS = Object.keys(FR).filter((k) => FR[k] !== k).sort((a, b) => b.length - a.length);

/**
 * One walk, four times. `names`: what the walk types, or the server holds,
 * that stands on the page as it is.
 */
function both(title, how, names, steps) {
  test('in English and in French: ' + title, async () => {
    const [en, french, marked, turned] = await Promise.all([[undefined, undefined], ['fr-CA', undefined], ['fr-CA', MARKED], ['fr-CA', MARKED, true]].map(async ([language, words, turning]) => {
      const ui = await walked(how, language, words, turning);
      await steps(ui);
      ui.look();
      return ui;
    }));
    assert.deepEqual(asked(french), asked(en), 'what is sent does not change with the language');
    assert.deepEqual(asked(marked), asked(en), 'and no word said on the page is ever sent');
    for (const v of marked.typed) assert.doesNotMatch(v, marks, 'nor put in a field, to be sent later: ' + v);
    assert.deepEqual([...turned.stale], [], 'said once, and still in that language after a change to the other');
    assert.deepEqual(asked(turned), asked(en), 'and a change of language on the way changes nothing that is sent');

    const theirs = names.concat('Admin ' + NASTY, NASTY, 'Night', 'Desk').sort((a, b) => b.length - a.length);
    const without = (t) => theirs.reduce((s, n) => s.split(n).join(' '), t);
    // no English: neither a word of ours by itself nor a sentence inside a longer text
    for (const t of french.seen) {
      const own = t.trim();
      assert.ok(!Object.hasOwn(FR, own) || FR[own] === own || theirs.includes(own) || own === 'English', 'still in English: ' + own);
      const k = KEYS.find((x) => x.length > 11 && / /.test(x) && !/\{/.test(x) && without(t).includes(x));
      assert.ok(!k, 'still in English: ' + t);
    }
    // whatever was written without asking for its French is a name, a code or a number
    const bare = new Set();
    for (const t of marked.seen) {
      const rest = [...theirs, ...NAMES].reduce((s, n) => (n.length > 2 ? s.split(n).join(' ') : s), outside(t));
      if (/[a-zÀ-ÿ]{2,}/.test(rest.replace(/\b\d{1,2} [a-zé.]{3,6},? \d\d\b.*$/, ''))) bare.add(t);
    }
    assert.deepEqual([...bare], [], 'written, and neither said nor a name');
  });
}

const PICTURES = make({}).addresses.PICTURES + 'media-library/';
const SVG = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
const sets = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p_' + i + '_abcd', name: 'Set ' + i, colors: { ...COLOURS, bg: '#0000' + (10 + i) }, savedAt: 1700000000000 + i }));

const coloured = (...c) => '<svg xmlns="http://www.w3.org/2000/svg">' + c.map((x) => '<path fill="' + x + '" d="M0 0h9v9z"/>').join('') + '</svg>';

both('Look, every card and what each says when it is wrong', {
  section: 'look', more: (put) => {
    put('airport:YQM', { displayName: 'Greater Moncton', theme: 'custom', customColors: COLOURS, font: 'comic-sans', presets: [...sets(9), { id: 'p_x_twin', name: 'Set 1', colors: sets(2)[1].colors, savedAt: 5 }, { id: 'p_y_none', name: '', colors: COLOURS }] });
    put('airport:YXX', {});
  }
}, ['Greater Moncton', ...sets(9).map((s) => s.name), 'Evening', 'Set'], async (ui) => {
  await ui.enter('admin', ui.password);
  for (const id of ['size-0', 'size-2', 'numbers-1', 'airline-1', 'weather-1', 'icons-1', 'icons-2', 'icons-3', 'icons-0', 'floor-1']) if (ui.has(id)) ui.choose(id);
  await ui.press('save-rows');
  // the colours: a set, one with no name, a bad colour, a name taken, a new set
  ui.click('all-sets'); ui.choose('set-2'); ui.choose('set-10');
  for (const [part, v] of [['head', 'blue'], ['head', '#123456'], ['words', '#8abcea'], ['even', '#8abcea'], ['odd', '#c8102e']]) ui.pick('colour-' + part + '-code', v);
  ui.click('keep-set'); ui.type('set-name', 'Set 3'); ui.click('keep-set');
  ui.type('set-name', 'Evening'); await ui.press('keep-set');
  await ui.press('save-colours');
  ui.click('other-ways'); ui.click('usual-colours'); ui.click('back-colours');
  ui.click('remove-sets'); ui.click('drop-repeats'); await ui.press('answer-yes');
  ui.click('drop-0'); await ui.press('answer-yes');
  ui.click('drop-9'); ui.key('Escape');
  // the fonts, here and at many airports
  ui.pick('font-face', 'Possibility'); ui.pick('font-face', 'AC Nord Text'); ui.pick('font', 'ac-nord-text-light'); ui.pick('font-face', 'Bricolage Grotesque'); ui.pick('font', 'bricolage-cond'); ui.pick('font', 'bricolage'); await ui.press('save-font');
  ui.click('many-fonts'); await ui.rest(); ui.click('tick-all'); ui.click('tick-none'); ui.tick('tick-YQM', true); ui.tick('tick-YHZ', true);
  ui.pick('many-font', 'ac-nord-display-bold'); ui.click('put-fonts'); await ui.press('answer-yes');
  ui.tick('tick-YUL', true); ui.click('put-fonts'); ui.click('answer-no');
  ui.click('undo-fonts'); await ui.press('answer-yes'); ui.key('Escape');
  // day and night
  ui.choose('night-on-1'); ui.choose('day-look-2'); ui.choose('night-look-' + (LISTS.DAY_NIGHT_LOOKS.length - 1));
  ui.type('night-start', '7'); send(ui.$('night-start'), 'change'); ui.look();
  ui.type('night-start', '06:30'); send(ui.$('night-start'), 'change'); ui.type('day-start', '06:30'); send(ui.$('day-start'), 'change'); ui.look(); ui.click('save-night'); ui.look();
  ui.type('night-start', '22:00'); send(ui.$('night-start'), 'change'); await ui.press('save-night');
  // the scrolling bar, the languages of the boards
  for (const m of LISTS.TICKER_MESSAGES) ui.tick('tick-msg-' + m.value, true);
  await ui.press('save-ticker');
  ui.pick('langs-main', 'fr'); ui.pick('langs-second', 'en'); await ui.press('save-langs');
  ui.pick('langs-main', 'de'); ui.pick('langs-second', ''); await ui.press('save-langs');
  // another airport with something not saved, and one in Québec
  ui.choose('size-1'); await ui.airport('YXX'); ui.click('answer-no'); await ui.airport('YXX'); await ui.press('answer-yes');
  ui.type('airport', 'zzzz'); ui.key('Escape');
  await ui.airport('YUL');
});

both('the Colours card, every way and every choice', {
  section: 'look', more: (put) => {
    const at = (name) => ({ logo: { url: PICTURES + name, library_id: 'x' } });
    put('airport:YQM', at('syd.svg'));
    // a set from another logo than today's, a logo that cannot be read under a look no longer offered, the older choice; then logos of other colours
    put('airport:YYC', { ...at('gold.svg'), rowColours: { way: 'complement', option: 'soft', from: '#0097d5', logo: PICTURES + 'gone.svg', odd: '#002a3f', even: '#00415f', head: '#002a3f', words: '#ffffff', touch: '#f0cba5', touch2: '#f0cba5', line: ['#f0cba5'] } });
    put('airport:YHZ', at('warm.svg')); put('airport:YYT', at('pink.svg')); put('airport:YOW', at('cold.svg')); put('airport:YXE', at('two.svg'));
    put('airport:YEG', { ...at('gone.svg'), theme: 'mist' });
    put('airport:YLW', { ...at('syd.svg'), rowPalette: 'airport' });
  },
  arts: { [PICTURES + 'syd.svg']: coloured('#0097d5', '#3f2a7d', '#23835a', '#cc2131'), [PICTURES + 'gold.svg']: coloured('#f2b600', '#c8102e'),
    [PICTURES + 'warm.svg']: coloured('#f58220', '#e2982f'), [PICTURES + 'pink.svg']: coloured('#c2187a', '#00843d'), [PICTURES + 'cold.svg']: coloured('#00b2a9', '#6a1b9a'), [PICTURES + 'two.svg']: coloured('#0097d5', '#2b3fb0') }
}, [], async (ui) => {
  await ui.enter('admin', ui.password);
  const every = () => {
    for (const way of ['match', 'complement', 'accent', 'one']) {
      if (!ui.has('way-' + way)) continue;
      ui.click('way-' + way);
      const ids = (start) => [...walk(ui.$('card-colours'))].filter((n) => n instanceof Element && n.id.startsWith(start)).map((n) => n.id);
      for (const dot of ['', ...ids('dot-')]) { if (dot) ui.click(dot); for (const o of ids('option-')) ui.click(o); }
      ui.click('other-ways');
    }
  };
  every();
  // any colour of the wheel, one after the other
  ui.click('way-one');
  for (const c of ['#c8102e', '#f58220', '#ffd100', '#00843d', '#00b2a9', '#0057b8', '#6a1b9a', '#d81b60']) { ui.pick('one-colour', c); await ui.rest(); }
  await ui.press('save-colours');
  ui.click('other-ways'); ui.click('usual-colours'); await ui.press('save-colours');
  for (const code of ['YYC', 'YHZ', 'YYT', 'YOW', 'YXE', 'YEG', 'YLW']) {
    await ui.airport(code);
    if (ui.has('match-again')) ui.click('match-again');
    if (ui.has('read-again')) { ui.click('read-again'); await ui.rest(); }
    if (ui.has('other-ways')) ui.click('other-ways');
    every();
    if (ui.has('usual-colours')) ui.click('usual-colours');
    if (ui.has('back-colours')) ui.click('back-colours');
  }
  ui.click('nav-airport'); await ui.rest(); ui.click('sign-out'); ui.look();
});

both('the Colours card of someone who may only look', {
  section: 'look', more: (put) => {
    put('airport:YYC', { logo: { url: PICTURES + 'syd.svg' }, rowPalette: 'airport' });
    put('airport:YHZ', {});
  }, arts: { [PICTURES + 'syd.svg']: coloured('#0097d5', '#3f2a7d') }
}, [], async (ui) => {
  await ui.enter('lobby', ui.password);
  for (const code of ['YYC', 'YHZ']) await ui.airport(code);
});

both('Airport, its name and logo, and the dry dock', {
  section: 'airport', more: (put) => {
    const of = (id, label, category) => ({ id, type: 'image', category, source: 'upload', r2Key: 'media-library/' + id + '.png', url: PICTURES + id + '.png', label, uploadedAt: 1 });
    put('media-library', { items: Array.from({ length: 26 }, (_, i) => of('logo-' + i, 'Wordmark ' + i, 'airport-logo')).concat(of('blank', '', 'airport-logo')) });
  }
}, ['Greater Moncton', ...Array.from({ length: 26 }, (_, i) => 'Wordmark ' + (25 - i)), 'KEF-list', 'new'], async (ui) => {
  const t0 = '2026-10-05T02:37:00Z';
  // an airport in each kind of trouble, as the server tells it
  ui.breaks('GET', '/api/dry-dock', { status: 200, body: { docked: ['SYD', 'YHZ'], auto: ['YQM', 'BOS'], autoInfo: { YQM: { state: 'error', since: t0 }, BOS: { state: 'blocked', since: t0 } },
    watch: { YYC: { state: 'blocked', since: t0, noAuto: 'KEF-list' }, YEG: { state: 'error', since: t0 } }, partial: { YOW: { since: t0, dirs: { dep: {} } }, YFC: { since: t0, dirs: { arr: {} } }, YSJ: { since: t0, dirs: { dep: {}, arr: {} } } } } });
  await ui.enter('admin', ui.password);
  ui.breaks(null);
  ui.choose('logo-size-2'); await ui.rest();
  ui.click('logo-pick'); ui.click('more-logos'); ui.type('logo-words', 'nothing like it'); ui.type('logo-words', 'Wordmark 2'); await ui.press('logo-0');
  ui.file('logo-file', 'notes.pdf', 'application/pdf'); ui.file('logo-file', 'new.png', 'image/png'); await ui.rest();
  ui.click('logo-remove'); ui.click('answer-no'); ui.click('logo-remove'); await ui.press('answer-yes');
  // with no logo, the name
  ui.type('name', 'Greater Moncton'); await ui.press('save-name');
  ui.click('dock'); await ui.press('answer-yes'); await ui.press('undock');
  await ui.press('undock-SYD');
});

const designs = (more) => ({ docs: { look: { id: 'look', name: 'Blue gate', family: 'gids', updatedAt: 1, published: { version: 2, publishedAt: 1 } }, ...more } });
both('Screens, the list and the choices of each kind of TV', {
  section: 'screens', more: (put) => {
    put('studio:index:YQM', designs({ desk: { id: 'desk', name: 'Desk look', family: 'checkin', updatedAt: 1, published: { version: 3, publishedAt: 1 } } }));
    put('studio:index:YHZ', designs());
    put('screens', { v: 1, screens: {
      GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4', design: 'look' }, GATE55: { name: 'Pier end', airport: 'YQM', board: 'gids', gate: '', choices: { langs: ['ja', 'zh'], turned: 'up', blocks: { aircraft: false, media: false, map: true } } },
      HALL22: { name: 'Main hall', airport: 'YQM', board: 'fids', gate: '', design: 'gone', choices: { langs: ['ar'], view: 'dep', turned: '270' } }, BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '', belt: '2' },
      DESK22: { name: 'Desk one', airport: 'YQM', board: 'checkin', gate: '' }, DESK33: { name: 'Desk two', airport: 'YQM', board: 'checkin', gate: '', design: 'desk', before: { board: 'gids', gate: '4' } },
      HFX222: { name: 'Away', airport: 'YHZ', board: 'fids', gate: '' }, DCKED2: { name: 'Down under', airport: 'SYD', board: 'fids', gate: '' }, WHAT22: { name: 'Odd one', airport: 'YQM', board: 'tube', gate: '' } } });
  }
}, ['Pier end', 'Main hall', 'Belts', 'Desk one', 'Desk two', 'Away', 'Down under', 'Odd one', 'Blue gate', 'Desk look', '(gone)', 'Film', 'A playlist', 'Moncton', 'New hall', 'ABC234'], async (ui) => {
  await ui.enter('admin', ui.password);
  for (const c of ['GATE44', 'HALL22', 'BAGS22', 'DESK22', 'DESK33', 'HFX222', 'WHAT22']) { ui.click('change-' + c); await ui.rest(); ui.key('Escape'); }
  const change = async (c) => { ui.click('change-' + c); await ui.rest(); };
  // a gate: languages, how it stands, its blocks, its order, its background
  await change('GATE44'); ui.pick('langs-main-GATE44', 'fr'); ui.pick('langs-second-GATE44', 'en'); ui.choose('turned-GATE44'); ui.click('save-screen'); ui.choose('turn-GATE44-2'); await ui.press('save-screen');
  await change('GATE44'); ui.click('block-down-aircraft-GATE44'); ui.click('block-up-map-GATE44'); ui.tick('block-media-GATE44', false); await ui.press('save-screen');
  await change('GATE44'); for (const k of ['aircraft', 'map']) ui.tick('block-' + k + '-GATE44', false);
  // closing with something not saved asks first
  ui.click('save-screen'); ui.click('cancel-screen'); ui.click('answer-no'); ui.key('Escape'); ui.key('Escape'); ui.key('Escape'); await ui.press('answer-yes');
  await change('GATE44'); ui.choose('bg-GATE44-1'); await ui.press('save-screen');
  await change('GATE44'); ui.click('bg-other-GATE44'); ui.choose('bg-GATE44-2'); await ui.rest(); ui.click('save-screen');
  ui.click('bgpic-add-GATE44'); ui.type('bgpick-words', 'zzz'); ui.type('bgpick-words', ''); ui.click('bgpick-0'); await ui.press('save-screen');
  await change('GATE44'); ui.click('bgpic-add-GATE44'); ui.click('bgpick-0'); ui.click('bgpic-up-1-GATE44'); await ui.press('save-screen');
  await change('GATE44'); ui.click('bgpic-add-GATE44'); ui.key('Escape');
  await change('GATE44'); ui.click('bgpic-off-0-GATE44'); ui.pick('design-of-GATE44', ''); await ui.press('save-screen');
  // departures and arrivals: arrivals only, which flights, upright
  await change('HALL22'); ui.choose('view-HALL22-2'); ui.choose('turn-HALL22-0'); await ui.press('save-screen');
  await change('HALL22'); ui.pick('flights-HALL22', 'terminal'); ui.type('flights-terminal-HALL22', 'one two'); ui.click('save-screen'); ui.type('flights-terminal-HALL22', 'T3'); await ui.press('save-screen');
  await change('HALL22'); ui.pick('flights-HALL22', 'airline'); ui.click('save-screen'); ui.find('flights-airline-HALL22', 'porter'); await ui.press('save-screen');
  await change('HALL22'); ui.pick('flights-HALL22', 'region'); ui.pick('flights-region-HALL22', 'dom,trans'); await ui.press('save-screen');
  await change('HALL22'); ui.pick('flights-HALL22', ''); await ui.press('save-screen');
  // a belt, a design
  await change('BAGS22'); ui.type('belt-BAGS22', 'belt three'); ui.click('save-screen'); ui.type('belt-BAGS22', '3'); await ui.press('save-screen');
  await change('DESK22'); ui.pick('design-of-DESK22', 'desk'); await ui.press('save-screen');
  await change('DESK33'); ui.pick('design-of-DESK33', ''); await ui.press('save-screen');
  // a new one, with everything that can be wrong
  ui.click('add-screen'); ui.click('save-screen'); ui.type('screen-code', 'gate44'); ui.click('save-screen'); ui.type('screen-code', 'abc234'); ui.click('save-screen'); ui.type('screen-name', 'New hall');
  for (const n of [1, 2, 3, 4, 1]) ui.choose('screen-board-' + n);
  ui.type('screen-gate', 'one two'); ui.click('save-screen'); ui.type('screen-gate', '');
  ui.type('screen-airport', 'zzzz'); await ui.press('save-screen');
  ui.click('change-ABC234'); ui.type('screen-gate', 'b12'); await ui.press('save-screen');
  // the air traffic screen, at the one airport that has it
  ui.click('change-ABC234'); ui.choose('screen-board-4'); ui.choose('turned-ABC234'); ui.choose('turn-ABC234-1'); await ui.press('save-screen');
  ui.click('remove-ABC234'); ui.click('answer-no'); ui.click('remove-ABC234'); await ui.press('answer-yes');
  await ui.airport('YYC');
});

both('Media, the library, the ads and the videos at the gates', {
  section: 'media', more: (put) => {
    const of = (id, type, label, more) => ({ id, type, category: 'ads', source: 'upload', r2Key: 'media-library/' + id, url: PICTURES + id + (type === 'video' ? '.mp4' : '.png'), sizeBytes: 5000, label, uploadedAt: 5, ...more });
    put('media-library', { items: [of('pic', 'image', NASTY), of('film', 'video', 'Film', { playback: { loop: false } }), of('town', 'video', 'Town', { playback: { to: ['YYZ'], duration: 30 }, uploadedAt: 0 }),
      { id: 'list', type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId: 'PL123', label: 'A playlist', uploadedAt: 3 }, { id: 'once', type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId: 'PL124', label: 'Second list', playback: { loop: false, duration: 20 }, uploadedAt: 3 },
      { id: 'tube', type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId: 'abcDEF12345', label: 'One film', uploadedAt: 3 },
      { id: 'bad', type: 'image', category: 'ads', source: 'upload', url: 'javascript:alert(1)', label: 'Elsewhere', uploadedAt: 2 }, of('logo', 'image', 'Moncton', { category: 'airport-logo' }), of('tail', 'image', 'Fin', { category: 'airline-logo' }), of('none', 'image', '', { category: 'background' })] });
    put('airport:YUL', { logo: { url: PICTURES + 'logo.png', library_id: 'logo' } });
    // airline logos at the gates of Moncton that no window of the library has
    put('overrides:YQM', { WS: { url: PICTURES + 'ws.png', r2Key: 'airline-overrides/yqm/ws.png', updatedAt: 1 }, PJ: { url: PICTURES + 'logo.png', r2Key: null, library_id: 'logo', updatedAt: 1 } });
    put('screens', { v: 1, screens: { GATE44: { name: 'Blue gate', airport: 'YQM', board: 'gids', gate: '4', choices: { bg: { mode: 'custom', pics: ['pic'] } } } } });
    put('media-assignments', { airlines: { AC: { videos: { mode: 'rotate', itemIds: ['film', 'list', 'gone'], primaryId: 'film' }, images: { mode: 'single', itemIds: ['pic', 'bad'], primaryId: 'pic' } }, PD: { videos: { mode: 'rotate', itemIds: ['gone'], primaryId: null }, images: { mode: 'rotate', itemIds: ['pic', 'bad'], primaryId: 'pic' } } } });
  }
}, ['Film', 'Town', 'A playlist', 'Second list', 'One film', 'Elsewhere', 'Moncton', 'Fin', 'Winter sale', 'winter sale', 'winter_sale.png', 'notes.txt', 'notes', 'badge.svg', 'badge', 'Talk', 'CUN', 'fin.svg', 'fin', 'back.png', 'back', 'port.png', 'port', 'Harbour at dawn', 'Blue gate', 'Bay view'], async (ui) => {
  // (the airline logos of the airport cannot be read the first time: Media reads them as it opens)
  ui.breaks('GET', '/api/airline-override/', { status: 500, error: 'x' });
  await ui.enter('admin', ui.password);
  // the list of TVs read once, for the pictures they have as a background
  ui.click('nav-screens'); await ui.rest(); ui.click('nav-media'); await ui.rest();
  ui.choose('videos-3'); await ui.press('save-videos');
  for (const n of [1, 2, 3, 4, 0]) ui.choose('kind-' + n);
  ui.type('library-words', 'zzz'); ui.type('library-words', '');
  // an item: its name, what it is for, how it plays and sits, its flights, and deleting it
  for (const id of ['film', 'town', 'list', 'once', 'tube', 'bad', 'logo', 'tail', 'none']) { ui.click('item-' + id); ui.key('Escape'); }
  await ui.rest(); ui.breaks(null);
  ui.click('item-pic'); ui.type('item-name', ' '); ui.click('save-item'); ui.type('item-name', 'Winter sale'); await ui.press('save-item');
  ui.type('item-seconds', 'ten'); ui.click('save-item'); ui.type('item-seconds', '12'); await ui.press('save-item'); ui.type('item-seconds', ''); await ui.press('save-item');
  ui.choose('item-fit-1'); ui.choose('item-pos-0'); await ui.press('save-item'); ui.choose('item-fit-0'); await ui.press('save-item'); ui.key('Escape');
  ui.click('item-film'); ui.choose('item-loop-0'); ui.type('item-seconds', '20'); await ui.press('save-item'); ui.choose('item-loop-1'); await ui.press('save-item');
  ui.choose('item-flights-1'); ui.click('save-item'); ui.find('flights-find', 'yqm'); ui.find('flights-find', 'cun'); ui.type('flights-find', 'nowhere'); await ui.press('save-item');
  ui.choose('item-flights-0'); await ui.press('save-item'); ui.key('Escape');
  ui.click('item-none'); ui.choose('item-kind-2'); ui.click('save-item'); ui.type('item-name', 'Bay view'); await ui.press('save-item'); ui.choose('item-kind-3'); await ui.press('save-item'); ui.key('Escape');
  ui.click('item-film'); ui.click('delete-item'); ui.key('Escape');
  ui.click('item-pic'); ui.click('delete-item'); ui.key('Escape');
  ui.click('item-logo'); ui.click('delete-item'); ui.key('Escape');
  // an airline logo stands for an airline at the gates of the airport at the top
  ui.click('item-tail'); await ui.rest(); await ui.press('stands-again');
  // a change that fails after its window closed is said on the line of the library
  ui.breaks('PUT', '/api/airline-override/', { status: 500, error: 'x' }); ui.find('stands-find', 'porter'); ui.key('Escape'); await ui.rest(); ui.breaks(null);
  ui.click('item-tail'); await ui.rest(); ui.find('stands-find', 'porter'); await ui.rest();
  // while it stands for an airline it stays an airline logo: said, and taken off first
  ui.choose('item-kind-3'); await ui.press('save-item'); ui.choose('item-kind-2');
  await ui.press('stands-off-PD');
  ui.click('delete-item'); await ui.press('answer-yes');
  // airline logos at the gates that no window of the library has: Remove asks first
  ui.click('other-off-WS'); ui.click('answer-no'); ui.click('other-off-WS'); await ui.press('answer-yes');
  ui.click('other-off-PJ'); await ui.press('answer-yes');
  // a file of each kind, and what is wrong with it
  ui.click('add-file'); ui.click('upload');
  for (const n of [1, 2, 3, 0]) { ui.choose('file-kind-' + n); ui.file('file', 'notes.txt', 'text/plain'); ui.click('upload'); }
  ui.file('file', 'badge.svg', 'image/svg+xml', SVG); ui.file('file', 'port.png', 'image/png', new Uint8Array(0)); ui.file('file', 'winter_sale.png', 'image/png', new Uint8Array(6 * 1048576 + 40));
  ui.type('file-name', ''); ui.file('file', 'winter_sale.png', 'image/png'); await ui.press('upload');
  // a logo of each kind, and what to do with it next
  for (const [n, name, type, bytes] of [[2, 'fin.svg', 'image/svg+xml', SVG], [1, 'back.png', 'image/png', PNG_BYTES]]) {
    if (ui.panels()) ui.key('Escape');
    ui.click('add-file'); ui.choose('file-kind-' + n); ui.file('file', name, type, bytes); await ui.press('upload');
  }
  ui.click('add-youtube'); ui.type('youtube-address', 'here'); ui.click('add-it'); ui.type('youtube-address', 'https://www.youtube.com/watch?list=RDabcDEF12345xyzQQ'); ui.click('add-it');
  ui.type('youtube-address', 'https://youtu.be/abcDEF12345'); ui.click('add-it'); ui.type('youtube-name', 'Talk'); await ui.press('add-it'); if (ui.panels()) ui.key('Escape');
  // the ads of an airline
  ui.click('ads-AC'); ui.choose('ads-mode-videos-1'); await ui.rest(); ui.choose('ads-mode-images-0'); await ui.rest();
  // one ad only folds the others away; the order is for ads that take turns
  ui.click('ads-others-videos'); await ui.press('ad-main-1'); ui.click('ads-others-videos'); ui.choose('ads-mode-videos-0'); await ui.rest();
  await ui.press('ad-down-0'); await ui.press('ad-up-1'); ui.click('ad-off-0'); await ui.press('answer-yes');
  ui.click('add-ads'); ui.type('ads-words', 'zzz'); ui.type('ads-words', ''); ui.choose('ad-town'); await ui.press('ads-go');
  ui.click('ads-PD'); ui.click('ad-off-0'); await ui.press('answer-yes');
  ui.type('ads-airline', 'zzzz'); ui.key('Escape'); ui.find('ads-airline', 'WS'); await ui.rest();
  // the list for every airline
  ui.click('ads-every'); ui.click('add-ads'); ui.choose('ad-town'); ui.choose('ad-once'); ui.choose('ad-list'); await ui.press('ads-go'); ui.click('ad-off-0'); await ui.press('answer-yes');
  ui.click('item-list'); ui.type('item-seconds', '20'); await ui.press('save-item'); ui.key('Escape');
  // stock pictures: found, more of them, one added, a video, and the server without them
  const found = (from) => ({ status: 200, body: { resources: [{ id: from, title: 'Harbour at dawn', thumbnailUrl: 'https://static.vecteezy.com/t/' + from + '.jpg' }, { id: from + 1, title: '', thumbnailUrl: 'https://elsewhere.example/x.jpg' }], lastPage: 2 } });
  ui.click('add-stock'); ui.click('stock-go');
  ui.breaks('GET', '/api/vecteezy/search', found(5)); ui.type('stock-words', 'harbour'); await ui.press('stock-go'); ui.breaks('GET', '/api/vecteezy/search', found(7)); await ui.press('stock-more');
  ui.choose('stock-for-3');
  const made = { id: 'harbour', type: 'image', category: 'background', source: 'vecteezy', url: PICTURES + 'harbour.jpg', label: 'Harbour at dawn', uploadedAt: 9 };
  ui.breaks('POST', '/api/vecteezy/import', { status: 200, body: { success: true, item: made, library: { items: [...JSON.parse(JSON.stringify(ui.api.kept('media-library').items)), made] } } }); await ui.press('stock-add-0');
  ui.breaks('GET', '/api/vecteezy/search', found(9)); ui.choose('stock-kind-2'); await ui.rest();
  ui.breaks(null); await ui.press('stock-add-1'); await ui.press('stock-go');
  ui.breaks('GET', '/api/vecteezy/search', { status: 200, body: { resources: [], lastPage: 1 } }); await ui.press('stock-go');
  ui.breaks('GET', '/api/vecteezy/search', found(11)); await ui.press('stock-go');
  ui.breaks('GET', '/api/vecteezy/search', { status: 500, error: 'x' }); await ui.press('stock-go');
  ui.breaks('POST', '/api/vecteezy/import', { status: 500, error: 'x' }); ui.click('stock-add-0'); ui.key('Escape'); await ui.rest(); ui.breaks(null);
});

both('People, adding, a role, airports, a password, removing', {
  section: 'people', more: (put, person) => put('user:yqm.manager', { ...JSON.parse(person('operator', 'Night shift')), airports: ['YQM'] })
}, ['Desk', 'Night shift', 'yqm.manager', 'gate.two', 'Gate two'], async (ui) => {
  await ui.enter('admin', ui.password);
  ui.click('add-person'); ui.choose('person-role-1'); ui.choose('person-role-0'); ui.type('person-name', 'no spaces here'); ui.click('save-person'); ui.type('person-name', 'desk'); ui.click('save-person');
  ui.type('person-name', 'gate.two'); ui.type('person-shown', 'Gate two'); ui.click('save-person');
  for (const bad of ['x'.repeat(201), ' ' + SECRET]) { ui.type('pass-1', bad); ui.type('pass-2', bad); ui.click('save-person'); }
  ui.click('pass-show'); ui.click('pass-show');
  ui.type('pass-1', SECRET); ui.type('pass-2', SECRET + '1'); ui.click('save-person'); ui.type('pass-2', SECRET); ui.choose('person-role-1'); ui.find('airports-find', 'yqm'); ui.click('airport-off-YQM'); ui.find('airports-find', 'yhz'); await ui.press('save-person');
  for (const [id, n] of [['desk', 0], ['desk', 2], ['lobby', 1]]) { ui.click('role-' + id); ui.choose('role-of-' + id + '-' + n); await ui.press('save-role'); }
  ui.click('role-yqm.manager'); ui.find('airports-find', 'yhz'); await ui.press('save-role');
  ui.click('role-yqm.manager'); ui.click('airport-off-YQM'); ui.click('airport-off-YHZ'); await ui.press('save-role');
  ui.click('password-desk'); ui.type('pass-1', SECRET + '2'); ui.type('pass-2', SECRET + '2'); await ui.press('save-password');
  ui.click('password-admin'); ui.type('pass-1', SECRET + '3'); ui.type('pass-2', SECRET + '3'); await ui.press('save-password');
  ui.click('remove-person-lobby'); ui.click('answer-no'); ui.click('remove-person-lobby'); await ui.press('answer-yes');
});

both('signing in and out, and leaving with something not saved', { section: 'look', search: '?ap=YQM&from=gids&gate=4' }, ['Desk'], async (ui) => {
  ui.click('signin-go'); send(ui.$('signin-go').parentNode, 'submit'); ui.look();
  await ui.signIn('admin', SECRET); ui.look();
  for (const f of ['offline', { status: 429, error: 'x' }, { status: 503, error: 'x' }]) { ui.breaks('POST', '/auth/login', f); await ui.signIn('admin', ui.password); ui.look(); }
  ui.breaks(null); await ui.enter('admin', ui.password);
  ui.click('nav-open'); ui.key('Escape');
  ui.choose('size-2'); ui.click('back-to-board'); ui.click('answer-no'); ui.click('sign-out'); ui.click('answer-no');
  // signed out by the server while it saves: the change waits behind the sign-in
  ui.breaks('PUT', '/api/airport-config/', { status: 401, error: 'x' }); await ui.press('save-rows'); ui.breaks(null);
  ui.click('signin-back'); ui.click('signin-stay'); await ui.enter('admin', ui.password);
  ui.choose('numbers-1'); ui.breaks('PUT', '/api/airport-config/', { status: 401, error: 'x' }); ui.click('save-rows'); await ui.rest(); ui.breaks(null);
  await ui.enter('desk', ui.password);
  ui.store.set('settings_session', 'null'); ui.fire('storage', { key: 'settings_session' }); ui.look();
  await ui.enter('admin', ui.password); ui.click('sign-out'); ui.look();
});

both('what a Manager and a User see', {
  section: 'look', more: (put, person) => {
    for (const a of ['YQM', 'YUL']) put('airport:' + a, { displayName: 'Greater Moncton' });
    put('user:yqm.manager', { ...JSON.parse(person('operator', 'Night shift')), airports: ['YQM'] }); put('user:nowhere', { ...JSON.parse(person('operator', 'Day shift')), airports: [] });
    put('screens', { v: 1, screens: { HFX222: { name: 'Away', airport: 'YHZ', board: 'bids', gate: '' }, HALL22: { name: 'Main hall', airport: 'YQM', board: 'fids', gate: '' } } });
  }
}, ['Greater Moncton', 'Night shift', 'Day shift', 'Away', 'Main hall', 'Film', 'A playlist', 'Elsewhere', 'Moncton'], async (ui) => {
  for (const who of ['yqm.manager', 'nowhere', 'lobby']) {
    // (a list from the server with a TV of an airport the Manager does not have)
    if (who === 'yqm.manager') ui.breaks('GET', '/api/screens', { status: 200, body: { screens: { HFX222: { name: 'Away', airport: 'YHZ', board: 'bids', gate: '' }, HALL22: { name: 'Main hall', airport: 'YQM', board: 'fids', gate: '' } } } });
    await ui.enter(who, ui.password);
    // a Manager with no airport has no screens either
    assert.ok(!ui.has('nav-people') && ui.has('nav-screens') === (who === 'yqm.manager'), who);
    for (const s of ['airport', 'screens', 'media', 'look']) if (ui.has('nav-' + s)) { ui.click('nav-' + s); await ui.rest(); }
    if (who === 'yqm.manager') {
      ui.click('nav-screens'); ui.click('change-HFX222'); await ui.rest(); ui.key('Escape'); ui.breaks(null);
      await ui.airport('YHZ'); for (const s of ['airport', 'screens', 'media']) { ui.click('nav-' + s); await ui.rest(); }
      ui.click('nav-screens'); await ui.rest(); ui.click('change-HALL22'); ui.key('Escape'); await ui.airport('YQM');
      // a TV that went to another airport since
      ui.breaks('PUT', '/api/screens/', { status: 403, error: 'x' });
      ui.click('change-HALL22'); ui.choose('turned-HALL22'); ui.choose('turn-HALL22-1'); await ui.press('save-screen'); ui.key('Escape'); await ui.press('answer-yes');
      ui.click('change-HALL22'); ui.type('screen-name', 'Away'); await ui.press('save-screen'); ui.key('Escape'); ui.click('answer-yes'); ui.breaks(null);
    }
    ui.click('sign-out'); if (ui.has('answer-yes')) ui.click('answer-yes');
  }
});

both('the Design section, at the address an old link has', { section: 'design' }, [], async (ui) => {
  await ui.enter('admin', ui.password);
});

both('what the page says when the server does not answer, or does not keep a change', { section: 'look' }, ['Film', 'A playlist', 'Elsewhere', 'Moncton', 'the name is not one we take', 'Max 5MB'], async (ui) => {
  ui.breaks('GET', '/api/', 'offline'); await ui.enter('admin', ui.password);
  for (const what of ['offline', { status: 500, error: 'x' }, { status: 403, error: 'x' }]) {
    ui.breaks('GET', '/', what);
    for (const s of ['airport', 'screens', 'media', 'people', 'look']) { ui.click('nav-' + s); await ui.rest(); }
  }
  ui.breaks(null); ui.click('nav-airport'); await ui.rest(); ui.click('nav-look'); await ui.rest();
  for (const what of ['offline', { status: 500, error: 'x' }, { status: 403, error: 'x' }, { status: 404, error: 'x' }, { status: 413, error: 'Max 5MB' }, { status: 415, error: 'the name is not one we take' }, { status: 400, error: 'the name is not one we take' }, { status: 400, body: {} }, { status: 200, body: { success: true, config: {} } }]) {
    ui.breaks('PUT', '/api/airport-config/', what); ui.choose('size-2'); await ui.press('save-rows');
  }
  ui.breaks(null); ui.click('back-rows');
  // the server keeps a change and then cannot be read
  ui.click('nav-people'); await ui.rest(); ui.breaks('GET', '/auth/users', { status: 500, error: 'x' }); ui.click('role-desk'); ui.choose('role-of-desk-0'); await ui.press('save-role');
  ui.breaks('PUT', '/auth/users/', { status: 409, error: 'x' }); if (!ui.has('save-role')) ui.click('role-desk'); ui.choose('role-of-desk-1'); await ui.press('save-role'); ui.breaks(null); ui.key('Escape');
  // the fonts: some airports answer, some do not
  ui.click('nav-look'); await ui.rest(); ui.click('many-fonts'); await ui.rest(); ui.tick('tick-YHZ', true);
  ui.breaks('POST', '/api/bulk-font', { status: 200, body: { results: [{ code: 'YQM', ok: true, to: 'bricolage' }], undo: {} } }); ui.pick('many-font', 'bricolage'); ui.click('put-fonts'); await ui.press('answer-yes');
  if (ui.has('retry-fonts')) { ui.breaks('POST', '/api/bulk-font', { status: 200, body: { results: [{ code: 'YHZ', ok: false, error: 'the name is not one we take' }], undo: {} } }); ui.click('retry-fonts'); await ui.press('answer-yes'); }
  ui.key('Escape');
  // the library: an ad in use, a logo in use at an airport, one of the old menu
  ui.breaks(null); ui.click('nav-media'); await ui.rest();
  for (const body of [{ error: 'x', airports: ['YUL', 'YHZ'] }, { error: 'x', airlines: [{ airline: 'AC', airport: 'YQM' }, { airport: 'YUL' }] }]) {
    ui.breaks('DELETE', '/api/media-library/', { status: 409, body }); ui.click('item-pic'); ui.click('delete-item'); await ui.press('answer-yes');
  }
  ui.breaks('GET', '/api/media-library', { status: 500, error: 'x' }); ui.click('nav-screens'); await ui.rest();
});

both('an airport, a library and a list with nothing in them yet', {
  section: 'look', more: (put) => {
    put('airport:YQM', { theme: 'custom', customColors: COLOURS, presets: [{ id: 'p_1_only', name: 'Set', colors: COLOURS }], logo: { url: 'https://elsewhere.example/logo.png' } });
    put('media-library', { items: [] }); put('media-assignments', { airlines: {} }); put('screens', { v: 1, screens: {} }); put('dry-dock', { v: 1, docked: [] });
  }
}, ['Set', 'One film', 'Desk one', 'DESK22'], async (ui) => {
  await ui.enter('admin', ui.password);
  ui.click('remove-sets'); ui.breaks('PUT', '/api/airport-config/', 'offline'); ui.click('drop-0'); await ui.press('answer-yes'); ui.breaks(null); ui.click('drop-0'); await ui.press('answer-yes'); ui.key('Escape');
  for (const s of ['airport', 'screens', 'media', 'people']) { ui.click('nav-' + s); await ui.rest(); }
  ui.click('nav-airport'); await ui.rest(); ui.click('logo-pick'); ui.key('Escape');
  ui.click('nav-screens'); await ui.rest(); ui.click('add-screen'); ui.type('screen-code', 'desk22'); ui.type('screen-name', 'Desk one'); ui.choose('screen-board-3'); await ui.press('save-screen');
  ui.click('change-DESK22'); await ui.rest(); ui.key('Escape');
  // the first of its kind in the library, then in use, then gone
  ui.click('nav-media'); await ui.rest(); ui.click('add-youtube'); ui.type('youtube-address', 'https://youtu.be/abcDEF12345'); ui.type('youtube-name', 'One film'); await ui.press('add-it');
});

// A change that fails after its panel closed, or while someone signs in: the
// line then says which change it was.
both('a change that waits, or fails out of sight', {
  section: 'media', more: (put) => put('media-library', { items: [{ id: 'film', type: 'video', category: 'ads', source: 'upload', url: PICTURES + 'film.mp4', label: 'Film', uploadedAt: 4 }, { id: 'logo', type: 'image', category: 'airport-logo', source: 'upload', url: PICTURES + 'logo.png', label: 'Moncton', uploadedAt: 1 }] })
}, ['Film', 'Moncton', 'Other', 'One film', 'A list', 'winter sale', 'winter_sale.png', 'New hall', 'ABC234', 'Desk', 'gate.two', 'Gate two'], async (ui) => {
  await ui.enter('admin', ui.password);
  const late = async (id, close = true) => { ui.click(id); if (close) shut(ui); await ui.rest(); };
  ui.breaks('PATCH', '/api/media-library/', 'offline');
  ui.click('item-film'); ui.type('item-name', 'Other'); await late('save-item');
  ui.click('item-film'); ui.type('item-seconds', '20'); await late('save-item');
  ui.click('item-film'); ui.choose('item-flights-1'); ui.find('flights-find', 'yqm'); await late('save-item');
  ui.breaks('POST', '/api/media-library/', { status: 403, error: 'x' });
  ui.click('add-file'); ui.file('file', 'winter_sale.png', 'image/png'); await late('upload');
  for (const [address, name] of [['https://youtu.be/abcDEF12345', 'One film'], ['https://www.youtube.com/playlist?list=PLabcdefghij0123456789', 'A list']]) { ui.click('add-youtube'); ui.type('youtube-address', address); ui.type('youtube-name', name); await late('add-it'); }
  ui.breaks('PUT', '/api/media-assignments', { status: 500, error: 'x' });
  ui.click('ads-PD'); ui.click('add-ads'); ui.choose('ad-film'); await late('ads-go');
  ui.breaks(null); ui.choose('kind-0'); ui.click('item-logo'); ui.click('delete-item'); ui.click('answer-no'); ui.key('Escape');
  // people: the server has the last word on a password, a name, the last Admin
  ui.click('nav-people'); await ui.rest();
  for (const problem of ['password-short', 'password-long', 'password-spaces']) { ui.breaks('PUT', '/auth/users/', { status: 400, body: { error: 'x', problem } }); ui.click('password-desk'); ui.type('pass-1', SECRET); ui.type('pass-2', SECRET); await late('save-password', false); ui.key('Escape'); }
  ui.breaks('PUT', '/auth/users/', { status: 409, error: 'x' }); ui.click('role-desk'); ui.choose('role-of-desk-2'); await ui.press('save-role'); ui.key('Escape');
  ui.breaks('DELETE', '/auth/users/', { status: 409, error: 'x' }); ui.click('remove-person-desk'); await ui.press('answer-yes');
  ui.breaks('POST', '/auth/users', { status: 409, error: 'x' }); ui.click('add-person'); ui.type('person-name', 'gate.two'); ui.type('person-shown', 'Gate two'); ui.type('pass-1', SECRET); ui.type('pass-2', SECRET); await late('save-person');
  // two changes refused while signed out, and a password, which never waits
  ui.breaks('PUT', '/', { status: 401, error: 'x' }); ui.click('password-admin'); ui.type('pass-1', SECRET); ui.type('pass-2', SECRET); await late('save-password'); ui.breaks(null); await ui.enter('admin', ui.password);
  ui.click('nav-screens'); await ui.rest(); ui.click('add-screen'); ui.type('screen-code', 'abc234'); ui.type('screen-name', 'New hall'); ui.breaks('PUT', '/', { status: 500, error: 'x' }); await late('save-screen'); ui.breaks(null);
  ui.click('nav-look'); await ui.rest(); ui.choose('size-2'); ui.choose('icons-1'); ui.breaks('PUT', '/', { status: 401, error: 'x' }); ui.click('save-rows'); ui.click('save-icons'); await ui.rest(); ui.breaks(null);
  await ui.enter('admin', ui.password); await ui.rest();
});

// The refusals our own server writes, word for word (the next test takes them
// from its code), and one it does not write, which stays as it came.
both('a file or an airport refused in the fixed words of our own server', { section: 'airport', more: (put) => put('airport:YQM', {}) }, ['the name is not one we take'], async (ui) => {
  ui.breaks('GET', '/api/dry-dock', { status: 200, body: { docked: [], auto: [], autoInfo: {}, watch: { YQM: { state: 'error', since: '2026-10-05T02:37:00Z', noAuto: LISTS.SERVER_SAYS[0] } }, partial: {} } });
  await ui.enter('admin', ui.password); ui.breaks(null);
  const whole = LISTS.SERVER_SAYS.filter((t) => !t.includes('{what}')), open_ = LISTS.SERVER_SAYS.filter((t) => t.includes('{what}'));
  for (const error of [...whole, ...open_.map((t, i) => t.replace('{what}', LISTS.SERVER_WHATS[i])), ...LISTS.SERVER_WHATS.map((w) => open_[2].replace('{what}', w)), open_[2].replace('{what}', 'the name is not one we take')]) {
    ui.breaks('POST', '/api/airport-logo/', { status: 415, error }); ui.breaks('PUT', '/api/airport-config/', { status: 415, error });
    ui.type('name', 'Desk'); await ui.press('save-name');
  }
  ui.breaks(null); ui.type('name', 'Night'); await ui.press('save-name');
  ui.click('nav-look'); await ui.rest(); ui.click('many-fonts'); await ui.rest(); ui.tick('tick-YHZ', true);
  ui.breaks('POST', '/api/bulk-font', { status: 200, body: { results: [{ code: 'YHZ', ok: false, error: 'Config unreadable — left alone' }], undo: {} } }); ui.pick('many-font', 'bricolage'); ui.click('put-fonts'); await ui.press('answer-yes');
});

// ═══ THE FIXED WORDS OF THE SERVER, AND THE NAMES OF AIRPORTS ══════════════

/** The page's words in one language, with no page drawn. */
const speaking = async (language) => (await open({ language, signIn: false })).page.words;

test('each refusal our server can give for a file has French, word for word, and none is kept that it no longer gives', async () => {
  const from = (a, b) => { const i = WORKER.indexOf(a); assert.ok(i > 0, a); const j = WORKER.indexOf(b, i); assert.ok(j > 0, b); return WORKER.slice(i, j); };
  const { UPLOAD_USES, uploadRefused } = new Function(from('const UPLOAD_USES = {', '// Enough of the start of a file') + from('function uploadRefused(', '__name(uploadRefused') + 'return { UPLOAD_USES, uploadRefused };')();
  const all = (src, re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))];
  const kinds = all(from('function isoMediaKind(', '/** The most a file of this kind may be') + from('function uploadCheck(', '__name(uploadCheck'), /(?:found: |\? )"([^"]+)"/g).filter((k) => k !== 'svg');
  const troubles = all(from('function svgTrouble(', '__name(svgTrouble'), /return "([^"]+)"/g);
  assert.ok(kinds.length > 12 && troubles.length > 5, 'the kinds and the troubles are found in the code: ' + kinds.length + ', ' + troubles.length);
  const check = from('function uploadCheck(', '__name(uploadCheck');
  const given = Object.keys(UPLOAD_USES).flatMap((use) => ['', ...kinds, ...(UPLOAD_USES[use].kinds.includes('svg') ? [] : ['svg'])].map((k) => uploadRefused(use, k).error))
    .concat(all(check, /error: "([^"]+)"/g), troubles.map((t) => /error: `([^`]+)\$\{trouble\}`/.exec(check)[1] + t));
  const pin = new Function('return ' + /const FEED_NO_AUTODOCK = (\{[^}]+\})/.exec(WORKER)[1])();
  const reasons = given.concat(Object.values(pin), /return \{ code, error: "(Config unreadable[^"]+)" \}/.exec(WORKER)[1]);

  const en = await speaking('en-CA'), french = await speaking('fr-CA');
  const used = new Set();
  for (const reason of reasons) {
    const small = reason.charAt(0).toLowerCase() + reason.slice(1);
    assert.equal(en.notSavedLine(415, reason), 'Not saved: ' + small + '.', 'in English, as the server gave it');
    const said = french.notSavedLine(415, reason);
    assert.ok(said.startsWith('Non enregistré\u00A0: ') && said.endsWith('.') && !said.includes(small) && !/\b(must|this|picture|file is|the|and)\b/.test(said), reason + ' -> ' + said);
    const known = LISTS.SERVER_SAYS.filter((t) => t === reason || t.includes('{what}') && reason.startsWith(t.replace('{what}', '')));
    assert.equal(known.length, 1, reason); used.add(known[0]);
    if (known[0] !== reason) used.add(reason.slice(known[0].indexOf('{what}')));
  }
  assert.deepEqual([...LISTS.SERVER_SAYS, ...LISTS.SERVER_WHATS].filter((t) => !used.has(t)), [], 'words the server does not write any more');
  assert.equal(french.notSavedLine(415, 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is a video'), 'Non enregistré\u00A0: un logo doit être une image PNG, JPEG, WebP, GIF ou SVG, et ce fichier est une vidéo.');
  // half known is not known: it is shown as it came, and never in two languages
  for (const odd of ['A logo must be blue', LISTS.SERVER_SAYS[4].replace('{what}', 'a hologram')]) assert.ok(french.notSavedLine(415, odd).includes(odd.slice(1)), odd);
  // why Moncton stays on the boards
  const why = (w) => w.dockLists({ watch: { YQM: { state: 'error', since: '2026-12-01T10:00:00Z', noAuto: pin.YQM } } }).trouble[0].words;
  assert.match(why(en), /It stays on the boards: second source; stream 1 is pinned here\.$/);
  assert.match(why(french), /Il reste sur les tableaux\u00A0: il a une deuxième source de vols, et la diffusion YouTube 1 y reste\.$/);
});

test('a real refusal of a real file, in French', async () => {
  const ui = await open({ language: 'fr-CA', section: 'airport' });
  const logo = (body) => { const n = ui.$('logo-file'); n.files = [new File([body], 'logo.svg', { type: 'image/svg+xml' })]; send(n, 'change'); };
  logo('<svg xmlns="http://www.w3.org/2000/svg" onload="x"/>');
  assert.equal(await ui.line('logo', /^Non enregistré/), 'Non enregistré\u00A0: un logo SVG doit être un simple dessin, et celui-ci contient un gestionnaire d’événements (onload, onclick et autres).');
  ui.click('speak-en');
  assert.equal(ui.text('line-logo'), 'Not saved: an SVG logo must be a plain drawing, and this one holds an event handler (onload, onclick and the like).');
});

test('an airport has its French name in French: the one the homepage has, in every place that names it', async () => {
  const en = await speaking('en-CA'), french = await speaking('fr-CA');
  const home = new Function('return ' + /var AIRPORTS = (\[[\s\S]*?\n  \]);/.exec(HOME)[1])();
  const own = home.filter((a) => a[3]);
  assert.ok(own.length > 4);
  for (const [, code, , name] of own) assert.equal(french.place(code), name + ' (' + code + ')');
  for (const [code, name, other] of LISTS.AIRPORTS) {
    assert.equal(en.place(code), name + ' (' + code + ')');
    assert.equal(french.place(code), (other || name) + ' (' + code + ')');
    assert.ok(other === undefined || other !== name && typeof other === 'string', code);
    // the two airports called Sydney say where they are, in French too; any other has the homepage's
    if (other && !own.some((a) => a[1] === code)) assert.match(code + other, /^(SYD|YQY)Sydney, (Australie|Nouvelle-Écosse)$/);
    assert.doesNotMatch(french.place(code), /Australia|Nova Scotia|Québec City/);
  }
  assert.equal(new Set(LISTS.AIRPORTS.map((a) => french.place(a[0]))).size, LISTS.AIRPORTS.length);

  const ui = await open({ language: 'fr-CA', section: 'look' });
  const options = () => [...walk(ui.$('app'))].filter((n) => n instanceof Element && n.getAttribute('role') === 'option').map((n) => n.textContent);
  send(ui.$('airport'), 'click');
  const list = options(), by = list.map((t) => t.slice(0, -3));
  assert.equal(list.length, LISTS.AIRPORTS.length);
  assert.deepEqual(by, [...by].sort((a, b) => a.localeCompare(b, 'fr')), 'in the order of the French names');
  // it is found by either name, in either language
  for (const [typed, first] of [['philadelphie', 'PhiladelphiePHL'], ['philadelphia', 'PhiladelphiePHL'], ['quebec', 'QuébecYQB'], ['new orl', 'La Nouvelle-OrléansMSY'], ['nouvelle-orl', 'La Nouvelle-OrléansMSY'], ['edim', 'ÉdimbourgEDI'], ['londres', 'Londres HeathrowLHR']]) {
    ui.type('airport', typed); assert.equal(options()[0], first, typed);
  }
  ui.type('airport', 'quebec city'); ui.key('Enter', ui.$('airport')); await ui.settled();
  assert.equal(ui.$('airport').value, 'Québec (YQB)');
  assert.equal(ui.doc.title, 'Apparence, Québec (YQB) - Paramètres');
  ui.choose('size-2'); ui.click('save-rows');
  await ui.line('rows', /à Québec \(YQB\)/);
  ui.click('speak-en');
  assert.equal(ui.text('line-rows'), 'Saved for the departures and arrivals boards at Québec City (YQB). Screens change within 2 minutes.', 'the name follows the language too');
  send(ui.$('airport'), 'click'); ui.type('airport', 'philadelphie'); assert.equal(options()[0], 'PhiladelphiaPHL'); ui.key('Escape');
  // what is sent for every airport is in one order, whatever the list looks like
  const sent = [];
  for (const language of ['en-CA', 'fr-CA']) {
    const x = await open({ language });
    x.click('many-fonts'); await x.settled(); x.click('tick-all'); x.api.breaks((m, p) => (m === 'POST' && p === '/api/bulk-font' ? { status: 200, body: { results: [], undo: {} } } : null));
    x.click('put-fonts'); x.click('answer-yes'); await x.settled();
    sent.push(x.api.writes()[0].body.airports);
  }
  assert.equal(sent[0].length, LISTS.AIRPORTS.length); assert.deepEqual(sent[1], sent[0]);
});

// ═══ WHICH LANGUAGE ════════════════════════════════════════════════════════

const lang = (ui) => ui.doc.documentElement.getAttribute('lang');
const pressed = (ui) => ['en', 'fr'].map((l) => ui.$('speak-' + l).getAttribute('aria-pressed')).join();

test('the first time, the page is in the language of the browser; a pick here is remembered, and wins', async () => {
  for (const [language, speaks] of [['fr', 'fr'], ['fr-CA', 'fr'], ['FR-fr', 'fr'], ['en-CA', 'en'], ['de-DE', 'en'], ['frr', 'en'], ['', 'en']]) {
    const ui = await open({ language, signIn: false });
    assert.equal(lang(ui), speaks, language);
    assert.equal(ui.text('signin-go'), speaks === 'fr' ? 'Se connecter' : 'Sign in', language);
    assert.equal(ui.doc.title, speaks === 'fr' ? 'Connexion - Paramètres' : 'Sign in - Settings');
    assert.ok(!ui.store.has('settings_language'), 'nothing is kept before a pick');
  }
  const ui = await open({ language: 'en-CA', signIn: false });
  ui.click('speak-fr');
  assert.equal(ui.store.get('settings_language'), 'fr');
  const next = await open({ language: 'en-CA', storage: { settings_language: 'fr' }, section: 'media' });
  assert.equal(lang(next), 'fr'); assert.match(next.words(), /^Médias/);
  const back = await open({ language: 'fr-CA', storage: { settings_language: 'en' }, signIn: false });
  assert.equal(lang(back), 'en');
  const odd = await open({ language: 'fr-CA', storage: { settings_language: 'de' }, signIn: false });
  assert.equal(lang(odd), 'fr', 'a language the page does not have is no pick');
});

test('a browser that keeps nothing, or tells no language, still has a page in English', () => {
  assert.equal(make({}).words.say('Save'), 'Save');
  assert.equal(make({ localStorage: { getItem() { throw new Error('refused'); } } }).words.savedLine('every screen'), 'Saved for every screen. Screens change within 2 minutes.');
});

test('the switch: each language by its own name, a button each, in the bar and on the sign-in box', async () => {
  const ui = await open({ signIn: false });
  const look = (where) => {
    const group = ui.$('speak-en').parentNode;
    assert.ok(where.contains(group));
    assert.equal(group.getAttribute('role'), 'group');
    assert.equal(group.getAttribute('aria-label'), lang(ui) === 'fr' ? 'Langue de cette page' : 'Language of this page');
    assert.deepEqual(group.childNodes.map((b) => [b.tagName, b.getAttribute('type'), b.getAttribute('lang'), b.textContent]), [['button', 'button', 'en', 'English'], ['button', 'button', 'fr', 'Français']]);
  };
  look(ui.$('signin')); assert.equal(pressed(ui), 'true,false');
  ui.click('speak-fr');
  look(ui.$('signin')); assert.equal(pressed(ui), 'false,true');
  assert.equal(ui.doc.activeElement.id, 'speak-fr', 'the keyboard stays on the switch');
  await ui.signIn();
  look(ui.$('app')); assert.equal(pressed(ui), 'false,true');
  // it can be seen when the keyboard is on it, and pressed with a finger
  assert.match(CSS, /:focus-visible \{ outline: 3px solid/);
  assert.doesNotMatch(CSS, /\.tongues[^{]*\{[^}]*outline: *(none|0)/);
});

test('on the sign-in box, the name, the password, the message and the tick stay', async () => {
  const ui = await open({ signIn: false });
  await ui.signIn('admin', SECRET);
  assert.equal(ui.text('signin-line'), 'Wrong user name or password.');
  ui.type('signin-pass', SECRET);
  ui.click('speak-fr');
  assert.equal(ui.text('signin-line'), 'Nom d’utilisateur ou mot de passe incorrect.');
  assert.equal([...walk(ui.$('signin'))].find((n) => n.tagName === 'label' && n.getAttribute('for') === 'signin-name').textContent, 'Nom d’utilisateur', 'the box asks for what its message names');
  assert.deepEqual([ui.$('signin-name').value, ui.$('signin-pass').value], ['admin', SECRET]);
  // a change that waits for the sign-in
  await ui.signIn('admin'); await ui.until(() => ui.has('size-2'), 'the look');
  ui.choose('size-2'); ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'x' } : null)); ui.click('save-rows'); await ui.settled(); ui.api.breaks(null);
  ui.$('signin-again').checked = false;
  ui.click('speak-en');
  assert.equal(ui.$('signin-again').checked, false);
  assert.match(ui.text('signin-again-box'), /^Send my change again$/);
  ui.$('signin-again').checked = true;
  // the answers of the box itself
  ui.click('signin-back'); assert.equal(ui.text('signin-ask'), 'Leave without saving?');
  assert.equal(ui.doc.title, 'Sign in - Settings');
  ui.click('speak-fr'); assert.equal(ui.text('signin-ask'), 'Quitter sans enregistrer?');
  assert.equal(ui.doc.title, 'Connexion - Paramètres', 'the name of the tab follows on that question too');
  ui.click('signin-stay');
  await ui.signIn('admin'); await ui.line('rows', /^Enregistré pour les tableaux des départs et des arrivées à Moncton \(YQM\)\. Les écrans changent en moins de 2 minutes\.$/);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'large', 'sent again, and kept');
});

test('a change of language loses nothing: the section, the airport, the picks, what is typed, a line, an open TV', async () => {
  const ui = await open({ section: 'look' });
  send(ui.$('airport'), 'click'); ui.type('airport', 'YHZ'); ui.key('Enter', ui.$('airport')); await ui.settled(40);
  const before = ui.api.sent.length;
  ui.choose('size-2'); ui.click('way-own'); ui.type('set-name', 'Evening');
  ui.click('speak-fr');
  assert.equal(lang(ui), 'fr'); assert.equal(ui.doc.title, 'Apparence, Halifax (YHZ) - Paramètres');
  assert.match(ui.words(), /^Apparence\u00A0: tous les tableaux à Halifax/);
  assert.ok(ui.$('size-2').checked && ui.has('save-rows') && ui.text('way-title') === fr('My own colours'));
  assert.equal(ui.$('set-name').value, 'Evening');
  assert.equal(ui.$('airport').value, 'Halifax (YHZ)');
  assert.equal(ui.panels(), 0, 'nothing is lost, so nothing is asked');
  assert.equal(ui.doc.activeElement.id, 'speak-fr');
  assert.equal(ui.api.sent.length, before, 'and the server is not asked again');
  await ui.settled(); ui.click('save-rows');
  await ui.line('rows', /^Enregistré/);
  assert.match(ui.text('announcer'), /^Enregistré/, 'read out when it is saved');
  ui.click('speak-en');
  assert.equal(ui.text('announcer'), '', 'and not left in French for a page that is in English');
  assert.equal(ui.text('line-rows'), 'Saved for the departures and arrivals boards at Halifax (YHZ). Screens change within 2 minutes.', 'a line on the page follows');
  // a name typed, a role picked, the choices of a TV open
  ui.click('nav-airport'); await ui.until(() => ui.has('name'), 'the name'); ui.type('name', 'Stanfield'); ui.click('speak-fr');
  assert.equal(ui.$('name').value, 'Stanfield'); assert.equal(ui.text('name-not-yet'), 'Pas encore enregistré');
  ui.click('nav-people'); await ui.until(() => ui.has('role-desk'), 'the people'); ui.click('role-desk'); ui.choose('role-of-desk-0'); ui.click('speak-en');
  assert.ok(ui.$('role-of-desk-0').checked && ui.has('save-role')); assert.equal(ui.text('save-role'), 'Save'); ui.key('Escape');
  ui.click('nav-screens'); await ui.until(() => ui.has('change-GATE44'), 'the screens'); ui.click('change-GATE44'); ui.choose('turned-GATE44'); ui.choose('turn-GATE44-2'); ui.click('speak-fr');
  assert.ok(ui.$('turned-GATE44').checked && ui.$('turn-GATE44-2').checked && ui.has('save-screen')); assert.equal(ui.text('save-screen'), 'Enregistrer');
  ui.key('Escape'); assert.equal(ui.text('answer-yes'), 'Fermer sans enregistrer'); ui.click('answer-yes');
  // a search in the library
  ui.click('nav-media'); await ui.until(() => ui.has('library-words'), 'the library'); ui.type('library-words', 'film'); ui.click('speak-en');
  assert.equal(ui.$('library-words').value, 'film'); assert.ok(ui.has('item-film') && !ui.has('item-pic'));
});

test('a line of several parts follows the language whole: an airport that gave no answer, an ad or a TV with no name', async () => {
  const ui = await open({ language: 'fr-CA', section: 'look', more: (put) => {
    put('media-library', { items: [{ id: 'none', type: 'image', category: 'ads', source: 'upload', url: PICTURES + 'none.png', label: '', uploadedAt: 5 }] });
    put('media-assignments', { airlines: { AC: { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: { mode: 'rotate', itemIds: ['none', 'gone', 'gone2'], primaryId: 'none' } } } });
    put('screens', { v: 1, screens: { GATE44: { name: '', airport: 'YQM', board: 'gids', gate: '4' } } });
  } });
  ui.click('many-fonts'); await ui.settled(); ui.choose('tick-YHZ');
  ui.api.breaks((m, p) => (m === 'POST' && p === '/api/bulk-font' ? { status: 200, body: { results: [{ code: 'YQM', ok: true, to: 'bricolage' }], undo: {} } } : null));
  const font = ui.$('many-font'); font.value = 'bricolage'; send(font, 'change');
  ui.click('put-fonts'); ui.click('answer-yes');
  assert.equal(await ui.line('many', /YHZ \(/), 'Police changée dans 1 des 2 aéroports\u00A0: YQM. Les écrans changent en moins de 2 minutes. Non changé\u00A0: YHZ (aucune réponse).'); ui.api.breaks(null);
  ui.click('speak-en');
  assert.match(ui.text('line-many'), /^Changed at 1 of 2: YQM\. .* Not changed: YHZ \(no answer\)\.$/);
  ui.click('speak-fr'); assert.match(ui.text('line-many'), /YHZ \(aucune réponse\)\.$/); ui.key('Escape');

  // an ad no longer in the library is "it", and one with no name has none, in both
  ui.click('nav-media'); await ui.until(() => ui.has('ads-AC'), 'the ads'); ui.click('ads-AC');
  for (const [press, french, english] of [['ad-down-1', /«\u00A0cet élément\u00A0»/, /"it"/], ['ad-down-0', /«\u00A0Sans nom\u00A0»/, /"No name"/]]) {
    if (ui.text('speak-fr') && lang(ui) !== 'fr') ui.click('speak-fr');
    ui.click(press); await ui.line('ads', french); ui.click('speak-en');
    assert.match(ui.text('line-ads'), english); assert.doesNotMatch(ui.text('line-ads'), french);
  }
  ui.click('speak-fr');
  ui.click('nav-screens'); await ui.until(() => ui.has('remove-GATE44'), 'the TV'); ui.click('remove-GATE44'); ui.click('answer-yes');
  await ui.line('screens', /Sans nom \(GATE44\)/); ui.click('speak-en');
  assert.match(ui.text('line-screens'), /No name \(GATE44\)/);
});

test('the account of a person is removed, and not the person; a screen is removed by its name', async () => {
  const ui = await open({ language: 'fr-CA', section: 'people' });
  assert.equal(ui.$('remove-person-desk').getAttribute('aria-label'), 'Supprimer le compte\u00A0: Desk');
  ui.click('remove-person-desk'); assert.match(ui.text('layers'), /^Supprimer ce compte\u00A0: Desk\?/); ui.key('Escape');
  ui.click('speak-en'); ui.click('remove-person-desk'); assert.match(ui.text('layers'), /^Remove the account of Desk\?/); ui.key('Escape');
  assert.match(fr('Not saved: this is the last Admin, so it cannot be removed.'), /son compte ne peut pas être supprimé\.$/);
});

test('the choices of a TV in one line read as a list, in French', async () => {
  const w = await speaking('fr-CA');
  const c = (more) => ({ langs: [], view: '', turned: '', order: LISTS.SCREEN_BLOCKS.map((b) => b.value), ordered: false, bg: '', pics: [], ...more, blocks: { ...Object.fromEntries(LISTS.SCREEN_BLOCKS.map((b) => [b.value, true])), ...(more || {}).blocks } });
  const names = LISTS.SCREEN_BLOCKS.slice(0, 3).map((b) => fr(b.label)).map((t) => t.charAt(0).toLowerCase() + t.slice(1));
  const off = (n) => w.choicesWords(c({ blocks: Object.fromEntries(LISTS.SCREEN_BLOCKS.slice(0, n).map((b) => [b.value, false])) }), 'gids');
  for (const n of [1, 2, 3]) assert.ok(off(n).includes('Blocs masqués (' + names.slice(0, n).join(', ') + ')'), off(n));
});

test('a name that is also a word of the page is never translated', async () => {
  const words = ['Departures', 'Sign out', 'Remove', 'Night', 'Save'];
  for (const w of words) assert.ok(w === 'Night' || FR[w] !== w && Object.hasOwn(FR, w), w);
  const ui = await open({ language: 'fr-CA', section: 'screens', more: (put, person) => {
    put('screens', { v: 1, screens: { GATE44: { name: 'Departures', airport: 'YQM', board: 'gids', gate: '4' } } });
    put('user:desk', JSON.parse(person('operator', 'Sign out')));
    put('airport:YQM', { displayName: 'Arrivals only', theme: 'custom', customColors: COLOURS, presets: [{ id: 'p_1_aaaa', name: 'Remove', colors: COLOURS }] });
    put('media-library', { items: [{ id: 'pic', type: 'image', category: 'ads', source: 'upload', url: PICTURES + 'pic.png', label: 'Save', uploadedAt: 5 }] });
  } });
  assert.match(ui.words(), /Departures/); ui.click('remove-GATE44'); assert.match(ui.text('layers'), /^Supprimer Departures\?/); ui.key('Escape');
  ui.click('nav-look'); await ui.until(() => ui.has('set-0'), 'the sets'); assert.match(ui.words(), /Remove/);
  ui.click('nav-airport'); await ui.until(() => ui.has('name'), 'the name'); assert.equal(ui.$('name').value, 'Arrivals only');
  ui.click('nav-media'); await ui.until(() => ui.has('item-pic'), 'the library'); assert.match(ui.text('item-pic'), /^Save/);
  ui.click('nav-people'); await ui.until(() => ui.has('role-desk'), 'the people'); assert.match(ui.words(), /Sign out/);
});

test('a TV with no name is sent with the name it always was', async () => {
  for (const language of ['en-CA', 'fr-CA']) {
    const ui = await open({ language, section: 'screens', more: (put) => put('screens', { v: 1, screens: { GATE44: { name: '', airport: 'YQM', board: 'gids', gate: '4' } } }) });
    assert.match(ui.words(), language === 'fr-CA' ? /Sans nom/ : /No name/);
    ui.click('change-GATE44'); ui.choose('turned-GATE44'); ui.choose('turn-GATE44-2'); ui.click('save-screen'); await ui.settled();
    assert.equal(ui.api.writes()[0].body.name, 'No name', language);
  }
});

test('a TV with no name has an empty field for it, not our words for no name', async () => {
  for (const language of ['en-CA', 'fr-CA']) {
    const ui = await open({ language, section: 'screens', more: (put) => put('screens', { v: 1, screens: { GATE44: { name: '', airport: 'YQM', board: 'gids', gate: '4' }, GATE55: { name: 'Pier', airport: 'YQM', board: 'gids', gate: '5' } } }) });
    ui.click('change-GATE44'); assert.equal(ui.$('screen-name').value, '', language);
    ui.type('screen-name', 'Hall'); ui.click('save-screen'); await ui.settled();
    assert.equal(ui.api.writes()[0].body.name, 'Hall', language);
    shut(ui);
    ui.click('change-GATE55'); assert.equal(ui.$('screen-name').value, 'Pier', 'a name there is stays in it');
  }
});

// v24278 measured the bar in English alone. In French, with a role as long as
// Gestionnaire, an ellipsis hid the end of it, and the language switch beside
// it left it less room still. Measured in Chrome at 25 widths from 320 to 1680.
test('who is signed in, the name and the role, is never cut short in the bar', () => {
  const rule = (css, name) => [...css.matchAll(/^ *([^{}\n]+) \{ ([^}]*) \}/gm)].filter((m) => m[1].split(', ').includes(name)).map((m) => m[2]);
  const who = rule(CSS, '.who');
  assert.equal(who.length, 2, 'the one of every width, and the one of a phone');
  for (const r of who) assert.doesNotMatch(r, /nowrap|ellipsis|overflow: hidden|max-height/);
  assert.match(who[0], /white-space: normal/, 'the bar has one line for all the rest');
  assert.match(who[0], /min-width: 0/); assert.match(who[0], /overflow-wrap: break-word/);
  // on a line beside the switch before the buttons leave it less than the longest role
  const phone = CSS.slice(CSS.lastIndexOf('@media', CSS.indexOf('order: 4;')), CSS.indexOf('order: 4;'));
  assert.ok(Number(/max-width: (\d+)px/.exec(phone)[1]) >= 700, phone.slice(0, 40));
  // the airport picker gives way first, down to its least
  assert.ok(Number(/\.finder\.airport \{ flex: 0 (\d+) /.exec(CSS)[1]) >= 10000);
});

test('a sentence with no French yet is shown in English, never blank and never half of it', async () => {
  const some = { ...FR }; delete some['Row size']; delete some['Saved for {where}. {when}'];
  const ui = await open({ language: 'fr-CA', french: some });
  assert.match(ui.text('part-size'), /^Row size/);
  ui.choose('size-2'); ui.click('save-rows');
  assert.equal(await ui.line('rows', /^Saved/), 'Saved for les tableaux des départs et des arrivées à Moncton (YQM). Les écrans changent en moins de 2 minutes.');
  // and with no French file at all, the page is there in English
  const none = await open({ language: 'fr-CA', french: {} });
  assert.match(none.words(), /^Look: every board at Moncton/);
  assert.equal(make({}).words.say('toString'), 'toString', 'only words the file has itself');
});

test('one thing, or more of them; dates and sizes as each language writes them', async () => {
  const items = (n) => (put) => put('media-library', { items: Array.from({ length: n }, (_, i) => ({ id: 'i' + i, type: 'image', category: 'ads', source: 'upload', url: PICTURES + i + '.png', sizeBytes: 1600000, label: 'P' + i, uploadedAt: Date.UTC(2026, 4, 28, 20, 26) })) });
  for (const [language, n, says] of [['en-CA', 0, '0 items'], ['en-CA', 1, '1 item'], ['en-CA', 2, '2 items'], ['fr-CA', 0, '0 élément'], ['fr-CA', 1, '1 élément'], ['fr-CA', 2, '2 éléments']]) {
    const ui = await open({ language, section: 'media', more: items(n) });
    assert.ok([...walk(ui.$('main'))].some((x) => x.data === says), language + ' ' + says);
  }
  const ui = await open({ language: 'fr-CA', section: 'media', more: items(1) });
  assert.match(ui.text('item-i0'), /Image, 1,5\u00A0Mo/);
  ui.click('item-i0'); assert.match(ui.text('layers'), /Ajout\u00A0: 28 mai/); assert.doesNotMatch(ui.text('layers'), /\bMay\b/);
});

test('the French file is loaded before the page, from the same place, and the page says French without JavaScript too', () => {
  const at = (w) => HTML.indexOf(w);
  const files = ['words-fr.js', 'colours.js', 'settings.js'].map((f) => at('<script src="' + f + '" defer></script>'));
  assert.ok(files[0] > 0 && files[0] < files[1] && files[1] < files[2], 'the words and the colour rules come before the page');
  assert.match(HTML, /<noscript>[\s\S]*<p class="noscript" lang="fr">[^<]+JavaScript[^<]+<\/p><\/noscript>/);
  // a browser has no module: the words go on the window
  const win = {};
  new Function('window', 'module', read('settings-site', 'public', 'words-fr.js'))(win, undefined);
  assert.deepEqual(win.SETTINGS_FR, FR);
  // the rules of the site: a script of its own address, and no address in it
  assert.match(read('settings-site', 'public', '_headers'), /script-src 'self';/);
  assert.doesNotMatch(read('settings-site', 'public', 'words-fr.js'), /https?:/);
});

test('the walks reach the words of the page', () => {
  // not every one: some lines need a fault a walk does not make. The share is
  // what keeps a section or a panel from dropping out of the walks unseen.
  const not = Object.keys(FR).filter((k) => !reached.has(k));
  assert.ok(not.length < Object.keys(FR).length * 0.06, not.length + ' never reached: ' + not.join(' | '));
});
