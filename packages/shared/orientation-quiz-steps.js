/** The first of the three New Ministers Orientation units.
 * Expand these keys only when the corresponding lesson questions exist in
 * the private quiz bank and are enforced by the server. */
export const WHO_WE_ARE_QUIZ_STEPS=Object.freeze([
  "mission_vision_values","heritage_horizons","we_believe"
]);
export function isWhoWeAreQuizStep(sectionKey,stepKey){
  return sectionKey==="orientation_who_we_are"&&WHO_WE_ARE_QUIZ_STEPS.includes(stepKey);
}
/** Return the first incomplete prerequisite (if any). Recorded completion of
 * an older lesson remains valid when the curriculum is updated. */
export function whoWeArePrerequisite(section,stepKey){
  if(section?.sectionKey!=="orientation_who_we_are")return null;
  const ordered=(section.steps||[]).filter(item=>WHO_WE_ARE_QUIZ_STEPS.includes(item.stepKey));
  for(const lesson of ordered){
    if(lesson.stepKey===stepKey)return null;
    if(!lesson.complete)return lesson;
  }
  return null;
}
