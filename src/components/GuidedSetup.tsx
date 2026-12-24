import Icon from "./Icon";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { MEDICARE_AGE } from "../constants";
import { fmtMoney, planFileName } from "../format";
import {
  MEDICARE_PREMIUMS, buildPlan, defaultAnswers, problemWith, setPartnered, type Answers, type LoanAnswer, type PartnerAnswers,
} from "../quickPlan";
import { useStore } from "../store";
import { Field, NumberInput, PercentInput } from "./ui";
import "../styles/setup.css";

const BALANCES: { key: keyof Answers["balances"]; label: string; info?: string }[] = [
  { key: "cash", label: "Cash And Savings" },
  { key: "taxable", label: "Brokerage" },
  { key: "trad_401k", label: "401(k), 403(b), Traditional IRA", info: "Money you have not paid income tax on yet." },
  { key: "roth_ira", label: "Roth IRA And Roth 401(k)", info: "Money you have already paid income tax on." },
  { key: "hsa", label: "HSA" },
];

const STEPS = ["You", "Money In And Out", "What You Own And Owe"] as const;

/** Three short pages that build a plan from scratch. Used on first launch and for New Plan. */
export default function GuidedSetup() {
  const mode = useStore((s) => s.setup);
  // mounted only while open, so every new plan starts with fresh answers
  return mode ? <SetupPages first={mode === "first"} /> : null;
}

function SetupPages({ first }: { first: boolean }) {
  const savedScenarios = useStore((s) => s.savedScenarios);
  const finishSetup = useStore((s) => s.finishSetup);
  const closeSetup = useStore((s) => s.closeSetup);
  const [a, setAnswers] = useState<Answers>(defaultAnswers);
  const [name, setName] = useState("");
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);

  useEffect(() => {
    if (first) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeSetup(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [first, closeSetup]);

  const up = (patch: Partial<Answers>) => { setError(null); setAnswers({ ...a, ...patch }); };
  const setLoan = (i: number, patch: Partial<LoanAnswer>) =>
    up({ loans: a.loans.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  const setHome = (patch: Partial<Answers["home"]>) => up({ home: { ...a.home, ...patch } });

  const setPartner = (patch: Partial<PartnerAnswers>) => up({ partner: { ...a.partner, ...patch } });
  const youngest = a.hasPartner ? Math.min(a.age, a.partner.age) : a.age;

  const planName = planFileName(name);
  const problem = (): string | null => {
    if (step === 0) {
      if (!first && !planName) return "Give the plan a name.";
      if (!first && savedScenarios.some((s) => s.toLowerCase() === planName.toLowerCase())) {
        return `You already have a plan called "${planName}".`;
      }
      return problemWith({ ...a, needs: 1, loans: [], ownsHome: false });
    }
    return problemWith(step === 1 ? { ...a, loans: [], ownsHome: false } : a);
  };
  const next = async () => {
    const wrong = problem();
    setError(wrong);
    if (wrong) return;
    if (step < STEPS.length - 1) { setStep(step + 1); return; }
    setWorking(true);
    try {
      await finishSetup(buildPlan(await api.blank(), a), first ? null : planName);
    } catch (e) {
      setError(`The plan could not be created. ${e instanceof Error ? e.message : String(e)}`);
      setWorking(false);
    }
  };

  return (
    <div className="modal-scrim setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <form className="modal-card setup-card" onSubmit={(e) => { e.preventDefault(); void next(); }}>
        <p className="setup-step">Step {step + 1} of {STEPS.length}</p>
        <h2 id="setup-title" ref={heading} tabIndex={-1}>{STEPS[step]}</h2>

        {step === 0 && (
          <>
            <p className="setup-lead">
              {first ? "Three short pages, then you see where you stand. Rough numbers are fine, and you can change everything later."
                : "This starts from a blank plan. Your other plans stay as they are."}
            </p>
            <div className="setup-fields">
              {!first && (
                <Field label="Plan Name">
                  <input value={name} placeholder="Retire Early" onChange={(e) => { setError(null); setName(e.target.value); }} />
                </Field>
              )}
              <Field label="Your Age">
                <NumberInput className="is-age" value={a.age} step={1} onChange={(age) => up({ age })} />
              </Field>
              <Field label="Are You Retired?">
                <select value={a.retired ? "yes" : "no"} onChange={(e) => up({ retired: e.target.value === "yes" })}>
                  <option value="no">Not Yet</option>
                  <option value="yes">Yes</option>
                </select>
              </Field>
              {!a.retired && (
                <Field label="When You Hope To Retire"
                  info="A first guess. The app will tell you how early you could stop.">
                  <NumberInput className="is-age" value={a.retireAge} step={1} onChange={(retireAge) => up({ retireAge })} />
                </Field>
              )}
              <Field label="Who Is This Plan For?" info="Choose both of you if you are married and file taxes together.">
                <select value={a.hasPartner ? "two" : "one"} onChange={(e) => up(setPartnered(a, e.target.value === "two"))}>
                  <option value="one">Just Me</option>
                  <option value="two">Me And My Spouse</option>
                </select>
              </Field>
              {a.hasPartner && (
                <>
                  <Field label="Your Partner's Age">
                    <NumberInput className="is-age" value={a.partner.age} step={1} onChange={(age) => setPartner({ age })} />
                  </Field>
                  <Field label="Does Your Partner Work?">
                    <select value={a.partner.works ? "yes" : "no"} onChange={(e) => setPartner({ works: e.target.value === "yes" })}>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </Field>
                  {a.partner.works && (
                    <Field label="When They Hope To Retire" info="Your partner's own age then.">
                      <NumberInput className="is-age" value={a.partner.retireAge} step={1} onChange={(retireAge) => setPartner({ retireAge })} />
                    </Field>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {step === 1 && (
          <div className="setup-fields">
            {!a.retired && (
              <>
                <Field label="Your Pay Before Tax, Per Year">
                  <NumberInput money value={a.salary} step={1000} min={0} onChange={(salary) => up({ salary })} />
                </Field>
                <Field label="Employer Match"
                  info="The most your employer adds to your 401(k), as a share of your pay. Enter 0 if there is none.">
                  <PercentInput value={a.match} step={0.5} min={0} onChange={(match) => up({ match })} />
                </Field>
              </>
            )}
            {a.hasPartner && a.partner.works && (
              <>
                <Field label="Partner's Pay Before Tax, Per Year">
                  <NumberInput money value={a.partner.salary} step={1000} min={0} onChange={(salary) => setPartner({ salary })} />
                </Field>
                <Field label="Partner's Employer Match" info="As a share of their pay. Enter 0 if there is none.">
                  <PercentInput value={a.partner.match} step={0.5} min={0} onChange={(match) => setPartner({ match })} />
                </Field>
              </>
            )}
            <Field label={a.hasPartner ? "Needs For Both, Per Year" : "Needs, Per Year"}
              info="Food, utilities, insurance, transport, and rent or a home's property tax and repairs. Leave out income tax, mortgage and loan payments, and Medicare premiums, which the plan adds itself.">
              <NumberInput money value={a.needs} step={1000} min={0} onChange={(needs) => up({ needs })} />
            </Field>
            <Field label={a.hasPartner ? "Wants For Both, Per Year" : "Wants, Per Year"} info="Travel, eating out, hobbies.">
              <NumberInput money value={a.wants} step={1000} min={0} onChange={(wants) => up({ wants })} />
            </Field>
            {youngest < MEDICARE_AGE && (
              <Field label="Health Insurance After Work, Per Year"
                info="The full price of a plan you buy yourself between retiring and Medicare at 65. The app works out any subsidy. For a couple, enter the price for two.">
                <NumberInput money value={a.healthPremium} step={500} min={0} onChange={(healthPremium) => up({ healthPremium })} />
              </Field>
            )}
            <Field label="State Income Tax">
              <PercentInput value={a.stateTax} step={0.5} min={0} onChange={(stateTax) => up({ stateTax })} />
            </Field>
            {a.age >= 62 && (
              <Field label="Getting Social Security?">
                <select value={a.claimed ? "yes" : "no"} onChange={(e) => up({ claimed: e.target.value === "yes" })}>
                  <option value="no">Not Yet</option>
                  <option value="yes">Yes</option>
                </select>
              </Field>
            )}
            <Field label={a.claimed ? "Your Benefit, Per Month" : "Social Security At 67, Per Month"}
              info={a.claimed ? "What you receive now, before Medicare is taken out."
                : a.retired ? "The figure on your ssa.gov statement for age 67."
                : "The figure on your ssa.gov statement for age 67. Leave 0 and the app estimates it from your pay."}>
              <NumberInput money value={a.benefit} step={100} min={0} onChange={(benefit) => up({ benefit })} />
            </Field>
            {a.hasPartner && a.partner.age >= 62 && (
              <Field label="Is Your Partner Getting It?" info="Social Security.">
                <select value={a.partner.claimed ? "yes" : "no"} onChange={(e) => setPartner({ claimed: e.target.value === "yes" })}>
                  <option value="no">Not Yet</option>
                  <option value="yes">Yes</option>
                </select>
              </Field>
            )}
            {a.hasPartner && (
              <Field label={a.partner.claimed ? "Partner's Benefit, Per Month" : "Partner's Social Security At 67, Per Month"}
                info={`${a.partner.claimed ? "What they receive now." : "From their own ssa.gov statement."} ${
                  a.partner.works && !a.partner.claimed ? "Leave 0 and the app estimates it from their pay."
                    : "Leave 0 if they never worked. The app adds what they are due on your record."}`}>
                <NumberInput money value={a.partner.benefit} step={100} min={0} onChange={(benefit) => setPartner({ benefit })} />
              </Field>
            )}
            <p className="hint setup-note">
              From age {MEDICARE_AGE} the plan adds standard Medicare premiums, about {fmtMoney(MEDICARE_PREMIUMS)} a year{a.hasPartner ? " each" : ""}.
              {a.hasPartner && " It also plans for the older of you dying first, at 85 or later, because the survivor pays higher taxes on one benefit. You can change this under Assumptions."}
            </p>
          </div>
        )}

        {step === 2 && (
          <>
            <div className="setup-fields">
              {BALANCES.map(({ key, label, info }) => (
                <Field key={key} label={label} info={info}>
                  <NumberInput money value={a.balances[key]} step={1000} min={0}
                    onChange={(v) => up({ balances: { ...a.balances, [key]: v } })} />
                </Field>
              ))}
              {a.hasPartner && a.balances.trad_401k > 0 && (
                <Field label="Your Partner's Part Of The 401(k)s And IRAs" info="Penalty-free access and required withdrawals follow the owner's age.">
                  <NumberInput money value={a.partner.trad} step={1000} min={0} max={a.balances.trad_401k} onChange={(trad) => setPartner({ trad })} />
                </Field>
              )}
              {a.hasPartner && a.balances.roth_ira > 0 && (
                <Field label="Your Partner's Part Of The Roth">
                  <NumberInput money value={a.partner.roth} step={1000} min={0} max={a.balances.roth_ira} onChange={(roth) => setPartner({ roth })} />
                </Field>
              )}
              <Field label="Share In Stocks" info="Across your investments. The rest is treated as bonds.">
                <PercentInput value={a.stocks} step={5} min={0} max={100}
                  onChange={(v) => up({ stocks: Math.min(Math.max(v, 0), 1) })} />
              </Field>
            </div>
            <h3>Home</h3>
            <div className="setup-fields">
              <Field label="Do You Own Your Home?">
                <select value={a.ownsHome ? "yes" : "no"} onChange={(e) => up({ ownsHome: e.target.value === "yes" })}>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </Field>
              {a.ownsHome && (
                <>
                  <Field label="What It Is Worth"><NumberInput money value={a.home.value} step={10_000} min={0} onChange={(value) => setHome({ value })} /></Field>
                  <Field label="Mortgage Owed" info="Enter 0 if it is paid off."><NumberInput money value={a.home.mortgage} step={5000} min={0} onChange={(mortgage) => setHome({ mortgage })} /></Field>
                  {a.home.mortgage > 0 && (
                    <>
                      <Field label="Mortgage Interest"><PercentInput value={a.home.rate} step={0.125} min={0} onChange={(rate) => setHome({ rate })} /></Field>
                      <Field label="Mortgage Paid Per Year" info="Principal and interest only. Leave out property tax and insurance paid through the lender.">
                        <NumberInput money value={a.home.payment} step={500} min={0} onChange={(payment) => setHome({ payment })} />
                      </Field>
                    </>
                  )}
                </>
              )}
            </div>
            <h3>{a.ownsHome ? "Other Loans" : "Loans"}</h3>
            {a.loans.map((l, i) => (
              <div className="setup-loan" key={i}>
                <Field label="Name"><input value={l.name} onChange={(e) => setLoan(i, { name: e.target.value })} /></Field>
                <Field label="Balance"><NumberInput money value={l.balance} step={1000} min={0} onChange={(balance) => setLoan(i, { balance })} /></Field>
                <Field label="Interest"><PercentInput value={l.rate} step={0.25} min={0} onChange={(rate) => setLoan(i, { rate })} /></Field>
                <Field label="Paid Per Year"><NumberInput money value={l.payment} step={100} min={0} onChange={(payment) => setLoan(i, { payment })} /></Field>
                <button type="button" className="ghost" aria-label={`Remove ${l.name || "loan"}`}
                  onClick={() => up({ loans: a.loans.filter((_, j) => j !== i) })}><Icon name="x-lg" size={14} /></button>
              </div>
            ))}
            <button type="button" className="ghost setup-add"
              onClick={() => up({ loans: [...a.loans, { name: a.loans.length ? "" : "Student Loan", balance: 0, rate: 0.06, payment: 0 }] })}>
              + Add A Loan
            </button>
          </>
        )}

        {error && <p className="setup-error" role="alert">{error}</p>}
        <div className="modal-actions setup-actions">
          {step === 0
            ? <button type="button" className="ghost" onClick={closeSetup}>{first ? "Explore An Example Instead" : "Cancel"}</button>
            : <button type="button" className="ghost" onClick={() => { setError(null); setStep(step - 1); }}>Back</button>}
          <button type="submit" className="primary" disabled={working}>
            {step < STEPS.length - 1 ? "Next" : working ? "Building…" : "See My Plan"}
          </button>
        </div>
      </form>
    </div>
  );
}
