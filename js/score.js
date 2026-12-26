// Gesture maths. No browser APIs here, so it can be tested with Node.

export const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];

// MediaPipe landmark numbers for the three outer joints of each finger.
const FINGER_POINTS = [[2, 3, 4], [6, 7, 8], [10, 11, 12], [14, 15, 16], [18, 19, 20]];

// Distances are measured in "palm lengths" (wrist to middle knuckle).
const PERFECT = 0.12; // error at or below this counts as a full match
const MISS = 0.6;     // error at or above this counts as no match

export const PASS_SCORE = 80;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => scale(a, 1 / (length(a) || 1));

/**
 * Re-express 21 hand landmarks relative to the palm, so that where the hand is,
 * how big it is and how it is turned no longer matter. Left hands are mirrored
 * so a gesture recorded with one hand can be practised with the other.
 */
export function normalisePose(landmarks, handedness = 'Right') {
  const pts = landmarks.map((p) => [p.x, p.y, p.z]);
  const wrist = pts[0];
  const up = sub(pts[9], wrist);
  const size = length(up) || 1;
  const y = unit(up);
  const across = sub(pts[5], pts[17]);
  const x = unit(sub(across, scale(y, dot(across, y))));
  const z = cross(x, y);
  const mirror = handedness === 'Left' ? -1 : 1;
  return pts.map((p) => {
    const d = sub(p, wrist);
    return [dot(d, x) / size, dot(d, y) / size, (mirror * dot(d, z)) / size];
  });
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Which way the learner should move one finger. */
function hintFor(current, target, points) {
  const tip = points[2];
  const reach = length(current[tip]) - length(target[tip]);
  if (reach > 0.12) return 'bend more';
  if (reach < -0.12) return 'straighten';
  return 'shift sideways';
}

/** `free[f]` marks a finger left to personal style: it is shown but not scored. */
export function compare(current, target, free = []) {
  const fingers = FINGER_POINTS.map((points, f) => {
    const error = points.reduce((s, i) => s + length(sub(current[i], target[i])), 0) / points.length;
    const match = clamp01((MISS - error) / (MISS - PERFECT));
    if (free[f]) return { name: FINGERS[f], match: 1, hint: '' };
    return {
      name: FINGERS[f],
      match,
      hint: match >= 0.8 ? '' : hintFor(current, target, points),
    };
  });
  const scored = fingers.filter((_, f) => !free[f]);
  const matches = (scored.length ? scored : fingers).map((f) => f.match);
  const mean = matches.reduce((a, b) => a + b, 0) / matches.length;
  // The worst finger carries extra weight: four right fingers is still a wrong gesture.
  const score = Math.round(100 * (0.6 * mean + 0.4 * Math.min(...matches)));
  return { score, fingers };
}
