# Orion Connected Airport Displays

Browser-based FIDS, GIDS, and BIDS displays for airport operations. The live
site is [fids.orionconnected.com](https://fids.orionconnected.com).

## Main screens

| Screen | Page | Purpose |
| --- | --- | --- |
| FIDS | `fids-current/fids.html` | Departures and arrivals board |
| GIDS | `fids-current/gids.html` | Gate-specific flight display |
| BIDS | `fids-current/bids.html` | Baggage carousel display |
| Airport Display Studio | `fids-current/studio/index.html` | The one designer: the flight list, the gate and the baggage belt on the real boards, and Check-in, Emergency and an empty screen (for a gate, a flight list, a belt or a counter) drawn part by part, with pieces that follow one flight (`js/studio-flight.js` has the gate boards' rules for them, `js/studio-city.js` their photos of the cities, `js/studio-aircraft.js` their names and pictures of the aircraft), the logos of the airport and of the company that runs the screens, several things kept together as a section, ready screens to begin with (`js/studio-templates.js`: lists of those same parts and their places, one or several screens each), sections and whole screens the airport keeps to start others from, live words, other looks at certain times, earlier versions and undo/redo. Designs are saved for the airport and a TV plays the one its Screens line names (`studio/player.html` for the drawn ones). It has one view: the second, full editor was retired after everything in it had its place here, and the older Template Designer in v24238 (`/designer` lands here) |
| Companion | `fids-current/app.html` | Phone-friendly passenger view |
| Rotator | `fids-current/rotate.html` | Unattended multi-screen rotation |

The public web root is `fids-current/`. Developer tools, tests, Worker source,
and documentation live outside that directory so they are not published as
static assets.

## Work locally

```bash
python3 -m http.server 8099 --directory fids-current
```

Then open `http://127.0.0.1:8099/gids.html?mode=live&ap=YQM&gate=4` for a
display or `http://127.0.0.1:8099/studio/` for the isolated Studio.
Use `http://127.0.0.1:8099/studio/?airport=yhz` to preview another airport's
isolated site context during local development.

The Studio shows example flights on the screens it draws, and says so under the
picture; only a TV (`studio/player.html?ap=YQM&design=...`) reads the live ones,
through the same shared flight router as the boards.

Useful checks:

```bash
npm test
npm run assets:check
```

Rebuild the browsable asset catalog after adding or removing artwork:

```bash
npm run assets:build
```

## Signing in (staff)

The boards show visitors, of the menu, only what moves them around the
boards and finds a flight, and the way in for staff. On a screen over 700 px
wide, the top edge brings a slim menu bar: the screen type and the gate or
belt (Display), the search box, Find a Flight (Search), the Show only filters
with Clear Filters (Board, on the departures and arrivals board), and
**Sign in** at the right end, which opens the login dialog. The bar stays
folded until the pointer reaches the top edge, so a wall screen or a stream
nobody touches never shows it. They change that screen and its address only
(a board remembers its last screen type in that browser, as before); nothing
is sent anywhere. At 700 px and under a visitor gets no menu bar.

To sign in, move the pointer to the top edge and click **Sign in** at the
right end of the bar, or add `login` to the address of any board (FIDS, GIDS
or BIDS); the login dialog opens on that screen:

```text
https://yqm.orionconnected.com/gids?gate=4&login
http://127.0.0.1:8099/gids.html?ap=YQM&gate=4&login
```

The older `live` (and `#live`) work the same way. The dialog opens on a
screen that is already signed in too, which is how a session the server no
longer accepts is replaced; once you sign in, the word leaves the address, so
a reload does not open the dialog again. On a screen with no address bar (a
kiosk with a keyboard), type the word `login` on the board, outside any
field. Sign-in belongs to the address it was made on, so sign in on the
address the screen shows. The entry page, `index.html?entry=1`, is the other
way in; it continues to the picker. A screen with neither an address bar nor
a keyboard can only be set up from another browser window on the same address.

Once signed in, move the pointer to the top edge for the menu bar. It holds
the Settings page link (in a new tab), Display (the screen type, the gate or
belt, air traffic and the airport), Operations (a test flight on the
departures board and a gate screen, a gate correction on a gate screen: only
for an admin, or an operator of the airport of the board), Board (Show only,
the languages, departures or arrivals, how the screen stands and Copy Screen
URL), Search, and **Sign out** at the right end, which ends the session in
every tab of this browser on that address and reloads the screen signed out.
On a screen of 700 px or less the same list comes down as a sheet. A session
lasts 24 hours. If the server refuses a session (for example after its
signing secret is replaced), the next save signs that screen out and opens
the login dialog.

Everything else is set on the settings page, settings.orionconnected.com: the
look of an airport (Look), its name, logo and dry dock (Airport), every TV and
what it shows, with which flights a departures board shows and the air
traffic screen (Screens), the library, the ads of each airline and of every
airline, the airline logos of the gates and the stock pictures (Media), and
who can sign in (People). An admin changes everything, an operator the
airports beside their name, and a viewer looks.

What a screen shows, signed in or not:

- the airport look saved to the cloud, never a look kept in that browser;
- what its line in the Screens list says (languages, departures or arrivals,
  which flights, how it stands, the gate blocks and the background), else the
  airport, else the usual. What the old board menu kept in one browser (gate
  blocks, backgrounds, middle-screen media and its framing, logo position
  and size) is read by no board since v24285;
- gate corrections saved by an admin or an operator of the airport, on every
  screen of the airport until the flight leaves, and test flights, on the TVs
  in the Screens list (and a signed-in screen) until their end time.

Kept in the browser and applied whoever set them, on purpose: the board
languages, how the screen stands and Show only (Board writes them in the
address too, for Copy Screen URL), the custom font files (they only register
a font), the city-code accent and the last screen type (cosmetic or
navigation only: no text, media or flight data). A theme, colours or a board
font kept in a browser are read by no board.

## Documentation

- [Current architecture](docs/ARCHITECTURE.md)
- [File map and naming rules](docs/FILE-MAP.md)
- [Cleanup record](docs/CLEANUP-REPORT.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Long-term design direction](docs/DESIGN-DIRECTION.md)
- [Flight webhook operations](docs/operations/flight-webhooks.md)
- [Asset library](docs/assets/logo-library.md)

## Safety

- Never commit API keys, passwords, JWT secrets, webhook secrets, or stream
  keys.
- Treat `fids-current/` as production: every file in it is public after a site
  deployment.
- Run the tests and asset check before publishing.
