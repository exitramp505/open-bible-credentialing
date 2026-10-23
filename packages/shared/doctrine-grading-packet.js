/**
 * Offline, editable grader packet. No stored question IDs, application codes,
 * objective answer keys or existing staff scores are exported.
 * Source content comes exclusively from an authorized staff doctrine RPC.
 */
function escapeRtf(value) {
  const input=String(value ?? "");
  let output="";
  for(let i=0;i<input.length;i++){
    const code=input.charCodeAt(i),char=input[i];
    if(char==="\\")output+="\\\\";
    else if(char==="{")output+="\\{";
    else if(char==="}")output+="\\}";
    else if(char==="\n")output+="\\line ";
    else if(char==="\r")continue;
    else if(code>=32&&code<=126)output+=char;
    else output+="\\u"+(code>32767?code-65536:code)+"?";
  }
  return output;
}
function text(value){return escapeRtf(value);}
function line(value){return "{\\pard\\sa90\\sl260 "+text(value)+"\\par}\n";}
function heading(value){return "{\\pard\\sb240\\sa120\\b\\fs27 "+text(value)+"\\b0\\fs22\\par}\n";}
function label(value){return "{\\pard\\sb100\\sa50\\b "+text(value)+"\\b0\\par}\n";}
export function doctrinePacketEssays(attempt){
  return (attempt?.questions||[])
    .filter(q=>q.questionType==="essay")
    .sort((a,b)=>a.sortOrder-b.sortOrder)
    .map((q,index)=>({
      number:index+1,
      topic:q.topicLabel||"Doctrine",
      prompt:q.options.find(option=>option.key===q.response?.essayOptionKey)?.text||q.prompt||"No essay option selected",
      response:q.response?.essayText?.trim()||"No response provided.",
      rubric:q.rubric?.trim()||"No approved rubric is available for this essay option."
    }));
}
export function createDoctrineGradingRtf(attempt) {
  const essays=doctrinePacketEssays(attempt);
  if(!attempt||attempt.status==="in_progress"||!attempt.submittedAt||essays.length===0){
    throw new Error("A submitted doctrine attempt is required to export a grading packet.");
  }
  const date=new Date(attempt.submittedAt);
  const submitted=Number.isNaN(date.getTime())?"Submitted":date.toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric"});
  let out="{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}{\\colortbl ;\\red38\\green60\\blue70;\\red165\\green100\\blue18;}\\viewkind4\\uc1\\paperw12240\\paperh15840\\margl1170\\margr1170\\margt1000\\margb1000\\f0\\fs22\n";
  out+="{\\pard\\qc\\b\\cf1\\fs20 OPEN BIBLE CHURCHES - EAST REGION\\b0\\par}\n";
  out+="{\\pard\\qc\\sb120\\sa110\\b\\fs36 Doctrinal Assessment\\b0\\par}\n";
  out+="{\\pard\\qc\\sa230\\fs24 ESSAY GRADING PACKET\\par}\n";
  out+=line("Applicant: "+attempt.applicantName);
  out+=line("Attempt: "+attempt.attemptNumber+"   |   Submitted: "+submitted);
  out+=line("Assessment format: "+(attempt.mode==="oral"?"Oral / accommodated":"Written"));
  out+=heading("Instructions for the reviewer");
  out+=line("Confidential credentialing material. Share only with an authorized evaluator; return the graded packet to credentialing staff.");
  out+=line("Review the eight essay responses and the question-specific rubric shown with each. Score each response from 1 to 7.");
  out+=line("Evaluate first for doctrinal alignment with Open Bible doctrine; second for clear articulation of belief; third for completeness. Do not base essay marks solely on style or length.");
  out+=line("If an essay was not answered, assign a score of 1. Record the reason for any doctrinal concern, even when a numeric score is otherwise adequate.");
  out+=line("Enter a score for each essay and record notes for the credentialing staff. Scoring on this copy does not automatically update the online record.");
  out+=heading("Essay responses and rubric");
  for(const essay of essays){
    out+=heading(essay.number+". "+essay.topic);
    out+=label("Selected essay question");out+=line(essay.prompt);
    out+=label("Applicant response");out+=line(essay.response);
    out+=label("Grading rubric / expectations");out+=line(essay.rubric);
    out+=line("Score: ______ / 7     Doctrinal concern: [  ] Yes   [  ] No");
    out+=line("Reviewer comments: ___________________________________________________");
    out+=line("_______________________________________________________________________");
    out+=line("_______________________________________________________________________");
  }
  out+=heading("Reviewer summary");
  out+=line("Total essay score: ______ / "+(essays.length*7));
  out+=line("Reviewer name: __________________________________    Date: ______________");
  out+=line("Overall comments: ____________________________________________________");
  out+=line("_______________________________________________________________________");
  return out+"}";
}
