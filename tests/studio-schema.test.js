'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Schema = require('../fids-current/js/studio-schema.js');

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

test('Studio documents start separately with all display families and nine languages', () => {
  const document = Schema.newDocument({ family: 'fids' });
  assert.equal(document.schema, 'orion.airport-display-studio');
  assert.equal(document.schemaVersion, 1);
  assert.equal(document.airport.iata, 'YQM');
  assert.equal(document.deployment.host, 'yqm.orionconnected.com');
  assert.deepEqual(Object.keys(Schema.DISPLAY_FAMILIES), ['fids', 'gids', 'bids', 'checkin']);
  assert.deepEqual(Object.keys(Schema.MODULE_REGISTRY), Object.keys(Schema.DISPLAY_FAMILIES));
  assert.deepEqual(document.languages.enabled, ['en', 'fr', 'ar', 'es', 'de', 'it', 'pt', 'zh', 'ja']);
  assert.equal(document.compatibility.legacyFallback, true);
  assert.ok(document.modules.some((module) => module.type === 'weather'));
  assert.ok(document.modules.some((module) => module.type === 'advertisement'));
  assert.equal(Schema.validateDocument(document).valid, true);
});

test('Studio documents support independent airport subdomain sites without code forks', () => {
  const document = Schema.newDocument({
    family: 'gids',
    name: 'YHZ Gate 20',
    airport: {
      id: 'yhz',
      iata: 'yhz',
      name: 'Halifax Stanfield International Airport',
      timezone: 'America/Halifax',
      siteHost: 'yhz.orionconnected.com'
    }
  });
  assert.equal(document.airport.iata, 'YHZ');
  assert.equal(document.airport.siteHost, 'yhz.orionconnected.com');
  assert.equal(document.deployment.host, 'yhz.orionconnected.com');
  assert.equal(Schema.validateDocument(document).valid, true);
});

test('normalization rejects unknown families and unsupported language codes safely', () => {
  const document = Schema.normalizeDocument({
    schema: 'old-value',
    schemaVersion: 99,
    family: 'unknown',
    name: 'Recovered draft',
    languages: { enabled: ['fr', 'xx', 'fr'] }
  });
  assert.equal(document.family, 'fids');
  assert.equal(document.schemaVersion, 1);
  assert.deepEqual(document.languages.enabled, ['fr']);
  assert.equal(Schema.validateDocument(document).valid, true);
});

test('every module starts with a designable layout inside the canvas', () => {
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    const document = Schema.newDocument({ family });
    for (const module of document.modules) {
      for (const key of ['x', 'y', 'w', 'h']) {
        assert.ok(Number.isFinite(module.layout[key]), family + '/' + module.type + ' layout.' + key);
      }
      assert.ok(module.layout.x + module.layout.w <= 100.01);
      assert.ok(module.layout.y + module.layout.h <= 100.01);
    }
    assert.equal(Schema.validateDocument(document).valid, true);
  }
});

test('normalization migrates saved drafts that predate module layouts', () => {
  const document = Schema.normalizeDocument({
    family: 'fids',
    name: 'Pre-layout draft',
    modules: [
      { id: 'legacy_1', type: 'flight-table', enabled: true, order: 0, props: {} },
      { id: 'legacy_2', type: 'advertisement', enabled: true, order: 1, props: {}, layout: { x: 900, y: -20, w: 1, h: 'tall' } }
    ]
  });
  const table = document.modules.find((module) => module.id === 'legacy_1');
  assert.deepEqual(table.layout, Schema.moduleLayoutDefaults('fids', 'flight-table'));
  const advertisement = document.modules.find((module) => module.id === 'legacy_2');
  assert.ok(advertisement.layout.x <= 96);
  assert.ok(advertisement.layout.y >= 0);
  assert.ok(advertisement.layout.w >= 4);
  assert.equal(advertisement.layout.h, Schema.moduleLayoutDefaults('fids', 'advertisement').h);
  assert.equal(Schema.validateDocument(document).valid, true);
});

test('building blocks are family-agnostic and a blank document starts empty', () => {
  assert.deepEqual(Schema.BUILDING_BLOCKS.map((block) => block.type), ['text', 'box', 'image', 'clock']);
  assert.deepEqual(Schema.moduleLayoutDefaults('fids', 'text'), Schema.blockDefinition('text').layout);
  const blank = Schema.newDocument({ family: 'fids', blank: true, name: 'Blank' });
  assert.equal(blank.modules.length, 0);
  assert.equal(Schema.validateDocument(blank).valid, true);
  const withBlock = Schema.normalizeDocument({ family: 'fids', name: 'x', modules: [{ id: 'b1', type: 'box' }] });
  assert.deepEqual(withBlock.modules[0].layout, Schema.blockDefinition('box').layout);
});

test('a document carries its own editable flight list, normalized and capped', () => {
  const document = Schema.normalizeDocument({ family: 'fids', name: 'x', data: { flights: [
    { flight: 'AC 1983', city: 'Toronto', gate: '4', time: '5:30 AM', status: 'On time' },
    { flight: 12345, city: null, gate: 'A1B2C3DDD', time: '', status: undefined }
  ] } });
  assert.equal(document.data.flights.length, 2);
  assert.equal(document.data.flights[0].city, 'Toronto');
  assert.equal(document.data.flights[1].flight, '12345');
  assert.equal(document.data.flights[1].gate, 'A1B2C3');
  assert.equal(document.data.flights[1].status, 'On time');
  const overflow = Schema.normalizeDocument({ family: 'fids', name: 'x', data: { flights: new Array(80).fill({ flight: 'AC 1' }) } });
  assert.equal(overflow.data.flights.length, 40);
});

test('full-bleed chrome opts out of the safe-area clamp by definition', () => {
  for (const [family, type] of [['fids', 'airport-header'], ['fids', 'weather'], ['gids', 'boarding-state'], ['bids', 'oversize-message'], ['checkin', 'airline-brand']]) {
    const definition = Schema.MODULE_REGISTRY[family].find((item) => item.type === type);
    assert.equal(definition.keepSafe, false, family + '/' + type);
  }
  const table = Schema.MODULE_REGISTRY.fids.find((item) => item.type === 'flight-table');
  assert.notEqual(table.keepSafe, false);
});

test('validation names the module when a layout is broken', () => {
  const document = Schema.newDocument({ family: 'fids' });
  document.modules[1].layout = { x: 'left', y: 0, w: 50, h: 50 };
  const result = Schema.validateDocument(document);
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /Module 2 needs a numeric layout/);
});

test('a new design has the usual look and no other, of every kind', () => {
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) for (const blank of [false, true]) {
    const fresh = Schema.newDocument({ family, blank });
    assert.deepEqual(fresh.scenes, [{ id: 'default', label: 'Default', priority: 10, rule: { kind: 'none' }, overrides: {} }], family);
    assert.deepEqual(Schema.normalizeDocument(fresh).scenes, fresh.scenes, family + ': and gets none when it is read again');
  }
  assert.deepEqual(Schema.normalizeDocument({ family: 'fids' }).scenes.map((scene) => scene.id), ['default']);
});

test('a saved design keeps its states: the three ready ones with the rules a TV follows, their changes and their order', () => {
  const was = [
    { id: 'default', label: 'Default', priority: 10, rule: { kind: 'none' }, overrides: {} },
    { id: 'highlight', label: 'Operational highlight', priority: 20, rule: { kind: 'data', condition: 'any-boarding' }, overrides: { m1: { enabled: false } } },
    { id: 'delay', label: 'Delay emphasis', priority: 30, rule: { kind: 'data', condition: 'any-delayed' }, overrides: { m1: { props: { headline: 'Held' } } } },
    { id: 'emergency', label: 'Emergency override', priority: 100, rule: { kind: 'none' }, overrides: {} }
  ];
  const modules = [{ id: 'm1', type: 'advertisement', enabled: true, order: 0, props: {}, layout: { x: 1, y: 1, w: 10, h: 10 } }];
  const read = (scenes) => Schema.normalizeDocument(Object.assign({ family: 'fids', name: 'x', modules }, scenes === undefined ? {} : { scenes })).scenes;
  assert.deepEqual(read(was), was);
  // no rule on any of them: the two that had one have it
  assert.deepEqual(read(was.map(({ rule, ...rest }) => rest)), was);
  // as the server writes a state that was sent with no rule: none, and none stays
  const off = was.map((scene) => ({ ...scene, rule: { kind: 'none' } }));
  assert.deepEqual(read(off), off);
  // with no list at all it is read with the four; an empty list is an empty list
  assert.deepEqual(read(undefined).map((scene) => [scene.id, scene.priority, scene.rule, scene.overrides]), was.map((scene) => [scene.id, scene.priority, scene.rule, {}]));
  assert.deepEqual(read([]).map((scene) => scene.id), ['default']);
  assert.deepEqual(read(null).map((scene) => scene.id), ['default', 'highlight', 'delay', 'emergency']);
});

test('a kind of screen that is gone: no new one, a saved one keeps its kind and its name, and it goes on no TV', () => {
  assert.equal(Schema.newDocument({ family: 'baggage' }).family, 'fids');
  const saved = { schema: 'orion.airport-display-studio', schemaVersion: 1, id: 'ramp', name: 'Ramp', family: 'baggage', canvas: { width: 2560, height: 1080 }, modules: [{ id: 'm1', type: 'ramp-milestones', enabled: true, order: 0, props: {}, layout: { x: 2, y: 21, w: 44, h: 68 } }] };
  const document = Schema.normalizeDocument(saved);
  assert.deepEqual([document.family, document.canvas.width, document.modules[0].type, document.modules[0].layout], ['baggage', 2560, 'ramp-milestones', { x: 2, y: 21, w: 44, h: 68 }]);
  assert.deepEqual(Schema.validateDocument(document), { valid: false, errors: ['This kind of screen cannot go on a TV.'] });
  assert.deepEqual([Schema.isRetired('baggage'), Schema.isRetired('fids'), Schema.isRetired('toString'), Schema.isRetired(undefined)], [true, false, false, false]);
  assert.deepEqual(['baggage', 'checkin', 'toString', '', undefined].map(Schema.familyLabel), ['Baggage office', 'Check-in', '', '', '']);
  assert.equal(Schema.normalizeDocument({ family: 'toString' }).family, 'fids');
  // a part with no place of its own, and one with no parts at all
  assert.ok(Schema.normalizeDocument({ family: 'baggage', modules: [{ type: 'belt-health' }] }).modules[0].layout.w > 0);
  assert.equal(Schema.normalizeDocument({ family: 'baggage' }).family, 'baggage');
});

test('drafts without rules pick up the rules of the ready states on normalize', () => {
  const migrated = Schema.normalizeDocument({ family: 'fids', name: 'x', scenes: [
    { id: 'default', label: 'Default', priority: 10 },
    { id: 'delay', label: 'Delay emphasis', priority: 30 },
    { id: 'scene_night', label: 'Night', priority: 40, rule: { kind: 'time', from: '22:30', to: '05:15' } }
  ] });
  assert.deepEqual(migrated.scenes.find((scene) => scene.id === 'delay').rule, { kind: 'data', condition: 'any-delayed' });
  assert.deepEqual(migrated.scenes.find((scene) => scene.id === 'scene_night').rule, { kind: 'time', from: '22:30', to: '05:15' });
});

test('scene overrides survive normalization and drop broken entries', () => {
  const document = Schema.normalizeDocument({ family: 'fids', name: 'x', scenes: [
    { id: 'default', label: 'Default', priority: 10 },
    { id: 'delay', label: 'Delay emphasis', priority: 30, overrides: {
      module_a: { enabled: false, layout: { x: 5, y: 5, w: 90, h: 40 }, props: { headline: 'Held' } },
      module_b: { layout: { x: 'left', y: 0, w: 10, h: 10 } },
      module_c: 'garbage'
    } }
  ] });
  const delay = document.scenes.find((scene) => scene.id === 'delay');
  assert.deepEqual(delay.overrides.module_a, { enabled: false, layout: { x: 5, y: 5, w: 90, h: 40 }, props: { headline: 'Held' } });
  assert.deepEqual(delay.overrides.module_b, undefined);
  assert.deepEqual(delay.overrides.module_c, undefined);
  const invalidTime = Schema.normalizeScene({ id: 's', label: 'S', rule: { kind: 'time', from: '99:99', to: 'later' } }, 0);
  assert.deepEqual(invalidTime.rule, { kind: 'time', from: '22:00', to: '05:00' });
});


// v24287 — what staff may choose for the whole of a check-in screen, and the
// places of its parts in each layout.
test('a check-in screen: its corners, layout, letters and own colours as it is drawn, and its parts in each layout', () => {
  assert.deepEqual(Schema.checkinLook(undefined), { corners: 'round', arrange: 'flights-top', font: '', paint: null }, 'none chosen: the screen as it was');
  assert.deepEqual(Schema.checkinLook({ corners: 'square', arrange: 'side', font: 'ac-nord-text-bold', paint: { band: '#FFFFFF', rows: '#0B2545', words: '#F9C20B' } }),
    { corners: 'square', arrange: 'side', font: 'ac-nord-text-bold', paint: { band: '#ffffff', rows: '#0b2545', words: '#f9c20b' } });
  // what is not one of the lists is not drawn
  assert.deepEqual(Schema.checkinLook({ corners: 'oval', arrange: 'up', font: 'comic', paint: { band: '#fff', rows: '#000000', words: '#ffffff' } }), { corners: 'round', arrange: 'flights-top', font: '', paint: null });
  // the first of each list is the screen as it was
  assert.deepEqual([Schema.CHECKIN_LOOK.corners[0], Schema.CHECKIN_LOOK.arrange[0], Schema.CHECKIN_VIEWS[0]], ['round', 'flights-top', 'rows']);
  // the layout of a new screen is the first one
  const made = Object.fromEntries(Schema.MODULE_REGISTRY.checkin.map((part) => [part.type, part.layout]));
  for (const type of Object.keys(made)) assert.deepEqual(Schema.checkinSpot('flights-top', type), made[type], type);
  assert.deepEqual(Schema.checkinSpot('nowhere', 'counter-status'), made['counter-status'], 'an unknown layout is the first');
  assert.equal(Schema.checkinSpot('side', 'clock'), null, 'what staff added has no place of its own');
  for (const arrange of Schema.CHECKIN_LOOK.arrange) {
    const spots = Object.keys(made).map((type) => Schema.checkinSpot(arrange, type));
    for (const spot of spots) assert.ok(spot.x >= 0 && spot.y >= 0 && spot.x + spot.w <= 100 && spot.y + spot.h <= 100, arrange);
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), arrange + ': nothing over another')));
    // the header across the top, the messages along the foot, in all three
    assert.deepEqual(Schema.checkinSpot(arrange, 'airline-brand'), made['airline-brand']);
    assert.deepEqual(Schema.checkinSpot(arrange, 'passenger-message'), made['passenger-message']);
    // a copy: changing it changes no layout
    Schema.checkinSpot(arrange, 'flight-assignment').x = 50;
  }
  assert.deepEqual(Schema.checkinSpot('flights-top', 'flight-assignment'), made['flight-assignment']);
  const side = (type) => Schema.checkinSpot('side', type);
  assert.ok(side('flight-assignment').x + side('flight-assignment').w < side('counter-status').x && side('flight-assignment').y === side('counter-status').y, 'flights on the left, counters on the right');
  assert.ok(Schema.checkinSpot('counters-top', 'counter-status').y < Schema.checkinSpot('counters-top', 'flight-assignment').y);
  // the pieces of the next flights: false is left out
  assert.deepEqual(Schema.checkinColumns({}), { time: true, destination: true, gate: true, status: true, heads: true });
  assert.deepEqual(Schema.checkinColumns({ columns: { gate: false, heads: false, time: true, logo: false } }), { time: true, destination: true, gate: false, status: true, heads: false });
  // the reasons a canvas is refused, '' when it is kept
  assert.equal(Schema.checkinLookProblem({}), '');
  assert.equal(Schema.checkinLookProblem({ corners: 'oval' }), 'The corners can only be round or square');
  assert.equal(Schema.checkinLookProblem({ paint: { band: '#ffffff', rows: '#000000' } }), 'The words colour must be a colour like #1A2B3C');
});
