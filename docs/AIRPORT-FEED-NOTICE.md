# When an airport will not share its flight list

Decided 2026-11-18. This records what the boards say about an airport that
refuses to give them its flight information, when they may say it, and what
the reader does while it is being refused.

## Why

Five airports turn the boards' reader away with a general anti-bot rule:
Toronto Pearson (YYZ), Reagan National (DCA), Dulles (IAD), Vancouver (YVR)
and Manchester (MAN). Their flight lists are public on their own websites;
the reader is refused at the edge in front of them. Each of the five is
being asked in writing for permission to read its list.

Until now a board for one of them said "Live data unavailable", which is
true and says nothing of why. A passenger looking at an empty board cannot
tell a broken feed from an airport that has said no. Once an airport has had
its say, the board says which it is, by name.

## The reader, as the airports are told it behaves

Two things are said to each airport, and both are held by tests.

1. **It gives its name.** Every request to the five carries exactly
   `OrionConnected-FIDS/1.0 (+https://fids.orionconnected.com)` as its
   User-Agent, and nothing that passes for a browser or for a visit from the
   airport's own page: no browser User-Agent, no Referer, no Origin, no client
   hints. An airport can allow the reader or refuse it by that name.
   The requests keep only their functional parameters (`Accept`; the
   `Content-Type` of Manchester's query; and, for Reagan National and Dulles,
   the fixed public cookie `flight-info=1`, without which their endpoint
   answers 401 instead of its list). `tests/honest-reader.test.js`.
2. **A refusal is left alone.** One refused answer (a 403, a 429, a challenge
   page, a page that is not the list) and nothing asks that airport again for
   ten minutes: not the other direction, not another data centre, not a
   lookup made for another airport's gate, not the probe that checks whether
   a docked airport is back. Screens show the last list they had, with its
   time, or say the data is unavailable. Feed protection rule 7 in
   `workers/fids-proxy.js`; `tests/refused-airport-hold.test.js`.

Nothing is done to get round a refusal: no other header, no relay, no second
source standing in for the airport's own list.

## The two states

One small table, `AIRPORT_FEED_NOTICE` in `fids-current/js/feed-router.js`,
maps an airport code to one of two states.

| State | When it may be set | What the board says (English) |
| --- | --- | --- |
| `refused` | The airport has answered **in writing** that it will not share its flight information. Never on silence, never on a guess, never on what its website does. | "{Airport} has refused to share this information with you." |
| `blocked` | The airport has **not answered**, and its website still does not let the board read the flight list. | "{Airport} is not letting this board read its flight information." |

**The table is empty.** With nothing in it no board anywhere changes by one
word, and it stays empty until an airport has answered or has been given its
time to. An airport is added by a change of its own, with the date and the
kind of answer in a comment beside it. No person is named, in the table or
anywhere else in the repository; the letter and its reply are kept outside
it.

An airport that gives permission needs no state: its feed answers and its
board shows flights. If an airport that has a state starts answering, its
board shows the flights as well; the sentence only ever stands where "Live
data unavailable" would have stood, while the feed is in fact down.

## Where it shows

The sentence replaces "Live data unavailable" on every passenger surface:
the departures and arrivals list (its empty panel, the strip over a last
good list, the phone layout), the gate screen, the baggage screen, and the
phone app. For Vancouver and Manchester, which are off the list of live
airports, it also replaces "has no flight feed yet". With a last good list
still on screen, the time of that list follows on its own line ("Last update
{TIME}"), as before.

All of them read one helper, `fidsFeedDownText` (feed-router.js); the boards
draw their pairs through `_fidsFeedPairHtml` (fids-core.js) and the app asks
the helper directly, so the surfaces cannot come to say different things.
`tests/airport-feed-notice.test.js`.

It follows the rules the feed notice already had: the board's own languages
(French first in Québec), each language whole on its line, Arabic right to
left, neutral ink on the notice's own ground, nothing animated, no new
colour.

## The words

Both sentences are in the store (`feedRefused`, `feedBlocked`) in all nine
languages. `{AIRPORT}` is the airport's own name in that language, never the
city's short name from the header: it is the airport that answered, not the
city. The name comes from the store under `apHdr` + the airport's code
(the boards and the phone app both read the store, so both print the same
name), then from the board's own table of airports.

**Before an airport is given a state, its name goes in the store** under
`apHdr` + its code, in all nine languages; the test holds the table to that.
Vancouver's is there (`apHdrYVR`) because the review pictures use it, and
Reagan National's already was. Pearson, Dulles and Manchester still need
theirs.

Outside English the name stands first, set off by a colon, and the sentence
says "this airport": a name written as a title ("Aéroport international de
Vancouver") takes no article, and a sentence that opened with it would need
one.

## Looking at it without setting it

On a copy of the site served from one's own machine (localhost), adding
`?feednotice=refused` or `?feednotice=blocked` to a board's address shows the
notice for that board's airport. The parameter is read only on localhost, as
`?i18n=provenance` is: on the real site it does nothing, so no address can
put the notice on a real screen.
