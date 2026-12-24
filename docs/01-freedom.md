# The Freedom Tab

The Freedom tab answers the question the whole app is built around: when can I retire? It has five views, and each one takes a different angle on the same plan.

| View | The question it answers |
|------|-------------------------|
| **When can I retire?** | Does the plan work, and what is the earliest age that does? |
| **What matters most** | Which inputs move the answer? |
| **What could go wrong** | How often does the plan fall short, how badly, and when? |
| **Before 59½** | Can you reach enough money before the retirement accounts open? |
| **Working too long?** | Are you saving more than you will ever use? |

If you have already retired, the first view asks whether the money will last, and the last one asks how much more you could spend.

## When Can I Retire?

![The verdict, and success at each retirement age](img/freedom-01-when.png)

The view opens with the answer in a sentence, and under it the changes that would help. The Demo is a near miss: retiring at 50 works in 88.2% of futures, and one press either retires a year later or trims every living cost by 2%. If your plan already meets its target, the same buttons show how much room it has. The success rate also stays in the top bar on every tab, next to your retirement age, so you can see what each change does as you make it.

Below it is my favorite plot in the whole app. The line is how often the plan works at every possible retirement age, and it turns green once it meets your target. For the Demo it stays near zero until the mid-40s, climbs steeply to 50, and levels off near 100% past the mid-50s. Drag the point, or press any age, to plan for it. With the point selected, the arrow keys move it a year at a time.

The small numbers under the ages answer what everyone asks next: what does one more year of work buy me? They peak in the late 40s, where a single extra year adds more than 20 points. They shrink to almost nothing past 55, where you would mostly be working for money you will never spend.

Two more cards sit under the chart:

| Card | What it tells you | Demo |
|------|-------------------|------|
| **How close you are** | Your savings today against three amounts: enough to stop saving and coast to 60, the classic 25 times your spending, and enough to stop work today and still meet your target. | $296,000, $1.13M and $3.44M |
| **How sure is this?** | The range the success rate would land in if other futures were drawn, and how often the money outlasts *you* and not only the plan. | 86% to 90% |

### Why Two FIRE Numbers?

The two numbers often disagree, and the gap is the point.

The 25× rule comes from William Bengen's 1994 study and the Trinity Study that followed it. Both looked at US markets from about 1926 to 1995 and asked how much a retiree could withdraw without running out over 30 years. The answer, roughly 4% of the starting balance rising with inflation, implies about 25 times your yearly spending. It assumes a 30-year retirement, a balanced mix of stocks and bonds, and no taxes. Someone retiring at 50, invested 90/10, and paying tax on withdrawals is a different case entirely.

The simulated number rebuilds the answer for this plan: your mix, your taxes, the years before 59½, your target, and a century and a half of market history. It asks what it would take to retire today, with much of the money locked away for decades, so it lands well above 25×.

## What Matters Most

A plan that looks safe on paper can rest on one fragile assumption.

![How much each input moves the result, and the trade between retiring earlier and spending more](img/freedom-02-matters.png)

The first chart changes one input at a time and shows how far the success rate falls or rises. The inputs you decide come first, then the ones only markets decide. As a rule of thumb, spending, retirement age and stock returns matter most. Those are the ones worth building other plans around.

The second puts two of your levers on one chart. Every plan under the line meets your target. Drag the point right to retire later or up to spend more, read the success rate beside it, and press Use this plan when you like what you see. Spend less, and you can retire sooner and safer.

## What Could Go Wrong

![How often the plan falls short, and when](img/freedom-03-shortfall.png)

The Demo falls short in 12% of futures. In half of those the money runs out. The other half got through, but only by taking money out of a locked account early and paying the penalty. The typical shortfall is about $715,000 of lifetime spending. A small shortfall means the plan is close, and spending a little less in bad years would likely close it. A large one means the plan needs to change.

The first chart weighs the plan against your own lifespan. Green is the chance that you are alive and the plan is still paid for, red that you are alive and it is not, and gray that you are no longer here to need it. The red band usually opens in the first decade, because several risks arrive together: the pay has stopped, Social Security has not started, and most of the savings are still locked. If the plan clears those years, the danger fades. What helps most is a cash buffer or a safer mix on [Accounts](05-accounts.md), flexible spending on [Cash Flow](04-cash-flow.md), or part-time work early in retirement.

### In Real History

Simulated futures are shuffled history. This chart uses the real thing. It starts your plan in every year with enough data behind it, back to 1871, and colors the ones that would have fallen short red. Neighboring years share most of their markets, so read it as a gut check and not as odds. The Demo would have worked in 76 of 97 starting years, and the misses cluster around a few bad stretches, such as retiring into the high inflation of the 1970s.

![The plan started in every past year](img/freedom-04-history.png)

### If Spending Is Flexible

With flexible spending, this chart shows what the cuts look like: spending on extras as a share of the plan, between the lowest and highest you allow. It turns "the plan works" into the lifestyle it delivers when markets misbehave.

![Spending on extras compared with the plan](img/freedom-05-flexible-spending.png)

## Before 59½

Retire at 45 and you face fifteen years before you can touch retirement accounts without a 10% penalty. A plan can hold plenty of money and still fail here.

![The money you can reach before 59½](img/freedom-06-bridge.png)

For the Demo, the reachable money lasts to 59½ in 90% of futures. The first five years need about $511,000 for spending and tax, before the first Roth conversion can be spent, and about $712,000 is there on the day of retirement. The typical line shows what usually happens. The one for the worst tenth is the warning: if it scrapes zero before 59½, bad markets would force a penalty or a cut in spending, however healthy the total looks.

### If Markets Crash As You Retire

This test drops stocks right as you retire and runs the plan again on the same futures, so the difference is only the crash. For the Demo, a 35% fall over two years cuts success from 88% to 43%. That is how much a plan heavy in stocks depends on its first years, and the mix on Accounts is the lever that changes it.

![The crash test](img/freedom-07-crash.png)

## Working Too Long?

Most tools only worry about running out. Working years longer than you needed to, and dying with a fortune you never enjoyed, is a failure too.

![What another year of work buys](img/freedom-08-another-year.png)

In a typical future the Demo ends with about $13.9M beyond what it wants to leave behind, or roughly 308 years of spending. That does not mean the model is broken. It means the plan buys a lot of safety: it is sized for the bad futures, and the ordinary ones keep growing. The table puts a price on that safety, one retirement age to a row. Early on, another year of work buys a real jump in success. Later that column stops moving and only the money you will not use keeps growing.

![Net worth at the end of the plan](img/freedom-09-left-over.png)

This shows every future's ending, and not only the typical one. The richest tenth share the last bar. When most of them end far above zero, saving too much is the likelier mistake.

### Extras While You Can Enjoy Them

![Spending on extras, counted by how much you can enjoy it](img/freedom-10-enjoyment.png)

A dollar spent on travel at 60 buys more living than one at 88. This chart counts each dollar of extras in full through your active years and less after them. For the Demo, 67% of the spending on extras falls by 75. A better life might mean pulling more of it earlier, even when that is not the best move for taxes.

## So Where Do These Numbers Come From?

Freedom is the verdict, not the whole model. Behind it are income and spending on [Cash Flow](04-cash-flow.md), the accounts on [Accounts](05-accounts.md), the home on [Housing](06-housing.md), medical costs on [Healthcare](07-healthcare.md), [Taxes](08-taxes.md), and the markets on [Assumptions](03-assumptions.md).

It is also only one plan. What if you retire earlier, spend more, or keep a part-time job? The Compare tab puts those side by side.

**Next: [The Compare Tab →](02-compare.md)**

---
<sub>Accurate as of version 1.1.</sub>
