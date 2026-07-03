# The Payoff — Freedom & Compare

*Start at the finish line.* This is the tab that answers the only question that
really matters — **can I retire, and when?** — and it's where the app is at its most
visual. Read this first; then the meticulous income-and-tax bookkeeping in the later
pages reads as *"so this is what earns that 90%,"* rather than a lot of data entry.

Everything below is the built-in **Demo** saver: 32 years old, retiring at 50,
planning through age 90.

---

## The verdict, in three tiles

The top of the **Freedom** tab is a scoreboard. Three headline cards translate a
thousand simulated lifetimes into numbers you can act on.

![Freedom headline tiles: Coast FIRE, FIRE Number, Plan Success](img/freedom-01-coast-fire.png)

| Tile | What it tells you | Demo reading |
|------|-------------------|--------------|
| **Plan Success** | The share of simulated futures in which the money lasts to the horizon (here, ending with at least the legacy target and never running dry). | **90.0%** success, with a **95% confidence interval of 88.0–91.7%**. |
| **FIRE Number** | Two targets: the classic *25× annual expenses* rule of thumb, and a simulation-derived number — the portfolio size at which retiring *today* would clear the success threshold. | 25× = **$1.09M**; simulation-derived = **$2.02M**. |
| **Coast FIRE** | How close today's invested balance is to being able to *coast* — grow untouched to a full retirement number by a target age with no further contributions. | **74.8%** of the way to coasting to age 60. |

The single most important habit this tab teaches: **treat the headline as a range, not
a point.** A 90% success rate carries sampling noise, so the app reports the Monte
Carlo 95% interval right beside it. If two plans differ by a point of success but
their intervals overlap, that difference is noise, not signal — and you shouldn't
reorganize your life around it.

> **Why two FIRE numbers?** The 25× rule is a fast, famous heuristic that assumes a
> flat 4% withdrawal forever. The simulation-derived number accounts for *this*
> plan's taxes, its account structure, the fifteen-year gap before penalty-free
> access, and the actual sequence risk in the market history. The two diverging is
> itself information — it's the gap between the rule of thumb and your reality.

---

## When can I retire?

If the tiles are the *what*, this chart is the *when* — and it's the most compelling
single view in the app.

![Success probability by retirement age, with the earliest safe age marked](img/freedom-02-when-can-i-retire.png)

The green curve is the plan's success probability at **every** candidate retirement
age. It's flat near zero in the early 30s (retire now and you'd almost certainly run
out), rises steeply through the mid-40s, and flattens near 100% by the mid-50s. Where
it first crosses your success threshold and stays above it, the app marks the
**earliest safe age** — for the Demo saver, exactly **50**, matching their plan.

The blue bars answer the follow-up question every planner asks: *what does one more
year of work actually buy me?* Each bar is the jump in success from retiring a year
later. Notice they're tallest in the mid-40s — near the decision boundary, a single
extra year moves the needle enormously — and shrink to almost nothing past 55, where
you'd mostly be working for money you'll never spend. This is the app quietly warning
against the *"one more year"* trap from the other direction.

---

## What is the plan actually sensitive to?

A plan that looks safe on paper can be quietly balanced on one fragile assumption.
Two tools pull that apart.

![Sensitivity tornado and the success surface](img/freedom-03-sensitivity-analysis.png)

The **Sensitivity Analysis** (left) perturbs each assumption one at a time and ranks
them by how much they move the success rate — a *tornado* chart, widest bars on top.
It tells you where to spend your worry: if market return dominates the chart and your
state tax barely registers, you know which number to pressure-test and which to stop
fiddling with.

The **Success Surface** (right) is a heat map of success across two levers at once —
retirement age on one axis, spending level on the other — with a "you are here"
marker on your current plan. It turns the retire-or-spend trade-off into something you
can *see*: to hold the same success color, you can retire later **or** spend less, and
the surface shows you the exact exchange rate between the two.

---

## The two ways a plan can be wrong

Most tools only worry about running *out* of money. FIRE takes seriously that you can
also badly *over*-save — working years you didn't need to, and dying with a fortune
you never enjoyed. The Freedom tab is split to examine both failure modes honestly.

### Undersaving — could it fall short?

![Survival curve and the age plans fail](img/freedom-05-survival-curve.png)

When a plan does fail, this section sizes the damage rather than just flagging it. The
**Survival Curve** shows the share of paths still funded at each age; the **When Plans
Fail** histogram shows *when* the failures hit. The steepest drop is always the decade
right after retirement — the app is explicit about why: a market drop the moment you
stop earning forces you to sell depressed assets you can't buy back
(*sequence-of-returns risk*), with no paycheck to cushion it, before Social Security
starts. Alongside these, the app reports how many paths run short, the **median
shortfall** among those that do, and how hard the pre-59½ years are being pushed.

### The bridge to 59½ — the early-retiree's real problem

![Bridge confidence: can you reach 59½?](img/freedom-08-bridge-confidence-can-you-reach-59.png)

Retire at 50 and you face a **ten-year gap** before you can touch tax-advantaged
accounts without a 10% penalty. A plan can have plenty of *total* wealth and still
fail here if it's all locked away. This section stress-tests exactly that bridge — how
confidently your penalty-free money (brokerage, cash, and seasoned Roth conversions)
covers spending until the locked accounts open, and how a market crash at the worst
possible moment would strain it. It's the analysis a net-worth-only model can't do,
and it's the reason the whole [Accounts](02-building-the-plan.md) structure
matters.

### Oversaving — the opposite mistake

![Estate above legacy, years of spending left unspent](img/freedom-10-estate-above-your-legacy.png)

For a saver with no bequest goal, ending with millions isn't a triumph — it's a signal
you traded too many years of freedom for a number you never spent. The app frames this
as *headroom*, never as a failure: how far the median estate sits above your legacy
target, how many years of spending you're leaving on the table, and how much the
portfolio grew *after* you stopped working. It's the counterweight that keeps
"maximize success" from silently becoming "work forever."

---

## Compare — plans side by side

One plan in isolation tells you whether it works. **Compare** tells you which of your
plans is *better* — by overlaying saved simulation runs, each a frozen, reproducible
result you named and kept.

![Success probability curves, three plans overlaid](img/compare-03-success-probability-vs-retirement-age.png)

Here three saved runs are stacked: a standard-advice **Baseline** (91% success), an
aggressive **"Free at 43 — Die With Zero"** that front-loads spending and accepts more
risk (69%), and a **"Best Plan"** tuned as a realistic middle ground (83%). Overlaid,
their success-vs-age curves make the trade-off legible at a glance: the aggressive plan
retires earliest but its curve sits lowest and its funded-paths line falls away fastest.

Below the charts, a **Scenario Details** table lines up the defining parameters and
headline outcomes of each run — retirement age, FIRE number, success, median ending
net worth, savings rate, tax rate, spending strategy — so the differences are explicit
numbers, not vibes.

![Median net worth and ending-net-worth distribution, compared](img/compare-05-median-net-worth.png)

The outcome charts complete the picture: median net-worth trajectories side by side,
and the full spread of ending outcomes as a distribution — a curve sitting to the right
is better across the board, while a steep rise near zero is downside risk. This is how
you turn *"retire at 50, spend less"* versus *"retire at 55, spend more"* from a gut
call into a comparison you can defend.

---

## So where do these numbers come from?

Every figure on this tab — the 90%, the earliest-safe 50, the shape of that survival
curve — is downstream of a plan you build across five tabs: what you earn and spend,
where your money lives and how it's drawn down, the house, the healthcare, and the
taxes. That's the bookkeeping this verdict is made of.

**Next: [Building the Plan →](02-building-the-plan.md)**
