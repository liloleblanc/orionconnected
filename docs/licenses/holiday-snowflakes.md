# Holiday snowflakes (Christmas, "winter snow")

The snowflakes of the Christmas winter snow look ("A HOLIDAY LOOK: CHRISTMAS, "WINTER SNOW""
in `fids-current/css/display-overrides.css`, panels made and placed by `_fidsXmasLayers` in
`fids-current/js/fids-core.js`). The public tree carries no text files, so this note lives
here.

## The files

| File (`fids-current/holidays/christmas/`) | Shows | Used as |
| --- | --- | --- |
| `snowflakes-ice.webp` | the flakes in ice white (#E1F0FF) on a clear ground, 1280 x 331 | the two panels in the silk banner's free gaps (title to logo, logo to clock) and the panel above the baggage welcome line |
| `snowflakes-blue.webp` | the same flakes in winter blue (#4682BE) on a clear ground, 1280 x 331 | the panel in the gate band's free cream between the airline's artwork (and its name, where it is typed) and the airport's mark |

The page draws each file 640px wide on a 1080p board (512px on the baggage band), scaled with
the band, inside a panel that fades out at its edges. A panel is narrower and shorter than
the drawn file, so its repeat never shows.

## Source and licence

- **Vecteezy item 51570906**, "gold snowflake wave border, winter holiday garland, falling
  golden snow and stars decoration"
  (https://www.vecteezy.com/vector-art/51570906-gold-snowflake-wave-border-winter-holiday-garland-falling-golden-snow-and-stars-decoration-isolated-on-white-background-template-with-a-christmas-elements).
- **Licence:** Vecteezy Pro licence held for this project (no credit line needed). The
  original download (EPS, JPG and the licence sheet) is kept outside this repository.
- **Changes made:** taken from the download's JPG (1920 x 768): the gold flakes lifted off
  the white ground as a coverage mask (blue channel), the faint JPEG noise of the ground
  cleared, the canvas trimmed to the flakes (1920 x 496) and scaled to 1280 wide, then each
  file filled with one flat colour (ice white or winter blue) through that mask and saved as
  WebP with transparency. No change to the flakes' shapes or their arrangement.

Do not reuse these files outside this project without checking the licence terms.
