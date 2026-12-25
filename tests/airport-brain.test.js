'use strict';

// ══════════════════════════════════════════════════════════════════════════
// ONE BRAIN PER AIRPORT (v24290, step 3a of the screens plan): THE CLASS ALONE
//
// The Durable Object class and its migration go out on their own, before the
// change that gives the class its work: a class migration is one way (no
// version from before it can be deployed again), so nothing else rides with
// it and what comes after it can still be rolled back to it.
//
//   - the binding and the SQLite migration are in the proxy config
//   - the class is exported by the entry and does nothing yet: no route, no
//     alarm, every request 503
//   - the cron and the board Worker are untouched
// ══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const WRANGLER = fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8');

function jsonc(src) {
  // comments out, outside strings
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"') { const j = src.indexOf('"', i + 1); let k = j; while (src[k - 1] === '\\') k = src.indexOf('"', k + 1); out += src.slice(i, k + 1); i = k + 1; continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    out += c; i++;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

test('the proxy config binds the brain and creates its class with a SQLite migration', () => {
  const cfg = jsonc(WRANGLER);
  assert.equal(cfg.main, 'fids-proxy.js');
  const b = (cfg.durable_objects && cfg.durable_objects.bindings) || [];
  assert.deepEqual(b, [{ name: 'AIRPORT_BRAIN', class_name: 'AirportBrain' }]);
  assert.deepEqual(cfg.migrations, [{ tag: 'v1-airport-brain', new_sqlite_classes: ['AirportBrain'] }]);
  // the one schedule is unchanged (tests/provider-ban.test.js)
  assert.deepEqual(cfg.triggers, { crons: ['* * * * *'] });
  // exported under that name from the entry Workers Builds deploys
  assert.match(WORKER, /^export \{\n {2}fids_proxy_default as default,\n {2}AirportBrain,/m);
  // the board Worker has no brain and needs none
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'), /durable_objects|migrations/);
  // but the fids-proxy branch builds upload the root entry under the proxy
  // name, so it must keep exporting the class
  assert.match(fs.readFileSync(path.join(ROOT, 'worker-entry.js'), 'utf8'),
    /^export \{ AirportBrain \} from "\.\/workers\/fids-proxy\.js";$/m);
});

test('the class does nothing yet: no route reaches it, no alarm, every request 503', async () => {
  const mod = await import(workerPath);
  assert.equal(typeof mod.AirportBrain, 'function');
  const b = new mod.AirportBrain({ storage: {} }, {});
  for (const u of ['https://brain/ask?ap=YQM', 'https://brain/poke?ap=YQM&part=config', 'https://brain/x']) {
    const r = await b.fetch(new Request(u));
    assert.equal(r.status, 503, u);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
  }
  assert.equal(typeof b.alarm, 'undefined', 'no alarm: it never wakes by itself');
  assert.doesNotMatch(WORKER, /env\.AIRPORT_BRAIN|idFromName\(/, 'nothing in the worker asks it yet');
  // the cron keeps its one job (tests/provider-ban.test.js): no brain in it
  const sched = WORKER.indexOf('async scheduled(event, env, ctx) {');
  assert.ok(sched > 0);
  assert.doesNotMatch(WORKER.slice(sched, WORKER.indexOf('return;', sched)), /brain/i);
});

test('the operations brief says what the migration changes', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'OPERATIONS-BRIEF.md'), 'utf8');
  assert.match(doc, /\*\*Only `wrangler deploy` applies it\.\*\*/);
  assert.match(doc, /\*\*Rollback stops at it\.\*\*/);
  assert.match(doc, /\*\*No preview URLs\.\*\*/);
  assert.match(doc, /\*\*The branch builds upload the root entry\.\*\*/);
  assert.match(doc, /npx wrangler deploy -c workers\/wrangler\.fids-proxy\.jsonc/);
  assert.match(doc, /AIRPORT_BRAIN {6}DO {2}AirportBrain \(v1-airport-brain\)/);
});
