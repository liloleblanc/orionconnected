# Orion Connected Airport Displays

Browser-based FIDS, GIDS, and BIDS displays for airport operations. The live
site is [fids.orionconnected.com](https://fids.orionconnected.com).

## Main screens

| Screen | Page | Purpose |
| --- | --- | --- |
| FIDS | `fids-current/fids.html` | Departures and arrivals board |
| GIDS | `fids-current/gids.html` | Gate-specific flight display |
| BIDS | `fids-current/bids.html` | Baggage carousel display |
| Airport Display Studio | `fids-current/studio/index.html` | The one designer, for FIDS, GIDS, BIDS, Check-in, and Baggage Ops — drag-and-resize modules, live data tokens, states, undo/redo; designs are saved for the airport and a TV plays the one its Screens line names (`studio/player.html`). The older Template Designer was retired in v24238: `/designer` lands here |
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

The private YQM data pilot is opt-in:

```text
http://127.0.0.1:8099/studio/?airport=yqm&data=pilot
```

That link reads the same shared flight router as the current displays, but it
has no publish or assignment path. The Studio labels operational data as
`READ-ONLY FLIGHTS`. If the router is unavailable, it visibly switches to
`PREVIEW FALLBACK` so sample data cannot be mistaken for a live feed. Ordinary
Studio links remain on preview data. Check-in and Baggage Ops stay visibly in
preview until their dedicated data contracts are connected.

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
wide, the top edge brings a slim menu bar with five things: the screen type
and the gate or belt (Display), the search box, Find a Flight (Search), the
Show only filters with Clear Filters (Board), and **Sign in** at the right
end, which opens the login dialog. The bar stays folded until the pointer
reaches the top edge, so a wall screen or a stream nobody touches never shows
it. They change that screen and its
address only (a board remembers its last screen type in that browser, as
before); nothing is sent anywhere. Everything else in the menu (the rest of
the bar, Customize, Operations with Override and Add flight, the Airport,
Media and Users tabs, the languages, view mode, orientation and Copy Screen
URL) is drawn only while someone is signed in. At 700 px and under a visitor
gets no menu bar.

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

Once signed in, move the pointer to the top edge for the menu bar.
Options → Sign out ends the session in every tab of this browser on that
address and reloads the screen signed out. A session lasts 24 hours. If the
server refuses a session (for example after its signing secret is replaced),
the next save signs that screen out and opens the login dialog.

Roles: Operations (Override, Add flight) and every setting a signed-out screen
shows need an operator or an admin; a viewer account is read-only. The look of
an airport (theme, colours, font, row size, weather icons, the bottom of the
board) is set on the settings page, settings.orionconnected.com, Look, by an
admin or an operator of that airport. Customize on a board keeps what belongs
to one screen.

What a signed-out screen shows:

- the airport look saved to the cloud, never a look kept in that browser. A
  signed-in screen shows the same look;
- settings kept in that browser (ticker text, gate blocks, middle-screen
  media, logo overrides, the media host, custom backgrounds, the Day and night
  schedule) only when an operator or admin saved them while signed in (a
  Designer template kept in a browser is read by nothing since v24238);
- gate overrides and added flights saved by an operator or admin, for the
  departure they were saved for, until 12 hours after its time.

Kept in the browser and applied whoever set them, on purpose: the board
languages (no risk, and the render checks set them), the console theme (the
menu only), the custom font files (they only register a font), the airport
override key (nothing writes it), the airline background slide, the city-code
accent and the last screen type (cosmetic or navigation only: no text, media
or flight data), and the logo size (owned by the one-size logos change). A
theme, colours or a board font kept in a browser are read by no board.

## Documentation

- [Current architecture](docs/ARCHITECTURE.md)
- [File map and naming rules](docs/FILE-MAP.md)
- [Cleanup record](docs/CLEANUP-REPORT.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Long-term design direction](docs/DESIGN-DIRECTION.md)
- [Flight webhook operations](docs/operations/flight-webhooks.md)
- [Studio private-pilot runbook](docs/operations/studio-pilot.md)
- [Asset library](docs/assets/logo-library.md)

## Safety

- Never commit API keys, passwords, JWT secrets, webhook secrets, or stream
  keys.
- Treat `fids-current/` as production: every file in it is public after a site
  deployment.
- Run the tests and asset check before publishing.
