'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// WHEN AN AIRPORT WILL NOT SHARE ITS FLIGHT LIST, THE BOARD SAYS WHO
// (2026-11-18; docs/AIRPORT-FEED-NOTICE.md).
//
// A feed that is down reads "Live data unavailable" everywhere. For an
// airport that has been asked for its flight information and will not give
// it, the boards name it instead, in one of two states:
//   'refused'  it has answered in writing that it will not share it;
//   'blocked'  it has not answered, and its website does not let the board
//              read the list.
// What is held here:
//   - the table (feed-router.js AIRPORT_FEED_NOTICE) is EMPTY on this branch,
//     so no board anywhere changes by one word;
//   - both sentences exist in all nine languages, carry the airport's name
//     and leave no placeholder behind, for every way a name is found;
//   - with no state the helper says exactly what the boards said before;
//   - the review parameter (?feednotice=) works on localhost and nowhere else;
//   - every passenger surface (the list, the gate, the belt, the phone
//     layout, the strip, the phone app) reads the one helper;
//   - a board that names its airport stays on that airport: the rescue that
//     sends a board with no feed to the tour leaves it alone;
//   - two sentences are stacked, never side by side with a bar left over.
// Nothing here opens a browser or reaches a network.
// ═══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ROUTER = read('fids-current/js/feed-router.js');
const CORE = read('fids-current/js/fids-core.js');
const APP = read('fids-current/app.html');
const CSS = read('fids-current/css/display-overrides.css');
const BS = require(path.join(ROOT, 'fids-current', 'js', 'board-strings.js'));
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const STATES = { refused: 'feedRefused', blocked: 'feedBlocked' };

// The board's own table of airports, as fids-core.js writes it.
const AP = Function('return ' + (function () {
  const at = CORE.indexOf('const AP = {'); let d = 0;
  for (let k = CORE.indexOf('{', at); k < CORE.length; k++) { if (CORE[k] === '{') d++; else if (CORE[k] === '}' && --d === 0) return CORE.slice(CORE.indexOf('{', at), k + 1); }
  return '{}';
})())();
const fnSrc = (src, name) => {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
};

// feed-router.js in a window of its own: a board (the board's AP) or the
// phone app (AP holds time zones only), at an address.
function router(o) {
  o = o || {};
  const ctx = {
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, key() { return null; }, length: 0 },
    console: { log() {}, warn() {}, error() {} }, Date, JSON, Math, Object, Array, String, Number, Error, Promise, URL, isNaN, parseInt, parseFloat, RegExp,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    dispatchEvent() {}, setTimeout: () => 0, fetch: async () => { throw new Error('test: no network'); },
    BoardStrings: BS,
    AP: o.app ? { YVR: { tz: 'America/Vancouver' }, YYZ: { tz: 'America/Toronto' }, MAN: { tz: 'Europe/London' } } : AP,
    location: { hostname: o.host || 'fids.orionconnected.com', search: o.search || '' }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ROUTER, ctx);
  return ctx;
}

test('the table is empty: no airport has a notice, and no board says anything new', () => {
  assert.match(ROUTER, /\nvar AIRPORT_FEED_NOTICE = \{\};\n/, 'empty in the source');
  const W = router();
  assert.deepEqual(Object.keys(W.AIRPORT_FEED_NOTICE), []);
  for (const code of ['YYZ', 'DCA', 'IAD', 'YVR', 'MAN', 'YQM', 'YHZ', '']) {
    assert.equal(W.fidsFeedNoticeState(code), null, code);
    assert.equal(W.fidsFeedDownKey(code), 'feedUnavailable', code);
    for (const l of LANGS) {
      assert.equal(W.fidsFeedDownText(code, l), BS.bs('feedUnavailable', l), `${code} ${l}: the words it always had`);
      assert.equal(W.fidsFeedDownText(code, l, { time: '14:05' }), BS.fmt('feedStale', l, { TIME: '14:05' }, true), `${code} ${l}: and with a time`);
    }
  }
});

test('the two sentences are in the store in all nine languages, each whole, each naming the airport', () => {
  assert.equal(BS.STR.feedRefused.en, '{AIRPORT} has refused to share this information with you.');
  assert.equal(BS.STR.feedBlocked.en, '{AIRPORT} is not letting this board read its flight information.');
  for (const key of Object.values(STATES)) {
    const e = BS.STR[key];
    assert.ok(e, key);
    for (const l of LANGS) {
      assert.ok(typeof e[l] === 'string' && e[l].trim().length > 12, `${key}.${l}`);
      assert.equal((e[l].match(/\{AIRPORT\}/g) || []).length, 1, `${key}.${l} names the airport once`);
      assert.doesNotMatch(e[l].replace('{AIRPORT}', ''), /[{}]/, `${key}.${l}: no other placeholder`);
      assert.match(e[l], /[.。]$/, `${key}.${l} is a whole sentence`);
      if (l !== 'en') assert.notEqual(e[l], e.en, `${key}.${l} is not the English`);
    }
    assert.match(e.ja, /[぀-ヿ]/); assert.match(e.zh, /[一-鿿]/); assert.match(e.ar, /[؀-ۿ]/);
    assert.equal(e.$src.en, 'house');
    for (const l of LANGS.slice(1)) assert.equal(e.$src[l], 'careful', `${key}.${l} is marked as our own translation`);
  }
  assert.notEqual(BS.STR.feedRefused.fr, BS.STR.feedBlocked.fr);
});

test('for both states and all nine languages the helper gives a sentence with the airport name in it and nothing left to fill', () => {
  // How each airport's name is found: the store by its code (Vancouver,
  // Reagan National), the board's own table (Dulles through a template,
  // Pearson and Manchester by the name as written).
  const cases = [
    ['YVR', (l) => BS.bs('apHdrYVR', l)],
    ['DCA', (l) => BS.bs('apHdrDCA', l)],
    ['IAD', (l) => BS.fmt('apHdrIntl', l, { NAME: 'Washington Dulles' }, true)],
    ['YYZ', () => 'Toronto Pearson International Airport'],
    ['MAN', () => 'Manchester Airport']
  ];
  for (const [state, key] of Object.entries(STATES)) {
    for (const [code, nameIn] of cases) {
      const W = router();
      W.AIRPORT_FEED_NOTICE[code] = state;
      assert.equal(W.fidsFeedNoticeState(code), state);
      assert.equal(W.fidsFeedDownKey(code), key);
      for (const l of LANGS) {
        const name = nameIn(l);
        assert.ok(name && name.length > 5, `${code} ${l}: a name`);
        assert.equal(W.fidsFeedNoticeName(code, l), name, `${code} ${l}`);
        const txt = W.fidsFeedDownText(code, l);
        assert.ok(txt && txt.trim().length > name.length, `${state} ${code} ${l}: not empty`);
        assert.ok(txt.includes(name), `${state} ${code} ${l}: names the airport (${txt})`);
        assert.doesNotMatch(txt, /[{}]|undefined|null/, `${state} ${code} ${l}: nothing left to fill (${txt})`);
        assert.equal(txt, BS.fmt(key, l, { AIRPORT: name }, true), `${state} ${code} ${l}: the store's sentence`);
        assert.notEqual(txt, BS.bs('feedUnavailable', l));
        // With the time of the last list: the sentence, then the store's "Last update".
        const timed = W.fidsFeedDownText(code, l, { time: '14:05' });
        assert.equal(timed, txt + ' ' + BS.fmt('feedLastUpdate', l, { TIME: '14:05' }, true), `${state} ${code} ${l}: with a time`);
      }
      // Every other airport is untouched by one airport's state.
      assert.equal(W.fidsFeedDownText(code === 'YVR' ? 'YYZ' : 'YVR', 'en'), 'Live data unavailable');
    }
  }
  // English, to the letter.
  const W = router();
  W.AIRPORT_FEED_NOTICE.YVR = 'refused';
  assert.equal(W.fidsFeedDownText('YVR', 'en'), 'Vancouver International Airport has refused to share this information with you.');
  W.AIRPORT_FEED_NOTICE.YVR = 'blocked';
  assert.equal(W.fidsFeedDownText('yvr', 'en'), 'Vancouver International Airport is not letting this board read its flight information.');
  // A value that is not one of the two states is no state.
  W.AIRPORT_FEED_NOTICE.YVR = 'maybe';
  assert.equal(W.fidsFeedNoticeState('YVR'), null);
  assert.equal(W.fidsFeedDownText('YVR', 'en'), 'Live data unavailable');
});

test('the phone app, which has no table of airport names, prints the same name from the store, or its own for an airport the store does not name', () => {
  const W = router({ app: true });
  W.AIRPORT_FEED_NOTICE.YVR = 'refused';
  W.AIRPORT_FEED_NOTICE.MAN = 'blocked';
  const B = router();
  B.AIRPORT_FEED_NOTICE.YVR = 'refused';
  for (const l of LANGS) {
    assert.equal(W.fidsFeedDownText('YVR', l, { name: 'Vancouver' }), B.fidsFeedDownText('YVR', l), `${l}: the app and the boards say the same sentence`);
    const man = W.fidsFeedDownText('MAN', l, { name: 'Manchester' });
    assert.ok(man.includes('Manchester') && !/[{}]/.test(man), `${l}: ${man}`);
  }
  assert.equal(W.fidsFeedDownText('MAN', 'en'), 'MAN is not letting this board read its flight information.', 'with no name at all, the code');
});

test('an airport is named by the store before it is given a state: the rule the table is held to', () => {
  // The table is empty today; the day an airport is added, its name must
  // already be in the store under 'apHdr' + its code, in all nine languages,
  // so the boards and the phone app print one name.
  const W = router();
  for (const code of Object.keys(W.AIRPORT_FEED_NOTICE)) {
    assert.ok(Object.prototype.hasOwnProperty.call(STATES, W.AIRPORT_FEED_NOTICE[code]), code + ': refused or blocked');
    const e = BS.STR['apHdr' + code];
    assert.ok(e, `${code} has a state, so the store names it (apHdr${code})`);
    for (const l of LANGS) assert.ok(e[l] && !/[{}]/.test(e[l]), `apHdr${code}.${l}`);
  }
  // Vancouver's, added with this change: the words the board's template gives.
  for (const l of LANGS) assert.equal(BS.bs('apHdrYVR', l), BS.fmt('apHdrIntl', l, { NAME: 'Vancouver' }, true), l);
  // And it changes nothing in the header, which shows the city's short name there.
  assert.equal(AP.YVR.hdrKey, undefined, 'the header pill is as it was');
});

test('the review parameter forces a state on a copy served from this machine, and nowhere else', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(router({ host, search: '?ap=YVR&feednotice=refused' }).fidsFeedNoticeState('YVR'), 'refused', host);
    assert.equal(router({ host, search: '?feednotice=blocked&ap=YVR' }).fidsFeedNoticeState('YVR'), 'blocked', host);
    assert.equal(router({ host, search: '?ap=YVR&feednotice=anything' }).fidsFeedNoticeState('YVR'), null, host + ': only the two states');
    assert.equal(router({ host, search: '?ap=YVR&feednotice=refusedx' }).fidsFeedNoticeState('YVR'), null, host);
    assert.equal(router({ host, search: '?ap=YVR' }).fidsFeedNoticeState('YVR'), null, host + ': nothing without it');
  }
  for (const host of ['fids.orionconnected.com', 'www.orionconnected.com', 'orionconnected.app', 'branch-fids.example.workers.dev', 'localhost.example.com', 'evil-localhost', '10.0.0.5']) {
    const W = router({ host, search: '?ap=YVR&feednotice=refused' });
    assert.equal(W.fidsFeedNoticeState('YVR'), null, host + ': the parameter does nothing');
    assert.equal(W.fidsFeedDownText('YVR', 'en'), 'Live data unavailable', host);
  }
  // Nothing else reads the parameter, and nothing stores it.
  assert.equal((ROUTER.match(/feednotice/g) || []).length, 2, 'named once in the comment, read once');
  for (const f of [CORE, APP]) assert.doesNotMatch(f, /feednotice/);
  const st = fnSrc(ROUTER, 'fidsFeedNoticeState');
  assert.doesNotMatch(st, /localStorage|sessionStorage|cookie/);
});

// The board's own drawer of feed words, run with the helper behind it.
function drawer(W, langsOnBoard) {
  const esc = fnSrc(CORE, 'fidsEscHtml');
  const src = esc + '\n' + fnSrc(CORE, '_fidsFeedNoticeHalfHtml') + '\n' + fnSrc(CORE, '_fidsFeedPairHtml') + '\nreturn _fidsFeedPairHtml;';
  return new Function('document', 'AP', 'frFirstAirport', '_fidsClockForLang', '_gateLbl', 'fidsFeedDownKey', 'fidsFeedDownText', 'fidsFeedNoticeName', src)(
    { getElementById: () => ({ value: W.__ap }) }, AP, () => false, (d, tz, lg) => 'T@' + lg,
    (key, fr, wrap, sep) => langsOnBoard.map((lg, i) => wrap(BS.bs(key, lg), i, lg)).join(sep),
    W.fidsFeedDownKey, W.fidsFeedDownText, W.fidsFeedNoticeName);
}

test('on the boards every feed-down pair is drawn in one place, and it asks the helper', () => {
  const pair = fnSrc(CORE, '_fidsFeedPairHtml');
  assert.match(pair, /\(key === 'feedUnavailable' \|\| key === 'feedStale'\) && typeof fidsFeedDownKey === 'function' \? fidsFeedDownKey\(ap\) : 'feedUnavailable'/);
  assert.match(fnSrc(CORE, '_fidsFeedNoticeHalfHtml'), /fidsFeedDownText\(ap, lg\)/);
  assert.match(fnSrc(CORE, '_fidsFeedNoticeHalfHtml'), /fidsFeedNoticeName\(ap, lg\)/);
  // the list's empty panel, the phone layout's line, the gate's and the belt's own empty line, the strip
  assert.match(fnSrc(CORE, '_fidsFeedDownPanel'), /_fidsFeedPairHtml\('feedUnavailable'\)/);
  assert.match(fnSrc(CORE, '_fidsFeedDownLine'), /_fidsFeedPairHtml\(fd\.asOf \? 'feedStale' : 'feedUnavailable', fd\.asOf\)/);
  assert.match(fnSrc(CORE, '_fidsFeedDownInView'), /_fidsFeedPairHtml\('feedUnavailable'\)/);
  assert.match(fnSrc(CORE, '_fidsFeedNoticeUpdate'), /_fidsFeedPairHtml\('feedStale', stDir\.asOf\) : _fidsFeedPairHtml\('feedUnavailable'\)/);
  assert.match(CORE, /ffn-inview ffn-inview--gate" role="status">\$\{_gateFeedDown\}/, 'the gate');
  assert.match(CORE, /const _gateFeedDown = _fidsFeedDownInView\(iata, 'dep'\);/);
  assert.match(CORE, /ffn-inview ffn-inview--belt" role="status">' \+ down \+ '<\/div>'/, 'the belt');
  assert.match(CORE, /var down = \(typeof _fidsFeedDownInView === 'function'\) \? _fidsFeedDownInView\(c\.iata, 'arr'\) : '';/);
  // and the general words are written nowhere else for a passenger: the
  // five drawers above, and the operator toolbar's stamp
  const uses = CORE.split('\n').filter((ln) => /'feedUnavailable'/.test(ln) && !/^\s*\/\//.test(ln));
  assert.equal(uses.length, 7, uses.join('\n'));
  assert.equal(uses.filter((ln) => /_fidsFeedPairHtml\(/.test(ln)).length, 4, 'four through the drawer');
  assert.equal(uses.filter((ln) => /key === 'feedUnavailable'|notice !== 'feedUnavailable'/.test(ln)).length, 2, 'two inside it');
  assert.equal(uses.filter((ln) => /lu\.textContent = /.test(ln)).length, 1, 'one on the operator toolbar');

  // Drawn: with no state, exactly the markup it always made.
  const W = router();
  W.__ap = 'YVR';
  const plain = drawer(W, ['en', 'fr']);
  assert.equal(plain('feedUnavailable'), '<span class="ffn-half">Live data unavailable</span><span class="bs-sep" aria-hidden="true">|</span><span class="ffn-half">Données en direct indisponibles</span>');
  assert.equal(plain('feedStale', 1000), '<span class="ffn-half">Live data unavailable · last update T@en</span><span class="bs-sep" aria-hidden="true">|</span><span class="ffn-half">Données en direct indisponibles · dernière mise à jour T@fr</span>');
  // With a state: the sentence, each language whole, the name held together.
  for (const [state, key] of Object.entries(STATES)) {
    W.AIRPORT_FEED_NOTICE.YVR = state;
    const draw = drawer(W, ['en', 'ar']);
    const html = draw('feedUnavailable');
    const text = html.replace(/<[^>]+>/g, '');
    assert.equal(text, BS.fmt(key, 'en', { AIRPORT: 'Vancouver International Airport' }, true) + '|' + BS.fmt(key, 'ar', { AIRPORT: BS.bs('apHdrYVR', 'ar') }, true), state);
    assert.equal((html.match(/<span class="ffn-half ffn-notice">/g) || []).length, 2, state + ': two halves');
    assert.match(html, /<bdi class="ffn-ap">Vancouver International Airport<\/bdi>/, state + ': the name in one piece');
    assert.match(html, /<bdi class="ffn-ap">مطار Vancouver الدولي<\/bdi>/, state + ': and in the Arabic half, in its own direction');
    // The last update keeps its own words, on a line of its own.
    const stale = draw('feedStale', 1000);
    assert.match(stale, /^<span class="ffn-line"><span class="ffn-half ffn-notice">/);
    assert.match(stale, /<span class="ffn-line ffn-line-sub"><span class="ffn-half">Last update T@en<\/span>/);
    assert.doesNotMatch(stale, /Live data unavailable/);
    // The last update alone is never touched.
    assert.equal(draw('feedLastUpdate', 1000), '<span class="ffn-half">Last update T@en</span><span class="bs-sep" aria-hidden="true">|</span><span class="ffn-half">آخر تحديث T@ar</span>');
  }
  // The airport code comes off the address bar: whatever it is, it is text.
  const L = router({ host: 'localhost', search: '?feednotice=refused' });
  L.__ap = '<IMG SRC=X ONERROR=ALERT(1)>';
  const hostile = drawer(L, ['en'])('feedUnavailable');
  assert.doesNotMatch(hostile, /<img/i);
  assert.match(hostile, /&lt;IMG SRC=X ONERROR=ALERT\(1\)&gt;/);
});

test('a named airport speaks on its screens even off the list of live airports, and only while its feed is down', () => {
  const run = (hasFeed, state, status) => new Function('LIVE_MODE', '_fidsAirportHasFeed', 'fidsFeedNoticeState', '_fidsFeedStatusFor',
    fnSrc(CORE, '_fidsFeedDownFor') + '\nreturn _fidsFeedDownFor("yvr", "dep");')(true, () => hasFeed, () => state, () => ({ state: status, asOf: null }));
  assert.equal(run(false, null, 'unavailable'), null, 'no feed and no state: the no-feed words, as before');
  assert.deepEqual(run(false, 'refused', 'unavailable'), { state: 'unavailable', asOf: null }, 'no feed, but a state: the notice');
  assert.deepEqual(run(false, 'blocked', 'stale'), { state: 'stale', asOf: null });
  assert.equal(run(false, 'refused', 'live'), null, 'a feed that answers is shown as it always was');
  assert.equal(run(true, 'refused', 'live'), null);
  assert.deepEqual(run(true, null, 'unavailable'), { state: 'unavailable', asOf: null }, 'an airport with a feed: unchanged');
  // The operator badge does not credit an airport that will not share its list.
  assert.match(fnSrc(CORE, '_paintFeedSource'), /var name = \(typeof fidsFeedNoticeState === 'function' && fidsFeedNoticeState\(code\)\) \? '' : _feedSourceName\(code\);/);
});

test('a board that names its airport stays on it: the rescue that sends a feedless board to the tour leaves it alone', () => {
  // Vancouver and Manchester are off the list of live airports. The rescue
  // took their boards to the tour 45 seconds after the empty panel came up,
  // so the sentence never stood.
  const at = CORE.indexOf('A DEAD BOARD SENDS ITSELF TO THE TOUR');
  const rescue = CORE.slice(at, CORE.indexOf('// ── DEMO DATA BUILDER', at));
  assert.ok(at > 0 && rescue.length > 500 && rescue.length < 6000, 'the rescue block');
  assert.match(rescue, /var _named = function \(code\) \{\n\s*try \{ return \(typeof fidsFeedNoticeState === 'function'\) && !!fidsFeedNoticeState\(code\); \} catch \(eN\) \{ return false; \}/);
  assert.match(rescue, /&& ap && !_fidsAirportHasFeed\(ap\)\n\s*&& !_named\(ap\)\n\s*&& !window\.__ocFromHost/, 'not scheduled for a named airport');
  assert.match(rescue, /if \(_still && !_fidsAirportHasFeed\(_still\) && !_named\(_still\)\) \{/, 'and asked again when the timer fires');
  assert.equal((rescue.match(/rotate\?tour=1/g) || []).length, 2, 'the one way out of the board is behind both checks');
  assert.ok(rescue.indexOf('!_named(_still)') < rescue.indexOf("location.href = '/rotate?tour=1'"));
  // Run: the condition as the board evaluates it.
  const run = (hasFeed, state, fromHost, search) => {
    let scheduled = 0, went = null;
    const win = { __ocDeadTour: 0, __ocFromHost: fromHost, top: { location: {} } };
    const start = rescue.indexOf('var _named = function');
    const body = rescue.slice(start, rescue.indexOf('} catch (e) {}', rescue.indexOf('}, 45000);')));
    new Function('window', 'ap', '_fidsAirportHasFeed', 'fidsFeedNoticeState', 'location', 'setTimeout', 'document', 'console', body)(
      win, 'YVR', () => hasFeed, () => state, { search, href: '' },
      (fn) => { scheduled++; fn(); went = win.top.location.href || null; return 1; },
      { getElementById: () => ({ value: 'YVR' }) }, { log() {} });
    return { scheduled, went };
  };
  assert.deepEqual(run(false, null, false, '?ap=YVR'), { scheduled: 1, went: '/rotate?tour=1' }, 'no feed and no state: to the tour, as before');
  assert.deepEqual(run(false, 'refused', false, '?ap=YVR'), { scheduled: 0, went: null }, 'refused: the board stays and says so');
  assert.deepEqual(run(false, 'blocked', false, '?ap=YVR'), { scheduled: 0, went: null }, 'blocked: the same');
  assert.deepEqual(run(true, null, false, '?ap=YVR'), { scheduled: 0, went: null }, 'an airport with a feed was never sent');
  assert.deepEqual(run(false, null, false, '?ap=YVR&norotate=1'), { scheduled: 0, went: null });
  // The decision record says where such a board is reached from.
  assert.match(read('docs/AIRPORT-FEED-NOTICE.md'), /direct address/i);
});

test('the phone app reads the same helper for all three of its lines', () => {
  assert.match(APP, /function feedDownText\(L,time\)\{return fidsFeedDownText\(CURAP,L,\{time:time\|\|'',name:pickerName\(CURAP\)\}\);\}/);
  assert.match(APP, /cards\.innerHTML=emptyHtml\(IC_OFF,feedDownText\(langRes\(\)\),'',feedDownName\(langRes\(\)\)\);/, 'the empty list');
  // The name in that heading is held together, and comes from the same lookup.
  assert.match(APP, /function feedDownName\(L\)\{return fidsFeedNoticeState\(CURAP\)\?fidsFeedNoticeName\(CURAP,L,pickerName\(CURAP\)\):'';\}/);
  assert.match(APP, /\.empty \.h \.keep\{display:inline-block;max-width:100%;\}/);
  const emptyHtml = new Function('svg', 'esc', fnSrc(APP, 'emptyHtml') + '\nreturn emptyHtml;')(() => '<i></i>', (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  assert.equal(emptyHtml('ic', 'Live data unavailable'), '<div class="empty"><i></i><div class="h">Live data unavailable</div></div>', 'with no name to keep, the markup it always made');
  assert.equal(emptyHtml('ic', 'Vancouver International Airport has refused.', '', 'Vancouver International Airport'),
    '<div class="empty"><i></i><div class="h"><bdi class="keep">Vancouver International Airport</bdi> has refused.</div></div>');
  assert.equal(emptyHtml('ic', 'A <b> & c', '', '<b>'), '<div class="empty"><i></i><div class="h">A <bdi class="keep">&lt;b></bdi> &amp; c</div></div>', 'text either way');
  assert.match(APP, /\{cls='down';txt=FLIGHTS\.length\?feedDownText\(L\):'';\}/, 'the line over an old list with nothing new');
  assert.match(APP, /\{cls='stale';txt=feedDownText\(L,FEED\.asOf\?timeAt\(FEED\.asOf\):''\);\}/, 'the line over a last good list');
  assert.doesNotMatch(APP, /bs\('feedUnavailable'|fmt\('feedStale'/, 'the app writes the general words nowhere itself');
  // Every page that can show the notice loads the helper, before what uses it.
  for (const page of ['fids.html', 'gids.html', 'bids.html']) {
    const html = read('fids-current/' + page);
    const r = html.indexOf('js/feed-router.js'), c = html.indexOf('js/fids-core.js');
    assert.ok(r > 0 && c > r, page + ': feed-router.js, then fids-core.js');
  }
  assert.ok(APP.indexOf('js/board-strings.js') < APP.indexOf('js/feed-router.js') && APP.indexOf('js/feed-router.js') > 0, 'app.html');
});

test('the notice wears the styles the feed notice already had: no new colour, each language whole, and the rules sit with their own', () => {
  const at = CSS.indexOf('/* 2026-11-18 — an airport that will not share its flight list is named');
  const end = CSS.indexOf('v23773 — THE SIGN, TO THE PICTURE.');
  assert.ok(at > 0 && end > at, 'inside the feed notice block, ahead of the gate blocks');
  assert.ok(at > CSS.indexOf("v23996 — WHEN THE AIRPORT'S FEED IS DOWN, THE BOARD SAYS SO"));
  const block = CSS.slice(at, CSS.lastIndexOf('/*', end));
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\bcolor\s*:|background/i, 'no colour of its own');
  assert.doesNotMatch(block, /animation|transition|@keyframes/, 'calm, like the rest');
  // Two sentences are stacked on purpose, each language a block, and the bar
  // that would be left hanging after the first is not drawn.
  assert.match(block, /html body #fidsFeedNotice \.ffn-half\.ffn-notice,\nhtml body #panelEmpty\.fids-feed-down \.ffn-half\.ffn-notice,\nhtml body \.mobile-empty \.ffn-half\.ffn-notice,\nhtml body \.ffn-inview \.ffn-half\.ffn-notice \{\n  display: block;\n  flex: 0 0 100%;\n  max-width: 100%;/);
  assert.match(block, /html body \.ffn-half\.ffn-notice \+ \.bs-sep \{\n  display: none;\n\}/);
  assert.match(block, /html body \.ffn-notice \.ffn-ap \{\n  white-space: nowrap;\n\}/);
  // On the empty gate the small airport name gives way to the sentence that opens with it.
  assert.match(block, /html body div:has\(> div > #dedicatedEmptyTime\):has\(> div > \.ffn-inview \.ffn-notice\) > div:first-child:not\(:has\(#dedicatedEmptyTime\)\) \{\n  display: none;\n\}/);
  assert.ok(CSS.length - end > 1000, 'nothing was appended at the end of the file');
});

test('the decision is written down, and names no one', () => {
  const doc = read('docs/AIRPORT-FEED-NOTICE.md');
  assert.match(doc, /refused/); assert.match(doc, /blocked/);
  assert.match(doc, /in writing/i);
  assert.match(doc, /empty/i);
  assert.match(doc, /AIRPORT_FEED_NOTICE/);
});
