'use strict';
// THE READY PARTS OF OLDER SCREENS, TAKEN APART (v24332). A screen made before
// v24307 has parts that can no longer be added: the top bar, the flight of the gate,
// the weather, the belt, a message. Each becomes its ground and its words, and the
// screen looks as it did.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('./render/studio-browser.js');
const { IN_THE_PAGE } = require('./render/apart-page.js');

// the same page of an older screen, whole and with one of its parts taken apart
const OLDER = `(function () {
  var S = window.OrionStudioSchema, A = window.OrionStudioApart, WORDS = window.BoardStrings;
  window.olderDoc = function (family, size, more) {
    var doc = S.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, family: family, id: 'old', name: 'x' });
    doc.canvas.width = size[0]; doc.canvas.height = size[1]; doc.brand.logo = '/logos/airports/mark-CYQM-colour.svg';
    doc.modules.forEach(function (one) { one.enabled = true; }); doc.modules = doc.modules.filter(function (one) { return ['flight-table', 'claim-table', 'advertisement'].indexOf(one.type) === -1; });
    if (more) more(doc); return S.normalizeDocument(doc);
  };
  window.apartOf = function (doc, type, context) {
    var id = doc.modules.find(function (one) { return one.type === type; }).id, made = A.plan(doc, id, function () { return [Object.assign({}, context, { forPieces: true })]; }, document);
    if (made) { var ids = A.put(doc, id, made); if (doc.family === 'gids') doc.canvas.always = true; return ids; } return null;
  };
})()`;

test('each ready part of an older screen, whole and apart: the same words at the same place, as large and in the same colour', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(OLDER); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    // (the green of a TV: the page of the editor has another)
    document.documentElement.style.setProperty('--green', '#39d98f');
    var out = { wrong: [], taken: 0, parts: {} };
    ['fids', 'gids', 'bids'].forEach(function (family) { ['en', 'fr', 'de', 'ar', 'ja'].forEach(function (lang) { [[1920, 1080], [1080, 1920]].forEach(function (size) {
      var context = Object.assign(ctx(family, lang), { strictWords: true, nextLanguage: lang === 'en' ? 'FR' : 'EN', brandLogo: '/logos/airports/mark-CYQM-colour.svg' }), whole = olderDoc(family, size);
      whole.modules.forEach(function (part) {
        var doc = JSON.parse(JSON.stringify(whole)), ids = apartOf(doc, part.type, context), name = [part.type, family, lang, size[0]];
        if (!ids) { out.wrong.push(name.concat(['one thing'])); return; } out.taken += 1; out.parts[part.type] = Object.keys(ids).join(' ');
        // (by the side the words begin at, on as many lines; the stripes and the plate have a test of their own)
        var drawn = function (one) { return draw(one, context).filter(function (it) { return !/__(stripe|plate-edge|plate$)/.test(it.id) || part.type !== 'airport-header'; }).map(function (it) { if (lang === 'ar') it.x += it.w; if (it.weight) it.high = Math.round(it.high / it.letters / 1.15) * it.letters; return it; }); };
        var before = drawn(whole), after = drawn(doc), bad = moved(before, after, 2, 3);
        // and as wide, which tells letters that stand closer or farther
        if (!bad.length) before.forEach(function (one) { var its = after.filter(function (other) { return other.says === one.says && Math.abs(other.x - one.x) <= 3 && Math.abs(other.y - one.y) <= 2; })[0]; if (one.weight && Math.abs(its.w - one.w) > Math.max(2, one.w * 0.015)) bad.push([one, its]); }); if (bad.length) out.wrong.push(name.concat([bad.length, bad[0]]));
      });
    }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.equal(found.taken, 90);
  assert.deepEqual(found.parts, { 'airport-header': 'box stripe1 stripe2 stripe3 stripe4 stripe5 plate plate-edge airport airport-name time title plane date', weather: 'box icon value under words next', 'gate-flight': 'box status flight city gate',
    'destination-weather': 'box title icon value city under', 'boarding-state': 'box words', 'belt-hero': 'box title flight plate word belt', 'oversize-message': 'box title words' });
});

test('words of a ready part that only just fit in it, or only just do not, stand on as many lines when they are a part', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(OLDER); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { wrong: [], seen: 0, lines: {} };
    // (how wide the letters are is another thing on every computer: every width, a hair apart)
    ['en', 'de'].forEach(function (lang) { for (var w = 24; w < 44; w += 0.17) {
      var context = Object.assign(ctx('bids', lang), { strictWords: true, nextLanguage: 'FR' }), whole = olderDoc('bids', [1920, 1080]), part = whole.modules.find(function (one) { return one.type === 'belt-hero'; }); part.layout.w = w;
      var doc = JSON.parse(JSON.stringify(whole)); if (!apartOf(doc, 'belt-hero', context)) { out.wrong.push([lang, w, 'one thing']); continue; }
      var lines = function (one) { var its = {}; draw(one, context).forEach(function (it) { if (it.weight) its[it.says] = Math.round(it.high / it.letters / 1.15); }); return its; }, before = lines(whole), after = lines(doc);
      Object.keys(before).forEach(function (says) { out.seen += 1; out.lines[before[says]] = true; if (before[says] !== after[says]) out.wrong.push([lang, w, says, before[says], after[says]]); });
    } });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.seen > 600, String(found.seen)); assert.ok(found.lines[1] && found.lines[2], 'on one line, and on two');
});

test('taken apart in one language and shown in the other, each thing of a ready part is at the side the whole part has it', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(OLDER); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    document.documentElement.style.setProperty('--green', '#39d98f');
    var S = window.OrionStudioSchema, out = { wrong: [], parts: 0, things: 0 };
    [['en', 'ar'], ['ar', 'en']].forEach(function (pair) { ['fids', 'gids', 'bids'].forEach(function (family) { [[1920, 1080], [1080, 1920]].forEach(function (size) {
      var said = function (lang) { return Object.assign(ctx(family, lang), { strictWords: true, nextLanguage: lang === 'en' ? 'FR' : 'EN', brandLogo: '/logos/airports/mark-CYQM-colour.svg' }); }, first = said(pair[0]), then = said(pair[1]), whole = olderDoc(family, size);
      whole.modules.forEach(function (part) {
        var doc = JSON.parse(JSON.stringify(whole)), ids = apartOf(doc, part.type, first); if (!ids) return; out.parts += 1;
        var all = Object.keys(ids).map(function (role) { return ids[role]; }); if (S.turnsRound(part)) doc.modules.forEach(function (it) { if (all.indexOf(it.id) !== -1) it.props.reads = first.direction + ':g1'; });
        var before = draw(whole, then).filter(function (it) { return it.id === part.id; }), after = draw(doc, then).filter(function (it) { return all.indexOf(it.id) !== -1; });
        var wide = function (it) { return it.w === undefined ? it.letters : it.w; }, off = function (a, b) { return Math.min(Math.abs(a.x - b.x), Math.abs(a.x + wide(a) - b.x - wide(b)), Math.abs(a.x + wide(a) / 2 - b.x - wide(b) / 2)); };
        before.forEach(function (was) {
          var same = after.filter(function (it) { return it.says === was.says && Math.abs(it.y - was.y) < 20; }).sort(function (a, b) { return off(a, was) - off(b, was); })[0];
          if (!same) { out.wrong.push([pair.join(), family, size[0], part.type, was.says.slice(0, 30), 'not there']); return; }
          out.things += 1; if (off(same, was) > 25) out.wrong.push([pair.join(), family, size[0], same.id, was.says.slice(0, 30), Math.round(was.x), Math.round(same.x)]);
        });
      });
    }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.parts === 36 && found.things > 100, JSON.stringify([found.parts, found.things]));
});

test('the stripes and the plate of the top bar stand where they stood, slanted as they were, and are whole', { timeout: 120000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(OLDER);
  // the corners of each: where its sides meet the top and the foot of the bar
  const found = await p.js(`(function () {
    var out = [], S = window.OrionStudioSchema, R = window.OrionStudioRender;
    ['en', 'ar'].forEach(function (lang) { [[1920, 1080], [1080, 1920]].forEach(function (size) { ['', 'dark'].forEach(function (panel) {
      var context = Object.assign(ctx('fids', lang), { strictWords: true, brandLogo: '/logos/airports/mark-CYQM-colour.svg' }), whole = olderDoc('fids', size, function (doc) { if (panel) doc.modules[0].props.panel = panel; }), doc = JSON.parse(JSON.stringify(whole)); apartOf(doc, 'airport-header', context);
      var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = context.direction; host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;z-index:-1;width:' + size[0] + 'px;height:' + size[1] + 'px'; host.style.setProperty('--canvas-w', String(size[0])); document.body.appendChild(host);
      var show = function (one) { host.innerHTML = R.canvasHTML(one, context); R.fitText(host); }, far = lang === 'ar';
      show(whole); var bar = host.querySelector('.fx-header').getBoundingClientRect(), mid = bar.top + bar.height / 2, tan = Math.tan(22 * Math.PI / 180) * bar.height / 2 * (far ? -1 : 1), was = [], now = [];
      host.querySelectorAll('.fx-motif i').forEach(function (one) { var b = one.getBoundingClientRect(), c = (b.left + b.right) / 2, w = one.offsetWidth / 2; was.push([c - w + tan, c + w + tan, c - w - tan, c + w - tan, getComputedStyle(one).backgroundColor, getComputedStyle(one).opacity]); });
      var plate = host.querySelector('.fx-brand'), b = plate.getBoundingClientRect(), cut = 4.6 * parseFloat(getComputedStyle(plate).fontSize); was.push(far ? [b.left, b.left + cut, getComputedStyle(plate).backgroundColor] : [b.right, b.right - cut, getComputedStyle(plate).backgroundColor]);
      show(doc); var all = host.querySelectorAll('.canvas-module[data-module-id*="__stripe"],.canvas-module[data-module-id$="__plate-edge"]');
      all.forEach(function (one) { var fill = one.firstElementChild, css = getComputedStyle(fill), b = one.getBoundingClientRect(), m = css.transform.match(/matrix\\(([^)]*)/)[1].split(',').map(Number), lean = -m[2] * b.height / 2; if (getComputedStyle(one).overflow !== 'visible') out.push([one.dataset.moduleId, 'cut']);
        now.push(/plate-edge$/.test(one.dataset.moduleId) ? far ? [b.left + lean, b.left - lean, css.backgroundColor] : [b.right + lean, b.right - lean, css.backgroundColor] : [b.left + lean, b.right + lean, b.left - lean, b.right - lean, css.backgroundColor, css.opacity]); });
      if (was.length !== now.length) out.push([lang, size[0], was.length, now.length]);
      was.forEach(function (one, index) { if (!one.every(function (value, at) { var its = (now[index] || [])[at]; return typeof value === 'number' ? Math.abs(value - its) <= 1.5 : value === its; })) out.push([lang, size[0], panel, index, one, now[index]]); });
      host.remove();
    }); }); });
    return out;
  })()`);
  assert.deepEqual(found, []);
});

test('by hand: an older gate screen taken apart is kept, looks the same on a TV, and a final call shows with every piece of it deleted', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1500, height: 950, brain: true });
  if (!s) return;
  const p = s.studio, Schema = require('../fids-current/js/studio-schema.js');
  const doc = Schema.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' }, family: 'gids', id: 'older', name: 'Older gate' }); doc.modules = doc.modules.filter((one) => one.type !== 'advertisement');
  doc.modules.forEach((one) => { one.id = one.type; });
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/older', { document: Schema.normalizeDocument(doc) })).status, 200);
  await p.goto('/studio/?design=older'); await p.editor();
  const words = () => p.js(`[].map.call(document.querySelectorAll('#studioCanvas .canvas-module'),function(n){return n.innerText.trim()}).join(' ').replace(/\\s+/g,' ').split(' ').sort().join(' ')`);
  const moment = async (name) => { await p.click('.easy-under-picture button', name); await p.until(name, `[].some.call(document.querySelectorAll('.easy-under-picture button[aria-pressed="true"]'),function(n){return n.innerText.trim()==='${name}'})`); };
  for (const type of ['gate-flight', 'boarding-state', 'destination-weather', 'airport-header']) {
    const at = await p.js(`(function(){var b=document.querySelector('#studioCanvas [data-module-id="${type}"]').getBoundingClientRect();return [Math.round(b.left+b.width*.02),Math.round(b.top+b.height*.08)]})()`);
    await p.press(at[0], at[1]); await p.click('#easyPanel [data-easy="pieces"]'); await p.until(type + ' in pieces', `!document.querySelector('#studioCanvas [data-module-id="${type}"]')`);
    await p.js(`document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]').click()`);
  }
  await p.saved();
  const kept = (await s.design('older')).document, its = (role) => kept.modules.find((one) => one.id === role);
  assert.equal(kept.canvas.always, true); assert.equal(kept.modules.length, 27);
  assert.deepEqual([its('destination-weather__box').props.fill, its('destination-weather__box').props.fill2, its('airport-header__stripe2').props.whole, its('airport-header__stripe2').props.skew, its('airport-header__date').props.airy, its('gate-flight__flight').props.font], ['#13315c', '#0b1d31', true, -22, 0.12, 'older']);
  // on the TV of a gate the pieces say what they did
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:05:00'), says = (role) => `((document.querySelector('[data-module-id="${role}"]')||{}).innerText||'').trim()`;
  await tv.until('its flight', `/^[A-Z0-9]{2} ?\\d+/.test(${says('gate-flight__flight')})`);
  await tv.until('and the line at the foot', `(function(){var f=${says('gate-flight__flight')};return f&&${says('boarding-state__words')}.indexOf(f)===0&&/^(Gate|Porte) /.test(${says('gate-flight__gate')})})()`);
  // nothing says it twice while its pieces are there; with the pieces gone the screen says it
  await moment('Final call'); assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .cm-always').length`), 0); assert.match(await words(), /Final/);
  // (the line at the foot says it too: with that alone there is still no band over it)
  const keep = async (gone) => { kept.modules = kept.modules.filter((one) => !gone.test(one.id)); Schema.tidySections(kept); const put = await s.staff('PUT', '/api/studio/designs/YQM/older', { document: kept }); assert.equal(put.status, 200, JSON.stringify(put.json)); await p.goto('/studio/?design=older'); await p.editor(); };
  await keep(/^gate-flight__status$/); await moment('Final call'); assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .cm-always').length`), 0); assert.match(await words(), /Final/);
  await keep(/^gate-flight__[^b]|^boarding-state__words$/); await moment('Final call');
  await p.until('the screen says it by itself', `document.querySelectorAll('#studioCanvas .cm-always.is-final').length===1`);
  await moment('Cancelled'); await p.until('and a cancelled flight', `document.querySelectorAll('#studioCanvas .cm-always.is-cancelled').length===1`);
  assert.deepEqual(s.errors, []);
});
