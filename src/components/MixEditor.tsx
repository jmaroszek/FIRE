import React, { useRef, useState } from "react";
import { PercentInput } from "./ui";
import "../styles/accounts.css";

export interface Mix { stocks: number; bonds: number; cash: number }

const CLASSES: { key: keyof Mix; label: string }[] = [
  { key: "stocks", label: "Stocks" }, { key: "bonds", label: "Bonds" }, { key: "cash", label: "Cash" },
];

/** What gives way, first to last, when one share changes. */
const YIELDS: Record<keyof Mix, [keyof Mix, keyof Mix]> = {
  stocks: ["bonds", "cash"], bonds: ["stocks", "cash"], cash: ["bonds", "stocks"],
};

const round = (v: number) => Math.round(v * 10000) / 10000;

/** Set one share. The others make room, so a mix always adds up to 100%. */
export function setShare(mix: Mix, key: keyof Mix, value: number): Mix {
  const share = Math.min(Math.max(value, 0), 1);
  const [first, second] = YIELDS[key];
  const kept = Math.min(mix[second], 1 - share);
  return { ...mix, [key]: round(share), [second]: round(kept), [first]: round(1 - share - kept) };
}

export const mixLabel = (mix: Mix): string =>
  [mix.stocks, mix.bonds, ...(mix.cash > 0 ? [mix.cash] : [])].map((v) => Math.round(v * 100)).join("/");

/** A mix as one bar whose dividers are dragged, with the exact shares below. A divider also
 *  moves with the arrow keys. */
export function MixEditor({ mix, onChange }: { mix: Mix; onChange: (mix: Mix) => void }) {
  const [draft, setDraft] = useState<Mix | null>(null);
  const latest = useRef<Mix | null>(null);
  const shown = draft ?? mix;
  const drag = (edge: "stocks" | "cash") => ({
    onPointerDown: (e: React.PointerEvent) => e.currentTarget.setPointerCapture(e.pointerId),
    onPointerMove: (e: React.PointerEvent) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = e.currentTarget.parentElement!.getBoundingClientRect();
      const at = Math.round(((e.clientX - box.left) / box.width) * 20) / 20;
      latest.current = setShare(mix, edge, edge === "stocks" ? at : 1 - at);
      setDraft(latest.current);
    },
    role: "slider", tabIndex: 0, "aria-label": `${edge === "stocks" ? "Stocks" : "Cash"} share`,
    "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(shown[edge] * 100),
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.key === "ArrowRight" ? 0.05 : e.key === "ArrowLeft" ? -0.05 : 0;
      if (!step) return;
      e.preventDefault();
      onChange(setShare(mix, edge, mix[edge] + (edge === "stocks" ? step : -step)));
    },
    onPointerUp: () => {
      if (latest.current) onChange(latest.current);
      latest.current = null;
      setDraft(null);
    },
  });
  return (
    <div className="mix">
      <div className="mix-bar">
        {CLASSES.map(({ key }) => shown[key] > 0 && (
          <span key={key} className={`is-${key}`} style={{ width: `${shown[key] * 100}%` }} />
        ))}
        <span className="mix-grip" style={{ left: `${shown.stocks * 100}%` }} {...drag("stocks")} />
        {shown.cash > 0 && <span className="mix-grip" style={{ left: `${(1 - shown.cash) * 100}%` }} {...drag("cash")} />}
      </div>
      <div className="mix-shares">
        {CLASSES.map(({ key, label }) => (
          <label key={key}><i className={`is-${key}`} />{label}
            <PercentInput value={shown[key]} step={5} min={0} max={100} onChange={(v) => onChange(setShare(mix, key, v))} />
          </label>
        ))}
      </div>
    </div>
  );
}
