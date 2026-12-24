// A row for something paid every year between two ages: drag its bar, type its amount, or
// press its name for the rest.

import Icon from "./Icon";
import React from "react";
import { fmtShort } from "../format";
import { dragPart, endOf, lifeOf, moveTo, setPartEdge, splitAge, splitItem, startOf, type Lane, type Ranged } from "../timeline";
import type { Scenario } from "../types";
import { AgePoint, Bar, Row } from "./Timeline";
import { Field, NameInput, NumberInput, fmtMoney } from "./ui";

/** Anything with a name and a yearly amount between two ages. */
type Stream = Ranged & { name: string; annual: number };

/** A plan being edited on a timeline, and which of its rows is open. */
export interface Edit {
  s: Scenario;
  /** Save a change at once. */
  save: (next: Scenario) => void;
  preview: (next: Scenario) => void;
  commit: () => void;
  open: string | null;
  setOpen: (key: string | null) => void;
}

/** A row's name. Pressing it opens the details below. */
export function RowName({ id, edit, children }: { id: string; edit: Edit; children: React.ReactNode }) {
  const open = edit.open === id;
  return (
    <button type="button" className="tl-open" aria-expanded={open} onClick={() => edit.setOpen(open ? null : id)}>
      <span className="chev"><Icon name="chevron-right" size={12} /></span><span className="tl-text">{children}</span>
    </button>
  );
}

/** One row of living costs or income: a bar for each amount, side by side. */
export function StreamRow<T extends Stream>(props: {
  id: string; edit: Edit; lane: Lane<T>; items: T[]; color: string; soft?: boolean; isNew?: boolean; step?: number;
  put: (items: T[]) => Scenario; copy: (item: T) => T; extra: React.ReactNode; remove: () => void;
}) {
  const { edit, lane, items, put } = props;
  const life = lifeOf(edit.s);
  const parts = lane.parts;
  const change = (index: number, patch: Partial<T>) =>
    edit.save(put(items.map((item, i) => (i === index ? { ...item, ...patch } : item))));
  const many = parts.length > 1;
  // The column shows what is paid now, or first. The other amounts are typed on their bars.
  const current = parts.find((p) => endOf(p.item, life) >= life.now) ?? parts[0];
  const cut = many ? null : splitAge(parts[0].item, life);
  const longest = parts.reduce((a, b) =>
    (endOf(b.item, life) - startOf(b.item, life) > endOf(a.item, life) - startOf(a.item, life) ? b : a));
  const splitAt = cut ?? splitAge(longest.item, life);
  const setEdge = (part: number, edge: "start" | "end", to: Ranged) =>
    edit.save(put(setPartEdge(items, lane, part, edge, to, life)));
  return (
    <Row open={edit.open === props.id}
      name={<RowName id={props.id} edit={edit}>{lane.name}</RowName>}
      amount={<NumberInput money value={current.item.annual} step={props.step ?? 500} min={0}
        label={many ? `${lane.name}, a year from ${startOf(current.item, life)}` : `${lane.name}, a year`}
        onChange={(v) => change(current.index, { annual: v } as Partial<T>)} />}
      detail={
        <>
          <div className="detail-parts">
            {parts.map(({ item, index }, k) => (
              <div className="detail-part" key={index}>
                <NumberInput money value={item.annual} step={props.step ?? 500} min={0} label="Amount a year"
                  onChange={(v) => change(index, { annual: v } as Partial<T>)} />
                <span className="detail-word">a year, from</span>
                <AgePoint edge="start" range={item} life={life} onChange={(to) => setEdge(k, "start", to)} />
                <span className="detail-word">to</span>
                <AgePoint edge="end" range={item} life={life} onChange={(to) => setEdge(k, "end", to)} />
                {many && <button type="button" className="ghost icon" aria-label="Remove this amount" title="Remove this amount"
                  onClick={() => edit.save(put(items.filter((_, i) => i !== index)))}><Icon name="x-lg" size={14} /></button>}
                {splitAt != null && k === parts.length - 1 && (
                  <button type="button" className="link-action" onClick={() => edit.save(put(splitItem(items, longest.index, splitAt, life, props.copy)))}>
                    Change the amount {splitAt === life.retire ? "at retirement" : "partway"}
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="detail-name" onKeyDown={(e) => {
            // a new row is named first, and Enter goes on to its amount
            if (e.key !== "Enter" || !props.isNew || !(e.target as HTMLElement).matches(".name-input")) return;
            e.currentTarget.closest(".tl-item")?.querySelector<HTMLInputElement>(".tl-amount input")?.focus();
          }}>
            <Field label="Name">
              <NameInput value={lane.name} autoFocus={props.isNew} onChange={(name) => {
                const mine = new Set(parts.map((p) => p.index));
                edit.save(put(items.map((item, i) => (mine.has(i) ? { ...item, name } : item))));
              }} />
            </Field>
            {props.extra}
            <button type="button" className="ghost danger is-last" onClick={() => { edit.setOpen(null); props.remove(); }}>Delete</button>
          </div>
        </>
      }>
      {parts.map(({ item, index }, k) => (
        <Bar key={index} start={startOf(item, life)} end={endOf(item, life)} color={props.color} soft={props.soft}
          title={`${lane.name}: ${fmtMoney(item.annual)} a year`} label={many ? fmtShort(item.annual) : undefined}
          amount={many ? { value: item.annual, step: props.step ?? 500, label: `${lane.name}, a year from ${startOf(item, life)}`,
            onChange: (v) => change(index, { annual: v } as Partial<T>) } : undefined}
          selected={edit.open === props.id}
          joined={{ start: k > 0 && endOf(parts[k - 1].item, life) + 1 === startOf(item, life),
            end: k < parts.length - 1 && endOf(item, life) + 1 === startOf(parts[k + 1].item, life) }}
          onDrag={(edge, age) => edit.preview(put(dragPart(items, lane, k, edge, age, life)))}
          onMove={!many && endOf(item, life) - startOf(item, life) < life.horizon - life.now
            ? (age) => edit.preview(put(items.map((x, i) => (i === index ? moveTo(x, age, life) : x)))) : undefined}
          onDone={edit.commit}
          onClick={() => edit.setOpen(edit.open === props.id ? null : props.id)} />
      ))}
    </Row>
  );
}
