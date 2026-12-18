/* ───────────────────────────────────────────────────────────────────────────
 * UI OPTIONS — in-app display options (decoration layer)
 *
 * This file must load AFTER js/fids-core.js.
 *
 * v24234 — THE TYPED TICKER MESSAGE IS GONE. Until v24234 the old menu let
 * staff type one message for the scrolling bar (Customize, Ticker Message).
 * It was kept in that one browser (fids_ticker_custom), in one language, and
 * replaced the nine-language ticker there for every airport opened in it,
 * while every other TV went on without it. The ticker messages of an airport
 * are picked on the settings page now, from ready-made ones written in all
 * nine board languages, and kept in the airport record (tickerMessages, read
 * by updateTicker in fids-core.js on every departures and arrivals board of
 * the airport). A message typed before v24234 stays where it was kept in the
 * browser, and is shown nowhere: nothing here reads it or wraps the ticker.
 *
 * What is left: UIOptions.applyTicker, which draws the ticker again (the
 * board calls it when someone signs in or out).
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  // Draw the ticker again, from the airport record and the board languages.
  function applyTicker() {
    try { if (typeof window.updateTicker === 'function') window.updateTicker(); } catch (e) {}
  }

  window.UIOptions = {
    applyTicker: applyTicker
  };
})();
