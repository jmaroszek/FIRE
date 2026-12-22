# The Assumptions Tab

The [Freedom Tab](01-freedom.md) gave you a verdict, and the [Compare Tab](02-compare.md) weighed it against the alternatives. Both of them read from a plan you have not built yet. The next several pages walk through where that plan comes from. The natural place to start is the ground it all stands on -- your assumptions.

## The Things You Don't Control

Every projection rests on a handful of facts about the world you cannot set by choice: how markets behave, how fast prices rise, and the basic parameters of your own life. The Assumptions tab gathers those inputs in one place, so the foundation of the plan is easy to inspect before you trust any conclusions in the other tabs.

![The Assumptions tab](img/assumptions-00-overview.png)

The page is short on purpose. Who you are and how markets behave sit at the top, the settings most plans never need are folded away under Advanced Settings, and a summary rolls the whole plan into a compact table (some of these assumptions come from other tabs).

## Profile

The first tile sets the frame around the entire run.

![Profile and market model](img/assumptions-01-profile.png)

| Input | What it sets |
|-------|--------------|
| Birth Year & Plan To | The span of years the engine simulates. |
| Retirement Age | The year your salary stops. The top bar changes the same number. If you have already retired, enter the age you stopped and every tab adapts. |
| Legacy | The real-dollar amount the plan must still hold at the end to count as a success. Leave it at zero for a pure die-with-zero plan, or raise it for children, donations, or safety. |
| State Tax | A flat state tax rate, not a full state-by-state model, which would be significantly more complicated. Federal tax, however, is modeled in full detail. |
| Success Threshold | The success probability a plan must clear to be called safe. |

## Partner

Turn on Plan With A Spouse if you are married and file taxes together. The plan then uses joint tax brackets and limits, and follows two people: two paychecks, two retirement dates, two Social Security benefits, and Medicare when each of you reaches 65. Enter spending, balances and marketplace premiums for the household.

| Input | What it sets |
|-------|--------------|
| Partner's Salary, Raise & Match | Their pay while they work. It can fund their own 401(k) and an IRA for each of you. |
| Stops Work | The same year as you, or at an age of their own. If one of you works longer, marketplace insurance waits until you have both stopped. |
| Social Security | Their own statement, or an estimate from their pay. Once you have both claimed, the lower earner gets at least half of the other's full benefit. |
| After The First Death | Who dies first and at what age. The survivor keeps the larger benefit, files as single, and spends the share you set. |

It is worth leaving the survivor years on. The same income is taxed at higher rates for one person, and one benefit stops, so a plan that ignores them looks safer than it is. The guided setup assumes the older of you dies at 85 or later.

Balances are shared, and rules that depend on age, such as 59½ and required withdrawals, follow your age and not your partner's. If the two of you are far apart in age, read the years around those dates with care.

## Advanced Settings

![Advanced settings](img/assumptions-02-advanced.png)

| Input | What it sets |
|-------|--------------|
| Monte Carlo Paths | How many simulated lifetimes run. More paths smooth the percentile bands, at the cost of compute time. I suggest keeping this number low while you tweak the plan ($\leq$ 1k), then raise it to ~5-10k at the end for robust results. You can then save the run to the compare tab. |
| Random Seed | Fixes the random draw, so the same inputs always produce the same outputs, which is what makes two scenarios honestly comparable. |
| Coast Target Age | The age by which existing assets alone must compound into a full retirement, with no further contributions (Coast FIRE). |
| Longevity Table | The death rates behind the Money Outlasts You figure on Freedom. |
| Dividend and Bond Yields | The part of each return your brokerage account pays out, and is taxed on, every year. |

### Keeping an Old Plan Current

A plan is written in the dollars of the year it starts. Open one from an earlier year and the app offers to move it to the current one. Pay, spending, and loans are carried forward at the plan's own growth rates, and you enter today's account balances yourself. One undo takes it back.

## The Market Model

There are two market model modes. **Real History (Bootstrap)** is the default. It resamples real years of stock, bond, and inflation history from Shiller's dataset, going back to 1871. This is useful because it tests your plan against sequences that actually happened, including the years when stocks, bonds, and inflation all moved against a retiree at once.

You can use the bootstrap mode in two ways. With **Mean Shift** (under Advanced Settings) off, returns come straight from history, and you do not need to manually enter stock and bond returns. With Mean Shift on, the app keeps the historical volatility and correlations, but re-centers the long-run compound annual growth rates (CAGR). That lets you say, in effect, "use real historical sequences, but assume a more conservative stock return."

Parametric mode, called **Your Own Averages**, is the simpler statistical alternative. It draws returns from lognormal distributions, using your entered CAGRs and volatilities. That trades away the real historical sequencing for direct control over every input. In most cases, the results will be similar whether you use the bootstrap or parametric mode, as long as the CAGRs and volatility are similar.

One last convenience: the nominal and real toggle changes how returns are entered and displayed; the engine always stores real CAGRs internally.

## Inflation

Inflation gets its own model rather than a flat constant.

The engine treats it as a persistent, mean-reverting process rather than a flat constant, using a standard statistical model called AR(1): each year's inflation is a blend of last year's inflation and a random shock, pulled back toward a long-run average. That is what lets hot or cold stretches (like 2021 to 2023) cluster realistically instead of snapping back to average every year. In parametric mode, the average rate and two advanced settings decide how strongly a hot or cold year carries into the next, and how much it swings from year to year. In Bootstrap mode, inflation is drawn jointly with historical stock and bond returns, so those AR(1) settings sit idle and the historical record does the work.

## The Assumptions Summary

The tabs that follow will each add a piece to the plan. The summary at the bottom of this tab is where you can see all of your assumptions in one place. Read it before you trust a result, save a run, or start a comparison.

![Assumptions summary table](img/assumptions-03-assumptions-summary.png)


**Next: [Cash Flow →](04-cash-flow.md)**

---
<sub>Accurate as of version 1.1.</sub>
