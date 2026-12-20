// THE FLIGHT LISTS THE REPOSITORY KEEPS AS RECORDINGS, in one plain shape.
// tests/fixtures holds what some fifty airports sent on real days, and each is
// read here with the parser the worker reads that airport with. This is what the
// repository knows of who flies from where to where, and from which gate.
// build.mjs makes the example flights of the Studio out of it, and
// tests/studio-examples.test.js holds every example flight to it.
// Nothing is asked of any network.
import { readFileSync } from 'node:fs';
import * as W from '../../workers/fids-proxy.js';

const DIR = new URL('../../tests/fixtures/', import.meta.url);
const text = (file) => readFileSync(new URL(file, DIR), 'utf8');
const json = (file) => JSON.parse(text(file));

// [file, the worker's parser, the directions it holds, the moment it was kept]
const PAGES = [
  ['aus-arr-sample.xml', 'ausParseFeed', 'arr', '2026-09-05T21:09:00-05:00'],
  ['aus-dep-sample.xml', 'ausParseFeed', 'dep', '2026-09-05T21:09:00-05:00'],
  ['clt-sample.json', 'cltParseFeed', 'dep arr', '2026-09-04T22:00:00-04:00'],
  ['den-sample.json', 'denParseFeed', 'dep arr', '2026-09-05T01:00:00-04:00'],
  ['dtw-arr-sample.json', 'dtwParseFeed', 'arr', '2026-09-04T22:00:00-04:00'],
  ['edi-arr-sample.json', 'ediParseFeed', 'arr', '2026-09-05T00:30:00Z'],
  ['iah-arr-sample.json', 'parseIahFeed', 'arr', '2026-09-06T01:15:42-05:00'],
  ['iah-dep-sample.json', 'parseIahFeed', 'dep', '2026-09-06T01:15:42-05:00'],
  ['jfk-arr-sample.json', 'parseJfkFeed', 'arr', '2026-09-06T03:20:00-04:00'],
  ['jfk-dep-sample.json', 'parseJfkFeed', 'dep', '2026-09-06T03:20:00-04:00'],
  ['kef-sample.json', 'kefParseFeed', 'dep arr', '2026-09-05T00:30:00Z'],
  ['las-sample.json', 'lasParseFeed', 'dep arr', '2026-09-05T01:00:00-04:00'],
  ['lhr-sample.json', 'lhrParseFeed', 'dep arr', '2026-09-05T05:00:00+01:00'],
  ['man-arr-sample.json', 'manParseFeed', 'arr', '2026-09-05T00:30:00Z'],
  ['mci-arr-sample.json', 'mciParseFeed', 'arr', '2026-09-04T22:00:00-04:00'],
  ['mco-arr-sample.json', 'mcoParseFeed', 'arr', '2026-09-06T02:11:21-04:00'],
  ['mco-dep-sample.json', 'mcoParseFeed', 'dep', '2026-09-06T02:11:21-04:00'],
  ['mia-arr-sample.xml', 'miaParseFeed', 'arr', '2026-09-06T02:06:00-04:00'],
  ['mia-dep-sample.xml', 'miaParseFeed', 'dep', '2026-09-06T02:06:00-04:00'],
  ['msp-arr-sample.html', 'mspParsePage', 'arr', '2026-09-05T21:10:00-05:00'],
  ['msp-dep-sample.html', 'mspParsePage', 'dep', '2026-09-05T21:10:00-05:00'],
  ['msy-sample.json', 'msyParseFeed', 'arr', '2026-09-04T22:00:00-04:00'],
  ['ord-sample.json', 'ordParseFeed', 'arr', '2026-09-05T01:00:00-04:00'],
  ['pdx-sample.json', 'pdxParseFeed', 'dep arr', '2026-09-04T22:00:00-07:00'],
  ['phl-sample.html', 'phlParsePage', 'dep arr', '2026-09-05T01:00:00-04:00'],
  ['phx-sample.json', 'phxParseFeed', 'dep arr', '2026-09-05T23:08:00-07:00'],
  ['rdu-arr-sample.html', 'rduParsePage', 'arr', '2026-09-05T22:10:00-04:00'],
  ['rdu-dep-sample.html', 'rduParsePage', 'dep', '2026-09-05T22:10:00-04:00'],
  ['san-arr-sample.json', 'sanParseFeed', 'arr', '2026-09-04T22:00:00-07:00'],
  ['sea-arr-sample.html', 'seaParsePage', 'arr', '2026-09-04T22:00:00-07:00'],
  ['sea-dep-sample.html', 'seaParsePage', 'dep', '2026-09-04T22:00:00-07:00'],
  ['sea-rows-arr-2026-10-12.html', 'seaParsePage', 'arr', '2026-10-12T14:45:00-07:00'],
  ['sea-rows-dep-2026-10-12.html', 'seaParsePage', 'dep', '2026-10-12T14:45:00-07:00'],
  ['sfo-sample.json', 'sfoParseFeed', 'dep arr', '2026-09-04T22:00:00-07:00'],
  ['slc-arr-sample.html', 'slcParsePage', 'arr', '2026-09-05T20:15:00-06:00'],
  ['slc-dep-sample.html', 'slcParsePage', 'dep', '2026-09-05T20:15:00-06:00'],
  ['ydf-page-sample.html', 'parseYdfPage', 'dep arr', '2026-09-05T23:30:00-02:30'],
  ['yeg-arr-sample.html', 'yegParseBoard', 'arr', '2026-09-04T22:00:00-06:00'],
  ['yeg-dep-sample.html', 'yegParseBoard', 'dep', '2026-09-04T22:00:00-06:00'],
  ['yfc-arr-sample.html', 'yfcParseBoard', 'arr', '2026-09-04T23:30:00-03:00'],
  ['yfc-dep-sample.html', 'yfcParseBoard', 'dep', '2026-09-04T23:30:00-03:00'],
  ['yhm-sample-2026-09.html', 'yhmParseBoard', 'dep arr', '2026-09-04T22:00:00-04:00'],
  ['yhm-sample.html', 'yhmParseBoard', 'dep arr', '2026-11-18T10:41:00-05:00'],
  ['yka-arr-sample.json', 'parseYkaFeed', 'arr', '2026-09-05T23:06:00-07:00'],
  ['yka-dep-sample.json', 'parseYkaFeed', 'dep', '2026-09-05T23:06:00-07:00'],
  ['yka-flights-arr-2026-11-18.json', 'parseYkaFeed', 'arr', '2026-11-18T07:44:00-08:00'],
  ['yka-flights-dep-2026-11-18.json', 'parseYkaFeed', 'dep', '2026-11-18T07:44:00-08:00'],
  ['ylw-arr-sample.json', 'ylwParseFeed', 'arr', '2026-09-04T22:00:00-07:00'],
  ['ymm-arr-sample.json', 'ymmParseFeed', 'arr', '2026-09-06T00:08:00-06:00'],
  ['ymm-dep-sample.json', 'ymmParseFeed', 'dep', '2026-09-06T00:08:00-06:00'],
  ['yow-feed-sample.json', 'yowParseFeed', 'dep arr', '2026-09-04T23:30:00-03:00'],
  ['yqr-arr-sample.html', 'yqrParsePage', 'arr', '2026-09-04T22:00:00-06:00'],
  ['yqt-arr-arrived-sample.html', 'parseYqtPage', 'arr', '2026-09-05T22:11:00-04:00'],
  ['yqt-arr-sample.html', 'parseYqtPage', 'arr', '2026-09-05T22:11:00-04:00'],
  ['yqt-dep-sample.html', 'parseYqtPage', 'dep', '2026-09-05T22:11:00-04:00'],
  ['yqx-arr-sample.html', 'parseYqxPage', 'arr', '2026-09-06T03:30:00-02:30'],
  ['yqx-dep-sample.html', 'parseYqxPage', 'dep', '2026-09-06T03:30:00-02:30'],
  ['yqy-feed-departed-sample.json', 'yqyParseFeed', 'dep arr', '2026-09-06T03:06:00-03:00'],
  ['yqy-feed-sample.json', 'yqyParseFeed', 'dep arr', '2026-09-06T03:06:00-03:00'],
  ['ysj-page-sample.html', 'ysjParsePage', 'dep arr', '2026-09-04T23:30:00-03:00'],
  ['yvr-sample.json', 'yvrParseFeed', 'dep arr', '2026-09-04T22:00:00-07:00'],
  ['yxe-arr-sample.html', 'yxeParsePage', 'arr', '2026-09-05T20:10:00-06:00'],
  ['yxe-dep-sample.html', 'yxeParsePage', 'dep', '2026-09-05T20:10:00-06:00'],
  ['yxs-feed-evening-sample.json', 'parseYxsPanels', 'dep arr', '2026-09-05T21:49:00-07:00'],
  ['yxs-feed-sample.json', 'parseYxsPanels', 'dep arr', '2026-09-05T23:07:00-07:00'],
  ['yxx-arr-sample.json', 'yxxParseFeed', 'arr', '2026-09-04T22:00:00-07:00'],
  ['yyc-sample.json', 'yycParseFeed', 'dep arr', '2026-09-04T22:00:00-06:00'],
  ['yyg-page-0306-sample.html', 'parseYygPage', 'dep arr', '2026-09-06T03:06:00-03:00'],
  ['yyg-page-sample.html', 'parseYygPage', 'dep arr', '2026-09-06T01:45:00-03:00'],
  ['yyj-feed-sample.json', 'yyjParseFeed', 'dep arr', '2026-09-05T19:09:00-07:00'],
  ['yyt-arr-sample.html', 'yytParseTable', 'arr', '2026-09-04T23:30:00-03:00'],
  ['yyt-dep-sample.html', 'yytParseTable', 'dep', '2026-09-04T23:30:00-03:00'],
  ['yzf-dot-sample.html', 'parseYzfDotPage', 'dep arr', '2026-09-06T00:08:00-06:00'],
  ['yzf-page-late-sample.html', 'parseYzfPage', 'dep arr', '2026-09-03T23:55:00-06:00'],
  ['yzf-page-sample.html', 'parseYzfPage', 'dep arr', '2026-09-06T00:08:00-06:00'],
  ['zrh-sample-2026-09-06.json', 'zrhParseFeed', 'dep arr', '2026-09-06T08:17:56+02:00']
];
// the rows as the worker served them
const SERVED = [
  ['yhz-departures-2026-11-07T1745Z.json', 'departures', 'dep', 'YHZ'], ['yhz-arrivals-2026-11-07T1745Z.json', 'arrivals', 'arr', 'YHZ'],
  ['yow-departures-2026-11-07T1804Z.json', 'departures', 'dep', 'YOW'], ['yow-arrivals-2026-11-07T1804Z.json', 'arrivals', 'arr', 'YOW'],
  ['fararr-2026-10-04/ydf-arr.json', 'arrivals', 'arr', 'YDF'], ['fararr-2026-10-04/yow-arr.json', 'arrivals', 'arr', 'YOW'], ['fararr-2026-10-04/yyc-arr.json', 'arrivals', 'arr', 'YYC'],
  ['sea-codeshare-2026-10-12.json', 'departures', 'dep', 'SEA'], ['sea-codeshare-2026-10-12.json', 'arrivals', 'arr', 'SEA']
];
// Moncton, as the airport sent it and as the worker kept it
const MONCTON = [
  ['yqm-cyqm-2026-09-28-2222-departures.json', 'dep'], ['yqm-cyqm-2026-09-28-2222-arrivals.json', 'arr'],
  ['yqm-cyqm-2026-09-30-0908-departures.json', 'dep'], ['yqm-cyqm-2026-09-30-0908-arrivals.json', 'arr'],
  ['yqm-worker-2026-10-02-1935-departures.json', 'dep'], ['yqm-worker-2026-10-02-1935-arrivals.json', 'arr'],
  ['yqm-worker-2026-12-07-1046-departures.json', 'dep'], ['yqm-worker-2026-12-07-1046-arrivals.json', 'arr'],
  ['yqm-worker-2026-12-07-1324-departures.json', 'dep'], ['yqm-worker-2026-12-07-1324-arrivals.json', 'arr'],
  ['yqm-worker-2026-12-13-1312-departures.json', 'dep']
];

// every row: { home, dir: 'dep' | 'arr', no: 'AC647', far: 'YYZ', gate, belt, type, at: 'HH:MM', file }
export function recordings() {
  const out = [];
  const clean = (v) => String(v == null ? '' : v).trim().toUpperCase();
  const add = (file, home, dir, no, far, gate, belt, type, at) => {
    no = clean(no).replace(/\s+/g, ''); far = clean(far);
    if (!/^([A-Z][A-Z0-9]|[0-9][A-Z])[0-9]{1,4}$/.test(no) || !/^[A-Z]{3}$/.test(far) || far === home) return;
    const place = (v) => (/^[A-Z0-9]{1,4}$/.test(clean(v)) ? clean(v).replace(/^0+(?=[0-9])/, '') : '');
    out.push({ home, dir, no, far, gate: place(gate), belt: place(belt), type: clean(type), at: (/\d\d:\d\d/.exec(at || '') || [''])[0], file });
  };
  // a row in the shape every parser of the worker answers in
  const rows = (file, home, dir, list) => (list || []).filter(Boolean).forEach((r) => {
    if (/codeshared/i.test(r.codeshareStatus || '')) return;     // (the same aircraft under another number)
    const here = (dir === 'dep' ? r.departure : r.arrival) || {}, there = (dir === 'dep' ? r.arrival : r.departure) || {};
    add(file, home, dir, r.number, (there.airport || {}).iata, here.gate, here.baggageBelt, (r.aircraft || {}).modelCode || (r.aircraft || {}).iata, (here.scheduledTime || {}).local);
  });
  const log = console.log;
  console.log = () => {};                                        // (the parsers speak while they read)
  try {
    for (const [file, parser, dirs, at] of PAGES) for (const d of dirs.split(' ')) rows(file, file.slice(0, 3).toUpperCase(), d, W[parser](text(file), d, Date.parse(at)));
    for (const [file, key, dir, home] of SERVED) rows(file, home, dir, json(file)[key]);
    { const b = json('bos-sample.json'); for (const d of ['dep', 'arr']) rows('bos-sample.json', 'BOS', d, W.bosParseFeed(JSON.stringify(b[d]), d, Date.parse('2026-09-05T01:00:00-04:00'))); }
    { const b = json('dub-sample.json'); for (const d of ['dep', 'arr']) rows('dub-sample.json', 'DUB', d, W.dubParseRows(b[d] || [], d)); }
    for (const home of ['DCA', 'IAD']) for (const d of ['dep', 'arr']) rows('dca-sample.json', home, d, W.mwaaParseFeed(text('dca-sample.json'), d, home, Date.parse('2026-09-05T00:30:00Z')));
    const late = Date.parse('2026-09-04T23:30:00-03:00');
    rows('yhz-departures-sample.html', 'YHZ', 'dep', W.yhzParseBoard(text('yhz-departures-sample.html'), true, late));
    rows('yhz-arrivals-sample.html', 'YHZ', 'arr', W.yhzParseBoard(text('yhz-arrivals-sample.html'), false, late));
    rows('yqb-hits-sample.json', 'YQB', 'dep', W.yqbParseHits(text('yqb-hits-sample.json'), 'dep'));
    for (const t of ['domestic', 'international']) for (const [d, name] of [['dep', 'departure'], ['arr', 'arrival']]) {
      const file = 'syd-' + name + '-' + t + '-today.json';
      rows(file, 'SYD', d, W.sydParseFeed(text(file), d, Date.parse('2026-09-15T02:15:00+10:00')));
    }
  } finally { console.log = log; }
  for (const [file, dir] of MONCTON) for (const r of json(file)) add(file, 'YQM', dir, r.flightId, r.airportCode, r.gate, '', '', '');
  { const j = json('yyc-2026-09-28-turns.json');
    for (const [key, dir] of [['departures', 'dep'], ['arrivals', 'arr']]) for (const r of j[key]) add('yyc-2026-09-28-turns.json', 'YYC', dir, r[0], r[4], r[1], '', r[5], ''); }
  for (const file of ['yyz-arr-2026-11-02-1918.json', 'yyz-dep-operator-sample.json', 'fararr-2026-10-04/yyz-dep-capture.json']) {
    for (const r of json(file).list) add(file, 'YYZ', r.type === 'ARR' ? 'arr' : 'dep', r.id2, r.routes[0].code, r.gate, r.carousel, '', r.schTime.slice(11));
  }
  for (const file of ['yul-operator-sample.json', 'fararr-2026-10-04/yul-arr.json']) {
    for (const r of json(file).list) add(file, 'YUL', r.ArrivalOrDeparture === 'A' ? 'arr' : 'dep', r.PublicDisplayFlightNumber, r.AirportIataCode, r.TerminalGate, '', '', r.ScheduledTime.slice(11));
  }
  // (a gate marked synth is a guess of the recorder, not of the airport)
  for (const r of json('fararr-2026-10-04/yhu-arr.json').list) add('fararr-2026-10-04/yhu-arr.json', 'YHU', 'arr', r.flightId.airlineDesignator.iata + r.flightId.flightNumber, r.flightState.route.stops[0].iata, '', r.flightState.properties.carousel, '', r.flightState.scheduledTime.slice(11));
  // ONE AIRCRAFT UNDER SEVERAL NUMBERS. Some airports list a flight once for each
  // airline that sells it and do not say so: the same place, gate and minute on
  // one list. The lowest number is the one that flies (DL143, not AF8992). The
  // two airlines below write such numbers from 5000 on, and 7600 to 7699 is an
  // Air Canada flight that PAL Airlines flies: sold as AC7672, never as PB7672.
  // The companies of LATAM all sell under LA.
  const under = (r) => /^(KL|AF)[5-9]\d{3}$|^PB76\d\d$|^(JJ|4C)\d/.test(r.no);
  const one = {};
  for (const r of out) {
    if (!r.at || under(r)) continue;
    const k = [r.file, r.home, r.dir, r.far, r.gate, r.at].join(), n = Number(r.no.slice(2));
    if (!one[k] || n < one[k].n || (n === one[k].n && r.no > one[k].no)) one[k] = { no: r.no, n };
  }
  return out.filter((r) => !under(r) && (!r.at || one[[r.file, r.home, r.dir, r.far, r.gate, r.at].join()].no === r.no));
}
