# Moncton's aerial photo (GeoNB)

The gate maps at Moncton draw New Brunswick's own aerial photo of the
airfield under the aircraft: GeoNB's 2025 orthoimagery, flown over the
airport on 29 September 2025 (15 cm), published under the
[Open Government Licence – New Brunswick](https://www.gnb.ca/en/campaign/geonb/open-government-license.html).
The licence allows commercial use and asks for its credit line wherever the
photo shows; the board draws it under the centre panel (`fids-core.js`
`_gatePhotoCredit`, string `mapCreditOglNb`).

Until v24208 it was GeoNB's Imagery Basemap (2021), which at the airport is
a 2020 flight: it showed the de-icing pad built in 2023 north of stands
1A/1B as grass, so an aircraft drawn there looked as if it were on the lawn.
An aircraft must never look as if it is driving over grass, so the photo
has to be current. That set (`maptiles/geonb-yqm/`,
`fixes-yqm.json`) is kept in R2 to go back to.

Every aircraft parked on the field the day it was flown is painted out
before the photo is cut into tiles: a parked aircraft on our map would
claim to be a flight. Rule: no evidence, no aircraft.

## Rebuild

```sh
python3 fetch.py grid.json chunks imagery2025        # 12 export requests
python3 fetch.py grid.json chunks2024 nb2024          # only for fills ("from")
swift mosaic.swift stitch chunks grid.json mosaic.png
swift mosaic.swift stitch chunks2024 grid.json mosaic2024.png
swiftc -O inpaint.swift -o inpaint
cp fixes-yqm-2025.json mosaic2024.png <workdir>/     # "from" names sit beside the fixes file
./inpaint mosaic.png fixes-yqm-2025.json clean.png review   # before/after crops in review/
python3 gate3-yqm-2025.py clean.png mosaic2024.png gate3-yqm-2025.json clean.png   # needs Pillow
swift mosaic.swift tiles clean.png grid.json tiles 14
```

Then upload `tiles/<z>/<x>/<y>.(jpg|png)` to the `fids-assets` bucket as
`maptiles/geonb-yqm-2025b/<z>/<x>/<y>` (no extension, content type set per file;
a new photo goes under a new set name, and `PHOTO_TILE_SETS` in
`worker-entry.js` switches to it in the same change).
The worker serves them at `/tiles/photo/YQM/<z>/<x>/<y>` (`photoTile`).

## The fixes file

Mosaic pixel coordinates, top-left origin. Each fix is one aircraft, or one
piece of one:

* `poly` — its outline (a circle is fine for a light aircraft).
* `tight` — inside the outline, take only the aircraft itself (white paint,
  dark shadow, red trim), never the apron or lawn round it. This keeps the
  fill from eating into grass when an aircraft is parked at the apron edge.
* `offset` — clone mode: copy the patch this far away, blended over
  `feather` pixels. Copy along the edges the patch has to keep: a row of
  light aircraft from the plain ramp beside the row, an aircraft at the grass
  line from further along the same grass line, the part of an aircraft in a
  hangar's shadow from further into the same shadow. The source must not
  overlap the aircraft itself.
* `from` — another year's photo of the same box (same size, same web-map
  pixels), e.g. `mosaic2024.png`: the hole takes that photo's pixels at the
  same place (plus `offset`, if given), its colours matched to this photo on
  the ground round the hole. For a stand that was empty that year: the real
  pavement and markings instead of invented ones.
* `matchbox` — `[x0, y0, x1, y1]`: match those colours on that box of plain
  ground instead of the ring round the hole, where the ring takes in a
  building, a jet bridge or a vehicle.
* `match` — `true` matches the colours the same way on a clone from this
  photo, where the plain ground next door is a shade lighter or darker.
* Otherwise the hole is filled patch by patch from its own surroundings
  (exemplar inpainting), never borrowing from another aircraft's hole. This
  is only safe on plain ground: next to a shadow or a building it pulls the
  dark or the white into the hole, so use `offset` there.

An aircraft across two kinds of ground (half in a hangar's shadow) is cut
into pieces, each copied from where its own ground continues. Each piece
blends into its edges, so a piece that meets another must overlap it by more
than `feather` and come after it in the list, or a strip of the aircraft
stays along the seam.

Look at every before/after crop in `review/` at 4× before shipping.

## Gate 3

The day of the 2025 flight, the gate 3 jet bridge was out for rebuilding:
the photo shows only its frame on the ground, with construction vehicles
round it. `gate3-yqm-2025.py` puts it back from the 2024 flight, after the
inpainting, using the shapes and boxes in `gate3-yqm-2025.json`:

1. **The strip.** A strip of the 2024 flight covers the rebuild site: the
   bridge and the ground round it. Its colours are mapped to the 2025 photo
   by percentiles taken over the apron round the strip. The light concrete
   pad gets its own map. The 2024 bridge casts a hard black shadow; it
   becomes the soft plum of the 2025 shadows. The two flights lean the roof
   differently, so the bridge's first arm is carried on to the 2025 roof edge.
2. **Smooth fills.** The 2024 strip brings in baggage carts between the two
   bridges. No clean ground there is near enough to copy (only the lighter
   pad), so those holes are filled smoothly from the ground round them, with
   the fine grain of a plain apron sample laid over.
3. **Clones.** The other vehicles on the gate 2 and 3 apron take plain ground
   from `offset` away, as in the fixes file.
4. **The shadow band.** Where carts sat half on the bridge's shadow, the light
   pixels in the band go back to plum and those just outside go to the apron.

The jet bridges (`protect`) are never painted over by steps 2 and 3, and
never copied from. The row of equipment parked on the dark service strip by
the fence, south-west of the terminal, stays: every fill there came out
blotchy.
The 2025 set without this patch, `maptiles/geonb-yqm-2025/`, is kept in R2 to
go back to.

