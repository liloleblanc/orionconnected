/* ===========================================================================
   FIDS v2 — render layer
   Bridges the existing fids-core.js data pipeline to the new visual layout.
   - Translations for 9 languages
   - Status mapping with NOW prefix for delays
   - Weather icon resolution (the animated set, or the Solid / Colour looks)
   - Per-airport theme + layout config
   =========================================================================== */

(function() {
  'use strict';

  // ── Translations ────────────────────────────────────────────────────────
  // Headers and status words. Numeric/code-style cells (flight #, gate, time)
  // are not translated — they're universal identifiers.
  const TX = {
    // Column headers
    airline:    { en:'Airline', fr:'Compagnie', es:'Aerolínea', de:'Fluggesellschaft', it:'Compagnia', pt:'Companhia', ja:'航空会社', zh:'航空公司', ar:'شركة الطيران' },
    to:         { en:'Destination', fr:'Destination',   es:'Destino',         de:'Ziel',             it:'Destinazione',       pt:'Destino',      ja:'目的地',     zh:'目的地',     ar:'الوجهة' },
    from:       { en:'From',    fr:'De',             es:'Desde',     de:'Von',              it:'Da',        pt:'De',        ja:'出発地',   zh:'出发地',     ar:'من' },
    weather:    { en:'Weather', fr:'Météo',          es:'Clima',     de:'Wetter',           it:'Meteo',     pt:'Clima',     ja:'天気',     zh:'天气',     ar:'الطقس' },
    flight:     { en:'Flight #',  fr:'Vol #',            es:'Vuelo #',     de:'Flug #',             it:'Volo #',      pt:'Voo #',       ja:'便名 #',     zh:'航班 #',     ar:'# رحلة' },
    gate:       { en:'Gate',    fr:'Porte',          es:'Puerta',    de:'Gate',             it:'Gate',      pt:'Portão',    ja:'ゲート',   zh:'登机口',   ar:'البوابة' },
    carousel:   { en:'Carousel',fr:'Carrousel',      es:'Carrusel',  de:'Band',             it:'Nastro',    pt:'Esteira',   ja:'ターンテーブル', zh:'行李转盘', ar:'سير الأمتعة' },
    time:       { en:'Time',    fr:'Heure',          es:'Hora',      de:'Zeit',             it:'Ora',       pt:'Hora',      ja:'時刻',     zh:'时间',     ar:'الوقت' },
    status:     { en:'Status',  fr:'Statut',         es:'Estado',    de:'Status',           it:'Stato',     pt:'Situação',    ja:'状況',     zh:'状态',     ar:'الحالة' },
    departures: { en:'Departures', fr:'Départs',     es:'Salidas',   de:'Abflüge',          it:'Partenze',  pt:'Partidas',  ja:'出発',     zh:'出发',     ar:'المغادرات' },
    arrivals:   { en:'Arrivals',   fr:'Arrivées',    es:'Llegadas',  de:'Ankünfte',         it:'Arrivi',    pt:'Chegadas',  ja:'到着',     zh:'到达',     ar:'الوصول' },
    // Status words
    // v23968 — the gate's words for Scheduled (SS.scheduled), so the board and
    // the gate print the same one in every language: the board said
    // Planmäßig / Previsto / 预定 where the gate said Geplant / Programado / 计划.
    'st-scheduled':   { en:'Scheduled',   fr:'Prévu',         es:'Programado',     de:'Geplant',          it:'Previsto',         pt:'Programado',       ja:'予定',     zh:'计划',     ar:'مجدولة' },
    // v23968 — an airport's own "Expected" is the store's stExpected
    // (board-strings.js; TX is frozen): T('st-expected') finds it there.
    'st-on-time':     { en:'On time',     fr:'À l\'heure',    es:'A tiempo',       de:'Pünktlich',        it:'In orario',        pt:'No horário',       ja:'定刻',     zh:'准点',     ar:'في الموعد' },
    'st-boarding':    { en:'Boarding',    fr:'Embarquement',  es:'Embarcando',     de:'Boarding',         it:'Imbarco',          pt:'Embarque',         ja:'搭乗中',   zh:'登机中',   ar:'الصعود', $ctx: 'status' },
    'st-final-call':  { en:'Final call',  fr:'Dernier appel', es:'Última llamada', de:'Letzter Aufruf',   it:'Ultima chiamata',  pt:'Última chamada',   ja:'最終案内', zh:'最后登机', ar:'النداء الأخير' },
    'st-gate-closed': { en:'Gate closed', fr:'Porte fermée',  es:'Puerta cerrada', de:'Gate geschlossen', it:'Gate chiuso',      pt:'Portão fechado',   ja:'搭乗終了', zh:'登机口已关闭', ar:'البوابة مغلقة' },
    // v23925 — an arrival the feed says is in the air ('active') read
    // "Scheduled | Prévu" because no state matched it. The words are the
    // board's own for that state (SS.active in fids-core.js).
    'st-en-route':    { en:'En route',    fr:'En vol',        es:'En vuelo',       de:'Unterwegs',        it:'In volo',          pt:'Em voo',           ja:'飛行中',   zh:'飞行中',   ar:'في الطريق' },
    'st-departed':    { en:'Departed',    fr:'Parti',         es:'Despegó',         de:'Gestartet',       it:'Partito',          pt:'Partiu',           ja:'出発済',   zh:'已起飞',   ar:'غادرت' },
    'st-arrived':     { en:'Arrived',     fr:'Arrivé',        es:'Llegó',        de:'Angekommen',       it:'Arrivato',         pt:'Chegou',           ja:'到着済',     zh:'已到达',   ar:'وصلت' },
    'st-delayed':     { en:'Delayed',     fr:'En retard',     es:'Retrasado',      de:'Verspätet',        it:'In ritardo',       pt:'Atrasado',         ja:'遅延',     zh:'延误',     ar:'متأخرة' },
    'st-early':       { en:'Early',       fr:'En avance',     es:'Adelantado',     de:'Verfrüht',         it:'In anticipo',      pt:'Adiantado',        ja:'早着',     zh:'提前',     ar:'مبكر' },

    'st-cancelled':   { en:'Cancelled',   fr:'Annulé',        es:'Cancelado',      de:'Annulliert',       it:'Cancellato',       pt:'Cancelado',        ja:'欠航',     zh:'取消',     ar:'ملغاة' },
    'st-diverted':    { en:'Diverted',    fr:'Dérouté',       es:'Desviado',       de:'Umgeleitet',       it:'Dirottato',        pt:'Desviado',         ja:'目的地変更', zh:'备降', ar:'محوّلة' },
    // v22880 — filtered-board chip
    // Same 9-language table as
    // every other board word, so a filtered monitor speaks whatever the
    // rotation is currently showing instead of a hardcoded EN/FR pair.
    terminal:         { en:'Terminal',      fr:'Terminal',        es:'Terminal',       de:'Terminal',        it:'Terminal',       pt:'Terminal',      ja:'ターミナル', zh:'航站楼',   ar:'المبنى' },
    'f-domestic':      { en:'Domestic',      fr:'Intérieur',       es:'Nacional',       de:'Inland',          it:'Nazionali',      pt:'Doméstico',     ja:'国内線',     zh:'国内',     ar:'داخلي' },
    'f-transborder':   { en:'Transborder',   fr:'Transfrontalier', es:'Transfronterizo', de:'USA-Flüge',    it:'Transfrontaliero', pt:'Transfronteiriço', ja:'米国線', zh:'美国航线', ar:'عبر الحدود' },
    'f-international': { en:'International', fr:'International',   es:'Internacional',  de:'International',   it:'Internazionali', pt:'Internacional', ja:'国際線',     zh:'国际',     ar:'دولي' },
    now:              { en:'Now',         fr:'Maintenant',    es:'Ahora',          de:'Jetzt',            it:'Ora',              pt:'Agora',            ja:'変更',     zh:'现改为',   ar:'الآن', $ctx: 'revised-time' }
  };

  // T(key, lang) — the word in that language. A missing key or language
  // gives '' — never English, never the key's own name (every entry carries
  // all nine languages; tests/board-languages.test.js holds it to that).
  // A key TX lacks falls through to the store, by its camel-case name
  // ('st-expected' -> stExpected): TX is frozen, new words live there.
  function T(key, lang) {
    const entry = TX[key] || (window.BoardStrings && BoardStrings.entry(String(key).replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })));
    if (!entry) return '';
    return entry[lang || 'en'] || '';
  }
  window.fidsT = T;

  // ── Status normalization ────────────────────────────────────────────────
  // Maps raw status strings (from ADB / our data) to the canonical states.
  // v23925 — there are twelve with 'en-route' (the count of ten written here
  // had fallen behind long before); the returns below are the list.
  function normStatus(raw) {
    const s = String(raw || '').toLowerCase().trim();
    if (!s) return 'scheduled';
    if (s === 'cancelled' || s === 'canceled') return 'cancelled';
    if (s === 'diverted') return 'diverted';
    // v23925 — 'gateclosed' is the word the board's own status (adbStatus)
    // carries; without it a feed's "Gate Closed" read "Scheduled | Prévu".
    if (s === 'gate-closed' || s === 'gateclosed' || s === 'closed' || s.includes('gate clos')) return 'gate-closed';
    if (s === 'final-call' || s === 'final' || s.includes('final call') || s.includes('last call')) return 'final-call';
    if (s === 'boarding' || s === 'gate-open' || s === 'now-boarding') return 'boarding';
    if (s === 'active' || s === 'en-route') return 'en-route';   // v23925 — see 'st-en-route'
    // v23968 — 'expected' is an airport's own neutral "Expected", which the
    // adapters now keep (fidsNeutralWord in feed-router.js); it is not a
    // departure, and reads as itself, as on the gate.
    if (s === 'expected') return 'expected';
    if (s === 'departed' || s === 'enroute' || s === 'inair' || s === 'in-air') return 'departed';
    if (s === 'arrived' || s === 'landed' || s === 'at-gate' || s === 'gate') return 'arrived';
    if (s === 'delayed' || s === 'late') return 'delayed';
    if (s === 'early' || s === 'ahead-of-schedule') return 'early';
    if (s === 'on-time' || s === 'ontime' || s === 'on time') return 'on-time';
    return 'scheduled';
  }
  window.fidsNormStatus = normStatus;

  // Format the status cell for a flight. If delayed or revised, show "Now H:MM AM/PM".
  // Returns { html, cssClass } so the renderer can style the cell.
  function formatStatusCell(flight, lang) {
    const st = normStatus(flight && flight.status);
    // Phase 4: with the separate "Revised" column showing the updated time,
    // the Status cell now just shows the localized status word ("Delayed" /
    // "Retardé") instead of duplicating the time as "Now 5:37 PM".
    // Otherwise the localized status word with the matching CSS class
    const cssMap = {
      'cancelled':   '',                              // row gets the red class instead
      'diverted':    '',                              // row gets the red class instead
      'delayed':     'fids-status-delayed',
      'final-call':  'fids-status-final',
      'gate-closed': 'fids-status-gate-closed',
      'boarding':    'fids-status-boarding',
      'departed':    'fids-status-departed',
      'arrived':     'fids-status-arrived',
      'early':       'fids-status-early',
      'en-route':    'fids-status-scheduled',     // v23925 — plain row ink, no new colour
      // Explicit classes so CSS can treat these two differently: On time
      // stays green, Scheduled reverts to the plain row ink, because a green
      // Prévu clashes with the early state.
      'on-time':     'fids-status-ontime',
      'scheduled':   'fids-status-scheduled',
      'expected':    'fids-status-scheduled'   // v23968 — plain row ink, like Scheduled
    };
    // v24120 — an arrival the airport calls Landed reaches the board as
    // 'landed' (it used to be folded into 'arrived' before the board saw
    // it): it is down, so it wears the Arrived row and colour, and it says
    // the airport's own word, Landed, until the airport says Arrived.
    const raw = String((flight && flight.status) || '').toLowerCase().trim();
    const word = (st === 'arrived' && raw === 'landed')
      ? ((window.BoardStrings && BoardStrings.bs('stLanded', lang)) || T('st-arrived', lang))
      : T('st-' + st, lang);
    return {
      html: word,
      cssClass: cssMap[st] || ''
    };
  }
  window.fidsFormatStatus = formatStatusCell;

  // ── Time formatting ─────────────────────────────────────────────────────
  // 12-hour with AM/PM, e.g. "5:28 AM" / "11:42 PM", on a board that leads
  // in English; on any other, the 24-hour "17:28" its language reads
  // (BoardStrings.boardClock24 — a board reads one clock).
  function formatTime12(hhmm) {
    if (!hhmm) return '';
    const m = String(hhmm).match(/^(\d{1,2}):(\d{2})/);
    if (!m) return hhmm;
    let h = parseInt(m[1], 10);
    const mm = m[2];
    if (window.BoardStrings && BoardStrings.boardClock24()) return (h < 10 ? '0' : '') + h + ':' + mm;
    const ampm = h >= 12 ? 'PM' : 'AM'; // i18n-ok: code (only after boardClock24() said the board leads in English)
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + mm + ' ' + ampm;
  }
  window.fidsFormatTime12 = formatTime12;

  // ── WEATHER ICONS ───────────────────────────────────────────────────────
  // v24037 — the Vexels sprite (/logos/weather/sprite.svg, a 25-cell grid)
  // that caught names the animated set doesn't draw is gone: its free use
  // needs a credit and nothing licensed it. Every name the boards produce is
  // in the animated set already; the few that aren't take its nearest icon,
  // and no reading at all draws no icon (it used to draw the sprite's sun).
  const WX_ANIM_ALIAS = {
    'overcast-night': 'overcast', 'thunderstorms-night-rain': 'thunderstorms-rain',
    'thunderstorms': 'thunderstorms-rain', 'wind-cloud': 'wind', 'rain-with-sun': 'rain',
    'light-snow': 'snow', 'tornado': 'wind'
  };

  // ── v24035 — THE WEATHER ICONS' LOOK ──────────────────────────────────
  // Settings page, Weather icons (html[data-fids-wx-icons], set per airport by
  // applyAirportConfigToBoard): 'classic', 'colour', 'solid', or 'daynight'
  // (Colour by day, Solid at night, by the board airport's own sunrise and
  // sunset: html.fids-day / html.fids-night from js/fids-sun.js).
  // v24042 — Day & night is the default: a page with no look stamped yet
  // draws it too, the same as an airport that has chosen nothing.
  //   - The departures and arrivals ROWS take their own two sets, no circle
  //     (v24054; v24086 the flat set in the style of Vecteezy pack 98703,
  //     wxRowHtml below): the white set on a dark row, the colour set on a
  //     light one, picked per row by fids-core.js _fidsRowWxSet: the colour
  //     set wherever white would not hold 3:1 on the row's real ground,
  //     otherwise the side its own ink takes (dark text: colour); a drawing
  //     neither set can show whole there, in the row's ink.
  //   - The GATE screens take a circle: Colour = the colour icon on white,
  //     Solid = the glyph in the airline's brand colour on its deep colour
  //     (fids-core.js _wxDiscPair: WestJet teal on navy).
  //   - Every other surface keeps the Classic icons.
  // Files: logos/weather/<set>/<condition>.svg, built by scripts/wx-icons.
  const WX_LOOK_NAMES = { 'clear-day':1,'clear-night':1,'cloudy':1,'drizzle':1,'extreme-rain':1,'extreme-snow':1,'fog':1,'hail':1,'mist':1,'overcast-day':1,'overcast-night':1,'overcast':1,'partly-cloudy-day':1,'partly-cloudy-night':1,'rain':1,'sleet':1,'snow':1,'thunderstorms-day-rain':1,'thunderstorms-night-rain':1,'thunderstorms-rain':1,'thunderstorms':1,'wind-cloud':1,'wind':1 };
  function wxLook(opts) {
    const root = document.documentElement;
    let v = root.getAttribute('data-fids-wx-icons') || 'daynight';
    if (v === 'daynight') v = root.classList.contains('fids-night') ? 'solid' : 'colour';
    if (v !== 'colour' && v !== 'solid') return '';
    if (opts && opts.row) return 'row';
    return /\/gids(\.html)?$/.test(location.pathname) ? v : '';
  }
  // the gate airline's two colours for the Solid circle (the board's navy
  // and white without one)
  function wxGatePair() {
    try {
      const code = String(window._gateCurrentAirline || document.body.getAttribute('data-gate-airline') || '').trim().toUpperCase();
      if (code && typeof _wxDiscPair === 'function') return _wxDiscPair(code);
    } catch (e) {}
    return { disc: '#033F77', ink: '#FFFFFF' };
  }
  // v24054 — the night circle for the gate airline (fids-core.js _wxNightDisc:
  // the ground under it lifted toward the airline's tint, or a charcoal)
  function wxGateNightDisc() {
    try {
      const code = String(window._gateCurrentAirline || document.body.getAttribute('data-gate-airline') || '').trim().toUpperCase();
      if (typeof _wxNightDisc === 'function') return _wxNightDisc(code);
    } catch (e) {}
    return '#2B2B2A';
  }
  // ── v24054 — THE ROWS WEAR TWO SETS, ONE FOR A DARK ROW, ONE FOR A LIGHT ROW ──
  // v24086 — both are the flat set in the style of Vecteezy pack 98703
  // (licensed), the same shapes in two colourways: the pack's own colours
  // for a dark ground (rows-flat-white/: white clouds, drops, flakes and
  // lines, a #CCCCCC cloud behind, a #F2A844 sun, moon and bolt), and navy
  // for a light ground (rows-flat-color/: #034C76 clouds, drops, flakes and
  // lines, a #307895 cloud behind, a #A0610B sun, moon and bolt). The same
  // drawings as the night set (night-flat/) under the same names, and every
  // row file shares one frame, so a row that changes set never moves
  // (scripts/wx-icons/flat.py).
  //   - The icon is the element's own background: the white file by
  //     default, the colour file where the row is light and every part of
  //     that drawing can be seen there, and where neither can (a sun, moon,
  //     bolt or cloud behind under 3:1: on the darker Delayed yellow, orange
  //     Final call, red Cancelled and the mid-tone teal, cyan, blue and gold
  //     rows) the ink copy: the drawing's own shapes as a mask, each part cut
  //     back from the parts in front of it (rows-flat-ink/, --wxr-m), filled
  //     with the row's text colour (navy on yellow and orange, white on blue
  //     and red).
  //     fids-core.js _fidsRowWxSet decides, icon by icon, on the colour it
  //     really sits on, once per render, and writes data-wx-set=
  //     "white|colour|ink" on the icon (css/display-overrides.css, the
  //     v24054 block). Nothing is redrawn: an operator's new colours
  //     re-render the rows and the icons follow.
  //   - The name comes from the code by fids-core.js _wxAnimIcon, the
  //     mapping the row and night sets share: MET's 'fair' is
  //     a clear sky, 'cloudy' the two clouds (overcast), and the clear and
  //     partly cloudy skies take their night form (moon) while it is dark at
  //     the place the weather is for (js/fids-sun.js, the destination's own
  //     sunrise and sunset; the board's own day or night without one).
  const WX_ROW_WHITE = '/logos/weather/rows-flat-white/';
  const WX_ROW_COLOUR = '/logos/weather/rows-flat-color/';
  const WX_ROW_INK = '/logos/weather/rows-flat-ink/';
  const WX_ROW_NAMES = { 'clear-day':1,'clear-night':1,'cloudy':1,'drizzle':1,'extreme-rain':1,'extreme-snow':1,'fog':1,'hail':1,'lightning-bolt':1,'mist':1,'overcast-day':1,'overcast-night':1,'overcast':1,'partly-cloudy-day-snow':1,'partly-cloudy-day':1,'partly-cloudy-night':1,'rain':1,'sleet':1,'snow':1,'snowflake':1,'sunrise':1,'thermometer-colder':1,'thermometer-warmer':1,'thunderstorms-day-rain':1,'thunderstorms-night-rain':1,'thunderstorms-rain':1,'thunderstorms':1,'tornado':1,'umbrella':1,'wind-cloud':1,'wind':1 };
  // dark at the place the weather is for (an IATA code), else at the board
  function wxRowNight(at) {
    try {
      if (at && window.fidsSun && typeof window.fidsSun.isDay === 'function') {
        const d = window.fidsSun.isDay(at);
        if (d === true || d === false) return !d;
      }
    } catch (e) {}
    return document.documentElement.classList.contains('fids-night');
  }
  // the file a reading draws ('' when it draws none: no reading, an unknown code)
  function wxRowName(code, at) {
    let n = '';
    if (typeof code === 'number' || (typeof code === 'string' && /^\d+$/.test(code))) {
      const c = parseInt(code, 10);
      if (typeof window.TIO_ICON !== 'undefined' && !window.TIO_ICON[c]) return '';
      n = (typeof _wxAnimIcon === 'function') ? _wxAnimIcon(c, wxRowNight(at)) : ((window.TIO_ICON || {})[c] || '');
      // the old Tomorrow.io wind codes (3000-3002): the card's mapping has no
      // wind and reads them as a clear sky; the rows draw the wind drawing,
      // as the code's own table names it
      if (window.TIO_ICON && window.TIO_ICON[c] === 'wind') n = 'wind';
    } else if (typeof code === 'string') {
      n = code;
    }
    if (!WX_ROW_NAMES[n] && WX_ANIM_ALIAS[n]) n = WX_ANIM_ALIAS[n];
    return WX_ROW_NAMES[n] ? n : '';
  }
  function wxRowHtml(name, size) {
    const v = (typeof FIDS_BUILD_TAG !== 'undefined') ? '?v=' + encodeURIComponent(FIDS_BUILD_TAG) : '';
    return '<span class="fids-wx-cell fids-wx-row" data-wxg="' + name + '" aria-hidden="true" style="display:inline-block;width:' + size + 'px;height:' + size + 'px;flex-shrink:0;vertical-align:middle;'
      + '--wxr-w:url(' + WX_ROW_WHITE + name + '.svg' + v + ');--wxr-c:url(' + WX_ROW_COLOUR + name + '.svg' + v + ');'
      + '--wxr-m:url(' + WX_ROW_INK + name + '.svg' + v + ');"></span>';
  }
  function wxLookHtml(look, nameKey, size) {
    const v = (typeof FIDS_BUILD_TAG !== 'undefined') ? '?v=' + encodeURIComponent(FIDS_BUILD_TAG) : '';
    const box = 'display:inline-block;width:' + size + 'px;height:' + size + 'px;flex-shrink:0;object-fit:contain;vertical-align:middle;';
    if (look === 'colour') {
      return '<img class="fids-wx-cell fids-wx-disc" data-wxg="' + nameKey + '" src="/logos/weather/disc-day/' + nameKey + '.svg' + v + '" alt="" aria-hidden="true" style="' + box + '">';
    }
    // v24054 — at night the circle look draws the night icons
    // (logos/weather/night-flat/, v24086 the flat set): the element's round
    // background is the night circle, the icon its ::after on the whole of
    // it, each file's frame being the circle
    // (css/display-overrides.css .fids-wx-line). A Solid chosen by day keeps
    // the glyph below. No element of today's gate layout shows this circle
    // (its header #hdrTemp is hidden); it is wired so the gate and the card
    // agree if one does.
    if (look === 'solid' && document.documentElement.classList.contains('fids-night')) {
      return '<span class="fids-wx-cell fids-wx-disc fids-wx-line" data-wxg="' + nameKey + '" aria-hidden="true" style="' + box
        + '--wxn-disc:' + wxGateNightDisc() + ';--wxn-icon:url(/logos/weather/night-flat/' + nameKey + '.svg' + v + ');"></span>';
    }
    // the circle is the element's own round background; the glyph a mask
    // painted in the brand colour (css/display-overrides.css .fids-wx-pair)
    const pr = wxGatePair();
    return '<span class="fids-wx-cell fids-wx-disc fids-wx-pair" data-wxg="' + nameKey + '" aria-hidden="true" style="' + box
      + '--wx-disc:' + pr.disc + ';--wx-ink:' + pr.ink + ';--wx-glyph:url(/logos/weather/solid-in-disc/' + nameKey + '.svg' + v + ');"></span>';
  }

  // v24054 — the night circle draws the condition's night form, the icon the
  // weather card draws for the same code at night (fids-core.js _wxAnimIcon):
  // a clear sky the moon, not the sun; WMO 3, the whole sky covered, the two
  // clouds the card calls Overcast, not one cloud. TIO_ICON names a code by
  // its day icon; the old Tomorrow.io codes keep that name's night form.
  const WX_NIGHT_FORM = { 'clear-day': 'clear-night', 'partly-cloudy-day': 'partly-cloudy-night', 'overcast-day': 'overcast', 'thunderstorms-day-rain': 'thunderstorms-rain' };
  function wxNightName(code, nameKey) {
    if (!document.documentElement.classList.contains('fids-night')) return nameKey;
    try {
      const c = (typeof code === 'number' || (typeof code === 'string' && /^\d+$/.test(code))) ? parseInt(code, 10) : -1;
      if (c >= 0 && c < 100 && typeof _wxAnimIcon === 'function') {
        const n = _wxAnimIcon(c, true);
        if (WX_LOOK_NAMES[n]) return n;
      }
    } catch (e) {}
    return WX_NIGHT_FORM[nameKey] || nameKey;
  }

  function wxIconHtml(code, size, opts) {
    size = size || 36;
    let nameKey = code;
    // Numeric WMO/Tomorrow.io code → string name via TIO_ICON
    if (typeof code === 'number' || (typeof code === 'string' && /^\d+$/.test(code))) {
      const numKey = parseInt(code, 10);
      if (typeof window.TIO_ICON !== 'undefined' && window.TIO_ICON[numKey]) {
        nameKey = window.TIO_ICON[numKey];
      }
    }
    const _look = wxLook(opts);
    // v24054 — the rows: their two sets (wxRowHtml)
    if (_look === 'row') {
      const rn = wxRowName(code, opts && opts.at);
      if (rn) return wxRowHtml(rn, size);
    } else if (_look && WX_LOOK_NAMES[nameKey]) return wxLookHtml(_look, _look === 'solid' ? wxNightName(code, nameKey) : nameKey, size);
    // v223 — clean animated icon set (same icons the arrival-weather card
    // uses). v24037 — the only set: a name it doesn't draw takes its nearest
    // icon (WX_ANIM_ALIAS); no reading draws nothing.
    if (WX_ANIM_ALIAS[nameKey]) nameKey = WX_ANIM_ALIAS[nameKey];
    const _animSet = { 'clear-day':1,'clear-night':1,'cloudy':1,'drizzle':1,'extreme-rain':1,'extreme-snow':1,'fog':1,'hail':1,'mist':1,'overcast-day':1,'overcast':1,'partly-cloudy-day':1,'partly-cloudy-night':1,'rain':1,'sleet':1,'snow':1,'thunderstorms-day-rain':1,'thunderstorms-rain':1,'wind':1 };
    if (_animSet[nameKey]) {
      // v22674 — data-wx names the icon so CSS can swap in the dark-ink
      // variant on the light row states (Delayed, Final call). This art is
      // drawn for a dark ground — near-white clouds, amber suns — and
      // was right that it 'doesn't go with light'. Callers are scattered
      // across the board, the gate screens and the arrival card and none of
      // them know the row state, so the swap has to happen in CSS, which
      // does. See the -light.svg pairs in the same folder.
      // v23933 — the URL carries the build tag. These files are edited in
      // place (the thunderstorm bolts stopped blinking in v23933) and a board
      // that had cached the old icon kept showing it, so every deploy mints
      // fresh icon URLs, the same as the wordmarks.
      const _wxV = (typeof FIDS_BUILD_TAG !== 'undefined') ? '?v=' + encodeURIComponent(FIDS_BUILD_TAG) : '';
      return '<img class="fids-wx-cell" data-wx="' + nameKey + '" src="/logos/weather/animated/' + nameKey + '.svg' + _wxV + '" alt="" aria-hidden="true" style="'
        + 'display:inline-block;width:' + size + 'px;height:' + size + 'px;'
        + 'flex-shrink:0;object-fit:contain;vertical-align:middle;">';
    }
    return '';
  }
  window.fidsWxIcon = wxIconHtml;
  // v24035 — the weather card asks the same questions (fids-core.js _wxCardIconDir)
  window.fidsWxLook = function (opts) { return wxLook(opts); };
  window.fidsWxGatePair = wxGatePair;
  window.fidsWxGateNightDisc = wxGateNightDisc;

  // ── Per-airport config ─────────────────────────────────────────────────
  // Each airport can have:
  //   theme:      'navy' | 'grey' | 'amber' | 'green' (matches data-fids-theme)
  //   layout:     'left' | 'right' (board-name on which side)
  //   showName:   boolean — show airline name next to logo, default true
  //   logoUrl:    optional custom airport logo image URL (overrides IATA pill)
  //   sub:        airport sub-text (defaults to city name)
  const AIRPORT_CONFIG = {
    'YQM': { theme: 'navy',  layout: 'left',  showName: true, sub: 'Moncton' },
    'YHZ': { theme: 'navy',  layout: 'left',  showName: true, sub: 'Halifax' },
    'YYZ': { theme: 'navy',  layout: 'left',  showName: true, sub: 'Toronto' },
    'YUL': { theme: 'navy',  layout: 'left',  showName: true, sub: 'Montréal' },
    'YOW': { theme: 'navy',  layout: 'left',  showName: true, sub: 'Ottawa' }
  };
  window.fidsAirportConfig = AIRPORT_CONFIG;

  // Apply the per-airport config to <body> so CSS custom properties pick up the theme.
  function applyAirportConfig(iata) {
    const cfg = AIRPORT_CONFIG[iata] || { theme: 'navy', layout: 'left', showName: true, sub: '' };
    document.body.dataset.fidsTheme = cfg.theme;
    document.body.dataset.fidsLayout = cfg.layout;
    document.body.dataset.fidsAirlineName = cfg.showName ? 'on' : 'off';
    return cfg;
  }
  window.fidsApplyAirportConfig = applyAirportConfig;

  // ── Banner render ───────────────────────────────────────────────────────
  // Inline SVGs for the up/down plane icon — used in the board-name circle.
  const PLANE_ICON_UP =
    '<svg viewBox="0 0 24 24" aria-hidden="true">'
    + '<path d="M2.5 19h19v2h-19zM22.07 9.64c-.21-.8-.94-1.28-1.73-1.28-.2 0-.4.03-.59.09L14.76 10 8 3.57 6.55 4.04l4.15 7.18-4.76 1.64L4.16 11.3l-1.06.36 2.23 3.87.04.06 1.11-.38L22.07 9.64z"/>'
    + '</svg>';
  const PLANE_ICON_DOWN =
    '<svg viewBox="0 0 24 24" style="transform:rotate(180deg)" aria-hidden="true">'
    + '<path d="M2.5 19h19v2h-19zM22.07 9.64c-.21-.8-.94-1.28-1.73-1.28-.2 0-.4.03-.59.09L14.76 10 8 3.57 6.55 4.04l4.15 7.18-4.76 1.64L4.16 11.3l-1.06.36 2.23 3.87.04.06 1.11-.38L22.07 9.64z"/>'
    + '</svg>';

  function renderBanner(opts) {
    opts = opts || {};
    const mode = opts.mode || 'departures';   // 'departures' | 'arrivals'
    const lang = opts.lang || 'en';
    const iata = opts.iata || '';
    const cfg = AIRPORT_CONFIG[iata] || {};

    const boardLabel = T(mode, lang);
    const planeIcon  = mode === 'arrivals' ? PLANE_ICON_DOWN : PLANE_ICON_UP;

    // The time in the board's own clock (BoardStrings.boardTime: 5:35 PM on
    // a board led by English, 17:35 on any other)
    // v24042 — through BoardStrings.clockNow: 10:10 on a demo
    const timeStr = BoardStrings.boardTime(BoardStrings.clockNow(new Date()));

    // Airport pill — custom logo if configured, else IATA + city
    let pillContent;
    if (cfg.logoUrl) {
      pillContent = '<img src="' + cfg.logoUrl + '" alt="' + ((window.fidsDisplayIata ? window.fidsDisplayIata(iata) : iata) || '') + '">';
    } else {
      pillContent =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 19h19v2h-19zM22.07 9.64c-.21-.8-.94-1.28-1.73-1.28-.2 0-.4.03-.59.09L14.76 10 8 3.57 6.55 4.04l4.15 7.18-4.76 1.64L4.16 11.3l-1.06.36 2.23 3.87.04.06 1.11-.38L22.07 9.64z"/></svg>'
        + '<div>'
        +   '<div class="fids-iata">' + ((window.fidsDisplayIata ? window.fidsDisplayIata(iata) : iata) || '—') + '</div>'
        + (cfg.sub ? '<div class="fids-airport-sub">' + cfg.sub + '</div>' : '')
        + '</div>';
    }

    return ''
      + '<div class="fids-banner">'
      +   '<div class="fids-banner-time">' + timeStr + '</div>'
      +   '<div class="fids-banner-inner">'
      +     '<div class="fids-board-name">'
      +       '<div class="fids-board-icon">' + planeIcon + '</div>'
      +       '<div class="fids-board-label">' + boardLabel + '</div>'
      +     '</div>'
      +     '<div class="fids-airport-logo' + (cfg.logoUrl ? ' has-custom-img' : '') + '">'
      +       pillContent
      +     '</div>'
      +   '</div>'
      + '</div>';
  }
  window.fidsRenderBanner = renderBanner;

  // ── Table render ──────────────────────────────────────────────────────
  // Renders the full <table> for a list of flights.
  // mode: 'departures' | 'arrivals'
  // flights: array from fids-core's data pipeline
  function renderTable(opts) {
    opts = opts || {};
    const mode = opts.mode || 'departures';
    const lang = opts.lang || 'en';
    const flights = opts.flights || [];

    const isArr = mode === 'arrivals';
    const cols = isArr
      ? ['airline', 'from', 'flight', 'carousel', 'time', 'status']
      : ['airline', 'to', 'weather', 'flight', 'gate', 'time', 'status'];

    let html = '<table class="fids-table"><thead><tr>';
    cols.forEach(c => { html += '<th>' + T(c, lang) + '</th>'; });
    html += '</tr></thead><tbody>';

    flights.forEach(f => {
      const st = normStatus(f.status);
      const rowClass = st === 'cancelled' ? ' class="row-cancelled"'
                     : st === 'diverted'  ? ' class="row-diverted"'
                     : '';
      const stCell = formatStatusCell(f, lang);
      const time12 = formatTime12(f.time);

      html += '<tr' + rowClass + '>';
      cols.forEach(c => {
        html += renderCell(c, f, time12, stCell, lang);
      });
      html += '</tr>';
    });

    html += '</tbody></table>';
    return html;
  }
  window.fidsRenderTable = renderTable;

  // Render a single <td> based on column key.
  function renderCell(col, f, time12, stCell, lang) {
    switch (col) {
      case 'airline':
        return '<td><div class="fids-cell-airline">'
          +    '<div class="fids-airline-logo">' + (f._logoHtml || '') + '</div>'
          +    '<span class="fids-airline-name">' + (f._airlineName || f.airline || '') + '</span>'
          +  '</div></td>';
      case 'to':
      case 'from':
        return '<td>' + (f._cityName || f.dest || f.origin || '') + '</td>';
      case 'weather':
        return '<td><div class="fids-cell-weather">'
          +    wxIconHtml(f._wxCode, 36, { row: true })
          +    '<span>' + (f._wxTemp != null ? f._wxTemp + '°' : '—') + '</span>'
          +  '</div></td>';
      case 'flight':
        return '<td class="fids-cell-flight">' + (f.flight || '') + '</td>';
      case 'gate':
        return '<td>' + (f.gate || '—') + '</td>';
      case 'carousel':
        return '<td>' + (f.carousel || f.belt || '—') + '</td>';
      case 'time':
        return '<td class="fids-cell-time">' + time12 + '</td>';
      case 'status':
        return '<td' + (stCell.cssClass ? ' class="' + stCell.cssClass + '"' : '') + '>' + stCell.html + '</td>';
    }
    return '<td></td>';
  }

  // ── Public init ────────────────────────────────────────────────────────
  // Call this once on page load. It sets up the body data attributes so
  // theming/layout takes effect, but rendering is driven by your existing
  // fids-core.js loop calling renderBanner / renderTable.
  function init(opts) {
    opts = opts || {};
    if (opts.iata) applyAirportConfig(opts.iata);
  }
  window.fidsV2Init = init;

})();
