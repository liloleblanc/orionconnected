# Things to see and places to eat

One checked file a city, `scripts/places/data/<city>.json`, and one small copy for the boards and the phone app, `fids-current/data/places/<city>.json`, made by:

    node scripts/places/build-runtime.js          # writes the copy
    node scripts/places/build-runtime.js --check  # says whether it is up to date

Never edit the copy by hand.

## Adding or checking a place

- Read the name, street address, telephone and status again on the page of the place itself, or on the listing of the tourism board. Write down the address of the page and the day it was read, for each fact, under `verified`.
- Never take a fact from a map service or a review site. A site that refuses automated reading is left alone (`refused`).
- A place whose status cannot be read is not listed. Set `listed` to `false` and say why in `not_listed_reason`, or put it under `excluded`.
- A place that closes for part of the year has its opening days under `season`. It is shown only on those days. The days are those of one year, so they are read again before the next season.
- No prices, offers, slogans, ratings or opening hours. No bars, and no alcohol brand as a place.
- `names.en` and `names.fr` only when the place gives both names itself.

## Looking at the cards

- Gate: `gids.html?ap=YYZ&gate=C30&placelist=YQM&scene=placelist` shows every card in turn.
- Phone: `app.html?places=YQM`, and `&area=cafes` to open at one category.

## Turning them on

The cards are off. One line turns them on, in `fids-current/js/hotel-list-card.js`:

    var PLACES_ON = false;

With `true`, the gate of a flight to Moncton shows them right after the hotel list: things to see on one pass, places to eat on the next.
