// The ⓘ tips: what a number means, in a sentence or two. How it is worked out, and its
// limits, belong in docs/10-assumptions-and-limitations.md.

export const A = {
  // Balances
  costBasis: "What you originally paid for what you hold. Only the gain above it is taxed when you sell. Your broker lists it as cost basis.",
  rothBasis: "What you have paid in yourself over the years, without growth or conversions. You can take it out at any age, free of tax and penalty.",
  liabilities: "Payments stay the same in dollars, so inflation makes them lighter each year. What you still owe is taken off your net worth.",

  // Saving, investing and withdrawing
  waterfall: "Whatever is left after taxes and spending goes down this list, one step at a time. The IRS limits grow with inflation and include the catch-up amounts for older savers.",
  policy: "Each year's spending is taken from the top of the list first. The plan fails in the first year it cannot be covered.",
  hsa: "How much of your medical spending the HSA pays, free of tax. From 65 it can pay for anything, and is then taxed like a traditional IRA.",
  hsaBuffer: "Kept as cash for medical bills soon to come. The rest of the HSA is invested in your mix.",
  contributions: "The middle outcome, in today's dollars, your employer's match included. Money taken out while you still work is below the line.",
  withdrawals: "What a typical year takes from each account, in today's dollars, for spending and tax. Required is what the IRS makes you take out of traditional accounts. Any part you do not need goes to brokerage.",
  accessibility: "What you could spend each year without a penalty. Before 59½ this has to cover everything.",
  earlyAccess: "Two legal ways to reach traditional money before 59½ without the 10% penalty. With the Rule of 55, leaving a job at 55 or later opens that employer's 401(k). With 72(t), you commit to a fixed yearly payment until 59½, and for at least five years.",
  ladder: "Money you move is taxed as income that year, and can be spent without a penalty five years later, or from 59½. Moving it in years when your income is low costs the least tax.",
  drawdown: "The deepest fall of your investments along the way, after inflation. This is what you would have to sit through without selling.",

  // Cash flow
  ss: "Your ssa.gov statement assumes that you work until you claim, so it is too high if you retire early. The estimate uses your 35 best years in this plan, and counts the years without pay as zero.",
  events: "Anything that happens at one age: a purchase, an inheritance, a new salary, or a market crash to test.",
  guardrails: "When markets fall far enough, spending on extras is cut until they recover. When they do well, it can rise. Essentials are never cut.",
  spendingStrategy: "Follow My Plan spends what the timeline says. Percent Of Savings sets your spending on extras from what you have each year, so it falls and rises with the market and is less likely to run out.",
  maxSpend: "The most you could spend every year from now on and still meet your target. Medical costs and loan payments stay as they are and are included.",
  maxSpendRetire: "The same, with spending before retirement left as it is.",
  stressTest: "The plan is run again without your pay for these years, against the same markets. A year in which you cannot cover the essentials counts as a failure.",

  // Assumptions
  bootstrap: "Real history replays stretches of about five years from 1871 on, with stocks, bonds and inflation together, so crashes and high inflation come as they really did. History, my averages keeps those years and moves them so that they average what you enter. My averages only draws each year at random around your numbers.",
  cagr: "The average yearly growth over many years. US stocks have returned about 7% above inflation since 1871, and bonds about 2.4%. The defaults are lower on purpose.",
  vol: "How far a typical year lands from the average. In history it was about 18% for stocks and 9% for bonds.",
  cash: "Your savings account rate. It also applies to cash inside your accounts, and the interest is taxed.",
  inflation: "The long-run average. High years tend to follow high years, as in the 1970s, and the simulation does the same.",
  expenseRatio: "What your funds charge each year, taken from the return on stocks and bonds. Broad index funds charge about 0.05%.",
  legacy: "A future only counts as a success if at least this much is left at the end, in today's dollars.",

  // Healthcare
  cpiPlus: "How much faster than other prices this cost grows. Healthcare has often risen 1% to 2% faster.",
  aca: "Before 65, a subsidy pays part of the premium when your income is low enough. It ends completely above 400% of the poverty line, and Roth conversions and gains count as income. For a couple, enter one price for both.",
  irmaa: "From 65, Medicare charges more when your income two years earlier was high. A large Roth conversion can trigger it.",
  healthcareTrajectory: "Premiums after the subsidy before 65, and the Medicare surcharge after, in a typical future.",
  ltc: "Help at home, assisted living or a nursing home late in life. Two to three years is typical, at $70,000 to $120,000 a year.",

  // Taxes
  lifetimeTax: "Every dollar of federal, state and payroll tax, and penalties, over the whole plan in today's dollars. The share of your income is lower than your tax bracket, which only applies to the last dollars.",
  ladderSavings: "The tax you save over your life by moving traditional money to Roth, compared with never doing so.",
  taxByYear: "The middle outcome of each year, in today's dollars. The amounts above the chart are the totals for that part of your life.",
  taxWithout: "The bars are your plan, and the line is the same plan without any Roth conversions. Above the chart is how much more or less tax you would pay without them.",
  marginalCurve: "Years when the next dollar is taxed at a low rate are good ones for moving traditional money to Roth.",
  tradOverfunding: "The IRS makes you withdraw part of your traditional accounts every year from this age, and taxes it as income. Above your spending line, you withdraw and pay tax on money you don't need. Converting to Roth earlier makes that part smaller.",
  taxRegime: "A 22% rate becomes 25.3% when rates rise by 15%. That and half the standard deduction is close to the law before 2018.",

  // Housing
  housing: "Enter everything in today's dollars. Your home counts toward net worth, but never toward whether the plan succeeds, because you cannot spend it on groceries.",
  housingValue: "In today's dollars. For a future purchase the price grows with inflation and the growth you enter.",
  housingAppreciation: "How much faster than other prices homes rise. Over the long run it has been close to 0%.",
  housingPropertyTax: "A share of what the home is worth, every year you own it. Most places charge 0.5% to 2%.",
  housingPmi: "Lenders charge this when you put down less than 20%. It ends once you owe less than 78% of the price.",
  housingSale: "What is left after the mortgage, selling costs and any tax goes into your accounts. The first $250,000 of gain is free of tax, or $500,000 for a couple.",
  housingItemize: "Deducts mortgage interest and state and local taxes in years when that beats the standard deduction.",
  housingRentVsBuy: "Both sides spend the same each year. The renter invests the down payment and whatever renting saves at your market return. The buyer builds up equity.",
  housingEquity: "What the home is worth, less what you still owe on it.",

  // Freedom
  successRate: "How often the money lasts to the end of the plan. Money Outlasts You only counts running out while you are still alive.",
  successCi: "How much the number would move if other futures were drawn. Smaller differences than this between two plans mean nothing. Trying more futures narrows it.",
  longevity: "Uses death rates for the whole US population. People who retire early tend to live longer, so read this as the hopeful end and the success rate as the careful end.",
  fireSimple: "The 4% rule. It was worked out for a retirement of 30 years, so an earlier one needs more.",
  fireMc: "The smallest amount, held in the same accounts as today, with which you could stop work now and still meet your target.",
  coast: "If you had this much invested today, it would grow into enough to retire at that age without adding another dollar.",
  sweep: "How often the plan would work if you retired at each age, with everything else the same. The bars show what one more year of work adds.",
  surface: "Each square is one retirement age and one level of spending. Green meets your target.",
  tornado: "Each bar shows how far the success rate moves when that input alone changes by 10%, or by two years for your retirement age. Work on the longest bars and ignore the shortest.",
  survival: "The success rate age by age. A drop soon after retiring is the dangerous kind. A late one can often be fixed by spending a little less.",
  failureSeverity: "How much spending would go unpaid, in the futures that run out. A small shortfall can be fixed by trimming in bad years. A large one means the plan needs to change.",
  ruinAge: "The age at which the money first falls short, in the futures where it does.",
  history: "Your plan started in each past year, with markets exactly as they happened. Neighboring years share most of their history, so read it as a story and not as odds.",
  spendingDepth: "Spending on extras compared with your plan, in a typical future. The lines are the lowest and highest you allow.",
  bridgeHolds: "How often the money you can reach lasts until 59½ without paying a penalty. It counts market growth, conversions that become free to spend, and Social Security.",
  bridgeFunding: "What you spend and pay in tax in the first years, before the first Roth conversion can be spent. This has to be there on the day you retire.",
  bridgeLiquidAvailable: "Cash, brokerage and the Roth money you can already take out, on the day you retire.",
  bridgeDrawRate: "On average, from retirement to 59½. A high share leaves little room for a bad market.",
  bridgeConfidence: "The money you can spend before 59½ without a penalty. If the lowest line reaches zero, bad markets early on would force a penalty or a cut in spending.",
  bridgeCrash: "Stocks fall by this much over the first years after you retire, which is the worst time for it.",
  bridgeMinAccessible: "The lowest point in each future before 59½. The more of them near zero, the tighter these years are.",
  frontier: "Success rises with every year you work, and so does what you leave unspent. Once the green line is flat, more work mostly adds to the orange one.",
  estateAboveLegacy: "In a typical future, beyond what you want to leave behind. A large number means you could stop sooner or spend more.",
  estateYears: "The same money in years of retirement spending. A few years are a sensible cushion.",
  growthMultiple: "Net worth at the end compared with the day you retire, in a typical future. Well above 1× means you lived on less than your money earned.",
  endingBalance: "Net worth at the end of the plan in every future, in today's dollars.",
  fulfillment: "Travel and other extras are worth more to most people at 60 than at 88. This counts each dollar in full through your active years and less after them.",
};
