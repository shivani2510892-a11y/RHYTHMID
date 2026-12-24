import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalisePose, compare, PASS_SCORE } from '../js/score.js';
import {
  toFrameHands, compareHands, makeLesson, createPerformance, summarise, isValidLesson,
} from '../js/session.js';
import { fakeHand, fakeDetection } from './fake-hand.js';

const pose = (hand, side) => normalisePose(hand, side);
const open = pose(fakeHand());

test('position, size and rotation do not change the hand shape', () => {
  const [c, s] = [Math.cos(1.1), Math.sin(1.1)];
  const moved = fakeHand().map((p) => ({
    x: 3 * (c * p.x - s * p.y) + 0.4,
    y: 3 * (s * p.x + c * p.y) - 0.2,
    z: 3 * p.z + 0.1,
  }));
  assert.equal(compare(pose(moved), open).score, 100);
});

test('a mirrored left hand has the same shape as a right hand', () => {
  const left = fakeHand({ bent: [1] }).map((p) => ({ ...p, x: -p.x }));
  assert.equal(compare(pose(left, 'Left'), pose(fakeHand({ bent: [1] }))).score, 100);
});

test('one wrong finger fails and is the one reported', () => {
  const result = compare(pose(fakeHand({ bent: [3] })), open);
  assert.ok(result.score < PASS_SCORE, `score was ${result.score}`);
  assert.deepEqual(result.fingers.filter((f) => f.match < 0.8).map((f) => f.name), ['Ring']);
  assert.equal(result.fingers[3].hint, 'straighten');
});

const hands = (...options) => toFrameHands(options.map(fakeDetection));

test('being in the wrong place or pointing the wrong way lowers the score', () => {
  const target = hands({});
  assert.equal(compareHands(hands({}), target).score, 100);
  assert.ok(compareHands(hands({ x: 0.85 }), target).score < 75);
  assert.ok(compareHands(hands({ turn: 1.5 }), target).score < 75);
  assert.equal(compareHands([], target).score, 0);
});

test('two hands are matched in either order', () => {
  const two = hands({ x: 0.3 }, { x: 0.7, bent: [1], side: 'Left' });
  assert.equal(compareHands([two[1], two[0]], two).score, 100);
  assert.equal(compareHands([two[0]], two).score, 50);
});

// Four beats at 60 bpm: the hand closes one more finger on each beat.
const shapeAt = (t) => ({ bent: [1, 2, 3].slice(0, Math.max(0, Math.round(t))) });
const frames = Array.from({ length: 61 }, (_, i) => ({ t: i / 15, hands: hands(shapeAt(i / 15)) }));
const lesson = { ...makeLesson({ name: 'Close', bpm: 60, beats: 4, frames }), thumb: '' };

function perform(delay, options) {
  const run = createPerformance(lesson, options);
  for (let t = 0; t <= 9; t += 1 / 30) {
    run.add(t, hands(shapeAt((t - delay) * (options?.speed ?? 1))));
    run.due(t);
  }
  assert.ok(run.done);
  return summarise(run.results);
}

test('performing in time scores full marks, also at half speed', () => {
  assert.equal(perform(0).counts.perfect, 4);
  assert.equal(perform(0, { speed: 0.5 }).counts.perfect, 4);
});

test('a slightly late performer is told so', () => {
  const summary = perform(0.7);
  assert.ok(summary.offset > 0.1, `offset was ${summary.offset}`);
  assert.ok(summary.tips.some((t) => t.includes('late')));
});

test('not moving misses the later beats and suggests what to loop', () => {
  const run = createPerformance(lesson);
  for (let t = 0; t <= 4; t += 1 / 30) {
    run.add(t, hands({}));
    run.due(t);
  }
  const summary = summarise(run.results);
  assert.ok(summary.counts.miss >= 2);
  assert.deepEqual([summary.weakest.from, summary.weakest.to], [0, 4]);
});

test('a recording without visible hands is refused', () => {
  const empty = frames.map((f) => ({ t: f.t, hands: [] }));
  assert.equal(makeLesson({ name: 'x', bpm: 60, beats: 4, frames: empty }), null);
});

test('malformed lessons are rejected', () => {
  assert.ok(isValidLesson(lesson));
  assert.ok(!isValidLesson({ ...lesson, frames: [] }));
  assert.ok(!isValidLesson({ ...lesson, bpm: 'fast' }));
  assert.ok(!isValidLesson({ ...lesson, thumb: 'https://example.com/x.png' }));
  assert.ok(!isValidLesson(null));
});
