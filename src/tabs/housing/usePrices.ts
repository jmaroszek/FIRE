import { useEffect } from "react";
import { useStore } from "../../store";
import type { Scenario } from "../../types";

const seen = new Map<string, number[]>();

/** The price level the plan projects. The one from the last run stands in while a new one is
 *  worked out: a change to the home does not move prices. */
export function usePrices(s: Scenario): number[] | undefined {
  const key = `${s.name}:${s.inflation.mean}`;
  const fresh = useStore((st) => st.result?.inflation_fan?.p50);
  useEffect(() => { if (fresh) seen.set(key, fresh); }, [key, fresh]);
  return fresh ?? seen.get(key);
}
