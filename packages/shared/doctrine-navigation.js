/**
 * Candidate navigation groups objective questions and the related essay by
 * their original doctrine topic, without changing question IDs or stored order.
 * The source assessment may list essays after all objective questions.
 */
export function doctrineSections(questions) {
  const sections = [];
  const byTopic = new Map();
  for (const question of [...questions].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const topic = String(question.topicKey || question.topicLabel || question.id).trim().toLowerCase();
    let section = byTopic.get(topic);
    if (!section) {
      section = { key: topic, title: question.topicLabel || "Doctrine topic", questions: [] };
      byTopic.set(topic, section);
      sections.push(section);
    }
    section.questions.push(question);
  }
  return sections;
}

/** An honest partial answer counts as attempted, not a forced wrong selection. */
export function doctrineAnswerStatus(question, answer) {
  if (question.questionType === "objective") {
    return (answer?.selectedOptionKeys?.length || 0) > 0 ? "answered" : "unanswered";
  }
  const text = String(answer?.essayText || "").trim();
  if (!text && !answer?.essayOptionKey) return "unanswered";
  if (!answer?.essayOptionKey) return "choose_option";
  if (!text) return "needs_response";
  return "answered";
}

/**
 * Visual question numbers in candidate-facing topic order.
 * These MUST NOT change the database's sort_order or the stable question ID.
 *
 * @template {{ id: string }} Q
 * @param {{ questions: Q[] }[]} sections
 * @returns {Map<string, number>}
 */
export function doctrineDisplayNumbers(sections) {
  const numbers = new Map();
  let index = 0;
  for (const section of sections) {
    for (const question of section.questions) {
      index += 1;
      numbers.set(question.id, index);
    }
  }
  return numbers;
}
