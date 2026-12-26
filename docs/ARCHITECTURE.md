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
registry's authority airports, Halifax and Orlando's own route (Moncton since
v24294, the airports' own `{list}` routes and Miami since v24295, below). The
boards (`fidsServedStatus` in `mapADB`), the phone app (`adbToCard`)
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
the one request a brain makes (`yqmBrainFoldMark`).
`tests/yqm-one-status.test.js` covers it.

Since v24295 the airports' own `{list}` routes are stamped too, inside
`feedGuard`: Montreal-Trudeau, Saint-Hubert, Billy Bishop, LaGuardia, JFK and
Newark, and Toronto Pearson's code path (its feed refuses our reader today, so
that path is tested from captures only). Each route hands its airport code to
`feedGuard`, and `statusStampPayload` passes it to `ownRouteStampRows`. That
builds each list as the page's `_adbFetchRaw` builds it (`OWN_ROUTE_VIEWS`:
the same direction filter, the same operator pick on the Port Authority lists),
reads each row with token-for-token copies of the page adapters, takes the
margin over that list and puts the stamp on the raw row. The adapters pass
`_st` on, and a row the page drops carries none. Miami is stamped where the
board site answers `/miafids` (`worker-entry.js`, `miaStampList`), with one
memo per direction keyed by Miami's text. The Worker reads the Eastern offset
from its existing time-zone helper (`fidsEasternOffset` on `tzOffsetAt`), with
no new Intl line. A page older than v24295 drops the stamp in its adapters and
uses its own rules. Tampa is still not stamped. `tests/own-route-status.test.js`
covers it.

Since v24296 the Worker also remembers gate changes, once (`gateMovePayload`,
right after the stamp in `feedGuard`). A screen used to tell a gate change only
by comparing the lists it fetched itself (`trackGateChanges`), so a screen that
loaded or restarted after a move never knew of it, and two screens could
disagree. The Worker holds the shared copy before and the new one at each
write, compares the departures as a screen does (number and scheduled time; a
dash is no gate; a blank keeps the last gate; a departed, cancelled or
airborne word, or a runway time, ends the memory; two rows under one key that
differ are left out) and puts `_gt` on the departure:
`{ v: 1, d: "dep", g, l, t, at }`, the gate now, up to four gates it was moved
away from with the moment it left each, and the last of those moments. The
moment is the share interval after the copy before (`gateMoveAt`), so two
isolates write the same text. It covers the registry lists (`"win"`), Orlando's
`{departures}` and the own `{list}` routes of Toronto, Montreal-Trudeau,
Saint-Hubert, Billy Bishop, LaGuardia, JFK and Newark (read through
`OWN_ROUTE_VIEWS`); not Moncton, Miami, Tampa or a fast path. The adapters
pass `_gt` on; `mapADB` keeps it out of sight on the row (`fidsGateMoveSource`)
and `trackGateChanges` merges it into the record of the screen
(`fidsServedGateMove`, `_gateServedRecord`): it must name the gate of the row
now (a staff correction the Worker never saw wins), the gates are a union, a
record already at that gate keeps its clock, and a gate left before the row
came into the hours of the board is left out. A served move carries `srvAt`,
the Worker moment, and the NEW GATE badge counts its 15 minutes on the Worker
clock (`FidsStatus.now`), so every screen turns it off together. Records now
carry their airport (`ap`): the moves of another airport open in the same
browser are kept, not purged, and are not offered to this airport's gate
screens. A page older than v24296 drops the field in its adapters.
`tests/gate-move-served.test.js` covers it.

## Known structural debt

The live renderer is still a large shared file and the display styling still
uses layered CSS. That is operational debt, but it is active code rather than
disposable clutter. Splitting it requires a staged migration with screenshot
and live-data regression testing; it should not be mixed into asset cleanup.
