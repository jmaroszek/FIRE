// Children, their college fund, and moves: rows of the Cash Flow timeline.

import { AgePoint, Bar, Point, Row, type Scale } from "../../components/Timeline";
import { RowName, type Edit } from "../../components/StreamRow";
import { Field, Figures, NameInput, NumberInput, PercentInput, Switch, fmtMoney, fmtPct } from "../../components/ui";
import { fmtShort } from "../../format";
import { ADULT_AGE, CHILDCARE_END_AGE, NO_COLLEGE_SAVINGS, childAges, collegeSavingUntil } from "../../family";
import type { Child, CollegeSavings, Relocation, Scenario, SimulateResult } from "../../types";

const HOME = "var(--series-7)";
const CARE = "var(--series-2)";
const COLLEGE = "var(--series-2)";
const MOVE = "var(--series-6)";

export function ChildRow({ edit, scale, index, isNew }: { edit: Edit; scale: Scale; index: number; isNew: boolean }) {
  const { s } = edit;
  const child = s.children![index];
  const id = `child-${index}`;
  const { home, college } = childAges(s, child);
  const care = child.birth_year - s.profile.birth_year + CHILDCARE_END_AGE - 1;
  const patched = (patch: Partial<Child>): Scenario =>
    ({ ...s, children: s.children!.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
  const up = (patch: Partial<Child>) => edit.save(patched(patch));
  const toggle = () => edit.setOpen(edit.open === id ? null : id);
  const roomy = college != null && (college[1] + 1 - college[0]) / (scale.horizon + 1 - scale.now) > 0.1;
  // A birthday in the past is a fact, so only a planned child moves.
  const planned = child.birth_year > s.sim.start_year;
  const move = planned ? (start: number) => edit.preview(patched({
    birth_year: Math.min(Math.max(start, scale.now + 1), scale.horizon) + s.profile.birth_year })) : undefined;
  return (
    <Row open={edit.open === id} name={<RowName id={id} edit={edit}>{child.name}</RowName>}
      amount={<NumberInput money value={child.annual_cost} step={1000} min={0} label={`${child.name}, a year`} onChange={(v) => up({ annual_cost: v })} />}
      detail={<>
        <div className="fields">
          <Field label="Name"><NameInput value={child.name} autoFocus={isNew} onChange={(name) => up({ name })} /></Field>
          <Field label="Birth Year">
            <NumberInput className="is-year" lazy ungrouped value={child.birth_year} step={1} min={s.sim.start_year - 40}
              max={s.profile.birth_year + scale.horizon} onChange={(v) => up({ birth_year: Math.round(v) })} />
          </Field>
          <Field label="Childcare" info="Each year until kindergarten at 5, on top of the yearly cost.">
            <NumberInput money value={child.childcare_annual} step={1000} min={0} onChange={(v) => up({ childcare_annual: v })} />
          </Field>
          <Field label="College, A Year" info="The part you pay, after grants and what they earn. 0 leaves college out.">
            <NumberInput money value={child.college_annual} step={1000} min={0} onChange={(v) => up({ college_annual: v })} />
          </Field>
          {child.college_annual > 0 && <Field label="Years Of College">
            <NumberInput className="is-age" value={child.college_years} step={1} min={0} max={6} onChange={(v) => up({ college_years: Math.round(v) })} />
          </Field>}
        </div>
        <div className="detail-actions">
          <button type="button" className="ghost danger" onClick={() => {
            edit.setOpen(null);
            edit.save({ ...s, children: s.children!.filter((_, i) => i !== index) });
          }}>Delete</button>
        </div>
      </>}>
      <Bar start={home[0]} end={home[1]} color={HOME} title={`${child.name} at home, until ${ADULT_AGE}`}
        selected={edit.open === id} onClick={toggle} onMove={move} onDone={edit.commit} />
      {child.childcare_annual > 0 && care >= home[0] && <Bar start={home[0]} end={care} color={CARE}
        title={`With childcare: ${fmtMoney(child.annual_cost + child.childcare_annual)} a year`}
        label={(care + 1 - home[0]) / (scale.horizon + 1 - scale.now) > 0.07 ? fmtShort(child.annual_cost + child.childcare_annual) : undefined}
        onClick={toggle} onMove={move} onDone={edit.commit} />}
      {college && <Bar start={college[0]} end={college[1]} color={COLLEGE} label={roomy ? "College" : undefined}
        title={`College: ${fmtMoney(child.college_annual)} a year`} onClick={toggle}
        onMove={move && ((start) => move(start - ADULT_AGE))} onDone={edit.commit} />}
    </Row>
  );
}

/** Money saved for college, shown once a child has college ahead. */
export function CollegeFundRow({ edit, scale, result }: { edit: Edit; scale: Scale; result: SimulateResult | null }) {
  const { s } = edit;
  const fund = s.college_savings ?? NO_COLLEGE_SAVINGS;
  const until = collegeSavingUntil(s);
  if (until == null && fund.balance <= 0) return null;
  const up = (patch: Partial<CollegeSavings>) => edit.save({ ...s, college_savings: { ...fund, ...patch } });
  const open = edit.open === "college";
  return (
    <Row open={open} name={<RowName id="college" edit={edit}>College Fund</RowName>}
      amount={<NumberInput money value={fund.annual_contribution} step={500} min={0} label="Saved for college, a year"
        onChange={(v) => up({ annual_contribution: v })} />}
      detail={<div className="fields">
        <Field label="Saved So Far" info="In a 529 plan or set aside for college. It pays for college first and is never counted as retirement money.">
          <NumberInput money value={fund.balance} step={1000} min={0} onChange={(v) => up({ balance: v })} />
        </Field>
        {fund.balance > 0 && <Field label="What You Put In">
          <NumberInput money value={fund.contributed ?? fund.balance} step={1000} min={0} max={fund.balance} onChange={(v) => up({ contributed: v })} />
        </Field>}
        {result?.college && <Figures items={[{ label: "Share Of College It Pays", value: fmtPct(result.college.covered, 0) }]} />}
      </div>}>
      {until != null && until >= scale.now && fund.annual_contribution > 0 && (
        <Bar start={scale.now} end={until} color={COLLEGE} soft title={`Saving ${fmtMoney(fund.annual_contribution)} a year for college`}
          onClick={() => edit.setOpen(open ? null : "college")} />
      )}
    </Row>
  );
}

export const newMove = (s: Scenario): Relocation => ({
  name: "Move", start_age: s.retirement_age, starts_at_retirement: s.retirement_age > s.sim.start_year - s.profile.birth_year,
  state_tax_rate: null, state_taxes_ss: null, spending_change: 0,
});

/** Moving somewhere with other prices and another state tax. */
export function MoveRow({ edit, scale, index, isNew }: { edit: Edit; scale: Scale; index: number; isNew: boolean }) {
  const { s } = edit;
  const place = s.relocations![index];
  const id = `move-${index}`;
  const patched = (patch: Partial<Relocation>): Scenario =>
    ({ ...s, relocations: s.relocations!.map((m, i) => (i === index ? { ...m, ...patch } : m)) });
  const up = (patch: Partial<Relocation>) => edit.save(patched(patch));
  const change = place.spending_change;
  const tie = (age: number) => age === scale.retire && scale.retire > scale.now;
  return (
    <Row open={edit.open === id} name={<RowName id={id} edit={edit}>{place.name}</RowName>}
      amount={<span className="tl-fixed">{change === 0 ? "Same costs" : `Costs ${change > 0 ? "+" : "−"}${fmtPct(Math.abs(change), 0)}`}</span>}
      detail={<>
        <div className="fields">
          <Field label="Name"><NameInput value={place.name} autoFocus={isNew} onChange={(name) => up({ name })} /></Field>
          <Field label="When">
            <AgePoint edge="start" range={place} life={scale} onChange={(r) => up({ start_age: r.start_age ?? scale.now, starts_at_retirement: r.starts_at_retirement })} />
          </Field>
          <Field label="Living Costs There" info="As a share of what you spend where you live today. 85% is 15% cheaper. Health, home, loan and children's costs stay as they are.">
            <PercentInput value={1 + change} step={5} min={10} max={600} onChange={(v) => up({ spending_change: Math.round((v - 1) * 1e4) / 1e4 })} />
          </Field>
          <Field label="State Income Tax">
            <PercentInput value={place.state_tax_rate ?? s.profile.state_tax_rate} step={0.5} min={0} max={20} onChange={(v) => up({ state_tax_rate: v })} />
          </Field>
          <Switch label="Taxes Social Security" info="Most states do not." checked={place.state_taxes_ss ?? s.profile.state_taxes_ss ?? false}
            onChange={(v) => up({ state_taxes_ss: v })} />
        </div>
        <p className="hint">Selling or buying a home is set on Housing.</p>
        <div className="detail-actions">
          <button type="button" className="ghost danger" onClick={() => {
            edit.setOpen(null);
            edit.save({ ...s, relocations: s.relocations!.filter((_, i) => i !== index) });
          }}>Delete</button>
        </div>
      </>}>
      <Point age={place.start_age} color={MOVE} title={place.name} onDone={edit.commit} onClick={() => edit.setOpen(edit.open === id ? null : id)}
        onMove={(age) => { const to = Math.max(age, scale.now); edit.preview(patched({ start_age: to, starts_at_retirement: tie(to) })); }} />
    </Row>
  );
}
