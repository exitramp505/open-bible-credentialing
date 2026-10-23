import test from 'node:test';
import assert from 'node:assert/strict';
import { doctrineSections } from '../packages/shared/doctrine-navigation.js';

test('assessment navigation keeps all 29 questions in order without changing server identities or responses', () => {
  const questions = Array.from({ length: 29 }, (_, i) => Object.freeze({ id: `q${i}`, questionKey: `key${i}`, sortOrder: i + 1, topicLabel: `Topic ${i}`, questionType: i < 21 ? 'objective' : 'essay', response: { essayText: 'saved draft' } }));
  const sections = doctrineSections(Object.freeze(questions));
  assert.equal(sections.length, 13);
  assert.deepEqual(sections.flatMap(section => section.questions), questions);
  sections.flatMap(section => section.questions).forEach((question, i) => assert.equal(question, questions[i]));
  assert(sections.every(section => section.questions.length <= 5));
  assert(sections.filter(section => section.questions[0].questionType === 'essay').every(section => section.questions.length === 1));
  assert.equal(new Set(sections.map(section => section.key)).size, sections.length);
});

test('navigation handles empty and interleaved question sets without moving questions between types', () => {
  assert.deepEqual(doctrineSections([]), []);
  const questions = ['objective','essay','objective'].map((questionType,i) => ({id:String(i),sortOrder:i+1,topicLabel:'Shared topic',questionType}));
  assert.equal(doctrineSections(questions).length, 3);
  assert.deepEqual(doctrineSections(questions).flatMap(section => section.questions), questions);
});
