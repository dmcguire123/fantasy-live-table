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

Once the regular season is over, the page becomes a playoff tracker. Each
title game gets a card: live score, projection, chance of winning, players
left, points still to come by kickoff, a win-chance line, and the lineups side
by side. Below are the bracket with title odds, the consolation games, and the
final regular-season table on its own tab. Chances of winning come from both
sides' live projections and how many points are still to come; how uncertain
those points are was measured on this league's 2026 regular season
(`VARIANCE_PER_POINT`). Game clocks come from
ESPN's NFL scoreboard. `?demo` plays the week at speed with made-up scores.

ESPN keeps no history of live scores, so the history is recorded and shared: a
scheduled GitHub Action (`.github/workflows/record-odds.yml`) notes every
team's score and projection, works out its playoff and bottom-two odds (in the
playoffs, its chances of winning the game and the title), and
saves any change to the
`data` branch, which the page reads. While NFL games are on (by ESPN's
schedule), or one kicks off within 8 hours, one run keeps going, recording
every 5 minutes and then every minute through the games, handing over to a
fresh run before GitHub's 6-hour limit; away from games it records whenever
GitHub's best-effort 5-minute schedule runs it. The Action runs the odds code straight
out of `index.html` (between its "shared with the odds recorder" markers), so
the page and the history always agree. While the page is open it adds its own
30-second samples. Each team is one solid line, and the time axis only covers the
games, back to back (by ESPN's schedule): the hours between them are left out.

One static file, no server, no keys (the odds recorder runs on GitHub Actions). Another public league can be shown with
`?league=<id>&season=<year>` on the URL.
