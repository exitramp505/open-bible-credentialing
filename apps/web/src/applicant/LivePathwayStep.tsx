import {useEffect,useMemo,useState} from "react";
import {Link,Navigate,useNavigate,useParams} from "react-router-dom";
import {
  applicantStepPath,
  completeApplicantPathwayStep,
  getApplicantPathway,
  isNativeLearningStep,
  type ApplicantPathway,
  type ApplicantPathwayBlock,
  type ApplicantPathwayStep
} from "../lib/applicantPathway";
import {getLiveAuthSession} from "../lib/liveApplicant";

function text(value:unknown){return String(value||"");}

function ContentBlock({block}:{block:ApplicantPathwayBlock}){
  const content=block.content||{};
  if(block.blockType==="heading")return <h2 className="pathway-content-heading">{text(content.text)}</h2>;
  if(block.blockType==="paragraph")return <p className="pathway-content-paragraph">{text(content.text)}</p>;
  if(block.blockType==="image"){
    const url=text(content.url);
    if(!url)return null;
    return <figure className="pathway-content-media"><img src={url} alt={text(content.alt)}/>{content.alt&&<figcaption>{text(content.alt)}</figcaption>}</figure>;
  }
  if(block.blockType==="video"){
    const url=text(content.url);
    if(!url)return null;
    const direct=/\.(mp4|webm|ogg)(\?.*)?$/i.test(url);
    return <div className="pathway-content-media">
      {direct?<video controls preload="metadata" src={url}/>:<a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer">{text(content.label)||"Watch video"}</a>}
      {direct&&content.label?<p className="muted">{text(content.label)}</p>:null}
    </div>;
  }
  if(block.blockType==="file"||block.blockType==="link"){
    const url=text(content.url);
    if(!url)return null;
    return <p className="pathway-content-link"><a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer">{text(content.label)||(block.blockType==="file"?"Open file":"Open link")}</a></p>;
  }
  if(block.blockType==="callout")return <aside className="pathway-content-callout">{content.title&&<strong>{text(content.title)}</strong>}<p>{text(content.text)}</p></aside>;
  if(block.blockType==="checklist"){
    const items=Array.isArray(content.items)?content.items.map(String):[];
    return <ul className="pathway-content-checklist">{items.map((item,index)=><li key={index}>{item}</li>)}</ul>;
  }
  if(block.blockType==="acknowledgement")return <aside className="pathway-content-acknowledgement"><p>{text(content.text)||"I have reviewed this material."}</p></aside>;
  return null;
}

function nextLearningStep(pathway:ApplicantPathway,current:ApplicantPathwayStep){
  const steps=pathway.sections.flatMap((section)=>section.steps
    .filter(isNativeLearningStep)
    .map((step)=>({sectionKey:section.sectionKey,step})));
  const index=steps.findIndex((item)=>item.step.stepKey===current.stepKey);
  return index>=0?steps[index+1]||null:null;
}

export default function LivePathwayStep(){
  const {sectionKey="",stepKey=""}=useParams();
  const navigate=useNavigate();
  const [pathway,setPathway]=useState<ApplicantPathway|null>(null);
  const [signedIn,setSignedIn]=useState(true);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>{let current=true;void (async()=>{
    try{
      const auth=await getLiveAuthSession();
      if(!current)return;
      if(!auth){setSignedIn(false);return;}
      const next=await getApplicantPathway();
      if(current)setPathway(next);
    }catch(err){if(current)setError(err instanceof Error?err.message:"Could not load this pathway step.");}
    finally{if(current)setLoading(false);}
  })();return()=>{current=false;};},[sectionKey,stepKey]);

  const section=useMemo(()=>pathway?.sections.find((item)=>item.sectionKey===sectionKey)||null,[pathway,sectionKey]);
  const step=useMemo(()=>section?.steps.find((item)=>item.stepKey===stepKey)||null,[section,stepKey]);
  const next=pathway&&step?nextLearningStep(pathway,step):null;
  const buttonLabel=step?.blocks.find((block)=>block.blockType==="acknowledgement")?.content.buttonLabel;

  async function complete(){
    if(!step||!section)return;
    setBusy(true);setError("");
    try{
      await completeApplicantPathwayStep(section.sectionKey,step.stepKey);
      if(next)navigate(applicantStepPath(next.sectionKey,next.step.stepKey));
      else navigate("/me");
    }catch(err){setError(err instanceof Error?err.message:"Could not complete this step.");}
    finally{setBusy(false);}
  }

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(loading)return <div className="wrap page-shell page-form"><p className="muted">Loading pathway content…</p></div>;
  if(!pathway||!section||!step||!isNativeLearningStep(step))return <div className="wrap page-shell page-form"><header className="page-header"><h1>Pathway step</h1></header><div className="errors">{error||"This pathway step is not available."}</div><Link className="btn btn-secondary" to="/me">Back to my pathway</Link></div>;

  return <div className="wrap page-shell page-form applicant-content-page">
    <header className="page-header">
      <Link className="back-link" to="/me">← My pathway</Link>
      <p className="eyebrow">{section.title}</p>
      <h1>{step.title}</h1>
      {step.description&&<p className="lede">{step.description}</p>}
    </header>

    {error&&<div className="errors">{error}</div>}

    <article className="card pathway-content-surface">
      {step.blocks.map((block)=><ContentBlock key={block.id} block={block}/>)}
      {step.externalUrl&&<p className="pathway-content-link"><a className="btn btn-secondary" href={step.externalUrl} target="_blank" rel="noreferrer">Open resource</a></p>}
    </article>

    <div className="pathway-content-completion">
      {step.complete?<span className="inline-status complete">Complete</span>:<span className="muted">When you finish this material, mark the step complete.</span>}
      <button className="btn btn-primary" type="button" disabled={busy} onClick={()=>void complete()}>{busy?"Saving…":text(buttonLabel)||"Mark complete & continue"}</button>
    </div>
  </div>;
}
