/**
 * Presentation-only chunks. Preserve the original question objects, order and keys.
 * @template {{ id: string, questionType: string, sortOrder: number, topicLabel: string }} T
 * @param {T[]} questions
 * @returns {{ key: string, title: string, questions: T[] }[]}
 */
export function doctrineSections(questions) {
  const sections = [];
  for (const question of questions) {
    const previous = sections[sections.length - 1];
    if (question.questionType === "objective" && previous?.questions[0].questionType === "objective" && previous.questions.length < 5) {
      previous.questions.push(question);
      previous.title = `Questions ${previous.questions[0].sortOrder}–${question.sortOrder}`;
    } else {
      sections.push({ key: question.id, title: question.questionType === "essay" ? `${question.topicLabel} · Essay` : `Question ${question.sortOrder}`, questions: [question] });
    }
  }
  return sections;
}
