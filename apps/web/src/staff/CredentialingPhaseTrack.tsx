import { CREDENTIALING_PHASES, type CredentialingProgressModel } from "../lib/credentialingProgress";

export default function CredentialingPhaseTrack({
  progress,
  compact = false
}: {
  progress: CredentialingProgressModel;
  compact?: boolean;
}) {
  return (
    <div
      className={"credentialing-phase-track"+(compact?" compact":"")}
      role="list"
      aria-label={progress.completed ? "Credentialing complete" : "Credentialing progress: "+progress.phaseLabel}
    >
      {CREDENTIALING_PHASES.map((phase,index)=>{
        const state=progress.phaseStates[index];
        return (
          <div role="listitem" aria-current={state==="current"?"step":undefined} aria-label={phase.label+": "+(state==="complete"?"complete":state==="current"?"current phase":"upcoming")} className={"credentialing-phase "+state} key={phase.key}>
            <span className="credentialing-phase-line" aria-hidden="true">
              <span className="credentialing-phase-dot">{state==="complete"?"✓":index+1}</span>
            </span>
            <span className="credentialing-phase-label">{compact?phase.shortLabel:phase.label}</span>
          </div>
        );
      })}
    </div>
  );
}
