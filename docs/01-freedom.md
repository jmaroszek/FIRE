# The Freedom Tab

Start at the finish line. The Freedom tab answers the question the whole app is built
around: can I retire, and when? It is also the most visual tab in the app. Read it
first. Once you have seen what the app concludes, the careful income and tax
bookkeeping in the later pages makes more sense. It is what produces the 90%.

## The verdict, in three tiles

The top of the Freedom tab is a scoreboard. Three cards turn a thousand simulated
lifetimes into numbers you can act on. They read left to right, from where you are today
to whether the plan works.

![Freedom headline tiles: Coast FIRE, FIRE Number, Plan Success](img/freedom-01-coast-fire.png)

| Tile | What it tells you | Demo reading |
|------|-------------------|--------------|
| **Coast FIRE** | How close today's invested balance is to *coasting*: growing untouched into a full retirement number by a target age, with no further contributions. | 73.8% of the way to coasting to age 60. |
| **FIRE Number** | Two targets. The classic 25x annual expenses rule of thumb, and a simulation-derived number: the portfolio size at which retiring today would clear the success threshold. | 25x is $1.13M. Simulation-derived is $2.78M. |
| **Plan Success** | The share of simulated futures in which the money lasts to the horizon, ending with at least the legacy target and never running dry. | 90.0% success, with a 95% confidence interval of 88.0 to 91.7%. |

The most important habit this tab teaches is to treat the headline as a range, not a
point. A 90% success rate carries sampling noise, so the app reports the Monte Carlo 95%
interval right beside it. If two plans differ by a point of success but their intervals
overlap, that difference is noise, not signal, and you should not reorganize your life
around it.

## Why two FIRE numbers?

The two FIRE numbers usually disagree, and the gap is the point.

The 25x rule is a fast, famous heuristic. It assumes a flat 4% withdrawal forever, which
was calibrated to a 30-year retirement. Someone retiring at 50 needs their money to last
far longer than that.

The simulation-derived number is tuned to this plan. It accounts for your taxes, your
account structure, the ten-year gap before penalty-free access at 59½, and the real
sequence of returns in market history. When the two numbers diverge, that gap is itself
information. It is the distance between the rule of thumb and your reality.

## When can I retire?

If the tiles are the *what*, this chart is the *when*. It is the most compelling single
view in the app.

![Success probability by retirement age, with the earliest safe age marked](img/freedom-02-when-can-i-retire.png)

The green curve is the plan's success probability at every candidate retirement age. It
is flat near zero in the early 30s, because retiring now would almost certainly run out.
It rises steeply through the mid-40s and flattens near 100% by the mid-50s. Where it
first crosses your success threshold and stays above it, the app marks the earliest safe
age. For the Demo saver that is exactly 50, which matches their plan.

The blue bars answer the question every planner asks next: what does one more year of
work actually buy me? Each bar is the jump in success from retiring a year later. They
are tallest in the mid-40s, near the decision boundary, where a single extra year moves
the needle a lot. They shrink to almost nothing past 55, where you would mostly be
working for money you will never spend. That is the app warning you against the "one more
year" trap from the other direction.

## What is the plan sensitive to?

A plan that looks safe on paper can be balanced on one fragile assumption. Two tools pull
that apart.

![Sensitivity tornado and the success surface](img/freedom-03-sensitivity-analysis.png)

The Sensitivity Analysis on the left changes each assumption one at a time and ranks them
by how much they move the success rate. It tells you which variables are worth building
alternative scenarios around. As a rule, planned spending, retirement age, and asset
returns are the ones that matter most.

The Success Surface on the right is a heat map of success across two levers at once:
retirement age on one axis and spending level on the other. It shows how your spending
and your retirement date trade off against each other. Spend less, and you can retire
sooner.

## Two kinds of failure

Most tools only worry about running out of money. FIRE takes seriously that you can also
oversave. Working years longer than you needed to, and dying with a fortune you never
enjoyed, is a failure too. The rest of the tab examines both.

### Undersaving: could it fall short?

The first row sizes the risk of running out. Three tiles put a number on it.

![Undersaving tiles: paths that run short, median shortfall, bridge draw rate](img/freedom-04-paths-that-run-short.png)

For the Demo saver, 7% of paths run short (68 of 1,000). Among the paths that do fail,
the median shortfall is about $587,000, and the worst 10% miss by more than $1M. The
bridge draw rate, 15%, is the share of penalty-free money spent each year across the
early-retirement years. A high number there means the liquid runway is strained.

The next row shows when and how failures happen.

![Survival curve and the histogram of failure ages](img/freedom-05-survival-curve.png)

The Survival Curve is the share of paths still funded at each age. The When Plans Fail
histogram shows the ages at which failures first hit. The steepest drop is always the
decade right after retirement.

That early cliff is worth explaining, because several forces pile up at once. A market
drop the moment you stop earning forces you to sell depressed assets you cannot buy back.
This is sequence-of-returns risk. There is no paycheck to cushion the blow, Social
Security has not started, and the penalty-free bridge is at its longest and most
strained. Clear that first decade with your assets intact and the danger fades quickly,
which is why the curve drops early and then levels off. The levers that help most all
soften those early years: a cash buffer or a rising-equity glidepath on
[Accounts](05-accounts.md), flexible spending through guardrails or VPW on
[Cash Flow](04-cash-flow.md), a larger liquid bridge, working a year or two longer, or a
little part-time income early on.

The last row shows what your actual spending looks like along the way.

![Realized spending across the plan, with percentile bands](img/freedom-06-realized-spending.png)

The Realized Spending chart plots what you actually spend each year as a share of your
plan, across the median and the worst percentiles. If you use flexible spending, this is
where you see the cuts land in bad markets, bounded by the floor and ceiling you set. It
turns "the plan works" into "here is the lifestyle the plan actually delivers, even when
markets misbehave."

### The liquidity bridge: reaching 59½

Retire at 50 and you face a ten-year gap before you can touch tax-advantaged accounts
without a 10% penalty. A plan can hold plenty of total wealth and still fail here if the
wealth is all locked away. Three tiles measure the gap directly.

![Bridge tiles: bridge holds, liquid needed, available over needed](img/freedom-07-retirement-bridge-tiles.png)

For the Demo saver, the bridge holds in 95% of paths, meaning penalty-free money lasts to
59½ without an early-penalty raid. The plan needs about $519,000 of liquid money for the
first five retirement years, which is spending plus the tax on the withdrawals. It has
about $774,000 available, or 1.49 times what it needs.

The chart traces that liquid cushion over time.

![Bridge confidence: penalty-free assets as a percentile fan to 59½](img/freedom-08-bridge-confidence-can-you-reach-59.png)

The percentile fan shows your penalty-free assets from retirement to 59½, from the median
path down to the worst 10%. The companion histogram below it shows the lowest balance
each path reaches during the bridge. As long as that low-water mark stays above zero, the
bridge holds. This is the analysis a net-worth-only model cannot do, and it is the reason
the whole [Accounts](05-accounts.md) structure matters.

You can also stress the bridge on purpose.

![Retire into a crash: a market drop at the worst possible moment](img/freedom-09-retire-into-a-crash.png)

The Retire Into A Crash test drops the market right as you retire, at the single worst
moment for sequence risk, and re-runs the plan. You pick the size of the crash (a 20%
dip, a 35% drop on the scale of 2008, or a 50% depression-scale fall) and how long it
lasts. It answers a fear every early retiree has out loud: what if the market tanks the
year I quit? Because it runs on the same market paths as the base plan, the comparison is
honest.

### Oversaving: could you stop sooner?

The other failure mode is quieter. Three tiles frame it as headroom, never as a mistake
you already made.

![Oversaving tiles: estate above legacy, years unspent, portfolio growth](img/freedom-10-estate-above-your-legacy.png)

For the Demo saver, the median estate ends about $12.6M above the legacy target. That is
roughly 280 years of spending left on the table, and the portfolio grew to about 6 times
its value at retirement. In other words, you lived on far less than the money earned.

The frontier chart shows how much of that you could trade back for freedom.

![Over-saving frontier: success and estate across retirement ages](img/freedom-11-over-saving-frontier.png)

The Over-Saving Frontier plots two things against retirement age at once: success
probability, and the size of the estate you would leave. Read together, they show the
price of each extra working year in estate you will never spend, and let you pick a point
that hits a success target without overshooting it.

The next chart weights spending by when you can enjoy it.

![Spending and satisfaction: enjoyment-weighted spending over life](img/freedom-12-spending-and-satisfaction.png)

Spending and Satisfaction re-weights discretionary spending by how much a dollar is worth
at each age, full value through your active years and tapering later. For the Demo saver,
67% of spending lands in the active years through age 75 and 33% after. A plan that
leaves money for your 80s and 90s is safe, but it may be spending in the wrong decades.

Finally, the full spread of outcomes.

![Ending net worth distribution across all paths](img/freedom-13-ending-net-worth-distribution.png)

The Ending Net Worth Distribution is every path's final balance, with the median marked.
A long right tail is a strong signal of oversaving: most futures end with far more than
you needed. This is the counterweight that keeps "maximize success" from quietly becoming
"work forever."

## So where do these numbers come from?

Every figure on this tab, the 90%, the earliest-safe 50, the shape of that survival
curve, comes from a plan you build across the other tabs: what you earn and spend, where
your money lives and how it is drawn down, the house, the healthcare, and the taxes. But
one plan in isolation only tells you whether it works. The next tab tells you which of
several plans is better.

## Navigation

**Next: [Compare — Plans Side by Side →](02-compare.md)**
