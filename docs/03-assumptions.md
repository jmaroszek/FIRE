# The Assumptions Tab

The [Freedom](01-freedom.md) tab gave you a verdict, and [Compare](02-compare.md) weighed it against others. Both read from a plan you have not built yet. The natural place to start is the ground it stands on: who you are, and how the world behaves.

## You

![Your life, and what counts as success](img/assumptions-01-you.png)

| Input | What it sets |
|-------|--------------|
| Birth Year, Plan Until Age | The years the app simulates. |
| Retirement Age | The year your salary stops. The top bar changes the same number. If you have already retired, enter the age you stopped and every tab adapts. |
| State Income Tax | One flat rate. Federal tax is worked out in full detail. |
| Success Rate To Aim For | The share of futures in which the money has to last before the app calls a plan safe. |
| Leave Behind At Least | What must be left at the end, in today's dollars, for a future to count as a success. Zero means spending it all is fine. |

At the bottom you can see how the success rate changes if the money had to last longer. Pick a plan length you would be comfortable outliving.

## Partner

Turn on Plan With A Spouse if you are married and file taxes together. The plan then uses joint brackets and limits, and follows two people: two paychecks, two retirement dates, two Social Security benefits, and Medicare when each of you reaches 65. Enter spending, balances and insurance prices for the household.

| Input | What it sets |
|-------|--------------|
| Their Work | Their pay, raises and match. It can fund their own 401(k) and an IRA for each of you. |
| Stops Work | The same year as you, or at an age of their own. If one of you works longer, buying your own insurance waits until you have both stopped. |
| Their Social Security | Their own statement, or an estimate from their pay. Once you have both claimed, the lower earner gets at least half of the other's full benefit. |
| After The First Death | Who dies first and at what age. The survivor keeps the larger benefit, files as single, and spends the share you set. |

It is worth leaving the survivor years on. The same income is taxed at higher rates for one person, and one benefit stops, so a plan that ignores them looks safer than it is. The guided setup assumes the older of you dies at 85 or later.

Each 401(k), IRA and Roth account belongs to one of you, and rules that depend on age, such as 59½ and required withdrawals, follow the owner's age. The guided setup asks how much is your partner's, and you can change it on [Accounts](05-accounts.md). Everything else is shared.

## Markets

![Where returns come from](img/assumptions-02-markets.png)

**Real History** is the default. It replays stretches of real years of stocks, bonds and inflation from Shiller's data, going back to 1871. It tests your plan against things that actually happened, including the years when stocks, bonds and inflation all moved against a retiree at once. If you think the future will be less generous, switch on Use History's Ups And Downs With My Averages. It keeps the swings and moves the long-run average to the one you enter.

**My Own Averages** draws every year at random around the returns and swings you enter. That gives up the real sequences for direct control over every number. The two usually agree when the averages and swings do.

Returns can be typed before or after inflation. The table keeps the two in step.

Inflation is not a flat line either. Hot years tend to follow hot years, as they did from 2021 to 2023, and the simulation does the same. With Real History, it comes from the same years as the returns.

## Advanced

Most plans never need these: how many futures to try, the random seed, the age to coast to, the death rates behind Money Outlasts You, and how much of each return your brokerage account pays out and is taxed on every year. I suggest 1,000 futures or fewer while you shape a plan, then 5,000 to 10,000 at the end.

## Summary

![Every assumption in one place](img/assumptions-03-summary.png)

The other tabs each add a piece to the plan. This view shows all of it in one place. Read it before you trust a result.

### Keeping an Old Plan Current

A plan is written in the dollars of the year it starts. Open one from an earlier year and the app offers to move it to this one. Pay, spending and loans are carried forward at the plan's own growth rates, and you enter today's balances yourself. One undo takes it back.

**Next: [Cash Flow →](04-cash-flow.md)**

---
<sub>Accurate as of version 1.1.</sub>
