/* studio-earth.js - v24317 - THE EARTH ON A SCREEN MADE IN THE STUDIO.

   The piece "The Earth" (earth-map) is the planet under the flights of the
   boards, in a place of any size: as it is this minute, day and night, with the
   routes of the flights of the screen and the time where they go. The renderer
   (studio-render.js earthContent) says what is on it, in data-earth; this file
   draws it after each draw of a screen (studio-render.js fitText calls fill),
   on a TV, in the editor and in the small pictures of the Studio alike.

   The planet itself is js/fids-earth.js, the one file of the boards: loaded
   here only when a screen has the piece, and drawn once for a place, a size and
   a view. A screen is written anew at each change, so each place gets a copy of
   the planet at hand in the same moment: it never goes blank. */
(function () {
  'use strict';
  const doc = document;
  const SRC = '/js/fids-earth.js?v=24322', PLACES = '/js/earth-places.js?v=24322';
  const STEPS = [0.2, 0.35, 0.5, 0.75, 1, 1.5, 2];   // the sharpness a planet is drawn at
  const MOST_DOTS = 2.4e6, KEPT = 5, SETTLE_MS = 300, AGAIN_MS = 600000;
  let asked = false, placesAsked = false, failed = {}, count = 0;
  const planets = [];                                // newest first: { key, at, ready, e, words, lists }
  const lastOf = {}, waiting = {}, framed = {};

  function engine() { return window.FidsEarth && typeof window.FidsEarth.planet === 'function' ? window.FidsEarth : null; }
  function bring(src, done, lost) {
    const script = doc.createElement('script');
    script.src = src; script.async = true; script.onload = done; script.onerror = lost;
    doc.head.appendChild(script);
  }
  function load() {
    if (asked) return;
    asked = true;
    window.FIDS_EARTH_PIECES = true;                 // (the file draws no floor here)
    bring(SRC, function () { fill(doc); }, function () { setTimeout(function () { asked = false; fill(doc); }, AGAIN_MS); });
  }
  // the places that are not in the table of the Studio; the screen is drawn
  // again once they are here (studio-render.js turnOf)
  function loadPlaces() {
    if (placesAsked || window.FIDS_EARTH_PLACES) return;
    placesAsked = true;
    bring(PLACES, null, function () { setTimeout(function () { placesAsked = false; }, AGAIN_MS); });
  }

  function read(host) { try { return JSON.parse(host.getAttribute('data-earth')); } catch (error) { return null; } }

  // how sharp: what the screen can show of it, in steps, so a window that
  // changes its size by a little keeps its planet
  function sharpness(host, spec) {
    const seen = (host.clientWidth || spec.W / 2) * Math.min(2, window.devicePixelRatio || 1) / spec.W;
    let at = STEPS.find(function (step) { return step >= seen * 0.92; }) || STEPS[STEPS.length - 1];
    while (at > STEPS[0] && spec.W * spec.H * at * at > MOST_DOTS) at = STEPS[STEPS.indexOf(at) - 1];
    return at;
  }

  // The view is framed for every place the screen has had today, as the floor
  // of the boards is (shapersOf): the planet stays put while flights come and go.
  function viewOf(Earth, spec) {
    const day = spec.day + '|' + spec.ap + '|' + spec.side + '|' + (spec.one ? 1 : 0);
    let pool = spec.places;
    if (!spec.one) pool = Earth.shapersOf(framed[day] = framed[day] || {}, spec.places).list;
    const key = day + '|' + spec.W + 'x' + spec.H + '|' + pool.map(function (place) { return place.code + place.n; }).sort().join(',');
    if (!framed[key] && Object.keys(framed).length > 80) Object.keys(framed).forEach(function (old) { if (old !== day) delete framed[old]; });
    if (!framed[key]) framed[key] = Earth.chooseView(spec.here, pool, spec.W, spec.H);
    return framed[key];
  }

  function draw(host) {
    const Earth = engine(), spec = read(host);
    if (!Earth || !spec || !spec.here) return;
    const view = viewOf(Earth, spec), K = sharpness(host, spec), key = [spec.W, spec.H, K, spec.ap, spec.month, spec.soft ? 'soft' : '', Earth.viewSig(view)].join('|');
    const planet = planets.find(function (one) { return one.key === key; });
    const made = { view: view, W: spec.W, H: spec.H, K: K, month: spec.month, at: spec.at, soft: spec.soft };
    if (planet && planet.ready) {
      put(host, planet, spec);
      light(planet, spec.at, key);
      if (planet.e.patched) mend(planet, made);
      return;
    }
    // (until its own is ready, the one that was there, stretched to its place;
    // its day and night go on with the clocks beside its names)
    const before = planets.find(function (one) { return one.ready && one.key === lastOf[spec.id]; });
    host.setAttribute('data-earth-key', key);
    if (before) { put(host, before, spec, key); light(before, spec.at, key); }
    if (planet || waiting[key] || Date.now() - (failed[key] || 0) < AGAIN_MS) return;
    // a place that is being made larger by hand: once it holds still
    if (!before) { build(key, made); return; }
    waiting[key] = setTimeout(function () { delete waiting[key]; if (worn(key)) build(key, made); }, SETTLE_MS);
  }
  function build(key, made) {
    if (planets.some(function (one) { return one.key === key; })) return;
    const planet = { key: key, at: made.at, ready: false, born: Date.now(), words: [], lists: [] };
    planets.unshift(planet);
    planet.e = engine().planet(made, function (ok) {
      if (!ok) { missed(key); planets.splice(planets.indexOf(planet), 1); return; }
      planet.ready = true; again(key);
      // (the oldest go; never one that a place on the page still shows)
      for (let i = planets.length - 1; i >= 0 && planets.length > KEPT; i--) {
        const old = planets[i];
        if (!old.ready || old.mending || worn(old.key) || inUse(old.key)) continue;
        planets.splice(i, 1);
        if (old.e) engine().letGo(old.e);
      }
    });
  }
  // what could not be had is asked for again after ten minutes, that one alone
  function missed(key) {
    if (Object.keys(failed).length > 40) failed = {};
    failed[key] = Date.now();
  }
  // The light of its minute: the newest one asked for by the places that show
  // it (two looks of one screen may be a minute apart, and would pull it to and
  // fro). One that fails is tried again at the next minute.
  function light(planet, at, key) {
    let newest = at;
    doc.querySelectorAll('[data-earth-key="' + planet.key + '"]').forEach(function (host) { newest = Math.max(newest, (read(host) || {}).at || 0); });
    if (planet.at === newest || planet.lighting) return;
    planet.lighting = true;
    engine().relight(planet.e, newest, function (ok) { planet.lighting = false; if (ok) { planet.at = newest; again(key); } });
  }
  // A square of its map could not be had when it was made, and the small
  // picture of the whole Earth stands in for it: made again after ten minutes,
  // beside the one on screen, and changed for it once it is whole.
  function mend(planet, made) {
    if (planet.mending || Date.now() - planet.born < AGAIN_MS) return;
    planet.mending = true;
    const next = engine().planet(made, function (ok) {
      planet.mending = false; planet.born = Date.now();
      if (!ok) return;
      if (next.patched) { engine().letGo(next); return; }
      const old = planet.e;
      planet.e = next; planet.at = made.at; planet.words = [];
      engine().letGo(old);
      again(planet.key);
    });
  }
  function worn(key) { return doc.querySelector('[data-earth-key="' + key + '"]'); }
  function inUse(key) { return Array.from(doc.querySelectorAll('[data-earth]')).some(function (host) { return lastOf[(read(host) || {}).id] === key; }); }
  function again(key) { doc.querySelectorAll('[data-earth-key="' + key + '"]').forEach(draw); }

  function put(host, planet, spec, wants) {
    const Earth = engine(), e = planet.e;
    let canvas = host.querySelector('canvas');
    if (!canvas) { canvas = doc.createElement('canvas'); host.insertBefore(canvas, host.firstChild); }
    if (canvas.width !== e.Wk || canvas.height !== e.Hk) { canvas.width = e.Wk; canvas.height = e.Hk; }
    const pen = canvas.getContext && canvas.getContext('2d');
    if (pen) pen.drawImage(e.cv, 0, 0);
    host.setAttribute('data-earth-key', wants || planet.key);
    host.classList.add('is-drawn');
    if (!wants) lastOf[spec.id] = planet.key;
    const old = host.querySelector('svg');
    if (old) old.remove();
    if (spec.bare) return;                           // (the planet alone)
    const font = getComputedStyle(host).fontFamily || 'sans-serif';
    const probe = doc.createElement('canvas').getContext('2d');
    probe.font = '700 40px ' + font;
    // what was drawn is kept for the languages that take turns, and the choice
    // of the places that are named for as long as they stay the same
    const first = spec.times[Object.keys(spec.times)[0]] || '';
    const about = JSON.stringify([spec.name, spec.places, spec.cap, font, Math.round(probe.measureText('Montréal 0123').width), /[a-z]/i.test(first)]), said = about + JSON.stringify(spec.times);
    let words = planet.words.find(function (one) { return one.said === said; });
    if (!words) {
      const list = planet.lists.find(function (one) { return one.about === about; });
      const made = Earth.names({ planet: e, here: spec.here, hereTz: spec.zone, places: spec.places, cap: spec.cap, font: font, hereName: spec.name, id: 'sef' + (++count), timeOf: function (zone) { return spec.times[zone] || ''; }, list: list && list.list });
      if (!list) { planet.lists.unshift({ about: about, list: made.list }); planet.lists.length = Math.min(planet.lists.length, 9); }
      planet.words.unshift(words = { said: said, svg: made.svg }); planet.words.length = Math.min(planet.words.length, 9);
    }
    const names = words.svg.cloneNode(true);
    names.setAttribute('preserveAspectRatio', 'none');
    host.appendChild(names);
  }

  function fill(root) {
    const hosts = root && root.querySelectorAll ? Array.from(root.querySelectorAll('[data-earth]')) : [];
    if (!hosts.length) return;
    if (hosts.some(function (host) { return (read(host) || {}).far; })) loadPlaces();
    if (!engine()) { load(); return; }
    hosts.forEach(function (host) { try { draw(host); } catch (error) { if (window.console) console.warn('earth', error); } });
  }

  window.StudioEarth = { fill: fill };
})();
