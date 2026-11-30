# Airline marks supplied for the boards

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

## Cape Air (9K)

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

## Lufthansa City Airlines (VL)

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

## Denver Air Connection (KG)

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

## Lufthansa, 100 years (LH)

Supplied 2026-11-18: the centenary mark of Lufthansa (the number 100 with the crane across its 1,
over 1926 | 2026, one ink `#05164D`, on a clear ground, 598 x 385). It is drawn on the boarding
strip of a Lufthansa gate through 31 December 2026; `docs/licenses/lufthansa-100-years.md` says
where and how.

| Installed file | Original | MD5 of the original | What was changed |
| --- | --- | --- | --- |
| `fids-current/logos/airlines/european/lufthansa-100-years.svg` | `lufthansa-100-years-seeklogo-2.svg` | `d5f638722792dbdead8331e14dafc029` | Its one colour, written as percentages in a style (`rgb(1.960784%,8.627451%,30.19608%)`), written as the hex it is, `#05164D` (5, 22 and 77 exactly). Two clip paths that clipped nothing and the root size (600 px against a frame of 598) left out. The `.ai`, `.pdf` and `.png` supplied with it are not used. |
