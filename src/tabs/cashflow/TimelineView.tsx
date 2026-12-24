// The whole of life on one scale: phases on top, then money in, money out and one-time
// events, each a row whose ages are dragged and whose amount is typed.

import Icon from "../../components/Icon";
import React, { useMemo, useState } from "react";
import { A } from "../../assumptions";
import { Axis, Bar, MoneyShape, PhaseBar, Point, Row, Timeline, type Scale } from "../../components/Timeline";
import { Field, InfoTip, NameInput, NumberInput, PercentInput, Switch, fmtMoney } from "../../components/ui";
import { RowName, StreamRow, type Edit } from "../../components/StreamRow";
import { useDraft } from "../../components/useDraft";
import { useFold } from "../../components/useFold";
import { HSA_PENALTY_FREE_AGE, PENALTY_FREE_AGE } from "../../constants";
import { KIND_META, displayKindOf, newEventOf, type DisplayKind } from "../../events";
import {
  expenseGroups, expenseTotalAt, moveExpenseSection, newExpenseSection, newExpenseStream, removeExpenseSection,
  type ExpenseGroup,
} from "../../expenseSections";
import { newChild } from "../../family";
import { fmtShort } from "../../format";
import { housingDerived } from "../../housing";
import { partnerDates } from "../../partner";
import { benefitsOf, eventAge, moneyByYear, occurrences } from "../../planShape";
import { useStore, type Tab } from "../../store";
import {
  addPhase, averageSpending, copyStream, endOf, lanesOf, lifeOf, movePhase, ownPhases, phasesOf, retireAt, setSectionTotal,
  setSpending, startOf, type Lane, type Phase,
} from "../../timeline";
import { ChildRow, CollegeFundRow, MoveRow, newMove } from "./FamilyRows";
import type { AccountType, ExpenseStream, FireEvent, IncomeStream, Partner, Scenario, SimulateResult } from "../../types";

const COLORS = { pay: "var(--pay)", income: "var(--series-3)", benefit: "var(--benefit)", cost: "var(--series-1)", elsewhere: "var(--series-other)" };

/** A drag of the retirement line stops before the phase that comes after it. */
const latestRetirement = (s: Scenario) =>
  Math.min(s.profile.horizon_age, ...ownPhases(s).filter((p) => p.start_age > s.retirement_age).map((p) => p.start_age - 1));

function PhaseRows({ edit, scale }: { edit: Edit; scale: Scale }) {
  const { s, open, setOpen } = edit;
  const phases = scale.phases;
  const key = (p: Phase) => `phase-${p.index ?? p.kind}`;
  const move = (k: string, age: number) => {
    const phase = phases.find((p) => key(p) === k)!;
    if (phase.index != null) edit.preview(movePhase(s, phase.index, age));
    else edit.preview(retireAt(s, Math.min(Math.max(age, scale.now + 1), latestRetirement(s))));
  };
  const chosen = phases.find((p) => key(p) === open);
  const own = ownPhases(s);
  return (
    <div className="tl-top">
      <Row className="tl-phases" open={chosen != null}
        name={<span className="tl-heading">Phases of Life
          <InfoTip text="Drag a line to change when a phase begins. The line into Retired is your retirement age, and anything set to start or end at retirement moves with it. Press a phase to rename it or change what you spend in it." /></span>}
        amount={<button type="button" className="ghost add" onClick={() => {
          const next = addPhase(s);
          edit.save(next);
          setOpen(`phase-${(next.life_phases ?? []).length - 1}`);
        }}>+ Phase</button>}
        detail={chosen && (
          <div className="detail-parts">
            <div className="detail-part">
              {chosen.index != null
                ? <NameInput value={chosen.name} label="Phase name" autoFocus={chosen.name === "New Phase"} onChange={(name) =>
                    edit.save({ ...s, life_phases: own.map((p, i) => (i === chosen.index ? { ...p, name } : p)) })} />
                : <strong>{chosen.name}</strong>}
              {chosen.start > scale.now && <>
                <span className="detail-word">from age</span>
                <NumberInput className="is-age" lazy value={chosen.start} step={1} min={scale.now + 1} max={scale.horizon} label="Starts at age"
                  onChange={(v) => { move(key(chosen), Math.round(v)); edit.commit(); }} />
              </>}
              <span className="detail-word">living costs</span>
              <NumberInput money lazy value={Math.round(averageSpending(s, chosen.start, chosen.end))} step={1000} min={0}
                label="Living costs a year in this phase"
                onChange={(v) => edit.save(setSpending(s, chosen.start, chosen.end, v))} />
              <span className="detail-word">a year</span>
              {chosen.index != null && <button type="button" className="ghost danger" onClick={() => {
                setOpen(null);
                edit.save({ ...s, life_phases: own.filter((_, i) => i !== chosen.index) });
              }}>Delete</button>}
            </div>
          </div>
        )}>
        <PhaseBar phases={phases.map((p) => ({ ...p, key: key(p) }))} selected={open ?? undefined}
          onSelect={(k) => setOpen(open === k ? null : k)} onMove={move} onDone={edit.commit} />
      </Row>
      <Row className="tl-phase-costs" name={<span className="tl-quiet">Living costs in each<InfoTip text="Average living costs a year in that phase. Typing a new total scales every cost in the phase to match. Health, home, loan and child costs are not included. After a move, prices there are counted." /></span>}>
        {phases.map((p) => (
          <span key={p.start} className="tl-phase-cost" style={{
            left: `${((p.start - scale.now) / (scale.horizon + 1 - scale.now)) * 100}%`,
            width: `${((p.end + 1 - p.start) / (scale.horizon + 1 - scale.now)) * 100}%` }}>
            <NumberInput money lazy value={Math.round(averageSpending(s, p.start, p.end))} step={1000} min={0}
              label={`Living costs a year, ${p.name}`} onChange={(v) => edit.save(setSpending(s, p.start, p.end, v))} />
          </span>
        ))}
      </Row>
    </div>
  );
}

function GroupHead(props: { title: React.ReactNode; total?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="tl-group">
      <div className="tl-name">{props.title}</div>
      <div className="tl-amount">{props.total}</div>
      <div className="tl-group-actions">{props.children}</div>
    </div>
  );
}

/** Your job: the salary, what comes with it, and any new salaries along the way. */
function PayRow({ edit, scale }: { edit: Edit; scale: Scale }) {
  const { s } = edit;
  const inc = s.income;
  const up = (patch: Partial<Scenario["income"]>) => edit.save({ ...s, income: { ...inc, ...patch } });
  const raises = s.events.map((ev, index) => ({ ev, index })).filter(({ ev }) => displayKindOf(ev) === "salary");
  const patchEvent = (index: number, patch: Partial<FireEvent>) =>
    ({ ...s, events: s.events.map((e, i) => (i === index ? { ...e, ...patch } : e)) });
  const nextChange = (age: number) =>
    Math.min(s.retirement_age, scale.horizon + 1, ...raises.map(({ ev }) => eventAge(s, ev)).filter((a) => a > age));
  return (
    <Row open={edit.open === "pay"} name={<RowName id="pay" edit={edit}>Salary</RowName>}
      amount={<NumberInput money value={inc.gross_salary} step={1000} min={0} label="Salary, a year" onChange={(v) => up({ gross_salary: v })} />}
      detail={<>
        <div className="fields">
          <Field label="Yearly Raise" info="Before inflation is taken out, as on a review letter.">
            <PercentInput value={inc.real_growth} step={0.25} onChange={(v) => up({ real_growth: v, growth_mode: "nominal" })} />
          </Field>
          <Field label="Employer Match" info="As a share of salary. Extra pay from a bonus is not matched.">
            <PercentInput value={inc.employer_match_pct} step={0.5} min={0} onChange={(v) => up({ employer_match_pct: v })} />
          </Field>
          <Field label="Bonus" info="A typical year, in today's dollars. It grows with your raises.">
            <NumberInput money value={inc.bonus ?? 0} step={1000} min={0} onChange={(v) => up({ bonus: v })} />
          </Field>
          {(inc.bonus ?? 0) > 0 && <Field label="Bonus Swing" info="How much the bonus varies from year to year. 0 keeps it steady.">
            <PercentInput value={inc.bonus_vol ?? 0} step={5} min={0} onChange={(v) => up({ bonus_vol: v })} />
          </Field>}
        </div>
        {raises.length > 0 && <div className="detail-parts">
          {raises.map(({ ev, index }) => (
            <div className="detail-part" key={index}>
              <NameInput value={ev.name} label="Name" onChange={(name) => edit.save(patchEvent(index, { name }))} />
              <span className="detail-word">to</span>
              <NumberInput money value={ev.overrides?.gross_salary ?? 0} step={5000} min={0} label="New salary"
                onChange={(v) => edit.save(patchEvent(index, { overrides: { ...ev.overrides, gross_salary: v } }))} />
              <span className="detail-word">at age</span>
              <NumberInput className="is-age" lazy value={eventAge(s, ev)} step={1} min={scale.now} max={scale.horizon} label="Age"
                onChange={(v) => edit.save(patchEvent(index, { age: Math.round(v), year: null }))} />
              <span className="detail-word">then up</span>
              <PercentInput value={ev.overrides?.salary_real_growth ?? inc.real_growth} step={0.25}
                onChange={(v) => edit.save(patchEvent(index, { overrides: { ...ev.overrides, salary_real_growth: v } }))} />
              <span className="detail-word">a year</span>
              <button type="button" className="ghost icon" aria-label={`Remove ${ev.name}`} title="Remove"
                onClick={() => edit.save({ ...s, events: s.events.filter((_, i) => i !== index) })}><Icon name="x-lg" size={14} /></button>
            </div>
          ))}
        </div>}
        <div className="detail-actions">
          <button type="button" onClick={() => edit.save({ ...s, events: [...s.events,
            newEventOf("salary", Math.min(scale.now + 5, scale.retire - 1), s)] })}>Add A New Salary</button>
        </div>
      </>}>
      <Bar start={scale.now} end={scale.retire - 1} color={COLORS.pay} title={`Salary: ${fmtMoney(inc.gross_salary)} a year`}
        only="end" onDone={edit.commit}
        onDrag={(_, age) => edit.preview(retireAt(s, Math.min(Math.max(age + 1, scale.now + 1), latestRetirement(s))))}
        selected={edit.open === "pay"} onClick={() => edit.setOpen(edit.open === "pay" ? null : "pay")} />
      {raises.map(({ ev, index }) => (
        <Point key={index} age={eventAge(s, ev)} color={COLORS.pay} label={fmtShort(ev.overrides?.gross_salary ?? 0)} until={nextChange(eventAge(s, ev))}
          title={`${ev.name}: ${fmtMoney(ev.overrides?.gross_salary ?? 0)} a year`}
          onMove={(age) => edit.preview(patchEvent(index, { age, year: null }))} onDone={edit.commit}
          onClick={() => edit.setOpen("pay")} />
      ))}
    </Row>
  );
}

/** Your partner's job. The rest about them is under Partner on Assumptions. */
function PartnerPayRow({ edit, scale }: { edit: Edit; scale: Scale }) {
  const { s } = edit;
  const setTab = useStore((st) => st.setTab);
  const partner = s.partner!;
  const inc = partner.income;
  const { offset, retires } = partnerDates(s)!;
  const up = (patch: Partial<Partner>) => edit.save({ ...s, partner: { ...partner, ...patch } });
  const pay = (patch: Partial<Partner["income"]>) => up({ income: { ...inc, ...patch } });
  const toggle = () => edit.setOpen(edit.open === "partner-pay" ? null : "partner-pay");
  return (
    <Row open={edit.open === "partner-pay"} name={<RowName id="partner-pay" edit={edit}>Partner's Salary</RowName>}
      amount={<NumberInput money value={inc.gross_salary} step={1000} min={0} label="Partner's salary, a year" onChange={(v) => pay({ gross_salary: v })} />}
      detail={<>
        <div className="fields">
          <Field label="Yearly Raise" info="Before inflation is taken out.">
            <PercentInput value={inc.real_growth} step={0.25} onChange={(v) => pay({ real_growth: v, growth_mode: "nominal" })} />
          </Field>
          <Field label="Employer Match"><PercentInput value={inc.employer_match_pct} step={0.5} min={0} onChange={(v) => pay({ employer_match_pct: v })} /></Field>
          <Field label="Bonus"><NumberInput money value={inc.bonus ?? 0} step={1000} min={0} onChange={(v) => pay({ bonus: v })} /></Field>
          <Field label="Stops Work At Their Age">
            <NumberInput className="is-age" lazy value={retires - offset} step={1} min={scale.now + 1 - offset} max={scale.horizon - offset}
              onChange={(v) => up({ retirement_age: Math.round(v) })} />
          </Field>
        </div>
        <div className="detail-actions">
          {partner.retirement_age != null && <button type="button" onClick={() => up({ retirement_age: null })}>Stop When I Do</button>}
          <button type="button" className="ghost" onClick={() => setTab("assumptions", "partner")}>More About Your Partner</button>
        </div>
      </>}>
      <Bar start={scale.now} end={retires - 1} color={COLORS.pay} title={`Partner's salary: ${fmtMoney(inc.gross_salary)} a year`}
        selected={edit.open === "partner-pay"} onClick={toggle} only="end" onDone={edit.commit}
        onDrag={(_, age) => {
          const stops = Math.min(Math.max(age + 1, scale.now + 1), scale.horizon);
          edit.preview({ ...s, partner: { ...partner, retirement_age: stops === scale.retire ? null : stops - offset } });
        }} />
    </Row>
  );
}

/** Social Security for one of you: drag it to claim at another age. */
function BenefitRow({ edit, scale, who, amount }: { edit: Edit; scale: Scale; who: "you" | "partner"; amount: number }) {
  const { s } = edit;
  const setTab = useStore((st) => st.setTab);
  const mine = who === "you";
  const id = `benefit-${who}`;
  const ss = mine ? s.social_security : s.partner!.social_security;
  const offset = mine ? 0 : partnerDates(s)!.offset;
  const withSS = (patch: Partial<Scenario["social_security"]>): Scenario => (mine
    ? { ...s, social_security: { ...ss, ...patch } } : { ...s, partner: { ...s.partner!, social_security: { ...ss, ...patch } } });
  const theirAge = scale.now - offset;
  const claimed = theirAge >= ss.claiming_age;
  const estimated = ss.benefit_mode === "estimated";
  return (
    <Row open={edit.open === id} name={<RowName id={id} edit={edit}>{mine ? "Social Security" : "Partner's Benefit"}</RowName>}
      amount={<span className="tl-fixed" title="Follows from the benefit at 67 and the claiming age">{fmtMoney(amount)}</span>}
      detail={<div className="fields">
        {!estimated && <Field label="Monthly At 67" info="On the ssa.gov statement, at full retirement age.">
          <NumberInput money value={ss.monthly_at_fra} step={100} min={0} onChange={(v) => edit.save(withSS({ monthly_at_fra: v }))} />
        </Field>}
        <Field label={claimed ? "Claimed At Age" : "Claim At Age"} info="From 62 to 70. Waiting raises it for life.">
          <NumberInput className="is-age" lazy value={ss.claiming_age} step={1} min={62} max={70} onChange={(v) => edit.save(withSS({ claiming_age: Math.round(v) }))} />
        </Field>
        <button type="button" className="ghost" onClick={() => (mine ? setTab("cashflow", "social") : setTab("assumptions", "partner"))}>
          {estimated ? "See How It Is Estimated" : "See All Options"}</button>
      </div>}>
      <Bar start={ss.claiming_age + offset} end={scale.horizon} color={COLORS.benefit} title={`Social Security: ${fmtMoney(amount)} a year`}
        selected={edit.open === id} onClick={() => edit.setOpen(edit.open === id ? null : id)} onDone={edit.commit}
        onMove={claimed ? undefined : (age) => edit.preview(withSS({ claiming_age: Math.min(Math.max(age - offset, 62, theirAge), 70) }))} />
    </Row>
  );
}

/** A row set on another tab: shown for the whole picture, with the way there. */
function LinkRow(props: { name: string; amount: number; start: number; end: number; to: () => void; where: string }) {
  return (
    <Row className="is-elsewhere"
      name={<button type="button" className="tl-open" onClick={props.to} title={`Change on ${props.where}`}>
        <span className="tl-text">{props.name}</span><span className="tl-where">{props.where}</span></button>}
      amount={<span className="tl-fixed">{fmtMoney(props.amount)}</span>}>
      <Bar start={props.start} end={props.end} color={COLORS.elsewhere} title={`${props.name}: ${fmtMoney(props.amount)} a year`}
        onClick={props.to} />
    </Row>
  );
}

function IncomeRows({ edit, scale, result, added }: { edit: Edit; scale: Scale; result: SimulateResult | null; added: string | null }) {
  const { s } = edit;
  const streams = s.income_streams ?? [];
  const put = (income_streams: IncomeStream[]) => ({ ...s, income_streams });
  const dates = partnerDates(s);
  const spouse = s.partner?.enabled ? s.partner : null;
  const benefits = benefitsOf(s, result);
  return (
    <>
      {scale.retire > scale.now && <PayRow edit={edit} scale={scale} />}
      {spouse && spouse.income.gross_salary > 0 && dates!.retires > scale.now && (
        <PartnerPayRow edit={edit} scale={scale} />
      )}
      {lanesOf(streams, scale).map((lane) => {
        const first = lane.parts[0];
        const id = `income-${first.index}`;
        const mine = new Set(lane.parts.map((p) => p.index));
        const all = (patch: Partial<IncomeStream>) =>
          edit.save(put(streams.map((x, i) => (mine.has(i) ? { ...x, ...patch } : x))));
        return (
          <StreamRow key={id} id={id} edit={edit} lane={lane} items={streams} color={COLORS.income} put={put} isNew={added === id}
            copy={(x) => ({ ...x })} remove={() => edit.save(put(streams.filter((_, i) => !mine.has(i))))}
            extra={<>
              <Field label="Yearly Raise" info="Before inflation is taken out.">
                <PercentInput value={first.item.real_growth} step={0.25} onChange={(v) => all({ real_growth: v, growth_mode: "nominal" })} />
              </Field>
              <Field label="Yearly Swing" info="How much it varies from year to year. 0 keeps it steady.">
                <PercentInput value={first.item.vol} step={5} min={0} onChange={(v) => all({ vol: v })} />
              </Field>
              <Switch label="You Work For It" checked={first.item.ss_covered ?? false} onChange={(v) => all({ ss_covered: v })}
                info="On for part-time work or your own business: it pays payroll tax, counts toward Social Security and lets you fund retirement accounts. Off for rent and pensions." />
            </>} />
        );
      })}
      <BenefitRow edit={edit} scale={scale} who="you" amount={benefits.own} />
      {spouse && benefits.partner > 0 && <BenefitRow edit={edit} scale={scale} who="partner" amount={benefits.partner} />}
    </>
  );
}

/** Up to this many living costs are listed one by one from the start. */
const OPEN_COSTS = 6;

function CostGroup({ edit, scale, group, sections, added, onAdd }: {
  edit: Edit; scale: Scale; group: ExpenseGroup; sections: number; added: string | null; onAdd: () => void;
}) {
  const { s } = edit;
  const put = (expense_streams: ExpenseStream[]) => ({ ...s, expense_streams });
  const at = (s.expense_sections ?? []).findIndex((x) => x.id === group.id);
  const patchSection = (patch: Partial<Scenario["expense_sections"][number]>) =>
    edit.save({ ...s, expense_sections: s.expense_sections.map((x) => (x.id === group.id ? { ...x, ...patch } : x)) });
  const lanes = lanesIn(s, group, scale);
  const total = expenseTotalAt(group.streams, scale.now);
  const editing = edit.open === `section-${group.id}`;
  // Many costs that never change are a wall of equal bars. The totals say more, and open on a click.
  const crowded = lanesOf(s.expense_streams, scale).length > OPEN_COSTS;
  const [folded, setFolded] = useFold(`${s.name}/${group.id}`, group.streams.length > 0 && (group.collapsed || crowded));
  const collapsed = group.manual && folded && !group.streams.some((e) => edit.open === `cost-${e.id}`);
  const moveLane = (i: number, dir: -1 | 1) => {
    const order = [...lanes];
    [order[i], order[i + dir]] = [order[i + dir], order[i]];
    const mine = new Set(group.streams.map((e) => e.id));
    const sorted = order.flatMap((lane) => lane.parts.map((p) => s.expense_streams[p.index]));
    edit.save(put(s.expense_streams.map((e) => (mine.has(e.id) ? sorted.shift()! : e))));
  };
  const head = (
    <button type="button" className="tl-open" aria-expanded={!collapsed} disabled={!group.manual}
      title={collapsed ? "Show" : "Hide"} onClick={() => { if (!collapsed) edit.setOpen(null); setFolded(!collapsed); }}>
      <span className="chev"><Icon name="chevron-right" size={12} /></span><span className="tl-text">{group.name}</span>
    </button>
  );
  const amount = total > 0
    ? <NumberInput money lazy value={Math.round(total)} step={1000} min={0} label={`${group.name}, total a year now`}
        onChange={(v) => edit.save(setSectionTotal(s, group.id, total, v))} />
    : <span className="tl-fixed">{fmtMoney(0)}</span>;
  return (
    <div className="tl-section">
      {collapsed ? (
        <Row className="tl-folded" name={head} amount={amount}>
          {lanes.length > 0 && <Bar start={Math.min(...group.streams.map((e) => startOf(e, scale)))} end={Math.max(...group.streams.map((e) => endOf(e, scale)))}
            color={COLORS.cost} soft={group.streams.every((e) => !e.essential)} title={`${group.name}: ${lanes.length} costs`} onClick={() => setFolded(false)} />}
        </Row>
      ) : <GroupHead title={head} total={amount}>
        <button type="button" className="ghost add" onClick={onAdd}>+ Cost</button>
        {group.manual && <button type="button" className="ghost icon" aria-label={`Edit ${group.name}`} title="Rename, move or remove" aria-expanded={editing}
          onClick={() => edit.setOpen(editing ? null : `section-${group.id}`)}><Icon name="three-dots" /></button>}
      </GroupHead>}
      {editing && (
        <div className="tl-detail">
          <div className="detail-part">
            <NameInput value={group.name} label="Section name" autoFocus onChange={(name) => patchSection({ name })} />
            <button type="button" disabled={at === 0} onClick={() => edit.save(moveExpenseSection(s, group.id!, -1))}>Move Up</button>
            <button type="button" disabled={at === sections - 1} onClick={() => edit.save(moveExpenseSection(s, group.id!, 1))}>Move Down</button>
            {sections > 1 && <button type="button" className="ghost danger" title="Its costs stay in the plan"
              onClick={() => { edit.setOpen(null); edit.save(removeExpenseSection(s, group.id!)); }}>Remove Section</button>}
          </div>
        </div>
      )}
      {!collapsed && lanes.map((lane, i) => {
        const first = lane.parts[0].item;
        const id = `cost-${first.id}`;
        const mine = new Set(lane.parts.map((p) => p.index));
        const all = (patch: Partial<ExpenseStream>) =>
          edit.save(put(s.expense_streams.map((e, k) => (mine.has(k) ? { ...e, ...patch } : e))));
        return (
          <StreamRow key={id} id={id} edit={edit} lane={lane} items={s.expense_streams} color={COLORS.cost} soft={!first.essential}
            put={put} copy={copyStream(s.expense_streams)} isNew={added === id}
            remove={() => edit.save(put(s.expense_streams.filter((_, k) => !mine.has(k))))}
            extra={<>
              {sections > 1 && <Field label="Section">
                <select value={group.id ?? ""} onChange={(e) => all({ section_id: e.target.value })}>
                  {(s.expense_sections ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </Field>}
              <Switch label="Essential" checked={first.essential} onChange={(essential) => all({ essential })}
                info="Essential costs are never cut. Flexible ones can be trimmed after a bad market, as set under Retirement Spending." />
              <span className="pair">
                <button type="button" className="ghost icon" disabled={i === 0} aria-label="Move up" title="Move up" onClick={() => moveLane(i, -1)}><Icon name="arrow-up" /></button>
                <button type="button" className="ghost icon" disabled={i === lanes.length - 1} aria-label="Move down" title="Move down" onClick={() => moveLane(i, 1)}><Icon name="arrow-down" /></button>
              </span>
            </>} />
        );
      })}
    </div>
  );
}

/** The rows of one section. Each part keeps its place in the plan's full list. */
function lanesIn(s: Scenario, group: ExpenseGroup, scale: Scale): Lane<ExpenseStream>[] {
  const place = new Map(s.expense_streams.map((e, i) => [e, i]));
  return lanesOf(group.streams, scale).map((lane) => ({
    ...lane, parts: lane.parts.map(({ item }) => ({ item, index: place.get(item)! })),
  }));
}

/** Health, home and loan costs, which have their own tabs. */
function ElsewhereRows({ edit, scale }: { edit: Edit; scale: Scale }) {
  const { s } = edit;
  const setTab = useStore((st) => st.setTab);
  const to = (tab: Tab, view?: string) => () => setTab(tab, view);
  const home = s.housing ? housingDerived(s.housing, scale.now, scale.horizon) : null;
  const running = home?.expenses ?? [];
  const loans = (s.liabilities ?? []).filter((l) => l.balance > 0);
  const care = s.ltc?.enabled ? s.ltc : null;
  const medical = lanesOf(s.medical_streams ?? [], scale);
  const names = [...medical.map((lane) => lane.name), ...(care ? ["Long-Term Care"] : []), ...(running.length || (home?.mortgage.loanToday ?? 0) > 0 ? ["Home"] : []),
    ...loans.map((l) => l.name)];
  const [folded, setFolded] = useFold(`${s.name}/elsewhere`, names.length > 1);
  if (!names.length) return null;
  const paidOff = (l: Scenario["liabilities"][number]) => {
    let age = Math.max(l.start_age ?? scale.now, scale.now);
    for (let owed = l.balance; owed > 0.5 && age <= scale.horizon; age++) owed = owed * (1 + l.interest_rate) - l.annual_payment;
    return age - 1;
  };
  return (
    <div className="tl-section">
      <GroupHead title={
        <button type="button" className="tl-open" aria-expanded={!folded} title={folded ? "Show" : "Hide"} onClick={() => setFolded(!folded)}>
          <span className="chev"><Icon name="chevron-right" size={12} /></span><span className="tl-text">Set On Other Tabs</span>
        </button>}>
        {folded && <span className="tl-names">{names.join(", ")}</span>}
      </GroupHead>
      {!folded && <>
      {medical.map((lane) => {
        const items = lane.parts.map((p) => p.item);
        return <LinkRow key={lane.name} name={lane.name} where="Healthcare" amount={items[0].annual} to={to("healthcare")}
          start={startOf(items[0], scale)} end={endOf(items[items.length - 1], scale)} />;
      })}
      {care && <LinkRow name="Long-Term Care" where="Healthcare" amount={care.annual_cost} to={to("healthcare")}
        start={care.onset_age} end={care.onset_age + care.duration_years - 1} />}
      {running.length > 0 && <LinkRow name="Home Running Costs" where="Housing" amount={running.reduce((a, e) => a + e.annualToday, 0)}
        start={running[0].startAge} end={running[0].endAge} to={to("housing", "home")} />}
      {home && home.mortgage.loanToday > 0 && <LinkRow name="Mortgage" where="Housing" amount={home.mortgage.annualPaymentToday}
        start={home.mortgage.startAge} end={Math.min(home.mortgage.payoffAge, s.housing!.sale_age ?? Infinity, scale.horizon)} to={to("housing", "home")} />}
      {loans.map((l, i) => <LinkRow key={`${l.name}-${i}`} name={l.name} where="Accounts" amount={l.annual_payment} to={to("accounts", "balances")}
        start={Math.max(l.start_age ?? scale.now, scale.now)} end={paidOff(l)} />)}
      </>}
    </div>
  );
}

const ADDABLE: { kind: DisplayKind; label: string }[] = [
  { kind: "expense", label: "One-Time Cost" }, { kind: "recurring", label: "Repeating Cost" }, { kind: "income", label: "One-Time Income" },
];

function EventRow({ edit, scale, ev, index, isNew }: { edit: Edit; scale: Scale; ev: FireEvent; index: number; isNew: boolean }) {
  const { s } = edit;
  const id = `event-${index}`;
  const kind = displayKindOf(ev);
  const { color, label } = KIND_META[kind];
  const age = eventAge(s, ev);
  const patched = (patch: Partial<FireEvent>) => ({ ...s, events: s.events.map((e, i) => (i === index ? { ...e, ...patch } : e)) });
  const up = (patch: Partial<FireEvent>) => edit.save(patched(patch));
  const flows = kind === "expense" || kind === "recurring" || kind === "income";
  const income = kind === "income";
  const toggle = () => edit.setOpen(edit.open === id ? null : id);
  return (
    <Row open={edit.open === id} name={<RowName id={id} edit={edit}>{ev.name || label}</RowName>}
      amount={flows
        ? <NumberInput money value={Math.abs(ev.amount)} step={kind === "recurring" ? 1000 : 5000} min={0} label={`${ev.name}, amount`}
            onChange={(v) => up({ amount: income ? -Math.abs(v) : Math.abs(v) })} />
        : <span className="tl-fixed">{label}</span>}
      detail={<>
        <div className="detail-name">
          <Field label="Name"><NameInput value={ev.name} autoFocus={isNew} onChange={(name) => up({ name })} /></Field>
          <Field label={kind === "recurring" ? "First At Age" : "At Age"}>
            <NumberInput className="is-age" lazy value={age} step={1} min={scale.now} max={scale.horizon} onChange={(v) => up({ age: Math.round(v), year: null })} />
          </Field>
          {kind === "recurring" && <>
            <Field label="Every">
              <NumberInput value={ev.interval_years ?? 3} step={1} min={1} suffix="years" onChange={(v) => up({ interval_years: Math.max(1, Math.round(v)) })} />
            </Field>
            <Field label="Last At Age">
              <NumberInput className="is-age" lazy value={ev.end_age ?? scale.horizon} step={1} min={age} max={scale.horizon} onChange={(v) => up({ end_age: Math.round(v) })} />
            </Field>
          </>}
          {flows && <Field label={income ? "Paid Into" : "Paid From"} info={income ? undefined
            : "Your Withdrawal Order uses whichever account comes next. Retirement accounts are offered once the event is late enough to avoid a penalty."}>
            <select value={ev.account ?? ""} onChange={(e) => up({ account: (e.target.value || null) as AccountType | null })}>
              <option value="">{income ? "Brokerage (Default)" : "Withdrawal Order"}</option>
              <option value="cash">Cash</option>
              <option value="taxable">Brokerage</option>
              <option value="roth_ira">{income ? "Roth IRA" : "Roth"}</option>
              {/* a value already chosen is never hidden, even when it now costs a penalty */}
              {!income && (age >= PENALTY_FREE_AGE || ev.account === "trad_401k") &&
                <option value="trad_401k">Traditional{age < PENALTY_FREE_AGE ? " (early, with penalty)" : ""}</option>}
              {!income && (age >= HSA_PENALTY_FREE_AGE || ev.account === "hsa") &&
                <option value="hsa">HSA{age < HSA_PENALTY_FREE_AGE ? " (before 65, with penalty)" : ""}</option>}
            </select>
          </Field>}
          {kind === "crash" && <>
            <Field label="Stock Return"><PercentInput value={ev.stock_return ?? -0.35} step={5} onChange={(v) => up({ stock_return: v })} /></Field>
            <Field label="Bond Return"><PercentInput value={ev.bond_return ?? 0} step={1} onChange={(v) => up({ bond_return: v })} /></Field>
          </>}
          {kind === "allocation" && <Field label="Stocks" info="The rest goes to bonds.">
            <PercentInput value={ev.overrides?.allocation?.stocks ?? s.allocation.stocks} step={5} min={0} max={100}
              onChange={(v) => up({ overrides: { allocation: { stocks: v, bonds: Math.max(0, 1 - v), cash: 0 } } })} />
          </Field>}
        </div>
        <div className="detail-actions">
          <button type="button" className="ghost danger" onClick={() => { edit.setOpen(null); edit.save({ ...s, events: s.events.filter((_, i) => i !== index) }); }}>Delete</button>
        </div>
      </>}>
      {occurrences(s, ev).map((when, i) => (
        <Point key={i} age={when} color={color} faint={i > 0} title={ev.name || label}
          onMove={(to) => edit.preview(patched({ age: Math.max(to, scale.now), year: null }))} onDone={edit.commit} onClick={toggle} />
      ))}
    </Row>
  );
}

export default function TimelineView({ scenario }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const setTab = useStore((st) => st.setTab);
  const { plan: s, preview, commit } = useDraft(scenario);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // Benefits estimated from pay are known only with a result, so keep the last one while it updates.
  const [lastResult, setLastResult] = useState(result);
  if (result && result !== lastResult) setLastResult(result);
  const known = result ?? lastResult;

  const life = lifeOf(s);
  const scale: Scale = {
    ...life, phases: phasesOf(s),
    label: (age) => String(axisMode === "age" ? age : s.profile.birth_year + age),
  };
  const edit: Edit = { s, save: setScenario, preview, commit, open, setOpen: (key) => { setAdded(null); setOpen(key); } };
  const shape = useMemo(() => moneyByYear(s, benefitsOf(s, known)), [s, known]);
  const show = (id: string) => { setAdded(id); setOpen(id); };

  const addIncome = () => {
    const at = (s.income_streams ?? []).length;
    setScenario({ ...s, income_streams: [...(s.income_streams ?? []),
      { name: at ? `Income ${at + 1}` : "Other Income", annual: 10_000, real_growth: s.inflation.mean, growth_mode: "nominal", vol: 0 }] });
    show(`income-${at}`);
  };
  const addCost = (section: string | null) => {
    const names = new Set(s.expense_streams.map((e) => e.name));
    let name = "New Cost";
    for (let n = 2; names.has(name); n++) name = `New Cost ${n}`;
    const stream = { ...newExpenseStream(section, s.expense_streams), name, annual: 1_000 };
    setScenario({ ...s, expense_streams: [...s.expense_streams, stream] });
    show(`cost-${stream.id}`);
  };
  const children = s.children ?? [];
  const groups = expenseGroups(s);
  const sections = (s.expense_sections ?? []).length;
  const home = s.housing ? housingDerived(s.housing, life.now, life.horizon) : null;
  const events = s.events.map((ev, index) => ({ ev, index })).filter(({ ev }) => displayKindOf(ev) !== "salary");

  return (
    <Timeline scale={scale} onEscape={() => edit.setOpen(null)}>
      <div className="tl-sticky">
        <PhaseRows edit={edit} scale={scale} />
        <Row className="tl-axis" name={null}><Axis /></Row>
        <Row className="tl-shape-row" name={
          <span className="tl-key">
            <span className="is-in">Money In</span><span className="is-out">Money Out
            <InfoTip text="Each year of the plan in today's dollars, before tax. It moves as you drag. Where money out is higher, savings make up the difference." /></span>
          </span>}>
          <MoneyShape income={shape.income} spending={shape.spending} money={fmtShort} />
        </Row>
      </div>

      <GroupHead title={<span className="tl-heading">Income</span>}>
        <button type="button" className="ghost add" onClick={addIncome}>+ Income</button>
      </GroupHead>
      <IncomeRows edit={edit} scale={scale} result={known} added={added} />

      <GroupHead title={<span className="tl-heading">Living Costs<InfoTip text="Everyday costs in today's dollars. Drag a bar to change its ages; press a name for everything else. Solid bars are essential, lighter ones are flexible. Health costs, a home and loans have their own tabs." /></span>}>
        <button type="button" className="ghost add" onClick={() => {
          const section = newExpenseSection(s.expense_sections ?? []);
          setScenario({ ...s, expense_sections: [...(s.expense_sections ?? []), section] });
          show(`section-${section.id}`);
        }}>+ Section</button>
        {groups.length === 0 && <button type="button" className="ghost add" onClick={() => addCost(null)}>+ Cost</button>}
      </GroupHead>
      {groups.map((group) => (
        <CostGroup key={group.id ?? "none"} edit={edit} scale={scale} group={group} sections={sections} added={added}
          onAdd={() => addCost(group.id)} />
      ))}
      <ElsewhereRows edit={edit} scale={scale} />
      <GroupHead title={<span className="tl-heading">Children<InfoTip text="What a child adds to the budget. It ends by itself when they are grown. The child tax credit and other tax savings are included. Drag a child who is not born yet." /></span>}>
        <button type="button" className="ghost add" onClick={() => {
          setScenario({ ...s, children: [...children, newChild(s)] });
          show(`child-${children.length}`);
        }}>+ Child</button>
      </GroupHead>
      {children.map((_, i) => <ChildRow key={i} edit={edit} scale={scale} index={i} isNew={added === `child-${i}`} />)}
      <CollegeFundRow edit={edit} scale={scale} result={known} />

      <GroupHead title={<span className="tl-heading">Life Events<InfoTip text={A.events} /></span>}>
        {ADDABLE.map(({ kind, label }) => (
          <button key={kind} type="button" className="ghost add" onClick={() => {
            setScenario({ ...s, events: [...s.events, newEventOf(kind, Math.min(life.now + 5, life.horizon), s)] });
            show(`event-${s.events.length}`);
          }}>+ {label}</button>
        ))}
        <button type="button" className="ghost add" onClick={() => {
          const at = (s.relocations ?? []).length;
          setScenario({ ...s, relocations: [...(s.relocations ?? []), newMove(s)] });
          show(`move-${at}`);
        }}>+ Move</button>
      </GroupHead>
      {(home?.events ?? []).map((e) => (
        <Row key={e.name} className="is-elsewhere"
          name={<button type="button" className="tl-open" onClick={() => setTab("housing", "home")} title="Change on Housing">
            <span className="tl-text">{e.name}</span><span className="tl-where">Housing</span></button>}>
          <Point age={e.age} color={COLORS.elsewhere} title={e.name} />
        </Row>
      ))}
      {(s.relocations ?? []).map((_, i) => <MoveRow key={i} edit={edit} scale={scale} index={i} isNew={added === `move-${i}`} />)}
      {events.map(({ ev, index }) => (
        <EventRow key={index} edit={edit} scale={scale} ev={ev} index={index} isNew={added === `event-${index}`} />
      ))}
    </Timeline>
  );
}
