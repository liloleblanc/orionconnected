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
        var bad = moved(drawn(whole), drawn(doc), 2, 3); if (bad.length) out.wrong.push(name.concat([bad.length, bad]));
      });
    }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []);
});
