# Taxes

Taxes are where FIRE most decisively outgrows a spreadsheet. Nearly every choice you have made so far lands here: how much you convert, which account you spend first, and when you claim Social Security. The interactions are complex, but luckily the engine deals with them, and this tab only shows the result.

## Overview

![Tax over your life, and in each part of it](img/taxes-01-overview.png)

| Number | What it tells you | Demo |
|--------|-------------------|------|
| **Tax Over Your Life** | The whole bill, which no single tax return ever shows you, and its share of every dollar you will ever earn. Most people think their top bracket is their rate. | $1.34M, or 21% of income |
| **A Year In Retirement** | What to expect in an average year once you stop work. | $16,400, against $35,700 while working |
| **Saved By Roth Conversions** | This plan against the same one with no conversions. | $904,000 |

The last one is the single best argument for the trouble the conversions take.

The chart tells the story by year, split where your income changes: when you retire, when Social Security starts, and when withdrawals become required. **Without Conversions** draws the same plan without them on top. The Demo would pay about $200,000 less in early retirement, and about $1.1M more once withdrawals are required.

![The same plan without Roth conversions](img/taxes-05-without.png)

**Rates** shows what the next dollar would be taxed at each year, next to the share of all your income that goes to tax.

Brackets, limits and Medicare tiers come from the published tables for the year your plan starts. The app comes with 2026 and 2027, and Settings reminds you when a new year is due.

## Required Withdrawals

From 75, the IRS makes you take money out of traditional accounts every year, and taxes it as income, whether you need it or not. (It is 73 if you were born before 1960.)

![Required withdrawals against spending](img/taxes-02-required.png)

The Demo's first one is about $53,900, well under what it spends. From 80 they run a little above it, about $140,000 in all. The conversions on [Accounts](05-accounts.md) are what keep that extra small.

For fun, let's see what happens if we convert only the standard deduction each year instead of filling the 12% bracket.

![Required withdrawals without the larger conversions](img/taxes-03-rmd-bomb.png)

That's the **RMD bomb** right there. The first required withdrawal is $159,000, about $91,000 more than the plan spends. It is income you can't use, taxed at the time you can enjoy it least.

## If Taxes Rise

![The same plan with higher taxes](img/taxes-04-law.png)

Every other view assumes that today's tax law holds forever. Here you choose how much higher rates go, from which age, and whether the standard deduction is halved too. It starts at 15% higher with half the deduction, much like a return to the law before 2018. If it happened as the Demo retires, it would pay about $152,000 more tax and succeed in 86.9% of futures instead of 88.2%. The chart shows the years in which the extra tax would fall.

## That Was the Last Tab

You have now seen everything the app plans with. The remaining question is not what it shows, but how it gets there. The next page opens the engine and explains how the plan, the taxes, the simulated futures and the saved runs fit together.

**Next: [App Architecture →](09-app-architecture.md)**

---
<sub>Accurate as of version 1.1.</sub>
