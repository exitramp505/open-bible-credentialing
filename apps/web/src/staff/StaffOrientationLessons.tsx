import type {StaffNativeLearningSection} from "../lib/staffNativeLearning";

const PARTS=[
  {key:"orientation_who_we_are",title:"Part 1 · Who We Are"},
  {key:"orientation_how_we_function",title:"Part 2 · How We Function"},
  {key:"orientation_how_we_minister",title:"Part 3 · How We Minister"}
] as const;

/** Staff-only, read-only lesson details. The authorized RPC supplies progress
 * and applicant-authored responses, never private quiz answer keys. */
export default function StaffOrientationLessons({sections}:{sections:StaffNativeLearningSection[]}){
  const listed=PARTS.map(part=>({
    ...part,
    section:sections.find(item=>item.sectionKey===part.key)
  })).filter(part=>part.section);
  const hasLessonDetails=listed.some(part=>Array.isArray(part.section?.lessons));
  if(!hasLessonDetails)return <p className="muted">
    Individual lesson details will appear after the updated orientation records are activated.
  </p>;
  return <div className="staff-orientation-parts">
    {listed.map(part=>{
      const section=part.section!;
      return <section className="staff-orientation-part" key={part.key}>
        <h4>{part.title} <small>{section.completed} of {section.total} completed</small></h4>
        <ol className="staff-orientation-lesson-list">
          {(section.lessons||[]).map(lesson=><li key={lesson.stepKey} className={lesson.complete?"is-complete":""}>
            <span className="staff-orientation-lesson-mark" aria-hidden="true">{lesson.complete?"✓":"○"}</span>
            <div className="staff-orientation-lesson-main">
              <strong>{lesson.title}</strong>
              {lesson.writtenAnswers?.length>0&&<details className="staff-orientation-essay">
                <summary>{lesson.complete?"View written":"View saved draft"} {lesson.writtenAnswers.length===1?"response":"responses"}</summary>
                {lesson.writtenAnswers.map((response,index)=><div key={index} className="staff-orientation-essay-answer">
                  <p className="staff-orientation-essay-question">{response.question}</p>
                  <p className="staff-orientation-essay-text">{response.answer}</p>
                </div>)}
              </details>}
            </div>
            <span className={"staff-orientation-lesson-status"+(lesson.complete?" is-complete":"")}>
              {lesson.complete?"Completed":"Not completed"}
            </span>
          </li>)}
        </ol>
      </section>;
    })}
  </div>;
}
