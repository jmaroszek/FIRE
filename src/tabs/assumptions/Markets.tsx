import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../../api";
import { A } from "../../assumptions";
import { Choice, Field, InfoTip, PercentInput, Section, fmtPct } from "../../components/ui";
import { useStore } from "../../store";
import type { AssetParams, MarketHistory, Scenario } from "../../types";
import { FROM, TO, fromSource, outlook, sourceOf, type Source, type Spread } from "./returns";

const SOURCES: { value: Source; label: string }[] = [
  { value: "history", label: "Real history" },
  { value: "shifted", label: "History, my averages" },
  { value: "own", label: "My averages only" },
];
const TICKS = [-0.4, -0.2, 0, 0.2, 0.4, 0.6];
const left = (v: number) => `${((v - FROM) / (TO - FROM)) * 100}%`;
const signed = (v: number, digits = 0) => {
  const size = fmtPct(Math.abs(v), digits);
  return parseFloat(size) === 0 ? size : `${v > 0 ? "+" : "−"}${size}`;
};

const rangeOf = (spread: Spread) => `${signed(spread.low)} to ${signed(spread.high)}`;

/** The history never changes while the app is open, so it is asked for once. */
let kept: MarketHistory | null = null;
function useHistory(): { history: MarketHistory | null; failed: boolean } {
  const [history, setHistory] = useState(kept);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (kept) return;
    let gone = false;
    api.marketHistory().then((h) => { kept = h; if (!gone) setHistory(h); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);
  return { history, failed };
}

export default function Markets({ scenario: s }: { scenario: Scenario }) {
  const { from, to, taxYear, setScenario } = useStore(useShallow((st) => ({
    from: st.datasetStartYear, to: st.datasetEndYear, taxYear: st.taxBaseYear, setScenario: st.setScenario,
  })));
  const { history, failed } = useHistory();
  const [nominal, setNominal] = useState(false);
  const { market } = s;
  const source = sourceOf(s);
  const inflation = s.inflation.mean;
  const up = (patch: Partial<Scenario["market"]>) => setScenario({ ...s, market: { ...market, ...patch } });
  const asset = (key: "stocks" | "bonds" | "cash", patch: Partial<AssetParams>) => up({ [key]: { ...market[key], ...patch } });
  const prices = (patch: Partial<Scenario["inflation"]>) => setScenario({ ...s, inflation: { ...s.inflation, ...patch } });
  const seen = outlook(s, history, nominal);
  // history brings its own inflation, so that is what a return before inflation includes
  const added = nominal ? seen?.inflation.mean ?? inflation : 0;
  const waiting = failed ? "—" : "…";

  const averageInput = (key: "stocks" | "bonds" | "cash", name: string) => (
    <PercentInput label={`${name}, average return a year`} step={0.25}
      value={(1 + market[key].real_cagr) * (1 + added) - 1}
      onChange={(v) => asset(key, { real_cagr: (1 + v) / (1 + added) - 1 })} />
  );
  const mean = (spread?: Spread) => <output className="as-readout">{spread ? fmtPct(spread.mean) : waiting}</output>;
  const range = (spread?: Spread) => <output className="as-range">{spread ? rangeOf(spread) : waiting}</output>;

  return (
    <>
      <Section title="Where returns come from" info={A.bootstrap}
        actions={<Choice label="Where returns come from" value={source} options={SOURCES} onChange={(v) => up(fromSource(v))} />}>
        <div className="as-returns">
          <div className="as-return is-head">
            <span />
            <span>Average<InfoTip text={A.cagr} /></span>
            {source === "own" ? <span>Swings<InfoTip text={A.vol} /></span>
              : <span>Most years<InfoTip text="Two years in three fell in this range, which is the darker part of the curve." /></span>}
            <span className="as-return-title">
              <span>What one year can bring<InfoTip text={`The higher the curve, the more common the year. ${source === "own" ? "Two years in three fall in the darker part."
                : "Each mark below it is a real year. Point at one to see which."}`} /></span>
              <Choice label="Returns shown" value={nominal ? "nominal" : "real"}
                options={[{ value: "real", label: "After inflation" }, { value: "nominal", label: "Before inflation" }]}
                onChange={(v) => setNominal(v === "nominal")} />
            </span>
          </div>
          <ReturnRow name="Stocks" spread={seen?.stocks}
            average={source === "history" ? mean(seen?.stocks) : averageInput("stocks", "Stocks")}
            swings={source === "own" ? <PercentInput label="Stocks, yearly swing" value={market.stocks.vol} step={1} min={0} onChange={(vol) => asset("stocks", { vol })} /> : range(seen?.stocks)} />
          <ReturnRow name="Bonds" spread={seen?.bonds}
            average={source === "history" ? mean(seen?.bonds) : averageInput("bonds", "Bonds")}
            swings={source === "own" ? <PercentInput label="Bonds, yearly swing" value={market.bonds.vol} step={1} min={0} onChange={(vol) => asset("bonds", { vol })} /> : range(seen?.bonds)} />
          <ReturnRow name="Cash" info={A.cash} spread={seen?.cash} average={averageInput("cash", "Cash")} />
          <ReturnRow name="Inflation" info={A.inflation} spread={seen?.inflation}
            average={source === "own" ? <PercentInput label="Average inflation" value={inflation} step={0.25} onChange={(v) => prices({ mean: v })} /> : mean(seen?.inflation)}
            swings={source === "own" ? <PercentInput label="Inflation, yearly swing" value={s.inflation.sigma} step={0.25} min={0} onChange={(sigma) => prices({ sigma })} /> : range(seen?.inflation)} />
          <div className="as-return is-axis" aria-hidden="true">
            <span /><span /><span />
            <span className="as-ridge-axis">{TICKS.map((t) => <span key={t} style={{ left: left(t) }}>{signed(t)}</span>)}</span>
          </div>
        </div>
        <div className="fields">
          <Field label="Fund fees" info={A.expenseRatio}>
            <PercentInput value={market.expense_ratio} step={0.01} min={0} onChange={(v) => up({ expense_ratio: v })} />
          </Field>
          {source !== "own" && <Field label="Inflation for raises and homes" info="Your raises and home prices are set ahead of time, so they need one expected rate. Everything else follows the inflation of the years being replayed.">
            <PercentInput value={inflation} step={0.25} onChange={(v) => prices({ mean: v })} />
          </Field>}
        </div>
      </Section>
      {taxYear != null && <p className="hint">
        Market history is from Robert Shiller's data{from != null && to != null && `, ${from} to ${to}`}. Taxes follow {Math.max(2026, Math.min(s.sim.start_year, taxYear))} law.
      </p>}
    </>
  );
}

function ReturnRow(props: { name: string; info?: string; spread?: Spread; average: React.ReactNode; swings?: React.ReactNode }) {
  return (
    <div className="as-return">
      <span className="as-return-name">{props.name}{props.info && <InfoTip text={props.info} />}</span>
      <span>{props.average}</span>
      <span>{props.swings}</span>
      {props.spread ? <Ridge name={props.name} spread={props.spread} /> : <span />}
    </div>
  );
}

/** A curve of how common each return is, with a mark for each real year under it. */
function Ridge({ name, spread }: { name: string; spread: Spread }) {
  const [near, setNear] = useState<{ year: number; value: number } | null>(null);
  const { shape, years, low, high, mean } = spread;
  const x = (v: number) => ((v - FROM) / (TO - FROM)) * 100;
  const area = (points: Spread["shape"]) => points.length < 2 ? ""
    : `M${x(points[0].at)},100 ${points.map((p) => `L${x(p.at).toFixed(2)},${(98 - p.height * 94).toFixed(2)}`).join(" ")} L${x(points[points.length - 1].at)},100 Z`;
  const steady = !shape.length;
  const said = steady ? `${name}: about ${signed(mean, 1)} every year`
    : `${name}: two years in three between ${signed(low)} and ${signed(high)}`;
  return (
    <span className="as-ridge" role="img" aria-label={said}
      onPointerMove={(e) => {
        if (!years) return;
        const box = e.currentTarget.getBoundingClientRect();
        const at = FROM + ((e.clientX - box.left) / box.width) * (TO - FROM);
        setNear(years.reduce((a, b) => (Math.abs(b.value - at) < Math.abs(a.value - at) ? b : a)));
      }}
      onPointerLeave={() => setNear(null)}>
      <span className="as-ridge-zero" style={{ left: left(0) }} />
      {!steady && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="as-ridge-all" d={area(shape)} />
        <path className="as-ridge-usual" d={area(shape.filter((p) => p.at >= low && p.at <= high))} />
      </svg>}
      <span className="as-ridge-mean" style={{ left: left(mean) }} />
      {years && <span className="as-ridge-years">{years.map((y) => <i key={y.year} className={near?.year === y.year ? "is-near" : ""} style={{ left: left(y.value) }} />)}</span>}
      {near
        ? <span className={`as-ridge-tip${x(near.value) > 60 ? " is-left" : ""}`} style={{ left: left(near.value) }}><strong>{near.year}</strong> {signed(near.value, 1)}</span>
        : !steady && !years && <span className="as-ridge-usual-text">{rangeOf(spread)}</span>}
    </span>
  );
}
