# Building the Plan — Assumptions

The [Freedom tab](01-freedom.md) gave a verdict and [Compare](02-compare.md) weighed it
against the alternatives. The next several pages are where that verdict is earned. This
one covers the things you don't control.

## Assumptions: The Things You Don't Control

Every projection rests on a few facts about the world you can't change: how markets
behave, how fast prices rise, and the basic parameters of your own life. The Assumptions
tab gathers exactly those, and nothing else, so they are easy to audit and hard to fudge.

![The Assumptions tab](img/assumptions-00-overview.png)

The market model is the heart of it, and it offers two philosophies. The default,
Historical Bootstrap, resamples real joint years of stock, bond, and inflation history
(Shiller's data back to 1871) in multi-year blocks. That way the correlations that
actually hurt retirees, like 2022's simultaneous stock-and-bond decline, survive into the
simulation. The alternative, Parametric, draws returns from a clean statistical
distribution when you would rather dial assumptions directly. The Demo saver uses
Bootstrap with a 90% stocks / 10% bonds allocation and enters returns as geometric real
CAGRs (5.0% real for stocks, 1.8% for bonds). That subtlety matters, because entering an
arithmetic average instead would silently overstate every downstream outcome by a
percentage point or more.

Inflation is modeled as a persistent, mean-reverting process (an AR(1) with a mean,
persistence, and volatility) rather than a flat constant, so a hot inflationary stretch
can cluster the way real ones do. The remaining fields are profile and simulation
plumbing: birth year, horizon age, a flat state-tax rate, the legacy target, and the
Monte Carlo settings. Path count sets how smooth the percentiles are, and the random seed
is what makes every run deterministic. The same inputs always produce exactly the same
numbers, so a change you see is a change you made, not sampling drift.

Finally, an Assumptions Summary rolls up every input in the entire plan, regardless of
which tab it is set on, into one read-only table. It is the audit surface you skim before
trusting a result or saving a scenario.

**Next: [Cash Flow →](04-cash-flow.md)**
