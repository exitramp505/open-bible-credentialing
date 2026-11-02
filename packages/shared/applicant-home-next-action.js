import {applicantProgressForStep} from './applicant-home-progress.js';
import {nativeApplicantStepRoute} from './pathway-navigation.js';

// Use the assigned order and workflow availability; never recommend staff work
// or a submitted workflow simply because its generic completion flag is false.
export function applicantNextAction(sections,state){
  for(const section of sections){
    for(const step of section.displaySteps){
      if(!['applicant','shared'].includes(step.ownerKind))continue;
      if(applicantProgressForStep(step,state).done)continue;
      const route=nativeApplicantStepRoute(step);
      const href=route||`/me/pathway/${encodeURIComponent(section.sectionKey)}/${encodeURIComponent(step.stepKey)}`;
      let action=null;
      if(route==='/me/application')action={action:'Open application',detail:'Tell us about your ministry and experience.'};
      else if(route==='/me/uploads'&&state.applicationSubmitted)action={action:'Upload documents',detail:'Add the documents needed for your credentialing file.'};
      else if(route==='/me/references'&&state.applicationSubmitted&&state.uploadsComplete)action={action:'Add references',detail:'Invite the people who will provide your ministerial references.'};
      else if(route==='/me/doctrine'&&state.doctrineAvailable)action={action:'Open assessment',detail:'Review the instructions and continue when you’re ready.'};
      else if(route==='/me/sit-waiver'&&state.applicationSubmitted)action={action:'Check eligibility',detail:'Review whether the Secular Income Tithe Waiver applies to you.'};
      else if(step.stepType==='payment'&&step.stepKey==='application_fee'&&state.applicationSubmitted)action={action:'Payment details',detail:state.feeStatus==='needs_follow_up'?'Review the requested payment follow-up.':'Review payment instructions and report your payment.'};
      else if(step.stepType==='background_check'&&state.backgroundStatus==='requested')action={action:'View instructions',detail:'Follow the instructions from your regional background-check provider.',href:'#applicant-background-check'};
      else if(step.stepKey==='uniquely_you'&&step.stepType==='assessment'&&state.applicationSubmitted)action={action:'Open assessment',detail:'Complete your reflection and submit your report for review.'};
      else if(!route&&['content','video','acknowledgement','external_link'].includes(step.stepType)&&!step.complete){
        action=step.stepKey==='approval_process'
          ?{action:'Read what happens next',detail:'Learn how staff coordinates your interview and approvals.'}
          :{action:'Continue learning',detail:null};
      }
      if(action)return {title:step.title,href,sectionKey:section.sectionKey,stepKey:step.stepKey,...action};
    }
  }
  return null;
}
