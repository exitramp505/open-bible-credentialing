import {referenceTemplate,validateReferenceAnswers,visibleReferenceQuestion} from "./references.js";

// Presentation only. The source templates, question keys, eligibility rules,
// backend validation, respondent identity and scoring remain unchanged.
const MINISTRY_ABILITIES=[
  "ministryOneOnOne","worshipLeadership","preaching","scriptureInPreaching",
  "teaching","pastoralCare","administration","worksWithOthers","initiativeLeadership"
];
const CHARACTER_AND_CALL=[
  "emotionalStability","judgmentDiscretion","appearanceHabits","devotionToMinistry",
  "reliabilityIntegrity","cheerfulDisposition","scriptureUnderstanding",
  "positiveInfluence","vocationalCall"
];
const PERSONAL_FINISH=["additionalComments","respondentTitle","certificationName","initials"];
const group=(key,title,description,keys)=>({key,title,description,keys});

const GROUPS={
  reference_pastor:[
    group("relationship","Your relationship","Help us understand how you know the applicant.",[
      "relationshipCapacity","yearsKnown","relatedToApplicant","relationshipToApplicant"
    ]),
    group("ministry","Ministry abilities","Use the same 1–10 scale throughout. Rate only what you have personally observed.",MINISTRY_ABILITIES),
    group("character","Character & leadership","Consider the applicant's character, judgment, reliability, and sense of calling.",CHARACTER_AND_CALL),
    group("pastoral","Pastoral observations","Share your perspective on spiritual maturity, ministry experience, and personal conduct.",[
      "successfulMinistry","familyConcerns","familyConcernsExplanation","spiritualMaturity",
      "churchFinancialResponsibility","personalFinancialResponsibility","moralEthicalConduct",
      "physicalHealth","emotionalHealth","pastorExplanation"
    ]),
    group("conclusion","Recommendation & signature","Give your overall recommendation and identify yourself before sending.",[
      "restrictionConcern","restrictionExplanation","recommendation",...PERSONAL_FINISH
    ])
  ],
  reference_individual:[
    group("relationship","Your relationship","First, tell us how you know the applicant.",["relationshipCapacity","yearsKnown"]),
    group("ministry","Ministry abilities","Rate only ministry abilities you have personally observed.",MINISTRY_ABILITIES),
    group("character","Character & leadership","Consider the applicant's conduct, character, and calling.",CHARACTER_AND_CALL),
    group("conclusion","Recommendation & signature","Share any concerns, your overall recommendation, and your name.",[
      "restrictionConcern","restrictionExplanation","recommendation",...PERSONAL_FINISH
    ])
  ],
  reference_employer:[
    group("employment","Employment relationship","Tell us about the applicant's role and work history.",[
      "relationshipCapacity","positionHeld","stillEmployed","involuntaryEnding","wouldRehire","rehireExplanation"
    ]),
    group("work","Work & leadership","Reflect on the work habits and character traits you observed.",[
      "emotionalStability","worksWithOthers","judgmentDiscretion","appearanceHabits",
      "initiativeLeadership","reliabilityIntegrity","cheerfulDisposition","positiveInfluence"
    ]),
    group("concerns","Concerns & context","Please share any relevant concerns that credentialing leaders should understand.",[
      "restrictionConcern","restrictionExplanation","employerConcernExplanation"
    ]),
    group("conclusion","Recommendation & signature","Provide your recommendation, any additional observations, and your name.",[
      "recommendation",...PERSONAL_FINISH
    ])
  ],
  reference_denomination:[
    group("history","Credential history","Confirm the applicant's credentials with your organization.",[
      "credentialTypeAndDate","otherCredentialHistory","otherCredentialExplanation"
    ]),
    group("standing","Standing & accountability","Tell us about ministerial standing, discipline, and any restrictions.",[
      "goodStanding","goodStandingExplanation","disciplineRestoration","disciplineExplanation",
      "restrictionConcern","restrictionExplanation"
    ]),
    group("ministry","Calling & leadership","Consider the applicant's calling and response to leadership.",[
      "vocationalCall","accountability"
    ]),
    group("conclusion","Recommendation & signature","Give your recommendation and sign the confidential reference.",[
      "recommendation",...PERSONAL_FINISH
    ])
  ]
};

export const UNOBSERVED_RATING="not_observed";

export function referenceSections(templateKey){
  const template=referenceTemplate(templateKey);
  const questionsByKey=new Map(template.questions.map(question=>[question.key,question]));
  const assigned=new Set();
  const groups=(GROUPS[template.key]||GROUPS.reference_individual).map(spec=>{
    const questions=spec.keys.map(key=>questionsByKey.get(key)).filter(question=>{
      if(!question||assigned.has(question.key))return false;
      assigned.add(question.key);
      return true;
    });
    return {key:spec.key,title:spec.title,description:spec.description,questions};
  }).filter(section=>section.questions.length);
  // Newly added server questions must never be silently hidden by an older UI.
  const remaining=template.questions.filter(question=>!assigned.has(question.key));
  if(remaining.length)groups.splice(Math.max(0,groups.length-1),0,{
    key:"additional",title:"Additional questions",
    description:"Please complete these additional questions.",questions:remaining
  });
  return groups;
}

export function referenceSubmissionAnswers(templateKey,answers){
  const output={};
  for(const question of referenceTemplate(templateKey).questions){
    if(!visibleReferenceQuestion(question,answers))continue;
    const value=answers?.[question.key];
    if(value===undefined||value===null)continue;
    output[question.key]=question.type==="rating"&&value===UNOBSERVED_RATING?"":value;
  }
  return output;
}

export function referenceSectionErrors(templateKey,answers,section){
  // A skipped 1-10 scale item must be an intentional "not observed" choice,
  // not an accidentally empty answer. Keep the stored/source schema unchanged:
  // the explicit not-observed choice still becomes an unscored blank on submit.
  const ratingsToChoose=section.questions
    .filter(question=>question.type==="rating" && visibleReferenceQuestion(question,answers))
    .filter(question=>{
      const value=answers?.[question.key];
      return value===null || value===undefined || value==="";
    })
    .map(question=>`${question.label} needs a rating or "I haven't observed this".`);
  const submitted=referenceSubmissionAnswers(templateKey,answers);
  const validation=validateReferenceAnswers(templateKey,submitted)
    .filter(error=>section.questions.some(question=>error.startsWith(question.label+" ")));
  return [...ratingsToChoose,...validation];
}
