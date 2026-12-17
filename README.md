# Live Table

A live league table for a public ESPN fantasy football league. Open the page
and it reads live scores straight from ESPN in your browser, counts whoever is
ahead right now as winning, and re-ranks the table: top four make the playoffs,
the bottom two are marked. It refreshes every 30 seconds.

Playoff and bottom-two odds come from simulating what is left of the week from
each team's live projection.

One static file, no server, no keys. Another public league can be shown with
`?league=<id>&season=<year>` on the URL.
