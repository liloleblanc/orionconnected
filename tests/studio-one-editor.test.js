// ═══════════════════════════════════════════════════════════════════════════
// THE ONE EDITOR OF THE STUDIO, FROM THE FIRST PRESS TO THE TV
//
// The Studio had a second, full editor. What people used of it is on the one
// page now, and this is that page with a real mouse and real keys, a server
// (the real worker over a store in memory) and a TV that is turned on with its
// code (tests/render/studio-browser.js). The page is loaded again at each step:
//
//   the red screen     made, put on a TV, drawn by it
//   an empty screen    words in two languages with something live, a clock
//                      without its date, a picture that fills its place
//   the numbers        the exact place, round corners, the edge of the screen
//   another look       between two hours, with a part moved in it: the TV
//                      changes at the hour, and back
//   a saved design     with the ready states of before: shown, and played so
//   earlier versions   of a flight list on the real board, and of a check-in
//   sent elsewhere     shown here with no question and no new version; going
//                      back says what is lost, after the page was opened again
//   Esc and Back       one step at a time, out of every window
//
// Nothing leaves this process. Skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Strings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const { open, PACE, pageText } = require('./render/studio-browser.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const nine = (word) => Object.fromEntries(NINE.map((l) => [l, word + ' ' + l]));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const wordsOf = (doc) => doc.modules.find((m) => m.type === 'text');
const same = (doc) => JSON.stringify({ ...doc, updatedAt: '' });

test('the one editor of the Studio, with a TV', { timeout: 600000 * PACE }, async (t) => {
  // a browser that chose the second editor, and a step of 50 pixels in it
  const s = await open(t, { kept: `localStorage.setItem('orion_studio_view:v1','full');localStorage.setItem('orion_studio_snap:v1','50');` });
  if (!s) return;
  const p = s.studio;
  const under = () => p.says('#easyUnder');
  // a card is opened by its own button: the cards move when the list of the
  // airport arrives, so a press at where one was can land on another
  const openCard = async (id) => {
    await p.until('its card', `!!document.querySelector('#easyDesigns .easy-button[data-open="${id}"]')`);
    await p.js(`document.querySelector('#easyDesigns .easy-button[data-open="${id}"]').click();1`);
    await p.editor();
  };
  const on = (name) => p.js(`document.querySelector('[data-onoff="${name}"]').getAttribute('aria-checked')`);
  const fold = async (name) => { if (!await p.js(`document.querySelector('details[data-fold="${name}"]').open`)) await p.click(`details[data-fold="${name}"] > summary`); };
  // on a TV that nothing is asked for first; a design of the real board has
  // the website board first in that window
  const putOn = async (name) => {
    await p.click('#easyPutOn');
    await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&/^(Which TV\\?|Where should it show\\?)$/.test(document.querySelector('#easyDialogTitle').textContent)`);
    await p.click('[data-tv-code]', name); await p.click('#easyDialog .easy-go', 'Put it on ' + name); await p.title('Done');
    await p.click('#easyDialog .easy-foot button'); await p.closed();
  };
  const tvSays = (wall, words, ms) => wall.until('the TV says ' + words, `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame')&&document.querySelector('#playerFrame').innerText.replace(/\\s+/g,' ').toLowerCase().indexOf(${pageText(words.toLowerCase())})!==-1`, ms || 40000);

  await t.test('the view that was chosen never comes back: the start page, then the one editor', async () => {
    await p.goto('/studio/index.html?ap=YQM'); await p.start();
    assert.deepEqual(await p.js(`Object.keys(localStorage).filter(function(k){return /orion_studio_(view|snap)/.test(k);})`), []);
    assert.equal(await p.js(`[].some.call(document.querySelectorAll('button,a'),function(n){return /More tools|Simple view|Baggage office/.test(n.textContent);})`), false);
    assert.deepEqual(await p.js(`[].map.call(document.querySelectorAll('#easyKinds [data-make]'),function(n){return n.dataset.make;})`), ['fids', 'gids', 'bids', 'checkin']);
  });

  await t.test('a baggage office saved before: in the list with one plain line and Delete, never opened, and its address opens the start page', async () => {
    const old = Schema.normalizeDocument({ ...Schema.newDocument({ airport: AIR, family: 'fids', blank: true, name: 'Ramp office', id: 'ramp-office' }), family: 'baggage', canvas: { width: 2560, height: 1080, safeArea: true },
      modules: [{ id: 'ramp', type: 'ramp-milestones', order: 0, enabled: true, props: {}, layout: { x: 2, y: 21, w: 44, h: 68 } }] });
    assert.equal(old.family, 'baggage', 'it keeps its kind when read');
    assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/ramp-office', { document: old })).status, 200);
    await p.goto('/studio/index.html?ap=YQM&design=ramp-office'); await p.start();
    await p.until('its card', `/Ramp office/.test(document.querySelector('#easyDesigns').innerText)`);
    const card = `[].filter.call(document.querySelectorAll('#easyDesigns .easy-design'),function(n){return /Ramp office/.test(n.innerText);})[0]`;
    assert.match(await p.js(`${card}.innerText.replace(/\\s+/g,' ').trim()`), /This kind of screen cannot go on a TV\. Delete$/);
    assert.deepEqual(await p.js(`[].map.call(${card}.querySelectorAll('button'),function(n){return n.textContent.trim();})`), ['Delete'], 'no Open, no Put it on the board');
    await s.sleep(500);
    assert.equal(await p.js(`document.querySelector('#studioApp').hidden`), true, 'its address stays on the start page');
    await p.until('the address names it no more', `!/ramp-office/.test(location.search)`);
    await p.click('[data-remove="ramp-office"]'); await p.title('Delete “Ramp office”?');
    await p.click('#easyDialog .easy-bad', 'Delete'); await p.closed();
    await p.until('gone from the list', `!/Ramp office/.test(document.querySelector('#easyDesigns').innerText)`);
    assert.equal((await s.staff('GET', '/api/studio/designs/YQM/ramp-office')).status, 404);
  });

  await t.test('an emergency screen: made with one press, put on a TV, and the TV draws it', async () => {
    await p.click('#easyEmergency'); await p.editor();
    assert.equal(await p.js(`document.querySelectorAll('#studioCanvas [data-module-id]').length`), 3);
    await putOn('Departures hall');
    const line = s.screen('HALL22');
    assert.ok(line.design, JSON.stringify(line));
    assert.equal((await s.live(line.design)).document.canvas.background, '#7f1114');
    await p.reload(); await p.editor();
    assert.equal(await p.value('#easyName'), (await s.design(line.design)).document.name, 'the page comes back with it');
    const wall = await s.tv('HALL22');
    await tvSays(wall, Strings.bs('followStaff', 'en'));
    assert.match(await wall.says('#playerFrame'), new RegExp(Strings.bs('emergencyTitle', 'en'), 'i'));
    await p.home();
    assert.match(await p.says('#easyDesigns'), /On TV: Departures hall/);
  });

  await t.test('an empty screen: words in two languages, something live in them, how they stand', async () => {
    // it is asked what the screen is for; a welcome in a lobby is anything else
    await p.click('#easyBlank'); await p.title('What is it for?'); await p.click('[data-purpose="fids"]'); await p.editor();
    assert.equal(await p.js(`document.querySelectorAll('#studioCanvas [data-module-id]').length`), 0);
    await p.type('#easyName', 'Lobby'); await p.key('Enter');
    await p.click('[data-easy-add]', 'Words');
    await p.until('its panel', `document.querySelector('#easyPanel h2').textContent==='Words'`);
    await p.type('[data-easy-word="text"]', 'Gate');
    await p.until('what is missing', `/Français/.test(document.querySelector('[data-langs="text"]').textContent)`);
    await p.click('.easy-live summary'); await p.click('[data-live="{gate}"]');
    assert.equal(await p.value('[data-easy-word="text"]'), 'Gate {gate}');
    assert.match(await p.says('#studioCanvas'), /^Gate \d+$/, 'the picture has a gate of the example flights');
    await p.click('[data-easy-nine="text"]'); await p.title('The same words in other languages');
    await p.type('[data-nine="fr"]', 'Porte'); await p.click('#easyDialog .easy-live summary'); await p.click('#easyDialog [data-live="{gate}"]');
    await p.click('#easyDialog .easy-go'); await p.closed();
    await p.click('[data-choice="weight"]', 'Bold'); await p.click('[data-choice="align"]', 'Middle');
    const doc = await p.doc((d) => wordsOf(d) && wordsOf(d).props.align === 'center');
    assert.deepEqual([wordsOf(doc).props.text, wordsOf(doc).props.weight], [{ en: 'Gate {gate}', fr: 'Porte {gate}' }, 900]);
    assert.deepEqual(await p.js(`(function(n){var c=getComputedStyle(n);return [c.textAlign,c.fontWeight];})([].filter.call(document.querySelectorAll('#studioCanvas .canvas-module *'),function(n){return !n.children.length&&/Gate/.test(n.textContent);})[0])`), ['center', '900']);
    await p.saved(); await p.reload(); await p.editor();
    assert.equal(await p.value('#easyName'), 'Lobby'); assert.match(await p.says('#studioCanvas'), /^Gate \d+$/);
  });

  await t.test('the language under the picture is to look at: the picture is French, the design is not touched', async () => {
    const before = same(await p.doc());
    assert.match(await under(), /Only to look: English Français/);
    await p.click('#easyUnder button', 'Français');
    await p.until('French on the picture', `/Porte \\d/.test(document.querySelector('#studioCanvas').innerText)`);
    await p.click('#easyFull'); await p.until('the whole screen', `/Porte \\d/.test((document.querySelector('.studio-preview-frame')||{innerText:''}).innerText)`);
    await p.key('Escape'); await p.closed();
    await s.sleep(700);
    assert.equal(same(await p.doc()), before);
    await p.reload(); await p.editor(); await p.until('English again', `/Gate \\d/.test(document.querySelector('#studioCanvas').innerText)`);
    // how long each stays is of the design
    await p.type('[data-seconds]', '2'); await p.key('Tab');
    assert.equal((await p.doc((d) => d.languages.rotationSeconds !== 12)).languages.rotationSeconds, 4);
    assert.equal(await p.value('[data-seconds]'), '4');
  });

  await t.test('a clock without its date, in 24 hours; a picture that fills its place', async () => {
    await p.click('[data-easy-add]', 'Clock'); await p.until('its panel', `document.querySelector('#easyPanel h2').textContent==='Clock'`);
    const clock = `[].filter.call(document.querySelectorAll('#studioCanvas [data-module-type="clock"]'),Boolean)[0].innerText.replace(/\\s+/g,' ').trim()`;
    assert.match(await p.js(clock), /^10:10 ?am .*day/i);
    await p.click('[data-onoff="showDate"]'); assert.equal(await on('showDate'), 'false'); assert.match(await p.js(clock), /^10:10 ?am$/i);
    await p.click('[data-onoff="clock24"]'); assert.equal(await on('clock24'), 'true'); assert.equal(await p.js(clock), '10:10');
    await p.click('[data-onoff="clock24"]'); assert.equal(await on('clock24'), 'false');
    await p.click('[data-easy="up"]'); await p.click('[data-easy-add]', 'Picture');
    await p.until('the pictures', `document.querySelector('#studioDialog').open&&!!document.querySelector('#studioDialog .picker-item')`);
    await p.click('#studioDialog .picker-item', 'Harbour'); await p.closed();
    await p.until('its panel', `document.querySelector('#easyPanel h2').textContent==='Picture'`);
    const fit = `getComputedStyle(document.querySelector('#studioCanvas [data-module-type="image"] img')).objectFit`;
    assert.equal(await p.js(fit), 'contain');
    await p.click('[data-choice="fit"]', 'Fill the place'); assert.equal(await p.js(fit), 'cover');
    const doc = await p.doc((d) => d.modules.some((m) => m.type === 'image' && m.props.fit === 'cover'));
    const { showDate, clock24 } = doc.modules.find((m) => m.type === 'clock').props;
    assert.deepEqual([showDate, clock24], [false, undefined], 'the usual answer is not written down');
  });

  await t.test('the exact place and size, in pixels of the screen; the finish; the edge; Undo takes each back', async () => {
    const image = (d) => d.modules.find((m) => m.type === 'image'), px = (l) => [l.x * 19.2, l.y * 10.8, l.w * 19.2, l.h * 10.8].map(Math.round);
    assert.equal(await p.js(`document.querySelector('details[data-fold="exact"]').open`), false, 'closed until somebody wants it');
    await fold('exact');
    for (const [key, value] of [['w', 600], ['h', 300], ['x', 1200], ['y', 60]]) { await p.type(`[data-place="${key}"]`, String(value)); await p.key('Tab'); }
    assert.deepEqual(px(image(await p.doc((d) => Math.round(image(d).layout.y * 10.8) === 60)).layout), [1200, 60, 600, 300]);
    // the screen keeps a rim free, unless the part may touch the edge
    await p.type('[data-place="x"]', '1900'); await p.key('Tab'); assert.equal(Number(await p.value('[data-place="x"]')), Math.round(98 * 19.2) - 600);
    await p.click('[data-onoff="edge"]'); await p.type('[data-place="x"]', '1900'); await p.key('Tab'); assert.equal(await p.value('[data-place="x"]'), '1320');
    await p.click('[data-slide="radius"]');
    assert.ok(image(await p.doc((d) => image(d).props.radius > 5)).props.radius <= 15, 'the middle of the line is about half of it');
    assert.notEqual(await p.js(`(function(n){for(;n&&n.id!=='studioCanvas';n=n.parentElement)if(parseFloat(getComputedStyle(n).borderTopLeftRadius))return 'round';return 'square';})(document.querySelector('#studioCanvas [data-module-type="image"] img'))`), 'square');
    await p.click('#easyUndo'); assert.equal(image(await p.doc((d) => !image(d).props.radius)).props.radius, undefined);
    // the numbers follow the hand
    await fold('exact');
    const was = Number(await p.value('[data-place="y"]'));
    await p.drag('#studioCanvas [data-module-type="image"]', -200, 150);
    await p.until('the number moved', `Number(document.querySelector('[data-place="y"]').value)>${was}+100`);
    await p.saved(); await p.reload(); await p.editor();
    assert.ok(image(await p.doc()).layout.y * 10.8 > was + 100);
  });

  let lobby = '';
  await t.test('another look from one hour to another: a part moved in it stays where it was in the usual one', async () => {
    lobby = (await p.doc()).id;
    await fold('looks'); await p.click('[data-look-do="add"]'); await p.title('Another look at certain times');
    await p.click('#lookName'); await p.keys('Night');
    // with the keys: the list, then the two hours
    await p.js(`document.querySelector('#lookWhen').focus()`); await p.keys('E');
    await p.until('the hours', `document.activeElement===document.querySelector('#lookFrom')&&!document.querySelector('#lookHours').hidden`);
    await p.keys('1000p'); await p.js(`document.querySelector('#lookTo').focus()`); await p.keys('0500a');
    assert.deepEqual([await p.value('#lookFrom'), await p.value('#lookTo')], ['22:00', '05:00']);
    await p.click('#easyDialog .easy-go', 'Add it'); await p.closed();
    assert.match(await under(), /You are changing: The usual look Night/);
    assert.match(await p.says('#easyPanel'), /You are changing “Night”\. Every day, 10:00pm to 5:00am\. The usual look stays as it is\./);
    const left = () => p.js(`document.querySelector('#studioCanvas [data-module-type="text"]').getBoundingClientRect().left`);
    const place = await left();
    await p.drag('#studioCanvas [data-module-type="text"]', 120, 160);
    await p.until('it says whose change it is', `/only in “Night”/.test(document.querySelector('#easyPanel').innerText)`);
    const moved = await left(); assert.ok(moved > place + 80, place + ' to ' + moved);
    const doc = await p.doc((d) => d.scenes.length === 2 && Object.keys(d.scenes[1].overrides).length === 1);
    assert.deepEqual([doc.scenes[1].id, doc.scenes[1].rule], ['scene_night', { kind: 'time', from: '22:00', to: '05:00' }]);
    assert.ok(doc.scenes[1].overrides[wordsOf(doc).id].layout.x > wordsOf(doc).layout.x + 5);
    await p.saved(); await p.reload(); await p.editor();
    assert.ok(Math.abs(await left() - place) < 2, 'it opens on the usual look');
    await p.click('#easyUnder button', 'Night'); assert.ok(Math.abs(await left() - moved) < 2);
    await p.click('#easyUnder button', 'The usual look'); assert.ok(Math.abs(await left() - place) < 2);
  });

  await t.test('the TV changes to that look at its hour, and back; in two languages, with its own gate and clock', async () => {
    await putOn('Departures hall');
    assert.equal(s.screen('HALL22').design, lobby);
    const wall = await s.tv('HALL22', '21:59:40');
    await tvSays(wall, 'Gate 4'); await tvSays(wall, '9:59pm');
    const frame = await wall.says('#playerFrame');
    assert.doesNotMatch(frame, /day\b|december/i, 'no date: ' + frame);
    const left = () => wall.js(`document.querySelector('#playerFrame [data-module-type="text"]').getBoundingClientRect().left`);
    const usual = await left();
    await tvSays(wall, 'Porte 4');
    // by itself, when its clock says ten
    await wall.until('the look of the night', `document.querySelector('#playerFrame [data-module-type="text"]').getBoundingClientRect().left>${usual}+100`, 60000);
    assert.ok(await wall.js('Date.now()') >= s.moncton('22:00:00') - 86400000);
    assert.match(await wall.js(`new Date().toLocaleTimeString('en-GB',{timeZone:'America/Moncton'})`), /^22:0/);
    // and at five it is as before
    await wall.js(`window.__start+=7*3600000-4000`);
    await wall.until('the usual look again', `Math.abs(document.querySelector('#playerFrame [data-module-type="text"]').getBoundingClientRect().left-${usual})<3`, 60000);
  });

  await t.test('two looks at the same time: lower in the list wins; one deleted, Undo brings it back', async () => {
    await p.reload(); await p.editor();
    await fold('looks'); await p.click('[data-look-do="add"]'); await p.title('Another look at certain times');
    await p.click('#easyDialog .easy-go', 'Add it'); assert.equal(await p.says('#lookLine'), 'Give it a name.');
    await p.click('#lookName'); await p.keys('Late'); await p.js(`document.querySelector('#lookWhen').focus()`); await p.keys('When a flight is l');
    await p.until('the rule', `document.querySelector('#lookWhen').value==='any-delayed'`);
    await p.click('#easyDialog .easy-go', 'Add it'); await p.closed();
    const names = () => p.js(`[].map.call(document.querySelectorAll('.easy-looks strong'),function(n){return n.textContent;})`);
    await fold('looks'); assert.deepEqual(await names(), ['Night', 'Late']);
    await p.click('[data-look-do="lower"]'); await fold('looks'); assert.deepEqual(await names(), ['Late', 'Night']);
    let doc = await p.doc((d) => d.scenes.length === 3 && d.scenes[1].priority > d.scenes[2].priority);
    assert.ok(doc);
    await p.click('[data-look-do="change"][data-look="scene_late"]'); await p.title('Change “Late”');
    assert.equal(await p.value('#lookWhen'), 'any-delayed', 'the window has what it is'); await p.type('#lookName', 'Delays'); await p.click('#easyDialog .easy-go', 'Keep it'); await p.closed();
    await fold('looks'); await p.click('[data-look-do="delete"][data-look="scene_night"]');
    await p.until('it is gone', `!/Night/.test(document.querySelector('#easyUnder').innerText)`);
    await p.click('#easyUndo'); await p.until('it is back', `/Night/.test(document.querySelector('#easyUnder').innerText)`);
    doc = await p.doc((d) => d.scenes.length === 3); assert.ok(Object.keys(doc.scenes[1].overrides).length === 1, 'with what was moved in it');
    await p.saved();
  });

  await t.test('"Just show it on this computer" asks before it changes the TV that has the earlier one', async () => {
    const before = (await s.live(lobby)).version;
    await p.js(`window.__tabs=[];window.open=function(){var tab={location:{},close:function(){}};window.__tabs.push(tab);return tab;};1`);
    await p.click('#easyPutOn'); await p.title('Which TV?'); await p.click('#easyDialog button', 'Just show it on this computer');
    await p.title('A TV shows this design too'); assert.match(await p.says('#easyDialogBody'), /Departures hall still shows the earlier version/);
    await p.click('#easyDialog button', 'Only look'); await p.until('the whole screen', `!!document.querySelector('.studio-preview-overlay')`); await p.key('Escape'); await p.closed();
    assert.deepEqual([(await s.live(lobby)).version, await p.js('window.__tabs.length')], [before, 0]);
    await p.click('#easyPutOn'); await p.title('Which TV?'); await p.click('#easyDialog button', 'Just show it on this computer'); await p.title('A TV shows this design too');
    await p.click('#easyDialog .easy-go'); await p.title('It is in the new tab');
    assert.deepEqual([(await s.live(lobby)).version, new URL(await p.js('window.__tabs[0].location.href')).search], [before + 1, '?ap=YQM&design=' + lobby]);
    await p.key('Escape'); await p.closed(); await p.home();
  });

  await t.test('a saved design with the ready states: those that change something on a TV are shown, the red one with no "when" is not, and the TV plays it as before', async () => {
    const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, name: 'From before', id: 'from-before' });
    doc.languages.enabled = ['en'];
    doc.modules = [Schema.normalizeModule({ id: 'hello', type: 'text', order: 1, props: { text: nine('Good day'), size: 5 }, layout: { x: 10, y: 10, w: 60, h: 20 } }, 'fids', 1)];
    doc.scenes.push({ id: 'highlight', label: 'Operational highlight', priority: 20, rule: { kind: 'data', condition: 'any-boarding' }, overrides: { hello: { props: { text: nine('Boarding now') } } } },
      { id: 'delay', label: 'Delay emphasis', priority: 30, rule: { kind: 'data', condition: 'any-delayed' }, overrides: {} }, { id: 'emergency', label: 'Emergency override', priority: 100, rule: { kind: 'none' }, overrides: {} });
    assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/from-before', { document: doc })).status, 200);
    await p.reload(); await p.start();
    await openCard('from-before');
    // the late one changes nothing itself, but wins over Boarding when a flight is late
    assert.match(await under(), /You are changing: The usual look Boarding Late flights$/);
    await p.click('#easyUnder button', 'Boarding'); await p.until('its words', `/Boarding now/i.test(document.querySelector('#studioCanvas').innerText)`);
    assert.match(await p.says('#easyPanel'), /When a flight is boarding/);
    await p.click('#easyUnder button', 'The usual look');
    await putOn('Departures hall');
    const kept = (await s.live('from-before')).document;
    assert.deepEqual(kept.scenes.map((x) => [x.id, x.label, x.priority, x.rule.kind]), doc.scenes.map((x) => [x.id, x.label, x.priority, x.rule.kind]), 'nothing of it was changed');
    const wall = await s.tv('HALL22', '12:00:00');
    await tvSays(wall, 'Good day en');
    await wall.js(`window.__status='Boarding'`); await wall.until('boarding', `/Boarding now en/i.test(document.querySelector('#playerFrame').innerText)`, 90000);
    await p.home();
  });

  await t.test('earlier versions of a check-in screen and of a flight list on the real board: the list, back to one, the TV has it', async () => {
    const rounds = [
      ['checkin', 'Porter desk', async (colour) => { await p.click('[data-swatch="background"][data-colour="' + colour + '"]'); }, ['#102a45', '#1fa65a'], (doc) => doc.canvas.background],
      ['fids', 'Departures hall', async (theme) => { if (await p.js(`!!document.querySelector('#easyPanel .board-up')`)) await p.click('#easyPanel .board-up'); await p.click('#easyPanel .board-list button', 'Colours'); await p.click('#easyPanel .board-tile', theme); }, null, (doc) => JSON.stringify([doc.changes.theme, doc.changes.customColors || ''])]
    ];
    for (const [family, name, change, picks, look] of rounds) {
      await p.click(`[data-make="${family}"]`); await p.editor();
      if (family === 'fids') await p.until('the board in its frame', `(function(n){return !!n&&n.hidden;})(document.querySelector('.board-wait'))`, 60000);
      let two = picks;
      if (!two) { await p.click('#easyPanel .board-list button', 'Colours'); two = (await p.js(`[].map.call(document.querySelectorAll('#easyPanel .board-tile[aria-pressed="false"]'),function(n){return n.textContent.trim().replace(/\\s+/g,' ');})`)).slice(0, 2); assert.equal(two.length, 2); }
      else two = (await p.js(`[].map.call(document.querySelectorAll('[data-swatch="background"]'),function(n){return n.dataset.colour;})`)).filter(Boolean).slice(1, 3);
      await change(two[0]);
      const id = (await p.doc()).id;
      if (family === 'checkin') {
        // asked once: whose counters, and which ones
        await p.click('#easyPutOn'); await p.title('Which airline checks in here?'); await p.js(`document.querySelector('#tvAirline').focus()`); await p.keys('All'); await p.click('#easyDialog .easy-go', 'Next');
        await p.title('Which counters?'); await p.type('#easyDialog input[type="number"]', '5'); await p.key('Tab'); await p.keys('8'); await p.click('#easyDialog .easy-go', 'Next');
        // the sentences of the screen that miss a language, each taken off
        await p.until('which TV, or words', `/Which TV|missing/.test(document.querySelector('#easyDialogTitle').textContent)`);
        while (/missing/.test(await p.says('#easyDialogTitle'))) { await p.click('[data-tv="off"]'); await p.until('the next', `!document.querySelector('#easyDialog').dataset.busy`); }
        await p.title('Which TV?'); await p.click('[data-tv-code]', name); await p.click('#easyDialog .easy-go', 'Put it on ' + name); await p.title('Done'); await p.click('#easyDialog .easy-foot button'); await p.closed();
      } else {
        await putOn(name);
        // and the board of the airport on the website: the first line of that window
        await p.click('#easyPutOn'); await p.title('Where should it show?'); await p.until('the TVs', `!!document.querySelector('#easyDialogBody [data-tv-code]')`);
        assert.match(await p.says('#easyDialogBody .easy-list'), /^The YQM board on the website/);
        await p.click('[data-tv-site]'); await p.click('#easyDialog .easy-go', 'Put it on the website'); await p.title('Done');
        await p.click('#easyDialog .easy-foot button'); await p.closed();
        assert.equal((await s.staff('GET', '/api/studio/designs/YQM')).json.boardDesigns.fids, id);
      }
      const first = look((await s.live(id)).document);
      await p.reload(); await p.editor();
      if (family === 'fids') await p.until('the board in its frame', `(function(n){return !!n&&n.hidden;})(document.querySelector('.board-wait'))`, 60000);
      await change(two[1]);
      await p.until('the TV is behind', `!document.querySelector('#easyBehind').hidden`); await p.click('#easyBehindGo'); await p.title('Done'); await p.click('#easyDialog .easy-foot button'); await p.closed();
      const second = look((await s.live(id)).document); assert.notEqual(second, first);
      await p.home(); await p.reload(); await p.start();
      await p.click(`[data-menu="${id}"]`); await p.click('[data-menu-do="versions"]'); await p.title('Earlier versions');
      await p.until('two of them', `document.querySelectorAll('#easyDialog .easy-looks li').length===2`);
      // the one on the TVs, and on the website board for the flight list (a run
      // over midnight has one of them from the day before)
      const site = family === 'fids';
      assert.match(await p.says('#easyDialog .easy-looks'), new RegExp('^(Today|Yesterday), .*[ap]m ' + (site ? 'On the TVs and the website now' : 'On the TVs now') + ' (Today|Yesterday), .*[ap]m Go back to this one$'));
      await p.click('[data-version="1"]'); await p.title('Go back to this one?');
      assert.match(await p.says('#easyDialogBody'), site ? new RegExp(name + ' and the YQM board on the website change within about a minute\\. So does every TV of YQM without its own design\\.') : new RegExp(name + ' changes within about a minute\\. Back Go back to this one$'));
      await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog .easy-foot button'); await p.closed();
      const now = await s.live(id); assert.deepEqual([now.version, look(now.document)], [3, first], family);
      await p.reload(); await p.start(); await openCard(id);
      assert.equal(look(await p.doc()), first, 'and the design goes on from it');
      if (family === 'fids') await p.until('the board in its frame', `(function(n){return !!n&&n.hidden;})(document.querySelector('.board-wait'))`, 60000);
      await s.sleep(1500); assert.equal(look((await s.design(id)).document), first, 'no late save puts the other one back');
      await p.home();
    }
  });

  await t.test('sent from another computer and not changed: shown here with no question and no new version; going back says what is lost, on no TV too', async () => {
    const words = (id, word) => { const d = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, name: id === 'quiet' ? 'Quiet' : 'Hall words', id }); d.languages.enabled = ['en'];
      d.modules = [Schema.normalizeModule({ id: 'words-one', type: 'text', order: 0, props: { text: nine(word), size: 5 }, layout: { x: 10, y: 10, w: 60, h: 20 } }, 'fids', 0)]; return d; };
    for (const id of ['hall-words', 'quiet']) for (const word of ['One', 'Two']) {
      assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + id, { document: words(id, word) })).status, 200);
      assert.equal((await s.staff('POST', '/api/studio/designs/YQM/' + id + '/publish', '')).status, 200);
      await s.sleep(1100);
    }
    assert.equal((await s.staff('PUT', '/api/screens/HALL22', { name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '', design: 'hall-words' })).status, 200);
    await p.reload(); await p.start(); await openCard('hall-words');
    await p.js(`window.__tabs=[];window.open=function(){var tab={location:{},close:function(){}};window.__tabs.push(tab);return tab;};1`);
    await p.click('#easyPutOn'); await p.title('Which TV?'); await p.click('#easyDialog button', 'Just show it on this computer'); await p.title('It is in the new tab');
    assert.deepEqual([(await s.live('hall-words')).version, await p.js('window.__tabs.length')], [2, 1], 'no question, and not one more version of the same');
    await p.key('Escape'); await p.closed(); await p.home();
    // kept for the airport and never sent, on no TV; the page is opened again, so it has no copy of what was sent
    assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/quiet', { document: words('quiet', 'Three') })).status, 200);
    const ask = async (id) => {
      await p.reload(); await p.start(); await p.click(`[data-menu="${id}"]`); await p.click('[data-menu-do="versions"]'); await p.title('Earlier versions');
      await p.until('the list', `!!document.querySelector('[data-version]')`);
      const list = await p.js(`[].map.call(document.querySelectorAll('#easyDialog .easy-looks strong'),function(n){return n.textContent;})`);
      await p.click('[data-version]'); await p.title('Go back to this one?');
      return [list, await p.says('#easyDialogBody')];
    };
    const [list, onWall] = await ask('hall-words');
    assert.equal(new Set(list).size, 2, 'two sent in the same minute are told apart: ' + list.join(' | '));
    assert.match(onWall, /Departures hall changes within about a minute\./); assert.doesNotMatch(onWall, /is lost/, 'nothing changed since it was sent');
    await p.click('#easyDialog button', 'Back'); await p.title('Earlier versions'); await p.key('Escape'); await p.closed();
    const [, quiet] = await ask('quiet');
    assert.match(quiet, /No TV shows it now\. What you changed and did not send is lost\./);
    await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog .easy-foot button'); await p.closed();
    assert.equal((await s.design('quiet')).document.modules[0].props.text.en, 'One en');
  });

  await t.test('Esc and the Back button go one step back, out of every window and part', async () => {
    const back = () => p.js('history.back()');
    const ways = [['Esc', () => p.key('Escape')], ['Back', back]];
    for (const [way, go] of ways) {
      await openCard(lobby);
      // a window over the picture: closed, and the picture stays as it was
      const windows = [
        ['another look', async () => { await fold('looks'); await p.click('[data-look-do="add"]'); await p.title('Another look at certain times'); }],
        ['change a look', async () => { await fold('looks'); await p.click('[data-look-do="change"]'); await p.title('Change “Delays”'); }],
        ['which TV', async () => { await p.click('#easyPutOn'); await p.title('Which TV?'); }],
        ['the whole screen', async () => { await p.click('#easyFull'); await p.until('the whole screen', `!!document.querySelector('.studio-preview-overlay')`); }],
        ['the pictures', async () => { await p.click('[data-easy="back-picture"]'); await p.until('the pictures', `document.querySelector('#studioDialog').open`); }]
      ];
      for (const [what, show] of windows) { await show(); await go(); await p.closed(); assert.equal(await p.js(`document.querySelector('#easyStart').hidden`), true, way + ' out of ' + what + ' stays in the editor'); await p.until('the address', `/design=${lobby}/.test(location.search)`); }
      // the words window opens from a part, and goes back to that part
      await p.click('#studioCanvas [data-module-type="text"]'); await p.until('its panel', `document.querySelector('#easyPanel h2')&&document.querySelector('#easyPanel h2').textContent==='Words'`);
      await p.click('[data-easy-nine="text"]'); await p.title('The same words in other languages'); await go(); await p.closed();
      assert.equal(await p.says('#easyPanel h2'), 'Words', way + ' goes back to the part');
      if (way === 'Esc') {
        // a field is left, then the part, then the design
        await p.click('[data-easy-word="text"]'); await go(); assert.deepEqual([await p.says('#easyPanel h2'), await p.js(`document.activeElement.matches('[data-easy-word]')`)], ['Words', false]);
        await go(); await p.until('all parts', `/Click anything on the picture/.test(document.querySelector('#easyPanel').innerText)`);
      }
      await go(); await p.start();
      // on the start page: the menu, the list of versions, the question
      await p.click(`[data-menu="${lobby}"]`); await p.click('[data-menu-do="versions"]'); await p.title('Earlier versions'); await p.until('the list', `!!document.querySelector('[data-version]')`);
      if (way === 'Esc') {
        await p.click('[data-version]'); await p.title('Go back to this one?'); await p.click('#easyDialog button', 'Back'); await p.title('Earlier versions');
        await go(); await p.closed(); assert.equal(await p.js(`document.querySelector('#easyStart').hidden`), false);
        await p.click(`[data-menu="${lobby}"]`); await p.until('the menu', `!!document.querySelector('[data-menu-do]')`); await go(); await p.until('no menu', `!document.querySelector('[data-menu-do]')`);
      } else { await p.click('#easyDialogClose'); await p.closed(); }
    }
  });

  assert.deepEqual(s.errors, [], 'the pages threw nothing');
});
