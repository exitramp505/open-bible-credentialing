import {HOLY_SPIRIT_POLICY,MINISTERIAL_POLICIES} from "@shared/ministerial-policies.js";

type Policy = {title:string;summary:string[];sourceLabel:string;sourceUrl:string};

function PolicyContent({policy}:{policy:Policy}){
 return <div className="application-policy-copy">
   <p className="muted application-policy-description">The following overview is for clarity; the full official statement is authoritative.</p>
   {policy.summary.map((paragraph,index)=><p key={index}>{paragraph}</p>)}
   <p><a href={policy.sourceUrl} target="_blank" rel="noopener noreferrer">{policy.sourceLabel} ↗</a></p>
 </div>;
}

export function HolySpiritStatement(){
 return <aside className="application-holy-spirit-statement" aria-label={HOLY_SPIRIT_POLICY.title}>
   <h3>{HOLY_SPIRIT_POLICY.title}</h3>
   <PolicyContent policy={HOLY_SPIRIT_POLICY}/>
 </aside>;
}

export function PolicyReadout({fieldKey}:{fieldKey:string}){
 const policy=MINISTERIAL_POLICIES[fieldKey as keyof typeof MINISTERIAL_POLICIES];
 if(!policy)return null;
 return <details className="application-policy-details">
   <summary>Read: {policy.title}</summary>
   <PolicyContent policy={policy}/>
 </details>;
}
