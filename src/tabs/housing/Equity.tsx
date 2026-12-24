import { A } from "../../assumptions";
import { PercentileFanChart, SeriesChart } from "../../components/charts";
import { lifeStageMarkers, xValues } from "../../components/chartShared";
import { Section, Working } from "../../components/ui";
import { useStore } from "../../store";
import type { HousingConfig, Scenario } from "../../types";

export default function Equity({ scenario: s, h }: { scenario: Scenario; h: HousingConfig }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  if (!result?.home_value_real?.length) return <Working />;
  const x = xValues(result, axisMode);
  return (
    <>
      <Section title="What The Home Is Worth To You" info={A.housingEquity}>
        <SeriesChart x={x} axisMode={axisMode} yFormat="money" title=""
          series={[
            { name: "Home Value", values: result.home_value_real, color: "var(--mark-words)" },
            { name: "Mortgage Owed", values: result.home_mortgage_real!, color: "var(--series-2)" },
            { name: "Home Equity", values: result.home_equity_real!, color: "var(--series-1)", fill: true },
          ]}
          markers={lifeStageMarkers(axisMode, s.profile.birth_year, [
            ...(h.owned ? [] : [{ age: h.purchase_age, label: "Buy" }]),
            ...(h.sale_age != null ? [{ age: h.sale_age, label: "Sell" }] : []),
          ])} />
      </Section>
      {result.net_worth_incl_home?.p50 && (
        <Section title="Net Worth With The Home" info="Home equity adds to your wealth but never pays for spending in this plan, so the success rate leaves it out.">
          <PercentileFanChart x={x} fan={result.net_worth_incl_home} axisMode={axisMode} yFormat="money" title="" color="var(--series-1)"
            showOuterBand={false} markers={lifeStageMarkers(axisMode, s.profile.birth_year,
              [{ age: s.retirement_age, label: `Retire ${s.retirement_age}` }])} />
        </Section>
      )}
    </>
  );
}
