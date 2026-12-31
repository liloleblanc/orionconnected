(function (root, factory) {
  const words = root && root.BoardStrings || (typeof require === 'function' ? require('./board-strings.js') : null);
  const api = factory(words);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioFlight = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (BoardStrings) {
  'use strict';

  // ═════════════════════════════════════════════════════════════════════════
  // WHAT THE GATE BOARDS KNOW OF ONE FLIGHT (v24307).
  //
  // A screen built from pieces prints a boarding time and a countdown, and
  // changes its picture when the flight boards, closes or is late. A gate
  // board beside it says the same things of the same flight, so both must say
  // them at the same minute. The rules live in fids-core.js, which is far too
  // big for the player of a Studio screen: the functions below are copies of
  // it, word for word (tests/studio-live-pieces.test.js holds each equal to
  // its original), and only what stands under OUR OWN PART is written here.
  //
  // A row here has the names a row of the boards has: time and upd (the
  // scheduled time and the new one, HH:MM at the airport), status, gate,
  // airline, _sortTs and _revTs (the same two as moments), _feedAcCode (the
  // aircraft type the feed gave the row).
  // ═════════════════════════════════════════════════════════════════════════

  // the aircraft type decides how long boarding takes
  const AIRCRAFT_CATEGORY = {
    '330':'widebody','332':'widebody','333':'widebody','339':'widebody',
    '350':'widebody','359':'widebody','351':'widebody',
    '380':'widebody','388':'widebody',
    '744':'widebody','748':'widebody',
    '763':'widebody','764':'widebody',
    '772':'widebody','773':'widebody','77W':'widebody','77L':'widebody',
    '787':'widebody','788':'widebody','789':'widebody','78J':'widebody',
    '752':'widebody','753':'widebody',
    'AT7':'regional','CR9':'regional','CR7':'regional','CR2':'regional',
    'DH4':'regional','DH3':'regional','DH8':'regional',
    'E75':'regional','E90':'regional','E95':'regional',
    'BCS':'regional','CS1':'regional',
  };
  function getAircraftCategory(code) {
    if (!code) return 'narrowbody';
    return AIRCRAFT_CATEGORY[code.toUpperCase()] || 'narrowbody';
  }
  function getBoardingLeadMins(aircraftCode) {
    var cat = getAircraftCategory(aircraftCode || '');
    var _acU = String(aircraftCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (_acU === 'DH4' || _acU === 'DH8D' || _acU === 'Q400' || /DHC8400|DASH8400/.test(_acU)) return 20;
    if (cat === 'regional') return 25;
    if (cat === 'widebody') return 45;
    var upper = (aircraftCode || '').toUpperCase();
    if (upper === '319' || upper === '320' || upper === '32N' || upper === '32A' || upper === '318' || upper === '223' || upper === 'BCS' || upper === 'CS3') return 30;
    return 35;
  }
  function _porterSeriesEquipment(number) {
    var m = String(number == null ? '' : number).toUpperCase().match(/^PD\s*0*(\d+)$/);
    if (!m) return null;
    return /^2\d{3}$/.test(m[1]) ? 'DHC-8-400' : null;
  }

  // the airports whose own feed says Boarding, and those of them whose gates
  // open at the boarding time all the same (the reasons are in fids-core.js)
  const FEED_SAYS_GATE_WORDS = Object.freeze({ YQM: true, MSP: true, YXE: true, ZRH: true, IAH: true, SYD: true });
  const GATE_BOARDS_BY_CLOCK = Object.freeze({ YQM: true });
  function _gateBoardsByClock(iata) {
    var k = String(iata || '').toUpperCase();
    return !!k && Object.prototype.hasOwnProperty.call(GATE_BOARDS_BY_CLOCK, k);
  }
  function _feedSaysGateWords(iata) {
    var k = String(iata || '').toUpperCase();
    return !!k && Object.prototype.hasOwnProperty.call(FEED_SAYS_GATE_WORDS, k);
  }

  // how many minutes before the departure an airline closes its gate, as it
  // publishes it (kind gateBeAt: when to be there, not when it closes)
  const GATE_CLOSE_POLICY = Object.freeze({
    AC: { min: 15, kind: 'gateCloses' }, WS: { min: 15, kind: 'boardingCutoff' }, PD: { min: 10, kind: 'gateCloses' },
    F8: { min: 20, kind: 'boardingCloses' }, TS: { min: 15, kind: 'gateCloses' }, AA: { min: 15, kind: 'boardingEnds' },
    PB: { min: 20, kind: 'gateBeAt' }, DL: { min: 15, kind: 'gateBeAt', route: 'usDomestic' }, UA: { min: 30, kind: 'gateBeAt', route: 'notUsDomestic' }
  });
  const _GATE_CLOSE_ALIAS = Object.freeze({ RV: 'AC', QK: 'AC', ACA: 'AC', JZA: 'AC', ROU: 'AC', WR: 'WS', WJA: 'WS', WEN: 'WS',
    POE: 'PD', FLE: 'F8', TSC: 'TS', AAL: 'AA', PVL: 'PB', DAL: 'DL', UAL: 'UA' });
  const GATE_FINAL_DEFAULT_MIN = 10;
  // (only a rule that is no closing time has a route, so this is never asked)
  function _gateCloseRouteOk() { return false; }
  function _gateCloseCarrier(c) {
    var code = String(c || '').trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(_GATE_CLOSE_ALIAS, code)) code = _GATE_CLOSE_ALIAS[code];
    return Object.prototype.hasOwnProperty.call(GATE_CLOSE_POLICY, code) ? code : '';
  }

  function adbTs(str) { if(!str)return null; return new Date(str.replace(' ','T')).getTime(); }
  function _gateRawStatus(row) {
    if (!row || row._stInferred === true) return '';
    return String(row.status || '').replace(/[\s_-]+/g, '').toLowerCase();
  }
  function _gateRawAirborne(row) {
    if (!row) return false;
    var s = _gateRawStatus(row);
    return /^(active|enroute|approaching|departed|airborne)$/.test(s) || _gatePushLeft(row);
  }
  function _gatePushLeft(row) {
    var p = String((row && row._pushStatus) || '').toLowerCase();
    if (p === 'active') return true;
    if (p !== 'departed') return false;
    return !_gateOutboundAtGate(row) || !!row._actualDepTime;
  }
  function _gateOutboundAtGate(cf) {
    var s = _gateRawStatus(cf);
    return s === 'boarding' || s === 'final' || s === 'finalcall' || s === 'gateclosed';
  }
  function _gateDepLeft(d, now) {
    if (!d) return true;
    if (_gateRawAirborne(d)) return true;
    var up = 0;
    try { up = d._actualDepTime ? (adbTs(d._actualDepTime) || 0) : 0; } catch (e) { up = 0; }
    return up > 0 && up <= now;
  }
  function _gateDelayHasTime(f) {
    return !!(f && (f.upd || (f._revTs && f._sortTs && f._revTs > f._sortTs + 60000)));
  }
  function _gateDepDisplayState(cf) {
    var st = (cf && cf.status) || 'scheduled';
    var revTsLater = !!(cf && cf._revTs && cf._sortTs && cf._revTs > cf._sortTs + 60000);
    var depDelayed = !!((cf && cf.upd) || revTsLater) && (st === 'delayed' || st === 'early');
    return { stKey: st, depDelayed: depDelayed, revTsLater: revTsLater };
  }
  function _gateBoardingFloorTs(boardTs, effDepTs, cf, gi, arrRows, depRevised) {
    var arrOf = function (r) { return (depRevised ? (r._revTs || r._sortTs) : r._sortTs) || 0; };
    var arrTs = 0;
    if (gi && (!gi._forOutbound || gi._forOutbound === (cf && cf.flight))) arrTs = arrOf(gi);
    if (!arrTs && cf && cf.gate) {
      var g = String(cf.gate);
      (arrRows || []).forEach(function (a) {
        if (!a || String(a.gate || '') !== g) return;
        if (a.status === 'cancelled' || a.status === 'diverted') return;
        var ts = arrOf(a);
        if (ts && ts < effDepTs && ts > arrTs) arrTs = ts;
      });
    }
    if (arrTs && boardTs < arrTs + 20 * 60000) {
      boardTs = Math.min(arrTs + 20 * 60000, effDepTs - 10 * 60000);
      if (boardTs < arrTs + 5 * 60000) boardTs = arrTs + 5 * 60000;
    }
    return boardTs;
  }
  function _gateBoardingTimes(cf, equip, gi, arrRows, tz) {
    var lead = getBoardingLeadMins(equip);
    var out = { boardTs: 0, effDepForBoard: 0, lead: lead, depDelayed: false };
    if (!cf) return out;
    var depDelayed = _gateDepDisplayState(cf).depDelayed;
    out.depDelayed = depDelayed;
    var effDep = cf._revTs || cf._sortTs || 0;
    if (depDelayed && cf._sortTs && cf.upd && cf.time) {
      var _obP = String(cf.time).split(':'), _rbP = String(cf.upd).split(':');
      if (_obP.length === 2 && _rbP.length === 2) {
        var _delayB = (parseInt(_rbP[0],10)*60 + parseInt(_rbP[1],10)) - (parseInt(_obP[0],10)*60 + parseInt(_obP[1],10));
        if (_delayB < -720) _delayB += 1440;
        else if (_delayB > 720) _delayB -= 1440;
        if (_delayB !== 0) effDep = cf._sortTs + _delayB*60000;
      }
    }
    out.effDepForBoard = effDep;
    if (!effDep) return out;
    var boardTs = effDep - lead * 60000;
    try { boardTs = _gateBoardingFloorTs(boardTs, effDep, cf, gi, arrRows, depDelayed); } catch (e) {}
    try {
      var _gShownUpd = !!(depDelayed && cf.upd);
      var _gShownDep = _gShownUpd ? cf.upd : cf.time;
      var _gRef = (_gShownUpd ? effDep : cf._sortTs) || effDep;
      var _gDepHM = String(_gShownDep || '').match(/^(\d{1,2}):(\d{2})/);
      if (_gDepHM) {
        var _gRefHM = String(BoardStrings.time(_gRef, null, tz || 'UTC', { clock24: true })).match(/^(\d{1,2}):(\d{2})/);
        if (_gRefHM) {
          var _gOff = (parseInt(_gDepHM[1], 10) * 60 + parseInt(_gDepHM[2], 10)) - (parseInt(_gRefHM[1], 10) * 60 + parseInt(_gRefHM[2], 10));
          if (_gOff > 720) _gOff -= 1440; else if (_gOff < -720) _gOff += 1440;
          var _gGap = Math.round((_gRef - boardTs) / 60000) + _gOff;
          if (_gGap < 10 && _gGap > -720) {
            boardTs -= (lead - _gGap) * 60000;
          }
        }
      }
    } catch (e) {}
    out.boardTs = boardTs;
    return out;
  }
  function _schedBoardingOn(f, nowMs, iata, bt, gateSide) {
    if (!f || (_feedSaysGateWords(iata) && !(gateSide && _gateBoardsByClock(iata)))) return false;
    var w = String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (!(w === '' || w === 'scheduled' || w === 'ontime' || w === 'expected' || w === 'early'
          || (w === 'delayed' && _gateDelayHasTime(f)))) return false;
    var now = nowMs || Date.now();
    try { if (_gateDepLeft(f, now)) return false; } catch (e) {}
    var dep = f._revTs || f._sortTs || 0;
    if (!dep || !bt || !bt.boardTs) return false;
    return now >= bt.boardTs && now < dep;
  }
  function _gateFinalCallTs(cf, boardTs, homeIata) {
    if (!cf) return 0;
    var w = String(cf.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (w === 'delayed') {
      try { if (!_gateDelayHasTime(cf)) return 0; } catch (e) { return 0; }
    }
    var dep = cf._revTs || cf._sortTs || 0;
    if (!dep) return 0;
    var min = GATE_FINAL_DEFAULT_MIN;
    var code = _gateCloseCarrier(cf.airline);
    var p = code ? GATE_CLOSE_POLICY[code] : null;
    if (p && p.kind !== 'gateBeAt') {
      var ok = true;
      if (p.route) { try { ok = _gateCloseRouteOk(p, cf, homeIata); } catch (e) { ok = false; } }
      if (ok) min = p.min;
    }
    var ts = dep - min * 60000;
    var brd = Number(boardTs) || 0;
    if (brd > 0 && ts < brd + 5 * 60000) ts = brd + 5 * 60000;
    return ts < dep ? ts : 0;
  }
  function _gateSignPhase(stKey, minsToDep, lead, cf, inbLate, msToBoard) {
    var _gateWord = String(stKey || '').replace(/[\s_-]+/g, '').toLowerCase();
    var showBoarding = (_gateWord === 'boarding');
    var isGateClosedStatus = (_gateWord === 'gateclosed' || _gateWord === 'departed');
    var isFinalCallStatus = (_gateWord === 'final' || _gateWord === 'finalcall');
    var revised = !!(cf && (cf.upd || (cf._revTs && cf._sortTs && cf._revTs > cf._sortTs + 60000)));
    var timeWontHold = /^(cancelled|canceled|diverted)$/.test(_gateWord) || (_gateWord === 'delayed' && !revised);
    var cdDue = (typeof msToBoard === 'number' && isFinite(msToBoard))
      ? (msToBoard > 0 && msToBoard <= 10 * 60000)
      : (minsToDep <= (lead + 10) && minsToDep > lead);
    var showCountdown = !showBoarding && !isFinalCallStatus && !isGateClosedStatus && !timeWontHold && !inbLate
      && cdDue;
    return {
      word: _gateWord,
      showBoarding: showBoarding,
      isGateClosedStatus: isGateClosedStatus,
      isFinalCallStatus: isFinalCallStatus,
      showCountdown: showCountdown,
      finalActive: isGateClosedStatus || isFinalCallStatus,
      boardActive: showBoarding && !isGateClosedStatus && !isFinalCallStatus
    };
  }
  function aircraftCodeToIata(raw) {
    if (!raw) return '';
    var s = String(raw).trim().toUpperCase();
    if (!s) return '';
    var _REMAP = { 'BCS':'223', 'CS1':'221', 'CS3':'223', 'DHC3':'DH3', 'DHC':'DH3', 'DH8A':'DH1', 'DH8B':'DH2', 'DH8C':'DH3', 'DH8D':'DH4',
                   '32A':'320', '32B':'321', '32S':'320',
                   '757':'752', '75W':'752', '75T':'752',
                   '350':'359', 'A35':'359', 'A35K':'351',
                   'B712':'717',
                   'B733':'733', 'B734':'734', 'B735':'735', 'B736':'736',
                   'B737':'73G', 'B738':'738', 'B739':'739',
                   'B37M':'7M7', 'B38M':'7M8', 'B39M':'7M9',
                   'B744':'744', 'B748':'748',
                   'B752':'752', 'B753':'753',
                   'B762':'762', 'B763':'763', 'B764':'764',
                   'B772':'772', 'B773':'773', 'B77L':'77L', 'B77W':'77W',
                   'B778':'778', 'B779':'779',
                   'B788':'788', 'B789':'789', 'B78X':'78J',
                   'A19N':'31N', 'A21N':'32Q',
                   'A318':'318', 'A332':'332', 'A333':'333', 'A338':'338', 'A339':'339',
                   'A388':'388',
                   'E135':'ER3', 'E145':'ER4', 'E170':'E7W', 'E175':'E75',
                   'E190':'E90', 'E195':'E95', 'E290':'290', 'E295':'295',
                   'E75L':'E75', 'E75S':'E75',
                   'AT43':'AT4', 'AT45':'AT5', 'AT46':'AT5',
                   'AT72':'AT7', 'AT75':'AT7', 'AT76':'AT7',
                   'CRJ2':'CR2', 'CRJ7':'CR7', 'CRJ9':'CR9', 'CRJX':'CRK',
                   'BCS1':'221', 'BCS3':'223',
                   'B190':'BEH' };
    if (_REMAP[s]) return _REMAP[s];
    var sNoH = s.replace(/-/g, '');
    if (sNoH !== s && _REMAP[sNoH]) return _REMAP[sNoH];
    if (s.length === 3 && /^[A-Z0-9]{3}$/.test(s)) return s;
    if (/1900/.test(s)) return 'BEH';
    if (/KING[\s-]*AIR/.test(s)) return 'BEK';
    if (/BEECH/.test(s)) return '';
    if (/^B?7\d{2,3}[A-Z0-9]?$/.test(s)) {
      var _cb = s.replace(/^B/, '');
      if (/^7773E/.test(_cb)) return '77W';
      if (/^777L/.test(_cb)) return '77L';
      if (/^7773/.test(_cb)) return '773';
      if (/^7772/.test(_cb)) return '772';
      if (/^777/.test(_cb)) return '777';
      if (/^7674/.test(_cb)) return '764';
      if (/^7672/.test(_cb)) return '762';
      if (/^767/.test(_cb)) return '763';
      if (/^7573/.test(_cb)) return '753';
      if (/^757/.test(_cb)) return '752';
      if (/^7478/.test(_cb)) return '748';
      if (/^747/.test(_cb)) return '744';
      if (/^7879/.test(_cb)) return '789';
      if (/^7878/.test(_cb)) return '788';
      if (/^787/.test(_cb)) return '788';
      if (/^717/.test(_cb)) return '717';
      var _cb73 = _cb.match(/^737([3-9])/);
      if (_cb73) return _cb73[1] === '7' ? '73G' : ('73' + _cb73[1]);
      if (/^737/.test(_cb)) return '73G';
    }
    if (/ATR[\s-]*72/i.test(s)) return 'AT7';
    if (/ATR[\s-]*42[\s-]*500/i.test(s)) return 'AT5';
    if (/ATR[\s-]*42/i.test(s)) return 'AT4';
    s = s.replace(/^(BOEING|AIRBUS|EMBRAER|BOMBARDIER|ATR|DE HAVILLAND CANADA|DE HAVILLAND|SAAB|FOKKER|MCDONNELL DOUGLAS|LOCKHEED|BAE SYSTEMS|BAE|BRITISH AEROSPACE)\s*/i, '').trim();
    if (/^195[\s-]*E2\b/.test(s)) return '295';
    if (/^190[\s-]*E2\b/.test(s)) return '290';
    if (/^175[\s-]*E2\b/.test(s)) return '297';
    if (/^175\b/.test(s)) return 'E75';
    if (/^170\b/.test(s)) return 'E7W';
    if (/^190\b/.test(s)) return 'E90';
    if (/^195\b/.test(s)) return 'E95';
    if (/^145\b/.test(s)) return 'ER4';
    if (/^135\b/.test(s)) return 'ER3';
    if (/^295\b/.test(s)) return '295';
    if (/^290\b/.test(s)) return '290';
    if (/^297\b/.test(s)) return '297';
    if (/CRJ[\s-]*9/i.test(s)) return 'CR9';
    if (/CRJ[\s-]*7/i.test(s)) return 'CR7';
    if (/CRJ[\s-]*2/i.test(s)) return 'CR2';
    if (/CRJ[\s-]*1000/i.test(s)) return 'CRK';
    if (/CANADAIR|REGIONAL\s*JET/i.test(s)) {
      if (/1000/.test(s)) return 'CRK';
      if (/700|705|550/.test(s)) return 'CR7';
      if (/200|100|440/.test(s)) return 'CR2';
      return 'CR9';
    }
    if (/DHC[\s-]*3(?:\s|$|[\s-]*O)/i.test(s)) return 'DH3';
    if (/DHC[\s-]*8[\s-]*(400|402|Q400)|DASH[\s-]*8[\s-]*(400|402|Q400)/i.test(s)) return 'DH4';
    if (/DHC[\s-]*8[\s-]*(300|311|Q300)|DASH[\s-]*8[\s-]*(300|311|Q300)/i.test(s)) return 'DH3';
    if (/DHC[\s-]*8[\s-]*(200|Q200)|DASH[\s-]*8[\s-]*(200|Q200)/i.test(s)) return 'DH2';
    if (/DHC[\s-]*8[\s-]*(100|Q100)|DASH[\s-]*8[\s-]*(100|Q100)/i.test(s)) return 'DH1';
    if (/DHC[\s-]*8|DASH[\s-]*8/i.test(s)) return 'DH4';
    if (/^Q[\s-]*400(?!\d)/.test(s)) return 'DH4';
    if (/^Q[\s-]*300(?!\d)/.test(s)) return 'DH3';
    if (/^Q[\s-]*200(?!\d)/.test(s)) return 'DH2';
    if (/^Q[\s-]*100(?!\d)/.test(s)) return 'DH1';
    if (/737[\s-]*(?:MAX[\s-]*)?7(?:\b|[^0-9])|737[\s-]*7[\s-]*MAX/i.test(s)) return '7M7';
    if (/737[\s-]*(?:MAX[\s-]*)?8(?:\b|[^0-9])|737[\s-]*8[\s-]*MAX/i.test(s)) return '7M8';
    if (/737[\s-]*(?:MAX[\s-]*)?9(?:\b|[^0-9])|737[\s-]*9[\s-]*MAX/i.test(s)) return '7M9';
    if (/737[\s-]*MAX/i.test(s)) return '7M8';
    if (/737[\s-]*800/i.test(s)) return '738';
    if (/737[\s-]*900/i.test(s)) return '739';
    if (/737[\s-]*700/i.test(s)) return '73G';
    if (/737[\s-]*600/i.test(s)) return '736';
    if (/737[\s-]*500/i.test(s)) return '735';
    if (/737[\s-]*400/i.test(s)) return '734';
    if (/737[\s-]*300/i.test(s)) return '733';
    if (/737[\s-]*200/i.test(s)) return '732';
    if (/A[\s-]*220[\s-]*300|CS[\s-]*300|BCS[\s-]*3|BD[\s-]*500[\s-]*1A11/i.test(s)) return '223';
    if (/A[\s-]*220[\s-]*100|CS[\s-]*100|BCS[\s-]*1|BD[\s-]*500[\s-]*1A10/i.test(s)) return '221';
    if (/A[\s-]*220|BCS|CS[13]/i.test(s)) return '223';
    if (/A[\s-]*318/i.test(s)) return '318';
    if (/A[\s-]*319[\s-]*NEO|A319N/i.test(s)) return '31N';
    if (/A[\s-]*319/i.test(s)) return '319';
    if (/A[\s-]*320[\s-]*NEO|A20N|A320N/i.test(s)) return '32N';
    if (/A[\s-]*320/i.test(s)) return '320';
    if (/A[\s-]*321[\s-]*(NEO|XLR|LR|\d{3}N)|A21N|A321N/i.test(s)) return '32Q';
    if (/A[\s-]*321/i.test(s)) return '321';
    if (/777[\s-]*3(00|[0-9A-Z]{2})[\s-]*\(?ER\)?|77W/i.test(s)) return '77W';
    if (/777[\s-]*3(00|[0-9A-Z]{2})/i.test(s)) return '773';
    if (/777[\s-]*2(00|[0-9A-Z]{2})[\s-]*\(?LR\)?|77L/i.test(s)) return '77L';
    if (/777[\s-]*2(00|[0-9A-Z]{2})/i.test(s)) return '772';
    if (/777[\s-]*X|777[\s-]*9/i.test(s)) return '779';
    if (/777[\s-]*8/i.test(s)) return '778';
    if (/787[\s-]*10/i.test(s)) return '78J';
    if (/787[\s-]*9/i.test(s)) return '789';
    if (/787[\s-]*8/i.test(s)) return '788';
    if (/767[\s-]*300/i.test(s)) return '763';
    if (/767[\s-]*200/i.test(s)) return '762';
    if (/767[\s-]*400/i.test(s)) return '764';
    if (/757[\s-]*200/i.test(s)) return '752';
    if (/757[\s-]*300/i.test(s)) return '753';
    if (/\b757\b/.test(s)) return '752';
    if (/747[\s-]*400/i.test(s)) return '744';
    if (/747[\s-]*8/i.test(s)) return '748';
    if (/A[\s-]*330[\s-]*900|A339/i.test(s)) return '339';
    if (/A[\s-]*330[\s-]*200/i.test(s)) return '332';
    if (/A[\s-]*330[\s-]*300/i.test(s)) return '333';
    if (/A[\s-]*330/i.test(s)) return '333';
    if (/A[\s-]*340[\s-]*200/i.test(s)) return '342';
    if (/A[\s-]*340[\s-]*300/i.test(s)) return '343';
    if (/A[\s-]*340[\s-]*500/i.test(s)) return '345';
    if (/A[\s-]*340[\s-]*600/i.test(s)) return '346';
    if (/A[\s-]*350[\s-]*900|A359/i.test(s)) return '359';
    if (/A[\s-]*350[\s-]*1000|A351/i.test(s)) return '351';
    if (/A[\s-]*350/i.test(s)) return '359';
    if (/A[\s-]*380/i.test(s)) return '388';
    if (/^E29\b|E[\s-]*195[\s-]*E2|E195[\s-]*E2/i.test(s)) return '295';
    if (/^E2X\b|E[\s-]*190[\s-]*E2|E190[\s-]*E2/i.test(s)) return '290';
    if (/^E27\b|E[\s-]*175[\s-]*E2|E175[\s-]*E2/i.test(s)) return '297';
    if (/E[\s-]*195|ERJ[\s-]*195|E2[\s-]*195/i.test(s)) return 'E95';
    if (/E[\s-]*190|ERJ[\s-]*190/i.test(s)) return 'E90';
    if (/E[\s-]*175|ERJ[\s-]*175/i.test(s)) return 'E75';
    if (/E[\s-]*170|ERJ[\s-]*170/i.test(s)) return 'E7W';
    if (/E[\s-]*145|ERJ[\s-]*145/i.test(s)) return 'ER4';
    if (/E[\s-]*135|ERJ[\s-]*135/i.test(s)) return 'ER3';
    if (/SAAB[\s-]*340|SF3/i.test(s)) return 'SF3';
    var _mMd8 = s.match(/^MD[\s-]*8(\d)?/);
    if (_mMd8) return 'M8' + (_mMd8[1] || '0');
    var m3 = s.replace(/[^A-Z0-9]/g,'').substring(0,3);
    return m3.length === 3 ? m3 : '';
  }
  function _gateIsProp(row) {
    try {
      var srcs = [row && row._aircraftCode, row && row._aircraft];
      for (var i = 0; i < srcs.length; i++) {
        var raw = String(srcs[i] || '');
        if (!raw) continue;
        var eq = (typeof aircraftCodeToIata === 'function') ? String(aircraftCodeToIata(raw) || raw) : raw;
        if (/^(DH[1-8]|DHT|DHC|AT[4-7]|ATR|BE[1H9]|B19|SF3|SW4|J3[12])/i.test(eq.toUpperCase())
            || /DASH ?8|DHC-?[68]|Q ?400|ATR ?[47]2/i.test(raw)) return true;
      }
    } catch (e) {}
    return false;
  }
  function _gateMinTurnMs(dep, arr) {
    return (_gateIsProp(dep) || _gateIsProp(arr)) ? 25 * 60000 : 35 * 60000;
  }
  function fidsInboundHasArrived(inboundFlight, nowTs) {
    if (!inboundFlight) return false;
    if (inboundFlight._actualArrTime) {
      var _actTs = 0;
      try { _actTs = adbTs(inboundFlight._actualArrTime) || 0; } catch (eA) { _actTs = 0; }
      if (!(_actTs > (nowTs || Date.now()) + 5 * 60000)) return true;
    }
    if (inboundFlight._stInferred === true) return false;
    var status = String(inboundFlight.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    return status === 'arrived' || status === 'landed';
  }
  function _gateInbLateNotice(cf, inb, stKey, effectiveDepTs, nowMs) {
    if (!cf || !inb) return false;
    var now = nowMs || Date.now();
    var inbSt = String(inb.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (/^(cancelled|canceled|diverted)$/.test(inbSt)) return false;
    var late = inbSt === 'delayed' || !!(inb._revTs && inb._sortTs && inb._revTs > inb._sortTs + 5 * 60000);
    if (!late) return false;
    if (fidsInboundHasArrived(inb, now)) return false;
    if (cf.upd) return false;
    if (cf._revTs && cf._sortTs && cf._revTs > cf._sortTs + 60000) return false;
    var w = String(stKey || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (/^(cancelled|canceled|diverted|departed|boarding|final|finalcall|gateclosed)$/.test(w)) return false;
    var depTs = effectiveDepTs || cf._revTs || cf._sortTs || 0;
    var due = inb._revTs || (inb._sortTs ? inb._sortTs + 5 * 60000 : 0);
    if (depTs && due && !(due + _gateMinTurnMs(cf, inb) > depTs)) return false;
    return true;
  }

  // WHAT THE AIRPORT ITSELF DOES NOT SAY OF THE AIRCRAFT. The list of Moncton
  // names no aircraft. The boards add what our own server kept from the alerts
  // of that airport (the type, and whether the flight left): this is their
  // step, and feed-router.js calls it by its name on the page.
  const _WEBHOOK_PUSH_ENABLED = { 'CYQM': true };
  function fidsAdbStatusKey(value) {
    if (typeof value === 'number') {
      return ['scheduled','scheduled','active','scheduled','boarding','gateclosed',
        'departed','delayed','active','arrived','cancelled','diverted','cancelled'][value] || 'scheduled';
    }
    var k = String(value || '').replace(/[\s_-]+/g, '').toLowerCase();
    var map = {
      unknown:'scheduled', expected:'scheduled', enroute:'active',
      checkin:'scheduled', boarding:'boarding', gateclosed:'gateclosed',
      departed:'departed', delayed:'delayed', approaching:'active',
      arrived:'arrived', landed:'landed', canceled:'cancelled',
      cancelled:'cancelled', diverted:'diverted',
      canceleduncertain:'cancelled', cancelleduncertain:'cancelled'
    };
    return map[k] || (k || 'scheduled');
  }
  async function _yqmCacheAircraftMerge(list, direction, icao) {
    try {
      if (!_WEBHOOK_PUSH_ENABLED[String(icao || '').toUpperCase()]) return;
      if (!Array.isArray(list) || !list.length) return;
      const dirParam = direction === 'Departure' ? 'dep' : 'arr';
      const r = await fetch('https://fids-proxy.n-leblanc1984.workers.dev/flights/cached/' + (icao || 'CYQM') + '?direction=' + dirParam);
      if (r.status !== 200) return;
      const j = await r.json();
      const recs = (j && Array.isArray(j.flights)) ? j.flights : [];
      if (!recs.length) return;
      const cutoff = Date.now() - 6 * 3600000;
      const _homeTs = (leg) => {
        const t = leg && leg.scheduledTime;
        if (!t) return 0;
        try { return adbTs(t.utc || t.local) || 0; } catch (e) { return 0; }
      };
      const byNum = {};
      for (const rec of recs) {
        let ts = 0; try { ts = new Date(rec.received_at).getTime(); } catch (e) {}
        if (!ts || ts < cutoff) continue;
        const cf = rec.flight;
        if (!cf) continue;
        const num = String(cf.number || '').replace(/\s+/g, '').toUpperCase();
        if (!num) continue;
        (byNum[num] = byNum[num] || []).push({ _ts: ts, f: cf, sched: _homeTs(direction === 'Departure' ? cf.departure : cf.arrival) });
      }
      let merged = 0;
      for (const row of list) {
        const num = String(row.number || '').replace(/\s+/g, '').toUpperCase();
        const rowSched = _homeTs(direction === 'Departure' ? row.departure : row.arrival);
        let hit = null;
        for (const c of (num && byNum[num]) || []) {
          if (!c.sched || !rowSched || Math.abs(c.sched - rowSched) > 6 * 3600000) continue;
          if (!hit || c._ts > hit._ts) hit = c;
        }
        if (!hit) continue;
        try {
          const _dep = hit.f.departure || {};
          const _up = _dep.runwayTime && (_dep.runwayTime.utc || _dep.runwayTime.local);
          if (_up && !row._pushDepUp && (adbTs(_up) || Infinity) <= Date.now() + 60000) row._pushDepUp = _up;
          const _pst = (typeof fidsAdbStatusKey === 'function') ? fidsAdbStatusKey(hit.f.status) : '';
          if (_pst) row._pushStatus = _pst;
        } catch (eP) {}
        const ac = hit.f.aircraft || {};
        const reg = String(ac.reg || ac.registration || '').trim();
        const modeS = String(ac.modeS || ac.hexIcao || '').trim().toUpperCase();
        const model = String(ac.model || ac.typeName || '').trim();
        if (!reg && !modeS && !model) continue;
        row.aircraft = row.aircraft || {};
        if (!row.aircraft.reg && reg) { row.aircraft.reg = reg; merged++; }
        if (!row.aircraft.modeS && modeS) row.aircraft.modeS = modeS;
        if (!row.aircraft.model && model) row.aircraft.model = model;
      }
      if (merged) console.log('[FIDS] YQM webhook aircraft merge: ' + merged + ' tail(s) applied to native rows (' + direction + ')');
    } catch (e) {}
  }

  // The time zone of each airport of the boards (fids-core.js AP), the zones
  // with their airports: a screen says what time it is where a flight goes
  // only for a place whose zone is here, and asks nobody for the others.
  const ZONES = Object.freeze({
    'Africa/Addis_Ababa': 'ADD', 'Africa/Algiers': 'ALG', 'Africa/Cairo': 'CAI LXR', 'Africa/Casablanca': 'CMN', 'Africa/Johannesburg': 'CPT JNB',
    'Africa/Kigali': 'KGL', 'Africa/Lagos': 'ABV LOS', 'Africa/Nairobi': 'NBO', 'Africa/Tunis': 'TUN', 'America/Argentina/Buenos_Aires': 'AEP EZE',
    'America/Aruba': 'AUA', 'America/Bogota': 'BOG', 'America/Cancun': 'CUN', 'America/Cayman': 'GCM',
    'America/Chicago': 'AUS BNA DAL DFW HOU IAH MCI MDW MSP MSY ORD SAT STL', 'America/Costa_Rica': 'SJO', 'America/Denver': 'DEN SLC',
    'America/Detroit': 'DTW', 'America/Edmonton': 'YEG YMM YYC', 'America/El_Salvador': 'SAL', 'America/Goose_Bay': 'YWK YYR',
    'America/Guatemala': 'GUA', 'America/Halifax': 'YGR YHZ YQY YYG', 'America/Havana': 'VRA', 'America/Indiana/Indianapolis': 'IND',
    'America/Jamaica': 'KIN MBJ', 'America/La_Paz': 'LPB', 'America/Lima': 'LIM', 'America/Los_Angeles': 'BFI LAS LAX PDX SAN SEA SFO',
    'America/Lower_Princes': 'SXM', 'America/Mazatlan': 'SJD', 'America/Mexico_City': 'MEX PVR', 'America/Moncton': 'YFC YQM YSJ',
    'America/Nassau': 'NAS', 'America/New_York': 'ATL BDL BOS BWI CLE CLT CMH CVG DCA EWR FLL IAD JFK LGA MCO MIA PHL PIT RDU TPA',
    'America/Phoenix': 'PHX', 'America/Port_of_Spain': 'POS', 'America/Puerto_Rico': 'PSE SJU', 'America/Regina': 'YQR YXE',
    'America/Santiago': 'SCL', 'America/Santo_Domingo': 'PUJ', 'America/Sao_Paulo': 'CGH GIG GRU SDU', 'America/St_Johns': 'YDF YQX YYT',
    'America/Toronto': 'YAM YBG YHM YHU YOW YPX YQB YQG YQT YRJ YSB YTS YTZ YUL YVO YXU YYY YYZ', 'America/Vancouver': 'YKA YLW YVR YXS YXX YYJ',
    'America/Winnipeg': 'YWG', 'America/Yellowknife': 'YZF', 'Asia/Amman': 'AMM', 'Asia/Bahrain': 'BAH', 'Asia/Bangkok': 'BKK DMK',
    'Asia/Colombo': 'CMB', 'Asia/Dubai': 'AUH DWC DXB', 'Asia/Ho_Chi_Minh': 'HAN', 'Asia/Hong_Kong': 'HKG', 'Asia/Jakarta': 'CGK',
    'Asia/Jerusalem': 'TLV', 'Asia/Karachi': 'ISB', 'Asia/Kolkata': 'BLR BOM DEL', 'Asia/Kuala_Lumpur': 'KUL', 'Asia/Kuwait': 'KWI',
    'Asia/Manila': 'MNL', 'Asia/Muscat': 'MCT', 'Asia/Nicosia': 'LCA', 'Asia/Qatar': 'DOH', 'Asia/Riyadh': 'DMM RUH', 'Asia/Seoul': 'GMP ICN',
    'Asia/Shanghai': 'CAN PEK PKX PVG SHA TAO', 'Asia/Singapore': 'SIN', 'Asia/Taipei': 'TPE', 'Asia/Tokyo': 'HND ITM KIX NRT',
    'Atlantic/Azores': 'PDL', 'Atlantic/Canary': 'ACE', 'Atlantic/Reykjavik': 'KEF', 'Australia/Brisbane': 'BNE', 'Australia/Hobart': 'HBA LST',
    'Australia/Melbourne': 'MEL', 'Australia/Sydney': 'CBR SYD', 'Europe/Amsterdam': 'AMS', 'Europe/Athens': 'ATH CFU',
    'Europe/Berlin': 'BER DUS FRA HAJ HAM MUC STR', 'Europe/Brussels': 'BRU', 'Europe/Bucharest': 'BCM CLJ OTP', 'Europe/Budapest': 'BUD',
    'Europe/Chisinau': 'RMO', 'Europe/Copenhagen': 'BLL CPH', 'Europe/Dublin': 'CFN DUB KIR ORK SNN', 'Europe/Guernsey': 'GCI',
    'Europe/Helsinki': 'HEL', 'Europe/Isle_of_Man': 'IOM', 'Europe/Istanbul': 'ADB IST SAW', 'Europe/Jersey': 'JER', 'Europe/Lisbon': 'FAO LIS OPO',
    'Europe/London': 'ABZ BFS BHD BHX BRS CWL DND EDI EMA EXT GLA INV LBA LCY LDY LGW LHR LPL LTN MAN NCL SOU STN', 'Europe/Luxembourg': 'LUX',
    'Europe/Madrid': 'AGP ALC BCN BIO GRO IBZ MAD PMI REU RMU SCQ SVQ VLC', 'Europe/Malta': 'MLA', 'Europe/Oslo': 'OSL',
    'Europe/Paris': 'BVA CDG LBG LYS MRS NCE NTE ORY TLS', 'Europe/Prague': 'PRG', 'Europe/Riga': 'RIX',
    'Europe/Rome': 'BDS BGY BLQ CIA FCO FLR LIN MXP NAP PSA TRS VCE VRN', 'Europe/Sofia': 'BOJ SOF', 'Europe/Stockholm': 'ARN BMA',
    'Europe/Tirane': 'TIA', 'Europe/Vienna': 'VIE', 'Europe/Warsaw': 'KRK LCJ WAW', 'Europe/Zagreb': 'SPU ZAG', 'Europe/Zurich': 'BSL GVA ZRH',
    'Pacific/Auckland': 'AKL', 'Pacific/Honolulu': 'HNL OGG'
  });
  const AIRPORT_ZONES = Object.freeze(Object.keys(ZONES).reduce(function (all, zone) {
    ZONES[zone].split(' ').forEach(function (code) { all[code] = zone; });
    return all;
  }, {}));
  function zoneOf(iata) {
    const code = String(iata || '').toUpperCase();
    return Object.prototype.hasOwnProperty.call(AIRPORT_ZONES, code) ? AIRPORT_ZONES[code] : '';
  }

  // ═══ OUR OWN PART ════════════════════════════════════════════════════════

  // THE MOMENTS OF A FLIGHT AT ITS GATE. A flight is in one of them at a time,
  // never in two, and in none once it has left or been diverted. Where two
  // could be said, the first of this line is: cancelled, gate closed, delayed
  // with no new time, final call, boarding, countdown (the ten minutes before
  // boarding), delayed with a new time, waiting. `none` is no flight at all.
  const MOMENTS = Object.freeze(['none', 'waiting', 'countdown', 'boarding', 'final', 'closed', 'delayed', 'cancelled']);

  // THE AIRCRAFT NO LIST NAMES. The boarding time counts back from the
  // departure by the type of the aircraft. At an airport whose own feed says
  // Boarding, a gate board that has no type asks our server for it, which
  // answers from the list of the other airport or from the type this flight
  // number usually has (fids-core.js _acInfoKick; no paid look-up), and counts
  // with 35 minutes when nobody knows. A screen on the wall does the same: it
  // asks for the flight it shows (typeToAsk), once in ten minutes while there
  // is no type, and is told the answer (typeSaid). Until the first answer it
  // says no boarding time: the gate board beside it may count another one.
  // At every other airport the gate board reads the type of the feed alone.
  const ACINFO = 'https://fids-proxy.n-leblanc1984.workers.dev/acinfo';
  const ASK_AGAIN_MS = 10 * 60000;
  const types = Object.create(null);
  function typeEntry(f, make) {
    const number = String(f && f.flight || '').replace(/\s+/g, '').toUpperCase();
    const key = number + '|' + (f && f._locIata || '') + '|' + Math.floor((Number(f && f._sortTs) || 0) / 3600000);
    if (!types[key] && make) {
      const keys = Object.keys(types);
      if (keys.length >= 64) delete types[keys[0]];
      types[key] = { asked: 0, said: false, code: '' };
    }
    return types[key] || null;
  }
  function typeOf(f, iata) {
    const kept = !f._feedAcCode && _feedSaysGateWords(iata) ? typeEntry(f) : null;
    return f._feedAcCode || kept && kept.code || '';
  }
  // the address to ask for the type of this flight, '' where there is nothing
  // to ask (now)
  function typeToAsk(f, iata, now) {
    if (!f || f._feedAcCode || !_feedSaysGateWords(iata)) return '';
    const kept = typeEntry(f, true), at = now || Date.now(), number = String(f.flight || '').replace(/\s+/g, '').toUpperCase();
    if (kept.code || kept.asked && at - kept.asked < ASK_AGAIN_MS) return '';
    kept.asked = at;
    // a number that is no flight number of an airline: nobody can say
    if (!/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/.test(number)) { kept.said = true; return ''; }
    const other = String(f._locIata || '').toUpperCase(), ts = Number(f._sortTs) || 0;
    return ACINFO + '?f=' + encodeURIComponent(number) + (/^[A-Z]{3}$/.test(other) ? '&other=' + other : '') + '&at=arr' + (ts ? '&ts=' + ts : '');
  }
  // the answer: the type, or '' when nobody knows it or nobody answered
  function typeSaid(f, type) {
    const kept = typeEntry(f, true);
    kept.said = true;
    if (type) kept.code = aircraftCodeToIata(type) || String(type);
  }

  // whether the boarding time can be told here
  function boardingKnown(f, iata) {
    if (!f) return false;
    const kept = typeEntry(f);
    return !!f._feedAcCode || !_feedSaysGateWords(iata) || !!(kept && kept.said);
  }

  // the last arrival at this gate before the departure: the aeroplane that
  // will fly it, as far as the two lists can say
  function lastIn(f, arrivals) {
    const dep = f._revTs || f._sortTs || 0;
    return (arrivals || []).reduce(function (last, a) {
      if (!a || !a._sortTs || !f.gate || f.gate === '—' || String(a.gate || '') !== String(f.gate) || !(a._sortTs < dep)) return last;
      return !last || a._sortTs > last._sortTs ? a : last;
    }, null);
  }

  // What a screen that is on all day saw of a flight: the word of the airport
  // before this one, when it turned to Boarding, and whether the final call is
  // up. The gate boards keep the same three (fids-core.js _gateDepsSeen,
  // _gatePaintedDoor).
  const seen = Object.create(null);
  function seenOf(f) {
    const key = String(f.flight || '').replace(/\s+/g, '') + '|' + (f._sortTs || '') + '|' + (f.gate || '');
    if (!seen[key]) {
      const keys = Object.keys(seen);
      if (keys.length >= 64) delete seen[keys[0]];
      seen[key] = { word: null, opened: 0, final: false };
    }
    return seen[key];
  }
  const DOOR = /^(boarding|final|finalcall|gateclosed)$/;

  // The final call by the clock, as fids-core.js _gateFinalCallOn decides it:
  // from the closing time of the airline, never on a word of the airport at a
  // gate that does not board by the clock.
  function finalOn(f, own, boardTs, was, o) {
    const byClock = _gateBoardsByClock(o.iata);
    if (_feedSaysGateWords(o.iata) && !byClock) return false;
    if (own && !(byClock && o.gate)) return false;
    const opened = own && was ? Math.max(boardTs, was.opened) : boardTs;
    const ts = _gateFinalCallTs(f, opened, o.iata);
    if (!(ts > 0 && o.now >= ts)) return false;
    const dep = f._revTs || f._sortTs || 0;
    return dep && o.now >= dep && !_gateDelayHasTime(f) ? !!(was && was.final) : true;
  }

  // The moment of a row (as the boards name its fields) at a time.
  //   o.now       the time, in ms
  //   o.iata      the airport the screen is at
  //   o.arrivals  its arrivals, as rows of the boards
  //   o.gate      a gate's own screen (else a list, which keeps to the word of
  //               the airport where the airport has one)
  //   o.live      a screen that is on: what it saw counts
  // Gives { name, sign, boardTs, minutes, late }: the moment; the sign the clock
  // puts up (boarding or final, '' where the word of the airport stands, and
  // 'over' once the time of a flight that had one is past); when boarding
  // begins, 0 where that is not known; the minutes of a countdown; whether the
  // aeroplane for it comes in too late, so that nothing is counted down (the
  // gate board then says that a new boarding time will follow).
  function momentOf(f, options) {
    const o = Object.assign({ now: Date.now(), iata: '', arrivals: [], gate: true, live: false }, options);
    const out = { name: 'none', sign: '', boardTs: 0, minutes: 0, late: false };
    if (!f) return out;
    const word = String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    const was = o.live ? seenOf(f) : null;
    if (was) {
      if (word === 'boarding' && was.word !== null && !DOOR.test(was.word)) was.opened = o.now;
      was.word = word;
    }
    out.name = '';
    if (word === 'cancelled' || word === 'canceled') { out.name = 'cancelled'; return out; }
    if (/^(diverted|departed|arrived|landed)$/.test(word) || _gateDepLeft(f, o.now)) return out;
    const noTime = word === 'delayed' && !_gateDelayHasTime(f);
    const times = !noTime && boardingKnown(f, o.iata) ? _gateBoardingTimes(f, typeOf(f, o.iata), null, o.arrivals, zoneOf(o.iata)) : null;
    if (times) out.boardTs = times.boardTs;
    if (word === 'gateclosed') { out.name = 'closed'; return out; }
    if (noTime) { out.name = 'delayed'; return out; }
    if (word === 'final' || word === 'finalcall') { out.name = 'final'; return out; }
    const own = word === 'boarding';
    if (own || _schedBoardingOn(f, o.now, o.iata, times, o.gate)) {
      const last = finalOn(f, own, out.boardTs, was, o);
      if (was) was.final = last;
      out.name = out.sign = last ? 'final' : 'boarding';
      return out;
    }
    // Its time is past and nobody said that it left: it waits no more. A sign
    // of the clock ends there, as on the gate boards, and the flight does not
    // go back to the word it had before it. The airport that says Delayed, and
    // had no such sign up, still says it.
    const dep = f._revTs || f._sortTs || 0;
    if (dep && o.now >= dep) {
      if (_schedBoardingOn(f, dep - 1, o.iata, times, o.gate)) out.sign = 'over';
      else if (word === 'delayed') out.name = 'delayed';
      return out;
    }
    out.late = _gateInbLateNotice(f, lastIn(f, o.arrivals), word, 0, o.now);
    const phase = _gateSignPhase(word, 0, 0, f, out.late, out.boardTs ? out.boardTs - o.now : -1);
    if (phase.showCountdown) {
      out.name = 'countdown';
      out.minutes = Math.ceil((out.boardTs - o.now) / 60000);
    } else out.name = word === 'delayed' ? 'delayed' : 'waiting';
    return out;
  }

  return {
    MOMENTS,
    AIRCRAFT_CATEGORY,
    FEED_SAYS_GATE_WORDS,
    GATE_BOARDS_BY_CLOCK,
    GATE_CLOSE_POLICY,
    GATE_CLOSE_ALIAS: _GATE_CLOSE_ALIAS,
    GATE_FINAL_DEFAULT_MIN,
    AIRPORT_ZONES,
    zoneOf,
    porterSeriesEquipment: _porterSeriesEquipment,
    boardingLeadMins: getBoardingLeadMins,
    boardingTimes: _gateBoardingTimes,
    boardingKnown,
    typeToAsk,
    typeSaid,
    aircraftMerge: _yqmCacheAircraftMerge,
    momentOf
  };
});
