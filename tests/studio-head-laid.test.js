// ═════════════════════════════════════════════════════════════════════════
// A CHECK-IN HEADER THAT WAS TAKEN APART KEEPS THE PLACES IT GAVE ITS PIECES
// (v24330: js/studio.js keepLaid, headLaid, layAgain; workers/fids-proxy.js
// studioLaid). Another airline, language, typeface or colour lays the pieces out
// again, and what staff moved stays. "Moved" is said by those places, never by a
// header worked out again from today's date, counters, colours or logo: each of
// these gave other places, and put the clock over the title.
//
//   the rules    the server keeps the places, and only numbers and known words;
//                an old design with its flights beside the counters is drawn as it was
//   by hand      another day, no counters any more, another screen, a smaller one
//                in one look, own colours, another logo, another typeface, a piece
//                staff had added, a full screen, one of three signs of counters
//
// Nothing leaves this process. The ones that draw are skipped with no Chrome.
// ═════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const WORKER = fs.readFileSync(path.join(ROOT, 'workers/fids-proxy.js'), 'utf8');
const SHARED = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'fids-current/js/shared-names.js'), 'utf8'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com', logo: '/logos/airports/mark-CYQM-colour.svg' };
const head = (airline) => ({ id: 'head', type: 'airline-brand', enabled: true, order: 0, props: airline ? { airline } : {}, layout: { x: 0, y: 0, w: 100, h: 18 } });
const list = (airline, layout) => ({ id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: airline ? { airline } : {}, layout: layout || { x: 2, y: 20, w: 96, h: 38 } });
const sign = (from, to, layout) => ({ id: 'sign' + from, type: 'counter-status', enabled: true, order: 2, props: { counterFrom: from, counterTo: to }, layout: layout || { x: 2, y: 60, w: 96, h: 28 } });
const night = () => ({ id: 'night', label: 'Night', priority: 60, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: {} });
const design = (id, modules, canvas, scenes) => { const doc = Schema.newDocument({ airport: AIR, family: 'checkin', blank: true, id, name: id }); Object.assign(doc.canvas, canvas); doc.modules = modules; if (scenes) doc.scenes = doc.scenes.filter((one) => one.id === 'default').concat(scenes); return Schema.normalizeDocument(doc); };

// ═══ THE RULES ════════════════════════════════════════════════════════════
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={};function studioWords(v){return v;}\n' + line('STUDIO_HEAD_FACTS') + '\n' + WORKER.slice(from, to) + 'return {studioProps:studioProps,facts:STUDIO_HEAD_FACTS,laid:STUDIO_LAID_PIECES};})()');
})();
const keeps = (type, props) => plain(server.studioProps(props, type, 'Module 1', 'checkin'));

test('the server keeps the places of a header, and only numbers and words it knows', () => {
  const laid = { at: [0, 0, 100, 18], side: 'left', turned: true, less: ['date'], pieces: { time: { at: [45.91, 1.96, 21.43, 10.44], size: 4.589, align: 'left' }, airline: { at: [2.77, 1.42, 31.61, 11.53], off: true }, title: { at: [69, 0.2, 30, 17], size: 3.9, halves: 'under', weight: 700, showDate: false, showCounters: true } } };
  assert.deepEqual(keeps('airline-brand', { bare: true, laid }), { bare: true, laid });
  // every piece a header can have, the logo of the airport and the line
  assert.deepEqual(plain(server.laid).sort(), plain(server.facts).concat(['airport', 'line']).sort());
  // (and where a header stands that staff moved, with a tab that was switched off)
  const apart = { at: [0, 0, 100, 18], to: [0, 2, 100, 18], on: [0, 2, 100, 20], side: 'right', less: ['title'], pieces: { time: { at: [60, 2, 20, 6], size: 3 } } };
  assert.deepEqual(keeps('airline-brand', { laid: apart }), { laid: apart });
  const more = plain(laid); more.words = '<b>'; more.side = 'up'; more.less = ['all']; more.pieces.ground = { at: [0, 0, 1, 1] }; more.pieces.time.color = 'red'; more.pieces.time.align = 'top'; more.pieces.time.size = 5000;
  const kept = keeps('airline-brand', { laid: more }).laid;
  assert.deepEqual([Object.keys(kept).sort(), kept.side, Object.keys(kept.pieces).sort(), kept.pieces.time], [['at', 'pieces', 'side', 'turned'], 'right', ['airline', 'time', 'title'], { at: [45.91, 1.96, 21.43, 10.44], size: 60 }]);
  for (const wrong of ['x', [], { at: [0, 0, 100, 18] }, { at: [0, 0, 100], pieces: {} }, { at: [0, 0, 0, 18], pieces: {} }, { at: [0, 0, 100, 18], pieces: { time: { at: [1, 2, 'x', 4] } } }, { at: [0, 0, 100, NaN], pieces: {} }]) assert.throws(() => keeps('airline-brand', { laid: wrong }), JSON.stringify(wrong));
  assert.deepEqual(keeps('head-piece', { shows: 'time', laid }), { shows: 'time' });
});

test('flights beside the counters, the one lower than the other: with the counters away the flights have the width of both, as ever', () => {
  const doc = design('old', [list('', { x: 2, y: 20, w: 62, h: 58 }), sign(1, 4, { x: 66, y: 20, w: 32, h: 68 })], { arrange: 'side' }), ROWS = [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time']];
  const wide = (hidden) => { const its = plain(doc); if (hidden) its.modules.find((one) => one.id === 'sign1').enabled = false; const html = Render.canvasHTML(its, { family: 'checkin', airport: AIR, language: 'en', languages: ['en', 'fr'], direction: 'ltr', strictWords: true, nowMs: Date.UTC(2026, 5, 10, 16, 0), flightNowMs: Date.UTC(2026, 5, 10, 16, 0), rows: { departures: ROWS, arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: 'Wednesday, June 10', minutes: 780 } }); return Number(/width:([\d.]+)%/.exec(html.slice(html.indexOf('data-module-id="list"')))[1]); };
  assert.deepEqual([wide(false), wide(true)], [62, 96]);
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════
const wide = { width: 1680, height: 1000, brain: true };
const on = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';
const choose = (p, sel, value) => p.js(`(function(n){n.value='${value}';n.dispatchEvent(new Event('change',{bubbles:true}))})(document.querySelector('${sel}'))`);
// What is seen of each thing of the header, its letters or its picture, in pixels
// of a screen of 1920, and which of them lie over each other.
const OVER = `(function(){var root=document.querySelector('#studioCanvas')||document.querySelector('.canvas-module').parentElement,z=root.getBoundingClientRect(),k=1920/z.width,all=[];
  root.querySelectorAll('.canvas-module').forEach(function(m){var t=m.dataset.moduleType,b=null;if(['head-piece','logo','box'].indexOf(t)<0)return;var n=m.querySelector('.ck-piece')||m,im=[].map.call(m.querySelectorAll('img'),function(i){return i.getBoundingClientRect()}).filter(function(x){return x.width>1});
    if(t==='box')b=m.getBoundingClientRect();else if(im.length&&!m.querySelector('.ck-name'))b={left:Math.min.apply(null,im.map(function(x){return x.left})),right:Math.max.apply(null,im.map(function(x){return x.right})),top:Math.min.apply(null,im.map(function(x){return x.top})),bottom:Math.max.apply(null,im.map(function(x){return x.bottom}))};
    else{var inner=n.querySelector('.ck-ico');if(inner)b=inner.getBoundingClientRect();else{var r=document.createRange();r.selectNodeContents(n.firstElementChild||n);b=r.getBoundingClientRect()}}
    var kind=(n.className||'').match(/is-([a-z]+)/);if(b.right-b.left>1)all.push({is:t==='head-piece'&&kind?kind[1]:t,x:(b.left-z.left)*k,y:(b.top-z.top)*k,r:(b.right-z.left)*k,b:(b.bottom-z.top)*k})});
  var out=[];all.forEach(function(a,i){all.slice(i+1).forEach(function(b){var w=Math.min(a.r,b.r)-Math.max(a.x,b.x),h=Math.min(a.b,b.b)-Math.max(a.y,b.y);if(w>6&&h>Math.max(6,Math.min(a.b-a.y,b.b-b.y)*0.3))out.push(a.is+' over '+b.is+' '+Math.round(w)+'x'+Math.round(h))})});
  return {over:out,things:all.map(function(a){return a.is}).sort()}})()`;
const hands = (s) => {
  const p = s.studio, its = {
    p,
    open: async (doc) => { const kept = await s.staff('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc }); assert.equal(kept.status, 200, JSON.stringify(kept.json)); await p.goto('/studio/?design=' + doc.id); await p.editor(); await p.until('the header', `document.querySelector('#studioCanvas .canvas-module')`); await s.sleep(500); },
    apart: async () => { await p.click(on('head')); await p.click('#easyPanel [data-easy="pieces"]'); await p.until('in pieces', `document.querySelector('${on('head__time')}')`); await s.sleep(300); },
    up: async () => { await p.js(`(function(b){if(b)b.click()})(document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]'))`); await p.until('the whole screen', `document.querySelector('#easyPanel details[data-fold="all"]')`); },
    airline: async (code) => { await its.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="list"]'); await choose(p, '#easyAirline', code); await s.sleep(700); },
    look: async (name) => { await p.click('.easy-under-picture button', name); await s.sleep(500); },
    whole: async () => { await p.js(`(function(b){if(b)b.click()})([].find.call(document.querySelectorAll('#easyPanel .easy-link'),function(n){return n.innerText==='Back to the whole section'}))`); await p.until('the whole header', `[].some.call(document.querySelectorAll('#easyPanel button'),function(n){return n.innerText==='Smaller'})`); },
    smaller: async (times) => { await its.whole(); for (let i = 0; i < times; i += 1) { await p.click('#easyPanel button', 'Smaller'); await s.sleep(250); } },
    clear: async (why, things) => { await p.js('document.fonts.ready.then(function(){return true})'); await s.sleep(300); const seen = await p.js(OVER); assert.deepEqual(seen.over, [], why); if (things) assert.deepEqual(seen.things.join(' '), things, why); },
    on: async (code) => { await p.saved(); await p.click('#easyPutOn'); await p.click('[data-tv-code="DESK24"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button'); const tv = await s.tv('DESK24', code); await tv.until('the header on the TV', `document.querySelectorAll('.canvas-module[data-module-type="head-piece"]').length>2`); await tv.js('document.fonts.ready.then(function(){return true})'); await s.sleep(800); assert.deepEqual((await tv.js(OVER)).over, [], 'on the TV at ' + code); }
  };
  return its;
};
const ALL = 'counters date logo sign time title', AC = 'airline box counters date logo time title';

test('by hand: taken apart on one day, another airline on another day; its counters deleted; one look smaller, and the TV at night', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const h = hands(s), p = s.studio;
  // (Wednesday 30 September has longer words than the day after New Year)
  await h.open(design('day', [head('AC'), list('AC'), sign(1, 4)]));
  await p.js(`(function(){var R=Date,by=Date.UTC(2026,8,30,15,0)-R.now();window.Date=class extends R{constructor(){if(arguments.length)super(...arguments);else super(R.now()+by)}static now(){return R.now()+by}}})()`);
  await h.apart(); await p.saved(); await p.goto('/studio/?design=day'); await p.editor(); await h.airline(''); await h.clear('another day', ALL); await h.airline('AC'); await h.clear('and back', AC);
  await h.open(design('counters', [head(), list(), sign(1, 4)])); await h.apart(); await h.up(); await p.click(on('sign1')); await p.click('#easyPanel [data-easy="delete"]'); await p.until('the sign is gone', `!document.querySelector('${on('sign1')}')`); await h.airline('AC'); await h.clear('no counters any more', 'airline box date logo time title');
  await h.open(design('look', [head(), list(), sign(1, 4)], {}, [night()])); await h.apart(); await h.look('Night'); await p.click(on('head__title')); await h.smaller(2);
  await h.look('The usual look'); await h.airline('AC'); await h.clear('the usual look', AC); await h.look('Night'); await h.clear('smaller at night', AC); await h.on('23:10:00');
  assert.deepEqual(s.errors, []);
});

test('by hand: a header from a screen with counters, own colours, another logo for every screen, and a typeface that was not read yet', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const h = hands(s), p = s.studio;
  await h.open(design('giver', [head(), list(), sign(1, 4)])); await h.apart(); await h.whole(); await p.click('#easyPanel button', 'Copy to another screen'); await s.sleep(300);
  await h.open(design('taker', [list('AC')])); await p.click('#easyPanel [data-easy="paste"]'); await s.sleep(700); await h.clear('from another screen', 'airline box date logo time title');
  await h.open(design('paint', [head('AC'), list('AC'), sign(1, 4)])); await h.apart(); await h.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="ck-colours"]').open=true`); await p.click('#easyPanel [data-choice="paintWay"][data-value="own"]'); await s.sleep(400); await p.click('#easyPanel [data-swatch="paint-band"][data-colour="#0b2545"]'); await s.sleep(400); await h.up(); await choose(p, '#easyPanel [data-pair="0"]', 'ar'); await s.sleep(700); await h.clear('own colours, then Arabic', AC);
  await h.open(design('logo', [head('AC'), list('AC'), sign(1, 4)])); await h.apart(); await p.click(on('head__airport')); await p.click('#easyPanel [data-easy="other-logo"]'); await p.until('the pictures', `document.querySelector('#studioDialog [data-pick-src*="media-library"]')`); await p.js(`document.querySelector('#studioDialog [data-pick-src*="media-library"]').click()`); await p.click('#easyPanel [data-easy="logo-everywhere"]'); await p.click('#easyDialog .easy-go', 'Use it'); await p.until('on every screen', `/has it now/.test(document.querySelector('#studioToast').innerText)`); await s.sleep(400); await h.clear('another logo', AC); await h.airline(''); await h.clear('another logo, then all airlines', ALL);
  await h.open(design('letters', [head('AC'), list('AC'), sign(1, 4)])); await h.apart(); await h.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="ck-letters"]').open=true`); await p.click('#easyPanel [data-ck-font="ac-nord-display"]'); await p.until('the typeface', `/AC Nord/.test(document.querySelector('${on('head__time')} .ck-piece').style.fontFamily)`); await h.airline(''); await h.clear('another typeface, then all airlines', ALL);
  assert.deepEqual(s.errors, []);
});

test('by hand: a piece staff had added is the one that is used, one they put elsewhere stays there, a full screen says what did not fit, and signs of counters share the place of one that goes', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const h = hands(s), p = s.studio, shows = (doc, what) => doc.modules.filter((one) => one.props.shows === what).length;
  await h.open(design('double', [head(), list(), sign(1, 4)])); await h.apart(); await h.up(); await p.click('#easyPanel [data-easy-add="head-piece"][data-shows="airline"]'); await s.sleep(400); await h.airline('AC'); await h.clear('one logo of the airline', AC); assert.equal(shows(await p.doc(() => true), 'airline'), 1);
  // at night the clock is at the foot: another layout leaves it there
  await h.open(design('foot', [head('AC'), list('AC'), sign(1, 4)], {}, [night()])); await h.apart(); await h.smaller(3);
  await h.look('Night'); await p.click(on('head__time')); await s.sleep(500); await p.drag(on('head__time'), 0, 620); await s.sleep(500); const clock = (doc) => doc.scenes.find((one) => one.id === 'night').overrides.head__time.layout, before = clock(await p.doc(() => true)); assert.ok(before.y > 60, JSON.stringify(before));
  await h.look('The usual look'); await h.up(); await p.click('#easyPanel [data-choice="arrange"][data-value="side"]'); assert.deepEqual(clock(await p.doc((d) => d.canvas.arrange === 'side')), before);
  const lines = Array.from({ length: 51 }, (_, i) => ({ id: 'line' + i, type: 'box', enabled: true, order: 10 + i, props: {}, layout: { x: 3 + i, y: 92, w: 0.6, h: 4 } }));
  await h.open(design('full', [head(), list(), sign(1, 4)].concat(lines))); await h.apart(); await h.airline('AC'); await p.until('what did not fit', `/A screen holds 60 things at most\\. The line did not fit\\./.test(document.querySelector('#studioToast').innerText)`); const doc = await p.doc(() => true); assert.deepEqual([doc.modules.length, shows(doc, 'airline'), shows(doc, 'sign')], [60, 1, 0]);
  await h.open(design('signs', [list(), sign(1, 2, { x: 2, y: 60, w: 30.67, h: 28 }), sign(3, 4, { x: 34.67, y: 60, w: 30.66, h: 28 }), sign(5, 6, { x: 67.33, y: 60, w: 30.67, h: 28 })])); await p.click(on('sign3')); await p.click('#easyPanel [data-easy="delete"]');
  const left = await p.doc((d) => !d.modules.some((one) => one.id === 'sign3')); assert.deepEqual(['sign1', 'sign5'].map((id) => { const at = left.modules.find((one) => one.id === id).layout; return [Math.round(at.x), Math.round(at.w), at.y, at.h]; }), [[2, 47, 60, 28], [51, 47, 60, 28]]);
  assert.deepEqual(s.errors, []);
});

test('by hand: the tab switched off, words staff typed for the counters, a band made higher and then the whole header moved, and a piece put elsewhere in one look: each stays', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const h = hands(s), p = s.studio, shows = (doc, what) => doc.modules.filter((one) => one.props.shows === what), ground = async () => { await h.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="head__ground"]'); };
  // the tab off: the word Check-in is a piece of its own, and stays with another airline
  await h.open(design('tab', [head('AC'), list('AC'), sign(1, 4)], {}, [night()])); await h.apart(); await ground(); await p.click('#easyPanel [data-onoff="showTitle"]'); await p.doc((d) => d.modules.find((one) => one.id === 'head__ground').props.showTitle === false);
  await h.airline('PD'); assert.equal(shows(await p.doc(() => true), 'title').length, 1); await h.clear('without the tab', 'airline box counters date logo time title'); await h.airline(''); assert.equal(shows(await p.doc(() => true), 'title').length, 1); await h.clear('for every airline', ALL);
  // a header that had no word before it was taken apart gets none
  const bare = design('bare', [head('AC'), list('AC'), sign(1, 4)]); bare.modules[0].props.showTitle = false; await h.open(bare); await h.apart(); assert.equal(shows(await p.doc(() => true), 'title').length, 0); await h.airline('PD'); assert.equal(shows(await p.doc(() => true), 'title').length, 0);
  // their words for the counters, on a screen with no counter sign
  const typed = design('typed', [head('AC'), list('AC')]); typed.modules[0].props.counters = { en: 'Bag drop', fr: 'D\u00e9p\u00f4t bagages' }; await h.open(typed); await h.apart();
  for (const code of ['PD', 'JX', '', 'AC']) { await h.airline(code); assert.deepEqual(shows(await p.doc(() => true), 'counters').map((one) => one.props.counters), [{ en: 'Bag drop', fr: 'D\u00e9p\u00f4t bagages' }], code || 'all'); await h.clear('their words, ' + code); }
  // the band alone higher, then all of it lower and smaller
  await h.open(design('taller', [head(), list('', { x: 2, y: 44, w: 96, h: 26 }), sign(1, 4, { x: 2, y: 72, w: 96, h: 26 })])); await h.apart(); await ground(); await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`); await p.type('[data-place="h"]', '281'); await p.key('Tab'); await p.doc((d) => d.modules.find((one) => one.id === 'head__ground').layout.h > 25.9);
  await h.smaller(2); await p.saved(); await p.goto('/studio/?design=taller'); await p.editor(); await h.airline('AC'); await h.clear('higher, then smaller', AC); await h.airline(''); await h.clear('and for every airline', ALL);
  // a piece they added, at the foot of the screen at night only
  await h.open(design('foot2', [head(), list(), sign(1, 4)], {}, [night()])); await h.apart(); await h.up(); await p.click('#easyPanel [data-easy-add="head-piece"][data-shows="airline"]'); await s.sleep(400); const id = shows(await p.doc(() => true), 'airline')[0].id;
  await h.look('Night'); await p.click(on(id)); await s.sleep(500); await p.drag(on(id), 0, 620); await s.sleep(500); const at = (doc) => doc.scenes.find((one) => one.id === 'night').overrides[id].layout, before = at(await p.doc(() => true)); assert.ok(before.y > 60, JSON.stringify(before));
  await h.look('The usual look'); await h.airline('AC'); assert.deepEqual(at(await p.doc(() => true)), before); await h.clear('in its own place in the usual look', AC);
  assert.deepEqual(s.errors, []);
});

test('by hand: a full screen says all that did not fit, and it comes when there is room; of two typefaces the last one pressed counts', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const h = hands(s), p = s.studio, shows = (doc, what) => doc.modules.filter((one) => one.props.shows === what), lines = Array.from({ length: 51 }, (_, i) => ({ id: 'line' + i, type: 'box', enabled: true, order: 10 + i, props: {}, layout: { x: 3 + i, y: 92, w: 0.6, h: 4 } }));
  await h.open(design('fullnight', [head(), list(), sign(1, 4)].concat(lines), {}, [night()])); await h.apart(); await h.look('Night'); await h.airline('AC');
  await p.until('all that did not fit', `/A screen holds 60 things at most\\. The airline and the line did not fit\\./.test(document.querySelector('#studioToast').innerText)`);
  const full = (await p.doc(() => true)).scenes.find((one) => one.id === 'night').overrides.head__ground.props.laid; assert.deepEqual([full.pieces.airline, full.pieces.line], [undefined, undefined]);
  await h.look('The usual look'); for (const i of [0, 1, 2, 3]) { await p.click('#easyPanel [data-line="line' + i + '"]').catch(async () => { await h.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="line' + i + '"]'); }); await p.click('#easyPanel [data-easy="delete"]'); await s.sleep(200); }
  await h.look('Night'); await h.airline('WS'); await h.clear('with room again'); const now = await p.doc(() => true); assert.deepEqual([shows(now, 'airline').length, now.modules.filter((one) => one.type === 'box' && !/^line/.test(one.id)).length], [1, 1]);
  // (the first typeface comes late)
  await h.open(design('late', [head('AC'), list('AC'), sign(1, 4)])); await h.apart(); await h.up(); await p.js(`document.querySelector('#easyPanel details[data-fold="ck-letters"]').open=true`);
  await p.js(`(function(){var load=document.fonts.load.bind(document.fonts),first=true;document.fonts.check=function(){return false};document.fonts.load=function(one){var late=/ossibility/i.test(one)?1500:0;return new Promise(function(go){setTimeout(go,late)}).then(function(){return load(one)})};return 1})()`);
  await p.click('[data-ck-font="possibility"]'); await p.click('[data-ck-font="cabinet"]'); await p.doc((d) => d.canvas.font === 'cabinet'); await s.sleep(2200); assert.equal((await p.doc(() => true)).canvas.font, 'cabinet');
  assert.deepEqual(s.errors, []);
});
