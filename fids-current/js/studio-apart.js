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
   * No words in here: the names of the parts are in studio.js.
   */

  const LEAST = 4;           // no part is narrower or lower, in hundredths of the screen
  const EDGE = 2;            // where the parts of a screen stand, unless one may touch the edge
  const DARK = '#0c1b2d', GLASS = '#0c1b2d8c', BAND = '#06101fd6';   // css .mod-surface-solid, -glass; the words on an advert
  const two = function (number) { return Math.round(number * 100) / 100; };

  // ── What a part stands on ───────────────────────────────────────────────
  function groundOf(type, props, canvas) {
    const its = groundUnder(type, props, canvas), frame = Schema.frameOf(type, props);
    // (an advert keeps its line: it is that of its picture)
    if (!frame || !its && !frame.line || type === 'advertisement') return its;
    // (v24325: a line round it is that of the box, and so are its corners. With
    // nothing behind it, a box that is seen through)
    return Object.assign({ fill: '#00000000' }, its, { radius: frame.round === undefined ? its ? its.radius : 0 : frame.round }, frame.line ? { frame: { line: frame.line, colour: frame.colour } } : {});
  }
  function groundUnder(type, props, canvas) {
    const behind = Schema.behindOf(type, props), round = two(600 / (Number(canvas && canvas.width) || 1920));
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
      px: function (node) { return parseFloat(view.getComputedStyle(node).fontSize); },
      weight: function (node) { return Number(view.getComputedStyle(node).fontWeight) || 700; },
      ink: function (node) { return hex(view.getComputedStyle(node).color); },
      edge: function (node) { return parseFloat(view.getComputedStyle(node).borderTopWidth) || 0; },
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

  // ── The recipes ─────────────────────────────────────────────────────────
  const RECIPES = {
    // ground, number, and over it the title, under it the small words, beside it the weather
    'flight-piece': function (drawn, module, read, ground, inked) {
      const piece = drawn.querySelector('.fx-piece');
      if (!piece || piece.getAttribute('data-fact') !== module.props.shows) return null;
      const props = module.props, whole = read.box(drawn), inside = read.inside(piece), was = Schema.pieceOnly(props);
      const its = Object.assign(some(props, ['shows', 'direction', 'here', 'align', 'font', 'uppercase'].concat(COMES)), inked ? { color: read.ink(piece) } : some(props, ['color']));
      const one = function (role, only, node, at, more) {
        return { role: role, type: 'flight-piece', at: Object.assign({ left: inside.left, right: inside.right }, at), props: Object.assign({}, its, { only: only, size: read.size(node, Schema.lettersMost({ only: only })), weight: read.weight(node) }, more) };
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
    // ground, the time, the date
    clock: function (drawn, module, read, ground, inked) {
      const time = drawn.querySelector('.fx-clockblock b'), date = drawn.querySelector('.fx-clockblock small');
      if (!time && !date) return null;
      const props = module.props, whole = read.box(drawn), inside = read.inside(drawn), ink = inked ? { color: read.ink(time || date) } : some(props, ['color']);
      const one = function (role, node, above, below, more) {
        return { role: role, type: 'clock', at: Object.assign({ left: inside.left, right: inside.right }, round(read.box(node), above, below)), props: Object.assign({}, some(props, ['clock24', 'font', 'lineUp'].concat(COMES)), ink, { size: read.size(node, Schema.lettersMost()) }, more) };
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
      return [{ role: 'words', type: 'text', at: inside, props: props }];
    },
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

  // ── What can be taken apart ─────────────────────────────────────────────
  // By the part alone, for its button: nothing is drawn for this. (node: the part
  // as the editor shows it, for the small words that come with some flights)
  function can(module, family, node) {
    const props = module && module.props || {}, type = module && module.type;
    if (!module) return false;
    const ground = type !== 'box' && type !== 'logo' && !!groundOf(type, props);
    if (type === 'airline-brand') return props.bare !== true;
    if (type === 'text' || type === 'head-piece') return ground;
    if (family === 'checkin') return false;
    if (type === 'clock') return ground || props.showTime !== false && props.showDate !== false;
    if (type === 'advertisement') return !props.adTimes && !!(props.headline || props.body) && Render.adPictures(props).length > 0;
    if (type !== 'flight-piece' || props.shows === 'logo' || Schema.GATE_FACTS.indexOf(props.shows) !== -1) return false;
    return ground || !Schema.pieceOnly(props) && (Render.pieceLabelled(props) || props.shows === 'weather' || !!(node && node.querySelector('.fx-piece-sub')));
  }

  // where it stands, in hundredths of the screen: a thing that is lower than a
  // part can be grows round its middle, so that nothing in it moves
  function placeOf(at, canvas) {
    const line = function (from, to, all) {
      let start = from / all * 100, size = (to - from) / all * 100;
      if (size < LEAST) { start -= (LEAST - size) / 2; size = LEAST; }
      size = Math.min(100, size);
      return [two(Math.min(100 - size, Math.max(0, start))), two(size)];
    };
    const x = line(at.left, at.right, canvas.width), y = line(at.top, at.bottom, canvas.height);
    return { x: x[0], y: y[0], w: x[1], h: y[1] };
  }

  // THE PIECES OF A PART IN ONE LOOK of the screen, or null where there is
  // nothing to read. contexts: what the screen is drawn with, the first of which
  // the part has something to show in is taken
  // (usual: what the usual look gave. Where the part has a ground there and none
  // in this look, the colour of its letters is written down for both)
  function pieces(documentModel, id, scene, contexts, page, usual) {
    const canvas = documentModel.canvas, module = Render.effectiveModules(documentModel, scene).find(function (part) { return part.id === id; });
    if (!module || !RECIPES[module.type]) return null;
    const ground = groundOf(module.type, module.props, canvas), host = page.createElement('div'), inked = !!ground || !!usual && usual.some(function (piece) { return piece.role === 'box'; });
    host.className = 'display-canvas';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-30000px;top:0;margin:0;max-width:none;aspect-ratio:auto;visibility:hidden;pointer-events:none;width:' + canvas.width + 'px;height:' + canvas.height + 'px';
    host.style.setProperty('--canvas-w', String(canvas.width));
    page.body.appendChild(host);
    try {
      for (const given of contexts) {
        const context = Object.assign({}, given, { scene: scene, editing: false, selectedId: null, marks: null, since: null, measuring: true });
        host.dataset.direction = context.direction;
        host.innerHTML = Render.canvasHTML(documentModel, context);
        const all = Array.prototype.slice.call(host.querySelectorAll('[data-module-id]')), drawn = all.find(function (node) { return node.getAttribute('data-module-id') === id; });
        if (!drawn) continue;
        // (the cards of a flight share the size of their letters: they stay)
        all.forEach(function (node) { if (node !== drawn && node.getAttribute('data-module-type') !== 'flight-piece') node.remove(); });
        Render.fitText(host);
        // (the line of its box is as thick as it was drawn: thinner than staff chose, where the part is low)
        const ring = drawn.querySelector('.cm-line'), thin = ring ? parseFloat(ring.style.borderTopWidth) : 0;
        if (ground && ground.frame && thin) ground.frame.line = Math.min(ground.frame.line, thin);
        const read = reader(page.defaultView, host), found = RECIPES[module.type](drawn, module, read, ground, inked, usual);
        if (!found) continue;
        const under = ground ? [{ role: 'box', type: 'box', at: read.box(drawn), props: Object.assign({ card: true }, ground, some(module.props, COMES)) }] : [];
        return under.concat(found).map(function (piece) {
          const layout = piece.layout || placeOf(piece.at, canvas), out = { role: piece.role, type: piece.type, props: JSON.parse(JSON.stringify(piece.props)), layout: layout };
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
      ids[piece.role] = idOf(id, piece.role, taken);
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
