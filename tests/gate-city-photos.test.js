'use strict';

// v24304 — THE PHOTO BEHIND A GATE WITH NO FLIGHT IS OF ITS CITY.
//
// The empty gate took its photo from a list of Unsplash ids nobody had looked
// at: Halifax was a kitchen, Calgary was Kuala Lumpur, and fifteen airports
// asked for a photo that is no longer there. The city pictures of the weather
// card, checked one by one, now come first, the night one after dark.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current/js/fids-core.js'), 'utf8');

function table(marker) {
  const at = CORE.indexOf(marker);
  assert.ok(at >= 0, marker + ' must still exist');
  return new Function('return ' + CORE.slice(at + marker.length - 1, CORE.indexOf('\n}', at) + 2))();
}
function between(from, to) {
  const at = CORE.indexOf(from);
  assert.ok(at >= 0, from + ' must still exist');
  return CORE.slice(at, CORE.indexOf(to, at) + to.length);
}
const PICS = table('var _WX_CITY_PICS = {'), NIGHT = table('var _WX_CITY_NIGHT = {'), CREDIT = table('var _WX_CITY_CREDIT = {'), UNSPLASH = table('const UNSPLASH_FB = {');

/** _gateCityPic with the real tables, by day or after dark. */
function pick(night) {
  const src = between('var _wxNightPicFor = function', '\n};\n') + between('var _wxCityPic = function', '\n};\n') + between('var _GATE_PIC_DAY_ONLY = {', '\n}\n');
  return new Function('_WX_CITY_PICS', '_WX_CITY_NIGHT', '_WX_CITY_NONE', '_wxNightAt', '_wxCityQuery', '_wxEnc', src + '\nreturn _gateCityPic;')(
    PICS, NIGHT, { YFI: 1 }, () => night, () => '', encodeURIComponent);
}

test('a city with a picture of ours shows it, the night one after dark', () => {
  const day = pick(false), dark = pick(true);
  assert.equal(day('YHZ'), '/logos/cities/YHZ.jpg');
  assert.equal(dark('YYZ'), '/logos/cities/YYZ-night.jpg');
  assert.equal(dark('YHZ'), '/logos/cities/YHZ.jpg', 'its night picture shows a drilling rig, so the day one stays');
  assert.equal(day('yyc'), '/logos/cities/YYC.jpg');
  assert.equal(day('JFK'), '/logos/cities/NYC.jpg', 'an airport of a shared city shows that city');
  assert.equal(dark('YDF'), '/logos/cities/YDF.jpg', 'no night picture: the day one stays');
  for (const none of ['LHR', 'ZZZ', '', null, undefined]) assert.equal(day(none), '', String(none));
});

test('every picture the gate can ask for is a file that ships', () => {
  const day = pick(false), dark = pick(true);
  for (const k of Object.keys(PICS)) for (const url of [day(k), dark(k)]) {
    assert.match(url, /^\/logos\/cities\/[A-Z]{3}(-night)?\.jpg$/, k);
    assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', url)), k + ' asks for ' + url);
  }
  for (const k of Object.keys(CREDIT)) assert.ok(fs.existsSync(path.join(ROOT, 'fids-current/logos/cities', k + '.jpg')), k);
});

test('the Unsplash list holds only cities we keep no picture of', () => {
  for (const k of Object.keys(UNSPLASH)) assert.ok(!PICS[k], k + ' has a picture of its own');
  assert.ok(!CORE.includes('photo-1565538810643-b5bdb714032a'), 'the kitchen is gone');
});

test('the credit of the picture goes with it', () => {
  const at = CORE.indexOf('async function setGateBg('), fn = CORE.slice(at, CORE.indexOf('\n}\n', at));
  assert.match(fn, /if \(ownPic && await tryLoadImage\(bgDiv, ownPic\)\) \{\s*bgDiv\._hasPhoto = true;\s*_gateBgCredit\(bgDiv, _wxPicCredit\(ownPic\)\);\s*return;/);
  assert.ok(fn.indexOf('ownPic && await') < fn.indexOf('getCachedBgUrl(locIata)'), 'ours before a saved one');
});
