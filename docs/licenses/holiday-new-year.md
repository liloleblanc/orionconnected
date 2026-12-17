# Holiday New Year art ("the ball drop")

The pictures of the New Year look ("A HOLIDAY LOOK: NEW YEAR, "THE BALL DROP"" in
`fids-current/css/display-overrides.css`, pieces made and placed by `_fidsNewYearLayers`,
`_nyPlan` and `_nyPut` in `fids-current/js/fids-core.js`). The public tree carries no text
files, so this note lives here.

## The files

| File (`fids-current/holidays/new-year/`) | Shows | Used as |
| --- | --- | --- |
| `ball.webp` | a gold mirror ball (the sphere alone, no string), on a clear ground, 72 x 72, 10.5 KB | the ball on its gold mast beside the countdown: it slides down the mast over the last minute of 31 December, lights up at midnight and is gone a minute later. Drawn 20 to 40px wide (33px on the departures band of a 1080p board) |
| `burst.webp` | one gold firework burst, centred on its bright core, on a clear ground, 224 x 224, 49.6 KB | every burst: beside the year, beside the ball, the large one that takes the place of the ball, and the one behind the lit ball where none fits beside it; turned 0, 38, -24, 61 or -47 degrees. All its light sits inside the circle drawn in its square, so turning it never cuts it. Drawn up to about 110px |
| `digit-0.webp` to `digit-9.webp` | the ten numerals in gold glitter with a gold edge, on a clear ground, all 150 high and 76 to 122 wide, 15.2 to 30.0 KB each | the year (2026, then 2027), digit by digit, the digits that change turning over at midnight. Drawn about 73px high on a 1080p board |

The twelve files come to 308 KB.

## Source and licence

- **Vecteezy item 2508355**, "golden mirrors sphere disco hanging"
  (https://www.vecteezy.com/vector-art/2508355-golden-mirrors-sphere-disco-hanging): the ball.
- **Vecteezy item 1312404**, "golden fireworks vector illustration icon set"
  (https://www.vecteezy.com/vector-art/1312404-golden-fireworks-vector-illustration-icon-set):
  the burst (the middle one of the top row of six).
- **Vecteezy item 20597170**, "golden metal numbers realistic with sparkles"
  (https://www.vecteezy.com/vector-art/20597170-golden-metal-numbers-realistic-with-sparkles):
  the ten digits.
- **Licence:** Vecteezy Pro licence held for this project. Each download carries the same
  Vecteezy licence information sheet: a resource downloaded under the Free License must
  credit the author ("Vecteezy.com" on the design, linked to vecteezy.com where possible);
  the Pro License is the way to use it without that credit; and the Vecteezy Terms of Use
  supersede the sheet. Downloaded under the Pro licence, so no credit line is needed. The
  original downloads (EPS, JPG and the licence sheet of each) are kept outside this
  repository.

## Changes made

Each file was cut from the JPG of its download (the EPS was not used) and saved as lossless
WebP with transparency.

- **Ball** (JPG 7382 x 7382, a gold mirror ball hanging on a string, on white): the outline of
  the sphere fitted with a circle (it stays within 2.5px inside and 9.6px outside that circle
  at full size), the sphere cut along the circle 13.6px inside its edge so neither the white
  ground nor the string comes along, and scaled to 72 x 72.
- **Burst** (JPG 5316 x 4051, six bursts on a dark ground): the JPG's 1px light frame painted
  over with the ground, the middle burst of the top row taken, its light lifted off the dark
  ground (the transparency is how far each pixel rises above the ground, its colour that light
  at full strength), centred on its bright core in a square just big enough for all of its
  light to sit inside the square's inscribed circle, and scaled to 224 x 224. No change of
  colour.
- **Digits** (JPG 1920 x 1104, two rows of five on a light grey ground): the grey ground, the
  soft shadow the numerals cast on it and the ground seen through the counters of 0, 4, 6, 8
  and 9 removed, the thin sparkle rays that ran out over the ground removed, the edge drawn in
  1px and softened; each row cut from its highest top to its lowest foot and scaled to 150px
  high, so the ten share one height and one baseline, and each trimmed to its own width.
- **No red:** nothing may read red beside the maple of Air Canada, so the few darkest
  red-brown tones of the ball and the digits (hue under 24 degrees, or over 330, with
  saturation over 0.2; 121 pixels of the ball and 833 of the digits) were turned to amber
  (hue 24 degrees, same saturation and brightness). No other change of colour or shape.

Checked on the finished files (Pillow; the board tests cannot decode WebP without a package,
so these two are measured here and recorded): of 126,135 visible pixels (opacity over 24 of
255) across the twelve files, none is red (hue under 20 or over 340 degrees with saturation
over 0.5), and none by the stricter rule the board's colour test uses (hue under 22 or over
330, saturation over 0.3). In `burst.webp` no visible pixel lies outside the inscribed circle
(the farthest is at 98.5% of its radius). The board tests check the rest from the files'
headers: the forms, the transparency, the square ball and burst, the one height of the digits
and the sizes.

Do not reuse these files outside this project without checking the licence terms.
