import { useState } from "react";
import { A } from "../../assumptions";
import { NumberInput, Section, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { breakEvenRent, rentVsBuy } from "../../housing";
import { useStore } from "../../store";
import type { HousingConfig, Scenario } from "../../types";
import AgeChart from "./AgeChart";
import { SetRow, useKept } from "./parts";
import { monthlyCosts, rentOrBuyTerms } from "./terms";

const years = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;

export default function RentOrBuy({ scenario: s, h }: { scenario: Scenario; h: HousingConfig }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  // a common rule of thumb, until the real rent is typed
  const [typedRent, setRent] = useKept<number>(`${s.name}:rent`);
  const [typedStay, setStay] = useKept<number>(`${s.name}:stay`);
  const [draft, setDraft] = useState<number | null>(null);
  const rent = typedRent ?? Math.round((h.home_price * 0.005) / 50) * 50;
  const { allocation: mix, market } = s;
  // The plan's own typical return, which is right in every market mode. The entered averages
  // stand in only until the first result.
  const investReturnReal = result?.median_real_return
    ?? (mix.stocks * market.stocks.real_cagr + mix.bonds * market.bonds.real_cagr + mix.cash * market.cash.real_cagr);
  // Until the sale, or 30 years. Over a whole life, market growth would swamp the choice.
  const planned = h.sale_age != null ? h.sale_age - h.purchase_age : 30;
  const longest = Math.max(1, Math.min(Math.max(planned, 30), s.profile.horizon_age - h.purchase_age));
  const stay = Math.min(Math.max(draft ?? typedStay ?? planned, 1), longest);
  const terms = rentOrBuyTerms(s, h, investReturnReal);
  const r = rentVsBuy({ ...terms, monthlyRent: rent, years: longest });
  const ahead = r.buyWealthReal[stay] - r.rentWealthReal[stay];
  const buying = ahead >= 0;
  const even = breakEvenRent({ ...terms, years: stay });
  const age = (year: number) => (axisMode === "age" ? 0 : s.profile.birth_year) + h.purchase_age + year;
  // names stay clear of the line that is dragged
  const late = stay > longest * 0.6;
  const over = Math.round(longest * (late ? 0.55 : 0.92));
  const under = Math.round(longest * (late ? 0.3 : 0.7));
  const end = { buy: r.buyWealthReal[longest], rent: r.rentWealthReal[longest] };

  return (
    <div className="home-top">
      <Section title={`${buying ? "Buying" : "Renting"} Leaves You ${fmtAbout(Math.abs(ahead))} Richer`} info={A.housingRentVsBuy}
        actions={<span className="hint">after {years(stay)}, in today's dollars</span>}>
        <AgeChart from={h.purchase_age} title="What you would have after buying and after renting" label={(a) => String(age(a - h.purchase_age))}
          layers={[
            { kind: "area", tone: "gap", values: r.rentWealthReal, base: r.buyWealthReal },
            { kind: "line", tone: "owed", values: r.rentWealthReal },
            { kind: "line", tone: "yours", values: r.buyWealthReal },
          ]}
          names={[
            { text: "Buy", tone: "yours", values: r.buyWealthReal, below: end.buy <= end.rent },
            { text: "Rent And Invest", tone: "owed", values: r.rentWealthReal, below: end.rent < end.buy },
          ].map(({ values, below, ...n }) => ({ ...n, under: below, age: h.purchase_age + (below ? under : over), at: values[below ? under : over] }))}
          handles={longest > 1 ? [{
            name: "Years you would stay", age: h.purchase_age + stay, text: `Stay ${years(stay)}`, min: h.purchase_age + 1, max: h.purchase_age + longest,
            onMove: (a) => { setDraft(a - h.purchase_age); setStay(a - h.purchase_age); }, onDone: () => setDraft(null),
          }] : []}
          readout={(i) => ({ title: i === 0 ? "On moving in" : `After ${years(i)}`, rows: [
            { tone: "yours", name: "Buy", value: fmtAbout(r.buyWealthReal[i]) },
            { tone: "owed", name: "Rent", value: fmtAbout(r.rentWealthReal[i]) },
          ] })} />
      </Section>
      <div className="card home-cost">
        <SetRow label="Rent A Month" info="For a place you would like as much. This starts at half a percent of the price.">
          <NumberInput money value={rent} step={100} min={0} onChange={setRent} />
        </SetRow>
        <SetRow label="You Would Stay">
          <NumberInput className="is-years" lazy value={stay} step={1} min={1} max={longest} suffix="years" onChange={(v) => setStay(Math.round(v))} />
        </SetRow>
        <dl className="parts home-facts">
          <div><dt>Owning costs at first</dt><dd>{fmtMoney(monthlyCosts(h).total)} a month</dd></div>
          <div><dt>Buying pulls ahead</dt><dd>{r.breakEvenYear != null ? `after ${years(r.breakEvenYear)}` : `not in ${years(longest)}`}</dd></div>
          <div><dt>Buying wins if rent is</dt><dd>{even === 0 ? "any amount" : even == null ? "far higher" : `over ${fmtMoney(even)}`}</dd></div>
          <div><dt>Savings earn, after inflation</dt><dd>{fmtPct(investReturnReal)}</dd></div>
        </dl>
        <p className="hint">Money is only half of it. This does not count what a home of your own is worth to you.</p>
      </div>
    </div>
  );
}
