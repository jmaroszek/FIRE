import type { ReactNode } from "react";
import { InfoTip } from "../../components/ui";

/** Settings as lines: what it is on the left, its control on the right. */
export function Settings({ children }: { children: ReactNode }) {
  return <div className="settings">{children}</div>;
}

export function Setting({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <label className="setting">
      <span className="setting-name">{label}{info && <InfoTip text={info} />}</span>
      {children}
    </label>
  );
}

/** The same line for something that is on or off. */
export function SettingSwitch({ label, info, checked, onChange }: {
  label: string; info?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <Setting label={label} info={info}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </Setting>
  );
}
