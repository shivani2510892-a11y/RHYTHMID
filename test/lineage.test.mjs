import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFrameHands, makeLesson, isValidLesson, clarityFor } from '../js/session.js';
import { passOn, familyOf, describeDrift } from '../js/lineage.js';
import { fakeDetection } from './fake-hand.js';

function record(bent = []) {
  const hands = toFrameHands([fakeDetection({ bent })]);
  const frames = Array.from({ length: 61 }, (_, i) => ({ t: i / 15, hands }));
  return { ...makeLesson({ name: 'Phrase', bpm: 60, beats: 4, frames }), thumb: '', teacher: 'Asha' };
}

const original = record();
const second = passOn(original, record(), 'Bala');
const third = passOn(second, record([3]), 'Chitra');

test('an exact copy stays 100% like the original', () => {
  assert.equal(second.lineage.at(-1).similarity, 100);
  assert.match(describeDrift(second.lineage.at(-1)), /close/);
});

test('drift is measured from the original and names the finger', () => {
  const last = third.lineage.at(-1);
  assert.ok(last.similarity < 80, `similarity ${last.similarity}`);
  assert.equal(describeDrift(last), 'The ring finger has become more bent.');
});

test('lessons that share an original merge into one tree', () => {
  const branch = passOn(original, record([1]), 'Devi');
  const family = familyOf(third, [original, third, branch]);
  assert.deepEqual(family.map((n) => [n.teacher, n.depth]), [['Asha', 0], ['Bala', 1], ['Chitra', 2], ['Devi', 1]]);
});

test('passed-on lessons survive import checks, broken ones do not', () => {
  assert.ok(isValidLesson(JSON.parse(JSON.stringify(third))));
  assert.ok(!isValidLesson({ ...third, origin: [] }));
  assert.ok(!isValidLesson({ ...third, lineage: 'x' }));
});

test('music is muffled when far off and clear when matched', () => {
  assert.equal(clarityFor(20), 0);
  assert.equal(clarityFor(90), 1);
});
