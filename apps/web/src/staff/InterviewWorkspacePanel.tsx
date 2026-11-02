import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  completeStaffInterviewDiscussion,
  getStaffInterviewWorkspace,
  saveStaffInterviewApplicantPrep,
  saveStaffInterviewQuestionPlan,
  saveStaffInterviewSchedule,
  startStaffInterview,
  updateStaffInterviewChecklist,
  type ApplicantInterviewPrep,
  type InterviewMode,
  type InterviewQuestionAssignmentInput,
  type InterviewScheduleInput,
  type InterviewWorkspace,
  type InterviewWorkspaceChecklist,
  type StaffInterviewWorkspaceContext
} from "../lib/interviewWorkspace";

const APPLICANT_PREP_LABELS: Array<[keyof ApplicantInterviewPrep,string]> = [
  ["dressExplained","Business-casual attire explained"],
  ["durationExplained","Interview length explained"],
  ["participantsExplained","Who will be in the interview explained"],
  ["spouseInvited","Spouse participation encouraged / welcomed"],
  ["expectationsExplained","Conversational interview expectations explained"],
  ["nextStepsExplained","Regional Board → National → credential presentation explained"],
  ["questionsEncouraged","Applicant encouraged to prepare questions"],
  ["prayedWithApplicant","Prayed with applicant before the interview"]
];

const EMPTY_APPLICANT_PREP: ApplicantInterviewPrep = {
  dressExplained:false,durationExplained:false,participantsExplained:false,spouseInvited:false,
  expectationsExplained:false,nextStepsExplained:false,questionsEncouraged:false,prayedWithApplicant:false
};

const EMPTY_CHECKLIST: InterviewWorkspaceChecklist = {
  trainingReviewed:false,packetReviewed:false,questionsAssigned:false,openBibleEventsCovered:false,
  ministerialTithingSitCovered:false,mvpGivingCovered:false,churchFivePercentCovered:false,
  applicantQuestionsInvited:false,closedInPrayer:false,committeeDeliberationCompleted:false
};

const CHECKLIST_LABELS: Array<[keyof InterviewWorkspaceChecklist,string]> = [
  ["trainingReviewed","Training / Resource Kit reviewed"],
  ["packetReviewed","Frozen credential packet reviewed"],
  ["openBibleEventsCovered","Open Bible event participation covered"],
  ["ministerialTithingSitCovered","Ministerial tithing / SIT waiver covered"],
  ["mvpGivingCovered","MVP giving covered"],
  ["churchFivePercentCovered","Church 5% program covered"],
  ["applicantQuestionsInvited","Applicant / spouse invited to ask questions"],
  ["closedInPrayer","Interview closed in prayer"]
];

function formatWhen(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0,16);
}

function scheduleFrom(workspace: InterviewWorkspace): InterviewScheduleInput & { localScheduledAt: string } {
  const session = workspace.session;
  return {
    localScheduledAt: toLocalInput(session?.scheduledAt || null),
    scheduledAt: session?.scheduledAt || null,
    timezone: session?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    durationMinutes: session?.durationMinutes || 60,
    prepMinutes: session?.prepMinutes ?? 20,
    mode: session?.mode || "zoom",
    meetingUrl: session?.meetingUrl || "",
    meetingId: session?.meetingId || "",
    passcode: session?.passcode || "",
    location: session?.location || "",
    waitingRoom: session?.waitingRoom ?? true,
    joinInstructions: session?.joinInstructions || ""
  };
}

type ScheduleDraft = ReturnType<typeof scheduleFrom>;

function PlanEditor({
  workspace,
  members,
  disabled,
  onSave
}: {
  workspace: InterviewWorkspace;
  members: StaffInterviewWorkspaceContext["members"];
  disabled: boolean;
  onSave: (assignments: InterviewQuestionAssignmentInput[]) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Record<string,string>>({});
  const [custom, setCustom] = useState<Array<{ prompt: string; memberId: string }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const bank: Record<string,string> = {};
    const customs: Array<{ prompt: string; memberId: string }> = [];
    for (const assignment of workspace.assignments) {
      if (assignment.questionKey) bank[assignment.questionKey] = assignment.assignedMemberId || "";
      else if (assignment.customPrompt) customs.push({ prompt: assignment.customPrompt, memberId: assignment.assignedMemberId || "" });
    }
    setSelected(bank);
    setCustom(customs);
  }, [workspace.assignments]);

  const categories = useMemo(() => {
    const grouped = new Map<string,{ label: string; order: number; audience: string; questions: typeof workspace.questionBank }>();
    for (const question of workspace.questionBank) {
      const existing = grouped.get(question.categoryKey);
      if (existing) existing.questions.push(question);
      else grouped.set(question.categoryKey, {
        label: question.categoryLabel,
        order: question.categoryOrder,
        audience: question.audience,
        questions: [question]
      });
    }
    return Array.from(grouped.values()).sort((a,b) => a.order-b.order);
  }, [workspace.questionBank]);

  async function save() {
    setBusy(true);
    try {
      const assignments: InterviewQuestionAssignmentInput[] = [];
      for (const question of workspace.questionBank) {
        if (Object.prototype.hasOwnProperty.call(selected,question.questionKey)) {
          assignments.push({
            questionKey: question.questionKey,
            assignedMemberId: selected[question.questionKey] || null
          });
        }
      }
      for (const row of custom) {
        const prompt = row.prompt.trim();
        if (!prompt) continue;
        assignments.push({ customPrompt: prompt, assignedMemberId: row.memberId || null });
      }
      await onSave(assignments);
    } finally {
      setBusy(false);
    }
  }

  return <div className="interview-question-planner">
    <div className="packet-note">
      <strong>Question planning</strong>
      <p>The current committee guideline suggests at least one or two questions from each category, while avoiding repetition unless an application answer needs clarification. Use judgment based on the applicant&apos;s packet.</p>
    </div>

    <div className="interview-category-grid">
      {categories.map((category) => {
        const count = category.questions.filter((q) => Object.prototype.hasOwnProperty.call(selected,q.questionKey)).length;
        return <details key={category.label} className="interview-question-category">
          <summary>
            <span>{category.label}{category.audience === "spouse" ? " · Spouse" : ""}</span>
            <span className={"pill " + (count ? "" : "warn")}>{count} selected</span>
          </summary>
          <div className="interview-question-list">
            {category.questions.map((question) => {
              const checked = Object.prototype.hasOwnProperty.call(selected,question.questionKey);
              return <div className="interview-question-row" key={question.questionKey}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={(event) => {
                      setSelected((current) => {
                        const next = { ...current };
                        if (event.target.checked) next[question.questionKey] = "";
                        else delete next[question.questionKey];
                        return next;
                      });
                    }}
                  />
                  <span>{question.prompt}</span>
                </label>
                {checked && <select
                  value={selected[question.questionKey] || ""}
                  disabled={disabled}
                  onChange={(event) => setSelected((current) => ({ ...current, [question.questionKey]: event.target.value }))}
                >
                  <option value="">Unassigned</option>
                  {members.map((member) => <option key={member.memberId} value={member.memberId}>{member.name}{member.isLeader ? " · Leader" : ""}</option>)}
                </select>}
              </div>;
            })}
          </div>
        </details>;
      })}
    </div>

    <div className="interview-custom-questions">
      <div className="packet-builder-head">
        <div><strong>Custom follow-up questions</strong><p className="muted">Add packet-specific clarification questions without changing the official question bank.</p></div>
        {!disabled && <button className="btn btn-secondary" type="button" onClick={() => setCustom((rows) => [...rows,{ prompt:"",memberId:"" }])}>Add custom question</button>}
      </div>
      {custom.map((row,index) => <div className="interview-custom-row" key={index}>
        <textarea
          value={row.prompt}
          disabled={disabled}
          placeholder="Custom clarification or follow-up question"
          onChange={(event) => setCustom((rows) => rows.map((item,i) => i===index ? { ...item,prompt:event.target.value } : item))}
        />
        <select
          value={row.memberId}
          disabled={disabled}
          onChange={(event) => setCustom((rows) => rows.map((item,i) => i===index ? { ...item,memberId:event.target.value } : item))}
        >
          <option value="">Unassigned</option>
          {members.map((member) => <option key={member.memberId} value={member.memberId}>{member.name}{member.isLeader ? " · Leader" : ""}</option>)}
        </select>
        {!disabled && <button className="btn btn-ghost" type="button" onClick={() => setCustom((rows) => rows.filter((_,i) => i!==index))}>Remove</button>}
      </div>)}
    </div>

    {!disabled && <div className="actions">
      <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>{busy ? "Saving plan…" : "Save question plan"}</button>
    </div>}
  </div>;
}

export default function InterviewWorkspacePanel({ applicationId,onChanged }: { applicationId: string;onChanged?:()=>void|Promise<void> }) {
  const [context,setContext] = useState<StaffInterviewWorkspaceContext | null>(null);
  const [schedule,setSchedule] = useState<ScheduleDraft | null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  async function notifyParent(){try{await onChanged?.();}catch{}}

  async function load() {
    const next = await getStaffInterviewWorkspace(applicationId);
    setContext(next);
    if (next.workspace) setSchedule(scheduleFrom(next.workspace));
    return next;
  }

  useEffect(() => {
    let current=true;
    void getStaffInterviewWorkspace(applicationId)
      .then((next) => {
        if (!current) return;
        setContext(next);
        if (next.workspace) setSchedule(scheduleFrom(next.workspace));
      })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "Could not load the interview workspace."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current=false; };
  },[applicationId]);

  function replaceWorkspace(workspace: InterviewWorkspace) {
    setContext((current) => current ? { ...current,workspace } : current);
    setSchedule(scheduleFrom(workspace));
  }

  async function saveSchedule(event: FormEvent) {
    event.preventDefault();
    if (!schedule) return;
    setBusy("schedule"); setError(""); setNotice("");
    try {
      const payload: InterviewScheduleInput = {
        ...schedule,
        scheduledAt: schedule.localScheduledAt ? new Date(schedule.localScheduledAt).toISOString() : null
      };
      const workspace = await saveStaffInterviewSchedule(applicationId,payload);
      replaceWorkspace(workspace);
      void notifyParent();
      setNotice(workspace.session?.status === "scheduled" ? "Interview schedule saved." : "Interview details saved. Confirm the committee roster to make the schedule active.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the interview schedule."); }
    finally { setBusy(""); }
  }

  async function updatePrep(key: keyof ApplicantInterviewPrep,value: boolean) {
    setBusy("prep:" + key); setError(""); setNotice("");
    try {
      const workspace=await saveStaffInterviewApplicantPrep(applicationId,{ [key]:value });
      replaceWorkspace(workspace);
      void notifyParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update applicant preparation."); }
    finally { setBusy(""); }
  }

  async function updateChecklist(key: keyof InterviewWorkspaceChecklist,value: boolean) {
    setBusy("check:" + key); setError(""); setNotice("");
    try {
      const workspace=await updateStaffInterviewChecklist(applicationId,key,value);
      replaceWorkspace(workspace);
      void notifyParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the interview checklist."); }
    finally { setBusy(""); }
  }

  async function savePlan(assignments: InterviewQuestionAssignmentInput[]) {
    setError(""); setNotice("");
    try {
      const workspace=await saveStaffInterviewQuestionPlan(applicationId,assignments);
      replaceWorkspace(workspace);
      setNotice("Interview question plan saved.");
      void notifyParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the interview question plan.");
      throw err;
    }
  }

  async function startInterview() {
    if (!window.confirm("Start the credential interview now? This locks the roster and schedule for the active interview.")) return;
    setBusy("start"); setError(""); setNotice("");
    try {
      const workspace=await startStaffInterview(applicationId);
      replaceWorkspace(workspace);
      setNotice("Interview workspace is now in progress.");
      await load();
      void notifyParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not start the interview."); }
    finally { setBusy(""); }
  }

  async function finishDiscussion() {
    if (!window.confirm("Mark the interview discussion complete? The official Interview Report will still need to be submitted in the next workflow step.")) return;
    setBusy("complete"); setError(""); setNotice("");
    try {
      const workspace=await completeStaffInterviewDiscussion(applicationId);
      replaceWorkspace(workspace);
      setNotice("Interview discussion complete. Official Interview Report is still pending.");
      void notifyParent();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not complete the interview discussion."); }
    finally { setBusy(""); }
  }

  if (loading) return <section className="card embedded-panel"><p className="muted">Loading interview workspace…</p></section>;
  if (!context?.workspace) return <section className="card embedded-panel"><p className="label">Credential interview</p><h2 className="compact-heading">Scheduling & Workspace</h2><p className="muted">Create the interview committee first. Scheduling and interview-day tools appear here once a committee exists.</p>{error && <div className="errors">{error}</div>}</section>;

  const workspace=context.workspace;
  const session=workspace.session;
  const locked=session?.status==="discussion_complete" || session?.status==="cancelled";
  const inProgress=session?.status==="in_progress";
  const applicantPrep=session?.applicantPrep || EMPTY_APPLICANT_PREP;
  const checklist=session?.workspaceChecklist || EMPTY_CHECKLIST;
  const selectedQuestions=workspace.assignments.length;
  const assignedQuestions=workspace.assignments.filter((row) => row.assignedMemberId).length;

  return <section className="card interview-workspace-panel embedded-panel">
    <div className="packet-builder-head">
      <div>
        <p className="label">Credential interview</p>
        <h2 className="compact-heading">Scheduling & Interview Workspace</h2>
        <p className="muted">Schedule the applicant, prepare the committee, assign questions, and run the interview from one controlled workspace.</p>
      </div>
      <span className={"pill " + (session?.status==="scheduled" || inProgress ? "" : "warn")}>{session?.status?.replace("_"," ") || "not scheduled"}</span>
    </div>

    {error && <div className="errors section-spaced-sm">{error}</div>}
    {notice && <div className="ok section-spaced-sm">{notice}</div>}

    {session?.status==="discussion_complete" && <div className="committee-access-box section-spaced-sm">
      <strong>Interview discussion complete</strong>
      <p>The committee discussion is finished, but the official Credential Applicant Interview Report has not been submitted yet. That recommendation becomes the next workflow step in Chunk 5.</p>
    </div>}

    <div className="committee-summary-grid section-spaced">
      <div><span className="label">Applicant joins</span><strong>{formatWhen(session?.scheduledAt || null)}</strong><small>{session?.timezone || "Time zone not set"}</small></div>
      <div><span className="label">Committee prep</span><strong>{formatWhen(session?.prepStartsAt || null)}</strong><small>{session ? String(session.prepMinutes) + " minutes before applicant" : "Default: 20 minutes before applicant"}</small></div>
      <div><span className="label">Question plan</span><strong>{selectedQuestions} selected</strong><small>{assignedQuestions} assigned to an interviewer</small></div>
    </div>

    <div className="interview-readiness section-spaced">
      {workspace.readiness.map((item) => <div className="packet-readiness-row" key={item.key}><span>{item.complete ? "✓" : "○"}</span><strong>{item.label}</strong><span className="muted">{item.complete ? "Ready" : item.blocking===false ? "Recommended" : "Required"}</span></div>)}
    </div>

    {schedule && <form className="interview-schedule-form section-spaced" onSubmit={(event) => void saveSchedule(event)}>
      <div className="packet-builder-head"><div><p className="label">Schedule</p><h3>Interview logistics</h3></div></div>
      <div className="row">
        <label>Applicant interview date & time
          <input type="datetime-local" value={schedule.localScheduledAt} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,localScheduledAt:event.target.value })} />
        </label>
        <label>Time zone
          <input value={schedule.timezone} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,timezone:event.target.value })} placeholder="America/New_York" />
        </label>
      </div>
      <div className="row">
        <label>Interview length (minutes)
          <input type="number" min="15" max="240" value={schedule.durationMinutes} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,durationMinutes:Number(event.target.value) })} />
        </label>
        <label>Committee prep before applicant (minutes)
          <input type="number" min="0" max="60" value={schedule.prepMinutes} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,prepMinutes:Number(event.target.value) })} />
        </label>
      </div>
      <div className="row">
        <label>Format
          <select value={schedule.mode} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,mode:event.target.value as InterviewMode })}>
            <option value="zoom">Zoom / video</option><option value="in_person">In person</option><option value="hybrid">Hybrid</option><option value="other">Other</option>
          </select>
        </label>
        <label className="interview-check-inline"><input type="checkbox" checked={schedule.waitingRoom} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,waitingRoom:event.target.checked })} /> Use waiting-room / hold-applicant workflow</label>
      </div>

      {(schedule.mode==="zoom" || schedule.mode==="hybrid") && <>
        <label>Meeting link<input type="url" value={schedule.meetingUrl || ""} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,meetingUrl:event.target.value })} placeholder="https://zoom.us/j/…" /></label>
        <div className="row">
          <label>Meeting ID<input value={schedule.meetingId || ""} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,meetingId:event.target.value })} /></label>
          <label>Passcode<input value={schedule.passcode || ""} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,passcode:event.target.value })} /></label>
        </div>
      </>}
      {(schedule.mode==="in_person" || schedule.mode==="hybrid") && <label>Location<input value={schedule.location || ""} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,location:event.target.value })} /></label>}
      <label>Join / arrival instructions<textarea value={schedule.joinInstructions || ""} disabled={!context.canManage || locked || inProgress} onChange={(event) => setSchedule({ ...schedule,joinInstructions:event.target.value })} placeholder="Committee joins for prep first; applicant is admitted at the scheduled interview time." /></label>
      {context.canManage && !locked && !inProgress && <div className="actions"><button className="btn btn-primary" disabled={busy==="schedule"}>{busy==="schedule" ? "Saving…" : "Save interview schedule"}</button></div>}
    </form>}

    <section className="interview-resource-section">
      <div className="packet-builder-head"><div><p className="label">Resources</p><h3>Committee preparation</h3></div><a className="btn btn-secondary" href={workspace.guidance.resourceKitUrl} target="_blank" rel="noreferrer">Open Resource Kit</a></div>
      <div className="interview-guidance-grid">
        <div><strong>Before the interview</strong><ul>{workspace.guidance.preInterview.map((item) => <li key={item}>{item}</li>)}</ul></div>
        <div><strong>During the interview</strong><ul>{workspace.guidance.duringInterview.map((item) => <li key={item}>{item}</li>)}</ul></div>
        <div><strong>After applicant leaves</strong><ul>{workspace.guidance.afterInterview.map((item) => <li key={item}>{item}</li>)}</ul></div>
      </div>
    </section>

    {context.canUpdateApplicantPrep && <section className="interview-prep-section">
      <p className="label">Applicant preparation</p><h3>Pre-interview call</h3>
      <p className="muted">This checklist tracks what the applicant has been told before the interview. It is staff-only and is not shown to committee participants.</p>
      <div className="interview-checkbox-grid">
        {APPLICANT_PREP_LABELS.map(([key,label]) => <label key={key}><input type="checkbox" checked={Boolean(applicantPrep[key])} disabled={locked || busy===("prep:" + key)} onChange={(event) => void updatePrep(key,event.target.checked)} /> {label}</label>)}
      </div>
    </section>}

    <section className="interview-question-section">
      <p className="label">Interview plan</p><h3>Questions & assignments</h3>
      <PlanEditor workspace={workspace} members={context.members} disabled={!context.canManage || locked} onSave={savePlan} />
    </section>

    <section className="interview-day-section">
      <p className="label">Interview day</p><h3>Committee checklist</h3>
      <div className="interview-checkbox-grid">
        {CHECKLIST_LABELS.map(([key,label]) => <label key={key}><input type="checkbox" checked={Boolean(checklist[key])} disabled={!context.canManage || locked || busy===("check:" + key)} onChange={(event) => void updateChecklist(key,event.target.checked)} /> {label}</label>)}
      </div>

      {session?.meetingUrl && <div className="actions"><a className="btn btn-secondary" href={session.meetingUrl} target="_blank" rel="noreferrer">Open meeting</a></div>}

      <div className="actions interview-status-actions">
        {context.canManage && workspace.canStart && !inProgress && !locked && <button className="btn btn-primary" type="button" disabled={busy==="start"} onClick={() => void startInterview()}>{busy==="start" ? "Starting…" : "Start interview"}</button>}
        {context.canManage && inProgress && <button className="btn btn-primary" type="button" disabled={busy==="complete"} onClick={() => void finishDiscussion()}>{busy==="complete" ? "Completing…" : "Complete discussion"}</button>}
      </div>
    </section>
  </section>;
}
