import Icon from "../../components/Icon";
import { Section } from "../../components/ui";
import type { Foundation } from "../../stage";
import type { Tab } from "../../store";

/** Where each one is put right. */
const FIX: Record<Foundation["id"], { tab: Tab; view: string; label: string }> = {
  emergency: { tab: "accounts", view: "balances", label: "Balances" },
  tight: { tab: "accounts", view: "saving", label: "Saving" },
  match: { tab: "accounts", view: "saving", label: "Saving" },
  debt: { tab: "accounts", view: "balances", label: "Balances" },
};

/** What to put right before a retirement date matters, then what already is. */
export function Basics({ items, onOpen }: { items: Foundation[]; onOpen: (tab: Tab, view: string) => void }) {
  const todo = items.filter((b) => !b.ok);
  const done = items.filter((b) => b.ok);
  return (
    <Section title={todo.length ? "Get the basics right first" : "The basics are in place"}>
      <ul className="basic-list">
        {todo.map((b) => (
          <li key={b.id}>
            <span className="basic-title">
              <strong>{b.title}</strong>
              <button type="button" className="link-action" onClick={() => onOpen(FIX[b.id].tab, FIX[b.id].view)}>
                Open {FIX[b.id].label}
              </button>
            </span>
            <span className="basic-detail">{b.detail}</span>
          </li>
        ))}
        {done.map((b) => (
          <li key={b.id} className="is-done" title={b.detail}><Icon name="check2" /> {b.title}</li>
        ))}
      </ul>
    </Section>
  );
}
