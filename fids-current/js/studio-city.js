(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioCity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ═════════════════════════════════════════════════════════════════════════
  // THE PHOTO OF THE CITY A FLIGHT GOES TO (v24308).
  //
  // A gate board with no flight shows its own city, and the weather card of
  // every gate the city of its flight, from the checked pictures under
  // /logos/cities: by day, and after dark where there is one taken after dark.
  // A screen built in the Studio shows the same picture of the same city. The
  // tables and the two functions below are copies of fids-core.js, word for
  // word (tests/studio-logos.test.js holds each equal to its original); only
  // what stands under OUR OWN PART is written here.
  // ═════════════════════════════════════════════════════════════════════════

  // the cities with a picture: 1 for its own, or the code whose picture it has
  var _WX_CITY_PICS = {
    ATL:1,
    YQM:1, YDF:1, YHZ:1, YYT:1, YWK:1, YUL:1, YYZ:1, YOW:1, YYC:1, YHM:1,
    YEG:1, YWG:1, YFC:1, YSJ:1, YQB:1, YVR:1, MCO:1, FLL:1, CUN:1, PUJ:1,
    VRA:1, ORD:1, DEN:1, SFO:1, CLT:1, NYC:1, IAH:1, LAS:1, PHX:1, DTW:1,
    MSP:1, BOS:1, PHL:1, MIA:1, TPA:1, ZRH:1, DUB:1, EDI:1, KEF:1,
    GRU:1, LIR:1, MZT:1, PEK:1, PLS:1, YAA:1, YBG:1, YBL:1, YFB:1, YKA:1,
    YPW:1, YQG:1, YSB:1, YXC:1, YYF:1,
    FRA:1, HKG:1, TPE:1,
    SYD:1, NRT:1, HND:'NRT',
    CAN:1, MBJ:1, POP:1, YAM:1, YAY:1, YCD:1, YCG:1, YGR:1, YKL:1, YLW:1,
    YMM:1, YPR:1, YPX:1, YQQ:1, YQT:1, YQU:1, YQX:1, YQY:1, YTS:1, YVP:1,
    YWL:1, YXE:1, YXJ:1, YXT:1, YXU:1, YXX:1, YYD:1, YYG:1, YYR:1, YYY:1,
    YZG:1, YZT:1, YZV:1, YZZ:1,
    PSP:1, YXY:1,
    JFK:'NYC', LGA:'NYC', EWR:'NYC',
    YTZ:'YYZ'
  };

  // a place that keeps no picture at all
  var _WX_CITY_NONE = { YFI:1 };

  // those with a picture taken after dark
  var _WX_CITY_NIGHT = {
    MCO:1, ZRH:1, YYZ:1, LAS:1, YOW:1, ATL:1,
    NYC:1, MIA:1, DUB:1, EDI:1, SFO:1, BOS:1, PHL:1, ORD:1, DEN:1, CLT:1,
    IAH:1, PHX:1, DTW:1, MSP:1, TPA:1, YVR:1, YUL:1, YYC:1, CUN:1, PUJ:1,
    VRA:1, FLL:1, KEF:1,
    JFK:'NYC', LGA:'NYC', EWR:'NYC', YTZ:'YYZ',
    YQM:1,
    YQB:1,
    YEG:1, YHZ:1, YWG:1, YYT:1
  };

  // who took it, where the licence asks for the name: the key is the file. (One
  // of the boards is not here: see NO_NIGHT)
  var _WX_CITY_CREDIT = {
    'CAN': ['Sergei Gussev', 'BY', '2.0'],
    'LAS': ['Christian David', 'BY-SA', '4.0'],
    'MBJ': ['Grahampurse', 'BY-SA', '4.0'],
    'POP': ['Jusunx', 'BY-SA', '4.0'],
    'SYD': ['-wuppertaler', 'BY', '4.0'],
    'YAM': ['Sharon Hahn Darlin', 'BY', '2.0'],
    'YAY': ['Mykola Swarnyk', 'BY-SA', '3.0'],
    'YCD': ['AB87', 'BY', '3.0'],
    'YCG': ['Murray Foubister', 'BY-SA', '2.0'],
    'YDF': ['Paul Gierszewski', 'BY-SA', '3.0'],
    'YEG-night': ['Calgary Reviews', 'BY', '2.0'],
    'YGR': ['Marc-Lautenbacher', 'BY-SA', '4.0'],
    'YHZ-night': ['Keith Pomakis', 'BY-SA', '2.5'],
    'YKL': ['Smidkiff1776', 'BY-SA', '4.0'],
    'YLW': ['Sunny Goel', 'BY', '2.0'],
    'YMM': ['Jason Woodhead', 'BY', '2.0'],
    'YPX': ['Veillg1', 'BY-SA', '4.0'],
    'YQQ': ['Gerry Thomasen', 'BY', '2.0'],
    'YQT': ['P199', 'BY-SA', '3.0'],
    'YQU': ['Rr parker', 'BY-SA', '3.0'],
    'YQX': ['Ryan Hodnett', 'BY-SA', '4.0'],
    'YQY': ['Quintin Soloviev', 'BY', '4.0'],
    'YTS': ['Andrew Taylor', 'BY', '2.0'],
    'YVP': ['Belug', 'BY-SA', '4.0'],
    'YWG-night': ['Ethan Sahagun', 'BY', '4.0'],
    'YWL': ['Ian Gade', 'BY', '2.0'],
    'YXC': ['Murray Foubister', 'BY-SA', '2.0'],
    'YXE': ['Robert Linsdell', 'BY', '2.0'],
    'YXJ': ['Jason Woodhead', 'BY', '2.0'],
    'YXT': ['Sam Beebe', 'BY', '2.0'],
    'YXU': ['Gogerr', 'BY', '4.0'],
    'YXX': ['Sam Bald', 'BY', '2.0'],
    'YYD': ['Shawn', 'BY-SA', '2.0'],
    'YYG': ['Quintin Soloviev', 'BY', '4.0'],
    'YYR': ['Shawn', 'BY-SA', '2.0'],
    'YYY': ['Amqui', 'BY-SA', '4.0'],
    'YZG': ['Raphaël Joanisse-Clément', 'BY-SA', '3.0'],
    'YZT': ['sf-dvs', 'BY', '2.0'],
    'YZV': ['Cephas', 'BY-SA', '3.0'],
    'YZZ': ['TracyLeigh', 'BY', '2.0']
  };

  // over a whole screen this one keeps its day picture after dark
  var _GATE_PIC_DAY_ONLY = { YHZ:1 };

  var _wxPicCredit = function (url) {
    var mm = /\/logos\/cities\/([A-Z]{3}(?:-night)?)\.jpg/.exec(String(url || ''));
    var c = mm && _WX_CITY_CREDIT[mm[1]];
    return c ? { who: c[0], lic: c[1], ver: c[2] } : null;
  };
  var _wxNightPicFor = function (iata) {
    var k = String(iata || '').toUpperCase();
    var n = k && _WX_CITY_NIGHT[k];
    return n ? '/logos/cities/' + (n === 1 ? k : n) + '-night.jpg' : '';
  };

  // ═══ OUR OWN PART ════════════════════════════════════════════════════════

  // The picture of St. John's after dark must have the name of who took it
  // beside it, and that name reads as an English sentence to the language guard
  // of the boards: here it needs an approval of its own first
  // (docs/BOARD-LANGUAGES.md). Until then that city keeps its day picture, for
  // no picture is shown without its name.
  const NO_NIGHT = Object.freeze({ YYT: 1 });

  // The picture of a city, as fids-core.js _gateCityPic picks it: '' for one
  // that has none. (A gate board then looks for a photograph on the web; a
  // screen of the Studio shows nothing there.)
  function photoOf(iata, night) {
    const code = String(iata || '').toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(_WX_CITY_PICS, code) || Object.prototype.hasOwnProperty.call(_WX_CITY_NONE, code)) return '';
    const dark = night && !_GATE_PIC_DAY_ONLY[code] && !NO_NIGHT[code] ? _wxNightPicFor(code) : '';
    const own = _WX_CITY_PICS[code];
    return dark || '/logos/cities/' + (own === 1 ? code : own) + '.jpg';
  }

  return {
    photoOf,
    creditOf: _wxPicCredit,
    // (v24322: nor is it offered among the pictures, for the same reason)
    isOffered: function (src) { const its = /^\/logos\/cities\/([A-Z]{3})-night\./.exec(String(src || '')); return !(its && NO_NIGHT[its[1]]); },
    codes: Object.freeze(Object.keys(_WX_CITY_PICS))
  };
});
