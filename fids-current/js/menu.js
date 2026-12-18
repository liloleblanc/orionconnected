/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   FIDS v11p — Sidebar Settings JS (Push Layout)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// ── Load menu.html into the page ──────────────────────────────────────────
// Fetch-based loader. Init runs after the fragment is in the DOM — no timeout races.
(async function loadMenuFragment() {
  try {
    // v23800 — THE MARKUP IS BUSTED LIKE EVERYTHING ELSE.
    // menu.js carries ?v=<build tag> from the HTML; this fragment carried
    // nothing. The two are one unit — the script reads elements the fragment
    // declares — so a stale fragment against a fresh script is a console whose
    // newest controls simply are not there, with no error to explain it. That
    // is the shape of the report that led here: a field that had shipped, on a
    // page that had not.
    //
    // no-cache already asks for a revalidation, and must-revalidate is set at
    // the edge, so this is usually survivable. Usually is not a guarantee, and
    // the cost of the guarantee is nine characters.
    const _mv = (typeof FIDS_BUILD_TAG !== 'undefined') ? FIDS_BUILD_TAG : Date.now();
    const res = await fetch('menu.html?v=' + encodeURIComponent(_mv), { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const container = document.createElement('div');
    container.innerHTML = html;
    // Insert before first child so the menu trigger/sidebar wrap the board
    document.body.insertBefore(container, document.body.firstChild);
    // v24200 (review) — the words a visitor reads in it (Board, Search) from
    // the store, in the lead language of the board, as the boards fill their
    // own markup at load (BoardStrings.applyStatic); a change of the languages
    // paints them again with the rest of the page (BoardStrings.langsChanged)
    try { if (typeof BoardStrings !== 'undefined' && BoardStrings.applyStatic) BoardStrings.applyStatic(container); } catch (e) {}
    // Initialize after insertion — menu elements now exist
    if (typeof _syncMenu === 'function') _syncMenu();
    if (typeof smRenderPresets === 'function') smRenderPresets();
    // Late repaint: the airport code resolves after boot, so paint the form
    // from the SAVED prefs once it's known — the theme select otherwise sat
    // on 'default' while the board ran the saved theme (and any save then
    // wiped it).
    setTimeout(function () {
      try {
        var raw = localStorage.getItem(_cuStorageKey());
        if (raw && typeof _cuPaintForm === 'function') _cuPaintForm(JSON.parse(raw) || {});
      } catch (e) {}
    }, 2500);
  } catch (err) {
    console.error('[menu] Failed to load menu.html:', err);
  }
})();

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB SWITCHING
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function smSwitchTab(tabId) {
  document.querySelectorAll('.sm-tab').forEach(function(t) {
    t.classList.toggle('active', t.getAttribute('data-tab') === tabId);
  });
  document.querySelectorAll('.sm-tab-content').forEach(function(c) {
    c.classList.toggle('active', c.id === 'smTab_' + tabId);
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// DRY DOCK (v23797)
//
// Airports being integrated or repaired: out of every picker, off the stream
// tours, still reachable by direct link.
//
// This panel is NOT a security boundary and is not written as if it were. The
// three "is this an admin" checks available here all read unsigned local state
// — one of them reports admin when nobody is signed in at all — so anyone who
// wants the panel can have it. What stops a write is the worker returning 403,
// and the job of this code is to REPORT that honestly rather than leave a
// docked airport on screen as though the save had landed.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
var _ddDocked = null;          // null until the first read answers
var _ddBusy = false;
// v23996 — the AUTOMATIC dock, read beside the manual one and never mixed into
// it: `auto` is what the worker docked because the airport's own feed has been
// blocked for 30 minutes or more (it undocks itself after two good answers),
// `watch` is feeds failing now but not docked. Neither is ever part of a save:
// every PUT below is built from _ddDocked, the admin's list alone.
var _ddAuto = [];
var _ddAutoInfo = {};
var _ddWatch = {};
// v24002 — `partial` is airports whose today is live with a later day missing
// (tomorrow failed or refused for three minutes or more). Never docked; shown
// so it is never invisible.
var _ddPartial = {};

function _ddApi() {
  try { if (typeof FIDS_API_BASE !== 'undefined') return FIDS_API_BASE; } catch (e) {}
  return 'https://fids-proxy.n-leblanc1984.workers.dev';
}
function _ddSay(msg, bad) {
  var el = document.getElementById('ddStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = bad ? '#f87171' : '#9ca3af';
}

// "12:20" in this browser's clock, from an ISO time; '' when unreadable.
function _ddHhmm(iso) {
  var t = Date.parse(iso || '');
  if (isNaN(t)) return '';
  try { return new Date(t).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return ''; }
}
function _ddCodeSafe(c) { return /^[A-Z0-9]{3,4}$/.test(String(c || '')) ? String(c) : ''; }
function _ddRender() {
  var box = document.getElementById('ddList');
  if (!box) return;
  if (_ddDocked === null) { box.innerHTML = '<span style="font-size:11px;color:#6b7280;">loading…</span>'; return; }
  var html = _ddDocked.map(function (c) {
    return '<span style="display:inline-flex;align-items:center;gap:6px;background:#27272a;border:1px solid #52525b;'
         + 'border-radius:12px;padding:3px 6px 3px 10px;font-size:12px;color:#e5e7eb;letter-spacing:.5px;">' + c
         + '<button title="Undock ' + c + '" onclick="ddUndock(\'' + c + '\')" '
         + 'style="background:none;border:none;color:#9ca3af;cursor:pointer;font-size:14px;line-height:1;padding:0 4px;">×</button></span>';
  }).join('');
  // Automatic entries: no × — the worker undocks them when the feed answers
  // twice in a row, and a person cannot un-block an airport's firewall.
  html += (_ddAuto || []).map(function (c) {
    c = _ddCodeSafe(c);
    if (!c) return '';
    var info = (_ddAutoInfo || {})[c] || {};
    // v23998 — the time it was DOCKED (dockedAt), not the time the block began
    // (since), which is 30 minutes earlier; an older worker without dockedAt
    // is read the same way.
    // v24217 — an outage docks too (after 3 hours, when the last good list
    // has run out), and says so: "feed down", not "feed blocked".
    var down = info.state === 'error';
    var dockedIso = info.dockedAt
      || (Date.parse(info.since || '') ? new Date(Date.parse(info.since) + (down ? 3 * 3600000 : 30 * 60000)).toISOString() : '');
    var since = _ddHhmm(dockedIso);
    return '<span title="Docked automatically: this airport\'s own feed has been '
         + (down ? 'down for 3 hours or more' : 'blocked for 30 minutes or more') + '. '
         + 'It is re-checked every 10 minutes and undocks itself after two good answers." '
         + 'style="display:inline-flex;align-items:center;gap:6px;background:#1f2933;border:1px dashed #6b7280;'
         + 'border-radius:12px;padding:3px 10px;font-size:12px;color:#e5e7eb;letter-spacing:.5px;">' + c
         + '<span style="color:#9ca3af;letter-spacing:0;">auto-docked' + (since ? ' since ' + since : '') + ' — feed ' + (down ? 'down' : 'blocked') + '</span></span>';
  }).join('');
  html += Object.keys(_ddWatch || {}).map(function (c) {
    c = _ddCodeSafe(c);
    if (!c) return '';
    var w = _ddWatch[c] || {};
    var since = _ddHhmm(w.since);
    var what = w.state === 'blocked' ? 'feed blocked' : 'feed failing';
    var tail = w.noAuto ? ' — not docked automatically (' + String(w.noAuto).replace(/[<>&"]/g, '') + ')'
             : (w.state === 'blocked' ? ' — docks itself at 30 min' : ' — not docked (only a block docks)');
    return '<span style="display:inline-flex;align-items:center;gap:6px;background:none;border:1px dotted #52525b;'
         + 'border-radius:12px;padding:3px 10px;font-size:12px;color:#9ca3af;letter-spacing:.5px;">' + c
         + '<span style="letter-spacing:0;">' + what + (since ? ' since ' + since : '') + tail + '</span></span>';
  }).join('');
  html += Object.keys(_ddPartial || {}).map(function (c) {
    c = _ddCodeSafe(c);
    if (!c) return '';
    var p = _ddPartial[c] || {};
    var since = _ddHhmm(p.since);
    var day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.day || '')) ? ' (' + p.day + ')' : '';
    // Which side: the worker keeps it per direction (a refused departures'
    // tomorrow beside arrivals answering whole). Both sides: no prefix.
    var dk = Object.keys((p.dirs && typeof p.dirs === 'object') ? p.dirs : {}).filter(function (k) { return k === 'dep' || k === 'arr'; });
    var side = dk.length === 1 ? (dk[0] === 'dep' ? 'departures: ' : 'arrivals: ') : '';
    var what = side + 'tomorrow' + day + ' ' + (p.failure === 'blocked' ? 'blocked' : 'failing');
    return '<span title="Today\'s flights answer and are shown live. The airport\'s next day did not come back whole, '
         + 'so it is left off the board until it does. Never docked: only a blocked today docks." '
         + 'style="display:inline-flex;align-items:center;gap:6px;background:none;border:1px dotted #52525b;'
         + 'border-radius:12px;padding:3px 10px;font-size:12px;color:#9ca3af;letter-spacing:.5px;">' + c
         + '<span style="letter-spacing:0;">' + what + (since ? ' since ' + since : '') + ' — today live, not docked</span></span>';
  }).join('');
  box.innerHTML = html || '<span style="font-size:11px;color:#6b7280;">nothing docked</span>';
}

async function ddLoad() {
  try {
    var res = await fetch(_ddApi() + '/api/dry-dock?_oc=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) { _ddSay('Could not read the dock (HTTP ' + res.status + ')', true); return; }
    var doc = await res.json();
    // Same rule as every other reader: only a correctly shaped document is
    // allowed to become the list. A malformed body that parses to an empty
    // array would show "nothing docked" over a dock that is not empty, and the
    // next save would write that emptiness back.
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.docked)) {
      _ddSay('The dock came back in a shape this cannot read — not touching it', true);
      return;
    }
    _ddDocked = doc.docked.slice();
    _ddAuto = Array.isArray(doc.auto) ? doc.auto.slice() : [];
    _ddAutoInfo = (doc.autoInfo && typeof doc.autoInfo === 'object') ? doc.autoInfo : {};
    _ddWatch = (doc.watch && typeof doc.watch === 'object') ? doc.watch : {};
    _ddPartial = (doc.partial && typeof doc.partial === 'object') ? doc.partial : {};
    _ddRender();
    _ddSay(doc.seeded ? 'Showing the starting list — no admin has saved one yet.' : '');
  } catch (e) {
    _ddSay('Could not read the dock: ' + e.message, true);
  }
}

async function _ddSave(next, what) {
  if (_ddBusy) return;
  _ddBusy = true;
  var before = _ddDocked ? _ddDocked.slice() : null;
  try {
    _ddSay(what + '…');
    var res = await _acFetch(_ddApi() + '/api/dry-dock', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ docked: next })
    });
    if (!res.ok) {
      var err = await res.json().catch(function () { return {}; });
      // The refusal is the point. Put the list back to what the server still
      // holds rather than leaving the screen showing a change that did not
      // happen — that is the failure this panel exists to avoid.
      _ddDocked = before;
      _ddRender();
      _ddSay(res.status === 403 ? 'Refused: this account is not an admin.'
           : res.status === 401 ? 'Refused: sign in again.'
           : ('Save failed: ' + (err.error || ('HTTP ' + res.status))), true);
      return;
    }
    var out = await res.json().catch(function () { return null; });
    _ddDocked = (out && out.config && Array.isArray(out.config.docked)) ? out.config.docked.slice() : next.slice();
    _ddRender();
    _ddSay('Saved.');
  } catch (e) {
    _ddDocked = before;
    _ddRender();
    _ddSay('Save failed: ' + e.message, true);
  } finally { _ddBusy = false; }
}

function ddDock() {
  var inp = document.getElementById('ddCode');
  if (!inp) return;
  var c = String(inp.value || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(c)) { _ddSay('That is not an airport code.', true); return; }
  if (_ddDocked === null) { _ddSay('Still reading the dock — try again in a moment.', true); return; }
  if (_ddDocked.indexOf(c) !== -1) { _ddSay(c + ' is already docked.', true); return; }
  inp.value = '';
  _ddSave(_ddDocked.concat([c]), 'Docking ' + c);
}
function ddUndock(code) {
  if (_ddDocked === null) return;
  _ddSave(_ddDocked.filter(function (x) { return x !== code; }), 'Undocking ' + code);
}
try {
  if (typeof window !== 'undefined') { window.ddDock = ddDock; window.ddUndock = ddUndock; window.ddLoad = ddLoad; }
} catch (e) {}

// Read it when the Airport tab is opened, the way Media loads on its own tab.
try {
  var _ddOrigSwitch = window.smSwitchTab;
  window.smSwitchTab = function (tabId) {
    if (typeof _ddOrigSwitch === 'function') _ddOrigSwitch(tabId);
    if (tabId === 'airport') { try { ddLoad(); } catch (e) {} }
  };
} catch (e) {}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SCREENS (v23798)
//
// Every TV that has been claimed. A screen carries its own six-character code
// and asks the server what to show; this panel is where that question gets an
// answer. Nothing is configured on the TV itself.
//
// Same posture as the dry dock: the visibility of this panel is not what
// enforces admin — every such check in the browser is forgeable. The worker's
// 403 is. A refused change is reported and the list put back, never left
// showing something that did not happen.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
var _scScreens = null;
var _scBusy = false;
var SC_BOARDS = { gids: 'Gate board', fids: 'Departures', bids: 'Baggage' };

function _scSay(msg, bad) {
  var el = document.getElementById('scStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = bad ? '#f87171' : '#9ca3af';
}

function _scRender() {
  var box = document.getElementById('scList');
  if (!box) return;
  if (_scScreens === null) { box.innerHTML = '<span style="font-size:11px;color:#6b7280;">loading…</span>'; return; }
  var ids = Object.keys(_scScreens);
  if (!ids.length) { box.innerHTML = '<span style="font-size:11px;color:#6b7280;">no screens claimed yet</span>'; return; }
  ids.sort(function (a, b) {
    var A = _scScreens[a], B = _scScreens[b];
    return (A.airport + A.name).localeCompare(B.airport + B.name);
  });
  box.innerHTML = ids.map(function (id) {
    var s = _scScreens[id];
    return '<div style="display:flex;align-items:center;gap:10px;background:#27272a;border:1px solid #3f3f46;'
      + 'border-radius:6px;padding:7px 10px;font-size:12.5px;color:#e5e7eb;">'
      + '<span style="font-family:ui-monospace,Menlo,monospace;color:#f0b429;letter-spacing:1px;">' + id + '</span>'
      + '<span style="font-weight:600;">' + _scEsc(s.name || '—') + '</span>'
      + '<span style="color:#9ca3af;">' + _scEsc(s.airport || '') + ' · ' + (SC_BOARDS[s.board] || s.board || '')
        + (s.gate ? ' · gate ' + _scEsc(s.gate) : '') + '</span>'
      + '<button title="Forget this screen" onclick="scForget(\'' + id + '\')" '
      + 'style="margin-left:auto;background:none;border:none;color:#9ca3af;cursor:pointer;font-size:15px;line-height:1;padding:0 4px;">×</button>'
      + '</div>';
  }).join('');
}
function _scEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
  });
}

async function scLoad() {
  try {
    var res = await _acFetch(_ddApi() + '/api/screens?_oc=' + Date.now(), { cache: 'no-store' });
    if (res.status === 403) { _scSay('Sign in as an admin to see the screens.', true); return; }
    if (!res.ok) { _scSay('Could not read the screens (HTTP ' + res.status + ')', true); return; }
    var doc = await res.json();
    // Same rule as everywhere else: only a correctly shaped document becomes
    // the list. A malformed body that parsed to {} would show "no screens
    // claimed yet" over a building full of them.
    if (!doc || typeof doc !== 'object' || !doc.screens || typeof doc.screens !== 'object') {
      _scSay('The registry came back in a shape this cannot read — not touching it', true);
      return;
    }
    _scScreens = doc.screens;
    _scRender();
    _scSay('');
  } catch (e) { _scSay('Could not read the screens: ' + e.message, true); }
}

async function _scWrite(id, payload, what, method) {
  if (_scBusy) return;
  _scBusy = true;
  var before = _scScreens ? JSON.parse(JSON.stringify(_scScreens)) : null;
  try {
    _scSay(what + '…');
    var opts = { method: method || 'PUT', headers: { 'Content-Type': 'application/json' } };
    if (payload) opts.body = JSON.stringify(payload);
    var res = await _acFetch(_ddApi() + '/api/screens/' + encodeURIComponent(id), opts);
    if (!res.ok) {
      var err = await res.json().catch(function () { return {}; });
      _scScreens = before;                       // the server did not change; nor does the screen
      _scRender();
      _scSay(res.status === 403 ? 'Refused: this account is not an admin.'
           : res.status === 401 ? 'Refused: sign in again.'
           : ('Failed: ' + (err.error || ('HTTP ' + res.status))), true);
      return false;
    }
    await scLoad();
    _scSay('Saved. The display picks this up within a few seconds.');
    return true;
  } catch (e) {
    _scScreens = before;
    _scRender();
    _scSay('Failed: ' + e.message, true);
    return false;
  } finally { _scBusy = false; }
}

function scClaim() {
  var code = (document.getElementById('scCode') || {}).value || '';
  var name = (document.getElementById('scName') || {}).value || '';
  var ap = (document.getElementById('scAp') || {}).value || '';
  var board = (document.getElementById('scBoard') || {}).value || 'gids';
  var gate = String((document.getElementById('scGate') || {}).value || '').trim().toUpperCase();
  code = String(code).trim().toUpperCase();
  ap = String(ap).trim().toUpperCase();
  name = String(name).trim();
  // The alphabet has no I, O, 0 or 1 — they are the characters read back wrong
  // off a television, so rejecting them here is a clearer error than a 400.
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) { _scSay('That is not a screen code — six characters, no I, O, 0 or 1.', true); return; }
  if (!/^[A-Z0-9]{3,4}$/.test(ap)) { _scSay('That is not an airport code.', true); return; }
  if (!name) { _scSay('Give the screen a name — it is how you will find it later.', true); return; }
  // Caught here rather than as a 400, because the useful message is about what
  // the field is FOR: a name of "Gate 4" does not make a screen show gate 4.
  if (gate && board !== 'gids') { _scSay('Only a gate board has a gate — clear it, or choose Gate board.', true); return; }
  if (gate && !/^[A-Z]?[0-9]{1,3}[A-Z]?$/.test(gate)) { _scSay('Gate should look like 4, A4, C77 or 12B.', true); return; }
  _scWrite(code, { name: name, airport: ap, board: board, gate: gate }, 'Claiming ' + code).then(function (ok) {
    if (!ok) return;
    try {
      document.getElementById('scCode').value = '';
      document.getElementById('scName').value = '';
      document.getElementById('scGate').value = '';
    } catch (e) {}
  });
}

function scForget(id) {
  _scWrite(id, null, 'Forgetting ' + id, 'DELETE');
}

// v23801 — THE GATE FIELD SHOWS WHEN IT APPLIES.
// It only means something on a gate board, and the first version enforced that
// by REFUSING the claim — so a screen set to Departures with a gate typed in
// saved nothing, and the reason only appeared after pressing Claim. A rule you
// discover by failing is a bad rule. The field now enables and disables with
// the board type, so the constraint is visible before it is hit.
function _scSyncGateField() {
  try {
    var board = (document.getElementById('scBoard') || {}).value || 'gids';
    var g = document.getElementById('scGate');
    if (!g) return;
    var on = (board === 'gids');
    g.disabled = !on;
    g.style.opacity = on ? '' : '.35';
    g.placeholder = on ? 'Gate' : '—';
    g.title = on ? 'Gate boards only — 4, A4, C77. Leave empty to let the board choose.'
                 : 'Only a gate board has a gate.';
    if (!on) g.value = '';      // so a leftover value cannot refuse the next claim
  } catch (e) {}
}
try {
  document.addEventListener('change', function (e) {
    if (e && e.target && e.target.id === 'scBoard') _scSyncGateField();
  });
} catch (e) {}

try {
  if (typeof window !== 'undefined') {
    window.scClaim = scClaim; window.scForget = scForget; window.scLoad = scLoad; window._scSyncGateField = _scSyncGateField;
  }
} catch (e) {}

// Loaded with the Airport tab, beside the dock.
try {
  var _scOrigSwitch = window.smSwitchTab;
  window.smSwitchTab = function (tabId) {
    if (typeof _scOrigSwitch === 'function') _scOrigSwitch(tabId);
    if (tabId === 'airport') { try { scLoad(); } catch (e) {} }
    if (tabId === 'airport') { try { _scSyncGateField(); } catch (e) {} }
  };
} catch (e) {}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ONE FONT FOR MANY AIRPORTS (v23985)
//
// Picks a font from the Customize picker's own list and sets it at every live
// airport, at a group, or at a hand-picked list: a preview of each airport's
// current font and the new one, a confirm, a per-airport report, and an undo
// of the last bulk change. The worker (/api/bulk-font) writes each airport
// config's `font` field, the same field the per-airport picker writes, so
// boards and streams follow on their 10-second config poll with no restart.
//
// Same posture as the dry dock: this panel is not the security boundary. The
// worker refuses a non-admin with a 403; the panel reports that refusal and
// then shows what the server still holds, never the change it asked for.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
var _bf = {
  loaded: false,   // the airports' fonts have been read from the server
  fonts: {},       // CODE -> font saved in the airport config ('' = Default)
  bad: {},         // CODE -> why its config cannot be changed (unreadable)
  last: null,      // the last bulk change, as the server reports it
  tour: null,      // TOUR_DEFAULT read from rotate.html; false when unreadable
  groups: [],
  labels: {},
  mode: 'all',
  picked: {},      // CODE -> true, for "Pick airports"
  plan: null,      // the previewed change; Apply sends exactly this
  busy: false,
  undoAsk: false
};
var BF_DEFAULT_LABEL = 'Default (Bricolage Grotesque)';
var BF_NONE = '__none';

function _bfEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
  });
}
function _bfSay(msg, bad) {
  var el = document.getElementById('bfStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'bf-sub' + (bad ? ' bf-bad' : '');
}
function _bfLabel(key) {
  if (!key) return BF_DEFAULT_LABEL;
  return (_bf.labels && _bf.labels[key]) || String(key);
}
function _bfWhen(ms) {
  try {
    return new Date(+ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}
function _bfLive() {
  try {
    var s = (typeof window !== 'undefined' && window.FIDS_LIVE_AIRPORTS) || null;
    return s ? Array.from(s).map(String).sort() : [];
  } catch (e) { return []; }
}
function _bfTz() {
  var out = {};
  try {
    if (typeof AP !== 'undefined' && AP) {
      Object.keys(AP).forEach(function (c) { if (AP[c] && AP[c].tz) out[c] = AP[c].tz; });
    }
  } catch (e) {}
  return out;
}

// Families for "everyone on …, any weight": a key belongs to a family when it
// is the family key or starts with it and a hyphen.
var BF_FAMILIES = [
  ['ac-nord', 'AC Nord'], ['bricolage', 'Bricolage Grotesque'],
  ['cabinet', 'Cabinet Grotesk']
];

// PURE. The groups a font can be aimed at, derived from data the boards
// already carry: the live roster (FIDS_LIVE_AIRPORTS), each airport's time
// zone (AP in fids-core), the stream tour (TOUR_DEFAULT in rotate.html) and
// the font each airport has saved now. tests/bulk-font.test.js runs this
// against the real roster.
function bfBuildGroups(ctx) {
  ctx = ctx || {};
  var CODE = /^[A-Z0-9]{3,4}$/;
  function uniq(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (c) {
      c = String(c || '').toUpperCase();
      if (CODE.test(c) && !seen[c]) { seen[c] = 1; out.push(c); }
    });
    return out;
  }
  var live = uniq(ctx.live).sort();
  var tz = ctx.tz || {};
  var fonts = ctx.fonts || {};
  var label = typeof ctx.label === 'function' ? ctx.label : function (k) { return k || 'Default'; };
  function zone(c) { return String(tz[c] || ''); }
  // Canadian IATA codes all start with Y (the same rule fids-core uses to
  // derive an ICAO code); the time zone keeps Y-codes elsewhere out.
  function canada(c) { return /^Y/.test(c) && /^America\//.test(zone(c)); }
  var ATLANTIC = /^America\/(Halifax|Moncton|St_Johns|Goose_Bay|Glace_Bay)$/;
  var US = /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Anchorage|Boise|Juneau|Puerto_Rico|Indiana\/[A-Za-z_]+|Kentucky\/[A-Za-z_]+)|Pacific\/Honolulu)$/;
  var EUROPE = /^(Europe\/[A-Za-z_]+|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe))$/;
  var AUSPAC = /^(Australia\/[A-Za-z_]+|Pacific\/(?!Honolulu$)[A-Za-z_]+)$/;
  var out = [];
  function add(id, text, codes, kind) {
    if (codes.length) out.push({ id: id, label: text, codes: codes, kind: kind });
  }
  add('region:canada', 'Canada', live.filter(canada), 'region');
  add('region:atlantic', 'Atlantic Canada', live.filter(function (c) { return canada(c) && ATLANTIC.test(zone(c)); }), 'region');
  add('region:us', 'United States', live.filter(function (c) { return !canada(c) && US.test(zone(c)); }), 'region');
  add('region:europe', 'Europe', live.filter(function (c) { return EUROPE.test(zone(c)); }), 'region');
  add('region:auspac', 'Australia / Pacific', live.filter(function (c) { return AUSPAC.test(zone(c)); }), 'region');
  if (ctx.tour && ctx.tour.length) add('tour', 'Stream tour', uniq(ctx.tour), 'tour');
  // By current font: every live airport, plus any airport that has a saved
  // config without a live feed (its font is real even if nobody watches it).
  var all = uniq(live.concat(Object.keys(fonts))).sort();
  var byKey = {};
  all.forEach(function (c) {
    var k = fonts[c] ? String(fonts[c]) : '';
    (byKey[k] = byKey[k] || []).push(c);
  });
  BF_FAMILIES.forEach(function (fam) {
    var keys = Object.keys(byKey).filter(function (k) { return k === fam[0] || k.indexOf(fam[0] + '-') === 0; });
    if (keys.length < 2) return;      // one key: its own group below says the same
    var codes = [];
    keys.forEach(function (k) { codes = codes.concat(byKey[k]); });
    add('family:' + fam[0], 'Everyone on ' + fam[1] + ', any weight', codes.sort(), 'font');
  });
  Object.keys(byKey).filter(function (k) { return k; })
    .sort(function (a, b) { return (byKey[b].length - byKey[a].length) || (a < b ? -1 : a > b ? 1 : 0); })
    .forEach(function (k) { add('font:' + k, 'Everyone on ' + label(k), byKey[k].slice(), 'font'); });
  if (byKey['']) add('font:', 'No font saved — ' + label(''), byKey[''].slice(), 'font');
  return out;
}

// PURE. TOUR_DEFAULT out of rotate.html, comments stripped, or null. The
// rotator is the only owner of the tour list; reading it here means the group
// can never drift from what the stream actually plays.
function bfParseTour(html) {
  var m = /var TOUR_DEFAULT = \[([\s\S]*?)\];/.exec(String(html || ''));
  if (!m) return null;
  var body = m[1].replace(/\/\/[^\n]*/g, '');
  var out = [], re = /'([A-Z0-9]{3,4})'/g, x;
  while ((x = re.exec(body))) { if (out.indexOf(x[1]) < 0) out.push(x[1]); }
  return out.length ? out : null;
}

// PURE. What Apply will send, split for the preview. Airports already on the
// font are sent too: the write stamps their config newer than any copy a
// screen saved for itself, so that screen switches as well.
function bfPlan(codes, font, fonts) {
  font = font ? String(font) : '';
  var seen = {}, change = [], same = [];
  (codes || []).forEach(function (c) {
    c = String(c || '').toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(c) || seen[c]) return;
    seen[c] = 1;
    var from = (fonts && fonts[c]) ? String(fonts[c]) : '';
    (from === font ? same : change).push({ code: c, from: from, to: font });
  });
  return { font: font, change: change, same: same, codes: change.concat(same).map(function (r) { return r.code; }) };
}

function _bfFillFonts() {
  var dst = document.getElementById('bfFont');
  var src = document.getElementById('cuFontSelect');
  if (!dst || !src) return false;
  if (dst.options.length) return true;
  var ph = document.createElement('option');
  ph.value = BF_NONE; ph.textContent = 'Choose a font… · Choisir une police…'; ph.disabled = true; ph.selected = true;
  dst.appendChild(ph);
  Array.prototype.forEach.call(src.children, function (node) {
    // Uploaded faces live in one browser's storage; no other screen has them.
    if (node.id === 'cuFontCustomGroup') return;
    if (node.tagName === 'OPTGROUP' || node.tagName === 'OPTION') dst.appendChild(node.cloneNode(true));
  });
  var labels = {};
  Array.prototype.forEach.call(dst.options, function (o) {
    if (o.value === '') o.textContent = BF_DEFAULT_LABEL + ' — clears the airport\'s font';
    else if (o.value !== BF_NONE) labels[o.value] = o.textContent;
  });
  _bf.labels = labels;
  dst.value = BF_NONE;
  return true;
}

function _bfGroupOptions() {
  var KIND = { region: 'Regions · Régions', tour: 'Streams · Diffusions', font: 'By current font · Selon la police actuelle' };
  var html = '', kind = '';
  _bf.groups.forEach(function (g) {
    if (g.kind !== kind) {
      if (kind) html += '</optgroup>';
      html += '<optgroup label="' + _bfEsc(KIND[g.kind] || g.kind) + '">';
      kind = g.kind;
    }
    html += '<option value="' + _bfEsc(g.id) + '">' + _bfEsc(g.label) + ' (' + g.codes.length + ')</option>';
  });
  if (kind) html += '</optgroup>';
  if (_bf.tour === false) html += '<option value="" disabled>Stream tour — the tour list could not be read</option>';
  return html;
}
function _bfGroup(id) {
  for (var i = 0; i < _bf.groups.length; i++) if (_bf.groups[i].id === id) return _bf.groups[i];
  return null;
}

function _bfTargets() {
  if (_bf.mode === 'all') return _bfLive();
  if (_bf.mode === 'group') {
    var g = _bfGroup((document.getElementById('bfGroup') || {}).value || '');
    return g ? g.codes.slice() : [];
  }
  return Object.keys(_bf.picked).filter(function (c) { return _bf.picked[c]; }).sort();
}

function _bfRender() {
  _bf.groups = bfBuildGroups({ live: _bfLive(), tz: _bfTz(), tour: _bf.tour || null, fonts: _bf.fonts, label: _bfLabel });
  var gs = document.getElementById('bfGroup');
  if (gs) {
    var keep = gs.value;
    gs.innerHTML = _bfGroupOptions();
    if (keep && _bfGroup(keep)) gs.value = keep;
  }
  var ca = document.getElementById('bfCustomAdd');
  if (ca) ca.innerHTML = '<option value="">Add a group to the selection… · Ajouter un groupe…</option>' + _bfGroupOptions();
  _bfRenderCustom();
  _bfRenderTarget();
  _bfRenderUndo();
}

function _bfRenderCustom() {
  var box = document.getElementById('bfCustomList');
  if (!box) return;
  var live = _bfLive();
  var all = live.concat(Object.keys(_bf.fonts).filter(function (c) { return live.indexOf(c) < 0; })).sort();
  box.innerHTML = all.map(function (c) {
    var on = !!_bf.picked[c];
    var f = _bf.fonts[c] || '';
    var sub = live.indexOf(c) < 0 ? 'not live' : (f ? _bfLabel(f) : 'Default');
    return '<label class="bf-chip' + (on ? ' on' : '') + '" title="' + _bfEsc(c + ' — ' + _bfLabel(f)) + '">'
      + '<input type="checkbox" data-code="' + _bfEsc(c) + '"' + (on ? ' checked' : '') + ' onchange="bfTogglePick(this)">'
      + '<b>' + _bfEsc(c) + '</b><small>' + _bfEsc(sub) + '</small></label>';
  }).join('');
}

function _bfRenderTarget() {
  var el = document.getElementById('bfTargetNote');
  if (!el) return;
  var n = _bfTargets().length;
  var what = _bf.mode === 'all' ? 'Every airport with a live feed'
    : _bf.mode === 'group' ? 'This group'
    : 'Your selection';
  el.textContent = what + ': ' + n + ' airport' + (n === 1 ? '' : 's') + ' · ' + n + ' aéroport' + (n === 1 ? '' : 's');
}

function _bfClearPlan() {
  _bf.plan = null;
  var pb = document.getElementById('bfPreviewBox');
  if (pb) { pb.style.display = 'none'; pb.innerHTML = ''; }
}

function _bfRow(code, left, right, cls) {
  var live = _bfLive();
  var mark = live.length && live.indexOf(code) < 0 ? '*' : '';
  return '<div class="bf-row' + (cls ? ' ' + cls : '') + '"><span class="bf-c">' + _bfEsc(code) + mark + '</span>'
    + '<span title="' + _bfEsc(left) + '">' + _bfEsc(left) + '</span><span class="bf-x">→</span>'
    + '<span title="' + _bfEsc(right) + '">' + _bfEsc(right) + '</span></div>';
}
function _bfNote(code, text, cls) {
  var live = _bfLive();
  var mark = live.length && live.indexOf(code) < 0 ? '*' : '';
  return '<div class="bf-row bf-wide"><span class="bf-c">' + _bfEsc(code) + mark + '</span>'
    + '<span class="' + (cls || '') + '" title="' + _bfEsc(text) + '">' + _bfEsc(text) + '</span></div>';
}
function _bfFootnote(codes) {
  var live = _bfLive();
  var off = (codes || []).filter(function (c) { return live.length && live.indexOf(c) < 0; });
  return off.length ? '<div class="bf-sub">* has a saved config but no live feed · configuration sans flux en direct</div>' : '';
}

function bfSetMode(mode) {
  _bf.mode = (mode === 'group' || mode === 'custom') ? mode : 'all';
  ['all', 'group', 'custom'].forEach(function (m) {
    var b = document.getElementById('bfMode_' + m);
    if (b) b.classList.toggle('active', m === _bf.mode);
  });
  var gw = document.getElementById('bfGroupWrap');
  if (gw) gw.style.display = _bf.mode === 'group' ? '' : 'none';
  var cw = document.getElementById('bfCustomWrap');
  if (cw) cw.style.display = _bf.mode === 'custom' ? '' : 'none';
  bfFormChanged();
}
function bfFormChanged() {
  _bfClearPlan();
  _bfRenderTarget();
}
function bfTogglePick(el) {
  var c = el && el.getAttribute('data-code');
  if (!c) return;
  _bf.picked[c] = !!el.checked;
  try { el.parentNode.classList.toggle('on', !!el.checked); } catch (e) {}
  bfFormChanged();
}
function bfCustomAll(on) {
  if (!on) _bf.picked = {};
  _bfRenderCustom();
  bfFormChanged();
}
function bfCustomAddGroup(id) {
  var g = _bfGroup(id);
  if (g) g.codes.forEach(function (c) { _bf.picked[c] = true; });
  var ca = document.getElementById('bfCustomAdd');
  if (ca) ca.value = '';
  _bfRenderCustom();
  bfFormChanged();
}

function bfPreview() {
  _bfSay('');
  if (!_bf.loaded) { _bfSay('Still reading the airports\' fonts — try again in a moment.', true); return; }
  var font = (document.getElementById('bfFont') || {}).value;
  if (font == null || font === BF_NONE) { _bfSay('Choose a font first. · Choisissez d\'abord une police.', true); return; }
  var codes = _bfTargets();
  if (!codes.length) { _bfSay('No airports selected. · Aucun aéroport choisi.', true); return; }
  var plan = bfPlan(codes, font, _bf.fonts);
  _bf.plan = plan;
  var n = plan.codes.length;
  var html = '<div class="bf-head">' + n + ' airport' + (n === 1 ? '' : 's') + ' will show ' + _bfEsc(_bfLabel(plan.font)) + '</div>'
    + '<div class="bf-sub">' + plan.change.length + (plan.change.length === 1 ? ' changes font' : ' change font')
    + (plan.same.length ? ' · ' + plan.same.length + (plan.same.length === 1 ? ' already uses it and is' : ' already use it and are')
      + ' saved again, so a screen holding its own copy switches too' : '')
    + ' · ' + n + (n === 1 ? ' aéroport affichera' : ' aéroports afficheront') + ' cette police</div>'
    + '<div class="bf-rows">'
    + plan.change.map(function (r) {
        return _bf.bad[r.code] ? _bfNote(r.code, 'config unreadable — will be left alone', 'bf-warn')
          : _bfRow(r.code, _bfLabel(r.from), _bfLabel(r.to));
      }).join('')
    + plan.same.map(function (r) {
        return _bf.bad[r.code] ? _bfNote(r.code, 'config unreadable — will be left alone', 'bf-warn')
          : _bfNote(r.code, 'already ' + _bfLabel(r.to), 'bf-sub');
      }).join('')
    + '</div>' + _bfFootnote(plan.codes)
    + '<div class="bf-actions">'
    + '<button class="sm-btn sm-btn-primary sm-btn-sm" id="bfApplyBtn" onclick="bfApply()">Apply to ' + n + ' airport' + (n === 1 ? '' : 's') + ' · Appliquer</button>'
    + '<button class="sm-btn bf-btn2 sm-btn-sm" onclick="bfCancel()">Cancel · Annuler</button>'
    + '</div>';
  var pb = document.getElementById('bfPreviewBox');
  if (pb) { pb.innerHTML = html; pb.style.display = ''; }
  var rb = document.getElementById('bfResultBox');
  if (rb) rb.style.display = 'none';
}
function bfCancel() { _bfClearPlan(); _bfSay(''); }

function _bfRefusal(res, out, what) {
  if (res.status === 403) return 'Refused: this account is not an admin. ' + what + ' · Refusé : ce compte n\'est pas administrateur.';
  if (res.status === 401) return 'Refused: sign in again. ' + what + ' · Reconnectez-vous.';
  return (out && out.error ? out.error : 'HTTP ' + res.status) + (out && out.bad ? ' (' + out.bad.join(', ') + ')' : '') + '. ' + what;
}

async function bfApply() {
  if (_bf.busy || !_bf.plan) return;
  var plan = _bf.plan;
  _bf.busy = true;
  var btn = document.getElementById('bfApplyBtn');
  if (btn) btn.disabled = true;
  _bfSay('Applying to ' + plan.codes.length + ' airports… · Application…');
  try {
    var res = await _acFetch(_ddApi() + '/api/bulk-font', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ font: plan.font, airports: plan.codes })
    });
    var out = await res.json().catch(function () { return null; });
    if (!res.ok || !out || !Array.isArray(out.results)) {
      // Refused before anything was written — the preview stays, so the
      // operator can sign in and press Apply again.
      _bfSay(res.ok ? 'The answer could not be read — reloading the list.' : _bfRefusal(res, out, 'Nothing was changed.'), true);
      if (res.ok) await bfLoad(true);
      return;
    }
    _bfClearPlan();
    _bfShowApplied(out);
    await bfLoad(true);
    _bfSay(out.failed ? out.failed + ' airport' + (out.failed === 1 ? '' : 's') + ' could not be changed — see the list.' : '', !!out.failed);
  } catch (e) {
    _bfSay('No answer came back (' + e.message + ') — some airports may have changed. The list below is re-read from the server.', true);
    try { await bfLoad(true); } catch (e2) {}
  } finally {
    _bf.busy = false;
    var b2 = document.getElementById('bfApplyBtn');
    if (b2) b2.disabled = false;
  }
}

function _bfShowApplied(out) {
  var rb = document.getElementById('bfResultBox');
  if (!rb) return;
  var ok = out.results.filter(function (r) { return r.ok; }).length;
  var head = out.failed
    ? '<div class="bf-head bf-warn">' + ok + ' changed, ' + out.failed + ' failed · ' + ok + ' modifiés, ' + out.failed + ' en échec</div>'
    : '<div class="bf-head bf-ok">✓ Done: ' + ok + ' airport' + (ok === 1 ? '' : 's') + ' now on ' + _bfEsc(_bfLabel(out.font)) + ' · Terminé</div>';
  rb.innerHTML = head
    + '<div class="bf-sub">Screens and streams switch on their next config check (every 10 s), usually within a minute. · Les écrans suivent en moins d\'une minute.</div>'
    + '<div class="bf-rows">' + out.results.map(function (r) {
        return r.ok ? _bfRow(r.code, '✓ ' + _bfLabel(r.from), _bfLabel(r.to))
          : _bfNote(r.code, '✗ ' + (r.error || 'failed'), 'bf-bad');
      }).join('') + '</div>'
    + _bfFootnote(out.results.map(function (r) { return r.code; }));
  rb.style.display = '';
}

function _bfRenderUndo() {
  var box = document.getElementById('bfUndoBox');
  if (!box) return;
  var L = _bf.last;
  if (!L) { box.style.display = 'none'; box.innerHTML = ''; return; }
  if (L.corrupt) {
    box.innerHTML = '<div class="bf-sub bf-bad">The undo record could not be read, so the last bulk change cannot be undone from here.</div>';
    box.style.display = '';
    return;
  }
  var html = '<div class="bf-head">Last bulk change · Dernier changement groupé</div>'
    + '<div class="bf-sub">' + _bfEsc(_bfLabel(L.font)) + ' at ' + L.count + ' airport' + (L.count === 1 ? '' : 's')
    + ' · ' + _bfEsc(_bfWhen(L.at)) + (L.by ? ' · ' + _bfEsc(L.by) : '') + '</div>';
  if (L.undone) {
    html += '<div class="bf-sub" style="margin-top:4px;">Undone ' + _bfEsc(_bfWhen(L.undoneAt))
      + (L.undoneBy ? ' by ' + _bfEsc(L.undoneBy) : '') + ' · Annulé</div>';
  } else if (_bf.undoAsk) {
    html += '<div style="margin-top:8px;">Put back the font each of these ' + L.count + ' airports had before? An airport whose font was changed since is left as it is. · Remettre la police précédente ?</div>'
      + '<div class="bf-actions">'
      + '<button class="sm-btn sm-btn-primary sm-btn-sm" id="bfUndoYes" onclick="bfUndo()">Yes, undo · Oui, annuler</button>'
      + '<button class="sm-btn bf-btn2 sm-btn-sm" onclick="bfUndoAsk(false)">Keep it · Garder</button>'
      + '</div>';
  } else {
    html += '<div class="bf-actions"><button class="sm-btn bf-btn2 sm-btn-sm" id="bfUndoBtn" onclick="bfUndoAsk(true)">Undo last bulk change · Annuler le dernier changement</button></div>';
  }
  box.innerHTML = html;
  box.style.display = '';
}
function bfUndoAsk(on) { _bf.undoAsk = !!on; _bfRenderUndo(); }

async function bfUndo() {
  if (_bf.busy || !_bf.last || _bf.last.undone || _bf.last.corrupt) return;
  _bf.busy = true;
  var yes = document.getElementById('bfUndoYes');
  if (yes) yes.disabled = true;
  _bfSay('Undoing… · Annulation…');
  try {
    var res = await _acFetch(_ddApi() + '/api/bulk-font/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: _bf.last.id })
    });
    var out = await res.json().catch(function () { return null; });
    _bf.undoAsk = false;
    if (!res.ok || !out || !Array.isArray(out.results)) {
      await bfLoad(true);
      _bfSay(res.ok ? 'The answer could not be read — the list was re-read.' : _bfRefusal(res, out, 'Nothing was undone.'), true);
      return;
    }
    _bfShowUndone(out);
    await bfLoad(true);
    _bfSay(out.failed ? out.failed + ' airport' + (out.failed === 1 ? '' : 's') + ' could not be restored — Undo stays available to retry them.' : '', !!out.failed);
  } catch (e) {
    _bfSay('No answer came back (' + e.message + ') — the list below is re-read from the server.', true);
    try { await bfLoad(true); } catch (e2) {}
  } finally { _bf.busy = false; }
}

function _bfShowUndone(out) {
  var rb = document.getElementById('bfResultBox');
  if (!rb) return;
  _bfClearPlan();
  var head = '<div class="bf-head ' + (out.failed ? 'bf-warn' : 'bf-ok') + '">↩ Undone: ' + out.restored + ' restored'
    + (out.kept ? ' · ' + out.kept + ' changed since, left as they are' : '')
    + (out.unchanged ? ' · ' + out.unchanged + ' unchanged' : '')
    + (out.failed ? ' · ' + out.failed + ' failed' : '') + ' · Annulé</div>';
  rb.innerHTML = head
    + '<div class="bf-sub">Screens and streams switch back on their next config check, usually within a minute.</div>'
    + '<div class="bf-rows">' + out.results.map(function (r) {
        if (r.status === 'restored') return _bfRow(r.code, '↩ ' + _bfLabel(r.from), _bfLabel(r.to));
        if (r.status === 'kept') return _bfNote(r.code, 'changed since — kept ' + _bfLabel(r.font), 'bf-warn');
        if (r.status === 'unchanged') return _bfNote(r.code, 'unchanged — ' + _bfLabel(r.font), 'bf-sub');
        return _bfNote(r.code, '✗ ' + (r.error || 'failed'), 'bf-bad');
      }).join('') + '</div>';
  rb.style.display = '';
}

async function bfLoad(keepStatus) {
  if (!document.getElementById('bfPanel')) return;
  _bfFillFonts();
  if (!_acGetToken()) {
    _bfSay('Sign in as an admin to set fonts across airports. · Connectez-vous en tant qu\'administrateur.', true);
    return;
  }
  try {
    var res = await _acFetch(_ddApi() + '/api/bulk-font?_oc=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) {
      _bfSay(res.status === 403 ? 'Sign in as an admin to set fonts across airports. · Réservé aux administrateurs.'
           : 'Could not read the airports\' fonts (HTTP ' + res.status + ').', true);
      return;
    }
    var doc = await res.json();
    // Only a correctly shaped answer becomes the list: an empty one would
    // preview every airport as Default when it is not.
    if (!doc || typeof doc !== 'object' || !doc.airports || typeof doc.airports !== 'object') {
      _bfSay('The fonts came back in a shape this cannot read — not touching anything.', true);
      return;
    }
    var fonts = {}, bad = {};
    Object.keys(doc.airports).forEach(function (c) {
      var a = doc.airports[c] || {};
      if (a.error) bad[c] = a.error; else fonts[c] = a.font ? String(a.font) : '';
    });
    _bf.fonts = fonts; _bf.bad = bad; _bf.last = doc.last || null; _bf.loaded = true;
  } catch (e) {
    _bfSay('Could not read the airports\' fonts: ' + e.message, true);
    return;
  }
  if (_bf.tour === null) {
    try {
      var r = await fetch('rotate.html?_oc=' + Date.now(), { cache: 'no-store' });
      _bf.tour = r.ok ? (bfParseTour(await r.text()) || false) : false;
    } catch (e) { _bf.tour = false; }
  }
  _bfRender();
  if (!keepStatus) _bfSay('');
}

// The link under the Customize font picker. On the desktop menu bar each
// console tab is its own dropdown, so open the Airport one; on the mobile
// console, switch tabs. Either way, land on this section.
function bfOpenFromCustomize(ev) {
  try {
    var titles = document.querySelectorAll('.mbar-title');
    for (var i = 0; i < titles.length; i++) {
      if (titles[i].textContent.replace('▾', '').trim() === 'Airport') {
        if (!titles[i].parentNode.classList.contains('open')) titles[i].click();
        break;
      }
    }
  } catch (e) {}
  try { if (typeof window.smSwitchTab === 'function') window.smSwitchTab('airport'); } catch (e) {}
  setTimeout(function () {
    var s = document.getElementById('bfSection');
    if (s && s.scrollIntoView) s.scrollIntoView({ block: 'start' });
  }, 80);
}

// Shown exactly when the Airport tab is (its own admin check decides that).
function _bfSyncLink() {
  try {
    var link = document.getElementById('cuBulkFontLink');
    if (!link) return;
    var tab = document.getElementById('smTabAirport');
    var vis = !!tab && tab.style.display !== 'none' && getComputedStyle(tab).display !== 'none';
    link.style.display = vis ? '' : 'none';
  } catch (e) {}
}
try { if (typeof window !== 'undefined') setInterval(_bfSyncLink, 3000); } catch (e) {}

try {
  if (typeof window !== 'undefined') {
    window.bfSetMode = bfSetMode; window.bfFormChanged = bfFormChanged; window.bfTogglePick = bfTogglePick;
    window.bfCustomAll = bfCustomAll; window.bfCustomAddGroup = bfCustomAddGroup; window.bfPreview = bfPreview;
    window.bfCancel = bfCancel; window.bfApply = bfApply; window.bfUndoAsk = bfUndoAsk; window.bfUndo = bfUndo;
    window.bfLoad = bfLoad; window.bfOpenFromCustomize = bfOpenFromCustomize;
  }
} catch (e) {}

// Loaded with the Airport tab, beside the dock and the screens.
try {
  var _bfOrigSwitch = window.smSwitchTab;
  window.smSwitchTab = function (tabId) {
    if (typeof _bfOrigSwitch === 'function') _bfOrigSwitch(tabId);
    if (tabId === 'airport') { try { bfLoad(); } catch (e) {} }
  };
} catch (e) {}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// THEME (v218.99.11)
// Light is the default — it is the mode used during the day. Dark is a toggle
// for nighttime. Auto-pick on first open based on local time (6am-7pm =
// light, else dark). Manual toggle wins and persists in localStorage.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function _smGetSavedTheme() {
  try { return localStorage.getItem('fids_console_theme') || ''; } catch (e) { return ''; }
}
function _smTimeOfDayTheme() {
  var h = new Date().getHours();
  return (h >= 6 && h < 19) ? 'light' : 'dark';
}
function smApplyTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') theme = 'light';
  var panel = document.getElementById('overlayMenu');
  if (panel) panel.setAttribute('data-theme', theme);
  // v23478 — AND EVERYTHING THE CONSOLE OPENS OUTSIDE ITSELF. The dark tokens
  // were scoped to .settings-sidebar[data-theme], but the pickers append their
  // modal to document.body, outside that element — so they never saw the theme
  // at all and sat on whatever they had hardcoded. Stamping the root as well
  // lets menu.css hand the same tokens to anything the console opens.
  try { document.documentElement.setAttribute('data-console-theme', theme); } catch (e) {}
  var icon = document.getElementById('smThemeToggleIcon');
  if (icon) icon.textContent = theme === 'dark' ? '☀' : '☾';
  var btn = document.getElementById('smThemeToggle');
  if (btn) btn.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
}
function smToggleTheme() {
  var panel = document.getElementById('overlayMenu');
  var current = (panel && panel.getAttribute('data-theme')) || 'light';
  var next = current === 'dark' ? 'light' : 'dark';
  smApplyTheme(next);
  try { localStorage.setItem('fids_console_theme', next); } catch (e) {}
}
function _smInitTheme() {
  var saved = _smGetSavedTheme();
  var theme = saved || _smTimeOfDayTheme();
  smApplyTheme(theme);
}

// v23484 — THE PICKER HAS TO LIVE ON THE BODY, NOT INSIDE THE PANEL.
// #mlPickerModal is position:fixed;inset:0, which
// should centre it on the viewport — except it is markup inside menu.html, which
// is injected into .ctrl, and fids.css:45 gives .ctrl.show `transform:
// translateY(0)` for its slide-in. ANY transform other than `none` makes that
// element the containing block for fixed-position descendants, so inset:0
// resolved against the panel's box instead of the screen and the dialog hung off
// the top edge with its first rows unreachable.
// Re-parenting to <body> on open is immune to that, and to any future ancestor
// that picks up a transform/filter/will-change. Cheap: the node moves once.
function _fidsDetachModal(modal) {
  try { if (modal && modal.parentElement !== document.body) document.body.appendChild(modal); } catch (e) {}
  // v24223 — a click inside it must not shut the menu bar dropdown it came from
  try { if (modal) modal.setAttribute('data-mbar-keep', ''); } catch (e) {}
  return modal;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// OPEN / CLOSE — push layout
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function openOverlayMenu() {
  var m = document.getElementById('overlayMenu');
  if (!m) return;
  if (!_acGetToken()) return;   // v24200 — the console is for signed-in staff only
  _smInitTheme();
  m.classList.add('open');
  document.body.classList.add('sidebar-open');
  var trigger = document.getElementById('menuTrigger');
  if (trigger) trigger.classList.remove('show');
  // Hide any playing video/image so it doesn't bleed through the menu and
  // doesn't get stuck visible after the menu closes. The scheduler will
  // re-pick a new piece of media after the cooldown expires.
  try { if (typeof _hideDestinationVideoOverlay === 'function') _hideDestinationVideoOverlay(); } catch (e) {}
  _syncMenu();
}

function closeOverlayMenu() {
  var m = document.getElementById('overlayMenu');
  if (!m) return;
  m.classList.remove('open');
  document.body.classList.remove('sidebar-open');
  var trigger = document.getElementById('menuTrigger');
  if (trigger) trigger.classList.add('show');
  // Reset cooldown so the scheduler can re-pick media right away
  try { window._lastVideoEndedAt = 0; } catch (e) {}
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SYNC MENU STATE WITH BOARD
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v24200 (review) — the display-type pills and the console label of the
// screen type, staff controls: painted here, for _syncMenu and for
// changeScreenType (fids-core.js) when the type changes
function _menuSyncDisplay(val) {
  ['main','gate','baggage','traffic'].forEach(function(t) {
    var btn = document.getElementById('smDisplay_' + t);
    if (btn) btn.classList.toggle('active', val === t);
  });
  // The air traffic screen (traffic.html) is offered only at an airport that
  // has one (window.FIDS_TRAFFIC_AIRPORTS, fids-core.js): its pill here and
  // its button on the visitor bar (menubar.js).
  var tAp = String((document.getElementById('apSel') || {}).value || '').toUpperCase();
  var tHas = !!(window.FIDS_TRAFFIC_AIRPORTS || {})[tAp];
  ['smDisplay_traffic', 'mbarTraffic'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.style.display = tHas ? '' : 'none';
  });
  var dLabel = document.getElementById('menuDisplayLabel');
  if (dLabel) {
    if (val === 'traffic') {
      var tWord = '';
      try { tWord = BoardStrings.bs('trafficTitle', BoardStrings.bootLangs()[0] || 'en'); } catch (e) {}
      dLabel.textContent = String(tWord || '').toUpperCase();
    } else {
      dLabel.textContent = ({ main: 'FIDS', gate: 'GIDS', baggage: 'BIDS' })[val] || 'FIDS';
    }
  }
}

function _syncMenu() {
  // Display type pills (and the console label)
  _menuSyncDisplay(typeof screenType !== 'undefined' ? screenType : 'main');

  // Sub-screen selector
  var sub = document.getElementById('menuSubScreen');
  var origSub = document.getElementById('subScreenSel');
  var wrap = document.getElementById('smSubScreenWrap');
  if (sub && origSub) {
    sub.innerHTML = origSub.innerHTML;
    sub.value = origSub.value;
    if (wrap) wrap.style.display = origSub.options.length > 0 ? '' : 'none';
  }

  // View mode
  ['dep','arr','rotate'].forEach(function(m) {
    var btn = document.getElementById('menuMode_' + m);
    if (btn) btn.classList.toggle('active', (typeof viewMode !== 'undefined' ? viewMode : 'rotate') === m);
  });

  // Screen setup — orientation pills + the three filter selects
  try { _menuFillScreenFilters(); } catch (e) {}

  // Languages
  if (typeof langs !== 'undefined') {
    ['en','fr','es','de','it','pt','ja','zh','ar'].forEach(function(l) {
      var btn = document.getElementById('menuLang_' + l);
      if (btn) btn.classList.toggle('active', langs.indexOf(l) !== -1);
    });
  }

  // Airport label
  var apLabel = document.getElementById('menuApLabel');
  var apSel = document.getElementById('apSel');
  if (apLabel && apSel) apLabel.textContent = apSel.value;

  // Mode label
  var modeLabel = document.getElementById('menuModeLabel');
  if (modeLabel) modeLabel.textContent = (typeof LIVE_MODE !== 'undefined' && LIVE_MODE) ? 'LIVE' : 'DEMO';

  var dot = document.getElementById('menuDot');
  if (dot) dot.style.background = (typeof LIVE_MODE !== 'undefined' && LIVE_MODE) ? '#10b981' : '#eab308';

  // Header badge
  var badge = document.getElementById('menuBadge');
  if (badge) {
    var live = typeof LIVE_MODE !== 'undefined' && LIVE_MODE;
    badge.className = 'sm-header-badge ' + (live ? 'live' : 'demo');
    badge.textContent = live ? 'LIVE' : 'DEMO';
  }

  // Background mode pills
  var bgMode = (typeof GATE_BG_MODE !== 'undefined') ? GATE_BG_MODE : (typeof gateBgMode !== 'undefined' ? gateBgMode : 'photo');
  ['light','dark','sky','photo','airline','custom','sunset','storm','space','aurora'].forEach(function(m) {
    var btn = document.getElementById('smBg_' + m);
    if (btn) btn.classList.toggle('active', bgMode === m);
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MENU ACTIONS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// v24145 — ONE LINK HELPER. Every board link the menu builds goes through
// fidsBoardUrl (host-airport.js): the airport address on .com and .ca, the
// old relative page.html?ap= link where a page cannot leave its origin (a
// preview, a frame, an admin signed in here). The fallback is that old link,
// for a page that somehow lacks host-airport.js.
function _menuBoardUrl(code, page, params) {
  try { if (typeof window.fidsBoardUrl === 'function') return window.fidsBoardUrl(code, page, params); } catch (e) {}
  var q = 'ap=' + encodeURIComponent(code);
  for (var k in (params || {})) if (Object.prototype.hasOwnProperty.call(params, k) && params[k]) q += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  return page + '.html?' + q;
}

// v24145 — the airport this page shows when the address carries no ?ap=:
// the airport address it is on (host-airport.js), else this tab, else YQM.
function _menuHostAirport() {
  try { if (window.__ocFromHost) return String(window.__ocFromHost).toUpperCase(); } catch (e) {}
  try { var s = sessionStorage.getItem('fids_airport'); if (s) return String(s).toUpperCase(); } catch (e) {}
  return '';
}

function menuChangeDisplay(type) {
  var currentPage = window.location.pathname.split('/').pop().replace('.html','');
  var targetMap = { main: 'fids', gate: 'gids', baggage: 'bids', traffic: 'traffic' };
  var target = targetMap[type] || 'fids';

  // the air traffic screen is a page of its own, with no screen type to switch to here
  if (currentPage === 'traffic' && target === 'traffic') {
    closeOverlayMenu();
    return;
  }
  if (currentPage === target) {
    var sel = document.getElementById('screenTypeSel');
    if (sel) sel.value = type;
    if (typeof changeScreenType === 'function') changeScreenType(type);
    setTimeout(_syncMenu, 300);
    return;
  }

  var ap = (document.getElementById('apSel') || {}).value || 'YQM';
  var mode = (typeof LIVE_MODE !== 'undefined' && LIVE_MODE) ? 'live' : 'demo';
  closeOverlayMenu();
  setTimeout(function() {
    window.location.href = _menuBoardUrl(ap, target, { mode: mode });
  }, 200);
}

function menuChangeSubScreen(val) {
  if (typeof changeSubScreen === 'function') changeSubScreen(val);
}

function menuSetViewMode(m) {
  if (typeof setViewMode === 'function') setViewMode(m);
  _syncMenu();
}

// ━━━ SCREEN SETUP — orientation + per-monitor filters ━━━━━━━━━━━━━━━━━━
// Same three filters the URL takes,
// driven by clicks instead. Every control writes the URL back into the
// address bar, so the menu and the URL are never two ways of saying
// different things — and 'Copy Screen URL' hands over exactly what to paste
// into the next kiosk.

function _menuScreenUrl() {
  var u = new URL(window.location.href);
  function set(k, v) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  try {
    // v24145 — on its own airport address a board needs no ?ap=: it is not
    // added there, though one the address already carries is kept in step
    // (a registered screen compares it with its assignment).
    var _apV = (document.getElementById('apSel') || {}).value || '';
    if (u.searchParams.has('ap') || String(_apV).toUpperCase() !== String(window.__ocFromHost || '').toUpperCase()) set('ap', _apV);
    set('terminal', typeof filterTerminal !== 'undefined' ? filterTerminal : '');
    set('airline',  typeof filterAirline  !== 'undefined' ? filterAirline  : '');
    set('region',   typeof filterRegion   !== 'undefined' ? filterRegion   : '');
    // the aliases the docs also accept — one spelling in the bar, not two
    u.searchParams.delete('term');
    u.searchParams.delete('al');
  } catch (e) {}
  return u;
}

function _menuSyncUrl() {
  try { history.replaceState(null, '', _menuScreenUrl().toString()); } catch (e) {}
}

// v24231 — how this TV is turned when its address does not say: its own
// choice on its line in the Screens list (fidsScreenChoices), else ''.
function _menuListedTurn() {
  try { return (window.fidsScreenChoices && window.fidsScreenChoices.turned()) || ''; } catch (e) { return ''; }
}

// Orientation is the one control that cannot apply live: ?rot= is read by an
// inline script in the document HEAD, before layout, because it swaps the
// reported innerWidth/innerHeight. Changing it means reloading.
function menuSetOrientation(rot) {
  var u = _menuScreenUrl();
  var listed = '';
  try { listed = (window.fidsScreenChoices && window.fidsScreenChoices.stored().turned) || ''; } catch (e) {}
  u.searchParams.delete('rot');
  u.searchParams.delete('orient');
  if (rot === '90' || rot === '270') u.searchParams.set('rot', rot);
  // v24231 — Auto on a TV turned on its line in the Screens list: the address
  // says so (rot=0), as the address wins over the list on its page
  else if (rot !== 'up' && listed) u.searchParams.set('rot', '0');
  // 'Force Upright' is the escape hatch for a screen that IS portrait but
  // whose viewport did not read as one when the page loaded — a rotator
  // iframe, a window opened landscape and moved, a kiosk shell that reports
  // its pre-rotation size. Auto-detection cannot see any of those; an
  // explicit flag can.
  else if (rot === 'up') u.searchParams.set('orient', 'portrait');
  if (typeof closeOverlayMenu === 'function') closeOverlayMenu();
  setTimeout(function () { window.location.href = u.toString(); }, 200);
}

function menuSetScreenFilter(kind, val) {
  val = (val || '').trim();
  try {
    if (kind === 'terminal') filterTerminal = val;
    else if (kind === 'airline') filterAirline = val.toUpperCase();
    else if (kind === 'region') filterRegion = val;
  } catch (e) { return; }
  _menuSyncUrl();
  try { if (typeof currentPage !== 'undefined') currentPage = 0; } catch (e) {}
  try { if (typeof updateFilterCount === 'function') updateFilterCount(); } catch (e) {}
  try { if (typeof render === 'function') render(); } catch (e) {}
  _syncMenu();
}

function menuClearScreenFilters() {
  try { filterTerminal = ''; filterAirline = ''; filterRegion = ''; } catch (e) {}
  _menuSyncUrl();
  try { if (typeof updateFilterCount === 'function') updateFilterCount(); } catch (e) {}
  try { if (typeof render === 'function') render(); } catch (e) {}
  _syncMenu();
}

// v24231 — THE COPIED ADDRESS MAKES THE NEXT KIOSK THE SAME AS THIS ONE.
// The address of the page carries the airport, the filters and a turned
// screen; the languages, departures or arrivals and the gate or belt on
// screen stayed in this browser, so the kiosk set up from a copy did not
// match. They are written out here, in the copy only (written into the
// address of this page they would hold it to them). The code of a TV in the
// Screens list is left out: a second TV with that code would follow the line
// of the first, and a copy is for a kiosk that is not in the list. What the
// list chose for this TV comes along as words in the address.
function _menuCopyAddress() {
  var u = _menuScreenUrl();
  function set(k, v) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  try {
    if (/^[A-HJ-NP-Z2-9]{6}$/.test(u.searchParams.get('screen') || '')) u.searchParams.delete('screen');
    // the languages, in their order (the first is the main one), when they
    // were chosen: by the address, on its line in the Screens list, or
    // picked in this browser (fids_langs_<IATA>). On the languages of the
    // airport the copy leaves them out, so a kiosk set up from it follows
    // the airport when its languages change.
    var chosenL = !!(u.searchParams.get('langs') || u.searchParams.get('lang'));
    if (!chosenL) { try { chosenL = !!(window.fidsScreenChoices && window.fidsScreenChoices.langs()); } catch (eL) {} }
    if (!chosenL) {
      try {
        var apL = String((document.getElementById('apSel') || {}).value || '').toUpperCase();
        chosenL = !!(apL && window.localStorage.getItem('fids_langs_' + apL));
      } catch (eS) {}
    }
    if (chosenL && typeof langs !== 'undefined' && Array.isArray(langs) && langs.length) {
      set('langs', langs.join(','));
      u.searchParams.delete('lang');                       // one spelling in the copy
    }
    var page = (document.body && document.body.getAttribute('data-page')) || 'fids';
    if (page === 'fids') {
      var vm = (typeof viewMode !== 'undefined') ? viewMode : '';
      var m = u.searchParams.get('mode') || '';
      if (vm === 'dep' || vm === 'arr') u.searchParams.set('mode', vm);
      else if (m === 'dep' || m === 'arr') u.searchParams.delete('mode');
    }
    var st = (typeof screenType !== 'undefined') ? screenType : '';
    var sub = (typeof subScreenVal !== 'undefined') ? String(subScreenVal || '') : '';
    if (page === 'gids' && st === 'gate' && sub) set('gate', sub);
    if (page === 'bids' && st === 'baggage' && sub && (typeof BIDS_UNASSIGNED === 'undefined' || sub !== BIDS_UNASSIGNED)) {
      set('belt', sub);
      u.searchParams.delete('carousel');
    }
    // a turned screen the address does not say: from its line in the list
    if (!u.searchParams.get('rot') && !u.searchParams.get('orient')) {
      var t = _menuListedTurn();
      if (t === '90' || t === '270') u.searchParams.set('rot', t);
      else if (t === 'up') u.searchParams.set('orient', 'portrait');
    }
  } catch (e) {}
  return u;
}

function menuCopyScreenUrl() {
  var url = _menuCopyAddress().toString();
  // v24145 — what goes into the next kiosk is the airport address of this
  // screen, not the address this page happens to be on (an admin signed in
  // on fids.<zone> stays there; the screen it sets up does not).
  try {
    if (typeof window.fidsAirportAddress === 'function') {
      var _cu = new URL(url);
      var _ca = window.fidsAirportAddress({ hostname: _cu.hostname, pathname: _cu.pathname, search: _cu.search, hash: _cu.hash },
        { fallback: (document.getElementById('apSel') || {}).value || _menuHostAirport() }, window.fidsHostAirport, window.fidsRealIata);
      if (_ca) url = _ca;
    }
  } catch (e) {}
  var btn = document.getElementById('menuCopyUrlBtn');
  function done(ok) {
    if (!btn) return;
    var old = btn.textContent;
    btn.textContent = ok ? 'Copied ✓' : url;
    setTimeout(function () { btn.textContent = old; }, ok ? 1600 : 6000);
  }
  // Kiosks are often served over plain http or run an old browser, where
  // navigator.clipboard is simply absent — fall back to the textarea trick,
  // and if even that fails show the URL so it can be read off the screen.
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      return;
    }
  } catch (e) {}
  try {
    var ta = document.createElement('textarea');
    ta.value = url; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    done(ok);
  } catch (e) { done(false); }
}

// Options come from the flights actually on the board right now, so a
// terminal or carrier that this airport does not have never appears.
//
// Built with createElement + textContent, never innerHTML: the current
// values reach this function from the QUERY STRING, so string-concatenating
// them into markup is an injection through a URL somebody could hand an
// operator. CodeQL flagged exactly that on the first cut of this function
// (three high-severity 'DOM text reinterpreted as HTML' alerts). The
// airline names are feed-derived too, which is no safer.
function _menuOption(value, label) {
  var o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  return o;
}
// v24200 (review) — the first entry of a Show only list, or one terminal
function _menuFilterWord(kind, value) {
  try { if (typeof fidsBarFilterWord === 'function') return fidsBarFilterWord(kind, value); } catch (e) {}
  return value ? String(value) : '—';
}
function _menuFillScreenFilters() {
  var terms = [], airs = {};
  try {
    var all = (data.dep || []).concat(data.arr || []);
    var tSeen = {};
    all.forEach(function (f) {
      var t = (f.terminal || '').toString().trim().toUpperCase().replace(/^T/, '');
      if (t && t !== '—' && !tSeen[t]) { tSeen[t] = 1; terms.push(t); }
      var a = (f.airline || '').toString().trim().toUpperCase();
      if (a) airs[a] = (typeof AIRLINE_NAME !== 'undefined' && AIRLINE_NAME[a]) || a;
    });
  } catch (e) {}
  terms.sort();

  var tSel = document.getElementById('menuFilterTerminal');
  if (tSel) {
    var tCur = (typeof filterTerminal !== 'undefined' ? filterTerminal : '')
      .toString().toUpperCase().replace(/^T/, '');
    tSel.textContent = '';
    // v24200 (review) — a visitor reads these: store words in the lead
    // language of the board (fidsBarFilterWord in fids-core.js)
    if (typeof _menuBarLangOn === 'function') _menuBarLangOn(tSel);
    tSel.appendChild(_menuOption('', _menuFilterWord('terminal', '')));
    terms.forEach(function (t) { tSel.appendChild(_menuOption(t, _menuFilterWord('terminal', t))); });
    // A terminal filter set from a URL for an airport whose board has no
    // terminal column would vanish from the list and silently reset — keep it.
    if (tCur && terms.indexOf(tCur) === -1) tSel.appendChild(_menuOption(tCur, _menuFilterWord('terminal', tCur)));
    tSel.value = tCur;
    tSel.parentElement.style.display = (terms.length || tCur) ? '' : 'none';
  }

  var aSel = document.getElementById('menuFilterAirline');
  if (aSel) {
    var aCur = (typeof filterAirline !== 'undefined' ? filterAirline : '').toString().toUpperCase();
    var codes = Object.keys(airs).sort(function (x, y) { return airs[x].localeCompare(airs[y]); });
    aSel.textContent = '';
    var _anyAir = _menuOption('', _menuFilterWord('airline'));
    if (typeof _menuBarLangOn === 'function') _menuBarLangOn(_anyAir);
    aSel.appendChild(_anyAir);
    codes.forEach(function (c) { aSel.appendChild(_menuOption(c, airs[c])); });
    if (aCur && codes.indexOf(aCur) === -1) aSel.appendChild(_menuOption(aCur, aCur));
    aSel.value = aCur;
  }

  var rSel = document.getElementById('menuFilterRegion');
  if (rSel) {
    var rCur = (typeof filterRegion !== 'undefined' ? filterRegion : '').toString().toLowerCase();
    if (rCur && !Array.prototype.some.call(rSel.options, function (o) { return o.value === rCur; })) {
      rSel.appendChild(_menuOption(rCur, rCur));
    }
    rSel.value = rCur;
  }

  var rot = '0';
  try {
    var qp = new URLSearchParams(window.location.search);
    // v24231 — else as the Screens list turned this TV (Auto when neither)
    rot = qp.get('rot') || (qp.get('orient') === 'portrait' ? 'up' : '') || _menuListedTurn() || '0';
  } catch (e) {}
  ['0', 'up', '90', '270'].forEach(function (r) {
    var b = document.getElementById('menuRot_' + r);
    if (b) b.classList.toggle('active', rot === r);
  });
}


function menuToggleLang(l) {
  if (typeof toggleLang === 'function') toggleLang(l);
  _syncMenu();
}

function menuSetBg(mode) {
  if (typeof setDedicatedBgMode === 'function') {
    setDedicatedBgMode(mode);
  } else {
    try {
      if (typeof setGateBgMode === 'function') setGateBgMode(mode);
      if (typeof dedicatedRenderKey !== 'undefined') dedicatedRenderKey = '';
      if (typeof renderDedicatedScreen === 'function') renderDedicatedScreen();
      else if (typeof render === 'function') render();
    } catch (e) { console.error('[menu] menuSetBg failed:', e); }
  }
  _syncMenu();
}

function menuChangeFont(fontName) {
  if (typeof changeFont === 'function') {
    changeFont(fontName);
  } else {
    var _fam = fontName + ", 'Helvetica Neue', Helvetica, Arial, sans-serif";
    document.body.style.fontFamily = (typeof BoardStrings !== 'undefined') ? BoardStrings.withScripts(_fam) : _fam;
  }
  try { localStorage.setItem('fids_font', fontName); } catch(e) {}
}

function menuGoToPicker() {
  closeOverlayMenu();
  window.location.href = 'picker.html';
}

// v24200 — LOGOUT ENDS THE SESSION, IN BOTH STORES, AND THIS SCREEN STAYS UP.
// It cleared sessionStorage only, while the token reader looks at the durable
// localStorage copy first, so the next load was signed in again for up to
// 24 hours. fidsSignOut (fids-core.js) clears the four keys clearToken in
// auth.js clears; the page then reloads as itself, signed out, without the
// login or live words in its address that would open the login dialog again.
function menuLogout() {
  try { closeOverlayMenu(); } catch (e) {}
  if (typeof fidsSignOut === 'function') {
    fidsSignOut();
  } else {
    try { localStorage.removeItem('fids_token'); localStorage.removeItem('fids_user'); } catch (e) {}
    try { sessionStorage.removeItem('fids_token'); sessionStorage.removeItem('fids_user'); } catch (e) {}
  }
  try { sessionStorage.removeItem('fids_mode'); } catch (e) {}
  _menuReloadSignedOut();
}
function _menuReloadSignedOut() {
  var here = String(window.location.href);
  var next = here;
  try {
    var u = new URL(here);
    u.searchParams.delete('login');
    u.searchParams.delete('live');
    if (u.hash === '#login' || u.hash === '#live') u.hash = '';
    next = u.toString();
  } catch (e) {}
  if (next === here) { window.location.reload(); return; }
  // One navigation, and nothing after it. The new address has no fragment,
  // so replace() loads the page again even when only #login or #live was
  // taken off (only an address that keeps a fragment moves within the page).
  // A reload() called after it went to the old address, #login still on it,
  // and cancelled the replace: the screen came back signed out with the
  // login dialog open.
  window.location.replace(next);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PRESET SYSTEM (localStorage-backed)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
var _PRESETS_KEY = 'fids_user_presets';
var _ACTIVE_PRESET_KEY = 'fids_active_preset';
var _editingPresetId = null;

var _DEFAULT_PRESETS = [
  { id: 'gold',     name: 'Gold (Default)', accent: '#eab308', bg: '#0c0c0e', text: '#ffffff', logo: '', builtin: true },
  { id: 'classic',  name: 'Classic Amber',  accent: '#f59e0b', bg: '#0f0f10', text: '#ffffff', logo: '', builtin: true },
  { id: 'midnight', name: 'Midnight',       accent: '#818cf8', bg: '#0a0a12', text: '#ffffff', logo: '', builtin: true },
  { id: 'terminal', name: 'Terminal Green', accent: '#22c55e', bg: '#060d06', text: '#d4ffda', logo: '', builtin: true },
  { id: 'light',    name: 'Light',          accent: '#334155', bg: '#f0f0f0', text: '#1a1a1e', logo: '', builtin: true },
  { id: 'slate',    name: 'Slate Blue',     accent: '#0ea5e9', bg: '#f0f4f8', text: '#1e293b', logo: '', builtin: true }
];

// v23776 — ONE LIBRARY, TWO LISTS.
// There are two preset stores: this one ('fids_user_presets', the sidebar
// swatches, flat accent/bg/text) and the Customize library ('fids_presets',
// {colors:{…}}), which is the one that syncs to the airport config and
// therefore the one that survives a new browser. Only the second was ever
// pulled from the cloud, so a signed-in operator on a fresh profile saw an
// empty sidebar while the airport held dozens of palettes. The sidebar reads
// both now; a cloud palette is mapped onto the flat shape the swatches draw.
function _presetFromLibrary(p) {
  var c = (p && p.colors) || {};
  return { id: p.id, name: p.name, accent: c.accent || c.hdr || '#eab308',
           bg: c.bg || '#0c0c0e', text: c.text || '#ffffff', logo: '', savedAt: p.savedAt || 0 };
}
function _getPresets() {
  var user = [];
  try { user = JSON.parse(localStorage.getItem(_PRESETS_KEY) || '[]'); } catch(e) {}
  var lib = [];
  try { lib = (typeof _cuPresetsAll === 'function' ? _cuPresetsAll() : []).map(_presetFromLibrary); } catch(e) {}
  var byId = {}, out = [];
  user.concat(lib).forEach(function (p) { if (p && p.id && !byId[p.id]) { byId[p.id] = 1; out.push(p); } });
  return _DEFAULT_PRESETS.concat(out);
}

function _getUserPresets() {
  try { return JSON.parse(localStorage.getItem(_PRESETS_KEY) || '[]'); } catch(e) { return []; }
}

function _saveUserPresets(list) {
  try { localStorage.setItem(_PRESETS_KEY, JSON.stringify(list)); } catch(e) {}
}

function _getActivePresetId() {
  try { return localStorage.getItem(_ACTIVE_PRESET_KEY) || 'gold'; } catch(e) { return 'gold'; }
}

function _setActivePresetId(id) {
  try { localStorage.setItem(_ACTIVE_PRESET_KEY, id); } catch(e) {}
}

function smRenderPresets() {
  var list = document.getElementById('smPresetList');
  if (!list) return;
  var presets = _getPresets();
  var activeId = _getActivePresetId();
  var html = '';
  for (var i = 0; i < presets.length; i++) {
    var p = presets[i];
    var isActive = p.id === activeId;
    var logoHtml = p.logo
      ? '<img class="sm-preset-logo" src="' + p.logo + '" onerror="this.style.display=\'none\'">'
      : '';
    var actions = p.builtin
      ? ''
      : '<div class="sm-preset-actions">'
        + '<button class="sm-preset-btn" onclick="event.stopPropagation();smEditPreset(\'' + p.id + '\')" title="Edit">&#9998;</button>'
        + '<button class="sm-preset-btn delete" onclick="event.stopPropagation();smDeletePresetById(\'' + p.id + '\')" title="Delete">&#10005;</button>'
        + '</div>';
    html += '<div class="sm-preset' + (isActive ? ' active' : '') + '" onclick="smActivatePreset(\'' + p.id + '\')">'
      + '<div class="sm-preset-swatch" style="background:' + p.accent + ';"></div>'
      + logoHtml
      + '<div class="sm-preset-name">' + p.name + '</div>'
      + actions
      + '</div>';
  }
  list.innerHTML = html;
}

function smActivatePreset(id, _bootRestore) {
  // v24200 — picking a preset is a menu action: staff only (the boot replay
  // below is gated by its own caller).
  if (!_bootRestore && !_acGetToken()) return;
  // A pinned URL theme (kiosk/stream, e.g. ?theme=mist) is authoritative. Do
  // NOT let a saved custom preset override it by injecting the #dynamicTheme
  // block (body{background:…!important}) — that leak forced the BAGGAGE screen
  // dark (#544f4f) on ?theme=mist. Enforce the pin and bail.
  // v23182 — same correction as setTheme() in fids-core.js. This function is
  // fired unprompted 300ms after every board load (see the setTimeout below),
  // so it is the second of the two things that wiped a cloud-saved palette off
  // a ?theme=mist stream URL. The legacy #dynamicTheme leak still goes; a
  // resolved custom palette stays.
  try {
    var _pin = (new URLSearchParams(window.location.search).get('theme') || '').trim().toLowerCase();
    if (/^(mist|tus-teal|tus-teal-deep)$/.test(_pin)) {
      var _dt = document.getElementById('dynamicTheme'); if (_dt) _dt.remove();
      if ((document.body.dataset.fidsTheme || '') === 'custom') return;
      var _cr = document.getElementById('_fidsCustomThemeRules'); if (_cr) _cr.remove();
      document.body.dataset.fidsTheme = _pin;
      ['--fids-banner-bg','--fids-banner-text','--fids-banner-accent',
       '--fids-bg','--fids-text','--fids-stripe','--fids-divider','--fids-row-odd']
        .forEach(function (k) { document.body.style.removeProperty(k); });
      return;
    }
  } catch (e) {}
  var presets = _getPresets();
  var preset = null;
  for (var i = 0; i < presets.length; i++) {
    if (presets[i].id === id) { preset = presets[i]; break; }
  }
  if (!preset) return;
  _setActivePresetId(id);

  if (preset.builtin && typeof setTheme === 'function') {
    setTheme(id, _bootRestore);   // v23215 — replay calls never persist
  } else {
    // Use explicit preset values
    document.body.dataset.fidsTheme = 'custom';
    var accent = preset.accent;
    var hdr = preset.hdr || '#27272a';
    var hdrText = preset.hdrText || '#ffffff';
    var hdrMuted = _hexToRgba(hdrText, 0.5);
    var bg = preset.bg;
    var rowOdd = preset.rowOdd || '#ffffff';
    var rowEven = preset.rowEven || '#f4f4f5';
    var rowText = preset.text;
    var rowMuted = _hexToRgba(rowText, 0.45);
    var isLight = _isLightColor(rowOdd);
    var border = isLight ? '#e4e4e7' : _lighten(bg, 1.8);

    var old = document.getElementById('dynamicTheme');
    if (old) old.remove();
    var s = document.createElement('style');
    s.id = 'dynamicTheme';
    s.textContent =
      'body { background: ' + bg + ' !important; }' +
      '.hdr { background: ' + hdr + ' !important; border-bottom-color: ' + accent + ' !important; }' +
      '.hdr-board, .hdr-clock { color: ' + accent + ' !important; }' +
      '.hdr-apname { color: ' + hdrText + ' !important; }' +
      '.hdr-date, .hdr-fc-day .fc-label { color: ' + hdrMuted + ' !important; }' +
      '.hdr-fc-now, .hdr-fc-day .fc-temp { color: ' + hdrText + ' !important; }' +
      '.hdr-temp svg { stroke: ' + hdrMuted + ' !important; }' +
      '.subbar { background: ' + hdr + ' !important; }' +
      '.subbar-other { color: ' + hdrMuted + ' !important; }' +
      '.view-tab { color: ' + hdrMuted + ' !important; }' +
      '.view-tab.active { color: ' + accent + ' !important; border-bottom-color: ' + accent + ' !important; }' +
      'thead tr { background: ' + (isLight ? rowEven : hdr) + ' !important; }' +
      'thead th { color: ' + (isLight ? '#52525b' : hdrMuted) + ' !important; }' +
      // Bump specificity to body[data-fids-theme="custom"] #fidsTable so these
      // win over the per-theme hardcoded rules like body[data-fids-theme="navy"]
      // #fidsTable tbody tr:nth-child(even) which set the row colors when no
      // theme attribute matches. Without this, custom row colors are silently
      // overridden by whatever theme attribute is on body.
      'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(odd),' +
      'tbody tr' + _cuNsF + ':nth-child(odd) { background: ' + rowOdd + ' !important; }' +
      'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(even),' +
      'tbody tr' + _cuNsF + ':nth-child(even) { background: ' + rowEven + ' !important; }' +
      'body[data-fids-theme="custom"] #fidsTable tr' + _cuNsF + ' .td-date,' +
      'body[data-fids-theme="custom"] #fidsTable tr' + _cuNsF + ' .td-time,' +
      'body[data-fids-theme="custom"] #fidsTable tr' + _cuNsF + ' .td-dest,' +
      'body[data-fids-theme="custom"] #fidsTable tr' + _cuNsF + ' .td-flight,' +
      '.td-date, .td-time, .td-dest, .td-flight { color: ' + rowText + ' !important; }' +
      '.logo-fallback { color: ' + rowText + ' !important; }' +
      '.wx-temp { color: ' + rowMuted + ' !important; }' +
      'tbody td { border-bottom-color: ' + border + ' !important; }' +
      (isLight ? '.td-logo .full-logo { background: rgba(255,255,255,0.9); padding: 2px 12px; border-radius: 3px; }' : '') +
      '.ticker { background: ' + hdr + ' !important; border-top-color: ' + accent + ' !important; }' +
      '.ticker span { color: ' + hdrMuted + ' !important; }' +
      '.ctrl { background: ' + hdr + ' !important; }' +
      '.ctrl label, .ctrl-info { color: ' + hdrMuted + ' !important; }' +
      '.dot.on { background: ' + accent + ' !important; }' +
      '.gate-redline-top, .gate-redline-bottom, .gate-separator { background: ' + accent + ' !important; }' +
      '.gate-footer, .gate-footer-next { background: ' + hdr + ' !important; }' +
      '.gate-footer-left span, .gate-footer-right { color: ' + hdrMuted + ' !important; }' +
      '.gate-footer-next-val { color: ' + accent + ' !important; }' +
      '.ac-hdr { background: ' + hdr + ' !important; border-bottom-color: ' + accent + ' !important; }' +
      '.ac-hdr span { color: ' + hdrText + ' !important; }' +
      '.ac-bag-list { background: ' + bg + ' !important; }' +
      '.ac-bag-row { color: ' + rowText + ' !important; border-bottom-color: ' + border + ' !important; }' +
      '.ac-bag-row:nth-child(odd)  { background: ' + rowOdd + ' !important; }' +
      '.ac-bag-row:nth-child(even) { background: ' + rowEven + ' !important; }' +
      '.status-msg { color: ' + rowMuted + ' !important; }' +
      '.flight-card { background: ' + rowOdd + ' !important; }' +
      '.card-time, .card-city { color: ' + rowText + ' !important; }' +
      '.card-flight { color: ' + rowMuted + ' !important; }' +
      '.mobile-cards-scroll { background: ' + bg + ' !important; }' +
      // ── v2 banner: drive CSS variables from the custom preset so
      //    the new banner picks up the user-picked colors. Mirrors the
      //    block in setTheme() / fids-core.js. Without this, custom
      //    presets only repaint the legacy DOM and the v2 banner +
      //    table cells stay frozen at the previous theme. ──
      'body { ' +
        '--fids-banner-bg: ' + hdr + ' !important; ' +
        '--fids-banner-accent: ' + accent + ' !important; ' +
        '--fids-banner-text: ' + hdrText + ' !important; ' +
        '--fids-bg: ' + bg + ' !important; ' +
        '--fids-text: ' + (isLight ? rowText : '#ffffff') + ' !important; ' +
        '--fids-stripe: ' + (isLight ? rowEven : 'rgba(255,255,255,0.025)') + ' !important; ' +
      '}' +
      '.fids-board-label, .fids-banner-time, .fids-banner-date { color: ' + hdrText + ' !important; }' +
      '.fids-airport-pill, .fids-board-icon { background: #ffffff !important; }' +
      '.fids-airport-iata { color: ' + hdr + ' !important; }' +
      '.fids-airport-name { color: rgba(0,0,0,0.6) !important; }' +
      '.fids-board-icon svg { fill: ' + hdr + ' !important; }' +
      // v2 cells use rowText so light themes get dark text, dark themes get light
      '.td-airline, .fids-airline-name, .td-gate, .td-status, ' +
      '.td-wx .fids-cell-weather span:not(.fids-wx-cell) { color: ' + rowText + ' !important; }' +
      '.td-status.fids-status-departed, .td-status.fids-status-arrived, ' +
      '.td-status.fids-status-gate-closed, tbody tr.faded td { color: ' + rowMuted + ' !important; }' +
      '.td-status.fids-status-now, .td-status.fids-status-delayed, .td-status.fids-status-final { color: ' + (isLight ? '#b45309' : '#fbbf24') + ' !important; }';

    document.head.appendChild(s);

    // Apply header brand logo
    var logoEl = document.getElementById('hdrAirlineLogo');
    if (logoEl) {
      if (preset.logo) {
        logoEl.src = preset.logo;
        logoEl.style.display = 'block';
      } else {
        logoEl.style.display = 'none';
        logoEl.src = '';
      }
    }

    if (typeof render === 'function') render();
    if (typeof renderDedicatedScreen === 'function') {
      dedicatedRenderKey = '';
      renderDedicatedScreen();
    }
  }
  smRenderPresets();
  // v23214 — a preset picked from the GRID reaches every screen too, not
  // just this device: mirror the choice into the per-airport Customize
  // prefs and write through to the cloud (same channel the Customize tab
  // now uses). Builtin presets travel as their theme name; a custom preset
  // travels as its RESOLVED colours via _cuCloudPush. NEVER on the boot
  // restore — a device replaying its stored preset at load must not stamp
  // a fresh save over a newer airport-wide choice.
  if (_bootRestore) return;
  try {
    var _gpPrefs = _cuLoad() || {};
    if (preset.builtin) {
      // Only the BOARD themes are valid cloud theme values; the legacy demo
      // themes (gold/midnight/…) stay device-local — pushing their ids would
      // land a name applyAirportConfigToBoard rejects on every other screen.
      if (!/^(tus-teal|tus-teal-deep|mist)$/.test(id)) return;
      _gpPrefs.theme = id; delete _gpPrefs.themePresetId; delete _gpPrefs.customColors;
    }
    else {
      _gpPrefs.theme = 'custom'; _gpPrefs.themePresetId = id;
      var _gpc = preset.colors || preset;
      _gpPrefs.customColors = {
        accent: _gpc.accent || '#eab308', hdr: _gpc.hdr || '#27272a',
        hdrText: _gpc.hdrText || '#ffffff', bg: _gpc.bg || '#0c0c0e',
        rowOdd: _gpc.rowOdd || _gpc.bg || '#0c0c0e',
        rowEven: _gpc.rowEven || _gpc.bg || '#111827',
        text: _gpc.text || '#ffffff'
      };
    }
    _cuSave(_gpPrefs);
    // v24200 — the airport is sent the look this pick chose and nothing else
    // this device holds (see cuApplyAndSave).
    _cuCloudPush(_acCurrentCode(), preset.builtin ? { theme: _gpPrefs.theme }
      : { theme: 'custom', themePresetId: id, customColors: _gpPrefs.customColors });
  } catch (e) {}
}

// Color utility helpers
function _isLightColor(hex) {
  hex = hex.replace('#', '');
  var r = parseInt(hex.substring(0, 2), 16);
  var g = parseInt(hex.substring(2, 4), 16);
  var b = parseInt(hex.substring(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 128;
}
function _lighten(hex, factor) {
  hex = hex.replace('#', '');
  var r = Math.min(255, Math.round(parseInt(hex.substring(0, 2), 16) * factor));
  var g = Math.min(255, Math.round(parseInt(hex.substring(2, 4), 16) * factor));
  var b = Math.min(255, Math.round(parseInt(hex.substring(4, 6), 16) * factor));
  return '#' + r.toString(16).padStart(2,'0') + g.toString(16).padStart(2,'0') + b.toString(16).padStart(2,'0');
}
function _hexToRgba(hex, alpha) {
  hex = hex.replace('#', '');
  var r = parseInt(hex.substring(0, 2), 16);
  var g = parseInt(hex.substring(2, 4), 16);
  var b = parseInt(hex.substring(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

function smNewPreset() {
  _editingPresetId = null;
  document.getElementById('smPresetName').value = '';
  document.getElementById('smPresetLogo').value = '';
  document.getElementById('smPresetAccent').value = '#eab308';
  document.getElementById('smPresetAccentHex').value = '#eab308';
  document.getElementById('smPresetHdr').value = '#27272a';
  document.getElementById('smPresetHdrHex').value = '#27272a';
  document.getElementById('smPresetHdrText').value = '#ffffff';
  document.getElementById('smPresetHdrTextHex').value = '#ffffff';
  document.getElementById('smPresetBg').value = '#18181b';
  document.getElementById('smPresetBgHex').value = '#18181b';
  document.getElementById('smPresetRowOdd').value = '#ffffff';
  document.getElementById('smPresetRowOddHex').value = '#ffffff';
  document.getElementById('smPresetRowEven').value = '#f4f4f5';
  document.getElementById('smPresetRowEvenHex').value = '#f4f4f5';
  document.getElementById('smPresetText').value = '#18181b';
  document.getElementById('smPresetTextHex').value = '#18181b';
  document.getElementById('smDeletePresetBtn').style.display = 'none';
  document.getElementById('smPresetLogoPreview').style.display = 'none';
  document.getElementById('smPresetEditor').style.display = 'block';
}

function smEditPreset(id) {
  var userPresets = _getUserPresets();
  var p = null;
  for (var i = 0; i < userPresets.length; i++) {
    if (userPresets[i].id === id) { p = userPresets[i]; break; }
  }
  if (!p) return;
  _editingPresetId = id;
  document.getElementById('smPresetName').value = p.name || '';
  document.getElementById('smPresetLogo').value = p.logo || '';
  document.getElementById('smPresetAccent').value = p.accent || '#eab308';
  document.getElementById('smPresetAccentHex').value = p.accent || '#eab308';
  document.getElementById('smPresetHdr').value = p.hdr || '#27272a';
  document.getElementById('smPresetHdrHex').value = p.hdr || '#27272a';
  document.getElementById('smPresetHdrText').value = p.hdrText || '#ffffff';
  document.getElementById('smPresetHdrTextHex').value = p.hdrText || '#ffffff';
  document.getElementById('smPresetBg').value = p.bg || '#18181b';
  document.getElementById('smPresetBgHex').value = p.bg || '#18181b';
  document.getElementById('smPresetRowOdd').value = p.rowOdd || '#ffffff';
  document.getElementById('smPresetRowOddHex').value = p.rowOdd || '#ffffff';
  document.getElementById('smPresetRowEven').value = p.rowEven || '#f4f4f5';
  document.getElementById('smPresetRowEvenHex').value = p.rowEven || '#f4f4f5';
  document.getElementById('smPresetText').value = p.text || '#18181b';
  document.getElementById('smPresetTextHex').value = p.text || '#18181b';
  document.getElementById('smDeletePresetBtn').style.display = '';
  if (p.logo) {
    document.getElementById('smPresetLogoImg').src = p.logo;
    document.getElementById('smPresetLogoPreview').style.display = '';
  } else {
    document.getElementById('smPresetLogoPreview').style.display = 'none';
  }
  document.getElementById('smPresetEditor').style.display = 'block';
}

function smSavePreset() {
  var name = (document.getElementById('smPresetName').value || '').trim();
  if (!name) { alert('Please enter a preset name.'); return; }
  var preset = {
    id: _editingPresetId || 'user_' + Date.now(),
    name: name,
    accent: document.getElementById('smPresetAccent').value,
    hdr: document.getElementById('smPresetHdr').value,
    hdrText: document.getElementById('smPresetHdrText').value,
    bg: document.getElementById('smPresetBg').value,
    rowOdd: document.getElementById('smPresetRowOdd').value,
    rowEven: document.getElementById('smPresetRowEven').value,
    text: document.getElementById('smPresetText').value,
    logo: (document.getElementById('smPresetLogo').value || '').trim()
  };
  var userPresets = _getUserPresets();
  if (_editingPresetId) {
    for (var i = 0; i < userPresets.length; i++) {
      if (userPresets[i].id === _editingPresetId) {
        userPresets[i] = preset;
        break;
      }
    }
  } else {
    userPresets.push(preset);
  }
  _saveUserPresets(userPresets);
  document.getElementById('smPresetEditor').style.display = 'none';
  _editingPresetId = null;
  smRenderPresets();
  smActivatePreset(preset.id);
}

function smCancelPreset() {
  document.getElementById('smPresetEditor').style.display = 'none';
  _editingPresetId = null;
}

function smDeletePreset() {
  if (!_editingPresetId) return;
  smDeletePresetById(_editingPresetId);
  document.getElementById('smPresetEditor').style.display = 'none';
  _editingPresetId = null;
}

function smDeletePresetById(id) {
  var userPresets = _getUserPresets();
  userPresets = userPresets.filter(function(p) { return p.id !== id; });
  _saveUserPresets(userPresets);
  if (_getActivePresetId() === id) {
    _setActivePresetId('gold');
    smActivatePreset('gold');
  }
  smRenderPresets();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// RESTORE SAVED SETTINGS ON LOAD
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
(function() {
  try {
    // LEGACY font restore — only when no modern pick exists. This ran 200ms
    // after load and STOMPED the font applied by restoreFontChoice() (the
    // Customize-panel / FONT-dropdown systems), which is why fonts never
    // survived a refresh.
    var savedFont = localStorage.getItem('fids_font');
    var _modernFont = false;
    try {
      if (localStorage.getItem('fids_font_choice')) _modernFont = true;
      var _ck = 'fids_customize_' + ((typeof _acCurrentCode === 'function') ? _acCurrentCode() : '');
      var _cc = JSON.parse(localStorage.getItem(_ck) || '{}');
      if (_cc && _cc.font) _modernFont = true;
    } catch (e2) {}
    // v24200 — a setting of this browser: it applies for signed-in staff only.
    if (savedFont && !_modernFont && _acGetToken()) {
      setTimeout(function() {
        var sel = document.getElementById('menuFontSelect');
        if (sel) sel.value = savedFont;
        menuChangeFont(savedFont);
      }, 200);
    }
  } catch(e) {}

  setTimeout(function() {
    var activeId = _getActivePresetId();
    if (!activeId || activeId === 'gold') return;
    // v24200 — the preset of this browser is replayed for signed-in staff
    // only. On a signed-out screen the airport look is the look.
    if (!_acGetToken()) return;
    var _replay = function () { smActivatePreset(activeId, true); };  // no cloud write
    // v23214 — the airport's CLOUD theme outranks this device's legacy
    // preset replay: when the airport config carries a theme choice,
    // applyAirportConfigToBoard owns the look and the replay would only
    // paint a stale #dynamicTheme over it. Replay only once the config
    // fetch confirms the cloud has no theme saved.
    try {
      var _code = (typeof _acCurrentCode === 'function') ? _acCurrentCode() : '';
      if (_code && typeof loadAirportConfig === 'function') {
        loadAirportConfig(_code).then(function (cfg) {
          if (cfg && cfg.theme) return;
          _replay();
        }).catch(_replay);
        return;
      }
    } catch (e) {}
    _replay();
  }, 300);
})();

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ESC KEY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v24232 — a press the board already used to close something on top
// (_fidsEscape in fids-core.js marks it defaultPrevented) is not used here
// again: one press of Esc closes one layer.
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    var m = document.getElementById('overlayMenu');
    if (m && m.classList.contains('open')) {
      closeOverlayMenu();
      e.stopPropagation();
      e.preventDefault();
    }
  }
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AIRLINE LOGO SIZE (global setting, independent of presets)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function menuSetLogoSize(size) {
  var sizeMap = { small: '24px', medium: '40px', large: '52px', xlarge: '64px' };
  var px = sizeMap[size] || '40px';
  var old = document.getElementById('logoSizeStyle');
  if (old) old.remove();
  var s = document.createElement('style');
  s.id = 'logoSizeStyle';
  s.textContent = '.td-logo img, .td-logo .full-logo { height: ' + px + ' !important; }';
  document.head.appendChild(s);
  try { localStorage.setItem('fids_logo_size', size); } catch(e) {}
  if (typeof render === 'function') render();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AIRPORT LOGO (shown in header next to airport name)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
function _getCurrentAirportCode() {
  var el = document.getElementById('apSel');
  if (el && el.value) return el.value.trim().toUpperCase();
  if (window._gateIata) return window._gateIata;
  var params = new URLSearchParams(window.location.search);
  return (params.get('ap') || _menuHostAirport() || 'YQM').toUpperCase();
}

function menuSetAirportLogo(url) {
  if (!_acCanEdit()) return;   // v24200 — editors only
  url = (url || '').trim();
  var code = _getCurrentAirportCode();
  try {
    localStorage.setItem('fids_airport_logo_' + code, url);
    if (typeof fidsDeviceMark === 'function') fidsDeviceMark('fids_airport_logo_' + code);
  } catch(e) {}
  _applyAirportLogo(url);
}

function _applyAirportLogo(url) {
  var el = document.getElementById('hdrAirportLogo');
  var apName = document.getElementById('hdrApName');
  if (!el) {
    var hdrCenter = apName ? apName.parentNode : document.querySelector('.hdr-center') || document.querySelector('.hdr');
    if (!hdrCenter) return;
    el = document.createElement('img');
    el.id = 'hdrAirportLogo';
    el.style.cssText = 'height:44px;object-fit:contain;border-radius:4px;';
    el.onerror = function() { 
      this.style.display = 'none';
      if (apName) apName.style.display = '';
    };
    if (apName) {
      apName.parentNode.insertBefore(el, apName);
    } else {
      hdrCenter.insertBefore(el, hdrCenter.firstChild);
    }
  }
  if (url) {
    el.src = url;
    el.style.display = '';
    // Hide airport name text when logo is shown
    if (apName) apName.style.display = 'none';
  } else {
    el.style.display = 'none';
    el.src = '';
    // Show airport name text when no logo
    if (apName) apName.style.display = '';
  }
}

function _loadAirportLogoForCode(code) {
  try {
    // v24200 — on a signed-out screen, only a logo staff saved (fidsDeviceValue)
    var url = ((typeof fidsDeviceValue === 'function') ? fidsDeviceValue('fids_airport_logo_' + code) : null) || '';
    var inp = document.getElementById('menuAirportLogo');
    if (inp) inp.value = url;
    _applyAirportLogo(url);
  } catch(e) {}
}

// Restore airport logo and logo size on load
(function() {
  setTimeout(function() {
    try {
      var savedSize = localStorage.getItem('fids_logo_size');
      if (savedSize) {
        var sel = document.getElementById('menuLogoSize');
        if (sel) sel.value = savedSize;
        menuSetLogoSize(savedSize);
      }
      var code = _getCurrentAirportCode();
      _loadAirportLogoForCode(code);
    } catch(e) {}
  }, 500);
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   PHASE 3 — AIRPORT ADMIN PANEL (admin-only)
   Wire up the "Airport" tab inserted in menu.html.
   Saves airport config + airline logo overrides via the new Worker endpoints.
   Uses _acFetch() for admin-gated requests.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// v24200 — THE ADMIN TABS FOLLOW THE SESSION TOKEN, ALL THE TIME.
// Airport, Media and Users showed from browser state anyone can type
// (sessionStorage fids_user.role, Auth.isAdmin, or a token payload read with
// no expiry check), and were checked for eight seconds after load, then never
// again. They follow fidsSignedInRole now (fids-core.js): the role named by a
// valid, unexpired session token, checked whenever the session changes and
// every two seconds. The worker still refuses every write but an admin one.
function _menuIsAdmin() {
  try { return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'admin'; } catch (e) { return false; }
}
// v24227 — the look of an airport is saved by an Admin, or by a Manager of
// that airport (the airports of their account, fidsCanChangeAirport in
// fids-core.js). The worker decides each save from the account itself.
function _menuMayPublish(code) {
  try {
    if (_menuIsAdmin()) return true;
    return typeof fidsSignedInRole === 'function' && fidsSignedInRole() === 'operator' &&
      typeof fidsCanChangeAirport === 'function' && fidsCanChangeAirport(code);
  } catch (e) { return false; }
}
function _menuSyncAdminTabs() {
  var admin = _menuIsAdmin();
  ['smTabAirport', 'smTabMedia', 'smTabUsers', 'smSectionAdmin'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = admin ? '' : 'none';
  });
  // An admin tab left open when the session ends goes back to Display.
  if (!admin) {
    var open = document.querySelector('.sm-tab-content.active');
    if (open && /^smTab_(airport|media|users)$/.test(open.id || '') && typeof window.smSwitchTab === 'function') window.smSwitchTab('display');
  }
  return admin;
}

(function setupAirportAdminTab() {
  try { _menuSyncAdminTabs(); } catch (e) {}
  try { window.addEventListener('fids-signed-in-change', function () { try { _menuSyncAdminTabs(); } catch (e) {} }); } catch (e) {}
  setInterval(function () { try { _menuSyncAdminTabs(); } catch (e) {} }, 2000);

  // Hook into smSwitchTab so we refresh the panel state when user opens it.
  // We wrap the existing smSwitchTab without breaking it for the other tabs.
  var _originalSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tabId) {
    if (typeof _originalSwitch === 'function') _originalSwitch(tabId);
    if (tabId === 'airport') {
      try { acRefreshPanel(); } catch (e) { console.error('[airport admin]', e); }
    }
  };
})();

/* ━━━ USERS ADMIN TAB ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   Admin-only staff-login management: list / create / delete users via the
   Worker /auth/users endpoints. Uses _acFetch (bearer token from the admin
   session). Mirrors setupAirportAdminTab's admin gating. The Worker enforces
   admin-only server-side; this UI just exposes it. */
function _usEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
    return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
  });
}
var _US_ROLE_LABEL = { admin: 'Admin', operator: 'Manager', viewer: 'Regular', demo: 'Demo' };

function usFlash(msg, isError) {
  var el = document.getElementById('usFlash');
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
  el.style.background = isError ? '#7f1d1d' : '#064e3b';
  el.style.color = '#fff';
  if (msg) setTimeout(function(){ if (el.textContent === msg) { el.style.display = 'none'; el.textContent = ''; } }, 4500);
}

async function usRefresh() {
  var list = document.getElementById('usList');
  if (!list) return;
  list.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:14px;text-align:center;">Loading…</div>';
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/auth/users', { cache: 'no-cache' });
    if (res.status === 401 || res.status === 403) {
      list.innerHTML = '<div style="font-size:12px;color:#fbbf24;padding:14px;text-align:center;">Log in as an admin to manage users.</div>';
      return;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var data = await res.json();
    var users = (data && data.users) || [];
    if (!users.length) { list.innerHTML = '<div style="font-size:12px;color:#6b7280;padding:14px;text-align:center;">No users yet.</div>'; return; }
    users.sort(function(a, b){ return String(a.username||'').localeCompare(String(b.username||'')); });
    list.innerHTML = users.map(function(u){
      var role = _US_ROLE_LABEL[u.role] || u.role || '';
      var nm = _usEsc(u.username);
      var disp = (u.displayName && u.displayName !== u.username) ? ' · ' + _usEsc(u.displayName) : '';
      var del = (u.role === 'admin')
        ? '<span style="font-size:10px;color:#6b7280;">protected</span>'
        : '<button onclick="usDelete(&quot;' + nm + '&quot;)" class="sm-btn sm-btn-danger sm-btn-sm">Delete</button>';
      return '<div style="display:flex;align-items:center;gap:8px;padding:7px 8px;border-bottom:1px solid #1f2937;">'
        + '<div style="flex:1;min-width:0;">'
        +   '<div style="font-size:13px;color:#e5e7eb;font-weight:600;">' + nm + '<span style="color:#9ca3af;font-weight:400;">' + disp + '</span></div>'
        +   '<div style="font-size:11px;color:#9ca3af;">' + role + '</div>'
        + '</div>' + del + '</div>';
    }).join('');
  } catch (e) {
    list.innerHTML = '<div style="font-size:12px;color:#f87171;padding:14px;text-align:center;">Failed to load users.</div>';
  }
}

async function usCreate() {
  var name = ((document.getElementById('usNewName')||{}).value || '').trim();
  var disp = ((document.getElementById('usNewDisplay')||{}).value || '').trim();
  var pass = ((document.getElementById('usNewPass')||{}).value || '').trim();
  var role = (document.getElementById('usNewRole')||{}).value || 'operator';
  if (!name || !pass) { usFlash('Username and password are required.', true); return; }
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/auth/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: pass, role: role, displayName: disp || name })
    });
    var data = {}; try { data = await res.json(); } catch (e) {}
    if (res.status === 401 || res.status === 403) { usFlash('Admin access required — log in as an admin.', true); return; }
    if (!res.ok) { usFlash(data.error || ('Failed (HTTP ' + res.status + ')'), true); return; }
    usFlash('Created ' + name + ' (' + (_US_ROLE_LABEL[role] || role) + ').', false);
    document.getElementById('usNewName').value = '';
    document.getElementById('usNewDisplay').value = '';
    document.getElementById('usNewPass').value = '';
    usRefresh();
  } catch (e) { usFlash('Network error creating user.', true); }
}

async function usDelete(username) {
  if (!username) return;
  if (!confirm('Delete user "' + username + '"? This cannot be undone.')) return;
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/auth/users/' + encodeURIComponent(username), { method: 'DELETE' });
    var data = {}; try { data = await res.json(); } catch (e) {}
    if (res.status === 401 || res.status === 403) { usFlash('Admin access required.', true); return; }
    if (!res.ok) { usFlash(data.error || ('Failed (HTTP ' + res.status + ')'), true); return; }
    usFlash('Deleted ' + username + '.', false);
    usRefresh();
  } catch (e) { usFlash('Network error deleting user.', true); }
}

// Show the Users tab for admins; refresh it whenever it's opened.
(function setupUsersAdminTab() {
  // v24200 — shown and hidden with the other admin tabs (_menuSyncAdminTabs)
  var _orig = window.smSwitchTab;
  window.smSwitchTab = function(tabId) {
    if (typeof _orig === 'function') _orig(tabId);
    if (tabId === 'users') { try { usRefresh(); } catch (e) {} }
  };
})();

// ── Helper: get the airport code currently selected on the board ─────
function _acCurrentCode() {
  try {
    var sel = document.getElementById('apSel');
    if (sel && sel.value) return String(sel.value).toUpperCase();
  } catch(e) {}
  try {
    if (window._gateIata) return String(window._gateIata).toUpperCase();
  } catch(e) {}
  return 'YQM';
}

// ── Worker base URL — works without Auth module ──────────────────────
var _AC_WORKER_URL = 'https://fids-proxy.n-leblanc1984.workers.dev';

// ── Token getter ─────────────────────────────────────────────────────
// v24200 — the one session helper (fidsSession in fids-core.js): the token of
// a valid, unexpired session, or null. An expired or unreadable token is not
// handed out, so every signed-in check of the menu (the cloud save, the
// floor control, the console) agrees with what the boards show.
function _acGetToken() {
  try {
    if (typeof fidsSession === 'function') { var s = fidsSession(); return s ? s.token : null; }
  } catch (e) {}
  return null;
}
// v24200 — an editor: admin or operator (fidsCanEdit in fids-core.js). The
// settings this browser keeps for visitors (logos, airline logos) are theirs
// to change, never a read-only viewer.
function _acCanEdit() {
  try { return typeof fidsCanEdit === 'function' && fidsCanEdit() === true; } catch (e) { return false; }
}

// ── authFetch wrapper — works whether or not Auth module is loaded ───
// v22839 — 401 RESCUE
// The token lives 24h; when it dies, every save
// on the device fails with a bare HTTP 401 and no way back short of
// knowing to re-login. A 401 now clears the stale token and pops the
// login modal on the spot — the form keeps its values, so it's sign in
// and hit Save again. Not airport-specific: YHU was just what was
// being edited when the token aged out.
async function _acFetch(url, opts) {
  opts = opts || {};
  opts.headers = opts.headers || {};
  var token = _acGetToken();
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;
  var res = await fetch(url, opts);
  // v23170 — ONLY AN ACTUALLY-DEAD TOKEN ENDS THE SESSION.
  //
  // This used to treat EVERY 401 as "your login expired" and wipe the session
  // on the spot. But a 401 also comes back for reasons that have nothing to do
  // with the token — an endpoint that wants a different credential, a
  // permission the account genuinely lacks, a transient upstream failure — and
  // each of those logged the operator out mid-edit for no reason. That is a
  // large part of the reported symptom: an admin session dropping to demo
  // with no warning.
  //
  // So decide it from the token itself, which is knowable locally: if it has
  // expired, the session really is over — clear it and prompt. If it has NOT,
  // the 401 was about this particular request, so report that and leave the
  // session alone.
  if (res && res.status === 401) {
    var _expired = true;                     // no readable token => treat as dead
    try {
      var _t = _acGetToken();
      if (_t) {
        var _p = JSON.parse(atob(_t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        _expired = !!(_p && _p.exp && (Date.now() / 1000) > _p.exp);
      }
    } catch (e) { _expired = true; }
    // v24200 — THE WORKER SAYING THE TOKEN ITSELF IS NO GOOD ENDS IT TOO.
    // The worker answers 'Invalid or expired token' only when the signature
    // or the expiry of the token fails (fids-proxy.js, the /api gate): a new
    // signing secret, or a clock on this screen that runs behind. The token
    // looks good here and will never work again, and the board kept showing
    // the menu while every write failed, saying the login was still active.
    // Any other 401 (no header, another credential, a refusal of this one
    // request) still leaves the session alone, as v23170 decided.
    if (!_expired && token) {
      try {
        var _body = await res.clone().json();
        if (_body && _body.error === 'Invalid or expired token') _expired = true;
      } catch (e) {}
    }

    if (_expired) {
      // v24200 — through fidsSignOut when the board has it: both stores, and
      // the other tabs holding the same session end it too.
      if (typeof fidsSignOut === 'function') {
        try { fidsSignOut(); } catch (e) {}
      } else {
        try { localStorage.removeItem('fids_token'); localStorage.removeItem('fids_user'); } catch (e) {}
        try { sessionStorage.removeItem('fids_token'); sessionStorage.removeItem('fids_user'); } catch (e) {}
        try { if (typeof Auth !== 'undefined' && Auth.logout) Auth.logout(); } catch (e) {}
      }
      try { if (typeof showLoginModal === 'function') showLoginModal(); } catch (e) {}
      try {
        _acFlash('Your login expired — sign in, then hit Save again / Session expirée — reconnectez-vous puis sauvegardez', true);
      } catch (e) {}
    } else {
      // Session is fine — this request was refused on its own merits.
      try {
        _acFlash('That action was refused (401) — your login is still active / Action refusée (401) — votre session est toujours active', true);
      } catch (e) {}
    }
  }
  return res;
}

// ── Show/hide a small flash message in the admin panel ────────────────
function _acFlash(msg, isError) {
  var el = document.getElementById('acFlash');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
  el.style.background = isError ? '#7f1d1d' : '#064e3b';
  el.style.color = '#fff';
  if (msg) {
    setTimeout(function() {
      if (el.textContent === msg) { el.style.display = 'none'; el.textContent = ''; }
    }, 4000);
  }
}

// ── Refresh entire admin panel for current airport ───────────────────
async function acRefreshPanel() {
  var code = _acCurrentCode();
  // Header
  var codeEl = document.getElementById('acAirportCode');
  if (codeEl) codeEl.textContent = code;
  var statusEl = document.getElementById('acAirportStatus');
  // Reset the form to placeholder state
  document.getElementById('acDisplayName').value = '';
  acSetPositionUI('left');
  _acSetLogoPreview(null);
  // Reset Phase 4 toggles to defaults
  var _t = document.getElementById('acThemeSelect');     if (_t) _t.value = 'navy-board';
  var _hp = document.getElementById('acHidePrefix');     if (_hp) _hp.checked = false;
  var _hw = document.getElementById('acHideWeather');    if (_hw) _hw.checked = false;
  var _ae = document.getElementById('acAirlineEmblem');  if (_ae) _ae.checked = false;
  // Fetch current config from Worker (public endpoint — works without admin)
  try {
    var res = await fetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), { cache: 'no-cache' });
    if (res.status === 404) {
      if (statusEl) { statusEl.textContent = 'no config'; statusEl.style.background = '#374151'; statusEl.style.color = '#9ca3af'; }
    } else if (res.ok) {
      var cfg = await res.json();
      if (statusEl) { statusEl.textContent = 'configured'; statusEl.style.background = '#065f46'; statusEl.style.color = '#d1fae5'; }
      document.getElementById('acDisplayName').value = cfg.displayName || '';
      if (cfg.logo) {
        if (cfg.logo.url) _acSetLogoPreview(cfg.logo.url);
        if (cfg.logo.position) acSetPositionUI(cfg.logo.position);
      }
      if (_t  && cfg.theme) _t.value = cfg.theme;
      if (_hp) _hp.checked = !!cfg.hideAirlinePrefix;
      if (_hw) _hw.checked = !!cfg.hideWeather;
      if (_ae) _ae.checked = (cfg.airlineStyle === 'emblem');
    }
  } catch (e) {
    if (statusEl) { statusEl.textContent = 'load failed'; statusEl.style.background = '#7f1d1d'; statusEl.style.color = '#fecaca'; }
  }
  // Refresh airline overrides
  await acLoadOverrideList();
}

// ── Airport logo: preview helper for the redesigned card (v218.99.14) ──
function _acSetLogoPreview(url, label) {
  var img = document.getElementById('acLogoPreview');
  var empty = document.getElementById('acLogoEmpty');
  var lbl = document.getElementById('acLogoLabel');
  var msg = document.getElementById('acLogoMsg');
  if (!img || !empty) return;
  if (url) {
    img.src = url;
    img.style.display = '';
    empty.style.display = 'none';
    if (lbl) lbl.textContent = label || 'Logo set';
    if (msg) msg.textContent = 'From the Media Library.';
  } else {
    img.src = '';
    img.style.display = 'none';
    empty.style.display = '';
    if (lbl) lbl.textContent = 'No logo set';
    if (msg) msg.textContent = 'Pick from the Media Library or upload a new one.';
  }
}

// v24221 — the logo saved for a pick from the library: the new picture, with
// the rest of the logo as it was (its size in the band, its position). A PUT
// replaces the whole logo, so sending the picture alone reset a size picked
// in Settings to Large. The file of an uploaded logo is not this one any
// more, so its r2Key and uploadedAt go, as in Settings (pickedLogo).
function _acLogoForLibraryPick(old, item) {
  var logo = {};
  if (old && typeof old === 'object' && !Array.isArray(old)) {
    Object.keys(old).forEach(function(k) { if (k !== 'r2Key' && k !== 'uploadedAt') logo[k] = old[k]; });
  }
  logo.url = item.url;
  logo.library_id = item.id;
  return logo;
}

// v218.99.14 — pick airport logo from the Media Library (replaces the old
// direct-upload dropzone). The picker filters to category 'airport-logo'.
function acPickLogoFromLibrary() {
  if (!window.FIDS_MEDIA_PICKER) return;
  window.FIDS_MEDIA_PICKER.open({
    category: 'airport-logo',
    type: 'image',
    title: 'Pick airport logo',
    allowUpload: true,
    onPick: async function(item) {
      var code = _acCurrentCode();
      _acFlash('Saving logo…', false);
      try {
        // v24221 — the logo as stored now, so its other fields are kept. No
        // record yet (404) is no logo; any other failed read saves nothing
        // rather than wipe the size.
        var oldRes = await fetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), { cache: 'no-cache' });
        if (!oldRes.ok && oldRes.status !== 404) throw new Error('could not read the airport (HTTP ' + oldRes.status + ')');
        var oldCfg = oldRes.ok ? await oldRes.json() : {};
        var res = await _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logo: _acLogoForLibraryPick(oldCfg && oldCfg.logo, item) })
        });
        if (!res.ok) {
          var err = await res.json().catch(function() { return {}; });
          throw new Error(err.error || ('HTTP ' + res.status));
        }
        _acSetLogoPreview(item.url, item.label);
        _acFlash('Logo updated.', false);
        try { delete window.FIDS_AIRPORT._cache[code]; window.FIDS_AIRPORT.load(code); } catch (e) {}
      } catch (e) {
        _acFlash('Save failed: ' + e.message, true);
      }
    }
  });
}

// Legacy direct-upload handler — kept as a fallback if anything else still
// calls it, but the UI no longer triggers it.
async function acHandleLogoFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { _acFlash('Logo too large (max 5 MB).', true); return; }
  var code = _acCurrentCode();
  _acFlash('Uploading logo…', false);
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code) + '/logo', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    });
    if (!res.ok) {
      var err = await res.json().catch(function() { return {}; });
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    var data = await res.json();
    if (data && data.logo && data.logo.url) {
      _acSetLogoPreview(data.logo.url);
      _acFlash('Logo uploaded.', false);
      try { delete window.FIDS_AIRPORT._cache[code]; } catch (e) {}
      try { window.FIDS_AIRPORT.load(code); } catch (e) {}
    }
  } catch (e) {
    _acFlash('Upload failed: ' + e.message, true);
  }
}

async function acRemoveLogo() {
  var code = _acCurrentCode();
  // Just clear the logo field via PUT — we don't truly delete the R2 file here,
  // it'll be replaced or orphaned. Cheaper than a separate delete endpoint.
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logo: null })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    _acSetLogoPreview(null);
    _acFlash('Logo cleared.', false);
    try { delete window.FIDS_AIRPORT._cache[code]; window.FIDS_AIRPORT.load(code); } catch(e) {}
  } catch (e) {
    _acFlash('Clear failed: ' + e.message, true);
  }
}

// ── Logo position toggle ──────────────────────────────────────────────
var _acCurrentPosition = 'left';
function acSetPositionUI(pos) {
  _acCurrentPosition = pos;
  ['Left','Center','Right'].forEach(function(name) {
    var btn = document.getElementById('acPos' + name);
    if (btn) btn.classList.toggle('active', name.toLowerCase() === pos);
  });
}
function acSetPosition(pos) {
  acSetPositionUI(pos);
}

// ── Save airport config (display names + position) ────────────────────
async function acSaveAirportConfig() {
  var code = _acCurrentCode();
  // v24226 — the Long name box is gone (nothing showed it); a stored long
  // name is left as it is, because this save no longer names it.
  var body = {
    displayName: document.getElementById('acDisplayName').value.trim()
  };
  // Phase 4 toggles
  var _t = document.getElementById('acThemeSelect');
  if (_t) body.theme = _t.value || 'navy-board';
  var _hp = document.getElementById('acHidePrefix');
  if (_hp) body.hideAirlinePrefix = !!_hp.checked;
  var _hw = document.getElementById('acHideWeather');
  if (_hw) body.hideWeather = !!_hw.checked;
  var _ae = document.getElementById('acAirlineEmblem');
  if (_ae) body.airlineStyle = _ae.checked ? 'emblem' : 'full';
  // Merge position into the existing logo object so we don't overwrite the URL
  try {
    var existingRes = await fetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), { cache: 'no-cache' });
    var existing = existingRes.ok ? await existingRes.json() : {};
    var logo = existing.logo || {};
    logo.position = _acCurrentPosition;
    body.logo = logo;
  } catch (e) {
    body.logo = { position: _acCurrentPosition };
  }
  _acFlash('Saving…', false);
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    _acFlash('Saved.', false);
    var statusEl = document.getElementById('acAirportStatus');
    if (statusEl) { statusEl.textContent = 'configured'; statusEl.style.background = '#065f46'; statusEl.style.color = '#d1fae5'; }
    // Bust resolver cache + force board to re-apply theme/layout/toggles
    try { delete window.FIDS_AIRPORT._cache[code]; } catch(e) {}
    try { await window.FIDS_AIRPORT.load(code); } catch(e) {}
    try { if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(code); } catch(e) {}
  } catch (e) {
    _acFlash('Save failed: ' + e.message, true);
  }
}

// v24226 — Delete config is gone: one click wiped the airport's whole look
// (theme, colours, font, row size, weather, gate blocks, ticker, logo and its
// file) while its warning spoke of the name, logo and position only. The
// worker refuses the request as well (fids-proxy.js).

// ── Airline overrides ─────────────────────────────────────────────────
async function acLoadOverrideList() {
  var code = _acCurrentCode();
  var listEl = document.getElementById('acOverrideList');
  if (!listEl) return;
  listEl.innerHTML = '<div style="font-size:11px;color:#9ca3af;">Loading…</div>';
  try {
    var res = await fetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code), { cache: 'no-cache' });
    var body = res.ok ? await res.json() : { overrides: {} };
    var overrides = body.overrides || {};
    var keys = Object.keys(overrides).sort();
    if (!keys.length) {
      listEl.innerHTML = '<div style="font-size:11px;color:#9ca3af;font-style:italic;">No airline overrides set for ' + code + '.</div>';
      return;
    }
    var html = '';
    keys.forEach(function(al) {
      var ov = overrides[al] || {};
      html += '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #374151;border-radius:4px;margin-bottom:4px;background:#1f2937;">'
            + '<img src="' + (ov.url || '') + '" alt="" style="width:36px;height:36px;object-fit:contain;background:#fff;border-radius:3px;">'
            + '<span style="font-weight:600;color:#fff;letter-spacing:1px;width:48px;">' + al + '</span>'
            + '<span style="flex:1;font-size:11px;color:#9ca3af;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;">' + (ov.url || '—') + '</span>'
            + '<button class="sm-btn sm-btn-danger sm-btn-sm" onclick="acDeleteAirlineOverride(\'' + al + '\')">Remove</button>'
            + '</div>';
    });
    listEl.innerHTML = html;
  } catch (e) {
    listEl.innerHTML = '<div style="font-size:11px;color:#fecaca;">Load failed: ' + e.message + '</div>';
  }
}

// v218.99.14 — Pick airline override logo from Media Library (replaces the
// old direct-upload flow). Uses the library's airline-logo category.
function acPickAirlineOverrideFromLibrary() {
  var alInput = document.getElementById('acAirlineCode');
  var al = (alInput.value || '').toUpperCase().trim();
  if (!al || al.length < 2 || al.length > 3) {
    _acFlash('Enter a 2-3 letter airline IATA code first.', true);
    if (alInput) alInput.focus();
    return;
  }
  if (!window.FIDS_MEDIA_PICKER) return;
  window.FIDS_MEDIA_PICKER.open({
    category: 'airline-logo',
    type: 'image',
    title: 'Pick override logo for ' + al,
    allowUpload: true,
    onPick: async function(item) {
      var code = _acCurrentCode();
      _acFlash('Saving override for ' + al + '…', false);
      try {
        var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.url, library_id: item.id })
        });
        if (!res.ok) {
          var err = await res.json().catch(function() { return {}; });
          throw new Error(err.error || ('HTTP ' + res.status));
        }
        _acFlash('Override saved.', false);
        alInput.value = '';
        try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
        await acLoadOverrideList();
      } catch (e) {
        _acFlash('Save failed: ' + e.message, true);
      }
    }
  });
}

// Legacy direct-upload handler — kept as a fallback but the UI no longer
// triggers it. Will be removed once Phase 2 is verified.
async function acHandleAirlineLogoFile(file) {
  if (!file) return;
  var alInput = document.getElementById('acAirlineCode');
  var al = (alInput.value || '').toUpperCase().trim();
  if (!al || al.length < 2 || al.length > 3) { _acFlash('Enter a 2-3 letter airline IATA code first.', true); return; }
  if (file.size > 5 * 1024 * 1024) { _acFlash('Logo too large (max 5 MB).', true); return; }
  var code = _acCurrentCode();
  _acFlash('Uploading override for ' + al + '…', false);
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(al) + '/logo', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    });
    if (!res.ok) {
      var err = await res.json().catch(function() { return {}; });
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    _acFlash('Override saved.', false);
    alInput.value = '';
    try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
    await acLoadOverrideList();
  } catch (e) {
    _acFlash('Upload failed: ' + e.message, true);
  }
}

async function acDeleteAirlineOverride(airlineCode) {
  var code = _acCurrentCode();
  if (!confirm('Remove override for ' + airlineCode + ' at ' + code + '?')) return;
  try {
    var res = await _acFetch(_AC_WORKER_URL + '/api/airline-override/' + encodeURIComponent(code) + '/' + encodeURIComponent(airlineCode), { method: 'DELETE' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    _acFlash('Override removed.', false);
    try { delete window.FIDS_AIRPORT._airlineCache[code]; window.FIDS_AIRPORT.loadAirlineOverrides(code); } catch (e) {}
    await acLoadOverrideList();
  } catch (e) {
    _acFlash('Remove failed: ' + e.message, true);
  }
}

// ── Drag-drop wiring (lazy — runs once when the airport tab opens first) ─
(function wireDragDrop() {
  var done = false;
  function setupOnce() {
    if (done) return;
    var drop = document.getElementById('acLogoDrop');
    if (!drop) return;       // not rendered yet
    done = true;
    drop.addEventListener('click', function() { document.getElementById('acLogoFile').click(); });
    drop.addEventListener('dragover', function(e) { e.preventDefault(); drop.style.borderColor = '#3b82f6'; });
    drop.addEventListener('dragleave', function() { drop.style.borderColor = '#4b5563'; });
    drop.addEventListener('drop', function(e) {
      e.preventDefault();
      drop.style.borderColor = '#4b5563';
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) acHandleLogoFile(f);
    });
  }
  // Try repeatedly until the dom is loaded
  var t = setInterval(function() { setupOnce(); if (done) clearInterval(t); }, 500);
  setTimeout(function() { clearInterval(t); }, 30000);
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   CUSTOMIZE TAB — appearance overrides for everyone (per-device)
   Saves to localStorage. Layers on top of admin-saved KV airport config.
   Empty value = "use airport default"
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

// Storage key — per-airport so different airports can have different prefs
function _cuStorageKey() {
  var code = _acCurrentCode();   // reuses the helper from the airport admin section
  return 'fids_customize_' + code;
}

function _cuLoad() {
  try {
    var raw = localStorage.getItem(_cuStorageKey());
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

function _cuSave(prefs) {
  // v23214 — stamp WHEN this device saved. The cloud config carries its own
  // updatedAt; the board compares the two so a newer airport-wide save wins
  // over this device's older local copy (see applyAirportConfigToBoard).
  try { prefs.savedAt = Date.now(); } catch (e) {}
  // v24144 — the bottom of the board is the airport choice only: it travels
  // to the cloud (_cuCloudPush reads prefs.floor) and is never kept in this
  // device copy, which the boards no longer read for it (_fidsAirportFloor).
  var local = prefs;
  try {
    if (prefs && prefs.floor !== undefined) {
      local = {};
      for (var k in prefs) if (Object.prototype.hasOwnProperty.call(prefs, k) && k !== 'floor') local[k] = prefs[k];
    }
  } catch (e) { local = prefs; }
  try { localStorage.setItem(_cuStorageKey(), JSON.stringify(local)); } catch (e) {}
}

// v23214 — SETTINGS SAVE GLOBALLY (t save globally …
// it should save on cloudflare and colors should work properly'). The
// Customize panel only ever wrote localStorage, so a theme picked on one
// device never reached the other screens — the cloud channel existed (the
// worker whitelists theme/customColors/font/… since v23174) but nothing
// here used it. Every Customize save now writes through to the airport
// config when the operator is signed in; a preset id is resolved to its
// REAL colours first because the cloud stores palettes, not ids. Fields the
// worker does not carry (dayNight scheduling) stay device-local. Best
// effort and debounced — a failed push never blocks the local save.
// v23221 — the cloud-sync OUTCOME is visible
// When no
// one was signed in the push below returned in silence, and a theme that
// looked saved lived on one device only. The note under the Theme picker
// now says which of the two happened.
function _cuSyncNote(kind) {
  var el = document.getElementById('cuCloudSyncNote');
  if (!el) return;
  var m = {
    local:  ['#fbbf24', '⚠ Not signed in — this look is saved on THIS device only. Sign in (Login) and save again to apply it to every screen at this airport.'],
    saved:  ['#34d399', '✓ Saved to the airport cloud — every screen picks it up within ~10 seconds.'],
    // v24200 — a look kept on this device shows only while someone is signed
    // in here (fidsDeviceLook): a signed-out screen shows the airport look.
    failed: ['#f87171', '⚠ Cloud save failed — the look is kept on this device only, and shows only while someone is signed in here; visitors see the airport look. Check the connection or sign-in and try again.'],
    notAdmin: ['#fbbf24', '⚠ Only an admin, or a manager of this airport, can save the look for the airport. This look is kept on this device only, and shows only while someone is signed in here; visitors see the airport look.'],
    // v24042 — the save went through but the cloud did not keep the weather
    // icons' look it was sent (see _cuCloudPush)
    wxDropped: ['#f87171', '⚠ Saved to the airport cloud, except the weather icons: the cloud server does not know this look yet and did not keep it. Every screen, this one too, shows Day & night (the default) until the server is updated.'],
    floorDropped: ['#f87171', '⚠ Saved to the airport cloud, except the bottom of the board: the cloud server does not know this choice yet and did not keep it. Every screen, this one too, shows Earth, now (the default) until the server is updated.']
  }[kind];
  if (!m) { el.style.display = 'none'; return; }
  el.style.color = m[0];
  el.textContent = m[1];
  el.style.display = '';
}

var _cuCloudTimer = null;
// v24200 (review) — EVERY CHANGE IS PUBLISHED. The push waits 900 ms, so a run
// of clicks reaches the airport as one save, and each call used to start the
// wait again with its own fields alone: a size and then a font inside the wait
// sent the font, and the airport never got the size. The changes now wait
// together in one body (_cuCloudPending): each call adds its fields over the
// ones waiting (the theme, its preset and its colours are one look and replace
// each other as a group), a size clicked by any of them is sent, and a call
// that may not send (signed out, an operator) drops what was waiting with it.
var _cuCloudPending = null;
function _cuCloudPush(code, prefs) {
  try {
    var _drop = function () {
      if (_cuCloudTimer) clearTimeout(_cuCloudTimer);
      _cuCloudTimer = null;
      _cuCloudPending = null;
      _cuSizePush = false;
    };
    if (!_acGetToken()) { _drop(); _cuSyncNote('local'); return; }   // not signed in → local only
    // v24200 — the airport look is saved by an admin (the worker refuses any
    // other role): an operator is told so, and nothing is sent. A size the
    // operator clicked is dropped like a signed-out one, so a later admin save
    // or Publish on this screen does not send it (_cuSizePush).
    // v24227 — or by a manager (operator) of this airport: the airports of
    // their account (fidsCanChangeAirport). Any other airport stays local.
    if (typeof fidsSignedInRole === 'function' && fidsSignedInRole() !== 'admin' &&
        !(fidsSignedInRole() === 'operator' && typeof fidsCanChangeAirport === 'function' && fidsCanChangeAirport(code))) { _drop(); _cuSyncNote('notAdmin'); return; }
    var _send = function () {
      _cuCloudTimer = null;
      var held = (typeof _cuCloudPending !== 'undefined' && _cuCloudPending) || null;
      _cuCloudPending = null;
      if (!held) return;
      var code = held.code, prefs = held.prefs;
      // v24199 — the row size goes to the airport only when it was clicked since
      // the last push. Every save sends the whole look of this device, and a
      // browser that has not caught up yet would otherwise send its older size
      // back with a change of the theme or the font. v24200 (review) — the
      // click is taken when its save joins the waiting body (held.size).
      var sendSize = !!held.size;
      var body = {};
      // v24226 — hideAirlinePrefix, hideWeather and airlineStyle (the three
      // Display Options ticks) and displayMode are no longer sent from here:
      // their controls are gone, and the settings page sets the first three.
      ['theme', 'customColors', 'font', 'logoPosition', 'logoSize', 'wxIcons']
        .forEach(function (k) { if (prefs[k] !== undefined && (k !== 'logoSize' || sendSize)) body[k] = prefs[k]; });
      // v24200 (review) — a click on the size this device already holds (one
      // the airport never got) changes no field, so its save names no size:
      // the size of this device goes with the click.
      // The device copy read is the one of the airport this save is for
      // (held.code), not the airport shown now: the screen may have switched
      // airports inside the wait.
      if (sendSize && body.logoSize === undefined) {
        try {
          var _mine = (JSON.parse(localStorage.getItem('fids_customize_' + code) || 'null') || {}).logoSize;
          if (_mine === 'small' || _mine === 'medium' || _mine === 'large') body.logoSize = _mine;
        } catch (e) {}
      }
      // the bottom of the departures and arrivals boards: '' (Earth, now) | 'classic'
      if (prefs.floor !== undefined) body.floor = prefs.floor;
      // A custom theme saved as a preset ID must travel as its colours.
      if (prefs.theme === 'custom' && !body.customColors && prefs.themePresetId) {
        try {
          var _lists = ['fids_presets', 'fids_user_presets'];
          for (var _li = 0; _li < _lists.length && !body.customColors; _li++) {
            var _pl = JSON.parse(localStorage.getItem(_lists[_li]) || '[]');
            for (var _pi = 0; _pi < _pl.length; _pi++) {
              if (_pl[_pi] && _pl[_pi].id === prefs.themePresetId) {
                var _pc = _pl[_pi].colors || _pl[_pi];
                body.customColors = {
                  accent: _pc.accent || '#eab308', hdr: _pc.hdr || '#27272a',
                  hdrText: _pc.hdrText || '#ffffff', bg: _pc.bg || '#0c0c0e',
                  rowOdd: _pc.rowOdd || _pc.bg || '#0c0c0e',
                  rowEven: _pc.rowEven || _pc.bg || '#111827',
                  text: _pc.text || '#ffffff'
                };
                if (_pl[_pi].name) body.presetName = _pl[_pi].name;
                break;
              }
            }
          }
        } catch (e) {}
      }
      if (!Object.keys(body).length) return;
      _acFetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) { return res.ok ? res.json() : null; })
        .then(function (out) {
          if (!out || !out.config || !out.config.updatedAt) { _cuSyncNote('failed'); return; }
          // v24042 — the cloud must have KEPT the weather icons' look it was
          // sent. The airport-config worker deploys on its own, and one older
          // than the 'classic' value accepts the save, deletes a look it does
          // not know (with the look stored before it) and still answers with
          // a stamp: Customize said "Saved" while every other screen fell
          // back to Day & night. Say so instead, and do NOT align this
          // device's stamp: the cloud's copy is then the newer one, so this
          // screen sheds its local look on the next config read and shows
          // what every other screen shows. The select goes back to the
          // default entry, so the next save does not send the dropped look
          // again.
          if (body.wxIcons !== undefined && out.config.wxIcons !== body.wxIcons) {
            _cuSyncNote('wxDropped');
            try {
              var _wiSel = document.getElementById('cuWxIcons');
              if (_wiSel && _wiSel.value === body.wxIcons) _wiSel.value = '';
            } catch (e) {}
            try { console.warn('[FIDS Customize] The cloud did not keep wxIcons "' + body.wxIcons + '" for ' + code); } catch (e) {}
            return;
          }
          // The bottom of the board, the same way: a cloud server older than
          // the field drops it, so say so and leave this device's stamp as it is.
          if (body.floor !== undefined && (out.config.floor || '') !== body.floor) {
            _cuSyncNote('floorDropped');
            try {
              var _flSel = document.getElementById('cuFloor');
              if (_flSel && _flSel.value === body.floor) _flSel.value = '';
            } catch (e) {}
            try { console.warn('[FIDS Customize] The cloud did not keep floor "' + body.floor + '" for ' + code); } catch (e) {}
            return;
          }
          _cuSyncNote('saved');
          // v24144 — the bottom of the board is read from the airport config
          // only, so this screen re-reads it now rather than at the next 10 s poll.
          if (body.floor !== undefined) {
            try { if (typeof refreshAirportConfig === 'function') refreshAirportConfig(code); } catch (e) {}
          }
          // Align this device's stamp with the cloud's so the newer-wins
          // comparison treats them as the same save, not a conflict.
          // v24199 — a save that did not send the size must not make an older
          // size of this device look as new as the airport's: give it up first,
          // so this screen shows the airport size (a pick made while signed
          // out gives way at the first signed-in save).
          try {
            var cur = JSON.parse(localStorage.getItem('fids_customize_' + code) || 'null') || {};
            var _sizeGone = false;
            if (body.logoSize === undefined && cur.logoSize !== undefined && cur.logoSize !== out.config.logoSize) {
              delete cur.logoSize;
              _sizeGone = true;
            }
            cur.savedAt = +out.config.updatedAt;
            localStorage.setItem('fids_customize_' + code, JSON.stringify(cur));
            if (_sizeGone && typeof refreshAirportConfig === 'function') refreshAirportConfig(code);
          } catch (e) {}
          try { console.log('[FIDS Customize] Saved to cloud for ' + code); } catch (e) {}
        })
        .catch(function (e) { try { console.warn('[FIDS Customize] Cloud save failed:', e && e.message); } catch (e2) {} });
    };
    // a change for another airport still waiting is sent now, as it stands
    var held = (typeof _cuCloudPending !== 'undefined' && _cuCloudPending) || null;
    if (held && held.code !== code) {
      if (_cuCloudTimer) clearTimeout(_cuCloudTimer);
      _send();
      held = null;
    }
    if (!held) held = { code: code, prefs: {}, size: false };
    var inc = prefs || {};
    var look = ['theme', 'themePresetId', 'presetName', 'customColors'];
    if (look.some(function (k) { return inc[k] !== undefined; })) look.forEach(function (k) { delete held.prefs[k]; });
    Object.keys(inc).forEach(function (k) { if (inc[k] !== undefined) held.prefs[k] = inc[k]; });
    if (typeof _cuSizePush !== 'undefined' && _cuSizePush) held.size = true;
    _cuSizePush = false;
    _cuCloudPending = held;
    if (_cuCloudTimer) clearTimeout(_cuCloudTimer);
    _cuCloudTimer = setTimeout(_send, 900);
  } catch (e) {}
}

// Read the form into a prefs object (only fields the user actually set are stored)
function _cuReadForm() {
  var p = {};
  var theme = document.getElementById('cuThemeSelect');
  if (theme && theme.value) {
    if (theme.value.indexOf('preset:') === 0) {
      // Saved preset — store the preset ID so we can re-apply on load
      p.themePresetId = theme.value.substring(7);
      p.theme = 'custom';
    } else {
      p.theme = theme.value;  // built-in name like 'cream', 'navy-board', or 'custom'
    }
  }
  // PERSIST custom colors so they survive page refresh and airport switch.
  // Without this, theme='custom' was saved with no color data, and the next
  // applyAirportConfigToBoard() call fell back to navy/default because no
  // CSS variables were set.
  // Day & night scheduling — only persist once the section has been PAINTED
  // (the quick-theme proxy in the menu bar calls this with the Customize tab
  // never opened; reading unpainted controls would erase saved scheduling —
  // same merge rule as the theme/font fields).
  var _dnEn = document.getElementById('cuDnEnabled');
  if (_dnEn && _dnEn.dataset.painted === '1') {
    p.dayNight = {
      enabled: !!_dnEn.checked,
      day: (document.getElementById('cuDnDay') || {}).value || '',
      night: (document.getElementById('cuDnNight') || {}).value || '',
      dayStart: (document.getElementById('cuDnDayStart') || {}).value || '07:00',
      nightStart: (document.getElementById('cuDnNightStart') || {}).value || '19:00'
    };
  }
  if (p.theme === 'custom'
      || (p.dayNight && (p.dayNight.day === 'custom' || p.dayNight.night === 'custom'))) {
    try {
      // ONLY read the editor once it has been PAINTED with the saved palette
      // — same rule the Day & night block already follows. Every control in
      // this panel routes through cuApplyAndSave(), so changing the font or a
      // toggle from the menu BAR (Customize tab never opened, colour inputs
      // still at their markup defaults: white Row Odd, #f4f4f5 Row Even) used
      // to write those defaults over the operator's saved palette. Paired with
      // a Row Text that survived from the old dark scheme, that is exactly how
      // the board ended up white-on-white and stayed there however many times
      // it was "changed". Unpainted → carry the stored colours forward.
      var _cuPainted = (document.getElementById('cuColBg') || {}).dataset;
      if (_cuPainted && _cuPainted.painted === '1') {
        p.customColors = _cuReadColorsFromEditor();
      } else {
        var _prev = _cuLoad();
        if (_prev && _prev.customColors) p.customColors = _prev.customColors;
      }
    } catch (e) {}
  }
  if (_cuCurrentPos) p.logoPosition = _cuCurrentPos;
  if (_cuCurrentSize) p.logoSize = _cuCurrentSize;
  // v24226 — the three Display Options ticks (hide the airline code, hide the
  // weather column, emblem only) are gone from this menu: the form reads none
  // of them, so a save leaves what this browser keeps of them as it is
  // (cuApplyAndSave merges the form over it) and sends none of them.
  // v24035 — the weather icons' look. v24042 — '' is nothing chosen, which the
  // boards draw as Day & night (the default); Classic is 'classic'.
  // Unpainted → carry forward.
  var wi = document.getElementById('cuWxIcons');
  if (wi && wi.dataset.painted === '1') p.wxIcons = wi.value;
  else { var _pv3 = _cuLoad(); if (_pv3 && _pv3.wxIcons !== undefined) p.wxIcons = _pv3.wxIcons; }
  // The bottom of the board: '' is nothing chosen (Earth, now); 'classic'.
  // Unpainted → carry forward.
  var fl = document.getElementById('cuFloor');
  if (fl && fl.dataset.painted === '1') p.floor = fl.value;
  else { var _pv4 = _cuLoad(); if (_pv4 && _pv4.floor !== undefined) p.floor = _pv4.floor; }
  // Font selection (v218.6+)
  var fontSel = document.getElementById('cuFontSelect');
  if (fontSel && fontSel.value) p.font = fontSel.value;
  // Diagnostic — tell the user what we're saving
  try { console.log('[FIDS Customize] Saved prefs:', JSON.stringify(p)); } catch (e) {}
  return p;
}

function _cuPaintForm(prefs) {
  var theme = document.getElementById('cuThemeSelect');
  // A preset id only speaks for the selection while the theme IS 'custom' —
  // a leftover id next to theme:'tus-teal' must not repaint the select back
  // to the preset (that repaint is what un-did picking the teal scenes).
  if (theme) theme.value = (prefs.theme === 'custom' && prefs.themePresetId)
    ? ('preset:' + prefs.themePresetId) : (prefs.theme || '');
  // Paint the colour editor from the SAVED palette. This was missing, so the
  // seven pickers always showed their markup defaults no matter what was
  // stored — the operator's own colours were never visible in the panel, and
  // the next save read the defaults back out (see _cuReadForm). Painting them
  // stamps data-painted so that read is trustworthy from here on.
  if (prefs.customColors) {
    try { _cuLoadPresetIntoEditor({ colors: prefs.customColors, name: (document.getElementById('cuPresetName') || {}).value || '' }); } catch (e) {}
  }
  try {
    ['cuColHdr','cuColHdrText','cuColBg','cuColRowOdd','cuColRowEven','cuColText'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.dataset.painted = '1';
    });
  } catch (e) {}
  cuSetPositionUI(prefs.logoPosition || '');
  var wi = document.getElementById('cuWxIcons');
  // v24042 — a saved 'daynight' (or a look the list no longer has) is the
  // default entry: the select has no separate Day & night line.
  // The select shows what the board shows, the same layers the board reads
  // (applyAirportConfigToBoard's _pref): this device's look when it holds
  // one, otherwise the airport's. A newer cloud save clears the device's
  // copy, and painting only that left the select on the default while the
  // airport ran Classic, so the next save of anything else (a font) sent ''
  // and quietly reset the airport to Day & night.
  if (wi) {
    var _wiv = prefs.wxIcons;
    if (_wiv === undefined || _wiv === null || _wiv === '') {
      try {
        var _wiCfg = (typeof getAirportConfig === 'function') ? getAirportConfig(_acCurrentCode()) : null;
        _wiv = (_wiCfg && _wiCfg.wxIcons) || '';
      } catch (e) { _wiv = ''; }
    }
    wi.value = _wiv || ''; if (wi.selectedIndex < 0) wi.value = ''; wi.dataset.painted = '1';
  }
  // The bottom of the board: the airport choice, so the next save of anything
  // else never resets the airport to the default.
  var fl = document.getElementById('cuFloor');
  if (fl) {
    // v24144 — the airport choice, which is all the boards read for it
    // (_fidsAirportFloor); a device copy is no longer kept.
    var _flv = '';
    try {
      _flv = (typeof _fidsAirportFloor === 'function') ? _fidsAirportFloor(_acCurrentCode())
        : (((typeof getAirportConfig === 'function') ? getAirportConfig(_acCurrentCode()) : null) || {}).floor || '';
    } catch (e) { _flv = ''; }
    if (_flv === 'earth') _flv = '';
    fl.value = _flv || ''; if (fl.selectedIndex < 0) fl.value = ''; fl.dataset.painted = '1';
    // v24145 — the bottom of the board is the airport choice only, and only
    // a signed-in save reaches the airport. Signed out, a pick did nothing
    // anyone could see, so the control is shown, disabled, with the reason.
    try {
      var _flSigned = !!_acGetToken();
      fl.disabled = !_flSigned;
      var _flNote = document.getElementById('cuFloorNote');
      if (_flNote) {
        _flNote.textContent = _flSigned ? '' : 'Set for the whole airport. Sign in (Login) to change it.';
        _flNote.style.display = _flSigned ? 'none' : '';
      }
    } catch (e) {}
  }
  // Font picker
  var fontSel = document.getElementById('cuFontSelect');
  if (fontSel) fontSel.value = prefs.font || '';
  // Day & night scheduling
  var dnEn = document.getElementById('cuDnEnabled');
  if (dnEn) {
    var dn = prefs.dayNight || {};
    dnEn.checked = !!dn.enabled;
    dnEn.dataset.painted = '1';
    var dnW = document.getElementById('cuDnWrap');
    if (dnW) dnW.style.display = dn.enabled ? '' : 'none';
    var _e;
    if ((_e = document.getElementById('cuDnDay')))        _e.value = dn.day || '';
    if ((_e = document.getElementById('cuDnNight')))      _e.value = dn.night || 'tus-teal-deep';
    if ((_e = document.getElementById('cuDnDayStart')))   _e.value = dn.dayStart || '07:00';
    if ((_e = document.getElementById('cuDnNightStart'))) _e.value = dn.nightStart || '19:00';
  }
}

// ── Day & night scheduling
// — toggle reveals the schedule; any change saves through the
// canonical merge path. Picking Custom for either period reveals the colour
// editor so there's something to edit.
function cuDayNightChanged() {
  var en = document.getElementById('cuDnEnabled');
  var wrap = document.getElementById('cuDnWrap');
  if (wrap && en) wrap.style.display = en.checked ? '' : 'none';
  try {
    var d = (document.getElementById('cuDnDay') || {}).value;
    var n = (document.getElementById('cuDnNight') || {}).value;
    if (d === 'custom' || n === 'custom') {
      var cw = document.getElementById('cuColorsWrap');
      if (cw) cw.style.display = '';
    }
  } catch (e) {}
  cuApplyAndSave();
}

// Logo position toggle (Customize)
var _cuCurrentPos = '';
function cuSetPositionUI(pos) {
  _cuCurrentPos = pos || '';
  // v24226 — Center is no longer offered: it always drew as Left. A saved
  // center is kept as it is (nothing is sent until another pill is picked),
  // and Left is lit for it, since Left is what the board shows.
  var shown = (_cuCurrentPos === 'center') ? 'left' : _cuCurrentPos;
  ['Default','Left','Right'].forEach(function(name) {
    var el = document.getElementById('cuPos' + name);
    if (el) {
      var match = (name === 'Default' && !shown) || (name.toLowerCase() === shown);
      el.classList.toggle('active', match);
    }
  });
}
function cuSetPosition(pos) {
  cuSetPositionUI(pos);
  cuApplyAndSave();
}

// ── Font picker (v218.6+) ─────────────────────────────────────────────────
// Maps the dropdown value to a CSS font stack and writes it to
// --font-primary on body. Persisted via cuApplyAndSave.
function cuFontChanged() {
  var sel = document.getElementById('cuFontSelect');
  if (!sel) return;
  _cuFontExplicitDefault = (sel.value === '');   // v23950 — see cuApplyAndSave
  _cuApplyFont(sel.value);
  cuApplyAndSave();
}

function _cuApplyFont(fontKey) {
  // Map keys to CSS font stacks. Keep in sync with css/font.css :root vars.
  var stacks = {
    'possibility':   "'Possibility', 'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, sans-serif",
    'bricolage': "'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, sans-serif",
    'bricolage-semicond': "'Bricolage Grotesque SemiCond', -apple-system, BlinkMacSystemFont, sans-serif",
    'bricolage-cond': "'Bricolage Grotesque Cond', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet': "'Cabinet Grotesk', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-light': "'Cabinet Grotesk Light', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-medium': "'Cabinet Grotesk Medium', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-bold': "'Cabinet Grotesk Bold', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-extrabold': "'Cabinet Grotesk Extrabold', -apple-system, BlinkMacSystemFont, sans-serif",
    'cabinet-black': "'Cabinet Grotesk Black', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-display': "'AC Nord Display', 'AC Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-text':    "'AC Nord Text', -apple-system, BlinkMacSystemFont, sans-serif",
    'ac-nord-display-regular': "'AC Nord Display Regular', 'AC Nord Display', sans-serif",
    'ac-nord-display-medium':  "'AC Nord Display Medium', 'AC Nord Display', sans-serif",
    'ac-nord-display-bold':    "'AC Nord Display Bold', 'AC Nord Display', sans-serif",
    'ac-nord-display-heavy':   "'AC Nord Display Heavy', 'AC Nord Display', sans-serif",
    'ac-nord-text-light':      "'AC Nord Text Light', 'AC Nord Text', sans-serif",
    'ac-nord-text-regular':    "'AC Nord Text Regular', 'AC Nord Text', sans-serif",
    'ac-nord-text-italic':     "'AC Nord Text Italic', 'AC Nord Text', sans-serif",
    'ac-nord-text-medium':     "'AC Nord Text Medium', 'AC Nord Text', sans-serif",
    'ac-nord-text-bold':       "'AC Nord Text Bold', 'AC Nord Text', sans-serif",
    'ac-nord-text-heavy':      "'AC Nord Text Heavy', 'AC Nord Text', sans-serif",
    'system':        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  };
  // v218.99.13 — overlay any user-uploaded custom fonts. Key format: "custom:Name"
  try {
    var customs = _cuLoadCustomFonts();
    for (var i = 0; i < customs.length; i++) {
      var key = 'custom:' + customs[i].name;
      stacks[key] = "'" + customs[i].name + "', system-ui, -apple-system, sans-serif";
    }
  } catch (e) {}
  var st = document.body.style;
  // Toggle the Delete button visibility based on whether a custom font is selected
  try {
    var delBtn = document.getElementById('cuFontDeleteBtn');
    if (delBtn) delBtn.style.display = (fontKey && fontKey.indexOf('custom:') === 0) ? '' : 'none';
  } catch (e) {}
  if (fontKey && stacks[fontKey]) {
    // v23970 — with the Japanese, Chinese and Arabic web fonts (board-strings.js).
    var stack = (typeof BoardStrings !== 'undefined') ? BoardStrings.withScripts(stacks[fontKey]) : stacks[fontKey];
    // 1) Set the token (clean approach for tokenized rules)
    st.setProperty('--font-primary', stack, 'important');
    document.body.dataset.fidsFont = fontKey;
    // 2) NUCLEAR override — inject * !important rule into <head> so the
    //    font ALSO overrides hardcoded inline styles, SVG text, JS-generated
    //    content, etc. Without this only ~70% of the surface switches.
    //    Same technique used by legacy changeFont() — known to work.
    var s = document.getElementById('fids-font-override');
    if (!s) {
      s = document.createElement('style');
      s.id = 'fids-font-override';
      document.head.appendChild(s);
    }
    // .axr (Accor hotel ads) exempt — brand typography must survive the nuke
    // (same guard as fids-core changeFont; ).
    s.textContent = '*:where(:not(.axr):not(.axr *):not(.ac-ico)), *:where(:not(.axr):not(.axr *):not(.ac-ico))::before, *:where(:not(.axr):not(.axr *):not(.ac-ico))::after { font-family: ' + stack + ' !important; }';
  } else {
    st.removeProperty('--font-primary');
    delete document.body.dataset.fidsFont;
    var existing = document.getElementById('fids-font-override');
    if (existing) existing.remove();
  }
}

// ─── CUSTOM FONT UPLOAD (v218.99.13) ─────────────────────────────────────
// Lets users add their own font files to the picker. Each font is stored
// as { name, dataUrl, mime } in localStorage and injected as an @font-face
// at startup so it's available to all FIDS surfaces (board + menu + gate).
// Persists across reloads. Total localStorage budget caps at ~5MB so fonts
// over 1MB will get rejected with a friendly error.

function _cuLoadCustomFonts() {
  try {
    var raw = localStorage.getItem('fids_custom_fonts');
    if (!raw) return [];
    var arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function _cuSaveCustomFonts(arr) {
  try { localStorage.setItem('fids_custom_fonts', JSON.stringify(arr)); }
  catch (e) { throw new Error('Storage full — try removing a font first'); }
}

function _cuRegisterCustomFontFace(font) {
  // Inject @font-face for this font into the head. Idempotent.
  var id = 'fids-custom-font-' + font.name.replace(/[^a-zA-Z0-9]/g, '_');
  var existing = document.getElementById(id);
  if (existing) existing.remove();
  var style = document.createElement('style');
  style.id = id;
  style.textContent =
    "@font-face { font-family: '" + font.name.replace(/'/g, '') + "'; "
    + "src: url('" + font.dataUrl + "') format('" + _cuFontFormat(font.mime) + "'); "
    + "font-weight: 100 900; font-style: normal; font-display: swap; }";
  document.head.appendChild(style);
}

function _cuFontFormat(mime) {
  if (!mime) return 'truetype';
  mime = mime.toLowerCase();
  if (mime.indexOf('woff2') >= 0) return 'woff2';
  if (mime.indexOf('woff') >= 0) return 'woff';
  if (mime.indexOf('opentype') >= 0 || mime.indexOf('otf') >= 0) return 'opentype';
  return 'truetype';
}

function _cuRefreshCustomFontGroup() {
  var group = document.getElementById('cuFontCustomGroup');
  if (!group) return;
  var customs = _cuLoadCustomFonts();
  if (!customs.length) {
    group.innerHTML = '';
    group.style.display = 'none';
    return;
  }
  group.style.display = '';
  group.innerHTML = customs.map(function(f) {
    var key = 'custom:' + f.name;
    return '<option value="' + key + '">' + f.name + '</option>';
  }).join('');
}

// Auto-restore all custom fonts on page load
(function _cuRestoreCustomFontsOnLoad() {
  try {
    var customs = _cuLoadCustomFonts();
    customs.forEach(function(f) { _cuRegisterCustomFontFace(f); });
    // Refresh dropdown when DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _cuRefreshCustomFontGroup);
    } else {
      setTimeout(_cuRefreshCustomFontGroup, 0);
    }
  } catch (e) {}
})();

// ── UI handlers ─────────────────────────────────────────────────────────
function cuOpenFontUpload(open) {
  var panel = document.getElementById('cuFontUploadPanel');
  if (!panel) return;
  var show = (open === undefined) ? (panel.style.display === 'none') : !!open;
  panel.style.display = show ? '' : 'none';
  if (!show) {
    // Reset form on close
    var f = document.getElementById('cuFontFile'); if (f) f.value = '';
    var n = document.getElementById('cuFontName'); if (n) n.value = '';
    var fl = document.getElementById('cuFontUploadFlash'); if (fl) fl.textContent = '';
  }
}

function _cuFontFlash(msg, kind) {
  var fl = document.getElementById('cuFontUploadFlash');
  if (!fl) return;
  var colors = { error: '#dc2626', success: '#059669', info: 'var(--console-text-3)' };
  fl.style.color = colors[kind] || colors.info;
  fl.textContent = msg || '';
}

function cuSubmitFontUpload() {
  var fileInput = document.getElementById('cuFontFile');
  var nameInput = document.getElementById('cuFontName');
  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    return _cuFontFlash('Pick a font file first.', 'error');
  }
  var file = fileInput.files[0];
  var name = (nameInput && nameInput.value || '').trim();
  if (!name) {
    return _cuFontFlash('Give your font a display name.', 'error');
  }
  if (file.size > 1024 * 1024) {
    return _cuFontFlash('Font file too large (max 1 MB).', 'error');
  }
  // Conflict check
  var existing = _cuLoadCustomFonts();
  if (existing.some(function(f) { return f.name === name; })) {
    return _cuFontFlash('A custom font with that name already exists.', 'error');
  }

  _cuFontFlash('Reading file…', 'info');
  var reader = new FileReader();
  reader.onload = function(e) {
    var dataUrl = e.target.result;
    var mime = file.type || (file.name.match(/\.(\w+)$/i) || [,'ttf'])[1].toLowerCase();
    var entry = { name: name, dataUrl: dataUrl, mime: mime, addedAt: Date.now() };
    try {
      existing.push(entry);
      _cuSaveCustomFonts(existing);
      _cuRegisterCustomFontFace(entry);
      _cuRefreshCustomFontGroup();
      _cuFontFlash('✓ Added "' + name + '" — pick it from the dropdown.', 'success');
      // Auto-select the new font
      var sel = document.getElementById('cuFontSelect');
      if (sel) { sel.value = 'custom:' + name; _cuApplyFont('custom:' + name); }
      setTimeout(function() { cuOpenFontUpload(false); }, 1200);
    } catch (err) {
      _cuFontFlash(err.message || 'Could not save font.', 'error');
    }
  };
  reader.onerror = function() { _cuFontFlash('Could not read the file.', 'error'); };
  reader.readAsDataURL(file);
}

function cuDeleteCurrentFont() {
  var sel = document.getElementById('cuFontSelect');
  if (!sel || sel.value.indexOf('custom:') !== 0) return;
  var name = sel.value.substring('custom:'.length);
  if (!confirm('Delete custom font "' + name + '"?')) return;
  var customs = _cuLoadCustomFonts().filter(function(f) { return f.name !== name; });
  _cuSaveCustomFonts(customs);
  // Remove the @font-face
  var styleId = 'fids-custom-font-' + name.replace(/[^a-zA-Z0-9]/g, '_');
  var existing = document.getElementById(styleId);
  if (existing) existing.remove();
  _cuRefreshCustomFontGroup();
  // Reset selection to default
  sel.value = '';
  _cuApplyFont('');
}

// v24226 — the Display mode override (Auto / Light / Dark) is gone. It set
// body[data-fids-mode], which the board turns to the direction of its rows
// (dep or arr) at every draw, so Light and Dark never reached a screen.

// Save form, then re-apply config to the live board
var _cuThemeExplicitDefault = false;
// v23950 — PICKING "DEFAULT" IN THE FONT PICKER CLEARS THE AIRPORT'S FONT.
// The save below merges the form over what is stored, and _cuReadForm only
// writes a font when one is picked, so choosing Default left the old pick in
// place on this device and in the airport config: the picker said Default
// and every board of that airport kept the old face. Same pattern as the
// theme's explicit default above: only a deliberate pick of Default clears
// the font, so an untouched or unpainted picker can never erase a saved one.
var _cuFontExplicitDefault = false;
// v24200 — ONLY WHAT THIS SAVE CHANGED GOES TO THE AIRPORT.
// The save below merges the form over the copy this browser holds, and until
// v24200 that copy could hold a look saved by anyone, signed in or not.
// Sending the merged copy published it with the next signed-in change of
// anything at all. The cloud is now sent the fields this save changed. The
// look travels whole (theme, preset and colours, as this form reads them)
// when any part of it changed, so a preset never reaches the airport half
// applied.
var _cuChangedFields = function (before, after, form) {
  var out = {};
  var b = before || {}, f = form || {};
  Object.keys(after || {}).forEach(function (k) {
    if (k === 'savedAt') return;
    if (JSON.stringify(after[k]) !== JSON.stringify(b[k])) out[k] = after[k];
  });
  if (out.theme !== undefined || out.themePresetId !== undefined || out.customColors !== undefined) {
    ['theme', 'themePresetId', 'customColors'].forEach(function (k) {
      if (out[k] === undefined && f[k] !== undefined) out[k] = f[k];
    });
  }
  return out;
};
function cuApplyAndSave() {
  if (typeof _cuRestoring !== 'undefined' && _cuRestoring) {
    try {
      if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(_acCurrentCode());
      if (typeof render === 'function') render();
    } catch (e) {}
    return;
  }
  // v24200 — Customize is for signed-in staff only: signed out, nothing is
  // saved here or sent to the airport.
  if (!_acGetToken()) return;
  // MERGE the form over what's saved — an unsynced/untouched control must
  // never erase a saved setting (observed: changing the FONT reverted the
  // THEME to teal, because the theme select was sitting on '' and the
  // wholesale save dropped theme:'mist').
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(_cuStorageKey()) || '{}') || {}; } catch (e) {}
  var form = _cuReadForm();
  var prefs = Object.assign({}, saved, form);
  // Picking a NON-preset theme must retire a stale saved preset id. The
  // merge kept themePresetId forever, and the Customize repaint paths give
  // it priority over prefs.theme — so choosing Teal / Teal Deep flipped
  // back to the old custom preset on the next menu open
  // 
  if (form.theme && !form.themePresetId) delete prefs.themePresetId;
  // Explicitly choosing "Use airport default" is the ONE case that clears it.
  if (_cuThemeExplicitDefault) { prefs.theme = ''; delete prefs.themePresetId; _cuThemeExplicitDefault = false; }
  // v23950 — and the font's explicit Default. An empty string, not a delete:
  // _cuCloudPush only sends fields that are defined, and the airport config
  // has to be told the font is cleared or the boards keep reading the old one.
  if (_cuFontExplicitDefault) { prefs.font = ''; _cuFontExplicitDefault = false; }
  _cuSave(prefs);
  // v24200 — the Day and night schedule, as the panel shows it, for this
  // screen when signed out too (see _cuSaveDayNight). Only when the section
  // was painted: a save from the menu bar with Customize never opened sends
  // no schedule anyone saw.
  if (form.dayNight !== undefined && typeof _cuSaveDayNight === 'function') {
    try { _cuSaveDayNight(_acCurrentCode(), prefs.dayNight); } catch (e) {}
  }
  // v23214 — and through to the cloud, so every screen of this airport gets
  // the same look (see _cuCloudPush). v24200 — what this save changed only.
  try { _cuCloudPush(_acCurrentCode(), _cuChangedFields(saved, prefs, form)); } catch (e) {}
  // Tell the FIDS to re-merge admin defaults + local prefs
  try {
    var code = _acCurrentCode();
    if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(code);
    // Force an immediate re-render so BIDS picks up the new prefs without
    // waiting for the rotation timer or next data fetch.
    if (typeof render === 'function') render();
  } catch (e) {}
  try { if (typeof _cuPaintVisitorNote === 'function') _cuPaintVisitorNote(); } catch (e) {}
}

// v24200 — THE DAY AND NIGHT SCHEDULE GOES ON SHOWING WHEN STAFF SIGN OUT.
// The airport config does not carry the schedule, so it is a setting of this
// browser, and the Customize copy that holds it shows only while someone is
// signed in (fidsDeviceLook). It is also kept under fids_daynight_IATA,
// signed for like the ticker (fidsDeviceMark), and a signed-out screen
// switches by it (fidsDayNight in fids-core.js). Editors only: a viewer
// schedule stays in the Customize copy and shows only while signed in.
function _cuSaveDayNight(code, dn) {
  if (!code || typeof fidsCanEdit !== 'function' || !fidsCanEdit()) return false;
  var key = 'fids_daynight_' + String(code).toUpperCase();
  try {
    if (dn && typeof dn === 'object') {
      localStorage.setItem(key, JSON.stringify(dn));
      if (typeof fidsDeviceMark === 'function') fidsDeviceMark(key);
    } else {
      localStorage.removeItem(key);
      if (typeof fidsDeviceUnmark === 'function') fidsDeviceUnmark(key);
    }
  } catch (e) { return false; }
  return true;
}

// v24199 — opening Customize paints the saved theme back into its select and
// runs cuThemeChanged to show it. That also SAVED: a new time stamp on this
// device and, signed in, a push of the whole look of this device to the
// airport. A browser that had not caught up yet (a tab left in the background)
// put its older look, its row size with it, back over a newer airport-wide pick
// just by opening the menu. Restoring now only applies.
var _cuRestoring = false;
function _cuRestoreOnly(fn) {
  _cuRestoring = true;
  try { fn(); } finally {
    _cuRestoring = false;
    // a saved theme the select does not list reads as Default there; painting it
    // back is not a pick of Default, so the next save must not clear the theme
    _cuThemeExplicitDefault = false;
  }
}

// Wipe local overrides for this airport so admin defaults take over
function cuResetAll() {
  if (!_acGetToken()) return;   // v24200 — staff only
  try { localStorage.removeItem(_cuStorageKey()); } catch (e) {}
  try { _cuSaveDayNight(_acCurrentCode(), null); } catch (e) {}   // and the schedule kept for visitors
  try { _cuSaveBagSize(_acCurrentCode(), null); } catch (e) {}    // and the bag screen size kept for them
  _cuPaintForm({});
  try {
    var code = _acCurrentCode();
    if (typeof applyAirportConfigToBoard === 'function') applyAirportConfigToBoard(code);
  } catch (e) {}
}

// Initial paint — when Customize tab opens, show the saved values
(function _cuInitOnTabOpen() {
  var prevSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tab) {
    if (typeof prevSwitch === 'function') prevSwitch(tab);
    if (tab === 'customize') {
      try { _cuPaintForm(_cuLoad()); } catch (e) {}
      try { _cuPaintVisitorNote(); } catch (e) {}
    }
  };
})();

// v23215 — persist hook for setTheme's board-theme branch: a theme picked
// anywhere (menu quick pick, scenes) lands in the per-airport prefs and
// writes through to the cloud, so applyAirportConfigToBoard KEEPS the
// choice instead of reverting to the airport config on its next cycle.
window._fidsPersistTheme = function (name) {
  try {
    if (!_acGetToken()) return;   // v24200 — a pick from the menu: staff only
    var prefs = _cuLoad() || {};
    prefs.theme = name;
    delete prefs.themePresetId;
    delete prefs.customColors;
    _cuSave(prefs);
    _cuCloudPush(_acCurrentCode(), { theme: name });   // v24200 — the pick, nothing else
  } catch (e) {}
};

// Expose the read function so fids-core.js can merge prefs at render time.
// v24200 — through fidsDeviceLook (fids-core.js): the copy of this browser
// layers over the airport look only while someone is signed in. On a
// signed-out screen the airport look, the cloud copy, is the look.
window.FIDS_CUSTOMIZE = {
  load: function(code) {
    try { return (typeof fidsDeviceLook === 'function') ? fidsDeviceLook(code) : null; } catch (e) { return null; }
  }
};

// v24200 — WHAT VISITORS SEE, SAID IN THE PANEL, AND ONE STEP TO PUBLISH THE LOOK.
// Signed in, this screen shows the look and the settings this browser keeps
// (fidsDeviceLook, fidsDeviceValue). Signed out, it shows the airport look and
// only the settings an editor saved while signed in. The note under the Theme
// picker says where the two part: the fields of the look kept here that the
// airport look does not have, and the settings kept here that visitors do not
// get until an editor saves them again. A save sends the airport only what it
// changed (_cuChangedFields), so an admin publishes the look kept here as a
// whole with the button in the note: a deliberate act, never a side effect of
// another save (cuPublishLook).
// v24226 — hideAirlinePrefix, hideWeather, airlineStyle and displayMode left
// this list with their controls (the settings page sets the first three), so
// the note never offers to publish what this menu no longer sends.
var _CU_VISITOR_LOOK = ['theme', 'customColors', 'font', 'logoPosition', 'wxIcons'];
function _cuDeviceKeys(code) {
  var c = String(code || '').toUpperCase();
  var keys = [
    ['fids_ticker_custom', 'ticker text'], ['fids_gids_blocks', 'gate blocks'],
    ['fids_local_media', 'middle-screen media'], ['fids_media_base', 'media host'],
    ['fids_media_flat', 'media host layout'], ['fids_gate_bg_mode', 'background mode'],
    ['fids_custom_bg_urls', 'custom backgrounds'], ['fids_airport_logo_' + c, 'airport logo']
  ];
  try {
    var pre = 'fids_airline_override_' + c + '_';
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(pre) === 0) keys.push([k, 'airline logo ' + k.slice(pre.length)]);
    }
  } catch (e) {}
  return keys;
}
function _cuVisitorDiff(code) {
  var out = { look: [], keys: [] };
  var c = String(code || '').toUpperCase();
  if (!c) return out;
  var dev = null, cloud = null, marked = null;
  try { dev = JSON.parse(localStorage.getItem('fids_customize_' + c) || 'null'); } catch (e) {}
  try { cloud = (typeof getAirportConfig === 'function') ? getAirportConfig(c) : null; } catch (e) {}
  try { marked = JSON.parse(localStorage.getItem('fids_signed_in_keys') || 'null'); } catch (e) {}
  if (!marked || typeof marked !== 'object') marked = {};
  var has = function (k) { return Object.prototype.hasOwnProperty.call(marked, k); };
  if (dev && typeof dev === 'object') {
    _CU_VISITOR_LOOK.forEach(function (k) {
      var v = dev[k];
      if (v === undefined || v === null || v === '') return;
      if (JSON.stringify(v) !== JSON.stringify(cloud ? cloud[k] : undefined)) out.look.push(k);
    });
    // A schedule in the Customize copy that a signed-out screen does not follow.
    var dn = dev.dayNight;
    if (dn && dn.enabled) {
      var kept = null;
      try { kept = localStorage.getItem('fids_daynight_' + c); } catch (e) {}
      if (!kept || !has('fids_daynight_' + c) || kept !== JSON.stringify(dn)) out.keys.push('Day and night schedule');
    }
  }
  _cuDeviceKeys(c).forEach(function (pair) {
    var v = null;
    try { v = localStorage.getItem(pair[0]); } catch (e) {}
    if (v !== null && v !== '' && !has(pair[0])) out.keys.push(pair[1]);
  });
  return out;
}
function _cuPaintVisitorNote() {
  var el = document.getElementById('cuVisitorNote');
  if (!el) return;
  var code = _acCurrentCode();
  if (!_acGetToken() || !code) { el.style.display = 'none'; return; }
  var d = _cuVisitorDiff(code);
  if (!d.look.length && !d.keys.length) { el.style.display = 'none'; return; }
  var parts = [];
  var names = { theme: 'theme', customColors: 'colours', font: 'font', logoPosition: 'logo position',
    wxIcons: 'weather icons' };
  if (d.look.length) parts.push('this browser keeps a look the airport does not have (' + d.look.map(function (k) { return names[k] || k; }).join(', ') + '), and visitors see the airport look');
  if (d.keys.length) parts.push('kept here but not shown to visitors until an editor saves it again while signed in: ' + d.keys.join(', '));
  var txt = document.getElementById('cuVisitorNoteText');
  if (txt) txt.textContent = 'Visitors do not see all you see here: ' + parts.join('. And ') + '.';
  var btn = document.getElementById('cuPublishLookBtn');
  if (btn) btn.style.display = (d.look.length && _menuMayPublish(code)) ? '' : 'none';
  el.style.display = '';
}
function cuPublishLook() {
  if (!_acGetToken()) return;
  if (!_menuMayPublish(_acCurrentCode())) { _cuSyncNote('notAdmin'); return; }
  var dev = _cuLoad() || {};
  var send = {};
  Object.keys(dev).forEach(function (k) { if (k !== 'savedAt' && k !== 'dayNight') send[k] = dev[k]; });
  if (!Object.keys(send).length) return;
  _cuCloudPush(_acCurrentCode(), send);
  // the note follows once the airport config has been read again (10 s poll)
  setTimeout(function () { try { _cuPaintVisitorNote(); } catch (e) {} }, 12000);
}
window.cuPublishLook = cuPublishLook;

// v218.37: force a re-apply of the airport config NOW that FIDS_CUSTOMIZE
// is available. Without this, if menu.js loaded after fids-core.js's first
// applyAirportConfigToBoard() call (which is the normal load order),
// _userCfg was null at that moment and the theme fell back to the builtin
// default (navy) — staying that way until a user interaction triggered
// another apply. Symptom: page opens navy, switches to correct theme
// only when the user clicks Customize. This re-apply runs once on
// menu.js load and once on DOMContentLoaded for safety.
(function _ensureThemeReapplyAfterCustomizeReady() {
  function _reapply() {
    try {
      var _code = null;
      var _sel = document.getElementById('apSel');
      if (_sel && _sel.value) _code = _sel.value.trim().toUpperCase();
      if (!_code) {
        try {
          var _params = new URLSearchParams(window.location.search);
          _code = (_params.get('ap') || _menuHostAirport() || '').toUpperCase();
        } catch (e) {}
      }
      if (!_code) _code = (window._gateIata || 'YQM').toUpperCase();
      if (typeof applyAirportConfigToBoard === 'function') {
        applyAirportConfigToBoard(_code);
      }
    } catch (e) {}
  }
  // Fire immediately (menu.js is loaded — this very file is running)
  _reapply();
  // Also fire on DOMContentLoaded if it hasn't happened yet, just in case
  // the apSel value gets populated slightly later.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _reapply, { once: true });
  }
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SEARCH — multi-field flight finder
   Searches today's loaded departures + arrivals. Matches:
     • Flight # exact or prefix      (AC1606, 1606)
     • Airline code                  (AC, WS, PD)
     • Destination IATA              (YYZ, YUL)
     • Destination city name         (toronto, montreal)
   Returns up to 8 matches as a clickable list. Click → jumps to gate or
   carousel as appropriate, or shows "currently not at a gate" if no
   gate is assigned yet.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

var _searchDebounceTimer = null;

// v24200 (review) — feed and typed text, escaped before it goes into markup
function _menuEsc(v) {
  if (typeof fidsEscHtml === 'function') return fidsEscHtml(v);
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\x22/g, '&quot;').replace(/\x27/g, '&#39;');
}
// v24200 (review) — an element of the visitor bar that holds store words is
// marked with their language (and the direction, for Arabic)
function _menuBarLangOn(el) {
  try {
    if (el && typeof BoardStrings !== 'undefined' && BoardStrings.setLang && typeof fidsBarLang === 'function') BoardStrings.setLang(el, fidsBarLang());
  } catch (e) {}
}
// v24200 (review) — the Show only lists and Find a Flight again in the
// languages of the board when they change; the words of the markup follow by
// themselves (BoardStrings.applyStatic)
try {
  if (typeof BoardStrings !== 'undefined' && BoardStrings.onLangs) {
    BoardStrings.onLangs(function () {
      try { if (document.getElementById('menuFilterTerminal')) _menuFillScreenFilters(); } catch (e) {}
      try {
        var _q = document.getElementById('menuFlightSearch');
        if (_q && _q.value) _searchFlightNow();
      } catch (e) {}
    });
  }
} catch (e) {}

function menuSearchFlight() {
  // Debounce so we don't filter on every keystroke
  if (_searchDebounceTimer) clearTimeout(_searchDebounceTimer);
  _searchDebounceTimer = setTimeout(_searchFlightNow, 150);
}

function _searchFlightNow() {
  _searchDebounceTimer = null;
  var input = document.getElementById('menuFlightSearch');
  var resultEl = document.getElementById('menuFlightResult');
  var emptyEl = document.getElementById('menuFlightEmpty');
  if (!input || !resultEl) return;

  // v24233 — the matches of the last search go first: Enter after No
  // results, or after the field is emptied, opens nothing (menuSearchPickFirst)
  window._searchMatches = [];
  var q = (input.value || '').trim().toUpperCase();
  if (q.length < 1) {
    resultEl.innerHTML = '';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }

  // Pull live data from the in-memory flight stores. Prefer global `data`
  // (always set by fetchLive), fall back to window.flightsDep/Arr (set by
  // FIDS main render only). This way Search works on FIDS, GIDS, and BIDS
  // pages alike.
  var deps, arrs;
  try {
    deps = (typeof data !== 'undefined' && data && data.dep) ? data.dep :
           (window.flightsDep || window._flightsDep || window.depList || []);
    arrs = (typeof data !== 'undefined' && data && data.arr) ? data.arr :
           (window.flightsArr || window._flightsArr || window.arrList || []);
  } catch (e) {
    deps = window.flightsDep || [];
    arrs = window.flightsArr || [];
  }

  // v24233 — WHAT FINDS A FLIGHT. Its number, read without spaces and
  // dashes (AC 1606, ac-1606, AC1606 and 1606 all find AC1606), and every
  // number it is sold under (_fidsRowSellers in fids-core.js); its airline
  // code; the code of the airport at the other end (YYZ: the code of the row,
  // never one read from its city, which never matched); and that city in
  // English or in the languages of the board, accents aside (the helpers of
  // fids-core.js: fidsRowPlaceCodes, fidsRowPlaceNames, fidsSearchKey). All
  // from the flights already loaded.
  var qFlat = q.replace(/[\s\-\u2010-\u2015]+/g, '');
  var qCode = q.replace(/\s+/g, '');
  var qCity = (typeof fidsSearchKey === 'function') ? fidsSearchKey(q) : q;
  var matches = [];
  function flat(v) { return String(v == null ? '' : v).toUpperCase().replace(/[\s\-\u2010-\u2015]+/g, ''); }
  function matchOne(f, dir) {
    if (!f) return;
    var sellers = (typeof _fidsRowSellers === 'function') ? _fidsRowSellers(f) : [{ flight: f.flight, airline: f.airline }];
    var byFlight = !!qFlat && sellers.some(function (s) {
      var flight = flat(s && s.flight);
      if (!flight) return false;
      return flight.indexOf(qFlat) === 0
        || flight.replace(/^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])(?=[0-9])/, '').indexOf(qFlat) === 0
        || String((s && s.airline) || '').toUpperCase() === qFlat;
    });
    var city = String((dir === 'dep' ? f.dest : f.origin) || '');
    var codes = (typeof fidsRowPlaceCodes === 'function') ? fidsRowPlaceCodes(f) : [String(f._locIata || '').toUpperCase()];
    var names = (typeof fidsRowPlaceNames === 'function') ? fidsRowPlaceNames(f) : [city.toUpperCase()];
    if (
      byFlight ||
      (!!qCode && codes.indexOf(qCode) !== -1) ||
      (!!qCity && names.some(function (n) { return n.indexOf(qCity) !== -1; }))
    ) {
      matches.push({ f: f, dir: dir });
    }
  }
  deps.forEach(function(f) { matchOne(f, 'dep'); });
  arrs.forEach(function(f) { matchOne(f, 'arr'); });

  // De-dup by flight#+dir
  var seen = {};
  matches = matches.filter(function(m) {
    var k = (m.f.flight || '') + '|' + m.dir;
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
  matches = matches.slice(0, 8);

  // v24233 — something typed: the note to start typing goes, found or not
  // (it read Start typing under No results)
  if (emptyEl) emptyEl.style.display = 'none';
  // v24200 (review) — the words of a result are store words in the lead
  // language of the board (fidsBarResult, fidsBarNoMatch in fids-core.js),
  // and what the feed or the visitor typed is escaped before it is markup
  if (typeof _menuBarLangOn === 'function') _menuBarLangOn(resultEl);
  if (!matches.length) {
    var _none = (typeof fidsBarNoMatch === 'function') ? fidsBarNoMatch(input.value || '') : '';
    resultEl.innerHTML = '<div style="font-size:12px;color:#9ca3af;padding:8px;">' + _none + '</div>';
    return;
  }

  var html = '';
  matches.forEach(function(m, idx) {
    var f = m.f;
    var dir = m.dir;
    var flight = f.flight || '?';
    var loc = (dir === 'dep' ? f.dest : f.origin) || '—';
    var iata = String(f._locIata || '').toUpperCase();
    var locDisplay = iata && !loc.toUpperCase().includes(iata) ? loc + ' (' + iata + ')' : loc;
    var gate = f.gate || '';
    var belt = f._belt || '';
    var arrow = dir === 'dep' ? '→' : '←';
    var dirColor = dir === 'dep' ? '#3b82f6' : '#10b981';
    // Departures show their gate; arrivals show their synthesized BIDS belt.
    // Belt may be terminal-composed ("1-4"): Terminal 1 · Belt 4, so the
    // passenger knows which terminal to walk to.
    var _r = (typeof fidsBarResult === 'function') ? fidsBarResult(dir, gate, belt) : { tag: '', where: '', none: false };
    var gateLabel = _r.none ? '<span style="color:#f59e0b;">' + _r.where + '</span>' : _r.where;
    html += '<div class="menu-search-result" onclick="menuSearchPick(' + idx + ')" data-idx="' + idx + '" '
          + 'style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #374151;border-radius:6px;margin-bottom:6px;cursor:pointer;background:#1f2937;transition:background .15s;" '
          + 'onmouseover="this.style.background=\'#2c3a4f\'" onmouseout="this.style.background=\'#1f2937\'">'
          + '<span style="font-size:10px;font-weight:700;padding:3px 7px;border-radius:3px;background:' + dirColor + ';color:#fff;letter-spacing:.5px;">' + _r.tag + '</span>'
          + '<span style="font-weight:700;color:#fff;font-variant-numeric:tabular-nums;width:80px;">' + _menuEsc(flight) + '</span>'
          + '<span style="flex:1;color:#fff;">' + arrow + ' ' + _menuEsc(locDisplay) + '</span>'
          + '<span style="font-size:11px;color:#9ca3af;">' + gateLabel + '</span>'
          + '</div>';
  });
  resultEl.innerHTML = html;
  // Stash the match list for click handlers
  window._searchMatches = matches;
}

function menuSearchPickFirst() {
  // v24233 — Enter pressed before the pause after the last key: that search
  // runs first, so Enter opens what was typed, never the search before it
  if (_searchDebounceTimer) { clearTimeout(_searchDebounceTimer); _searchFlightNow(); }
  if (window._searchMatches && window._searchMatches.length) {
    menuSearchPick(0);
  }
}

function menuSearchPick(idx) {
  var m = (window._searchMatches || [])[idx];
  if (!m) return;
  closeOverlayMenu();
  _navigateToFlight(m.f, m.dir);
}

function _navigateToFlight(f, dir) {
  var ap = '';
  try { ap = document.getElementById('apSel').value || ''; } catch (e) {}
  if (!ap) return;
  var gate = f.gate || '';
  var belt = f._belt || '';
  var flight = f.flight || '';
  var loc = (dir === 'dep' ? f.dest : f.origin) || '';
  var iata = String(f._locIata || '').toUpperCase();
  var locDisplay = iata && !loc.toUpperCase().includes(iata) ? loc + '-' + iata : loc;

  // Departures need a gate; arrivals need a belt (synthesized in normalize()
  // when ADB doesn't provide one — see v218.18 belt logic in fids-core.js).
  if (dir === 'dep') {
    // v24143 — at an airport whose feed gives no gate numbers (YYG), the gate
    // screen is picked by flight (_gateFlightPicks in fids-core.js): open that
    // flight. Where any departure has a gate, a row without one still says so.
    var _noGates = false;
    try { _noGates = (typeof data !== 'undefined') && data && Array.isArray(data.dep) && data.dep.length > 0 && !data.dep.some(function (r) { return r && r.gate && r.gate !== '—'; }); } catch (e) {}
    if ((!gate || gate === '—') && _noGates && flight) {
      window.location.href = _menuBoardUrl(ap, 'gids', { gate: flight });
      return;
    }
    if (!gate || gate === '—') {
      // v24200 (review) — said in the store words (fidsBarNotYet in fids-core.js)
      _flightToast(typeof fidsBarNotYet === 'function' ? fidsBarNotYet('dep', flight, locDisplay) : flight);
      return;
    }
    window.location.href = _menuBoardUrl(ap, 'gids', { gate: gate });
  } else {
    if (!belt) {
      _flightToast(typeof fidsBarNotYet === 'function' ? fidsBarNotYet('arr', flight, locDisplay) : flight);
      return;
    }
    window.location.href = _menuBoardUrl(ap, 'bids', { belt: belt });
  }
}

function _flightToast(msg) {
  var t = document.getElementById('_flightToast');
  if (!t) {
    t = document.createElement('div');
    t.id = '_flightToast';
    t.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#1f2937;color:#fff;padding:12px 20px;border-radius:6px;border:1px solid #f59e0b;box-shadow:0 4px 12px rgba(0,0,0,.5);font-size:14px;z-index:99999;max-width:90%;text-align:center;';
    document.body.appendChild(t);
  }
  if (typeof _menuBarLangOn === 'function') _menuBarLangOn(t);
  t.textContent = msg;
  t.style.display = '';
  setTimeout(function() { if (t) t.style.display = 'none'; }, 4000);
}


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   LOGO SIZE (Customize) — also drives row height for consistency
   Pills replace the old menuLogoSize <select>. Saves to localStorage.
   Sets a CSS variable that locks the row height to logo size + 8px.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

var _cuCurrentSize = '';
var _cuSizeClicked = false;   // v24199 — true only while the save of a size click runs
var _cuSizePush = false;      // v24199 — a size was clicked since the last push to the airport

function cuSetSize(size) {
  // v24200 — staff only, like every Customize save (cuApplyAndSave). A
  // signed-out board takes its row size from the airport, then the start size
  // (_fidsRowSize), so a click there neither sets the rows nor leaves a size
  // waiting to be sent (_cuSizePush) by the next signed-in save.
  if (!_acGetToken()) return;
  _cuCurrentSize = size || '';
  _cuLightSize(_cuCurrentSize);
  _applyLogoSize(_cuCurrentSize);
  // v24199 — the click is saved with its own save; after that the device copy
  // holds it, and a later save carries it only while that copy still does
  // (_cuFormSize). Only a click sends a size to the airport (_cuCloudPush).
  _cuSizeClicked = true;
  _cuSizePush = !_cuOnBags();   // a click on a bag screen is for that screen only
  // v24200 (review) — and on a bag screen it goes on showing when staff sign
  // out (_cuSaveBagSize)
  if (_cuOnBags() && typeof _cuSaveBagSize === 'function') {
    try { _cuSaveBagSize(_acCurrentCode(), _cuCurrentSize); } catch (e) {}
  }
  try { cuApplyAndSave(); } finally { _cuSizeClicked = false; }
}

// v24200 (review) — THE ROW SIZE OF A BAG SCREEN GOES ON SHOWING WHEN STAFF
// SIGN OUT. The size picked on a bag screen is kept in the Customize copy of
// this browser, which shows only while someone is signed in (fidsDeviceLook).
// It is also kept under fids_bag_size_IATA, signed for like the Day and night
// schedule (fidsDeviceMark), and a signed-out bag screen takes it
// (fidsBagRowSize in fids-core.js). Editors only: a viewer pick stays in the
// Customize copy and shows only while signed in.
function _cuSaveBagSize(code, size) {
  if (!code || typeof fidsCanEdit !== 'function' || !fidsCanEdit()) return false;
  var key = 'fids_bag_size_' + String(code).toUpperCase();
  try {
    if (size === 'small' || size === 'medium' || size === 'large') {
      localStorage.setItem(key, size);
      if (typeof fidsDeviceMark === 'function') fidsDeviceMark(key);
    } else {
      localStorage.removeItem(key);
      if (typeof fidsDeviceUnmark === 'function') fidsDeviceUnmark(key);
    }
  } catch (e) { return false; }
  return true;
}

function _cuLightSize(size) {
  ['Small','Medium','Large'].forEach(function(name) {
    var el = document.getElementById('cuSize' + name);
    if (el) el.classList.toggle('active', name.toLowerCase() === size);
  });
}

// v24199 — the bags page keeps the size of its own device (applyAirportConfigToBoard)
function _cuOnBags() {
  try { return !!(document.body && document.body.dataset && document.body.dataset.page === 'bids'); } catch (e) { return false; }
}

// v24199 — the size the board shows for these prefs: this device, else the
// airport config, else the start size of the airport (_fidsRowSize in fids-core).
function _cuShownSize(prefs) {
  try {
    if (typeof _fidsRowSize === 'function') {
      var code = (typeof _acCurrentCode === 'function') ? _acCurrentCode() : '';
      var cloud = (!_cuOnBags() && typeof getAirportConfig === 'function') ? getAirportConfig(code) : null;
      var _sz = _fidsRowSize(code, prefs, cloud);
      // v24200 (review) — a bag screen whose copy names no size: the size kept for it
      var _own = prefs && prefs.logoSize;
      if (_cuOnBags() && !(_own === 'small' || _own === 'medium' || _own === 'large') && typeof fidsBagRowSize === 'function') {
        _sz = fidsBagRowSize(code) || _sz;
      }
      return _sz;
    }
  } catch (e) {}
  var s = prefs && prefs.logoSize;
  return (s === 'small' || s === 'medium' || s === 'large') ? s : 'small';
}

function _applyLogoSize(size) {
  // ONE SOURCE OF TRUTH for the tier heights: the CSS, keyed on
  // body[data-fids-logo-size]. flight-display.css pins the board at 36/42/48 (v24186) and
  // baggage-display.css pins the bags screen at 68/98/132, each with height,
  // min-height and max-height locked !important — a set height no matter what.
  //
  // This function used to ALSO write --fids-logo-size/--fids-row-h on :root,
  // with a different set of numbers (44/52/60). Those never took effect,
  // because the CSS declares the same variables on `body` with !important and
  // a body declaration out-ranks an inherited :root one — so the pills read as
  // dead controls while a stale second set of numbers sat in the DOM looking
  // authoritative. Clear them and let the tier own the geometry.
  try {
    document.documentElement.style.removeProperty('--fids-logo-size');
    document.documentElement.style.removeProperty('--fids-row-h');
  } catch (e) {}
  var _prevSize = document.body.dataset.fidsLogoSize || '';
  document.body.dataset.fidsLogoSize = size || 'small';
  // v24186 — a CHANGE of tier rebuilds the rows. The text, the wordmarks and the
  // airline column now grow with the tier, and the fitters that already ran only
  // ever shrink from what they found (and keep it), so the board starts again
  // from the new tier: the columns first (the stretch reads the tier), then the
  // rows. The same tier again does nothing.
  if (_prevSize !== document.body.dataset.fidsLogoSize) {
    try {
      if (typeof _fidsDestColumn === 'function') _fidsDestColumn();
      if (typeof _lastTbodyHtml !== 'undefined') _lastTbodyHtml = '';
      if (typeof render === 'function') render();
    } catch (e2) {}
  }
}

// Hook into the existing _cuReadForm/Paint flow
var _origReadForm = (typeof _cuReadForm === 'function') ? _cuReadForm : null;
var _origPaintForm = (typeof _cuPaintForm === 'function') ? _cuPaintForm : null;
if (_origReadForm) {
  _cuReadForm = function() {
    var p = _origReadForm.apply(this, arguments);
    var sz = _cuFormSize();
    if (sz) p.logoSize = sz; else delete p.logoSize;
    return p;
  };
}
if (_origPaintForm) {
  _cuPaintForm = function(prefs) {
    _origPaintForm.apply(this, arguments);
    // v24199 — the form keeps only a size picked on THIS device, so saving
    // another look never sends the size of the airport back as a new pick, and
    // the pills light the size the board shows (this device, else the airport).
    // Painting no longer sets the board: a device copy with no size used to put
    // it on Small here, whatever the airport had picked. The board applies its
    // own size (applyAirportConfigToBoard); a click applies at once (cuSetSize).
    var s = prefs && prefs.logoSize;
    _cuCurrentSize = (s === 'small' || s === 'medium' || s === 'large') ? s : '';
    _cuSizeClicked = false;
    _cuLightSize(_cuShownSize(prefs));
  };
}

// v24199 — the size a save of the form carries: only the pick of THIS device,
// the click being saved or a pick still in the device copy. The board deletes
// the device copy of the size once the airport has a newer save, and a panel
// left open must not save that older pick again with the next change of
// another look.
function _cuFormSize() {
  if (!_cuCurrentSize) return '';
  if (_cuSizeClicked) return _cuCurrentSize;
  var saved = {};
  try { saved = _cuLoad() || {}; } catch (e) {}
  return saved.logoSize === _cuCurrentSize ? _cuCurrentSize : '';
}

// v24199 — the size at page load is applied by the board itself
// (applyAirportConfigToBoard in fids-core, at boot and whenever the airport
// config arrives or changes). The pass that sat here read this device only,
// 600 ms in, for the airport the picker named before the boot had set it, and
// put the board on Small when that copy had no size.


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   NEW UNIFIED THEME / CUSTOM COLORS / PRESETS — Customize tab
   Theme dropdown is the SINGLE entry point. "Custom" reveals the color
   editor inline. Saved presets show as <optgroup> options in the same
   dropdown — no separate list.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

var _cuActivePresetId = null;

function _cuPresetsAll() {
  try {
    var raw = localStorage.getItem('fids_presets');
    return raw ? JSON.parse(raw) : [];
  } catch(e) { return []; }
}
function _cuPresetsSave(list, change) {
  try { localStorage.setItem('fids_presets', JSON.stringify(list)); } catch(e){}
  _cuPresetsPush(change);   // v24200 — the change only, see _cuPresetsPush
}

/* ── v23488 — THE PRESET LIBRARY IS AIRPORT-WIDE, NOT BROWSER-WIDE ──────────
 The requirement: everything should save globally,
   and the tell that made it diagnosable — a save did visibly change the
   look on the stream, so the path works up to a certain point.

   That reading is correct, and it is the shape of the bug. v23214 made the ACTIVE
   look sync: _cuCloudPush sends customColors to the airport config, every screen
   picks it up, the stream changes. But the LIBRARY of saved palettes was only
   ever localStorage — it is not in the worker's field whitelist, so it could not
   be stored server-side even in principle. Save on the laptop, open the console
   on another machine, and the look is right while the shelf of presets is empty.

   Merge, never replace. A device that has been offline holding three presets the
   cloud has not seen must CONTRIBUTE them, not be wiped by a cloud copy that
   predates them — losing a palette that took work is worse than a stale one.
   Union by id; where both sides hold the same id, the newer savedAt wins.        */
function _cuPresetsMerge(local, cloud) {
  var byId = {}, out = [], i, p;
  for (i = 0; i < (local || []).length; i++) { p = local[i]; if (p && p.id) byId[p.id] = p; }
  for (i = 0; i < (cloud || []).length; i++) {
    p = cloud[i];
    if (!p || !p.id) continue;
    var cur = byId[p.id];
    if (!cur) { byId[p.id] = p; continue; }
    if (+(p.savedAt || 0) > +(cur.savedAt || 0)) byId[p.id] = p;   // newer wins
  }
  for (var k in byId) { if (Object.prototype.hasOwnProperty.call(byId, k)) out.push(byId[k]); }
  return out;
}

var _cuPresetPushTimer = null;
var _cuPresetQueue = [];
// v24200 — THE LIBRARY OF THIS BROWSER IS NOT PUBLISHED, ONLY THE CHANGE.
// The push sent the whole local library: the cloud copy merged with whatever
// this browser kept, so a palette saved here while nobody was signed in went
// to the airport with the next signed-in save of any palette. The push now
// reads the airport library and applies to it only what was saved or deleted
// here since the last push: a change is upsert (a palette) or remove (an id).
function _cuPresetsApply(base, queue) {
  var out = (base || []).filter(function (p) { return p && p.id; });
  (queue || []).forEach(function (c) {
    if (!c) return;
    if (c.remove) out = out.filter(function (p) { return p.id !== c.remove; });
    if (c.upsert && c.upsert.id) {
      var at = -1;
      for (var i = 0; i < out.length; i++) if (out[i].id === c.upsert.id) at = i;
      if (at >= 0) out[at] = c.upsert; else out.push(c.upsert);
    }
  });
  return out;
}
function _cuPresetsPush(change) {
  try {
    if (!_acGetToken()) return;                 // signed out: nothing leaves this browser
    // v24200 — the airport library is saved by an admin (the worker refuses
    // any other role): an operator palette stays in this browser.
    // v24227 — or by a manager (operator) of this airport.
    if (!change || !(change.upsert || change.remove)) return;
    var code = _acCurrentCode(); if (!code) return;
    if (typeof fidsSignedInRole === 'function' && fidsSignedInRole() !== 'admin' &&
        !(fidsSignedInRole() === 'operator' && typeof fidsCanChangeAirport === 'function' && fidsCanChangeAirport(code))) return;
    _cuPresetQueue.push(change);
    if (_cuPresetPushTimer) clearTimeout(_cuPresetPushTimer);
    _cuPresetPushTimer = setTimeout(function () {
      _cuPresetPushTimer = null;
      var queue = _cuPresetQueue.splice(0);
      var url = _AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code);
      fetch(url, { cache: 'no-cache' })
        .then(function (res) {
          if (res && res.status === 404) return null;   // no airport config yet: an empty library
          if (!res || !res.ok) throw new Error('read HTTP ' + (res && res.status));
          return res.json();
        })
        .then(function (cfg) {
          var next = _cuPresetsApply(cfg && Array.isArray(cfg.presets) ? cfg.presets : [], queue);
          return _acFetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ presets: next })
          });
        })
        .then(function (res) {
          try { console.log('[FIDS Presets] cloud save ' + (res && res.ok ? 'ok' : 'FAILED') + ' for ' + code); } catch (e) {}
        })
        .catch(function (e) {
          _cuPresetQueue = queue.concat(_cuPresetQueue);   // kept for the next save
          try { console.warn('[FIDS Presets] cloud save failed:', e && e.message); } catch (e2) {}
        });
    }, 900);
  } catch (e) {}
}

function _cuPresetsPull() {
  try {
    var code = _acCurrentCode(); if (!code) return;
    // Public endpoint: reading the library does not need admin, so a screen or a
    // signed-out console still shows the airport's palettes.
    fetch(_AC_WORKER_URL + '/api/airport-config/' + encodeURIComponent(code), { cache: 'no-cache' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (cfg) {
        if (!cfg || !Array.isArray(cfg.presets) || !cfg.presets.length) return;
        var local = _cuPresetsAll();
        var merged = _cuPresetsMerge(local, cfg.presets);
        // v23776 — the early return skipped the RENDER as well, so a browser
        // that already held the palettes could still show an empty list if
        // nothing had drawn it yet. Only the write is conditional now.
        if (merged.length !== local.length) {
          try { localStorage.setItem('fids_presets', JSON.stringify(merged)); } catch (e) {}
        }
        try { _cuRenderPresetGroup(); } catch (e) {}
        try { if (typeof smRenderPresets === 'function') smRenderPresets(); } catch (e) {}
        try { console.log('[FIDS Presets] merged ' + (merged.length - local.length) + ' from the cloud'); } catch (e) {}
      })
      .catch(function () {});
  } catch (e) {}
}

// Pull the library when the Customize tab opens — same hook the Media tab uses.
(function () {
  var _origSw = window.smSwitchTab;
  window.smSwitchTab = function (tabId) {
    if (typeof _origSw === 'function') _origSw.apply(this, arguments);
    if (tabId === 'customize') { try { _cuPresetsPull(); } catch (e) {} }
  };
  // v23776 — and once on load. The tab hook only fires if somebody opens
  // Customize; the sidebar swatches are on screen before that, and a screen
  // that never opens the panel still deserves its airport's palettes.
  function _cuPullOnce() { try { _cuPresetsPull(); } catch (e) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _cuPullOnce);
  else setTimeout(_cuPullOnce, 0);
  // The picker can change airport after load, and the library is per airport.
  try {
    window.addEventListener('fids-airport-config-ready', _cuPullOnce);
    var _apSel = document.getElementById('apSel');
    if (_apSel) _apSel.addEventListener('change', function () { setTimeout(_cuPullOnce, 50); });
  } catch (e) {}
})();

function _cuRenderPresetGroup() {
  var grp = document.getElementById('cuPresetGroup');
  if (!grp) return;
  var list = _cuPresetsAll();
  grp.innerHTML = '';
  if (!list.length) { grp.style.display = 'none'; return; }
  grp.style.display = '';
  list.forEach(function(p) {
    var opt = document.createElement('option');
    opt.value = 'preset:' + p.id;
    opt.textContent = p.name;
    grp.appendChild(opt);
  });
}

function cuThemeChanged() {
  var sel = document.getElementById('cuThemeSelect');
  if (!sel) return;
  var v = sel.value;
  _cuThemeExplicitDefault = (v === '');
  var colorsWrap = document.getElementById('cuColorsWrap');
  var deleteBtn = document.getElementById('cuDeletePresetBtn');

  if (v === 'custom') {
    // Reveal color editor for a brand-new custom theme. The editor is now on
    // screen, so its values ARE the operator's starting palette — mark it
    // painted so _cuReadForm is allowed to read them.
    _cuActivePresetId = null;
    try {
      ['cuColHdr','cuColHdrText','cuColBg','cuColRowOdd','cuColRowEven','cuColText'].forEach(function (id) {
        var el = document.getElementById(id); if (el) el.dataset.painted = '1';
      });
    } catch (e) {}
    if (colorsWrap) colorsWrap.style.display = '';
    if (deleteBtn) deleteBtn.style.display = 'none';
    var nameEl = document.getElementById('cuPresetName');
    if (nameEl) nameEl.value = '';
  } else if (v && v.indexOf('preset:') === 0) {
    // Activate a saved preset and reveal editor with its values
    var id = v.substring(7);
    _cuActivePresetId = id;
    var p = _cuPresetsAll().filter(function(x) { return x.id === id; })[0];
    if (p) {
      if (colorsWrap) colorsWrap.style.display = '';
      if (deleteBtn) deleteBtn.style.display = '';
      _cuLoadPresetIntoEditor(p);
      _cuApplyCustomColors(p.colors);
    }
  } else {
    // Built-in theme picked — hide color editor
    _cuActivePresetId = null;
    if (colorsWrap) colorsWrap.style.display = 'none';
    if (deleteBtn) deleteBtn.style.display = 'none';
    _cuClearCustomColors();
  }
  cuApplyAndSave();
}

// v24226 — the Accent swatch is gone (no board shows the accent, apart from
// faint banner chevrons on a gate or baggage screen 641 to 700 px wide). The accent
// of the palette loaded last is held here and saved again unchanged, so a
// stored palette keeps its accent; a new palette gets the swatch's old
// starting value.
var _cuEditorAccent = '';
function _cuLoadPresetIntoEditor(p) {
  var c = (p && p.colors) || {};
  _cuEditorAccent = c.accent || '';
  var pairs = [
    ['cuColHdr','cuColHdrHex', c.hdr || '#27272a'],
    ['cuColHdrText','cuColHdrTextHex', c.hdrText || '#ffffff'],
    ['cuColBg','cuColBgHex', c.bg || '#0c0c0e'],
    ['cuColRowOdd','cuColRowOddHex', c.rowOdd || '#ffffff'],
    ['cuColRowEven','cuColRowEvenHex', c.rowEven || '#f4f4f5'],
    ['cuColText','cuColTextHex', c.text || '#18181b']
  ];
  pairs.forEach(function(pp) {
    var c1 = document.getElementById(pp[0]); if (c1) c1.value = pp[2];
    var c2 = document.getElementById(pp[1]); if (c2) c2.value = pp[2];
  });
  var nameEl = document.getElementById('cuPresetName');
  if (nameEl) nameEl.value = p.name || '';
  // v23220 — audit the loaded palette immediately, not only on first edit.
  try { _cuContrastAudit(_cuReadColorsFromEditor()); } catch (e) {}
}

function _cuReadColorsFromEditor() {
  function v(id, fb) { var e = document.getElementById(id); return (e && e.value) ? e.value : fb; }
  return {
    accent:  _cuEditorAccent || '#eab308',
    hdr:     v('cuColHdr',     '#27272a'),
    hdrText: v('cuColHdrText', '#ffffff'),
    bg:      v('cuColBg',      '#0c0c0e'),
    rowOdd:  v('cuColRowOdd',  '#ffffff'),
    rowEven: v('cuColRowEven', '#f4f4f5'),
    text:    v('cuColText',    '#18181b')
  };
}

function cuColorChanged(srcId, dstId) {
  var src = document.getElementById(srcId);
  var dst = document.getElementById(dstId);
  if (src && dst) dst.value = src.value;
  _cuApplyCustomColors(_cuReadColorsFromEditor());
  cuApplyAndSave();
}

// Same legibility floor the board uses (fids-core _fidsInk). Declared through
// window so the live preview in this panel and the persisted paint in
// fids-core can never disagree about what is readable; the identity fallback
// keeps the preview working if the panel loads before the board script.
function _cuInk(fg, bg) {
  try { return (window._fidsInk ? window._fidsInk(fg, bg) : fg); } catch (e) { return fg; }
}

// v24186 — STATE ROWS ARE EXEMPT in the menu too, as in the saved palette path
// (fids-core.js, _nsF and _nsB): a Delayed, Final call, Cancelled, Diverted,
// Departed, Arrived or Gate closed row keeps the colours of its state and never
// takes the custom row text. Without it the live preview and a replayed preset
// painted the yellow Delayed row white (YUL). Inside :where(), so the preview
// keeps its specificity, and with it Early stays green. The class lists are the
// same as fids-core.js uses (tests/delayed-ink-menu-palette.test.js).
var _cuNsF = ':where(:not(.row-delayed):not(.row-cancelled):not(.row-diverted):not(.row-final):not(.row-departed):not(.row-arrived):not(.row-gate-closed))';
var _cuNsB = ':where(:not(.bidsv2-row-delayed):not(.bidsv2-row-cancelled):not(.bidsv2-row-diverted))';
function _cuApplyCustomColors(c) {
  if (!c) return;
  document.body.dataset.fidsTheme = 'custom';
  // Map editor labels to the CSS variable names the board actually consumes.
  // Header BG → banner-bg, Header Text → banner-text, Accent → banner-accent
  // Board BG → bg, Row Text → text, Row Even → stripe, Row Odd → row-odd.
  // Apply on body inline style so theme rules can't outweigh us.
  var st = document.body.style;
  st.setProperty('--fids-banner-bg',     c.hdr,     'important');
  st.setProperty('--fids-banner-text',   c.hdrText, 'important');
  st.setProperty('--fids-banner-accent', c.accent,  'important');
  st.setProperty('--fids-bg',            c.bg,      'important');
  st.setProperty('--fids-text',          _cuInk(c.text, c.bg || '#0c0c0e'), 'important');
  st.setProperty('--fids-stripe',        c.rowEven, 'important');
  st.setProperty('--fids-row-odd',       c.rowOdd,  'important');
  st.setProperty('--fids-divider',       c.accent,  'important');

  // Live preview for row odd/even colors. The CSS has many built-in theme
  // rules with !important, so a custom-specific rule block keeps the color
  // picker from being eaten by older theme selectors.
  var old = document.getElementById('_fidsCustomizeLiveRules');
  if (old) old.remove();
  var css = document.createElement('style');
  css.id = '_fidsCustomizeLiveRules';
  // Odd and even rows are different grounds — one shared `td { color }` rule
  // is only ever right for one of them, which is how a white Row Text next to
  // a white Row Odd produced an invisible board. Ink each ground separately
  // and floor it.
  var _bg = c.bg || '#0c0c0e', _od = c.rowOdd || c.bg || '#ffffff', _ev = c.rowEven || c.bg || '#f4f4f5';
  var _hd = c.hdr || '#27272a', _tx = c.text || '#18181b';
  var _kOdd = _cuInk(_tx, _od), _kEven = _cuInk(_tx, _ev), _kBg = _cuInk(_tx, _bg);
  css.textContent =
    'body[data-fids-theme="custom"] #fidsBoard, body[data-fids-theme="custom"] #fidsTable { background:' + _bg + ' !important; }' +
    'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(odd), body[data-fids-theme="custom"] .ac-bag-row:nth-child(odd), body[data-fids-theme="custom"] .flight-card { background:' + _od + ' !important; }' +
    'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(even), body[data-fids-theme="custom"] .ac-bag-row:nth-child(even) { background:' + _ev + ' !important; }' +
    'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(odd) td, body[data-fids-theme="custom"] .ac-bag-row:nth-child(odd), body[data-fids-theme="custom"] .flight-card .card-time, body[data-fids-theme="custom"] .flight-card .card-city { color:' + _kOdd + ' !important; }' +
    'body[data-fids-theme="custom"] #fidsTable tbody tr' + _cuNsF + ':nth-child(even) td, body[data-fids-theme="custom"] .ac-bag-row:nth-child(even) { color:' + _kEven + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-screen { background:' + _bg + ' !important; color:' + _kBg + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-banner { background:' + _hd + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-airport-name, body[data-fids-theme="custom"] .bidsv2-footer-date { color:' + _cuInk(c.hdrText || '#ffffff', _hd) + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-logo { color:' + _cuInk(c.accent || '#eab308', _hd) + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) { background:' + _od + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ' { background:' + _ev + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-flight-num, body[data-fids-theme="custom"] .bidsv2-col-from, body[data-fids-theme="custom"] .bidsv2-col-time, body[data-fids-theme="custom"] .bidsv2-col-status, body[data-fids-theme="custom"] .bidsv2-airline-name { color:' + _kEven + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-flight-num, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-col-from, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-col-time, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-col-status, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-airline-name { color:' + _kOdd + ' !important; }' +
    // v23220 — Arrived/Early stay SEMANTIC GREEN in the live preview too
    // (same rule the board applies in fids-core): a red accent must never
    // make Arrived read as a cancellation. Bright or deep green per ground,
    // emitted last so source order beats the generic column-ink tie.
    'body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ' .bidsv2-status-arrived, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ' .bidsv2-status-early { color:' + _cuGreen(_ev) + ' !important; }' +
    'body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-status-arrived, body[data-fids-theme="custom"] .bidsv2-flight-row' + _cuNsB + ':nth-child(odd) .bidsv2-status-early { color:' + _cuGreen(_od) + ' !important; }';
  document.head.appendChild(css);
  try { _cuContrastAudit(c); } catch (e) {}
}

// v23220 — semantic status green picked per ground, same pair fids-core uses
// (#34d399 bright for dark rows / #0E7A3C deep for light rows).
function _cuGreen(ground) {
  try {
    var K = window._fidsContrast;
    if (K && K('#34d399', ground) !== null) {
      return (K('#34d399', ground) >= K('#0E7A3C', ground)) ? '#34d399' : '#0E7A3C';
    }
  } catch (e) {}
  return '#34d399';
}

// v23220 — LIVE LEGIBILITY AUDIT (the UXmatters colour-theory article
// asked implemented, then approved for the menu). The board has always run
// picked colours through the 3:1 legibility floor and silently substituted
// black/white where a pair failed — which read as the picked colour being
// silently ignored.
// This makes the floor visible at pick time: every text/ground pair the
// board actually paints is measured with the same _fidsContrast, and any
// pair below the floor gets a warning naming the substitution before it
// happens on the glass.
function _cuContrastAudit(c) {
  var wrap = document.getElementById('cuColorsWrap');
  if (!wrap || !c) return;
  var box = document.getElementById('cuContrastAudit');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cuContrastAudit';
    box.style.cssText = 'margin-top:10px;padding:8px 10px;border-radius:8px;font-size:12px;line-height:1.5;background:rgba(127,127,127,0.14);';
    wrap.appendChild(box);
  }
  var K = function (fg, bg) { try { return window._fidsContrast ? window._fidsContrast(fg, bg) : null; } catch (e) { return null; } };
  var pairs = [
    ['Row Text', c.text, 'Odd Rows', c.rowOdd],
    ['Row Text', c.text, 'Even Rows', c.rowEven],
    ['Row Text', c.text, 'Board BG', c.bg],
    ['Header Text', c.hdrText, 'Header BG', c.hdr]
  ];
  var bad = [];
  pairs.forEach(function (p) {
    if (!p[1] || !p[3]) return;
    var k = K(p[1], p[3]);
    if (k !== null && k < 3) {
      var sub = '';
      try { sub = window._fidsInk ? window._fidsInk(p[1], p[3]) : ''; } catch (e) {}
      var subName = (sub === '#ffffff') ? 'white' : (sub === '#111111') ? 'black' : 'a legible ink';
      bad.push('⚠ ' + p[0] + ' on ' + p[2] + ' — ' + (Math.round(k * 10) / 10)
        + ':1 is below the 3:1 floor; the board paints ' + subName + ' there instead.');
    }
  });
  box.innerHTML = bad.length
    ? bad.map(function (l) { return '<div style="margin:2px 0;">' + l + '</div>'; }).join('')
    : '<div style="opacity:.75;">✓ All colour pairs clear the legibility floor.</div>';
}

function _cuClearCustomColors() {
  var st = document.body.style;
  ['--fids-banner-bg','--fids-banner-text','--fids-banner-accent',
   '--fids-bg','--fids-text','--fids-stripe','--fids-divider','--fids-row-odd']
    .forEach(function(k) { st.removeProperty(k); });
  var live = document.getElementById('_fidsCustomizeLiveRules');
  if (live) live.remove();
}


function cuSavePreset() {
  if (!_acGetToken()) return;   // v24200 — staff only
  var nameEl = document.getElementById('cuPresetName');
  var name = (nameEl && nameEl.value.trim()) || ('Custom ' + new Date().toLocaleDateString());
  var colors = _cuReadColorsFromEditor();
  var list = _cuPresetsAll();
  var id;
  if (_cuActivePresetId) {
    id = _cuActivePresetId;
    list = list.map(function(p) {
      // v23488 — stamped, so the airport-wide merge can tell which copy of a
      // preset is the newer one when two devices have both touched it.
      return p.id === id ? { id: id, name: name, colors: colors, savedAt: Date.now() } : p;
    });
  } else {
    id = 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2,6);
    list.push({ id: id, name: name, colors: colors, savedAt: Date.now() });
    _cuActivePresetId = id;
  }
  _cuPresetsSave(list, { upsert: list.filter(function (p) { return p && p.id === id; })[0] || null });
  _cuRenderPresetGroup();
  // Re-select the saved preset in the dropdown
  var sel = document.getElementById('cuThemeSelect');
  if (sel) sel.value = 'preset:' + id;
  var deleteBtn = document.getElementById('cuDeletePresetBtn');
  if (deleteBtn) deleteBtn.style.display = '';
  cuApplyAndSave();
}

function cuDeleteActivePreset() {
  if (!_cuActivePresetId || !_acGetToken()) return;
  if (!confirm('Delete this preset?')) return;
  var list = _cuPresetsAll().filter(function(p) { return p.id !== _cuActivePresetId; });
  _cuPresetsSave(list, { remove: _cuActivePresetId });
  _cuActivePresetId = null;
  _cuRenderPresetGroup();
  var sel = document.getElementById('cuThemeSelect');
  if (sel) sel.value = '';
  var colorsWrap = document.getElementById('cuColorsWrap');
  if (colorsWrap) colorsWrap.style.display = 'none';
  var deleteBtn = document.getElementById('cuDeletePresetBtn');
  if (deleteBtn) deleteBtn.style.display = 'none';
  _cuClearCustomColors();
  cuApplyAndSave();
}

// When Customize tab opens, render preset group + restore last theme value
(function _cuInitTheme() {
  var prevSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tab) {
    if (typeof prevSwitch === 'function') prevSwitch(tab);
    if (tab === 'customize') {
      try {
        _cuRenderPresetGroup();
        // Restore selection from saved local prefs
        var code = (typeof _acCurrentCode === 'function') ? _acCurrentCode() : 'YQM';
        var raw = localStorage.getItem('fids_customize_' + code);
        var prefs = raw ? JSON.parse(raw) : {};
        var sel = document.getElementById('cuThemeSelect');
        if (sel) {
          // Same guard as _cuPaintForm: only honor themePresetId while the
          // saved theme is 'custom'. A stale id next to a built-in theme
          // used to force the select back to the preset, silently undoing a
          // Teal / Teal Deep pick. v24199 — painting back is not a save
          // (_cuRestoreOnly).
          if (prefs.theme === 'custom' && prefs.themePresetId) {
            sel.value = 'preset:' + prefs.themePresetId;
            _cuRestoreOnly(cuThemeChanged);
          } else if (prefs.theme) {
            sel.value = prefs.theme;
            _cuRestoreOnly(cuThemeChanged);
          }
        }
        if (typeof cuRenderGidsBlocks === 'function') cuRenderGidsBlocks();
        if (typeof cuRenderTicker === 'function') cuRenderTicker();
        if (typeof lmRenderList === 'function') lmRenderList();
        if (typeof luRender === 'function') luRender();
        if (typeof mbRender === 'function') mbRender();
        if (window.EditorRoles && typeof window.EditorRoles.apply === 'function') window.EditorRoles.apply();
        // (cuVideoStatus updater removed in v113 — widget gone)
      } catch (e) {}
    }
  };
})();

// ─── GIDS GATE BLOCKS UI (decoration layer for the gate screen) ───────────
// Thin UI over window.GIDSBlocks. Toggles/reorders the aircraft, ad, and
// map columns and asks the engine to rebuild. Fully self-contained and
// fails silently if the blocks module isn't present.
(function _cuGidsBlocksUI() {
  var LABELS = { aircraft: 'Aircraft info', media: 'Advertisement', map: 'Map & weather' };

  function _gateRebuild() {
    try { if (typeof requestGateRebuild === 'function') requestGateRebuild(); } catch (e) {}
  }

  window.cuRenderGidsBlocks = function () {
    var host = document.getElementById('cuGidsBlocks');
    if (!host || !window.GIDSBlocks) return;
    var cfg = window.GIDSBlocks.get();
    // v24231 — a paired TV with its own blocks on its line in the Screens
    // list: they are shown, and changed there (the tick boxes here wait)
    var listed = typeof window.GIDSBlocks.fromScreen === 'function' && window.GIDSBlocks.fromScreen();
    var html = listed
      ? '<div style="font-size:12px;color:#9ca3af;margin-bottom:6px;">This TV is in the Screens list: its gate blocks are set on its line there.</div>'
      : '';
    cfg.order.forEach(function (name, i) {
      var on = !!cfg.enabled[name];
      html +=
        '<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;margin-bottom:6px;' +
          'background:var(--console-surface,#1f2430);border:1px solid var(--console-border,#374151);border-radius:6px;">' +
          '<label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;font-size:13px;">' +
            '<input type="checkbox" ' + (on ? 'checked' : '') + (listed ? ' disabled' : '') +
              ' style="width:16px;height:16px;cursor:pointer;"' +
              ' onchange="cuToggleGidsBlock(\'' + name + '\')">' +
            '<span>' + (LABELS[name] || name) + '</span>' +
          '</label>' +
          '<button class="sm-pill" title="Move up" ' + (i === 0 ? 'disabled' : '') +
            ' onclick="cuMoveGidsBlock(\'' + name + '\',-1)" style="padding:2px 8px;">▲</button>' +
          '<button class="sm-pill" title="Move down" ' + (i === cfg.order.length - 1 ? 'disabled' : '') +
            ' onclick="cuMoveGidsBlock(\'' + name + '\',1)" style="padding:2px 8px;">▼</button>' +
        '</div>';
    });
    host.innerHTML = html;
  };

  window.cuToggleGidsBlock = function (name) {
    if (!window.GIDSBlocks) return;
    if (typeof window.GIDSBlocks.fromScreen === 'function' && window.GIDSBlocks.fromScreen()) return;
    var cfg = window.GIDSBlocks.get();
    cfg.enabled[name] = !cfg.enabled[name];
    window.GIDSBlocks.set(cfg);
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };

  window.cuMoveGidsBlock = function (name, dir) {
    if (!window.GIDSBlocks) return;
    var cfg = window.GIDSBlocks.get();
    var i = cfg.order.indexOf(name);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= cfg.order.length) return;
    var tmp = cfg.order[i];
    cfg.order[i] = cfg.order[j];
    cfg.order[j] = tmp;
    window.GIDSBlocks.set(cfg);
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };

  window.cuResetGidsBlocks = function () {
    if (!window.GIDSBlocks) return;
    window.GIDSBlocks.reset();
    window.cuRenderGidsBlocks();
    _gateRebuild();
  };
})();

// ─── TICKER MESSAGE UI (decoration layer, this screen only) ───────────────
// Thin UI over window.UIOptions.ticker. Edits the scrolling bar text from
// the Console. Empty = the engine's default multilingual safety messages.
// v24200 — the text is kept in this browser (fids_ticker_custom), so it shows
// on this screen only, and on a signed-out screen only when staff saved it.
(function _cuTickerUI() {
  function _ui() { return window.UIOptions && window.UIOptions.ticker; }

  window.cuRenderTicker = function () {
    var ta = document.getElementById('cuTickerText');
    var t = _ui();
    if (ta && t) ta.value = t.get() || '';
  };

  window.cuSaveTicker = function () {
    var ta = document.getElementById('cuTickerText');
    var t = _ui();
    if (ta && t) t.set(ta.value);
  };

  window.cuResetTicker = function () {
    var ta = document.getElementById('cuTickerText');
    var t = _ui();
    if (t) t.reset();
    if (ta) ta.value = '';
  };
})();

// ─── MIDDLE-SCREEN MEDIA UI (decoration layer, admin) ─────────────────────
// Thin UI over window.LocalMedia — paste YouTube / video / image URLs that
// the existing gate player picks up via the wrapped FIDS_MEDIA seam.
(function _lmUI() {
  function _flash(msg, bad) {
    var f = document.getElementById('lmFlash');
    if (!f) return;
    f.textContent = msg || '';
    f.style.color = bad ? '#f87171' : '#4ade80';
    if (msg) setTimeout(function () { if (f.textContent === msg) f.textContent = ''; }, 3000);
  }

  window.lmRenderList = function () {
    var host = document.getElementById('lmList');
    if (!host || !window.LocalMedia) return;
    var items = window.LocalMedia.list();
    if (!items.length) {
      host.innerHTML = '<div style="font-size:11px;color:#6b7280;font-style:italic;">No middle-screen media yet.</div>';
      return;
    }
    host.innerHTML = items.map(function (r) {
      var kind = (window.LocalMedia.parseUrl(r.url) || {});
      var tag = kind.source === 'youtube' ? (kind.ytType === 'playlist' ? 'YouTube playlist' : 'YouTube') : (kind.type === 'image' ? 'Image' : 'Video');
      var name = (r.label || r.url).replace(/</g, '&lt;');
      return '<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;margin-bottom:6px;' +
        'background:var(--console-surface,#1f2430);border:1px solid var(--console-border,#374151);border-radius:6px;">' +
        '<div style="flex:1;min-width:0;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
        name + ' <span style="color:#9ca3af;font-size:10px;">· ' + tag + ' · ' + (r.airline || 'ALL') + (r.loop ? ' · loop' : '') + '</span></div>' +
        '<button class="sm-pill" style="padding:2px 8px;" onclick="lmAdjust(\'' + r.id + '\')">Adjust</button>' +
        '<button class="sm-pill" style="padding:2px 8px;" onclick="lmRemove(\'' + r.id + '\')">Remove</button>' +
        '</div>';
    }).join('');
  };

  window.lmAdjust = function (id) {
    if (window.MediaAdjust && window.MediaAdjust.open) window.MediaAdjust.open(id);
    else alert('Adjust panel not loaded.');
  };

  window.lmAdd = function () {
    if (!window.LocalMedia) return;
    var url = (document.getElementById('lmUrl') || {}).value || '';
    var label = (document.getElementById('lmLabel') || {}).value || '';
    var airline = (document.getElementById('lmAirline') || {}).value || 'ALL';
    var loop = !!(document.getElementById('lmLoop') || {}).checked;
    var res = window.LocalMedia.add(url, { label: label, airline: airline, loop: loop });
    if (!res.ok) { _flash(res.error || 'Could not add', true); return; }
    var u = document.getElementById('lmUrl'); if (u) u.value = '';
    var l = document.getElementById('lmLabel'); if (l) l.value = '';
    _flash('Added.');
    window.lmRenderList();
  };

  window.lmRemove = function (id) {
    if (!window.LocalMedia) return;
    window.LocalMedia.remove(id);
    window.lmRenderList();
  };
})();

// ─── LOGOS UI (no-backend, uses the engine's own override seams) ──────────
// Airport logo  → localStorage 'fids_airport_logo_<IATA>' (engine reads it)
// Airline logo  → localStorage 'fids_airline_override_<AP>_<AL>' = {url}
//                 (engine's getAirlineLogoOverride() reads this FIRST)
(function _luUI() {
  function _ap() {
    try { return (typeof _getCurrentAirportCode === 'function') ? _getCurrentAirportCode() : 'YQM'; }
    catch (e) { return 'YQM'; }
  }
  function _flash(msg, bad) {
    var f = document.getElementById('luFlash');
    if (!f) return;
    f.textContent = msg || '';
    f.style.color = bad ? '#f87171' : '#4ade80';
    if (msg) setTimeout(function () { if (f.textContent === msg) f.textContent = ''; }, 3000);
  }
  function _rebuild() {
    try { if (typeof requestGateRebuild === 'function') requestGateRebuild(); } catch (e) {}
  }

  window.luSaveAirport = function () {
    var v = (document.getElementById('luAirportLogo') || {}).value || '';
    try { if (typeof menuSetAirportLogo === 'function') menuSetAirportLogo(v); } catch (e) {}
    _flash(v.trim() ? 'Airport logo saved.' : 'Airport logo cleared.');
    _rebuild();
  };
  window.luClearAirport = function () {
    var i = document.getElementById('luAirportLogo'); if (i) i.value = '';
    try { if (typeof menuSetAirportLogo === 'function') menuSetAirportLogo(''); } catch (e) {}
    _flash('Airport logo cleared.');
    _rebuild();
  };

  window.luAddAirline = function () {
    if (!_acCanEdit()) return;   // v24200 — editors only
    var al = ((document.getElementById('luAlCode') || {}).value || '').trim().toUpperCase();
    var url = ((document.getElementById('luAlUrl') || {}).value || '').trim();
    if (!al || !url) { _flash('Enter an airline code and a URL.', true); return; }
    try {
      localStorage.setItem('fids_airline_override_' + _ap() + '_' + al, JSON.stringify({ url: url }));
      if (typeof fidsDeviceMark === 'function') fidsDeviceMark('fids_airline_override_' + _ap() + '_' + al);
    } catch (e) { _flash('Could not save (storage).', true); return; }
    var c = document.getElementById('luAlCode'); if (c) c.value = '';
    var u = document.getElementById('luAlUrl'); if (u) u.value = '';
    _flash(al + ' logo override saved.');
    _rebuild();
    window.luRender();
  };

  window.luRemoveAirline = function (al) {
    if (!_acCanEdit()) return;   // v24200 — editors only
    try { localStorage.removeItem('fids_airline_override_' + _ap() + '_' + al); } catch (e) {}
    try { if (typeof fidsDeviceUnmark === 'function') fidsDeviceUnmark('fids_airline_override_' + _ap() + '_' + al); } catch (e) {}
    _rebuild();
    window.luRender();
  };

  window.luRender = function () {
    var apEl = document.getElementById('luAp');
    if (apEl) apEl.textContent = _ap();
    var inp = document.getElementById('luAirportLogo');
    if (inp) { try { inp.value = localStorage.getItem('fids_airport_logo_' + _ap()) || ''; } catch (e) {} }
    var host = document.getElementById('luList');
    if (!host) return;
    var prefix = 'fids_airline_override_' + _ap() + '_';
    var rows = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) {
          var al = k.slice(prefix.length);
          var url = '';
          try { url = (JSON.parse(localStorage.getItem(k)) || {}).url || ''; } catch (e) {}
          rows.push({ al: al, url: url });
        }
      }
    } catch (e) {}
    if (!rows.length) {
      host.innerHTML = '<div style="font-size:11px;color:#6b7280;font-style:italic;">No airline logo overrides for ' + _ap() + '.</div>';
      return;
    }
    host.innerHTML = rows.map(function (r) {
      var safe = (r.url || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;margin-bottom:6px;' +
        'background:var(--console-surface,#1f2430);border:1px solid var(--console-border,#374151);border-radius:6px;">' +
        '<img src="' + safe + '" style="width:34px;height:22px;object-fit:contain;background:#0008;border-radius:3px;flex-shrink:0;" onerror="this.style.opacity=0.25">' +
        '<div style="flex:1;min-width:0;font-size:12px;"><b>' + r.al + '</b> <span style="color:#9ca3af;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;max-width:180px;vertical-align:bottom;">' + safe + '</span></div>' +
        '<button class="sm-pill" style="padding:2px 8px;" onclick="luRemoveAirline(\'' + r.al + '\')">Remove</button>' +
        '</div>';
    }).join('');
  };
})();

// ─── MEDIA SOURCE UI (where logos/wordmarks load from) ────────────────────
(function _mbUI() {
  function _preview() {
    var el = document.getElementById('mbPreview');
    if (!el) return;
    try {
      if (window.MediaBase && !window.MediaBase.get()) { el.textContent = 'Loading from this website (default).'; return; }
      var sample = (window.MediaBase && window.MediaBase.resolve)
        ? window.MediaBase.resolve('air-canada-wordmark-dark.svg') : '';
      el.textContent = sample ? ('Example: a wordmark now loads from  ' + sample) : '';
    } catch (e) { el.textContent = ''; }
  }
  window.mbRender = function () {
    if (!window.MediaBase) return;
    var b = document.getElementById('mbBase'); if (b) b.value = window.MediaBase.get() || '';
    var f = document.getElementById('mbFlat'); if (f) f.checked = !!window.MediaBase.flat();
    _preview();
  };
  window.mbSave = function () {
    if (!window.MediaBase) return;
    window.MediaBase.set((document.getElementById('mbBase') || {}).value || '');
    window.MediaBase.setFlat(!!(document.getElementById('mbFlat') || {}).checked);
    _preview();
  };
  window.mbClear = function () {
    if (!window.MediaBase) return;
    window.MediaBase.set('');
    window.MediaBase.setFlat(false);
    var b = document.getElementById('mbBase'); if (b) b.value = '';
    var f = document.getElementById('mbFlat'); if (f) f.checked = false;
    _preview();
  };
})();

// ── MEDIA ADMIN (LIBRARY + ASSIGNMENTS) ────────────────────────────────
// New unified UI replacing the simple per-airline editor. Two sub-tabs:
//   1. Library — browse, upload, and add YouTube refs to the master pool
//   2. Airlines — pick which library items each airline plays + rotation
// Backed by /api/media-library + /api/media-assignments. Admin-only.
(function _initMediaAdminV2() {
  // Working state — populated when tab opens, mutated as user edits
  var _libCache = null;          // full library doc { items: [...] }
  var _assignWorking = null;     // working copy of assignments doc
  var _libFilter = 'all';        // 'all' | 'video' | 'image'
  var _bulkMode = false;         // v218.99.17 — bulk recategorize mode
  var _bulkSelected = {};        // itemId -> true
  var _currentSubTab = 'library';
  var _currentAirline = null;
  var _pickerSlot = null;        // 'videos' | 'images' — set when picker opens
  var _pickerSelected = {};      // {itemId: true} during picker session
  // v24200 — the Media tab is shown and hidden with the other admin tabs, from
  // the session token role, continuously (_menuSyncAdminTabs, above).

  // Hook into tab switch — load fresh data when Media tab opens
  var _origSwitch = window.smSwitchTab;
  window.smSwitchTab = function(tabId) {
    if (typeof _origSwitch === 'function') _origSwitch(tabId);
    if (tabId === 'media') _onMediaTabOpen();
  };

  // v24223 — changes made to the airline lists and not saved yet. Opening
  // Media again (the menu bar fires this every time its dropdown opens) used
  // to reload the saved lists over them, so picks vanished before Save.
  var _assignDirty = false;
  function _assignTouched() {
    _assignDirty = true;
  }

  async function _onMediaTabOpen() {
    var keep = _assignDirty && _assignWorking && _assignWorking.airlines;
    try {
      _libCache = await window.FIDS_MEDIA.loadLibrary(true);
      if (!keep) {
        var assigns = await window.FIDS_MEDIA.loadAssignments(true);
        _assignWorking = JSON.parse(JSON.stringify(assigns || { airlines: {} }));
        if (!_assignWorking.airlines) _assignWorking.airlines = {};
      }
    } catch (e) {
      console.error('[media v2 open]', e);
      if (!_libCache) _libCache = { items: [] };
      if (!keep) _assignWorking = { airlines: {} };
    }
    _renderLibrary();
    if (keep && _currentAirline && _assignWorking.airlines[_currentAirline]) {
      // the airline being edited stays on screen with its unsaved changes
      var sel0 = document.getElementById('mlAssignAirline');
      if (sel0 && sel0.querySelector('option[value="' + _currentAirline + '"]')) sel0.value = _currentAirline;
      var ed0 = document.getElementById('mlAssignEditor');
      if (ed0) ed0.style.display = '';
      _renderAssignEditor();
      _assignFlash('Not saved yet. Press Save Assignments to keep it.', 'info');
      return;
    }
    // Reset assignments side
    var sel = document.getElementById('mlAssignAirline');
    if (sel) sel.value = '';
    _currentAirline = null;
    _hideAssignEditor();
  }

  // ── HTML escaping helpers ──
  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function _bytesH(b) {
    if (!b) return '';
    if (b < 1024) return b + ' B';
    if (b < 1024*1024) return (b/1024).toFixed(1) + ' KB';
    return (b/1024/1024).toFixed(1) + ' MB';
  }
  function _ytId(input, type) {
    var s = String(input || '').trim();
    if (!s) return '';
    if (type === 'playlist') {
      var m = s.match(/[?&]list=([A-Za-z0-9_-]+)/);
      if (m) return m[1];
      if (/^[A-Za-z0-9_-]{10,}$/.test(s)) return s;
      return '';
    }
    var m1 = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    if (m1) return m1[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    return '';
  }

  // ── SUB-TAB SWITCHING ──
  window.mediaSubSwitch = function(which) {
    _currentSubTab = which;
    var libBtn = document.getElementById('mlSubLibBtn');
    var asBtn = document.getElementById('mlSubAssignBtn');
    var libPnl = document.getElementById('mlSubLib');
    var asPnl = document.getElementById('mlSubAssign');
    if (which === 'library') {
      if (libPnl) libPnl.style.display = '';
      if (asPnl) asPnl.style.display = 'none';
      if (libBtn) { libBtn.style.background = '#3b82f6'; libBtn.style.color = '#fff'; }
      if (asBtn) { asBtn.style.background = '#27272a'; asBtn.style.color = '#9ca3af'; }
    } else {
      if (libPnl) libPnl.style.display = 'none';
      if (asPnl) asPnl.style.display = '';
      if (libBtn) { libBtn.style.background = '#27272a'; libBtn.style.color = '#9ca3af'; }
      if (asBtn) { asBtn.style.background = '#3b82f6'; asBtn.style.color = '#fff'; }
    }
  };

  // ── LIBRARY: render, filter, add, upload, delete ──
  window.mediaLibFilter = function(kind) {
    _libFilter = kind;
    ['mlFilterAll','mlFilterVideo','mlFilterImage'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) {
        el.style.background = '#27272a';
        el.style.color = '#9ca3af';
      }
    });
    var active = { all:'mlFilterAll', video:'mlFilterVideo', image:'mlFilterImage' }[kind];
    var ae = document.getElementById(active);
    if (ae) { ae.style.background = '#3b82f6'; ae.style.color = '#fff'; }
    _renderLibrary();
  };

  function _renderLibrary() {
    var list = document.getElementById('mlLibraryList');
    var count = document.getElementById('mlItemCount');
    if (!list) return;
    var items = (_libCache && _libCache.items) || [];
    var filtered = items.filter(function(it) {
      if (_libFilter === 'all') return true;
      return it.type === _libFilter;
    });
    if (count) count.textContent = filtered.length + ' item' + (filtered.length === 1 ? '' : 's');
    if (filtered.length === 0) {
      list.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:16px;text-align:center;">No items yet. Add a YouTube link or upload a file below.</div>';
      return;
    }
    list.innerHTML = filtered.map(function(it) {
      var thumb;
      if (it.type === 'video') {
        if (it.source === 'youtube' && it.ytType === 'video') {
          thumb = '<div style="width:48px;height:32px;background:#ef4444;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">YT</div>';
        } else if (it.source === 'youtube' && it.ytType === 'playlist') {
          thumb = '<div style="width:48px;height:32px;background:#dc2626;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">PL</div>';
        } else {
          thumb = '<div style="width:48px;height:32px;background:#3b82f6;color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">VID</div>';
        }
      } else {
        thumb = '<img src="' + _esc(it.url || '') + '" style="width:48px;height:32px;object-fit:contain;border-radius:3px;background:#374151;" onerror="this.style.opacity=0.3">';
      }
      var meta = it.source === 'youtube'
        ? (it.ytType === 'playlist' ? 'YouTube Playlist' : 'YouTube Video') + ' · ' + (it.ytId || '').slice(0, 14)
        : (it.source === 'vecteezy' ? 'Vecteezy' : 'Upload') + ' · ' + _bytesH(it.sizeBytes || 0);
      if (it.source === 'vecteezy' && it.attribution && it.attribution.required) meta += ' · credit required';
      var label = it.label || '(no label)';
      var category = it.category || 'ads';
      var catLabels = { 'ads': 'Ads', 'airport-logo': 'Airport Logo', 'airline-logo': 'Airline Logo', 'background': 'Background' };
      var catColors = { 'ads': '#3b82f6', 'airport-logo': '#10b981', 'airline-logo': '#a855f7', 'background': '#f59e0b' };
      var catBadge = '<span style="font-size:9px;font-weight:700;letter-spacing:0.05em;padding:2px 6px;border-radius:3px;'
        + 'background:' + (catColors[category] || '#374151') + '22;'
        + 'color:' + (catColors[category] || '#9ca3af') + ';'
        + 'border:1px solid ' + (catColors[category] || '#374151') + '55;'
        + 'text-transform:uppercase;white-space:nowrap;">'
        + (catLabels[category] || category) + '</span>';
      // Playback summary — shown in small text under the meta
      // v24225 — what the gate screens do with it: a video loops unless loop
      // is set off; a picture stays its own time, or the usual 22 s
      var pb = it.playback || {};
      var pbSummary = '';
      if (it.type === 'video') {
        pbSummary = pb.loop === false ? 'Plays once' : '🔁 Loop';
      } else {
        // Image
        // 'indefinite' (the old menu choice to stay until the next flight) is the usual 22 s
        var dur = pb.duration || '';
        pbSummary = '⏱ ' + ((!dur || dur === 'indefinite') ? 'Usual (22s)' : dur === '600s' ? '10 min' : String(dur).replace(/s$/, '') + 's');
      }
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#1f2937;border-radius:4px;margin-bottom:4px;">'
        + (_bulkMode
            ? '<input type="checkbox" class="ml-bulk-cb" data-item-id="' + _esc(it.id) + '" '
              + (_bulkSelected[it.id] ? 'checked' : '')
              + ' onchange="mediaLibBulkSelect(\'' + _esc(it.id) + '\', this.checked)" '
              + 'style="margin:0;flex-shrink:0;">'
            : '')
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + '<div style="display:flex;align-items:center;gap:6px;">'
        +   '<div style="font-size:12px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">' + _esc(label) + '</div>'
        +   catBadge
        + '</div>'
        + '<div style="font-size:10px;color:#9ca3af;">' + _esc(meta) + (pbSummary ? ' · ' + _esc(pbSummary) : '') + '</div>'
        + '</div>'
        + (_bulkMode ? '' : '<button onclick="mediaLibEdit(\'' + _esc(it.id) + '\')" style="background:#374151;color:#9ca3af;border:none;padding:3px 8px;border-radius:3px;font-size:10px;cursor:pointer;">Edit</button>')
        + (_bulkMode ? '' : '<button onclick="mediaLibDelete(\'' + _esc(it.id) + '\')" style="background:#7f1d1d;color:#fca5a5;border:none;padding:3px 8px;border-radius:3px;font-size:10px;cursor:pointer;">Delete</button>')
        + '</div>';
    }).join('');
  }

  window.mediaLibAddYouTube = async function() {
    var typeEl = document.getElementById('mlYTType');
    var urlEl = document.getElementById('mlYTUrl');
    var lblEl = document.getElementById('mlYTLabel');
    if (!typeEl || !urlEl) return;
    var ytType = typeEl.value;
    var raw = urlEl.value;
    var label = lblEl ? lblEl.value.trim() : '';
    var id = _ytId(raw, ytType);
    if (!id) return _libFlash('Could not parse a YouTube ' + ytType + ' from that input.', 'error');
    try {
      _libFlash('Adding…', 'info');
      await window.FIDS_MEDIA.addYouTube(ytType, id, label);
      // Refresh from server (cache was updated by save)
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      urlEl.value = ''; if (lblEl) lblEl.value = '';
      _libFlash('Added to library.', 'success');
    } catch (e) {
      _libFlash('Failed: ' + e.message, 'error');
    }
  };

  window.mediaLibUpload = async function() {
    var fileEl = document.getElementById('mlUploadFile');
    var lblEl = document.getElementById('mlUploadLabel');
    var prog = document.getElementById('mlUploadProgress');
    if (!fileEl || !fileEl.files || !fileEl.files[0]) {
      return _libFlash('Pick a file first.', 'error');
    }
    var file = fileEl.files[0];
    var label = lblEl ? lblEl.value.trim() : '';
    if (prog) { prog.style.display = ''; prog.textContent = 'Uploading ' + file.name + ' (' + _bytesH(file.size) + ')…'; }
    try {
      await window.FIDS_MEDIA.uploadFile(file, label);
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      fileEl.value = ''; if (lblEl) lblEl.value = '';
      if (prog) prog.style.display = 'none';
      _libFlash('Uploaded.', 'success');
    } catch (e) {
      if (prog) prog.style.display = 'none';
      _libFlash('Upload failed: ' + e.message, 'error');
    }
  };

  // ── Vecteezy stock search — worker-proxied (/api/vecteezy/*), admin-only.
  // Results render as a card list under the search box; "Add" asks the worker
  // to download the file into R2 and append it to the library. Thumbnail URLs
  // come fresh from each search and are never persisted (Vecteezy requires
  // that), which is why import copies the file instead of hotlinking.
  var _vzResults = [];
  var _vzPage = 1;
  var _vzLastQuery = null;

  function _vzStatus(msg, isError) {
    var el = document.getElementById('mlVzStatus');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.color = isError ? '#fca5a5' : '#93c5fd';
    el.textContent = msg;
  }

  function _vzRenderResults(total) {
    var box = document.getElementById('mlVzResults');
    if (!box) return;
    box.style.display = '';
    if (!_vzResults.length) {
      box.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:12px;text-align:center;">No results.</div>';
      return;
    }
    var html = _vzResults.map(function(r, i) {
      var thumb = r.thumbnailUrl
        ? '<img src="' + _esc(r.thumbnailUrl) + '" loading="lazy" style="width:72px;height:48px;object-fit:cover;border-radius:3px;background:#374151;flex-shrink:0;" onerror="this.style.opacity=0.3">'
        : '<div style="width:72px;height:48px;background:#374151;border-radius:3px;flex-shrink:0;"></div>';
      var dims = r.dimensions && r.dimensions.width ? r.dimensions.width + '×' + r.dimensions.height : '';
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#1f2937;border-radius:4px;margin-bottom:4px;">'
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + '<div style="font-size:12px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(r.title || ('Vecteezy #' + r.id)) + '</div>'
        + '<div style="font-size:10px;color:#6b7280;">' + _esc(r.contentType || '') + (dims ? ' · ' + dims : '') + ' · #' + _esc(String(r.id)) + '</div>'
        + '</div>'
        + '<button id="mlVzAdd' + i + '" onclick="mediaLibVecteezyImport(' + i + ')" style="background:#3b82f6;color:#fff;border:none;padding:4px 10px;border-radius:3px;font-size:10px;cursor:pointer;flex-shrink:0;">Add</button>'
        + '</div>';
    }).join('');
    if (typeof total === 'number' && _vzResults.length < Math.min(total, 200)) {
      html += '<button onclick="mediaLibVecteezySearch(true)" style="display:block;width:100%;background:#27272a;color:#9ca3af;border:1px solid #374151;padding:6px;border-radius:4px;font-size:11px;cursor:pointer;margin-top:2px;">Load more (' + _vzResults.length + ' of ' + total + ')</button>';
    }
    box.innerHTML = html;
  }

  window.mediaLibVecteezySearch = async function(loadMore) {
    var termEl = document.getElementById('mlVzTerm');
    var typeEl = document.getElementById('mlVzType');
    var term = termEl ? termEl.value.trim() : '';
    var contentType = typeEl ? typeEl.value : 'video';
    if (loadMore && _vzLastQuery) {
      term = _vzLastQuery.term;
      contentType = _vzLastQuery.contentType;
      _vzPage++;
    } else if (!term) {
      return _vzStatus('Type a search term first.', true);
    } else {
      _vzPage = 1;
      _vzResults = [];
      _vzLastQuery = { term: term, contentType: contentType };
    }
    _vzStatus('Searching…');
    try {
      var json = await window.FIDS_MEDIA.vecteezySearch({
        term: term, contentType: contentType, page: _vzPage, perPage: 20
      });
      _vzResults = _vzResults.concat(json.resources || []);
      _vzRenderResults(json.totalResources);
      _vzStatus(json.totalResources ? json.totalResources + ' result' + (json.totalResources === 1 ? '' : 's') + ' on Vecteezy.' : '');
    } catch (e) {
      if (!loadMore) { _vzResults = []; _vzRenderResults(); }
      _vzStatus('Search failed: ' + e.message, true);
    }
  };

  window.mediaLibVecteezyImport = async function(idx) {
    var r = _vzResults[idx];
    if (!r) return;
    var btn = document.getElementById('mlVzAdd' + idx);
    if (btn) { btn.disabled = true; btn.textContent = 'Adding…'; btn.style.background = '#374151'; }
    _vzStatus('Downloading "' + (r.title || ('#' + r.id)) + '" into the library — videos can take a moment…');
    try {
      await window.FIDS_MEDIA.vecteezyImport(r.id, r.title || '', 'ads', r.contentType === 'video' ? 'video' : '');
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      if (btn) { btn.textContent = 'Added ✓'; btn.style.background = '#166534'; btn.style.color = '#bbf7d0'; }
      _vzStatus('');
      _libFlash('Imported from Vecteezy.', 'success');
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Add'; btn.style.background = '#3b82f6'; btn.style.color = '#fff'; }
      _vzStatus('Import failed: ' + e.message, true);
    }
  };

  // Open an edit modal for a library item — set label, loop (videos),
  // or display duration (images). Renders into the picker modal area
  // since we already have one. Reuses _libCache for lookup.
  window.mediaLibEdit = function(itemId) {
    var lib = (_libCache && _libCache.items) || [];
    var it = lib.find(function(x) { return x.id === itemId; });
    if (!it) return _libFlash('Item not found', 'error');
    var modal = _fidsDetachModal(document.getElementById('mlPickerModal'));
    var title = document.getElementById('mlPickerTitle');
    var listEl = document.getElementById('mlPickerList');
    if (!modal || !listEl) return;
    title.textContent = 'Edit: ' + (it.label || '(no label)');
    var pb = it.playback || {};
    var html = '<div style="font-size:12px;color:#9ca3af;margin-bottom:10px;">' + (it.type === 'video' ? 'Video settings' : 'Image settings') + '</div>';
    html += '<label style="display:block;margin-bottom:10px;">'
         + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Label</div>'
         + '<input id="mlEditLabel" type="text" value="' + _esc(it.label || '') + '" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
         + '</label>';
    // v218.99.14 — category selector
    var currentCat = it.category || 'ads';
    html += '<label style="display:block;margin-bottom:10px;">'
         + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Category</div>'
         + '<select id="mlEditCategory" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
         +   '<option value="ads"' + (currentCat === 'ads' ? ' selected' : '') + '>Ads &amp; Slides</option>'
         +   '<option value="airport-logo"' + (currentCat === 'airport-logo' ? ' selected' : '') + '>Airport Logo</option>'
         +   '<option value="airline-logo"' + (currentCat === 'airline-logo' ? ' selected' : '') + '>Airline Logo</option>'
         +   '<option value="background"' + (currentCat === 'background' ? ' selected' : '') + '>Background</option>'
         + '</select>'
         + '<div style="font-size:10px;color:#6b7280;margin-top:3px;">Category determines which picker this item shows up in.</div>'
         + '</label>';
    if (it.type === 'video') {
      // v24225 — a video or a whole playlist loops on the gate screens unless
      // this is unticked; unticked, it plays once and the screen moves on.
      var isPlaylist = (it.source === 'youtube' && it.ytType === 'playlist');
      html += '<label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">'
           + '<input id="mlEditLoop" type="checkbox"' + (pb.loop !== false ? ' checked' : '') + '>'
           + '<span style="font-size:12px;color:#e5e7eb;">' + (isPlaylist ? 'Loop the playlist (start it again after its last video)' : 'Loop video (replay from beginning when it ends)') + '</span>'
           + '</label>';
    } else {
      // Image — offer duration choices (v24225: unset is the usual 22 s, and so
      // is 'indefinite', the old menu choice to stay until the next flight,
      // still on saved ads)
      var dur = pb.duration || '';
      if (dur === 'indefinite') dur = '';
      dur = String(dur);
      // a time set on the settings page (any 3 to 600 s) is shown as it is,
      // so saving here never puts it back to the usual by accident
      var durOther = (dur && ['5s', '10s', '15s', '30s', '60s', '600s'].indexOf(dur) === -1)
        ? '<option value="' + _esc(dur) + '" selected>' + _esc(dur.replace(/s$/, '')) + ' seconds</option>' : '';
      html += '<label style="display:block;margin-bottom:10px;">'
           + '<div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">Display duration</div>'
           + '<select id="mlEditDuration" style="background:#27272a;color:#fff;border:1px solid #52525b;padding:5px 8px;border-radius:4px;font-size:12px;width:100%;">'
           + '<option value=""' + (!dur ? ' selected' : '') + '>Usual (22 seconds)</option>'
           + '<option value="5s"' + (dur === '5s' ? ' selected' : '') + '>5 seconds</option>'
           + '<option value="10s"' + (dur === '10s' ? ' selected' : '') + '>10 seconds</option>'
           + '<option value="15s"' + (dur === '15s' ? ' selected' : '') + '>15 seconds</option>'
           + '<option value="30s"' + (dur === '30s' ? ' selected' : '') + '>30 seconds</option>'
           + '<option value="60s"' + (dur === '60s' ? ' selected' : '') + '>1 minute</option>'
           + '<option value="600s"' + (dur === '600s' ? ' selected' : '') + '>10 minutes (the longest)</option>'
           + durOther
           + '</select>'
           + '</label>';
    }
    listEl.innerHTML = html;
    // Override the modal buttons for edit mode
    var footer = modal.querySelector('div[style*="margin-top:12px"]');
    if (footer) {
      footer.innerHTML = '<button onclick="mediaLibEditSave(\'' + _esc(itemId) + '\')" class="sm-btn sm-btn-primary sm-btn-sm" style="flex:1;">Save</button>'
        + '<button onclick="mediaPickerClose()" class="sm-btn sm-btn-secondary sm-btn-sm">Cancel</button>';
    }
    modal.style.display = 'flex';
  };

  window.mediaLibEditSave = async function(itemId) {
    var lib = (_libCache && _libCache.items) || [];
    var it = lib.find(function(x) { return x.id === itemId; });
    if (!it) return _libFlash('Item not found', 'error');
    var labelEl = document.getElementById('mlEditLabel');
    var catEl = document.getElementById('mlEditCategory');
    var loopEl = document.getElementById('mlEditLoop');
    var durEl = document.getElementById('mlEditDuration');
    var patch = {};
    if (labelEl) patch.label = labelEl.value;
    if (catEl) patch.category = catEl.value;
    patch.playback = {};
    if (loopEl) patch.playback.loop = loopEl.checked;
    if (durEl) patch.playback.duration = durEl.value;
    try {
      var saved = await window.FIDS_MEDIA.updateItem(itemId, patch);
      // v218.99.18 — verify the worker actually applied the category. Old
      // workers return 200 OK but silently drop unknown fields.
      if (patch.category && saved && saved.category !== patch.category) {
        _libFlash('Label saved, but category was NOT saved — worker needs redeploy ("wrangler deploy" from ~/fids-proxy).', 'error');
        // still close the modal and refresh so they see the partial state
      } else {
        _libFlash('Saved.', 'success');
      }
      _libCache = window.FIDS_MEDIA.getLibrary();
      _renderLibrary();
      mediaPickerClose();   // which puts back the Add Selected footer (v24232)
    } catch (e) {
      _libFlash('Save failed: ' + e.message, 'error');
    }
  };

  window.mediaLibDelete = async function(itemId) {
    if (!confirm('Delete this item? It will also be removed from any airline assignments.')) return;
    try {
      await window.FIDS_MEDIA.deleteItem(itemId);
      _libCache = window.FIDS_MEDIA.getLibrary();
      // Reload assignments since the worker stripped references
      var assigns = await window.FIDS_MEDIA.loadAssignments(true);
      _assignWorking = JSON.parse(JSON.stringify(assigns || { airlines: {} }));
      _renderLibrary();
      if (_currentAirline) _renderAssignEditor();
      _libFlash('Deleted.', 'success');
    } catch (e) {
      _libFlash('Delete failed: ' + e.message, 'error');
    }
  };

  // ─── BULK RECATEGORIZE (v218.99.17) ───────────────────────────────────
  // Migration helper: when uploads happen before the worker is redeployed
  // with category support, items get saved without a category. This tool
  // lets you batch-fix that by selecting items and moving them to the
  // right category in one shot.

  function _bulkUpdateCount() {
    var n = Object.keys(_bulkSelected).filter(function(k) { return _bulkSelected[k]; }).length;
    var el = document.getElementById('mlBulkCount');
    if (el) el.textContent = n;
  }

  function _bulkFlash(msg, kind) {
    var el = document.getElementById('mlBulkFlash');
    if (!el) return;
    var colors = { info: '#9ca3af', success: '#6ee7b7', error: '#fca5a5' };
    el.style.color = colors[kind] || colors.info;
    el.textContent = msg || '';
  }

  window.mediaLibBulkToggle = function() {
    _bulkMode = !_bulkMode;
    _bulkSelected = {};
    var panel = document.getElementById('mlBulkPanel');
    var btn = document.getElementById('mlBulkRecatBtn');
    if (panel) panel.style.display = _bulkMode ? '' : 'none';
    if (btn) {
      btn.style.background = _bulkMode ? '#3b82f6' : '#27272a';
      btn.style.color = _bulkMode ? '#fff' : '#9ca3af';
    }
    _bulkUpdateCount();
    _bulkFlash('', '');
    _renderLibrary();
  };

  window.mediaLibBulkSelect = function(itemId, checked) {
    if (checked) _bulkSelected[itemId] = true;
    else delete _bulkSelected[itemId];
    _bulkUpdateCount();
  };

  window.mediaLibBulkSelectAll = function(select) {
    if (!select) {
      _bulkSelected = {};
    } else {
      // Select all VISIBLE items (i.e., matching the current filter)
      var items = (_libCache && _libCache.items) || [];
      items.filter(function(it) {
        if (_libFilter === 'all') return true;
        return it.type === _libFilter;
      }).forEach(function(it) { _bulkSelected[it.id] = true; });
    }
    _bulkUpdateCount();
    _renderLibrary();
  };

  window.mediaLibBulkApply = async function() {
    var catEl = document.getElementById('mlBulkCategory');
    if (!catEl) return;
    var target = catEl.value;
    var ids = Object.keys(_bulkSelected).filter(function(k) { return _bulkSelected[k]; });
    if (!ids.length) return _bulkFlash('Nothing selected.', 'error');
    if (!confirm('Move ' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + ' to "' + target + '"?')) return;

    // ─── Probe worker on first item ───
    // The OLD worker (pre-categorize support) returns 200 OK on PATCH but
    // silently ignores unknown fields. We detect that by comparing the
    // returned item's category against the requested target.
    _bulkFlash('Verifying worker support…', 'info');
    var firstItem;
    try {
      firstItem = await window.FIDS_MEDIA.updateItem(ids[0], { category: target });
    } catch (e) {
      _bulkFlash('Network error: ' + e.message, 'error');
      return;
    }
    if (!firstItem || firstItem.category !== target) {
      _bulkFlash('Worker not updated yet — categories not saved. Run "wrangler deploy" from ~/fids-proxy, hard-refresh, then try again.', 'error');
      return;
    }

    // Worker supports category — process the rest
    var ok = 1, failed = 0;
    for (var i = 1; i < ids.length; i++) {
      try {
        var r = await window.FIDS_MEDIA.updateItem(ids[i], { category: target });
        if (r && r.category === target) ok++;
        else failed++;
      } catch (e) {
        failed++;
        console.warn('[bulk recategorize] failed for', ids[i], e.message);
      }
      _bulkFlash('Applying… ' + (i + 1) + '/' + ids.length, 'info');
    }
    _libCache = window.FIDS_MEDIA.getLibrary();
    _bulkSelected = {};
    _bulkUpdateCount();
    _renderLibrary();
    if (failed) {
      _bulkFlash('Done. ' + ok + ' updated, ' + failed + ' failed.', 'error');
    } else {
      _bulkFlash('✓ Moved ' + ok + ' item' + (ok === 1 ? '' : 's') + '.', 'success');
    }
  };

  function _libFlash(msg, kind) { _flashEl('mlLibFlash', msg, kind); }
  function _assignFlash(msg, kind) { _flashEl('mlAssignFlash', msg, kind); }
  function _flashEl(id, msg, kind) {
    var el = document.getElementById(id);
    if (!el) return;
    el.style.display = '';
    el.textContent = msg;
    var bg = '#1f2937', fg = '#9ca3af';
    if (kind === 'success') { bg = '#064e3b'; fg = '#6ee7b7'; }
    if (kind === 'error') { bg = '#7f1d1d'; fg = '#fca5a5'; }
    if (kind === 'info') { bg = '#1e3a8a'; fg = '#93c5fd'; }
    el.style.background = bg;
    el.style.color = fg;
    if (kind === 'success' || kind === 'info') {
      setTimeout(function() { if (el) el.style.display = 'none'; }, 4000);
    }
  }

  // ── ASSIGNMENTS ──
  document.addEventListener('change', function(e) {
    if (e.target && e.target.id === 'mlAssignAirline') {
      var wrap = document.getElementById('mlAssignCustomWrap');
      if (e.target.value === 'CUSTOM') {
        if (wrap) wrap.style.display = '';
        _hideAssignEditor();
      } else {
        if (wrap) wrap.style.display = 'none';
        if (e.target.value) _selectAirline(e.target.value);
        else _hideAssignEditor();
      }
    }
    if (e.target && e.target.id === 'mlAssignCustom') {
      var v = String(e.target.value || '').trim().toUpperCase();
      if (v.length >= 2 && v.length <= 3) _selectAirline(v);
    }
  });

  function _hideAssignEditor() {
    var ed = document.getElementById('mlAssignEditor');
    if (ed) ed.style.display = 'none';
  }

  function _selectAirline(code) {
    var c = String(code || '').toUpperCase().trim();
    if (!c) return;
    // picked before the saved lists have loaded: start from an empty set
    // rather than failing (the lists load when Media opens)
    if (!_assignWorking) _assignWorking = { airlines: {} };
    if (!_assignWorking.airlines) _assignWorking.airlines = {};
    _currentAirline = c;
    if (!_assignWorking.airlines[c]) {
      _assignWorking.airlines[c] = {
        videos: { mode: 'rotate', itemIds: [], primaryId: null },
        images: { mode: 'rotate', itemIds: [], primaryId: null }
      };
    }
    // Backfill missing slots if airline existed but had no videos/images key
    if (!_assignWorking.airlines[c].videos) _assignWorking.airlines[c].videos = { mode: 'rotate', itemIds: [], primaryId: null };
    if (!_assignWorking.airlines[c].images) _assignWorking.airlines[c].images = { mode: 'rotate', itemIds: [], primaryId: null };
    var ed = document.getElementById('mlAssignEditor');
    if (ed) ed.style.display = '';
    _renderAssignEditor();
  }

  function _renderAssignEditor() {
    if (!_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline];
    _renderModePills('videos', entry.videos.mode);
    _renderModePills('images', entry.images.mode);
    _renderAssignList('videos');
    _renderAssignList('images');
  }

  function _renderModePills(slot, mode) {
    var prefix = slot === 'videos' ? 'mlVidMode' : 'mlImgMode';
    var rotateBtn = document.getElementById(prefix + 'Rotate');
    var singleBtn = document.getElementById(prefix + 'Single');
    var hint = document.getElementById(prefix + 'Hint');
    if (rotateBtn && singleBtn) {
      if (mode === 'single') {
        rotateBtn.style.background = '#27272a'; rotateBtn.style.color = '#9ca3af';
        singleBtn.style.background = '#3b82f6'; singleBtn.style.color = '#fff';
        if (hint) hint.textContent = '— plays only the starred (★) item, or the first when none is starred';
      } else {
        rotateBtn.style.background = '#3b82f6'; rotateBtn.style.color = '#fff';
        singleBtn.style.background = '#27272a'; singleBtn.style.color = '#9ca3af';
        if (hint) hint.textContent = '— each takes its turn, from the starred (★) one';
      }
    }
  }

  function _renderAssignList(slot) {
    var listId = slot === 'videos' ? 'mlAssignVideoList' : 'mlAssignImageList';
    var list = document.getElementById(listId);
    if (!list || !_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline][slot];
    var ids = entry.itemIds || [];
    if (ids.length === 0) {
      list.innerHTML = '<div style="font-size:11px;color:#6b7280;font-style:italic;padding:10px;text-align:center;">No items assigned. Click "Pick from Library" below.</div>';
      return;
    }
    var lib = (_libCache && _libCache.items) || [];
    list.innerHTML = ids.map(function(id, i) {
      var it = lib.find(function(x) { return x.id === id; });
      var thumb, label, meta;
      if (!it) {
        thumb = '<div style="width:36px;height:24px;background:#374151;border-radius:3px;"></div>';
        label = '(missing item ' + id.slice(0,8) + '…)';
        meta = '';
      } else {
        if (it.type === 'image') {
          thumb = '<img src="' + _esc(it.url || '') + '" style="width:36px;height:24px;object-fit:contain;border-radius:3px;background:#374151;" onerror="this.style.opacity=0.3">';
        } else {
          var lbl = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'PL' : 'YT') : 'VID';
          var bg = it.source === 'youtube' ? (it.ytType === 'playlist' ? '#dc2626' : '#ef4444') : '#3b82f6';
          thumb = '<div style="width:36px;height:24px;background:'+bg+';color:#fff;display:flex;align-items:center;justify-content:center;border-radius:3px;font-size:9px;font-weight:700;">'+lbl+'</div>';
        }
        label = it.label || '(no label)';
        meta = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'Playlist' : 'Video') : (it.type === 'video' ? 'Video upload' : 'Image upload');
      }
      var primaryStar = (entry.primaryId === id) ? '<span style="color:#fbbf24;font-size:11px;margin-right:4px;" title="Primary (single mode default)">★</span>' : '';
      return '<div style="display:flex;align-items:center;gap:6px;padding:5px 6px;background:#1f2937;border-radius:4px;margin-bottom:3px;">'
        + thumb
        + '<div style="flex:1;min-width:0;">'
        + primaryStar
        + '<span style="font-size:11px;color:#e5e7eb;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;max-width:200px;vertical-align:middle;">' + _esc(label) + '</span>'
        + '<div style="font-size:9px;color:#6b7280;">' + _esc(meta) + '</div>'
        + '</div>'
        + (i > 0 ? '<button onclick="mediaAssignMove(\''+slot+'\','+i+',-1)" style="background:#374151;color:#9ca3af;border:none;padding:2px 6px;border-radius:3px;font-size:11px;cursor:pointer;">↑</button>' : '')
        + (i < ids.length - 1 ? '<button onclick="mediaAssignMove(\''+slot+'\','+i+',1)" style="background:#374151;color:#9ca3af;border:none;padding:2px 6px;border-radius:3px;font-size:11px;cursor:pointer;">↓</button>' : '')
        + (entry.primaryId !== id ? '<button onclick="mediaAssignSetPrimary(\''+slot+'\',\''+_esc(id)+'\')" style="background:#374151;color:#fbbf24;border:none;padding:2px 6px;border-radius:3px;font-size:10px;cursor:pointer;" title="Mark as primary">★</button>' : '')
        + '<button onclick="mediaAssignRemove(\''+slot+'\','+i+')" style="background:#7f1d1d;color:#fca5a5;border:none;padding:2px 6px;border-radius:3px;font-size:10px;cursor:pointer;">×</button>'
        + '</div>';
    }).join('');
  }

  window.mediaAssignSetMode = function(slot, mode) {
    if (!_currentAirline) return;
    _assignWorking.airlines[_currentAirline][slot].mode = mode;
    _assignTouched();
    _renderModePills(slot, mode);
  };

  window.mediaAssignMove = function(slot, idx, delta) {
    if (!_currentAirline) return;
    var ids = _assignWorking.airlines[_currentAirline][slot].itemIds;
    var ni = idx + delta;
    if (ni < 0 || ni >= ids.length) return;
    var tmp = ids[idx]; ids[idx] = ids[ni]; ids[ni] = tmp;
    _assignTouched();
    _renderAssignList(slot);
  };

  window.mediaAssignRemove = function(slot, idx) {
    if (!_currentAirline) return;
    var entry = _assignWorking.airlines[_currentAirline][slot];
    var removedId = entry.itemIds[idx];
    entry.itemIds.splice(idx, 1);
    _assignTouched();
    if (entry.primaryId === removedId) entry.primaryId = entry.itemIds[0] || null;
    _renderAssignList(slot);
  };

  window.mediaAssignSetPrimary = function(slot, itemId) {
    if (!_currentAirline) return;
    _assignWorking.airlines[_currentAirline][slot].primaryId = itemId;
    _assignTouched();
    _renderAssignList(slot);
  };

  // ── PICKER MODAL ──
  window.mediaAssignPickItem = function(slot) {
    if (!_currentAirline) return;
    _pickerSlot = slot;
    _pickerSelected = {};
    var titleEl = document.getElementById('mlPickerTitle');
    if (titleEl) titleEl.textContent = 'Pick ' + (slot === 'videos' ? 'videos' : 'images') + ' for ' + _currentAirline;
    _renderPicker();
    var modal = _fidsDetachModal(document.getElementById('mlPickerModal'));
    if (modal) modal.style.display = 'flex';
  };

  function _renderPicker() {
    var list = document.getElementById('mlPickerList');
    if (!list) return;
    var items = (_libCache && _libCache.items) || [];
    var matchType = _pickerSlot === 'videos' ? 'video' : 'image';
    var filtered = items.filter(function(it) { return it.type === matchType; });
    var alreadyAssigned = _currentAirline ? (_assignWorking.airlines[_currentAirline][_pickerSlot].itemIds || []) : [];
    if (filtered.length === 0) {
      list.innerHTML = '<div style="font-size:12px;color:#6b7280;font-style:italic;padding:14px;text-align:center;">No '+matchType+' items in library yet. Add some under the Library tab first.</div>';
      return;
    }
    list.innerHTML = filtered.map(function(it) {
      var isAssigned = alreadyAssigned.indexOf(it.id) !== -1;
      var thumb;
      if (it.type === 'image') {
        thumb = '<img src="' + _esc(it.url || '') + '" style="width:54px;height:36px;object-fit:contain;border-radius:4px;flex:0 0 auto;background:var(--console-surface);" onerror="this.style.opacity=0.3">';
      } else {
        var lbl = it.source === 'youtube' ? (it.ytType === 'playlist' ? 'PL' : 'YT') : 'VID';
        var bg = it.source === 'youtube' ? (it.ytType === 'playlist' ? '#dc2626' : '#ef4444') : '#3b82f6';
        thumb = '<div style="width:54px;height:36px;background:'+bg+';color:#fff;display:flex;align-items:center;justify-content:center;border-radius:4px;font-size:12px;font-weight:700;flex:0 0 auto;">'+lbl+'</div>';
      }
      var label = it.label || '(no label)';
 // v23478 — The row was
      // 12px of #e5e7eb on a hardcoded #1f2937, inside a hardcoded #18181b card
      // that never followed the console theme. Tokens now, so the picker is light
      // when the console is light, and a size you can actually read a filename at.
      return '<label style="display:flex;align-items:center;gap:10px;padding:9px 10px;background:'+(isAssigned?'var(--console-accent-bg)':'var(--console-surface-hi)')+';border:1px solid var(--console-border);border-radius:6px;margin-bottom:5px;cursor:'+(isAssigned?'default':'pointer')+';opacity:'+(isAssigned?'0.6':'1')+';">'
        + '<input type="checkbox"' + (isAssigned ? ' checked disabled' : (' onchange="mediaPickerToggle(\''+_esc(it.id)+'\', this.checked)"')) + ' style="margin:0;width:16px;height:16px;flex:0 0 auto;">'
        + thumb
        + '<span style="flex:1;font-size:13.5px;font-weight:500;color:var(--console-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(label) + (isAssigned ? ' <em style="color:var(--console-text-3);font-weight:400;">(already added)</em>' : '') + '</span>'
        + '</label>';
    }).join('');
  }

  window.mediaPickerToggle = function(itemId, checked) {
    if (checked) _pickerSelected[itemId] = true;
    else delete _pickerSelected[itemId];
  };

  // v23752 — ADD SELECTED MUST NEVER DISCARD THE SELECTION IN SILENCE.
  //
  // Reported as the picker throwing the operator out the moment Add Selected
  // was pressed, with nothing assigned and no message. This function was the
  // reason it was undiagnosable: if either piece of picker state had gone
  // missing it called mediaPickerClose() and returned — closing the dialog,
  // dropping every tick, and saying nothing. From the outside that is
  // indistinguishable from a crash, a logout, or a misclick, which is why it
  // was first reported as an auth problem.
  //
  // Two changes. It now RECOVERS rather than surrendering: the airline is
  // re-read from the visible <select> and its entry rebuilt if the working copy
  // lost it (_onMediaTabOpen replaces _assignWorking wholesale and nulls
  // _currentAirline, so anything that re-enters the Media tab while the picker
  // is open strands it exactly this way). And when it genuinely cannot
  // proceed, it says so and LEAVES THE DIALOG OPEN with the ticks intact,
  // rather than throwing the work away.
  window.mediaPickerConfirm = function() {
    try {
      var slot = _pickerSlot;
      if (!slot) {
        return _pickerFlash('Pick images or videos first, then press Add Selected.');
      }
      // Recover the airline from the control that is actually on screen.
      var code = _currentAirline;
      if (!code) {
        var sel = document.getElementById('mlAssignAirline');
        code = sel && sel.value ? String(sel.value).toUpperCase().trim() : '';
      }
      if (!code) {
        return _pickerFlash('No airline is selected. Close this, choose an airline, then try again.');
      }
      // Rebuild the working entry if it went missing, so a reloaded
      // assignments doc cannot strand a selection that is already made.
      if (!_assignWorking) _assignWorking = { airlines: {} };
      if (!_assignWorking.airlines) _assignWorking.airlines = {};
      if (!_assignWorking.airlines[code]) {
        _assignWorking.airlines[code] = {
          videos: { mode: 'rotate', itemIds: [], primaryId: null },
          images: { mode: 'rotate', itemIds: [], primaryId: null }
        };
      }
      if (!_assignWorking.airlines[code][slot]) {
        _assignWorking.airlines[code][slot] = { mode: 'rotate', itemIds: [], primaryId: null };
      }
      _currentAirline = code;

      var entry = _assignWorking.airlines[code][slot];
      if (!Array.isArray(entry.itemIds)) entry.itemIds = [];
      var added = 0;
      Object.keys(_pickerSelected).forEach(function(id) {
        if (entry.itemIds.indexOf(id) === -1) { entry.itemIds.push(id); added++; }
      });
      if (!added) {
        return _pickerFlash('Nothing new was ticked — those items are already assigned.');
      }
      if (!entry.primaryId && entry.itemIds.length) entry.primaryId = entry.itemIds[0];
      _assignTouched();
      _renderAssignList(slot);
      mediaPickerClose();
      _assignFlash('Added ' + added + ' item' + (added === 1 ? '' : 's') +
        ' to ' + code + '. Press Save Assignments to keep it.', 'success');
    } catch (e) {
      // Anything unforeseen is now readable instead of being a dialog that
      // vanishes. The selection stays ticked so nothing has to be redone.
      _pickerFlash('Could not add: ' + (e && e.message ? e.message : String(e)));
      try { console.error('[media assign] Add Selected failed', e); } catch (e2) {}
    }
  };

  // The picker had no way to say anything. Without one, every failure above
  // could only be expressed by closing the dialog.
  function _pickerFlash(msg) {
    var el = document.getElementById('mlPickerFlash');
    if (!el) {
      // The modal's markup is replaced wholesale by the library editor, so the
      // flash element can genuinely be absent. Rebuild it rather than going
      // silent — going silent is the defect this whole change exists to fix.
      var host = document.getElementById('mlPickerModal');
      var anchor = host && (host.querySelector('#mlPickerFooter')
        || host.querySelector('div[style*="margin-top:12px"]'));
      if (!anchor || !anchor.parentNode) {
        try { console.warn('[media assign] ' + msg); } catch (e) {}
        try { alert(msg); } catch (e) {}   // last resort: never lose the reason
        return;
      }
      el = document.createElement('div');
      el.id = 'mlPickerFlash';
      el.style.cssText = 'margin-top:10px;padding:8px 10px;border-radius:4px;'
        + 'font-size:12px;background:#7f1d1d;color:#fca5a5;';
      anchor.parentNode.insertBefore(el, anchor);
    }
    el.style.display = '';
    el.textContent = msg;
  }

  window.mediaPickerClose = function() {
    var modal = document.getElementById('mlPickerModal');
    if (modal) modal.style.display = 'none';
    // v24232 — the library editor borrows this window and puts Save in its
    // footer. Closed any way but Save (Cancel, the x, Esc), the next pick
    // opened with Save and no Add Selected. Every close puts it back.
    var footer = modal && modal.querySelector
      && (modal.querySelector('#mlPickerFooter') || modal.querySelector('div[style*="margin-top:12px"]'));
    if (footer) {
      footer.innerHTML = '<button onclick="mediaPickerConfirm()" class="sm-btn sm-btn-primary sm-btn-sm" style="flex:1;">Add Selected</button>'
        + '<button onclick="mediaPickerClose()" class="sm-btn sm-btn-secondary sm-btn-sm">Cancel</button>';
    }
    _pickerClearFlash();
    _pickerSlot = null;
    _pickerSelected = {};
  };

  function _pickerClearFlash() {
    var el = document.getElementById('mlPickerFlash');
    if (el) { el.style.display = 'none'; el.textContent = ''; }
  }

  window.mediaAssignSave = async function() {
    if (!_assignWorking) return _assignFlash('Nothing to save.', 'error');
    try {
      _assignFlash('Saving…', 'info');
      await window.FIDS_MEDIA.saveAssignments(_assignWorking);
      _assignDirty = false;
      _assignFlash('Saved. The gate screens take the change within about 5 minutes.', 'success');
    } catch (e) {
      _assignFlash('Save failed: ' + e.message, 'error');
    }
  };
})();



// ════════════════════════════════════════════════════════════════════════════
// MEDIA PICKER (v218.99.14) — Universal "Pick from Library" widget
//
// One reusable picker that any tab can call to choose an image/video from the
// Media Library. Replaces the scattered upload dropzones throughout the app.
//
// Usage:
//   FIDS_MEDIA_PICKER.open({
//     category: 'airport-logo',           // filter library to this category
//     type: 'image',                      // 'image' | 'video' | 'any'
//     title: 'Pick airport logo',
//     onPick: function(item) { ... },     // called with the chosen item
//     allowUpload: true                   // shows the inline upload form
//   });
//
// Items returned have shape: { id, type, category, url, label, source, ... }
// ════════════════════════════════════════════════════════════════════════════
window.FIDS_MEDIA_PICKER = (function() {
  var CAT_LABELS = {
    'ads':           'Ads & Slides',
    'airport-logo':  'Airport Logos',
    'airline-logo':  'Airline Logos',
    'background':    'Backgrounds'
  };

  var _state = { open: false, onPick: null, options: null };

  function _ensureModal() {
    var existing = document.getElementById('fmpModal');
    if (existing) return existing;
    var modal = document.createElement('div');
    modal.id = 'fmpModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:10000;display:none;'
      + 'align-items:center;justify-content:center;'
      + 'background:rgba(5,8,14,0.6);backdrop-filter:blur(8px);';
    modal.innerHTML =
      '<div class="fmp-panel" style="'
      +   'background:var(--console-bg-2, #fff);'
      +   'border:1px solid var(--console-border-hi, #d1d5db);'
      +   'border-radius:14px;width:min(720px,92vw);max-height:84vh;'
      +   'display:flex;flex-direction:column;overflow:hidden;'
      +   'box-shadow:var(--console-shadow, 0 32px 80px rgba(0,0,0,0.4));'
      +   'color:var(--console-text, #0f172a);font-family:var(--font-body, Bricolage Grotesque, system-ui, sans-serif);">'
      +   '<div style="display:flex;align-items:center;justify-content:space-between;'
      +        'padding:16px 20px;border-bottom:1px solid var(--console-border, #e5e7eb);">'
      +     '<div id="fmpTitle" style="font-family:var(--font-display, Bricolage Grotesque);font-size:16px;font-weight:600;">Pick from Library</div>'
      +     '<button onclick="FIDS_MEDIA_PICKER.close()" style="background:transparent;border:1px solid var(--console-border-hi);border-radius:6px;padding:6px 12px;font-size:12px;color:var(--console-text-3);cursor:pointer;">Cancel</button>'
      +   '</div>'
      +   '<div style="padding:12px 20px;border-bottom:1px solid var(--console-border, #e5e7eb);display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      +     '<input id="fmpSearch" type="text" placeholder="Search by label…" style="flex:1;min-width:160px;background:var(--console-surface);border:1px solid var(--console-border);padding:7px 10px;border-radius:8px;font-size:12px;color:var(--console-text);">'
      +     '<span id="fmpCount" style="font-family:var(--font-mono, monospace);font-size:11px;color:var(--console-text-3);"></span>'
      +   '</div>'
      +   '<div id="fmpGrid" style="flex:1;overflow-y:auto;padding:14px 20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;"></div>'
      +   '<div id="fmpUploadStrip" style="display:none;border-top:1px solid var(--console-border);padding:14px 20px;background:var(--console-surface-lo);">'
      +     '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;">'
      +       '<div style="font-family:var(--font-mono);font-size:10px;font-weight:700;letter-spacing:0.14em;color:var(--console-text-3);text-transform:uppercase;">Upload new</div>'
      +       '<div id="fmpUploadHint" style="font-size:10px;color:var(--console-text-muted);font-style:italic;"></div>'
      +     '</div>'
      +     '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      +       '<input id="fmpUploadFile" type="file" style="flex:1;min-width:160px;font-size:11px;color:var(--console-text-2);">'
      +       '<input id="fmpUploadLabel" type="text" placeholder="Label" style="flex:1;min-width:120px;background:var(--console-surface);border:1px solid var(--console-border);padding:7px 10px;border-radius:8px;font-size:12px;color:var(--console-text);">'
      +       '<button id="fmpUploadBtn" onclick="FIDS_MEDIA_PICKER._submitUpload()" style="background:var(--console-accent);color:var(--console-btn-text);border:none;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">Upload</button>'
      +     '</div>'
      +     '<div id="fmpUploadFlash" style="font-size:11px;margin-top:6px;min-height:14px;color:var(--console-text-3);"></div>'
      +   '</div>'
      + '</div>';
    modal.setAttribute('data-mbar-keep', '');   // v24223 — see _fidsDetachModal
    document.body.appendChild(modal);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) close();
    });
    var sBox = modal.querySelector('#fmpSearch');
    if (sBox) sBox.addEventListener('input', _refreshGrid);
    return modal;
  }

  async function open(options) {
    options = options || {};
    _state.options = options;
    _state.onPick = options.onPick || null;
    var modal = _ensureModal();
    // v24232 — last on the page, so it is drawn over the window it was opened
    // from (the background addresses window has the same z-index), and Esc,
    // which closes the picker first, closes what is seen on top
    try { if (document.body && modal.parentNode === document.body && document.body.lastElementChild !== modal) document.body.appendChild(modal); } catch (e) {}
    modal.style.display = 'flex';
    _state.open = true;

    // Title
    var titleEl = modal.querySelector('#fmpTitle');
    if (titleEl) {
      titleEl.textContent = options.title
        || ('Pick from ' + (CAT_LABELS[options.category] || 'Library'));
    }

    // Upload strip visibility
    var upStrip = modal.querySelector('#fmpUploadStrip');
    if (upStrip) upStrip.style.display = (options.allowUpload !== false) ? 'block' : 'none';

    // v218.99.15 — Upload-destination hint so users know the file goes to the
    // Media Library, not "just this tab"
    var hintEl = modal.querySelector('#fmpUploadHint');
    if (hintEl) {
      var catLabel = CAT_LABELS[options.category] || 'the Library';
      hintEl.textContent = '→ Goes to Media Library under "' + catLabel + '"';
    }

    // Load library and render
    await _refreshGrid();
  }

  async function _refreshGrid() {
    var modal = document.getElementById('fmpModal');
    if (!modal) return;
    var grid = modal.querySelector('#fmpGrid');
    var countEl = modal.querySelector('#fmpCount');
    var search = (modal.querySelector('#fmpSearch') || {}).value || '';
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-text-3);font-size:13px;">Loading…</div>';

    var lib = null;
    try {
      lib = await window.FIDS_MEDIA.loadLibrary(true);
    } catch (e) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-danger);font-size:13px;">Could not load library: ' + (e.message || e) + '</div>';
      return;
    }
    var items = (lib && Array.isArray(lib.items)) ? lib.items : [];
    var opts = _state.options || {};
    var filtered = items.filter(function(it) {
      if (opts.category && (it.category || 'ads') !== opts.category) return false;
      if (opts.type && opts.type !== 'any' && it.type !== opts.type) return false;
      if (search) {
        var s = search.toLowerCase();
        var label = (it.label || '').toLowerCase();
        if (label.indexOf(s) < 0) return false;
      }
      return true;
    });

    if (countEl) countEl.textContent = filtered.length + ' item' + (filtered.length === 1 ? '' : 's');

    if (!filtered.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--console-text-3);font-size:13px;">'
        + 'No items in this category yet.' + (opts.allowUpload !== false ? '<br><span style="font-size:11px;">Use the upload strip below to add one.</span>' : '')
        + '</div>';
      return;
    }

    grid.innerHTML = filtered.map(function(it) {
      var thumb;
      if (it.type === 'image' && it.url) {
        thumb = '<img src="' + it.url + '" style="width:100%;height:100px;object-fit:contain;background:var(--console-surface-lo);" alt="">';
      } else if (it.source === 'youtube') {
        thumb = '<div style="width:100%;height:100px;background:#000 url(\'https://img.youtube.com/vi/' + (it.ytId || '') + '/mqdefault.jpg\') center/cover;"></div>';
      } else if (it.url) {
        thumb = '<video src="' + it.url + '" style="width:100%;height:100px;object-fit:cover;background:#000;" muted></video>';
      } else {
        thumb = '<div style="width:100%;height:100px;background:var(--console-surface);display:flex;align-items:center;justify-content:center;color:var(--console-text-3);font-size:11px;">no preview</div>';
      }
      return '<button class="fmp-card" data-item-id="' + it.id + '" onclick="FIDS_MEDIA_PICKER._select(\'' + it.id + '\')" style="'
        + 'appearance:none;background:var(--console-card,#fff);border:1px solid var(--console-border);border-radius:8px;'
        + 'padding:0;cursor:pointer;overflow:hidden;text-align:left;transition:all .15s ease;display:flex;flex-direction:column;">'
        + thumb
        + '<div style="padding:8px 10px;font-size:11px;color:var(--console-text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (it.label || '(unlabeled)') + '</div>'
        + '</button>';
    }).join('');

    // Hover effect
    grid.querySelectorAll('.fmp-card').forEach(function(card) {
      card.addEventListener('mouseenter', function() { card.style.borderColor = 'var(--console-accent)'; card.style.transform = 'translateY(-1px)'; });
      card.addEventListener('mouseleave', function() { card.style.borderColor = 'var(--console-border)'; card.style.transform = 'none'; });
    });
  }

  function _select(itemId) {
    var lib = window.FIDS_MEDIA && window.FIDS_MEDIA.getLibrary && window.FIDS_MEDIA.getLibrary();
    var items = (lib && Array.isArray(lib.items)) ? lib.items : [];
    var item = items.find(function(x) { return x.id === itemId; });
    if (!item) return;
    var cb = _state.onPick;
    close();
    if (typeof cb === 'function') {
      try { cb(item); } catch (e) { console.error('[FMP] onPick threw:', e); }
    }
  }

  function _flashUpload(msg, kind) {
    var fl = document.querySelector('#fmpUploadFlash');
    if (!fl) return;
    var colors = { error: 'var(--console-danger)', success: 'var(--console-success)', info: 'var(--console-text-3)' };
    fl.style.color = colors[kind] || colors.info;
    fl.textContent = msg || '';
  }

  async function _submitUpload() {
    var opts = _state.options || {};
    var fileInput = document.querySelector('#fmpUploadFile');
    var labelInput = document.querySelector('#fmpUploadLabel');
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
      return _flashUpload('Pick a file first.', 'error');
    }
    var file = fileInput.files[0];
    var label = (labelInput && labelInput.value || '').trim() || file.name.replace(/\.[^.]+$/, '');

    // Optional type guard
    if (opts.type === 'image' && !/^image\//.test(file.type)) {
      return _flashUpload('This picker only accepts images.', 'error');
    }
    if (opts.type === 'video' && !/^video\//.test(file.type)) {
      return _flashUpload('This picker only accepts videos.', 'error');
    }

    _flashUpload('Uploading…', 'info');
    try {
      var item = await window.FIDS_MEDIA.uploadFile(file, label, opts.category || 'ads');
      _flashUpload('✓ Uploaded — pick it from the grid above.', 'success');
      fileInput.value = '';
      if (labelInput) labelInput.value = '';
      await _refreshGrid();
      // Auto-scroll to the new item if present
      setTimeout(function() {
        var card = document.querySelector('.fmp-card[data-item-id="' + item.id + '"]');
        if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 100);
    } catch (e) {
      _flashUpload('Upload failed: ' + (e.message || e), 'error');
    }
  }

  function close() {
    var modal = document.getElementById('fmpModal');
    if (modal) modal.style.display = 'none';
    _state.open = false;
    _state.onPick = null;
  }

  // ESC to close. v24232 — on the four boards fids-core.js loads before this
  // file, so the board (_fidsEscape) hears Esc first, closes this window
  // itself and marks the press used; this listener then leaves it alone and
  // does nothing. It only matters on a page that loads this file without
  // fids-core.js (none today), where it closes the picker and marks the press.
  document.addEventListener('keydown', function(e) {
    if (_state.open && e.key === 'Escape' && !e.defaultPrevented) { close(); e.preventDefault(); }
  });

  return { open: open, close: close, _select: _select, _submitUpload: _submitUpload };
})();

