# Taxes

Taxes are where FIRE most decisively outgrows a spreadsheet. Nearly every choice you have
made -- how much you convert, which account you drain, when you claim Social Security -- lands here. The interactions are genuinely complex, but luckily, all that is hidden from the user behind the scenes in the FIRE engine.

## Tax Hero Tiles

The three hero tiles answer the three questions people never think to ask until they have already retired.

![Lifetime tax, effective rate, and tax saved by the ladder](img/taxes-01-lifetime-tax.png)

**Lifetime Tax** shows the total bill across every year of the plan, the number most savers have never seen because no single tax return reveals it. Expressed as a share of lifetime spending (30.0% for the Demo), it turns an abstraction into a budget line you can actually feel.

**Effective Lifetime Tax Rate** blends federal, state, and FICA across every dollar you will ever earn, giving you one honest number to judge whether your structure is working; most people assume their marginal bracket *is* their rate, so seeing 20.7% next to a marginal rate near 30% is often a surprise.

**Tax Saved by the Ladder** is the payoff metric: it compares the plan you built to a do-nothing baseline with zero Roth conversions. For the Demo that gap is about $900K, which is the single best argument for why the account structure on the previous pages is worth the trouble.

The brackets, limits, and Medicare tiers come from the published tables for the year your plan starts. The app bundles 2026 and 2027, and an annual reminder in Settings tells you when a new year is due.

## Tax Rate

![Marginal and effective tax rates over the whole horizon](img/taxes-02-taxes-over-time.png)

The Taxes Over Time chart plots marginal and effective rates across the entire plan. The shape tells a story: high rates during the working years, a deliberately low-rate valley in early retirement where the conversion ladder does its work. And although it is not relevant for the demo profile, it is possible for taxes to rise *significantly* late in life as the result of RMDs.

## RMDs

From age 75 onward, the IRS forces minimum withdrawals from traditional accounts every year, taxed as ordinary income, whether you need the money or not. If you under-convert early, those forced distributions will push you into higher brackets later -- a phenomenon known as the **RMD bomb.**

The Demo's first RMD lands around $54,000, which sits under their planned spending, as you can see in the visual on the right. From the early 80s the forced withdrawals run a little above it. The Roth conversion ladder on the Accounts tab is what keeps that surplus small.

![Projected RMDs and traditional over-funding](img/taxes-03-projected-rmds.png)

For fun, let's see what happens if we swap out the 12% bracket filling strategy the demo used for one that only captures the standard deduction each year.

![RMDs without a high Roth conversion ladder](img/taxes-rmd-bomb.png)

That's the RMD bomb right there. The first forced withdrawal is $159,000, about $91,000 more than the plan spends: forced income you can't use, exactly when you cannot enjoy it.

## Tax Law Changes

![Tax-law stress: the TCJA sunset](img/taxes-04-tax-law-stress-tcja-sunset.png)

Finally, a TCJA-sunset stress test re-runs the entire plan as if today's tax law reverts to higher rates and a smaller standard deduction at an age you choose. It is the one decade-scale policy risk that every other view hides by assuming the current tax law holds forever, and it is especially pointed for a strategy, like the Demo's, that leans on low-bracket conversions.

## The End of the App's Tabs

You have now seen the full planning surface: assumptions, cash flow, accounts, housing, healthcare, taxes, Freedom, and Compare. The remaining question is not what the app shows, but how it produces those results. The next document opens the engine and explains how the scenario, tax solve, Monte Carlo paths, saved runs, and UI state fit together.

**Next: [App Architecture →](09-app-architecture.md)**

---
<sub>Accurate as of version 1.1.</sub>
