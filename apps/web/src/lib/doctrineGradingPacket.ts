import {createDoctrineGradingRtf} from "@shared/doctrine-grading-packet.js";
import type {StaffDoctrineAttempt} from "./doctrine";

/** Word/Pages-compatible, editable offline rubric and essay download. */
export function downloadDoctrineGradingPacket(attempt:StaffDoctrineAttempt) {
  const content=createDoctrineGradingRtf(attempt);
  const blob=new Blob([content],{type:"application/rtf"});
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement("a");
  const safeName=(attempt.applicantName||"applicant")
    .normalize("NFKD").replace(/[^a-zA-Z0-9-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,80)||"applicant";
  anchor.href=url;
  anchor.download="Doctrine-Essays-"+safeName+".rtf";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
