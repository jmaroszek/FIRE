# Building the Plan — Cash Flow

If [Assumptions](03-assumptions.md) is the weather, Cash Flow is your life: earning,
spending, and the one-time events in between. Three headline stats sit at the top, and
they update live as you edit anything below them.

![Cash Flow — earning and saving](img/cashflow-00-overview.png)

For the Demo saver that is $125,000/yr gross income, $48,000/yr planned spending, and a
56% savings rate. That savings-rate number is more honest than most calculators bother to
be. It is measured against take-home pay (gross minus modeled income and payroll tax, here
$98,686), not gross, so it reflects the real share of spendable money being invested.
Savings rate is the dominant lever in early retirement, and the math is unforgiving in a
motivating way. Your savings rate sets both how fast the pile grows and how small a pile
you need, so it drives the timeline far harder than investment return does. At a 56% rate
you are funding roughly a year of retirement for every year you work, which is why a
32-year-old can credibly target 50.

Income starts with a primary salary (with a nominal raise entered the way it appears on a
review letter, then converted to real growth internally), an optional bonus with its own
volatility, and an employer match. Beyond that, you can add any number of secondary
streams: a side hustle, rental income, a spouse's earnings, or a barista-FI part-time gig
in early retirement, each with its own active age range and year-to-year volatility. The
Demo adds $10k/yr of rental income starting at 45. A gutter breakdown shows the income mix
so a single dominant salary does not hide the smaller streams.

Expenses are entered as inflation-aware streams, grouped into sections, each flagged
essential or discretionary. That distinction matters later, because guardrail spending
cuts never touch the essentials. The Demo runs $35k essential plus $10k discretionary
living expenses. Two conveniences are worth noting: a Compare Age readout shows what the
same plan totals at any future age, and any housing costs are pulled in automatically from
the [Housing tab](06-housing.md) rather than re-entered here, which would double-count
them.

Below the streams sit a Life Events timeline (one-time inflows and outflows, raises,
moves, draggable along an age axis) and two resilience tools. An Income Shock Stress Test
zeroes your wages for a window to model a layoff, and a Max Sustainable Spending solver
answers the inverse of the FIRE question: given your plan, how much could you spend?

## Social Security, Corrected for Early Retirement

![Social Security modeling](img/cashflow-07-social-security.png)

One quietly important detail lives here. The benefit estimate on your ssa.gov statement
assumes you keep working until you claim, but an early retiree will not, and the
zero-earning years between quitting and claiming drag the real benefit down. FIRE can
estimate your benefit from the plan's own earnings record instead. It averages your 35
highest covered-wage years (including the $0 years after you retire), applies the
progressive bend-point formula, and then your claiming-age adjustment. A small table lays
out the trade-off between claiming at 62, at full retirement age, and at 70. It is the
difference between an optimistic statement figure and the check you would actually
receive.

## Spending Strategy: Rigid, or Flexible?

![Spending strategy controls and preview](img/cashflow-08-spending-strategy.png)

Real retirees do not spend a fixed inflation-adjusted amount straight through a market
crash. They tighten up. Modeling spending as perfectly rigid makes failure rates look
worse than they are, so this section lets you choose a behavior:

| Strategy | How it spends | Best for |
|----------|---------------|----------|
| Steady Paycheck | A constant real amount every year, optionally with Guyton-Klinger guardrails that trim discretionary spending when your withdrawal rate runs hot and restore it when markets recover, bounded by a floor and ceiling. | A predictable lifestyle with a safety valve. |
| Percent of Portfolio | A share of your accessible wealth each year, either a fixed percentage or a VPW rate that rises with age to deliberately draw the balance toward zero by the horizon. | Spending that flexes with the market, or a die-with-zero goal. |

The percentage strategies spend from penalty-free accessible wealth, so before 59½ they
will not propose spending money that is still locked behind the early-withdrawal penalty.
A live preview chart shows the resulting spending trajectory, and a readout flags when a
strategy is starving your discretionary spending because it is liquidity-bound rather than
rate-bound. Note the distinction: this sets how much to spend, while the
[Accounts](05-accounts.md) withdrawal policy sets which account to tap.

**Next: [Accounts →](05-accounts.md)**
