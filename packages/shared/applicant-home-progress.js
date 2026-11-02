// Personal progress counts applicant actions, not separate staff approval.
export function applicantProgressForStep(step,state){
  if(step.ownerKind&&!["applicant","shared"].includes(step.ownerKind))
    return {counted:false,done:false,finished:false};
  const route=step.nativeRoute||"";
  if(route==="/me/application")
    return {counted:true,done:!!state.applicationSubmitted,finished:!!state.applicationSubmitted};
  if(route==="/me/uploads")
    return {counted:true,done:!!state.uploadsComplete,finished:!!state.uploadsComplete};
  if(route==="/me/references")
    return {counted:true,done:!!state.referencesUnderway,finished:!!state.referencesComplete};
  if(route==="/me/doctrine")
    return {counted:true,done:!!state.doctrineSubmitted,finished:!!state.doctrineComplete};
  if(route==="/me/sit-waiver"){
    if(state.sitStatus==="not_applicable")return {counted:false,done:true,finished:true};
    const done=["submitted","national_pending","national_approved"].includes(state.sitStatus);
    return {counted:true,done,finished:state.sitStatus==="national_approved"};
  }
  if(step.stepType==="payment"&&step.stepKey==="application_fee"){
    const done=["reported","verified"].includes(state.feeStatus)||!!step.complete;
    return {counted:true,done,finished:state.feeStatus==="verified"||!!step.complete};
  }
  if(step.stepType==="background_check"){
    const status=state.backgroundStatus||"not_requested";
    return {counted:status!=="not_requested",
      done:["applicant_reported_complete","report_received","complete"].includes(status),
      finished:status==="complete"};
  }
  if(step.stepKey==="uniquely_you"&&step.stepType==="assessment")
    return {counted:true,done:!!state.uniquelyYouSubmitted,finished:false};
  if(!["content","video","acknowledgement","external_link"].includes(step.stepType))
    return {counted:false,done:false,finished:!!step.complete};
  return {counted:true,done:!!step.complete,finished:!!step.complete};
}
export function applicantSectionProgress(steps,state){
  const trackable=steps.map(step=>applicantProgressForStep(step,state)).filter(item=>item.counted);
  const total=trackable.length,done=trackable.filter(item=>item.done).length;
  return {total,done,allDone:total>0&&done===total,
    allFinished:total>0&&trackable.every(item=>item.finished)};
}
export function applicantOverallProgress(sections,state){
  const totals=sections.map(section=>applicantSectionProgress(section.displaySteps||[],state));
  const total=totals.reduce((n,section)=>n+section.total,0);
  const done=totals.reduce((n,section)=>n+section.done,0);
  return {total,done,percentage:total?Math.round(done*100/total):0};
}
export function sectionOpensByDefault(key,activeKey,progress,preference){
  if(preference){
    if(progress.allDone&&preference.open&&!preference.doneWhenToggled)return false;
    return !!preference.open;
  }
  return key===activeKey&&!progress.allDone;
}
