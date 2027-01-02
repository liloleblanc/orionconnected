// workers/airport-brain.js
//
// ONE BRAIN PER AIRPORT (v24290, step 3a of the screens plan)
//
// A Durable Object for each airport the boards serve. AirportBrain in
// fids-proxy.js is this core with the readers of that worker, and the route
// GET /brain/<IATA> reaches it by idFromName(<IATA>). It keeps a version for
// four parts of what a screen shows:
//
//   config   the airport settings (airport:<IATA>, gate corrections included)
//   dock     the dry dock (dry-dock, and the airports docked by feed health)
//   screens  the lines of the screen registry that name this airport
//   flights  the shared copies its departures and arrivals are served from
//            (fg:v1, written by feedGuard)
//
// A screen asks every 15 seconds and fetches a part with its existing code
// only when the version of that part moved. A version moves when what the
// brain reads changed (a fingerprint of it, never the whole thing) or when a
// write handler of the worker pokes it.
//
// WHAT IT NEVER DOES. It reads only the stores the screens are served from.
// It never asks an airport, a provider or a paid lookup for anything, and it
// never runs feedGuard: a flight list it sees is one a screen already caused
// to be fetched. So it adds no upstream load and spends no credits. The
// loads it starts at the screens are served from the same shared copy; an
// airport whose lists are asked on every request (FEED_FAST) is not watched
// (brainFlightKeys in fids-proxy.js).
//
// IT IS AWAKE ONLY WHILE IT IS ASKED. Every ask notes the time. An alarm
// reads the stores again every 30 seconds, and stops setting itself once
// nothing has asked for three minutes (a screen asks every 15 seconds; one
// that comes back finds the reads old and has them done again at once). A
// poke to a brain nobody asks is dropped without a write. The cron
// (scheduled) has no part in any of it.
//
// A plain class, not one extending DurableObject from "cloudflare:workers":
// the worker module is also loaded by node for the tests and by the board
// Worker (worker-entry.js), neither of which has that module. It answers
// through fetch() only (no RPC), which a plain class supports.

export const BRAIN_PARTS = Object.freeze(["config", "dock", "screens", "flights"]);
export const BRAIN_TICK_MS = 30000;          // the alarm, while asked
export const BRAIN_IDLE_MS = 3 * 60000;      // no ask for this long: the alarm stops
export const BRAIN_ASK_NOTE_MS = 60000;      // the time of the last ask is written at most this often
export const BRAIN_STALE_MS = 2 * BRAIN_TICK_MS;  // an ask finds older reads: read again first
// The fingerprint of a part the brain does not watch at this airport (the
// flights of an airport whose lists never pass a shared copy). Its version
// is answered as null.
export const BRAIN_UNWATCHED = "-";
const STATE_KEY = "brain";
const IATA_RE = /^[A-Z]{3}$/;

/** A short fingerprint of a string (FNV-1a and the length). */
export function brainHash(s) {
  let h = 0x811c9dc5;
  const t = String(s);
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ":" + t.length;
}

export function brainFreshState(ap) {
  const parts = {};
  for (const p of BRAIN_PARTS) parts[p] = { v: 0, fp: null };
  return { ap: typeof ap === "string" && IATA_RE.test(ap) ? ap : "", askAt: 0, parts };
}

// THE EMERGENCY SCREEN OF THE AIRPORT (v24318), on or off, since when, which
// design (none: the ready red one) and the TVs left out. Here because a brain
// is one place that every location asks: the other stores can take a minute
// to show a write everywhere. The worker checks it before it comes here
// (fids-proxy.js emergencyClean).
function emergencySafe(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.on !== "boolean" || !Number.isFinite(raw.at)) return null;
  return {
    on: raw.on, at: raw.at, by: typeof raw.by === "string" ? raw.by : "",
    design: typeof raw.design === "string" ? raw.design : "",
    skip: Array.isArray(raw.skip) ? raw.skip.filter((id) => typeof id === "string") : []
  };
}

/** What storage held, made safe: anything unreadable starts again. */
export function brainStateOf(raw) {
  const st = brainFreshState(raw && raw.ap);
  if (!raw || typeof raw !== "object") return st;
  const em = emergencySafe(raw.em);
  if (em) st.em = em;
  if (Array.isArray(raw.off)) st.off = raw.off.filter((id) => typeof id === "string").slice(-200);
  if (Number.isFinite(raw.askAt)) st.askAt = raw.askAt;
  for (const p of BRAIN_PARTS) {
    const q = raw.parts && raw.parts[p];
    if (!q || typeof q !== "object") continue;
    st.parts[p] = { v: Number.isFinite(q.v) ? q.v : 0, fp: typeof q.fp === "string" ? q.fp : null };
  }
  return st;
}

// The next version of a part: above the last one, and a time, so a brain
// that ever started again from nothing never hands out a number a screen
// may still hold from before.
export function brainNextVersion(v, now) {
  return Math.max((Number(v) || 0) + 1, Math.floor(Number(now) || 0));
}

/**
 * Fold fresh fingerprints into the state. `fps` maps a part to its
 * fingerprint; a part left out, or undefined (it could not be read), keeps
 * what is known. Returns the parts whose version moved.
 */
export function brainFold(st, fps, now) {
  const moved = [];
  for (const p of BRAIN_PARTS) {
    const fp = fps ? fps[p] : undefined;
    if (typeof fp !== "string") continue;
    const cur = st.parts[p];
    if (cur.fp === fp) continue;
    cur.fp = fp;
    cur.v = brainNextVersion(cur.v, now);
    moved.push(p);
  }
  return moved;
}

/** The answer of an ask: the versions, null for a part not watched here. */
export function brainAnswerOf(st, now) {
  const v = {};
  for (const p of BRAIN_PARTS) {
    const cur = st.parts[p];
    v[p] = cur.fp === BRAIN_UNWATCHED ? null : cur.v;
  }
  return st.em ? { ap: st.ap, v, t: now, em: st.em } : { ap: st.ap, v, t: now };
}

function brainJson(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

/**
 * The brain. `read(env, ap, now)` returns { part: fingerprint } for the
 * parts it could read (fids-proxy.js brainRead); it must never throw, and
 * a throw is taken as nothing read.
 */
// v24321 — which TVs of a row (fids-proxy.js screenMates) are on: each asks for
// its line every half minute. One that has not for this long is switched off,
// taken down or broken, and the others show its flights.
export const BRAIN_TV_GONE_MS = 120000;

export class AirportBrainCore {
  constructor(ctx, env, read) {
    this.ctx = ctx;
    this.env = env;
    this.read = typeof read === "function" ? read : async () => ({});
    this.st = null;          // the state, once loaded
    this.askedAt = 0;        // the last ask, exactly (st.askAt is written less often)
    this.readAt = 0;         // the last read of the stores (memory only)
    this.alarmOn = false;    // an alarm is known to be set
    this.tvs = new Map();    // when each TV of a row asked last (memory only)
    this.tvsAt = 0;          // and when any of them did
    this.clock = () => Date.now();
  }

  async state() {
    if (this.st) return this.st;
    // (v24318: a state that cannot be read is an error and not an empty one,
    // which would be written over the good one, emergency screen and all)
    this.st = brainStateOf(await this.ctx.storage.get(STATE_KEY));
    return this.st;
  }

  async save() {
    try { await this.ctx.storage.put(STATE_KEY, this.st); } catch (e) {}
  }

  lastAsk() {
    return Math.max(this.askedAt || 0, (this.st && this.st.askAt) || 0);
  }

  /** Read the stores once and fold what changed in. Never throws. */
  async refresh(now) {
    const st = await this.state();
    let fps = null;
    try { fps = st.ap ? await this.read(this.env, st.ap, now) : null; } catch (e) { fps = null; }
    this.readAt = now;
    return brainFold(st, fps || {}, now);
  }

  async ensureAlarm(now) {
    if (this.alarmOn) return;
    let at = null;
    try { at = await this.ctx.storage.getAlarm(); } catch (e) { at = null; }
    if (at == null) {
      try { await this.ctx.storage.setAlarm(now + BRAIN_TICK_MS); } catch (e) { return; }
    }
    this.alarmOn = true;
  }

  /** A screen asks: note the time, keep the alarm going, answer the versions. */
  async ask(ap, now) {
    const st = await this.state();
    let dirty = false;
    if (st.ap !== ap) {
      // a brain is keyed by its airport, so this is its first ask ever
      this.st = brainFreshState(ap);
      this.readAt = 0;
      dirty = true;
    }
    const s = this.st;
    this.askedAt = now;
    if (now - s.askAt >= BRAIN_ASK_NOTE_MS) { s.askAt = now; dirty = true; }
    if (!this.readAt || now - this.readAt > BRAIN_STALE_MS) {
      if ((await this.refresh(now)).length) dirty = true;
    }
    await this.ensureAlarm(now);
    if (dirty) await this.save();
    // (v24318: this.st, as the emergency screen may have come on meanwhile)
    return brainAnswerOf(this.st, now);
  }

  /** A write handler says a part changed: its version moves now, if anyone asks. */
  async poke(ap, part, now) {
    if (BRAIN_PARTS.indexOf(part) === -1) return false;
    const st = await this.state();
    if (!st.ap || st.ap !== ap || now - this.lastAsk() > BRAIN_IDLE_MS) return false;
    const cur = st.parts[part];
    if (cur.fp === BRAIN_UNWATCHED) return false;
    cur.v = brainNextVersion(cur.v, now);
    await this.save();
    return true;
  }

  /**
   * The emergency screen, put on or taken off. Kept before it is answered: a
   * write that fails is an error here, never a silence, and nothing changes.
   * The version of the screens moves with it, so every TV reads its line.
   */
  async emergency(ap, raw, now) {
    const em = emergencySafe(raw);
    if (!em) return null;
    let st = await this.state();
    // a brain that nobody has asked yet learns its airport here
    if (st.ap !== ap) st = brainFreshState(ap);
    const cur = st.parts.screens;
    const next = { ...st, em, parts: { ...st.parts, screens: { ...cur, v: brainNextVersion(cur.v, now) } } };
    await this.ctx.storage.put(STATE_KEY, next);
    this.st = next;
    return em;
  }

  /**
   * The TV `id` asks: which of its row (`of`, itself among them) are on. One
   * that was never heard of counts from now, and so do all of them when nobody
   * asked for a while: the brain has just begun, or the airport was offline.
   * Those found to be off are kept (st.off, written only when that changes), so
   * a brain that starts again does not wait for them once more.
   */
  async awake(id, of, now) {
    const st = await this.state(), was = st.off || [];
    if (now - this.tvsAt > BRAIN_TV_GONE_MS || this.tvs.size > 500) this.tvs.clear();
    this.tvsAt = now;
    this.tvs.set(id, now);
    for (const k of of) if (!this.tvs.has(k) && was.indexOf(k) === -1) this.tvs.set(k, now);
    const on = of.filter((k) => this.tvs.has(k) && now - this.tvs.get(k) <= BRAIN_TV_GONE_MS);
    const off = was.filter((k) => of.indexOf(k) === -1).concat(of.filter((k) => on.indexOf(k) === -1)).sort();
    if (off.join() !== was.join()) { st.off = off; await this.save(); }
    return on;
  }

  async alarm() {
    const now = this.clock();
    const st = await this.state();
    if (!st.ap || now - this.lastAsk() > BRAIN_IDLE_MS) {
      // nobody asks: the alarm is not set again, and the brain sleeps
      this.alarmOn = false;
      return;
    }
    try { await this.ctx.storage.setAlarm(now + BRAIN_TICK_MS); this.alarmOn = true; }
    catch (e) { this.alarmOn = false; }
    const moved = await this.refresh(now);
    if (moved.length) await this.save();
  }

  async fetch(request) {
    try {
      const url = new URL(request.url);
      const ap = String(url.searchParams.get("ap") || "").toUpperCase();
      if (!IATA_RE.test(ap)) return brainJson({ error: "Bad airport" }, 400);
      const now = this.clock();
      if (url.pathname === "/ask") return brainJson(await this.ask(ap, now), 200);
      if (url.pathname === "/poke") {
        const poked = await this.poke(ap, String(url.searchParams.get("part") || ""), now);
        return brainJson({ poked }, 200);
      }
      if (url.pathname === "/awake") {
        return brainJson({ awake: await this.awake(String(url.searchParams.get("id") || ""), String(url.searchParams.get("of") || "").split(",").filter(Boolean).slice(0, 8), now) }, 200);
      }
      if (url.pathname === "/emergency" && request.method === "POST") {
        const em = await this.emergency(ap, await request.json().catch(() => null), now);
        return em ? brainJson({ em }, 200) : brainJson({ error: "Not an emergency screen" }, 400);
      }
      return brainJson({ error: "Not found" }, 404);
    } catch (e) {
      return brainJson({ error: "Brain error" }, 500);
    }
  }
}
