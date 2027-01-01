(function (root, factory) {
  const flight = root && root.OrionStudioFlight || (typeof require === 'function' ? require('./studio-flight.js') : null);
  const api = factory(flight);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioAircraft = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Flight) {
  'use strict';

  // ═════════════════════════════════════════════════════════════════════════
  // THE AEROPLANE OF A FLIGHT (v24310): its name, its picture from the side,
  // and which arrival brings it.
  //
  // A gate board names the aeroplane of its flight and draws it in the paint
  // of its airline. A screen built from pieces beside it says and shows the
  // same: the names, the folders and the rules below are those of
  // fids-core.js, word for word (tests/studio-steps.test.js holds each equal
  // to its original, and the list of pictures to the files there are). What
  // stands under OUR OWN PART is written here.
  // ═════════════════════════════════════════════════════════════════════════

  function aircraftCodeToIata(raw) { return Flight ? Flight.aircraftCode(raw) : ''; }

  // the name of a type, by its code
  const IATA_AIRCRAFT = Object.freeze({
    '146': 'BAe 146', '170': 'Embraer E170', '175': 'Embraer E175', '190': 'Embraer E190', '195': 'Embraer E195', '221': 'Airbus A220-100', '223': 'Airbus A220-300',
    '290': 'Embraer E190-E2', '295': 'Embraer E195-E2', '297': 'Embraer E175-E2', '318': 'Airbus A318', '319': 'Airbus A319', '320': 'Airbus A320', '321': 'Airbus A321',
    '330': 'Airbus A330', '332': 'Airbus A330-200', '333': 'Airbus A330-300', '338': 'Airbus A330-800neo', '339': 'Airbus A330-900neo', '342': 'Airbus A340-200',
    '343': 'Airbus A340-300', '345': 'Airbus A340-500', '346': 'Airbus A340-600', '350': 'Airbus A350', '351': 'Airbus A350-1000', '359': 'Airbus A350-900',
    '380': 'Airbus A380', '388': 'Airbus A380-800', '717': 'Boeing 717-200', '730': 'Boeing 737', '732': 'Boeing 737-200', '733': 'Boeing 737-300', '734': 'Boeing 737-400',
    '735': 'Boeing 737-500', '736': 'Boeing 737-600', '737': 'Boeing 737 MAX 8', '738': 'Boeing 737-800', '739': 'Boeing 737-900', '744': 'Boeing 747-400',
    '748': 'Boeing 747-8', '752': 'Boeing 757-200', '753': 'Boeing 757-300', '762': 'Boeing 767-200', '763': 'Boeing 767-300', '764': 'Boeing 767-400',
    '772': 'Boeing 777-200', '773': 'Boeing 777-300', '777': 'Boeing 777', '778': 'Boeing 777-200', '779': 'Boeing 777-300', '781': 'Boeing 787-10', '787': 'Boeing 787',
    '788': 'Boeing 787-8', '789': 'Boeing 787-9', '32N': 'Airbus A320neo', '21N': 'Airbus A321neo', '32A': 'Airbus A320', '32B': 'Airbus A321', '32D': 'Airbus A319',
    '32Q': 'Airbus A321neo', '32R': 'Airbus A321neo', '31N': 'Airbus A319neo', '32S': 'Airbus A320', AT4: 'ATR 42', AT5: 'ATR 42-500', '73G': 'Boeing 737-700',
    '73H': 'Boeing 737-800', '73J': 'Boeing 737-900ER', '7M7': 'Boeing 737 MAX 7', '7M8': 'Boeing 737 MAX 8', '7M9': 'Boeing 737 MAX 9', '77W': 'Boeing 777-300ER',
    '77L': 'Boeing 777-200LR', M80: 'McDonnell Douglas MD-80', M81: 'McDonnell Douglas MD-81', M82: 'McDonnell Douglas MD-82', M83: 'McDonnell Douglas MD-83',
    M87: 'McDonnell Douglas MD-87', M88: 'McDonnell Douglas MD-88', M11: 'McDonnell Douglas MD-11', DC9: 'McDonnell Douglas DC-9', D9S: 'McDonnell Douglas DC-9',
    D93: 'McDonnell Douglas DC-9-30', D95: 'McDonnell Douglas DC-9-50', '78J': 'Boeing 787-10', AT7: 'ATR 72-600', CR9: 'Canadair CRJ-900', CR7: 'Canadair CRJ-700',
    CR2: 'Canadair CRJ-200', CR5: 'Canadair CRJ-550', CRJ: 'Canadair CRJ', CRK: 'Canadair CRJ-1000', 'CRJ-900': 'Canadair CRJ-900', CRJ900: 'Canadair CRJ-900',
    'CRJ-700': 'Canadair CRJ-700', CRJ700: 'Canadair CRJ-700', 'CRJ-550': 'Canadair CRJ-550', CRJ550: 'Canadair CRJ-550', 'CRJ-1000': 'Canadair CRJ-1000',
    CRJ1000: 'Canadair CRJ-1000', 'CRJ-200': 'Canadair CRJ-200', CRJ200: 'Canadair CRJ-200', DH4: 'De Havilland Dash 8-400', DH3: 'De Havilland Dash 8-300', DH8: 'Dash 8',
    DH8C: 'De Havilland Dash 8-300', DH8D: 'De Havilland Dash 8-400', DH8A: 'De Havilland Dash 8-100', DH8B: 'De Havilland Dash 8-200', DHC: 'De Havilland Dash 8',
    DH1: 'De Havilland Dash 8-100', DHT: 'DHC-6 Twin Otter', DH2: 'De Havilland Dash 8-200', DHC3: 'De Havilland Dash 8-300', E75: 'Embraer E175', E7W: 'Embraer E175',
    E90: 'Embraer E190', E95: 'Embraer E195', E70: 'Embraer E170', E4W: 'Embraer E190-E2', E190: 'Embraer E190', E195: 'Embraer E195', E175: 'Embraer E175',
    E170: 'Embraer E170', E29: 'Embraer E195-E2', E2X: 'Embraer E190-E2', E27: 'Embraer E175-E2', ERD: 'Embraer ERJ-145', ER4: 'Embraer ERJ-145', ER3: 'Embraer ERJ-135',
    BCS: 'Airbus A220', CS3: 'Airbus A220-300', CS1: 'Airbus A220-100', '73W': 'Boeing 737-700', '73K': 'Boeing 737-800', '73E': 'Boeing 737-500', '73C': 'Boeing 737-300',
    BEH: 'Beechcraft 1900', BEK: 'Beechcraft King Air', SF3: 'Saab 340', '73S': 'Boeing 737', E45: 'Embraer EMB 145', '74H': 'Boeing 747-400', '74N': 'Boeing 747-400',
    '74Y': 'Boeing 747-400', '75W': 'Boeing 757-200', '76W': 'Boeing 767-300ER', '76Y': 'Boeing 767-300', '77X': 'Boeing 777X'
  });
  function gateAircraftShortname(s) {
    if (!s) return '';
    var t = String(s).trim();
    var dashM = t.match(/(?:dash[\s-]*8|dhc[\s-]*8)[\s-]*(?:Q[\s-]*)?(\d{3})/i);
    if (dashM) return 'De Havilland Dash 8-' + dashM[1];
    var crjM = t.match(/(?:CRJ|(?:Canadair|Bombardier)\s+(?:Regional\s+Jet|RJ))[\s-]*(\d{3,4})/i);
    if (crjM) return 'Canadair CRJ' + crjM[1];
    t = t.replace(/^(?:Bombardier\s+(?=CRJ|Regional\s+Jet)|Mitsubishi\s+(?=CRJ))/i, 'Canadair ');
    return t;
  }
  function formatAircraft(raw) {
    if (!raw) return '';
    const s = raw.trim();
    const upper = s.toUpperCase();
    if (IATA_AIRCRAFT[upper]) return IATA_AIRCRAFT[upper];
    const noHyphen = upper.replace(/-/g, '');
    if (noHyphen !== upper && IATA_AIRCRAFT[noHyphen]) return IATA_AIRCRAFT[noHyphen];
    if (/^[A-Z0-9]{4,5}$/.test(upper) && typeof aircraftCodeToIata === 'function') {
      const viaIcao = aircraftCodeToIata(upper);
      if (viaIcao && viaIcao !== upper && IATA_AIRCRAFT[viaIcao]) return IATA_AIRCRAFT[viaIcao];
    }
    const crjM = upper.match(/(?:CRJ|(?:CANADAIR|BOMBARDIER)\s+(?:REGIONAL\s+JET|RJ))[\s-]*(\d{3,4})(?![0-9A-Z])/);
    if (crjM && IATA_AIRCRAFT['CRJ-' + crjM[1]]) return IATA_AIRCRAFT['CRJ-' + crjM[1]];
    const stripped = upper.replace(/^(BOEING|AIRBUS|EMBRAER|BOMBARDIER|ATR|DASH|DE HAVILLAND CANADA|DE HAVILLAND)\s*/i, '').trim();
    if (IATA_AIRCRAFT[stripped]) return IATA_AIRCRAFT[stripped];
    const strippedNoH = stripped.replace(/-/g, '');
    if (strippedNoH !== stripped && IATA_AIRCRAFT[strippedNoH]) return IATA_AIRCRAFT[strippedNoH];
    const codeOnly = stripped.replace(/\s+\w+$/,'').replace(/-/g,'');
    if (codeOnly !== strippedNoH && IATA_AIRCRAFT[codeOnly]) return IATA_AIRCRAFT[codeOnly];
    if (/^A\d/.test(stripped) && IATA_AIRCRAFT[stripped.slice(1)]) return IATA_AIRCRAFT[stripped.slice(1)];
    if (/^E\d/.test(stripped)) {
      var eStripped = stripped.slice(1);
      if (IATA_AIRCRAFT[eStripped]) return IATA_AIRCRAFT[eStripped];
      if (eStripped.length >= 3 && IATA_AIRCRAFT['E' + eStripped.slice(0,2)]) return IATA_AIRCRAFT['E' + eStripped.slice(0,2)];
    }
    const maxMatch = stripped.match(/^737[\s-]*MAX[\s-]*(7|8|9|10)\b/i);
    if (maxMatch) return IATA_AIRCRAFT['7M' + maxMatch[1]] || ('Boeing 737 MAX ' + maxMatch[1]);
    const numMatch = stripped.match(/^(\d{3})/);
    if (numMatch) {
      const dashMatch = stripped.match(/^(\d{2,3})-(\d{1,3})/);
      if (dashMatch) {
        var composite = dashMatch[1].slice(0,2) + dashMatch[2].charAt(0);
        if (composite === numMatch[1]) {
          if (/^737-7/.test(stripped)) return IATA_AIRCRAFT['73G'] || 'Boeing 737-700';
        } else if (IATA_AIRCRAFT[composite]) return IATA_AIRCRAFT[composite];
      } else if (IATA_AIRCRAFT[numMatch[1]]) return IATA_AIRCRAFT[numMatch[1]];
    }
    if (/DASH[\s-]*8[\s-]*(Q?400|402)|DHC[\s-]*8[\s-]*(400|402|Q400)/i.test(upper)) return 'De Havilland Dash 8-400';
    if (/DASH[\s-]*8[\s-]*(Q?300|311)|DHC[\s-]*8[\s-]*(300|311|Q300)/i.test(upper)) return 'De Havilland Dash 8-300';
    if (/DASH[\s-]*8[\s-]*(Q?200)|DHC[\s-]*8[\s-]*(200|Q200)/i.test(upper)) return 'De Havilland Dash 8-200';
    if (/DASH[\s-]*8[\s-]*(Q?100)|DHC[\s-]*8[\s-]*(100|Q100)/i.test(upper)) return 'De Havilland Dash 8-100';
    if (/DASH[\s-]*8|Q400|DHC[\s-]*8/i.test(upper)) return 'De Havilland Dash 8-400';
    if (/DHC[\s-]*3/i.test(upper)) return 'De Havilland Dash 8-300';
    let out = s;
    out = out.replace(/^airbus\s*/i, 'Airbus ').replace(/^boeing\s*/i, 'Boeing ');
    if (/^7[0-9]7-\d/.test(out)) out = 'Boeing ' + out;
    out = out.replace(/^embraer\s*/i, 'Embraer ').replace(/^bombardier\s*/i, 'Bombardier ');
    out = out.replace(/([a-z])(\d)/g, '$1 $2');
    out = out.replace(/A319-1\d{2}$/i, 'A319').replace(/A320-2\d{2}$/i, 'A320').replace(/A321-2\d{2}$/i, 'A321');
    if (/^[a-z]/.test(out)) out = out.charAt(0).toUpperCase() + out.slice(1);
    out = out.replace(/^(?:Bombardier\s+(?=CRJ|Regional\s+Jet)|Mitsubishi\s+(?=CRJ))/i, 'Canadair ');
    return out;
  }

  // who flies a flight of Air Canada or of WestJet, by its number and its type
  // (the bands of the boards, from and to: the test asks every number of both)
  const _AC_OP_BANDS = { RV: [1600, 2099], PB: [7600, 7699], ACEX: [7700, 7799], QK: [7800, 8999] };
  function acOperatorBand(fn) {
    const n = Number(fn);
    return Object.keys(_AC_OP_BANDS).find(function (op) { return n >= _AC_OP_BANDS[op][0] && n <= _AC_OP_BANDS[op][1]; }) || null;
  }
  const _OP_JAZZ_ONLY_TYPE = /\b(CRJ|CR[279]|E75|E7W|E175|E-?175|ERJ.?175|EMBRAER.?175)\b/;
  const _OP_WS_DASH8 = /DH8|DH4|DHC[- ]?8|Q[ -]?400|DASH[ -]?8/;
  // the airlines whose aeroplanes are one fleet, one door, one operator
  const _GATE_AC_EXPRESS_OPS = { QK: 1, PB: 1, ACEX: 1 };
  function _gateFamily(code) {
    var F = { QK: 'AC', RV: 'AC', ZX: 'AC', AC: 'AC', WR: 'WS', WS: 'WS',
              PD: 'PD', P3: 'PD', PB: 'PB', SP: 'PB', TS: 'TS', F8: 'F8' };
    var c = String(code || '').toUpperCase();
    return F[c] || c;
  }
  function _gateAcFamily(s) {
    var u = String(s || '').toUpperCase();
    if (!u) return '';
    try {
      if (typeof aircraftCodeToIata === 'function') {
        var code = String(aircraftCodeToIata(s) || '').toUpperCase();
        if (/^[A-Z0-9]{3}$/.test(code)) return code;
      }
    } catch (e) {}
    var m = u.match(/\b(7[0-9]7|7[0-9]8|7[0-9]9|7M[0-9]|3[0-9][0-9]|32[NQ]|2[0-9][0-9]|CR[0-9JK]|DH[0-9C]|E[0-9]{2}|AT[0-9R])\b/);
    if (m) return m[1];
    if (/717/.test(u)) return '717';
    if (/787|78[0-9X]/.test(u)) return '787';
    if (/777|77[0-9WLX]/.test(u)) return '777';
    if (/767|76[0-9]/.test(u)) return '767';
    if (/A?330|33[0-9]/.test(u)) return '330';
    if (/A?321|32[1N]/.test(u)) return '321';
    if (/A?320/.test(u)) return '320';
    if (/A?319/.test(u)) return '319';
    return u.replace(/[^A-Z0-9]/g, '').slice(0, 4);
  }
  function _gateRefNorm(g) {
    var s = String(g == null ? '' : g).toUpperCase().trim().replace(/^GATE\s*/, '').replace(/[\s\-_.]/g, '');
    return s.replace(/(^|[A-Z])0+(\d)/g, '$1$2');
  }
  function _gateOpClash(a, b) {
    if (!a || !b || a === b) return false;
    if (_GATE_AC_EXPRESS_OPS[a] && _GATE_AC_EXPRESS_OPS[b]) return a !== 'ACEX' && b !== 'ACEX';
    return true;
  }

  // the airlines whose aeroplanes are drawn, the other codes of some of them,
  // and the codes that mean one and the same aeroplane
  const LIVERY_FOLDERS = Object.freeze({
    AC: 1, WS: 1, TS: 1, PD: 1, F8: 1, PB: 1, AA: 1, UA: 1, DL: 1, AS: 1, B6: 1, WN: 1, HA: 1, F9: 1, XP: 1, '3H': 1, '5T': 1, AF: 1, KL: 1, DM: 1, YN: 1
  });
  const LIVERY_FOLDER_ALIAS = Object.freeze({ AFR: 'AF', KLM: 'KL', WA: 'KL', KLC: 'KL', DWI: 'DM', CRQ: 'YN' });
  const FAMILY_SIBLINGS = Object.freeze({
    '733': ['73C'], '738': ['73H'], '739': ['73J'], '777': ['77W','772','773'], '73H': ['738'], '73J': ['739'], '73C': ['733'], '77L': ['772']
  });
  function _rougeLiveryEq(eq) {
    var e = String(eq || '');
    var base = (typeof aircraftCodeToIata === 'function') ? (aircraftCodeToIata(e) || e) : e;
    if (/^7M[789]$/.test(base) || /^73[0-9HGJW]$/.test(base) || /737|7M[789]|MAX/i.test(e)) return '7M8r';
    return /^(319|320|321)$/.test(base) ? (base + 'r') : e;
  }
  const PICTURE_VERSION = '?v=210';

  // ═══ OUR OWN PART ════════════════════════════════════════════════════════

  // THE PICTURES THERE ARE, by airline (aircraft/<airline>/<type>.png; the r is
  // the paint of Rouge). A gate board asks for a picture and takes the next one
  // when it does not come, down to a white aeroplane of that type; here one is
  // drawn only when it is the right one, and the name stands alone without it.
  const PICTURES = Object.freeze({
    AC: '221 223 319 319r 320 320r 321 321r 32Q 332 333 737 737r 738 73H 73Hr 772 773 77L 77W 788 789 7M8 7M8r BEE BEH CR7 CR9 DH4 E75 E7W',
    WS: '737 738 73G 73H 73W 789 7M8 DH4', TS: '321 32Q 332 333', PD: '195 295 DH4 E95', F8: '738 7M8', PB: 'DH1 DH2 DH3 DH4',
    AA: '319 320 321 32B 32D 32Q 737 738 73H 752 772 773 777 77L 77W 788 789 7M8 CAN CR2 CR7 CR9 E70 E75 E7W ER4 RJ1',
    UA: '319 320 32Q 737 738 739 73H 752 753 763 764 772 777 77L 77W 788 789 7M8 7M9 CR7 CRJ E75 E7W',
    DL: '221 223 319 320 321 32B 32Q 332 339 359 717 738 739 752 753 763 764 CR5 CR7 CR9 E70 E75', AS: '737 738 739 73H 73J 73W 789 7M9 E75', B6: '223 320 321 32A 32Q',
    WN: '737 738 73W 7M8', HA: '32Q 332 717 789', F9: '319 32A 32B 32N', XP: '738 73G', '3H': '732 733 738 BEK DH1 DH3 DHT', '5T': '733 734 73C 73P AT7 ATR',
    AF: '223 318 319 320 321 332 359 772 77W 789 E70 E90', KL: '295 32Q 332 333 359 737 739 73H 772 77W 789 78J E75 E90', DM: '7M8', YN: 'DH1 DH3'
  });

  function numberOf(f) {
    const found = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])(\d{1,4})/.exec(String(f && f.flight || '').replace(/\s+/g, '').toUpperCase());
    return found ? parseInt(found[1], 10) : NaN;
  }
  // The operator, as far as a number and a type tell it (the last two steps of
  // the ladder of the boards, fids-core.js fidsResolveOperator); '' where they
  // do not. A gate board knows it better at times, from sources a Studio screen
  // does not ask.
  function operatorOf(f, type) {
    const airline = String(f && f.airline || '').toUpperCase(), number = numberOf(f);
    const said = String(type || f && f._feedAcCode || '').toUpperCase(), code = aircraftCodeToIata(said);
    if (airline === 'AC') return _OP_JAZZ_ONLY_TYPE.test(said) || /^(CR[279J]|E75|E7W)$/.test(code) ? 'QK' : acOperatorBand(number) || '';
    if (airline === 'WS') return _OP_WS_DASH8.test(said) || code === 'DH4' || number >= 3000 && number <= 3999 ? 'WR' : '';
    return airline;
  }

  // THE TYPE THAT IS SHOWN. The corrections a gate board makes to the type of a
  // feed (fids-core.js, "PAL flies the Dash 8-400 only" and the lines after
  // it): an aeroplane this airline does not have is one the feed got wrong. It
  // is put right where the airline has one it can be, and not shown at all
  // where it has several.
  function typeShown(f, type, operator) {
    const airline = String(f.airline || '').toUpperCase(), raw = String(type || '').trim(), said = (raw + ' ' + aircraftCodeToIata(raw) + ' ' + formatAircraft(raw)).toUpperCase();
    if (!raw) return '';
    if ((operator === 'PB' || operator === 'WR') && !/DH8|DH4|DHC|DASH|Q400/.test(said)) return 'DH4';
    if ((airline === 'PD' || operator === 'PD') && !/DH8|DH4|DHC|DASH|Q400|E19|195|E29|290|EMBRAER/.test(said)) return '';
    if ((operator === 'QK' || operator === 'ACEX') && !/CRJ|\bCR[0-9]\b|DASH|DH[0-9]|DHC|Q400|\bE1[79]0\b|\bE175\b|\bE75\b|EMBRAER/.test(said)) return '';
    if (airline === 'AC' && /73[38H]|737/.test(said) && !/MAX|7M8|7M9/.test(said)) return '7M8';
    if (airline === 'F8' && !/7M8|38M|MAX/.test(said)) return '';
    if (airline === 'TS' && /^(319|320|321|32N|32A|32B|32S)$/.test(aircraftCodeToIata(raw))) return '32Q';
    return raw;
  }

  // the picture of a type in the paint of its airline, '' where there is none
  function pictureOf(f, type, operator) {
    const airline = String(f.airline || '').toUpperCase(), code = aircraftCodeToIata(type);
    const painted = operator === 'PB' ? 'PB' : operator === 'RV' || operator === 'QK' ? 'AC' : airline;
    const folder = Object.prototype.hasOwnProperty.call(LIVERY_FOLDER_ALIAS, painted) ? LIVERY_FOLDER_ALIAS[painted] : painted;
    if (!code || !Object.prototype.hasOwnProperty.call(PICTURES, folder) || !LIVERY_FOLDERS[folder]) return '';
    // a Dash 8 under a number of Air Canada is flown by Jazz or by PAL, each in
    // its own paint: which of the two is not known here
    if (folder === 'AC' && operator !== 'QK' && /^DH/.test(code)) return '';
    const there = PICTURES[folder].split(' '), wanted = operator === 'RV' ? _rougeLiveryEq(code) : code;
    const found = [wanted].concat(FAMILY_SIBLINGS[wanted] || []).find(function (one) { return there.indexOf(one) !== -1; });
    return found ? '/aircraft/' + folder + '/' + found + '.png' + PICTURE_VERSION : '';
  }

  // The aeroplane of a flight: { name, picture }, each '' where it is not known.
  // f is a row as the boards name its fields; type the one that is known for it
  // (js/studio-flight.js typeOf).
  function aircraftOf(f, type) {
    const none = { name: '', picture: '' };
    if (!f || !type) return none;
    const operator = operatorOf(f, type), shown = typeShown(f, type, operator);
    if (!shown) return none;
    const code = aircraftCodeToIata(shown);
    const name = gateAircraftShortname(formatAircraft(shown) || '');
    // (a code no table names is no name)
    if (!/\s/.test(name)) return none;
    return { name: name, picture: code ? pictureOf(f, shown, operator) : '' };
  }

  // WHICH ARRIVAL BRINGS THE AEROPLANE OF A FLIGHT, null where the two lists do
  // not say it for sure. A gate board has more to go by (the registration, the
  // map, which of two doors a flight uses, fids-core.js _gateInboundForDeparture)
  // and shows one more often; what is shown here, it shows too: the last
  // aeroplane of the same airline to come to this gate, a few hours before the
  // departure, that no other flight could have taken in between, or the same
  // flight number, which goes on.
  const LOOK_BACK_MS = 5 * 3600000;
  function inboundFor(f, arrivals, departures) {
    const dep = Number(f && f._sortTs) || 0, gate = f && f.gate && f.gate !== '—' ? _gateRefNorm(f.gate) : '';
    if (!dep || !gate || !Flight) return null;
    const family = _gateFamily(f.airline), known = function (row) { return row && row._sortTs && !/cancel|divert/i.test(row.status || ''); };
    const at = function (row) { return row.gate && row.gate !== '—' ? _gateRefNorm(row.gate) : ''; };
    const before = (arrivals || []).filter(function (a) { return known(a) && a._sortTs < dep && dep - a._sortTs <= LOOK_BACK_MS; });
    const last = before.filter(function (a) { return at(a) === gate; }).reduce(function (late, a) { return !late || a._sortTs > late._sortTs ? a : late; }, null);
    const through = before.find(function (a) { return a.flight === f.flight && a.airline === f.airline && (!at(a) || a === last); });
    if (through) return through;
    if (!last || _gateFamily(last.airline) !== family || dep - last._sortTs < Flight.minTurnMs(f, last)) return null;
    const mine = _gateAcFamily(f._feedAcCode), its = _gateAcFamily(last._feedAcCode);
    if (mine && its && mine !== its || _gateOpClash(operatorOf(f), operatorOf(last))) return null;
    const taken = (departures || []).some(function (d) {
      if (!known(d) || d.flight === f.flight && d._sortTs === dep || _gateFamily(d.airline) !== family) return false;
      if (d._sortTs >= dep || d._sortTs < last._sortTs + Flight.minTurnMs(d, last)) return false;
      if (d.flight === last.flight || !at(d) || at(d) === gate) return true;
      // from another gate, with no aeroplane of its own there: it may be this one
      return !before.some(function (a) { return a !== last && at(a) === at(d) && _gateFamily(a.airline) === family && a._sortTs < d._sortTs; });
    });
    return taken ? null : last;
  }

  return { NAMES: IATA_AIRCRAFT, FOLDERS: LIVERY_FOLDERS, ALIAS: LIVERY_FOLDER_ALIAS, SIBLINGS: FAMILY_SIBLINGS, PICTURES, PICTURE_VERSION, operatorOf, aircraftOf, inboundFor };
});
