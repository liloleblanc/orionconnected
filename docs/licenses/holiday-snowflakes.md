# Holiday snowflakes (Christmas, "winter snow")

The snowflakes of the Christmas winter snow look ("A HOLIDAY LOOK: CHRISTMAS, "WINTER SNOW""
in `fids-current/css/display-overrides.css`, panels made and placed by `_fidsXmasLayers` in
`fids-current/js/fids-core.js`). The public tree carries no text files, so this note lives
here; each SVG also says what it is in a comment just inside its `<svg>` tag.

## The files: our own drawing, stand-ins replaced one-for-one

Both files in `fids-current/holidays/christmas/` are **our own drawing**, made by
`scripts/holiday/snowflakes.js` (six-fold dendrite, fern, plate, star and sector flakes, each
built from its own six arms, scattered by a seeded throw over one 640 x 200 tile that repeats
seamlessly both ways, with fine snow between). No artwork was traced or copied. Run
`node scripts/holiday/snowflakes.js` to draw them again; `--check` fails if a file differs.

They stand in for the licensed **Vecteezy item 51570906** (the snowflake art seen in the mock-up of the look), whose public
preview was used only for the look's mock-up picture and is not in this repository. When the
licensed file is downloaded, it replaces the stand-ins one-for-one, under the **same names**,
with nothing else to change:

| File | Shows | Used as | Replace with |
| --- | --- | --- | --- |
| `snowflakes-ice.svg` | ice-white flakes (#E1F0FF, #F4FAFF, #CFE4FA) on a clear ground | the two panels in the silk banner's free gaps (title to logo, logo to clock) and the panel above the baggage welcome line | Vecteezy 51570906, the flakes recoloured ice white (#E1F0FF), background removed, saved as `snowflakes-ice.svg` |
| `snowflakes-blue.svg` | winter-blue flakes (#4682BE, #5B93CB, #3A72AC) on a clear ground | the panel in the gate band's free cream between the airline's artwork and the airport's mark | Vecteezy 51570906, the flakes recoloured winter blue (#4682BE), background removed, saved as `snowflakes-blue.svg` |

The page draws each file as a repeating tile 640px wide on a 1080p board (512px on the baggage
band), scaled with the band; a replacement of other proportions needs no change, only a tile
that repeats cleanly. After a replacement:

- check that the file is plain vector art (no `<script>`, `<image>`, `<foreignObject>`, or
  links outside the file; `tests/holiday-christmas.test.js` holds this) and stays small;
- keep a one-line comment naming Vecteezy item 51570906 just inside the `<svg>` tag, and
  update the test's check of that comment and this note;
- retire the generator (or its `--check` in the test), since the files are no longer its output;
- bump the `?v=` token on both `url("/holidays/christmas/…")` lines in
  `display-overrides.css` and the build tag, so screens fetch the new files.

## Source and licence

- **Today:** our own drawing (`scripts/holiday/snowflakes.js`), no third-party artwork.
- **Replacement:** Vecteezy item 51570906, under the Vecteezy Pro licence held for this
  project, once downloaded.

Do not reuse the licensed file outside this project without checking the licence terms.
