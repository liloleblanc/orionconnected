// Made-up flights for a departures board drawn in a test or a picture, in the
// shape the server hands them out: every kind of row (departed, gate closed,
// final call, boarding, early, on time, delayed, cancelled, diverted, a gate
// change), airlines with a lettering and with none, long names of airlines and
// of places. The numbers are 9000 and up: no airline flies them. A gate change
// is one the board remembers (settings-page.mjs puts it there for AC9011).
const ZONES = { YQM: 'America/Moncton', SYD: 'Australia/Sydney', YYC: 'America/Edmonton', YXX: 'America/Vancouver', YOW: 'America/Toronto' };
const AIRLINES = { AC: 'Air Canada', PD: 'Porter Airlines', WS: 'WestJet', UA: 'United Airlines', QF: 'Qantas', VA: 'Virgin Australia', JQ: 'Jetstar', NZ: 'Air New Zealand', PJ: 'Air Saint-Pierre', S4: 'SATA Azores Airlines', TS: 'Air Transat', F8: 'Flair Airlines', FJ: 'Fiji Airways', SQ: 'Singapore Airlines' };
const PLACES = { YYZ: 'Toronto', YTZ: 'Toronto', YUL: 'Montreal', YVR: 'Vancouver', YYC: 'Calgary', YHZ: 'Halifax', YWG: 'Winnipeg', YOW: 'Ottawa', YQB: 'Quebec', EWR: 'Newark', FSP: 'St Pierre', PDL: 'Ponta Delgada', YDF: 'Deer Lake', YXE: 'Saskatoon', MEL: 'Melbourne', BNE: 'Brisbane', PER: 'Perth', ADL: 'Adelaide', OOL: 'Gold Coast', CBR: 'Canberra', HBA: 'Hobart', AKL: 'Auckland', SIN: 'Singapore', NAN: 'Nadi', SFO: 'San Francisco' };
// airline, number, where, status, minutes from now, revised, gate, belt
const CANADA = {
  dep: [['AC', 9001, 'YYZ', 'departed', -24, -18, '4'], ['PD', 9002, 'YTZ', 'GateClosed', 7, null, '3'], ['UA', 9003, 'EWR', 'Final', 14, null, '1'], ['AC', 9004, 'YUL', 'Boarding', 26, null, '4'], ['WS', 9005, 'YYC', 'Boarding', 31, null, '2'],
    ['PD', 9006, 'YOW', 'scheduled', 52, 40, '3'], ['AC', 9007, 'YQB', 'scheduled', 64, 50, '5'], ['AC', 9008, 'YYZ', 'delayed', 78, 125, '4'], ['PJ', 9009, 'FSP', 'scheduled', 90, null, '6'], ['S4', 9010, 'PDL', 'scheduled', 102, null, '1'],
    ['AC', 9011, 'YHZ', 'scheduled', 115, null, '2'], ['F8', 9012, 'YWG', 'scheduled', 127, null, '5'], ['WS', 9013, 'YXE', 'cancelled', 138, null, '1'], ['TS', 9014, 'YUL', 'scheduled', 149, null, '3'], ['PD', 9015, 'YDF', 'scheduled', 160, null, '4'], ['AC', 9016, 'YVR', 'Diverted', 171, null, '2'], ['WS', 9017, 'YYC', 'scheduled', 182, null, '6']],
  arr: [['AC', 9101, 'YYZ', 'arrived', -16, -20, '4', '1'], ['PD', 9102, 'YOW', 'arrived', -9, null, '3', '2'], ['WS', 9103, 'YYC', 'scheduled', 22, null, '1', '1'], ['S4', 9104, 'PDL', 'scheduled', 37, null, '2', '2'], ['AC', 9105, 'YUL', 'delayed', 51, 96, '4', '1'], ['PJ', 9106, 'FSP', 'scheduled', 66, 52, '6', '2'], ['UA', 9107, 'EWR', 'cancelled', 81, null, '1', '1'], ['F8', 9108, 'YWG', 'scheduled', 95, null, '5', '2'], ['AC', 9109, 'YHZ', 'scheduled', 108, null, '2', '1'], ['TS', 9110, 'YUL', 'scheduled', 122, 111, '3', '2'], ['PD', 9111, 'YTZ', 'scheduled', 137, null, '3', '1']]
};
const SYDNEY = {
  dep: [['QF', 9001, 'MEL', 'departed', -24, -18, '4'], ['VA', 9002, 'OOL', 'GateClosed', 7, null, '36'], ['JQ', 9003, 'BNE', 'Final', 14, null, '52'], ['QF', 9004, 'SIN', 'Boarding', 26, null, '8'], ['NZ', 9005, 'AKL', 'Boarding', 31, null, '55'],
    ['VA', 9006, 'PER', 'scheduled', 52, 40, '38'], ['QF', 9007, 'CBR', 'scheduled', 64, 50, '11'], ['JQ', 9008, 'MEL', 'delayed', 78, 125, '54'], ['FJ', 9009, 'NAN', 'scheduled', 90, null, '31'], ['SQ', 9010, 'SIN', 'scheduled', 102, null, '57'],
    ['AC', 9011, 'YVR', 'scheduled', 115, null, '50'], ['UA', 9012, 'SFO', 'scheduled', 127, null, '59'], ['VA', 9013, 'BNE', 'cancelled', 138, null, '33'], ['QF', 9014, 'ADL', 'scheduled', 149, null, '5'], ['JQ', 9015, 'HBA', 'scheduled', 160, null, '53'], ['NZ', 9016, 'AKL', 'Diverted', 171, null, '56'], ['QF', 9017, 'PER', 'scheduled', 182, null, '9']],
  arr: [['QF', 9101, 'MEL', 'arrived', -16, -20, '4', '3'], ['VA', 9102, 'BNE', 'arrived', -9, null, '36', '5'], ['JQ', 9103, 'OOL', 'scheduled', 22, null, '52', '7'], ['FJ', 9104, 'NAN', 'scheduled', 37, null, '31', '9'], ['NZ', 9105, 'AKL', 'delayed', 51, 96, '55', '2'], ['VA', 9106, 'PER', 'scheduled', 66, 52, '38', '5'], ['QF', 9107, 'CBR', 'cancelled', 81, null, '11', '3'], ['SQ', 9108, 'SIN', 'scheduled', 95, null, '57', '8'], ['UA', 9109, 'SFO', 'scheduled', 108, null, '59', '4'], ['QF', 9110, 'ADL', 'scheduled', 122, 111, '5', '3'], ['JQ', 9111, 'HBA', 'scheduled', 137, null, '53', '7']]
};
const pad = (n) => String(n).padStart(2, '0');
function ahead(code, ms) {
  const said = new Intl.DateTimeFormat('en-US', { timeZone: ZONES[code], timeZoneName: 'longOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName').value;
  const m = /GMT([+-])(\d\d):(\d\d)/.exec(said);
  return m ? (m[1] === '-' ? -1 : 1) * (60 * m[2] + +m[3]) : 0;
}
/** The moment it is `clock` at that airport, on a quiet Wednesday of January. */
export function clockAt(code, clock, day = '2027-01-13') {
  const ms = Date.parse(day + 'T' + clock + ':00Z');
  return ms - ahead(code, ms) * 60000;
}
export function flights(code, direction, now) {
  const dep = direction === 'Departure', off = ahead(code, now);
  const time = (min) => {
    const ms = now + min * 60000, say = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ':00', a = Math.abs(off);
    return { utc: say(ms) + '+00:00', local: say(ms + off * 60000) + (off < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + ':' + pad(a % 60) };
  };
  const row = ([al, number, where, status, sched, revised, gate, belt]) => {
    const airline = { iata: al, icao: null, name: AIRLINES[al] };
    const here = { airport: { iata: code, icao: null, name: code }, gate, scheduledTime: time(sched), airline, quality: ['Live'] };
    if (revised != null) here.revisedTime = time(revised);
    if (belt) here.baggageBelt = belt;
    const there = { airport: { iata: where, icao: null, name: PLACES[where] }, scheduledTime: time(sched), airline, quality: ['Live'] };
    return { number: al + number, callSign: null, status, codeshareStatus: 'IsOperator', isCargo: false, airline, departure: dep ? here : there, arrival: dep ? there : here };
  };
  const list = (code === 'SYD' ? SYDNEY : CANADA)[dep ? 'dep' : 'arr'].map(row);
  return dep ? { departures: list } : { arrivals: list };
}
