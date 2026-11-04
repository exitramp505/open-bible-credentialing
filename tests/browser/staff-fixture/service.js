// Isolated service: no real Supabase client, credentials, network, or writes.
const params=new URLSearchParams(location.search);
const role=params.get('role')||'national_administrator';
const user={id:'fixture-staff',email:'staff@example.test'};
const row={applicationId:'sample',displayId:'QA-001',applicantName:'Jordan Morgan',email:'jordan@example.test',workflowState:'active_pathway',credentialTypeCode:'license',credentialTypeName:'Ministerial License',regionId:'east',regionCode:'east',regionName:'Open Bible East',districtId:'district',districtName:'Sample District',pathwayVersionLabel:'2026.1',submittedAt:'2026-10-01T12:00:00Z',updatedAt:'2026-11-01T12:00:00Z',needsDistrict:false,hasOpenException:false,referencesStatus:'completed',doctrineStatus:'completed',backgroundStatus:'complete',sitWaiverStatus:null,packetStatus:null,committeeStatus:null,interviewStatus:null,drOpenCount:0,noteCount:0};
const deny=()=>{throw new Error('Writes are disabled in staff UX fixtures.');};
const reads={
 current_staff_context:{userId:user.id,canManageAccounts:role==='national_administrator',roles:[{role,regionId:role==='national_administrator'?null:'east'}]},
 current_staff_applicant_queue:[row,{...row,applicationId:'routing',applicantName:'Alexandria Verylongfamilyname-Sample',workflowState:'submitted',needsDistrict:true,regionName:'Open Bible Pacific',regionCode:'pacific'},{...row,applicationId:'held',applicantName:'Casey Taylor',workflowState:'on_hold'}],
 current_staff_applicant:{...row,phone:'555-555-0123',gettingAcquaintedAnswers:{},districtOptions:[],credentialTypeOptions:[],history:[{action:'ministerial_application_verified',at:'2026-11-01T12:00:00Z'}]},
 current_staff_applicant_materials:{applicationStatus:'submitted',applicationSubmittedAt:'2026-10-01T12:00:00Z',applicationAnswers:{},documents:[]},
 current_staff_external_verifications:['application','application_fee','uploads','education'].map(key=>({key,status:'verified',recordedBy:'Reviewer',recordedAt:'2026-11-01T12:00:00Z',note:'Evidence reviewed.'})),
 current_staff_applicant_notes:[],
 staff_dr_context:{cases:[],assignees:[],canManage:true,canRed:true,canBoard:true},
 current_account_settings:{name:'Sample Reviewer',email:user.email,isStaff:true},
 current_staff_applicant_learning_progress:['orientation_who_we_are','orientation_how_we_function','orientation_how_we_minister'].map((sectionKey,i)=>({sectionKey,total:3,completed:2,lessons:[{stepKey:'intro'+i,title:'Ministry foundations and shared values',complete:true,writtenAnswers:[{question:'How does this shape your ministry?',answer:'A synthetic reflection for layout review only.'}]},{stepKey:'next'+i,title:'Serving together in the Open Bible family',complete:false,writtenAnswers:[]}]}))
};
export const supabase={
 auth:{getSession:async()=>({data:{session:{user,access_token:'fixture-only'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 rpc:async(name)=>{
  if(params.get('state')==='error'&&name==='current_staff_context')return {data:null,error:new Error('Could not load staff access. Please try again.')};
  if(params.get('state')==='empty'&&name==='current_staff_applicant_queue')return {data:[],error:null};
  if(!(name.startsWith('current_')||name==='staff_dr_context'))return deny();
  return {data:reads[name]??[],error:null};
 },
 storage:{from:()=>({download:async()=>({data:null,error:null}),createSignedUrl:deny})}
};
export const requireSupabase=()=>supabase;
export const isSupabaseConfigured=()=>true;
