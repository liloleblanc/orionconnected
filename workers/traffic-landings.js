// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN'S LANDINGS: GET|HEAD /traffic/<IATA>/landings?f=<flight>[,<flight>]
// on every host but the planes map's (the boards' own addresses)
//
// The boards' air traffic screen (fids-current/js/traffic.js) draws a matched
// arrival down to the runway from the airport receiver (/traffic/<IATA>,
// workers/home-planes.js), then on the ground to its stand on the gate maps'
// own taxi model. Whether that arrival really landed, and when it reached
// which part of the apron, comes from here: the Flightradar24 fixes the
// boards have ALREADY paid for. Every paid /adsb/ answer is appended to its
// leg's track in KV by the proxy (workers/fids-proxy.js acTrackAppend, with
// the landing notes of liveMoveJudge on it: mv { ap, dn, up, st }). This route
// only reads those records:
//   trkix:v1:<FR24 label>  the leg id, for each label acMemKeysFor names for
//                          a board number (AC1986 is also filed as RV1986)
//   trk:v1:<leg id>        the points [lat, lon, alt ft, epoch s] and mv
// Nothing is asked upstream (no request of any kind leaves this module), and
// nothing is written anywhere. The receiver's planes never come in here, and
// these points never go out through /traffic/<IATA>: the two meet only on the
// screen, where one plane changes where its drawn position comes from.
//
// So it costs no credit, and it only knows an arrival some board was already
// following near the field (a Moncton gate screen's own inbound, or another
// arrival at its door). For any other the answer holds no points, and the
// screen fades the plane before the runway, as it always did.
//
// Asked with at most two flight numbers (board numbers, AC1986). The answer:
//   { ap, st: 'ok', now (this Worker's clock, epoch s), next: 10, legs }
// and per flight asked:
//   { f, air, dn, st, gnd }
//   air  the newest airborne point within 15 nm of the airport and 20
//        minutes, [lat, lon, alt ft, t], else null
//   dn   the touchdown FR24 fixes noted at this airport (epoch s), else 0
//   st   the time they put it on its stand, else 0
//   gnd  the 6 newest points on the ground within 3 nm, from a minute before
//        air (or the last 20 minutes), oldest first, [lat, lon, t]
// Never the FR24 leg id, an address, a registration or a callsign.
// st 'none' (and no legs) when the store is not bound; a 503 with st 'err'
// when it cannot be read. Each flight is read at most once every 10 s per
// isolate (at most 3 index reads and 3 track reads).
// ═══════════════════════════════════════════════════════════════════════════
import { RX_HOSTS, RX_TRAFFIC } from './home-planes.js';
import { acMemKeysFor, liveKm } from './fids-proxy.js';

export const TRAFFIC_LAND_PATH = /^\/traffic\/([A-Z]{3})\/landings$/;
// a board flight number (AC_FLIGHT_RE of workers/fids-proxy.js)
const TL_FLIGHT_RE = /^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/;
const TL_MAX_FLIGHTS = 2;
const TL_MAX_IDS = 3;
const TL_LEG_KM = 27.8;        // 15 nm: the leg is this airport's
const TL_LEG_S = 1800;         // and seen here within 30 minutes
const TL_AIR_KM = 27.8;        // the newest airborne point: within 15 nm
const TL_AIR_S = 1200;         // and 20 minutes
const TL_GND_KM = 5.556;       // points on the ground: within 3 nm
const TL_GND_MAX = 6;
const TL_GND_BEFORE_AIR_S = 60;
const TL_MEMO_MS = 10000;
const TL_NEXT_S = 10;
const TL_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};
const TL_TEXT_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

// What this isolate read last, per airport and flight: { at, leg }.
let tlMemo = new Map();
// For the tests: forget what was read.
export function _trafficLandingsReset() {
  tlMemo = new Map();
}

// The route. Returns a Response, or null for a request that is not this
// module's (the Worker then answers it as it always did).
export async function trafficLandings(request, env, ctx) {
  const url = new URL(request.url);
  const m = TRAFFIC_LAND_PATH.exec(url.pathname);
  if (!m) return null;
  const host = String(url.hostname || '').toLowerCase().replace(/\.$/, '');
  if (RX_HOSTS.includes(host)) return null;
  const iata = m[1];
  const head = request.method === 'HEAD';
  const ref = Object.prototype.hasOwnProperty.call(RX_TRAFFIC, iata) ? RX_TRAFFIC[iata] : null;
  if (!ref) return new Response(head ? null : 'Not found', { status: 404, headers: TL_TEXT_HEADERS });
  if (!head && request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: Object.assign({ Allow: 'GET, HEAD' }, TL_TEXT_HEADERS) });
  }
  const flights = tlFlights(url.searchParams.get('f'));
  if (!flights.length) return new Response(head ? null : 'Bad request', { status: 400, headers: TL_TEXT_HEADERS });
  const nowS = Math.floor(Date.now() / 1000);
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  if (!kv || typeof kv.get !== 'function') return tlReply(head, 200, { ap: iata, st: 'none', now: nowS, next: 60, legs: [] });
  try {
    const legs = [];
    for (const f of flights) legs.push(await tlLeg(kv, iata, ref, f, nowS));
    return tlReply(head, 200, { ap: iata, st: 'ok', now: nowS, next: TL_NEXT_S, legs });
  } catch (e) {
    return tlReply(head, 503, { ap: iata, st: 'err', now: nowS, next: 30, legs: [] });
  }
}

function tlReply(head, status, body) {
  return new Response(head ? null : JSON.stringify(body), { status, headers: TL_HEADERS });
}

// The flights asked for: upper case, no spaces, board numbers only, each
// once, at most two.
function tlFlights(raw) {
  const out = [];
  for (const one of String(raw || '').split(',')) {
    const f = one.toUpperCase().replace(/\s+/g, '');
    if (!TL_FLIGHT_RE.test(f) || out.includes(f)) continue;
    out.push(f);
    if (out.length >= TL_MAX_FLIGHTS) break;
  }
  return out;
}

const tlNum = (v) => typeof v === 'number' && Number.isFinite(v);
const tlPoint = (q) => Array.isArray(q) && q.length >= 4 && tlNum(q[0]) && tlNum(q[1]) && tlNum(q[3]);

// One flight: its leg near this airport, read from the store (or from this
// isolate's last read, when under 10 s old).
async function tlLeg(kv, iata, ref, f, nowS) {
  const key = iata + '|' + f;
  const memo = tlMemo.get(key);
  if (memo && Date.now() - memo.at < TL_MEMO_MS) return memo.leg;
  const leg = tlPick(await tlRecords(kv, f), iata, ref, f, nowS);
  // (a handful of arrivals a day: a memo that grows past 64 starts again)
  if (tlMemo.size >= 64) tlMemo = new Map();
  tlMemo.set(key, { at: Date.now(), leg });
  return leg;
}

// The track records filed for a board number: the leg ids under every label
// acMemKeysFor names for it (each id once, at most three), then each track.
async function tlRecords(kv, f) {
  const ids = [];
  for (const name of acMemKeysFor(f)) {
    const id = await kv.get('trkix:v1:' + name);
    if (typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id) && !ids.includes(id)) ids.push(id);
    if (ids.length >= TL_MAX_IDS) break;
  }
  const recs = [];
  for (const id of ids) {
    const rec = await kv.get('trk:v1:' + id, { type: 'json' });
    if (rec && typeof rec === 'object' && Array.isArray(rec.pts)) recs.push(rec);
  }
  return recs;
}

// Of the records, the one of a leg to this airport (or with no destination
// on file) seen within 15 nm in the last 30 minutes, the most recently seen;
// and what the screen needs of it.
function tlPick(recs, iata, ref, f, nowS) {
  const near = (q, km) => liveKm(q[0], q[1], ref.lat, ref.lon) <= km;
  let best = null;
  let bestT = -1;
  for (const rec of recs) {
    if (rec.d != null && String(rec.d).toUpperCase() !== iata) continue;
    for (const q of rec.pts) {
      if (!tlPoint(q) || q[3] < nowS - TL_LEG_S || q[3] > nowS + 300 || !near(q, TL_LEG_KM)) continue;
      if (q[3] > bestT) { bestT = q[3]; best = rec; }
    }
  }
  const leg = { f, air: null, dn: 0, st: 0, gnd: [] };
  if (!best) return leg;
  let air = null;
  for (const q of best.pts) {
    if (!tlPoint(q) || !tlNum(q[2]) || !(q[2] > 0) || q[3] < nowS - TL_AIR_S || q[3] > nowS + 300 || !near(q, TL_AIR_KM)) continue;
    if (!air || q[3] > air[3]) air = [q[0], q[1], q[2], q[3]];
  }
  const from = air ? air[3] - TL_GND_BEFORE_AIR_S : nowS - TL_AIR_S;
  const gnd = best.pts
    .filter((q) => tlPoint(q) && q[2] === 0 && q[3] >= from && q[3] <= nowS + 300 && near(q, TL_GND_KM))
    .map((q) => [q[0], q[1], q[3]])
    .sort((a, b) => a[2] - b[2])
    .slice(-TL_GND_MAX);
  const mv = best.mv && typeof best.mv === 'object' ? best.mv : null;
  const here = !!mv && String(mv.ap || '').toUpperCase() === iata;
  leg.air = air;
  leg.dn = here && tlNum(mv.dn) && mv.dn > 0 ? mv.dn : 0;
  leg.st = here && tlNum(mv.st) && mv.st > 0 ? mv.st : 0;
  leg.gnd = gnd;
  return leg;
}
