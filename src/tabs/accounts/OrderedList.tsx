import React, { useEffect, useRef, useState } from "react";

/** The list with one item taken out and put back at another place. */
export function movedTo<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(Math.min(Math.max(to, 0), items.length - 1), 0, item);
  return next;
}

/** A numbered list whose order matters. A row is dragged by its grip, or moved with the
 *  arrow keys while the grip has focus. */
export function OrderedList<T>({ items, name, onChange, children }: {
  items: T[]; name: (item: T) => string; onChange: (items: T[]) => void;
  children: (item: T, i: number) => React.ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; y: number; dy: number; boxes: { top: number; height: number }[] } | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  useEffect(() => {
    if (focus === null) return;
    list.current?.querySelectorAll<HTMLElement>(".order-grip")[focus]?.focus();
    setFocus(null);
  }, [focus]);

  const start = (e: React.PointerEvent, from: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const boxes = [...list.current!.children].map((row) => row.getBoundingClientRect()).map(({ top, height }) => ({ top, height }));
    setDrag({ from, to: from, y: e.clientY, dy: 0, boxes });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const { boxes, from } = drag;
    const dy = Math.min(Math.max(e.clientY - drag.y, boxes[0].top - boxes[from].top),
      boxes[boxes.length - 1].top + boxes[boxes.length - 1].height - boxes[from].top - boxes[from].height);
    const top = boxes[from].top + dy, bottom = top + boxes[from].height;
    // it takes the place of every row whose middle it has passed
    let to = from;
    boxes.forEach((b, i) => {
      const middle = b.top + b.height / 2;
      if (i < from && top < middle) to = Math.min(to, i);
      if (i > from && bottom > middle) to = Math.max(to, i);
    });
    setDrag({ ...drag, dy, to });
  };
  const drop = () => {
    if (drag && drag.to !== drag.from) onChange(movedTo(items, drag.from, drag.to));
    setDrag(null);
  };
  /** How far a row steps aside for the one being dragged. */
  const aside = (i: number): number => {
    if (!drag || i === drag.from) return drag?.dy ?? 0;
    const room = drag.boxes[drag.from].height;
    return i > drag.from && i <= drag.to ? -room : i < drag.from && i >= drag.to ? room : 0;
  };

  return (
    <ol className={`order${drag ? " is-sorting" : ""}`} ref={list}>
      {items.map((item, i) => (
        <li key={i} className={drag?.from === i ? "is-dragged" : undefined} style={drag ? { transform: `translateY(${aside(i)}px)` } : undefined}>
          <button type="button" className="order-grip" title="Drag to change the order"
            aria-label={`Move ${name(item)}, ${i + 1} of ${items.length}. Use the up and down arrow keys.`}
            onPointerDown={(e) => start(e, i)} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)}
            onKeyDown={(e) => {
              const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
              if (to === i) return;
              e.preventDefault();
              if (to < 0 || to >= items.length) return;
              onChange(movedTo(items, i, to));
              setFocus(to);
            }}>
            <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
              {[3, 8, 13].flatMap((y) => [2, 8].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.25" fill="currentColor" />))}
            </svg>
          </button>
          <span className="order-place">{i + 1}</span>
          {children(item, i)}
        </li>
      ))}
    </ol>
  );
}
