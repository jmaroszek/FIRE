// Small pieces the Housing views share.

import React, { useState } from "react";
import Icon from "../../components/Icon";
import { useFold } from "../../components/useFold";

/** Settings that rarely change, folded behind a line that says what they are now. */
export function More({ id, now, children }: { id: string; now: string; children: React.ReactNode }) {
  const [folded, fold] = useFold(`housing:${id}`, true);
  return (
    <>
      <button type="button" className="row home-more" aria-expanded={!folded} onClick={() => fold(!folded)}>
        <span className="row-words">Details<span className="row-sub">{now}</span></span>
        <span className="chev"><Icon name="chevron-right" size={12} /></span>
      </button>
      {!folded && children}
    </>
  );
}

/** Amounts and their share of a total, as one thin bar and a list. */
export function Parts({ items }: { items: { name: string; note?: string; value: number; text: string; tone: string }[] }) {
  const shown = items.filter((i) => i.value > 0);
  return (
    <>
      <div className="parts-bar" aria-hidden="true">
        {shown.map((i) => <span key={i.name} className={`tone-${i.tone}`} style={{ flexGrow: i.value }} />)}
      </div>
      <dl className="parts">
        {shown.map((i) => (
          <div key={i.name} className={`tone-${i.tone}`}>
            <dt>{i.name}{i.note && <span>{i.note}</span>}</dt><dd>{i.text}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** What was typed into a what-if, kept while the app is open. It never touches the plan. */
const kept = new Map<string, unknown>();
export function useKept<T>(key: string): [T | undefined, (value: T | undefined) => void] {
  const [, redraw] = useState(0);
  return [kept.get(key) as T | undefined, (value) => { kept.set(key, value); redraw((n) => n + 1); }];
}
