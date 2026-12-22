# The Freedom Tab

The Freedom tab answers the question the whole app is built around: when can I retire? Once you see the payoff, the careful income, expense, and account bookkeeping on the planning tabs seems worthwhile.

## The Verdict

The page opens with the answer in a sentence: how often the plan works at your chosen retirement age, whether that meets your target, and what would change it. If the plan falls short, it names the retirement age or the spending cut that would get there. If there is room to spare, it says how much. The Demo is a near miss: retiring at 50 works in 88.2% of futures, and one more year of work, or spending about 2% less, reaches the 90% target.

![The verdict and headline tiles](img/freedom-00-overview.png)

The success rate also stays in the top bar on every tab, next to your retirement age, so you can see what each edit does as you make it.

## The Hero Tiles

The top of the Freedom tab is a scoreboard. Three cards turn a thousand simulated
lifetimes into numbers that help assess where you are today, and whether your strategy will work going forward.

![Freedom headline tiles: Coast FIRE, FIRE Number, Plan Success](img/freedom-01-coast-fire.png)

| Tile | What it tells you | Demo example |
|------|-------------------|--------------|
| **Coast FIRE** | How close today's invested balance is to *coasting*: growing untouched into a full retirement number by a target age, with no further contributions. | 92.9% of the way to coasting to age 60. |
| **FIRE Number** | Two targets. The classic 25x annual expenses rule of thumb, and a simulation-derived number: the portfolio size at which retiring today would clear the success threshold you set in the assumptions tab. | 25x is $1.13M. Simulation-derived is $3.44M. |
| **Plan Success** | The share of simulated futures in which the money lasts to the horizon, ending with at least your legacy target and never running dry. | 88.2% success, with a 95% confidence interval of 86.1 to 90.1%. That is just short of the 90% target. |

Plan Success treats every plan as if you live to the horizon. Below it, **Money Outlasts You** weighs each failure by the odds of being alive to see it, using Social Security death rates. Running dry at 88 counts for less than running dry at 60, so this number is usually a little higher. The survival curve further down draws your own odds of being alive next to the money's.

## Why Two FIRE Numbers?
The two numbers often disagree, as they do here, and the gap is the point.

The 25× rule comes from William Bengen's 1994 study and the Trinity Study that followed it. Both looked at US market history from about 1926 to 1995 and asked how much a retiree could withdraw without running out over 30 years. The answer, roughly 4% of the starting balance rising with inflation, implies a target of about 25 times your annual spending. But that result rests on assumptions that do not hold for everyone: a 30-year retirement, a balanced stock/bond mix (Bengen used 50/50), and no taxes. Someone retiring at 50, invested 90/10, and paying tax on withdrawals is a different case entirely.

The simulation-derived number rebuilds the answer for this specific plan. It uses your allocation, your taxes, the ten-year gap before penalty-free access at 59½, your success threshold, and a full century and a half of market history rather than a single 30-year rule. Because this tile asks what it would take to retire today, funding a far longer retirement with a long locked-account bridge in front of it, the honest number lands well above 25×. When the two diverge, that distance is the space between a famous rule of thumb and your reality.

## When Can I Retire?

This is my favorite plot in the whole app.

![Success probability by retirement age, with the earliest safe age marked](img/freedom-02-when-can-i-retire.png)

The green curve is the plan's success probability at every possible retirement age. For the Demo profile, it stays near zero until the mid-40s, climbs steeply to 50, and levels off near 100% past the mid-50s. The app marks the earliest safe retirement age according to your risk tolerance; for this saver, that age is 51.

The blue bars answer the question every planner asks next: what does one more year of
work actually buy me? Each bar is the jump in success from retiring a year later. They
are tallest in the late 40s, near the decision boundary, where a single extra year moves
the needle a lot. They shrink to almost nothing past 55, where you would mostly be
working for money you will never spend.

## What Is the Plan Sensitive To?

A plan that looks safe on paper can be based on one fragile assumption. Two tools pull
that apart.

![Sensitivity tornado and the success surface](img/freedom-03-sensitivity-analysis.png)

The Sensitivity Analysis on the left changes each assumption one at a time and ranks them
by how much they move the success rate. It tells you which variables are worth building
alternative scenarios around. As a rule of thumb, planned spending, retirement age, and asset
returns are the ones that matter most.

The Success Surface on the right is a heat map of success across two levers at once:
retirement age on one axis, and spending on the other. It shows how your spending
and your retirement date trade off against each other. Spend less, and you can retire
sooner and safer.

## Two Kinds of Failure

Most tools only worry about running out of money. FIRE takes seriously that you can also
oversave. Working years longer than you needed to, and dying with a fortune you never
enjoyed, is a failure too. The rest of the tab examines both failure modes.

## Undersaving: Could It Fall Short?

The first row sizes the risk of running out. Three tiles put a number on it.

![Undersaving tiles: paths that run short, median shortfall, bridge draw rate](img/freedom-04-paths-that-run-short.png)

For the Demo saver, 6% of paths run short (60 of 1,000). The rest of the failures got through, but only by raiding a locked account early and paying the penalty. Among the paths that run short, the median shortfall is about $715,000. That is the typical amount of lifetime spending a failing path cannot cover, the gap the retiree would have to give up. A small shortfall means the plan is close: a little extra income or some belt-tightening in bad years would likely close it. A large one means the plan is unstable at its core, not just unlucky. The third tile, the bridge draw rate of 17%, is the share of penalty-free money spent each year in the early-retirement years, and a high value warns that the liquid runway is strained.

## Longevity
The next row shows when and how failures happen.

![Survival curve and the histogram of failure ages](img/freedom-05-survival-curve.png)

The survival curve is the share of paths still funded at each age. The failure-age histogram shows when failing paths first run short. In early-retirement plans, the steepest drop often comes in the decade right after retirement, because several risks arrive together: paychecks have stopped, Social Security has not started, and the penalty-free bridge is at its longest.

If the plan clears that first decade with your assets intact, the danger fades. The best levers all soften those early years: a cash buffer or rising-equity glidepath on [Accounts](05-accounts.md), flexible spending with guardrails on [Cash Flow](04-cash-flow.md), a larger liquid bridge, or part-time income early in retirement.

## Realized Spending
The last row of this section shows what your actual spending looks like along the way.

![Realized spending across the plan, with percentile bands](img/freedom-06-realized-spending.png)

The Realized Spending chart plots what you actually spend each year as a share of your
plan, across the median and the worst percentiles. If you use flexible spending, this is
where you see the cuts land in bad markets, bounded by the floor and ceiling you set. It
turns "the plan works" into "here is the lifestyle the plan actually delivers, even when
markets misbehave."

## The Liquidity Bridge: Reaching 59½

Retire at 45 and you face a 15-year gap before you can touch tax-advantaged accounts
without a 10% penalty. A plan can hold plenty of total wealth and still fail here if the wealth is locked inside accounts you cannot safely spend yet. Three tiles measure that gap directly.

![Bridge tiles: bridge holds, liquid needed, available over needed](img/freedom-07-retirement-bridge-tiles.png)

For the Demo saver, the bridge holds in 90% of paths, meaning penalty-free money lasts to
59½ without an early-penalty raid. The plan needs about $511,000 of liquid money for the
first five retirement years. That includes spending, withdrawal taxes, and taxes created by Roth conversions. At retirement, the plan has about $712,000 available, or 1.39 times what it needs.

The chart traces that liquid cushion over time.

![Bridge confidence: penalty-free assets as a percentile fan to 59½](img/freedom-08-bridge-confidence-can-you-reach-59.png)

The percentile fan shows your penalty-free assets from retirement to 59½, from the median
path down to the worst 10%. The companion histogram below it shows the lowest balance
each path reaches during the bridge. The median line tells you what a typical path looks like, but the lower bands are the real warning signal. If the bad paths scrape zero before 59½, the plan may need early penalties, lower spending, or extra income even if total net worth still looks healthy.

Your own risk tolerance decides how much cushion is enough. You may want every path to keep at least $100,000 of penalty-free assets, or you may accept a thinner runway if it lets you retire sooner. This is the analysis a median net-worth-only model cannot do, and it is why the [Accounts](05-accounts.md) structure matters.

### Tested Against Actual History
Simulated futures are shuffled history. This tile uses the real thing: it runs your plan from every start year with enough data behind it, back to 1871, and marks the ones that would have run short. It is a small sample, and neighboring start years share most of their markets, so read it as a gut check on the success rate and not as a second probability. The Demo would have worked in 76 of 97 starting years. The misses cluster around a few bad stretches, such as retiring into the high inflation of the 1970s.

![The plan run from every historical start year](img/freedom-09-history.png)

### Stress Test
The *Retire Into a Crash* tile drops the market right as you retire and re-runs the plan. You pick the size of the crash, from a 20% dip to a 50% depression-scale fall, and how long it lasts. It answers the early-retirement fear directly: what if the market tanks the year I quit? Because it runs against the same plan as the base case, the comparison shows how much of your bridge depends on markets behaving at the start. For the Demo, a 35% fall over two years cuts success from 88% to 43%, which shows how much a stock-heavy plan depends on its first years. You can control the impact of market crashes through asset allocation.

![Retire into a crash: a market drop at the worst possible moment](img/freedom-crash-test-populated.png)

## Oversaving: Could You Stop Sooner?

The other failure mode is less serious, but it is still worth considering: are you working longer than you need to?

Three tiles help you assess that.

![Oversaving tiles: estate above legacy, years unspent, portfolio growth](img/freedom-10-estate-above-your-legacy.png)

For the Demo saver, the median estate ends about $13.9M above the legacy target. That is roughly 308 years of spending left on the table, and the portfolio grows to about 6.7 times its retirement value.

That does not mean the model is broken. It means the Demo plan is buying a lot of safety. It targets 90% success, uses a Steady Paycheck spending strategy, and lets guardrails raise only discretionary spending, to at most twice the plan, however well markets do. The result is a plan sized for the fragile tail, while most ordinary and good paths keep compounding the surplus instead of spending it. The relatively stock-heavy allocation widens that spread: it creates more early-sequence risk to survive, but also more upside when the early years go well.

### Success and Legacy

The next question is whether all of that safety is worth the extra working years. The frontier chart puts the trade-off on one screen.

![Over-saving frontier: success and estate across retirement ages](img/freedom-11-over-saving-frontier.png)

The Over-Saving Frontier puts a price tag on one more year of work. Early on, another year may buy a real jump in success. Later, the success line flattens, but the estate line keeps rising. That is the point where caution starts turning into money you are unlikely to use.

That frontier is still a median view. The ending net worth distribution checks whether the oversaving signal is broad across many futures, or just the middle path looking unusually rich.

![Ending net worth distribution across all paths](img/freedom-13-ending-net-worth-distribution.png)

The Ending Net Worth Distribution is every path's final balance, with the median marked.
A long right tail means the oversaving signal is not just one lucky outcome. Many futures
end with far more than the plan needed. This is the counterweight that keeps "maximize
success" from quietly becoming "work forever."

### Spending and Satisfaction

A large estate is one kind of oversaving. The next chart asks a related lifestyle question: did you use your money to actually improve your life?

![Spending and satisfaction: enjoyment-weighted spending over life](img/freedom-12-spending-and-satisfaction.png)

This plot re-weights discretionary spending by how much a dollar is worth
at each age: full value through your active years, then tapering later. For the Demo saver, 67% of spending lands in the active years through age 75 and 33% after. A plan that leaves money for your 80s and 90s is safe, but it may be too conservative, because you save a majority of your wealth for when you can enjoy it the least.

For someone with the Demo profile's shape, a better life might mean pulling more wealth earlier into retirement, even if that is not the most tax-efficient move on paper. The goal would be to make the orange line rise sooner: more travel, hobbies, generosity, or flexibility while those dollars still have high enjoyment value. Tax optimization matters, as we will see on the Taxes tab, but that should not be your only concern when it comes to money.

The large spike (in blue) near the end of life is different. That is not the app assuming a burst of late-life fun spending. It comes from the modeled end-of-life healthcare costs, estimated on the [Healthcare tab](07-healthcare.md). It belongs in the plan because it is a real expense, and you should save for it, but it is unlikely to make you as happy as early life travel, for instance.

---

That is the oversaving section's final check. The goal is not to make the estate as small
as possible or spend every dollar early. It is to see whether the plan is trading years of freedom for safety you actually value.

## So Where Do These Numbers Come From?

The Freedom tab is the verdict, not the whole model. Its charts are produced by the plan
you build across the planning tabs: income and spending on [Cash Flow](04-cash-flow.md),
account structure and withdrawal order on [Accounts](05-accounts.md), housing choices on
[Housing](06-housing.md), healthcare costs on [Healthcare](07-healthcare.md), taxes on
[Taxes](08-taxes.md), and the market assumptions behind the simulation.

That verdict is still only one scenario. It can tell you whether the current plan works,
where it breaks, and whether it looks overbuilt. The next question is comparative: what
if you retire earlier, spend more, keep part-time income, change the bridge, or accept a
lower success threshold? The Compare tab puts those alternatives side by side, so the
decision is not just "does this plan work?" but "which version of the plan gives the best
trade-off?"

**Next: [The Compare Tab →](02-compare.md)**

---
<sub>Accurate as of version 1.1.</sub>
