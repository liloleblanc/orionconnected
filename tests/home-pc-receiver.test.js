'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE HOME PC RECEIVER AND THE POWER KEY RECORDER (stream-server/home-pc).
//
// The receiver listens to aircraft on the PC that streams the boards. This file
// guards what a reader of the repository can check:
//   · the program has no network, gets no position and cannot power the antenna;
//   · it yields to the streams;
//   · it is built from one pinned, checked download;
//   · the installer brings no web server and restarts nothing of the streams;
//   · fids-planes reads what readsb writes, and says so when there is nothing;
//   · the recorder hands over power keys only and the rule ignores one key only;
//   · the gain is fixed, and a watchdog wakes the receiver when the stick goes
//     quiet, without ever starting one stopped on purpose or cycling all day.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOME = path.join(path.resolve(__dirname, '..'), 'stream-server', 'home-pc');
const RX = path.join(HOME, 'receiver');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const code = text => text.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');

const UNIT = read(RX, 'systemd', 'fids-receiver.service');
const value = (text, key) => text.split('\n').filter(l => l.startsWith(key + '=')).map(l => l.slice(key.length + 1));

test('the receiver unit has no network and one device', () => {
  assert.deepEqual(value(UNIT, 'PrivateNetwork'), ['yes']);
  assert.deepEqual(value(UNIT, 'RestrictAddressFamilies'), ['AF_UNIX AF_NETLINK']);
  assert.deepEqual(value(UNIT, 'DevicePolicy'), ['closed']);
  assert.deepEqual(value(UNIT, 'DeviceAllow'), ['char-usb_device rw']);
  assert.deepEqual(value(UNIT, 'DynamicUser'), ['yes']);
  assert.deepEqual(value(UNIT, 'CapabilityBoundingSet'), ['']);
  assert.deepEqual(value(UNIT, 'User'), [], 'a fixed user would keep files behind');
  const start = value(UNIT, 'ExecStart');
  assert.equal(start.length, 1);
  assert.doesNotMatch(start[0], /--net|--lat|--lon|--uuid|bias|--dump-beast|--write-globe|--write-state/);
  assert.doesNotMatch(start[0], /--stats/, 'it would print a full statistics block on every retry without a stick');
  assert.match(start[0], /--json-location-accuracy 0/);
  assert.match(start[0], /--gain 48\.0 /, 'a fixed gain: automatic gain changes stalled the tuner');
  assert.doesNotMatch(start[0], /--gain auto/);
});

test('the receiver yields to the streams', () => {
  assert.ok(Number(value(UNIT, 'Nice')[0]) >= 5);
  assert.ok(Number(value(UNIT, 'CPUWeight')[0]) < 100, 'the streams run at the default weight of 100');
  assert.ok(Number(value(UNIT, 'IOWeight')[0]) < 100);
  assert.match(value(UNIT, 'MemoryMax')[0], /^\d+M$/);
  assert.deepEqual(value(UNIT, 'CPUSchedulingPolicy'), []);
  assert.deepEqual(value(UNIT, 'Restart'), ['always']);
  // Back within seconds after a USB drop. What keeps an unplugged or failing
  // stick from filling the log is the wait before readsb (tested below).
  assert.ok(Number(value(UNIT, 'RestartSec')[0]) <= 5, 'a run that held is started again at once');
  assert.deepEqual(value(UNIT, 'ExecStartPre'), ['-/opt/fids-receiver/bin/fids-receiver-wait'], 'the dash: readsb starts even if the wait cannot run');
  assert.deepEqual(value(UNIT, 'ExecStopPost'), ['-/opt/fids-receiver/bin/fids-receiver-wait --stopped']);
  // fids-rx-push reads /run/fids-receiver as another user. With DynamicUser,
  // keeping that folder across restarts moves it behind /run/private (root
  // only), and the map would show no planes at all.
  assert.deepEqual(value(UNIT, 'RuntimeDirectoryPreserve'), [], 'never kept: the map reads it as another user');
  assert.deepEqual(value(UNIT, 'CacheDirectory'), ['fids-receiver'], 'the time of the last start, readable by this unit only');
  assert.deepEqual(value(UNIT, 'CacheDirectoryMode'), ['0700']);
  const w = read(RX, 'bin', 'fids-receiver-wait');
  const spacing = Number(w.match(/^SPACING = (\d+)/m)[1]), wait = Number(w.match(/^WAIT = (\d+)/m)[1]);
  assert.ok(spacing >= 30 && wait >= 60, 'a failing stick twice a minute, an unplugged one once a minute');
  assert.ok(Number(value(UNIT, 'TimeoutStartSec')[0]) >= spacing + wait + 10, 'the longest wait fits in the start timeout');
});

test('readsb is built from one pinned download, checked before it is opened, without a network', () => {
  const b = read(RX, 'bin', 'receiver-build');
  const commit = b.match(/^COMMIT=([0-9a-f]{40})$/m);
  assert.ok(commit, 'a full commit id');
  assert.match(b, /^SHA256=[0-9a-f]{64}$/m);
  assert.match(b, /^VERSION=\d+\.\d+\.\d+$/m);
  assert.ok(read(RX, 'README.md').includes('readsb ' + b.match(/^VERSION=(.*)$/m)[1]), 'README names the same version');
  const body = code(b);
  const at = s => { const i = body.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('sha256sum -c') < at('systemd-run'), 'checked before the build');
  assert.ok(at('sha256sum -c') < at('tar xz'), 'checked before it is unpacked');
  assert.match(body, /PrivateNetwork=yes/);
  assert.match(body, /DynamicUser=yes/);
  assert.match(body, /HAVE_BIASTEE=no/);
  // readsb prints its version on stderr, and systemd-run starts only a program
  // that exists outside the sandbox.
  assert.match(body, /\/bin\/sh -c 'exec \/run\/readsb-new --version 2>&1'/);
  assert.equal((b.match(/https?:\/\//g) || []).length, 1, 'one address');
  assert.doesNotMatch(body, /curl[^\n]*\|\s*(ba)?sh|git clone/);
});

test('the installer brings no web server, opens nothing and restarts nothing of the streams', () => {
  const s = code(read(RX, 'install.sh'));
  assert.doesNotMatch(s, /nginx|lighttpd|apache|tar1090|piaware|fr24feed|ufw|iptables/);
  assert.doesNotMatch(s, /fids-home|journald|logind|NetworkManager/);
  assert.match(s, /NEEDRESTART_SUSPEND=1/);
  assert.match(s, /--no-upgrade/);
  assert.match(s, /"\$SRC\/bin\/fids-receiver-wait"/, 'the wait before readsb is installed');
  assert.match(s, /systemctl restart --no-block fids-receiver\.service/, 'without a stick the install does not stall on the start');
  for (const m of s.matchAll(/systemctl (?:restart|stop|start|enable|disable|reload)[^\n]*/g)) {
    assert.match(m[0], / fids-receiver(\.service)?\b/, m[0]);
  }
  const black = code(read(RX, 'config', 'adsb-stick.conf')).split('\n').filter(Boolean);
  assert.deepEqual(black, ['blacklist dvb_usb_rtl28xxu', 'blacklist rtl2832_sdr']);
});

function planes(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fids-planes-'));
  for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), typeof v === 'string' ? v : JSON.stringify(v));
  const r = spawnSync('python3', ['-I', path.join(RX, 'bin', 'fids-planes'), dir], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.stderr, '', r.stderr);
  return r;
}

test('fids-planes shows what is heard and is honest when nothing is', () => {
  const now = Date.now() / 1000;
  const full = planes({
    'aircraft.json': { now, messages: 1234, aircraft: [
      { hex: 'abc123', flight: 'TEST12  ', alt_baro: 36000, gs: 451.2, lat: 46.1, lon: -64.8, rssi: -21.4, seen: 0.4 },
      { hex: '~12345', alt_baro: 'ground', seen: 12 },
      { hex: 'def456' },
      'not an aircraft',
    ] },
    'stats.json': { gain_db: 49.6, last15min: { messages_valid: 88, local: { signal: -20.1, noise: -33.2, samples_lost: 0, samples_dropped: 65536 } } },
  });
  assert.equal(full.status, 0);
  assert.match(full.stdout, /^3 aircraft heard, 1 with a position, 1234 messages/);
  assert.match(full.stdout, /abc123 +TEST12 +36000 +451 +46\.1000 +-64\.8000 +-21\.4 +0s/);
  assert.match(full.stdout, /~12345 .*ground/);
  assert.match(full.stdout, /last 15 min: 88 messages, signal -20\.1 dB, noise -33\.2 dB, gain 49\.6 dB, samples lost 0, dropped \(PC too busy\) 65536/);

  const none = planes({});
  assert.equal(none.status, 1);
  assert.match(none.stdout, /not running/);
  const broken = planes({ 'aircraft.json': '{"now": 1,' });
  assert.equal(broken.status, 1);
  const stale = planes({ 'aircraft.json': { now: now - 600, messages: 5, aircraft: [{ hex: 'abc123' }] } });
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /Stale/);
  assert.doesNotMatch(stale.stdout, /abc123/, 'old aircraft are not shown as heard now');
  const empty = planes({ 'aircraft.json': { now, messages: 0, aircraft: [] } });
  assert.equal(empty.status, 0);
  assert.match(empty.stdout, /^0 aircraft heard/);
});

test('the recorder hands over power keys only, and only one key is ignored', () => {
  const src = read(HOME, 'bin', 'power-key-log');
  const names = src.match(/^NAMES = \{([^}]*)\}/m);
  assert.ok(names);
  assert.deepEqual([...names[1].matchAll(/(\d+):/g)].map(m => Number(m[1])), [116, 142, 143, 205, 408]);
  const open = src.slice(src.indexOf('def open_masked'), src.indexOf('def main'));
  assert.match(open, /EVIOCSMASK/);
  assert.match(open, /except OSError:\s+os\.close\(fd\)\s+raise/, 'a device without a mask is not read');
  assert.match(src, /if [^\n]*not owns_key\(ev\)/);
  assert.doesNotMatch(src, /or path in refused/, 'a device refused once is asked again');
  const unit = read(HOME, 'systemd', 'fids-powerkey-log.service');
  assert.deepEqual(value(unit, 'PrivateNetwork'), ['yes']);
  assert.deepEqual(value(unit, 'DynamicUser'), ['yes']);
  assert.deepEqual(value(unit, 'DeviceAllow'), ['char-input r']);
  const rule = code(read(HOME, 'config', 'logind-60-power-key.conf')).split('\n').filter(Boolean);
  assert.deepEqual(rule, ['[Login]', 'HandlePowerKey=ignore']);
  const inst = code(read(HOME, 'install.sh'));
  assert.equal((inst.match(/\$\{POWER_KEY:-0\}/g) || []).length, 2, 'opt in, both times');
  assert.ok(inst.indexOf('logind-60-power-key') > inst.indexOf('${POWER_KEY:-0}'));
});

// ---- the watchdog --------------------------------------------------------------

const WATCHDOG = path.join(RX, 'bin', 'fids-receiver-watchdog');

test('the watchdog has no network, runs once a minute and touches only the receiver and the stick', () => {
  const unit = read(RX, 'systemd', 'fids-receiver-watchdog.service');
  assert.deepEqual(value(unit, 'Type'), ['oneshot']);
  assert.deepEqual(value(unit, 'ExecStart'), ['/opt/fids-receiver/bin/fids-receiver-watchdog']);
  assert.deepEqual(value(unit, 'PrivateNetwork'), ['yes']);
  assert.deepEqual(value(unit, 'RestrictAddressFamilies'), ['AF_UNIX']);
  assert.deepEqual(value(unit, 'ProtectSystem'), ['strict']);
  assert.deepEqual(value(unit, 'StateDirectory'), ['fids-receiver-watchdog']);
  assert.deepEqual(value(unit, 'ProtectKernelTunables'), [], 'it writes the stick authorized switch in /sys');
  const timer = read(RX, 'systemd', 'fids-receiver-watchdog.timer');
  assert.deepEqual(value(timer, 'OnUnitActiveSec'), ['1min']);
  assert.deepEqual(value(timer, 'WantedBy'), ['timers.target']);
  const src = read(WATCHDOG);
  assert.doesNotMatch(src, /https?:\/\/|urllib|socket/);
  assert.match(src, /^UNIT = "fids-receiver\.service"$/m);
  assert.match(src, /^STICK = "0bda:2838"$/m);
  const units = [...code(src).matchAll(/\[SYSTEMCTL, "(\w+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(units)].sort(), ['show', 'start', 'stop']);
  const inst = code(read(RX, 'install.sh'));
  assert.match(inst, /systemctl enable --now fids-receiver-watchdog\.timer/);
  assert.match(inst, /systemctl disable --now fids-receiver-watchdog\.timer/, '--remove takes it away too');
});

function watchdog({ state = 'active', upFor = 600, aircraft, stats, history, usb = true, keep } = {}) {
  const dir = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'fids-watchdog-'));
  const now = Math.floor(Date.now() / 1000);
  const json = path.join(dir, 'json'), dev = path.join(dir, 'usb');
  const log = path.join(dir, 'calls.log'), statePath = path.join(dir, 'state.json');
  const fake = path.join(dir, 'systemctl');
  if (!keep) {
    fs.mkdirSync(json); fs.mkdirSync(dev);
    fs.writeFileSync(fake, '#!/bin/sh\necho "$*" >> "$FAKE_LOG"\nif [ "$1" = show ]; then echo "ActiveState=$FAKE_STATE"; echo "ActiveEnterTimestamp=@$FAKE_ENTER"; fi\n', { mode: 0o755 });
    if (usb) {
      for (const [name, v, p] of [['1-3.1.4', '0bda', '2838'], ['1-2', '046d', 'c52b']]) {
        fs.mkdirSync(path.join(dev, name));
        fs.writeFileSync(path.join(dev, name, 'idVendor'), v + '\n');
        fs.writeFileSync(path.join(dev, name, 'idProduct'), p + '\n');
        fs.writeFileSync(path.join(dev, name, 'authorized'), '1\n');
        fs.utimesSync(path.join(dev, name, 'authorized'), 946684800, 946684800);
      }
    }
  }
  fs.writeFileSync(log, '');
  if (aircraft !== undefined) fs.writeFileSync(path.join(json, 'aircraft.json'), JSON.stringify(aircraft(now)));
  if (stats !== undefined) fs.writeFileSync(path.join(json, 'stats.json'), JSON.stringify(stats(now)));
  if (history !== undefined) fs.writeFileSync(statePath, JSON.stringify(history(now)));
  const r = spawnSync('python3', ['-I', WATCHDOG, json, statePath, dev], {
    encoding: 'utf8',
    env: { ...process.env, FIDS_WATCHDOG_SYSTEMCTL: fake, FAKE_LOG: log, FAKE_STATE: state, FAKE_ENTER: String(now - upFor) },
  });
  assert.equal(r.stderr, '', r.stderr);
  assert.equal(r.status, 0);
  const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).filter(l => !l.startsWith('show '));
  const stamp = n => fs.statSync(path.join(dev, n, 'authorized')).mtimeMs;
  const out = {
    dir, out: r.stdout, calls,
    stickTouched: usb && stamp('1-3.1.4') > 946684800000,
    otherTouched: usb && stamp('1-2') > 946684800000,
    stickOn: usb && fs.readFileSync(path.join(dev, '1-3.1.4', 'authorized'), 'utf8').trim() === '1',
    saved: fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : null,
  };
  return out;
}

const fresh = now => ({ now: now - 1, messages: 900, aircraft: [] });
const minute = samples => now => ({ last1min: { start: now - 65, end: now - 5, local: { samples_processed: samples } } });
const done = r => fs.rmSync(r.dir, { recursive: true, force: true });

test('the watchdog leaves a working, a young or a stopped receiver alone', () => {
  let r = watchdog({ aircraft: fresh, stats: minute(144000000) });
  assert.deepEqual(r.calls, []); assert.equal(r.out, ''); assert.equal(r.stickTouched, false); done(r);
  r = watchdog({ upFor: 60, aircraft: fresh, stats: minute(0) });
  assert.deepEqual(r.calls, [], 'the first minutes after a start are not judged'); done(r);
  for (const state of ['inactive', 'failed', 'activating']) {
    r = watchdog({ state, aircraft: fresh, stats: minute(0) });
    assert.deepEqual(r.calls, [], state + ': never started by the watchdog'); done(r);
  }
  r = watchdog({ upFor: 200, aircraft: fresh, stats: now => ({ last1min: { start: now - 260, end: now - 200, local: { samples_processed: 0 } } }) });
  assert.deepEqual(r.calls, [], 'a quiet minute from before this start is not this start'); done(r);
  r = watchdog({ aircraft: fresh, stats: now => ({ last1min: { start: now - 400, end: now - 340, local: { samples_processed: 0 } } }) });
  assert.deepEqual(r.calls, [], 'an old statistics window is not judged'); done(r);
  r = watchdog({ aircraft: fresh, stats: () => ({}) });
  assert.deepEqual(r.calls, [], 'no statistics yet'); done(r);
});

test('a minute without samples: stop, the stick off and on, start', () => {
  const r = watchdog({ aircraft: fresh, stats: minute(0) });
  assert.deepEqual(r.calls, ['stop fids-receiver.service', 'start --no-block fids-receiver.service']);
  assert.match(r.out, /^Woke fids-receiver: the stick sent no samples in the last minute \(USB stream stalled\)\. Stick reconnected on the USB bus; 1 of 4 this hour\.\n$/);
  assert.equal(r.stickTouched, true, 'the stick authorized switch was written');
  assert.equal(r.stickOn, true, 'and left on');
  assert.equal(r.otherTouched, false, 'no other USB device is touched');
  assert.equal(r.saved.restarts.length, 1);
  done(r);
});

test('readsb no longer writing is a stall too, and a missing stick still gets a restart', () => {
  const r = watchdog({ usb: false, aircraft: now => ({ now: now - 300, messages: 5, aircraft: [] }), stats: minute(144000000) });
  assert.deepEqual(r.calls, ['stop fids-receiver.service', 'start --no-block fids-receiver.service']);
  assert.match(r.out, /readsb has stopped writing \(aircraft\.json last written 30\d s ago\)\. Stick not found on the USB bus/);
  done(r);
});

test('at most four wakes an hour, then it holds off and says so once', () => {
  const four = now => ({ restarts: [now - 3000, now - 2000, now - 1000, now - 100] });
  let r = watchdog({ aircraft: fresh, stats: minute(0), history: four });
  assert.deepEqual(r.calls, []);
  assert.match(r.out, /already woken 4 times in the last hour; holding off\. Look at the stick and its USB cable\./);
  assert.equal(r.stickTouched, false);
  const again = watchdog({ keep: r.dir, aircraft: fresh, stats: minute(0) });
  assert.deepEqual(again.calls, []);
  assert.equal(again.out, '', 'said once, not every minute');
  done(r);
  r = watchdog({ aircraft: fresh, stats: minute(0), history: now => ({ restarts: [now - 7200, now - 5000, now - 4000, now - 3700] }) });
  assert.deepEqual(r.calls, ['stop fids-receiver.service', 'start --no-block fids-receiver.service'], 'wakes older than an hour do not count');
  assert.equal(r.saved.restarts.length, 1);
  done(r);
});

// ---- the wait before readsb (fids-receiver-wait) -----------------------------------

const WAITER = path.join(RX, 'bin', 'fids-receiver-wait');

function waitRun({ stick = true, stamp } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fids-wait-'));
  const usb = path.join(dir, 'usb'), file = path.join(dir, 'started'), slept = path.join(dir, 'slept');
  fs.mkdirSync(usb);
  const devices = [['1-2', '046d', 'c52b'], ['1-4'], ['1-4:1.0']];
  if (stick) devices.push(['1-4.4', '0bda', '2838']);
  for (const [name, v, p] of devices) {
    fs.mkdirSync(path.join(usb, name));
    if (v) {
      fs.writeFileSync(path.join(usb, name, 'idVendor'), v + '\n');
      fs.writeFileSync(path.join(usb, name, 'idProduct'), p + '\n');
    }
  }
  const now = Date.now() / 1000;
  if (stamp !== undefined) fs.writeFileSync(file, typeof stamp === 'function' ? stamp(now).toFixed(3) + '\n' : stamp);
  const r = spawnSync('python3', ['-I', WAITER, file, usb], { encoding: 'utf8', env: { ...process.env, FIDS_RX_FAKE_SLEEP: slept } });
  assert.equal(r.stderr, '', r.stderr);
  const sleeps = fs.existsSync(slept) ? fs.readFileSync(slept, 'utf8').split('\n').filter(Boolean).map(Number) : [];
  const written = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: r.stdout, sleeps, slept: sleeps.reduce((a, b) => a + b, 0), written, now };
}

test('the wait before readsb asks no network and touches nothing but its own file', () => {
  const src = code(read(WAITER));
  assert.doesNotMatch(src, /https?:\/\/|urllib|socket|subprocess|"w"[^\n]*(?:authorized|\/sys)/);
  assert.match(src, /^STICK = \("0bda", "2838"\)$/m);
  assert.match(src, /^STAMP = .*"\/var\/cache\/fids-receiver\/started"$/m, 'in the cache folder of the unit, not in the folder the map reads');
});

test('after a run that held, or at the first start, readsb starts at once', () => {
  for (const stamp of [undefined, now => now - 3600, now => now - 61]) {
    const r = waitRun({ stamp });
    assert.equal(r.status, 0);
    assert.deepEqual(r.sleeps, [], 'no pause');
    assert.equal(r.out, '', 'nothing in the log');
    assert.ok(Math.abs(Number(r.written) - r.now) < 5, 'the time of this start is kept');
  }
});

test('a start that did not hold: the next one waits until 30 s after it', () => {
  let r = waitRun({ stamp: now => now - 3 });
  assert.equal(r.status, 0);
  assert.equal(r.sleeps.length, 1);
  // A slow machine takes a moment to start Python: a few seconds of leeway.
  assert.ok(r.slept >= 21 && r.slept <= 27, String(r.slept));
  assert.match(r.out, /^The last start was [3-8] s ago and did not hold; waiting 2[1-7] s before the next\.\n$/);
  assert.ok(Math.abs(Number(r.written) - (r.now + r.slept)) < 5, 'the start time is after the pause');
  r = waitRun({ stamp: now => now - 45 });
  assert.deepEqual(r.sleeps, [], 'half a minute has passed already');
});

test('an unplugged stick: a quiet minute of waiting, one line, and the last start is kept', () => {
  let r = waitRun({ stick: false, stamp: '1000.000\n' });
  assert.equal(r.status, 0, 'readsb tries, ends at once without a stick, and systemd tries again');
  assert.equal(r.sleeps.length, 60);
  assert.ok(r.sleeps.every(s => s === 1));
  assert.equal(r.out, 'No ADS-B stick (USB id 0bda:2838) on the USB bus for 60 s; readsb tries anyway.\n');
  assert.equal(r.written, '1000.000\n', 'a start that never happened is not a start');
  r = waitRun({ stick: false, stamp: now => now - 3 });
  assert.equal(r.status, 0);
  assert.ok(r.slept >= 81 && r.slept <= 87, 'the spacing and the minute together: ' + r.slept);
  assert.ok(r.slept + 10 <= Number(value(UNIT, 'TimeoutStartSec')[0]), 'inside the start timeout');
});

test('a start file that cannot be written does not keep readsb from starting', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fids-wait-'));
  const usb = path.join(dir, 'usb');
  fs.mkdirSync(path.join(usb, '1-4.4'), { recursive: true });
  fs.writeFileSync(path.join(usb, '1-4.4', 'idVendor'), '0bda\n');
  fs.writeFileSync(path.join(usb, '1-4.4', 'idProduct'), '2838\n');
  const r = spawnSync('python3', ['-I', WAITER, path.join(dir, 'no-such-folder', 'started'), usb], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 0, 'readsb starts');
  assert.equal(r.stderr, '');
  assert.match(r.stdout, /^Could not keep the time of this start/);
});

test('a stop someone asked for forgets the last start; a run that ended by itself does not', () => {
  const run = (result) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fids-wait-'));
    const file = path.join(dir, 'started');
    fs.writeFileSync(file, '1000.000\n');
    const env = { ...process.env };
    delete env.SERVICE_RESULT;
    if (result) env.SERVICE_RESULT = result;
    const r = spawnSync('python3', ['-I', WAITER, '--stopped', file], { encoding: 'utf8', env });
    const kept = fs.existsSync(file);
    fs.rmSync(dir, { recursive: true, force: true });
    assert.equal(r.status, 0);
    assert.equal(r.stderr, '');
    assert.equal(r.stdout, '');
    return kept;
  };
  assert.equal(run('success'), false, 'systemctl stop or restart, or the watchdog: the next start does not wait');
  assert.equal(run('exit-code'), true, 'readsb ended by itself (the stick was lost): the spacing still applies');
  assert.equal(run('signal'), true);
  assert.equal(run(undefined), true);
});

test('a clock set back or a broken start file is not a start that did not hold', () => {
  for (const stamp of [now => now + 500, 'not a time\n', 'nan\n', 'inf\n', '']) {
    const r = waitRun({ stamp });
    assert.equal(r.status, 0);
    assert.deepEqual(r.sleeps, [], String(stamp));
  }
});
