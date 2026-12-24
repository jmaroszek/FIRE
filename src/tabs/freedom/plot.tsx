// What the two draggable Freedom charts share. They are drawn as plain SVG in the page's own
// colors, because the point being dragged is a control and not only a mark.
import { useEffect, useRef, useState } from "react";

/** The width a chart has to fill, kept up to date as the window changes. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

export interface Frame { left: number; right: number; top: number; bottom: number }

/** Values to pixels along one side of the frame, and back. */
export function scaleOf(domain: [number, number], range: [number, number]) {
  const rate = (range[1] - range[0]) / (domain[1] - domain[0] || 1);
  return { to: (v: number) => range[0] + (v - domain[0]) * rate, from: (px: number) => domain[0] + (px - range[0]) / rate };
}

/** A smooth line through every point that never overshoots one (monotone cubic). */
export function smooth(points: [number, number][]): string {
  if (points.length < 2) return "";
  const n = points.length;
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return points.slice(1).reduce((path, [x, y], i) => {
    const [px, py] = points[i];
    const third = (x - px) / 3;
    return `${path}C${px + third},${py + tangent[i] * third} ${x - third},${y - tangent[i + 1] * third} ${x},${y}`;
  }, `M${points[0][0]},${points[0][1]}`);
}

/** Whole ages to label along the bottom, as close together as their labels allow. */
export function ageTicks(from: number, to: number, width: number): number[] {
  const step = [1, 2, 5, 10].find((s) => ((to - from) / s) * 46 <= width) ?? 10;
  const out: number[] = [];
  for (let age = Math.ceil(from / step) * step; age <= to; age += step) out.push(age);
  return out;
}

/** Pointer handling for a chart whose whole area can be pressed or dragged. Positions are in
 *  the chart's own pixels. `over` follows a mouse that is only passing. */
export function useDrag(on: { move: (x: number, y: number) => void; drop: () => void; over?: (x: number | null) => void }) {
  const held = useRef(false);
  const at = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const release = () => { if (held.current) { held.current = false; on.drop(); } };
  return {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0) return;
      held.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      on.over?.(null);
      on.move(...at(e));
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      if (held.current) on.move(...at(e));
      else if (e.pointerType === "mouse") on.over?.(at(e)[0]);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: () => on.over?.(null),
  };
}
