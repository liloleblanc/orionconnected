'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// PROVIDER BANS ARE ENFORCED BY CI, NOT BY A COMMENT SOMEBODY MIGHT READ.
//
// Two settled decisions, both made 2026-09-10:
//   · RapidAPI / AeroDataBox is not approved, on cost, and is disconnected.
//     It had been running an unattended cron — added by a Claude session on
//     2026-08-26 — that bought API credits on a closed account.
//   · airplanes.live declined our access request. Closed question.
//
// Comments did not hold the line. Three separate ones described the
// airplanes.live refusal as a "pending" registration, which is exactly why it
// was re-proposed session after session. These assertions do hold it:
// re-enabling either provider turns CI red.
//
// See docs/FLIGHT-DATA-PROVIDERS.md.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WORKER = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const WRANGLER = fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8');

// These bans are documented in long prose blocks that necessarily QUOTE the
// thing being banned, so a naive substring search finds the warning label and
// scores it as the offence. Assertions about what the worker DOES must read
// code with the comments stripped; assertions about what it SAYS read the
// original. Getting this backwards is how a guard test passes while the bug
// it guards is live.
const CODE = WORKER
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');

// ── RapidAPI / AeroDataBox ────────────────────────────────────────────────

test('the AeroDataBox kill switch is ON', () => {
  assert.match(WORKER, /const ADB_DISCONNECTED = true;/,
    'ADB_DISCONNECTED must stay true — RapidAPI is not an approved provider and has been refused on cost');
});

test('adbFetch actually blocks, and does not fall through to fetch()', () => {
  const at = WORKER.indexOf('function adbFetch(');
  assert.ok(at >= 0, 'adbFetch must exist — it is the single enforcement point');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /if \(ADB_DISCONNECTED\)/, 'adbFetch must check the switch');
  assert.match(body, /return Promise\.resolve\(new Response\(/,
    'a blocked call must be answered locally, never forwarded');
});

test('NOTHING in the worker can reach aerodatabox.p.rapidapi.com', () => {
  // Every AeroDataBox call site must go through adbFetch. A bare fetch() to
  // that host — even an unauthenticated one after the secret is deleted — is
  // a request to an unapproved provider and therefore a billable event.
  const offenders = CODE.split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => /\bfetch\s*\(/.test(line) && !/adbFetch\s*\(/.test(line))
    .filter(({ line }) => /aerodatabox|adbUrl|\$\{ADB\}/.test(line));
  assert.deepEqual(offenders.map(o => `${o.n}: ${o.line.trim()}`), [],
    'these lines call AeroDataBox directly — route them through adbFetch()');
});

test('the credit-buying cron is disabled in the worker', () => {
  const at = WORKER.indexOf('async scheduled(');
  assert.ok(at >= 0, 'scheduled() must still exist so the history stays readable');
  const head = WORKER.slice(at, at + 2600);
  assert.match(head, /return;/,
    'scheduled() must return before doing any AeroDataBox work');
  const guard = head.indexOf('return;');
  const spend = head.indexOf('balance/refill');
  assert.ok(guard >= 0 && (spend === -1 || guard < spend),
    'the early return must come BEFORE the refill call — that call SPENDS money');
});

// ── 2026-12-07: ONE SCHEDULE, AND IT RUNS ONLY THE WINGBITS SAMPLE ────────
// The proxy config schedules one trigger, every minute, for the private
// Moncton Wingbits trial (wingbitsTestCron). These hold the shape that makes
// that safe: the one schedule, scheduled() calling the sampler and nothing
// else before its return, and the sampler reaching no host but Wingbits.

// The crons lists a config schedules, read with the comments stripped.
function cronsIn(cfg) {
  const code = cfg.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|[^:"])\/\/.*$/, '$1')).join('\n');
  return [...code.matchAll(/"crons"\s*:\s*\[([^\]]*)\]/g)].map(m => [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1]));
}

test('the proxy config schedules one trigger, every minute, and nothing else', () => {
  assert.ok([JSON.stringify([['* * * * *']]), JSON.stringify([[]])].includes(JSON.stringify(cronsIn(WRANGLER))),
    'the only schedule is the one-minute Wingbits sample: the job the old cron had was buying AeroDataBox credits twice a day');
  assert.match(WRANGLER, /"WINGBITS_TEST_UNTIL": "\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z"/, 'the trial stops by itself');
  assert.match(WRANGLER, /"WINGBITS_DAILY_CAP": "\d{1,3}"/, 'the trial is capped per day');
});

test('scheduled() runs the Wingbits sampler and nothing else before its return', () => {
  const at = CODE.indexOf('async scheduled(event, env, ctx) {');
  assert.ok(at >= 0, 'scheduled() must exist');
  const head = CODE.slice(at + 'async scheduled(event, env, ctx) {'.length, CODE.indexOf('return;', at)).replace(/\s+/g, ' ').trim();
  assert.equal(head,
    'try { await wingbitsTestCron(event, env); } catch (e) { console.log(`[WINGBITS] error: ${e && e.message}`); }',
    'before its return scheduled() may only call the sampler, with its errors caught');
});

test('the Wingbits sampler calls Wingbits and no other host, and no lookup that can', () => {
  const a = WORKER.indexOf('// 2026-12-07 — PRIVATE WINGBITS TRIAL AT MONCTON');
  const b = WORKER.indexOf('__name(wbtRun, "wbtRun");');
  assert.ok(a > 0 && b > a, 'the sampler section is where scheduled() expects it');
  const code = WORKER.slice(a, b).replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
  // one fetch, to the one Wingbits URL
  assert.equal((code.match(/\bfetch\s*\(/g) || []).length, 1, 'one outbound call');
  assert.match(code, /await fetch\(WBT_URL, \{ headers: \{ "x-api-key": key, "Accept": "application\/json", "User-Agent": WBT_UA \}, signal \}\)/);
  // the User-Agent names the boards and nobody else (Wingbits refuses a
  // request with none at its edge, and a Workers fetch sends none)
  assert.match(code, /const WBT_UA = "OrionConnected-FIDS\/1\.0 \(Cloudflare Worker; \+https:\/\/fids\.orionconnected\.com\)";/);
  assert.match(code, /const WBT_URL = "https:\/\/customer-api\.wingbits\.com\/v1\/flights\?by=radius&la=46\.1122&lo=-64\.6786&rad=40&unit=km";/);
  assert.doesNotMatch(code, /flightradar24|aerodatabox|rapidapi|cyqm\.ca|adbFetch|caches\./i);
  // every function it calls is its own, a builtin, or a pure helper
  const own = new Set([...code.matchAll(/function ([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
  const pure = ['acMemKeysFor', 'adsbRowMatches', 'liveKm', 'yqmMonctonWallS', 'yqmRowExpS', 'yqmSeenFlight'];
  const allowed = new Set([...own, ...pure, 'add', 'get', 'read', 'clean', 'r2', 'ok',
    'Date', 'Number', 'String', 'Set', 'isFinite', 'isNaN', '__name', 'fetch',
    'if', 'for', 'of', 'catch', 'async', 'while', 'switch', 'return']);
  const called = new Set([...code.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[2]));
  assert.deepEqual([...called].filter(n => !allowed.has(n)), [],
    'the sampler may call only its own functions and the pure helpers named here');
  // and those helpers reach nothing
  for (const name of pure) {
    const at = WORKER.indexOf(`function ${name}(`);
    assert.ok(at > 0, name);
    const body = WORKER.slice(at, WORKER.indexOf(`__name(${name},`, at));
    assert.doesNotMatch(body, /\bfetch\s*\(|adbFetch|FIDS_LIVE_FLIGHTS|caches\.|\benv\b/, `${name} must stay pure`);
  }
});

test('a purchase is never made without asking — no refill path stays reachable', () => {
  // The specific failure: "use aerodatabox for now" was read as licence to buy.
  // Any future automated spend must be gated, not merely conditioned on a key
  // existing. Read CODE, not comments — the doc block above scheduled() quotes
  // the refill path while explaining why it is dead.
  // There are TWO refill paths and they need different proofs:
  //   · the manual HTTP route handler — blocked because it calls adbFetch
  //   · the copy inside scheduled() — blocked because scheduled() returns first
  // Both must hold. Asserting only one is how a live spend path survives.
  let from = 0, seen = 0;
  for (;;) {
    const refill = CODE.indexOf('subscriptions/balance/refill', from);
    if (refill === -1) break;
    seen++;
    assert.match(CODE.slice(Math.max(0, refill - 400), refill + 400), /adbFetch\(/,
      `refill site #${seen} PURCHASES credits with real money — it must go through the kill switch`);
    from = refill + 1;
  }
  const sched = CODE.indexOf('async scheduled(');
  if (sched !== -1) {
    const guard = CODE.indexOf('return;', sched);
    const cronRefill = CODE.indexOf('subscriptions/balance/refill', sched);
    assert.ok(guard !== -1 && (cronRefill === -1 || guard < cronRefill),
      'the cron copy must also sit after scheduled()\'s early return, unreachable');
  }
});

// ── airplanes.live ────────────────────────────────────────────────────────

test('the community position feeds are not called at all', () => {
  // airplanes.live, adsb.fi and adsb.lol refused us, and refuse any request
  // from a Cloudflare Worker. None of their API hosts may appear in the worker.
  for (const host of ['api.airplanes.live', 'opendata.adsb.fi', 'api.adsb.lol']) {
    assert.ok(!WORKER.includes(host), `${host} is still called from the worker`);
  }
});

test('the aircraft lookup has no direct AeroDataBox call', () => {
  // AeroDataBox is cancelled; every call to it must go through adbFetch, which
  // blocks it. A bare fetch to its host bypasses the block.
  assert.doesNotMatch(WORKER, /fetch\(\s*`https:\/\/aerodatabox\.p\.rapidapi\.com/,
    'a bare fetch to AeroDataBox bypasses the disconnect');
});

test('no comment describes the airplanes.live refusal as pending or outstanding', () => {
  // THIS is the assertion that stops the fifth, sixth and seventh time.
  // "pending" / "never registered" / "not done" read as an open task, and every
  // session that read them proposed registering again.
  const lines = WORKER.split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => /airplanes\.live/i.test(line))
    .filter(({ line }) => /registration (is )?pending|pending|never (been )?registered|key was never|not yet|todo|to-do/i.test(line))
    // The corrected comments are allowed to QUOTE the old wording while
    // explaining that it was a misreading.
    .filter(({ line }) => !/MISREAD|refused|closed question|do not|REFUSED/i.test(line));
  assert.deepEqual(lines.map(o => `${o.n}: ${o.line.trim()}`), [],
    'airplanes.live is a CLOSED question — access was requested and refused. Do not describe it as pending.');
});

// ── Flightradar24 — the approved feed ─────────────────────────────────────

test('EVERY FR24 call site is BOUNDED — by a budget, or by a cache', () => {
  // The approved budget is 60,000 calls/month and the last quota was lost to
  // unattended polling, so the invariant is per-call-site, not "a budget exists
  // somewhere in the file".
  //
  // There are two independent budget gates with different local names — the DTW
  // schedule sweep uses `used`/`cap`, the ADS-B lookup uses `_used`/`_cap`. An
  // earlier version of this test hardcoded the second spelling, matched the
  // first site by accident, and would have passed with the real cap deleted.
  //
  // A CACHE IS ALSO A BOUND, and insisting on the budget gate everywhere was
  // wrong in one specific case. /fr24/usage exists to answer "what has this
  // cost" — putting it behind the daily budget means that the moment the budget
  // is exhausted, the one endpoint that can tell you WHY stops working. That is
  // backwards for an observability surface, and the observability gap is what
  // let an unattended integration spend unnoticed for fifteen days.
  //
  // So a site may be bounded either way, but it MUST be bounded by something
  // structural. An edge cache with a 5-minute TTL caps that route at 288
  // calls/day even under constant polling, which is a real ceiling, not a
  // promise. What is forbidden is a call with no bound of any kind.
  const sites = [];
  let from = 0;
  for (;;) {
    const i = CODE.indexOf('fr24api.flightradar24.com', from);
    if (i === -1) break;
    sites.push(i);
    from = i + 1;
  }
  assert.ok(sites.length > 0, 'FR24 is the approved paid feed and must still be wired');
  for (const i of sites) {
    const before = CODE.slice(Math.max(0, i - 1400), i);
    const budgetBound = /_?used\s*>=?\s*_?cap|_?used\s*<\s*_?cap/.test(before)
                     && /FR24_DAILY_BUDGET/.test(before);
    const cacheBound = /caches\.default\.match/.test(before);
    assert.ok(budgetBound || cacheBound,
      `the FR24 call at offset ${i} has NO bound: it must sit behind either the ` +
      `FR24_DAILY_BUDGET counter or an edge cache. An unbounded call to a paid ` +
      `provider is the exact shape of the incident this file exists to prevent.`);
    if (cacheBound && !budgetBound) {
      // A cache is only a bound if its TTL is short AND finite. Without this,
      // "bounded by a cache" degrades into "we wrote the word caches once".
      const after = CODE.slice(i, i + 900);
      assert.match(after, /max-age=(\d{1,4})\b/,
        `the cache-bounded FR24 call at offset ${i} must set an explicit max-age`);
      const ttl = Number((after.match(/max-age=(\d{1,4})\b/) || [])[1]);
      assert.ok(ttl > 0 && ttl <= 900,
        `the cache TTL at offset ${i} is ${ttl}s — it must be between 1 and 900s ` +
        `to actually cap the call rate`);
    }
  }
});

test('the settled decisions are documented where a human will find them', () => {
  const doc = path.join(ROOT, 'docs', 'FLIGHT-DATA-PROVIDERS.md');
  assert.ok(fs.existsSync(doc), 'docs/FLIGHT-DATA-PROVIDERS.md must exist');
  const md = fs.readFileSync(doc, 'utf8');
  for (const must of ['BANNED', 'REFUSED', 'APPROVED', 'airplanes.live', 'RapidAPI', 'Flightradar24']) {
    assert.ok(md.includes(must), `the provider doc must still cover ${must}`);
  }
});

// ── v23822: THE TRIGGER WAS ONLY REMOVED FROM ONE OF THE TWO CONFIGS ──────
// 'the cron trigger is removed from the wrangler config' reads
// workers/wrangler.fids-proxy.jsonc. There are TWO wrangler configs, and the
// one that is actually deployed for the boards is the root wrangler.jsonc —
// which carried "17 5,17 * * *", the exact schedule the disabled handler's own
// comment names as the largest identified consumer of the quota that ran out.
//
// worker-entry.js forwards scheduled() to the same proxy handler whenever
// JWT_SECRET is bound, so that trigger was firing twice a day against the
// routine it was supposed to have been detached from. Nothing was spent —
// scheduled() returns unconditionally on its second statement — but the whole
// protection rested on that one `return;`, with the RapidAPI URL and the
// X-RapidAPI-Key header still sitting live underneath it and a schedule
// already wired to reach them.
//
// A ban that holds in one file and not the other is not a ban. Both configs
// are checked now.

const ROOT_WRANGLER = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');

test('the board Worker config schedules nothing, and the proxy config only the Wingbits minute', () => {
  assert.doesNotMatch(ROOT_WRANGLER, /"crons"\s*:\s*\[[^\]]*"[^"]+"/,
    'wrangler.jsonc (the deployed board Worker) schedules a cron. It forwards ' +
    'scheduled() to the proxy, and has no WINGBITS_KEY: it has nothing to schedule.');
  assert.ok([JSON.stringify([['* * * * *']]), JSON.stringify([[]])].includes(JSON.stringify(cronsIn(WRANGLER))),
    'workers/wrangler.fids-proxy.jsonc may schedule only the one-minute Wingbits sample. The ' +
    'AeroDataBox credit top-up, disabled 2026-09-10 for unapproved spend, stays unscheduled.');
});

test('the board Worker cannot reach the disabled handler on a schedule', () => {
  // Belt and braces: worker-entry forwards scheduled() to the proxy. Its own
  // config has no trigger, and without WINGBITS_KEY the sampler does nothing,
  // but the forwarding is what made a trigger in the "wrong" config matter,
  // so it is worth naming.
  const entry = fs.readFileSync(path.join(ROOT, 'worker-entry.js'), 'utf8');
  const at = entry.search(/async scheduled\s*\(/);
  assert.ok(at >= 0, 'worker-entry must still declare scheduled()');
  const body = entry.slice(at, at + 600);
  assert.match(body, /proxy\.scheduled/,
    'it forwards to the proxy handler — which is why a stray cron trigger in ' +
    'EITHER config reaches the disabled top-up routine');
});
