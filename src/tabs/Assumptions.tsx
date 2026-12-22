import React, { useEffect, useState } from "react";
import { A } from "../assumptions";
import { Field, InfoTip, NumberInput, PercentInput, Section, fmtMoney, fmtPct } from "../components/ui";
import { horizonsKey, useStore } from "../store";
import PartnerCard from "../components/PartnerCard";
import type { AssetParams, Scenario } from "../types";

/** One labelled row in the read-only Assumptions Summary. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td style={{ color: "var(--muted)" }}>{label}</td>
      <td style={{ textAlign: "right" }}>{value}</td>
    </tr>
  );
}

export default function Assumptions() {
  const { scenario, result } = useStore();
  const setScenario = useStore((s) => s.setScenario);
  const datasetStartYear = useStore((s) => s.datasetStartYear);
  const datasetEndYear = useStore((s) => s.datasetEndYear);
  const taxBaseYear = useStore((s) => s.taxBaseYear);
  const rawHorizons = useStore((s) => s.horizons);
  const horizonsComputedKey = useStore((s) => s.horizonsComputedKey);
  const horizonsLoading = useStore((s) => s.horizonsLoading);
  const runHorizons = useStore((s) => s.runHorizons);
  const horizonsCurrentKey = scenario ? horizonsKey(scenario) : null;
  const horizons = horizonsCurrentKey && horizonsComputedKey === horizonsCurrentKey
    ? rawHorizons : null;
  useEffect(() => {
    if (scenario && horizonsComputedKey !== horizonsCurrentKey) void runHorizons();
  }, [scenario, horizonsComputedKey, horizonsCurrentKey, runHorizons]);
  // How the asset-return fields are entered. Real is always what's stored; this
  // only controls the entry/display denomination (converted at mean inflation).
  const [returnMode, setReturnMode] = useState<"nominal" | "real">("nominal");
  if (!scenario) return null;
  const s = scenario;
  const up = (patch: Partial<Scenario>) => setScenario({ ...s, ...patch });

  const meanInfl = s.inflation.mean;
  const nominalMode = returnMode === "nominal";
  const toReal = (nom: number) => (1 + nom) / (1 + meanInfl) - 1;
  const toNominal = (real: number) => (1 + real) * (1 + meanInfl) - 1;
  // Inputs render the chosen denomination; storage is always real_cagr.
  const shownCagr = (real: number) => (nominalMode ? toNominal(real) : real);
  const storeCagr = (shown: number) => (nominalMode ? toReal(shown) : shown);
  const altCagr = (real: number) =>
    nominalMode ? `≈ ${fmtPct(real)} real` : `≈ ${fmtPct(toNominal(real))} nominal`;
  const isBootstrap = s.market.mode === "bootstrap";
  const upAsset = (key: "stocks" | "bonds" | "cash", patch: Partial<AssetParams>) =>
    up({ market: { ...s.market, [key]: { ...s.market[key], ...patch } } });

  const assets = s.accounts.reduce((a, x) => a + x.balance, 0);
  const debt = (s.liabilities ?? []).reduce((a, l) => a + l.balance, 0);
  const planAnnual = s.expense_streams.reduce((a, e) => a + e.annual, 0);
  const cr = s.conversion_rule;
  const convLabel =
    cr.kind === "none" ? "None"
    : cr.bracket_top === "custom" ? `Custom ${fmtMoney(cr.custom_top ?? 0)}`
    : `Fill ${cr.bracket_top === "std_deduction" ? "Std Deduction" : cr.bracket_top + "%"}`;

  return (
    <div className="stack">
      <div className="stat-grid" style={{ alignItems: "start" }}>
        <Section title="Profile">
          <div className="fields">
            <Field label="Birth Year">
              <NumberInput value={s.profile.birth_year} step={1} ungrouped
                onChange={(v) => up({ profile: { ...s.profile, birth_year: v } })} />
            </Field>
            <Field label="Retirement Age"
              info="The year your salary stops. If you have already retired, enter the age you stopped.">
              <NumberInput value={s.retirement_age} step={1} min={18} max={s.profile.horizon_age}
                onChange={(v) => up({ retirement_age: v })} />
            </Field>
            <Field label="Plan To">
              <NumberInput value={s.profile.horizon_age} step={1} min={50} max={105}
                onChange={(v) => up({ profile: { ...s.profile, horizon_age: v } })} />
            </Field>
            <Field label="Success Threshold"
              info="A retirement age 'works' when at least this share of paths end with a balance ≥ the legacy target (never running out also counts).">
              <PercentInput value={s.sim.success_threshold} step={1}
                onChange={(v) => up({ sim: { ...s.sim, success_threshold: v } })} />
            </Field>
            <Field label="Legacy (Today's $)" info={A.legacy}>
              <NumberInput value={s.sim.legacy_target} step={10000} min={0}
                onChange={(v) => up({ sim: { ...s.sim, legacy_target: v } })} />
            </Field>
            <Field label="State Tax"
              info="Flat rate on taxable income — set once for where you'll live; you won't tweak it often.">
              <PercentInput value={s.profile.state_tax_rate} step={0.5}
                onChange={(v) => up({ profile: { ...s.profile, state_tax_rate: v } })} />
            </Field>
          </div>
          {horizons && horizons.cutoffs.length > 0 ? (
            <p className="hint" style={{ marginTop: 10 }}>
              If the plan had to last to{" "}
              {horizons.cutoffs.map((c, i) => (
                <span key={c}>
                  {i > 0 && " · "}
                  <strong style={{ color: c === s.profile.horizon_age ? "var(--fg)" : undefined }}>
                    {c}</strong>: {fmtPct(horizons.success[String(c)] ?? horizons.success[c], 0)}
                </span>
              ))}{" "}
              success
              <InfoTip text="How much work your horizon choice is doing: success probability if the money had to last to each age, from one simulation run to the latest cutoff on shared market paths. Pick a horizon you'd be comfortable outliving." />
            </p>
          ) : horizonsLoading ? (
            <p className="hint" style={{ marginTop: 10 }}>Computing horizon sensitivity…</p>
          ) : null}
        </Section>

      <Section title="Market Model" info={A.cagr}>
        <div className="fields">
          <Field label="Mode" info={A.bootstrap}>
            <select value={s.market.mode}
              onChange={(e) => up({ market: { ...s.market, mode: e.target.value as any } })}>
              <option value="bootstrap">Real History (Bootstrap)</option>
              <option value="parametric">Your Own Averages (Lognormal)</option>
            </select>
          </Field>
        </div>

        <div className="returns-head">
          <span className="field-label">
            Asset Returns<InfoTip text={A.vol} />
          </span>
          <span className="seg">
            <button type="button" className={nominalMode ? "seg-on" : ""}
              onClick={() => setReturnMode("nominal")}>Nominal</button>
            <button type="button" className={!nominalMode ? "seg-on" : ""}
              onClick={() => setReturnMode("real")}>Real</button>
          </span>
        </div>
        <div className="asset-matrix">
          <div className="asset-matrix-row asset-matrix-head">
            <span />
            <span>{nominalMode ? "Nominal CAGR" : "Real CAGR"}</span>
            <span>Volatility</span>
          </div>
          {([
            { key: "stocks", name: "Stocks" },
            { key: "bonds", name: "Bonds" },
            { key: "cash", name: "Cash", info: A.cash },
          ] as { key: "stocks" | "bonds" | "cash"; name: string; info?: string }[])
            // In Historical Bootstrap, stock/bond returns and volatility come from
            // history and the entered CAGRs are ignored — unless Mean Shift re-centers
            // them. Hide those dead inputs then; Cash is always used (no history series).
            .filter(({ key }) => key === "cash" || !isBootstrap || s.market.bootstrap_mean_shift)
            .map(({ key, name, info }) => (
            <div className="asset-matrix-row" key={key}>
              <span className="asset-name">
                {name}{info ? <InfoTip text={info} /> : null}
              </span>
              <span className="cagr-cell">
                <PercentInput value={shownCagr(s.market[key].real_cagr)} step={0.25}
                  onChange={(v) => upAsset(key, { real_cagr: storeCagr(v) })} />
                <span className="cagr-alt">{altCagr(s.market[key].real_cagr)}</span>
              </span>
              <PercentInput value={s.market[key].vol} step={1}
                onChange={(v) => upAsset(key, { vol: v })} />
            </div>
          ))}
        </div>
        {isBootstrap && !s.market.bootstrap_mean_shift && (
          <p className="hint">
            Stock &amp; bond returns and volatility come straight from history in
            Bootstrap mode — turn on <strong>Mean Shift</strong> under Advanced Settings to re-center
            them to your own CAGRs.
          </p>
        )}

        <div className="fields" style={{ marginTop: 14 }}>
          <Field label="Inflation" info={A.inflation}>
            <PercentInput value={s.inflation.mean} step={0.25}
              onChange={(v) => up({ inflation: { ...s.inflation, mean: v } })} />
          </Field>
          <Field label="Expense Ratio" info={A.expenseRatio}>
            <PercentInput value={s.market.expense_ratio} step={0.01}
              onChange={(v) => up({ market: { ...s.market, expense_ratio: v } })} />
          </Field>
        </div>

        {(datasetEndYear != null || taxBaseYear != null) && (
          <p className="hint" style={{ marginTop: 10 }}>
            Data:{datasetEndYear != null && ` Shiller market history ${datasetStartYear}–${datasetEndYear}`}
            {datasetEndYear != null && taxBaseYear != null && " · "}
            {taxBaseYear != null && `tax tables through ${taxBaseYear}; this plan uses ${Math.max(2026, Math.min(s.sim.start_year, taxBaseYear))} law`}.
          </p>
        )}
      </Section>

      </div>

      <PartnerCard />

      <details className="card collapsible">
        <summary><h3>Advanced Settings <span className="hint">Most plans never need these</span></h3><span className="chev" aria-hidden="true">▸</span></summary>
        <div className="group-grid">
          <div>
            <h4>Simulation</h4>
            <div className="fields">
            <Field label="Monte Carlo Paths"
              info="More paths = smoother percentiles, slower recompute. 2,000 runs in ~200 ms.">
              <NumberInput value={s.sim.n_paths} step={500} min={100} max={20000}
                onChange={(v) => up({ sim: { ...s.sim, n_paths: v } })} />
            </Field>
            <Field label="Random Seed">
              <NumberInput value={s.sim.seed} step={1} ungrouped
                onChange={(v) => up({ sim: { ...s.sim, seed: v } })} />
            </Field>
            <Field label="Coast Target Age">
              <NumberInput value={s.sim.coast_target_age} step={1}
                onChange={(v) => up({ sim: { ...s.sim, coast_target_age: v } })} />
            </Field>
            <Field label="Longevity Table"
              info="Death rates used for the Money Outlasts You figure and the Chance You Are Alive line on Freedom. The success rate itself always runs to your Plan To age.">
              <select value={s.profile.life_table ?? "average"}
                onChange={(e) => up({ profile: { ...s.profile, life_table: e.target.value as any } })}>
                <option value="average">Average</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
              </select>
            </Field>
            <Field label="State Taxes Social Security"
              info="Most states exempt Social Security benefits. Check this only if yours taxes them.">
              <input type="checkbox" checked={s.profile.state_taxes_ss ?? false}
                onChange={(e) => up({ profile: { ...s.profile, state_taxes_ss: e.target.checked } })} />
            </Field>
            </div>
          </div>
          <div>
            <h4>Yields In Your Brokerage Account</h4>
            <div className="fields">
          <Field label="Dividend Yield"
            info="Qualified dividends paid by stocks in your brokerage account, taxed each year. Part of the stock return, not extra.">
            <PercentInput value={s.market.dividend_yield} step={0.1}
              onChange={(v) => up({ market: { ...s.market, dividend_yield: v } })} />
          </Field>
          <Field label="Bond Yield"
            info="Interest paid by bonds in your brokerage account, taxed as ordinary income each year. Part of the bond return, not extra. This is why bonds usually belong in a traditional account.">
            <PercentInput value={s.market.bond_yield ?? 0.04} step={0.1}
              onChange={(v) => up({ market: { ...s.market, bond_yield: v } })} />
          </Field>
            </div>
          </div>
          <div>
            <h4>Market Engine</h4>
            <div className="fields">
          {/* Mean Shift only affects bootstrap mode — in parametric the CAGRs are
              used directly, so it's hidden there to avoid a dead control. */}
          {isBootstrap && (
            <Field label="Mean Shift"
              info="Shifts historical returns so their long-run average matches your entered CAGRs, keeping history's volatility and correlations. Without it, returns come straight from history and your stock/bond CAGRs are ignored.">
              <input type="checkbox" checked={s.market.bootstrap_mean_shift}
                onChange={(e) => up({ market: { ...s.market, bootstrap_mean_shift: e.target.checked } })} />
            </Field>
          )}
{!isBootstrap && (
            <>
          <Field label="Inflation Persistence">
            <NumberInput value={s.inflation.persistence} step={0.05} min={0} max={0.95}
              onChange={(v) => up({ inflation: { ...s.inflation, persistence: v } })} />
          </Field>
          <Field label="Inflation Volatility">
            <PercentInput value={s.inflation.sigma} step={0.25}
              onChange={(v) => up({ inflation: { ...s.inflation, sigma: v } })} />
          </Field>
            </>
          )}
            </div>
          </div>
        </div>
      </details>

      <Section title="Assumptions Summary"
        info="A read-only roll-up of the whole scenario — every assumption in one place, regardless of which tab you set it on. Use it to audit a plan before saving or comparing.">
        <div className="stat-grid">
          <table className="table">
            <tbody>
              <tr><td colSpan={2} className="snap-head" style={{ margin: 0 }}>Profile & Market</td></tr>
              <Row label="Born / Plan To" value={`${s.profile.birth_year} → age ${s.profile.horizon_age}`} />
              <Row label="Filing" value={s.partner?.enabled ? "Married, Jointly" : "Single"} />
              <Row label="State Tax" value={fmtPct(s.profile.state_tax_rate, 1)} />
              <Row label="Market Mode" value={s.market.mode === "bootstrap" ? "Bootstrap" : "Parametric"} />
              <Row label="Stocks / Bonds / Cash CAGR"
                value={`${fmtPct(s.market.stocks.real_cagr)} / ${fmtPct(s.market.bonds.real_cagr)} / ${fmtPct(s.market.cash.real_cagr)}`} />
              <Row label="Stocks / Bonds / Cash Allocation"
                value={`${fmtPct(s.allocation.stocks, 0)} / ${fmtPct(s.allocation.bonds, 0)} / ${fmtPct(s.allocation.cash, 0)}${
                  (s.allocation_schedule ?? []).length > 0 ? ` · ${(s.allocation_schedule ?? []).length}-phase glide` : ""}${
                  Object.values(s.pool_allocations ?? {}).some(Boolean) || (s.pool_allocation_schedule ?? []).length > 0
                    ? " · per-pool mixes" : ""}`} />
              <Row label="Inflation Mean" value={fmtPct(s.inflation.mean)} />
            </tbody>
          </table>

          <table className="table">
            <tbody>
              <tr><td colSpan={2} className="snap-head" style={{ margin: 0 }}>Money & Plan</td></tr>
              <Row label="Gross Salary" value={fmtMoney(s.income.gross_salary)} />
              <Row label="Income Streams"
                value={String((s.income.gross_salary > 0 ? 1 : 0) + (s.income_streams ?? []).length)} />
              <Row label="Retirement Age" value={String(s.retirement_age)} />
              <Row label="Assets / Debt" value={`${fmtMoney(assets)} / ${fmtMoney(debt)}`} />
              <Row label="Planned Expenses" value={`${fmtMoney(planAnnual)}/yr`} />
              <Row label="Spending Strategy" value={s.spending_strategy.kind === "constant_dollar"
                ? "Steady Paycheck"
                : `Percent Of Portfolio (${s.spending_strategy.rate_mode === "vpw" ? "Variable %" : "Fixed %"}${s.spending_strategy.bounded ? ", Bounded" : ""})`} />
            </tbody>
          </table>

          <table className="table">
            <tbody>
              <tr><td colSpan={2} className="snap-head" style={{ margin: 0 }}>Tax & Health</td></tr>
              <Row label="Conversion Ladder" value={convLabel} />
              <Row label="Social Security"
                value={`${s.social_security.benefit_mode === "estimated"
                ? (result ? `${fmtMoney(result.ss_estimated_monthly_at_fra)}/mo est.` : "estimated")
                : `${fmtMoney(s.social_security.monthly_at_fra)}/mo`} @ ${s.social_security.claiming_age}`} />
              <Row label="ACA Subsidy" value={s.aca.enabled ? "On" : "Off"} />
              <Row label="IRMAA" value={s.irmaa.enabled ? "On" : "Off"} />
              <Row label="HSA Utilization" value={fmtPct(s.hsa.utilization, 0)} />
              <Row label="MC Paths / Threshold"
                value={`${s.sim.n_paths.toLocaleString()} / ${fmtPct(s.sim.success_threshold, 0)}`} />
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
