import { InfoTip } from "../../components/ui";

/** An amount as a bar on its own scale, with a mark to compare it to. `value` and `mark.at` run
 *  from 0 to 1. */
export default function Meter(props: {
  label: string; info?: string; value: number; tone?: "good" | "close" | "short";
  mark?: { at: number; label: string }; figure: React.ReactNode; sub?: React.ReactNode;
}) {
  const at = (v: number) => `${Math.min(Math.max(v, 0), 1) * 100}%`;
  const mark = props.mark;
  return (
    <div className={`cf-meter${props.tone ? ` tone-${props.tone}` : ""}`}>
      <span className="cf-meter-label">{props.label}{props.info && <InfoTip text={props.info} />}</span>
      <span className="cf-meter-figure">{props.figure}</span>
      <span className="cf-meter-track">
        <span className="cf-meter-fill" style={{ width: at(props.value) }} />
        {mark && <span className={`cf-meter-mark${mark.at > 0.8 ? " is-far" : ""}`} style={{ left: at(mark.at) }}><span>{mark.label}</span></span>}
      </span>
      <span className="cf-meter-sub">{props.sub}</span>
    </div>
  );
}
