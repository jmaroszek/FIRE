import { fmtChance } from "../../format";
import type { Lever } from "./explore";

/** One row for each input: how far the success rate falls or rises when it alone changes. */
export default function Levers({ levers, base }: { levers: Lever[]; base: number }) {
  const values = [base, ...levers.flatMap((l) => [l.worse.success, l.better.success])];
  // at least twenty points wide, so that small effects look small
  const [least, most] = [Math.min(...values), Math.max(...values)];
  const spare = Math.max(0, 0.2 - (most - least)) / 2;
  const hi = Math.min(1, most + spare), lo = Math.max(0, Math.min(least - spare, hi - 0.2));
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const group = (yours: boolean) => levers.filter((l) => l.yours === yours);
  const bar = (v: number, kind: string) => (
    <span className={`fr-bar ${kind}`} style={{ left: `${Math.min(at(v), at(base))}%`, width: `${Math.abs(at(v) - at(base))}%` }} />
  );
  return (
    <div className="fr-levers">
      {levers.length > 0 && <p className="fr-lever is-scale" aria-hidden="true">
        <span className="fr-track"><b style={{ left: `${at(base)}%` }}>Your plan, {fmtChance(base)}</b></span>
      </p>}
      {([[true, "Up to you"], [false, "Up to the markets"]] as const).map(([yours, title]) => group(yours).length > 0 && (
        <section key={title}>
          <h4>{title}</h4>
          {group(yours).map((l) => (
            <div key={l.name} className="fr-lever">
              <span className="fr-lever-name">{l.name}</span>
              <span className="fr-end is-worse"><small>{l.worse.change}</small> <b>{fmtChance(l.worse.success)}</b></span>
              <span className="fr-track" aria-hidden="true">
                {l.worse.success < base && bar(l.worse.success, "is-worse")}
                {l.better.success > base && bar(l.better.success, "is-better")}
                <i className="fr-base" style={{ left: `${at(base)}%` }} />
              </span>
              <span className="fr-end"><b>{fmtChance(l.better.success)}</b> <small>{l.better.change}</small></span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
