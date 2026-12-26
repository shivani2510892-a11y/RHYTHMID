// Movement phrases: how they are built, judged in time and summarised.
// No browser APIs here, so it can be tested with Node.
import { FINGERS, compare, normalisePose } from './score.js';
import { isValidLineage } from './lineage.js';
import { isValidBeat } from './compose.js';

export const PERFECT_SCORE = 85;
export const GOOD_SCORE = 65;

const round = (v) => Math.round(v * 1000) / 1000;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Turn raw tracker output into the small form that is stored and compared. */
export function toFrameHands(detected) {
  return detected.map((hand) => {
    const image = hand.image.map((p) => [round(p.x), round(p.y)]);
    const dx = image[9][0] - image[0][0];
    const dy = image[9][1] - image[0][1];
    const size = Math.hypot(dx, dy) || 1;
    return {
      side: hand.handedness,
      pose: normalisePose(hand.world, hand.handedness).map((p) => p.map(round)),
      image,
      place: image[0],
      point: [round(dx / size), round(dy / size)],
    };
  });
}

/** Compare one learner hand with one teacher hand: shape, direction and place. */
function compareHand(current, target, free) {
  const shape = compare(current.pose, target.pose, free);
  const cosine = current.point[0] * target.point[0] + current.point[1] * target.point[1];
  const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
  const direction = clamp01((1.2 - angle) / 0.85);   // full marks within 20 degrees
  const distance = Math.hypot(current.place[0] - target.place[0], current.place[1] - target.place[1]);
  const place = clamp01((0.4 - distance) / 0.28);    // full marks within 12% of the frame
  // Shape matters most; a wrong direction or place takes away up to 40% each.
  const score = Math.round(shape.score * (0.6 + 0.4 * direction) * (0.6 + 0.4 * place));
  return { score, fingers: shape.fingers, direction, place };
}

const NO_HAND = {
  score: 0,
  direction: 0,
  place: 0,
  fingers: FINGERS.map((name) => ({ name, match: 0, hint: '' })),
};

/** Compare all visible hands with the teacher's hands, in whichever pairing fits best. */
export function compareHands(current, target, free) {
  const pairings = target.length === 1
    ? current.map((hand) => [hand])
    : [[current[0], current[1]], [current[1], current[0]]];
  if (!pairings.length) pairings.push([]);
  let best;
  for (const pairing of pairings) {
    const hands = target.map((t, i) => (pairing[i] ? compareHand(pairing[i], t, free) : NO_HAND));
    const score = Math.round(hands.reduce((s, h) => s + h.score, 0) / hands.length);
    if (!best || score > best.score) best = { score, hands };
  }
  return best;
}

/** How clear the music should sound for a given live match score. */
export const clarityFor = (score) => clamp01((score - 40) / 45);

export const beatSeconds = (lesson) => 60 / lesson.bpm;

/** The teacher's frame nearest to time t, or null if no hand was seen around then. */
export function frameAt(frames, t, tolerance = 0.2) {
  let best = null;
  for (const frame of frames) {
    if (frame.hands.length && (!best || Math.abs(frame.t - t) < Math.abs(best.t - t))) best = frame;
  }
  return best && Math.abs(best.t - t) <= tolerance ? best : null;
}

/** Build a lesson from recorded frames. Returns null if hands were rarely visible. */
export function makeLesson({ name, bpm, beats, frames }) {
  if (!(beats >= 1)) return null;
  const seen = frames.filter((f) => f.hands.length);
  if (seen.length < frames.length * 0.7 || seen.length < beats) return null;
  const two = seen.filter((f) => f.hands.length === 2).length > seen.length / 2;
  const lesson = { id: crypto.randomUUID(), name, bpm, beats, hands: two ? 2 : 1, frames };
  lesson.frames = frames.map((f) => ({ t: f.t, hands: f.hands.slice(0, lesson.hands) }));
  const targets = Array.from({ length: beats }, (_, i) => frameAt(lesson.frames, i * beatSeconds(lesson)));
  return targets.every(Boolean) ? lesson : null;
}

const windowFor = (lesson, speed) => Math.min(0.35, (beatSeconds(lesson) / speed) * 0.45);

/**
 * A timed run through beats [from, to). `add` takes what the camera sees at
 * `time` seconds after the first beat of the range; `due` returns the beats whose
 * time window has closed since the last call.
 */
export function createPerformance(lesson, { speed = 1, from = 0, to = lesson.beats } = {}) {
  const gap = beatSeconds(lesson) / speed;
  const reach = windowFor(lesson, speed);
  let samples = [];
  let next = from;
  const results = [];

  return {
    gap,
    results,
    duration: (to - from - 1) * gap + reach,
    get done() { return next >= to; },
    add(time, hands) {
      samples.push({ time, hands });
    },
    due(time) {
      const judged = [];
      while (next < to && time >= (next - from) * gap + reach) {
        const at = (next - from) * gap;
        const target = frameAt(lesson.frames, next * beatSeconds(lesson));
        const tried = samples
          .filter((s) => Math.abs(s.time - at) <= reach)
          .map((s) => ({ ...compareHands(s.hands, target.hands, lesson.free), offset: s.time - at }));
        const top = Math.max(0, ...tried.map((t) => t.score));
        // Among the near-best moments, take the one closest to the beat.
        const best = tried
          .filter((t) => t.score >= top - 3)
          .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0]
          ?? { ...compareHands([], target.hands), offset: 0 };
        const grade = best.score >= PERFECT_SCORE ? 'perfect' : best.score >= GOOD_SCORE ? 'good' : 'miss';
        const result = { beat: next, grade, ...best };
        results.push(result);
        judged.push(result);
        next++;
        samples = samples.filter((s) => s.time >= at);
      }
      return judged;
    },
  };
}

const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

/** Totals and plain-language advice for a finished run. Rule-based. */
export function summarise(results, free = []) {
  const score = Math.round(average(results.map((r) => r.score)));
  const hands = results.flatMap((r) => r.hands);
  const fingers = FINGERS.map((name, f) => ({
    name,
    match: average(hands.map((h) => h.fingers[f].match)),
  }));
  const landed = results.filter((r) => r.grade !== 'miss');
  const offset = average(landed.map((r) => r.offset));

  let weakest = null;
  for (let start = 0; start < results.length; start += 4) {
    const bar = results.slice(start, start + 4);
    const value = average(bar.map((r) => r.score));
    if (!weakest || value < weakest.score) {
      weakest = { from: bar[0].beat, to: bar.at(-1).beat + 1, score: value };
    }
  }

  const tips = [];
  const worst = [...fingers].filter((_, f) => !free[f]).sort((a, b) => a.match - b.match)[0]
    ?? { match: 1 };
  if (worst.match < 0.75) tips.push(`Your ${worst.name.toLowerCase()} finger drifts most. Watch it on the ghost hand.`);
  if (average(hands.map((h) => h.direction)) < 0.75) tips.push('Check which way your hand points.');
  if (average(hands.map((h) => h.place)) < 0.75) tips.push('Move your hand to where the ghost hand is.');
  if (offset > 0.1) tips.push('You tend to arrive late. Start moving before the beat.');
  if (offset < -0.1) tips.push('You tend to arrive early. Wait for the beat.');
  if (weakest.score < GOOD_SCORE) tips.push(`Loop beats ${weakest.from + 1}–${weakest.to} slowly.`);
  if (!tips.length) tips.push(score >= PERFECT_SCORE ? 'Clean run. Try a faster speed.' : 'Close. Tidy up the hand shapes.');

  return {
    score,
    fingers,
    offset,
    weakest,
    tips,
    counts: {
      perfect: results.filter((r) => r.grade === 'perfect').length,
      good: results.filter((r) => r.grade === 'good').length,
      miss: results.length - landed.length,
    },
  };
}

const isPoint = (p, size) => Array.isArray(p) && p.length === size && p.every(Number.isFinite);
const isPoints = (list, size) => Array.isArray(list) && list.length === 21 && list.every((p) => isPoint(p, size));

const isValidTrack = (t) => (t?.type === 'beat' && isValidBeat(t.beat))
  || (t?.type === 'song' && typeof t.songId === 'string' && typeof t.name === 'string'
    && Number.isFinite(t.offset) && t.offset >= 0 && Number.isFinite(t.bpm));

const isValidVoice = (v) => v === undefined || (Array.isArray(v) && v.length === 5
  && v.every((clip) => clip === '' || (typeof clip === 'string' && clip.startsWith('data:audio/') && clip.length < 400000)));

/** Check that an imported or stored lesson is safe to use. */
export function isValidLesson(l) {
  return Boolean(l)
    && typeof l.id === 'string'
    && typeof l.name === 'string'
    && Number.isFinite(l.bpm) && l.bpm >= 30 && l.bpm <= 120
    && Number.isInteger(l.beats) && l.beats >= 1 && l.beats <= 32
    && (l.hands === 1 || l.hands === 2)
    && (l.thumb === '' || (typeof l.thumb === 'string' && l.thumb.startsWith('data:image/')))
    && (l.track === undefined || isValidTrack(l.track))
    && isValidLineage(l)
    && (l.free === undefined || (Array.isArray(l.free) && l.free.length === 5 && l.free.every((v) => typeof v === 'boolean')))
    && isValidVoice(l.voice)
    && Array.isArray(l.frames) && l.frames.length <= 1000
    && l.frames.every((f) => Number.isFinite(f?.t) && Array.isArray(f.hands) && f.hands.length <= 2
      && f.hands.every((h) => isPoints(h?.pose, 3) && isPoints(h.image, 2)
        && isPoint(h.place, 2) && isPoint(h.point, 2)))
    && Array.from({ length: l.beats }, (_, i) => frameAt(l.frames, i * beatSeconds(l))).every(Boolean);
}
