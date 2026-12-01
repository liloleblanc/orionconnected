# Orion Connected Airport Displays

Browser-based FIDS, GIDS, and BIDS displays for airport operations. The live
site is [fids.orionconnected.com](https://fids.orionconnected.com).

## Main screens

| Screen | Page | Purpose |
| --- | --- | --- |
| FIDS | `fids-current/fids.html` | Departures and arrivals board |
| GIDS | `fids-current/gids.html` | Gate-specific flight display |
| BIDS | `fids-current/bids.html` | Baggage carousel display |
| Airport Display Studio | `fids-current/studio/index.html` | Isolated designer for FIDS, GIDS, BIDS, Check-in, and Baggage Ops — drag-and-resize modules, live data tokens, states, undo/redo, and local-only display staging |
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

The boards show visitors no menu and no login button: the public streams
show the boards, and a visitor has nothing to sign in to. Everything in the
menu (the menu bar, Customize, Operations with Override and Add flight, the
Airport, Media and Users tabs) is drawn only while someone is signed in.

To sign in, add `login` to the address of any board (FIDS, GIDS or BIDS); the
login dialog opens on that screen:

```text
https://yqm.orionconnected.com/gids?gate=4&login
http://127.0.0.1:8099/gids.html?ap=YQM&gate=4&login
```

The older `live` (and `#live`) work the same way. Sign-in belongs to the
address it was made on, so sign in on the address the screen shows. The entry
page, `index.html?entry=1`, is the other way in; it continues to the picker.

Once signed in, move the pointer to the top edge for the menu bar.
Options → Sign out ends the session in this browser and reloads the screen
signed out. A session lasts 24 hours.

What a signed-out screen shows:

- the airport look saved to the cloud, never a look kept in that browser;
- settings kept in that browser (ticker text, gate blocks, middle-screen
  media, logo overrides, the media host, custom backgrounds) only when they
  were saved while someone was signed in;
- gate overrides and added flights saved while signed in, until the end of
  the day they were saved on.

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
