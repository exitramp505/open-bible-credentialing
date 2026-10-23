/**
 * Reflection questions accompany current readings. These do not replace
 * formal affirmation of Open Bible policy in the credential application.
 * Keys are stable across published pathway correction revisions.
 */
export const STATEMENT_REFLECTION_PROMPTS = Object.freeze({
  open_bible_manual: "What did you learn about finding information in the Open Bible Manual? Where would you look for the Statement of Faith?",
  our_statements: "Why do shared beliefs and ministerial standards matter for those serving together in Open Bible?",
  statement_of_faith: "Which part of the Statement of Faith stood out to you, and why?",
  official_statements: "What stood out to you in the Official Statements, or what would you like to understand better?",
  ministerial_standards: "Which expectation in the Ministerial Covenant of Ethics is especially important for your ministry, and why?"
});
export const MIN_REFLECTION_LENGTH = 12;
export const isStatementReflectionStep = (sectionKey,stepKey) =>
  sectionKey==="our_statements" && Object.hasOwn(STATEMENT_REFLECTION_PROMPTS,stepKey);
export const validStatementReflection = value =>
  typeof value==="string" && value.trim().length>=MIN_REFLECTION_LENGTH;
