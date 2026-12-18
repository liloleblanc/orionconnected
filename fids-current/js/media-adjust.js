/* ════════════════════════════════════════════════════════════════════════
   MEDIA ADJUST PANEL  (media-adjust.js)
   A self-contained overlay to preview and frame an uploaded ad/video the way
   it will appear in the gate ad box, then save fit / zoom / position.
   Opens via:  window.MediaAdjust.open(itemId)   — itemId is a LocalMedia id.
   Closes via: window.MediaAdjust.close()        — Esc on a board (v24232).
   Saves via:  window.LocalMedia.update(id, {fit,zoom,posX,posY})
   Isolated: touches nothing else. Safe to load after the others.
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // The gate ad box proportion (center panel). v24252 — the shape of the box
  // decides what Fill box and Zoom cut off, so the preview takes the shape of
  // the gate ad box (_boxSize): the one on this page when the window is opened
  // on a gate screen (#gateAdCarousel), else the one of a wall gate screen at
  // 1680 x 1050 (842 x 803). The old fixed 360 x 470 was the portrait column
  // of the layout before the v2 gate, and cropped the preview otherwise.
  // The box is never wider than the window it sits in: the window is
  // min(760px, 94% of the screen) wide, border-box, inside 22 px of padding and
  // a 1 px border, so on a phone (390 wide) the box takes the 320 px left and
  // keeps the shape, where 420 ran past the right edge of the screen.
  var BOX_MAX_W = 420, BOX_MAX_H = 470, BOX_MIN_W = 160, GATE_W = 842, GATE_H = 803;
  var DLG_MAX_W = 760, DLG_VW = 0.94, DLG_INSET = 2 * (22 + 1);
  function _boxSize() {
    var w = GATE_W, h = GATE_H;
    try {
      var el = document.getElementById('gateAdCarousel');
      var r = (el && el.getBoundingClientRect) ? el.getBoundingClientRect() : null;
      if (r && r.width >= 40 && r.height >= 40) { w = r.width; h = r.height; }
    } catch (e) {}
    var vw = Number(window.innerWidth) || 0;
    var room = vw > 0 ? Math.floor(Math.min(DLG_MAX_W, vw * DLG_VW) - DLG_INSET) : BOX_MAX_W;
    var k = Math.min(Math.max(BOX_MIN_W, Math.min(BOX_MAX_W, room)) / w, BOX_MAX_H / h);
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }

  function _item(id) {
    if (!window.LocalMedia || !window.LocalMedia.list) return null;
    var l = window.LocalMedia.list();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  // Allow-list the media URL before it ever reaches a .src / backgroundImage
  // sink. Only http(s), root-/path-relative, blob: and data:image|video URLs
  // are permitted; anything else (javascript:, vbscript:, data:text/html …)
  // is rejected to an empty string so it can never be reinterpreted as code.
  function _safeUrl(u) {
    if (typeof u !== 'string') return '';
    var s = u.trim();
    if (!s) return '';
    // Relative URLs (no scheme) are safe.
    if (/^(?![a-z][a-z0-9+.-]*:)/i.test(s)) return s;
    // Scheme-bearing URLs: only the known-safe schemes pass.
    if (/^https?:\/\//i.test(s)) return s;
    if (/^blob:/i.test(s)) return s;
    if (/^data:(image|video)\//i.test(s)) return s;
    return '';
  }

  function open(itemId) {
    var rec = _item(itemId);
    if (!rec) { console.warn('[MediaAdjust] item not found:', itemId); return; }

    // v24252 — WHAT THE GATE DOES WITH EACH SETTING, AND ONLY THAT.
    // renderGateAd (fids-core.js) applies Zoom only to an ad that fills the box
    // (Fill box, cover): a whole ad (contain) is always shown whole, so Zoom is
    // switched off here unless Fill box is picked, and the preview shows the
    // ad as the gate will. A YouTube video plays in its own player, whole, and
    // takes neither Fit nor Zoom nor position: those are hidden for it.
    var yt = _isYouTube(rec.url);
    // working copy
    var st = {
      fit: rec.fit === 'cover' ? 'cover' : 'contain',
      zoom: (typeof rec.zoom === 'number' && rec.zoom > 0) ? rec.zoom : 1,
      posX: (typeof rec.posX === 'number') ? rec.posX : 50,
      posY: (typeof rec.posY === 'number') ? rec.posY : 50,
      dwellMs: (typeof rec.dwellMs === 'number' && rec.dwellMs > 0) ? rec.dwellMs : 12000,
      order: (typeof rec.order === 'number') ? rec.order : 999
    };
    // a zoom kept with Whole ad never reached the gate: shown as it plays
    if (st.fit !== 'cover') st.zoom = 1;
    var isVideo = !yt && ((rec.url && /\.(mp4|webm|mov)(\?|$)/i.test(rec.url)) || rec.type === 'video');
    // Sanitize once; every media sink below uses this allow-listed value only.
    var mediaUrl = _safeUrl(rec.url);

    var bs = _boxSize(), BOX_W = bs.w, BOX_H = bs.h;
    var ov = document.createElement('div');
    ov.id = 'mediaAdjustOverlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(6,8,18,.78);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';

    ov.innerHTML =
      '<div style="box-sizing:border-box;background:#11151f;border:1px solid #2a3344;border-radius:14px;padding:22px;width:min(760px,94vw);max-height:92vh;overflow:auto;box-shadow:0 30px 80px rgba(0,0,0,.5);">'
      +   '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">'
      +     '<div style="color:#fff;font-size:16px;font-weight:700;">Adjust ad framing</div>'
      +     '<button id="maClose" style="appearance:none;background:#1c2536;color:#9fb0c8;border:1px solid #2a3344;border-radius:8px;padding:7px 12px;cursor:pointer;font-size:13px;">Close</button>'
      +   '</div>'
      +   '<div style="display:flex;gap:22px;flex-wrap:wrap;">'
      +     '<div style="flex:0 0 auto;">'
      +       '<div style="color:#7e8ca3;font-size:11px;text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px;">Preview (gate box)</div>'
      +       '<div id="maBox" style="box-sizing:border-box;width:' + BOX_W + 'px;height:' + BOX_H + 'px;background:#000;border-radius:8px;overflow:hidden;position:relative;border:1px solid #2a3344;"></div>'
      +     '</div>'
      +     '<div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:18px;">'
      +       '<div id="maYtNote" style="display:none;color:#cdd7e6;font-size:12px;line-height:1.5;background:#0c1018;border:1px solid #2a3344;border-radius:8px;padding:10px 12px;">'
      +         'A YouTube video plays whole in the gate box, in its own player, and the gate never cuts it: it plays to its end. Fit, Zoom and position do not apply to it; the play order does.'
      +       '</div>'
      +       '<div id="maFitRow">'
      +         '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:8px;">Fit</div>'
      +         '<div style="display:flex;gap:8px;">'
      +           '<button class="maFit" data-fit="contain" style="flex:1;appearance:none;border-radius:8px;padding:10px;cursor:pointer;font-size:12px;border:1px solid #2a3344;">Whole ad (contain)</button>'
      +           '<button class="maFit" data-fit="cover" style="flex:1;appearance:none;border-radius:8px;padding:10px;cursor:pointer;font-size:12px;border:1px solid #2a3344;">Fill box (cover)</button>'
      +         '</div>'
      +         '<div style="color:#6b7890;font-size:11px;margin-top:6px;">Contain shows the whole ad (may letterbox). Cover fills the box (may crop edges).</div>'
      +       '</div>'
      +       '<div id="maZoomRow">'
      +         '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:6px;">Zoom <span id="maZoomVal" style="color:#7e8ca3;font-weight:400;"></span></div>'
      +         '<input id="maZoom" type="range" min="1" max="2.5" step="0.05" style="width:100%;">'
      +         '<div id="maZoomHint" style="color:#6b7890;font-size:11px;margin-top:6px;line-height:1.5;"></div>'
      +       '</div>'
      +       '<div id="maPosXRow">'
      +         '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:6px;">Horizontal position</div>'
      +         '<input id="maPosX" type="range" min="0" max="100" step="1" style="width:100%;">'
      +       '</div>'
      +       '<div id="maPosYRow">'
      +         '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:6px;">Vertical position</div>'
      +         '<input id="maPosY" type="range" min="0" max="100" step="1" style="width:100%;">'
      +       '</div>'
      +       '<div style="display:flex;gap:14px;">'
      +         '<div style="flex:1;">'
      +           '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:6px;">Duration (seconds)</div>'
      +           '<input id="maDwell" type="number" min="2" max="600" step="1" style="width:100%;box-sizing:border-box;background:#0c1018;color:#fff;border:1px solid #2a3344;border-radius:8px;padding:9px;font-size:13px;">'
      +         '</div>'
      +         '<div style="flex:1;">'
      +           '<div style="color:#cdd7e6;font-size:13px;font-weight:600;margin-bottom:6px;">Play order</div>'
      +           '<input id="maOrder" type="number" min="1" max="99" step="1" style="width:100%;box-sizing:border-box;background:#0c1018;color:#fff;border:1px solid #2a3344;border-radius:8px;padding:9px;font-size:13px;">'
      +         '</div>'
      +       '</div>'
      // what the time does, the width of the column (it is several lines)
      +       '<div id="maDurHint" style="color:#6b7890;font-size:11px;margin-top:-8px;line-height:1.5;"></div>'
      +       '<div style="color:#6b7890;font-size:11px;margin-top:-8px;">Lower order plays first (1,2,3…). Accor still appears every 4th slide.</div>'
      +       '<div style="display:flex;gap:10px;margin-top:4px;">'
      +         '<button id="maReset" title="Fit, Zoom and position go back to the start: Whole ad, ×1, centred. Duration and play order stay as they are." style="appearance:none;background:#1c2536;color:#9fb0c8;border:1px solid #2a3344;border-radius:8px;padding:10px 14px;cursor:pointer;font-size:13px;">Reset framing</button>'
      +         '<button id="maSave" style="flex:1;appearance:none;background:#2f6df6;color:#fff;border:none;border-radius:8px;padding:10px 14px;cursor:pointer;font-size:13px;font-weight:600;">Save framing</button>'
      +       '</div>'
      +       '<div id="maMsg" style="color:#5fcf80;font-size:12px;min-height:16px;"></div>'
      +     '</div>'
      +   '</div>'
      + '</div>';

    ov.setAttribute('data-mbar-keep', '');   // v24223 — clicks in it keep the menu bar dropdown open
    document.body.appendChild(ov);

    var box = ov.querySelector('#maBox');
    var zoom = ov.querySelector('#maZoom');
    var posX = ov.querySelector('#maPosX');
    var posY = ov.querySelector('#maPosY');
    var zoomVal = ov.querySelector('#maZoomVal');
    var zoomHint = ov.querySelector('#maZoomHint');
    var fitBtns = ov.querySelectorAll('.maFit');
    var msg = ov.querySelector('#maMsg');

    // Zoom only with Fill box (the gate scales a cover ad alone)
    function syncZoom() {
      var on = st.fit === 'cover';
      if (!on) { st.zoom = 1; zoom.value = 1; }
      zoom.disabled = !on;
      zoom.style.opacity = on ? '' : '0.4';
      zoom.style.cursor = on ? '' : 'not-allowed';
      if (zoomHint) zoomHint.textContent = on
        ? 'Enlarges the ad inside the box. The more zoom, the more of its edges is cut off.'
        : 'Zoom works with Fill box only: a whole ad is always shown whole on the gate.';
    }

    // a YouTube video: no Fit, no Zoom, no position, nothing to reset
    if (yt) {
      ['#maFitRow', '#maZoomRow', '#maPosXRow', '#maPosYRow', '#maReset'].forEach(function (sel) {
        var n = ov.querySelector(sel);
        if (n) n.style.display = 'none';
      });
      var ytNote = ov.querySelector('#maYtNote');
      if (ytNote) ytNote.style.display = 'block';
      var saveBtn = ov.querySelector('#maSave');
      if (saveBtn) saveBtn.textContent = 'Save';
    }

    function renderPreview() {
      var posStr = st.posX + '% ' + st.posY + '%';
      // Build the preview with DOM nodes and set the media URL via the .src /
      // backgroundImage PROPERTIES — never string-interpolated into innerHTML —
      // so an operator-supplied URL can't be reinterpreted as markup.
      while (box.firstChild) box.removeChild(box.firstChild);
      var node;
      if (yt) {
        // its own player, whole: no picture of it is fetched here
        node = document.createElement('div');
        node.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#000;color:#cdd7e6;font-size:13px;text-align:center;padding:24px;box-sizing:border-box;';
        var mark = document.createElement('div');
        mark.style.cssText = 'width:72px;height:50px;border-radius:12px;background:#e62117;display:flex;align-items:center;justify-content:center;';
        var tri = document.createElement('div');
        tri.style.cssText = 'width:0;height:0;border-top:11px solid transparent;border-bottom:11px solid transparent;border-left:19px solid #fff;margin-left:4px;';
        mark.appendChild(tri);
        node.appendChild(mark);
        var cap = document.createElement('div');
        cap.textContent = (yt.ytType === 'playlist' ? 'YouTube playlist' : 'YouTube video') + ': shown whole, in its own player';
        node.appendChild(cap);
      } else if (isVideo) {
        node = document.createElement('video');
        node.autoplay = true; node.muted = true; node.loop = true;
        node.setAttribute('playsinline', '');
        node.src = mediaUrl ? encodeURI(mediaUrl) : '';
        node.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:' + st.fit
          + ';object-position:' + posStr + ';transform:scale(' + st.zoom + ');background:#000;';
      } else {
        node = document.createElement('div');
        node.style.cssText = 'position:absolute;inset:0;background:#000;background-size:'
          + (st.fit === 'cover' ? 'cover' : 'contain')
          + ';background-position:' + posStr + ';background-repeat:no-repeat;transform:scale(' + st.zoom + ');';
        node.style.backgroundImage = mediaUrl ? 'url("' + encodeURI(mediaUrl) + '")' : 'none';
      }
      box.appendChild(node);
      zoomVal.textContent = '×' + st.zoom.toFixed(2);
      fitBtns.forEach(function (b) {
        var on = b.getAttribute('data-fit') === st.fit;
        b.style.background = on ? '#2f6df6' : '#1c2536';
        b.style.color = on ? '#fff' : '#9fb0c8';
      });
    }

    // init control values
    zoom.value = st.zoom; posX.value = st.posX; posY.value = st.posY;
    var dwellEl = ov.querySelector('#maDwell');
    var orderEl = ov.querySelector('#maOrder');
    dwellEl.value = Math.round(st.dwellMs / 1000);
    orderEl.value = (st.order === 999 ? '' : st.order);
    dwellEl.addEventListener('input', function () {
      var s = parseInt(dwellEl.value, 10);
      if (isFinite(s) && s > 0) st.dwellMs = Math.max(2000, Math.min(600000, s * 1000));
    });
    // v24252 — WHAT THE TIME DOES ON THE GATE (fids-core.js, v24240: a video
    // is never cut). A picture stays this long. A video (a file or YouTube)
    // plays to its end when the time is up, held 10 minutes at most past it
    // (FIDS_AD_VIDEO_CAP_MS); with Loop off (the Loop box when the address is
    // added) its end ends the turn, with Loop on it plays again until the time
    // is up. A YouTube live stream has no end: the time is its turn. Use full
    // length needs the length of a video file, read here from the file;
    // YouTube does not give it here, and a picture has none.
    var durHint = ov.querySelector('#maDurHint');
    function _fmt(sec){ var m=Math.floor(sec/60), s2=Math.round(sec%60); return (m?m+'m ':'')+s2+'s'; }
    var loopSays = rec.loop ? ' Loop is on for this one.' : ' Loop is off for this one: it plays once.';
    if (yt && durHint) {
      durHint.textContent = 'The gate never cuts a video: it plays to its end, up to 10 minutes past this time. With Loop on, it plays again until this time is up. This time is also used when YouTube does not say how long the video is (a live stream).' + loopSays;
    } else if (!isVideo && durHint) {
      durHint.textContent = 'How long the picture stays on the gate: 2 to 600 seconds. Use full length is for video files only.';
    }
    if (isVideo && durHint) {
      // Build the hint with DOM nodes / textContent only — never innerHTML —
      // so detected media metadata can't be reinterpreted as markup. The
      // full length goes on a line of its own, under what the time does.
      durHint.textContent = 'The gate never cuts a video: it plays to its end, up to 10 minutes past this time. With Loop on, it plays again until this time is up.' + loopSays;
      var _probe = document.createElement('video');
      _probe.preload = 'metadata'; _probe.muted = true; _probe.src = mediaUrl ? encodeURI(mediaUrl) : '';
      _probe.addEventListener('loadedmetadata', function () {
        var dur = Number(_probe.duration);
        if (isFinite(dur) && dur > 0) {
          var full = Math.ceil(dur);
          var line = document.createElement('div');
          line.id = 'maFullLen';
          line.style.marginTop = '4px';
          line.appendChild(document.createTextNode('Full length: '));
          var b = document.createElement('b');
          b.style.color = '#cdd7e6';
          b.textContent = _fmt(dur);
          line.appendChild(b);
          line.appendChild(document.createTextNode(' '));
          var ufBtn = document.createElement('button');
          ufBtn.type = 'button';
          ufBtn.textContent = 'Use full length';
          ufBtn.style.cssText = 'margin-left:6px;appearance:none;background:#1c2536;color:#7fd0ff;border:1px solid #2a3344;border-radius:6px;padding:3px 8px;cursor:pointer;font-size:11px;';
          ufBtn.addEventListener('click', function () {
            st.dwellMs = Math.max(2000, Math.min(600000, full * 1000));
            dwellEl.value = full;
          });
          line.appendChild(ufBtn);
          durHint.appendChild(line);
        }
      });
    }
    orderEl.addEventListener('input', function () {
      var o = parseInt(orderEl.value, 10);
      st.order = isFinite(o) ? o : 999;
    });

    fitBtns.forEach(function (b) {
      b.addEventListener('click', function () { st.fit = b.getAttribute('data-fit'); syncZoom(); renderPreview(); });
    });
    zoom.addEventListener('input', function () { if (st.fit !== 'cover') { syncZoom(); return; } st.zoom = parseFloat(zoom.value); renderPreview(); });
    posX.addEventListener('input', function () { st.posX = parseInt(posX.value, 10); renderPreview(); });
    posY.addEventListener('input', function () { st.posY = parseInt(posY.value, 10); renderPreview(); });

    // v24252 — it puts back the framing alone, and says so
    ov.querySelector('#maReset').addEventListener('click', function () {
      st.fit = 'contain'; st.zoom = 1; st.posX = 50; st.posY = 50;
      zoom.value = 1; posX.value = 50; posY.value = 50;
      syncZoom();
      renderPreview();
      msg.style.color = '#9fb0c8';
      msg.textContent = 'Framing reset: Whole ad, zoom ×1, centred. Duration and play order are as they were. Press Save framing to keep it.';
    });

    ov.querySelector('#maSave').addEventListener('click', function () {
      if (window.LocalMedia && window.LocalMedia.update) {
        window.LocalMedia.update(itemId, { fit: st.fit, zoom: st.fit === 'cover' ? st.zoom : 1, posX: st.posX, posY: st.posY, dwellMs: st.dwellMs, order: st.order });
        msg.style.color = '#5fcf80';
        msg.textContent = yt ? 'Saved. The gate display will use this order and time.' : 'Saved. The gate display will use this framing.';
        setTimeout(close, 900);
      } else {
        msg.style.color = '#e06666';
        msg.textContent = 'Could not save (LocalMedia.update unavailable).';
      }
    });

    function close() { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.querySelector('#maClose').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });

    syncZoom();
    renderPreview();
  }

  // v24252 — a YouTube address (a video or a playlist), read as the gate reads
  // it (LocalMedia.parseUrl); null for any other address
  function _isYouTube(u) {
    try {
      if (window.LocalMedia && typeof window.LocalMedia.parseUrl === 'function') {
        var k = window.LocalMedia.parseUrl(u);
        return (k && k.source === 'youtube') ? k : null;
      }
    } catch (e) {}
    return /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)\//i.test(String(u || '')) ? { source: 'youtube', ytType: /[?&]list=/.test(String(u)) && !/[?&]v=/.test(String(u)) ? 'playlist' : 'video' } : null;
  }

  // v24232 — closed from outside as its Close button closes it: Esc on a
  // board (_fidsEscape in fids-core.js) closes the framing window and keeps
  // the person on the board. Every copy goes, so no dark layer is left.
  function closeAll() {
    var all = document.querySelectorAll('#mediaAdjustOverlay');
    for (var i = 0; i < all.length; i++) {
      if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
    }
  }

  window.MediaAdjust = { open: open, close: closeAll };
})();
