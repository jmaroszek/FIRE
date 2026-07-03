# The Specialist Tabs — Housing, Healthcare & Taxes

Most of a plan fits neatly into income, accounts, and spending. Three things don't. A
**house** is an asset, a loan, and a stack of recurring costs all at once. **Healthcare**
is the wild card of early retirement — the years before Medicare are the ones the ACA
subsidy makes or breaks. And **taxes** aren't a line item; they're a consequence of
every other decision, playing out over fifty years. Each gets a dedicated tab.

---

## Housing — your home as a first-class asset

Bolting a house onto a retirement model by hand is where plans quietly go wrong: people
enter a mortgage as a loan but forget the offsetting asset (understating their net
worth), or hand-assemble a down payment, property tax, insurance, and maintenance as
separate streams that drift out of sync. FIRE models the home from **one config in
today's dollars** and derives everything else.

![The Housing tab — home, mortgage, and loan comparison](img/housing-01-your-home.png)

You describe the purchase once — the Demo buys a **$300,000 home at age 35 with 20%
down at a 6.5% fixed rate** — and the engine derives the nominal mortgage, the
down-payment outflow, the carrying costs, and (if you set one) the sale. Below-20%-down
purchases automatically pick up PMI, which ends on schedule as equity builds. A live
**loan comparison** table sits alongside, running instant what-ifs — 15- versus 30-year,
buying points, a fixed rate versus an ARM — without ever touching your saved plan.

![Home value, mortgage owed, and equity over time](img/housing-02-home-value-mortgage-equity.png)

The equity chart tracks home value, mortgage owed, and the growing equity between them,
and adds a separate *"net worth including home"* line. Here's the principled part:
**that home equity is reported but kept out of the FIRE-success math.** You can't spend
your house to buy groceries, so the app refuses to let a paper-rich home rescue a plan
that can't actually fund its spending. (You *can* model a downsize — sell at a chosen
age, net of selling costs and the §121 capital-gains exclusion, and move the proceeds
into a liquid account.) In the Demo, the home lifts *reported* ending net worth by about
$642k while changing the success probability not at all — which is exactly the honest
result.

![Rent vs buy](img/housing-03-rent-vs-buy.png)

Finally, a **Rent vs Buy** analysis compares buying against renting-and-investing the
difference over a realistic holding period, using the plan's *actual* simulated market
return as the renter's investment return. It reports a break-even year and who's ahead
at the horizon — the honest version of a decision usually made on feelings.

---

## Healthcare — the pre-Medicare wild card

For an early retiree, healthcare is the expense that doesn't behave. You're too young
for Medicare, so you buy insurance on the ACA marketplace, where the subsidy depends on
your income — which you now *control* through your withdrawal and conversion choices.
That coupling is the whole story of this tab.

![Medical spending, long-term care, and premium modeling](img/healthcare-02-medical-spending-hsa-eligible.png)

The tab separates three distinct costs. **Out-of-pocket medical spending** (prescriptions,
dental, copays) is entered as its own always-essential stream, with the HSA paying its
share tax-free. **The ACA premium subsidy** (pre-65) models the post-2021 rules — the
subsidy phases with income and has no hard cliff — and, critically, links to your
**MAGI**, so a big Roth conversion in a given year *shrinks* that year's subsidy.
**IRMAA** (65+) models the Medicare surcharge that steps up above income thresholds, so
a high-conversion or high-RMD year can trip a tier. An optional **Long-Term Care**
module adds late-life care as an essential expense over a window you set — off by
default, because it's a tail risk worth stress-testing deliberately.

![Net healthcare cost over the plan](img/healthcare-03-net-healthcare-cost.png)

The trajectory chart ties it together: net premiums after subsidy, the subsidy itself,
and IRMAA surcharges across the whole horizon. The tension it surfaces — *convert more
now to save tax later, but lose ACA subsidy today* — is one the app takes seriously
enough to visualize on both this tab and Accounts.

---

## Taxes — the consequence scoreboard

Taxes are where FIRE most decisively outgrows a spreadsheet. Nearly every choice you've
made — how much you convert, which account you drain, when you claim Social Security —
lands here, and the interactions are genuinely hard. This tab is the scoreboard.

![Lifetime tax, effective rate, and tax saved by the ladder](img/taxes-01-lifetime-tax.png)

Three headline numbers frame it. For the Demo saver: a **median lifetime tax of $1.25M**
(28.2% of lifetime spending), a **21.6% effective lifetime rate** across all income
earned, and — the payoff of good tax planning — **$793,652 saved by the Roth conversion
ladder** versus doing nothing (a lifetime bill of $2.04M cut to $1.25M). That last number
is the single best argument for why the account structure on the previous page is worth
the trouble.

![Marginal and effective tax rates over the whole horizon](img/taxes-02-taxes-over-time.png)

The **Taxes Over Time** chart plots marginal and effective rates across the entire
plan, with life-stage milestones marked — retirement, 59½, Medicare at 65, RMDs at 75,
Social Security claiming. The shape tells a story: high rates during the working years,
a deliberately low-rate valley in early retirement where the conversion ladder does its
work, and rising pressure late in life as RMDs and Social Security stack up.

![Projected RMDs and traditional over-funding](img/taxes-03-projected-rmds.png)

That late-life pressure is the point of the **RMD** view. From age 75 the IRS forces
minimum withdrawals from traditional accounts, taxed as ordinary income whether you need
the money or not. Under-convert early and those forced distributions push you into higher
brackets decades later — the *"RMD bomb."* The Demo's first RMD lands around $29,555, and
the over-funding view shows how much of it exceeds actual spending. The conversion ladder
you set on Accounts is precisely the defuse mechanism, and this is where you check whether
it worked.

![Tax-law stress: the TCJA sunset](img/taxes-04-tax-law-stress-tcja-sunset.png)

Finally, a **TCJA-sunset stress test** re-runs the entire plan as if today's tax law
reverts to higher rates and a smaller standard deduction at an age you choose. It's the
one decades-scale policy risk that every other view hides by assuming current law holds
forever — and it's especially pointed for a strategy, like the Demo's, that leans on
low-bracket conversions.

---

You've now seen the whole plan: the assumptions, the money, the structure, and the
three specialist domains. The natural next question is *how the engine actually reasons
about all this* — why Monte Carlo, why index funds, and how the tax interactions get
solved.

**Next: [The Financial Modeling →](04-financial-modeling.md)**
