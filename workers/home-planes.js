// ═══════════════════════════════════════════════════════════════════════════
// THE HOME RECEIVER'S PLANES MAP: acadiecentre.orionconnected.com
// (adsb.orionconnected.com, its first address, shows the same map)
//
// The ADS-B receiver on the home PC (stream-server/home-pc/receiver/) hears
// the planes around it. A small program on the same PC
// (stream-server/home-pc/rx-push/) keeps only each plane's own direct ADS-B
// position and a few fields, and pushes that list here. This module stores it
// in the private R2 bucket (binding FIDS_PRIVATE) and serves a map of it.
//
// The map is NOT secret: no login and no token, anyone who has the address
// may look. It is simply linked from nowhere, and every answer asks search
// engines not to index it (X-Robots-Tag). It is English only: it is not a
// passenger page, and it lives outside fids-current/. The page itself is
// uploaded by the PC (rx/page.html), so it never sits in the public site.
//
//   acadiecentre.orionconnected.com and adsb.orionconnected.com only:
//     GET|HEAD /          rx/page.html, the map (no-store, noindex, a CSP
//                         that allows this origin and nothing else)
//     GET|HEAD /now.json  rx/now.json, the latest list (no-store, noindex);
//                         when there is one, also notes that somebody is
//                         watching (rx/watch, written at most once a minute
//                         per isolate)
//     /mapcdn/*, /tiles/osm/*, /fonts/bricolage/*, /favicon.ico
//                         the site, as on any host: what the page needs
//     GET|HEAD /me        the page a private link opens (/me#k=<key>): it
//                         hands the key, from the part of the address that
//                         never leaves the browser, to POST /me
//     POST     /me        a key that is the private link's sets the cookie
//                         __Host-rxme (HttpOnly, Secure, SameSite=Strict, a
//                         year) and goes on to /; any other key: 403, and the
//                         cookie already there is left alone (an old link
//                         opened again, or another site posting here, never
//                         clears it); a post from another site: 403
//     anything else       a 404 (no-store, noindex), the site's pages
//                         included. A browser grants a location to a whole
//                         address, so once a viewer allows one for the map's
//                         Near me, any page served at that address could read
//                         it with no prompt, and the board pages load scripts
//                         from other hosts. The site's pages that are static
//                         files never reach this Worker (wrangler.jsonc runs
//                         it first for /, /credits and /credits/ only), so
//                         fids-current/_headers gives every one of them on
//                         these hosts Permissions-Policy: geolocation=().
//
//   any host (the PC uses the Worker's workers.dev name, because the
//   orionconnected.com zone challenges clients that are not browsers):
//     POST   /rx/push     the list, JSON, at most 256 KB -> rx/now.json; the
//                         reply {"pace": 3} asks for one every 3 s while
//                         somebody watched in the last 3 minutes, else 30 s;
//                         a Moncton departure heard climbing away, or an
//                         airline plane coming in to land there, also
//                         updates rx/takeoffs.json (TAKEOFFS, at the end)
//     PUT    /rx/page     the page, at most 512 KB -> rx/page.html
//     DELETE /rx/page     the takedown: the page, the list and the takeoff
//                         notes (rx/takeoffs.json) are deleted
//     PUT    /rx/viewer  the SHA-256 of a new private link's key -> rx/viewer
//                         (the link made before stops working)
//     DELETE /rx/viewer   no private link any more
//   Each needs Authorization: Bearer <push key>. Only the key's SHA-256 is
//   here. A wrong or missing key, another method or another /rx/ path gets
//   exactly what an unknown path gets: on any other host this module answers
//   null and the request goes on through the Worker as if the route did not
//   exist; on the map's hosts it is the 404 above.
//
//   every host but the map's:
//     GET|HEAD /traffic/<IATA>  the planes near that airport, for the boards'
//                         air traffic screen (rxTraffic, below)
//     GET|HEAD /traffic/<IATA>/takeoffs  the departures heard taking off in
//                         the last 4 hours: callsign, destination and time
//                         only, for the departures board (rxTakeoffs, at the
//                         end)
//
// THE PRIVATE VIEW. With the cookie of the private link (above),
// /now.json carries two more fields: me (true) and, while the PC sends it,
// unplaced: the planes heard with no position, each with a rough radius from
// Moncton airport. Without the cookie, or with one that is not the private
// link's, the answer is the public list and nothing else. The private list
// is stored apart (rx/near.json), never in rx/now.json: the air traffic
// screen and every other viewer read only that one. The PC sends it only
// while the Worker says the private view is open (rx/watch-me, "me" in the
// push answer), and the Worker keeps it only then.
//
// ROUTES. An airline flight in the list may carry rt (where it comes from
// and where it is going, two airport codes) and the list then carries
// airports (the city and place of each code used): the PC works them out
// from the Moncton board and the VRS standing data (rx-push README,
// "Routes"). They are stored and served as sent, for the map; the air
// traffic screen (rxTraffic) builds its own fields and never carries them.
//
// THE TAKEOFF NOTES (v24216). The one thing kept from the list besides the
// list itself, rx/takeoffs.json (TAKEOFFS, at the end), which holds three
// things and nothing else:
//   - the notes: for a Moncton departure heard climbing away, its callsign,
//     its destination (from the PC's board route) and its takeoff time; kept
//     30 hours, at most 200, and the only part ever served (the last 4
//     hours, /traffic/<IATA>/takeoffs);
//   - the candidates: a callsign and the time it was first heard climbing out
//     low; kept at most 30 minutes, never served;
//   - the arrival marks: a callsign and the time it was last heard coming in
//     to land; kept 60 minutes, never served.
// No address, position, height, registration, owner or signal strength is
// kept, nor where the receiver is: every distance is measured from the
// airport reference point, never from the receiver.
//
// Nothing here asks anyone upstream: no flight provider, no proxy route.
// Changing the key: stream-server/home-pc/rx-push/README.md.
// ═══════════════════════════════════════════════════════════════════════════

// The map's addresses: the first is the one to share; the second was the
// first address and keeps working, so a link already sent still opens.
export const RX_HOSTS = ['acadiecentre.orionconnected.com', 'adsb.orionconnected.com'];
export const RX_HOST = RX_HOSTS[0];
export const RX_PUSH_SHA256 = '2bfdb52a84cdc8ab09aa45678873b3164b5f817ebc497ffa3aa9493fc558b7c5';

const RX_PAGE_KEY = 'rx/page.html';
export const RX_NOW_KEY = 'rx/now.json';
const RX_WATCH_KEY = 'rx/watch';
// The air traffic screen notes itself in its own key, so it never hides the
// map: the map asks for the fast pace and must keep it while both are open.
const RX_WATCH_TRAFFIC_KEY = 'rx/watch-traffic';
// The private view: the planes heard with no position (rx/near.json),
// the SHA-256 of the private link's key (rx/viewer), and the note that the
// private view is open (rx/watch-me). None of it is ever in rx/now.json.
const RX_NEAR_KEY = 'rx/near.json';
const RX_VIEWER_KEY = 'rx/viewer';
const RX_WATCH_ME_KEY = 'rx/watch-me';
// __Host-: a browser takes it only from this very host, Secure and Path=/,
// so no other orionconnected.com address can set one in its way.
const RX_ME_COOKIE = '__Host-rxme';
const RX_ME_MAX_AGE_S = 365 * 24 * 3600;
const RX_NEAR_SKEW_S = 60;       // the private list goes with the public list it came with
const RX_UNPLACED_MAX = 100;
const RX_VIEWER_CACHE_MS = 60 * 1000;
const RX_HEX64 = /^[0-9a-f]{64}$/;
const RX_PUSH_MAX = 256 * 1024;
const RX_PAGE_MAX = 512 * 1024;
const RX_WATCHED_MS = 180 * 1000;
const RX_MARK_EVERY_MS = 60 * 1000;
const RX_PACE_WATCHED = 3;
const RX_PACE_IDLE = 30;
// A board's air traffic screen is watching (rx/watch-traffic written by
// rxTraffic, below) and the map is not: one push every 5 s is enough there.
const RX_PACE_TRAFFIC = 5;

const RX_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
// The page a private link opens posts one form to its own address.
const RX_ME_CSP = RX_CSP.replace("form-action 'none'", "form-action 'self'");
const RX_PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': RX_CSP,
  'X-Content-Type-Options': 'nosniff',
};
const RX_DATA_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};
// The takedown state (no page, no list), a bucket that cannot answer, and
// every path of the map's hosts that is not the map's.
const RX_MISSING_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};
// What the map page loads from the site, on its own address (and nothing else
// of the site is served there).
const RX_SITE_PREFIXES = ['/mapcdn/', '/tiles/osm/', '/fonts/bricolage/'];
const RX_SITE_FILES = ['/favicon.ico'];

// When this isolate last wrote rx/watch, and rx/watch-me.
let rxMarkedAt = -Infinity;
let rxMeMarkedAt = -Infinity;
// The private link's SHA-256 as this isolate last read it ({ at, hex }).
let rxViewerSeen = null;

// The page a private link opens: https://<map>/me#k=<key>. The key is in the
// part of the address after #, which the browser never sends; this page moves
// it into a form posted to /me (so it is in no address any server logs), and
// takes it out of the address bar and the history first.
const RX_ME_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<title>Planes over Moncton</title>
<style>
html, body { margin: 0; min-height: 100%; background: #0a0f15; color: #e4ebf2; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 34ch; margin: 18vh auto 0; padding: 0 20px; }
a { color: #7fd3ff; }
</style>
</head>
<body>
<main>
<p id="m">Opening your private view of the map…</p>
<form id="f" method="post" action="/me" hidden><input type="hidden" name="k" value=""></form>
<noscript><p>This link needs JavaScript. <a href="/">Open the map</a></p></noscript>
</main>
<script>
(() => {
  const m = /^#k=([0-9a-f]{64})$/.exec(location.hash);
  history.replaceState(null, '', '/me');
  if (!m) {
    document.getElementById('m').innerHTML = 'This link is not complete: copy the whole of it. <a href="/">Open the map</a>';
    return;
  }
  const f = document.getElementById('f');
  f.elements.k.value = m[1];
  f.submit();
})();
</script>
</body>
</html>
`;
const RX_ME_HEADERS = Object.assign({}, RX_PAGE_HEADERS, { 'Content-Security-Policy': RX_ME_CSP });
const RX_ME_ANSWER = (text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><meta name="color-scheme" content="dark"><title>Planes over Moncton</title><style>html, body { margin: 0; background: #0a0f15; color: #e4ebf2; font: 16px/1.5 system-ui, -apple-system, sans-serif; } main { max-width: 34ch; margin: 18vh auto 0; padding: 0 20px; } a { color: #7fd3ff; }</style></head><body><main><p>${text} <a href="/">Open the map</a></p></main></body></html>`;

// The route. Returns a Response, or null for a request that is not this
// module's (the Worker then answers it as it always did).
export async function homePlanes(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const host = String(url.hostname || '').toLowerCase().replace(/\.$/, '');
  const mapHost = RX_HOSTS.includes(host);
  if (path.startsWith('/rx/')) {
    const res = await rxPush(request, path, env);
    return res || (mapHost ? rxNotFound(request) : null);
  }
  if (!mapHost) {
    const up = RX_TAKEOFFS_PATH.exec(path);
    if (up) return rxTakeoffs(request, env, up[1]);
    const t = RX_TRAFFIC_PATH.exec(path);
    return t ? rxTraffic(request, url, env, ctx, t[1]) : null;
  }
  if (RX_SITE_FILES.includes(path) || RX_SITE_PREFIXES.some((p) => path.startsWith(p))) return null;
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (read && path === '/') return rxServe(request, env, RX_PAGE_KEY, RX_PAGE_HEADERS);
  if (read && path === '/now.json') {
    // The cookie of the private link: its list too. A cookie that is not the
    // link's (a newer link replaced it) is cleared; with no answer from the
    // storage it is kept, and the public list is served.
    const key = rxMeCookie(request);
    const me = key ? await rxViewerOk(env, key) : null;
    const res = me === true ? await rxServeMe(request, env) : await rxServe(request, env, RX_NOW_KEY, RX_DATA_HEADERS);
    // Only a list that was served is somebody watching: with no list (taken
    // down, or not sent yet) nothing is written and no pace is sped up.
    if (res.status === 200) {
      const marking = rxMarkWatch(env, ctx);
      if (marking) await marking;
      if (me === true) {
        const markingMe = rxMarkMe(env, ctx);
        if (markingMe) await markingMe;
      }
    }
    if (me === false) res.headers.append('Set-Cookie', rxMeCookieLine(''));
    return res;
  }
  if (path === '/me') return rxMe(request, env);
  return rxNotFound(request);
}

// On the map's hosts, any path that is not the map's.
function rxNotFound(request) {
  return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: RX_MISSING_HEADERS });
}

async function rxServe(request, env, key, headers) {
  const head = request.method === 'HEAD';
  const bucket = env && env.FIDS_PRIVATE;
  try {
    const obj = bucket ? await (head ? bucket.head(key) : bucket.get(key)) : null;
    if (!obj) return new Response(head ? null : 'Not found', { status: 404, headers: RX_MISSING_HEADERS });
    return new Response(head ? null : obj.body, { status: 200, headers });
  } catch (e) {
    return new Response(head ? null : 'Unavailable', { status: 503, headers: RX_MISSING_HEADERS });
  }
}

// Somebody has the map open: the next push is told to come every 3 s. At most
// one write a minute per isolate, after the answer when the runtime allows it.
function rxMarkWatch(env, ctx) {
  const bucket = env && env.FIDS_PRIVATE;
  const now = Date.now();
  if (!bucket || now - rxMarkedAt < RX_MARK_EVERY_MS) return null;
  rxMarkedAt = now;
  const write = Promise.resolve()
    .then(() => bucket.put(RX_WATCH_KEY, new Date(now).toISOString()))
    .catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(write);
    return null;
  }
  return write;
}

// The private view is open: the PC is told to send the planes heard with no
// position. At most one write a minute per isolate, as above.
function rxMarkMe(env, ctx) {
  const bucket = env && env.FIDS_PRIVATE;
  const now = Date.now();
  if (!bucket || now - rxMeMarkedAt < RX_MARK_EVERY_MS) return null;
  rxMeMarkedAt = now;
  const write = Promise.resolve()
    .then(() => bucket.put(RX_WATCH_ME_KEY, new Date(now).toISOString()))
    .catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(write);
    return null;
  }
  return write;
}

// The key in the cookie __Host-rxme, or ''.
function rxMeCookie(request) {
  const m = /(?:^|;\s*)__Host-rxme=([0-9a-f]{64})(?:\s*;|\s*$)/.exec(request.headers.get('Cookie') || '');
  return m ? m[1] : '';
}

// The Set-Cookie line: the key for a year, or '' to clear it.
function rxMeCookieLine(key) {
  return RX_ME_COOKIE + '=' + key + '; Max-Age=' + (key ? RX_ME_MAX_AGE_S : 0) + '; Path=/; Secure; HttpOnly; SameSite=Strict';
}

// true: the key is the private link's. false: it is not, or there is no
// private link. null: the storage did not answer. A match is remembered a
// minute; anything else is read again, so a new link works at once.
async function rxViewerOk(env, key) {
  const bucket = env && env.FIDS_PRIVATE;
  if (!RX_HEX64.test(key)) return false;
  if (!bucket) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  let hex = '';
  for (const b of digest) hex += (b < 16 ? '0' : '') + b.toString(16);
  const same = (want) => {
    if (!RX_HEX64.test(want)) return false;
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= hex.charCodeAt(i) ^ want.charCodeAt(i);
    return diff === 0;
  };
  const now = Date.now();
  if (rxViewerSeen && now - rxViewerSeen.at < RX_VIEWER_CACHE_MS && same(rxViewerSeen.hex)) return true;
  let want = '';
  try {
    const obj = await bucket.get(RX_VIEWER_KEY);
    if (obj) want = (typeof obj.text === 'function' ? await obj.text() : await new Response(obj.body).text()).trim();
  } catch (e) {
    return null;
  }
  rxViewerSeen = { at: now, hex: want };
  return same(want);
}

// The public list with the private one: me, and unplaced when the PC sent it
// with this very list.
async function rxServeMe(request, env) {
  const head = request.method === 'HEAD';
  const bucket = env.FIDS_PRIVATE;
  const textOf = async (obj) => (typeof obj.text === 'function' ? obj.text() : new Response(obj.body).text());
  try {
    const [nowObj, nearObj] = await Promise.all([bucket.get(RX_NOW_KEY), bucket.get(RX_NEAR_KEY)]);
    if (!nowObj) return new Response(head ? null : 'Not found', { status: 404, headers: RX_MISSING_HEADERS });
    const snap = JSON.parse(await textOf(nowObj));
    let near = null;
    if (nearObj) {
      try { near = JSON.parse(await textOf(nearObj)); } catch (e) { near = null; }
    }
    snap.me = true;
    if (near && typeof near.now === 'number' && typeof snap.now === 'number'
      && Math.abs(near.now - snap.now) <= RX_NEAR_SKEW_S && Array.isArray(near.unplaced)) {
      snap.unplaced = near.unplaced;
    }
    return new Response(head ? null : JSON.stringify(snap), { status: 200, headers: RX_DATA_HEADERS });
  } catch (e) {
    return new Response(head ? null : 'Unavailable', { status: 503, headers: RX_MISSING_HEADERS });
  }
}

// /me: the page a private link opens (GET, HEAD), and the form it posts.
async function rxMe(request, env) {
  const method = request.method;
  if (method === 'GET' || method === 'HEAD') {
    return new Response(method === 'HEAD' ? null : RX_ME_PAGE, { status: 200, headers: RX_ME_HEADERS });
  }
  if (method !== 'POST') return rxNotFound(request);
  const headers = Object.assign({}, RX_ME_HEADERS);
  // Only the page at /me posts here: a post from another site is refused
  // before its body is read.
  // The browser own Sec-Fetch-Site decides when it is sent (no page can set
  // it); only a browser without it is judged by Origin. A page with the
  // referrer policy no-referrer sends Origin null even to itself, so Origin
  // is never read when Sec-Fetch-Site says same-origin.
  const site = request.headers.get('Sec-Fetch-Site');
  const origin = request.headers.get('Origin');
  if (site ? site !== 'same-origin' : (origin && origin !== new URL(request.url).origin)) {
    return new Response(RX_ME_ANSWER('Open your private link itself, not from another page.'), { status: 403, headers });
  }
  const body = await rxBody(request, 512);
  let key = '';
  try {
    key = String(new URLSearchParams(new TextDecoder('utf-8', { fatal: true }).decode(body || new Uint8Array(0))).get('k') || '');
  } catch (e) {
    key = '';
  }
  const ok = body ? await rxViewerOk(env, key) : false;
  if (ok === true) {
    return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Set-Cookie': rxMeCookieLine(key) } });
  }
  if (ok === null) return new Response(RX_ME_ANSWER('The map could not check the link just now. Try it again in a minute.'), { status: 503, headers });
  return new Response(RX_ME_ANSWER('This private link no longer works: a newer one replaced it.'), { status: 403, headers });
}

async function rxPush(request, path, env) {
  const method = request.method;
  const isPush = path === '/rx/push' && method === 'POST';
  const isPage = path === '/rx/page' && (method === 'PUT' || method === 'DELETE');
  const isViewer = path === '/rx/viewer' && (method === 'PUT' || method === 'DELETE');
  if (!isPush && !isPage && !isViewer) return null;
  // Only the headers are read before the key is known to be right: a refused
  // request goes on untouched, body included.
  if (!(await rxKeyOk(request.headers.get('Authorization')))) return null;
  const bucket = env && env.FIDS_PRIVATE;
  if (!bucket) return rxReply(503, 'No storage');
  try {
    if (isViewer) {
      rxViewerSeen = null;
      if (method === 'DELETE') {
        await bucket.delete([RX_VIEWER_KEY, RX_NEAR_KEY, RX_WATCH_ME_KEY]);
        return rxReply(204);
      }
      const got = await rxBody(request, 256);
      const hex = got ? new TextDecoder().decode(got).trim() : '';
      if (!RX_HEX64.test(hex)) return rxReply(400, 'Bad viewer');
      await bucket.put(RX_VIEWER_KEY, hex, { httpMetadata: { contentType: 'text/plain' } });
      return rxReply(204);
    }
    if (method === 'DELETE') {
      rxViewerSeen = null;
      // v24216 — the takeoff notes go with the list they were made from, and
      // this isolate forgets the answer it built from them.
      rxTakeoffsSeen = {};
      await bucket.delete([RX_PAGE_KEY, RX_NOW_KEY, RX_WATCH_KEY, RX_WATCH_TRAFFIC_KEY, RX_NEAR_KEY, RX_VIEWER_KEY, RX_WATCH_ME_KEY, RX_TAKEOFFS_KEY]);
      return rxReply(204);
    }
    const body = await rxBody(request, isPush ? RX_PUSH_MAX : RX_PAGE_MAX);
    if (!body) return rxReply(413, 'Too large');
    if (method === 'PUT') {
      if (!body.byteLength) return rxReply(400, 'Empty page');
      await bucket.put(RX_PAGE_KEY, body, { httpMetadata: { contentType: 'text/html; charset=utf-8' } });
      return rxReply(204);
    }
    let text = null;
    let snap = null;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(body);
      snap = JSON.parse(text);
    } catch (e) {
      snap = null;
    }
    const ok = snap && typeof snap === 'object' && !Array.isArray(snap)
      && typeof snap.now === 'number' && Number.isFinite(snap.now) && Array.isArray(snap.aircraft);
    if (!ok) return rxReply(400, 'Bad snapshot');
    // The planes with no position are taken out before the list is stored:
    // they are kept apart, and only while the private view is open.
    let near = null;
    if (Object.prototype.hasOwnProperty.call(snap, 'unplaced')) {
      const u = snap.unplaced;
      delete snap.unplaced;
      text = JSON.stringify(snap);
      if (Array.isArray(u) && u.length <= RX_UNPLACED_MAX && u.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
        near = JSON.stringify({ now: snap.now, unplaced: u });
      }
    }
    await bucket.put(RX_NOW_KEY, text, { httpMetadata: { contentType: 'application/json' } });
    // v24216 — a Moncton departure climbing away: its takeoff note. Never
    // throws, so the answer below is the same with or without it.
    await rxTakeoffNote(bucket, snap);
    // The map first (the fast pace); the air traffic screen is asked only
    // when the map is not watching.
    const fresh = async (key) => {
      try {
        const o = await bucket.head(key);
        return !!(o && o.uploaded) && Date.now() - new Date(o.uploaded).getTime() <= RX_WATCHED_MS;
      } catch (e) { return false; }   // no answer: as if not watched
    };
    const pace = (await fresh(RX_WATCH_KEY)) ? RX_PACE_WATCHED
      : (await fresh(RX_WATCH_TRAFFIC_KEY)) ? RX_PACE_TRAFFIC : RX_PACE_IDLE;
    // "me": the private view is open, so the PC sends the planes with no
    // position with its next list.
    const me = await fresh(RX_WATCH_ME_KEY);
    if (near && me) await bucket.put(RX_NEAR_KEY, near, { httpMetadata: { contentType: 'application/json' } });
    return new Response(JSON.stringify(me ? { pace, me: true } : { pace }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return rxReply(503, 'Storage failed');
  }
}

function rxReply(code, body) {
  const headers = { 'Cache-Control': 'no-store' };
  if (body) headers['Content-Type'] = 'text/plain; charset=utf-8';
  return new Response(body || null, { status: code, headers });
}

// The SHA-256 of the presented key, compared with RX_PUSH_SHA256 in constant
// time.
async function rxKeyOk(auth) {
  const a = String(auth || '');
  if (!a.startsWith('Bearer ')) return false;
  const key = a.slice(7).trim();
  if (!key) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  let hex = '';
  for (const b of digest) hex += (b < 16 ? '0' : '') + b.toString(16);
  let diff = hex.length ^ RX_PUSH_SHA256.length;
  for (let i = 0; i < RX_PUSH_SHA256.length; i++) diff |= (hex.charCodeAt(i) | 0) ^ RX_PUSH_SHA256.charCodeAt(i);
  return diff === 0;
}

// The body, or null when it is larger than max. Read as a stream and dropped
// the moment it passes the limit, so a large body is never held whole.
async function rxBody(request, max) {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > max) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN: GET|HEAD /traffic/<IATA>, on every host but the
// map's (the boards' own addresses)
//
// The boards' air traffic screen (fids-current/traffic.html, js/traffic.js)
// asks here, and only here, for the planes near its airport. The answer is
// made from the same list the map shows (rx/now.json) and from nothing else:
// the receiver's own direct ADS-B positions. It is never mixed with any other
// source, and this route stores nothing from it (the takeoff notes of the
// departures board are written at the push, TAKEOFFS below, and carry no
// position). (What the screen knows of the landing
// of an arrival it already draws comes from another route of the Worker,
// /traffic/<IATA>/landings in workers/traffic-landings.js; the two answers
// meet only on the screen, never here and never in a store.)
//
// Only an airport in RX_TRAFFIC has the route (the same list as
// _TRAFFIC_AIRPORTS in fids-current/js/fids-core.js); any other code is a 404
// before storage is read. Everything is measured from the AIRPORT reference
// point: distance, bearing and the filter below. A plane is kept when it is
// arriving, departing or flying near the airport (low traffic is left off),
// or when the screen already draws it (?keep=). Arriving: toward the airport
// under its height line, or within 30 km under 10,000 ft and coming down
// 500 ft/min or more on any track.
//
// THE LOWEST HEIGHT (rxTrafficSort): within 10 km of the airport nothing
// under 1,000 ft is sent (2,000 ft for a plane climbing 300 ft/min or more;
// the line rises further out), and nothing on the ground at all, with two
// exceptions, both for a numeric height within 10 km only:
//   1. ON A FINAL. An airline flight (the same callsign test as what goes
//      out, below: three letters and a number, not its own registration, not
//      a private owner) within 926 m of the extended centreline of a runway
//      end (RX_TRAFFIC rw, the two runways of AIRPORT_RUNWAYS in
//      fids-current/js/airport-runways.js), from 11.1 km out to that
//      threshold and never past it, on the end course within 30 degrees, at
//      60 kt or more and not climbing 300 ft/min: phase arr, so the screen
//      follows it down to the threshold.
//   2. CLIMBING OFF A RUNWAY. Within 926 m of a runway centreline, from
//      11.1 km before either end to 11.1 km past the other, climbing
//      300 ft/min or more: no phase of its own, so it goes out only when the
//      screen already draws it (?keep=). That is the go-around of a plane
//      the screen is landing.
// Every other plane under the line stays off. What goes out per plane: a
// short id, position, height (alt_baro, never alt_qnh: the screen tests it
// against the heights of its landing fixes, which are pressure heights too),
// speed, track, climb rate, how old the position is, the phase, and for an
// airline flight only its callsign and type. Never the aircraft address,
// registration, owner, squawk, emergency, signal or anything else the list
// holds.
//
// The id is the first 8 hex of an HMAC of the address under a private key
// (rx/traffic-key, made here the first time), and of the day: ids change
// every day at 08:00 UTC.
//
// A live answer with a plane to show (or a screen that says a movement is
// due, ?w=1) notes in rx/watch-traffic, at most once a minute per isolate, that the
// screen is watching: the next pushes then come every 5 s (RX_PACE_TRAFFIC).
// A HEAD never notes it.
// ═══════════════════════════════════════════════════════════════════════════
const RX_TRAFFIC_PATH = /^\/traffic\/([A-Z]{3})$/;
// lat, lon: the airport reference point. rw: its runways as AIRPORT_RUNWAYS
// has them ([lat, lon] of one end, then of the other), for the lowest height.
export const RX_TRAFFIC = {
  YQM: { lat: 46.1122, lon: -64.6786, rw: [[46.10599, -64.6943, 46.1262, -64.66766], [46.10684, -64.69436, 46.1078, -64.66285]] },
};
const RX_TRAFFIC_KEY = 'rx/traffic-key';
const RX_TRAFFIC_KEY_MS = 10 * 60 * 1000;
const RX_TRAFFIC_STALE_S = 75;
const RX_TRAFFIC_SHOW_S = 30;
const RX_TRAFFIC_CANDIDATE_S = 60;
const RX_TRAFFIC_KEEP_MAX = 20;
const RX_EARTH_KM = 6371.0;

// When this isolate last noted a traffic screen in rx/watch, and the HMAC key
// it read last ({ key, at }).
let rxTrafficMarkedAt = -Infinity;
let rxTrafficKeyCache = null;

async function rxTraffic(request, url, env, ctx, iata) {
  const head = request.method === 'HEAD';
  const ref = Object.prototype.hasOwnProperty.call(RX_TRAFFIC, iata) ? RX_TRAFFIC[iata] : null;
  if (!ref) return new Response(head ? null : 'Not found', { status: 404, headers: RX_MISSING_HEADERS });
  if (!head && request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: Object.assign({ Allow: 'GET, HEAD' }, RX_MISSING_HEADERS) });
  }
  const bucket = env && env.FIDS_PRIVATE;
  let built = null;
  try {
    if (!bucket) throw new Error('no storage');
    built = await rxTrafficBuild(await bucket.get(RX_NOW_KEY), url, iata, ref, bucket);
  } catch (e) {
    return rxTrafficReply(head, 503, { ap: iata, st: 'err', next: 30, planes: [] });
  }
  const body = built.body;
  if (!head && body.st === 'live' && (built.candidates > 0 || url.searchParams.get('w') === '1')) {
    const marking = rxTrafficMark(bucket, ctx);
    if (marking) await marking;
  }
  return rxTrafficReply(head, 200, body);
}

function rxTrafficReply(head, status, body) {
  return new Response(head ? null : JSON.stringify(body), { status, headers: RX_DATA_HEADERS });
}

function rxTrafficMark(bucket, ctx) {
  const now = Date.now();
  if (now - rxTrafficMarkedAt < RX_MARK_EVERY_MS) return null;
  rxTrafficMarkedAt = now;
  const write = Promise.resolve()
    .then(() => bucket.put(RX_WATCH_TRAFFIC_KEY, new Date(now).toISOString()))
    .catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(write);
    return null;
  }
  return write;
}

async function rxTrafficBuild(obj, url, iata, ref, bucket) {
  const none = { body: { ap: iata, st: 'none', next: 60, planes: [] }, candidates: 0 };
  if (!obj) return none;
  let snap = null;
  try {
    snap = JSON.parse(typeof obj.text === 'function' ? await obj.text() : await new Response(obj.body).text());
  } catch (e) {
    return none;
  }
  if (!snap || typeof snap !== 'object' || Array.isArray(snap) || !Array.isArray(snap.aircraft)) return none;
  const uploaded = obj.uploaded ? new Date(obj.uploaded).getTime() : NaN;
  const pushAge = Math.max(0, (Date.now() - uploaded) / 1000);
  const age = Number.isFinite(pushAge) ? Math.round(pushAge) : null;
  if (snap.receiver === 'off') return { body: { ap: iata, st: 'off', age, next: 30, planes: [] }, candidates: 0 };
  if (!(pushAge <= RX_TRAFFIC_STALE_S)) return { body: { ap: iata, st: 'stale', age, next: 30, planes: [] }, candidates: 0 };

  const keep = rxTrafficKeepSet(url.searchParams.get('keep'));
  const found = [];
  for (const p of snap.aircraft) {
    const f = rxTrafficSort(p, pushAge, ref);
    if (f && (f.ph || keep.size)) found.push(f);
  }
  let candidates = 0;
  const planes = [];
  if (found.length) {
    const key = await rxTrafficKey(bucket);
    const day = Math.floor((Date.now() / 1000 - 28800) / 86400);
    for (const f of found) {
      const id = await rxTrafficId(key, day, f.p.hex);
      const ph = f.ph || (keep.has(id) ? 'keep' : null);
      if (!ph) continue;
      candidates++;
      if (f.ago <= RX_TRAFFIC_SHOW_S) planes.push(rxTrafficOut(f, id, ph));
    }
  }
  planes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { body: { ap: iata, st: 'live', age, next: planes.length ? 5 : 10, planes }, candidates };
}

function rxTrafficKeepSet(raw) {
  const out = new Set();
  for (const id of String(raw || '').split(',')) {
    if (out.size >= RX_TRAFFIC_KEEP_MAX) break;
    if (/^[0-9a-f]{8}$/.test(id)) out.add(id);
  }
  return out;
}

const rxNum = (v) => typeof v === 'number' && Number.isFinite(v);
const rxFilled = (v) => (Array.isArray(v) || typeof v === 'string' ? v.length > 0 : !!v);

// One plane of the list: null when it may not be shown at all, else where it
// is from the airport and its phase (null: shown only if the screen keeps it).
function rxTrafficSort(p, pushAge, ref) {
  if (!p || typeof p !== 'object') return null;
  if (typeof p.hex !== 'string' || !/^[0-9a-f]{6}$/.test(p.hex)) return null;
  // direct ADS-B only: never a position from MLAT, TIS-B or a rebroadcast
  if (p.type != null && p.type !== 'adsb_icao' && p.type !== 'adsb_icao_nt') return null;
  if (rxFilled(p.mlat) || rxFilled(p.tisb)) return null;
  if (!rxNum(p.lat) || !rxNum(p.lon) || !rxNum(p.alt_baro)) return null;
  if (!rxNum(p.gs) || !rxNum(p.track)) return null;
  if (!rxNum(p.seen_pos) || p.seen_pos < 0) return null;
  const ago = pushAge + p.seen_pos;
  if (!(ago <= RX_TRAFFIC_CANDIDATE_S)) return null;
  if (p.category != null && !/^A[0-6]$/.test(String(p.category))) return null;

  const d = rxKm(ref.lat, ref.lon, p.lat, p.lon);
  const brg = rxBearing(ref.lat, ref.lon, p.lat, p.lon);
  const vs = rxNum(p.baro_rate) ? p.baro_rate : rxNum(p.geom_rate) ? p.geom_rate : 0;
  // every decision on alt_baro, never alt_qnh (that is shown only: rxShownAlt)
  const alt = p.alt_baro;
  if (d > 60 || alt > 18000) return null;
  // low traffic is left off: the lowest height shown rises with distance,
  // and is higher for a plane climbing away
  let floor = d <= 10 ? 1000 : d <= 30 ? 1000 + 60 * (d - 10) : 3000;
  if (vs >= 300) floor = Math.max(floor, 2000);
  if (alt < floor) {
    // the two exceptions (see the comment at the top of this part)
    if (d > 10) return null;
    if (rxOnFinal(p, vs, ref.rw)) return { p, d, vs, ago, ph: 'arr' };
    if (vs >= RX_LOW_CLIMB_FPM && rxOverRunway(p, ref.rw)) return { p, d, vs, ago, ph: null };
    return null;
  }
  const toAp = rxAngle(p.track, brg + 180);
  const fromAp = rxAngle(p.track, brg);
  let ph = null;
  if (toAp <= 60 && alt <= 1500 + 330 * d && (alt <= 10000 || vs <= -500)) ph = 'arr';
  // coming down near the airport is arriving, whatever the track: a plane
  // flying its downwind or a wide pass to an end, still high, is not pointed
  // at the airport (an arrival from the west passed 10 km south at 7,000 ft)
  else if (d <= 30 && alt <= 10000 && vs <= -500) ph = 'arr';
  else if (fromAp <= 60 && d * Math.sin(fromAp * Math.PI / 180) <= 12 && alt <= 2500 + 600 * d && !(vs <= -500)) ph = 'dep';
  else if (d <= 30 && alt <= Math.min(10000, 2000 + 330 * d)) ph = 'loc';
  return { p, d, vs, ago, ph };
}

// The height a plane goes out with to the phone (rxFollowPlanes): alt_qnh
// when the list has it (under 18,000 ft, its pressure height read on the PC
// against the local altimeter setting, as the altimeter in the cockpit reads
// it; on a deep low, 993 hPa, alt_baro reads some 550 ft too high), else
// alt_baro. For what goes out only: every decision in this file (the
// filters, the lowest height, on a final, the phase, takeoffs and landings)
// stays on alt_baro, as before. The boards (rxTrafficOut) get alt_baro: their
// air traffic screen decides on that height (a landing against the heights
// of its landing fixes, a go-around against the handoff height), and both
// must be pressure heights read against the same 1013.25 hPa.
function rxShownAlt(p) {
  return rxNum(p.alt_baro) && p.alt_baro < 18000 && rxNum(p.alt_qnh) ? p.alt_qnh : p.alt_baro;
}

function rxTrafficOut(f, id, ph) {
  const p = f.p;
  const o = {
    id,
    lat: Math.round(p.lat * 1e5) / 1e5,
    lon: Math.round(p.lon * 1e5) / 1e5,
    alt: Math.round(p.alt_baro),
    gs: Math.round(p.gs),
    trk: Math.round(p.track * 10) / 10,
    vs: Math.round(f.vs),
    ago: Math.round(f.ago),
    ph,
  };
  const info = p.info && typeof p.info === 'object' ? p.info : {};
  // an airline flight only: a callsign that is the registration, or any
  // plane of a private owner, sends none (and so no type either)
  const cs = rxAirlineCs(p);
  if (cs) {
    o.cs = cs;
    if (typeof info.type === 'string' && info.type.trim()) o.ty = info.type.trim().slice(0, 48);
  }
  if (typeof p.category === 'string' && /^A[0-6]$/.test(p.category)) o.cat = p.category;
  return o;
}

// The callsign of an airline flight, else '': three letters and a number,
// not the plane's own registration, not a plane of a private owner.
function rxAirlineCs(p) {
  const info = p.info && typeof p.info === 'object' ? p.info : {};
  const flight = typeof p.flight === 'string' ? p.flight.trim() : '';
  const reg = typeof info.reg === 'string' ? info.reg.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : '';
  return /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/.test(flight) && flight !== reg && info.owner !== 'Private owner' ? flight : '';
}

// v24229 — THE PHONE'S FOLLOW-A-FLIGHT (workers/phone-follow.js). The planes
// of the receiver's last push inside the air traffic screen's limits
// (rxTrafficSort: direct ADS-B, within 60 km and 18,000 ft, the lowest
// heights left off), seen in the last 30 s, airline callsigns only
// (rxAirlineCs: never a registration, never a plane of a private owner),
// each with its phase ('arr', 'dep', 'loc', or null for a plane with none,
// which the screen draws only once it follows it). Each is where it is and
// nothing else of the list: no address, registration, owner, type or squawk.
// The callsign and the phase are for the match there and never leave the
// Worker. -> { st: 'live' | 'none' | 'off' | 'stale', planes }
export async function rxFollowPlanes(obj, ref) {
  const none = { st: 'none', planes: [] };
  if (!obj || !ref) return none;
  let snap = null;
  try {
    snap = JSON.parse(typeof obj.text === 'function' ? await obj.text() : await new Response(obj.body).text());
  } catch (e) {
    return none;
  }
  if (!snap || typeof snap !== 'object' || Array.isArray(snap) || !Array.isArray(snap.aircraft)) return none;
  if (snap.receiver === 'off') return { st: 'off', planes: [] };
  const uploaded = obj.uploaded ? new Date(obj.uploaded).getTime() : NaN;
  const pushAge = Math.max(0, (Date.now() - uploaded) / 1000);
  if (!(pushAge <= RX_TRAFFIC_STALE_S)) return { st: 'stale', planes: [] };
  const planes = [];
  for (const p of snap.aircraft) {
    const f = rxTrafficSort(p, pushAge, ref);
    if (!f || !(f.ago <= RX_TRAFFIC_SHOW_S)) continue;
    const cs = rxAirlineCs(p);
    if (!cs) continue;
    planes.push({
      cs,
      lat: Math.round(p.lat * 1e5) / 1e5,
      lon: Math.round(p.lon * 1e5) / 1e5,
      alt: Math.round(rxShownAlt(p)),
      gs: Math.round(p.gs),
      hdg: Math.round(p.track),
      ago: Math.round(f.ago),
      ph: f.ph || null,
    });
  }
  return { st: 'live', planes };
}

// The lowest height, its two exceptions (rxTrafficSort): half a nautical
// mile either side of a centreline, 6 nm (11.1 km) of final, the course
// within 30 degrees, at least 60 kt, and the climb that is no landing.
const RX_LOW_SIDE_M = 926;
const RX_LOW_OUT_M = 11100;
const RX_LOW_TRK_DEG = 30;
const RX_LOW_GS_KT = 60;
const RX_LOW_CLIMB_FPM = 300;

// Where a plane is against one end of a runway [lat1, lon1, lat2, lon2]
// (end 0 lands from the first point toward the second, end 1 the other way),
// in metres, flat across an airport: along the landing direction from the
// threshold (negative before it) and across the centreline, with the
// runway length and the end course.
function rxRunwayAt(p, rw, end) {
  const t = end ? [rw[2], rw[3]] : [rw[0], rw[1]];
  const f = end ? [rw[0], rw[1]] : [rw[2], rw[3]];
  const m = 111195;
  const c = Math.cos(t[0] * Math.PI / 180);
  const fx = (f[1] - t[1]) * m * c;
  const fy = (f[0] - t[0]) * m;
  const len = Math.hypot(fx, fy);
  const ux = fx / len;
  const uy = fy / len;
  const px = (p.lon - t[1]) * m * c;
  const py = (p.lat - t[0]) * m;
  return { along: px * ux + py * uy, side: Math.abs(px * uy - py * ux), len, course: (Math.atan2(ux, uy) * 180 / Math.PI + 360) % 360 };
}

function rxRunways(rws) {
  return (Array.isArray(rws) ? rws : []).filter((r) => Array.isArray(r) && r.length === 4 && r.every(rxNum));
}

// Exception 1: an airline flight on the final of a runway end, short of its
// threshold, on its course, flying and not climbing.
function rxOnFinal(p, vs, rws) {
  if (!rxAirlineCs(p) || !(p.gs >= RX_LOW_GS_KT) || !(vs < RX_LOW_CLIMB_FPM)) return false;
  for (const rw of rxRunways(rws)) {
    for (const end of [0, 1]) {
      const at = rxRunwayAt(p, rw, end);
      if (at.side <= RX_LOW_SIDE_M && at.along <= 0 && at.along >= -RX_LOW_OUT_M && rxAngle(p.track, at.course) <= RX_LOW_TRK_DEG) return true;
    }
  }
  return false;
}

// Exception 2: over a runway or its extended centreline, 11.1 km out either
// way (the climb itself is tested by the caller).
function rxOverRunway(p, rws) {
  for (const rw of rxRunways(rws)) {
    const at = rxRunwayAt(p, rw, 0);
    if (at.side <= RX_LOW_SIDE_M && at.along >= -RX_LOW_OUT_M && at.along <= at.len + RX_LOW_OUT_M) return true;
  }
  return false;
}

function rxAngle(a, b) {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

function rxKm(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const dLa = (la2 - la1) * r;
  const dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 2 * RX_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function rxBearing(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r);
  const x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

// The HMAC key: 32 random bytes kept at rx/traffic-key. Made the first time
// and read back, so two isolates that make one at once end on the same key.
async function rxTrafficKey(bucket) {
  const now = Date.now();
  if (rxTrafficKeyCache && now - rxTrafficKeyCache.at < RX_TRAFFIC_KEY_MS) return rxTrafficKeyCache.key;
  let raw = await rxTrafficKeyRead(bucket);
  if (!raw) {
    await bucket.put(RX_TRAFFIC_KEY, crypto.getRandomValues(new Uint8Array(32)));
    raw = await rxTrafficKeyRead(bucket);
  }
  if (!raw) throw new Error('no key');
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  rxTrafficKeyCache = { key, at: now };
  return key;
}

async function rxTrafficKeyRead(bucket) {
  const obj = await bucket.get(RX_TRAFFIC_KEY);
  if (!obj) return null;
  const buf = typeof obj.arrayBuffer === 'function' ? await obj.arrayBuffer() : await new Response(obj.body).arrayBuffer();
  const raw = new Uint8Array(buf);
  return raw.byteLength >= 32 ? raw.slice(0, 32) : null;
}

async function rxTrafficId(key, day, hex) {
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(day + ':' + hex)));
  let s = '';
  for (let i = 0; i < 4; i++) s += (sig[i] < 16 ? '0' : '') + sig[i].toString(16);
  return s;
}

// ═══════════════════════════════════════════════════════════════════════════
// TAKEOFFS (v24216): rx/takeoffs.json, written at the push, and
// GET|HEAD /traffic/<IATA>/takeoffs on every host but the map's
//
// Why: the departures board takes a Moncton row off only on the airport's own
// word. cyqm.ca can still say "Delayed until 11:18 AM" long after the flight
// left (AC7995 on 2026-12-13, heard climbing out at 11:36, still Delayed on
// the board at 13:10), and the board keeps the airport's own Delayed until its
// three-hour stop. The receiver heard the takeoff; this is how the board
// learns it, with nothing but the callsign, the destination and the time.
//
// THE RULE (rxTakeoffJudge). Every distance and bearing is from the airport
// reference point (RX_TRAFFIC), never from the receiver.
//   - The whole push is skipped when its own clock (snap.now) is more than
//     60 s from the Worker's: a replayed or skewed list makes no note. The
//     time of a fix is the Worker's clock less the age of the position, so it
//     is never ahead of the Worker and never before the fix.
//   - A plane counts only as an airline flight (rxAirlineCs: three letters
//     and a number, not its own registration, not a private owner), with a
//     6-hex address, a direct ADS-B position (no MLAT, no TIS-B), a category
//     A0 to A6 if it sends one, a numeric position and height (never
//     "ground"), and a position at most 30 s old.
//   - ARRIVING (an arrival mark): within 40 km, below 10,000 ft, and coming
//     down 300 ft/min or more or on a PC route to this airport (rt[1] is
//     <IATA>). The mark is the time of the latest arriving fix, rewritten only
//     when the stored one is 2 minutes or more older (fewer writes), kept 60
//     minutes and never served.
//   - CLIMBING OUT (a candidate): within 15 km, above the ground and at most
//     6,000 ft, climbing 300 ft/min or more, and not heard arriving in the
//     15 minutes before (a go-around or a touch and go is not a takeoff).
//     The first time is kept for 20 minutes; a candidate is forgotten after
//     30 and is never served.
//   - GONE (the note): 5,000 ft or more, 8 km or more out, not coming down
//     300 ft/min or more, flying away from the airport (track within 60
//     degrees of the bearing from the airport to the plane), and a board
//     route from the PC that starts at this airport (rt [<IATA>, <dest>,
//     'b']: the PC matched the plane to exactly one departure row, the plane
//     agrees with it, and no other plane flies that row's callsigns). The
//     note's time is the candidate's, if one is 0 to 20 minutes older and
//     the plane is within 120 km, unless it was heard arriving after the
//     candidate; else the fix's own time, within 30 km only and only for a
//     callsign with no arrival mark in the last 60 minutes (a through flight
//     whose takeoff was not heard, or a go-around, has none to give); else
//     no note.
//   - One note per callsign in 6 hours, the earliest kept; notes are kept 30
//     hours, at most 200.
// A push with no plane that could count (climbing out, gone or arriving)
// reads and writes nothing more. A note file that cannot be read is never
// written over. Any failure is dropped: the
// push answer is the same.
//
// THE ROUTE answers {ap, now, takeoffs: [{cs, to, up}]} with the notes of the
// last 4 hours (up: seconds, UTC), public for 30 s; an airport not in
// RX_TRAFFIC is a 404 before storage is read, and the map's hosts never have
// it. The board matches a note to its row (feed-router.js yqmFoldTakeoffs).
//
// v24302 - THE LANDINGS, in the same file and the same answer. The receiver
// loses every arrival low on its final (nine days of its log, Dec 8 to 17
// 2026: every airline arrival was last heard 1.5 to 8 km out, at most 1,550
// ft, still coming down, and none was heard again in the air). So an arrival
// of the board (its board route ends here) heard near, low, sinking and
// pointing at the field keeps a mark (downs: callsign, where from, the fix,
// its height and distance, and the touchdown worked out from its distance and
// speed), rewritten at most every 8 s while it comes in. Any later fix in the
// air that is not such a final drops the mark, whatever its route says then:
// climbing, level, farther out, or simply still flying 30 s past that
// touchdown (a go-around, a circuit, a downwind leg flown low). The next final
// makes a new one. The route hands out a mark as a landing {cs, from, dn} only
// 100 s after the touchdown, and only on a list pushed 60 s after it or later
// by a receiver that is on: one that stopped, or a PC that went quiet, says
// nothing. Not covered: a stick that hangs while the receiver still answers
// "on" with an empty list. The board matches it to its row (yqmFoldLandings in
// workers/fids-proxy.js). Kept and served like the takeoffs; no position in
// the answer.
//
// Known gap, accepted: the PC gives a departure its board route only from an
// hour before to 20 minutes after the row's (revised) time, so a flight that
// leaves more than an hour after the airport's last time gets no note, and
// the board stays as it was (the airport's word until its stop).
// ═══════════════════════════════════════════════════════════════════════════
const RX_TAKEOFFS_KEY = 'rx/takeoffs.json';
const RX_TAKEOFFS_PATH = /^\/traffic\/([A-Z]{3})\/takeoffs$/;
const RX_TO_LOW_KM = 15;
const RX_TO_LOW_FT = 6000;
const RX_TO_CLIMB_FPM = 300;
const RX_TO_GONE_FT = 5000;
const RX_TO_GONE_MIN_KM = 8;
const RX_TO_GONE_KM = 120;
const RX_TO_GONE_SOLO_KM = 30;
const RX_TO_AWAY_DEG = 60;
const RX_TO_CAND_S = 20 * 60;
const RX_TO_CAND_DROP_S = 30 * 60;
const RX_TO_ARR_KM = 40;
const RX_TO_ARR_FT = 10000;
const RX_TO_ARR_EVERY_S = 2 * 60;
const RX_TO_ARR_BLOCK_S = 15 * 60;
const RX_TO_ARR_KEEP_S = 60 * 60;
const RX_TO_SKEW_S = 60;
const RX_TO_FRESH_S = 30;
const RX_TO_ONCE_S = 6 * 3600;
const RX_TO_KEEP_S = 30 * 3600;
const RX_TO_SERVE_S = 4 * 3600;
const RX_TO_MAX = 200;
const RX_TO_CACHE_MS = 30 * 1000;
const RX_LD_KM = 9;
const RX_LD_FT = 2000;
const RX_LD_SINK_FPM = 60;        // coming down at least this much
const RX_LD_POINT_DEG = 75;       // its track within this of the course to the field,
const RX_LD_NEAR_KM = 3;          // unless this near (the field is then abeam of the runway end)
const RX_LD_UP_FPM = 300;         // climbing
const RX_LD_UP_FT = 300;          // or this much higher than its mark
const RX_LD_BACK_KM = 1;          // or this much farther out
const RX_LD_LATE_S = 30;          // or still in the air this long after its touchdown: not down
const RX_LD_SEEN_KM = 40;         // the fixes that may say so
const RX_LD_SEEN_FT = 10000;
const RX_LD_EVERY_S = 8;
const RX_LD_AGAIN_S = 10 * 60;    // a fix this near its touchdown is about the same landing
const RX_LD_SURE_S = 100;
const RX_LD_HEARD_S = 60;         // the receiver has pushed this long after it, too
const RX_LD_RUNWAY_KM = 1.3;      // the touchdown zones, from the airport reference point
const RX_LD_KT = 130;
const RX_TO_CS = /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/;
const RX_TO_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=30',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};

// The answer this isolate built last, per airport ({ at, body }).
let rxTakeoffsSeen = {};

// One plane of a push: null, or what it tells about a takeoff from this
// airport ({ cs, tf, d, low, gone, arr, to }).
function rxFixBase(p, nowS, ref) {
  if (!p || typeof p !== 'object') return null;
  const cs = rxAirlineCs(p);
  if (!cs) return null;
  if (typeof p.hex !== 'string' || !/^[0-9a-f]{6}$/.test(p.hex)) return null;
  if (p.type != null && p.type !== 'adsb_icao' && p.type !== 'adsb_icao_nt') return null;
  if (rxFilled(p.mlat) || rxFilled(p.tisb)) return null;
  if (p.category != null && !/^A[0-6]$/.test(String(p.category))) return null;
  if (!rxNum(p.lat) || !rxNum(p.lon) || !rxNum(p.alt_baro)) return null;
  if (!rxNum(p.seen_pos) || p.seen_pos < 0 || p.seen_pos > RX_TO_FRESH_S) return null;
  const tf = nowS - p.seen_pos;
  const d = rxKm(ref.lat, ref.lon, p.lat, p.lon);
  // on alt_baro, never alt_qnh (that is shown only: rxShownAlt)
  const alt = p.alt_baro;
  const vs = rxNum(p.baro_rate) ? p.baro_rate : rxNum(p.geom_rate) ? p.geom_rate : 0;
  return { p, cs, tf, d, alt, vs };
}
function rxTakeoffFix(b, iata, ref) {
  if (!b) return null;
  const { p, cs, tf, d, alt, vs } = b;
  const low = d <= RX_TO_LOW_KM && alt > 0 && alt <= RX_TO_LOW_FT && vs >= RX_TO_CLIMB_FPM;
  const rt = p.rt;
  const routed = Array.isArray(rt) && rt[0] === iata && typeof rt[1] === 'string' && /^[A-Z]{3}$/.test(rt[1])
    && rt[1] !== iata && rt[2] === 'b';
  const gone = routed && alt >= RX_TO_GONE_FT && d >= RX_TO_GONE_MIN_KM && d <= RX_TO_GONE_KM && vs > -RX_TO_CLIMB_FPM
    && rxNum(p.track) && rxAngle(p.track, rxBearing(ref.lat, ref.lon, p.lat, p.lon)) <= RX_TO_AWAY_DEG;
  // ARRIVING: near and low, and coming down or on a route to this airport.
  const arr = d <= RX_TO_ARR_KM && alt < RX_TO_ARR_FT
    && (vs <= -RX_TO_CLIMB_FPM || (Array.isArray(rt) && rt[1] === iata));
  if (!low && !gone && !arr) return null;
  return { cs, tf, d, low, gone, arr, to: gone ? rt[1] : null };
}

// v24302 - the landing a fix looks like: null unless the board expects the
// plane here (its board route ends here) and it is near, low, sinking and
// pointing at the field; else where it comes from and the touchdown its
// distance and speed give (UTC seconds).
function rxFinal(b, iata, ref) {
  const { p, d, alt, vs, tf } = b;
  const rt = p.rt;
  if (!(Array.isArray(rt) && rt[1] === iata && rt[2] === 'b' && typeof rt[0] === 'string' && /^[A-Z]{3}$/.test(rt[0]) && rt[0] !== iata)) return null;
  if (!(d <= RX_LD_KM && alt <= RX_LD_FT && vs <= -RX_LD_SINK_FPM)) return null;
  if (d > RX_LD_NEAR_KM && !(rxNum(p.track) && rxAngle(p.track, rxBearing(p.lat, p.lon, ref.lat, ref.lon)) <= RX_LD_POINT_DEG)) return null;
  const kt = rxNum(p.gs) && p.gs >= 70 && p.gs <= 220 ? p.gs : RX_LD_KT;
  return { from: rt[0], dn: tf + Math.max(0, d - RX_LD_RUNWAY_KM) * 1000 / (kt * 0.514444) };
}

// The notes file as read, cleaned: candidates at most 30 minutes old,
// arrival marks at most 60 minutes old, notes at most 30 hours old, nothing
// that is not a callsign, a code or a time.
function rxTakeoffClean(doc, nowS, iata) {
  const src = doc && typeof doc === 'object' && !Array.isArray(doc) && (doc.ap == null || doc.ap === iata) ? doc : {};
  const cand = {};
  const c0 = src.cand && typeof src.cand === 'object' && !Array.isArray(src.cand) ? src.cand : {};
  for (const cs of Object.keys(c0)) {
    const t = c0[cs];
    if (RX_TO_CS.test(cs) && rxNum(t) && nowS - t <= RX_TO_CAND_DROP_S && t <= nowS + RX_TO_SKEW_S) cand[cs] = t;
  }
  const arr = {};
  const a0 = src.arr && typeof src.arr === 'object' && !Array.isArray(src.arr) ? src.arr : {};
  for (const cs of Object.keys(a0)) {
    const t = a0[cs];
    if (RX_TO_CS.test(cs) && rxNum(t) && nowS - t <= RX_TO_ARR_KEEP_S && t <= nowS + RX_TO_SKEW_S) arr[cs] = t;
  }
  const takeoffs = (Array.isArray(src.takeoffs) ? src.takeoffs : []).filter((n) => n && typeof n === 'object'
    && typeof n.cs === 'string' && RX_TO_CS.test(n.cs) && typeof n.to === 'string' && /^[A-Z]{3}$/.test(n.to)
    && rxNum(n.up) && nowS - n.up <= RX_TO_KEEP_S && n.up <= nowS + RX_TO_SKEW_S)
    .map((n) => ({ cs: n.cs, to: n.to, up: n.up, at: rxNum(n.at) ? n.at : n.up }));
  const downs = (Array.isArray(src.downs) ? src.downs : []).filter((n) => n && typeof n === 'object'
    && RX_TO_CS.test(n.cs) && typeof n.from === 'string' && /^[A-Z]{3}$/.test(n.from)
    && rxNum(n.t) && rxNum(n.alt) && rxNum(n.d) && rxNum(n.dn) && n.dn >= n.t && nowS - n.dn <= RX_TO_KEEP_S && n.t <= nowS + RX_TO_SKEW_S)
    .map((n) => ({ cs: n.cs, from: n.from, t: n.t, alt: n.alt, d: n.d, dn: n.dn }));
  return { ap: iata, cand, arr, takeoffs, downs };
}

// v24302 - one fix in the air against the landing marks (THE LANDINGS, above).
// Returns whether the marks changed. The mark of an earlier flight of the
// callsign (a through flight that landed, stood and took off again) is left
// alone.
function rxLandingMark(downs, b, iata, ref) {
  let at = -1;
  for (let i = 0; i < downs.length; i++) {
    if (downs[i].cs === b.cs && Math.abs(b.tf - downs[i].dn) <= RX_LD_AGAIN_S) at = i;
  }
  const was = at >= 0 ? downs[at] : null;
  if (was && b.tf <= was.t) return false;
  const l = rxFinal(b, iata, ref);
  if (l) {
    if (was && b.tf - was.t < RX_LD_EVERY_S) return false;
    const mark = { cs: b.cs, from: l.from, t: Math.round(b.tf), alt: Math.round(b.alt), d: Math.round(b.d * 100) / 100, dn: Math.round(Math.max(l.dn, b.tf)) };
    if (was) downs[at] = mark; else downs.push(mark);
    return true;
  }
  if (was && (b.vs >= RX_LD_UP_FPM || b.d > RX_LD_KM || b.alt > RX_LD_FT || b.alt > was.alt + RX_LD_UP_FT
    || b.d > was.d + RX_LD_BACK_KM || b.tf > was.dn + RX_LD_LATE_S || (b.vs > -RX_LD_SINK_FPM && b.d > RX_LD_NEAR_KM))) {
    downs.splice(at, 1);
    return true;
  }
  return false;
}

// Does any plane of this push count (and is its clock right)? Read before the
// notes file is, so a push with nothing to say reads nothing more.
function rxTakeoffAny(snap, nowMs, iata) {
  const ref = RX_TRAFFIC[iata];
  const nowS = nowMs / 1000;
  if (!ref || !snap || !rxNum(snap.now) || Math.abs(snap.now - nowS) > RX_TO_SKEW_S || !Array.isArray(snap.aircraft)) return false;
  return snap.aircraft.some((p) => {
    const b = rxFixBase(p, nowS, ref);
    // v24302 - or one that may say a landing mark is wrong
    return !!b && ((b.d <= RX_LD_SEEN_KM && b.alt <= RX_LD_SEEN_FT) || !!rxTakeoffFix(b, iata, ref));
  });
}

// THE RULE (see the top of this part): the notes file after this push, and
// whether it changed. Pure: the clock is passed in.
export function rxTakeoffJudge(snap, nowMs, doc, iata) {
  const ap = iata || 'YQM';
  const ref = RX_TRAFFIC[ap];
  const nowS = nowMs / 1000;
  const out = rxTakeoffClean(doc, nowS, ap);
  if (!ref || !snap || !rxNum(snap.now) || Math.abs(snap.now - nowS) > RX_TO_SKEW_S || !Array.isArray(snap.aircraft)) {
    return { doc: out, changed: false };
  }
  let changed = false;
  const noted = (cs, t) => out.takeoffs.some((n) => n.cs === cs && Math.abs(t - n.up) <= RX_TO_ONCE_S);
  // The latest arriving fix of each callsign: the stored mark, or this push's
  // own fix to the second when it is later (the mark itself is rewritten only
  // every 2 minutes).
  const arrSeen = {};
  const lastArr = (cs) => {
    const a = [out.arr[cs], arrSeen[cs]].filter(rxNum);
    return a.length ? Math.max(...a) : null;
  };
  for (const p of snap.aircraft) {
    const b = rxFixBase(p, nowS, ref);
    if (b && rxLandingMark(out.downs, b, ap, ref)) changed = true;
    const f = rxTakeoffFix(b, ap, ref);
    if (!f) continue;
    if (f.arr) {
      if (!(rxNum(arrSeen[f.cs]) && arrSeen[f.cs] >= f.tf)) arrSeen[f.cs] = f.tf;
      const was = out.arr[f.cs];
      if (!(rxNum(was) && f.tf - was < RX_TO_ARR_EVERY_S)) {
        out.arr[f.cs] = Math.round(f.tf);
        changed = true;
      }
    }
    if (noted(f.cs, f.tf)) continue;
    const a = lastArr(f.cs);
    // (a) no candidate while the callsign came in to land less than 15
    // minutes before this fix (a go-around, a touch and go)
    if (f.low && !(a != null && f.tf - a < RX_TO_ARR_BLOCK_S)) {
      const was = out.cand[f.cs];
      if (!(rxNum(was) && was <= f.tf && f.tf - was <= RX_TO_CAND_S)) {
        out.cand[f.cs] = Math.round(f.tf);
        changed = true;
      }
    }
    if (f.gone) {
      const c = out.cand[f.cs];
      let up = null;
      // (-1: a candidate is kept to the whole second, so one set by this very
      // fix may sit half a second after it)
      if (rxNum(c) && f.tf - c >= -1 && f.tf - c <= RX_TO_CAND_S && f.d <= RX_TO_GONE_KM) {
        // (c) not when it was heard coming in to land after the candidate
        if (!(a != null && a > c)) up = c;
      } else if (f.d <= RX_TO_GONE_SOLO_KM && a == null) {
        // (b) no time of its own for a callsign that came in to land in the
        // last 60 minutes: its takeoff was not heard
        up = Math.round(f.tf);
      }
      if (up != null) {
        out.takeoffs.push({ cs: f.cs, to: f.to, up, at: Math.round(nowS) });
        delete out.cand[f.cs];
        changed = true;
      }
    }
  }
  if (changed) {
    out.takeoffs.sort((a, b) => a.up - b.up);
    if (out.takeoffs.length > RX_TO_MAX) out.takeoffs = out.takeoffs.slice(-RX_TO_MAX);
    out.downs.sort((a, b) => a.dn - b.dn);
    if (out.downs.length > RX_TO_MAX) out.downs = out.downs.slice(-RX_TO_MAX);
  }
  return { doc: out, changed };
}

// At the push: read the notes file only when a plane counts, judge, write only
// when it changed. A file that is there but cannot be read is left alone (it
// may hold notes this isolate cannot see). Never throws.
async function rxTakeoffNote(bucket, snap) {
  try {
    const iata = 'YQM';
    const nowMs = Date.now();
    if (!rxTakeoffAny(snap, nowMs, iata)) return;
    let doc = null;
    const obj = await bucket.get(RX_TAKEOFFS_KEY);
    if (obj) {
      try {
        doc = JSON.parse(typeof obj.text === 'function' ? await obj.text() : await new Response(obj.body).text());
      } catch (e) {
        return;
      }
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return;
    }
    const judged = rxTakeoffJudge(snap, nowMs, doc, iata);
    if (!judged.changed) return;
    await bucket.put(RX_TAKEOFFS_KEY, JSON.stringify(judged.doc), { httpMetadata: { contentType: 'application/json' } });
    rxTakeoffsSeen = {};
  } catch (e) {
    // dropped: the push answer does not change
  }
}

async function rxTakeoffs(request, env, iata) {
  const head = request.method === 'HEAD';
  const ref = Object.prototype.hasOwnProperty.call(RX_TRAFFIC, iata) ? RX_TRAFFIC[iata] : null;
  if (!ref) return new Response(head ? null : 'Not found', { status: 404, headers: RX_MISSING_HEADERS });
  if (!head && request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: Object.assign({ Allow: 'GET, HEAD' }, RX_MISSING_HEADERS) });
  }
  const nowMs = Date.now();
  const seen = Object.prototype.hasOwnProperty.call(rxTakeoffsSeen, iata) ? rxTakeoffsSeen[iata] : null;
  let body = seen && nowMs - seen.at >= 0 && nowMs - seen.at < RX_TO_CACHE_MS ? seen.body : null;
  if (!body) {
    const bucket = env && env.FIDS_PRIVATE;
    let doc = null;
    try {
      if (!bucket) throw new Error('no storage');
      const obj = await bucket.get(RX_TAKEOFFS_KEY);
      if (obj) {
        try {
          doc = JSON.parse(typeof obj.text === 'function' ? await obj.text() : await new Response(obj.body).text());
        } catch (e) {
          doc = null;
        }
      }
    } catch (e) {
      return new Response(head ? null : 'Unavailable', { status: 503, headers: RX_MISSING_HEADERS });
    }
    const nowS = nowMs / 1000;
    const clean = rxTakeoffClean(doc, nowS, iata);
    const takeoffs = clean.takeoffs.filter((n) => nowS - n.up <= RX_TO_SERVE_S).map((n) => ({ cs: n.cs, to: n.to, up: n.up }));
    // v24302 - the landings: 100 s after the touchdown, on the word of a
    // receiver that is on and pushed 60 s after it or later, by a PC whose
    // clock is right; the list is read only while there is one to hand out
    let landings = clean.downs.filter((n) => nowS - n.dn >= RX_LD_SURE_S && nowS - n.dn <= RX_TO_SERVE_S);
    if (landings.length) {
      let heard = 0;
      try {
        const last = await bucket.get(RX_NOW_KEY);
        const snap = last ? JSON.parse(typeof last.text === 'function' ? await last.text() : await new Response(last.body).text()) : null;
        const up = last && last.uploaded ? new Date(last.uploaded).getTime() / 1000 : 0;
        if (snap && snap.receiver === 'on' && rxNum(snap.now) && Math.abs(up - snap.now) <= RX_TO_SKEW_S) heard = Math.min(up, snap.now);
      } catch (e) {
        heard = 0;
      }
      landings = landings.filter((n) => heard - n.dn >= RX_LD_HEARD_S);
    }
    landings = landings.map((n) => ({ cs: n.cs, from: n.from, dn: n.dn }));
    body = JSON.stringify({ ap: iata, now: Math.round(nowS), takeoffs, landings });
    rxTakeoffsSeen[iata] = { at: nowMs, body };
  }
  return new Response(head ? null : body, { status: 200, headers: RX_TO_HEADERS });
}
