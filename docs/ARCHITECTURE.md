# Current architecture

> **See also: [`OPERATIONS-BRIEF.md`](OPERATIONS-BRIEF.md)** — verified bindings,
> deploy/rollback commands, current security state, and the known traps.
> Several comments in the source contradict reality; the brief says which.


This document describes the system that is running now. The separate
[design-direction document](DESIGN-DIRECTION.md) describes the desired future
template-driven architecture.

## Runtime pieces

1. **Static display site** — everything under `fids-current/` is served by the
   `fids` Cloudflare Worker configured in `wrangler.jsonc`. `worker-entry.js`
   also provides same-origin map, weather, and fixed upstream routes.
2. **Flight-data Worker** — `workers/fids-proxy.js` contains authentication,
   AeroDataBox access, webhook handling, configuration, and media-library
   endpoints. It is a separate deployed Worker and is not governed by the root
   `wrangler.jsonc` file.
3. **Browser display engine** — `fids-current/js/fids-core.js` loads flight data,
   selects the current flight, and renders the flight, gate, and baggage views.
4. **Static assets** — aircraft art, logos, fonts, textures, and built-in media
   are served from `fids-current/`. The generated catalog is
   `fids-current/assets/asset-manifest.json`.
5. **Uploaded media and configuration** — uploaded items live behind the
   flight-data Worker. Some display choices also live in browser local storage.

## Request flow

```text
Display browser
  ├─ HTML/CSS/JS/images ──> fids.orionconnected.com (site Worker + assets)
  ├─ flight/config/media ─> fids-proxy Worker
  └─ maps/weather ────────> same-origin routes in worker-entry.js
```

## Active entry points

- `index.html` routes desktop users to the picker and mobile users to the
  companion app.
- `picker.html` selects FIDS, GIDS, or BIDS.
- `fids.html`, `gids.html`, and `bids.html` load the shared display engine.
- `studio/index.html` is the Display Studio, the one designer; `studio/player.html`
  plays a published design on a TV. The Template Designer (`designer.html`) was
  retired in v24238 and `/designer` redirects to the Studio (`worker-entry.js`).
- `menu.html` is the shared operator menu markup.
- `rotate.html` keeps unattended streaming displays rotating without cutting
  media mid-playback.

## Flight status rules

The status of a flight row (Scheduled, Delayed, Boarding, Departed, Landed and
the rest) comes from one set of rules: `adbStatus` and its helpers in
`fids-core.js`. `fids-current/js/flight-status.js` (v24291) is a token-for-token
copy of them that every screen loads (`window.FidsStatus`) and that the
flight-data Worker can import (CommonJS, no ESM). It also defines a stamp,
`row._st`: a small timeline of status codes with no clock inside it, so a row
judged once reads correctly at any later moment, and a screen uses it only when
it still matches the row it holds. It deals in the 14 status codes only; each
screen turns them into words in all nine languages. `tests/flight-status.test.js`
keeps the copy equal to `fids-core.js`.

Since v24292 the flight-data Worker stamps each row of the lists it shares
(`statusStampPayload` in `workers/fids-proxy.js`, inside `feedGuard`): the
registry's authority airports, Halifax and Orlando's own route. Moncton, Tampa,
Miami's own route and the other airports' own `{list}` routes are not stamped
yet. The boards (`fidsServedStatus` in `mapADB`), the phone app (`adbToCard`)
and the Studio TV player print the stamp, read at the proxy's clock
(`ocBrain.serverNow()` in `brain-ask.js`), and read it again on their own
redraw (board 30 s, phone 15 s, Studio 20 s), so a status turns with no new
list. A staff correction always wins over the stamp. A row with no good stamp
is judged by each screen's own rules, as before. `tests/one-status-per-row.test.js`
covers the Worker, the clock and the three screens.

Since v24294 Moncton is stamped too, where it is served: `GET /yqm/flights/*`
folds the rows cyqm.ca dropped (the memory), our own touchdown (FR24, arrivals)
and our own takeoff (the receiver's notes from the board site's
`/traffic/YQM/takeoffs`, departures; the answer says `X-Feed-Up: rx`, and the
page then skips its own fold), and stamps every row after those folds
(`yqmStampText`), reading each row with a token-for-token copy of the page's
`yqmToAdbFlight`. The shared copy stays cyqm.ca's own text. A page that knows a
touchdown or takeoff the answer lacks maps the row differently, refuses the
stamp and uses its own rules. The Moncton brain watches the folds of our own
data on its two copies (a touchdown, a stand, a takeoff), not the copies
themselves, and to see the takeoffs it reads the board site's takeoff notes:
the one request a brain makes (`yqmBrainFoldMark`). Tampa, Miami's own route
and the other airports' own `{list}` routes are still not stamped.
`tests/yqm-one-status.test.js` covers it.

## Known structural debt

The live renderer is still a large shared file and the display styling still
uses layered CSS. That is operational debt, but it is active code rather than
disposable clutter. Splitting it requires a staged migration with screenshot
and live-data regression testing; it should not be mixed into asset cleanup.
