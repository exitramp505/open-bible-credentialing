/** New Ministers Orientation quiz catalog. These definitions control navigation
 * only. Actual quiz availability, grading, and completion are server-enforced. */
export const WHO_WE_ARE_QUIZ_STEPS=Object.freeze([
  "mission_vision_values","heritage_horizons","we_believe"
]);
export const HOW_WE_FUNCTION_QUIZ_STEPS=Object.freeze([
  "governance","partnership_1","partnership_2"
]);
export const HOW_WE_MINISTER_QUIZ_STEPS=Object.freeze([
  "mission_venture_plan","global_missions","connections"
]);
export const ORIENTATION_QUIZ_SECTIONS=Object.freeze({
  orientation_who_we_are:WHO_WE_ARE_QUIZ_STEPS,
  orientation_how_we_function:HOW_WE_FUNCTION_QUIZ_STEPS,
  orientation_how_we_minister:HOW_WE_MINISTER_QUIZ_STEPS
});
export function isOrientationQuizStep(sectionKey,stepKey){
  return Boolean(ORIENTATION_QUIZ_SECTIONS[sectionKey]?.includes(stepKey));
}
export function orientationPrerequisite(section,stepKey){
  const required=ORIENTATION_QUIZ_SECTIONS[section?.sectionKey];
  if(!required||!required.includes(stepKey))return null;
  const ordered=(section.steps||[]).filter(item=>required.includes(item.stepKey));
  for(const lesson of ordered){
    if(lesson.stepKey===stepKey)return null;
    if(!lesson.complete)return lesson;
  }
  return null;
}
// Backwards-compatible wrappers, retained for existing curriculum tests.
export function isWhoWeAreQuizStep(sectionKey,stepKey){
  return sectionKey==="orientation_who_we_are"&&isOrientationQuizStep(sectionKey,stepKey);
}
export function whoWeArePrerequisite(section,stepKey){
  return section?.sectionKey==="orientation_who_we_are"?orientationPrerequisite(section,stepKey):null;
}
