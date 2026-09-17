-- Chunk 4 follow-up: cover the question-bank foreign key used by interview plans.

create index if not exists interview_question_assignments_question_key_idx
  on app_private.interview_question_assignments(question_key);
