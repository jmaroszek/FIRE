import Icon from "../../components/Icon";
import { A } from "../../assumptions";
import { Figures, NameInput, InfoTip, NumberInput, PercentInput, Section, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { housingDerived, yearsToRepay } from "../../housing";
import { ACCOUNT_LABELS, POOL_LABELS } from "../../labels";
import { netWorth, owed } from "../../stage";
import History from "./History";
import { useStore } from "../../store";
import type { Account, AccountType, Liability, Scenario } from "../../types";
import { POOLS, POOL_COLORS, poolBalances } from "./pools";

export default function Balances({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  const setTab = useStore((st) => st.setTab);
  const now = s.sim.start_year - s.profile.birth_year;
  const pools = poolBalances(s.accounts);
  const assets = Object.values(pools).reduce((a, b) => a + b, 0);
  const couple = s.partner?.enabled ?? false;
  const loans = s.liabilities ?? [];
  const debt = owed(s);
  const worth = netWorth(s);
  const mortgage = s.housing ? housingDerived(s.housing, now, s.profile.horizon_age)?.mortgage : null;
  const upAccount = (i: number, patch: Partial<Account>) =>
    setScenario({ ...s, accounts: s.accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const setLoans = (liabilities: Liability[]) => setScenario({ ...s, liabilities });
  const upLoan = (i: number, patch: Partial<Liability>) => setLoans(loans.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const paidOff = (l: Liability) => {
    const years = yearsToRepay(l.balance, l.interest_rate, l.annual_payment);
    return Number.isFinite(years) ? `Age ${Math.max(l.start_age ?? now, now) + Math.ceil(years)}` : "Never";
  };
  const withHome = s.housing?.enabled ? result?.net_worth_incl_home?.p50 : null;

  return (
    <>
      <Figures items={[
        { label: "Net Worth", value: fmtMoney(worth.total) },
        ...(debt > 0 || worth.equity != null ? [{ label: "Accounts", value: fmtMoney(assets) }] : []),
        ...(worth.equity != null ? [{ label: "Home Equity", value: fmtMoney(worth.equity) }] : []),
        ...(debt > 0 ? [{ label: "Loans", value: fmtMoney(debt) }] : []),
        ...(withHome?.length ? [{ label: `At ${s.profile.horizon_age}, With Your Home`, value: fmtAbout(withHome[withHome.length - 1]),
          info: "The middle outcome in today's dollars, home equity included. A home adds to your wealth but never pays for your spending here." }] : []),
      ]} />
      <Section title="Accounts" info="The app plans with five kinds of money: brokerage, traditional, Roth, HSA and cash. Accounts of the same kind are added together."
        actions={
          <select value="" aria-label="Add an account" onChange={(e) => {
            if (e.target.value) setScenario({ ...s, accounts: [...s.accounts, { type: e.target.value as AccountType, balance: 0 }] });
          }}>
            <option value="">+ Account</option>
            {Object.entries(ACCOUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        }>
        {assets > 0 && (
          <div className="pool-bar">
            {POOLS.filter((p) => pools[p] > 0).map((p) => (
              <span key={p} style={{ flexGrow: pools[p], background: POOL_COLORS[p] }} title={`${POOL_LABELS[p]}: ${fmtMoney(pools[p])}`}>
                {pools[p] / assets > 0.1 && `${POOL_LABELS[p]} ${fmtPct(pools[p] / assets, 0)}`}
              </span>
            ))}
          </div>
        )}
        {s.accounts.length > 0 ? (
          <div className="table-scroll"><table className="table fit">
            <thead><tr><th>Account</th>{couple && <th>Owner<InfoTip text="Penalty-free access at 59½ and required withdrawals follow the owner's age." /></th>}<th>Balance</th>
              <th>Tax-Free Part<InfoTip text={`Brokerage: ${A.costBasis} Roth: ${A.rothBasis}`} /></th><th /></tr></thead>
            <tbody>
              {s.accounts.map((a, i) => (
                <tr key={i}>
                  <td className="account-name">{ACCOUNT_LABELS[a.type]}</td>
                  {couple && <td>{/^(trad|roth)/.test(a.type) && (
                    <select aria-label={`Owner of ${ACCOUNT_LABELS[a.type]}`} value={a.owner ?? "you"}
                      onChange={(e) => upAccount(i, { owner: e.target.value as Account["owner"] })}>
                      <option value="you">You</option><option value="partner">Partner</option>
                    </select>
                  )}</td>}
                  <td><NumberInput money label={`${ACCOUNT_LABELS[a.type]} balance`} value={a.balance} step={1000} min={0} onChange={(v) => upAccount(i, { balance: v })} /></td>
                  <td>
                    {a.type === "taxable" && <span className="pair">
                      <NumberInput money label="What you paid for it" value={a.cost_basis ?? a.balance} step={1000} min={0} onChange={(v) => upAccount(i, { cost_basis: v })} />
                      <span className="detail-word">what you paid</span></span>}
                    {(a.type === "roth_ira" || a.type === "roth_401k") && <span className="pair">
                      <NumberInput money label="What you put in" value={a.roth_contribution_basis ?? 0} step={1000} min={0} onChange={(v) => upAccount(i, { roth_contribution_basis: v })} />
                      <span className="detail-word">what you put in</span></span>}
                  </td>
                  <td><button type="button" className="ghost icon" aria-label={`Remove ${ACCOUNT_LABELS[a.type]}`} title="Remove"
                    onClick={() => setScenario({ ...s, accounts: s.accounts.filter((_, j) => j !== i) })}><Icon name="x-lg" size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="hint">No accounts yet. Add each one you have, cash included.</p>}
      </Section>
      <Section title="Loans" info={A.liabilities}
        actions={<button type="button" onClick={() =>
          setLoans([...loans, { name: "New Loan", balance: 0, interest_rate: 0.05, annual_payment: 0 }])}>+ Loan</button>}>
        {loans.length > 0 || mortgage ? (
          <div className="table-scroll"><table className="table fit">
            <thead><tr><th>Loan</th><th>Balance</th><th>Rate</th><th>Paid A Year</th>
              <th>From Age<InfoTip text="For a loan you have not taken yet, the age you will take it." /></th><th>Paid Off</th><th /></tr></thead>
            <tbody>
              {mortgage && mortgage.loanToday > 0 && (
                <tr>
                  <td><button type="button" className="link-action" onClick={() => setTab("housing", "home")}>Mortgage, on Housing</button></td>
                  <td>{fmtMoney(mortgage.loanToday)}</td><td>{fmtPct(mortgage.rate)}</td>
                  <td>{fmtMoney(mortgage.annualPaymentToday)}</td><td>{mortgage.startAge}</td><td>Age {mortgage.payoffAge}</td><td />
                </tr>
              )}
              {loans.map((l, i) => (
                <tr key={i}>
                  <td><NameInput label="Loan name" value={l.name} onChange={(name) => upLoan(i, { name })} /></td>
                  <td><NumberInput money label="Balance" value={l.balance} step={1000} min={0} onChange={(v) => upLoan(i, { balance: v })} /></td>
                  <td><PercentInput value={l.interest_rate} step={0.25} min={0} onChange={(v) => upLoan(i, { interest_rate: v })} /></td>
                  <td><NumberInput money label="Paid a year" value={l.annual_payment} step={500} min={0} onChange={(v) => upLoan(i, { annual_payment: v })} /></td>
                  <td><NumberInput className="is-age" lazy label="Starts at age" value={l.start_age ?? now} step={1} min={now} max={s.profile.horizon_age}
                    onChange={(v) => upLoan(i, { start_age: v <= now ? null : Math.round(v) })} /></td>
                  <td>{paidOff(l)}</td>
                  <td><button type="button" className="ghost icon" aria-label={`Remove ${l.name}`} title="Remove"
                    onClick={() => setLoans(loans.filter((_, j) => j !== i))}><Icon name="x-lg" size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="hint">No loans. A mortgage goes on Housing.</p>}
      </Section>
      <History scenario={s} />
    </>
  );
}
