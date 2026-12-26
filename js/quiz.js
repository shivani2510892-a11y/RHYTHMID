// Spot the Mistake: copy the teacher's hand, change one finger, ask which.
const CHAINS = [[2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const reach = (pose, a, b) => Math.hypot(pose[a][0] - pose[b][0], pose[a][1] - pose[b][1], pose[a][2] - pose[b][2]);

/** Curl a straight finger, or open a curled one. */
export function alterFinger(pose, finger) {
  const [base, ...joints] = CHAINS[finger];
  const tip = joints.at(-1);
  let length = 0;
  [base, ...joints].reduce((a, b) => { length += reach(pose, a, b); return b; });
  // Straight means unbent and pointing on past the knuckle, not folded back or forward.
  const onward = pose[base].reduce((sum, v, k) => sum + (v - pose[0][k]) * (pose[tip][k] - v), 0)
    / ((reach(pose, 0, base) * reach(pose, base, tip)) || 1);
  const straight = reach(pose, base, tip) > length * 0.75 && onward > 0.6;
  const changed = pose.map((p) => [...p]);
  if (straight) {
    joints.forEach((j) => { changed[j] = pose[base].map((v, k) => v + (pose[j][k] - v) * (finger === 0 ? 0.1 : 0.55)); });
    return changed;
  }
  // Open it: straight out from the wrist, or for the thumb, out to the side of the palm.
  const away = finger === 0 ? [0.75, 0.66, 0] : pose[base].map((v, k) => v - pose[0][k]);
  const size = Math.hypot(...away) || 1;
  let along = 0;
  [base, ...joints].reduce((a, b) => {
    along += reach(pose, a, b);
    changed[b] = pose[base].map((v, k) => v + (away[k] / size) * along);
    return b;
  });
  return changed;
}

/** Five questions, each on a beat with one scored finger changed. */
export function makeQuiz(poses, free = [], random = Math.random) {
  const allowed = [0, 1, 2, 3, 4].filter((f) => !free[f]);
  return Array.from({ length: 5 }, () => {
    const pose = poses[Math.floor(random() * poses.length)];
    const finger = allowed[Math.floor(random() * allowed.length)];
    return { pose, changed: alterFinger(pose, finger), finger };
  });
}
