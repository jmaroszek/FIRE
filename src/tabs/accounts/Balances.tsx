import Icon from "../../components/Icon";
import { A } from "../../assumptions";
import { Figures, NameInput, InfoTip, NumberInput, PercentInput, Section, fmtMoney, fmtPct } from "../../components/ui";
import { housingDerived, yearsToRepay } from "../../housing";
import { ACCOUNT_LABELS, POOL_LABELS } from "../../labels";
import { netWorth, owed } from "../../stage";
import History from "./History";
import { useStore } from "../../store";
import type { Account, AccountType, Liability, Scenario } from "../../types";
import { POOLS, PoolDot, poolBalances, poolColor, poolOf } from "./pools";

export default function Balances({ scenario: s }: { scenario: Scenario }) {
  const worth = netWorth(s);
  const assets = s.accounts.reduce((sum, a) => sum + a.balance, 0);
  const debt = owed(s);
  return (
    <>
      <Figures items={[
        { label: "Net worth", value: fmtMoney(worth.total) },
        ...(debt > 0 || worth.equity != null ? [{ label: "Accounts", value: fmtMoney(assets) }] : []),
        ...(worth.equity != null ? [{ label: "Home equity", value: fmtMoney(worth.equity) }] : []),
        ...(debt > 0 ? [{ label: "Loans", value: fmtMoney(debt) }] : []),
      ]} />
      <div className="split is-even">
        <Accounts scenario={s} />
        <Loans scenario={s} />
      </div>
      <History scenario={s} />
    </>
  );
}

function Accounts({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const pools = poolBalances(s.accounts);
  const assets = Object.values(pools).reduce((a, b) => a + b, 0);
  const couple = s.partner?.enabled ?? false;
  const up = (i: number, patch: Partial<Account>) =>
    setScenario({ ...s, accounts: s.accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  return (
    <Section title="Accounts" info="The app plans with five kinds of money: brokerage, traditional, Roth, HSA and cash. Accounts of the same kind are added together.">
      {assets > 0 && (
        <div className="shares" aria-hidden="true">
          {POOLS.filter((p) => pools[p] > 0).map((p) => (
            <span key={p} style={{ flexGrow: pools[p] / assets, background: poolColor(p) }}
              title={`${POOL_LABELS[p]}: ${fmtMoney(pools[p])}, ${fmtPct(pools[p] / assets, 0)}`} />
          ))}
        </div>
      )}
      {s.accounts.length > 0 ? (
        <ul className="ledger">
          {s.accounts.map((a, i) => {
            const name = ACCOUNT_LABELS[a.type];
            const owned = couple && /^(trad|roth)/.test(a.type);
            const roth = a.type.startsWith("roth");
            return (
              <li key={i}>
                <PoolDot pool={poolOf(a.type)} />
                <span className="ledger-name">{name}</span>
                <NumberInput money label={`${name} balance`} value={a.balance} step={1000} min={0} onChange={(v) => up(i, { balance: v })} />
                <button type="button" className="ghost icon row-remove" aria-label={`Remove ${name}`} title="Remove"
                  onClick={() => setScenario({ ...s, accounts: s.accounts.filter((_, j) => j !== i) })}><Icon name="x-lg" size={14} /></button>
                {(owned || roth || a.type === "taxable") && <span className="ledger-more">
                  {owned && <span>
                    <select aria-label={`Owner of ${name}`} value={a.owner ?? "you"} onChange={(e) => up(i, { owner: e.target.value as Account["owner"] })}>
                      <option value="you">Yours</option><option value="partner">Your partner's</option>
                    </select>
                    <InfoTip text="Penalty-free access at 59½ and required withdrawals follow the owner's age." />
                  </span>}
                  {a.type === "taxable" && <span>You paid
                    <NumberInput money label="What you paid for it" value={a.cost_basis ?? a.balance} step={1000} min={0} onChange={(v) => up(i, { cost_basis: v })} />
                    <InfoTip text={A.costBasis} /></span>}
                  {roth && <span>{a.owner === "partner" && couple ? "They put in" : "You put in"}
                    <NumberInput money label="What was put in" value={a.roth_contribution_basis ?? 0} step={1000} min={0} onChange={(v) => up(i, { roth_contribution_basis: v })} />
                    <InfoTip text={A.rothBasis} /></span>}
                </span>}
              </li>
            );
          })}
        </ul>
      ) : <p className="hint">No accounts yet. Add each one you have, cash included.</p>}
      <div className="row-actions">
        <span className="add-one"><Icon name="plus" />Account<select value="" aria-label="Add an account" onChange={(e) => {
          if (e.target.value) setScenario({ ...s, accounts: [...s.accounts, { type: e.target.value as AccountType, balance: 0 }] });
        }}>
          <option value="">Add an account</option>
          {Object.entries(ACCOUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></span>
      </div>
    </Section>
  );
}

function Loans({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const setTab = useStore((st) => st.setTab);
  const now = s.sim.start_year - s.profile.birth_year;
  const loans = s.liabilities ?? [];
  const mortgage = s.housing ? housingDerived(s.housing, now, s.profile.horizon_age)?.mortgage : null;
  const setLoans = (liabilities: Liability[]) => setScenario({ ...s, liabilities });
  const up = (i: number, patch: Partial<Liability>) => setLoans(loans.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const paidOff = (l: Liability) => {
    const years = yearsToRepay(l.balance, l.interest_rate, l.annual_payment);
    return Number.isFinite(years) ? `Paid off at ${Math.max(l.start_age ?? now, now) + Math.ceil(years)}` : "Never paid off";
  };
  const hasMortgage = mortgage != null && mortgage.loanToday > 0;
  return (
    <Section title="Loans" info={A.liabilities}>
      {loans.length > 0 || hasMortgage ? (
        <ul className="ledger is-loans">
          {hasMortgage && (
            <li className={mortgage.startAge > now ? "is-ahead" : undefined}>
              <span className="ledger-name">Mortgage</span>
              <span className="ledger-fixed">{fmtMoney(mortgage.loanToday)}</span>
              <span className="ledger-more">
                <span>{fmtPct(mortgage.rate)} interest</span><span>{fmtMoney(mortgage.annualPaymentToday)} a year</span>
                {mortgage.startAge > now && <span>From age {mortgage.startAge}</span>}
                <span>Paid off at {mortgage.payoffAge}</span>
                <button type="button" className="link-action" onClick={() => setTab("housing", "home")}>Change on Housing</button>
              </span>
            </li>
          )}
          {loans.map((l, i) => (
            <li key={i}>
              <NameInput className="ledger-name" label="Loan name" value={l.name} onChange={(name) => up(i, { name })} />
              <NumberInput money label={`${l.name} balance`} value={l.balance} step={1000} min={0} onChange={(v) => up(i, { balance: v })} />
              <button type="button" className="ghost icon row-remove" aria-label={`Remove ${l.name}`} title="Remove"
                onClick={() => setLoans(loans.filter((_, j) => j !== i))}><Icon name="x-lg" size={14} /></button>
              <span className="ledger-more">
                <span><PercentInput label="Interest rate" value={l.interest_rate} step={0.25} min={0} onChange={(v) => up(i, { interest_rate: v })} />interest</span>
                <span><NumberInput money label="Paid a year" value={l.annual_payment} step={500} min={0} onChange={(v) => up(i, { annual_payment: v })} />a year</span>
                <span>From age<NumberInput className="is-age" lazy label="Starts at age" value={l.start_age ?? now} step={1} min={now} max={s.profile.horizon_age}
                  onChange={(v) => up(i, { start_age: v <= now ? null : Math.round(v) })} />
                  <InfoTip text="For a loan you have not taken yet, the age you will take it." /></span>
                {l.balance > 0 && <span className={paidOff(l).startsWith("Never") ? "error" : undefined}>{paidOff(l)}</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="hint">No loans. A mortgage goes on Housing.</p>}
      <div className="row-actions">
        <button type="button" className="ghost add" onClick={() =>
          setLoans([...loans, { name: "New Loan", balance: 0, interest_rate: 0.05, annual_payment: 0 }])}><Icon name="plus" />Loan</button>
      </div>
    </Section>
  );
}
