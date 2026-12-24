import { useEffect, useRef, useState } from "react";
import Icon from "../../components/Icon";

/** One Add button for everything that can go in a group. A single choice is made at once. */
export default function AddMenu({ to, items }: { to: string; items: { label: string; add: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const many = items.length > 1;
  return (
    <span className="overflow" ref={box} onKeyDown={(e) => {
      if (e.key !== "Escape" || !open) return;
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    }}>
      <button type="button" className="ghost add" aria-label={`Add to ${to}`} aria-expanded={many ? open : undefined}
        onClick={() => (many ? setOpen(!open) : items[0].add())}><Icon name="plus" size={14} />Add</button>
      {open && (
        <span className="overflow-menu">
          {items.map((item) => (
            <button key={item.label} type="button" className="ghost" onClick={() => { setOpen(false); item.add(); }}>{item.label}</button>
          ))}
        </span>
      )}
    </span>
  );
}
