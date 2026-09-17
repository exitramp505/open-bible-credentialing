import { FormEvent, useEffect, useMemo, useState } from "react";
import type { CommitteeMember } from "../lib/interviewCommittees";
import {
  completePortalInterviewDiscussion,
  savePortalInterviewQuestionPlan,
  savePortalInterviewSchedule,
  startPortalInterview,
  updatePortalInterviewChecklist,
  type InterviewMode,
  type InterviewQuestionAssignmentInput,
  type InterviewScheduleInput,
  type InterviewWorkspace,
  type InterviewWorkspaceChecklist
} from "../lib/interviewWorkspace";

const CHECKS: Array<[keyof InterviewWorkspaceChecklist,string]> = [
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
  return date.toLocaleString([], { dateStyle:"medium",timeStyle:"short" });
}

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0,16);
}

export default function InterviewWorkspacePortalSection({
  token,
  workspace,
  members,
  currentMemberId,
  isLeader,
  onWorkspace
}: {
  token: string;
  workspace: InterviewWorkspace | null;
  members: CommitteeMember[];
  currentMemberId: string;
  isLeader: boolean;
  onWorkspace: (workspace: InterviewWorkspace) => void;
}) {
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [localTime,setLocalTime]=useState("");
  const [timezone,setTimezone]=useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [duration,setDuration]=useState(60);
  const [prep,setPrep]=useState(20);
  const [mode,setMode]=useState<InterviewMode>("zoom");
  const [meetingUrl,setMeetingUrl]=useState("");
  const [meetingId,setMeetingId]=useState("");
  const [passcode,setPasscode]=useState("");
  const [location,setLocation]=useState("");
  const [waitingRoom,setWaitingRoom]=useState(true);
  const [joinInstructions,setJoinInstructions]=useState("");
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [custom,setCustom]=useState<Array<{ prompt:string;memberId:string }>>([]);

  useEffect(() => {
    const session=workspace?.session;
    setLocalTime(toLocalInput(session?.scheduledAt || null));
    setTimezone(session?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    setDuration(session?.durationMinutes || 60);
    setPrep(session?.prepMinutes ?? 20);
    setMode(session?.mode || "zoom");
    setMeetingUrl(session?.meetingUrl || "");
    setMeetingId(session?.meetingId || "");
    setPasscode(session?.passcode || "");
    setLocation(session?.location || "");
    setWaitingRoom(session?.waitingRoom ?? true);
    setJoinInstructions(session?.joinInstructions || "");

    const bank: Record<string,string>={};
    const customs:Array<{prompt:string;memberId:string}>=[];
    for (const row of workspace?.assignments || []) {
      if (row.questionKey) bank[row.questionKey]=row.assignedMemberId || "";
      else if (row.customPrompt) customs.push({prompt:row.customPrompt,memberId:row.assignedMemberId || ""});
    }
    setSelected(bank);
    setCustom(customs);
  },[workspace]);

  const categories=useMemo(() => {
    const map=new Map<string,{label:string;order:number;audience:string;questions:NonNullable<typeof workspace>["questionBank"]}>();
    for (const q of workspace?.questionBank || []) {
      const existing=map.get(q.categoryKey);
      if (existing) existing.questions.push(q);
      else map.set(q.categoryKey,{label:q.categoryLabel,order:q.categoryOrder,audience:q.audience,questions:[q]});
    }
    return Array.from(map.values()).sort((a,b)=>a.order-b.order);
  },[workspace?.questionBank]);

  if (!workspace) return <section className="card" style={{marginTop:18}}><p className="muted">Interview scheduling will appear after the committee workspace is initialized.</p></section>;

  const session=workspace.session;
  const locked=session?.status==="discussion_complete" || session?.status==="cancelled";
  const inProgress=session?.status==="in_progress";

  async function saveSchedule(event:FormEvent) {
    event.preventDefault();
    setBusy("schedule"); setError(""); setNotice("");
    try {
      const payload:InterviewScheduleInput={
        scheduledAt:localTime ? new Date(localTime).toISOString() : null,
        timezone,durationMinutes:duration,prepMinutes:prep,mode,
        meetingUrl:meetingUrl || null,meetingId:meetingId || null,passcode:passcode || null,
        location:location || null,waitingRoom,joinInstructions:joinInstructions || null
      };
      const next=await savePortalInterviewSchedule(token,payload);
      onWorkspace(next); setNotice("Interview schedule saved.");
    } catch(err) { setError(err instanceof Error ? err.message : "Could not save the interview schedule."); }
    finally { setBusy(""); }
  }

  async function savePlan() {
    setBusy("plan"); setError(""); setNotice("");
    try {
      const assignments:InterviewQuestionAssignmentInput[]=[];
      for (const q of workspace.questionBank) {
        if (Object.prototype.hasOwnProperty.call(selected,q.questionKey)) {
          assignments.push({questionKey:q.questionKey,assignedMemberId:selected[q.questionKey] || null});
        }
      }
      for (const row of custom) {
        const prompt=row.prompt.trim();
        if (prompt) assignments.push({customPrompt:prompt,assignedMemberId:row.memberId || null});
      }
      const next=await savePortalInterviewQuestionPlan(token,assignments);
      onWorkspace(next); setNotice("Question plan saved.");
    } catch(err) { setError(err instanceof Error ? err.message : "Could not save the question plan."); }
    finally { setBusy(""); }
  }

  async function toggleCheck(key:keyof InterviewWorkspaceChecklist,value:boolean) {
    setBusy("check:"+key); setError(""); setNotice("");
    try {
      const next=await updatePortalInterviewChecklist(token,key,value);
      onWorkspace(next);
    } catch(err) { setError(err instanceof Error ? err.message : "Could not update the interview checklist."); }
    finally { setBusy(""); }
  }

  async function start() {
    if (!window.confirm("Start the credential interview now?")) return;
    setBusy("start"); setError(""); setNotice("");
    try { const next=await startPortalInterview(token); onWorkspace(next); setNotice("Interview is now in progress."); }
    catch(err) { setError(err instanceof Error ? err.message : "Could not start the interview."); }
    finally { setBusy(""); }
  }

  async function complete() {
    if (!window.confirm("Mark the committee discussion complete? The official Interview Report will still be required.")) return;
    setBusy("complete"); setError(""); setNotice("");
    try { const next=await completePortalInterviewDiscussion(token); onWorkspace(next); setNotice("Discussion complete. Official Interview Report is pending."); }
    catch(err) { setError(err instanceof Error ? err.message : "Could not complete the interview discussion."); }
    finally { setBusy(""); }
  }

  const myQuestions=workspace.assignments.filter((row)=>row.assignedMemberId===currentMemberId);

  return <section className="card interview-portal-workspace" style={{marginTop:18}}>
    <div className="packet-builder-head">
      <div><p className="label">Interview workspace</p><h2 style={{marginTop:4}}>Schedule, preparation & questions</h2></div>
      <span className={"pill " + (session?.status==="scheduled" || inProgress ? "" : "warn")}>{session?.status?.replace("_"," ") || "not scheduled"}</span>
    </div>
    {error && <div className="errors" style={{marginTop:12}}>{error}</div>}
    {notice && <div className="ok" style={{marginTop:12}}>{notice}</div>}

    <div className="committee-summary-grid" style={{marginTop:14}}>
      <div><span className="label">Committee prep</span><strong>{formatWhen(session?.prepStartsAt || null)}</strong><small>{session ? String(session.prepMinutes)+" minutes before applicant" : "Not scheduled"}</small></div>
      <div><span className="label">Applicant joins</span><strong>{formatWhen(session?.scheduledAt || null)}</strong><small>{session?.timezone || "Time zone not set"}</small></div>
      <div><span className="label">Format</span><strong>{session?.mode?.replace("_"," ") || "Not set"}</strong><small>{session?.location || session?.meetingId || ""}</small></div>
    </div>

    {session?.meetingUrl && <div className="actions"><a className="btn btn-primary" href={session.meetingUrl} target="_blank" rel="noreferrer">Open meeting</a></div>}
    {session?.passcode && <p className="muted"><strong>Passcode:</strong> {session.passcode}</p>}
    {session?.joinInstructions && <div className="packet-note"><strong>Join / arrival instructions</strong><p>{session.joinInstructions}</p></div>}
    {session?.waitingRoom && <p className="muted">Waiting-room workflow is enabled: the committee meets first and admits the applicant at the scheduled interview time.</p>}

    {isLeader && !locked && !inProgress && <form className="interview-schedule-form" onSubmit={(event)=>void saveSchedule(event)}>
      <p className="label">Leader scheduling</p>
      <div className="row">
        <label>Applicant interview date & time<input type="datetime-local" value={localTime} onChange={(event)=>setLocalTime(event.target.value)} /></label>
        <label>Time zone<input value={timezone} onChange={(event)=>setTimezone(event.target.value)} placeholder="America/New_York" /></label>
      </div>
      <div className="row">
        <label>Interview minutes<input type="number" min="15" max="240" value={duration} onChange={(event)=>setDuration(Number(event.target.value))} /></label>
        <label>Committee prep minutes<input type="number" min="0" max="60" value={prep} onChange={(event)=>setPrep(Number(event.target.value))} /></label>
      </div>
      <div className="row">
        <label>Format<select value={mode} onChange={(event)=>setMode(event.target.value as InterviewMode)}><option value="zoom">Zoom / video</option><option value="in_person">In person</option><option value="hybrid">Hybrid</option><option value="other">Other</option></select></label>
        <label className="interview-check-inline"><input type="checkbox" checked={waitingRoom} onChange={(event)=>setWaitingRoom(event.target.checked)} /> Use waiting room / hold applicant until committee is ready</label>
      </div>
      {(mode==="zoom" || mode==="hybrid") && <>
        <label>Meeting link<input type="url" value={meetingUrl} onChange={(event)=>setMeetingUrl(event.target.value)} /></label>
        <div className="row"><label>Meeting ID<input value={meetingId} onChange={(event)=>setMeetingId(event.target.value)} /></label><label>Passcode<input value={passcode} onChange={(event)=>setPasscode(event.target.value)} /></label></div>
      </>}
      {(mode==="in_person" || mode==="hybrid") && <label>Location<input value={location} onChange={(event)=>setLocation(event.target.value)} /></label>}
      <label>Join / arrival instructions<textarea value={joinInstructions} onChange={(event)=>setJoinInstructions(event.target.value)} /></label>
      <div className="actions"><button className="btn btn-primary" disabled={busy==="schedule"}>{busy==="schedule"?"Saving…":"Save schedule"}</button></div>
    </form>}

    <div className="interview-resource-section">
      <div className="packet-builder-head"><div><p className="label">Preparation</p><h3>Committee guidance</h3></div><a className="btn btn-secondary" href={workspace.guidance.resourceKitUrl} target="_blank" rel="noreferrer">Open Resource Kit</a></div>
      <div className="interview-guidance-grid">
        <div><strong>Before</strong><ul>{workspace.guidance.preInterview.map((item)=><li key={item}>{item}</li>)}</ul></div>
        <div><strong>During</strong><ul>{workspace.guidance.duringInterview.map((item)=><li key={item}>{item}</li>)}</ul></div>
        <div><strong>After applicant leaves</strong><ul>{workspace.guidance.afterInterview.map((item)=><li key={item}>{item}</li>)}</ul></div>
      </div>
    </div>

    {!isLeader && <div className="interview-my-questions">
      <p className="label">Your assigned questions</p>
      {myQuestions.length ? <ol>{myQuestions.map((row)=><li key={row.assignmentId || row.prompt}>{row.prompt}</li>)}</ol> : <p className="muted">No questions are specifically assigned to you yet. Follow the leader&apos;s question plan and participate as directed.</p>}
    </div>}

    {isLeader ? <div className="interview-question-planner">
      <p className="label">Question plan</p>
      <p className="muted">Select questions based on the applicant&apos;s packet. The guide suggests at least one or two from each category while avoiding unnecessary repetition.</p>
      <div className="interview-category-grid">
        {categories.map((category)=>{
          const count=category.questions.filter((q)=>Object.prototype.hasOwnProperty.call(selected,q.questionKey)).length;
          return <details className="interview-question-category" key={category.label}>
            <summary><span>{category.label}{category.audience==="spouse"?" · Spouse":""}</span><span className={"pill "+(count?"":"warn")}>{count} selected</span></summary>
            <div className="interview-question-list">{category.questions.map((q)=>{
              const checked=Object.prototype.hasOwnProperty.call(selected,q.questionKey);
              return <div className="interview-question-row" key={q.questionKey}>
                <label><input type="checkbox" checked={checked} disabled={locked} onChange={(event)=>setSelected((current)=>{const next={...current};if(event.target.checked)next[q.questionKey]="";else delete next[q.questionKey];return next;})} /><span>{q.prompt}</span></label>
                {checked && <select value={selected[q.questionKey]||""} disabled={locked} onChange={(event)=>setSelected((current)=>({...current,[q.questionKey]:event.target.value}))}><option value="">Unassigned</option>{members.map((member)=><option value={member.memberId} key={member.memberId}>{member.name}{member.isLeader?" · Leader":""}</option>)}</select>}
              </div>;
            })}</div>
          </details>;
        })}
      </div>
      <div className="interview-custom-questions">
        <div className="packet-builder-head"><strong>Custom follow-ups</strong>{!locked && <button className="btn btn-secondary" type="button" onClick={()=>setCustom((rows)=>[...rows,{prompt:"",memberId:""}])}>Add custom question</button>}</div>
        {custom.map((row,index)=><div className="interview-custom-row" key={index}>
          <textarea value={row.prompt} disabled={locked} onChange={(event)=>setCustom((rows)=>rows.map((item,i)=>i===index?{...item,prompt:event.target.value}:item))} />
          <select value={row.memberId} disabled={locked} onChange={(event)=>setCustom((rows)=>rows.map((item,i)=>i===index?{...item,memberId:event.target.value}:item))}><option value="">Unassigned</option>{members.map((member)=><option value={member.memberId} key={member.memberId}>{member.name}</option>)}</select>
          {!locked && <button className="btn btn-ghost" type="button" onClick={()=>setCustom((rows)=>rows.filter((_,i)=>i!==index))}>Remove</button>}
        </div>)}
        {!locked && <div className="actions"><button className="btn btn-primary" type="button" disabled={busy==="plan"} onClick={()=>void savePlan()}>{busy==="plan"?"Saving…":"Save question plan"}</button></div>}
      </div>
    </div> : <div className="interview-assignment-list">
      <p className="label">Full question plan</p>
      {workspace.assignments.length ? <ol>{workspace.assignments.map((row)=><li key={row.assignmentId || row.prompt}><span>{row.prompt}</span>{row.assignedMemberName && <small> · {row.assignedMemberName}</small>}</li>)}</ol> : <p className="muted">The leader has not saved a question plan yet.</p>}
    </div>}

    {session?.workspaceChecklist && <div className="interview-day-section">
      <p className="label">Interview-day checklist</p>
      <div className="interview-checkbox-grid">
        {CHECKS.map(([key,label])=><label key={key}><input type="checkbox" checked={Boolean(session.workspaceChecklist[key])} disabled={!isLeader || locked || busy===("check:"+key)} onChange={(event)=>void toggleCheck(key,event.target.checked)} /> {label}</label>)}
      </div>
      {isLeader && <div className="actions interview-status-actions">
        {workspace.canStart && !inProgress && !locked && <button className="btn btn-primary" type="button" disabled={busy==="start"} onClick={()=>void start()}>{busy==="start"?"Starting…":"Start interview"}</button>}
        {inProgress && <button className="btn btn-primary" type="button" disabled={busy==="complete"} onClick={()=>void complete()}>{busy==="complete"?"Completing…":"Complete discussion"}</button>}
      </div>}
      {session.status==="discussion_complete" && <div className="committee-access-box"><strong>Discussion complete · Official report pending</strong><p>The Credential Applicant Interview Report is the next workflow step. This workspace does not record the committee recommendation yet.</p></div>}
    </div>}
  </section>;
}
