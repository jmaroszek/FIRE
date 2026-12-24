import Icon from "./Icon";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "../store";

function Problem({ title, children, onDismiss }: {
  title: string; children: React.ReactNode; onDismiss?: () => void;
}) {
  return (
    <div className="maintenance-banner problem-banner" role="alert">
      <div className="maintenance-copy">
        <div className="maintenance-title">{title}</div>
        <div className="maintenance-body">{children}</div>
      </div>
      {onDismiss && (
        <button className="ghost icon" aria-label="Dismiss" onClick={onDismiss}><Icon name="x-lg" size={14} /></button>
      )}
    </div>
  );
}

/** Everything that went wrong and has not been put right, above every tab. */
export default function Problems() {
  const { engineLost, simError, saveError, notices, dismissNotice } = useStore(useShallow((s) => ({
    engineLost: s.engineLost, simError: s.simError, saveError: s.saveError,
    notices: s.notices, dismissNotice: s.dismissNotice,
  })));
  return (
    <>
      {engineLost && (
        <Problem title="Reconnecting">
          The calculation engine stopped. Your plan is still here, and the numbers will update
          when the engine is back.
        </Problem>
      )}
      {saveError && !engineLost && (
        <Problem title="Your latest changes are not saved yet">{saveError}</Problem>
      )}
      {simError && <Problem title="This plan could not be calculated">{simError}</Problem>}
      {notices.map((notice) => (
        <Problem key={notice} title="Something needs your attention" onDismiss={() => dismissNotice(notice)}>
          {notice}
        </Problem>
      ))}
    </>
  );
}
