# Building the Plan — Accounts

Two plans with identical net worth can retire years apart, purely because of how that
money is held. The Accounts tab is about structure: tax treatment, the order money flows
in and out, and, the crux of early retirement, how much of it you can actually reach
before 59½.

![Net worth across five tax pools](img/accounts-01-net-worth.png)

Every account you list collapses into five tax pools, and the distinction between them is
the entire game:

| Pool | Tax treatment | Penalty-free access |
|------|---------------|---------------------|
| Brokerage (taxable) | Gains taxed when realized (long-term capital gains) | Anytime |
| Traditional (401k / IRA) | Pre-tax in, ordinary income out | 59½ |
| Roth | After-tax in, tax-free out; contributions reachable early | Contributions anytime; earnings at 59½ |
| HSA | Triple tax-advantaged for medical | Medical anytime; other at 65 |
| Cash | No growth, no tax drag | Anytime |

The Demo saver holds $250k of net worth: $75k brokerage, $100k traditional, $50k Roth,
$25k HSA, $25k cash, less a $25k student loan. That mix, not just the total, is what the
whole bridge analysis hinges on.

## Contributions, Withdrawals, and the Glidepath

![Contribution waterfall and withdrawal policy](img/accounts-03-contribution-waterfall.png)

A Contribution Waterfall defines where each surplus dollar goes while you are working:
capture the 401(k) match first, then fill an HSA, then a Roth, then spill into the
brokerage, in whatever order you set (and it can change by age). Its mirror image, the
Withdrawal Policy, defines the drawdown order in retirement. It runs two separate lists,
one for before 59½ (restricted to penalty-free sources) and one for after, when the locked
accounts open. The after-59½ policy can even run a tax-aware fill-to-bracket mode that caps
traditional withdrawals at a chosen bracket and spills the rest to Roth, rather than
blindly draining traditional first.

![Allocation and glidepath, with per-pool asset location](img/accounts-06-allocation-glidepath.png)

Allocation is not a single number, either. A base stock/bond/cash mix can follow an
age-keyed glidepath (de-risk approaching retirement, or a rising-equity glide through it),
and asset location lets individual pools carry their own mix. You might hold bonds in the
brokerage to fund the pre-59½ bridge while the Roth stays all stocks. The engine even
charges the capital-gains tax when a glidepath step sells appreciated brokerage holdings,
because that turnover is real.

## Liquidity: The Number Early Retirees Actually Live On

![Penalty-free accessible wealth over time](img/accounts-09-liquidity-penalty-free-assets-by-source.png)

This is the chart that separates a serious early-retirement tool from a net-worth
projector. It plots your penalty-free accessible wealth over time, broken down by source:
the money you could actually spend each year without a penalty. The gap between retiring
and turning 60 is the bridge, and a path can be rich on paper yet fail right here if its
wealth is all locked away. Paired with it is the Roth Conversion Ladder, which converts
traditional money to Roth during low-income early years so it becomes penalty-free after a
five-year seasoning period. That ladder is the primary tool for building income across the
bridge, and its tax consequences get their own treatment on the [Taxes tab](08-taxes.md).

The tab rounds out with a maximum drawdown view (the deepest peak-to-trough fall you would
have to sit through), and a snapshot recorder for logging your real balances over time so
you can track actuals against the projection.

## A Note on Settings

Tucked behind the gear icon, the Settings tab holds the two bits of housekeeping that do
not belong to any one plan. The first is the spending-category taxonomy used by those
snapshots and the lifestyle-creep chart. It is an add-only list where names and order are
freely editable but each category keeps a permanent internal id, so renaming one never
breaks your recorded history. The second is an optional annual tax-data reminder: a
once-a-year November nudge to refresh the bundled federal brackets and contribution limits
from the IRS's new figures. It never changes the tax data on its own. It just reminds you
to.

**Next: [The Specialist Tabs — Housing →](06-housing.md)**
