// The day a dateless airport board starts on (Halifax, Fredericton).
//
// Halifax and Fredericton print times with no dates. On Dec 20 2026 two
// things went wrong at night, both seen on the live pages:
//   - at 23:55 the Halifax departures page listed only Dec 21 (05:00 to
//     22:05). Dated Dec 20 they were all behind us: the board showed no
//     departures and the gate screens no flights, until midnight;
//   - at 23:58 the arrivals page still had 23:50 and 23:59 at the top
//     (delayed to 01:16 and 01:04), then 00:05 onward. Just after midnight,
//     dated Dec 21, those two came out 24 hours ahead and pushed every row
//     after them into Dec 22.
// The rows below are made here in the shape of each page, not copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yhzParseBoard, yfcParseBoard } from '../workers/fids-proxy.js';

// Halifax wall clock in December (AST, UTC-4) as an instant.
const AST = (d, hh, mm) => Date.UTC(2026, 11, d, hh + 4, mm);
const dayOf = (local) => local.slice(0, 10);

function yhzRow(code, num, city, exp, act, status) {
  return '<tr class="table-row ' + status.toLowerCase().replace(/\s+/g, '') + '">' +
    '<td headers="carrier" class="carrier"><span><i class="icon-carrier icon-' + code + '" data-code="' + code + '"></i></span></td>' +
    '<td headers="flight-number" class="number"><span>' + num + '</span></td>' +
    '<td headers="flight-from" class="location"><span>' + city + '</span></td>' +
    '<td headers="expected-time" class="expected-time"><span>' + exp + '</span></td>' +
    '<td headers="actual-time" class="actual-time"><span>' + act + '</span></td>' +
    '<td headers="gate" class="gate"><span><span class="tracker-label">Gate: </span>12</span></td>' +
    '<td headers="flight-status" class="status"><span>' + status + '</span></td></tr>';
}
const page = (rows) => '<table><tbody>' + rows.join('') + '</tbody></table>';

test('Halifax departures at 23:55: a page of tomorrow only is dated tomorrow', () => {
  const html = page([
    yhzRow('AC', '2057', 'Toronto (YYZ)', '05:00', '05:00', 'ON TIME'),
    yhzRow('WS', '603', 'Toronto (YYZ)', '06:00', '06:00', 'ON TIME'),
    yhzRow('PD', '2492', 'Ottawa (YOW)', '12:05', '12:05', 'ON TIME'),
    yhzRow('AC', '7708', 'Goose Bay', '20:35', '20:35', 'ON TIME'),
    yhzRow('F8', '653', 'Toronto (YYZ)', '22:05', '22:05', 'ON TIME')
  ]);
  const f = yhzParseBoard(html, true, AST(20, 23, 55));
  assert.equal(f.length, 5);
  for (const x of f) assert.equal(dayOf(x.departure.scheduledTime.local), '2026-12-21', x.number);
  assert.ok(f.every((x) => x._yhzTs > AST(20, 23, 55)), 'nothing on the page is behind us');
});

test('Halifax arrivals just after midnight: the late ones stay on last night', () => {
  const html = page([
    yhzRow('PD', '211', 'Toronto (YYZ)', '23:50', '01:16', 'DELAYED'),
    yhzRow('PD', '758', 'Cancun', '23:59', '01:04', 'DELAYED'),
    yhzRow('AC', '2050', 'Montreal (YUL)', '00:05', '00:42', 'DELAYED'),
    yhzRow('WS', '800', 'Toronto (YYZ)', '01:55', '01:45', 'ON TIME'),
    yhzRow('PD', '2426', "St. John's", '08:45', '08:45', 'ON TIME'),
    yhzRow('2T', '801', 'Bermuda', '11:55', '11:55', 'ON TIME')
  ]);
  const f = yhzParseBoard(html, false, AST(21, 0, 5));
  const at = (n) => f.find((x) => x.number === n).arrival;
  assert.equal(dayOf(at('PD211').scheduledTime.local), '2026-12-20');
  assert.equal(dayOf(at('PD758').scheduledTime.local), '2026-12-20');
  assert.equal(dayOf(at('AC2050').scheduledTime.local), '2026-12-21');
  assert.equal(dayOf(at('2T801').scheduledTime.local), '2026-12-21');
  // the late one lands after midnight: its new time is on Dec 21
  assert.equal(dayOf(at('PD211').revisedTime.local), '2026-12-21');
  assert.equal(at('PD211').revisedTime.local.slice(11, 16), '01:16');
});

test('Halifax before midnight: the same arrivals page reads as it always did', () => {
  const html = page([
    yhzRow('PD', '211', 'Toronto (YYZ)', '23:50', '01:16', 'DELAYED'),
    yhzRow('AC', '2050', 'Montreal (YUL)', '00:05', '00:42', 'DELAYED'),
    yhzRow('PD', '2426', "St. John's", '08:45', '08:45', 'ON TIME')
  ]);
  const f = yhzParseBoard(html, false, AST(20, 23, 58));
  const at = (n) => f.find((x) => x.number === n).arrival;
  assert.equal(dayOf(at('PD211').scheduledTime.local), '2026-12-20');
  assert.equal(dayOf(at('AC2050').scheduledTime.local), '2026-12-21');
  assert.equal(dayOf(at('PD2426').scheduledTime.local), '2026-12-21');
});

test('Halifax at midday: a morning flight still listed keeps today', () => {
  const html = page([
    yhzRow('AC', '7674', 'Ottawa (YOW)', '10:30', '10:30', 'CANCELLED'),
    yhzRow('PD', '2492', 'Ottawa (YOW)', '12:05', '12:05', 'ON TIME'),
    yhzRow('F8', '653', 'Toronto (YYZ)', '22:05', '22:05', 'ON TIME'),
    yhzRow('AC', '2057', 'Toronto (YYZ)', '05:00', '05:00', 'ON TIME')
  ]);
  const f = yhzParseBoard(html, true, AST(21, 12, 0));
  const dep = (n) => f.find((x) => x.number === n).departure.scheduledTime.local;
  assert.equal(dayOf(dep('AC7674')), '2026-12-21');
  assert.equal(dayOf(dep('F8653')), '2026-12-21');
  assert.equal(dayOf(dep('AC2057')), '2026-12-22', 'after the walk crosses midnight');
});

test('Halifax in the evening: one stale morning row does not move the whole board', () => {
  const html = page([
    yhzRow('AC', '7674', 'Ottawa (YOW)', '06:00', '06:00', 'CANCELLED'),
    yhzRow('PD', '2429', "St. John's", '21:05', '21:05', 'ON TIME'),
    yhzRow('F8', '653', 'Toronto (YYZ)', '22:05', '22:05', 'ON TIME')
  ]);
  const f = yhzParseBoard(html, true, AST(20, 21, 0));
  assert.equal(dayOf(f.find((x) => x.number === 'F8653').departure.scheduledTime.local), '2026-12-20');
});

// Fredericton: <tr class="arrivals"> rows of six cells (airline, number,
// city, time, new time, status), on both of its pages.
function yfcRow(airline, num, city, time, act, status) {
  return '<tr class="arrivals"><td>' + airline + '</td><td>' + num + '</td><td>' + city + '</td><td>' + time + '</td><td>' + act + '</td><td>' + status + '</td></tr>';
}

test('Fredericton departures late at night: a page of tomorrow is dated tomorrow', () => {
  const html = '<table>' + [
    yfcRow('Air Canada', '8901', 'Toronto', '05:45', '05:45', 'On Time'),
    yfcRow('Porter Airlines', '2404', 'Ottawa', '07:10', '07:10', 'On Time'),
    yfcRow('Air Canada', '8913', 'Montreal', '17:30', '17:30', 'On Time')
  ].join('') + '</table>';
  const f = yfcParseBoard(html, 'dep', AST(20, 23, 30));
  assert.equal(f.length, 3);
  for (const x of f) assert.ok(x._authTs > AST(20, 23, 30), 'nothing behind us');
});

test('Fredericton arrivals just after midnight: the late one stays on last night', () => {
  const html = '<table>' + [
    yfcRow('Air Canada', '8920', 'Toronto', '23:40', '00:50', 'Delayed'),
    yfcRow('Porter Airlines', '2403', 'Ottawa', '09:15', '09:15', 'On Time'),
    yfcRow('Air Canada', '8914', 'Montreal', '13:05', '13:05', 'On Time')
  ].join('') + '</table>';
  const f = yfcParseBoard(html, 'arr', AST(21, 0, 10));
  const ts = (n) => f.find((x) => String(x.number).endsWith(n))._authTs;
  assert.equal(ts('8920'), AST(20, 23, 40));
  assert.equal(ts('2403'), AST(21, 9, 15));
  assert.equal(ts('8914'), AST(21, 13, 5));
});
