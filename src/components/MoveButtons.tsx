import Icon from "./Icon";

/** The list with one item moved up or down a place. */
export function moved<T>(items: T[], i: number, dir: -1 | 1): T[] {
  const next = [...items];
  if (next[i + dir] !== undefined) [next[i], next[i + dir]] = [next[i + dir], next[i]];
  return next;
}

export function MoveButtons({ at, count, onMove }: { at: number; count: number; onMove: (dir: -1 | 1) => void }) {
  return (
    <span className="pair">
      <button type="button" className="ghost icon" disabled={at === 0} aria-label="Move up" title="Move up" onClick={() => onMove(-1)}><Icon name="arrow-up" /></button>
      <button type="button" className="ghost icon" disabled={at === count - 1} aria-label="Move down" title="Move down" onClick={() => onMove(1)}><Icon name="arrow-down" /></button>
    </span>
  );
}
