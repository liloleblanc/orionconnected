# Things to see and places to eat

One checked file a city, `scripts/places/data/<city>.json`, and one small copy for the boards and the phone app, `fids-current/data/places/<city>.json`, made by:

    node scripts/places/build-runtime.js          # writes the copy
    node scripts/places/build-runtime.js --check  # says whether it is up to date

Never edit the copy by hand.

## Adding or checking a place

- Read the name, street address, telephone and status again on the site of the place itself, on the site of its city, or on the listing of the tourism board. Write down the address of the page and the day it was read, for each fact, under `verified`.
- Never take a fact from a map service or a review site. A site that refuses automated reading is left alone (`refused`).
- A place whose status cannot be read is not listed. Set `listed` to `false` and say why in `not_listed_reason`, or put it under `excluded`.
- A place that closes for part of the year has its opening days under `season`. It is shown only on those days. The days are those of one year, so they are read again before the next season.
- No prices, offers, slogans, ratings or opening hours. No bars, and no alcohol brand as a place.
- `names.en` and `names.fr` only when the place, or the city it is in, gives both names on its own site.
- Where the page prints an address another way than the card shows it, or prints no town, say so in a `note`, with the page the town was read on under `verified.town`.

## Looking at the cards

- Gate: `gids.html?ap=YYZ&gate=C30&placelist=YQM&scene=placelist` shows every card in turn. A category with fewer than two places open on the day has no card (`PLACES_MIN`); the phone still lists it.
- Phone: `app.html?places=YQM`, and `&area=cafes` to open at one category.

## Where they show, and the switch

On since v24267: the gate of a flight that goes to Moncton, or stops there, shows them after the hotel list: things to see on one pass of the deck, places to eat on the next. A board that loads the gate page afresh each time it shows it (`rotate.html`, the stream tour) is on its first pass every time, so each load starts at a turn of its own (`PLACES_START`), and both groups come up there too. Such a board also leaves the gate at the first slide to end after its minute, most often the hotel list, so on every second load the places come before the hotel list (`placesFirst`). A wall gate always has them after it.

They have no choice of their own on the settings page, as the hotel lists have none. The switch for every airport is one line in `fids-current/js/hotel-list-card.js`:

    var PLACES_ON = true;

With `false` they show under their review link only. The same change must also update the test that holds the line ("on by default" in `tests/place-list-cards.test.js`, and its `SWITCH` line) and the build number, as any change to the boards does.
