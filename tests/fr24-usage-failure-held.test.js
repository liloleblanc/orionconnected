'use strict';

// v24270 — A FAILED USAGE PAGE IS HELD A MINUTE. /fr24/usage is public and asks
// Flightradar24 with our key. A good answer was shared for five minutes; a
// refused or broken one was not kept at all, so every repeat went to
// Flightradar24 again.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WORKER = pathToFileURL(path.resolve(__dirname, '..', 'workers/fids-proxy.js')).href;

async function usage(statuses, steps) {
  const real = { fetch: globalThis.fetch, caches: globalThis.caches, now: Date.now };
  const kept = new Map();
  let now = real.now(), asked = 0;
  Date.now = () => now;
  globalThis.caches = { default: {
    async match(r) { const h = kept.get(r.url); return h && now < h.until ? new Response(h.body, { status: h.status, headers: h.headers }) : undefined; },
    async put(r, res) {
      const age = /max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '');
      kept.set(r.url, { body: await res.text(), status: res.status, headers: [...res.headers], until: now + (age ? Number(age[1]) : 0) * 1000 });
    }
  } };
  globalThis.fetch = async (u) => {
    assert.match(String(u), /^https:\/\/fr24api\.flightradar24\.com\/api\/usage\?period=/, 'no other request');
    return new Response(JSON.stringify({ n: asked }), { status: statuses[Math.min(asked++, statuses.length - 1)] });
  };
  try {
    const { default: worker } = await import(WORKER);
    const out = [];
    for (const wait of steps) {
      now += wait * 1000;
      const r = await worker.fetch(new Request('https://fids-proxy.example/fr24/usage?period=24h'), { FR24_KEY: 'x' }, { waitUntil() {}, passThroughOnException() {} });
      out.push({ status: r.status, asked, body: await r.text() });
    }
    return out;
  } finally {
    globalThis.fetch = real.fetch; Date.now = real.now;
    if (real.caches === undefined) delete globalThis.caches; else globalThis.caches = real.caches;
  }
}

for (const status of [402, 429, 500]) {
  test(`a ${status} is asked for once a minute, and said as it is`, async () => {
    const got = await usage([status, 200], [0, 5, 50, 10, 10]);
    assert.deepEqual(got.map((g) => g.asked), [1, 1, 1, 2, 2], 'one ask, then one more after the minute');
    assert.deepEqual(got.map((g) => g.status), [status, status, status, 200, 200]);
  });
}

test('a good answer is shared for five minutes, as before', async () => {
  const got = await usage([200], [0, 60, 200, 60]);
  assert.deepEqual(got.map((g) => g.asked), [1, 1, 1, 2]);
});
