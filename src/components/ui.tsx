import Icon from "./Icon";
import React, { useState } from "react";
import { useStore, type Tab } from "../store";
import { fmtAbout, fmtInput, fmtMoney, fmtPct, parseInput, stepInput } from "../format";

// Re-exported so existing `import { fmtMoney, fmtPct } from "../components/ui"`
// call sites keep working; the implementations live in ../format.
export { fmtAbout, fmtMoney, fmtPct };

export function Section(props: {
  title: string; info?: string; children: React.ReactNode; actions?: React.ReactNode;
  wide?: boolean; className?: string;
}) {
  return (
    <section className={["card", props.wide ? "wide" : "", props.className ?? ""].join(" ").trim()}>
      <div className="card-head">
        <h3>
          {props.title}
          {props.info && <InfoTip text={props.info} />}
        </h3>
        {props.actions}
      </div>
      {props.children}
    </section>
  );
}

/** A card whose body collapses behind its title — for "set once a year" inputs
 * that shouldn't dominate the Plan tab. Native <details> (free keyboard + a11y),
 * collapsed by default. Actions in the header don't toggle the panel. */
export function Collapsible(props: {
  title: string; info?: string; children: React.ReactNode;
  actions?: React.ReactNode; defaultOpen?: boolean;
}) {
  return (
    <details className="card collapsible" open={props.defaultOpen ?? false}>
      <summary>
        <h3>
          {props.title}
          {props.info && <InfoTip text={props.info} />}
        </h3>
        {props.actions && (
          <span className="collapsible-actions" onClick={(e) => e.stopPropagation()}>
            {props.actions}
          </span>
        )}
        <span className="chev"><Icon name="chevron-right" size={12} /></span>
      </summary>
      <div className="collapsible-body">{props.children}</div>
    </details>
  );
}

/** The top of a tab: its name, then the views it is split into, one shown at a time. The
 * choice is kept while the app is open, and `setTab(tab, view)` can open one directly. */
export function PageHead<V extends string>(props: {
  title: string; views?: { id: V; label: string }[]; view?: V; children?: React.ReactNode;
}) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const views = props.views ?? [];
  return (
    <header className="page-head">
      <h1>{props.title}</h1>
      {views.length > 1 && (
        <nav className="views" aria-label={`${props.title} views`}>
          {views.map((v) => (
            <button key={v.id} className="view-link" aria-current={v.id === props.view ? "page" : undefined}
              onClick={() => setTab(tab, v.id)}>{v.label}</button>
          ))}
        </nav>
      )}
      {props.children && <div className="page-extra">{props.children}</div>}
    </header>
  );
}

/** Which of a tab's views is open: the last one chosen, or the first when that is gone. */
export function useView<V extends string>(tab: Tab, views: { id: V; label: string }[]): V {
  const chosen = useStore((s) => s.views[tab]);
  return views.find((v) => v.id === chosen)?.id ?? views[0].id;
}

export function InfoTip({ text }: { text: string }) {
  // fixed positioning escapes any scrollable card, so tooltips never create
  // or require scrollbars
  const [pos, setPos] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const ref = React.useRef<HTMLSpanElement>(null);
  const show = () => {
    const r = ref.current!.getBoundingClientRect();
    const above = r.bottom > window.innerHeight - 190;
    setPos({
      x: Math.max(8, Math.min(r.left - 20, window.innerWidth - 320)),
      y: above ? r.top - 8 : r.bottom + 8,
      above,
    });
  };
  const hide = () => setPos(null);
  return (
    <span
      ref={ref}
      className="infotip"
      role="note"
      aria-label={text}
      tabIndex={0}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => { if (e.key === "Escape" && pos) { e.stopPropagation(); hide(); } }}
      onMouseEnter={show}
      onMouseLeave={hide}
      onClick={(e) => {
        // works on touch screens, and keeps a tap inside a <label> or <summary>
        // from also focusing the input or folding the card
        e.preventDefault();
        e.stopPropagation();
        show();
      }}
    >
      <Icon name="info-circle" size={13} />
      {pos && (
        <span
          className="infotip-body"
          style={{
            left: pos.x,
            top: pos.above ? undefined : pos.y,
            bottom: pos.above ? window.innerHeight - pos.y : undefined,
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function Field(props: { label: string; info?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">
        {props.label}
        {props.info && <InfoTip text={props.info} />}
      </span>
      {props.children}
    </label>
  );
}

/** Numeric input that tolerates intermediate editing states. Shows thousands
 *  separators while idle and the bare number while you type. The up and down arrow
 *  keys, and the buttons that appear on the box, move it by `step`, kept within `min`
 *  and `max`. */
export function NumberInput(props: {
  value: number; onChange: (v: number) => void;
  step?: number; min?: number; max?: number; suffix?: string;
  /** An amount of money: shows a dollar sign. */
  money?: boolean;
  /** For a year or a seed: a number that is not an amount. */
  ungrouped?: boolean;
  /** Use the change when the field is left, for a value that rescales other things. */
  lazy?: boolean;
  label?: string; className?: string; autoFocus?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const editing = text !== null;
  // Dropping the thousands separators on focus loses the browser's selection, and
  // the next digits would land after the old number instead of replacing it.
  React.useLayoutEffect(() => { if (editing) input.current?.select(); }, [editing]);
  const nudge = (direction: 1 | -1) => {
    const v = stepInput(props.value, direction, props);
    if (editing) setText(String(v));
    if (v !== props.value) props.onChange(v);
  };
  const leave = () => {
    const typed = props.lazy && text !== null ? parseInput(text) : null;
    const v = typed === null ? null : Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, typed));
    if (v !== null && v !== props.value) props.onChange(v);
    setText(null);
  };
  return (
    <span className={["numwrap", props.className ?? ""].join(" ").trim()}>
      {props.money && <span className="prefix">$</span>}
      <input
        ref={input}
        type="text"
        inputMode="decimal"
        className="num"
        aria-label={props.label}
        autoFocus={props.autoFocus}
        value={text ?? (props.ungrouped ? String(props.value) : fmtInput(props.value))}
        onFocus={() => setText(String(props.value))}
        onChange={(e) => {
          setText(e.target.value);
          const v = parseInput(e.target.value);
          if (v !== null && !props.lazy) props.onChange(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          nudge(e.key === "ArrowUp" ? 1 : -1);
        }}
        onBlur={leave}
      />
      {props.suffix && <span className="suffix">{props.suffix}</span>}
      <span className="nudge" aria-hidden="true">
        {/* pointer only: the arrow keys do the same, and a press must not blur the field */}
        <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => { e.preventDefault(); nudge(1); }}><Icon name="caret-up-fill" size={8} /></button>
        <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => { e.preventDefault(); nudge(-1); }}><Icon name="caret-down-fill" size={8} /></button>
      </span>
    </span>
  );
}

/** A name that is saved when the field is left, so half a word never reaches the plan. */
export function NameInput(props: { value: string; onChange: (v: string) => void; label?: string; autoFocus?: boolean; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input className={["name-input", props.className ?? ""].join(" ").trim()} aria-label={props.label} autoFocus={props.autoFocus}
      value={text ?? props.value}
      onFocus={(e) => { if (props.autoFocus) e.currentTarget.select(); }}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={() => {
        if (text !== null && text.trim() && text !== props.value) props.onChange(text.trim());
        setText(null);
      }} />
  );
}

/** An on/off setting: the switch, then what it does. */
export function Switch(props: { label: string; checked: boolean; onChange: (v: boolean) => void; info?: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span>{props.label}</span>
      {props.info && <InfoTip text={props.info} />}
    </label>
  );
}

/** A row of headline numbers, without boxes. */
export function Figures({ items }: { items: { label: string; value: React.ReactNode; sub?: React.ReactNode; info?: string }[] }) {
  return (
    <dl className="figures">
      {items.map((f) => (
        <div key={f.label}>
          <dt>{f.label}{f.info && <InfoTip text={f.info} />}</dt>
          <dd>{f.value}</dd>
          {f.sub && <dd className="figure-sub">{f.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Shown where a chart or number will appear. */
export function Working({ children = "Working it out…" }: { children?: React.ReactNode }) {
  return <div className="tile-loading" role="status"><span className="spinner" />{children}</div>;
}

/** Percent input: displays 5 for 0.05 */
export function PercentInput(props: {
  value: number; onChange: (v: number) => void; step?: number;
  /** Limits in percent, as typed. */
  min?: number; max?: number; label?: string;
}) {
  return (
    <NumberInput
      value={Math.round(props.value * 10000) / 100}
      step={props.step ?? 0.5}
      min={props.min}
      max={props.max}
      suffix="%"
      label={props.label}
      onChange={(v) => props.onChange(v / 100)}
    />
  );
}

export function ProgressBar({ fraction }: { fraction: number }) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return (
    <div className="progress">
      <div className="progress-rail"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
      <span className="progress-text">{fmtPct(fraction)}</span>
    </div>
  );
}

/** A list of settings: a quiet name, then a card with a line for each. */
export function Group(props: {
  title?: string; info?: string; actions?: React.ReactNode; /** One quiet line under the card. */ note?: React.ReactNode;
  children: React.ReactNode; className?: string;
}) {
  return (
    <section className={["group", props.className ?? ""].join(" ").trim()}>
      {(props.title || props.actions) && (
        <div className="group-head">
          <h3>{props.title}{props.info && <InfoTip text={props.info} />}</h3>
          {props.actions}
        </div>
      )}
      <div className="rows">{props.children}</div>
      {props.note && <p className="group-note">{props.note}</p>}
    </section>
  );
}

/** One line of a Group: what it is at the left, its control or value at the right. */
export function Row(props: { label: React.ReactNode; info?: string; sub?: React.ReactNode; children?: React.ReactNode; /** Pressing anywhere on the line works its one switch or field. */ press?: boolean }) {
  const Line = props.press ? "label" : "div";
  return (
    <Line className="row">
      <span className="row-words">
        {props.label}{props.info && <InfoTip text={props.info} />}
        {props.sub && <span className="row-sub">{props.sub}</span>}
      </span>
      <span className="row-end">{props.children}</span>
    </Line>
  );
}

/** Pick one of a few, all in view. */
export function Choice<V extends string>(props: {
  value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; label: string;
}) {
  return (
    <span className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" className={o.value === props.value ? "seg-on" : ""}
          aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>{o.label}</button>
      ))}
    </span>
  );
}
