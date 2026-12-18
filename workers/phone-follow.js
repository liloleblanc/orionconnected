// ═══════════════════════════════════════════════════════════════════════════
// THE PHONE'S FOLLOW-A-FLIGHT: GET|HEAD /follow/<FLIGHT>?ap=<IATA>&dir=arr|dep
// [&far=<IATA>][&ts=<scheduled time at ap, epoch ms>]
// on every host but the planes map's (the boards' own addresses)
//
// A flight opened on the phone (fids-current/app.html) is a small tracker:
// a map with where the plane is now, and its steps. Where the plane is comes
// from here, and only from what the Worker ALREADY holds. Nothing is asked
// upstream: no request of any kind leaves this module, nothing is written,
// and so a phone never spends a credit of any provider.
//   1. The Flightradar24 fixes the boards have already paid for. Every paid
//      /adsb/ answer is appended to its leg's track in KV by the proxy
//      (workers/fids-proxy.js acTrackAppend):
//        trkix:v1:<FR24 label>  the leg id, for each label acMemKeysFor names
//                               for a board number (AC1986 is also RV1986)
//        trk:v1:<leg id>        { f, o, d, pts: [lat, lon, alt ft, epoch s] }
//      The newest point of the leg that fits the flight (its two ends, when
//      the record names them; within 3 hours of now; within 18 hours of its
//      time at this airport) is the position; its heading and speed are read
//      off the point before it.
//   2. At an airport with our own receiver (RX_TRAFFIC: Moncton), the planes
//      of its last push inside the air traffic screen's limits
//      (rxFollowPlanes, workers/home-planes.js: direct ADS-B, within 60 km
//      and 18,000 ft, the lowest heights left off, airline callsigns only,
//      never a registration or a plane of a private owner). One plane whose
//      callsign is this flight's (its airline's prefixes, the digits of the
//      number, or the Jazz short form) is the position, and only as the
//      screen names a plane a flight of the board (traffic.js matchRow):
//      the flight's time here within 30 minutes past to 75 ahead for an
//      arrival, 60 past to 20 ahead for a departure, and never a plane whose
//      phase is the other way (a same-number through flight: PB923 in,
//      PB923 out). A plane with no phase may still be it.
// Of the two, the newer fix wins.
//
// The answer, never more than this:
//   { f, ap, st: 'ok', now (epoch s), next (s), pos }
//   pos  null, or { lat, lon, alt (ft), gs (kt, or null), hdg (deg, or
//        null), t (epoch s of the fix), gnd (on the ground), src ('fr24' |
//        'rx', so the map can credit its source as the maps do) }
// Never the FR24 leg id, an address, a registration, a callsign, an owner,
// the leg's track or where the receiver is. st 'none' when nothing is bound;
// a 503 with st 'err' when the store cannot be read. Each question is read
// at most once every 10 s per isolate and kept at the edge for 10 s; the
// store is read for a flight number at most once every 10 s per isolate,
// whatever the rest of the question.
// ═══════════════════════════════════════════════════════════════════════════
import { RX_HOSTS, RX_TRAFFIC, RX_NOW_KEY, rxFollowPlanes } from './home-planes.js';
import { acMemKeysFor, adsbRowMatches, liveKm } from './fids-proxy.js';

export const FOLLOW_PATH = /^\/follow\/([A-Za-z0-9]{2,8})$/;
// a board flight number (AC_FLIGHT_RE of workers/fids-proxy.js)
const FW_FLIGHT_RE = /^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/;
const FW_MAX_IDS = 3;
const FW_RECENT_S = 3 * 3600;   // a fix from the last 3 hours
const FW_AHEAD_S = 300;         // (a clock a little ahead)
const FW_LEG_S = 18 * 3600;     // and within 18 hours of the leg's time here
const FW_STEP_MIN_S = 5;        // heading and speed: from the point before,
const FW_STEP_MAX_S = 900;      // 5 s to 15 minutes earlier,
const FW_STEP_MIN_KM = 0.03;    // and 30 m away at least
const FW_MEMO_MS = 10000;
const FW_TS_MAX_MS = 36 * 3600000;   // a flight's time: within 36 hours of now
// The receiver names a plane a flight of the board as the air traffic screen
// does (fids-current/js/traffic.js matchRow): the flight's time here from
// LO seconds past to HI ahead.
const FW_RX_WIN = { arr: { lo: 1800, hi: 4500 }, dep: { lo: 3600, hi: 1200 } };
const FW_EDGE_S = 10;
// The callsign prefixes of each board airline the receiver may match (the
// proxy's ACMEM_KEY_CS and YQX_ICAO_IATA, read the other way round).
const FW_CS = {
  AC: ['ACA', 'JZA', 'ROU', 'PVL'], RV: ['ROU'], QK: ['JZA'], PB: ['PVL'],
  WS: ['WJA', 'WEN'], PD: ['POE'], F8: ['FLE'], TS: ['TSC'], WG: ['SWG'], PJ: ['SPM'],
  UA: ['UAL'], AA: ['AAL'], DL: ['DAL'],
};
const FW_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=' + FW_EDGE_S,
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};
const FW_ERR_HEADERS = Object.assign({}, FW_HEADERS, { 'Cache-Control': 'no-store' });
const FW_TEXT_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

// What this isolate answered last, per question: { at, body }; and the
// track records it read last, per flight number: { at, recs }.
let fwMemo = new Map();
let fwRecMemo = new Map();
// For the tests: forget what was read.
export function _phoneFollowReset() {
  fwMemo = new Map();
  fwRecMemo = new Map();
}

// The route. Returns a Response, or null for a request that is not this
// module's (the Worker then answers it as it always did).
export async function phoneFollow(request, env, ctx) {
  const url = new URL(request.url);
  const m = FOLLOW_PATH.exec(url.pathname);
  if (!m) return null;
  const host = String(url.hostname || '').toLowerCase().replace(/\.$/, '');
  if (RX_HOSTS.includes(host)) return null;
  const head = request.method === 'HEAD';
  if (!head && request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: Object.assign({ Allow: 'GET, HEAD' }, FW_TEXT_HEADERS) });
  }
  const q = fwQuestion(m[1], url.searchParams);
  if (!q) return new Response(head ? null : 'Bad request', { status: 400, headers: FW_TEXT_HEADERS });
  const key = [q.f, q.ap, q.dir, q.far, q.ts].join('|');
  const memo = fwMemo.get(key);
  if (memo && Date.now() - memo.at < FW_MEMO_MS) return fwReply(head, 200, memo.body);
  // the edge's copy, when this question was answered here in the last 10 s
  const edge = (!head && typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;
  const edgeKey = edge ? new Request(url.origin + '/follow/' + q.f + '?k=' + encodeURIComponent(key)) : null;
  if (edge) {
    try {
      const hit = await edge.match(edgeKey);
      if (hit) return hit;
    } catch (e) {}
  }
  const nowS = Math.floor(Date.now() / 1000);
  const kv = env && env.FIDS_LIVE_FLIGHTS && typeof env.FIDS_LIVE_FLIGHTS.get === 'function' ? env.FIDS_LIVE_FLIGHTS : null;
  const bucket = env && env.FIDS_PRIVATE && typeof env.FIDS_PRIVATE.get === 'function' ? env.FIDS_PRIVATE : null;
  const ref = fwRxRef(q);
  if (!kv && !(bucket && ref)) return fwReply(head, 200, { f: q.f, ap: q.ap, st: 'none', now: nowS, next: 60, pos: null });
  let fr = null;
  try {
    fr = kv ? fwFr24(await fwRecordsMemo(kv, q.f), q, nowS) : null;
  } catch (e) {
    return fwReply(head, 503, { f: q.f, ap: q.ap, st: 'err', now: nowS, next: 30, pos: null });
  }
  let rx = null;
  // (the receiver names a flight only near its time: no time asked, nothing read)
  if (bucket && ref && q.ts) {
    try { rx = fwRx(await rxFollowPlanes(await bucket.get(RX_NOW_KEY), ref), q, nowS); } catch (e) { rx = null; }
  }
  const pos = (fr && rx) ? (rx.t >= fr.t ? rx : fr) : (fr || rx);
  const body = { f: q.f, ap: q.ap, st: 'ok', now: nowS, next: pos ? 10 : 30, pos };
  // (a phone asks about one flight at a time: a memo that grows past 128 starts again)
  if (fwMemo.size >= 128) fwMemo = new Map();
  fwMemo.set(key, { at: Date.now(), body });
  const res = fwReply(head, 200, body);
  if (edge) {
    const put = edge.put(edgeKey, res.clone()).catch(() => {});
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(put);
  }
  return res;
}

function fwReply(head, status, body) {
  return new Response(head ? null : JSON.stringify(body), { status, headers: status === 200 ? FW_HEADERS : FW_ERR_HEADERS });
}

// The question: a board flight number, this airport, the direction; the other
// end and the scheduled time when the phone knows them. null when any part is
// not what it must be.
function fwQuestion(rawF, sp) {
  const f = String(rawF || '').toUpperCase();
  if (!FW_FLIGHT_RE.test(f)) return null;
  const ap = String(sp.get('ap') || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(ap)) return null;
  const dir = String(sp.get('dir') || '');
  if (dir !== 'arr' && dir !== 'dep') return null;
  const farRaw = String(sp.get('far') || '').toUpperCase();
  if (farRaw && !/^[A-Z]{3}$/.test(farRaw)) return null;
  // its time here, epoch ms (13 digits), within 36 hours of now
  const tsRaw = String(sp.get('ts') || '');
  if (tsRaw && !/^\d{13}$/.test(tsRaw)) return null;
  if (tsRaw && Math.abs(Number(tsRaw) - Date.now()) > FW_TS_MAX_MS) return null;
  // (to the minute: one edge copy for every phone asking about this flight)
  const ts = tsRaw ? Math.floor(Number(tsRaw) / 60000) * 60000 : 0;
  return { f, ap, dir, far: farRaw, ts };
}

// The receiver's airport for this flight: this airport, else the other end.
function fwRxRef(q) {
  const has = (c) => !!c && Object.prototype.hasOwnProperty.call(RX_TRAFFIC, c);
  return has(q.ap) ? RX_TRAFFIC[q.ap] : has(q.far) ? RX_TRAFFIC[q.far] : null;
}

// fwRecords, read at most once every 10 s per flight number (the far end and
// the time asked change the question, not what the store holds)
async function fwRecordsMemo(kv, f) {
  const got = fwRecMemo.get(f);
  if (got && Date.now() - got.at < FW_MEMO_MS) return got.recs;
  const recs = await fwRecords(kv, f);
  if (fwRecMemo.size >= 128) fwRecMemo = new Map();
  fwRecMemo.set(f, { at: Date.now(), recs });
  return recs;
}

// The track records filed for a board number: the leg ids under every label
// acMemKeysFor names for it (each id once, at most three), then each track.
async function fwRecords(kv, f) {
  const ids = [];
  for (const name of acMemKeysFor(f)) {
    const id = await kv.get('trkix:v1:' + name);
    if (typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id) && !ids.includes(id)) ids.push(id);
    if (ids.length >= FW_MAX_IDS) break;
  }
  const recs = [];
  for (const id of ids) {
    const rec = await kv.get('trk:v1:' + id, { type: 'json' });
    if (rec && typeof rec === 'object' && Array.isArray(rec.pts)) recs.push(rec);
  }
  return recs;
}

const fwNum = (v) => typeof v === 'number' && Number.isFinite(v);
const fwPoint = (p) => Array.isArray(p) && p.length >= 4 && fwNum(p[0]) && fwNum(p[1]) && fwNum(p[2]) && fwNum(p[3])
  && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

// Of the records, the leg of this flight (its ends, where the record names
// them), and its newest point in time.
function fwFr24(recs, q, nowS) {
  const up = (v) => String(v == null ? '' : v).toUpperCase();
  let best = null;
  let bestPts = null;
  for (const rec of recs) {
    const o = up(rec.o);
    const d = up(rec.d);
    if (q.dir === 'arr' && ((d && d !== q.ap) || (q.far && o && o !== q.far))) continue;
    if (q.dir === 'dep' && ((o && o !== q.ap) || (q.far && d && d !== q.far))) continue;
    const pts = rec.pts.filter((p) => fwPoint(p) && p[3] >= nowS - FW_RECENT_S && p[3] <= nowS + FW_AHEAD_S
      && (!q.ts || Math.abs(p[3] - q.ts / 1000) <= FW_LEG_S)).sort((a, b) => a[3] - b[3]);
    if (!pts.length) continue;
    if (!best || pts[pts.length - 1][3] > best[3]) { best = pts[pts.length - 1]; bestPts = pts; }
  }
  if (!best) return null;
  let gs = null;
  let hdg = null;
  for (let i = bestPts.length - 2; i >= 0; i--) {
    const p = bestPts[i];
    const dt = best[3] - p[3];
    if (dt < FW_STEP_MIN_S) continue;
    if (dt > FW_STEP_MAX_S) break;
    const km = liveKm(p[0], p[1], best[0], best[1]);
    if (!(km >= FW_STEP_MIN_KM)) continue;
    gs = Math.round(km / 1.852 / (dt / 3600));
    hdg = Math.round(fwBearing(p[0], p[1], best[0], best[1]));
    break;
  }
  return {
    lat: Math.round(best[0] * 1e5) / 1e5,
    lon: Math.round(best[1] * 1e5) / 1e5,
    alt: Math.max(0, Math.round(best[2])),
    gs,
    hdg,
    t: Math.round(best[3]),
    gnd: best[2] <= 0,
    src: 'fr24',
  };
}

// The receiver's plane that is this flight: exactly one, else none. Only
// near the flight's time here, and never a plane going the other way.
function fwRx(got, q, nowS) {
  if (!got || got.st !== 'live' || !Array.isArray(got.planes)) return null;
  const t = q.ts / 1000;
  const win = FW_RX_WIN[q.dir];
  if (!t || !win || t < nowS - win.lo || t > nowS + win.hi) return null;
  const other = q.dir === 'arr' ? 'dep' : 'arr';
  const f = q.f;
  const pre = (f.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])/) || [])[1] || '';
  const allow = FW_CS[pre] || [];
  if (!allow.length) return null;
  const hits = got.planes.filter((p) => p && typeof p.cs === 'string' && allow.includes(p.cs.slice(0, 3))
    && p.ph !== other && adsbRowMatches('flight', f, { flight: '', callsign: p.cs }));
  if (hits.length !== 1) return null;
  const p = hits[0];
  return { lat: p.lat, lon: p.lon, alt: p.alt, gs: p.gs, hdg: p.hdg, t: nowS - Math.max(0, p.ago || 0), gnd: false, src: 'rx' };
}

function fwBearing(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r);
  const x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
