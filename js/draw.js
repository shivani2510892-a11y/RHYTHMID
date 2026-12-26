// Draws the learner's hands and the teacher's "ghost" hands over the video.
const FINGER_BONES = [
  [[0, 1], [1, 2], [2, 3], [3, 4]],
  [[0, 5], [5, 6], [6, 7], [7, 8]],
  [[9, 10], [10, 11], [11, 12]],
  [[13, 14], [14, 15], [15, 16]],
  [[0, 17], [17, 18], [18, 19], [19, 20]],
];

export const matchColour = (match) => `hsl(${Math.round(match * 130)} 85% 55%)`;

function hand(ctx, points, colourFor, width) {
  const { width: w, height: h } = ctx.canvas;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  FINGER_BONES.forEach((bones, f) => {
    ctx.strokeStyle = ctx.fillStyle = colourFor(f);
    for (const [a, b] of bones) {
      ctx.beginPath();
      ctx.moveTo(points[a][0] * w, points[a][1] * h);
      ctx.lineTo(points[b][0] * w, points[b][1] * h);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(points[b][0] * w, points[b][1] * h, width * 0.8, 0, 7);
      ctx.fill();
    }
  });
}

/** Two hand shapes laid over each other, wrists together. */
export function drawShapes(ctx, original, latest) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const place = (pose) => pose.map(([x, y]) => [0.5 + x * 0.24, 0.9 - y * 0.34]);
  hand(ctx, place(original.pose), () => 'rgba(124, 58, 237, 0.55)', 10);
  hand(ctx, place(latest.pose), () => 'rgba(219, 39, 119, 0.85)', 4);
}

/** One hand shape, seen from the front. */
export function drawPose(ctx, pose, colour = '#7c3aed') {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  hand(ctx, pose.map(([x, y]) => [0.5 + x * 0.24, 0.9 - y * 0.34]), () => colour, 8);
}

export function drawScene(ctx, { hands = [], ghost = [], comparison }) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const g of ghost) hand(ctx, g.image, () => 'rgba(255, 255, 255, 0.45)', 12);
  hands.forEach((mine) => {
    // Colour each hand by the closest teacher hand it was compared with.
    const nearest = comparison && ghost.length
      ? ghost
        .map((g, i) => ({ i, d: Math.hypot(g.place[0] - mine.place[0], g.place[1] - mine.place[1]) }))
        .sort((a, b) => a.d - b.d)[0].i
      : null;
    const fingers = nearest === null ? null : comparison.hands[nearest].fingers;
    hand(ctx, mine.image, (f) => (fingers ? matchColour(fingers[f].match) : '#f472b6'), 5);
  });
}
