'use strict';
// EVERYTHING ON THE SCREEN, AS A LIST (v24324). What lies under another part is
// picked in a list, the one in front first; it goes one step forward or back; and
// a picture is dropped on the screen from the computer. All of it is done here as
// staff do it, in a browser without a window (tests/render/studio-browser.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { open } = require('./render/studio-browser.js');

const STUDIO = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'studio.js'), 'utf8');
const part = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';

async function gateOne(s) {
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  const up = () => p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(u)u.click();})()`);
  return { p, up,
    lines: () => p.js(`[].map.call(document.querySelectorAll('#easyPanel details[data-fold="all"] [data-line]'),function(b){return b.dataset.line+(b.classList.contains('is-inside')?' in':'')})`),
    drawn: () => p.js(`[].map.call(document.querySelectorAll('#studioCanvas .canvas-module'),function(n){return n.dataset.moduleId})`),
    title: () => p.js(`document.querySelector('#easyPanel h2').textContent`),
    here: () => p.js(`[].map.call(document.querySelectorAll('#easyPanel .easy-steps + h3 + .easy-lines [data-line]'),function(b){return b.dataset.line})`),
    toast: () => p.js(`document.querySelector('#studioToast').innerText`),
    box: (id) => p.js(`(function(){var r=document.querySelector('${part(id)}').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()`) };
}

test('by hand: the list has every part, the one in front first, and picks what lies under another; a card taken apart is one line with its own under it', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, lines, drawn, title, here, toast, box } = await gateOne(s);
  assert.equal(await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open`), false);
  await p.click('#easyPanel details[data-fold="all"] summary');
  const all = (await drawn()).reverse(); assert.ok(all.length > 12); assert.deepEqual(await lines(), all);
  // the thing of a line has a line round it on the picture, and nothing is changed by looking
  const [x, y] = await p.js(`(function(){var r=document.querySelector('#easyPanel [data-line="gate0-time"]').getBoundingClientRect();return [r.left+40,r.top+10]})()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const mark = () => p.js(`(function(){var m=document.querySelectorAll('#studioCanvas .is-pointed');if(m.length!==1)return m.length;var r=m[0].getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)})()`);
  assert.deepEqual(await mark(), (await box('gate0-time')).map(Math.round));
  // (the picture draws itself again, with every minute and every language: the line stays)
  await p.js(`(function(){document.querySelector('#studioCanvas .canvas-module').dataset.old='1';window.dispatchEvent(new Event('resize'));})()`); await p.until('drawn again', `!document.querySelector('#studioCanvas [data-old]')`);
  assert.deepEqual(await mark(), (await box('gate0-time')).map(Math.round));
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); assert.equal(await mark(), 0);
  // the photo lies under everything: picked in the list, and what stands on its middle is offered
  await p.click('#easyPanel [data-line="gate0-photo"]'); assert.equal(await title(), 'City photo');
  // (its line on the picture is gone. Where the letters are wider the mouse rests on a
  // line of "Also in this place" now, and that thing has one: as it should be)
  assert.equal(await p.js(`!!document.querySelector('${part('gate0-photo')}.is-pointed')`), false);
  const middle = await here(); assert.ok(middle.length && !middle.includes('gate0-photo'));
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); assert.equal(await mark(), 0);
  await up(); assert.equal(await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open`), true, 'the list stays open'); assert.equal(await mark(), 0);
  // a card in pieces
  await p.click(part('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); let doc = await p.doc((d) => d.sections && d.sections.length === 1);
  await p.click('#easyPanel [data-together="whole"]'); assert.match(await p.js(`document.querySelector('#easyPanel').innerText`), /They move together\. Pick one to change it alone\./);
  assert.deepEqual(await p.js(`[].map.call(document.querySelectorAll('#easyPanel [data-line]'),function(b){return b.dataset.line})`), ['gate0-time__title', 'gate0-time__value', 'gate0-time__box']);
  await up(); const at = (await lines()).indexOf('section:s1'); assert.deepEqual((await lines()).slice(at, at + 4), ['section:s1', 'gate0-time__title in', 'gate0-time__value in', 'gate0-time__box in']); assert.equal(new Set(await lines()).size, (await lines()).length, 'each of them once');
  await p.click('#easyPanel [data-line="section:s1"]'); assert.equal(await title(), 'Time'); await up();
  // its ground lies under its number: picked in the list and pulled by its middle, it is the ground that moves
  await p.click('#easyPanel [data-line="gate0-time__box"]'); assert.equal(await title(), 'Colour box');
  const was = doc.modules.find((m) => m.id === 'gate0-time__box').layout, value = doc.modules.find((m) => m.id === 'gate0-time__value').layout;
  // (a press alone picks what is on top, as ever: then it is picked in the list again)
  // (that thing alone, for another one of its card was picked; not the whole card)
  const alone = () => p.js(`!!document.querySelector('#easyPanel [data-easy="front"]')`);
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.click(part('gate0-time__value')); assert.equal(await title(), 'Time'); assert.equal(await alone(), true);
  await up(); await p.click('#easyPanel [data-line="gate0-time__box"]'); assert.equal(await title(), 'Colour box');
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.drag(part('gate0-time__value'), 0, -60);
  doc = await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time__box').layout.y < was.y - 3); assert.deepEqual(doc.modules.find((m) => m.id === 'gate0-time__value').layout, value); assert.equal(await title(), 'Colour box');
  // a press alone picks what is on top, as ever
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.click(part('gate0-time__value')); assert.equal(await title(), 'Time');
  // hidden, it is no longer in the list, and stands under "Not on the picture"
  await p.click('#easyPanel [data-easy="hide"]'); assert.equal((await lines()).includes('gate0-time__value in'), false); assert.match(await p.js(`document.querySelector('.easy-hidden').innerText`), /Time/);
  assert.deepEqual(s.errors, []); assert.equal(typeof (await toast()), 'string');
});

test('by hand: what was picked in the list is pulled from under another only while it stays picked; a whole card too; a double click still opens the words', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, lines, title, drawn } = await gateOne(s);
  const rest = () => p.js('new Promise(function(go){setTimeout(go,500)})'), at = async (id) => (await p.doc(() => true)).modules.find((m) => m.id === id).layout, line = async (id) => { await up(); await p.click('#easyPanel [data-line="' + id + '"]'); };
  await p.click('#easyPanel details[data-fold="all"] summary');
  // the photo fills the screen and cannot move: the card on it is the one that is pulled
  await p.click(part('gate0-time')); await p.key('ArrowUp'); await p.doc(() => true);
  await line('gate0-photo'); await rest(); let was = await at('gate0-time'); await p.drag(part('gate0-time'), 0, -40); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time').layout.y < was.y - 3); assert.equal(await title(), 'Time');
  await p.click('#easyUndo');
  // a Colour box under the card: picked in the list it moves, picked on the picture later the card does
  await up(); await p.click('#easyPanel [data-easy-add="box"]'); let doc = await p.doc((d) => d.modules.some((m) => m.type === 'box' && /^module/.test(m.id))); const mine = doc.modules.find((m) => m.type === 'box' && /^module/.test(m.id)).id, card = doc.modules.find((m) => m.id === 'gate0-time').layout;
  await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`); for (const [key, value] of [['w', 19.2 * (card.w + 3)], ['h', 10.8 * (card.h + 2)], ['x', 19.2 * (card.x - 1.5)], ['y', 10.8 * (card.y - 1)]]) { await p.type('#easyPanel [data-place="' + key + '"]', String(Math.round(value))); await p.key('Tab'); }
  await p.click('#easyPanel [data-easy="back"]'); doc = await p.doc((d) => d.modules.find((m) => m.id === mine).order < d.modules.find((m) => m.id === 'gate0-time').order);
  was = await at('gate0-time'); let box = await at(mine); await line(mine); await rest(); await p.drag(part('gate0-time'), 0, -40); await p.doc((d) => d.modules.find((m) => m.id === mine).layout.y < box.y - 3); assert.deepEqual(await at('gate0-time'), was);
  await up(); await rest(); const edge = await p.js(`(function(){var r=document.querySelector('${part(mine)}').getBoundingClientRect();return [r.left+4,r.top+4]})()`); await p.press(edge[0], edge[1]); assert.equal(await title(), 'Colour box');
  box = await at(mine); await rest(); await p.drag(part('gate0-time'), 0, -30); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time').layout.y < was.y - 2); assert.deepEqual(await at(mine), box); assert.equal(await title(), 'Time');
  // a card in pieces with the box over all of it: its line is picked, all of it is pulled
  await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.sections && d.sections.length === 1); await line(mine); await p.click('#easyPanel [data-easy="front"]'); assert.equal((await drawn()).pop(), mine);
  await line('section:s1'); assert.equal(await p.js(`!!document.querySelector('#easyPanel [data-together="apart"]')`), true); await rest(); box = await at(mine); was = await at('gate0-time__box'); const word = await at('gate0-time__title'); await p.drag(part(mine), 0, -40);
  await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time__box').layout.y < was.y - 3); assert.deepEqual(await at(mine), box); assert.ok((await at('gate0-time__title')).y < word.y - 3);
  await rest(); await p.click(part(mine)); assert.equal(await title(), 'Colour box'); assert.equal((await p.js(`document.querySelectorAll('#easyPanel [data-together="apart"]').length`)), 0);
  // one thing left of the card: a line as any other, that picks it
  await line('gate0-time__box'); await p.click('#easyPanel [data-easy="hide"]'); await p.click('#easyPanel [data-line="gate0-time__title"]'); await p.click('#easyPanel [data-easy="hide"]');
  assert.ok((await lines()).includes('gate0-time__value')); assert.equal((await lines()).some((l) => /^section:/.test(l)), false); await p.click('#easyPanel [data-line="gate0-time__value"]'); assert.equal(await title(), 'Time');
  // words on the photo, with the photo picked in the list: a double click puts the cursor in them
  await up(); await p.click('#easyPanel [data-easy-add="text"]'); await p.doc((d) => d.modules.some((m) => m.type === 'text')); const words = (await p.doc(() => true)).modules.find((m) => m.type === 'text').id;
  await line('gate0-photo'); await rest(); const [x, y] = await p.js(`(function(){var r=document.querySelector('${part(words)}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); await p.press(x, y); await p.press(x, y);
  await p.until('the cursor is in the words', `document.activeElement&&document.activeElement.tagName==='TEXTAREA'`);
  // and so with a box under them, that could be pulled
  const on = await at(words); await line(mine); await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`); for (const [key, value] of [['w', 19.2 * Math.min(90, on.w + 4)], ['h', 10.8 * (on.h + 6)], ['x', 19.2 * Math.max(2, on.x - 2)], ['y', 10.8 * (on.y - 3)]]) { await p.type('#easyPanel [data-place="' + key + '"]', String(Math.round(value))); await p.key('Tab'); }
  await p.click('#easyPanel [data-easy="behind"]'); await up(); await line(mine); await rest(); await p.press(x, y); await p.press(x, y);
  await p.until('the cursor is in the words again', `document.activeElement&&document.activeElement.tagName==='TEXTAREA'`);
  assert.deepEqual(s.errors, []);
});

test('by hand: what is hidden of a card goes with it to the front, and is on it again when it is shown', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, drawn } = await gateOne(s);
  const order = async () => (await p.doc(() => true)).modules.slice().sort((a, b) => a.order - b.order).map((m) => m.id);
  await p.click(part('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.sections && d.sections.length === 1);
  await up(); await p.click('#easyPanel details[data-fold="all"] summary'); await p.click('#easyPanel [data-line="gate0-time__title"]'); await p.click('#easyPanel [data-easy="hide"]');
  const first = await order(), its = first.filter((id) => id.startsWith('gate0-time__'));
  for (const what of ['front', 'behind', 'forward', 'forward', 'back']) { await p.click('#easyPanel [data-line="section:s1"]'); await p.click('#easyPanel [data-together="' + what + '"]'); const now = await order(); assert.deepEqual(now.filter((id) => id.startsWith('gate0-time__')), its, what); const from = now.indexOf(its[0]); assert.deepEqual(now.slice(from, from + 3), its, what + ': still side by side'); await up(); }
  await p.js(`[].slice.call(document.querySelectorAll('#easyPanel .easy-hidden button')).pop().click()`); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time__title').enabled !== false);
  const now = await drawn(); assert.ok(now.indexOf('gate0-time__title') > now.indexOf('gate0-time__box'), 'its title is on its ground');
  assert.deepEqual(s.errors, []);
});

test('by hand: one step forward and one back go past the next thing that it touches, a card as one; to the front and to the back go all the way', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, drawn, toast } = await gateOne(s);
  const line = async () => (await p.doc(() => true)).modules.slice().sort((a, b) => a.order - b.order).map((m) => m.id);
  const press = async (what) => { const button = '#easyPanel [data-easy="' + what + '"],#easyPanel [data-together="' + what + '"]'; await p.click(button); assert.equal(await p.js(`document.activeElement===document.querySelector('${button}')`), true, 'the button keeps the cursor'); return toast(); };
  await p.click(part('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.sections && d.sections.length === 1);
  // within its own card it goes past one thing at a time
  await p.click('#easyPanel [data-line="gate0-time__box"]'); const first = await line();
  assert.equal(await press('forward'), 'Now in front of “Time”.'); assert.equal(await press('forward'), 'Now in front of “Title of Time”.');
  let now = await line(); assert.ok(now.indexOf('gate0-time__box') === now.indexOf('gate0-time__title') + 1); assert.deepEqual(await drawn(), now, 'drawn in that order');
  assert.equal(await press('forward'), 'Nothing lies over it.'); assert.deepEqual(await line(), now);
  await press('back'); await press('back'); assert.deepEqual(await line(), first, 'and back where it was');
  assert.equal(await press('back'), 'Now behind “City photo”.'); assert.equal((await line())[0], 'gate0-time__box'); assert.equal(await press('back'), 'Nothing lies under it.');
  await press('front'); assert.equal((await line()).pop(), 'gate0-time__box'); await press('behind'); now = await line(); assert.ok(now.indexOf('gate0-time__box') < now.indexOf('gate0-time__value') && now.indexOf('gate0-time__box') > now.indexOf('gate0-photo'), 'to the back: first under its own');
  // the whole card, and the photo that goes past it: past all of it at once
  await p.click('#easyPanel [data-together="whole"]'); assert.equal(await press('back'), 'Now behind “City photo”.');
  now = await line(); assert.deepEqual(now.slice(0, 4), ['gate0-time__box', 'gate0-time__value', 'gate0-time__title', 'gate0-photo']);
  await up(); await p.click('#easyPanel details[data-fold="all"] summary'); await p.click('#easyPanel [data-line="gate0-photo"]');
  assert.equal(await press('back'), 'Now behind “Time”.'); assert.equal((await line())[0], 'gate0-photo');
  // one undo is one press
  await p.click('#easyUndo'); await p.doc((d) => d.modules.slice().sort((a, b) => a.order - b.order)[0].id === 'gate0-time__box');
  // in another look the order is not changed, and what lies in the same place is still offered
  await p.click('.easy-under-picture button', 'Cancelled'); await up(); await p.click('#easyPanel [data-line="gate0-photo"]');
  assert.equal(await p.js(`document.querySelectorAll('#easyPanel .easy-steps').length`), 0); assert.ok(await p.js(`document.querySelectorAll('#easyPanel [data-line]').length`) > 0);
  assert.deepEqual(s.errors, []);
});

test('by hand: a picture dropped on the screen: one more in its own shape, in place of another, into a box, as a logo; a large photo is sent smaller, and a file that is no picture changes nothing', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, toast, title } = await gateOne(s);
  // a file as the browser hands it over, let go at a place on the screen
  const drop = (at, w, h, type) => p.js(`(async function () {
    var sheet = document.createElement('canvas'); sheet.width = ${Number(w)}; sheet.height = ${Number(h)}; var pen = sheet.getContext('2d'); pen.fillStyle = '#148c8c'; pen.fillRect(0, 0, sheet.width, sheet.height);
    var blob = ${type === 'text/plain'} ? new Blob(['words'], { type: 'text/plain' }) : await new Promise(function (go) { sheet.toBlob(go, ${type === 'image/png'} ? 'image/png' : 'image/jpeg', .9); });
    var data = new DataTransfer(); data.items.add(new File([blob], 'My harbour.jpg', { type: blob.type }));
    var node = document.elementFromPoint(${Number(at[0])}, ${Number(at[1])}), said = [];
    ['dragover', 'drop'].forEach(function (name) { var event = new DragEvent(name, { bubbles: true, cancelable: true, clientX: ${Number(at[0])}, clientY: ${Number(at[1])}, dataTransfer: data }); node.dispatchEvent(event); said.push(event.defaultPrevented); if (name === 'dragover') said.push(document.querySelector('#studioDrop').hidden ? '' : document.querySelector('#studioDrop').textContent); });
    return said.concat(document.querySelector('#studioDrop').hidden);
  })()`);
  const middle = (id, fx, fy) => p.js(`(function(){var r=document.querySelector('${part(id)}').getBoundingClientRect();return [r.left+r.width*${Number(fx || 0.5)},r.top+r.height*${Number(fy || 0.5)}]})()`);
  const images = (d) => d.modules.filter((m) => m.type === 'image'), one = (d, id) => d.modules.find((m) => m.id === id);
  const size = (address) => p.js(`new Promise(function (go) { var i = new Image(); i.onload = function () { go([i.naturalWidth, i.naturalHeight]); }; i.onerror = function () { go(null); }; i.src = document.querySelector('[data-module-id="${address}"] img').src; })`);
  // on the background of the screen: one more, in its own shape, with its middle where it was let go
  const spot = await middle('gate0-photo', 0.3, 0.6);
  assert.deepEqual(await drop(spot, 6000, 1500, 'image/jpeg'), [true, 'Drop it here: one more picture', true, true]);
  let doc = await p.doc((d) => images(d).length === 1), mine = images(doc)[0];
  assert.ok(Math.abs(mine.layout.w * 16 / (mine.layout.h * 9) - 4) < 0.05, 'four times as wide as high: ' + JSON.stringify(mine.layout));
  assert.ok(Math.abs(mine.layout.x + mine.layout.w / 2 - 30) < 0.5 && Math.abs(mine.layout.y + mine.layout.h / 2 - 60) < 0.5, JSON.stringify(mine.layout)); assert.equal(await title(), 'Picture');
  assert.deepEqual(await size(mine.id), [3840, 960], 'no larger than the largest TV');
  // on that picture: in its place, and a small one is sent as it is
  const layout = mine.layout, src = mine.props.src;
  assert.equal((await drop(await middle(mine.id), 300, 200, 'image/png'))[1], 'Drop it here: in place of this one');
  doc = await p.doc((d) => images(d)[0].props.src !== src); assert.equal(images(doc).length, 1); assert.deepEqual(images(doc)[0].layout, layout); assert.match(images(doc)[0].props.src, /\.png$/); assert.deepEqual(await size(mine.id), [300, 200]);
  // on a Colour box: behind what stands on it
  await p.until('said', `document.querySelector('#studioToast').innerText==='The picture is on the screen.'`);
  assert.equal((await drop(await middle('gate0-band', 0.45, 0.06), 400, 300, 'image/jpeg'))[1], 'Drop it here: into this box');
  doc = await p.doc((d) => !!(one(d, 'gate0-band').props.behind || {}).picture); assert.equal(images(doc).length, 1); assert.equal(await title(), 'Colour box');
  // on a logo: that logo
  assert.equal((await drop(await middle('gate0-airport'), 400, 300, 'image/jpeg'))[1], 'Drop it here: in place of this one'); await p.doc((d) => !!one(d, 'gate0-airport').props.src);
  // words are no picture; beside the screen the file is not taken, and the Studio is not left for it
  doc = await p.doc(() => true); const before = JSON.stringify(doc.modules);
  await drop(spot, 10, 10, 'text/plain'); assert.equal(await toast(), 'A picture is a PNG, JPEG, SVG, WebP or GIF file.');
  assert.deepEqual(await drop([5, 5], 100, 100, 'image/png'), [true, '', true, true]);
  assert.equal(JSON.stringify((await p.doc(() => true)).modules), before); assert.equal(await p.js('location.pathname'), '/studio/');
  // one undo takes the last one off
  await p.click('#easyUndo'); await p.doc((d) => !one(d, 'gate0-airport').props.src); await up();
  // on a picture as large as the screen: one more on it, and the large one stays
  await up(); await p.click('#easyPanel details[data-fold="all"] summary'); await p.click('#easyPanel [data-line="' + mine.id + '"]'); await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`);
  for (const [key, value] of [['x', 0], ['y', 0], ['w', 1920], ['h', 1080]]) { await p.type('#easyPanel [data-place="' + key + '"]', String(value)); await p.key('Tab'); }
  await p.doc((d) => one(d, mine.id).layout.w > 95 && one(d, mine.id).layout.h > 95); const large = one(await p.doc(() => true), mine.id).props.src;
  assert.equal((await drop(spot, 200, 200, 'image/png'))[1], 'Drop it here: one more picture'); doc = await p.doc((d) => images(d).length === 2); assert.equal(one(doc, mine.id).props.src, large);
  await p.click('#easyUndo'); await p.doc((d) => images(d).length === 1);
  assert.deepEqual(s.errors, []);
});

// a file let go on the screen, with bytes of its own
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4); return out; };
const number = (...all) => { const out = Buffer.alloc(all.length * 4); all.forEach((one, i) => out.writeUInt32BE(one, i * 4)); return out; };
// (of black and white alone, one bit each, as a scan is)
function png(w, h, more) {
  const row = Math.ceil(w / 8) + 1, lines = Buffer.alloc(row * h); let seed = 11;
  for (let i = 0; i < lines.length; i++) { seed = (seed * 16807) % 2147483647; lines[i] = i % row ? (more ? 255 : seed & 255) : 0; }
  const head = Buffer.concat([number(w, h), Buffer.from([1, 0, 0, 0, 0])]), data = zlib.deflateSync(lines), frame = (n) => chunk('fcTL', Buffer.concat([number(n, w, h, 0, 0), Buffer.from([0, 1, 0, 1, 0, 0])]));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)].concat(more ? [chunk('acTL', number(2, 0)), frame(0)] : [], [chunk('IDAT', data)], more ? [frame(1), chunk('fdAT', Buffer.concat([number(2), data])), chunk('tEXt', Buffer.concat([Buffer.from('Note\0'), Buffer.alloc(900000, 65)]))] : [], [chunk('IEND', Buffer.alloc(0))]));
}
async function dropper(s, p) {
  // (what the page says, all of it; and an upload takes as long as we like)
  await p.js(`(function(){window.slow=0;window.said=[];var was=window.fetch,t=document.querySelector('#studioToast');window.fetch=function(a,b){return /media-library\\/upload/.test(String(a&&a.url||a))?new Promise(function(go){setTimeout(go,window.slow)}).then(function(){return was(a,b)}):was(a,b)};new MutationObserver(function(){window.said.push(t.textContent)}).observe(t,{childList:true,characterData:true,subtree:true});})()`);
  const spot = (id, fx, fy) => p.js(`(function(){var r=document.querySelector('${part(id)}').getBoundingClientRect();return [r.left+r.width*${Number(fx)},r.top+r.height*${Number(fy)}]})()`);
  // files: [{ name, type, bytes }]; without bytes a picture of 400 x 200 is drawn
  const drop = (at, files) => p.js(`(async function(){
    var given = JSON.parse(decodeURIComponent(escape(atob('${Buffer.from(JSON.stringify((files || [{}]).map((f) => ({ name: f.name || 'a.jpg', type: f.type || 'image/jpeg', bytes: f.bytes ? f.bytes.toString('base64') : '' })))).toString('base64')}')))), data = new DataTransfer();
    for (var one of given) { var blob = one.bytes ? new Blob([Uint8Array.from(atob(one.bytes), function (c) { return c.charCodeAt(0); })], { type: one.type }) : await new Promise(function (go) { var c = document.createElement('canvas'); c.width = 400; c.height = 200; c.getContext('2d').fillRect(0, 0, 400, 200); c.toBlob(go, one.type); }); data.items.add(new File([blob], one.name, { type: one.type })); }
    window.said.length = 0; document.elementFromPoint(${Number(at[0])}, ${Number(at[1])}).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: ${Number(at[0])}, clientY: ${Number(at[1])}, dataTransfer: data })); return true;
  })()`);
  const said = () => p.js('window.said.slice()'), heard = (words) => p.until('said: ' + words, `window.said.indexOf(atob('${Buffer.from(words).toString('base64')}'))!==-1`);
  // a place on the photo behind it all (on the empty ground without one) where nothing else lies, with room round it
  const free = (round) => p.js(`(function(){var room=(document.querySelector('#studioCanvas .cm-room')||document.querySelector('#studioCanvas')).getBoundingClientRect(),m=${Number(round || 0.02)};for(var y=m;y<=1-m;y+=.02)for(var x=m;x<=1-m;x+=.02){var n=document.elementFromPoint(room.left+room.width*x,room.top+room.height*y),b=n&&n.closest('#studioCanvas .canvas-module');if(b?b.dataset.moduleId==='gate0-photo':n&&n.closest('#studioCanvas'))return [room.left+room.width*x,room.top+room.height*y];}return null;})()`);
  // a place on a part where nothing covers it
  const onto = (id) => p.js(`(function(){var m=document.querySelector('${part(id)}'),r=m.getBoundingClientRect();for(var y=.1;y<1;y+=.1)for(var x=.1;x<1;x+=.1){var n=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y);if(n&&n.closest('#studioCanvas .canvas-module')===m)return [r.left+r.width*x,r.top+r.height*y];}return null;})()`);
  return { spot, free, onto, drop, said, heard, slow: (ms) => p.js('window.slow=' + Number(ms)) };
}
const images = (d) => d.modules.filter((m) => m.type === 'image');

test('by hand: while a dropped picture is on its way staff go on: a step back, words being typed, a part being pulled, another look, the way home; nothing is lost and nothing is said that is not so', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up } = await gateOne(s), d = await dropper(s, p), kept = () => p.doc(() => true);
  const time = async () => (await kept()).modules.find((m) => m.id === 'gate0-time').layout;
  // a step back
  await p.click(part('gate0-weather')); await p.click('#easyPanel [data-easy="hide"]'); await p.doc((doc) => doc.modules.find((m) => m.id === 'gate0-weather').enabled === false);
  // (the picture was the last thing they did: that is what the first press takes back, and what was done before it stays)
  const weather = async () => (await kept()).modules.find((m) => m.id === 'gate0-weather').enabled !== false, off = () => p.js(`[document.querySelector('#easyUndo').disabled,document.querySelector('#easyRedo').disabled]`), rest = (ms) => p.js('new Promise(function(go){setTimeout(go,' + Number(ms) + ')})');
  await d.slow(900); await d.drop(await d.free()); await p.click('#easyUndo'); await d.heard('The picture is not put on the screen.'); assert.equal(await weather(), false); await rest(1500); assert.equal(images(await kept()).length, 0); assert.equal((await d.said()).includes('The picture is on the screen.'), false);
  await p.click('#easyUndo'); await p.doc((one) => one.modules.find((m) => m.id === 'gate0-weather').enabled !== false); assert.deepEqual(await off(), [true, false]);
  // with nothing else to take back the button works too
  await d.drop(await d.free()); assert.equal((await off())[0], false); await p.click('#easyUndo'); assert.equal((await off())[0], true); await rest(1300); assert.deepEqual(await off(), [true, false], 'Redo still has what was taken back'); await p.click('#easyRedo'); await p.doc((one) => one.modules.find((m) => m.id === 'gate0-weather').enabled === false);
  // something done after the drop, and taken back: Redo keeps it, and the picture is not put over it without a word
  await up(); await d.drop(await d.free()); await p.click(part('gate0-status')); await p.click('#easyPanel [data-easy="hide"]'); await p.click('#easyUndo'); await d.heard('The picture is with your pictures. It is not on the screen.'); assert.equal(images(await kept()).length, 0); assert.deepEqual(await off(), [false, false]); await p.click('#easyRedo'); await p.doc((one) => one.modules.find((m) => m.id === 'gate0-status').enabled === false);
  // and one that came on is one step
  await up(); await d.slow(0); await d.drop(await d.free()); let doc = await p.doc((one) => images(one).length === 1); await d.heard('The picture is on the screen.'); await d.slow(1200);
  // words being typed: they stay in hand, and Backspace takes a letter
  await up(); await p.click('#easyPanel [data-easy-add="text"]'); await p.until('the words', `!!document.querySelector('#easyPanel textarea')`); const words = (await p.doc((one) => one.modules.some((m) => m.type === 'text'))).modules.find((m) => m.type === 'text').id;
  await d.drop(await d.free()); await p.js(`(function(){var n=document.querySelector('#easyPanel textarea');n.focus();n.value='Please wa';n.dispatchEvent(new Event('input',{bubbles:true}));})()`); await p.doc((one) => images(one).length === 2);
  assert.deepEqual(await p.js(`[document.activeElement.tagName,document.activeElement.value]`), ['TEXTAREA', 'Please wa']); await p.key('Backspace'); doc = await p.doc((one) => JSON.stringify(one.modules.find((m) => m.id === words).props.text).includes('Please w"')); assert.equal(images(doc).length, 2);
  // a part being pulled
  await up(); await p.js('new Promise(function(go){setTimeout(go,500)})'); const was = await time(), c = await d.spot('gate0-time', 0.5, 0.5), mouse = (type, y, down) => p.send('Input.dispatchMouseEvent', { type, x: c[0], y, button: 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  await d.slow(400); await d.drop(await d.free()); await mouse('mousePressed', c[1], true); await mouse('mouseMoved', c[1] - 20, true); await mouse('mouseMoved', c[1] - 60, true); await p.js('new Promise(function(go){setTimeout(go,1200)})'); assert.equal(images(await kept()).length, 2, 'it waits for the hand'); await mouse('mouseReleased', c[1] - 60, false);
  doc = await p.doc((one) => images(one).length === 3); assert.ok(doc.modules.find((m) => m.id === 'gate0-time').layout.y < was.y - 3);
  // another look by then, or the page with all screens: it is not put on, and that is what is said
  for (const away of ['.easy-under-picture [data-choice="look"][data-value="gate-cancelled"]', '#easyHome']) { await d.slow(700); await d.drop(await d.free()); await p.click(away); await d.heard('The picture is with your pictures. It is not on the screen.'); assert.equal((await d.said()).includes('The picture is on the screen.'), false); if (away !== '#easyHome') { assert.equal(images(await kept()).length, 3); await p.click('.easy-under-picture [data-choice="look"][data-value="default"]'); } }
  await p.click('[data-template="gate-one"]'); await p.until('a new one', `!!document.querySelector('${part('gate0-photo')}')&&!document.querySelector('#studioCanvas .canvas-module[data-module-type="image"]')`);
  await d.slow(3000); await d.drop(await d.free()); await p.click('#easyHome'); await p.click('[data-template="gate-one"]'); await p.until('another one', `!!document.querySelector('${part('gate0-photo')}')`); await d.heard('The picture is with your pictures. It is not on the screen.'); assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .canvas-module[data-module-type="image"]').length`), 0);
  assert.deepEqual(s.errors, []);
});

test('by hand: odd files on the screen: several at once, one that is broken, a name of signs, one that moves, a scan of black and white', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up } = await gateOne(s), d = await dropper(s, p), bytes = async (src) => s.files.get('media-library/' + src.split('/').pop());
  // beside the message that always shows, where it was let go: on the empty ground too
  await p.click('#easyPanel details[data-fold="all"] summary'); await p.click('#easyPanel [data-line="gate0-photo"]'); await p.click('#easyPanel [data-easy="hide"]'); await p.click('.easy-under-picture button', 'Gate change'); await p.until('the message', `!!document.querySelector('#studioCanvas .cm-room')`); const low = await d.free(0.2);
  await d.drop(low); let doc = await p.doc((one) => images(one).length === 1); const at = await d.spot(images(doc)[0].id, 0.5, 0.5); assert.ok(Math.abs(at[0] - low[0]) < 4 && Math.abs(at[1] - low[1]) < 4, at + ' ' + low); await p.click('.easy-under-picture button', 'Waiting'); await up(); await p.js(`document.querySelector('#easyPanel .easy-hidden button').click()`); await p.doc((one) => one.modules.find((m) => m.id === 'gate0-photo').enabled !== false); await up();
  await d.drop(await d.free(), [{ name: 'one.jpg' }, { name: 'two.jpg' }]); doc = await p.doc((one) => images(one).length === 2); await d.heard('The first one is on the screen. Drop them one by one.');
  await d.drop(await d.free(), [{ name: 'broken.png', type: 'image/png', bytes: png(64, 64).subarray(0, 40) }]); await d.heard('That file cannot be read as a picture.'); assert.equal(images(await p.doc(() => true)).length, 2);
  const last = async (n) => images(await p.doc((one) => images(one).length === n)).sort((a, b) => a.order - b.order).pop();
  await d.drop(await d.free(), [{ name: 'a'.repeat(79) + '\u{1F600}\u{1F600}.png', type: 'image/png', bytes: png(640, 160, true) }]); let mine = await last(3);
  assert.ok(Math.abs(mine.layout.w * 16 / (mine.layout.h * 9) - 4) < 0.05, 'its own shape');
  // and so when it is picked among the pictures
  await up(); await p.click('#easyPanel [data-easy-add="image"]'); await p.click('[data-pick-src="' + mine.props.src + '"]'); const again = await last(4); assert.ok(again.id !== mine.id && Math.abs(again.layout.w * 16 / (again.layout.h * 9) - 4) < 0.05, 'its own shape there too');
  const moving = png(4000, 100, true), scan = png(4800, 1200);
  await d.drop(await d.free(), [{ name: 'moves.png', type: 'image/png', bytes: moving }]); mine = await last(5); assert.ok((await bytes(mine.props.src)).equals(moving), 'it goes on moving');
  await d.drop(await d.free(), [{ name: 'scan.png', type: 'image/png', bytes: scan }]); mine = await last(6); assert.ok((await bytes(mine.props.src)).length <= scan.length, 'never heavier than it was: ' + (await bytes(mine.props.src)).length + ' ' + scan.length);
  assert.deepEqual(s.errors, []);
});

test('by hand: no more than a screen holds, also with two on their way: eight pictures behind things, sixty things, the rows of a check-in screen', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up } = await gateOne(s), d = await dropper(s, p);
  // nine boxes, a picture in seven of them, and two more let go one after the other
  const boxes = []; for (let n = 0; n < 9; n++) { await up(); await p.click('#easyPanel [data-easy-add="box"]'); const doc = await p.doc((one) => one.modules.filter((m) => m.type === 'box' && /^module/.test(m.id)).length === n + 1); boxes.push(doc.modules.filter((m) => m.type === 'box' && /^module/.test(m.id)).map((m) => m.id).find((id) => !boxes.includes(id))); }
  const behind = (doc) => doc.modules.filter((m) => m.props.behind && m.props.behind.picture).length;
  for (let n = 0; n < 7; n++) { const at = await d.onto(boxes[n]); assert.ok(at, 'box ' + n); await d.drop(at); await p.doc((one) => behind(one) === n + 1); }
  await d.slow(500); await d.drop(await d.onto(boxes[7])); await d.drop(await d.onto(boxes[8])); await d.heard('Eight parts can have a picture. Take one off first.'); await p.js('new Promise(function(go){setTimeout(go,1500)})'); assert.equal(behind(await p.doc(() => true)), 8);
  await d.slow(0);
  await p.js(`(function(){for(var i=0;i<90&&document.querySelectorAll('#studioCanvas .canvas-module').length<58;i++){var u=document.querySelector('#easyPanel [data-easy="up"]');if(u)u.click();document.querySelector('#easyPanel [data-easy-add="box"]').click();}})()`); let doc = await p.doc((one) => one.modules.length >= 58);
  while (doc.modules.length < 59) { await up(); await p.click('#easyPanel [data-easy-add="box"]'); const n = doc.modules.length; doc = await p.doc((one) => one.modules.length > n); }
  await up(); await d.slow(500); const cover = await p.js(`(function(){var c=document.querySelector('#studioCanvas').getBoundingClientRect();for(var y=.95;y>.1;y-=.03)for(var x=.03;x<1;x+=.03){var n=document.elementFromPoint(c.left+c.width*x,c.top+c.height*y),m=n&&n.closest('.canvas-module');if(m&&['box','image','logo'].indexOf(m.dataset.moduleType)===-1)return [c.left+c.width*x,c.top+c.height*y];}return null;})()`);
  assert.ok(cover); await d.drop(cover); await d.drop(cover); await p.doc((one) => one.modules.length === 60); await d.heard('A screen holds 60 things at most. Delete some first.'); await p.js('new Promise(function(go){setTimeout(go,900)})'); assert.equal((await p.doc(() => true)).modules.length, 60);
  // a check-in screen whose rows are full: nothing is sent
  await p.click('#easyHome'); await p.click('[data-template="check-in"]'); await p.until('the desk', `document.querySelectorAll('#studioCanvas .canvas-module').length>0`);
  const ground = () => p.js(`(function(){var c=document.querySelector('#studioCanvas').getBoundingClientRect();for(var y=.05;y<1;y+=.03)for(var x=.03;x<1;x+=.03){var n=document.elementFromPoint(c.left+c.width*x,c.top+c.height*y),m=n&&n.closest('.canvas-module');if(!m||['box','image','logo'].indexOf(m.dataset.moduleType)===-1)return [c.left+c.width*x,c.top+c.height*y];}return null;})()`);
  let full = false; for (let n = 0; n < 8 && !full; n++) { const was = s.files.size; await d.drop(await ground()); await p.until('an answer', `window.said.some(function(w){return w==='The picture is on the screen.'||/^There is no room left/.test(w);})`); full = (await d.said()).some((w) => /^There is no room left/.test(w)); if (full) { assert.equal((await d.said()).includes('Sending the picture…'), false); assert.equal(s.files.size, was, 'nothing was sent'); } }
  assert.ok(full);
  assert.deepEqual(s.errors, []);
});

test('by hand: a picture that arrives is a step of its own, and leaves staff what they have in hand: words, a slider, the part just pulled, the field with the cursor', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, title } = await gateOne(s), d = await dropper(s, p), kept = () => p.doc(() => true), one = async (id) => (await kept()).modules.find((m) => m.id === id);
  const rest = (ms) => p.js('new Promise(function(go){setTimeout(go,' + Number(ms) + ')})'), mouse = (type, x, y, down) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const made = async (type) => (await p.doc((doc) => doc.modules.some((m) => m.type === type && /^module/.test(m.id)))).modules.find((m) => m.type === type && /^module/.test(m.id)).id, open_ = (fold) => p.js(`document.querySelector('#easyPanel details[data-fold="${fold}"]').open=true`);
  // words typed without a rest: what was typed before it, the picture, and what was typed after it are three steps
  await p.click('#easyPanel [data-easy-add="text"]'); await p.until('the words', `!!document.querySelector('#easyPanel textarea')`); const words = await made('text'); await rest(600);
  await d.slow(500); await d.drop(await d.free()); await p.click('#easyPanel textarea'); await p.js('document.activeElement.select()'); for (const letter of 'Please wait here') { await p.key(letter); await rest(90); } await rest(700);
  const says = async () => JSON.stringify((await one(words)).props.text), count = async () => images(await kept()).length; assert.match(await says(), /Please wait here"/); assert.equal(await count(), 1);
  assert.deepEqual(await p.js(`[document.activeElement.tagName,document.activeElement.value]`), ['TEXTAREA', 'Please wait here']);
  await p.click('#easyUndo'); const before = await says(); const typed = JSON.parse(before).en; assert.ok(typed && typed !== 'Please wait here' && 'Please wait here'.startsWith(typed), before); assert.equal(await count(), 1); await p.click('#easyUndo'); assert.equal(await count(), 0); assert.equal(await says(), before, 'the picture alone'); await p.click('#easyUndo'); assert.doesNotMatch(await says(), /"P/);
  // a slider that is pulled: the picture waits for the hand, and the slider stays
  await up(); await p.click('#easyPanel [data-easy-add="box"]'); const box = await made('box'); await open_('exact'); await rest(200);
  const [x, y, w] = await p.js(`(function(){var n=document.querySelector('#easyPanel [data-slide="opacity"]');n.scrollIntoView({block:'center'});var r=n.getBoundingClientRect();return [r.left,r.top+r.height/2,r.width]})()`);
  await d.slow(300); await d.drop(await d.free()); await mouse('mouseMoved', x + 8, y); await mouse('mousePressed', x + 8, y, true); for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x + 8 + (w - 16) * i / 20, y, true); await rest(70); }
  assert.equal(await count(), 0, 'it waits'); assert.equal(await title(), 'Colour box'); await mouse('mouseReleased', x + 8 + (w - 16) * 12 / 20, y); await p.doc((doc) => images(doc).length === 1); assert.equal(await title(), 'Colour box'); const seen = (await one(box)).props.opacity; assert.ok(seen > 36 && seen < 50, 'all the way with the hand: ' + seen);
  await p.click('#easyUndo'); assert.equal(await count(), 0); assert.equal((await one(box)).props.opacity, seen, 'the slider is a step of its own');
  // the part that was just pulled stays picked, and the arrows move it
  await up(); await rest(500); const c = await d.spot('gate0-time', 0.5, 0.5); await d.drop(await d.free()); await mouse('mousePressed', c[0], c[1], true); await mouse('mouseMoved', c[0], c[1] - 20, true); await mouse('mouseMoved', c[0], c[1] - 40, true); await rest(900); await mouse('mouseReleased', c[0], c[1] - 40); await p.doc((doc) => images(doc).length === 1);
  assert.equal(await title(), 'Time'); const at = (await one('gate0-time')).layout.y; await p.key('ArrowUp'); await p.doc((doc) => doc.modules.find((m) => m.id === 'gate0-time').layout.y < at - 0.3);
  // a part that is hidden by then: one more picture, in its place
  await up(); await rest(500); const first = images(await kept())[0]; await d.slow(600); await d.drop(await d.onto(first.id)); await p.click(part(first.id)); await p.click('#easyPanel [data-easy="hide"]'); let doc = await p.doc((its) => images(its).length === 2); await d.heard('The picture is on the screen.');
  assert.equal(doc.modules.find((m) => m.id === first.id).props.src, first.props.src); assert.ok(images(doc).some((m) => m.enabled !== false));
  // the cursor in a field of the panel, and the picture comes into that very box: the panel tells, and the cursor is where it was
  const field = () => p.js(`[document.activeElement.dataset.place||document.activeElement.tagName,document.activeElement.type,document.activeElement.value]`), tells = `!!document.querySelector('#easyPanel [data-easy="no-behind"]')&&!document.querySelector('#easyPanel [data-swatch="fill"]')`;
  const wide = (w) => p.doc((its) => Math.abs(its.modules.find((m) => m.id === box).layout.w - w / 19.2) < 0.05), cursor = () => p.js(`document.querySelector('#easyPanel [data-place="w"]').focus()`);
  await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="' + box + '"]'); await open_('exact'); await p.type('#easyPanel [data-place="w"]', '700'); await p.key('Enter'); await wide(700); await p.click('#easyPanel [data-easy="front"]'); await cursor();
  await d.slow(0); await d.drop(await d.onto(box)); await p.until('the panel tells', tells); assert.deepEqual(await field(), ['w', 'number', '700']); await p.key('Backspace'); assert.deepEqual(await field(), ['w', 'number', '70'], 'at its end'); await p.key('0'); await p.key('Enter'); await wide(700);
  // (a number that is not kept yet is not lost: the panel is drawn as soon as it is)
  await p.click('#easyPanel [data-easy="no-behind"]'); await p.until('out of it', `!(${tells})`); await open_('exact'); await p.type('#easyPanel [data-place="w"]', '705'); await d.drop(await d.onto(box), [{ name: 'b.png', type: 'image/png' }]); await d.heard('The picture is on the screen.'); await rest(300); assert.deepEqual(await field(), ['w', 'number', '705']); assert.equal(await p.js(tells), false);
  await p.key('Enter'); await wide(705); await p.until('now it tells', tells); assert.deepEqual(await field(), ['w', 'number', '705']);
  // and the list has the new one
  await p.js('document.activeElement.blur()'); await up(); await p.type('#easyPanel [data-seconds]', '15'); await p.key('Enter'); await d.drop(await d.free()); await d.heard('The picture is on the screen.');
  await p.until('a line of each', `document.querySelectorAll('#easyPanel details[data-fold="all"] [data-line]').length===document.querySelectorAll('#studioCanvas .canvas-module').length`); assert.equal(await p.js('document.activeElement.hasAttribute("data-seconds")'), true);
  assert.deepEqual(s.errors, []);
});

test('by hand: one that is left alone of its section is named and moved as a part; and a part is pulled with a finger', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, drawn, toast } = await gateOne(s), kept = () => p.doc(() => true), rest = (ms) => p.js('new Promise(function(go){setTimeout(go,' + Number(ms) + ')})');
  // a finger: the part goes with it, and one that the system takes back stays where it was
  const touch = (type, x, y) => p.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] }), place = async () => (await kept()).modules.find((m) => m.id === 'gate0-time').layout;
  await p.click(part('gate0-weather')); await p.click('#easyPanel [data-easy="hide"]'); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-weather').enabled === false); await up();
  const was = await place(), c = await p.js(`(function(){var r=document.querySelector('${part('gate0-time')}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  const pull = async (end) => { await touch('touchStart', c[0], c[1]); for (let i = 1; i < 9; i++) await touch('touchMove', c[0], c[1] - i * 6); await touch(end); await rest(300); };
  await pull('touchCancel'); assert.deepEqual(await place(), was); await up(); await rest(500); await pull('touchEnd'); const now = await place(); assert.ok(now.y < was.y - 4 && now.y > was.y - 14 && Math.abs(now.x - was.x) < 1, JSON.stringify([was, now])); await p.click('#easyUndo'); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time').layout.y === was.y);
  // of the card in pieces only its title is still shown
  await up(); await rest(500); await p.click(part('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.sections && d.sections.length === 1); await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`);
  for (const id of ['gate0-time__box', 'gate0-time__value']) { await p.click('#easyPanel [data-line="' + id + '"]'); await p.click('#easyPanel [data-easy="hide"]'); await up(); }
  await p.click('#easyPanel [data-easy-add="box"]'); const d = await p.doc((its) => its.modules.some((m) => m.type === 'box' && /^module/.test(m.id))), box = d.modules.find((m) => m.type === 'box' && /^module/.test(m.id)).id, at = d.modules.find((m) => m.id === 'gate0-time__title').layout;
  await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`); for (const [k, v] of [['w', 19.2 * (at.w + 4)], ['h', 10.8 * (at.h + 4)], ['x', 19.2 * (at.x - 2)], ['y', 10.8 * (at.y - 2)]]) { await p.type('#easyPanel [data-place="' + k + '"]', String(Math.round(v))); await p.key('Tab'); }
  await p.click('#easyPanel [data-easy="back"]'); assert.equal(await toast(), 'Now behind “Title of Time”.'); await p.click('#easyPanel [data-easy="forward"]'); assert.equal(await toast(), 'Now in front of “Title of Time”.'); await p.click('#easyPanel [data-easy="back"]');
  await up(); await p.click('#easyPanel [data-line="gate0-time__title"]'); await p.click('#easyPanel [data-easy="behind"]'); await p.doc((its) => its.modules.find((m) => m.id === 'gate0-time__title').order === 0); assert.equal((await drawn())[0], 'gate0-time__title', 'one press');
  assert.deepEqual(s.errors, []);
});

// ═══ THE RULE ═════════════════════════════════════════════════════════════

test('one step passes the next thing that it touches, and says its name: on any screen, with sections whose things lie apart from each other', () => {
  const lift = (name) => new RegExp('\\n  function ' + name + '\\([\\s\\S]*?\\n  \\}\\n|\\n  function ' + name + '\\(.*\\}\\n').exec(STUDIO)[0];
  const box = { documentModel: null, partName: (part) => part.id, sectionById: (id) => ({ id, name: 'section ' + id }) };
  box.placed = () => box.documentModel.modules;
  vm.createContext(box); vm.runInContext(['inOrder', 'boxesMeet', 'onPicture', 'shownNow', 'oneStep'].map(lift).join(''), box);
  let seed = 7; const any = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  let steps = 0, sections = 0, none = 0;
  for (let round = 0; round < 1500; round++) {
    const parts = Array.from({ length: 4 + any(14) }, (_, order) => Object.assign({ id: 'p' + order, order, enabled: any(8) !== 0, layout: { x: any(70), y: any(70), w: 10 + any(30), h: 10 + any(30) } }, any(3) ? {} : { section: 's' + any(3) }));
    box.documentModel = { modules: parts };
    const pick = parts[any(parts.length)], moved = pick.section && any(2) ? parts.filter((part) => part.section === pick.section) : [pick], ahead = any(2) === 1;
    if (!moved.some((part) => part.enabled)) continue;
    const rest = (list) => list.filter((part) => !moved.includes(part)).map((part) => part.id).join(), its = (list) => list.filter((part) => moved.includes(part)).map((part) => part.id).join(), now = () => parts.slice().sort((a, b) => a.order - b.order);
    const before = now(), pairs = []; for (const part of moved) for (const other of parts) if (part.enabled && other.enabled && !moved.includes(other) && box.boxesMeet(part.layout, other.layout)) pairs.push([part, other, part.order < other.order]);
    const said = box.oneStep(moved, ahead), after = now(); steps += 1;
    assert.equal(rest(after), rest(before), 'the others keep their order'); assert.equal(its(after), its(before), 'and so do its own');
    assert.deepEqual(after.map((part) => part.order), after.map((_, index) => index));
    const passed = pairs.filter(([part, other, under]) => (part.order < other.order) !== under);
    if (!said) { none += 1; assert.equal(pairs.some(([, , under]) => under === ahead), false, 'nothing lies there'); assert.equal(passed.length, 0); continue; }
    assert.ok(passed.length, 'every press is seen'); assert.ok(passed.every(([, , under]) => under === ahead), 'the way it was asked');
    const names = [...new Set(passed.map(([, other]) => other))];
    if (/^section/.test(said)) { sections += 1; assert.ok(names.every((other) => 'section ' + other.section === said), said + ' ' + names.map((other) => other.id)); assert.ok(parts.filter((other) => other.enabled && 'section ' + other.section === said).length > 1, 'one that is left alone is a part as any other'); } else assert.deepEqual(names.map((other) => other.id), [said], 'one thing, and that is the one it names');
  }
  assert.ok(steps > 1000 && sections > 30 && none > 100, [steps, sections, none].join());
});

test('the words of it are short, and no old button is left', () => {
  for (const old of ['Put in front', "'Put behind'", 'Click one of them on the picture']) assert.equal(STUDIO.includes(old), false, old);
  for (const words of ['To the front', 'One forward', 'One back', 'To the back', 'What is on this screen', 'Also in this place']) assert.ok(STUDIO.includes(words), words);
});
