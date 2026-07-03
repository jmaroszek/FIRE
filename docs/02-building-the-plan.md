# Building the Plan — Assumptions, Cash Flow & Accounts

The [Freedom tab](01-the-payoff.md) gave a verdict: 90% success, retire at 50. This
page is where that verdict is actually earned. These three tabs are the backbone of
every plan — what the world does to you (**Assumptions**), what money flows in and out
(**Cash Flow**), and where that money lives and how it's drawn down (**Accounts**).

---

## Assumptions — the things you don't control

Every projection rests on a few facts about the world you can't change: how markets
behave, how fast prices rise, and the basic parameters of your own life. The
**Assumptions** tab gathers exactly those, and nothing else, so they're easy to audit
and hard to fudge.

![The Assumptions tab](img/assumptions-00-overview.png)

**The market model** is the heart of it, and it offers two philosophies. The default,
*Historical Bootstrap*, resamples real joint years of stock, bond, and inflation
history (Shiller's data back to 1871) in multi-year blocks — so the correlations that
actually hurt retirees, like 2022's simultaneous stock-and-bond decline, survive into
the simulation. The alternative, *Parametric*, draws returns from a clean statistical
distribution when you'd rather dial assumptions directly. The Demo saver uses
Bootstrap with a **90% stocks / 10% bonds** allocation and enters returns as
**geometric real CAGRs** (5.0% real for stocks, 1.8% for bonds) — a subtlety that
matters, because entering an arithmetic average instead would silently overstate every
downstream outcome by a percentage point or more.

**Inflation** is modeled as a persistent, mean-reverting process (an AR(1) with a mean,
persistence, and volatility) rather than a flat constant, so a hot inflationary stretch
can cluster the way real ones do. The remaining fields are profile and simulation
plumbing: birth year, horizon age, a flat state-tax rate, the legacy target, and the
Monte Carlo settings — **path count** (more paths, smoother percentiles) and a
**random seed**. That seed is what makes every run *deterministic*: the same inputs
always produce exactly the same numbers, so a change you see is a change you made, not
sampling drift.

Finally, an **Assumptions Summary** rolls up *every* input in the entire plan —
regardless of which tab it's set on — into one read-only table. It's the audit surface
you skim before trusting a result or saving a scenario.

---

## Cash Flow — what comes in and goes out

If Assumptions is the weather, **Cash Flow** is your life: earning, spending, and the
one-time events in between. Three headline stats sit at the top, and they update live
as you edit anything below them.

![Cash Flow — earning and saving](img/cashflow-00-overview.png)

For the Demo saver that's **$125,000/yr gross income**, **$48,000/yr planned
spending**, and a **56% savings rate** — and that savings-rate number is more honest
than most calculators bother to be. It's measured against *take-home* pay (gross minus
modeled income and payroll tax, here $98,686), not gross, so it reflects the real share
of spendable money being invested. Savings rate is the dominant lever in early
retirement, and the math is unforgiving in a motivating way: your savings rate sets
both how fast the pile grows *and* how small a pile you need, so it drives the timeline
far harder than investment return does. At a 56% rate you're funding roughly a year of
retirement for every year you work — which is exactly why a 32-year-old can credibly
target 50.

**Income** starts with a primary salary (with a nominal raise entered the way it
appears on a review letter, then converted to real growth internally), an optional
bonus with its own volatility, and an employer match. Beyond that, any number of
secondary streams — a side hustle, rental income, a spouse's earnings, or a *barista-FI*
part-time gig in early retirement — each with its own active age-range and year-to-year
volatility. The Demo adds $10k/yr of rental income starting at 45. A gutter breakdown
shows the income *mix* so a single dominant salary doesn't hide the smaller streams.

**Expenses** are entered as inflation-aware streams, grouped into sections, each flagged
*essential* or discretionary — a distinction that matters later, because guardrail
spending cuts never touch the essentials. The Demo runs $35k essential + $10k
discretionary living expenses. Two conveniences worth noting: a *Compare Age* readout
shows what the same plan totals at any future age, and any housing costs are pulled in
automatically from the [Housing tab](03-specialist-tabs.md) rather than
re-entered here (which would double-count them).

Below the streams sit a **Life Events** timeline (one-time inflows and outflows,
raises, moves — draggable along an age axis) and two resilience tools: an **Income
Shock Stress Test** that zeroes your wages for a window to model a layoff, and a **Max
Sustainable Spending** solver that answers the inverse of the FIRE question — given
your plan, how much *could* you spend?

### Social Security, corrected for early retirement

![Social Security modeling](img/cashflow-07-social-security.png)

One quietly important detail lives here. The benefit estimate on your ssa.gov statement
assumes you keep working until you claim — but an early retiree *won't*, and the
zero-earning years between quitting and claiming drag the real benefit down. FIRE can
estimate your benefit from the plan's own earnings record instead: it averages your 35
highest covered-wage years (including the $0 years after you retire), applies the
progressive bend-point formula, and then your claiming-age adjustment. A small table
lays out the trade-off between claiming at 62, at full retirement age, and at 70. It's
the difference between an optimistic statement figure and the check you'd actually
receive.

### Spending strategy — rigid, or flexible?

![Spending strategy controls and preview](img/cashflow-08-spending-strategy.png)

Real retirees don't spend a fixed inflation-adjusted amount straight through a market
crash — they tighten up. Modeling spending as perfectly rigid makes failure rates
look worse than they are, so this section lets you choose a *behavior*:

| Strategy | How it spends | Best for |
|----------|---------------|----------|
| **Steady Paycheck** | A constant real amount every year — optionally with **Guyton-Klinger guardrails** that trim discretionary spending when your withdrawal rate runs hot and restore it when markets recover, bounded by a floor and ceiling. | A predictable lifestyle with a safety valve. |
| **Percent of Portfolio** | A share of your *accessible* wealth each year — either a fixed percentage or a **VPW** rate that rises with age to deliberately draw the balance toward zero by the horizon. | Spending that flexes with the market, or a die-with-zero goal. |

Crucially, the percentage strategies spend from **penalty-free accessible** wealth, so
before 59½ they won't propose spending money that's still locked behind the
early-withdrawal penalty. A live preview chart shows the resulting spending
trajectory, and a readout flags when a strategy is starving your discretionary
spending because it's liquidity-bound rather than rate-bound. (Note the distinction:
this sets *how much* to spend; the [Accounts](#accounts) withdrawal policy sets *which
account to tap*.)

---

## Accounts — where the money lives

Two plans with identical net worth can retire years apart, purely because of *how*
that money is held. The **Accounts** tab is about structure: tax treatment, the order
money flows in and out, and — the crux of early retirement — how much of it you can
actually reach before 59½.

![Net worth across five tax pools](img/accounts-01-net-worth.png)

Every account you list collapses into **five tax pools**, and the distinction between
them is the entire game:

| Pool | Tax treatment | Penalty-free access |
|------|---------------|---------------------|
| **Brokerage (taxable)** | Gains taxed when realized (long-term capital gains) | Anytime |
| **Traditional (401k / IRA)** | Pre-tax in, ordinary income out | 59½ |
| **Roth** | After-tax in, tax-free out; contributions reachable early | Contributions anytime; earnings at 59½ |
| **HSA** | Triple tax-advantaged for medical | Medical anytime; other at 65 |
| **Cash** | No growth, no tax drag | Anytime |

The Demo saver holds $250k of net worth — $75k brokerage, $100k traditional, $50k Roth,
$25k HSA, $25k cash, less a $25k student loan. That mix, not just the total, is what
the whole bridge analysis hinges on.

### Contributions, withdrawals, and the glidepath

![Contribution waterfall and withdrawal policy](img/accounts-03-contribution-waterfall.png)

A **Contribution Waterfall** defines where each surplus dollar goes while you're
working — capture the 401(k) match first, then fill an HSA, then a Roth, then spill
into the brokerage, in whatever order you set (and it can change by age). Its mirror
image, the **Withdrawal Policy**, defines the drawdown order in retirement — and it
runs two separate lists, one for *before* 59½ (restricted to penalty-free sources) and
one for *after*, when the locked accounts open. The after-59½ policy can even run a
tax-aware *fill-to-bracket* mode that caps traditional withdrawals at a chosen bracket
and spills the rest to Roth, rather than blindly draining traditional first.

![Allocation and glidepath, with per-pool asset location](img/accounts-06-allocation-glidepath.png)

Allocation isn't a single number, either. A base stock/bond/cash mix can follow an
age-keyed **glidepath** (de-risk approaching retirement, or a rising-equity glide
*through* it), and **asset location** lets individual pools carry their own mix — for
instance, holding bonds in the brokerage to fund the pre-59½ bridge while the Roth stays
all stocks. The engine even charges the capital-gains tax when a glidepath step sells
appreciated brokerage holdings, because that turnover is real.

### Liquidity — the number early retirees actually live on

![Penalty-free accessible wealth over time](img/accounts-09-liquidity-penalty-free-assets-by-source.png)

This is the chart that separates a serious early-retirement tool from a net-worth
projector. It plots your **penalty-free accessible** wealth over time, broken down by
source — the money you could actually spend each year without a penalty. The gap
between retiring and turning 60 is *the bridge*, and a path can be rich on paper yet
fail right here if its wealth is all locked away. Paired with it is the **Roth
Conversion Ladder** — converting traditional money to Roth during low-income early
years so it becomes penalty-free after a five-year seasoning period — which is the
primary tool for building income across that bridge. (Its *tax* consequences get their
own treatment on the [Taxes tab](03-specialist-tabs.md).)

The tab rounds out with a **maximum drawdown** view (the deepest peak-to-trough fall
you'd have to sit through), and a **snapshot recorder** for logging your real balances
over time so you can track actuals against the projection.

### A note on Settings

Tucked behind the gear icon, the **Settings** tab holds the two bits of housekeeping
that don't belong to any one plan. The first is the **spending-category taxonomy** used
by those snapshots and the lifestyle-creep chart — an *add-only* list where names and
order are freely editable but each category keeps a permanent internal id, so renaming
one never breaks your recorded history. The second is an optional **annual tax-data
reminder**: a once-a-year November nudge to refresh the bundled federal brackets and
contribution limits from the IRS's new figures. It never changes the tax data on its own
— it just reminds you to.

---

Income, structure, and access are the load-bearing walls. But three domains — a house,
healthcare, and taxes — are gnarly enough that each earns its own tab.

**Next: [The Specialist Tabs →](03-specialist-tabs.md)**
