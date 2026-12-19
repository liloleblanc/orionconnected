# Airline marks and colours: where each came from

The rule for an airline mark on the boards: it comes from the airline itself (its own
website, its own press or brand kit, or a file its own site serves), it is used as served,
and its colours are read off the airline's live site (a design token outranks a PDF). No
logo-collection site, no encyclopaedia, no redrawn mark. An airline whose own site gives no
usable mark gets no mark, and is listed at the foot of this page with the reason.

Every file below was fetched with plain requests on 2026-11-18. A vector file was cleaned
before filing: no script, no outside reference, no `<style>` block (each fill is written on
its own shape), path data untouched. A tile is the airline's own paths on an opaque ground
the same site paints behind them. Marks are loaded as image files, never pasted into a page.
`tests/charter-marks-brand.test.js` holds the files and the table rows to this record.

The first build of these files was lost before it was pushed. Each file installed here was
rebuilt from the record of that day, and its SHA-256 equals the one written down then.

## Installed

| Code | Airline | File in `fids-current/logos/` | Taken from | What it is |
| --- | --- | --- | --- | --- |
| BBQ | Eastern Air Express | `airlines/us-regional/eastern-air-express-emblem.png` | `goeasternair.com/wp-content/uploads/2024/04/cropped-Screenshot-2024-04-15-at-3.42.12%E2%80%AFPM.png` (the site icon, 512 px; the file name holds a narrow no-break space before PM, written here as `%E2%80%AF`: with a plain space the address answers 404) | The emblem alone: a whole square of its bands (navy `#020C3C`, sky blue `#7DB2C2`, gold `#F2B743`, white, as the picture paints them). A bitmap, the only form the site serves; metadata chunks removed, pixels untouched. The site's own photograph `Eastern-737.jpg` shows this emblem on an Eastern Air Express 737. Its navy band is the navy of the airline's own card, so the Welcome card and the phone header type the name alone, and the Your Aircraft panel of its gate is the flat grey `#444645`, which that band stands clear of. The address `easternairexpress.com` belongs to another company of a like name: nothing was taken from it. |
| LF | Contour Airlines | `airline-tiles/VTE.svg` | `www.contourairlines.com/templates/hititcs/images/logo_header.svg` (the emblem group of the header logo) | Its emblem on the navy `#003082` of its header bar. The file replaces a tile of the same drawing whose origin was not recorded and whose list row named another airline, Vietravel. VTE is the ICAO designator of Contour. |
| AN | Advanced Air | `airlines/us-regional/advanced-air-emblem.png` | `flyadvancedair.com/wp-content/uploads/2024/06/Advanced-Air-Site-Icon.png` | Its site icon: the white winged A on its slate blue `#313E64`. A bitmap; metadata removed. |
| AN | Advanced Air | `airlines/us-regional/advanced-air-symbol-blue.png` | `flyadvancedair.com/wp-content/uploads/2024/04/Advanced-Air-Brand-Symbol-Blue@4x.png` | The winged A in one navy on a clear ground, for a white disc. Served by the airline's site beside its white twin; no page read that day links it. |
| H2, H8 | Sky Airline (Chile, Peru) | `airline-tiles/SKU.svg` | `www.skyairline.com`: the logo its header draws on violet, `sky-logo-white.svg`, at the address the airline's content endpoint gives (`butter-cache-bl.skyairline.com/v1/page?name=header`, field `sky_logo_white`: `cdn.buttercms.com/cache=expiry:31506000/3NEUXDKARdO0vOpV8Dwp`) | The chevron of that logo, its one path as served, green `#46DC28`, on the violet `#50015C` of the header it is drawn on (`--primary800`). The Peru and Chile header pages name the same two logo files, so both codes wear it. The file replaces a tile of unrecorded origin that was neither the shape nor the colours of the site (ground `#59237F`, chevron `#5DBC5E`). |

| File | SHA-256 |
| --- | --- |
| `eastern-air-express-emblem.png` | `caadd070f7563a09fac7641fed587340bb896615333fadbc1afef5448d81e4af` |
| `advanced-air-emblem.png` | `6368d1050d57a88ac57faaf1ce1521d02f3e60545bb2437326291f8ee9d71d04` |
| `advanced-air-symbol-blue.png` | `e5a7401b93583f9c28e78dcb38ea728b524d8addf89777cee0256bcb1e442348` |
| `VTE.svg` | `5571af2fd51c6ac05bdffde0b5436c7752d0596d270b4fd3d15bbef6464aed7b` |
| `SKU.svg` | `709e22e2ce5048343a5d28b1ee22451fd8183cac507be9a4279fe6f41bda4faf` |

## Colours

| Code | Values | Read from |
| --- | --- | --- |
| BBQ | navy `#010F3C`, sky blue `#68B1CD`, gold `#FFB340`, white type on the navy, pale blue grey `#E2E5ED` | `goeasternair.com`, its unified stylesheets (footer, buttons, sub-headings, footer headings, the tiles of its logo grid). Its Welcome card is that one navy from end to end: the site states no darker step. The sky blue of the badges is the stated value; the band of the emblem picture measures `#7DB2C2`, 4 from it by CIEDE2000. |
| LF | navy `#003082` (the accent and the tabs), blue `#005EB8`, sky blue `#0097D9`, deep navy `#001871`, pale `#F3F5F8` | `www.contourairlines.com/templates/hititcs/css/template.css` |
| AN | deep blue `#0C233F`, slate blue `#313E64`, midnight `#0A1423`, sky blue `#97BEE5`, pale `#EEF2F7` | `advancedairlines.com/wp-content/themes/advanced-air-child/css/homepage.css` |
| H2, H8 | violet `#50015C` (the ground of the tile, and through it the colour of the gate) | `www.skyairline.com`, the root tokens of its design system (`--primary800`). No row in the colour tables yet: its bar and its Welcome card are the house defaults. |

## Found, and waiting for their files

Marks read on 2026-11-18 whose whole file was not kept in the record of that day. They are not
installed and not redrawn. The address and the checksum of each are kept here, so a file taken
again from the airline can be proved to be the same one.

| Code | Airline | Address | MD5 of the file as served |
| --- | --- | --- | --- |
| G6 | GlobalX Airlines | `globalxair.com/wp-content/uploads/2025/01/X-blue-2.svg` (its brush X, one path, blue `#0096DB`) | `a8dd678d8008f03c6e51e2cb39d89db0` |
| WL, WAL | World Atlantic Airlines | `www.flywaa.com/waa-isotype.svg` (its emblem) | `37b12597f0fc9750bb6d0435d535a75c` |
| WL, WAL | World Atlantic Airlines | `www.flywaa.com/waa-imagotype.svg` (its lettering for light grounds) | `b609480cd59aceea3af1a7fc588fa326` |
| WL, WAL | World Atlantic Airlines | `www.flywaa.com/waa-imagotype-white.svg` (its lettering for dark grounds) | `3450e47e59c5e40364e0786b2256d3c4` |
| 4T | Rise Air | `riseair.ca`, the logo drawn inline in its header (the goose) | `52116916d0cff9546f178a8ac90f3ca0` |
