/* THE READY TEMPLATES OF THE STUDIO (v24310).
 *
 * A template is nothing special: it is an ordinary screen made ONLY of the
 * pieces that staff can add themselves (studio-schema.js OPEN_PARTS and
 * BUILDING_BLOCKS), already laid out well. The start page draws each one with
 * the renderer of the TVs and the example flights; pressing it makes a new
 * design, and every piece of it is moved, changed, hidden or deleted like any
 * other. Nothing that draws a screen knows of this file: a TV never loads it.
 *
 * ANOTHER TEMPLATE IS ANOTHER ENTRY OF THE LIST, WITH NO NEW CODE (and its
 * name for staff beside the others, TEMPLATE_NAMES in studio.js: this file has
 * no words of its own, so the guard of the passenger languages reads it whole):
 *   id          what it is called here, and in the list of names
 *   family      the kind of screen: fids, gids, bids or checkin
 *   screens     one, or several that belong together (the three of a gate);
 *               each with
 *     canvas    the ground: a colour, or that of the airline of the flight
 *     parts     its pieces, the ones behind first:
 *                 id     its own, and no other part of this file has it: a
 *                        part keeps it in the design, which is how the same
 *                        piece is found when the screen is turned
 *                 type   the piece, with its props as the editor writes them.
 *                        A piece of the flight shows what the last word of its
 *                        name says (gate1-city is the city)
 *                 words  for words: a key of board-strings.js, or several of
 *                        which the first is taken that is whole in all nine
 *                        languages for this airport. Never words of its own
 *                 wide   where it stands on a wide TV, and tall on a tall one:
 *                        [from the left, from the top, width, height], in
 *                        hundredths of the picture
 *                 tallProps  what is different on a tall one (a letter size is
 *                        a share of the width of the picture)
 *     looks     only for the moments the pieces do not say by themselves: when
 *               (studio-schema.js SCENE_RULE_CONDITIONS), and of each part that
 *               is not as usual its places, or off / on
 *
 * tests/studio-templates.test.js holds every one of them: the server takes it
 * as it is, nothing leaves the picture, nothing stands on something else where
 * it should not, in both shapes.
 */
(function (root, factory) {
  const api = factory(root && root.OrionStudioSchema || (typeof require === 'function' ? require('./studio-schema.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioTemplates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema) {
  'use strict';

  const SIZES = Object.freeze({ wide: Object.freeze({ width: 1920, height: 1080 }), tall: Object.freeze({ width: 1080, height: 1920 }) });
  const AIRLINE = 'airline';
  const NAVY = '#0b2545', AMBER = '#f9c20b';

  // screen 3 while the flight boards, when its gate is closed and when it is
  // late: that takes the place of the boarding time, which is over, or not known
  function statusNow(when, more) { return { id: when, when: when, parts: Object.assign({ 'gate3-boarding': { on: false }, 'gate3-status': { on: true } }, more) }; }
  // a piece of the flight, named by what it shows (studio-schema.js
  // FLIGHT_FACTS and GATE_FACTS), and any other part
  function piece(id, props, wide, tall, tallProps) { return part(id, 'flight-piece', Object.assign({ shows: id.split('-')[1] }, props), wide, tall, tallProps); }
  function part(id, type, props, wide, tall, tallProps) { return { id: id, type: type, props: props, wide: wide, tall: tall, tallProps: tallProps || null }; }
  function words(id, keys, props, wide, tall, tallProps) { return Object.assign(part(id, 'text', props, wide, tall, tallProps), { words: [].concat(keys) }); }
  // (of one airline, as the counters are: the first of the airport until staff
  // choose another)
  function ofAirline(one) { return Object.assign(one, { ofAirline: true }); }
  // (there, and hidden until a look turns it on)
  function hidden(one) { return Object.assign(one, { off: true }); }
  // a fact in a card of its own: its words are as large as the card allows
  function card(ground, more) { return Object.assign({ fitBox: true, align: 'center', surface: ground }, more); }

  // THE TOP OF A GATE SCREEN, the same on each: the logo of the airline, the
  // logo of the airport, the clock, and the gate. band: a strip in the colour
  // of the airline behind it, where the screen is a photo.
  function gateTop(name, band) {
    return (band ? [part(name + '-band', 'box', { fill: NAVY, fillFrom: AIRLINE, radius: 0, keepSafe: false }, [0, 0, 100, 16], [0, 0, 100, 13.5])] : []).concat([
      piece(name + '-logo', { align: 'left' }, [2.5, 3, 27, 10], [4, 1.6, 52, 5.4]),
      part(name + '-airport', 'logo', { align: 'right', white: true }, [46, 3.2, 15, 9.6], [4, 8, 34, 4], { align: 'left' }),
      part(name + '-clock', 'clock', { size: 4.6, showDate: false }, [63, 3, 18, 10], [42, 7.8, 30, 4.4], { size: 6.4 }),
      piece(name + '-gate', card('glass', { weight: 900, keepSafe: false }), [83.5, 0, 16.5, 16], [74, 0, 26, 13.5])
    ]);
  }

  // with no flight there is no airline: the logo of the airport takes its place
  function noAirline(name) { return { [name + '-logo']: { on: false }, [name + '-airport']: { wide: [2.5, 3.2, 20, 9.6], tall: [4, 1.6, 52, 5.4], props: { align: 'left' } } }; }
  // a flight that is cancelled, or late with nobody knowing until when, has no
  // boarding time: the departure takes that place too
  function noBoarding(name, wide, tall, when, more) { return { id: when || 'gate-no-boarding', when: when || 'gate-no-boarding', parts: Object.assign({ [name + '-boarding']: { on: false }, [name + '-time']: { wide: wide, tall: tall } }, more) }; }

  const LIST = [
    { id: 'gate-set', family: 'gids', screens: [
      // 1 - THE FLIGHT: where it goes, when, and the minutes to boarding. With
      // nothing to count, the place of the minutes says what to do now.
      { canvas: { background: NAVY },
        parts: [part('gate1-photo', 'city-photo', { keepSafe: false }, [0, 0, 100, 100], [0, 0, 100, 100])].concat(gateTop('gate1', true), [
          piece('gate1-flight', { size: 4.4, weight: 900 }, [2.5, 20.4, 32, 9], [4, 15.6, 52, 5], { size: 7.4 }),
          piece('gate1-status', card('solid'), [38.5, 20.4, 20, 9], [60, 15.6, 36, 5]),
          piece('gate1-city', { size: 9, weight: 900, showLabel: false }, [2.5, 30.6, 56, 23], [4, 21.4, 92, 13], { size: 12 }),
          piece('gate1-weather', { fitBox: true }, [2.5, 56, 27, 15.8], [4, 35.6, 45, 8.4]),
          piece('gate1-localtime', { fitBox: true }, [31.5, 56, 27, 15.8], [51, 35.6, 45, 8.4]),
          piece('gate1-boarding', card(AIRLINE), [2.5, 73.6, 27, 22], [4, 84.4, 45, 13]),
          piece('gate1-time', card(AIRLINE), [31.5, 73.6, 27, 22], [51, 84.4, 45, 13]),
          piece('gate1-countdown', card(AIRLINE, { color: AMBER, weight: 900, instead: true }), [61, 20.4, 36.5, 75.2], [4, 44.8, 92, 37.4])
        ]), looks: [
          noBoarding('gate1', [2.5, 73.6, 56, 22], [4, 84.4, 92, 13]),
          { id: 'gate-none', when: 'gate-none', parts: noAirline('gate1') }
        ] },
      // 2 - GETTING READY: the way of the flight, what to do now, what comes later
      { canvas: { background: NAVY, backgroundFrom: AIRLINE },
        parts: gateTop('gate2', false).concat([
          piece('gate2-steps', { surface: 'glass' }, [2.5, 19, 55, 56], [4, 15.4, 92, 41]),
          piece('gate2-todo', { surface: 'glass' }, [59.5, 19, 38, 56], [4, 58.4, 92, 24]),
          part('gate2-later', 'flight-table', { later: true, surface: 'glass' }, [2.5, 78, 95, 17.6], [4, 84.4, 92, 13])
        ]), looks: [
          { id: 'gate-last', when: 'gate-last', parts: {
            'gate2-later': { on: false }, 'gate2-steps': { wide: [2.5, 19, 55, 76.6], tall: [4, 15.4, 92, 51] }, 'gate2-todo': { wide: [59.5, 19, 38, 76.6], tall: [4, 68.4, 92, 29] } } },
          { id: 'gate-none', when: 'gate-none', parts: Object.assign(noAirline('gate2'), {
            'gate2-later': { on: false }, 'gate2-steps': { on: false }, 'gate2-todo': { wide: [2.5, 19, 95, 76.6], tall: [4, 15.4, 92, 82] } }) }
        ] },
      // 3 - FOR PEOPLE IN THE SEATS: the adverts of the airport, large, and the
      // photo of the city behind them, or the steps of the flight where there is
      // no photo, so that the place is never empty (instead: the same for the
      // aeroplane, when nobody knows which one it is)
      { canvas: { background: NAVY, backgroundFrom: AIRLINE },
        parts: [
          piece('gate3-logo', { align: 'left' }, [2.5, 2.8, 20, 8.4], [4, 1.6, 46, 4]),
          piece('gate3-flight', { size: 3, weight: 900 }, [24.5, 2.8, 14, 8.4], [4, 5.8, 46, 3], { size: 5 }),
          piece('gate3-city', { size: 3, showLabel: false }, [39.5, 2.8, 25, 8.4], [4, 8.8, 46, 3.4], { size: 5 }),
          piece('gate3-boarding', card('glass', { keepSafe: false }), [65.5, 0, 17, 14], [52, 0, 24, 12.4]),
          piece('gate3-gate', card('glass', { weight: 900, keepSafe: false }), [83.5, 0, 16.5, 14], [77, 0, 23, 12.4]),
          hidden(piece('gate3-status', card('glass', { keepSafe: false }), [65.5, 0, 17, 14], [52, 0, 24, 12.4])),
          hidden(part('gate3-airport', 'logo', { align: 'left', white: true }, [2.5, 2.8, 20, 8.4], [4, 3.2, 46, 6])),
          part('gate3-photo', 'city-photo', { radius: 1, instead: true }, [2.5, 16, 66, 79.6], [4, 14.2, 92, 49], { radius: 2 }),
          part('gate3-adverts', 'advertisement', { quiet: true }, [2.5, 16, 66, 79.6], [4, 14.2, 92, 49]),
          piece('gate3-weather', card('glass', { align: 'left' }), [70.5, 16, 27, 17], [4, 65, 45, 10]),
          piece('gate3-localtime', card('glass', { align: 'left' }), [70.5, 35, 27, 17], [51, 65, 45, 10]),
          hidden(piece('gate3-time', card('glass', { align: 'left', keepSafe: false }), [70.5, 35, 27, 17], [51, 65, 45, 10])),
          piece('gate3-aircraft', { surface: 'glass', instead: true }, [70.5, 54, 27, 41.6], [4, 76.8, 92, 20.6])
        ], looks: [
          // (a final call and a cancelled flight have their band on every screen)
          statusNow('gate-boarding'), statusNow('gate-closed'),
          // late: the time it leaves now, in the place of the time at the other end
          statusNow('gate-delayed', { 'gate3-localtime': { on: false }, 'gate3-time': { on: true } }),
          { id: 'gate-cancelled', when: 'gate-cancelled', parts: { 'gate3-boarding': { on: false }, 'gate3-time': { on: true, wide: [65.5, 0, 17, 14], tall: [52, 0, 24, 12.4], props: { align: 'center' } } } },
          { id: 'gate-none', when: 'gate-none', parts: {
            'gate3-airport': { on: true }, 'gate3-logo': { on: false }, 'gate3-flight': { on: false }, 'gate3-city': { on: false }, 'gate3-boarding': { on: false },
            'gate3-weather': { on: false }, 'gate3-localtime': { on: false }, 'gate3-aircraft': { on: false },
            'gate3-photo': { wide: [2.5, 16, 95, 79.6], tall: [4, 14.2, 92, 83.2] }, 'gate3-adverts': { wide: [2.5, 16, 95, 79.6], tall: [4, 14.2, 92, 83.2] } } }
        ] }
    ] },

    { id: 'gate-one', family: 'gids', screens: [
      { canvas: { background: NAVY },
        parts: [part('gate0-photo', 'city-photo', { keepSafe: false }, [0, 0, 100, 100], [0, 0, 100, 100])].concat(gateTop('gate0', true), [
          piece('gate0-flight', { size: 4.4, weight: 900 }, [2.5, 20.4, 32, 9], [4, 15.6, 52, 5], { size: 7.4 }),
          piece('gate0-status', card('solid'), [38.5, 20.4, 20, 9], [60, 15.6, 36, 5]),
          piece('gate0-city', { size: 9, weight: 900, showLabel: false }, [2.5, 30.6, 56, 23], [4, 21.4, 92, 11], { size: 12 }),
          piece('gate0-weather', { fitBox: true }, [2.5, 56, 27, 15.8], [4, 33.2, 45, 7.8]),
          piece('gate0-localtime', { fitBox: true }, [31.5, 56, 27, 15.8], [51, 33.2, 45, 7.8]),
          piece('gate0-boarding', card(AIRLINE), [2.5, 73.6, 27, 22], [4, 86.4, 45, 11]),
          piece('gate0-time', card(AIRLINE), [31.5, 73.6, 27, 22], [51, 86.4, 45, 11]),
          piece('gate0-countdown', card(AIRLINE, { color: AMBER, weight: 900, instead: true }), [61, 20.4, 36.5, 33.4], [4, 41.6, 92, 17]),
          piece('gate0-aircraft', { surface: AIRLINE, instead: true }, [61, 56.6, 36.5, 39], [4, 60.2, 92, 24.6])
        ]), looks: [
          noBoarding('gate0', [2.5, 73.6, 56, 22], [4, 86.4, 92, 11]),
          // cancelled: no aeroplane to look out for, and what to do has the room
          noBoarding('gate0', [2.5, 73.6, 56, 22], [4, 86.4, 92, 11], 'gate-cancelled', { 'gate0-aircraft': { on: false }, 'gate0-countdown': { wide: [61, 20.4, 36.5, 75.2], tall: [4, 41.6, 92, 43.2] } }),
          { id: 'gate-none', when: 'gate-none', parts: Object.assign(noAirline('gate0'), { 'gate0-boarding': { on: false }, 'gate0-time': { on: false }, 'gate0-aircraft': { on: false }, 'gate0-countdown': { wide: [61, 20.4, 36.5, 75.2], tall: [4, 41.6, 92, 55.8] } }) }
        ] }
    ] },

    { id: 'flight-list', family: 'fids', screens: [
      { canvas: { background: '#08203f' },
        parts: [
          part('list-airport', 'logo', { align: 'left', white: true }, [2.5, 3, 14, 11], [4, 1.8, 44, 6]),
          words('list-title', 'appDep', { size: 5.4, weight: 900, uppercase: false, align: 'left' }, [18, 3, 41, 11], [4, 9, 56, 5.4], { size: 8.6 }),
          piece('list-weather', { here: true, size: 3, showLabel: false, align: 'right' }, [60, 3, 17, 11], [62, 9, 34, 5.4], { size: 4.6 }),
          part('list-clock', 'clock', { size: 4.6 }, [79, 3, 18.5, 11], [58, 1.8, 38, 6], { size: 8 }),
          part('list-flights', 'flight-table', { maxRows: 6, big: true, sort: 'manual' }, [2.5, 17, 95, 71], [4, 16, 92, 76], { maxRows: 12, columns: { airline: false } }),
          words('list-welcome', ['tickerPickWelcome', 'greetBoard'], { size: 2.6, align: 'center' }, [2.5, 89.6, 95, 7], [4, 93, 92, 4.6], { size: 4 })
        ], looks: [] }
    ] },

    { id: 'baggage', family: 'bids', screens: [
      { canvas: { background: '#08203f' },
        parts: [
          part('bags-photo', 'city-photo', { here: true, keepSafe: false }, [0, 0, 100, 100], [0, 0, 100, 100]),
          part('bags-airport', 'logo', { align: 'left', white: true }, [2.5, 3, 14, 11], [4, 1.8, 44, 6]),
          words('bags-title', 'greetBags', { size: 4.6, weight: 900, uppercase: false, align: 'left' }, [18, 3, 57, 11], [4, 9, 92, 5], { size: 7.4 }),
          part('bags-clock', 'clock', { size: 4.6, showDate: false }, [78, 3, 19.5, 11], [58, 1.8, 38, 6], { size: 8 }),
          piece('bags-belt', card('solid', { weight: 900, color: AMBER }), [2.5, 17, 33, 78.6], [4, 15.6, 92, 40]),
          part('bags-flights', 'claim-table', { maxRows: 3, big: true, oneBelt: true, sort: 'manual', columns: { airline: false, gate: false, time: false } }, [37.5, 17, 60, 78.6], [4, 57.2, 92, 40.2])
        ], looks: [] }
    ] },

    { id: 'check-in', family: 'checkin', screens: [
      { canvas: {},
        parts: [
          ofAirline(part('desk-airline', 'airline-brand', { keepSafe: false }, [0, 0, 100, 18], [0, 0, 100, 18])),
          ofAirline(part('desk-flights', 'flight-assignment', {}, [2, 20, 96, 38], [2, 20, 96, 38])),
          part('desk-steps', 'checkin-steps', {}, [2, 60, 96, 37], [2, 60, 96, 37])
        ], looks: [] }
    ] }
  ];

  function find(id) { return LIST.find(function (template) { return template.id === id; }) || null; }
  function box(at) { return { x: at[0], y: at[1], w: at[2], h: at[3] }; }
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  // what a part is in one shape: its place, and its props there
  function propsIn(one, shape) { return copy(shape === 'tall' ? Object.assign({}, one.props, one.tallProps) : one.props); }

  // ONE SCREEN OF A TEMPLATE, as the editor puts it in a design:
  // { canvas, modules, scenes }. said(key) gives ready words in all nine
  // languages, or null when one is missing: then the words are left out.
  // airline is the code of the airline of a part that is of one.
  function make(screen, shape, said, airline) {
    const canvas = Object.assign({}, SIZES[shape] || SIZES.wide, screen.canvas), modules = [];
    screen.parts.forEach(function (one) {
      const props = propsIn(one, shape);
      if (one.words) {
        const map = one.words.map(said).find(Boolean);
        if (!map) return;
        props.text = map;
      }
      if (one.ofAirline && airline) props.airline = airline;
      modules.push({ id: one.id, type: one.type, enabled: one.off !== true, order: modules.length, props: props, layout: box(one[shape] || one.wide) });
    });
    const scenes = (screen.looks || []).map(function (look, index) {
      const overrides = {};
      Object.keys(look.parts).forEach(function (id) {
        const its = look.parts[id], entry = {};
        if (typeof its.on === 'boolean') entry.enabled = its.on;
        if (its[shape]) entry.layout = box(its[shape]);
        if (its.props) entry.props = copy(its.props);
        overrides[id] = entry;
      });
      return { id: look.id, priority: 20 + index * 10, rule: { kind: 'data', condition: look.when }, overrides: overrides };
    });
    return { canvas: canvas, modules: modules, scenes: scenes };
  }

  // the part of a template with this name, and the looks of its screen
  function partOf(id) {
    for (const template of LIST) for (const screen of template.screens) {
      const one = screen.parts.find(function (its) { return its.id === id; });
      if (one) return { part: one, looks: screen.looks || [] };
    }
    return null;
  }

  // v24323 - THE PIECES OF A PART THAT WAS TAKEN APART (studio-apart.js) carry its
  // name, and what they are of it. Turned, they stand in the place the part has
  // in that shape as they stood in its place before, with letters to match.
  // (v24331: the later flights without their title keep the name of the part they
  // came from, and are a piece of it as the title is)
  function isLoose(module) { return !!module.props && module.props.later === true && module.props.showTitle === false; }
  function wholeOf(module) { return isLoose(module) ? null : partOf(module.id); }
  function pieceFrom(module) { return isLoose(module) ? partOf(module.id) : partOf(module.id) ? null : cameFrom(module.id); }
  function cameFrom(id) { const end = String(id).indexOf('__'); return end > 0 ? partOf(String(id).slice(0, end)) : null; }
  function isPiece(module) { const props = module.props || {}; return !!props.only || !!props.step || module.type === 'clock' && (props.showDate === false || props.showTime === false); }
  function lettersIn(size, by) { return Math.round(Math.min(60, Math.max(1, size * by)) * 100) / 100; }
  function carryOver(module, from, to, was, shape) {
    const at = module.layout, before = SIZES[was], after = SIZES[shape], size = Number(module.props.size);
    // (to a tall screen no letter larger than its place allows; back again the
    // same the other way, or they would be smaller after every turn)
    const by = Math[shape === 'tall' ? 'min' : 'max'](to.w * after.width / (from.w * before.width), to.h * after.height / (from.h * before.height));
    const line = function (start, size, old, now) {
      // (a box can be a thin line: studio-schema.js leastSide)
      const long = Math.min(100, Math.max(Schema.leastSide(module.type), size / old[1] * now[1])), middle = now[0] + (start + size / 2 - old[0]) / old[1] * now[1];
      return [Math.round(Math.min(100 - long, Math.max(0, middle - long / 2)) * 100) / 100, Math.round(long * 100) / 100];
    };
    const x = line(at.x, at.w, [from.x, from.w], [to.x, to.w]), y = line(at.y, at.h, [from.y, from.h], [to.y, to.h]);
    return Object.assign({ layout: { x: x[0], y: y[0], w: x[1], h: y[1] } }, size ? { size: lettersIn(size, by * before.width / after.width, module) } : {});
  }
  // THE PIECES OF A CARD OF STAFF'S OWN (studio-apart.js marks its ground): the
  // card keeps its share of the picture, with its words close together in the
  // middle of it. So do they, while they stay on it. Where they have no room for
  // that they keep their share too, as everything else does: then nothing is
  // lost when the screen is turned back. times: what was done in the usual look.
  function asClose(parts, was, shape, times) {
    const out = {}, before = SIZES[was], after = SIZES[shape], by = before.height / after.height * after.width / before.width;
    const middle = function (at) { return { x: at.x + at.w / 2, y: at.y + at.h / 2 }; };
    // (how high the letters of a part are, in hundredths of the picture)
    const letters = function (part, screen) { return (Number(part.props.size) || 0) * screen.width / screen.height; };
    parts.filter(function (part) { return part.type === 'box' && part.props.card === true && part.section && !cameFrom(part.id); }).sort(function (a, b) { return a.layout.w * a.layout.h - b.layout.w * b.layout.h; }).forEach(function (ground) {
      const on = ground.layout, its = parts.filter(function (part) { const at = middle(part.layout); return !out[part.id] && part.section === ground.section && isPiece(part) && !cameFrom(part.id) && at.x > on.x && at.x < on.x + on.w && at.y > on.y && at.y < on.y + on.h; });
      const moved = function (part, now) {
        const at = part.layout, size = letters(part, after), h = now === 1 ? at.h : now > 1 && at.h <= 4.01 && size ? Math.max(4, size * 1.3) : Math.max(4, at.h * now);
        return { y: middle(on).y + (middle(at).y - middle(on).y) * now - h / 2, h: h };
      };
      const fits = function (now) { return its.every(function (part) { const at = moved(part, now); return at.y > on.y - 1 && at.y + at.h < on.y + on.h + 1; }); };
      // (letters much higher than their place: they had no room on the way here)
      const held = its.some(function (part) { return letters(part, before) > 1.5 * part.layout.h; });
      // (v24332: the card of a ready part of an older screen has words of staff's own
      // between its pieces: all of them keep their share)
      if (its.length && parts.some(function (part) { const at = middle(part.layout); return part.props.font === Schema.OLDER_LETTERS && part.section === ground.section && at.x > on.x && at.x < on.x + on.w && at.y > on.y && at.y < on.y + on.h; })) times[ground.id] = 1;
      if (!times[ground.id]) times[ground.id] = !fits(1) || !fits(by) || by < 1 && held ? 1 : by;
      its.forEach(function (part) {
        const at = part.layout, now = moved(part, times[ground.id]), low = Math.min(on.y, 100 - now.h), y = Math.max(low, Math.min(Math.max(low, on.y + on.h - now.h), now.y));
        out[part.id] = { layout: times[ground.id] === 1 ? at : { x: at.x, y: Math.round(y * 100) / 100, w: at.w, h: Math.round(now.h * 100) / 100 } };
      });
    });
    return out;
  }
  // where all of them go: { layout, size } of each, in the usual look and, where
  // a look has places or letters of its own for them, there: { usual, looks }
  function turned(doc, was, shape) {
    const usual = {}, looks = {}, times = {};
    doc.modules.forEach(function (module) {
      const its = pieceFrom(module);
      if (its) usual[module.id] = carryOver(module, box(its.part[was]), box(its.part[shape]), was, shape);
    });
    Object.assign(usual, asClose(doc.modules, was, shape, times));
    (doc.scenes || []).forEach(function (scene) {
      const overrides = scene.overrides || {}, mine = looks[scene.id] = {};
      const there = doc.modules.map(function (module) { const its = overrides[module.id] || {}; return Object.assign({}, module, { layout: its.layout || module.layout, props: Object.assign({}, module.props, its.props) }); });
      there.forEach(function (module) {
        const entry = overrides[module.id], own = entry && entry.layout, size = Number(module.props.size), now = usual[module.id];
        if (!entry || !own && !(entry.props && entry.props.size)) return;
        const its = pieceFrom(module), look = its && its.looks.find(function (one) { return one.id === scene.id; }), place = look && look.parts[its.part.id];
        // (the list of pieces that staff moved there goes where they go)
        const whole = !its && own && partOf(module.id), set = whole && (whole.looks.find(function (one) { return one.id === scene.id; }) || { parts: {} }).parts[module.id];
        if (whole && !(set && set[shape]) && whole.part.type === module.type && doc.modules.some(function (one) { const from = pieceFrom(one); return !!from && from.part === whole.part; })) mine[module.id] = { layout: carryOver(module, box(whole.part[was]), box(whole.part[shape]), was, shape).layout };
        if (own && its) mine[module.id] = carryOver(module, box(place && place[was] || its.part[was]), box(place && place[shape] || its.part[shape]), was, shape);
        else if (!own && now && now.size) mine[module.id] = { size: lettersIn(size, now.size / Number(doc.modules.find(function (one) { return one.id === module.id; }).props.size), module) };
      });
      // (as in the usual look, whether staff moved all of them there or one)
      const close = asClose(there, was, shape, times);
      Object.keys(close).forEach(function (id) { if (overrides[id] && overrides[id].layout) mine[id] = close[id]; });
    });
    return { usual: usual, looks: looks };
  }

  function shapeOf(canvas) { return canvas && Number(canvas.height) > Number(canvas.width) ? 'tall' : 'wide'; }

  // the letters a look has of its own, or none
  function ownSize(entry, size) {
    const props = Object.assign({}, entry.props);
    if (size === undefined) delete props.size; else props.size = size;
    if (Object.keys(props).length) entry.props = props; else delete entry.props;
  }

  // THE SCREEN TURNED, for a tall TV or back. A part of a template goes to the
  // place the template has for it in that shape, with the letters it has there;
  // everything else keeps its share of the picture, so what stood side by side
  // still does.
  // (v24332: a slant that is whole leans as far as it did, in its own widths: the
  // plate of a top bar that was taken apart keeps to its slanted edge)
  function leanIn(skew, was, shape) {
    const by = SIZES[shape].width / SIZES[was].width / (SIZES[shape].height / SIZES[was].height), exact = shape === 'tall' ? 1000 : 100;
    return Math.max(-45, Math.min(45, Math.round(Math.atan(Math.tan(Number(skew) * Math.PI / 180) * by) * 180 / Math.PI * exact) / exact));
  }
  function turn(doc, shape) {
    const was = shapeOf(doc.canvas), titles = was === shape ? null : titlesOf(doc, was);
    const pieces = was === shape ? { usual: {}, looks: {} } : turned(doc, was, shape);
    Object.assign(doc.canvas, SIZES[shape]);
    doc.modules.forEach(function (module) {
      const its = wholeOf(module), now = pieces.usual[module.id];
      if (module.props.whole === true && Number(module.props.skew)) module.props.skew = leanIn(module.props.skew, was, shape);
      if (now) { module.layout = now.layout; if (now.size) module.props.size = now.size; }
      if (!its || its.part.type !== module.type) return;
      module.layout = box(its.part[shape]);
      const props = propsIn(its.part, shape);
      Object.keys(its.part.tallProps || {}).forEach(function (key) { if (props[key] === undefined) delete module.props[key]; else module.props[key] = props[key]; });
    });
    (doc.scenes || []).forEach(function (scene) {
      Object.keys(scene.overrides || {}).forEach(function (id) {
        const entry = scene.overrides[id], own = doc.modules.find(function (one) { return one.id === id; }), its = entry.layout && own && wholeOf(own), look = its && its.looks.find(function (one) { return one.id === scene.id; });
        if (look && look.parts[id] && look.parts[id][shape]) entry.layout = box(look.parts[id][shape]);
        if (own && own.props.whole === true && entry.props && Number(entry.props.skew)) entry.props.skew = leanIn(entry.props.skew, was, shape);
      });
      const mine = pieces.looks[scene.id] || {};
      Object.keys(mine).forEach(function (id) {
        const entry = scene.overrides[id], module = doc.modules.find(function (one) { return one.id === id; });
        if (mine[id].layout) entry.layout = mine[id].layout;
        if (mine[id].size) ownSize(entry, mine[id].size === module.props.size ? undefined : mine[id].size);
      });
    });
    if (titles) titlesTo(doc, shape, titles);
    return doc;
  }
  // (v24331: the titles of a list that was taken apart: their line is as high as
  // the list has it in that shape, or as much higher as staff made it)
  function inLookOf(doc, scene) {
    const own = scene && scene.overrides || {};
    return doc.modules.map(function (module) { const its = own[module.id] || {}; return { id: module.id, type: module.type, layout: its.layout || module.layout, props: Object.assign({}, module.props, its.props) }; });
  }
  function lineHigh(list, shape) { const by = SIZES[shape].height / SIZES[shape].width; return Schema.titleLine(list.layout.h * by, list.layout.w) / by; }
  function titlesOf(doc, was) {
    return [null].concat(doc.scenes || []).map(function (scene) {
      const parts = inLookOf(doc, scene), lists = parts.filter(function (part) { return ((part.props || {}).row || {}).heads === 'apart'; });
      return lists.map(function (list) { return { id: list.id, top: list.layout.y, line: lineHigh(list, was), its: parts.filter(function (part) { return Schema.onTitleLine(list, part); }).map(function (part) { return { id: part.id, y: part.layout.y, h: part.layout.h }; }) }; });
    });
  }
  function titlesTo(doc, shape, titles) {
    const two = function (number) { return Math.round(number * 100) / 100; };
    [null].concat(doc.scenes || []).forEach(function (scene, index) {
      const parts = inLookOf(doc, scene);
      titles[index].forEach(function (had) {
        const list = parts.find(function (part) { return part.id === had.id; }), by = lineHigh(list, shape) / had.line;
        had.its.forEach(function (one) {
          const module = doc.modules.find(function (part) { return part.id === one.id; }), entry = scene ? (scene.overrides || {})[one.id] : module, high = Math.max(Schema.leastSide(module.type), one.h * by);
          if (entry && entry.layout) entry.layout = Object.assign({}, entry.layout, { y: two(Math.min(100 - high, Math.max(0, list.layout.y + (one.y - had.top) * by))), h: two(high) });
        });
      });
    });
  }

  // WHERE EVERYTHING STANDS in the shape a screen has now, and the same put
  // back: a screen turned to a tall TV and back again is as staff had it, not
  // as the template began. Of a part that is gone, or came since, nothing.
  function keysOf(id) { const its = partOf(id); return ['size'].concat(Object.keys(its && its.part.tallProps || {})).filter(function (key, index, all) { return all.indexOf(key) === index; }); }
  function places(doc) {
    const parts = {}, looks = {};
    doc.modules.forEach(function (module) {
      const props = {};
      keysOf(module.id).forEach(function (key) { props[key] = module.props[key]; });
      parts[module.id] = { layout: Object.assign({}, module.layout), props: props };
    });
    (doc.scenes || []).forEach(function (scene) {
      Object.keys(scene.overrides || {}).forEach(function (id) { const its = scene.overrides[id]; (looks[scene.id] = looks[scene.id] || {})[id] = { layout: its.layout && Object.assign({}, its.layout), size: its.props && its.props.size }; });
    });
    return { parts: parts, looks: looks };
  }
  function putBack(doc, were) {
    doc.modules.forEach(function (module) {
      const its = were.parts[module.id];
      if (!its) return;
      module.layout = Object.assign({}, its.layout);
      Object.keys(its.props).forEach(function (key) { if (its.props[key] === undefined) delete module.props[key]; else module.props[key] = its.props[key]; });
    });
    (doc.scenes || []).forEach(function (scene) {
      const its = were.looks[scene.id] || {};
      Object.keys(scene.overrides || {}).forEach(function (id) {
        const entry = scene.overrides[id], module = doc.modules.find(function (one) { return one.id === id; });
        if (!its[id]) return;
        if (entry.layout && its[id].layout) entry.layout = Object.assign({}, its[id].layout);
        if (module && isPiece(module)) ownSize(entry, its[id].size);
      });
    });
    return doc;
  }

  // v24314 - READY ROWS, to start a row of one's own from (studio-schema.js
  // rowOf): the facts of a flight on one line, on two, with the time first and
  // large, or as the signs of an airport. Each is a row like any other: every
  // part of it can be moved, changed or taken off. tall: on a tall screen, where
  // a row is short and there is less room beside each other.
  function cell(shows, x, y, w, h, more) { return Object.assign({ shows: shows, x: x, y: y, w: w, h: h }, more); }
  const ROWS = Object.freeze([
    { id: 'line', wide: { parts: [
      cell('logo', 1.4, 16, 6, 68), cell('city', 9, 16, 32, 68), cell('flight', 42.5, 22, 13, 56), cell('gate', 57, 16, 8, 68, { align: 'center' }), cell('time', 66.5, 22, 13, 56), cell('status', 81, 20, 17.6, 60)] },
      tall: { parts: [
        cell('logo', 1.5, 16, 8, 68), cell('city', 11, 14, 31, 72), cell('flight', 43.5, 22, 14, 56), cell('gate', 58.5, 18, 7, 64, { align: 'center' }), cell('time', 66.5, 22, 13, 56), cell('status', 80.5, 18, 18, 64)] } },
    { id: 'two', wide: { heads: false, parts: [
      cell('logo', 1.4, 14, 8.5, 72), cell('city', 11.5, 8, 44, 52, { weight: 900 }), cell('flight', 11.5, 62, 12, 29), cell('airline', 24.5, 62, 31, 29), cell('time', 57.5, 18, 14, 64, { align: 'right' }), cell('gate', 73.5, 16, 7, 68, { align: 'center', sign: true }), cell('status', 82.5, 20, 16, 60)] },
      tall: { heads: false, parts: [
        cell('logo', 1.5, 12, 11, 76), cell('city', 14, 6, 44, 54, { weight: 900 }), cell('flight', 14, 62, 14, 31), cell('airline', 29, 62, 29, 31), cell('time', 62, 8, 23, 50, { align: 'right' }), cell('status', 62, 60, 23, 33, { align: 'right' }), cell('gate', 87, 14, 11.5, 72, { align: 'center', sign: true })] } },
    { id: 'time', wide: { heads: false, parts: [
      cell('time', 1.4, 10, 19, 80, { weight: 900, color: '#f9c20b' }), cell('city', 22.5, 8, 41, 52, { weight: 900 }), cell('logo', 22.5, 63, 3, 29), cell('flight', 26.5, 62, 13, 30), cell('status', 65, 22, 19, 56), cell('gate', 85.5, 14, 13, 72, { align: 'right', word: true })] },
      tall: { heads: false, parts: [
        cell('time', 1.5, 10, 25, 80, { weight: 900, color: '#f9c20b' }), cell('city', 29, 6, 46, 54, { weight: 900 }), cell('logo', 29, 62, 5, 32), cell('flight', 35.5, 62, 17, 31), cell('status', 54, 62, 21, 31), cell('gate', 77, 16, 21.5, 68, { align: 'right', word: true })] } },
    { id: 'signs', wide: { round: 'none', gap: 'none', parts: [
      cell('time', 1.4, 20, 12, 60, { align: 'right' }), cell('logo', 15, 14, 7, 72), cell('city', 23.5, 14, 32, 72), cell('flight', 57, 20, 13, 60), cell('gate', 71.5, 14, 7, 72, { align: 'center', sign: true, color: '#ffffff' }), cell('status', 80, 14, 18.6, 72, { align: 'center', sign: true })] },
      tall: { round: 'none', gap: 'none', parts: [
        cell('time', 1.5, 20, 13, 60, { align: 'right' }), cell('logo', 16, 14, 8, 72), cell('city', 25.5, 14, 28, 72), cell('flight', 55, 22, 14, 56), cell('gate', 70, 14, 8, 72, { align: 'center', sign: true, color: '#ffffff' }), cell('status', 79.5, 14, 19, 72, { align: 'center', sign: true })] } }
  ]);
  /** A ready row of its own for a list. out: the facts that the list leaves out;
   *  the room they had beside the others goes to the others. */
  function readyRow(id, shape, out) {
    const one = ROWS.find(function (item) { return item.id === id; }) || ROWS[0];
    const row = JSON.parse(JSON.stringify(one[shape === 'tall' ? 'tall' : 'wide']));
    row.parts = without(row.parts, out || [], 1.4, 98.6);
    return row;
  }
  // the parts without some facts: what came after one closes up, and the others
  // stand from one place to the other again
  function without(all, out, from, to) {
    const two = function (number) { return Math.round(number * 100) / 100; };
    const gone = all.filter(function (part) { return out.indexOf(part.shows) !== -1; }), row = { parts: all.filter(function (part) { return gone.indexOf(part) === -1; }) };
    gone.sort(function (a, b) { return b.x - a.x; }).forEach(function (part) {
      const after = row.parts.filter(function (other) { return other.x >= part.x + part.w; });
      if (row.parts.some(function (other) { return other.x < part.x + part.w && other.x + other.w > part.x; })) return;
      const close = after.length ? Math.min.apply(null, after.map(function (other) { return other.x; })) - part.x : 0;
      after.forEach(function (other) { other.x -= close; });
    });
    const end = Math.max.apply(null, row.parts.map(function (part) { return part.x + part.w; })), start = Math.min.apply(null, row.parts.map(function (part) { return part.x; }));
    if (gone.length && end > start) row.parts.forEach(function (part) { const more = (to - from) / (end - start); part.x = two(from + (part.x - start) * more); part.w = two(part.w * more); });
    return row.parts;
  }
  /** v24327 - A row of staff without one thing: the others take its room, in the
   *  width that the row had. */
  function rowWithout(row, fact) {
    const next = JSON.parse(JSON.stringify(row)), all = next.parts;
    next.parts = without(all, [fact], Math.min.apply(null, all.map(function (part) { return part.x; })), Math.max.apply(null, all.map(function (part) { return part.x + part.w; })));
    return next;
  }
  /** And with one thing more in a row that is full: the others come closer
   *  together. In a row of one line it stands where it does in the lists
   *  (rules.ROW_FACTS), so that what was taken off comes back to its place; else
   *  at the end. size: its width and height; rules: the smallest place there is
   *  for each and when two meet (studio-schema.js). null: not even so. */
  // (nothing in it stands over anything else)
  function rowIsLine(row) {
    const along = row.parts.slice().sort(function (a, b) { return a.x - b.x; });
    return along.every(function (part, index) { return !index || along[index - 1].x + along[index - 1].w <= part.x + 0.01; });
  }
  function rowWith(row, fact, size, rules) {
    const from = Math.min.apply(null, row.parts.map(function (part) { return part.x; })), to = Math.max.apply(null, row.parts.map(function (part) { return part.x + part.w; }));
    const two = function (number) { return Math.round(number * 100) / 100; }, least = rules.rowLeast, meets = rules.rowMeets, order = rules.ROW_FACTS, gap = 0.9;
    const along = row.parts.slice().sort(function (a, b) { return a.x - b.x; }), line = rowIsLine(row);
    const next = line && along.find(function (part) { return order.indexOf(part.shows) > order.indexOf(fact); }), start = next ? next.x : Infinity, like = line && along.find(function (part) { return part.shows !== 'logo'; });
    for (const share of [1, 0.75, 0.55]) {
      const w = Math.max(least(fact).w, size[0] * share), h = Math.max(least(fact).h, like && fact !== 'logo' ? like.h : size[1]), less = Math.min(1, (98.6 - w - gap - from) / Math.max(1, to - from));
      const out = JSON.parse(JSON.stringify(row)), x = next ? two(from + (start - from) * less) : two(98.6 - w);
      out.parts.forEach(function (part) { const after = part.x >= start; part.x = two(from + (part.x - from) * less + (after ? w + gap : 0)); part.w = two(Math.max(least(part.shows).w, part.w * less)); });
      out.parts.push({ shows: fact, x: x, y: two(like && fact !== 'logo' ? Math.min(100 - h, like.y) : (100 - h) / 2), w: two(w), h: two(h) });
      if (!out.parts.some(function (part, index) { return out.parts.some(function (other, at) { return at > index && meets(part, other); }); })) return out;
    }
    return null;
  }

  return { LIST: LIST, ROWS: ROWS, readyRow: readyRow, rowWithout: rowWithout, rowWith: rowWith, rowIsLine: rowIsLine, SIZES: SIZES, find: find, make: make, partOf: partOf, cameFrom: cameFrom, shapeOf: shapeOf, turn: turn, places: places, putBack: putBack };
});
