'use strict';
// EVERYTHING ON THE SCREEN, AS A LIST (v24324). What lies under another part is
// picked in a list, the one in front first; it goes one step forward or back; and
// a picture is dropped on the screen from the computer. All of it is done here as
// staff do it, in a browser without a window (tests/render/studio-browser.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
  assert.equal(await mark(), 0);
  const middle = await here(); assert.ok(middle.length && !middle.includes('gate0-photo'));
  await up(); assert.equal(await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open`), true, 'the list stays open'); assert.equal(await mark(), 0);
  // a card in pieces
  await p.click(part('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); let doc = await p.doc((d) => d.sections && d.sections.length === 1);
  await p.click('#easyPanel [data-together="whole"]'); assert.match(await p.js(`document.querySelector('#easyPanel').innerText`), /They move together\. Pick one to change it alone\./);
  assert.deepEqual(await p.js(`[].map.call(document.querySelectorAll('#easyPanel [data-line]'),function(b){return b.dataset.line})`), ['gate0-time__title', 'gate0-time__value', 'gate0-time__box']);
  await up(); const at = (await lines()).indexOf('section:s1'); assert.deepEqual((await lines()).slice(at, at + 4), ['section:s1', 'gate0-time__title in', 'gate0-time__value in', 'gate0-time__box in']);
  await p.click('#easyPanel [data-line="section:s1"]'); assert.equal(await title(), 'Time'); await up();
  // its ground lies under its number: picked in the list and pulled by its middle, it is the ground that moves
  await p.click('#easyPanel [data-line="gate0-time__box"]'); assert.equal(await title(), 'Colour box');
  const was = doc.modules.find((m) => m.id === 'gate0-time__box').layout, value = doc.modules.find((m) => m.id === 'gate0-time__value').layout;
  // (a press alone picks what is on top, as ever: then it is picked in the list again)
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.click(part('gate0-time__value')); assert.equal(await title(), 'Time');
  await up(); await p.click('#easyPanel [data-line="gate0-time__box"]'); assert.equal(await title(), 'Colour box');
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.drag(part('gate0-time__value'), 0, -60);
  doc = await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time__box').layout.y < was.y - 3); assert.deepEqual(doc.modules.find((m) => m.id === 'gate0-time__value').layout, value); assert.equal(await title(), 'Colour box');
  // a press alone picks what is on top, as ever
  await p.js('new Promise(function(go){setTimeout(go,500)})'); await p.click(part('gate0-time__value')); assert.equal(await title(), 'Time');
  // hidden, it is no longer in the list, and stands under "Not on the picture"
  await p.click('#easyPanel [data-easy="hide"]'); assert.equal((await lines()).includes('gate0-time__value in'), false); assert.match(await p.js(`document.querySelector('.easy-hidden').innerText`), /Time/);
  assert.deepEqual(s.errors, []); assert.equal(typeof (await toast()), 'string');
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

test('the words of it are short, and no old button is left', () => {
  for (const old of ['Put in front', "'Put behind'", 'Click one of them on the picture']) assert.equal(STUDIO.includes(old), false, old);
  for (const words of ['To the front', 'One forward', 'One back', 'To the back', 'What is on this screen', 'Also in this place']) assert.ok(STUDIO.includes(words), words);
});
