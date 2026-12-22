import { useState } from "react";

/** What was opened or folded by hand, kept while the app is open. It is about looking and
 *  not about the plan, so it never makes a plan unsaved. */
const chosen = new Map<string, boolean>();

/** Whether a part of a page is folded: by hand if it was, else as suggested when the page
 *  opened. A suggestion that changes later must not fold what someone is working in. */
export function useFold(key: string, suggested: boolean): [boolean, (folded: boolean) => void] {
  const [, redraw] = useState(0);
  const [opened, setOpened] = useState({ key, suggested });
  if (opened.key !== key) setOpened({ key, suggested });
  return [
    chosen.get(key) ?? (opened.key === key ? opened.suggested : suggested),
    (folded) => { chosen.set(key, folded); redraw((n) => n + 1); },
  ];
}
