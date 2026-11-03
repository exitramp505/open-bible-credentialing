import {useEffect,useId,useState,type FormEvent} from "react";
import {
  getApplicantLessonQuiz,submitApplicantLessonQuiz,
  type LessonQuiz,type LessonQuizAnswers,type LessonQuizResult
} from "../lib/applicantLessonQuiz";

/** Short, native verification questions after a lesson. The client never
 * receives correct-answer keys and never marks itself complete. */
export default function ApplicantLessonQuiz({
  sectionKey,stepKey,onPassed
}:{
  sectionKey:string;
  stepKey:string;
  onPassed:()=>void;
}){
  const quizId=useId();
  const [quiz,setQuiz]=useState<LessonQuiz|null>(null);
  const [answers,setAnswers]=useState<LessonQuizAnswers>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState<LessonQuizResult|null>(null);
  useEffect(()=>{
    let live=true;
    setLoading(true);setError("");setQuiz(null);setAnswers({});setFeedback(null);
    void getApplicantLessonQuiz(sectionKey,stepKey)
      .then(result=>{
        if(!live)return;
        setQuiz(result);
        setAnswers(result?.answers&&typeof result.answers==="object"?result.answers:{});
      })
      .catch(err=>{if(live)setError(err instanceof Error?err.message:"Could not load lesson questions.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[sectionKey,stepKey]);

  function update(id:string,value:string|string[]){
    setAnswers(current=>({...current,[id]:value}));
    setFeedback(null);setError("");
  }

  function toggleChoice(id:string,option:string,checked:boolean){
    const selected=Array.isArray(answers[id])?(answers[id] as string[]):[];
    update(id,checked?[...new Set([...selected,option])]:selected.filter(item=>item!==option));
  }

  async function submit(event:FormEvent){
    event.preventDefault();
    if(busy||!quiz)return;
    setBusy(true);setError("");setFeedback(null);
    try{
      const result=await submitApplicantLessonQuiz(sectionKey,stepKey,answers);
      if(result.passed){
        onPassed();
        return;
      }
      setFeedback(result);
    }catch(err){
      setError(err instanceof Error?err.message:"Could not check your answers. Please try again.");
    }finally{setBusy(false);}
  }

  if(loading)return <p className="muted" role="status">Loading lesson questions…</p>;
  if(error&&!quiz)return <div className="pathway-lesson-quiz" role="alert">
    <p className="errors">{error}</p>
    <button className="btn btn-secondary" type="button" onClick={()=>window.location.reload()}>Retry</button>
  </div>;
  if(!quiz||!Array.isArray(quiz.questions)||quiz.questions.length===0)
    return <p className="errors" role="alert">The lesson questions are not available. Please contact your credentialing team.</p>;
  if(quiz.passed)return <div className="pathway-lesson-quiz">
    <strong className="inline-status complete">Lesson check completed</strong>
    <button className="btn btn-primary" type="button" onClick={onPassed}>Continue to next lesson</button>
  </div>;

  const wrong=new Set(feedback?.incorrect||[]);
  const missing=new Set(feedback?.missing||[]);
  return <form className="pathway-lesson-quiz" onSubmit={(event)=>void submit(event)}>
    <div className="pathway-lesson-quiz-head">
      <h2>Check your understanding</h2>
      <p>Answer each question to continue. You can try again.</p>
    </div>
    {quiz.questions.map((question,index)=>{
      const invalid=wrong.has(question.id)||missing.has(question.id);
      const value=answers[question.id];
      const feedbackId=`${quizId}-question-${index+1}-feedback`;
      return <fieldset className={"pathway-lesson-question"+(invalid?" needs-review":"")}
        key={question.id} aria-invalid={invalid||undefined}
        aria-describedby={invalid?feedbackId:undefined}>
        <legend><span className="pathway-lesson-question-number">{index+1}.</span> {question.prompt}</legend>
        {question.type==="multi_select"&&<>
          <p className="pathway-question-hint">Select all that apply.</p>
          <div className="pathway-lesson-options">{(question.options||[]).map(option=>
            <label className="pathway-lesson-option" key={option.id}>
              <input type="checkbox"
                checked={Array.isArray(value)&&value.includes(option.id)}
                onChange={event=>toggleChoice(question.id,option.id,event.target.checked)}/>
              <span>{option.label}</span>
            </label>)}</div>
        </>}
        {question.type==="single_select"&&<div className="pathway-lesson-options">
          {(question.options||[]).map(option=><label className="pathway-lesson-option" key={option.id}>
            <input type="radio" name={"lesson-question-"+question.id} value={option.id}
              checked={value===option.id} onChange={()=>update(question.id,option.id)}/>
            <span>{option.label}</span>
          </label>)}
        </div>}
        {question.type==="open_response"&&<>
          <label className="pathway-question-hint" htmlFor={"lesson-answer-"+question.id}>
            Write a short response in your own words.
          </label>
          <textarea id={"lesson-answer-"+question.id} rows={3} maxLength={4000}
            value={typeof value==="string"?value:""}
            placeholder="Your response…"
            onChange={event=>update(question.id,event.target.value)}/>
        </>}
        {invalid&&<p className="pathway-question-feedback" role="status" id={feedbackId}>
          {missing.has(question.id)
            ? question.type==="open_response"?"Please write a short response before continuing.":"Select at least one answer before continuing."
            : "Review this answer and try again."}
        </p>}
      </fieldset>;
    })}
    {feedback&&!feedback.passed&&<p className="pathway-quiz-feedback" role="status">
      Some questions still need attention. Review the highlighted items, then check your answers again.
    </p>}
    {error&&<p className="errors" role="alert">{error}</p>}
    <button className="btn btn-primary" type="submit" disabled={busy}>
      {busy?"Checking answers…":"Check answers & continue"}
    </button>
  </form>;
}
