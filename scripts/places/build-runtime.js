#!/usr/bin/env node
'use strict';
// THINGS TO SEE AND PLACES TO EAT: THE RUNTIME FILES
//
// The checked list of a city is scripts/places/data/<code>.json: every place with its facts, the
// page each one was read on and the day, the places left out and why. A gate
// (js/hotel-list-card.js, its places part) and the phone app (app.html) read only a few of those
// fields, so the site serves a slim copy made from the checked one:
//
//   fids-current/data/places/<code>.json   the listed places, each with its id, category, name
//                                          (and its official English and French names when it has
//                                          both), address line, telephone, website and season
//
//   node scripts/places/build-runtime.js            writes the slim files
//   node scripts/places/build-runtime.js --check    writes nothing; exit 1 when one differs
//
// Edit the checked file, never the slim one, then run this. tests/place-list-cards.test.js holds
// the two to agree.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SRC_DIR = path.join(__dirname, 'data');
const OUT_DIR = path.join(ROOT, 'fids-current', 'data', 'places');
const CARD = require(path.join(ROOT, 'fids-current', 'js', 'hotel-list-card.js'));
// The cities: the one list, HotelListCard.PLACES (the gate and the phone app read the same one).
const CITIES = CARD.PLACES.map((c) => String(c).toLowerCase());

// What a checked file may not be: a listed place with a fact that is not verified, has no page or
// no day, or a season without its days.
function problems(doc) {
  const out = [];
  const at = 'scripts/places/data/' + String(doc.iata).toLowerCase() + '.json ';
  for (const p of doc.places || []) {
    if (!Object.prototype.hasOwnProperty.call(CARD.PLACE_HEAD, p.area)) out.push(at + p.id + ': category ' + p.area);
    if (p.listed === false) { if (!p.not_listed_reason) out.push(at + p.id + ': held back, with no reason'); continue; }
    for (const f of ['name', 'street', 'phone', 'status'].concat(p.names ? ['name_fr'] : [])) {
      const v = p.verified && p.verified[f];
      if (!v || v.verified !== true || !/^https?:\/\//.test(v.source || '') || !/^\d{4}-\d{2}-\d{2}$/.test(v.checked || '')) out.push(at + p.id + ': ' + f + ' is not verified with its page and its day');
    }
    const s = p.season || {};
    if (s.year_round !== true && !(Array.isArray(s.open) && s.open.length && Number(s.year) > 2000)) out.push(at + p.id + ': a season needs its days and their year');
  }
  return out;
}

// One place, with only what the cards and the app read.
function slimPlace(p) {
  const out = { id: p.id, area: p.area, name: p.name };
  if (p.names) out.names = { en: p.names.en, fr: p.names.fr };
  out.address = { display: p.address.display };
  out.phone = p.phone;
  if (p.website) out.website = p.website;
  out.season = p.season.year_round === true ? { year_round: true }
    : { year_round: false, open: p.season.open.map((r) => ({ from: r.from, to: r.to })) };
  return out;
}
function slim(doc) {
  return {
    schema: doc.schema,
    iata: doc.iata,
    built: doc.built,
    made_from: 'scripts/places/data/' + String(doc.iata).toLowerCase() + '.json (scripts/places/build-runtime.js)',
    places: (doc.places || []).filter((p) => p.listed !== false).map(slimPlace)
  };
}
// The text of the file: one place a line, so a change reads as a change of that place.
function render(doc) {
  const s = slim(doc);
  const head = JSON.stringify(Object.assign({}, s, { places: [] }));
  return head.slice(0, -'[]}'.length) + '[\n' + s.places.map((p) => JSON.stringify(p)).join(',\n') + '\n]}\n';
}

function main(argv) {
  const check = argv.includes('--check');
  let bad = 0;
  for (const code of CITIES) {
    const doc = JSON.parse(fs.readFileSync(path.join(SRC_DIR, code + '.json'), 'utf8'));
    const wrong = problems(doc);
    wrong.forEach((w) => console.error(w));
    if (wrong.length) { bad++; continue; }
    const text = render(doc), out = path.join(OUT_DIR, code + '.json');
    const now = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
    if (check) {
      if (now !== text) { bad++; console.error(path.relative(ROOT, out) + ' differs: run node scripts/places/build-runtime.js'); }
      continue;
    }
    if (now !== text) { fs.mkdirSync(OUT_DIR, { recursive: true }); fs.writeFileSync(out, text); }
    console.log(path.relative(ROOT, out) + '  ' + Buffer.byteLength(text) + ' bytes');
  }
  return bad ? 1 : 0;
}

module.exports = { CITIES, problems, slim, slimPlace, render };

if (require.main === module) process.exit(main(process.argv.slice(2)));
