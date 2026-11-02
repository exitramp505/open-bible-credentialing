import {adminClient,referenceEmailReady,sendEmail} from "./_reference-server.js";

export async function processDRNotifications({limit=12,notificationId=null}={}){
  if(!referenceEmailReady())throw new Error("Credentialing email delivery is not configured.");
  const supabase=adminClient();
  const {data,error}=await supabase.rpc("server_claim_dr_notifications",{
    p_limit:limit,p_notification_id:notificationId
  });
  if(error)throw error;
  const records=Array.isArray(data)?data:[];
  const outcome=[];
  for(const item of records){
    let messageId="";
    try{
      const link=`https://open-bible-credentialing.netlify.app/staff/dr/${item.caseId}`;
      // Avoid confidential marital history or applicant identity in an email.
      const text=`${item.recipientName||"Hello"},\n\nA confidential credentialing review requires your attention in Open Bible Credentialing.\n\nSign in using your existing account to open your assigned review:\n${link}\n\nIf this case has been reassigned or completed, the link will show your current access.\n\nThank you,\nOpen Bible Credentialing`;
      messageId=await sendEmail({
        to:item.recipientEmail,subject:"Open Bible credentialing — confidential review",
        text,tags:[{name:"purpose",value:"dr-staff-review"}],
        idempotencyKey:`dr-notification-${item.id}`
      });
      const {error:markError}=await supabase.rpc("server_finish_dr_notification",{
        p_notification_id:item.id,p_success:true,p_provider_id:messageId,p_error:null
      });
      if(markError)throw markError;
      outcome.push({id:item.id,sent:true});
    }catch(err){
      // If the provider already accepted this email, its idempotency key
      // prevents a second delivery when database finalization is retried.
      try{
        await supabase.rpc("server_finish_dr_notification",{
          p_notification_id:item.id,p_success:false,p_provider_id:null,
          p_error:err instanceof Error?err.message:"Delivery failed"
        });
      }catch{}
      outcome.push({id:item.id,sent:false});
    }
  }
  return outcome;
}
