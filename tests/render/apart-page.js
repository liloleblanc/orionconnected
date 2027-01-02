'use strict';
const IN_THE_PAGE = `(function () {
  var S = window.OrionStudioSchema, R = window.OrionStudioRender, T = window.OrionStudioTemplates, D = window.OrionStudioData, A = window.OrionStudioApart;
  var AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' };
  var said = function (key) { return { en: 'Have a good flight', fr: 'Bon vol' }; };
  var now = D.exampleNow('America/Moncton');
  var row = function (flight) { return D.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), flight.belt || flight.gate || '—', flight.time, flight.status], flight, []); };
  var departuresOf = function (moment) {
    var first = D.exampleMoment('YQM', moment); if (!first.length) return [];
    var rest = D.PREVIEW_FLIGHTS.departures.filter(function (flight) { return flight.flight !== first[0].flight && flight.status === 'On time'; }).slice(0, 3).map(function (flight) { return Object.assign({}, flight, { gate: first[0].gate }); });
    return first.concat(rest).map(function (flight, index) { return D.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), flight.gate || '\u2014', flight.time, flight.status], flight, index ? [] : D.exampleComing('YQM', flight)); });
  };
  window.ctx = function (family, language, moment, scene) {
    return { airport: AIR, family: family, language: language, languages: [language], turns: ['en', 'fr'], direction: language === 'ar' ? 'rtl' : 'ltr', scene: scene || 'default', clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1' },
      weather: { temperature: -2, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, destinationWeather: { temperature: 21, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, nowMs: now, flightNowMs: now, gate: '', belt: '', darkAt: function () { return false; }, gateMoves: moment === 'moved' ? [{ flight: 'PD 2370', city: 'Ottawa', to: '6' }] : [],
      rows: { departures: departuresOf(moment || 'waiting').concat(window.TWO ? D.PREVIEW_FLIGHTS.departures.concat(D.PREVIEW_FLIGHTS.departures).map(row) : []), arrivals: D.PREVIEW_FLIGHTS.arrivals.concat(window.TWO ? D.PREVIEW_FLIGHTS.arrivals.concat(D.PREVIEW_FLIGHTS.arrivals) : []).map(row) }, editing: false };
  };
  window.designOf = function (template, index, shape) {
    var made = T.make(template.screens[index], shape, said, 'AC'), doc = S.newDocument({ airport: AIR, family: template.family, blank: true, fromEmpty: true, id: 'doc', name: 'x' });
    Object.assign(doc.canvas, made.canvas); doc.modules = made.modules; doc.scenes = doc.scenes.concat(made.scenes.map(function (look) { return Object.assign({ label: look.id }, look); }));
    return S.normalizeDocument(doc);
  };
  var seenOf = function (node, host) { var all = 1; for (; node && node !== host; node = node.parentElement) all *= Number(getComputedStyle(node).opacity); return all; };
  // (words that do not fit the box they are in; letters reach a little under their line)
  var clipped = function (node, part) { var fit = node.closest('[data-fit]'); if (!fit || !part.contains(fit)) return 0; return Math.max(fit.scrollWidth - fit.clientWidth, fit.scrollHeight - fit.clientHeight - parseFloat(getComputedStyle(fit).fontSize) / 3); };
  window.draw = function (doc, context) {
    var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = context.direction;
    host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;z-index:-1;width:' + doc.canvas.width + 'px;height:' + doc.canvas.height + 'px'; host.style.setProperty('--canvas-w', String(doc.canvas.width));
    document.body.appendChild(host); host.innerHTML = R.canvasHTML(doc, context); R.fitText(host);
    var zero = host.getBoundingClientRect(), out = [];
    host.querySelectorAll('.canvas-module').forEach(function (part) {
      var walk = document.createTreeWalker(part, 4), node;
      while ((node = walk.nextNode())) {
        if (!node.textContent.trim()) continue;
        var range = document.createRange(); range.selectNodeContents(node);
        var box = range.getBoundingClientRect(), css = getComputedStyle(node.parentElement);
        if (!box.width || css.visibility === 'hidden') continue;
        out.push({ id: part.dataset.moduleId, says: css.textTransform === 'uppercase' ? node.textContent.trim().toLocaleUpperCase(context.language) : node.textContent.trim(), w: box.width, x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: parseFloat(css.fontSize), ink: css.color, weight: css.fontWeight, seen: seenOf(node.parentElement, host), high: box.height, fit: clipped(node.parentElement, part) });
      }
      var thing = function (says, its, ink, node) { if (its.width > 0.5 && its.height > 0.5) out.push({ id: part.dataset.moduleId, says: says, w: its.width, x: its.left - zero.left, y: its.top - zero.top + its.height / 2, letters: its.width, ink: ink, weight: '', seen: seenOf(node, host), high: its.height }); };
      // what is behind it: its own colour, or the box it became
      var ground = function (node, its) { var css = getComputedStyle(node), leant = node.classList.contains('is-leaned') && getComputedStyle(node, '::before'), colour = leant ? leant.content === 'none' || leant.clipPath === 'none' ? 'not slanted, 1)' : leant.backgroundColor : css.backgroundColor; if (colour && !/, 0\\)$/.test(colour) && colour !== 'transparent') thing('ground ' + colour.replace(/[\\d.]+\\)$/, function (one) { return /^rgba/.test(colour) ? Math.round(Number(one.slice(0, -1)) * 20) / 20 + ')' : one; }), its || node.getBoundingClientRect(), '', node); };
      ground(part); part.querySelectorAll(/__line-/.test(part.dataset.moduleId) ? '.none' : '.fx-boxfill,.fx-cols,.fx-page,.fx-text,.fx-desk,.ck-line,.fx-header,.fx-footer,.fx-chip,.mod-band,.preview-panel,.mod-belt').forEach(function (node) { ground(node); });
      // a sign stands in the middle of its place, as large as that lets it
      var held = function (node, ratio) { var b = node.getBoundingClientRect(), w = Math.min(b.width, b.height * ratio), h = w / ratio, to = getComputedStyle(node).objectPosition || '', x = /^0/.test(to) ? 0 : /^100/.test(to) ? 1 : 0.5; return { left: b.left + (b.width - w) * x, top: b.top + (b.height - h) / 2, width: w, height: h }; };
      part.querySelectorAll('.fx-symbol').forEach(function (node) { thing('sign ' + (/url\\(([^)]*)/.exec(getComputedStyle(node).maskImage || getComputedStyle(node).webkitMaskImage) || ['', node.className])[1].slice(-40), held(node, 1), getComputedStyle(node).color, node); });
      part.querySelectorAll('.fx-craft-art img,.fx-piece-plane').forEach(function (node) { thing('plane ' + node.getAttribute('src').split('?')[0].slice(-24), held(node, node.naturalWidth / node.naturalHeight || 4), '', node); });
      part.querySelectorAll('.fx-desk svg,.fx-desk-alone svg').forEach(function (node) { thing('art ' + node.innerHTML.length, held(node, 1), '', node); });
      part.querySelectorAll('.fx-desk-next').forEach(function (node) { var b = node.getBoundingClientRect(); thing('arrow', { left: b.left, top: b.top + b.height / 2 - 1, width: b.width, height: 2 }, '', node); });
      part.querySelectorAll('.fx-step.is-now,.fx-piece-light').forEach(function (node) { var css = getComputedStyle(node); thing('light', node.getBoundingClientRect(), css.backgroundColor + (css.boxShadow === 'none' ? '' : ' ring'), node); });
      part.querySelectorAll('.fx-step').forEach(function (node) {
        var css = getComputedStyle(node, '::after'), b = node.getBoundingClientRect(); if (css.content === 'none' || !parseFloat(css.width) || !parseFloat(css.height)) return;
        var left = css.left !== 'auto' ? parseFloat(css.left) : b.width - parseFloat(css.right) - parseFloat(css.width), m = /matrix\\(([^)]*)/.exec(css.transform), by = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
        thing('line', { left: b.left + left + by[4], top: b.top + parseFloat(css.top) + by[5], width: parseFloat(css.width), height: parseFloat(css.height) }, '', node);
      });
      if (part.dataset.moduleType === 'box' && /__line-/.test(part.dataset.moduleId)) { var fill = part.querySelector('.fx-boxfill'), b = part.getBoundingClientRect(), cut = (/inset\\(([^)]*)/.exec(getComputedStyle(fill).clipPath) || ['', '0 0 0 0'])[1].split(' ').map(function (one) { return parseFloat(one) / 100 || 0; }); while (cut.length < 4) cut.push(cut[cut.length - 2] || 0); thing('line', { left: b.left + b.width * cut[3], top: b.top + b.height * cut[0], width: b.width * (1 - cut[1] - cut[3]), height: b.height * (1 - cut[0] - cut[2]) }, '', part); }
      part.querySelectorAll('.wx-icon').forEach(function (icon) { var box = held(icon, icon.naturalWidth / icon.naturalHeight || 1); out.push({ id: part.dataset.moduleId, says: 'the sky', w: box.width, x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: box.width, ink: '', weight: '', seen: 1, high: box.height, fit: 0 }); });
    });
    host.remove();
    return out;
  };
  // what is not where it was, or not as it was (the title of the later flights
  // is words of their own now: those are never faint)
  window.moved = function (before, after, down, side) {
    var left = after.slice(), out = [];
    before.forEach(function (one) {
      var at = left.findIndex(function (other) { if (other.says === one.says && /__(col|gateword|page$)/.test(other.id) && one.letters < 19.2) return Math.abs(other.y - one.y) <= 2 && other.fit <= Math.max(3, one.fit) && other.letters / one.letters > 0.92 && other.letters < 19.3; return other.says === one.says && Math.abs(other.x - one.x) <= (side || 2) && Math.abs(other.y - one.y) <= (down || 2) && (Math.abs(other.letters / one.letters - 1) <= 0.02 || /__(col|gateword)/.test(other.id) && one.letters < 19.2 && other.letters / one.letters > 0.92 && other.letters <= 19.3 || one.says === 'line' && Math.abs(other.letters - one.letters) < 1) && other.ink === one.ink && other.weight === one.weight && (Math.abs(other.seen - one.seen) < 0.03 || /later(-list)?__title$/.test(other.id) && Math.abs(other.seen - one.seen / 0.88) < 0.01) && Math.abs(other.high - one.high) <= Math.max(3, one.high * 0.02, one.letters < 19.2 ? 8 : 0) && (other.fit || 0) <= Math.max(3, one.fit || 0); });
      if (at < 0) out.push([one, left.filter(function (other) { return other.says === one.says; })[0] || 'gone']); else left.splice(at, 1);
    });
    return out.concat(left.map(function (one) { return ['new', one]; }));
  };
  window.apart = function (doc, id, context) { var made = A.plan(doc, id, function (scene) { return [Object.assign({}, context, { scene: scene })]; }, document); if (!made) return null; var ids = A.put(doc, id, made); doc.modules.forEach(function (one) { if (!one.section && Object.keys(ids).some(function (role) { return ids[role] === one.id; })) one.section = 's1'; }); doc.sections = [{ id: 's1', name: 'x' }]; return { made: made, ids: ids }; };
  return true;
})()`;

module.exports = { IN_THE_PAGE };
