// ═══════════════════════════════════════════════════════════════════════════
// A DESIGN MADE IN THE STUDIO, ON THE REAL BOARD
//
// A design for a flight list, a gate or a baggage belt is the real board plus
// a short list of changes (base: 'board', changes: {...}) and the things laid
// on it (modules). Nothing chosen is the board of every day, pixel for pixel.
//
// This file does all of it. The boards only hold small hooks, each marked
// BOARD DESIGN HOOK, that ask this file a question and go on as before when
// it has no answer:
//   cfg(norm, record)   the airport record with the changes laid over a COPY
//                       (getAirportConfig and the few direct readers). The
//                       record is never written, so a change that is taken off
//                       leaves exactly the board there was.
//   langs(), blocks(), bg(), band()   the languages, the gate boxes and their
//                       order, the background of an empty gate, the band
//   inks(), rowArt(n)   the words of own colours, and the airline lettering of
//                       a row of them: each by the ground it stands on
//   footEl()            the strip the design adds at the foot of the list
//   applied(iata)       called when the board has applied its airport: the
//                       parts the record has no field for are drawn here
//
// WHO WINS, first to last:
//   1. the own choice of the TV on its line in the Screens list (its
//      languages, its gate boxes, the background of its empty gate)
//   2. the own design of the TV (?design=<id>, from its line)
//   3. the design of the board of the airport (boardDesigns in its record,
//      v24283): every board of the airport on the website, and every TV with
//      no design of its own
//   4. the settings of the airport
//   5. the usual board
// Only one design is on a board: 2 when there is one, else 3. The hooks below
// answer for it, and the boards ask the choices of the TV (1) before them.
//
// THE ADDRESS
//   ?design=<id>  the published design of this airport (screen.html, the tour
//                 and the board itself put it there from the line of the TV).
//                 Read from the public /api/studio/live, kept in this browser
//                 for the next start, asked again every minute. Gone or
//                 unreadable: the normal board. No answer: what is on screen
//                 stays.
//   neither       the design the airport chose for this kind of board, if it
//                 chose one: THE BOARD OF THE AIRPORT below.
//   ?studio=1     the preview inside the Studio: the design comes from the
//                 page around it (postMessage, same origin), the flights are
//                 the examples, nothing is followed, reloaded, stored, played
//                 or clicked. See THE STUDIO below.
//
// The checks of a design are the server's (workers/fids-proxy.js). What is
// checked again here is what would be written into the page: colours, sizes,
// addresses and words.
// ═══════════════════════════════════════════════════════════════════════════
(function (root) {
  'use strict';

  var doc = root.document, HTML = doc && doc.documentElement;
  var q;
  try { q = new URLSearchParams(root.location.search); } catch (e) { q = { get: function () { return null; } }; }
  var STUDIO = q.get('studio') === '1';
  var ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
  var ID = ID_RE.test(q.get('design') || '') ? q.get('design') : '';
  var APT = String(q.get('ap') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  // the own design of a TV, in its address; else, on a board, the one its
  // airport chose (MAIN: ID and APT then follow the airport on screen)
  var TV = !!ID && !!APT;
  var MAIN = !!doc && !STUDIO && !TV;
  var CARD = 'ocdesign';                  // the type of our turn in the advert deck of a gate
  // the deck of a gate holds every slide 22 s at least (fids-core.js), ours too
  var ASK_MS = 60000, GIVE_UP_MS = 20000, TURN_MS = 20000, CARD_MS = 22000;

  var D = null;                           // the design on this board: { changes, modules }
  var sig = '';                           // and what it was read from, to see a change
  var version = 0;
  var notes = [];                         // what was corrected or left out, for the Studio
  var booted = false;
  var drawnSmall = false;                 // the board was last drawn at the width of a phone (applied)

  function familyOf() {
    var p = '';
    try { p = String(root.location.pathname || ''); } catch (e) {}
    return /gids(\.html)?$/.test(p) ? 'gids' : /bids(\.html)?$/.test(p) ? 'bids' : 'fids';
  }
  var FAMILY = familyOf();

  function shownAirport() {
    try { var s = doc.getElementById('apSel'); return String((s && s.value) || '').toUpperCase(); } catch (e) { return ''; }
  }
  // Phones have their own cards: a design is for TVs.
  function small() {
    var w = root.innerWidth || (HTML && HTML.clientWidth) || 0;
    // v24286 — nor up to the phone width of the page (fids.html: 800px, its phone list)
    return !!w && (w < (FAMILY === 'fids' ? 800 : 700) || w <= (+root.ocPhoneMaxW || 0));
  }
  function live(norm) {
    if (!D || small()) return false;
    return !norm || !APT || norm === APT;
  }
  // the hooks that are not told the airport: the one on screen, once it is up
  function here() { return live(booted ? shownAirport() || APT : APT); }

  // ── READING A DESIGN ─────────────────────────────────────────────────────
  var HEX = /^#[0-9a-f]{6}$/i, SIZES = ['small', 'medium', 'large'], CORNERS = ['round', 'square'], PLACES = ['left', 'middle', 'right'];
  var THEMES = ['tus-teal', 'tus-teal-deep', 'mist', 'custom'], FLOORS = ['earth', 'classic', 'pictures', 'video'];
  var COLOURS = { fids: ['bg', 'rowOdd', 'rowEven', 'text', 'hdrText'], bids: ['bg', 'rowOdd', 'rowEven', 'text', 'hdr', 'hdrText'] };
  var KEYS = {
    fids: ['v', 'langs', 'font', 'theme', 'customColors', 'rowSize', 'band', 'logo', 'floor', 'floorPics', 'floorVideo', 'floorWhen', 'hideWeather', 'hideGate', 'hideDate', 'hideTicker', 'tickerMessages', 'dayNight', 'foot', 'corners'],
    gids: ['v', 'langs', 'font', 'blocks', 'hideClock', 'bg'],
    bids: ['v', 'langs', 'font', 'customColors', 'foot', 'corners']
  };
  // v24289 — the pieces a design may leave out (true), each the word css()
  // reads on the page; absent, or false, is the board as it is
  var HIDES = { hideGate: 'gate', hideDate: 'date', hideTicker: 'ticker', hideClock: 'clock' };
  var TYPES = ['text', 'image', 'clock', 'box'], BOXES = ['aircraft', 'media', 'map'], TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  var PIC_ID = /^[A-Za-z0-9-]{1,64}$/;
  var SITE_PIC = /^\/(logos|assets|images)\/[A-Za-z0-9._~%@&+\/-]+\.(svg|png|jpe?g|webp|gif)(\?v=\d{1,12})?$/i;
  var BUCKET_PIC = /^https:\/\/pub-[a-f0-9]{32}\.r2\.dev\/(media-library|airports\/[A-Z0-9]{3,4})\/[A-Za-z0-9._-]+\.(svg|png|jpe?g|webp|gif)(\?v=\d{1,15})?$/i;

  function plain(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function only(o, keys) { return Object.keys(o).every(function (k) { return keys.indexOf(k) !== -1; }); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function picture(v) { return typeof v === 'string' && v.indexOf('..') === -1 && (SITE_PIC.test(v) || BUCKET_PIC.test(v)); }
  function strings(v, test, max) {
    return Array.isArray(v) && v.length > 0 && v.length <= max && v.every(function (x, i) { return typeof x === 'string' && test(x) && v.indexOf(x) === i; });
  }

  // ── THE DAYS OF A VIDEO AT THE BOTTOM ────────────────────────────────────
  // A day of the year as MM-DD (12-25), the 29th of February too. The server
  // has the same rule (studioMonthDay in workers/fids-proxy.js).
  var MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function monthDay(v) {
    var m = /^(\d\d)-(\d\d)$/.exec(typeof v === 'string' ? v : '');
    return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= MONTH_DAYS[+m[1] - 1];
  }
  // Is a day (MM-DD) one of the days? The first and the last are in, and days
  // that end before they begin run over the new year (12-20 to 01-02). No
  // days given: every day.
  function within(when, day) {
    if (!when) return true;
    return when.from <= when.to ? day >= when.from && day <= when.to : day >= when.from || day <= when.to;
  }
  // the day it is (MM-DD) in a time zone, at a moment; in this browser when the zone is not known
  function dayIn(zone, at) {
    var t = new Date(at === undefined ? Date.now() : at), o = {}, two = function (n) { return ('0' + n).slice(-2); };
    // (the parts are numbers, read by their kind: the words of no language are shown)
    try {
      if (zone) new Intl.DateTimeFormat(BoardStrings.intl() + '-u-ca-gregory-nu-latn', { timeZone: zone, month: 'numeric', day: 'numeric' }).formatToParts(t).forEach(function (p) { o[p.type] = parseInt(p.value, 10); });
    } catch (e) {}
    return o.month >= 1 && o.month <= 12 && o.day >= 1 && o.day <= 31 ? two(o.month) + '-' + two(o.day) : two(t.getMonth() + 1) + '-' + two(t.getDate());
  }
  // the zone of an airport, from the airports of fids-core.js
  function zoneOf(ap) { try { return (root.AP[ap] || {}).tz || ''; } catch (e) { return ''; } }

  // { design } or { error }, the error being the name of what is wrong (a
  // change, design, family, base, version, unknown <key>, module <n>), which
  // the Studio puts into words: one wrong value refuses the whole design, so a
  // TV shows a design as it was made or its normal board, never half of one.
  function check(family, d) {
    var no = function (why) { return { error: why }; };
    if (!plain(d)) return no('design');
    if (d.family !== family) return no('family');
    if (d.base !== 'board') return no('base');
    var c = d.changes === undefined || d.changes === null ? {} : d.changes;
    if (!plain(c)) return no('changes');
    var known = KEYS[family], k, i;
    for (k in c) if (has(c, k) && known.indexOf(k) === -1) return no('unknown ' + String(k).slice(0, 30));
    if (c.v !== undefined && c.v !== 1) return no('version');
    if (c.langs !== undefined && !strings(c.langs, function (l) { return BoardStrings.LANGS.indexOf(l) !== -1; }, 2)) return no('langs');
    if (c.font !== undefined && !(typeof c.font === 'string' && /^[a-z0-9-]{1,40}$/.test(c.font))) return no('font');
    if (c.theme !== undefined && THEMES.indexOf(c.theme) === -1) return no('theme');
    if (c.customColors !== undefined) {
      if (!plain(c.customColors)) return no('customColors');
      for (k in c.customColors) if (has(c.customColors, k) && COLOURS[family].indexOf(k) === -1) return no('customColors.' + String(k).slice(0, 20));
      for (i = 0; i < COLOURS[family].length; i++) if (!HEX.test(String(c.customColors[COLOURS[family][i]] || ''))) return no('customColors.' + COLOURS[family][i]);
    }
    if (c.theme === 'custom' && !c.customColors) return no('customColors');
    if (c.rowSize !== undefined && SIZES.indexOf(c.rowSize) === -1) return no('rowSize');
    if (c.foot !== undefined && SIZES.indexOf(c.foot) === -1) return no('foot');
    if (c.band !== undefined && !HEX.test(String(c.band))) return no('band');
    if (c.logo !== undefined) {
      if (!plain(c.logo)) return no('logo');
      for (k in c.logo) if (has(c.logo, k) && k !== 'url' && k !== 'size') return no('logo');
      if (c.logo.url !== undefined && !picture(c.logo.url)) return no('logo');
      if (c.logo.size !== undefined && SIZES.indexOf(c.logo.size) === -1) return no('logo');
    }
    if (c.floor !== undefined && FLOORS.indexOf(c.floor) === -1) return no('floor');
    if (c.floorPics !== undefined && !strings(c.floorPics, function (x) { return PIC_ID.test(x); }, 12)) return no('floorPics');
    if ((c.floor === 'pictures') !== (c.floorPics !== undefined)) return no('floorPics');
    // a video of the library at the bottom, and the days it shows (all of them when none are given)
    if (c.floorVideo !== undefined && !(typeof c.floorVideo === 'string' && PIC_ID.test(c.floorVideo))) return no('floorVideo');
    if ((c.floor === 'video') !== (c.floorVideo !== undefined)) return no('floorVideo');
    if (c.floorWhen !== undefined && (c.floor !== 'video' || !plain(c.floorWhen) || !only(c.floorWhen, ['from', 'to']) || !monthDay(c.floorWhen.from) || !monthDay(c.floorWhen.to))) return no('floorWhen');
    if (c.hideWeather !== undefined && typeof c.hideWeather !== 'boolean') return no('hideWeather');
    for (k in HIDES) if (has(HIDES, k) && c[k] !== undefined && typeof c[k] !== 'boolean') return no(k);
    if (c.tickerMessages !== undefined && !(Array.isArray(c.tickerMessages) && (!c.tickerMessages.length || strings(c.tickerMessages, function (x) { return /^[a-z-]{1,40}$/.test(x); }, 20)))) return no('tickerMessages');
    // messages for a bar that is left out would be shown to no one
    if (c.hideTicker === true && c.tickerMessages !== undefined) return no('tickerMessages');
    // the words of the check-in screens (studio-schema.js CHECKIN_LOOK): round is the board as it is
    if (c.corners !== undefined && CORNERS.indexOf(c.corners) === -1) return no('corners');
    if (c.dayNight !== undefined) {
      var dn = c.dayNight, looks = [''].concat(THEMES);
      if (!plain(dn) || !only(dn, ['enabled', 'day', 'night', 'dayStart', 'nightStart']) || dn.enabled !== true) return no('dayNight');
      if (looks.indexOf(dn.day) === -1 || looks.indexOf(dn.night) === -1 || !TIME.test(String(dn.dayStart)) || !TIME.test(String(dn.nightStart)) || dn.dayStart === dn.nightStart) return no('dayNight');
      if ((dn.day === 'custom' || dn.night === 'custom') && !c.customColors) return no('customColors');
    }
    if (c.blocks !== undefined) {
      // the flight and the picture box stay: only the map may go
      var b = c.blocks;
      if (!plain(b) || !only(b, BOXES.concat('order')) || (b.aircraft !== undefined && b.aircraft !== true) || (b.media !== undefined && b.media !== true) || (b.map !== undefined && typeof b.map !== 'boolean')) return no('blocks');
      if (b.order !== undefined && !(strings(b.order, function (x) { return BOXES.indexOf(x) !== -1; }, 3) && b.order.length === 3)) return no('blocks');
    }
    if (c.bg !== undefined) {
      var g = c.bg;
      if (!plain(g) || !only(g, ['mode', 'pics']) || ['photo', 'airline', 'custom'].indexOf(g.mode) === -1) return no('bg');
      if (g.mode === 'custom' ? !strings(g.pics, function (x) { return PIC_ID.test(x); }, 12) : g.pics !== undefined) return no('bg');
    }
    var m = d.modules === undefined || d.modules === null ? [] : d.modules;
    if (!Array.isArray(m) || m.length > 12) return no('modules');
    var mods = [], took = {};
    for (i = 0; i < m.length; i++) {
      var x = m[i], at = 'module ' + (i + 1);
      if (!plain(x) || TYPES.indexOf(x.type) === -1) return no(at);
      if (x.enabled === false) continue;
      var p = plain(x.props) ? x.props : {}, place = x.place, span = x.span === undefined ? 1 : x.span;
      if (family === 'gids') { if (place !== 'card') return no(at); span = 1; }
      else {
        var from = PLACES.indexOf(place);
        if (from === -1 || (span !== 1 && span !== 2 && span !== 3) || from + span > 3) return no(at);
      }
      // one thing in a place, and a colour under it: nothing covers another
      var cells = family === 'gids' ? [x.type] : PLACES.slice(from, from + span).map(function (c2) { return c2 + (x.type === 'box' ? ' box' : ''); });
      for (var j = 0; j < cells.length; j++) { if (took[cells[j]]) return no(at); took[cells[j]] = 1; }
      var one = { id: String(x.id || ''), type: x.type, place: place, span: span };
      if (x.type === 'text') {
        if (!(typeof p.text === 'string' || plain(p.text))) return no(at);
        one.text = p.text;
      }
      // in the Studio a picture block waits for its picture: nothing yet
      if (STUDIO && x.type === 'image' && !p.src) continue;
      if (x.type === 'image') { if (!picture(p.src)) return no(at); one.src = p.src; one.fit = p.fit === 'cover' ? 'cover' : 'contain'; }
      if (x.type === 'box') { if (!HEX.test(String(p.fill || ''))) return no(at); one.fill = p.fill; }
      if (x.type === 'clock') one.showDate = p.showDate !== false;
      if (p.color !== undefined && p.color !== '' && x.type !== 'image' && x.type !== 'box') { if (!HEX.test(String(p.color))) return no(at); one.color = p.color; }
      one.align = p.align === 'left' || p.align === 'right' ? p.align : 'center';
      mods.push(one);
    }
    return { design: { changes: copy(c), modules: mods } };
  }

  // ── WHAT THE HOOKS ASK ───────────────────────────────────────────────────
  function cfg(norm, base) {
    if (!live(norm)) return base;
    var c = D.changes, o = null;
    var put = function (k, v) { if (!o) o = Object.assign({}, base || {}); o[k] = v; };
    if (c.font !== undefined) put('font', c.font);
    if (FAMILY !== 'fids') return o || base;
    if (c.theme !== undefined) {
      put('theme', c.theme);
      // the colours chosen here are the colours of day and night, unless the
      // design has a night look of its own
      if (c.dayNight === undefined) put('dayNight', null);
      put('rowPalette', '');
      put('rowColours', null);
    }
    if (c.customColors !== undefined) { put('customColors', copy(c.customColors)); put('rowColours', null); }
    if (c.rowSize !== undefined) put('logoSize', c.rowSize);
    if (c.logo !== undefined) {
      var was = (base && plain(base.logo)) ? base.logo : {}, l = Object.assign({}, was);
      if (c.logo.url !== undefined && logoReads(c.logo.url)) l.url = c.logo.url;
      if (c.logo.size !== undefined) l.size = c.logo.size;
      if (l.url || was.url) put('logo', l);
    }
    if (c.floor === 'earth' || c.floor === 'classic') put('floor', c.floor);
    if (c.hideWeather !== undefined) put('hideWeather', c.hideWeather);
    if (c.tickerMessages !== undefined) put('tickerMessages', c.tickerMessages.slice());
    if (c.dayNight !== undefined) { put('dayNight', copy(c.dayNight)); put('rowPalette', ''); put('rowColours', null); }
    return o || base;
  }
  function langsOf() { return here() && D.changes.langs ? D.changes.langs.join(',') : ''; }
  function blocks() { return here() && FAMILY === 'gids' && D.changes.blocks ? D.changes.blocks : null; }
  function bg() { return here() && FAMILY === 'gids' && D.changes.bg ? { mode: D.changes.bg.mode, pics: (D.changes.bg.pics || []).slice() } : null; }
  // One colour for the band: the board deepens the two ends until white reads
  // on them (_fidsBandEnd), and the middle stays near white for the logo.
  function band() {
    if (!here() || FAMILY !== 'fids' || !D.changes.band) return null;
    var c = D.changes.band;
    return [mix(c, '#000000', .35), c, c, mix(c, '#000000', .35)];
  }
  function footEl() { return doc ? doc.getElementById('ocDesignFoot') : null; }

  // ── COLOURS ──────────────────────────────────────────────────────────────
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function hex(a) { return '#' + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function mix(a, b, part) { var x = rgb(a), y = rgb(b); return hex(x.map(function (v, i) { return v + (y[i] - v) * part; })); }
  function cssHex(v) {
    var m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(String(v || ''));
    return m && !(m[4] !== undefined && +m[4] === 0) ? hex([+m[1], +m[2], +m[3]]) : '';
  }
  // the legibility rule of the settings (_fidsStatusInk: 4.5 to 1)
  function ink(fg, ground) { try { return cssOf(root._fidsStatusInk(fg, ground)); } catch (e) { return fg; } }
  // and the one for words of an own colour: kept where it reads at 4.5 to 1,
  // else white or near black, whichever reads better on that ground (_fidsInk
  // answers white on an orange, 2 to 1), and black on the few middle tones
  // where neither of the two gets there. Always 4.5 to 1.
  var READS = 4.5;
  function words(fg, ground) {
    if (reads(fg, ground, READS)) return fg;
    var best = contrast('#ffffff', ground) >= contrast('#111111', ground) ? '#ffffff' : '#111111';
    return reads(best, ground, READS) ? best : '#000000';
  }
  function reads(fg, ground, floor) { var c = contrast(fg, ground); return c === null || c >= floor; }
  // The column names of the flight list stand on its metal bar, whatever the
  // colours chosen (display-overrides.css, GLOSSY BAR HEADER): this is the grey
  // of the bar behind the letters. Large and bold: the 3 to 1 of the settings.
  var BAR = '#6b737d';
  function columnWords(fg) { return reads(fg, BAR, 3) ? fg : '#ffffff'; }
  // Asked by applyAirportConfigToBoard when it lays own colours on the list:
  // null, and its own rule, when the colours are not the ones of a design.
  function inks() { return here() && FAMILY === 'fids' && D.changes.customColors ? { on: words, columns: columnWords } : null; }
  // White or dark lettering, by the ground it stands on.
  function darkGround(g) { return contrast('#ffffff', g) >= contrast('#0d2440', g); }
  // The airline lettering of a row of the list (0 is the first): with own
  // colours each row has the one that reads on it, as the belt sign has, so a
  // light row and a dark one can stand in one list. '' is the rule of the board.
  function rowArt(n) {
    if (!inks() || !doc.body || doc.body.getAttribute('data-fids-theme') !== 'custom') return '';
    return darkGround(D.changes.customColors[n % 2 ? 'rowEven' : 'rowOdd']) ? 'light' : 'dark';
  }
  function cssOf(v) { return HEX.test(v) ? v : /^#[0-9a-f]{3}$/i.test(v) ? '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3] : cssHex(v) || v; }
  function contrast(a, b) { try { return root._fidsContrast(a, b); } catch (e) { return 21; } }
  // a colour that was chosen and had to change to be read, for the Studio
  function inkSaid(part, chosen, used) { if (chosen && used.toLowerCase() !== chosen.toLowerCase()) note(part, 'contrast', used); }
  function inkNote(m, ground) { if (m && m.color) inkSaid(m.id, m.color, words(m.color, ground)); }
  function note(part, why, shown) { var n = { part: part, why: why }; if (shown) n.shown = shown; if (!notes.some(function (x) { return x.part === part && x.why === why; })) notes.push(n); }

  // ── THE LOGO ─────────────────────────────────────────────────────────────
  // The middle of the band is light. A logo in white lettering would vanish
  // on it, so the picture is looked at once: one that is nearly all white is
  // not used, the airport keeps its own, and the Studio says so.
  var logoSeen = {};
  function logoReads(url) {
    if (logoSeen[url] === undefined) {
      logoSeen[url] = null;
      var was = null;
      try { was = JSON.parse(root.localStorage.getItem('oc_board_design_logo') || 'null'); } catch (e) {}
      if (was && was.url === url) logoSeen[url] = was.ok === true ? 'ok' : 'light';
      else lookAtLogo(url);
    }
    return logoSeen[url] === 'ok';
  }
  function lookAtLogo(url) {
    var img = new root.Image(), src = url;
    try { var u = new URL(url, root.location.href); if (u.origin !== root.location.origin) src = '/logoimg?u=' + encodeURIComponent(u.toString()); } catch (e) {}
    var done = function (r) {
      logoSeen[url] = r;
      if (r !== 'unread') { try { root.localStorage.setItem('oc_board_design_logo', JSON.stringify({ url: url, ok: r === 'ok' })); } catch (e) {} }
      else setTimeout(function () { if (logoSeen[url] === 'unread') delete logoSeen[url]; }, ASK_MS - 5000);
      // (the Studio had its answer before the picture was in: it hears it now)
      if (D && D.changes.logo && D.changes.logo.url === url) { apply(); if (STUDIO) sayApplied(); }
    };
    img.onerror = function () { done('unread'); };
    img.onload = function () {
      try {
        var w = 160, h = Math.max(1, Math.round(160 * (img.naturalHeight || 1) / (img.naturalWidth || 1)));
        var cv = doc.createElement('canvas'); cv.width = w; cv.height = h;
        var g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        var px = g.getImageData(0, 0, w, h).data, all = 0, light = 0;
        for (var i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 128) continue;
          all++;
          if (contrast(hex([px[i], px[i + 1], px[i + 2]]), '#f4f6f8') < 1.6) light++;
        }
        done(!all ? 'unread' : light / all > .6 ? 'light' : 'ok');
      } catch (e) { done('unread'); }
    };
    img.src = src;
  }

  // ── THE PICTURES AT THE BOTTOM OF THE LIST ───────────────────────────────
  // In the place Earth has: under the rows, above the bar, never over a row,
  // and gone when the rows leave no room (as Earth goes).
  var floor = { el: null, key: '', timer: null, at: 0, seen: null, ids: '', miss: false, have: [] };
  function floorOn() { return here() && FAMILY === 'fids' && D.changes.floor === 'pictures' && !q.get('floor'); }
  // The library is read once and kept. A picture sent after that is not in
  // what is kept: it is read again for it, once a minute at most for the same
  // pictures, as one that was deleted is not there the second time either.
  // When that reading fails, what was read before stays.
  var freshAt = {};
  function libraryFor(ids) {
    var lib;
    try { lib = loadMediaLibrary(); } catch (e) { return Promise.resolve(null); }
    return lib.then(function (l) {
      var have = (l && Array.isArray(l.items) ? l.items : []).map(function (it) { return it && it.id; });
      var gone = ids.filter(function (id) { return have.indexOf(id) === -1; }).join(' ');
      if (!gone || Date.now() - (freshAt[gone] || 0) < 60000) return l;
      freshAt[gone] = Date.now();
      return loadMediaLibrary(true).then(function (n) { return n && Array.isArray(n.items) && n.items.length ? n : l; }, function () { return l; });
    });
  }
  function libraryUrls(ids, then) {
    libraryFor(ids).then(function (l) {
      var items = l && Array.isArray(l.items) ? l.items : [], out = [];
      ids.forEach(function (id) {
        items.forEach(function (it) { if (it && it.id === id && it.type === 'image' && typeof it.url === 'string' && /^https?:\/\//.test(it.url) && out.indexOf(it.url) === -1) out.push(it.url); });
      });
      then(out);
    }, function () { then([]); });
  }
  function floorOff() {
    if (floor.timer) clearInterval(floor.timer);
    if (floor.seen) floor.seen.disconnect();
    if (floor.el && floor.el.parentNode) floor.el.parentNode.removeChild(floor.el);
    floor = { el: null, key: '', timer: null, at: 0, seen: null, ids: '', miss: false, have: [] };
  }
  function floorPaint() {
    if (!floorOn()) { if (floor.el) floorOff(); return; }
    var ids = D.changes.floorPics, key = ids.join(',');
    if (floor.key === key) {
      if (floor.miss) note('floorPics', 'missing');     // applied() starts its notes anew
      if (!floor.el) return;                             // none could be shown: the bottom the airport has
      HTML.setAttribute('data-fids-floor-pref', 'pictures');
      floorPlace(); return;
    }
    HTML.setAttribute('data-fids-floor-pref', 'pictures');
    floorOff();
    floor.key = key;
    var el = floor.el = doc.createElement('div');
    el.id = 'ocDesignFloor'; el.setAttribute('aria-hidden', 'true');
    var mine = floor;
    libraryUrls(ids, function (urls) {
      if (floor !== mine) return;
      var left = urls.length, good = [];
      var ready = function () {
        if (floor !== mine) return;
        good.sort(function (a, b) { return a.n - b.n; });
        // none of them can be shown: the bottom the airport has
        if (!good.length) { floorMissing(); return; }
        if (good.length < ids.length) { floor.miss = true; tell('floorPics', 'missing'); }
        floor.pics = good;
        floorTurn(true);
        if (good.length > 1) floor.timer = setInterval(function () { floorTurn(false); }, 1000);
        floorPlace();
      };
      if (!left) { ready(); return; }
      urls.forEach(function (u, n) {
        var i = new root.Image();
        i.onload = function () { good.push({ n: n, i: i }); mine.have.push(u); if (!--left) ready(); };
        i.onerror = function () { if (!--left) ready(); };
        i.alt = ''; i.src = u;
      });
    });
    floor.seen = floorWatch(floorPlace);
    floorPlace();
  }
  function floorMissing() {
    var key = floor.key;
    floorOff();
    floor.key = key; floor.miss = true;
    tell('floorPics', 'missing');
    usualBottom();
  }
  // a picture that was missing can be had now: the bottom is laid again
  function floorAgain() {
    if (!floorOn() || !floor.miss) return;
    var mine = floor;
    libraryUrls(D.changes.floorPics, function (urls) {
      urls.forEach(function (u) {
        if (mine.have.indexOf(u) !== -1) return;
        var i = new root.Image();
        i.onload = function () { if (floor === mine) { floor.key = ''; floorPaint(); } };
        i.src = u;
      });
    });
  }
  // which picture is up: by the clock, so every TV of the hall shows the same
  function floorTurn(first) {
    var pics = floor.pics || [], n = Math.floor(Date.now() / TURN_MS) % pics.length;
    if (!first && floor.up === n) return;
    floor.up = n;
    pics.forEach(function (p, i) {
      if (p.i.parentNode !== floor.el) floor.el.appendChild(p.i);
      p.i.className = i === n ? 'on' : '';
    });
  }
  // the pictures, or the video, under the rows
  function floorPlace() { [floor.el, film.el].forEach(function (el) { if (el) placeUnder(el); }); }
  function placeUnder(el) {
    var ca = doc.querySelector('#fidsBoard > .content-area'), tb = doc.getElementById('fidsTable');
    if (!ca) return;
    if (el.parentNode !== ca) ca.insertBefore(el, ca.firstChild);
    var box = ca.getBoundingClientRect(), top = 0, up = null;
    if (tb && tb.offsetParent && tb.getBoundingClientRect().height) up = tb;
    else ['panelEmpty', 'panelError', 'panelLoading'].forEach(function (id) { var p = doc.getElementById(id); if (!up && p && p.offsetParent && p.getBoundingClientRect().height) up = p; });
    if (up) top = Math.max(0, up.getBoundingClientRect().bottom - box.top);
    var h = Math.round(box.height - top);
    el.style.height = (up && h >= 60 ? h : 0) + 'px';
  }
  function floorWatch(then) {
    if (!root.ResizeObserver) return null;
    var seen = new root.ResizeObserver(then);
    ['fidsTable', 'panelEmpty', 'panelError'].forEach(function (id) { var e = doc.getElementById(id); if (e) seen.observe(e); });
    var ca = doc.querySelector('#fidsBoard > .content-area'); if (ca) seen.observe(ca);
    return seen;
  }
  // the bottom the airport chose, when the design cannot give its own
  function usualBottom() { try { HTML.setAttribute('data-fids-floor-pref', root._fidsAirportFloor(APT) === 'classic' ? 'classic' : 'earth'); } catch (e) {} }

  // ── A VIDEO AT THE BOTTOM OF THE LIST, ON ITS DAYS (v24283) ──────────────
  // In the place of the pictures: under the rows, above the bar, gone when the
  // rows leave no room. The whole picture of the video, never cut: as high as
  // that place, in its middle. Beside it the same picture again, blurred and
  // dim: a small canvas painted from the one video four times a second, so a
  // board decodes one video, never two. Without sound, again and again, and
  // paused while the page is hidden.
  // Outside its days (floorWhen, by the clock of the airport), or when the
  // video cannot be had, the bottom the airport has. The preview of the
  // Studio plays it on any day, so it can be seen, and says when it shows.
  var FILM_WAIT_MS = 30000, FILM_AGAIN_MS = 300000, FILM_SIDE_MS = 250;
  var realPlay = null;                    // the preview stops what plays by itself, but not this video
  var film = { el: null, key: '', v: null, side: null, timer: null, seen: null, miss: false, at: 0 };
  var filmLast = null;                    // in its days at the last look (once a second)
  function filmWanted() { return FAMILY === 'fids' && here() && D.changes.floor === 'video' && !q.get('floor'); }
  function filmToday() { return within(D.changes.floorWhen, dayIn(zoneOf(APT))); }
  function filmOn() { return filmWanted() && (STUDIO || filmToday()); }
  function videoUrl(id, then) {
    libraryFor([id]).then(function (l) {
      var hit = (l && Array.isArray(l.items) ? l.items : []).filter(function (it) {
        return it && it.id === id && it.type === 'video' && typeof it.url === 'string' && /^https?:\/\/[^?#]+\.(mp4|webm)(\?|$)/i.test(it.url);
      })[0];
      then(hit ? hit.url : '');
    }, function () { then(''); });
  }
  function filmOff() {
    if (film.timer) clearInterval(film.timer);
    if (film.seen) film.seen.disconnect();
    // (its decoder is let go now, not when the page is closed)
    if (film.v) { try { film.v.pause(); film.v.removeAttribute('src'); film.v.load(); } catch (e) {} }
    if (film.el && film.el.parentNode) film.el.parentNode.removeChild(film.el);
    film = { el: null, key: '', v: null, side: null, timer: null, seen: null, miss: false, at: 0 };
  }
  function filmPaint() {
    if (!filmOn()) { if (film.el || film.key) filmOff(); return; }
    var id = D.changes.floorVideo;
    if (STUDIO && !filmToday()) note('floorWhen', 'outside');
    if (film.key === id) {
      if (film.miss) note('floorVideo', 'missing');      // applied() starts its notes anew
      if (!film.el) return;                              // it could not be had: the bottom the airport has
      HTML.setAttribute('data-fids-floor-pref', 'video');
      placeUnder(film.el); filmPlay(); return;
    }
    HTML.setAttribute('data-fids-floor-pref', 'video');
    filmOff();
    filmCss();
    film.key = id;
    var el = film.el = doc.createElement('div');
    el.id = 'ocDesignFloor'; el.className = 'oc-d-film'; el.setAttribute('aria-hidden', 'true');
    var side = film.side = doc.createElement('canvas'), v = film.v = doc.createElement('video');
    side.width = 48; side.height = 8;
    v.muted = true; v.defaultMuted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
    ['muted', 'loop', 'autoplay', 'playsinline', 'webkit-playsinline', 'disablepictureinpicture', 'disableremoteplayback'].forEach(function (a) { v.setAttribute(a, ''); });
    el.appendChild(side); el.appendChild(v);
    var mine = film;
    videoUrl(id, function (url) {
      if (film !== mine) return;
      if (!url) { filmMissing(); return; }
      var wait = setTimeout(function () { if (film === mine && v.readyState < 2) filmMissing(); }, FILM_WAIT_MS);
      v.addEventListener('loadeddata', function () { clearTimeout(wait); if (film === mine) { filmSide(); filmPlay(); } });
      v.addEventListener('error', function () { clearTimeout(wait); if (film === mine) filmMissing(); });
      v.src = url;
      filmPlay();
    });
    film.timer = setInterval(filmTick, FILM_SIDE_MS);
    film.seen = floorWatch(floorPlace);
    placeUnder(el);
  }
  // its look: only on a page that shows a video (the other boards keep their
  // styles as they were, to the letter: a gate fits its words by them)
  function filmCss() {
    if (doc.getElementById('ocDesignFilmCss')) return;
    var s = doc.createElement('style');
    s.id = 'ocDesignFilmCss';
    // the video: whole, in the middle, as high as the place; the sides are
    // its own picture, blurred and dim, faded in under the last row
    s.textContent = [
      '#fidsBoard > .content-area > #ocDesignFloor.oc-d-film{-webkit-mask-image:none;mask-image:none}',
      '#ocDesignFloor.oc-d-film canvas{position:absolute;inset:0;width:100%;height:100%;filter:blur(18px) brightness(.45) saturate(1.15);transform:scale(1.2);-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 72px);mask-image:linear-gradient(to bottom,transparent 0,#000 72px)}',
      '#ocDesignFloor.oc-d-film video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:center;background:transparent}'
    ].join('\n');
    doc.head.appendChild(s);
  }
  function filmMissing() {
    var key = film.key;
    filmOff();
    film.key = key; film.miss = true; film.at = Date.now();
    tell('floorVideo', 'missing');
    usualBottom();
  }
  // a video that could not be had is tried again, at most every five minutes (it can be large)
  function filmAgain() {
    if (!film.miss || !filmOn() || Date.now() - film.at < FILM_AGAIN_MS) return;
    film.key = ''; film.miss = false;
    filmPaint();
  }
  function filmPlay() {
    var v = film.v;
    if (!v || doc.hidden || !v.paused || !v.getAttribute('src')) return;
    try { var p = (realPlay || v.play).call(v); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function filmTick() {
    if (!film.v) return;
    if (doc.hidden) { if (!film.v.paused) film.v.pause(); return; }
    filmPlay(); filmSide();
  }
  // the sides: the picture of the moment, small (the page blurs and dims it)
  function filmSide() {
    var v = film.v, cv = film.side, el = film.el;
    if (!v || !cv || v.readyState < 2 || !el.offsetWidth || !el.offsetHeight) return;
    var h = Math.max(4, Math.min(48, Math.round(48 * el.offsetHeight / el.offsetWidth)));
    if (cv.height !== h) cv.height = h;
    try { cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); } catch (e) {}
  }

  // ── WHAT IS LAID ON THE BOARD ────────────────────────────────────────────
  // The places are named by the boards: a strip at the foot of the list in
  // three thirds (left, middle, right), a turn of its own in the advert box of
  // a gate. The board gives the strip its own room: no flight, status, gate or
  // belt number is ever under it. On the belt sign it stands under the list
  // alone, as wide as the list, so the plan of the hall keeps its size.
  var FOOT = { fids: { small: 96, medium: 120, large: 160 }, bids: { small: 80, medium: 100, large: 120 } };
  function unit() {
    var w = root.innerWidth || 1920, h = root.innerHeight || 1080;
    return h > w ? Math.min(w / 1080, h / 1920) * 1.2 : Math.min(w / 1920, h / 1080);
  }
  // the hidden marks that turn the order of letters round are left out, as the
  // server leaves them out (studioText)
  function clean(v) { return String(v || '').replace(/[\u202A-\u202E\u2066-\u2069]/g, '').trim(); }
  function wordsOf(m) {
    if (typeof m.text === 'string') return clean(m.text) ? [{ l: '', w: clean(m.text) }] : [];
    var out = [], L = [];
    // (the same word in both languages stands once)
    var add = function (l) {
      var w = clean(m.text[l]);
      if (w && !out.some(function (o) { return o.w === w; })) out.push({ l: l, w: w });
    };
    try { L = BoardStrings.pairLangs(langs, APT); } catch (e) { L = ['en', 'fr']; }
    L.forEach(add);
    // the board turns to languages these words do not have (the airport or the
    // TV has others than the design): the ones they have, never an empty place
    var has = out.length ? [] : BoardStrings.LANGS.filter(function (l) { return clean(m.text[l]); });
    if (has.length) BoardStrings.pairLangs(has, APT).forEach(add);
    return out;
  }
  function wordsHtml(m) {
    return wordsOf(m).map(function (o, i) {
      var t = BoardStrings.esc(o.w);
      return (i ? '<span class="oc-d-bar" aria-hidden="true">|</span>' : '') + (o.l ? BoardStrings.half(o.l, t, 'oc-d-l' + (i + 1)) : '<span class="bs-h oc-d-l1">' + t + '</span>');
    }).join('');
  }
  function clockHtml(m) {
    var now = new Date(), tz = '';
    try { tz = (root.AP[APT] || {}).tz || ''; } catch (e) {}   // the airports of fids-core.js
    var t = '', d = '';                   // the time is words, the date is markup the board made
    try { t = _ocClockTime1(now, tz || undefined); if (m.showDate) d = _ocClockDate(now, tz || undefined); } catch (e) {}
    return '<span class="oc-d-time">' + BoardStrings.esc(t) + '</span>' + (d ? '<span class="oc-d-date">' + d + '</span>' : '');
  }

  function partHtml(m) {
    // a photo shown whole touches two sides of its place; a logo has air around it
    if (m.type === 'image') return '<img class="oc-d-pic oc-d-' + m.fit + (/\.(jpe?g|webp|avif)(\?|$)/i.test(m.src) ? ' oc-d-photo' : '') + '" alt="" src="' + BoardStrings.esc(m.src) + '">';
    if (m.type === 'clock') return '<div class="oc-d-clock">' + clockHtml(m) + '</div>';
    return '<div class="oc-d-words">' + wordsHtml(m) + '</div>';
  }
  // The largest size at which every word fits: both languages on one line
  // with the bar, or one over the other, whichever reads larger. A phrase is
  // never cut and never loses a word. The words themselves are measured (a
  // Range), not the room they leave: words set to the right, or Arabic, run
  // out on the left, which no scrollWidth counts.
  //   A clock keeps its date as large as the smallest words may be: under the
  // time, else the two dates one under the other, else both beside the time.
  // 'long' is said when even that is too small to read on a TV.
  function fit(box, max, min) {
    var w = box.querySelector('.oc-d-words, .oc-d-clock');
    if (!w || !w.clientWidth || !w.clientHeight) return 0;
    var clock = w.classList.contains('oc-d-clock'), date = clock && w.querySelector('.oc-d-date'), best = { s: 0, way: '' };
    var room = w.getBoundingClientRect().width, high = w.clientHeight, all = doc.createRange();
    all.selectNodeContents(w);
    var fits = function (px) { w.style.fontSize = px + 'px'; return all.getBoundingClientRect().width <= room + 1 && w.scrollHeight <= high + 1; };
    var largest = function (way, from) {
      w.setAttribute('data-way', way);
      if (from > 8 && !fits(from)) return 0;
      var lo = from, hi = Math.max(from, max);
      for (var i = 0; i < 9; i++) { var mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      return lo;
    };
    var ways = clock ? (date ? ['clock', 'clock-two', 'clock-side'] : ['clock']) : w.children.length > 1 ? ['line', 'stack'] : ['stack'];
    if (date) w.style.setProperty('--oc-d-min', min + 'px');
    ways.forEach(function (way, i) {
      // the date under the time, in its usual share of it, is the first choice
      if (date && i && ways[0] === best.way && best.s * DATE >= min) return;
      var s2 = largest(way, date ? min : 8);
      if (s2 > best.s + .5) best = { s: s2, way: way };
    });
    var small = best.s < min;
    if (!best.way) {                      // no room for a date that can be read: the most there is
      w.style.removeProperty('--oc-d-min');
      ways.forEach(function (way) { var s2 = largest(way, 8); if (s2 > best.s + .5) best = { s: s2, way: way }; });
      small = true;
    }
    w.setAttribute('data-way', best.way);
    w.style.fontSize = Math.floor(best.s * 10) / 10 + 'px';
    if (small) tell(box.getAttribute('data-id') || 'words', 'long');
    return best.s;
  }
  var DATE = .46;                         // the date of a clock, as a share of its time (css below)

  // ── A PICTURE THAT DOES NOT LOAD ─────────────────────────────────────────
  // On a TV what would show it is left out, so no bar stands empty and no turn
  // of the adverts shows nothing; it is asked for again each minute and comes
  // back by itself. In the Studio its place stays, to be clicked, and the
  // Studio is told (missing).
  var lost = {};
  function lose(id, src) {
    tell(id || 'image', 'missing');
    if (lost[src]) return;
    lost[src] = 1;
    if (!STUDIO) picturesChanged();
  }
  function found(src) {
    if (!lost[src]) return;
    delete lost[src];
    notes = notes.filter(function (n) { return n.why !== 'missing' || !D || !D.modules.some(function (m) { return m.id === n.part && m.src === src; }); });
    if (STUDIO) sayApplied(); else picturesChanged();
  }
  function picturesChanged() { if (FAMILY === 'gids') cardChanged(); else apply(); }
  function look(src, then) {
    var i = new root.Image();
    i.onload = function () { found(src); };
    i.onerror = then || null;
    i.src = src;
  }
  function watchPictures(el) {
    Array.prototype.forEach.call(el.querySelectorAll('img'), function (i) {
      var src = i.getAttribute('src'), id = i.parentNode.getAttribute('data-id');
      i.onload = function () { found(src); };
      i.onerror = function () { i.style.visibility = 'hidden'; lose(id, src); };
    });
  }

  function modulesIn() {
    if (!live(APT)) return [];
    var all = D.modules, there = STUDIO ? all : all.filter(function (m) { return m.type !== 'image' || !lost[m.src]; });
    // only the colour that was under a missing picture: nothing to show
    return there.length < all.length && there.every(function (m) { return m.type === 'box'; }) ? [] : there;
  }
  function footGround() {
    var g = '';
    try {
      // the belt sign: the colour of the bar with its column names; the list:
      // the deep end of its band
      var b = FAMILY === 'bids' ? doc.querySelector('#baggageView .b5') : doc.body;
      g = cssOf(root.getComputedStyle(b).getPropertyValue(FAMILY === 'bids' ? '--b5-cols-bg' : '--fids-band-1').trim());
    } catch (e) {}
    if (!HEX.test(g)) return '#0b1c33';
    return FAMILY === 'bids' ? g : mix(g, '#000000', .25);
  }
  var footKey = '', beltSeen = null, foot = null;
  function footPaint() {
    var mods = FAMILY === 'gids' ? [] : modulesIn();
    var el = footEl();
    if (!mods.length) { footOff(); return; }
    var size = D.changes.foot || 'medium', h = Math.round(FOOT[FAMILY][size] * unit()), ground = footGround();
    cells(mods).forEach(function (c) { inkNote(c.m, c.fill || ground); });
    var key = JSON.stringify([mods, h, ground, root.innerWidth, (function () { try { return langs; } catch (e) { return ''; } })(), D.changes.font || '']);
    var host = doc.querySelector(FAMILY === 'bids' ? '#baggageView .b5-list' : '#fidsBoard');
    if (FAMILY === 'bids') {
      HTML.style.setProperty('--oc-d-foot', h + 'px');
      // the sign draws its whole list again: the strip goes back in before
      // the frame is painted
      var view = doc.getElementById('baggageView');
      if (view && !beltSeen && root.MutationObserver) { beltSeen = new root.MutationObserver(function () { footPaint(); }); beltSeen.observe(view, { childList: true }); }
    }
    HTML.setAttribute('data-oc-design-foot', size);
    if (!host) return;
    if (el && el.parentNode === host && footKey === key) return;
    footKey = key;
    if (!el) { el = foot || doc.createElement('div'); el.id = 'ocDesignFoot'; }
    foot = el;
    el.className = 'oc-d-' + FAMILY;
    el.style.height = h + 'px';
    el.style.setProperty('--oc-d-ground', ground);
    el.innerHTML = cells(mods).map(function (c) {
      var g = c.fill || ground, m = c.m, fg = words((m && m.color) || '#ffffff', g);
      return '<div class="oc-d-cell' + (c.fill ? ' oc-d-fill' : '') + (m ? ' oc-d-is-' + m.type : '') + '" data-place="' + c.place + '" data-span="' + c.span + '"' + (m || c.b ? ' data-id="' + BoardStrings.esc((m || c.b).id) + '"' : '')
        + ' style="grid-column:' + (PLACES.indexOf(c.place) + 1) + ' / span ' + c.span + ';' + (c.fill ? 'background:' + c.fill + ';' : '') + 'color:' + fg + ';text-align:' + (m ? m.align : 'center') + '">' + (m ? partHtml(m) : '') + '</div>';
    }).join('');
    if (el.parentNode !== host) {
      if (FAMILY === 'bids') host.appendChild(el);
      else host.insertBefore(el, doc.getElementById('fidsFeedNotice') && doc.getElementById('fidsFeedNotice').parentNode === host ? doc.getElementById('fidsFeedNotice') : host.querySelector(':scope > .ticker'));
    }
    footFit();
    watchPictures(el);
    try { if (root._fidsChromeRO) root._fidsChromeRO.observe(el); } catch (e) {}
  }
  // a cell for each thing, as wide as its thirds; its ground is the colour
  // box in the same place, and a box alone is a cell of colour
  function cells(mods) {
    var boxes = mods.filter(function (m) { return m.type === 'box'; }), out = [];
    mods.forEach(function (m) {
      if (m.type === 'box') return;
      var i = PLACES.indexOf(m.place), under = boxes.filter(function (b) { var f = PLACES.indexOf(b.place); return f <= i && f + b.span >= i + m.span; })[0];
      out.push({ place: m.place, span: m.span, m: m, fill: under ? under.fill : '' });
    });
    boxes.forEach(function (b) {
      var f = PLACES.indexOf(b.place);
      for (var i = f; i < f + b.span; i++) {
        if (!out.some(function (o) { var p = PLACES.indexOf(o.place); return p <= i && p + o.span > i; })) out.push({ place: PLACES[i], span: 1, b: b, fill: b.fill });
      }
    });
    return out.sort(function (a, b) { return PLACES.indexOf(a.place) - PLACES.indexOf(b.place); });
  }
  function footFit() {
    var el = footEl(); if (!el) return;
    var h = el.clientHeight, small = 18 * unit();
    Array.prototype.forEach.call(el.children, function (c) { fit(c, h * .6, small); });
  }
  function footOff() {
    var el = footEl();
    footKey = ''; foot = null;
    if (beltSeen) { beltSeen.disconnect(); beltSeen = null; }
    if (el && el.parentNode) el.parentNode.removeChild(el);
    HTML.style.removeProperty('--oc-d-foot');
    if (!HTML.getAttribute('style')) HTML.removeAttribute('style');
    HTML.removeAttribute('data-oc-design-foot');
  }

  // ── THE TURN IN THE ADVERT BOX OF A GATE ─────────────────────────────────
  // One turn of the deck, as any advert has. In the Studio it stays up while
  // the design has one, so a change of it is seen at once; and no video plays.
  var CARD_GROUND = '#10233f';
  function cardMods() { return FAMILY === 'gids' && modulesIn().length ? modulesIn() : null; }
  function deckWrap() {
    var build = root._buildGateAdSlideList, paint = root.renderGateAd, dwell = root._getGateAdDwellMs;
    if (FAMILY !== 'gids' || typeof build !== 'function' || typeof paint !== 'function' || paint.ocDesign) return;
    root._buildGateAdSlideList = function () {
      var deck = build.apply(this, arguments);
      if (!Array.isArray(deck) || (deck.length === 1 && deck[0] && deck[0].type === 'sbcard')) return deck;   // the lists stay put
      if (STUDIO) {
        var quiet = deck.filter(function (s) { return !(s && s.item && s.item.type === 'video'); });
        if (quiet.length) deck = quiet;
      }
      if (!cardMods()) return deck;
      return STUDIO ? [{ type: CARD }] : deck.concat([{ type: CARD }]);
    };
    if (typeof dwell === 'function') root._getGateAdDwellMs = function (s) { return s && s.type === CARD ? CARD_MS : dwell.apply(this, arguments); };
    var mine = function (n) { var d = root._buildGateAdSlideList(); n = ((n % d.length) + d.length) % d.length; return d[n] && d[n].type === CARD ? n : -1; };
    root.renderGateAd = function (index) {
      var el = doc.getElementById('gateAdCarousel'), n = el ? mine(index) : -1, was = root._gateAdCurrentIdx;
      var pin = q.get('scene');
      if (n < 0 || (pin && pin !== CARD && !STUDIO)) {
        try { return paint.apply(this, arguments); } finally {
          // a slide that had nothing to show passed its turn on to ours
          if (el && cardMods() && typeof root._gateAdCurrentIdx === 'number' && root._gateAdCurrentIdx !== was && mine(root._gateAdCurrentIdx) >= 0) cardPaint(el);
        }
      }
      // the slide lock of renderGateAd: only a turn may change the slide
      if (!root._gateAdAuthChange && el.firstChild && typeof was === 'number' && was !== n) return;
      if (typeof was !== 'number' || was !== n) root._gateAdVisitSeq = (root._gateAdVisitSeq || 0) + 1;
      root._gateAdCurrentIdx = n;
      try { root._bigCraftTeardown(); } catch (e) {}
      cardPaint(el);
    };
    root.renderGateAd.ocDesign = true;
  }
  function cardPaint(el) {
    var mods = cardMods(); if (!mods) return;
    try { root._setGateStaticAdArt(el, false); } catch (e) {}
    var by = {}; mods.forEach(function (m) { by[m.type] = m; });
    var ground = by.box ? by.box.fill : CARD_GROUND;
    var html = '<div class="oc-d-card" style="background:' + ground + '">' + ['image', 'text', 'clock'].map(function (t) {
      var m = by[t];
      return m ? '<div class="oc-d-cell oc-d-is-' + t + '" data-id="' + BoardStrings.esc(m.id) + '" style="color:' + words(m.color || '#ffffff', ground) + ';text-align:' + m.align + '">' + partHtml(m) + '</div>' : '';
    }).join('') + '</div>';
    if (el._ocDesign === html && el.querySelector(':scope > .oc-d-card')) return;
    el._ocDesign = html;
    el._lastKey = null;                   // the painters keep what they drew last: this is not it
    el.innerHTML = html;
    cardFit(el);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { cardFit(el); });
    watchPictures(el);
  }
  function cardFit(el) {
    var c = el.querySelector(':scope > .oc-d-card'); if (!c) return;
    var max = Math.min(c.clientWidth, c.clientHeight) * .16;
    Array.prototype.forEach.call(c.children, function (x) { fit(x, max, 20 * unit()); });
  }
  function cardChanged() {
    var el = doc.getElementById('gateAdCarousel');
    if (!el || FAMILY !== 'gids') return;
    var up = !!el.querySelector(':scope > .oc-d-card');
    if (cardMods() ? up || STUDIO : up) {
      try {
        el._ocDesign = null;
        root._gateAdAuthChange = true;
        _gateAdIndex = cardMods() ? root._buildGateAdSlideList().length - 1 : 0;
        root.renderGateAd(_gateAdIndex);
      } catch (e) {} finally { root._gateAdAuthChange = false; }
    }
  }

  // ── THE COLOURS OF THE BELT SIGN ─────────────────────────────────────────
  // The sign draws itself from its own variables (css/baggage-display.css).
  // Each ground gets inks that read on it (4.5 to 1): the two row colours, the
  // panels (the cards beside the list, the page bar, the sign of an empty hall)
  // and the plan of belts are each judged on their own, and the airline
  // lettering is the white or the dark one by the row it stands on, not by the
  // hour.
  function beltRule(sel, light, keep) {
    // one rule of the sign, as its own stylesheet says it by day or by night
    var want = (light ? 'html.fids-day ' : '') + '#baggageView .b5' + sel, out = {};
    Array.prototype.forEach.call(doc.styleSheets, function (sheet) {
      var rules = null;
      try { rules = sheet.cssRules; } catch (e) {}
      Array.prototype.forEach.call(rules || [], function (r) {
        if (r.selectorText !== want || !r.style) return;
        for (var i = 0; i < r.style.length; i++) if (keep.test(r.style[i])) out[r.style[i]] = r.style.getPropertyValue(r.style[i]).trim();
      });
    });
    return Object.keys(out).map(function (k) { return k + ':' + out[k] + ';'; }).join('');
  }
  function beltCss() {
    var c = here() && FAMILY === 'bids' ? D.changes.customColors : null;
    if (!c) return '';
    var S = 'html body:not(#_) #baggageView .b5';
    var dark = darkGround;
    var tone = function (a, b, g) { return ink(contrast(a, g) >= contrast(b, g) ? a : b, g); };
    var inks = function (g) {
      var i = words(c.text, g);
      return '--b5-ink:' + i + ';--b5-ink-2:' + ink(mix(i, g, .25), g) + ';--b5-ink-3:' + ink(mix(i, g, .42), g)
        + ';--b5-amber:' + tone('#FFC23D', '#9A5800', g) + ';--b5-red:' + tone('#FF6E6E', '#C11B2C', g) + ';--b5-green:' + tone('#41D392', '#08744A', g)
        + ';--b5-tba-ink:' + ink(mix(i, g, .15), g) + ';--b5-tba-line:' + mix(i, g, .5) + ';color:' + i + ';';
    };
    var row = function (sel, g) {
      var lit = dark(g) ? ['1', '0'] : ['0', '1'];
      return S + ' ' + sel + '{background:' + g + ';' + inks(g) + '}'
        + S + ' ' + sel + ' .b5-wm .b5-wm-n{opacity:' + lit[0] + ' !important}' + S + ' ' + sel + ' .b5-wm .b5-wm-d{opacity:' + lit[1] + ' !important}';
    };
    var light = !dark(c.bg), panel = light ? mix(c.bg, '#ffffff', .65) : mix(c.bg, words(c.text, c.bg), .05), cols = words(c.hdrText, c.hdr);
    inkSaid('customColors.hdrText', c.hdrText, cols);
    [c.rowOdd, c.rowEven].forEach(function (g) { inkSaid('customColors.text', c.text, words(c.text, g)); });
    var hall = beltRule('', light, /^--b5-(map|floor|wall|belt|halo|disc)/), plan = /--b5-map-bg:\s*(#[0-9a-f]{6})/i.exec(hall);
    // the plan of the hall and the cards beside the list follow the ground
    // chosen, not the hour: the dark look on a dark one, the light on a light
    return S + '{' + hall + '--b5-card:' + panel + ';--b5-card-line:' + mix(panel, words(c.text, panel), .12) + ';--b5-ground:' + c.bg + ';--b5-panel:' + panel + ';--b5-strip-bg:' + panel + ';--b5-cut:' + panel + ';' + inks(c.bg) + '--b5-cols-bg:' + c.hdr + ';--b5-cols-ink:' + cols + ';--b5-cols-sep:' + mix(cols, c.hdr, .5) + ';--b5-row-line:' + mix(c.rowOdd, words(c.text, c.rowOdd), .12) + '}'
      + S + ' .b5-hdot{' + beltRule(' .b5-hdot', light, /^(background-color|box-shadow)$/) + '}' + S + ' .b5-htag{' + beltRule(' .b5-htag', light, /^(background-color|color)$/) + '}'
      + S + ' :is(.b5-krow,.b5-strip,.b5-empty){' + inks(panel) + '}' + (plan ? S + ' .b5-schem{' + inks(plan[1]) + '}' : '')
      + row('.b5-row', c.rowOdd) + row('.b5-row.b5-alt', c.rowEven);
  }
  function beltPaint() {
    var css = beltCss(), el = doc.getElementById('ocDesignBelt');
    if (!css) { if (el) el.parentNode.removeChild(el); return; }
    if (!el) { el = doc.createElement('style'); el.id = 'ocDesignBelt'; doc.head.appendChild(el); }
    if (el.textContent !== css) el.textContent = css;
  }

  // ── WHAT IS LEFT OUT, AND THE CORNERS ────────────────────────────────────
  // v24289 — said on the page (<html>), and the rules of css() follow it: the
  // board itself is drawn as always, so a design that says nothing of them,
  // a phone (here() is false there) or another airport is the board as it is.
  var lookHid = '';
  function lookPaint() {
    if (!HTML) return;
    var c = here() ? D.changes : {}, list = [], k;
    for (k in HIDES) if (has(HIDES, k) && c[k] === true) list.push(HIDES[k]);
    var hid = list.join(' ');
    if (hid) HTML.setAttribute('data-oc-design-hide', hid); else HTML.removeAttribute('data-oc-design-hide');
    if (c.corners === 'square') HTML.setAttribute('data-oc-design-corners', 'square'); else HTML.removeAttribute('data-oc-design-corners');
    if (hid === lookHid) return;
    lookHid = hid;
    // the logo of the band is fitted to what stands beside it (the date):
    // now, not at the next of its turns
    if (FAMILY === 'fids') { try { _fidsAirportLogoFit(); _fidsBannerBand(); } catch (e) {} }
  }

  function listNotes() {
    var c = D && FAMILY === 'fids' && live(APT) ? D.changes : null;
    if (!c) return;
    var own = c.customColors;
    if (own) {
      ['rowOdd', 'rowEven'].forEach(function (g) { inkSaid('customColors.text', own.text, words(own.text, own[g])); });
      inkSaid('customColors.hdrText', own.hdrText, columnWords(own.hdrText));
    }
    if (c.logo && c.logo.url && logoSeen[c.logo.url] && logoSeen[c.logo.url] !== 'ok') note('logo', logoSeen[c.logo.url] === 'light' ? 'light' : 'missing');
  }

  // ── PUTTING IT ON THE BOARD ──────────────────────────────────────────────
  // applyAirportConfigToBoard (fids-core.js) applies the airport and calls
  // applied() at its end; nothing else here writes to the board.
  function applied(iata) {
    booted = true; drawnSmall = small();
    if (!doc || !doc.body) return;
    notes = [];
    var up = String(iata || '').toUpperCase();
    // the board of the airport: another airport on screen has its own design, or none
    if (MAIN && up && up !== APT && up === shownAirport()) { airportNow(up); return; }
    if (APT && up !== APT) { footOff(); floorOff(); filmOff(); beltPaint(); lookPaint(); return; }
    css();
    bandOff();
    floorPaint();
    if (FAMILY === 'fids') filmPaint();
    beltPaint();
    lookPaint();
    footPaint();
    var card = cardMods(), under = card && card.filter(function (m) { return m.type === 'box'; })[0];
    if (card) card.forEach(function (m) { inkNote(m, under ? under.fill : CARD_GROUND); });
    if (here()) {
      listNotes();
      D.modules.forEach(function (m) {
        if (m.type !== 'image') return;
        if (lost[m.src]) note(m.id, 'missing');
        // a card waits for its turn: its picture is had, or known to be missing, before it
        else if (FAMILY === 'gids' && !STUDIO) look(m.src, function () { lose(m.id, m.src); });
      });
    }
  }
  // The band took its colours from the design, or from its logo. Taken off, at
  // an airport with no logo the board looks for one for nine seconds before it
  // gives its usual band back (_autoBandPalette): its record is here, so now.
  var banded = false;
  function bandOff() {
    if (FAMILY !== 'fids') return;
    var was = banded, c = here() ? D.changes : {};
    banded = !!(c.band || c.logo);
    if (!was || c.band) return;
    try { if (_airportConfigCache[APT] && !_fidsAirportLogoUrl(APT)) _clearBandPalette(); } catch (e) {}
  }
  function backgroundMode() {
    if (FAMILY !== 'gids') return;
    try {
      // the rule of the load (GATE_BG_MODE in fids-core.js): the line of the
      // TV, else the design, else the city photo (v24285: no mode of a browser)
      var b = _fidsTvBg(), m = b ? b.mode : '';
      GATE_BG_MODE = ['photo', 'airline', 'custom'].indexOf(m) !== -1 ? m : 'photo';
      var paint = function () { ['gateBgEmpty', 'gateBgArr'].forEach(function (id) { var e = doc.getElementById(id); if (e) setGateBg(e, APT); }); };
      var own = bg();
      if (own && own.mode === 'custom' && b) libraryFor(own.pics).then(paint, paint); else paint();
    } catch (e) {}
  }
  function apply() {
    var up = shownAirport();
    if (typeof root.applyAirportConfigToBoard !== 'function' || !doc.body || !up) return;
    if (APT && up !== APT) return;
    // an own palette over an own palette: what the new one does not name goes
    ['--fids-banner-bg', '--fids-banner-text', '--fids-banner-accent', '--fids-bg', '--fids-text', '--fids-stripe', '--fids-divider', '--fids-row-odd'].forEach(function (k) { doc.body.style.removeProperty(k); });
    footKey = '';
    root.applyAirportConfigToBoard(up);
    if (FAMILY === 'gids') {
      backgroundMode();
      try { root._lastGateKey = ''; requestGateRebuild(); } catch (e) {}
      cardChanged();
    }
    if (FAMILY === 'bids') { try { dedicatedRenderKey = ''; renderDedicatedScreen(); } catch (e) {} }
    later();
  }
  // once the fonts are in, the words are measured again
  function later() {
    var again = function () { if (footEl()) footFit(); floorPlace(); };
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { again(); setTimeout(again, 400); });
    else setTimeout(again, 400);
  }
  function take(d) {
    var s = d ? JSON.stringify(d) : '';
    if (s === sig) return false;
    sig = s; D = d;
    if (d && ready) deckWrap();
    apply();
    return true;
  }

  // ── THE PUBLISHED DESIGN OF A TV ─────────────────────────────────────────
  function keepKey() { return 'oc_board_design:' + APT + ':' + ID; }
  // the copy of the design kept in this browser at its last reading, checked
  // again, or null; its version with it
  function keptDesign() {
    try {
      var k = JSON.parse(root.localStorage.getItem(keepKey()) || 'null');
      var r = k && k.document ? check(FAMILY, k.document) : null;
      if (r && r.design) { version = Number(k.version) || 0; return r.design; }
    } catch (e) {}
    return null;
  }
  function fromKept() {
    var k = keptDesign();
    if (k) { D = k; sig = JSON.stringify(D); }
  }
  function drop() {
    version = 0;
    try { root.localStorage.removeItem(keepKey()); } catch (e) {}
    take(null);
  }
  // Questions are numbered: an answer that comes in after a later one was used
  // is an old one and is left aside, and a question with no answer is given up.
  // An answer for a design or an airport that is not the one on screen any
  // more is left aside too.
  var asked = 0, heard = 0;
  function ask() {
    var base;
    // the board of the airport: none chosen, a phone (its own card), or a
    // page nobody looks at: nothing is asked
    if (MAIN && (!ID || !APT || small() || doc.hidden)) return Promise.resolve();
    picturesAgain();
    try { base = FIDS_API_BASE; } catch (e) { return Promise.resolve(); }
    var u = base + '/api/studio/live/' + encodeURIComponent(APT) + '/' + encodeURIComponent(ID) + '?' + (version && D ? 'have=' + version + '&' : '') + '_oc=' + Date.now();
    var n = ++asked, how = { cache: 'no-store' }, stop = null, timer = 0, id = ID, ap = APT;
    try { stop = new root.AbortController(); how.signal = stop.signal; timer = setTimeout(function () { stop.abort(); }, GIVE_UP_MS); } catch (e) {}
    var late = function () { if (n < heard || id !== ID || ap !== APT) return true; heard = n; return false; };
    return root.fetch(u, how).then(function (r) {
      // gone, or an address the server cannot read: the normal board. A
      // server that cannot answer just now is no reason to change a screen.
      if (r.status === 404 || r.status === 400) { if (!late()) drop(); return null; }
      return r.ok ? r.json() : null;
    }).then(function (a) {
      if (!a || late() || a.same) return;
      var r = check(FAMILY, a.document);
      if (!r.design) { drop(); return; }
      version = Number(a.version) || 1;
      try { root.localStorage.setItem(keepKey(), JSON.stringify({ version: version, document: { family: a.document.family, base: a.document.base, changes: a.document.changes, modules: a.document.modules } })); } catch (e) {}
      take(r.design);
    }).catch(function () {}).then(function () { clearTimeout(timer); });
  }
  // the pictures that were missing, asked for again
  function picturesAgain() { Object.keys(lost).forEach(function (src) { look(src); }); floorAgain(); filmAgain(); }

  // ── THE BOARD OF THE AIRPORT (v24283) ────────────────────────────────────
  // With no design in its address, and not in the Studio, a board shows the
  // design its airport chose for this kind of board ("Put it on the board" in
  // the Studio): the record of the airport names it (boardDesigns, which only
  // POST /api/studio/designs/{APT}/{id}/main changes). It is read from the
  // copy the boards have from the server (_airportConfigCache), never from a
  // copy one browser keeps for itself (fids_airport_override_, Customize).
  // The boards read that record again every 10 seconds (refreshAirportConfig
  // in fids-core.js) and say fids-airport-config-ready when it changed: a new
  // id is followed, an id taken off gives the usual board back at once, and a
  // record that moved on under the same id (a new version) is asked about
  // now, not at the next minute. The design itself is read as a TV reads its
  // own (ask, the copy kept here, the check every minute). Not on a phone: it
  // has its own card, and a design is drawn for a TV (small).
  var MAIN_KEY = 'oc_board_main:', ready = false;
  var mainAt = {};                        // the updatedAt of the record of each airport, as last seen
  function mainOf(rec) {
    var id = rec && plain(rec.boardDesigns) ? rec.boardDesigns[FAMILY] : '';
    return typeof id === 'string' && ID_RE.test(id) ? id : '';
  }
  // the last id seen for an airport, so the next start draws it before the record is in
  function mainKept(ap) { try { var v = root.localStorage.getItem(MAIN_KEY + ap + ':' + FAMILY) || ''; return ID_RE.test(v) ? v : ''; } catch (e) { return ''; } }
  function mainKeep(ap, id) {
    try { if (id) root.localStorage.setItem(MAIN_KEY + ap + ':' + FAMILY, id); else root.localStorage.removeItem(MAIN_KEY + ap + ':' + FAMILY); } catch (e) {}
  }
  // the record of the airport from the server, or undefined while it is not in
  function cloudRecord(ap) {
    try { return Object.prototype.hasOwnProperty.call(_airportConfigCache, ap) ? _airportConfigCache[ap] : undefined; } catch (e) { return undefined; }
  }
  // The design named for the airport on screen. A new one is drawn from the
  // copy kept here when there is one, else what is on screen stays until it
  // is in (a design that is gone gives the usual board, drop). None: the
  // usual board, now.
  function follow(id) {
    if (!MAIN || !APT) return;
    mainKeep(APT, id);
    if (id === ID) return;
    ID = id; version = 0;
    if (!id) { take(null); return; }
    var k = keptDesign();
    if (k) take(k);
    ask();
  }
  // Another airport on screen (the airport picker): what the board had is
  // taken off, and the design of this one, if it has one, is put on.
  function airportNow(up) {
    footOff(); floorOff(); filmOff();
    APT = up; ID = ''; D = null; sig = ''; version = 0;
    beltPaint();
    lookPaint();
    var rec = cloudRecord(up), id = rec === undefined ? mainKept(up) : mainOf(rec);
    if (rec !== undefined) mainAt[up] = rec && rec.updatedAt;
    if (!id) { mainKeep(up, ''); return; }
    mainKeep(up, id);
    ID = id;
    var k = keptDesign();
    // (the board is still being drawn for this airport: the design after it)
    if (k) { D = k; sig = JSON.stringify(k); if (ready) deckWrap(); setTimeout(apply, 0); }
    ask();
  }
  function recordIn(ev) {
    var d = ev && ev.detail;
    if (!MAIN || !d) return;
    var code = String(d.code || '').toUpperCase(), rec = d.config;
    if (!code) return;
    if (code !== APT) { if (code === shownAirport()) airportNow(code); return; }
    var at = rec && rec.updatedAt, before = mainAt[code], id = mainOf(rec);
    mainAt[code] = at;
    if (id !== ID) { follow(id); return; }
    // the same design, and the record moved on since it was last seen
    if (id && before !== undefined && before !== at) ask();
  }

  // ── THE STUDIO ───────────────────────────────────────────────────────────
  // The preview is this same page in a frame of the Studio, drawn at the size
  // of a TV (1920 x 1080, or 1080 x 1920) and scaled by the Studio. Messages
  // both ways: { type: 'oc-board-design', v: 1, ... }, same origin only.
  //   from the Studio   action 'show'  { rev, document }  the whole design
  //                     action 'dir'   { dir: 'dep' | 'arr' }  flight list
  //                     action 'state' { state: 'flight' | 'empty' }  gate
  //   to the Studio     event 'ready', 'applied', 'refused', 'parts', 'click'
  var MSG = 'oc-board-design', rev = 0, told = [], partsTimer = null, lastParts = '';
  function post(event, more) {
    if (!STUDIO || !root.parent || root.parent === root) return;
    try { root.parent.postMessage(Object.assign({ type: MSG, v: 1, event: event }, more || {}), root.location.origin); } catch (e) {}
  }
  function tell(part, why) {
    if (!notes.some(function (n) { return n.part === part && n.why === why; })) notes.push({ part: part, why: why });
    if (STUDIO) sayApplied();
  }
  var sayTimer = null;
  function sayApplied() {
    if (!STUDIO) return;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      var n = []; notes.forEach(function (x) { if (!n.some(function (y) { return y.part === x.part && y.why === x.why; })) n.push(x); });
      told = n; post('applied', { rev: rev, notes: n }); sayParts();
    }, 120);
  }

  // The parts of each board, by name, and the changes each one takes. A part
  // with none is named all the same, so the Studio can say it cannot change.
  var PARTS = {
    fids: [
      ['logo', '#fidsAirportPill', ['logo']], ['clock', '.fids-banner-time-block', ['band', 'hideDate']], ['title', '.fids-banner-board', ['band']], ['band', '#fidsBanner', ['band', 'logo', 'corners']],
      ['columns', '#fidsTable thead tr', ['customColors', 'theme', 'corners']],
      ['airline', '#fidsTable tbody td.td-airline', ['rowSize', 'theme', 'customColors']], ['flight', '#fidsTable tbody td.td-flight', ['rowSize', 'font', 'theme', 'customColors']],
      ['weather', '#fidsTable tbody td.td-wx', ['hideWeather']], ['destination', '#fidsTable tbody td.td-dest', ['rowSize', 'font', 'langs', 'theme', 'customColors']],
      ['gate', '#fidsTable tbody td.td-gate', ['rowSize', 'theme', 'customColors', 'hideGate']], ['time', '#fidsTable tbody td.td-time, #fidsTable tbody td.td-time-rev', ['rowSize', 'theme', 'customColors']],
      ['status', '#fidsTable tbody td.td-status', ['rowSize', 'langs', 'theme', 'customColors']],
      ['rows', '#fidsTable tbody', ['rowSize', 'font', 'theme', 'customColors', 'dayNight']], ['foot', '#ocDesignFoot', ['foot']], ['messages', '#fidsBoard > .ticker', ['tickerMessages', 'hideTicker', 'langs']]
    ],
    gids: [
      ['logo', '#gateView .g8-r1-logoslot', []], ['clock', '#gateView .g8-r1-timebox', ['langs', 'hideClock']], ['gate', '#gateView .g8-r1-right', []], ['band', '#gateView .g8-r1', []],
      ['aircraft', '#gateView .gad-aircraft-col', ['blocks']], ['media', '#gateView .gad-media-col', ['blocks']], ['map', '#gateView .gad-map-col-v2', ['blocks']],
      ['later', '#gateView .gl-strip', ['langs']], ['message', '#gateView .g8-r3', []], ['background', '#gateBgEmpty, #gateBgArr', ['bg']]
    ],
    bids: [
      ['band', '#baggageView .b5-band', ['corners']], ['columns', '#baggageView .b5-cols', ['customColors', 'corners']], ['belt', '#baggageView .b5-bc, #baggageView .b5-tba', ['corners']],
      ['rows', '#baggageView .b5-page.b5-on .b5-row', ['customColors', 'font', 'langs', 'corners']], ['pager', '#baggageView .b5-strip', ['customColors', 'corners']], ['map', '#baggageView .b5-side', ['corners']],
      ['empty', '#baggageView .b5-empty', ['customColors', 'langs', 'corners']], ['foot', '#ocDesignFoot', ['foot']]
    ]
  };
  function boxOf(list) {
    var l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    Array.prototype.forEach.call(list, function (e) {
      var x = e.getBoundingClientRect(), s = root.getComputedStyle(e);
      if (!x.width || !x.height || s.display === 'none' || s.visibility === 'hidden') return;
      l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom);
    });
    return r > l && b > t ? { x: Math.round(l), y: Math.round(t), w: Math.round(r - l), h: Math.round(b - t) } : null;
  }
  function bottomRect() {
    var ca = boxOf(doc.querySelectorAll('#fidsBoard > .content-area')), tb = boxOf(doc.querySelectorAll('#fidsTable'));
    if (!ca) return null;
    var top = tb ? Math.min(ca.y + ca.h, tb.y + tb.h) : ca.y;
    return { x: ca.x, y: top, w: ca.w, h: ca.y + ca.h - top };
  }
  function partsNow() {
    var out = [];
    PARTS[FAMILY].forEach(function (p) { var r = boxOf(doc.querySelectorAll(p[1])); if (r) out.push({ part: p[0], rect: r, changes: p[2] }); });
    if (FAMILY === 'fids') { var b = bottomRect(); if (b) out.push({ part: 'bottom', rect: b, changes: ['floor', 'floorPics', 'floorVideo', 'floorWhen'], shown: b.h >= 60 }); }
    return out;
  }
  function placesNow() {
    if (FAMILY === 'gids') { var c = boxOf(doc.querySelectorAll('#gateAdCarousel')); return c ? [{ place: 'card', rect: c, used: !!cardMods() }] : []; }
    var el = footEl(), w = root.innerWidth, h, y;
    if (el) { var r = el.getBoundingClientRect(); h = r.height; y = r.top; }
    else {
      h = Math.round(FOOT[FAMILY].medium * unit());
      var under = boxOf(doc.querySelectorAll(FAMILY === 'fids' ? '#fidsBoard > .ticker' : '#baggageView .b5-list'));
      y = (under ? (FAMILY === 'fids' ? under.y : under.y + under.h) : root.innerHeight) - h;
    }
    var list = el || (FAMILY === 'bids' ? doc.querySelector('#baggageView .b5-list') : null), x = 0;
    if (list) { var lr = list.getBoundingClientRect(); x = lr.left; w = lr.width; }
    var used = cells(modulesIn());
    return PLACES.map(function (p, i) {
      return { place: p, rect: { x: Math.round(x + w / 3 * i), y: Math.round(y), w: Math.round(w / 3), h: Math.round(h) }, used: used.some(function (c) { var f = PLACES.indexOf(c.place); return f <= i && f + c.span > i; }) };
    });
  }
  function sayParts() {
    if (!STUDIO) return;
    clearTimeout(partsTimer);
    partsTimer = setTimeout(function () {
      var p = { size: { w: root.innerWidth, h: root.innerHeight }, parts: partsNow(), places: placesNow() }, s = JSON.stringify(p);
      if (s === lastParts) return;
      lastParts = s; post('parts', p);
    }, 60);
  }
  function partAt(x, y) {
    var up = doc.elementsFromPoint(x, y), p = PARTS[FAMILY], i, j;
    for (i = 0; i < p.length; i++) for (j = 0; j < up.length; j++) if (up[j].closest(p[i][1])) return p[i][0];
    if (FAMILY === 'fids') { var b = bottomRect(); if (b && y >= b.y && y <= b.y + b.h) return 'bottom'; }
    return '';
  }
  function onMessage(e) {
    if (!STUDIO || e.source !== root.parent || e.origin !== root.location.origin) return;
    var m = e.data;
    if (!plain(m) || m.type !== MSG || m.v !== 1 || typeof m.action !== 'string') return;
    if (m.action === 'show') {
      rev = typeof m.rev === 'number' ? m.rev : rev + 1;
      var r = m.document === null ? { design: null } : check(FAMILY, m.document);
      if (r.error) { post('refused', { rev: rev, reason: r.error }); return; }
      take(r.design);
      sayApplied();
      if (r.design) settleSoon();
    } else if (m.action === 'dir' && FAMILY === 'fids' && (m.dir === 'dep' || m.dir === 'arr')) {
      try { viewMode = m.dir; mode = m.dir; currentPage = 0; _lastTbodyHtml = ''; render(); } catch (e2) {}
      sayParts();
    } else if (m.action === 'state' && FAMILY === 'gids' && (m.state === 'flight' || m.state === 'empty')) gateState(m.state);
  }
  // the parts move while pictures, fonts and Earth arrive
  function settleSoon() { [300, 900, 2000, 4000].forEach(function (ms) { setTimeout(sayParts, ms); }); }
  // A PREVIEW LIVES AT 10:10 of today at its airport, the hour its clocks show
  // (BoardStrings.DEMO_CLOCK): the whole page, so the times of the flights,
  // their states, the minutes of a countdown and the day look all agree with
  // the clock. Set by fids-core.js as soon as the airports are known (tenTen),
  // and put back to 10:10 each time the example flights are laid again.
  var ahead = 0, realDate = root.Date, zone = '';
  function shifted() {
    var R = realDate;
    function D2(y, mo, d, h, mi, s, ms) {
      var n = arguments.length;
      if (!(this instanceof D2)) return new R(R.now() + ahead).toString();
      if (!n) return new R(R.now() + ahead);
      if (n === 1) return new R(y);
      return new R(y, mo, d === undefined ? 1 : d, h || 0, mi || 0, s || 0, ms || 0);
    }
    D2.prototype = R.prototype; D2.parse = R.parse; D2.UTC = R.UTC;
    D2.now = function () { return R.now() + ahead; };
    return D2;
  }
  function setTenTen() {
    if (!zone) return;
    var now = realDate.now();
    root._fidsBoardIsDemo = true;         // (its clocks ask this: _fidsDemoClockWanted)
    try { var t = BoardStrings.clockNow(new realDate(now), zone).getTime(); if (isFinite(t)) ahead = Math.floor(t / 60000) * 60000 - now; } catch (e) {}
  }
  var AP_ZONES = {};
  function tenTen(airports) {
    if (!STUDIO || zone) return;
    AP_ZONES = airports || {};
    zone = String(((airports || {})[APT] || {}).tz || '');
    if (!zone) return;
    BoardStrings.setDemoClock(true);      // (fids-core.js asks again for itself later)
    root.Date = shifted();
    setTenTen();
  }
  // THE EXAMPLE FLIGHTS OF A PREVIEW (js/studio-examples.js, a file only a
  // preview loads): the airlines, places and gates of the airport, at times that
  // fit ten past ten: one flight just gone, one at its final call, one boarding,
  // one delayed, then the rest of the day on time. The same at every load, and
  // laid again before they run out while a design is being made. The gate of the
  // preview always has a flight that is waiting (its boxes change, the boarding
  // picture has none to change). Never the live flights: see fetchLive.
  var gateEmpty = false, GATE = '', EX = null;
  // from js/studio-examples.js, as it loads: before the board starts
  function examplesIn(api) {
    if (!STUDIO) return;
    EX = api;
    // the Studio asks for gate 1 and means any: the gate of the example flight
    if (FAMILY === 'gids' && GATE === '1') { GATE = EX.of(APT).gate; toGate(); }
  }
  function toGate() {
    var u = new URL(root.location.href);
    u.searchParams.set('gate', GATE);
    root.history.replaceState(null, '', u.pathname + u.search);
  }
  function exampleList(iata) {
    var now = Date.now(), M = 60000, all = EX.of(iata);
    var row = function (f, dep) {
      var city = (typeof CITY !== 'undefined' && CITY[f.far]) || f.far;
      var e = {
        time: f.time, upd: f.revised || null, flight: f.flight, airline: f.airline, gate: f.gate || '\u2014', terminal: '\u2014',
        status: f.status,
        _sortTs: now + f.min * M, _revTs: f.late ? now + (f.min + f.late) * M : null, _flightKey: f.flight, _locIata: f.far,
        _airlineName: (typeof AIRLINE_NAME !== 'undefined' && AIRLINE_NAME[f.airline]) || f.airline, _aircraftCode: f.aircraft
      };
      if (dep) { e.dest = city; e._arrSchedLocal = lands(iata, f.far, e._sortTs); } else { e.origin = city; e._belt = f.belt; }
      return e;
    };
    return { dep: all.dep.map(function (f) { return row(f, true); }), arr: all.arr.map(function (f) { return row(f, false); }) };
  }
  // when an example flight arrives, at the hour of the place, as a feed writes
  // it ('2026-12-20 12:35-05:00'): the way at 850 km/h and 25 minutes more
  function lands(from, to, at) {
    try {
      var a = _placeLatLon(from), b = _placeLatLon(to), z = (AP_ZONES[to] || {}).tz, r = Math.PI / 180;
      if (!a || !b || !z) return '';
      var x = Math.pow(Math.sin((b[0] - a[0]) * r / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin((b[1] - a[1]) * r / 2), 2);
      var ts = at + (Math.round((12742 * Math.asin(Math.sqrt(x)) / 850 * 60 + 25) / 5) * 5) * 60000;
      var local = fidsLocalDateKey(ts, z) + ' ' + BoardStrings.time(new Date(ts), '', z, { clock24: true }), off = Math.round((Date.parse(local.replace(' ', 'T') + ':00Z') - ts) / 60000), m = Math.abs(off);
      return local + (off < 0 ? '-' : '+') + ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2);
    } catch (e) { return ''; }
  }
  function examples() {
    try { LIVE_MODE = false; } catch (e) {}
    var load = root.loadDemo;
    if (typeof load !== 'function') return;
    var build = root.buildDemoFlights;
    root.buildDemoFlights = function (iata) {
      setTenTen();
      return EX ? exampleList(iata) : build.apply(this, arguments);
    };
    // every place at once: its weather is made here (quiet), nobody is asked
    root._fetchBoardWeather = function (codes) { return Promise.all(codes.map(function (c) { return fetchTomorrowWeather(c); })).then(function () { render(); }); };
    root.loadDemo = function () {
      var draw = root.render;
      root.render = function () {};          // drawn once, with the flights below
      try { load.apply(this, arguments); } finally { root.render = draw; }
      try { if (FAMILY === 'gids') gateFlights(); } catch (e) {}
      render();
    };
    setInterval(function () { try { root.loadDemo(); } catch (e) {} }, 600000);
  }
  function gateFlights() {
    if (gateEmpty) { data.dep = []; data.arr = []; return; }
    var all = EX && EX.of(APT), it = all && EX.gateFlight(all.dep, all.airline);
    var next = it && data.dep.filter(function (f) { return f.flight === it.flight; })[0];
    if (!next) return;
    next.gate = GATE;
    data.dep = data.dep.filter(function (f) { return f === next || String(f.gate || '').toUpperCase() !== GATE || f._sortTs > next._sortTs; });
    // the aircraft that came in for it: of the same airline, from the same place
    // where one did
    var came = data.arr.filter(function (f) { return f.airline === next.airline && f._sortTs < next._sortTs - 40 * 60000; });
    var ours = came.filter(function (f) { return f._locIata === next._locIata; })[0] || came[0];
    if (ours) { ours.gate = GATE; ours._aircraftCode = next._aircraftCode; }
  }
  function gateState(s) {
    if (gateEmpty === (s === 'empty')) return;
    gateEmpty = s === 'empty';
    try {
      root.loadDemo();
      root._lastGateKey = ''; dedicatedRenderKey = ''; renderDedicatedScreen();
      setTimeout(function () { backgroundMode(); sayParts(); }, 60);
    } catch (e) {}
    settleSoon();
  }
  // A PREVIEW LOOKS NOTHING UP: no flight, no aircraft, no position, no list of
  // an airport, no hotel, and it writes nothing. Of the server of the boards it
  // may read what the settings of the airport are made of (/api/); every other
  // question is answered here, with none. The weather is an example like the
  // flights.
  function mayAsk(u, how) {
    var x;
    try { x = new URL(typeof u === 'string' ? u : (u && u.url) || String(u), root.location.href); } catch (e) { return false; }
    if (!/^(GET|HEAD)$/i.test((how && how.method) || (u && u.method) || 'GET')) return false;
    // its own files come first: the site can have such an address itself (the
    // try-out of a change), and the Earth and its menu are files of the site
    if (x.origin === root.location.origin) return !/^\/(flights|proxy|adsb|miafids|data\/hotels)(\/|$)/.test(x.pathname);
    return !/\.workers\.dev$/.test(x.hostname) || /^\/api\//.test(x.pathname);
  }
  function quiet() {
    var ask = root.fetch;
    if (typeof ask !== 'function') return;
    root.fetch = function (u, how) {
      var x = null;
      try { x = new URL(typeof u === 'string' ? u : u.url, root.location.href); } catch (e) {}
      var at = x && x.origin === root.location.origin && /^\/wx(current|daily)$/.test(x.pathname) && EX && String(x.searchParams.get('location')).split(',').map(Number);
      if (at) return Promise.resolve(new root.Response(JSON.stringify(EX.weather(at[0], at[1], Date.now())), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (mayAsk(u, how)) return ask.apply(root, arguments);
      return Promise.resolve(new root.Response('{"error":"preview"}', { status: 404, headers: { 'Content-Type': 'application/json' } }));
    };
  }

  // THE MAP OF A GATE, WHEN ITS STREETS ARE NOT THERE. The map box of the board
  // is empty until the map engine and its tiles are in, and stays black without
  // them. Until they are, a still picture stands there: the ground from above
  // (the site's own pictures of the Earth, /earth/v1/), the gate's airport, the
  // place the flight goes to and the line between them.
  // The board draws its gate anew now and then and the picture goes with it:
  // the same one is put back at once, as it was.
  var mapSeen = '', mapTurn = 0, mapPic = null;
  function streets(box) {
    var all = box.querySelectorAll('img.leaflet-tile').length, there = box.querySelectorAll('img.leaflet-tile-loaded').length;
    return there > 0 && there * 2 >= all;
  }
  function mapStill() {
    if (FAMILY !== 'gids') return;
    var box = doc.getElementById('gateMapBox'), at = box && box.parentNode, old = mapPic;
    if (!box || !at) { if (old) old.remove(); return; }
    if (streets(box)) { if (old) old.remove(); return; }
    var w = box.offsetWidth, h = box.offsetHeight, r = root._fidsGateRoute || {}, home = APT, away = '';
    if (w < 40 || h < 40) return;
    try { away = String((_gateCurrentFlight || {})._locIata || '').toUpperCase(); } catch (e) {}
    if (!away && r.org && r.dst) away = String(r.org).toUpperCase() === home ? String(r.dst).toUpperCase() : String(r.org).toUpperCase();
    if (!old) {
      old = mapPic = doc.createElement('canvas'); old.id = 'ocDesignMap'; old.setAttribute('aria-hidden', 'true');
    }
    if (old.parentNode !== at) at.insertBefore(old, box.nextSibling);
    old.style.cssText = 'position:absolute;left:' + box.offsetLeft + 'px;top:' + box.offsetTop + 'px;width:' + w + 'px;height:' + h + 'px;z-index:5;pointer-events:none;border-radius:inherit';
    var key = [w, h, home, away].join();
    if (key === mapSeen) return;
    mapSeen = key;
    mapDraw(old, w, h, home, away);
  }
  function mapDraw(cv, w, h, home, away) {
    var place = function (k) { try { var c = COORDS[k]; return c && isFinite(c[0]) && isFinite(c[1]) ? [Number(c[0]), Number(c[1])] : null; } catch (e) { return null; } };
    var a = place(home), b = away && away !== home ? place(away) : null, turn = ++mapTurn, rad = Math.PI / 180;
    var g = cv.getContext('2d');
    cv.width = w; cv.height = h; cv.removeAttribute('data-ready');
    g.fillStyle = '#12304a'; g.fillRect(0, 0, w, h);
    if (!a) { cv.setAttribute('data-ready', '1'); return; }
    if (b && b[1] - a[1] > 180) b[1] -= 360; else if (b && a[1] - b[1] > 180) b[1] += 360;
    // the line between them, the shortest way over the ground
    var line = [a];
    if (b) {
      var xyz = function (p) { return [Math.cos(p[0] * rad) * Math.cos(p[1] * rad), Math.cos(p[0] * rad) * Math.sin(p[1] * rad), Math.sin(p[0] * rad)]; };
      var A = xyz(a), B = xyz(b), om = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))), i;
      for (i = 1; i <= 60 && om > 1e-6; i++) {
        var s = Math.sin(om * (1 - i / 60)) / Math.sin(om), t = Math.sin(om * i / 60) / Math.sin(om), v = [0, 1, 2].map(function (n) { return s * A[n] + t * B[n]; });
        var lon = Math.atan2(v[1], v[0]) / rad, last = line[line.length - 1][1];
        while (lon - last > 180) lon -= 360; while (lon - last < -180) lon += 360;
        line.push([Math.atan2(v[2], Math.sqrt(v[0] * v[0] + v[1] * v[1])) / rad, lon]);
      }
    }
    var N = Math.max.apply(0, line.map(function (p) { return p[0]; })), S = Math.min.apply(0, line.map(function (p) { return p[0]; }));
    var E = Math.max.apply(0, line.map(function (p) { return p[1]; })), W = Math.min.apply(0, line.map(function (p) { return p[1]; }));
    var mid = [(N + S) / 2, (E + W) / 2], wide = Math.max(.35, Math.cos(mid[0] * rad));
    // pixels for a degree of latitude: the whole line, with room for its names,
    // never so near that the picture turns to blocks, never past the two poles
    var k = Math.max(h / 170, Math.min(44, b ? Math.min(w * .64 / Math.max(.01, (E - W) * wide), h * .62 / Math.max(.01, N - S)) : 30));
    mid[0] = Math.max(-88 + h / k / 2, Math.min(88 - h / k / 2, mid[0]));
    var X = function (lo) { return w / 2 + (lo - mid[1]) * k * wide; }, Y = function (la) { return h / 2 - (la - mid[0]) * k; };
    var month = new Date().getMonth() + 1, layer = 'day-' + (month < 10 ? '0' : '') + month, step = k >= 14 ? 30 : 60, dir = step === 30 ? 't32/' : 't16/';
    var la, lo, need = [];
    for (la = -90; la < 90; la += step) for (lo = Math.floor((mid[1] - w / 2 / k / wide) / step) * step; X(lo) < w; lo += step) {
      if (Y(la) < 0 || Y(la + step) > h) continue;
      var west = ((lo + 180) % 360 + 360) % 360 - 180;
      need.push([X(lo), Y(la + step), step * k * wide, step * k, '/earth/v1/' + dir + layer + '/' + la + '_' + west + '.jpg']);
    }
    var top = function () {
      if (turn !== mapTurn) return;
      g.strokeStyle = 'rgba(4,16,32,.55)'; g.lineWidth = 6; g.lineJoin = g.lineCap = 'round';
      [0, 1].forEach(function (n) {
        if (n) { g.strokeStyle = '#ffffff'; g.lineWidth = 2.5; }
        g.beginPath(); line.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](X(p[1]), Y(p[0])); }); if (line.length > 1) g.stroke();
      });
      var size = Math.max(18, Math.round(Math.min(w, h) * .055)), low = !b || a[0] < b[0];
      [[a, home, '#60a5fa', low], b ? [b, away, '#ef4444', !low] : null].forEach(function (p) {
        if (!p) return;
        var x = X(p[0][1]), y = Y(p[0][0]), name = typeof _dispIata === 'function' ? String(_dispIata(p[1])) : p[1];
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, size * .42, 0, 7); g.fill();
        g.fillStyle = p[2]; g.beginPath(); g.arc(x, y, size * .28, 0, 7); g.fill();
        g.font = '700 ' + size + 'px ' + (getComputedStyle(doc.body).fontFamily || 'sans-serif');
        var tw = g.measureText(name).width + size * .8, th = size * 1.4, ty = p[3] ? y + size * .75 : y - size * .75 - th, tx = Math.max(6, Math.min(w - tw - 6, x - tw / 2));
        g.fillStyle = 'rgba(4,16,32,.78)'; g.fillRect(tx, ty, tw, th);
        g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, tx + tw / 2, ty + th / 2 + size * .05);
      });
    };
    var left = need.length;
    top();
    need.forEach(function (n) {
      var im = new root.Image();
      im.onload = im.onerror = function (e) {
        if (turn !== mapTurn) return;
        if (e.type === 'load') g.drawImage(im, Math.floor(n[0]), Math.floor(n[1]), Math.ceil(n[2]) + 1, Math.ceil(n[3]) + 1);
        if (--left === 0) { top(); cv.setAttribute('data-ready', '1'); }
      };
      im.src = n[4];
    });
  }

  function studioStart() {
    quiet();
    // the example flights, beside this file and of its stamp, before the board;
    // of the address of this file only the number of the stamp is taken over
    var stamp = Number((/[?&]v=(\d+)/.exec((doc.currentScript || {}).src || '') || [])[1]) || 0;
    try { doc.write('<script src="js/studio-examples.js?v=' + stamp + '"><\/script>'); } catch (e) {}
    // the board reads its address as it starts: the example flights, one gate
    // that stays, no line to follow and no design of its own to fetch
    try {
      var u = new URL(root.location.href);
      u.searchParams.set('mode', 'demo'); u.searchParams.set('gatecycle', '0');
      u.searchParams.delete('screen');
      if (FAMILY === 'gids') { GATE = (u.searchParams.get('gate') || '1').toUpperCase(); u.searchParams.set('gate', GATE); }
      root.history.replaceState(null, '', u.pathname + u.search);
    } catch (e) {}
    // a clean browser: nothing this one keeps changes the picture, and the
    // preview keeps nothing in it
    try {
      var mem = [{}, {}], proto = root.Storage.prototype, at = function (s) { return mem[s === root.sessionStorage ? 1 : 0]; };
      proto.getItem = function (k) { var m = at(this); return has(m, String(k)) ? m[String(k)] : null; };
      proto.setItem = function (k, v) { at(this)[String(k)] = String(v); };
      proto.removeItem = function (k) { delete at(this)[String(k)]; };
      proto.clear = function () { mem[this === root.sessionStorage ? 1 : 0] = {}; };
    } catch (e) {}
    // nothing plays by itself, but the video at the bottom of a design (without sound)
    try { realPlay = root.HTMLMediaElement.prototype.play; root.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); }; } catch (e) {}
    doc.addEventListener('play', function (e) { if (film.v && e.target === film.v) return; try { e.target.pause(); } catch (x) {} }, true);
    // a click names a part; it never reaches the board
    ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu', 'keydown', 'keyup', 'submit'].forEach(function (n) {
      root.addEventListener(n, function (e) {
        e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
        // the three keys of the Studio, pressed while its picture has the focus
        if (n === 'keydown') {
          var k = String(e.key || ''), low = k.toLowerCase(), mod = (e.metaKey || e.ctrlKey) && !e.altKey;
          if (k === 'Escape') { if (!e.repeat) post('key', { key: k }); }
          else if (mod && low === 'z') post('key', { key: e.shiftKey ? 'redo' : 'undo' });
          else if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && low === 'y') post('key', { key: 'redo' });
        }
        if (n !== 'click') return;
        var cell = e.target && e.target.closest ? e.target.closest('.oc-d-cell') : null;
        post('click', { part: partAt(e.clientX, e.clientY), place: cell ? cell.getAttribute('data-place') || 'card' : '', module: cell ? cell.getAttribute('data-id') || '' : '', x: Math.round(e.clientX), y: Math.round(e.clientY) });
      }, { capture: true, passive: false });
    });
    root.addEventListener('message', onMessage);
    root.addEventListener('resize', sayParts);
    var st = doc.createElement('style');
    st.textContent = '#ocAdminLogin,#fidsBuildTag,#mbarHotzone,.ctrl,.ap-panel,#fidsFeedNotice{display:none !important}html,body,body *{cursor:default !important}';
    doc.head.appendChild(st);
    root.addEventListener('fids:ready', function () {
      // no reload of any kind in a preview
      ['_fidsReloadNow', '_fidsReloadInView', '_fidsReloadWhenHidden', '_fidsReloadGo'].forEach(function (n) { root[n] = function () { return 'none'; }; });
      // the departures stay up until the Studio asks for the arrivals
      if (FAMILY === 'fids') { try { viewMode = 'dep'; mode = 'dep'; currentPage = 0; render(); } catch (e) {} }
      // the light behind the logo is measured now, not at the next of its turns
      // (it would be seen to move), and again whenever what stands beside it
      // changes: with the letters in, and in other languages (the record of the
      // airport, which names them, can come after the board is ready)
      var light = function () { try { _fidsBannerBand(); } catch (e) {} };
      light(); try { doc.fonts.ready.then(light); doc.fonts.addEventListener('loadingdone', light); } catch (e) {}
      try { BoardStrings.onLangs(function () { setTimeout(light, 0); }); } catch (e) {}
      post('ready', { family: FAMILY, airport: APT, changes: KEYS[FAMILY].slice(1), colours: COLOURS[FAMILY] || [], places: FAMILY === 'gids' ? ['card'] : PLACES.slice(), modules: TYPES.slice() });
      sayApplied(); settleSoon();
    });
  }

  // ── THE LOOK OF WHAT IS ADDED ────────────────────────────────────────────
  function css() {
    if (doc.getElementById('ocDesignCss')) return;
    var s = doc.createElement('style');
    s.id = 'ocDesignCss';
    s.textContent = [
      '#fidsBoard > .content-area > #ocDesignFloor{position:absolute;left:0;right:0;bottom:0;height:0;z-index:-1;pointer-events:none;overflow:hidden;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 72px);mask-image:linear-gradient(to bottom,transparent 0,#000 72px)}',
      '#ocDesignFloor img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity 1.6s ease}',
      '#ocDesignFloor img.on{opacity:1}',
      '#ocDesignFoot{flex:none;box-sizing:border-box;width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--oc-d-ground);border-top:1px solid rgba(255,255,255,.16);overflow:hidden;position:relative;z-index:2}',
      // under the list of the belt sign, in the room its margin keeps, with
      // the corners of the cards around it
      'html[data-oc-design-foot] #baggageView .b5 .b5-list{position:relative;margin-bottom:calc(var(--oc-d-foot) + 8 * var(--u))}',
      '#ocDesignFoot.oc-d-bids{position:absolute;left:0;right:0;top:calc(100% + 8 * var(--u));border:0;border-radius:calc(14 * var(--u))}',
      '.oc-d-cell{position:relative;min-width:0;min-height:0;overflow:hidden}',
      '#ocDesignFoot .oc-d-cell + .oc-d-cell:not(.oc-d-fill)::before{content:"";position:absolute;left:0;top:22%;bottom:22%;width:1px;background:rgba(255,255,255,.18)}',
      '.oc-d-pic{position:absolute;display:block;object-position:center}',
      '#ocDesignFoot .oc-d-contain{inset:10% 4%;width:92%;height:80%;object-fit:contain}',
      '.oc-d-cover{inset:0;width:100%;height:100%;object-fit:cover}',
      '.oc-d-words,.oc-d-clock{position:absolute;inset:8% 4.5%;display:flex;flex-direction:column;justify-content:center;font-weight:650;line-height:1.14;text-wrap:balance}',
      '.oc-d-words .bs-h{display:block}',
      '.oc-d-words[data-way="line"],.oc-d-clock[data-way="clock-side"]{flex-direction:row;align-items:center;justify-content:center;white-space:nowrap;text-wrap:nowrap}',
      '.oc-d-cell[style*="text-align:left"] :is([data-way="line"],[data-way="clock-side"]){justify-content:flex-start}',
      '.oc-d-cell[style*="text-align:right"] :is([data-way="line"],[data-way="clock-side"]){justify-content:flex-end}',
      '.oc-d-words[data-way="line"] .oc-d-bar{display:inline;margin:0 .42em;opacity:.55;font-weight:300}',
      '.oc-d-words[data-way="stack"] .oc-d-bar{display:none}',
      '.oc-d-clock{white-space:nowrap;text-wrap:nowrap;font-variant-numeric:tabular-nums}',
      '.oc-d-time{display:block;font-weight:700;line-height:1.05;letter-spacing:-.01em}',
      // (--oc-d-min: the smallest a date may be, set by fit)
      '.oc-d-date{display:block;font-size:max(' + DATE + 'em,var(--oc-d-min,0px));font-weight:520;margin-top:.18em;opacity:.92}',
      '.oc-d-clock:is([data-way="clock-two"],[data-way="clock-side"]) .fx-unit{display:block}',
      '.oc-d-clock:is([data-way="clock-two"],[data-way="clock-side"]) .fx-brk{display:none}',
      '.oc-d-clock[data-way="clock-side"] .oc-d-date{margin:0 0 0 1em;text-align:start}',
      '.oc-d-card{position:absolute;inset:0;display:flex;flex-direction:column;overflow:hidden}',
      '.oc-d-card .oc-d-cell{flex:1 1 0}',
      '.oc-d-card .oc-d-is-image{flex:2.2 1 0}',
      '.oc-d-card .oc-d-contain{inset:5%;width:90%;height:90%;object-fit:contain}',
      '.oc-d-card .oc-d-contain.oc-d-photo,#ocDesignFoot .oc-d-contain.oc-d-photo{inset:0;width:100%;height:100%}',
      '.oc-d-card .oc-d-words,.oc-d-card .oc-d-clock{inset:7% 6%}',
      // v24289 — WHAT A DESIGN LEAVES OUT (lookPaint). The gate column on the
      // departures only: on the arrivals the same cells hold the belt.
      'html[data-oc-design-hide~="gate"] body[data-fids-mode="dep"] #fidsTable :is(col.col-gate,th.col-gate,td.td-gate){display:none!important}',
      // (the id is heavier than the silk band, which shows the date again with its own !important)
      'html[data-oc-design-hide~="date"] #fidsBanner #clockDate{display:none!important}',
      'html[data-oc-design-hide~="ticker"] #fidsBoard > .ticker{display:none!important}',
      // the gate clock: heavier than the boarding takeover, which shows the clock again with twelve ids (display-overrides.css v23211)
      'html[data-oc-design-hide~="clock"]:not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_):not(#_) #gateView .g8-r1-timebox{display:none!important}',
      // SQUARE CORNERS: the boxes only; discs, dots and pills stay round
      'html[data-oc-design-corners="square"] #fidsBanner,html[data-oc-design-corners="square"] #fidsBanner :is(.fids-banner-time-block,.fids-airport-pill,.fids-banner-board){border-radius:0!important}',
      // the round ends of the bar of column titles are a clip (display-overrides.css), its shadow kept
      'html[data-oc-design-corners="square"]:not(#_) #fidsTable thead th:is(:first-child,:last-child){clip-path:inset(0 0 -12px 0)!important}',
      'html[data-oc-design-corners="square"] #fidsTable .gate-changed-badge{border-radius:0!important}',
      'html[data-oc-design-corners="square"] #baggageView .b5 :is(.b5-clockwx,.b5-cols,.b5-row,.b5-chip:not(.b5-sdisc),.b5-tba,.b5-strip,.b5-empty,.b5-mapbox,.b5-krow,.b5-schem){border-radius:0!important}',
      'html[data-oc-design-corners="square"] #ocDesignFoot.oc-d-bids{border-radius:0}'
    ].join('\n');
    doc.head.appendChild(s);
  }

  // ── STARTING ─────────────────────────────────────────────────────────────
  var ON = !!doc && (STUDIO || TV || MAIN);
  if (ON) {
    if (STUDIO) studioStart();
    else if (TV) fromKept();
    else {
      // the board of the airport of the address, as this browser last saw it
      ID = APT ? mainKept(APT) : '';
      if (ID) fromKept();
      root.addEventListener('fids-airport-config-ready', recordIn);
    }
    root.addEventListener('DOMContentLoaded', function () {
      ready = true;
      // (the board of an airport with no design of its own keeps its gate deck as it is)
      if (!MAIN || D) deckWrap();
      if (STUDIO) {
        examples(); setInterval(mapStill, 400);
        // a box of the map that has just been made has its picture before it is seen
        if (FAMILY === 'gids') new root.MutationObserver(function () { var box = doc.getElementById('gateMapBox'); if (box && !streets(box) && !box.parentNode.querySelector('#ocDesignMap')) mapStill(); }).observe(doc.body, { childList: true, subtree: true });
      }
      if (!STUDIO) { ask(); setInterval(ask, ASK_MS); }
      // the clock of the strip and of the card: written when its words change
      setInterval(function () {
        if (!D) { filmLast = null; return; }
        // a video at the bottom begins or ends with its days, at midnight at the airport
        if (FAMILY === 'fids' && D.changes.floor === 'video') { var on = filmOn(); if (filmLast !== null && on !== filmLast) apply(); filmLast = on; } else filmLast = null;
        D.modules.forEach(function (m) {
          if (m.type !== 'clock') return;
          Array.prototype.forEach.call(doc.querySelectorAll('.oc-d-clock'), function (c) {
            if (c.parentNode.getAttribute('data-id') !== m.id) return;
            var h = clockHtml(m), was = c._h;
            if (was === h) return;
            c._h = h;
            if (was === undefined) return;
            c.innerHTML = h;              // a longer time or date is measured again
            if (FAMILY === 'gids') cardFit(doc.getElementById('gateAdCarousel')); else footFit();
          });
        });
      }, 1000);
    });
    // a page nobody looks at plays no video
    doc.addEventListener('visibilitychange', function () { if (!film.v) return; if (doc.hidden) film.v.pause(); else filmPlay(); });
    var sized = null;
    root.addEventListener('resize', function () { clearTimeout(sized); sized = setTimeout(function () {
      // A window or a tablet turned over the width of a phone (small): the
      // design comes on or goes off, so the board is drawn again, whole (its
      // colours, letters, languages, band and bottom). TVs never do this,
      // visitors of the website do.
      var over = booted && small() !== drawnSmall;
      if (over) { drawnSmall = small(); if (D) apply(); }
      // made wider than a phone: the design of the airport is read, or asked
      // whether it is still that version (nothing is asked on a phone)
      if (MAIN && ID && (over || !version)) ask();
      if (!D) return;
      if (FAMILY === 'gids') { var e = doc.getElementById('gateAdCarousel'); if (e) cardFit(e); } else footPaint();
      floorPlace();
    }, 200); });
    try { if (root.BoardStrings) root.BoardStrings.onLangs(function () { if (D) setTimeout(function () { footPaint(); }, 0); }); } catch (e) {}
  }

  root.boardDesign = {
    on: ON, studio: STUDIO, main: MAIN,
    // the design on this board, and its airport (the board of the airport follows the one on screen)
    get id() { return ID; }, get airport() { return APT; },
    cfg: cfg, langs: langsOf, blocks: blocks, examples: examplesIn, bg: bg, band: band, inks: inks, rowArt: rowArt, footEl: footEl, applied: applied, tenTen: tenTen,
    check: check, within: within, dayIn: dayIn, parts: partsNow, places: placesNow, notes: function () { return notes.slice(); }, changes: function (f) { return KEYS[f || FAMILY].slice(1); }
  };
})(window);
