import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBeats } from '../js/beat.js';
import { beatFromScene, beatFromLyrics, syllables, sceneFor, isValidBeat } from '../js/compose.js';

const RATE = 22050;

function clicks(bpm, offset, seconds = 12) {
  const samples = new Float32Array(RATE * seconds);
  for (let t = offset; t < seconds; t += 60 / bpm) {
    const start = Math.round(t * RATE);
    for (let i = 0; i < 600 && start + i < samples.length; i++) {
      samples[start + i] = Math.sin(i * 0.3) * (1 - i / 600);
    }
  }
  return samples;
}

for (const bpm of [80, 100, 120, 140]) {
  test(`finds ${bpm} beats a minute and where they fall`, () => {
    const found = detectBeats(clicks(bpm, 0.3), RATE);
    assert.ok(Math.abs(found.bpm - bpm) <= 1, `found ${found.bpm}`);
    const gap = 60 / bpm;
    const error = Math.abs(((found.offset - 0.3 + gap * 1.5) % gap) - gap * 0.5);
    assert.ok(error < 0.07, `offset ${found.offset}`);
  });
}

test('silence has no beat', () => {
  assert.equal(detectBeats(new Float32Array(RATE * 8), RATE), null);
});

test('a scene gives a repeatable beat, and another seed a different one', () => {
  assert.equal(sceneFor('a quiet temple at sunrise'), 'calm');
  const first = beatFromScene('wedding celebration', 1);
  assert.ok(isValidBeat(first));
  assert.deepEqual(beatFromScene('wedding celebration', 1), first);
  assert.notDeepEqual(beatFromScene('wedding celebration', 2).bars, first.bars);
});

test('lyrics become one bar a line with a note per syllable', () => {
  assert.equal(syllables('river').length, 2);
  assert.equal(syllables('dance').length, 1);
  const beat = beatFromLyrics('dance with me\n\nunder the moon', 90);
  assert.ok(isValidBeat(beat));
  assert.equal(beat.bars.length, 2);
  assert.equal(beat.bars[0].notes.filter(Boolean).length, 3);
  assert.equal(beatFromLyrics('  \n ', 90), null);
});
