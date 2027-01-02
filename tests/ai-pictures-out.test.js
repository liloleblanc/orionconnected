'use strict';

// v24258 — NO AI-MADE PICTURE ON A SCREEN.
// The AI city pictures had failed on every request for over ten days, and the
// AI hotel pictures had no caller left. Both were public routes that ran a
// metered model. The gate now goes straight to a real photo of the city.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const WORKER = read('workers/fids-proxy.js');

function topFn(header) {
  const at = CORE.indexOf(header);
  assert.ok(at >= 0, header + ' must still exist');
  return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
}

/** setGateBg run with made-up photo sources; returns what it asked for, in order. */
async function paint({ own = '', cached = null, unsplash = null, openverse = null, airline = null, loads = () => true, modes = [] }) {
  const asked = [], bgDiv = { className: '', style: {}, dataset: {}, classList: { add() {}, remove() {} } };
  const g = {
    window: {}, document: { documentElement: {}, getElementById: () => null, querySelector: () => null },
    console: { log() {}, warn() {} }, fetch: (u) => { asked.push('fetch ' + u); throw new Error('no request is allowed'); },
    getSmartFallbackGradient: () => 'gradient', _gateBgCredit() {}, BG_PHOTO_CREDIT: {}, BG_PHOTO_CACHE: {}, setBgCache() {},
    _gateCityPic: () => own, _wxPicCredit: () => null, getCachedBgUrl: () => cached, getUnsplashFallbackUrl: () => unsplash,
    fetchOpenversePhoto: async (c) => { asked.push('openverse ' + c); return openverse; },
    getAirlineBackground: () => airline, CITY: { YQM: 'Moncton' }, _cityForIata: () => '',
    tryLoadImage: async (el, u) => { asked.push(u); return loads(u); },
  };
  const src = topFn('async function setGateBg(');
  // anything else the function reads before it reaches the photos is off
  const scope = new Proxy(g, { has: (t, k) => typeof k === 'string' && !(k in globalThis && !(k in t)), get: (t, k) => (k === Symbol.unscopables ? undefined : t[k]) });
  const fn = new Function('scope', 'with (scope) { return (' + src + '); }')(scope);
  await fn(bgDiv, 'YQM');
  // the same box asked again, in each of these modes
  const seen = [];
  for (const mode of modes) { g.GATE_BG_MODE = mode; bgDiv.style.background = 'the photo'; await fn(bgDiv, 'YQM'); seen.push([mode, bgDiv.style.background, asked.length]); }
  return { asked, bgDiv, seen };
}

test('the gate goes straight to a real photo: our own, the saved one, Unsplash, Openverse, then the airline', async () => {
  const none = () => false;
  const all = await paint({ own: 'own.jpg', cached: 'saved.jpg', unsplash: 'unsplash.jpg', openverse: { url: 'openverse.jpg', credit: null }, airline: 'airline.jpg', loads: none });
  assert.deepEqual(all.asked, ['own.jpg', 'saved.jpg', 'unsplash.jpg', 'openverse Moncton', 'openverse.jpg', 'airline.jpg']);
  assert.equal(all.bgDiv.style.background, 'gradient', 'the colour fade stays under it when no photo loads');
  const first = await paint({ unsplash: 'unsplash.jpg' });
  assert.deepEqual(first.asked, ['unsplash.jpg'], 'nothing is asked before the first real photo');
  assert.equal(first.bgDiv._hasPhoto, true);
  assert.deepEqual((await paint({ own: 'own.jpg', cached: 'saved.jpg', unsplash: 'unsplash.jpg' })).asked, ['own.jpg'], 'a city with a picture of ours asks nobody else');
});

test('a gate asked again for its photo keeps it, and after other pictures the photo comes back', async () => {
  const twice = await paint({ own: 'own.jpg', modes: ['photo', 'photo'] });
  assert.deepEqual(twice.seen, [['photo', 'the photo', 1], ['photo', 'the photo', 1]], 'nothing is painted over it, and it is not read again');
  const other = await paint({ own: 'own.jpg', modes: ['custom', 'photo', 'photo'] });
  assert.deepEqual(other.seen.slice(1), [['photo', 'gradient', 2], ['photo', 'the photo', 2]], 'read again once, over the colours that stand in for it'); assert.deepEqual(other.asked, ['own.jpg', 'own.jpg']);
  const none = await paint({ own: 'own.jpg', loads: () => false, modes: ['photo'] });
  assert.equal(none.seen[0][1], 'gradient', 'no photo: the colours');
});

test('no page, script or worker asks an AI model for a picture', () => {
  for (const dir of ['fids-current/js', 'fids-current/studio', 'fids-current']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (!/\.(js|html)$/.test(f)) continue;
      const src = read(dir + '/' + f);
      assert.ok(!/['"`]\/ai\//.test(src), dir + '/' + f + ' asks an /ai/ route');
      assert.ok(!/fetchAICityBg|fetchAIHotelBg|_aiHotelBg/.test(src), dir + '/' + f);
    }
  }
  assert.ok(!/\benv\.AI\b/.test(WORKER), 'the worker runs no AI model');
  for (const c of ['wrangler.jsonc', 'workers/wrangler.fids-proxy.jsonc']) assert.ok(!/"ai"\s*:/.test(read(c)), c + ' binds no AI');
});
