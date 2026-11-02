// Only synthetic data. No credentials and no mutations or external API calls.
const mode=new URLSearchParams(location.search).get('state');
const step=(stepKey,title,complete=true,stepType='content',nativeRoute=null,ownerKind='applicant')=>({stepKey,title,complete,stepType,nativeRoute,ownerKind,blocks:[{blockType:'paragraph',content:{text:'Sample content'}}]});
export const getLiveAuthSession=async()=>({user:{id:'fixture'}});
export const getLiveApplicantContext=async()=>({applicationId:'fixture',name:'Jordan',applicationFormStatus:'submitted',divorceRemarriage:[]});
export const listLiveUploads=async()=>['photo','resume','transcripts'].map(kind=>({kind}));
export const getApplicantReferenceContext=async()=>({status:'completed',submittedCoreCount:3});
export const getApplicantDoctrineContext=async()=>({attempt:{status:'awaiting_grading'}});
export const getApplicantBackgroundCheck=async()=>({status:mode==='background'?'requested':'not_requested'});
export const reportApplicantBackgroundCheckComplete=async()=>{throw Error('Review fixture does not accept submissions');};
export const getApplicantSitWaiver=async()=>({status:'not_applicable'});
export const getApplicantApplicationFeeStatus=async()=>({status:'reported'});
export const getApplicantUniquelyYou=async()=>({status:'submitted'});
export const getApplicantPathway=async()=>({sections:[
 {sectionKey:'intro',title:'Pathway to Credentials',steps:[step('introduction','Introduction to Pathway to Credentials'),step('levels','Levels of Credentials')]},
 ...['Our Statements','New Ministers Orientation — Who We Are','New Ministers Orientation — How We Function','New Ministers Orientation — How We Minister'].map((title,i)=>({sectionKey:'section'+i,title,steps:[step('reading','Review the reading')]})),
 {sectionKey:'application',title:'Credential Application',steps:[step('application','Application',false,'form','/me/application'),step('application_fee','Application fee',true,'payment')]},
 {sectionKey:'doctrine',title:'Doctrine',steps:[step('doctrine','Doctrinal assessment',false,'assessment','/me/doctrine')]},
 {sectionKey:'information',title:'Information & Forms',steps:[step('uniquely_you','Uniquely You',false,'assessment'),step('background','Background check',false,'background_check')]},
 {sectionKey:'whats_next',title:'What’s Next?',steps:[step('approval_process','Approval Process',mode==='background'),step('staff','Regional approval',false,'content',null,'regional_staff')]}
]});
