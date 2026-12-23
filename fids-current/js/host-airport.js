/* ───────────────────────────────────────────────────────────────────────────
 * AN AIRPORT'S CODE AS PASSENGERS SEE IT  (v23937)
 *
 * Montréal Saint-Hubert is YHU to IATA, ICAO (CYHU), the feeds, FR24 and every
 * table in this codebase, and MET (Montréal Métropolitain) on every surface a
 * passenger reads. Its own terminal and Moncton's airport both print MET, so
 * a board that printed YHU beside them disagreed with the airport about its
 * own name.
 *
 * THIS IS THE ONE TABLE. It lives here because this file is the first script
 * every board (fids, gids, bids) and the companion app load, so even the
 * boot splash, which runs before fids-core.js exists, reads the same answer.
 * Every lookup (coordinates, weather, feeds, FR24, gate files, emblem maps)
 * keeps the real code; only the letters printed for people change.
 *
 *   fidsDisplayIata('YHU') -> 'MET'   any other code comes back unchanged
 *   fidsRealIata('MET')    -> 'YHU'   for reading our own labels back in
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  var DISPLAY = { YHU: 'MET' };
  function up(code) { return String(code == null ? '' : code).toUpperCase().trim(); }
  try {
    window.FIDS_DISPLAY_IATA = DISPLAY;
    window.fidsDisplayIata = function (code) {
      return Object.prototype.hasOwnProperty.call(DISPLAY, up(code)) ? DISPLAY[up(code)] : code;
    };
    window.fidsRealIata = function (code) {
      var c = up(code);
      for (var k in DISPLAY) {
        if (Object.prototype.hasOwnProperty.call(DISPLAY, k) && DISPLAY[k] === c) return k;
      }
      return code;
    };
  } catch (e) {}
})();

/* ───────────────────────────────────────────────────────────────────────────
 * HOST → AIRPORT  (v23803)
 *
 * yqm.orionconnected.com shows Moncton. yhz.orionconnected.ca shows Halifax.
 *
 * Every board already resolves its airport the same way:
 *
 *     ?ap=  ||  sessionStorage.fids_airport  ||  'YQM'
 *
 * so this fills in the MIDDLE and changes nothing else. ?ap= still wins, which
 * is not an accident: the screen registry re-assigns a display by navigating to
 * an explicit ?ap=, and a hostname that outranked it would drag a re-assigned
 * screen back to whatever airport its address happens to be named after.
 *
 * Runs before anything reads the airport, which is why it is a separate file
 * loaded first rather than a line inside fids-core.js.
 *
 * THE TRAP THIS EXISTS TO AVOID: 'fids', 'app', 'api' and 'www' are all three
 * or four letters, so a naive parser reads fids.orionconnected.com as an
 * airport called FIDS and shows an empty board on the main site. Labels that
 * are ours are listed below and are never airports.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  // Our own hostnames. Anything here is a site, not an airport.
  var RESERVED = [
    'fids', 'www', 'api', 'app', 'apps', 'menu', 'admin', 'studio', 'tour',
    'screen', 'screens', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'cdn', 'assets',
    'static', 'media', 'img', 'dev', 'test', 'stage', 'staging', 'beta', 'demo',
    'proxy', 'edge', 'ns', 'mx', 'vpn', 'git', 'docs', 'blog', 'shop', 'go'
  ];

  // The zones we own. A subdomain of anything else is not ours to interpret.
  var ZONES = ['.orionconnected.com', '.orionconnected.ca', '.orionconnected.app'];

  function hostAirport(hostname) {
    var host = String(hostname || '').toLowerCase().split(':')[0];
    if (!host) return '';
    var zone = '';
    for (var i = 0; i < ZONES.length; i++) {
      if (host.length > ZONES[i].length && host.slice(-ZONES[i].length) === ZONES[i]) {
        zone = ZONES[i];
        break;
      }
    }
    if (!zone) return '';                       // localhost, a preview URL, anything else
    var label = host.slice(0, host.length - zone.length);
    // Only a single label. yqm.gate2.orionconnected.com is not an airport, and
    // Universal SSL does not cover a second level anyway, so it could not be
    // reached over https even if it were.
    if (label.indexOf('.') !== -1) return '';
    if (RESERVED.indexOf(label) !== -1) return '';
    if (!/^[a-z0-9]{3,4}$/.test(label)) return '';
    // v24144 — the letters passengers see read back as the real code, so
    // met.orionconnected.com is Saint-Hubert (YHU), not an empty board for an
    // airport called MET. The address a board is SENT to uses the real code
    // (yhu.orionconnected.com), which needs no mapping at all.
    var code = label.toUpperCase();
    try {
      if (typeof window.fidsRealIata === 'function') code = String(window.fidsRealIata(code) || code).toUpperCase();
    } catch (e) {}
    return code;
  }

  try {
    var code = hostAirport(window.location.hostname);
    if (code) {
      // Only as the DEFAULT. An explicit ?ap= is the caller saying what they
      // want, and it must keep winning.
      try { sessionStorage.setItem('fids_airport', code); } catch (e) {}
      // The ADDRESS is the request. A board reached this way must not quietly
      // become a tour of other airports when this one has no feed — the URL
      // would say one airport and the screen would show another. Read by the
      // dead-board rescue in fids-core.js.
      window.__ocFromHost = code;
    }
    // Exposed so a board, a test or the console can ask the same question
    // rather than re-implementing the parse — which is how the studio's copy
    // came to read fids.orionconnected.com as an airport.
    window.fidsHostAirport = hostAirport;
  } catch (e) {}
})();


/* ───────────────────────────────────────────────────────────────────────────
 * EVERY BOARD LIVES ON ITS AIRPORT ADDRESS  (v24144, strict since v24145)
 *
 *   fids.orionconnected.com/fids?ap=YYG&mode=live
 *     -> https://yyg.orionconnected.com/fids?mode=live
 *
 * .com AND .ca ARE THE BOARDS. A board page (/fids, /gids, /bids, with or
 * without .html) is shown on <code>.<zone> and nowhere else:
 *   · on fids.<zone>, www.<zone> and the apex, a board goes to the address of
 *     its airport: the ?ap= it carries, or with no ?ap= the airport the board
 *     would fall back to (this tab's airport, else YQM);
 *   · on an airport address, an ?ap= naming another airport goes to that
 *     airport's address; met.<zone> goes to yhu.<zone> (one airport, one
 *     address, one copy of its settings);
 *   · the path loses .html and any trailing slash (the host does that with a
 *     redirect of its own, which would be a second hop), and every other
 *     parameter and the hash come along untouched;
 *   · an address is made from a three-letter code only. A four-letter ?ap=
 *     (an ICAO code such as CYQM or KJFK) makes no address: no table that
 *     maps it is loaded this early, so the page stays where it is and the
 *     board resolves the code, as it always has.
 *
 * .app IS THE PHONE APP ONLY. On orionconnected.app, fids.orionconnected.app
 * and <code>.orionconnected.app, "/" and every board page show /app on the
 * same host, carrying ap (from the query or the address), screen, gate and
 * belt, the four things app.html reads. Desktop or phone. The two kinds of
 * page that are never moved on .com and .ca stay boards on .app as well: a
 * registered screen and the stream, yt and compact kiosks (below).
 *
 * NEVER MOVED, because moving would break them:
 *   · a framed page (the rotator stream frames, the tour, Studio previews):
 *     a frame belongs to its parent, on its parent origin;
 *   · a preview or local host (workers.dev, localhost, an IP): not ours;
 *   · a registered screen (?screen=<six-character registry id>): screen.html
 *     keeps the id in this origin storage and a forgotten screen goes back to
 *     /screen.html here. ?screen=gate or ?screen=baggage is a sub-screen of a
 *     board, not a registry id, and moves like any board link;
 *   · an admin signed in on this origin (fids_token): sign-in is per origin,
 *     so an admin on fids.<zone> stays on fids.<zone>;
 *   · the stream, yt and compact kiosk layouts, which keep their settings in
 *     this origin storage.
 * A registered screen and a kiosk are pinned: the link helper answers them
 * with a relative link, so choosing another airport or a gate inside one
 * stays on its origin too.
 *
 * PHONES ON .com AND .ca ARE ASKED, EVERY ARRIVAL. A phone that arrives at a
 * board from anywhere but another of our board pages in this tab is asked
 * board or app; nothing remembered across visits decides any more. The tab
 * remembers, per origin, that a board was shown (sessionStorage oc_board_tab),
 * so a tap inside a board (a row, a gate, the menu) is never asked again.
 * Leaving the origin, the answer travels as nomobile=1 (fidsBoardUrl adds it,
 * and so does a move). Only nomobile=1 is that answer, here and in the
 * viewport script of each board: any other value is not. A kiosk is never
 * asked and never takes the tab memory for an answer. The question is asked on the address the board belongs
 * to, in the same hop as the move, so a move never asks twice and never
 * skips the question a fresh arrival is owed.
 *
 * Everything here is pure and exported (tests/strict-addresses.test.js):
 *   fidsAirportAddress(loc, ctx, hostAirport, realIata)  the board address
 *   fidsAppAddress(loc, hostAirport, realIata)           the .app mapping
 *   fidsArrival(loc, ctx, hostAirport, realIata)         both, plus the phone
 *   fidsBoardUrlFor(code, page, params, env, ...)        the link builder
 *   fidsBoardUrl(code, page, params)                     the same, for this page
 * It cannot loop: an address it sends a board to is that board address, and
 * an airport address never moves to itself.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var ZONES = ['orionconnected.com', 'orionconnected.ca', 'orionconnected.app'];
  var APP_ZONE = 'orionconnected.app';
  // Board sites that are not an airport: the apex, fids. and www.
  var SITE_LABELS = ['', 'fids', 'www'];
  var RESERVED = [
    'fids', 'www', 'api', 'app', 'apps', 'menu', 'admin', 'studio', 'tour',
    'screen', 'screens', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'cdn', 'assets',
    'static', 'media', 'img', 'dev', 'test', 'stage', 'staging', 'beta', 'demo',
    'proxy', 'edge', 'ns', 'mx', 'vpn', 'git', 'docs', 'blog', 'shop', 'go'
  ];
  var BOARD_PATH = /^\/(fids|gids|bids)(\.html)?\/?$/;
  // The air traffic screen (traffic.html) moves to the address of its airport
  // like a board, but it is no board: no phone question, no tab memory, and
  // nothing of it on .app.
  var TRAFFIC_PATH = /^\/(traffic)(\.html)?\/?$/;
  // The screen registry id, exactly as fids-core.js (_fidsScreenId) reads it.
  var REGISTRY_ID = /^[A-HJ-NP-Z2-9]{6}$/;
  var KIOSK_KEYS = ['stream', 'yt', 'compact'];
  // The same three keys, read off the raw query exactly as the viewport
  // script of fids, gids and bids reads them (tests hold the two together).
  var KIOSK = /[?&](stream|yt|compact)([=&]|$)/;
  // The board answer of a phone. Only this exact pair counts, everywhere.
  var NO_MOBILE = /[?&]nomobile=1(&|$)/;
  // What app.html reads from its address.
  var APP_KEYS = ['ap', 'screen', 'gate', 'belt'];

  function dec(s) {
    try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); }
  }
  function parts(search) {
    var raw = String(search || '').replace(/^\?/, '');
    var out = [];
    if (!raw) return out;
    var bits = raw.split('&');
    for (var i = 0; i < bits.length; i++) {
      if (!bits[i]) continue;
      var eq = bits[i].indexOf('=');
      out.push({ raw: bits[i], key: dec(eq < 0 ? bits[i] : bits[i].slice(0, eq)), val: eq < 0 ? '' : dec(bits[i].slice(eq + 1)) });
    }
    return out;
  }
  /** { zone, label } for a host of ours ('' label for the apex), else null. */
  function zoneOf(hostname) {
    var host = String(hostname || '').toLowerCase().split(':')[0];
    if (!host) return null;
    for (var i = 0; i < ZONES.length; i++) {
      var z = ZONES[i];
      if (host === z) return { zone: z, label: '' };
      if (host.length > z.length + 1 && host.slice(-(z.length + 1)) === '.' + z) {
        var label = host.slice(0, host.length - z.length - 1);
        if (label.indexOf('.') !== -1) return null;   // two labels: not an address of ours
        return { zone: z, label: label };
      }
    }
    return null;
  }
  /** The real airport code for a value, or '' when it cannot be one. */
  function codeOf(v, realIata) {
    var c = String(v == null ? '' : v).trim().toUpperCase();
    try { if (c && typeof realIata === 'function') c = String(realIata(c) || c).toUpperCase(); } catch (e) {}
    if (!/^[A-Z]{3,4}$/.test(c) || RESERVED.indexOf(c.toLowerCase()) !== -1) return '';
    return c;
  }
  function pageOf(pathname) {
    var m = BOARD_PATH.exec(String(pathname || ''));
    return m ? m[1] : '';
  }
  /** A page that moves to the address of its airport: a board, or the air traffic screen. */
  function movePageOf(pathname) {
    return pageOf(pathname) || (TRAFFIC_PATH.test(String(pathname || '')) ? 'traffic' : '');
  }
  function hostCode(z, hostAirport) {
    if (!z || SITE_LABELS.indexOf(z.label) !== -1) return '';
    try { return typeof hostAirport === 'function' ? String(hostAirport(z.label + '.' + z.zone) || '') : ''; } catch (e) { return ''; }
  }

  /**
   * The address this board page belongs on, or '' to stay (.com and .ca).
   *   loc: { hostname, pathname, search, hash }   (window.location will do)
   *   ctx: { framed, admin, fallback, carry, demo }
   *     framed    the page is inside a frame
   *     admin     an admin sign-in is held on this origin
   *     fallback  the airport the board shows with no ?ap= (this tab, else YQM)
   *     carry     add nomobile=1: a phone already in a board, leaving the origin
   *     demo      this tab chose the demo (sessionStorage fids_mode): add
   *               mode=demo when the address names no mode, since the tab
   *               memory stays behind on this origin
   */
  function airportAddress(loc, ctx, hostAirport, realIata) {
    ctx = ctx || {};
    if (!loc || ctx.framed || ctx.admin) return '';
    var z = zoneOf(loc.hostname);
    if (!z || z.zone === APP_ZONE) return '';
    var page = movePageOf(loc.pathname);
    if (!page) return '';
    var here = '';
    if (SITE_LABELS.indexOf(z.label) === -1) {
      if (RESERVED.indexOf(z.label) !== -1) return '';
      here = hostCode(z, hostAirport);
      if (!here) return '';                       // not a code: not an address of ours
    }
    var q = parts(loc.search);
    var ap = null, keep = [], hasNoMobile = false, hasMode = false;
    for (var j = 0; j < q.length; j++) {
      var k = q[j].key;
      if (KIOSK_KEYS.indexOf(k) !== -1) return '';
      if (k === 'mode') hasMode = true;
      if (k === 'screen' && REGISTRY_ID.test(q[j].val)) return '';
      if (k === 'ap') { if (ap === null) ap = q[j].val; continue; }
      if (k === 'nomobile' && q[j].val === '1') hasNoMobile = true;
      keep.push(q[j].raw);
    }
    var code;
    if (ap !== null && String(ap).trim() !== '') {
      code = codeOf(ap, realIata);
      if (!code) return '';                       // a code the board cannot show: leave it be
      if (code.length !== 3) return '';           // ICAO: no address is made, the board resolves it
    } else if (here) {
      code = here;
    } else {
      code = codeOf(ctx.fallback, realIata);
      if (!code || code.length !== 3) return '';
    }
    if (here && code === here && z.label === code.toLowerCase()) return '';
    if (ctx.demo && !hasMode) keep.push('mode=demo');
    if (ctx.carry && !hasNoMobile) keep.push('nomobile=1');
    return 'https://' + code.toLowerCase() + '.' + z.zone + '/' + page
      + (keep.length ? '?' + keep.join('&') : '') + (loc.hash || '');
  }

  /** On .app: "/" and every board page go to /app on the same host, else ''. */
  function appAddress(loc, hostAirport, realIata) {
    if (!loc) return '';
    var z = zoneOf(loc.hostname);
    if (!z || z.zone !== APP_ZONE) return '';
    var path = String(loc.pathname || '/');
    var page = pageOf(path);
    if (!page && path !== '/' && path !== '/index.html') return '';
    var q = parts(loc.search);
    if (page) {
      // A board page that is pinned to its origin stays a board, here as on
      // .com and .ca. "/" is the opener and is always the app.
      for (var p = 0; p < q.length; p++) {
        if (KIOSK_KEYS.indexOf(q[p].key) !== -1) return '';
        if (q[p].key === 'screen' && REGISTRY_ID.test(q[p].val)) return '';
      }
    }
    var seen = {}, out = [], ap = '';
    for (var j = 0; j < q.length; j++) {
      var k = q[j].key;
      if (APP_KEYS.indexOf(k) === -1 || seen[k]) continue;
      if (k === 'ap') {
        var c = codeOf(q[j].val, realIata);
        if (!c) continue;
        seen.ap = true; ap = c;
        continue;
      }
      if (k === 'screen' && REGISTRY_ID.test(q[j].val)) continue;
      seen[k] = true;
      out.push(q[j].raw);
    }
    if (!ap) ap = hostCode(z, hostAirport);
    if (!seen.screen && page === 'gids') out.push('screen=gate');
    if (!seen.screen && page === 'bids') out.push('screen=baggage');
    if (ap) out.unshift('ap=' + ap);
    return '/app' + (out.length ? '?' + out.join('&') : '') + (loc.hash || '');
  }

  /**
   * One decision for a page that has just loaded: where it goes, if anywhere.
   *   ctx: { framed, admin, fallback, demo, phone, inBoard }
   *     phone     a phone user agent (the same test the hand-off always used)
   *     inBoard   this tab has shown a board on this origin (oc_board_tab)
   * Returns { to, mark, phoneBoard }:
   *   to          the address to replace this page with, or ''
   *   mark        this is a board page that stays: remember it for the tab
   *   phoneBoard  a phone showing the wall board (it chose it, or is in one)
   */
  function arrival(loc, ctx, hostAirport, realIata) {
    ctx = ctx || {};
    var none = { to: '', mark: false, phoneBoard: false };
    if (!loc || ctx.framed) return none;
    var app = appAddress(loc, hostAirport, realIata);
    if (app) return { to: app, mark: false, phoneBoard: false };
    var z = zoneOf(loc.hostname);
    if (z && z.zone === APP_ZONE) return none;    // anything else on .app is left alone
    var page = pageOf(loc.pathname);
    if (!page) {
      // the air traffic screen: to the address of its airport, and nothing else
      if (movePageOf(loc.pathname) !== 'traffic') return none;
      return { to: airportAddress(loc, { admin: ctx.admin, fallback: ctx.fallback, demo: ctx.demo }, hostAirport, realIata), mark: false, phoneBoard: false };
    }
    var search = String(loc.search || '');
    // The same reading as the viewport script of the page: nomobile=1 is the
    // board answer wherever it is; the tab memory is one too, except on a
    // kiosk and except when ?mobile=ask asks again. A kiosk is never asked.
    var kiosk = KIOSK.test(search);
    var noMobile = NO_MOBILE.test(search);
    var askAgain = /[?&]mobile=ask(&|$)/.test(search);
    var phone = !!ctx.phone;
    var phoneBoard = phone && (noMobile || (!kiosk && !!ctx.inBoard && !askAgain));
    var to = airportAddress(loc, { admin: ctx.admin, fallback: ctx.fallback, demo: ctx.demo, carry: phoneBoard && !noMobile }, hostAirport, realIata);
    if (phone && !kiosk && !phoneBoard) {
      // A fresh arrival: the question, on the address the board belongs to.
      // The opener takes the board link in ?next= (a board page on its own
      // origin) and lands either answer there.
      var origin = '', rest = String(loc.pathname).replace(/\/$/, '') + search, hash = loc.hash || '', code = '';
      if (to) {
        var cut = to.indexOf('/', 8);
        origin = to.slice(0, cut);
        rest = to.slice(cut);
        code = origin.replace(/^https:\/\//, '').split('.')[0].toUpperCase();
      } else {
        var ap0 = null, qp = parts(search);
        for (var i = 0; i < qp.length; i++) if (qp[i].key === 'ap') { ap0 = qp[i].val; break; }
        code = codeOf(ap0, realIata) || hostCode(z, hostAirport);
      }
      var h = rest.indexOf('#');
      if (h >= 0) rest = rest.slice(0, h);
      rest = rest.replace(/([?&])mobile=ask(&|$)/, function (m, a, b) { return b ? a : ''; }).replace(/[?&]$/, '');
      return { to: origin + '/?' + (code ? 'ap=' + code + '&' : '') + 'next=' + encodeURIComponent(rest) + hash, mark: false, phoneBoard: false };
    }
    return { to: to, mark: !to, phoneBoard: phoneBoard };
  }

  /**
   * The link to a board page of an airport, from a page on `env`:
   *   https://<code>.<zone>/<page>?<params>   on .com and .ca (and .com from .app)
   *   <page>.html?ap=<code>&<params>          where a page cannot leave its origin:
   *     a preview or local host, a frame, an admin signed in here, a pinned
   *     page (a registered screen, a kiosk), no code, or a code that makes no
   *     address (four letters).
   *   params: an object, a URLSearchParams or a query string; ap is ignored.
   *   env: { hostname, pathname, framed, admin, pinned, phoneBoard, demo }
   * To another origin, the memory of the tab travels in the link: a phone
   * showing the board takes nomobile=1, so the tap is not taken for a fresh
   * arrival there, and a tab in the demo takes mode=demo when the link names
   * no mode, so another airport opens in the demo too.
   */
  function boardUrlFor(code, page, params, env, realIata) {
    env = env || {};
    var p = movePageOf('/' + String(page || '').replace(/^\//, '')) || 'fids';
    var c = codeOf(code, realIata);
    var q = [];
    try {
      if (typeof params === 'string') {
        var ps = parts(params);
        for (var i = 0; i < ps.length; i++) if (ps[i].key !== 'ap') q.push(ps[i].raw);
      } else if (params && typeof params.forEach === 'function' && typeof params.get === 'function') {
        params.forEach(function (v, k) { if (k !== 'ap') q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); });
      } else if (params) {
        for (var k in params) {
          if (!Object.prototype.hasOwnProperty.call(params, k) || k === 'ap') continue;
          var v = params[k];
          if (v === undefined || v === null || v === false || v === '') continue;
          q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v === true ? '1' : String(v)));
        }
      }
    } catch (e) {}
    var z = zoneOf(env.hostname);
    if (!z || !c || c.length !== 3 || env.framed || env.admin || env.pinned) {
      return p + '.html' + ((c || q.length) ? '?' : '') + (c ? 'ap=' + c : '') + (c && q.length ? '&' : '') + q.join('&');
    }
    var zone = z.zone === APP_ZONE ? 'orionconnected.com' : z.zone;
    var host = c.toLowerCase() + '.' + zone;
    var away = host !== String(env.hostname || '').toLowerCase().split(':')[0];
    var joined = q.join('&');
    if (away && env.demo && !/(^|&)mode(=|&|$)/.test(joined)) q.push('mode=demo');
    if (away && env.phoneBoard && !/(^|&)nomobile=1(&|$)/.test(joined)) q.push('nomobile=1');
    return 'https://' + host + '/' + p + (q.length ? '?' + q.join('&') : '');
  }

  try {
    window.fidsAirportAddress = airportAddress;
    window.fidsAppAddress = appAddress;
    window.fidsArrival = arrival;
    window.fidsBoardUrlFor = boardUrlFor;
  } catch (e) {}

  function framedNow() {
    try { return window.top !== window.self; } catch (e) { return true; }
  }
  // v24200 — a token whose own expiry has passed is no session: on a public
  // screen it stayed in storage and kept the screen from its address. This
  // runs in the head, before fids-core.js, which then drops such a copy for
  // good (_fidsSignedInSync). A token this cannot read still counts here.
  function liveToken(tok) {
    if (!tok) return false;
    try {
      var p = JSON.parse(window.atob(String(tok).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (p && typeof p.exp === 'number' && Date.now() / 1000 > p.exp) return false;
    } catch (e) { /* unreadable: counted, as before */ }
    return true;
  }
  function adminNow() {
    var l = null, s = null;
    try { l = window.localStorage.getItem('fids_token'); } catch (e) {}
    try { s = window.sessionStorage.getItem('fids_token'); } catch (e) {}
    return liveToken(l) || liveToken(s);
  }
  /** This page is a registered screen or a kiosk: it keeps its origin. */
  function pinnedNow() {
    try {
      var q = parts(window.location.search);
      for (var i = 0; i < q.length; i++) {
        if (KIOSK_KEYS.indexOf(q[i].key) !== -1) return true;
        if (q[i].key === 'screen' && REGISTRY_ID.test(q[i].val)) return true;
      }
    } catch (e) {}
    return false;
  }
  /** This tab shows the demo: the address says so, or with no mode there, the tab does. */
  function demoNow() {
    try {
      var q = parts(window.location.search);
      for (var i = 0; i < q.length; i++) if (q[i].key === 'mode' && q[i].val) return q[i].val === 'demo';
      return window.sessionStorage.getItem('fids_mode') === 'demo';
    } catch (e) { return false; }
  }
  /**
   * The last check before a page is replaced: the destination, read as a URL,
   * is this origin or an https address on one of our zones. Every address
   * built above already is; this holds whatever a later change builds.
   */
  function ownAddress(to) {
    try {
      var u = new URL(String(to), window.location.href);
      if (u.origin === new URL(window.location.href).origin) return true;
      return u.protocol === 'https:' && !!zoneOf(u.hostname);
    } catch (e) { return false; }
  }
  try {
    window.fidsBoardUrl = function (code, page, params) {
      return boardUrlFor(code, page, params, {
        hostname: window.location.hostname, pathname: window.location.pathname,
        framed: framedNow(), admin: adminNow(), pinned: pinnedNow(),
        phoneBoard: window.__ocPhoneBoard === true, demo: demoNow()
      }, window.fidsRealIata);
    };
  } catch (e) {}

  try {
    var ua = String((window.navigator && window.navigator.userAgent) || '');
    var fallback = '', inBoard = false, demo = false;
    try { fallback = window.sessionStorage.getItem('fids_airport') || ''; } catch (e) {}
    try { demo = window.sessionStorage.getItem('fids_mode') === 'demo'; } catch (e) {}
    try { inBoard = window.sessionStorage.getItem('oc_board_tab') === '1'; } catch (e) {}
    var r = arrival(window.location, {
      framed: framedNow(),
      admin: adminNow(),
      fallback: fallback || 'YQM',
      demo: demo,
      // the same phone test as the opener and the hand-off: bare Android is a television
      phone: /iPhone|iPod|iPad|Windows Phone/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua)),
      inBoard: inBoard
    }, window.fidsHostAirport, window.fidsRealIata);
    // The decision is made here, in the head, for every page that loads this
    // file; the hand-off in fids-core.js stands down when it sees it.
    window.__ocArrival = r;
    if (r.phoneBoard) window.__ocPhoneBoard = true;
    if (r.mark) { try { window.sessionStorage.setItem('oc_board_tab', '1'); } catch (e) {} }
    if (r.to && r.to !== String(window.location.href) && ownAddress(r.to)) {
      window.__ocAddressMove = r.to;
      window.location.replace(r.to);
    }
  } catch (e) {}
})();

/* ───────────────────────────────────────────────────────────────────────────
 * A PAIRED TV'S OWN CHOICES  (v24231)
 *
 * A TV paired through the Screens list carries its code in its address
 * (?screen=<six characters>), with its airport, board and gate or belt. Its
 * other choices are on its line in the Screens list too, and the server
 * sends them with the screen's record (GET /api/screens/<code>, `choices`):
 *   langs   one or two board languages, the first the main one
 *   view    dep or arr: departures only or arrivals only (fids)
 *   turned  up (upright, the TV turns its own picture), 90 (the picture
 *           turned right, clockwise), 270 (turned left)
 *   blocks  { aircraft, media, map }: the gate screen blocks on or off (gids);
 *           v24246, with `order` (the three, left to right) when the line
 *           has one, the usual order too (it outranks the browser order)
 *   bg      v24246 — { mode: photo | airline | custom, pics }: the background
 *           of a gate screen (gids), pics the library pictures of custom.
 *           v24285: airline is read as photo (it drew nothing at an empty gate)
 *   bagSize v24246 — small, medium or large: the rows of a baggage board
 *           (bids). Not offered by the settings page yet: the belt sign of
 *           today does not follow a size.
 *   flights v24285 — which flights a departures and arrivals board (fids)
 *           shows: { terminal }, { airline } or { region } (dom, trans,
 *           intl, dom,trans), read as fids-core.js reads ?terminal=,
 *           ?airline= and ?region= in the address, which win
 *
 * An air traffic TV (traffic.html, v24285) follows how it stands (turned)
 * and nothing else.
 *
 * Some of them decide the page before anything is drawn (a turned screen is
 * laid out in the head, before layout), so the last choices read are kept in
 * this browser (localStorage oc_screen_choices, with the code they belong to)
 * and every board reads them from here as it starts. fids-core.js asks the
 * server again as the board starts and with the screen's own 30-second check
 * (_fidsScreenChoicesTake), keeps the new answer here, and reloads the page
 * when what it shows would change.
 *
 * THEY OUTRANK what this browser keeps for the old menu (the saved languages,
 * the gate blocks), and never the address: ?langs= / ?lang=, ?mode=dep|arr,
 * ?rot= / ?orient= written in an address still decide on that page (the
 * stream screens are set up that way). ?rot=0 is the address saying "as the
 * TV reports itself". A page in a frame, or with no code, has no choices.
 *
 * No words here: languages are kept as the two letters sent and matched
 * against the store's list where they are used (BoardStrings.resolveLangs).
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  var KEY = 'oc_screen_choices';
  var REGISTRY_ID = /^[A-HJ-NP-Z2-9]{6}$/;
  var TWO_LETTERS = /^[a-z]{2}$/;
  var VIEWS = ['dep', 'arr'];
  var TURNS = ['up', '90', '270'];
  var BLOCKS = ['aircraft', 'media', 'map'];
  var BG_MODES = ['photo', 'airline', 'custom'];
  var BG_PIC = /^[A-Za-z0-9-]{1,64}$/;
  var BG_PICS_MAX = 12;
  var BAG_SIZES = ['small', 'medium', 'large'];
  var REGIONS = ['dom', 'trans', 'intl', 'dom,trans'];
  var TERMINAL = /^[A-Z0-9]{1,3}$/;
  var AIRLINE = /^[A-Z0-9]{2,3}$/;

  function query() {
    try { return new URLSearchParams(window.location.search); } catch (e) { return null; }
  }
  function framed() {
    try { return window.top !== window.self; } catch (e) { return true; }
  }
  /** The code of this paired TV, or '' (no code, or a page in a frame). */
  function screenId() {
    if (framed()) return '';
    var q = query();
    var v = q ? (q.get('screen') || '') : '';
    return REGISTRY_ID.test(v) ? v : '';
  }
  /** fids, gids, bids or traffic (v24285): the board this page is. */
  function boardPage() {
    try {
      var m = /^\/(fids|gids|bids|traffic)(\.html)?\/?$/.exec(String(window.location.pathname || ''));
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }
  /** Only what a board reads, from whatever was kept or sent. */
  function clean(raw) {
    var c = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var out = {};
    if (Array.isArray(c.langs)) {
      var l = [];
      for (var i = 0; i < c.langs.length && l.length < 2; i++) {
        var v = String(c.langs[i] == null ? '' : c.langs[i]);
        if (TWO_LETTERS.test(v) && l.indexOf(v) === -1) l.push(v);
      }
      if (l.length) out.langs = l;
    }
    if (VIEWS.indexOf(c.view) !== -1) out.view = c.view;
    if (TURNS.indexOf(c.turned) !== -1) out.turned = c.turned;
    if (c.blocks && typeof c.blocks === 'object') {
      var b = {}, on = 0;
      for (var k = 0; k < BLOCKS.length; k++) {
        b[BLOCKS[k]] = c.blocks[BLOCKS[k]] !== false;
        if (b[BLOCKS[k]]) on++;
      }
      // v24246 — the order, left to right: known blocks once each, the rest
      // after them in the usual order. One on the line is kept, the usual
      // order too (it outranks the order this browser keeps); a list naming
      // no known block is no order
      if (Array.isArray(c.blocks.order)) {
        var o = [];
        for (var n = 0; n < c.blocks.order.length; n++) {
          var w = c.blocks.order[n];
          if (BLOCKS.indexOf(w) !== -1 && o.indexOf(w) === -1) o.push(w);
        }
        if (o.length) {
          for (var r = 0; r < BLOCKS.length; r++) if (o.indexOf(BLOCKS[r]) === -1) o.push(BLOCKS[r]);
          b.order = o;
        }
      }
      // all three on with no order is the usual; none on is never a board
      if (on && (on < BLOCKS.length || b.order)) out.blocks = b;
    }
    // v24246 — the background of a gate TV; custom needs its pictures
    if (c.bg && typeof c.bg === 'object' && BG_MODES.indexOf(c.bg.mode) !== -1) {
      // v24285 - airline scenes drew a plain dark background at a gate with
      // no flight: a TV that still has them on its line shows the city photo
      if (c.bg.mode !== 'custom') out.bg = { mode: c.bg.mode === 'airline' ? 'photo' : c.bg.mode };
      else if (Array.isArray(c.bg.pics)) {
        var pics = [];
        for (var q = 0; q < c.bg.pics.length && pics.length < BG_PICS_MAX; q++) {
          var id = c.bg.pics[q];
          if (typeof id === 'string' && BG_PIC.test(id) && pics.indexOf(id) === -1) pics.push(id);
        }
        if (pics.length) out.bg = { mode: 'custom', pics: pics };
      }
    }
    if (BAG_SIZES.indexOf(c.bagSize) !== -1) out.bagSize = c.bagSize;
    // v24285 — one terminal, one airline or one kind of flight
    if (c.flights && typeof c.flights === 'object' && !Array.isArray(c.flights)) {
      var f = c.flights;
      var t = typeof f.terminal === 'string' ? f.terminal.toUpperCase() : '';
      var a = typeof f.airline === 'string' ? f.airline.toUpperCase() : '';
      if (TERMINAL.test(t)) out.flights = { terminal: t };
      else if (AIRLINE.test(a)) out.flights = { airline: a };
      else if (REGIONS.indexOf(f.region) !== -1) out.flights = { region: f.region };
    }
    return out;
  }
  /** The choices kept in this browser for this TV. */
  function stored() {
    var id = screenId();
    if (!id) return {};
    try {
      var s = JSON.parse(window.localStorage.getItem(KEY) || 'null');
      if (!s || s.id !== id) return {};
      return clean(s.choices);
    } catch (e) { return {}; }
  }
  /** The choices the address of this page decides itself. */
  function pinned() {
    var q = query(), out = {};
    if (!q) return out;
    if (q.get('langs') || q.get('lang')) out.langs = true;
    var m = q.get('mode');
    if (m === 'dep' || m === 'arr') out.view = true;
    if (q.get('rot') || q.get('orient')) out.turned = true;
    if (q.get('terminal') || q.get('term') || q.get('airline') || q.get('al') || q.get('region')) out.flights = true;
    return out;
  }
  /** What this page follows of `choices` (the kept ones when none are given):
   *  the ones its address leaves open, and only those its board has. */
  function effective(choices) {
    var c = choices ? clean(choices) : stored(), pin = pinned(), page = boardPage(), out = {};
    if (!page) return out;
    // v24285 — the planes map of an air traffic TV follows how it stands only
    if (page === 'traffic') {
      if (c.turned && !pin.turned) out.turned = c.turned;
      return out;
    }
    if (c.langs && !pin.langs) out.langs = c.langs;
    if (c.view && !pin.view && page === 'fids') out.view = c.view;
    if (c.turned && !pin.turned) out.turned = c.turned;
    if (c.blocks && page === 'gids') out.blocks = c.blocks;
    if (c.bg && page === 'gids') out.bg = c.bg;
    if (c.bagSize && page === 'bids') out.bagSize = c.bagSize;
    if (c.flights && !pin.flights && page === 'fids') out.flights = c.flights;
    return out;
  }
  // What this page follows from the moment it starts; a change reloads it.
  var atStart = effective();
  /** Keeps the choices the server sent for this TV. True when they stuck. */
  function keep(choices) {
    var id = screenId();
    if (!id) return false;
    var c = clean(choices);
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ id: id, choices: c, at: Date.now() }));
      return JSON.stringify(stored()) === JSON.stringify(c);
    } catch (e) { return false; }
  }
  function same(a, b) { return JSON.stringify(a || {}) === JSON.stringify(b || {}); }

  try {
    window.fidsScreenChoices = {
      id: screenId,
      clean: clean,
      stored: stored,
      effective: effective,
      keep: keep,
      same: same,
      /** What the page started with. */
      atStart: function () { return atStart; },
      /** The TV's languages, as text for the store's resolver ('' when none). */
      langs: function () { return atStart.langs ? atStart.langs.join(',') : ''; },
      /** dep, arr, or '' (the board's own: the two take turns). */
      view: function () { return atStart.view || ''; },
      /** up, 90, 270, or '' (as the TV reports itself). */
      turned: function () { return atStart.turned || ''; },
      /** { aircraft, media, map } on or off, or null (the board's own).
       *  v24246 — with `order` when the TV has its own order. */
      blocks: function () {
        if (!atStart.blocks) return null;
        var b = { aircraft: atStart.blocks.aircraft, media: atStart.blocks.media, map: atStart.blocks.map };
        if (atStart.blocks.order) b.order = atStart.blocks.order.slice();
        return b;
      },
      /** v24246 — { mode, pics } (pics with custom only), or null (as the TV has it). */
      bg: function () {
        if (!atStart.bg) return null;
        var g = { mode: atStart.bg.mode };
        if (atStart.bg.pics) g.pics = atStart.bg.pics.slice();
        return g;
      },
      /** v24246 — small, medium, large, or '' (as the TV has it). */
      bagSize: function () { return atStart.bagSize || ''; },
      /** v24285 — { terminal }, { airline } or { region }, or null (all flights). */
      flights: function () {
        if (!atStart.flights) return null;
        var f = {};
        for (var k in atStart.flights) f[k] = atStart.flights[k];
        return f;
      }
    };
  } catch (e) {}
})();
