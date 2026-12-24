// The whole of life on one scale: phases on top, then money in, money out and one-time
// events, each a row whose ages are dragged and whose amount is typed.

import Icon from "../../components/Icon";
import React, { useMemo, useState } from "react";
import { A } from "../../assumptions";
import { Axis, Bar, PhaseBar, Point, Row, Timeline, type Scale } from "../../components/Timeline";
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
import AddMenu from "./AddMenu";
import { ChildRow, CollegeFundRow, MoveRow, newMove } from "./FamilyRows";
import MoneyChart from "./MoneyChart";
import type { AccountType, ExpenseStream, FireEvent, IncomeStream, Partner, Scenario, SimulateResult } from "../../types";

const COLORS = { pay: "var(--pay)", income: "var(--pay)", benefit: "var(--benefit)", cost: "var(--series-1)", elsewhere: "var(--series-other)" };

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
  const costs = (p: Phase) => (
    <NumberInput money lazy value={Math.round(averageSpending(s, p.start, p.end))} step={1000} min={0}
      label={`Living costs a year, ${p.name}`} onChange={(v) => edit.save(setSpending(s, p.start, p.end, v))} />
  );
  return (
    <Row className="tl-phases" covers open={chosen != null}
      name={<span className="tl-heading">Phases of life
        <InfoTip text="Each phase shows its living costs a year. Type a new total and every cost in the phase scales to match. Health, home, loan and child costs are not included. Drag the line between two phases, or press its age, to move it. The line into Retired is your retirement age, and anything set to start or end at retirement moves with it." /></span>}
      amount={<AddMenu to="phases" items={[{ label: "Phase", add: () => {
        const next = addPhase(s);
        edit.save(next);
        setOpen(`phase-${(next.life_phases ?? []).length - 1}`);
      } }]} />}
      detail={chosen && (
        <div className="detail-part">
          {chosen.index != null
            ? <NameInput value={chosen.name} label="Phase name" autoFocus={chosen.name === "New phase"} onChange={(name) =>
                edit.save({ ...s, life_phases: own.map((p, i) => (i === chosen.index ? { ...p, name } : p)) })} />
            : <strong>{chosen.name}</strong>}
          {chosen.start > scale.now && <>
            <span className="detail-word">from age</span>
            <NumberInput className="is-age" lazy value={chosen.start} step={1} min={scale.now + 1} max={scale.horizon} label="Starts at age"
              onChange={(v) => { move(key(chosen), Math.round(v)); edit.commit(); }} />
          </>}
          <span className="detail-word">living on</span>
          {costs(chosen)}
          <span className="detail-word">a year</span>
          {chosen.index != null && <button type="button" className="ghost danger is-last" onClick={() => {
            setOpen(null);
            edit.save({ ...s, life_phases: own.filter((_, i) => i !== chosen.index) });
          }}>Delete</button>}
        </div>
      )}>
      <PhaseBar phases={phases.map((p) => ({ ...p, key: key(p), body: <span className="tl-phase-cost">{costs(p)}</span> }))} selected={open ?? undefined}
        onSelect={(k) => setOpen(open === k ? null : k)} onMove={move} onDone={edit.commit} />
    </Row>
  );
}

function GroupHead(props: { title: React.ReactNode; amount?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="tl-group">
      <div className="tl-name">{props.title}</div>
      <div className="tl-amount">{props.amount}</div>
      <div className="tl-group-actions">{props.children}</div>
    </div>
  );
}

/** A new salary on top of the ones already planned. */
const addSalary = (s: Scenario, scale: Scale): Scenario => ({ ...s, events: [...s.events,
  newEventOf("salary", Math.max(Math.min(scale.now + 5, scale.retire - 1), scale.now), s)] });

/** Your job: the salary, what comes with it, and any new salaries along the way. */
function PayRow({ edit, scale }: { edit: Edit; scale: Scale }) {
  const { s } = edit;
  const inc = s.income;
  const up = (patch: Partial<Scenario["income"]>) => edit.save({ ...s, income: { ...inc, ...patch } });
  const raises = s.events.map((ev, index) => ({ ev, index })).filter(({ ev }) => displayKindOf(ev) === "salary");
  const patchEvent = (index: number, patch: Partial<FireEvent>) =>
    ({ ...s, events: s.events.map((e, i) => (i === index ? { ...e, ...patch } : e)) });
  // One bar for each salary, up to the next one or retirement.
  const stops = Math.min(scale.retire, scale.horizon + 1);
  const later = raises.map(({ ev, index }) => ({ ev, index, start: eventAge(s, ev) }))
    .filter(({ start }) => start > scale.now && start < stops).sort((a, b) => a.start - b.start);
  const salaries = [{ ev: null, index: -1, start: scale.now }, ...later]
    .map((part, i, all) => ({ ...part, end: (all[i + 1]?.start ?? stops) - 1, before: all[i - 1]?.start ?? scale.now }));
  const toggle = () => edit.setOpen(edit.open === "pay" ? null : "pay");
  return (
    <Row open={edit.open === "pay"} name={<RowName id="pay" edit={edit}>Salary</RowName>}
      amount={<NumberInput money value={inc.gross_salary} step={1000} min={0} label="Salary, a year" onChange={(v) => up({ gross_salary: v })} />}
      detail={<>
        <div className="fields">
          <Field label="Yearly raise" info="Before inflation is taken out, as on a review letter.">
            <PercentInput value={inc.real_growth} step={0.25} onChange={(v) => up({ real_growth: v, growth_mode: "nominal" })} />
          </Field>
          <Field label="Employer match" info="As a share of salary. Extra pay from a bonus is not matched.">
            <PercentInput value={inc.employer_match_pct} step={0.5} min={0} onChange={(v) => up({ employer_match_pct: v })} />
          </Field>
          <Field label="Bonus" info="A typical year, in today's dollars. It grows with your raises.">
            <NumberInput money value={inc.bonus ?? 0} step={1000} min={0} onChange={(v) => up({ bonus: v })} />
          </Field>
          {(inc.bonus ?? 0) > 0 && <Field label="Bonus swing" info="How much the bonus varies from year to year. 0 keeps it steady.">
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
          <button type="button" onClick={() => edit.save(addSalary(s, scale))}>Add a new salary</button>
        </div>
      </>}>
      {salaries.map(({ ev, index, start, end, before }, i) => {
        const amount = ev?.overrides?.gross_salary ?? inc.gross_salary;
        const many = salaries.length > 1;
        const last = i === salaries.length - 1;
        return (
          <Bar key={index} start={start} end={end} color={COLORS.pay} title={`${ev?.name ?? "Salary"}: ${fmtMoney(amount)} a year`}
            label={many ? fmtShort(amount) : undefined}
            amount={many ? { value: amount, step: ev ? 5000 : 1000, label: `Salary, a year from ${start}`,
              onChange: (v) => (ev ? edit.save(patchEvent(index, { overrides: { ...ev.overrides, gross_salary: v } })) : up({ gross_salary: v })) } : undefined}
            joined={{ start: i > 0, end: !last }} only={ev ? last ? undefined : "start" : "end"} onDone={edit.commit}
            onDrag={ev || last ? (edge, age) => edit.preview(edge === "start"
              ? patchEvent(index, { age: Math.min(Math.max(age, before + 1), end), year: null })
              : retireAt(s, Math.min(Math.max(age + 1, start + 1), latestRetirement(s)))) : undefined}
            selected={edit.open === "pay"} onClick={toggle} />
        );
      })}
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
    <Row open={edit.open === "partner-pay"} name={<RowName id="partner-pay" edit={edit}>Partner's salary</RowName>}
      amount={<NumberInput money value={inc.gross_salary} step={1000} min={0} label="Partner's salary, a year" onChange={(v) => pay({ gross_salary: v })} />}
      detail={<>
        <div className="fields">
          <Field label="Yearly raise" info="Before inflation is taken out.">
            <PercentInput value={inc.real_growth} step={0.25} onChange={(v) => pay({ real_growth: v, growth_mode: "nominal" })} />
          </Field>
          <Field label="Employer match"><PercentInput value={inc.employer_match_pct} step={0.5} min={0} onChange={(v) => pay({ employer_match_pct: v })} /></Field>
          <Field label="Bonus"><NumberInput money value={inc.bonus ?? 0} step={1000} min={0} onChange={(v) => pay({ bonus: v })} /></Field>
          <Field label="Stops work at their age">
            <NumberInput className="is-age" lazy value={retires - offset} step={1} min={scale.now + 1 - offset} max={scale.horizon - offset}
              onChange={(v) => up({ retirement_age: Math.round(v) })} />
          </Field>
        </div>
        <div className="detail-actions">
          {partner.retirement_age != null && <button type="button" onClick={() => up({ retirement_age: null })}>Stop when I do</button>}
          <button type="button" className="ghost" onClick={() => setTab("assumptions", "partner")}>More about your partner</button>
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
    <Row open={edit.open === id} name={<RowName id={id} edit={edit}>{mine ? "Social Security" : "Partner's benefit"}</RowName>}
      amount={<span className="tl-fixed" title="Follows from the benefit at 67 and the claiming age">{fmtMoney(amount)}</span>}
      detail={<div className="fields">
        {!estimated && <Field label="Monthly at 67" info="On the ssa.gov statement, at full retirement age.">
          <NumberInput money value={ss.monthly_at_fra} step={100} min={0} onChange={(v) => edit.save(withSS({ monthly_at_fra: v }))} />
        </Field>}
        <Field label={claimed ? "Claimed at age" : "Claim at age"} info="From 62 to 70. Waiting raises it for life.">
          <NumberInput className="is-age" lazy value={ss.claiming_age} step={1} min={62} max={70} onChange={(v) => edit.save(withSS({ claiming_age: Math.round(v) }))} />
        </Field>
        <button type="button" className="ghost" onClick={() => (mine ? setTab("cashflow", "social") : setTab("assumptions", "partner"))}>
          {estimated ? "See how it is estimated" : "See all options"}</button>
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
              <Field label="Yearly raise" info="Before inflation is taken out.">
                <PercentInput value={first.item.real_growth} step={0.25} onChange={(v) => all({ real_growth: v, growth_mode: "nominal" })} />
              </Field>
              <Field label="Yearly swing" info="How much it varies from year to year. 0 keeps it steady.">
                <PercentInput value={first.item.vol} step={5} min={0} onChange={(v) => all({ vol: v })} />
              </Field>
              <Switch label="You work for it" checked={first.item.ss_covered ?? false} onChange={(v) => all({ ss_covered: v })}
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
      ) : <GroupHead title={head} amount={amount}>
        <button type="button" className="ghost add" onClick={onAdd}><Icon name="plus" size={14} />Cost</button>
        {group.manual && <button type="button" className="ghost icon" aria-label={`Edit ${group.name}`} title="Rename, move or remove" aria-expanded={editing}
          onClick={() => edit.setOpen(editing ? null : `section-${group.id}`)}><Icon name="three-dots" /></button>}
      </GroupHead>}
      {editing && (
        <div className="tl-detail">
          <div className="detail-part">
            <NameInput value={group.name} label="Section name" autoFocus onChange={(name) => patchSection({ name })} />
            <button type="button" disabled={at === 0} onClick={() => edit.save(moveExpenseSection(s, group.id!, -1))}>Move up</button>
            <button type="button" disabled={at === sections - 1} onClick={() => edit.save(moveExpenseSection(s, group.id!, 1))}>Move down</button>
            {sections > 1 && <button type="button" className="ghost danger" title="Its costs stay in the plan"
              onClick={() => { edit.setOpen(null); edit.save(removeExpenseSection(s, group.id!)); }}>Remove section</button>}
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
                info="Essential costs are never cut. Flexible ones can be trimmed after a bad market, as set under Retirement spending." />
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
  const care = s.ltc?.enabled ? s.ltc : null;
  const paidOff = (l: Scenario["liabilities"][number]) => {
    let age = Math.max(l.start_age ?? scale.now, scale.now);
    for (let owed = l.balance; owed > 0.5 && age <= scale.horizon; age++) owed = owed * (1 + l.interest_rate) - l.annual_payment;
    return age - 1;
  };
  const rows: (Omit<React.ComponentProps<typeof LinkRow>, "to"> & { to: () => void })[] = [
    ...lanesOf(s.medical_streams ?? [], scale).map((lane) => {
      const items = lane.parts.map((p) => p.item);
      return { name: lane.name, where: "Healthcare", amount: items[0].annual, to: to("healthcare"),
        start: startOf(items[0], scale), end: endOf(items[items.length - 1], scale) };
    }),
    ...(care ? [{ name: "Long-term care", where: "Healthcare", amount: care.annual_cost, to: to("healthcare"),
      start: care.onset_age, end: care.onset_age + care.duration_years - 1 }] : []),
    ...(running.length ? [{ name: "Home running costs", where: "Housing", amount: running.reduce((a, e) => a + e.annualToday, 0),
      to: to("housing", "home"), start: running[0].startAge, end: running[0].endAge }] : []),
    ...(home && home.mortgage.loanToday > 0 ? [{ name: "Mortgage", where: "Housing", amount: home.mortgage.annualPaymentToday,
      to: to("housing", "home"), start: home.mortgage.startAge,
      end: Math.min(home.mortgage.payoffAge, s.housing!.sale_age ?? Infinity, scale.horizon) }] : []),
    ...(s.liabilities ?? []).filter((l) => l.balance > 0).map((l) => ({ name: l.name, where: "Accounts", amount: l.annual_payment,
      to: to("accounts", "balances"), start: Math.max(l.start_age ?? scale.now, scale.now), end: paidOff(l) })),
  ];
  const [folded, setFolded] = useFold(`${s.name}/elsewhere`, rows.length > 1);
  if (!rows.length) return null;
  const head = (
    <button type="button" className="tl-open" aria-expanded={!folded} title={folded ? "Show" : "Hide"} onClick={() => setFolded(!folded)}>
      <span className="chev"><Icon name="chevron-right" size={12} /></span><span className="tl-text">Health, home and loans</span>
    </button>
  );
  const today = rows.reduce((sum, r) => sum + (r.start <= scale.now && scale.now <= r.end ? r.amount : 0), 0);
  const total = <span className="tl-fixed">{fmtMoney(today)}</span>;
  return (
    <div className="tl-section">
      {folded
        ? <Row className="tl-folded" name={head} amount={total}>
            <span className="tl-names"><span>{[...new Set(rows.map((r) => r.name))].join(" · ")}</span></span>
          </Row>
        : <GroupHead title={head} amount={total} />}
      {!folded && rows.map((r, i) => <LinkRow key={`${r.name}-${i}`} {...r} />)}
    </div>
  );
}

const ADDABLE: { kind: DisplayKind; label: string }[] = [
  { kind: "expense", label: "One-time cost" }, { kind: "recurring", label: "Repeating cost" }, { kind: "income", label: "One-time income" },
];

function EventRow({ edit, scale, ev, index, isNew }: { edit: Edit; scale: Scale; ev: FireEvent; index: number; isNew: boolean }) {
  const { s } = edit;
  const id = `event-${index}`;
  const kind = displayKindOf(ev);
  const { label } = KIND_META[kind];
  const color = kind === "income" ? COLORS.income : kind === "expense" || kind === "recurring" ? COLORS.cost : KIND_META[kind].color;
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
          <Field label={kind === "recurring" ? "First at age" : "At age"}>
            <NumberInput className="is-age" lazy value={age} step={1} min={scale.now} max={scale.horizon} onChange={(v) => up({ age: Math.round(v), year: null })} />
          </Field>
          {kind === "recurring" && <>
            <Field label="Every">
              <NumberInput value={ev.interval_years ?? 3} step={1} min={1} suffix="years" onChange={(v) => up({ interval_years: Math.max(1, Math.round(v)) })} />
            </Field>
            <Field label="Last at age">
              <NumberInput className="is-age" lazy value={ev.end_age ?? scale.horizon} step={1} min={age} max={scale.horizon} onChange={(v) => up({ end_age: Math.round(v) })} />
            </Field>
          </>}
          {flows && <Field label={income ? "Paid into" : "Paid from"} info={income ? undefined
            : "Your Withdrawal Order uses whichever account comes next. Retirement accounts are offered once the event is late enough to avoid a penalty."}>
            <select value={ev.account ?? ""} onChange={(e) => up({ account: (e.target.value || null) as AccountType | null })}>
              <option value="">{income ? "Brokerage (default)" : "Withdrawal order"}</option>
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
            <Field label="Stock return"><PercentInput value={ev.stock_return ?? -0.35} step={5} onChange={(v) => up({ stock_return: v })} /></Field>
            <Field label="Bond return"><PercentInput value={ev.bond_return ?? 0} step={1} onChange={(v) => up({ bond_return: v })} /></Field>
          </>}
          {kind === "allocation" && <Field label="Stocks" info="The rest goes to bonds.">
            <PercentInput value={ev.overrides?.allocation?.stocks ?? s.allocation.stocks} step={5} min={0} max={100}
              onChange={(v) => up({ overrides: { allocation: { stocks: v, bonds: Math.max(0, 1 - v), cash: 0 } } })} />
          </Field>}
          <button type="button" className="ghost danger is-last" onClick={() => { edit.setOpen(null); edit.save({ ...s, events: s.events.filter((_, i) => i !== index) }); }}>Delete</button>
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
      { name: at ? `Income ${at + 1}` : "Other income", annual: 10_000, real_growth: s.inflation.mean, growth_mode: "nominal", vol: 0 }] });
    show(`income-${at}`);
  };
  const addCost = (section: string | null) => {
    const names = new Set(s.expense_streams.map((e) => e.name));
    let name = "New cost";
    for (let n = 2; names.has(name); n++) name = `New cost ${n}`;
    const stream = { ...newExpenseStream(section, s.expense_streams), name, annual: 1_000 };
    setScenario({ ...s, expense_streams: [...s.expense_streams, stream] });
    show(`cost-${stream.id}`);
  };
  const children = s.children ?? [];
  const groups = expenseGroups(s);
  const sections = (s.expense_sections ?? []).length;
  const home = s.housing ? housingDerived(s.housing, life.now, life.horizon) : null;
  const events = s.events.map((ev, index) => ({ ev, index })).filter(({ ev }) => displayKindOf(ev) !== "salary");

  const addSection = () => {
    const section = newExpenseSection(s.expense_sections ?? []);
    setScenario({ ...s, expense_sections: [...(s.expense_sections ?? []), section] });
    show(`section-${section.id}`);
  };
  const addEvent = (kind: DisplayKind) => {
    setScenario({ ...s, events: [...s.events, newEventOf(kind, Math.min(life.now + 5, life.horizon), s)] });
    show(`event-${s.events.length}`);
  };
  const addChild = () => {
    setScenario({ ...s, children: [...children, newChild(s)] });
    show(`child-${children.length}`);
  };
  const addMove = () => {
    const moves = s.relocations ?? [];
    setScenario({ ...s, relocations: [...moves, newMove(s)] });
    show(`move-${moves.length}`);
  };

  return (
    <Timeline scale={scale} wholeLines onEscape={() => edit.setOpen(null)}>
      <MoneyChart income={shape.income} spending={shape.spending} result={known} updating={!result} startYear={s.sim.start_year} />
      <div className="tl-sticky">
        <PhaseRows edit={edit} scale={scale} />
        <Row className="tl-axis" covers name={null}><Axis beside={scale.phases.slice(1).map((p) => p.start)} /></Row>
      </div>

      <GroupHead title={<span className="tl-heading">Income</span>} amount={<AddMenu to="income" items={[
        { label: "Yearly income", add: addIncome },
        ...(life.retire > life.now + 1 ? [{ label: "New salary", add: () => { setScenario(addSalary(s, scale)); edit.setOpen("pay"); } }] : []),
      ]} />} />
      <IncomeRows edit={edit} scale={scale} result={known} added={added} />

      <GroupHead title={<span className="tl-heading">Living costs<InfoTip text="Everyday costs in today's dollars. Drag a bar to change its ages, or press a name for everything else. Solid bars are essential, lighter ones are flexible." /></span>}
        amount={<AddMenu to="living costs" items={[
          { label: "Cost", add: () => addCost(groups[0]?.id ?? null) }, { label: "Section", add: addSection },
        ]} />} />
      {groups.map((group) => (
        <CostGroup key={group.id ?? "none"} edit={edit} scale={scale} group={group} sections={sections} added={added}
          onAdd={() => addCost(group.id)} />
      ))}
      <ElsewhereRows edit={edit} scale={scale} />

      <GroupHead title={<span className="tl-heading">Life events<InfoTip text={A.events} /></span>}
        amount={<AddMenu to="life events" items={[
          ...ADDABLE.map(({ kind, label }) => ({ label, add: () => addEvent(kind) })),
          { label: "Child", add: addChild }, { label: "Move", add: addMove },
        ]} />} />
      {children.map((_, i) => <ChildRow key={i} edit={edit} scale={scale} index={i} isNew={added === `child-${i}`} />)}
      <CollegeFundRow edit={edit} scale={scale} result={known} />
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
