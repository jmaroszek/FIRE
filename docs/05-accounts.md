# Accounts

Two plans with identical net worth can retire years apart, purely based on where you put your money. The Accounts tab turns that pile into a usable timeline: which dollars are taxable, which are locked away, and which can fund the years before 59½.

| Pool | Tax treatment | Penalty-free access |
|------|---------------|---------------------|
| Brokerage | Gains taxed when realized (capital gains tax) | Anytime |
| Traditional (401k / IRA) | Pre-tax in, ordinary income out | 59½ (sooner with a Roth Conversion Ladder, the Rule of 55, or 72(t) payments) |
| Roth | After-tax in, tax-free out; contributions reachable early | Contributions anytime; earnings at 59½ |
| HSA | Triple tax-advantaged for medical | Medical anytime; ordinary income at 65 |
| Cash | Income tax (assumes cash is held in an HYSA)  | Anytime |

You can see the demo saver's profile in the screenshot below.

![Net worth across five tax pools](img/accounts-01-net-worth.png)

## Debt and Liabilities

Net worth is only half of the balance sheet. The Debt & Liabilities tile tracks what you owe, so the plan services real loans rather than assuming a debt-free life.

![Debt and liabilities](img/accounts-02-debt-liabilities.png)

Each loan carries a balance, an interest rate, an annual payment, and a payoff age, and those payments flow through the plan like any other fixed cost. The Demo carries two: a $25,000 student loan, and the $240,000 mortgage. The mortgage is generated from the [Housing](06-housing.md) tab. It is shown here as read-only, so it is never double-counted. Edit its terms on the Housing tab.

## Contributions, Withdrawals, and the Glidepath
A Contribution Waterfall defines where each surplus dollar goes while you are working. The traditional advice is to capture the 401(k) match first, then fill your HSA (if you are on a high deductible healthcare plan), then max out your Roth IRA, and finally put whatever is left into your brokerage account. This is the most tax efficient route, to be sure, but it may lead to liquidity problems if you follow it up until you retire. That is why there is the option to change your contribution strategy based on your age. You could, for example, stop maxing out your traditional accounts a few years before retirement, so you can build up your liquidity bridge.

The mirror image of the contribution waterfall is the Withdrawal Policy. This policy defines the drawdown order. Importantly, it runs two separate lists, one for before 59½ (restricted to penalty-free sources) and one for after, when the locked accounts open. The after-59½ policy can even run a tax-aware fill-to-bracket mode that caps traditional withdrawals at a chosen bracket and spills the rest to Roth, rather than blindly draining traditional first.


![Contribution waterfall and withdrawal policy](img/accounts-03-contribution-waterfall.png)

Allocation is not a single number, either. A base stock/bond/cash mix can follow an age-keyed glidepath (de-risk approaching retirement, or a rising-equity glide through it), and asset location lets individual pools carry their own mix. You might hold bonds in the brokerage to fund the pre-59½ bridge while the Roth stays all stocks. The engine even charges the capital-gains tax when a glidepath step sells appreciated brokerage holdings. You wouldn't want to be surprised with a massive capital gains tax while your Roth Conversion Ladder seasons.

![Allocation and glidepath, with per-pool asset location](img/accounts-06-allocation-glidepath.png)

### Reaching Locked Money Early

There are two legal ways into traditional money before 59½ without the 10% penalty, besides the Roth ladder below. Withdrawal Policy lets you test both under Early Access.

- **Rule of 55** opens the traditional pool from retirement if you leave work at 55 or later. It covers the plan at the employer you leave, so the model assumes you rolled older accounts into it.
- **72(t) Payments** commit you to a fixed yearly withdrawal that runs for five years or until 59½, whichever is later. You choose what share of the money goes into the payment account and the interest rate used to size the payment.

## Projected Account Flows

The waterfall and withdrawal policy above are the rules. This chart shows the result: every dollar that moves through the plan, year by year.

![Projected account flows](img/accounts-04-projected-account-flows.png)

Bars above the line are contributions while you work, split by destination pool. Bars below the line are withdrawals in retirement, split by source. The story of an early-retirement plan is written in the shape. Contributions stack up until age 50, then flip to withdrawals. The brokerage (blue) carries the first years almost alone, since it is the only large penalty-free pool before 59½. Around 59½ the locked pools open, and traditional and Roth withdrawals join in. Social Security switches on later, and the dashed RMD marker at 75 is where the government begins forcing money out of the traditional accounts whether you need it or not. As you will see in the Taxes tab, this plan does not have any RMDs above planned spending.

## Account Balances by Pool

The allocation controls describe how each pool is invested. The Account Balances by Pool chart shows what those choices become over time.

![Account balances by pool](img/accounts-07-account-balances-by-pool.png)

Each band is the median real balance of one tax pool: brokerage, traditional, Roth, HSA, and cash. This is not the same as the projected flows chart above. Flows show the yearly movement of money in and out. Balances show the stock of wealth that remains after contributions, withdrawals, taxes, growth, and conversions all interact.

For the Demo, the traditional and Roth pools become the largest long-term stores of wealth. That is useful, but it also explains why liquidity gets its own section. A large balance is not the same as a reachable balance before 59½.

## Account Liquidity: What Early Retirees Actually Live On

This is the chart that separates a serious early-retirement tool from a net-worth projector. It plots your liquid wealth over time, broken down by source. A path can be rich on paper yet fail right here if its wealth is all locked away. The primary tool for providing "income" until age 59½ is the Roth conversion ladder, discussed next.

![Penalty-free accessible wealth over time](img/accounts-09-liquidity-penalty-free-assets-by-source.png)


## The Roth Conversion Ladder

This is the most important tool on the tab, and the one that makes early retirement mechanically possible. During the low-income years after you stop working, you convert money from your traditional accounts into Roth and pay the tax now, at a lower tax bracket than you would've otherwise (you can see the total and significant tax savings on the Taxes tab). After a five-year seasoning period, each converted chunk becomes reachable penalty-free money, turning locked retirement money into spendable bridge income.

![The Roth conversion ladder](img/accounts-10-roth-conversion-ladder.png)

You pick a strategy, and the engine builds the year-by-year schedule. The Demo uses Fill to Bracket Top, converting just enough each year to reach the top of the 12% federal bracket and no more (recall that the Demo profile assumes a Barista FIRE income of 10k per year, so the Roth conversion is lower than you might expect). The result is roughly \$56,000 a year at about a 16\% effective rate. The table provides other relevant information such as when each conversion matures, your total liquid and traditional wealth by year, and your effective and marginal tax rates.

Crucially, the ladder stops when Required Minimum Distributions begin. For the Demo, the first RMD lands around $30,000 at 75, and from that point the government forces taxable money out of the traditional accounts on its own schedule. Managing the drawdown of whatever traditional balance remains, and the tax bill that comes with it, is the job of the [Taxes](08-taxes.md) tab.

## Maximum Drawdown

A plan can succeed on paper and still be one you could never actually hold through. The Maximum Drawdown view is the gut-check.

![Maximum drawdown distribution](img/accounts-08-maximum-drawdown.png)

It measures the deepest real peak-to-trough fall in net worth across the simulated paths. For the Demo, the median is 57.3%, and the tail is worse: a 1-in-10 path falls 89%, and a 1-in-20 path wipes out entirely. The table translates each into dollars on the starting $250,000. This is not a failure rate, since a plan can recover from a deep drawdown and still succeed. It is a preview of the ride, so you can decide honestly whether you could sit through it without selling at the bottom.

**Next: [Housing →](06-housing.md)**

---
<sub>Text accurate as of version 1.1. Demo numbers and screenshots are from version 1.0.</sub>
