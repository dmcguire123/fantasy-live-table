# Live Table

A live league table for a public ESPN fantasy football league. Open the page
and it reads live scores straight from ESPN in your browser, counts whoever is
ahead right now as winning, and re-ranks the table: top four make the playoffs,
the bottom two are marked. It refreshes every 30 seconds.

Playoff and bottom-two odds come from simulating what is left of the week from
each team's live projection.

Click a team for its trendlines: this week's score against its opponent, and
how its playoff and bottom-two odds have moved. At the bottom of the page, two
more charts show the playoff race and the bottom-two fight, with only the
teams still in them.

ESPN keeps no history of live scores, so the history is recorded and shared: a
scheduled GitHub Action (`.github/workflows/record-odds.yml`) notes every
team's score and projection, works out its playoff and bottom-two odds, and
saves any change to the
`data` branch, which the page reads. On game day (Sunday 12:00 UTC to Monday
05:00 UTC) one run keeps going, recording every 5 minutes and then every minute
through Sunday's games, handing over to a fresh run before GitHub's 6-hour
limit; the rest of the week it records whenever GitHub's best-effort 5-minute
schedule runs it. The Action runs the odds code straight
out of `index.html` (between its "shared with the odds recorder" markers), so
the page and the history always agree. While the page is open it adds its own
30-second samples. Where neither covers a stretch (other leagues, the demo, or
before the shared history started), the line shows a dotted gap, and long
ones are squeezed to a narrow marked band so a night away doesn't crowd the
recorded hours into a corner. Long quiet stretches, when no line moved, are
squeezed the same way, so the minutes when the odds were moving get the room.

One static file, no server, no keys (the odds recorder runs on GitHub Actions). Another public league can be shown with
`?league=<id>&season=<year>` on the URL.
