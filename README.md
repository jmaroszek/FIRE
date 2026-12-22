# Financial Independence Retire Early (FIRE)

> When can I retire?

That question is deceptively hard to answer, especially if you want to retire early.
A lot can happen after you stop working, and the earlier you do so, the more
unpredictable your future becomes.

A spreadsheet can tell you that 25× your expenses
*should* last forever at a 4% withdrawal rate, but it can't tell you what happens if
the market drops the year you retire, how you'll pay the bills for the fifteen years
before you can touch your 401k, or how much of your Social Security check the IRS will
quietly claw back three decades from now. Those interactions are where early-retirement
plans succeed and fail — and they are left out of most models.

**FIRE** is a desktop app that models all of it. You describe your financial life — your
income, spending, accounts, taxes, housing, and healthcare — and it runs thousands of
simulated futures against a century and a half of real market history, then tells you a
*range* of possible outcomes: not "you'll have $2.1M," but "you succeed in 90% of
futures, and here's what the other 10% look like."

![The Freedom tab — the retirement verdict](docs/img/freedom-00-overview.png)

*The Freedom tab: the retirement verdict, built live from the plan behind it.*

Notably, you can create many scenarios, each with a distinct retirement strategy — modeling
different account-contribution strategies, asset allocations, spending rules, and much
more. Perhaps you want to retire at 45 on a leaner budget, or work three more years and
have money to spare for travel.

The beautiful thing is you can save and compare unlimited scenarios. On the Compare tab, the app lays them over one another so you see the trade-offs directly: where one plan's success curve pulls ahead, where another leaves more on the table, and what three extra years of work actually buy you. The point isn't to find the single "right" plan — it's to see the shape of your options clearly enough to choose.

## Why I Built This

I built FIRE to answer my own early-retirement questions. Past a certain point, online
compound-interest calculators and simple heuristics like the 4% rule become misleading:
*okay, but what happens when I need to withdraw $75k for a home down payment, or my car
breaks down, or I get a raise in five years?* Those complexities are difficult to model
in a spreadsheet, and I'm not aware of another tool that answers them well.

These pages are written for two readers at once: **family and friends** who want to
understand what the tool does and why it's trustworthy, and **recruiters and engineers**
who want to see how it's built. They stay high-level where they can and get technical
where that's the interesting part.

## The Demo

If you're reading this to figure out how much money I have, you'll be disappointed —
every screenshot comes from a built-in **Demo** profile: a 32-year-old earning about
$125k a year, saving 56% of their take-home pay (not uncommon in the FIRE community), and
aiming to retire at 50.

Every plot in these documents is live output, captured straight
from the running app.

> The numbers and most screenshots in these pages come from version 1.0. Version 1.1 changed
> several tax and Social Security rules, so the same demo plan now gives somewhat different
> results. The [changelog](CHANGELOG.md) lists every change.

## How the App Is Organized

The interface follows the shape of the decision itself, in three phases — **Setup**,
**Plan**, and **Decide**:

| Stage | Tabs | The question it answers |
|-------|------|-------------------------|
| **Setup** | Assumptions | What must I take as given — markets, inflation, and everything else outside my control |
| **Plan** | Cash Flow · Accounts · Housing · Healthcare · Taxes | Where does the money come from, where does it live, and what does it cost? |
| **Decide** | Freedom · Compare | When can I retire, and how does this plan compare to the alternatives? |

A defining design choice: **inputs live next to the charts they drive.** Your salary
sits on the same tab as your savings-rate readout; the Roth-conversion ladder sits next
to the liquidity chart it feeds. There's no giant settings form — every tab is a
self-contained workbench focused on one concept. The Decide tabs go a step further,
letting you split-test your assumptions to see how much each variable actually moves your
odds.

## Read in This Order

These documents are a guided tour. We start at the finish line — the payoff — because
once you've seen what the app concludes, the careful bookkeeping that produces it is far
more interesting.

Each tab of the app has its own page. The first two are the payoff (the Decide tabs);
the middle six are the plan you build; the last two explain the engine and its boundaries.

| # | Page | What's in it |
|---|------|--------------|
| 1 | [Freedom](docs/01-freedom.md) | The retirement verdict: success probability, the earliest safe age, and the two failure modes, running out and oversaving. |
| 2 | [Compare](docs/02-compare.md) | Weighing saved plans side by side, with three demo scenarios that retire at 45, 50, and 56. |
| 3 | [Assumptions](docs/03-assumptions.md) | The things you don't control: the market model, inflation, and your profile. |
| 4 | [Cash Flow](docs/04-cash-flow.md) | Income, spending, the savings rate, Social Security, and spending strategy. |
| 5 | [Accounts](docs/05-accounts.md) | The five tax pools, contribution and withdrawal order, the glidepath, and the pre-59½ bridge. |
| 6 | [Housing](docs/06-housing.md) | The home as a first-class asset, kept out of the FIRE-success math. |
| 7 | [Healthcare](docs/07-healthcare.md) | The pre-Medicare wild card: ACA subsidies, IRMAA, and long-term care. |
| 8 | [Taxes](docs/08-taxes.md) | Lifetime tax, the Roth conversion ladder, RMDs, and the TCJA-sunset stress test. |
| 9 | [App Architecture](docs/09-app-architecture.md) | The engineering: a Python simulation engine, a local sidecar, and a React desktop shell. |
| 10 | [Modeling Assumptions & Limitations](docs/10-assumptions-and-limitations.md) | The full register of the simplifications the model makes, and what to keep in mind acting on the results. |

**Next: [The Freedom Tab →](docs/01-freedom.md)**

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): use,
modify, and share it freely for any **noncommercial** purpose — personal use, study,
hobby projects. **Commercial use requires a separate license.**

---
<sub>Text accurate as of version 1.1.</sub>
