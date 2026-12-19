# Airline marks and colours: where each came from

Two kinds of art are recorded here, each under its own rule:

1. art taken from the own site of the airline: Eastern Air Express, Contour, Advanced Air, Sky, GlobalX,
   World Atlantic and Rise Air;
2. art supplied for the boards as finished drawings: Cape Air, Lufthansa City Airlines, Denver Air
   Connection, and the hundredth year of Lufthansa.

## 1. Taken from the own site of the airline

The rule for an airline mark on the boards: it comes from the airline itself (its own
website, its own press or brand kit, or a file its own site serves), it is used as served,
and its colours are read off the airline's live site (a design token outranks a PDF). No
logo-collection site, no encyclopaedia, no redrawn mark. An airline whose own site gives no
usable mark gets no mark, and is listed at the foot of this page with the reason.

Every file of this part was fetched with plain requests on 2026-11-18. A vector file was cleaned
before filing: no script, no outside reference, no `<style>` block (each fill is written on
its own shape), path data untouched. A tile is the airline's own paths on an opaque ground
the same site paints behind them. Marks are loaded as image files, never pasted into a page.
`tests/charter-marks-brand.test.js` holds the files and the table rows to this record.

The first build of these files was lost before it was pushed. Each file installed here was
rebuilt from the record of that day, and its SHA-256 equals the one written down then. For GlobalX,
World Atlantic and Rise Air the files of the airlines were fetched again on 2026-12-19: their MD5
equals the MD5 of 2026-11-18 (the third table), and so do the tiles and the lettering built from them.

### Installed

| Code | Airline | File in `fids-current/logos/` | Taken from | What it is |
| --- | --- | --- | --- | --- |
| BBQ | Eastern Air Express | `airlines/us-regional/eastern-air-express-emblem.png` | `goeasternair.com/wp-content/uploads/2024/04/cropped-Screenshot-2024-04-15-at-3.42.12%E2%80%AFPM.png` (the site icon, 512 px; the file name holds a narrow no-break space before PM, written here as `%E2%80%AF`: with a plain space the address answers 404) | The emblem alone: a whole square of its bands (navy `#020C3C`, sky blue `#7DB2C2`, gold `#F2B743`, white, as the picture paints them). A bitmap, the only form the site serves; metadata chunks removed, pixels untouched. The site's own photograph `Eastern-737.jpg` shows this emblem on an Eastern Air Express 737. Its navy band is the navy of the airline's own card, so the Welcome card and the phone header type the name alone, and the Your Aircraft panel of its gate is the flat grey `#444645`, which that band stands clear of. The address `easternairexpress.com` belongs to another company of a like name: nothing was taken from it. |
| LF | Contour Airlines | `airline-tiles/VTE.svg` | `www.contourairlines.com/templates/hititcs/images/logo_header.svg` (the emblem group of the header logo) | Its emblem on the navy `#003082` of its header bar. The file replaces a tile of the same drawing whose origin was not recorded and whose list row named another airline, Vietravel. VTE is the ICAO designator of Contour. |
| AN | Advanced Air | `airlines/us-regional/advanced-air-emblem.png` | `flyadvancedair.com/wp-content/uploads/2024/06/Advanced-Air-Site-Icon.png` | Its site icon: the white winged A on its slate blue `#313E64`. A bitmap; metadata removed. |
| AN | Advanced Air | `airlines/us-regional/advanced-air-symbol-blue.png` | `flyadvancedair.com/wp-content/uploads/2024/04/Advanced-Air-Brand-Symbol-Blue@4x.png` | The winged A in one navy on a clear ground, for a white disc. Served by the airline's site beside its white twin; no page read that day links it. |
| H2, H8 | Sky Airline (Chile, Peru) | `airline-tiles/SKU.svg` | `www.skyairline.com`: the logo its header draws on violet, `sky-logo-white.svg`, at the address the airline's content endpoint gives (`butter-cache-bl.skyairline.com/v1/page?name=header`, field `sky_logo_white`: `cdn.buttercms.com/cache=expiry:31506000/3NEUXDKARdO0vOpV8Dwp`) | The chevron of that logo, its one path as served, green `#46DC28`, on the violet `#50015C` of the header it is drawn on (`--primary800`). The Peru and Chile header pages name the same two logo files, so both codes wear it. The file replaces a tile of unrecorded origin that was neither the shape nor the colours of the site (ground `#59237F`, chevron `#5DBC5E`). |
| G6 | GlobalX Airlines | `airline-tiles/GXA.svg` | `globalxair.com/wp-content/uploads/2025/01/X-blue-2.svg` | Its brush X, one path, blue `#0096DB`, on white: the X alone on white is the icon of its investor site. The file is served by the site; its home page does not link it (the icon of that site is another shape, a tail fin). |
| WL, WAL | World Atlantic Airlines | `airline-tiles/WAL.svg` | `www.flywaa.com/waa-isotype.svg` | Its emblem in its own colours, on the navy `#0A2D79` of its footer, where the site shows the emblem in colour. |
| WL, WAL | World Atlantic Airlines | `airlines/us-regional/world-atlantic-wordmark-color.svg` | `www.flywaa.com/waa-imagotype.svg` (the header logo) | Its lettering for light grounds: every path of the logo after the emblem, path data as served, in a frame cut to the letters. Navy `#0A2D79` letters over a lime `#94C11F` Airlines. |
| WL, WAL | World Atlantic Airlines | `airlines/us-regional/world-atlantic-wordmark-light.svg` | `www.flywaa.com/waa-imagotype-white.svg` (the footer logo) | The same lettering for dark grounds, as the site draws it on its navy footer: white letters, Airlines stays lime. The two files replace three bitmaps of an earlier lettering (another typeface, in a blue no page of the airline states) whose origin was an archive, not the site. |
| 4T | Rise Air | `airline-tiles/RiseAir-Emblem.svg` | `riseair.ca`, the logo drawn inline in the header of its pages | The goose of that logo, its two paths as served, in the two colours the site gives them (blue `#5BB8E7`, grey `#66686D`), on white: the round icon of the site shows the goose alone on white. Filed under a name that is not a designator. |

| File | SHA-256 |
| --- | --- |
| `eastern-air-express-emblem.png` | `caadd070f7563a09fac7641fed587340bb896615333fadbc1afef5448d81e4af` |
| `advanced-air-emblem.png` | `6368d1050d57a88ac57faaf1ce1521d02f3e60545bb2437326291f8ee9d71d04` |
| `advanced-air-symbol-blue.png` | `e5a7401b93583f9c28e78dcb38ea728b524d8addf89777cee0256bcb1e442348` |
| `VTE.svg` | `5571af2fd51c6ac05bdffde0b5436c7752d0596d270b4fd3d15bbef6464aed7b` |
| `SKU.svg` | `709e22e2ce5048343a5d28b1ee22451fd8183cac507be9a4279fe6f41bda4faf` |
| `GXA.svg` | `d495f465b258ff2e48d3b12d920026b44cbf18389f2fc710cf9e4cb278d8454d` |
| `WAL.svg` | `4be88b253112136b16aed91ede337951924ec6e9c22b7dfa7f54e61f9628589f` |
| `world-atlantic-wordmark-color.svg` | `5e395d1b3b5e68d614e1ac28b6f76a801245f3a774b0049e69a286358ac4a8b4` |
| `world-atlantic-wordmark-light.svg` | `82f1c4252b07fc0871c3020ffc25827f2fd17e5966c805187a2061d968592ff3` |
| `RiseAir-Emblem.svg` | `0cfb9f544500985969aff431985c923abc432f1e458787c024c7d8f96e6ef97c` |

| Address | MD5 of the file as served, 2026-11-18 and 2026-12-19 |
| --- | --- |
| `globalxair.com/wp-content/uploads/2025/01/X-blue-2.svg` | `a8dd678d8008f03c6e51e2cb39d89db0` |
| `www.flywaa.com/waa-isotype.svg` | `37b12597f0fc9750bb6d0435d535a75c` |
| `www.flywaa.com/waa-imagotype.svg` | `b609480cd59aceea3af1a7fc588fa326` |
| `www.flywaa.com/waa-imagotype-white.svg` | `3450e47e59c5e40364e0786b2256d3c4` |
| `riseair.ca`, the first inline logo of its page (`<svg class="riseair-header__logo" ...>`, the element alone) | `52116916d0cff9546f178a8ac90f3ca0` |

### Colours

| Code | Values | Read from |
| --- | --- | --- |
| BBQ | navy `#010F3C`, sky blue `#68B1CD`, gold `#FFB340`, white type on the navy, pale blue grey `#E2E5ED` | `goeasternair.com`, its unified stylesheets (footer, buttons, sub-headings, footer headings, the tiles of its logo grid). Its Welcome card is that one navy from end to end: the site states no darker step. The sky blue of the badges is the stated value; the band of the emblem picture measures `#7DB2C2`, 4 from it by CIEDE2000. |
| LF | navy `#003082` (the accent and the tabs), blue `#005EB8`, sky blue `#0097D9`, deep navy `#001871`, pale `#F3F5F8` | `www.contourairlines.com/templates/hititcs/css/template.css` |
| AN | deep blue `#0C233F`, slate blue `#313E64`, midnight `#0A1423`, sky blue `#97BEE5`, pale `#EEF2F7` | `advancedairlines.com/wp-content/themes/advanced-air-child/css/homepage.css` |
| H2, H8 | violet `#50015C` (the ground of the tile, and through it the colour of the gate) | `www.skyairline.com`, the root tokens of its design system (`--primary800`). No row in the colour tables yet: its bar and its Welcome card are the house defaults. |
| G6 | navy `#001A2A` (the accent: white words read on it at 17.8 to 1), blue `#0096DB` (third colour and the ink of its glyphs: white words read on it at 3.3 to 1 only), slate `#303E49`, light tint `#D8E4EB` | `globalxair.com`, the design tokens of `elementor/css/post-4.css` |
| WL, WAL | navy `#0A2D79` (wa-blue), teal `#0097B2`, green `#65A050`, pale grey `#F9FAFB` (bg-gray-50); emblem lime `#94C11F`, sky `#23B0E6`, dark teal `#124E65` | `www.flywaa.com`, `assets/index-*.css` and the emblem file. The colour tables carry a row for each code: they are read by the code of the row. |
| 4T | slate `#222832` (footer), dark slate `#1C2026`, blue `#3FB3E2`, pale `#EEF0F3` (`--riseair-menu-overlay-bg`) | `riseair.ca`, the theme stylesheet `main.css` |

## 2. Supplied for the boards

Airline art supplied for the boards as finished drawings, and the public file each became. The
originals are kept outside the public folder; each is named here by its file name and its MD5,
with the date it was supplied.

The installed files keep every drawn shape of the original as it came (the path data copied byte
for byte, in its own colours). The only changes are the ones listed beside each file:

- editor metadata and attributes left out (Adobe XMP and content credentials, the attributes and
  the artboard frame of the drawing app), and shapes an editor left outside the artboard;
- the classes of a style block written on each shape as attributes;
- a frame (the `viewBox`) fitted to the drawing, or cropped square for a tile;
- a reduced cut made by removing paths (a line of words, a ring), the rest unchanged;
- the white cut of a lettering for dark grounds: the same letters, filled white.

### Cape Air (9K)

Supplied 2026-11-18: an emblem (a big blue gull and a small white gull on light blue, with the line
"We're your wings." under them) and the lettering (the name and its registered mark).

| Installed file | Original | MD5 of the original | What was changed |
| --- | --- | --- | --- |
| `fids-current/logos/airlines/us-regional/cape-air-emblem.svg` | `CapeAir_Emblem.svg` | `a7bbeb2fb923a5fdaf099e5f445359f5` | The drawing-app attributes and artboard frame left out, and an invisible copy of the lettering that sat above the artboard. Drawn on the map hold alone. |
| `fids-current/logos/airline-tiles/KAP.svg` | `CapeAir_Emblem.svg` | `a7bbeb2fb923a5fdaf099e5f445359f5` | As the emblem above, with the line of words removed. The two gulls are one group, set at 0.9 of their size about the centre of the smallest circle that holds them (130.91, 94.78), so the round orb keeps the wing tips: the farthest point is at 0.95 of its radius. The ground is unchanged and first. |
| `fids-current/logos/airlines/us-regional/cape-air-wordmark-dark.svg` | `CapAir_Wordmark.svg` | `85062168b1af38bccec351147bbcbf8f` | The drawing-app attributes left out. For light grounds. |
| `fids-current/logos/airlines/us-regional/cape-air-wordmark-light.svg` | `CapAir_Wordmark.svg` | `85062168b1af38bccec351147bbcbf8f` | The white cut: the fill and the outline of both shapes in white, for dark grounds. |

The Welcome card and the flight page of the phone app show the white lettering alone on its blue:
the light blue square of the tile would be a pale box there.

Open item: the small white gull reads at about 1.6 to 1 on the light blue, faint at 32 and 22 px.
It is drawn as supplied and is not recoloured.

### Lufthansa City Airlines (VL)

Supplied 2026-11-18: an emblem (the crane of Lufthansa in its ring, in `#05164D`, on a clear ground)
and the lettering (Lufthansa in `#05164D`, City Airlines in `#6E8BB7`). The files were named
CityLine, but the lettering reads Lufthansa City Airlines, the airline of the Lufthansa group whose
code is VL (Lufthansa CityLine is CL). Its ICAO designator is not confirmed on any source this
project reads, so no table folds a three-letter code to VL and the tile is filed under a name that
is not a designator.

| Installed file | Original | MD5 of the original | What was changed |
| --- | --- | --- | --- |
| `fids-current/logos/airline-tiles/LufthansaCityAirlines-Emblem.svg` | `Lufhtansa_CityLine_Emblem.svg` | `43e69add84e517d1ee1f471af7840801` | The crane alone: its subpath copied byte for byte, the two circles of the ring removed (no circle inside a circle). Set on the yellow ground of the Lufthansa tile (`#FFAD00`, from `airline-tiles/DLH.svg`, the one colour not in the supplied file), at 0.208 so it is as wide as the crane of that tile, the centre of its ring on the centre of the tile. |
| `fids-current/logos/airlines/european/lufthansa-city-airlines-wordmark-dark.svg` | `Lufhansa_CityLine.svg` | `fe7fe13b13f016149608be9752109ae3` | The drawing-app artboard frame left out, and a copy of the crane and its ring that sat above the artboard. The frame fitted to the ink (`83.987 44.79 3986.113 367.21`), its size in points dropped. For light grounds. |
| `fids-current/logos/airlines/european/lufthansa-city-airlines-wordmark-light.svg` | `Lufhansa_CityLine.svg` | `fe7fe13b13f016149608be9752109ae3` | The white cut: both inks in white, for dark grounds. |

### Denver Air Connection (KG)

Supplied 2026-11-18, drawn for the boards: a tile (a white italic DAC with its outline and shadow, on
a navy `#004B85` ground over a green wave) and the lettering (Denver in green `#52A221`, Air in
navy `#072F67`, over CONNECTION cut out of a navy bar). The earlier drawings supplied the same day
are superseded by these. A faint teal tint in the shadow by the D is part of the drawing and stays.

| Installed file | Original | MD5 of the original | What was changed |
| --- | --- | --- | --- |
| `fids-current/logos/airline-tiles/DenverAirConnection-Emblem.svg` | `1DAC_1.svg` | `b13992ba54cce599000cc997d06af5e5` | The Adobe metadata (XMP and its content-credentials link) and the layer names left out. The 23 classes of its style block written on each shape as a fill; the gradient inside the A kept as drawn. The 384 x 385 canvas framed as the square `0 0.5 384 384`, inside the ground. |
| `fids-current/logos/airlines/us-regional/denver-air-connection-wordmark-dark.svg` | `1DenverAirConnection_Wordmark.svg` | `4c9082b1bf9476f3d5b5dd5be76ae0c8` | The layer names left out, the 2 classes written on each shape as a fill. For light grounds. |
| `fids-current/logos/airlines/us-regional/denver-air-connection-wordmark-light.svg` | `1DenverAirConnection_Wordmark.svg` | `4c9082b1bf9476f3d5b5dd5be76ae0c8` | The white cut, for dark grounds: Denver and Air in white. CONNECTION is cut out of a navy bar in the original, so the white cut leaves the bar out (its outer rectangle) and fills the ten letters white, with the counters of the two O cut out of them (even-odd): the first counter by its own path, the second, a circle in the original, as two arcs of the same centre and radius. The letters and their counters are unchanged; only the way they are put together is new. |

Its tile has two grounds round its rim (navy and green), so its gate is drawn as Pacific Coastal's:
the tile fills its orb and the five discs take the navy. On the Welcome card and on the flight page
of the phone app (its header is the navy `#072F67`) the navy half of the tile sinks into the
ground, so both show the white lettering alone.

Open item: the boarding strip and the countdown turn the tile like a coin, as they turn the mark of
every carrier, and DAC is all letters, so for part of each turn the letters read mirrored. No
lettering-free mark was supplied. Reduced motion holds it still.

### Lufthansa, 100 years (LH)

Supplied 2026-11-18: the centenary mark of Lufthansa (the number 100 with the crane across its 1,
over 1926 | 2026, one ink `#05164D`, on a clear ground, 598 x 385). It is drawn on the boarding
strip of a Lufthansa gate through 31 December 2026; `docs/licenses/lufthansa-100-years.md` says
where and how.

| Installed file | Original | MD5 of the original | What was changed |
| --- | --- | --- | --- |
| `fids-current/logos/airlines/european/lufthansa-100-years.svg` | `lufthansa-100-years-seeklogo-2.svg` | `d5f638722792dbdead8331e14dafc029` | Its one colour, written as percentages in a style (`rgb(1.960784%,8.627451%,30.19608%)`), written as the hex it is, `#05164D` (5, 22 and 77 exactly). Two clip paths that clipped nothing and the root size (600 px against a frame of 598) left out. The `.ai`, `.pdf` and `.png` supplied with it are not used. |
