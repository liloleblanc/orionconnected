'use strict';
// WORDS THAT MOVE PAST (v24334), as the line at the foot of the flight boards:
// every language of the screen, one after the other, on one line. Where they are
// goes by the clock, so that a screen that is drawn anew does not begin again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('./render/studio-browser.js');

globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const WORKER = fs.readFileSync(path.join(__dirname, '../workers/fids-proxy.js'), 'utf8');

const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const words = (props) => ({ id: 'line', type: 'text', enabled: true, order: 1, layout: { x: 2, y: 90, w: 96, h: 5 }, props: Object.assign({ text: { en: 'Welcome to Moncton', fr: 'Bienvenue à Moncton' }, size: 2, moves: 'normal', uppercase: false }, props) });
const screen = (modules, family) => { const doc = Schema.newDocument({ airport: AIR, family: family || 'fids', blank: true, fromEmpty: true, id: 'one', name: 'One' }); doc.modules = modules; return Schema.normalizeDocument(doc); };
const context = (more) => Object.assign({ family: 'fids', airport: AIR, language: 'en', languages: ['en'], turns: ['en', 'fr'], direction: 'ltr', strictWords: true, nowMs: 1000000, flightNowMs: 1000000, screenShape: { width: 1920, height: 1080 }, rows: { departures: [], arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } }, more);
const line = (props, more) => (/<div class="fx-moves"[\s\S]*?<\/div>/.exec(Render.canvasHTML(screen([words(props)]), context(more))) || [''])[0];
const said = (html) => Array.from(html.matchAll(/<bdi lang="(\w+)" dir="(\w+)">([^<]*)<\/bdi>/g)).map((one) => one.slice(1));
const pace = (html) => ({ round: Number(/--round:([\d.]+)s/.exec(html)[1]), gone: Number(/--gone:-([\d.]+)s/.exec(html)[1]) });

test('each language of the screen after the other, whichever it has turned to; the words of a line by themselves', () => {
  const both = [['en', 'ltr', 'Welcome to Moncton'], ['fr', 'ltr', 'Bienvenue à Moncton']];
  assert.deepEqual(said(line()), both); assert.equal(line({}, { language: 'fr', languages: ['fr'] }), line(), 'it does not begin again when the language turns');
  assert.deepEqual(said(line({ text: { en: 'Moncton', fr: 'Moncton' } })), [['en', 'ltr', 'Moncton']], 'the same words once'); assert.deepEqual(said(line({}, { turns: ['fr'] })), [both[1]]);
  assert.deepEqual(said(line({ text: { en: 'One\nTwo', fr: 'Un' } })).map((one) => one[2]), ['One', 'Two', 'Un']);
  const arabic = line({ text: { ar: 'أهلا', en: 'Hello' } }, { turns: ['ar', 'en'], language: 'ar', languages: ['ar'], direction: 'rtl' }); assert.match(arabic, /class="fx-moves" dir="rtl"/); assert.deepEqual(said(arabic).map((one) => one[1]), ['rtl', 'ltr']);
  assert.match(line({ text: { en: '<b>x</b>', fr: 'y' } }), /&lt;b&gt;/, 'what staff type is never read as the page');
});

test('as fast as staff chose, and where the clock has it', () => {
  const [slow, normal, fast] = ['slow', 'normal', 'fast'].map((moves) => pace(line({ moves })).round); assert.ok(slow > normal && normal > fast && fast >= 6, [slow, normal, fast].join());
  const at = (ms) => pace(line({}, { nowMs: ms })), a = at(1000000), b = at(1003000); assert.equal(a.round, b.round); assert.ok(Math.abs((b.gone - a.gone + a.round) % a.round - 3) < 0.03, a.gone + ' ' + b.gone);
  // longer words take longer, at the same pace
  assert.ok(pace(line({ text: { en: 'Welcome to Moncton, and have a very good flight with us today', fr: 'Bienvenue' } })).round > normal);
  for (const moves of ['none', '', undefined]) assert.equal(line({ moves }), '');
});

test('they can hide no final call, and the server keeps the pace', () => {
  assert.deepEqual(Array.from(Schema.bothWays('text', { moves: 'slow' })), []); assert.equal(Schema.bothWays('text', { moves: 'none' }).length, 3);
  assert.match(WORKER, /moves: \{ one: \["", "none", "slow", "normal", "fast"\] \}/); assert.deepEqual(Array.from(Schema.MOVES), ['slow', 'normal', 'fast']);
  assert.match(fs.readFileSync(path.join(__dirname, '../fids-current/js/studio-render.js'), 'utf8'), /if \(Schema\.movesOf\(module\.type, props\)\) return false;/);
});

test('by hand: a line of words that moves, put at the foot of a flight list; it runs on, and on the TV too', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio, left = (root) => `(function(){var a=document.querySelector('${root} .fx-moves>span'),b=document.querySelector('${root} .fx-moves');return a?(a.getBoundingClientRect().left-b.getBoundingClientRect().left)/b.getBoundingClientRect().width:null;})()`;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="fids"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="text"][data-shows="moving"]'); await p.until('it moves', `!!document.querySelector('#studioCanvas .canvas-module.is-selected .fx-moves>span')`);
  const runs = async (page, root) => { let fell = false; for (let n = 0, was = await page.js(left(root)); n < 40 && !fell; n += 1) { await s.sleep(150); const now = await page.js(left(root)); fell = now < was - 0.002; was = now; } return fell; };
  assert.equal(await runs(p, '#studioCanvas'), true); assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-choice="align"],#easyPanel [data-choice="halves"]').length`), 0, 'no button that does nothing');
  assert.match(await p.js(`document.querySelector('#studioCanvas .fx-moves').innerText`), /Welcome[\s\S]*Bienvenue/);
  await p.click('#easyPanel [data-choice="moves"][data-value="none"]'); await p.until('it stands', `!document.querySelector('#studioCanvas .fx-moves')`); await p.click('#easyPanel [data-choice="moves"][data-value="fast"]'); await p.until('it moves again', `!!document.querySelector('#studioCanvas .fx-moves')`);
  const doc = await p.saved(); assert.equal(doc.modules.find((one) => one.type === 'text').props.moves, 'fast');
  await p.click('#easyPutOn'); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('HALL22', '10:05:00'); await tv.until('the line on the TV', `!!document.querySelector('.fx-moves>span')`); assert.equal(await runs(tv, 'body'), true);
  assert.deepEqual(s.errors, []);
});
