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
//                         somebody watched in the last 3 minutes, else 30 s
//     PUT    /rx/page     the page, at most 512 KB -> rx/page.html
//     DELETE /rx/page     the takedown: the page and the list are deleted
//   Each needs Authorization: Bearer <push key>. Only the key's SHA-256 is
//   here. A wrong or missing key, another method or another /rx/ path gets
//   exactly what an unknown path gets: on any other host this module answers
//   null and the request goes on through the Worker as if the route did not
//   exist; on the map's hosts it is the 404 above.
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
const RX_NOW_KEY = 'rx/now.json';
const RX_WATCH_KEY = 'rx/watch';
const RX_PUSH_MAX = 256 * 1024;
const RX_PAGE_MAX = 512 * 1024;
const RX_WATCHED_MS = 180 * 1000;
const RX_MARK_EVERY_MS = 60 * 1000;
const RX_PACE_WATCHED = 3;
const RX_PACE_IDLE = 30;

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

// When this isolate last wrote rx/watch.
let rxMarkedAt = -Infinity;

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
  if (!mapHost) return null;
  if (RX_SITE_FILES.includes(path) || RX_SITE_PREFIXES.some((p) => path.startsWith(p))) return null;
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (read && path === '/') return rxServe(request, env, RX_PAGE_KEY, RX_PAGE_HEADERS);
  if (read && path === '/now.json') {
    const res = await rxServe(request, env, RX_NOW_KEY, RX_DATA_HEADERS);
    // Only a list that was served is somebody watching: with no list (taken
    // down, or not sent yet) nothing is written and no pace is sped up.
    if (res.status === 200) {
      const marking = rxMarkWatch(env, ctx);
      if (marking) await marking;
    }
    return res;
  }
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

async function rxPush(request, path, env) {
  const method = request.method;
  const isPush = path === '/rx/push' && method === 'POST';
  const isPage = path === '/rx/page' && (method === 'PUT' || method === 'DELETE');
  if (!isPush && !isPage) return null;
  // Only the headers are read before the key is known to be right: a refused
  // request goes on untouched, body included.
  if (!(await rxKeyOk(request.headers.get('Authorization')))) return null;
  const bucket = env && env.FIDS_PRIVATE;
  if (!bucket) return rxReply(503, 'No storage');
  try {
    if (method === 'DELETE') {
      await bucket.delete([RX_PAGE_KEY, RX_NOW_KEY, RX_WATCH_KEY]);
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
    await bucket.put(RX_NOW_KEY, text, { httpMetadata: { contentType: 'application/json' } });
    let watchedAt = NaN;
    try {
      const watch = await bucket.head(RX_WATCH_KEY);
      if (watch && watch.uploaded) watchedAt = new Date(watch.uploaded).getTime();
    } catch (e) { /* no answer: the slow pace */ }
    const pace = Date.now() - watchedAt <= RX_WATCHED_MS ? RX_PACE_WATCHED : RX_PACE_IDLE;
    return new Response(JSON.stringify({ pace }), {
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
