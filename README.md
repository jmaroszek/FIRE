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

![The Overview tab: when you could retire, and what would help most](docs/img/overview-00.png)

*The Overview tab: the answer first, then your money over time with the milestones under it.*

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

The demo plans are in [docs/demo-plans](docs/demo-plans), and `scripts/capture_screenshots.mjs`
retakes every picture from them.

## Your First Five Minutes

A new install asks three short pages of questions: your age and whether you plan with a spouse,
your pay and spending, and what you own and owe. Rough numbers are fine. From those it builds a complete plan, with sensible
defaults for the rest, and opens on **Overview**. If you would rather look around first, you
can open a filled-in example instead.

![The first page of the guided setup](docs/img/setup-00.png)

Overview is written for where you are now:

- **Starting out:** when work could become optional, and whether the basics are in place: an
  emergency fund, the full employer match, and no expensive debt.
- **Building wealth or getting close:** the earliest age your plan works, and whether the age
  you picked is safe.
- **Already retired:** how much you can spend each year and still meet your target.

Below that, **What would help most** tries common moves on your own plan, such as earning
more, spending less, or claiming Social Security later, and ranks them by how many years
sooner you could retire. **Try it** puts a move into your plan, and Undo takes it out again.
The other tabs are there when you want to know why, or to change
something the setup did not ask about.

## How the App Is Organized

The answer comes first, then the plan behind it, then the tools for deciding:

| Group | Tabs | The question it answers |
|-------|------|-------------------------|
| **Overview** | Overview | Where do I stand, and what would help most? |
| **Your plan** | Cash flow · Accounts · Housing · Healthcare · Taxes · Assumptions | Where does the money come from, where does it live, what does it cost, and what must I take as given? |
| **Decide** | Freedom · Compare | How solid is this plan, and how does it compare to the alternatives? |

A defining design choice: **inputs live next to the charts they drive.** Your salary
sits under a chart of the money it brings, and the Roth conversion settings sit beside the amounts they convert. There's no giant settings form. Every tab is a
workbench focused on one concept, split into short views that each answer one question. On Cash flow,
your whole life is a single timeline, and you change it by dragging. The Decide tabs go a step further,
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
| 4 | [Cash Flow](docs/04-cash-flow.md) | One timeline of income, costs, events and phases of life, plus Social Security and how spending reacts to markets. |
| 5 | [Accounts](docs/05-accounts.md) | The five tax pools, contribution and withdrawal order, the investment mix, and Roth conversions. |
| 6 | [Housing](docs/06-housing.md) | The home as a first-class asset, kept out of the FIRE-success math. |
| 7 | [Healthcare](docs/07-healthcare.md) | The pre-Medicare wild card: ACA subsidies, IRMAA, and long-term care. |
| 8 | [Taxes](docs/08-taxes.md) | Tax over your life, required withdrawals, and what happens if the law changes. |
| 9 | [App Architecture](docs/09-app-architecture.md) | The engineering: a Python simulation engine, a local sidecar, and a React desktop shell. |
| 10 | [Modeling Assumptions & Limitations](docs/10-assumptions-and-limitations.md) | The full register of the simplifications the model makes, and what to keep in mind acting on the results. |

**Next: [The Freedom Tab →](docs/01-freedom.md)**

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): use,
modify, and share it freely for any **noncommercial** purpose — personal use, study,
hobby projects. **Commercial use requires a separate license.**

---
<sub>Text accurate as of version 1.1.</sub>
