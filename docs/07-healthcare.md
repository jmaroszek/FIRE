# The Specialist Tabs — Healthcare

For an early retiree, healthcare is the expense that does not behave. While you are working, part of the true cost is usually hidden by an employer subsidy. Leave work before Medicare, and that hidden cost comes back into view: you buy insurance on the ACA marketplace, where the subsidy depends on income. Once you leave work, that income is partly under your control through barista-FI wages, withdrawals, Roth conversions, and realized gains. That coupling is the whole story of this tab.

![The Healthcare tab](img/healthcare-00-overview.png)

## Healthcare Hero Tiles

Medical Spending Now is what the Medical Spending list below adds up to at your age today.

Lifetime Net Premiums adds up the modeled insurance cost across the whole plan. For the Demo, that total is $81,610 in today's dollars. It counts premiums after ACA subsidies and any Medicare surcharges (IRMAA). Out-of-pocket medical spending and long-term care are entered below and counted with your other spending.

Peak Annual Net Cost shows the most expensive healthcare year on the median path. For the Demo, that peak is $5,000 at age 50. It stays there until Medicare at 65, right through the early-retirement bridge, when the plan still relies on penalty-free money.

ACA Subsidy Captured shows how much premium subsidy the plan receives before Medicare. The Demo captures nothing: its Roth conversions push income over the subsidy cutoff in a typical year. That is a real trade, since the conversions also save tax later, and the app offers a one-click way to keep them under the cutoff so you can compare. This is where tax planning and healthcare meet: lower MAGI can preserve subsidy, while Roth conversions, barista-FI income, capital gains, Social Security, and withdrawals can all reduce it.

## Medical Spending

The Medical Spending tile holds out-of-pocket healthcare costs: prescriptions, dental work, copays, deductibles, and similar expenses. The Demo models $3,000 per year from age 32 through 90. Standard Medicare premiums, about $2,900 a year from 65, belong here too. The guided setup adds them, and the tab offers to add them to a plan that has none.

Unfortunately, healthcare costs often rise faster than inflation, which is traditionally measured using the Consumer Price Index (CPI). The "CPI + field" in the app lets you model healthcare expense streams that grow faster (or slower) than overall inflation. The Demo sets CPI + 0%, so this particular medical stream grows with baseline inflation rather than faster than it.

## HSA Settings

The Accounts tab controls two HSA settings that affect the healthcare math here. HSA utilization is the share of HSA-eligible medical spending paid tax-free from the HSA each year. If utilization is 100%, eligible costs are routed through the HSA as long as the account can support them. If it is lower, the rest is paid out of pocket.

The HSA cash buffer is the amount the withdrawal policy tries to leave untouched inside the HSA. That matters because medical expenses and HSA withdrawals are connected: a high buffer preserves HSA assets for future care, while a low buffer lets the plan use more of the HSA sooner. These settings live on Accounts because they are account-withdrawal rules, but they belong in your mental model of healthcare costs.

## Premium and MAGI Modeling

The Premium & MAGI Modeling tile handles income-linked insurance costs. Before 65, the ACA section compares the benchmark premium against your plan's premium and calculates the subsidy from MAGI. The enhanced credits of 2021-2025 have expired, so the subsidy now ends abruptly at 400% of the poverty line: a Roth conversion that pushes income one dollar past it can cost the whole credit. The conversion ladder's Protect ACA Subsidy option holds conversions under that line. In the Demo, ACA coverage runs from retirement at age 50 through age 65, with a $9,000 benchmark premium and a $5,000 plan premium.

After 65, the IRMAA section models Medicare surcharges. These are also income-linked, so a high-conversion or high-RMD year can raise premiums later. The practical takeaway is simple: healthcare is not just a spending assumption. It reacts to the rest of the plan.

## Long-Term Care

The Long-Term Care tile is a deliberate stress-test input. It lets you add a late-life care window with a start age, annual cost, and duration. The Demo turns this on with a $50,000 annual cost starting at age 87 and lasting three years.

This is not the app predicting exactly three years of care. It is a way to include a major late-life risk directly in the plan rather than pretending ordinary annual medical spending captures it.

## Net Healthcare Cost

![Net healthcare cost by age](img/healthcare-01-net-cost.png)

The Net Healthcare Cost chart ties the tab together. The purple line is net cost: premiums minus ACA subsidy, plus IRMAA. When the plan earns a subsidy, a green line shows it.

For the Demo, costs jump at retirement because employer coverage is gone and marketplace coverage begins. They drop away when Medicare starts at 65, and a small surcharge returns in the late 80s as required withdrawals grow. The chart also shows why this tab belongs next to tax planning: the healthcare bill is partly driven by MAGI, and MAGI is created by decisions elsewhere in the plan.

## Next, Taxes

The next tab follows that thread directly. Healthcare shows one way income can create hidden costs. Taxes shows the full version of the same problem: withdrawals, Roth conversions, Social Security, RMDs, capital gains, ACA subsidies, and IRMAA all interact. A plan is not just choosing how much to spend. It is choosing when income appears.

**Next: [Taxes →](08-taxes.md)**

---
<sub>Accurate as of version 1.1.</sub>
