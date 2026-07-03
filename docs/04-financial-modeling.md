# The Financial Modeling

This page is about the *ideas*, not the buttons. It explains the financial reasoning
the engine encodes — why it works the way it does, and why several of its choices are
deliberately harder than the spreadsheet version. You don't need a finance background;
where a bit of math clarifies, it's kept small.

The thesis running through all of it: **the hard part of retirement planning is the
interactions.** Taxes depend on withdrawals; withdrawals depend on spending; spending
can flex with the market; a Roth conversion changes your taxable income, which changes
your ACA subsidy *and* how much of your Social Security is taxed — and all of it
compounds across decades of uncertain returns. Model each piece alone and you get a
confident wrong answer.

---

## Why a range beats a single number

A spreadsheet that grows your portfolio at a smooth 7% a year will happily tell you a
4% withdrawal lasts forever. Reality doesn't compound smoothly. A retiree who hits a
bad *decade* early can run out even when the long-run average is fine — because they're
selling depressed assets to eat, locking in losses they never recover from. This is
**sequence-of-returns risk**, and for an early retiree with a long horizon it's the
single biggest threat.

The only honest response is to simulate many possible futures and report the
**distribution** of outcomes. FIRE runs a thousand or more **Monte Carlo** paths and
reports the spread — success probability, the age plans fail, how deep the shortfall
goes, the percentiles of ending wealth — instead of one falsely precise point estimate.

![Success probability across retirement ages](img/freedom-02-when-can-i-retire.png)

That S-shaped success curve is Monte Carlo made visible: at each retirement age, it's
the fraction of simulated lifetimes in which the money lasts. The steep middle is where
the decision genuinely lives; the flat tails are where the answer is obvious.

Two market models feed the simulation:

- **Historical bootstrap (default).** Resamples real joint annual rows of *(stock, bond,
  inflation)* from Shiller's 1871–2022 data in multi-year blocks. Block resampling keeps
  the **correlation regimes** that matter — like 2022, when stocks and bonds fell
  together while inflation spiked — which independent random draws would destroy.
- **Parametric.** Independent, identically-distributed lognormal real returns with
  AR(1) inflation, for when you'd rather set assumptions directly.

One quiet but important convention: returns are entered as **geometric real CAGRs**.
Entering an arithmetic mean instead (about 1–1.5 percentage points higher for stocks)
would silently overstate every outcome, so the app is opinionated about it.

---

## The investing philosophy underneath

FIRE assumes a **Boglehead**-style approach to investing — the low-cost, broadly
diversified, buy-and-hold index philosophy — and that assumption shapes the whole
market model. Rather than modeling stock-picking skill or market timing (which the
evidence says most people don't have), it treats your equity exposure as *the whole
market*, captured by that long span of index-like history. The levers it gives you are
the ones a passive investor actually controls: your **asset allocation** (how much
stock versus bonds), your **expense ratio** (fees are a guaranteed drag, so they're
modeled explicitly), and your **savings rate**. This is a feature, not a limitation — it
keeps the projection grounded in returns a normal person can realistically capture.

---

## Savings rate, the 4% rule, and Coast FIRE

Three ideas from the FIRE canon anchor the targets the app reports.

**The 4% rule and the 25× number.** The classic result (the "Trinity study") found that
a portfolio withdrawn at 4% a year, adjusted for inflation, survived a 30-year
retirement in the large majority of historical periods. Flip it around and the target is
simple arithmetic — you need roughly **25 times your annual spending**:

$$\text{FIRE number} \approx \frac{\text{annual spending}}{0.04} = 25 \times \text{annual spending}$$

The app shows this 25× figure as a familiar anchor, but treats it as a *starting point*,
not gospel — because 4% was calibrated to a 30-year retirement, and someone retiring at
50 needs their money to last far longer. That's why the app also reports a
simulation-derived FIRE number tuned to *your* horizon, taxes, and account structure.

**Savings rate is the dominant lever.** For someone still accumulating, how much you save
matters more than what you earn on it, because a high savings rate shrinks the target
(you live on less) *and* grows the pile faster at the same time. A saver banking half
their take-home pay is funding roughly a year of future retirement with every year
worked — which is how early retirement is possible at all.

**Coast FIRE** is the milestone before the finish line: the point where your *existing*
invested balance, left completely alone, would compound into a full retirement number by
your target age — no further contributions required. Reaching it means work becomes
optional-*ish*: you still need to cover current expenses, but you no longer have to save
a dime for retirement. The app reports how close you are as a progress bar.

---

## The early-retirement bridge

Retiring at 50 means funding **roughly fifteen years before penalty-free access at
59½**. This is where early-retirement plans most often succeed or fail, and the engine
treats it as first-class rather than an afterthought.

The rules it enforces: traditional accounts and Roth *earnings* are penalty-locked until
59½; HSA money (for non-medical use) until 65. To get money across the gap, the primary
tool is the **Roth conversion ladder** — during low-income early-retirement years, you
convert traditional dollars to Roth (paying tax at a low bracket now), and after a
**five-year seasoning period** each converted chunk becomes withdrawable penalty-free.
The engine tracks each conversion's seasoning cohort individually. Meanwhile, your
brokerage and cash fund the gap until the first ladder rungs mature.

The deep idea here is **accessibility, not just net worth.** A path can be wealthy on
paper and still fail the bridge if the wealth is all locked away — so the engine reports
*penalty-free accessible* wealth over time and fails a path the first year those sources
can't cover spending. That's a failure mode a net-worth-only model literally cannot see.

---

## The annual fixed-point tax solve

Within any single simulated year, several quantities are mutually dependent, and this is
the modeling that most separates FIRE from a spreadsheet:

- **Taxes** depend on your ordinary income — which includes conversions and traditional
  withdrawals.
- **Withdrawals** depend on your spending need *plus the tax on the withdrawal itself* —
  you have to sell extra to cover the tax on what you sold.
- **The taxable share of Social Security** depends on all your other income.
- **ACA subsidies and IRMAA surcharges** depend on your MAGI, which the above determine.

You can't compute these in one pass — each depends on the others. The engine resolves
them with a **fixed-point iteration**: income → taxes → free cash flow →
withdrawals/contributions → Roth conversions → ACA/IRMAA feedback, repeated until the
numbers stop moving. That loop is what lets it capture the following effects *together*.

![Marginal and effective tax rates across the plan](img/taxes-02-taxes-over-time.png)

**The Social Security tax torpedo.** Benefits aren't simply taxable or tax-free — the
taxable share steps from 0% → 50% → 85% based on *provisional income* (your other income
plus half your benefit), across thresholds of **$25,000 and $34,000** for a single filer.
The trap: those thresholds are **fixed in statute and never indexed for inflation**, so
over a long retirement ordinary inflation drags an ever-larger share of your benefit into
tax. Worse, a conversion or extra withdrawal can push *more of your Social Security* into
taxable territory on top of its own tax — a marginal rate well above your nominal bracket.
The engine implements the full IRS provisional-income worksheet against the unindexed
thresholds, so the torpedo worsens realistically. A flat "85% is taxable" assumption
hides exactly the effect that should drive bracket management.

**Capital-gains stacking.** Long-term gains and qualified dividends have their own
0/15/20% brackets, but they **stack on top of ordinary income** — so the same dollar of
Roth conversion can shove gains from the 0% bracket into the 15% one. The engine models
that stacking exactly, which is what makes the 0%-bracket gain-harvesting opportunity
visible and shows when a conversion would spend it.

**ACA subsidies versus conversions.** Before Medicare, the ACA premium subsidy is a
function of MAGI — and a Roth conversion *raises* MAGI, so the same move that saves future
tax shrinks this year's subsidy. These pull in opposite directions, and the right
conversion size depends on both at once. The engine folds the subsidy into the annual
fixed point so it responds to your decisions.

**IRMAA and RMDs on the back half.** Past 65, Medicare premiums step up above MAGI
thresholds (another reason a big one-year conversion can backfire). From 75, required
minimum distributions force taxable income out of traditional accounts whether you need it
or not — so under-converting early means bigger forced withdrawals later, in higher
brackets, with more Social Security taxation and IRMAA on top. The lifetime-tax and
over-funding views exist to make that decades-later cost visible *now*.

---

## Spending behavior: flexibility is a strategy

Modeling spending as perfectly rigid — the same inflation-adjusted amount straight
through a crash — makes failure rates pessimistic, because real retirees pull back when
markets fall. The engine offers two ways to model flexibility:

- **Guyton-Klinger guardrails** flex discretionary spending up or down when your
  withdrawal rate drifts outside a band, with a floor and ceiling. Realistically this
  adds several points of success at marginal withdrawal rates — *if you actually execute
  the cuts.*
- **Percent-of-portfolio / VPW** spends a share of wealth (fixed, or rising with age via
  an annuity factor that draws the balance toward zero by the horizon), computed on
  *accessible* wealth so an early retiree's rule doesn't budget off locked balances.

The essentials are always funded first; only discretionary spending flexes.

---

## Stress tests and the die-with-zero question

Beyond the base projection, the engine re-runs the plan under named shocks on the **same
market paths**, so every comparison is apples-to-apples: an **income shock** (wages
zeroed for a window — a layoff or sabbatical), a **retire-into-a-crash** sequence, and the
**TCJA sunset** (today's tax law reverting to higher rates and a smaller standard
deduction). And for savers with no bequest motive, a **die-with-zero** estate view and a
**maximum sustainable spending** solver answer the inverse question — not *"will I run
out?"* but *"how much am I leaving on the table?"*

---

## Honest limitations

A model earns trust by being clear about its edges. FIRE makes simplifying assumptions on
purpose, and documents each one — in the app as a tooltip, and in full on the
[Assumptions & Limitations](06-assumptions-and-limitations.md) page. The handful worth
knowing up front:

- **Annual granularity.** The simulation steps year by year, not month by month, so
  penalty ages and mid-year events land on a yearly grain (59½ is modeled as the year you
  turn 60, for instance).
- **A flat state tax.** State income tax is a single rate, not a bracket schedule — a
  reasonable approximation, not a state-by-state engine.
- **Single-filer tax logic.** The bracket, standard-deduction, and Social-Security
  thresholds model a single filer.
- **Current law, projected forward.** Except in the explicit TCJA-sunset stress test,
  every view assumes today's tax law holds for the whole horizon — which is why that
  stress test exists.
- **Simplified guardrail behavior.** Flexible-spending strategies assume you *execute*
  the cuts and raises exactly; real behavior is messier, so treat their success boost as
  an upper bound.

None of these change the shape of the conclusions, but knowing them is the difference
between using a model and trusting it blindly.

---

If the *how it reasons* is the modeling, the *how it's built* is the engineering — and
some of it is genuinely clever.

**Next: [Under the Hood →](05-under-the-hood.md)**
