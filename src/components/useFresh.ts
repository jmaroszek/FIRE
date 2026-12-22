import { useEffect, useRef } from "react";

/** A slow answer that belongs to one exact question. Asks for it when the one in the store is
 *  for another question, and gives null until it lands. `wanted` null means it is not needed. */
export function useFresh<T>(wanted: string | null, computed: string | null, value: T | null, run: () => unknown): T | null {
  const ask = useRef(run);
  ask.current = run;
  useEffect(() => { if (wanted != null && computed !== wanted) void ask.current(); }, [wanted, computed]);
  return wanted != null && computed === wanted ? value : null;
}
