// Navigation for applicant-owned pathway steps. Dedicated workflows use their
// own routes and completion rules, not the generic "mark lesson complete" RPC.
const NATIVE_ROUTES_BY_TYPE = Object.freeze({
  form: ["/me/application", "/me/references", "/me/sit-waiver", "/me/beneficiary"],
  assessment: ["/me/doctrine"],
  upload: ["/me/uploads"]
});

export function nativeApplicantStepRoute(step) {
  if(step?.stepKey==="life_beneficiary")return "/me/beneficiary";
  const routes = NATIVE_ROUTES_BY_TYPE[step?.stepType] || [];
  const route = String(step?.nativeRoute || "");
  return routes.includes(route) ? route : null;
}

export function isAccessiblePathwayStep(step) {
  return Boolean(nativeApplicantStepRoute(step)) || Boolean(step?.blocks?.length) || Boolean(step?.externalUrl);
}

// Keep the order chosen by the Pathway Builder. Do not silently jump past
// native application/assessment steps just because those have no content blocks.
export function nextApplicantPathwayAction(pathway, sectionKey, stepKey) {
  const items = (pathway?.sections || []).flatMap((section) =>
    (section.steps || []).map((step) => ({ sectionKey: section.sectionKey, step }))
  );
  const index = items.findIndex((item) =>
    item.sectionKey === sectionKey && item.step.stepKey === stepKey
  );
  if (index === -1) return null;
  for (let i = index + 1; i < items.length; i += 1) {
    const { sectionKey: nextSection, step } = items[i];
    if (step.ownerKind && !["applicant", "shared"].includes(step.ownerKind)) continue;
    if (!isAccessiblePathwayStep(step)) continue;
    const nativeRoute = nativeApplicantStepRoute(step);
    return {
      sectionKey: nextSection,
      stepKey: step.stepKey,
      stepType: step.stepType,
      title: step.title,
      route: nativeRoute || `/me/pathway/${encodeURIComponent(nextSection)}/${encodeURIComponent(step.stepKey)}`,
      dedicated: Boolean(nativeRoute)
    };
  }
  return null;
}

export function canApplicantCompleteLearningStep(step) {
  return ["applicant", "shared"].includes(step.ownerKind)
    && ["content", "video", "external_link", "acknowledgement"].includes(step.stepType);
}
