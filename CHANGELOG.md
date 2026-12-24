# Changelog

Each entry below is its own commit, so any one of them can be reverted alone
(regenerate `golden_example.json` afterwards with `python engine/tests/test_golden.py`).

## Unreleased

- **A clearer Taxes tab.** Tax each year is one chart, split into the parts of your life with
  the total for each, and it can show the same plan without Roth conversions. Tax rates have
  their own chart in place of a second axis. If taxes rise lets you choose how much higher
  taxes go, and shows the years in which the extra tax falls.
- **The worst fall is about markets again.** It was measured on net worth, so buying a home, a
  mortgage or spending in retirement counted as a fall, and many plans were told to expect a
  loss of 100%. It now follows the investments alone. Accounts and Compare show smaller falls.
- **A mortgage point costs one percent of the loan.** It was charged as the whole loan, so one
  point could sink a plan. Plans with points improve; all others are unchanged.
- **Renting or buying counts the whole loan.** The comparison now includes points, mortgage
  insurance and an adjustable rate, and stops the payment once the loan is paid off.
- **Plans for couples.** A plan can include a spouse: joint tax brackets and limits, two
  paychecks and retirement dates, two Social Security benefits with the spousal top-up, and
  Medicare at each age. It can also plan for the years after the first death, when the
  survivor files as single and keeps the larger benefit. The guided setup asks whether the
  plan is for one or two and whose the retirement accounts are, and the details are under Partner on Assumptions. Plans for
  one person give exactly the results they gave before.
- **Children.** A child, born or planned, brings their own yearly cost, childcare until
  kindergarten and college, and all of it ends by itself. The child tax credit, head of
  household tax rates for one parent and the larger health subsidy are included. A college
  fund pays college first and stays out of the money retirement can use. After a parent's
  death, children are paid Social Security until 18.
- **Accounts have an owner.** In a couple, 59½, the Rule of 55 and required withdrawals now
  go by the age of the person who owns the account. They went by the main person's age. New
  401(k) and IRA savings belong to whoever earned them, so couples with different ages see
  different results.
- **Moving.** From any age, or from retirement, a plan can use another state tax rate and
  another cost of living. The living costs shown for each phase follow the move.
- **A survivor pays for health insurance at once.** When the only earner in a couple died before
  retiring, marketplace premiums used to wait for the retirement age that was planned.
- **Protect My Health Subsidy also watches withdrawals.** It only held back Roth conversions, so
  living on traditional money could still push income just past the limit and lose the whole
  subsidy. Now Roth money covers the last part when there is enough. Plans with the switch on
  can improve.
- **Compare a big decision every way at once.** When to claim Social Security (both of you,
  in a couple), Roth or traditional 401(k), and how much to convert to Roth. Each is tried on
  the same markets, and the engine says when the difference is too small to matter.
- **What your people would need.** The life insurance that would keep the plan as safe as it
  is after a death, and the yearly income that would do it if someone could never work again.
- **A Roth account that has lost money is counted once.** When losses took it below what was
  put in, contributions and conversions could both be withdrawn from the same dollars.

- **Estimated Social Security keeps the years a plan has moved past.** Once a plan was brought
  up to date, the pay of the years in between was left out of the estimate, so it came out low.
- **Older versions say so when a plan is too new for them.** They would have opened it and
  dropped the children, moves and account owners. This version first copies plans saved by an
  older one to a `backup-schema` folder beside them.

### A new look, and every tab made simpler

- **One quiet design.** Neutral greys, one muted blue-grey, the Lato typeface, line icons and
  rounded switches, in dark and light. Names are in sentence case. The rules are in
  `docs/design.md`.
- **Overview** shows your money over time with the milestones under the years they fall in. Drag
  the retirement line, or press Try it on a move that would help, and undo it as easily.
- **Freedom** opens each view with one sentence. Drag your retirement age along the success
  curve, or a point on a chart of age against spending, and apply the smallest fix in one press.
- **Compare** is one page. Add a what-if or another plan in one press, then read one chart at a
  time with its answer above it.
- **Accounts** puts each setting beside the chart it changes. Orders are changed by dragging.
- **Housing** shows what is yours and what is owed on one chart, with the ages you buy and sell on
  it. Loans can be compared at their own rates, and buying against renting for any length of stay.
- **Healthcare** is one timeline of every medical cost, with a chart of each year above it.
- **Assumptions** draws your life as a line to drag, and the range of returns each market has had.
- **Ages or calendar years** is now a choice in Settings, and it is remembered.
- **Balances sit at the right age.** Some charts drew today a year before your current age.

### A reworked interface

- **One money chart leads Cash flow.** It shows income, spending with tax, and what comes from
  savings for every year, with the figures for the year you point at. Ages stand beside their
  bars and can be typed over, each new salary is a part of the salary bar, and one Add button
  per group replaces the row of links. What you could spend and what a gap in pay does are
  shown against your plan and your target.
- **Cash Flow is one timeline.** Pay, costs, one-time events and the phases of life are bars
  from today to the end of the plan. Drag an end to change an age, drag the middle to move
  it, or open a row to type. It replaces the separate tiles for income, spending, events and
  phases.
- **Phases of life can be edited in place.** Drag the line between two phases, or type what
  living costs come to in one and every cost in it is scaled to match.
- **Any age or amount can be typed where it is shown:** on a phase line, on a bar, and beside
  Retire At. A partner's salary and both Social Security benefits are edited on the timeline too.
- **This year's figures add up.** Spending includes home and loan payments, Saved names the
  employer match, and net worth is the same number on Overview and Accounts.
- **Ages can follow retirement.** A bar that ends when you retire stays tied to that age when
  you change it, also in the charts that try other retirement ages. Plans whose ages already
  matched retirement keep the same results until you move it.
- **Every tab is split into short views** with one question each, in place of one long page.
  Slow charts are only worked out in the view you have open.
- **A long budget opens folded.** With more than six living costs, Cash Flow shows each section as one
  bar with its total, and the rest is a click away. Long yearly tables are folded too. Folding no
  longer counts as a change to the plan.
- **Far less text.** Explanations moved behind the info marks, names are in plain words, and
  simulated amounts are rounded to what they can honestly claim.
- **A yearly record takes one spending total.** It used to ask for thirteen categories, which is
  budgeting and not planning. Records you already have are kept and added up. Records and their
  charts are together under Balances on Accounts.
- **Compare is two views.** Saved runs, a switch to take each one in or out, and the table of
  what is different are on one page. The charts are on the other.
- **Light colors.** Settings has Dark, Light and Same As My Computer. Dark is still the default.
- **Long lists stay short.** Overview shows the next eight milestones and offers the rest.
- **Charts keep an honest scale.** What Matters Most always spans at least 10 points of success, so
  a tiny effect no longer looks like a large one.
- **Half a screen is enough.** The window can shrink to 720 wide. The navigation then opens over
  the page.
- **Warnings say where to fix the problem** and take you there.

### Reliability, security and speed

None of these change a financial result.

- **A plan file the app cannot open is never erased.** A damaged file, or one saved by a
  newer version, used to be replaced by an empty one on the next save. It is now set aside
  with a new name, and the app says which file and where. Plans with impossible sizes are
  refused with a message, and a full disk is named as the reason a save failed.
- **Only the app window can use the local engine.** Another website open in a browser could
  have reached it. The engine also stops when the app does, even after a crash, and writes
  its errors to `engine.log` in the data folder.
- **The engine restarts if it stops.** It also picks a free port, so another program on the
  old one no longer keeps FIRE from starting. Opening FIRE twice shows the open window.
- **Failures are shown.** A failed save, a failed chart or a lost engine used to be silent.
  A banner now says so, and edits are kept and saved again when the engine is back.
- **The window appears sooner.** The app loads a third of the chart code it used to, after
  the page is on screen.
- **The slow Freedom charts are faster.** The retirement-age curve and the spending surface
  are split between up to six processor cores. With 20,000 trials the surface also needed
  over 7 GB of memory; it now needs less than half a gigabyte for each core.
- **Dependencies are updated** to clear every known vulnerability in what the app ships.
- **The eleven slow analyses are described in one table** (`src/analyses.ts`) in place of
  eleven copies of the same code.
- **The code is checked for mistakes automatically** by Ruff and Oxlint, here and in CI. The
  first run found a crash waiting in Cash Flow, which is fixed.

## 1.1

### Results that change

- **A tight working year no longer counts as a failed retirement.** Taking a little out of a
  401(k) early to cover a year while you still work used to fail the whole plan, so a
  26-year-old with debt read "Not by 70" over a typical penalty of $87. The tax and penalty
  are still paid, and Overview now warns about the tight years. In retirement, needing a
  penalized withdrawal is still a failure.
- **New plans include Medicare premiums from 65**, about $2,900 a year for standard Part B
  and Part D. Plans you already have do not change. Healthcare offers to add them.
- **Tax tables follow the plan year.** 2027 brackets, deductions, contribution limits,
  Social Security figures, and Medicare surcharges are in, next to 2026. A plan uses the
  tables for the year it starts. The IRMAA tiers and Social Security bend points were
  still on 2025 values.
- **The ACA subsidy cliff is back.** The enhanced credits expired at the end of 2025, so
  marketplace subsidies now stop at 400% of the poverty line and expect a larger share of
  income below it. The app still assumed the enhanced schedule. You can switch to it as a
  what-if on Healthcare, and the conversion ladder has a new option to stay under the cliff.
- **Variable % spending no longer fails by design.** In its last year the rule asked for
  slightly more than the whole balance, so unbounded plans were scored as failures almost
  every time (the example plan showed 5% success). It now spends the balance down exactly,
  and trims discretionary spending to cover the final tax bill.
- **Smaller tax rules.** Social Security benefits no longer pay state tax by default (most
  states exempt them; there is a checkbox for the few that do not). The additional standard
  deduction from age 65 and the 0.9% Medicare surtax on wages over $200,000 are modeled.
- **Side income is taxed for what it is.** Rent, pensions, and a spouse's pay no longer pay
  your payroll tax or allow 401(k) and IRA contributions; streams marked SS Wages still do.
- **Bond interest in a brokerage account is taxed every year** as ordinary income. It was
  treated as untaxed growth until sale, which flattered bonds held outside retirement
  accounts. Dividend and bond yields are now editable on Assumptions.
- **Employer match is earned dollar for dollar.** Contributing $1 used to collect the full
  match.
- **Cash no longer loses money in a deflation**, and **Mean Shift** now lands on the
  return you enter; it was adding a flat amount, which missed the target slightly.
- **Social Security needs 40 work credits.** The estimated benefit is now zero for a
  record of less than about ten working years, instead of a small amount nobody would pay.
- **Homeowner deductions follow current law.** The state and local tax cap is about
  $40,000 through 2029 and $10,000 after, it now counts state income tax as well as
  property tax, interest counts on the first $750,000 of debt, and the $250,000 home-sale
  exclusion no longer grows with inflation (the law does not index it).
- **Fixes from an independent review of the engine.**
  - A job loss in the income stress test pauses pay and bonus, then brings back the salary you
    would have had. It used to return to today's pay, losing every raise in between.
  - Percent Of Portfolio spending adds Social Security, pensions and part-time pay to the
    share taken from the portfolio. It used to save them, so a $1M portfolio with a $48,000
    benefit spent $40,000 a year.
  - The Coast number no longer takes out today's loans again, or buys the home again, at the
    coast age. It also counts the medical price growth and the earnings record until then.
    A home sale after that age counts as money in.
  - A side job that began before today no longer blanks out your earlier earnings record,
    which could cut the estimated Social Security benefit by more than a third.
  - Moving an old plan to this year keeps job changes, loans and income that began in between.
  - With 72(t) payments, nothing else can leave that account until the schedule ends.
  - HSA contributions stop at 65, when Medicare begins.
- **Each year's taxes are now solved to about a dollar.** The loop that balances taxes,
  withdrawals, conversions and health premiums stopped after six passes, which left the
  yearly tax bill off by hundreds of dollars on many paths and by up to $6,000 on a few.
  It now runs until it settles, and runs are still faster than before.
- **The retirement-age sweep takes well under half the time** (27 s down to 11 s on the
  same machine). Working years that several retirement ages share are simulated once.
- **New: penalty-free early access.** Accounts > Withdrawal Policy can use the Rule of 55
  or a level 72(t) payment to reach traditional money before 59½.
- **New: Money Outlasts You.** The Freedom tab now also weighs each failure by the odds
  of being alive to see it, using Social Security death rates.
- **New: Tested Against Actual History.** The plan is run from every start year with
  enough data, back to 1871, and shows which retirement years would have run short.
- **Old plans can be brought up to date.** A plan saved in an earlier year now offers to
  move to the current one: prices, pay, spending and loans are carried forward, and you
  enter today's balances. New demo plans start in the current year.
- **The app stays responsive while Freedom computes.** The slow charts now run in
  separate worker processes, and changing an input cancels work nobody is waiting for.
  Before, every slider move started four more long calculations that all competed with the
  main projection, which could stall the app for minutes.
- **Sensitivity Analysis starts from your real success rate.** It used to switch to the
  typed-in return assumptions, so its baseline could sit ten points below the headline.
- Smaller interface fixes: ages in the Cash Flow tables are no longer cut off, info tips
  open on touch, results show a dash instead of $0 while computing, and the Assumptions
  summary shows the estimated Social Security benefit when that mode is on.
- Every 2027 figure was checked against its IRS, SSA or CMS source, and
  `engine/tests/test_worked_cases.py` keeps whole cases worked out by hand.
- **Your answer is on every tab.** The top bar shows your retirement age, the plan's
  success rate, and how far your edits have moved it since you opened or saved the plan.
  Freedom opens with a sentence that says whether the plan meets your target and what
  retirement age or spending change would get it there.
- **Dollar inputs are readable.** They show "110,000" instead of "110000", and accept a pasted
  "$110,000". The up and down arrow keys still step them.
- **Unsaved edits are safe.** Edits to a named plan used to vanish when you switched plans
  or closed the app. They are now kept as a draft until you save or discard them. Saving over
  another plan's name asks first, and deleting the open plan returns to the Workspace.
- **New Plan** in the ⋯ menu starts another plan from the example, and Compare has a button
  that adds the open plan to the comparison in one click.
- Buttons and menus use the same typeface as the rest of the app, checkboxes line up with the
  fields beside them, and keyboard focus is visible.
- **A way back to 1.0.** The first time 1.1 opens plans saved by 1.0, it copies all your data
  to `backup-schema-10` inside the app's data folder (`%APPDATA%\fire-app`). Version 1.0 cannot
  open a plan that 1.1 has saved, so to go back, copy that folder's contents over the originals.
- **Safer saving.** Files are replaced in one step, so a crash cannot leave half a plan, and any
  character works in a name or note. A plan called "A (copy)" is no longer listed under a
  different name from the one shown as open, and names that differ only by case ask before
  replacing each other.
- **New: Overview.** The app now opens on one page that answers the question for your stage:
  when you could retire while you are saving, whether you are ready when it is close, and how
  much you can safely spend once you are retired. Below it are your milestones in order, a
  check on the basics (emergency fund, employer match, expensive debt) when they need it, and
  **What Would Help Most**: common moves, each tried on your own plan and ranked by how many
  years sooner you could retire. One click tries a move, and Undo puts it back.
- Assumptions moved to the end of the plan tabs, since most people never need to change it.
- Someone already retired is no longer warned about their retirement age, and the top bar
  says Retired instead of offering to change it.
- **New: guided setup.** A new install, and New Plan in the ⋯ menu, now ask three short pages
  of questions and build your plan from a blank one. Before, both started from the example, so
  its glidepath, side income and Roth settings stayed in your plan unless you found and removed
  them. You can still explore the example instead.
- When pay does not cover spending, Overview says so and by how much, rather than only
  showing a 0% success rate.
- Clicking or tabbing into a number selects it, so typing replaces it. New digits could land
  after the old ones.
- **Every tab now fits someone already retired.** Freedom drops the retirement-age charts and
  says how much more or less you could spend. Cash Flow shows this year's income and the share
  drawn from savings instead of salary fields and the job-loss test. Accounts, Taxes and
  Healthcare hide what no longer applies, and charts start at your age.
- **Assumptions is one short page.** It shows the settings that matter, including retirement
  age. Seeds, path counts, yields and the rest are under Advanced Settings.
- Sensitivity Analysis zooms to its bars. The stress tests use the plan's own path count, so
  their baseline matches the success rate at the top.
- The FIRE Number is no longer blank for someone with very little saved.
- **Saved runs always get their retirement curve and FIRE number.** Compare worked them out in
  the background and could lose one when both finished together, or both if the app closed first.
- Savings rates on Overview, Cash Flow and Compare now all measure against take-home pay, and
  the home's share of your ending net worth is the home's own value.
- Healthcare and Cash Flow fit smaller windows, and Healthcare no longer has a large empty card.
- **Fixes from a test with four first-time users.**
  - A second New Plan in the same session opened on its last page and could not be finished.
  - Setup says that FIRE plans for one person filing as single, asks about a home, and turns
    away answers such as a 95% state tax.
  - Housing can hold a home you already own: its value, the mortgage left and the payment.
    Moving an old plan to this year turns a home bought since then into an owned one.
  - Overview says when your savings are enough but locked until 59½, and tries the Rule of 55
    and 72(t) payments among the moves. A plan that fails is no longer told that it already
    works about as well as it can.
  - The Employer Match check compares the match you get with the match on offer.
  - The Overview answer appears in about 3 seconds instead of 8 to 25, and the last answer stays
    on screen, dimmed, while a change is worked out.
  - Compare shows only the lines that differ, with the rest one click away, and names a run by
    what changed since the last one ("My Plan, spending −10%").
  - Withdrawal rates in Compare leave out what Social Security pays, as Overview does.
  - Changing tabs starts at the top, info tips open from the keyboard, and Escape closes New Plan.
- **The guide matches 1.1**, with new pictures. The three demo plans are in `docs/demo-plans`,
  and `scripts/capture_screenshots.mjs` retakes every picture from them.
