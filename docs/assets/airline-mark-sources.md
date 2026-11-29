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
