(function (root, factory) {
  const schema = root && root.OrionStudioSchema || (typeof require === 'function' ? require('./studio-schema.js') : null);
  const render = root && root.OrionStudioRender || (typeof require === 'function' ? require('./studio-render.js') : null);
  const api = factory(schema, render);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioApart = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema, Render) {
  'use strict';

  /* A PART TAKEN APART (v24323).
   *
   * What looks like one thing on a screen is often several: a ground, a title, a
   * number, small words. Here one part becomes those, each a part of its own, and
   * the picture stays as it was. Where each of them stands is not worked out from
   * rules: the screen is drawn once more, as large as the TV and off the page, and
   * the places are read from that drawing (studio-render.js canvasHTML, fitText).
   *
   * Only the editor loads this file. What it makes are ordinary parts, which the
   * renderer and the server know: a box, words, a clock, an advert, and the piece
   * of a flight that shows one thing of it (studio-schema.js PIECE_ONLY).
   *
   * ANOTHER KIND OF PART THAT CAN BE TAKEN APART IS ANOTHER RECIPE: it gets the
   * drawn part and the part itself, and gives its pieces, the ones behind first:
   *   { role, type, props, at: {left, top, right, bottom} in pixels of the screen }
   * (layout instead of at: in hundredths, for a line; room: {top, bottom}, how far
   * it may grow for the languages and the moments that take more lines)
   * No words in here: the names of the parts are in studio.js.
   */

  const LEAST = 4;           // no part is narrower or lower, in hundredths of the screen
  const EDGE = 2;            // where the parts of a screen stand, unless one may touch the edge
  const DARK = '#0c1b2d', GLASS = '#0c1b2d8c', BAND = '#06101fd6';   // css .mod-surface-solid, -glass; the words on an advert
  const two = function (number) { return Math.round(number * 100) / 100; };

  // ── What a part stands on ───────────────────────────────────────────────
  function groundOf(type, props, canvas) {
    // (v24331: what is behind a list is seen between its rows, and stays with it)
    if (Schema.rowAlways(type).length && !(props && props.later === true)) return null;
    const its = groundUnder(type, props, canvas), frame = Schema.frameOf(type, props);
    // (an advert keeps its line: it is that of its picture)
    if (!frame || !its && !frame.line || type === 'advertisement') return its;
    // (v24325: a line round it is that of the box, and so are its corners. With
    // nothing behind it, a box that is seen through)
    return Object.assign({ fill: '#00000000' }, its, { radius: frame.round === undefined ? its ? its.radius : 0 : frame.round }, frame.line ? { frame: { line: frame.line, colour: frame.colour } } : {});
  }
  // (v24332: the ready parts of older screens, whose ground is read from the drawing)
  const OLDER = ['airport-header', 'weather', 'destination-weather', 'gate-flight', 'boarding-state', 'belt-hero', 'oversize-message'];
  function groundUnder(type, props, canvas) {
    const behind = Schema.behindOf(type, props), round = two(600 / (Number(canvas && canvas.width) || 1920));
    if (!behind && OLDER.indexOf(type) !== -1) return null;
    if (behind) return behind.colour ? { fill: behind.colour, radius: round } : { fill: DARK, radius: round, behind: Object.assign({ picture: behind.picture, shade: behind.shade }, behind.focus && behind.focus !== 'c' ? { focus: behind.focus } : {}) };
    if (props.surface === 'glass') return { fill: GLASS, radius: round };
    if (props.surface === 'solid') return { fill: DARK, radius: round };
    return props.surface === Schema.AIRLINE_COLOUR ? { fill: DARK, radius: round, fillFrom: Schema.AIRLINE_COLOUR } : null;
  }

  // ── Reading the drawing ─────────────────────────────────────────────────
  function hex(colour) {
    const m = /^rgba?\((\d+), *(\d+), *(\d+)/.exec(String(colour || ''));
    return m ? '#' + m.slice(1).map(function (one) { return ('0' + Number(one).toString(16)).slice(-2); }).join('') : '';
  }
  // what is drawn inside an element between two of its children, as one box
  function rectOf(nodes) {
    const from = nodes[0], range = from.ownerDocument.createRange();
    range.setStartBefore(from); range.setEndAfter(nodes[nodes.length - 1]);
    return range.getBoundingClientRect();
  }
  function reader(view, host) {
    const zero = host.getBoundingClientRect(), wide = host.clientWidth;
    const box = function (rect) { return { left: rect.left - zero.left, top: rect.top - zero.top, right: rect.right - zero.left, bottom: rect.bottom - zero.top }; };
    return {
      box: function (node) { return box(node.getBoundingClientRect()); },
      boxOf: function (nodes) { return box(rectOf(nodes)); },
      // the letters of it: how large (in hundredths of the width), how heavy, which colour
      // (fine: to how small a part, for a long line that must stay as long as it was)
      size: function (node, most, fine) { const by = fine || 100; return Math.min(most || 12, Math.max(1, Math.round(parseFloat(view.getComputedStyle(node).fontSize) / wide * 100 * by) / by)); },
      // the colour behind it, as the Studio writes one that is seen through
      fill: function (node) { const m = /^rgba?\((\d+), *(\d+), *(\d+)(?:, *([\d.]+))?\)/.exec(view.getComputedStyle(node).backgroundColor); return !m || m[4] !== undefined && !Number(m[4]) ? '' : hex(m[0]) + (m[4] === undefined ? '' : ('0' + Math.round(Number(m[4]) * 255).toString(16)).slice(-2)); },
      round: function (node) { return two(parseFloat(view.getComputedStyle(node).borderTopLeftRadius) / wide * 100) || 0; },
      side: function (node) { const css = view.getComputedStyle(node), its = css.textAlign, far = css.direction === 'rtl'; return its === 'center' ? 'center' : its === 'right' || its === (far ? 'start' : 'end') ? 'right' : 'left'; },
      // from where to where its words go
      // (the same for words of staff's own, which stand at the side their language
      // is read from: 'left' is where a line begins)
      flow: function (node) { const css = view.getComputedStyle(node), its = css.textAlign; return its === 'center' ? 'center' : its === 'end' || its === (css.direction === 'rtl' ? 'left' : 'right') ? 'right' : 'left'; },
      said: function (node) { const range = host.ownerDocument.createRange(); range.selectNodeContents(node); return box(range.getBoundingClientRect()); },
      shown: function (node) { const its = node && node.getBoundingClientRect(); return !!its && its.width > 0.5 && its.height > 0.5; },
      // without all of its padding
      // (nor the edge it has: words that just fit in it, or just do not, stand on as many lines)
      inner: function (node) { const its = box(node.getBoundingClientRect()), css = view.getComputedStyle(node), by = function (side) { return parseFloat(css.getPropertyValue('padding-' + side)) + (parseFloat(css.getPropertyValue('border-' + side + '-width')) || 0); }; return { left: its.left + by('left'), right: its.right - by('right'), top: its.top + by('top'), bottom: its.bottom - by('bottom') }; },
      px: function (node) { return parseFloat(view.getComputedStyle(node).fontSize); },
      // (how far its letters stand from each other, as a share of their size)
      airy: function (node) { const css = view.getComputedStyle(node); return Math.round((parseFloat(css.letterSpacing) || 0) / parseFloat(css.fontSize) * 1000) / 1000; },
      weight: function (node) { return Number(view.getComputedStyle(node).fontWeight) || 700; },
      ink: function (node) { return hex(view.getComputedStyle(node).color); },
      edge: function (node) { return parseFloat(view.getComputedStyle(node).borderTopWidth) || 0; },
      rim: function (node) { return hex(view.getComputedStyle(node).borderTopColor); },
      // a colour that runs into another
      runs: function (node) { return (view.getComputedStyle(node).backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(hex); },
      wide: wide,
      high: host.clientHeight,
      // without its own margins inside (css padding)
      inside: function (node) {
        const its = box(node.getBoundingClientRect()), css = view.getComputedStyle(node);
        return { left: its.left + parseFloat(css.paddingLeft), right: its.right - parseFloat(css.paddingRight), top: its.top, bottom: its.bottom };
      }
    };
  }
  // round the middle of a line: as high as there is room for on both sides
  function round(line, above, below) {
    const middle = (line.top + line.bottom) / 2, half = Math.max((line.bottom - line.top) * 0.56, Math.min(middle - above, below - middle));
    return { top: middle - half, bottom: middle + half };
  }
  function some(props, keys) {
    const out = {};
    keys.forEach(function (key) { if (props[key] !== undefined) out[key] = props[key]; });
    return out;
  }
  const COMES = ['entrance', 'entranceMs', 'keepSafe'];
  function bare(props, more) {
    const out = Object.assign({}, props, more);
    ['surface', 'behind', 'frame'].forEach(function (key) { delete out[key]; });
    return out;
  }

  // v24333 - which way two languages stand in it, as it was drawn; else as staff
  // chose it for the part
  function saysBoth(node, props) {
    const way = !props.halves || !node ? props.halves : node.querySelector('.ck-line-half+.ck-line-half') ? 'under' : node.querySelector('.ck-half~.ck-half') ? 'side' : props.halves;
    return way ? { halves: way } : {};
  }

  // ── What only a gate shows (v24331) ─────────────────────────────────────
  // What to do now: its sign and its words; its words: the word of the moment and
  // what to do. The steps: each step, and the lines between them; a step: the light
  // behind it, its sign, its name, its small line and its time. The aeroplane: its
  // picture, the words over it, its name and where it comes from.
  const GATE = {
    todo: function (frame, module, read, its, far) {
      const room = read.inner(frame), all = frame.querySelector('.fx-todo-all'), sign = frame.querySelector('.fx-symbol'), words = frame.querySelector('.fx-todo-words'), head = frame.querySelector('.fx-todo-head'), say = frame.querySelector('.fx-todo-say'), who = frame.querySelector('.fx-todo-who'), heads = Array.prototype.slice.call(frame.querySelectorAll('.fx-todo-head')), says = Array.prototype.slice.call(frame.querySelectorAll('.fx-todo-say'));
      if (!all) return null;
      if (Schema.pieceOnly(module.props) === 'value') {
        const first = who || say, last = says.pop() || who;
        if (!head || !first) return null;
        const over = read.boxOf(heads), under = { left: room.left, right: room.right, top: read.box(first).top, bottom: read.box(last).bottom };
        return [
          { role: 'title', type: 'flight-piece', at: Object.assign({ left: room.left, right: room.right }, round(over, room.top, under.top)), props: Object.assign({}, its, { only: 'title', align: read.side(all), size: read.size(head, Schema.lettersMost()), weight: read.weight(head) }) },
          { role: 'under', type: 'flight-piece', at: under, room: { top: over.bottom, bottom: room.bottom }, props: Object.assign({}, its, { only: 'under', align: read.side(all), size: read.size(all, Schema.lettersMost()), weight: read.weight(all) }) }
        ];
      }
      if (!sign) return null;
      const art = read.box(sign), said = read.box(words), across = frame.classList.contains('is-across'), before = art.left < said.left;
      return [
        { role: 'icon', type: 'flight-piece', at: art, props: Object.assign({}, its, { only: 'icon' }) },
        { role: 'value', type: 'flight-piece', at: { left: across && before ? said.left : room.left, right: across && !before ? said.right : room.right, top: said.top, bottom: said.bottom }, room: { top: across ? room.top : art.bottom, bottom: room.bottom },
          props: Object.assign({}, its, { only: 'value', align: read.side(all), size: read.size(all, Schema.lettersMost(), 1000) }, some(module.props, ['uppercase'])) }
      ];
    },
    steps: function (frame, module, read, its, far) {
      const all = Array.prototype.slice.call(frame.querySelectorAll('.fx-step')), over = frame.classList.contains('is-across'), em = read.size(frame, Schema.lettersMost(), 1000), dots = em * read.wide / 100, out = [];
      if (!Schema.stepOf(module.props)) {
        if (all.length < 2) return null;
        const part = function (left, top, right, bottom) { return { x: two(left / read.wide * 100), y: two(top / read.high * 100), w: two((right - left) / read.wide * 100), h: two((bottom - top) / read.high * 100) }; };
        all.forEach(function (step, index) {
          const at = read.box(step), id = step.getAttribute('data-step'), middle = (at.left + at.right) / 2, line = (at.top + at.bottom) / 2;
          out.push({ role: id, type: 'flight-piece', at: at, props: Object.assign({}, its, { step: id, stand: over ? 'over' : 'beside', size: em }) });
          if (index === all.length - 1) return;
          // (css .fx-step::after: from under one sign to over the next)
          const long = over ? at.right - at.left - 2.5 * dots : at.bottom - at.top - 2.2 * dots;
          if (long < 2) return;
          const from = over ? far ? middle - 1.25 * dots - long : middle + 1.25 * dots : far ? at.right - 1.69 * dots : at.left + 1.61 * dots, top = over ? at.top + 1.36 * dots : line + 1.1 * dots;
          out.push({ role: 'line-' + id, type: 'box', layout: part(from, top, from + (over ? long : 0.08 * dots), top + (over ? 0.08 * dots : long)), props: Object.assign({ fill: read.ink(frame) + '99', joins: id + ' ' + all[index + 1].getAttribute('data-step') }, some(module.props, COMES)) });
        });
        return out;
      }
      const step = all[0], at = read.box(step), find = function (name) { const node = step.querySelector(name); return read.shown(node) ? node : null; }, name = find('.fx-step-what b'), small = find('.fx-step-what small'), when = find('.fx-step-when'), sign = find('.fx-symbol');
      const one = function (role, jet, place, node, more) { out.push({ role: role, type: 'flight-piece', at: place, props: Object.assign({}, its, { step: module.props.step, only: role }, node ? { size: read.size(node, Schema.lettersMost()), weight: read.weight(node) } : {}, saysBoth(node, its), jet, more) }); };
      if (!name || !sign) return null;
      const time = when && when.querySelector('b'), word = when && when.querySelector('small'), hour = when && read.box(when), called = read.box(name), below = small && read.box(small), start = far ? 'right' : 'left', end = far ? 'left' : 'right';
      // (room for a longer time beside the name)
      const long = [name, small].filter(Boolean).map(read.said), free = !hour ? 0 : far ? Math.min.apply(null, long.map(function (its) { return its.left; })) - hour.right : hour.left - Math.max.apply(null, long.map(function (its) { return its.right; }));
      const more = hour ? Math.max(0, Math.min((hour.right - hour.left) * 0.25, 3 * dots, free - 0.5 * dots)) : 0, edge = !hour ? far ? at.left + 0.8 * dots : at.right - 0.8 * dots : far ? hour.right + more : hour.left - more;
      const wide = over ? { left: at.left + 0.4 * dots, right: at.right - 0.4 * dots } : far ? { left: edge, right: called.right } : { left: called.left, right: edge }, side = { align: over ? 'center' : start };
      one('light', { color: undefined }, at);
      one('icon', {}, read.box(sign));
      one('title', Object.assign({ weight: undefined }, side), Object.assign({}, wide, round(called, at.top, below ? below.top : over && hour ? hour.top : at.bottom)), name);
      if (small) one('under', side, Object.assign({}, wide, round(below, called.bottom, over && hour ? hour.top : at.bottom)), small);
      if (hour) one('value', { align: over ? 'center' : end }, Object.assign(over ? { left: wide.left, right: wide.right } : far ? { left: hour.left, right: hour.right + more } : { left: hour.left - more, right: hour.right }, round(hour, at.top, at.bottom)), time || word, time ? {} : { size: two(read.size(word, Schema.lettersMost()) / 0.545) });
      return out;
    },
    aircraft: function (frame, module, read, its, far) {
      const room = read.inner(frame), art = frame.querySelector('.fx-craft-art'), words = frame.querySelector('.fx-craft-words'), label = frame.querySelector('.fx-craft-words>small'), name = frame.querySelector('.fx-craft-words>b'), from = frame.querySelector('.fx-craft-from');
      if (!name) return null;
      const across = frame.classList.contains('is-across'), said = read.box(words), wide = !across ? { left: room.left, right: room.right } : far ? { left: room.left, right: said.right } : { left: said.left, right: room.right }, side = across ? far ? 'right' : 'left' : 'center';
      const over = read.box(label), called = read.box(name), foot = from && read.box(from), out = [], turns = some(module.props, ['instead']);
      const one = function (role, node, place, more) { out.push({ role: role, type: 'flight-piece', at: Object.assign({}, wide, place), props: Object.assign({}, its, { only: role, align: side, size: read.size(node, Schema.lettersMost()), weight: read.weight(node) }, saysBoth(node, its), more) }); };
      if (art) out.push({ role: 'icon', type: 'flight-piece', at: read.box(art), props: Object.assign({}, its, { only: 'icon' }, turns) });
      one('title', label, round(over, room.top > over.top ? over.top : Math.max(room.top, over.top - (over.bottom - over.top)), called.top));
      one('value', name, round(called, over.bottom, foot ? foot.top : room.bottom), art ? {} : turns);
      if (from) one('under', from, round(foot, called.bottom, room.bottom), from.classList.contains('is-parted') ? { stand: 'over' } : {});
      return out;
    }
  };
  // the later flights of a gate: their title, and the list without it
  function laterParts(drawn, module, read, inked) {
    const frame = drawn.querySelector('.fx-later'), title = frame && frame.querySelector('.fx-later-title');
    if (!title || module.props.showTitle === false) return null;
    const ink = read.ink(frame), at = read.box(title), room = read.inner(frame), line = frame.classList.contains('is-line'), list = read.box(frame.querySelector('.fx-later-list'));
    return [
      { role: 'list', type: module.type, at: room, props: bare(module.props, Object.assign({ showTitle: false }, inked ? { color: ink } : {})) },
      { role: 'title', type: 'text', at: Object.assign({ left: line ? at.left : room.left, right: line ? at.right + 2 : room.right }, round(at, room.top, line ? room.bottom : list.top)), props: Object.assign(some(module.props, COMES.concat(['font'])), saysBoth(title, module.props), { text: Render.wordsIn('laterAtGate'), size: read.size(title, Schema.lettersMost(), 1000), weight: read.weight(title), color: ink, align: read.flow(title), uppercase: false }) }
    ];
  }
  // A list whose row staff laid out: the titles over its columns are words of their
  // own, on a ground of their own, and so is the number of its page. Their line
  // stays free in the list, and no flight moves.
  function listParts(drawn, module, read) {
    const heads = drawn.querySelector('.fx-table.is-own>.fx-cols'), row = Schema.rowOf(module.type, module.props.row), titles = heads ? Array.prototype.slice.call(heads.querySelectorAll('[data-words]')) : [];
    if (!row || row.heads === false || row.heads === 'apart' || !titles.length) return null;
    const line = read.box(heads), page = heads.querySelector('.fx-page'), letters = some(module.props, COMES.concat(['font'])), fill = read.fill(heads);
    const out = [{ role: 'list', type: module.type, layout: module.layout, props: Object.assign({}, module.props, { row: Object.assign({}, row, { heads: 'apart' }) }) }];
    if (fill) out.push({ role: 'ground', type: 'box', at: line, props: Object.assign({ fill: fill, radius: read.round(heads) }, some(module.props, COMES)) });
    // (the one beside the number of the page can have a size of its own)
    const usual = read.size(titles[0].firstElementChild, Schema.lettersMost());
    titles.forEach(function (title) {
      // (a hair wider where its words end: they are measured again as a part)
      const words = title.firstElementChild, at = read.box(title), from = read.side(title);
      out.push({ role: title.getAttribute('data-words').toLowerCase(), type: 'text', at: { left: at.left - (from === 'left' ? 0 : 2), right: at.right + (from === 'right' ? 0 : 2), top: line.top, bottom: line.bottom },
        props: Object.assign({}, letters, { text: Render.wordsIn(title.getAttribute('data-words')), size: Math.min(usual, read.size(words, Schema.lettersMost())), weight: read.weight(words), color: read.ink(words), align: read.flow(title) }) });
    });
    // (v24335: where a title stands in its corner, the number stands before that title)
    const corner = page && read.box(page), saids = titles.map(function (title) { return read.said(title.firstElementChild); }), far = corner && (corner.left + corner.right) / 2 < (line.left + line.right) / 2, near = corner ? saids.findIndex(function (its, index) { return read.side(titles[index]) === (far ? 'left' : 'right') && its.left < corner.right - 1 && its.right > corner.left + 1; }) : -1;
    if (near !== -1) {
      const wide = corner.right - corner.left, said = saids[near], gap = 0.4 * read.px(titles[near]), its = out[out.length - titles.length + near].at;
      if (far) { corner.left = said.right + gap; corner.right = corner.left + wide; its.right = Math.min(its.right, corner.left); }
      else { corner.right = said.left - gap; corner.left = corner.right - wide; its.left = Math.max(its.left, corner.right); }
    }
    if (page) out.push({ role: 'page', type: 'text', at: corner, props: Object.assign({}, letters, { text: Object.keys(Render.wordsIn('colPage')).reduce(function (all, lang) { all[lang] = '{list.page}'; return all; }, {}), size: read.size(page), weight: read.weight(page), color: read.ink(page), align: 'center', uppercase: false }, read.fill(page) ? { behind: { colour: read.fill(page) }, lean: true } : {}) });
    return out;
  }
  // The steps of check-in: for each its picture, its words and from when, and the
  // arrows between them
  const DESK = ['stepOnline', 'stepBags', 'stepSecurity'];
  function deskParts(drawn, module, read) {
    const frame = drawn.querySelector('.fx-desk'), props = module.props, steps = frame ? Array.prototype.slice.call(frame.querySelectorAll('.fx-desk-step')) : [];
    if (!steps.length) return null;
    const back = frame.getAttribute('dir') === 'rtl', shown = DESK.filter(function (key) { return props[key] !== false; }), over = frame.classList.contains('is-across'), em = read.size(frame, Schema.lettersMost(), 1000), dots = em * read.wide / 100, room = read.inner(frame), out = [];
    const its = Object.assign(some(props, COMES.concat(['font', 'sayHours'])), { stand: over ? 'over' : 'beside' });
    out.push({ role: 'box', type: 'box', at: read.box(frame), props: Object.assign({ fill: read.fill(frame), radius: read.round(frame) }, some(props, COMES)) });
    steps.forEach(function (step, index) {
      const mine = {}, name = ['online', 'bags', 'security'][DESK.indexOf(shown[index])], art = step.querySelector('svg'), next = step.nextElementSibling, at = read.box(step);
      DESK.forEach(function (key) { mine[key] = key === shown[index]; });
      out.push({ role: name, type: 'checkin-steps', at: read.box(art), props: Object.assign({}, its, mine, { only: 'icon' }) });
      const lines = function (role, only, which, usual) {
        const nodes = Array.prototype.slice.call(step.querySelectorAll(which));
        if (!nodes.length) return;
        const first = read.box(nodes[0]), last = read.box(nodes[nodes.length - 1]), after = only === 'value' ? step.querySelector('.fx-desk-when') : null, before = only === 'under' ? read.box(step.querySelector('.fx-desk-what:nth-last-of-type(1)') || step.querySelector('.fx-desk-what')) : null;
        // (letters reach a little over their lines: with room for it they keep their size)
        const words = read.box(step.querySelector('.fx-desk-words')), size = read.size(nodes[0], Schema.lettersMost(), 1000), hair = 0.16 * size * read.wide / 100;
        out.push({ role: role, type: 'checkin-steps', at: { left: over || back ? at.left : Math.min(words.left, first.left), right: over ? at.right : back ? Math.max(words.right, first.right) : Math.max(at.right, first.right), top: first.top - hair, bottom: last.bottom + hair }, room: { top: (before ? before.bottom : over ? read.box(art).bottom : at.top) - hair, bottom: (after ? read.box(after).top : over ? room.bottom : at.bottom) + hair },
          props: Object.assign({}, its, mine, { only: only, size: size }, read.weight(nodes[0]) === usual ? {} : { weight: read.weight(nodes[0]) }) });
      };
      lines(name + '-words', 'value', '.fx-desk-what', 800);
      lines(name + '-when', 'under', '.fx-desk-when', 600);
      if (next && read.shown(next)) { const arrow = read.box(next), middle = (arrow.top + arrow.bottom) / 2; out.push({ role: name + '-next', type: 'checkin-steps', at: { left: arrow.left, right: arrow.right, top: middle - 0.6 * dots, bottom: middle + 0.6 * dots }, props: Object.assign({}, its, mine, { only: 'line', size: em }) }); }
    });
    return out;
  }

  // the two lines of a message are one, in every language of the first
  function bothSaid(first, more) {
    const join = function (a, b) { return b ? a + ' · ' + b : a; };
    if (typeof first === 'string') return join(first, typeof more === 'string' ? more : '');
    return Object.keys(first).reduce(function (all, lang) { if (first[lang]) all[lang] = join(first[lang], more && typeof more === 'object' ? more[lang] : ''); return all; }, {});
  }
  function messageParts(drawn, module, read, text) {
    const line = drawn.querySelector('.ck-line:not(.ck-example)');
    if (!line || !text) return null;
    const comes = some(module.props, COMES), inside = read.inside(line), under = line.classList.contains('is-wrapped') || !!line.querySelector('.ck-line-half');
    // (no colour of their own: they have that of the card, for any airline)
    return [
      { role: 'box', type: 'box', at: read.box(line), props: Object.assign({ fill: read.fill(line), fillFrom: Schema.CARD_COLOUR, radius: read.round(line), card: true }, comes) },
      { role: 'words', type: 'text', at: inside, props: Object.assign({ text: text, size: read.size(line, Schema.lettersMost(), 1000), weight: read.weight(line), align: 'center', halves: under ? 'under' : 'side', uppercase: false }, comes) }
    ];
  }

  // ── The recipes ─────────────────────────────────────────────────────────
  const RECIPES = {
    // ground, number, and over it the title, under it the small words, beside it the weather
    'flight-piece': function (drawn, module, read, ground, inked) {
      const only = Schema.pieceOnly(module.props), frame = drawn.querySelector('.fx-facts');
      if (Schema.GATE_FACTS.indexOf(module.props.shows) !== -1) {
        // (one thing already: what it stands on comes off, and nothing else)
        const thing = drawn.querySelector('.fx-piece.is-gate');
        if (thing) return ground ? [{ role: only, type: 'flight-piece', at: read.inner(thing), props: bare(module.props, { color: read.ink(thing) }) }] : null;
        if (!frame || !GATE[module.props.shows]) return null;
        const own = Object.assign(some(module.props, ['shows', 'font', 'halves'].concat(COMES)), inked ? { color: read.ink(frame) } : some(module.props, ['color']));
        return GATE[module.props.shows](frame, module, read, own, frame.getAttribute('dir') === 'rtl');
      }
      const piece = drawn.querySelector('.fx-piece');
      if (!piece || piece.getAttribute('data-fact') !== module.props.shows) return null;
      const props = module.props, whole = read.box(drawn), inside = read.inside(piece), was = Schema.pieceOnly(props);
      const its = Object.assign(some(props, ['shows', 'direction', 'here', 'align', 'font', 'uppercase', 'halves'].concat(COMES)), inked ? { color: read.ink(piece) } : some(props, ['color']));
      const one = function (role, only, node, at, more) {
        return { role: role, type: 'flight-piece', at: Object.assign({ left: inside.left, right: inside.right }, at), props: Object.assign({}, its, { only: only, size: read.size(node, Schema.lettersMost({ only: only })), weight: read.weight(node) }, saysBoth(node, its), more) };
      };
      // (one thing already: what it stands on comes off, and nothing else)
      // (a picture is as large as its box)
      if (was === 'icon') return [{ role: was, type: 'flight-piece', at: read.box(piece.querySelector('.wx-icon')), props: Object.assign({}, its, { only: was }) }];
      if (was) return [{ role: was, type: 'flight-piece', at: { left: inside.left, right: inside.right, top: whole.top, bottom: whole.bottom }, props: Object.assign({}, its, { only: was, size: read.size(piece, Schema.lettersMost(props)) }, some(props, ['weight', 'instead'])) }];
      const label = piece.querySelector('.fx-piece-label'), value = piece.querySelector('.fx-piece-value'), under = piece.querySelector('.fx-piece-sub'), icon = value && value.querySelector('.wx-icon');
      if (!value) return null;
      const over = label && read.box(label), line = read.box(value), foot = under && read.box(under);
      const room = round(line, over ? over.bottom : whole.top, foot ? foot.top : whole.bottom), out = [];
      const turns = some(props, ['instead']);
      if (icon) {
        const art = read.box(icon), rest = Array.prototype.slice.call(value.childNodes, Array.prototype.indexOf.call(value.childNodes, icon) + 1);
        const words = read.boxOf(rest), before = art.left < words.left, middle = (words.left + words.right) / 2;
        // the number keeps its side of the picture, with room for a longer one
        const align = props.align === 'center' ? 'center' : props.align === 'right' || props.align !== 'left' && !before ? 'right' : 'left';
        const half = Math.min((words.right - words.left) * 0.8, middle - inside.left, inside.right - middle);
        const at = align === 'center' ? { left: middle - half, right: middle + half } : align === 'left' ? { left: words.left, right: before ? inside.right : art.left } : { left: before ? art.right : inside.left, right: words.right };
        // (the picture of the sky does not stand on the middle of the number)
        out.push(one('value', 'bare', value, Object.assign(at, round(words, over ? over.bottom : whole.top, foot ? foot.top : whole.bottom)), Object.assign({ align: align }, turns)));
        out.push({ role: 'icon', type: 'flight-piece', at: art, props: Object.assign({}, its, { only: 'icon', align: 'center' }) });
      } else out.push(one('value', foot ? 'bare' : 'value', value, room, turns));
      if (label) out.push(one('title', 'title', label, round(over, over.top, over.bottom)));
      if (under) out.push(one('under', 'under', under, round(foot, foot.top, foot.bottom)));
      return out;
    },
    'flight-table': function (drawn, module, read, ground, inked) { return module.props.later === true ? laterParts(drawn, module, read, inked) : listParts(drawn, module, read); },
    'claim-table': function (drawn, module, read) { return listParts(drawn, module, read); },
    // (v24334) the circle, and what stands in it
    sign: function (drawn, module, read) {
      const round = drawn.querySelector('.fx-sign-round'), inner = round && round.firstElementChild, props = module.props, comes = some(props, COMES);
      if (!inner || round.matches('.is-fill,.is-full,.is-full-ink')) return null;
      const at = read.box(inner), wide = (at.right - at.left) * 0.1, theirs = Schema.signShows(props) === 'emblem' ? { fillFrom: Schema.AIRLINE_COLOUR } : some(props, ['fill', 'fillFrom']);
      return [
        { role: 'round', type: 'sign', at: read.box(round), props: Object.assign({ shows: 'circle' }, some(props, ['round', 'direction']), theirs, comes) },
        { role: 'sign', type: 'sign', at: inner.tagName === 'B' ? Object.assign({}, at, { left: at.left - wide, right: at.right + wide }) : at, props: Object.assign({ shows: Schema.signShows(props), round: 'none' }, some(props, ['color', 'direction', 'points', 'font']), comes) }
      ];
    },
    'checkin-steps': function (drawn, module, read) { return Schema.pieceOnly(module.props) ? null : deskParts(drawn, module, read); },
    // ground, the time, the date
    clock: function (drawn, module, read, ground, inked) {
      const time = drawn.querySelector('.fx-clockblock b'), date = drawn.querySelector('.fx-clockblock small');
      if (!time && !date) return null;
      const props = module.props, whole = read.box(drawn), inside = read.inside(drawn), ink = inked ? { color: read.ink(time || date) } : some(props, ['color']);
      const one = function (role, node, above, below, more) {
        return { role: role, type: 'clock', at: Object.assign({ left: inside.left, right: inside.right }, round(read.box(node), above, below)), props: Object.assign({}, some(props, ['clock24', 'font', 'lineUp'].concat(COMES)), ink, { size: read.size(node, Schema.lettersMost()) }, saysBoth(node, props), more) };
      };
      const out = [];
      if (time) out.push(one('time', time, whole.top, date ? read.box(date).top : whole.bottom, Object.assign({ showDate: false }, some(props, ['thick']))));
      if (date) out.push(one('date', date, time ? read.box(time).bottom : whole.top, whole.bottom, { showTime: false, color: read.ink(date) }));
      return out;
    },
    // ground, words
    // (in a look with nothing behind them: the words alone)
    text: function (drawn, module, read, ground, inked, usual) {
      const words = drawn.querySelector('.fx-text');
      if (!words || !ground && !usual) return null;
      const props = Object.assign({}, module.props, { color: read.ink(words) }), inside = read.inside(drawn);
      ['surface', 'behind', 'frame'].forEach(function (key) { delete props[key]; });
      // (v24332: on a slanted colour they stand in the middle of what the slant leaves,
      // a little farther from each other. The slant goes along with the colour)
      if (!Render.pageLeans(module)) return [{ role: 'words', type: 'text', at: inside, props: props }];
      const room = read.inner(words), airy = read.airy(words);
      delete props.lean;
      if (airy > 0 && props.airy === undefined) props.airy = Math.min(0.3, airy);
      return [{ role: 'words', type: 'text', at: { left: room.left, right: room.right, top: inside.top, bottom: inside.bottom }, props: props }];
    },
    // v24331 - THE TWO MESSAGES OF A CHECK-IN SCREEN: the card, and its words as
    // words of staff's own. What they say when nothing is typed is written down
    // in all languages.
    'queue-guidance': function (drawn, module, read) { return messageParts(drawn, module, read, module.props.body); },
    'passenger-message': function (drawn, module, read) { const props = module.props; return messageParts(drawn, module, read, props.title ? bothSaid(props.title, props.body) : props.body || Render.wordsIn('greetBoard')); },
    // (a thing of a check-in header, with what it stands on)
    'head-piece': function (drawn, module, read, ground, inked, usual) {
      const its = drawn.querySelector('.ck-piece');
      if (!its || !ground && !usual) return null;
      const props = Object.assign({}, module.props, { color: read.ink(its) });
      ['surface', 'behind', 'frame'].forEach(function (key) { delete props[key]; });
      return [{ role: 'words', type: module.type, at: read.box(drawn), props: props }];
    },
    // THE HEADER OF A CHECK-IN SCREEN (v24330): its ground, with the dress of the
    // season, and on it the airline, the airport, the line beside it, the time, the
    // date, the counters and the word Check-in. Each stands where it was drawn, and
    // has room on the side it grows to.
    'airline-brand': function (drawn, module, read) {
      const head = drawn.querySelector('.ck-head'), props = module.props;
      if (!head || props.bare === true) return null;
      const find = function (name) { return head.querySelector(name); }, whole = read.box(drawn), bar = find('.ck-datebar'), tab = find('.ck-tab'), far = head.ownerDocument.defaultView.getComputedStyle(head).direction === 'rtl';
      const ground = Object.assign({}, props, { bare: true }, far ? { tabSide: 'left' } : {});
      // (what of it is there by itself: the tab behind the word, the bar behind the date)
      ['counters', 'showCounters', 'showClock'].forEach(function (key) { delete ground[key]; });
      if (head.classList.contains('is-airline') && !bar) { ground.showDate = false; ground.showCounters = false; } else delete ground.showDate;
      const out = [{ role: 'ground', type: 'airline-brand', at: whole, props: ground }], seen = function (node) { const box = node && read.box(node); return box && box.right - box.left > 1 && box.bottom - box.top > 1 ? box : null; };
      const comes = some(props, COMES);
      // as wide as what is drawn, with its room towards `grows`, never past `edge`
      const words = function (role, shows, node, align, room, more) {
        const its = seen(node);
        if (!its) return;
        // (its letters, where they are wider than the box they were given)
        // (and a hair more: another screen may draw them a little wider)
        const said = read.boxOf(Array.prototype.slice.call(node.childNodes)), hair = (said.right - said.left) * 0.015, at = { left: Math.min(its.left, said.left), right: Math.max(its.right, said.right), top: its.top, bottom: its.bottom };
        // (as much room over it as under it, so that it stays in the middle)
        const high = Math.max(0, Math.min((at.bottom - at.top) * 0.14, at.top, read.high - at.bottom)), mid = (at.left + at.right) / 2, half = Math.max((at.right - at.left) / 2, Math.min(mid - room.left, room.right - mid));
        const across = align === 'center' ? { left: mid - half - hair, right: mid + half + hair } : align === 'right' ? { left: Math.min(at.left - hair, room.left), right: at.right } : { left: at.left, right: Math.max(at.right + hair, room.right) };
        out.push({ role: role, type: 'head-piece', at: Object.assign(across, { top: at.top - high, bottom: at.bottom + high }), props: Object.assign({ shows: shows, align: align, size: read.size(node, Schema.lettersMost(), 1000) }, node.querySelectorAll('.ck-half').length > 1 ? { halves: node.querySelector('.ck-line-half') ? 'under' : 'side' } : {}, comes, more) });
      };
      const band = head.classList.contains('is-airline') ? read.inside(find('.ck-band')) : read.box(head), art = find('.ck-art');
      if (art) {
        // (its place is that of any airline, as long as the band leaves it, and is
        // not measured on a picture that may not be there yet)
        const em = read.px(head), slot = read.box(art), name = seen(art.querySelector('.ck-name')) && art.querySelector('.ck-name'), now = find('.ck-now'), rest = now && read.box(now), most = 49.2 * em;
        const high = Math.max(8.9 * em, name && name.classList.contains('is-long') ? read.px(name) * 1.08 * 1.14 * 2 : 0), foot = art.classList.contains('is-lockup') && !name ? slot.bottom : (slot.top + slot.bottom + high) / 2;
        const across = far ? { left: Math.max(slot.right - most, rest ? rest.right + 4 * em : slot.left), right: slot.right } : { left: slot.left, right: Math.min(slot.left + most, rest ? rest.left - 4 * em : slot.right) };
        // (a name that reached a little past its place keeps that)
        const said = name && seen(name); if (said) { across.left = Math.min(across.left, said.left); across.right = Math.max(across.right, said.right); }
        out.push({ role: 'airline', type: 'head-piece', at: Object.assign(across, { top: foot - high, bottom: foot }), props: Object.assign({ shows: 'airline', align: far ? 'right' : 'left' }, some(props, ['airline']), comes) });
      }
      const mark = find('.ck-apmark'), sign = mark && (mark.querySelector('img') || mark), at = seen(sign);
      if (at) out.push({ role: 'airport', type: 'logo', at: at, props: Object.assign({}, comes) });
      const line = seen(find('.ck-bar')), clock = find('.ck-clock'), hour = seen(clock), now = find('.ck-now');
      if (line) out.push({ role: 'line', type: 'box', layout: { x: two(line.left / read.wide * 100), y: two(line.top / read.high * 100), w: two((line.right - line.left) / read.wide * 100), h: two((line.bottom - line.top) / read.high * 100) }, props: Object.assign({ fill: '#ffffff6b', fillFrom: Schema.INK_COLOUR }, comes) });
      // (beside the line the clock keeps to it; at the end of the band, to that)
      if (hour) words('time', 'time', clock, line ? far ? 'right' : 'left' : far ? 'left' : 'right', line ? { left: far ? band.left : hour.left, right: far ? hour.right : tab && !head.classList.contains('is-tall') ? read.box(tab).left : whole.right } : read.box(now));
      const day = find('.ck-date'), desks = find('.ck-range'), under = bar ? read.inside(bar) : now && read.box(now), half = under && (under.left + under.right) / 2;
      const end = far ? 'left' : 'right', start = far ? 'right' : 'left', part = function (side) { return side === 'left' ? { left: under.left, right: bar && desks ? half : under.right } : { left: bar && desks ? half : under.left, right: under.right }; };
      if (day) words('date', 'date', day, end, part(end));
      if (desks) { const home = desks.closest('.ck-tab, .ck-title'); if (home) words('counters', 'counters', desks, 'center', read.inside(home), some(props, ['counters'])); else words('counters', 'counters', desks, bar ? start : end, part(bar ? start : end), some(props, ['counters'])); }
      const pass = seen(find('.ck-title .ck-ico')), word = find('.ck-words');
      if (pass) out.push({ role: 'sign', type: 'head-piece', at: pass, props: Object.assign({ shows: 'sign', align: 'center' }, comes) });
      if (word) {
        const home = read.inside(word.closest('.ck-tab, .ck-title')), middle = word.classList.contains('is-side') || head.classList.contains('is-tall');
        words('title', 'title', word, middle ? 'center' : tab ? end : start, home, read.weight(word) === 700 ? {} : { weight: read.weight(word) });
      }
      return out;
    },
    // the picture, the dark line on it, the words of it
    advertisement: function (drawn, module, read, ground, inked, usual) {
      // (several side by side stand over their words, and not under them)
      const group = drawn.querySelector('.fx-ads'), pictured = group || drawn.querySelector('.fx-ad-picture'), band = pictured && (group ? drawn : pictured).querySelector('.mod-band'), props = module.props, only = Object.assign({}, props);
      if (!band && !usual) return null;
      ['headline', 'body'].forEach(function (key) { delete only[key]; });
      const picture = { role: 'picture', type: 'advertisement', at: read.box(group && band ? group : drawn), props: only };
      // (a look with no picture: its words stay where they are)
      if (!pictured) return usual.filter(function (piece) { return piece.type === 'text' ? props[piece.role] : piece.role !== 'picture' && (props.headline || props.body); }).map(function (piece) { return piece.type === 'text' ? Object.assign({}, piece, { props: Object.assign({}, piece.props, { text: props[piece.role] }) }) : piece; });
      if (!band) return [picture];
      // (its dark band inside the line that is round it, with the corners of that)
      const line = read.box(band), room = read.inside(band), ring = drawn.querySelector('.cm-line'), thick = ring ? read.edge(ring) : 0, its = Schema.frameOf(module.type, props) || {};
      const corner = two(Math.max(0, (its.round || 0) - thick / read.wide * 100)), dark = { left: line.left + thick, right: line.right - thick, top: line.top, bottom: line.bottom - thick };
      // (the line round all of it: a box that is seen through)
      const all = group && its.line ? [{ role: 'ground', type: 'box', at: read.box(drawn), props: Object.assign({ fill: '#00000000', frame: { line: its.line, colour: its.colour } }, its.round ? { radius: its.round } : {}, some(props, COMES)) }] : [];
      if (group) delete only.frame;
      const out = all.concat(picture, { role: 'band', type: 'box', at: dark, props: Object.assign({ fill: BAND }, corner ? { radius: corner, foot: true } : {}, some(props, COMES)) });
      [['headline', 'b'], ['body', 'span']].forEach(function (pair) {
        const node = band.querySelector(pair[1]);
        if (!node) return;
        // (alone on its lines it is as wide as the band: they break where they did, in
        // every language. Beside the other one it is one short line)
        const at = read.box(node), other = band.querySelector(pair[0] === 'body' ? 'b' : 'span'), its = other && read.box(other), beside = !!its && its.top < at.bottom && its.bottom > at.top, more = (at.bottom - at.top) * 0.15;
        out.push({ role: pair[0], type: 'text', at: Object.assign(beside ? { left: at.left - more, right: at.right + more } : { left: room.left, right: room.right }, round(at, at.top, at.bottom)),
          props: Object.assign(some(props, COMES.concat(['font'])), { text: props[pair[0]], size: read.size(node), weight: read.weight(node), color: read.ink(node), align: 'center', uppercase: false }) });
      });
      return out;
    }
  };

  // ── The ready parts of older screens (v24332) ───────────────────────────
  // They can no longer be added, and are on screens made before v24307. Their words
  // become words of staff's own with live values in them, in every language of the
  // boards, in the letters those screens have (Schema.OLDER_LETTERS).
  function every(make) {
    const words = {}, out = {}, of = function (key) { return words[key] || (words[key] = Render.wordsIn(key)); };
    Schema.LANGUAGES.forEach(function (item) { let whole = true; const said = make(function (key, capitals) { const one = of(key)[item.code]; if (!one) whole = false; return capitals && one ? one.toLocaleUpperCase(item.code) : one || ''; }); if (whole) out[item.code] = said; });
    return out;
  }
  // (a live value by itself is the same in all of them: a TV shows only words that
  // are there in its languages)
  function live(text) { return Schema.LANGUAGES.reduce(function (all, item) { all[item.code] = text; return all; }, {}); }
  function pieceMaker(module, read, out) {
    const comes = some(module.props, COMES), letters = function (node, align) { const airy = read.airy(node); return Object.assign({ font: Schema.OLDER_LETTERS, size: read.size(node, Schema.lettersMost(), 1000), weight: read.weight(node), align: align || read.flow(node) }, airy > 0 ? { airy: Math.min(0.3, airy) } : {}); };
    return {
      ground: function (role, node, at, more) {
        const line = read.edge(node), runs = read.runs(node);
        out.push({ role: role, type: 'box', at: at || read.box(node), props: Object.assign({ fill: runs[0] || read.fill(node) || '#00000000', radius: read.round(node), card: true }, runs[1] ? { fill2: runs[1] } : {}, line ? { frame: { line: two(line / read.wide * 100), colour: read.rim(node) } } : {}, comes, more) });
      },
      words: function (role, node, text, at, more) { out.push({ role: role, type: 'text', at: at, props: Object.assign({ text: text, color: read.ink(node), uppercase: false }, letters(node), comes, more) }); },
      // one thing of the flight, or of the weather, for what words cannot do
      thing: function (role, node, shows, only, at, more) { out.push({ role: role, type: 'flight-piece', at: at, props: Object.assign({ shows: shows, only: only }, only === 'icon' ? { align: 'center' } : letters(node, read.side(node)), comes, more) }); }
    };
  }
  // lines one under the other in a card: each as high as there is room round it
  function stacked(read, nodes, room) {
    const all = nodes.map(read.box);
    return all.map(function (at, index) {
      const its = round(at, index ? all[index - 1].bottom : room.top, index < all.length - 1 ? all[index + 1].top : room.bottom), middle = (its.top + its.bottom) / 2, half = Math.max(middle - its.top, read.px(nodes[index]) * 0.62);
      return { left: room.left, right: room.right, top: middle - half, bottom: middle + half };
    });
  }
  // (words on more lines than one stay in the box they have: with more room they
  // would stand on other lines)
  function wraps(read, node, at) { return at.bottom - at.top > 1.9 * read.px(node); }
  const READY = {
    // the flight of a gate: its status, its number, where it goes, and its gate and time
    'gate-flight': function (drawn, module, read, ground) {
      const panel = drawn.querySelector('.gf-panel'), out = [], make = pieceMaker(module, read, out);
      if (!panel) return null;
      const nodes = ['.gf-status', '.mod-huge', '.gf-dest', '.gf-gate'].map(function (name) { return panel.querySelector(name); }), at = stacked(read, nodes, read.inner(panel)), gate = module.props.gate;
      if (!ground) make.ground('box', panel);
      make.thing('status', nodes[0], 'status', 'value', at[0]);
      make.words('flight', nodes[1], live('{flight.flight}'), at[1]);
      make.words('city', nodes[2], live('{flight.city}'), at[2]);
      make.words('gate', nodes[3], every(function (word) { return word('gateWord') + ' ' + (gate || '{flight.gate}') + ' · {flight.time}'; }), at[3]);
      return out;
    },
    // a line of words on a band
    'boarding-state': function (drawn, module, read, ground) {
      const band = drawn.querySelector('.mod-band'), out = [], make = pieceMaker(module, read, out);
      if (!band) return null;
      if (!ground) make.ground('box', band);
      make.words('words', band, module.props.body || every(function (word) { return '{flight.flight} · {flight.status} · ' + word('gateWord') + ' {flight.gate}'; }), read.inner(band), { align: 'center' });
      return out;
    },
    // the belt: what it is, the flight, and the number of the belt in its box
    'belt-hero': function (drawn, module, read, ground) {
      const panel = drawn.querySelector('.bh-panel'), out = [], make = pieceMaker(module, read, out);
      if (!panel) return null;
      const label = panel.querySelector('.bh-label'), flight = panel.querySelector('.bh-flight'), belt = panel.querySelector('.mod-belt'), room = read.inner(panel), plate = read.inner(belt), word = belt.querySelector('small'), number = belt.querySelector('div');
      const at = stacked(read, [label, flight], Object.assign({}, room, { bottom: read.box(belt).top })), on = stacked(read, [word, number], Object.assign({}, plate, { left: read.box(belt).left, right: read.box(belt).right }));
      if (!ground) make.ground('box', panel);
      make.words('title', label, every(function (said) { return said('greetBags', true) + ' · {arrival.status}'; }), at[0]);
      make.words('flight', flight, live('{arrival.flight} · {arrival.city}'), at[1]);
      make.ground('plate', belt);
      make.words('word', word, every(function (said) { return said('colBelt'); }), on[0], { uppercase: true, align: 'center' });
      make.words('belt', number, live('{arrival.belt}'), on[1], { align: 'center' });
      return out;
    },
    // two lines beside each other on a band
    'oversize-message': function (drawn, module, read, ground) {
      const band = drawn.querySelector('.mod-band'), first = band && band.querySelector('b'), more = band && band.querySelector('span'), out = [], make = pieceMaker(module, read, out);
      if (!first || !more) return null;
      const room = read.inner(band), a = read.box(first), b = read.box(more), far = b.left < a.left, props = module.props;
      if (!ground) make.ground('box', band);
      // (each has the room on its side of the gap between them, for the other languages)
      const place = function (node, its, towards) { const own = wraps(read, node, its); return [{ top: room.top, bottom: room.bottom, left: own || towards === 'left' ? its.left : room.left, right: own || towards === 'right' ? its.right : room.right }, { align: own ? 'center' : (towards === 'right') !== far ? 'right' : 'left' }]; };
      const one = place(first, a, far ? 'left' : 'right'), two = place(more, b, far ? 'right' : 'left');
      make.words('title', first, props.title || every(function (said) { return said('oversizeTitle'); }), one[0], one[1]);
      make.words('words', more, props.body || every(function (said) { return said('oversizeBody').replace('{BELT}', '{arrival.belt}'); }), two[0], two[1]);
      return out;
    },
    // the card of the weather where the flight goes
    'destination-weather': function (drawn, module, read, ground) {
      const card = drawn.querySelector('.wx-card'), out = [], make = pieceMaker(module, read, out);
      if (!card) return null;
      const find = function (name) { return card.querySelector(name); }, icon = find('.wx-icon'), room = read.inner(card), at = stacked(read, [find('.wx-label'), find('.wx-now'), find('.wx-city'), find('.wx-word')], room), temp = read.box(find('.wx-temp')), far = read.side(card) === 'right';
      if (!ground) make.ground('box', card);
      make.words('title', find('.wx-label'), every(function (said) { return said('weather'); }), at[0], { uppercase: true });
      if (icon) make.thing('icon', icon, 'weather', 'icon', read.box(icon));
      make.thing('value', find('.wx-temp'), 'weather', 'bare', Object.assign(round(temp, at[1].top, at[1].bottom), { left: far ? Math.min(room.left, temp.left) : temp.left, right: far ? temp.right : Math.max(room.right, temp.right) }), { color: read.ink(find('.wx-temp')) });
      make.words('city', find('.wx-city'), live('{flight.place}'), at[2]);
      make.thing('under', find('.wx-word'), 'weather', 'under', at[3], { color: read.ink(find('.wx-word')) });
      return out;
    },
    // the strip at the foot of a list: the weather here, words, and the next language
    weather: function (drawn, module, read, ground) {
      const strip = drawn.querySelector('.fx-footer'), out = [], make = pieceMaker(module, read, out);
      if (!strip) return null;
      const find = function (name) { return strip.querySelector(name); }, whole = read.box(strip), temp = find('.fx-temp'), icon = find('.wx-icon'), word = find('.fx-temp small'), ticker = find('.fx-ticker'), chip = find('.fx-chip'), over = { top: whole.top, bottom: whole.bottom }, here = { here: true };
      const words = Array.prototype.filter.call(temp.childNodes, function (node) { return node.nodeType === 3; }), degrees = words.length ? read.boxOf(words) : null, sky = read.box(word), line = read.box(ticker), far = sky.right < (degrees || sky).left;
      make.ground('box', strip);
      if (icon) make.thing('icon', icon, 'weather', 'icon', read.box(icon), here);
      // (the word keeps its place whatever the number is: a longer one, on a colder day,
      // grows to both sides of where it stands, and touches neither the sign nor the word)
      const longer = 0.5 * read.px(temp);
      if (degrees) make.thing('value', temp, 'weather', 'bare', Object.assign({}, over, { left: degrees.left - longer, right: degrees.right + longer }), Object.assign({ color: read.ink(temp), align: 'center' }, here));
      if (read.shown(word)) make.thing('under', word, 'weather', 'under', Object.assign({}, over, far ? { left: line.right, right: sky.right } : { left: sky.left, right: line.left }), Object.assign({ color: read.ink(word), align: far ? 'right' : 'left' }, here));
      make.words('words', ticker, module.props.ticker || every(function (said) { return said('greetBoard') + ' · {airport.name}'; }), Object.assign({}, over, { left: line.left, right: line.right }), { align: 'center' });
      out.push({ role: 'next', type: 'text', at: read.box(chip), props: Object.assign({ text: live('{language.next}'), color: read.ink(chip), behind: { colour: read.fill(chip) }, lean: true, font: Schema.OLDER_LETTERS, size: read.size(chip, Schema.lettersMost(), 1000), weight: read.weight(chip), align: 'center', uppercase: false }, some(module.props, COMES)) });
      return out;
    },
    // the header: its ground and its slanted stripes, the plate with the logo and the
    // name of the airport, and the clock, the title and the date
    'airport-header': function (drawn, module, read, ground) {
      const head = drawn.querySelector('.fx-header'), out = [], make = pieceMaker(module, read, out), props = module.props;
      if (!head) return null;
      const find = function (name) { return head.querySelector(name); }, whole = read.box(head), high = whole.bottom - whole.top, far = head.ownerDocument.defaultView.getComputedStyle(head).direction === 'rtl';
      const comes = some(props, COMES), part = function (left, right) { return { x: two(left / read.wide * 100), y: two(whole.top / read.high * 100), w: two((right - left) / read.wide * 100), h: two(high / read.high * 100) }; };
      make.ground('box', head);
      // (a stripe is slanted round its middle: no wider than the header)
      Array.prototype.forEach.call(head.querySelectorAll('.fx-motif i'), function (stripe, index) {
        const css = head.ownerDocument.defaultView.getComputedStyle(stripe), from = whole.left + (far ? whole.right - whole.left - stripe.offsetLeft - stripe.offsetWidth : stripe.offsetLeft), left = Math.max(from, whole.left), right = Math.min(from + stripe.offsetWidth, whole.right);
        if (right - left > 2) out.push({ role: 'stripe' + (index + 1), type: 'box', layout: part(left, right), props: Object.assign({ fill: read.fill(stripe), skew: far ? 22 : -22, whole: true }, Number(css.opacity) < 1 ? { opacity: Math.round(Number(css.opacity) * 100) } : {}, comes) });
      });
      const plate = find('.fx-brand'), its = read.box(plate), cut = 4.6 * read.px(plate), slant = two(Math.atan(cut / high) * 180 / Math.PI), fill = read.fill(plate);
      out.push({ role: 'plate', type: 'box', layout: far ? part(its.left + cut, its.right) : part(its.left, its.right - cut), props: Object.assign({ fill: fill }, comes) });
      out.push({ role: 'plate-edge', type: 'box', layout: far ? part(its.left + cut / 2, its.left + 2 * cut) : part(its.right - 2 * cut, its.right - cut / 2), props: Object.assign({ fill: fill, skew: far ? slant : -slant, whole: true }, comes) });
      const logo = find('.fx-brand-logo'), name = find('.fx-brand b'), said = read.box(name), clock = find('.fx-clock'), title = find('.fx-title'), plane = find('.fx-plane'), day = find('.fx-headmeta'), room = read.inner(find('.fx-headright'));
      // (the drawn sign of a bar with no logo cannot stand by itself: there the airport
      // has the logo the boards know)
      const sign = logo || Render.airportLogo({ airport: read.airport }) && find('.fx-orbit');
      if (sign) out.push({ role: 'airport', type: 'logo', at: read.box(sign), props: Object.assign({}, props.panel === 'dark' ? { white: true } : {}, comes) });
      make.words('airport-name', name, props.brandName || live('{airport.name}'), Object.assign(wraps(read, name, said) ? { left: said.left, right: said.right } : far ? { left: its.left + cut, right: said.right } : { left: said.left, right: its.right - cut }, round(said, whole.top, whole.bottom)), { uppercase: true });
      // (they may be as wide as the header leaves them beside the plate)
      const wide = { top: whole.top, bottom: whole.bottom, left: far ? room.left : its.right, right: far ? its.left : room.right }, at = stacked(read, [clock, title, day], wide), jet = read.box(plane), words = read.boxOf(Array.prototype.filter.call(title.childNodes, function (node) { return node !== plane; })), end = { align: 'right' };
      out.push({ role: 'time', type: 'clock', at: at[0], props: Object.assign({ showDate: false, color: read.ink(clock), font: Schema.OLDER_LETTERS, size: read.size(clock, Schema.lettersMost(), 1000) }, comes) });
      const usual = read.family === 'gids' ? every(function (word) { return word('gateWord') + ' {gate}'; }) : read.family === 'bids' ? every(function (word) { return word('greetBags'); }) : Object.assign({}, Render.TRANSLATED_TITLES);
      make.words('title', title, props.title || usual, Object.assign({}, at[1], wraps(read, title, words) ? { left: words.left, right: words.right } : far ? { left: words.left } : { right: words.right }), end);
      make.words('plane', plane, live('✈'), Object.assign({}, at[1], { left: jet.left, right: jet.right }), { align: 'center' });
      make.words('date', day, live('{date} · {language}'), at[2], { align: 'right' });
      return out;
    }
  };

  // ── What can be taken apart ─────────────────────────────────────────────
  // By the part alone, for its button: nothing is drawn for this. (node: the part
  // as the editor shows it, for the small words that come with some flights)
  function can(module, family, node) {
    const props = module && module.props || {}, type = module && module.type;
    if (!module) return false;
    const ground = type !== 'box' && type !== 'logo' && !!groundOf(type, props);
    if (type === 'airline-brand') return props.bare !== true;
    // (the number of a page and what is behind it come and go together)
    if (type === 'text' || type === 'head-piece') return ground && !Render.saysPageAlone(module);
    if (type === 'checkin-steps') return !Schema.pieceOnly(props);
    // (a badge that fills its circle is one picture)
    if (type === 'sign') return Schema.signRound(props) !== 'none' && Schema.signShows(props) !== 'circle' && !(node && node.querySelector('.fx-sign-round:is(.is-fill,.is-full,.is-full-ink),.fx-piece-none'));
    // (a message that says nothing has nothing to take apart)
    if (type === 'queue-guidance' || type === 'passenger-message') return !!(node && node.querySelector('.ck-line:not(.ck-example)'));
    if (family === 'checkin' || type === 'flight-assignment') return false;
    if (READY[type]) return true;
    if (type === 'flight-table' && props.later === true) return props.showTitle !== false;
    // (a list opens its row for it where it has none yet, studio.js)
    if (Schema.rowAlways(type).length) { const row = Schema.rowOf(type, props.row); return !row || row.heads !== false && row.heads !== 'apart'; }
    if (type === 'clock') return ground || props.showTime !== false && props.showDate !== false;
    if (type === 'advertisement') return !props.adTimes && !!(props.headline || props.body) && Render.adPictures(props).length > 0;
    if (type === 'flight-piece' && Schema.GATE_FACTS.indexOf(props.shows) !== -1) return ground || !Schema.pieceOnly(props) || props.shows === 'todo' && props.only === 'value' && !!(node && node.querySelector('.fx-todo-head') && node.querySelector('.fx-todo-say,.fx-todo-who'));
    if (type !== 'flight-piece' || props.shows === 'logo') return false;
    return ground || !Schema.pieceOnly(props) && (Render.pieceLabelled(props) || props.shows === 'weather' || !!(node && node.querySelector('.fx-piece-sub')));
  }

  // where it stands, in hundredths of the screen: a thing that is lower than a
  // part can be grows round its middle, so that nothing in it moves
  // (a box and words can be lower than the others: studio-schema.js leastSide)
  Object.assign(RECIPES, READY);
  function placeOf(at, canvas, type) {
    const least = Schema.leastSide(type), line = function (from, to, all) {
      let start = from / all * 100, size = (to - from) / all * 100;
      if (size < least) { start -= (least - size) / 2; size = least; }
      size = Math.min(100, size);
      return [two(Math.min(100 - size, Math.max(0, start))), two(size)];
    };
    const x = line(at.left, at.right, canvas.width), y = line(at.top, at.bottom, canvas.height);
    return { x: x[0], y: y[0], w: x[1], h: y[1] };
  }

  // Words that take more lines in another language of the screen, or at another
  // moment, get the height for it: round where they stand now, as far as there is
  // room, so that they are not made smaller there.
  function growFor(found, given, also, again) {
    const some = found.filter(function (piece) { return piece.room; });
    if (!some.length) return;
    const high = some.map(function (piece) { return piece.at.bottom - piece.at.top; }), turns = (Array.isArray(given.turns) ? given.turns : []).filter(function (lang) { return lang !== given.language && !/^ar/.test(lang) === (given.direction !== 'rtl'); });
    [given].concat(also).forEach(function (context) {
      [context.language].concat(turns).forEach(function (lang) {
        if (context === given && lang === given.language) return;
        const its = again(Render.inLanguage(context, lang));
        if (its) some.forEach(function (piece, index) { const other = its.find(function (one) { return one.role === piece.role; }); if (other) high[index] = Math.max(high[index], other.at.bottom - other.at.top); });
      });
    });
    some.forEach(function (piece, index) {
      // (round the middle of its words, which stay where they are: in another language
      // they are made smaller first, by up to a quarter: then more of them stand on a
      // line too, so that their height goes down with the square of it)
      const middle = (piece.at.top + piece.at.bottom) / 2, round = 2 * Math.min(middle - piece.room.top, piece.room.bottom - middle), most = high[index] * 0.56 <= round ? round : piece.room.bottom - piece.room.top;
      const need = Math.min(high[index] * 1.04, most), top = Math.max(piece.room.top, Math.min(middle - need / 2, piece.room.bottom - need));
      piece.at = Object.assign({}, piece.at, { top: top, bottom: top + need });
    });
  }

  // THE PIECES OF A PART IN ONE LOOK of the screen, or null where there is
  // nothing to read. contexts: what the screen is drawn with, the first of which
  // the part has something to show in is taken
  // (usual: what the usual look gave. Where the part has a ground there and none
  // in this look, the colour of its letters is written down for both)
  function pieces(documentModel, id, scene, contexts, page, usual) {
    const canvas = documentModel.canvas, module = Render.effectiveModules(documentModel, scene).find(function (part) { return part.id === id; });
    if (!module || !RECIPES[module.type]) return null;
    // (v24335: a part that only other looks show is read as if it stood in the usual
    // one: its pieces are away there, and come where it came)
    const whole = module.enabled === false && scene === 'default' ? Object.assign({}, documentModel, { modules: documentModel.modules.map(function (part) { return part.id === id ? Object.assign({}, part, { enabled: true }) : part; }) }) : documentModel;
    const ground = groundOf(module.type, module.props, canvas), host = page.createElement('div'), inked = !!ground || !!usual && usual.some(function (piece) { return piece.role === 'box'; });
    host.className = 'display-canvas';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-30000px;top:0;margin:0;max-width:none;aspect-ratio:auto;visibility:hidden;pointer-events:none;width:' + canvas.width + 'px;height:' + canvas.height + 'px';
    host.style.setProperty('--canvas-w', String(canvas.width));
    page.body.appendChild(host);
    const draw = function (given) {
      const context = Object.assign({}, given, { scene: scene, editing: false, selectedId: null, marks: null, since: null, measuring: true });
      host.dataset.direction = context.direction;
      host.innerHTML = Render.canvasHTML(whole, context);
      const all = Array.prototype.slice.call(host.querySelectorAll('[data-module-id]')), drawn = all.find(function (node) { return node.getAttribute('data-module-id') === id; });
      if (!drawn) return null;
      // (the cards of a flight share the size of their letters: they stay)
      all.forEach(function (node) { if (node !== drawn && node.getAttribute('data-module-type') !== 'flight-piece') node.remove(); });
      Render.fitText(host);
      return drawn;
    };
    try {
      for (const given of contexts) {
        const drawn = draw(given);
        if (!drawn) continue;
        // (the line of its box is as thick as it was drawn: thinner than staff chose, where the part is low)
        const ring = drawn.querySelector('.cm-line'), thin = ring ? parseFloat(ring.style.borderTopWidth) : 0;
        if (ground && ground.frame && thin) ground.frame.line = Math.min(ground.frame.line, thin);
        const read = Object.assign(reader(page.defaultView, host), { family: documentModel.family, airport: documentModel.airport }), found = RECIPES[module.type](drawn, module, read, ground, inked, usual);
        if (!found) continue;
        const under = ground ? [{ role: 'box', type: 'box', at: read.box(drawn), props: Object.assign({ card: true }, ground, Render.pageLeans(module) ? { lean: true, radius: 0 } : {}, some(module.props, COMES)) }] : [];
        // (this draws the screen anew: what is read of this drawing is read before)
        growFor(found, given, contexts.also || [], function (context) { const its = draw(context); return its && RECIPES[module.type](its, module, read, ground, inked, usual); });
        return under.concat(found).map(function (piece) {
          const layout = piece.layout || placeOf(piece.at, canvas, piece.type), out = { role: piece.role, type: piece.type, props: JSON.parse(JSON.stringify(piece.props)), layout: layout };
          // (the card beside it was taken apart before: two alike stay of one size,
          // and letters are made to fit in steps of 8 in a hundred)
          const twin = ['value', 'bare'].indexOf(out.props.only) !== -1 && documentModel.modules.find(function (part) {
            const its = part.props || {};
            return part.id !== id && its.only === out.props.only && Math.abs(part.layout.w - layout.w) < 0.05 && Math.abs(part.layout.h - layout.h) < 0.05 && Math.abs(its.size / out.props.size - 1) < 0.09;
          });
          if (twin) out.props.size = twin.props.size;
          if (out.props.keepSafe !== false && (layout.x < EDGE || layout.y < EDGE || layout.x + layout.w > 100 - EDGE || layout.y + layout.h > 100 - EDGE)) out.props.keepSafe = false;
          return out;
        });
      }
      return null;
    } finally { host.remove(); }
  }

  // ── The design with the part taken apart ────────────────────────────────
  const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  // what a look has other than the usual one
  const AS_ALWAYS = { showDate: true, showCounters: true, tabSide: 'right', halves: 'fits', weight: 700 };
  function difference(usual, look) {
    const out = {}, props = {};
    if (!same(usual.layout, look.layout)) out.layout = look.layout;
    Object.keys(look.props).forEach(function (key) { if (!same(usual.props[key], look.props[key])) props[key] = look.props[key]; });
    ['fillFrom', 'behind', 'frame'].forEach(function (key) { if (usual.props[key] !== undefined && look.props[key] === undefined) props[key] = 'none'; });
    // (of a header: what the usual look says and this one does not is as always here)
    if (usual.type === 'airline-brand' || usual.type === 'head-piece') Object.keys(AS_ALWAYS).forEach(function (key) { if (usual.props[key] !== undefined && look.props[key] === undefined) props[key] = AS_ALWAYS[key]; });
    if (Object.keys(props).length) out.props = props;
    return Object.keys(out).length ? out : null;
  }
  /** The pieces of a part, and what each look of the screen has of its own.
   *  contextsOf(scene): what that look is drawn with.
   *  null: there is nothing to take apart. */
  function plan(documentModel, id, contextsOf, page) {
    const module = documentModel.modules.find(function (part) { return part.id === id; }), usual = pieces(documentModel, id, 'default', contextsOf('default'), page);
    if (!module || !usual) return null;
    const all = usual.map(function (piece) { return Object.assign({ enabled: module.enabled !== false }, piece); }), looks = {};
    (documentModel.scenes || []).forEach(function (scene) {
      const its = scene.overrides && scene.overrides[id];
      if (!its) return;
      const mine = looks[scene.id] = {}, off = its.enabled === false, now = off ? null : pieces(documentModel, id, scene.id, contextsOf(scene.id), page, usual);
      if (off) { usual.forEach(function (piece) { mine[piece.role] = { enabled: false }; }); return; }
      if (!now) { if (its.enabled === true) usual.forEach(function (piece) { mine[piece.role] = { enabled: true }; }); return; }
      now.forEach(function (piece, index) {
        const there = all.find(function (one) { return one.role === piece.role; });
        if (there && there.type === piece.type) {
          const other = difference(there, piece);
          if (other || there.enabled === false) mine[piece.role] = Object.assign(there.enabled === false ? { enabled: true } : {}, other);
          return;
        }
        // a thing that only this look has: there, and away in the usual one
        const before = now.slice(0, index).reverse().find(function (one) { return all.some(function (other) { return other.role === one.role; }); });
        all.splice(before ? all.findIndex(function (one) { return one.role === before.role; }) + 1 : 0, 0, Object.assign({ enabled: false }, piece));
        mine[piece.role] = { enabled: true };
      });
      all.forEach(function (piece) { if (piece.enabled !== false && !now.some(function (one) { return one.role === piece.role; })) mine[piece.role] = { enabled: false }; });
    });
    return all.length > 1 ? { pieces: all, looks: looks } : null;
  }

  // the name a piece has in the design: that of the part, and what it is of it
  function idOf(id, role, taken) {
    const base = String(id).slice(0, 48) + '__' + role;
    let name = base, number = 2;
    while (taken.indexOf(name) !== -1) { name = base + number; number += 1; }
    return name;
  }
  /** The part with this id gives its place to its pieces, in every look.
   *  Gives the ids of the pieces, by what they are. */
  function put(documentModel, id, made) {
    const at = documentModel.modules.findIndex(function (part) { return part.id === id; }), old = documentModel.modules[at], ids = {};
    const taken = documentModel.modules.map(function (part) { return part.id; });
    const parts = made.pieces.map(function (piece) {
      // (a list stays the list it was: its titles and its page number go beside it)
      ids[piece.role] = piece.role === 'list' ? id : idOf(id, piece.role, taken);
      return Schema.normalizeModule(Object.assign({ id: ids[piece.role], type: piece.type, enabled: piece.enabled !== false, order: old.order, props: piece.props, layout: piece.layout }, old.section ? { section: old.section } : {}), documentModel.family, old.order);
    });
    const order = documentModel.modules.slice().sort(function (a, b) { return a.order - b.order; });
    order.splice.apply(order, [order.indexOf(old), 1].concat(parts));
    order.forEach(function (part, index) { part.order = index; });
    documentModel.modules.splice.apply(documentModel.modules, [at, 1].concat(parts));
    (documentModel.scenes || []).forEach(function (scene) {
      if (!scene.overrides || !scene.overrides[id]) return;
      delete scene.overrides[id];
      Object.keys(made.looks[scene.id] || {}).forEach(function (role) { scene.overrides[ids[role]] = JSON.parse(JSON.stringify(made.looks[scene.id][role])); });
    });
    return ids;
  }

  return { can: can, plan: plan, put: put, groundOf: groundOf };
});
