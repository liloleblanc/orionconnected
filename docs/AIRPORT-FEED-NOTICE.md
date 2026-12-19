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
   `Content-Type` of Manchester's query). `tests/honest-reader.test.js`.

   **One thing more is sent to Reagan National and Dulles, and it is not a
   neutral parameter.** Their endpoint answers 401 to a request without the
   cookie `flight-info=1`. That is the cookie its own flight page sets in a
   visitor's browser: it marks a visitor who came through that page. The
   reader has not opened the page; it sends what the page would have set,
   because the endpoint does not give its list without it. The value is
   fixed and public, the same for everyone, and it is not a login or a
   session. Because it is the one header that stands for something the
   reader did not do, the letter to those two airports is to say so in as
   many words, beside the reader's name. If that cannot be said to them, the
   cookie is dropped (one line, `MWAA_FEED_HEADERS`) and the 401 is taken as
   a refusal.
2. **A refusal is left alone.** One refused answer (a 403, a 429, a challenge
   page, a page that is not the list) and nothing asks that airport again for
   ten minutes: not the other direction, not another data centre, not a
   lookup made for another airport's gate, not the probe that checks whether
   a docked airport is back. Screens show the last list they had, with its
   time, or say the data is unavailable. Feed protection rule 7 in
   `workers/fids-proxy.js`; `tests/refused-airport-hold.test.js`.

   How strict that is, so the letters say no more than is true: **about once
   every ten minutes; in the first minute after a refusal another data
   centre may ask once.** The record of a refusal reaches the other data
   centres in about a minute. Inside one data centre it is there at once.

   The rule is for these five airports and no other (`FEED_REFUSAL_HOLD`).
   It was first written for every airport and measured: at a healthy airport
   whose edge refuses one request in twenty at random, the "last update"
   strip went from 2% of a board's polls to 11.5%, to save one request in
   seven. A stray refusal there is not a standing rule, and holding both
   directions of a working board ten minutes for it is a poor trade. Every
   other airport is held as it was before. An airport joins the five with
   its letter.

   **One direction refused, the other answered.** The hold is the airport's,
   so while departures are refused the arrivals wait too. What must not
   happen is that the refused direction takes every next ask: that was
   measured as well, and with departures refused and arrivals answering the
   arrivals were asked once in four hours, went three hours old and then
   read "unavailable" at an airport that was answering. So the direction
   that was refused stands aside for six minutes after the ten when another
   direction was kept waiting, and that one asks first. Measured the same
   way after the change: the arrivals are never unavailable, never older
   than eleven minutes, and live on about six polls in ten; the refused
   departures are asked every sixteen minutes. That is the price of the
   promise at an airport that refuses one list and gives the other, and it
   is paid only there.

Nothing is done to get round a refusal: no other header, no relay, no second
source standing in for the airport's own list.

## The two states

One small table, `AIRPORT_FEED_NOTICE` in `fids-current/js/feed-router.js`,
maps an airport code to one of two states.

| State | When it may be set | What the board says (English) |
| --- | --- | --- |
| `refused` | The airport has answered **in writing** that it will not share its flight information. Never on silence, never on a guess, never on what its website does. | "{Airport} has decided not to participate and has declined the use of its flight information on this page." |
| `blocked` | The airport has **not answered**, and its website still does not let the board read the flight list. | "{Airport} is not letting this board read its flight information." |

**The sentence for a written refusal is neutral, on purpose.** It first
read "{Airport} has refused to share this information with you.", which
points a finger and speaks past the airport to the passenger. Each airport
is told in its letter that, if it answers no, its board will simply say that
the airport has decided not to take part. The board has to say what the
letter promised and no more, so the sentence reports a decision and passes
no judgement on it: the airport has decided not to participate, and it has
declined the use of its flight information on this page. An airport is
entitled to that answer. Nothing in the sentence says "refused", nothing is
addressed "to you", and no reason is guessed at.

"This page" and not "this board": the same sentence stands on a wall board
and in the phone app, and both are a page. The state itself still means what
it meant, a refusal given in writing, and the rule for setting it has not
moved; only the words a passenger reads have. `tests/airport-feed-notice.test.js`
holds the wording to this in all nine languages (no word of refusing, the
reader not addressed).

The sentence for `blocked` is unchanged. It describes what the website does
to the board while nobody has answered, and it claims no decision.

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

**Where a named airport's board is reached from.** Vancouver and Manchester
are in no picker: not the boards' airport menu, not the phone app's. Their
boards open only by direct address (`?ap=YVR`, `?ap=MAN`), so that is where
their sentence can be read. A board for an airport with no feed normally
sends itself to the tour after 45 seconds; a board whose airport has a state
does not, and stays to say why (fids-core.js, the dead-board rescue). Pearson,
Reagan National and Dulles are in the pickers. A registered screen pointed at
one of them still goes to the tour once the airport has been refused for
half an hour (the automatic dock), as it does today; the sentence is then
read on a board opened by direct address or by the airport's own host name.
Whether a named airport should be kept out of the automatic dock, or put in
the pickers, is a decision for the change that first sets a state.

Two sentences never share a line: each language is a block of its own, one
above the other, with no bar between them. On the empty gate screen the
small airport name at the lower left gives way while the sentence stands,
since the sentence opens with the same name.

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
theirs (`apHdrYYZ`, `apHdrIAD`, `apHdrMAN`): until then they would print
their English names inside the other eight languages, and the test refuses
a table entry for them. They go in with the change that first sets a state
for them.

Outside English the name stands first, set off by a colon, and the sentence
says "this airport": a name written as a title ("Aéroport international de
Vancouver") takes no article, and a sentence that opened with it would need
one.

The eight translations of the refusal say the same thing in plain words
rather than word for word: "has decided not to take part and has not
authorised the use of its flight information on this page" (French, Spanish,
Italian, Portuguese), "has not agreed to the use" (German, Arabic,
Japanese), "politely declines" (Chinese).

**How the longer sentence sits.** It is about twice as long as the one it
replaces. It is drawn at the size the `blocked` sentence is drawn at on
every surface, never smaller (measured at 1680x1050 and at phone width, in
all nine languages and in pairs: 26 px in the list's empty panel, 21 px in
the strip, 24 px on the gate, 28 px on the belt; 14 to 16 px on a phone).
On a wall screen it stands on one line where it fits and otherwise on two
balanced lines; on a phone it takes the lines it needs. Three things keep a
line from ending in the wrong place:

- **Words that belong together are joined in the string.** A no-break space
  sits inside "this page", "its flight information", "not to participate",
  "nicht teilzunehmen" and their like in each language that writes spaces.
  It reads as a space. Each joined piece is short (24 letters at most, held
  by the test), so a phone always has room for one. Japanese and Chinese
  have no spaces to join. Japanese lines break between phrases by rule
  (`word-break: auto-phrase`, in `shared.css` for the boards and in
  `app.html`) where the browser knows the rule; a browser that does not
  breaks it as it breaks any Japanese. Chinese breaks at its punctuation
  and never inside a word (`word-break: keep-all` on the notice, in
  `display-overrides.css` and in `app.html`): left to break between any two
  characters, the app cut "参与" in two. The sentence has its comma in the
  middle, so on a phone it takes two lines at the comma; a run too long for
  the line still wraps. Holding words whole in the string instead would take
  a zero-width joiner, and the store carries no invisible character (guard
  B1). On a wall screen the Chinese sentence stands on one line.
- **The name is one piece on a phone, and the mark after it goes with it.**
  In the phone app, and on the boards at phone width (700 px and under),
  the name is one block: whole on its line wherever it fits there, wrapping
  inside itself only on a screen narrower than the name (Ronald Reagan
  Washington National Airport on a phone). Balanced lines on their own had
  cut "Aeroporto Internacional de / Vancouver" with room to spare. The
  colon that sets the name off (or the Japanese particle) is part of that
  block. Left outside, the colon opened the next line by itself, in both
  states. In the app the notice takes 8 px more of each side than other
  empty messages, so that "Aeropuerto Internacional de Vancouver:" (3 px
  too wide before) stays on one line of a 390 px phone.
- **"Last update {TIME}" is one piece** where it follows the sentence on the
  same line (the phone app's line over an older list), so the time is never
  left alone on a line.

## Looking at it without setting it

On a copy of the site served from one's own machine (localhost), adding
`?feednotice=refused` or `?feednotice=blocked` to a board's address shows the
notice for that board's airport. The parameter is read only on localhost, as
`?i18n=provenance` is: on the real site it does nothing, so no address can
put the notice on a real screen.
