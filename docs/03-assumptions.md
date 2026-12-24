# The Assumptions Tab

The [Freedom](01-freedom.md) tab gave you a verdict, and [Compare](02-compare.md) weighed it against others. Both read from a plan you have not built yet. The natural place to start is the ground it stands on: who you are, and how the world behaves.

## You

![Your life, and what counts as success](img/assumptions-01-you.png)

The line at the top is your life from today: the years of work, the years after, and where the plan ends. Drag either end, or type the ages below it.

| Input | What it sets |
|-------|--------------|
| Birth year, plan until | The years the app simulates. |
| Retire at | The year your salary stops. The top bar changes the same number. If you have already retired, enter the age you stopped and every tab adapts. |
| State income tax | One flat rate. Federal tax is worked out in full detail. |
| Aim for | The share of futures in which the money has to last before the app calls a plan safe. The bar shows how close your plan is. |
| Leave behind at least | What must be left at the end, in today's dollars, for a future to count as a success. Zero means spending it all is fine. |

**How long should the money last?** shows the chance that your plan works to 85, 90, 95 and 100. Pick an age you would be comfortable outliving, and the plan runs until then.

## Partner

Turn on Plan with a spouse under You if you are married and file taxes together, and the Partner view appears. The line now has two lives on it, and you can drag both. The plan then uses joint brackets and limits, and follows two people: two paychecks, two retirement dates, two Social Security benefits, and Medicare when each of you reaches 65. Enter spending, balances and insurance prices for the household.

| Input | What it sets |
|-------|--------------|
| Their pay | Their pay, raises and match. It can fund their own 401(k) and an IRA for each of you. |
| Stops work | The same year as you, or at an age of their own. If one of you works longer, buying your own insurance waits until you have both stopped. |
| Their Social Security | Their own statement, or an estimate from their pay. Once you have both claimed, the lower earner gets at least half of the other's full benefit. |
| After the first death | Who dies first and at what age. The survivor keeps the larger benefit, files as single, and spends the share you set. |

It is worth leaving the survivor years on. The same income is taxed at higher rates for one person, and one benefit stops, so a plan that ignores them looks safer than it is. The guided setup assumes the older of you dies at 85 or later.

Each 401(k), IRA and Roth account belongs to one of you, and rules that depend on age, such as 59½ and required withdrawals, follow the owner's age. The guided setup asks how much is your partner's, and you can change it on [Accounts](05-accounts.md). Everything else is shared.

## Markets

![Where returns come from](img/assumptions-02-markets.png)

There are three choices:

- **Real history** is the default. It replays stretches of real years of stocks, bonds and inflation from Shiller's data, going back to 1871. It tests your plan against things that actually happened, including the years when stocks, bonds and inflation all moved against a retiree at once.
- **History, my averages** is for when you think the future will be less generous. It keeps the real swings and moves the long-run average to the one you enter.
- **My averages only** draws every year at random around the returns and swings you enter. That gives up the real sequences for direct control over every number. The two usually agree when the averages and swings do.

The curves show what one year can bring under your choice. Two years in three fall in the darker part, and the line marks the average. Each mark below a curve is a real year, so you can point at the worst one and see that it was 1931. Everything on the page follows as you change it.

Returns can be shown before or after inflation, and typed either way.

Inflation is not a flat line either. Hot years tend to follow hot years, as they did from 2021 to 2023, and the simulation does the same. With history, it comes from the same years as the returns. Raises and home prices are set ahead of time, so they use the one rate you enter for them.

## Advanced

Most plans never need these: how many futures to try, the random seed, the age to coast to, the death rates behind Money outlasts you, and how much of each return your brokerage account pays out and is taxed on every year. I suggest 1,000 futures or fewer while you shape a plan, then 5,000 to 10,000 at the end.

## Summary

![Every assumption in one place](img/assumptions-03-summary.png)

The other tabs each add a piece to the plan. This view shows all of it in one place, and pressing a line opens the place where you change it. Read it before you trust a result.

### Keeping an Old Plan Current

A plan is written in the dollars of the year it starts. Open one from an earlier year and the app offers to move it to this one. Pay, spending and loans are carried forward at the plan's own growth rates, and you enter today's balances yourself. One undo takes it back.

**Next: [Cash Flow →](04-cash-flow.md)**

---
<sub>Accurate as of version 1.1.</sub>
