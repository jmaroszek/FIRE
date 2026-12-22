import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { fmtMoney, planFileName } from "../format";
import {
  MEDICARE_AGE, MEDICARE_PREMIUMS, buildPlan, defaultAnswers, problemWith, type Answers, type LoanAnswer,
} from "../quickPlan";
import { useStore } from "../store";
import { Field, NumberInput, PercentInput } from "./ui";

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
      setError(`The plan could not be created. ${String(e)}`);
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
            <p className="setup-lead">
              FIRE plans for one person who files taxes as single. For a couple, joint tax rates and a
              second Social Security benefit are not included, so treat the results as rough.
            </p>
            <div className="setup-fields">
              {!first && (
                <Field label="Plan Name">
                  <input value={name} placeholder="Retire Early" onChange={(e) => { setError(null); setName(e.target.value); }} />
                </Field>
              )}
              <Field label="Your Age">
                <NumberInput value={a.age} step={1} onChange={(age) => up({ age })} />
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
                  <NumberInput value={a.retireAge} step={1} onChange={(retireAge) => up({ retireAge })} />
                </Field>
              )}
            </div>
          </>
        )}

        {step === 1 && (
          <div className="setup-fields">
            {!a.retired && (
              <>
                <Field label="Your Pay Before Tax, Per Year">
                  <NumberInput value={a.salary} step={1000} min={0} onChange={(salary) => up({ salary })} />
                </Field>
                <Field label="Employer Match"
                  info="The most your employer adds to your 401(k), as a share of your pay. Enter 0 if there is none.">
                  <PercentInput value={a.match} step={0.5} min={0} onChange={(match) => up({ match })} />
                </Field>
              </>
            )}
            <Field label="Needs, Per Year"
              info="Food, utilities, insurance, transport, and rent or a home's property tax and repairs. Leave out income tax, mortgage and loan payments, and Medicare premiums, which the plan adds itself.">
              <NumberInput value={a.needs} step={1000} min={0} onChange={(needs) => up({ needs })} />
            </Field>
            <Field label="Wants, Per Year" info="Travel, eating out, hobbies.">
              <NumberInput value={a.wants} step={1000} min={0} onChange={(wants) => up({ wants })} />
            </Field>
            {a.age < 65 && (
              <Field label="Health Insurance After Work, Per Year"
                info="The full price of a plan you buy yourself between retiring and Medicare at 65. The app works out any subsidy.">
                <NumberInput value={a.healthPremium} step={500} min={0} onChange={(healthPremium) => up({ healthPremium })} />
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
              <NumberInput value={a.benefit} step={100} min={0} onChange={(benefit) => up({ benefit })} />
            </Field>
            <p className="hint setup-note">
              From age {MEDICARE_AGE} the plan adds standard Medicare premiums, about {fmtMoney(MEDICARE_PREMIUMS)} a year.
            </p>
          </div>
        )}

        {step === 2 && (
          <>
            <div className="setup-fields">
              {BALANCES.map(({ key, label, info }) => (
                <Field key={key} label={label} info={info}>
                  <NumberInput value={a.balances[key]} step={1000} min={0}
                    onChange={(v) => up({ balances: { ...a.balances, [key]: v } })} />
                </Field>
              ))}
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
                  <Field label="What It Is Worth"><NumberInput value={a.home.value} step={10_000} min={0} onChange={(value) => setHome({ value })} /></Field>
                  <Field label="Mortgage Owed" info="Enter 0 if it is paid off."><NumberInput value={a.home.mortgage} step={5000} min={0} onChange={(mortgage) => setHome({ mortgage })} /></Field>
                  {a.home.mortgage > 0 && (
                    <>
                      <Field label="Mortgage Interest"><PercentInput value={a.home.rate} step={0.125} min={0} onChange={(rate) => setHome({ rate })} /></Field>
                      <Field label="Mortgage Paid Per Year" info="Principal and interest only. Leave out property tax and insurance paid through the lender.">
                        <NumberInput value={a.home.payment} step={500} min={0} onChange={(payment) => setHome({ payment })} />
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
                <Field label="Balance"><NumberInput value={l.balance} step={1000} min={0} onChange={(balance) => setLoan(i, { balance })} /></Field>
                <Field label="Interest"><PercentInput value={l.rate} step={0.25} min={0} onChange={(rate) => setLoan(i, { rate })} /></Field>
                <Field label="Paid Per Year"><NumberInput value={l.payment} step={100} min={0} onChange={(payment) => setLoan(i, { payment })} /></Field>
                <button type="button" className="ghost" aria-label={`Remove ${l.name || "loan"}`}
                  onClick={() => up({ loans: a.loans.filter((_, j) => j !== i) })}>✕</button>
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
