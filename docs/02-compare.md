# Comparing Retirement Plans

One plan in isolation tells you whether it works. The Compare Tab tells you which of several
plans is better. It overlays saved runs, where each run is a frozen, reproducible result
you named and kept, so a comparison you made months ago still holds exactly.

## How to Save a Run

The Compare tab starts with a saved run. After the current scenario has finished
simulating, open the profile menu and choose Save Run. The app freezes the current inputs,
simulation seed, and results into a named artifact that you can compare later.

![Save Run dialog with name, description, trials, seed, and source scenario](img/compare-save-run-prompt.png)

The description field is part of the model, not just decoration. Use it to record what the
scenario is trying to test: the change you made, the trade-off you care about, and any
context you will forget later. A useful note might say "retire at 45 with part-time income
through 55" or "larger retirement budget, later career exit." Those notes travel with the
run, so the Compare tab can explain the decision instead of showing anonymous lines on a
chart.

For a quick look, skip the dialog. The button on the Compare tab adds the open plan to the comparison in one click. Change something, come back, and add it again.

## Comparing Scenarios

To show what this looks like, we start from the Demo saver and build two alternatives that
change one big life decision each.

![Saved runs: Demo, Barista FIRE, Fat FIRE](img/compare-01-saved-runs.png)

## The Overview Table

The scenario details table puts the defining inputs and headline outcomes of each plan in
one place. The row that tells the story is Earliest FI Age: 45 for Barista FIRE, 51 for
Demo, and 56 for Fat FIRE. One decision, part-time work versus a bigger budget, moves
the safe retirement date by **eleven** years.

The other rows show the trade-offs behind that date. Barista FIRE reaches financial
independence first and carries the lowest FIRE number ($2.54M), but it leans on
fourteen years of part-time income. Fat FIRE has the highest success rate (93.4%)
and the most comfortable bridge, but it pays for that with six more working years and a
much larger lifetime tax bill. Our default demo profile sits in the middle, as if by design!

![Scenario details table comparing the three plans](img/compare-02-scenario-details.png)

## Success, Side by Side

![Success probability and share of paths funded, all three plans](img/compare-03-success-probability-vs-retirement-age.png)

Overlaying the success curves makes the choice legible at a glance. The three curves have
the same shape but sit at different ages. Barista FIRE (green) crosses the success
threshold around 45, Demo (blue) just after 50, and Fat FIRE (gold) around 56. The right-hand
chart shows the share of paths still funded through the whole retirement, which is where
you can see how each plan holds up deep into old age.

## The Bridge, Side by Side

Because two of these plans retire early, the pre-59½ bridge matters a lot. This view lines
up each plan's bridge: how much liquid money it needs, how much it has, and how reliably
the penalty-free runway lasts. Barista FIRE retires earliest and so has the longest bridge
to cover, which is exactly why its part-time income is doing so much work. Fat FIRE retires
latest and has the shortest, easiest bridge.

![Bridge confidence compared across the three plans](img/compare-04-bridge-confidence-side-by-side.png)

## Outcomes

The outcome charts complete the picture. Median net-worth paths sit almost on top of one
another here, which is itself a finding: these three very different lifestyles all end up
with a similar median estate, so the real difference between them is the years of freedom
and the shape of the spending, not the final balance. The ending distribution shows the
full spread of final outcomes for each plan.

![Median net worth and ending net worth distribution, compared](img/compare-05-median-net-worth.png)

## Spending You Can Enjoy

![Enjoyment-weighted spending across the three plans](img/compare-06-enjoyment-weighted-spending.png)

The last chart re-weights each plan's discretionary spending by how much a dollar is worth
at each age. A higher, more front-loaded line means more money lands while you can enjoy it. This is where
Barista FIRE and Fat FIRE separate most clearly. Fat FIRE ends up with twice the budget for
extras, but most of the increase arrives after 60. Barista FIRE lives on the smallest budget,
and what it buys with the difference is eleven years of free time that no spending chart can show.

## Conclusion

Compare is how you turn "retire at 45 and work part-time" versus "retire at 56 and spend
more" from a gut call into a decision you can defend.

**Next: [Building the Plan — Assumptions →](03-assumptions.md)**

---
<sub>Accurate as of version 1.1.</sub>
