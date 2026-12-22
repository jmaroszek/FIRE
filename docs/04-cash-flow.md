# The Cash Flow Tab

The [Assumptions](03-assumptions.md) tab covered the forces outside your control. The Cash Flow tab is the opposite. It holds the parts of the plan that you can actually steer: how much you earn, save, and spend.

The tab is organized into three practical questions: what comes in and goes out now, how much stress the plan can absorb, and what spending looks like after retirement.

## Earning and Saving

Three headline stats sit at the top of the section, and update live as you edit the information below them. The demo's profile is shown below.

![Earning and saving headline stats](img/cashflow-01-section-1.png)

The three numbers answer different questions. Gross Income is the size of the earnings engine before taxes. Planned Spending is the lifestyle the plan must support. And Savings Rate connects the two by showing what share of your usable income is buying future freedom.

The savings rate uses take-home pay as the denominator, not gross income. Contributions are measured against income after taxes, which makes it the more practical number: out of everything you don't owe the government, how much are you using to buy future freedom?

### Income

The Income tile starts with your primary salary and the extras a job pays on top of it: an employer 401k match, an expected annual raise, and a yearly bonus with potential volatility. Beyond that, you can add any number of secondary income streams, each with its own active age range and year-to-year volatility. This may include a side hustle, rental income, or a part-time barista-FI gig in early retirement. Tick SS Wages for pay you earn yourself. Those streams owe payroll tax, count toward Social Security, and can fund retirement accounts. Rent and pensions do not. A spouse's pay belongs in the Partner card on [Assumptions](03-assumptions.md#partner).

![Income streams and the income mix](img/cashflow-02-income.png)

## Expenses

Spending is entered as a set of inflation-aware streams, organized into named sections. A section can stand for a category group, like Essentials versus Discretionary, or for a life phase, like working years versus early retirement.

You can decide how granular to be. A single "Living Expenses" line is enough for a rough answer, but entering real categories (groceries, transportation, insurance, travel) makes the plan match an actual budget, and easier to trust and modify.

Every stream is flagged essential or discretionary, and that flag does real work. Your retirement [spending strategy](#retirement-spending-strategy) can trim discretionary spending in a downturn, but it can never cut an essential without counting the year as a failure. Discretionary spending also feeds the spending-and-satisfaction view on the [Freedom](01-freedom.md) tab, since that is the money going toward the enjoyable extras: travel, dining, hobbies, and the like.

![Expense streams and the spending mix](img/cashflow-03-expenses.png)

One convenience worth noting: housing costs, including property tax, insurance, and maintenance, are pulled in automatically from the [Housing](06-housing.md) tab, rather than being re-entered here, where they would be double-counted.

## Life Events

The previous two sections cover ordinary years, but a financial life is often shaped by rare, expensive events: getting married, buying a car, or moving abroad. The Life Events tile is where you enter the moments that do not fit a smooth annual budget. Each event is a marker on an age axis, so the shape of your plan is visible at a glance. Other tabs may draw events on this plot too, such as when you buy a home or plan to retire.

![The life events timeline](img/cashflow-04-life-events.png)

The Demo carries a $20,000 car replacement every 15 years, and two raises modeled as New Salary events. Explicit event types like these are how a plan captures promotions, moves, and big purchases without pretending income only ever grows by a fixed percentage.

If you are already retired, this section changes: it shows this year's income and the share you draw from savings, and leaves out salary and the job-loss test.

## Headroom and Resilience

A plan that only works in the average case is not much of a plan. Two tools here pressure-test it.

![Income shock stress test and max sustainable spending](img/cashflow-05-income-shock-stress-test.png)

The *Income Shock Stress Test* zeroes your wages for a window to model a layoff or sabbatical, then reports the damage on the same market paths as the baseline. For the Demo, a single lost year starting at 41 drops success from 88.2% to 70.9%, a reminder of how heavily an early retirement plan depends on sustained income during your working years.

*Max Sustainable Spending* answers the inverse of the FIRE question: given everything else,
how much total annual spending could the plan support? The solver scales the expense
streams you control while holding fixed costs, like medical spending and loan payments, in
place. The number shown adds those fixed costs back in, so it reads as an all-in capacity
number rather than only the flexible lifestyle slice.

## Spending in Retirement

Working-year spending is only half the picture. What you spend after you retire may be significantly different, and three tiles make that transition explicit.

![Retirement spending headline stats](img/cashflow-06-section-6.png)

The three tiles summarize the spending pattern the current plan actually produces:

| Tile | Demo value | What it means |
|------|-----------|---------------|
| Median Retirement Spend | $68,921/yr | The typical annual spending level in retirement. |
| Spent in Active Years | 70% | The share of lifetime spending that happens before age 75, the healthy and active years. |
| Lifetime Retirement Spending | $3,306,191 | The entire retirement bill in today's dollars, age 50 to 90. Notice that the FIRE number on the Freedom Tab is significantly lower than this one, because after a certain size, your assets produce enough money to cover your annual expenses. |

These are the numbers the plan has to fund. The two sections below decide how.

## Social Security, Corrected for Early Retirement

Social Security is easy to model badly, so this section gives you two ways to estimate it. The simple path is to type the full-retirement-age figure straight off your ssa.gov statement, which is what the Demo does ($2,800/mo).

The more careful path is "Estimate From My Income," which rebuilds the benefit from the plan's own earnings record: it averages your 35 highest covered-wage years (including the $0 years after you retire early), applies the progressive bend-point formula, and adjusts for your claiming age. A record shorter than about ten working years earns nothing, which matters if you plan to stop very early.

That distinction matters because the statement figure quietly assumes you keep working until you claim, and an early retiree will not, so those zero-earning years drag the real benefit down.

![Social Security modeling](img/cashflow-07-social-security.png)

Second, the Haircut control lets you plan for the projected shortfall in the Social Security trust fund. The Demo applies a 75% haircut, which knocks the $2,800 statement benefit down to $2,100 at full retirement age. From there the table lays out the claiming-age trade-off: $1,470/mo at 62, $2,100 at 67, or $2,604 at 70, along with the lifetime totals through age 90 that each choice implies. It is the difference between an optimistic statement figure and the check you would actually plan around.

## Retirement Spending Strategy

![Spending strategy controls and preview](img/cashflow-08-spending-strategy.png)

Real retirees do not spend a fixed inflation-adjusted amount straight through a market crash (or at least they shouldn't). They spend less when the market is bad, and more when the market is good. Modeling spending as perfectly rigid makes failure rates look worse than they are, so this section lets you choose a more rational strategy:

| Strategy | How it spends | Best for |
|----------|---------------|----------|
| Steady Paycheck | A constant real amount every year, optionally with Guyton-Klinger guardrails that trim discretionary spending when your withdrawal rate runs hot, and restores it when markets recover. | A predictable lifestyle  |
| Percent of Portfolio | A share of your *accessible* wealth each year, either a Fixed % or a Variable % rate that rises with age to deliberately draw the balance toward zero by the horizon. | Spending that flexes with the market, or a die-with-zero goal. |

Steady Paycheck spends a constant real amount, and its guardrail parameters decide how that amount flexes. The Guard Band (20% for the Demo) is how far your withdrawal rate can drift from its starting target before a guardrail fires. Hit the upper rail in a bad market and discretionary spending drops by the Cut Step (25%); climb back past the lower rail and it recovers by the Restore Step (25%). The Floor and Ceiling (70% and 200% of your plan) cap how far spending can ever fall or rise, so a long slump cannot starve you and a long boom cannot balloon the budget. Essentials are never touched.

Percent of Portfolio ties spending directly to wealth. Fixed % spends the same share of the portfolio every year, so the dollar amount rises and falls with the market. Variable % raises that share as you age, using an annuity factor that deliberately draws the balance toward zero by your horizon. Either way the percentage applies to accessible wealth, so before 59½ it will not budget money still locked behind the early-withdrawal penalty. Social Security, pensions and part-time pay are spent on top of that share.

A live preview chart shows the resulting spending trajectory, and a readout flags when a strategy is starving discretionary spending because it is liquidity-bound (not enough accessible cash) rather than rate-bound. One last distinction: this section sets how much to spend, while the [Accounts](05-accounts.md) withdrawal policy sets where the money comes from.

**Next: [Accounts →](05-accounts.md)**

---
<sub>Accurate as of version 1.1.</sub>
