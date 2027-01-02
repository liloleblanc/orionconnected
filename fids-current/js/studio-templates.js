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
 *     edges     its parts go to the edges of the picture, as the boards do
 *     sections  names of those of its parts that belong together (a part has the
 *               name as its section)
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
  // the logo of the airline with its name in letters
  function lettered(side) { return { logoAs: Schema.LETTERED, align: side }; }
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

  // v24335 - THE BOARDS AS THEY HANG NOW, IN LOOSE PIECES. Every fact is a card
  // made of its box, its title on a strip, a line in the colour of the airline, a
  // round sign, and the fact: each a part of its own, kept together as a section.
  const CREAM = '#f0ece3', STRIP = '#c2bdb1', INK = '#15181d', COAL = '#26282c', BLACK = '#0a0b0d', GOLD = '#f2a01e';
  function inSection(name, parts) { parts.forEach(function (one) { one.section = name; }); return parts; }
  // what every thing of a card has for its place, in one shape: at is that of the
  // card, tall how much higher than wide a hundredth of the picture is
  function cardPlaces(at, shape) {
    const by = shape === 'tall' ? 1920 / 1080 : 1080 / 1920, x = at[0], y = at[1], w = at[2], h = at[3], high = h * by, round = 0.53 * high, from = Math.min(0.61 * high, w * 0.27);
    const two = function (list) { return list.map(function (value) { return Math.round(value * 100) / 100; }); };
    return { box: two([x, y, w, h]), title: two([x + from, y, w - from, 0.19 * h]), line: two([x + from, y + 0.19 * h, w - from, Math.max(0.16, 0.018 * h)]),
      sign: two([x + 0.045 * high, y + 0.265 * h, round, round / by]), value: two([x + from, y + 0.21 * h, w - from - 0.02 * w, 0.75 * h]), letters: two([Math.max(1, 0.112 * high), 0.45 * high]) };
  }
  function factCard(name, shows, drawing, wide, tall, more) {
    const a = cardPlaces(wide, 'wide'), b = cardPlaces(tall, 'tall');
    return inSection(name, [
      part(name + '-box', 'box', { fill: COAL, radius: 0.6, frame: { line: 0.15, colour: '#4c4f55' } }, a.box, b.box),
      part(name + '-title', 'flight-piece', { shows: shows, only: 'title', halves: 'side', align: 'left', size: a.letters[0], weight: 700, uppercase: false, color: INK, behind: { colour: STRIP } }, a.title, b.title, { size: b.letters[0] }),
      part(name + '-line', 'box', { fill: '#d64545', fillFrom: 'accent', radius: 0 }, a.line, b.line),
      part(name + '-sign', 'sign', { shows: drawing, fill: '#2f8df4', fillFrom: AIRLINE, lockAspect: true }, a.sign, b.sign),
      part(name + '-value', 'flight-piece', Object.assign({ shows: shows, only: 'value', align: 'center', size: a.letters[1], weight: 900 }, more), a.value, b.value, { size: b.letters[1] })
    ]);
  }
  const cardIds = function (name) { return ['box', 'title', 'line', 'sign', 'value'].map(function (role) { return name + '-' + role; }); };
  function off(ids) { const out = {}; ids.forEach(function (id) { out[id] = { on: false }; }); return out; }
  function middleSays() { return Object.assign(off(['cardmiddle-logo', 'cardmiddle-welcome', 'cardmiddle-adverts']), { 'cardmiddle-todo': { on: true } }); }
  const FACT_CARDS = ['cardflight', 'cardcity', 'cardstatus', 'cardboarding', 'cardtime'];

  // with no flight there is no airline: the logo of the airport takes its place
  function noAirline(name) { return { [name + '-logo']: { on: false }, [name + '-airport']: { wide: [2.5, 3.2, 20, 9.6], tall: [4, 1.6, 52, 5.4], props: { align: 'left' } } }; }
  // a flight that is cancelled, or late with nobody knowing until when, has no
  // boarding time: the departure takes that place too
  function noBoarding(name, wide, tall, when, more) { return { id: when || 'gate-no-boarding', when: when || 'gate-no-boarding', parts: Object.assign({ [name + '-boarding']: { on: false }, [name + '-time']: { wide: wide, tall: tall } }, more) }; }

  // a row of the flight list as it hangs now: its facts with [from the left, width],
  // in two blues, the status at the end of the line
  function boardRow(facts, over) {
    return { caps: false, states: true, gap: 'none', round: 'none', ground: '#00274f', ground2: '#003d6e', ink: '#ffffff', headGround: '#020f24', headInk: '#5fb0ee',
      parts: facts.map(function (one) { return Object.assign({ shows: one[0], x: one[1], y: over, w: one[2], h: 100 - 2 * over }, one[0] === 'status' ? { align: 'right' } : one[0] === 'gate' || one[0] === 'code' ? { color: '#5fb0ee' } : one[0] === 'airline' ? { art: true } : {}); }) };
  }

  // a row of the baggage board: the airline over the city, the belt in a blue box
  const DEEP = '#0c2340', BLUE = '#2460cf', OVER = ['airline', 'flight'], UNDER = ['city'];
  function beltRow(facts) {
    return { caps: false, gap: 'wide', ground: '#ffffff', ink: DEEP, headGround: '#0f2f57', headInk: '#ffffff',
      parts: facts.map(function (one) {
        const fact = one[0] === 'belt' ? 'gate' : one[0], over = OVER.indexOf(fact) !== -1, at = { shows: fact, x: one[1], y: over ? 14 : UNDER.indexOf(fact) !== -1 ? 50 : fact === 'gate' ? 14 : 22, w: one[2], h: over || UNDER.indexOf(fact) !== -1 ? 36 : fact === 'gate' ? 72 : 56 };
        return Object.assign(at, { gate: { align: 'center', sign: true, color: BLUE, weight: 900 }, airline: { art: true }, city: { weight: 900 }, flight: { color: '#5a6b85' } }[fact] || {});
      }) };
  }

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
          piece('gate3-flight', { size: 3, weight: 900 }, [24.5, 2.8, 14, 8.4], [4, 5.7, 46, 4], { size: 5 }),
          piece('gate3-city', { size: 3, showLabel: false }, [39.5, 2.8, 25, 8.4], [4, 9.7, 46, 4], { size: 5 }),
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

    // THE GATE BOARD AS IT HANGS NOW: five facts at the left, a welcome or the
    // adverts in the middle with what comes later under it, and at the right where
    // it goes and the aeroplane
    { id: 'gate-board', family: 'gids', screens: [
      { canvas: { background: BLACK }, edges: true, sections: ['cardtop', 'cardgate'].concat(FACT_CARDS, ['cardmiddle', 'cardlater', 'cardplane']),
        parts: inSection('cardtop', [
          part('cardtop-ground', 'box', { fill: CREAM, radius: 0 }, [0, 0, 77, 10.5], [0, 0, 68, 6]),
          part('cardtop-strip', 'box', { fill: BLACK, radius: 0 }, [0, 10.5, 77, 2.5], [0, 6, 68, 2]),
          piece('cardtop-logo', lettered('left'), [1.8, 1, 24, 8.5], [3, 0.6, 30, 4.8]),
          part('cardtop-airport', 'logo', { align: 'right' }, [51, 1.2, 9, 8.1], [36, 0.8, 11, 4.4]),
          part('cardtop-line', 'box', { fill: '#a49d90', radius: 0 }, [60.6, 2.2, 0.15, 6.1], [48, 1.2, 0.3, 3.6]),
          part('cardtop-clock', 'clock', { size: 3.3, thick: 900, color: INK, showDate: false }, [61.2, 1.2, 14.8, 8.1], [48.6, 0.8, 18.6, 4.4], { size: 4 }),
          part('cardtop-date', 'clock', { size: 1.15, showTime: false, halves: 'side', color: '#ffffff' }, [36, 10.5, 40, 2.5], [4, 6, 63.2, 2], { size: 2 })
        ]).concat(inSection('cardgate', [
          part('cardgate-ground', 'box', { fill: '#d64545', fillFrom: 'accent', radius: 0 }, [77, 0, 23, 13], [68, 0, 32, 8]),
          part('cardgate-title', 'flight-piece', { shows: 'gate', only: 'title', halves: 'under', align: 'right', size: 3.1, weight: 900, uppercase: false }, [77.6, 0.8, 11.4, 11.4], [69, 1, 16, 6], { size: 4 }),
          part('cardgate-value', 'flight-piece', { shows: 'gate', only: 'value', align: 'center', size: 6.6, weight: 900 }, [89.2, 0.4, 10, 12.2], [85.4, 0.6, 13.6, 6.8], { size: 10 })
        ]), [part('cardside-left', 'box', { fill: BLACK, radius: 0.9, frame: { line: 0.2, colour: GOLD } }, [0.1, 13.5, 22.8, 86.3], [0.6, 8.6, 98.8, 32.6])],
          factCard('cardflight', 'flight', 'emblem', [0.8, 14.6, 21.4, 15.9], [2, 9.4, 47, 9.8]),
          factCard('cardcity', 'city', 'code', [0.8, 31.6, 21.4, 15.9], [51, 9.4, 47, 9.8]),
          factCard('cardstatus', 'status', 'alarm', [0.8, 48.6, 21.4, 15.9], [2, 20, 96, 9.8], { halves: 'under' }),
          factCard('cardboarding', 'boarding', 'ticket', [0.8, 65.6, 21.4, 15.9], [2, 30.6, 47, 9.8]),
          factCard('cardtime', 'time', 'takeoff', [0.8, 82.6, 21.4, 15.9], [51, 30.6, 47, 9.8]),
          inSection('cardmiddle', [
            part('cardmiddle-ground', 'box', { fill: '#123a66', fillFrom: 'accent', fill2: BLACK, radius: 0 }, [23, 13, 54, 87], [0, 41.8, 100, 40.6]),
            part('cardmiddle-rim', 'box', { fill: '#ffffff33', radius: 0.9, frame: { line: 0.15, colour: '#d9dde4' } }, [23.9, 14.4, 52.2, 69.6], [2, 42.8, 96, 28.6]),
            part('cardmiddle-card', 'box', { fill: '#131c2c', radius: 0.6 }, [25, 16.2, 50, 66], [4, 43.9, 92, 26.4]),
            piece('cardmiddle-logo', lettered('center'), [29, 22, 42, 27], [14, 45.2, 72, 11.6]),
            words('cardmiddle-welcome', 'welcomeAboard', { halves: 'under', size: 4.2, weight: 900, uppercase: false, align: 'center' }, [27, 52, 46, 26], [8, 58, 84, 11], { size: 7 }),
            part('cardmiddle-adverts', 'advertisement', { quiet: true }, [25, 16.2, 50, 66], [4, 43.9, 92, 26.4]),
            hidden(piece('cardmiddle-todo', { halves: 'under' }, [25, 16.2, 50, 66], [4, 43.9, 92, 26.4]))
          ]),
          inSection('cardlater', [
            part('cardlater-box', 'box', { fill: '#5d6470', radius: 0.9, frame: { line: 0.15, colour: '#8d94a0' } }, [23.9, 86, 52.2, 12.6], [2, 72.6, 96, 8.6]),
            part('cardlater-sign', 'sign', { shows: 'clock', fill: '#e6e9ee', lockAspect: true }, [24.7, 88.9, 3.9, 6.93], [3.4, 74.7, 8, 4.5]),
            part('cardlater-list', 'flight-table', { later: true, halves: 'side' }, [29.2, 86.4, 46.4, 11.8], [12.6, 72.9, 84.4, 8])
          ]),
          [part('cardside-right', 'box', { fill: BLACK, radius: 0.9, frame: { line: 0.2, colour: GOLD } }, [77.1, 13.5, 22.8, 86.3], [0.6, 82.8, 98.8, 16.8]),
            part('cardmap-route', 'earth-map', { route: 'one', radius: 0.6 }, [77.5, 14.5, 22, 40.3], [1.4, 83.6, 47.6, 15.2])],
          inSection('cardplane', [
            part('cardplane-sky', 'box', { fill: '#3f97dd', fill2: '#e9f4fd', radius: 0.6 }, [77.5, 58.6, 22, 20.7], [50.6, 83.6, 48, 7.2]),
            part('cardplane-picture', 'flight-piece', { shows: 'aircraft', only: 'icon', align: 'center' }, [78, 60, 21, 18], [52, 83.9, 45.2, 6.6]),
            part('cardplane-strip', 'box', { fill: '#a5172f', fillFrom: 'accent', radius: 0 }, [77.5, 79.3, 22, 5.6], [50.6, 90.8, 48, 2.5]),
            part('cardplane-name', 'flight-piece', { shows: 'aircraft', only: 'value', align: 'center', size: 1.6, weight: 900, uppercase: false }, [78, 79.5, 21, 5.2], [51.4, 90.9, 46.4, 2.3], { size: 3 }),
            part('cardplane-sign', 'sign', { shows: 'landing', fill: '#2f8df4', fillFrom: AIRLINE, lockAspect: true }, [78.2, 87, 3.2, 5.69], [51.6, 94, 6, 3.38]),
            part('cardplane-title', 'flight-piece', { shows: 'aircraft', only: 'title', halves: 'side', align: 'left', size: 1.15, weight: 700, uppercase: false }, [82, 86.6, 17.2, 4], [58.6, 93.9, 39.4, 1.7], { size: 2.1 }),
            part('cardplane-from', 'flight-piece', { shows: 'aircraft', only: 'under', halves: 'side', align: 'left', size: 1.15, weight: 700 }, [82, 90.8, 17.2, 7.4], [58.6, 95.7, 39.4, 2.9], { size: 2 })
          ])), looks: [
          // what to do now has the middle while it matters
          { id: 'gate-boarding', when: 'gate-boarding', parts: middleSays() }, { id: 'gate-final', when: 'gate-final', parts: middleSays() }, { id: 'gate-closed', when: 'gate-closed', parts: middleSays() }, { id: 'gate-delayed', when: 'gate-delayed', parts: middleSays() },
          { id: 'gate-no-boarding', when: 'gate-no-boarding', parts: off(cardIds('cardboarding')) },
          { id: 'gate-cancelled', when: 'gate-cancelled', parts: Object.assign(middleSays(), off(cardIds('cardboarding'))) },
          { id: 'gate-none', when: 'gate-none', parts: Object.assign(middleSays(), off([].concat.apply(['cardtop-logo', 'cardside-left', 'cardside-right', 'cardmap-route', 'cardlater-box', 'cardlater-sign', 'cardlater-list', 'cardplane-sky', 'cardplane-picture', 'cardplane-strip', 'cardplane-name', 'cardplane-sign', 'cardplane-title', 'cardplane-from'], FACT_CARDS.map(cardIds))), {
            'cardmiddle-ground': { wide: [0, 13, 100, 87], tall: [0, 8, 100, 92] }, 'cardmiddle-rim': { wide: [2.5, 17, 95, 78.6], tall: [4, 10.4, 92, 87] }, 'cardmiddle-card': { wide: [3.6, 19, 92.8, 74.6], tall: [6, 11.5, 88, 84.8] }, 'cardmiddle-todo': { on: true, wide: [3.6, 19, 92.8, 74.6], tall: [6, 11.5, 88, 84.8] } }) }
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

    // THE FLIGHT LIST AS IT HANGS NOW: the band of the airport with its logo in the
    // light, the flights, where they go on the Earth, and the line that moves
    { id: 'flight-board', family: 'fids', screens: [
      { canvas: { background: '#03122b' }, edges: true, sections: ['boardtop', 'boardfoot'],
        parts: inSection('boardtop', [
          part('board-ground', 'box', { fill: '#123a66', fillFrom: 'airport', radius: 0 }, [0, 0, 100, 12.2], [0, 0, 100, 9]),
          part('board-line', 'box', { fill: '#5fb0ee', radius: 0 }, [0, 12.2, 100, 0.3], [0, 9, 100, 0.2]),
          part('board-sign', 'sign', { shows: 'takeoff', round: 'none', color: '#ffffff', lockAspect: true }, [7, 3.2, 3.6, 6.4], [3, 2.9, 5.6, 3.15]),
          words('board-title', 'appDep', { halves: 'under', size: 2.5, weight: 800, uppercase: false, align: 'left', color: '#ffffff' }, [11.8, 1.6, 23, 9.2], [9.6, 1.9, 25, 5.2], { size: 3.3 }),
          part('board-airport', 'logo', { align: 'center' }, [40.5, 1.2, 19, 9.8], [37, 1, 26, 7]),
          part('board-clock', 'clock', { size: 4, thick: 900, color: '#ffffff', showDate: false }, [72, 1.4, 22.8, 6.6], [66, 1.6, 31, 3.4], { size: 5 }),
          part('board-date', 'clock', { size: 1.25, showTime: false, halves: 'side', color: '#ffffff' }, [66, 8, 28.8, 2.8], [66, 5, 31, 2.6], { size: 1.9, halves: 'under' })
        ]).concat([
          part('board-flights', 'flight-table', { maxRows: 9, row: boardRow([['logo', 1.1, 3], ['airline', 5, 13.6], ['flight', 20.4, 9], ['weather', 30.4, 8], ['city', 39.2, 16], ['code', 55.6, 4.8], ['gate', 61.4, 5], ['time', 67, 9], ['revised', 76.6, 9], ['status', 86, 12.8]], 14) }, [0, 12.5, 100, 45.5], [0, 9.2, 100, 58], { maxRows: 12, row: boardRow([['logo', 1.4, 6], ['flight', 9, 17], ['city', 27.6, 27.6], ['gate', 56, 7], ['time', 64, 16], ['status', 80.5, 18]], 18) }),
          part('board-earth', 'earth-map', { route: 'list', radius: 0 }, [0, 58, 100, 38.1], [0, 67.2, 100, 30.2])
        ], inSection('boardfoot', [
          part('board-foot', 'box', { fill: '#262626', radius: 0 }, [0, 96.1, 100, 3.9], [0, 97.4, 100, 2.6]),
          part('board-gold', 'box', { fill: GOLD, radius: 0 }, [0, 96.1, 100, 0.3], [0, 97.4, 100, 0.2]),
          words('board-moving', 'tickerPickWelcome', { moves: 'normal', size: 1.05, weight: 700, airy: 0.08, color: '#ffffff' }, [0, 96.6, 100, 3.2], [0, 97.7, 100, 2.1], { size: 1.9 })
        ])), looks: [] }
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

    // v24335 - THE BAGGAGE BOARD AS IT HANGS NOW: the photo of the city with the
    // welcome and a white card for the clock and the weather, the flights on white
    // rows with the belt in a blue box, where they come from, and the next flight of
    // the belt of this TV with its number in a circle
    { id: 'baggage-board', family: 'bids', screens: [
      { canvas: { background: '#dce4ed' }, edges: true, sections: ['belttop', 'beltclock', 'beltflight'],
        parts: inSection('belttop', [
          part('belt-photo', 'city-photo', { here: true }, [0, 0, 100, 14.6], [0, 0, 100, 13.4]),
          part('belt-shade', 'box', { fill: '#101c33e6', fill2: '#101c3300', radius: 0 }, [0, 0, 100, 14.6], [0, 0, 100, 13.4]),
          part('belt-sign', 'sign', { shows: 'bags', round: 'none', color: '#ffffff', lockAspect: true }, [2.1, 2.6, 2.1, 3.73], [3.4, 1.2, 4.6, 2.59]),
          words('belt-title', 'greetBags', { halves: 'side', size: 1.5, weight: 500, uppercase: false, align: 'left', color: '#ffffff' }, [4.7, 2.6, 40, 3.7], [9, 1.2, 60, 2.6], { size: 2.6 }),
          words('belt-welcome', 'greetCity', { halves: 'side', size: 2.5, weight: 800, uppercase: false, align: 'left', color: '#ffffff' }, [2.1, 6.8, 46, 5.6], [3.4, 4, 92, 3.3], { size: 3.9 })
        ]).concat(inSection('beltclock', [
          part('belt-card', 'box', { fill: '#fffffff0', radius: 1.1 }, [50, 2.2, 48.3, 10.3], [3.4, 7.8, 93.2, 4.8]),
          part('belt-clock', 'clock', { size: 3.5, thick: 900, color: DEEP, showDate: false, lineUp: 'left' }, [51.4, 2.4, 16, 5.2], [5, 7.9, 26, 2.8], { size: 4.6 }),
          part('belt-date', 'clock', { size: 1.05, thick: 600, color: '#3d4f6b', showTime: false, halves: 'under', lineUp: 'left' }, [51.4, 7.6, 23.6, 4.5], [5, 10.7, 46, 1.7], { size: 1.7, halves: 'side' }),
          part('belt-line', 'box', { fill: '#c3cddb', radius: 0 }, [75.6, 3.4, 0.15, 7.9], [52, 8.4, 0.15, 3.6]),
          part('belt-icon', 'flight-piece', { shows: 'weather', here: true, only: 'icon' }, [76.6, 3.7, 4.1, 7.3], [53.2, 8.4, 6.2, 3.6]),
          part('belt-weather', 'flight-piece', { shows: 'weather', here: true, only: 'bare', align: 'left', size: 2.3, weight: 500, color: DEEP }, [81.2, 2.9, 7.6, 8.9], [60.4, 8.1, 13.4, 4.2], { size: 3.6 }),
          part('belt-sky', 'flight-piece', { shows: 'weather', here: true, only: 'under', halves: 'under', align: 'right', size: 1.2, weight: 700, uppercase: false, color: DEEP }, [88.9, 2.9, 8.4, 8.9], [74, 8.1, 21.4, 4.2], { size: 2 })
        ])).concat([
          part('belt-flights', 'claim-table', { maxRows: 6, sort: 'manual', row: beltRow([['logo', 1.5, 4.5], ['airline', 7, 23], ['flight', 31, 11], ['city', 7, 23], ['time', 43.5, 12], ['revised', 56.5, 12], ['status', 69.5, 17], ['belt', 88, 9.5]]) }, [1.3, 16, 58.4, 82.4], [3.4, 15, 93.2, 50], { maxRows: 6, row: beltRow([['logo', 1.5, 6], ['airline', 9, 24], ['flight', 34, 12], ['city', 9, 24], ['time', 47, 12], ['revised', 59.5, 12], ['status', 72, 15.5], ['belt', 88.5, 9.5]]) }),
          part('belt-earth', 'earth-map', { route: 'list', direction: 'arrivals', radius: 1 }, [60.5, 16, 38.2, 57.8], [3.4, 66, 93.2, 20.6])
        ], inSection('beltflight', [
          part('belt-box', 'box', { fill: '#ffffff', radius: 0.9 }, [60.5, 75, 38.2, 23.4], [3.4, 87.6, 93.2, 11]),
          part('belt-round', 'sign', { shows: 'circle', round: 'plain', fill: BLUE, lockAspect: true }, [62, 79.4, 8.2, 14.58], [6, 89.4, 13, 7.31]),
          part('belt-number', 'flight-piece', { shows: 'belt', only: 'value', align: 'center', size: 4.2, weight: 900, color: '#ffffff' }, [62.4, 81.7, 7.4, 10], [6.5, 90.5, 12, 5.1], { size: 6.5 }),
          part('belt-next', 'flight-piece', { shows: 'flight', only: 'value', align: 'left', size: 2.3, weight: 900, color: DEEP }, [72, 76.2, 25, 6], [22, 88.1, 72, 3.1], { size: 4 }),
          part('belt-from', 'flight-piece', { shows: 'city', only: 'value', align: 'left', size: 1.9, weight: 700, uppercase: false, color: '#3d4f6b' }, [72, 82.4, 25, 8.2], [22, 91.3, 72, 3.9], { size: 3.3 }),
          part('belt-state', 'flight-piece', { shows: 'status', only: 'value', align: 'left', size: 1.9, weight: 800, uppercase: false }, [72, 91, 25, 6], [22, 95.3, 72, 3], { size: 3.3 }),
          hidden(words('belt-idle', 'beltIdle', { halves: 'under', size: 1.9, weight: 700, uppercase: false, align: 'left', color: '#3d4f6b' }, [72, 80, 25, 13.4], [22, 89.6, 72, 7], { size: 3.3 }))
        ])), looks: [
          { id: 'belt-none', when: 'belt-none', parts: Object.assign(off(['belt-next', 'belt-from', 'belt-state']), { 'belt-round': { props: { fill: '#b4bfd0' } }, 'belt-idle': { on: true } }) }
        ] }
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
      if (screen.edges) props.keepSafe = false;
      const made = { id: one.id, type: one.type, enabled: one.off !== true, order: modules.length, props: props, layout: box(one[shape] || one.wide) }, at = (screen.sections || []).indexOf(one.section);
      if (at !== -1) made.section = 's' + (at + 1);
      modules.push(made);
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
    // (sections: the names of those of its parts that belong together, which the
    // editor says in words: studio.js TEMPLATE_SECTIONS)
    return { canvas: canvas, modules: modules, scenes: scenes, sections: (screen.sections || []).map(function (name, index) { return { id: 's' + (index + 1), name: name }; }) };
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
