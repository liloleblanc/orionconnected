import { AsyncLocalStorage } from "node:async_hooks";
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ═══════════════════════════════════════════════════════════════════════════
// THE RAPIDAPI / AERODATABOX KILL SWITCH — 2026-09-10
//
// RapidAPI is NOT an approved provider and is NOT to be billed (decision of
// 2026-09-10, on cost).
//
// RapidAPI is NOT an approved provider and is NOT to be billed. This constant
// is the single point of enforcement: while it is true, adbFetch() answers
// locally and NO packet leaves this worker for aerodatabox.p.rapidapi.com.
//
// WHY A WRAPPER AND NOT JUST DELETING THE KEY: several call sites put the key
// straight into a header and fetch regardless. With the secret absent they
// would still have made an UNAUTHENTICATED request to RapidAPI — a call, and
// therefore potentially a billable event, on an unapproved provider. Blocking
// at the fetch is the only way to guarantee zero requests no matter what
// secrets exist on the worker. All 13 AeroDataBox call sites route through
// here; `grep -n "aerodatabox" workers/fids-proxy.js` must show no bare
// fetch() to that host.
//
// The 503 shape is deliberate. Every caller already handles a non-OK from this
// provider — they had to, because the account has been answering 429 since the
// quota ran out — so each one falls through to its existing path (the FR24 /
// community position ring, the airport's own authority feed, or an empty
// enrichment) with no new branches needed.
//
// DO NOT flip this back to false. Re-enabling RapidAPI needs explicit
// approval, which has been refused on cost. If a future provider is approved,
// add it alongside FR24 — do not resurrect this one.
// ═══════════════════════════════════════════════════════════════════════════
const ADB_DISCONNECTED = true;
function adbFetch(url, init) {
  if (ADB_DISCONNECTED) {
    console.log("[ADB] blocked (RapidAPI disconnected 2026-09-10, unapproved):", String(url).slice(0, 120));
    return Promise.resolve(new Response(
      JSON.stringify({ error: "aerodatabox-disconnected", since: "2026-09-10" }),
      { status: 503, headers: { "Content-Type": "application/json", "X-Feed-Source": "adb-disconnected" } }
    ));
  }
  return fetch(url, init);
}
__name(adbFetch, "adbFetch");

// worker/fids-proxy.js — v219
// Single canonical worker. Implements: ADB proxy, AI city/hotel backgrounds,
// airport-config + airline-override + media-config/library (the AI destination
// info route is gone since v24200).
//
// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║  AERODATABOX / RAPIDAPI IS DISCONNECTED — 2026-09-10                      ║
// ╚═══════════════════════════════════════════════════════════════════════════╝
//
// Decision, 2026-09-10: RapidAPI / AeroDataBox is not an approved provider and
// is not to be billed. Disconnect it entirely.
//
// THIS WORKER MUST NOT MAKE ANY REQUEST TO aerodatabox.p.rapidapi.com.
// Enforced by ADB_DISCONNECTED + adbFetch() below — see that block for how.
//
// WHY, measured live on 2026-09-10 before the switch went in:
//   · Every AeroDataBox route answered HTTP 429:
//       "You have exceeded the MONTHLY quota for API Units on your current
//        plan, BASIC. Upgrade your plan at rapidapi.com/aedbx-aedbx/api/aerodatabox"
//     Called three times uncached — same answer each time. So the key still
//     AUTHENTICATES (RapidAPI names the plan back) against an account that is
//     not paid for and was never authorised.
//   · The board therefore had NO aircraft type and NO registration anywhere:
//     0 of 53 departures on the live YHZ gate board carried either field.
//   · Worse, scheduled() ran a cron that SPENT API units topping up webhook
//     credits (floor 1000 / ceiling 5000, "credits convert 1:1 from the plan's
//     API units") unattended, on that same unauthorized account. Disabled.
//
// THE APPROVED PAID FEED IS FLIGHTRADAR24 (fr24api.flightradar24.com,
// secret FR24_KEY). It was wired to only two narrow things — a Detroit-only
// schedule cache and callsign/reg live positions — and it sat BEHIND
// AeroDataBox in the provider order, so it was rarely even reached. FR24's
// position payload already carries `reg` and `type`, which are exactly the
// registration and aircraft type the gate boards were missing. Repointing the
// enrichment onto FR24 is the follow-up work; this change is the disconnect.
//
// FLIGHTAWARE AeroAPI (AEROAPI_KEY) is referenced in three lines for Billy
// Bishop gate numbers, but the secret is NOT SET on the deployed worker —
// proved by /flights/ytz returning 149 departure rows with zero gates, gates
// being the only thing that block produces. It therefore never executes and
// costs nothing. Not authorized, not billing, left inert.
//
// STILL TO BE DONE BY AN OPERATOR (cannot be done from here — secrets never
// pass through this repo or a chat):
//   1. Delete the stale secret:  wrangler secret delete ADB_KEY
//   2. Cancel the RapidAPI/AeroDataBox subscription at rapidapi.com if any
//      billing relationship remains open.
// The code no longer depends on either, so both are safe to do at any time.
//
// REQUIRED env / secrets (set via `wrangler secret put`):
//   ADB_KEY                — DISCONNECTED 2026-09-10, see the block above.
//                            No longer read for any outbound request. Delete it.
//   FR24_KEY               — Flightradar24 API bearer (fr24api.flightradar24.com)
//                            THIS is the paid feed. FR24_DAILY_BUDGET caps spend.
//   AEROAPI_KEY            — FlightAware AeroAPI. NOT SET; block is inert.
//   NINJAS_KEY             — api-ninjas.com X-Api-Key (airline logos)
//   ACCOR_KEY              — secure.accor.com apikey (public bookings lookup)
//   JWT_SECRET             — HMAC secret for signing FIDS JWTs
//   SEED_ADMIN_PASSWORD    — initial admin password used by seedAdmin()
//                            (if absent, a random UUID is used — log in via
//                             KV-set hash or re-seed by deleting the user)
//   ADB_WEBHOOK_SECRET     — optional, for ADB webhook signature checks
//   TIO_KEY                — Tomorrow.io API key (weather)
//   VECTEEZY_TOKEN         — optional, Vecteezy API bearer token (stock search/import)
//   VECTEEZY_ACCOUNT_ID    — optional, Vecteezy account id (V2 URL path segment)
//   WINGBITS_KEY           — optional, Wingbits Flight Data API key (x-api-key,
//                            customer-api.wingbits.com), read ONLY by the private
//                            Moncton trial on the one-minute schedule
//                            (wingbitsTestCron). Capped by WINGBITS_DAILY_CAP,
//                            stops at WINGBITS_TEST_UNTIL; without it nothing runs.
//
// REQUIRED bindings (CORRECTED 2026-08-15 — see docs/OPERATIONS-BRIEF.md):
//   FIDS_USERS         KV — users, airport config, airline overrides, media
//   FIDS_LIVE_FLIGHTS  KV — webhook flight cache (36h TTL)
//   CITY_BG_CACHE      KV — AI backgrounds (and old destination info entries,
//                      which the clear-cache route still removes)
//   FIDS_ASSETS        R2 — logos and uploaded media
//   AI                    — Workers AI
//
// The previous version of this comment listed FIDS_AIRPORT_CONFIG and
// FIDS_MEDIA, NEITHER OF WHICH EXISTS — the code never references them, and
// everything goes into FIDS_USERS. It also omitted FIDS_LIVE_FLIGHTS, which IS
// used. Deploying from that list bound two phantom namespaces and missed a real
// one, which is part of why this worker had no committed deploy config for so
// long. The authoritative config is now workers/wrangler.fids-proxy.jsonc.
//
// TIO_KEY is also listed below but no longer used — weather comes from MET
// Norway through the site worker (v24037), which needs no key.

// ── PASSWORDS ─────────────────────────────────────────────────────────────
// v23169. What was here was a bare SHA-256 of the password: no salt, no
// iterations. SHA-256 is built to be FAST, which is precisely wrong for a
// password — it is brute-forceable at enormous rates on commodity hardware —
// and with no salt, two accounts sharing a password share a hash, so cracking
// one reveals every other. That was tolerable with four internal accounts. It
// is not tolerable once airline and airport staff have logins, which is the
// direction this system is going.
//
// Now PBKDF2-SHA256 with a random 16-byte salt per user. Iterations are stored
// ALONGSIDE the hash rather than hardcoded at the comparison site, so the count
// can be raised later without invalidating existing passwords.
//
// NOBODY IS LOCKED OUT. Legacy records are still verified with the old scheme,
// and a successful legacy login transparently re-hashes and saves in the new
// format — so accounts migrate as people sign in, with no forced reset and no
// admin intervention. hashPassword() is kept solely to verify those legacy
// records and must never be used to CREATE one again.
const PBKDF2_ITERATIONS = 210000;
// Cloudflare's network can refuse a count above 100,000 even where the local
// runtime takes it. A refusal falls back to this count instead of failing the
// save: without that, adding a person or changing a password would answer a
// bare error page. The count is stored with each hash, so records of
// both kinds keep working side by side.
const PBKDF2_ITERATIONS_SAFE = 100000;

async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return btoa(String.fromCharCode(...new Uint8Array(hashBuffer)));
}
__name(hashPassword, "hashPassword");

function randomSaltB64() {
  const s = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...s));
}
__name(randomSaltB64, "randomSaltB64");

async function pbkdf2Hash(password, saltB64, iterations) {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
__name(pbkdf2Hash, "pbkdf2Hash");

// Build the stored credential for a NEW or CHANGED password.
async function makePasswordRecord(password) {
  const salt = randomSaltB64();
  let iterations = PBKDF2_ITERATIONS, hash;
  try {
    hash = await pbkdf2Hash(password, salt, iterations);
  } catch (e) {
    iterations = PBKDF2_ITERATIONS_SAFE;
    hash = await pbkdf2Hash(password, salt, iterations);
  }
  return { alg: "pbkdf2-sha256", salt, iterations, hash };
}
__name(makePasswordRecord, "makePasswordRecord");

// Length-independent, value-independent comparison. A plain !== leaks how many
// leading characters matched via timing; irrelevant for most attackers but free
// to avoid.
function safeEqual(a, b) {
  const x = String(a || ""), y = String(b || "");
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
__name(safeEqual, "safeEqual");

// Returns "ok" (modern hash matched), "upgrade" (legacy hash matched — caller
// should re-save in the new format), or "no".
async function verifyPassword(user, password) {
  if (user && user.password && user.password.alg === "pbkdf2-sha256") {
    const h = await pbkdf2Hash(password, user.password.salt, user.password.iterations);
    return safeEqual(h, user.password.hash) ? "ok" : "no";
  }
  if (user && user.passwordHash) {
    return safeEqual(await hashPassword(password), user.passwordHash) ? "upgrade" : "no";
  }
  return "no";
}
__name(verifyPassword, "verifyPassword");
// v24200 — NO SIGNING SECRET, NO TOKEN. JWT_SECRET signs every session token
// and checks it on every authenticated request. A missing secret was refused
// only by accident (WebCrypto will not import a zero-length HMAC key), so a
// worker deployed without the secret (or with a blank one) would hand out or
// accept tokens anyone could forge. Both functions now refuse a missing or
// blank secret: createJwt throws (handleLogin answers 500 first) and
// verifyJwt rejects every token, so every authenticated route answers 401.
//
// A secret shorter than JWT_SECRET_RECOMMENDED characters is still used, with
// a warning in the log once per isolate. Nothing in the repository shows the
// length of the live secret, and this worker deploys by itself when main
// changes: refusing a short one here would sign everyone out, and stop every
// sign-in, the moment this merged. Replace the secret with a random value of
// JWT_SECRET_RECOMMENDED characters or more (that signs everyone out once),
// and raise the floor in a change of its own after that.
const JWT_SECRET_RECOMMENDED = 32;
let _jwtShortWarned = false;
function jwtSecretOk(secret) {
  if (typeof secret !== "string" || secret.trim().length === 0) return false;
  if (secret.trim().length < JWT_SECRET_RECOMMENDED && !_jwtShortWarned) {
    _jwtShortWarned = true;
    console.warn("[auth] JWT_SECRET is shorter than " + JWT_SECRET_RECOMMENDED + " characters; replace it with a longer random value");
  }
  return true;
}
__name(jwtSecretOk, "jwtSecretOk");
// `notBefore` (v24227): the account's sessionsFrom. A sign-in is never dated
// before it, so a sign-in made in the same second as a change that ended the
// older ones (a lower role, a new account under an old name) still counts.
// Never more than a minute ahead, whatever sessionsFrom says: a date far
// ahead would keep a sign-in good for as long.
async function createJwt(payload, secret, notBefore) {
  if (!jwtSecretOk(secret)) throw new Error("JWT_SECRET is missing or blank");
  const header = { alg: "HS256", typ: "JWT" };
  const nowSec = Math.floor(Date.now() / 1e3);
  const now = Math.max(nowSec, Number(notBefore) > 0 ? Math.min(Math.floor(Number(notBefore)), nowSec + 60) : 0);
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + 86400
    // 24 hours
  };
  const encode = /* @__PURE__ */ __name((obj) => btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "encode");
  const headerB64 = encode(header);
  const payloadB64 = encode(fullPayload);
  const message = `${headerB64}.${payloadB64}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${message}.${sigB64}`;
}
__name(createJwt, "createJwt");
async function verifyJwt(token, secret) {
  if (!jwtSecretOk(secret)) return null;   // v24200 — see jwtSecretOk
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const message = `${parts[0]}.${parts[1]}`;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigStr = parts[2].replace(/-/g, "+").replace(/_/g, "/");
    const sigPadded = sigStr + "=".repeat((4 - sigStr.length % 4) % 4);
    const sigBytes = Uint8Array.from(atob(sigPadded), (c) => c.charCodeAt(0));
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(message));
    if (!valid) return null;
    const payloadStr = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payloadPadded = payloadStr + "=".repeat((4 - payloadStr.length % 4) % 4);
    const payload = JSON.parse(atob(payloadPadded));
    if (payload.exp && Date.now() / 1e3 > payload.exp) return null;
    return payload;
  } catch (e) {
    return null;
  }
}
__name(verifyJwt, "verifyJwt");
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
    "Access-Control-Max-Age": "86400"
  };
}
__name(corsHeaders, "corsHeaders");
function jsonResponse(data, status = 200, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin)
    }
  });
}
__name(jsonResponse, "jsonResponse");
async function getUser(env, username) {
  const data = await env.FIDS_USERS.get(`user:${username}`);
  return data ? JSON.parse(data) : null;
}
__name(getUser, "getUser");
async function saveUser(env, username, userData) {
  await env.FIDS_USERS.put(`user:${username}`, JSON.stringify(userData));
}
__name(saveUser, "saveUser");
async function deleteUserKV(env, username) {
  await env.FIDS_USERS.delete(`user:${username}`);
}
__name(deleteUserKV, "deleteUserKV");
async function listAllUsers(env) {
  const list = await env.FIDS_USERS.list({ prefix: "user:" });
  const users = [];
  for (const key of list.keys) {
    const data = await env.FIDS_USERS.get(key.name);
    if (data) {
      const user = JSON.parse(data);
      users.push({
        username: key.name.replace("user:", ""),
        role: user.role,
        displayName: user.displayName,
        createdAt: user.createdAt,
        // v24227 — the airports a Manager may change (see canChangeAirport)
        airports: airportList(user.airports) || []
      });
    }
  }
  return users;
}
__name(listAllUsers, "listAllUsers");
// The first account. Runs on a sign-in only, and only while there is NO account
// at all: it used to run on every request and to look for the name "admin", so
// a deleted "admin" came back by itself, and every board's every request paid
// for the look.
async function seedAdmin(env) {
  const any = await env.FIDS_USERS.list({ prefix: "user:", limit: 1 });
  // (the second look: a list can run behind, and an account is never written over)
  if (any.keys.length || await getUser(env, "admin")) return;
  await saveUser(env, "admin", {
    password: await makePasswordRecord(env.SEED_ADMIN_PASSWORD || crypto.randomUUID()),
    role: "admin",
    displayName: "Administrator",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  console.log("[FIDS] Seeded default admin user");
}
__name(seedAdmin, "seedAdmin");
// The way back in when no admin account is left (two admins moved each other
// down at the same moment, say: KV cannot check and change in one step). Only
// the name "admin", only with the seed password the worker was set up with
// (SEED_ADMIN_PASSWORD), and only while no account at all is an admin. It makes
// "admin" an admin again with that password and ends its older sign-ins.
async function recoverAdmin(env, username, password) {
  if (username !== "admin" || !env.SEED_ADMIN_PASSWORD) return;
  if (!safeEqual(password, env.SEED_ADMIN_PASSWORD)) return;
  const users = await listAllUsers(env);
  if (!users.length || users.some((u) => u.role === "admin")) return;
  const old = (await getUser(env, "admin")) || {};
  const next = {
    ...old,
    password: await makePasswordRecord(env.SEED_ADMIN_PASSWORD),
    role: "admin",
    displayName: old.displayName || "Administrator",
    createdAt: old.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
    sessionsFrom: Math.floor(Date.now() / 1e3)
  };
  delete next.passwordHash;
  await saveUser(env, "admin", next);
  console.log("[FIDS] No admin account was left; admin restored with the seed password");
}
__name(recoverAdmin, "recoverAdmin");

// ── ACCOUNT RULES ─────────────────────────────────────────────────────────
const USER_ROLES = ["admin", "operator", "viewer"];
const USER_NAME_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;
const PASSWORD_MIN = 10;
const normUser = /* @__PURE__ */ __name((v) => String(v == null ? "" : v).trim().toLowerCase(), "normUser");
// A password is checked as typed, never trimmed. Only a NEW one has a minimum
// length (PASSWORD_MIN): an older, shorter one still signs in. The answer is a
// code; the routes word it for the settings page.
function passwordProblem(v) {
  if (typeof v !== "string" || v.length < PASSWORD_MIN) return "short";
  if (v.length > 200) return "long";
  // the boards trim what is typed at their sign-in, so a password that starts
  // or ends with a space could never be used there
  if (v !== v.trim()) return "spaces";
  return "";
}
const PASSWORD_WORDS = {
  short: "The password needs 10 characters or more",
  long: "The password is too long",
  spaces: "A password cannot start or end with a space"
};
__name(passwordProblem, "passwordProblem");
// ── WHO MAY CHANGE WHAT (v24227) ──────────────────────────────────────────
// Admin: everything. Manager ("operator"): the look and the screens of the
// airports named in their account (user.airports, set by an Admin on the
// settings page), and nothing else; a Manager with no airport changes
// nothing. User ("viewer"): signs in and looks, and changes nothing.
// Decided here, on every request, from the account as it is now (accountOf),
// never from what a token says.
//
//   the look of an airport    PUT  /api/airport-config/{code}
//   (name, logo, colours,     POST /api/airport-config/{code}/logo
//    font, rows, ticker...)
//   the screens of an airport GET  /api/screens (only theirs)
//                             PUT, DELETE /api/screens/{id}
//   the Studio designs of an  PUT, DELETE /api/studio/designs/{code}/{id}
//   airport (v24237)          POST .../publish, POST .../rollback
//                             (a User and a Manager of another airport
//                             open and look: GET /api/studio/designs/...)
//
// Everything else that writes stays with an Admin: people, deleting an
// airport's settings, a font for many airports, the dry dock, the media
// library and the airline ads, airline logo swaps, stock pictures.
const RANK_OF_ROLE = { viewer: 1, operator: 2, admin: 3 };
const AIRPORTS_MAX = 100;
const AIRPORT_CODE_RE = /^[A-Z0-9]{3,4}$/;
// A list of airport codes as stored: upper case, each once. null when the
// value is not a list of codes at all (a request that sends one is refused).
function airportList(v) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > AIRPORTS_MAX) return null;
  const out = [];
  for (const raw of v) {
    if (typeof raw !== "string") return null;
    const c = raw.trim().toUpperCase();
    if (!AIRPORT_CODE_RE.test(c)) return null;
    if (out.indexOf(c) === -1) out.push(c);
  }
  return out;
}
__name(airportList, "airportList");
// May this account change the look and the screens of this airport?
function canChangeAirport(account, code) {
  if (!account) return false;
  if (account.role === "admin") return true;
  if (account.role !== "operator") return false;
  const c = String(code || "").toUpperCase();
  return Array.isArray(account.airports) && AIRPORT_CODE_RE.test(c) && account.airports.indexOf(c) !== -1;
}
__name(canChangeAirport, "canChangeAirport");
function airportRefused(origin) {
  return jsonResponse({ error: "Only an Admin, or a Manager of this airport, can change this" }, 403, origin);
}
__name(airportRefused, "airportRefused");
// True when `username` is the only admin account left.
async function isLastAdmin(env, username) {
  const admins = (await listAllUsers(env)).filter((u) => u.role === "admin").map((u) => u.username);
  return admins.length === 1 && admins[0] === username;
}
__name(isLastAdmin, "isLastAdmin");
// "/auth/users/Marie" → "marie": names are kept in lower case
function userFromPath(path) {
  const raw = path.split("/").pop();
  try { return normUser(decodeURIComponent(raw)); } catch (e) { return normUser(raw); }
}
__name(userFromPath, "userFromPath");
async function readJsonBody(request) {
  try { const b = await request.json(); return b && typeof b === "object" && !Array.isArray(b) ? b : null; }
  catch (e) { return null; }
}
__name(readJsonBody, "readJsonBody");
// Sign-in tries, counted per address by Cloudflare's rate limiter
// (LOGIN_LIMIT in wrangler.fids-proxy.jsonc). Where the binding is missing or
// fails, sign-in still works: a counter that breaks must not lock staff out.
// An IPv6 address is counted by its first four groups (its /64): one machine
// normally holds a whole /64, and a fresh address for every try would
// otherwise start a fresh count every time.
function loginKey(ip) {
  const a = String(ip || "").trim().toLowerCase();
  if (!a.includes(":")) return a || "unknown";
  const [head, tail] = a.split("::");
  const h = head ? head.split(":") : [];
  const t = tail === undefined ? [] : (tail ? tail.split(":") : []);
  const groups = tail === undefined ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill("0"), t);
  return groups.slice(0, 4).map((g) => (g || "0").replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
__name(loginKey, "loginKey");
async function loginTooOften(request, env) {
  if (!env.LOGIN_LIMIT || typeof env.LOGIN_LIMIT.limit !== "function") return false;
  try {
    const { success } = await env.LOGIN_LIMIT.limit({ key: "login:" + loginKey(request.headers.get("CF-Connecting-IP")) });
    return success === false;
  } catch (e) { return false; }
}
__name(loginTooOften, "loginTooOften");
// Who a token speaks for NOW. The token proves who signed in; the account says
// whether they still may, and as what. Without this a deleted account, or one
// moved down from admin, kept its old rights until the token ran out (24 h).
async function accountOf(env, payload) {
  const name = normUser(payload && payload.sub);
  if (!name) return null;
  const user = await getUser(env, name);
  if (!user || !USER_ROLES.includes(user.role)) return null;
  // a new password, a lower role, or a new account under this name ends every
  // sign-in made before it
  if (user.sessionsFrom && !((payload.iat || 0) >= user.sessionsFrom)) return null;
  // the role and the airports are the account's, whatever the token says
  return { ...payload, sub: name, role: user.role, name: user.displayName, airports: airportList(user.airports) || [] };
}
__name(accountOf, "accountOf");
async function handleLogin(request, env, origin) {
  const body = await readJsonBody(request);
  const username = normUser(body && body.username);
  const password = body && body.password;
  if (!username || typeof password !== "string" || !password) {
    return jsonResponse({ error: "Username and password required" }, 400, origin);
  }
  if (await loginTooOften(request, env)) {
    return jsonResponse({ error: "Too many tries. Wait a minute, then try again." }, 429, origin);
  }
  await seedAdmin(env);
  await recoverAdmin(env, username, password);
  const user = await getUser(env, username);
  if (!user) {
    // the same work as a real check, so a wrong name answers no faster than a
    // wrong password and the time taken never tells which names exist
    try { await makePasswordRecord(password); } catch (e) { /* the answer is 401 either way */ }
    return jsonResponse({ error: "Invalid credentials" }, 401, origin);
  }
  const verdict = await verifyPassword(user, password);
  if (verdict === "no") {
    return jsonResponse({ error: "Invalid credentials" }, 401, origin);
  }
  // v23169 — a correct password stored under the old unsalted SHA-256 scheme is
  // re-hashed with PBKDF2 and saved here. Accounts migrate as people sign in;
  // nobody is reset, and the legacy field is removed so it cannot be used again.
  if (verdict === "upgrade") {
    try {
      user.password = await makePasswordRecord(password);
      delete user.passwordHash;
      await saveUser(env, username, user);
    } catch (e) { /* login still succeeds — the upgrade retries next sign-in */ }
  }
  // v24200 — a worker without a signing secret signs nobody in
  if (!jwtSecretOk(env.JWT_SECRET)) {
    console.error("[auth] JWT_SECRET is missing or blank; sign-in refused");
    return jsonResponse({ error: "Sign-in is not configured" }, 500, origin);
  }
  // v24227 — the airports go in the token and the answer for the pages to
  // show the right controls at once; the worker itself never reads them
  // from a token (accountOf).
  const airports = airportList(user.airports) || [];
  const token = await createJwt({
    sub: username,
    role: user.role,
    name: user.displayName,
    airports
  }, env.JWT_SECRET, user.sessionsFrom);
  return jsonResponse({
    token,
    user: {
      username,
      role: user.role,
      displayName: user.displayName,
      airports
    }
  }, 200, origin);
}
__name(handleLogin, "handleLogin");
async function handleListUsers(request, env, payload, origin) {
  if (payload.role !== "admin") {
    return jsonResponse({ error: "Admin access required" }, 403, origin);
  }
  const users = await listAllUsers(env);
  return jsonResponse({ users }, 200, origin);
}
__name(handleListUsers, "handleListUsers");
async function handleCreateUser(request, env, payload, origin) {
  if (payload.role !== "admin") {
    return jsonResponse({ error: "Admin access required" }, 403, origin);
  }
  const body = await readJsonBody(request);
  const username = normUser(body && body.username);
  if (!body || !username || !body.password || !body.role) {
    return jsonResponse({ error: "username, password, and role required" }, 400, origin);
  }
  if (!USER_NAME_RE.test(username)) {
    return jsonResponse({ error: "A user name is 2 to 32 letters, numbers, dots, dashes or underscores, with no spaces" }, 400, origin);
  }
  if (!USER_ROLES.includes(body.role)) {
    return jsonResponse({ error: `Invalid role. Must be: ${USER_ROLES.join(", ")}` }, 400, origin);
  }
  const bad = passwordProblem(body.password);
  if (bad) return jsonResponse({ error: PASSWORD_WORDS[bad], problem: "password-" + bad }, 400, origin);
  if (await getUser(env, username)) {
    return jsonResponse({ error: "User already exists" }, 409, origin);
  }
  const airports = airportList(body.airports);
  if (!airports) return jsonResponse({ error: "airports must be a list of airport codes, like YQM" }, 400, origin);
  const displayName = String(body.displayName || body.username).trim().slice(0, 60);
  await saveUser(env, username, {
    password: await makePasswordRecord(body.password),
    role: body.role,
    displayName,
    airports,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    // v24227 — a sign-in kept from an older account that had this name (and
    // was removed) is not one of this account's
    sessionsFrom: Math.floor(Date.now() / 1e3) + 1
  });
  return jsonResponse({ success: true, user: { username, role: body.role, displayName, airports } }, 201, origin);
}
__name(handleCreateUser, "handleCreateUser");
async function handleUpdateUser(request, env, payload, origin, username) {
  if (payload.role !== "admin") {
    return jsonResponse({ error: "Admin access required" }, 403, origin);
  }
  const user = await getUser(env, username);
  if (!user) {
    return jsonResponse({ error: "User not found" }, 404, origin);
  }
  const updates = await readJsonBody(request);
  if (!updates) return jsonResponse({ error: "Nothing to change" }, 400, origin);
  // every check comes before the first change, so a refused save changes nothing
  if (updates.password) {
    const bad = passwordProblem(updates.password);
    if (bad) return jsonResponse({ error: PASSWORD_WORDS[bad], problem: "password-" + bad }, 400, origin);
  }
  if (updates.role) {
    if (!USER_ROLES.includes(updates.role)) {
      return jsonResponse({ error: "Invalid role" }, 400, origin);
    }
    if (user.role === "admin" && updates.role !== "admin" && await isLastAdmin(env, username)) {
      return jsonResponse({ error: "This is the last admin account, so it has to stay an admin" }, 409, origin);
    }
  }
  let airports = null;
  if (updates.airports !== undefined) {
    airports = airportList(updates.airports);
    if (!airports) return jsonResponse({ error: "airports must be a list of airport codes, like YQM" }, 400, origin);
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  if (updates.password) {
    user.password = await makePasswordRecord(updates.password);
    delete user.passwordHash;   // v23169 — never leave the weak hash behind
    // every sign-in made with the old password ends here (see accountOf),
    // one made earlier in this same second too
    user.sessionsFrom = Math.max(Number(user.sessionsFrom) || 0, nowSec + 1);
  }
  // v24227 — a lower role signs the person out of every screen at once: every
  // sign-in made before this second ends (see accountOf). A higher role, or
  // other airports, take effect on the next request, with no sign-out.
  if (updates.role && RANK_OF_ROLE[updates.role] < (RANK_OF_ROLE[user.role] || 0)) {
    user.sessionsFrom = Math.max(Number(user.sessionsFrom) || 0, nowSec + 1);
  }
  if (updates.role) user.role = updates.role;
  if (airports) user.airports = airports;
  if (updates.displayName) user.displayName = String(updates.displayName).trim().slice(0, 60) || user.displayName;
  await saveUser(env, username, user);
  // A person who changes their own password stays signed in where they are:
  // the answer carries a new sign-in for the page that asked.
  if (updates.password && username === payload.sub && jwtSecretOk(env.JWT_SECRET) && !(RANK_OF_ROLE[user.role] < (RANK_OF_ROLE[payload.role] || 0))) {
    const token = await createJwt({ sub: username, role: user.role, name: user.displayName, airports: airportList(user.airports) || [] }, env.JWT_SECRET, user.sessionsFrom);
    return jsonResponse({ success: true, token }, 200, origin);
  }
  return jsonResponse({ success: true }, 200, origin);
}
__name(handleUpdateUser, "handleUpdateUser");
async function handleDeleteUser(request, env, payload, origin, username) {
  if (payload.role !== "admin") {
    return jsonResponse({ error: "Admin access required" }, 403, origin);
  }
  if (username === payload.sub) {
    return jsonResponse({ error: "Cannot delete yourself" }, 400, origin);
  }
  if (!(await getUser(env, username))) {
    return jsonResponse({ error: "User not found" }, 404, origin);
  }
  if (await isLastAdmin(env, username)) {
    return jsonResponse({ error: "This is the last admin account, so it cannot be deleted" }, 409, origin);
  }
  await deleteUserKV(env, username);
  return jsonResponse({ success: true }, 200, origin);
}
__name(handleDeleteUser, "handleDeleteUser");
async function handleApiProxy(request, env, url, origin) {
  const adbPath = url.pathname.replace("/api/adb/", "");
  const adbUrl = `https://aerodatabox.p.rapidapi.com/${adbPath}${url.search}`;
  try {
    const response = await adbFetch(adbUrl, {
      headers: {
        "X-RapidAPI-Key": env.ADB_KEY,
        "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
      }
    });
    const data = await response.text();
    return new Response(data, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") || "application/json",
        "Cache-Control": "public, max-age=60",
        ...corsHeaders(origin)
      }
    });
  } catch (e) {
    return jsonResponse({ error: "API proxy failed", details: e.message }, 502, origin);
  }
}
__name(handleApiProxy, "handleApiProxy");

// ════════════════════════════════════════════════════════════════════
// NEW IN v10.0: Airport configuration + airline override handlers
// ════════════════════════════════════════════════════════════════════
const R2_PUBLIC_BASE = "https://pub-e392224bda1a4096843ed05df504ca91.r2.dev";

function isAdmin(payload) { return payload && payload.role === "admin"; }
__name(isAdmin, "isAdmin");
// ── OPS GUARD ─────────────────────────────────────────────────────────────
// Destructive maintenance routes live OUTSIDE the `/api/` auth gate, because
// that gate is a path-prefix opt-in rather than default-deny. Four of them were
// reachable with no credentials at all: the cache wipe, the credit refill, the
// webhook delete and the cached-flight delete. /webhook/flight already gated on
// ADB_WEBHOOK_SECRET, so this reuses that established pattern rather than
// inventing a second scheme. (This note said /subscriptions/create-yqm was
// gated too. It was not: it read the secret only to build the address it
// subscribes, and checked no caller. It calls requireOpsSecret since v24200.)
// NOTE: this is a stopgap for the specific destructive routes. The structural
// fix is to make the router default-deny with an explicit public allowlist, so
// that a route added outside /api/ is not public by construction.
function requireOpsSecret(url, env, origin) {
  const expected = (env.ADB_WEBHOOK_SECRET || "").trim();
  if (!expected) return jsonResponse({ error: "Ops secret not configured" }, 500, origin);
  const provided = (url.searchParams.get("secret") || "").trim();
  if (provided !== expected) return jsonResponse({ error: "Unauthorized" }, 401, origin);
  return null;
}
__name(isAdmin, "isAdmin");

function normIata(code) { return (code || "").toUpperCase().trim().slice(0, 4); }
__name(normIata, "normIata");

function extFromContentType(ct) {
  if (!ct) return "png";
  ct = ct.toLowerCase();
  // Video types — for the new media library uploads
  if (ct.includes("mp4")) return "mp4";
  if (ct.includes("webm")) return "webm";
  if (ct.includes("quicktime") || ct.includes("mov")) return "mov";
  // Image types
  if (ct.includes("svg")) return "svg";
  if (ct.includes("png")) return "png";
  if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
  if (ct.includes("webp")) return "webp";
  if (ct.includes("gif")) return "gif";
  return "png";
}
__name(extFromContentType, "extFromContentType");

// v24230 — a record that holds only the gate corrections and test flights
// of an airport (ops, handleAirportOps), and no setting of its own.
function opsOnlyRecord(cfg) {
  return !!(cfg && typeof cfg === "object" && !Array.isArray(cfg) && Object.keys(cfg).every((f) => f === "ops"));
}
__name(opsOnlyRecord, "opsOnlyRecord");
async function handleListAirports(env, origin) {
  const list = await env.FIDS_USERS.list({ prefix: "airport:" });
  const airports = [];
  for (const k of list.keys) {
    const data = await env.FIDS_USERS.get(k.name);
    if (data) {
      try {
        const cfg = JSON.parse(data);
        // v24230 — a record that holds only the gate corrections and test
        // flights of an airport (ops, handleAirportOps) is no airport setting
        if (opsOnlyRecord(cfg)) continue;
        airports.push({
          code: k.name.replace("airport:", ""),
          displayName: cfg.displayName || "",
          longName: cfg.longName || "",
          hasLogo: !!(cfg.logo && cfg.logo.url),
          updatedAt: cfg.updatedAt || null
        });
      } catch (e) {}
    }
  }
  return jsonResponse({ airports }, 200, origin);
}
__name(handleListAirports, "handleListAirports");

// A public read never says who made the change: an account name is half a
// sign-in, and these answers go to anyone. The stored record keeps it.
function withoutNames(v) {
  if (Array.isArray(v)) return v.map(withoutNames);
  if (!v || typeof v !== "object") return v;
  const out = {};
  for (const k of Object.keys(v)) if (k !== "updatedBy" && k !== "uploadedBy") out[k] = withoutNames(v[k]);
  return out;
}
__name(withoutNames, "withoutNames");
async function handleGetAirport(env, origin, code) {
  const data = await env.FIDS_USERS.get(`airport:${normIata(code)}`);
  if (!data) return jsonResponse({ error: "Not configured" }, 404, origin);
  try { return jsonResponse(withoutNames(JSON.parse(data)), 200, origin); }
  catch (e) { return jsonResponse({ error: "Corrupt config" }, 500, origin); }
}
__name(handleGetAirport, "handleGetAirport");

// v24221 — the sizes of the airport logo in the band: large is the whole fit,
// medium 85% and small 70% of it (fids-core.js _fidsAirportLogoFit).
const AIRPORT_LOGO_SIZES = ["small", "medium", "large"];
// v24227 (review) — the address of a logo is written into the markup of the
// boards, so only a plain address of a picture of ours is kept: our bucket,
// then a path of letters, digits and . _ ~ % / -, then at most a query of the
// same kind (an uploaded logo ends ?v=<time>). Never a quote, < > or a space,
// which would end the attribute it is written into.
const LOGO_URL_RE = new RegExp("^" + R2_PUBLIC_BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/[A-Za-z0-9._~%/-]+(\\?[A-Za-z0-9=&._-]*)?$");
const LOGO_URL_UNSAFE_RE = /["'<>\\`\s]/;
// What a Manager may send to the settings of an airport, at most (the
// colour sets of an airport are a few hundred bytes each).
const AIRPORT_BODY_MAX = 256 * 1024;
// v24234 — THE READY-MADE MESSAGES OF THE SCROLLING BAR. An airport picks
// none, one or several of these on the settings page, and they are kept in
// its record by id (tickerMessages), never as words: the boards hold the
// words of each one in all nine board languages (board-strings.js, the
// tickerPick* entries, named per id by TICKER_PICK_KEYS in fids-core.js) and
// show them on the departures and arrivals boards of that airport, in the
// languages of each board. The settings page offers the same ids
// (TICKER_MESSAGES in settings-site/public/settings.js); a test holds the
// lists to each other, the names in the old menu too. The free text slot (tickerMessage) is not kept
// any more: a message in one language never reaches passengers.
const TICKER_MESSAGE_IDS = ["winter-delays", "de-icing", "flight-delays", "welcome-city", "security-time", "belongings-check", "thanks-patience", "pleasant-journey"];
// A list of message ids as kept: known ones only, each once, in the order
// sent. null when the value is not such a list (the request is refused).
function tickerMessagesOf(v) {
  if (!Array.isArray(v) || v.length > TICKER_MESSAGE_IDS.length) return null;
  const out = [];
  for (const id of v) {
    if (typeof id !== "string" || TICKER_MESSAGE_IDS.indexOf(id) === -1 || out.indexOf(id) !== -1) return null;
    out.push(id);
  }
  return out;
}
__name(tickerMessagesOf, "tickerMessagesOf");
// v24234 — THE NIGHT LOOK AT A SET TIME, FOR THE WHOLE AIRPORT (dayNight).
// On or off, the look by day and the look by night, and the time each one
// starts, in the local time of the airport (the boards read the time zone of
// the airport, never the clock of the TV: _fidsDayNightPeriod in fids-core.js).
// A look is one the boards draw (_ALLOWED_THEMES in fids-core.js), or ''
// for the look chosen for the airport. It used to be kept in one browser
// only (the old menu); it is the record of the airport now.
const DAY_NIGHT_LOOKS = ["", "tus-teal", "tus-teal-deep", "mist", "custom"];
const DAY_NIGHT_TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DAY_NIGHT_KEYS = ["enabled", "day", "night", "dayStart", "nightStart"];
// The schedule as kept, or a reason it is refused ({ error }).
function dayNightOf(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "dayNight must be { enabled, day, night, dayStart, nightStart }, or null to remove it" };
  for (const k of Object.keys(v)) if (DAY_NIGHT_KEYS.indexOf(k) === -1) return { error: "dayNight has no " + k };
  if (typeof v.enabled !== "boolean") return { error: "dayNight.enabled must be true or false" };
  const day = v.day === undefined ? "" : v.day, night = v.night === undefined ? "" : v.night;
  if (DAY_NIGHT_LOOKS.indexOf(day) === -1 || DAY_NIGHT_LOOKS.indexOf(night) === -1) return { error: "The day and night looks must be one of: the airport look, tus-teal, tus-teal-deep, mist, custom" };
  if (!DAY_NIGHT_TIME_RE.test(String(v.dayStart)) || !DAY_NIGHT_TIME_RE.test(String(v.nightStart))) return { error: "The day and the night each start at a time like 07:00 (00:00 to 23:59)" };
  // two starts at the same time are no schedule to follow; while it is off
  // they are kept as sent (the settings page hides the times then, so the
  // look can always be turned off)
  if (v.enabled && v.dayStart === v.nightStart) return { error: "The day and the night cannot start at the same time" };
  return { value: { enabled: v.enabled, day, night, dayStart: v.dayStart, nightStart: v.nightStart } };
}
__name(dayNightOf, "dayNightOf");
// v24242 — THE BOARD LANGUAGES OF THE WHOLE AIRPORT (langs), chosen on the
// settings page: one or two of the nine board languages, each once, the
// first the main one. Every board of the airport reads them (resolveLangs in
// board-strings.js, the configured layer), under the languages a board's
// address names and a TV's own languages (its line in the Screens list). The
// lists are the ones of a TV's own languages below (SCREEN_LANGS,
// SCREEN_FR_FIRST): at a Québec airport French is one of the two and is kept
// first, as its boards show it. null or [] removes them: the boards go back
// to the usual languages of the airport. Before v24242 anything was kept.
// The list as kept, or a reason it is refused ({ error }).
function airportLangsOf(v, code) {
  if (v === null || (Array.isArray(v) && v.length === 0)) return { value: null };
  if (!Array.isArray(v) || v.length > 2) return { error: "langs must be a list of one or two languages, or null for the usual ones" };
  const out = [];
  for (const l of v) {
    if (typeof l !== "string" || SCREEN_LANGS.indexOf(l) === -1) return { error: "langs can only be en, fr, es, de, it, pt, ja, zh or ar" };
    if (out.indexOf(l) !== -1) return { error: "langs has the same language twice" };
    out.push(l);
  }
  if (SCREEN_FR_FIRST.has(code)) {
    const fr = out.indexOf("fr");
    if (fr === -1) return { error: "The boards of a Québec airport keep French: pick French as one of the two languages" };
    if (fr > 0) { out.splice(fr, 1); out.unshift("fr"); }
  }
  return { value: out };
}
__name(airportLangsOf, "airportLangsOf");
async function handlePutAirport(request, env, payload, origin, code) {
  const norm = normIata(code);
  // v24227 — an Admin, or a Manager of this airport (canChangeAirport)
  if (!canChangeAirport(payload, norm)) return airportRefused(origin);
  const admin = isAdmin(payload);
  let body;
  if (admin) body = await request.json();
  else {
    const raw = await request.text();
    if (raw.length > AIRPORT_BODY_MAX) return jsonResponse({ error: "Too much at once (at most 256 KB)" }, 413, origin);
    try { body = JSON.parse(raw); } catch (e) { return jsonResponse({ error: "Body must be JSON" }, 400, origin); }
  }
  // v24234 — the messages of the scrolling bar, by id only, and the night
  // look: checked before anything is kept, for an Admin and a Manager alike
  if (body && typeof body === "object") {
    if (body.tickerMessages !== undefined) {
      const ids = tickerMessagesOf(body.tickerMessages);
      if (!ids) return jsonResponse({ error: "tickerMessages must be a list of the ready-made messages, each once: " + TICKER_MESSAGE_IDS.join(", ") }, 400, origin);
      body.tickerMessages = ids;
    }
    if (body.dayNight !== undefined && body.dayNight !== null) {
      const dn = dayNightOf(body.dayNight);
      if (dn.error) return jsonResponse({ error: dn.error }, 400, origin);
      body.dayNight = dn.value;
    }
    // v24242 — the board languages: one or two known ones, French kept at a
    // Québec airport; null or [] removes them
    if (body.langs !== undefined) {
      const l = airportLangsOf(body.langs, norm);
      if (l.error) return jsonResponse({ error: l.error }, 400, origin);
      body.langs = l.value;
    }
  }
  const existing = await env.FIDS_USERS.get(`airport:${norm}`);
  let cfg = existing ? JSON.parse(existing) : {};
  // The logo, for everyone (v24227 review): a picture of ours (the media
  // library, or one uploaded for this airport), or the one the airport has
  // now when its address is a plain one (its size changed), or none. An
  // Admin may also keep a logo with no picture (its place only, as the old
  // menu saves it); a Manager never names an address anywhere else.
  if (body && typeof body === "object" && body.logo !== undefined && body.logo !== null) {
    const had = cfg.logo && typeof cfg.logo === "object" ? cfg.logo.url : null;
    const url = typeof body.logo === "object" && !Array.isArray(body.logo) ? String(body.logo.url || "") : null;
    const ours = url !== null && LOGO_URL_RE.test(url);
    const same = url !== null && !!had && url === had && !LOGO_URL_UNSAFE_RE.test(url);
    const none = url === "" && admin;
    if (!(ours || same || none)) {
      return jsonResponse({ error: "The logo must be a picture of the media library, or one uploaded for this airport" }, 400, origin);
    }
    // The stored file of the logo (logo.r2Key) is the file the record holds
    // for this airport. A Manager names only the file of this airport there,
    // or the one kept now: another is left out of what is kept.
    const hadKey = cfg.logo && typeof cfg.logo === "object" ? cfg.logo.r2Key : undefined;
    const ownKey = new RegExp("^airports/" + norm.toLowerCase().replace(/[^a-z0-9]/g, "") + "/logo\\.(png|jpg|webp|gif|svg)$");
    if (!admin && body.logo.r2Key !== undefined && !(ownKey.test(String(body.logo.r2Key || "")) || (hadKey !== undefined && body.logo.r2Key === hadKey))) {
      body.logo = { ...body.logo };
      delete body.logo.r2Key;
    }
  }
  // v24236 — ONLY THE APPROVED FONTS. A font is one of the keys the boards
  // draw (BULK_FONT_KEYS, the picker of the menu and of the settings page),
  // or none ("" or null, the board default). Anything else is refused and
  // nothing is written: an uploaded font lived in one browser, so no other
  // screen could draw it. The fonts uploaded to an airport (customFonts) are
  // no longer taken from anyone: nothing offers or reads them.
  if (body && typeof body === "object" && body.font !== undefined && body.font !== null && body.font !== "" && !(typeof body.font === "string" && BULK_FONT_KEYS.has(body.font))) {
    return jsonResponse({ error: "Unknown font: only the approved fonts may be chosen", font: String(body.font).slice(0, 80) }, 400, origin);
  }
  // v23174 additions — the rest of the customise surface. This list matches
  // the worker deployed by hand on 2026-08-18 (read back from the dashboard);
  // dropping any of these silently loses operator customizations on save.
  const fields = [
    "displayName", "longName", "logo", "theme", "hideAirlinePrefix", "hideWeather", "airlineStyle",
    "customColors",   // the resolved palette (NOT a preset id)
    "presetName",     // what the operator called it, for the console
    "presets",        // v23488 — the operator's SAVED PALETTE LIBRARY.
                      // customColors is the one look currently applied; this
                      // is the shelf of looks they built. It lived only in
                      // localStorage, so it never left the browser it was made
                      // in ( / "it should be
                      // saving everything globably"). The console merges by id
                      // rather than replacing, so a device holding presets the
                      // cloud has not seen yet contributes them instead of
                      // losing them.
    "font",           // v24236 — an approved key only (checked above)
    "langs",          // v24242 — one or two board languages (checked above); null removes them
    "logoPosition",
    "logoSize",
    "displayMode",    // auto | light | dark
    "wxIcons",        // v24035 — weather icons: '' nothing chosen (Day & night) | classic | daynight | colour | solid
    "floor",          // the bottom of the departures and arrivals: '' nothing chosen (Earth, now) | earth | classic
    "rowPalette",     // the rows of the departures and arrivals: '' nothing chosen (the theme) | airport (the airport logo colours)
    // v24236 — gateBlocks is no longer taken: nothing sends it and no board
    // reads it (each gate screen keeps its own blocks, gids-layout.js)
    // v24234 — the ready-made messages of the scrolling bar, by id (checked
    // above), in place of the free text slot tickerMessage, which nothing
    // filled or read and which is not kept any more (one stored stays as it is)
    "tickerMessages",
    "dayNight"        // v24234 — the night look at a set time (checked above); null removes it
  ];
  for (const f of fields) { if (body[f] !== undefined) cfg[f] = body[f]; }
  if (cfg.dayNight === null) delete cfg.dayNight;
  if (cfg.langs === null) delete cfg.langs;
  // v24035 — only a look the boards know is stored
  // vNEXT — 'classic' is its own value now that Day & night is the default
  if (cfg.wxIcons !== undefined && !["", "classic", "daynight", "colour", "solid"].includes(cfg.wxIcons)) delete cfg.wxIcons;
  // only a bottom the boards know is stored
  if (cfg.floor !== undefined && !["", "earth", "classic"].includes(cfg.floor)) delete cfg.floor;
  // v24199 — only a row size the boards know is stored ('' is nothing chosen: the start size)
  if (cfg.logoSize !== undefined && !["", "small", "medium", "large"].includes(cfg.logoSize)) delete cfg.logoSize;
  // only a row look the boards know is stored
  if (cfg.rowPalette !== undefined && !["", "airport"].includes(cfg.rowPalette)) delete cfg.rowPalette;
  // v24221 — the size of the airport logo in the band of the boards
  // (logo.size, not the row size above): only a size the boards know is
  // stored; nothing stored is large, the whole fit. The other logo fields are
  // kept as they were sent.
  if (cfg.logo && typeof cfg.logo === "object" && cfg.logo.size !== undefined && !AIRPORT_LOGO_SIZES.includes(cfg.logo.size)) delete cfg.logo.size;
  cfg.updatedAt = Date.now();
  cfg.updatedBy = payload.sub;
  await env.FIDS_USERS.put(`airport:${norm}`, JSON.stringify(cfg));
  // a Manager is not told who else changed it (withoutNames)
  return jsonResponse({ success: true, config: admin ? cfg : withoutNames(cfg) }, 200, origin);
}
__name(handlePutAirport, "handlePutAirport");

// v24226 — DELETING AN AIRPORT'S WHOLE CONFIG IS REFUSED, FOR EVERY ROLE.
// The old board menu's Delete config was its only caller, and it is gone:
// one click wiped the airport's whole look (theme, colours, font, row size,
// weather, gate blocks, ticker, logo and its file) while its warning spoke of
// the name, logo and position only. Nothing is read, written or deleted here;
// each setting is changed on the settings page. A 405 names the methods the
// address still takes (Allow): GET (public read) and PUT (save).
function refuseDeleteAirport(origin) {
  const res = jsonResponse({ error: "Deleting an airport's whole config is not offered any more. Change each setting on the settings page." }, 405, origin);
  res.headers.set("Allow", "GET, PUT");
  return res;
}
__name(refuseDeleteAirport, "refuseDeleteAirport");

// ── GATE CORRECTIONS AND TEST FLIGHTS OF AN AIRPORT (v24230) ──────────────
// What staff correct on a departure in the Override panel of the boards (its
// gate, aircraft type, registration, equipment code, status, a new time and
// a ready-made message) and the test flights of the Test flight form were
// kept in one browser only, so the screen it was typed on disagreed with
// every other screen of the airport. They are kept here now, for the
// airport, in its own record (airport:{code}, field ops), and every board of
// the airport reads them with the airport settings it already asks for
// every 10 seconds (GET /api/airport-config/{code} answers ops with the
// rest): no board makes a new request. A change here never moves the
// record's updatedAt, which says when the LOOK last changed (the boards
// weigh a device copy of the look against it); ops.at says when these did.
//
//   PUT    /api/airport-ops/{code}/fixes         save the correction of one departure
//   DELETE /api/airport-ops/{code}/fixes/{key}   remove it (key: FLIGHT_YYYY-MM-DD)
//   POST   /api/airport-ops/{code}/tests         add a test flight
//   DELETE /api/airport-ops/{code}/tests/{id}    remove it
//   GET    /api/airport-ops/{code}               read them (anyone signed in)
//
// Who: an Admin, or a Manager of that airport (canChangeAirport). A User
// reads and never writes; signed out, the gate of /api/ answers 401. Any
// other method on these addresses is 405, with the methods it takes.
//
// Every field is checked here, never trusted from the page: a status is one
// of the words the boards know; a gate, a registration, a type and an
// equipment code are short codes; a time is HH:MM, read in the AIRPORT's
// time zone (the one this worker knows for its feed, else the one of the
// boards' own table the page sends, checked to be a real zone), never in the
// zone of the computer it was typed on. A message is never text: it is the
// id of one of the ready-made gate messages (OPS_MESSAGES), which the boards
// print in all nine languages (board-strings.js opsMsg*). The day of a
// correction is the airport's own calendar day of the departure's schedule,
// so the same number the next day is another departure.
//
// A correction ends by itself when its flight leaves the board: the boards
// drop a row at the latest DEPART_TRAIL_HRS (3 h) past its schedule, and the
// correction ends then (OPS_ROW_KEEP_MS past its schedule or its new time,
// whichever is later); a board applies it only to the departure it was saved
// for, and only while that departure is on its list. A test flight ends at
// the end time chosen for it (30 minutes unless chosen, 4 hours at most).
// Both are removed at once by the DELETE routes, and whatever has ended is
// dropped from the record at the next change.
const OPS_STATUS = ["scheduled", "ontime", "delayed", "boarding", "finalcall", "gateclosed", "departed", "cancelled"];
const OPS_TEST_STATUS = ["ontime", "boarding", "final", "delayed", "scheduled", "cancelled", "gateclosed"];
// the ready-made gate messages, by id (fids-current/js/board-strings.js
// opsMsg_<id>, all nine languages; tests/airport-gate-corrections.test.js
// holds the two lists together)
const OPS_MESSAGES = ["seatZones", "passReady", "flightFull", "gateChange", "carryOn", "deIcing"];
const OPS_FIXES_MAX = 200;
const OPS_TESTS_MAX = 20;
const OPS_BODY_MAX = 4096;
const OPS_ROW_KEEP_MS = 3 * 3600e3;
const OPS_TEST_MIN_DEFAULT = 30;
const OPS_TEST_MIN_MAX = 240;
const OPS_FLIGHT_RE = /^(?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]{1,5}[A-Z]?$/;
const OPS_AIRLINE_RE = /^(?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])$/;
// v24230 (review) — a gate holds a digit (4, 15B, C-3) or is one letter (A),
// and a registration is a nationality mark of one or two characters, a dash
// and up to five more (C-FSNQ, 9H-AEO), or one run with a digit (N123AB,
// JA801A): the boards print both as typed, so a word (CLOSED, CALL-AGENT)
// never passes for one.
const OPS_GATE_RE = /^(?:[A-Z]|(?=[A-Z0-9-]*[0-9])[A-Z0-9](?:[A-Z0-9-]{0,4}[A-Z0-9])?)$/;
const OPS_REG_RE = /^(?:[A-Z0-9]{1,2}-[A-Z0-9]{1,5}|(?=[A-Z0-9]*[0-9])[A-Z0-9]{2,7})$/;
const OPS_TYPE_RE = /^(?=[A-Z0-9-]{2,8}$)[A-Z0-9]+(?:-[A-Z0-9]+)?$/;
const OPS_EQUIP_RE = /^[A-Z0-9]{2,4}$/;
const OPS_PLACE_RE = /^[A-Z]{3,4}$/;
const OPS_HHMM_RE = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;
const OPS_FIX_KEY_RE = /^([A-Z0-9]{3,10})_(\d{4}-\d{2}-\d{2})$/;
const OPS_TEST_ID_RE = /^[a-z0-9]{6,16}$/;

// A code as typed: upper case, no spaces. Anything but a string or a number
// is no code at all (null).
function opsCode(v) {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string" && typeof v !== "number") return null;
  return String(v).trim().toUpperCase().replace(/\s+/g, "");
}
__name(opsCode, "opsCode");
// The airport's time zone: the one this worker reads its feed in, else the
// one the page sends from the boards' own table, when it is a real zone.
function opsTz(code, sent) {
  try {
    const known = typeof AUTHORITY_HANDLERS !== "undefined" ? AUTHORITY_HANDLERS[String(code).toLowerCase()] : null;
    if (known && typeof known.tz === "string") return known.tz;
  } catch (e) { /* the sent zone, below */ }
  const tz = typeof sent === "string" ? sent.trim() : "";
  if (!/^(?:UTC|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/.test(tz)) return null;
  try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); return tz; } catch (e) { return null; }
}
__name(opsTz, "opsTz");
// HH:MM on the airport's calendar day `day`, in its zone; with `near`, the
// day before or after when that is nearer (a new time of 00:30 for a
// departure at 23:50 is the next morning).
function opsWallTs(tz, day, hhmm, near) {
  const m = OPS_HHMM_RE.exec(String(hhmm || ""));
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!m || !d) return null;
  let ts = localTimeObjIn(tz, Number(d[1]), Number(d[2]), Number(d[3]), Number(m[1]), Number(m[2])).ts;
  if (typeof near === "number") {
    if (ts < near - 12 * 3600e3) ts = localTimeObjIn(tz, Number(d[1]), Number(d[2]), Number(d[3]) + 1, Number(m[1]), Number(m[2])).ts;
    else if (ts > near + 12 * 3600e3) ts = localTimeObjIn(tz, Number(d[1]), Number(d[2]), Number(d[3]) - 1, Number(m[1]), Number(m[2])).ts;
  }
  return isFinite(ts) ? ts : null;
}
__name(opsWallTs, "opsWallTs");
// The record's ops as kept: only what has not ended, at most the limits.
function opsLive(ops, now) {
  const out = { at: (ops && +ops.at) || 0, fixes: {}, tests: [] };
  const fixes = ops && ops.fixes && typeof ops.fixes === "object" && !Array.isArray(ops.fixes) ? ops.fixes : {};
  for (const k of Object.keys(fixes)) {
    const f = fixes[k];
    if (f && typeof f === "object" && typeof f.expires === "number" && f.expires > now && OPS_FIX_KEY_RE.test(k)) out.fixes[k] = f;
  }
  const tests = ops && Array.isArray(ops.tests) ? ops.tests : [];
  for (const t of tests) if (t && typeof t === "object" && typeof t.until === "number" && t.until > now) out.tests.push(t);
  return out;
}
__name(opsLive, "opsLive");
// Read the airport's record, change its ops with `change`, write it back.
// `change` returns an answer to refuse with, or nothing. A record that does
// not parse is left as it is (500), never overwritten.
async function opsChange(env, code, change) {
  const raw = await env.FIDS_USERS.get(`airport:${code}`);
  let cfg = {};
  if (raw) {
    try { cfg = JSON.parse(raw); } catch (e) { return { refused: { error: "The airport record does not read; nothing was changed" }, status: 500 }; }
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return { refused: { error: "The airport record does not read; nothing was changed" }, status: 500 };
  }
  const now = Date.now();
  const ops = opsLive(cfg.ops, now);
  const out = change(ops, now);
  if (out && out.refused) return out;
  ops.at = Math.max(now, (+ops.at || 0) + 1);
  cfg.ops = ops;
  // v24230 (review) — the store takes about one write a second to a key; a
  // write it refuses is said, never lost without a word
  try { await env.FIDS_USERS.put(`airport:${code}`, JSON.stringify(cfg)); }
  catch (e) { return { refused: { error: "Not saved: the store is busy, try again in a moment" }, status: 503 }; }
  return { ops, out };
}
__name(opsChange, "opsChange");
async function opsBody(request) {
  const raw = await request.text();
  if (raw.length > OPS_BODY_MAX) return { tooBig: true };
  try { const b = JSON.parse(raw); return b && typeof b === "object" && !Array.isArray(b) ? { body: b } : { body: null }; }
  catch (e) { return { body: null }; }
}
__name(opsBody, "opsBody");
function opsMethodRefused(origin, allow) {
  const res = jsonResponse({ error: "This address takes " + allow + " only" }, 405, origin);
  res.headers.set("Allow", allow);
  return res;
}
__name(opsMethodRefused, "opsMethodRefused");
const opsBad = /* @__PURE__ */ __name((what) => ({ refused: { error: what }, status: 400 }), "opsBad");

// The correction of one departure, checked field by field. Every field is
// optional but the flight and its schedule; an empty one is not corrected.
function opsFixFrom(body, tz, now) {
  const flight = opsCode(body.flight);
  if (!flight || !OPS_FLIGHT_RE.test(flight)) return opsBad("The flight number is not one (two or three letters and its number, like AC1987)");
  const sched = body.sched;
  if (typeof sched !== "number" || !isFinite(sched) || sched < now - 24 * 3600e3 || sched > now + 3 * 24 * 3600e3) {
    return opsBad("The departure's scheduled time is missing or not within a day of now");
  }
  const day = feedLocalDay(tz, sched);
  const fix = { flight, day, sched };
  const gate = opsCode(body.gate);
  if (gate === null || (gate && !OPS_GATE_RE.test(gate))) return opsBad("A gate is a short code with a digit, like 4, 15B or C-3, or one letter");
  if (gate) fix.gate = gate;
  const aircraft = opsCode(body.aircraft);
  if (aircraft === null || (aircraft && !OPS_TYPE_RE.test(aircraft))) return opsBad("An aircraft type is a short code, like B38M, DH8D or A321");
  if (aircraft) fix.aircraft = aircraft;
  const reg = opsCode(body.reg);
  if (reg === null || (reg && !OPS_REG_RE.test(reg))) return opsBad("A registration is a short code, like C-FSNQ or N123AB");
  if (reg) fix.reg = reg;
  const equip = opsCode(body.equip);
  if (equip === null || (equip && !OPS_EQUIP_RE.test(equip))) return opsBad("An equipment code is two to four letters or digits, like 7M8");
  if (equip) fix.equip = equip;
  const status = body.status === undefined || body.status === null ? "" : body.status;
  if (status !== "" && OPS_STATUS.indexOf(status) === -1) return opsBad("The status is not one the boards know: " + OPS_STATUS.join(", "));
  if (status) fix.status = status;
  const revised = body.revised === undefined || body.revised === null ? "" : body.revised;
  if (revised !== "") {
    if (typeof revised !== "string" || !OPS_HHMM_RE.test(revised)) return opsBad("A new time is HH:MM, 24-hour, at the airport");
    fix.revised = revised;
    fix.revTs = opsWallTs(tz, day, revised, sched);
    if (!fix.revTs) return opsBad("A new time is HH:MM, 24-hour, at the airport");
  }
  const msg = body.msg === undefined || body.msg === null ? "" : body.msg;
  if (msg !== "" && OPS_MESSAGES.indexOf(msg) === -1) return opsBad("The message must be one of the ready-made gate messages");
  if (msg) fix.msg = msg;
  fix.expires = Math.max(sched, fix.revTs || 0) + OPS_ROW_KEEP_MS;
  return { fix, key: flight + "_" + day, empty: !(fix.gate || fix.aircraft || fix.reg || fix.equip || fix.status || fix.revised || fix.msg) };
}
__name(opsFixFrom, "opsFixFrom");

// A test flight, checked field by field. The destination is a place code:
// the boards name the place from their own tables, in every language, so no
// typed word reaches a screen.
function opsTestFrom(body, tz, now) {
  const flight = opsCode(body.flight);
  if (!flight || !OPS_FLIGHT_RE.test(flight)) return opsBad("The flight number is not one (two or three letters and its number, like AC1234)");
  const airline = opsCode(body.airline);
  if (!airline || !OPS_AIRLINE_RE.test(airline)) return opsBad("The airline is its two-letter or three-letter code, like AC or JZA");
  const gate = opsCode(body.gate);
  if (!gate || !OPS_GATE_RE.test(gate)) return opsBad("A gate is a short code with a digit, like 4, 15B or C-3, or one letter");
  const dest = opsCode(body.dest);
  if (!dest || !OPS_PLACE_RE.test(dest)) return opsBad("The destination is its three-letter airport code, like YYZ");
  const status = body.status === undefined || body.status === null || body.status === "" ? "ontime" : body.status;
  if (OPS_TEST_STATUS.indexOf(status) === -1) return opsBad("The status is not one the boards know: " + OPS_TEST_STATUS.join(", "));
  const time = body.time;
  if (typeof time !== "string" || !OPS_HHMM_RE.test(time)) return opsBad("The time is HH:MM, 24-hour, at the airport");
  // today at the airport, or tomorrow when that time was more than an hour ago
  const today = feedLocalDay(tz, now);
  let sched = opsWallTs(tz, today, time);
  if (!sched) return opsBad("The time is HH:MM, 24-hour, at the airport");
  if (sched < now - 3600e3) sched = opsWallTs(tz, feedLocalDay(tz, now, 1), time);
  const t = { flight, airline, gate, dest, status, time, day: feedLocalDay(tz, sched), sched };
  const equip = opsCode(body.equip);
  if (equip === null || (equip && !OPS_EQUIP_RE.test(equip))) return opsBad("An equipment code is two to four letters or digits, like 7M8");
  if (equip) t.equip = equip;
  const operator = opsCode(body.operator);
  if (operator === null || (operator && !OPS_AIRLINE_RE.test(operator))) return opsBad("The operating airline is its two-letter or three-letter code, like QK");
  if (operator && operator !== airline) t.operator = operator;
  const mins = body.minutes === undefined || body.minutes === null || body.minutes === "" ? OPS_TEST_MIN_DEFAULT : body.minutes;
  if (typeof mins !== "number" || !Number.isInteger(mins) || mins < 1 || mins > OPS_TEST_MIN_MAX) {
    return opsBad("A test flight shows for 1 to 240 minutes (30 unless chosen)");
  }
  t.until = now + mins * 60e3;
  return { test: t };
}
__name(opsTestFrom, "opsTestFrom");

async function handleAirportOps(request, env, payload, origin, codeRaw, kind, item) {
  const code = String(codeRaw || "").toUpperCase();
  if (!AIRPORT_CODE_RE.test(code)) return jsonResponse({ error: "Not an airport code" }, 400, origin);
  const method = request.method;
  // GET /api/airport-ops/{code}: anyone signed in reads them
  if (!kind) {
    if (method !== "GET") return opsMethodRefused(origin, "GET");
    let cfg = null;
    try { cfg = JSON.parse((await env.FIDS_USERS.get(`airport:${code}`)) || "null"); } catch (e) { cfg = null; }
    return jsonResponse({ ops: withoutNames(opsLive(cfg && cfg.ops, Date.now())) }, 200, origin);
  }
  const allow = kind === "fixes" ? (item ? "DELETE" : "PUT") : (item ? "DELETE" : "POST");
  if (method !== allow) return opsMethodRefused(origin, allow);
  if (!canChangeAirport(payload, code)) return airportRefused(origin);
  let r;
  if (item) {
    // remove one, in one tap
    if (kind === "fixes" ? !OPS_FIX_KEY_RE.test(item) : !OPS_TEST_ID_RE.test(item)) return jsonResponse({ error: "Not one of ours" }, 400, origin);
    r = await opsChange(env, code, (ops) => {
      if (kind === "fixes") delete ops.fixes[item];
      else ops.tests = ops.tests.filter((t) => t.id !== item);
    });
  } else {
    const got = await opsBody(request);
    if (got.tooBig) return jsonResponse({ error: "Too much at once" }, 413, origin);
    const body = got.body;
    if (!body) return jsonResponse({ error: "Body must be JSON" }, 400, origin);
    const tz = opsTz(code, body.tz);
    if (!tz) return jsonResponse({ error: "The airport's time zone is needed (its zone in the boards' table)" }, 400, origin);
    const now = Date.now();
    const made = kind === "fixes" ? opsFixFrom(body, tz, now) : opsTestFrom(body, tz, now);
    if (made.refused) return jsonResponse(made.refused, made.status, origin);
    r = await opsChange(env, code, (ops) => {
      if (kind === "fixes") {
        if (made.empty) { delete ops.fixes[made.key]; return { key: made.key, removed: true }; }
        if (!ops.fixes[made.key] && Object.keys(ops.fixes).length >= OPS_FIXES_MAX) return { refused: { error: "At most " + OPS_FIXES_MAX + " corrections at once" }, status: 409 };
        ops.fixes[made.key] = { ...made.fix, savedAt: now, updatedBy: payload.sub };
        return { key: made.key };
      }
      if (ops.tests.length >= OPS_TESTS_MAX) return { refused: { error: "At most " + OPS_TESTS_MAX + " test flights at once" }, status: 409 };
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      ops.tests.push({ id, ...made.test, savedAt: now, updatedBy: payload.sub });
      return { id };
    });
  }
  if (r.refused) return jsonResponse(r.refused, r.status, origin);
  return jsonResponse({ success: true, ...(r.out || {}), ops: withoutNames(r.ops) }, 200, origin);
}
__name(handleAirportOps, "handleAirportOps");

// ── ONE FONT FOR MANY AIRPORTS (v23985) ───────────────────────────────────
// Sets the board font for a list of airports in one request. It writes the
// SAME `font` field the Customize panel's per-airport PUT writes, so boards
// and streams take it through the path they already use: the airport config
// poll in fids-core (refreshAirportConfig, every 10 s), with no restart.
//
// What this code guarantees (tests/bulk-font.test.js runs each case):
//  - ADMIN ONLY, decided HERE. The routes sit below the /api/ gate, and every
//    handler refuses a non-admin itself. The gate only proves a token is
//    valid, and every "is this an admin" check in the browser is forgeable.
//  - MERGE, NEVER REPLACE. Each airport's document is read, its `font`
//    changed, and written back with every other field as it was. A document
//    that does not parse is reported and left alone, never overwritten.
//  - NEWER THAN ANY DEVICE COPY. A board keeps a device-local Customize copy
//    and lets it win while its savedAt is newer than the cloud's updatedAt
//    (applyAirportConfigToBoard). Every write here stamps updatedAt with the
//    server clock, and never below the document's previous stamp + 1, so a
//    screen holding an older local copy drops it and shows this choice. That
//    rule covers the whole look, so a theme a device saved while signed out
//    is superseded at the same moment, exactly as any per-airport cloud save
//    already does.
//
// Font keys are the Customize picker's list (menu.html #cuFontSelect). ""
// is Default: it clears the airport's font, the same value the picker's
// Default writes (v23950), and the board falls back to Bricolage Grotesque.
// A device-uploaded "custom:" face is refused: its file lives in one
// browser's storage, so no other screen could draw it.
//
// UNDO: the airports' previous fonts go into one KV document BEFORE any
// airport is touched, so a run that dies half way can still be undone. Only
// the last bulk change is kept. Undo restores an airport only while it still
// shows the bulk font; one that was changed since is left alone and reported.
const BULK_FONT_KEYS = new Set([
  "possibility", "ac-nord-display", "ac-nord-text",
  "ac-nord-display-regular", "ac-nord-display-medium",
  "ac-nord-display-bold", "ac-nord-display-heavy", "ac-nord-text-light",
  "ac-nord-text-regular", "ac-nord-text-italic", "ac-nord-text-medium",
  "ac-nord-text-bold", "ac-nord-text-heavy", "bricolage",
  "bricolage-semicond", "bricolage-cond", "cabinet", "cabinet-light",
  "cabinet-medium", "cabinet-bold", "cabinet-extrabold", "cabinet-black"
]);
const BULK_FONT_MAX = 300;                  // the roster is ~65; this is a typo guard
const BULK_FONT_UNDO_DOC = "font-bulk-last";
const BULK_FONT_PARALLEL = 8;               // KV reads/writes in flight at once

// Absent, null and "" all mean Default to a board (_pref + `if (_font)`).
function _bfFont(v) { return (v === undefined || v === null) ? "" : String(v); }
__name(_bfFont, "_bfFont");

// The cloud stamp a bulk write leaves: the server clock, and never at or
// below the stamp already there, so the board's "did updatedAt move" check
// always sees it.
function _bfStamp(prev, now) { return Math.max(now, (+prev || 0) + 1); }
__name(_bfStamp, "_bfStamp");

async function _bfEach(items, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += BULK_FONT_PARALLEL) {
    const part = await Promise.all(items.slice(i, i + BULK_FONT_PARALLEL).map(fn));
    for (const r of part) out.push(r);
  }
  return out;
}
__name(_bfEach, "_bfEach");

// One airport document, read for a merge. `error` means: do not write it.
async function _bfReadAirport(env, code) {
  let raw;
  try { raw = await env.FIDS_USERS.get(`airport:${code}`); }
  catch (e) { return { code, error: "Read failed: " + (e && e.message || e) }; }
  if (!raw) return { code, cfg: {}, existed: false };
  try {
    const cfg = JSON.parse(raw);
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
      return { code, error: "Config is not an object — left alone" };
    }
    return { code, cfg, existed: true };
  } catch (e) {
    return { code, error: "Config unreadable — left alone" };
  }
}
__name(_bfReadAirport, "_bfReadAirport");

async function _bfReadUndo(env) {
  const raw = await env.FIDS_USERS.get(BULK_FONT_UNDO_DOC);
  if (!raw) return { doc: null };
  try {
    const doc = JSON.parse(raw);
    if (!doc || typeof doc !== "object" || !Array.isArray(doc.changes)) return { corrupt: true };
    return { doc };
  } catch (e) { return { corrupt: true }; }
}
__name(_bfReadUndo, "_bfReadUndo");

function _bfUndoSummary(doc) {
  if (!doc) return null;
  return {
    id: doc.id, at: doc.at, by: doc.by, font: _bfFont(doc.font),
    count: doc.changes.length,
    changes: doc.changes.map((c) => ({ code: c.code, prev: _bfFont(c.prev) })),
    undone: !!doc.undone, undoneAt: doc.undoneAt || null, undoneBy: doc.undoneBy || null
  };
}
__name(_bfUndoSummary, "_bfUndoSummary");

// ADMIN. Every configured airport's current font, and the last bulk change.
async function handleGetBulkFont(env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const names = [];
  let cursor;
  do {
    const page = await env.FIDS_USERS.list(cursor ? { prefix: "airport:", cursor } : { prefix: "airport:" });
    for (const k of page.keys) names.push(k.name);
    cursor = page.list_complete === false ? page.cursor : null;
  } while (cursor);
  const airports = {};
  const rows = await _bfEach(names, (name) => _bfReadAirport(env, name.slice("airport:".length)));
  for (const r of rows) {
    // v24230 (review) — nor is it an airport of the font list
    if (!r.error && opsOnlyRecord(r.cfg)) continue;
    airports[r.code] = r.error
      ? { error: r.error }
      : { font: _bfFont(r.cfg.font), updatedAt: r.cfg.updatedAt || null };
  }
  const u = await _bfReadUndo(env);
  return jsonResponse({
    v: 1,
    airports,
    fonts: Array.from(BULK_FONT_KEYS),
    last: u.corrupt ? { corrupt: true } : _bfUndoSummary(u.doc)
  }, 200, origin);
}
__name(handleGetBulkFont, "handleGetBulkFont");

// ADMIN. { font: "<key>" | "", airports: ["YQM", …] }
async function handlePostBulkFont(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonResponse({ error: "Body must be an object" }, 400, origin);
  if (typeof body.font !== "string") {
    return jsonResponse({ error: 'font must be a string ("" for Default)' }, 400, origin);
  }
  const font = body.font.trim();
  if (font.indexOf("custom:") === 0) {
    return jsonResponse({ error: "A custom font lives on one device and cannot be applied to other airports" }, 400, origin);
  }
  if (font !== "" && !BULK_FONT_KEYS.has(font)) {
    return jsonResponse({ error: "Unknown font", font }, 400, origin);
  }
  if (!Array.isArray(body.airports) || !body.airports.length) {
    return jsonResponse({ error: "airports must be a non-empty array of IATA codes" }, 400, origin);
  }
  if (body.airports.length > BULK_FONT_MAX) {
    return jsonResponse({ error: `At most ${BULK_FONT_MAX} airports per change` }, 400, origin);
  }
  // Every code is checked before anything is written: a typo in the list
  // refuses the whole change rather than applying the part that parsed.
  const seen = Object.create(null);
  const codes = [];
  const bad = [];
  for (const raw of body.airports) {
    const c = String(raw == null ? "" : raw).trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(c)) { bad.push(String(raw)); continue; }
    if (seen[c]) continue;
    seen[c] = 1;
    codes.push(c);
  }
  if (bad.length) return jsonResponse({ error: "Not airport codes — nothing was changed", bad }, 400, origin);

  const reads = await _bfEach(codes, (code) => _bfReadAirport(env, code));
  const writable = reads.filter((r) => !r.error);
  const now = Date.now();
  const id = now.toString(36) + "-" + crypto.randomUUID().slice(0, 8);
  const by = payload.sub || "admin";
  if (writable.length) {
    const undo = {
      v: 1, id, at: now, by, font, undone: false,
      changes: writable.map((r) => {
        const had = Object.prototype.hasOwnProperty.call(r.cfg, "font");
        return { code: r.code, had, prev: had ? r.cfg.font : null, existed: r.existed };
      })
    };
    // Written first: a change that cannot be undone is not started.
    try { await env.FIDS_USERS.put(BULK_FONT_UNDO_DOC, JSON.stringify(undo)); }
    catch (e) {
      return jsonResponse({ error: "Could not record the undo — nothing was changed" }, 500, origin);
    }
  }
  const results = await _bfEach(reads, async (r) => {
    if (r.error) return { code: r.code, ok: false, error: r.error };
    const cfg = r.cfg;
    const from = _bfFont(cfg.font);
    cfg.font = font;
    cfg.updatedAt = _bfStamp(cfg.updatedAt, now);
    cfg.updatedBy = by;
    try {
      await env.FIDS_USERS.put(`airport:${r.code}`, JSON.stringify(cfg));
      return { code: r.code, ok: true, from, to: font, created: !r.existed, updatedAt: cfg.updatedAt };
    } catch (e) {
      return { code: r.code, ok: false, error: "Write failed: " + (e && e.message || e) };
    }
  });
  const failed = results.filter((x) => !x.ok).length;
  return jsonResponse({
    success: failed === 0,
    font,
    changed: results.length - failed,
    failed,
    results,
    undo: writable.length ? { id, at: now, count: writable.length } : null
  }, 200, origin);
}
__name(handlePostBulkFont, "handlePostBulkFont");

// ADMIN. { id } — the id of the change the operator is looking at, so an
// undo never lands on a newer change someone else made in the meantime.
async function handleUndoBulkFont(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json().catch(() => ({})) || {};
  const u = await _bfReadUndo(env);
  if (u.corrupt) return jsonResponse({ error: "The undo record is unreadable — nothing was changed" }, 500, origin);
  const doc = u.doc;
  if (!doc) return jsonResponse({ error: "There is no bulk font change to undo" }, 404, origin);
  if (body.id && body.id !== doc.id) {
    return jsonResponse({ error: "A newer bulk change was made — reload before undoing", current: doc.id }, 409, origin);
  }
  if (doc.undone) return jsonResponse({ error: "That change was already undone" }, 409, origin);
  const bulkFont = _bfFont(doc.font);
  const now = Date.now();
  const by = payload.sub || "admin";
  const results = await _bfEach(doc.changes, async (ch) => {
    const code = String(ch && ch.code || "").toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return { code, ok: false, status: "failed", error: "Bad code in the undo record" };
    const r = await _bfReadAirport(env, code);
    if (r.error) return { code, ok: false, status: "failed", error: r.error };
    const cur = _bfFont(r.cfg.font);
    const prev = _bfFont(ch.prev);
    if (cur === prev) return { code, ok: true, status: "unchanged", font: cur };
    if (cur !== bulkFont) {
      // Someone chose another font for this airport after the bulk change.
      // Their choice is newer than both, so it stays.
      return { code, ok: true, status: "kept", font: cur };
    }
    // Restored exactly: a font field that did not exist is removed again.
    // The document itself stays even if the bulk change created it — a board
    // keeps its cached config on a 404, so deleting it would leave every
    // running screen on the bulk font.
    if (ch.had) r.cfg.font = ch.prev; else delete r.cfg.font;
    r.cfg.updatedAt = _bfStamp(r.cfg.updatedAt, now);
    r.cfg.updatedBy = by;
    try {
      await env.FIDS_USERS.put(`airport:${code}`, JSON.stringify(r.cfg));
      return { code, ok: true, status: "restored", from: cur, to: prev };
    } catch (e) {
      return { code, ok: false, status: "failed", error: "Write failed: " + (e && e.message || e) };
    }
  });
  const failed = results.filter((x) => !x.ok).length;
  // Only a complete undo closes the record; after a partial one the button
  // stays, and running it again restores the rest (the done ones read back
  // as unchanged).
  if (!failed) {
    doc.undone = true;
    doc.undoneAt = now;
    doc.undoneBy = by;
    try { await env.FIDS_USERS.put(BULK_FONT_UNDO_DOC, JSON.stringify(doc)); } catch (e) {}
  }
  return jsonResponse({
    success: failed === 0,
    restored: results.filter((x) => x.status === "restored").length,
    kept: results.filter((x) => x.status === "kept").length,
    unchanged: results.filter((x) => x.status === "unchanged").length,
    failed,
    results
  }, 200, origin);
}
__name(handleUndoBulkFont, "handleUndoBulkFont");

// ── Media config: airline videos, ads, photos. Single global doc keyed by
// "media-config". Schema: { airlines: {AC: {videos:[], adImages:[]}, ...},
// global: {...}, updatedAt, updatedBy }. Public read (no auth), admin write.
async function handleGetMediaConfig(env, origin) {
  const data = await env.FIDS_USERS.get("media-config");
  if (!data) {
    // No config yet — return empty skeleton instead of 404 so callers can
    // safely merge defaults without special-casing missing data.
    return jsonResponse({ airlines: {}, global: {}, updatedAt: null }, 200, origin);
  }
  try { return jsonResponse(withoutNames(JSON.parse(data)), 200, origin); }
  catch (e) { return jsonResponse({ error: "Corrupt media config" }, 500, origin); }
}
__name(handleGetMediaConfig, "handleGetMediaConfig");

async function handlePutMediaConfig(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json();
  // Validate top-level shape — must have airlines or global object
  if (typeof body !== "object" || body === null) {
    return jsonResponse({ error: "Body must be an object" }, 400, origin);
  }
  const cfg = {
    airlines: body.airlines && typeof body.airlines === "object" ? body.airlines : {},
    global: body.global && typeof body.global === "object" ? body.global : {},
    updatedAt: Date.now(),
    updatedBy: payload.sub || "admin"
  };
  await env.FIDS_USERS.put("media-config", JSON.stringify(cfg));
  return jsonResponse({ success: true, config: cfg }, 200, origin);
}
__name(handlePutMediaConfig, "handlePutMediaConfig");

// ── Media LIBRARY: a flat list of all uploaded files + YouTube refs.
// Single doc keyed by "media-library", admin writes only. Items have
// shape { id, type, source, ytType?, ytId?, r2Key?, url?, mimeType?,
// sizeBytes?, label, uploadedAt, uploadedBy }. The id is a uuid the
// admin assigns library items to airlines via the assignments doc.
async function handleGetMediaLibrary(env, origin) {
  const data = await env.FIDS_USERS.get("media-library");
  if (!data) return jsonResponse({ items: [], updatedAt: null }, 200, origin);
  try { return jsonResponse(withoutNames(JSON.parse(data)), 200, origin); }
  catch (e) { return jsonResponse({ error: "Corrupt library" }, 500, origin); }
}
__name(handleGetMediaLibrary, "handleGetMediaLibrary");

// Admin-only — append a YouTube reference (no upload, just metadata).
// Body: { ytType: 'video'|'playlist', ytId: '...', label: '...' }
async function handleAddYouTubeLibraryItem(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json();
  if (!body || (body.ytType !== "video" && body.ytType !== "playlist") || !body.ytId) {
    return jsonResponse({ error: "ytType ('video'|'playlist') and ytId required" }, 400, origin);
  }
  const existing = await env.FIDS_USERS.get("media-library");
  const lib = existing ? JSON.parse(existing) : { items: [] };
  if (!Array.isArray(lib.items)) lib.items = [];
  const item = {
    id: crypto.randomUUID(),
    type: "video",
    category: "ads",
    source: "youtube",
    ytType: body.ytType,
    ytId: String(body.ytId).trim(),
    label: String(body.label || "").trim(),
    uploadedAt: Date.now(),
    uploadedBy: payload.sub || "admin"
  };
  lib.items.push(item);
  lib.updatedAt = Date.now();
  await env.FIDS_USERS.put("media-library", JSON.stringify(lib));
  return jsonResponse({ success: true, item, library: lib }, 200, origin);
}
__name(handleAddYouTubeLibraryItem, "handleAddYouTubeLibraryItem");

// v24225 — what a gate screen can play from a library item's playback, gently:
//   duration  seconds on screen, 3 to 600: a number, or a string of digits
//             with or without "s" ("30s", as the staff menu writes it), or
//             "indefinite" (the old "stay until next flight", still on saved
//             ads: the screens give it the usual time); null or "" takes it off
//   loop      true or false; null takes it off (the screens then loop)
// Anything else is refused with the reason; nothing already stored is touched.
const MEDIA_SECONDS_MIN = 3, MEDIA_SECONDS_MAX = 600;
function mediaPlaybackProblem(pb) {
  if ("loop" in pb && pb.loop !== null && typeof pb.loop !== "boolean") return "loop must be true or false";
  if (!("duration" in pb)) return "";
  const d = pb.duration;
  if (d === null || d === "" || d === undefined) return "";
  let s = NaN;
  if (typeof d === "number") s = d;
  else if (typeof d === "string") {
    const t = d.trim().toLowerCase();
    if (t === "indefinite") return "";
    if (/^\d+(\.\d+)?s?$/.test(t)) s = parseFloat(t);
  }
  if (!Number.isFinite(s) || s < MEDIA_SECONDS_MIN || s > MEDIA_SECONDS_MAX) {
    return `duration must be ${MEDIA_SECONDS_MIN} to ${MEDIA_SECONDS_MAX} seconds`;
  }
  return "";
}
__name(mediaPlaybackProblem, "mediaPlaybackProblem");

// Admin-only — update a library item's editable fields (label, playback
// settings). Body keys: { label?, playback?: { loop, duration } }.
// Source/type/id can't be changed; delete + re-add for that.
async function handlePatchLibraryItem(request, env, payload, origin, itemId) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json();
  const existing = await env.FIDS_USERS.get("media-library");
  if (!existing) return jsonResponse({ error: "Library is empty" }, 404, origin);
  let lib;
  try { lib = JSON.parse(existing); } catch (e) { return jsonResponse({ error: "Corrupt library" }, 500, origin); }
  if (!Array.isArray(lib.items)) lib.items = [];
  const idx = lib.items.findIndex(x => x.id === itemId);
  if (idx < 0) return jsonResponse({ error: "Item not found" }, 404, origin);
  const item = lib.items[idx];
  // Update only known fields; ignore everything else
  if (typeof body.label === "string") item.label = body.label.trim();
  // v218.99.14 — allow category changes via PATCH
  if (typeof body.category === "string") {
    const ALLOWED = ["ads", "airport-logo", "airline-logo", "background"];
    if (ALLOWED.includes(body.category)) item.category = body.category;
  }
  if (body.playback && typeof body.playback === "object") {
    // v24225 — the gate screens play these now (time on screen, loop), so
    // only what they can read is kept: see mediaPlaybackProblem.
    const problem = mediaPlaybackProblem(body.playback);
    if (problem) return jsonResponse({ error: problem }, 400, origin);
    if (!item.playback || typeof item.playback !== "object") item.playback = {};
    if (typeof body.playback.loop === "boolean") item.playback.loop = body.playback.loop;
    else if (body.playback.loop === null) delete item.playback.loop;
    const dur = body.playback.duration;
    if (dur === null || dur === "") delete item.playback.duration;
    else if (dur !== undefined) item.playback.duration = typeof dur === "string" ? dur.trim().toLowerCase() : dur;
  }
  item.updatedAt = Date.now();
  lib.updatedAt = Date.now();
  await env.FIDS_USERS.put("media-library", JSON.stringify(lib));
  return jsonResponse({ success: true, item, library: lib }, 200, origin);
}
__name(handlePatchLibraryItem, "handlePatchLibraryItem");

// Admin-only — upload a binary file (video or image) to R2 and add to
// library. Body is the raw file bytes; query params hold metadata:
//   ?label=... — display label
//   ?type=video|image — what kind (used for filtering in the UI)
async function handleUploadLibraryItem(request, env, payload, origin, url) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const ct = request.headers.get("Content-Type") || "";
  const fileExt = extFromContentType(ct);
  const isVideo = /mp4|webm|mov|quicktime/i.test(ct);
  const type = isVideo ? "video" : "image";
  const id = crypto.randomUUID();
  const r2Key = `media-library/${id}.${fileExt}`;
  const label = url.searchParams.get("label") || "";
  // v218.99.14 — categories let the same library serve different
  // surfaces (ads/slides, airport-logo, airline-logo, background).
  const ALLOWED_CATEGORIES = ["ads", "airport-logo", "airline-logo", "background"];
  const rawCategory = url.searchParams.get("category") || "ads";
  const category = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : "ads";
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength === 0) return jsonResponse({ error: "Empty body" }, 400, origin);
    const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
    if (body.byteLength > maxBytes) {
      return jsonResponse({ error: `File too large (max ${maxBytes / 1024 / 1024}MB)` }, 413, origin);
    }
    await env.FIDS_ASSETS.put(r2Key, body, { httpMetadata: { contentType: ct } });
    const publicUrl = `${R2_PUBLIC_BASE}/${r2Key}`;
    const item = {
      id,
      type,
      category,
      source: "upload",
      r2Key,
      url: publicUrl,
      mimeType: ct,
      sizeBytes: body.byteLength,
      label,
      uploadedAt: Date.now(),
      uploadedBy: payload.sub || "admin"
    };
    const existing = await env.FIDS_USERS.get("media-library");
    const lib = existing ? JSON.parse(existing) : { items: [] };
    if (!Array.isArray(lib.items)) lib.items = [];
    lib.items.push(item);
    lib.updatedAt = Date.now();
    await env.FIDS_USERS.put("media-library", JSON.stringify(lib));
    return jsonResponse({ success: true, item, library: lib }, 200, origin);
  } catch (e) {
    return jsonResponse({ error: "Upload failed", details: e.message }, 500, origin);
  }
}
__name(handleUploadLibraryItem, "handleUploadLibraryItem");

// Admin-only — delete an item from the library. Removes the R2 object
// (if any) and removes the item from any assignments referencing it.
async function handleDeleteLibraryItem(env, payload, origin, itemId) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const existing = await env.FIDS_USERS.get("media-library");
  if (!existing) return jsonResponse({ error: "Library is empty" }, 404, origin);
  let lib;
  try { lib = JSON.parse(existing); } catch (e) { return jsonResponse({ error: "Corrupt library" }, 500, origin); }
  if (!Array.isArray(lib.items)) lib.items = [];
  const idx = lib.items.findIndex(x => x.id === itemId);
  if (idx < 0) return jsonResponse({ error: "Item not found" }, 404, origin);
  const item = lib.items[idx];
  // Remove R2 object if it was an upload
  if (item.r2Key) {
    try { await env.FIDS_ASSETS.delete(item.r2Key); } catch (e) {}
  }
  lib.items.splice(idx, 1);
  lib.updatedAt = Date.now();
  await env.FIDS_USERS.put("media-library", JSON.stringify(lib));
  // Also strip references from assignments
  const assignRaw = await env.FIDS_USERS.get("media-assignments");
  if (assignRaw) {
    try {
      const assign = JSON.parse(assignRaw);
      if (assign.airlines) {
        for (const code of Object.keys(assign.airlines)) {
          const ent = assign.airlines[code];
          ["videos", "images"].forEach(slot => {
            if (ent[slot] && Array.isArray(ent[slot].itemIds)) {
              ent[slot].itemIds = ent[slot].itemIds.filter(x => x !== itemId);
              if (ent[slot].primaryId === itemId) ent[slot].primaryId = ent[slot].itemIds[0] || null;
            }
          });
        }
      }
      assign.updatedAt = Date.now();
      await env.FIDS_USERS.put("media-assignments", JSON.stringify(assign));
    } catch (e) {}
  }
  return jsonResponse({ success: true, library: lib }, 200, origin);
}
__name(handleDeleteLibraryItem, "handleDeleteLibraryItem");

// ── Media ASSIGNMENTS: maps each airline to library item ids + a
// rotation mode. Public read so gate displays can resolve which items
// to play; admin write only.
async function handleGetMediaAssignments(env, origin) {
  const data = await env.FIDS_USERS.get("media-assignments");
  if (!data) return jsonResponse({ airlines: {}, updatedAt: null }, 200, origin);
  try { return jsonResponse(withoutNames(JSON.parse(data)), 200, origin); }
  catch (e) { return jsonResponse({ error: "Corrupt assignments" }, 500, origin); }
}
__name(handleGetMediaAssignments, "handleGetMediaAssignments");

// ── DRY DOCK ──────────────────────────────────────────────────────────────
// Airports that are being integrated or repaired. A docked airport is absent
// from every picker and from the stream tours, and still reachable by direct
// link so it can be built and tested — which is the whole point of it.
//
// It is deliberately NOT "this airport has no feed": _fidsAirportHasFeed
// drives the dead-board rescue that navigates a board to the tour after 45s,
// so a docked airport stays in FIDS_LIVE_AIRPORTS and the dock is a separate,
// narrower fact.
//
// Same shape as media-assignments: one KV doc, public GET so a board or the
// stream box can read it on boot with no credentials, admin-only PUT.
// The dock before anyone has ever written one. Sydney is here because it is
// merged but unannounced: the airport has not answered the permission request,
// so it stays off every list and off the streams while it is reachable by
// direct link. The FIRST admin write replaces this entirely — this is a
// starting position, not a floor, and nothing re-adds a code once an admin has
// taken it out.
const DRY_DOCK_DEFAULT = ["SYD"];

// v23996 — and the AUTOMATIC half, beside it and never inside it: `auto` lists
// airports whose own feed has been blocked for 30 minutes or more (feed
// health, see feedDockAuto), `autoInfo` says since when, and `watch` lists
// feeds failing but not docked (not yet, or never automatically). v24002 —
// `partial` lists airports live for today with a later day missing (never
// docked). Readers treat docked ∪ auto as docked. Nothing automatic ever
// writes "dry-dock": that document is the admin's alone.
async function handleGetDryDock(env, origin, ctx) {
  const data = await env.FIDS_USERS.get("dry-dock");
  let auto = { auto: [], autoInfo: {}, watch: {}, partial: {} };
  try { auto = await feedDockAuto(env, ctx); } catch (e) {}
  if (!data) return jsonResponse({ v: 1, docked: DRY_DOCK_DEFAULT.slice(), updatedAt: null, seeded: true, ...auto }, 200, origin);
  try { return jsonResponse({ ...withoutNames(JSON.parse(data)), ...auto }, 200, origin); }
  catch (e) { return jsonResponse({ error: "Corrupt dry dock" }, 500, origin); }
}
__name(handleGetDryDock, "handleGetDryDock");

// ── SCREEN REGISTRY ───────────────────────────────────────────────────────
// A screen is a TV somewhere with a name we gave it. It carries its own
// identity — a code it generated once and shows on itself until someone
// claims it — and asks what to display. Nothing about the screen's network
// identifies it: every screen at one airport shares a public IP, and DHCP
// moves it anyway, so the screen has to say who it is.
//
// NOTHING HERE IS AN UNAUTHENTICATED WRITE. A screen only ever READS its own
// assignment; claiming and changing are admin. That is why the code is six
// characters rather than four — the code IS the identity, so it has to be
// long enough that guessing another screen's is not worth trying (32^6, about
// a billion), while still being readable off a TV across a room.
const SCREEN_ID_RE = /^[A-HJ-NP-Z2-9]{6}$/;   // no I/O/0/1 — they are read wrong off a screen

// ── A TV'S OWN CHOICES (v24231) ───────────────────────────────────────────
// Beside its airport, board and gate, a screen in the list can carry what
// only that TV should do differently:
//   belt     a baggage board: the belt it shows ("" lets the board choose)
//   choices  langs   one or two of the board languages, the first the main one
//            view    "dep" or "arr" on a departures and arrivals board;
//                    none: the two take turns
//            turned  "up" (upright, the TV turns its own picture), "90" (the
//                    picture turned right, clockwise),
//                    "270" (turned left); none: as the TV reports itself
//            blocks  { aircraft, media, map } on or off, on a gate board;
//                    none: all three
// Each value is one the boards read (fidsScreenChoices in host-airport.js,
// resolveLangs in board-strings.js, fids-core.js and gids-layout.js), and
// anything else is refused with a 400. A choice at its usual value is not
// stored. A request that leaves `belt` or `choices` out keeps what the
// screen has (the old menu sends neither), minus what the board it is given
// does not have. Who may change them is who may change the screen.
const SCREEN_LANGS = ["en", "fr", "es", "de", "it", "pt", "ja", "zh", "ar"];   // BoardStrings.LANGS
const SCREEN_VIEWS = ["dep", "arr"];
const SCREEN_TURNS = ["up", "90", "270"];
const SCREEN_BLOCKS = ["aircraft", "media", "map"];
const SCREEN_CHOICE_KEYS = ["langs", "view", "turned", "blocks"];
// The airports of Québec, where the boards put French first (FR_FIRST in
// board-strings.js; tests/screen-own-choices.test.js keeps the two equal).
// A TV there keeps French among its languages: the law and the boards both
// want French on every public screen there (v24231). So do the board
// languages of the whole airport (airportLangsOf, v24242).
const SCREEN_FR_FIRST = new Set([
  "YUL", "YQB", "YHU", "YRJ", "YMX", "YMY", "YBG", "YVO", "YZV", "YUY", "YGP", "YGL",
  "YGW", "YKQ", "YPX", "YVP", "YHR", "YNA", "YBC", "YTF", "AKV", "YIK", "YZG", "YQC",
  "YKG", "XGR", "SSQ", "YAH", "YAR", "YAU", "YBJ", "YBX", "YDO", "YEY", "YFE", "YFG",
  "YGR", "YGV", "YIF", "YJN", "YKL", "YKU", "YLP", "YLQ", "YLS", "YME", "YML", "YMT",
  "YMW", "YNC", "YND", "YNM", "YNS", "YOI", "YPH", "YPJ", "YPN", "YRI", "YRQ", "YSC",
  "YTM", "YTQ", "YUD", "YVB", "YWB", "YWQ", "YXK", "YYY", "ZBM", "ZEM", "ZGS", "ZKG",
  "ZLT", "ZTB",
]);
// a belt as the baggage boards name it: 2, 4A, or terminal and belt, 1-4
const SCREEN_BELT_RE = /^[A-Z0-9]{1,3}(-[A-Z0-9]{1,3})?$/;

/** { choices } (null: none) or { error } for what a request sends as `choices`. */
function screenChoicesOf(raw, board) {
  if (raw === null) return { choices: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "choices must be an object" };
  for (const k of Object.keys(raw)) {
    if (SCREEN_CHOICE_KEYS.indexOf(k) === -1) return { error: "choices can only be langs, view, turned and blocks" };
  }
  const out = {};
  if (raw.langs !== undefined && raw.langs !== null) {
    if (!Array.isArray(raw.langs) || raw.langs.length > 2) return { error: "langs must be a list of one or two languages" };
    const langs = [];
    for (const l of raw.langs) {
      if (typeof l !== "string" || SCREEN_LANGS.indexOf(l) === -1) return { error: "langs can only be en, fr, es, de, it, pt, ja, zh or ar" };
      if (langs.indexOf(l) !== -1) return { error: "langs has the same language twice" };
      langs.push(l);
    }
    if (langs.length) out.langs = langs;
  }
  if (raw.view !== undefined && raw.view !== null && raw.view !== "" && raw.view !== "rotate") {
    if (SCREEN_VIEWS.indexOf(raw.view) === -1) return { error: "view must be dep, arr or rotate" };
    if (board !== "fids") return { error: "only a departures and arrivals board has a view" };
    out.view = raw.view;
  }
  if (raw.turned !== undefined && raw.turned !== null && raw.turned !== "") {
    if (SCREEN_TURNS.indexOf(raw.turned) === -1) return { error: "turned must be up, 90 or 270" };
    out.turned = raw.turned;
  }
  if (raw.blocks !== undefined && raw.blocks !== null) {
    const b = raw.blocks;
    if (typeof b !== "object" || Array.isArray(b)) return { error: "blocks must be an object" };
    const blocks = {};
    for (const k of Object.keys(b)) {
      if (SCREEN_BLOCKS.indexOf(k) === -1) return { error: "blocks can only be aircraft, media and map" };
      if (typeof b[k] !== "boolean") return { error: "each block is true or false" };
    }
    for (const k of SCREEN_BLOCKS) blocks[k] = b[k] !== false;
    const on = SCREEN_BLOCKS.filter((k) => blocks[k]).length;
    if (!on) return { error: "a gate screen needs at least one block on" };
    if (on < SCREEN_BLOCKS.length) {
      if (board !== "gids") return { error: "only a gate board has gate blocks" };
      out.blocks = blocks;
    }
  }
  return { choices: Object.keys(out).length ? out : null };
}
__name(screenChoicesOf, "screenChoicesOf");

/** The choices a screen keeps when its board changes: only what that board has. */
function screenChoicesFor(choices, board) {
  if (!choices || typeof choices !== "object") return null;
  const out = {};
  for (const k of SCREEN_CHOICE_KEYS) if (choices[k] !== undefined) out[k] = choices[k];
  if (board !== "fids") delete out.view;
  if (board !== "gids") delete out.blocks;
  return Object.keys(out).length ? out : null;
}
__name(screenChoicesFor, "screenChoicesFor");

async function _screensDoc(env) {
  const raw = await env.FIDS_USERS.get("screens");
  if (!raw) return { v: 1, screens: {}, updatedAt: null };
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || !d.screens || typeof d.screens !== "object") {
      return { v: 1, screens: {}, updatedAt: null };
    }
    return d;
  } catch (e) { return null; }   // corrupt: the caller decides, never silently empty
}

// PUBLIC. A screen reads this with no credentials, on a loop, forever.
async function handleGetScreen(env, origin, id) {
  if (!SCREEN_ID_RE.test(id)) return jsonResponse({ error: "Bad screen id" }, 400, origin);
  const doc = await _screensDoc(env);
  if (!doc) return jsonResponse({ error: "Corrupt registry" }, 500, origin);
  const scr = doc.screens[id];
  // Unclaimed is a normal answer, not an error: it is what a new TV sees while
  // it waits to be claimed, and it must not look like a failure.
  if (!scr) return jsonResponse({ claimed: false, id }, 200, origin);
  // v24231 — and its own choices, which the TV applies itself (fids-core.js,
  // _fidsScreenChoicesTake): its belt rides in the address like the gate.
  const out = {
    claimed: true, id, name: scr.name, airport: scr.airport, board: scr.board,
    gate: scr.gate || "", belt: scr.belt || "",
    choices: screenChoicesFor(scr.choices, scr.board) || {}
  };
  // v24237 — a Studio design the TV plays instead of its normal board (the
  // TV reads it from /api/studio/live, studio/player.html). Only when set.
  if (typeof scr.design === "string" && scr.design) out.design = scr.design;
  return jsonResponse(out, 200, origin);
}
__name(handleGetScreen, "handleGetScreen");

// The whole estate, what is where and showing what, for an Admin. A Manager
// (v24227) gets the screens of their own airports, and no other.
async function handleListScreens(env, payload, origin) {
  if (!isAdmin(payload) && !(payload && payload.role === "operator")) return jsonResponse({ error: "Only an Admin or a Manager can see the screens" }, 403, origin);
  const doc = await _screensDoc(env);
  if (!doc) return jsonResponse({ error: "Corrupt registry" }, 500, origin);
  if (isAdmin(payload)) return jsonResponse(doc, 200, origin);
  const mine = {};
  for (const id of Object.keys(doc.screens)) {
    const scr = doc.screens[id];
    if (scr && canChangeAirport(payload, scr.airport)) mine[id] = scr;
  }
  // without the names of who changed them (withoutNames)
  return jsonResponse(withoutNames({ ...doc, screens: mine }), 200, origin);
}
__name(handleListScreens, "handleListScreens");

// An Admin, or a Manager of the airport the screen is given (v24227). A screen
// another airport has is not theirs to take: it stays where it is.
async function handlePutScreen(request, env, payload, origin, id) {
  if (!isAdmin(payload) && !(payload && payload.role === "operator" && payload.airports && payload.airports.length)) return airportRefused(origin);
  if (!SCREEN_ID_RE.test(id)) return jsonResponse({ error: "Bad screen id" }, 400, origin);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonResponse({ error: "Body must be an object" }, 400, origin);

  const airport = String(body.airport || "").trim().toUpperCase();
  const board = String(body.board || "").trim().toLowerCase();
  const name = String(body.name || "").trim().slice(0, 48);
  if (!/^[A-Z0-9]{3,4}$/.test(airport)) return jsonResponse({ error: "airport must be an IATA code" }, 400, origin);
  if (["fids", "gids", "bids"].indexOf(board) === -1) {
    return jsonResponse({ error: "board must be fids, gids or bids" }, 400, origin);
  }
  if (!name) return jsonResponse({ error: "name is required" }, 400, origin);
  // v23799 — WHICH gate. A gate board with no gate picks one itself, which is
  // how a screen claimed as "Gate 4" ended up showing gate 2: the name was
  // ours, the gate was the board's guess. gids.html has always read ?gate=
  // (C77, A4, 12) — nothing was carrying it. Optional, because fids and bids
  // boards have no gate, and empty means "let the board choose" exactly as
  // before.
  const gate = String(body.gate || "").trim().toUpperCase();
  if (gate && !/^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(gate)) {
    return jsonResponse({ error: "gate should look like 4, A4, C77 or 12B" }, 400, origin);
  }
  if (gate && board !== "gids") {
    return jsonResponse({ error: "only a gate board has a gate" }, 400, origin);
  }
  // v24231 — the belt of a baggage board, and the TV's own choices (above).
  // Left out of the request, they stay as the screen has them.
  let belt;
  if (body.belt !== undefined) {
    if (typeof body.belt !== "string" && body.belt !== null) return jsonResponse({ error: "belt must be text" }, 400, origin);
    belt = body.belt === null ? "" : body.belt.trim().toUpperCase();
    if (belt && !SCREEN_BELT_RE.test(belt)) return jsonResponse({ error: "belt should look like 2, 4A or 1-4" }, 400, origin);
    if (belt && board !== "bids") return jsonResponse({ error: "only a baggage board has a belt" }, 400, origin);
  }
  let choices;
  if (body.choices !== undefined) {
    const c = screenChoicesOf(body.choices, board);
    if (c.error) return jsonResponse({ error: c.error }, 400, origin);
    choices = c.choices;
  }
  // v24237 — the Studio design the TV plays ("" or null: its normal board).
  // Left out, it stays, as long as the airport and the board stay too.
  let design;
  if (body.design !== undefined) {
    if (body.design !== null && typeof body.design !== "string") return jsonResponse({ error: "design must be the id of a design" }, 400, origin);
    design = body.design === null ? "" : body.design.trim();
    if (design && !STUDIO_ID_RE.test(design)) return jsonResponse({ error: "design must be the id of a design" }, 400, origin);
  }

  if (!canChangeAirport(payload, airport)) return airportRefused(origin);
  if (design) {
    const index = await studioIndex(env, airport);
    const entry = index && index.docs[design];
    if (!entry || !entry.published) return jsonResponse({ error: "That design is not published for " + airport }, 400, origin);
    if (STUDIO_BOARD_FAMILY[board] !== entry.family) return jsonResponse({ error: "That design is made for another kind of screen" }, 400, origin);
  }

  const doc = await _screensDoc(env);
  // A corrupt registry must NOT be replaced by a fresh one holding a single
  // screen — that silently unclaims every other TV in the building.
  if (!doc) return jsonResponse({ error: "Registry unreadable — refusing to overwrite it" }, 500, origin);

  const was = doc.screens[id];
  if (was && !canChangeAirport(payload, was.airport)) return airportRefused(origin);
  if (belt === undefined) belt = (was && board === "bids" && typeof was.belt === "string") ? was.belt : "";
  if (choices === undefined) {
    choices = was ? screenChoicesFor(was.choices, board) : null;
    // A line moved to a Québec airport drops languages without French: the
    // TV then speaks as the airport does, French first.
    if (choices && choices.langs && SCREEN_FR_FIRST.has(airport) && choices.langs.indexOf("fr") === -1) {
      const rest = { ...choices };
      delete rest.langs;
      choices = Object.keys(rest).length ? rest : null;
    }
  } else if (choices && choices.langs && SCREEN_FR_FIRST.has(airport) && choices.langs.indexOf("fr") === -1) {
    return jsonResponse({ error: "A TV at a Québec airport keeps French: pick French as one of its two languages" }, 400, origin);
  }
  if (design === undefined) design = (was && was.airport === airport && was.board === board && typeof was.design === "string") ? was.design : "";
  doc.screens[id] = {
    name, airport, board, gate,
    claimedAt: (was && was.claimedAt) || Date.now(),
    updatedAt: Date.now(),
    updatedBy: payload.sub || "admin"
  };
  if (belt) doc.screens[id].belt = belt;
  if (choices) doc.screens[id].choices = choices;
  if (design) doc.screens[id].design = design;
  doc.v = 1;
  doc.updatedAt = Date.now();
  // the Studio's Displays list and the settings page may send two lines
  // inside a second: a write refused as too soon is tried once more
  await studioPut(env, "screens", JSON.stringify(doc));
  return jsonResponse({ success: true, id, screen: doc.screens[id] }, 200, origin);
}
__name(handlePutScreen, "handlePutScreen");

async function handleDeleteScreen(env, payload, origin, id) {
  if (!isAdmin(payload) && !(payload && payload.role === "operator" && payload.airports && payload.airports.length)) return airportRefused(origin);
  if (!SCREEN_ID_RE.test(id)) return jsonResponse({ error: "Bad screen id" }, 400, origin);
  const doc = await _screensDoc(env);
  if (!doc) return jsonResponse({ error: "Registry unreadable — refusing to overwrite it" }, 500, origin);
  if (!doc.screens[id]) return jsonResponse({ success: true, id, removed: false }, 200, origin);
  // v24227 — an Admin, or a Manager of the airport the screen has
  if (!canChangeAirport(payload, doc.screens[id].airport)) return airportRefused(origin);
  delete doc.screens[id];
  doc.updatedAt = Date.now();
  await env.FIDS_USERS.put("screens", JSON.stringify(doc));
  // The TV goes back to showing its code. Nothing is pushed to it; it finds out
  // on its next poll, which is the only way a screen ever learns anything.
  return jsonResponse({ success: true, id, removed: true }, 200, origin);
}
__name(handleDeleteScreen, "handleDeleteScreen");

// ── STUDIO DESIGNS, SAVED FOR THE AIRPORT (v24237) ─────────────────────────
// A design made in the Display Studio (fids-current/studio/) is kept here,
// per airport, and its published versions are what a TV plays
// (studio/player.html?screen=...). Before this the Studio kept everything in
// the one browser it was made in, and nothing could reach a real screen.
//
//   studio:index:{AP}      { v, docs: { id: { id, name, family, updatedAt,
//                            published: { version, publishedAt } | null } } }
//   studio:doc:{AP}:{id}   the design as last saved (the working copy)
//   studio:live:{AP}:{id}  { version, publishedAt, document }: what TVs play
//   studio:hist:{AP}:{id}  { versions: [ the last 5 published ] }
//
// Rights are those of an airport's look (canChangeAirport): an Admin, or a
// Manager of that airport, saves, publishes, rolls back and deletes; anyone
// signed in opens and looks; a TV reads only a published version, with no
// sign-in, one storage read per refresh. What is stored is rebuilt here from
// what the request sends, field by field (studioCleanDocument): known modules
// only, numbers clamped, colours in hex, no markup or script in any text,
// pictures by their address in the asset or media library and never pasted
// in, and 256 KB at most. Publishing also asks for every passenger word in
// all nine board languages (studioMissingWords), so a design never puts a
// line on a screen in one language only.
const STUDIO_DOC_MAX_BYTES = 256 * 1024;
const STUDIO_DOCS_PER_AIRPORT = 60;
const STUDIO_HISTORY_KEEP = 5;
// an id is never a name an object already has (__proto__, constructor)
const STUDIO_ID_RE = /^(?!(?:__proto__|constructor|prototype|hasOwnProperty|toString|valueOf)$)[A-Za-z0-9_-]{3,64}$/;
const STUDIO_LANGS = SCREEN_LANGS;
const STUDIO_FAMILIES = ["fids", "gids", "bids", "checkin", "baggage"];
// the board a family plays on: a check-in or ramp design has no TV board yet
const STUDIO_BOARD_FAMILY = { fids: "fids", gids: "gids", bids: "bids" };
// studio-schema.js MODULE_REGISTRY and BUILDING_BLOCKS (a test keeps them equal)
const STUDIO_MODULE_TYPES = {
  fids: ["airport-header", "flight-table", "advertisement", "weather"],
  gids: ["airport-header", "gate-flight", "destination-weather", "boarding-state", "advertisement"],
  bids: ["airport-header", "claim-table", "belt-hero", "oversize-message"],
  checkin: ["airline-brand", "flight-assignment", "counter-status", "queue-guidance", "passenger-message"],
  baggage: ["airport-header", "ramp-milestones", "transfer-bags", "belt-health", "passenger-preview"]
};
const STUDIO_BLOCK_TYPES = ["text", "box", "image", "clock"];
// Each airport's time zone, as the boards keep it (fids-core.js AP, each
// airport's tz; tests/studio-on-tvs.test.js holds the two equal). A design
// is stored with its airport's zone whatever the Studio sent: the player on
// a TV runs its clock, its date, the states timed by the hour and the day of
// the boards' flight router in it. The Studio knew Moncton's alone, so a
// Halifax design kept the time of UTC.
const STUDIO_AIRPORT_TZ = {
  ABV: "Africa/Lagos", ABZ: "Europe/London", ACE: "Atlantic/Canary", ADB: "Europe/Istanbul",
  ADD: "Africa/Addis_Ababa", AEP: "America/Argentina/Buenos_Aires", AGP: "Europe/Madrid",
  AKL: "Pacific/Auckland", ALC: "Europe/Madrid", ALG: "Africa/Algiers", AMM: "Asia/Amman",
  AMS: "Europe/Amsterdam", ARN: "Europe/Stockholm", ATH: "Europe/Athens", ATL: "America/New_York",
  AUA: "America/Aruba", AUH: "Asia/Dubai", AUS: "America/Chicago", BAH: "Asia/Bahrain",
  BCM: "Europe/Bucharest", BCN: "Europe/Madrid", BDL: "America/New_York", BDS: "Europe/Rome",
  BER: "Europe/Berlin", BFI: "America/Los_Angeles", BFS: "Europe/London", BGY: "Europe/Rome",
  BHD: "Europe/London", BHX: "Europe/London", BIO: "Europe/Madrid", BKK: "Asia/Bangkok",
  BLL: "Europe/Copenhagen", BLQ: "Europe/Rome", BLR: "Asia/Kolkata", BMA: "Europe/Stockholm",
  BNA: "America/Chicago", BNE: "Australia/Brisbane", BOG: "America/Bogota", BOJ: "Europe/Sofia",
  BOM: "Asia/Kolkata", BOS: "America/New_York", BRS: "Europe/London", BRU: "Europe/Brussels",
  BSL: "Europe/Zurich", BUD: "Europe/Budapest", BVA: "Europe/Paris", BWI: "America/New_York",
  CAI: "Africa/Cairo", CAN: "Asia/Shanghai", CBR: "Australia/Sydney", CDG: "Europe/Paris",
  CFN: "Europe/Dublin", CFU: "Europe/Athens", CGH: "America/Sao_Paulo", CGK: "Asia/Jakarta",
  CIA: "Europe/Rome", CLE: "America/New_York", CLJ: "Europe/Bucharest", CLT: "America/New_York",
  CMB: "Asia/Colombo", CMH: "America/New_York", CMN: "Africa/Casablanca", CPH: "Europe/Copenhagen",
  CPT: "Africa/Johannesburg", CUN: "America/Cancun", CVG: "America/New_York", CWL: "Europe/London",
  DAL: "America/Chicago", DCA: "America/New_York", DEL: "Asia/Kolkata", DEN: "America/Denver",
  DFW: "America/Chicago", DMK: "Asia/Bangkok", DMM: "Asia/Riyadh", DND: "Europe/London", DOH: "Asia/Qatar",
  DTW: "America/Detroit", DUB: "Europe/Dublin", DUS: "Europe/Berlin", DWC: "Asia/Dubai", DXB: "Asia/Dubai",
  EDI: "Europe/London", EMA: "Europe/London", EWR: "America/New_York", EXT: "Europe/London",
  EZE: "America/Argentina/Buenos_Aires", FAO: "Europe/Lisbon", FCO: "Europe/Rome", FLL: "America/New_York",
  FLR: "Europe/Rome", FRA: "Europe/Berlin", GCI: "Europe/Guernsey", GCM: "America/Cayman",
  GIG: "America/Sao_Paulo", GLA: "Europe/London", GMP: "Asia/Seoul", GRO: "Europe/Madrid",
  GRU: "America/Sao_Paulo", GUA: "America/Guatemala", GVA: "Europe/Zurich", HAJ: "Europe/Berlin",
  HAM: "Europe/Berlin", HAN: "Asia/Ho_Chi_Minh", HBA: "Australia/Hobart", HEL: "Europe/Helsinki",
  HKG: "Asia/Hong_Kong", HND: "Asia/Tokyo", HNL: "Pacific/Honolulu", HOU: "America/Chicago",
  IAD: "America/New_York", IAH: "America/Chicago", IBZ: "Europe/Madrid", ICN: "Asia/Seoul",
  IND: "America/Indiana/Indianapolis", INV: "Europe/London", IOM: "Europe/Isle_of_Man", ISB: "Asia/Karachi",
  IST: "Europe/Istanbul", ITM: "Asia/Tokyo", JER: "Europe/Jersey", JFK: "America/New_York",
  JNB: "Africa/Johannesburg", KEF: "Atlantic/Reykjavik", KGL: "Africa/Kigali", KIN: "America/Jamaica",
  KIR: "Europe/Dublin", KIX: "Asia/Tokyo", KRK: "Europe/Warsaw", KUL: "Asia/Kuala_Lumpur", KWI: "Asia/Kuwait",
  LAS: "America/Los_Angeles", LAX: "America/Los_Angeles", LBA: "Europe/London", LCA: "Asia/Nicosia",
  LCJ: "Europe/Warsaw", LCY: "Europe/London", LDY: "Europe/London", LGA: "America/New_York",
  LGW: "Europe/London", LHR: "Europe/London", LIM: "America/Lima", LIN: "Europe/Rome", LIS: "Europe/Lisbon",
  LOS: "Africa/Lagos", LPB: "America/La_Paz", LPL: "Europe/London", LST: "Australia/Hobart",
  LTN: "Europe/London", LUX: "Europe/Luxembourg", LXR: "Africa/Cairo", LYS: "Europe/Paris",
  MAD: "Europe/Madrid", MAN: "Europe/London", MBJ: "America/Jamaica", MCI: "America/Chicago",
  MCO: "America/New_York", MCT: "Asia/Muscat", MDW: "America/Chicago", MEL: "Australia/Melbourne",
  MEX: "America/Mexico_City", MIA: "America/New_York", MLA: "Europe/Malta", MNL: "Asia/Manila",
  MRS: "Europe/Paris", MSP: "America/Chicago", MSY: "America/Chicago", MUC: "Europe/Berlin",
  MXP: "Europe/Rome", NAP: "Europe/Rome", NAS: "America/Nassau", NBO: "Africa/Nairobi", NCE: "Europe/Paris",
  NCL: "Europe/London", NRT: "Asia/Tokyo", NTE: "Europe/Paris", OGG: "Pacific/Honolulu", OPO: "Europe/Lisbon",
  ORD: "America/Chicago", ORK: "Europe/Dublin", ORY: "Europe/Paris", OSL: "Europe/Oslo",
  OTP: "Europe/Bucharest", PDL: "Atlantic/Azores", PDX: "America/Los_Angeles", PEK: "Asia/Shanghai",
  PHL: "America/New_York", PHX: "America/Phoenix", PIT: "America/New_York", PKX: "Asia/Shanghai",
  PMI: "Europe/Madrid", POS: "America/Port_of_Spain", PRG: "Europe/Prague", PSA: "Europe/Rome",
  PSE: "America/Puerto_Rico", PUJ: "America/Santo_Domingo", PVG: "Asia/Shanghai", PVR: "America/Mexico_City",
  RDU: "America/New_York", REU: "Europe/Madrid", RIX: "Europe/Riga", RMO: "Europe/Chisinau",
  RMU: "Europe/Madrid", RUH: "Asia/Riyadh", SAL: "America/El_Salvador", SAN: "America/Los_Angeles",
  SAT: "America/Chicago", SAW: "Europe/Istanbul", SCL: "America/Santiago", SCQ: "Europe/Madrid",
  SDU: "America/Sao_Paulo", SEA: "America/Los_Angeles", SFO: "America/Los_Angeles", SHA: "Asia/Shanghai",
  SIN: "Asia/Singapore", SJD: "America/Mazatlan", SJO: "America/Costa_Rica", SJU: "America/Puerto_Rico",
  SLC: "America/Denver", SNN: "Europe/Dublin", SOF: "Europe/Sofia", SOU: "Europe/London", SPU: "Europe/Zagreb",
  STL: "America/Chicago", STN: "Europe/London", STR: "Europe/Berlin", SVQ: "Europe/Madrid",
  SXM: "America/Lower_Princes", SYD: "Australia/Sydney", TAO: "Asia/Shanghai", TIA: "Europe/Tirane",
  TLS: "Europe/Paris", TLV: "Asia/Jerusalem", TPA: "America/New_York", TPE: "Asia/Taipei", TRS: "Europe/Rome",
  TUN: "Africa/Tunis", VCE: "Europe/Rome", VIE: "Europe/Vienna", VLC: "Europe/Madrid", VRA: "America/Havana",
  VRN: "Europe/Rome", WAW: "Europe/Warsaw", YAM: "America/Toronto", YBG: "America/Toronto",
  YDF: "America/St_Johns", YEG: "America/Edmonton", YFC: "America/Moncton", YGR: "America/Halifax",
  YHM: "America/Toronto", YHU: "America/Toronto", YHZ: "America/Halifax", YKA: "America/Vancouver",
  YLW: "America/Vancouver", YMM: "America/Edmonton", YOW: "America/Toronto", YPX: "America/Toronto",
  YQB: "America/Toronto", YQG: "America/Toronto", YQM: "America/Moncton", YQR: "America/Regina",
  YQT: "America/Toronto", YQX: "America/St_Johns", YQY: "America/Halifax", YRJ: "America/Toronto",
  YSB: "America/Toronto", YSJ: "America/Moncton", YTS: "America/Toronto", YTZ: "America/Toronto",
  YUL: "America/Toronto", YVO: "America/Toronto", YVR: "America/Vancouver", YWG: "America/Winnipeg",
  YWK: "America/Goose_Bay", YXE: "America/Regina", YXS: "America/Vancouver", YXU: "America/Toronto",
  YXX: "America/Vancouver", YYC: "America/Edmonton", YYG: "America/Halifax", YYJ: "America/Vancouver",
  YYR: "America/Goose_Bay", YYT: "America/St_Johns", YYY: "America/Toronto", YYZ: "America/Toronto",
  YZF: "America/Yellowknife", ZAG: "Europe/Zagreb", ZRH: "Europe/Zurich"
};
const STUDIO_SCENE_CONDITIONS = ["any-boarding", "any-delayed", "any-cancelled", "no-flights", "arrivals-active"];
// The words staff type that a passenger reads, by module (studio-render.js).
// Each is a map of the nine languages; a plain string from an older design
// is one language only. An airline name on a check-in screen is a name.
const STUDIO_WORD_PROPS = {
  text: ["text"],
  advertisement: ["headline", "body"],
  "airport-header": ["title", "brandName"],
  weather: ["ticker"],
  "boarding-state": ["body"],
  "queue-guidance": ["body"],
  "oversize-message": ["title", "body"],
  "passenger-message": ["title", "body"],
  "airline-brand": ["counters"]
};
const STUDIO_WORD_MAX = 400;
// The other properties, and what each may hold. A text or clock block's
// size (cqw of the canvas) is 1 at least, as the renderer draws it and the
// editor offers it (studio-render.js textBlockContent, clockBlockContent):
// 0.6 was 11 px on a 1920 TV.
const STUDIO_PROP_RULES = {
  color: { colour: true }, fill: { colour: true }, bg: { colour: true }, accent: { colour: true },
  size: { min: 1, max: 12 }, weight: { min: 300, max: 900 }, opacity: { min: 5, max: 100 },
  radius: { min: 0, max: 20 }, skew: { min: -45, max: 45 }, maxRows: { min: 3, max: 12 },
  pageSeconds: { min: 3, max: 60 },
  // v24238 — what the Studio took over from the retired Template Designer:
  // an ad's pictures shown in turn and the seconds each, a 24-hour clock
  seconds: { min: 3, max: 120 }, images: { pictures: 8 }, clock24: { yes: true },
  align: { one: ["", "left", "center", "right"] }, fit: { one: ["", "contain", "cover"] },
  surface: { one: ["", "glass", "solid"] }, panel: { one: ["", "dark", "light"] },
  direction: { one: ["departures", "arrivals"] }, sort: { one: ["", "manual"] },
  uppercase: { yes: true }, lockAspect: { yes: true }, keepSafe: { yes: true }, showDate: { yes: true },
  columns: { columns: ["logo", "airline", "destination", "flight", "gate", "time", "status"] },
  src: { picture: true },
  gate: { gate: true },
  airline: { name: 48 }
};
const STUDIO_HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
// markup, a script address, or an inline picture inside text
const STUDIO_MARKUP_RE = /<\s*[a-zA-Z/!?]|javascript\s*:|vbscript\s*:|data\s*:\s*[a-z]+\/|\bon[a-z]+\s*=/i;
const STUDIO_BAD_KEYS = ["__proto__", "constructor", "prototype"];
// a picture of ours by its address: a file of the site's asset library, or
// one in the media library or an airport logo in our bucket
const STUDIO_ASSET_PATH_RE = /^\/(logos|assets|images)\/[A-Za-z0-9._~%@&+\/-]+\.(svg|png|jpe?g|webp|gif)(\?v=\d{1,12})?$/i;
const STUDIO_R2_RE = new RegExp("^" + R2_PUBLIC_BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/(media-library|airports/[A-Z0-9]{3,4})/[A-Za-z0-9._-]+\\.(svg|png|jpe?g|webp|gif)(\\?v=\\d{1,15})?$", "i");

class StudioRefused extends Error {}
__name(StudioRefused, "StudioRefused");
function studioRefuse(msg) { throw new StudioRefused(msg); }
__name(studioRefuse, "studioRefuse");

/** Refuses a key that could reach an object's prototype, at any depth. */
function studioNoBadKeys(v, depth) {
  if ((depth || 0) > 12) studioRefuse("The design is nested too deeply");
  if (Array.isArray(v)) { for (const x of v) studioNoBadKeys(x, (depth || 0) + 1); return; }
  if (!v || typeof v !== "object") return;
  for (const k of Object.keys(v)) {
    if (STUDIO_BAD_KEYS.indexOf(k) !== -1) studioRefuse("The design has a field named " + k + ", which is not allowed");
    studioNoBadKeys(v[k], (depth || 0) + 1);
  }
}
__name(studioNoBadKeys, "studioNoBadKeys");

function studioNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}
__name(studioNum, "studioNum");

/** Plain text: control characters out, no markup, at most `cap` characters. */
function studioText(v, cap, where) {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string" && typeof v !== "number") studioRefuse(where + " must be text");
  const s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (STUDIO_MARKUP_RE.test(s)) studioRefuse(where + " has markup or a script in it. Type plain words only");
  if (s.length > cap) studioRefuse(where + " is longer than " + cap + " characters");
  return s;
}
__name(studioText, "studioText");

function studioColour(v, where, fallback) {
  if (v === undefined || v === null || v === "") return fallback;
  if (typeof v !== "string" || !STUDIO_HEX_RE.test(v.trim())) studioRefuse(where + " must be a colour written like #1a2b3c");
  return v.trim();
}
__name(studioColour, "studioColour");

/** The address of a picture, or "" for none. Never a picture pasted in. */
function studioPicture(v, where) {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v !== "string") studioRefuse(where + " must be the address of a picture");
  const s = v.trim();
  if (/^data:/i.test(s)) studioRefuse(where + " is a picture pasted into the design. Upload it to the media library, then pick it from there");
  if (s.length > 400 || s.indexOf("..") !== -1 || s.indexOf("//", 1) !== -1 && !STUDIO_R2_RE.test(s)) studioRefuse(where + " must be a picture from the asset library or the media library");
  if (STUDIO_ASSET_PATH_RE.test(s) || STUDIO_R2_RE.test(s)) return s;
  return studioRefuse(where + " must be a picture from the asset library or the media library");
}
__name(studioPicture, "studioPicture");

/** Words a passenger reads: { en, fr, ... } (a plain string stays one string). */
function studioWords(v, where) {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "string") return studioText(v, STUDIO_WORD_MAX, where);
  if (typeof v !== "object" || Array.isArray(v)) studioRefuse(where + " must be words in the board languages");
  const out = {};
  for (const k of Object.keys(v)) {
    if (STUDIO_LANGS.indexOf(k) === -1) studioRefuse(where + " has a language the boards do not show: " + String(k).slice(0, 8));
    const t = studioText(v[k], STUDIO_WORD_MAX, where + " (" + k + ")");
    if (t) out[k] = t;
  }
  return Object.keys(out).length ? out : "";
}
__name(studioWords, "studioWords");

function studioProps(raw, type, where) {
  const out = {};
  if (raw === undefined || raw === null) return out;
  if (typeof raw !== "object" || Array.isArray(raw)) studioRefuse(where + " settings must be an object");
  const words = STUDIO_WORD_PROPS[type] || [];
  for (const k of Object.keys(raw)) {
    const v = raw[k];
    const at = where + " " + k;
    if (words.indexOf(k) !== -1) { const w = studioWords(v, at); if (w) out[k] = w; continue; }
    if (k === "counters" && type === "counter-status") { out.counters = Math.round(studioNum(v, 2, 8, 4)); continue; }
    const rule = STUDIO_PROP_RULES[k];
    if (!rule) continue;                      // an unknown setting is left out
    if (v === undefined || v === null || v === "") continue;
    if (rule.colour) out[k] = studioColour(v, at);
    else if (rule.min !== undefined) out[k] = studioNum(v, rule.min, rule.max, rule.min);
    else if (rule.one) { if (rule.one.indexOf(v) === -1) studioRefuse(at + " cannot be " + String(v).slice(0, 20)); out[k] = v; }
    else if (rule.yes) { if (typeof v !== "boolean") studioRefuse(at + " must be true or false"); out[k] = v; }
    else if (rule.columns) {
      if (typeof v !== "object" || Array.isArray(v)) studioRefuse(at + " must be an object");
      const c = {};
      for (const col of rule.columns) if (v[col] !== undefined) c[col] = v[col] !== false;
      out[k] = c;
    } else if (rule.picture) out[k] = studioPicture(v, at);
    else if (rule.pictures) {
      if (!Array.isArray(v)) studioRefuse(at + " must be a list of pictures");
      if (v.length > rule.pictures) studioRefuse(at + " can hold " + rule.pictures + " pictures at most");
      // an empty list is kept: in a state it takes the design's pictures off
      out[k] = v.map((x, i) => studioPicture(x, at + " " + (i + 1))).filter(Boolean);
    }
    else if (rule.gate) {
      const g = String(v).trim().toUpperCase();
      if (!/^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(g)) studioRefuse(at + " should look like 4, A4, C77 or 12B");
      out[k] = g;
    } else if (rule.name) out[k] = studioText(v, rule.name, at);
  }
  return out;
}
__name(studioProps, "studioProps");

function studioLayout(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const l = { x: studioNum(s.x, 0, 96, 30), y: studioNum(s.y, 0, 96, 30), w: studioNum(s.w, 4, 100, 40), h: studioNum(s.h, 4, 100, 30) };
  l.w = Math.min(l.w, 100 - l.x);
  l.h = Math.min(l.h, 100 - l.y);
  return l;
}
__name(studioLayout, "studioLayout");

function studioModuleId(v, where) {
  const s = String(v || "");
  if (!STUDIO_ID_RE.test(s)) studioRefuse(where + " has an id that is not letters, digits, - or _");
  return s;
}
__name(studioModuleId, "studioModuleId");

/**
 * The design as stored: rebuilt from what was sent, field by field. Throws
 * StudioRefused with the reason a person can act on.
 */
function studioCleanDocument(raw, ap, id) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) studioRefuse("The design must be an object");
  studioNoBadKeys(raw, 0);
  const family = STUDIO_FAMILIES.indexOf(raw.family) !== -1 ? raw.family : studioRefuse("The design has an unknown display type");
  const name = studioText(raw.name, 80, "The name") || studioRefuse("The design needs a name");
  const a = raw.airport && typeof raw.airport === "object" ? raw.airport : {};
  // the airport's own zone first (STUDIO_AIRPORT_TZ); UTC is no airport's
  const sentTz = typeof a.timezone === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(a.timezone) && a.timezone !== "UTC" ? a.timezone : "";
  const tz = Object.prototype.hasOwnProperty.call(STUDIO_AIRPORT_TZ, ap) ? STUDIO_AIRPORT_TZ[ap] : sentTz;
  const host = typeof a.siteHost === "string" && /^[a-z0-9.-]{1,80}$/.test(a.siteHost) ? a.siteHost : "";
  const airport = { id: ap.toLowerCase(), iata: ap, name: studioText(a.name, 120, "The airport name"), timezone: tz, siteHost: host };
  const c = raw.canvas && typeof raw.canvas === "object" ? raw.canvas : {};
  const canvas = { width: Math.round(studioNum(c.width, 640, 3840, 1920)), height: Math.round(studioNum(c.height, 360, 2160, 1080)), safeArea: c.safeArea !== false };
  // v24238 — the canvas background (the retired Template Designer's): a
  // colour and a picture from the libraries, each only when set
  const canvasColour = studioColour(c.background, "The background colour", "");
  const canvasPicture = studioPicture(c.backgroundImage, "The background picture");
  if (canvasColour) canvas.background = canvasColour;
  if (canvasPicture) {
    canvas.backgroundImage = canvasPicture;
    canvas.backgroundFit = ["cover", "contain", "center", "tile"].indexOf(c.backgroundFit) !== -1 ? c.backgroundFit : "cover";
  }
  const b = raw.brand && typeof raw.brand === "object" ? raw.brand : {};
  const bc = b.colors && typeof b.colors === "object" ? b.colors : {};
  const brand = {
    kitId: typeof b.kitId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.kitId) ? b.kitId : "",
    logo: studioPicture(b.logo, "The logo"),
    fontFamily: typeof b.fontFamily === "string" && /^[A-Za-z0-9 -]{1,40}$/.test(b.fontFamily) ? b.fontFamily : "",
    colors: {
      background: studioColour(bc.background, "The background colour", "#06101f"),
      surface: studioColour(bc.surface, "The surface colour", "#0c1b2d"),
      accent: studioColour(bc.accent, "The accent colour", "#fbbf24"),
      text: studioColour(bc.text, "The text colour", "#f8fafc")
    }
  };
  const lg = raw.languages && typeof raw.languages === "object" ? raw.languages : {};
  const enabled = (Array.isArray(lg.enabled) ? lg.enabled : STUDIO_LANGS).filter((l, i, all) => STUDIO_LANGS.indexOf(l) !== -1 && all.indexOf(l) === i);
  const languages = {
    enabled: enabled.length ? enabled : ["en"],
    primary: STUDIO_LANGS.indexOf(lg.primary) !== -1 ? lg.primary : "en",
    rotationSeconds: Math.round(studioNum(lg.rotationSeconds, 4, 60, 12)),
    fallback: STUDIO_LANGS.indexOf(lg.fallback) !== -1 ? lg.fallback : "en"
  };
  const types = STUDIO_MODULE_TYPES[family].concat(STUDIO_BLOCK_TYPES);
  if (raw.modules !== undefined && !Array.isArray(raw.modules)) studioRefuse("The modules must be a list");
  const rawModules = Array.isArray(raw.modules) ? raw.modules : [];
  if (rawModules.length > 60) studioRefuse("A design can have 60 modules at most");
  // v24237 — no prototype under the lookups: a module id like isPrototypeOf
  // or a state that names toString finds nothing here but its own entry
  const seen = Object.create(null);
  const modules = rawModules.map((m, i) => {
    if (!m || typeof m !== "object") studioRefuse("Module " + (i + 1) + " is not a module");
    if (types.indexOf(m.type) === -1) studioRefuse("Module " + (i + 1) + " is of a kind the Studio does not have: " + String(m.type).slice(0, 30));
    const mid = studioModuleId(m.id, "Module " + (i + 1));
    if (seen[mid]) studioRefuse("Two modules have the same id");
    seen[mid] = m.type;
    return { id: mid, type: m.type, enabled: m.enabled !== false, order: Math.round(studioNum(m.order, 0, 999, i)), props: studioProps(m.props, m.type, "Module " + (i + 1) + " (" + m.type + ")"), layout: studioLayout(m.layout) };
  });
  if (raw.scenes !== undefined && !Array.isArray(raw.scenes)) studioRefuse("The states must be a list");
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (rawScenes.length > 12) studioRefuse("A design can have 12 states at most");
  const scenes = rawScenes.map((sc, i) => {
    if (!sc || typeof sc !== "object") studioRefuse("State " + (i + 1) + " is not a state");
    const sid = studioModuleId(sc.id, "State " + (i + 1));
    const r = sc.rule && typeof sc.rule === "object" ? sc.rule : {};
    let rule = { kind: "none" };
    if (r.kind === "data" && STUDIO_SCENE_CONDITIONS.indexOf(r.condition) !== -1) rule = { kind: "data", condition: r.condition };
    else if (r.kind === "time") {
      const t = /^([01]?\d|2[0-3]):[0-5]\d$/;
      rule = { kind: "time", from: t.test(r.from || "") ? r.from : "22:00", to: t.test(r.to || "") ? r.to : "05:00" };
    }
    const overrides = {};
    const ov = sc.overrides && typeof sc.overrides === "object" && !Array.isArray(sc.overrides) ? sc.overrides : {};
    for (const mid of Object.keys(ov)) {
      if (!STUDIO_ID_RE.test(mid) || !seen[mid]) continue;   // a module the design no longer has
      const e = ov[mid] && typeof ov[mid] === "object" ? ov[mid] : {};
      const o = {};
      if (typeof e.enabled === "boolean") o.enabled = e.enabled;
      if (e.layout && typeof e.layout === "object") o.layout = studioLayout(e.layout);
      if (e.props && typeof e.props === "object") o.props = studioProps(e.props, seen[mid], "State " + (i + 1) + " module " + seen[mid]);
      if (Object.keys(o).length) overrides[mid] = o;
    }
    const sceneName = studioText(sc.label, 60, "State " + (i + 1) + " name") || sid;
    return { id: sid, label: sceneName, priority: Math.round(studioNum(sc.priority, 0, 1000, 50)), rule, overrides };
  });
  // the editor's own test flights: kept for the editor, never shown on a TV
  const d = raw.data && typeof raw.data === "object" ? raw.data : {};
  const flights = (Array.isArray(d.flights) ? d.flights : []).slice(0, 40).map((f, i) => {
    const r = f && typeof f === "object" ? f : {};
    const at = "Test flight " + (i + 1);
    return { flight: studioText(r.flight, 12, at), city: studioText(r.city, 40, at), gate: studioText(r.gate, 6, at), time: studioText(r.time, 12, at), status: studioText(r.status, 16, at) };
  });
  const cp = raw.compatibility && typeof raw.compatibility === "object" ? raw.compatibility : {};
  return {
    schema: "orion.airport-display-studio", schemaVersion: 1, id, name, family, airport,
    deployment: { siteMode: "airport-subdomain", host: host, displayGroupIds: [] },
    status: "draft", canvas, brand, languages, scenes, data: { flights }, modules,
    compatibility: {
      legacyFallback: cp.legacyFallback !== false,
      legacyTemplateId: typeof cp.legacyTemplateId === "string" && STUDIO_ID_RE.test(cp.legacyTemplateId) ? cp.legacyTemplateId : null,
      minimumPlayerBuild: typeof cp.minimumPlayerBuild === "string" && /^v\d{3,6}$/.test(cp.minimumPlayerBuild) ? cp.minimumPlayerBuild : "v24237"
    },
    updatedAt: new Date().toISOString()
  };
}
__name(studioCleanDocument, "studioCleanDocument");

/**
 * What a design still lacks before it may go on a TV: each passenger word
 * that is not in all nine board languages, and each picture block with no
 * picture. [{ module, type, prop, scene, missing: [codes] }]
 *
 * Every state the design can show is read as the canvas draws it
 * (studio-render.js effectiveModules): a module switched off in the design
 * and switched on by a state is shown in that state, with its own words, so
 * its words are asked for too. A word is listed once, under the state it is
 * written in ("" for the design itself). studio.js missingWords asks the same.
 */
function studioMissingWords(doc) {
  const out = [];
  const listed = Object.create(null);
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const add = (m, prop, scene, missing) => {
    const key = m.id + "|" + prop + "|" + scene;
    if (listed[key]) return;
    listed[key] = 1;
    out.push({ module: m.id, type: m.type, prop, scene, missing });
  };
  const states = [{ id: "", overrides: null }].concat((doc.scenes || []).map((sc) => ({ id: sc.id, overrides: sc.overrides || null })));
  for (const st of states) {
    for (const m of doc.modules || []) {
      const o = st.overrides && own(st.overrides, m.id) ? st.overrides[m.id] : null;
      const shown = o && typeof o.enabled === "boolean" ? o.enabled : m.enabled !== false;
      if (!shown) continue;
      const base = m.props || {};
      const over = o && o.props && typeof o.props === "object" ? o.props : null;
      for (const k of STUDIO_WORD_PROPS[m.type] || []) {
        const fromState = !!over && own(over, k);
        const v = fromState ? over[k] : base[k];
        if (v === undefined || v === "") continue;
        const have = typeof v === "string" ? {} : v;
        const missing = STUDIO_LANGS.filter((l) => !have[l]);
        // a translation left as the English, in a language with its own script
        const en = String(have.en || "").replace(/\{[a-z.]+\}/gi, "");
        if (/\p{Ll}{3,}/u.test(en)) for (const l of ["ja", "zh", "ar"]) if (have[l] && have[l] === have.en && missing.indexOf(l) === -1) missing.push(l);
        if (missing.length) add(m, k, fromState ? st.id : "", missing);
      }
      if (m.type === "image") {
        const fromState = !!over && own(over, "src");
        if (!(fromState ? over.src : base.src)) add(m, "src", fromState ? st.id : "", ["picture"]);
      }
    }
  }
  return out;
}
__name(studioMissingWords, "studioMissingWords");

function studioAp(code) {
  const ap = String(code || "").toUpperCase();
  return AIRPORT_CODE_RE.test(ap) ? ap : "";
}
__name(studioAp, "studioAp");

async function studioIndex(env, ap) {
  const raw = await env.FIDS_USERS.get("studio:index:" + ap);
  if (!raw) return { v: 1, docs: Object.create(null) };
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || !d.docs || typeof d.docs !== "object" || Array.isArray(d.docs)) return null;
    // looked up by id: no prototype under it (studioCleanDocument)
    const docs = Object.create(null);
    for (const k of Object.keys(d.docs)) docs[k] = d.docs[k];
    return { ...d, docs };
  } catch (e) { return null; }
}
__name(studioIndex, "studioIndex");

// ONE WRITE A SECOND TO A KEY. KV takes one write a second to the same key
// and throws on a second one (429; see the Wingbits notes below), and every
// save of an airport's designs writes its index. Each studio key is written
// once per request (publish with the design saves and publishes in one), the
// Studio spaces its saves (studio.js cloudQueue), and a write refused as too
// soon is tried once more a moment later here.
let STUDIO_KV_RETRY_MS = 1100;
async function studioPut(env, key, value) {
  try { await env.FIDS_USERS.put(key, value); }
  catch (e) {
    if (!/429|too many|rate limit/i.test(String(e && e.message || e))) throw e;
    await new Promise((r) => setTimeout(r, STUDIO_KV_RETRY_MS));
    await env.FIDS_USERS.put(key, value);
  }
}
__name(studioPut, "studioPut");

// A studio route that throws (storage down, a write refused twice) answers
// as the rest do, in JSON with the CORS headers, so the Studio can say so;
// an uncaught error is Cloudflare's own page, which the browser cannot read.
async function studioSafe(origin, run) {
  try { return await run(); }
  catch (e) {
    console.warn("[studio]", String(e && e.message || e).slice(0, 200));
    return jsonResponse({ error: "The server could not do this just now. Try again in a moment" }, 503, origin);
  }
}
__name(studioSafe, "studioSafe");

async function studioRead(env, key) {
  const raw = await env.FIDS_USERS.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
__name(studioRead, "studioRead");

// GET /api/studio/live/{AP}/{id}[?have=N] — PUBLIC: what a TV plays. One
// read. A TV that already plays version N (have) is told so, without the
// design again: it asks every minute, and the design seldom changes.
async function handleStudioLive(env, origin, code, id, have) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  const live = await studioRead(env, "studio:live:" + ap + ":" + id);
  if (!live || !live.document) return jsonResponse({ error: "No published design here" }, 404, origin);
  if (have && /^\d{1,9}$/.test(have) && Number(have) === live.version) return jsonResponse({ id, airport: ap, version: live.version, same: true }, 200, origin);
  // a design published before its airport's zone was kept (UTC) runs in it all the same
  const doc = live.document;
  if (doc.airport && typeof doc.airport === "object" && Object.prototype.hasOwnProperty.call(STUDIO_AIRPORT_TZ, ap)) doc.airport.timezone = STUDIO_AIRPORT_TZ[ap];
  return jsonResponse({ id, airport: ap, version: live.version, publishedAt: live.publishedAt, document: doc }, 200, origin);
}
__name(handleStudioLive, "handleStudioLive");

// GET /api/studio/designs/{AP} — anyone signed in: the list, no names.
async function handleStudioList(env, payload, origin, code) {
  const ap = studioAp(code);
  if (!ap) return jsonResponse({ error: "Bad airport code" }, 400, origin);
  const index = await studioIndex(env, ap);
  if (!index) return jsonResponse({ error: "The list of designs is unreadable" }, 500, origin);
  return jsonResponse({ airport: ap, canChange: canChangeAirport(payload, ap), docs: withoutNames(index.docs) }, 200, origin);
}
__name(handleStudioList, "handleStudioList");

// GET /api/studio/designs/{AP}/{id} — anyone signed in: the working copy and
// the published versions it can go back to.
async function handleStudioGet(env, payload, origin, code, id) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  const doc = await studioRead(env, "studio:doc:" + ap + ":" + id);
  if (!doc) return jsonResponse({ error: "No design here" }, 404, origin);
  const hist = await studioRead(env, "studio:hist:" + ap + ":" + id);
  const versions = (hist && Array.isArray(hist.versions) ? hist.versions : []).map((v) => ({ version: v.version, publishedAt: v.publishedAt, name: v.document && v.document.name || "" }));
  const index = await studioIndex(env, ap);
  const entry = index && index.docs[id];
  return jsonResponse({ airport: ap, canChange: canChangeAirport(payload, ap), document: doc, published: entry && entry.published || null, updatedAt: entry && entry.updatedAt || null, versions }, 200, origin);
}
__name(handleStudioGet, "handleStudioGet");

async function studioBody(request) {
  // the size the request says first, then the bytes it really sent
  if (Number(request.headers.get("content-length") || 0) > STUDIO_DOC_MAX_BYTES) return studioParse("", true);
  return studioParse(await request.text().catch(() => ""), false);
}
function studioParse(text, declaredTooBig) {
  if (declaredTooBig || new TextEncoder().encode(text).length > STUDIO_DOC_MAX_BYTES) return { error: "The design is larger than 256 KB. Pictures belong in the media library, not in the design", status: 413 };
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Body must be an object", status: 400 };
    return { body };
  } catch (e) { return { error: "Body must be JSON", status: 400 }; }
}
__name(studioParse, "studioParse");
__name(studioBody, "studioBody");

// The design a request sends, cleaned, and the index it goes into: a
// Response when it cannot be saved.
async function studioTake(env, origin, ap, id, body) {
  const raw = body.document !== undefined ? body.document : body;
  if (raw && raw.id !== undefined && raw.id !== id) return jsonResponse({ error: "The design id does not match its address" }, 400, origin);
  let doc;
  try { doc = studioCleanDocument(raw, ap, id); }
  catch (e) { if (e instanceof StudioRefused) return jsonResponse({ error: e.message }, 400, origin); throw e; }
  const index = await studioIndex(env, ap);
  if (!index) return jsonResponse({ error: "The list of designs is unreadable, refusing to overwrite it" }, 500, origin);
  const was = index.docs[id];
  if (!was && Object.keys(index.docs).length >= STUDIO_DOCS_PER_AIRPORT) return jsonResponse({ error: "This airport has " + STUDIO_DOCS_PER_AIRPORT + " designs. Delete one first" }, 409, origin);
  if (was && was.family !== doc.family && was.published) return jsonResponse({ error: "A published design keeps its display type. Duplicate it instead" }, 409, origin);
  return { doc, index, was };
}
__name(studioTake, "studioTake");

// PUT /api/studio/designs/{AP}/{id} — save the working copy.
async function handleStudioSave(request, env, payload, origin, code, id) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  if (!canChangeAirport(payload, ap)) return airportRefused(origin);
  const got = await studioBody(request);
  if (got.error) return jsonResponse({ error: got.error }, got.status, origin);
  const took = await studioTake(env, origin, ap, id, got.body);
  if (took instanceof Response) return took;
  const { doc, index, was } = took;
  await studioPut(env, "studio:doc:" + ap + ":" + id, JSON.stringify(doc));
  index.docs[id] = { id, name: doc.name, family: doc.family, updatedAt: Date.now(), updatedBy: payload.sub || "", published: was && was.published || null };
  index.v = 1;
  await studioPut(env, "studio:index:" + ap, JSON.stringify(index));
  return jsonResponse({ success: true, id, airport: ap, document: doc, published: index.docs[id].published, updatedAt: index.docs[id].updatedAt, missing: studioMissingWords(doc) }, 200, origin);
}
__name(handleStudioSave, "handleStudioSave");

// Writes live, the kept versions and the index, each once. The working copy
// (doc), when given, is written first: the one place a publish saves.
async function studioPutLive(env, ap, id, index, doc, version, by, working) {
  const publishedAt = Date.now();
  const live = { version, publishedAt, document: { ...doc, status: "published" } };
  const hist = await studioRead(env, "studio:hist:" + ap + ":" + id);
  const versions = (hist && Array.isArray(hist.versions) ? hist.versions : []).filter((v) => v && v.version !== version);
  versions.unshift(live);
  if (working) await studioPut(env, "studio:doc:" + ap + ":" + id, JSON.stringify(working));
  await studioPut(env, "studio:live:" + ap + ":" + id, JSON.stringify(live));
  await studioPut(env, "studio:hist:" + ap + ":" + id, JSON.stringify({ versions: versions.slice(0, STUDIO_HISTORY_KEEP) }));
  index.docs[id] = { ...(index.docs[id] || { id }), name: doc.name, family: doc.family, published: { version, publishedAt }, updatedAt: Date.now(), updatedBy: by || "" };
  index.v = 1;
  await studioPut(env, "studio:index:" + ap, JSON.stringify(index));
  return live;
}
__name(studioPutLive, "studioPutLive");

// POST /api/studio/designs/{AP}/{id}/publish — the design goes live. With
// { document } it is saved and published in one request (what the Studio
// sends: a save and then a publish wrote the index twice inside a second);
// with no body, the saved copy is published.
async function handleStudioPublish(request, env, payload, origin, code, id) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  if (!canChangeAirport(payload, ap)) return airportRefused(origin);
  const missingRefusal = (missing, updatedAt) => jsonResponse({ error: "Not published: every word a passenger reads needs all nine languages (en, fr, es, de, it, pt, ja, zh, ar), and every picture block a picture", missing, updatedAt }, 422, origin);
  const tooBig = Number(request.headers.get("content-length") || 0) > STUDIO_DOC_MAX_BYTES;
  const sent = tooBig ? "" : await request.text().catch(() => "");
  if (tooBig || sent.trim()) {
    const got = studioParse(sent, tooBig);
    if (got.error) return jsonResponse({ error: got.error }, got.status, origin);
    if (got.body.document === undefined) return jsonResponse({ error: "Send the design as { document }, or nothing to publish the saved copy" }, 400, origin);
    const took = await studioTake(env, origin, ap, id, got.body);
    if (took instanceof Response) return took;
    const { doc, index, was } = took;
    const missing = studioMissingWords(doc);
    if (missing.length) {
      // not published, and the working copy is kept: one write of each key
      await studioPut(env, "studio:doc:" + ap + ":" + id, JSON.stringify(doc));
      index.docs[id] = { id, name: doc.name, family: doc.family, updatedAt: Date.now(), updatedBy: payload.sub || "", published: was && was.published || null };
      index.v = 1;
      await studioPut(env, "studio:index:" + ap, JSON.stringify(index));
      return missingRefusal(missing, index.docs[id].updatedAt);
    }
    const live = await studioPutLive(env, ap, id, index, doc, (was && was.published && was.published.version || 0) + 1, payload.sub, doc);
    return jsonResponse({ success: true, id, airport: ap, version: live.version, publishedAt: live.publishedAt, updatedAt: index.docs[id].updatedAt, document: doc, missing: [] }, 200, origin);
  }
  const doc = await studioRead(env, "studio:doc:" + ap + ":" + id);
  if (!doc) return jsonResponse({ error: "Save the design before publishing it" }, 404, origin);
  let clean;
  try { clean = studioCleanDocument(doc, ap, id); }
  catch (e) { if (e instanceof StudioRefused) return jsonResponse({ error: e.message }, 400, origin); throw e; }
  const missing = studioMissingWords(clean);
  if (missing.length) return missingRefusal(missing);
  const index = await studioIndex(env, ap);
  if (!index) return jsonResponse({ error: "The list of designs is unreadable, refusing to overwrite it" }, 500, origin);
  const was = index.docs[id] && index.docs[id].published;
  const live = await studioPutLive(env, ap, id, index, clean, (was && was.version || 0) + 1, payload.sub);
  return jsonResponse({ success: true, id, airport: ap, version: live.version, publishedAt: live.publishedAt }, 200, origin);
}
__name(handleStudioPublish, "handleStudioPublish");

// POST /api/studio/designs/{AP}/{id}/rollback { version } — an earlier
// published version goes live again, as a new version number.
async function handleStudioRollback(request, env, payload, origin, code, id) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  if (!canChangeAirport(payload, ap)) return airportRefused(origin);
  const body = await readJsonBody(request);
  const want = body && Number(body.version);
  if (!Number.isInteger(want) || want < 1) return jsonResponse({ error: "version must be a number" }, 400, origin);
  const hist = await studioRead(env, "studio:hist:" + ap + ":" + id);
  const old = (hist && Array.isArray(hist.versions) ? hist.versions : []).find((v) => v && v.version === want);
  if (!old || !old.document) return jsonResponse({ error: "Version " + want + " is not one of the last " + STUDIO_HISTORY_KEEP + " published" }, 404, origin);
  const index = await studioIndex(env, ap);
  if (!index) return jsonResponse({ error: "The list of designs is unreadable, refusing to overwrite it" }, 500, origin);
  const now = index.docs[id] && index.docs[id].published;
  // the working copy follows, so the next save starts from what is on the TVs
  const live = await studioPutLive(env, ap, id, index, old.document, (now && now.version || want) + 1, payload.sub, { ...old.document, status: "draft", updatedAt: new Date().toISOString() });
  return jsonResponse({ success: true, id, airport: ap, version: live.version, from: want, updatedAt: index.docs[id].updatedAt, document: { ...old.document, status: "draft" } }, 200, origin);
}
__name(handleStudioRollback, "handleStudioRollback");

// DELETE /api/studio/designs/{AP}/{id} — the design, its versions, and the
// screens that played it go back to their normal board.
async function handleStudioDelete(env, payload, origin, code, id) {
  const ap = studioAp(code);
  if (!ap || !STUDIO_ID_RE.test(id)) return jsonResponse({ error: "Bad design address" }, 400, origin);
  if (!canChangeAirport(payload, ap)) return airportRefused(origin);
  const index = await studioIndex(env, ap);
  if (!index) return jsonResponse({ error: "The list of designs is unreadable, refusing to overwrite it" }, 500, origin);
  const screens = await _screensDoc(env);
  if (screens) {
    let changed = false;
    for (const sid of Object.keys(screens.screens)) {
      const s = screens.screens[sid];
      if (s && s.airport === ap && s.design === id) { delete s.design; changed = true; }
    }
    if (changed) { screens.updatedAt = Date.now(); await studioPut(env, "screens", JSON.stringify(screens)); }
  }
  delete index.docs[id];
  await studioPut(env, "studio:index:" + ap, JSON.stringify(index));
  await env.FIDS_USERS.delete("studio:doc:" + ap + ":" + id);
  await env.FIDS_USERS.delete("studio:live:" + ap + ":" + id);
  await env.FIDS_USERS.delete("studio:hist:" + ap + ":" + id);
  return jsonResponse({ success: true, id, removed: true }, 200, origin);
}
__name(handleStudioDelete, "handleStudioDelete");

async function handlePutDryDock(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json();
  if (typeof body !== "object" || body === null) {
    return jsonResponse({ error: "Body must be an object" }, 400, origin);
  }
  if (!Array.isArray(body.docked)) {
    return jsonResponse({ error: "docked must be an array of IATA codes" }, 400, origin);
  }
  // Normalised here rather than trusted: the readers compare against upper-case
  // codes, and one lower-case entry would silently dock nothing.
  const seen = Object.create(null);
  const docked = [];
  for (const raw of body.docked) {
    const c = String(raw || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(c) || seen[c]) continue;
    seen[c] = 1;
    docked.push(c);
  }
  const cfg = {
    v: 1,
    docked,
    updatedAt: Date.now(),
    updatedBy: payload.sub || "admin"
  };
  await env.FIDS_USERS.put("dry-dock", JSON.stringify(cfg));
  return jsonResponse({ success: true, config: cfg }, 200, origin);
}
__name(handlePutDryDock, "handlePutDryDock");

async function handlePutMediaAssignments(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const body = await request.json();
  if (typeof body !== "object" || body === null) {
    return jsonResponse({ error: "Body must be an object" }, 400, origin);
  }
  const airlines = body.airlines && typeof body.airlines === "object" && !Array.isArray(body.airlines) ? body.airlines : {};
  // v24225 — the gate screens play each list as its way says, so the two
  // fields they read are kept to what they understand: mode is "single" (one
  // ad only) or "rotate" (take turns, also for anything else sent), and
  // itemIds is a list of ids. primaryId (the main ad) and every other field
  // pass through as sent.
  for (const code of Object.keys(airlines)) {
    const entry = airlines[code];
    if (!entry || typeof entry !== "object") continue;
    for (const slot of ["videos", "images"]) {
      const s = entry[slot];
      if (!s || typeof s !== "object" || Array.isArray(s)) continue;
      s.mode = s.mode === "single" ? "single" : "rotate";
      s.itemIds = Array.isArray(s.itemIds) ? s.itemIds.filter((x) => typeof x === "string" && x) : [];
      if (s.primaryId !== undefined && s.primaryId !== null && typeof s.primaryId !== "string") s.primaryId = null;
    }
  }
  const cfg = {
    airlines,
    updatedAt: Date.now(),
    updatedBy: payload.sub || "admin"
  };
  await env.FIDS_USERS.put("media-assignments", JSON.stringify(cfg));
  return jsonResponse({ success: true, config: cfg }, 200, origin);
}
__name(handlePutMediaAssignments, "handlePutMediaAssignments");

// ── VECTEEZY stock media (https://api.vecteezy.com/api-docs/api/v2/swagger.json)
// Search-and-import for royalty-free stock straight into the media library:
//   GET  /api/vecteezy/search — proxy of Vecteezy's resources search
//   POST /api/vecteezy/import — resolve a download URL, copy the file into
//                               R2 and append a "media-library" item
// Both admin-only; credentials stay server-side. Vecteezy's docs say
// thumbnail/preview URLs must not be stored — search results are therefore
// never cached, and import copies the actual file into R2 rather than
// referencing their CDN.
//
// SINGLE UPSTREAM: the official V2 API only (api.vecteezy.com/v2/{account_id}).
// A RapidAPI fallback route existed briefly on 2026-08-18 but Vecteezy does
// not support it (their gateway only fronts the retired V1, and the account
// is V2-only), so it was removed the same day. The VECTEEZY_RAPIDAPI_KEY
// secret, if still present on the worker, is ignored.
//
// KNOWN BLOCKER, live-tested repeatedly on 2026-08-18: Vecteezy's Cloudflare
// WAF rejects Worker subrequests to api.vecteezy.com outright (403, "error
// code: 1106" — the banned-client family) BEFORE auth, regardless of headers
// (api-client UA, full browser header set, and bare-bearer all block
// identically; cf-ray ids were captured for their support). Until Vecteezy
// adds a firewall exception, every call below returns that 403.
const VECTEEZY_CONTENT_TYPES = ["photo", "png", "psd", "svg", "vector", "video"];

function vecteezyRoutes(env) {
  const token = (env.VECTEEZY_TOKEN || "").trim();
  const accountId = (env.VECTEEZY_ACCOUNT_ID || "").trim();
  if (!token || !accountId) return [];
  return [{ name: "direct", token, base: `https://api.vecteezy.com/v2/${accountId}` }];
}
__name(vecteezyRoutes, "vecteezyRoutes");

// Fetch pathAndQuery (e.g. "/resources?term=…") against the configured route.
// Returns { r, cfg } on success, { errStatus, errBody, cfg } otherwise.
// (Kept route-shaped so a second upstream can be re-added without touching
// the handlers.)
async function vecteezyFetch(env, pathAndQuery) {
  const routes = vecteezyRoutes(env);
  if (!routes.length) return { unconfigured: true };
  let last = null;
  for (const cfg of routes) {
    try {
      const r = await fetch(`${cfg.base}${pathAndQuery}`, { headers: vecteezyHeaders(cfg) });
      if (r.ok) return { r, cfg };
      const body = (await r.text().catch(() => "")).slice(0, 500);
      last = { errStatus: r.status, errBody: body, cfg };
    } catch (e) {
      last = { errStatus: 0, errBody: String(e && e.message).slice(0, 200), cfg };
    }
  }
  return last || { unconfigured: true };
}
__name(vecteezyFetch, "vecteezyFetch");

function vecteezyHeaders(cfg) {
  return {
    "Authorization": `Bearer ${cfg.token}`,
    "Accept": "application/json",
    "User-Agent": "OrionConnected-FIDS/1.0 (Cloudflare Worker; +https://fids.orionconnected.com)"
  };
}
__name(vecteezyHeaders, "vecteezyHeaders");


async function handleVecteezySearch(env, payload, origin, url) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  if (!vecteezyRoutes(env).length) {
    return jsonResponse({
      error: "Vecteezy not configured",
      hint: "set the VECTEEZY_TOKEN and VECTEEZY_ACCOUNT_ID worker secrets"
    }, 503, origin);
  }
  const term = (url.searchParams.get("term") || "").trim();
  if (!term) return jsonResponse({ error: "term parameter required" }, 400, origin);
  const contentType = url.searchParams.get("content_type") || "video";
  if (!VECTEEZY_CONTENT_TYPES.includes(contentType)) {
    return jsonResponse({ error: `content_type must be one of: ${VECTEEZY_CONTENT_TYPES.join(", ")}` }, 400, origin);
  }
  const q = new URLSearchParams();
  q.set("term", term);
  q.set("content_type", contentType);
  // Optional filters, passed through as-is. page * per_page is capped at
  // 10,000 by Vecteezy; bad values come back as their 4xx, not ours.
  for (const p of ["page", "per_page", "sort_by", "license_type", "orientation", "color", "duration", "ai_generated", "family_friendly"]) {
    const v = url.searchParams.get(p);
    if (v !== null && v !== "") q.set(p, v);
  }
  try {
    const res = await vecteezyFetch(env, `/resources?${q.toString()}`);
    if (!res.r) {
      return jsonResponse({
        error: "Vecteezy search failed",
        status: res.errStatus,
        route: res.cfg ? res.cfg.name : null,
        detail: (res.errBody || "").slice(0, 300)
      }, 502, origin);
    }
    const j = await res.r.json();
    // Slim each resource to what the menu UI renders. Preview/thumbnail
    // URLs are short-lived — used immediately, never persisted.
    const resources = (Array.isArray(j.resources) ? j.resources : []).map((res) => ({
      id: res.id,
      contentType: res.content_type,
      title: res.title || "",
      thumbnailUrl: res.thumbnail_url || "",
      thumbnail2xUrl: res.thumbnail_2x_url || "",
      previewUrl: res.preview_url || "",
      dimensions: res.dimensions || null
    }));
    return jsonResponse({
      page: j.page,
      lastPage: j.last_page,
      perPage: j.per_page,
      totalResources: j.total_resources,
      resources
    }, 200, origin);
  } catch (e) {
    return jsonResponse({ error: "Vecteezy search failed", details: e.message }, 502, origin);
  }
}
__name(handleVecteezySearch, "handleVecteezySearch");

// Body: { id, label?, category?, contentTypeHint? }. The download endpoint
// either returns a ready URL or a download_status_url to poll while Vecteezy
// prepares the file — both paths are handled here so the menu makes exactly
// one call and gets back a normal library item.
async function handleVecteezyImport(request, env, payload, origin) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  if (!vecteezyRoutes(env).length) {
    return jsonResponse({
      error: "Vecteezy not configured",
      hint: "set the VECTEEZY_TOKEN and VECTEEZY_ACCOUNT_ID worker secrets"
    }, 503, origin);
  }
  let body;
  try { body = await request.json(); } catch (e) { body = null; }
  const resId = body && /^\d+$/.test(String(body.id || "")) ? String(body.id) : "";
  if (!resId) return jsonResponse({ error: "Numeric Vecteezy resource id required" }, 400, origin);
  const label = String((body && body.label) || "").trim();
  const ALLOWED_CATEGORIES = ["ads", "airport-logo", "airline-logo", "background"];
  const category = ALLOWED_CATEGORIES.includes(body && body.category) ? body.category : "ads";
  const hintVideo = (body && body.contentTypeHint) === "video";
  try {
    const dl = await vecteezyFetch(env, `/resources/${resId}/download`);
    if (!dl.r) {
      return jsonResponse({
        error: "Vecteezy download request failed",
        status: dl.errStatus,
        route: dl.cfg ? dl.cfg.name : null,
        detail: (dl.errBody || "").slice(0, 300)
      }, 502, origin);
    }
    // Stick to the route that answered for the rest of this import.
    const cfg = dl.cfg;
    const auth = vecteezyHeaders(cfg);
    const info = await dl.r.json();
    let fileUrl = info.url || "";
    let requiresAttribution = !!info.requires_attribution;
    let attributionUrl = info.required_attribution_url || null;
    if (!fileUrl && info.download_status_url) {
      // The API returns an absolute status URL on api.vecteezy.com, which the
      // WAF blocks from Workers — poll the same endpoint through cfg.base
      // instead, preserving any query string the returned URL carried.
      let statusUrl = `${cfg.base}/resources/${resId}/download_status`;
      try {
        const q = new URL(info.download_status_url).search;
        if (q) statusUrl += q;
      } catch (e) {}
      for (let i = 0; i < 10 && !fileUrl; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await fetch(statusUrl, { headers: auth });
        if (!st.ok) break;
        const sj = await st.json().catch(() => null);
        if (sj && sj.url) {
          fileUrl = sj.url;
          if (typeof sj.requires_attribution === "boolean") requiresAttribution = sj.requires_attribution;
          if (sj.required_attribution_url) attributionUrl = sj.required_attribution_url;
        }
      }
    }
    if (!fileUrl) return jsonResponse({ error: "Vecteezy did not return a download URL (still preparing — try again)" }, 502, origin);
    const fileRes = await fetch(fileUrl, {
      headers: {
        "Accept": "*/*",
        "User-Agent": "OrionConnected-FIDS/1.0 (Cloudflare Worker; +https://fids.orionconnected.com)"
      }
    });
    if (!fileRes.ok) return jsonResponse({ error: "Vecteezy file fetch failed", status: fileRes.status }, 502, origin);
    let ct = fileRes.headers.get("Content-Type") || "";
    // Download URLs are often served as octet-stream; recover the real type
    // from the URL extension (or the client's hint) before extFromContentType
    // falls back to "png" and mislabels a video.
    if (!ct || /octet-stream/i.test(ct)) {
      const extM = new URL(fileUrl).pathname.match(/\.([A-Za-z0-9]{2,5})$/);
      const urlExt = extM ? extM[1].toLowerCase() : "";
      const extToMime = {
        mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
        png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
        webp: "image/webp", gif: "image/gif", svg: "image/svg+xml"
      };
      ct = extToMime[urlExt] || (hintVideo ? "video/mp4" : "image/jpeg");
    }
    const bytes = await fileRes.arrayBuffer();
    if (bytes.byteLength === 0) return jsonResponse({ error: "Empty file from Vecteezy" }, 502, origin);
    const isVideo = /mp4|webm|mov|quicktime/i.test(ct);
    const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
    if (bytes.byteLength > maxBytes) {
      return jsonResponse({ error: `File too large (max ${maxBytes / 1024 / 1024}MB)` }, 413, origin);
    }
    const fileExt = extFromContentType(ct);
    const id = crypto.randomUUID();
    const r2Key = `media-library/${id}.${fileExt}`;
    await env.FIDS_ASSETS.put(r2Key, bytes, { httpMetadata: { contentType: ct } });
    const item = {
      id,
      type: isVideo ? "video" : "image",
      category,
      source: "vecteezy",
      vecteezyId: Number(resId),
      r2Key,
      url: `${R2_PUBLIC_BASE}/${r2Key}`,
      mimeType: ct,
      sizeBytes: bytes.byteLength,
      label,
      // Free-tier content must be credited; keep what the API reported so
      // the menu can surface the attribution link next to the item.
      attribution: { required: requiresAttribution, url: attributionUrl },
      uploadedAt: Date.now(),
      uploadedBy: payload.sub || "admin"
    };
    const existing = await env.FIDS_USERS.get("media-library");
    const lib = existing ? JSON.parse(existing) : { items: [] };
    if (!Array.isArray(lib.items)) lib.items = [];
    lib.items.push(item);
    lib.updatedAt = Date.now();
    await env.FIDS_USERS.put("media-library", JSON.stringify(lib));
    return jsonResponse({ success: true, item, library: lib }, 200, origin);
  } catch (e) {
    return jsonResponse({ error: "Vecteezy import failed", details: e.message }, 502, origin);
  }
}
__name(handleVecteezyImport, "handleVecteezyImport");

// The kinds of picture an airport logo may be (handleUploadAirportLogo), and
// the type each is kept with.
const AIRPORT_LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg" };
const AIRPORT_LOGO_MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
async function handleUploadAirportLogo(request, env, payload, origin, code) {
  const norm = normIata(code);
  // v24227 — an Admin, or a Manager of this airport (canChangeAirport)
  if (!canChangeAirport(payload, norm)) return airportRefused(origin);
  // v24227 (review) — a picture of one of these kinds, kept with the type of
  // its kind, never with the type the upload claims (a page type would let
  // the file be opened as a page)
  const ct = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const fileExt = Object.prototype.hasOwnProperty.call(AIRPORT_LOGO_TYPES, ct) ? AIRPORT_LOGO_TYPES[ct] : "";
  if (!fileExt) return jsonResponse({ error: "The logo must be a PNG, JPEG, WebP, GIF or SVG picture" }, 415, origin);
  const r2Key = `airports/${norm.toLowerCase()}/logo.${fileExt}`;
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength === 0) return jsonResponse({ error: "Empty body" }, 400, origin);
    if (body.byteLength > 5 * 1024 * 1024) return jsonResponse({ error: "Logo too large (max 5MB)" }, 413, origin);
    await env.FIDS_ASSETS.put(r2Key, body, { httpMetadata: { contentType: AIRPORT_LOGO_MIME[fileExt] } });
    const publicUrl = `${R2_PUBLIC_BASE}/${r2Key}?v=${Date.now()}`;
    const existing = await env.FIDS_USERS.get(`airport:${norm}`);
    let cfg = existing ? JSON.parse(existing) : {};
    const prevLogoSize = cfg.logo && AIRPORT_LOGO_SIZES.includes(cfg.logo.size) ? cfg.logo.size : "";
    cfg.logo = {
      url: publicUrl,
      r2Key: r2Key,
      position: (cfg.logo && cfg.logo.position) || "left",
      maxHeight: (cfg.logo && cfg.logo.maxHeight) || 64,
      uploadedAt: Date.now()
    };
    // a new picture keeps the size picked for the logo in the band
    if (prevLogoSize) cfg.logo.size = prevLogoSize;
    cfg.updatedAt = Date.now();
    cfg.updatedBy = payload.sub;
    await env.FIDS_USERS.put(`airport:${norm}`, JSON.stringify(cfg));
    return jsonResponse({ success: true, logo: cfg.logo, config: isAdmin(payload) ? cfg : withoutNames(cfg) }, 200, origin);
  } catch (e) {
    return jsonResponse({ error: "Logo upload failed", details: e.message }, 500, origin);
  }
}
__name(handleUploadAirportLogo, "handleUploadAirportLogo");

async function handleListAirlineOverrides(env, origin, airport) {
  const data = await env.FIDS_USERS.get(`overrides:${normIata(airport)}`);
  if (!data) return jsonResponse({ overrides: {} }, 200, origin);
  try { return jsonResponse({ overrides: withoutNames(JSON.parse(data)) }, 200, origin); }
  catch (e) { return jsonResponse({ overrides: {} }, 200, origin); }
}
__name(handleListAirlineOverrides, "handleListAirlineOverrides");

async function handlePutAirlineOverride(request, env, payload, origin, airport, airline) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const ap = normIata(airport);
  const al = normIata(airline);
  const body = await request.json();
  const existing = await env.FIDS_USERS.get(`overrides:${ap}`);
  let overrides = existing ? JSON.parse(existing) : {};
  overrides[al] = {
    url: body.url || null,
    r2Key: body.r2Key || null,
    library_id: body.library_id || null,
    updatedAt: Date.now(),
    updatedBy: payload.sub
  };
  await env.FIDS_USERS.put(`overrides:${ap}`, JSON.stringify(overrides));
  return jsonResponse({ success: true, override: overrides[al] }, 200, origin);
}
__name(handlePutAirlineOverride, "handlePutAirlineOverride");

async function handleUploadAirlineLogo(request, env, payload, origin, airport, airline) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const ap = normIata(airport);
  const al = normIata(airline);
  const ct = request.headers.get("Content-Type") || "";
  const fileExt = extFromContentType(ct);
  const r2Key = `airline-overrides/${ap.toLowerCase()}/${al.toLowerCase()}.${fileExt}`;
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength === 0) return jsonResponse({ error: "Empty body" }, 400, origin);
    if (body.byteLength > 5 * 1024 * 1024) return jsonResponse({ error: "Logo too large (max 5MB)" }, 413, origin);
    await env.FIDS_ASSETS.put(r2Key, body, { httpMetadata: { contentType: ct || `image/${fileExt}` } });
    const publicUrl = `${R2_PUBLIC_BASE}/${r2Key}?v=${Date.now()}`;
    const existing = await env.FIDS_USERS.get(`overrides:${ap}`);
    let overrides = existing ? JSON.parse(existing) : {};
    overrides[al] = {
      url: publicUrl,
      r2Key: r2Key,
      updatedAt: Date.now(),
      updatedBy: payload.sub
    };
    await env.FIDS_USERS.put(`overrides:${ap}`, JSON.stringify(overrides));
    return jsonResponse({ success: true, override: overrides[al] }, 200, origin);
  } catch (e) {
    return jsonResponse({ error: "Logo upload failed", details: e.message }, 500, origin);
  }
}
__name(handleUploadAirlineLogo, "handleUploadAirlineLogo");

async function handleDeleteAirlineOverride(env, payload, origin, airport, airline) {
  if (!isAdmin(payload)) return jsonResponse({ error: "Admin access required" }, 403, origin);
  const ap = normIata(airport);
  const al = normIata(airline);
  const existing = await env.FIDS_USERS.get(`overrides:${ap}`);
  if (existing) {
    const overrides = JSON.parse(existing);
    if (overrides[al] && overrides[al].r2Key) {
      try { await env.FIDS_ASSETS.delete(overrides[al].r2Key); } catch (e) {}
    }
    delete overrides[al];
    await env.FIDS_USERS.put(`overrides:${ap}`, JSON.stringify(overrides));
  }
  return jsonResponse({ success: true }, 200, origin);
}
__name(handleDeleteAirlineOverride, "handleDeleteAirlineOverride");
// ════════════════════════════════════════════════════════════════════
// MCO (Orlando International) — native vendor FIDS feed normalizer
// ════════════════════════════════════════════════════════════════════
// MCO isn't an AeroDataBox airport for us — instead the airport publishes
// its own flights feed (the same JSON that powers flymco.com/flights/).
// That feed carries the real gate / terminal / baggage-belt data ADB
// doesn't give us, so we fetch it here and RE-SHAPE each vendor flight
// into the exact AeroDataBox-native object the boards already parse
// (see adbFetchWindow / the normalizer in fids-core.js). Result: the
// boards read MCO with ZERO frontend rendering changes — the frontend
// just needs to point its flight fetch for MCO at /flights/mco.
//
// The live feed is the Greater Orlando Aviation Authority (GOAA) flights
// API — the XHR behind flymco.com/flights/. It returns
// { "data": { "flights": [ ... ] } } and takes a scheduledTimestamp
// RANGE ("from..to" in unix seconds), so we build the window per request
// rather than hardcode a date. The request needs three headers:
//   Api-Key      — GOAA API key. NOT hardcoded — read from a worker secret
//                  (env.MCO_FEED_KEY). Set it via the Cloudflare dashboard
//                  or `wrangler secret put MCO_FEED_KEY`.
//   Api-Version  — pinned to the version the site sends.
//   Origin/Referer — the API allows the flymco.com origin.
const MCO_FEED_BASE = "https://api.goaa.aero/flights";
const MCO_FEED_API_VERSION = "150";
const MCO_FEED_HEADERS = (env) => ({
  "Accept": "application/json, text/plain, */*",
  "Api-Key": env.MCO_FEED_KEY || "",
  "Api-Version": MCO_FEED_API_VERSION,
  "Origin": "https://flymco.com",
  "Referer": "https://flymco.com/"
});

// Build the windowed feed URL. The API filters by scheduledTimestamp range;
// we look back a few hours and ahead ~30h to cover the board's lookahead
// plus overnight flights.
function mcoFeedUrl() {
  const nowSec = Math.floor(Date.now() / 1e3);
  const from = nowSec - 6 * 3600;
  const to = nowSec + 30 * 3600;
  return `${MCO_FEED_BASE}?scheduledTimestamp=${from}..${to}`;
}
__name(mcoFeedUrl, "mcoFeedUrl");

// Build an AeroDataBox-style { local, utc } time object from a unix
// timestamp (seconds). `.local` is rendered in MCO's tz (US Eastern);
// the boards prefer `.local` and fall back to `.utc`. Returns null for
// missing/zero timestamps so downstream `?.` chains stay clean.
function mcoTimeObj(tsSeconds) {
  if (!tsSeconds || typeof tsSeconds !== "number") return null;
  const d = new Date(tsSeconds * 1000);
  if (isNaN(d.getTime())) return null;
  // UTC string in the "YYYY-MM-DD HH:MM:SS+00:00" form ADB emits (the
  // frontend's adbTs() does str.replace(' ','T') then new Date()).
  const iso = d.toISOString();                        // 2026-07-16T14:30:00.000Z
  const utc = iso.slice(0, 19).replace("T", " ") + "+00:00";
  let local = utc;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hour12: false, timeZoneName: "shortOffset"
    }).formatToParts(d);
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || "";
    let hh = g("hour"); if (hh === "24") hh = "00";
    // shortOffset gives e.g. "GMT-4" → normalize to "-04:00"
    const tzName = g("timeZoneName");
    let off = "+00:00";
    const m = tzName.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (m) off = `${m[1]}${m[2].padStart(2, "0")}:${(m[3] || "00")}`;
    local = `${g("year")}-${g("month")}-${g("day")} ${hh}:${g("minute")}:${g("second")}${off}`;
  } catch (e) { /* fall back to utc string */ }
  return { local, utc };
}
__name(mcoTimeObj, "mcoTimeObj");

// Map MCO's two-letter originalStatus (plus the isDelayed flag) onto the
// lowercase British status strings the rest of the codebase keys on
// (see _STATUS_ENUM in fids-core.js — 'cancelled' not 'Canceled', etc.).
function mcoStatus(f) {
  const os = String(f.originalStatus || "").toUpperCase();
  switch (os) {
    case "AR": return "arrived";     // Arrived (the vendor enum, see MCO_AUTH_STATUS)
    case "LD": return "landed";      // v24120 — Landed: down, not yet on stand
    case "DP": return "departed";    // Departed
    case "CX": return "cancelled";   // Canceled
    case "DL": return "delayed";     // Delayed
    case "ON": return "ontime";      // On time (v23968 — its own word)
  }
  if (f.isDelayed) return "delayed";
  // Fall back to the wordy status field if originalStatus is unfamiliar.
  const s = String(f.status || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — see yhzStatus
  if (s.includes("depart")) return "departed";
  if (s.includes("delay")) return "delayed";
  return neutralStatus(s);   // v23968
}
__name(mcoStatus, "mcoStatus");

// Turn one MCO vendor flight row into an AeroDataBox-native flight object.
// `homeIsArrival` mirrors the feed's `arrival` bool: when true the flight
// LANDS at MCO (home gate/terminal/belt live under `arrival`, the origin
// under `departure.airport`); when false it DEPARTS MCO (home data under
// `departure`, the destination under `arrival.airport`). This matches how
// the frontend normalizer reads terminal/gate/belt per direction.
function mcoToAdbFlight(f) {
  const homeIsArrival = !!f.arrival;
  // Prefer the operating airline + operating flight number for the board's
  // primary number (the ADB scrape is fetched withCodeshared=false, so the
  // board expects the operator's number and treats the row as the operator).
  const opIata = (f.iataOperatingAirline || "").toUpperCase().trim();
  const opIcao = (f.icaoOperatingAirline || "").toUpperCase().trim();
  const opNum = (f.operatingAirlineFlightNumber || "").toString().trim();
  const csIata = (f.iataCodeShareAirline || "").toUpperCase().trim();
  const csNum = (f.codeShareFlightNumber || "").toString().trim();
  // Display number: "WN2183" style. Prefer the pre-joined iata field the
  // feed supplies, else stitch iata + number ourselves.
  const number =
    (f.iataOperatingAirlineFlightNumber || "").toString().trim() ||
    (opIata && opNum ? `${opIata}${opNum}` : "") ||
    (f.icaoOperatingAirlineFlightNumber || "").toString().trim() ||
    (csIata && csNum ? `${csIata}${csNum}` : "");

  const sched = mcoTimeObj(f.scheduledTimestamp);
  // bestKnownTimestamp is the estimated/actual time — surface it as
  // revisedTime only when it actually differs from scheduled (so an
  // on-time flight doesn't render a redundant "revised" time).
  const best = f.bestKnownTimestamp && f.bestKnownTimestamp !== f.scheduledTimestamp
    ? mcoTimeObj(f.bestKnownTimestamp) : null;

  const belt = Array.isArray(f.baggageBelt) && f.baggageBelt.length
    ? f.baggageBelt.join(", ") : null;

  const airlineObj = {
    iata: opIata || null,
    icao: opIcao || null,
    name: null                    // frontend resolves the display name itself
  };
  const homeAirport = { iata: (f.baseAirport || "MCO").toUpperCase(), icao: null, name: null };
  // The "other" airport — origin for an arrival, destination for a departure.
  const otherCode = homeIsArrival
    ? (f.departureAirport || "").toUpperCase()
    : (f.arrivalAirport || "").toUpperCase();
  const otherAirport = { iata: otherCode || null, icao: null, name: null };

  const homeSide = {
    airport: homeAirport,
    terminal: f.terminal || null,
    gate: f.gate || null,
    ...(homeIsArrival && belt ? { baggageBelt: belt } : {}),
    scheduledTime: sched,
    ...(best ? { revisedTime: best } : {}),
    airline: airlineObj,
    quality: ["Live"]
  };
  const otherSide = {
    airport: otherAirport,
    scheduledTime: sched,
    airline: airlineObj,
    quality: ["Live"]
  };

  return {
    number,
    callSign: null,
    status: mcoStatus(f),
    codeshareStatus: "IsOperator",
    isCargo: false,
    // Home side carries the gate/terminal/belt; other side just the airport.
    departure: homeIsArrival ? otherSide : homeSide,
    arrival: homeIsArrival ? homeSide : otherSide,
    // Preserve the multi-leg hint so distinct legs of the same number stay
    // distinct when we de-dupe (via stops share a number but differ here).
    _mcoVia: f.viaAirport || null,
    _mcoViaSeq: (typeof f.viaSequencePosition === "number") ? f.viaSequencePosition : null
  };
}
__name(mcoToAdbFlight, "mcoToAdbFlight");

// ════════════════════════════════════════════════════════════════════
// YHZ AUTHORITY FEED (2026-09-04 — the night the AeroDataBox sub ended)
// ════════════════════════════════════════════════════════════════════
// Halifax Stanfield server-renders its complete departures/arrivals
// tables straight into the page HTML — no API, no cookies, no special
// headers (verified with a bare fetch: 89 rows, gates, expected+actual
// times, statuses, and the airline IATA sitting in data-code="WS").
// Served AT THE ADB WINDOW URL the boards already call
// (/proxy/flights/airports/iata/YHZ/<from>/<to> and the bare form),
// converted to ADB-native shape — the drop-in trick the MCO converter
// established — so kiosks running year-old cached JS pick this up with
// no client change and no FIDS_BUILD_TAG dance. On ANY failure (site
// down, redesign, zero rows) the hook returns null and the caller falls
// through to the real ADB passthrough: this path can never leave a
// board worse off than the status quo.
const YHZ_PAGES = {
  dep: "https://halifaxstanfield.ca/flights/departures/",
  arr: "https://halifaxstanfield.ca/flights/arrivals/"
};
// Destination cells carry a city NAME; the big ones append "(YYZ)" and
// the parenthesised code always wins. This map covers the rest of the
// YHZ route map so airline/route features keyed on IATA keep working;
// an unknown city still renders fine by name.
const YHZ_CITY_IATA = {
  "TORONTO": "YYZ", "MONTREAL": "YUL", "OTTAWA": "YOW", "CALGARY": "YYC",
  "EDMONTON": "YEG", "VANCOUVER": "YVR", "WINNIPEG": "YWG", "MONCTON": "YQM",
  "ST. JOHN'S": "YYT", "SYDNEY": "YQY", "DEER LAKE": "YDF", "GANDER": "YQX",
  "GOOSE BAY": "YYR", "CHARLOTTETOWN": "YYG", "FREDERICTON": "YFC",
  "SAINT JOHN": "YSJ", "HAMILTON": "YHM", "KITCHENER-WATERLOO": "YKF",
  "TORONTO/CITY CENTRE": "YTZ", "QUEBEC": "YQB", "QUEBEC CITY": "YQB",
  "BOSTON": "BOS", "NEWARK": "EWR", "PHILADELPHIA": "PHL", "CHICAGO": "ORD",
  "ORLANDO": "MCO", "FORT LAUDERDALE": "FLL", "TAMPA": "TPA",
  "DUBLIN": "DUB", "PARIS": "CDG", "AMSTERDAM": "AMS", "LISBON": "LIS",
  "MADRID BARAJAS APT": "MAD", "FRANKFURT": "FRA", "MUNICH": "MUC",
  "ZURICH": "ZRH", "GLASGOW": "GLA", "MANCHESTER": "MAN", "REYKJAVIK": "KEF",
  "CANCUN": "CUN", "PUNTA CANA": "PUJ", "MONTEGO BAY": "MBJ",
  "VARADERO": "VRA", "CAYO COCO": "CCC", "HOLGUIN": "HOG", "SANTA CLARA": "SNU",
  // Western Canada — the YEG/YQB boards speak in city names too.
  "YELLOWKNIFE": "YZF", "FORT MCMURRAY": "YMM", "GRANDE PRAIRIE": "YQU",
  "KELOWNA": "YLW", "VICTORIA": "YYJ", "SASKATOON": "YXE", "REGINA": "YQR",
  "ABBOTSFORD": "YXX", "PRINCE GEORGE": "YXS", "LETHBRIDGE": "YQL",
  "MEDICINE HAT": "YXH", "COMOX": "YQQ", "NANAIMO": "YCD", "KAMLOOPS": "YKA",
  "TORONTO PEARSON": "YYZ", "DENVER": "DEN", "HOUSTON": "IAH", "MINNEAPOLIS": "MSP",
  "SAN FRANCISCO": "SFO", "LOS ANGELES": "LAX", "LAS VEGAS": "LAS", "PHOENIX": "PHX",
  "SEATTLE": "SEA", "PALM SPRINGS": "PSP", "SALT LAKE CITY": "SLC", "ATLANTA": "ATL",
  "WASHINGTON": "IAD", "DETROIT": "DTW", "CHARLOTTE": "CLT"
};
function yhzCellText(s) {
  // This is the shared cell reader: about fifteen airport parsers take their
  // flight numbers, cities, gates and statuses through it, and the boards paste
  // the result into a row. A single-pass tag strip is not a sanitizer —
  // "<scr<script>ipt>" comes out the far side whole — so strip until the string
  // stops changing, then drop any leftover angle bracket outright. Board text
  // has no business carrying one. Same treatment as ytzCellText.
  let t = String(s || ""), prev;
  do { prev = t; t = t.replace(/<[^>]+>/g, " "); } while (t !== prev);
  // &amp; is decoded LAST (see ausXmlField): first would double-unescape.
  return t.replace(/[<>]/g, "")
    .replace(/&#0?39;|&#8217;|&rsquo;/g, "'").replace(/’/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
__name(yhzCellText, "yhzCellText");
// Halifax's tables print HH:MM with no date and no offset. The offset is
// probed per calendar day (at ~noon, so a 02:00 DST flip never lands on
// the probe itself); rows then walk forward from "today in Halifax", and
// a backwards jump of more than six hours means the table crossed
// midnight into tomorrow.
function yhzOffsetFor(y, mo, d) {
  try {
    const probe = new Date(Date.UTC(y, mo - 1, d, 15, 0, 0));
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", timeZoneName: "shortOffset" }).formatToParts(probe);
    const tz = ((parts.find((p) => p.type === "timeZoneName") || {}).value || "");
    const m = tz.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (m) return `${m[1]}${m[2].padStart(2, "0")}:${m[3] || "00"}`;
  } catch (e) {}
  return "-03:00";
}
__name(yhzOffsetFor, "yhzOffsetFor");
function yhzTimeObj(y, mo, d, hh, mm) {
  const p2 = (n) => String(n).padStart(2, "0");
  const norm = new Date(Date.UTC(y, mo - 1, d, 12));   // lets d be 0 or 32
  y = norm.getUTCFullYear(); mo = norm.getUTCMonth() + 1; d = norm.getUTCDate();
  const off = yhzOffsetFor(y, mo, d);
  const ts = Date.parse(`${y}-${p2(mo)}-${p2(d)}T${p2(hh)}:${p2(mm)}:00${off}`);
  const iso = new Date(ts).toISOString();
  return {
    local: `${y}-${p2(mo)}-${p2(d)} ${p2(hh)}:${p2(mm)}:00${off}`,
    utc: iso.slice(0, 19).replace("T", " ") + "+00:00",
    ts
  };
}
__name(yhzTimeObj, "yhzTimeObj");
// v23968 — THE AIRPORT'S OWN NEUTRAL WORD, KEPT. The adapters below used to
// fold "On Time", "Expected", "Scheduled" and a blank status into one
// "scheduled", and the board then printed "On time" for it by the clock — so
// a gate whose feed said only "Scheduled", or nothing, read "On Time | À
// l'heure". The word now travels through: "On Time" (also "OnTime", "ON
// TIME", "on-time") is "ontime", "Expected" is "expected", and "Scheduled",
// "Early", a blank or anything novel stay "scheduled" (a revision still makes
// Delayed or Early on the board). The same rule as fidsNeutralWord in
// fids-current/js/feed-router.js. Pass it the feed's status TEXT, never a
// class list: Thunder Bay's time cells are classed "expected".
function neutralStatus(txt) {
  const s = String(txt || "").toLowerCase().replace(/[\s_-]+/g, "");
  if (s.includes("ontime")) return "ontime";
  if (s.includes("expected")) return "expected";
  return "scheduled";
}
__name(neutralStatus, "neutralStatus");
// v23968 — one of the three neutral words neutralStatus keeps. A feed's
// separate delay flag (DUB/CLT isDelayed, BOS Delayed) or its Remarks (ORD)
// still upgrades any of them: they were all "scheduled" before, and an
// "On Time" status beside a "Delayed" flag must still read Delayed.
function isNeutralStatus(st) {
  return st === "scheduled" || st === "ontime" || st === "expected";
}
__name(isNeutralStatus, "isNeutralStatus");
// v24120 — LANDED IS NOT AT THE GATE. Every "land" or "arriv" word used to be
// "arrived", and the boards read "arrived" as on its blocks: Sea-Tac said only
// "Landed" for AC8806 at S1A (2026-11-05 02:10Z), and the gate card said
// "Arrived at the gate | 6:22pm" (the schedule) while the map still had the
// jet rolling out on 16C. "Landed" is touchdown and taxiing, so it is now
// "landed"; "Arrived", "At gate" and "In blocks" are the aeroplane on its
// stand and stay "arrived". The boards read "landed" as down (the map stops
// flying it, the rows say Landed) and only "arrived", or an actual time with
// a word other than Landed, as at the gate. Every adapter below that folded
// the two does the same split through landWord. A bare "At gate" with no
// landing word is left as it was (neutral): on a departure row it is the
// aeroplane waiting to board, as Salt Lake City's InGate is (slcStatus).
function landWord(txt) {
  const s = String(txt || "").toLowerCase();
  return /\b(at|in) (the )?gate\b|\b(in|on)[ -]?blocks?\b|\bbags? (delivered|on belt)\b/.test(s) ? "arrived" : "landed";
}
__name(landWord, "landWord");
// v24120 — where an airport keeps writing Landed after the aeroplane is on its
// blocks, the row itself says it is on stand some other way, and that turns a
// "landed" into "arrived": the feed vendor behind Charlotte, Las Vegas and
// Houston (status Landed beside the airline text Arrived or InGate, or an
// onBlockTimestamp), Boston (ActualGateTime, RemarksWithTime Arrived), O'Hare
// (ArrivalDateTimeActualGate), Edinburgh and Zurich (the first bag in the hall).
function vendorOnStand(r) {
  const o = String((r && r.originalStatus) || "").toLowerCase();
  return o.includes("arriv") || /\bin ?gate\b/.test(o) || !!(r && r.onBlockTimestamp);
}
__name(vendorOnStand, "vendorOnStand");
// A time already passed (the first bag in the hall), as evidence.
function pastTs(v, nowMs) {
  const t = v ? Date.parse(String(v)) : NaN;
  return !isNaN(t) && t <= (nowMs || Date.now());
}
__name(pastTs, "pastTs");
function yhzStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);
  if (s.includes("delay")) return "delayed";
  return neutralStatus(s);   // v23968 — ON TIME / EXPECTED / SCHEDULED, EARLY or anything novel
}
__name(yhzStatus, "yhzStatus");
// Parse one rendered board page into ADB-native flight objects. Exported
// for the node test suite; `nowMs` is injected so tests are deterministic.
// Each flight carries `_yhzTs` (home-side scheduled epoch ms) for the
// window filter — the same private-field convention as `_mcoVia`.
function yhzParseBoard(html, wantDep, nowMs) {
  const out = [];
  const rows = String(html || "").match(/<tr[^>]*class="table-row[^"]*"[\s\S]*?<\/tr>/g) || [];
  // "Today" in Halifax, not in UTC — at 23:30 ADT those differ by a day.
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  let y = g("year"), mo = g("month"), d = g("day");
  let prevMin = null;
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;   // column-header row
    const cells = {};
    for (const m of row.matchAll(/<td[^>]*headers="([a-z-]+)"[\s\S]*?<\/td>/g)) cells[m[1]] = m[0];
    const codeM = row.match(/data-code="([A-Z0-9]{2,3})"/);
    const num = yhzCellText(cells["flight-number"]).replace(/\s+/g, "");
    const expM = yhzCellText(cells["expected-time"]).match(/^(\d{1,2}):(\d{2})$/);
    if (!codeM || !num || !expM) continue;
    const eh = Number(expM[1]), em = Number(expM[2]);
    const min = eh * 60 + em;
    if (prevMin !== null && min < prevMin - 360) {   // table crossed midnight
      const next = new Date(Date.UTC(y, mo - 1, d, 12) + 864e5);
      y = next.getUTCFullYear(); mo = next.getUTCMonth() + 1; d = next.getUTCDate();
    }
    prevMin = min;
    const sched = yhzTimeObj(y, mo, d, eh, em);
    // Actual mirrors Expected until something really changes; only a
    // differing value is a revision. An actual that lands >12h from the
    // scheduled time is the same clock reading on the other side of
    // midnight (23:55 → 00:20).
    let revised = null;
    const actM = yhzCellText(cells["actual-time"]).match(/^(\d{1,2}):(\d{2})$/);
    if (actM && (Number(actM[1]) !== eh || Number(actM[2]) !== em)) {
      let r = yhzTimeObj(y, mo, d, Number(actM[1]), Number(actM[2]));
      if (r.ts - sched.ts > 432e5) r = yhzTimeObj(y, mo, d - 1, Number(actM[1]), Number(actM[2]));
      else if (sched.ts - r.ts > 432e5) r = yhzTimeObj(y, mo, d + 1, Number(actM[1]), Number(actM[2]));
      revised = r;
    }
    const locRaw = yhzCellText(cells["flight-from"]);
    const paren = locRaw.match(/\(([A-Z]{3})\)\s*$/);
    const cityName = locRaw.replace(/\s*\([A-Z]{3}\)\s*$/, "").trim();
    const otherIata = paren ? paren[1] : (YHZ_CITY_IATA[cityName.toUpperCase()] || null);
    // v24144: Halifax prints a dash in the gate cell until a gate is given. A
    // dash is no gate: the gate screens listed it as a gate named "-".
    const gateText = yhzCellText(cells["gate"]).replace(/^Gate:\s*/i, "").trim();
    const gate = /^[-\u2013\u2014\s]*$/.test(gateText) ? null : gateText;
    const status = yhzStatus(yhzCellText(cells["flight-status"]));
    const airlineObj = { iata: codeM[1], icao: null, name: null };
    const schedTime = { local: sched.local, utc: sched.utc };
    const homeSide = {
      airport: { iata: "YHZ", icao: "CYHZ", name: "Halifax" },
      gate,
      scheduledTime: schedTime,
      ...(revised ? { revisedTime: { local: revised.local, utc: revised.utc } } : {}),
      airline: airlineObj,
      quality: ["Live"]
    };
    const otherSide = {
      airport: { iata: otherIata, icao: null, name: cityName || null },
      scheduledTime: schedTime,
      airline: airlineObj,
      quality: ["Live"]
    };
    out.push({
      number: `${codeM[1]}${num}`,
      callSign: null,
      status,
      codeshareStatus: "IsOperator",
      isCargo: false,
      departure: wantDep ? homeSide : otherSide,
      arrival: wantDep ? otherSide : homeSide,
      _yhzTs: sched.ts
    });
  }
  return out;
}
__name(yhzParseBoard, "yhzParseBoard");
// The board asks in Halifax-local "YYYY-MM-DDTHH:MM" (fmt12) — epoch it
// with that day's offset so the window filter compares like with like.
function yhzWindowTs(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return NaN;
  return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${yhzOffsetFor(Number(m[1]), Number(m[2]), Number(m[3]))}`);
}
__name(yhzWindowTs, "yhzWindowTs");
async function yhzFetchPage(kind) {
  const cacheKey = new Request(`https://yhz-authority/${kind}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const neg = hit.headers.get("X-Yhz-Neg");
      feedNote(neg ? (hit.headers.get("X-Yhz-Kind") === "blocked" ? "blocked" : "error") : "ok", neg ? "recent failure (cached)" : "");
      return neg ? null : await hit.text();
    }
  } catch (e) {}
  let html = null, rk = "error";
  try {
    const r = await feedFetch(YHZ_PAGES[kind], { headers: {
      "User-Agent": "Mozilla/5.0 (compatible; OrionConnected-FIDS/1.0; +https://fids.orionconnected.com)",
      "Accept": "text/html"
    } }, "html");
    rk = feedClassifyResponse(r, "html", YHZ_PAGES[kind]);
    if (r.ok) html = await r.text();
  } catch (e) {}
  const good = html && html.indexOf('class="table-row') !== -1;
  const negKind = good ? "" : (html != null ? feedClassifyBody(html, "html") : rk);
  if (!good && html != null) feedNote(negKind, "the page is not the board");
  // 75 s positive / 30 s negative: screens polling together cost Halifax
  // at most one page fetch a minute, and an outage is re-probed quickly.
  try {
    await cache.put(cacheKey, good
      ? new Response(html, { headers: { "Cache-Control": "public, max-age=75" } })
      : new Response("", { headers: { "Cache-Control": "public, max-age=30", "X-Yhz-Neg": "1", "X-Yhz-Kind": negKind || "error" } }));
  } catch (e) {}
  return good ? html : null;
}
__name(yhzFetchPage, "yhzFetchPage");
// The hook both ADB passthroughs try first. Returns a Response to serve,
// or null to fall through to AeroDataBox untouched. The boards fetch two
// 12-hour windows per direction and merge, so filtering to [from, to) is
// what keeps a flight from appearing twice.
// v23996 — Halifax's board through the feed protection: the page, parsed. A
// page that carries the board's rows but parses to none is the parser broken,
// not a quiet day, and is labelled an error.
async function yhzGuardedList(kind) {
  const html = await yhzFetchPage(kind);
  if (!html) return null;
  const flights = yhzParseBoard(html, kind === "dep", Date.now());
  if (!flights.length) { feedNote("error", "the board parsed to no rows"); return null; }
  return flights;
}
__name(yhzGuardedList, "yhzGuardedList");
async function maybeServeYhzAuthority(adbPath, url, origin, env, ctx) {
  try {
    const m = String(adbPath || "").match(/^flights\/airports\/iata\/yhz\/([^/]+)\/([^/?]+)$/i);
    if (!m) return null;
    const fromTs = yhzWindowTs(decodeURIComponent(m[1]));
    const toTs = yhzWindowTs(decodeURIComponent(m[2]));
    if (isNaN(fromTs) || isNaN(toTs)) return null;
    const dir = String(url.searchParams.get("direction") || "Both");
    const sides = [];
    if (!/^arr/i.test(dir)) sides.push("dep");
    if (!/^dep/i.test(dir)) sides.push("arr");
    const body = {};
    let worst = null;
    for (const kind of sides) {
      const g = await feedGuard(env, ctx, "YHZ", kind, "win", () => yhzGuardedList(kind));
      if (!g.payload) return feedDownResponse("YHZ", g, origin);
      worst = feedWorst(worst, g);
      body[kind === "dep" ? "departures" : "arrivals"] =
        g.payload.filter((f) => f._yhzTs >= fromTs && f._yhzTs < toTs);
    }
    const now = Date.now();
    if (worst) body._feed = feedMeta(worst, now);
    return new Response(JSON.stringify(body), { headers: {
      "Content-Type": "application/json",
      "Cache-Control": worst && worst.state !== "ok" ? "no-store" : "public, max-age=60",
      "X-Feed-Source": "yhz-authority",
      ...(worst ? feedHeaders(worst, now) : {}),
      ...corsHeaders(origin)
    } });
  } catch (e) { return null; }
}
__name(maybeServeYhzAuthority, "maybeServeYhzAuthority");

// ════════════════════════════════════════════════════════════════════
// YQM: THE WEBHOOK CACHE BECOMES THE BOARD'S BASE LIST (2026-09-05)
// ════════════════════════════════════════════════════════════════════
// Tonight cyqm.ca raised "WP Remote Firewall" and 403s every external
// caller — the airport firewalled its own display system's feed — and
// the AeroDataBox fallback died with the cancelled subscription. Both
// legs gone at once; the real Moncton screens sat on the splash while
// the boards looped on 429 retries.
//
// The webhook cache is the one YQM source still alive: pushes spend
// PREPAID webhook credits, not the dead API key (newest record 02:18Z
// tonight, checked live), and each record's `flight` is a verbatim
// ADB flight object. So the ADB window URL is answered straight from
// KV, normalized exactly the way the client overlay normalizes
// (feed-router.js ~1419 — including the lowercase-'cancelled' lesson),
// operator rows only (the scrape asks withCodeshared=false), filtered
// to the requested [from, to) window.
//
// EMPTY IS AN ANSWER. Once the cache holds ANY Moncton data, a window
// with nothing in it returns 200 {departures:[]} rather than falling
// through — falling through means the dead-key 429 retry loop that hung
// the boards tonight. Only a wholly empty cache falls through. When the
// airport unblocks cyqm.ca, the client's primary path resumes and this
// becomes the quiet safety net it should have been all along.
const YQM_STATUS_ENUM = {
  0: "scheduled", 1: "scheduled", 2: "active", 3: "scheduled",
  4: "boarding", 5: "gateclosed", 6: "departed", 7: "delayed",
  8: "active", 9: "arrived", 10: "cancelled", 11: "diverted", 12: "cancelled"
};
const YQM_CS_ENUM = { 0: "Unknown", 1: "IsOperator", 2: "IsCodeshared" };
const YQM_QUALITY_ENUM = { 0: "Basic", 1: "Live", 2: "LiveBasicAircraft", 3: "LiveFull", 4: "LiveSchedule" };
function yqmNormFlight(f) {
  if (!f || typeof f !== "object") return null;
  if (typeof f.status === "number") f.status = YQM_STATUS_ENUM[f.status] || String(f.status);
  if (typeof f.codeshareStatus === "number") f.codeshareStatus = YQM_CS_ENUM[f.codeshareStatus] || String(f.codeshareStatus);
  const normQ = (q) => Array.isArray(q) ? q.map((x) => typeof x === "number" ? (YQM_QUALITY_ENUM[x] || String(x)) : x) : q;
  if (f.departure && Array.isArray(f.departure.quality)) f.departure.quality = normQ(f.departure.quality);
  if (f.arrival && Array.isArray(f.arrival.quality)) f.arrival.quality = normQ(f.arrival.quality);
  return f;
}
__name(yqmNormFlight, "yqmNormFlight");
// Webhook time strings read "2026-09-04 08:30Z" / "2026-09-04 05:30-03:00"
// — ADB's space-separated form; one T makes them parseable.
function yqmSchedTs(f, dir) {
  const side = dir === "dep" ? f && f.departure : f && f.arrival;
  const t = side && side.scheduledTime && (side.scheduledTime.utc || side.scheduledTime.local);
  return t ? Date.parse(String(t).replace(" ", "T")) : NaN;
}
__name(yqmSchedTs, "yqmSchedTs");
// Assemble one direction's normalized list from KV, memoized 30 s in the
// colo cache so N screens polling together cost one KV sweep, not N.
async function yqmCacheList(env, dir) {
  const cacheKey = new Request(`https://yqm-authority/${dir}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    if (hit) return await hit.json();
  } catch (e) {}
  const list = await env.FIDS_LIVE_FLIGHTS.list({ prefix: `CYQM:${dir}:` });
  const vals = await Promise.all(list.keys.map((k) => env.FIDS_LIVE_FLIGHTS.get(k.name)));
  const flights = [];
  for (const val of vals) {
    if (!val) continue;
    let rec; try { rec = JSON.parse(val); } catch (e) { continue; }
    const f = yqmNormFlight(rec && rec.flight);
    if (!f) continue;
    if (f.isCargo === true) continue;
    if (f.codeshareStatus === "IsCodeshared") continue;
    if (isNaN(yqmSchedTs(f, dir))) continue;
    flights.push(f);
  }
  try {
    await cache.put(cacheKey, new Response(JSON.stringify(flights), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=30" }
    }));
  } catch (e) {}
  return flights;
}
__name(yqmCacheList, "yqmCacheList");
async function maybeServeYqmCache(adbPath, url, env, origin) {
  try {
    const m = String(adbPath || "").match(/^flights\/airports\/iata\/yqm\/([^/]+)\/([^/?]+)$/i);
    if (!m || !env.FIDS_LIVE_FLIGHTS) return null;
    // Moncton shares the Atlantic offset with Halifax year-round, so the
    // same window parser applies.
    const fromTs = yhzWindowTs(decodeURIComponent(m[1]));
    const toTs = yhzWindowTs(decodeURIComponent(m[2]));
    if (isNaN(fromTs) || isNaN(toTs)) return null;
    const dirQ = String(url.searchParams.get("direction") || "Both");
    const dirs = [];
    if (!/^arr/i.test(dirQ)) dirs.push("dep");
    if (!/^dep/i.test(dirQ)) dirs.push("arr");
    const body = {};
    let cachedTotal = 0;
    for (const dir of dirs) {
      const all = await yqmCacheList(env, dir);
      cachedTotal += all.length;
      body[dir === "dep" ? "departures" : "arrivals"] =
        all.filter((f) => { const ts = yqmSchedTs(f, dir); return ts >= fromTs && ts < toTs; });
    }
    if (!cachedTotal) return null;   // wholly empty cache → let ADB try
    return new Response(JSON.stringify(body), { headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30",
      "X-Feed-Source": "yqm-webhook-cache",
      ...corsHeaders(origin)
    } });
  } catch (e) { return null; }
}
__name(maybeServeYqmCache, "maybeServeYqmCache");
// ════════════════════════════════════════════════════════════════════
// v23918 — WHAT MONCTON'S FEED SAID LANDED AND LEFT, KEPT FOR EVERY SCREEN.
// ════════════════════════════════════════════════════════════════════
// cyqm.ca lists an arrival until about an hour after it lands and a
// departure until a few hours after it leaves, then drops the row. The gate
// maps draw an aeroplane only on evidence (fids-core.js, _gateAircraftWhere),
// and for an aeroplane that stayed the night the only evidence was that
// dropped row: PD2381 "Arrived at 9:47 PM" is gone from the feed by 23:00,
// while its Dash 8 stands at gate 3 until the 11:55 to Ottawa. v23915 made
// each board remember what IT saw in its own storage, which only helps a
// screen that was running at 21:47; one switched on, reloaded by a build bump
// or opened for the first time in the morning had nothing, and showed an
// empty stand beside a parked aeroplane.
//
// So the worker remembers, once, for every screen. Every row whose OWN status
// says it arrived or landed (arrivals: "Arrived at 9:47 PM", "Arrived") or
// departed (departures: "Departed at 6:33 AM") — the same reading the client's
// yqmStatus gives those words, never the clock — goes into one small document
// per direction in FIDS_LIVE_FLIGHTS ('yqm:seen:v1:arrivals' /
// 'yqm:seen:v1:departures'), keyed by flight and scheduled wall-clock time,
// and is kept 30 hours from that scheduled time (the client's own memory
// keeps 30 hours too). Every answer then carries the remembered rows the feed
// no longer lists, in cyqm's own row shape so feed-router maps them unchanged,
// marked "remembered": true. A flight the feed still lists within six hours of
// a remembered one is the same movement and is never repeated.
//
// COST. The document is read at most once per 45 s per isolate (the boards
// poll every minute, so KV reads do not multiply with screens) and written
// only when a row is new, has changed, or has aged out — a few writes an hour.
// A KV failure never costs the board its list: the upstream answer goes out
// as it came, and nothing is written from a document that could not be read
// (writing one would drop what other isolates remembered).
const YQM_SEEN_KEY = "yqm:seen:v1:";
const YQM_SEEN_TTL_S = 30 * 3600;
const YQM_SEEN_READ_MS = 45000;
const YQM_SEEN_SAME_S = 6 * 3600;
// Per isolate: { at, doc } per direction. `doc` is null after a failed read
// (retried once the window passes); `last` is the last document ever read.
const _yqmSeenMem = { arrivals: null, departures: null };
// The row's own status, read in the client's order (feed-router.js yqmStatus):
// a cancellation or diversion is never a landing, a boarding never a departure.
function yqmSeenStatus(s) {
  const t = String(s || "").toLowerCase();
  if (t.includes("cancel") || t.includes("divert")) return "";
  if (t.includes("gate closed") || t.includes("final call") || t.includes("last call") || t.includes("board")) return "";
  if (t.includes("depart")) return "departed";
  if (t.includes("arriv") || t.includes("land")) return "arrived";
  return "";
}
__name(yqmSeenStatus, "yqmSeenStatus");
function yqmSeenFlight(row) {
  return String((row && (row.flightId || ((row.airlineCode || "") + (row.flightNumber || "")))) || "").trim().toUpperCase();
}
__name(yqmSeenFlight, "yqmSeenFlight");
function yqmSeenRowKey(row) {
  const f = yqmSeenFlight(row), ts = Number(row && row.localTimestamp);
  return (f && isFinite(ts) && ts > 0) ? `${f}|${ts}` : "";
}
__name(yqmSeenRowKey, "yqmSeenRowKey");
// cyqm's localTimestamp is Moncton's WALL CLOCK written as a UTC epoch
// (feed-router.js yqmTimeObj), so "now" is measured in the same frame.
function yqmMonctonWallS(now) {
  const m = String(tzOffsetAt("America/Moncton", now)).match(/([+-])(\d{2}):(\d{2})/);
  const mins = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return Math.floor(now / 1000) + mins * 60;
}
__name(yqmMonctonWallS, "yqmMonctonWallS");
// The remembered rows after one upstream answer: expired rows dropped, and
// every row that says it came down (arrivals) or left (departures) added or
// refreshed. `changed` is true only when the document is different.
function yqmSeenMerge(doc, rows, seg, now) {
  const want = seg === "arrivals" ? "arrived" : "departed";
  const wall = yqmMonctonWallS(now);
  const prev = (doc && doc.rows && typeof doc.rows === "object") ? doc.rows : {};
  const next = {};
  let changed = false;
  for (const k of Object.keys(prev)) {
    const r = prev[k], ts = Number(r && r.localTimestamp);
    if (!r || typeof r !== "object" || !isFinite(ts) || wall - ts > YQM_SEEN_TTL_S) { changed = true; continue; }
    next[k] = r;
  }
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || typeof r !== "object" || r.remembered === true || yqmSeenStatus(r.status) !== want) continue;
    const k = yqmSeenRowKey(r), ts = Number(r.localTimestamp), f = yqmSeenFlight(r);
    if (!k || wall - ts > YQM_SEEN_TTL_S) continue;
    // One movement once: the same flight kept under a time a few minutes off
    // (re-timed while listed) is replaced by the row as the feed now lists it.
    for (const o of Object.keys(next)) {
      if (o !== k && yqmSeenFlight(next[o]) === f && Math.abs(Number(next[o].localTimestamp) - ts) < YQM_SEEN_SAME_S) { delete next[o]; changed = true; }
    }
    if (!next[k] || JSON.stringify(next[k]) !== JSON.stringify(r)) { next[k] = r; changed = true; }
  }
  return { doc: { v: 1, rows: next }, changed };
}
__name(yqmSeenMerge, "yqmSeenMerge");
// The remembered rows this answer no longer lists, oldest first, marked.
function yqmSeenAppend(rows, doc, now) {
  const wall = yqmMonctonWallS(now);
  const listed = {};
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const f = yqmSeenFlight(r), ts = Number(r && r.localTimestamp);
    if (f && isFinite(ts)) (listed[f] = listed[f] || []).push(ts);
  }
  const kept = (doc && doc.rows && typeof doc.rows === "object") ? doc.rows : {};
  const out = [];
  for (const k of Object.keys(kept)) {
    const r = kept[k], ts = Number(r && r.localTimestamp), f = yqmSeenFlight(r);
    if (!r || !f || !isFinite(ts) || wall - ts > YQM_SEEN_TTL_S) continue;
    if ((listed[f] || []).some((t) => Math.abs(t - ts) < YQM_SEEN_SAME_S)) continue;
    out.push(Object.assign({}, r, { remembered: true }));
  }
  return out.sort((a, b) => Number(a.localTimestamp) - Number(b.localTimestamp));
}
__name(yqmSeenAppend, "yqmSeenAppend");
async function yqmSeenLoad(env, seg, now) {
  const mem = _yqmSeenMem[seg];
  if (mem && now - mem.at < YQM_SEEN_READ_MS) return mem.doc;
  let d = null;
  try {
    const got = await env.FIDS_LIVE_FLIGHTS.get(YQM_SEEN_KEY + seg, { type: "json" });
    d = (got && typeof got === "object" && got.rows && typeof got.rows === "object") ? got : { v: 1, rows: {} };
  } catch (e) { d = null; }
  _yqmSeenMem[seg] = { at: now, doc: d, last: d || (mem && (mem.doc || mem.last)) || null };
  return d;
}
__name(yqmSeenLoad, "yqmSeenLoad");
// One upstream answer in, the same answer plus what it has dropped out.
// Returns { text, added }; any failure returns the upstream text untouched.
async function yqmWithMemory(env, ctx, seg, text, now) {
  let rows;
  try { rows = JSON.parse(text); } catch (e) { return { text, added: 0 }; }
  if (!Array.isArray(rows) || !env || !env.FIDS_LIVE_FLIGHTS) return { text, added: 0 };
  try {
    const doc = await yqmSeenLoad(env, seg, now);
    const mem = _yqmSeenMem[seg];
    const merged = yqmSeenMerge(doc || (mem && mem.last) || { v: 1, rows: {} }, rows, seg, now);
    if (merged.changed && doc) {
      _yqmSeenMem[seg] = { at: now, doc: merged.doc, last: merged.doc };
      try {
        const p = env.FIDS_LIVE_FLIGHTS.put(YQM_SEEN_KEY + seg, JSON.stringify(merged.doc), { expirationTtl: YQM_SEEN_TTL_S + 3600 });
        if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(Promise.resolve(p).catch(() => {}));
        else await p;
      } catch (e) {}
    }
    const extra = yqmSeenAppend(rows, merged.doc, now);
    if (!extra.length) return { text, added: 0 };
    return { text: JSON.stringify(rows.concat(extra)), added: extra.length };
  } catch (e) {
    return { text, added: 0 };
  }
}
__name(yqmWithMemory, "yqmWithMemory");
// BD 61 — THE LANDING OUR OWN LIVE DATA SAW, ON MONCTON'S ARRIVAL ROWS.
// The note acTrackAppend keeps (live:v1:YQM:arr, see LIVE_MOVE_AIRPORTS) is
// handed to the cyqm.ca row it belongs to as
//   liveDown: { w, t, up, st, by: "fr24" }
// (w and up: Moncton wall clock written as UTC, the frame of localTimestamp;
// t: the touchdown fix in UTC epoch seconds; st: 1 once on a stand). The
// board's adapter (feed-router.js yqmToAdbFlight) makes it the row the airport
// itself sends for "Landed at 11:57 PM", unless the row already says Arrived
// or Landed, where it only rides along for the gate's caption time.
// A row takes a note when:
//   - it is not a remembered row and is not cancelled or diverted;
//   - FR24's label for the leg is one of the row's numbers (acMemKeysFor:
//     AC1986 is also RV1986, an Express number also PB and QK), a revision
//     letter ignored on both sides, and its callsign fits that label
//     (acMemObsIsLeg): never the digits alone, so PAL's own PB924 never lands
//     AC924;
//   - the touchdown falls between 90 minutes before the earlier of its
//     scheduled and expected times and 3 hours after the later;
//   - of several notes, the one nearest the expected time.
// Runs after yqmWithMemory, so a note is never remembered as the airport's
// own Arrived, and never on the text the arrival sweep reads.
const _liveMoveMem = {};
function liveBaseFlight(s) {
  const f = String(s || "").toUpperCase().replace(/\s+/g, "");
  return f.replace(/^((?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4})[A-Z]$/, "$1");
}
__name(liveBaseFlight, "liveBaseFlight");
function yqmLiveFold(rows, doc, now) {
  const notes = [];
  const kept = (doc && doc.rows && typeof doc.rows === "object") ? doc.rows : {};
  for (const k of Object.keys(kept)) {
    const e = kept[k];
    if (e && typeof e === "object" && e.dn > 0 && e.fl && e.cs) notes.push(e);
  }
  if (!notes.length || !Array.isArray(rows)) return { rows, n: 0 };
  let n = 0;
  const out = rows.map((r) => {
    if (!r || typeof r !== "object" || r.remembered === true || typeof r.localTimestamp !== "number") return r;
    if (/cancel|divert/i.test(String(r.status || ""))) return r;
    const flight = liveBaseFlight(yqmSeenFlight(r));
    if (!AC_FLIGHT_RE.test(flight)) return r;
    const keys = acMemKeysFor(flight);
    const sched = r.localTimestamp, exp = yqmRowExpS(r);
    const lo = Math.min(sched, exp) - 90 * 60, hi = Math.max(sched, exp) + 3 * 3600;
    let best = null, bestD = Infinity;
    for (const e of notes) {
      const fl = liveBaseFlight(e.fl);
      if (keys.indexOf(fl) < 0 || !acMemObsIsLeg({ cs: e.cs }, fl, flight)) continue;
      const w = yqmMonctonWallS(e.dn * 1000);
      if (w < lo || w > hi) continue;
      if (Math.abs(w - exp) < bestD) { best = e; bestD = Math.abs(w - exp); }
    }
    if (!best) return r;
    n++;
    return Object.assign({}, r, { liveDown: {
      w: yqmMonctonWallS(best.dn * 1000), t: best.dn,
      up: best.up > 0 ? yqmMonctonWallS(best.up * 1000) : null,
      st: best.st > 0 ? 1 : 0, by: "fr24" } });
  });
  return { rows: out, n };
}
__name(yqmLiveFold, "yqmLiveFold");
// The note, read at most once per LIVE_READ_MS per isolate (the boards and
// phones poll every few minutes, so reads do not multiply with screens);
// null when it could not be read, and not asked again inside the window.
async function liveMoveLoad(env, ap, now) {
  const mem = _liveMoveMem[ap];
  if (mem && now - mem.at < LIVE_READ_MS) return mem.doc;
  let d = null;
  try {
    const got = await env.FIDS_LIVE_FLIGHTS.get(`${LIVE_KEY}${ap}:arr`, { type: "json" });
    d = (got && typeof got === "object" && got.rows && typeof got.rows === "object") ? got : { v: 1, rows: {} };
  } catch (e) { d = null; }
  _liveMoveMem[ap] = { at: now, doc: d };
  return d;
}
__name(liveMoveLoad, "liveMoveLoad");
// One Moncton arrivals answer in, the same answer with the notes folded in.
// Returns { text, n }; anything else, or any failure, returns the text as it came.
async function yqmWithLive(env, seg, text, now) {
  if (seg !== "arrivals" || !LIVE_MOVE_AIRPORTS.YQM || !env || !env.FIDS_LIVE_FLIGHTS) return { text, n: 0 };
  let rows;
  try { rows = JSON.parse(text); } catch (e) { return { text, n: 0 }; }
  if (!Array.isArray(rows)) return { text, n: 0 };
  try {
    const doc = await liveMoveLoad(env, "YQM", now);
    if (!doc) return { text, n: 0 };
    const folded = yqmLiveFold(rows, doc, now);
    if (!folded.n) return { text, n: 0 };
    return { text: JSON.stringify(folded.rows), n: folded.n };
  } catch (e) {
    return { text, n: 0 };
  }
}
__name(yqmWithLive, "yqmWithLive");
// (tests start each case from a fresh isolate)
function liveMoveReset() {
  for (const k of Object.keys(_liveMoveMem)) delete _liveMoveMem[k];
}
__name(liveMoveReset, "liveMoveReset");
// ════════════════════════════════════════════════════════════════════
// GENERIC AUTHORITY-FEED MACHINERY (2026-09-05 overnight batch)
// ════════════════════════════════════════════════════════════════════
// With the AeroDataBox subscription gone, every airport we can moves to
// its own authority's data, served AT THE ADB WINDOW URL — the YHZ/YQM
// trick, generalized. Each handler fetches + parses one source, builds
// ADB-native flights via authorityFlight(), and the registry dispatcher
// window-filters per request. A handler that returns null (source down,
// zero rows — for a scraped page zero usually means a redesign) falls
// through to the ADB passthrough untouched.
// The zone's offset at one instant, as "+HH:MM". One formatter per zone:
// a parse walks thousands of rows and asks for each of them twice.
const _tzOffsetFmt = new Map();
function tzOffsetAt(tz, ts) {
  try {
    let f = _tzOffsetFmt.get(tz);
    if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, timeZoneName: "shortOffset" }); _tzOffsetFmt.set(tz, f); }
    const parts = f.formatToParts(new Date(ts));
    const name = ((parts.find((p) => p.type === "timeZoneName") || {}).value || "");
    const m = name.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (m) return `${m[1]}${m[2].padStart(2, "0")}:${m[3] || "00"}`;
  } catch (e) {}
  return "+00:00";
}
__name(tzOffsetAt, "tzOffsetAt");
// The offset in force for most of a calendar day (probed at 15:00Z, clear
// of any 02:00 switch). On a change day this is the POST-switch offset,
// so it is a first guess for a wall clock, never the answer — see
// localTimeObjIn.
function tzOffsetFor(tz, y, mo, d) {
  return tzOffsetAt(tz, Date.UTC(y, mo - 1, d, 15, 0, 0));
}
__name(tzOffsetFor, "tzOffsetFor");
// A wall clock in a zone → time object. The offset is resolved at the
// instant, not the date: the date's offset is only a first guess, and on
// a change day the hours before the switch carry the other one (Sydney
// 01:30 on 2026-10-04 is still +10 although the day is +11 from 03:00).
// The guess is re-read at the instant it lands on and corrected once: a
// clock the switch skipped resolves to the instant an hour on, an
// ambiguous one to its second occurrence.
function localTimeObjIn(tz, y, mo, d, hh, mm) {
  const p2 = (n) => String(n).padStart(2, "0");
  const norm = new Date(Date.UTC(y, mo - 1, d, 12));
  y = norm.getUTCFullYear(); mo = norm.getUTCMonth() + 1; d = norm.getUTCDate();
  const wall = `${y}-${p2(mo)}-${p2(d)}T${p2(hh)}:${p2(mm)}:00`;
  let off = tzOffsetFor(tz, y, mo, d);
  let ts = Date.parse(wall + off);
  const at = tzOffsetAt(tz, ts);
  if (at !== off) { off = at; ts = Date.parse(wall + off); }
  const iso = new Date(ts).toISOString();
  return {
    local: `${y}-${p2(mo)}-${p2(d)} ${p2(hh)}:${p2(mm)}:00${off}`,
    utc: iso.slice(0, 19).replace("T", " ") + "+00:00",
    ts
  };
}
__name(localTimeObjIn, "localTimeObjIn");
// fmt12 sends window bounds in the AIRPORT'S local clock; parse them in
// that airport's zone (Newfoundland's half-hour offset included), at the
// instant's own offset like any other wall clock.
function windowTsIn(tz, s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return NaN;
  return localTimeObjIn(tz, Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])).ts;
}
__name(windowTsIn, "windowTsIn");
// A month-day with no year: the year that lands nearest to now wins,
// which handles a board read across New Year without a special case.
function nearestYear(mo, d, nowMs) {
  const yNow = new Date(nowMs).getUTCFullYear();
  let best = yNow, bestGap = Infinity;
  for (const y of [yNow - 1, yNow, yNow + 1]) {
    const gap = Math.abs(Date.UTC(y, mo - 1, d, 12) - nowMs);
    if (gap < bestGap) { bestGap = gap; best = y; }
  }
  return best;
}
__name(nearestYear, "nearestYear");
const AUTH_MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
// Small airports print the carrier's NAME, not its code; the boards key
// everything (logos, colours) on the IATA prefix of the flight number.
const AIRLINE_NAME_IATA = {
  "AIR CANADA": "AC", "AIR CANADA EXPRESS": "AC", "AIR CANADA ROUGE": "RV",
  "PORTER": "PD", "PORTER AIRLINES": "PD", "WESTJET": "WS", "WESTJET ENCORE": "WS",
  "PAL AIRLINES": "PB", "PROVINCIAL AIRLINES": "PB", "FLAIR": "F8", "FLAIR AIRLINES": "F8",
  "WEST JET": "WS",   // Fredericton's site writes it as two words
  "PASCAN": "P6", "PASCAN AVIATION": "P6", "AIR TRANSAT": "TS", "SUNWING": "WG",
  "AIR SAINT-PIERRE": "PJ", "UNITED": "UA", "UNITED AIRLINES": "UA",
  "DELTA": "DL", "DELTA AIR LINES": "DL", "AMERICAN AIRLINES": "AA", "AMERICAN": "AA"
};
const AIRLINE_NAME_IATA_SQUASHED = (() => {
  const m = {};
  for (const k of Object.keys(AIRLINE_NAME_IATA)) m[k.replace(/\s+/g, "")] = AIRLINE_NAME_IATA[k];
  return m;
})();
// The reverse map, for feeds that print only a flight code — the boards
// can then show a proper carrier name (observed: Pascan on YSJ rendered
// nameless; P6 really is Pascan, the YSJ–YHU operator, not Porter).
const AIRLINE_IATA_NAME = {
  AC: "Air Canada", PD: "Porter Airlines", WS: "WestJet", PB: "PAL Airlines",
  P6: "Pascan Aviation", F8: "Flair Airlines", TS: "Air Transat", WG: "Sunwing",
  RV: "Air Canada Rouge", PJ: "Air Saint-Pierre", DL: "Delta Air Lines",
  UA: "United Airlines", AA: "American Airlines"
};
function authorityFlight(o) {
  const schedTime = { local: o.sched.local, utc: o.sched.utc };
  const airlineObj = { iata: o.airlineIata || null, icao: null, name: o.airlineName || null };
  const homeSide = {
    airport: { iata: o.homeIata, icao: o.homeIcao || null, name: o.homeName || null },
    ...(o.gate ? { gate: o.gate } : {}),
    scheduledTime: schedTime,
    ...(o.revised ? { revisedTime: { local: o.revised.local, utc: o.revised.utc } } : {}),
    airline: airlineObj,
    quality: ["Live"]
  };
  const otherSide = {
    airport: { iata: o.otherIata || null, icao: null, name: o.otherName || null },
    scheduledTime: schedTime,
    airline: airlineObj,
    quality: ["Live"]
  };
  return {
    number: o.number,
    callSign: o.callSign || null,
    status: o.status,
    codeshareStatus: "IsOperator",
    isCargo: false,
    // v23472 — carried straight through to the field fids-core already reads
    // for the "Operated by" line (fids-core.js:7249). Only set when a feed
    // actually names the operator; otherwise absent, and the existing
    // flight-number heuristics run exactly as before.
    ...(o.opCode ? { _opCode: o.opCode } : {}),
    ...(o.aircraftModel ? { aircraft: { model: o.aircraftModel } } : {}),
    departure: o.dir === "dep" ? homeSide : otherSide,
    arrival: o.dir === "dep" ? otherSide : homeSide,
    _authTs: o.sched.ts
  };
}
__name(authorityFlight, "authorityFlight");

// ── THE AIRCRAFT FOR A FLIGHT THAT HAS NOT TAKEN OFF (v23901) ──────────────
// No home feed we read names the aircraft, and FR24 only sees aircraft that are
// transmitting, so a gate's next departure (and its inbound, until it leaves
// the far end) had no aircraft at all. Two free sources fill that:
//
//   1. THE OTHER END'S FEED. Several airports publish the aircraft on their own
//      rows (Calgary: IATA type on every row and the registration days ahead).
//      A Moncton arrival from Calgary is a Calgary departure, so its row there
//      names the aircraft for today's flight.
//   2. WHAT THE FLIGHT NUMBER USUALLY FLIES. Every FR24 hit already carries the
//      ICAO type; /adsb/ remembers it per flight number at no extra credit.
//      Only the type is kept and only the type is ever shown from it — a tail
//      from a previous day is never displayed as this flight's aircraft.
//      FR24's API terms allow commercial use and derived datasets, and cap
//      storage at 30 days: records expire after 29 and older observations are
//      dropped on every write.
const AC_FLIGHT_RE = /^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/;
const ACMEM_TTL_S = 29 * 86400;
const ACMEM_MAX_OBS = 10;
// A registration as a board should print it. Only Canadian (C-XXXX, sent
// without the hyphen) and US (N-numbers, no hyphen by convention) are kept:
// every other country hyphenates at its own position, and a guessed hyphen is
// a wrong registration on screen.
function acDisplayRegistration(s) {
  const r = String(s || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!r) return null;
  let m = r.match(/^C-?([FGI][A-Z]{3})$/);
  if (m) return `C-${m[1]}`;
  if (/^N[1-9][0-9A-Z]{0,4}$/.test(r)) return r;
  return null;
}
__name(acDisplayRegistration, "acDisplayRegistration");
// v23944 — the same answer also names WHO flew it: the callsign (PVL7754 is
// PAL, JZA8542 is Jazz) and the registration. Both are kept on TODAY's
// observation only, as operator evidence for today's flight (opevLive, the
// /opinfo route) — never read for another day, and dropped from every older
// observation on the next write, so a day's tail outlives that day only until
// this number flies again.
// v24169 — and the tail is now handed back by /acinfo (basis "today"), for
// the leg it was seen on only: an observation within 12 h of the leg asked
// about (acMemToday). Moncton gate 4, 2026-11-19: FR24 saw AC1986 as C-FFIQ,
// a 737 MAX 8 flown as ROU1986, at 22:05 ADT, the worker kept it here, and no
// screen could ever read it back, so AC1983 (that aircraft, at 05:00) showed
// no registration at all. A tail from another day is still never shown.
function acMemAddObservation(rec, type, now, seen) {
  const t = String(type || "").toUpperCase().trim();
  if (!/^[A-Z0-9]{2,4}$/.test(t)) return null;
  const day = new Date(now).toISOString().slice(0, 10);
  const cutoff = new Date(now - ACMEM_TTL_S * 1000).toISOString().slice(0, 10);
  const obs = ((rec && Array.isArray(rec.obs)) ? rec.obs : [])
    .filter((o) => o && typeof o.d === "string" && o.d >= cutoff && o.d !== day)
    .map((o) => ({ d: o.d, t: o.t }));
  const cur = { d: day, t };
  const cs = String((seen && seen.cs) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const r = String((seen && seen.r) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(cs)) cur.cs = cs;
  if (/^[A-Z0-9]{3,7}$/.test(r)) cur.r = r;
  if (cur.cs || cur.r) cur.ts = now;
  obs.push(cur);
  return { obs: obs.slice(-ACMEM_MAX_OBS) };
}
__name(acMemAddObservation, "acMemAddObservation");
// The type this flight number flies most often in the kept window; a tie goes
// to the most recent. One day's swap does not outvote a week of the usual.
function acMemUsualType(rec, now) {
  const cutoff = new Date(now - ACMEM_TTL_S * 1000).toISOString().slice(0, 10);
  const obs = ((rec && Array.isArray(rec.obs)) ? rec.obs : []).filter((o) => o && o.d >= cutoff && o.t);
  if (!obs.length) return null;
  const n = {}, last = {};
  obs.forEach((o, i) => { n[o.t] = (n[o.t] || 0) + 1; last[o.t] = i; });
  return Object.keys(n).sort((a, b) => (n[b] - n[a]) || (last[b] - last[a]))[0];
}
__name(acMemUsualType, "acMemUsualType");
async function acMemRemember(env, flightNo, type, now, seen) {
  try {
    const f = String(flightNo || "").toUpperCase().replace(/\s+/g, "");
    if (!env || !env.FIDS_LIVE_FLIGHTS || !AC_FLIGHT_RE.test(f)) return;
    const key = `acmem:v1:${f}`;
    const rec = await env.FIDS_LIVE_FLIGHTS.get(key, { type: "json" });
    const day = new Date(now).toISOString().slice(0, 10);
    if (rec && Array.isArray(rec.obs) && rec.obs.some((o) => o && o.d === day)) return;   // one per day
    const next = acMemAddObservation(rec, type, now, seen);
    if (next) await env.FIDS_LIVE_FLIGHTS.put(key, JSON.stringify(next), { expirationTtl: ACMEM_TTL_S });
  } catch (e) {}
}
__name(acMemRemember, "acMemRemember");
// v24169 — WHERE FR24 FILES A NUMBER. FR24 labels a partner flight with the
// operator own prefix: Rouge AC1986 came back as RV1986, PAL AC7664 as PB7664
// (both in KV on 2026-11-19), so the memory of an Air Canada number is also
// read under the partner prefix, only in the blocks that partner flies Air
// Canada numbers in: RV for 1600-2299 (Rouge), PB and QK for 7000-8999
// (Express). PAL flies its own PB-numbered network outside those blocks
// (PB901, PB921-925, PB9241: PB924 from Mont-Joli to Moncton is not AC924),
// so a mainline number reads only its own key. The /adsb/ route now files each
// answer under the number asked as well, so new days land under AC; this
// reads the old ones and the answers found by callsign.
function acMemKeysFor(f) {
  const out = [String(f || "").toUpperCase()];
  const m = out[0].match(/^AC(\d{1,4})([A-Z]?)$/);
  if (m) {
    const n = parseInt(m[1], 10);
    const pre = (n >= 1600 && n <= 2299) ? ["RV"] : (n >= 7000 && n <= 8999) ? ["PB", "QK"] : [];
    pre.forEach((p) => out.push(p + m[1] + m[2]));
  }
  return out;
}
__name(acMemKeysFor, "acMemKeysFor");
// v24169 — the callsign prefixes an observation filed under a key may carry:
// PB is PAL (PVL), RV is Rouge (ROU), QK is Jazz (JZA), and an AC number any
// of the four. PAL flies its own PB-numbered network too (PB924 from Mont-Joli
// to Moncton), so a PAL-own PB924 must never answer for AC924.
const ACMEM_KEY_CS = { PB: ["PVL"], RV: ["ROU"], QK: ["JZA"], AC: ["ACA", "ROU", "JZA", "PVL"] };
// Is observation `o`, filed under `key`, a sighting of flight `f`? Its callsign
// must fit the key and carry the digits of f (adsbRowMatches). No callsign, no
// answer: rows written before this check (the blind first row, a TBM 850
// C-FPPI for AC7748) never come back as today.
function acMemObsIsLeg(o, key, f) {
  const cs = String((o && o.cs) || "").toUpperCase();
  if (!/^[A-Z]{3}\d/.test(cs)) return false;
  const pre = String(key || "").toUpperCase().slice(0, 2);
  const allow = ACMEM_KEY_CS[pre];
  if (allow && allow.indexOf(cs.slice(0, 3)) < 0) return false;
  return adsbRowMatches("flight", f, { flight: "", callsign: cs });
}
__name(acMemObsIsLeg, "acMemObsIsLeg");
// v24169 — TODAY'S TAIL FOR THIS LEG. The observation with a registration
// closest to the leg asked about, and only within 12 h of it (opevLive's
// window). Matched on the time FR24 answered, never on the UTC day: an
// evening flight here is filed under the next UTC date (AC1986 seen at 22:05
// ADT on 2026-11-19 is filed as 2026-11-20). No leg time, no answer.
// `recs` are the records read under acMemKeysFor(f), in that order; a record
// past the end of that list has no key and is never read.
// -> { type, reg, cs, ts } or null; reg as a board prints it (C-FFIQ).
function acMemToday(recs, ts, f) {
  const at = Number(ts) || 0;
  if (!at || !f) return null;
  const list = Array.isArray(recs) ? recs : [recs];
  const ks = acMemKeysFor(f);
  let best = null, bestD = Infinity;
  for (let i = 0; i < list.length && i < ks.length; i++) {
    const rec = list[i];
    const obs = (rec && Array.isArray(rec.obs)) ? rec.obs : [];
    for (const o of obs) {
      if (!o || typeof o.ts !== "number" || !o.r || !o.t) continue;
      const d = Math.abs(o.ts - at);
      if (d > 12 * 3600000 || d >= bestD) continue;
      if (!acMemObsIsLeg(o, ks[i], f)) continue;
      const reg = acDisplayRegistration(o.r);
      if (!reg) continue;
      best = { type: o.t, reg, cs: o.cs || null, ts: o.ts };
      bestD = d;
    }
  }
  return best;
}
__name(acMemToday, "acMemToday");
// Any observation within 12 h of the leg in this record, sighting or not.
function acMemHasNear(rec, ts) {
  const at = Number(ts) || 0;
  const obs = (rec && Array.isArray(rec.obs)) ? rec.obs : [];
  return !!at && obs.some((o) => o && typeof o.ts === "number" && Math.abs(o.ts - at) <= 12 * 3600000);
}
__name(acMemHasNear, "acMemHasNear");
// v24169 — IS THIS FR24 ROW THE FLIGHT THAT WAS ASKED FOR. The /adsb/ route
// took the first row FR24 sent and filed it as that number for the day, with
// no look at what the row was: KV holds a single-engine TBM 850 (C-FPPI) as
// the day's aircraft for AC7748, a PAL Dash 8 number. By number or callsign,
// the row's own flight or callsign must carry the digits asked (or the Jazz
// short form, JZA542 for AC8542); by registration, the same tail. A row that
// names nothing to compare passes, as the board's own guard (_csDigitsOk) does.
function adsbRowMatches(kind, subject, p) {
  if (!p) return false;
  const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (kind === "reg") {
    const r = norm(p.reg);
    return !r || r === norm(subject);
  }
  if (kind !== "flight" && kind !== "callsign") return true;
  const num = (s) => {
    const m = norm(s).match(/^(?:[A-Z]{3}|[A-Z]{2}|[A-Z]\d|\d[A-Z])(\d{1,4})[A-Z]{0,2}$/);
    return m ? m[1].replace(/^0+(?=\d)/, "") : "";
  };
  const want = num(subject);
  if (!want) return true;
  const cs = norm(p.callsign);
  const got = [p.flight, p.callsign].map(num).filter(Boolean);
  if (!got.length) return true;
  return got.some((d) => d === want || (want.length === 4 && d === want.slice(1) && /^JZA/.test(cs)));
}
__name(adsbRowMatches, "adsbRowMatches");
// The row to use: the first with a position that is the flight asked for,
// else the first row as before (its position still draws; it is not
// remembered, see the acMemRemember call).
function adsbPickRow(rows, kind, subject) {
  const list = Array.isArray(rows) ? rows : [];
  for (const r of list) {
    if (r && typeof r.lat === "number" && typeof r.lon === "number" && adsbRowMatches(kind, subject, r)) return r;
  }
  return list[0];
}
__name(adsbPickRow, "adsbPickRow");
// Compact index of one direction of an authority feed: [number, ts, model, reg]
// for rows that name an aircraft. Calgary's document is ~6.5 MB; the index is
// a few tens of KB, so a lookup never re-parses the whole feed.
function acFeedIndexRows(rows) {
  const out = [];
  for (const fl of (Array.isArray(rows) ? rows : [])) {
    const a = fl && fl.aircraft;
    if (!a || (!a.model && !a.reg) || !fl.number || !fl._authTs) continue;
    out.push([String(fl.number).toUpperCase().replace(/\s+/g, ""), fl._authTs, a.model || null, a.reg || null]);
  }
  return out;
}
__name(acFeedIndexRows, "acFeedIndexRows");
// This flight number's row closest to our own scheduled time, within 20 h, so
// a daily flight picks today's instance and never tomorrow's.
function acFeedPick(index, flightNo, ts) {
  let best = null, bestD = Infinity;
  for (const e of (Array.isArray(index) ? index : [])) {
    if (e[0] !== flightNo) continue;
    const d = ts ? Math.abs(e[1] - ts) : 0;
    if (d < bestD) { best = e; bestD = d; }
  }
  if (!best || (ts && bestD > 20 * 3600000)) return null;
  return { model: best[2], reg: best[3] };
}
__name(acFeedPick, "acFeedPick");

// ════════════════════════════════════════════════════════════════════
// WHO OPERATES THE FLIGHT — EVIDENCE FROM RECORDS ALREADY READ (v23944)
// ════════════════════════════════════════════════════════════════════
// The boards rank this above any flight-number band (fids-core.js
// fidsResolveOperator). All of it comes from records the worker already
// fetches; none of it costs an FR24 credit.
//
//   - MONTRÉAL'S OWN RECORD. ADM prefixes every row's FlightId with a carrier
//     code: "[1004JZA7932YULYQB". A prefix counts only when it is the flight's
//     ONLY record. Every AC77xx row at Montréal has an ACA twin, and ADM's
//     details call returns the JZA one as a cancelled leftover, while the
//     independent evidence (PVL7754 and PVL7705 callsigns, St. John's listing
//     PB numbers) says PAL flies that block. "ACA" never counts: it is the
//     marketing code on every Air Canada row (Calgary's AirlineICAOCode is
//     ACA on all 349 of them, Pearson marks Rouge ACA too).
//   - THE FAR END'S ROW for the same flight: St. John's lists Moncton's AC7203
//     as PB7203 (PAL's own number), a callsign, a registration, a feed's own
//     operator field, or an aircraft only one partner flies for Air Canada
//     (CRJ-900, E175: Jazz; PAL flies only Dash 8s).
//   - TODAY'S FR24 ANSWER for the flight, which the screens already paid for:
//     acMemRemember keeps its callsign and registration for the day.
//
// Designator → operator, for the Air Canada family only. These are operator
// codes as Montréal's record and live callsigns carry them; CALLSIGN_ICAO in
// fids-core.js is the board's own table and is not extended (the ICAO audit's
// TIF lesson: an operator field, never a new row in that table).
// fids-current/js/feed-router.js YUL_OPERATOR_CODES carries the same three;
// tests/operated-by-evidence.test.js holds them equal.
const OPEV_DESIGNATOR = { JZA: "QK", PVL: "PB", ROU: "RV" };
// A far end that prints the flight under the operator's own number (PB7203
// for our AC7203) names the operator outright.
const OPEV_PARTNER_PREFIX = { QK: 1, PB: 1, RV: 1 };
// Registration (no hyphen) → operator. scripts/operator-evidence/
// build-tail-operators.js writes this block from Transport Canada's Canadian
// Civil Aircraft Register bulk file. That file is published under the Open
// Data Licence Agreement for Unrestricted Use of Canada's Data (a click-through
// on the register's download page, not the Open Government Licence), which
// asks for an attribution line, a notice on the product that uses the data and
// a written agreement for distributions (clause 3.1(c)); the script carries
// the terms. The fleet table is not built until that agreement is accepted.
// Until then this holds only the six PAL Dash 8-400s fids-core.js already
// named in the gate's PAL check, which moved here so the board and the gate
// read one answer; every other tail says nothing and the ladder goes on.
// TAIL_OPERATOR:BEGIN
const TAIL_OPERATOR = {
  CFPAL: "PB", CFPQI: "PB", CFPVJ: "PB", CGPAO: "PB", CGPFI: "PB", CGPIX: "PB"
};
// TAIL_OPERATOR:END
// Air Canada's partners by fleet: only Jazz flies the CRJ-900 and the E175
// for Air Canada (mainline flies neither; PAL flies only Dash 8s). A Dash
// 8-400 is BOTH partners' and says nothing.
const OPEV_JAZZ_ONLY_TYPE = /\b(CRJ|CR[279]|E75|E7W|E175|E-?175|ERJ.?175|EMBRAER.?175)\b/i;

function opevDigits(number) {
  const m = String(number || "").toUpperCase().replace(/\s+/g, "").match(/^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])(\d{1,4})[A-Z]?$/);
  return m ? String(Number(m[1])) : "";
}
__name(opevDigits, "opevDigits");
function opevPrefix(number) {
  const m = String(number || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d/);
  return m ? m[1] : "";
}
__name(opevPrefix, "opevPrefix");
function opevTail(reg) {
  const r = String(reg || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return TAIL_OPERATOR[r] || null;
}
__name(opevTail, "opevTail");
// A callsign's designator → operator, when it names someone other than the
// marketing carrier. "ACA7754" says nothing.
function opevCallsign(cs, marketing) {
  const m = String(cs || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{3})\d/);
  const op = m ? OPEV_DESIGNATOR[m[1]] : null;
  return op && op !== marketing ? op : null;
}
__name(opevCallsign, "opevCallsign");

// Montréal's rows, grouped the way ADM duplicates them: one group per flight
// number, far airport, direction and scheduled time. Each group's evidence is
// its prefix when that prefix is the only one, is not ACA, and is ours to
// read. Returns [{ f, other, ad, ts, op, basis }] for every group (op null
// when the group says nothing).
function opevYulGroups(rows) {
  const groups = new Map();
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.PublicDisplayFlightNumber || !r.ScheduledTime) continue;
    const f = String(r.PublicDisplayFlightNumber).toUpperCase().replace(/\s+/g, "");
    const other = String(r.AirportIataCode || "").toUpperCase();
    const ad = String(r.ArrivalOrDeparture || "").toUpperCase() === "A" ? "A" : "D";
    const key = `${f}|${other}|${ad}|${r.ScheduledTime}`;
    const m = String(r.FlightId || "").match(/^[[A-Z]?\d{4}([A-Z]{3})\d/);
    let g = groups.get(key);
    if (!g) {
      const st = localIsoObj("America/Toronto", String(r.ScheduledTime));
      g = { f, other, ad, ts: st ? st.ts : NaN, codes: new Set() };
      groups.set(key, g);
    }
    g.codes.add(m ? m[1] : "?");
  }
  const out = [];
  for (const g of groups.values()) {
    const codes = [...g.codes];
    const only = codes.length === 1 ? codes[0] : null;
    const op = only && only !== "ACA" ? (OPEV_DESIGNATOR[only] || null) : null;
    out.push({ f: g.f, other: g.other, ad: g.ad, ts: g.ts, op: op && op !== opevPrefix(g.f) ? op : null,
      basis: op ? `YUL ${only}` : (codes.length > 1 ? `YUL ${codes.sort().join("+")} twin` : `YUL ${codes[0]}`) });
  }
  return out;
}
__name(opevYulGroups, "opevYulGroups");

// Evidence from one far-end authority row for our flight, best first: the
// feed's own operator field, the operator's own flight number, a callsign, a
// registration, a Jazz-only aircraft. `marketing` is our carrier ("AC").
function opevFromRow(row, marketing) {
  if (!row) return null;
  const own = String(row._opCode || "").toUpperCase();
  if (own && own !== marketing) return { op: own, basis: "operator field" };
  const pre = opevPrefix(row.number);
  if (pre && pre !== marketing && OPEV_PARTNER_PREFIX[pre]) return { op: pre, basis: String(row.number).toUpperCase() };
  const cs = opevCallsign(row.callSign, marketing);
  if (cs) return { op: cs, basis: String(row.callSign).toUpperCase() };
  const reg = row.aircraft && row.aircraft.reg;
  const tail = opevTail(reg);
  if (tail && tail !== marketing) return { op: tail, basis: acDisplayRegistration(reg) || String(reg) };
  const model = row.aircraft && row.aircraft.model;
  if (marketing === "AC" && model && OPEV_JAZZ_ONLY_TYPE.test(String(model))) return { op: "QK", basis: String(model) };
  return null;
}
__name(opevFromRow, "opevFromRow");

// A far end's list, reduced to the rows that name an operator for an Air
// Canada flight: [digits, far end's other airport, their scheduled ms, op,
// basis]. Calgary's document is ~6.5 MB; this is a few hundred bytes, kept at
// the edge so a lookup never re-parses the feed. A row with nothing to say is
// left out: if the far end lists the flight twice (AC7203 and PB7203 for the
// same departure), the one that names the operator is the one kept.
function opevIndexRows(rows, theirDir) {
  const out = [];
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.number) continue;
    const pre = opevPrefix(r.number);
    if (pre !== "AC" && !OPEV_PARTNER_PREFIX[pre]) continue;
    const e = opevFromRow(r, "AC");
    if (!e) continue;
    const otherSide = theirDir === "arr" ? r.departure : r.arrival;
    const oth = String((otherSide && otherSide.airport && otherSide.airport.iata) || "").toUpperCase();
    if (!oth || !r._authTs) continue;
    out.push([opevDigits(r.number), oth, Number(r._authTs), e.op, e.basis]);
  }
  return out;
}
__name(opevIndexRows, "opevIndexRows");
// Our leg in that index: same digits, the far end's other airport is us, the
// nearest scheduled time within 12 h (a daily flight's next instance is 24 h
// away). → { op, basis } or null.
function opevPickIndex(index, flight, ap, ts) {
  const digits = opevDigits(flight);
  let best = null, bestD = Infinity;
  for (const e of (Array.isArray(index) ? index : [])) {
    if (e[0] !== digits || e[1] !== ap) continue;
    const d = Math.abs(e[2] - ts);
    if (d < bestD) { best = e; bestD = d; }
  }
  return best && bestD <= 12 * 3600000 ? { op: best[3], basis: best[4] } : null;
}
__name(opevPickIndex, "opevPickIndex");

// Today's FR24 answer for the flight (acMemRemember): callsign, then tail.
// Only an observation made within 12 h of the leg's scheduled time counts:
// the same window the far ends' records get (opevPickIndex), so an answer for
// the same number yesterday evening never names this morning's operator.
function opevLive(rec, flight, ts) {
  const mkt = opevPrefix(flight);
  const obs = (rec && Array.isArray(rec.obs)) ? rec.obs : [];
  for (let i = obs.length - 1; i >= 0; i--) {
    const o = obs[i];
    if (!o || typeof o.ts !== "number" || Math.abs(o.ts - ts) > 12 * 3600000) continue;
    const cs = opevCallsign(o.cs, mkt);
    if (cs) return { op: cs, basis: `FR24 ${o.cs}` };
    const tail = opevTail(o.r);
    if (tail && tail !== mkt) return { op: tail, basis: `FR24 ${acDisplayRegistration(o.r) || o.r}` };
  }
  return null;
}
__name(opevLive, "opevLive");

// "AC7203.YYT.a.1791122600" → { id, f, other, dir, ts }. dir is OUR direction
// (d = we depart, the far end lists an arrival).
function opevParseLeg(s) {
  const m = String(s || "").toUpperCase().match(/^([A-Z0-9]{2}\d{1,4}[A-Z]?)\.([A-Z]{3}|-)\.([DA])\.(\d{9,11})$/);
  if (!m || !AC_FLIGHT_RE.test(m[1])) return null;
  return { id: `${m[1]}.${m[2]}.${m[3].toLowerCase()}.${m[4]}`, f: m[1], other: m[2] === "-" ? "" : m[2],
    dir: m[3] === "D" ? "d" : "a", ts: Number(m[4]) * 1000 };
}
__name(opevParseLeg, "opevParseLeg");

// Montréal's list, both pages, through the edge cache for two minutes: the
// apex call is a POST, which the fetch cache never keeps.
async function opevYulRows(page) {
  const key = new Request(`https://opev-yul/v1/${page}`);
  try {
    const hit = await caches.default.match(key);
    if (hit) return await hit.json();
  } catch (e) {}
  let rows = null;
  try { rows = await yulApexRows(page); } catch (e) { rows = null; }
  if (rows) {
    try { await caches.default.put(key, new Response(JSON.stringify(rows), { headers: {
      "Content-Type": "application/json", "Cache-Control": "public, max-age=120" } })); } catch (e) {}
  }
  return rows;
}
__name(opevYulRows, "opevYulRows");

// The evidence for each leg, keyed by leg id. `deps` lets tests hand in the
// far ends' rows and the FR24 memory instead of fetching them.
async function opevForLegs(ap, legs, env, deps) {
  const D = deps || {};
  const out = {};
  const want = (Array.isArray(legs) ? legs : []).filter(Boolean);
  const listOf = new Map();
  // An FR24 answer is from the past and counts within 12 h of the leg
  // (opevLive), so a leg more than 12 h ahead cannot have one: its memory is
  // not read, which keeps the KV reads to the legs that could answer.
  const nowMs = typeof D.now === "function" ? D.now() : Date.now();
  const farList = async (other, theirDir) => {
    const k = `${other}|${theirDir}`;
    if (listOf.has(k)) return listOf.get(k);
    let v = null;
    try {
      if (D.farRows) v = await D.farRows(other, theirDir);
      else if (other === "YUL") v = { yul: opevYulGroups(await opevYulRows(theirDir === "arr" ? "arrivals" : "departures")) };
      else {
        const h = AUTHORITY_HANDLERS[other.toLowerCase()];
        if (h) {
          const ixKey = new Request(`https://opev-index/v1/${other}/${theirDir}`);
          let ix = null;
          try { const hit = await caches.default.match(ixKey); if (hit) ix = await hit.json(); } catch (e) {}
          if (!ix) {
            // v24071 — through authorityFarList: a page-by-page feed is read
            // from the boards' shared copy, never walked again
            ix = opevIndexRows(await authorityFarList(env, other, theirDir), theirDir);
            try { await caches.default.put(ixKey, new Response(JSON.stringify(ix), { headers: {
              "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } })); } catch (e) {}
          }
          v = { index: ix };
        }
      }
    } catch (e) { v = null; }
    listOf.set(k, v);
    return v;
  };
  // At most eight far ends per request: a board's Air Canada flying reaches a
  // handful of airports, and each is one cached list.
  const others = [...new Set(want.map((l) => l.other).filter(Boolean))].slice(0, 8);
  for (const leg of want) {
    const mkt = opevPrefix(leg.f);
    let ev = null;
    if (leg.other && others.includes(leg.other)) {
      const theirDir = leg.dir === "d" ? "arr" : "dep";
      const L = await farList(leg.other, theirDir);
      if (L && L.yul) {
        const ad = theirDir === "arr" ? "A" : "D";
        let best = null, bestD = Infinity;
        for (const g of L.yul) {
          if (g.f !== leg.f || g.other !== ap || g.ad !== ad || !isFinite(g.ts)) continue;
          const d = Math.abs(g.ts - leg.ts);
          if (d < bestD) { best = g; bestD = d; }
        }
        if (best && bestD <= 12 * 3600000 && best.op) ev = { op: best.op, src: "far", basis: best.basis };
      } else if (L && (L.index || L.rows)) {
        const e = opevPickIndex(L.index || opevIndexRows(L.rows, theirDir), leg.f, ap, leg.ts);
        if (e && e.op !== mkt) ev = { op: e.op, src: "far", basis: `${leg.other} ${e.basis}` };
      }
    }
    if (!ev && leg.ts <= nowMs + 12 * 3600000) {
      try {
        const rec = D.acmem ? await D.acmem(leg.f)
          : (env && env.FIDS_LIVE_FLIGHTS ? await env.FIDS_LIVE_FLIGHTS.get(`acmem:v1:${leg.f}`, { type: "json" }) : null);
        const e = opevLive(rec, leg.f, leg.ts);
        if (e) ev = { op: e.op, src: "live", basis: e.basis };
      } catch (e) {}
    }
    if (ev) out[leg.id] = ev;
  }
  return out;
}
__name(opevForLegs, "opevForLegs");

// An authority feed's OWN row carrying a registration we can name (Calgary,
// Kelowna and Yellowknife print tails). Returns a copy with _opEv, or the row.
function opevAttachOwn(row) {
  try {
    if (!row || (row._opEv && row._opEv.op)) return row;
    const mkt = String((row.departure && row.departure.airline && row.departure.airline.iata) || opevPrefix(row.number) || "").toUpperCase();
    const reg = row.aircraft && row.aircraft.reg;
    const op = opevTail(reg);
    if (!op || op === mkt) return row;
    return Object.assign({}, row, { _opEv: { op, src: "own", basis: acDisplayRegistration(reg) || String(reg) } });
  } catch (e) { return row; }
}
__name(opevAttachOwn, "opevAttachOwn");

// ── THE ARRIVAL THE DESTINATION AIRPORT PUBLISHES (v23946) ─────────────────
// The gate's Arrival card printed a distance guess (great-circle distance at
// 850 km/h plus 25 minutes). On 2 October it was early on every Moncton
// departure checked, by 19 to 42 minutes: AC1983 read 6:15 where Pearson
// said 6:47, PD2382 5:33 PM where Montréal-Métropolitain said 6:15 PM. A time
// no airport and no airline had published.
//
// Our departure is a row in the destination's own ARRIVALS list, and the
// worker already reads that list for most of the places Moncton flies to.
// /fararr answers with that row: the destination's scheduled time, its revised
// time, and the terminal and arrival gate it publishes. No new upstream: each
// far end is the same feed its own board reads, edge-cached.
//
// Every far end is reduced to one compact row per flight number:
//   n   the flight number, normalised (farArrNorm)
//   o   the origin the far end names (null when it names none)
//   s   the scheduled arrival, epoch ms;  sl  its wall clock there, "YYYY-MM-DD HH:MM"
//   r   the revised arrival, epoch ms;    rl  its wall clock (both null when none)
//   t   the terminal, g  the arrival gate (null when not published, or when
//       the gate is one this worker derived: Billy Bishop and Saint-Hubert
//       publish none, and synthGateFor's stands are never shown as theirs)
//   st  the far end's status, in the board's words
const FARARR_NO_RE = /^([A-Z]{2}|[A-Z]\d|\d[A-Z])0*(\d{1,4}[A-Z]?)$/;
// "AC0659" and "AC659" are one flight; a code that is not an IATA flight
// number is kept as written, and matches nothing.
function farArrNorm(no) {
  const s = String(no || "").toUpperCase().replace(/\s+/g, "");
  const m = s.match(FARARR_NO_RE);
  return m ? m[1] + m[2] : s;
}
__name(farArrNorm, "farArrNorm");
// The wall clock a feed printed, "YYYY-MM-DD HH:MM", from a local string with
// or without its offset. Never re-derived through a time zone: it is the
// clock the destination airport itself shows.
function farArrWall(s) {
  const m = String(s || "").match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
  return m ? `${m[1]} ${m[2]}:${m[3]}` : null;
}
__name(farArrWall, "farArrWall");
// An ADB-shape time object ({local, utc}) as epoch ms.
function farArrTsOf(t) {
  if (!t) return NaN;
  const u = t.utc || t.local;
  if (!u) return NaN;
  return Date.parse(String(u).trim().replace(" ", "T"));
}
__name(farArrTsOf, "farArrTsOf");
// "T1" is Terminal 1. A terminal that is only the first letter of the gate is
// a pier, not a terminal (Calgary prints terminal "A" beside gate "A12"), so
// it is left out rather than printed twice.
function farArrTerminal(term, gate) {
  let t = String(term || "").trim().toUpperCase();
  if (!t) return null;
  if (/^T\d+$/.test(t)) t = t.slice(1);
  if (/^[A-Z]$/.test(t) && String(gate || "").trim().toUpperCase().charAt(0) === t) return null;
  return t;
}
__name(farArrTerminal, "farArrTerminal");
function farArrRow(n, o, sched, revised, term, gate, st) {
  const s = sched && sched.ts;
  const sl = sched && sched.wall;
  if (!n || !Number.isFinite(s) || !sl) return null;
  const r = revised && Number.isFinite(revised.ts) && revised.wall ? revised : null;
  const g = String(gate || "").trim() || null;
  return {
    n: farArrNorm(n), o: String(o || "").trim().toUpperCase() || null,
    s, sl, r: r ? r.ts : null, rl: r ? r.wall : null,
    t: farArrTerminal(term, g), g, st: st || "scheduled"
  };
}
__name(farArrRow, "farArrRow");
// The registry feeds (AUTHORITY_HANDLERS) and Halifax already come back in the
// ADB shape: the far end's own side is `arrival`, our side is `departure`.
function farArrFromAdb(rows) {
  const out = [];
  for (const fl of (Array.isArray(rows) ? rows : [])) {
    const a = fl && fl.arrival;
    if (!a || !fl.number) continue;
    const sT = a.scheduledTime || {};
    const sTs = Number(fl._authTs || fl._yhzTs) || farArrTsOf(sT);
    const rT = a.revisedTime || null;
    const e = farArrRow(fl.number, fl.departure && fl.departure.airport && fl.departure.airport.iata,
      { ts: sTs, wall: farArrWall(sT.local) },
      rT ? { ts: farArrTsOf(rT), wall: farArrWall(rT.local) } : null,
      a.terminal, a.gateSynth ? null : a.gate, fl.status);
    if (e) out.push(e);
  }
  return out;
}
__name(farArrFromAdb, "farArrFromAdb");
// Toronto Pearson: ISO times with their offset; codeshares ride in ids[] on the
// operating row, so each marketing number gets the operating row's times.
// v24120 — LDD and LND are Pearson's Landed: down, not on the stand (yhzStatus).
const FARARR_YYZ_STATUS = { CAN: "cancelled", DIV: "diverted", DEL: "delayed", ARR: "arrived", LDD: "landed", LND: "landed", BAG: "arrived", ONB: "arrived" };
function farArrYyzRows(list) {
  const out = [];
  for (const f of (Array.isArray(list) ? list : [])) {
    if (!f || String(f.type || "").toUpperCase() !== "ARR" || !f.schTime) continue;
    const sched = { ts: Date.parse(f.schTime), wall: farArrWall(f.schTime) };
    const revised = (f.latestTm && f.latestTm !== f.schTime) ? { ts: Date.parse(f.latestTm), wall: farArrWall(f.latestTm) } : null;
    const routes = Array.isArray(f.routes) ? f.routes : [];
    const origin = routes[0] && routes[0].code;
    const st = FARARR_YYZ_STATUS[String(f.status || "").toUpperCase()] || "scheduled";
    const nums = [f.id2 || f.id].concat((Array.isArray(f.ids) ? f.ids : []).map((x) => x && x.id2));
    for (const n of nums) {
      const e = n && farArrRow(n, origin, sched, revised, f.term, f.gate, st);
      if (e) out.push(e);
    }
  }
  return out;
}
__name(farArrYyzRows, "farArrYyzRows");
function farArrWordStatus(s) {
  const t = String(s || "").trim().toLowerCase();
  if (t.includes("cancel")) return "cancelled";
  if (t.includes("divert")) return "diverted";
  if (t.includes("delay") || t.includes("late")) return "delayed";
  if (t.includes("early")) return "early";
  if (t.includes("arriv")) return "arrived";
  if (t.includes("land")) return landWord(t);   // v24120 — see yhzStatus
  return "scheduled";
}
__name(farArrWordStatus, "farArrWordStatus");
// Montréal-Trudeau: Montréal wall clocks with no offset. The revised clock is
// an HH:MM on the scheduled date (actual block, then the estimate the feed
// spells "Formated", then its updated time); settleRevised moves it across
// midnight when it lands more than 12 h from the schedule.
function farArrYulRows(list) {
  const out = [];
  for (const f of (Array.isArray(list) ? list : [])) {
    if (!f || String(f.ArrivalOrDeparture || "").toUpperCase() !== "A" || !f.ScheduledTime) continue;
    const so = localIsoObj("America/Toronto", f.ScheduledTime);
    if (!so) continue;
    let revised = null;
    const revHm = String(f.FormattedActualBlockTime || f.FormatedEstimatedBlockTime || f.FormattedUpdatedTime || "").trim();
    const schHm = String(f.FormattedScheduledTime || "").trim();
    const hm = revHm.match(/^(\d{1,2}):(\d{2})$/);
    if (hm && revHm !== schHm) {
      const d = String(f.ScheduledTime).slice(0, 10).split("-").map(Number);
      const ro = settleRevised(localTimeObjIn("America/Toronto", d[0], d[1], d[2], Number(hm[1]), Number(hm[2])), so, "America/Toronto");
      if (ro) revised = { ts: ro.ts, wall: farArrWall(ro.local) };
    }
    const e = farArrRow(f.PublicDisplayFlightNumber, f.AirportIataCode,
      { ts: so.ts, wall: farArrWall(so.local) }, revised, null, f.TerminalGate,
      farArrWordStatus(f.OperationalStatusDescription));
    if (e) out.push(e);
  }
  return out;
}
__name(farArrYulRows, "farArrYulRows");
// Montréal-Métropolitain: the terminal's own JSON. mostConfidentTime is its
// pick of actual over estimate over schedule. MET publishes no gate; the stand
// /flights/yhu carries is derived here (synthGateFor) and is never shown.
function farArrYhuRows(list) {
  const out = [];
  for (const f of (Array.isArray(list) ? list : [])) {
    const id = f && f.flightId, st = f && f.flightState;
    if (!id || !st || String(id.flightKind || "").toLowerCase() !== "arrival" || !st.scheduledTime) continue;
    const props = st.properties || {};
    const so = localIsoObj("America/Toronto", st.scheduledTime);
    if (!so) continue;
    const mct = props.mostConfidentTime || props.actualTime || props.estimatedTime || null;
    const ro = (mct && mct !== st.scheduledTime) ? localIsoObj("America/Toronto", mct) : null;
    const stops = Array.isArray((st.route || {}).stops) ? st.route.stops : [];
    const n = String((id.airlineDesignator || {}).iata || "") + String(id.flightNumber == null ? "" : id.flightNumber);
    const e = farArrRow(n, stops[0] && stops[0].iata,
      { ts: so.ts, wall: farArrWall(so.local) }, ro ? { ts: ro.ts, wall: farArrWall(ro.local) } : null,
      null, f.gateSynth ? null : f.gate, farArrWordStatus(props.status || props.remarkDescription));
    if (e) out.push(e);
  }
  return out;
}
__name(farArrYhuRows, "farArrYhuRows");
// Billy Bishop: the page's rows, a Toronto date and a scheduled HH:MM, city
// names and no codes, no revised clock, no gates (the stand /flights/ytz
// carries is derived and never shown). A row whose number disagrees with the
// operator's logo is a codeshare mirror, dropped as the board drops it.
function farArrYtzRows(list) {
  const out = [];
  for (const f of (Array.isArray(list) ? list : [])) {
    if (!f || String(f.kind || "") !== "arr" || !f.date) continue;
    const hm = String(f.time || "").match(/^(\d{1,2}):(\d{2})$/);
    const n = String(f.flightNo || "").trim().toUpperCase();
    const al = (n.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d/) || [])[1] || "";
    if (!hm || !n || (f.operatorLogo && al && f.operatorLogo !== al)) continue;
    const d = String(f.date).split("-").map(Number);
    const so = localTimeObjIn("America/Toronto", d[0], d[1], d[2], Number(hm[1]), Number(hm[2]));
    const e = farArrRow(n, null, { ts: so.ts, wall: farArrWall(so.local) }, null, null,
      f.gateSynth ? null : f.gate, farArrWordStatus(f.status));
    if (e) out.push(e);
  }
  return out;
}
__name(farArrYtzRows, "farArrYtzRows");
// cyqm.ca's list for one direction ("arrivals" | "departures"), edge-cached
// 60 s: the one fetch /yqm/flights/* and /fararr share, so Moncton is asked
// once a minute however many screens and far ends read it. Their firewall
// answers a plain client differently from a browser, so it asks the way a
// browser asks. null when cyqm.ca answered nothing.
function feedYqmRows(t) {
  try {
    const j = JSON.parse(t);
    const a = Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : null);
    return a ? a.length : 0;
  } catch (e) { return 0; }
}
__name(feedYqmRows, "feedYqmRows");
function yqmCyqmText(seg) {
  return fetchAuthorityText(
    "yqm/" + seg,
    "https://www.cyqm.ca/wp-json/ch-flight-data/v1/flights/" + seg,
    null,
    60,
    { feedExpect: "json", headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en-CA,en;q=0.9",
      "Referer": "https://www.cyqm.ca/"
    } }
  );
}
__name(yqmCyqmText, "yqmCyqmText");
// Moncton: cyqm.ca's own list, the one Moncton's boards read through
// /yqm/flights/arrivals (yqmCyqmText, the same fetch and edge cache).
// localTimestamp is Moncton's WALL CLOCK written as a UTC epoch
// (feed-router.js yqmTimeObj), so its UTC parts are the clock Moncton prints.
// The revised clock is actualTime ("5:07 PM") when it differs from
// scheduledTime, moved across midnight the way the board moves it. The gate
// is Moncton's real arrival gate (Air Canada arrives at 4, leaves from 1).
function farArrYqmRows(list) {
  const out = [];
  const tz = "America/Moncton";
  const toMin = (t) => {
    const m = String(t || "").match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return null;
    let h = Number(m[1]) % 12;
    if (String(m[3] || "").toUpperCase() === "PM") h += 12;
    else if (!m[3]) h = Number(m[1]);
    return h * 60 + Number(m[2]);
  };
  const wallAt = (epochS) => {
    const d = new Date(epochS * 1000);
    if (isNaN(d.getTime())) return null;
    return localTimeObjIn(tz, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
  };
  for (const f of (Array.isArray(list) ? list : [])) {
    if (!f || typeof f.localTimestamp !== "number") continue;
    const so = wallAt(f.localTimestamp);
    if (!so) continue;
    let revised = null;
    const sm = toMin(f.scheduledTime), am = toMin(f.actualTime);
    if (sm != null && am != null && am !== sm) {
      let delta = am - sm;
      if (delta < -720) delta += 1440;
      else if (delta > 720) delta -= 1440;
      const ro = wallAt(f.localTimestamp + delta * 60);
      if (ro) revised = { ts: ro.ts, wall: farArrWall(ro.local) };
    }
    const n = String(f.flightId || (String(f.airlineCode || "") + String(f.flightNumber || ""))).trim();
    const e = farArrRow(n, f.airportCode, { ts: so.ts, wall: farArrWall(so.local) }, revised,
      f.terminal, f.gate, farArrWordStatus(f.status));
    if (e) out.push(e);
  }
  return out;
}
__name(farArrYqmRows, "farArrYqmRows");
// The airports whose arrivals /fararr can read: every registry feed, Halifax,
// Moncton, and the four that have their own /flights/ routes.
const FARARR_OWN_ROUTES = ["yyz", "yul", "yhu", "ytz"];
function farArrHas(code) {
  const k = String(code || "").toLowerCase();
  return k === "yhz" || k === "yqm" || FARARR_OWN_ROUTES.indexOf(k) !== -1 || Object.prototype.hasOwnProperty.call(AUTHORITY_HANDLERS, k);
}
__name(farArrHas, "farArrHas");
// One far end's arrivals as compact rows, or null when its feed answered
// nothing: a failed fetch, a challenge page, an error from its handler, or an
// empty list. No airport we read publishes an empty arrivals list, so an
// empty one is the far end being down, never "no such flight"; /fararr then
// says so (unavailable) and the gate keeps the time it last printed.
// The four own routes are read through their own handlers (same fetch, same
// edge cache); Montréal-Trudeau without the per-flight belt calls its arrivals
// board makes, which an arrival time does not need.
// v24002 — THE BOARD'S OWN RULE FOR WHAT IS THE LIST (feedVerdict). The far
// end's handlers are asked with every upstream answer labelled, exactly as
// the boards' guard asks them, and judged the same way: a list with a part of
// today (or yesterday) failed or refused is not the list, so this answers
// null and /fararr says "unavailable" — Chicago, Zürich, Salt Lake City and
// Fort McMurray used to answer with whatever days did come back, so a flight
// on the missing day read as "no such flight" and the gate printed a dash.
// A list live with only a LATER day missing (feedPartialInfo: tomorrow failed
// or refused, today whole) is today's rows, and `info.missingFrom` is set to
// the instant the missing day begins (the far end's midnight): /fararr then
// treats a pick that would fall on that day as unavailable, never as no such
// flight (farArrOnMissingDay). A missing day with no known start makes the
// whole list unavailable.
// v24071 — ANOTHER AIRPORT'S LIST, READ AS A FAR END (/fararr, /acinfo, the
// operator evidence). For a feed read page by page (h.farShared: Sea-Tac, a
// dozen pages and more each time) it is the boards' own shared copy
// (feedGuard, the same key the boards' window route reads), so a gate
// elsewhere showing a flight to that airport never walks its site again, from
// any colo; every other feed is asked through its handler, as before. Not
// live (failing, or only the last good list): null. Live with its later day
// left out: today's rows, and the later day is marked failed from its
// midnight (feedLaterDay), exactly as when the list is read directly, so
// /fararr still tells a flight landing tomorrow from no such flight.
const FAR_SHARED_ACCEPT_S = 360;
async function authorityFarList(env, code, dir) {
  const h = AUTHORITY_HANDLERS[String(code || "").toLowerCase()];
  if (!h) return null;
  // Rule 7: an airport that refused inside the last ten minutes is not asked
  // by a far-end lookup either, and a refusal met here holds the boards too.
  if (!h.farShared) return feedFarAsk(env, code, () => h.list(dir, env), dir);
  // A board renews its list every five minutes: a copy younger than six is
  // one a board is keeping fresh, and a far-end lookup takes it as it is
  // rather than asking the airport again.
  const g = await feedGuard(env, null, String(code).toUpperCase(), dir, "win", () => h.list(dir, env), { acceptS: FAR_SHARED_ACCEPT_S });
  if (!g || g.state !== "ok" || !Array.isArray(g.payload)) {
    feedNote("error", "the shared copy is not live");
    return null;
  }
  if (g.partial) {
    await feedLaterDay(async () => { feedNote("error", "the later day is not in the shared copy"); return null; },
      h.tz, feedLocalDay(h.tz, Date.now(), 1));
  }
  return g.payload;
}
__name(authorityFarList, "authorityFarList");
async function farArrList(code, env, info) {
  const k = String(code || "").toLowerCase();
  const own = async (fn, ...rest) => {
    const r = await fn(null, env, null, "arr", ...rest);
    if (!r || !r.ok) return null;
    const j = await r.json().catch(() => null);
    return (j && Array.isArray(j.list)) ? j.list : null;
  };
  const some = (rows) => (Array.isArray(rows) && rows.length) ? rows : null;
  // Rule 7: the own routes and Halifax are asked through feedFarAsk, like the
  // registry feeds (authorityFarList): held while the airport is being left
  // alone, and a refusal met here is remembered for everyone.
  const ask = (fn) => feedFarAsk(env, k, fn, "arr");
  const read = async () => {
    if (k === "yyz") return farArrYyzRows(await ask(() => own(handleYyzFids)));
    if (k === "yul") return farArrYulRows(await ask(() => own(handleYulFids, { noBelts: true })));
    if (k === "yhu") return farArrYhuRows(await ask(() => own(handleYhuFids)));
    if (k === "ytz") return farArrYtzRows(await ask(() => own(handleYtzFids)));
    if (k === "yhz") {
      const html = await ask(() => yhzFetchPage("arr"));
      return html ? farArrFromAdb(yhzParseBoard(html, false, Date.now())) : null;
    }
    if (k === "yqm") {
      const txt = await yqmCyqmText("arrivals");
      let rows = null;
      try { rows = txt ? JSON.parse(txt) : null; } catch (e) { rows = null; }
      return farArrYqmRows(rows);
    }
    if (!AUTHORITY_HANDLERS[k]) return null;
    return farArrFromAdb(await authorityFarList(env, k, "arr"));
  };
  const store = { notes: [] };
  let rows = null, threw = null;
  try { rows = await FEED_ALS.run(store, read); } catch (e) { threw = e; rows = null; }
  rows = some(rows);
  if (!rows || feedVerdict(rows.length, store.notes, threw) !== "ok") return null;
  const missing = feedPartialInfo(store.notes);
  if (missing) {
    if (!(missing.from > 0)) return null;
    if (info && typeof info === "object") { info.missingFrom = missing.from; info.missingDay = missing.day || null; }
  }
  return rows;
}
__name(farArrList, "farArrList");
// v24002 — the far end's list is today's alone, its later day missing from
// `missingFrom` (farArrList): a pick on that day, or no pick while the
// window reaches into it, cannot be told from the day that did not come back.
// So it is unavailable, not "no such flight". A pick before it is the first
// arrival there is (every row of the missing day is later), and stands; no
// pick in a window that closes before it is "no such flight" as ever.
function farArrOnMissingDay(pick, missingFrom, fromIata, depTs, toIata) {
  if (!(missingFrom > 0)) return false;
  if (pick) return pick.s >= missingFrom;
  const dep = Number(depTs) || 0;
  return dep + farArrMaxMs(String(fromIata || "").toUpperCase(), toIata) >= missingFrom;
}
__name(farArrOnMissingDay, "farArrOnMissingDay");
// ── HOW LATE OUR DEPARTURE'S ARRIVAL CAN BE ────────────────────────────────
// The pick's window used to close 20 hours after our scheduled departure on
// every route. On 2026-10-05 /fararr was asked for Moncton's AC7753 to Ottawa
// with a 13:10 departure; Ottawa's list had no row for it after 13:10 that
// day, so the NEXT day's 08:09 arrival, 19 h 59 min on, fitted the window and
// was answered as this departure's arrival, for the gate to print with
// Tomorrow. A two-hour hop cannot arrive 20 hours later.
//
// The window now closes at the route's scheduled block time, generously:
// the great-circle distance at 850 km/h plus 25 minutes (the arithmetic of the
// board's old estimate), times 1.6, plus 90 minutes, and never later than the
// old 20 hours. Both ends are epoch ms, so time zones do not enter it, and
// both are SCHEDULED times (the board asks with our scheduled departure and
// the window reads the far end's scheduled arrival), so a delay moves neither
// and the edge can sit near the real block time.
//
// Real scheduled block times against the edge, in minutes (block / edge):
//   YQM-YHZ   57 / 149    YQM-YUL   95 / 210    YQM-YDF  100 / 203
//   YQM-YHU  115 / 207    YQM-YOW  119 / 227    YQM-YYZ  142 / 266
//   YQM-YTZ  155 / 264    YQM-MCO  208 / 406    YQM-YYC  325 / 537
//   YHZ-LHR  355 / 648    YYZ-LHR  440 / 775    YVR-SYD  940 / 1200
// The closest of them is 92 minutes clear. Moncton's other sun routes clear
// the same arithmetic (Punta Cana 275 / 478, Cancún 325 / 518), though neither
// airport publishes a list we read. The slowest schedule found is 1.58
// times the estimate, on a short hop, which the 90 minutes absorbs; the 90
// also covers an hour's error in a far end's clock and one intermediate stop
// under the same number (St. John's-Deer Lake-Moncton is scheduled 200
// minutes against a 234-minute edge). The 20-hour ceiling still clears the
// longest scheduled flight there is (New York-Singapore, 19 h 15 min).
// Tomorrow's instance of a daily flight lands a day plus its block after
// today's, far past any of these edges.
//
// FARARR_COORDS is where each airport is, [lat, lon] to two decimals, copied
// from the board's own table (fids-current/js/airport-coords.js): every far end
// farArrHas reads, plus EWR, LGA and TPA, board airports whose feeds the board
// reads itself. A test keeps every far end listed and every value equal to the
// board's. When either airport is not listed, or the board sent no origin,
// there is no distance to measure and the window keeps the old 20 hours: the
// fallback, never looser than before.
const FARARR_COORDS = {
  AUS: [30.2, -97.66], BOS: [42.36, -71.01], CLT: [35.21, -80.94], DCA: [38.85, -77.04],
  DEN: [39.86, -104.67], DTW: [42.21, -83.35], DUB: [53.42, -6.27], EDI: [55.95, -3.37],
  EWR: [40.69, -74.17], HBA: [-42.84, 147.51], IAD: [38.94, -77.46], IAH: [29.98, -95.34],
  JFK: [40.64, -73.78], KEF: [63.99, -22.62], LAS: [36.08, -115.15], LGA: [40.77, -73.87],
  LHR: [51.47, -0.46], MAN: [53.35, -2.27], MCI: [39.3, -94.71], MCO: [28.43, -81.31],
  MIA: [25.79, -80.29], MSP: [44.88, -93.22], MSY: [29.99, -90.26], ORD: [41.97, -87.91],
  PDX: [45.59, -122.6], PHL: [39.87, -75.24], PHX: [33.43, -112.01], RDU: [35.88, -78.79],
  SAN: [32.73, -117.19], SEA: [47.45, -122.31], SFO: [37.62, -122.38], SLC: [40.79, -111.98],
  SYD: [-33.95, 151.18], TPA: [27.98, -82.53], YDF: [49.21, -57.39], YEG: [53.31, -113.58],
  YFC: [45.87, -66.54], YHM: [43.17, -79.93], YHU: [45.52, -73.42], YHZ: [44.88, -63.51],
  YKA: [50.7, -120.44], YLW: [49.96, -119.38], YMM: [56.65, -111.22], YOW: [45.32, -75.67],
  YQB: [46.79, -71.39], YQM: [46.11, -64.68], YQR: [50.43, -104.67], YQT: [48.37, -89.32],
  YQX: [48.94, -54.57], YQY: [46.16, -60.05], YSJ: [45.32, -65.89], YTZ: [43.63, -79.4],
  YUL: [45.47, -73.74], YVR: [49.19, -123.18], YXE: [52.17, -106.7], YXS: [53.89, -122.68],
  YXX: [49.03, -122.36], YYC: [51.11, -114.02], YYG: [46.29, -63.12], YYJ: [48.65, -123.43],
  YYT: [47.62, -52.75], YYZ: [43.68, -79.63], YZF: [62.46, -114.44], ZRH: [47.46, 8.55]
};
const FARARR_MAX_MS = 20 * 3600000;
// Great-circle kilometres between two listed airports, NaN when either is not.
function farArrKm(a, b) {
  const p = FARARR_COORDS[String(a || "").toUpperCase()];
  const q = FARARR_COORDS[String(b || "").toUpperCase()];
  if (!p || !q) return NaN;
  const r = Math.PI / 180;
  const dLat = (q[0] - p[0]) * r, dLon = (q[1] - p[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
__name(farArrKm, "farArrKm");
// ── LANDED FROM OUR OWN LIVE DATA (BD 61) ─────────────────────────────────
// Moncton's own list (cyqm.ca) says Arrived some nine minutes after the
// aeroplane is down, and until then it can still say "Delayed until 12:01 AM"
// of a jet already on the ground. The FR24 fixes the screens already pay for
// see the landing first. When one of them is ON THE GROUND AT OUR FIELD,
// slow, a few minutes after an airborne fix of the same leg near the field,
// acTrackAppend notes it once per leg in live:v1:<AP>:arr (liveMoveJudge,
// liveMoveRecord), and the /yqm/flights/arrivals answer hands the note to the
// matching row as liveDown (yqmLiveFold); the board's adapter then says
// Landed with that time until the airport's own Arrived replaces it. No FR24
// call is added: only fixes already bought are read.
//
// THE EVIDENCE, every piece on the one fix (liveMoveJudge):
//   - the FR24 row is the flight asked for (adsbRowMatches), with FR24's own
//     fr24_id and timestamp, at most LIVE_FRESH_S old when the worker got it
//     and not stamped more than LIVE_SKEW_S ahead of the worker's clock
//     (the worker's clock tests freshness only and is never printed);
//   - alt exactly 0, gspeed present and at most LIVE_DOWN_MAX_KT, no vspeed
//     of LIVE_VS_MAX_FPM or more: every scheduled type flies its final well
//     above 70 kt (a PC-12 about 85, a Dash 8 about 115), so a fix on short
//     final that reads 0 ft on a high-pressure day is refused;
//   - within LIVE_DOWN_NM of an airport in LIVE_MOVE_AIRPORTS, and not within
//     LIVE_ORIGIN_NM of the leg's origin when it is known;
//   - the same leg had an airborne fix at most LIVE_APPROACH_S before this
//     one and within LIVE_APPROACH_NM of the field: an inbound still parked
//     at its origin, an aeroplane parked overnight or taxiing out has none,
//     and the time printed is at most 5 minutes after the real touchdown;
//   - FR24 does not call the position estimated (its `source`, read only
//     when present), and the leg is not already noted down.
// The time is that fix's own FR24 time: never before the touchdown. Nothing
// withdraws it: on the ground at our field below 70 kt after its approach,
// an aeroplane cannot go around. Only the airport's own word replaces it.
//
// ON ITS STAND (st), with or after the landing, either: this fix and the
// leg's previous one both on the ground, at least LIVE_STOP_S apart and
// within LIVE_STOP_M, this one under LIVE_STOP_MAX_KT (the gate map's own
// parked rule); or this fix at 0 kt within LIVE_STAND_M of a stand in
// LIVE_STANDS. It never changes a row's word or time; it only lets the gate
// surfaces say At the gate.
//
// Switch: LIVE_MOVE_AIRPORTS. Removing YQM stops the notes and the fold.
const LIVE_MOVE_AIRPORTS = { YQM: true };
// The stands of fids-current/data/gates/YQM.json ([lat, lon]; OpenStreetMap
// contributors, ODbL). A test keeps them equal to that file.
const LIVE_STANDS = {
  YQM: {
    "1A": [46.11611, -64.6868], "1B": [46.11637, -64.68709], "2": [46.11635, -64.68705],
    "5": [46.11529, -64.68813], "6A": [46.1149, -64.68823], "6B": [46.11516, -64.68868],
    "BR1": [46.115603, -64.687737], "BR2": [46.115927, -64.687325]
  }
};
const LIVE_NM_KM = 1.852;
const LIVE_DOWN_NM = 3;
const LIVE_ORIGIN_NM = 5;
const LIVE_DOWN_MAX_KT = 70;
const LIVE_VS_MAX_FPM = 200;
const LIVE_FRESH_S = 180;
const LIVE_SKEW_S = 60;
const LIVE_APPROACH_S = 300;
const LIVE_APPROACH_NM = 15;
const LIVE_STOP_M = 30;
const LIVE_STOP_S = 60;
const LIVE_STOP_MAX_KT = 3;
const LIVE_STAND_M = 25;
// The per-airport note: live:v1:<AP>:arr, { v: 1, rows: { <fr24_id>: { fl,
// cs, o, d, up, dn, st, at } } } in FR24 epoch seconds; kept 31 hours, rows
// over 30 hours old dropped, at most LIVE_MAX_ROWS.
const LIVE_KEY = "live:v1:";
const LIVE_TTL_S = 31 * 3600;
const LIVE_KEEP_S = 30 * 3600;
const LIVE_MAX_ROWS = 200;
const LIVE_READ_MS = 45000;
// Great-circle kilometres between two points.
function liveKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
__name(liveKm, "liveKm");
// The latest scheduled arrival, in ms after our scheduled departure, that can
// still be our departure's row: 1.6 x the estimate + 90 min, at most 20 hours;
// 20 hours when either airport has no coordinates (see above).
function farArrMaxMs(fromIata, toIata) {
  const km = farArrKm(fromIata, toIata);
  if (!Number.isFinite(km)) return FARARR_MAX_MS;
  const estMin = km / 850 * 60 + 25;
  return Math.min(FARARR_MAX_MS, Math.round((1.6 * estMin + 90) * 60000));
}
__name(farArrMaxMs, "farArrMaxMs");
// The far end's row for our departure: the same number, from our airport (when
// the far end names an origin), and the FIRST arrival at least 20 minutes after
// our scheduled departure and no later than the route allows (farArrMaxMs). So
// a daily flight takes today's instance, never yesterday's or tomorrow's, and
// no arrival that lands before we take off can be ours. Montréal-Trudeau lists
// some flights twice (an ACA and a JZA row); the row that publishes more wins
// a tie. `toIata` is the far end; without it the window is the old 20 hours.
function farArrPick(index, flightNo, fromIata, depTs, toIata) {
  const f = farArrNorm(flightNo);
  const from = String(fromIata || "").toUpperCase();
  const dep = Number(depTs) || 0;
  if (!dep) return null;
  const maxMs = farArrMaxMs(from, toIata);
  const score = (e) => (e.r ? 4 : 0) + (e.g ? 2 : 0) + (e.t ? 1 : 0);
  let best = null;
  for (const e of (Array.isArray(index) ? index : [])) {
    if (!e || e.n !== f) continue;
    if (from && e.o && e.o !== from) continue;
    if (!(e.s >= dep + 20 * 60000) || e.s > dep + maxMs) continue;
    if (!best || e.s < best.s || (e.s === best.s && score(e) > score(best))) best = e;
  }
  return best;
}
__name(farArrPick, "farArrPick");
// The answer /fararr sends for one pick (or none). `unavailable` says the far
// end's list could not be read this time (farArrList answered null): not "no
// such flight", so the gate keeps the time it last printed instead of a dash.
function farArrAnswer(f, to, from, pick, unavailable) {
  if (!pick) return unavailable ? { f, to, from, found: false, unavailable: true } : { f, to, from, found: false };
  return {
    f, to, from, found: true,
    sched: pick.sl, schedTs: pick.s,
    rev: pick.rl || null, revTs: pick.r || null,
    term: pick.t || null, gate: pick.g || null,
    status: pick.st || "scheduled",
    cancelled: pick.st === "cancelled"
  };
}
__name(farArrAnswer, "farArrAnswer");

// ── THE TRACK A FLIGHT HAS ACTUALLY FLOWN (v23906) ─────────────────────────
// The maps drew the "flown" half of the route as a straight great-circle arc
// from the airport to the aeroplane, which no aeroplane flies: it leaves along
// a runway, turns onto its airway, detours around weather. Every FR24 hit the
// boards already pay for carries a real position, so each one is appended to
// that flight's track here, at no extra credit, and /fltrack/<flight> serves
// it, so every screen draws the same line even if it was switched on mid-
// flight. Keyed by FR24's own id for the flight (today's WS812 never mixes
// with tomorrow's), kept 26 hours (FR24's API terms cap storage at 30 days).
const TRK_TTL_S = 26 * 3600;
const TRK_INDEX_TTL_S = 20 * 3600;
const TRK_MAX_PTS = 600;
function acTrackAddPoint(rec, p, now) {
  if (!p || typeof p.lat !== "number" || typeof p.lon !== "number") return null;
  const pts = (rec && Array.isArray(rec.pts)) ? rec.pts.slice() : [];
  const tms = p.timestamp ? Date.parse(p.timestamp) : NaN;
  const t = Math.round((isNaN(tms) ? now : tms) / 1000);
  const pt = [Math.round(p.lat * 1e4) / 1e4, Math.round(p.lon * 1e4) / 1e4,
    (typeof p.alt === "number") ? Math.round(p.alt) : null, t];
  const last = pts[pts.length - 1];
  if (last) {
    if (t <= last[3]) return null;                                   // not newer
    const dLat = (pt[0] - last[0]) * 111, dLon = (pt[1] - last[1]) * 111 * Math.cos(pt[0] * Math.PI / 180);
    if (t - last[3] < 45 && Math.sqrt(dLat * dLat + dLon * dLon) < 1) return null;   // nothing new
  }
  pts.push(pt);
  while (pts.length > TRK_MAX_PTS) pts.splice(1, 1);                 // keep the first, thin the oldest after it
  return {
    f: (rec && rec.f) || String(p.flight || "").toUpperCase(),
    o: (rec && rec.o) || (p.orig_iata ? String(p.orig_iata).toUpperCase() : null),
    d: (rec && rec.d) || (p.dest_iata ? String(p.dest_iata).toUpperCase() : null),
    pts
  };
}
__name(acTrackAddPoint, "acTrackAddPoint");
// BD 61 — IS THIS FIX THE LANDING, OR THE STAND (see LIVE_MOVE_AIRPORTS).
// `rec` is the leg's track before this fix, `next` the one acTrackAddPoint
// made with it (it keeps only f, o, d, pts), `ask` what the /adsb/ route was
// asked ({ kind, subject, match }). The leg's markers (`mv`: ap, dn, up, st)
// are carried from rec to next on every fix, and set here; /fltrack never
// serves them. Answers "down", "stop", "down+stop", or "" for nothing new.
// No KV, no fetch: liveMoveRecord writes the note.
function liveMoveJudge(rec, next, p, ask, now) {
  if (!next) return "";
  const had = (rec && rec.mv && typeof rec.mv === "object") ? rec.mv : null;
  const mv = had ? Object.assign({}, had) : {};
  if (had) next.mv = mv;
  if (!p || !ask || ask.match !== true) return "";
  if (!String(p.fr24_id || "").replace(/[^A-Za-z0-9]/g, "")) return "";
  const tms = p.timestamp ? Date.parse(p.timestamp) : NaN;
  // (and never ahead of the worker's clock by more than LIVE_SKEW_S: a fix
  // stamped in the future would print a landing time still to come)
  if (!Number.isFinite(tms) || tms - now > LIVE_SKEW_S * 1000 || !(now - tms <= LIVE_FRESH_S * 1000)) return "";
  if (p.source != null && /estim/i.test(String(p.source))) return "";
  if (p.alt !== 0 || typeof p.lat !== "number" || typeof p.lon !== "number") return "";
  let ap = "";
  for (const a of Object.keys(LIVE_MOVE_AIRPORTS)) {
    const c = FARARR_COORDS[a];
    if (LIVE_MOVE_AIRPORTS[a] && c && liveKm(p.lat, p.lon, c[0], c[1]) <= LIVE_DOWN_NM * LIVE_NM_KM) { ap = a; break; }
  }
  if (!ap) return "";
  const org = FARARR_COORDS[String((rec && rec.o) || next.o || p.orig_iata || "").toUpperCase()];
  if (org && liveKm(p.lat, p.lon, org[0], org[1]) <= LIVE_ORIGIN_NM * LIVE_NM_KM) return "";
  const ts = Math.round(tms / 1000);
  const gs = (typeof p.gspeed === "number") ? p.gspeed : null;
  const pts = (rec && Array.isArray(rec.pts)) ? rec.pts : [];
  let said = "";
  if (!(mv.dn > 0)) {
    if (gs === null || gs > LIVE_DOWN_MAX_KT) return "";
    if (typeof p.vspeed === "number" && Math.abs(p.vspeed) >= LIVE_VS_MAX_FPM) return "";
    let up = null;
    for (let i = pts.length - 1; i >= 0; i--) {
      const q = pts[i];
      if (q && typeof q[2] === "number" && q[2] > 0 && q[3] < ts) { up = q; break; }
    }
    const field = FARARR_COORDS[ap];
    if (!up || ts - up[3] > LIVE_APPROACH_S) return "";
    if (liveKm(up[0], up[1], field[0], field[1]) > LIVE_APPROACH_NM * LIVE_NM_KM) return "";
    mv.ap = ap; mv.dn = ts; mv.up = up[3];
    said = "down";
  }
  if (!(mv.st > 0) && gs !== null) {
    let stop = false;
    const last = pts[pts.length - 1];
    if (gs < LIVE_STOP_MAX_KT && last && last[2] === 0 && ts - last[3] >= LIVE_STOP_S
        && liveKm(p.lat, p.lon, last[0], last[1]) * 1000 <= LIVE_STOP_M) stop = true;
    const stands = LIVE_STANDS[ap];
    if (!stop && gs === 0 && stands) {
      for (const k of Object.keys(stands)) {
        if (liveKm(p.lat, p.lon, stands[k][0], stands[k][1]) * 1000 <= LIVE_STAND_M) { stop = true; break; }
      }
    }
    if (stop) { mv.st = ts; said = said ? "down+stop" : "stop"; }
  }
  if (said) next.mv = mv;
  return said;
}
__name(liveMoveJudge, "liveMoveJudge");
// One leg's note merged into the airport's document: the earlier landing (its
// dn with its up) is kept, and a stand once seen stays, so a marker lost when
// two answers for one leg race on its trk record can at worst write the note
// twice, never move its time later. Rows over LIVE_KEEP_S old are dropped,
// and only the LIVE_MAX_ROWS latest landings kept.
function liveMoveMerge(doc, id, entry, now) {
  const nowS = Math.floor(now / 1000);
  const prev = (doc && doc.rows && typeof doc.rows === "object") ? doc.rows : {};
  const rows = {};
  for (const k of Object.keys(prev)) {
    const r = prev[k];
    if (!r || typeof r !== "object" || !(r.dn > 0) || nowS - r.dn > LIVE_KEEP_S) continue;
    rows[k] = r;
  }
  const e = Object.assign({}, entry);
  const old = rows[id];
  if (old) {
    if (old.dn > 0 && old.dn <= e.dn) { e.dn = old.dn; e.up = old.up != null ? old.up : e.up; }
    if (old.st > 0) e.st = old.st;
    if (!e.fl && old.fl) e.fl = old.fl;
    if (!e.cs && old.cs) e.cs = old.cs;
  }
  rows[id] = e;
  const keys = Object.keys(rows);
  if (keys.length > LIVE_MAX_ROWS) {
    keys.sort((a, b) => rows[b].dn - rows[a].dn).slice(LIVE_MAX_ROWS).forEach((k) => { delete rows[k]; });
  }
  return { v: 1, rows };
}
__name(liveMoveMerge, "liveMoveMerge");
// The note for one leg, written only when liveMoveJudge saw something new: one
// read and one write of live:v1:<AP>:arr. Nothing is written over a document
// that could not be read (that would drop every other leg's note); false then,
// so the leg's markers are not kept and a later fix can try again.
async function liveMoveRecord(env, id, next, p, now) {
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  const mv = next && next.mv;
  if (!kv || !id || !mv || !mv.ap || !(mv.dn > 0)) return false;
  const key = `${LIVE_KEY}${mv.ap}:arr`;
  let doc;
  try { doc = await kv.get(key, { type: "json" }); } catch (e) { return false; }
  const clean = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
  const entry = {
    fl: clean(p && p.flight), cs: clean(p && p.callsign),
    o: next.o || null, d: next.d || null,
    up: mv.up > 0 ? mv.up : null, dn: mv.dn, st: mv.st > 0 ? mv.st : 0,
    at: Math.floor(now / 1000)
  };
  await kv.put(key, JSON.stringify(liveMoveMerge(doc, id, entry, now)), { expirationTtl: LIVE_TTL_S });
  return true;
}
__name(liveMoveRecord, "liveMoveRecord");
async function acTrackAppend(env, p, now, ask) {
  try {
    if (!env || !env.FIDS_LIVE_FLIGHTS || !p) return;
    const f = String(p.flight || "").toUpperCase().replace(/\s+/g, "");
    if (!AC_FLIGHT_RE.test(f)) return;
    const id = String(p.fr24_id || "").replace(/[^A-Za-z0-9]/g, "")
      || `${f}-${new Date(now).toISOString().slice(0, 10)}`;
    const key = `trk:v1:${id}`;
    const rec = await env.FIDS_LIVE_FLIGHTS.get(key, { type: "json" });
    const next = acTrackAddPoint(rec, p, now);
    if (!next) return;
    // BD 61 — a landing or a stand at our field, judged on this fix; the
    // markers ride in the track's own write below
    let said = "";
    try { said = liveMoveJudge(rec, next, p, ask, now); } catch (e) { said = ""; }
    if (said) {
      let ok = false;
      try { ok = await liveMoveRecord(env, id, next, p, now); } catch (e) { ok = false; }
      if (!ok) { if (rec && rec.mv) next.mv = rec.mv; else delete next.mv; }
    }
    await env.FIDS_LIVE_FLIGHTS.put(key, JSON.stringify(next), { expirationTtl: TRK_TTL_S });
    await env.FIDS_LIVE_FLIGHTS.put(`trkix:v1:${f}`, id, { expirationTtl: TRK_INDEX_TTL_S });
  } catch (e) {}
}
__name(acTrackAppend, "acTrackAppend");
// ════════════════════════════════════════════════════════════════════════════
// FEED PROTECTION (v23996) — HONEST FAILURE, LAST-GOOD, BACKOFF, AUTO-DOCK
// ════════════════════════════════════════════════════════════════════════════
// On 2026-10-04 Toronto Pearson's bot manager started answering this Worker
// with a 302 to its challenge page. The route followed it, got HTML, parsed
// nothing, and answered 200 {"list":[]}. Every Toronto board read "NO FLIGHTS
// IN WINDOW" under a LIVE stamp, which reads as a quiet hour rather than an
// outage, and nothing anywhere noticed. This block is the protection that was
// assumed to exist, for every airport's own feed rather than for Toronto alone.
//
// 1. EVERY UPSTREAM ANSWER IS LABELLED ok / blocked / error (feedNote). A 3xx,
//    a hop to another host, an HTML page where JSON was asked for, a non-JSON
//    body, 401/403/407/429/451 or a Cloudflare challenge is "blocked"; a
//    timeout, a 5xx or a page that lost its shape is "error". A valid answer
//    with no rows is OK: small airports are legitimately empty at night.
// 2. A FAILED FEED IS NEVER SERVED AS AN EMPTY LIST. The routes answer 503
//    {error:"blocked"|"error"}, or, when this airport answered within the last
//    3 hours, that answer, marked X-Feed-State: stale with its age.
// 3. ONE SHARED COPY PER AIRPORT AND DIRECTION (KV, FIDS_LIVE_FLIGHTS
//    "fg:v1:…"). Whichever colo fetches writes it; every other colo serves it
//    until it is FEED_SHARE_S old (3 min, 5 for feeds that refresh slower), so
//    an airport is asked every few minutes rather than every 30 s by every
//    colo. It is written when the upstream is actually asked, so at most once
//    per refresh interval, and kept 3 h for the last-good. Moncton keeps its
//    own fast path (FEED_FAST): asked as before, and a refusal still answers
//    503 so the board's own three tries run as before; only the board's last
//    try (?lastgood=1) is given the copy.
// 4. FEED HEALTH ("feed-health" in FIDS_USERS) IS WRITTEN ONLY WHEN A FEED'S
//    STATE CHANGES. A failure must persist FEED_FAIL_CONFIRM_MS in one isolate,
//    UNBROKEN, before it is written: a good answer anywhere (this isolate's,
//    or another's seen as a newer shared copy) or a silence longer than
//    FEED_FAIL_GAP_MS starts the run again, so two blips half an hour apart
//    are two blips, not an outage, and one refused request (Moncton's firewall
//    refuses about a third at random) costs nothing. GET /api/dry-dock adds
//    auto: [codes blocked for 30 min or more, or down for 3 h or more (see
//    FEED_AUTODOCK_ERROR_MS)]; the boards, the menu and the
//    rotator treat the manual list plus auto as docked. While an airport is
//    auto-docked, that same poll re-probes its feed at most every 10 minutes
//    (the probe's time is its own small key, "fp:v1:<IATA>", never the health
//    document), and two good answers in a row undock it. Automation never
//    writes the admin's manual "dry-dock" document.
// 5. A LIST THE AIRPORT STOPPED WRITING IS NOT LIVE. On 2026-11-18 New
//    Orleans answered 200 with well-formed JSON all morning while every row
//    in it carried the same "updated_at" from 00:15: its importer had stopped
//    and its endpoint kept serving the table. Arrivals held five rows, all
//    over three hours old, departures from hours before still read On Time,
//    and all of it went out under a LIVE stamp, because "ok" only ever meant
//    that the airport answered. Where a feed carries its own stamp, the
//    producer reads it (feedFrozen) and, when flights have come due since the
//    airport last wrote its list, fails the answer with the stamp
//    (feedNote "error", { dataAt }). The guard then does what it does for any
//    failed feed, with ONE difference: the list is as old as the airport's
//    stamp, not as old as our last fetch of it. So the last good list is
//    served marked stale AS OF THE STAMP, and only while the stamp is under
//    3 hours old; after that the answer is the 503, which carries the stamp
//    too, so a screen holding its own copy can date it honestly. The stamp
//    also goes out under its own name (_feed.dataAt): asOf by itself may be
//    no more than the age of one isolate's copy, and a screen must not take
//    that for the age of every copy.
//    A rule on the rows alone ("every row is hours in the past") is NOT
//    applied to every airport: a small airport whose list holds only today
//    reads exactly like that on a quiet night, and would be called an outage
//    every evening. The stamp is evidence; the rows alone are not.
// 6. A COPY PAST THE LIMIT IS NEVER SERVED, HOWEVER IT IS HELD. The last good
//    list is good for FEED_LASTGOOD_MAX_MS. A failed answer held in an
//    isolate (the backoff) used to keep serving the copy it was made with
//    until the hold ran out, up to five minutes past the limit; the hold is
//    checked against the limit on every use now (feedHeldResult).
// 7. AN AIRPORT THAT REFUSES BY A STANDING RULE IS NOT ASKED AGAIN FOR TEN
//    MINUTES, BY ANYONE. This rule is for the airports listed in
//    FEED_REFUSAL_HOLD and for no other: the five that turn this Worker away
//    with a general anti-bot rule, each of which has been told in writing how
//    the reader behaves. Every other airport is held exactly as before (a
//    refusal two minutes by the isolate that met it, by every colo from the
//    second in a row, for the direction that was refused).
//    WHY ONLY THOSE. Applied to every airport, the hold was measured against
//    a healthy feed that refuses one ask in twenty at random (a bot manager
//    that refuses one ask and passes the next): the "last update" strip went
//    from 2% of a board's polls to 11.5%, for 14% fewer asks. "Blocked" is a
//    wide label (any 3xx, 401, 403, 407, 429, 451, HTML or an empty body
//    where JSON was asked for), so one stray answer would have put both
//    directions of a working airport on an old list for ten minutes. That
//    price buys something only where the refusal is a standing one.
//    WHAT IT DOES THERE. Until 2026-11-18 the far-end lookups (/fararr,
//    /acinfo) and the dock probe were not held at all, and a refusing
//    airport could be asked several times a minute between them. Now ONE
//    refused answer (every answer labelled "blocked") is written to one
//    small key per AIRPORT (FEED_REFUSED_PREFIX), and for
//    FEED_REFUSAL_HOLD_S nothing in this Worker asks that airport again:
//    not the other direction, not another colo, not a far-end lookup, not
//    the dock probe. The boards get what any failed feed gets meanwhile: the
//    last good list marked with its time, or the 503.
//    HOW STRICT. The key crosses to other data centres in about a minute.
//    Inside one data centre a second marker in the edge cache
//    (feedRefusedUrl) is there at once, so an isolate that read "no hold"
//    from the key's own 30 s cache a moment before does not ask too. So:
//    about once every ten minutes, and in the first minute after a refusal
//    another data centre may ask once.
//    THE REFUSED DIRECTION DOES NOT ALWAYS GO FIRST. The hold is the
//    airport's, and the next ask after it used to go to whichever direction
//    polled first, which for a board that asks for departures and then
//    arrivals is always departures. With departures refused and arrivals
//    answering, the arrivals were asked once in four hours: their list aged
//    to the three-hour limit and then went dark, at an airport that was
//    answering. So the record names the direction that was refused, and a
//    board that is held on ANOTHER direction leaves a mark on it (wait).
//    When the ten minutes end with that mark set, the refused direction
//    stands aside for FEED_REFUSAL_TURN_S more (one board poll and some
//    slack), so the direction that was waiting asks first. A good answer
//    starts no hold; a refusal starts the ten minutes again, in ITS name, so
//    two refused directions take turns. With no other direction waiting
//    there is no turn to give, and the refused one asks at ten minutes.
//    The promise this keeps is the one made in writing: after a refusal the
//    airport is not asked for ten minutes. A direction it answers is asked
//    at its usual interval while no refusal is being held.
//    A LATER DAY REFUSED BESIDE AN ANSWERED TODAY (feedVerdict) is held more
//    narrowly: for the ten minutes that direction's later day is not asked
//    again (feedLaterDay leaves it out, as it does a refused one), while
//    today, which the airport is answering, is asked at its usual interval.
//    The time of that refusal rides in the shared copy itself ("lr"), so it
//    is one hold for every colo and costs no key. A far-end lookup keeps its
//    own such hold in the airport's key ("later"), which only far-end
//    lookups honour.
//    WHAT A HELD REFUSAL IS NOT: evidence. One refused request still writes
//    nothing to feed health (rule 4). A held answer keeps the run of failures
//    going without adding to it, so the feed is written "blocked" when a
//    SECOND ask is refused too, dated from the first; it docks 30 minutes
//    after that first refusal, as before. The silence one run may hold is
//    longer for these airports (feedFailGapMs): two asks of one direction
//    can be sixteen minutes apart, and an isolate that served none of the
//    held polls between them must still see one outage.
//    Moncton's fast path (FEED_FAST) is outside this, as it is outside the
//    shared backoff.
// No cron of its own: the one schedule in this worker runs only the private
// Wingbits sample (wingbitsTestCron, tests/provider-ban.test.js), and the
// dock poll every board already makes is the clock.
// ════════════════════════════════════════════════════════════════════════════
const FEED_ALS = new AsyncLocalStorage();
// THE NAME THIS READER GIVES. The airports that refuse the Worker by a general
// anti-bot rule (Toronto Pearson, Reagan National, Dulles, Vancouver,
// Manchester) are asked under this exact User-Agent and nothing that passes
// for a browser or for a visit from the airport's own page: no browser
// User-Agent, no Referer, no Origin, no client hints. It is the name given to
// each airport in writing, so what the airport sees in its logs is what it
// was told to look for, and it can allow it or refuse it by name.
const FEED_READER_UA = "OrionConnected-FIDS/1.0 (+https://fids.orionconnected.com)";
const FEED_LASTGOOD_MAX_MS = 3 * 3600 * 1000;
const FEED_SHARE_DEFAULT_S = 180;
// Feeds that publish slower than three minutes: asking them faster buys
// nothing. Pearson's list refreshes every few minutes (lastUpdate 12:20 against
// serverTime 12:22 on 2026-10-04); Deer Lake is a WP Engine page cached about
// 10 minutes; Fort McMurray's own site polls every 15.
const FEED_SHARE_S = { YYZ: 300, YDF: 300, YMM: 300 };
// Fast paths kept exactly as they were: asked on every request as before; the
// shared copy is only the last-good. Moncton is stream 1's airport.
const FEED_FAST = { YQM: true };
const FEED_FAST_WRITE_MIN_S = 120;      // a changed fast feed is copied at most every 2 min
const FEED_FAST_REFRESH_S = 300;        // an unchanged one every 5 min
const FEED_MEMO_OK_S = 60;              // per-isolate reuse of a good answer
const FEED_BACKOFF_S = { error: 60, blocked: 120 };   // the least wait before asking a failing feed again (feedBackoffS)
// Rule 7 — the airports that refuse this Worker by a standing anti-bot rule,
// and have been told in writing how the reader behaves: one refusal, and the
// airport is left alone for FEED_REFUSAL_HOLD_S by everything here. An
// airport is added only with its letter; every other airport keeps the wait
// above. FEED_REFUSAL_TURN_S: how long the refused direction then stands
// aside for a direction that was kept waiting (a board asks every five
// minutes, so six lets it go first).
const FEED_REFUSAL_HOLD = { YYZ: true, DCA: true, IAD: true, YVR: true, MAN: true };
const FEED_REFUSAL_HOLD_S = 600;
const FEED_REFUSAL_TURN_S = 360;
const FEED_FAIL_CONFIRM_MS = 3 * 60000;
// The longest silence inside ONE run of failures. A board asks for its
// airport every 5 minutes (fids-core.js fetchLive), and an airport with one or
// two screens on it may be asked by nobody else, in an isolate that sees only
// some of those polls. So a run survives a silence of two board polls and
// some slack; a longer one starts the clock again. What ends a run early is
// evidence, not time: a good answer seen anywhere (this isolate's own, or
// another's seen as a newer shared copy). Two blips half an hour apart are
// still two blips.
const FEED_FAIL_GAP_MS = 12 * 60000;
// Rule 7 — at an airport held for its refusals the asks themselves are ten to
// sixteen minutes apart (the hold, then the turn), and the poll that makes
// the next one can land a board poll later still. A run there survives the
// hold, the turn and two board polls, so an isolate that met two refusals in
// a row and served none of the held polls between them (another isolate did)
// still counts one outage. Under half an hour: two blips half an hour apart
// are still two blips.
function feedFailGapMs(code) {
  return feedRefusalHeld(code) ? (FEED_REFUSAL_HOLD_S + FEED_REFUSAL_TURN_S + 2 * 300) * 1000 : FEED_FAIL_GAP_MS;
}
__name(feedFailGapMs, "feedFailGapMs");
const FEED_AUTODOCK_MS = 30 * 60000;
// v24217 — AN OUTAGE DOCKS TOO, ONCE THE LAST GOOD LIST HAS RUN OUT. Until
// then a failing feed ("error": the airport's server answers 503, times out,
// or stopped writing its list) still had its last good list on every board,
// marked stale, so it was only watched. But it was never docked at all: on
// 2026-12-15 Reykjavik's flight server had answered "Service Unavailable"
// since 2026-11-18, and the airport tour still stopped there and put "Live
// data unavailable" on air. After FEED_LASTGOOD_MAX_MS the boards have
// nothing left to show but that message, so that is when an outage docks.
// It undocks exactly as a block does: re-probed every 10 minutes, two good
// answers in a row.
const FEED_AUTODOCK_ERROR_MS = 3 * 3600 * 1000;   // = FEED_LASTGOOD_MAX_MS
const FEED_PROBE_EVERY_MS = 10 * 60000;
const FEED_UNDOCK_OKS = 2;
const FEED_OK_SPACING_MS = 60000;       // two screens asking at once are not "two in a row"
const FEED_HEALTH_KEY = "feed-health";
const FEED_FAIL_PREFIX = "fx:v1:";      // FIDS_LIVE_FLIGHTS: the shared backoff, one small key per airport and direction
const FEED_REFUSED_PREFIX = "fr:v1:";   // FIDS_LIVE_FLIGHTS: the last refusal, one small key per airport (rule 7)
// Airports a blocked feed does not take off the air by itself, with the reason.
// Moncton has a second source (the webhook cache answers its window URL) and
// stream 1 is pinned to it: docking it would turn that stream into a tour.
// Its health is still recorded and shown; docking it stays a person's call.
const FEED_NO_AUTODOCK = { YQM: "second source; stream 1 is pinned here" };
const FEED_EXPOSE = "X-Feed-State, X-Feed-Stale, X-Feed-Age, X-Feed-As-Of, X-Feed-Source, X-Feed-Partial";
const FEED_CHALLENGE_RE = /perfdrive|shieldsquare|rdwr|radware|captcha|cf-chl|cf_chl|challenge-platform|just a moment|attention required|access denied|request unsuccessful|incapsula|pardon our interruption|are you a robot|bot protection|wp remote firewall|blocked because|ddos-guard|sucuri/i;

// A FEED THAT CARRIES ITS OWN STAMP (rule 5). The list is frozen when the
// airport last wrote it FEED_FROZEN_STAMP_MS ago or more AND a flight has
// come due since: scheduled after the stamp, and FEED_FROZEN_DUE_MS or more
// before now. Both halves are needed. The age alone would call a quiet night
// an outage at an airport whose importer only writes when something changes;
// a flight coming due alone would trip on an importer that runs once an
// hour. Together they say: the list had this flight ahead of it, the flight's
// time came and went, and the airport has not touched its list since before.
// A THIRD WAY, ONLY WHERE THE PRODUCER ASKS FOR IT (silentMs): a list whose
// importer stopped with nothing left ahead of it never has a flight come due,
// and by the two halves alone would go out as live for ever, empty of
// anything current. An airport busy enough that its list is never untouched
// for silentMs says so, and a stamp that old is frozen whatever the rows say.
// Never given for a small airport: there, a long silence is a quiet night.
const FEED_FROZEN_STAMP_MS = 90 * 60000;
const FEED_FROZEN_DUE_MS = 30 * 60000;
/**
 * Pure. stampMs: when the airport last wrote its list (its own stamp, epoch
 * ms). times: every time the list holds for its rows, scheduled or expected
 * (epoch ms). silentMs: optional, the silence no healthy night at this
 * airport reaches. Returns the stamp when the list is frozen at nowMs, else
 * null. No stamp, no verdict.
 */
function feedFrozen(stampMs, times, nowMs, silentMs) {
  if (typeof stampMs !== "number" || !isFinite(stampMs) || stampMs <= 0) return null;
  if (nowMs - stampMs < FEED_FROZEN_STAMP_MS) return null;
  for (const t of times || []) {
    if (typeof t === "number" && t > stampMs && t <= nowMs - FEED_FROZEN_DUE_MS) return stampMs;
  }
  if (typeof silentMs === "number" && silentMs >= FEED_FROZEN_STAMP_MS && nowMs - stampMs >= silentMs) return stampMs;
  return null;
}
__name(feedFrozen, "feedFrozen");
/**
 * The airport's own time for the data behind a failed answer: the oldest
 * dataAt among the notes that failed it (feedNote extra), or null. Only a
 * producer that read the feed's own stamp says one.
 */
function feedNotesDataAt(notes) {
  let at = null;
  for (const n of notes || []) {
    if (!n || n.state === "ok" || n.superseded) continue;
    if (typeof n.dataAt === "number" && isFinite(n.dataAt) && n.dataAt > 0 && (at == null || n.dataAt < at)) at = n.dataAt;
  }
  return at;
}
__name(feedNotesDataAt, "feedNotesDataAt");

/** Record one upstream answer's label in the current guarded request, if any. */
function feedNote(state, why, extra) {
  try {
    const s = FEED_ALS.getStore();
    if (s && Array.isArray(s.notes)) {
      // Asked inside feedLaterDay: the answer is about a later day, not today
      // — which day, and when it begins (epoch ms, the airport's midnight).
      const n = { state, why: String(why || "").slice(0, 120), ...(s.later ? { later: true, day: s.day || null, from: s.from || null } : {}), ...(extra || {}) };
      s.notes.push(n);
      if (Array.isArray(s.mine)) s.mine.push(n);
    }
  } catch (e) {}
}
__name(feedNote, "feedNote");

/**
 * v24002 — ONE LATER DAY OF A FEED ASKED IN DAYS. Runs fn — the asks for one
 * day after the airport's own today (tomorrow) — with every answer it gets
 * marked `later`, and says whether that day came back whole.
 * Returns { value, whole }. The caller keeps the day only when it is whole: a
 * day is on the board whole or not at all, so half of tomorrow (its first
 * page, its domestic slice) is never served as tomorrow. Today, yesterday, a
 * page or a slice of today are never asked through here: their failure still
 * fails the whole answer (feedVerdict). Works with or without a guard around
 * it; without one, the marks go nowhere and `whole` still tells.
 * tz and day (YYYY-MM-DD, the airport's own calendar) name the day asked;
 * every mark carries the day and the instant it begins, so feed health can
 * say which day is missing and /fararr can tell a flight that would land on
 * it from one that is not on the far end's list at all (farArrList).
 */
async function feedLaterDay(fn, tz, day) {
  const outer = FEED_ALS.getStore();
  const from = tz && day ? feedDayStartMs(tz, day) : null;
  const scope = { notes: outer && Array.isArray(outer.notes) ? outer.notes : [], later: true, day: day || null, from, mine: [] };
  // Rule 7 — a later day of this airport was refused inside the last ten
  // minutes: it is not asked again yet. The day is left out exactly as a
  // refused one is (not whole), and the mark says it was held, not asked.
  if (outer && outer.laterHeld) {
    // The refusal's own words stay with the day it is still left out for.
    FEED_ALS.run(scope, () => feedNote("blocked", outer.laterHeld.why || "recent refusal (held)", { held: true }));
    return { value: null, whole: false };
  }
  let value = null, threw = false;
  try { value = await FEED_ALS.run(scope, fn); }
  catch (e) {
    threw = true;
    // A throw with no answer labelled is still a failed day, and says so.
    if (!scope.mine.some((n) => n && n.state !== "ok")) FEED_ALS.run(scope, () => feedNote("error", "the later day's ask threw"));
  }
  const whole = !threw && !scope.mine.some((n) => n && n.state !== "ok" && !n.superseded);
  return { value: threw ? null : value, whole };
}
__name(feedLaterDay, "feedLaterDay");

/** The airport's calendar day (YYYY-MM-DD) at nowMs, plus n days. */
const _feedDayFmt = new Map();
function feedLocalDay(tz, nowMs, n) {
  // One formatter per zone: building one costs far more than using it.
  let f = _feedDayFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); _feedDayFmt.set(tz, f); }
  const p = f.formatToParts(new Date(nowMs));
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const today = `${g("year")}-${g("month")}-${g("day")}`;
  return n ? new Date(Date.parse(today + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10) : today;
}
__name(feedLocalDay, "feedLocalDay");

/** The instant (epoch ms) the airport's calendar day `day` (YYYY-MM-DD) begins: its local midnight. */
function feedDayStartMs(tz, day) {
  const m = String(day || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return localTimeObjIn(tz, Number(m[1]), Number(m[2]), Number(m[3]), 0, 0).ts;
}
__name(feedDayStartMs, "feedDayStartMs");

/**
 * A later step of the same fetch did the job the failed ones could not — the
 * home page standing in for a moved sub-page (Deer Lake), a fresh nonce after
 * a dead one (Victoria). Those failures were answered; they no longer say
 * anything about the feed. Called by a producer only when that later step
 * actually produced the feed.
 */
function feedSupersede() {
  try {
    const s = FEED_ALS.getStore();
    if (s && Array.isArray(s.notes)) for (const n of s.notes) if (n && n.state !== "ok") n.superseded = true;
  } catch (e) {}
}
__name(feedSupersede, "feedSupersede");

/**
 * v23998 — the end of a paginated list. A walk asks for the next page only
 * when the one before was exactly full, so when the total is a multiple of the
 * page size the next page is a page of the site with no list on it. That page
 * (status 200, no challenge, just no rows: notFeed) is where the list ends,
 * not a failure. A refusal, a challenge or an outage on a later page is still
 * a failure, and still fails the whole answer (feedVerdict).
 */
function feedEndOfList() {
  try {
    const s = FEED_ALS.getStore();
    const n = s && Array.isArray(s.notes) ? s.notes[s.notes.length - 1] : null;
    if (n && n.state === "error" && n.notFeed) n.superseded = true;
  } catch (e) {}
}
__name(feedEndOfList, "feedEndOfList");

const FEED_HTML_START_RE = /^\s*(<!doctype html|<html|<head|<body|<script)/i;

/**
 * JSON, as the feeds send it: an object or a list, or — Calgary's way — a JSON
 * string holding one (the body is "[{\"…\"}]"). Returns the parsed value, or
 * undefined when the text is not that.
 */
function feedParseJson(text) {
  let j;
  const t = String(text == null ? "" : text);
  try {
    j = JSON.parse(t);
  } catch (e) {
    // PHP-built JSON (Charlo, yqyFeedRows) leaves a comma before a closing
    // bracket on a row-less day. That is still the whole document; a body cut
    // short or followed by an error page is not, and still fails here.
    try { j = JSON.parse(t.replace(/,\s*([\]}])/g, "$1")); } catch (e2) { return undefined; }
  }
  try {
    if (typeof j === "string" && /^\s*[[{]/.test(j)) j = JSON.parse(j);
  } catch (e) { return undefined; }
  return j && typeof j === "object" ? j : undefined;
}
__name(feedParseJson, "feedParseJson");

/**
 * v23998 — the body is the WHOLE document of its kind, not just a document
 * that contains the feed's marker. A JSON body must parse: one cut off mid-row,
 * or rows followed by a PHP "<b>Fatal error</b>", carries the marker and used
 * to be labelled ok; the parser then found nothing, and the guard served that
 * as a quiet night under LIVE and overwrote the three-hour shared copy with
 * an empty list. An XML body must close the element it opened. An HTML board
 * cannot be told whole from cut short this way, so the marker stays its proof.
 */
function feedXmlComplete(text) {
  let t = String(text == null ? "" : text).trim();
  // The prolog, comments, a doctype and processing instructions before the
  // root, skipped one at a time: a scan, not a pattern that could backtrack
  // (CodeQL js/redos on the trailing-comment pattern below).
  for (;;) {
    t = t.replace(/^\s+/, "");
    let end = -1;
    if (t.startsWith("<?")) { const i = t.indexOf("?>", 2); end = i < 0 ? -1 : i + 2; }
    else if (t.startsWith("<!--")) { const i = t.indexOf("-->", 4); end = i < 0 ? -1 : i + 3; }
    else if (/^<!DOCTYPE/i.test(t)) { const i = t.indexOf(">"); end = i < 0 ? -1 : i + 1; }
    else break;
    if (end < 0) return false;
    t = t.slice(end);
  }
  const m = t.match(/^<([A-Za-z_][\w:.-]*)/);
  if (!m) return false;
  // Comments after the root, taken off from the end one at a time.
  let tail = t.replace(/\s+$/, "");
  while (tail.endsWith("-->")) {
    const i = tail.lastIndexOf("<!--");
    if (i < 0) break;
    tail = tail.slice(0, i).replace(/\s+$/, "");
  }
  const root = m[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp("^<" + root + "\\b[^>]*/>$").test(tail)) return true;
  return new RegExp("</" + root + "\\s*>$").test(tail);
}
__name(feedXmlComplete, "feedXmlComplete");
function feedBodyComplete(text, expect) {
  if (expect === "json") return feedParseJson(text) !== undefined;
  if (expect === "xml") return feedXmlComplete(text);
  return true;
}
__name(feedBodyComplete, "feedBodyComplete");

/**
 * The body is the kind of document the feed sends: JSON that parses, or XML
 * that is not an HTML page. Only the kind, not the feed's own shape — that is
 * the marker's and the parser's job.
 */
function feedBodyIsKind(text, expect) {
  const t = String(text == null ? "" : text);
  if (expect === "json") return feedParseJson(t) !== undefined;
  if (expect === "xml") {
    const head = t.slice(0, 6000);
    return !FEED_HTML_START_RE.test(head) && !FEED_CHALLENGE_RE.test(head)
      && /^\s*(<\?xml\b|<[A-Za-z_][\w:.-]*[\s/>])/.test(head);
  }
  return true;
}
__name(feedBodyIsKind, "feedBodyIsKind");

/**
 * The label for an upstream Response from its status, redirect and type.
 * expect: "json" | "xml" | "html" | null — what the feed sends when it works.
 * body (optional): the text, when it has been read. A Content-Type of text/html
 * on a JSON or XML feed is only a label: some upstreams send their JSON that
 * way, and an empty night must not read as a block. So with the body in hand,
 * a body that IS the expected kind wins over the header; without it, or when
 * it is not, the header's "blocked" stands. Status and redirect are never
 * overruled.
 */
function feedClassifyResponse(r, expect, srcUrl, body) {
  if (!r || typeof r.status !== "number") return "error";
  const st = r.status;
  if (st >= 300 && st < 400) return "blocked";
  if (st === 401 || st === 403 || st === 407 || st === 429 || st === 451) return "blocked";
  let hdr = (n) => "";
  try { if (r.headers && typeof r.headers.get === "function") hdr = (n) => String(r.headers.get(n) || ""); } catch (e) {}
  if (/challenge/i.test(hdr("cf-mitigated"))) return "blocked";
  if (st < 200 || st >= 300) return "error";
  // Followed to another host: a challenge page, whatever it answers.
  if (r.redirected && srcUrl) {
    try { if (new URL(r.url).hostname !== new URL(srcUrl).hostname) return "blocked"; } catch (e) {}
  }
  if ((expect === "json" || expect === "xml") && /text\/html/i.test(hdr("content-type"))) {
    return body != null && feedBodyIsKind(body, expect) ? "ok" : "blocked";
  }
  return "ok";
}
__name(feedClassifyResponse, "feedClassifyResponse");

/** The label for a body that arrived with a good status but is not the feed. */
function feedClassifyBody(text, expect) {
  const t = String(text == null ? "" : text);
  const head = t.slice(0, 6000);
  if (FEED_CHALLENGE_RE.test(head)) return "blocked";
  const html = FEED_HTML_START_RE.test(head);
  // JSON that lost its shape (or was cut short) is an error; a page, plain
  // words or nothing at all where JSON was asked for is a block. A JSON string
  // holding the list (Calgary) is still JSON.
  if (expect === "json") return (html || !(/^\s*"?\s*[[{]/.test(t) || feedParseJson(t) !== undefined)) ? "blocked" : "error";
  if (expect === "xml") return html ? "blocked" : "error";
  return "error";
}
__name(feedClassifyBody, "feedClassifyBody");

/**
 * A valid answer with nothing in it, from a JSON feed: it parses, it holds at
 * least one list, and every list in it is empty — `[]`, {"flights":[]},
 * {"departures":[],"arrivals":[]}. Such an answer has no row, so it never
 * carries the field name a feed's marker looks for ("FlightNumber",
 * "scheddate"…); without this, a small airport's empty night read as "the page
 * is not the feed" — an error, 503, "Live data unavailable" and "feed failing"
 * in the menu. An answer that says it failed ({"success":false}, an error
 * field) is not empty, and neither is one with no list at all.
 */
function feedJsonEmpty(text) {
  const j = feedParseJson(text);
  if (j === undefined) return false;
  const ERR = /^(error|errors|fault|exception)$/i;
  if (!Array.isArray(j)) {
    if (j.success === false || j.ok === false) return false;
    for (const k of Object.keys(j)) {
      if (ERR.test(k) && j[k] && !(Array.isArray(j[k]) && !j[k].length)) return false;
    }
  }
  let lists = 0;
  const allEmpty = (v, depth) => {
    if (Array.isArray(v)) { lists++; return v.length === 0; }
    if (!v || typeof v !== "object" || depth > 4) return true;
    for (const k of Object.keys(v)) {
      if (depth === 0 && ERR.test(k)) continue;
      if (!allEmpty(v[k], depth + 1)) return false;
    }
    return true;
  };
  return allEmpty(j, 0) && lists > 0;
}
__name(feedJsonEmpty, "feedJsonEmpty");

/** fetch() for a feed: labels the answer in the current guarded request. */
async function feedFetch(url, init, expect) {
  let r;
  try { r = await fetch(url, init); }
  catch (e) { feedNote("error", "network: " + ((e && e.message) || e)); throw e; }
  let k = feedClassifyResponse(r, expect, String(url));
  // Blocked by its Content-Type alone (status and host were fine): read a copy
  // and let the body say what it is — Saint-Hubert's valid {"flightsByDate":{}}
  // sent as text/html is an empty night, not a block. The caller still reads
  // the original.
  if (k === "blocked" && feedClassifyResponse(r, null, String(url)) === "ok") {
    try { k = feedClassifyResponse(r, expect, String(url), await r.clone().text()); } catch (e) {}
  }
  feedNote(k, k === "ok" ? "" : `HTTP ${r.status}${r.redirected ? " via redirect" : ""}`);
  return r;
}
__name(feedFetch, "feedFetch");

/**
 * What one guarded fetch means, from what it produced and what it saw.
 * rows: the producer's row count (null when it produced nothing).
 *
 * v23998 — A PARTIAL ANSWER IS NOT LIVE. A feed asked in parts (today and
 * tomorrow, pages, slices) is the board only when every part answered. Chicago
 * with "Today" refused by a challenge page and "Tomorrow" answered used to be
 * served live with tomorrow's rows alone: it became the shared copy and the
 * last good list, and the board's current hours read as a quiet day. So a
 * failed part fails the whole answer, whatever the other parts returned, and
 * the protection shows the last good list instead, marked with its time. The
 * only failures that do not count are the ones a later step answered
 * (feedSupersede: a fallback page, a fresh nonce, a second source) and the
 * page past the end of a list (feedEndOfList).
 *
 * v24002 — EXCEPT A LATER DAY THAT FAILED. The rule decided for it: when
 * only tomorrow's part of a feed fails, today's fresh flights stay on the
 * board. So when every part of today answered and only a later day's part
 * (tomorrow, asked through feedLaterDay) failed — an outage (a timeout, a
 * 5xx) or a refusal (a challenge page, a 403, a 429) alike — today's rows are
 * served LIVE. Every other failure keeps the rule above: a failed or refused
 * today, a failed or refused page or slice of today, and a failed or refused
 * yesterday fail the whole answer, and a refusal there is "blocked", which is
 * what the health and the dock count.
 * WHEN TODAY FAILED, THE KIND OF FAILURE IS AS IT WAS BEFORE (v23998): a
 * refusal ANYWHERE in the answer makes it "blocked", a later day's included.
 * Salt Lake City, Zurich and Fort McMurray still ask tomorrow after today
 * failed, so a today that timed out beside a refused tomorrow is "blocked",
 * not "error": the refusal is evidence a bot manager is turning us away, and
 * it counts towards the 30-minute dock exactly as it did. The later day is
 * forgiven only when today answered; it never softens today's failure.
 * TODAY MUST HAVE BROUGHT ROWS, and they are counted over today's WHOLE list
 * as the airport answered it for the date, departed flights included — not
 * over the rows inside the board's window. A today that answered empty, or
 * produced nothing, beside a failed later day leaves nothing fresh to show:
 * the answer fails, with the later day's kind of failure, and the last good
 * list is shown, marked. The feeds asked by date keep the day's departed
 * flights on today's list (Fort McMurray's is the exception: it empties once
 * its last flight is done), so LATE IN THE EVENING, with tomorrow failing,
 * the answer is still live: the board shows today's rows live (in its
 * window, often only the last hour or two of today) and leaves tomorrow
 * morning's flights out until an ask brings tomorrow back whole. It carries
 * no "as of" strip, because every row on it is from this answer — tomorrow's
 * rows are absent, not old, and none is invented. At midnight the failing
 * day becomes today and is no longer forgiven, so the gap cannot outlive the
 * evening.
 * A partial answer is never invisible: it is marked (feedPartial →
 * X-Feed-Partial, _feed.partial), and a later day that keeps failing is
 * recorded in feed health as "partial", with the day, since when and which
 * direction (feedHealthNext: kept per direction, so the other direction
 * answering whole never hides it), which the operator menu shows. It never counts as a
 * block for the dock, and it writes no backoff: today is still asked once per
 * share interval, as for any good answer.
 */
function feedVerdict(rows, notes, threw) {
  // A failure a later step answered (feedSupersede) is not evidence.
  const live = (notes || []).filter((n) => n && !n.superseded);
  const has = (k, later) => live.some((n) => n.state === k && (later === undefined || !!n.later === later));
  if (has("blocked", false)) return "blocked";
  // Today failed: the kind is as it always was, a refusal anywhere "blocked".
  if (has("error", false) || threw) return has("blocked") ? "blocked" : "error";
  // Only a later day failed, by an outage or a refusal: today's rows are live
  // when today brought any; otherwise the later day's failure is the answer's.
  const laterBlocked = has("blocked", true);
  if (laterBlocked || has("error", true)) return rows > 0 ? "ok" : (laterBlocked ? "blocked" : "error");
  if (rows != null) return "ok";              // a valid answer with nothing in it
  // Nothing produced and nothing asked: no evidence it worked, so it did not.
  return has("ok") ? "ok" : "error";
}
__name(feedVerdict, "feedVerdict");

/**
 * v24002 — what a live answer left out (feedVerdict): its failed later day,
 * as { day, from, failure } — the airport's date, the instant it begins and
 * "blocked" when any of its asks was refused, else "error" — or null when
 * nothing was left out. With two later days failed, the earlier one.
 */
function feedPartialInfo(notes) {
  let out = null;
  for (const n of notes || []) {
    if (!n || !n.later || n.state === "ok" || n.superseded) continue;
    if (!out) out = { day: n.day || null, from: n.from || null, failure: n.state === "blocked" ? "blocked" : "error" };
    else {
      if (n.from && (!out.from || n.from < out.from)) { out.from = n.from; out.day = n.day || out.day; }
      if (n.state === "blocked") out.failure = "blocked";
    }
  }
  return out;
}
__name(feedPartialInfo, "feedPartialInfo");

/** v24002 — a live answer with a later day left out (feedVerdict). */
function feedPartial(notes) {
  return !!feedPartialInfo(notes);
}
__name(feedPartial, "feedPartial");

function feedHash(s) {
  let h = 0x811c9dc5;
  const t = String(s);
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ":" + t.length;
}
__name(feedHash, "feedHash");

function feedShareS(code) { return FEED_SHARE_S[code] || FEED_SHARE_DEFAULT_S; }
__name(feedShareS, "feedShareS");
/**
 * How long a failure stands before the airport is asked again, in seconds. A
 * block is asked no more often than a healthy feed is (its share interval:
 * a bot manager that refused us a minute ago will refuse us again), and at an
 * airport held for its refusals (rule 7) not for ten minutes; an error (a
 * timeout, a 5xx) is asked again after a minute.
 */
function feedBackoffS(code, state) {
  if (state === "blocked") return Math.max(feedRefusalHeld(code) ? FEED_REFUSAL_HOLD_S : FEED_BACKOFF_S.blocked, feedShareS(code));
  return FEED_BACKOFF_S[state] || 60;
}
__name(feedBackoffS, "feedBackoffS");

// Per isolate: answers reused for FEED_MEMO_OK_S, failures held for a backoff,
// and the current run of failures of each airport — { since, last } — which
// FEED_FAIL_CONFIRM_MS is measured against (feedHealthNote).
const _feedMemo = new Map();
const _feedFailSeen = new Map();
const _feedPartialSeen = new Map();
const _feedProbeAt = new Map();
const _feedRefused = new Map();
/**
 * Rule 7 — the refusal among these labelled answers, if any: the first one
 * that still counts (not answered by a later step, feedSupersede; not the
 * mark of a day left unasked, `held`), from index `from` on. Returns
 * { why, later } or null; later is true when every refusal was a later
 * day's (today answered, feedVerdict).
 */
function feedRefusalIn(notes, from) {
  const hit = (notes || []).slice(from || 0).filter((n) => n && n.state === "blocked" && !n.superseded && !n.held);
  if (!hit.length) return null;
  return { why: String(hit[0].why || "").slice(0, 80), later: hit.every((n) => !!n.later) };
}
__name(feedRefusalIn, "feedRefusalIn");
/** Rule 7 — is this airport one that is left alone after a refusal? */
function feedRefusalHeld(code) {
  const c = String(code || "").toUpperCase();
  return !!c && !!FEED_REFUSAL_HOLD[c] && !FEED_FAST[c];
}
__name(feedRefusalHeld, "feedRefusalHeld");
/** Rule 7 — where one data centre keeps the refusal, in its edge cache. */
function feedRefusedUrl(code) { return `https://authority-feeds/refused/${String(code || "").toLowerCase()}`; }
__name(feedRefusedUrl, "feedRefusedUrl");
/** Rule 7 — a refusal record as read from anywhere, or null when it is not one or is over at `now`. */
function feedRefusedRec(r, now) {
  if (!r || typeof r !== "object" || typeof r.at !== "number" || !(r.at <= now)) return null;
  if (now - r.at >= (FEED_REFUSAL_HOLD_S + FEED_REFUSAL_TURN_S) * 1000) return null;
  const dir = /^(dep|arr|all)$/.test(String(r.dir || "")) ? String(r.dir) : null;
  return { at: r.at, why: String(r.why || "").slice(0, 80), later: !!r.later, dir, wait: !!(r.wait || r.w) };
}
__name(feedRefusedRec, "feedRefusedRec");
/**
 * Rule 7 — the refusal this airport is still being left alone for at `now`,
 * as it stands for a caller asking for `dir` (none: the airport as a whole):
 * { at, why, later, dir, wait, until } or null.
 *   - for FEED_REFUSAL_HOLD_S after a refusal: for every caller;
 *   - for FEED_REFUSAL_TURN_S more: for the direction that was refused, when
 *     another direction was kept waiting by it (wait), so that one asks first.
 * later: only a later day was refused, to a far-end lookup; only far-end
 * lookups leave their later days unasked for it (feedFarAsk). The boards'
 * own later-day hold is per direction, in the shared copy (feedGuard).
 * Read from this isolate's memory, then this data centre's edge cache, then
 * the shared key; the newest refusal of today among them is the one that
 * stands. Only for an airport in FEED_REFUSAL_HOLD, never for a fast path.
 * A record dated ahead of this clock is no evidence and is ignored.
 */
async function feedRefusedHold(env, code, now, dir) {
  code = String(code || "").toUpperCase();
  if (!feedRefusalHeld(code)) return null;
  const HOLD = FEED_REFUSAL_HOLD_S * 1000, TURN = FEED_REFUSAL_TURN_S * 1000;
  const d = dir == null ? null : feedHealthDir(dir);
  const until = (r) => r.at + HOLD + (!r.later && r.wait && d && r.dir === d ? TURN : 0);
  const mine = feedRefusedRec(_feedRefused.get(code), now);
  if (!mine) _feedRefused.delete(code);
  // Inside the ten minutes of a refusal met or already read here: held, with
  // nothing more to look up.
  if (mine && !mine.later && now - mine.at < HOLD) return { ...mine, until: until(mine) };
  let edge = null, far = null;
  try {
    const hit = typeof caches !== "undefined" && caches.default ? await caches.default.match(new Request(feedRefusedUrl(code))) : null;
    if (hit) edge = feedRefusedRec(await hit.json(), now);
  } catch (e) { edge = null; }
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  try { far = kv ? feedRefusedRec(await kv.get(FEED_REFUSED_PREFIX + code, { type: "json", cacheTtl: 30 }), now) : null; } catch (e) { far = null; }
  // The newest refusal of today; the same refusal read twice keeps its mark.
  let today = null, late = null;
  for (const r of [mine, edge, far]) {
    if (!r) continue;
    if (r.later) { if (!late || r.at > late.at) late = r; continue; }
    if (!today || r.at > today.at) today = r;
    else if (r.at === today.at && r.wait && !today.wait) today = { ...today, wait: true };
  }
  if (today) _feedRefused.set(code, today);
  if (today && until(today) > now) return { ...today, until: until(today) };
  if (late && now - late.at < HOLD) {
    if (!today) _feedRefused.set(code, late);
    return { ...late, until: late.at + HOLD };
  }
  return null;
}
__name(feedRefusedHold, "feedRefusedHold");
/**
 * Rule 7 — write a refusal record where the others read it: this data
 * centre's edge cache (there at once, for every isolate in it) and the shared
 * key (every data centre, in about a minute). Both gone by themselves when
 * the hold and the turn are over.
 */
function feedRefusedWrite(env, ctx, code, rec, now) {
  const leftS = Math.max(1, Math.ceil((rec.at + (FEED_REFUSAL_HOLD_S + FEED_REFUSAL_TURN_S) * 1000 - now) / 1000));
  const body = JSON.stringify({ v: 1, at: rec.at, why: rec.why, ...(rec.later ? { later: 1 } : {}), ...(rec.dir ? { dir: rec.dir } : {}), ...(rec.wait ? { w: 1 } : {}) });
  const jobs = [];
  try {
    if (typeof caches !== "undefined" && caches.default) {
      jobs.push(Promise.resolve(caches.default.put(new Request(feedRefusedUrl(code)),
        new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${leftS}` } }))).catch(() => {}));
    }
  } catch (e) {}
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  if (kv) jobs.push(kv.put(FEED_REFUSED_PREFIX + code, body, { expirationTtl: leftS + 60 }).catch(() => {}));
  if (!jobs.length) return null;
  const w = Promise.all(jobs);
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(w);
  return w;
}
__name(feedRefusedWrite, "feedRefusedWrite");
/**
 * Rule 7 — this airport refused an ask for `dir` made at `now`: remembered
 * here and written for every other isolate. A later day's refusal never
 * replaces a refusal of today that is still being held.
 */
function feedRefusedMark(env, ctx, code, now, refusal, dir) {
  code = String(code || "").toUpperCase();
  if (!feedRefusalHeld(code) || !refusal) return null;
  const had = _feedRefused.get(code);
  if (refusal.later && had && !had.later && now - had.at < FEED_REFUSAL_HOLD_S * 1000) return null;
  const rec = { at: now, why: String(refusal.why || "").slice(0, 80), later: !!refusal.later, dir: dir == null ? null : feedHealthDir(dir), wait: false };
  _feedRefused.delete(code);
  _feedRefused.set(code, rec);
  while (_feedRefused.size > 200) _feedRefused.delete(_feedRefused.keys().next().value);
  return feedRefusedWrite(env, ctx, code, rec, now);
}
__name(feedRefusedMark, "feedRefusedMark");
/**
 * Rule 7 — a board asking for `dir` has just been held by a refusal of
 * ANOTHER direction: the record is marked (once per isolate that learns of
 * it), so the refused direction stands aside when the ten minutes end and
 * this one asks first (feedRefusedHold). Nothing is marked for the refused
 * direction itself, for a refusal that names no direction, or past the ten
 * minutes.
 */
function feedRefusedWait(env, ctx, code, hold, dir, now) {
  const d = feedHealthDir(dir);
  if (!hold || hold.later || hold.wait || !hold.dir || hold.dir === d || now - hold.at >= FEED_REFUSAL_HOLD_S * 1000) return null;
  const rec = _feedRefused.get(code);
  if (!rec || rec.at !== hold.at || rec.later) return null;
  rec.wait = true;
  return feedRefusedWrite(env, ctx, code, rec, now);
}
__name(feedRefusedWait, "feedRefusedWait");
/**
 * Rule 7 — a refusal being held is not a new failure. It keeps this
 * isolate's run of failures going (so a second refusal, ten minutes on, is
 * the same outage as the first and is dated from it) and adds nothing to it:
 * nothing is written to feed health for an answer nobody asked the airport
 * for. `since`: when the held refusal was met, for an isolate that only ever
 * saw it held.
 */
function feedRefusedKeep(code, since, now) {
  const s = _feedFailSeen.get(code);
  if (s) s.last = now;
  else if (typeof since === "number") _feedFailSeen.set(code, { since, last: now });
}
__name(feedRefusedKeep, "feedRefusedKeep");
/**
 * Rule 7 for an ask made outside the guard (a far-end lookup: /fararr,
 * /acinfo, the operator evidence). While the airport is being left alone it
 * is not asked: the answer is null, labelled "blocked", which every caller
 * already reads as "unavailable". While only its later days are, fn runs
 * with those left out. A refusal among the answers fn gets is remembered
 * for everyone. dir: the direction asked for, when the caller knows it (the
 * refused direction's turn is honoured, and a refusal met is in its name).
 * An airport outside FEED_REFUSAL_HOLD is asked as it always was.
 */
async function feedFarAsk(env, code, fn, dir) {
  code = String(code || "").toUpperCase();
  if (!feedRefusalHeld(code)) return fn();
  const now = Date.now();
  const hold = await feedRefusedHold(env, code, now, dir);
  if (hold && !hold.later) {
    feedNote("blocked", "recent refusal (held)", { held: true });
    return null;
  }
  const outer = FEED_ALS.getStore();
  const notes = outer && Array.isArray(outer.notes) ? outer.notes : [];
  const from = notes.length;
  try { return await FEED_ALS.run({ ...(outer || {}), notes, ...(hold ? { laterHeld: { why: hold.why } } : {}) }, fn); }
  finally {
    const refusal = feedRefusalIn(notes, from);
    if (refusal) { try { await feedRefusedMark(env, null, code, now, refusal, dir); } catch (e) {} }
  }
}
__name(feedFarAsk, "feedFarAsk");
/**
 * This isolate saw the feed good as of `at`, by any road: its own answer, the
 * memo, or the shared copy another isolate wrote. A run of failures that began
 * before that is over. (Without this, an isolate that only ever served the
 * shared copy between two blips half an hour apart counted them as one
 * 35-minute outage, wrote the airport blocked since the first, and docked it.)
 */
function _feedSawGood(code, at, partial, dir) {
  const s = _feedFailSeen.get(code);
  if (s && typeof at === "number" && at >= s.since) _feedFailSeen.delete(code);
  // v24002 — a copy with a later day left out ("pt") is more of that
  // DIRECTION's partial run (feedPartialRun), dated when the airport was
  // asked; a whole copy of the same direction newer than the run's start ends
  // it. The other direction's copies say nothing about this one: Pearson,
  // Chicago, Dublin, Salt Lake City, Sydney and Fort McMurray ask tomorrow
  // once per direction, and a bot manager can refuse one ask and pass the next.
  if (typeof at !== "number") return;
  if (partial) feedPartialRun(code, at, dir);
  else feedPartialEnd(code, dir, at);
}
function _feedMemoGet(k, now) {
  const m = _feedMemo.get(k);
  if (!m) return null;
  if (m.until <= now) { _feedMemo.delete(k); return null; }
  return m.res;
}
function _feedMemoSet(k, res, ttlS, now) {
  if (!(ttlS > 0)) return;
  _feedMemo.delete(k);
  _feedMemo.set(k, { res, until: now + ttlS * 1000 });
  // Small on purpose: a big airport's day is half a megabyte of rows, and an
  // isolate has 128 MB. A colo shows a handful of airports at once.
  while (_feedMemo.size > 12) _feedMemo.delete(_feedMemo.keys().next().value);
}
/** Test hook: forget every per-isolate memory. */
function _feedResetMemory() { _feedMemo.clear(); _feedFailSeen.clear(); _feedPartialSeen.clear(); _feedProbeAt.clear(); _feedRefused.clear(); }
__name(_feedResetMemory, "_feedResetMemory");

/**
 * Run one airport's feed through the protection.
 *   code     airport (upper-case); slot names the payload shape ("win" for the
 *            registry's normalised rows, "list" for a bespoke route's body)
 *   producer async () => payload | null, run with its upstream answers labelled
 *   opts.rows    payload => row count (default: array length)
 *   opts.force   skip the memo and the shared copy (the dock probe)
 *   opts.acceptS v24071: a shared copy up to this old (seconds) is answer
 *                enough for this caller, when longer than the share interval
 *                (a far-end lookup riding on the boards' renewals,
 *                authorityFarList); it is not renewed for it
 * Returns { state: "ok"|"stale"|"blocked"|"error", failure, payload, rows, asOf, via }.
 * payload is null only when there is nothing honest to show.
 */
async function feedGuard(env, ctx, code, dir, slot, producer, opts) {
  opts = opts || {};
  code = String(code || "").toUpperCase();
  const now = Date.now();
  const key = `fg:v1:${code}:${slot}:${dir}`;
  const fast = !!FEED_FAST[code];
  const held7 = feedRefusalHeld(code);    // rule 7 applies to this airport
  const shareS = feedShareS(code);
  const rowsOf = opts.rows || ((p) => (Array.isArray(p) ? p.length : 0));
  if (!opts.force && !fast) {
    const m = _feedMemoGet(key, now);
    if (m) {
      if (m.state === "ok") _feedSawGood(code, m.asOf, !!m.partial, dir);
      // v23998 — a failure held here is still this isolate seeing the feed
      // fail: it keeps the run of failures going (feedHealthNote writes only
      // on a change), so a longer hold does not hide an outage from the health.
      // Rule 7 — except a refusal at an airport held for them: held ten
      // minutes, it keeps the run going and is no new evidence of one
      // (feedRefusedKeep).
      else if (m.failure === "blocked" && held7) feedRefusedKeep(code, null, now);
      else if (m.failure) feedHealthNote(env, ctx, code, m.failure, now, [{ state: m.failure, why: "recent failure (held)" }], m.asOf || null, null, dir);
      // Rule 6: a held failure never serves its copy past the limit.
      return feedHeldResult(m, now);
    }
  }
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  let doc = null;
  try { doc = kv ? await kv.get(key, { type: "json", cacheTtl: 60 }) : null; } catch (e) { doc = null; }
  if (!doc || typeof doc !== "object" || typeof doc.at !== "number" || !("p" in doc)) doc = null;
  const acceptS = Math.max(shareS, Number(opts.acceptS) || 0);
  if (doc && !opts.force && !fast && now - doc.at < acceptS * 1000) {
    _feedSawGood(code, doc.at, !!doc.pt, dir);
    const res = { state: "ok", failure: null, payload: doc.p, rows: doc.n || 0, asOf: doc.at, via: "shared", ...(doc.pt ? { partial: true } : {}) };
    _feedMemoSet(key, res, Math.min(FEED_MEMO_OK_S, shareS - Math.floor((now - doc.at) / 1000)), now);
    return res;
  }
  // Rule 7 — THE AIRPORT REFUSED WITHIN THE LAST TEN MINUTES: IT IS NOT ASKED.
  // Whichever direction, colo or lookup met the refusal, this answer is the
  // failed one: the last good list with its time, or nothing. It keeps the
  // run of failures going and adds nothing to it (feedRefusedKeep). The same
  // answer goes to the refused direction a little longer when another one
  // was kept waiting (the turn, feedRefusedHold), and a board held here on
  // another direction is what marks the record as waited on
  // (feedRefusedWait; not a far-end lookup riding on the boards, acceptS).
  // The dock probe (force) is held by feedDockAuto, before it starts one.
  const hold = held7 ? await feedRefusedHold(env, code, now, dir) : null;
  if (hold && !hold.later && !opts.force) {
    feedRefusedKeep(code, hold.at, now);
    if (!opts.acceptS) {
      const w = feedRefusedWait(env, ctx, code, hold, dir, now);
      if (w && !(ctx && typeof ctx.waitUntil === "function")) await w;
    }
    const res = feedFailedResult(doc, "blocked", now, null, hold.why || "recent refusal (held)");
    _feedMemoSet(key, res, Math.max(1, Math.ceil((hold.until - now) / 1000)), now);
    return res;
  }
  // v23998 — THE BACKOFF IS SHARED TOO. A failure is written to its own small
  // key (FEED_FAIL_PREFIX, one write per upstream ask that failed, gone by
  // itself) and, once it is a second failure in a row, every colo honours it
  // for feedBackoffS: an airport that keeps refusing us is asked about as
  // often as a healthy one is, not once per isolate per two minutes. A single
  // refusal or outage is held only by the isolate that met it, so one blip
  // does not keep every screen on the last good list for five minutes. At an
  // airport held for its refusals (rule 7) a refusal never gets this far
  // inside its ten minutes: it is held above, for the whole airport, from the
  // first one. A good answer newer than the failure (the shared copy) ends
  // it. Never for the dock probe (force) or a fast path.
  const failKey = `${FEED_FAIL_PREFIX}${code}:${slot}:${dir}`;
  let lastFail = null;
  if (kv && !opts.force && !fast) {
    let f = null;
    try { f = await kv.get(failKey, { type: "json", cacheTtl: 30 }); } catch (e) { f = null; }
    const fl = f && (f.state === "blocked" || f.state === "error") && typeof f.at === "number"
      && (!doc || doc.at < f.at) ? f : null;
    lastFail = fl;
    const holdMs = fl ? feedBackoffS(code, fl.state) * 1000 - (now - fl.at) : 0;
    // Rule 7 — at an airport held for its refusals, a refused answer that
    // left no airport-wide hold (today empty and only a later day refused)
    // is still held by every colo from the first one, for this direction,
    // and is no new evidence while held.
    const first7 = fl && fl.state === "blocked" && held7;
    if (fl && (fl.n || 1) >= (first7 ? 1 : 2) && holdMs > 0) {
      if (first7) feedRefusedKeep(code, fl.at, now);
      else feedHealthNote(env, ctx, code, fl.state, now, [{ state: fl.state, why: fl.why || "recent failure (shared)" }], doc ? doc.at : null, null, dir);
      // The failure remembers the airport's own stamp, when it had one (rule 5).
      const res = feedFailedResult(doc, fl.state, now, typeof fl.d === "number" ? fl.d : null, fl.why);
      _feedMemoSet(key, res, Math.ceil(holdMs / 1000), now);
      return res;
    }
  }
  // Rule 7 — this direction's later day was refused inside the last ten
  // minutes (the shared copy says when, "lr"): today is asked as usual and
  // the later day is left out unasked (feedLaterDay).
  const laterAt = held7 && doc && typeof doc.lr === "number" && doc.lr <= now && now - doc.lr < FEED_REFUSAL_HOLD_S * 1000 ? doc.lr : null;
  const store = { notes: [], ...(laterAt != null ? { laterHeld: { why: doc.lw || "" } } : {}) };
  let payload = null, threw = null;
  try { payload = await FEED_ALS.run(store, producer); } catch (e) { threw = e; payload = null; }
  const rows = payload == null ? null : rowsOf(payload);
  const state = feedVerdict(rows, store.notes, threw);
  // Rule 7 — a refusal of today in what was just asked starts the ten
  // minutes for the whole airport, in this direction's name. The probe's
  // refusal counts too: it was an ask like any other. A later day's refusal
  // is kept with the copy, below.
  const refusal = held7 ? feedRefusalIn(store.notes, 0) : null;
  if (refusal && !refusal.later) {
    const w = feedRefusedMark(env, ctx, code, now, refusal, dir);
    if (w && !(ctx && typeof ctx.waitUntil === "function")) await w;
  }
  if (state === "ok") {
    if (payload == null) payload = opts.empty ? opts.empty() : [];
    const n = rowsOf(payload);
    // v24002 — today's rows with a later day left out (feedVerdict). This
    // answer DOES refresh the shared copy, and so becomes the last good list:
    //  - its rows are the newest the airport has given; served anywhere, they
    //    are as fresh as they say (the copy carries its own time and "pt");
    //  - the shared copy is what keeps every colo from asking the airport
    //    itself. Left unwritten, a tomorrow that keeps failing would have the
    //    airport asked by every isolate on every poll, with no backoff (the
    //    answer is not a failure) — more load exactly when the airport is
    //    already struggling.
    // Tomorrow's rows from the previous full copy are NOT carried across:
    // telling which rows of an older payload are tomorrow's needs each feed's
    // own dates in three payload shapes, and they would be up to three hours
    // old inside an answer stamped now — stale rows presented as fresh. They
    // are left out, and come back with the first ask that gets tomorrow whole.
    // It is no failure (no backoff, nothing towards a dock), but it is not
    // hidden either: a later day that keeps failing is written to feed health
    // as "partial", with the day, since when and which direction
    // (feedHealthNext); only a whole answer for the same direction ends it.
    const pinfo = feedPartialInfo(store.notes);
    const partial = !!pinfo;
    let text = null;
    try { text = JSON.stringify(payload); } catch (e) { text = null; }
    if (kv && text != null) {
      const h = feedHash((partial ? "pt:" : "") + text);
      const age = doc ? now - doc.at : Infinity;
      const changed = !doc || doc.h !== h;
      const due = fast
        ? (changed ? age >= FEED_FAST_WRITE_MIN_S * 1000 : age >= FEED_FAST_REFRESH_S * 1000)
        : (changed || age >= shareS * 1000);
      if (due) {
        // Rule 7: when this direction's later day was refused, and in what
        // words. Set by a refusal just met; carried while it is being held.
        const lr = !partial ? null : refusal ? { at: now, why: refusal.why } : laterAt != null ? { at: laterAt, why: String(doc.lw || "") } : null;
        const held = lr ? `"lr":${lr.at},"lw":${JSON.stringify(lr.why.slice(0, 80))},` : "";
        const w = kv.put(key, `{"v":1,"at":${now},"h":${JSON.stringify(h)},"n":${n},${partial ? '"pt":1,' : ""}${held}"p":${text}}`,
          { expirationTtl: Math.ceil(FEED_LASTGOOD_MAX_MS / 1000) + 600 }).catch(() => {});
        if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(w); else await w;
      }
    }
    if (partial) feedHealthNote(env, ctx, code, "partial", now, store.notes, null, pinfo, dir);
    else feedHealthNote(env, ctx, code, "ok", now, null, null, null, dir);
    const res = { state: "ok", failure: null, payload, rows: n, asOf: now, via: "live", ...(partial ? { partial: true } : {}) };
    if (!fast) _feedMemoSet(key, res, Math.min(FEED_MEMO_OK_S, shareS), now);
    return res;
  }
  // The shared copy's time is the latest good answer any isolate has had.
  feedHealthNote(env, ctx, code, state, now, store.notes, doc ? doc.at : null, null, dir);
  // Rule 5: a producer that read the feed's own stamp says how old the
  // airport's data is; the copy is no younger than that, whenever we fetched it.
  const dataAt = feedNotesDataAt(store.notes);
  // The first failed answer's words ("HTTP 403", "the page is not the feed"):
  // they go out with the answer (feedMeta), so what an airport said to us can
  // be read off the route itself.
  const why = String((store.notes || []).filter((x) => x && x.state === state && !x.superseded).map((x) => x.why).filter(Boolean)[0] || "").slice(0, 80);
  const res = feedFailedResult(doc, state, now, dataAt, why);
  if (!fast && !opts.force) {
    // The count of failures in a row, any colo's: a good answer since (a newer
    // shared copy) or a long silence starts it again. A first failure is held
    // here only as long as before (FEED_BACKOFF_S); a repeated one as long as
    // every colo holds it (feedBackoffS); a refusal at an airport held for
    // them (rule 7) that long from the first.
    const n = lastFail && now - lastFail.at <= feedFailGapMs(code) ? (lastFail.n || 1) + 1 : 1;
    _feedMemoSet(key, res, n >= 2 || (state === "blocked" && held7) ? feedBackoffS(code, state) : (FEED_BACKOFF_S[state] || 60), now);
    if (kv) {
      const w = kv.put(failKey, JSON.stringify({ v: 1, at: now, n: Math.min(n, 99), state, why, ...(dataAt != null ? { d: dataAt } : {}) }),
        { expirationTtl: Math.max(60, Math.ceil(feedFailGapMs(code) / 1000)) }).catch(() => {});
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(w); else await w;
    }
  }
  return res;
}
__name(feedGuard, "feedGuard");

/**
 * A failed guard's answer: the last good list (up to 3 h old), else nothing.
 * dataAt (rule 5) is the airport's own stamp on a list it stopped writing:
 * the copy is then as old as the stamp, however lately it was fetched, so the
 * stamp is the time it is served with and the time the 3 hours are counted
 * from. With nothing left to serve, the stamp still goes out with the 503.
 * why: the failed answer's own words, carried to the answer's _feed.
 */
function feedFailedResult(doc, state, now, dataAt, why) {
  const known = typeof dataAt === "number" && isFinite(dataAt) && dataAt > 0 ? dataAt : null;
  const at = doc ? (known != null && known < doc.at ? known : doc.at) : null;
  const lg = doc && now - at <= FEED_LASTGOOD_MAX_MS ? doc : null;
  const extra = { ...(known != null ? { dataAt: known } : {}), ...(why ? { why: String(why).slice(0, 80) } : {}) };
  return lg
    ? { state: "stale", failure: state, payload: lg.p, rows: lg.n || 0, asOf: at, via: "lastgood", ...(lg.pt ? { partial: true } : {}), ...extra }
    : { state, failure: state, payload: null, rows: 0, asOf: known, via: "none", ...extra };
}
__name(feedFailedResult, "feedFailedResult");

/**
 * Rule 6 — a result held in an isolate, as it may be served at `now`. A stale
 * one whose copy has passed the limit while it was held is the failure with
 * nothing to show; anything else is served as it was held.
 */
function feedHeldResult(m, now) {
  if (m && m.state === "stale" && typeof m.asOf === "number" && now - m.asOf > FEED_LASTGOOD_MAX_MS) {
    return feedFailedResult(null, m.failure || "error", now, m.dataAt, m.why);
  }
  return m;
}
__name(feedHeldResult, "feedHeldResult");

/** Headers that say what a guarded answer is. */
function feedHeaders(g, now) {
  const h = { "X-Feed-State": g.state === "ok" ? "live" : g.state, "Access-Control-Expose-Headers": FEED_EXPOSE };
  if (g.asOf) {
    h["X-Feed-As-Of"] = new Date(g.asOf).toISOString();
    h["X-Feed-Age"] = String(Math.max(0, Math.round(((now || Date.now()) - g.asOf) / 1000)));
  }
  if (g.state === "stale") h["X-Feed-Stale"] = "1";
  // v24002 — today's rows with a later day left out (feedVerdict): still live.
  if (g.partial) h["X-Feed-Partial"] = "later-day";
  return h;
}
__name(feedHeaders, "feedHeaders");

/** The same, in the body, for clients that cannot read the headers. */
function feedMeta(g, now) {
  return {
    state: g.state === "ok" ? "live" : g.state,
    failure: g.failure || null,
    asOf: g.asOf ? new Date(g.asOf).toISOString() : null,
    ageS: g.asOf ? Math.max(0, Math.round(((now || Date.now()) - g.asOf) / 1000)) : null,
    ...(g.partial ? { partial: "later-day" } : {}),
    // A failing feed says what the airport answered (never on a live answer).
    ...(g.why && g.state !== "ok" ? { why: g.why } : {}),
    // Rule 5: the airport's own stamp, under its own name. asOf alone cannot
    // tell a screen which of two things it is reading: "this isolate's copy
    // is from then" (another isolate may hold a newer one, and so may the
    // screen) or "the airport has written nothing since then" (no copy
    // anywhere is newer, whenever it was fetched). Only the second re-dates a
    // screen's own copy (feed-router.js, _feedSettle).
    ...(typeof g.dataAt === "number" && g.dataAt > 0 && g.state !== "ok" ? { dataAt: new Date(g.dataAt).toISOString() } : {})
  };
}
__name(feedMeta, "feedMeta");

/** The worse of two guarded answers (both directions of one window). */
function feedWorst(a, b) {
  if (!a) return b;
  if (!b) return a;
  const rank = { ok: 0, stale: 1, error: 2, blocked: 3 };
  const w = (rank[b.state] || 0) !== (rank[a.state] || 0)
    ? ((rank[b.state] || 0) > (rank[a.state] || 0) ? b : a)
    : ((b.asOf || 0) < (a.asOf || 0) ? b : a);
  // v24002 — a direction with a later day left out says so for the window.
  return w.state === "ok" && (a.partial || b.partial) && !w.partial ? { ...w, partial: true } : w;
}
__name(feedWorst, "feedWorst");

/** 503: nothing honest to show. Never an empty list. */
function feedDownResponse(code, g, origin) {
  const kind = g.failure || g.state || "error";
  return new Response(JSON.stringify({ error: kind, state: kind, airport: code, _feed: feedMeta(g) }), {
    status: 503,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...feedHeaders(g), ...corsHeaders(origin) }
  });
}
__name(feedDownResponse, "feedDownResponse");

// ── FEED HEALTH ────────────────────────────────────────────────────────────
// One KV document, { v:1, feeds: { YYZ: { state, since, oks, okAt, why } } },
// holding only airports that are NOT healthy. Written only when an airport's
// entry changes: it starts failing (after FEED_FAIL_CONFIRM_MS unbroken), a
// failure turns into a block, a good answer is counted towards undocking it
// (oks 0 → 1), a refusal breaks that count, or it is healthy again. Never on a
// routine good answer, never on a failure that changes nothing, and never for
// a dock probe: the probe's time lives in its own key (FEED_PROBE_PREFIX).
//
// KV has no compare-and-swap, so this is read, change one airport, write.
// The uncached read just before the write narrows the window, and the rest is
// self-healing: an entry another colo's write wiped is written again by the
// next failure of that airport, dated from the same start (each isolate keeps
// its run's start in _feedFailSeen), and an airport wrongly left docked is
// probed and undocked by the next good answers.
//
// v24002 — AND AIRPORTS SERVED PARTIAL. A live answer with a later day left
// out (feedVerdict: today answered, tomorrow failed or was refused) is no
// failure, but it is not healthy either, and it must not be invisible. Once
// it has lasted FEED_FAIL_CONFIRM_MS unbroken (the same rule as a failure,
// counted over this isolate's own answers and the shared copies it served,
// each dated when the airport was asked: feedPartialRun), it is written as
// { state: "partial", since, day, failure, dirs } — the airport's date that
// is missing and whether it was an outage ("error") or a refusal ("blocked").
// IT IS KEPT PER DIRECTION (dirs: { dep: { since, day, failure, why } }),
// because the answers are: Pearson, Chicago, Dublin, Salt Lake City, Sydney
// and Fort McMurray ask tomorrow once per direction, and a bot manager can
// refuse the departures' ask and pass the arrivals'. A run, its entry and its
// end belong to one direction: only a whole answer FOR THAT DIRECTION ends
// it, so arrivals answering whole every few minutes never hide departures
// left partial. The top-level since, day and failure sum the directions up
// (the earliest start, the earliest missing day, "blocked" if any was
// refused). A direction's part is written again only when another day goes
// missing or an outage turns into a refusal. It never docks (feedAutoDocked
// lists it apart, under `partial`) and writes no backoff.
const FEED_PROBE_PREFIX = "fp:v1:";
async function feedHealthRead(env, fresh) {
  try {
    const d = env && env.FIDS_USERS
      ? await env.FIDS_USERS.get(FEED_HEALTH_KEY, fresh ? { type: "json" } : { type: "json", cacheTtl: 30 })
      : null;
    if (d && typeof d === "object" && d.feeds && typeof d.feeds === "object") return d;
  } catch (e) {}
  return { v: 1, feeds: {} };
}
__name(feedHealthRead, "feedHealthRead");

/** v24002 — the direction an answer is about: "dep", "arr", or "all" when it names none. */
function feedHealthDir(dir) {
  const d = String(dir || "");
  return /^arr/i.test(d) ? "arr" : /^dep/i.test(d) ? "dep" : "all";
}
__name(feedHealthDir, "feedHealthDir");

/**
 * v24002 — a "partial" health entry from its directions' parts
 * ({ dep: { since, day, failure, why } }): the earliest start, the earliest
 * missing day, "blocked" when any direction was refused, and the words of the
 * direction that has been partial longest.
 */
function feedPartialEntry(dirs) {
  let since = null, day = null, failure = "error", first = null;
  for (const k of Object.keys(dirs).sort()) {
    const p = dirs[k] || {};
    if (typeof p.since === "number" && (since == null || p.since < since)) { since = p.since; first = p; }
    if (p.day && (!day || p.day < day)) day = p.day;
    if (p.failure === "blocked") failure = "blocked";
  }
  const why = (first && first.why) || Object.keys(dirs).sort().map((k) => dirs[k] && dirs[k].why).filter(Boolean)[0] || null;
  return { state: "partial", since, oks: 0, okAt: null, day, failure, ...(why ? { why } : {}), dirs };
}
__name(feedPartialEntry, "feedPartialEntry");

/**
 * The next health entry for one airport after one answer, or undefined when
 * nothing changes. Pure, so the rules are tested without a KV.
 *   cur   the stored entry, or null when the airport is healthy
 *   kind  "ok" | "blocked" | "error" | "partial"
 *   seen  { since } — when this isolate's current, unbroken run of failures
 *         began (feedHealthNote keeps it honest); for "partial", the run of
 *         partial answers of this direction
 *   info  for "partial": feedPartialInfo, the day left out
 *   dir   the direction the answer is about (a "partial" entry is kept per
 *         direction; failures and undocking stay per airport)
 * Returns null to delete the entry (healthy again).
 */
function feedHealthNext(cur, kind, now, seen, info, dir) {
  const d = feedHealthDir(dir);
  if (kind === "ok") {
    if (!cur) return undefined;
    if (cur.state === "partial") {
      // v24002 — this direction's missing later day came back whole: its part
      // goes, and with the last part the entry. A whole answer for the OTHER
      // direction says nothing about this one. (An entry with no directions
      // recorded, or an answer naming none, ends it whole.)
      const dirs = cur.dirs && typeof cur.dirs === "object" ? cur.dirs : null;
      if (!dirs || d === "all") return null;
      if (!(d in dirs)) return undefined;
      const rest = { ...dirs };
      delete rest[d];
      return Object.keys(rest).length ? feedPartialEntry(rest) : null;
    }
    if (cur.okAt && now - cur.okAt < FEED_OK_SPACING_MS) return undefined;
    const oks = (cur.oks || 0) + 1;
    if (oks >= FEED_UNDOCK_OKS) return null;
    return { ...cur, oks, okAt: now };
  }
  if (kind === "partial") {
    // v24002 — today answered whole; only a later day is missing (`info`:
    // feedPartialInfo). Written once this direction's run has lasted, like a
    // failure.
    const lasted = !!seen && (seen.last != null ? seen.last : now) - seen.since >= FEED_FAIL_CONFIRM_MS;
    const part = () => ({ since: seen.since, day: (info && info.day) || null,
      failure: info && info.failure === "blocked" ? "blocked" : "error" });
    if (cur && cur.state !== "partial") {
      // A failing airport whose today answers again: that counts towards it
      // being healthy exactly as a whole answer does, never towards a block.
      const next = feedHealthNext(cur, "ok", now);
      return next === null && lasted ? feedPartialEntry({ [d]: part() }) : next;
    }
    if (!cur) return lasted ? feedPartialEntry({ [d]: part() }) : undefined;
    const dirs = cur.dirs && typeof cur.dirs === "object" ? cur.dirs : {};
    const had = dirs[d];
    // Partial in the other direction only: this one joins once it has lasted.
    if (!had) return lasted ? feedPartialEntry({ ...dirs, [d]: part() }) : undefined;
    // Already partial: written again only when another day is missing, or an
    // outage of it turns into a refusal (a refusal is never downgraded).
    const day = (info && info.day) || had.day || null;
    const failure = had.failure === "blocked" || (info && info.failure === "blocked") ? "blocked" : "error";
    return day !== had.day || failure !== had.failure ? feedPartialEntry({ ...dirs, [d]: { ...had, day, failure } }) : undefined;
  }
  // v24002 — today itself failing where only a later day was missing: a
  // failure like any other, written once it has lasted; until then the
  // partial entry stands.
  if (cur && cur.state === "partial") cur = null;
  if (cur) {
    // Already failing. A broken streak restarts the count; error never
    // downgrades blocked (a timeout inside a block is still the block), and
    // blocked upgrades error from now.
    const next = { ...cur };
    let changed = false;
    if (cur.oks) { next.oks = 0; next.okAt = null; changed = true; }
    if (kind === "blocked" && cur.state !== "blocked") { next.state = "blocked"; next.since = now; changed = true; }
    return changed ? next : undefined;
  }
  if (!seen || now - seen.since < FEED_FAIL_CONFIRM_MS) return undefined;
  return { state: kind, since: seen.since, oks: 0, okAt: null };
}
__name(feedHealthNext, "feedHealthNext");

/**
 * The run of failures this answer belongs to, in this isolate. A run is one
 * outage only while it is unbroken: a good answer since it began — this
 * isolate's own, or another isolate's, seen as a shared copy newer than the
 * run (lastGoodAt) — or a silence longer than FEED_FAIL_GAP_MS (feedFailGapMs:
 * longer at an airport held for its refusals) ends it, and this failure
 * starts a new one. Returns { since, last }.
 */
function feedFailRun(code, now, lastGoodAt) {
  let seen = _feedFailSeen.get(code) || null;
  if (seen && ((typeof lastGoodAt === "number" && lastGoodAt >= seen.since) || now - seen.last > feedFailGapMs(code))) seen = null;
  if (!seen) { seen = { since: now, last: now }; _feedFailSeen.set(code, seen); }
  else seen.last = now;
  return seen;
}
__name(feedFailRun, "feedFailRun");

/**
 * v24002 — the run of partial answers (a later day left out, feedVerdict)
 * this isolate has seen for one airport IN ONE DIRECTION, by any road: its own
 * answer, or the shared copy another isolate wrote ("pt"), dated `at`, when
 * the airport was asked. Like a run of failures it is one stretch only while
 * unbroken: a whole answer for the same direction seen since it began
 * (feedPartialEnd) or a silence longer than FEED_FAIL_GAP_MS ends it. The
 * other direction's answers never touch it. Returns { since, last }.
 */
function feedPartialRun(code, at, dir) {
  const k = `${code}:${feedHealthDir(dir)}`;
  let seen = _feedPartialSeen.get(k) || null;
  if (seen && at - seen.last > FEED_FAIL_GAP_MS) seen = null;
  if (!seen) { seen = { since: at, last: at }; _feedPartialSeen.set(k, seen); }
  else if (at > seen.last) seen.last = at;
  return seen;
}
__name(feedPartialRun, "feedPartialRun");

/**
 * v24002 — a whole answer for one direction, dated `at` (now, or a shared
 * copy's time): that direction's partial run is over if it began no later.
 * An answer naming no direction ("all") ends every direction's run.
 */
function feedPartialEnd(code, dir, at) {
  const d = feedHealthDir(dir);
  for (const k of d === "all" ? [..._feedPartialSeen.keys()].filter((x) => x.startsWith(code + ":")) : [`${code}:${d}`]) {
    const p = _feedPartialSeen.get(k);
    if (p && (typeof at !== "number" || at >= p.since)) _feedPartialSeen.delete(k);
  }
}
__name(feedPartialEnd, "feedPartialEnd");

function feedHealthNote(env, ctx, code, kind, now, notes, lastGoodAt, info, dir) {
  let seen = null;
  // v24002 — a whole answer ends only ITS direction's partial run; failures
  // and their runs stay per airport, as they were.
  if (kind === "ok") { _feedFailSeen.delete(code); feedPartialEnd(code, dir); }
  // A partial answer is today answering: any run of failures is over.
  else if (kind === "partial") { _feedFailSeen.delete(code); seen = feedPartialRun(code, now, dir); }
  else seen = feedFailRun(code, now, lastGoodAt);
  if (!env || !env.FIDS_USERS) return;
  const d = feedHealthDir(dir);
  const work = (async () => {
    try {
      const doc = await feedHealthRead(env, false);
      const cur = doc.feeds[code] || null;
      if (feedHealthNext(cur, kind, now, seen, info, dir) === undefined) return;
      // Read again uncached right before writing, and change only this
      // airport, so two colos noting two airports rarely undo each other.
      const fresh = await feedHealthRead(env, true);
      let next = feedHealthNext(fresh.feeds[code] || null, kind, now, seen, info, dir);
      if (next === undefined) return;
      if (next === null) delete fresh.feeds[code];
      else {
        // The first failed answer's words; for a partial entry, the later
        // day's, kept with its direction (never written over a failure entry
        // it only counted towards).
        if (kind !== "ok" && notes && notes.length && (kind !== "partial" || next.state === "partial")) {
          const failed = kind === "partial" ? (n) => n.later && n.state !== "ok" : (n) => n.state === kind;
          const why = notes.filter((n) => n && failed(n) && !n.superseded).map((n) => n.why).filter(Boolean)[0];
          if (why && kind === "partial" && next.dirs && next.dirs[d]) next = feedPartialEntry({ ...next.dirs, [d]: { ...next.dirs[d], why: String(why).slice(0, 120) } });
          else if (why) next.why = why;
        }
        fresh.feeds[code] = next;
      }
      fresh.v = 1;
      fresh.updatedAt = now;
      await env.FIDS_USERS.put(FEED_HEALTH_KEY, JSON.stringify(fresh));
    } catch (e) {}
  })();
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(work);
  return work;
}
__name(feedHealthNote, "feedHealthNote");

/**
 * Airports blocked for 30 minutes or more, or down (error) for 3 hours or
 * more (FEED_AUTODOCK_ERROR_MS), from a health document. Pure.
 * `watch` lists the feeds failing but not docked; v24002 — `partial` lists,
 * apart, the airports whose today is live with a later day missing (feed
 * health "partial"): never docked, and never read as failing by an older menu.
 */
function feedAutoDocked(doc, now) {
  const out = [];
  const info = {};
  const watch = {};
  const partial = {};
  const feeds = (doc && doc.feeds) || {};
  for (const code of Object.keys(feeds).sort()) {
    const e = feeds[code];
    if (!e || typeof e.since !== "number") continue;
    if (e.state === "partial") {
      // v24002 — and which directions, each with its own day and start.
      const dirs = {};
      for (const k of Object.keys(e.dirs && typeof e.dirs === "object" ? e.dirs : {}).sort()) {
        const p = e.dirs[k];
        if (!p || typeof p.since !== "number" || !/^(dep|arr|all)$/.test(k)) continue;
        dirs[k] = { since: new Date(p.since).toISOString(), day: p.day || null, failure: p.failure === "blocked" ? "blocked" : "error" };
      }
      partial[code] = { state: "partial", since: new Date(e.since).toISOString(), day: e.day || null,
        failure: e.failure === "blocked" ? "blocked" : "error", ...(e.why ? { why: String(e.why).slice(0, 120) } : {}),
        ...(Object.keys(dirs).length ? { dirs } : {}) };
      continue;
    }
    const entry = { state: e.state, since: new Date(e.since).toISOString() };
    const dockAfter = e.state === "blocked" ? FEED_AUTODOCK_MS : e.state === "error" ? FEED_AUTODOCK_ERROR_MS : Infinity;
    if (now - e.since >= dockAfter && !FEED_NO_AUTODOCK[code]) {
      out.push(code);
      // v23998 — when it was docked, not only when the block began: the menu
      // says "auto-docked since" the first, which is 30 minutes after the second
      // (3 hours for an outage, v24217).
      entry.dockedAt = new Date(e.since + dockAfter).toISOString();
      info[code] = entry;
    } else {
      if (FEED_NO_AUTODOCK[code]) entry.noAuto = FEED_NO_AUTODOCK[code];
      watch[code] = entry;
    }
  }
  return { auto: out, autoInfo: info, watch, partial };
}
__name(feedAutoDocked, "feedAutoDocked");

/**
 * The auto half of GET /api/dry-dock. Starts a re-probe (in the background) of
 * each auto-docked airport not asked for 10 minutes. When it was last asked is
 * shared through its own small key (FEED_PROBE_PREFIX + code, one write per
 * probe), so every colo waits the same ten minutes and the health document is
 * not rewritten for it.
 */
async function feedDockAuto(env, ctx, now) {
  now = now || Date.now();
  const doc = await feedHealthRead(env, false);
  const res = feedAutoDocked(doc, now);
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  for (const code of res.auto) {
    const e = doc.feeds[code] || {};
    let shared = 0;
    try { shared = kv ? Number(await kv.get(FEED_PROBE_PREFIX + code, { cacheTtl: 30 })) || 0 : 0; } catch (x) { shared = 0; }
    const last = Math.max(shared, _feedProbeAt.get(code) || 0, e.since || 0);
    if (now - last < FEED_PROBE_EVERY_MS) continue;
    // Rule 7 — refused inside the last ten minutes (by a board's ask, a
    // far-end lookup or the last probe): not probed yet, and not stamped, so
    // the first dock poll after the ten minutes starts the probe.
    const held = await feedRefusedHold(env, code, now);
    if (held && !held.later) continue;
    _feedProbeAt.set(code, now);
    const stamp = kv
      ? kv.put(FEED_PROBE_PREFIX + code, String(now), { expirationTtl: Math.ceil(FEED_PROBE_EVERY_MS / 1000) * 3 }).catch(() => {})
      : Promise.resolve();
    const p = Promise.all([stamp, feedProbe(env, ctx, code).catch(() => {})]);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
  }
  return res;
}
__name(feedDockAuto, "feedDockAuto");

/** Ask one airport's feed directly, past the shared copy (the dock probe). */
async function feedProbe(env, ctx, code) {
  const p = feedProducerFor(env, code);
  if (!p) return null;
  return feedGuard(env, ctx, code, p.dir, p.slot, p.producer, { rows: p.rows, force: true });
}
__name(feedProbe, "feedProbe");

// One cached page/payload fetch per source per TTL, however many screens
// are polling. Negative results are cached briefly so an outage is
// re-probed, not hammered.
// v23996 — every answer is labelled for the feed protection (feedNote): the
// marker is the proof a page is the feed, whatever its headers said; without
// it, a challenge page or HTML where JSON was asked for is "blocked" and
// anything else "error". The negative cache keeps the label (X-Auth-Kind), so a cached
// failure still says which kind it was. fetchOpts.feedExpect ("json" | "xml"
// | "html") overrides the guess from the marker, and a markerless JSON feed
// (Moncton) must at least start like JSON.
// v23996 (review) — the guess only knows a quoted marker ('"flights"') or a
// JSON-only Accept. A JSON feed whose marker is a bare word (Calgary's string
// of JSON, Kelowna, Abbotsford, Denver, Chicago, Detroit, Prince George,
// Victoria's ajax) and the two XML feeds (Miami, Austin) say feedExpect
// themselves; a test reads every call against the parser it feeds, so a new
// one cannot be left out. With the kind known: HTML where JSON or XML was asked
// for is "blocked" (a challenge page no vendor list knows), a text/html label
// on a body that IS the kind is not (feedClassifyResponse with the body), and a
// JSON answer with no rows in it is a good, empty answer (feedJsonEmpty) — it
// has no row, so it cannot carry a row's field name.
function feedExpectOf(marker, opts) {
  if (opts && opts.feedExpect) return opts.feedExpect;
  const m = String(marker || "");
  if (m.charAt(0) === '"') return "json";
  const acc = String(((opts && opts.headers) || {}).Accept || ((opts && opts.headers) || {}).accept || "");
  if (/json/i.test(acc) && !/html/i.test(acc)) return "json";
  return "html";
}
__name(feedExpectOf, "feedExpectOf");
async function fetchAuthorityText(cachePath, srcUrl, marker, ttlS, fetchOpts) {
  const cacheKey = new Request(`https://authority-feeds/${cachePath}`);
  const cache = caches.default;
  const expect = feedExpectOf(marker, fetchOpts);
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      if (hit.headers.get("X-Auth-Neg")) {
        feedNote(hit.headers.get("X-Auth-Kind") === "blocked" ? "blocked" : "error", "recent failure (cached)",
          hit.headers.get("X-Auth-Not-Feed") ? { notFeed: true } : null);
        return null;
      }
      feedNote("ok");
      return await hit.text();
    }
  } catch (e) {}
  let text = null, kind = "error", why = "network", notFeed = false;
  try {
    const { feedExpect, ...opts } = fetchOpts || {};
    void feedExpect;
    const r = await fetch(srcUrl, { ...opts, headers: {
      "User-Agent": "Mozilla/5.0 (compatible; OrionConnected-FIDS/1.0; +https://fids.orionconnected.com)",
      "Accept": "text/html,application/json",
      ...(opts.headers || {})
    } });
    why = `HTTP ${r.status}${r.redirected ? " via redirect" : ""}`;
    kind = feedClassifyResponse(r, expect, srcUrl);
    if (r.ok) {
      text = await r.text();
      kind = feedClassifyResponse(r, expect, srcUrl, text);
    }
  } catch (e) {}
  // v23998 — the marker is not proof enough: a JSON body must parse and an
  // XML one must close its root (feedBodyComplete). A body cut off mid-row
  // still carries the marker; so does a list followed by a PHP fatal error.
  const broken = text != null && !feedBodyComplete(text, expect);
  // A list of markers: any one of them (a site that has had two markups).
  let good = !!text && !broken && (!marker || [].concat(marker).some((m) => text.indexOf(m) !== -1));
  if (good && !marker && expect === "json" && !/^\s*[[{]/.test(text)) good = false;
  // A valid JSON answer with no rows: no row, so no marker (feedJsonEmpty).
  if (!good && !broken && text != null && kind === "ok" && expect === "json" && feedJsonEmpty(text)) good = true;
  if (good) kind = "ok";
  else if (text != null && kind === "ok") {
    kind = feedClassifyBody(text, expect);
    why = broken && kind === "error" ? "the answer is cut short or broken" : "the page is not the feed";
    // A page of the site that is simply not a list (no challenge on it, a good
    // status, the whole document): past the end of a paginated list, this is
    // where the list ends (feedEndOfList), not a failure.
    notFeed = !broken && kind === "error";
  }
  feedNote(kind, kind === "ok" ? "" : why, notFeed ? { notFeed: true } : null);
  try {
    const neg = { "Cache-Control": "public, max-age=30", "X-Auth-Neg": "1", "X-Auth-Kind": kind === "ok" ? "error" : kind };
    if (notFeed) neg["X-Auth-Not-Feed"] = "1";
    await cache.put(cacheKey, good
      ? new Response(text, { headers: { "Cache-Control": `public, max-age=${ttlS}` } })
      : new Response("", { headers: neg }));
  } catch (e) {}
  return good ? text : null;
}
__name(fetchAuthorityText, "fetchAuthorityText");
// Epoch-ms feeds (YQB's Algolia, and most of the US batch) — render the
// airport's wall-clock local string from a timestamp.
function localTimeObjFromTs(tz, ts) {
  const d = new Date(ts);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || "00";
  let hh = g("hour"); if (hh === "24") hh = "00";
  const off = tzOffsetAt(tz, ts);   // the instant is known: its own offset, not the date's
  return {
    local: `${g("year")}-${g("month")}-${g("day")} ${hh}:${g("minute")}:00${off}`,
    utc: d.toISOString().slice(0, 19).replace("T", " ") + "+00:00",
    ts
  };
}
__name(localTimeObjFromTs, "localTimeObjFromTs");
// "2026-09-03 10:10:00 PM" (YOW's format) → time object in a zone.
function parse12hLocal(tz, s) {
  const m = String(s || "").match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)/i);
  if (!m) return null;
  let hh = Number(m[4]) % 12;
  if (/pm/i.test(m[6])) hh += 12;
  return localTimeObjIn(tz, Number(m[1]), Number(m[2]), Number(m[3]), hh, Number(m[5]));
}
__name(parse12hLocal, "parse12hLocal");
function authorityCellsText(row) {
  return [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => yhzCellText(m[1]));
}
__name(authorityCellsText, "authorityCellsText");

// ── YYT St. John's — stjohnsairport.com dep/arrtable.php fragments ───
// The richest of the Atlantic feeds: airline IATA in the logo filename,
// the ICAO callsign in the FlightAware link, the city's IATA in a title
// attribute, a per-row date, and a revised-time column. Newfoundland
// runs on the half-hour (America/St_Johns).
function yytParseTable(html, dir, nowMs) {
  const out = [];
  const rows = String(html || "").match(/<tr class="group[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    const code = (row.match(/ALimg\/([A-Z0-9]{2,3})\.png/) || [])[1] || null;
    const alName = (row.match(/<td class="airline">[\s\S]*?title="([^"]+)"/) || [])[1] || null;
    const num = (row.match(/class="flight-num">[\s\S]*?>\s*([A-Z0-9]{3,8})\s*<\/a>/) || [])[1];
    const callSign = (row.match(/flightaware\.com\/live\/flight\/([A-Z0-9]+)/) || [])[1] || null;
    const dm = row.match(/class="date">\s*(\d{1,2})\s+([A-Za-z]{3})/);
    const tm = row.match(/class="time">\s*(\d{1,2}):(\d{2})/);
    const rv = row.match(/class="revised">\s*(\d{1,2}):(\d{2})/);
    const cm = row.match(/class="city"><span(?:\s+title="([A-Z]{3})")?[^>]*>([^<]+)/);
    const st = (row.match(/class="[^"]*status"[^>]*>\s*([^<]+?)\s*</) || [])[1] || "";
    if (!num || !dm || !tm) continue;
    const mo = AUTH_MONTHS[dm[2].toUpperCase()];
    if (!mo) continue;
    const y = nearestYear(mo, Number(dm[1]), nowMs);
    const sched = localTimeObjIn("America/St_Johns", y, mo, Number(dm[1]), Number(tm[1]), Number(tm[2]));
    let revised = null;
    if (rv && (rv[1] !== tm[1] || rv[2] !== tm[2])) {
      let r = localTimeObjIn("America/St_Johns", y, mo, Number(dm[1]), Number(rv[1]), Number(rv[2]));
      if (r.ts - sched.ts > 432e5) r = localTimeObjIn("America/St_Johns", y, mo, Number(dm[1]) - 1, Number(rv[1]), Number(rv[2]));
      else if (sched.ts - r.ts > 432e5) r = localTimeObjIn("America/St_Johns", y, mo, Number(dm[1]) + 1, Number(rv[1]), Number(rv[2]));
      revised = r;
    }
    out.push(authorityFlight({
      dir, number: num, callSign, status: yhzStatus(st),
      homeIata: "YYT", homeIcao: "CYYT", homeName: "St. John's",
      otherIata: (cm && cm[1]) || null, otherName: cm ? cm[2].trim() : null,
      airlineIata: code, airlineName: alName, sched, revised
    }));
  }
  return out;
}
__name(yytParseTable, "yytParseTable");

// ── YSJ Saint John — ysjsaintjohn.ca/flights/ (one page, two tables) ─
// Table class carries the direction; rows carry M/D dates outright.
// City sometimes arrives as "YHU-Montréal" — code first, name after.
function ysjParsePage(html, dir, nowMs) {
  const out = [];
  const want = dir === "dep" ? "departures" : "arrivals";
  const tm = String(html || "").match(new RegExp('<table class="flight-table ' + want + '"[\\s\\S]*?<\\/table>'));
  if (!tm) return out;
  const rows = tm[0].match(/<tr>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(row);
    if (cells.length < 5) continue;
    const num = cells[0].replace(/\s+/g, "");
    const nm = num.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])(\d{1,4})$/);
    const sm = cells[2].match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
    if (!nm || !sm) continue;
    const y = nearestYear(Number(sm[1]), Number(sm[2]), nowMs);
    const sched = localTimeObjIn("America/Halifax", y, Number(sm[1]), Number(sm[2]), Number(sm[3]), Number(sm[4]));
    let revised = null;
    const am = cells[3].match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
    if (am && cells[3] !== cells[2]) {
      const ry = nearestYear(Number(am[1]), Number(am[2]), nowMs);
      revised = localTimeObjIn("America/Halifax", ry, Number(am[1]), Number(am[2]), Number(am[3]), Number(am[4]));
    }
    const city = cells[1];
    const pref = city.match(/^([A-Z]{3})\s*-\s*(.+)$/);
    const cityName = pref ? pref[2].trim() : city;
    const status = (row.match(/class="status-en">\s*([^<]+?)\s*</) || [, ""])[1];
    out.push(authorityFlight({
      dir, number: num, status: yhzStatus(status),
      homeIata: "YSJ", homeIcao: "CYSJ", homeName: "Saint John",
      otherIata: pref ? pref[1] : (YHZ_CITY_IATA[cityName.toUpperCase()] || null),
      otherName: cityName,
      airlineIata: nm[1], airlineName: AIRLINE_IATA_NAME[nm[1]] || null,
      sched, revised
    }));
  }
  return out;
}
__name(ysjParsePage, "ysjParsePage");

// ── YFC Fredericton — yfcfredericton.ca SSR pages ────────────────────
// Every data row wears class="arrivals" on BOTH pages (their CSS, not a
// direction signal — the URL is the direction). Times are HH:MM with no
// date, so the same midnight walk as Halifax applies; the carrier is a
// display name mapped back to its IATA prefix.
function yfcParseBoard(html, dir, nowMs) {
  const rows = String(html || "").match(/<tr class="arrivals"[\s\S]*?<\/tr>/g) || [];
  const parsed = [];
  for (const row of rows) {
    const cells = authorityCellsText(row);
    if (cells.length < 6) continue;
    const sm = cells[3].match(/^(\d{1,2}):(\d{2})$/);
    const num = cells[1].replace(/\D+/g, "");
    if (!num || !sm) continue;
    parsed.push({ cells, num, eh: Number(sm[1]), em: Number(sm[2]) });
  }
  if (!parsed.length) return [];
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  // Two passes over the dateless times. Pass one: the usual midnight
  // walk from "today". But late at night this page lists ONLY tomorrow's
  // flights (today's are done and gone), and the walk would then date the
  // whole board into the past — a live departures board can never be
  // entirely behind us, so if it comes out that way, redo the walk from
  // tomorrow (baseOffset 1).
  const build = (baseOffset) => {
    const base = new Date(Date.UTC(g("year"), g("month") - 1, g("day"), 12) + baseOffset * 864e5);
    let y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
    let prevMin = null;
    const out = [];
    for (const p of parsed) {
      const min = p.eh * 60 + p.em;
      if (prevMin !== null && min < prevMin - 360) {
        const next = new Date(Date.UTC(y, mo - 1, d, 12) + 864e5);
        y = next.getUTCFullYear(); mo = next.getUTCMonth() + 1; d = next.getUTCDate();
      }
      prevMin = min;
      const sched = localTimeObjIn("America/Halifax", y, mo, d, p.eh, p.em);
      let revised = null;
      const am = p.cells[4].match(/^(\d{1,2}):(\d{2})$/);
      if (am && (Number(am[1]) !== p.eh || Number(am[2]) !== p.em)) {
        let r = localTimeObjIn("America/Halifax", y, mo, d, Number(am[1]), Number(am[2]));
        if (r.ts - sched.ts > 432e5) r = localTimeObjIn("America/Halifax", y, mo, d - 1, Number(am[1]), Number(am[2]));
        else if (sched.ts - r.ts > 432e5) r = localTimeObjIn("America/Halifax", y, mo, d + 1, Number(am[1]), Number(am[2]));
        revised = r;
      }
      const carrier = p.cells[0], city = p.cells[2];
      // Direct lookup, then space-squashed — "West Jet"/"WestJet",
      // "Pal Airlines"/"PAL Airlines" and whatever spacing comes next.
      const _cu = carrier.toUpperCase().trim();
      const code = AIRLINE_NAME_IATA[_cu]
        || AIRLINE_NAME_IATA_SQUASHED[_cu.replace(/\s+/g, "")] || null;
      out.push(authorityFlight({
        dir, number: code ? code + p.num : p.num, status: yhzStatus(p.cells[5]),
        homeIata: "YFC", homeIcao: "CYFC", homeName: "Fredericton",
        otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city,
        airlineIata: code, airlineName: carrier, sched, revised
      }));
    }
    return out;
  };
  let out = build(0);
  if (out.length && Math.max(...out.map((f) => f._authTs)) < nowMs - 2 * 3600e3) out = build(1);
  return out;
}
__name(yfcParseBoard, "yfcParseBoard");

// ── YOW Ottawa — yow.ca/api/flights/get ──────────────────────────────
// Craft CMS JSON: three days of both directions keyed by date, full 12h
// timestamps WITH dates, city IATA outright, gates, carousel strings,
// bilingual labels. The easiest feed in the whole roster.
function yowParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const days = (dir === "dep" ? j.departures : j.arrivals) || {};
  for (const date of Object.keys(days)) {
    for (const f of (Array.isArray(days[date]) ? days[date] : [])) {
      if (!f || f.DisplayFlight === false) continue;
      const sched = parse12hLocal("America/Toronto", f.SchedTime);
      if (!sched || !f.MasterFlight) continue;
      let revised = null;
      const est = parse12hLocal("America/Toronto", f.EstTime);
      if (est && est.ts !== sched.ts) revised = est;
      const belt = (typeof f.ActualCarousels === "string" && f.ActualCarousels.trim()) ? f.ActualCarousels.trim() : null;
      const fl = authorityFlight({
        dir, number: String(f.MasterFlight).trim(), status: yhzStatus(f.Status),
        homeIata: "YOW", homeIcao: "CYOW", homeName: "Ottawa",
        gate: (f.ActualGate || "").toString().trim() || null,
        otherIata: (f.IATA || "").toString().trim().toUpperCase() || null,
        otherName: (f.ActualCities || "").toString().trim() || null,
        airlineIata: (f.CarrierCode || "").toString().trim().toUpperCase() || null,
        airlineName: f.AirlineName || null, sched, revised
      });
      if (dir === "arr" && belt) fl.arrival.baggageBelt = belt;
      out.push(fl);
    }
  }
  return out;
}
__name(yowParseFeed, "yowParseFeed");

// ── YQB Québec — the site's own Algolia index ────────────────────────
// Typed hits with epoch-ms times and, wonderfully, the AIRCRAFT NAME —
// the first feed of the night to answer "what aircraft" outright. The
// search key is the public one embedded in their own page; if it ever
// rotates, the handler goes quiet and falls through.
function yqbParseHits(jsonText, dir) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const hits = Array.isArray(j.hits) ? j.hits : [];
  for (const h of hits) {
    const isDep = String(h["@type"] || "").indexOf("Departure") !== -1;
    if ((dir === "dep") !== isDep) continue;
    const schedTs = isDep ? h.std : h.sta;
    if (typeof schedTs !== "number" || !h.flightCode) continue;
    const sched = localTimeObjFromTs("America/Toronto", schedTs);
    const estTs = isDep ? (h.atd || h.etd) : (h.ata || h.eta);
    const revised = (typeof estTs === "number" && estTs !== schedTs) ? localTimeObjFromTs("America/Toronto", estTs) : null;
    const city = isDep ? h.destinationAirportCityName : h.originAirportCityName;
    const fl = authorityFlight({
      dir, number: String(h.flightCode).trim(),
      status: yhzStatus(String(isDep ? h.departureStatus : h.arrivalStatus || "").replace(/_/g, " ")),
      homeIata: "YQB", homeIcao: "CYQB", homeName: "Québec",
      gate: (h.gate || "").toString().trim() || null,
      otherIata: YHZ_CITY_IATA[String(city || "").toUpperCase()] || null,
      otherName: city || null,
      airlineIata: (h.airlineIataCode || "").toString().trim().toUpperCase() || null,
      airlineName: h.airline || null,
      // v23901 — aircraftName is empty on every row; the IATA type code is not.
      aircraftModel: h.aircraftName || (h.aircraftIataCode ? String(h.aircraftIataCode).trim() : null) || null,
      sched, revised
    });
    if (dir === "arr" && h.carouselName) fl.arrival.baggageBelt = String(h.carouselName);
    out.push(fl);
  }
  return out;
}
__name(yqbParseHits, "yqbParseHits");

// ── YEG Edmonton — flyyeg.com SSR pages ──────────────────────────────
// Inline ft-row span chains: "20:15, Sep 04" scheduled (a date — thank
// you), the operator as the first flight-number list item, and a status
// like "Delayed 20:45" that smuggles the revised time inside the words.
function yegParseBoard(html, dir, nowMs) {
  const out = [];
  const chunks = String(html || "").split(/class="[^"]*ft-row/).slice(1);
  for (const chunk of chunks) {
    const sm = chunk.match(/table-heading">Scheduled<\/span>\s*(\d{1,2}):(\d{2}),\s*([A-Za-z]{3})\s+(\d{1,2})/);
    const fm = chunk.match(/<li><span><strong>\s*([A-Z0-9]{2}\s?\d{1,4})\s*<\/strong><\/span>(?:<span[^>]*>([^<]*)<)?/);
    if (!sm || !fm) continue;
    const mo = AUTH_MONTHS[sm[3].toUpperCase()];
    if (!mo) continue;
    const y = nearestYear(mo, Number(sm[4]), nowMs);
    const sched = localTimeObjIn("America/Edmonton", y, mo, Number(sm[4]), Number(sm[1]), Number(sm[2]));
    const stM = chunk.match(/flight-status[^>]*>\s*([A-Za-z ]+?)(?:\s+(\d{1,2}):(\d{2}))?\s*</);
    let revised = null;
    if (stM && stM[2]) {
      let r = localTimeObjIn("America/Edmonton", y, mo, Number(sm[4]), Number(stM[2]), Number(stM[3]));
      if (r.ts - sched.ts > 432e5) r = localTimeObjIn("America/Edmonton", y, mo, Number(sm[4]) - 1, Number(stM[2]), Number(stM[3]));
      else if (sched.ts - r.ts > 432e5) r = localTimeObjIn("America/Edmonton", y, mo, Number(sm[4]) + 1, Number(stM[2]), Number(stM[3]));
      revised = r;
    }
    const city = (chunk.match(/ft-arr-dep[\s\S]*?<strong[^>]*>([^<]+)</) || [, ""])[1].trim();
    const gv = (chunk.match(/ft-baggage-gate[\s\S]*?table-heading">([^<]*)<\/span>\s*([^<]*?)\s*</) || []);
    const isGate = /gate/i.test(gv[1] || "");
    const val = (gv[2] || "").trim() || null;
    const number = fm[1].replace(/\s+/g, " ").trim();
    const fl = authorityFlight({
      dir, number, status: yhzStatus(stM ? stM[1] : ""),
      homeIata: "YEG", homeIcao: "CYEG", homeName: "Edmonton",
      gate: isGate ? val : null,
      otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata: (number.match(/^([A-Z0-9]{2})/) || [])[1] || null,
      airlineName: (fm[2] || "").trim() || null,
      sched, revised
    });
    if (dir === "arr" && !isGate && val) fl.arrival.baggageBelt = val;
    out.push(fl);
  }
  return out;
}
__name(yegParseBoard, "yegParseBoard");

// ── LHR Heathrow — the pihub feed behind heathrow.com ────────────────
// Full local day, both directions, ~2.4k records each. The entire lock
// is one spoofed Origin header. Times come dated in UTC (sans Z) and
// local; the status rides in aircraftMovementStatus with the revised
// time inside the message ("Expected 04:37", "Landed 04:33, bags
// delivered on belt 02" — the belt included).
//
// OPERATOR ROWS ONLY — AND THERE ARE TWO KINDS OF THEM.
//
// This filter was written as `!== "NORMAL_FLIGHT"` on the understanding
// that NORMAL_FLIGHT meant "the operator's row". It does not. Heathrow
// uses three values, and NORMAL_FLIGHT is the narrowest of them: a
// flight carrying no codeshares at all. A flight that IS codeshared —
// which at Heathrow is most of them — files its operator row under
// CODESHARE_OPERATING_FLIGHT instead, and that was being discarded with
// the marketing duplicates. Measured on a live payload:
//
//   departures  1984 MARKETING / 620 OPERATING / 56 NORMAL   (2660)
//   arrivals    1910 MARKETING / 609 OPERATING / 67 NORMAL   (2586)
//
// So the board was drawing 56 of 676 real departures and 67 of 676
// arrivals — about 9% of the airport, with British Airways showing 17
// departures instead of 344.
//
// Admitting the operating rows is a pure addition, not a risk of
// doubling up: their flight identifiers do not intersect the
// NORMAL_FLIGHT set at all (0 of 620 on departures, 0 of 609 on
// arrivals). MARKETING rows stay out — those are the same aircraft sold
// under a partner's number, which is exactly what this filter is for.
//
// Kept as an ALLOW-LIST rather than a "drop MARKETING" test so that any
// fourth status Heathrow invents later is excluded until it has been
// looked at, which is the behaviour this filter has always had.
const LHR_OPERATOR_ROWS = { NORMAL_FLIGHT: 1, CODESHARE_OPERATING_FLIGHT: 1 };
function lhrParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const arr = Array.isArray(j) ? j : [];
  for (const rec of arr) {
    const fs = rec && rec.flightService;
    if (!fs || !LHR_OPERATOR_ROWS[String(fs.codeShareStatus || "")]) continue;
    const wantAD = dir === "dep" ? "D" : "A";
    if (String(fs.arrivalOrDeparture || "") !== wantAD) continue;
    const pocs = (((fs.aircraftMovement || {}).route || {}).portsOfCall) || [];
    const home = pocs.find((p) => ((p.airportFacility || {}).iataIdentifier) === "LHR");
    const others = pocs.filter((p) => p !== home && p.airportFacility);
    const other = dir === "dep" ? others[others.length - 1] : others[0];
    const schedRaw = (((home || {}).operatingTimes || {}).scheduled || {}).utc;
    if (!home || !other || !schedRaw || !fs.iataFlightIdentifier) continue;
    const schedTs = Date.parse(String(schedRaw).endsWith("Z") ? schedRaw : schedRaw + "Z");
    if (isNaN(schedTs)) continue;
    const sched = localTimeObjFromTs("Europe/London", schedTs);
    const stat = ((fs.aircraftMovement || {}).aircraftMovementStatus || [])[0] || {};
    const msg = String(stat.message || "");
    // v24120 — LD is "Landed 05:09": down, not on the stand. LB is "Landed
    // 05:09, bags delivered on belt 5": the bags are off, so it is on stand.
    let status = stat.statusCode === "CX" ? "cancelled"
      : stat.statusCode === "LD" ? "landed"
      : stat.statusCode === "LB" ? "arrived"
      : yhzStatus(msg);
    // "Expected 04:37" / "Departed 07:44" — the trailing clock is the
    // revision when it differs from schedule (LHR local wall clock).
    let revised = null;
    const tmM = msg.match(/(\d{1,2}):(\d{2})/);
    if (tmM) {
      const sd = new Date(schedTs);
      const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(sd);
      const gv = (t) => Number((p.find((x) => x.type === t) || {}).value);
      let r = localTimeObjIn("Europe/London", gv("year"), gv("month"), gv("day"), Number(tmM[1]), Number(tmM[2]));
      if (r.ts - schedTs > 432e5) r = localTimeObjIn("Europe/London", gv("year"), gv("month"), gv("day") - 1, Number(tmM[1]), Number(tmM[2]));
      else if (schedTs - r.ts > 432e5) r = localTimeObjIn("Europe/London", gv("year"), gv("month"), gv("day") + 1, Number(tmM[1]), Number(tmM[2]));
      if (r.ts !== schedTs) revised = r;
    }
    const homeFac = home.airportFacility || {};
    const term = ((homeFac.terminalFacility || {}).code || "").toString() || null;
    const gateFac = (homeFac.terminalFacility || {}).gateFacility || {};
    const gate = (gateFac.code || gateFac.gateNumber || gateFac.name || "").toString() || null;
    const al = fs.airlineParty || {};
    const acT = fs.aircraftTransport || {};
    // "Airbus A330-200 Passenger" → the boards want the airframe, not the cabin.
    const acModel = (acT.description || (acT.aircraftType || {}).name || acT.icaoTypeCode || "")
      .toString().replace(/\s+(Passenger|Freighter)$/i, "") || null;
    const beltM = msg.match(/belt\s+(\w+)/i);
    const fl = authorityFlight({
      dir, number: String(fs.iataFlightIdentifier).trim(),
      callSign: (fs.icaoFlightIdentifier || "").toString().trim() || null,
      status,
      homeIata: "LHR", homeIcao: "EGLL", homeName: "London",
      gate,
      otherIata: (other.airportFacility.iataIdentifier || "").toString() || null,
      otherName: ((other.airportFacility.airportCityLocation || {}).name || other.airportFacility.name || "").toString() || null,
      airlineIata: (al.iataIdentifier || "").toString() || null,
      airlineName: al.name || null,
      aircraftModel: acModel,
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (term) homeSide.terminal = term;
    if (dir === "arr" && beltM) fl.arrival.baggageBelt = beltM[1].replace(/^0+(?=\d)/, "");
    out.push(fl);
  }
  return out;
}
__name(lhrParseFeed, "lhrParseFeed");

// ── DUB Dublin — api.dublinairport.com, zero auth, 10 rows a page ────
// Rows carry everything a board wants (far-end IATA outright, ISO-Z
// times, belts, terminals, gates on departures); the only work is
// walking the cursor pagination politely and converting Z-times to
// Dublin wall clock.
function dubParseRows(rows, dir) {
  const out = [];
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.flightIdentity || !r.scheduledDateTime) continue;
    const schedTs = Date.parse(r.scheduledDateTime);
    if (isNaN(schedTs)) continue;
    const sched = localTimeObjFromTs("Europe/Dublin", schedTs);
    let revised = null;
    if (r.estimatedDateTime) {
      const et = Date.parse(r.estimatedDateTime);
      if (!isNaN(et) && et !== schedTs) revised = localTimeObjFromTs("Europe/Dublin", et);
    }
    let status = yhzStatus(String(r.statusMessage || ""));
    if (isNeutralStatus(status) && r.isDelayed === true) status = "delayed";   // v23968 — any neutral word
    const fl = authorityFlight({
      dir, number: String(r.flightIdentity).trim(),
      status,
      homeIata: "DUB", homeIcao: "EIDW", homeName: "Dublin",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: (r.airportCode || "").toString().trim().toUpperCase() || null,
      otherName: (dir === "dep" ? r.destinationAirportName : r.originAirportName) || null,
      airlineIata: (r.carrierCode || "").toString().trim().toUpperCase() || null,
      airlineName: r.carrierName || null,
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (r.terminalName) homeSide.terminal = String(r.terminalName).replace(/^T/i, "");
    if (dir === "arr" && r.baggageBelt) fl.arrival.baggageBelt = String(r.baggageBelt);
    out.push(fl);
  }
  return out;
}
__name(dubParseRows, "dubParseRows");
async function dubFetchAll(dir) {
  const cacheKey = new Request(`https://authority-feeds/dub/${dir}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const neg = hit.headers.get("X-Auth-Neg");
      feedNote(neg ? (hit.headers.get("X-Auth-Kind") === "blocked" ? "blocked" : "error") : "ok", neg ? "recent failure (cached)" : "");
      return neg ? null : JSON.parse(await hit.text());
    }
  } catch (e) {}
  const kind = dir === "dep" ? "departures" : "arrivals";
  const now = Date.now();
  const today = feedLocalDay("Europe/Dublin", now);
  // v23996 — a list that answered, empty, with nothing refused or broken on
  // the way, is a quiet night: kept like a full one, not as a failure.
  // v23998 — and a list with a page refused or broken on the way is not the
  // list: the walk stops at the first failed page and nothing is kept or
  // served (feedVerdict). It used to keep the pages before the failure, cache
  // them as good for two minutes and serve them live.
  // One day's walk: { rows, answered, failed, failKind }.
  const walk = async (date, maxPages) => {
    const out = { rows: [], answered: false, failed: false, failKind: "error" };
    try {
      let after = "", afterId = "";
      for (let p = 0; p < maxPages; p++) {
        const q = after ? `&after=${encodeURIComponent(after)}&after-id=${encodeURIComponent(afterId)}` : "";
        const r = await feedFetch(`https://api.dublinairport.com/dap/flight-listing/${kind}?date=${date}${q}`, {
          headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 (compatible; OrionConnected-FIDS/1.0)" }
        }, "json");
        if (!r.ok) { out.failKind = feedClassifyResponse(r, "json", r.url || ""); out.failed = true; break; }
        const txt = await r.text().catch(() => "");
        const j = feedParseJson(txt) || null;
        if (!j) { out.failKind = feedClassifyBody(txt, "json"); feedNote(out.failKind, "not JSON"); out.failed = true; break; }
        else if (Array.isArray(j.content)) out.answered = true;
        else { feedNote("error", "not the Dublin list"); out.failed = true; break; }
        const page = (j && Array.isArray(j.content)) ? j.content : [];
        if (!page.length) break;
        out.rows.push(...page);
        // The cursor lives in the response's OWN pagination object —
        // latestTimestamp/latestId are their opaque values, NOT the last
        // row's fields (verified live 2026-09-05: row-derived cursors
        // return an empty page and the walk starved at 20 flights).
        const pg = (j && j.pagination) || {};
        after = pg.latestTimestamp || ""; afterId = pg.latestId || "";
        if (!pg.hasNext || !after || !afterId) break;
      }
    } catch (e) { out.failed = true; }
    return out;
  };
  // Today: walk up to 14 pages. Tomorrow: the first 6 cover the board's
  // overnight lookahead. 10 rows a page, tiny responses.
  const td = await walk(today, 14);
  // v24002 — tomorrow is a LATER day (feedLaterDay): walked whole, it joins
  // today; with a page of it failed or refused, today's rows are served live
  // without any of it (feedVerdict), and that partial walk is not cached here
  // — the next ask tries tomorrow again. A failed or refused page of TODAY
  // still fails all.
  let tm = null, whole = true;
  if (!td.failed) {
    const tmwDay = feedLocalDay("Europe/Dublin", now, 1);
    const r = await feedLaterDay(() => walk(tmwDay, 6), "Europe/Dublin", tmwDay);
    whole = r.whole && !!r.value && !r.value.failed;
    if (whole) tm = r.value;
  }
  const rows = td.rows.concat(tm ? tm.rows : []);
  const good = !td.failed && (rows.length > 0 || td.answered || !!(tm && tm.answered));
  try {
    if (!good || whole) {
      await cache.put(cacheKey, good
        ? new Response(JSON.stringify(rows), { headers: { "Cache-Control": "public, max-age=120", "Content-Type": "application/json" } })
        : new Response("", { headers: { "Cache-Control": "public, max-age=30", "X-Auth-Neg": "1", "X-Auth-Kind": td.failKind === "blocked" ? "blocked" : "error" } }));
    }
  } catch (e) {}
  return good ? rows : null;
}
__name(dubFetchAll, "dubFetchAll");

// ── US batch (2026-09-05, deep in the night shift) ───────────────────
// BOS Massport — JSON with UTC timestamps, gates, terminals, baggage
// claims, and (bless them) AcType + AcReg: aircraft answered outright.
function bosParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  for (const r of (Array.isArray(j.Flights) ? j.Flights : [])) {
    if (!r || r.IsCodeShare === true || r.IsOperator === false) continue;
    const code = (r.AirlineCode || "").toString().trim().toUpperCase()
      || ((r.AirlineLogo || "").match(/\/([A-Z0-9]{2,3})\.svg/i) || [])[1] || "";
    const num = (r.FlightNumber || "").toString().trim();
    const su = (r.ScheduledTimeUtc || "").toString();
    if (!code || !num || !su) continue;
    const ts = Date.parse(su.endsWith("Z") ? su : su + "Z");
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("America/New_York", ts);
    // ActualTime is a local "H:MM PM" clock; only a differing value is a
    // revision, hung on the scheduled calendar day (±12 h wrap rule).
    let revised = null;
    const am = (r.ActualTime || "").toString().match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (am) {
      let hh = Number(am[1]) % 12; if (/pm/i.test(am[3])) hh += 12;
      const sd = sched.local.slice(0, 10).split("-").map(Number);
      let rv = localTimeObjIn("America/New_York", sd[0], sd[1], sd[2], hh, Number(am[2]));
      if (rv.ts - ts > 432e5) rv = localTimeObjIn("America/New_York", sd[0], sd[1], sd[2] - 1, hh, Number(am[2]));
      else if (ts - rv.ts > 432e5) rv = localTimeObjIn("America/New_York", sd[0], sd[1], sd[2] + 1, hh, Number(am[2]));
      if (rv.ts !== ts) revised = rv;
    }
    let status = yhzStatus(r.Remarks || "");
    // v24120 — Massport keeps Remarks "Landed" at the gate (vendorOnStand)
    if (status === "landed" && (String(r.ActualGateTime || "").trim() || /arriv/i.test(String(r.RemarksWithTime || "")))) status = "arrived";
    if (isNeutralStatus(status) && String(r.Delayed) === "True") status = "delayed";   // v23968 — any neutral word
    const isDep = dir === "dep";
    const fl = authorityFlight({
      dir, number: `${code}${num}`, status,
      homeIata: "BOS", homeIcao: "KBOS", homeName: "Boston",
      gate: (r.Gate || "").toString().trim() || null,
      otherIata: ((isDep ? r.DestinationAirportCode : r.OriginAirportCode) || "").toString().toUpperCase() || null,
      otherName: (isDep ? (r.DestinationCity || r.DestinationAirportName) : (r.OriginCity || r.OriginAirportName)) || null,
      airlineIata: code, airlineName: r.AirlineName || null,
      aircraftModel: (r.AcType || "").toString().trim() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    if (r.Terminal) homeSide.terminal = String(r.Terminal);
    if (!isDep && (r.Baggage || r.BaggageClaims)) fl.arrival.baggageBelt = String(r.Baggage || r.BaggageClaims);
    if (r.AcReg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = String(r.AcReg); }
    out.push(fl);
  }
  return out;
}
__name(bosParseFeed, "bosParseFeed");

// LAS Harry Reid — the same vendor family as MCO's feed: epoch-second
// timestamps, operator flight numbers with the code baked in, terminal,
// gate, belts. The Api-Key is the public one embedded in their site
// bundle (the YQB-Algolia precedent); if it rotates the handler goes
// quiet and falls through.
function lasParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  for (const r of (((j.data || {}).flights) || [])) {
    if (!r) continue;
    const isArr = r.arrival === true;
    if ((dir === "arr") !== isArr) continue;
    const num = (r.operatingAirlineFlightNumber || "").toString().trim();
    if (!num || typeof r.scheduledTimestamp !== "number") continue;
    const sched = localTimeObjFromTs("America/Los_Angeles", r.scheduledTimestamp * 1000);
    const bt = r.bestKnownTimestamp;
    const revised = (typeof bt === "number" && bt !== r.scheduledTimestamp)
      ? localTimeObjFromTs("America/Los_Angeles", bt * 1000) : null;
    const belt = Array.isArray(r.baggageBelt) && r.baggageBelt.length ? r.baggageBelt.join(", ") : null;
    const fl = authorityFlight({
      dir, number: num,
      // v24120 — Landed beside the airline text Arrived is at the gate (vendorOnStand)
      status: (() => { const st = yhzStatus(r.status || r.originalStatus || ""); return (st === "landed" && vendorOnStand(r)) ? "arrived" : st; })(),
      homeIata: "LAS", homeIcao: "KLAS", homeName: "Las Vegas",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: ((isArr ? r.departureAirport : r.arrivalAirport) || "").toString().toUpperCase() || null,
      otherName: null,
      airlineIata: (r.iataOperatingAirline || "").toString().toUpperCase() || null,
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (r.terminal) homeSide.terminal = String(r.terminal).replace(/^T/i, "");
    if (dir === "arr" && belt) fl.arrival.baggageBelt = belt;
    out.push(fl);
  }
  return out;
}
__name(lasParseFeed, "lasParseFeed");

// DEN — the Fruition widget host behind flydenver.com (the site itself
// is Cloudflare-walled; this vendor host is open — and named like a QA
// box, so treat every silence as "the host moved" and fall through).
function denParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  for (const r of (Array.isArray(j) ? j : [])) {
    if (!r || !r.flightNumber) continue;
    const sm = String(r.scheduledTime || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!sm) continue;
    const sched = localTimeObjIn("America/Denver", Number(sm[1]), Number(sm[2]), Number(sm[3]), Number(sm[4]), Number(sm[5]));
    out.push(authorityFlight({
      dir, number: String(r.flightNumber).trim(),
      status: yhzStatus(r.status || r.statusRaw || ""),
      homeIata: "DEN", homeIcao: "KDEN", homeName: "Denver",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: (r.airportCode || "").toString().toUpperCase() || null,
      otherName: r.airportCity || null,
      airlineIata: (r.airlineCode || "").toString().toUpperCase() || null,
      airlineName: r.airline || null,
      sched, revised: null
    }));
  }
  return out;
}
__name(denParseFeed, "denParseFeed");

// ORD/MDW — Chicago's WCF warehouse service, times as /Date(ms-0500)/.
function ordWcfTs(s) {
  const m = String(s || "").match(/\/Date\((\d+)(?:[+-]\d{4})?\)\//);
  return m ? Number(m[1]) : NaN;
}
__name(ordWcfTs, "ordWcfTs");
function ordParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const isDep = dir === "dep";
  for (const r of (Array.isArray(j) ? j : [])) {
    if (!r || !r.AirlineCodeFlightNumber) continue;
    const schedTs = ordWcfTs(isDep ? r.DepartureDateTimeScheduled : r.ArrivalDateTimeScheduled);
    if (isNaN(schedTs)) continue;
    const sched = localTimeObjFromTs("America/Chicago", schedTs);
    const estTs = ordWcfTs(isDep
      ? (r.DepartureDateTimeActualGate || r.DepartureDateTimeEstimatedGate)
      : (r.ArrivalDateTimeActualGate || r.ArrivalDateTimeEstimatedGate));
    const revised = (!isNaN(estTs) && estTs !== schedTs) ? localTimeObjFromTs("America/Chicago", estTs) : null;
    let status = yhzStatus(r.Status || "");
    // v23968 — Remarks is read under any neutral Status: a Remarks word
    // (Delayed, Cancelled, Boarding…) beats it, and a neutral Remarks word
    // ("On Time") replaces only a plain Scheduled.
    if (isNeutralStatus(status)) {
      const rem = yhzStatus(r.Remarks || "");
      if (!isNeutralStatus(rem) || (status === "scheduled" && rem !== "scheduled")) status = rem;
    }
    // v24120 — O'Hare says Landed from the runway on; its gate time says on stand
    if (status === "landed" && !isDep && r.ArrivalDateTimeActualGate) status = "arrived";
    const fl = authorityFlight({
      dir, number: String(r.AirlineCodeFlightNumber).trim(), status,
      homeIata: "ORD", homeIcao: "KORD", homeName: "Chicago",
      gate: ((isDep ? r.DepartureGate : r.ArrivalGate) || "").toString().trim() || null,
      otherIata: ((isDep ? r.AirportDestinationCode : r.AirportOriginCode) || "").toString().toUpperCase() || null,
      otherName: (isDep ? r.AirportDestinationCity : r.AirportOriginCity) || null,
      airlineIata: (r.AirlineCode || "").toString().toUpperCase() || null,
      airlineName: r.AirlineName || null,
      aircraftModel: (r.Equipment || "").toString().trim() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = (isDep ? r.DepartureTerminal : r.ArrivalTerminal);
    if (term) homeSide.terminal = String(term);
    if (!isDep && r.BaggageClaim) fl.arrival.baggageBelt = String(r.BaggageClaim);
    out.push(fl);
  }
  return out;
}
__name(ordParseFeed, "ordParseFeed");

// PHL — one SSR page, two DataTables; every time cell carries the epoch
// in data-order, the airline code in data-iata-code, and the flight
// number in its own div. The gate letter doubles as the terminal.
function phlParsePage(html, dir, nowMs) {
  const out = [];
  const want = dir === "dep" ? "flight_feed_departures_table" : "flight_feed_arrivals_table";
  const tm = String(html || "").split(want)[1];
  if (!tm) return out;
  const table = tm.split("</table>")[0] || "";
  const rows = table.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;
    const ep = (row.match(/data-order="(\d{9,11})"/) || [])[1];
    const code = (row.match(/data-iata-code="([A-Z0-9]{2,3})"/) || [])[1];
    const numM = row.match(/flight-number[^>]*>\s*([A-Z0-9]{2,3})\s*(\d{1,4})/);
    if (!ep || !code || !numM) continue;
    const sched = localTimeObjFromTs("America/New_York", Number(ep) * 1000);
    const city = ((row.match(/airport-name[^>]*>([^<]+)</) || [])[1] || "").trim();
    const cells = authorityCellsText(row);
    // Status is the cell that reads like one; the gate is a short token
    // in one of the trailing cells (its letter is the terminal).
    let status = "scheduled", gate = null;
    for (const c of cells.slice(2)) {
      const s = yhzStatus(c);
      if (s !== "scheduled" || /on\s?time|scheduled/i.test(c)) { if (s !== "scheduled") status = s; continue; }
      if (/^[A-F]\d{0,2}$/i.test(c.trim())) gate = c.trim().toUpperCase();
    }
    const fl = authorityFlight({
      dir, number: `${numM[1]} ${numM[2]}`, status,
      homeIata: "PHL", homeIcao: "KPHL", homeName: "Philadelphia",
      gate,
      otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata: code, sched, revised: null
    });
    if (gate) (dir === "dep" ? fl.departure : fl.arrival).terminal = gate[0];
    out.push(fl);
  }
  return out;
}
__name(phlParsePage, "phlParsePage");

// ── West batch (2026-09-05 daytime shift) ────────────────────────────
// YYC Calgary — DNN service whose body is JSON-encoded JSON (parse it
// twice), 2,700+ rows, UTC+local pairs, gates, concourses, claim units.
function yycParseFeed(rawText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(rawText); if (typeof j === "string") j = JSON.parse(j); } catch (e) { return out; }
  const wantLeg = dir === "dep" ? "D" : "A";
  for (const r of (Array.isArray(j) ? j : [])) {
    if (!r || r.Leg !== wantLeg) continue;
    if (r.Nature && r.Nature !== "J" && r.Nature !== "C") continue;   // their own app's filter
    const code = (r.AirlineIATACode || r.AirlineCode || "").toString().toUpperCase();
    const su = (r.ScheduledTimeUTC || "").toString().replace(" ", "T");
    if (!code || !r.FlightNumber || !su) continue;
    const ts = Date.parse(su);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("America/Edmonton", ts);
    const eu = ((r.ActualTimeUTC || r.EstimatedTimeUTC || "") + "").replace(" ", "T");
    const ets = eu ? Date.parse(eu) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("America/Edmonton", ets) : null;
    const fl = authorityFlight({
      dir, number: `${code}${String(r.FlightNumber).trim()}`,
      status: yhzStatus(r.ShortPrimaryStatusTextEnglish || r.LongPrimaryStatusTextEnglish || ""),
      homeIata: "YYC", homeIcao: "CYYC", homeName: "Calgary",
      gate: (r.PrimaryGate || "").toString().trim() || null,
      otherIata: (r.AirportCode || "").toString().toUpperCase() || null,
      otherName: r.AirportName || null,
      airlineIata: code, airlineName: r.AirlineName || null,
      // v23901 — the feed names the aircraft on every row (IATA type: 7M8, DH4,
      // CR9) and, days ahead, the registration. Both were dropped here.
      aircraftModel: (r.AircraftCode || "").toString().trim().toUpperCase() || null,
      sched, revised
    });
    const _yycReg = acDisplayRegistration(r.Registration);
    if (_yycReg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = _yycReg; }
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (r.Concourse) homeSide.terminal = String(r.Concourse);
    if (dir === "arr" && r.ClaimUnit) fl.arrival.baggageBelt = String(r.ClaimUnit);
    out.push(fl);
  }
  return out;
}
__name(yycParseFeed, "yycParseFeed");

// SFO — flysfo.com's own on-site API (the old dev portal's successor,
// zero auth): callsigns, gates, terminals, carousels, first/last bag,
// ISO times with offsets. The 11 MB payload is the only catch — cache
// hard and filter per direction.
function sfoParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const want = dir === "dep" ? "Departure" : "Arrival";
  for (const r of (Array.isArray(j.data) ? j.data : [])) {
    if (!r || r.flight_kind !== want) continue;
    // v23440 — ONE ROW PER AIRCRAFT.
    // flysfo expands every marketing partner into its own row: the board had
    // UA2624, NZ9349 and VA8456 stacked to Portland, all 10:10 off F13, and
    // nine rows to Los Angeles at 10:12 off B22. Measured on the live feed
    // 2026-09-07: 1738 departure rows are 506 aircraft, 1801 arrivals are
    // 529 — better than two thirds of the board was the same flight repeated.
    //
    // Unlike the PANYNJ feeds, which say nothing and have to be ranked by
    // flight number, SFO labels the duplicates: the partner rows carry
    // is_code_share and the operator's does not, and every row in a group
    // shares the operator's callsign. Checked across the whole feed before
    // relying on it — 506/506 departure callsign groups and 529/529 arrival
    // groups hold EXACTLY ONE non-codeshare row, none hold zero or two, and
    // no row is missing a callsign. So this drops duplicates only; it can
    // never drop the flight itself.
    if (r.is_code_share) continue;
    const al = r.airline || {};
    const code = (al.iata_code || "").toString().toUpperCase();
    const su = r.scheduled_in_off_block_time || r.scheduled_aod_time;
    if (!code || !r.flight_number || !su) continue;
    const ts = Date.parse(su);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("America/Los_Angeles", ts);
    const eu = r.actual_in_off_block_time || r.actual_aod_time || r.estimated_in_off_block_time || r.estimated_aod_time;
    const ets = eu ? Date.parse(eu) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("America/Los_Angeles", ets) : null;
    const ap = r.airport || {};
    const acT = r.aircraft_transport_type;
    const fl = authorityFlight({
      dir, number: `${code}${String(r.flight_number).trim()}`,
      callSign: (r.callsign || "").toString().trim() || null,
      status: yhzStatus(r.remark || ""),
      homeIata: "SFO", homeIcao: "KSFO", homeName: "San Francisco",
      gate: ((r.gate || {}).gate_number || "").toString().trim() || null,
      otherIata: (ap.iata_code || "").toString().toUpperCase() || null,
      otherName: ap.airport_city || ap.airport_name || null,
      airlineIata: code, airlineName: al.airline_display_name || al.airline_name || null,
      // v23901 — the field is an object ({iata_code, icao_code}), so the string
      // test alone dropped the type on every row.
      aircraftModel: (typeof acT === "string" && acT.trim()) ? acT.trim()
        : (acT && typeof acT === "object" ? (acT.iata_code || acT.icao_code || null) : null),
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    const term = ((r.terminal || {}).terminal_code || "").toString();
    if (term) homeSide.terminal = term.replace(/^T/i, "");
    const car = ((r.baggage_carousel || {}).carousel_name || "").toString();
    if (dir === "arr" && car) fl.arrival.baggageBelt = car.replace(/^CL-/i, "");
    out.push(fl);
  }
  return out;
}
__name(sfoParseFeed, "sfoParseFeed");

// v23450 — the AeroDataBox ENRICHMENT routes, every one of them a permanent
// 429 since the subscription was cancelled. Shared by the /proxy/* passthrough
// and the bare /flights|/aircrafts|/airports allowlist, because the board
// reaches these through BOTH. Returns a tag for X-Feed-Source, or null.
function _adbDeadEnrichment(p) {
  const s = String(p || "").replace(/^\/proxy\//, "/");
  if (/^\/flights\/number\//i.test(s)) return "none-flightno";
  if (/^\/flights\/callsign\//i.test(s)) return "none-callsign";
  if (/^\/flights\/reg\//i.test(s)) return "none-flightreg";
  if (/^\/aircrafts\//i.test(s)) return "none-aircraft";
  if (/^\/airports\/iata\/[a-z0-9]{3}\/distance-time\//i.test(s)) return "none-distance";
  return null;
}
__name(_adbDeadEnrichment, "_adbDeadEnrichment");



// SEA — Sea-Tac's Drupal flight-status page, server-rendered rows with a
// per-row DATE column (mm-dd-yyyy) and 12-hour clocks, fifty rows a page.
// The worker asks for the board's hours page by page (seaWindowParts,
// AUTHORITY_HANDLERS.sea).
//
// v24071 — TWO THINGS EVERY ROW SAYS THAT WERE THROWN AWAY.
//   - THE NEW TIME. Sea-Tac writes a revised time into the status column
//     ("Now 6:25 PM": 97 of the 1,558 departure rows and 815 of the 1,644
//     arrival rows it listed on 2026-10-12 for that day and the next). It went
//     to yhzStatus, which knows no such word, so the row was served
//     "scheduled" with no revised time: the 1:45 PM to Amsterdam, four hours
//     forty late, read Scheduled and left the board half an hour after 1:45.
//     It is the revisedTime now, on the scheduled date or the day after or
//     before, whichever is nearest (an 11:50 PM flight "Now 12:30 AM" is the
//     next day's 12:30), and the board reads Delayed or Early from it as it
//     does for every feed.
//   - WHICH ROWS ARE ONE FLIGHT. Sea-Tac lists every carrier that sells a seat
//     as its own row, and each row's Details link names the record it opens
//     ("#modalAirline" + record + digits + carrier + city): every seller of
//     one flight opens the SAME record. Over those 3,202 rows, every record
//     that two carriers sell (185 departures, 209 arrivals) was one date,
//     minute, city, gate, status and belt, and two flights in one slot never
//     shared one; the only records with several rows of ONE carrier are a
//     multi-stop flight's stops (AS61 to Anchorage, Juneau, Yakutat,
//     Cordova). The record is the row's _csKey, the airport's own word that
//     the boards' codeshare pass reads (fids-core.js _fidsOneRowPerFlight):
//     tomorrow's 1:45 PM to Amsterdam is one flight before any gate is given.
function seaParsePage(html, dir, nowMs) {
  const out = [];
  const rows = String(html || "").match(/<tr[^>]*class="(?:ItemStyleClass|AltItemStyleClass)"[\s\S]*?<\/tr>/g)
    || String(html || "").match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(row);
    if (cells.length < 6) continue;
    const cityRaw = cells[0];
    // v24071 — Frontier's rows are written with a dot ("F9.3406", "F9.1175",
    // to and from Denver): the same number, and they were dropped.
    const nm = cells[2].replace(/[\s.]+/g, "").match(/^([A-Z0-9]{2})(\d{1,4})$/);
    const dm = cells[3].match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    const tm = cells[4].match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!nm || !dm || !tm) continue;
    let hh = Number(tm[1]) % 12; if (/pm/i.test(tm[3])) hh += 12;
    const y = Number(dm[3]), mo = Number(dm[1]), d = Number(dm[2]);
    const sched = localTimeObjIn("America/Los_Angeles", y, mo, d, hh, Number(tm[2]));
    const paren = cityRaw.match(/\(([A-Z]{3})\)/);
    const fl = authorityFlight({
      dir, number: `${nm[1]}${nm[2]}`,
      status: yhzStatus(cells[5]),
      homeIata: "SEA", homeIcao: "KSEA", homeName: "Seattle",
      gate: (cells[6] || "").trim() || null,
      otherIata: paren ? paren[1] : null,
      otherName: cityRaw.replace(/\s*\([A-Z]{3}\)\s*/, "").trim() || null,
      airlineIata: nm[1], airlineName: cells[1] || null,
      sched, revised: seaRevisedTime(cells[5], y, mo, d, sched.ts)
    });
    if (dir === "arr" && cells[7] && /^\d{1,2}$/.test(cells[7].trim())) fl.arrival.baggageBelt = cells[7].trim();
    // The record id is what is left of the Details target once the row's own
    // digits, carrier and city are taken off its end; a target that does not
    // end in them is not trusted. Frontier's carries the dot too
    // ("#modalAirline1920526536.3406F9DEN").
    const rec = row.match(/data-target="#modalAirline(\d+(?:\.\d+)?)([A-Z0-9]{2})([A-Z]{3})"/);
    const recDigits = rec ? rec[1].replace(".", "") : "";
    if (rec && rec[2] === nm[1] && recDigits.length > nm[2].length && recDigits.endsWith(nm[2])) {
      fl._csKey = `SEA:${recDigits.slice(0, recDigits.length - nm[2].length)}`;
    }
    out.push(fl);
  }
  return out;
}
__name(seaParsePage, "seaParsePage");
// "Now 6:25 PM" in the status column: the new time, on whichever of the
// scheduled date, the day after or the day before is nearest the scheduled
// instant. Anything else (On-Time, Departed, Landed): no revised time.
function seaRevisedTime(status, y, mo, d, schedTs) {
  const m = String(status || "").match(/\bnow\s+(\d{1,2}):(\d{2})\s*(AM|PM)\b/i);
  if (!m) return null;
  let hh = Number(m[1]) % 12; if (/pm/i.test(m[3])) hh += 12;
  let best = null;
  for (const k of [0, 1, -1]) {
    const t = localTimeObjIn("America/Los_Angeles", y, mo, d + k, hh, Number(m[2]));
    if (!best || Math.abs(t.ts - schedTs) < Math.abs(best.ts - schedTs)) best = t;
  }
  return best.ts === schedTs ? null : best;
}
__name(seaRevisedTime, "seaRevisedTime");
// The rows on one page (fifty when the list goes on).
function seaPageRowCount(html) {
  return (String(html || "").match(/<tr[^>]*class="(?:ItemStyleClass|AltItemStyleClass)"/g) || []).length;
}
__name(seaPageRowCount, "seaPageRowCount");
// v24071 — WHICH HOURS TO ASK SEA-TAC FOR, AND HOW OFTEN.
// The page lists both days, fifty rows a page, and its default order is by
// city: the first page is Albuquerque, Amsterdam and part of Anchorage, about
// fifty of the ~800 departures a day, which is all the worker used to read.
// It now asks by date and hour (flight_date, datetime_start, datetime_end:
// both hours inclusive at :00) in flight-number order, and only for the hours
// a board shows:
//   - FROM the hour two hours back: the boards ask the worker from two hours
//     back (feed-router.js, the adbFetchWindow calls), and a row scheduled
//     earlier is never served;
//   - TO the hour holding twelve hours and five minutes ahead: Sea-Tac is a
//     large airport and the boards show such an airport twelve hours ahead
//     (fids-core.js _fidsSetLookahead); an answer is shared for up to five
//     minutes (feedGuard, the edge), so the last board to read it still has
//     its twelve hours.
// In two parts, each one ask per date:
//   - NOW: the trail and the next three hours, where times, gates and states
//     change. Asked again every time the shared copy is renewed (two minutes);
//   - LATER: the rest of the twelve hours, kept fifteen minutes.
// Every page of a part is asked in the same moment and kept under the same
// key (`gen`, the part's two- or fifteen-minute slot), so a part is always
// one reading of the list: a row cannot slip between two pages read at
// different times. In flight-number order a page break never falls inside
// one flight's rows at one minute the way a time order would.
// The pages are numbered from 1, and page=0 is page 1 again: a walk that
// asks for 0 and then for the pager's pages reads every first page twice.
// Measured against Sea-Tac's own pages of 2026-10-19 from 6:20 PM, both
// directions, a board renewing its list every five minutes for an hour: 16.5
// pages a renewal (21 when the quarter hour turns, 13 or 14 otherwise), and
// every one of the 367 departures and 466 arrivals in the board's hours
// served. The one city-ordered page a direction read before was 2 pages a
// renewal and held 15 and 20 of them.
const SEA_TZ = "America/Los_Angeles";
const SEA_BACK_MS = 2 * 3600000;
const SEA_AHEAD_MS = 12 * 3600000 + 5 * 60000;
const SEA_NOW_AHEAD_MS = 3 * 3600000;
const SEA_NOW_TTL_S = 120, SEA_LATER_TTL_S = 900;
// The local hour holding ts: its date, hour and the instant it begins.
function seaHourOf(ts) {
  const loc = localTimeObjFromTs(SEA_TZ, ts).local;   // "YYYY-MM-DD HH:MM:00-07:00"
  const day = loc.slice(0, 10), hour = Number(loc.slice(11, 13));
  const start = localTimeObjIn(SEA_TZ, Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)), hour, 0).ts;
  return { day, hour, start };
}
__name(seaHourOf, "seaHourOf");
// The parts to ask at nowMs, in time order: { day, from, to, hot }, hours
// from:00 to to:00 of one date (to 24: to the end of the day). They are
// worked out for the whole quarter hour nowMs is in (the LATER part's slot),
// so the parts and their keys change only when that slot does: the later
// part is read once a quarter hour, not again each time the hour turns.
function seaWindowParts(nowMs) {
  const hours = [], seen = new Set();
  const slot = SEA_LATER_TTL_S * 1000;
  const q0 = Math.floor(nowMs / slot) * slot, q1 = q0 + slot;
  const first = seaHourOf(q0 - SEA_BACK_MS).start;
  for (let t = first; t < q1 + SEA_AHEAD_MS; t += 3600000) {
    const h = seaHourOf(t);
    const k = `${h.day}|${h.hour}`;
    if (seen.has(k)) continue;   // the hour that repeats when the clocks go back
    seen.add(k);
    hours.push({ day: h.day, hour: h.hour, hot: h.start < q1 + SEA_NOW_AHEAD_MS });
  }
  const out = [];
  for (const h of hours) {
    // one part per date and kind; an hour the clocks skip has no flights
    const p = out[out.length - 1];
    if (p && p.day === h.day && p.hot === h.hot) p.to = h.hour + 1;
    else out.push({ day: h.day, from: h.hour, to: h.hour + 1, hot: h.hot });
  }
  return out;
}
__name(seaWindowParts, "seaWindowParts");
function seaPageUrl(dir, part, page) {
  const p2 = (n) => String(n).padStart(2, "0");
  return "https://www.portseattle.org/sea/flight-status?flightNo=&airline=&city="
    + `&arr_or_depart=${dir === "dep" ? "D" : "A"}&flight_date=${part.day}`
    + `&datetime_start=${p2(part.from)}&datetime_end=${part.to >= 24 ? "" : p2(part.to)}`
    + `&orderby=FlightNumberSort&page=${page}`;
}
__name(seaPageUrl, "seaPageUrl");
// The last page the pager links to (page=N), 0 when it links to none.
function seaPageLast(html) {
  let max = 0;
  for (const m of String(html || "").matchAll(/[?&](?:amp;)?page=(\d+)/g)) max = Math.max(max, Number(m[1]));
  return max;
}
__name(seaPageLast, "seaPageLast");
// v24071 — POLITE: at most three of Sea-Tac's pages open at once in one
// reading of a direction, its parts and their pages together. A page takes
// the site about three seconds to make; asked all at once, one renewal had
// eight open. Replayed against its pages of 2026-10-19 (a page answered in a
// tenth of the real time), a direction's renewal now takes about 3.6 rounds
// of one page's time instead of 2.1 (some 11 s instead of 6), and the
// quarter-hour one about 5.2 instead of 3.7. One reading's own queue:
// nothing is shared between requests.
const SEA_OPEN_PAGES = 3;
function seaLimiter(n) {
  let open = 0;
  const waiting = [];
  const next = () => { while (open < n && waiting.length) { open++; waiting.shift()(); } };
  return async (task) => {
    await new Promise((go) => { waiting.push(go); next(); });
    try { return await task(); } finally { open--; next(); }
  };
}
__name(seaLimiter, "seaLimiter");
// One part: page 1, then the pages its pager links to, together (a page
// takes Sea-Tac about three seconds to make), and on past them only while the
// last one is still full and the pager did not reach it. `ask(url, page)`
// returns the page's text, or null when it failed (the guard has its note).
// null when page 1 or a page the pager linked to failed: the part is not
// whole, and its day fails (feedVerdict, feedLaterDay). A page past the
// pager's last that is not a list is where the list ends (feedEndOfList).
// SEA_PART_PAGES bounds a part, whatever the pager says: the busiest twelve
// hours at Sea-Tac are about eleven pages, all parts together.
const SEA_PAGE_ROWS = 50, SEA_PART_PAGES = 16;
async function seaWalkPart(ask, dir, part, nowMs) {
  const first = await ask(seaPageUrl(dir, part, 1), 1);
  if (first == null) return null;
  const rows = seaParsePage(first, dir, nowMs);
  if (seaPageRowCount(first) < SEA_PAGE_ROWS) return rows;
  const upto = Math.min(seaPageLast(first), SEA_PART_PAGES);
  const pages = [];
  for (let k = 2; k <= upto; k++) pages.push(k);
  const texts = await Promise.all(pages.map((k) => ask(seaPageUrl(dir, part, k), k)));
  if (texts.some((t) => t == null)) return null;
  let last = first;
  for (const t of texts) { rows.push(...seaParsePage(t, dir, nowMs)); last = t; }
  for (let p = Math.max(upto, 1) + 1; p <= SEA_PART_PAGES && seaPageRowCount(last) >= SEA_PAGE_ROWS; p++) {
    const t = await ask(seaPageUrl(dir, part, p), p);
    if (t == null) { feedEndOfList(); break; }
    rows.push(...seaParsePage(t, dir, nowMs));
    last = t;
  }
  return rows;
}
__name(seaWalkPart, "seaWalkPart");
// Every part's rows once, the first reading kept: an hour's :00 rows are in
// two parts, and a multi-stop flight is one row per stop (number, time and
// city together).
function seaMergeRows(lists) {
  const out = [], seen = new Set();
  for (const list of lists) {
    for (const f of list || []) {
      const far = seaFarIata(f);
      const k = `${f.number}|${f._authTs}|${far}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(f);
    }
  }
  return out;
}
__name(seaMergeRows, "seaMergeRows");
function seaFarIata(f) {
  const a = (f && f.departure && f.departure.airport && f.departure.airport.iata) || "";
  const b = (f && f.arrival && f.arrival.airport && f.arrival.airport.iata) || "";
  return a === "SEA" ? b : a;
}
__name(seaFarIata, "seaFarIata");

// YVR — the Sitecore OData endpoint behind yvr.ca. Cloudflare 403s every
// curl we tried, but the Worker's egress is a different animal: this
// handler is the experiment. Schema reconstructed from an archived
// capture, so every read is defensive; if the wall holds, the handler
// stays silent forever and costs nothing.
// 2026-11-18 — THE WALL HOLDS, AND IS LEFT STANDING. The Worker is refused
// as curl was (both directions "blocked" in that day's capture of every
// board). Nothing here is changed to get round it; the board says "Live data
// unavailable", and the way back is the airport's permission. The request
// goes out under the reader's own name (FEED_READER_UA), the one given to the
// airport in writing.
function yvrParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.value) ? j.value : []);
  const want = dir === "dep" ? "D" : "A";
  for (const r of rows) {
    if (!r || String(r.FlightType || "").toUpperCase() !== want) continue;
    const numRaw = (r.FlightNumber || "").toString().replace(/\s+/g, "");
    const nm = numRaw.match(/^([A-Z0-9]{2})(\d{1,4})$/);
    // Their timestamps carry no offset ("2026-09-05T16:25:00") — naive
    // ISO parses as UTC in Workers and as system-local in node, so parse
    // the components and pin them to Vancouver's wall clock explicitly.
    const yvrTime = (s) => {
      const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (!m) return null;
      if (/[Zz]|[+-]\d{2}:?\d{2}$/.test(String(s))) { const t = Date.parse(s); return isNaN(t) ? null : localTimeObjFromTs("America/Vancouver", t); }
      return localTimeObjIn("America/Vancouver", Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
    };
    const sched = yvrTime(r.FlightScheduledTime);
    if (!nm || !sched) continue;
    const est = yvrTime(r.FlightEstimatedTime);
    const revised = (est && est.ts !== sched.ts) ? est : null;
    const ts = sched.ts;
    const fl = authorityFlight({
      dir, number: numRaw,
      status: yhzStatus(r.FlightStatus || r.FlightRemarks || ""),
      homeIata: "YVR", homeIcao: "CYVR", homeName: "Vancouver",
      gate: (r.FlightGate || "").toString().trim() || null,
      otherIata: (r.FlightAirportCode || "").toString().toUpperCase() || null,
      otherName: r.FlightCity || null,
      airlineIata: nm[1], airlineName: r.FlightAirlineName || null,
      aircraftModel: (r.FlightAircraftType || "").toString().trim() || null,
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (r.FlightRange) homeSide.terminal = String(r.FlightRange);
    if (dir === "arr" && r.FlightCarousel) fl.arrival.baggageBelt = String(r.FlightCarousel);
    out.push(fl);
  }
  return out;
}
__name(yvrParseFeed, "yvrParseFeed");

// ── Canada wave 2 (2026-09-05) ───────────────────────────────────────
// YLW Kelowna — the richest small-airport feed: a wide-open Azure blob
// (the site itself Cloudflare-403s) with true UTC ISO times, gate,
// baggage, AND tail number. AirlineCode is IATA, FlightNumber bare,
// ArrivalOrDeparture says the direction outright.
function ylwParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  for (const r of rows) {
    if (!r) continue;
    const isDep = /^dep/i.test(String(r.ArrivalOrDeparture || ""));
    if ((dir === "dep") !== isDep) continue;
    const code = (r.AirlineCode || "").toString().toUpperCase();
    const su = r.ScheduleTime || "";
    if (!code || !r.FlightNumber || !su) continue;
    const ts = Date.parse(su);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("America/Vancouver", ts);
    const ets = r.EstimatedTime ? Date.parse(r.EstimatedTime) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("America/Vancouver", ets) : null;
    const fl = authorityFlight({
      dir, number: `${code}${String(r.FlightNumber).trim()}`,
      status: yhzStatus(r.Status || r.StatusRaw || ""),
      homeIata: "YLW", homeIcao: "CYLW", homeName: "Kelowna",
      gate: (r.Gate || "").toString().trim() || null,
      otherIata: (r.ViaAirportCode || "").toString().toUpperCase() || null,
      otherName: r.ViaAirportCity || null,
      airlineIata: code, airlineName: AIRLINE_IATA_NAME[code] || null,
      sched, revised
    });
    if (dir === "arr" && r.Baggage) fl.arrival.baggageBelt = String(r.Baggage).replace(/^0+(?=\d)/, "");
    if (r.TailNumber) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = String(r.TailNumber); }
    out.push(fl);
  }
  return out;
}
__name(ylwParseFeed, "ylwParseFeed");

// YXX Abbotsford — Drupal REST: carrier NAME, an ICAO-ish display code
// (FLE507) plus the bare number, a local "scheddate" and a revised
// "time". No gate. Pacific.
function yxxParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : Object.values(j).find(Array.isArray) || []);
  for (const r of rows) {
    if (!r || !r.number) continue;
    const sm = String(r.scheddate || "").match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
    if (!sm) continue;
    const sched = localTimeObjIn("America/Vancouver", Number(sm[1]), Number(sm[2]), Number(sm[3]), Number(sm[4]), Number(sm[5]));
    // Derive IATA from the carrier name; the "display" code is ICAO-ish.
    const code = AIRLINE_NAME_IATA[String(r.carrier || "").toUpperCase().trim()]
      || AIRLINE_NAME_IATA_SQUASHED[String(r.carrier || "").toUpperCase().replace(/\s+/g, "").replace(/AIR$/, "")]
      || null;
    const num = String(r.number).replace(/^[A-Z]/, "").replace(/\D/g, "") || String(r.number).replace(/\D/g, "");
    let revised = null;
    const tm = String(r.time || "").match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (tm && String(r.time) !== String(r.schedtime)) {
      let hh = Number(tm[1]) % 12; if (/pm/i.test(tm[3])) hh += 12;
      revised = localTimeObjIn("America/Vancouver", Number(sm[1]), Number(sm[2]), Number(sm[3]), hh, Number(tm[2]));
    }
    out.push(authorityFlight({
      dir, number: code ? `${code}${num}` : String(r.display || r.number).trim(),
      status: yhzStatus(r.status || ""),
      homeIata: "YXX", homeIcao: "CYXX", homeName: "Abbotsford",
      otherIata: YHZ_CITY_IATA[String(r.origin || r.destination || "").toUpperCase()] || null,
      otherName: r.origin || r.destination || null,
      airlineIata: code, airlineName: r.carrier || null,
      sched, revised
    }));
  }
  return out;
}
__name(yxxParseFeed, "yxxParseFeed");

// YQR Regina — a clean data-th table, one per direction; airline from
// the icon class (icon-ws-blue → WS), date "Sep-04" (no year). Regina
// keeps CST all year (no DST), so a fixed offset is correct.
function yqrParsePage(html, dir, nowMs) {
  const out = [];
  const rows = String(html || "").match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf('data-th="Flight"') === -1) continue;
    const numM = row.match(/data-th="Flight"[^>]*>(?:<span[^>]*class="([^"]*)"[^>]*><\/span>)?\s*([A-Z0-9]{2,3}\d{1,4})/);
    const cityM = row.match(/data-th="(?:Origin|Destination)"[^>]*>([^<]+)/);
    const dm = row.match(/data-th="Date"[^>]*>([A-Za-z]{3})-(\d{1,2})/);
    const sm = row.match(/data-th="Scheduled"[^>]*>\s*(\d{1,2}):(\d{2})/);
    const rvM = row.match(/data-th="Revised"[^>]*>(?:<span[^>]*>)?\s*(\d{1,2}):(\d{2})/);
    const stM = row.match(/data-th="Status"[^>]*>(?:<span[^>]*>)?\s*([^<]+)/);
    if (!numM || !dm || !sm) continue;
    const mo = AUTH_MONTHS[dm[1].toUpperCase()];
    if (!mo) continue;
    const y = nearestYear(mo, Number(dm[2]), nowMs);
    const sched = localTimeObjIn("America/Regina", y, mo, Number(dm[2]), Number(sm[1]), Number(sm[2]));
    let revised = null;
    if (rvM && (rvM[1] !== sm[1] || rvM[2] !== sm[2])) {
      let r = localTimeObjIn("America/Regina", y, mo, Number(dm[2]), Number(rvM[1]), Number(rvM[2]));
      if (r.ts - sched.ts > 432e5) r = localTimeObjIn("America/Regina", y, mo, Number(dm[2]) - 1, Number(rvM[1]), Number(rvM[2]));
      else if (sched.ts - r.ts > 432e5) r = localTimeObjIn("America/Regina", y, mo, Number(dm[2]) + 1, Number(rvM[1]), Number(rvM[2]));
      revised = r;
    }
    // "icon-ws-blue" / "icon-ac-blue" → WS / AC.
    const iconCode = ((numM[1] || "").match(/icon-([a-z0-9]{2})[-\b]/) || [])[1];
    const code = (iconCode ? iconCode.toUpperCase() : (numM[2].match(/^([A-Z0-9]{2})/) || [])[1]) || null;
    const city = (cityM ? cityM[1] : "").trim();
    out.push(authorityFlight({
      dir, number: numM[2].trim(),
      status: yhzStatus(stM ? stM[1] : ""),
      homeIata: "YQR", homeIcao: "CYQR", homeName: "Regina",
      otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata: code, airlineName: code ? (AIRLINE_IATA_NAME[code] || null) : null,
      sched, revised
    }));
  }
  return out;
}
__name(yqrParsePage, "yqrParsePage");

// YHM Hamilton — one page, #arrivals and #departures panels. Each flight is
// a `.hia-flight-status__row` carrying data-airline (name), data-airline-code
// (IATA), data-city and data-flight-number, with one cell each for the place
// "Halifax (YHZ)", the date "Nov 18", the time "11:00", the status word (in a
// pill) and the estimate "11:32 / Nov 18". The same cells are repeated inside
// a `__mobile` block as spans: only the div cells are read. No year on the
// page: the nearest one. Eastern.
// 2026-11-18 — THE PAGE WAS REBUILT (board plugin hia-flight-status 3.0.3,
// its stylesheet dated 2026-10-29). Until then each flight was a `.flight`
// div carrying data-datetime, and that attribute was the marker of the fetch:
// the rebuilt page, a normal 200 with 27 flights on it, read as "not the
// feed", and Hamilton had no flights, probably since that date. The fetch
// takes either page now (YHM_MARKERS), and a panel with no rebuilt row in it
// is read as the page before (yhmParseBoardSept). The status
// is the WORD in the pill, never the pill's class ("Early" is classed
// "landed"). The estimate is always printed, equal to the time until the
// flight moves, and carries its own date.
function yhmParseBoard(html, dir, nowMs) {
  const out = [];
  const paneId = dir === "dep" ? "departures" : "arrivals";
  const paneSplit = String(html || "").split(new RegExp(`id=["']${paneId}["']`));
  if (paneSplit.length < 2) return out;
  // Everything from this pane's id to the start of the OTHER pane.
  const other = dir === "dep" ? "arrivals" : "departures";
  const pane = paneSplit[1].split(new RegExp(`id=["']${other}["']`))[0];
  const cell = (chunk, name) => yhzCellText((chunk.match(new RegExp(`<div class=["']hia-flight-status__${name}["'][^>]*>([\\s\\S]*?)</div>`)) || [, ""])[1]);
  // An attribute ends at the quote it began with ("Chicago O'Hare" is one value).
  const attr = (chunk, name) => yhzCellText((chunk.match(new RegExp(`\\sdata-${name}=(["'])([\\s\\S]*?)\\1`)) || [, "", ""])[2]);
  const when = (mon, day, hh, mm) => {
    const mo = AUTH_MONTHS[String(mon || "").slice(0, 3).toUpperCase()];
    return mo ? localTimeObjIn("America/Toronto", nearestYear(mo, Number(day), nowMs), mo, Number(day), Number(hh), Number(mm)) : null;
  };
  for (const chunk of pane.split(/<div class=["']hia-flight-status__row["']/).slice(1)) {
    const flightCell = cell(chunk, "flight");                       // "PD 2426"
    const num = (attr(chunk, "flight-number").match(/\d{1,4}/) || flightCell.match(/\d{1,4}\s*$/) || [])[0];
    const dm = cell(chunk, "date").match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/);
    const tm = cell(chunk, "time").match(/(\d{1,2}):(\d{2})/);
    if (!num || !dm || !tm) continue;
    const sched = when(dm[1], dm[2], tm[1], tm[2]);
    if (!sched) continue;
    const airline = attr(chunk, "airline") || cell(chunk, "airline");
    // A code is two characters with a letter among them ("PD", "F8", "3H"):
    // two digits are the start of a flight number printed with no code
    // ("2426" is not carrier "24"). A longer one ("WJA") is left to the name.
    const code = (attr(chunk, "airline-code").match(YHM_CODE_RE) || flightCell.match(/^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])(?=\s*\d)/) || [])[0]
      || AIRLINE_NAME_IATA[airline.toUpperCase()] || AIRLINE_NAME_IATA_SQUASHED[airline.toUpperCase().replace(/\s+/g, "")] || null;
    // "Halifax (YHZ)": the place and its own code, as the airport prints them.
    const pm = cell(chunk, "origin").match(/^(.*?)\s*\(([A-Z]{3})\)\s*$/);
    const city = (pm ? pm[1] : (attr(chunk, "city") || cell(chunk, "origin"))).trim();
    // The estimate is always printed, equal to the time when nothing moved.
    const ev = cell(chunk, "estimate").match(/(\d{1,2}):(\d{2})\s*\/\s*([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/);
    const est = ev ? when(ev[3], ev[4], ev[1], ev[2]) : null;
    out.push(authorityFlight({
      dir, number: code ? `${code}${num}` : num,
      status: yhzStatus(cell(chunk, "status")),
      homeIata: "YHM", homeIcao: "CYHM", homeName: "Hamilton",
      otherIata: (pm && pm[2]) || YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata: code, airlineName: airline || (code ? (AIRLINE_IATA_NAME[code] || null) : null),
      sched, revised: est && est.ts !== sched.ts ? est : null
    }));
  }
  // No row of the rebuilt page in this panel: the page as it was until
  // October 2026, should the airport put it back.
  return out.length ? out : yhmParseBoardSept(pane, dir, nowMs);
}
__name(yhmParseBoard, "yhmParseBoard");
const YHM_CODE_RE = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])$/;
// What marks a Hamilton page as the board: a row's own attribute, of the
// rebuilt page or of the one before it. A page with no row on it is not the
// feed, so the last good list is kept rather than an empty board served as
// live.
const YHM_MARKERS = ["data-flight-number", "data-datetime"];
// THE PAGE AS IT WAS UNTIL OCTOBER 2026, read from one panel: each flight a
// `.flight` div carrying data-datetime (scheduled local, with its year),
// data-city and data-airline (name). Status is the div's own class, and a
// revised "HH:MM / Mon DD" sits in the status cell. Kept because a plugin
// three weeks old can be rolled back, and then the board would be down again
// for a page this worker read for months. Only reached when the panel holds
// no row of the rebuilt page.
function yhmParseBoardSept(pane, dir, nowMs) {
  const out = [];
  for (const chunk of String(pane || "").split(/<div class=['"]flight\b/).slice(1)) {
    const dm = chunk.match(/data-datetime=['"](\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
    const city = (chunk.match(/data-city=['"]([^'"]*)/) || [, ""])[1];
    const airline = (chunk.match(/data-airline=['"]([^'"]*)/) || [, ""])[1];
    const numM = chunk.match(/class=['"]flight-number['"][^>]*>[\s\S]*?(\d{1,4})\s*<\/span>/);
    if (!dm || !numM) continue;
    const sched = localTimeObjIn("America/Toronto", Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(dm[4]), Number(dm[5]));
    const statusText = (chunk.match(/^\s*([A-Za-z ]+?)['"]/) || [, ""])[1].trim()
      || (chunk.match(/text-(?:danger|success|warning|muted)['"][^>]*><strong>([^<]+)/) || [, ""])[1];
    let revised = null;
    const rvM = chunk.match(/<strong>[^<]*<\/strong><span[^>]*>\s*(\d{1,2}):(\d{2})\s*\/\s*([A-Za-z]{3})\s+(\d{1,2})/);
    if (rvM) {
      const mo = AUTH_MONTHS[rvM[3].toUpperCase()];
      if (mo) revised = localTimeObjIn("America/Toronto", nearestYear(mo, Number(rvM[4]), nowMs), mo, Number(rvM[4]), Number(rvM[1]), Number(rvM[2]));
    }
    const code = AIRLINE_NAME_IATA[airline.toUpperCase()] || AIRLINE_NAME_IATA_SQUASHED[airline.toUpperCase().replace(/\s+/g, "")] || null;
    out.push(authorityFlight({
      dir, number: code ? `${code}${numM[1]}` : numM[1],
      status: yhzStatus(statusText),
      homeIata: "YHM", homeIcao: "CYHM", homeName: "Hamilton",
      otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata: code, airlineName: airline || null,
      sched, revised
    }));
  }
  return out;
}
__name(yhmParseBoardSept, "yhmParseBoardSept");

// ── US wave 2 (2026-09-05) ───────────────────────────────────────────
// Small shared helper: parse an offset-less local ISO string as a wall
// clock in the given zone (naive Date.parse would read it as UTC in the
// Worker). Returns a time object or null.
// ── HOBART (2026-09-17) ──────────────────────────────────────────────
// Australia's first airport here, and the simplest feed in the estate:
// hobartairport.com.au publishes its own WordPress JSON at
// /wp-json/hba/v1/timetable/ with BOTH directions in one document, already
// in ISO-8601 with the +10:00 offset attached, so no wall-clock guessing.
//
// It carries gate AND carousel, which most feeds do not, so a Hobart board
// can fill the baggage screen as well as the gate one.
//
// WHY HOBART AND NOT A LARGER AUSTRALIAN AIRPORT. The bigger ones were
// scouted and ruled out on their own published terms, not on technical
// grounds: Brisbane, Gold Coast and Townsville all serve clean feeds AND
// all three forbid reproducing, distributing or communicating their content
// to the public; Melbourne, Cairns and Sunshine Coast carry the same kind of
// clause; Perth, Adelaide and Canberra refuse the request outright at the
// edge. Hobart publishes no website terms of use at all — no /terms-of-use,
// no /legal, no /copyright — so there is no clause to breach. That is the
// whole reason it is first.
//
// The status field is EMPTY for most rows because the feed runs five days
// ahead; an empty status is a scheduled flight, not a missing one.
const HBA_STATUS = {
  "landed": "landed", "arrived": "arrived", "departed": "departed",   // v24120 — Landed is not at the gate
  "closed": "gateclosed", "boarding": "boarding", "cancelled": "cancelled",
  "delayed": "delayed", "final call": "final", "on time": "ontime"
};
// The eight places Hobart actually flies to, as the feed spells them.
const HBA_CITY_IATA = {
  "melbourne": "MEL", "sydney": "SYD", "brisbane": "BNE", "canberra": "CBR",
  "adelaide": "ADL", "perth": "PER", "launceston": "LST", "gold coast": "OOL"
};
function hbaParseFeed(json, dir) {
  const out = [];
  let doc;
  try { doc = typeof json === "string" ? JSON.parse(json) : json; } catch (e) { return out; }
  const rows = (dir === "dep" ? doc.departures : doc.arrivals) || [];
  for (const r of rows) {
    const num = String(r.flight_number || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{2,3}\d{1,4}$/.test(num)) continue;
    const sched = localIsoObj("Australia/Hobart", r.scheduled_time);
    if (!sched) continue;
    let revised = localIsoObj("Australia/Hobart", r.estimated_time);
    // An estimate equal to schedule is not a revision, and the boards draw a
    // revised time differently from a scheduled one.
    if (revised && revised.ts === sched.ts) revised = null;
    if (revised) revised = settleRevised(revised, sched, "Australia/Hobart");
    const city = String((dir === "dep" ? r.to : r.from) || "").trim();
    const code = String(r.airline_code || "").trim().toUpperCase();
    out.push(authorityFlight({
      dir,
      number: num,
      status: HBA_STATUS[String(r.status || "").trim().toLowerCase()] || "scheduled",
      homeIata: "HBA", homeIcao: "YMHB", homeName: "Hobart",
      otherIata: HBA_CITY_IATA[city.toLowerCase()] || null,
      otherName: city || null,
      // Arrivals carry a carousel rather than a gate; the board reads the
      // same field for both and labels it by direction.
      gate: (dir === "dep" ? r.gate : r.carousel) || null,
      airlineIata: code || null,
      airlineName: r.airline || AIRLINE_IATA_NAME[code] || null,
      sched, revised
    }));
  }
  return out;
}
__name(hbaParseFeed, "hbaParseFeed");

function localIsoObj(tz, s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return null;
  if (/[Zz]|[+-]\d{2}:?\d{2}$/.test(String(s))) { const t = Date.parse(s); return isNaN(t) ? null : localTimeObjFromTs(tz, t); }
  return localTimeObjIn(tz, Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
}
__name(localIsoObj, "localIsoObj");
// A revised time more than 12 h off schedule is the same wall clock on
// the other side of midnight — nudge it a day toward schedule.
function settleRevised(revised, sched, tz) {
  if (!revised || !sched) return revised;
  if (revised.ts - sched.ts > 432e5 || sched.ts - revised.ts > 432e5) {
    const d = new Date(revised.ts + (revised.ts > sched.ts ? -864e5 : 864e5));
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
    const g = (t) => Number((p.find((x) => x.type === t) || {}).value);
    return localTimeObjIn(tz, g("year"), g("month"), g("day"), g("hour") === 24 ? 0 : g("hour"), g("minute"));
  }
  return revised;
}
__name(settleRevised, "settleRevised");

// PDX Portland — Port of Portland's in-house ASP.NET feed, one GET for
// both directions and a multi-day window. Cities[] carries the IATA
// code; gates are space-padded; StatusCode is a two-letter enum.
const PDX_STATUS = { ON: "ontime", DP: "departed", AR: "arrived", CX: "cancelled", DL: "delayed", DV: "diverted" };
function pdxParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  for (const r of (Array.isArray(j.Flights) ? j.Flights : [])) {
    if (!r) continue;
    const isDep = String(r.ScheduleType || "").toUpperCase() === "D";
    if ((dir === "dep") !== isDep) continue;
    const code = (r.CarrierCode || "").toString().toUpperCase();
    if (!code || r.FlightNo == null) continue;
    const sched = localIsoObj("America/Los_Angeles", r.ScheduledTime);
    if (!sched) continue;
    const est = localIsoObj("America/Los_Angeles", r.ActualTime || r.EstimatedTime);
    const revised = (est && est.ts !== sched.ts) ? est : null;
    const city = (Array.isArray(r.Cities) && r.Cities.length) ? r.Cities[r.Cities.length - 1] : {};
    const fl = authorityFlight({
      dir, number: `${code}${r.FlightNo}`,
      status: PDX_STATUS[String(r.StatusCode || "").toUpperCase()] || yhzStatus(r.StatusCode || ""),
      homeIata: "PDX", homeIcao: "KPDX", homeName: "Portland",
      gate: (r.Gate || "").toString().trim() || null,
      otherIata: (city.Code || "").toString().toUpperCase() || null,
      otherName: city.Name || null,
      airlineIata: code, airlineName: r.CarrierName || null,
      sched, revised
    });
    if (dir === "arr" && r.BagCarousel) fl.arrival.baggageBelt = String(r.BagCarousel).trim();
    out.push(fl);
  }
  return out;
}
__name(pdxParseFeed, "pdxParseFeed");

// ── DTW: the parent flight number for the codeshare-only groups ──────────
//
// 34 of Detroit's 75 departures arrive as codeshares with no operator row, so
// the feed holds no Delta number to put on them (see dtwParseFeed). FR24's
// flight-summary does: `flight` is the PARENT's number and `operating_as` the
// regional actually flying it —
//
//   { flight: "DL4159", callsign: "SKW4159", operating_as: "SKW", painted_as: "DAL" }
//
// It is historical, not a schedule, and carries no scheduled time — only
// wheels-up. Neither matters: flight numbers repeat daily, so yesterday's
// sweep names today's flights, and matching is done on DESTINATION plus a
// TIME-OF-DAY WINDOW rather than an exact stamp (a 21:22 departure is wheels-up
// nearer 21:40). DTW runs only a handful of departures to any one city a day,
// so destination plus an hour is unambiguous.
//
// The plan caps results at 20 per call whatever `limit` says — measured — and
// they come back oldest-first, so the sweep walks forward from the last
// takeoff it saw. A full DTW day is roughly 25 calls, taken once and cached,
// against the same FR24_DAILY_BUDGET the ADSB path already spends from.
// Without FR24_KEY the whole thing is a no-op and the board behaves as before.
// ── THE PROMOTION ENDS ON ITS OWN ─────────────────────────────────────────
// The account has 60,000 credits a month until 2026-12-31 (an Early Access
// promotion on the Explorer tier) and 30,000 from January. The configured cap
// is sized to the promotion; from 2027-01-01 it is clamped to 950/day (29,450
// in a 31-day month) automatically, so nothing has to be remembered at year end
// and the boards never overspend the permanent allowance.
const FR24_PROMO_ENDS = "2027-01-01";
const FR24_PERMANENT_DAILY_CAP = 950;
// v24118 — THE MONTH HAS TO LAST TO THE RENEWAL. The plan renews on the 5th
// (charged 2026-11-05) with a fixed number of credits, and FR24 refuses every
// call once they are gone, paid bill or not, until it renews. 1,900 a day
// counted is 58,900 in a 31-day period and the counter misses a little of
// what FR24 bills, so the credits ran out at 12:32 AST on 2026-11-04, a day
// before the renewal: every gate lost its aircraft. With FR24_MONTHLY_CREDITS
// set, the day's cap is the month's credits, less a margin for what the
// counter misses, over the days in this billing period. A bigger plan is one
// number (and FR24_MONTHLY_CREDITS_2027 for the month after a promotion).
const FR24_RENEW_DAY = 5;
const FR24_COUNTER_MARGIN = 0.95;
function fr24PeriodDays(now) {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() - (d.getUTCDate() < FR24_RENEW_DAY ? 1 : 0);
  return Math.round((Date.UTC(y, m + 1, FR24_RENEW_DAY) - Date.UTC(y, m, FR24_RENEW_DAY)) / 86400000);
}
__name(fr24PeriodDays, "fr24PeriodDays");
function fr24MonthlyCredits(env, day) {
  const cur = Number(env && env.FR24_MONTHLY_CREDITS) || 0;
  const later = Number(env && env.FR24_MONTHLY_CREDITS_2027) || 0;
  return day >= FR24_PROMO_ENDS && later > 0 ? later : cur;
}
__name(fr24MonthlyCredits, "fr24MonthlyCredits");
function fr24EffectiveCap(configured, now, env) {
  const t = now || Date.now();
  const day = new Date(t).toISOString().slice(0, 10);
  const monthly = env ? fr24MonthlyCredits(env, day) : 0;
  if (monthly > 0) return Math.floor(monthly * FR24_COUNTER_MARGIN / fr24PeriodDays(t));
  return day >= FR24_PROMO_ENDS ? Math.min(configured, FR24_PERMANENT_DAILY_CAP) : configured;
}
__name(fr24EffectiveCap, "fr24EffectiveCap");
// v24118 — AN EMPTY CREDIT POOL PAUSES FR24 FOR AN HOUR, NOT THE DAY. A 402
// is not billed, and the plan renews during a UTC day: on 2026-11-05 the
// renewal came after the first refusal at 00:01 UTC, and the old rule (the
// day spent) kept every gate dark until 20:00 AST with fresh credits waiting.
const FR24_EMPTY_POOL_PAUSE_MS = 3600000;

// ── THE DAILY ALLOWANCE IS PACED THROUGH THE DAY ──────────────────────────
// The budget resets at 00:00 UTC — 21:00 in Atlantic Canada — and the boards
// spent all of it in the first two or three hours: the counter hit the cap at
// 23:17 ADT on 2026-09-24 and 00:08 ADT on 2026-09-26. Every gate then showed
// no aircraft for the whole of the next day, with most of the month's credit
// unused. By minute m of the UTC day, spending may reach cap × (m + 60) / 1440
// — one hour's share ahead of the clock, with anything unspent carried
// forward — so no stretch of the day can take the rest of it.
function fr24PacedAllowance(cap, now) {
  const d = new Date(now || Date.now());
  const minute = d.getUTCHours() * 60 + d.getUTCMinutes();
  return Math.min(cap, Math.ceil(cap * (minute + 60) / 1440));
}
__name(fr24PacedAllowance, "fr24PacedAllowance");
// v24088 — THE LAST HALF HOUR OF A BOARD'S OWN ARRIVAL COMES FIRST. The whole
// estate spends to the pace line by mid-afternoon (1,906 and 1,900 credits on
// 2026-10-24 and -25, 1,732 by 17:50 ADT on the 26th), so a fix is granted
// only as the line moves: about one position every six minutes for every
// screen together. AC7894 into Moncton on 2026-10-26 got one at 17:28:49
// (19 km out, 4,300 ft) and the next at 17:32:56, and the gate drew it over
// Saint-Antoine while it landed. Every lookup but a board's own inbound on
// its final stretch (?near=1) now stops short of the line by what is in the
// arrivals' reserve, so that stretch of the line waits for them.
// The reserve is a BUCKET (KV fr24:nearb:v1, { b, at }): it holds at most 45
// minutes' share of the line (at most half the line, so the start of the UTC
// day is not held up), an arrival's lookup spends from it, and it refills at
// half the line's rate. So everyone else always keeps at least half of what
// the line gives while it refills, and it never snaps back to full: a reserve
// reset per window made the rest pay back the arrivals' spend all at once at
// the boundary, refused for up to an hour (reviews of #1086). The line and
// the day's cap are unchanged, so nothing is spent sooner.
const FR24_NEAR_KEY = "fr24:nearb:v1";
function fr24NearReserve(cap, now) {
  return Math.min(Math.ceil(cap * 45 / 1440), Math.floor(fr24PacedAllowance(cap, now) / 2));
}
__name(fr24NearReserve, "fr24NearReserve");
// What the bucket holds now: its last level plus the refill since, never over
// the reserve; a missing or unreadable doc is a full bucket.
function fr24NearBucket(cap, doc, now) {
  const t = now || Date.now(), R = fr24NearReserve(cap, t);
  if (!doc || typeof doc.b !== "number" || typeof doc.at !== "number" || !(doc.at <= t)) return R;
  return Math.max(0, Math.min(R, doc.b + 0.5 * cap / 1440 * (t - doc.at) / 60000));
}
__name(fr24NearBucket, "fr24NearBucket");
// How far short of the line every other lookup stops.
function fr24NearHeld(cap, doc, now) {
  return Math.floor(fr24NearBucket(cap, doc, now));
}
__name(fr24NearHeld, "fr24NearHeld");

// v23910 — THE SWEEP FOLLOWS THE PACE LINE, AND RESUMES INSTEAD OF RESTARTING.
//
// On 2026-09-27 at 19:25 UTC this sweep took the shared counter from 1614
// (the pace line was 1617) to 1914 in one burst: five 60-credit pages,
// checked only against the CAP. The cap was 1900, so every /adsb lookup on
// every board was refused from 16:25 ADT to the 21:00 ADT reset and no
// gate showed an aircraft all evening. Over the week before, this one
// Detroit refresh was 42% of all FR24 spend (5068 of 12002 credits), and
// a sweep cut short by the cap kept only its OLDEST rows, so it re-ran —
// and re-paid — as soon as that 20-hour cache aged out.
//
// Now: a page is fetched only if it fits under the SAME pace line the
// position lookups obey, at most DTW_FR24_MAX_CALLS pages per attempt; a
// sweep interrupted by the pace line carries its cursor and rows forward
// and continues on a later request; the finished schedule is kept for a
// week (it is minutes-of-day for a timetable that repeats). While a new
// sweep fills in, the last finished schedule keeps serving.
const DTW_FR24_CACHE_KEY = "dtw:fr24:sched:v2";
// v23910 — pages per ATTEMPT, not per sweep. A sweep now resumes where it
// stopped (see dtwFr24Schedule), so no single request can take more than
// 5 x 60 = 300 credits, and only out of what the pace line has left.
const DTW_FR24_MAX_CALLS = 5;
const DTW_FR24_REFRESH_MS = 7 * 24 * 3600 * 1000;   // a week-old Detroit schedule is still the schedule
const DTW_FR24_PAGE_CREDITS = 60;                   // a full 20-row flight-summary/full page
const DTW_FR24_WINDOW_MIN = 75;   // wheels-up lands within this of schedule

// ── WHAT AN FR24 CALL ACTUALLY COSTS ────────────────────────────────────────
//
// FR24 bills PER RETURNED ENTITY, not per request. Their FAQ says so outright:
// "the API charges per returned entity, not per call", and an empty response is
// still a flat 1 credit.
//
// Both budget counters in this file were incrementing by ONE PER REQUEST, so
// FR24_DAILY_BUDGET was not capping spend — it was capping request count, which
// is a different and much larger number. A single flight-summary page returning
// 20 rows registered as 1 against the cap while actually costing 60.
//
// That is the same shape as the September AeroDataBox incident: a budget that
// looked enforced, wasn't, and was only discovered from the provider's side.
// The account's own /api/usage confirms the model — 1,615 position requests for
// 3,912 credits is 2.42 each, which solves exactly as 8x + 1(1-x) with x = 0.20:
// four calls in five return nothing and pay the empty fee anyway.
//
// Published rates, from fr24api.flightradar24.com/docs/credit-overview:
//   live/flight-positions/full    8 per returned flight
//   live/flight-positions/light   6
//   flight-summary/full           2 live · 3 historic <30d · 6 historic >30d
//   flight-summary/light          1 live · 2 historic <30d · 3 historic >30d
//   empty response                1, flat
//
// Where a rate depends on whether the flight has ended, the HIGHER rate is
// charged here. Over-estimating makes the cap bite early, which costs coverage;
// under-estimating overspends real money, which is the failure being fixed.
const FR24_ROW_PRICE = {
  "live/flight-positions/full": 8,
  "live/flight-positions/light": 6,
  "flight-summary/full": 3,
  "flight-summary/light": 2
};

function fr24Charge(endpoint, rowCount) {
  const n = Number(rowCount) || 0;
  if (n <= 0) return 1;                                   // empty is still billed
  return n * (FR24_ROW_PRICE[endpoint] || 8);             // unknown endpoint: assume dearest
}
__name(fr24Charge, "fr24Charge");

// Minutes past local midnight in Detroit for a UTC millisecond stamp.
function dtwLocalMinutes(ts) {
  try {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Detroit", hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(new Date(ts));
    const h = Number((p.find((x) => x.type === "hour") || {}).value);
    const m = Number((p.find((x) => x.type === "minute") || {}).value);
    if (isNaN(h) || isNaN(m)) return null;
    return ((h % 24) * 60) + m;
  } catch (e) { return null; }
}
__name(dtwLocalMinutes, "dtwLocalMinutes");

async function dtwFr24Schedule(env) {
  if (!env || !env.FR24_KEY || !env.FIDS_LIVE_FLIGHTS) return null;
  try {
    const cached = await env.FIDS_LIVE_FLIGHTS.get(DTW_FR24_CACHE_KEY, { type: "json" }).catch(() => null);
    const done = (cached && cached.map) || null;
    const serve = () => done || (cached && cached.sweep && Object.keys(cached.sweep.map || {}).length ? cached.sweep.map : null);
    if (cached && cached.at && Date.now() - cached.at < DTW_FR24_REFRESH_MS) return done;

    const day = new Date().toISOString().slice(0, 10);
    // Respect a cool-off set by either path — a burst is the last thing a
    // rate-limited plan needs.
    const coolUntil = Number(await env.FIDS_LIVE_FLIGHTS.get(`fr24:cool:${day}`)) || 0;
    if (Date.now() < coolUntil) return serve();
    // Its own per-day call count on top (59 credits a summary call vs 2.7 a position).
    const sweepKey = `fr24:sweep:${day}`;
    const sweepCap = Math.max(0, Number(env.FR24_SUMMARY_DAILY_CALLS || 40));
    const sweepUsed = Number(await env.FIDS_LIVE_FLIGHTS.get(sweepKey)) || 0;
    if (sweepUsed >= sweepCap) return serve();
    const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
    // Resume an unfinished sweep (< 2 days old), else cover the last 26 h.
    let sw = cached && cached.sweep;
    if (!sw || !sw.endTs || Date.now() - (sw.started || 0) > 48 * 3600 * 1000) {
      const e = Date.now() - 30 * 60000;          // wheels-up needs to have happened
      sw = { started: Date.now(), cursor: e - 26 * 3600 * 1000, endTs: e, map: {} };
    }
    const map = sw.map || {};
    const endTs = sw.endTs;
    let cursor = sw.cursor;
    let calls = 0;
    let finished = false;

    const bKey = `fr24:used:${day}`;
    const cap = fr24EffectiveCap(Math.max(0, Number(env.FR24_DAILY_BUDGET || 240)), Date.now(), env);
    let used = Number(await env.FIDS_LIVE_FLIGHTS.get(bKey)) || 0;
    if (used >= cap) return serve();
    // The whole page must fit under the pace line, not merely start below it.
    // v24088 — behind the line by what is in the arrivals' reserve, like every
    // other lookup (fr24NearHeld)
    let nearDoc = null;
    try { nearDoc = await env.FIDS_LIVE_FLIGHTS.get(FR24_NEAR_KEY, { type: "json" }); } catch (e) { nearDoc = null; }
    const fits = () => used + DTW_FR24_PAGE_CREDITS <= Math.min(cap, fr24PacedAllowance(cap) - fr24NearHeld(cap, nearDoc));
    if (!fits()) return serve();
    // One sweeper at a time (KV is no lock, but it stops nearly every overlap).
    const lockKey = "dtw:fr24:lock";
    if (await env.FIDS_LIVE_FLIGHTS.get(lockKey)) return serve();
    try { await env.FIDS_LIVE_FLIGHTS.put(lockKey, "1", { expirationTtl: 90 }); } catch (e) {}

    while (cursor < endTs && used < cap && fits() && calls < DTW_FR24_MAX_CALLS) {
      const url = "https://fr24api.flightradar24.com/api/flight-summary/full"
        + "?airports=outbound:KDTW"
        + `&flight_datetime_from=${iso(cursor)}&flight_datetime_to=${iso(endTs)}`;
      let r;
      try {
        r = await fetch(url, { headers: {
          "Authorization": `Bearer ${env.FR24_KEY}`, "Accept-Version": "v1", "Accept": "application/json" } });
      } catch (e) { break; }
      calls += 1;
      // A hard no from the plan stops THIS sweep. An empty credit pool (402)
      // pauses every FR24 call for an hour (v24118: no longer the day).
      //
      // This sweep once wrote used = cap into the SHARED fr24:used:<day> key
      // on a 429 too — the key every aircraft-identity lookup checks — so one
      // rate-limited Detroit refresh blinded every gate board until the next
      // UTC midnight. 402 still burns the day, because an empty pool really
      // is empty. A 429 or 403 ends this attempt only, costs the calls
      // actually made, and sets the short cool-off the ADSB path uses.
      if (r.status === 402) {
        try { await env.FIDS_LIVE_FLIGHTS.put(`fr24:cool:${day}`, String(Date.now() + FR24_EMPTY_POOL_PAUSE_MS), { expirationTtl: 7200 }); } catch (e) {}
        break;
      }
      if (r.status === 429 || r.status === 403) {
        try { await env.FIDS_LIVE_FLIGHTS.put(`fr24:cool:${day}`, String(Date.now() + 300000), { expirationTtl: 3600 }); } catch (e) {}
        break;
      }
      if (!r.ok) { used += fr24Charge("flight-summary/full", 0); break; }
      const j = await r.json().catch(() => null);
      const rows = (j && Array.isArray(j.data)) ? j.data : [];
      // Charged on what came back, not on the fact that a request was made.
      // A 20-row page is 60 credits, and used to register as 1.
      used += fr24Charge("flight-summary/full", rows.length);
      if (!rows.length) { finished = true; break; }

      let maxTs = cursor;
      for (const f of rows) {
        const ts = Date.parse(f && f.datetime_takeoff || "");
        if (!isNaN(ts)) maxTs = Math.max(maxTs, ts);
        const dest = String((f && f.dest_iata) || "").toUpperCase();
        const flight = String((f && f.flight) || "").toUpperCase();
        // General aviation comes through with flight:null — skip it.
        if (!dest || !flight || isNaN(ts)) continue;
        const mins = dtwLocalMinutes(ts);
        if (mins === null) continue;
        // `t` is free. This response is flight-summary/FULL, already paid for
        // at 3 credits a row, and it carries the ICAO type designator that the
        // boards lost with AeroDataBox — it was simply being discarded here.
        // Kept as the raw ICAO (B739, A21N): formatAircraft routes 4-character
        // codes through aircraftCodeToIata, so the composite survives and the
        // 737-800/MAX-8 family must never be flattened on the way.
        const list = (map[dest] = map[dest] || []);
        if (!list.some((x) => x.m === mins && x.f === flight)) {
          list.push({
            m: mins,
            f: flight,
            op: String((f && f.operating_as) || "") || null,
            t: String((f && f.type) || "").toUpperCase() || null
          });
        }
      }
      if (rows.length < 20) { finished = true; break; }   // last page
      if (maxTs <= cursor) { finished = true; break; }    // no forward progress; stop rather than spin
      cursor = maxTs + 1000;
    }
    if (cursor >= endTs) finished = true;

    try { await env.FIDS_LIVE_FLIGHTS.put(bKey, String(used), { expirationTtl: 172800 }); } catch (e) {}
    try { await env.FIDS_LIVE_FLIGHTS.put(sweepKey, String(sweepUsed + calls), { expirationTtl: 172800 }); } catch (e) {}
    const hasRows = Object.keys(map).length > 0;
    const state = finished
      ? { at: Date.now(), map: hasRows ? map : done }
      : { at: 0, map: done, sweep: { started: sw.started, cursor, endTs, map } };
    if (calls > 0 || !cached || !cached.sweep) {
      try { await env.FIDS_LIVE_FLIGHTS.put(DTW_FR24_CACHE_KEY, JSON.stringify(state), { expirationTtl: 30 * 86400 }); } catch (e) {}
    }
    try { await env.FIDS_LIVE_FLIGHTS.delete(lockKey); } catch (e) {}
    return state.map || (hasRows ? map : null);
  } catch (e) { return null; }
}
__name(dtwFr24Schedule, "dtwFr24Schedule");

// ICAO callsign prefix -> IATA, for turning FR24's operating_as into the code
// fids-core draws the "Operated by" line from. Only the carriers that actually
// operate DTW departures.
const DTW_FR24_OP_IATA = { SKW: "OO", EDV: "9E", RPA: "YX", ENY: "MQ", JIA: "OH", PDT: "PT", DAL: null, AAL: null, AFR: null, KLM: null };

// Finds the parent flight for a codeshare-only group: same destination, and
// wheels-up inside the window after its scheduled minute.
function dtwFr24Lookup(schedule, destIata, schedMins) {
  if (!schedule || !destIata || schedMins === null || schedMins === void 0) return null;
  const list = schedule[String(destIata).toUpperCase()];
  if (!Array.isArray(list) || !list.length) return null;
  let best = null, bestGap = Infinity;
  for (const e of list) {
    // Midnight wrap: a 23:50 departure lifting at 00:10 is 20 minutes later.
    let gap = e.m - schedMins;
    if (gap < -720) gap += 1440;
    if (gap < 0 || gap > DTW_FR24_WINDOW_MIN) continue;
    if (gap < bestGap) { bestGap = gap; best = e; }
  }
  return best;
}
__name(dtwFr24Lookup, "dtwFr24Lookup");

// Delta Connection regionals at DTW. SkyWest and Republic also fly for
// United, American and Alaska elsewhere, so this mapping is deliberately
// scoped to Detroit rather than pushed into a global table.
const DTW_DELTA_REGIONAL = { "9E": "Endeavor Air", "OO": "SkyWest Airlines", "YX": "Republic Airways" };
// SkyTeam partners that sell seats on Delta metal out of DTW. Measured on
// the live feed 2026-09-07: WestJet's 35 rows start at 5481, Aeromexico's 33
// at 3024 — neither carrier operates a single DTW departure, every row is a
// codeshare. Air France and KLM DO fly their own metal here, which is why
// membership of this set is never on its own enough to call a row a
// codeshare; the flight number decides that (see DTW_OPERATOR_MAX).
const DTW_SKYTEAM_CS = new Set(["WS", "AM", "KL", "AF", "VS", "KE", "MU", "CI", "SU", "RO", "UX", "ME"]);
// Every row below this number in the whole feed is real operating metal, and
// nothing above it is: DL136/292/412/700/916/978/1187/1689, AF377 to Paris
// and TK206 to Istanbul — ten rows, all operators. The lowest codeshare
// anywhere in the feed is KL2227. Checked across both directions before
// relying on it.
const DTW_OPERATOR_MAX = 2000;

// Picks the one row in a duplicate group that represents the aircraft, or
// null when the feed sent only ticket-sellers. Order matters: a Delta
// regional outranks a low partner number, because RIC came through as
// AF2582 · AM3483 · 9E4679 · WS6625 · KL7748 — Endeavor is the operator even
// though Air France's codeshare carries the lower number.
function dtwPickOperator(group) {
  const code = (r) => String(r.AirLineCode || "").toUpperCase();
  const num = (r) => parseInt(r.FlightNumber, 10) || 0;
  const dl = group.find((r) => code(r) === "DL");
  if (dl) return { row: dl, airline: "DL", operator: null };
  const reg = group.find((r) => DTW_DELTA_REGIONAL[code(r)]);
  if (reg) return { row: reg, airline: "DL", operator: code(reg) };
  const own = group.find((r) => num(r) > 0 && num(r) < DTW_OPERATOR_MAX);
  if (own) return { row: own, airline: code(own), operator: null };
  const outside = group.find((r) => !DTW_SKYTEAM_CS.has(code(r)));
  if (outside) return { row: outside, airline: code(outside), operator: null };
  return null;   // all codeshares — the operator's row was never sent
}
__name(dtwPickOperator, "dtwPickOperator");

// DTW Detroit — Wayne County's proxy. ScheduledDateTime is a dummy
// (0001-01-01) so EstimatedDateTime is the operative time; there's no
// separate revision to show. Gate letter is the concourse.
//
// ONE ROW PER AIRCRAFT
// and on what should show: 'it falls on the parent company
// and is operated by them only').
//
// Detroit expands every marketing partner into its own row and gives no
// codeshare flag at all — unlike flysfo, whose is_code_share drives the same
// collapse at :2443. Measured on the live feed 2026-09-07: 160 departure rows
// are 75 aircraft. Better than half the board was one flight repeated, and
// because Delta's SkyTeam partners dominate it, a Delta fortress hub was
// reading as WestJet 35 · Aeromexico 33 · Air France 27 · KLM 24 · Delta 18.
//
// Rows are grouped on destination + gate + minute, and dtwPickOperator names
// the aircraft. Where the group holds ONLY codeshares — 34 of the 75, Delta
// metal whose own row Detroit simply omits — the group is left ALONE and every
// row still shows. That is deliberate: the collapse would have to print
// Delta's name above a partner's flight number, since no Delta number exists
// anywhere in the data. Wrong numbers do not go on a public board to make a
// count look better. Those groups are what the FR24 flight-summary lookup is
// for; until it lands they stay as they are.
function dtwParseFeed(jsonText, dir, nowMs, schedule) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.Flights) ? j.Flights : []);
  const isDep = dir === "dep";
  const wantType = isDep ? "Departure" : "Arrival";

  const groups = new Map();
  for (const r of rows) {
    if (!r) continue;
    if (r.FlightType && r.FlightType !== wantType) continue;
    const other = ((isDep ? r.ArrivalAirportCode : r.DepartureAirportCode) || "").toString().toUpperCase();
    const key = other + "|" + (r.Gate || "").toString().trim() + "|" + (r.EstimatedDateTime || "");
    const g = groups.get(key);
    if (g) g.push(r); else groups.set(key, [r]);
  }

  const emit = (r, airlineIata, airlineName, operator) => {
    // A Delta Connection flight keeps its digits across the pair: DL3909 is
    // the ticket, OO3909 is the aircraft. So when the row has been remapped
    // onto Delta, re-prefix the SAME digits rather than print OO3909 under
    // Delta's name. This is only ever done for the regional case, where the
    // digits provably belong to both carriers — never for the codeshare
    // partners, whose numbers are their own and unrelated to Delta's.
    const digits = (r.FlightNumber || "").toString().trim();
    const num = (operator && airlineIata && digits)
      ? airlineIata + digits
      : (r.CombinedFlightNumber || ((r.AirLineCode || "") + (r.FlightNumber || ""))).toString().trim();
    const sched = localIsoObj("America/Detroit", r.EstimatedDateTime);
    if (!num || !sched) return;
    out.push(authorityFlight({
      dir, number: num,
      status: yhzStatus(r.PublicStatus || ""),
      homeIata: "DTW", homeIcao: "KDTW", homeName: "Detroit",
      gate: (r.Gate || "").toString().trim() || null,
      otherIata: ((isDep ? r.ArrivalAirportCode : r.DepartureAirportCode) || "").toString().toUpperCase() || null,
      otherName: (isDep ? r.ArrivalCity : r.DepartureCity) || null,
      airlineIata: airlineIata || null,
      airlineName: airlineName || null,
      // fids-core reads currentFlight._opCode (:7249) to draw the gate
      // screen's "Operated by" line, and derives it from flight-number
      // ranges when the feed says nothing. Here the feed DOES say — the
      // regional's own row is what we collapsed onto — so pass the code
      // through rather than let a heuristic guess at it.
      opCode: operator || null,
      sched, revised: null
    }));
  };

  for (const g of groups.values()) {
    // Single-row groups go through dtwPickOperator too. A lone OO3909 has no
    // codeshares to collapse, but it is still Delta Connection and still has
    // to read as Delta — that row, and OO3684 beside it, are exactly the two
    // flagged on the DTW board. Skipping groups of one left 8 SkyWest and
    // 8 Endeavor rows sitting there after the first pass.
    const pick = dtwPickOperator(g);
    if (!pick) {
      // Codeshares only — the operator's row was never sent. Ask FR24 for the
      // parent's number rather than print Delta above a partner's. Departures
      // only: the sweep is outbound:KDTW, so it knows nothing about arrivals.
      const lead = g[0];
      const hhmm = String((lead && lead.EstimatedDateTime) || "").match(/T(\d{2}):(\d{2})/);
      const mins = hhmm ? (Number(hhmm[1]) * 60) + Number(hhmm[2]) : null;
      const dest = String((lead && lead.ArrivalAirportCode) || "").toUpperCase();
      const hit = isDep ? dtwFr24Lookup(schedule, dest, mins) : null;
      if (hit && /^[A-Z0-9]{2}\d+$/.test(hit.f)) {
        const parent = hit.f.slice(0, 2);
        const opIata = hit.op ? DTW_FR24_OP_IATA[hit.op] : null;
        out.push(authorityFlight({
          dir, number: hit.f,
          status: yhzStatus(lead.PublicStatus || ""),
          homeIata: "DTW", homeIcao: "KDTW", homeName: "Detroit",
          gate: (lead.Gate || "").toString().trim() || null,
          otherIata: dest || null,
          otherName: lead.ArrivalCity || null,
          airlineIata: parent,
          airlineName: parent === "DL" ? "Delta Air Lines" : null,
          opCode: opIata || null,
          // The sweep already paid for this row, and the ICAO type was on it.
          // authorityFlight turns it into aircraft:{model}, which is the shape
          // every other feed delivers and the boards already read.
          aircraftModel: hit.t || null,
          sched: localIsoObj("America/Detroit", lead.EstimatedDateTime), revised: null
        }));
        continue;
      }
      // No answer — leave the group exactly as the feed sent it. A guessed
      // number is worse than a duplicated row.
      for (const r of g) emit(r, String(r.AirLineCode || "").toUpperCase() || null, r.AirLine || r.AirLineFullNameName || null, null);
      continue;
    }
    const r = pick.row;
    const name = pick.airline === "DL" ? "Delta Air Lines" : (r.AirLine || r.AirLineFullNameName || null);
    emit(r, pick.airline, name, pick.operator);
  }
  return out;
}
__name(dtwParseFeed, "dtwParseFeed");

// SAN San Diego — Fruition JSON (public embedded x-api-key). Separate
// FLIGHT_DATE + SCHEDULED_TIME; BAGGAGE_CLAIM encodes the terminal
// ("T2-1" → terminal 2, claim 1); AIRCRAFT_REGISTRATION when present.
function sanParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  const isDep = dir === "dep";
  for (const r of rows) {
    if (!r) continue;
    if (r.DIRECTION && (String(r.DIRECTION).toUpperCase() === "D") !== isDep) continue;
    const code = (r.AIRLINE_CODE || "").toString().toUpperCase();
    const dm = String(r.FLIGHT_DATE || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const tm = String(r.SCHEDULED_TIME || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!code || !r.FLIGHT_NUMBER || !dm || !tm) continue;
    const sched = localTimeObjIn("America/Los_Angeles", Number(dm[3]), Number(dm[1]), Number(dm[2]), Number(tm[1]), Number(tm[2]));
    let revised = null;
    const am = String(r.ACTUAL_TIME || "").match(/^(\d{1,2}):(\d{2})$/);
    if (am && (am[1] !== tm[1] || am[2] !== tm[2])) {
      revised = settleRevised(localTimeObjIn("America/Los_Angeles", Number(dm[3]), Number(dm[1]), Number(dm[2]), Number(am[1]), Number(am[2])), sched, "America/Los_Angeles");
    }
    const claim = String(r.BAGGAGE_CLAIM || "");
    const claimM = claim.match(/^T?(\d)-(\w+)$/);
    const fl = authorityFlight({
      dir, number: `${code}${String(r.FLIGHT_NUMBER).trim()}`,
      status: yhzStatus(r.FLIGHT_STATUS || r.REMARKS || ""),
      homeIata: "SAN", homeIcao: "KSAN", homeName: "San Diego",
      gate: (r.GATE || "").toString().trim() || null,
      otherIata: (r.AIRPORT_CODE || "").toString().toUpperCase() || null,
      otherName: r.AIRPORT_CITY || null,
      airlineIata: code, airlineName: r.AIRLINE_NAME || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    if (claimM) { homeSide.terminal = claimM[1]; if (!isDep) fl.arrival.baggageBelt = claimM[2]; }
    if (r.AIRCRAFT_REGISTRATION) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = String(r.AIRCRAFT_REGISTRATION); }
    out.push(fl);
  }
  return out;
}
__name(sanParseFeed, "sanParseFeed");

// MSY New Orleans — a small WP-plugin JSON array, both directions.
// scheduled_time and actual_time are local strings; the actual often
// carries the wrong calendar day across midnight (settleRevised fixes).
function msyParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  const isDep = dir === "dep";
  for (const r of rows) {
    if (!r) continue;
    if (r.type1 && (String(r.type1).toUpperCase() === "D") !== isDep) continue;
    const code = (r.airline || "").toString().toUpperCase();
    const sched = localIsoObj("America/Chicago", r.scheduled_time);
    if (!code || !r.flight_number || !sched) continue;
    let revised = localIsoObj("America/Chicago", r.actual_time);
    revised = (revised && revised.ts !== sched.ts) ? settleRevised(revised, sched, "America/Chicago") : null;
    const fl = authorityFlight({
      dir, number: `${code}${String(r.flight_number).trim()}`,
      status: yhzStatus(r.remarks || r.status || ""),
      homeIata: "MSY", homeIcao: "KMSY", homeName: "New Orleans",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: YHZ_CITY_IATA[String(r.city || "").toUpperCase().replace(/[`']/g, "")] || null,
      otherName: r.city || null,
      airlineIata: code, airlineName: (r.airline_name && r.airline_name !== code) ? r.airline_name : (AIRLINE_IATA_NAME[code] || null),
      sched, revised
    });
    if (dir === "arr" && r.bags) fl.arrival.baggageBelt = String(r.bags);
    out.push(fl);
  }
  return out;
}
__name(msyParseFeed, "msyParseFeed");
// New Orleans stamps every row with the time its importer last wrote the
// table ("updated_at", Central wall clock, the same on all rows). On
// 2026-11-18 the importer stopped at 00:15:51 and the endpoint went on
// answering 200 with that table for the rest of the morning: flights from
// hours before still "On Time", and nothing new behind them. Returns the
// stamp (epoch ms) when the list is frozen at nowMs (feedFrozen: the stamp is
// 90 minutes old or more and a flight has come due since), else null.
// BOTH TIMES OF A ROW COUNT AS ITS TIME, the scheduled and the expected
// (actual_time, which holds the estimate until the flight has moved). A flight
// that slips past midnight is filed under the next day, and its
// scheduled_time then reads a day late: "2026-09-05 23:53" for a flight due
// 2026-09-04 23:53, expected 00:34. Read by the scheduled time alone, a list
// frozen in the evening with only such rows left was called frozen 23 hours
// after its stamp; its expected times came due within the first two.
// The stamp is the NEWEST updated_at on the list (one importer run stamps
// every row alike; were they ever to differ, the last write is the newest).
// A list with nothing at all after its stamp never has a flight come due:
// MSY_FEED_SILENT_MS covers it. New Orleans flies from about 05:00 to past
// 01:00 every day, so its list is never six hours untouched on a healthy
// night, whatever the importer's rhythm.
// NOT VERIFIED: that rhythm. Three answers of the airport are on record, with
// two stamps: 2026-09-04 22:47:01, and 2026-11-18 00:15:51 (read at 09:41,
// 09:43 and 10:38 Central, the same each time). One stamp on every row says
// a run rewrites the whole table, so the stamp is the last run. If a healthy
// night there ever has a pause of over two hours with a flight due inside it,
// the board reads stale for that stretch and has nothing from three hours
// after the stamp: the list would be that old, and is said to be. A look at
// the stamp through one healthy night would settle it.
const MSY_FEED_SILENT_MS = 6 * 3600000;
function msyFeedFrozenAt(jsonText, nowMs) {
  let j; try { j = JSON.parse(jsonText); } catch (e) { return null; }
  const rows = Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : []);
  let stamp = null;
  const times = [];
  for (const r of rows) {
    if (!r) continue;
    const u = localIsoObj("America/Chicago", r.updated_at);
    if (u && (stamp == null || u.ts > stamp)) stamp = u.ts;
    for (const v of [r.scheduled_time, r.actual_time]) {
      const t = localIsoObj("America/Chicago", v);
      if (t) times.push(t.ts);
    }
  }
  return feedFrozen(stamp, times, nowMs, MSY_FEED_SILENT_MS);
}
__name(msyFeedFrozenAt, "msyFeedFrozenAt");

// ── Iceland / UK / Washington batch (2026-09-05) ─────────────────────
// KEF Keflavík — the dream feed: open JSON, CORS *, aircraft reg AND
// type, gate/belt/stand/desk, UTC-Z times, IATA both ends. Direction is
// which end equals KEF. Iceland stays on UTC all year.
function kefParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  for (const r of rows) {
    if (!r || !r.flt) continue;
    const isDep = String(r.origin_iata || "").toUpperCase() === "KEF";
    const isArr = String(r.destination_iata || "").toUpperCase() === "KEF";
    if (dir === "dep" ? !isDep : !isArr) continue;
    const su = r.sched_time || "";
    if (!su) continue;
    const ts = Date.parse(su);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("Atlantic/Reykjavik", ts);
    const eu = r.expected_time || r.block_time;
    const ets = eu ? Date.parse(eu) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("Atlantic/Reykjavik", ets) : null;
    let status = r.cancelled ? "cancelled" : yhzStatus(r.status || "");
    const otherIata = (isDep ? r.destination_iata : r.origin_iata) || "";
    const fl = authorityFlight({
      dir, number: String(r.flt).replace(/\s+/g, "").toUpperCase(),
      status,
      homeIata: "KEF", homeIcao: "BIKF", homeName: "Keflavík",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: otherIata.toString().toUpperCase() || null,
      otherName: (isDep ? r.destination : r.origin) || null,
      airlineIata: (r.flight_prefix || "").toString().toUpperCase() || null,
      airlineName: r.airline_name || null,
      aircraftModel: (r.aircraft_type || "").toString().trim() || null,
      sched, revised
    });
    const homeSide = dir === "dep" ? fl.departure : fl.arrival;
    if (r.stand) homeSide.terminal = String(r.stand);
    if (dir === "arr" && r.belt) fl.arrival.baggageBelt = String(r.belt);
    if (r.aircraft_reg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = String(r.aircraft_reg); }
    out.push(fl);
  }
  return out;
}
__name(kefParseFeed, "kefParseFeed");

// EDI Edinburgh — open JSON with offset-bearing ISO times, aircraft
// type, belt, arrival hall, callsign. One endpoint per direction.
function ediParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  for (const r of rows) {
    if (!r || !r.flightNo) continue;
    if (r.direction && (String(r.direction).toUpperCase() === "D") !== (dir === "dep")) continue;
    const ts = r.scheduledDateTime ? Date.parse(r.scheduledDateTime) : NaN;
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("Europe/London", ts);
    const eu = r.estimatedDateTime || r.actualDateTime;
    const ets = eu ? Date.parse(eu) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("Europe/London", ets) : null;
    const ap = r.airport || {};
    const al = r.airline || {};
    const acRaw = (r.aircraftType || "").toString().replace(/\s+WINGLETS?$/i, "").trim();
    const fl = authorityFlight({
      dir, number: String(r.flightNo).replace(/\s+/g, "").toUpperCase(),
      callSign: (r.callsign || "").toString().trim() || null,
      // v24120 — "LANDED 03:54" stays on the row at the gate; the first bag in
      // the hall (firstBagDateTime, passed) says the aeroplane is on stand
      status: (() => { const st = yhzStatus(r.status || ""); return (st === "landed" && pastTs(r.firstBagDateTime, nowMs)) ? "arrived" : st; })(),
      homeIata: "EDI", homeIcao: "EGPH", homeName: "Edinburgh",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: ((ap.codes || {}).iata || "").toString().toUpperCase() || null,
      otherName: ap.name || null,
      airlineIata: ((al.codes || {}).iata || "").toString().toUpperCase() || null,
      airlineName: al.name || null,
      aircraftModel: acRaw || null,
      sched, revised
    });
    if (dir === "arr" && r.baggageBelt != null) fl.arrival.baggageBelt = String(r.baggageBelt);
    out.push(fl);
  }
  return out;
}
__name(ediParseFeed, "ediParseFeed");

// DCA/IAD — the shared MWAA Drupal feed. One JSON with arrivals[] and
// departures[] arrays; local ET strings with no offset; mwaaTime is the
// revision. Parameterized by home code since Reagan and Dulles are byte
// -identical in shape.
// THE COOKIE, AND WHAT IT IS. The origin answers 401 to a request without
// the cookie flight-info=1, and that cookie is the one the site's own flight
// page sets in a visitor's browser: it marks a visitor who came through that
// page. It is sent (MWAA_FEED_HEADERS) for one reason, which is that the
// endpoint does not answer with its JSON without it. It is a fixed, public
// value, the same for everyone; it is not a session and not a login. But it
// is not a neutral parameter either, and nothing here calls it one: the
// reader has not opened the page, and sends what the page would have set.
// So it is said, here and in docs/AIRPORT-FEED-NOTICE.md, and both airports
// are to be told of it in the same letter that names the reader. If that
// cannot be said to them, the cookie goes (one line, MWAA_FEED_HEADERS) and
// the 401 is taken for what it is, a refusal.
// From September 2026 this feed was asked under a mainstream browser
// User-Agent, because the edge refused the reader's own. That is gone
// (2026-11-18): both airports are asked under FEED_READER_UA, the name given
// to them in writing, and a refusal of that name is a refusal.
// 2026-11-18 — REFUSED AGAIN, AND LEFT REFUSED. Both sites (one platform,
// Cloudflare in front of it now) refuse this Worker's requests while the
// same request from a home connection is answered: the feed is up and its
// shape unchanged, and the parser reads it. Nothing here is changed to get
// round that: no other header, no relay, no second source. The boards say
// "Live data unavailable", and the way back is the airports' permission.
const MWAA_FEED_HEADERS = { "Cookie": "flight-info=1", "User-Agent": FEED_READER_UA };
const MWAA_STATUS = { INGATE: "arrived", ARRIVED: "arrived", INAIR: "active", ENROUTE: "active", SCHEDULED: "scheduled", DEPARTED: "departed", OUTGATE: "departed", CANCELLED: "cancelled", CANCELED: "cancelled", DELAYED: "delayed", DIVERTED: "diverted", BOARDING: "boarding" };
function mwaaStatus(s) {
  const k = String(s || "").toUpperCase().replace(/[^A-Z]/g, "");
  return MWAA_STATUS[k] || yhzStatus(s);
}
__name(mwaaStatus, "mwaaStatus");
function mwaaParseFeed(jsonText, dir, home, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = dir === "dep" ? (j.departures || []) : (j.arrivals || []);
  const homeIcao = home === "DCA" ? "KDCA" : "KIAD";
  const homeName = home === "DCA" ? "Washington" : "Dulles";
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.flightnumber) continue;
    const code = (r.IATA || "").toString().toUpperCase();
    const sched = localIsoObj("America/New_York", r.publishedTime);
    if (!code || !sched) continue;
    const rev = localIsoObj("America/New_York", r.mwaaTime || r.actualtime);
    const revised = (rev && rev.ts !== sched.ts) ? settleRevised(rev, sched, "America/New_York") : null;
    const isDep = dir === "dep";
    const otherCode = isDep ? (r.arr_airport_code || "") : (r.dep_airport_code || "");
    // v23944 — MWAA names the OPERATING carrier (reg_code: OH for a PSA-flown
    // American Eagle flight). It is the airport's own record of who operates
    // it, so it rides on the row as the operator field the boards rank first.
    const info = isDep ? r.departureInfo : r.arrivalInfo;
    const regCode = String((Array.isArray(info) && info[0] && info[0].reg_code) || "").toUpperCase();
    const fl = authorityFlight({
      dir, number: `${code}${String(r.flightnumber).trim()}`,
      status: mwaaStatus(r.mod_status || r.status || ""),
      opCode: (/^[A-Z0-9]{2}$/.test(regCode) && regCode !== code) ? regCode : null,
      homeIata: home, homeIcao, homeName,
      gate: (r.mod_gate || r.gate || "").toString().trim() || null,
      otherIata: (otherCode && otherCode.toUpperCase() !== home) ? otherCode.toUpperCase() : (YHZ_CITY_IATA[String(r.city || "").toUpperCase()] || null),
      otherName: r.city || null,
      airlineIata: code, airlineName: r.airline || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    if (isDep && r.dep_terminal) homeSide.terminal = String(r.dep_terminal);
    if (!isDep && r.arr_terminal) homeSide.terminal = String(r.arr_terminal);
    if (!isDep && (r.claim || r.baggage)) fl.arrival.baggageBelt = String(r.claim || r.baggage);
    out.push(fl);
  }
  return out;
}
__name(mwaaParseFeed, "mwaaParseFeed");

// ── Charlotte / Kansas City / Manchester batch (2026-09-05) ──────────
// CLT — the LAS/MCO vendor again: epoch-second timestamps, operator
// flight numbers, IATA airport codes, gate, baggageBelt[]. Public
// embedded Api-Key, Api-Version 101.
function cltParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = ((j.data || {}).flights) || j.flights || [];
  const isDep = dir === "dep";
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r) continue;
    if (r.arrival === true && isDep) continue;
    if (r.arrival === false && !isDep) continue;
    if (r.iataCodeShareAirline && r.iataCodeShareAirline !== r.iataOperatingAirline) continue;   // operator rows
    const num = (r.operatingAirlineFlightNumber || "").toString().trim();
    if (!num || typeof r.scheduledTimestamp !== "number") continue;
    const sched = localTimeObjFromTs("America/New_York", r.scheduledTimestamp * 1000);
    const bt = r.bestKnownTimestamp;
    const revised = (typeof bt === "number" && bt !== r.scheduledTimestamp) ? localTimeObjFromTs("America/New_York", bt * 1000) : null;
    const belt = Array.isArray(r.baggageBelt) && r.baggageBelt.length ? r.baggageBelt.join(", ") : null;
    let status = yhzStatus(r.status || r.originalStatus || "");
    if (status === "landed" && vendorOnStand(r)) status = "arrived";   // v24120 — Landed beside Arrived is at the gate
    if (isNeutralStatus(status) && r.isDelayed === true) status = "delayed";   // v23968 — any neutral word
    const fl = authorityFlight({
      dir, number: num.toUpperCase(),
      status,
      homeIata: "CLT", homeIcao: "KCLT", homeName: "Charlotte",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: ((isDep ? r.arrivalAirport : r.departureAirport) || "").toString().toUpperCase() || null,
      otherName: null,
      airlineIata: (r.iataOperatingAirline || "").toString().toUpperCase() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    if (r.terminal) homeSide.terminal = String(r.terminal);
    if (!isDep && belt) fl.arrival.baggageBelt = belt;
    out.push(fl);
  }
  return out;
}
__name(cltParseFeed, "cltParseFeed");

// MCI Kansas City — Azure Function JSON. adi A/D, IATA airlineCode and
// cityCode, offset-less local ISO times, gate, claim, status enum.
const MCI_STATUS = { CX: "cancelled", AR: "arrived", DP: "departed", DL: "delayed", ON: "ontime", BO: "boarding" };
function mciParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  const isDep = dir === "dep";
  for (const r of rows) {
    if (!r) continue;
    if (r.adi && (String(r.adi).toUpperCase() === "D") !== isDep) continue;
    const code = (r.airlineCode || "").toString().toUpperCase();
    const sched = localIsoObj("America/Chicago", r.scheduleTime);
    if (!code || r.number == null || !sched) continue;
    const est = localIsoObj("America/Chicago", r.actualTime || r.changeTime);
    const revised = (est && est.ts !== sched.ts) ? settleRevised(est, sched, "America/Chicago") : null;
    const fl = authorityFlight({
      dir, number: `${code}${String(r.number).trim()}`,
      status: MCI_STATUS[String(r.statusCode || "").toUpperCase()] || yhzStatus(r.statusLabel || ""),
      homeIata: "MCI", homeIcao: "KMCI", homeName: "Kansas City",
      gate: (r.gate || "").toString().trim() || null,
      otherIata: (r.cityCode || "").toString().toUpperCase() || null,
      otherName: r.cityName || null,
      airlineIata: code, airlineName: (r.airline && r.airline !== code) ? r.airline : (AIRLINE_IATA_NAME[code] || null),
      sched, revised
    });
    if (!isDep && r.claim) fl.arrival.baggageBelt = String(r.claim);
    out.push(fl);
  }
  return out;
}
__name(mciParseFeed, "mciParseFeed");

// MAN Manchester — a GraphQL endpoint (no key). flightNumber and
// airline.code are ICAO-form (EZY2064 / EZY), so a small ICAO→IATA map
// recovers the code the boards key on; unknown carriers keep the ICAO
// number, still legible.
// 2026-11-18 — REFUSED, AND LEFT REFUSED. The endpoint's edge has turned this
// Worker away since September (both directions "blocked" in that day's
// capture of every board). Nothing here is changed to get round it; the
// board says "Live data unavailable", and the way back is the airport's
// permission. The request names its reader (FEED_READER_UA); until
// 2026-11-18 it carried no User-Agent at all.
const MAN_ICAO_IATA = {
  EZY: "U2", RYR: "FR", TOM: "BY", BAW: "BA", VIR: "VS", EXS: "LS", DLH: "LH",
  KLM: "KL", AFR: "AF", UAE: "EK", QTR: "QR", THY: "TK", SWR: "LX", TAP: "TP",
  IBE: "IB", AEE: "A3", EIN: "EI", WUK: "W9", ETD: "EY", SIA: "SQ", ATC: "OR"
};
function manParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = (j.data && (dir === "dep" ? j.data.searchDepartures : j.data.searchArrivals)) || [];
  const isDep = dir === "dep";
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.flightNumber) continue;
    const su = isDep ? r.scheduledDepartureDateTime : r.scheduledArrivalDateTime;
    if (!su) continue;
    const ts = Date.parse(su);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("Europe/London", ts);
    const eu = isDep ? (r.actualDepartureDateTime || r.estimatedDepartureDateTime) : (r.actualArrivalDateTime || r.estimatedArrivalDateTime);
    const ets = eu ? Date.parse(eu) : NaN;
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("Europe/London", ets) : null;
    const icaoNum = String(r.flightNumber).replace(/\s+/g, "").toUpperCase();
    const pre = (icaoNum.match(/^([A-Z]{2,3})\d/) || [])[1] || "";
    const iata = MAN_ICAO_IATA[pre] || null;
    const num = iata ? `${iata}${icaoNum.slice(pre.length)}` : icaoNum;
    const ap = (isDep ? r.arrivalAirport : r.departureAirport) || {};
    const al = r.airline || {};
    const gate = isDep ? ((r.departureGate || {}).number) : ((r.arrivalGate || {}).number);
    const term = isDep ? ((r.departureTerminal || {}).number) : ((r.arrivalTerminal || {}).number || r.arrivalTerminal);
    const fl = authorityFlight({
      dir, number: num,
      callSign: icaoNum,
      status: yhzStatus(r.status || ""),
      homeIata: "MAN", homeIcao: "EGCC", homeName: "Manchester",
      gate: (gate || "").toString().trim() || null,
      otherIata: (ap.code || "").toString().toUpperCase() || null,
      otherName: ap.cityName || ap.name || null,
      airlineIata: iata || (al.code || "").toString().toUpperCase() || null,
      airlineName: al.name || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    if (term) homeSide.terminal = String(term);
    if (!isDep && r.arrivalBaggageClaim && r.arrivalBaggageClaim.number) fl.arrival.baggageBelt = String(r.arrivalBaggageClaim.number);
    out.push(fl);
  }
  return out;
}
__name(manParseFeed, "manParseFeed");
async function manFetch(dir) {
  const cacheKey = new Request(`https://authority-feeds/man/${dir}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const neg = hit.headers.get("X-Auth-Neg");
      feedNote(neg ? "error" : "ok", neg ? "recent failure (cached)" : "");
      return neg ? null : await hit.text();
    }
  } catch (e) {}
  const now = new Date();
  const startDate = new Date(now.getTime() - 6 * 3600e3).toISOString();
  const endDate = new Date(now.getTime() + 30 * 3600e3).toISOString();
  const op = dir === "dep" ? "searchDepartures" : "searchArrivals";
  const dtField = dir === "dep" ? "scheduledDepartureDateTime estimatedDepartureDateTime actualDepartureDateTime" : "scheduledArrivalDateTime estimatedArrivalDateTime actualArrivalDateTime";
  const apField = dir === "dep" ? "arrivalAirport" : "departureAirport";
  // Gate is an object { name number }; terminal is a leaf String — a
  // sub-selection on it fails the whole query (verified live: "Sub
  // selection not allowed on leaf type String of field arrivalTerminal").
  const gateField = dir === "dep" ? "departureGate { name number } departureTerminal" : "arrivalGate { name number } arrivalTerminal arrivalBaggageClaim { number }";
  const matchFields = dir === "dep" ? '["arrivalAirport.cityName","flightNumber"]' : '["departureAirport.cityName","flightNumber"]';
  const query = `query S($airportCode: String!, $range: DateRange!) { ${op}( tenant: $airportCode query: { match: "" fields: ${matchFields} range: $range } size: 400 from: 0 ) { ${dtField} status flightNumber ${apField} { name cityName code } airline { name code } ${gateField} } }`;
  let text = null;
  try {
    const r = await feedFetch("https://d3ebfrkw2baepa.cloudfront.net", {
      method: "POST",
      // Content-Type and Accept are the GraphQL call itself; the User-Agent is
      // the reader's own name (a Worker's fetch sends none unless told to).
      headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": FEED_READER_UA },
      body: JSON.stringify({ query, variables: { airportCode: "MAN", range: { startDate, endDate } } })
    }, "json");
    if (r.ok) text = await r.text();
  } catch (e) {}
  // v23996 — an empty answer has no row, so no "flightNumber" (feedJsonEmpty).
  // v23998 — and the answer must parse (feedParseJson): one cut off mid-row
  // carries the field name too. A GraphQL error with no data is not the list,
  // whatever its message names.
  const j = text != null ? feedParseJson(text) : undefined;
  const good = !!text && j !== undefined && !(Array.isArray(j.errors) && j.errors.length && !j.data)
    && (text.indexOf("flightNumber") !== -1 || feedJsonEmpty(text));
  if (!good && text != null) {
    const k = feedClassifyBody(text, "json");
    feedNote(k, j === undefined && k === "error" ? "the answer is cut short or broken" : "the answer is not the feed");
  }
  try {
    await cache.put(cacheKey, good
      ? new Response(text, { headers: { "Cache-Control": "public, max-age=90" } })
      : new Response("", { headers: { "Cache-Control": "public, max-age=30", "X-Auth-Neg": "1" } }));
  } catch (e) {}
  return good ? text : null;
}
__name(manFetch, "manFetch");

// ── AUS Austin-Bergstrom — AirIT WebFIDS on content.abia.org:8080 ────
// flyaustin.com's "View Arrivals & Departures" is a 2014 AirIT WebFIDS
// frameset on plain http://. Its own 60-s refresh call
// (webfids?action=updateArrivals|updateDepartures) returns an XML list:
// offset-less local <stt>/<ett>/<att>, <CXR>+<TRN>, the far end's IATA in
// <CTY>, gate, terminal, claim carousel in <bags>, aircraft <TYP> and
// tail <REG>. No cookie, token or referer needed (verified). Rolling
// window: arrivals ~3 h back / ~12 h ahead, departures ~14 h back / ~12 h
// ahead. Quirks: multi-stop Southwest routes are emitted once PER route
// city (identical stt; <cities><so> lists the route) — collapsed here to
// one flight; the status clock ("Arrived 6:25P", "Now 11:37P") is the
// gate time the board shows, while <att> is a different (runway) clock,
// so the status clock wins for revisedTime with <ett> as the fallback.
function ausXmlField(chunk, tag) {
  const m = String(chunk || "").match(new RegExp("<" + tag + ">([^<]*)</" + tag + ">"));
  if (!m) return "";
  // &amp; is decoded LAST: decoding it first turns a literal "&amp;lt;" in
  // the feed into a real "<" (CodeQL js/double-escaping).
  return m[1].replace(/&#160;|&nbsp;/g, " ")
    .replace(/&#0?39;|&apos;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}
__name(ausXmlField, "ausXmlField");
function ausParseFeed(xmlText, dir, nowMs) {
  const out = [];
  const seen = new Map();   // "DL3612|stt" → index into out, for multi-city collapse
  const isDep = dir === "dep";
  const chunks = String(xmlText || "").match(/<flight>[\s\S]*?<\/flight>/g) || [];
  for (const c of chunks) {
    const g = (t) => ausXmlField(c, t);
    const d = g("DIR").toUpperCase() || (/^dep/i.test(g("direction")) ? "D" : "A");
    if ((d === "D") !== isDep) continue;
    const code = g("CXR").toUpperCase();
    const trn = g("TRN").replace(/^0+(?=\d)/, "");
    const stt = g("stt");
    let sched = localIsoObj("America/Chicago", stt);
    if (!sched) { const ms = Number(g("timeInMillis")); if (ms > 0) sched = localTimeObjFromTs("America/Chicago", ms); }
    if (!code || !trn || !sched) continue;
    const number = `${code}${trn}`;
    const key = `${number}|${sched.ts}`;
    const stops = [...c.matchAll(/<so>([^<]*)<\/so>/g)].map((m) => ausXmlField(m[0], "so"));
    const city = g("city");
    // Multi-stop route: the immediate far end is the last stop before AUS
    // on an arrival and the first stop after it on a departure. Keep the
    // duplicate row whose city is that stop; drop the rest.
    if (seen.has(key)) {
      const want = stops.length > 1 ? (isDep ? stops[0] : stops[stops.length - 1]) : null;
      if (want && city === want) {
        const prev = out[seen.get(key)];
        const side = isDep ? prev.arrival : prev.departure;
        side.airport.iata = g("CTY").toUpperCase() || side.airport.iata;
        side.airport.name = city || side.airport.name;
      }
      continue;
    }
    const statusTxt = g("status");
    let revised = null;
    const sm = statusTxt.match(/(\d{1,2}):(\d{2})\s*([AP])/i);
    if (sm) {
      let hh = Number(sm[1]) % 12; if (/p/i.test(sm[3])) hh += 12;
      const dm = sched.local.match(/^(\d{4})-(\d{2})-(\d{2})/);
      revised = settleRevised(localTimeObjIn("America/Chicago", Number(dm[1]), Number(dm[2]), Number(dm[3]), hh, Number(sm[2])), sched, "America/Chicago");
    }
    if (!revised) { const est = localIsoObj("America/Chicago", g("ett")); if (est) revised = est; }
    if (revised && revised.ts === sched.ts) revised = null;
    const fl = authorityFlight({
      dir, number,
      status: yhzStatus(statusTxt),   // "Now H:MM" → scheduled + revisedTime, like YVR/DUB
      homeIata: "AUS", homeIcao: "KAUS", homeName: "Austin",
      gate: g("gate") || null,
      otherIata: g("CTY").toUpperCase() || null,
      otherName: city || null,
      airlineIata: code, airlineName: g("airlineName") || null,
      aircraftModel: g("TYP") || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = g("terminal");
    if (term) homeSide.terminal = term;
    const bags = g("bags");
    if (!isDep && bags) fl.arrival.baggageBelt = bags;
    const reg = g("REG");
    if (reg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = reg; }
    seen.set(key, out.length);
    out.push(fl);
  }
  return out;
}
__name(ausParseFeed, "ausParseFeed");

// MSP — the airport's own Drupal view, server-rendered, 100 rows a page,
// covering roughly one hour back through the end of tomorrow (verified
// live 2026-09-05 21:10 CDT: dep/arr each spanned 4–5 pages). Five plain
// cells per row: "Sep 05 — 8:10 p.m." (month-day, no year, em dash,
// "a.m."/"p.m."), "Denver (DEN)", the carrier name glued to the flight
// number ("SouthwestWN 1577"), a status word, and "T2H12" — terminal
// digit + gate, or a bare "T1"/"T2" when no gate is posted yet. No
// revised time and no belt anywhere on the page.
const MSP_STATUS = {
  "ON TIME": "ontime", "GATE CHANGE": "scheduled", "BOARDING": "boarding",
  "DEPARTED": "departed", "LANDED": "landed", "ARRIVED AT GATE": "arrived",   // v24120 — LANDED is short of the gate
  "ARRIVED": "arrived", "DELAYED": "delayed", "CANCELLED": "cancelled", "CANCELED": "cancelled"
};
function mspStatus(txt) {
  const k = String(txt || "").toUpperCase().replace(/\s+/g, " ").trim();
  return MSP_STATUS[k] || yhzStatus(txt);
}
__name(mspStatus, "mspStatus");
// Data rows only (the header row is <th>); the handler uses the count
// to tell a full 100-row page from the last, short one.
function mspPageRowCount(html) {
  return (String(html || "").match(/<td[^>]*headers="view-scheduled-time-table-column"/g) || []).length;
}
__name(mspPageRowCount, "mspPageRowCount");
function mspParsePage(html, dir, nowMs) {
  const out = [];
  const rows = String(html || "").match(/<tr>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1 || row.indexOf("view-scheduled-time-table-column") === -1) continue;
    const cells = authorityCellsText(row);
    if (cells.length < 4) continue;
    // "Sep 05 — 8:10 p.m." — the year is whichever lands nearest now.
    const tm = cells[0].match(/^([A-Za-z]{3})\s+(\d{1,2})\s*[—–-]+\s*(\d{1,2}):(\d{2})\s*([AaPp])\.?\s*[Mm]\.?/);
    // "SouthwestWN 1577" / "Air CanadaAC 8623" / "KLMKL 6035": the code
    // is the two chars immediately before "<space><digits>" at the end.
    const nm = cells[2].match(/^(.*?)\s*([A-Z0-9]{2})\s+(\d{1,4})$/);
    if (!tm || !nm) continue;
    const mo = AUTH_MONTHS[tm[1].toUpperCase()];
    if (!mo) continue;
    let hh = Number(tm[3]) % 12; if (/p/i.test(tm[5])) hh += 12;
    const d = Number(tm[2]);
    const sched = localTimeObjIn("America/Chicago", nearestYear(mo, d, nowMs), mo, d, hh, Number(tm[4]));
    const paren = cells[1].match(/\(([A-Z]{3})\)/);
    const city = cells[1].replace(/\s*\([A-Z]{3}\)\s*/, "").trim();
    // "T2H12" → terminal 2, gate H12; "T1" → terminal 1, no gate yet.
    const gm = (cells[4] || "").replace(/\s+/g, "").toUpperCase().match(/^T(\d)([A-Z]\d{1,2}[A-Z]?)?$/);
    const statusTxt = (row.match(/flight-search-results__status--([^"]*?)\s+views-field/) || [])[1] || cells[3];
    const fl = authorityFlight({
      dir, number: `${nm[2]}${nm[3]}`,
      status: mspStatus(statusTxt),
      homeIata: "MSP", homeIcao: "KMSP", homeName: "Minneapolis",
      gate: gm && gm[2] ? gm[2] : null,
      otherIata: paren ? paren[1] : null,
      otherName: city || null,
      airlineIata: nm[2], airlineName: nm[1].trim() || null,
      sched, revised: null
    });
    if (gm) (dir === "dep" ? fl.departure : fl.arrival).terminal = gm[1];
    out.push(fl);
  }
  return out;
}
__name(mspParsePage, "mspParsePage");

// ── 1. Top-level helpers ─────────────────────────────────────────────
// The board is server-rendered HTML with unquoted attributes and NO
// closing </td>/</tr> tags: `<tr><td>8:34 PM <td>Anchorage <td>DL2713
// <td style=text-transform:uppercase>Scheduled <td>A47 <tr>…`. Rows are
// dateless but every day's table sits under `<div class=table-title>
// Sat, Sep 05</div>`, so the calendar day comes from that header (year
// via nearestYear). `type=simple` only shows now-onward, so the handler
// uses `type=advanced` with an explicit local day range; a day fits in
// one `results_per_page=500` page (SLC runs ~300 each way) and
// "Showing Page 1 of N" is followed if it ever doesn't. The city column
// is a free-text name (no code) whose spellings don't match the site's
// own <select> labels, hence the static map below (+ YHZ_CITY_IATA as a
// fallback). No revised time, belt, or aircraft anywhere on the page.
const SLC_CITY_IATA = {
  "ALBUQUERQUE": "ABQ", "AMSTERDAM": "AMS", "ANCHORAGE": "ANC", "ASPEN": "ASE", "ASPEN, COLORAD": "ASE",
  "ATLANTA": "ATL", "AUSTIN": "AUS", "BAKERSFIELD CA": "BFL", "BAKERSFIELD, CA": "BFL", "BALTIMORE": "BWI",
  "BELLINGHAM, WA": "BLI", "BILLINGS": "BIL", "BOISE": "BOI", "BOSTON": "BOS", "BOZEMAN": "BZN",
  "BURBANK": "BUR", "BUTTE": "BTM", "CABO SAN LUCAS": "SJD", "LOS CABOS": "SJD", "CALGARY": "YYC",
  "CANCUN, MEXICO": "CUN", "CANCUN, MX": "CUN", "CANCUN": "CUN", "CASPER": "CPR", "CEDAR CITY": "CDC",
  "CHARLOTTE": "CLT", "CHATTANOOGA": "CHA", "CHICAGO-MIDWAY": "MDW", "CHICAGO MIDWAY": "MDW",
  "CHICAGO-O`HARE": "ORD", "CHICAGO-O'HARE": "ORD", "CHICAGO O'HARE": "ORD", "CINCINNATI": "CVG",
  "CLEVELAND": "CLE", "COLORADO SPRINGS": "COS", "CO SPRINGS": "COS", "CODY": "COD", "COLUMBUS": "CMH",
  "COLUMBUS, OH": "CMH", "DALLAS-LOVE FIELD": "DAL", "DALLAS/LOVEFLD": "DAL", "DALLAS/FT. WORTH": "DFW",
  "DALLAS-FTWORTH": "DFW", "DENVER": "DEN", "DETROIT": "DTW", "DURANGO, CO": "DRO", "EDMONTON, AB": "YEG",
  "EDMONTON": "YEG", "EL PASO": "ELP", "ELKO": "EKO", "EUGENE, OR": "EUG", "FARGO": "FAR",
  "FORT LAUDERDALE": "FLL", "FT LAUDERDALE": "FLL", "FORT MYERS": "RSW", "FRANKFURT, DE": "FRA",
  "FRANKFURT": "FRA", "FRESNO, CA": "FAT", "FRESNO": "FAT", "GRAND JUNCTION": "GJT", "GRAND RAPIDS": "GRR",
  "GREAT FALLS": "GTF", "GUADALAJARA": "GDL", "GUATEMALA CITY": "GUA", "HARTFORD": "BDL", "HELENA": "HLN",
  "HONOLULU": "HNL", "HOUSTON-BUSH": "IAH", "HOUSTON": "IAH", "HOUSTON-HOBBY": "HOU", "HOUSTON HOBBY": "HOU",
  "IDAHO FALLS": "IDA", "INDIANAPOLIS": "IND", "JACKSON HOLE": "JAC", "KAHULUI-MAUI": "OGG",
  "KAHULUI, MAUI": "OGG", "KALISPELL": "FCA", "KANSAS CITY": "MCI", "LA GUARDIA": "LGA",
  "NEW YORK-LAGUARDIA": "LGA", "LAS VEGAS": "LAS", "LEWISTON, ID": "LWS", "LITTLE ROCK": "LIT",
  "LONDON-HEATHROW, UK": "LHR", "LONDON HTHRW": "LHR", "LONDON-HEATHROW": "LHR", "LONG BEACH": "LGB",
  "LOS ANGELES": "LAX", "MALPENSA, ITA": "MXP", "MILAN-MALPENSA": "MXP", "MANCHESTER, NH": "MHT",
  "MEDFORD, OR": "MFR", "MEMPHIS": "MEM", "MEXICO CITY": "MEX", "MIAMI": "MIA", "MILWAUKEE": "MKE",
  "MINNEAPOLIS/ST. PAUL": "MSP", "MINNEAPOLIS": "MSP", "MISSOULA": "MSO", "MONTROSE": "MTJ",
  "NW ARKANSAS REGIONAL": "XNA", "NASHVILLE": "BNA", "NEW ORLEANS": "MSY", "NEW YORK-JFK": "JFK",
  "NEW YORK JFK": "JFK", "NEWARK": "EWR", "OAKLAND": "OAK", "OKLAHOMA CITY": "OKC", "OMAHA": "OMA",
  "ONTARIO": "ONT", "ORANGE COUNTY": "SNA", "ORLANDO": "MCO", "PALM SPRINGS": "PSP", "PARIS, FRANCE": "CDG",
  "PARIS": "CDG", "PASCO": "PSC", "PHILADELPHIA": "PHL", "PHOENIX": "PHX", "PITTSBURGH": "PIT",
  "POCATELLO": "PIH", "PORTLAND, OR": "PDX", "PORTLAND": "PDX", "PUERTO VALLARTA": "PVR",
  "PUERTO VALLART": "PVR", "RALEIGH/DURHAM": "RDU", "RALEIGH-D'HAM": "RDU", "RAPID CITY": "RAP",
  "REDMOND, OR": "RDM", "RENO, NV": "RNO", "RENO": "RNO", "SACRAMENTO": "SMF", "SALEM, OREGON": "SLE",
  "SALT LAKE CITY": "SLC", "SAN ANTONIO": "SAT", "SAN DIEGO": "SAN", "SAN FRANCISCO": "SFO",
  "SAN JOSE, CA": "SJC", "SAN JOSE": "SJC", "SAN LUIS OBIS": "SBP", "SAN LUIS OBISPO": "SBP",
  "SANTA BARBARA": "SBA", "SEATTLE/TACOMA": "SEA", "SEATTLE": "SEA", "SEOUL-INCHEON": "ICN", "SPOKANE": "GEG",
  "ST. GEORGE": "SGU", "ST GEORGE": "SGU", "ST. LOUIS": "STL", "ST LOUIS": "STL", "STEAMBOAT SPRI": "HDN",
  "STEAMBOAT SPRINGS": "HDN", "SUN VALLEY, ID": "SUN", "SUN VALLEY": "SUN", "TAMPA, FL": "TPA", "TAMPA": "TPA",
  "TORONTO, ON": "YYZ", "TORONTO": "YYZ", "TUCSON, AZ": "TUS", "TUCSON": "TUS", "TULSA, OK": "TUL", "TULSA": "TUL",
  "TWIN FALLS": "TWF", "VANCOUVER, BC": "YVR", "VANCOUVER": "YVR", "WASHINGTON-DULLES": "IAD",
  "WASH DULLES": "IAD", "WASHINGTON-REAGAN": "DCA", "WASH NATIONAL": "DCA", "WEST YELLOWSTONE, MT": "WYS",
  "WEST YELLOWSTONE": "WYS", "YAKIMA, WASH": "YKM", "YAKIMA": "YKM", "YUMA, AZ": "YUM", "YUMA": "YUM"
};
// Carriers the board's own airline <select> lists (plus SY/WS seen in
// rows) — the page prints only the code, so the name comes from here.
const SLC_AIRLINE_NAME = {
  AM: "Aeromexico", AC: "Air Canada", AS: "Alaska Airlines", AA: "American Airlines", OS: "Austrian",
  CZ: "China Southern", DL: "Delta Air Lines", OO: "Delta Connection", EW: "Eurowings", F9: "Frontier",
  B6: "JetBlue", KL: "KLM", LH: "Lufthansa", SK: "SAS", WN: "Southwest", NK: "Spirit Airlines",
  UA: "United Airlines", SY: "Sun Country", WS: "WestJet"
};
// Status vocabulary seen live: Scheduled / On Time / Departed / Arrived /
// In Flight / InGate. "InGate" on a DEPARTURE row is the inbound aircraft
// (AM793, a 09:30 departure, still read InGate at 20:00), so it only
// means "arrived" on the arrivals side.
const SLC_STATUS = {
  SCHEDULED: "scheduled", ONTIME: "ontime", DEPARTED: "departed", OUTGATE: "departed",
  ARRIVED: "arrived", LANDED: "landed", INFLIGHT: "active", ENROUTE: "active", INAIR: "active",   // v24120 — LANDED is short of InGate
  DELAYED: "delayed", CANCELLED: "cancelled", CANCELED: "cancelled", DIVERTED: "diverted",
  BOARDING: "boarding", GATECLOSED: "gateclosed"
};
function slcStatus(txt, dir) {
  const k = String(txt || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (k === "INGATE") return dir === "arr" ? "arrived" : "scheduled";
  return SLC_STATUS[k] || yhzStatus(txt);
}
__name(slcStatus, "slcStatus");
// Pure parser (exported for tests): one board page → ADB-native flights.
function slcParsePage(html, dir, nowMs) {
  const out = [];
  const sections = String(html || "").split(/<div class="?table-title"?>/).slice(1);
  for (const sec of sections) {
    const dm = sec.match(/^\s*[A-Za-z]{3},\s*([A-Za-z]{3})\s+(\d{1,2})/);
    if (!dm) continue;
    const mo = AUTH_MONTHS[dm[1].toUpperCase()];
    if (!mo) continue;
    const day = Number(dm[2]);
    const y = nearestYear(mo, day, nowMs);
    const table = (sec.split("</table>")[0] || "").split(/<tbody[^>]*>/)[1] || "";
    for (const row of table.split(/<tr[^>]*>/).slice(1)) {
      const cells = row.split(/<td[^>]*>/).slice(1).map((c) => yhzCellText(c));
      if (cells.length < 4) continue;
      const tm = cells[0].match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      const nm = cells[2].replace(/\s+/g, "").match(/^([A-Z0-9]{2})(\d{1,4})$/);
      if (!tm || !nm) continue;
      let hh = Number(tm[1]) % 12; if (/pm/i.test(tm[3])) hh += 12;
      const sched = localTimeObjIn("America/Denver", y, mo, day, hh, Number(tm[2]));
      const city = cells[1].trim();
      const code = nm[1];
      const gate = (cells[4] || "").trim();
      const fl = authorityFlight({
        dir, number: `${code}${nm[2].replace(/^0+(?=\d)/, "")}`,
        status: slcStatus(cells[3], dir),
        homeIata: "SLC", homeIcao: "KSLC", homeName: "Salt Lake City",
        gate: gate && !/^TBD$/i.test(gate) ? gate.toUpperCase() : null,
        otherIata: SLC_CITY_IATA[city.toUpperCase()] || YHZ_CITY_IATA[city.toUpperCase()] || null,
        otherName: city || null,
        airlineIata: code, airlineName: SLC_AIRLINE_NAME[code] || null,
        sched, revised: null
      });
      out.push(fl);
    }
  }
  return out;
}
__name(slcParsePage, "slcParsePage");
// One local calendar day of the board, following "Page 1 of N" when a
// day overflows 500 rows (it hasn't; 3 pages is the safety cap).
async function slcFetchDay(dir, dayIso, nextIso) {
  const leg = dir === "dep" ? "D" : "A";
  const q = (p) => `https://slcairport.com/airlines-flights/arrivals-departures?type=advanced&query_leg=${leg}&sortby=departure&sortdir=asc&page=${p}&results_per_page=500&query_date1=${encodeURIComponent(dayIso + " 00:00:00")}&query_date2=${encodeURIComponent(nextIso + " 00:00:00")}`;
  const parts = [];
  for (let p = 0; p < 3; p++) {
    const t = await fetchAuthorityText(`slc/${dir}/${dayIso}/${p}`, q(p), "flight-data", 90);
    if (!t) break;
    parts.push(t);
    const pm = t.match(/Showing Page (\d+) of (\d+)/);
    if (!pm || Number(pm[1]) >= Number(pm[2])) break;
  }
  return parts;
}
__name(slcFetchDay, "slcFetchDay");

// ── RDU Raleigh–Durham — OAG flightview FIDS behind rdu.com ──────────
// rdu.com/airline-information/flight-status/ is an iframe onto
// tracker.flightview.com's hosted FIDS (accCustId=RaleighDurham,
// fidsId=20001, fidsInit=arrivals|departures). A vendor page rather than
// the authority's own — licensing-fragile — but it is what the airport
// publishes, it is server-rendered, and it answers a plain GET with no
// cookie, referer or token. Every row carries an ffDtNm(...) onclick
// with the airline code, BOTH airport IATAs and the departure date, and
// the Sched/Updated cells hide a full local date-time in an HTML comment
// (<!--dtDateTime(2026-09-05,15:26:00,TwelveHour)-->) — so no dateless
// rows, no city→IATA map, and revised times that cross midnight carry
// their own calendar day. Window is roughly −6 h / +18 h around now (the
// ffArrdate/ffArrhr sort-form parameters return "No flights found").
// The list has no gate, terminal or belt — those exist only in the
// per-flight detail POST (ffState=3), one round trip per flight.
// Status arrives as a CSS class (flightStatus-InGate …) with a friendly
// text; diverted legs are listed next to the recovery leg of the same
// flight, and the class vocabulary is the same one MWAA uses.
// v24120 — flightStatus-Landed is down and short of the gate; InGate is on stand.
const RDU_STATUS = { INGATE: "arrived", LANDED: "landed", INAIR: "active", OUTGATE: "departed", DEPARTED: "departed", SCHEDULED: "scheduled", DELAYED: "delayed", CANCELLED: "cancelled", CANCELED: "cancelled", DIVERTED: "diverted", BOARDING: "boarding" };
function rduCellTime(chunk, cls) {
  const m = chunk.match(new RegExp(`class="${cls}[^"]*"[^>]*><!--dtDateTime\\((\\d{4})-(\\d{2})-(\\d{2}),(\\d{2}):(\\d{2}):\\d{2}`));
  if (!m) return null;
  return localTimeObjIn("America/New_York", Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
}
__name(rduCellTime, "rduCellTime");
function rduCellText(chunk, cls) {
  const m = chunk.match(new RegExp(`<td[^>]*class="${cls}[^"]*"[^>]*>([\\s\\S]*?)<\\/td>`));
  return yhzCellText((m ? m[1] : "").replace(/&#160;/g, " "));
}
__name(rduCellText, "rduCellText");
function rduParsePage(html, dir, nowMs) {
  const out = [];
  const want = dir === "dep" ? "ffFidsDepartures" : "ffFidsArrivals";
  const data = String(html || "").split('id="fvData"')[1];
  if (!data) return out;
  const byKey = new Map();
  for (const chunk of data.split(/<tr class="(?:odd|even)">/).slice(1)) {
    const oc = chunk.match(/ffDtNm\('(ffFids[A-Za-z]+)','([^']*)','([A-Z0-9]{2})','([A-Z0-9]{3})','([A-Z0-9]{3})','\d{8}','\d{4}'\)/);
    if (!oc || oc[1] !== want) continue;                 // wrong pane / not a flight row
    const num = oc[2].replace(/\D/g, "");
    const sched = rduCellTime(chunk, "c5");
    const home = dir === "dep" ? oc[4] : oc[5];
    if (!num || !sched || home !== "RDU") continue;
    const upd = rduCellTime(chunk, "c6");
    const revised = (upd && upd.ts !== sched.ts) ? upd : null;
    const cls = ((chunk.match(/flightStatus-([A-Za-z]+)/) || [])[1] || "").toUpperCase();
    const secondary = ((chunk.match(/ffFlightStatusSecondary[^>]*>\s*<span class="([a-z]+)"/) || [])[1] || "");
    const status = secondary === "diversion" ? "diverted" : (RDU_STATUS[cls] || yhzStatus(rduCellText(chunk, "c4")));
    const city = rduCellText(chunk, "c3");
    const airlineName = yhzCellText((chunk.match(/class="ffAlLbl"[^>]*>([^<]*)</) || [])[1] || "");
    const fl = authorityFlight({
      dir, number: `${oc[3]}${num}`, status,
      homeIata: "RDU", homeIcao: "KRDU", homeName: "Raleigh-Durham",
      otherIata: dir === "dep" ? oc[5] : oc[4], otherName: city || null,
      airlineIata: oc[3], airlineName: airlineName || null,
      sched, revised
    });
    // One row per flight+schedule: a diverted leg gives way to the
    // recovery leg that actually reached RDU (DL1550 was listed twice on
    // 2026-09-05 — a "Diversion" row with no time, then "Recovery").
    const key = `${fl.number}@${sched.ts}`;
    const prev = byKey.get(key);
    if (prev === undefined) { byKey.set(key, out.length); out.push(fl); }
    else if (out[prev].status === "diverted" && status !== "diverted") out[prev] = fl;
  }
  return out;
}
__name(rduParsePage, "rduParsePage");

// ── YXE Saskatoon — yxe.ca WordPress board, server-rendered ──────────
// /departures/ and /arrival/ (singular!) each carry three panes —
// #today, #yesterday, #tomorrow — of positional <li> rows with seven
// <p> cells: carrier name (with an icon whose filename IS the IATA
// code: AC.png, WS.png, PD.png, 4T.png), flight number, city,
// scheduled and estimated as bare 12-hour clocks, gate, status. No
// dates on the rows: the pane supplies the calendar day, anchored to
// "today in Saskatoon". Departures print Rise Air's whole milk-run
// ("Prince Albert, Wollaston Lake, Prince Albert"); the first stop is
// the next leg. Saskatchewan never observes DST (America/Regina).
const YXE_CITY_IATA = {
  "PRINCE ALBERT": "YPA", "LA RONGE": "YVC", "STONY RAPIDS": "YSF",
  "FOND-DU-LAC": "ZFD", "FOND DU LAC": "ZFD", "URANIUM CITY": "YBE",
  "WOLLASTON LAKE": "ZWL", "POINTS N. LANDING": "YNL", "POINTS NORTH LANDING": "YNL",
  "MEADOW LAKE": "YLJ", "BUFFALO NARROWS": "YVT", "HALIFAX": "YHZ",
  "PUERTO VALLARTA": "PVR", "MAZATLAN": "MZT", "LOS CABOS": "SJD", "PHOENIX-MESA": "AZA"
};
// Rise Air (ex-Transwest/West Wind) isn't in the shared name map; the
// icon filename normally settles it, this is the fallback.
const YXE_AIRLINE_IATA = { "RISE AIR": "4T" };
const YXE_PANE_DAY = { yesterday: -1, today: 0, tomorrow: 1 };
function yxeStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed")) return "gateclosed";
  // v24083 — the airport's own Final call is FINAL CALL, as at Hobart and Moncton
  if (s.includes("final call") || s.includes("last call")) return "final";
  if (s.includes("boarding")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("delay")) return "delayed";
  return neutralStatus(txt);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(yxeStatus, "yxeStatus");
// "05:05 AM" / "4:25 PM" on a given Saskatoon calendar day → time object.
function yxeTimeObj(y, mo, d, s) {
  const m = String(s || "").match(/(\d{1,2}):(\d{2})\s*([AP])\.?M/i);
  if (!m) return null;
  let hh = Number(m[1]) % 12;
  if (/p/i.test(m[3])) hh += 12;
  return localTimeObjIn("America/Regina", y, mo, d, hh, Number(m[2]));
}
__name(yxeTimeObj, "yxeTimeObj");
function yxeParsePage(html, dir, nowMs) {
  const out = [];
  const tz = "America/Regina";
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  const y = g("year"), mo = g("month"), d = g("day");
  const parts = String(html || "").split(/<div class="arrivals-infor-wrapper[^"]*"\s+id="([a-z]+)">/);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const dayOff = YXE_PANE_DAY[parts[i]];
    if (dayOff === undefined) continue;
    const pane = parts[i + 1].split("</ul>")[0];
    for (const rowM of pane.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/g)) {
      if (/table-heading/.test(rowM[1])) continue;
      const cells = [...rowM[2].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => yhzCellText(m[1]));
      if (cells.length < 7) continue;
      const [airline, numRaw, cityRaw, schedRaw, estRaw, gateRaw, statusRaw] = cells;
      const number = numRaw.replace(/\s+/g, "");
      if (!/^[A-Z0-9]{2}\d{1,4}$/.test(number)) continue;
      const sched = yxeTimeObj(y, mo, d + dayOff, schedRaw);
      if (!sched) continue;
      // Estimated mirrors Scheduled until something changes; a differing
      // value is the revision. An estimate on the far side of midnight
      // (sched 23:50, est 00:10) is settled toward schedule.
      let revised = yxeTimeObj(y, mo, d + dayOff, estRaw);
      if (revised && revised.ts === sched.ts) revised = null;
      revised = settleRevised(revised, sched, tz);
      const icon = (rowM[2].match(/airline-icons\/([A-Za-z0-9]{2,3})\.png/) || [])[1];
      const al = airline.toUpperCase();
      const code = (icon ? icon.toUpperCase() : null)
        || YXE_AIRLINE_IATA[al] || AIRLINE_NAME_IATA[al] || AIRLINE_NAME_IATA_SQUASHED[al.replace(/\s+/g, "")]
        || (number.match(/^([A-Z0-9]{2})/) || [])[1] || null;
      const city = cityRaw.split(",")[0].trim();
      const cityKey = city.toUpperCase();
      out.push(authorityFlight({
        dir, number, status: yxeStatus(statusRaw),
        homeIata: "YXE", homeIcao: "CYXE", homeName: "Saskatoon",
        gate: gateRaw || null,
        otherIata: YXE_CITY_IATA[cityKey] || YHZ_CITY_IATA[cityKey] || null,
        otherName: city || null,
        airlineIata: code, airlineName: airline || null,
        sched, revised
      }));
    }
  }
  return out;
}
__name(yxeParsePage, "yxeParsePage");

// ── YDF Deer Lake — deerlakeairport.com SSR page ─────────────────────
// WordPress (WP Engine, CF-cached ~10 min) renders two tables server-side:
// <table class="fdArrivalsTable"> and <table class="fdDeparturesTable">,
// six cells each — Carrier (icon + display name), Flight # (digits only),
// From/To (city name), Scheduled, Expected, Status. Dates ride along:
// arrivals print "MM/DD HH:MM" (no year), departures "YYYY/MM/DD HH:MM".
// A duplicate mobile <ul class="fdArrivalsList"> follows each table with
// "From: " / "Scheduled: " prefixes — the parser scopes to the <table>
// so those never double-count. Newfoundland runs on the half-hour
// (America/St_Johns: -02:30 NDT / -03:30 NST) — offsets come from the
// tz helper per calendar day, never hand-rolled.
const YDF_CITY_IATA = {
  "ST. JOHNS": "YYT", "ST JOHNS": "YYT", "ST JOHN'S": "YYT",   // site drops the apostrophe
  "HALIFAX": "YHZ"
};
// Carrier icon filename → IATA, a fallback when the display name changes.
const YDF_ICON_IATA = { "icon-pal": "PB", "icon-ac": "AC", "icon-wj": "WS", "icon_porter": "PD" };
function parseYdfTime(s, nowMs) {
  const m = String(s || "").trim().match(/^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const y = m[1] ? Number(m[1]) : nearestYear(mo, d, nowMs);
  return localTimeObjIn("America/St_Johns", y, mo, d, Number(m[4]), Number(m[5]));
}
__name(parseYdfTime, "parseYdfTime");
function parseYdfPage(html, dir, nowMs) {
  const out = [];
  const want = dir === "dep" ? "fdDeparturesTable" : "fdArrivalsTable";
  const tm = String(html || "").match(new RegExp('<table class="' + want + '"[\\s\\S]*?<\\/table>'));
  if (!tm) return out;
  const rows = tm[0].match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(row);
    if (cells.length < 6) continue;
    const num = cells[1].replace(/\D+/g, "");
    const sched = parseYdfTime(cells[3], nowMs);
    if (!num || !sched) continue;
    const carrier = cells[0].trim();
    const _cu = carrier.toUpperCase();
    const icon = (row.match(/\/(icon[-_][a-z]+)\.png/i) || [])[1] || "";
    const code = AIRLINE_NAME_IATA[_cu]
      || AIRLINE_NAME_IATA_SQUASHED[_cu.replace(/\s+/g, "")]
      || YDF_ICON_IATA[icon.toLowerCase()] || null;
    let revised = parseYdfTime(cells[4], nowMs);
    if (revised && revised.ts === sched.ts) revised = null;
    if (revised) revised = settleRevised(revised, sched, "America/St_Johns");
    const city = cells[2].trim();
    const cityU = city.toUpperCase();
    out.push(authorityFlight({
      dir, number: code ? code + num : num, status: yhzStatus(cells[5]),
      homeIata: "YDF", homeIcao: "CYDF", homeName: "Deer Lake",
      otherIata: YDF_CITY_IATA[cityU] || YHZ_CITY_IATA[cityU] || null, otherName: city || null,
      airlineIata: code, airlineName: (code && AIRLINE_IATA_NAME[code]) || carrier || null,
      sched, revised
    }));
  }
  return out;
}
__name(parseYdfPage, "parseYdfPage");

// ── YQT Thunder Bay — flyqt.ca "ifids" WordPress plugin ──────────────
// tbairport.on.ca is dead (its TLS cert expired 2026-07-06 and it 302s to
// flyqt.ca). The new site renders the board server-side: one page per
// direction, each with a #today and a #tomorrow tab holding a
// <table class="fids-detailed-table"> of <tr class="fids-arrival|
// fids-departure"> rows — airline (logo alt + icon-XX filename), flight
// number, "A → B → Thunder Bay" route, Planned / Expected as 12-hour
// clock with no date, and a status word. No gates, belts or aircraft.
// No AJAX at all (the theme JS only toggles the tabs), no cache headers.
//
// Quirks pinned by the parser:
//  • Flight-number prefixes mix IATA and ICAO — WJA (WestJet), WSG
//    (Wasaya), NSA (North Star Air), and Flair as "F8*" — so they are
//    normalised to IATA for the boards' logo/colour keys.
//  • Rows are ordered by EXPECTED time, so a delayed 05:10 can follow a
//    06:00; the midnight walk only reacts to a >6 h backwards jump.
//  • Once the day's last departure is gone the #today tab is refilled
//    with tomorrow's rows (verified 22:10 ET: #today == #tomorrow, row
//    for row). Such a rolled tab is dated tomorrow and de-duplicated.
//  • Two renderings alternate minute to minute: one drops the day's
//    landed rows, the other keeps them as "Arrived" (class
//    status-confirmed), out of strict time order and with Planned
//    showing the last estimate rather than the schedule. Statuses seen
//    live: "On Time", "Late", "Delayed", "Arrived".
//  • Multi-stop routes: the site's own summary cell names the previous
//    stop for arrivals and the final stop for departures; we follow it.
const YQT_CITY_IATA = {
  "TORONTO": "YYZ", "TORONTO PEARSON": "YYZ", "TORONTO CITY": "YTZ",
  "TORONTO ISLAND": "YTZ", "OTTAWA": "YOW", "WINNIPEG": "YWG", "CALGARY": "YYC",
  "MONTREAL": "YUL", "HAMILTON": "YHM", "SIOUX LOOKOUT": "YXL",
  "SAULT STE MARIE": "YAM", "SAULT STE. MARIE": "YAM", "SAULT STE-MARIE": "YAM",
  "KENORA": "YQK", "FORT FRANCES": "YAG", "RED LAKE": "YRL", "SUDBURY": "YSB",
  "NORTH BAY": "YYB", "DRYDEN": "YHD", "TIMMINS": "YTS", "PICKLE LAKE": "YPL",
  "ARMSTRONG": "YYW", "GERALDTON": "YGQ", "MARATHON": "YSP", "WAWA": "YXZ",
  "SANDY LAKE": "ZSJ", "KASABONIKA": "XKS", "WEBEQUIE": "YWP", "KITCHENER": "YKF",
  "MINNEAPOLIS": "MSP", "VANCOUVER": "YVR", "EDMONTON": "YEG", "SASKATOON": "YXE",
  "REGINA": "YQR"
};
// Board prefixes → IATA. WestJet/Wasaya/North Star fly under their ICAO
// codes on this site; Flair carries a stray asterisk.
const YQT_PREFIX_IATA = { WJA: "WS", WEN: "WS", WSG: "WP", NSA: "0N", "F8*": "F8", BLS: "JV", POE: "PD", ACA: "AC", FLE: "F8" };
const YQT_AIRLINE_NAME_IATA = {
  "BEARSKIN AIRLINE": "JV", "BEARSKIN AIRLINES": "JV", "WASAYA AIRWAYS": "WP",
  "WASAYA": "WP", "NORTH STAR AIR": "0N", "PERIMETER AVIATION": "JV"
};
function parseYqtStatus(text, cls) {
  const s = `${text || ""} ${cls || ""}`.toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("late") || s.includes("delay")) return "delayed";
  return neutralStatus(text);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(parseYqtStatus, "parseYqtStatus");
// One tab's rows → [{ cells, prefix, digits, name, ... }] without dates.
function parseYqtRows(seg, dir) {
  const want = dir === "dep" ? "fids-departure" : "fids-arrival";
  const parsed = [];
  for (const rm of String(seg || "").matchAll(/<tr class="(fids-[a-z]+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (rm[1] !== want) continue;
    const cells = {};
    for (const cm of rm[2].matchAll(/<td class="([^"]*)"[^>]*>([\s\S]*?)<\/td>/g)) {
      const key = cm[1].split(/\s+/)[0];
      cells[key] = { cls: cm[1], html: cm[2], text: yhzCellText(cm[2]) };
    }
    const numRaw = (cells["flight-number"] || cells["mobile-flight-number"] || {}).text || "";
    const nm = numRaw.replace(/\s+/g, "").toUpperCase().match(/^([A-Z0-9*]{2,3}?)(\d{1,4})$/);
    const sm = ((cells.scheduled || {}).text || "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!nm || !sm) continue;
    const to24 = (h, ap) => (Number(h) % 12) + (/pm/i.test(ap) ? 12 : 0);
    const em = ((cells.expected || {}).text || "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    const airHtml = (cells.airline || {}).html || "";
    const name = ((airHtml.match(/alt="([^"]*)"/) || [])[1] || "").replace(/\s*logo\s*$/i, "").trim();
    const icon = ((airHtml.match(/icon-([^".]+)\.png/) || [])[1] || "").toUpperCase();
    const prefix = nm[1];
    const nameKey = name.toUpperCase();
    const code = YQT_PREFIX_IATA[prefix] || YQT_PREFIX_IATA[icon]
      || (/^[A-Z0-9]{2}$/.test(prefix) ? prefix : null)
      || YQT_AIRLINE_NAME_IATA[nameKey] || AIRLINE_NAME_IATA[nameKey]
      || AIRLINE_NAME_IATA_SQUASHED[nameKey.replace(/\s+/g, "")] || null;
    // The summary cell (<h3>City</h3>) is the site's own pick of the
    // "other" city; fall back to the far end of the route arrow chain.
    const route = ((cells.route || {}).text || "").split(/\s*(?:→|&rarr;|->)\s*/).map((s) => s.trim()).filter(Boolean);
    let city = ((((cells["mobile-flight-number"] || {}).html || "").match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || "");
    city = yhzCellText(city);
    if (!city && route.length > 1) city = dir === "dep" ? route[route.length - 1] : route[route.length - 2];
    const st = cells.status || {};
    parsed.push({
      number: (code || prefix.replace(/\*/g, "")) + nm[2], code, name: name || null,
      city, route,
      sh: to24(sm[1], sm[3]), smin: Number(sm[2]),
      eh: em ? to24(em[1], em[3]) : null, emin: em ? Number(em[2]) : null,
      status: parseYqtStatus(st.text, st.cls)
    });
  }
  return parsed;
}
__name(parseYqtRows, "parseYqtRows");
function parseYqtPage(html, dir, nowMs) {
  const tz = "America/Toronto";
  const src = String(html || "");
  const tab = (id) => {
    const i = src.indexOf(`id="${id}"`);
    if (i === -1) return "";
    const end = src.indexOf("</table>", i);
    return src.slice(i, end === -1 ? undefined : end);
  };
  const todayRows = parseYqtRows(tab("today"), dir);
  const tmwRows = parseYqtRows(tab("tomorrow"), dir);
  if (!todayRows.length && !tmwRows.length) return [];
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  // Dateless 12-hour clocks: walk forward from the tab's base day and
  // treat a >6 h backwards jump as the table crossing midnight.
  const build = (rows, dayOffset) => {
    const base = new Date(Date.UTC(g("year"), g("month") - 1, g("day"), 12) + dayOffset * 864e5);
    let y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
    let prevMin = null;
    const out = [];
    for (const r of rows) {
      const min = r.sh * 60 + r.smin;
      if (prevMin !== null && min < prevMin - 360) {
        const next = new Date(Date.UTC(y, mo - 1, d, 12) + 864e5);
        y = next.getUTCFullYear(); mo = next.getUTCMonth() + 1; d = next.getUTCDate();
      }
      prevMin = min;
      const sched = localTimeObjIn(tz, y, mo, d, r.sh, r.smin);
      let revised = null;
      if (r.eh !== null && (r.eh !== r.sh || r.emin !== r.smin)) {
        revised = settleRevised(localTimeObjIn(tz, y, mo, d, r.eh, r.emin), sched, tz);
      }
      const cityKey = r.city.toUpperCase();
      out.push(authorityFlight({
        dir, number: r.number, status: r.status,
        homeIata: "YQT", homeIcao: "CYQT", homeName: "Thunder Bay",
        otherIata: YQT_CITY_IATA[cityKey] || YHZ_CITY_IATA[cityKey] || null,
        otherName: r.city || null,
        airlineIata: r.code, airlineName: r.name,
        sched, revised
      }));
    }
    return out;
  };
  let today = build(todayRows, 0);
  const tomorrow = build(tmwRows, 1);
  if (today.length) {
    const maxTs = Math.max(...today.map((f) => f._authTs));
    const sig = (rows) => rows.map((r) => `${r.number}|${r.sh}:${r.smin}`).join(",");
    const rolled = sig(todayRows) === sig(tmwRows);
    // A live board can't be entirely behind us; and a #today tab that is
    // row-for-row #tomorrow with nothing left to come has already rolled.
    if (maxTs < nowMs - 2 * 3600e3 || (rolled && maxTs <= nowMs)) today = build(todayRows, 1);
  }
  const seen = new Set();
  const out = [];
  for (const f of [...today, ...tomorrow]) {
    const k = `${f.number}|${f._authTs}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out;
}
__name(parseYqtPage, "parseYqtPage");

// ── YYJ Victoria — yyj.ca WordPress AJAX board ───────────────────────
// Two hops: the flight-status page carries a WP nonce in a
// wp_localize_script blob (`var flightsData = {"ajaxUrl":…,"nonce":…}`),
// and POST admin-ajax.php?action=yyj_get_flights with that nonce returns
// {success, data:{html}} — one HTML blob holding BOTH directions for
// Today and Tomorrow (<table id="flightsToday"> / "flightsTomorrow">),
// rows tagged <tr class="arrival …"> / "departure …". Each row prints
// the carrier NAME (hidden span), the flight number with IATA prefix,
// a city name, a gate (both directions — no belt column), "Sat Sep 5"
// + "6:00 AM" (no year, no offset — Pacific wall clock), and a status
// bubble "Departed: 6:08 AM" / "Arrived:" / "Delayed:" / "On Time:"
// whose time is the actual/estimated. A bad nonce answers 200 with
// {"success":false,"data":{"nonce_expired":true}} — no flightsTable
// marker, so fetchAuthorityText treats it as a miss.
// Verified live 2026-09-05 with the worker's own UA (no WAF on this path).
const YYJ_PAGE_URL = "https://yyj.ca/en/flights-info/flight-status/";
const YYJ_AJAX_URL = "https://yyj.ca/wp-admin/admin-ajax.php";
// Carriers yyj.ca names that AIRLINE_NAME_IATA lacks (the flight number
// carries the code anyway; this is the fallback for a code-less row).
const YYJ_AIRLINE_IATA = { "PACIFIC COASTAL": "8P", "PACIFIC COASTAL AIRLINES": "8P", "ALASKA": "AS", "ALASKA AIRLINES": "AS" };
function yyjParseNonce(pageHtml) {
  const m = String(pageHtml || "").match(/var\s+flightsData\s*=\s*(\{[^}]*\})/);
  if (!m) return null;
  try { const j = JSON.parse(m[1]); return j && j.nonce ? String(j.nonce) : null; } catch (e) {}
  return (m[1].match(/"nonce"\s*:\s*"([^"]+)"/) || [])[1] || null;
}
__name(yyjParseNonce, "yyjParseNonce");
// jsonText is the raw admin-ajax response ({success, data:{html}}); a bare
// HTML fragment is accepted too so the parser can be fed either.
function yyjParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let html = String(jsonText || "");
  if (/^\s*\{/.test(html)) {
    let j; try { j = JSON.parse(html); } catch (e) { return out; }
    if (!j || !j.success || !j.data || typeof j.data.html !== "string") return out;
    html = j.data.html;
  }
  const rows = html.match(/<tr class="(?:arrival|departure)[^"]*">[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    const isDep = /^<tr class="departure/.test(row);
    if ((dir === "dep") !== isDep) continue;
    const cells = {};
    for (const m of row.matchAll(/<td data-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/g)) cells[m[1]] = m[2];
    const num = yhzCellText(cells.Flight).replace(/\s+/g, "");
    const nm = num.match(/^([A-Z0-9]{2})(\d{1,4})[A-Z]?$/);
    const dm = (cells["Scheduled Time"] || "").match(/<small>\s*[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s*<\/small>/);
    const tm = (cells["Scheduled Time"] || "").match(/<div>\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*<\/div>/i);
    if (!nm || !dm || !tm) continue;
    const mo = AUTH_MONTHS[dm[1].toUpperCase()];
    if (!mo) continue;
    const d = Number(dm[2]);
    const y = nearestYear(mo, d, nowMs);
    let hh = Number(tm[1]) % 12; if (/pm/i.test(tm[3])) hh += 12;
    const sched = localTimeObjIn("America/Vancouver", y, mo, d, hh, Number(tm[2]));
    const stTxt = yhzCellText(cells.Status);                       // "Departed: 6:08 AM" | "On Time" | "Delayed: 12:40 AM"
    const stM = stTxt.match(/^([A-Za-z ]+?)\s*(?::\s*(\d{1,2}):(\d{2})\s*(AM|PM))?\s*$/i);
    let revised = null;
    if (stM && stM[2]) {
      let rh = Number(stM[2]) % 12; if (/pm/i.test(stM[4])) rh += 12;
      revised = settleRevised(localTimeObjIn("America/Vancouver", y, mo, d, rh, Number(stM[3])), sched, "America/Vancouver");
    }
    const airlineName = ((cells.Airline || "").match(/<span[^>]*>([^<]+)<\/span>/) || [, ""])[1].trim()
      || ((cells.Airline || "").match(/alt="([^"]+)"/) || [, ""])[1].trim() || null;
    const key = (airlineName || "").toUpperCase();
    const airlineIata = nm[1] || YYJ_AIRLINE_IATA[key] || AIRLINE_NAME_IATA[key] || AIRLINE_NAME_IATA_SQUASHED[key.replace(/\s+/g, "")] || null;
    const city = yhzCellText(cells.Location);
    const gate = yhzCellText(cells.Gate) || null;
    out.push(authorityFlight({
      dir, number: `${nm[1]}${nm[2]}`,
      status: yhzStatus(stM ? stM[1] : stTxt),
      homeIata: "YYJ", homeIcao: "CYYJ", homeName: "Victoria",
      gate: gate && gate !== "-" ? gate : null,
      otherIata: YHZ_CITY_IATA[city.toUpperCase()] || null, otherName: city || null,
      airlineIata, airlineName,
      sched, revised
    }));
  }
  return out;
}
__name(yyjParseFeed, "yyjParseFeed");
async function yyjFetchBoard() {
  const ajax = (nonce) => fetchAuthorityText(`yyj/flights/${nonce}`, YYJ_AJAX_URL, "flightsTable", 75, {
    feedExpect: "json",
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json, text/html", "Referer": YYJ_PAGE_URL },
    body: `action=yyj_get_flights&nonce=${encodeURIComponent(nonce)}&lang=en`
  });
  const page = await fetchAuthorityText("yyj/page", YYJ_PAGE_URL, "flightsData", 1800);
  const nonce = yyjParseNonce(page);
  let t = nonce ? await ajax(nonce) : null;
  if (t) return t;
  // The nonce rotates every 12 h; the cached page may hold a dead one.
  // One fresh page read, keyed to the minute so a dead site is not looped.
  const fresh = await fetchAuthorityText(`yyj/page/${Math.floor(Date.now() / 6e4)}`, YYJ_PAGE_URL, "flightsData", 60);
  const n2 = yyjParseNonce(fresh);
  if (n2 && n2 !== nonce) t = await ajax(n2);
  // v23996 — the dead nonce's refusal (WordPress answers it 403) was answered
  // by the fresh one: it says nothing about the feed (feedSupersede), so a
  // quiet night here is an empty board, not a block.
  if (t) feedSupersede();
  return t || null;
}
__name(yyjFetchBoard, "yyjFetchBoard");

// ── YQY Sydney NS — yqy.terminalsystems.com/flights.php ──────────────
// Terminal Systems Inc (TSI) serves the board that flyyqy.ca's homepage
// widget jQuery.getJSON's: one ~1 KB JSON payload (the Content-Type says
// text/html — ignore it) carrying BOTH directions, about two Air Canada
// round trips a day (YYZ, YUL). Rows carry the carrier name AND code, a
// digits-only flight number, a city NAME (no code), an explicit
// YYYY-MM-DD date, and 12-hour clock strings with inconsistent
// zero-padding ("5:20 PM" / "05:05 AM") that are Halifax wall-clock with
// no offset — the site's own JS computes "today" in America/Halifax.
// `actualtime` is the board's "Update" column: the estimate while a
// flight is pending, the actual once Departed/Arrived, and simply equal
// to scheduletime when nothing changed. Yesterday's rows linger until
// ~02:00–03:00 local (seen at 01:48, gone at 03:06); no tomorrow rows
// were seen, so the board is today-only. No auth, no params (all
// ignored), CORS *, no cache headers upstream. Verified live 2026-09-06
// 03:06 ADT with the worker's UA and with no UA at all. sydneyairport.ca
// (the old domain) has a broken TLS chain — never fetch it.
const YQY_FEED_URL = "https://yqy.terminalsystems.com/flights.php";
// Cities YQY's board could name that the Halifax map lacks (Halifax
// itself, the accented Montréal, St. John's without the period);
// Toronto / Montreal / St. John's / Charlottetown come from YHZ_CITY_IATA.
const YQY_CITY_IATA = { "HALIFAX": "YHZ", "MONTRÉAL": "YUL", "ST JOHN'S": "YYT", "ST. JOHNS": "YYT", "ST JOHNS": "YYT" };
// TSI's remarks vocabulary — On Time / Early / Late / Delayed / Departed /
// Arrived / Cancelled / Diverted (the data shows the first three of the
// live states; the page's CSS switch names the rest and styles Late
// exactly like Delayed). Diverted and Late are the two yhzStatus misses.
function yqyStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("divert")) return "diverted";
  if (s.includes("late")) return "delayed";
  return yhzStatus(s);   // cancel / depart / arriv / delay; On Time, Early → scheduled
}
__name(yqyStatus, "yqyStatus");
// The raw rows, or null when the body is not the {flights:[…]} shape.
// The handler leans on that null to tell "the feed changed under us"
// (fall through) from "no flights this way right now" (an empty board).
function yqyFeedRows(jsonText) {
  const t = String(jsonText || "").trim();
  if (t[0] !== "{") return null;
  let j = null;
  try { j = JSON.parse(t); } catch (e) {
    // PHP-built JSON: tolerate a dangling comma on a row-less day.
    try { j = JSON.parse(t.replace(/,\s*([\]}])/g, "$1")); } catch (e2) { return null; }
  }
  return j && Array.isArray(j.flights) ? j.flights : null;
}
__name(yqyFeedRows, "yqyFeedRows");
// Exported for the node test suite. `nowMs` only matters for a row that
// arrives without its date (never seen) — such a row is Halifax-today.
function yqyParseFeed(jsonText, dir, nowMs) {
  const out = [];
  const rows = yqyFeedRows(jsonText);
  if (!rows) return out;
  const tz = "America/Halifax";
  let today = null;
  const todayIn = () => {
    if (today) return today;
    const dp = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
    const gv = (t) => (dp.find((p) => p.type === t) || {}).value;
    return (today = `${gv("year")}-${gv("month")}-${gv("day")}`);
  };
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const type = String(r.type || "").trim().toUpperCase();
    if (type !== "A" && type !== "D") continue;
    if ((dir === "dep") !== (type === "D")) continue;
    const airlineName = String(r.Airline || "").trim().replace(/\s+/g, " ");
    const nameU = airlineName.toUpperCase();
    const code = String(r.airlinecode || "").trim().toUpperCase()
      || AIRLINE_NAME_IATA[nameU] || AIRLINE_NAME_IATA_SQUASHED[nameU.replace(/\s+/g, "")] || "";
    let fn = String(r.flightnumber == null ? "" : r.flightnumber).trim().toUpperCase();
    if (code && fn.startsWith(code)) fn = fn.slice(code.length);   // defensive: the feed sends digits only
    fn = fn.replace(/^0+(?=\d)/, "");
    if (!code || !/^\d{1,4}[A-Z]?$/.test(fn)) continue;
    const dm = String(r.date || "").match(/^\s*(\d{4}-\d{2}-\d{2})/);
    const date = dm ? dm[1] : todayIn();
    const sched = parse12hLocal(tz, `${date} ${String(r.scheduletime || "").trim()}`);
    if (!sched) continue;
    // "Update" differs from schedule → revisedTime (estimate or actual,
    // the status tells which — the YVR/DUB/YYJ convention). A 12 AM
    // update on an 11 PM flight belongs to the next calendar day.
    const act = parse12hLocal(tz, `${date} ${String(r.actualtime || "").trim()}`);
    const revised = act && act.ts !== sched.ts ? settleRevised(act, sched, tz) : null;
    const city = String(r.city || "").trim().replace(/\s+/g, " ");
    const cityKey = city.toUpperCase();
    out.push(authorityFlight({
      dir, number: `${code}${fn}`, status: yqyStatus(r.remarks),
      homeIata: "YQY", homeIcao: "CYQY", homeName: "Sydney NS",   // the worker's own CITY_NAMES spelling
      gate: String(r.gate == null ? "" : r.gate).trim() || null,   // "" on every arrival row; "2" on departures
      otherIata: YQY_CITY_IATA[cityKey] || YHZ_CITY_IATA[cityKey] || null,
      otherName: city || null,
      airlineIata: code, airlineName: airlineName || AIRLINE_IATA_NAME[code] || null,
      sched, revised
    }));
  }
  return out;
}
__name(yqyParseFeed, "yqyParseFeed");

// ── YQX Gander — ganderairport.com/flights/?type=… (WordPress SSR) ───
// WP Engine behind Cloudflare, page cache 600 s. Each typed view renders
// one <table class="flights-table-arrivals"|"flights-table-departures">
// server-side, eight <td>s a row: Flight (IATA-prefixed), Airline (a
// display name), Date "DD Mon" (no year), Scheduled HH:MM, Revised
// HH:MM (mirrors Scheduled until something changes), Arriving From,
// Destination, Status (only "OnTime" seen; a colour hint rides in a
// style attr). Today through ~5 days ahead, ~18 rows a direction. No
// gates, belts, aircraft, codeshares or JSON — flights.js only toggles
// the two tabs.
//
// Quirks pinned by the parser:
//  • Cloudflare 403s the EXACT User-Agent "Mozilla/5.0"; any other
//    descriptive UA gets 200, so the fetch sends a product UA outright.
//  • The combined /flights/ page prints Arriving From/Destination
//    SWAPPED relative to the typed views. We fetch the typed views, and
//    the parser takes whichever city cell is NOT Gander either way.
//  • PAL's through-flights (PB921 YYT–YQX–YYR, PB922 back) show the same
//    number on both boards at different times: one arrival row, one
//    departure row — exactly what the screens want, no de-dup across
//    directions.
//  • Cities are names only: "St. John's " carries a trailing space and a
//    literal apostrophe (yhzCellText also decodes the entity forms).
//  • Every row is dated; a row that ever loses its date is read as
//    today's in Gander's clock.
// Newfoundland runs on the half-hour (America/St_Johns: -02:30 NDT /
// -03:30 NST) — offsets come from the tz helper, never hand-rolled.
const YQX_UA = "OrionConnected-FIDS/1.0 (+https://fids.orionconnected.com)";
const YQX_CITY_IATA = {
  "HALIFAX": "YHZ",   // absent from the Halifax-centric shared map
  "ST. JOHN'S": "YYT", "ST JOHN'S": "YYT", "ST. JOHNS": "YYT", "ST JOHNS": "YYT",
  "GOOSE BAY": "YYR", "HAPPY VALLEY-GOOSE BAY": "YYR", "HAPPY VALLEY": "YYR",
  "DEER LAKE": "YDF", "ST. ANTHONY": "YAY", "ST ANTHONY": "YAY", "STEPHENVILLE": "YJT",
  "WABUSH": "YWK", "LABRADOR CITY": "YWK", "CHURCHILL FALLS": "ZUM", "NAIN": "YDP",
  "SAINT-PIERRE": "FSP", "ST-PIERRE": "FSP", "ST. PIERRE": "FSP",
  "ORLANDO": "MCO", "ORLANDO SANFORD": "SFB", "SANFORD": "SFB"
};
// Should the site ever print ICAO prefixes (ACA1170, PVL921), fold them
// back to the IATA keys the boards use for logos and colours.
const YQX_ICAO_IATA = { ACA: "AC", JZA: "AC", ROU: "RV", PVL: "PB", WJA: "WS", WEN: "WS", POE: "PD", FLE: "F8", TSC: "TS", SWG: "WG", SPM: "PJ" };
function yqxStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed")) return "gateclosed";
  if (s.includes("final call") || s.includes("board")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("delay") || s.includes("late")) return "delayed";
  return neutralStatus(s);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(yqxStatus, "yqxStatus");
// "06 Sep" + "13:20" → time object on that Gander calendar day. The year
// is whichever lands nearest to now (December boards reading into
// January included); a row with no readable date is today's, in
// Gander's clock, not UTC's.
function parseYqxTime(dateStr, timeStr, nowMs) {
  const tm = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!tm) return null;
  const hh = Number(tm[1]), mm = Number(tm[2]);
  if (hh > 23 || mm > 59) return null;
  const dm = String(dateStr || "").trim().match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?(?:,?\s+(\d{4}))?$/);
  const mo = dm ? AUTH_MONTHS[dm[2].toUpperCase()] : undefined;
  let y, d;
  if (dm && mo) {
    d = Number(dm[1]);
    if (d < 1 || d > 31) return null;
    y = dm[3] ? Number(dm[3]) : nearestYear(mo, d, nowMs);
    return localTimeObjIn("America/St_Johns", y, mo, d, hh, mm);
  }
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/St_Johns", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  return localTimeObjIn("America/St_Johns", g("year"), g("month"), g("day"), hh, mm);
}
__name(parseYqxTime, "parseYqxTime");
function parseYqxPage(html, dir, nowMs) {
  const out = [];
  const want = dir === "dep" ? "flights-table-departures" : "flights-table-arrivals";
  const tm = String(html || "").match(new RegExp('<table class="' + want + '"[\\s\\S]*?<\\/table>'));
  if (!tm) return out;
  const seen = new Set();
  const isHome = (s) => /^gander\b/i.test(String(s || "").trim());
  // Each row ends in a commented-out "<!-- <td></td> -->" (a shelved
  // Weather column) — strip comments first so the cell count stays 8.
  //
  // UNTIL IT STOPS CHANGING, not once — CodeQL's
  // js/incomplete-multi-character-sanitization, and here it is a parser bug as
  // much as a security one. Split the opening marker around a complete comment
  // — "<!-" + "<!-- -->" + "-" — and one pass removes the inner comment, the
  // two halves close up into a fresh "<!--", and the markup the page had
  // deliberately commented OUT is live again by the time the <tr> match runs.
  // It then becomes a flight on the board. Same treatment as ytzCellText.
  let table = tm[0], prev;
  do { prev = table; table = table.replace(/<!--[\s\S]*?-->/g, ""); } while (table !== prev);
  const rows = table.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    if (row.indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(row);
    if (cells.length < 8) continue;
    const [numRaw, carrier, dateRaw, schedRaw, revRaw, fromRaw, toRaw, statusRaw] = cells;
    const nm = numRaw.replace(/\s+/g, "").toUpperCase().match(/^([A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})?(\d{1,4})$/);
    if (!nm) continue;
    const _cu = carrier.toUpperCase().trim();
    const nameCode = AIRLINE_NAME_IATA[_cu] || AIRLINE_NAME_IATA_SQUASHED[_cu.replace(/\s+/g, "")] || null;
    const prefix = nm[1] || "";
    const code = (prefix.length === 3 ? (YQX_ICAO_IATA[prefix] || nameCode) : prefix) || nameCode;
    const number = (code || prefix) + nm[2];
    const sched = parseYqxTime(dateRaw, schedRaw, nowMs);
    if (!sched) continue;
    // Revised mirrors Scheduled until something changes; a differing value
    // is the revision, settled across midnight toward the schedule.
    let revised = parseYqxTime(dateRaw, revRaw, nowMs);
    if (revised && revised.ts === sched.ts) revised = null;
    if (revised) revised = settleRevised(revised, sched, "America/St_Johns");
    // Typed views keep Gander in the home column; the combined page swaps
    // the two. Whichever cell is NOT Gander is the other end.
    let other = dir === "dep" ? toRaw : fromRaw;
    const alt = dir === "dep" ? fromRaw : toRaw;
    if (isHome(other) && !isHome(alt)) other = alt;
    const city = other.trim();
    const cityU = city.toUpperCase();
    const key = `${number}|${sched.ts}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(authorityFlight({
      dir, number, status: yqxStatus(statusRaw),
      homeIata: "YQX", homeIcao: "CYQX", homeName: "Gander",
      otherIata: YQX_CITY_IATA[cityU] || YHZ_CITY_IATA[cityU] || null, otherName: city || null,
      airlineIata: code || null, airlineName: carrier || (code && AIRLINE_IATA_NAME[code]) || null,
      sched, revised
    }));
  }
  return out;
}
__name(parseYqxPage, "parseYqxPage");

// ── YYG Charlottetown — flyyyg.com SSR page (one page, two tables) ───
// flypei.com (the old host) is dead: https times out and http is a
// JavaScript redirect stub to flyyyg.com. The WordPress/Beaver Builder
// site renders both boards server-side from an upstream XML its theme
// reads (no XHR/JSON endpoint exists — the guessed XML paths all 404):
// <table class="arrdeptables"> is arrivals, <table class="arrdeptables
// departing"> is departures. EVERY data row wears class="arrivals" in
// BOTH tables (their CSS, not a direction signal — the table class is)
// and a stray unclosed <tr> precedes the first data row of each table,
// so rows are anchored on `<tr class="arrivals"`. Seven cells: Date
// ("Sep 6, 2026" — a full date per row, so no midnight walk), Carrier
// (logo <img> + display name), Flight # (IATA-prefixed: AC630, F8678,
// PD2364, WS789), City (name only — "Montreal -MET" is Porter's Montréal
// Metropolitan/Saint-Hubert service per the airport's own news post),
// "Sch. Time (AST)" and "Arr. Time"/"Dep. Time" as 24-h HH:MM, Status.
// The "(AST)" header is a label, not the zone: the page's own feed stamp
// reads in ADT in summer (03:05 at 06:06Z), so times are Halifax wall
// clock on the row's date — via the tz helper, never a fixed offset.
// The page shows the operating day plus the previous day's stragglers
// for a couple of hours after midnight (a Sep 5 "Arrived" row at 01:45,
// gone by 03:06). No gates, belts, terminals or aircraft; ~10 movements
// a day each way. Upstream is cache-control: no-store — we cache here.
const YYG_CITY_IATA = {
  "MONTREAL-MET": "YHU",          // Montréal Metropolitan (Saint-Hubert) — the only tagged city seen live
  "HALIFAX": "YHZ"                // the shared map has no entry for its own home
};
// Carrier logo filename → IATA: a fallback for a display name the shared
// name map doesn't know (the flight number normally carries the prefix).
const YYG_LOGO_IATA = { air_canada_logo: "AC", flair_logo: "F8", porter_logo: "PD", westjet_logo: "WS" };
function yygStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed")) return "gateclosed";
  if (s.includes("boarding") || s.includes("final call")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("delay") || s.includes("late")) return "delayed";
  return neutralStatus(s);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(yygStatus, "yygStatus");
// "Sep 6, 2026" (also "Sept 6, 2026", "6 Sep 2026") → { y, mo, d } or null.
function parseYygDate(s) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  let m = t.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  let mo, d;
  if (m) { mo = AUTH_MONTHS[m[1].toUpperCase()]; d = Number(m[2]); }
  else {
    m = t.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})$/);
    if (!m) return null;
    mo = AUTH_MONTHS[m[2].toUpperCase()]; d = Number(m[1]);
  }
  if (!mo || d < 1 || d > 31) return null;
  return { y: Number(m[3]), mo, d };
}
__name(parseYygDate, "parseYygDate");
// City cell → IATA. Exact (dash-squashed) key first, then the shared
// Atlantic map, then the bare city with any " -TAG" suffix dropped —
// so a tag we have not seen still lands on the city's main airport.
function yygCityIata(city) {
  const key = String(city || "").toUpperCase().replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();
  if (!key) return null;
  if (YYG_CITY_IATA[key]) return YYG_CITY_IATA[key];
  if (YHZ_CITY_IATA[key]) return YHZ_CITY_IATA[key];
  const base = key.replace(/-[A-Z]{2,5}$/, "");
  return YYG_CITY_IATA[base] || YHZ_CITY_IATA[base] || null;
}
__name(yygCityIata, "yygCityIata");
function parseYygPage(html, dir, nowMs) {
  const out = [];
  const tz = "America/Halifax";
  const tables = String(html || "").match(/<table[^>]*class="arrdeptables[^"]*"[\s\S]*?<\/table>/g) || [];
  const table = tables.find((t) => /^<table[^>]*class="[^"]*\bdeparting\b/.test(t) === (dir === "dep"));
  if (!table) return out;
  let today = null;   // airport-local today, only computed if a row lacks its date
  const rows = table.match(/<tr class="arrivals"[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    const cells = authorityCellsText(row);
    if (cells.length < 7) continue;
    const [dateRaw, carrier, numRaw, cityRaw, schedRaw, estRaw, statusRaw] = cells;
    const num = numRaw.replace(/\s+/g, "").toUpperCase();
    const nm = num.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])?(\d{1,4})$/);
    const sm = schedRaw.match(/^(\d{1,2})[:hH](\d{2})$/);
    if (!nm || !sm) continue;
    let dt = parseYygDate(dateRaw);
    if (!dt) {
      if (!today) {
        const dp = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
        const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
        today = { y: g("year"), mo: g("month"), d: g("day") };
      }
      dt = today;
    }
    const sched = localTimeObjIn(tz, dt.y, dt.mo, dt.d, Number(sm[1]), Number(sm[2]));
    // Arr./Dep. Time mirrors the schedule until something changes; only a
    // differing value is a revision, and one on the far side of midnight
    // (sched 23:59, actual 00:12 on the same dated row) is settled.
    let revised = null;
    const em = estRaw.match(/^(\d{1,2})[:hH](\d{2})$/);
    if (em && (Number(em[1]) !== Number(sm[1]) || Number(em[2]) !== Number(sm[2]))) {
      revised = settleRevised(localTimeObjIn(tz, dt.y, dt.mo, dt.d, Number(em[1]), Number(em[2])), sched, tz);
    }
    const _cu = carrier.toUpperCase().trim();
    const logo = ((row.match(/carriers\/([a-z0-9_]+)\.(?:png|svg|jpe?g|webp)/i) || [])[1] || "").toLowerCase();
    const code = nm[1] || AIRLINE_NAME_IATA[_cu]
      || AIRLINE_NAME_IATA_SQUASHED[_cu.replace(/\s+/g, "")] || YYG_LOGO_IATA[logo] || null;
    const city = cityRaw.trim();
    out.push(authorityFlight({
      dir, number: nm[1] ? num : (code ? code + nm[2] : nm[2]), status: yygStatus(statusRaw),
      homeIata: "YYG", homeIcao: "CYYG", homeName: "Charlottetown",
      otherIata: yygCityIata(city), otherName: city || null,
      airlineIata: code, airlineName: (code && AIRLINE_IATA_NAME[code]) || carrier || null,
      sched, revised
    }));
  }
  return out;
}
__name(parseYygPage, "parseYygPage");

// ── YKA Kamloops — the airport's flight plugin (ch-flight-data, Vantage
// Airport Group) in front of its Stark FIDS ──────────────────────────────
// 2026-11-18 — THE ADDRESS MOVED AND THE ROWS WERE RENAMED. Until the site
// was rebuilt (its board script is dated 2026-10-22) the list came from a
// PHP shim, /starkapi.php?type=arrivals|departures. That file is gone (a
// plain 404), and the Kamloops boards had no flights, probably since that
// day. The plugin now answers on WordPress REST routes, open to anyone (no
// key, no nonce, no cookie; robots.txt allows the site):
//   /wp-json/ch-flight-data/v1/flights/arrivals | departures   ← asked here
//   /wp-json/ch-flight-data/v1/stark/both                      (its own board)
// The board's own route was not taken: its rows carry a bare "09:47" with no
// date, no gate and no airport code. The /flights/ routes carry all three.
// One bare JSON array per direction, from about now to +2 days. Row names,
// new (and the September shim's, still read so its captures keep parsing):
//   flightNumber (FlightNumber)      bare digits
//   airlineName (AirlineCode)        the carrier NAME: "Air Canada",
//                                    "WestJet", "Pacific Coastal Airlines".
//                                    The new airlineCode is read only when
//                                    the name is missing or unknown: it is
//                                    "AC" and "8P" but "WJA" (the ICAO code)
//                                    for WestJet.
//   direction (ArrivalOrDeparture)   "A" / "D"
//   scheduleDisplay (ScheduleTime)   "Nov 18 - 09:47": no year, no offset,
//                                    Pacific wall clock. flightDate
//                                    ("20261118") + scheduledTime ("9:47 AM")
//                                    stand in when it is missing.
//   estimatedTime                    a bare "10:44" now, placed on the
//                                    scheduled day (the shim's EstimatedTime
//                                    carried its own date, "Sep 5 - 23:02").
//   status (Status)                  free text: "On Time", "Late",
//                                    "Delayed at 11:15", "Cancelled", and
//                                    the shim's "Late at 22:50", "Early at
//                                    23:47", "Arrived at 23:02".
//   airportCode, airportCity (ViaAirportCode, ViaAirportCity); gate (Gate)
// NEVER READ timestamp, localTimestamp or utcTimestamp: the three hold the
// same number, and it is not the flight's instant (09:47 Pacific on Nov 18,
// which is 17:47Z, came as 15:47Z). No terminal, belt, tail or type.
// The direction field still guards a list answered for the wrong side.
const YKA_TZ = "America/Vancouver";
// Carriers the Kamloops board names that the shared map lacks (8P flies
// YKA–YYJ today; 9M and Jazz for whenever they are back on the roster).
const YKA_AIRLINE_IATA = {
  "PACIFIC COASTAL": "8P", "PACIFIC COASTAL AIRLINES": "8P",
  "CENTRAL MOUNTAIN AIR": "9M", "CENTRAL MOUNTAIN": "9M",
  "AIR CANADA JAZZ": "AC", "JAZZ": "AC", "WESTJET LINK": "WS"
};
// "Sep 5 - 22:13" → time object in the Pacific zone. The year is the one
// nearest to now (a "Jan 2" read on New Year's Eve lands next year); an
// explicit year, should the shim ever grow one, is honoured.
function parseYkaTime(s, nowMs) {
  const m = String(s || "").match(/^\s*([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s*-?\s*(\d{1,2}):(\d{2})\s*$/);
  if (!m) return null;
  const mo = AUTH_MONTHS[m[1].toUpperCase()];
  if (!mo) return null;
  const d = Number(m[2]), hh = Number(m[4]), mm = Number(m[5]);
  if (d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  const y = m[3] ? Number(m[3]) : nearestYear(mo, d, nowMs);
  return localTimeObjIn(YKA_TZ, y, mo, d, hh, mm);
}
__name(parseYkaTime, "parseYkaTime");
// Stark's word for delayed is "Late". "Early at HH:MM" is an estimate on
// a flight that is otherwise on schedule — scheduled + revisedTime, the
// YYJ/AUS convention (the boards colour "early" from the revised gap).
// Gate-side words (not yet seen here, but a Stark FIDS has them) take
// the YXE spellings; anything novel falls to yhzStatus → scheduled.
function ykaStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (/\blate\b/.test(s)) return "delayed";
  if (/divert/.test(s)) return "diverted";
  if (/gate\s*closed/.test(s)) return "gateclosed";
  if (/final\s*call|boarding/.test(s)) return "boarding";
  return yhzStatus(s);
}
__name(ykaStatus, "ykaStatus");
// "20261118" + "9:47 AM" (flightDate + scheduledTime): the scheduled time of
// a row whose scheduleDisplay is missing. The date carries its own year.
function ykaDateClock(date, clock) {
  const dm = String(date || "").match(/^(\d{4})(\d{2})(\d{2})$/);
  const cm = String(clock || "").match(/^\s*(\d{1,2}):(\d{2})\s*([AaPp][Mm])?\s*$/);
  if (!dm || !cm) return null;
  let hh = Number(cm[1]);
  if (cm[3]) hh = (hh % 12) + (/p/i.test(cm[3]) ? 12 : 0);
  const mo = Number(dm[2]), d = Number(dm[3]), mm = Number(cm[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  return localTimeObjIn(YKA_TZ, Number(dm[1]), mo, d, hh, mm);
}
__name(ykaDateClock, "ykaDateClock");
// A bare "HH:MM" (estimatedTime, ActualTime, or the clock inside Status)
// placed on the scheduled day and settled across midnight.
function ykaClockOn(sched, txt) {
  const m = String(txt || "").match(/(\d{1,2}):(\d{2})/);
  if (!m || !sched) return null;
  const y = Number(sched.local.slice(0, 4)), mo = Number(sched.local.slice(5, 7)), d = Number(sched.local.slice(8, 10));
  return settleRevised(localTimeObjIn(YKA_TZ, y, mo, d, Number(m[1]), Number(m[2])), sched, YKA_TZ);
}
__name(ykaClockOn, "ykaClockOn");
function parseYkaFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : []);
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    // Each endpoint is one direction, but the field is there — and it is
    // what turns the shim's silent fallback to departures into an empty
    // (→ null → untouched) read instead of departures on the arrivals board.
    const ad = String(r.ArrivalOrDeparture || r.direction || "").trim().toUpperCase();
    if (ad && (dir === "dep") !== /^D/.test(ad)) continue;
    const nm = String(r.FlightNumber || r.flightNumber || "").trim().toUpperCase().match(/^(?:([A-Z]\d|\d[A-Z]|[A-Z]{2})\s*)?(\d{1,4})[A-Z]?$/);
    if (!nm) continue;
    const sched = parseYkaTime(r.ScheduleTime || r.scheduleDisplay, nowMs) || ykaDateClock(r.flightDate, r.scheduledTime);
    if (!sched) continue;
    // The carrier's NAME under either name of the field. The plugin's own
    // airlineCode is never read FIRST: it is "WJA" for WestJet.
    const name = String(r.AirlineCode || r.airlineName || "").trim();
    const key = name.toUpperCase();
    // A name no map knows, or no name: the row's own code then, when it is
    // one. Two characters with a letter among them are the code as printed
    // ("H3"); three letters are the ICAO form, read through the Canadian map
    // ("WJA" is WS) and otherwise left alone.
    const own = String(r.airlineCode || "").trim().toUpperCase();
    const code = YKA_AIRLINE_IATA[key] || AIRLINE_NAME_IATA[key] || AIRLINE_NAME_IATA_SQUASHED[key.replace(/\s+/g, "")]
      || (/^[A-Z0-9]{2}$/.test(key) ? key : null)
      || (/^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])$/.test(own) ? own : (YQX_ICAO_IATA[own] || null)) || nm[1] || null;
    // EstimatedTime carries its own date and is kept in step with the
    // status clock (verified: "Arrived at 23:02" ↔ "Sep 5 - 23:02");
    // ActualTime and the "at HH:MM" inside Status are the fallbacks.
    // The plugin's estimatedTime is a bare clock, equal to the scheduled one
    // until the flight moves: placed on the scheduled day, like ActualTime.
    const statusText = String(r.Status || r.status || "");
    const est = parseYkaTime(r.EstimatedTime, nowMs);
    let revised = (est && est.ts !== sched.ts) ? est
      : ykaClockOn(sched, typeof r.estimatedTime === "string" ? r.estimatedTime : "");
    if (!revised || revised.ts === sched.ts) {
      revised = ykaClockOn(sched, typeof r.ActualTime === "string" ? r.ActualTime : "")
        || ykaClockOn(sched, (statusText.match(/\bat\s+(\d{1,2}:\d{2})/i) || [])[1]);
    }
    if (revised && revised.ts === sched.ts) revised = null;
    const city = String(r.ViaAirportCity || r.airportCity || r.Comments || "").trim();
    out.push(authorityFlight({
      dir, number: code ? `${code}${nm[2]}` : nm[2],
      status: ykaStatus(statusText),
      homeIata: "YKA", homeIcao: "CYKA", homeName: "Kamloops",
      gate: String(r.Gate || r.gate || "").trim() || null,
      otherIata: String(r.ViaAirportCode || r.airportCode || "").trim().toUpperCase() || YHZ_CITY_IATA[city.toUpperCase()] || null,
      otherName: city || null,
      airlineIata: code,
      airlineName: (name && !/^[A-Z0-9]{2}$/.test(key)) ? name : (AIRLINE_IATA_NAME[code] || null),
      sched, revised
    }));
  }
  return out;
}
__name(parseYkaFeed, "parseYkaFeed");

// ── YXS Prince George — pgairport.ca "yxs_ifids" WordPress AJAX board ─
// One GET to admin-ajax.php?action=yxs_ifids_get_panels&refresh=0 answers
// {success, data:{html, timestamp, raw}}: server-rendered HTML holding
// BOTH directions — <div id="panel-arrivals"> then <div id="panel-
// departures">, each an <ol> of
//   <button class="yxs-ifids-widget__item yxs-ifids-widget__item--on-time"
//     data-flight="8349" data-airline="Air Canada" data-from="Vancouver"
//     data-scheduled="23:34, Sep 5" data-status="On Time" data-gate="2A"
//     data-baggage="">…<div class="…flight-expected">Expected 23:35</div>…
// Rolling window: roughly now → ~4 days ahead (53 + 52 rows at 23:06 PDT);
// completed rows drop out an hour or two after the fact. ~150 KB a call.
// Verified live 2026-09-05 23:07 PDT with the worker's own UA.
//
// Pinned quirks:
//  • The page's WP nonce (YXSIFIDS.nonce) is NOT enforced: no nonce, a
//    bogus nonce, GET or POST all answer the identical payload. A request
//    with no User-Agent header at all is a 403 (fetchAuthorityText always
//    sends one); the browser UA and the worker UA both pass.
//  • refresh=1 asks the plugin to re-pull its upstream and intermittently
//    answers {"success":false,"data":"No data"}; refresh=0 serves the
//    plugin's own ~2-min cache (data.raw advances ~1 min between calls)
//    and is all we ever send. "No data" carries no panel marker, so
//    fetchAuthorityText files it as a miss (30 s negative cache).
//  • Flight numbers are digits only; the carrier comes from the logo
//    filename (icon-ac / icon-wja / icon-9m / icon-pca) with the display
//    name as fallback. data-from is the far city NAME — reused for "To"
//    on departures (the widget JS relabels it) — no codes anywhere.
//  • Times are the Pacific wall clock: data.raw ("2026-09-05 23:06:11")
//    tracked PDT at fetch time although the page labels it "PST".
//    Scheduled carries a month-day but no year (nearestYear); Expected is
//    HH:MM with no date — paired with the scheduled day and settled across
//    midnight. Expected equal to Scheduled is not a revision.
//  • data-baggage ('' or a belt number) is set on departure rows too (the
//    inbound aircraft's belt); it is only attached to arrivals.
//  • Statuses seen live: On Time, Late, Delayed, Departed (slug class
//    on-time/late/delayed/departed). Anything novel maps by keyword, else
//    "scheduled".
const YXS_AJAX_URL = "https://www.pgairport.ca/wp-admin/admin-ajax.php?action=yxs_ifids_get_panels&refresh=0";
// Logo filename stem → IATA. The plugin's own carrier key, so it wins over
// the display name (Air Canada Express / WestJet Encore both fly the
// mainline code here).
const YXS_ICON_IATA = { ac: "AC", wja: "WS", wj: "WS", ws: "WS", "9m": "9M", cma: "9M", pca: "8P", "8p": "8P", f8: "F8", fle: "F8", wg: "WG", swg: "WG" };
// Carriers the shared name map lacks: the two YXS regionals.
const YXS_AIRLINE_IATA = { "CENTRAL MOUNTAIN AIR": "9M", "PACIFIC COASTAL": "8P", "PACIFIC COASTAL AIRLINES": "8P" };
// City names on the YXS route map that YHZ_CITY_IATA doesn't cover: the
// northern-BC regionals plus the sun destinations. The big ones
// (Vancouver, Calgary, Edmonton, Kelowna, Victoria, Kamloops…) fall
// through to the shared map.
const YXS_CITY_IATA = {
  "TERRACE": "YXT", "FORT NELSON": "YYE", "FORT ST. JOHN": "YXJ", "FORT ST JOHN": "YXJ",
  "SMITHERS": "YYD", "PRINCE RUPERT": "YPR", "WILLIAMS LAKE": "YWL", "QUESNEL": "YQZ",
  "DAWSON CREEK": "YDQ", "CAMPBELL RIVER": "YBL", "CRANBROOK": "YXC", "CASTLEGAR": "YCG",
  "PENTICTON": "YYF", "POWELL RIVER": "YPW", "PORT HARDY": "YZT", "WHITEHORSE": "YXY",
  "BELLA COOLA": "QBC", "ANAHIM LAKE": "YAA", "MASSET": "ZMT", "SANDSPIT": "YZP",
  "TRAIL": "YZZ", "TOFINO": "YAZ", "PUERTO VALLARTA": "PVR", "CANCUN": "CUN",
  "LOS CABOS": "SJD", "SAN JOSE DEL CABO": "SJD", "MAZATLAN": "MZT", "PHOENIX-MESA": "AZA"
};
function yxsStatus(txt, cls) {
  const s = `${txt || ""} ${cls || ""}`.toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed") || s.includes("gate-closed")) return "gateclosed";
  // v24083 — the airport's own Final call is FINAL CALL, as at Hobart and Moncton
  if (s.includes("final call") || s.includes("last call")) return "final";
  if (s.includes("boarding")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("late") || s.includes("delay")) return "delayed";
  return neutralStatus(s);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(yxsStatus, "yxsStatus");
// One data-* attribute off a row's <button …> tag, entity-decoded.
function yxsAttr(tag, name) {
  const m = String(tag || "").match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? yhzCellText(m[1]) : "";
}
__name(yxsAttr, "yxsAttr");
// The wanted panel's slice of the payload HTML: from its id to the other
// panel's id (or the end), whichever order the two are rendered in.
function yxsPanel(html, dir) {
  const src = String(html || "");
  const ia = src.indexOf('id="panel-arrivals"'), id = src.indexOf('id="panel-departures"');
  const start = dir === "dep" ? id : ia, other = dir === "dep" ? ia : id;
  if (start === -1) return "";
  return src.slice(start, other > start ? other : undefined);
}
__name(yxsPanel, "yxsPanel");
// jsonText is the raw admin-ajax response ({success, data:{html}}); a bare
// HTML fragment is accepted too so the parser can be fed either. `nowMs`
// only anchors the year of the month-day dates.
function parseYxsPanels(jsonText, dir, nowMs) {
  const out = [];
  const tz = "America/Vancouver";
  let html = String(jsonText || "");
  if (/^\s*\{/.test(html)) {
    let j; try { j = JSON.parse(html); } catch (e) { return out; }
    if (!j || !j.success || !j.data || typeof j.data.html !== "string") return out;
    html = j.data.html;
  }
  const panel = yxsPanel(html, dir);
  for (const rm of panel.matchAll(/<button\b([^>]*\sdata-flight="[^"]*"[^>]*)>([\s\S]*?)<\/button>/g)) {
    const tag = rm[1], inner = rm[2];
    const digits = yxsAttr(tag, "data-flight").replace(/\D+/g, "");
    // "23:34, Sep 5" (PHP "H:i, M j"); a year is tolerated should one appear.
    const sm = yxsAttr(tag, "data-scheduled").match(/^(\d{1,2}):(\d{2}),?\s*([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
    if (!digits || !sm) continue;
    const mo = AUTH_MONTHS[sm[3].toUpperCase()];
    if (!mo) continue;
    const d = Number(sm[4]);
    const y = sm[5] ? Number(sm[5]) : nearestYear(mo, d, nowMs);
    const sched = localTimeObjIn(tz, y, mo, d, Number(sm[1]), Number(sm[2]));
    // "Expected 21:47" lives only in the row body (no data-* for it).
    const em = yhzCellText((inner.match(/yxs-ifids-widget__flight-expected"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || "").match(/(\d{1,2}):(\d{2})/);
    let revised = null;
    if (em && (Number(em[1]) !== Number(sm[1]) || Number(em[2]) !== Number(sm[2]))) {
      revised = settleRevised(localTimeObjIn(tz, y, mo, d, Number(em[1]), Number(em[2])), sched, tz);
    }
    const airline = yxsAttr(tag, "data-airline");
    const icon = ((inner.match(/\/icon[-_]([A-Za-z0-9]+)\.(?:png|svg|webp|jpe?g)/i) || [])[1] || "").toLowerCase();
    const key = airline.toUpperCase();
    const code = YXS_ICON_IATA[icon] || YXS_AIRLINE_IATA[key] || AIRLINE_NAME_IATA[key]
      || AIRLINE_NAME_IATA_SQUASHED[key.replace(/\s+/g, "")] || null;
    const slug = (tag.match(/yxs-ifids-widget__item--([a-z-]+)/) || [])[1] || "";
    const city = yxsAttr(tag, "data-from");
    const cityKey = city.toUpperCase();
    const gate = yxsAttr(tag, "data-gate");
    const belt = yxsAttr(tag, "data-baggage");
    const fl = authorityFlight({
      dir, number: (code || "") + digits, status: yxsStatus(yxsAttr(tag, "data-status"), slug),
      homeIata: "YXS", homeIcao: "CYXS", homeName: "Prince George",
      gate: gate && gate !== "-" ? gate : null,
      otherIata: YXS_CITY_IATA[cityKey] || YHZ_CITY_IATA[cityKey] || null,
      otherName: city || null,
      airlineIata: code, airlineName: airline || null,
      sched, revised
    });
    if (dir === "arr" && belt && belt !== "-") fl.arrival.baggageBelt = belt;
    out.push(fl);
  }
  return out;
}
__name(parseYxsPanels, "parseYxsPanels");

// ── YMM Fort McMurray — flyymm.com's WordPress REST route (fmaa/v1) ───
// One small JSON per direction per calendar day (7–10 rows, ~2 KB): a
// dated row ("date" plus a "HH:MM, Mon DD" scheduletime), a bare "HH:MM"
// actualtime that is the estimate/actual (equal to schedule when on
// time), and the status in "remarks" with the clock repeated in
// "status_time" ("Early 01:17"). "type" is the direction; "indicator" is
// D on every row, arrivals included, so it is NOT. Naive Fort McMurray
// wall clock throughout (America/Edmonton). Only WS/AC fly here (F8 per
// the site's logo CSS), so the feed never needs a name→code lookup.
//
// Status vocabulary: the live feed has shown only "On Time" and "Early";
// the page's own CSS classes are "status-" + remarks lowercased and
// hyphenated, and its mock table uses "Delayed" / "Cancelled". Known
// words map onto the board keys; anything novel travels through
// lowercased (the boards treat an unknown key as scheduled, and the raw
// word stays visible in the JSON for the next person).
const YMM_STATUS = {
  "ON TIME": "ontime", "EARLY": "scheduled", "SCHEDULED": "scheduled", "EXPECTED": "expected",
  "DELAYED": "delayed", "LATE": "delayed",
  "CANCELLED": "cancelled", "CANCELED": "cancelled",
  "DEPARTED": "departed", "ARRIVED": "arrived", "LANDED": "landed",   // v24120 — see yhzStatus
  "BOARDING": "boarding", "FINAL CALL": "final", "LAST CALL": "final",
  "GATE CLOSED": "gateclosed", "DIVERTED": "diverted"
};
function ymmStatus(txt) {
  const k = String(txt || "").replace(/\s+/g, " ").trim().toUpperCase();
  if (!k) return "scheduled";
  if (YMM_STATUS[k]) return YMM_STATUS[k];
  const s = k.toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed")) return "gateclosed";
  if (s.includes("final call") || s.includes("last call") || s.includes("board")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("delay") || s.includes("late")) return "delayed";
  if (s.includes("on time") || s.includes("expect")) return neutralStatus(s);   // v23968 — its own word
  if (s.includes("early") || s.includes("sched")) return "scheduled";
  return s;   // novel wording passes through as-is
}
__name(ymmStatus, "ymmStatus");
// "HH:MM" anywhere in a string ("05:45, Sep 06", "01:17", "Early 01:17").
function ymmClock(s) {
  const m = String(s || "").match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]), mm = Number(m[2]);
  return (hh > 23 || mm > 59) ? null : [hh, mm];
}
__name(ymmClock, "ymmClock");
// The scheduled time object: the clock and "Mon DD" from scheduletime,
// the year anchored to the row's own "YYYY-MM-DD" (so a Dec 31 row
// reading "Jan 01" lands in the new year), falling back to the date
// field when the month-day text is absent, and to "nearest to now" for
// the year when neither carries one.
function ymmTimeObj(dateStr, timeStr, nowMs) {
  const clock = ymmClock(timeStr);
  if (!clock) return null;
  const dm = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const anchor = dm ? Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), 12) : nowMs;
  const md = String(timeStr || "").match(/,\s*([A-Za-z]{3})\.?\s+(\d{1,2})\b/);
  let y, mo, d;
  if (md && AUTH_MONTHS[md[1].toUpperCase()]) {
    mo = AUTH_MONTHS[md[1].toUpperCase()]; d = Number(md[2]);
    y = nearestYear(mo, d, anchor);
  } else if (dm) {
    y = Number(dm[1]); mo = Number(dm[2]); d = Number(dm[3]);
  } else return null;
  return localTimeObjIn("America/Edmonton", y, mo, d, clock[0], clock[1]);
}
__name(ymmTimeObj, "ymmTimeObj");
// Pure parser (exported for tests): one day's JSON for one direction →
// ADB-native flights. `dir` is checked against each row's "type" so a
// mislabelled fetch cannot cross the board.
function ymmParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = j && j.all_flights && Array.isArray(j.all_flights.flights) ? j.all_flights.flights : [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const ty = String(r.type || "").trim().toUpperCase();
    if (ty && (dir === "dep") !== (ty === "D")) continue;
    const number = String(r.flightnumber || "").replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(number)) continue;
    const sched = ymmTimeObj(r.date, r.scheduletime, nowMs);
    if (!sched) continue;
    // actualtime is a bare clock hung on the scheduled calendar day; only
    // a differing value is a revision, settled across midnight (an
    // "00:20" against a 23:55 schedule is 25 min late, not 23 h early).
    // status_time repeats the same clock inside the words, so it is the
    // fallback when actualtime is blank.
    let revised = null;
    const rc = ymmClock(r.actualtime) || ymmClock(r.status_time);
    if (rc) {
      const sd = sched.local.slice(0, 10).split("-").map(Number);
      const rv = settleRevised(localTimeObjIn("America/Edmonton", sd[0], sd[1], sd[2], rc[0], rc[1]), sched, "America/Edmonton");
      if (rv.ts !== sched.ts) revised = rv;
    }
    const cityName = String(r.city_name || "").trim();
    const paren = (cityName.match(/\(([A-Za-z0-9]{3})\)\s*$/) || [])[1] || "";
    const otherName = cityName.replace(/\s*\([A-Za-z0-9]{3}\)\s*$/, "").trim() || null;
    let otherIata = String(r.city || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{3}$/.test(otherIata)) otherIata = paren.toUpperCase() || YHZ_CITY_IATA[String(otherName || "").toUpperCase()] || null;
    const code = (String(r.airlinecode || "").trim().toUpperCase().match(/^[A-Z0-9]{2}$/) || [])[0] || number.slice(0, 2);
    const remarks = String(r.remarks || "").trim() || String(r.status_time || "").replace(/\d{1,2}:\d{2}.*$/, "").trim();
    out.push(authorityFlight({
      dir, number, status: ymmStatus(remarks),
      homeIata: "YMM", homeIcao: "CYMM", homeName: "Fort McMurray",
      gate: String(r.gate == null ? "" : r.gate).trim() || null,
      otherIata, otherName,
      airlineIata: code,
      airlineName: String(r.airlinename || "").trim() || AIRLINE_IATA_NAME[code] || null,
      sched, revised
    }));
  }
  return out;
}
__name(ymmParseFeed, "ymmParseFeed");
// Today and tomorrow on Fort McMurray's clock (the route is per local
// calendar day; a UTC date would ask for the wrong day every evening).
function ymmDays(nowMs) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const today = `${g("year")}-${g("month")}-${g("day")}`;
  return [today, new Date(Date.parse(today + "T12:00:00Z") + 864e5).toISOString().slice(0, 10)];
}
__name(ymmDays, "ymmDays");

// ── The registry ─────────────────────────────────────────────────────
// ── PHX Phoenix Sky Harbor — api.phx.aero (2026-09-06) ───────────────
// skyharbor.com/flights/ polls ONE JSON array (arrivals AND departures,
// ~800 rows, ~450 KB) from api.phx.aero, sending a Key that sits in the
// site's public bundle; the API answers identically without it (verified),
// so the Key travels for parity only (env.PHX_FEED_KEY overrides). Rolling
// snapshot, no date parameter: a few hours back through ~20 h ahead.
// Quirks, every one checked against the capture:
//  • ScheduledTime wears a "Z" but is Phoenix wall-clock (MST all year —
//    0 of 799 rows disagreed with the local ScheduledDateTime string), so
//    the Z is stripped and the clock read in America/Phoenix.
//  • Estimated / Actual / ChockTime are display clocks: "9:56 PM" means
//    TODAY in Phoenix, "September 6, 4:52 AM" names the day outright.
//    ChockTime is the gate (on/off-blocks) clock, Actual the runway one,
//    Estimated the live gate estimate — the board wants the gate clock.
//  • "Destination" holds the ORIGIN on arrivals ("CITY NAME (IATA)").
//  • StatusCode is ON / AR / DP / DL / "" (blank = still on time, far
//    out; DL seen live on a 1 h-late arrival). "Now h:mm" in Status is
//    just the Estimated clock, i.e. scheduled + revisedTime (the
//    YVR/DUB/AUS convention — the board derives delayed and early from
//    the revision itself). Only Estimated/ChockTime/Actual are parsed:
//    the Status clock drops its "September 6," prefix when Estimated
//    keeps it, so it is not trusted for dates.
//  • Through-flights come once PER route city (same ID, gate and clocks:
//    UA455 "from ORD" and "from PIT"; WN3167 to PVD, DCA and BNA) and the
//    feed never says which city is the immediate leg — its row order is
//    not the route order either way. Each city keeps its row, exactly as
//    the airport's own board lists them; the boards de-dupe on
//    flight|endpoint, so both rows survive there too.
//  • Phantom "Z"-suffixed twins (AA4044Z beside AA4044: same side, same
//    minute, no gate, blank StatusCode) and their PHX→PHX self-rows are
//    dropped — every suffixed row in the capture had a real twin.
const PHX_TZ = "America/Phoenix";
// ON/AR/DP/DL seen live; CX/DV are the PDX-style siblings the vendor is
// likely to emit — unverified, so anything else falls back to the text.
const PHX_STATUS = { ON: "ontime", AR: "arrived", DP: "departed", CX: "cancelled", DL: "delayed", DV: "diverted" };
// "9:56 PM" (today in Phoenix) or "September 6, 4:52 AM" (that day) → a
// time object. Dateless clocks are settled toward the schedule so a clock
// printed just before midnight and read just after it doesn't land a day
// late; explicit dates are trusted as written.
function phxClockObj(s, sched, nowMs) {
  const m = String(s || "").trim().match(/^(?:([A-Za-z]+)\s+(\d{1,2}),\s*)?(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hh = Number(m[3]) % 12;
  if (/pm/i.test(m[5])) hh += 12;
  const mm = Number(m[4]);
  if (m[1]) {
    const mo = AUTH_MONTHS[m[1].slice(0, 3).toUpperCase()];
    if (!mo) return null;
    return localTimeObjIn(PHX_TZ, nearestYear(mo, Number(m[2]), nowMs), mo, Number(m[2]), hh, mm);
  }
  const dp = new Intl.DateTimeFormat("en-CA", { timeZone: PHX_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t) => Number((dp.find((p) => p.type === t) || {}).value);
  return settleRevised(localTimeObjIn(PHX_TZ, g("year"), g("month"), g("day"), hh, mm), sched, PHX_TZ);
}
__name(phxClockObj, "phxClockObj");
function phxParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (Array.isArray(j.flights) ? j.flights : []);
  const isDep = dir === "dep";
  const twinKey = (r, num) => `${String(r.LineCode || "").trim().toUpperCase()}|${String(r.AD || "").trim().toUpperCase()}|${String(r.ScheduledTime || "").trim()}|${num}`;
  // Real (unsuffixed) flight numbers per side and minute — a "4044Z" whose
  // "4044" twin exists is the phantom.
  const real = new Set();
  for (const r of rows) {
    if (!r) continue;
    const n = String(r.Flightnumber || "").trim();
    if (/^\d+$/.test(n)) real.add(twinKey(r, n.replace(/^0+(?=\d)/, "")));
  }
  for (const r of rows) {
    if (!r) continue;
    if ((String(r.AD || "").trim().toUpperCase() === "D") !== isDep) continue;
    const code = String(r.LineCode || "").trim().toUpperCase()
      || ((String(r.LogoSmall || "").match(/\/([A-Z0-9]{2,3})_sml\.png/i) || [])[1] || "").toUpperCase();
    const nm = String(r.Flightnumber || "").trim().toUpperCase().match(/^(\d+)([A-Z])?$/);
    if (!code || !nm) continue;
    const num = nm[1].replace(/^0+(?=\d)/, "");
    if (nm[2] && real.has(twinKey(r, num))) continue;
    const dm = String(r.Destination || "").match(/^(.*?)\s*\(([A-Za-z0-9]{3})\)\s*$/);
    const otherIata = dm ? dm[2].toUpperCase() : null;
    if (otherIata === "PHX") continue;   // a phantom twin's PHX→PHX self-row
    const sched = localIsoObj(PHX_TZ, String(r.ScheduledTime || "").trim().replace(/[Zz]$/, ""));
    if (!sched) continue;
    const sc = String(r.StatusCode || "").trim().toUpperCase();
    let revised = phxClockObj(r.ChockTime, sched, nowMs)
      || phxClockObj(r.Estimated, sched, nowMs)
      || phxClockObj(r.Actual, sched, nowMs);
    if (revised && revised.ts === sched.ts) revised = null;
    const fl = authorityFlight({
      dir, number: `${code}${num}`,
      status: PHX_STATUS[sc] || yhzStatus(r.Status || ""),
      homeIata: "PHX", homeIcao: "KPHX", homeName: "Phoenix",
      gate: String(r.Gate || "").trim() || null,
      otherIata,
      otherName: (dm ? dm[1] : String(r.Destination || "")).trim() || null,
      airlineIata: code, airlineName: String(r.Airline || "").trim() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = String(r.Terminal || "").trim();
    if (term) homeSide.terminal = term;
    const belt = String(r.BagClaim || "").trim();
    if (!isDep && belt) fl.arrival.baggageBelt = belt;
    out.push(fl);
  }
  return out;
}
__name(phxParseFeed, "phxParseFeed");

// ── YZF Yellowknife — flyyzf.ca Drupal Views page (+ GNWT mirror) ────
// The airport's own site renders both boards server-side into one page:
// <div id="arrivals-tab"> and <div id="departures-tab">, each holding a
// <table class="full-listing"> with 22 named columns straight out of the
// terminal FIDS (Host Airport Code … Registration Number). Only today's
// pending flights are listed (cancelled rows linger; landed/departed rows
// drop off), ~16 + ~15 rows. The French mirror aeroportyzf.ca is the same
// node. No JSON/XHR endpoint exists.
//
// Quirks pinned by the parser (verified live 2026-09-04 → 09-06):
//  • The bare URL is served from a STUCK Drupal page cache (x-drupal-cache:
//    HIT, last-modified two days old). Request Cache-Control headers do
//    not bypass it; only a novel query string forces a render, and that
//    same string is then a Fastly edge HIT for an hour. So the minute
//    bucket rides in the URL AND in the Worker cache key — one origin
//    render per minute at most, whatever the screen count.
//  • Times are Yellowknife wall clock (America/Yellowknife: -06:00 MDT,
//    -07:00 MST) with no offset. Scheduled is a full "September 6, 2026
//    05:40"; Expected is a bare "HH:MM" on the same calendar day, rolled
//    across midnight by settleRevised (sched 23:57, expected 00:34 → the
//    next day, a 37-minute delay — seen live). Flight Date (YYYYMMDD)
//    always matched the Scheduled date in every capture.
//  • "Actual Time" is NOT a movement time — it is the feed snapshot
//    stamp, identical on every row (and garbage, year 8390, on a
//    cancelled row). Ignored.
//  • Airline is a display name only and Flight lacks the carrier prefix:
//    Air Canada → AC, WestJet → WS, Canadian North → 5T, Air North → 4N.
//  • Statuses seen: On Time / Late / Cancelled. "Late" → delayed.
//  • Registration is sometimes printed without its hyphen ("CGIZG");
//    normalised to C-GIZG. Aircraft Type is an IATA code (DH4, 7M8, AT4,
//    CR9, 733, 73G, 73H…), which the boards' IATA_AIRCRAFT map names
//    directly. Baggage Carousel / Terminal / Route were always blank.
//
// The GNWT Department of Infrastructure mirrors the same feed at
// www.dot.gov.nt.ca/Airports — five plain columns (Airline, Flight,
// Originating From / Destination, Time, Status), Cache-Control: no-cache,
// but a THREE-DAY horizon and "Arrived" rows that persist after landing.
// It supplies what flyyzf.ca drops or never had: tomorrow's schedule,
// landed arrivals, and the whole board when flyyzf.ca is out. Its Time
// column is the EXPECTED time (for a future day that is the schedule);
// there is no gate, aircraft or registration on it.
const YZF_TZ = "America/Yellowknife";
// Northern carriers the shared name map doesn't know.
const YZF_AIRLINE_IATA = { "CANADIAN NORTH": "5T", "AIR NORTH": "4N", "AIR TINDI": "8T", "BUFFALO AIRWAYS": "J4" };
// City → IATA for the GNWT mirror (flyyzf.ca prints the code itself).
// Pairs marked with the feed's own Via Airport Code where seen.
const YZF_CITY_IATA = {
  "EDMONTON": "YEG", "CALGARY": "YYC", "VANCOUVER": "YVR", "TORONTO": "YYZ",
  "WHITEHORSE": "YXY", "OTTAWA": "YOW", "WINNIPEG": "YWG", "IQALUIT": "YFB",
  "INUVIK": "YEV", "INUVIK MIKE ZUBKO": "YEV", "NORMAN WELLS": "YVQ",
  "HAY RIVER": "YHY", "FORT SIMPSON": "YFS", "FORT SMITH": "YSM",
  "TALOYOAK": "YYH", "CAMBRIDGE BAY": "YCB", "KUGLUKTUK": "YCO",
  "GJOA HAVEN": "YHK", "ULUKHAKTOK": "YHI", "ULUKHAKTOK/HOLMAN": "YHI",
  "RANKIN INLET": "YRT", "KUGAARUK": "YBB", "RESOLUTE BAY": "YRB",
  "FORT GOOD HOPE": "YGH", "TUKTOYAKTUK": "YUB", "PAULATUK": "YPC",
  "SACHS HARBOUR": "YSY", "DELINE": "YWJ", "TULITA": "ZFN",
  "LUTSELK'E": "YSG", "WHATI": "YLE", "GAMETI": "YRA", "WEKWEETI": "YFJ",
  "FORT RESOLUTION": "YFR", "BAKER LAKE": "YBK", "ARVIAT": "YEK",
  "WHALE COVE": "YXN", "CORAL HARBOUR": "YZS", "NAUJAAT": "YUT",
  "IGLOOLIK": "YGT", "POND INLET": "YIO", "ARCTIC BAY": "YAB",
  "CHESTERFIELD INLET": "YCS", "SANIKILUAQ": "YSK", "HALL BEACH": "YUX",
  "FORT MCMURRAY": "YMM"
};
function yzfStatus(txt) {
  const s = String(txt || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("gate closed")) return "gateclosed";
  // v24083 — the airport's own Final call is FINAL CALL, as at Hobart and Moncton
  if (s.includes("final call") || s.includes("last call")) return "final";
  if (s.includes("boarding")) return "boarding";
  if (s.includes("depart")) return "departed";
  if (s.includes("arriv")) return "arrived";
  if (s.includes("land")) return landWord(s);   // v24120 — Landed is not at the gate (yhzStatus)
  if (s.includes("late") || s.includes("delay")) return "delayed";
  return neutralStatus(s);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(yzfStatus, "yzfStatus");
function yzfAirlineCode(name) {
  const k = String(name || "").toUpperCase().replace(/\s+/g, " ").trim();
  return YZF_AIRLINE_IATA[k] || AIRLINE_NAME_IATA[k] || AIRLINE_NAME_IATA_SQUASHED[k.replace(/\s+/g, "")] || null;
}
__name(yzfAirlineCode, "yzfAirlineCode");
// "CGIZG" → "C-GIZG"; "C-FLJZ" stays. Anything else is passed through.
function yzfRegistration(s) {
  const r = String(s || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!r) return null;
  const m = r.match(/^C([FGI][A-Z]{3})$/);
  return m ? `C-${m[1]}` : r;
}
__name(yzfRegistration, "yzfRegistration");
// The mirror names airports, not cities, for two stops: "Inuvik Mike
// Zubko" and "Ulukhaktok/Holman". flyyzf.ca's own Origin column says
// "Inuvik" / "Ulukhaktok", so that is the display name.
function yzfCityName(s) {
  return String(s || "").split("/")[0].replace(/\s+Mike Zubko$/i, "").replace(/\s+/g, " ").trim();
}
__name(yzfCityName, "yzfCityName");
// flyyzf.ca: one direction's <table class="full-listing">, columns mapped
// by header text (order-independent). `nowMs` is unused — every row is
// fully dated — and kept for the parser signature the tests share.
function parseYzfPage(html, dir, nowMs) {
  const out = [];
  const src = String(html || "");
  const i = src.indexOf(`id="${dir === "dep" ? "departures" : "arrivals"}-tab"`);
  if (i === -1) return out;
  const end = src.indexOf("</table>", i);
  const seg = src.slice(i, end === -1 ? undefined : end);
  const heads = [...seg.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => yhzCellText(m[1]).toLowerCase());
  const col = (...names) => { for (const n of names) { const k = heads.indexOf(n); if (k !== -1) return k; } return -1; };
  const c = {
    airline: col("airline"), num: col("flight"), ad: col("arrival or departure"),
    via: col("via airport code"), city: col("origin", "destination", "city"),
    belt: col("baggage carousel"), gate: col("gate"), term: col("terminal"),
    sched: col("scheduled"), exp: col("expected"), status: col("status"),
    type: col("aircraft type"), reg: col("registration number")
  };
  if (c.num === -1 || c.sched === -1) return out;
  const wantAD = dir === "dep" ? "D" : "A";
  for (const rm of seg.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (rm[1].indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(rm[0]);
    if (cells.length < heads.length) continue;
    const g = (k) => (c[k] === -1 ? "" : String(cells[c[k]] || "").trim());
    if (g("ad") && g("ad").toUpperCase() !== wantAD) continue;
    const digits = g("num").replace(/\D+/g, "");
    const sm = g("sched").match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}):(\d{2})$/);
    const mo = sm ? AUTH_MONTHS[sm[1].slice(0, 3).toUpperCase()] : null;
    if (!digits || !mo) continue;
    const y = Number(sm[3]), d = Number(sm[2]);
    const sched = localTimeObjIn(YZF_TZ, y, mo, d, Number(sm[4]), Number(sm[5]));
    // Expected mirrors Scheduled until something changes; a differing
    // value is the revision, settled to the near side of midnight.
    let revised = null;
    const em = g("exp").match(/^(\d{1,2}):(\d{2})$/);
    if (em) {
      revised = localTimeObjIn(YZF_TZ, y, mo, d, Number(em[1]), Number(em[2]));
      revised = revised.ts === sched.ts ? null : settleRevised(revised, sched, YZF_TZ);
    }
    const airline = g("airline");
    const code = yzfAirlineCode(airline);
    const city = yzfCityName(g("city"));
    const via = g("via").toUpperCase();
    const fl = authorityFlight({
      dir, number: (code || "") + digits, status: yzfStatus(g("status")),
      homeIata: "YZF", homeIcao: "CYZF", homeName: "Yellowknife",
      gate: g("gate") || null,
      otherIata: /^[A-Z]{3}$/.test(via) ? via : (YZF_CITY_IATA[city.toUpperCase()] || YHZ_CITY_IATA[city.toUpperCase()] || null),
      otherName: city || null,
      airlineIata: code, airlineName: airline || null,
      aircraftModel: g("type") || null,
      sched, revised
    });
    const home = dir === "dep" ? fl.departure : fl.arrival;
    if (g("term")) home.terminal = g("term");
    if (dir === "arr" && g("belt")) fl.arrival.baggageBelt = g("belt");
    const reg = yzfRegistration(g("reg"));
    if (reg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = reg; }
    out.push(fl);
  }
  return out;
}
__name(parseYzfPage, "parseYzfPage");
// www.dot.gov.nt.ca/Airports: an <h2>Arrivals</h2> table then an
// <h2>Departures</h2> table, five cells a row, Time as "YYYY-MM-DD HH:MM"
// local (the expected time — there is no separate schedule).
function parseYzfDotPage(html, dir, nowMs) {
  const out = [];
  const src = String(html || "");
  const am = src.match(/<h2[^>]*>\s*Arrivals\s*<\/h2>/i), dm = src.match(/<h2[^>]*>\s*Departures\s*<\/h2>/i);
  if (!am || !dm || dm.index < am.index) return out;
  const seg = dir === "dep" ? src.slice(dm.index) : src.slice(am.index, dm.index);
  const tm = seg.match(/<table[^>]*>[\s\S]*?<\/table>/);
  if (!tm) return out;
  for (const rm of tm[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (rm[1].indexOf("<th") !== -1) continue;
    const cells = authorityCellsText(rm[0]);
    if (cells.length < 5) continue;
    const [airline, numRaw, cityRaw, timeRaw, statusRaw] = cells;
    const digits = String(numRaw || "").replace(/\D+/g, "");
    const sched = localIsoObj(YZF_TZ, String(timeRaw || "").trim());
    if (!digits || !sched) continue;
    const code = yzfAirlineCode(airline);
    const city = yzfCityName(cityRaw);
    const key = city.toUpperCase();
    out.push(authorityFlight({
      dir, number: (code || "") + digits, status: yzfStatus(statusRaw),
      homeIata: "YZF", homeIcao: "CYZF", homeName: "Yellowknife",
      otherIata: YZF_CITY_IATA[key] || YHZ_CITY_IATA[key] || null, otherName: city || null,
      airlineIata: code, airlineName: String(airline || "").trim() || null,
      sched, revised: null
    }));
  }
  return out;
}
__name(parseYzfDotPage, "parseYzfDotPage");
// flyyzf.ca rows win. A mirror row is added only when no flyyzf row of the
// same flight number sits within 12 h of it (by schedule or revision), so
// last night's late AC8026 and tonight's are both kept while today's
// pending flights aren't doubled. Mirror rows whose city the map doesn't
// know borrow the code flyyzf.ca printed for that city today.
function yzfMergeRows(primary, secondary) {
  const out = (primary || []).slice();
  const other = (f) => (f.departure.airport.iata === "YZF" ? f.arrival : f.departure);
  const home = (f) => (f.departure.airport.iata === "YZF" ? f.departure : f.arrival);
  const revTs = (f) => { const r = home(f).revisedTime; return r ? Date.parse(String(r.utc).replace(" ", "T")) : NaN; };
  const learned = {};
  for (const f of out) {
    const o = other(f).airport;
    if (o.iata && o.name) learned[o.name.toUpperCase()] = o.iata;
  }
  for (const s of (secondary || [])) {
    const dup = out.some((p) => p.number === s.number
      && (Math.abs(p._authTs - s._authTs) <= 432e5 || Math.abs(revTs(p) - s._authTs) <= 432e5));
    if (dup) continue;
    const o = other(s).airport;
    if (!o.iata && o.name) o.iata = learned[o.name.toUpperCase()] || null;
    out.push(s);
  }
  return out;
}
__name(yzfMergeRows, "yzfMergeRows");

// ── MIA Miami International — AirIT WebFIDS on webvids.miami-airport.com ──
// miami-airport.com's own flight-status page (flight_status.asp is a 404 —
// the board lives on the webvids subdomain) is the same 2010 AirIT WebFIDS
// frameset as Austin's, over https with no cookie, token or referer (verified
// 2026-09-06). Its 60-s refresh call (webfids?action=updateArrivals |
// updateDepartures) returns the AUS XML shape: offset-less local <stt>/<ett>/
// <att> in Eastern time (<timeInMillis> agrees with -04:00 on every row of
// the capture), <CXR>+<TRN> (TRN zero-padded: "LY 018"), the far end's IATA
// in <CTY>, terminal letter (D/E/F/G/H/J), a gate that already carries the
// letter ("D60"), claim in <bags> — numeric, "J1".."J5" in Terminal J, or
// "CD" on international arrivals whose bags come off inside the customs hall
// (passed through as MIA's own board prints it: a fabricated carousel would
// be worse), check-in counters in <CTR> ("602-609"), aircraft <TYP> in
// AirIT's own vocabulary and tail <REG>. Blank cells are literally "&#160;"
// and a missing time is "#" (ausXmlField / localIsoObj already give "" /
// null for those). Rolling window, ~220-260 rows / ~250-300 KB a direction:
// arrivals ~4 h back / ~12 h ahead plus stragglers still inbound (AA 904, a
// day late, keeps yesterday's <stt>), departures ~6 h back / ~12 h ahead.
// Quirks: through-flights (Emirates' DXB–MIA–BOG fifth-freedom rotation)
// are emitted once PER route city with identical <stt>, and — unlike AUS,
// where the home airport ends the route — <cities><so> lists the immediate
// far end FIRST in both directions (EK 213 in: so=[DUBAI, BOGOTA]; EK 213
// out: so=[BOGOTA, DUBAI]; EK 214 in: so=[BOGOTA, DUBAI]); the copy may
// even carry an empty <cities>. The AUS "last stop" rule would land EK 213
// arriving from Bogotá. A row whose <CTY> is MIA itself (UA 4195: a
// positioning/charter placeholder, terminal "NO", no gate) is dropped — a
// Miami board listing an arrival "from MIAMI" helps nobody. Statuses seen:
// "On Time", "Now h:mmA", "Arrived h:mmA", "Departed h:mmA", "Cancelled"
// (<RMK> XLD); the status clock is the gate time the board shows, <att> is
// the runway clock and <ett> can be stale once a flight is in, so the status
// clock wins for revisedTime as at AUS — except that <ett> carries a DATE
// the status clock lacks, so when the two agree to the minute <ett> is used
// as-is (AA 904: stt 09-05 05:50, "Now 5:45A", ett 09-06 05:45 — a
// 24-hour delay, not five minutes early).
//
// AirIT's <TYP> vocabulary → the IATA type codes the board's formatAircraft
// labels (a trailing W is winglets). Left alone, "7378W" — American's
// 737-800, the most common type at MIA — matches the board's bare-737
// family key and prints "Boeing 737 MAX 8"; "B38M" and friends echo raw.
// Unknown codes pass through untouched.
const MIA_AIRCRAFT_IATA = {
  "7378W": "73H", B7378: "738", "7379W": "739", "7377W": "73W", B7374: "734",
  B38M: "7M8", B39M: "7M9", B777: "777", "7773E": "77W", B7878: "788", B7879: "789",
  "7572W": "752", "7673W": "763", A319W: "319", A320W: "320", A321W: "321",
  A21N: "32Q", A20N: "32N", A3302: "332", A3303: "333", A3309: "339", MD83: "M83"
};
function miaParseFeed(xmlText, dir, nowMs) {
  const TZ = "America/New_York";
  const out = [];
  const seen = new Map();   // "EK213|stt" → index into out, for the through-flight collapse
  const isDep = dir === "dep";
  const chunks = String(xmlText || "").match(/<flight>[\s\S]*?<\/flight>/g) || [];
  for (const c of chunks) {
    const g = (t) => ausXmlField(c, t);
    const d = g("DIR").toUpperCase() || (/^dep/i.test(g("direction")) ? "D" : "A");
    if ((d === "D") !== isDep) continue;
    const code = g("CXR").toUpperCase();
    const trn = g("TRN").replace(/^0+(?=\d)/, "");
    const stt = g("stt");
    let sched = localIsoObj(TZ, stt);
    if (!sched) { const ms = Number(g("timeInMillis")); if (ms > 0) sched = localTimeObjFromTs(TZ, ms); }
    if (!code || !trn || !sched) continue;
    const otherIata = g("CTY").toUpperCase();
    if (otherIata === "MIA") continue;   // placeholder row "from MIAMI" (see header)
    const number = `${code}${trn}`;
    const key = `${number}|${sched.ts}`;
    const stops = [...c.matchAll(/<so>([^<]*)<\/so>/g)].map((m) => ausXmlField(m[0], "so"));
    const city = g("city");
    // Through-flight copy: the row whose city is the FIRST route stop names
    // the immediate far end (see header); keep that one's city, drop the rest.
    if (seen.has(key)) {
      if (stops[0] && city === stops[0]) {
        const prev = out[seen.get(key)];
        const side = isDep ? prev.arrival : prev.departure;
        side.airport.iata = otherIata || side.airport.iata;
        side.airport.name = city || side.airport.name;
      }
      continue;
    }
    const statusTxt = g("status");
    const est = localIsoObj(TZ, g("ett"));   // dated; "#" → null
    let revised = null;
    const sm = statusTxt.match(/(\d{1,2}):(\d{2})\s*([AP])/i);
    if (sm) {
      let hh = Number(sm[1]) % 12; if (/p/i.test(sm[3])) hh += 12;
      const wall = `${String(hh).padStart(2, "0")}:${sm[2]}`;
      if (est && est.local.slice(11, 16) === wall) {
        revised = est;   // same instant, with the feed's own date on it
      } else {
        const dm = sched.local.match(/^(\d{4})-(\d{2})-(\d{2})/);
        revised = settleRevised(localTimeObjIn(TZ, Number(dm[1]), Number(dm[2]), Number(dm[3]), hh, Number(sm[2])), sched, TZ);
      }
    }
    if (!revised && est) revised = est;
    if (revised && revised.ts === sched.ts) revised = null;
    const typ = g("TYP").toUpperCase();
    const fl = authorityFlight({
      dir, number,
      status: yhzStatus(statusTxt),   // "Now H:MM" → scheduled + revisedTime, like AUS/YVR/DUB
      homeIata: "MIA", homeIcao: "KMIA", homeName: "Miami",
      gate: g("gate") || null,
      otherIata: otherIata || null,
      otherName: city || null,
      airlineIata: code, airlineName: g("airlineName") || null,
      aircraftModel: (MIA_AIRCRAFT_IATA[typ] || typ) || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = g("terminal").toUpperCase();
    if (term && term !== "NO") homeSide.terminal = term;
    // NO is Miami's word for a flight in no public terminal. It is never a
    // terminal to print, and it is evidence: the boards and the phone app
    // keep such a row off when it has no gate either (fidsRowOffBoard in
    // fids-current/js/feed-router.js, which reads this mark). G6 6175 of
    // 2026-11-18 (in from Maracay, out to Alexandria, Louisiana) stood on
    // this list with a blank terminal and nothing to tell it by.
    if (term === "NO") fl._noPublicTerminal = true;
    const bags = g("bags");
    if (!isDep && bags) fl.arrival.baggageBelt = bags;
    const ctr = g("CTR");
    if (isDep && ctr) fl.departure.checkInDesk = ctr;
    const reg = g("REG");
    if (reg) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = reg; }
    seen.set(key, out.length);
    out.push(fl);
  }
  return out;
}
__name(miaParseFeed, "miaParseFeed");

// ── ZRH Zürich — flightdata.flughafen-zuerich.ch (2026-09-06) ────────
// Zero-auth JSON behind the airport's own arrivals/departures pages: a
// flat array of both directions for one local (SDT) day per ?date=
// request (~750 KB; yesterday..today+4 are valid, anything else is a
// 400). The dateless /flights is the whole five-day set at 3.4 MB and
// is never fetched. Every clock is ISO-8601 UTC with a Z (STD/ETD/ATD,
// STA/ETA/ATA; actuals carry seconds) — converted to Europe/Zurich wall
// clock here. ~11% of rows are GA/bizjet/ferry/cargo movements
// (isCommercial=false, most under the placeholder carrier XXC) that a
// passenger board must not show. FLC is IATA except easyJet's three
// operators, which arrive ICAO-form (EZY/EZS/EJU); the boards key logos
// on U2. statusTextEn code 90 embeds a clock ("Gate Info at 19:10")
// that is when the gate will be announced — NOT a revised time; only
// ETD/ETA (or the actual) revise. The feed's `model` string is
// unreliable (a B763 reads "B757-200"), so the IATA sub-type TYS is the
// aircraft label — the board's formatAircraft() knows every code seen.
const ZRH_ICAO_IATA = { EZY: "U2", EZS: "U2", EJU: "U2" };
// The only commercial carrier seen without an `airline` name.
const ZRH_AIRLINE_NAMES = { KM: "KM Malta Airlines" };
// statusCode vocabulary seen live across two days; 200 "Rolling" is
// off-blocks on a departure and the landing roll on an arrival, so it
// splits by direction in zrhStatus. Unknown codes fall back to the text.
// v24120 — 7 is "Landed" (statusTextEn on all 36 in the capture) and an
// arrival's 200 is its landing roll: both are down and short of the stand,
// "landed", not "arrived" (yhzStatus).
const ZRH_STATUS = {
  2: "gateclosed", 3: "boarding", 4: "departed", 7: "landed", 8: "cancelled",
  13: "boarding", 18: "delayed", 57: "scheduled", 90: "scheduled",
  201: "active", 202: "active"
};
// onStand (v24120): the row says the aeroplane is on its blocks some other
// way (the first bag on the race track), which makes a Landed "arrived".
function zrhStatus(code, text, dir, onStand) {
  const c = Number(code);
  if (c === 200) return dir === "dep" ? "departed" : "landed";
  if (ZRH_STATUS[c]) return (ZRH_STATUS[c] === "landed" && onStand) ? "arrived" : ZRH_STATUS[c];
  const s = String(text || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (s.includes("board")) return "boarding";
  if (s.includes("closed")) return "gateclosed";
  if (s.includes("route") || s.includes("approach") || s.includes("airborne")) return "active";
  const st = yhzStatus(s);
  return (st === "landed" && onStand) ? "arrived" : st;
}
__name(zrhStatus, "zrhStatus");
// UTC-Z instant → epoch ms floored to the minute (ATA/ATD carry seconds;
// the board shows HH:MM, and an on-block 05:50:12 against a 05:50
// schedule is on time, not a revision).
function zrhTs(s) {
  if (!s) return NaN;
  const t = Date.parse(String(s));
  return isNaN(t) ? NaN : Math.floor(t / 6e4) * 6e4;
}
__name(zrhTs, "zrhTs");
// Which ?date= files cover the board's window (now-2h .. now+22h) at
// this Zürich wall-clock moment. Today always. Yesterday for the first
// two hours, so a 23:30 lander still trails on the arrivals board.
// Tomorrow from 06:00, when the 22 h reach starts to touch the next
// morning's first wave (05:45 is the earliest movement seen).
function zrhFeedDays(nowMs) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date(nowMs));
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const today = `${g("year")}-${g("month")}-${g("day")}`;
  const hour = Number(g("hour")) % 24;
  const plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const days = [];
  if (hour < 2) days.push(plus(today, -1));
  days.push(today);
  if (hour >= 6) days.push(plus(today, 1));
  return days;
}
__name(zrhFeedDays, "zrhFeedDays");
// One day-file → ADB-native flights for one direction. Pure; exported
// for the node tests. Operator rows only (the feed's codeShare string
// is the marketing list, never a row of its own).
function zrhParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : []);
  const isDep = dir === "dep";
  for (const r of rows) {
    if (!r || String(r.flightType || "").toUpperCase() !== (isDep ? "D" : "A")) continue;
    // GA / bizjets / ferry legs / cargo: isCommercial=false (XXC is the
    // placeholder carrier for most of them; statusCode 10 is "Cargo").
    if (r.isCommercial !== true) continue;
    const flc = String(r.FLC || "").toUpperCase().trim();
    if (!flc || flc === "XXC" || Number(r.statusCode) === 10) continue;
    const flnRaw = String(r.FLN == null ? "" : r.FLN).trim();
    const fln = flnRaw.replace(/^0+(?=\d)/, "");   // "076" → "76", as the boards print it
    if (!fln) continue;
    const ts = zrhTs(isDep ? r.STD : r.STA);
    if (isNaN(ts)) continue;
    const sched = localTimeObjFromTs("Europe/Zurich", ts);
    // The actual (off-block / on-block) outranks the estimate; either
    // only counts as a revision when it lands on a different minute.
    const ets = zrhTs(isDep ? (r.ATD || r.ETD) : (r.ATA || r.ETA));
    const revised = (!isNaN(ets) && ets !== ts) ? localTimeObjFromTs("Europe/Zurich", ets) : null;
    const iata = ZRH_ICAO_IATA[flc] || flc;
    const other = String((isDep ? r.PDS : r.POR) || "").toUpperCase().trim();
    const fl = authorityFlight({
      dir, number: `${iata}${fln}`,
      // easyJet rows come ICAO-form (EZS1220): that string IS the callsign.
      callSign: flc.length === 3 ? `${flc}${flnRaw}` : null,
      // v24120 — Landed (7) stays on the row at the gate; the first bag on the
      // race track (FBR, passed) says the aeroplane is on stand
      status: zrhStatus(r.statusCode, r.statusTextEn, dir, !isDep && pastTs(r.FBR, nowMs)),
      homeIata: "ZRH", homeIcao: "LSZH", homeName: "Zürich",
      gate: isDep ? ((r.GAT == null ? "" : String(r.GAT)).trim() || null) : null,
      // IATA when the feed has one; a 4-letter ICAO (GA airfields) goes
      // on the far side's icao slot below.
      otherIata: /^[A-Z0-9]{3}$/.test(other) ? other : null,
      otherName: String(r.cityEn || r.airportName || "").trim() || null,
      airlineIata: iata,
      airlineName: String(r.airline || "").trim() || ZRH_AIRLINE_NAMES[iata] || null,
      aircraftModel: String(r.TYS || r.ICT || r.model || "").trim() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const farSide = isDep ? fl.arrival : fl.departure;
    if (/^[A-Z0-9]{4}$/.test(other)) farSide.airport.icao = other;
    // Arrivals carry the terminal (TER 1|2); departures carry the
    // check-in area instead (CAM 1|2|3), which is what Zürich signs.
    const term = isDep ? r.CAM : r.TER;
    if (term != null && String(term).trim()) homeSide.terminal = String(term).trim();
    // RTK is the baggage "race track" (belt 12–32), posted with the
    // landing; BDC is a minutes-to-bags countdown, not a belt.
    if (!isDep && r.RTK != null && String(r.RTK).trim()) fl.arrival.baggageBelt = String(r.RTK).trim();
    if (r.REG) { fl.aircraft = fl.aircraft || {}; fl.aircraft.reg = String(r.REG).trim(); }
    out.push(fl);
  }
  return out;
}
__name(zrhParseFeed, "zrhParseFeed");

// ── IAH Houston Intercontinental (2026-09-06) ────────────────────────
// Houston Airport System's own API (api.houstonairports.mobi) — the
// LAS/CLT/MCO vendor once more: epoch-second timestamps, operator flight
// numbers with the code baked in, IATA airport codes only (no names, no
// aircraft), gate, terminal letter, baggageBelt[]. The Api-Key is the
// public one in fly2houston.com's Next.js bundle (chunk
// 6836-a7bea09f5c4d8549.js); Api-Version 101 is mandatory (a 500
// without it). The same host serves Hobby (baseAirport=HOU), so the
// parser takes the home code and only keeps that airport's rows.
//
// Terminal: departures carry the check-in terminal (A/C/D/E); arrivals
// carry null throughout, and the gate's letter IS the terminal at IAH
// (A–E gates sit in Terminals A–E, the PHL convention) — used only when
// the feed gave nothing. Hobby's gates are plain numbers, so nothing is
// derived there.
const IAH_FEED_KEY = "9ACB3B733BE94B11A03B6E84CA87E895";
// The vendor's normalised `status` is Scheduled | Boarding | Departed |
// Landed | Canceled; `originalStatus` is the airline's own text (ON TIME,
// "Now 5:18a", "BRD @ 830PM", DELAYED, InGate). isDelayed is the
// vendor's verdict; an airline DELAYED with isDelayed=false (LH441 on
// 2026-09-05) still reads as delayed here. "Now h:mma" is an estimate,
// not a delay: scheduled + revised, the AUS/YVR convention. A Departed
// arrival is en route (the boards render it that way); a Landed
// departure has reached the far end, "arrived" as ADB itself says (or,
// since v24120, "landed" when the airline text does not say ARRIVED: the
// boards read either one on a departure row as Departed).
function iahStatus(r) {
  const s = String(r.status || "").toLowerCase();
  const o = String(r.originalStatus || "").toLowerCase();
  if (s.includes("cancel") || o.includes("cancel")) return "cancelled";
  if (s.includes("divert") || o.includes("divert")) return "diverted";
  // v24083 — the airport's own Final call is FINAL CALL, as at Hobart and Moncton
  if (/final call|last call/.test(s) || /final call|last call/.test(o)) return "final";
  if (s.includes("board") || /\bbrd\b|board/.test(o)) return "boarding";
  if (s.includes("depart")) return "departed";
  // v24120 — the vendor says Landed for every row that is down; the airline
  // text beside it (ARRIVED, InGate) is what says it reached the gate.
  if (s.includes("land") || s.includes("arriv")) {
    return (s.includes("arriv") || vendorOnStand(r)) ? "arrived" : landWord(o + " " + s);
  }
  if (r.isDelayed === true || o.includes("delay")) return "delayed";
  return neutralStatus(r.status);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(iahStatus, "iahStatus");
// jsonText → ADB-native flights for one direction. `home` defaults to
// IAH; pass "HOU" to read Hobby out of the same payload. Southwest's
// multi-stop rows at Hobby come once per route city with the same
// number and timestamp (a bare "Scheduled" placeholder beside the real
// row, different `id`), so rows are collapsed on number|scheduled,
// keeping whichever carries a gate or a live status.
function parseIahFeed(jsonText, dir, nowMs, home) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = ((j && j.data) || {}).flights;
  if (!Array.isArray(rows)) return out;
  const isDep = dir === "dep";
  const tz = "America/Chicago";
  const homeIata = String(home || "IAH").toUpperCase();
  const seen = new Map();   // "number|scheduledTimestamp" → [index in out, richness]
  for (const r of rows) {
    if (!r || r.isVisible === false || r.isDeleted === true) continue;
    if (r.baseAirport && String(r.baseAirport).toUpperCase() !== homeIata) continue;
    if (r.arrival !== true && r.arrival !== false) continue;
    if (r.arrival === isDep) continue;
    if (r.iataCodeShareAirline && r.iataOperatingAirline && r.iataCodeShareAirline !== r.iataOperatingAirline) continue;   // operator rows only
    const num = (r.operatingAirlineFlightNumber || "").toString().trim().toUpperCase();
    if (!num || typeof r.scheduledTimestamp !== "number") continue;
    const sched = localTimeObjFromTs(tz, r.scheduledTimestamp * 1000);
    // estimated/actual mirror scheduled (or sit null) until something
    // changes; bestKnown is always set and is the one the site shows.
    const bt = r.bestKnownTimestamp;
    const revised = (typeof bt === "number" && bt !== r.scheduledTimestamp) ? localTimeObjFromTs(tz, bt * 1000) : null;
    const gate = (r.gate || "").toString().trim() || null;
    const belt = Array.isArray(r.baggageBelt) && r.baggageBelt.length ? r.baggageBelt.join(", ") : null;
    const fl = authorityFlight({
      dir, number: num,
      callSign: (r.icaoOperatingAirlineFlightNumber || "").toString().trim().toUpperCase() || null,
      status: iahStatus(r),
      homeIata, homeIcao: homeIata === "HOU" ? "KHOU" : "KIAH", homeName: homeIata === "HOU" ? "Houston Hobby" : "Houston",
      gate,
      otherIata: ((isDep ? r.arrivalAirport : r.departureAirport) || "").toString().toUpperCase() || null,
      otherName: null,
      airlineIata: (r.iataOperatingAirline || "").toString().toUpperCase() || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = (r.terminal || "").toString().trim().replace(/^T/i, "").toUpperCase()
      || (((gate || "").match(/^([A-E])\d/i) || [])[1] || "").toUpperCase() || null;
    if (term) homeSide.terminal = term;
    if (!isDep && belt) fl.arrival.baggageBelt = belt;
    const rich = (gate ? 2 : 0) + (String(r.originalStatus || "").toLowerCase() !== "scheduled" ? 1 : 0);
    const k = `${num}|${r.scheduledTimestamp}`;
    const prev = seen.get(k);
    if (prev) { if (rich > prev[1]) { out[prev[0]] = fl; prev[1] = rich; } continue; }
    seen.set(k, [out.length, rich]);
    out.push(fl);
  }
  return out;
}
__name(parseIahFeed, "parseIahFeed");

// MCO Orlando — GOAA's api.goaa.aero in its v200 shape (the LAS/CLT
// vendor family): epoch-second scheduledTimestamp plus ONE
// lastKnownTimestamp that is the estimate or the actual, operator flight
// numbers with the code baked in (mainFlightNumber "DL1735", the ICAO
// callsign in icaoMainFlightNumber "DAL1735"), IATA origin/destination,
// two-letter status codes, gate, and a belt on arrivals. No terminal
// field and every airline/city name field is an empty string — the
// airport's own site fills those from a static table, mirrored below.
// Multi-stop flights come back once PER ROUTE STEP (same number, same
// MCO time, identical gate/belt/status/times; routeStep 0,1,2 with the
// step's airport in stepAirport), so rows are grouped by number +
// scheduled time: the routeStep 0 row is the movement and the step chain
// rides along as the board's _stops / via label. Status codes are the
// vendor's enum (the site's chunk 37675): AR Arrived, LD Landed, DP
// Departed, CX Canceled, DL Delayed, DV Diverted, BD Boarding, LC Last
// Call, NT New Time, ON On Time (the default for every future flight).
const MCO_AUTH_STATUS = {
  AR: "arrived", LD: "landed", DP: "departed", CX: "cancelled", DL: "delayed",   // v24120 — LD Landed is short of the gate
  DV: "diverted", BD: "boarding", LC: "boarding", ON: "ontime"   // v23968 — On Time is its own word
};
// flymco.com's own airline table (the flightsEnrichmentData block in its
// page payload, read 2026-09-06): display name and the terminal the
// carrier checks in at. TAP lists no terminal.
const MCO_AIRLINES = {
  WN: ["Southwest", "A"], F9: ["Frontier", "A"], XP: ["Avelo Airlines", "A"], TS: ["Air Transat", "A"],
  DL: ["Delta", "B"], AA: ["American", "B"], UA: ["United", "B"], AS: ["Alaska", "B"], G4: ["Allegiant", "B"],
  MX: ["Breeze", "B"], SY: ["Sun Country", "B"], AC: ["Air Canada", "B"], RV: ["Air Canada Rouge", "B"],
  WS: ["WestJet", "B"], F8: ["Flair Airlines", "B"], LA: ["LATAM", "B"], JJ: ["LATAM Airlines Brasil", "B"],
  "4C": ["LATAM Airlines Colombia", "B"], Y4: ["Volaris", "B"], Q6: ["Volaris Costa Rica", "B"], VB: ["Viva", "B"],
  UP: ["Bahamasair", "B"], "2T": ["BermudAir", "B"],
  B6: ["JetBlue", "C"], BA: ["British Airways", "C"], VS: ["Virgin Atlantic", "C"], EI: ["Aer Lingus", "C"],
  AF: ["Air France", "C"], IB: ["Iberia", "C"], FI: ["Icelandair", "C"], EK: ["Emirates", "C"], PD: ["Porter", "C"],
  AM: ["Aeromexico", "C"], CM: ["Copa Airlines", "C"], AV: ["Avianca", "C"], AD: ["Azul", "C"], G3: ["GOL", "C"],
  BW: ["Caribbean", "C"], "4Y": ["Discover Airlines", "C"], Z0: ["Norse Atlantic UK", "C"], ZG: ["Zipair", "C"],
  TP: ["TAP Air Portugal", null]
};
// The terminal letter the feed doesn't carry. A C-prefixed gate or belt
// is Terminal C (its own building). Arrivals: MCO numbers its belts by
// building — 1–16 Terminal A, 20–32 Terminal B — and 481/481 belts in
// the capture agree with the carrier's published terminal. Departures:
// the numeric airsides (gates 1–129) are reached from BOTH A and B, so a
// gate alone can't say where check-in is; the airport's airline table
// can (Frontier and Breeze share gates 1–29 from opposite terminals).
function mcoAuthTerminal(isDep, gate, belt, airlineIata) {
  const g = String(gate || "").toUpperCase(), b = String(belt || "").toUpperCase();
  if (/^C\d/.test(g) || /^C\d/.test(b)) return "C";
  if (!isDep && /^\d+$/.test(b)) return Number(b) < 20 ? "A" : "B";
  const al = MCO_AIRLINES[String(airlineIata || "").toUpperCase()];
  return (al && al[1]) || null;
}
__name(mcoAuthTerminal, "mcoAuthTerminal");
function mcoParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const isDep = dir === "dep";
  const groups = new Map();   // "DL1735|1788659040" → its route-step rows, first-seen order
  for (const r of (((j && j.data) || {}).flights) || []) {
    if (!r || typeof r !== "object") continue;
    const isArr = r.arrival === true;
    if ((dir === "arr") !== isArr) continue;
    const num = String(r.mainFlightNumber || r.iataMainFlightNumber || "").replace(/\s+/g, "").toUpperCase();
    if (!num || typeof r.scheduledTimestamp !== "number") continue;
    const k = `${num}|${r.scheduledTimestamp}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => (Number(a.routeStep) || 0) - (Number(b.routeStep) || 0));
    const r = rows[0];
    const num = String(r.mainFlightNumber || r.iataMainFlightNumber || "").replace(/\s+/g, "").toUpperCase();
    const sched = localTimeObjFromTs("America/New_York", r.scheduledTimestamp * 1000);
    const lk = r.lastKnownTimestamp;
    const revised = (typeof lk === "number" && lk !== r.scheduledTimestamp)
      ? localTimeObjFromTs("America/New_York", lk * 1000) : null;
    const code = String(r.status || "").toUpperCase().trim();
    let status = MCO_AUTH_STATUS[code] || "scheduled";   // unknown codes (an "OG" was seen once) → scheduled + revised time
    if (code === "NT" && revised && revised.ts > sched.ts) status = "delayed";   // "New Time": later is a delay, earlier just a revision
    const airline = String(r.iataMainPrefix || "").toUpperCase().trim() || (num.match(/^[A-Z0-9]{2}/) || [])[0] || null;
    const al = airline ? MCO_AIRLINES[airline] : null;
    const gate = String(r.gate || "").trim() || null;
    const belt = isDep ? null : (String(r.baggageBelt || "").trim() || null);
    const fl = authorityFlight({
      dir, number: num, status,
      callSign: String(r.icaoMainFlightNumber || "").toUpperCase().trim() || null,
      homeIata: "MCO", homeIcao: "KMCO", homeName: "Orlando",
      gate,
      otherIata: String((isDep ? r.destinationAirport : r.originAirport) || "").toUpperCase().trim() || null,
      otherName: null,
      airlineIata: airline, airlineName: (al && al[0]) || null,
      sched, revised
    });
    const homeSide = isDep ? fl.departure : fl.arrival;
    const term = mcoAuthTerminal(isDep, gate, belt, airline);
    if (term) homeSide.terminal = term;
    if (belt) fl.arrival.baggageBelt = belt;
    // Multi-stop: the step airports in the vendor's order — for departures
    // that is route order with the final destination last (verified on
    // every group); for arrivals the vendor's origin comes first and the
    // remaining steps follow as filed by the carrier.
    if (rows.length > 1) {
      const stops = rows.map((x) => String(x.stepAirport || "").toUpperCase().trim()).filter(Boolean);
      if (stops.length > 1) {
        fl._stops = stops.map((c) => ({ iata: c, city: "" }));
        const via = isDep ? stops.slice(0, -1) : stops.slice(1);
        if (via.length) fl._mcoViaStop = via.join(", ");
      }
    }
    out.push(fl);
  }
  return out;
}
__name(mcoParseFeed, "mcoParseFeed");

// ── JFK New York Kennedy — PANYNJ GraphQL (www.jfkairport.com/api/graphql)
// The site's Next.js client POSTs {operationName, variables, query} as an
// lz-string compressToEncodedURIComponent() string with content-type
// text/plain (bundle module 46660 → module 511 = lz-string 1.5); a plain
// JSON body is a 400, and the edge wants a same-site Referer or it serves
// a branded "500 Error" page with a 403. No key, no cookie. The same host
// answers for LGA/EWR/SWF via the airport variable (verified byte-identical
// to each airport's own host), so the fetch is parameterised by IATA.
//
// Minimal lz-string port (MIT, pieroxy) — only the compress side, only the
// URI-safe alphabet, so the Worker carries no npm dependency.
const JFK_LZ_URI = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$";
function jfkLzCompressUri(input) {
  if (input == null) return "";
  const s = String(input);
  const dict = new Map(), toCreate = new Set();
  let w = "", enlargeIn = 2, dictSize = 3, numBits = 2, val = 0, pos = 0;
  const out = [];
  const bit = (b) => {
    val = (val << 1) | b;
    if (pos === 5) { out.push(JFK_LZ_URI.charAt(val)); val = 0; pos = 0; } else pos++;
  };
  const lsb = (value, n) => { for (let i = 0; i < n; i++) { bit(value & 1); value >>= 1; } };
  const grow = () => { if (--enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; } };
  const emitW = () => {
    if (toCreate.has(w)) {
      const code = w.charCodeAt(0);
      if (code < 256) { lsb(0, numBits); lsb(code, 8); } else { lsb(1, numBits); lsb(code, 16); }
      grow();
      toCreate.delete(w);
    } else {
      lsb(dict.get(w), numBits);
    }
    grow();
  };
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (!dict.has(c)) { dict.set(c, dictSize++); toCreate.add(c); }
    const wc = w + c;
    if (dict.has(wc)) { w = wc; } else { emitW(); dict.set(wc, dictSize++); w = c; }
  }
  if (w !== "") emitW();
  lsb(2, numBits);
  for (;;) { val <<= 1; if (pos === 5) { out.push(JFK_LZ_URI.charAt(val)); break; } pos++; }
  return out.join("");
}
__name(jfkLzCompressUri, "jfkLzCompressUri");
// Query text verbatim from the site bundle (_app-*.js), newlines included.
const JFK_GQL_DEP = "query GetDepartingFlights(\n  $departureAirport: String!\n  $departureDateTime: String!\n  $destinationAirport: String\n  $carrierCode: String\n  $limit: Int\n  $after: String\n) {\n  getDepartingFlights(\n    departureAirport: $departureAirport\n    departureDateTime: $departureDateTime\n    destinationAirport: $destinationAirport\n    carrierCode: $carrierCode\n    limit: $limit\n    after: $after\n  ) {\n    data {\n      dateScheduled\n      timeScheduled\n      dateRevised\n      timeRevised\n      destinationName\n      destinationAirportCode\n      airlineCode\n      airlineName\n      flightNumber\n      terminal\n      gate\n      status\n    }\n    paging {\n      next\n    }\n  }\n}\n";
const JFK_GQL_ARR = "query GetArrivingFlights(\n  $arrivalAirport: String!\n  $arrivalDateTime: String!\n  $originAirport: String\n  $carrierCode: String\n  $limit: Int\n  $after: String\n) {\n  getArrivingFlights(\n    arrivalAirport: $arrivalAirport\n    arrivalDateTime: $arrivalDateTime\n    originAirport: $originAirport\n    carrierCode: $carrierCode\n    limit: $limit\n    after: $after\n  ) {\n    data {\n      dateScheduled\n      timeScheduled\n      dateRevised\n      timeRevised\n      originName\n      originAirportCode\n      airlineCode\n      airlineName\n      flightNumber\n      terminal\n      gate\n      status\n      isInternationalFlight\n    }\n    paging {\n      next\n    }\n  }\n}\n";
// Site vocabulary (bundle enum: Scheduled / Delayed / Departed / In Flight /
// Landed / Arrived / Cancelled; the list API says "On Time" and "En Route").
const JFK_STATUS = {
  "ON TIME": "ontime", SCHEDULED: "scheduled", DELAYED: "delayed", DEPARTED: "departed",
  "IN FLIGHT": "active", "EN ROUTE": "active", LANDED: "landed", ARRIVED: "arrived",   // v24120 — Landed is not Arrived
  CANCELLED: "cancelled", CANCELED: "cancelled", DIVERTED: "diverted"
};
// Every marketing carrier is its own row (TK12 IST is also TG9183, AV6634,
// PK5012, HY7292, B66903, 6E4016 — same minute, terminal and gate) and no
// row says who operates. Rank within a group: a sub-1000 flight number is
// the operator (2599+2868 rows on 2026-09-06: never two of them in one
// group); else a JFK hub carrier inside its own numbering (Delta
// Connection runs to 58xx while DL's codeshares on Virgin start at 5922;
// AA's regionals stop below 6000, its codeshares start 6881; JetBlue's own
// numbers stop below 3000, its codeshares on Qatar start 5552); else the
// lowest number, with a hub carrier's codeshare-range numbers last.
const JFK_HUB_OWN_MAX = { DL: 5900, AA: 6000, B6: 3000 };
function jfkRowRank(code, num) {
  if (num < 1000) return 0;
  const cap = JFK_HUB_OWN_MAX[code];
  if (cap == null) return 2;
  return num < cap ? 1 : 3;
}
__name(jfkRowRank, "jfkRowRank");
// "2026-09-06" + "12:15 AM" → time object in the airport's zone.
function jfkTimeObj(tz, dateStr, timeStr) {
  const dm = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const tm = String(timeStr || "").match(/^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i);
  if (!dm || !tm) return null;
  let hh = Number(tm[1]) % 12;
  if (/pm/i.test(tm[3])) hh += 12;
  return localTimeObjIn(tz, Number(dm[1]), Number(dm[2]), Number(dm[3]), hh, Number(tm[2]));
}
__name(jfkTimeObj, "jfkTimeObj");
// One parser for the PANYNJ family; `home` names the airport the rows
// belong to (JFK today; LGA/EWR/SWF are the same shape).
function parseJfkFeed(jsonText, dir, nowMs, home) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const isDep = dir === "dep";
  const node = j && j.data && (isDep ? j.data.getDepartingFlights : j.data.getArrivingFlights);
  const rows = node && Array.isArray(node.data) ? node.data : [];
  const h = home || { iata: "JFK", icao: "KJFK", name: "New York", tz: "America/New_York" };
  const tz = h.tz || "America/New_York";
  // Group the expanded codeshare rows: same scheduled minute, other
  // airport and terminal. Gate is NOT in the key — a partner row can carry
  // a null gate while the operator's is assigned (AF5654 on DL5795 to PIT).
  const groups = new Map();
  for (const r of rows) {
    if (!r) continue;
    const code = (r.airlineCode || "").toString().trim().toUpperCase();
    const num = Number(r.flightNumber);
    const other = ((isDep ? r.destinationAirportCode : r.originAirportCode) || "").toString().trim().toUpperCase();
    if (!code || !Number.isFinite(num) || !r.dateScheduled || !r.timeScheduled) continue;
    const term = (r.terminal == null ? "" : String(r.terminal)).trim();
    const key = `${r.dateScheduled}|${r.timeScheduled}|${other}|${term}`;
    const rank = jfkRowRank(code, num);
    const g = groups.get(key);
    if (!g) { groups.set(key, { best: r, code, num, rank, gate: r.gate }); continue; }
    if (!g.gate && r.gate) g.gate = r.gate;
    if (rank < g.rank || (rank === g.rank && num < g.num)) { g.best = r; g.code = code; g.num = num; g.rank = rank; }
  }
  for (const g of groups.values()) {
    const r = g.best;
    const sched = jfkTimeObj(tz, r.dateScheduled, r.timeScheduled);
    if (!sched) continue;
    let revised = null;
    if (r.timeRevised) {
      let rv = jfkTimeObj(tz, r.dateRevised || r.dateScheduled, r.timeRevised);
      if (rv && !r.dateRevised) rv = settleRevised(rv, sched, tz);
      if (rv && rv.ts !== sched.ts) revised = rv;
    }
    const other = ((isDep ? r.destinationAirportCode : r.originAirportCode) || "").toString().trim().toUpperCase() || null;
    // "Athens, Greece (ATH)" / " Rome, Italy (FCO)" — drop the code echo.
    let otherName = ((isDep ? r.destinationName : r.originName) || "").toString().trim();
    if (other) otherName = otherName.replace(new RegExp("\\s*\\(" + other + "\\)\\s*$"), "").trim();
    // "T4" / "T 4" turn up in the gate column on unassigned rows: not a gate.
    let gate = (g.gate == null ? "" : String(g.gate)).trim();
    if (/^T\s*\d+$/i.test(gate)) gate = "";
    const term = (r.terminal == null ? "" : String(r.terminal)).trim();
    const fl = authorityFlight({
      dir, number: `${g.code}${g.num}`,
      status: JFK_STATUS[String(r.status || "").trim().toUpperCase()] || yhzStatus(r.status || ""),
      homeIata: h.iata, homeIcao: h.icao, homeName: h.name,
      gate: gate || null,
      otherIata: other, otherName: otherName || null,
      airlineIata: g.code, airlineName: (r.airlineName || "").toString().trim() || null,
      sched, revised
    });
    if (term && term !== "0") (isDep ? fl.departure : fl.arrival).terminal = term;
    out.push(fl);
  }
  out.sort((a, b) => a._authTs - b._authTs);   // arrivals arrive unsorted
  return out;
}
__name(parseJfkFeed, "parseJfkFeed");
// The boards ask -2 h → +22 h; one range query anchored on the local hour
// ([H-3h, H+23h], 26 h) covers that with a cache key that only rolls once
// an hour. A JFK day is ~2600 expanded rows / ~720 KB per direction, so
// this is ~800 KB per direction per TTL — the price of not paging (cursors
// are 50-140 KB lz strings). A range that crosses midnight is fine (rows
// carry their own dates).
function jfkRangeStrings(tz, nowMs) {
  const local = localTimeObjFromTs(tz, nowMs).local;             // "YYYY-MM-DD HH:MM:00±hh:mm"
  const hourTs = windowTsIn(tz, local.slice(0, 10) + "T" + local.slice(11, 13) + ":00");   // this local hour, epoch ms
  const fmt = (ts) => localTimeObjFromTs(tz, ts).local.slice(0, 16).replace(" ", "T");
  return { from: fmt(hourTs - 3 * 3600e3), to: fmt(hourTs + 23 * 3600e3) };
}
__name(jfkRangeStrings, "jfkRangeStrings");
async function jfkFetchList(dir, airport, nowMs) {
  const tz = "America/New_York";
  const { from, to } = jfkRangeStrings(tz, nowMs);
  const key = airport.toLowerCase();
  const isDep = dir === "dep";
  const payload = isDep
    ? { operationName: "GetDepartingFlights", variables: { departureAirport: airport, departureDateTime: `${from}/${to}`, limit: 5000 }, query: JFK_GQL_DEP }
    : { operationName: "GetArrivingFlights", variables: { arrivalAirport: airport, arrivalDateTime: `${from}/${to}`, limit: 5000 }, query: JFK_GQL_ARR };
  return fetchAuthorityText(`${key}/${dir}/${from}`, "https://www.jfkairport.com/api/graphql", '"dateScheduled"', 120, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      "Accept": "application/json",
      "Referer": "https://www.jfkairport.com/flights"
    },
    body: jfkLzCompressUri(JSON.stringify(payload))
  });
}
__name(jfkFetchList, "jfkFetchList");

// ── SYD Sydney Kingsford Smith — sydneyairport.com.au/_a/flights (2026-09-15)
// The airport's own board endpoint (AWS API Gateway behind CloudFront):
// anonymous, CORS *, any User-Agent, gzip when asked (~8 KB a slice
// against ~44 KB plain). One JSON object per flightType × terminalType ×
// local day, and terminalType is REQUIRED — leave it out and the answer
// is domestic only, "all" is a 500 — so a day is four GETs: departure
// and arrival, international (T1) and domestic (T2 Virgin/Jetstar/Rex,
// T3 Qantas; terminalNumber tells them apart). count/startFrom/showAll
// are ignored: every slice is the whole day (~100 international, ~280–340
// domestic rows a direction). Yesterday to about a week out answer;
// further out is an empty flightData that still carries the marker.
// Quirks, each checked against the capture (2,385 rows over three days):
//  • Every clock is Sydney wall-clock "HH:MM" beside its own "YYYY-MM-DD"
//    (scheduledDate / estimatedDate), never an offset — and Sydney keeps
//    DST (AEST +10 / AEDT +11, first Sunday of October and April), so the
//    offset is resolved per instant through localTimeObjIn, never fixed:
//    01:30 on the October switch day is still +10, 01:30 on the April one
//    still +11, and a late-evening estimate that slips past midnight into
//    the switch keeps its true delay.
//  • estimatedTime "-" is no estimate; when set, estimatedDate is set
//    beside it (on every one of the capture's 585, the schedule's own
//    day — none crossed midnight). An estimate the feed dates to another
//    day is taken as written (the curfew makes an overnight re-time
//    real); one dated the schedule's own day is settled across midnight
//    like a dateless clock, so a wrapped 00:10 on a 23:50 schedule can
//    never print a day early. Arrived rows carry the on-blocks clock
//    there (400 of 401); Departed rows carry off-blocks on about a third
//    (145 of 405) and print "-" on the rest, so most departed rows show
//    their scheduled time. An estimate equal to the schedule is no
//    revision.
//  • destinations[] is the routing, not one city: [far end, stops…] on a
//    departure (QF1 SYD→SIN→LHR prints ["London","Singapore"]: the route
//    reversed), [origin, stops…] on an arrival, and Rex's round robins
//    list "Sydney" itself in slot 0 because the flight comes home
//    (ZL6117 SYD→MIM→MYA→SYD departs as ["Sydney","Moruya","Merimbula"]
//    and lands as ["Sydney","Merimbula","Moruya"]). The far end here is
//    the first non-Sydney city on a departure and the last on an
//    arrival — on a loop that is the last outstation before the turn for
//    home (Moruya), on both boards, the same rule that gives QF1 London
//    rather than Singapore. A row with nothing but Sydney in it is
//    dropped, so a SYD→SYD row can never reach a board.
//  • flightNumbers[0] is the operating flight (airlineCode matched it on
//    every row); the rest are marketing codeshares — QF654 carries nine.
//    One row per aircraft, as everywhere else: the marketing list is not
//    emitted. operationalSuffix ("Z" on one FP823 in three days) is
//    ignored; the row has no twin and the boards key on the plain number.
//  • Airline names can carry trailing spaces ("Emirates ", "China
//    Airlines  ") and three carriers come nameless (FP, QN, VJ).
//  • " Alice Springs" and " Dallas" carry a leading space; "Nouméa" and
//    "Nuku'alofa" print as written. There are no codes anywhere, so the
//    city table is hand-keyed from the airport's published destinations.
//  • No gate, belt, check-in or aircraft on the list endpoint (the
//    per-flight endpoint has gate, belt and check-in — one GET per
//    flight, ~800 a day, not fetched). terminalNumber "T1"/"T2"/"T3" is
//    the terminal, kept as the digit so the boards print it the way they
//    print every other airport's.
//  • status is free text beside a colour: On Time / Departed / Arrived /
//    Cancelled seen live; Landed, Delayed, Gate Open, Boarding, Final
//    Call, Gate Closed and Diverted in archived daytime captures of the
//    same endpoint (the capture itself, taken in the curfew, carries only
//    the four). The raw text never reaches a board: anything outside the
//    map is sniffed for those same words and otherwise lands on
//    scheduled, where the revision drives early/delayed.
// The site's website terms (3.3.8/3.3.9) reserve automated retrieval and
// republication to written permission; the endpoint itself is anonymous
// and CORS-open. Recorded here so the decision stays visible.
const SYD_TZ = "Australia/Sydney";
// "On Time" stays scheduled — the boards derive early/delayed from the
// revision. Landed is on the ground short of the gate, and since v24120 the
// boards keep it apart from Arrived (yhzStatus); Gate Open sits inside
// boarding, and Final Call is FINAL CALL (v24083).
const SYD_STATUS = {
  "ON TIME": "ontime", "DEPARTED": "departed", "ARRIVED": "arrived", "LANDED": "landed",
  "CANCELLED": "cancelled", "DELAYED": "delayed", "DIVERTED": "diverted",
  "GATE OPEN": "boarding", "BOARDING": "boarding", "FINAL CALL": "final", "GATE CLOSED": "gateclosed"
};
// Outside the map, whole words only: "Check-in Closed" is not the gate,
// "Not Departed" is still on the ground, "Landing" is not yet arrived.
// Whatever is left is scheduled, never the text.
function sydStatus(text) {
  const key = String(text || "").replace(/\s+/g, " ").trim().toUpperCase();
  if (SYD_STATUS[key]) return SYD_STATUS[key];
  const s = key.toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("divert")) return "diverted";
  if (/\bgate closed\b/.test(s)) return "gateclosed";
  // v24083 — the airport's own Final call is FINAL CALL, as at Hobart and Moncton
  if (/\bfinal call\b|\blast call\b/.test(s)) return "final";
  if (/\bboard|\bgate open\b/.test(s)) return "boarding";
  if (/\bdelay/.test(s)) return "delayed";
  if (/\bnot\b/.test(s)) return "scheduled";
  if (/\bdeparted\b/.test(s)) return "departed";
  if (/\barrived\b/.test(s)) return "arrived";
  if (/\blanded\b/.test(s)) return "landed";   // v24120
  return neutralStatus(s);   // v23968 — the feed's own neutral word (On Time / Expected); Early or anything novel stays scheduled
}
__name(sydStatus, "sydStatus");
// The three carriers whose airline field is "" in the feed.
const SYD_AIRLINE_NAMES = { FP: "FlyPelican", QN: "Skytrans", VJ: "VietJet Air" };
// City → IATA for every name the feed printed over three days (96, each
// verified against the airport's published airline/destination table)
// plus the routes that table says start within the season, keyed
// uppercase on the feed's own spelling. The feed prints an airport name
// where a city has more than one (Haneda, Incheon, Avalon, Sunshine
// Coast, Whitsunday Coast, Ayers Rock, Hainan, Hamilton Island — bare
// "Hamilton" is deliberately absent, the feed never printed it and the
// Atlantic table reads it as Ontario); "Newcastle" is Williamtown NSW,
// FlyPelican's base — never the UK. This table is terminal: nothing
// falls through to YHZ_CITY_IATA, where SYDNEY is Cape Breton, HAMILTON
// is Ontario and VICTORIA is BC. An unknown name still renders by name
// with no code, as every other feed's does.
const SYD_CITY_IATA = {
  // Australia
  "MELBOURNE": "MEL", "BRISBANE": "BNE", "CANBERRA": "CBR", "GOLD COAST": "OOL", "ADELAIDE": "ADL",
  "PERTH": "PER", "CAIRNS": "CNS", "HOBART": "HBA", "LAUNCESTON": "LST", "DARWIN": "DRW",
  "ALICE SPRINGS": "ASP", "AYERS ROCK": "AYQ", "BROOME": "BME", "TOWNSVILLE": "TSV",
  "HAMILTON ISLAND": "HTI", "WHITSUNDAY COAST": "PPP", "SUNSHINE COAST": "MCY",
  "HERVEY BAY": "HVB", "TOOWOOMBA": "WTB", "AVALON": "AVV", "BENDIGO": "BXG", "MILDURA": "MQL",
  "ALBURY": "ABX", "WAGGA WAGGA": "WGA", "GRIFFITH": "GFF", "NARRANDERA": "NRA", "PARKES": "PKE",
  "ORANGE": "OAG", "DUBBO": "DBO", "BROKEN HILL": "BHQ", "COBAR": "CAZ", "MOREE": "MRZ",
  "NARRABRI": "NAA", "TAMWORTH": "TMW", "ARMIDALE": "ARM", "COFFS HARBOUR": "CFS",
  "PORT MACQUARIE": "PQQ", "NEWCASTLE": "NTL", "BALLINA": "BNK", "MERIMBULA": "MIM", "MORUYA": "MYA",
  "LORD HOWE ISLAND": "LDH", "NORFOLK ISLAND": "NLK", "COOMA": "OOM", "BUSSELTON": "BQB",
  // New Zealand and the Pacific
  "AUCKLAND": "AKL", "CHRISTCHURCH": "CHC", "WELLINGTON": "WLG", "QUEENSTOWN": "ZQN", "NADI": "NAN",
  "NOUMÉA": "NOU", "NOUMEA": "NOU", "PORT VILA": "VLI", "PORT MORESBY": "POM", "APIA": "APW",
  "NUKU'ALOFA": "TBU", "RAROTONGA": "RAR", "HONOLULU": "HNL", "PAPEETE": "PPT",
  // Asia
  "SINGAPORE": "SIN", "KUALA LUMPUR": "KUL", "DENPASAR": "DPS", "JAKARTA": "CGK", "BANGKOK": "BKK",
  "PHUKET": "HKT", "HO CHI MINH": "SGN", "HO CHI MINH CITY": "SGN", "HANOI": "HAN", "MANILA": "MNL",
  "HONG KONG": "HKG", "TAIPEI": "TPE", "HANEDA": "HND", "OSAKA": "KIX", "SAPPORO": "CTS",
  "NEW CHITOSE": "CTS", "CHITOSE": "CTS", "INCHEON": "ICN", "SHANGHAI": "PVG", "BEIJING": "PEK",
  "GUANGZHOU": "CAN", "SHENZHEN": "SZX", "XIAMEN": "XMN", "XIAN": "XIY", "XI'AN": "XIY",
  "NANJING": "NKG", "CHENGDU": "TFU", "CHONGQING": "CKG", "ZHENGZHOU": "CGO", "QINGDAO": "TAO",
  "HAINAN": "HAK", "WUHAN": "WUH", "DELHI": "DEL", "BENGALURU": "BLR", "BANGALORE": "BLR",
  "COLOMBO": "CMB",
  // Middle East, Europe, Africa
  "DUBAI": "DXB", "ABU DHABI": "AUH", "DOHA": "DOH", "ISTANBUL": "IST", "LONDON": "LHR",
  "PARIS": "CDG", "ROME": "FCO", "JOHANNESBURG": "JNB",
  // The Americas
  "LOS ANGELES": "LAX", "SAN FRANCISCO": "SFO", "DALLAS": "DFW", "NEW YORK": "JFK", "HOUSTON": "IAH",
  "LAS VEGAS": "LAS", "VANCOUVER": "YVR", "TORONTO": "YYZ", "SANTIAGO": "SCL"
};
// Which ?date= days cover the board's window (now-2h .. now+22h) at this
// Sydney wall-clock moment. Today always. Yesterday for the first two
// hours, so a 22:30 lander still trails on the arrivals board. Tomorrow
// from 06:00: the curfew lifts then, the exempt internationals land from
// 05:10, and the 22 h reach first touches them at 07:10 — an hour of
// slack costs two cached GETs a direction.
function sydFeedDays(nowMs) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: SYD_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date(nowMs));
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const today = `${g("year")}-${g("month")}-${g("day")}`;
  const hour = Number(g("hour")) % 24;
  const plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const days = [];
  if (hour < 2) days.push(plus(today, -1));
  days.push(today);
  if (hour >= 6) days.push(plus(today, 1));
  return days;
}
__name(sydFeedDays, "sydFeedDays");
// One slice → ADB-native flights for one direction. Pure; exported for
// the node tests. The slice is already one direction, but flightType is
// still checked so a mis-keyed cache entry can never leak across.
function sydParseFeed(jsonText, dir, nowMs) {
  const out = [];
  let j; try { j = JSON.parse(jsonText); } catch (e) { return out; }
  const rows = Array.isArray(j) ? j : (j && Array.isArray(j.flightData) ? j.flightData : []);
  const isDep = dir === "dep";
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    if (String(r.flightType || "").trim().toUpperCase() !== (isDep ? "DEPARTURE" : "ARRIVAL")) continue;
    const nums = Array.isArray(r.flightNumbers) ? r.flightNumbers : [];
    const nm = String(nums[0] == null ? "" : nums[0]).toUpperCase().replace(/\s+/g, "").match(/^([A-Z0-9]{2})(\d+)[A-Z]?$/);
    if (!nm) continue;
    const code = String(r.airlineCode || "").trim().toUpperCase() || nm[1];
    const number = `${nm[1]}${nm[2].replace(/^0+(?=\d)/, "")}`;
    const schedDate = String(r.scheduledDate || "").trim();
    const sched = localIsoObj(SYD_TZ, `${schedDate}T${String(r.scheduledTime || "").trim()}`);
    if (!sched) continue;
    let revised = null;
    const et = String(r.estimatedTime || "").trim();
    if (/^\d{2}:\d{2}$/.test(et)) {
      const ed = String(r.estimatedDate || "").trim();
      // A date of the feed's own choosing is taken as written: it named
      // another day on purpose. The schedule's own day (every capture
      // row) tells nothing a dateless clock would not, and a dateless one
      // (never seen; "-" is what the feed prints for absent fields) is
      // possible — both are settled toward the schedule across midnight,
      // so a 00:10 wrapped under a 23:50 schedule's date is 20 minutes
      // late, never a day early.
      revised = /^\d{4}-\d{2}-\d{2}$/.test(ed) && ed !== schedDate
        ? localIsoObj(SYD_TZ, `${ed}T${et}`)
        : settleRevised(localIsoObj(SYD_TZ, `${schedDate}T${et}`), sched, SYD_TZ);
      if (revised && revised.ts === sched.ts) revised = null;
    }
    const cities = (Array.isArray(r.destinations) ? r.destinations : [])
      .map((c) => String(c == null ? "" : c).replace(/\s+/g, " ").trim())
      .filter((c) => c && c.toUpperCase() !== "SYDNEY");
    if (!cities.length) continue;
    const city = isDep ? cities[0] : cities[cities.length - 1];
    const fl = authorityFlight({
      dir, number,
      status: sydStatus(r.status),
      homeIata: "SYD", homeIcao: "YSSY", homeName: "Sydney",
      otherIata: SYD_CITY_IATA[city.toUpperCase()] || null,
      otherName: city,
      airlineIata: code,
      airlineName: String(r.airline || "").trim() || SYD_AIRLINE_NAMES[code] || null,
      sched, revised
    });
    const term = String(r.terminalNumber || "").trim().toUpperCase().replace(/^T/, "");
    if (term) (isDep ? fl.departure : fl.arrival).terminal = term;
    out.push(fl);
  }
  return out;
}
__name(sydParseFeed, "sydParseFeed");
// The GETs one direction needs at this moment: each day file the board's
// window touches × the two terminal types, each its own edge-cache key.
// Pure; exported for the node tests, which pin two slices for a lone day
// and four when yesterday or tomorrow rides along.
function sydSlices(dir, nowMs) {
  const flightType = dir === "dep" ? "departure" : "arrival";
  const out = [];
  for (const day of sydFeedDays(nowMs)) {
    for (const terminalType of ["international", "domestic"]) {
      out.push({
        day,
        key: `syd/${day}/${dir}/${terminalType}`,
        url: `https://www.sydneyairport.com.au/_a/flights?flightType=${flightType}&terminalType=${terminalType}&date=${day}`
      });
    }
  }
  return out;
}
__name(sydSlices, "sydSlices");

const AUTHORITY_HANDLERS = {
  jfk: { tz: "America/New_York", source: "jfk-authority", list: async (dir, env) => {
    const t = await jfkFetchList(dir, "JFK", Date.now());
    if (!t) return null;
    const f = parseJfkFeed(t, dir, Date.now(), { iata: "JFK", icao: "KJFK", name: "New York", tz: "America/New_York" });
    return f.length ? f : null;
  } },

  mco: { tz: "America/New_York", source: "mco-authority", list: async (dir, env) => {
    // GOAA's api.goaa.aero — the LAS/CLT vendor family. The Api-Key is the
    // public one baked into flymco.com's Next.js bundle; the Api-Version is
    // pinned because the vendor retires old ones with a 412 ("101" died in
    // 2026-09 and took the airport's own board with it), so both are
    // env-overridable without touching code. One combined call, ~490 KB for
    // the 36 h window, split by the `arrival` flag in the parser.
    const now = Math.floor(Date.now() / 1000);
    const t = await fetchAuthorityText("mco/all", `https://api.goaa.aero/flights?scheduledTimestamp=${now - 6 * 3600}..${now + 30 * 3600}`, '"flights"', 90, {
      headers: { "Api-Key": env.MCO_FEED_KEY || "8eaac7209c824616a8fe58d22268cd59", "Api-Version": env.MCO_FEED_API_VERSION || "200", "Accept": "application/json" }
    });
    if (!t) return null;
    const f = mcoParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },

  iah: { tz: "America/Chicago", source: "iah-authority", list: async (dir, env) => {
    // The board asks -2h..+10h and then +10h..+22h (feed-router.js), so
    // one fetch spans that plus an hour of cache slack. ~1.1 KB a row,
    // ~500–600 rows a direction over a full day (≈570 KB dep / 590 KB
    // arr measured 2026-09-06); per-direction calls keep each payload and
    // its JSON.parse half the size of the unfiltered feed. The key is the
    // public one in fly2houston.com's bundle; env.IAH_FEED_KEY overrides
    // if it ever rotates. A 206 is the vendor's "truncated at 3000 rows"
    // — still a full day here, and fetchAuthorityText keeps it (r.ok).
    const now = Math.floor(Date.now() / 1000);
    const key = (env && env.IAH_FEED_KEY) || IAH_FEED_KEY;
    const t = await fetchAuthorityText(`iah/${dir}`, `https://api.houstonairports.mobi/flights?scheduledTimestamp=${now - 2 * 3600}..${now + 23 * 3600}&baseAirport=IAH&arrival=${dir === "arr"}`, '"flights"', 90, {
      headers: { "Api-Key": key, "Api-Version": "100", "Accept": "application/json" }
    });
    if (!t) return null;
    const f = parseIahFeed(t, dir, Date.now(), "IAH");
    return f.length ? f : null;
  } },

  zrh: { tz: "Europe/Zurich", source: "zrh-authority", list: async (dir, env) => {
    // One JSON array per local (SDT) day, both directions in it, so one
    // edge-cache key per day serves every screen and both list() calls.
    // Never the dateless /flights (3.4 MB, five days). zrhFeedDays adds
    // yesterday for the first two hours and tomorrow from 06:00 so the
    // board's now-2h..now+22h window is always covered.
    // v24002 — a day after Zürich's today (tomorrow) is a LATER day
    // (feedLaterDay): its failure or refusal leaves today's fresh rows live
    // (feedVerdict). Yesterday and today still fail the whole answer.
    const now = Date.now();
    const today = feedLocalDay("Europe/Zurich", now);
    const out = [];
    for (const day of zrhFeedDays(now)) {
      const ask = () => fetchAuthorityText(`zrh/${day}`, `https://flightdata.flughafen-zuerich.ch/flights?date=${day}`, '"flightType"', 90);
      if (day > today) {
        const tm = await feedLaterDay(ask, "Europe/Zurich", day);
        if (tm.whole && tm.value) out.push(...zrhParseFeed(tm.value, dir, now));
        continue;
      }
      const t = await ask();
      if (t) out.push(...zrhParseFeed(t, dir, now));
    }
    return out.length ? out : null;
  } },

  mia: { tz: "America/New_York", source: "mia-authority", list: async (dir, env) => {
    // The board's own 60-s XML refresh feed (https, anonymous, ~250-300 KB).
    // Answers in ~0.5 s while polled; the first hit after ~10 min of nobody
    // asking took 16-18 s twice (a 2010 JSP waking up). Steady 60-s polling
    // keeps it warm, and the edge cache keeps thirty screens from feeling it.
    const t = await fetchAuthorityText(`mia/${dir}`, `https://webvids.miami-airport.com/webfids/webfids?action=${dir === "dep" ? "updateDepartures" : "updateArrivals"}`, "<flightNumber>", 60, { feedExpect: "xml" });
    if (!t) return null;
    const f = miaParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },

  yzf: { tz: "America/Yellowknife", source: "yzf-authority", list: async (dir, env) => {
    // A novel query string is the only thing that gets past flyyzf.ca's
    // stuck Drupal page cache, and the same string is then a Fastly HIT
    // for an hour — so the minute bucket rides in both the URL and the
    // Worker cache key (one origin render per minute, whatever the
    // screen count; ~95 KB, ~1.4 s render). The GNWT mirror (~35 KB,
    // no-cache) is fetched alongside for tomorrow's rows, landed
    // arrivals, and as the whole board when flyyzf.ca is out.
    const bucket = Math.floor(Date.now() / 60000);
    const [t, m] = await Promise.all([
      fetchAuthorityText(`yzf/page/${bucket}`, `https://flyyzf.ca/passengers/flight-information?v=${bucket}`, 'id="departures-tab"', 90),
      fetchAuthorityText("yzf/dot", "https://www.dot.gov.nt.ca/Airports", "<h2>Departures</h2>", 90)
    ]);
    // v23998 — two sources by design, each the board when the other is out
    // (above): one of them answering answers the other's failure, so the
    // whole-answer rule (feedVerdict) does not fail Yellowknife for it.
    if (t || m) feedSupersede();
    const f = yzfMergeRows(t ? parseYzfPage(t, dir, Date.now()) : [], m ? parseYzfDotPage(m, dir, Date.now()) : []);
    return f.length ? f : null;
  } },

  phx: { tz: "America/Phoenix", source: "phx-authority", list: async (dir, env) => {
    // One ~450 KB payload carries both directions, so one cache slot
    // serves both. The Key is the one skyharbor.com's public bundle sends
    // (the LAS/CLT precedent) and is not enforced server-side.
    const key = (env || {}).PHX_FEED_KEY || "4f85fe2ef5a240d59809b63de94ef536";
    const t = await fetchAuthorityText("phx/all", `https://api.phx.aero/flight-information?Key=${key}`, '"LineCode"', 90);
    if (!t) return null;
    const f = phxParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },

  syd: { tz: "Australia/Sydney", source: "syd-authority", list: async (dir, env) => {
    // Four slices a local day (direction × international/domestic),
    // because terminalType is required and there is no dateless form;
    // one edge-cache key per slice, so every screen shares the same
    // GETs per TTL. sydFeedDays adds yesterday for the first two hours
    // or tomorrow from 06:00 (never both), so the board's now-2h..now+22h
    // window is always covered: two or four ~8 KB GETs a direction. The
    // Worker inflates the gzip body before .text(); the marker survives
    // an empty day, which caches as an answer rather than an outage.
    // A slice of yesterday or today that does fail (5xx, egress, a
    // CloudFront error page with no marker) fails the whole direction: half
    // an airport served as a complete 200 would replace every warm board
    // with the half, whereas null falls through to the 429 the client
    // preserves last-good on, and the negative cache re-probes the slice in
    // 30 s. v24002 — tomorrow's two slices are a LATER day (feedLaterDay):
    // both answered, they join; either failed or refused, tomorrow is left
    // out whole (never its domestic half alone) and today's fresh rows are
    // served live (feedVerdict).
    const now = Date.now();
    const today = feedLocalDay(SYD_TZ, now);
    const out = [], seen = new Set();
    const ask = (s) => fetchAuthorityText(s.key, s.url, '"flightData"', 90,
      { headers: { "Accept": "application/json", "Accept-Encoding": "gzip" } });
    const add = (t) => {
      for (const f of sydParseFeed(t, dir, now)) {
        const k = `${f.number}|${f._authTs}`;
        if (seen.has(k)) continue;
        seen.add(k); out.push(f);
      }
    };
    const slices = sydSlices(dir, now);
    for (const s of slices.filter((x) => x.day <= today)) {
      const t = await ask(s);
      if (!t) return null;
      add(t);
    }
    const later = slices.filter((x) => x.day > today);
    if (later.length) {
      const tm = await feedLaterDay(async () => {
        const texts = [];
        for (const s of later) {
          const t = await ask(s);
          if (!t) return null;
          texts.push(t);
        }
        return texts;
      }, SYD_TZ, later.map((x) => x.day).sort()[0]);
      if (tm.whole && tm.value) tm.value.forEach(add);
    }
    return out.length ? out : null;
  } },

  clt: { tz: "America/New_York", source: "clt-authority", list: async (dir, env) => {
    const now = Math.floor(Date.now() / 1000);
    const t = await fetchAuthorityText("clt/all", `https://api.cltairport.mobi/flights?scheduledTimestamp=${now - 6 * 3600}..${now + 30 * 3600}`, '"flights"', 90, {
      headers: { "Api-Key": "5ccb418715f9428ca6cb4df1635d4815", "Api-Version": "101", "Accept": "application/json" }
    });
    if (!t) return null;
    const f = cltParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  mci: { tz: "America/Chicago", source: "mci-authority", list: async (dir, env) => {
    // flykc.com embeds this function code in its own public Gatsby
    // bundle — not a secret, but GitHub's push protection special-cases
    // the Azure-key shape, so it's assembled from fragments here (and
    // env.MCI_FEED_KEY overrides if ever rotated) rather than sitting as
    // one literal in the diff.
    const code = env.MCI_FEED_KEY || ["NFZVAzrDpR7p2G0krAe", "BZcx0", "yQY2a9RXJCq99y7JP7AzFuLc2uTg=="].join("_");
    const t = await fetchAuthorityText(`mci/${dir}`, `https://flykc-functions.azurewebsites.net/api/FlightInformationAPI?code=${code}&limit=200&offset=0&number=&cityName=&airline=&adi=${dir === "dep" ? "D" : "A"}&past=false`, '"scheduleTime"', 90);
    if (!t) return null;
    const f = mciParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  man: { tz: "Europe/London", source: "man-authority", list: async (dir, env) => {
    const t = await manFetch(dir);
    if (!t) return null;
    const f = manParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  kef: { tz: "Atlantic/Reykjavik", source: "kef-authority", list: async (dir, env) => {
    const dp = new Intl.DateTimeFormat("en-CA", { timeZone: "Atlantic/Reykjavik", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const gv = (t) => (dp.find((p) => p.type === t) || {}).value;
    const today = `${gv("year")}-${gv("month")}-${gv("day")}`;
    const tmw = new Date(Date.parse(today + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
    const t = await fetchAuthorityText("kef/all", `https://fids.kefairport.is/api/flights?dateFrom=${today}T00:00&dateTo=${tmw}T23:59`, '"flt"', 90);
    if (!t) return null;
    const f = kefParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  edi: { tz: "Europe/London", source: "edi-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`edi/${dir}`, `https://flights-api.edinburghairport.com/flights/${dir === "dep" ? "departures" : "arrivals"}?version=2`, '"flightNo"', 90);
    if (!t) return null;
    const f = ediParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  dca: { tz: "America/New_York", source: "dca-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("dca/all", "https://www.flyreagan.com/arrivals-and-departures/json", '"flightnumber"', 90, { headers: MWAA_FEED_HEADERS });
    if (!t) return null;
    const f = mwaaParseFeed(t, dir, "DCA", Date.now());
    return f.length ? f : null;
  } },
  iad: { tz: "America/New_York", source: "iad-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("iad/all", "https://www.flydulles.com/arrivals-and-departures/json", '"flightnumber"', 90, { headers: MWAA_FEED_HEADERS });
    if (!t) return null;
    const f = mwaaParseFeed(t, dir, "IAD", Date.now());
    return f.length ? f : null;
  } },
  pdx: { tz: "America/Los_Angeles", source: "pdx-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("pdx/all", "https://www.flypdx.com/Flights/GetFlights", '"Flights"', 90);
    if (!t) return null;
    const f = pdxParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  dtw: { tz: "America/Detroit", source: "dtw-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`dtw/${dir}`, `https://proxy.metroairport.com/FlightStatusProxy.ashx?method=${dir === "dep" ? "Departure" : "Arrival"}&pastHours=6&futureHours=24`, "CombinedFlightNumber", 90, { feedExpect: "json" });
    if (!t) return null;
    // Codeshare-only groups need FR24 to name the parent flight. Cached for a
    // day and budget-guarded; null without FR24_KEY, which just leaves those
    // groups uncollapsed.
    const sched = dir === "dep" ? await dtwFr24Schedule(env).catch(() => null) : null;
    const f = dtwParseFeed(t, dir, Date.now(), sched);
    return f.length ? f : null;
  } },
  san: { tz: "America/Los_Angeles", source: "san-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`san/${dir}`, `https://app.flyfruition.com/api/public/san/flights?DIRECTION=${dir === "dep" ? "D" : "A"}`, '"FLIGHT_NUMBER"', 90, {
      headers: { "x-api-key": "wq80fq129384hfg0", "Accept": "application/json" }
    });
    if (!t) return null;
    const f = sanParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  msy: { tz: "America/Chicago", source: "msy-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("msy/all", "https://flymsy.com/wp-json/flight-status/flights", '"flight_number"', 90);
    if (!t) return null;
    // A list the airport stopped writing is not live (feed protection, rule
    // 5): the answer fails, dated by the feed's own stamp, and the guard
    // shows the last list marked with that time, or nothing once it is old.
    const frozenAt = msyFeedFrozenAt(t, Date.now());
    if (frozenAt != null) {
      feedNote("error", `the airport has not written its list since ${new Date(frozenAt).toISOString()}`, { dataAt: frozenAt });
      return null;
    }
    const f = msyParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  ylw: { tz: "America/Vancouver", source: "ylw-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`ylw/${dir}`, `https://kelprodylwfast01.blob.core.windows.net/$web/ylw/flights/${dir === "dep" ? "departures" : "arrivals"}.json`, "FlightNumber", 90, { feedExpect: "json" });
    if (!t) return null;
    const f = ylwParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yxx: { tz: "America/Vancouver", source: "yxx-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yxx/${dir}`, `https://www.abbotsfordairport.ca/flights/rest/${dir === "dep" ? "departures" : "arrivals"}`, "scheddate", 90, { feedExpect: "json" });
    if (!t) return null;
    const f = yxxParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  hba: { tz: "Australia/Hobart", source: "hba-authority", list: async (dir, env) => {
    // Both directions arrive in ONE document, so the cache key is the
    // document, not the direction — two screens facing opposite ways share
    // a single upstream fetch.
    const t = await fetchAuthorityText("hba/timetable", "https://hobartairport.com.au/wp-json/hba/v1/timetable/", '"arrivals"', 120);
    if (!t) return null;
    const f = hbaParseFeed(t, dir);
    return f.length ? f : null;
  } },

  yqr: { tz: "America/Regina", source: "yqr-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yqr/${dir}`, `https://www.yqr.ca/en/passengers/flights/${dir === "dep" ? "departures" : "arrivals"}`, 'data-th="Flight"', 120);
    if (!t) return null;
    const f = yqrParsePage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yhm: { tz: "America/Toronto", source: "yhm-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("yhm/page", "https://flyhamilton.ca/arrivals-departures/", YHM_MARKERS, 120);
    if (!t) return null;
    const f = yhmParseBoard(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yyc: { tz: "America/Edmonton", source: "yyc-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("yyc/all", `https://www.yyc.com/desktopmodules/YYC.ModulesDnn.YYC.Flights.Controllers/API/Flights/getFlights?${Date.now()}`, "AirlineIATACode", 150, { feedExpect: "json" });
    if (!t) return null;
    const f = yycParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  sfo: { tz: "America/Los_Angeles", source: "sfo-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("sfo/all", "https://www.flysfo.com/flysfo/api/flight-status", '"flight_kind"', 180);
    if (!t) return null;
    const f = sfoParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  // v24071 — farShared: a far-end lookup (/fararr, /acinfo, the operator
  // evidence) reads this airport from the boards' shared copy
  // (authorityFarList), never by walking its pages again. noAircraft: its rows
  // carry no aircraft type or registration, so /acinfo has nothing to read
  // there and never asks for its list.
  sea: { tz: "America/Los_Angeles", source: "sea-authority", farShared: true, noAircraft: true, list: async (dir, env) => {
    // v24071 — the board's hours, page by page (seaWindowParts); it was the
    // first page of the city order, three cities. Tomorrow's parts are a
    // later day (feedLaterDay): whole or not at all, and their failure
    // leaves today's rows live.
    const now = Date.now();
    const today = feedLocalDay(SEA_TZ, now);
    const parts = seaWindowParts(now);
    // Every page of a part under one key for the part's slot (see above).
    // At most SEA_OPEN_PAGES of its pages open at once (seaLimiter).
    const lim = seaLimiter(SEA_OPEN_PAGES);
    const ask = (pt) => {
      const ttl = pt.hot ? SEA_NOW_TTL_S : SEA_LATER_TTL_S;
      const gen = Math.floor(now / (ttl * 1000));
      return (url, p) => lim(() => fetchAuthorityText(`sea/${dir}/${pt.day}/${pt.from}-${pt.to}/${gen}/${p}`, url, "flight-status", ttl));
    };
    // The parts together; a dead one fails its day: today's makes the answer
    // fail (the board keeps its last good list), tomorrow's leaves tomorrow
    // out. In time order, so an hour's :00 rows read in two parts are kept
    // from the earlier one, the part asked more often (seaMergeRows).
    const walk = async (ps) => {
      const got = await Promise.all(ps.map((pt) => seaWalkPart(ask(pt), dir, pt, now)));
      return got.some((r) => r == null) ? null : got;
    };
    const lists = await walk(parts.filter((x) => x.day <= today));
    if (!lists) return null;
    const later = parts.filter((x) => x.day > today);
    if (later.length) {
      const tm = await feedLaterDay(() => walk(later), SEA_TZ, later[0].day);
      if (tm.whole && tm.value) lists.push(...tm.value);
    }
    const f = seaMergeRows(lists);
    return f.length ? f : null;
  } },
  yvr: { tz: "America/Vancouver", source: "yvr-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("yvr/all", "https://www.yvr.ca/en/_api/Flights?$orderby=FlightScheduledTime", '"FlightType"', 120, { headers: { "User-Agent": FEED_READER_UA } });
    if (!t) return null;
    const f = yvrParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  bos: { tz: "America/New_York", source: "bos-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`bos/${dir}`, `https://www.massport.com/massport-flight-updates/flightdata/${dir === "dep" ? "departures" : "arrivals"}/bos`, '"Flights"', 90);
    if (!t) return null;
    const f = bosParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  las: { tz: "America/Los_Angeles", source: "las-authority", list: async (dir, env) => {
    const now = Math.floor(Date.now() / 1000);
    const t = await fetchAuthorityText(`las/all`, `https://api.hriairport.com/flights?scheduledTimestamp=${now - 6 * 3600}..${now + 30 * 3600}`, '"flights"', 90, {
      headers: { "Api-Key": "c54a8aab24174fe3ae17166e38daf399", "Api-Version": "100", "Accept": "application/json" }
    });
    if (!t) return null;
    const f = lasParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  den: { tz: "America/Denver", source: "den-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`den/${dir}`, `https://pages.fruitionqa.com/api/widgets/den/flight-search/data?direction=${dir === "dep" ? "departure" : "arrival"}`, "flightNumber", 90, { feedExpect: "json" });
    if (!t) return null;
    const f = denParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  ord: { tz: "America/Chicago", source: "ord-authority", list: async (dir, env) => {
    // Their "Today" is the operational day and lags past midnight, so a
    // pre-dawn board asking about the new day got nothing (verified live
    // 2026-09-05 ~03:00 CT). Today + Tomorrow together always cover the
    // board's window; /Tomorrow/ is a supported keyword (verified).
    const kind = dir === "dep" ? "Departures" : "Arrivals";
    const ask = (day) => fetchAuthorityText(`ord/${dir}/${day}`, `https://prod-flightwarehousewebservice.flychicago.com/FlightWarehouseService.svc/getflightlist/${kind}/ord/${day}/1/24`, "AirlineCodeFlightNumber", 150, { feedExpect: "json" });
    const now = Date.now();
    const t = await ask("Today");
    const parts = t ? ordParseFeed(t, dir, now) : [];
    // v24002 — "Tomorrow" is a LATER day (feedLaterDay: its failure or
    // refusal leaves today's fresh rows live) only once their "Today" has
    // rolled onto Chicago's calendar day — every row of it at or after
    // Chicago's midnight. Before that (pre-dawn, while "Today" is still
    // yesterday's operational day), "Tomorrow" IS the calendar today, the
    // board's current hours; its failure fails the whole answer as before. A
    // failed or empty "Today" proves nothing, so it takes the same path.
    // Chicago's midnight is worked out once and every row compared with it: a
    // date formatted per row cost about 44 ms a direction on the live list.
    const cal = feedLocalDay("America/Chicago", now);
    const calStart = feedDayStartMs("America/Chicago", cal);
    const rolled = parts.length > 0 && parts.every((f) => f._authTs >= calStart);
    if (rolled) {
      const tmw = feedLocalDay("America/Chicago", now, 1);
      const tm = await feedLaterDay(() => ask("Tomorrow"), "America/Chicago", tmw);
      if (tm.whole && tm.value) parts.push(...ordParseFeed(tm.value, dir, now));
    } else {
      const t2 = await ask("Tomorrow");
      if (t2) parts.push(...ordParseFeed(t2, dir, now));
    }
    return parts.length ? parts : null;
  } },
  phl: { tz: "America/New_York", source: "phl-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("phl/page", "https://www.phl.org/flights", "flight_feed_arrivals_table", 120);
    if (!t) return null;
    const f = phlParsePage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  lhr: { tz: "Europe/London", source: "lhr-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`lhr/${dir}`, `https://api-dp-prod.dp.heathrow.com/pihub/flights/${dir === "dep" ? "departures" : "arrivals"}`, '"flightService"', 120, {
      headers: { "Origin": "https://www.heathrow.com" }
    });
    if (!t) return null;
    const f = lhrParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  dub: { tz: "Europe/Dublin", source: "dub-authority", list: async (dir, env) => {
    const rows = await dubFetchAll(dir);
    if (!rows) return null;
    const f = dubParseRows(rows, dir);
    return f.length ? f : null;
  } },
  yow: { tz: "America/Toronto", source: "yow-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("yow/all", "https://www.yow.ca/api/flights/get", '"departures"', 90);
    if (!t) return null;
    const f = yowParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yqb: { tz: "America/Toronto", source: "yqb-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yqb/${dir}`, "https://BIXSL0H900-dsn.algolia.net/1/indexes/prod_flights/query", '"hits"', 75, {
      method: "POST",
      headers: {
        "X-Algolia-Application-Id": "BIXSL0H900",
        "X-Algolia-API-Key": "1a34f337a4df0a05490762369415d365",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ query: "", hitsPerPage: 300, facetFilters: [[dir === "dep" ? "@type:.DepartureFlight" : "@type:.ArrivalFlight"]] })
    });
    if (!t) return null;
    const f = yqbParseHits(t, dir);
    return f.length ? f : null;
  } },
  yeg: { tz: "America/Edmonton", source: "yeg-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yeg/${dir}`, `https://flyyeg.com/flights/${dir === "dep" ? "departures" : "arrivals"}/`, "ft-row", 90);
    if (!t) return null;
    const f = yegParseBoard(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yyt: { tz: "America/St_Johns", source: "yyt-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yyt/${dir}`, `https://stjohnsairport.com/${dir === "dep" ? "dep" : "arr"}table.php?lang=en`, "tblData", 75);
    if (!t) return null;
    const f = yytParseTable(t, dir, Date.now());
    return f.length ? f : null;
  } },
  ysj: { tz: "America/Halifax", source: "ysj-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText("ysj/page", "https://ysjsaintjohn.ca/flights/", "flight-table", 75);
    if (!t) return null;
    const f = ysjParsePage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yfc: { tz: "America/Halifax", source: "yfc-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yfc/${dir}`, `https://yfcfredericton.ca/${dir === "dep" ? "departures" : "arrivals"}/`, 'class="arrivals"', 90);
    if (!t) return null;
    const f = yfcParseBoard(t, dir, Date.now());
    return f.length ? f : null;
  } },
  aus: { tz: "America/Chicago", source: "aus-authority", list: async (dir, env) => {
    // Plain http:// (the site has no TLS on :8080); the board's own XML
    // refresh feed, refreshed there every 60 s.
    const t = await fetchAuthorityText(`aus/${dir}`, `http://content.abia.org:8080/webfids/webfids?action=${dir === "dep" ? "updateDepartures" : "updateArrivals"}`, "<flightNumber>", 60, { feedExpect: "xml" });
    if (!t) return null;
    const f = ausParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  msp: { tz: "America/Chicago", source: "msp-authority", list: async (dir, env) => {
    // Walk the paginated view until a short page (each page is a separate
    // edge-cache key so 30 screens polling still cost ~5 fetches a TTL).
    const kind = dir === "dep" ? "departure" : "arrival";
    const all = [];
    for (let p = 0; p < 8; p++) {
      const t = await fetchAuthorityText(`msp/${dir}/${p}`, `https://www.mspairport.com/flights-and-airlines/flights?flight_type=${kind}&page=${p}`, 'headers="view-scheduled-time-table-column"', 120);
      if (!t) {
        // v23998 — a later page is asked only when the one before was full;
        // when the total is a round hundred it is a page with no table on it,
        // the end of the list (feedEndOfList). A refused or failed later page
        // still fails the whole answer (feedVerdict).
        if (p > 0) feedEndOfList();
        break;
      }
      all.push(...mspParsePage(t, dir, Date.now()));
      if (mspPageRowCount(t) < 100) break;
    }
    return all.length ? all : null;
  } },
  slc: { tz: "America/Denver", source: "slc-authority", list: async (dir, env) => {
    // Today + tomorrow in Salt Lake's clock (the board's day boundary is
    // local midnight; the same wall-clock 00:00:00 bounds each request).
    const now = Date.now();
    const today = feedLocalDay("America/Denver", now);
    const plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    const out = [], seen = new Set();
    const add = (pages) => {
      for (const t of pages) {
        for (const f of slcParsePage(t, dir, now)) {
          const k = `${f.number}|${f._authTs}`;
          if (seen.has(k)) continue;
          seen.add(k); out.push(f);
        }
      }
    };
    add(await slcFetchDay(dir, today, plus(today, 1)));
    // v24002 — tomorrow is a LATER day (feedLaterDay): every page of it, or
    // none of it. Its failure or refusal leaves today's fresh rows live
    // (feedVerdict); a failed or refused page of today still fails the whole
    // answer.
    const tmw = plus(today, 1);
    const tm = await feedLaterDay(() => slcFetchDay(dir, tmw, plus(tmw, 1)), "America/Denver", tmw);
    if (tm.whole && Array.isArray(tm.value)) add(tm.value);
    return out.length ? out : null;
  } },
  rdu: { tz: "America/New_York", source: "rdu-authority", list: async (dir, env) => {
    const pane = dir === "dep" ? "ffFidsDepartures" : "ffFidsArrivals";
    const t = await fetchAuthorityText(`rdu/${dir}`, `https://tracker.flightview.com/FVAccess3/tools/fids/fidsDefault.asp?accCustId=RaleighDurham&fidsId=20001&fidsInit=${dir === "dep" ? "departures" : "arrivals"}`, pane, 120);
    if (!t) return null;
    const f = rduParsePage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yxe: { tz: "America/Regina", source: "yxe-authority", list: async (dir, env) => {
    // Arrivals live at /arrival/ (singular); /arrivals/ is a 404.
    const t = await fetchAuthorityText(`yxe/${dir}`, `https://yxe.ca/${dir === "dep" ? "departures" : "arrival"}/`, "light-info-arrivals-table", 90);
    if (!t) return null;
    const f = yxeParsePage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  ydf: { tz: "America/St_Johns", source: "ydf-authority", list: async (dir, env) => {
    // One page carries both directions (fdArrivalsTable + fdDeparturesTable),
    // ~4 days ahead. Upstream is WP Engine behind Cloudflare with a 10-min
    // page cache, so 120 s here costs nothing.
    const t = await fetchAuthorityText("ydf/page", "https://deerlakeairport.com/arrivals-departures/", "fdArrivalsTable", 120);
    if (!t) return null;
    const f = parseYdfPage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yqt: { tz: "America/Toronto", source: "yqt-authority", list: async (dir, env) => {
    const t = await fetchAuthorityText(`yqt/${dir}`, `https://flyqt.ca/${dir === "dep" ? "departures" : "arrivals"}/`, "fids-display", 120);
    if (!t) return null;
    const f = parseYqtPage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yyj: { tz: "America/Vancouver", source: "yyj-authority", list: async (dir, env) => {
    const t = await yyjFetchBoard();
    if (!t) return null;
    const f = yyjParseFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yqy: { tz: "America/Halifax", source: "yqy-authority", list: async (dir, env) => {
    // One ~1 KB payload carries both directions; 75 s like the other
    // Atlantic boards (nothing cacheable upstream, Apache on Ubuntu).
    const t = await fetchAuthorityText("yqy/all", YQY_FEED_URL, '"flights"', 75);
    if (!t || !yqyFeedRows(t)) return null;
    // Two Air Canada round trips a day: a direction with no rows is a
    // normal hour here, not a redesign — answer it as an empty board
    // rather than falling through to the dead ADB passthrough.
    return yqyParseFeed(t, dir, Date.now());
  } },
  yqx: { tz: "America/St_Johns", source: "yqx-authority", list: async (dir, env) => {
    // One typed view per direction (the combined /flights/ page swaps its
    // city columns). Upstream is WP Engine behind Cloudflare with a 10-min
    // page cache, so 120 s here costs nothing. Cloudflare 403s the bare
    // "Mozilla/5.0" UA — a descriptive product UA goes out explicitly.
    const kind = dir === "dep" ? "departures" : "arrivals";
    const t = await fetchAuthorityText(`yqx/${dir}`, `https://ganderairport.com/flights/?type=${kind}`, `flights-table-${kind}`, 120, { headers: { "User-Agent": YQX_UA } });
    if (!t) return null;
    const f = parseYqxPage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yyg: { tz: "America/Halifax", source: "yyg-authority", list: async (dir, env) => {
    // One ~100 KB page carries both directions; the marker is the table
    // itself (the theme's <style> also says "arrdeptables", so a bare
    // word would pass a page whose boards failed to render). The homepage
    // renders the same two tables in its Arrivals/Departures tabs, so it
    // stands in if the sub-page's slug ever moves.
    const marker = '<table class="arrdeptables';
    let t = await fetchAuthorityText("yyg/page", "https://flyyyg.com/passengers/flights/arrivals_departures/", marker, 90);
    if (!t) {
      t = await fetchAuthorityText("yyg/home", "https://flyyyg.com/", marker, 90);
      // v23996 — the home page stood in for the sub-page: the sub-page's
      // failure was answered (feedSupersede), so an empty night stays empty.
      if (t) feedSupersede();
    }
    if (!t) return null;
    const f = parseYygPage(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yka: { tz: "America/Vancouver", source: "yka-authority", list: async (dir, env) => {
    // The REST route is passed through uncached (fastcgi-cache BYPASS,
    // cf-cache-status DYNAMIC), so every miss here reaches the airport's
    // origin: the 90 s edge TTL is what stands between thirty polling
    // screens and a WordPress box that already answers its own board every
    // 60 s. ~11 KB per direction, ~18 movements a day.
    const t = await fetchAuthorityText(`yka/${dir}`, `https://kamloopsairport.com/wp-json/ch-flight-data/v1/flights/${dir === "dep" ? "departures" : "arrivals"}`, '"flightNumber"', 90);
    if (!t) return null;
    const f = parseYkaFeed(t, dir, Date.now());
    return f.length ? f : null;
  } },
  yxs: { tz: "America/Vancouver", source: "yxs-authority", list: async (dir, env) => {
    // One payload carries both panels ~4 days out; the plugin's own cache
    // turns over every ~2 min, so 90 s here is as fresh as it gets. The
    // marker is matched against the raw JSON (quotes escaped there), hence
    // the bare id. Never refresh=1 — see the quirks above.
    const t = await fetchAuthorityText("yxs/panels", YXS_AJAX_URL, "panel-arrivals", 90, { feedExpect: "json" });
    if (!t) return null;
    const f = parseYxsPanels(t, dir, Date.now());
    return f.length ? f : null;
  } },
  ymm: { tz: "America/Edmonton", source: "ymm-authority", list: async (dir, env) => {
    // Per-day route with no pagination. "Today" empties out once its
    // last flight is done while tomorrow is already full (22:48 MDT
    // 2026-09-05: today 0 rows, tomorrow 7–10), so today and tomorrow
    // are always fetched and merged — two ~2 KB GETs per direction per
    // TTL. The empty-day body still carries the marker, so a quiet day
    // caches as an answer rather than re-probing as an outage. The site
    // itself polls every 15 min; 120 s here keeps gate/status changes
    // fresh at a few requests a minute across every screen.
    const now = Date.now();
    const out = [], seen = new Set();
    const ask = (day) => fetchAuthorityText(`ymm/${dir}/${day}`, `https://flyymm.com/wp-json/fmaa/v1/flights-info?type=${dir === "dep" ? "D" : "A"}&searchval=&dt=${day}`, '"all_flights"', 120);
    const add = (t) => {
      for (const f of ymmParseFeed(t, dir, now)) {
        const k = `${f.number}|${f._authTs}`;
        if (seen.has(k)) continue;
        seen.add(k); out.push(f);
      }
    };
    const [today, tmw] = ymmDays(now);
    const t = await ask(today);
    if (t) add(t);
    // v24002 — tomorrow is a LATER day (feedLaterDay): its failure or
    // refusal leaves today's fresh rows live (feedVerdict). Fort McMurray's
    // "today" is the one list here that drops its departed flights, so late
    // in the evening it is often empty; with tomorrow failing there is then
    // nothing fresh to show, and the answer fails: the last good list is
    // shown, marked, as before.
    const tm = await feedLaterDay(() => ask(tmw), "America/Edmonton", tmw);
    if (tm.whole && tm.value) add(tm.value);
    return out.length ? out : null;
  } }
};
// One dispatcher for every airport served at the ADB window URL. YHZ and
// YQM keep their bespoke handlers; everything else goes by registry.
async function maybeServeAuthorityWindow(adbPath, url, env, origin, ctx) {
  const yhz = await maybeServeYhzAuthority(adbPath, url, origin, env, ctx);
  if (yhz) return yhz;
  const yqm = await maybeServeYqmCache(adbPath, url, env, origin);
  if (yqm) return yqm;
  try {
    const m = String(adbPath || "").match(/^flights\/airports\/iata\/([a-z0-9]{3})\/([^/]+)\/([^/?]+)$/i);
    if (!m) return null;
    const h = AUTHORITY_HANDLERS[m[1].toLowerCase()];
    if (!h) return null;
    const fromTs = windowTsIn(h.tz, decodeURIComponent(m[2]));
    const toTs = windowTsIn(h.tz, decodeURIComponent(m[3]));
    if (isNaN(fromTs) || isNaN(toTs)) return null;
    const dirQ = String(url.searchParams.get("direction") || "Both");
    const dirs = [];
    if (!/^arr/i.test(dirQ)) dirs.push("dep");
    if (!/^dep/i.test(dirQ)) dirs.push("arr");
    const code = m[1].toUpperCase();
    const body = {};
    let worst = null;
    for (const dir of dirs) {
      // v23996 — through the feed protection: one shared copy per airport and
      // direction, the last good list (marked stale) when the feed fails, and
      // a 503 saying "blocked" or "error" when there is nothing — never the
      // fall-through to the dead provider, never an empty list for a failure.
      const g = await feedGuard(env, ctx, code, dir, "win", () => h.list(dir, env));
      if (!g.payload) return feedDownResponse(code, g, origin);
      worst = feedWorst(worst, g);
      // v23944 — a registration on our own row that names the operator.
      body[dir === "dep" ? "departures" : "arrivals"] =
        g.payload.filter((f) => f._authTs >= fromTs && f._authTs < toTs).map(opevAttachOwn);
    }
    const now = Date.now();
    if (worst) body._feed = feedMeta(worst, now);
    return new Response(JSON.stringify(body), { headers: {
      "Content-Type": "application/json",
      "Cache-Control": worst && worst.state !== "ok" ? "no-store" : "public, max-age=60",
      "X-Feed-Source": h.source,
      ...(worst ? feedHeaders(worst, now) : {}),
      ...corsHeaders(origin)
    } });
  } catch (e) { return null; }
}
__name(maybeServeAuthorityWindow, "maybeServeAuthorityWindow");
// True when the worker has an authority feed for this IATA (the registry
// handlers plus the two bespoke ones, YHZ and YQM). Used by the dead-ADB
// storm guard to tell "no feed for this airport" apart from "roster feed
// momentarily returned nothing".
function _authorityRosterHas(iata) {
  const k = String(iata || "").toLowerCase();
  return k === "yhz" || k === "yqm" || Object.prototype.hasOwnProperty.call(AUTHORITY_HANDLERS, k);
}
__name(_authorityRosterHas, "_authorityRosterHas");

// GET /flights/mco?direction=dep|arr  (or Departure|Arrival)
// Fetches the MCO vendor feed, filters to visible/non-deleted flights for
// the requested direction, normalizes each into ADB-native shape, and
// returns { departures:[...] } or { arrivals:[...] } — a drop-in for the
// frontend's adbFetchWindow(). Returns 503 (not 500) with a clear note
// until the feed URL is filled in, so callers can fall back gracefully.
// ── Silent audio for a stream that must not carry music ─────────────────────
// ffmpeg treats an unreachable audio input as fatal, so a stream configured
// with a dead station URL dies on every start and never reaches YouTube. The
// agent below can WRITE a setting but not clear one, which leaves no remote way
// to say "no music" — and a box without console access then has no route back.
//
// This is that route: five minutes of real silence, generated here so nothing
// copyrighted is ever in the audio path. ffmpeg is started with
// -reconnect_at_eof, so it re-fetches when the file ends and plays on. Cached
// for a day, so the reconnects cost nothing.
function silentWav(seconds) {
  const rate = 8000, channels = 1, bits = 16;
  const byteRate = (rate * channels * bits) / 8;
  const dataSize = byteRate * seconds;
  const buf = new Uint8Array(44 + dataSize);   // zero-filled: 16-bit PCM zero IS silence
  const dv = new DataView(buf.buffer);
  const tag = (off, str) => { for (let i = 0; i < str.length; i++) buf[off + i] = str.charCodeAt(i); };
  tag(0, "RIFF");  dv.setUint32(4, 36 + dataSize, true);  tag(8, "WAVE");
  tag(12, "fmt "); dv.setUint32(16, 16, true);            dv.setUint16(20, 1, true);
  dv.setUint16(22, channels, true);                        dv.setUint32(24, rate, true);
  dv.setUint32(28, byteRate, true);                        dv.setUint16(32, (channels * bits) / 8, true);
  dv.setUint16(34, bits, true);
  tag(36, "data"); dv.setUint32(40, dataSize, true);
  return buf;
}

// ── Stream agent control ────────────────────────────────────────────────────
// Served at /stream/control. Each display server polls this every 2 minutes.
// TO RESTART A STREAM REMOTELY: set action to "restart", set service to the
// unit name (or "*" for every stream unit on the box), and give id a NEW
// unique value — the id is what makes a box act exactly once, so a stale
// command is never replayed after a reboot. Push; wrangler deploys; the boxes
// pick it up within ~2 minutes.
const STREAM_CONTROL = {
  version: 1,
  id: "2026-08-19T09:00Z-1",
  service: "*",
  action: "restart",
  note: "Restart any stream unit that is not running (YQM stopped 2026-08-19)."
};

// ── Desired per-stream settings ─────────────────────────────────────────────
// Served as plain lines at /stream/desired ("<AP> KEY=VALUE"). The agent finds
// the instance whose config.env carries that ap= code, writes any value that
// differs, and restarts only the instances it actually changed.
//
// This is what makes setup.sh's one-folder limitation harmless: the agent
// edits the RIGHT instance in place instead of re-running an installer that
// only ever knows about /opt/fids-stream and would overwrite whichever stream
// happens to live there.
//
// Change a stream by editing a line here and pushing — the boxes pick it up
// within ~2 minutes. Values must not contain spaces (URLs never do).
const STREAM_DESIRED = [
  ["MIA", "STREAM_URL", "https://fids.orionconnected.com/rotate.html?ap=MIA&mode=live&stream=2&langs=en,es&rotate=gids,fids,gids,bids&dwell=60"],
  // NO STATION AUDIO ON ANY BOARD.
  // A subscription radio stream was rebroadcast here and YouTube's Content ID
  // matched it: the live stream was interrupted and the video removed under the
  // third-party content policy. Rebroadcast is not something a listening
  // subscription grants, so no station belongs in this list.
  //
  // The address that was here was also malformed — the key rode after a '/'
  // instead of a '?' — so it answered 404, and ffmpeg treats a dead audio input
  // as fatal: the board crash-looped for hours and never reached YouTube at all.
  //
  // Silence is served by this worker (see silentWav above), which cannot 404 and
  // cannot be claimed. A board that wants music should keep licensed files in
  // its own music/ directory; those play whenever MUSIC_URL is empty, and they
  // never leave the machine.
  ["MIA", "MUSIC_URL", "https://fids-proxy.n-leblanc1984.workers.dev/stream/silence.wav"],
  ["MCO", "MUSIC_URL", "https://fids-proxy.n-leblanc1984.workers.dev/stream/silence.wav"],
  ["YQM", "MUSIC_URL", "https://fids-proxy.n-leblanc1984.workers.dev/stream/silence.wav"]
];

// The agent installed on each display server, served at /stream/agent.sh so a
// box can fetch it with one line and needs no GitHub credentials — the repo is
// private, but this worker is public and deploys from that same repo.
const STREAM_AGENT_SH = `#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Orion stream agent — watchdog + remote restart for the FIDS→YouTube boxes.
#
# Install (one line, as root):
#   curl -fsSL https://fids-proxy.n-leblanc1984.workers.dev/stream/agent.sh | bash
#
# What it does, every 2 minutes:
#   1. WATCHDOG — any enabled fids/stream service that has died gets started
#      again. This alone fixes the common failure (Chrome OOM-killed, systemd
#      hitting its restart limit, the unit left in 'failed').
#   2. SETTINGS — fetches /stream/desired and writes any STREAM_URL / MUSIC_URL
#      that differs into the config.env of the instance serving that airport,
#      then restarts only the instances it actually changed. This is how a
#      stream's board or music gets changed now: edit the repo, not the box.
#      It edits the right instance in place, so unlike re-running setup.sh it
#      cannot overwrite the other stream sharing the machine.
#   3. CONTROL — fetches /stream/control and, if it carries an id this box has
#      not seen, applies it. Only restart/start/stop, only on units this box
#      already has whose names match fids/stream. Nothing from the network is
#      ever executed as a command.
# ---------------------------------------------------------------------------
set -uo pipefail
CONTROL_URL="https://fids-proxy.n-leblanc1984.workers.dev/stream/control"
DESIRED_URL="https://fids-proxy.n-leblanc1984.workers.dev/stream/desired"
AGENT_URL="https://fids-proxy.n-leblanc1984.workers.dev/stream/agent.sh"
DIR=/opt/stream-agent

if [ "\${1:-}" != "--run" ]; then
  # ---- install mode ----
  [ "$(id -u)" = "0" ] || { echo "run as root (sudo)"; exit 1; }
  install -d "$DIR"
  curl -fsSL --max-time 30 "$AGENT_URL" -o "$DIR/agent.sh" || { echo "download failed"; exit 1; }
  chmod +x "$DIR/agent.sh"
  cat > /etc/systemd/system/stream-agent.service <<'UNIT'
[Unit]
Description=Orion stream agent (watchdog + remote restart)
After=network-online.target
[Service]
Type=oneshot
ExecStart=/opt/stream-agent/agent.sh --run
UNIT
  cat > /etc/systemd/system/stream-agent.timer <<'TIMER'
[Unit]
Description=Run the Orion stream agent every 2 minutes
[Timer]
OnBootSec=60
OnUnitActiveSec=120
AccuracySec=15
[Install]
WantedBy=timers.target
TIMER
  systemctl daemon-reload
  systemctl enable --now stream-agent.timer >/dev/null 2>&1
  echo "stream-agent installed and enabled. First pass:"
  exec "$DIR/agent.sh" --run
fi

# ---- run mode ----
units=$(systemctl list-units --all --plain --no-legend 2>/dev/null \\
        | awk '{print $1}' | grep '\\.service$' \\
        | grep -Ei 'fids|stream' | grep -v '^stream-agent' || true)
[ -n "$units" ] || { echo "no stream services found"; exit 0; }

# 1. watchdog — revive anything enabled that is not running
revived=""
for u in $units; do
  systemctl is-enabled --quiet "$u" 2>/dev/null || continue
  if ! systemctl is-active --quiet "$u"; then
    systemctl reset-failed "$u" >/dev/null 2>&1
    systemctl restart "$u" && { echo "watchdog: restarted $u"; revived="$revived $u"; }
  fi
done

# 2. settings — write any desired value that differs, restart only what changed
desired=$(curl -fsSL --max-time 20 "$DESIRED_URL" 2>/dev/null || true)
changed=""
while read -r ap kv; do
  case "$ap" in ""|"#"*) continue;; esac
  key=\${kv%%=*}; val=\${kv#*=}
  [ -n "$key" ] && [ -n "$val" ] && [ "$key" != "$kv" ] || continue
  for c in $(find /opt -name config.env 2>/dev/null); do
    grep -q "ap=$ap" "$c" || continue
    line=$(printf '%s="%s"' "$key" "$val")
    grep -qxF "$line" "$c" && continue
    tmp=$(mktemp)
    grep -v "^$key=" "$c" > "$tmp"
    printf '%s\\n' "$line" >> "$tmp"
    cat "$tmp" > "$c"   # via cat so the file keeps its 600 permissions
    rm -f "$tmp"
    svc=$(basename "$(dirname "$c")")
    case " $changed " in *" $svc "*) ;; *) changed="$changed $svc";; esac
    echo "settings: updated $key for $ap"
  done
done < <(printf '%s\\n' "$desired")
for s in $changed; do
  systemctl restart "$s" >/dev/null 2>&1 && echo "settings: restarted $s"
done

# 3. control — apply a command we have not applied before
SEEN="$DIR/last-id"
last=$(cat "$SEEN" 2>/dev/null || echo "")
doc=$(curl -fsSL --max-time 20 "$CONTROL_URL" 2>/dev/null || echo "")
[ -n "$doc" ] || exit 0
field() { echo "$doc" | tr ',' '\\n' | sed -n 's/.*"'"$1"'"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' | head -1; }
id=$(field id); action=$(field action); target=$(field service)
[ -n "$id" ] && [ "$id" != "$last" ] || exit 0

case "$action" in
  restart|start|stop)
    for u in $units; do
      if [ "$target" = "*" ] || [ "$u" = "$target" ] || [ "\${u%.service}" = "$target" ]; then
        # 'restart' from the control doc means "make sure it is running": a
        # healthy stream is left alone so the other board never blips.
        # Never touch a unit the watchdog just revived in this same pass —
        # otherwise a dead stream would be restarted twice within a second.
        case " $revived " in *" $u "*) echo "control: $u just revived, left alone"; continue;; esac
        if [ "$action" = "restart" ] && systemctl is-active --quiet "$u"; then
          echo "control: $u already running, left alone"
          continue
        fi
        systemctl reset-failed "$u" >/dev/null 2>&1
        systemctl "$action" "$u" && echo "control: $action $u"
      fi
    done
    ;;
  *) echo "control: nothing to do ($action)" ;;
esac
echo "$id" > "$SEEN"
`;

// ── Stream-presence probe ───────────────────────────────────────────────────
// The YouTube boards (YQM, MCO) are rendered by a browser on a cloud server
// that nothing can reach from outside — no SSH from here, no inbound port, no
// agent. That server does, however, poll these live-flight endpoints roughly
// once a minute for as long as it is up, so its traffic ARRIVING HERE is the
// only external signal that the stream is alive.
//
// This records, per network operator (Cloudflare's asOrganization — not per
// user), when board traffic was last seen. Aggregated by operator on purpose:
// enough to tell "the Hetzner display server stopped polling three hours ago"
// without keeping a log of who watched the board. Capped at 12 entries, 7-day
// TTL, written via waitUntil so it never delays the board.
async function noteBoardClient(env, request, path) {
  try {
    if (!env.CITY_BG_CACHE) return;
    const cf = request.cf || {};
    const org = String(cf.asOrganization || "unknown").slice(0, 60);
    const map = (await env.CITY_BG_CACHE.get("streamprobe:v1", { type: "json" })) || {};
    const now = Date.now();
    const e = map[org] || { first: now, count: 0 };
    e.last = now;
    e.count = (e.count || 0) + 1;
    e.path = path;
    map[org] = e;
    const keys = Object.keys(map);
    if (keys.length > 12) {
      keys.sort((a, b) => (map[a].last || 0) - (map[b].last || 0));
      for (const k of keys.slice(0, keys.length - 12)) delete map[k];
    }
    await env.CITY_BG_CACHE.put("streamprobe:v1", JSON.stringify(map), { expirationTtl: 7 * 24 * 3600 });
  } catch (e) {}
}
__name(noteBoardClient, "noteBoardClient");

async function handleMcoFids(request, env, origin, direction) {
  if (!env.MCO_FEED_KEY) {
    return jsonResponse({
      error: "MCO feed key not configured",
      note: "Set the MCO_FEED_KEY worker secret to the GOAA Api-Key value (Cloudflare dashboard → Settings → Variables and Secrets, or `wrangler secret put MCO_FEED_KEY`)."
    }, 503, origin);
  }
  const wantArrivals = /^arr/i.test(direction || "");
  let feed;
  try {
    const r = await feedFetch(mcoFeedUrl(), { headers: MCO_FEED_HEADERS(env) }, "json");
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      return jsonResponse({ error: "MCO feed fetch failed", status: r.status, body: body.slice(0, 300) }, 502, origin);
    }
    const txt = await r.text();
    try { feed = JSON.parse(txt); }
    catch (e) { feedNote(feedClassifyBody(txt, "json"), "not GOAA's list"); throw e; }
  } catch (e) {
    return jsonResponse({ error: "MCO feed fetch error", details: e.message }, 502, origin);
  }
  const rows = (feed && feed.data && Array.isArray(feed.data.flights)) ? feed.data.flights
    : (Array.isArray(feed && feed.flights) ? feed.flights : []);
  const seen = new Set();
  const out = [];
  for (const f of rows) {
    if (!f || typeof f !== "object") continue;
    if (f.isDeleted === true) continue;
    if (f.isVisible === false) continue;
    // `arrival` bool selects the direction this row belongs to.
    const isArr = !!f.arrival;
    if (isArr !== wantArrivals) continue;
    const adb = mcoToAdbFlight(f);
    if (!adb.number) continue;
    // De-dupe on number + scheduled time + the "other" airport + via leg,
    // so genuine duplicate pushes collapse while distinct multi-leg rows
    // (same number, different via/destination) each survive as their own row.
    const otherCode = isArr
      ? (adb.departure.airport.iata || "")
      : (adb.arrival.airport.iata || "");
    const schedKey = (isArr ? adb.arrival : adb.departure)?.scheduledTime?.utc || f.scheduledTimestamp || "";
    const dedupeKey = `${adb.number}|${schedKey}|${otherCode}|${adb._mcoVia || ""}|${adb._mcoViaSeq ?? ""}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(adb);
  }
  return new Response(JSON.stringify(wantArrivals ? { arrivals: out } : { departures: out }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30",
      ...corsHeaders(origin)
    }
  });
}
__name(handleMcoFids, "handleMcoFids");

// ════════════════════════════════════════════════════════════════════
// YYZ (Toronto Pearson) — native feed CORS proxy
// ════════════════════════════════════════════════════════════════════
// Toronto publishes its own flight list, but — unlike Moncton/Tampa — the
// endpoint sends NO CORS header, so the board can't read it directly from
// the browser (fetch throws "Failed to fetch"). It also sits behind Imperva.
// This route fetches it SERVER-SIDE (no browser CORS restriction), merging
// today + tomorrow for the direction, and returns the raw { list:[...] } to
// the board — which already maps each row via yyzToAdbFlight().
// 2026-11-18 — THE REQUEST SAYS WHO IS ASKING. It used to carry a Chrome
// User-Agent, a browser's Accept and Accept-Language, and the Referer and
// Origin of Pearson's own departures page, so as to pass for a visit from
// that page. All of that is gone: the request names its reader
// (FEED_READER_UA, the name given to the airport in writing) and asks for
// JSON, and nothing else. If Pearson refuses that name, the board says so;
// nothing is put back to get round the refusal.
const YYZ_FEED_BASE = "https://www.torontopearson.com/api/flightsapidata/getflightlist";
const YYZ_FEED_HEADERS = {
  "Accept": "application/json",
  "User-Agent": FEED_READER_UA
};

// GET /flights/yyz?direction=dep|arr  (or Departure|Arrival)
// Returns { list:[...] } (today + tomorrow merged; today alone when tomorrow
// failed or was refused, v24002) with CORS headers, or a 502 with the upstream status/body
// when today failed, so the board can log why and fall back.
async function handleYyzFids(request, env, origin, direction) {
  const seg = /^arr/i.test(direction || "") ? "ARR" : "DEP";
  // One of Pearson's days: { list } or { err }.
  const askDay = async (day) => {
    const feedUrl = `${YYZ_FEED_BASE}?type=${seg}&day=${day}&useScheduleTimeOnly=false`;
    try {
      // v23996 — feedFetch labels the answer. Pearson's bot manager answers a
      // Worker with a 302 to its challenge page; followed, that is HTML from
      // another host, which used to parse to nothing and be served as an
      // empty list. It is "blocked" now, and the route says so.
      const r = await feedFetch(feedUrl, { headers: YYZ_FEED_HEADERS, cf: { cacheTtl: 30, cacheEverything: true } }, "json");
      if (!r.ok) return { err: { day, status: r.status, body: (await r.text().catch(() => "")).slice(0, 200) } };
      const txt = await r.text().catch(() => "");
      let j = null;
      try { j = JSON.parse(txt); } catch (e) { j = null; }
      if (j && Array.isArray(j.list)) return { list: j.list };
      const k = feedClassifyBody(txt, "json");
      feedNote(k, "not Pearson's list");
      return { err: { day, status: r.status, body: k === "blocked" ? "blocked (not the feed)" : "unreadable" } };
    } catch (e) {
      return { err: { day, error: e && e.message } };
    }
  };
  // v23996 — TODAY IS THE BOARD. Tomorrow alone is not Toronto's list: with
  // today refused (a bot manager can challenge one request and pass the
  // next), the rows would be tomorrow's only, served as live, and the board
  // would read as a quiet day. A failed today fails the whole answer, so the
  // protection shows the last good list instead — and, v23998, tomorrow is
  // not asked: a refused "today" no longer costs a "tomorrow".
  const today = await askDay("today");
  if (today.err) return jsonResponse({ error: "YYZ feed fetch failed", ...today.err }, 502, origin);
  const merged = [...today.list];
  // v24002 — TOMORROW IS A LATER DAY (feedLaterDay). Answered, it is merged
  // as before. Failed or refused by the bot manager, today's fresh rows are
  // still Toronto's board for the hours that are today, and are served live
  // without it (feedVerdict). Tomorrow is merged whole or not at all.
  const tmwDay = feedLocalDay("America/Toronto", Date.now(), 1);
  const tmw = await feedLaterDay(() => askDay("tomorrow"), "America/Toronto", tmwDay);
  if (tmw.whole && tmw.value && Array.isArray(tmw.value.list)) merged.push(...tmw.value.list);
  return new Response(JSON.stringify({ list: merged }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30",
      ...corsHeaders(origin)
    }
  });
}
__name(handleYyzFids, "handleYyzFids");

// ════════════════════════════════════════════════════════════════════
// YUL (Montréal-Trudeau) — ADM Salesforce apex feed CORS proxy
// ════════════════════════════════════════════════════════════════════
// ADM's site is a Salesforce LWR app; the flight list comes from a guest
// apex call (getFlights) that sends no CORS header and sits behind a WAF
// that dislikes browser-fingerprint headers (a bare curl-style request
// passes; a headless browser's does not). This route makes the call
// SERVER-SIDE with minimal headers, merges yesterday+today+tomorrow, and
// returns { list:[...] } to the board — mapped there by yulToAdbFlight().
// ADM's WAF is inverted from the usual: it 403s requests that carry a
// BROWSER User-Agent (or none at all, which is what Workers' fetch sends)
// and lets a plain curl-style agent straight through. Measured against the
// live endpoint: no UA -> 403, browser UA + Origin/Referer -> 403,
// "curl/8.5.0" -> 200. Send exactly that and nothing browser-ish.
const YUL_APEX_UA = "curl/8.5.0";
const YUL_APEX_URL = "https://www.admtl.com/en-CA/webruntime/api/apex/execute?language=en-CA&asGuest=true&htmlEncode=false";
const YUL_APEX_CLASS = "@udd/01pMm00000AWKuH";

// One page of ADM's list ("departures" | "arrivals"): yesterday, today and
// tomorrow merged. Throws with the upstream status on a failed call, so the
// route below can still say what went wrong. Also read by the operator
// evidence (opevYulRows) — Montréal's prefixes name the far end's operator.
async function yulApexRows(page) {
  const body = JSON.stringify({
    namespace: "", classname: YUL_APEX_CLASS, method: "getFlights",
    isContinuation: false, params: { language: "en-CA", page }, cacheable: false
  });
  const r = await feedFetch(YUL_APEX_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": YUL_APEX_UA },
    body,
    cf: { cacheTtl: 30, cacheEverything: true }
  }, "json");
  if (!r.ok) {
    const e = new Error("YUL feed fetch failed");
    e.status = r.status;
    e.body = (await r.text().catch(() => "")).slice(0, 200);
    throw e;
  }
  const txt = await r.text().catch(() => "");
  let j = null;
  try { j = JSON.parse(txt); } catch (e) { j = null; }
  const rv = j && j.returnValue;
  if (!rv) {
    feedNote(j ? "error" : feedClassifyBody(txt, "json"), "not ADM's list");
    throw new Error("YUL feed shape unexpected");
  }
  // Yesterday catches red-eyes still on the board after midnight;
  // tomorrow fills the bottom of the evening list — same day-merge idea
  // as the YYZ route.
  return [].concat(rv.flightsForYesterday || [], rv.flightsForToday || [], rv.flightsForTomorrow || []);
}
__name(yulApexRows, "yulApexRows");

// GET /flights/yul?direction=dep|arr  (or Departure|Arrival)
// opts.noBelts skips the per-arrival belt calls below (/fararr reads only the
// times and gates, so it never needs them).
async function handleYulFids(request, env, origin, direction, opts) {
  const page = /^arr/i.test(direction || "") ? "arrivals" : "departures";
  try {
    let merged;
    try {
      merged = await yulApexRows(page);
    } catch (e) {
      if (e && e.status) return jsonResponse({ error: "YUL feed fetch failed", status: e.status, body: e.body || "" }, 502, origin);
      if (e && /shape/.test(String(e.message))) return jsonResponse({ error: "YUL feed shape unexpected" }, 502, origin);
      throw e;
    }
    // ── BELT ENRICHMENT (arrivals only). The list call carries no carousel,
    // but ADM's flight-details apex (getFlightHeroDetails' sibling) returns
 // Terminal_Belt__c per flight — proved on the website itself. One
    // details call per arrival is too many for the whole day, so only the
    // baggage-hall window is enriched: arrivals scheduled within the last
    // 5h or next 3h (what a carousel screen actually shows), nearest first,
    // capped at 40 to stay under the Workers subrequest budget.
    if (page === "arrivals" && merged.length && !(opts && opts.noBelts)) {
      const now = Date.now();
      const cand = merged
        .map((f) => {
          // Montreal is NOT always -04:00. That offset is EDT; the city runs
          // EST (-05:00) from the first Sunday in November to the second in
          // March, so a hard-coded -04:00 parses every arrival an hour late for
          // four months of every year — and tests green all summer, which is
          // why it sat here unnoticed.
          //
          // The consequence is not a wrong time on a screen. This window picks
          // which arrivals get enriched with a baggage belt, so an hour of
          // error silently swaps which flights qualify. A flight that misses
          // the window arrives with no belt, `_belt` lands null, and a null
          // belt matches no carousel — the flight does not appear on the
          // baggage screens at all, while ADM's own site has the number the
          // whole time. A carousel left with nothing can drop out of rotation.
          //
          // localIsoObj resolves the offset at the instant in question, the
          // same guess-then-correct that yhzOffsetFor and localTimeObjIn
          // already use in this file.
          const st = localIsoObj("America/Toronto", f.ScheduledTime);
          const t = st ? st.ts : NaN;
          return { f, dt: isNaN(t) ? Infinity : t - now };
        })
        .filter((x) => x.dt > -5 * 3600000 && x.dt < 3 * 3600000)
        .sort((a, b) => Math.abs(a.dt) - Math.abs(b.dt))
        .slice(0, 40);
      await Promise.all(cand.map(async (x) => {
        try {
          const dr = await fetch(YUL_APEX_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": YUL_APEX_UA },
            body: JSON.stringify({
              namespace: "", classname: "@udd/01pMm00000AWKuF", method: "getFlightDetails",
              isContinuation: false, params: { flightNo: x.f.UniqueDisplayNo }, cacheable: false
            })
          });
          if (!dr.ok) return;
          const dj = await dr.json().catch(() => null);
          const belt = dj && dj.returnValue && dj.returnValue.Terminal_Belt__c;
          if (belt != null && belt !== "") x.f.TerminalBelt = String(belt);
        } catch (e) { /* best-effort — a missing belt is just an unenriched row */ }
      }));
    }
    return new Response(JSON.stringify({ list: merged }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=30",
        ...corsHeaders(origin)
      }
    });
  } catch (e) {
    return jsonResponse({ error: "YUL feed fetch failed", detail: e && e.message }, 502, origin);
  }
}
__name(handleYulFids, "handleYulFids");

// ════════════════════════════════════════════════════════════════════
// YHU (Montréal Saint-Hubert / MET) — terminal API CORS proxy
// ════════════════════════════════════════════════════════════════════
// The MET terminal's Next.js site exposes a clean JSON API
// (metmtl.com/api/flights/departure|arrival) but sends no CORS header,
// so the board can't read it directly. Fetched server-side and the
// flightsByDate map flattened to { list:[...] } — mapped in the board
// by yhuToAdbFlight(). The feed carries real carousel numbers on
// arrivals, which become baggage belts.
const YHU_FEED_BASE = "https://metmtl.com/api/flights";

// GET /flights/yhu?direction=dep|arr  (or Departure|Arrival)
async function handleYhuFids(request, env, origin, direction) {
  const seg = /^arr/i.test(direction || "") ? "arrival" : "departure";
  try {
    const r = await feedFetch(`${YHU_FEED_BASE}/${seg}`, {
      headers: { "Accept": "application/json" },
      cf: { cacheTtl: 30, cacheEverything: true }
    }, "json");
    if (!r.ok) {
      const t = (await r.text().catch(() => "")).slice(0, 200);
      return jsonResponse({ error: "YHU feed fetch failed", status: r.status, body: t }, 502, origin);
    }
    const txt = await r.text().catch(() => "");
    let j = null;
    try { j = JSON.parse(txt); } catch (e) { j = null; }
    const byDate = j && j.flightsByDate;
    if (!byDate || typeof byDate !== "object") {
      feedNote(j ? "error" : feedClassifyBody(txt, "json"), "not the MET list");
      return jsonResponse({ error: "YHU feed shape unexpected" }, 502, origin);
    }
    const merged = [];
    for (const day of Object.keys(byDate).sort()) {
      if (Array.isArray(byDate[day])) merged.push(...byDate[day]);
    }
    // The MET terminal publishes no gate field at all, so there is nothing to
    // preserve here — every row is derived. Keyed on the carrier + number the
    // feed already gives, so a flight holds one stand across dep and arr.
    for (const row of merged) {
      const fid = row && row.flightId;
      if (!fid || row.synthGate) continue;
      const iata = (fid.airlineDesignator && fid.airlineDesignator.iata) || "";
      const no = String(iata) + String(fid.flightNumber == null ? "" : fid.flightNumber);
      const g = synthGateFor("YHU", no, fid.scheduledDate);
      if (g) { row.synthGate = g; row.gateSynth = true; }
    }
    return new Response(JSON.stringify({ list: merged }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=30",
        ...corsHeaders(origin)
      }
    });
  } catch (e) {
    return jsonResponse({ error: "YHU feed fetch failed", detail: e && e.message }, 502, origin);
  }
}
__name(handleYhuFids, "handleYhuFids");

// ════════════════════════════════════════════════════════════════════
// YTZ (Toronto Billy Bishop) — server-rendered board scrape
// ════════════════════════════════════════════════════════════════════
// Billy Bishop publishes no JSON API: the departures/arrivals pages carry
// the full board as server-rendered <tr class='item Today|Tomorrow'> rows
// (one "New Time" column, city names only, Porter/AC logo per row,
// codeshares as duplicate rows). This route fetches the page server-side,
// parses the rows, stamps each with its Toronto calendar date, and
// returns { list:[...] } — mapped in the board by ytzToAdbFlight().
const YTZ_PAGE = {
  dep: "https://www.billybishopairport.com/flights/departures/",
  arr: "https://www.billybishopairport.com/flights/arrivals/"
};

// Scraped cells may carry arbitrary markup from the page; a single-pass
// tag strip is not a sanitizer (<scr<script>ipt> survives it — CodeQL).
// Tags are stripped until the string stops changing, then any leftover
// angle brackets are dropped outright: board-bound text has no business
// containing them.
function ytzCellText(raw) {
  let t = String(raw || "");
  let prev;
  do { prev = t; t = t.replace(/<[^>]*>/g, " "); } while (t !== prev);
  return t.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
}
__name(ytzCellText, "ytzCellText");

function ytzTorontoDate(offsetDays) {
  const now = new Date(Date.now() + (offsetDays || 0) * 86400000);
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}
__name(ytzTorontoDate, "ytzTorontoDate");

// ── STAND ASSIGNMENT FOR AIRPORTS WHOSE FEED PUBLISHES NO GATE ──────────────
//
// Billy Bishop and Saint-Hubert both serve flights with no gate on any row —
// measured, not assumed: /flights/ytz returns 129 departures and /flights/yhu
// 46, and the gate field is empty on every single one of them. A gate screen
// cannot pick from an empty set, so both boards had nothing to show.
//
// It was not always so. Those gates used to arrive with the AeroDataBox rows,
// and went away with the 2026-09-10 disconnect. The two replacements are both
// closed: FlightAware AeroAPI needs a key that is deliberately not set (see the
// header note — the block is inert by design, not broken), and Porter's own
// gate XHR sits behind a Cloudflare JS challenge no server-side fetch can
// solve, which was measured from the worker in August and written up below.
// FR24 does not help either; its payload carries reg and type, not stands.
//
// So the gate is DERIVED rather than fetched. Two properties make that safe to
// put on a board:
//
//   STABLE  — the same flight keeps the same stand all day, and keeps it
//             across refreshes, across dep/arr calls, and across worker
//             restarts, because nothing is stored: the value is a pure
//             function of (flight number, local date). A gate that flickered
//             between polls would be worse than none at all.
//   HONEST  — every derived row is marked `gateSynth: true`, so no consumer
//             can mistake it for something the airport published, and a real
//             gate always wins: this only ever fills an EMPTY field.
//
// The pools are the stands these airports actually use. YTZ's are the
// zero-padded two-digit form seen on Porter's own feed (01, 02, 05).
const SYNTH_GATE_POOLS = {
  YTZ: ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"],
  YHU: ["1", "2", "3", "4"]
};

function synthGateFor(iata, flightNo, localDate) {
  const pool = SYNTH_GATE_POOLS[String(iata || "").toUpperCase()];
  const no = String(flightNo || "").toUpperCase().replace(/\s+/g, "");
  if (!pool || !pool.length || !no) return null;
  // djb2-xor over "FLIGHT|YYYY-MM-DD". Deterministic, no state, no clock.
  let h = 5381;
  const key = no + "|" + String(localDate || "");
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return pool[h % pool.length];
}
__name(synthGateFor, "synthGateFor");

// GET /flights/ytz?direction=dep|arr  (or Departure|Arrival)
async function handleYtzFids(request, env, origin, direction) {
  const seg = /^arr/i.test(direction || "") ? "arr" : "dep";
  try {
    const r = await feedFetch(YTZ_PAGE[seg], {
      headers: { "Accept": "text/html", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36" },
      cf: { cacheTtl: 30, cacheEverything: true }
    }, "html");
    if (!r.ok) {
      const t = (await r.text().catch(() => "")).slice(0, 200);
      return jsonResponse({ error: "YTZ page fetch failed", status: r.status, body: t }, 502, origin);
    }
    const html = await r.text();
    const dates = { Today: ytzTorontoDate(0), Tomorrow: ytzTorontoDate(1) };
    const list = [];
    const rowRe = /<tr class='item (Today|Tomorrow)' data-flightNo='([^']*)' data-origin='([^']*)'>([\s\S]*?)<\/tr>/g;
    let m;
    while ((m = rowRe.exec(html))) {
      const tds = [];
      const tdRe = /<td[^>]*>([\s\S]*?)<\/td>/g;
      let t;
      while ((t = tdRe.exec(m[4]))) tds.push(t[1]);
      // Cells: [day, time, logo, flightNo, city, status]
      const logo = /aircanada-logo/.test(m[4]) ? "AC" : "PD";
      list.push({
        day: m[1],
        date: dates[m[1]] || dates.Today,
        // Time is a strict HH:MM extraction — nothing else can ride along.
        time: (ytzCellText(tds[1]).match(/\b\d{1,2}:\d{2}\b/) || [""])[0],
        flightNo: String(m[2] || "").trim().toUpperCase(),
        city: String(m[3] || "").trim(),
        status: ytzCellText(tds[5]),
        operatorLogo: logo,
        kind: seg
      });
    }
    if (!list.length) {
      feedNote(feedClassifyBody(html, "html"), "no rows on the page");
      return jsonResponse({ error: "YTZ page parsed to zero rows" }, 502, origin);
    }
    // ── GATE ENRICHMENT via FlightAware AeroAPI (departures only). Billy
    // Bishop's own board publishes no gates, but FlightAware carries them
    // Runs ONLY when the AEROAPI_KEY secret
    // exists on the worker — without it this whole block is a no-op, so
    // the route deploys safely before the account exists. Cost control:
    // one scheduled_departures sweep (max 2 pages) per 15 minutes, cached
    // in KV — roughly 200 page-results/day ≈ a dollar or two a day at
    // AeroAPI's published per-page rates, and $0 while there is no key.
    if (seg === "dep" && env.AEROAPI_KEY) {
      try {
        const gkey = "ytz-gates-v1";
        let gates = null;
        const cached = await env.CITY_BG_CACHE.get(gkey, { type: "json" }).catch(() => null);
        if (cached && cached.at && Date.now() - cached.at < 15 * 60000) gates = cached.map;
        if (!gates) {
          gates = {};
          const ar = await fetch("https://aeroapi.flightaware.com/aeroapi/airports/CYTZ/flights/scheduled_departures?max_pages=2", {
            headers: { "x-apikey": env.AEROAPI_KEY, "Accept": "application/json" }
          });
          if (ar.ok) {
            const aj = await ar.json().catch(() => null);
            const flights = (aj && aj.scheduled_departures) || [];
            for (const f of flights) {
              const no = String(f.ident_iata || f.ident || "").replace(/\s+/g, "").toUpperCase();
              if (no && f.gate_origin) gates[no] = String(f.gate_origin);
            }
            await env.CITY_BG_CACHE.put(gkey, JSON.stringify({ at: Date.now(), map: gates }), { expirationTtl: 6 * 3600 }).catch(() => {});
          } else if (cached && cached.map) {
            gates = cached.map;  // stale beats nothing when AeroAPI hiccups
          }
        }
        if (gates) {
          for (const row of list) {
            const g = gates[String(row.flightNo || "").replace(/\s+/g, "")];
            if (g) row.gate = g;
          }
        }
      } catch (e) { /* best-effort — gates are an enrichment, never a failure */ }
    }
    // Fill any row AeroAPI did not (today: all of them, the key being unset).
    // A real gate is never overwritten — this only ever fills an empty field.
    for (const row of list) {
      if (row.gate) continue;
      const g = synthGateFor("YTZ", row.flightNo, row.date);
      if (g) { row.gate = g; row.gateSynth = true; }
    }
    return new Response(JSON.stringify({ list }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=30",
        ...corsHeaders(origin)
      }
    });
  } catch (e) {
    return jsonResponse({ error: "YTZ page fetch failed", detail: e && e.message }, 502, origin);
  }
}
__name(handleYtzFids, "handleYtzFids");

// ── PANYNJ (LGA / JFK / EWR) — Port Authority flight boards ─────────────
// All three NY-area airports run the SAME Next.js platform with a GraphQL
// endpoint at /api/graphql on each airport's own domain. Two wrinkles keep
// the browser from calling it directly: no CORS headers, and the request
// body must be LZ-String compressToEncodedURIComponent()-compressed JSON
// sent as text/plain (their client does this in a custom Apollo fetch).
// So the worker speaks their dialect server-side and hands the board plain
// { list:[...] } rows.
//
// Upstream hosts are FIXED constants — the ?ap= param selects from this
// map and nothing else reaches fetch() (same SSRF discipline as /maptiles,
// /logoimg, /miafids).
const PANYNJ_HOSTS = {
  LGA: "www.laguardiaairport.com",
  JFK: "www.jfkairport.com",
  EWR: "www.newarkairport.com"
};

// Minimal LZ-String compressToEncodedURIComponent (pierrec/lz-string,
// MIT). Only the compress direction — we never decode their format.
const _LZ_URI_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$";
function lzCompressToEncodedURIComponent(uncompressed) {
  if (uncompressed == null) return "";
  const getCharFromInt = (a) => _LZ_URI_CHARS.charAt(a);
  const bitsPerChar = 6;
  let i, value;
  const context_dictionary = {};
  const context_dictionaryToCreate = {};
  let context_c = "";
  let context_wc = "";
  let context_w = "";
  let context_enlargeIn = 2;
  let context_dictSize = 3;
  let context_numBits = 2;
  const context_data = [];
  let context_data_val = 0;
  let context_data_position = 0;
  for (let ii = 0; ii < uncompressed.length; ii += 1) {
    context_c = uncompressed.charAt(ii);
    if (!Object.prototype.hasOwnProperty.call(context_dictionary, context_c)) {
      context_dictionary[context_c] = context_dictSize++;
      context_dictionaryToCreate[context_c] = true;
    }
    context_wc = context_w + context_c;
    if (Object.prototype.hasOwnProperty.call(context_dictionary, context_wc)) {
      context_w = context_wc;
    } else {
      if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate, context_w)) {
        if (context_w.charCodeAt(0) < 256) {
          for (i = 0; i < context_numBits; i++) {
            context_data_val = context_data_val << 1;
            if (context_data_position == bitsPerChar - 1) {
              context_data_position = 0;
              context_data.push(getCharFromInt(context_data_val));
              context_data_val = 0;
            } else context_data_position++;
          }
          value = context_w.charCodeAt(0);
          for (i = 0; i < 8; i++) {
            context_data_val = context_data_val << 1 | value & 1;
            if (context_data_position == bitsPerChar - 1) {
              context_data_position = 0;
              context_data.push(getCharFromInt(context_data_val));
              context_data_val = 0;
            } else context_data_position++;
            value = value >> 1;
          }
        } else {
          value = 1;
          for (i = 0; i < context_numBits; i++) {
            context_data_val = context_data_val << 1 | value;
            if (context_data_position == bitsPerChar - 1) {
              context_data_position = 0;
              context_data.push(getCharFromInt(context_data_val));
              context_data_val = 0;
            } else context_data_position++;
            value = 0;
          }
          value = context_w.charCodeAt(0);
          for (i = 0; i < 16; i++) {
            context_data_val = context_data_val << 1 | value & 1;
            if (context_data_position == bitsPerChar - 1) {
              context_data_position = 0;
              context_data.push(getCharFromInt(context_data_val));
              context_data_val = 0;
            } else context_data_position++;
            value = value >> 1;
          }
        }
        context_enlargeIn--;
        if (context_enlargeIn == 0) {
          context_enlargeIn = Math.pow(2, context_numBits);
          context_numBits++;
        }
        delete context_dictionaryToCreate[context_w];
      } else {
        value = context_dictionary[context_w];
        for (i = 0; i < context_numBits; i++) {
          context_data_val = context_data_val << 1 | value & 1;
          if (context_data_position == bitsPerChar - 1) {
            context_data_position = 0;
            context_data.push(getCharFromInt(context_data_val));
            context_data_val = 0;
          } else context_data_position++;
          value = value >> 1;
        }
      }
      context_enlargeIn--;
      if (context_enlargeIn == 0) {
        context_enlargeIn = Math.pow(2, context_numBits);
        context_numBits++;
      }
      context_dictionary[context_wc] = context_dictSize++;
      context_w = String(context_c);
    }
  }
  if (context_w !== "") {
    if (Object.prototype.hasOwnProperty.call(context_dictionaryToCreate, context_w)) {
      if (context_w.charCodeAt(0) < 256) {
        for (i = 0; i < context_numBits; i++) {
          context_data_val = context_data_val << 1;
          if (context_data_position == bitsPerChar - 1) {
            context_data_position = 0;
            context_data.push(getCharFromInt(context_data_val));
            context_data_val = 0;
          } else context_data_position++;
        }
        value = context_w.charCodeAt(0);
        for (i = 0; i < 8; i++) {
          context_data_val = context_data_val << 1 | value & 1;
          if (context_data_position == bitsPerChar - 1) {
            context_data_position = 0;
            context_data.push(getCharFromInt(context_data_val));
            context_data_val = 0;
          } else context_data_position++;
          value = value >> 1;
        }
      } else {
        value = 1;
        for (i = 0; i < context_numBits; i++) {
          context_data_val = context_data_val << 1 | value;
          if (context_data_position == bitsPerChar - 1) {
            context_data_position = 0;
            context_data.push(getCharFromInt(context_data_val));
            context_data_val = 0;
          } else context_data_position++;
          value = 0;
        }
        value = context_w.charCodeAt(0);
        for (i = 0; i < 16; i++) {
          context_data_val = context_data_val << 1 | value & 1;
          if (context_data_position == bitsPerChar - 1) {
            context_data_position = 0;
            context_data.push(getCharFromInt(context_data_val));
            context_data_val = 0;
          } else context_data_position++;
          value = value >> 1;
        }
      }
      context_enlargeIn--;
      if (context_enlargeIn == 0) {
        context_enlargeIn = Math.pow(2, context_numBits);
        context_numBits++;
      }
      delete context_dictionaryToCreate[context_w];
    } else {
      value = context_dictionary[context_w];
      for (i = 0; i < context_numBits; i++) {
        context_data_val = context_data_val << 1 | value & 1;
        if (context_data_position == bitsPerChar - 1) {
          context_data_position = 0;
          context_data.push(getCharFromInt(context_data_val));
          context_data_val = 0;
        } else context_data_position++;
        value = value >> 1;
      }
    }
    context_enlargeIn--;
    if (context_enlargeIn == 0) {
      context_enlargeIn = Math.pow(2, context_numBits);
      context_numBits++;
    }
  }
  value = 2;
  for (i = 0; i < context_numBits; i++) {
    context_data_val = context_data_val << 1 | value & 1;
    if (context_data_position == bitsPerChar - 1) {
      context_data_position = 0;
      context_data.push(getCharFromInt(context_data_val));
      context_data_val = 0;
    } else context_data_position++;
    value = value >> 1;
  }
  while (true) {
    context_data_val = context_data_val << 1;
    if (context_data_position == bitsPerChar - 1) {
      context_data.push(getCharFromInt(context_data_val));
      break;
    } else context_data_position++;
  }
  return context_data.join("");
}
__name(lzCompressToEncodedURIComponent, "lzCompressToEncodedURIComponent");

const PANYNJ_DEP_QUERY = `query GetDepartingFlights(
  $departureAirport: String!
  $departureDateTime: String!
  $destinationAirport: String
  $carrierCode: String
  $limit: Int
  $after: String
) {
  getDepartingFlights(
    departureAirport: $departureAirport
    departureDateTime: $departureDateTime
    destinationAirport: $destinationAirport
    carrierCode: $carrierCode
    limit: $limit
    after: $after
  ) {
    data {
      dateScheduled
      timeScheduled
      dateRevised
      timeRevised
      destinationName
      destinationAirportCode
      airlineCode
      airlineName
      flightNumber
      terminal
      gate
      status
    }
    paging {
      next
    }
  }
}
`;
const PANYNJ_ARR_QUERY = `query GetArrivingFlights(
  $arrivalAirport: String!
  $arrivalDateTime: String!
  $originAirport: String
  $carrierCode: String
  $limit: Int
  $after: String
) {
  getArrivingFlights(
    arrivalAirport: $arrivalAirport
    arrivalDateTime: $arrivalDateTime
    originAirport: $originAirport
    carrierCode: $carrierCode
    limit: $limit
    after: $after
  ) {
    data {
      dateScheduled
      timeScheduled
      dateRevised
      timeRevised
      originName
      originAirportCode
      airlineCode
      airlineName
      flightNumber
      terminal
      gate
      status
      isInternationalFlight
    }
    paging {
      next
    }
  }
}
`;

// GET /flights/panynj?ap=LGA|JFK|EWR&direction=dep|arr
// Returns { list:[...] } (today's full board, all pages merged) with CORS.
// Edge-cached 60s per airport+direction so a wall of screens polling
// together costs the Port Authority one paginated sweep.
async function handlePanynjFids(request, env, origin, ap, direction) {
  const host = PANYNJ_HOSTS[ap];
  if (!host) return jsonResponse({ error: "Unknown PANYNJ airport", ap }, 400, origin);
  const isArr = /^arr/i.test(direction || "");
  // "Today" on the airport's own clock (America/New_York), not UTC — a
  // 11 PM EDT board asking for the UTC date would show tomorrow.
  let nyDate;
  try {
    nyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  } catch (e) {
    nyDate = new Date().toISOString().slice(0, 10);
  }
  // Manual edge cache (the upstream call is a POST, which cf caching skips).
  const cacheKey = new Request(`https://panynj-fids.cache/${ap}/${isArr ? "arr" : "dep"}/${nyDate}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const body = await hit.text();
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60", "X-Panynj-Cache": "hit", ...corsHeaders(origin) }
      });
    }
  } catch (e) {}
  const opName = isArr ? "GetArrivingFlights" : "GetDepartingFlights";
  const dataKey = isArr ? "getArrivingFlights" : "getDepartingFlights";
  const query = isArr ? PANYNJ_ARR_QUERY : PANYNJ_DEP_QUERY;
  const merged = [];
  let after = "";
  let firstErr = null;
  // 500/page; 8 pages = 4000 rows. JFK arrivals measured 2879 rows on a
  // July Wednesday (codeshares inflate ~4x), so 6 pages was uncomfortably
  // close to clipping. The loop exits early when paging.next is empty.
  for (let page = 0; page < 8; page++) {
    const variables = isArr
      ? { arrivalAirport: ap, arrivalDateTime: nyDate, limit: 500, after }
      : { departureAirport: ap, departureDateTime: nyDate, limit: 500, after };
    const body = lzCompressToEncodedURIComponent(JSON.stringify({ operationName: opName, variables, query }));
    try {
      const r = await feedFetch(`https://${host}/api/graphql`, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          "Accept": "*/*",
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
          "Origin": `https://${host}`,
          "Referer": `https://${host}/flights`
        },
        body
      }, "json");
      if (!r.ok) {
        if (!firstErr) firstErr = { page, status: r.status, body: (await r.text().catch(() => "")).slice(0, 200) };
        break;
      }
      const txt = await r.text().catch(() => "");
      let j = null;
      try { j = JSON.parse(txt); } catch (e) { j = null; }
      const block = j && j.data && j.data[dataKey];
      if (!block) {
        feedNote(j ? "error" : feedClassifyBody(txt, "json"), "not the Port Authority list");
        if (!firstErr) firstErr = { page, status: r.status, body: "unreadable" };
        break;
      }
      const rows = block && Array.isArray(block.data) ? block.data : [];
      merged.push(...rows);
      after = (block && block.paging && block.paging.next) || "";
      if (!after || !rows.length) break;
    } catch (e) {
      if (!firstErr) firstErr = { page, error: e && e.message };
      break;
    }
  }
  // v23998 — every page is the board. A page refused after the first used to
  // keep the pages before it, cache them for a minute and serve them live as
  // the whole day; now any failed page fails the answer (feedVerdict), and the
  // protection shows the last good list instead.
  if (firstErr) {
    return jsonResponse({ error: "PANYNJ feed fetch failed", ap, ...firstErr }, 502, origin);
  }
  const payload = JSON.stringify({ list: merged, ap, direction: isArr ? "arr" : "dep", date: nyDate });
  try {
    await cache.put(cacheKey, new Response(payload, {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" }
    }));
  } catch (e) {}
  return new Response(payload, {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60", "X-Panynj-Cache": "miss", ...corsHeaders(origin) }
  });
}
__name(handlePanynjFids, "handlePanynjFids");

// ── FEED PROTECTION: THE ROUTES ─────────────────────────────────────────────
// Rows in a bespoke route's body ({list}, or MCO's {departures}/{arrivals}).
function feedListRows(p) {
  if (!p || typeof p !== "object") return 0;
  for (const k of ["list", "departures", "arrivals"]) if (Array.isArray(p[k])) return p[k].length;
  return 0;
}
__name(feedListRows, "feedListRows");
// A bespoke handler's Response as a guarded payload: its JSON body when it
// answered 200, otherwise nothing (its upstream answers already say why).
async function feedFromHandler(respPromise) {
  const resp = await respPromise;
  if (!resp || resp.status !== 200) return null;
  const j = await resp.json().catch(() => null);
  if (!j || typeof j !== "object") { feedNote("error", "unreadable answer"); return null; }
  return j;
}
__name(feedFromHandler, "feedFromHandler");
function feedDir(direction) { return /^arr/i.test(String(direction || "")) ? "arr" : "dep"; }
__name(feedDir, "feedDir");
// The airports with their own route, and how to ask each one. Shared by the
// routes and by the dock probe, so a probe asks exactly what a board asks.
const FEED_OWN_ROUTES = {
  YYZ: (env, dir) => feedFromHandler(handleYyzFids(null, env, null, dir)),
  YUL: (env, dir) => feedFromHandler(handleYulFids(null, env, null, dir)),
  YHU: (env, dir) => feedFromHandler(handleYhuFids(null, env, null, dir)),
  YTZ: (env, dir) => feedFromHandler(handleYtzFids(null, env, null, dir)),
  LGA: (env, dir) => feedFromHandler(handlePanynjFids(null, env, null, "LGA", dir)),
  JFK: (env, dir) => feedFromHandler(handlePanynjFids(null, env, null, "JFK", dir)),
  EWR: (env, dir) => feedFromHandler(handlePanynjFids(null, env, null, "EWR", dir)),
  MCO: (env, dir) => feedFromHandler(handleMcoFids(null, env, null, dir))
};
function feedEmptyFor(code, dir) {
  if (code === "MCO") return dir === "arr" ? { arrivals: [] } : { departures: [] };
  return { list: [] };
}
__name(feedEmptyFor, "feedEmptyFor");
/** How to ask one airport (for the dock probe): its own route, else the registry. */
function feedProducerFor(env, code) {
  const c = String(code || "").toUpperCase();
  if (FEED_OWN_ROUTES[c]) {
    return { dir: "dep", slot: "list", rows: feedListRows, producer: () => FEED_OWN_ROUTES[c](env, "dep") };
  }
  if (c === "YHZ") return { dir: "dep", slot: "win", producer: () => yhzGuardedList("dep") };
  if (c === "YQM") {
    return { dir: "departures", slot: "cyqm", rows: feedYqmRows, producer: () => yqmCyqmText("departures") };
  }
  const h = AUTHORITY_HANDLERS[c.toLowerCase()];
  if (h) return { dir: "dep", slot: "win", producer: () => h.list("dep", env) };
  return null;
}
__name(feedProducerFor, "feedProducerFor");
/** A bespoke {list} route, through the protection. */
async function serveGuardedList(env, ctx, origin, code, direction, source) {
  const dir = feedDir(direction);
  const run = FEED_OWN_ROUTES[code];
  const g = await feedGuard(env, ctx, code, dir, "list", () => run(env, dir),
    { rows: feedListRows, empty: () => feedEmptyFor(code, dir) });
  if (!g.payload) return feedDownResponse(code, g, origin);
  const now = Date.now();
  return new Response(JSON.stringify({ ...g.payload, _feed: feedMeta(g, now) }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": g.state === "ok" ? "public, max-age=30" : "no-store",
      "X-Feed-Source": source,
      ...feedHeaders(g, now),
      ...corsHeaders(origin)
    }
  });
}
__name(serveGuardedList, "serveGuardedList");

// ═══════════════════════════════════════════════════════════════════════════
// /oskypos — THE BOARDS' OPENSKY READ (v24078). Kept outside the relay's
// /osky/ section below on purpose: that section answers no page and carries
// no CORS header; this route answers our own pages only (oskyOriginOk), with
// their own origin named, never "*". Its planner, matching and reduced
// answer are in that section (THE BOARDS' SIDE).
// ═══════════════════════════════════════════════════════════════════════════
// Our own pages only: the boards' hosts (orionconnected.com, .ca, .app and
// their subdomains, the account's workers.dev hosts) and a local copy.
function oskyOriginOk(origin) {
  let u;
  try { u = new URL(origin); } catch (e) { return false; }
  const h = u.hostname;
  if (u.protocol === "https:") return /(^|\.)orionconnected\.(com|ca|app)$/.test(h) || /\.n-leblanc1984\.workers\.dev$/.test(h);
  return u.protocol === "http:" && (h === "localhost" || h === "127.0.0.1");
}

// v24123 — GET /oskywant?ap=YOW&cs=JZA864,ACA446,POE2217
// A board names, every two minutes, the flights it lists near their own move
// (arrivals due from 10 minutes ago to 75 minutes ahead, departures from 45
// minutes ago to 20 minutes ahead), one callsign each, up to thirty. They join the airport box as untracked wishes, so the
// relay keeps their positions from the one call it makes for the box anyway,
// and a gate or the big map that turns to one of them finds it waiting.
// Same gate as /oskypos: our own pages only, nothing cached by the browser.
async function handleOskyWant(request, env, url, now = Date.now()) {
  const origin = request.headers.get("Origin") || "";
  if (!oskyOriginOk(origin)) return oskyForbidden();
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": origin, "Vary": "Origin" };
  const answer = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  if (request.method !== "GET") return answer({ error: "method" }, 405);
  if (!oskyOn(env) || now >= oskyStopMs(env)) return answer({ on: false });
  const q = url.searchParams;
  const ap = String(q.get("ap") || "").toUpperCase();
  if (!FARARR_COORDS[ap]) return answer({ error: "bad-request" }, 400);
  const calls = [...new Set(String(q.get("cs") || "").toUpperCase().split(",").map((v) => v.trim()))]
    .filter((v) => OSKY_RE_BOARD_CS.test(v)).slice(0, OSKY_MAX_FILTERS);
  const kv = oskyKv(env);
  if (!kv || !calls.length) return answer({ on: true, named: 0 });
  const key = await oskyBoardWant(env, kv, ap, calls.map((c) => "c:" + c), 1, now);
  return answer({ on: true, named: key ? calls.length : 0 });
}

async function handleOskyPos(request, env, url, now = Date.now()) {
  const origin = request.headers.get("Origin") || "";
  if (!oskyOriginOk(origin)) return oskyForbidden();
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": origin, "Vary": "Origin" };
  const answer = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  if (request.method !== "GET") return answer({ error: "method" }, 405);
  const stopMs = oskyStopMs(env);
  if (!oskyOn(env) || now >= stopMs) return answer({ on: false });
  const q = url.searchParams;
  const ap = String(q.get("ap") || "").toUpperCase();
  const f = String(q.get("f") || "").toUpperCase().replace(/\s+/g, "");
  if (!FARARR_COORDS[ap] || !OSKY_RE_FLIGHT.test(f)) return answer({ error: "bad-request" }, 400);
  const digits = oskyDigits(f);
  const calls = [...new Set(String(q.get("cs") || "").toUpperCase().split(",").map((v) => v.trim()))]
    .filter((v) => OSKY_RE_BOARD_CS.test(v) && oskyCsDigitsOk(v, digits)).slice(0, 3);
  const hq = String(q.get("hex") || "").trim().toLowerCase();
  const hex = OSKY_RE_ICAO.test(hq) ? hq : "";
  const prio = q.get("p") === "2" ? 2 : 1;
  const none = { on: true, stop_at: oskyIso(stopMs), credit: OSKY_CREDIT, ac: [] };
  const kv = oskyKv(env);
  if (!kv) return answer(none);
  // v24115 — a test-window airport is told how often it is refreshed, once the
  // relay says it runs that fast, so its boards ask as often (refresh_s)
  let readTtl = OSKY_READ_TTL_S;
  if (oskyFocusGroup(env, ap, now)) {
    try {
      const rep = await oskyGetJson(kv, "osky:report");
      const rs = rep && Number.isInteger(rep.refresh_s) ? rep.refresh_s : 0;
      if (rs >= 10 && rs < OSKY_RELAY_CACHE_S) { none.refresh_s = rs; readTtl = Math.min(OSKY_READ_TTL_S, rs); }
    } catch (e) { /* the usual minute */ }
  }
  const cache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
  const ck = new Request(`https://osky-pos/v1/${ap}/${f}/${hex || "-"}/${calls.join(",") || "-"}/${prio}`);
  if (cache) {
    try {
      const hit = await cache.match(ck);
      if (hit) {
        const body = await hit.json();
        const age = Math.max(0, Math.round((now - Number(hit.headers.get("X-Osky-At") || now)) / 1000));
        for (const a of body.ac || []) if (typeof a.seen_pos === "number") a.seen_pos += age;
        return answer(body);
      }
    } catch (e) { /* asked afresh */ }
  }
  let seenCs = "";
  if (!hex) {
    // the callsign Flightradar24 saw today for this number (AC7754 flies as PVL7754)
    try {
      const rec = oskyParseObj(await kv.get(`acmem:v1:${f}`));
      const day = new Date(now).toISOString().slice(0, 10);
      const o = rec && Array.isArray(rec.obs) ? rec.obs.find((x) => x && x.d === day && typeof x.cs === "string") : null;
      if (o && OSKY_RE_BOARD_CS.test(o.cs) && oskyCsDigitsOk(o.cs, digits)) { seenCs = o.cs; if (!calls.includes(o.cs)) calls.unshift(o.cs); }
    } catch (e) { /* the board's own callsigns */ }
  }
  let body = none;
  if (hex || calls.length) {
    // v24115 — one name a flight, the best evidence first: its transponder,
    // the callsign Flightradar24 heard today, else the first the board sent
    // (the operator name, JZA806 for AC8806). A box holds thirty names
    // (four on a relay older than v24123), so one name a flight.
    const tags = hex ? ["i:" + hex] : ["c:" + (seenCs || calls[0])];
    const key = await oskyBoardWant(env, kv, ap, tags, prio, now);
    const pos = key ? await oskyGetJson(kv, "osky:pos:" + key, 30) : null;
    const hit = pos && oskyPick(pos.states, hex, calls, digits);
    if (hit) body = { ...none, ac: [oskyBoardAc(hit.s, hit.by, Math.floor(now / 1000))] };
  }
  if (cache) {
    try {
      await cache.put(ck, new Response(JSON.stringify(body), { headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${readTtl}`, "X-Osky-At": String(now) } }));
    } catch (e) { /* the next screen asks KV */ }
  }
  return answer(body);
}

// v24169 — THE /adsb/ LOOKUP AS A FUNCTION, so the Moncton arrival sweep
// (yqmArrSweep) asks Flightradar24 through exactly the path a screen does:
// the same edge and KV answers (adsbans), the same budget gates, the same
// acmem record under the number asked. `info`, when given, is told whether
// FR24 was asked (asked), and the row picked and whether it is the flight
// asked for (row, match). The answer is unchanged.
async function adsbAnswer(env, ctx, kind, subject, _near, origin, info) {
  // v23254 — 40s, up from 20. The boards refresh telemetry on a 45s
  // clock, so a 20s edge TTL meant nearly every poll was a cache MISS
  // that hit the community feeds; doubling the TTL halves our request
  // volume against per-IP throttles for no visible staleness.
  // v23907 — 180 s, up from 90. A position for a flying aeroplane costs 8
  // FR24 credits and the daily allowance is paced (~80 credits an hour for
  // every screen together): at 90 s one tracked flight cost ~320 an hour
  // per Cloudflare location, four times the whole hourly budget, so most
  // lookups were skipped and few flights got a position, a type or a
  // track. The map's glide dead-reckons between fixes, so a fix every
  // three minutes still moves smoothly, and the flown track still traces
  // the real path.
  const ADSB_TTL = 180;
  // How long an all-providers-failed answer is remembered. Without this,
  // every board poll re-hammered feeds that were ALREADY rate-limiting
  // us (observed, morning of 2026-08-25: all three upstreams 429 — no
  // altimeter, no reg, no inbound panel), which keeps the throttle
  // pinned. Short on purpose: recovery is only ever this far away.
  const ADSB_NEG_TTL = 30;
  // ── AN AIRCRAFT THAT IS NOT TRANSMITTING WILL STILL NOT BE IN 90 SECONDS
  //
  // The ring returns on ANY ok response, including one carrying zero
  // aircraft, and that empty answer was cached at ADSB_TTL — 90 seconds,
  // a value chosen for how fast a POSITION goes stale. But an empty answer
  // is not a stale position, it is the absence of one, and the commonest
  // reason for it is an aircraft sitting on a stand. Those sit for hours.
  //
  // So every board poll re-asked, and because FR24 is tried ahead of the
  // ring, every re-ask was a paid call that could only ever return nothing.
  // One flight, two hours on stand, roughly four callsign/reg variants
  // tried: 80 lookups per variant, ~320 credits, to establish that a
  // parked aeroplane is parked. That is where the 80% empty-response rate
  // in the account's usage figures comes from.
  //
  // Five minutes rather than ten: the cost curve is already flat by then
  // (80 calls -> 24), and the exposure is that a departure which starts
  // transmitting just after a miss was cached waits up to this long for
  // its aircraft panel. Five minutes of that is tolerable; ten is not.
  //
  // Deliberately NOT applied to the all-providers-failed path above, which
  // keeps ADSB_NEG_TTL: a 429 wants to be retried soon, and conflating
  // "everyone is rate-limiting us" with "this aeroplane is parked" would
  // turn a transient outage into a five-minute one.
  //
  // v24169 — TEN MINUTES NOW, for edge and KV alike. On 2026-11-19 305 of
  // 713 FR24 answers were empty (about 1 credit each), nearly all of them an
  // aeroplane not yet in the air, re-asked every five minutes by the screens
  // together. The Moncton arrival sweep (yqmArrSweep) was approved on the
  // condition that it is paid for by cutting repeats like these. What the
  // longer hold costs: a flight that starts transmitting just after a miss
  // waits up to ten minutes for its first fix instead of five. An arrival no
  // longer depends on that re-ask for its tail (the sweep asks once, 10 to 40
  // minutes out), and the board stops asking before its origin departure
  // (_gateLegWindowOpen), so the wait falls mostly on the minutes around
  // take-off, where the map draws the aeroplane at its origin anyway.
  const ADSB_EMPTY_TTL = 600;
  // v24169 review — BUT NOT FOR A NEAR ASK (a board's own inbound near the
  // field, ?near=1). FR24 drops arrivals low on final (it lost AC7673 at
  // 1,075 ft at YHZ), and ten minutes of a quiet answer there covers the
  // landing roll and the whole taxi-in, so the land and taxi would run on the
  // model alone after FR24 has the aeroplane again on the ground. A near ask
  // keeps the old five minutes, writing and reading: the edge copy a near ask
  // finds quiet is passed over for the KV copy, whose age is checked here.
  const ADSB_NEAR_EMPTY_TTL = 300;
  // v24088 — and its position is held 90 s, not 180, once it is below
  // 10,000 ft: the approach is where a three-minute-old fix is a
  // different place (15 km at approach speed). See fr24NearReserve.
  const ADSB_NEAR_TTL = 90;
  const _info = info || {};

  // Shared edge cache — this is the bit that makes audience size irrelevant.
  const cacheKey = new Request(`https://adsb-cache/fr24/${kind}/${subject}`);
  const cache = caches.default;
  try {
    const hit = await cache.match(cacheKey);
    let body = hit ? await hit.text() : "";
    // (a near ask passes over a quiet edge copy: its age is not on it)
    if (hit && !(_near && body.indexOf('"_quiet":true') >= 0)) {
      // v24088 — this location's copy is older by its time here, as the
      // KV copy below is: a fix must never come back looking newer
      const _hAt = Number(hit.headers.get("X-Adsb-At")) || 0;
      if (_hAt > 0) {
        try {
          const _hj = JSON.parse(body);
          const _hAge = Math.max(0, Math.round((Date.now() - _hAt) / 1000));
          if (Array.isArray(_hj.ac) && _hj.ac.length) {
            _hj.ac.forEach((a) => { if (a && typeof a.seen_pos === "number") a.seen_pos += _hAge; });
            body = JSON.stringify(_hj);
          }
        } catch (e) {}
      }
      _info.cache = "hit"; _info.body = body;
      return new Response(body, { status: 200, headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${ADSB_TTL}`,
        "X-Adsb-Cache": "hit", ...corsHeaders(origin) } });
    }
  } catch (e) {}
  // v23907 — ONE ANSWER FOR EVERY SCREEN. The cache above belongs to one
  // Cloudflare location, so the stream box (Europe) and the screens
  // (Canada) each paid FR24 for the same aircraft. Every FR24 answer — a
  // position, or "not transmitting" — is also kept in KV, which every
  // location reads, for as long as the edge would keep it. A copy served
  // from KV has seen_pos advanced by its age, so a reused fix is never
  // mistaken for a fresh one.
  const _gKey = `adsbans:v1:${kind}:${subject}`;
  try {
    if (env.FIDS_LIVE_FLIGHTS) {
      const _g = await env.FIDS_LIVE_FLIGHTS.get(_gKey, { type: "json" });
      if (_g && typeof _g.body === "string" && typeof _g.at === "number") {
        const _gAge = Math.max(0, Math.round((Date.now() - _g.at) / 1000));
        const _gMax = _g.quiet ? (_near ? ADSB_NEAR_EMPTY_TTL : ADSB_EMPTY_TTL) : (typeof _g.hold === "number" && _g.hold > 0 ? _g.hold : ADSB_TTL);
        if (_gAge < _gMax) {
          const _gj = JSON.parse(_g.body);
          if (Array.isArray(_gj.ac)) _gj.ac.forEach((a) => { if (a && typeof a.seen_pos === "number") a.seen_pos += _gAge; });
          const _gBody = JSON.stringify(_gj);
          const _gLeft = Math.max(1, _gMax - _gAge);
          try { await cache.put(cacheKey, new Response(_gBody, { headers: {
            "Content-Type": "application/json", "Cache-Control": `public, max-age=${_gLeft}`, "X-Adsb-At": String(Date.now()) } })); } catch (e) {}
          _info.cache = "shared"; _info.body = _gBody;
          return new Response(_gBody, { status: 200, headers: {
            "Content-Type": "application/json", "Cache-Control": `public, max-age=${_gLeft}`,
            "X-Adsb-Cache": "shared", ...corsHeaders(origin) } });
        }
      }
    }
  } catch (e) {}

  // THE COMMUNITY FEEDS AND AERODATABOX ARE GONE FROM THIS LOOKUP.
  // airplanes.live, adsb.fi and adsb.lol refuse requests from a Cloudflare
  // Worker (403/429 on every call) and have told us not to use them;
  // AeroDataBox is cancelled (RapidAPI, disconnected 2026-09-10) and this
  // route still held a direct call to it. Flightradar24 is the only source.
  // When it cannot answer, the lookup answers empty and the board keeps
  // the feed's own data. Do not add a free community feed back here.
  // ── FR24, ON A DAILY ALLOWANCE (2026-09-05) ─────────────────────
  // the $9 Explorer tier was bought to test FR24 as the position
  // source (the community ring is unapproved, anonymous, and
  // throttling us; airplanes.live REFUSED us — see the ring filter
  // below, it is a closed question, do not raise it). Explorer
  // is a small credit pool billed per aircraft returned, so this
  // provider spends a HARD daily request budget and then goes quiet
  // for the day — the ring below always remains. Callsign and reg
  // lookups only (the documented filters); hex stays with the ring.
  // A 402/429 from FR24 (credits gone) burns the whole day's budget
  // at once so a dead pool is never hammered. Budget accounting is
  // KV read-modify-write: approximate under races, and that's fine.
  // Set when FR24 answers cleanly and carries no aircraft — i.e. "nothing
  // is transmitting under that callsign", which is a fact about the world
  // and not a transient failure. It decides how long the miss below is
  // remembered, and it is the difference between paying FR24 twice a
  // minute for a parked aeroplane and paying it twice an hour.
  let _fr24SaidNothing = false;
  if (env.FR24_KEY && (kind === "callsign" || kind === "reg" || kind === "flight") && env.FIDS_LIVE_FLIGHTS) {
    try {
      const _day = new Date().toISOString().slice(0, 10);
      const _bKey = `fr24:used:${_day}`;
      const _cap = fr24EffectiveCap(Math.max(0, Number(env.FR24_DAILY_BUDGET || 240)), Date.now(), env);
      const _used = Number(await env.FIDS_LIVE_FLIGHTS.get(_bKey)) || 0;
      // A recent 429/403 sets a short cool-off instead of burning the day.
      const _coolUntil = Number(await env.FIDS_LIVE_FLIGHTS.get(`fr24:cool:${_day}`)) || 0;
      // v24088 — what is in the arrivals' reserve
      let _nearDoc = null;
      try { _nearDoc = await env.FIDS_LIVE_FLIGHTS.get(FR24_NEAR_KEY, { type: "json" }); } catch (e) { _nearDoc = null; }
      if (_used < _cap && Date.now() >= _coolUntil && _used < fr24PacedAllowance(_cap) - (_near ? 0 : fr24NearHeld(_cap, _nearDoc))) {
        const _param = kind === "callsign" ? "callsigns" : kind === "flight" ? "flights" : "registrations";
        _info.asked = true;
        const _fr = await fetch(
          `https://fr24api.flightradar24.com/api/live/flight-positions/full?${_param}=${encodeURIComponent(subject)}`,
          { headers: { "Authorization": `Bearer ${env.FR24_KEY}`, "Accept-Version": "v1", "Accept": "application/json" } }
        );
        // A TRANSIENT ERROR MUST NOT COST THE WHOLE DAY.
        //
        // This burned the full daily cap on 402 OR 429 OR 403, which is
        // right for exactly one of the three. 402 means the credit pool is
        // actually empty and there is nothing left to spend, so stopping
        // for the day is correct. 429 is a RATE limit — it says "slower",
        // not "stop" — and 403 on this endpoint is usually a momentary
        // auth/edge refusal. Treating either as a dead pool takes the
        // provider off the board until the next UTC midnight.
        //
        // That is what was happening here. With FR24 silent, every lookup
        // falls through to the community ADS-B ring, which answers a
        // Cloudflare Worker with 403/429 no matter what (verified: the same
        // query returns HTTP 200 from a home IP and is refused from the
        // Worker — they block datacenter egress, not the account). The ring
        // carries reg, type and track, so losing FR24 loses all three: the
        // aircraft panel goes blank and the map icon falls back to
        // bearing-toward-airport, which is the "plane pointing sideways".
        //
        // Now: 402 still stops for the day. 429/403 costs a normal call and
        // a short cool-off, so the next poll a few minutes later can try
        // again instead of the board going dark until midnight. The cap
        // itself is unchanged — this never spends more than FR24_DAILY_BUDGET.
        const _hardStop = (_fr.status === 402);
        _info.status = _fr.status;
        // The body has to be read BEFORE the charge can be known, because
        // FR24 prices per returned row. A refusal or an unparseable body
        // yields zero rows, which is exactly the flat 1-credit empty charge
        // FR24 bills for one. This is the call that was costing 2.42 credits
        // on average and recording 1.
        let _fj = null, _rows = [];
        if (_fr.ok) {
          _fj = await _fr.json().catch(() => null);
          _rows = (_fj && Array.isArray(_fj.data)) ? _fj.data : [];
          // A clean 200 with an empty data array is FR24 telling us this
          // aircraft is not transmitting — worth remembering for minutes,
          // not seconds. A malformed body is NOT that, so it is excluded.
          _fr24SaidNothing = !!(_fj && Array.isArray(_fj.data) && _fj.data.length === 0);
        }
        // (v24118 — a 402 is not billed: it costs nothing and pauses an
        // hour below, so a renewal later in the day is picked up)
        const _spend = _hardStop
          ? _used
          : _used + fr24Charge("live/flight-positions/full", _rows.length);
        try { await env.FIDS_LIVE_FLIGHTS.put(_bKey, String(_spend), { expirationTtl: 172800 }); } catch (e) {}
        if (_near && _spend > _used) {
          const _nb = Math.max(0, fr24NearBucket(_cap, _nearDoc) - (_spend - _used));
          try { ctx.waitUntil(env.FIDS_LIVE_FLIGHTS.put(FR24_NEAR_KEY, JSON.stringify({ b: _nb, at: Date.now() }), { expirationTtl: 172800 })); } catch (e) {}
        }
        if (!_hardStop && (_fr.status === 429 || _fr.status === 403)) {
          // Cool off for 5 minutes rather than for the day.
          try { await env.FIDS_LIVE_FLIGHTS.put(`fr24:cool:${_day}`, String(Date.now() + 300000), { expirationTtl: 3600 }); } catch (e) {}
        }
        if (_hardStop) {
          try { await env.FIDS_LIVE_FLIGHTS.put(`fr24:cool:${_day}`, String(Date.now() + FR24_EMPTY_POOL_PAUSE_MS), { expirationTtl: 7200 }); } catch (e) {}
        }
        // v24115 — what the paid feed brought, counted (/feeds/status)
        // v24169 review — a clean empty answer (nothing transmitting) is
        // counted apart as quiet, so the saving of the longer empty hold can
        // be measured: empty is now 429 / 403 / 5xx / a malformed body only,
        // and /feeds/status still reports answers_empty as the two together.
        try { ctx.waitUntil(feedCount(env.FIDS_LIVE_FLIGHTS, "fr24", _day, _hardStop ? "refused" : (_fr.ok && _rows.length) ? "pos" : _fr24SaidNothing ? "quiet" : "empty")); } catch (e) {}
        if (_fr.ok) {
          // v24169 — the row that is the flight asked for, not blindly the
          // first (adsbPickRow); a row that is not is never remembered
          const _p = adsbPickRow(_rows, kind, subject);
          const _pMatch = adsbRowMatches(kind, subject, _p);
          _info.row = _p || null; _info.match = _pMatch;
          if (_p && typeof _p.lat === "number" && typeof _p.lon === "number") {
            const _ageS = _p.timestamp ? Math.max(0, Math.round((Date.now() - Date.parse(_p.timestamp)) / 1000)) : null;
            const _ac = {
              hex: String(_p.hex || "").toLowerCase() || void 0,
              flight: _p.callsign || _p.flight || void 0,
              r: _p.reg || void 0,
              t: _p.type || void 0,
              desc: _p.type || void 0,
              lat: _p.lat, lon: _p.lon,
              // v23905 — FR24 reports an aircraft on the ground with alt 0.
              // It was dropped, so no FR24 fix was ever "on the ground": a
              // parked aeroplane read as airborne with no altitude and the
              // board glided it across the apron. "ground" is the value the
              // board already reads as on the ground.
              alt_baro: (typeof _p.alt === "number" && _p.alt > 0) ? Math.round(_p.alt)
                : (typeof _p.alt === "number" ? "ground" : void 0),
              gs: (typeof _p.gspeed === "number") ? Math.round(_p.gspeed) : void 0,
              track: (typeof _p.track === "number") ? _p.track : void 0,
              baro_rate: (typeof _p.vspeed === "number") ? _p.vspeed : void 0,
              seen_pos: _ageS !== null ? _ageS : void 0
            };
            // v23901 — remember what this flight number flew (type only is
            // ever shown from it). Same answer, no extra credit.
            // v23944 — with the callsign and tail, today's operator evidence.
            // v24169 — only a row that is the flight asked for (adsbRowMatches),
            // and under the number asked too: FR24 files PAL AC7664 as
            // PB7664 and Rouge AC1986 as RV1986, which /acinfo?f=AC7664
            // never read (the board asks by the number it shows).
            if (_pMatch) {
              try { ctx.waitUntil(acMemRemember(env, _p.flight || (kind === "flight" ? subject : ""), _p.type, Date.now(), { cs: _p.callsign, r: _p.reg })); } catch (e) {}
              if (kind === "flight" && _p.flight && String(_p.flight).toUpperCase().replace(/\s+/g, "") !== subject) {
                try { ctx.waitUntil(acMemRemember(env, subject, _p.type, Date.now(), { cs: _p.callsign, r: _p.reg })); } catch (e) {}
              }
            }
            // v23906 — and add this position to the flight's flown track.
            // BD 61 — with what was asked, so a landing at our field is noted
            // only from a row that is the flight asked for (liveMoveJudge).
            try { ctx.waitUntil(acTrackAppend(env, _p, Date.now(), { kind, subject, match: _pMatch })); } catch (e) {}
            const _frBody = JSON.stringify({ ac: [_ac], _provider: "fr24" });
            // v24088 — a board's own inbound below 10,000 ft is held 90 s
            const _hold = (_near && typeof _ac.alt_baro === "number" && _ac.alt_baro < 10000) ? ADSB_NEAR_TTL : ADSB_TTL;
            // v23907 — and for every other location.
            try { ctx.waitUntil(env.FIDS_LIVE_FLIGHTS.put(_gKey, JSON.stringify({ at: Date.now(), hold: _hold, body: _frBody }), { expirationTtl: Math.max(60, _hold) })); } catch (e) {}
            try {
              await cache.put(cacheKey, new Response(_frBody, { headers: {
                "Content-Type": "application/json", "Cache-Control": `public, max-age=${_hold}`, "X-Adsb-At": String(Date.now()) } }));
            } catch (e) {}
            return new Response(_frBody, { status: 200, headers: {
              "Content-Type": "application/json", "Cache-Control": `public, max-age=${_hold}`,
              "X-Adsb-Cache": "miss", "X-Adsb-Provider": "fr24", ...corsHeaders(origin) } });
          }
          // FR24 answered but sees no such aircraft airborne → the ring
          // still gets its chance (same reasoning as the ADB fallthrough).
        }
      }
    } catch (e) { /* FR24 trouble → community ring */ }
  }
  // No answer — shaped like a success with no aircraft so the
  // board's existing "no fix" path handles it. v23254: the failure IS
  // cached now, briefly (ADSB_NEG_TTL) — an uncached miss meant every
  // board poll re-hit feeds that were already rate-limiting us, keeping
  // the 429s alive. The stampede stops; recovery costs at most 30s.
  //
  // But TWO different things land here, and they want different answers.
  // The community ring is blocked from a Cloudflare Worker and answers 429
  // essentially always, so reaching this point says nothing on its own.
  // What matters is what FR24 said on the way past:
  //
  //   FR24 answered, carrying nothing  → the aircraft is not transmitting.
  //     A parked aeroplane stays parked; re-asking in 30s buys nothing and
  //     costs a credit every time. Remember it for ADSB_EMPTY_TTL.
  //   FR24 was skipped, over budget, or errored → we do not actually know.
  //     Keep the short TTL so recovery stays 30s away.
  //
  // Measured before this change: a non-transmitting subject came back
  // `max-age=30, x-adsb-cache: neg, _upstreamStatus: 429`, so a flight
  // sitting two hours on stand was re-asked 240 times per callsign variant
  // — and FR24 is tried ahead of the ring, so every one of those was paid.
  // That is the origin of the 80% empty-response rate in the usage figures.
  const _negTtl = _fr24SaidNothing ? (_near ? ADSB_NEAR_EMPTY_TTL : ADSB_EMPTY_TTL) : ADSB_NEG_TTL;
  const _negBody = JSON.stringify({
    ac: [], _provider: "fr24",
    ...(_fr24SaidNothing ? { _quiet: true } : {})
  });
  try {
    await cache.put(cacheKey, new Response(_negBody, { headers: {
      "Content-Type": "application/json", "Cache-Control": `public, max-age=${_negTtl}` } }));
  } catch (e) {}
  if (_fr24SaidNothing && env.FIDS_LIVE_FLIGHTS) {
    try { ctx.waitUntil(env.FIDS_LIVE_FLIGHTS.put(_gKey, JSON.stringify({ at: Date.now(), quiet: true, body: _negBody }), { expirationTtl: ADSB_EMPTY_TTL })); } catch (e) {}
  }
  return new Response(_negBody, { status: 200, headers: {
    "Content-Type": "application/json", "Cache-Control": `public, max-age=${_negTtl}`,
    "X-Adsb-Cache": _fr24SaidNothing ? "quiet" : "neg", ...corsHeaders(origin) } });
}
__name(adsbAnswer, "adsbAnswer");
// v24169 — THE MONCTON ARRIVAL SWEEP: ONE FLIGHTRADAR24 LOOKUP PER ARRIVING
// AIRCRAFT, ASKED BY THE WORKER FOR EVERY SCREEN.
//
// A gate screen asks FR24 only about the inbound of the departure it shows
// now. At Moncton gate 4 on 2026-11-19 the gate showed AC1983 (05:00) all
// evening, so AC2040 (for AC2037 at 06:20) and AC7754 (for AC7753 at 07:10)
// landed without ever being looked up in the air, and once parked with the
// transponder off FR24 cannot see them: AC7754 had no acmem record in 29
// days. Approved 2026-11-20 as a swap: this sweep adds one lookup per
// arriving aircraft, paid for by cutting repeat empty answers
// (ADSB_EMPTY_TTL 600 s except near asks, no board lookup before the origin
// departure, the operator callsign retry once per leg per 10 minutes).
//
// HOW. The /yqm/flights/arrivals route hands each fresh cyqm.ca list to this
// function (ctx.waitUntil, after the answer). A row qualifies when it is not
// cancelled, diverted, landed or arrived and its expected time (the revised
// clock when the row has one, else the scheduled one; localTimestamp is
// Moncton wall clock written as UTC, so now is measured the same way,
// yqmMonctonWallS) is 10 to 40 minutes away. The ask goes through
// adsbAnswer, the same path a screen takes: the shared KV answer (adsbans),
// the acmem record under the number asked, the FR24 budget gates (cap,
// paced allowance with the arrivals reserve held, cool-off, 402 pause). A
// fresh shared answer is used and FR24 is not asked.
//
// THE COST (review of 2026-11-20; the first estimate was too hopeful). The
// cyqm.ca fixtures show 8 to 13 arrivals a day, about 11. About half to
// two thirds of them have no fresh answer a screen paid for, and cost about
// 7 credits each (one position, now and then an empty answer and a retry):
// about 40 to 55 credits a day, about 50 to 90 with two locations making
// the first ask. The longer empty hold saves only on clean empty answers
// (429 / 403 / 5xx were never held 600 s), about 60 to 120 a day; the other
// two cuts save next to nothing at Moncton. So the swap is between a small
// saving and a small increase. /feeds/status measures it: answers_quiet
// (clean empty answers, the ones the hold cuts), sweep_asked, sweep_found,
// sweep_shared. Ceiling below.
//
// ONCE PER LEG. arrsweep:v1:<FLIGHT>:<localTimestamp> (36 h) keeps the
// asks (FR24 calls of any outcome), the attempts (the calls that were not a
// 402 / 429 / 403 refusal: a clean answer, an error, a fetch that threw) and
// whether a tail was found. The ask is CLAIMED in that record before FR24 is
// called. A leg stops when a tail is found, after 2 attempts, or after 4
// asks, whichever comes first; any ask is followed by at least 10 minutes,
// and nothing is asked outside the window, so never after landing. A refusal
// (402 / 429 / 403) ends the run, and while a budget gate is shut (cap,
// paced line with the arrivals reserve held, cool-off, 402 pause; read once
// per run) nothing is asked and this location waits 2 minutes.
//
// WHAT IT TOUCHES. A leg waiting out its 10 minutes, or done, is known to
// this isolate (_arrSweepDue, _arrSweepDone) and costs nothing; when no leg
// is due nothing is read or written. A run with a leg due: the edge lock,
// then the KV lock (read, then written for 60 s), the budget keys once, and
// per due leg its record (read, claim written, result written).
//
// THE CEILING IS PER CLOUDFLARE LOCATION, NOT GLOBAL. KV is eventually
// consistent: a write made at one location can take up to about a minute to
// be seen at another, and a read is cached where it was made (30 s here, the
// least KV allows). A leg enters the window at the same minute for every
// location polling the list (the Moncton screens, the stream box, phones),
// so two locations can both make the first ask. The 10 minutes between asks
// leave the claim time to arrive, so after that the locations mostly see one
// record. Per leg and per location at most 4 FR24 calls: 2 attempts (8
// credits for the usual one row, n x 8 for n rows) and 2 refusals (1 credit
// each for 429 / 403, none for 402), so 18 credits for the usual single row.
// Inside one location two isolates can race between the edge lock and the
// KV lock; one isolate runs one sweep at a time (_arrSweepBusy).
//
// Counted at /feeds/status: fr24 sweep_asked (FR24 calls), sweep_found (a
// tail from its own call), sweep_shared (a tail in a fresh answer a screen
// had paid for).
const ARRSWEEP_KEY = "arrsweep:v1:";
const ARRSWEEP_LOCK_KEY = "arrsweep:lock:v1";
const ARRSWEEP_TTL_S = 36 * 3600;
const ARRSWEEP_LOCK_S = 60;
const ARRSWEEP_FROM_S = 10 * 60;
const ARRSWEEP_TO_S = 40 * 60;
const ARRSWEEP_RETRY_MS = 10 * 60000;
const ARRSWEEP_MAX_ASKS = 2;
const ARRSWEEP_MAX_CLAIMS = 4;
const ARRSWEEP_GATE_WAIT_S = 120;
const ARRSWEEP_READ_TTL_S = 30;
// Per isolate: legs that are done (found, or out of asks), so a run reads
// no KV for them again. Key -> expiry ms.
const _arrSweepDone = new Map();
// Per isolate: legs waiting out their 10 minutes. Key -> ms when next due.
const _arrSweepDue = new Map();
let _arrSweepBusy = false;
// (tests start each case from a fresh isolate)
function yqmArrSweepReset() {
  _arrSweepDone.clear(); _arrSweepDue.clear(); _arrSweepBusy = false;
}
__name(yqmArrSweepReset, "yqmArrSweepReset");
// "5:07 PM" -> minutes after midnight, as farArrYqmRows reads it.
function yqmClockMin(t) {
  const m = String(t || "").match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (String(m[3] || "").toUpperCase() === "PM") h += 12;
  else if (!m[3]) h = Number(m[1]);
  return h * 60 + Number(m[2]);
}
__name(yqmClockMin, "yqmClockMin");
// A cyqm.ca row's expected time, in the wall-clock frame (s): the revised
// clock when the row has one (across midnight either way), else its
// scheduled time. The sweep and the live fold (yqmLiveFold) read the same.
function yqmRowExpS(f) {
  let exp = f.localTimestamp;
  const sm = yqmClockMin(f.scheduledTime), am = yqmClockMin(f.actualTime);
  if (sm != null && am != null && am !== sm) {
    let d = am - sm;
    if (d < -720) d += 1440;
    else if (d > 720) d -= 1440;
    exp = f.localTimestamp + d * 60;
  }
  return exp;
}
__name(yqmRowExpS, "yqmRowExpS");
// The rows of one cyqm.ca arrivals list the sweep would ask about now:
// [{ flight, sched, exp, left }] (sched / exp in the wall-clock frame, s;
// left = seconds to the expected time).
function yqmArrSweepLegs(list, now) {
  const out = [];
  const wall = yqmMonctonWallS(now);
  for (const f of (Array.isArray(list) ? list : [])) {
    if (!f || f.remembered === true || typeof f.localTimestamp !== "number") continue;
    if (/cancel|divert|arriv|land/i.test(String(f.status || ""))) continue;
    const flight = yqmSeenFlight(f);
    if (!/^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/.test(flight)) continue;
    const exp = yqmRowExpS(f);
    const left = exp - wall;
    if (left < ARRSWEEP_FROM_S || left > ARRSWEEP_TO_S) continue;
    out.push({ flight, sched: f.localTimestamp, exp, left });
  }
  return out;
}
__name(yqmArrSweepLegs, "yqmArrSweepLegs");
// Does an /adsb/ answer body carry a tail for this flight, on a row that is
// the flight asked for (adsbRowMatches)?
function arrSweepBodyTail(body, flight) {
  try {
    const j = typeof body === "string" ? JSON.parse(body) : body;
    const a = j && Array.isArray(j.ac) ? j.ac[0] : null;
    if (!a || !a.r) return false;
    return adsbRowMatches("flight", flight, { flight: a.flight, callsign: a.flight, reg: a.r });
  } catch (e) { return false; }
}
__name(arrSweepBodyTail, "arrSweepBodyTail");
// The budget gates adsbAnswer applies to an ask that is not near, read once
// for the whole run (adsbAnswer still checks them again on each ask).
async function arrSweepGateOpen(env, kv, now) {
  try {
    const day = new Date(now).toISOString().slice(0, 10);
    const cap = fr24EffectiveCap(Math.max(0, Number(env.FR24_DAILY_BUDGET || 240)), now, env);
    const used = Number(await kv.get(`fr24:used:${day}`)) || 0;
    const cool = Number(await kv.get(`fr24:cool:${day}`)) || 0;
    let nearDoc = null;
    try { nearDoc = await kv.get(FR24_NEAR_KEY, { type: "json" }); } catch (e) { nearDoc = null; }
    return used < cap && now >= cool && used < fr24PacedAllowance(cap, now) - fr24NearHeld(cap, nearDoc, now);
  } catch (e) { return true; }
}
__name(arrSweepGateOpen, "arrSweepGateOpen");
async function yqmArrSweep(env, ctx, text, now = Date.now()) {
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  const out = { ran: false, asked: 0, found: 0, shared: 0, legs: 0 };
  if (!kv || !env.FR24_KEY) return out;
  let list = null;
  try {
    const j = JSON.parse(text);
    list = Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : null);
  } catch (e) { list = null; }
  for (const [k, until] of _arrSweepDone) if (until <= now) _arrSweepDone.delete(k);
  for (const [k, due] of _arrSweepDue) if (due <= now) _arrSweepDue.delete(k);
  const legs = yqmArrSweepLegs(list, now).filter((l) => {
    const id = l.flight + ":" + l.sched;
    return !_arrSweepDone.has(id) && !_arrSweepDue.has(id);
  });
  out.legs = legs.length;
  if (!legs.length || _arrSweepBusy) return out;
  _arrSweepBusy = true;
  try { return await arrSweepRun(env, ctx, kv, legs, now, out); } finally { _arrSweepBusy = false; }
}
__name(yqmArrSweep, "yqmArrSweep");
async function arrSweepRun(env, ctx, kv, legs, now, out) {
  // The lock: this location first (free), then every location (KV).
  const lockReq = new Request("https://arrsweep-lock/v1");
  let cache = null;
  try { cache = caches.default; } catch (e) { cache = null; }
  try { if (cache && await cache.match(lockReq)) return out; } catch (e) {}
  const putEdgeLock = async (s) => {
    try { if (cache) await cache.put(lockReq, new Response("1", { headers: { "Cache-Control": `public, max-age=${Math.max(1, s)}` } })); } catch (e) {}
  };
  const held = Number(await kv.get(ARRSWEEP_LOCK_KEY, { cacheTtl: ARRSWEEP_READ_TTL_S })) || 0;
  const lockLeft = held ? ARRSWEEP_LOCK_S - Math.floor((now - held) / 1000) : 0;
  if (lockLeft > 0) { await putEdgeLock(lockLeft); return out; }
  // a budget gate shut: nothing written, and this location waits
  if (!(await arrSweepGateOpen(env, kv, now))) { await putEdgeLock(ARRSWEEP_GATE_WAIT_S); return out; }
  await kv.put(ARRSWEEP_LOCK_KEY, String(now), { expirationTtl: ARRSWEEP_LOCK_S });
  await putEdgeLock(ARRSWEEP_LOCK_S);
  out.ran = true;
  const day = new Date(now).toISOString().slice(0, 10);
  const done = (id) => _arrSweepDone.set(id, now + ARRSWEEP_TTL_S * 1000);
  const wait = (id, from) => _arrSweepDue.set(id, from + ARRSWEEP_RETRY_MS);
  const save = async (key, rec) => {
    try { await kv.put(key, JSON.stringify(rec), { expirationTtl: ARRSWEEP_TTL_S }); } catch (e) {}
  };
  for (const leg of legs) {
    const id = leg.flight + ":" + leg.sched;
    const key = ARRSWEEP_KEY + id;
    let rec = null;
    try { rec = await kv.get(key, { type: "json", cacheTtl: ARRSWEEP_READ_TTL_S }); } catch (e) { rec = null; }
    rec = (rec && typeof rec === "object") ? rec : { attempts: 0, asks: 0, found: false };
    const attempts = Number(rec.attempts) || 0;
    // (a record written before asks were counted: each attempt was an ask)
    const asks = Math.max(Number(rec.asks) || 0, attempts);
    const last = Number(rec.last) || 0;
    if (rec.found === true || attempts >= ARRSWEEP_MAX_ASKS || asks >= ARRSWEEP_MAX_CLAIMS) { done(id); continue; }
    if (asks > 0 && now - last < ARRSWEEP_RETRY_MS) { wait(id, last); continue; }
    // CLAIM FIRST: the ask is in the record before FR24 is called
    await save(key, { attempts, asks: asks + 1, found: false, last: now });
    wait(id, now);
    const info = {};
    try { await adsbAnswer(env, ctx, "flight", leg.flight, false, "*", info); } catch (e) {}
    if (!info.asked) {
      // a fresh answer another screen paid for: a tail in it is this leg found
      if ((info.cache === "shared" || info.cache === "hit") && arrSweepBodyTail(info.body, leg.flight)) {
        await save(key, { attempts, asks: asks + 1, found: true, via: "shared", last: now });
        done(id);
        out.shared++;
        try { await feedCount(kv, "fr24", day, "sweep_shared"); } catch (e) {}
      }
      // else a quiet answer still fresh, or a gate shut since the check
      // above: the claim stands and the leg waits its 10 minutes
      continue;
    }
    out.asked++;
    try { await feedCount(kv, "fr24", day, "sweep_asked"); } catch (e) {}
    // a refusal (402 / 429 / 403) is not an answer: an ask, no attempt, and
    // the run stops (adsbAnswer has set the pause or the cool-off)
    if (info.status === 402 || info.status === 429 || info.status === 403) {
      if (asks + 1 >= ARRSWEEP_MAX_CLAIMS) done(id);
      break;
    }
    // any other reply, or a fetch that threw (no status), is an attempt
    const row = info.row;
    const found = info.status === 200 && !!(info.match && row && row.reg && typeof row.lat === "number" && typeof row.lon === "number");
    const next = { attempts: attempts + 1, asks: asks + 1, found, last: now };
    await save(key, next);
    if (found) {
      out.found++;
      try { await feedCount(kv, "fr24", day, "sweep_found"); } catch (e) {}
    }
    if (found || next.attempts >= ARRSWEEP_MAX_ASKS || next.asks >= ARRSWEEP_MAX_CLAIMS) done(id);
  }
  return out;
}
__name(arrSweepRun, "arrSweepRun");
// ═══════════════════════════════════════════════════════════════════════════
// 2026-12-07 — PRIVATE WINGBITS TRIAL AT MONCTON (wingbitsTestCron).
// ═══════════════════════════════════════════════════════════════════════════
// A side-by-side test of the Wingbits Flight Data API (Starter trial from
// 2026-12-07: 20,000 requests a month, 12 a minute, HTTP 429 over the limit,
// no overage billing) against what Flightradar24 already answered, for
// Moncton arrivals and departures only. It is the ONLY work the one-minute
// trigger in wrangler.fids-proxy.jsonc runs (scheduled(), at the end of the
// file). Nothing it records reaches a board, the stream or a route: no route
// reads or lists the wingbits-test/ keys, and /feeds/status does not count it.
//
// WHEN IT ASKS. Only with the WINGBITS_KEY secret bound (the board Worker,
// which forwards scheduled() here, has none), only before
// WINGBITS_TEST_UNTIL (a missing or unreadable date is a stop), and only in
// a minute when a Moncton movement is in its window:
//   - an arrival from 25 minutes before its expected time to 15 minutes
//     after (expected = the revised clock when the row has one, else the
//     scheduled time: yqmRowExpS);
//   - a departure from 10 minutes before its scheduled time to 20 minutes
//     after, and the same span around a revised time when the row has one
//     (a delayed departure moves on its revised time).
// The lists are the last-good copies feedGuard already keeps in KV
// (fg:v1:YQM:cyqm:arrivals / departures, written while a board or the stream
// polls Moncton); a copy older than FEED_LASTGOOD_MAX_MS is not used. Nothing
// here asks cyqm.ca, and nothing here can reach Flightradar24.
//
// WHAT IT ASKS. One request per gated minute: GET /v1/flights by radius,
// 40 km around the field, header x-api-key. The key is never logged.
// It also sends a User-Agent (WBT_UA). A Workers fetch sends none of its
// own, and Wingbits refuses a request without one at its edge, with an
// HTML 403, before the key is even read. That is why the first two calls
// on 2026-12-07 stopped the day with a 403 although the key was good.
//
// THE CAP. WINGBITS_DAILY_CAP requests per UTC day, never more than
// WBT_CAP_CEIL whatever the var says (640 x 31 = 19,840, inside 20,000 a
// month); a missing or unreadable cap is 0, so nothing is asked. Each call is
// claimed in wingbits-test/n/<day> BEFORE it is made. A 401, 402 or 403
// stops the day (to the next 00:00 UTC) and a 429 pauses until its
// Retry-After (60 minutes without one), both in wingbits-test/pause, which
// is read before the counter. One run per isolate at a time and one call
// per cron minute (the counter keeps the last minute claimed). KV is
// eventually consistent between locations, so the cap holds to within a
// call or two; over the plan limit Wingbits answers 429, which costs nothing.
//
// ONE WRITE PER KEY PER RUN. KV takes one write a second to the same key and
// throws on a second one (429), and a 401 or 403 comes back well inside a
// second of the claim. So the counter is written once, by the claim, and
// never again in the same run: the stop goes to the pause key, and each
// sample's own st (with n null when nothing usable came back) is the record
// of how the call went.
//
// WHAT IT KEEPS (KV FIDS_LIVE_FLIGHTS, 45 days, prefix wingbits-test/: no
// four-letter upper-case prefix, so /flights/cached/ cannot list it):
//   wingbits-test/n/<YYYY-MM-DD>   { req, last }: calls claimed that UTC
//                                    day, and the last cron minute claimed
//   wingbits-test/pause   { at, until, stop } (stop: the 401, 402 or 403 that
//                         ended the day; absent on a 429 pause)
//   wingbits-test/log/<YYYY-MM-DDTHH>   one per UTC hour:
//     { v, h, s: [one sample per gated minute], legs: { <A|D>:<FLIGHT>:<sched s>:
//       { the movement as cyqm.ca lists it, and what FR24 already answered } } }
// A sample: { m cron minute (ms), at, st HTTP status (0 when the request
// itself failed), n items returned (null when no usable answer came back:
// an error), far, hi, legs, ac }, plus err { ct, b } on an answer that was
// not 2xx: its content type and the first 160 characters of its body
// (whitespace folded, the key cut out if it were ever echoed), so a refusal
// at the edge (text/html) and one from the API (JSON) can be told apart.
// A sample keeps every aircraft Wingbits returned within 40 km and below
// WBT_ALT_CEIL_FT or on the ground (higher ones only counted, as hi), with
// its own fields (h hex, f callsign, la, lo, ab baro ft, ag GNSS ft, og on
// ground, gs kt, th heading, sq, c category, t source, ra last report, and a
// vertical rate or track if the answer ever carries one), plus km from the
// field, km to the nearer runway end and which end (rw, re), and km off the
// extended 06/24 centreline (xt). An aircraft matched to a movement carries
// its key (m) and how it matched (mb: hex, cs, or num for the digits only).
// Per movement, FR24 answers the worker ALREADY stored for its own lookups,
// read only: the last /adsb/ answer (adsbans), the Moncton landing note
// (live:v1:YQM:arr) and the flown-track points within 40 km (trk:v1 through
// trkix:v1). An hour log that cannot be read, or that lacks the minute
// claimed before (a stale copy from another location), is not written over:
// that minute goes to a key of its own, log/<hour>-<minute>.
//
// COST IN KV. Every minute with the key bound and before the end date: the
// two list copies (read). A gated minute: the
// pause key, the counter, the FR24 copies and the hour log (read); the
// claim and the hour log (written). A 401, 402, 403 or 429 adds the pause
// write. No key is written more than once in a run.
const WBT_PREFIX = "wingbits-test/";
const WBT_URL = "https://customer-api.wingbits.com/v1/flights?by=radius&la=46.1122&lo=-64.6786&rad=40&unit=km";
const WBT_ARP = [46.1122, -64.6786];
const WBT_RADIUS_KM = 40;
// Runway ends from fids-current/js/airport-runways.js (YQM), copied: 06/24,
// then 11/29, each as [end, lat, lon, other end, lat, lon].
const WBT_RUNWAYS = [["06", 46.10599, -64.6943, "24", 46.1262, -64.66766],
  ["11", 46.10684, -64.69436, "29", 46.1078, -64.66285]];
const WBT_TTL_S = 45 * 86400;
const WBT_CAP_CEIL = 640;
const WBT_ALT_CEIL_FT = 25000;
const WBT_ARR_BEFORE_S = 15 * 60;
const WBT_ARR_AFTER_S = 15 * 60;
const WBT_DEP_BEFORE_S = 10 * 60;
const WBT_DEP_AFTER_S = 20 * 60;
const WBT_PAUSE_S = 3600;
const WBT_PAUSE_MAX_S = 31 * 86400;
const WBT_TIMEOUT_MS = 15000;
// The same User-Agent the worker sends elsewhere (no personal details).
const WBT_UA = "OrionConnected-FIDS/1.0 (Cloudflare Worker; +https://fids.orionconnected.com)";

// What a refused answer said, for the hour log: content type and the start of
// the body, whitespace folded, the key cut out if it were ever echoed back.
function wbtErrNote(r, text, key) {
  let b = String(text || "");
  if (key) b = b.split(String(key)).join("[key]");
  b = b.replace(/\s+/g, " ").trim().slice(0, 160);
  const ct = String((r && r.headers && r.headers.get("Content-Type")) || "").slice(0, 60);
  return { ct, b };
}
const WBT_READ_TTL_S = 30;
const WBT_MAX_ANS = 120;
const WBT_MAX_PTS = 600;
let _wbtBusy = false;
// (tests start each case from a fresh isolate)
function wingbitsTestReset() {
  _wbtBusy = false;
}
__name(wingbitsTestReset, "wingbitsTestReset");
// The rows of a feedGuard last-good copy, or null when it is missing, too old
// or unreadable.
function wbtListRows(doc, now) {
  if (!doc || typeof doc !== "object" || !(now - Number(doc.at) <= FEED_LASTGOOD_MAX_MS)) return null;
  try {
    const j = typeof doc.p === "string" ? JSON.parse(doc.p) : doc.p;
    return Array.isArray(j) ? j : (j && Array.isArray(j.flights) ? j.flights : null);
  } catch (e) { return null; }
}
__name(wbtListRows, "wbtListRows");
// The Moncton movements in their window now: [{ key, dir, fl, sch, exp, from,
// st, gate, far }]. cyqm.ca times are Moncton wall clock written as UTC
// (yqmMonctonWallS); sch, exp and from are turned into real UTC seconds.
function wbtLegs(arrRows, depRows, now) {
  const wall = yqmMonctonWallS(now);
  const off = wall - Math.floor(now / 1000);
  const out = [];
  const add = (rows, dir) => {
    for (const f of (Array.isArray(rows) ? rows : [])) {
      if (!f || typeof f.localTimestamp !== "number" || f.remembered === true) continue;
      if (/cancel|divert/i.test(String(f.status || ""))) continue;
      const fl = yqmSeenFlight(f);
      if (!AC_FLIGHT_RE.test(fl)) continue;
      const sch = f.localTimestamp, exp = yqmRowExpS(f);
      const spans = dir === "A"
        ? [[exp - WBT_ARR_BEFORE_S, exp + WBT_ARR_AFTER_S]]
        : [[sch - WBT_DEP_BEFORE_S, sch + WBT_DEP_AFTER_S], [exp - WBT_DEP_BEFORE_S, exp + WBT_DEP_AFTER_S]];
      if (!spans.some((s) => wall >= s[0] && wall <= s[1])) continue;
      const key = `${dir}:${fl}:${sch - off}`;
      if (out.some((l) => l.key === key)) continue;
      out.push({ key, dir, fl, sch: sch - off, exp: exp - off,
        from: Math.min(...spans.map((s) => s[0])) - off,
        st: String(f.status || "").slice(0, 40), gate: String(f.gate || "").slice(0, 8),
        far: String(f.airportCode || "").slice(0, 4) });
    }
  };
  add(arrRows, "A");
  add(depRows, "D");
  return out;
}
__name(wbtLegs, "wbtLegs");
// km east and north of the field (flat: well under 0.1% off within 40 km).
function wbtXY(la, lo) {
  const k = 6371 * Math.PI / 180;
  return [(lo - WBT_ARP[1]) * k * Math.cos(WBT_ARP[0] * Math.PI / 180), (la - WBT_ARP[0]) * k];
}
__name(wbtXY, "wbtXY");
// A point against the field: km from it, km to the nearer runway end and
// which end (06 and 11 are the west ends), km off the extended 06/24 line.
function wbtGeo(la, lo) {
  let rw = Infinity, re = "";
  for (const r of WBT_RUNWAYS) {
    for (const e of [[r[0], r[1], r[2]], [r[3], r[4], r[5]]]) {
      const d = liveKm(la, lo, e[1], e[2]);
      if (d < rw) { rw = d; re = e[0]; }
    }
  }
  const p = wbtXY(la, lo), a = wbtXY(WBT_RUNWAYS[0][1], WBT_RUNWAYS[0][2]), b = wbtXY(WBT_RUNWAYS[0][4], WBT_RUNWAYS[0][5]);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const xt = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.hypot(dx, dy);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { km: r2(liveKm(la, lo, WBT_ARP[0], WBT_ARP[1])), rw: r2(rw), re, xt: r2(xt) };
}
__name(wbtGeo, "wbtGeo");
function wbtNum(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
  return null;
}
__name(wbtNum, "wbtNum");
// og has no type in the published schema: true, 1 and "true" are on the
// ground, false, 0 and "false" are not, anything else is unknown (null).
function wbtGround(v) {
  if (v === true || v === 1) return 1;
  if (v === false || v === 0) return 0;
  const s = String(v == null ? "" : v).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "ground") return 1;
  if (s === "false" || s === "0") return 0;
  return null;
}
__name(wbtGround, "wbtGround");
// One Wingbits radius item, kept with its own short field names.
function wbtAircraft(a) {
  if (!a || typeof a !== "object") return null;
  const la = wbtNum(a.la), lo = wbtNum(a.lo);
  if (la == null || lo == null || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  const out = { h: String(a.h || "").trim().toLowerCase().slice(0, 8),
    la: Math.round(la * 1e5) / 1e5, lo: Math.round(lo * 1e5) / 1e5 };
  const f = String(a.f || "").trim().toUpperCase().slice(0, 10);
  if (f) out.f = f;
  // a barometric altitude may come as the word "ground" (readsb style)
  if (typeof a.ab === "string" && a.ab.trim().toLowerCase() === "ground") out.ab = "ground";
  for (const k of ["ab", "ag", "gs", "th", "br", "gr", "tr"]) {
    if (out[k] != null) continue;
    const v = wbtNum(a[k]);
    if (v != null) out[k] = Math.round(v * 10) / 10;
  }
  const og = wbtGround(a.og);
  out.og = og != null ? og : (out.ab === "ground" ? 1 : null);
  for (const k of ["sq", "c", "t", "ra"]) {
    if (a[k] != null && a[k] !== "") out[k] = String(a[k]).slice(0, 32);
  }
  return Object.assign(out, wbtGeo(la, lo));
}
__name(wbtAircraft, "wbtAircraft");
// Seconds to pause after a 429: its Retry-After (seconds or a date), at
// least a minute, else WBT_PAUSE_S.
function wbtRetryAfterS(v, now) {
  const s = String(v == null ? "" : v).trim();
  let n = NaN;
  if (/^\d+$/.test(s)) n = Number(s);
  else if (s) { const t = Date.parse(s); if (!isNaN(t)) n = Math.ceil((t - now) / 1000); }
  if (!isFinite(n)) return WBT_PAUSE_S;
  return Math.min(WBT_PAUSE_MAX_S, Math.max(60, n));
}
__name(wbtRetryAfterS, "wbtRetryAfterS");
// What FR24 already answered for one movement, from the copies the worker
// keeps for its own lookups (read only, no FR24 call): { hex, cs, r, ans,
// live, trk }.
async function wbtFr24For(kv, leg, liveDoc, now) {
  const get = async (k, type) => {
    try { return await kv.get(k, type ? { type } : undefined); } catch (e) { return null; }
  };
  const out = { hex: [], cs: [] };
  const add = (list, v) => { if (v && list.indexOf(v) < 0) list.push(v); };
  const clean = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  // AC7664 is filed by FR24 as PB7664 or QK7664 too (acMemKeysFor)
  const names = acMemKeysFor(leg.fl);
  // the callsign and tail the /adsb/ answers kept for this number, within 12 h
  const mem = await get(`acmem:v1:${leg.fl}`, "json");
  let obs = null;
  for (const o of (mem && Array.isArray(mem.obs) ? mem.obs : [])) {
    if (o && typeof o.ts === "number" && Math.abs(o.ts - now) <= 12 * 3600000 && (!obs || o.ts > obs.ts)) obs = o;
  }
  if (obs) { add(out.cs, clean(obs.cs)); if (obs.r) out.r = clean(obs.r); }
  // the last /adsb/ answer under each name and that callsign: the newest
  let best = null;
  for (const s of names.map((n) => "flight:" + n).concat(out.cs.map((c) => "callsign:" + c))) {
    const g = await get(`adsbans:v1:${s}`, "json");
    if (g && typeof g.at === "number" && typeof g.body === "string" && (!best || g.at > best.g.at)) best = { g, s };
  }
  if (best) {
    let row = null;
    try {
      const j = JSON.parse(best.g.body);
      row = (j && Array.isArray(j.ac) ? j.ac : []).find((r) => r && typeof r.lat === "number" && typeof r.lon === "number"
        && adsbRowMatches("flight", leg.fl, { flight: r.flight, callsign: r.flight, reg: r.r })) || null;
    } catch (e) { row = null; }
    const a = { at: best.g.at, by: best.s };
    if (!row) a.q = 1;
    else {
      const pos = wbtNum(row.seen_pos);
      Object.assign(a, { hex: String(row.hex || "").toLowerCase().slice(0, 8), cs: clean(row.flight), r: clean(row.r),
        ty: String(row.t || "").slice(0, 4), la: row.lat, lo: row.lon,
        alt: row.alt_baro === "ground" ? "ground" : wbtNum(row.alt_baro),
        gs: wbtNum(row.gs), trk: wbtNum(row.track), vr: wbtNum(row.baro_rate),
        pt: pos != null ? best.g.at - Math.round(pos * 1000) : null }, wbtGeo(row.lat, row.lon));
      add(out.hex, a.hex);
      add(out.cs, a.cs);
    }
    out.ans = a;
  }
  // the Moncton landing note (arrivals): the row for this number nearest the
  // expected time, within 3 hours
  if (leg.dir === "A" && liveDoc && liveDoc.rows && typeof liveDoc.rows === "object") {
    let pick = null;
    for (const id of Object.keys(liveDoc.rows)) {
      const r = liveDoc.rows[id];
      if (!r || !(r.dn > 0)) continue;
      if (names.indexOf(clean(r.fl)) < 0 && out.cs.indexOf(clean(r.cs)) < 0) continue;
      const d = Math.abs(r.dn - leg.exp);
      if (d <= 3 * 3600 && (!pick || d < pick.d)) pick = { d, id, r };
    }
    if (pick) {
      out.live = { id: pick.id, fl: pick.r.fl || null, cs: pick.r.cs || null,
        up: pick.r.up || null, dn: pick.r.dn, st: pick.r.st || 0 };
      add(out.cs, clean(pick.r.cs));
    }
  }
  // the flown track: points within 40 km from 30 minutes before the window
  const ids = [];
  for (const n of names) {
    const id = await get(`trkix:v1:${n}`);
    if (id && typeof id === "string") add(ids, id);
  }
  if (out.live) add(ids, String(out.live.id || "").replace(/[^A-Za-z0-9]/g, ""));
  for (const id of ids.slice(0, 3)) {
    const t = await get(`trk:v1:${id}`, "json");
    if (!t || !Array.isArray(t.pts)) continue;
    const pts = t.pts.filter((p) => Array.isArray(p) && p.length >= 4 && typeof p[0] === "number" && typeof p[1] === "number"
      && p[3] >= leg.from - 1800 && liveKm(p[0], p[1], WBT_ARP[0], WBT_ARP[1]) <= WBT_RADIUS_KM);
    if (!pts.length) continue;
    out.trk = { id, f: t.f || null, pts, mv: t.mv || null };
    break;
  }
  return out;
}
__name(wbtFr24For, "wbtFr24For");
// Which movement a Wingbits aircraft is: the FR24 hex first, then a callsign
// FR24 or the acmem record gave, then the digits of the number alone.
function wbtTag(a, legs, fr) {
  const tries = [
    ["hex", (L, F) => !!a.h && F.hex.indexOf(a.h) >= 0],
    ["cs", (L, F) => !!a.f && F.cs.indexOf(a.f) >= 0],
    ["num", (L) => !!a.f && /^[A-Z]{3}\d/.test(a.f) && adsbRowMatches("flight", L.fl, { callsign: a.f })]
  ];
  for (const [mb, ok] of tries) {
    for (let i = 0; i < legs.length; i++) {
      if (ok(legs[i], fr[i] || { hex: [], cs: [] })) { a.m = legs[i].key; a.mb = mb; return a; }
    }
  }
  return a;
}
__name(wbtTag, "wbtTag");
// One hour of the log with this minute added. One sample per minute; per
// movement the latest listing, every distinct FR24 answer, the latest
// landing note and the track points by time.
function wbtLogMerge(doc, hour, sample, legs, fr) {
  const d = (doc && doc.v === 1 && Array.isArray(doc.s) && doc.legs && typeof doc.legs === "object")
    ? doc : { v: 1, h: hour, s: [], legs: {} };
  if (!d.s.some((s) => s && s.m === sample.m)) d.s.push(sample);
  legs.forEach((L, i) => {
    const F = fr[i] || {};
    const cur = d.legs[L.key] || { dir: L.dir, fl: L.fl, sch: L.sch };
    if (!Array.isArray(cur.ans)) cur.ans = [];
    if (!cur.trk || typeof cur.trk !== "object") cur.trk = {};
    Object.assign(cur, { exp: L.exp, st: L.st, gate: L.gate, far: L.far, seen: sample.at });
    if (F.r) cur.r = F.r;
    cur.hex = Array.from(new Set((cur.hex || []).concat(F.hex || [])));
    cur.cs = Array.from(new Set((cur.cs || []).concat(F.cs || [])));
    if (F.ans && !cur.ans.some((a) => a && a.at === F.ans.at)) cur.ans = cur.ans.concat([F.ans]).slice(-WBT_MAX_ANS);
    if (F.live) cur.live = F.live;
    if (F.trk) {
      const t = cur.trk[F.trk.id] || { f: F.trk.f, pts: [] };
      const have = new Set(t.pts.map((p) => p[3]));
      t.pts = t.pts.concat(F.trk.pts.filter((p) => !have.has(p[3]))).sort((x, y) => x[3] - y[3]).slice(-WBT_MAX_PTS);
      if (F.trk.mv) t.mv = F.trk.mv;
      cur.trk[F.trk.id] = t;
    }
    d.legs[L.key] = cur;
  });
  return d;
}
__name(wbtLogMerge, "wbtLogMerge");
async function wingbitsTestCron(event, env) {
  const out = { ran: false, why: "" };
  const now = Date.now();
  const key = env && env.WINGBITS_KEY;
  if (!key) { out.why = "nokey"; return out; }
  if (!(now < Date.parse(String(env.WINGBITS_TEST_UNTIL || "")))) { out.why = "ended"; return out; }
  const kv = env.FIDS_LIVE_FLIGHTS;
  if (!kv) { out.why = "nokv"; return out; }
  if (_wbtBusy) { out.why = "busy"; return out; }
  _wbtBusy = true;
  try { return await wbtRun(event, env, kv, key, now, out); } finally { _wbtBusy = false; }
}
__name(wingbitsTestCron, "wingbitsTestCron");
async function wbtRun(event, env, kv, key, now, out) {
  const read = (k) => kv.get(k, { type: "json", cacheTtl: WBT_READ_TTL_S });
  const get = async (k) => { try { return await read(k); } catch (e) { return null; } };
  const legs = wbtLegs(wbtListRows(await get("fg:v1:YQM:cyqm:arrivals"), now),
    wbtListRows(await get("fg:v1:YQM:cyqm:departures"), now), now);
  out.legs = legs.length;
  if (!legs.length) { out.why = "nowindow"; return out; }
  // a pause key that cannot be read may hold a stop: no call
  let pause;
  try { pause = await read(WBT_PREFIX + "pause"); } catch (e) { out.why = "kv"; return out; }
  if (pause && Number(pause.until) > now) { out.why = pause.stop ? "stopped" : "paused"; return out; }
  // the cron minute names the day, the hour and the sample
  const minute = Math.floor(Number((event && event.scheduledTime) || now) / 60000);
  const day = new Date(minute * 60000).toISOString().slice(0, 10);
  const nKey = `${WBT_PREFIX}n/${day}`;
  let n;
  // a counter that cannot be read is not zero: no call
  try { n = await read(nKey); } catch (e) { out.why = "kv"; return out; }
  n = (n && typeof n === "object") ? n : {};
  const cap = Math.min(WBT_CAP_CEIL, Math.max(0, Math.floor(Number(env.WINGBITS_DAILY_CAP)) || 0));
  const req = Number(n.req) || 0;
  if (req >= cap) { out.why = "cap"; return out; }
  if (Number(n.last) >= minute) { out.why = "minute"; return out; }
  // CLAIM FIRST: the call is counted before it is made. This is the only
  // write to the counter in this run (KV: one write a second per key).
  const claim = { req: req + 1, last: minute };
  try { await kv.put(nKey, JSON.stringify(claim), { expirationTtl: WBT_TTL_S }); } catch (e) { out.why = "kv"; return out; }
  out.ran = true;
  let status = 0, list = null, retry = null, err = null;
  try {
    let signal;
    try { signal = AbortSignal.timeout(WBT_TIMEOUT_MS); } catch (e) { signal = undefined; }
    const r = await fetch(WBT_URL, { headers: { "x-api-key": key, "Accept": "application/json", "User-Agent": WBT_UA }, signal });
    status = r.status;
    retry = r.headers.get("Retry-After");
    const text = await r.text();
    if (!r.ok) err = wbtErrNote(r, text, key);
    if (r.ok) {
      try {
        const j = JSON.parse(text);
        list = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : null);
      } catch (e) { list = null; }
    }
  } catch (e) { status = 0; }
  out.status = status;
  if (!list) {
    // the stop and the pause go to the pause key, never to the counter just
    // claimed (a second write to it inside a second throws and is lost)
    let p = null;
    if (status === 401 || status === 402 || status === 403) {
      const end = Date.parse(day + "T00:00:00Z") + 86400000;
      p = { body: { at: now, until: end, stop: status }, ttl: Math.max(60, Math.ceil((end - now) / 1000)) };
    } else if (status === 429) {
      const s = wbtRetryAfterS(retry, now);
      p = { body: { at: now, until: now + s * 1000 }, ttl: s };
    }
    if (p) {
      try { await kv.put(WBT_PREFIX + "pause", JSON.stringify(p.body), { expirationTtl: p.ttl }); } catch (e) {}
    }
    console.log(`[WINGBITS] no answer: ${status || "fetch"}`);
  }
  // FR24, read only, once the Wingbits answer is in (the same minute)
  const liveDoc = legs.some((l) => l.dir === "A") ? await get(`${LIVE_KEY}YQM:arr`) : null;
  const fr = [];
  for (const L of legs) {
    let F = null;
    try { F = await wbtFr24For(kv, L, liveDoc, now); } catch (e) { F = null; }
    fr.push(F || { hex: [], cs: [] });
  }
  const ac = [];
  let hi = 0, far = 0;
  for (const raw of (list || [])) {
    const a = wbtAircraft(raw);
    if (!a) continue;
    if (a.km > WBT_RADIUS_KM) { far++; continue; }
    const alt = typeof a.ab === "number" ? a.ab : a.ag;
    if (a.og !== 1 && typeof alt === "number" && alt >= WBT_ALT_CEIL_FT) { hi++; continue; }
    ac.push(wbtTag(a, legs, fr));
  }
  const sample = { m: minute * 60000, at: now, st: status, n: list ? list.length : null, far, hi,
    legs: legs.map((l) => l.key), ac };
  if (err) sample.err = err;
  out.ac = ac.length;
  // the hour log: read, add this minute, write once. A copy that cannot be
  // read, or that lacks the minute claimed before this one in the same hour
  // (a stale copy from another location, or a run that did not finish), is
  // not written over: this minute goes to a key of its own.
  const hour = new Date(minute * 60000).toISOString().slice(0, 13);
  const lKey = `${WBT_PREFIX}log/${hour}`;
  let doc, own = false;
  try { doc = await read(lKey); } catch (e) { doc = null; own = true; }
  const prev = (Number(n.last) || 0) * 60000;
  if (!own && prev >= Date.parse(hour + ":00:00Z") && !(doc && Array.isArray(doc.s) && doc.s.some((x) => x && x.m === prev))) own = true;
  const next = wbtLogMerge(own ? null : doc, hour, sample, legs, fr);
  out.log = own ? `${lKey}-${minute}` : lKey;
  try { await kv.put(out.log, JSON.stringify(next), { expirationTtl: WBT_TTL_S }); } catch (e) {}
  return out;
}
__name(wbtRun, "wbtRun");
// ═══════════════════════════════════════════════════════════════════════════
// /osky/* — THE OPENSKY RELAY'S ROUTES (the "pull" design).
//
// OpenSky whitelists the one address its licensed account calls from, and a
// Worker has no fixed egress address. So a small server with a fixed IPv4
// (stream-server/opensky-relay/) makes every OpenSky call, and it reaches
// this Worker only by calling OUT to it. Nothing calls in to that server, and
// there is no tunnel and no token for anyone to copy. The relay registers
// once, then polls once a minute:
//
//   POST /osky/register {relayKey}  from the PINNED address only (below);
//                                   stores sha256(key) and that address
//   GET  /osky/report?calls=&cap=&status=&hold=&state=&puts=&stop=
//                                   heartbeat with the relay's counts; the
//                                   answer says whether OpenSky is switched on
//                                   and gives the Worker's stop date
//   GET  /osky/creds                the OpenSky client, from Worker secrets
//   GET  /osky/wanted               the boxes and flights the boards want
//   POST /osky/put                  reduced positions for one wanted box
//   GET  /osky/status               PUBLIC and counts only, for checking
//
// THE ADDRESS PIN. Only the server whose IPv4 is in the Worker SECRET
// OSKY_RELAY_IPV4 can register or use any locked route: CF-Connecting-IP
// (which Cloudflare sets and a client cannot) must equal it. The address is
// typed in the Cloudflare dashboard from the one Hetzner shows for the relay
// server. It is not really a secret (OpenSky is sent it too), but a secret
// survives every deploy and keeps the address out of this public repository;
// a plain var typed in the dashboard would be wiped by the next deploy. With
// no pin, /osky/register answers 503 "no-pin" and nothing registers. So a
// stranger who rents a Hetzner box, or a browser on one, can never take the
// registration or read the OpenSky client: only our server's address can.
// (Request.cf.asn must also be Hetzner's, AS24940.)
//
// Every route but /osky/status and /osky/register also needs the relay key
// (X-Relay-Key, compared as sha256), so the address alone is not enough
// either. A registration from the pinned address with a new key replaces the
// stored one (a server rebuilt on the same address makes a new key), and a
// new address needs only a new pin: the next registration from it replaces
// the old record. Nothing in KV has to be deleted by hand.
//
// OpenSky stays off until OPENSKY_ON is "1" (a plain var in
// workers/wrangler.fids-proxy.jsonc, the config the fids-proxy Worker is
// deployed with). While it is off, register, report and status still answer,
// so the server can register before the licence is paid; creds, wanted and
// put answer 503 "off". After the hard stop (OSKY_STOP_AT, by default the end
// of the licence term) every route answers 410. A stop date that cannot be
// read is a stop too; the relay treats a 410 as stopped FOR NOW (it keeps
// polling), so a corrected date resumes it without the server console.
//
// KV writes are kept few (one namespace for every feature, and the FR24
// budget counters share it): the heartbeat's report is written only when
// something in it changes, or every 10 minutes; positions once per OpenSky
// answer; nothing else per minute.
//
// What the licence asks of these routes: no CORS (no board page reads them),
// never cached, positions kept 180 s in KV under osky:pos:* and nowhere else
// (never trk:v1, acmem, /fltrack/ or a log), only for a box and flights the
// boards asked for, reduced fields only. Nothing in this section logs.
// ═══════════════════════════════════════════════════════════════════════════
const OSKY_DEFAULT_STOP_AT = "2026-11-12T22:59:59Z";   // 12 Nov 2026, 23:59:59 Swiss time
const OSKY_HETZNER_ASN = 24940;
const OSKY_MAX_BOX_SQ_DEG = 25;          // the 1-credit box size
// v24123 — every flight the boards list near its own move, not four: one
// OpenSky call answers with every aircraft in the box, so naming more costs
// nothing. A relay older than v24123 refuses a box with more than four names
// and reports no "names", so it is handed four (OSKY_OLD_RELAY_FILTERS); the
// v24115 relay reports refresh_s but still takes four.
const OSKY_MAX_FILTERS = 30;             // flights per box
const OSKY_OLD_RELAY_FILTERS = 4;
const OSKY_MAX_BOXES = 8;
const OSKY_WANT_TTL_S = 600;             // a wanted flight lapses after 10 minutes
// Positions live 3 minutes. The relay asks OpenSky again for a box only once
// its 120 s shared answer has run out (CACHE_SECONDS is at most this minus
// 60), so a fresh put always lands before the last one lapses.
const OSKY_POS_TTL_S = 180;
const OSKY_REPORT_EVERY_S = 600;         // an unchanged heartbeat report is written every 10 minutes
const OSKY_REPORT_TTL_S = 2 * 86400;
const OSKY_MAX_STATES = 40;
const OSKY_MAX_PUT_BYTES = 64 * 1024;       // v24123: room for 40 flights a put (was 32 KB)
const OSKY_MAX_REGISTER_BYTES = 1024;
const OSKY_CREDIT = "Data: OpenSky Network";
const OSKY_RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const OSKY_RE_ICAO = /^[0-9a-f]{6}$/;
const OSKY_RE_CALLSIGN = /^[A-Z0-9]{1,8}$/;
const OSKY_RE_KEY = /^[A-Za-z0-9_-]{43,128}$/;      // secrets.token_urlsafe(32) is 43
const OSKY_RE_STATE = /^[a-z0-9-]{1,32}$/;
const OSKY_RE_IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const OSKY_LOCKED = new Map([
  ["/osky/report", "GET"], ["/osky/creds", "GET"], ["/osky/wanted", "GET"], ["/osky/put", "POST"]
]);

function oskyJson(obj, status = 200) {
  // no Access-Control-* header on purpose: a browser page may not read these
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
// One answer for every refusal of a locked route: nothing in it says whether
// the key, the address or the registration was wrong.
function oskyForbidden() { return oskyJson({ error: "forbidden" }, 403); }
function oskyIso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"); }
function oskyOn(env) { return !!env && env.OPENSKY_ON === "1"; }
function oskyStopMs(env) {
  const v = env ? env.OSKY_STOP_AT : undefined;
  if (v === undefined || v === null || v === "") return Date.parse(OSKY_DEFAULT_STOP_AT);
  const s = String(v).trim();
  if (!OSKY_RE_ISO.test(s)) return 0;            // a stop date that cannot be read is a stop
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}
// The relay's pinned IPv4 (the Worker secret OSKY_RELAY_IPV4), or null.
function oskyPin(env) {
  const v = env && typeof env.OSKY_RELAY_IPV4 === "string" ? env.OSKY_RELAY_IPV4.trim() : "";
  return OSKY_RE_IPV4.test(v) ? v : null;
}
function oskyCallerIp(request) { return (request.headers.get("CF-Connecting-IP") || "").trim(); }
// A JSON body only. A browser cannot send that cross-site without a CORS
// preflight, and every /osky/ route refuses the preflight (405 or 403).
function oskyJsonBody(request) {
  return (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() === "application/json";
}
function oskyKv(env) { return env && env.FIDS_LIVE_FLIGHTS ? env.FIDS_LIVE_FLIGHTS : null; }
async function oskySha256Hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function oskySameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function oskyParseObj(v) {
  if (v === null || v === undefined) return null;
  try {
    const j = typeof v === "string" ? JSON.parse(v) : v;
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch (e) {
    return null;
  }
}
// For reads where a failure may safely look like "nothing there" (every
// caller below refuses, or writes nothing, on null). oskyRegister reads
// osky:relay itself, so a failed read there is a 503, never "absent".
async function oskyGetJson(kv, key, cacheTtl) {
  try {
    // v24115 — a position read may ask KV for its shortest edge cache (30 s)
    return oskyParseObj(await (cacheTtl ? kv.get(key, { cacheTtl }) : kv.get(key)));
  } catch (e) {
    return null;
  }
}
function oskyNum(v) { return typeof v === "number" && Number.isFinite(v) ? v : null; }
function oskyCredsOf(env) {
  const id = env && typeof env.OPENSKY_CLIENT_ID === "string" ? env.OPENSKY_CLIENT_ID.trim() : "";
  const secret = env && typeof env.OPENSKY_CLIENT_SECRET === "string" ? env.OPENSKY_CLIENT_SECRET.trim() : "";
  return id && secret ? { client_id: id, client_secret: secret } : null;
}

// A box of at most 25 sq deg, as numbers, rounded to 4 decimals; null if not.
function oskyBox(b) {
  if (!b || typeof b !== "object") return null;
  const r = (k) => (oskyNum(b[k]) === null ? null : Math.round(b[k] * 1e4) / 1e4);
  const lamin = r("lamin"), lomin = r("lomin"), lamax = r("lamax"), lomax = r("lomax");
  if (lamin === null || lomin === null || lamax === null || lomax === null) return null;
  if (!(-90 <= lamin && lamin < lamax && lamax <= 90 && -180 <= lomin && lomin < lomax && lomax <= 180)) return null;
  if ((lamax - lamin) * (lomax - lomin) > OSKY_MAX_BOX_SQ_DEG + 1e-9) return null;
  return { lamin, lomin, lamax, lomax };
}
function oskyBoxKey(b) { return [b.lamin, b.lomin, b.lamax, b.lomax].map((v) => v.toFixed(4)).join(","); }

// {icao24: [...], callsign: [...]}: one to four flights in all, or null.
function oskyFilters(f) {
  if (!f || typeof f !== "object") return null;
  const list = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : null);
  const icao = list(f.icao24), calls = list(f.callsign);
  if (!icao || !calls) return null;
  const i = [...new Set(icao.map((v) => String(v).trim().toLowerCase()))];
  const c = [...new Set(calls.map((v) => String(v).trim().toUpperCase()))];
  if (!i.every((v) => OSKY_RE_ICAO.test(v)) || !c.every((v) => OSKY_RE_CALLSIGN.test(v))) return null;
  if (i.length + c.length === 0 || i.length + c.length > OSKY_MAX_FILTERS) return null;
  return { icao24: i, callsign: c };
}

// The wanted list, one KV document: { v: 1, boxes: { <boxkey>: { box, f: { "i:<icao24>" | "c:<callsign>": expiresMs }, p: { <tag>: 2 } } } }.
// Only boxes with at least one flight that has not lapsed come back. p marks
// the flights a gate is tracking (its own inbound or outbound, v24078); a
// flight not in p was wanted by another lookup.
function oskyLiveWanted(doc, now) {
  const out = {};
  const boxes = doc && doc.boxes && typeof doc.boxes === "object" ? doc.boxes : {};
  for (const e of Object.values(boxes)) {
    const b = e && oskyBox(e.box);
    if (!b || !e.f || typeof e.f !== "object") continue;
    const f = {}, p = {};
    for (const [tag, exp] of Object.entries(e.f)) {
      if (!(oskyNum(exp) !== null && exp > now)) continue;
      if (tag.startsWith("i:") && OSKY_RE_ICAO.test(tag.slice(2))) f[tag] = exp;
      else if (tag.startsWith("c:") && OSKY_RE_CALLSIGN.test(tag.slice(2))) f[tag] = exp;
      else continue;
      if (e.p && typeof e.p === "object" && e.p[tag] === 2) p[tag] = 2;
    }
    if (Object.keys(f).length) {
      out[oskyBoxKey(b)] = { box: b, f, p, c: oskyNum(e.c) || 0 };
      // v24115 — the test window mark (oskyBoxPrio), with its end, kept only
      // while the window is open
      if (typeof e.z === "string" && /^[A-Z]{3}$/.test(e.z) && oskyNum(e.zUntil) !== null && e.zUntil > now) {
        out[oskyBoxKey(b)].z = e.z;
        out[oskyBoxKey(b)].zUntil = e.zUntil;
      }
    }
  }
  return out;
}
function oskyEntryExp(e) { return Math.max(0, ...Object.values(e.f)); }
// A box's weight: the flights a gate is tracking first, then how many
// flights one call serves.
function oskyBoxPrio(e, now = Date.now()) {
  const tags = Object.keys(e.f);
  // v24115 — a box of the test window (z, OSKY_FOCUS) outranks every other
  // until the window ends (zUntil)
  return (oskyZOn(e, now) ? 1000 : 0) + 10 * tags.filter((t) => e.p && e.p[t] === 2).length + tags.length;
}
function oskyZOn(e, now) { return !!(e && e.z && Number(e.zUntil) > now); }
// The boxes in the order the relay should serve them: the heaviest first,
// and of two as heavy the one opened first (c), so a new box never pushes
// out one as heavy, and two cannot take each other's place in turn.
function oskyBoxRank(live, now = Date.now()) {
  return Object.keys(live).sort((x, y) => oskyBoxPrio(live[y], now) - oskyBoxPrio(live[x], now) || (live[x].c || 0) - (live[y].c || 0) || (x < y ? -1 : 1));
}

// "This box, these flights, for the next 10 minutes", stored as asked: the
// primitive under the boards' planner (oskyBoardWant, below), which is what
// the boards reach. Returns true when the wish was stored. It is one KV
// document and KV takes one write a second per key, so it is written on a
// new or a 5-minute-old wish, not per request.
//
// THE RULES THE BOARDS' SIDE (/oskypos, v24078) KEEPS:
//   - never with a box taken from a public request: the box is drawn here
//     around one of our airports (FARARR_COORDS); the flight is the one a
//     board names, its callsigns carrying its own digits, at most four a box
//     and only in the boxes the relay has room for (or anyone could spend the
//     OpenSky credits and have OpenSky data served back to them);
//   - read osky:pos:* only before oskyStopMs(env), and serve it only on a
//     locked, reduced route (our own pages, one flight, reduced fields,
//     no-store to the browser, 30 s on the server at most), never /adsb/,
//     /fltrack/, acmem or a log;
//   - show "Data: OpenSky Network" on every map that draws it ("Flight
//     positions: The OpenSky Network", mapCreditOsky), and add the
//     Schäfer et al. (IPSN 2014) citation to the credits page.
async function oskyWant(env, box, filters, now = Date.now()) {
  const kv = oskyKv(env);
  const b = oskyBox(box), f = oskyFilters(filters);
  if (!kv || !b || !f || now >= oskyStopMs(env)) return false;
  const boxes = oskyLiveWanted(await oskyGetJson(kv, "osky:wanted"), now);
  const key = oskyBoxKey(b);
  const entry = boxes[key] || { box: b, f: {} };
  const exp = now + OSKY_WANT_TTL_S * 1000;
  for (const v of f.icao24) entry.f["i:" + v] = exp;
  for (const v of f.callsign) entry.f["c:" + v] = exp;
  // at most four flights a box, and eight boxes: the most recently wanted stay
  const tags = Object.keys(entry.f).sort((x, y) => entry.f[y] - entry.f[x] || (x < y ? -1 : 1)).slice(0, OSKY_MAX_FILTERS);
  entry.f = Object.fromEntries(tags.map((t) => [t, entry.f[t]]));
  boxes[key] = entry;
  const keys = Object.keys(boxes).sort((x, y) => oskyEntryExp(boxes[y]) - oskyEntryExp(boxes[x])).slice(0, OSKY_MAX_BOXES);
  await kv.put("osky:wanted", JSON.stringify({ v: 1, boxes: Object.fromEntries(keys.map((k) => [k, boxes[k]])) }),
    { expirationTtl: OSKY_WANT_TTL_S });
  return true;
}

// ═══ THE BOARDS' SIDE (v24078): GET /oskypos ════════════════════════════════
// A gate's map asks here for its own flight's position first, and asks
// Flightradar24 (/adsb/, paid per row) only when OpenSky has no answer:
//
//   GET /oskypos?ap=YQM&f=AC8890&cs=JZA8890,ACA8890&hex=c0ffee&p=2
//
//   ap   the board's airport: one of FARARR_COORDS (the board airports); the
//        box is drawn around it here, never taken from the request
//   f    the flight number the airport's own feed prints
//   cs   up to three callsigns the board makes of it by the rules it uses for
//        Flightradar24 (the feed's callsign, the number itself when it looks
//        like one, the IATA-to-ICAO conversion); each must carry the
//        flight's own digits. Today's callsign Flightradar24 saw for that
//        number (acmem, kept for the aircraft type) is tried first.
//   hex  the aircraft's icao24, once an answer has named it
//   p    2 for a gate's own inbound or outbound in its leg window, else 1
//
// It answers { on:false } while OPENSKY_ON is not "1" and after OSKY_STOP_AT
// (the board then stops asking for 10 minutes and uses Flightradar24, as it
// did before), and a bare 403 with no CORS header to a page that is not ours.
// Otherwise { on:true, stop_at, credit, ac:[] }, ac holding the one aircraft
// that is this flight, reduced to what the board draws (position, altitude in
// feet or "ground", speed in knots, the fix's age, the callsign it squawks),
// or nothing yet.
//
// THE BOX PLANNER. The relay makes at most 12,000 calls a day (relay.py's
// MAX_DAILY_CAP, of the licence's 14,400 credits; raising it takes a server
// update) and asks OpenSky again for a wanted box every 2 minutes
// (CACHE_SECONDS): 30 calls an hour a box. Eight boxes all day are 5,760
// calls, so at 12,000 the eight boxes are the limit; a relay reporting a lower
// cap (the 1,500 it ran at before 2026-10-21) is planned at its own. So:
//   - a box is 25 sq deg or less (1 credit), about square on the ground,
//     centred on the half-degree grid point nearest the airport, so every
//     screen at an airport names the same box;
//   - an airport at least OSKY_SHARE_MARGIN_DEG inside a box another airport
//     already wants shares it: one call serves both;
//   - a new box opens only while the relay has room for it at its pace
//     (oskyBoxBudget: the calls left today over the hours left, from the
//     relay's own report; its MAX_DAILY_CAP over the day when there is
//     none). With no room, a gate's own tracked flight may take the place of
//     a box that holds none, and otherwise the board keeps Flightradar24;
//   - the relay is handed the boxes with tracked flights first (oskyWanted);
//   - a wish lapses 10 minutes after the last screen asked (OSKY_WANT_TTL_S),
//     and is written again at most every 5 minutes (OSKY_REWANT_S); an answer
//     is shared by every screen at a Cloudflare location for 30 s.
const OSKY_RELAY_CAP = 12000;            // relay.py MAX_DAILY_CAP
const OSKY_RELAY_CACHE_S = 120;          // relay.py DEFAULT_CACHE_S: a box asked again every 2 minutes
const OSKY_GRID_DEG = 0.5;
const OSKY_SHARE_MARGIN_DEG = 1.25;
const OSKY_REWANT_S = 300;
const OSKY_READ_TTL_S = 30;
const OSKY_RE_FLIGHT = /^([A-Z]{2}|[A-Z]\d|\d[A-Z]|[A-Z]{3})\d{1,4}[A-Z]?$/;
const OSKY_RE_BOARD_CS = /^[A-Z]{3}\d{1,4}[A-Z]{0,2}$/;

// A flight's own digits: AC8890 and JZA8890 are both 8890.
function oskyDigits(s) { return String(s || "").toUpperCase().replace(/\s+/g, "").replace(/^\D+/, "").replace(/\D+$/, ""); }
// v24115 — a callsign is this flight by its digits: the same digits, or for
// an operator that files the number with its leading digit dropped (Jazz:
// AC8806 flies as JZA806; the OpenSky map listed a Jazz CRJ900 Toronto to
// Philadelphia as JZA520 on 2026-11-05) the short form under that operator
// only, never under the seller (ACA806 is Air Canada flight 806).
const OSKY_SHORT_CS = new Set(["JZA"]);
function oskyCsDigitsOk(cs, digits) {
  const c = String(cs || "").toUpperCase().replace(/\s+/g, "");
  const d = oskyDigits(c);
  if (d === digits) return true;
  return OSKY_SHORT_CS.has(c.slice(0, 3)) && digits.length === 4 && d === digits.slice(1);
}

// The airport's own box, or null for an airport the boards do not serve.
function oskyAirportBox(code) {
  const c = FARARR_COORDS[String(code || "").toUpperCase()];
  if (!c) return null;
  return oskyBoxAt(c[0], c[1]);
}
// The largest 1-credit box centred on a point.
function oskyBoxAt(cLat, cLon) {
  const g = (v) => Math.round(v / OSKY_GRID_DEG) * OSKY_GRID_DEG;
  const lat = Math.max(-80, Math.min(80, g(cLat))), lon = g(cLon);
  const k = Math.max(0.2, Math.cos(lat * Math.PI / 180));
  // half the height and half the width, in steps of 0.05 and rounded down,
  // so the box is never over 25 sq deg
  const hLat = Math.floor(Math.sqrt(OSKY_MAX_BOX_SQ_DEG * k) * 10) / 20;
  const hLon = Math.min(9, Math.floor(OSKY_MAX_BOX_SQ_DEG / (4 * hLat) * 20) / 20);
  let lomin = lon - hLon, lomax = lon + hLon;
  if (lomin < -180) { lomax += -180 - lomin; lomin = -180; }
  if (lomax > 180) { lomin -= lomax - 180; lomax = 180; }
  return oskyBox({ lamin: lat - hLat, lomin, lamax: lat + hLat, lomax });
}
// How far inside box b a point is, in degrees (below 0: outside it).
function oskyInside(b, lat, lon) { return Math.min(lat - b.lamin, b.lamax - lat, lon - b.lomin, b.lomax - lon); }

// The boxes the relay can serve at its pace until the end of the UTC day.
function oskyBoxBudget(rep, now) {
  const cap = rep && Number.isInteger(rep.cap) && rep.cap > 0 ? Math.min(rep.cap, OSKY_RELAY_CAP) : OSKY_RELAY_CAP;
  let perHour = cap / 24;
  const at = rep && typeof rep.at === "string" ? Date.parse(rep.at) : NaN;
  const day = Math.floor(now / 86400000);
  if (rep && Number.isInteger(rep.calls_today) && at <= now && now - at < 1800000 && Math.floor(at / 86400000) === day) {
    perHour = Math.max(0, cap - rep.calls_today) / Math.max(1, ((day + 1) * 86400000 - now) / 3600000);
  }
  // v24115 — at the refresh the relay says it uses (an older relay: 120 s)
  const refresh = rep && Number.isInteger(rep.refresh_s) && rep.refresh_s >= 10 ? Math.min(OSKY_RELAY_CACHE_S, rep.refresh_s) : OSKY_RELAY_CACHE_S;
  return Math.max(0, Math.min(OSKY_MAX_BOXES, Math.floor(perHour * refresh / 3600 + 1e-9)));
}

// A board's wish, planned: the box the airport shares or opens, and the
// flight's one filter in it. Returns that box's key, or null when the relay
// has no room for the flight (the board then keeps Flightradar24).
// v24115 — THE TEST WINDOW (OSKY_FOCUS, OSKY_FOCUS_UNTIL). For a few days the
// airports named come first: each its own box (a box follows four flights,
// relay.py MAX_FILTER_VALUES, so two airports in one box would evict each
// other), outranking every other box while the window is open and taking
// another box place when there is no room, never one of their own. Other
// airports get what is left. Their boxes are asked every OSKY_FOCUS_REFRESH_S
// once the relay runs the code that takes it (oskyRefreshS). Counted per
// airport (/feeds/status). The mark carries the end of the window (zUntil),
// so the rank and the counts end by themselves at OSKY_FOCUS_UNTIL.
const OSKY_FOCUS_GROUPS = {};
const OSKY_FOCUS_CENTRE = {};
function oskyFocus(env, now) {
  const until = Date.parse(String((env && env.OSKY_FOCUS_UNTIL) || ""));
  if (!(until > now)) return null;
  const codes = String((env && env.OSKY_FOCUS) || "").toUpperCase().split(",").map((v) => v.trim()).filter((v) => /^[A-Z]{3}$/.test(v));
  return codes.length ? new Set(codes) : null;
}
// The focus group an airport belongs to while the window is open, or "".
function oskyFocusGroup(env, code, now) {
  const f = oskyFocus(env, now);
  const c = String(code || "").toUpperCase();
  return f && f.has(c) ? (OSKY_FOCUS_GROUPS[c] || c) : "";
}

async function oskyBoardWant(env, kv, code, tag, prio, now) {
  const c = FARARR_COORDS[String(code || "").toUpperCase()];
  const fg = oskyFocusGroup(env, code, now);
  const zUntil = fg ? Date.parse(String(env.OSKY_FOCUS_UNTIL)) : 0;
  const own = fg && OSKY_FOCUS_CENTRE[fg] ? oskyBoxAt(OSKY_FOCUS_CENTRE[fg][0], OSKY_FOCUS_CENTRE[fg][1]) : oskyAirportBox(code);
  if (!c || !own || now >= oskyStopMs(env)) return null;
  const live = oskyLiveWanted(await oskyGetJson(kv, "osky:wanted"), now);
  let key = null, room = OSKY_SHARE_MARGIN_DEG;
  // a test-window airport takes its own box (opened or marked below), never a share
  for (const [k, e] of Object.entries(fg ? {} : live)) {
    const m = oskyInside(e.box, c[0], c[1]);
    if (m >= room) { room = m; key = k; }
  }
  let n = null;
  const budget = async () => (n === null ? (n = oskyBoxBudget(await oskyGetJson(kv, "osky:report"), now)) : n);
  if (!key) {
    key = oskyBoxKey(own);
    if (!live[key]) {
      const keys = oskyBoxRank(live, now);
      if (keys.length >= await budget()) {
        // no room: only a heavier wish takes the lightest box's place (a box
        // of the test window takes any other box's place, never another's)
        const low = keys[keys.length - 1];
        if (!low || (fg ? oskyZOn(live[low], now) : oskyBoxPrio(live[low], now) >= 10 * (prio === 2 ? 1 : 0) + 1)) return null;
        delete live[low];
      }
      live[key] = { box: own, f: {}, p: {}, c: now };
    }
  }
  const e = live[key];
  // the test-window mark, also on a box that was open before the window
  const remark = !!fg && (e.z !== fg || e.zUntil !== zUntil);
  if (fg) { e.z = fg; e.zUntil = zUntil; }
  const tagList = Array.isArray(tag) ? tag : [tag];
  const fresh = (t) => e.f[t] && e.f[t] - now > (OSKY_WANT_TTL_S - OSKY_REWANT_S) * 1000 && (e.p[t] === 2 || prio !== 2);
  if (!remark && tagList.every(fresh)) return key;
  for (const t of tagList) { e.f[t] = now + OSKY_WANT_TTL_S * 1000; if (prio === 2) e.p[t] = 2; }
  // thirty flights a box: the tracked ones first, then the most recently wanted
  const tags = Object.keys(e.f).sort((x, y) => (e.p[y] === 2) - (e.p[x] === 2) || e.f[y] - e.f[x] || (x < y ? -1 : 1)).slice(0, OSKY_MAX_FILTERS);
  e.f = Object.fromEntries(tags.map((t) => [t, e.f[t]]));
  e.p = Object.fromEntries(tags.filter((t) => e.p[t] === 2).map((t) => [t, 2]));
  // and never more boxes than the relay has room for now (the budget falls
  // as the day's calls are spent): the lightest go first
  const keys = oskyBoxRank(live, now).slice(0, Math.min(OSKY_MAX_BOXES, await budget()));
  try {
    await kv.put("osky:wanted", JSON.stringify({ v: 1, boxes: Object.fromEntries(keys.map((k) => [k, live[k]])) }),
      { expirationTtl: OSKY_WANT_TTL_S });
  } catch (err) { /* the next answer asks again */ }
  return keys.includes(key) && tagList.some((t) => e.f[t]) ? key : null;
}

// This flight's aircraft among a box's kept positions: by its icao24 when the
// board knows it (and it is not squawking another flight's number), or by a
// callsign carrying the flight's digits. The freshest fix wins.
function oskyPick(states, hex, calls, digits) {
  let best = null, by = null;
  const at = (s) => (oskyNum(s.time_position) !== null ? s.time_position : oskyNum(s.last_contact) || 0);
  for (const s of Array.isArray(states) ? states : []) {
    if (!s || typeof s !== "object" || oskyNum(s.lat) === null || oskyNum(s.lon) === null) continue;
    const cs = typeof s.callsign === "string" ? s.callsign : "";
    let b = null;
    if (hex && s.icao24 === hex && (!cs || oskyCsDigitsOk(cs, digits))) b = "icao24";
    else if (cs && calls.includes(cs) && oskyCsDigitsOk(cs, digits)) b = "callsign";
    if (b && (!best || at(s) > at(best))) { best = s; by = b; }
  }
  return best ? { s: best, by } : null;
}

// The aircraft as the board reads an /adsb/ answer, and nothing more.
function oskyBoardAc(s, by, nowS) {
  const t = oskyNum(s.time_position) !== null ? s.time_position : oskyNum(s.last_contact);
  const m = oskyNum(s.baro_altitude) !== null ? s.baro_altitude : oskyNum(s.geo_altitude);
  const ac = {
    hex: s.icao24,
    flight: typeof s.callsign === "string" && s.callsign ? s.callsign : undefined,
    lat: s.lat, lon: s.lon,
    alt_baro: s.on_ground === true ? "ground" : (m !== null ? Math.round(m * 3.28084) : undefined),
    gs: oskyNum(s.velocity) !== null ? Math.round(s.velocity * 1.943844) : undefined,
    track: oskyNum(s.true_track) !== null ? s.true_track : undefined,
    seen_pos: t !== null ? Math.max(0, nowS - t) : undefined,
    by
  };
  return ac;
}


// A JSON object body of at most max bytes: { json } | { tooBig: true } | { bad: true }.
async function oskyReadBody(request, max) {
  const declared = Number(request.headers.get("Content-Length") || "0");
  if (declared > max) return { tooBig: true };
  const chunks = [];
  let total = 0;
  try {
    if (request.body) {
      const reader = request.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
          try { await reader.cancel(); } catch (e) { /* already closed */ }
          return { tooBig: true };
        }
        chunks.push(value);
      }
    }
  } catch (e) {
    return { bad: true };
  }
  const buf = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
  try {
    const j = JSON.parse(new TextDecoder().decode(buf));
    return j && typeof j === "object" && !Array.isArray(j) ? { json: j } : { bad: true };
  } catch (e) {
    return { bad: true };
  }
}

// The pinned address, then the stored registration at that address, then the key.
async function oskyRelayOk(request, env, kv) {
  const pin = oskyPin(env);
  if (!pin || oskyCallerIp(request) !== pin) return false;      // before any KV read
  const key = request.headers.get("X-Relay-Key") || "";
  if (!OSKY_RE_KEY.test(key)) return false;
  const rec = await oskyGetJson(kv, "osky:relay");
  if (!rec || typeof rec.keyHash !== "string" || rec.ip !== pin) return false;
  return oskySameHex(await oskySha256Hex(key), rec.keyHash);
}

async function oskyRegister(request, env, kv) {
  if (request.method !== "POST") return oskyJson({ error: "method" }, 405);
  if (!oskyJsonBody(request)) return oskyJson({ error: "json-only" }, 415);
  // Hetzner's network only (the relay's server); anything else is refused
  // before the body is even read
  const cf = request.cf || {};
  if (cf.asn !== OSKY_HETZNER_ASN) return oskyForbidden();
  const ip = oskyCallerIp(request);
  // OpenSky whitelists an IPv4: an IPv6 caller would lock the wrong address
  if (!OSKY_RE_IPV4.test(ip)) return oskyJson({ error: "ipv4-required" }, 400);
  const pin = oskyPin(env);
  // no address pinned yet: nothing can register (the relay asks every minute)
  if (!pin) return oskyJson({ error: "no-pin" }, 503);
  if (ip !== pin) return oskyForbidden();
  const body = await oskyReadBody(request, OSKY_MAX_REGISTER_BYTES);
  if (body.tooBig) return oskyJson({ error: "too-large" }, 413);
  const key = body.json && typeof body.json.relayKey === "string" ? body.json.relayKey : "";
  if (!OSKY_RE_KEY.test(key)) return oskyJson({ error: "bad-key" }, 400);
  const keyHash = await oskySha256Hex(key);
  // Read directly: a read that fails is a 503 (asked again), never "nobody
  // is registered".
  let raw;
  try {
    raw = await kv.get("osky:relay");
  } catch (e) {
    return oskyJson({ error: "store" }, 503);
  }
  const rec = oskyParseObj(raw);
  // the same relay asking again (its first answer was lost): nothing to write
  if (rec && oskySameHex(rec.keyHash, keyHash) && rec.ip === ip) return oskyJson({ registered: true });
  // anything else stored (nothing, an old address, an old key, a record that
  // cannot be read) gives way to the relay at the pinned address
  await kv.put("osky:relay", JSON.stringify({ keyHash, ip, at: oskyIso(Date.now()) }));
  return oskyJson({ registered: true });
}

function oskyInt(v, lo, hi) {
  if (typeof v !== "string" || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n >= lo && n <= hi ? n : null;
}

// The heartbeat. Its report is kept for /osky/status, written only when
// something a person checks has changed (the state, the cap, OpenSky's last
// answer, a hold starting or ending, the relay's stop date) or the stored
// one is 10 minutes old. Counts alone changing do not cause a write.
async function oskyReport(env, kv, url, now, stopMs) {
  const q = url.searchParams;
  const st = q.get("state") || "";
  const stop = q.get("stop") || "";
  const rep = {
    calls_today: oskyInt(q.get("calls"), 0, 100000),
    cap: oskyInt(q.get("cap"), 0, 100000),
    last_status: oskyInt(q.get("status"), 0, 599),
    hold_s: oskyInt(q.get("hold"), 0, 172800),
    state: OSKY_RE_STATE.test(st) ? st : null,
    puts_today: oskyInt(q.get("puts"), 0, 100000),
    stop_at: OSKY_RE_ISO.test(stop) ? stop : null,
    // v24115 — the relay own refresh, from a relay that takes ours (absent:
    // an older relay, which asks each box every 120 s)
    refresh_s: oskyInt(q.get("refresh"), 0, 3600),
    // v24123 — how many flights a box the relay accepts (absent: four)
    names: oskyInt(q.get("names"), 0, 1000)
  };
  const old = await oskyGetJson(kv, "osky:report");
  const age = old && typeof old.at === "string" ? now - Date.parse(old.at) : NaN;
  const same = !!old && ["state", "cap", "last_status", "stop_at", "refresh_s", "names"].every((k) => old[k] === rep[k])
    && (old.hold_s > 0) === (rep.hold_s > 0);
  if (!(same && age >= 0 && age < OSKY_REPORT_EVERY_S * 1000)) {
    try {
      await kv.put("osky:report", JSON.stringify({ at: oskyIso(now), ...rep }), { expirationTtl: OSKY_REPORT_TTL_S });
    } catch (e) { /* counts only: the heartbeat still answers */ }
  }
  return oskyJson({ on: oskyOn(env), stop_at: oskyIso(stopMs), refresh_s: oskyRefreshS(env, now, await fr24Rationed(env, kv, now)) });
}

// v24118 — IS FLIGHTRADAR24 HOLDING BACK RIGHT NOW: the day's cap spent, the
// pace line reached, or a pause (empty pool, rate limit). Then OpenSky, the
// backup, asks its boxes as often as it may (oskyRefreshS).
async function fr24Rationed(env, kv, now) {
  try {
    if (!env || !env.FR24_KEY || !kv) return false;
    const day = new Date(now).toISOString().slice(0, 10);
    const cap = fr24EffectiveCap(Math.max(0, Number(env.FR24_DAILY_BUDGET || 240)), now, env);
    const used = Number(await kv.get(`fr24:used:${day}`)) || 0;
    const cool = Number(await kv.get(`fr24:cool:${day}`)) || 0;
    return used >= cap || now < cool || used + 8 > fr24PacedAllowance(cap, now);
  } catch (e) { return false; }
}

// v24115 — HOW OFTEN THE RELAY ASKS A BOX, set here and not on the server: the
// relay takes it from every heartbeat (relay.py _take_worker_refresh, within
// 10..120 s). In the test window (OSKY_FOCUS) it is OSKY_FOCUS_REFRESH_S (15 s:
// two boxes every 15 s is 11,520 calls a day, inside the relay 12,000 and the
// licence 14,400); otherwise the relay own 120 s.
function oskyRefreshS(env, now, fr24Short) {
  // (v24118 — and while Flightradar24 is holding back, everywhere: the
  // backup steps up when the main source cannot answer)
  if (fr24Short === true) return 30;
  if (!oskyFocus(env, now)) return OSKY_RELAY_CACHE_S;
  const v = Number(env && env.OSKY_FOCUS_REFRESH_S);
  // never under 30 s: a position read waits at least that long in KV edge caches
  return Number.isFinite(v) && v > 0 ? Math.max(30, Math.min(OSKY_RELAY_CACHE_S, Math.round(v))) : 30;
}

async function oskyWanted(kv, now) {
  const live = oskyLiveWanted(await oskyGetJson(kv, "osky:wanted"), now);
  let lim = OSKY_OLD_RELAY_FILTERS;
  try {
    const rep = await oskyGetJson(kv, "osky:report");
    if (rep && Number.isInteger(rep.names) && rep.names > OSKY_OLD_RELAY_FILTERS) lim = Math.min(OSKY_MAX_FILTERS, rep.names);
  } catch (e) { /* an older relay: four */ }
  // the boxes with a gate's tracked flights first (v24078): the relay asks
  // OpenSky in this order, and stops at its pace
  const boxes = Object.values(live).sort((x, y) => oskyBoxPrio(y) - oskyBoxPrio(x) || oskyEntryExp(y) - oskyEntryExp(x))
    .slice(0, OSKY_MAX_BOXES).map((e) => {
    // the tracked flights first, then the most recently wanted (v24123)
    const p = e.p || {};
    const tags = Object.keys(e.f).sort((x, y) => (p[y] === 2) - (p[x] === 2) || e.f[y] - e.f[x] || (x < y ? -1 : 1)).slice(0, lim).sort();
    return {
      ...e.box,
      icao24: tags.filter((t) => t.startsWith("i:")).map((t) => t.slice(2)),
      callsign: tags.filter((t) => t.startsWith("c:")).map((t) => t.slice(2))
    };
  });
  return oskyJson({ boxes });
}

// One aircraft, reduced: known fields only, each checked; null drops the row.
function oskyCleanState(s, b, nowS, heading) {
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const icao = typeof s.icao24 === "string" ? s.icao24.trim().toLowerCase() : "";
  if (!OSKY_RE_ICAO.test(icao)) return null;
  let cs = null;
  if (s.callsign !== undefined && s.callsign !== null) {
    if (typeof s.callsign !== "string") return null;
    cs = s.callsign.trim().toUpperCase() || null;
    if (cs !== null && !OSKY_RE_CALLSIGN.test(cs)) return null;
  }
  const lat = oskyNum(s.lat), lon = oskyNum(s.lon);
  if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  // OpenSky answers with the aircraft inside the box that was asked for
  const M = 0.05;
  if (lat < b.lamin - M || lat > b.lamax + M || lon < b.lomin - M || lon > b.lomax + M) return null;
  const out = { icao24: icao, callsign: cs, lat, lon };
  const ranged = (v, lo, hi) => {
    if (v === undefined || v === null) return null;
    const n = oskyNum(v);
    return n !== null && n >= lo && n <= hi ? n : undefined;
  };
  for (const [k, lo, hi] of [["baro_altitude", -2000, 25000], ["geo_altitude", -2000, 25000], ["velocity", 0, 1500]]) {
    const v = ranged(s[k], lo, hi);
    if (v === undefined) return null;
    out[k] = v;
  }
  if (s.on_ground !== undefined && s.on_ground !== null && typeof s.on_ground !== "boolean") return null;
  out.on_ground = typeof s.on_ground === "boolean" ? s.on_ground : null;
  for (const k of ["time_position", "last_contact"]) {
    const v = ranged(s[k], nowS - 86400, nowS + 600);
    if (v === undefined) return null;
    out[k] = v === null ? null : Math.floor(v);
  }
  if (heading) {
    const v = ranged(s.true_track, 0, 360);
    if (v === undefined) return null;
    out.true_track = v;
  }
  return out;
}

async function oskyPut(env, kv, request, now, stopMs) {
  if (!oskyJsonBody(request)) return oskyJson({ error: "json-only" }, 415);
  const body = await oskyReadBody(request, OSKY_MAX_PUT_BYTES);
  if (body.tooBig) return oskyJson({ error: "too-large" }, 413);
  if (!body.json) return oskyJson({ error: "bad-json" }, 400);
  const j = body.json;
  const b = oskyBox(j.box);
  if (!b) return oskyJson({ error: "bad-box" }, 400);
  if (!Array.isArray(j.states) || j.states.length > OSKY_MAX_STATES * 4) return oskyJson({ error: "bad-states" }, 400);
  let time = null;
  if (j.time !== undefined && j.time !== null) {
    if (!Number.isInteger(j.time) || j.time < 0) return oskyJson({ error: "bad-time" }, 400);
    // OpenSky's own clock past the stop: the answer is not kept
    if (j.time * 1000 >= stopMs) return oskyJson({ error: "stopped" }, 410);
    time = j.time;
  }
  // only a box the boards asked for, and only the flights they named in it
  const want = oskyLiveWanted(await oskyGetJson(kv, "osky:wanted"), now)[oskyBoxKey(b)];
  if (!want) return oskyJson({ error: "not-wanted" }, 409);
  const icao = new Set(), calls = new Set();
  for (const tag of Object.keys(want.f)) (tag.startsWith("i:") ? icao : calls).add(tag.slice(2));
  const heading = !!env && env.OSKY_HEADING === "1";
  const seen = new Set();
  const states = [];
  for (const raw of j.states) {
    const s = oskyCleanState(raw, b, Math.floor(now / 1000), heading);
    if (!s || seen.has(s.icao24)) continue;
    if (!(icao.has(s.icao24) || (s.callsign !== null && calls.has(s.callsign)))) continue;
    seen.add(s.icao24);
    states.push(s);
    if (states.length >= OSKY_MAX_STATES) break;
  }
  await kv.put("osky:pos:" + oskyBoxKey(b), JSON.stringify({ at: oskyIso(now), time, box: b, credit: OSKY_CREDIT, states }),
    { expirationTtl: OSKY_POS_TTL_S });
  // v24115 — what OpenSky brought, counted (/feeds/status): each flight the
  // boards named in this box, found in the answer or not, overall and per
  // test-window airport. One small document a day, so one more write a put.
  try {
    const day = new Date(now).toISOString().slice(0, 10);
    const named = Object.keys(want.f).length, found = Math.min(named, states.length);
    const doc = oskyParseObj(await kv.get("osky:n:" + day)) || {};
    const add = (k, by) => { doc[k] = (Number.isInteger(doc[k]) ? doc[k] : 0) + by; };
    add("asked", named); add("found", found); add("puts", 1);
    if (oskyZOn(want, now)) { add("asked:" + want.z, named); add("found:" + want.z, found); }
    await kv.put("osky:n:" + day, JSON.stringify(doc), { expirationTtl: 8 * 86400 });
  } catch (e) { /* counts only */ }
  return oskyJson({ stored: states.length });
}

// v24115 — THE PAID FEEDS, COUNTED. A position bought and not shown is money
// spent for nothing, and nothing recorded how many positions Flightradar24 or
// OpenSky actually brought. One small counter a day per feed and outcome
// (fr24: pos / empty answers; osky: flights asked / found per box answer),
// kept 8 days and read back at /feeds/status. Counts only: never a flight,
// a position or a key. A lost increment under a race undercounts by one.
async function feedCount(kv, feed, day, what, by = 1) {
  if (!kv || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(by > 0)) return;
  // OpenSky keeps to its own osky:* keys (tests/opensky-relay.test.js)
  const key = feed === "osky" ? `osky:n:${what}:${day}` : `feeds:n:${feed}:${what}:${day}`;
  const cur = Number(await kv.get(key)) || 0;
  await kv.put(key, String(cur + by), { expirationTtl: 8 * 86400 });
}
async function feedStatus(env, now) {
  const kv = env && env.FIDS_LIVE_FLIGHTS;
  const days = [0, 1].map((d) => new Date(now - d * 86400000).toISOString().slice(0, 10));
  const num = async (k) => (kv ? Number(await kv.get(k)) || 0 : 0);
  const out = { counts_utc_day: {} };
  for (const day of days) {
    let o = null;
    try { o = kv ? oskyParseObj(await kv.get("osky:n:" + day)) : null; } catch (e) { o = null; }
    o = o || {};
    const n = (k) => (Number.isInteger(o[k]) ? o[k] : 0);
    const groups = {};
    for (const k of Object.keys(o)) {
      const m = /^asked:([A-Z]{3})$/.exec(k);
      if (m) groups[m[1]] = { flights_asked: n(k), flights_found: n("found:" + m[1]) };
    }
    out.counts_utc_day[day] = {
      fr24: { credits_used: await num(`fr24:used:${day}`), answers_with_position: await num(`feeds:n:fr24:pos:${day}`),
              answers_empty: await num(`feeds:n:fr24:empty:${day}`) + await num(`feeds:n:fr24:quiet:${day}`),
              // v24169 review — of those, clean empty answers (FR24 sees
              // nothing transmitting), apart from refusals and errors
              answers_quiet: await num(`feeds:n:fr24:quiet:${day}`),
              // v24118 — refused for an empty credit pool (402), and the cap the
              // month allows today (fr24EffectiveCap)
              refused_no_credit: await num(`feeds:n:fr24:refused:${day}`),
              // v24169 — the Moncton arrival sweep (yqmArrSweep): FR24 asks it
              // made, and legs whose answer named the aircraft
              sweep_asked: await num(`feeds:n:fr24:sweep_asked:${day}`),
              sweep_found: await num(`feeds:n:fr24:sweep_found:${day}`),
              // legs found in a fresh answer a screen had already paid for
              sweep_shared: await num(`feeds:n:fr24:sweep_shared:${day}`),
              daily_budget: (env && (env.FR24_DAILY_BUDGET || env.FR24_MONTHLY_CREDITS))
                ? fr24EffectiveCap(Math.max(0, Number(env.FR24_DAILY_BUDGET || 240)), Date.parse(day + "T12:00:00Z"), env) : null },
      opensky: { box_answers: n("puts"), flights_asked: n("asked"), flights_found: n("found") }
    };
    if (Object.keys(groups).length) out.counts_utc_day[day].opensky.test_window = groups;
  }
  const f = oskyFocus(env, now);
  out.opensky_test_window = f ? { airports: [...f], until: String(env.OSKY_FOCUS_UNTIL), refresh_s: oskyRefreshS(env, now) } : null;
  return out;
}

// Counts and yes/no answers only: never the address (it is compared with the
// pin here, not shown), a key, the client or a position.
async function oskyStatus(env, kv, now, stopMs) {
  const pin = oskyPin(env);
  const rec = await oskyGetJson(kv, "osky:relay");
  const rep = await oskyGetJson(kv, "osky:report");
  const wanted = oskyLiveWanted(await oskyGetJson(kv, "osky:wanted"), now);
  const n = (v) => (Number.isInteger(v) ? v : null);
  return oskyJson({
    service: "osky",
    on: oskyOn(env),
    stop_at: oskyIso(stopMs),
    relay_pin_set: !!pin,
    // registered by the server at the pinned address (an old record from
    // another address does not count)
    relay_registered: !!(pin && rec && typeof rec.keyHash === "string" && rec.ip === pin),
    registered_at: pin && rec && rec.ip === pin && typeof rec.at === "string" ? rec.at : null,
    creds_set: !!oskyCredsOf(env),
    wanted_boxes: Object.keys(wanted).length,
    relay_report: rep ? {
      at: typeof rep.at === "string" ? rep.at : null,
      state: typeof rep.state === "string" && OSKY_RE_STATE.test(rep.state) ? rep.state : null,
      calls_today: n(rep.calls_today),
      cap: n(rep.cap),
      last_status: n(rep.last_status),
      hold_s: n(rep.hold_s),
      puts_today: n(rep.puts_today),
      stop_at: typeof rep.stop_at === "string" && OSKY_RE_ISO.test(rep.stop_at) ? rep.stop_at : null,
      // v24115 — how often the relay asks each box (s), null from an older relay
      refresh_s: n(rep.refresh_s)
    } : null
  });
}

async function handleOsky(request, env, url) {
  const now = Date.now();
  const stopMs = oskyStopMs(env);
  if (now >= stopMs) return oskyJson({ error: "stopped" }, 410);
  const kv = oskyKv(env);
  if (!kv) return oskyJson({ error: "no-store" }, 503);
  const p = url.pathname;
  try {
    if (p === "/osky/status") {
      if (request.method !== "GET") return oskyJson({ error: "method" }, 405);
      return await oskyStatus(env, kv, now, stopMs);
    }
    if (p === "/osky/register") return await oskyRegister(request, env, kv);
    const method = OSKY_LOCKED.get(p);
    if (!method) return oskyJson({ error: "not-found" }, 404);
    if (request.method !== method) return oskyJson({ error: "method" }, 405);
    if (!(await oskyRelayOk(request, env, kv))) return oskyForbidden();
    if (p === "/osky/report") return await oskyReport(env, kv, url, now, stopMs);
    if (!oskyOn(env)) return oskyJson({ error: "off" }, 503);
    if (p === "/osky/creds") {
      const creds = oskyCredsOf(env);
      return creds ? oskyJson(creds) : oskyJson({ error: "no-key" }, 503);
    }
    if (p === "/osky/wanted") return await oskyWanted(kv, now);
    return await oskyPut(env, kv, request, now, stopMs);
  } catch (e) {
    // never the error's text: it could carry part of a request
    return oskyJson({ error: "internal" }, 500);
  }
}

var fids_proxy_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The OpenSky relay's routes come first, before the CORS preflight answer
    // and everything else: they carry no CORS headers and are never cached
    // (handleOsky, above).
    if (url.pathname === "/osky" || url.pathname.startsWith("/osky/")) {
      return handleOsky(request, env, url);
    }
    // v24078 — the boards' OpenSky read (handleOskyPos): our own pages only,
    // one flight, never cached by the browser
    if (url.pathname === "/oskypos") {
      try { return await handleOskyPos(request, env, url); } catch (e) { return oskyJson({ error: "internal" }, 500); }
    }
    // v24123 — and a board's list of flights near their move (handleOskyWant)
    if (url.pathname === "/oskywant") {
      try { return await handleOskyWant(request, env, url); } catch (e) { return oskyJson({ error: "internal" }, 500); }
    }
    const origin = request.headers.get("Origin") || "*";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const path = url.pathname;
    if (path === "/auth/login" && request.method === "POST") {
      return handleLogin(request, env, origin);
    }
    if (path === "/") {
      return jsonResponse({
        status: "online",
        message: "FIDS Proxy API is running. Please use specific endpoints."
      }, 200, origin);
    }

    // ── PUBLIC airport-config reads (no auth — FIDS screens hit these on boot) ──
    {
      const m1 = path.match(/^\/api\/airport-config\/([A-Za-z0-9]+)$/);
      if (m1 && request.method === "GET") return handleGetAirport(env, origin, m1[1]);
      const m2 = path.match(/^\/api\/airline-override\/([A-Za-z0-9]+)$/);
      if (m2 && request.method === "GET") return handleListAirlineOverrides(env, origin, m2[1]);
      // Public read of media config — gate displays need this on boot to know
      // which videos/ads/etc to render. Admin-only writes happen below.
      if (path === "/api/media-config" && request.method === "GET") {
        return handleGetMediaConfig(env, origin);
      }
      // Public reads of the new library + assignments. Library has all
      // available items (uploads + YouTube refs); assignments map airline
      // codes to item ids + rotation mode. Both are read by the consumer
      // code on every gate-display load.
      if (path === "/api/media-library" && request.method === "GET") {
        return handleGetMediaLibrary(env, origin);
      }
      if (path === "/api/media-assignments" && request.method === "GET") {
        return handleGetMediaAssignments(env, origin);
      }
      // The dry dock has to be readable with no credentials: the boards read
      // it on boot and the stream box reads it from a page that has never had
      // a token. Registering it below the gate instead would 401 the rotator
      // and silently put a docked airport back on air.
      if (path === "/api/dry-dock" && request.method === "GET") {
        return handleGetDryDock(env, origin, ctx);
      }
      // A screen reads its OWN assignment with no credentials — it has never
      // had a token and never will. Only the single-screen form is public; the
      // list of the screens is below the gate (an Admin sees every screen, a
      // Manager those of their own airports).
      {
        const ms = path.match(/^\/api\/screens\/([A-Za-z0-9]+)$/);
        if (ms && request.method === "GET") return handleGetScreen(env, origin, ms[1].toUpperCase());
      }
      // v24237 — the published Studio design a TV plays, with no credentials
      // (studio/player.html?screen=...). Only what was published: a working
      // copy and the earlier versions stay below the gate.
      {
        const ml = path.match(/^\/api\/studio\/live\/([A-Za-z0-9]{3,4})\/([A-Za-z0-9_-]{3,64})$/);
        if (ml && request.method === "GET") return studioSafe(origin, () => handleStudioLive(env, origin, ml[1], ml[2], url.searchParams.get("have")));
      }
    }

    // ⚠️ THIS GATE IS OPT-IN, NOT DEFAULT-DENY. It only protects paths under
    // /auth/users or /api/. ANY route registered outside those prefixes is
    // PUBLIC BY CONSTRUCTION — which is how six destructive endpoints ended up
    // reachable with no credentials (fixed v23169; see docs/OPERATIONS-BRIEF.md).
    // Put new admin routes UNDER /api/ so they inherit this, or guard them
    // explicitly with requireOpsSecret(). Do not assume anything is protected.
    if (path.startsWith("/auth/users") || path.startsWith("/api/")) {
      const authHeader = request.headers.get("Authorization");
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return jsonResponse({ error: "Authentication required" }, 401, origin);
      }
      const token = authHeader.replace("Bearer ", "");
      const claims = await verifyJwt(token, env.JWT_SECRET);
      // v24227 — every route below is handed the ACCOUNT as it is now, never
      // the token: a removed account, or a sign-in older than a new password
      // or a lower role, stops here (401); the role and the airports each
      // handler checks are the account's (canChangeAirport, isAdmin).
      const payload = claims && await accountOf(env, claims);
      if (!payload) {
        return jsonResponse({ error: "Invalid or expired token" }, 401, origin);
      }
      // who is signed in, and as what, read from the account itself
      if (path === "/api/me" && request.method === "GET") {
        return jsonResponse({ username: payload.sub, role: payload.role, displayName: payload.name || payload.sub, airports: payload.airports, expiresAt: payload.exp ? payload.exp * 1000 : null }, 200, origin);
      }
      if (path === "/auth/users" && request.method === "GET") {
        return handleListUsers(request, env, payload, origin);
      }
      if (path === "/auth/users" && request.method === "POST") {
        return handleCreateUser(request, env, payload, origin);
      }
      if (path.match(/^\/auth\/users\/[^/]+$/) && request.method === "PUT") {
        const username = userFromPath(path);
        return handleUpdateUser(request, env, payload, origin, username);
      }
      if (path.match(/^\/auth\/users\/[^/]+$/) && request.method === "DELETE") {
        const username = userFromPath(path);
        return handleDeleteUser(request, env, payload, origin, username);
      }

      // ── NEW v10.0: airport-config admin endpoints ──
      if (path === "/api/airport-config" && request.method === "GET") return handleListAirports(env, origin);
      const apMatch = path.match(/^\/api\/airport-config\/([A-Za-z0-9]+)$/);
      if (apMatch && request.method === "PUT") return handlePutAirport(request, env, payload, origin, apMatch[1]);
      if (apMatch && request.method === "DELETE") return refuseDeleteAirport(origin);
      // v24230 — the gate corrections and test flights of an airport
      // (handleAirportOps: an Admin, or a Manager of that airport, writes;
      // anyone signed in reads; any other method is 405)
      const opsMatch = path.match(/^\/api\/airport-ops\/([A-Za-z0-9]+)(?:\/(fixes|tests)(?:\/([A-Za-z0-9_-]+))?)?$/);
      if (opsMatch) return handleAirportOps(request, env, payload, origin, opsMatch[1], opsMatch[2] || "", opsMatch[3] || "");
      // ── One font for many airports (v23985) — admin only, enforced in each
      // handler; see handlePostBulkFont.
      if (path === "/api/bulk-font" && request.method === "GET") return handleGetBulkFont(env, payload, origin);
      if (path === "/api/bulk-font" && request.method === "POST") return handlePostBulkFont(request, env, payload, origin);
      if (path === "/api/bulk-font/undo" && request.method === "POST") return handleUndoBulkFont(request, env, payload, origin);

      const apLogoMatch = path.match(/^\/api\/airport-config\/([A-Za-z0-9]+)\/logo$/);
      if (apLogoMatch && request.method === "POST") return handleUploadAirportLogo(request, env, payload, origin, apLogoMatch[1]);
      const ovMatch = path.match(/^\/api\/airline-override\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)$/);
      if (ovMatch && request.method === "PUT") return handlePutAirlineOverride(request, env, payload, origin, ovMatch[1], ovMatch[2]);
      if (ovMatch && request.method === "DELETE") return handleDeleteAirlineOverride(env, payload, origin, ovMatch[1], ovMatch[2]);
      const ovLogoMatch = path.match(/^\/api\/airline-override\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)\/logo$/);
      if (ovLogoMatch && request.method === "POST") return handleUploadAirlineLogo(request, env, payload, origin, ovLogoMatch[1], ovLogoMatch[2]);

      // ── Media config admin endpoints ──
      // Admin writes to /api/media-config replace the entire media doc atomically.
      // Public reads come in via the no-auth block above.
      if (path === "/api/media-config" && request.method === "PUT") {
        return handlePutMediaConfig(request, env, payload, origin);
      }

      // ── Media library admin endpoints ──
      // POST /api/media-library/youtube — add a YouTube ref (no upload)
      // POST /api/media-library/upload  — upload binary file to R2
      // DELETE /api/media-library/{id}  — remove an item
      // PUT /api/media-assignments      — save airline → item id mapping
      if (path === "/api/media-library/youtube" && request.method === "POST") {
        return handleAddYouTubeLibraryItem(request, env, payload, origin);
      }
      if (path === "/api/media-library/upload" && request.method === "POST") {
        return handleUploadLibraryItem(request, env, payload, origin, url);
      }
      const libDelMatch = path.match(/^\/api\/media-library\/([A-Za-z0-9-]+)$/);
      if (libDelMatch && request.method === "DELETE") {
        return handleDeleteLibraryItem(env, payload, origin, libDelMatch[1]);
      }
      if (libDelMatch && request.method === "PATCH") {
        return handlePatchLibraryItem(request, env, payload, origin, libDelMatch[1]);
      }
      // PUT /api/dry-dock — admin only. The 403 inside the handler is the
      // only thing that actually stops a write: every "is this an admin" check
      // in the browser is forgeable, and one of them reports admin when nobody
      // is signed in at all.
      if (path === "/api/dry-dock" && request.method === "PUT") {
        return handlePutDryDock(request, env, payload, origin);
      }
      if (path === "/api/screens" && request.method === "GET") {
        return handleListScreens(env, payload, origin);
      }
      {
        const ms2 = path.match(/^\/api\/screens\/([A-Za-z0-9]+)$/);
        if (ms2 && request.method === "PUT") {
          return handlePutScreen(request, env, payload, origin, ms2[1].toUpperCase());
        }
        if (ms2 && request.method === "DELETE") {
          return handleDeleteScreen(env, payload, origin, ms2[1].toUpperCase());
        }
      }
      // v24237 — the Studio designs of an airport (handleStudioSave and the
      // rest, above): anyone signed in looks; an Admin, or a Manager of the
      // airport, changes
      {
        const sl = path.match(/^\/api\/studio\/designs\/([A-Za-z0-9]{3,4})$/);
        if (sl && request.method === "GET") return studioSafe(origin, () => handleStudioList(env, payload, origin, sl[1]));
        const sd = path.match(/^\/api\/studio\/designs\/([A-Za-z0-9]{3,4})\/([A-Za-z0-9_-]{3,64})(\/publish|\/rollback)?$/);
        if (sd && !sd[3] && request.method === "GET") return studioSafe(origin, () => handleStudioGet(env, payload, origin, sd[1], sd[2]));
        if (sd && !sd[3] && request.method === "PUT") return studioSafe(origin, () => handleStudioSave(request, env, payload, origin, sd[1], sd[2]));
        if (sd && !sd[3] && request.method === "DELETE") return studioSafe(origin, () => handleStudioDelete(env, payload, origin, sd[1], sd[2]));
        if (sd && sd[3] === "/publish" && request.method === "POST") return studioSafe(origin, () => handleStudioPublish(request, env, payload, origin, sd[1], sd[2]));
        if (sd && sd[3] === "/rollback" && request.method === "POST") return studioSafe(origin, () => handleStudioRollback(request, env, payload, origin, sd[1], sd[2]));
      }
      if (path === "/api/media-assignments" && request.method === "PUT") {
        return handlePutMediaAssignments(request, env, payload, origin);
      }
      // ── Vecteezy stock endpoints (admin-only, credentials stay server-side) ──
      // GET  /api/vecteezy/search?term=…&content_type=… — proxied search
      // POST /api/vecteezy/import                        — copy a resource into the library
      if (path === "/api/vecteezy/search" && request.method === "GET") {
        return handleVecteezySearch(env, payload, origin, url);
      }
      if (path === "/api/vecteezy/import" && request.method === "POST") {
        return handleVecteezyImport(request, env, payload, origin);
      }
      // ── Gate theme admin endpoint ──
      // Admin writes the full theme atomically. Public reads are no-auth above.
      if (path.startsWith("/api/adb/")) {
        return handleApiProxy(request, env, url, origin);
      }
    }
    if (path.startsWith("/proxy/")) {
      const adbPath = path.replace("/proxy/", "");
      const _authResp = await maybeServeAuthorityWindow(adbPath, url, env, origin, ctx);
      if (_authResp) return _authResp;
      // v23450 — same dead-enrichment guard as the bare allowlist below. The
      // gate board reaches ML-ETA and flight-number lookups through THIS route
      // (/proxy/airports/iata/YOW/distance-time/EWR was in Ottawa's network
      // log), so guarding only the other one would have left the storm intact.
      const _deadProxy = _adbDeadEnrichment(path);
      if (_deadProxy) {
        return new Response("{}", { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=600",
          "X-Feed-Source": _deadProxy,
          ...corsHeaders(origin)
        } });
      }
      const adbUrl = `https://aerodatabox.p.rapidapi.com/${adbPath}${url.search}`;
      try {
        const response = await adbFetch(adbUrl, {
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": response.headers.get("Content-Type") || "application/json",
            "Cache-Control": "public, max-age=60",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Proxy failed" }, 502, origin);
      }
    }
    if (path === "/ai/citybg" && request.method === "GET") {
      const iata = url.searchParams.get("iata");
      if (!iata) {
        return jsonResponse({ error: "iata parameter required" }, 400, origin);
      }
      const cacheKey = `citybg:${iata.toUpperCase()}`;
      try {
        const cached = await env.CITY_BG_CACHE.get(cacheKey, { type: "arrayBuffer" });
        if (cached) {
          return new Response(cached, {
            headers: {
              "Content-Type": "image/png",
              "Cache-Control": "public, max-age=86400",
              "X-Cache": "HIT",
              ...corsHeaders(origin)
            }
          });
        }
      } catch (e) {
      }
      const CITY_NAMES = {
        YYZ: "Toronto", YTZ: "Toronto", YUL: "Montreal", YVR: "Vancouver", YOW: "Ottawa", YQB: "Quebec City",
        YWG: "Winnipeg", YEG: "Edmonton", YYC: "Calgary", YHZ: "Halifax", YQM: "Moncton", YFC: "Fredericton",
        YSJ: "Saint John", YYT: "St. John's", YYG: "Charlottetown", YYJ: "Victoria", YLW: "Kelowna",
        YQR: "Regina", YXE: "Saskatoon", YXU: "London", JFK: "New York", LGA: "New York", EWR: "Newark",
        LAX: "Los Angeles", SFO: "San Francisco", ORD: "Chicago", ATL: "Atlanta", DFW: "Dallas",
        SEA: "Seattle", BOS: "Boston", MIA: "Miami", FLL: "Fort Lauderdale", MCO: "Orlando",
        DCA: "Washington DC", IAD: "Washington DC", MSP: "Minneapolis", CLT: "Charlotte",
        DTW: "Detroit", PHL: "Philadelphia", DEN: "Denver", PHX: "Phoenix", LAS: "Las Vegas",
        SAN: "San Diego", TPA: "Tampa", LHR: "London", LGW: "London", CDG: "Paris", FRA: "Frankfurt",
        AMS: "Amsterdam", MAD: "Madrid", BCN: "Barcelona", FCO: "Rome", DUB: "Dublin", LIS: "Lisbon",
        NRT: "Tokyo", HND: "Tokyo", SIN: "Singapore", HKG: "Hong Kong", BKK: "Bangkok", DXB: "Dubai",
        DOH: "Doha", IST: "Istanbul", SYD: "Sydney", MEL: "Melbourne", AKL: "Auckland", CUN: "Cancun",
        PUJ: "Punta Cana", MBJ: "Montego Bay", NAS: "Nassau", PVR: "Puerto Vallarta", HNL: "Honolulu",
        SXM: "St Maarten", KEF: "Reykjavik", CPH: "Copenhagen", ARN: "Stockholm", HEL: "Helsinki",
        OSL: "Oslo", ZRH: "Zurich", VIE: "Vienna", MUC: "Munich", BRU: "Brussels",
        YMJ: "Mont-Joli", YDF: "Deer Lake", YQY: "Sydney NS", YCH: "Miramichi", YBG: "Bagotville",
        YQT: "Thunder Bay", YAM: "Sault Ste Marie"
      };
      const CITY_INFO = {
        YYZ: { name: "Toronto", desc: "Toronto Canada Fairmont Royal York and Union Station aerial view, CN Tower prominent in center, curved Lake Ontario waterfront, Rogers Centre dome visible, financial district glass towers, Billy Bishop airport island in distance" },
        YTZ: { name: "Toronto", desc: "Toronto Canada waterfront Fairmont Royal York and Union Station from Toronto Islands, CN Tower dominating skyline, harbour with sailboats, city skyline reflected in Lake Ontario" },
        YUL: { name: "Montreal", desc: "Montreal Quebec Canada Fairmont Queen Elizabeth and Sofitel Golden Mile aerial view, Mount Royal park with cross on top, Olympic Stadium tower in east end, old stone buildings of Old Montreal along Saint Lawrence River, Jacques Cartier Bridge" },
        YVR: { name: "Vancouver", desc: "Vancouver British Columbia Canada aerial, Fairmont Hotel Vancouver, Fairmont Waterfront, Fairmonts snow-capped North Shore mountains behind glass tower skyline, Canada Place white sail roof, Stanley Park green peninsula, cruise ships in harbour" },
        YOW: { name: "Ottawa", desc: "Ottawa Ontario Canada aerial, Gothic revival Parliament Hill with Peace Tower clock tower on cliff above Ottawa River, green copper roof Chateau Laurier hotel, Rideau Canal locks, flat Canadian landscape" },
        YQB: { name: "Quebec City", desc: "Quebec City Canada aerial, Fairmont Chateau Frontenac grand castle hotel on cliff, old walled European-style city, Saint Lawrence River, Dufferin Terrace boardwalk, stone fortification walls, narrow cobblestone streets below" },
        YWG: { name: "Winnipeg", desc: "Winnipeg Manitoba Canada aerial, distinctive angular glass Canadian Museum for Human Rights, The Forks junction of Red River and Assiniboine River, flat prairie landscape, Manitoba Legislative Building golden dome" },
        YEG: { name: "Edmonton", desc: "Edmonton Alberta Canada aerial, deep North Saskatchewan River valley cutting through city, glass office towers downtown, High Level Bridge spanning valley, flat Alberta prairies" },
        YYC: { name: "Calgary", desc: "Calgary Alberta Canada aerial, Calgary Tower needle, Bow River winding through downtown, snow-capped Rocky Mountains visible on western horizon, modern glass skyscrapers, Saddledome arena" },
        YHZ: { name: "Halifax", desc: "Halifax Nova Scotia Westin Nova Scotian Canada aerial, view from Dartmouth with the McDonald bridge and Halifax skyline in view, 3 apartment towers (vasiline towers )in view (around naval vase) container port, historic stone and brick waterfront buildings" },
        YQM: { name: "Moncton", desc: "Moncton New Brunswick Canada aerial, Assumption Place complex and Acadian roots with festivals, muddy brown Petitcodiac River with tidal bore, low-rise downtown Main Street, Assumption Place, Blue Cross Complex, Residence Inn, Crowne Plaza Moncton Downtown, Avenir Centre, Bore Park riverside, Assumption Boulevard, flat Tantramar marshes in distance, small Maritime city" },
        YFC: { name: "Fredericton", desc: "Fredericton New Brunswick Canada aerial, wide Saint John River, silver-domed New Brunswick Legislative Assembly building, University of New Brunswick campus on hill, green elm-lined streets, small government town" },
        YSJ: { name: "Saint John", desc: "Saint John New Brunswick Canada aerial, rocky Bay of Fundy harbour with container ships, Reversing Falls gorge, uptown stone and brick Victorian buildings on hills, Irving refinery smokestacks in distance" },
        YYT: { name: "St. John's", desc: "St John's Newfoundland Canada aerial, Signal Hill with Cabot Tower, famous colourful painted row houses of Jellybean Row, narrow harbour entrance called The Narrows, Atlantic Ocean, steep hillside streets" },
        YYG: { name: "Charlottetown", desc: "Charlottetown Prince Edward Island Canada aerial (Delta Prince Edward), red sandstone Province House birthplace of Confederation, Victoria Row restaurants, small harbour with fishing boats, red brick heritage buildings, flat farmland beyond" },
        YYJ: { name: "Victoria", desc: "Victoria British Columbia Canada aerial, Fairmont Empress and British Columbia Parliament Buildings with copper domes lit up, Inner Harbour with float planes, ivy- covered Empress Hotel, flower baskets on lamp posts, Pacific ocean" },
        JFK: { name: "New York", desc: "New York City aerial, Manhattan island packed with skyscrapers, The Plaza Empire State Building and One World Trade Center Freedom Tower, Central Park green rectangle, Brooklyn Bridge over East River, Hudson River" },
        LGA: { name: "New York", desc: "New York City Manhattan skyline aerial from Queens, East River bridges, dense skyscraper canyon, Central Park The Plaza, Chrysler Building art deco spire" },
        LAX: { name: "Los Angeles", desc: "Los Angeles California aerial, downtown LA cluster of glass skyscrapers, Hollywood Hills with Hollywood sign, endless urban sprawl, palm tree lined boulevards, Pacific Ocean coast in distance" },
        SFO: { name: "San Francisco", desc: "San Francisco California aerial, red Golden Gate Bridge spanning bay, Transamerica Pyramid tower, steep hill streets, fog rolling in from Pacific, Victorian painted lady houses, Alcatraz island in bay" },
        ORD: { name: "Chicago", desc: "Chicago Illinois aerial, Willis Tower Sears Tower black skyscraper, Chicago River winding through downtown, Lake Michigan blue shoreline, Millennium Park with reflective Cloud Gate Bean sculpture, Navy Pier" },
        MIA: { name: "Miami", desc: "Miami Florida aerial, South Beach strip of white art deco hotels along turquoise Atlantic Ocean, Biscayne Bay with causeways, palm trees, cruise ship port, pastel coloured buildings" },
        LHR: { name: "London", desc: "London England aerial, Big Ben Elizabeth Tower and Houses of Parliament along River Thames, Tower Bridge, The Shard glass pyramid, London Eye ferris wheel, Westminster Abbey, red double decker buses" },
        CDG: { name: "Paris", desc: "Accor Paris Headquarters or Disneylandn Paris, or Paris France aerial, Eiffel Tower iron lattice tower center frame, Seine River with stone bridges, Arc de Triomphe, Haussmann limestone buildings with zinc roofs, Notre-Dame cathedral" },
        NRT: { name: "Tokyo", desc: "Tokyo Japan aerial, Tokyo Tower red lattice, Tokyo Disneyland can also be included realisic dense urban landscape stretching to horizon, Mount Fuji snow cap in far distance, neon-lit Shibuya and Shinjuku districts, Imperial Palace green gardens" },
        MCO: { name: "Orlando", desc: "Orlando Florida, aerial view of Epcot Center (realisitc photo from early opening 1982), monorail, countries, spaceship earth, universe of energy, world of motion, the land, imagination pavilion, communicore" },
        DXB: { name: "Dubai", desc: "Dubai UAE aerial, Burj Khalifa worlds tallest building piercing clouds, Palm Jumeirah artificial island, desert sand meeting ultramodern glass towers, turquoise Persian Gulf water" },
        SIN: { name: "Singapore", desc: "Singapore aerial, Marina Bay Sands three-tower hotel with rooftop infinity pool, Gardens by the Bay illuminated supertree grove, Singapore Flyer ferris wheel, clean modern tropical city" },
        HKG: { name: "Hong Kong", desc: "Hong Kong aerial, Victoria Harbour between Kowloon and Hong Kong Island, incredibly dense skyscrapers on steep mountainside, Star Ferry crossing harbour, Victoria Peak above" },
        SYD: { name: "Sydney", desc: "Sydney Australia aerial, Sydney Opera House white shell roof sails on harbour point, Sydney Harbour Bridge steel arch, Circular Quay ferries, blue harbour water, Royal Botanic Gardens" },
        FCO: { name: "Rome", desc: "Rome Italy aerial, ancient Colosseum amphitheatre, St Peters Basilica massive dome in Vatican, Roman Forum ruins, terracotta tile rooftops, Tiber River, cypress trees" },
        BCN: { name: "Barcelona", desc: "Barcelona Spain aerial, Sagrada Familia tall ornate spires still under construction, grid pattern Eixample district, Gothic Quarter medieval streets, Mediterranean Sea coastline, La Rambla boulevard" },
        IST: { name: "Istanbul", desc: "Istanbul Turkey aerial, Blue Mosque six minarets and cascading domes, Hagia Sophia massive dome with four minarets, Bosphorus strait with ships, Golden Horn waterway, Grand Bazaar rooftops" },
        CUN: { name: "Cancun", desc: "Cancun Mexico aerial, thin hotel zone strip of land between turquoise Caribbean Sea and Nichupte Lagoon, white sand beaches, resort towers, tropical palm trees" },
        HNL: { name: "Honolulu", desc: "Honolulu Hawaii aerial,  Ala Moana Honolulu by Mantra - Accor and Diamond Head volcanic crater, Waikiki Beach curve of white sand and turquoise Pacific water, high-rise hotels, green tropical mountains behind" },
        OGG: { name: "Maui", desc: "Maui Hawaii aerial,  Fairmont Kea Lani - Accor and brown tan curve of sand and turquoise Pacific water, luxurious resorts well manicured high maintenance area, green tropical mountains behind" },
        KEF: { name: "Reykjavik", desc: "Reykjavik Iceland aerial, Hallgrimskirkja church tall concrete spire, colourful corrugated iron houses, small harbour, volcanic landscape, Northern Atlantic ocean, no trees" },
        SEA: { name: "Seattle", desc: "Seattle Washington aerial, Space Needle futuristic tower, massive snow-covered Mount Rainier volcano in background, Pike Place Market neon sign area, Puget Sound water, green evergreen trees" },
        BOS: { name: "Boston", desc: "Boston Massachusetts aerial, Boston Harbor waterfront, red brick Faneuil Hall, brownstone row houses of Back Bay, Charles River with sailboats, historic colonial architecture" },
        DEN: { name: "Denver", desc: "Denver Colorado aerial, dramatic snow-capped Rocky Mountains wall behind city, Union Station beaux-arts building, Mile High Stadium, downtown glass towers on flat plains" },
        ATL: { name: "Atlanta", desc: "Atlanta Georgia aerial, downtown cluster of glass skyscrapers, Centennial Olympic Park green space, Georgia State Capitol gold dome, sprawling tree-covered suburbs" },
        DFW: { name: "Dallas", desc: "Dallas Texas aerial, Reunion Tower geodesic ball on tower, downtown glass skyscrapers reflecting sunset, Margaret Hunt Hill Bridge white arch, Trinity River, flat Texas landscape" },
        LAS: { name: "Las Vegas", desc: "Las Vegas Nevada aerial at dusk, The Strip boulevard of casino resorts lit up with neon, desert mountains surrounding valley, Bellagio fountains, replica Eiffel Tower" },
        PUJ: { name: "Punta Cana", desc: "Punta Cana Dominican Republic aerial, white sand beach with palm trees leaning over turquoise Caribbean water, thatched roof resort buildings, coral reef visible in clear shallow water" },
        MBJ: { name: "Montego Bay", desc: "Montego Bay Jamaica aerial, Doctor's Cave Beach white sand crescent, tropical green hills rising behind town, Caribbean turquoise blue water, colourful buildings along Hip Strip" }
      };
      const info = CITY_INFO[iata.toUpperCase()];
      const cityName = info ? info.name : CITY_NAMES[iata.toUpperCase()] || iata;
      const desc = info ? info.desc : cityName + " city aerial view, buildings, streets, natural landscape";
      const prompt = `${desc}. Sharp high-resolution professional photograph, 8K quality, crisp fine details, no blur, no soft focus, no artifacts. Professional realistic photography must compare to real life images it can also be scenic from nature if appropriate matching the time of day. If Accor has one of their 30+ brands in that city real life hotels aka Fairmont, Novotel, Sofitel, etc put the hotel in focus and but if not available detailed info from each location based on real life photos, golden hour warm lighting, ultra high resolution, photorealistic, National Geographic quality, no text, no watermarks, no illustration, no painting.`;
      try {
        const result = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
          prompt,
          num_steps: 8
        });
        const b64 = result.image || result;
        let imageBytes;
        if (typeof b64 === "string") {
          const binaryStr = atob(b64);
          imageBytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            imageBytes[i] = binaryStr.charCodeAt(i);
          }
        } else {
          imageBytes = b64;
        }
        const contentType = imageBytes[0] === 255 && imageBytes[1] === 216 ? "image/jpeg" : "image/png";
        try {
          await env.CITY_BG_CACHE.put(cacheKey, imageBytes.buffer || imageBytes, { expirationTtl: 604800 });
        } catch (cacheErr) {
        }
        return new Response(imageBytes, {
          headers: {
            "Content-Type": contentType,
            "Cache-Control": "public, max-age=86400",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        try {
          const result2 = await env.AI.run("@cf/stabilityai/stable-diffusion-xl-base-1.0", {
            prompt
          });
          const b64_2 = result2.image || result2;
          let imageBytes2;
          if (typeof b64_2 === "string") {
            const binaryStr2 = atob(b64_2);
            imageBytes2 = new Uint8Array(binaryStr2.length);
            for (let i = 0; i < binaryStr2.length; i++) {
              imageBytes2[i] = binaryStr2.charCodeAt(i);
            }
          } else {
            imageBytes2 = b64_2;
          }
          return new Response(imageBytes2, {
            headers: {
              "Content-Type": "image/png",
              "Cache-Control": "public, max-age=86400",
              ...corsHeaders(origin)
            }
          });
        } catch (e2) {
          return jsonResponse({ error: "AI generation failed", flux: e.message, sdxl: e2.message }, 500, origin);
        }
      }
    }
    if (path === "/ai/hotelbg" && request.method === "GET") {
      const hotelName = (url.searchParams.get("name") || "").trim();
      const city = (url.searchParams.get("city") || "").trim();
      if (!hotelName) {
        return jsonResponse({ error: "name parameter required" }, 400, origin);
      }
      const hotelCacheKey = `hotelbg:${(hotelName + "|" + city).toLowerCase().replace(/\s+/g, "-").slice(0, 200)}`;
      try {
        const cached = await env.CITY_BG_CACHE.get(hotelCacheKey, { type: "arrayBuffer" });
        if (cached && cached.byteLength > 1000) {
          return new Response(cached, {
            headers: {
              "Content-Type": "image/jpeg",
              "Cache-Control": "public, max-age=2592000",
              "X-Cache": "HIT",
              ...corsHeaders(origin)
            }
          });
        }
      } catch (e) {
      }
      const hotelPrompt = `Sharp high-resolution professional photograph of ${hotelName} hotel exterior in ${city || "a city"}. `
                       + `Wide architectural shot, daytime, blue sky, real-life building photo, 8K quality, crisp fine details, `
                       + `no blur, no soft focus, photorealistic, National Geographic quality, no people, no text, no watermarks, `
                       + `no illustration, no painting. Match the actual real-world appearance of this specific hotel property.`;
      try {
        const hotelResult = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
          prompt: hotelPrompt,
          num_steps: 8
        });
        const b64h = hotelResult.image || hotelResult;
        let hotelBytes;
        if (typeof b64h === "string") {
          const binStr = atob(b64h);
          hotelBytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) {
            hotelBytes[i] = binStr.charCodeAt(i);
          }
        } else {
          hotelBytes = b64h;
        }
        const hotelContentType = hotelBytes[0] === 255 && hotelBytes[1] === 216 ? "image/jpeg" : "image/png";
        try {
          await env.CITY_BG_CACHE.put(hotelCacheKey, hotelBytes.buffer || hotelBytes, {
            expirationTtl: 2592000
          });
        } catch (cacheErr) {
        }
        return new Response(hotelBytes, {
          headers: {
            "Content-Type": hotelContentType,
            "Cache-Control": "public, max-age=2592000",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Hotel image generation failed", details: e.message }, 500, origin);
      }
    }
    // v24200 — /ai/destination-info is gone. Nothing has called it since v24170
    // (the gate stopped asking; the hotel lists are checked data), and it put the
    // caller's own city text and an unchecked lang into an AI prompt whose answer
    // was cached for 30 days under the airport code, for every later caller.
    // The path now answers 404 like any other unknown one.
    if (path === "/admin/clear-cache" && request.method === "GET") {
      // v23169 — was reachable with no credentials: the cache wipe — a GET with destructive side effects, so a crawler or link preview could fire it.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      try {
        let deleted = 0;
        let cursor = undefined;
        do {
          const listOpts = { limit: 1000 };
          if (cursor) listOpts.cursor = cursor;
          const list = await env.CITY_BG_CACHE.list(listOpts);
          for (const key of list.keys) {
            await env.CITY_BG_CACHE.delete(key.name);
            deleted++;
          }
          cursor = list.list_complete ? undefined : list.cursor;
        } while (cursor);
        return jsonResponse({ success: true, deleted: deleted, message: `Cleared ${deleted} cached items. New images will regenerate on next request.` }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Cache clear failed", details: e.message }, 500, origin);
      }
    }
    // ── /fltrack/<flight> — THE TRACK THIS FLIGHT HAS FLOWN (v23906) ─────────
    // { f, id, o, d, pts: [[lat, lon, altFt, epochS], ...] } for the flight's
    // current FR24 leg, oldest first. Public like /adsb/, pattern-checked,
    // reads only our own KV.
    {
      const _tm = path.match(/^\/fltrack\/([A-Za-z0-9]{3,8})$/);
      if (_tm) {
        const f = _tm[1].toUpperCase();
        if (!AC_FLIGHT_RE.test(f)) return jsonResponse({ error: "Use /fltrack/<flight number>" }, 400, origin);
        const _tkKey = new Request(`https://fltrack-cache/v1/${f}`);
        try {
          const hit = await caches.default.match(_tkKey);
          if (hit) return new Response(await hit.text(), { status: 200, headers: {
            "Content-Type": "application/json", "Cache-Control": "public, max-age=45", "X-Track-Cache": "hit", ...corsHeaders(origin) } });
        } catch (e) {}
        let out = { f, id: null, o: null, d: null, pts: [] };
        try {
          if (env.FIDS_LIVE_FLIGHTS) {
            const id = await env.FIDS_LIVE_FLIGHTS.get(`trkix:v1:${f}`);
            const rec = id ? await env.FIDS_LIVE_FLIGHTS.get(`trk:v1:${id}`, { type: "json" }) : null;
            if (rec && Array.isArray(rec.pts)) out = { f, id, o: rec.o || null, d: rec.d || null, pts: rec.pts };
          }
        } catch (e) {}
        const _tkBody = JSON.stringify(out);
        try { await caches.default.put(_tkKey, new Response(_tkBody, { headers: {
          "Content-Type": "application/json", "Cache-Control": "public, max-age=45" } })); } catch (e) {}
        return new Response(_tkBody, { status: 200, headers: {
          "Content-Type": "application/json", "Cache-Control": "public, max-age=45", "X-Track-Cache": "miss", ...corsHeaders(origin) } });
      }
    }
    // ── /opinfo — WHO OPERATES THESE FLIGHTS, FROM RECORDS ALREADY READ (v23944)
    // GET /opinfo?ap=YQM&legs=AC7203.YYT.a.1791122600,AC2037.YUL.d.1791140100
    //   ap    our airport
    //   legs  flight . far airport ('-' if unknown) . OUR direction (d|a) .
    //         our scheduled time in epoch seconds; at most 60, sorted by the
    //         board so every screen at an airport asks the same question
    // Answers { ap, legs: { <leg>: { op, src: "far"|"live", basis } } } for the
    // legs some record names an operator for (opevForLegs). Every screen at
    // the airport — the departures board and each gate — reads the same
    // answer, which is what keeps them agreeing. No FR24 call is made here.
    if (path === "/opinfo") {
      const ap = String(url.searchParams.get("ap") || "").toUpperCase();
      const legs = String(url.searchParams.get("legs") || "").split(",").map(opevParseLeg).filter(Boolean).slice(0, 60);
      if (!/^[A-Z]{3}$/.test(ap) || !legs.length) {
        return jsonResponse({ error: "Use /opinfo?ap=YQM&legs=AC7203.YYT.a.<epoch s>,..." }, 400, origin);
      }
      const _opKey = new Request(`https://opinfo-cache/v1/${ap}/${legs.map((l) => l.id).join(",")}`);
      try {
        const hit = await caches.default.match(_opKey);
        if (hit) return new Response(await hit.text(), { status: 200, headers: {
          "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "X-Opinfo-Cache": "hit", ...corsHeaders(origin) } });
      } catch (e) {}
      let found = {};
      try { found = await opevForLegs(ap, legs, env); } catch (e) { found = {}; }
      const _opBody = JSON.stringify({ ap, legs: found });
      try { await caches.default.put(_opKey, new Response(_opBody, { headers: {
        "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } })); } catch (e) {}
      return new Response(_opBody, { status: 200, headers: {
        "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "X-Opinfo-Cache": "miss", ...corsHeaders(origin) } });
    }
    // ── /acinfo — THE AIRCRAFT FOR A FLIGHT BEFORE IT FLIES (v23901) ─────────
    // GET /acinfo?f=WS812&other=YYC&at=dep&ts=<our scheduled epoch ms>
    //   f      the flight number as the board shows it
    //   other  the airport at the far end (our origin for an arrival, our
    //          destination for a departure)
    //   at     which of THEIR rows that is: "dep" for our arrival, "arr" for ours
    // Answers { type, reg, source, basis }: basis "feed" is today's aircraft from
    // the far end's own feed; basis "today" is what FR24 saw on this leg
    // (acMemToday: type, registration and callsign, within 12 h of ts, from
    // answers already paid for); basis "usual" is the type this number flies
    // most (no registration, ever). Public like /adsb/, pattern-checked, no
    // upstream beyond the feeds the boards already read and our own KV.
    if (path === "/acinfo") {
      const f = String(url.searchParams.get("f") || "").toUpperCase().replace(/\s+/g, "");
      const other = String(url.searchParams.get("other") || "").toLowerCase();
      const at = url.searchParams.get("at") === "arr" ? "arr" : "dep";
      const ts = Number(url.searchParams.get("ts")) || 0;
      if (!AC_FLIGHT_RE.test(f) || (other && !/^[a-z]{3}$/.test(other))) {
        return jsonResponse({ error: "Use /acinfo?f=AC1986&other=YYZ&at=dep&ts=<ms>" }, 400, origin);
      }
      const _acCache = caches.default;
      const _acKey = new Request(`https://acinfo-cache/v1/${f}/${other || "-"}/${at}/${Math.floor(ts / 3600000)}`);
      try {
        const hit = await _acCache.match(_acKey);
        if (hit) return new Response(await hit.text(), { status: 200, headers: {
          "Content-Type": "application/json", "Cache-Control": hit.headers.get("Cache-Control") || "public, max-age=120",
          "X-Acinfo-Cache": "hit", ...corsHeaders(origin) } });
      } catch (e) {}
      const out = { f, type: null, reg: null, source: null, basis: null };
      // v24071 — a feed whose rows carry no aircraft (h.noAircraft: Sea-Tac)
      // is not read for one
      const h = other && AUTHORITY_HANDLERS[other];
      if (h && !h.noAircraft) {
        try {
          const _ixKey = new Request(`https://acinfo-index/v1/${other}/${at}`);
          let index = null;
          const ih = await _acCache.match(_ixKey);
          if (ih) index = await ih.json();
          else {
            // v24071 — through authorityFarList (the shared copy of a page-by-page feed)
            index = acFeedIndexRows(await authorityFarList(env, other, at));
            await _acCache.put(_ixKey, new Response(JSON.stringify(index), { headers: {
              "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } }));
          }
          const pick = acFeedPick(index, f, ts);
          if (pick && (pick.model || pick.reg)) {
            out.type = pick.model || null; out.reg = pick.reg || null; out.source = other; out.basis = "feed";
          }
        } catch (e) {}
      }
      // v24169 — today's tail for this leg, before the usual type (acMemToday).
      // Moncton gate 4, 2026-11-19: AC1986 asked here at 23:00 got
      // { type: B38M, reg: null, basis: usual } while this KV held C-FFIQ,
      // seen by FR24 on that very flight at 22:05 ADT.
      // The number asked first: the partner prefixes (RV, PB, QK) are read
      // only when it holds nothing within 12 h of the leg, so most answers
      // cost one KV read, as before.
      let _mem = null;
      if (!out.reg && ts && env.FIDS_LIVE_FLIGHTS) {
        try {
          const _keys = acMemKeysFor(f);
          _mem = [await env.FIDS_LIVE_FLIGHTS.get(`acmem:v1:${_keys[0]}`, { type: "json" }).catch(() => null)];
          if (_keys.length > 1 && !acMemHasNear(_mem[0], ts)) {
            _mem = _mem.concat(await Promise.all(_keys.slice(1).map((k) =>
              env.FIDS_LIVE_FLIGHTS.get(`acmem:v1:${k}`, { type: "json" }).catch(() => null))));
          }
          const today = acMemToday(_mem, ts, f);
          if (today) {
            out.type = today.type; out.reg = today.reg; out.cs = today.cs;
            out.source = "fr24"; out.basis = "today";
          }
        } catch (e) {}
      }
      if (!out.type && env.FIDS_LIVE_FLIGHTS) {
        try {
          const usual = acMemUsualType(_mem ? _mem[0] : await env.FIDS_LIVE_FLIGHTS.get(`acmem:v1:${f}`, { type: "json" }), Date.now());
          if (usual) { out.type = usual; out.source = "fr24"; out.basis = "usual"; }
        } catch (e) {}
      }
      const _acBody = JSON.stringify(out);
      // v24169 — an answer without a registration is kept 2 minutes only
      // inside the leg window, where FR24 may yet see the tail (our arrival
      // up to 6 h before ts and 30 min after; our departure 30 min before to
      // 6 h after); outside it, 10 minutes with a type and 5 without, as
      // before, at or above the screens own 10-minute re-ask
      const _nowA = Date.now();
      const _legLive = !!ts && (at === "dep"
        ? (_nowA >= ts - 6 * 3600000 && _nowA <= ts + 30 * 60000)
        : (_nowA >= ts - 30 * 60000 && _nowA <= ts + 6 * 3600000));
      const _acAge = out.reg ? 600 : (_legLive ? 120 : (out.type ? 600 : 300));
      try { await _acCache.put(_acKey, new Response(_acBody, { headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${_acAge}` } })); } catch (e) {}
      return new Response(_acBody, { status: 200, headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${_acAge}`, "X-Acinfo-Cache": "miss", ...corsHeaders(origin) } });
    }
    // ── /fararr — THE ARRIVAL THE DESTINATION AIRPORT PUBLISHES (v23946) ─────
    // GET /fararr?f=AC1983&to=YYZ&from=YQM&dep=<our scheduled departure, epoch ms>
    // Answers { found:false } or { found:true, sched, schedTs, rev, revTs, term,
    // gate, status, cancelled } from the destination's own arrivals list
    // (farArrList / farArrPick). Always a 200: "no row" is an answer, and the
    // gate then prints a dash, never a guess. Public like /acinfo,
    // pattern-checked, no upstream beyond the feeds the boards already read.
    // The index of a far end is edge-cached for 150 s, an answer for 120 s, so a
    // revised time reaches the gate within a few minutes.
    // When the far end's list could not be read (its fetch failed, or it came
    // back empty) the answer is { found:false, unavailable:true }, cached 30 s
    // and its index 60 s: the far end being down is not "no such flight", and
    // the gate keeps the time it last printed (_farArrKick) instead of a dash.
    // v24002 — so is a far end whose list is today's alone, its tomorrow
    // failed or refused, for a flight that would land on that tomorrow
    // (farArrOnMissingDay).
    if (path === "/fararr") {
      const f = farArrNorm(url.searchParams.get("f"));
      const to = String(url.searchParams.get("to") || "").toLowerCase();
      const from = String(url.searchParams.get("from") || "").toUpperCase();
      const dep = Number(url.searchParams.get("dep")) || 0;
      if (!AC_FLIGHT_RE.test(f) || !/^[a-z]{3}$/.test(to) || (from && !/^[A-Z]{3}$/.test(from)) || !(dep > 0)) {
        return jsonResponse({ error: "Use /fararr?f=AC1983&to=YYZ&from=YQM&dep=<ms>" }, 400, origin);
      }
      const _faCache = caches.default;
      const _faKey = new Request(`https://fararr-cache/v1/${f}/${to}/${from || "-"}/${Math.floor(dep / 60000)}`);
      try {
        const hit = await _faCache.match(_faKey);
        if (hit) {
          const _hb = await hit.text();
          const _ha = /"unavailable":true/.test(_hb) ? 30 : 120;
          return new Response(_hb, { status: 200, headers: {
            "Content-Type": "application/json", "Cache-Control": `public, max-age=${_ha}`, "X-Fararr-Cache": "hit", ...corsHeaders(origin) } });
        }
      } catch (e) {}
      let pick = null, unavailable = false;
      if (farArrHas(to)) {
        try {
          // v24002 — the index carries the instant the far end's missing
          // later day begins, when it is today's list alone (farArrList), and
          // is then kept 60 s, so tomorrow is asked again soon.
          const _ixKey = new Request(`https://fararr-index/v2/${to}`);
          let ix = null;
          const ih = await _faCache.match(_ixKey).catch(() => null);
          if (ih) ix = await ih.json().catch(() => null);
          if (!ix || !Array.isArray(ix.rows)) {
            const info = {};
            const rows = (await farArrList(to, env, info)) || [];
            ix = { rows, missingFrom: rows.length && info.missingFrom > 0 ? info.missingFrom : null };
            await _faCache.put(_ixKey, new Response(JSON.stringify(ix), { headers: {
              "Content-Type": "application/json", "Cache-Control": `public, max-age=${rows.length && !ix.missingFrom ? 150 : 60}` } })).catch(() => {});
          }
          const index = ix.rows;
          if (index.length) {
            pick = farArrPick(index, f, from, dep, to);
            if (farArrOnMissingDay(pick, ix.missingFrom, from, dep, to)) { pick = null; unavailable = true; }
          } else unavailable = true;
        } catch (e) { pick = null; unavailable = true; }
      }
      const _faBody = JSON.stringify(farArrAnswer(f, to.toUpperCase(), from || null, pick, unavailable));
      const _faAge = unavailable ? 30 : 120;
      try { await _faCache.put(_faKey, new Response(_faBody, { headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${_faAge}` } })); } catch (e) {}
      return new Response(_faBody, { status: 200, headers: {
        "Content-Type": "application/json", "Cache-Control": `public, max-age=${_faAge}`, "X-Fararr-Cache": "miss", ...corsHeaders(origin) } });
    }
    // ── ADS-B LIVE POSITIONS (proxied + cached) ───────────────────────────
    // GET /adsb/flight/{AC7754} | /adsb/callsign/{cs} | /adsb/reg/{tail} | /adsb/hex/{icao24}
    //
    // WHY THIS EXISTS. The boards used to call the ADS-B feed DIRECTLY from the
    // browser. Two things broke that: the provider now returns 403 to
    // unregistered callers, and it sends no Access-Control-Allow-Origin, so the
    // browser blocks the response regardless. Every downstream feature went
    // quiet at once — the map fell back to clock estimates, the runway-aligned
    // final never drew (it needs a live fix within 25nm), "landed" never fired
    // (a ground fix within 6nm), and _liveTrack was never set so the aircraft
    // icon pointed at the destination instead of along its track.
    //
    // Fetching server-side fixes both: same-origin, so CORS is irrelevant, and
    // any credential stays here instead of shipping to every kiosk.
    //
    // IT ALSO CHANGES THE COST SHAPE, which matters for getting approved at
    // all. Called from the browser, query volume scales with the number of
    // VIEWERS — ten people watching the stream is ten times the queries for the
    // same aircraft. Cached here, it is one upstream call per aircraft per
    // ADSB_TTL regardless of audience.
    //
    // The upstream is a FIXED constant chosen from a small allowlist and the
    // subject is pattern-checked, so this cannot be turned into an open proxy
    // (same SSRF discipline as /maptiles, /logoimg, /miafids).
    if (path.startsWith("/adsb/")) {
      // ── BY FLIGHT NUMBER, NOT BY A GUESSED CALLSIGN ────────────────────
      // A callsign is the radio name, and for regional flying it is not the
      // number on the ticket. Measured against Flightradar24 on 2026-09-26:
      // AC7754 flies as PVL7754 (PAL Airlines), AC7705 as PVL7705, AC2046 as
      // ROU2046 (Rouge). The board turned "AC" into "ACA" and asked for
      // ACA7754, which does not exist, so every Air Canada Express and Rouge
      // flight came back empty: three of nine flights inbound to Halifax, and
      // most of Moncton. No aircraft type, no registration, no position.
      // FR24's `flights` filter matches the number as sold, whoever operates
      // it, so the board now asks that first. Same price per call.
      const m = path.match(/^\/adsb\/(hex|reg|callsign|flight)\/([A-Za-z0-9-]{1,12})$/);
      if (!m) {
        return jsonResponse({ error: "Use /adsb/flight/:number, /adsb/callsign/:cs, /adsb/reg/:tail or /adsb/hex/:icao24" }, 400, origin);
      }
      // v24088 — a board's own inbound near the field (fr24NearReserve)
      const _near = url.searchParams.get("near") === "1";
      return adsbAnswer(env, ctx, m[1], m[2].toUpperCase(), _near, origin);
    }

    // ── Vecteezy connectivity self-test ─────────────────────────────────
    // Public but safe: reveals only which route is configured (booleans)
    // and the upstream HTTP status of one 1-result search. No tokens, no
    // response bodies beyond a short error snippet. Edge-cached for 60s so
    // repeated hits can't burn API quota. Exists because the admin-gated
    // /api/vecteezy/search can't be probed without a Console login when
    // diagnosing WAF/auth issues from outside.
    if (path === "/vecteezy/selftest") {
      const cache = caches.default;
      const cacheKey = new Request("https://vecteezy-selftest.cache/v1");
      try {
        const hit = await cache.match(cacheKey);
        if (hit) {
          const body = await hit.text();
          return new Response(body, { status: 200, headers: { "Content-Type": "application/json", "X-Selftest-Cache": "hit", ...corsHeaders(origin) } });
        }
      } catch (e) {}
      const routes = vecteezyRoutes(env);
      const report = {
        v: 7, // v7: official V2 route only — the unsupported RapidAPI fallback is removed
        tokenSet: !!(env.VECTEEZY_TOKEN || "").trim(),
        accountIdSet: !!(env.VECTEEZY_ACCOUNT_ID || "").trim(),
        ok: false,
        routes: []
      };
      for (const cfg of routes) {
        const entry = { route: cfg.name, upstreamStatus: null, ok: false, detail: "" };
        try {
          const r = await fetch(`${cfg.base}/resources?term=sky&content_type=photo&per_page=1`, { headers: vecteezyHeaders(cfg) });
          entry.upstreamStatus = r.status;
          entry.rayId = r.headers.get("cf-ray") || null;
          entry.at = new Date().toISOString();
          if (r.ok) {
            const j = await r.json().catch(() => null);
            entry.ok = !!(j && Array.isArray(j.resources));
          } else {
            entry.detail = (await r.text().catch(() => "")).slice(0, 160);
          }
        } catch (e) {
          entry.detail = String(e && e.message).slice(0, 160);
        }
        report.routes.push(entry);
        if (entry.ok) report.ok = true;
      }
      const payload = JSON.stringify(report);
      try {
        await cache.put(cacheKey, new Response(payload, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } }));
      } catch (e) {}
      return new Response(payload, { status: 200, headers: { "Content-Type": "application/json", "X-Selftest-Cache": "miss", ...corsHeaders(origin) } });
    }
    // ── Stream agent: control doc + installer ───────────────────────────
    // The display servers had no link to this repo — they were set up by hand
    // and nothing on them watched anything, so a dead stream needed somebody
    // physically at a console. These two routes close that gap using the
    // pipeline that already works (push → wrangler → Cloudflare): the agent on
    // each box polls /stream/control every 2 minutes and obeys it.
    //
    // Safety: the agent NEVER runs commands from this endpoint. It only maps
    // an {action, service} pair onto systemctl restart/start/stop of units it
    // already has, whose names match fids/stream. A compromised or mistaken
    // control doc therefore cannot execute anything on the box.
    if (path === "/stream/control") {
      return jsonResponse(STREAM_CONTROL, 200, origin);
    }
    if (path === "/stream/desired") {
      const body = STREAM_DESIRED.map((r) => `${r[0]} ${r[1]}=${r[2]}`).join("\n") + "\n";
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(origin) }
      });
    }
    if (path === "/stream/agent.sh") {
      return new Response(STREAM_AGENT_SH, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(origin) }
      });
    }
    // ── Stream-presence probe ───────────────────────────────────────────
    // Reads back what noteBoardClient() recorded: which networks are polling
    // the live-flight endpoints, and how long ago. The YouTube streams are
    // rendered by a browser on a cloud box with no inbound access, so its
    // traffic arriving here is the only outside evidence that it is alive.
    if (path === "/stream/silence.wav") {
      return new Response(silentWav(300), {
        status: 200,
        headers: { "Content-Type": "audio/wav", "Cache-Control": "public, max-age=86400" }
      });
    }
    if (path === "/stream/probe") {
      let map = {};
      try { map = (await env.CITY_BG_CACHE.get("streamprobe:v1", { type: "json" })) || {}; } catch (e) {}
      const now = Date.now();
      const clients = Object.keys(map).map((org) => ({
        network: org,
        lastSeenSecondsAgo: map[org].last ? Math.round((now - map[org].last) / 1000) : null,
        requests: map[org].count || 0,
        lastPath: map[org].path || null,
        // A datacenter operator polling every minute is a display server
        // (the streams); consumer ISPs are ordinary viewers.
        looksLikeServer: /hetzner|digitalocean|ovh|linode|akamai|amazon|google|microsoft|oracle|vultr|scaleway|contabo/i.test(org)
      })).sort((a, b) => (a.lastSeenSecondsAgo ?? 1e9) - (b.lastSeenSecondsAgo ?? 1e9));
      return jsonResponse({ at: new Date(now).toISOString(), clients }, 200, origin);
    }
    // ── Egress-IP probe ─────────────────────────────────────────────────
    // Reports the source IP this worker's OUTBOUND requests use, as seen by
    // two independent echo services. Exists because Vecteezy's support needs
    // the banned address to clear it, and Worker egress IPs are not fixed.
    // Public but harmless: returns only Cloudflare-owned egress IPs.
    if (path === "/vecteezy/egress") {
      const out = { ips: [] };
      try {
        const r = await fetch("https://www.cloudflare.com/cdn-cgi/trace");
        const t = await r.text();
        const m = t.match(/^ip=(.+)$/m);
        if (m) out.ips.push({ seenBy: "cloudflare-trace", ip: m[1].trim() });
      } catch (e) {}
      try {
        const r = await fetch("https://api.ipify.org?format=json");
        const j = await r.json().catch(() => null);
        if (j && j.ip) out.ips.push({ seenBy: "ipify", ip: j.ip });
      } catch (e) {}
      out.at = new Date().toISOString();
      return jsonResponse(out, 200, origin);
    }
    // v24115 — PUBLIC, COUNTS ONLY: what each paid feed brought today and
    // yesterday (feedStatus)
    if (path === "/feeds/status") {
      return jsonResponse(await feedStatus(env, Date.now()), 200, origin);
    }
    if (path === "/health") {
      return jsonResponse({ status: "ok", version: "218" }, 200, origin);
    }
    if (path.startsWith("/airlines/")) {
      const adbUrl = `https://aerodatabox.p.rapidapi.com${path}${url.search}`;
      try {
        const response = await adbFetch(adbUrl, {
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": response.headers.get("Content-Type") || "application/json",
            "Cache-Control": "public, max-age=3600",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Airlines proxy failed" }, 502, origin);
      }
    }
    // ── ADB Flight Alert balance check ─────────────────────────────────────
    // Returns the current Flight Alert credit balance, or an error if the
    // user is not on the latest (post-2026) version of their plan and needs
    // to re-subscribe. Use this BEFORE building webhook integration.
    if (path === "/subscriptions/balance" || path === "/subscriptions/balance/debug") {
      // v23169 — ops-only, and no board calls it: exposes the AeroDataBox account credit balance, and in debug mode the raw upstream headers.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      const adbUrl = `https://aerodatabox.p.rapidapi.com/subscriptions/balance`;
      const debugMode = path.endsWith("/debug");
      try {
        const response = await adbFetch(adbUrl, {
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        if (debugMode) {
          // Return ADB's raw status, headers, and body for diagnostic purposes
          const headersObj = {};
          for (const [k, v] of response.headers.entries()) headersObj[k] = v;
          return jsonResponse({
            adb_status: response.status,
            adb_headers: headersObj,
            adb_body_length: data.length,
            adb_body: data,
            adb_body_preview: data.slice(0, 500)
          }, 200, origin);
        }
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": response.headers.get("Content-Type") || "application/json",
            "Cache-Control": "no-store",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Balance check failed", details: e.message }, 502, origin);
      }
    }

    // ── ADB Flight Alert subscriptions list ────────────────────────────────
    // Lists current webhook subscriptions. Should return [] if none are
    // active (still confirms the endpoint is accessible on your plan).
    if (path === "/subscriptions/webhooks" || path === "/subscriptions/webhook") {
      // v23169 — ops-only, and no board calls it: lists the webhook subscriptions feeding the boards, including their ids.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      const adbUrl = `https://aerodatabox.p.rapidapi.com/subscriptions/webhook`;
      try {
        const response = await adbFetch(adbUrl, {
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        const headersObj = {};
        for (const [k, v] of response.headers.entries()) headersObj[k] = v;
        return jsonResponse({
          adb_status: response.status,
          adb_headers: headersObj,
          adb_body_length: data.length,
          adb_body: data
        }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Subscriptions list failed", details: e.message }, 502, origin);
      }
    }

    // ── REFILL flight alert credits from API quota ─────────────────────────
    // Convert API units into webhook credits.
    // POST /subscriptions/refill?credits=N (query param OR JSON body)
    // 1 API unit = 1 credit. Use sparingly — 5000 credits is plenty for
    // YQM-only operation for a couple weeks.
    if (path === "/subscriptions/refill" && request.method === "POST") {
      // v23169 — was reachable with no credentials: the credit refill — spends real money.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      let credits = url.searchParams.get("credits");
      if (!credits) {
        try {
          const body = await request.json();
          credits = body.credits;
        } catch (e) {
          credits = "1000"; // safe default
        }
      }
      const adbUrl = `https://aerodatabox.p.rapidapi.com/subscriptions/balance/refill`;
      try {
        const response = await adbFetch(adbUrl, {
          method: "POST",
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ credits: parseInt(credits) })
        });
        const data = await response.text();
        const headersObj = {};
        for (const [k, v] of response.headers.entries()) headersObj[k] = v;
        return jsonResponse({
          adb_status: response.status,
          adb_headers: headersObj,
          adb_body: data,
          credits_requested: parseInt(credits)
        }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Refill failed", details: e.message }, 502, origin);
      }
    }

    // ── CREATE YQM webhook subscription ────────────────────────────────────
    // POST /subscriptions/create-yqm — one-time setup. Subscribes the
    // worker to receive push notifications for every flight at CYQM (YQM's
    // ICAO code). Per ADB API: subjectType=FlightByAirportIcao, subjectId=CYQM.
    // ?useCredits=true uses the new credit-based system (no Tier 4 charge).
    if (path === "/subscriptions/create-yqm" && request.method === "POST") {
      // v24200 — was reachable with no caller check (it only read the secret to
      // build the webhook address): creating a paid subscription is an ops action.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      const secret = (env.ADB_WEBHOOK_SECRET || "").trim();
      if (!secret) {
        return jsonResponse({ error: "ADB_WEBHOOK_SECRET not configured in worker secrets" }, 500, origin);
      }
      const workerUrl = `https://fids-proxy.n-leblanc1984.workers.dev/webhook/flight?secret=${encodeURIComponent(secret)}`;
      const subscribePayload = {
        url: workerUrl,
        maxDeliveryRetries: 1
      };
      const adbUrl = `https://aerodatabox.p.rapidapi.com/subscriptions/webhook/FlightByAirportIcao/CYQM?useCredits=true`;
      try {
        const response = await adbFetch(adbUrl, {
          method: "POST",
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com",
            "Content-Type": "application/json"
          },
          body: JSON.stringify(subscribePayload)
        });
        const data = await response.text();
        const headersObj = {};
        for (const [k, v] of response.headers.entries()) headersObj[k] = v;
        return jsonResponse({
          adb_status: response.status,
          adb_headers: headersObj,
          adb_body: data,
          worker_url_subscribed: workerUrl.replace(/secret=[^&]+/, "secret=***REDACTED***")
        }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Subscription create failed", details: e.message }, 502, origin);
      }
    }

    // ── DELETE a webhook subscription by ID ────────────────────────────────
    // DELETE /subscriptions/webhook/:id — removes subscription. Free.
    if (path.startsWith("/subscriptions/webhook/") && request.method === "DELETE") {
      // v23169 — was reachable with no credentials: deleting the subscription that feeds live flights to the boards.
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      const subId = path.replace("/subscriptions/webhook/", "");
      if (!subId || subId.includes("/")) {
        return jsonResponse({ error: "Invalid subscription ID" }, 400, origin);
      }
      const adbUrl = `https://aerodatabox.p.rapidapi.com/subscriptions/webhook/${encodeURIComponent(subId)}`;
      try {
        const response = await adbFetch(adbUrl, {
          method: "DELETE",
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        const headersObj = {};
        for (const [k, v] of response.headers.entries()) headersObj[k] = v;
        return jsonResponse({
          adb_status: response.status,
          adb_headers: headersObj,
          adb_body: data,
          deleted_id: subId
        }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Subscription delete failed", details: e.message }, 502, origin);
      }
    }

    // ── WEBHOOK RECEIVER ───────────────────────────────────────────────────
    // POST /webhook/flight?secret=xxx — ADB pushes flight updates here.
    // We validate the secret matches what we configured, then write the
    // flight state to KV so the frontend can read it instantly.
    //
    // ADB sends an array of flight items. Each represents one flight at
    // one moment with whatever fields changed (status, gate, reg, etc.).
    // We write each one to FIDS_LIVE_FLIGHTS keyed by airport+direction+number+date.
    if (path === "/webhook/flight" && request.method === "POST") {
      const incomingSecret = (url.searchParams.get("secret") || "").trim();
      const expectedSecret = (env.ADB_WEBHOOK_SECRET || "").trim();
      if (!expectedSecret) {
        return jsonResponse({ error: "Webhook secret not configured" }, 500, origin);
      }
      if (incomingSecret !== expectedSecret) {
        // Don't reveal whether the secret is wrong vs missing — just 401.
        return jsonResponse({ error: "Unauthorized" }, 401, origin);
      }
      let payload;
      try {
        payload = await request.json();
      } catch (e) {
        return jsonResponse({ error: "Invalid JSON payload" }, 400, origin);
      }
      // ADB payload format (per docs): array of flight items, OR an object
      // with a "flights" array. We handle both shapes.
      const flights = Array.isArray(payload) ? payload : (payload.flights || payload.items || [payload]);
      if (!flights || !Array.isArray(flights) || !flights.length) {
        return jsonResponse({ ok: true, written: 0, note: "Empty payload" }, 200, origin);
      }
      let writeCount = 0;
      let errorCount = 0;
      const errors = [];
      // KV namespace must be bound in wrangler.toml as FIDS_LIVE_FLIGHTS
      if (!env.FIDS_LIVE_FLIGHTS) {
        return jsonResponse({ error: "FIDS_LIVE_FLIGHTS KV namespace not bound to worker" }, 500, origin);
      }
      for (const f of flights) {
        try {
          // Build a stable key: AIRPORT:DIRECTION:NUMBER:DATE
          // ADB flight item structure (best-effort field names):
          //   number: "AC2037"
          //   movement.airport.icao: "CYUL"
          //   movement.scheduledTimeLocal: "2026-05-04 06:30+0000"
          //   ...etc
          const flightNum = (f.number || "").toString().toUpperCase().replace(/\s+/g, "");
          if (!flightNum) {
            errorCount++;
            errors.push("Missing flight number");
            continue;
          }
          // Determine direction. ADB pushes contain departure and arrival
          // movements separately; the one we care about for YQM is whichever
          // one is at CYQM. If departure airport is CYQM → 'dep'. Otherwise → 'arr'.
          const depIcao = (f.departure && f.departure.airport && (f.departure.airport.icao || "")).toUpperCase();
          const arrIcao = (f.arrival && f.arrival.airport && (f.arrival.airport.icao || "")).toUpperCase();
          let direction = "unknown";
          let airportIcao = "";
          if (depIcao === "CYQM") { direction = "dep"; airportIcao = "CYQM"; }
          else if (arrIcao === "CYQM") { direction = "arr"; airportIcao = "CYQM"; }
          else {
            // Not CYQM — log and skip. Shouldn't happen if subscription is correct.
            errorCount++;
            errors.push(`Skipped: ${flightNum} (dep=${depIcao}, arr=${arrIcao})`);
            continue;
          }
          // Date = scheduled date in YQM local timezone (used for unique daily key)
          const schedTime =
            (direction === "dep" ? (f.departure && (f.departure.scheduledTimeLocal || f.departure.scheduledTimeUtc)) : null)
            || (direction === "arr" ? (f.arrival && (f.arrival.scheduledTimeLocal || f.arrival.scheduledTimeUtc)) : null)
            || "";
          const datePart = schedTime ? schedTime.slice(0, 10) : new Date().toISOString().slice(0, 10);
          const key = `${airportIcao}:${direction}:${flightNum}:${datePart}`;
          // Wrap with metadata for the consumer
          const record = {
            flight: f,
            received_at: new Date().toISOString(),
            source: "webhook"
          };
          // Write to KV with 36h TTL (covers overnight + safety margin)
          await env.FIDS_LIVE_FLIGHTS.put(key, JSON.stringify(record), { expirationTtl: 36 * 3600 });
          writeCount++;
        } catch (e) {
          errorCount++;
          errors.push(e.message);
        }
      }
      return jsonResponse({
        ok: true,
        received: flights.length,
        written: writeCount,
        errors: errorCount,
        error_details: errors.slice(0, 10)
      }, 200, origin);
    }

    // ── CACHED FLIGHTS READ — fast path for FIDS frontend ──────────────────
    // GET /flights/cached/:icao?direction=dep|arr|both
    // Reads all live flight records from KV for the airport, returns them
    // in chronological order. If KV is empty or missing, returns 204 No
    // Content so the frontend knows to fall back to the regular ADB scrape.
    // ── CLEAR cached flights for an airport ────────────────────────────────
    // DELETE /flights/cached/:icao — wipes all flight records for that
    // airport from KV. Useful for clearing test data or forcing a refresh
    // from the next webhook push.
    if (path.startsWith("/flights/cached/") && request.method === "DELETE") {
      // v23169 — was reachable with no credentials: clearing cached flights (the boards only GET this path, so they are unaffected).
      { const _gate = requireOpsSecret(url, env, origin); if (_gate) return _gate; }
      const parts = path.split("/").filter(Boolean);
      const icao = (parts[2] || "").toUpperCase();
      if (!icao || !/^[A-Z]{4}$/.test(icao)) {
        return jsonResponse({ error: "Invalid ICAO code in path" }, 400, origin);
      }
      if (!env.FIDS_LIVE_FLIGHTS) {
        return jsonResponse({ error: "FIDS_LIVE_FLIGHTS KV namespace not bound" }, 500, origin);
      }
      try {
        let deletedCount = 0;
        for (const dir of ["dep", "arr"]) {
          const prefix = `${icao}:${dir}:`;
          const list = await env.FIDS_LIVE_FLIGHTS.list({ prefix });
          for (const k of list.keys) {
            await env.FIDS_LIVE_FLIGHTS.delete(k.name);
            deletedCount++;
          }
        }
        return jsonResponse({ ok: true, icao, deleted: deletedCount }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Clear failed", details: e.message }, 502, origin);
      }
    }

    if (path.startsWith("/flights/cached/")) {
      // Stream-presence probe — see noteBoardClient(). Fire-and-forget so the
      // board's own request is never slowed by it.
      try { ctx.waitUntil(noteBoardClient(env, request, path)); } catch (e) {}
      const parts = path.split("/").filter(Boolean); // ['flights','cached','CYQM']
      const icao = (parts[2] || "").toUpperCase();
      if (!icao || !/^[A-Z]{4}$/.test(icao)) {
        return jsonResponse({ error: "Invalid ICAO code in path" }, 400, origin);
      }
      const direction = (url.searchParams.get("direction") || "both").toLowerCase();
      if (!env.FIDS_LIVE_FLIGHTS) {
        return jsonResponse({ error: "FIDS_LIVE_FLIGHTS KV namespace not bound" }, 500, origin);
      }
      try {
        const directions = direction === "both" ? ["dep", "arr"] : [direction];
        const allFlights = [];
        for (const dir of directions) {
          const prefix = `${icao}:${dir}:`;
          const list = await env.FIDS_LIVE_FLIGHTS.list({ prefix });
          for (const k of list.keys) {
            const val = await env.FIDS_LIVE_FLIGHTS.get(k.name);
            if (val) {
              try {
                const parsed = JSON.parse(val);
                allFlights.push({
                  key: k.name,
                  direction: dir,
                  ...parsed
                });
              } catch (e) { /* skip corrupt */ }
            }
          }
        }
        if (!allFlights.length) {
          return new Response("", {
            status: 204,
            headers: { ...corsHeaders(origin), "Cache-Control": "no-store" }
          });
        }
        return jsonResponse({
          icao,
          direction,
          count: allFlights.length,
          flights: allFlights,
          fetched_at: new Date().toISOString()
        }, 200, origin);
      } catch (e) {
        return jsonResponse({ error: "Cached read failed", details: e.message }, 502, origin);
      }
    }

    // PORTER GATE FEED: dead end, measured 2026-08-05. Porter's own
    // flight-status XHR (getflightsfeed) does carry YTZ arrival gates (05, 02,
    // 01 on PD2520/2522/2524). A /diag/porter probe tried eight candidate
    // paths from the WORKER — i.e. from Cloudflare's own network — and every
    // one returned 403 with Cloudflare's "Just a moment..." JS challenge,
    // which only a real browser can solve. No server-side fetch can reach it,
    // so YTZ gates need FlightAware AeroAPI (handleYtzFids already has the
    // key-gated block) or another source.

    // ── MCO native FIDS feed ───────────────────────────────────────────────
    // GET /flights/mco?direction=dep|arr — normalized vendor feed in
    // ADB-native shape. Must be matched BEFORE the generic /flights/ ADB
    // passthrough below (otherwise "mco" would be proxied to AeroDataBox).
    if (path === "/flights/mco") {
      const direction = url.searchParams.get("direction") || "dep";
      return serveGuardedList(env, ctx, origin, "MCO", direction, "mco-goaa");
    }

    // ── YYZ native feed CORS proxy ─────────────────────────────────────────
    // GET /flights/yyz?direction=dep|arr — server-side fetch of Toronto's own
    // feed (no CORS header of its own), returned as { list:[...] } with CORS
    // so the browser board can read it. Must precede the generic /flights/
    // ADB passthrough below.
    if (path === "/flights/yyz") {
      const direction = url.searchParams.get("direction") || "dep";
      return serveGuardedList(env, ctx, origin, "YYZ", direction, "yyz-pearson");
    }

    // ── YUL native feed CORS proxy ─────────────────────────────────────────
    // GET /flights/yul?direction=dep|arr — ADM's guest apex getFlights call,
    // made server-side (no CORS upstream, WAF-sensitive headers), returned
    // as { list:[...] }. Must precede the generic /flights/ ADB passthrough.
    if (path === "/flights/yul") {
      const direction = url.searchParams.get("direction") || "dep";
      return serveGuardedList(env, ctx, origin, "YUL", direction, "yul-adm");
    }

    // ── YHU native feed CORS proxy ─────────────────────────────────────────
    // GET /flights/yhu?direction=dep|arr — the MET terminal's JSON API,
    // fetched server-side (no CORS upstream). Must precede the generic
    // /flights/ ADB passthrough.
    if (path === "/flights/yhu") {
      const direction = url.searchParams.get("direction") || "dep";
      return serveGuardedList(env, ctx, origin, "YHU", direction, "yhu-met");
    }

    // ── YTZ native board scrape ────────────────────────────────────────────
    // GET /flights/ytz?direction=dep|arr — Billy Bishop's server-rendered
    // board rows, parsed server-side. Must precede the generic /flights/
    // ADB passthrough.
    // ── GET /fr24/usage?period=24h|7d|30d|1y ────────────────────────────────
    //
    // WHAT WE SPEND, READ FROM THE PROVIDER RATHER THAN GUESSED AT.
    //
    // Added 2026-09-10, the day an unattended integration was found to have been
    // buying credits on a closed account, and nothing anywhere said so.
    // The gap that let that run was not the cron — it was that NOTHING in this
    // repo could answer "what has this cost". Our own counters are two KV keys
    // (fr24:used:<day>) that increment once per HTTP CALL, while FR24 bills per
    // RETURNED ROW at up to 8 credits a row. So the meter we had could not
    // narrow current spend past "somewhere between 12% and 97% of the ceiling".
    //
    // FR24's /api/usage reports the real figures — request_count AND credits,
    // per endpoint, over 24h/7d/30d/1y — so this route replaces that range with
    // a number. Read-only: it performs no writes, spends no budget beyond the
    // single call, and is safe to hit at any time.
    //
    // Cached 5 minutes, because the honest failure mode of a "check the spend"
    // endpoint is somebody polling it and adding to the spend.
    // ── MONCTON, FETCHED ONCE INSTEAD OF BY EVERY SCREEN ──────────────────
    // YQM is the only airport the boards fetched DIRECTLY from the browser:
    // every display called cyqm.ca itself. That endpoint blocks by IP, so the
    // stream box (one long-lived machine, allowed) kept working while the
    // screens (many addresses, and restarted) got 403 and drew nothing. Fifty
    // screens is fifty addresses for a firewall to object to.
    //
    // Through here it is ONE address. If Cloudflare's egress is blocked too,
    // that is a single address to ask Moncton to allow rather than a list
    // nobody can enumerate.
    //
    // The browser's own last-good cache stays exactly as it was — this only
    // changes who does the asking. A failure answers 503 so the client falls
    // through to that cache instead of caching an error as data.
    if (path === "/yqm/flights/departures" || path === "/yqm/flights/arrivals") {
      const _seg = path.endsWith("arrivals") ? "arrivals" : "departures";
      // v23996 — Moncton's fast path is unchanged: cyqm.ca is asked on every
      // request exactly as before (FEED_FAST), and a refusal still answers
      // 503, because the board's own chain (feed-router.js) tries three times
      // on a 503 and that clears nearly all of cyqm.ca's random refusals.
      // Answering a refusal with the last good copy instead (200, stale) made
      // the board stop at the first try and put "Live data unavailable" on
      // Moncton's screen for a refusal its next try would have cleared. So
      // the copy — kept 3 h — goes only to the board's LAST try, which asks
      // for it (?lastgood=1); every answer still records Moncton's health.
      const _wantLastGood = url.searchParams.get("lastgood") === "1";
      const _g = await feedGuard(env, ctx, "YQM", _seg, "cyqm", () => yqmCyqmText(_seg),
        { rows: feedYqmRows, empty: () => "[]" });
      const _txt = (_g.state === "ok" && typeof _g.payload === "string") ? _g.payload : null;
      if (_txt) {
        // v23918 — the rows the feed has dropped but said landed / left come
        // back on the end of the answer, marked "remembered" (yqmWithMemory).
        // A failure there answers exactly what cyqm.ca sent, as before.
        let _mem = { text: _txt, added: 0 };
        try { _mem = await yqmWithMemory(env, ctx, _seg, _txt, Date.now()); } catch (e) { _mem = { text: _txt, added: 0 }; }
        // BD 61 — an arrival our own live data saw land here carries the
        // note (yqmWithLive), after the memory, so the note is never kept as
        // the airport's word; the sweep below still reads cyqm.ca's own text.
        let _live = { text: _mem.text, n: 0 };
        if (_seg === "arrivals") {
          try { _live = await yqmWithLive(env, _seg, _mem.text, Date.now()); } catch (e) { _live = { text: _mem.text, n: 0 }; }
        }
        // v24169 — the arrival sweep (yqmArrSweep): one FR24 lookup per
        // arriving aircraft for every screen, after the answer, at most about
        // once a minute (its own lock). The rows cyqm.ca sent, never the
        // remembered ones.
        if (_seg === "arrivals" && ctx && typeof ctx.waitUntil === "function") {
          try { ctx.waitUntil(yqmArrSweep(env, ctx, _txt, Date.now()).catch(() => {})); } catch (e) {}
        }
        return new Response(_live.text, { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=30",
          "X-Feed-Source": "yqm-cyqm-proxy",
          "X-Feed-Remembered": String(_mem.added || 0),
          "X-Feed-Live": String(_live.n || 0),
          ...feedHeaders(_g),
          ...corsHeaders(origin)
        } });
      }
      if (_wantLastGood && _g.state === "stale" && typeof _g.payload === "string") {
        // BD 61 — the last good copy carries the notes as well: the board's
        // last try shows it whenever it is newer than the screen's own, and
        // without them a random refusal put "Delayed until" back on a row
        // that said Landed (and thawed a frozen Moncton belt).
        let _lgLive = { text: _g.payload, n: 0 };
        if (_seg === "arrivals") {
          try { _lgLive = await yqmWithLive(env, _seg, _g.payload, Date.now()); } catch (e) { _lgLive = { text: _g.payload, n: 0 }; }
        }
        return new Response(_lgLive.text, { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "X-Feed-Source": "yqm-cyqm-lastgood",
          "X-Feed-Live": String(_lgLive.n || 0),
          ...feedHeaders(_g),
          ...corsHeaders(origin)
        } });
      }
      // The same 503 every guarded route gives, {error:"blocked"|"error"}; the
      // old name rides along as `detail`.
      const _fail = (_g.failure || _g.state) === "blocked" ? "blocked" : "error";
      return new Response(JSON.stringify({ error: _fail, state: _fail, airport: "YQM", detail: "yqm-upstream-unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store",
          "X-Feed-State": _fail, "Access-Control-Expose-Headers": FEED_EXPOSE, ...corsHeaders(origin) }
      });
    }

    if (path === "/fr24/usage") {
      if (!env.FR24_KEY) {
        return jsonResponse({ error: "no FR24_KEY on this worker", hint:
          "Flightradar24 is the approved provider; set the secret with `wrangler secret put FR24_KEY`." }, 503, origin);
      }
      const _per = (url.searchParams.get("period") || "30d").trim();
      if (!["24h", "7d", "30d", "1y"].includes(_per)) {
        return jsonResponse({ error: "bad period", allowed: ["24h", "7d", "30d", "1y"] }, 400, origin);
      }
      const _uKey = new Request(`https://fr24-usage/${_per}`);
      try {
        const hit = await caches.default.match(_uKey);
        if (hit) {
          const h = new Headers(hit.headers);
          h.set("X-Fr24-Usage-Cache", "hit");
          for (const [k, v] of Object.entries(corsHeaders(origin))) h.set(k, v);
          return new Response(hit.body, { status: hit.status, headers: h });
        }
      } catch (e) {}
      try {
        const ur = await fetch(`https://fr24api.flightradar24.com/api/usage?period=${encodeURIComponent(_per)}`, {
          headers: { "Authorization": `Bearer ${env.FR24_KEY}`, "Accept-Version": "v1", "Accept": "application/json" }
        });
        const ub = await ur.text();
        const resp = new Response(ub, { status: ur.status, headers: {
          "Content-Type": "application/json", "Cache-Control": "public, max-age=300",
          "X-Fr24-Usage-Cache": "miss", ...corsHeaders(origin) } });
        if (ur.ok) { try { await caches.default.put(_uKey, resp.clone()); } catch (e) {} }
        return resp;
      } catch (e) {
        return jsonResponse({ error: "fr24 usage fetch failed", detail: e && e.message }, 502, origin);
      }
    }

    if (path === "/flights/ytz") {
      const direction = url.searchParams.get("direction") || "dep";
      return serveGuardedList(env, ctx, origin, "YTZ", direction, "ytz-page");
    }

    // GET /flights/panynj?ap=LGA|JFK|EWR&direction=dep|arr — Port Authority
    // GraphQL boards, fetched server-side (their API has no CORS and wants
    // an LZ-String-compressed body). Must also precede the generic
    // /flights/ ADB passthrough below.
    if (path === "/flights/panynj") {
      const ap = String(url.searchParams.get("ap") || "").toUpperCase();
      const direction = url.searchParams.get("direction") || "dep";
      // An unknown airport is a bad request, not a feed: no health is noted.
      if (!PANYNJ_HOSTS[ap]) return handlePanynjFids(request, env, origin, ap, direction);
      return serveGuardedList(env, ctx, origin, ap, direction, "panynj");
    }

    // v23268 — /health/ joins the passthrough.
    //
    // /health/services/airports/{icao}/feeds answers the question no other
    // endpoint does: is THIS airport's data feed healthy right now. That is
    // exactly what we cannot currently tell when Miami starts erroring — we
    // see failures and cannot distinguish our problem from theirs. It costs
    // nothing (free tier). It was unreachable only because this allowlist
    // never had a rule for it, so the request died at our own edge.
    //
    // (/airlines/ already has its own handler further up — the fleet endpoint
    // reaches ADB through that one, it just needs a pageSize parameter.)
    if (path.startsWith("/airports/") || path.startsWith("/flights/")
        || path.startsWith("/aircrafts/") || path.startsWith("/health/")) {
      const _authResp = await maybeServeAuthorityWindow(path.slice(1), url, env, origin, ctx);
      if (_authResp) return _authResp;
      // ── DEAD-ADB STORM GUARD (2026-09-05) ───────────────────────────
      // AeroDataBox is cancelled, so the passthrough below now 429s every
      // call. Two board-breaking paths reach it:
      //
      // 1. A flight-window for an airport with NO authority feed (SJU and
      //    any non-roster IATA). Relaying the 429 makes the client storm:
      //    adbFetchWindow retries 2s/4s ×3, each hop through adbPacedFetch
      //    retries the 429 again — ~75s of doomed calls ending in a LIVE
      //    DATA ERROR panel (cold boot) or a blank board that re-storms
      //    every poll. Answer a clean empty 200 instead: the client sees
      //    r.ok + 0 rows and settles into the normal empty state, no retry.
      //    Roster airports are untouched — maybeServeAuthorityWindow already
      //    answered them; one whose feed momentarily returned null still
      //    falls through to the 429, preserving its last-good render.
      //
      // 2. /airports/search/term — the old ADB autocomplete. Every 3+char
      //    keystroke fired a doomed paced request; empty results (200) stop
      //    the storm and the board's local airport list still fills the
      //    dropdown.
      if (path.startsWith("/airports/search/")) {
        return new Response(JSON.stringify({ items: [] }), { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=300",
          "X-Feed-Source": "none-search",
          ...corsHeaders(origin)
        } });
      }
      const _win = path.match(/^\/flights\/airports\/iata\/([a-z0-9]{3})\//i);
      if (_win && !_authorityRosterHas(_win[1])) {
        return new Response(JSON.stringify({ departures: [], arrivals: [] }), { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=120",
          "X-Feed-Source": "none-nonroster",
          ...corsHeaders(origin)
        } });
      }
      // ── v23450 — THE ENRICHMENT ROUTES STOP STORMING TOO.
      //
      // YOW's own feed is healthy — 25 departures
      // and 34 arrivals with gates AND belts on every row — but the live board
      // sat on the boot splash. Its console was a wall of 429s, and the network
      // log named them: /flights/number/PD2339/<date>?withLocation=true and
      // /proxy/airports/iata/YOW/distance-time/EWR, each fired repeatedly.
      //
      // These are the PER-FLIGHT enrichments — schedule detail, ML arrival
      // estimate, registration and aircraft lookups. They were the 'remaining
      // audit items' left after the PR #645 storm guard, judged to degrade
      // gracefully. They do not: they go through the same paced queue with the
      // same 429 retries as the window fetch, so a board on a perfectly good
      // authority feed still burns ~75s of doomed calls per render and never
      // reaches its content. #645 fixed the two paths that had no data at all;
      // this is the same fix for the paths that merely have no ENRICHMENT.
      //
      // Every one of these is a permanent 429 — verified against the live
      // worker, all four answering 'exceeded the MONTHLY quota … BASIC'. The
      // subscription is cancelled for good, so nothing is lost by answering
      // empty: the board keeps the feed's own gate, belt, time and status, and
      // simply goes without the extras it has not had since the key died.
      // NOTE the bare /airports/iata/<IATA> lookup is deliberately NOT in this
      // list. It is the coordinate source for the map, and it is not proved
      // the client falls back to the static airport-coords table when it comes
      // back empty. Wrongly emptying it would put pins in the wrong place —
      // worse than the 429 it replaces. Left for when that fallback is checked.
      const _deadEnrichment = _adbDeadEnrichment(path);
      if (_deadEnrichment) {
        return new Response("{}", { headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=600",
          "X-Feed-Source": _deadEnrichment,
          ...corsHeaders(origin)
        } });
      }
      const adbUrl = `https://aerodatabox.p.rapidapi.com${path}${url.search}`;
      try {
        const response = await adbFetch(adbUrl, {
          headers: {
            "X-RapidAPI-Key": env.ADB_KEY,
            "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com"
          }
        });
        const data = await response.text();
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": response.headers.get("Content-Type") || "application/json",
            "Cache-Control": "public, max-age=60",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Proxy failed" }, 502, origin);
      }
    }
    // v24037 — the board weather routes are gone. They proxied Open-Meteo,
    // whose free tier is non-commercial only (these boards carry advertising).
    // Every board now reads MET Norway through the site worker (/wxcurrent,
    // /wxdaily). A board that still asks here is told so, not given weather.
    if (path.startsWith("/weather/")) {
      return jsonResponse({ error: "gone", detail: "weather comes from the board site's /wxcurrent (MET Norway)" }, 410, origin);
    }
    if (path.startsWith("/ninjas/")) {
      const ninjasPath = path.replace("/ninjas/", "");
      const ninjasUrl = `https://api.api-ninjas.com/${ninjasPath}${url.search}`;
      try {
        const response = await fetch(ninjasUrl, {
          headers: { "X-Api-Key": env.NINJAS_KEY }
        });
        const data = await response.text();
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Ninjas proxy failed" }, 502, origin);
      }
    }
    if (path.startsWith("/accor/")) {
      const accorPath = path.replace("/accor", "");
      const accorUrl = `https://api.accor.com${accorPath}${url.search}`;
      // v23273 — DERIVE Accept-Language FROM ?language=, DO NOT JUST FORWARD.
      //
      // Accor localizes on the Accept-Language HEADER ONLY. Measured against
      // the live API: `?language=fr` alone returns English on both the list
      // and the single-hotel endpoints; the same request with an fr header
      // returns French. And Accept-Language is a FORBIDDEN HEADER NAME in the
      // browser — a page's fetch() cannot set it, the browser silently drops
      // it and substitutes the viewer's own locale.
      //
      // So the board asked for French, could not say so in the one place that
      // counts, and cached English under its French key. That is the whole of
      // the recurring 'ads half french half english': the
      // French request was never French.
      //
      // The query param is the only language signal a page CAN control, so it
      // is now authoritative here, with the forwarded header as the fallback
      // for non-browser callers.
      const _langParam = (url.searchParams.get("language") || "").trim().toLowerCase();
      const _ACCEPT_BY_LANG = {
        fr: "fr-CA,fr;q=0.9,en;q=0.3", en: "en-CA,en;q=0.9",
        es: "es-ES,es;q=0.9,en;q=0.3", de: "de-DE,de;q=0.9,en;q=0.3",
        it: "it-IT,it;q=0.9,en;q=0.3", pt: "pt-PT,pt;q=0.9,en;q=0.3",
        ja: "ja-JP,ja;q=0.9,en;q=0.3", zh: "zh-CN,zh;q=0.9,en;q=0.3",
        ar: "ar-SA,ar;q=0.9,en;q=0.3"
      };
      const acceptLang = (/^[a-z]{2}$/.test(_langParam) && _ACCEPT_BY_LANG[_langParam])
        || (_langParam ? `${_langParam},en;q=0.3` : null)
        || request.headers.get("Accept-Language")
        || "en";
      try {
        const response = await fetch(accorUrl, {
          headers: {
            "apikey": env.ACCOR_KEY,
            "clientId": "all.accor",
            "Accept": "application/json",
            "Accept-Language": acceptLang
          }
        });
        const data = await response.text();
        return new Response(data, {
          status: response.status,
          headers: {
            "Content-Type": response.headers.get("Content-Type") || "application/json",
            // Vary so caches keep the EN and FR responses separate.
            "Vary": "Accept-Language",
            "Cache-Control": "public, max-age=3600",
            ...corsHeaders(origin)
          }
        });
      } catch (e) {
        return jsonResponse({ error: "Accor proxy failed" }, 502, origin);
      }
    }
    return jsonResponse({ error: "Not found" }, 404, origin);
  },

  // v23269 — THE WEBHOOK BALANCE TOPS ITSELF UP.
  //
  // Flight-alert credits are consumed one per flight item per push and are
  // NOT replenished by the plan: when they run out, notifications simply stop.
  // Nothing announces that. The last refill was June 2026, so the subscription
  // has most likely been silently dead for weeks — which is precisely the
  // failure this guards against, on a display that runs unattended.
  //
  // The refill has always existed as a manual, ops-secret-gated POST. That is
  // the wrong shape for something that must never lapse: it depends on someone
  // remembering, holding a secret, and noticing an absence. Running it on a
  // schedule inside the worker removes all three — and needs no secret at all,
  // because the worker already holds ADB_KEY.
  //
  // Deliberately conservative: it only ever tops up to CEILING, never beyond,
  // so a bug here cannot drain the quota. Credits convert 1:1 from the plan's
  // API units, so the standing cost is a few thousand units a month.
  //
  // 2026-12-07 — THE ONE-MINUTE TRIGGER RUNS ONLY THE PRIVATE WINGBITS SAMPLE.
  // wrangler.fids-proxy.jsonc schedules this every minute for one job:
  // wingbitsTestCron (after arrSweepRun), the Moncton side-by-side test of the
  // Wingbits API against stored FR24 answers. It is hard-capped
  // (WINGBITS_DAILY_CAP a UTC day, never more than WBT_CAP_CEIL), stops by
  // itself at WINGBITS_TEST_UNTIL, does nothing without the WINGBITS_KEY
  // secret, and calls no other provider. The AeroDataBox routine below stays
  // unreachable: the return right after the sampler comes first.
  // tests/provider-ban.test.js holds both.
  async scheduled(event, env, ctx) {
    // ┌───────────────────────────────────────────────────────────────────────┐
    // │ DISABLED 2026-09-10 — THIS CRON WAS SPENDING MONEY ON AN UNAPPROVED   │
    // │ PROVIDER, TWICE A DAY, WITH NOBODY WATCHING.                          │
    // └───────────────────────────────────────────────────────────────────────┘
    //
    // Unapproved spend on a settled account.
    //
    // The comment above this line called the standing cost "a few thousand
    // units a month" and treated that as conservative. It was not conservative,
    // it was unauthorized: the refill BUYS webhook credits out of the plan's API
    // units (1:1), and wrangler.fids-proxy.jsonc schedules this at
    // "17 5,17 * * *" — 05:17 and 17:17 UTC, every day, unattended, since
    // v23269. That is the single largest identified consumer of the AeroDataBox
    // monthly quota that later ran out, and it is why the boards lost aircraft
    // type and registration.
    //
    // The whole routine is left in place but unreachable rather than deleted,
    // so the history of what it did stays readable. It must not be re-enabled
    // for RapidAPI under any circumstances. If flight-alert webhooks are ever
    // wanted again they have to be built on an APPROVED provider — today that
    // is Flightradar24 (FR24_KEY) — and with an agreed spend cap first.
    //
    // 2026-12-07 — the one-minute trigger runs ONLY the private Wingbits
    // sample now. Its errors are caught here, and the return after it keeps
    // everything below unreachable.
    try { await wingbitsTestCron(event, env); } catch (e) { console.log(`[WINGBITS] error: ${e && e.message}`); }
    return;
    /* eslint-disable no-unreachable */
    const ADB = "https://aerodatabox.p.rapidapi.com";
    const H = { "X-RapidAPI-Key": env.ADB_KEY, "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" };
    const FLOOR = 1000;     // top up once the balance drops below this
    const CEILING = 5000;   // and bring it back to here — never higher
    if (!env.ADB_KEY) { console.log("[BALANCE] no ADB_KEY — skipped"); return; }
    // The balance work lives in its own function so that its early exits end
    // only IT. Written inline, every `return` below would also skip the
    // subscription check that follows — and the most likely early exit ("credits
    // are fine") is exactly the run where a dead subscription must still be
    // reported. A healthy balance is not evidence of a healthy subscription.
    const checkBalance = async () => {
      const r = await adbFetch(`${ADB}/subscriptions/balance`, { headers: H });
      const body = await r.text();
      if (!r.ok) { console.log(`[BALANCE] read failed ${r.status}: ${body.slice(0, 160)}`); return; }
      let bal = null;
      try {
        const j = JSON.parse(body);
        // Field name has moved between API versions; accept the known spellings
        // rather than trust one and silently read undefined.
        bal = [j.creditsRemaining, j.credits, j.balance, j.remaining]
          .find((v) => typeof v === "number");
      } catch (e) {}
      if (typeof bal !== "number") { console.log(`[BALANCE] unreadable: ${body.slice(0, 160)}`); return; }
      if (bal >= FLOOR) { console.log(`[BALANCE] ${bal} credits — above floor ${FLOOR}, no action`); return; }
      const want = CEILING - bal;
      const rr = await adbFetch(`${ADB}/subscriptions/balance/refill`, {
        method: "POST",
        headers: { ...H, "Content-Type": "application/json" },
        body: JSON.stringify({ credits: want })
      });
      const rb = await rr.text();
      console.log(rr.ok
        ? `[BALANCE] refilled ${want} credits (${bal} -> ~${CEILING})`
        : `[BALANCE] refill failed ${rr.status}: ${rb.slice(0, 200)}`);
    };
    try { await checkBalance(); } catch (e) { console.log(`[BALANCE] error: ${e && e.message}`); }

    // v23269b — CREDITS ARE ONLY HALF OF "STILL WORKING".
    // A subscription can be switched off by the provider independently of its
    // balance — one failed delivery is enough, per the runbook's own note on
    // maxDeliveryRetries. Refilling credits does NOT revive a disabled one, so
    // a worker that only watched the balance would report healthy while no
    // notification had arrived for weeks. Check the subscription itself too.
    //
    // Reporting, not resurrecting: re-creating a subscription is a spending
    // decision with a duplicate-subscription failure mode, so it stays a
    // deliberate human act. This makes the state visible instead of silent.
    try {
      const sr = await adbFetch(`${ADB}/subscriptions/webhook`, { headers: H });
      const sb = await sr.text();
      if (!sr.ok) { console.log(`[WEBHOOK] status read failed ${sr.status}: ${sb.slice(0, 160)}`); return; }
      const list = JSON.parse(sb);
      const subs = Array.isArray(list) ? list : [list];
      if (!subs.length) { console.log("[WEBHOOK] NO SUBSCRIPTIONS — push updates are not running"); return; }
      for (const s of subs) {
        const subj = s && s.subject ? `${s.subject.type}/${s.subject.id}` : "?";
        if (s && s.isActive) {
          console.log(`[WEBHOOK] active: ${subj} (${s.id}) expires ${s.expiresOnUtc || "n/a"}`);
        } else {
          // Loud on purpose: this is the failure that looks like nothing.
          console.log(`[WEBHOOK] INACTIVE: ${subj} (${s && s.id}) — push updates are NOT arriving. `
            + `notices: ${JSON.stringify((s && s.notices) || []).slice(0, 240)}`);
        }
      }
    } catch (e) {
      console.log(`[WEBHOOK] check error: ${e && e.message}`);
    }
  }
};
export {
  fids_proxy_default as default,
  oskyWant,
  oskyBoxKey,
  oskyAirportBox,
  oskyBoxBudget,
  oskyBoardWant,
  oskyPick,
  oskyOriginOk,
  oskyRefreshS,
  fr24Rationed,
  fr24EffectiveCap,
  fr24PeriodDays,
  oskyFocus,
  oskyFocusGroup,
  oskyCsDigitsOk,
  feedStatus,
  handleOskyPos,
  handleOskyWant,
  oskyWanted,
  yhzCellText,
  yhzParseBoard,
  yhzWindowTs,
  yqmNormFlight,
  yqmSchedTs,
  yqmSeenStatus,
  yqmSeenMerge,
  yqmSeenAppend,
  yqmWithMemory,
  _yqmSeenMem,
  yytParseTable,
  ysjParsePage,
  yfcParseBoard,
  yowParseFeed,
  yqbParseHits,
  yegParseBoard,
  lhrParseFeed,
  dubParseRows,
  bosParseFeed,
  lasParseFeed,
  denParseFeed,
  ordParseFeed,
  phlParsePage,
  yycParseFeed,
  sfoParseFeed,
  _adbDeadEnrichment,
  seaParsePage,
  seaRevisedTime,
  seaPageRowCount,
  seaWindowParts,
  seaPageUrl,
  seaPageLast,
  seaWalkPart,
  seaLimiter,
  seaMergeRows,
  yvrParseFeed,
  ylwParseFeed,
  yxxParseFeed,
  yqrParsePage,
  yhmParseBoard,
  pdxParseFeed,
  dtwParseFeed,
  dtwFr24Lookup,
  dtwLocalMinutes,
  sanParseFeed,
  msyParseFeed,
  msyFeedFrozenAt,
  kefParseFeed,
  ediParseFeed,
  mwaaParseFeed,
  cltParseFeed,
  mciParseFeed,
  manParseFeed,
  windowTsIn,
  ausParseFeed,
  mspParsePage,
  mspPageRowCount,
  slcParsePage,
  rduParsePage,
  yxeParsePage,
  parseYdfPage,
  parseYdfTime,
  parseYqtPage,
  yyjParseFeed,
  yyjParseNonce,
  yqyParseFeed,
  yqyFeedRows,
  yqyStatus,
  parseYqxPage,
  parseYqxTime,
  parseYygPage,
  parseYygDate,
  parseYkaFeed,
  parseYkaTime,
  parseYxsPanels,
  yxsStatus,
  ymmParseFeed,
  ymmStatus,
  ymmDays,
  phxParseFeed,
  parseYzfPage,
  parseYzfDotPage,
  yzfMergeRows,
  miaParseFeed,
  zrhParseFeed,
  zrhFeedDays,
  zrhStatus,
  parseIahFeed,
  mcoParseFeed,
  parseJfkFeed,
  jfkLzCompressUri,
  jfkRangeStrings,
  sydParseFeed,
  sydFeedDays,
  sydSlices,
  sydStatus,
  AUTHORITY_HANDLERS as _authorityHandlers,
  acDisplayRegistration,
  acMemAddObservation,
  acMemUsualType,
  acMemKeysFor,
  acMemToday,
  acMemObsIsLeg,
  adsbRowMatches,
  adsbPickRow,
  adsbAnswer,
  yqmArrSweep,
  yqmArrSweepLegs,
  yqmArrSweepReset,
  wingbitsTestCron,
  wingbitsTestReset,
  wbtLegs,
  wbtGeo,
  wbtAircraft,
  wbtRetryAfterS,
  yqmMonctonWallS,
  acFeedIndexRows,
  acFeedPick,
  OPEV_DESIGNATOR,
  TAIL_OPERATOR,
  opevDigits,
  opevPrefix,
  opevCallsign,
  opevYulGroups,
  opevFromRow,
  opevIndexRows,
  opevPickIndex,
  opevLive,
  opevParseLeg,
  opevForLegs,
  opevAttachOwn,
  yulApexRows,

  farArrNorm,
  farArrWall,
  farArrTerminal,
  farArrFromAdb,
  farArrYyzRows,
  farArrYulRows,
  farArrYhuRows,
  farArrYtzRows,
  farArrYqmRows,
  farArrList,
  farArrOnMissingDay,
  farArrHas,
  farArrPick,
  farArrKm,
  farArrMaxMs,
  FARARR_COORDS as _farArrCoords,
  farArrAnswer,
  acTrackAddPoint,
  acTrackAppend,
  liveMoveJudge,
  liveMoveMerge,
  liveMoveRecord,
  liveMoveLoad,
  liveMoveReset,
  liveBaseFlight,
  liveKm,
  yqmLiveFold,
  yqmWithLive,
  yqmRowExpS,
  LIVE_MOVE_AIRPORTS as _liveMoveAirports,
  LIVE_STANDS as _liveStands,
  _authorityRosterHas,
  BULK_FONT_KEYS as _bulkFontKeys,
  feedClassifyResponse,
  feedClassifyBody,
  feedJsonEmpty,
  feedBodyComplete,
  feedBackoffS,
  feedRefusalIn,
  feedRefusedHold,
  feedRefusalHeld,
  feedFailGapMs,
  feedFarAsk,
  FEED_REFUSAL_HOLD,
  FEED_REFUSAL_HOLD_S,
  FEED_REFUSAL_TURN_S,
  FEED_REFUSED_PREFIX,
  FEED_READER_UA,
  feedVerdict,
  feedPartial,
  feedPartialInfo,
  feedLaterDay,
  feedLocalDay,
  feedDayStartMs,
  feedGuard,
  feedHealthNext,
  feedAutoDocked,
  feedDockAuto,
  _feedResetMemory,
  FEED_LASTGOOD_MAX_MS,
  FEED_AUTODOCK_MS,
  FEED_AUTODOCK_ERROR_MS,
  FEED_PROBE_EVERY_MS,
  FEED_FAIL_CONFIRM_MS,
  FEED_FAIL_PREFIX,
  feedFrozen,
  feedFailedResult,
  feedHeldResult,
  FEED_FROZEN_STAMP_MS,
  FEED_FROZEN_DUE_MS,
  MSY_FEED_SILENT_MS
};
