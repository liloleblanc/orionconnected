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
// A sentence as it reads: the no-break space is a space to the eye.
const plain = (t) => String(t).replace(/\u00A0/g, ' ');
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
  // The words of the written refusal, as decided: neutral, and to the letter.
  // In the store the words that belong together are joined by no-break spaces
  // (they read as spaces), so a line never ends inside "this page".
  assert.equal(plain(BS.STR.feedRefused.en), '{AIRPORT} has decided not to participate and has declined the use of its flight information on this page.');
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

test('the sentence for a written refusal is neutral: a decision is reported, nobody is accused and the reader is not addressed', () => {
  // Each airport is told that, if it answers no, its board will say that it
  // has decided not to take part. So that is what the board says, in every
  // language: no word of refusing, nothing said "to you", and the page it
  // speaks of is this one (a wall board and the phone app alike).
  const e = BS.STR.feedRefused;
  const accusing = {
    en: /refus|won.t|will not|unwilling|block|with you\b/i,
    fr: /refus|\bvous\b|bloqu/i,
    es: /neg(ado|ó|arse)|rechaz|rehus|\busted\b|bloque/i,
    de: /abgelehnt|verweiger|weiger|\bIhnen\b|\bSie\b|blockier|sperr/,
    it: /rifiut|negat|\bvoi\b|blocc/i,
    pt: /recus|negou|\bvocê\b|bloque/i,
    ja: /拒否|拒絶|拒み/,
    zh: /拒绝|拒不|向您/,
    ar: /رفض|يرفض|معكم|لكم|حظر/
  };
  for (const l of LANGS) {
    assert.doesNotMatch(plain(e[l]), accusing[l], `feedRefused.${l} accuses nobody`);
    assert.doesNotMatch(plain(e[l]), /\b(board|tableau|panel|Anzeige|tabellone|painel)\b|案内表示|航班屏|اللوحة/, `feedRefused.${l} speaks of the page, which a phone is too`);
  }
  assert.match(plain(e.en), /has decided not to participate and has declined the use of its flight information on this page\.$/);
  assert.match(plain(e.fr), /a décidé de ne pas participer et n’a pas autorisé l’utilisation de ses informations de vol sur cette page\.$/);
  assert.match(plain(e.es), /ha decidido no participar y no ha autorizado el uso de su información de vuelos en esta página\.$/);
  assert.match(plain(e.de), /hat sich entschieden, nicht teilzunehmen, und der Verwendung seiner Fluginformationen auf dieser Seite nicht zugestimmt\.$/);
  assert.match(plain(e.it), /ha deciso di non partecipare e non ha autorizzato l’uso dei suoi dati sui voli in questa pagina\.$/);
  assert.match(plain(e.pt), /decidiu não participar e não autorizou o uso de suas informações de voo nesta página\.$/);
  assert.equal(plain(e.ja), '{AIRPORT}は参加しないことを決定し、このページでのフライト情報の利用を承諾していません。');
  assert.equal(plain(e.zh), '{AIRPORT}已决定不参与，并谢绝本页面使用其航班信息。');
  assert.equal(plain(e.ar), 'قرر {AIRPORT} عدم المشاركة ولم يوافق على استخدام معلومات رحلاته في هذه الصفحة.');
  // The pattern of the store is kept: in the five languages whose airport
  // names are written as titles the name stands first, set off by a colon,
  // and the sentence says "this airport"; French sets its colon after a
  // no-break space.
  assert.match(e.fr, /^\{AIRPORT\}\u00A0: cet\u00A0aéroport /);
  for (const l of ['es', 'de', 'it', 'pt']) assert.match(e[l], /^\{AIRPORT\}: \S/, l);
  // WORDS THAT BELONG TOGETHER STAY ON ONE LINE. The sentence wraps on most
  // screens, so the pieces a line must not end inside are joined in the
  // string: "this page", the flight information, the not-taking-part.
  const whole = {
    en: ['not\u00A0to\u00A0participate', 'its\u00A0flight\u00A0information', 'on\u00A0this\u00A0page.'],
    fr: ['cet\u00A0aéroport', 'de\u00A0ne\u00A0pas\u00A0participer', 'de\u00A0ses\u00A0informations de\u00A0vol', 'sur\u00A0cette\u00A0page.'],
    es: ['este\u00A0aeropuerto', 'no\u00A0participar', 'de\u00A0su\u00A0información de\u00A0vuelos', 'en\u00A0esta\u00A0página.'],
    de: ['Dieser\u00A0Flughafen', 'nicht\u00A0teilzunehmen,', 'seiner\u00A0Fluginformationen', 'auf\u00A0dieser\u00A0Seite', 'nicht\u00A0zugestimmt.'],
    it: ['questo\u00A0aeroporto', 'di\u00A0non\u00A0partecipare', 'dei\u00A0suoi\u00A0dati sui\u00A0voli', 'in\u00A0questa\u00A0pagina.'],
    pt: ['este\u00A0aeroporto', 'não\u00A0participar', 'de\u00A0suas\u00A0informações de\u00A0voo', 'nesta\u00A0página.'],
    ar: ['عدم\u00A0المشاركة', 'معلومات\u00A0رحلاته', 'في\u00A0هذه\u00A0الصفحة.']
  };
  for (const l of Object.keys(whole)) for (const piece of whole[l]) assert.ok(e[l].includes(piece), `feedRefused.${l} keeps "${plain(piece)}" on one line`);
  // Each joined piece is short: a phone always has room for one on a line.
  for (const l of LANGS) for (const unit of e[l].split(' ')) {
    if (unit.includes('\u00A0')) assert.ok(plain(unit).replace('{AIRPORT}', '').length <= 24, `feedRefused.${l}: "${plain(unit)}" is short enough to stay whole`);
  }
  // Japanese and Chinese have no spaces to join, and the store carries no
  // invisible character. Japanese breaks between phrases by rule, on the
  // boards and in the app; Chinese breaks at its punctuation, never inside
  // a word (a run too long for the line still wraps).
  for (const l of ['ja', 'zh']) assert.doesNotMatch(e[l], /[\u00A0\u2060\u200B\u200C\u200D\uFEFF]/, l);
  assert.match(read('fids-current/css/shared.css'), /\[lang="ja"\]:not\(html\) \{\n  word-break: auto-phrase;/);
  assert.match(APP, /:lang\(ja\) \.empty \.h,:lang\(ja\) \.hint\{word-break:auto-phrase;line-break:strict;\}/);
  assert.match(APP, /:lang\(zh\) \.empty \.h,:lang\(zh\) \.hint\{word-break:keep-all;overflow-wrap:anywhere;\}/);
  assert.match(CSS, /html body \.ffn-half\.ffn-notice:lang\(zh\) \{\n  word-break: keep-all;\n\}/);
  assert.match(plain(e.zh), /^\{AIRPORT\}[^，]+，[^，]+。$/, 'the Chinese sentence has its comma to break at');
  // The other sentence is not this one, and was not touched.
  assert.equal(BS.STR.feedBlocked.en, '{AIRPORT} is not letting this board read its flight information.');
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
        assert.equal(plain(timed), plain(txt) + ' ' + BS.fmt('feedLastUpdate', l, { TIME: '14:05' }, true), `${state} ${code} ${l}: with a time`);
        // The last update is one piece, so the time is never left alone on a line.
        assert.ok(timed.endsWith(' ' + BS.fmt('feedLastUpdate', l, { TIME: '14:05' }, true).replace(/ /g, '\u00A0')), `${state} ${code} ${l}: the last update stays whole`);
      }
      // Every other airport is untouched by one airport's state.
      assert.equal(W.fidsFeedDownText(code === 'YVR' ? 'YYZ' : 'YVR', 'en'), 'Live data unavailable');
    }
  }
  // English, to the letter.
  const W = router();
  W.AIRPORT_FEED_NOTICE.YVR = 'refused';
  assert.equal(plain(W.fidsFeedDownText('YVR', 'en')), 'Vancouver International Airport has decided not to participate and has declined the use of its flight information on this page.');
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
  // Tags are stripped until nothing changes, as the other tests do: one pass
  // of a tag pattern is flagged by CodeQL as incomplete sanitization.
  const untag = (h) => { let was; do { was = h; h = h.replace(/<[^>]+>/g, ''); } while (h !== was); return h; };
  // With a state: the sentence, each language whole, the name held together.
  for (const [state, key] of Object.entries(STATES)) {
    W.AIRPORT_FEED_NOTICE.YVR = state;
    const draw = drawer(W, ['en', 'ar']);
    const html = draw('feedUnavailable');
    const text = untag(html);
    assert.equal(text, BS.fmt(key, 'en', { AIRPORT: 'Vancouver International Airport' }, true) + '|' + BS.fmt(key, 'ar', { AIRPORT: BS.bs('apHdrYVR', 'ar') }, true), state);
    assert.equal((html.match(/<span class="ffn-half ffn-notice">/g) || []).length, 2, state + ': two halves');
    assert.match(html, /<bdi class="ffn-ap">Vancouver International Airport<\/bdi>/, state + ': the name in one piece');
    assert.match(html, /<bdi class="ffn-ap">مطار Vancouver الدولي<\/bdi>/, state + ': and in the Arabic half, in its own direction');
    // The mark that belongs to the name is inside it: on a phone the name is
    // one block, and a colon left outside opened the next line by itself.
    const marks = drawer(W, ['fr', 'es', 'ja'])('feedUnavailable');
    assert.ok(marks.includes('<bdi class="ffn-ap">' + BS.bs('apHdrYVR', 'fr') + '\u00A0:</bdi> '), state + ': the French colon with the name');
    assert.ok(marks.includes('<bdi class="ffn-ap">' + BS.bs('apHdrYVR', 'es') + ':</bdi> '), state + ': the colon with the name');
    assert.ok(marks.includes('<bdi class="ffn-ap">' + BS.bs('apHdrYVR', 'ja') + 'は</bdi>'), state + ': the Japanese particle with the name');
    assert.equal(untag(marks), ['fr', 'es', 'ja'].map((l) => BS.fmt(key, l, { AIRPORT: BS.bs('apHdrYVR', l) }, true)).join('|'), state + ': the words unchanged');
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
  assert.match(APP, /\.empty:has\(\.h \.keep\)\{padding-left:20px;padding-right:20px;\}/, 'a long name and its colon fit a 390 px phone');
  const emptyHtml = new Function('svg', 'esc', fnSrc(APP, 'emptyHtml') + '\nreturn emptyHtml;')(() => '<i></i>', (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  assert.equal(emptyHtml('ic', 'Live data unavailable'), '<div class="empty"><i></i><div class="h">Live data unavailable</div></div>', 'with no name to keep, the markup it always made');
  assert.equal(emptyHtml('ic', 'Vancouver International Airport has decided.', '', 'Vancouver International Airport'),
    '<div class="empty"><i></i><div class="h"><bdi class="keep">Vancouver International Airport</bdi> has decided.</div></div>');
  // The mark that belongs to the name stays with it: the colon that sets the
  // name off (after a no-break space in French), the Japanese particle.
  assert.equal(emptyHtml('ic', 'Aeropuerto de X: este aeropuerto.', '', 'Aeropuerto de X'), '<div class="empty"><i></i><div class="h"><bdi class="keep">Aeropuerto de X:</bdi> este aeropuerto.</div></div>');
  assert.equal(emptyHtml('ic', 'Aéroport de X\u00A0: cet aéroport.', '', 'Aéroport de X'), '<div class="empty"><i></i><div class="h"><bdi class="keep">Aéroport de X\u00A0:</bdi> cet aéroport.</div></div>');
  assert.equal(emptyHtml('ic', 'X空港は参加しません。', '', 'X空港'), '<div class="empty"><i></i><div class="h"><bdi class="keep">X空港は</bdi>参加しません。</div></div>');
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
  // On a phone the name is one block: whole wherever it fits a line.
  assert.match(block, /@media \(max-width: 700px\) \{\n  html body \.ffn-notice \.ffn-ap \{\n    white-space: normal;\n    display: inline-block;\n    max-width: 100%;\n  \}\n\}/);
  // On the empty gate the small airport name gives way to the sentence that opens with it.
  assert.match(block, /html body \.ffn-foot-clock:has\(\.ffn-notice\) \{\n  margin-left: auto;\n\}/);
  assert.match(block, /html body \.ffn-foot:has\(\.ffn-notice\) > \.ffn-foot-name \{\n  display: none;\n\}/);
  // And the empty gate marks the row, the name and the clock column with those classes.
  assert.match(CORE, /<div class="ffn-foot" style="display:flex;[^"]*">\s*<div class="ffn-foot-name">\s*<div class="gate-ap-name" [^>]*>\$\{apNameHtml\}<\/div>\s*<\/div>\s*<div class="ffn-foot-clock" style="text-align:right;">\s*<div id="dedicatedEmptyTime"/);
  assert.ok(CSS.length - end > 1000, 'nothing was appended at the end of the file');
});

// 2026-11-30 — a :has() on a bare div made Chrome test every div of the page
// on every style pass, and every div added anywhere made it test them all
// again: the gate screens drew two to four times slower and five rendered
// checks ran out of time. A :has() names a class or an id, never a bare div
// or span, and never steps through one.
test('no stylesheet rule puts a :has() on a bare div or span, or steps through one inside it', () => {
  const bare = /(?:^|[\s>+~,(])(?:div|span)(?::(?!has\()[a-z-]+(?:\([^()]*\))?)*:has\(/;
  const through = /:has\(\s*[>+~]?\s*(?:div|span)\b/;
  for (const name of ['display-overrides.css']) {
    const css = read('fids-current/css/' + name).replace(/\/\*[\s\S]*?\*\//g, '');
    const bad = css.split('\n').filter((l) => bare.test(l) || through.test(l));
    assert.deepEqual(bad, [], name + ': ' + bad.slice(0, 3).join(' | '));
  }
  // The guard sees what it is there to catch.
  assert.ok(bare.test('html body div:has(> #x) {'), 'a bare div');
  assert.ok(bare.test('html body div:first-child:not(.a):has(.b) {'), 'a bare div with pseudo-classes');
  assert.ok(through.test('html body .a:has(> div > #x) {'), 'a step through a div');
  assert.ok(!bare.test('html body .ffn-foot-clock:has(.ffn-notice) {') && !through.test('html body .ffn-foot-clock:has(.ffn-notice) {'), 'a class is fine');
});

test('the decision is written down, and names no one', () => {
  const doc = read('docs/AIRPORT-FEED-NOTICE.md');
  assert.match(doc, /refused/); assert.match(doc, /blocked/);
  assert.match(doc, /in writing/i);
  assert.match(doc, /empty/i);
  assert.match(doc, /AIRPORT_FEED_NOTICE/);
});
