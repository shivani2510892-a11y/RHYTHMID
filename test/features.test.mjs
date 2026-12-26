import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalisePose, compare } from '../js/score.js';
import { toFrameHands, makeLesson, isValidLesson } from '../js/session.js';
import { passOn, describeDrift } from '../js/lineage.js';
import { alterFinger, makeQuiz } from '../js/quiz.js';
import { fakeHand, fakeDetection } from './fake-hand.js';

const pose = (bent = []) => normalisePose(fakeHand({ bent }));
const ringFree = [false, false, false, true, false];

function record(bent = []) {
  const hands = toFrameHands([fakeDetection({ bent })]);
  const frames = Array.from({ length: 61 }, (_, i) => ({ t: i / 15, hands }));
  return { ...makeLesson({ name: 'Phrase', bpm: 60, beats: 4, frames }), thumb: '', teacher: 'Asha' };
}

test('a free finger does not count, a sacred one still does', () => {
  assert.equal(compare(pose([3]), pose(), ringFree).score, 100);
  assert.ok(compare(pose([1]), pose(), ringFree).score < 80);
});

test('change in a free finger is style, not drift, and the rule is inherited', () => {
  const second = passOn({ ...record(), free: ringFree }, record([3]), 'Bala');
  assert.equal(second.lineage.at(-1).similarity, 100);
  assert.match(describeDrift(second.lineage.at(-1), second.free), /close/);
  assert.deepEqual(second.free, ringFree);
  assert.equal(second.lineage.at(-1).poses.length, 4);
  assert.ok(isValidLesson(JSON.parse(JSON.stringify(second))));
});

test('the quiz changes exactly the finger it asks about', () => {
  for (const shape of [pose(), pose([0, 1, 2, 3, 4])]) {
    for (let finger = 0; finger < 5; finger++) {
      const wrong = compare(alterFinger(shape, finger), shape).fingers.map((f) => f.match < 0.8);
      assert.deepEqual(wrong, [0, 1, 2, 3, 4].map((f) => f === finger), `finger ${finger}`);
    }
  }
});

test('the quiz never asks about a free finger', () => {
  for (let i = 0; i < 20; i++) {
    assert.ok(makeQuiz([pose()], ringFree).every((q) => q.finger !== 3));
  }
});

test('only audio recordings are accepted as teacher voice', () => {
  const lesson = record();
  assert.ok(isValidLesson({ ...lesson, voice: ['data:audio/webm;base64,AA==', '', '', '', ''] }));
  assert.ok(!isValidLesson({ ...lesson, voice: ['https://example.com/a.mp3', '', '', '', ''] }));
  assert.ok(!isValidLesson({ ...lesson, free: [true] }));
});
