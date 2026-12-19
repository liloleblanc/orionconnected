/* ═══════════════════════════════════════════════════════════════════════════
   THE AIR TRAFFIC SCREEN (traffic.html)

   The planes arriving at, leaving and flying near one airport, on a map of it,
   with a list beside the map. Only an airport in window.FIDS_TRAFFIC_AIRPORTS
   (fids-core.js; the same list as RX_TRAFFIC in workers/home-planes.js) has
   one: Moncton first.

   WHERE THE PLANES COME FROM: two same-origin routes, and nothing else.
   /traffic/<IATA> (workers/home-planes.js rxTraffic) answers with the
   airport receiver's own direct ADS-B positions, already filtered to the
   traffic of this airport and measured from the airport: an id that changes
   every day, position, height, speed, track, climb rate, how old the position
   is and the phase. An airline flight also carries its callsign and type.
   /traffic/<IATA>/landings (workers/traffic-landings.js) answers, for at most
   two arrivals of the board that this screen draws near the field, with the
   FR24 fixes of that leg the boards have ALREADY paid for, read from what the
   Worker keeps: never asked for, so no credit is spent. The two never meet in
   a store; they meet only here, where one plane changes where its drawn
   position comes from. This screen asks no other source for a position, a
   type or a registration, and keeps nothing.

   EVIDENCE ONLY. A plane is drawn where its last position puts it, carried on
   along its track for at most 25 s (30 s while it lands) and then faded out,
   never frozen in place. A plane that is landing is carried down the runway
   course and faded before it is within 400 m of the threshold, unless it has
   THE FULL LANDING. The receiver loses an arrival somewhere between 350 and
   700 ft, 30 to 60 s before it touches down, so the receiver's own
   established final is the evidence that it lands: its last position on the
   final of one runway end, within 7 km of the threshold, on that course and
   coming down (at least 200 ft/min: one holding its height there is circling,
   flying a circuit or passing over, and fades as before; never climbing, and
   not within five minutes of a go-around).
   At the moment that plane would start to fade, it is drawn on instead, on
   the gate maps' own taxi model (fids-core.js _taxiPlan, on the airport's
   taxiways in /data/taxi/<IATA>.json, the de-icing pads left out): touchdown
   450 m in and the roll-out down the runway centreline. An arrival that
   matches one flight of the board with a gate on the board then goes off at
   a real exit, along the taxiways to the stand the gate maps give its gate,
   is held there a minute and faded. Any other (no gate on its row, or no
   flight of the board: a private plane, a medevac, a flight the board does
   not carry) slows to taxi speed on the runway and is faded there: never
   drawn off the runway, on the apron or at a stand. FR24 fixes of the leg,
   when the boards already have them, re-time it: in the air, on the ground
   (with a gate, they may send it to the stand they show; with none, only a
   fix on its roll-out counts), and, with a stand, FR24 on its stand or the
   board's Arrived fade it sooner. The receiver hearing it again still on its
   way in re-times it, and a go-around (the receiver hears it climbing again,
   or FR24 has it in the air again) or the receiver hearing it anywhere else
   (off its final: a circle to another runway, or over the runway no lower
   than it was handed off at) ends it at once.
   No other plane is ever drawn on the ground, and the board's own words
   (Landed, Arrived) never come from this drawing.
   A plane is named only when a flight on the board matches its callsign, or
   by its airline when the callsign is one of a known airline; any other is a
   plane, or a small plane, with no number.

   THRIFT. One request at a time, only while the page is on screen, every 5 s
   while a plane is shown, every 10 s when nothing is shown but a flight is
   due, else every 30 s (60 s in the small hours), never faster than the
   route asks (its next). The landings are asked at most every 10 s, and only
   while a matched arrival is near, landing or on the ground.

   The pure parts (the type, the size of the picture, the carry along the
   track, the landing, the ground phase, the state words, the camera, the
   pace, the matching and the names) are plain functions on FidsTraffic,
   tested in tests/traffic-screen.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  var api = factory(root);
  try { root.FidsTraffic = api; } catch (e) {}
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  // ── constants ──────────────────────────────────────────────────────────
  var RAD = Math.PI / 180;
  // metres a picture pixel stands for, for every type: the pictures keep the
  // sizes of the types against each other at every zoom
  var MPP_T = 0.8795;
  // the picture box of a plane, in screen pixels, by the zoom of the map:
  // 56 px while the map shows the area (zoom 11 and out), down to 38 px on
  // a final (zoom 13 and in). At 76 px at every zoom, a plane on a final
  // was drawn longer than a quarter of the runway: a mother ship over the
  // field. The icon box keeps the largest size; the picture is centred in it.
  var PLANE_BOX = 56, PLANE_BOX_FINAL = 38;
  var PLANE_BOX_ZFAR = 11, PLANE_BOX_ZNEAR = 13;
  var DR_CAP_S = 25, DR_CAP_LANDING_S = 30;
  var TURN_MAX_DPS = 3, TURN_FOR_S = 10;
  var FADE_IN_S = 0.8, FADE_OUT_S = 1.5, FRESH_S = 15;
  var BLEND_S = 3, SNAP_KM = 2;
  var SLEW_DPS = 60;
  var BANK_MAX = 25, BANK_EASE_S = 0.8;
  var LIST_MAX = 6, KEEP_MAX = 20;
  // the final is framed one zoom under the airport photo (it starts at
  // zoom 14, _GATE_PHOTO_MINZ): at 14 the photo showed only as a square in
  // a corner of the frame, the rest of it forest; at 13 the whole frame is
  // the street map, the runway and the final on it
  var IDLE_Z = 15, AREA_ZMIN = 9, AREA_ZMAX = 13, FINAL_Z = 13;
  var FINAL_OUT_KM = 3.0, FINAL_NEAR_KM = 9;
  var FINAL_ENTER_MS = 4000, FINAL_HOLD_MS = 12000, SHOT_STABLE_MS = 20000;
  var LAND_STOP_M = 400, LAND_FADE_BY_S = 28.5;
  // a plane that is not landing, low and near a runway end, is carried no
  // closer than 400 m to that end (the same stop as a landing): never along
  // the runway
  var LOW_ALT_FT = 1500, LOW_NEAR_KM = 5;
  // such a plane is held there and faded once its last position is 12 s old
  // (never sooner: positions come every 5 to 10 s, and a plane must not blink)
  var LOW_HOLD_S = 12;
  // what a dropped plane leaves behind for ten minutes (histMemo)
  var MEMO_S = 600;
  // THE FULL LANDING (the ground phase): the landings asked at most every
  // 10 s; FR24 watching the leg (landWatch: its fixes will confirm and re-time
  // it, it is not needed for the handoff) means an airborne fix within 15 nm
  // no more than 300 s before the last receiver position, or a touchdown
  // noted in the last 10 minutes; the handoff only from within 7 km of the
  // threshold; a re-time of more than 180 s is not believed; at the stand a
  // minute, 15 s once FR24 or the board says it is on its stand, and never
  // more than five minutes past the plan; a go-around is a climb of 300
  // ft/min, or 150 ft over the height it was handed off or last timed at;
  // the landings are asked for an arriving plane once it is within 30 km; no
  // handoff 15 s or more after the moment it was due (a page that was off
  // screen)
  var LAND_ASK_S = 10, WATCH_S = 300, WATCH_KM = 27.8, HANDOFF_KM = 7, RETIME_MAX_S = 180;
  var STAND_HOLD_S = 60, STAND_DONE_S = 15, GROUND_MAX_S = 300, GA_FT = 150, GA_FPM = 300;
  // a plane handed off is coming down: at least 200 ft/min at its last
  // position (a final is flown at 500 to 900). One holding its height on a
  // final is not landing there: a circle to the other runway at the circling
  // height, a circuit or an overflight along the runway; it fades before the
  // runway as any other plane
  var DESC_FPM = -200;
  var DN_RECENT_S = 600, LAND_NEAR_KM = 30, HANDOFF_LATE_S = 15;
  // THE RUNWAY ONLY (rollPlan), for a plane with no stand to go to: it
  // slows to the taxi speed of the gate maps (10.3 m/s, 20 kt), rolls 15 m
  // more at that speed and is faded over them (1.5 s), never closer than
  // 60 m to the far end of the runway: still on it
  var TAXI_MPS = 10.3, ROLL_FAR_M = 60, ROLL_FADE_M = 15;
  // FR24 on the ground: on the route within 60 m; at another stand within
  // 25 m of it and at least 15 m nearer to it than to ours (the Moncton
  // stands are 33 to 50 m apart: one stand over is a stand mismatch to put
  // right, half way between two is not); in the air more than 30 s after
  // the model touched down
  var GND_ROUTE_M = 60, GND_STAND_M = 25, GND_STAND_GAP_M = 15, GND_AIR_AFTER_S = 30;
  // ON THE WAY IN (wayIn): within half a nautical mile of the extended
  // centreline, from 6 nm out to the far end of the runway, and at most
  // 500 ft (an FR24 fix) or 300 ft (a receiver position) over a 3-degree
  // path drawn through the receiver height it was handed off or last timed
  // at. Both heights are the transponder own pressure height, so a
  // low-pressure day and the field elevation shift both alike. With no such
  // height, the path is drawn from the threshold with 1,500 ft more.
  var WAYIN_SIDE_M = 926, WAYIN_OUT_M = 11100, PATH_FT_M = 0.172, AIR_PATH_FT = 500, RX_PATH_FT = 300, PRESS_ALLOW_FT = 1500;
  var WAYIN_TRK = 15;
  // the camera on the ground: the gate maps' ladder by what is left to the
  // stand, zoom 15, 16 under 700 m, 17 under 220 m
  var GROUND_Z16_M = 700, GROUND_Z17_M = 220;
  // THE CAMERA BUTTONS: Follow (the camera picks its shot, and a tap on a
  // plane of the list follows that plane) or Wide view (every plane in
  // sight, never closer than zoom 12, the airport at 12 when the sky is
  // empty). The choice is kept on this screen and can be set in the address
  // (cam=follow or cam=wide). A zoom or a drag by hand stops the camera until
  // Follow or Wide view is tapped again. A plane followed by a tap is framed
  // at 12 in the air, at 13 on its final, and on the ground as any other.
  // The buttons are hidden at load and come with a touch, move or key; they
  // go away 8 s after the last one (a wall screen or a stream nobody touches
  // never shows them), and stay while the camera is stopped or a plane is
  // followed. On a phone they always show (traffic.css).
  var CAM_MODES = ['follow', 'wide'], CAM_STORE = 'trafficCam:';
  var WIDE_ZMAX = 12, PIN_Z = 12, ZOOM_MIN = 8, ZOOM_MAX = 18, CTL_HIDE_MS = 8000;
  // a press on the list holds its repaint at most 1.5 s
  var LIST_HOLD_MS = 1500;
  var STATE_ORDER = { landing: 0, landed: 1, takingoff: 2, arriving: 3, departing: 4, nearby: 5 };
  var STATE_KEY = { landing: 'trafficLanding', landed: 'stLanded', takingoff: 'trafficTakingOff', arriving: 'trafficArriving', departing: 'trafficDeparting', nearby: 'trafficNearby' };
  // the type codes of the register that name the series in their second
  // group (the E-jets): ERJ 170-200 is the E175, ERJ 190-300 the E190-E2
  var ERJ_PRE = { '1701': 'E70', '1702': 'E75', '1901': 'E90', '1902': 'E95', '1903': '290', '1904': '295' };
  var CL600 = { '2B19': 'CR2', '2C10': 'CR7', '2C11': 'CR5', '2D15': 'CR9', '2D24': 'CR9', '2E25': 'CRK' };
  var CRJ = { '100': 'CR1', '200': 'CR2', '440': 'CR2', '550': 'CR5', '700': 'CR7', '705': 'CR9', '900': 'CR9', '1000': 'CRK' };
  var B737 = { '2': '732', '3': '733', '4': '734', '5': '735', '6': '736', '7': '73G', '8': '738', '9': '739' };
  var MAX737 = { '7': '7M7', '8': '7M8', '9': '7M9', '10': '7MJ' };
  var B787 = { '8': '788', '9': '789', '10': '78J' };
  var A330 = { '2': '332', '3': '333', '8': '338', '9': '339' };
  var A340 = { '2': '342', '3': '343', '5': '345', '6': '346' };
  var EJET = { '170': 'E70', '175': 'E75', '190': 'E90', '195': 'E95' };
  var EJET2 = { '175': '297', '190': '290', '195': '295' };
  // the picture and the size of a plane whose type is not known, by its
  // emitter category (A1 light, A2 small, A3 large, A4 757-sized, A5 heavy,
  // A6 high performance; A0 or none: no information)
  var CAT_FALLBACK = {
    A1: { art: 'prop', dims: [8.5, 11] },
    A2: { art: 'prop', dims: [17.6, 17.7] },
    A3: { art: 'jet', dims: [38, 35] },
    A4: { art: 'jet', dims: [47.3, 41.1] },
    A5: { art: 'jet', dims: [63.7, 60.3] },
    A6: { art: 'jet', dims: [17, 11] }
  };
  var CAT_NONE = { art: 'prop', dims: [17.6, 17.7] };

  // ── small helpers ──────────────────────────────────────────────────────
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function norm360(d) { return ((d % 360) + 360) % 360; }
  function angSigned(d) { return ((d % 360) + 540) % 360 - 180; }
  function angDiff(a, b) { return Math.abs(angSigned(a - b)); }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function kmBetween(a, b) {
    var dLa = (b[0] - a[0]) * RAD, dLo = (b[1] - a[1]) * RAD;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * 6371.0 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    var y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD);
    var x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD);
    return norm360(Math.atan2(y, x) / RAD);
  }
  // A point nm away on a bearing (the gate maps own _gcDestPt when loaded).
  function destNm(a, brg, nm) {
    if (typeof _gcDestPt === 'function') return _gcDestPt(a, brg, nm);
    var R = 3440.065, dr = nm / R, br = brg * RAD, la1 = a[0] * RAD, lo1 = a[1] * RAD;
    var la2 = Math.asin(Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(br));
    var lo2 = lo1 + Math.atan2(Math.sin(br) * Math.sin(dr) * Math.cos(la1), Math.cos(dr) - Math.sin(la1) * Math.sin(la2));
    return [la2 / RAD, ((lo2 / RAD + 540) % 360) - 180];
  }
  function destKm(a, brg, km) { return destNm(a, brg, km / 1.852); }
  // Web Mercator pixels of the 256 px tiles at zoom z
  function worldPx(ll, z) {
    var s = 256 * Math.pow(2, z), la = clamp(ll[0], -85, 85) * RAD;
    return { x: (ll[1] + 180) / 360 * s, y: (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * s };
  }
  function fitsAt(points, center, z, w, h, frac) {
    var c = worldPx(center, z);
    for (var i = 0; i < points.length; i++) {
      var q = worldPx(points[i], z);
      if (Math.abs(q.x - c.x) > w * frac / 2 || Math.abs(q.y - c.y) > h * frac / 2) return false;
    }
    return true;
  }
  function esc(v) {
    if (typeof fidsEscHtml === 'function') return fidsEscHtml(v);
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\x22/g, '&quot;').replace(/\x27/g, '&#39;');
  }

  // ── the type and its picture ───────────────────────────────────────────
  // The register names a type its own way (DHC-8 402 NG, A321 271NXSL,
  // ERJ 170-200 SU, CL-600-2D24, 737 8H4). The forms the boards do not read
  // are turned into a type code here; every other goes to aircraftCodeToIata.
  // Only a code whose size the map knows (_MAP_PLANE_DIMS) is kept.
  function typeCodeOf(raw) {
    var t = String(raw == null ? '' : raw).trim();
    if (!t) return '';
    var s = t.replace(/^(airbus|boeing|embraer|bombardier|de ?havilland|dehavilland)\s+/i, '');
    var m;
    if ((m = /^ERJ[\s-]?(170|190)[\s-]?([1-4])00/i.exec(s))) return ERJ_PRE[m[1] + m[2]] || '';
    if ((m = /^BD-?500-?1A1([01])/i.exec(s))) return m[1] === '0' ? '221' : '223';
    if ((m = /^A220[\s-]?(100|300)/i.exec(s))) return m[1] === '100' ? '221' : '223';
    if ((m = /^CL-?600-?(2B19|2C10|2C11|2D15|2D24|2E25)/i.exec(s))) return CL600[m[1].toUpperCase()];
    if ((m = /^CRJ[\s-]?(1000|100|200|440|550|700|705|900)/i.exec(s))) return CRJ[m[1]];
    if ((m = /^DHC-?8[\s-]?([1-4])\d\d/i.exec(s))) return 'DH' + m[1];
    if ((m = /^737[\s-]?MAX[\s-]?(10|7|8|9)/i.exec(s)) || (m = /^737-(10|7|8|9)$/i.exec(s))) return MAX737[m[1]];
    if ((m = /^787[\s-]?(10|8|9)/i.exec(s))) return B787[m[1]];
    if ((m = /^(7[3-7]7)[\s-]?(\d)[0-9A-Z]{2}(ER|LR)?/i.exec(s))) {
      var fam = m[1], d = m[2], x = String(m[3] || '').toUpperCase();
      if (fam === '737') return B737[d] || '';
      if (fam === '747') return d === '4' ? '744' : d === '8' ? '748' : '';
      if (fam === '757') return d === '2' ? '752' : d === '3' ? '753' : '';
      if (fam === '767') return (d === '2' || d === '3' || d === '4') ? '76' + d : '';
      if (fam === '777') return d === '2' ? (x === 'LR' ? '77L' : '772') : d === '3' ? (x === 'ER' ? '77W' : '773') : '';
    }
    if (/^777[\s-]?F/i.test(s)) return '77L';
    if ((m = /^A-?(31[89]|32[01]|33[0-9]|340|350|380)(?:[\s-]?(\d{3,4}))?([A-Z]*)/i.exec(s))) {
      var f = m[1], code = m[2] || '', tail = String(m[3] || '').toUpperCase();
      if (f === '350') return code.indexOf('10') === 0 ? '351' : '359';
      if (f === '380') return '388';
      if (f.charAt(1) === '3') return A330[code.charAt(0)] || (f === '330' ? '333' : '');
      if (f === '340') return A340[code.charAt(0)] || '';
      var neo = tail.charAt(0) === 'N';
      if (f === '318') return '318';
      if (f === '319') return neo ? '31N' : '319';
      if (f === '320') return neo ? '32N' : '320';
      return neo ? '32Q' : '321';
    }
    if ((m = /^E(?:MB|RJ)?[\s-]?(170|175|190|195)(?:[\s-]?(E2))?/i.exec(s))) return (m[2] ? EJET2[m[1]] : EJET[m[1]]) || '';
    try { return typeof aircraftCodeToIata === 'function' ? String(aircraftCodeToIata(t) || '') : ''; } catch (e) { return ''; }
  }
  function trafficTypeCode(ty) {
    var c = String(typeCodeOf(ty) || '').toUpperCase();
    if (!c || typeof _MAP_PLANE_DIMS === 'undefined' || !own(_MAP_PLANE_DIMS, c)) return null;
    return c;
  }
  function catFallback(cat) {
    var c = String(cat == null ? '' : cat).toUpperCase();
    var f = own(CAT_FALLBACK, c) ? CAT_FALLBACK[c] : CAT_NONE;
    return { art: f.art, dims: f.dims.slice() };
  }
  // ky from the length, kx from the span, within 0.8 to 1.2 of ky
  function planeBoxFor(z) {
    if (!num(z)) return PLANE_BOX;
    var t = clamp((z - PLANE_BOX_ZFAR) / (PLANE_BOX_ZNEAR - PLANE_BOX_ZFAR), 0, 1);
    return PLANE_BOX + (PLANE_BOX_FINAL - PLANE_BOX) * t;
  }
  function trafficScale(spec) {
    var art = spec && spec.art;
    if (!art || !(art.len > 0) || !(spec.len > 0)) return { kx: 1, ky: 1 };
    var ky = clamp((spec.len / MPP_T) / art.len, 0.5, 2.0);
    var kx = (art.span > 0 && spec.span > 0) ? clamp((spec.span / MPP_T) / art.span, 0.8 * ky, 1.2 * ky) : ky;
    return { kx: kx, ky: ky };
  }

  // ── where a plane is now ───────────────────────────────────────────────
  // The turn the last two positions show, at most 3 degrees a second.
  function turnRate(fix) {
    if (!fix || !num(fix.trkPrev) || !num(fix.tPrev) || !(fix.t > fix.tPrev) || fix.t - fix.tPrev > 60) return 0;
    return clamp(angSigned(fix.trk - fix.trkPrev) / (fix.t - fix.tPrev), -TURN_MAX_DPS, TURN_MAX_DPS);
  }
  // The last position carried along its track at its speed, turning as it
  // was for at most 10 s, for at most capS seconds (25 s; 30 s landing).
  function drPos(fix, nowS, capS) {
    var cap = num(capS) ? capS : DR_CAP_S;
    var dt = clamp(nowS - fix.t, 0, cap);
    var rate = turnRate(fix);
    var tau = Math.min(dt, TURN_FOR_S);
    var v = (num(fix.gs) ? fix.gs : 0) / 3600;   // nm a second
    var h0 = (num(fix.trk) ? fix.trk : 0) * RAD, w = rate * RAD;
    var e, n;
    if (Math.abs(w) < 1e-5) {
      e = v * dt * Math.sin(h0); n = v * dt * Math.cos(h0);
    } else {
      var h1 = h0 + w * tau;
      e = v * (Math.cos(h0) - Math.cos(h1)) / w + v * (dt - tau) * Math.sin(h1);
      n = v * (Math.sin(h1) - Math.sin(h0)) / w + v * (dt - tau) * Math.cos(h1);
    }
    var nm = Math.sqrt(e * e + n * n);
    var p = nm > 1e-9 ? destNm([fix.lat, fix.lon], norm360(Math.atan2(e, n) / RAD), nm) : [fix.lat, fix.lon];
    return { lat: p[0], lon: p[1], hdg: norm360((num(fix.trk) ? fix.trk : 0) + rate * tau) };
  }

  // ── the runways and the landing ────────────────────────────────────────
  // Both ends of each runway: landing on an end means flying from its
  // threshold toward the far end.
  function runwayEnds(rws) {
    var out = [];
    (rws || []).forEach(function (r, i) {
      if (!r || r.length < 4 || !num(r[0]) || !num(r[1]) || !num(r[2]) || !num(r[3])) return;
      var a = [r[0], r[1]], b = [r[2], r[3]];
      out.push({ key: i + 'a', thr: a, far: b, course: bearing(a, b) });
      out.push({ key: i + 'b', thr: b, far: a, course: bearing(b, a) });
    });
    return out;
  }
  // An arrival on the final of one runway end (_gateOnFinal: within 12 nm,
  // half a nautical mile of the centreline, not above 3,000 ft), on its
  // course within 15 degrees and not climbing: the end, else null.
  function isLanding(pl, ends) {
    if (!pl || pl.ph !== 'arr' || !num(pl.lat) || !num(pl.lon)) return null;
    if (num(pl.vs) && pl.vs > 300) return null;
    if (typeof _gateOnFinal !== 'function') return null;
    var best = null, bestKm = Infinity;
    for (var i = 0; i < (ends || []).length; i++) {
      var e = ends[i];
      if (!num(pl.trk) || angDiff(pl.trk, e.course) > 15) continue;
      if (!_gateOnFinal([pl.lat, pl.lon], e.thr, e.far, pl.alt)) continue;
      var d = kmBetween([pl.lat, pl.lon], e.thr);
      if (d < bestKm) { bestKm = d; best = e; }
    }
    return best;
  }
  // From its last position a landing plane goes on down the runway course at
  // its own speed (100 to 170 kt; 120 kt when none was heard). It is faded
  // out by 28.5 s after that position, and always before it is within 400 m
  // of the threshold, where it stops: never on the ground.
  function landMps(fix) {
    var kt = fix && num(fix.gs) && fix.gs > 0 ? clamp(fix.gs, 100, 170) : 120;
    return kt * 1852 / 3600;
  }
  function landingPath(fix, end, nowS) {
    var mps = landMps(fix);
    var dN = (end.thr[0] - fix.lat) * 111195;
    var dE = (end.thr[1] - fix.lon) * 111195 * Math.cos(fix.lat * RAD);
    var along = dE * Math.sin(end.course * RAD) + dN * Math.cos(end.course * RAD);
    var tStop = fix.t + Math.max(0, along - LAND_STOP_M) / mps;
    var fadeStart = Math.min(fix.t + LAND_FADE_BY_S, tStop - FADE_OUT_S);
    var dt = clamp(Math.min(nowS, tStop) - fix.t, 0, DR_CAP_LANDING_S);
    var p = dt > 0 ? destNm([fix.lat, fix.lon], end.course, mps * dt / 1852) : [fix.lat, fix.lon];
    var op = nowS <= fadeStart ? 1 : clamp(1 - (nowS - fadeStart) / FADE_OUT_S, 0, 1);
    return { lat: p[0], lon: p[1], hdg: end.course, op: op, done: op <= 0, fadeStart: fadeStart, tStop: tStop };
  }

  // ── the state words ────────────────────────────────────────────────────
  // ctx: { ref, ends, nowS }. hist (one per plane) holds what was said, so a
  // new word shows only once it is the answer twice in a row; a plane that
  // climbs away from a landing reads Nearby for five minutes.
  function stateWord(pl, hist, ctx) {
    ctx = ctx || {};
    var nowS = num(ctx.nowS) ? ctx.nowS : Date.now() / 1000;
    var raw;
    var end = isLanding(pl, ctx.ends);
    if (end) raw = 'landing';
    else if (pl.ph === 'arr') raw = 'arriving';
    else if (pl.ph === 'dep') {
      var d = ctx.ref ? kmBetween(ctx.ref, [pl.lat, pl.lon]) : Infinity;
      raw = (d <= 12 && pl.alt <= 4000 && num(pl.vs) && pl.vs >= 300 && !hist.sawArr) ? 'takingoff' : 'departing';
    } else raw = 'nearby';
    var wasLanding = hist.last === 'landing' || (num(hist.landedUntil) && nowS < hist.landedUntil);
    if (wasLanding && num(pl.vs) && pl.vs > 500) hist.goUntil = nowS + 300;
    if (hist.goUntil && nowS < hist.goUntil) { raw = 'nearby'; end = null; }
    if (raw === 'arriving' || raw === 'landing') hist.sawArr = true;
    if (!hist.last) { hist.last = raw; hist.cand = null; hist.n = 0; }
    else if (raw !== hist.last) {
      if (hist.cand === raw) hist.n++;
      else { hist.cand = raw; hist.n = 1; }
      if (hist.n >= 2) { hist.last = raw; hist.cand = null; hist.n = 0; }
    } else { hist.cand = null; hist.n = 0; }
    hist.end = hist.last === 'landing' ? (end || hist.end || null) : null;
    return hist.last;
  }

  // A plane is dropped when it fades. If the same plane is back within ten
  // minutes (a go-around climbs back above the height floor of the route
  // a minute or two later), it is read as the same flight: no Taking off for
  // a plane that was arriving, and Nearby while it climbs away from a final.
  // ref: the airport. Returns null when there is nothing to keep.
  function histMemo(p, nowS, ref) {
    var h = (p && p.hist) || {};
    var f = (p && p.fix) || {};
    var low = num(f.alt) && f.alt <= 3000 && num(f.lat) && num(f.lon) && !!ref && kmBetween(ref, [f.lat, f.lon]) <= 15;
    var wasLanding = !!p && (p.state === 'landing' || p.state === 'landed' || (p.state === 'arriving' && low));
    if (!h.sawArr && !wasLanding) return null;
    return { sawArr: true, wasLanding: wasLanding, until: nowS + MEMO_S };
  }
  function histFromMemo(m, nowS) {
    var h = {};
    if (!m || !(nowS < m.until)) return h;
    if (m.sawArr) h.sawArr = true;
    if (m.wasLanding) h.landedUntil = m.until;
    return h;
  }
  // Within 300 m of the centreline of a runway end, from 400 m before it to
  // 400 m past its far end.
  function overRunway(fix, e) {
    var dN = (fix.lat - e.thr[0]) * 111195;
    var dE = (fix.lon - e.thr[1]) * 111195 * Math.cos(e.thr[0] * RAD);
    var c = e.course * RAD;
    var along = dE * Math.sin(c) + dN * Math.cos(c);
    var cross = Math.abs(dE * Math.cos(c) - dN * Math.sin(c));
    var len = kmBetween(e.thr, e.far) * 1000;
    return cross <= 300 && along >= -LAND_STOP_M && along <= len + LAND_STOP_M;
  }
  // How long a plane that is not landing may be carried from its last
  // position before it would come within 400 m of a runway end it is low and
  // flying toward; null when there is no such end. ends: runwayEnds.
  function lowCarryS(fix, ends) {
    if (!fix || !num(fix.alt) || fix.alt > LOW_ALT_FT || !num(fix.lat) || !num(fix.lon)) return null;
    if (num(fix.vs) && fix.vs > 300) return null;   // climbing away: a departure
    var kt = num(fix.gs) && fix.gs > 0 ? fix.gs : 120;
    var best = null;
    // over a runway, or within 400 m of an end of it: not carried at all
    for (var j = 0; j < (ends || []).length; j++) {
      if (ends[j] && ends[j].thr && ends[j].far && overRunway(fix, ends[j])) return 0;
    }
    for (var i = 0; i < (ends || []).length; i++) {
      var e = ends[i];
      if (!e || !e.thr) continue;
      var d = kmBetween([fix.lat, fix.lon], e.thr);
      if (d > LOW_NEAR_KM) continue;
      if (num(fix.trk) && angDiff(fix.trk, bearing([fix.lat, fix.lon], e.thr)) > 90) continue;   // flying away from it
      var s = Math.max(0, d * 1000 - LAND_STOP_M) / (kt * 1852 / 3600);
      if (best === null || s < best) best = s;
    }
    return best;
  }

  // ── the full landing: the ground phase ─────────────────────────────────
  // The gate maps' own taxi model does the drawing (fids-core.js: _taxiPlan
  // and its helpers, the YQM taxi graph without the de-icing pads, the stand
  // of _gateParkSpot and _gateParkPlace). None of the gate screen's own taxi
  // or glide functions is called: those drive the one plane of a gate screen.
  // Each plane here keeps its own ground state, p.gnd:
  //   plan     the route from where the plane was drawn at the handoff, via
  //            the touchdown, to its stand (_taxiPrefix of a _taxiPlan), or
  //            with no stand to go to (place null) to the end of its
  //            roll-out on the runway (_taxiPrefix of a rollPlan)
  //   t0       the screen time (epoch s) of the plan time 0, the touchdown
  //   s        how far along the plan the plane is drawn (metres)
  //   anchor   what t0 last came from: the model, or an FR24 fix
  //   parkedAt when it reached the stand (with no stand: where its fade on
  //            the runway starts); endAt when FR24 un-landed it
  // FR24 times come on the Worker clock: t - skew is the screen clock.

  // Where a point is against a runway end, in metres: along its landing
  // direction from the threshold (negative before it), and to one side.
  function alongSide(ll, e) {
    var dN = (ll[0] - e.thr[0]) * 111195;
    var dE = (ll[1] - e.thr[1]) * 111195 * Math.cos(e.thr[0] * RAD);
    var c = e.course * RAD;
    return { along: dE * Math.sin(c) + dN * Math.cos(c), side: Math.abs(dE * Math.cos(c) - dN * Math.sin(c)) };
  }
  // A flight number of a row, as the landings route is asked for it.
  function rowFlight(r) {
    return String((r && r.flight) || '').toUpperCase().replace(/\s+/g, '');
  }
  // Is FR24 watching this leg? leg: one leg of the landings answer. An
  // airborne fix no more than 300 s before the receiver last position fixT
  // (the route sends one only within 15 nm; ref, when given, checks it
  // again), or a touchdown it noted within the last 10 minutes. Not needed
  // for the handoff (the receiver's own final is the evidence): it says
  // only that the fixes of the leg will confirm and re-time the plane.
  function landWatch(leg, fixT, skew, nowS, ref) {
    if (!leg || typeof leg !== 'object') return false;
    var k = num(skew) ? skew : 0;
    var air = leg.air;
    if (air && num(air[0]) && num(air[1]) && num(air[3]) && num(fixT) && fixT - (air[3] - k) <= WATCH_S
        && (!ref || kmBetween(ref, [air[0], air[1]]) <= WATCH_KM)) return true;
    if (num(leg.dn) && leg.dn > 0) {
      var dn = leg.dn - k;
      if (nowS - dn <= DN_RECENT_S && nowS - dn >= -60) return true;
    }
    return false;
  }
  // The full landing this landing plane may have, or null (it then fades
  // before the runway, as before). The evidence is the receiver's own final:
  // its last position on the final of that runway end, within 7 km of the
  // threshold, not climbing, and not within five minutes of a go-around.
  // FR24 watching the leg is not needed (watched says only that it is).
  // A matched arrival with a gate goes to its stand (standPlan); any other
  // plane, or one whose stand has no way to it, rolls out on the runway and
  // is faded there (rollPlan). ctx: { ap, ref, taxi (the taxi file), leg (its
  // landings leg, or none), skew, nowS, demo, dj (a cache kept by the page:
  // one Dijkstra per stand and one plan per end and stand) }.
  // -> { plan, place (null: the runway only), standRef, end, prop, dj, ap, watched }
  function groundReady(p, ctx) {
    ctx = ctx || {};
    if (ctx.demo || !p || !p.landing || !p.fix) return null;
    var nowS = num(ctx.nowS) ? ctx.nowS : Date.now() / 1000;
    if (p.hist && p.hist.goUntil && nowS < p.hist.goUntil) return null;
    var end = p.landing, f = p.fix;
    if (!end.thr || !end.far || !num(f.lat) || !num(f.lon)) return null;
    if (kmBetween([f.lat, f.lon], end.thr) > HANDOFF_KM) return null;
    // the last position itself on that final, and not climbing: the state
    // word keeps Landing (and its runway end) for one answer after a plane
    // has left its final (to circle, or a slow go-around), and that answer
    // must never hand it off
    if (num(f.vs) && f.vs >= GA_FPM) return null;
    if (!(num(f.vs) && f.vs <= DESC_FPM)) return null;
    if (!isLanding({ lat: f.lat, lon: f.lon, trk: f.trk, alt: f.alt, vs: f.vs, ph: 'arr' }, [end])) return null;
    if (typeof _taxiPlan !== 'function' || typeof _taxiGraph !== 'function' || typeof _taxiRunway !== 'function') return null;
    var row = p.match && p.match.kind === 'arr' && p.match.row ? p.match.row : null;
    var watched = !!row && landWatch(ctx.leg, f.t, ctx.skew, nowS, ctx.ref);
    var prop = !!(p.spec && p.spec.prop);
    try {
      var g = _taxiGraph(ctx.taxi);
      if (!g) return null;
      var C = ctx.dj || {};
      var r = row && row.gate ? standPlan(g, C, ctx, row.gate, p.spec, end, prop) : null;
      if (!r) {
        var plan = rollPlan(g, end, prop, landMps(f));
        if (!plan) return null;
        r = { plan: plan, place: null, standRef: '' };
      }
      return { plan: r.plan, place: r.place, standRef: r.standRef, end: end, prop: prop, dj: C, ap: ctx.ap, watched: watched };
    } catch (e) { return null; }
  }
  // The way to the stand the gate maps give this gate and this type (a jet
  // the bridge, a turboprop a walk-out: _gateStandAlloc), from the touchdown
  // on runway end `end`: one Dijkstra per stand and one plan per end and
  // stand, kept in C. -> { plan, place, standRef }, else null.
  function standPlan(g, C, ctx, gate, spec, end, prop) {
    if (typeof _gateParkSpot !== 'function') return null;
    var spot = _gateParkSpot(ctx.ap, ctx.ref, gate, spec || null);
    if (!spot || (spot.src !== 'stand' && spot.src !== 'gate')) return null;
    var place = _gateParkPlace(spot, null);
    if (!place || !num(place.lat) || !num(place.lng)) return null;
    var sk = place.lat.toFixed(6) + ',' + place.lng.toFixed(6);
    if (!own(C, sk)) {
      var at = _taxiNear(g, _taxiXY([place.lat, place.lng], g.o));
      C[sk] = (at && at.d <= 250) ? _taxiDijkstra(g, at, place.hdg) : null;
    }
    if (!C[sk]) return null;
    var pk = 'plan|' + end.key + '|' + sk + '|' + (prop ? 1 : 0);
    if (!own(C, pk)) C[pk] = _taxiPlan(g, { t: end.thr, f: end.far }, place, { dj: C[sk], prop: prop });
    if (!C[pk]) return null;
    return { plan: C[pk], place: place, standRef: spot.ref || '' };
  }
  // THE RUNWAY ONLY: the touchdown where the gate maps put it (450 m in, or
  // 18% of a shorter runway), then the roll-out straight down the runway
  // centreline as the taxi graph draws it (_taxiRunway), slowing evenly from
  // its landing speed v0 (m/s) to taxi speed over the roll the gate maps
  // give a jet (half of what is left, 600 to 1,400 m) or a turboprop (a
  // third, 400 to 800 m), braking 0.9 to 2.6 m/s2 as theirs do, then 15 m
  // more at taxi speed (where it fades), never closer than 60 m to the far
  // end. The plan ends there, on the runway, in the shape _taxiPlan gives
  // (its time 0 the touchdown). -> plan, else null.
  function rollPlan(g, end, prop, v0) {
    var R = _taxiRunway(g, { t: end.thr, f: end.far });
    if (!R) return null;
    var s0 = Math.min(450, 0.18 * R.L);
    var room = R.L - ROLL_FAR_M - s0 - ROLL_FADE_M;
    var want = prop ? clamp(0.35 * (R.L - s0), 400, 800) : clamp(0.5 * (R.L - s0), 600, 1400);
    var vT = TAXI_MPS, dv2 = v0 * v0 - vT * vT;
    if (!(dv2 > 0) || !(room > 100)) return null;
    var a = clamp(dv2 / (2 * want), 0.9, 2.6);
    var len = Math.min(dv2 / (2 * a), room);
    a = dv2 / (2 * len);
    var total = len + ROLL_FADE_M, tTaxi = (v0 - vT) / a;
    var n = Math.ceil(total / 3), pts = [], s = [], v = [], t = [];
    for (var i = 0; i <= n; i++) {
      var si = Math.min(total, i * 3), vi = si < len ? Math.sqrt(Math.max(vT * vT, v0 * v0 - 2 * a * si)) : vT;
      pts.push(_taxiLL([R.T[0] + R.u[0] * (s0 + si), R.T[1] + R.u[1] * (s0 + si)], g.o));
      s.push(si); v.push(vi); t.push(si < len ? (v0 - vi) / a : tTaxi + (si - len) / vT);
    }
    return { pts: pts, s: s, v: v, t: t, total: total, tStart: 0, tEnd: t[n], hdg: null, rollEnd: total, cost: t[n] };
  }
  // THE HANDOFF, at the moment landingPath would start its fade: the same
  // plane goes on along the ground plan instead, from where it is drawn
  // (p.drawn), through a point on the centreline 300 m short of the
  // threshold while it is still more than 600 m out, to the touchdown and
  // on, at its own landing speed (_taxiPrefix). Its touchdown is then as far
  // ahead in time as that way is long, so at this frame the model is
  // exactly where the plane is drawn. -> p.gnd, or null.
  function startGround(p, nowS) {
    var r = p && p.gndReady;
    if (!r || !p.drawn || typeof _taxiPrefix !== 'function') return null;
    var here = [p.drawn.lat, p.drawn.lon];
    var pre = [here];
    if (alongSide(here, r.end).along < -600) pre.push(destKm(r.end.thr, r.end.course + 180, 0.3));
    var v = landMps(p.fix);
    var plan = _taxiPrefix(r.plan, pre, v);
    var acc = Math.max(0, plan.rollEnd - r.plan.rollEnd);
    // the board row it is kept to (an arrival only; none for a plane no
    // flight of the board matches)
    var key = '';
    try { key = typeof _gateRowKey === 'function' && p.match && p.match.kind === 'arr' && p.match.row ? _gateRowKey(p.match.row) : ''; } catch (e) { key = ''; }
    // altAt and altAlong: the receiver height it was handed off at and where
    // (wayIn draws its path through them); tdAlong: the touchdown point
    p.gnd = { plan: plan, t0: nowS + acc / v, s: 0, v: v, pre: acc, anchor: 'model', anchorAt: p.fix.t, start: nowS,
      altAt: p.fix.alt, altAlong: alongSide([p.fix.lat, p.fix.lon], r.end).along, tdAlong: alongSide(r.plan.pts[0], r.end).along,
      end: r.end, place: r.place, standRef: r.standRef, prop: r.prop, dj: r.dj, ap: r.ap, rowKey: key, watched: !!r.watched,
      parkedAt: 0, endAt: 0, confirmed: false, airSeen: 0, gndSeen: 0, pos: null };
    p.landing = null; p.err = null; p.out = 0;
    groundStep(p, nowS, 0);
    return p.gnd;
  }
  // One frame on the ground: the drawn distance chases the time target at
  // 0.35 to 1.6 times the model speed, as the gate maps taxi their plane,
  // so it never jumps and never runs backwards. -> { lat, lon, hdg, op }
  function groundStep(p, nowS, dts) {
    var g = p.gnd, plan = g.plan;
    var tgt = _taxiSAtT(plan, nowS - g.t0);
    var vm = Math.max(0.8, _taxiVAtS(plan, g.s));
    var k = clamp(1 + (tgt - g.s) / Math.max(20, vm * 10), 0.35, 1.6);
    if (dts > 0) g.s = Math.min(plan.total, g.s + vm * k * dts);
    var at = _taxiAtS(plan, g.s);
    g.pos = { lat: at.ll[0], lon: at.ll[1], hdg: at.hdg, op: 1 };
    return g.pos;
  }
  // The word and the end of the ground phase: Landing until the exit off the
  // runway, then Landed; it fades a minute after it reaches its stand (15 s
  // once FR24 or the board has it on its stand), five minutes past the
  // plan at the latest, or at once when FR24 un-landed it. With no stand
  // (the runway only) it is Landing all the way and fades over the last
  // 15 m of its roll-out, at taxi speed, on the runway.
  // -> { state, outAt (when the fade starts) }
  function groundState(g, nowS) {
    var plan = g.plan, rw = !g.place;
    if (!g.parkedAt && g.s >= plan.total - (rw ? ROLL_FADE_M : 0.3)) g.parkedAt = nowS;
    var outAt = g.t0 + plan.tEnd + GROUND_MAX_S;
    if (g.parkedAt) outAt = Math.min(outAt, g.parkedAt + (rw ? 0 : g.confirmed ? STAND_DONE_S : STAND_HOLD_S));
    if (g.endAt) outAt = Math.min(outAt, g.endAt);
    return { state: rw || g.s < plan.rollEnd ? 'landing' : 'landed', outAt: outAt };
  }
  // Is a point (ll, its height alt in ft) on the way in to the touchdown of
  // the ground phase g (see WAYIN_SIDE_M)? marginFt over the 3-degree path.
  // -> alongSide of it, else null.
  function wayIn(g, ll, alt, marginFt) {
    var as = alongSide(ll, g.end);
    var lenM = kmBetween(g.end.thr, g.end.far) * 1000;
    if (!(as.side <= WAYIN_SIDE_M && as.along >= -WAYIN_OUT_M && as.along <= lenM)) return null;
    if (num(alt)) {
      var ceil = num(g.altAt) && num(g.altAlong)
        ? g.altAt - PATH_FT_M * (Math.min(as.along, 0) - Math.min(g.altAlong, 0)) + marginFt
        : PATH_FT_M * Math.max(0, -as.along) + marginFt + PRESS_ALLOW_FT;
      if (alt > ceil) return null;
    }
    return as;
  }
  // A receiver position of a plane on the ground phase. The route sends a
  // plane only while it is in the air, so every new position says it is
  // still flying: 'climb' (a go-around: climbing 300 ft/min, or 150 ft over
  // the height it was handed off or last timed at), 'final' (still on its
  // way in on its own runway end, on its course: the handoff came early, or
  // the plane floats over the runway; groundRefix times it again), else
  // 'end' (anywhere else: off its final to circle, on the final of another
  // runway, or too high over its path: it did not land here and now).
  function groundFix(p, q) {
    var g = p && p.gnd;
    if (!g || !q || !num(q.lat) || !num(q.lon)) return 'ignore';
    if ((num(q.vs) && q.vs >= GA_FPM) || (num(q.alt) && num(g.altAt) && q.alt >= g.altAt + GA_FT)) return 'climb';
    if (num(q.trk) && angDiff(q.trk, g.end.course) > WAYIN_TRK) return 'end';
    // over the runway and no lower than it was handed off at: an overflight
    // or a low pass, not a landing (the route sends no landing plane past its
    // threshold under its height floor)
    if (alongSide([q.lat, q.lon], g.end).along > 0 && !(num(q.alt) && num(g.altAt) && q.alt < g.altAt)) return 'end';
    return wayIn(g, [q.lat, q.lon], q.alt, RX_PATH_FT) ? 'final' : 'end';
  }
  // A receiver position on the way in (groundFix 'final'): the touchdown is
  // timed again from it, as far ahead as the way from it to the touchdown
  // point is long at the landing speed (at once when it is past that point,
  // still in the air). Only t0 moves: the drawn plane is never moved and
  // never sent back up the final, it slows down or catches up as for any
  // re-time, and the camera stays on it. Not taken: one of more than 180 s,
  // or after a re-route (no way back to the runway). -> true when taken
  function groundRefix(p, q, t) {
    var g = p && p.gnd;
    if (!g || !q || !num(t) || !num(g.tdAlong) || !num(q.lat) || !num(q.lon)) return false;
    // a position no newer than what last timed it says nothing new
    if (num(g.anchorAt) && t <= g.anchorAt) return true;
    var as = alongSide([q.lat, q.lon], g.end);
    var t0n = t + Math.max(0, g.tdAlong - as.along) / (g.v || 70);
    if (Math.abs(t0n - g.t0) > RETIME_MAX_S) return false;
    g.t0 = t0n; g.anchor = 'rx'; g.anchorAt = t;
    if (num(q.alt)) { g.altAt = q.alt; g.altAlong = as.along; }
    return true;
  }
  // The ground phase ends at once. A go-around ('climb') reads Nearby for
  // five minutes, from now; a plane heard off its final ('end') takes the
  // word of that position at once (not Landing one answer more).
  function endGround(p, why, nowS) {
    if (!p || !p.gnd) return;
    p.gnd = null;
    p.gndReady = null;
    p.landing = null;
    var h = p.hist || (p.hist = {});
    if (why === 'climb') {
      h.goUntil = nowS + 300; h.last = 'nearby'; h.cand = null; h.n = 0; h.end = null;
      p.state = 'nearby';
    } else if (why === 'end') {
      h.last = ''; h.cand = null; h.n = 0; h.end = null;
    }
  }
  // The nearest point of a plan to ll within maxM metres: its index, or -1.
  function nearestOnPlan(plan, ll, maxM) {
    var bi = -1, bd = maxM;
    for (var i = 0; i < plan.pts.length; i++) {
      var d = kmBetween(plan.pts[i], ll) * 1000;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  }
  // What the FR24 fixes of the leg say about a plane on the ground phase
  // (one answer of the landings route). Every re-time moves only t0, never
  // the marker; one of more than 180 s is not believed.
  //   - newer than 30 s after the model touchdown and in the air: not on the
  //     way in (wayIn: off its approach, or over it but more than 500 ft
  //     over the 3-degree path through the receiver height), the landing did
  //     not happen: it fades at once ('end'); still on the way in, the
  //     touchdown is later ('retime')
  //   - its newest fix on the ground: within 25 m of another stand and at
  //     least 15 m nearer to it than to ours, on from where it is drawn to
  //     that stand ('reroute'); else on the route within 60 m, by where it is
  //     on it; else by when that fix own way reaches the stand ('retime')
  //   - on its stand (st): its arrival only ever earlier, and the fade
  //     sooner
  // With no stand (the runway only), a fix on the ground re-times it only
  // when it is on its roll-out (it is never sent off the runway, nor to a
  // stand), and its stand only confirms it: it fades at the end of the roll.
  // ctx (optional): { taxi, gates } files; else the page caches.
  function groundEvidence(p, leg, skew, nowS, ctx) {
    var g = p && p.gnd;
    if (!g || !leg || typeof leg !== 'object' || g.endAt) return '';
    ctx = ctx || {};
    var k = num(skew) ? skew : 0, said = '', rw = !g.place;
    var air = leg.air;
    if (air && num(air[0]) && num(air[1]) && num(air[3]) && air[3] !== g.airSeen && air[3] - k > g.t0 + GND_AIR_AFTER_S) {
      g.airSeen = air[3];
      var as = wayIn(g, [air[0], air[1]], air[2], AIR_PATH_FT);
      if (!as) { g.endAt = nowS; return 'end'; }
      var td = num(g.tdAlong) ? g.tdAlong : Math.min(450, 0.18 * kmBetween(g.end.thr, g.end.far) * 1000);
      var t0a = (air[3] - k) + (td - as.along) / (g.v || 70);
      if (t0a > g.t0 && t0a - g.t0 <= RETIME_MAX_S) { g.t0 = t0a; g.anchor = 'air'; g.anchorAt = air[3] - k; said = 'retime'; }
    }
    var pts = Array.isArray(leg.gnd) ? leg.gnd.filter(function (q) { return q && num(q[0]) && num(q[1]) && num(q[2]); }) : [];
    var last = pts.length ? pts[pts.length - 1] : null;
    if (last && last[2] > g.gndSeen) {
      g.gndSeen = last[2];
      var t = last[2] - k, ll = [last[0], last[1]];
      var other = rw ? null : otherStand(g, ll, ctx.gates || (typeof _apGatesFor === 'function' ? _apGatesFor(g.ap) : null));
      if (other) {
        var re = rerouteTo(p, other, ctx.taxi || (typeof _apTaxiFor === 'function' ? _apTaxiFor(g.ap) : null), nowS);
        if (re) return 'reroute';
      }
      var plan = g.plan, t0n = null;
      var bi = nearestOnPlan(plan, ll, GND_ROUTE_M);
      if (bi >= 0) t0n = t - plan.t[bi];
      else if (!rw) {
        var fp = fixPlan(g, ll, ctx.taxi || (typeof _apTaxiFor === 'function' ? _apTaxiFor(g.ap) : null));
        if (fp) t0n = t + fp.tEnd - plan.tEnd;
      }
      if (t0n !== null && Math.abs(t0n - g.t0) <= RETIME_MAX_S) { g.t0 = t0n; g.anchor = 'fix'; g.anchorAt = t; said = 'retime'; }
    }
    if (num(leg.st) && leg.st > 0) {
      g.confirmed = true;
      var stS = leg.st - k, arr = g.t0 + g.plan.tEnd;
      if (!rw && stS < arr && arr - stS <= RETIME_MAX_S) { g.t0 = stS - g.plan.tEnd; g.anchor = 'stand'; g.anchorAt = stS; said = 'retime'; }
    }
    return said;
  }
  // The stand (of the gate file) FR24 has the plane on when it is not ours:
  // the nearest within 25 m of ll that is at least 15 m nearer to ll than
  // ours is. Neighbouring stands are only 33 to 50 m apart at Moncton (BR1
  // and 5, BR2 and 1A), so a fix one stand over is put right, and one half
  // way between two stands is not believed. -> { ref, p, kind }, else null.
  function otherStand(g, ll, gf) {
    var st = gf && gf.stands;
    if (!st) return null;
    var ours = g.standRef && st[g.standRef] ? st[g.standRef] : [g.place.lat, g.place.lng];
    var dOurs = kmBetween(ours, ll) * 1000;
    var best = null, bd = GND_STAND_M;
    for (var ref in st) {
      if (!own(st, ref) || ref === g.standRef || !st[ref] || !num(st[ref][0])) continue;
      var d = kmBetween(st[ref], ll) * 1000;
      if (d <= bd && dOurs - d >= GND_STAND_GAP_M) { bd = d; best = { ref: ref, p: st[ref], kind: (gf.stand_kind && gf.stand_kind[ref] === 'pad') ? 'pad' : 'stop' }; }
    }
    return best;
  }
  // The route from a fix on the ground to the stand (the fix own way), at
  // taxi speed.
  function fixPlan(g, ll, taxi) {
    try {
      var G = _taxiGraph(taxi);
      if (!G) return null;
      var dj = g.dj && g.dj[g.place.lat.toFixed(6) + ',' + g.place.lng.toFixed(6)];
      return _taxiPlan(G, { t: g.end.thr, f: g.end.far }, g.place, { dj: dj || null, from: { ll: ll, v: 8 }, prop: !!g.prop });
    } catch (e) { return null; }
  }
  // On from where the plane is drawn to another stand: a new plan from the
  // drawn spot, its time 0 now. The marker is never moved.
  function rerouteTo(p, other, taxi, nowS) {
    var g = p.gnd;
    try {
      var G = _taxiGraph(taxi);
      if (!G || !g.pos) return false;
      var spot = { lat: other.p[0], lng: other.p[1], zoom: 17, src: 'stand', ref: other.ref, kind: other.kind };
      if (num(other.p[2])) spot.hdg = other.p[2];
      if (p.spec) spot.ac = p.spec;
      var place = _gateParkPlace(spot, null);
      if (!place || !num(place.lat)) return false;
      var C = g.dj || {};
      var sk = place.lat.toFixed(6) + ',' + place.lng.toFixed(6);
      if (!own(C, sk)) {
        var at = _taxiNear(G, _taxiXY([place.lat, place.lng], G.o));
        C[sk] = (at && at.d <= 250) ? _taxiDijkstra(G, at, place.hdg) : null;
      }
      if (!C[sk]) return false;
      var v = Math.max(2, _taxiVAtS(g.plan, g.s));
      var plan = _taxiPlan(G, { t: g.end.thr, f: g.end.far }, place, { dj: C[sk], from: { ll: [g.pos.lat, g.pos.lon], v: v, trk: g.pos.hdg }, prop: !!g.prop });
      if (!plan) return false;
      g.plan = plan; g.t0 = nowS; g.s = 0; g.pre = 0; g.place = place; g.standRef = other.ref; g.parkedAt = 0; g.tdAlong = null;
      g.anchor = 'stand'; g.anchorAt = nowS;
      groundStep(p, nowS, 0);
      return true;
    } catch (e) { return false; }
  }
  // The flights to ask the landings route for: the flight numbers of the
  // arrivals of the board this screen draws on the ground, then landing,
  // then arriving within 30 km (nearest first); at most two.
  function landFlights(planes, ref) {
    var gnd = [], land = [], arr = [];
    (planes || []).forEach(function (p) {
      if (!p || !p.match || p.match.kind !== 'arr' || !p.match.row) return;
      var f = rowFlight(p.match.row);
      if (!f) return;
      var at = p.drawn || p.fix;
      var d = at && ref && num(at.lat) && num(at.lon) ? kmBetween(ref, [at.lat, at.lon]) : Infinity;
      if (p.gnd) gnd.push({ f: f, k: p.gnd.start });
      else if (p.state === 'landing') land.push({ f: f, k: d });
      else if (p.state === 'arriving' && d <= LAND_NEAR_KM) arr.push({ f: f, k: d });
    });
    var by = function (a, b) { return a.k - b.k; };
    var out = [];
    gnd.sort(by).concat(land.sort(by), arr.sort(by)).forEach(function (x) { if (out.indexOf(x.f) < 0) out.push(x.f); });
    return out.slice(0, 2);
  }

  // ── the camera ─────────────────────────────────────────────────────────
  // planes: [{ lat, lon, state, d, end }]; view: { w, h, ref, idle }.
  // idle: the airport photo at zoom 15; area: the airport at the closest
  // whole zoom (9 to 13) with every plane in the middle 80%; final: zoom 13,
  // 3 km out on the centreline of the one runway end that every landing
  // plane within 9 km is on, when every plane fits the middle 90%, entered
  // after 4 s. It is held up to 12 s while a landing plane is still drawn
  // (another plane can break the frame for a moment), and left at once
  // when no landing plane is: the airport photo comes back as the plane
  // fades. A zoom out, a plane about to leave the picture, or the way out
  // of the final moves at once; any other move waits until it has been the
  // answer for 20 s and the last move is 20 s old.
  // ground: a plane on its ground phase (planes[].gnd: { left, hdg, at }, the
  // metres left to its stand, the way its nose points and when it was handed
  // off) comes before every other shot: the airport photo on that plane (the
  // earliest handed off of two), at the gate maps' zoom ladder by what is
  // left (15, 16 under 700 m, 17 under 220 m). Entering it and each step of
  // the ladder move at once, and so does the way out of it; between steps
  // the camera follows the plane (st.follow, for _gateCamFollow), so two
  // ground shots are the same shot when their zoom is.
  // view.mode 'wide' (the Wide view button): only the area shot, from zoom
  // 12 down, and the airport at 12 when no plane is near; no final, no
  // ground. A plane with pin (followed by a tap, mode Follow): on the ground
  // its ground shot, before any other plane; in the air the pin shot, the
  // camera following it at 12, at 13 on its final. Entering, leaving and
  // each zoom of a pin shot move at once.
  function sameShot(a, b) {
    if (!a || !b || a.kind !== b.kind || a.zoom !== b.zoom) return false;
    return a.kind === 'ground' || a.kind === 'pin' || kmBetween(a.center, b.center) < 0.01;
  }
  // The camera mode of this screen: cam= in the address, else the one kept
  // on this screen, else Follow.
  function camModeFrom(search, kept) {
    var m = '';
    try { m = (String(search || '').match(/[?&]cam=([a-z]+)/i) || [])[1] || ''; } catch (e) { m = ''; }
    m = String(m).toLowerCase();
    if (CAM_MODES.indexOf(m) >= 0) return m;
    kept = String(kept || '').toLowerCase();
    return CAM_MODES.indexOf(kept) >= 0 ? kept : 'follow';
  }
  function pickShot(planes, nowMs, prev, view) {
    var st = {};
    var k;
    if (prev) for (k in prev) if (own(prev, k)) st[k] = prev[k];
    st.moved = false;
    if (!st.kind) { st.kind = ''; st.movedAt = -Infinity; st.finalSince = null; st.finalLast = -Infinity; }
    var w = view.w, h = view.h;
    var wide = view.mode === 'wide';
    var pts = (planes || []).map(function (p) { return [p.lat, p.lon]; });
    var landingAny = (planes || []).some(function (p) { return p.state === 'landing'; });
    var landing = (planes || []).filter(function (p) { return p.state === 'landing' && p.end && p.d <= FINAL_NEAR_KM; });
    var fin = null;
    if (!wide && landing.length && landing.every(function (p) { return p.end.key === landing[0].end.key; })) {
      var e = landing[0].end;
      var c = destKm(e.thr, e.course + 180, FINAL_OUT_KM);
      if (fitsAt(pts, c, FINAL_Z, w, h, 0.9)) fin = { kind: 'final', center: c, zoom: FINAL_Z, end: e.key };
    }
    if (fin) { if (st.finalSince == null) st.finalSince = nowMs; st.finalLast = nowMs; st.finalShot = fin; }
    else st.finalSince = null;
    var gp = null, pin = null;
    if (!wide) {
      (planes || []).forEach(function (p) { if (p.pin && !pin) pin = p; });
      if (pin && pin.gnd) gp = pin;
      else if (!pin) (planes || []).forEach(function (p) { if (p.gnd && (!gp || p.gnd.at < gp.gnd.at)) gp = p; });
    }
    st.follow = gp ? { ll: [gp.lat, gp.lon], hdg: gp.gnd.hdg } : null;
    var want;
    if (gp) want = { kind: 'ground', center: [gp.lat, gp.lon], zoom: gp.gnd.left < GROUND_Z17_M ? 17 : gp.gnd.left < GROUND_Z16_M ? 16 : 15 };
    else if (pin) {
      st.follow = { ll: [pin.lat, pin.lon], hdg: num(pin.hdg) ? pin.hdg : null };
      want = { kind: 'pin', center: [pin.lat, pin.lon], zoom: pin.state === 'landing' && pin.d <= FINAL_NEAR_KM ? FINAL_Z : PIN_Z };
    }
    else if (fin && nowMs - st.finalSince >= FINAL_ENTER_MS) want = fin;
    else if (st.kind === 'final' && landingAny && nowMs - st.finalLast < FINAL_HOLD_MS && fitsAt(pts, st.center, st.zoom, w, h, 0.9)) want = { kind: 'final', center: st.center, zoom: st.zoom };
    else if (!pts.length) want = wide ? { kind: 'area', center: view.ref, zoom: WIDE_ZMAX } : { kind: 'idle', center: view.idle, zoom: IDLE_Z };
    else {
      var zTop = wide ? WIDE_ZMAX : AREA_ZMAX;
      var z = AREA_ZMIN;
      for (var zz = zTop; zz >= AREA_ZMIN; zz--) if (fitsAt(pts, view.ref, zz, w, h, 0.8)) { z = zz; break; }
      want = { kind: 'area', center: view.ref, zoom: z };
    }
    var cur = st.kind ? { kind: st.kind, center: st.center, zoom: st.zoom } : null;
    if (cur && sameShot(cur, want)) { st.want = null; return st; }
    var leaving = !!cur && pts.length > 0 && !fitsAt(pts, cur.center, cur.zoom, w, h, 0.9);
    var now = !cur || want.zoom < cur.zoom || leaving || (want.kind === 'final' && cur.kind !== 'final') || (cur.kind === 'final' && want.kind !== 'final')
      || want.kind === 'ground' || cur.kind === 'ground' || want.kind === 'pin' || cur.kind === 'pin';
    if (!now) {
      if (!sameShot(st.want, want)) { st.want = want; st.wantSince = nowMs; }
      now = nowMs - st.wantSince >= SHOT_STABLE_MS && nowMs - st.movedAt >= SHOT_STABLE_MS;
    }
    if (now) {
      st.kind = want.kind; st.center = want.center; st.zoom = want.zoom;
      st.movedAt = nowMs; st.moved = true; st.want = null;
    }
    return st;
  }

  // ── the pace ───────────────────────────────────────────────────────────
  // o: { shown, due, live, localMin, errors, next } -> { ms, w }
  function pollDelay(o) {
    o = o || {};
    var s, w = 0;
    if (o.errors > 0) s = o.errors >= 3 ? 60 : o.errors === 2 ? 30 : 15;
    else if (o.shown > 0) { s = 5; w = 1; }
    else if (o.due && o.live) { s = 10; w = 1; }
    else s = 30;
    var night = num(o.localMin) && o.localMin >= 30 && o.localMin < 330;
    if (!(o.shown > 0) && night) { s = Math.max(s, 60); w = 0; }
    if (num(o.next) && o.next > s) s = o.next;
    return { ms: s * 1000, w: w };
  }
  // A flight of the board is due to move: an arrival from 10 minutes past its
  // time to 20 ahead, a departure from 10 past to 5 ahead.
  function movementDue(arr, dep, nowMs) {
    function inWin(rows, lo, hi) {
      for (var i = 0; i < (rows || []).length; i++) {
        var r = rows[i], t = r ? Number(r._revTs || r._sortTs) || 0 : 0;
        if (t && t >= nowMs - lo * 60000 && t <= nowMs + hi * 60000) return true;
      }
      return false;
    }
    return inWin(arr, 10, 20) || inWin(dep, 10, 5);
  }

  // ── which flight of the board it is ────────────────────────────────────
  // Every callsign a row may fly under: the operator name of its number
  // (_operatorCallsigns, for its operator and for every regional operator
  // of its airline), the callsign its feed heard, and the airline own name.
  function rowCallsigns(r) {
    var out = [];
    function add(c) { c = String(c || '').toUpperCase().replace(/\s+/g, ''); if (c && out.indexOf(c) < 0) out.push(c); }
    try {
      var fl = String(r.flight || '').toUpperCase().replace(/\s+/g, '');
      var ops = [];
      var op = own(r, '_opCode') ? r._opCode : (typeof _gateOpOf === 'function' ? _gateOpOf(r) : '');
      if (op) ops.push(op);
      if (typeof _CS_REGIONAL_FAM !== 'undefined') {
        for (var k in _CS_REGIONAL_FAM) if (own(_CS_REGIONAL_FAM, k) && _CS_REGIONAL_FAM[k] === r.airline) ops.push(k);
      }
      if (typeof _operatorCallsigns === 'function') ops.forEach(function (o) { (_operatorCallsigns(o, fl) || []).forEach(add); });
      add(r._callSign);
      if (typeof _icaoCallsign === 'function') add(_icaoCallsign(fl));
    } catch (e) {}
    return out;
  }
  // The one row of the board this callsign flies, else null (two rows, or
  // none, or the demo: no name from the board).
  function matchRow(cs, ph, rows, nowMs, demo) {
    var c = String(cs || '').toUpperCase().replace(/\s+/g, '');
    if (demo || !c) return null;
    var lists = ph === 'arr' ? ['arr'] : ph === 'dep' ? ['dep'] : ['arr', 'dep'];
    var hit = null, n = 0;
    lists.forEach(function (kind) {
      var lo = kind === 'arr' ? 30 : 60, hi = kind === 'arr' ? 75 : 20;
      var list = (rows && rows[kind]) || [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || !r.flight) continue;
        var t = Number(r._revTs || r._sortTs) || 0;
        if (!t || t < nowMs - lo * 60000 || t > nowMs + hi * 60000) continue;
        if (rowCallsigns(r).indexOf(c) >= 0) { n++; hit = { row: r, kind: kind }; }
      }
    });
    return n === 1 ? hit : null;
  }
  // The airline a callsign names, by its three letters (CALLSIGN_TO_IATA):
  // its code, its regional family code, and its name, or none.
  function airlineOf(cs) {
    var c = String(cs || '').toUpperCase();
    if (!/^[A-Z]{3}\d/.test(c)) return null;
    var code = '';
    try { code = typeof callsignToIata === 'function' ? String(callsignToIata(c) || '') : ''; } catch (e) { code = ''; }
    if (!code) return null;
    var fam = (typeof _CS_REGIONAL_FAM !== 'undefined' && _CS_REGIONAL_FAM[code]) || '';
    var names = typeof AIRLINE_NAME !== 'undefined' ? AIRLINE_NAME : {};
    var name = names[code] || (fam && names[fam]) || '';
    return name ? { code: code, fam: fam, name: name } : null;
  }
  // A name the row or the tables hold, never a bare code.
  function rowAirlineName(row) {
    var n = String((row && row._airlineName) || '').trim();
    var code = String((row && row.airline) || '').trim().toUpperCase();
    if (n && n.toUpperCase() !== code && !/^[A-Z0-9]{2,3}$/.test(n)) return n;
    var names = typeof AIRLINE_NAME !== 'undefined' ? AIRLINE_NAME : {};
    return code && names[code] ? names[code] : '';
  }
  // What the screen says a plane is: { name, flight, kind, city, iata } for
  // a matched flight, { name } for an airline, { word } for any other.
  function labelFor(pl, match) {
    if (match && match.row) {
      var r = match.row;
      // the place is the origin on an arrival row and the destination on a
      // departure row (mapADB)
      var city = match.kind === 'arr' ? (r.origin || '') : (r.dest || '');
      return { name: rowAirlineName(r), flight: String(r.flight || '').replace(/\s+/g, ''), kind: match.kind, city: city, iata: r._locIata || '' };
    }
    var a = pl && pl.cs ? airlineOf(pl.cs) : null;
    if (a) return { name: a.name };
    return { word: String((pl && pl.cat) || '').toUpperCase() === 'A1' ? 'trafficSmallPlane' : 'trafficPlane' };
  }
  // The rows the picture of an airline plane is chosen from (its colours:
  // _mapPlaneAcArt, _mapPlaneWsArt): its own flight, or one made from its
  // callsign. A plane with no airline has none.
  function artRows(pl, match) {
    var cs = String((pl && pl.cs) || '').toUpperCase();
    if (match && match.row) {
      var r = match.row;
      var op = own(r, '_opCode') ? r._opCode : (typeof _gateOpOf === 'function' ? _gateOpOf(r) : '');
      return [{ airline: r.airline, flight: r.flight, _opCode: op || '', _feedCs: cs || r._feedCs || '' }];
    }
    var a = airlineOf(cs);
    if (!a) return null;
    var pre = cs.slice(0, 3), digits = (/^[A-Z]{3}(\d{1,4})/.exec(cs) || [])[1] || '';
    var airline = (pre === 'JZA' || pre === 'ROU') ? 'AC' : a.code;
    var opc = pre === 'JZA' ? 'QK' : pre === 'ROU' ? 'RV' : '';
    return [{ airline: airline, flight: airline + digits, _opCode: opc, _feedCs: cs }];
  }
  function planeSpec(pl, match) {
    var rows = artRows(pl, match);
    var code = trafficTypeCode(pl && pl.ty);
    try {
      if (code && typeof _mapPlaneSpecFor === 'function') return _mapPlaneSpecFor(code, rows);
      if (match && match.row && typeof _mapPlaneSpecFor === 'function') {
        var raw = match.row._aircraftCode || match.row._aircraft;
        if (raw) { var s = _mapPlaneSpecFor(raw, rows); if (s && s.known) return s; }
      }
    } catch (e) {}
    var fb = catFallback(pl && pl.cat);
    var art = (typeof _MAP_PLANE_ART !== 'undefined' && _MAP_PLANE_ART[fb.art]) || { src: '/logos/map-plane-' + fb.art + '.png', len: 42.75, span: 35.63 };
    return { code: '', prop: fb.art === 'prop', known: false, len: fb.dims[0], span: fb.dims[1], art: art, key: fb.art };
  }
  // The list order: Landing, Taking off, Arriving, Departing, Nearby, then
  // the nearest first; at most six.
  function listOrder(items) {
    return items.slice().sort(function (a, b) {
      var sa = STATE_ORDER[a.state], sb = STATE_ORDER[b.state];
      if (sa !== sb) return (sa == null ? 9 : sa) - (sb == null ? 9 : sb);
      return (a.d || 0) - (b.d || 0);
    }).slice(0, LIST_MAX);
  }

  // ═══ THE PAGE ══════════════════════════════════════════════════════════
  var S = null;

  function boardLang() {
    var l = '';
    try { l = typeof lang !== 'undefined' ? lang : ''; } catch (e) { l = ''; }
    try { if (!BoardStrings.isLang(l)) l = BoardStrings.bootLangs()[0]; } catch (e2) {}
    return l || 'en';
  }
  function word(key, l) {
    try { return BoardStrings.bs(key, l || boardLang()); } catch (e) { return ''; }
  }
  function boardLangs() {
    try { return typeof langs !== 'undefined' ? langs : BoardStrings.bootLangs(); } catch (e) { return ['en']; }
  }
  function apInfo(ap) {
    try { return (typeof AP !== 'undefined' && AP[ap]) || {}; } catch (e) { return {}; }
  }

  function titleHtml(ap) {
    var picked = BoardStrings.pairLangs(boardLangs(), ap), out = [], seen = {};
    for (var i = 0; i < picked.length; i++) {
      var w = BoardStrings.bs('trafficTitle', picked[i]);
      if (!w || seen[w]) continue;
      seen[w] = 1;
      out.push(BoardStrings.markHalf('<span class="' + (out.length ? 'fbl-fr' : 'fbl-en') + '">' + esc(w) + '</span>', picked[i]));
    }
    return out.join('');
  }
  function bannerHtml(ap) {
    var lg = '';
    // v24250 — the logo the board resolved from the airport record, never the
    // copy one browser kept (fids_airport_logo_IATA, no board reads it now)
    try { lg = root._fidsResolvedAirportLogo || ''; } catch (e) { lg = ''; }
    var tz = apInfo(ap).tz || null, now = new Date();
    var clock = '', date = '', iata = ap, name = '';
    try { clock = _ocClockTime1(now, tz); } catch (e) {}
    try { date = _ocClockDate(now, tz); } catch (e) {}
    try { iata = _dispIata(ap); } catch (e) {}
    try { name = _apHeaderNameHtml(ap) || esc(apInfo(ap).name || ap); } catch (e) { name = esc(ap); }
    return '<div class="fids-banner bidsv2-fids-banner trf-banner">'
      + '<div class="fids-banner-chevrons" aria-hidden="true"></div>'
      + '<div class="fids-banner-time-block"><div class="fids-banner-time-text">'
      +   '<div class="fids-banner-digirow"><div class="fids-banner-time" id="dedicatedBannerClock">' + esc(clock) + '</div></div>'
      +   '<div class="fids-banner-date" id="bidsBannerDate">' + date + '</div>'
      + '</div></div>'
      + '<div class="fids-airport-pill' + (lg ? ' has-logo' : '') + '">'
      +   (lg ? '<img class="fids-airport-logo-img" src="' + esc(lg) + '" alt="">' : '')
      +   '<div class="fids-airport-text"><div class="fids-airport-iata">' + esc(iata) + '</div>'
      +   '<div class="fids-airport-name">' + name + '</div></div>'
      + '</div>'
      + '<div class="fids-banner-board">'
      +   '<div class="fids-board-icon" aria-hidden="true"><span class="ac-ico ac-ico-landing"></span></div>'
      +   '<div class="fids-board-label">' + titleHtml(ap) + '</div>'
      + '</div>'
      + '</div>';
  }

  // A narrow screen (a phone) has a header of its own: the board banner is
  // laid out for a wall screen. The mark, the title in the language on
  // screen, the airport, and the clock of the banner.
  function miniHtml(ap) {
    var iata = ap;
    try { iata = _dispIata(ap); } catch (e) {}
    return '<div class="trf-mini">'
      + '<span class="ac-ico ac-ico-landing trf-mini-ico" aria-hidden="true"></span>'
      + '<div class="trf-mini-text"><div class="trf-mini-title"></div>'
      + '<div class="trf-mini-ap"><span class="trf-mini-iata">' + esc(iata) + '</span>'
      + (apInfo(ap).name ? '<span class="trf-dot"> · </span>' + esc(apInfo(ap).name) : '') + '</div></div>'
      + '<div class="trf-mini-clock"></div>'
      + '</div>';
  }
  function paintMini() {
    if (!S.miniTitle) return;
    var l = boardLang();
    var t = word('trafficTitle', l);
    if (S.miniTitle.textContent !== t) { S.miniTitle.textContent = t; try { BoardStrings.setLang(S.miniTitle, l); } catch (e) {} }
  }

  function build(ap) {
    var view = document.getElementById('trafficView');
    if (!view) return false;
    view.innerHTML = '<div class="bidsv2-screen trf-screen"><div class="trf-top">' + bannerHtml(ap) + '</div>' + miniHtml(ap)
      + '<div class="trf-body"><div id="trafficMap" class="trf-map"></div>'
      + '<div class="trf-side"><div class="trf-list"></div><div class="trf-note" hidden></div></div></div></div>';
    var img = view.querySelector('.fids-airport-logo-img');
    if (img) img.onerror = function () { this.style.display = 'none'; };
    S.list = view.querySelector('.trf-list');
    S.note = view.querySelector('.trf-note');
    S.miniTitle = view.querySelector('.trf-mini-title');
    S.miniClock = view.querySelector('.trf-mini-clock');
    S.titleLangs = '';
    return true;
  }

  // once: the map has its first tiles (or the wait is over)
  function ready() {
    if (!S || S.readyDone) return;
    S.readyDone = true;
    clearTimeout(S.readyT);
    var cb = S.onReady;
    S.onReady = null;
    if (typeof cb === 'function') { try { cb(); } catch (e) {} }
  }

  // the airport pill of the banner again: the airport logo and name can
  // land with the flight list, after the start. Only the pill, and only
  // when it changed: the clock beside it keeps ticking as it was.
  function refreshBanner() {
    if (!S) return;
    var pill = document.querySelector('#trafficView .trf-top .fids-airport-pill');
    if (!pill) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = bannerHtml(S.ap);
    var fresh = tmp.querySelector('.fids-airport-pill');
    if (!fresh || fresh.outerHTML === pill.outerHTML) return;
    pill.parentNode.replaceChild(fresh, pill);
    var img = fresh.querySelector('.fids-airport-logo-img');
    if (img) img.onerror = function () { this.style.display = 'none'; };
  }

  function makeMap(ap) {
    if (typeof L === 'undefined') return null;
    // a drag, the wheel, a pinch or a double tap moves the map by hand (and
    // stops the camera: wireCam); whole zooms only, 8 to 18
    var m = L.map('trafficMap', {
      zoomControl: false, attributionControl: false, dragging: true, scrollWheelZoom: true,
      doubleClickZoom: true, boxZoom: false, keyboard: false, touchZoom: true, tap: false,
      fadeAnimation: false, zoomAnimation: false, zoomSnap: 1, zoomDelta: 1, minZoom: ZOOM_MIN, maxZoom: ZOOM_MAX
    });
    m.setView(S.idle, IDLE_Z, { animate: false });
    var osm = L.tileLayer('/tiles/osm/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '', zIndex: 1 });
    // the page takes its loader down when the first map is drawn
    osm.once('load', ready);
    osm.addTo(m);
    try { if (typeof _gatePhotoAdd === 'function') _gatePhotoAdd(m); } catch (e) {}
    try {
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(function () { try { m.invalidateSize({ animate: false }); } catch (e) {} }).observe(m.getContainer());
      }
    } catch (e) {}
    return m;
  }

  // ── one plane on the map ───────────────────────────────────────────────
  function newPlane(q, fix, nowS) {
    var memo = S && S.recent ? S.recent[q.id] : null;
    if (memo && S) delete S.recent[q.id];
    var p = { id: q.id, fix: fix, q: q, hist: histFromMemo(memo, nowS), state: '', match: null, born: nowS, out: 0, misses: 0,
      hdg: null, bank: 0, err: null, drawn: null, landing: null, spec: null, specKey: '', capS: null, gnd: null, gndReady: null };
    p.capS = lowCarryS(fix, S ? S.ends : null);
    return p;
  }
  function ensureMarker(p) {
    if (p.marker || !S.map) return;
    var icon = L.divIcon({ className: 'trf-plane', iconSize: [PLANE_BOX, PLANE_BOX], iconAnchor: [PLANE_BOX / 2, PLANE_BOX / 2], html: '' });
    p.marker = L.marker([p.fix.lat, p.fix.lon], { icon: icon, interactive: false, keyboard: false }).addTo(S.map);
    var host = p.marker.getElement ? p.marker.getElement() : p.marker._icon;
    var inner = document.createElement('div');
    inner.className = 'trf-plane-in trf-fade';
    var img = document.createElement('img');
    img.width = PLANE_BOX; img.height = PLANE_BOX; img.alt = '';
    img.onerror = function () {
      var jet = (typeof _MAP_PLANE_ART !== 'undefined' && _MAP_PLANE_ART.jet && _MAP_PLANE_ART.jet.src) || '/logos/map-plane-jet.png';
      if (this.getAttribute('src') !== jet) this.setAttribute('src', jet);
    };
    inner.appendChild(img);
    if (host) host.appendChild(inner);
    p.inner = inner; p.img = img;
    var tagIcon = L.divIcon({ className: 'gate-apron-tag', iconSize: [0, 0], iconAnchor: [0, 0], html: '' });
    p.tag = L.marker([p.fix.lat, p.fix.lon], { icon: tagIcon, interactive: false, keyboard: false }).addTo(S.map);
    var th = p.tag.getElement ? p.tag.getElement() : p.tag._icon;
    var tin = document.createElement('div');
    tin.className = 'gate-apron-tag-in trf-fade';
    var l1 = document.createElement('span'); l1.className = 'gat-l1'; l1.setAttribute('dir', 'ltr');
    var l2 = document.createElement('span'); l2.className = 'gat-l2';
    tin.appendChild(l1); tin.appendChild(l2);
    if (th) th.appendChild(tin);
    p.tagIn = tin; p.l1 = l1; p.l2 = l2;
    inner.style.opacity = '0'; tin.style.opacity = '0';
  }
  function dropPlane(p) {
    var nowS = Date.now() / 1000;
    var memo = histMemo(p, nowS, S.ref);
    if (memo) S.recent[p.id] = memo;
    try { if (p.marker) S.map.removeLayer(p.marker); } catch (e) {}
    try { if (p.tag) S.map.removeLayer(p.tag); } catch (e) {}
    delete S.planes[p.id];
    if (S.pin === p.id) { S.pin = null; S.ctlDirty = true; }
  }
  function paintSpec(p) {
    var spec = planeSpec(p.q, p.match);
    var key = (spec.art && spec.art.src) + '|' + spec.len + '|' + spec.span;
    if (key === p.specKey) return;
    p.spec = spec; p.specKey = key;
    var k = trafficScale(spec);
    p.inner.style.setProperty('--fids-plane-kx', k.kx.toFixed(4));
    p.inner.style.setProperty('--fids-plane-ky', k.ky.toFixed(4));
    if (spec.art && spec.art.src && p.img.getAttribute('src') !== spec.art.src) p.img.setAttribute('src', spec.art.src);
  }
  function paintTag(p, l) {
    var lab = labelFor(p.q, p.match);
    var t1 = lab.flight || (lab.name ? String(lab.name).toLocaleUpperCase() : '') || word(lab.word, l);
    var t2 = word(STATE_KEY[p.state] || 'trafficNearby', l);
    if (p.l1.textContent !== t1) p.l1.textContent = t1;
    if (p.l2.textContent !== t2) { p.l2.textContent = t2; try { BoardStrings.setLang(p.l2, l); } catch (e) {} }
    if (lab.word) { try { BoardStrings.setLang(p.l1, l); } catch (e) {} }
  }

  // ── a poll answer ──────────────────────────────────────────────────────
  function onAnswer(j, recvS) {
    S.st = j && j.st;
    S.next = j && num(j.next) ? j.next : null;
    if (!j || j.st !== 'live') { S.fails++; return; }
    S.fails = 0;
    var seen = {};
    var ends = S.ends, ref = S.ref, nowMs = recvS * 1000;
    var rows = null;
    if (!S.demo) {
      try { rows = { arr: _gateFeedRows('arr'), dep: _gateFeedRows('dep') }; } catch (e) { rows = null; }
    }
    (j.planes || []).forEach(function (q) {
      if (!q || typeof q.id !== 'string' || !num(q.lat) || !num(q.lon)) return;
      seen[q.id] = 1;
      var t = recvS - (num(q.ago) ? q.ago : 0);
      var p = S.planes[q.id];
      if (!p) {
        if (!(q.ago <= FRESH_S)) return;
        p = S.planes[q.id] = newPlane(q, { lat: q.lat, lon: q.lon, trk: q.trk, gs: q.gs, alt: q.alt, vs: q.vs, t: t }, recvS);
        ensureMarker(p);
      } else {
        p.misses = 0;
        if (p.fix.lat === q.lat && p.fix.lon === q.lon) return;   // the same position again
        // a plane on its ground phase heard again (a new position, so still
        // in the air): one still on its way in times its touchdown again and
        // is drawn on (the handoff came early, or the receiver lost it for
        // a while), with the camera still on it; a go-around, or a position
        // anywhere else (off its final), ends it
        var onGround = null;
        if (p.gnd) {
          var gf = groundFix(p, q);
          if (gf === 'ignore') return;
          if (gf === 'final' && groundRefix(p, q, t)) {
            p.fix = { lat: q.lat, lon: q.lon, trk: q.trk, gs: q.gs, alt: q.alt, vs: q.vs, t: t, trkPrev: p.fix.trk, tPrev: p.fix.t };
            p.q = q;
            S.listDirty = true;
            return;
          }
          onGround = p.drawn;
          endGround(p, gf, recvS);
          S.listDirty = true;
        }
        var was = onGround || drawnPos(p, recvS);
        p.fix = { lat: q.lat, lon: q.lon, trk: q.trk, gs: q.gs, alt: q.alt, vs: q.vs, t: t, trkPrev: p.fix.trk, tPrev: p.fix.t };
        p.q = q;
        p.out = 0;
        p.capS = lowCarryS(p.fix, S.ends);
        var tgt = drPos(p.fix, recvS);
        var errKm = was ? kmBetween([was.lat, was.lon], [tgt.lat, tgt.lon]) : 0;
        p.err = (was && errKm <= SNAP_KM) ? { dLat: was.lat - tgt.lat, dLon: was.lon - tgt.lon, at: recvS } : null;
      }
      p.q = q;
      var sticky = p.match;
      var m = rows ? matchRow(q.cs, q.ph, rows, nowMs, S.demo) : null;
      if (m) p.match = m;
      else if (!(sticky && (q.ph === 'loc' || q.ph === 'keep'))) p.match = null;
      p.state = stateWord(q, p.hist, { ref: ref, ends: ends, nowS: recvS });
      p.landing = p.state === 'landing' ? (p.hist.end || null) : null;
      paintSpec(p);
      p.gndReady = readyFor(p, recvS);
    });
    Object.keys(S.planes).forEach(function (id) {
      var p = S.planes[id];
      if (!seen[id]) p.misses++;
      // a plane on the ground keeps its row: the board copy of it, found
      // again, and the board Arrived (the row own word) fades it sooner
      if (p.gnd && rows) {
        var r = findRow(rows.arr, p.gnd.rowKey);
        if (r) {
          p.match = { row: r, kind: 'arr' };
          try { if (typeof _gateOnBlocksWord === 'function' && _gateOnBlocksWord(r)) p.gnd.confirmed = true; } catch (e) {}
        }
      }
    });
    Object.keys(S.recent).forEach(function (id) {
      if (!(recvS < S.recent[id].until)) delete S.recent[id];
    });
  }

  // The board row of a plane on the ground, found again by its key.
  function findRow(arr, key) {
    if (!key || !arr) return null;
    for (var i = 0; i < arr.length; i++) {
      try { if (_gateRowKey(arr[i]) === key) return arr[i]; } catch (e) { return null; }
    }
    return null;
  }
  // The full landing this plane may have now (groundReady with what the
  // page holds: the taxi file fetched at the start, and the FR24 leg of its
  // flight when the landings route has answered for it, else none), else
  // null.
  function readyFor(p, nowS) {
    if (!p.landing || p.gnd || S.demo) return null;
    var f = p.match && p.match.kind === 'arr' ? rowFlight(p.match.row) : '';
    var got = f ? S.land[f] : null;
    var taxi = null;
    try { taxi = typeof _apTaxiFor === 'function' ? _apTaxiFor(S.ap) : null; } catch (e) { taxi = null; }
    if (!taxi) return null;
    return groundReady(p, { ap: S.ap, ref: S.ref, taxi: taxi, leg: got ? got.leg : null, skew: S.skew, nowS: nowS, demo: S.demo, dj: S.dj });
  }
  // An answer of the landings route: the FR24 clock against this one, the
  // legs by flight, then each plane: the evidence for one on the ground,
  // else whether it may have its full landing.
  function onLand(j, recvS) {
    if (!j || j.st !== 'ok' || !Array.isArray(j.legs)) return;
    if (num(j.now)) S.skew = j.now - recvS;
    j.legs.forEach(function (leg) {
      if (leg && typeof leg.f === 'string') S.land[leg.f] = { leg: leg, at: recvS };
    });
    Object.keys(S.land).forEach(function (f) { if (recvS - S.land[f].at > 600) delete S.land[f]; });
    var taxi = null, gates = null;
    try { taxi = typeof _apTaxiFor === 'function' ? _apTaxiFor(S.ap) : null; } catch (e) { taxi = null; }
    try { gates = typeof _apGatesFor === 'function' ? _apGatesFor(S.ap) : null; } catch (e) { gates = null; }
    Object.keys(S.planes).forEach(function (id) {
      var p = S.planes[id];
      var f = p.match && p.match.kind === 'arr' ? rowFlight(p.match.row) : '';
      var got = f ? S.land[f] : null;
      if (p.gnd) {
        if (got && got.at === recvS) {
          var said = groundEvidence(p, got.leg, S.skew, recvS, { taxi: taxi, gates: gates });
          if (said) S.listDirty = true;
        }
      } else p.gndReady = readyFor(p, recvS);
    });
  }
  // Ask the landings route, at most every 10 s, one request at a time, for
  // the arrivals near, landing or on the ground (landFlights).
  function landAsk() {
    if (!S || S.demo || S.landBusy || paused()) return;
    var nowS = Date.now() / 1000;
    if (nowS - S.landAt < LAND_ASK_S) return;
    var list = [];
    Object.keys(S.planes).forEach(function (id) { list.push(S.planes[id]); });
    var fl = landFlights(list, S.ref);
    if (!fl.length) return;
    S.landAt = nowS;
    S.landBusy = true;
    var lurl = '/traffic/' + encodeURIComponent(S.ap) + '/landings?f=' + fl.map(encodeURIComponent).join(',');
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var to = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) {} }, 10000);
    fetch(lurl, { cache: 'no-store', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) { onLand(j, Date.now() / 1000); })
      .catch(function () {})
      .then(function () { clearTimeout(to); S.landBusy = false; });
  }

  // where the plane is drawn now (with what is left of a correction)
  function targetPos(p, nowS) {
    if (p.gnd) return p.gnd.pos || groundStep(p, nowS, 0);
    if (p.landing) return landingPath(p.fix, p.landing, nowS);
    return drPos(p.fix, nowS, num(p.capS) ? Math.min(p.capS, DR_CAP_S + FADE_OUT_S) : DR_CAP_S + FADE_OUT_S);
  }
  function drawnPos(p, nowS) {
    var t = targetPos(p, nowS);
    if (p.err) {
      var u = clamp((nowS - p.err.at) / BLEND_S, 0, 1);
      var k = 1 - u * u * (3 - 2 * u);
      if (k <= 0) p.err = null;
      else { t = { lat: t.lat + p.err.dLat * k, lon: t.lon + p.err.dLon * k, hdg: t.hdg, op: t.op, done: t.done, fadeStart: t.fadeStart }; }
    }
    return t;
  }

  // ── every frame ────────────────────────────────────────────────────────
  function frame(ts) {
    S.raf = 0;
    if (!S.map || document.hidden) return;
    var nowS = Date.now() / 1000;
    var dts = S.lastTs ? clamp((ts - S.lastTs) / 1000, 0, 0.25) : 0;
    S.lastTs = ts;
    var z = S.map.getZoom();
    // the size of the planes follows the zoom, also while the camera moves
    var box = Math.round(planeBoxFor(z) * 2) / 2;
    if (box !== S.box) {
      S.box = box;
      try { S.map.getContainer().style.setProperty('--trf-box', box + 'px'); } catch (e) {}
    }
    Object.keys(S.planes).forEach(function (id) {
      var p = S.planes[id];
      if (!p.marker) return;
      var pos = p.gnd ? groundStep(p, nowS, dts) : drawnPos(p, nowS);
      // THE HANDOFF: a landing plane with its full landing ready goes on to
      // the ground at the moment its fade would start (not when that moment
      // is long gone: a page back on screen fades it as before)
      if (p.landing && !p.gnd && p.gndReady && p.drawn && num(pos.fadeStart) && nowS >= pos.fadeStart && nowS - pos.fadeStart < HANDOFF_LATE_S) {
        if (startGround(p, nowS)) { pos = p.gnd.pos; S.listDirty = true; }
      }
      // on the ground: Landing, then Landed, then held at the stand and
      // faded (groundState)
      if (p.gnd) {
        // at touchdown the list drops the height at once
        if (!p.gnd.downShown && nowS > p.gnd.t0) { p.gnd.downShown = true; S.listDirty = true; }
        var gs = groundState(p.gnd, nowS);
        if (gs.state !== p.state) { p.state = gs.state; S.listDirty = true; }
        if (!p.out && nowS >= gs.outAt) p.out = Math.min(nowS, gs.outAt);
      }
      // fade out at the end of the carry, or after two answers without it;
      // a landing plane fades on its own path
      // (timed from the end of the carry, so a plane last heard while the
      // page was hidden is gone at once, not shown again at full strength)
      if (!p.landing && !p.gnd && !p.out) {
        var capS = num(p.capS) ? Math.min(Math.max(p.capS, LOW_HOLD_S), DR_CAP_S) : DR_CAP_S;
        if (nowS - p.fix.t >= capS) p.out = Math.min(nowS, p.fix.t + capS);
        else if (p.misses >= 2) p.out = nowS;
      }
      var op = clamp((nowS - p.born) / FADE_IN_S, 0, 1);
      if (p.out) op *= clamp(1 - (nowS - p.out) / FADE_OUT_S, 0, 1);
      if (p.landing) op *= num(pos.op) ? pos.op : 1;
      if ((p.out && nowS - p.out >= FADE_OUT_S) || (p.landing && pos.done)) { dropPlane(p); S.listDirty = true; return; }
      // the nose: set at once when the plane is first drawn, then turned at
      // most 60 degrees a second
      var turned = 0;
      if (p.hdg === null) p.hdg = pos.hdg;
      else {
        var lim = SLEW_DPS * dts;
        var dh = clamp(angSigned(pos.hdg - p.hdg), -lim, lim);
        p.hdg = norm360(p.hdg + dh);
        turned = dh;
      }
      var bankTgt = dts > 0 ? clamp((turned / dts) * BANK_MAX / TURN_MAX_DPS, -BANK_MAX, BANK_MAX) : 0;
      if (p.gnd && nowS > p.gnd.t0) bankTgt = 0;   // wheels on the ground
      p.bank = p.bank + (bankTgt - p.bank) * Math.min(1, dts / BANK_EASE_S);
      p.drawn = pos;
      p.marker.setLatLng([pos.lat, pos.lon]);
      p.tag.setLatLng([pos.lat, pos.lon]);
      var sx = 0, sy = 0;
      try { var pp = S.map.project([pos.lat, pos.lon], z); sx = pp.x - Math.round(pp.x); sy = pp.y - Math.round(pp.y); } catch (e) {}
      p.inner.style.transform = 'translate(' + sx.toFixed(3) + 'px,' + sy.toFixed(3) + 'px) rotate(' + p.hdg.toFixed(2) + 'deg)'
        + (Math.abs(p.bank) > 0.2 ? ' scaleX(' + Math.cos(Math.min(40, Math.abs(p.bank) * 1.5) * RAD).toFixed(3) + ')' : '');
      var o = op.toFixed(3);
      if (p.inner.style.opacity !== o) { p.inner.style.opacity = o; p.tagIn.style.opacity = o; }
    });
    // the words follow the language on screen
    var l = boardLang();
    if (l !== S.paintedLang) { S.paintedLang = l; S.listDirty = true; }
    var tl = boardLangs().join(',');
    if (tl !== S.titleLangs) { S.titleLangs = tl; repaintTitle(); }
    if (S.listDirty) { S.listDirty = false; paintList(); }
    if (S.ctlDirty) { S.ctlDirty = false; paintCam(); }
    if (ts - (S.tagPlacedAt || 0) > 1000) {
      S.tagPlacedAt = ts;
      try { _gateApronTagPlace(S.map); } catch (e) {}
      // the clock of the narrow header is the banner clock
      var bc = document.getElementById('dedicatedBannerClock');
      if (S.miniClock && bc && S.miniClock.textContent !== bc.textContent) S.miniClock.textContent = bc.textContent;
    }
    camera(Date.now());
    loop();
  }
  function loop() {
    if (!S.raf && !document.hidden) S.raf = requestAnimationFrame(frame);
  }

  function repaintTitle() {
    var el = document.querySelector('#trafficView .fids-board-label');
    if (el) el.innerHTML = titleHtml(S.ap);
  }

  function camera(nowMs) {
    if (S.cam === 'free') return;   // moved by hand: the map is left alone
    var size = S.map.getSize();
    if (!size || !(size.x > 40) || !(size.y > 40)) return;
    var dtMs = S.camAt ? clamp(nowMs - S.camAt, 0, 250) : 0;
    S.camAt = nowMs;
    var planes = [];
    Object.keys(S.planes).forEach(function (id) {
      var p = S.planes[id];
      if (!p.drawn) return;
      // a plane fading at its stand is not framed: the camera goes on at once
      if (p.gnd && p.out) return;
      var o = { lat: p.drawn.lat, lon: p.drawn.lon, state: p.state, end: p.landing, d: kmBetween(S.ref, [p.drawn.lat, p.drawn.lon]),
        hdg: num(p.hdg) ? p.hdg : p.drawn.hdg, pin: S.pin === id };
      // a plane on the ground: what is left to its stand
      // with no stand the plan ends where it fades on the runway: the camera
      // follows the roll-out at one zoom and leaves once, as it fades
      if (p.gnd) o.gnd = { left: p.gnd.place ? Math.max(0, p.gnd.plan.total - p.gnd.s) : Math.max(GROUND_Z16_M - 1, p.gnd.plan.total - p.gnd.s), hdg: num(p.hdg) ? p.hdg : p.drawn.hdg, at: p.gnd.start };
      planes.push(o);
    });
    var st = pickShot(planes, nowMs, S.shot, { w: size.x, h: size.y, ref: S.ref, idle: S.idle, mode: S.cam });
    S.shot = st;
    var lead = st.kind === 'pin' ? 0.15 : 0.2;
    if (st.moved && (st.kind === 'ground' || st.kind === 'pin') && st.follow) {
      // onto the plane on the ground: at the follow spot, the way ahead in view
      try {
        if (typeof _gateCamFly === 'function') _gateCamFly(S.map, _gateCamSpot(S.map, st.follow.ll, st.follow.hdg, st.zoom, lead), st.zoom, 2.0);
        else S.map.setView(st.follow.ll, st.zoom, { animate: false });
      } catch (e) {}
      clearTimeout(S.snapT);
      S.snapT = setTimeout(function () { try { if (typeof _gateCamSnap === 'function') _gateCamSnap(S.map); } catch (e) {} }, 2400);
      return;
    }
    if ((st.kind === 'ground' || st.kind === 'pin') && st.follow) {
      try { if (typeof _gateCamFollow === 'function') _gateCamFollow(S.map, st.follow.ll, dtMs, st.follow.hdg, lead); } catch (e) {}
      return;
    }
    if (st.moved) {
      var dz = Math.abs(st.zoom - S.map.getZoom());
      var c = S.map.getCenter();
      if (dz < 0.01 && kmBetween([c.lat, c.lng], st.center) < 0.005) return;
      var dur = Math.min(3, 1.6 + 0.25 * dz);
      try {
        if (typeof _gateCamFly === 'function') _gateCamFly(S.map, st.center, st.zoom, dur);
        else S.map.setView(st.center, st.zoom, { animate: false });
      } catch (e) {}
      clearTimeout(S.snapT);
      S.snapT = setTimeout(function () { try { if (typeof _gateCamSnap === 'function') _gateCamSnap(S.map); } catch (e) {} }, dur * 1000 + 400);
    }
  }

  // ── the camera buttons ─────────────────────────────────────────────────
  // Follow and Wide view (the camera picks), + and - (by hand). Their words
  // are in the lead language of the board, as the menu bar words are: a
  // button that changed language every few seconds would be hard to find.
  var ICON_FOLLOW = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICON_WIDE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_IN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var ICON_OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  function leadLang() {
    try { return BoardStrings.bootLangs()[0] || 'en'; } catch (e) { return 'en'; }
  }
  function camKept() {
    try { return root.localStorage ? root.localStorage.getItem(CAM_STORE + S.ap) : ''; } catch (e) { return ''; }
  }
  function camKeep(m) {
    try { if (root.localStorage) root.localStorage.setItem(CAM_STORE + S.ap, m); } catch (e) {}
  }
  function buildCam() {
    var host = S.map && S.map.getContainer ? S.map.getContainer() : null;
    if (!host) return;
    var box = document.createElement('div');
    box.className = 'trf-cam';
    box.innerHTML = '<div class="trf-cam-group">'
      + '<button type="button" class="trf-cam-btn trf-cam-mode" data-cam="follow">' + ICON_FOLLOW + '<span class="trf-cam-word"></span></button>'
      + '<button type="button" class="trf-cam-btn trf-cam-mode" data-cam="wide">' + ICON_WIDE + '<span class="trf-cam-word"></span></button>'
      + '</div><div class="trf-cam-group">'
      + '<button type="button" class="trf-cam-btn trf-cam-z" data-zoom="1">' + ICON_IN + '</button>'
      + '<button type="button" class="trf-cam-btn trf-cam-z" data-zoom="-1">' + ICON_OUT + '</button>'
      + '</div>';
    host.appendChild(box);
    try { L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box); } catch (e) {}
    box.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b) return;
      if (b.getAttribute('data-cam')) setCam(b.getAttribute('data-cam'), null);
      else zoomBy(parseInt(b.getAttribute('data-zoom'), 10) || 0);
    });
    S.ctl = box;
    paintCam();
  }
  function paintCam() {
    if (!S.ctl) return;
    var l = leadLang();
    var shown = !S.ctlHidden || S.cam === 'free' || !!S.pin;
    S.ctl.classList.toggle('is-hidden', !shown);
    Array.prototype.forEach.call(S.ctl.querySelectorAll('.trf-cam-mode'), function (b) {
      var m = b.getAttribute('data-cam');
      var on = S.cam === m;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var w = word(m === 'wide' ? 'trafficCamWide' : 'trafficCamFollow', l);
      var sp = b.querySelector('.trf-cam-word');
      if (sp && sp.textContent !== w) { sp.textContent = w; try { BoardStrings.setLang(sp, l); } catch (e) {} }
    });
    Array.prototype.forEach.call(S.ctl.querySelectorAll('.trf-cam-z'), function (b) {
      var a = word(b.getAttribute('data-zoom') === '1' ? 'trafficZoomIn' : 'trafficZoomOut', l);
      if (b.getAttribute('aria-label') !== a) { b.setAttribute('aria-label', a); try { BoardStrings.setLang(b, l); } catch (e) {} }
      b.title = a;
    });
  }
  // Follow or Wide view: the camera takes the map again, from where it is.
  // pin: the plane to follow (a tap on the list), or null.
  function setCam(m, pin) {
    if (CAM_MODES.indexOf(m) < 0) return;
    pin = m === 'follow' ? (pin || null) : null;
    // the mode on screen tapped again: nothing moves (a new shot would fly
    // the camera out of a final and back)
    if (S.cam === m && S.pin === pin) { wake(); paintCam(); return; }
    S.zoomTo = null;
    S.cam = m;
    S.pin = pin;
    camKeep(m);
    S.shot = null;
    S.listDirty = true;
    wake();
    paintCam();
  }
  // by hand: the camera stops until Follow or Wide view is tapped again
  function handMove() {
    if (S.cam === 'free') return;
    S.cam = 'free';
    S.pin = null;
    S.zoomTo = null;
    clearTimeout(S.snapT);
    try { if (S.map._fidsCam) S.map._fidsCam.gl = null; S.map._fidsCamFly = 0; } catch (e) {}
    S.listDirty = true;
    paintCam();
  }
  function zoomBy(d) {
    if (!d || !S.map) return;
    handMove();
    // taps in quick succession step on from the zoom still being flown to,
    // never from the zoom part way there
    var base = (S.zoomTo != null && S.map._fidsCamFly > Date.now()) ? S.zoomTo : Math.round(S.map.getZoom());
    var z = clamp(base + d, ZOOM_MIN, ZOOM_MAX);
    if (z === base && z === S.map.getZoom()) return;
    S.zoomTo = z;
    try {
      var c = S.map.getCenter();
      if (typeof _gateCamFly === 'function') _gateCamFly(S.map, [c.lat, c.lng], z, 0.5);
      else S.map.setZoom(z);
    } catch (e) {}
    clearTimeout(S.snapT);
    S.snapT = setTimeout(function () { try { if (typeof _gateCamSnap === 'function') _gateCamSnap(S.map); } catch (e) {} }, 900);
  }
  // the buttons come with any touch, move or key, and go 8 s later
  function wake() {
    if (!S || !S.ctl) return;
    clearTimeout(S.ctlT);
    if (S.ctlHidden) { S.ctlHidden = false; paintCam(); }
    S.ctlT = setTimeout(function () { if (S) { S.ctlHidden = true; paintCam(); } }, CTL_HIDE_MS);
  }
  function wireCam() {
    var m = S.map;
    if (!m) return;
    try { m.on('dragstart', handMove); m.on('dblclick', handMove); } catch (e) {}
    // stopped by hand: when a drag (or its glide) ends, the map goes back to
    // a whole zoom and whole pixels, where it is drawn sharp (a drag that cut
    // a camera flight short leaves it part way between two zooms)
    try {
      m.on('moveend', function () {
        if (!S || S.cam !== 'free' || S.map._fidsCamFly > Date.now()) return;
        var z = S.map.getZoom();
        if (Math.abs(z - Math.round(z)) > 1e-6) S.map.setView(S.map.getCenter(), Math.round(z), { animate: false });
        else if (typeof _gateCamSnap === 'function') _gateCamSnap(S.map);
      });
    } catch (e) {}
    // on a phone one finger scrolls the page down to the list: no drag
    // there (two fingers still pinch and move the map, and + and - zoom)
    try {
      var mq = typeof root.matchMedia === 'function' ? root.matchMedia('(max-width: 700px)') : null;
      var fitDrag = function () { try { if (mq && mq.matches) m.dragging.disable(); else m.dragging.enable(); } catch (e) {} };
      fitDrag();
      if (mq) { if (mq.addEventListener) mq.addEventListener('change', fitDrag); else if (mq.addListener) mq.addListener(fitDrag); }
    } catch (e) {}
    var el = m.getContainer();
    el.addEventListener('wheel', handMove, { passive: true });
    el.addEventListener('touchstart', function (ev) { if (ev.touches && ev.touches.length > 1) handMove(); }, { passive: true });
    ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel'].forEach(function (t) {
      document.addEventListener(t, wake, { passive: true });
    });
    // a tap on a plane of the list follows it; a tap on the plane followed
    // lets the camera pick again
    if (S.list) {
      var pick = function (ev) {
        var it = ev.target && ev.target.closest ? ev.target.closest('.trf-item') : null;
        if (!it) return;
        var id = it.getAttribute('data-id');
        if (!id || !own(S.planes, id)) return;
        setCam('follow', S.pin === id ? null : id);
      };
      S.list.addEventListener('click', pick);
      // a press on the list holds its repaint until it is let go, so the tap
      // lands on the row it started on
      S.list.addEventListener('pointerdown', function () { S.listDownAt = Date.now(); }, { passive: true });
      ['pointerup', 'pointercancel'].forEach(function (t) {
        document.addEventListener(t, function () { if (S) S.listDownAt = 0; }, { passive: true });
      });
      S.list.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(ev); }
      });
    }
  }

  // ── the list beside the map ────────────────────────────────────────────
  function logoHtml(p) {
    var code = '';
    if (p.match && p.match.row) code = String(p.match.row.airline || '');
    else { var a = airlineOf(p.q.cs); if (a) code = a.code; }
    if (!code || typeof _beltLogo !== 'function') return '';
    var h = '';
    try { h = _beltLogo(code, '') || ''; } catch (e) { h = ''; }
    if (/logo-monogram/.test(h)) {
      var fam = (typeof _CS_REGIONAL_FAM !== 'undefined' && _CS_REGIONAL_FAM[code]) || '';
      h = '';
      if (fam) { try { h = _beltLogo(fam, '') || ''; } catch (e) { h = ''; } }
      if (/logo-monogram/.test(h)) h = '';
    }
    return h;
  }
  function cityHtml(lab, l) {
    if (!lab.city && !lab.iata) return '';
    var disp = '';
    try { disp = formatCityIata(lab.city, lab.iata, l); } catch (e) { disp = lab.city || ''; }
    var h = '';
    try { h = cityCodeSplitHtml(disp); } catch (e) { h = esc(disp); }
    var head = word(lab.kind === 'dep' ? 'colTo' : 'colFrom', l);
    return '<span class="trf-dir">' + esc(head) + '</span> ' + h;
  }
  function typeName(p) {
    var c = p.spec && p.spec.code;
    try { return c && typeof IATA_AIRCRAFT !== 'undefined' && IATA_AIRCRAFT[c] ? String(IATA_AIRCRAFT[c]) : ''; } catch (e) { return ''; }
  }
  function heightHtml(p, l) {
    if (p.gnd && Date.now() / 1000 > p.gnd.t0) return '';   // on the ground: no height
    var a = p.fix && num(p.fix.alt) ? Math.round(p.fix.alt / 100) * 100 : null;
    if (a === null) return '';
    var unit = '';
    try { unit = (_lblEntry('feetUnit') || {})[l] || ''; } catch (e) { unit = ''; }
    var n = '';
    try { n = BoardStrings.num(a, l); } catch (e) { n = String(a); }
    return '<span class="trf-alt">' + esc(n) + '</span>' + (unit ? ' <span class="trf-unit">' + esc(unit) + '</span>' : '');
  }
  function paintList() {
    if (!S.list) return;
    paintMini();
    var l = boardLang();
    var items = [];
    Object.keys(S.planes).forEach(function (id) {
      var p = S.planes[id];
      if (!p.drawn || !p.marker) return;
      items.push({ p: p, state: p.state || 'nearby', d: kmBetween(S.ref, [p.drawn.lat, p.drawn.lon]) });
    });
    Object.keys(S.planes).forEach(function (id) { var p = S.planes[id]; if (p.marker) paintTag(p, l); });
    var html = listOrder(items).map(function (it) {
      var p = it.p, lab = labelFor(p.q, p.match);
      var name = lab.name ? String(lab.name).toLocaleUpperCase() : word(lab.word || 'trafficPlane', l);
      // the airline mark, else a plain plane mark (never an empty box)
      var logo = (lab.word ? '' : logoHtml(p)) || '<span class="ac-ico ac-ico-dest trf-glyph" aria-hidden="true"></span>';
      var line2 = [];
      if (lab.flight) line2.push('<span class="trf-flight" dir="ltr">' + esc(lab.flight) + '</span>');
      var ch = cityHtml(lab, l);
      if (ch) line2.push('<span class="trf-city">' + ch + '</span>');
      var line3 = [];
      var tn = typeName(p);
      if (tn) line3.push('<span class="trf-type">' + esc(tn) + '</span>');
      var hh = heightHtml(p, l);
      if (hh) line3.push('<span class="trf-height">' + hh + '</span>');
      // the name and the state on the first line; the flight and the place,
      // then the type and the height, each on a line of the full width
      var pinned = S.pin === p.id;
      return '<div class="trf-item trf-st-' + esc(it.state) + (pinned ? ' trf-pinned' : '') + '" data-id="' + esc(p.id) + '" role="button" tabindex="0" aria-pressed="' + (pinned ? 'true' : 'false') + '">'
        + '<div class="trf-logo">' + logo + '</div>'
        + '<div class="trf-main">'
        +   '<div class="trf-head"><div class="trf-name">' + esc(name) + '</div>'
        +   '<div class="trf-chip">' + esc(word(STATE_KEY[it.state] || 'trafficNearby', l)) + '</div></div>'
        +   (line2.length ? '<div class="trf-line">' + line2.join('<span class="trf-dot"> · </span>') + '</div>' : '')
        +   (line3.length ? '<div class="trf-line trf-sub">' + line3.join('<span class="trf-dot"> · </span>') + '</div>' : '')
        + '</div>'
        + '</div>';
    }).join('');
    if (S.listHtml !== html && S.listDownAt && Date.now() - S.listDownAt < LIST_HOLD_MS) {
      S.listDirty = true;   // painted on a later frame, once the press is over
    } else if (S.listHtml !== html) {
      // the row with the keyboard focus keeps it across the repaint
      var ae = document.activeElement;
      var keepId = ae && ae !== S.list && S.list.contains(ae) && ae.getAttribute ? ae.getAttribute('data-id') : null;
      S.listHtml = html;
      S.list.innerHTML = html;
      if (keepId) {
        var back = null;
        Array.prototype.forEach.call(S.list.querySelectorAll('.trf-item[data-id]'), function (e) { if (e.getAttribute('data-id') === keepId) back = e; });
        if (back) { try { back.focus({ preventScroll: true }); } catch (e) {} }
      }
      try { Array.prototype.forEach.call(S.list.querySelectorAll('.trf-name, .trf-chip, .trf-dir, .trf-unit'), function (e) { BoardStrings.setLang(e, l); }); } catch (e) {}
    }
    paintNote(items.length, l);
  }
  function paintNote(shown, l) {
    if (!S.note) return;
    var key = '';
    var down = S.st === 'off' || S.st === 'stale' || S.st === 'none' || S.st === 'err' || S.fails >= 2;
    if (!shown && down) key = 'trafficNoData';
    else if (!shown && S.st === 'live') key = 'trafficEmpty';
    var txt = key ? word(key, l) : '';
    S.note.hidden = !txt;
    if (S.note.textContent !== txt) { S.note.textContent = txt; try { BoardStrings.setLang(S.note, l); } catch (e) {} }
  }

  // ── asking the route ───────────────────────────────────────────────────
  function localMinutes() {
    try {
      var tz = apInfo(S.ap).tz;
      var h = typeof _gateLocalHour === 'function' ? _gateLocalHour(Date.now(), tz) : -1;
      return h >= 0 ? h * 60 + new Date().getUTCMinutes() : null;
    } catch (e) { return null; }
  }
  function shownCount() {
    var n = 0;
    Object.keys(S.planes).forEach(function (id) { if (S.planes[id].marker) n++; });
    return n;
  }
  function due() {
    if (S.demo) return false;
    try { return movementDue(_gateFeedRows('arr'), _gateFeedRows('dep'), Date.now()); } catch (e) { return false; }
  }
  function schedule(ms) {
    clearTimeout(S.pollT);
    S.pollT = setTimeout(poll, ms);
  }
  function paused() {
    try { return document.hidden || (typeof root._ocIdle === 'function' && root._ocIdle()); } catch (e) { return false; }
  }
  function poll() {
    S.pollT = 0;
    if (S.busy) return;
    if (paused()) return;   // asked again when the page is back on screen
    if (watchAirport()) return;
    var pace = pollDelay({ shown: shownCount(), due: due(), live: !S.demo, localMin: localMinutes(), errors: 0, next: null });
    var keep = Object.keys(S.planes).slice(0, KEEP_MAX).join(',');
    var url = '/traffic/' + encodeURIComponent(S.ap) + '?w=' + pace.w + (keep ? '&keep=' + keep : '');
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var to = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) {} }, 10000);
    S.busy = true;
    fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) {
        S.errors = (j && j.st && j.st !== 'err') ? 0 : S.errors + 1;
        onAnswer(j, Date.now() / 1000);
      })
      .catch(function () { S.errors++; S.fails++; S.st = 'err'; })
      .then(function () {
        clearTimeout(to);
        S.busy = false;
        S.listDirty = true;
        loop();
        landAsk();
        var next = pollDelay({ shown: shownCount(), due: due(), live: !S.demo, localMin: localMinutes(), errors: S.errors, next: S.next });
        schedule(next.ms);
      });
  }
  function onVisible() {
    if (!S) return;
    if (document.hidden) { if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } return; }
    S.lastTs = 0;
    loop();
    if (!S.busy) { clearTimeout(S.pollT); poll(); }
  }

  // ── the airport and the screen type ────────────────────────────────────
  function modeParams() { return S.demo ? { mode: 'demo' } : {}; }
  function boardUrl(ap, page) {
    try { if (typeof root.fidsBoardUrl === 'function') return root.fidsBoardUrl(ap, page, modeParams()); } catch (e) {}
    return page + '.html?ap=' + encodeURIComponent(ap) + (S.demo ? '&mode=demo' : '');
  }
  // The airport picker changed the airport: another screen of the list is
  // opened afresh, any other airport opens its board.
  function watchAirport() {
    var ap = '';
    try { ap = typeof _pageAirport === 'function' ? _pageAirport() : ''; } catch (e) { ap = ''; }
    if (!ap || ap === S.ap) return false;
    var list = root.FIDS_TRAFFIC_AIRPORTS || {};
    location.replace(boardUrl(ap, own(list, ap) ? 'traffic' : 'fids'));
    return true;
  }
  // The board screen type selector: this screen is one of its choices here,
  // and picking another opens that board.
  function wireSelector() {
    var sel = document.getElementById('screenTypeSel');
    if (!sel) return;
    if (!sel.querySelector('option[value="traffic"]')) {
      var o = document.createElement('option');
      o.value = 'traffic';
      o.setAttribute('data-i18n', 'trafficTitle');
      o.setAttribute('data-i18n-one', '');
      o.setAttribute('data-i18n-upper', '');
      sel.appendChild(o);
      try { BoardStrings.applyStatic(sel); } catch (e) {}
    }
    sel.value = 'traffic';
    sel.onchange = function () {
      var v = sel.value;
      if (v === 'traffic') return;
      var page = { main: 'fids', gate: 'gids', baggage: 'bids' }[v] || 'fids';
      location.href = boardUrl(S.ap, page);
    };
  }

  function start(ap, opts) {
    opts = opts || {};
    if (S) return S;
    var code = String(ap || '').toUpperCase();
    var list = root.FIDS_TRAFFIC_AIRPORTS || {};
    if (!own(list, code)) return null;
    var photo = (typeof _GATE_PHOTO !== 'undefined' && _GATE_PHOTO[code]) || null;
    var idle = list[code].ref;
    if (photo && photo.bounds) idle = [(photo.bounds[0][0] + photo.bounds[1][0]) / 2, (photo.bounds[0][1] + photo.bounds[1][1]) / 2];
    S = { ap: code, demo: !!opts.demo, ref: list[code].ref, idle: idle, planes: {}, fails: 0, errors: 0, st: '', next: null,
      ends: runwayEnds(typeof AIRPORT_RUNWAYS !== 'undefined' ? AIRPORT_RUNWAYS[code] : (root.AIRPORT_RUNWAYS || {})[code]),
      shot: null, raf: 0, busy: false, pollT: 0, listDirty: true, recent: {},
      land: {}, landAt: 0, landBusy: false, skew: 0, dj: {}, camAt: 0,
      cam: 'follow', pin: null, ctl: null, ctlHidden: true, ctlT: 0, ctlDirty: false, zoomTo: null, listDownAt: 0,
      onReady: typeof opts.onReady === 'function' ? opts.onReady : null, readyDone: false, readyT: 0 };
    if (!build(code)) { S = null; return null; }
    // the taxi model and the stands of the gate maps (two static files,
    // fetched once by fids-core.js and kept there)
    if (!S.demo) {
      try { if (typeof _apTaxiFor === 'function') _apTaxiFor(code); } catch (e) {}
      try { if (typeof _apGatesFor === 'function') _apGatesFor(code); } catch (e) {}
    }
    // the loader never stays more than a few seconds for the tiles
    S.readyT = setTimeout(ready, 3000);
    S.map = makeMap(code);
    if (!S.map) ready();
    S.cam = camModeFrom(root.location ? root.location.search : '', camKept());
    // Wide view starts on the airport at 12, not on the photo
    if (S.map && S.cam === 'wide') { try { S.map.setView(S.ref, WIDE_ZMAX, { animate: false }); } catch (e) {} }
    if (S.map) S.shot = pickShot([], Date.now(), null, { w: 1, h: 1, ref: S.ref, idle: S.idle, mode: S.cam });
    if (S.map) { buildCam(); wireCam(); }
    wireSelector();
    try { BoardStrings.onLangs(function () { if (S) { S.listDirty = true; S.ctlDirty = true; S.titleLangs = ''; } }); } catch (e) {}
    document.addEventListener('visibilitychange', onVisible);
    try { if (typeof root._ocOnShow === 'function') root._ocOnShow(onVisible); } catch (e) {}
    loop();
    poll();
    return S;
  }

  return {
    start: start,
    refreshBanner: refreshBanner,
    // the pure parts, for tests/traffic-screen.test.js
    trafficTypeCode: trafficTypeCode,
    catFallback: catFallback,
    trafficScale: trafficScale,
    turnRate: turnRate,
    drPos: drPos,
    runwayEnds: runwayEnds,
    isLanding: isLanding,
    landingPath: landingPath,
    stateWord: stateWord,
    histMemo: histMemo,
    histFromMemo: histFromMemo,
    lowCarryS: lowCarryS,
    pickShot: pickShot,
    camModeFrom: camModeFrom,
    WIDE_ZMAX: WIDE_ZMAX,
    PIN_Z: PIN_Z,
    pollDelay: pollDelay,
    movementDue: movementDue,
    rowCallsigns: rowCallsigns,
    matchRow: matchRow,
    airlineOf: airlineOf,
    labelFor: labelFor,
    artRows: artRows,
    planeSpec: planeSpec,
    listOrder: listOrder,
    worldPx: worldPx,
    MPP_T: MPP_T,
    PLANE_BOX: PLANE_BOX,
    PLANE_BOX_FINAL: PLANE_BOX_FINAL,
    planeBoxFor: planeBoxFor,
    SLEW_DPS: SLEW_DPS,
    // the full landing
    alongSide: alongSide,
    landWatch: landWatch,
    groundReady: groundReady,
    startGround: startGround,
    groundStep: groundStep,
    groundState: groundState,
    groundFix: groundFix,
    groundRefix: groundRefix,
    endGround: endGround,
    groundEvidence: groundEvidence,
    landFlights: landFlights,
    sameShot: sameShot,
    STAND_HOLD_S: STAND_HOLD_S,
    STAND_DONE_S: STAND_DONE_S,
    GROUND_Z16_M: GROUND_Z16_M,
    GROUND_Z17_M: GROUND_Z17_M
  };
});
