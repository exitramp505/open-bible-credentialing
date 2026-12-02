
export const STAGES = Object.freeze({
  entry: "Getting acquainted", requirements: "Requirements", interview: "Interview",
  regional: "Regional approval", national: "National approval"
});
export const STATUSES = Object.freeze({active:"In process",on_hold:"On hold",completed:"Completed",archived:"Archived"});
export const WAITING = Object.freeze({staff:"Our office",applicant:"Applicant",third_party:"Third party",ready:"Ready to advance"});
export const REQUIREMENT_STATUSES = Object.freeze({missing:"Not received",received:"Received",verified:"Complete",waived:"Waived",not_applicable:"Not applicable"});
export const closedRequirement = status => ["verified","waived","not_applicable"].includes(status);
export function dashboardSummary(rows, today) {
  const active = rows.filter(row => row.status === "active" && row.roster_active === true);
  const due = row => Boolean(row.follow_up_on && row.follow_up_on <= today);
  const attention = active.filter(row => row.waiting_on === "staff" || row.waiting_on === "ready" || due(row))
    .sort((a,b)=>Number(due(b))-Number(due(a)) || (a.follow_up_on||"9999").localeCompare(b.follow_up_on||"9999") || a.full_name.localeCompare(b.full_name));
  return {active:active.length, attention, due:active.filter(due).length,
    ready:active.filter(row=>row.waiting_on==="ready").length,
    waiting:Object.fromEntries(Object.keys(WAITING).map(k=>[k,active.filter(row=>row.waiting_on===k).length])),
    stages:Object.fromEntries(Object.keys(STAGES).map(k=>[k,active.filter(row=>row.stage===k).length]))};
}
export function filterApplicants(rows,{status="active",query="",waiting="",stage=""}={}) {
  const search=query.trim().toLowerCase();
  return rows.filter(row=>row.roster_active===true&&(!status||row.status===status)&&(!waiting||row.waiting_on===waiting)&&(!stage||row.stage===stage)&&
    (!search||[row.full_name,row.email,row.district,row.credential_type,row.next_action].some(v=>String(v||"").toLowerCase().includes(search))));
}
export function localDate(now = new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
}
