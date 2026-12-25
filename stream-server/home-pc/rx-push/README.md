# Planes map: what the receiver hears, at acadiecentre.orionconnected.com

A small program on the home PC, `fids-rx-push`, sends the planes the ADS-B
receiver (`../receiver/`) hears to the board Worker, which shows them on a map:

**<https://acadiecentre.orionconnected.com/>**

Its first address, <https://adsb.orionconnected.com/>, shows the same map, so a
link already sent keeps working.

The map is **public but unlisted**: there is no login and no token, and anyone
who has the address may look. It is linked from nowhere, and every answer asks
search engines not to index it (`X-Robots-Tag: noindex`). It is English only:
it is not a passenger page.

## What is sent, and what never is

Every 30 seconds, or every 3 seconds while somebody has the map open (the
Worker says which in its answer), `fids-rx-push` reads
`/run/fids-receiver/aircraft.json` and sends a list of the planes whose
position the receiver heard **from the plane itself** in the last 30 seconds.
Positions worked out by multilateration (MLAT) or rebroadcast from the ground
(TIS-B, ADS-R) are left out. For each plane only: its ICAO address, flight
number, position (5 decimals), barometric altitude, ground speed, track,
climb rate, squawk (four octal digits, or nothing), emergency state, category
and the age of the position, plus registration, type and owner once looked up
(or `"lookup": "none"` when nobody knew the plane, so the map can say so).
An airline flight may also carry `rt`, where it comes from and where it is
going: `["YYZ", "YQM", "b"]`, two airport codes (IATA, or ICAO for an airport
with none) and where the route came from (`b` the Moncton airport board, `u`
the usual route of the flight number; see "Routes" below).

Under 18,000 ft (Canada flies flight levels from there up) a plane also
carries `alt_qnh`: its barometric altitude (`alt_baro`, read against the
standard 1013.25 hPa) read instead against the local altimeter setting, as
the altimeter in the cockpit reads it, to the nearest 25 ft. The local
setting is the median of the settings (`nav_qnh`) the planes under 18,000 ft
send, leaving out any outside 940 to 1060 hPa or within 0.5 of 1013.25 (the
flight levels' own). When no plane gives one (the only plane that sent it
landed or went out of range), the last one is held for 15 minutes, so the
heights do not jump by the whole correction from one list to the next; after
that, no `alt_qnh`. On a deep low (993 hPa) `alt_baro` reads about 550 ft too
high: a plane on final 1 nm out showed 1,100 ft. The map, and the height the
Worker gives the phone, show `alt_qnh` when there is one and `alt_baro`
otherwise; flight levels always come from `alt_baro`, which is sent as it
is, and every test the Worker makes on a height stays on it. The boards' air
traffic screen gets `alt_baro`: it tests a plane's height against the
heights of its landing fixes, which are pressure heights too.

With the list go four numbers, `airports` (for each airport code the routes
use, and no other: its city and its place to 2 decimals, as
`{"YYZ": ["Toronto", 43.68, -79.63]}`), and nothing else:

| Field | What it is | On the map |
|---|---|---|
| `heard` | the different planes heard directly in the last 24 hours | "Heard, 24 h" |
| `rate` | the messages the receiver decoded a minute over the last whole 10 minutes of its clock (a block from :00, :10, :20 and so on), rounded to the nearest 100; sent only for a block in which 3 or more planes were heard directly | "Signals/min" |
| `nopos` | how many other planes it heard directly in the last minute with no position the map may show (no position, or one over 30 s old) | "+ 3 heard without a position" under the list |
| `qnh` | the local altimeter setting the `alt_qnh` heights were read against (hPa, one decimal); sent only when there is one | the heights under 18,000 ft |

`nopos` is a number only: which planes they are is never sent. Planes heard
only through MLAT, TIS-B or ADS-R are not counted in it, as in `heard`. With
the receiver off, neither `rate` nor `nopos` is sent.

`rate` is worked out on the PC (`Rate` in `bin/fids-rx-push`); the receiver's
own message counter is never sent. With one plane heard, the change in that
counter between two lists 3 seconds apart would be that plane's own message
count, and how many of a plane's messages are decoded falls with its range
from the antenna, as its signal strength does. Over 10 minutes (about 140 km
of a jet's track) and 3 planes or more, rounded, it says how busy the
receiver was, not where it is.

Never sent: where the receiver is, the range and bearing of a plane from it
(`r_dst`, `r_dir`), the signal strength (`rssi`), message counts (the
receiver's counter or a plane's own), MLAT, TIS-B and ADS-R positions. The
map shows no range rings; the only distances on it are from Moncton airport
(YQM), or, when a viewer turns on "Near me", rough ones from that viewer.

One more list goes, to the map owner only: see "The private view" below.

"Near me" asks the viewer's browser for its location on a click, and only
then. The location stays in the page: it is never sent and never kept (not
even whether "Near me" was on: it is off again on every visit), no mark is
drawn for it and the map is never moved to it. A screenshot or a recording
of the list must not show where it was made either, and exact distances to
planes the map also shows would: three rows in whole km with a compass
point pin it to under a kilometre, and a list sorted by distance, with 25
planes, to a few hundred metres. So the page measures from the middle of
the square of the map 0.05 degrees on a side (about 5.5 by 4 km around
Moncton) that the viewer is in, never from the viewer; shows only bands
(under 10 km, 10–25, 25–50, 50–100, over 100 km) with no direction; and
puts the list in order by band, then by height, never by the distance
itself. For a viewer who stays put, however long the list is watched, it
tells no more than which square. It moves to the next square only once a
reading is about 1 km into it, so readings that waver on an edge do not
show where the edge is. A reading that says it is rougher than 3 km (a
desktop placed by its internet address can be tens of km out), or does not
say, is not used: before a good one, "Near me" goes off with a line saying
why; after one, the last good one stays. While it is on, a line next to the
button says to turn it off before sharing a screenshot. Used at home, that
square is the home's: turn "Near me" off before the map is shown to anyone.

The page also draws each plane's path while it is open (a thin line in the
plane's altitude colour, at most 900 points, gone when the plane leaves the
list), and puts a plane squawking 7500, 7600 or 7700 at the top of the list
with a red badge and a red ring on the map. Both come from the list above:
nothing more is sent for them.

With the stick unplugged or the receiver stopped there is no fresh
`aircraft.json`: the list goes out empty and the map says the receiver is off.
When nothing has arrived for 2 minutes (the PC off, or no internet) the map
says its data is old.

"Heard, 24 h" on the map counts the different planes heard directly in the
last 24 hours (kept in `heard.json`, so a restart does not reset it).

## Lookups

Each new plane is looked up once, one at a time, at most one a second, in the
background (a lookup never holds a push back): at hexdb.io by its ICAO address
(nothing else is sent), and, for a Canadian C-F or C-G address that hexdb does
not know, in Transport Canada's Canadian Civil Aircraft Register by the
registration Canada derives from the address (the register's own `Hex=` must
match). With the hexdb.io API key set (below), hexdb is asked at its v2
address with the key in the `X-API-Key` header; without it, or once hexdb
refuses the key (logged once), at the free v1 address. A plane nobody knows is
asked about again the next day, a lookup that got no answer after 10 minutes. The answers are kept in `lookups.json`. The
planes map on the Mac looks planes up the same way, so its `lookups.json` can
be a starting point (`--seed`, below).

An owner goes on the map only when it cannot be a private person
(`shown_owner` in `bin/fids-rx-push`):

- From the register: named only for a commercial or government registration;
  a private one shows as "Private owner". A person can hold a commercial
  registration, so one with no trade name is named only when the register's
  name reads as a company (Inc., Ltd., Ltée, an aviation word); otherwise no
  owner is shown, and the name is not kept.
- From hexdb.io, which gives no type of registration and lists private
  persons and their family trusts by name: shown only when the name says it
  flies for a living or for a government (an airline, an air force, an
  aviation company) and is not a trust or an estate. Any other hexdb owner is
  left out, so a person is never named.

This is decided each time the list is made, from what `lookups.json` holds, so
a seeded cache is covered too: the Mac map showed hexdb owners as given.

## Routes

Under an airline flight the map says where it comes from and where it is
going ("Toronto → Moncton", the codes in its title), in the plane's label
too, and, when the plane is picked, draws it: thin dashed great-circle lines
from the origin to the plane and from the plane to the destination, with a
dot and the city at each end. The map is never moved for it. A route comes
from one of two places, in this order (`Routes` in `bin/fids-rx-push`), and
never from anything the receiver measures. Correctness comes first: when it
is not sure, the map shows no route.

1. **The Moncton airport board** (`b`), the only source of a route to or from
   Moncton. At most once every 5 minutes, and only while an airline flight
   was heard in the last 10, the program reads the boards' own Moncton
   arrivals and departures, `/yqm/flights/arrivals` and
   `/yqm/flights/departures`, from the address the boards read flights from
   (`RX_BOARD_URL`, the fids-proxy Worker, set by `install.sh --board-url`;
   the Worker the list goes to has no such route): the answer the YQM boards
   read, kept at the edge, asked for with no key and no redirect followed.
   Reading it costs no flight provider anything: the boards read the same
   answer all the time. No other airport, and nothing else of that Worker.
   Without `RX_BOARD_URL` the board is off (the journal says so once, at the
   start) and no flight gets a route to or from Moncton. A cancelled or
   diverted row is never used, nor one the Worker only remembers. A callsign
   names a row as the boards' air traffic screen names one (`rowCallsigns`
   and `matchRow` in `fids-current/js/traffic.js`, with the callsign tables
   of `fids-core.js`, which tests keep the same): the flight number under the
   name of each operator of the row's airline (AC1986 flies as Rouge
   `ROU1986`, Jazz `JZA1986` or `JZA986`, PAL `PVL1986`) or the airline's own
   (`ACA1986`); an arrival from 30 minutes before now to 75 after, a
   departure from 60 minutes before to 20 after (the revised time when the
   board has one). The plane must agree with the row: an arrival only on the
   ground within 5 km of Moncton airport or in the air with its track within
   90 degrees of the course to it, a departure only on the ground there or in
   the air with its track within 90 degrees of the course away from it.
   Within 40 km of the field and below 10,000 ft the climb or descent decides
   instead (a circuit or base leg flies away from the field): an arrival
   unless it climbs more than 500 ft/min, a departure unless it comes down
   more than 500 ft/min. A through flight there is the arrival unless it
   climbs more than 500 ft/min. When
   the callsign names two rows that are the arrival and the departure of one
   through flight (PB923 Deer Lake, Moncton, Mont Joli), the arrival is taken
   while the plane is in the air heading for Moncton and the departure
   otherwise; any other two rows, or a row two planes of the list fly the
   callsign of, give no route. An arrival gives its origin to Moncton, a
   departure Moncton to its destination. A flight a board row names takes
   its route from the board or has none: never the usual route instead. When
   the board does not answer (a 404, say), the journal says so once.
2. **The usual route** of the flight number (`u`, shown with a "usual route"
   tag), from the [VRS standing data](https://github.com/vradarserver/standing-data)
   (CC0 1.0), for a flight no board row names, only when the plane's own
   position, height, track and climb rate fit one leg of it (`route_fit`):
   its position between the two ends along the leg and off it by at most
   12 % of its length (15 to 40 nautical miles), its track within 45 degrees
   of the direction to the leg's destination; and within 250 km of an end,
   on its way down to the destination (no higher than 3,500 ft plus 320 ft
   for each nautical mile from it, not climbing more than 500 ft/min, its
   track within 35 degrees of the direction to it) or up from the origin (the
   same height, not coming down more than 500 ft/min, its track within 50
   degrees of the direction away from it), and no lower than 250 ft for each
   nautical mile past 40 from that field (14,000 ft at most). On the ground,
   with no track or height, or near an end with no climb rate: no route.
   When no leg fits, or legs with different airports do: none either. **A
   usual route never names Moncton**: at cruise or early in its descent a
   plane bound for Moncton cannot be told from one bound for Fredericton,
   Saint John, Charlottetown or Sydney, so a stale Toronto to Moncton number
   flown to one of those would fit. A leg with Moncton at either end is never
   shown; only the board speaks for Moncton. A wrong route is worse than
   none.

No route at all for a plane with no callsign, a callsign that is not an
airline's (three letters, then 1 to 4 digits and one letter at most), an
airline the boards do not name (its three letters not in `CALLSIGN_TO_IATA`,
the boards' own table: an airline is named or left off), a business jet,
charter jet or military operator (`NO_ROUTE_OPERATORS`), a business jet or
executive type whatever its callsign (Challenger, Global, Citation, Learjet,
Gulfstream, Falcon, Phenom, Praetor, Legacy, Hawker, HondaJet, PC-12, King
Air), a plane an air force, navy, army, government or police owns, an
operator the standing data has no routes for, a plane whose callsign is its
registration, a plane of a private owner (`shown_owner` gives "Private
owner"), or a plane whose lookup has not answered yet. A private plane's
owner is still never shown.

The standing data comes from `raw.githubusercontent.com/vradarserver/standing-data`
and nowhere else, and only what the planes heard need: the routes file of
each airline heard (`routes/schema-01/A/ACA-all.csv`; a large airline has
none and its routes are split by the first digit of the flight number, as
`routes/schema-01/A/AFR-3.csv` for AFR342, and then only the file of the
flights heard is fetched) and the airports files of the airports on its
routes (`airports/schema-01/C/CY.csv`). At most one download every 10
seconds; a file is fetched again after a week while it is still needed, and
30 minutes after a download that failed (the copy before it is kept) or
that could not be saved (the copy fetched is used from memory). An airline
with neither file is asked about again after a week. The files are kept in
`/var/lib/fids-rx-push/vrs/`, with `index.json` saying when each was fetched.
In memory it keeps up to 24 routes files or 40,000 routes and 64 airports
files, but never lets go of one the planes heard need now, so none is read
again and again. The board and the downloads run in a thread of their own,
so neither ever holds a push back. A list over the 256 KB the Worker takes
leaves the routes out first.

## Where it goes

The PC sends to the board Worker at the address of it that ends in
`workers.dev` (the `orionconnected.com` addresses challenge programs that are
not browsers), with `Authorization: Bearer` and the push key:

| Request | Stored in the private R2 bucket `fids-private` |
|---|---|
| `POST /rx/push` (the list, at most 256 KB) | `rx/now.json`, and `rx/takeoffs.json` when the list holds a Moncton departure climbing away or an airline plane coming in to land there (callsigns and times only: the takeoff notes of the departures board, `TAKEOFFS` in `workers/home-planes.js`) |
| `PUT /rx/page` (this `planes.html`, at most 512 KB) | `rx/page.html` |
| `DELETE /rx/page` | removes `rx/page.html`, `rx/now.json` and `rx/takeoffs.json`: the takedown |

On both addresses, `/` serves `rx/page.html` and `/now.json` serves
`rx/now.json` (`workers/home-planes.js`). Besides what the page loads from
the site (Leaflet under `/mapcdn/`, the street map under `/tiles/osm/`, the
font under `/fonts/bricolage/`, the icon), every other path on these
addresses is a 404, and `fids-current/_headers` gives every page of the site
served there anyway (the static files, which the asset server answers before
the Worker runs) `Permissions-Policy: geolocation=()`. A browser grants a
location to a whole address: a viewer who allows one for "Near me" allows it
to the map and to nothing else of the site, whose board pages load scripts
from other hosts. The page is sent when the program
starts and whenever `/opt/fids-rx-push/planes.html` changes, so it is never in
the public site folder. The Worker keeps only the SHA-256 of the key
(`RX_PUSH_SHA256`). A wrong key gets the same answer as an address that does
not exist.

## Install

Once: the push key, entered hidden so it never lands in a command line or the
shell history:

```
sudo install -d -m 0755 /etc/fids-home
sudo bash -c 'umask 077; read -rsp "Push key: " K </dev/tty; echo; printf "%s\n" "$K" > /etc/fids-home/rx-push.key'
```

Then, from this directory, with the address of the board Worker that ends in
`workers.dev` (Cloudflare dashboard: Workers & Pages, `fids`, Settings,
Domains & Routes) and, for the routes to and from Moncton, `--board-url`:
the address the boards read flights from (the fids-proxy Worker), the one of
it that ends in `workers.dev` (Workers & Pages, `fids-proxy`, Settings,
Domains & Routes):

```
sudo bash install.sh --url https://THE-WORKERS-DEV-ADDRESS --board-url https://THE-PROXY-WORKERS-DEV-ADDRESS
```

`--board-url` is optional: without it the Moncton board is off and no flight
shows a route to or from Moncton (the usual routes elsewhere still show). It
can be given alone later. Both addresses are `https://` with no path and no
credentials, and are kept in `/etc/fids-home/rx-push.env` (`RX_PUSH_URL` and
`RX_BOARD_URL`; one given keeps the other), so later runs (after pulling
changes) are just `sudo bash install.sh`. `--seed lookups.json` copies
a lookup cache in before the start. Without the key file the installer installs
nothing and prints the two commands above.

## The private view

For the map's owner only, and nobody else who opens the map: the planes the
receiver hears **without a position** (no ADS-B position: an older transponder
that sends only its altitude and squawk, many light planes, helicopters and
military aircraft), listed under the map's own list. Tapping one draws a dashed
circle around Moncton airport with a label saying it is an estimate: the plane
is most likely somewhere in it. Its real position is not known.

The circle comes from how loud the plane is heard. `Reach` in
`bin/fids-rx-push` keeps, for each whole dB of signal (`rssi`, -50 to 0), the
distances from Moncton airport of the last 400 planes the receiver could place
heard that loud (one a plane a minute, from its own direct ADS-B position). A
plane with no position heard at -12 dB gets the radius that held 9 in 10 of the
placed planes heard at about -12 dB (borrowing from the bins either side when
one has fewer than 40), rounded up to 5, 10, 15, 20, 25, 30, 40, 50 km and so
on. Until enough planes are placed (an hour or two after a first start), the
row says so and no circle is drawn. Every distance is from the airport: the
receiver's own position is not known on the PC and is never worked out.
`reach.json` keeps the distances over a restart.

How it stays private:

- **The link.** `sudo new-map-link` (on the machine that runs the unit) makes a
  random key, sends only its SHA-256 to the site (`PUT /rx/viewer`, with the
  push key) and prints the link once:
  `https://acadiecentre.orionconnected.com/me#k=<key>`. The key is after `#`,
  which a browser never sends; the page at `/me` posts it in a form to `/me`,
  which sets an `HttpOnly`, `Secure`, `SameSite=Strict` cookie
  (`__Host-rxme`) for a year and goes on to the map. A wrong or old key, or a
  post from another site, is refused and leaves the cookie alone. The link is kept nowhere on the PC. A new link makes the
  old one stop working, on every device; `sudo new-map-link --forget` ends
  the private view everywhere. Open the same link on each device to use.
- **The list.** The PC sends it only while the Worker says the private view is
  open (`"me": true` in the push answer, from `rx/watch-me`, written when the
  cookie fetches `/now.json`). The Worker takes it out of the list before
  storing that (`rx/now.json` never holds it: the public map and the boards'
  Traffic screen read only that) and keeps it apart in `rx/near.json`, only
  while the private view is open. `/now.json` adds it (`me`, `unplaced`) only
  for the cookie of the current link.
- **What is in it:** for each plane its ICAO address, flight number, altitude
  (with `alt_qnh` as on the list), squawk, emergency state, category, seconds since it was last heard, the
  lookup, and `within` (the radius in km). Never the signal itself, a range or
  a bearing from the receiver. A route only from the Moncton board, and only
  when a single row names the flight and no other plane flies it: with no
  position, nothing can be checked against a usual route or settle a through
  flight. Its two cities go with it (`rtc`), never into the public airports.

## Day to day

| | |
|---|---|
| Its messages (one line per change, not per push) | `journalctl -u fids-rx-push` |
| Is it running | `systemctl status fids-rx-push` |
| Stop sending (the map stays up and says its data is old) | `sudo systemctl disable --now fids-rx-push` |
| Start again | `sudo systemctl enable --now fids-rx-push` |
| Take the map down and remove everything | `sudo bash install.sh --remove` |

`--remove` first stops the sender and deletes the page, the list and the
takeoff notes from the site (`fids-rx-push --takedown`, run with the unit's own key), then removes the
program, the unit, the address file and the lookup cache. When the takedown does
not go through (no internet) it stops there, so it can be run again. The key
file stays (`sudo rm /etc/fids-home/rx-push.key`).

## Change the push key

1. A new key, straight into the file, never shown:
   `sudo bash -c 'umask 077; openssl rand -hex 32 > /etc/fids-home/rx-push.key'`
2. Its SHA-256 (of the key as the program reads it, without the line end):
   `sudo python3 -I -c 'import hashlib; print(hashlib.sha256(open("/etc/fids-home/rx-push.key").read().strip().encode()).hexdigest())'`
3. Put that in `RX_PUSH_SHA256` in `workers/home-planes.js` and merge it; the
   site deploys from main.
4. Once the new Worker is live: `sudo systemctl restart fids-rx-push`. Between
   the deploy and the restart the pushes are refused and the map says its data
   is old.

The program logs the first 8 characters of its key's SHA-256 when it starts
(`journalctl -u fids-rx-push`), to compare with `RX_PUSH_SHA256`.

## hexdb.io API key

Since its terms of 30 Nov 2026, hexdb.io requires its Standard plan ($29 a year)
of any public-facing use, this map and the boards' Traffic screen included
(apps already using it had until 1 Jan 2027). The plan comes with an API key:

```bash
sudo set-hexdb-key
```

On the machine that runs the unit, it asks for the key hidden (paste, then Enter) and keeps it in
`/etc/credstore/hexdb.key`, root only. The unit imports it as the credential
`hexdb.key` (`ImportCredential=`), so it is never in a command line, the
environment or the journal. The unit reads it only at start, so the helper
restarts `fids-rx-push` when it runs; the program then says whether the key is
set. A new key: run it again. It refuses an empty paste and a key with an
invisible character in it (the program accepts printable ASCII only).

With the key, lookups go through an opener that follows no redirect: urllib
would copy the `X-API-Key` header onto a redirect to any host. A v2 answer
without a registration or a type is reported once in the journal, with its
field names, in case the v2 answer changes shape.

## Files

| Path on the PC | From |
|---|---|
| `/opt/fids-rx-push/bin/fids-rx-push` | `bin/` |
| `/opt/fids-rx-push/planes.html` | `planes.html` (the map page) |
| `/etc/systemd/system/fids-rx-push.service` | `systemd/` |
| `/etc/fids-home/rx-push.key` | the push key, root only (made by hand, above) |
| `/etc/fids-home/rx-push.env` | `RX_PUSH_URL`, written by `install.sh --url`, and `RX_BOARD_URL` (the address the boards read flights from: the fids-proxy Worker), written by `install.sh --board-url` |
| `/usr/local/sbin/set-hexdb-key` | `bin/set-hexdb-key` |
| `/usr/local/sbin/new-map-link` | `bin/new-map-link` (makes the private link) |
| `/etc/credstore/hexdb.key` | the hexdb.io API key, root only (`sudo set-hexdb-key`) |
| `/var/lib/fids-rx-push/` | `lookups.json`, `heard.json`, `reach.json` |
| `/var/lib/fids-rx-push/vrs/` | the VRS standing data files the routes come from (`routes-ACA.csv`, `routes-AFR-3.csv`, `airports-CY.csv` and so on) and `index.json` (when each was fetched) |

The unit runs as a throwaway user with `Nice=10`, a low CPU weight and 128 MB at
most, reads `/run/fids-receiver/` and can write only its own state folder. It
has no dependency on the receiver unit.

`/opt/fids-rx-push/bin/fids-rx-push --trim /run/fids-receiver/aircraft.json`
prints the list it would send now, without any network, lookup or route.

## Credits

The page says where what it shows comes from: aircraft details from
[hexdb.io](https://hexdb.io) and Transport Canada's Canadian Civil Aircraft
Register; routes from the [VRS standing data](https://github.com/vradarserver/standing-data)
(CC0 1.0, which asks for no credit; given anyway); the map from
OpenStreetMap contributors.
