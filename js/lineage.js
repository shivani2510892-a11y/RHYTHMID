// The Gesture Family Tree: who learned from whom, and how the movement changed.
// No browser APIs here, so it can be tested with Node.
import { FINGERS, compare } from './score.js';

export const MASTERY_SCORE = 75;

const average = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const reachOf = (pose, tip) => Math.hypot(...pose[tip]);
const TIPS = [4, 8, 12, 16, 20];

/** The teacher's hands on each beat: the thing that gets passed on. */
export function beatHands(lesson) {
  return Array.from({ length: lesson.beats }, (_, i) => {
    const t = (i * 60) / lesson.bpm;
    const seen = lesson.frames.filter((f) => f.hands.length);
    const frame = seen.reduce((best, f) => (Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best), seen[0]);
    return frame.hands.map(({ pose, point, place }) => ({ pose, point, place }));
  });
}

/** Shape and direction of one hand against another. Position in the frame is ignored. */
function likeness(a, b, free) {
  const cosine = a.point[0] * b.point[0] + a.point[1] * b.point[1];
  const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
  const direction = Math.min(1, Math.max(0, (1.2 - angle) / 0.85));
  return compare(a.pose, b.pose, free).score * (0.6 + 0.4 * direction);
}

/**
 * How far `now` has moved from `origin` (both from beatHands).
 * reach > 0 means a finger is straighter than it was, < 0 means more bent.
 */
export function measureDrift(now, origin, free) {
  const like = (a, b) => likeness(a, b, free);
  const scores = [];
  const reach = FINGERS.map(() => []);
  let most = { beat: 0, score: Infinity };
  origin.forEach((first, beat) => {
    const later = now[beat] ?? [];
    const swapped = later.length === 2 && first.length === 2
      && like(later[1], first[0]) + like(later[0], first[1])
        > like(later[0], first[0]) + like(later[1], first[1]);
    const ordered = swapped ? [later[1], later[0]] : later;
    const beatScore = average(first.map((hand, i) => (ordered[i] ? like(ordered[i], hand) : 0)));
    scores.push(beatScore);
    if (beatScore < most.score) most = { beat, score: beatScore };
    first.forEach((hand, i) => {
      if (!ordered[i]) return;
      TIPS.forEach((tip, f) => reach[f].push(reachOf(ordered[i].pose, tip) - reachOf(hand.pose, tip)));
    });
  });
  return {
    similarity: Math.round(average(scores)),
    reach: reach.map((r) => Math.round(average(r) * 1000) / 1000),
    beat: most.beat,
  };
}

/** Plain words for a drift measurement. */
export function describeDrift({ similarity, reach }, free = []) {
  const size = reach.map((r, f) => (free[f] ? 0 : Math.abs(r)));
  const f = size.indexOf(Math.max(...size));
  if (size[f] > 0.1) {
    return `The ${FINGERS[f].toLowerCase()} finger has become ${reach[f] < 0 ? 'more bent' : 'straighter'}.`;
  }
  return similarity >= 90 ? 'Still very close to the original.' : 'The shapes have shifted a little overall.';
}

/** The first hand's shape on each beat, kept so changes can be replayed. */
export const posesOf = (beats) => beats.map((hands) => hands[0].pose);

/** Turn a student's new recording into the next generation of `parent`. */
export function passOn(parent, child, teacher) {
  const origin = parent.origin ?? beatHands(parent);
  const lineage = parent.lineage
    ?? [{ id: parent.id, parentId: null, teacher: parent.teacher || 'First teacher', similarity: 100, reach: [0, 0, 0, 0, 0], poses: posesOf(origin) }];
  const now = beatHands(child);
  const { similarity, reach } = measureDrift(now, origin, parent.free);
  return {
    ...child,
    teacher,
    origin,
    ...(parent.free && { free: parent.free }),
    ...(parent.voice && { voice: parent.voice }),
    lineage: [...lineage, { id: child.id, parentId: parent.id, teacher, similarity, reach, poses: posesOf(now) }],
  };
}

/** Merge every lesson that shares an original into one tree, listed depth first. */
export function familyOf(lesson, lessons) {
  if (!lesson.lineage) return [];
  const root = lesson.lineage[0].id;
  const nodes = new Map();
  for (const l of lessons) {
    if (l.lineage?.[0].id === root) l.lineage.forEach((n) => nodes.set(n.id, n));
  }
  const listed = [];
  const visit = (node, depth) => {
    if (listed.some((n) => n.id === node.id)) return;
    listed.push({ ...node, depth });
    for (const next of nodes.values()) if (next.parentId === node.id) visit(next, depth + 1);
  };
  visit(nodes.get(root), 0);
  return listed;
}

const isHand = (h) => Array.isArray(h?.pose) && h.pose.length === 21
  && h.pose.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
  && [h.point, h.place].every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));

const isNode = (n) => typeof n?.id === 'string' && typeof n.teacher === 'string'
  && (n.parentId === null || typeof n.parentId === 'string')
  && (n.poses === undefined || (Array.isArray(n.poses) && n.poses.length <= 32
    && n.poses.every((pose) => isHand({ pose, point: [0, 0], place: [0, 0] }))))
  && Number.isFinite(n.similarity) && Array.isArray(n.reach) && n.reach.length === 5 && n.reach.every(Number.isFinite);

export function isValidLineage(l) {
  if (l.lineage === undefined && l.origin === undefined) return true;
  return Array.isArray(l.lineage) && l.lineage.length >= 2 && l.lineage.length <= 50
    && l.lineage.every(isNode) && l.lineage[0].parentId === null
    && Array.isArray(l.origin) && l.origin.length === l.beats
    && l.origin.every((hands) => Array.isArray(hands) && hands.length >= 1 && hands.length <= 2 && hands.every(isHand));
}
