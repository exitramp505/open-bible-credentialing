import {referenceTemplate,visibleReferenceQuestion} from "./references.js";
export function referenceQuestions(referenceType,answers={}) {
  const type=referenceType==="denominational_leader"||referenceType==="denomination"?"denomination":
    referenceType==="employer"?"employer":referenceType==="pastor"||referenceType==="pastor_substitute"?"pastor":"individual";
  const template=referenceTemplate("reference_"+type);
  const ordered=template.questions.filter(q=>visibleReferenceQuestion(q,answers)&&
    Object.prototype.hasOwnProperty.call(answers,q.key));
  const known=new Set(ordered.map(q=>q.key));
  const remaining=Object.keys(answers).filter(key=>!known.has(key));
  return [...ordered.map(q=>({key:q.key,label:q.label,value:answers[q.key]})),
    ...remaining.map(key=>({key,label:key.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ").replace(/\b\w/g,s=>s.toUpperCase()),value:answers[key]}))];
}
/** Explain the precise submitted reasons, not merely a red warning banner. */
export function referenceAttentionReasons(flags={},answers={}) {
  const reasons=[];
  if(flags.recommendationConcern) {
    const recommendation=answers.recommendation;
    const title=recommendation==="do_not_recommend"?"Reference does not recommend this applicant":
      recommendation==="recommend_with_reservations"?"Reference recommends with reservations":"Recommendation requires review";
    reasons.push({key:"recommendation",title,detail:""});
  }
  if(flags.restrictionConcern) {
    reasons.push({key:"restriction",title:"Reference reported a restriction concern",
      detail:String(answers.restrictionExplanation||"The reference indicated a possible restriction but did not provide additional explanation.")});
  }
  if(flags.notInGoodStanding)reasons.push({key:"standing",title:"Not in good ministerial standing",detail:String(answers.goodStandingExplanation||"")});
  if(flags.disciplineRestoration)reasons.push({key:"discipline",title:"Discipline or restoration history noted",detail:String(answers.disciplineExplanation||"")});
  if(flags.vocationalCallConcern)reasons.push({key:"calling",title:"Vocational calling concern noted",detail:""});
  if(flags.rehireConcern)reasons.push({key:"rehire",title:"Employer would not rehire",detail:String(answers.rehireExplanation||"")});
  for(const key of Object.keys(flags).filter(key=>Boolean(flags[key])&&!["recommendationConcern","restrictionConcern","notInGoodStanding","disciplineRestoration","vocationalCallConcern","rehireConcern"].includes(key))) {
    reasons.push({key,title:key.replace(/([a-z])([A-Z])/g,"$1 $2"),detail:""});
  }
  return reasons;
}

/** A submitted reference can be complete while its staff review is still open. */
export function referenceAttentionState(row) {
  const flagged=referenceAttentionReasons(row.flags||{},row.answers||{}).length>0;
  const submitted=row.status==="submitted";
  if(!flagged)return {flagged:false,needsAction:false,label:submitted?"Complete":String(row.status||"Pending").replaceAll("_"," ")};
  if(row.review?.disposition==="reviewed_no_follow_up")
    return {flagged:true,needsAction:false,label:"Reviewed"};
  if(row.review?.disposition==="follow_up_required")
    return {flagged:true,needsAction:true,label:"Follow-up needed"};
  return {flagged:true,needsAction:true,label:submitted?"Complete · Needs review":"Needs review"};
}
