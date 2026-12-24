// A made-up right hand with 21 landmarks, for testing without a camera.
// `bent` lists the fingers (0 = thumb ... 4 = little) that are curled.
export function fakeHand({ bent = [] } = {}) {
  const bases = [[-0.35, 0.25], [-0.3, 0.9], [0, 1], [0.25, 0.95], [0.48, 0.82]];
  const directions = [[-0.75, 0.66], [-0.12, 0.99], [0, 1], [0.1, 0.99], [0.22, 0.97]];
  const points = [{ x: 0, y: 0, z: 0 }];
  bases.forEach(([bx, by], f) => {
    const [dx, dy] = directions[f];
    points.push({ x: bx, y: by, z: 0 });
    for (let joint = 1; joint <= 3; joint++) {
      const reach = 0.28 * joint;
      points.push(bent.includes(f)
        ? { x: bx + dx * reach * 0.25, y: by + dy * reach * 0.25 - 0.08 * joint, z: 0.16 * joint }
        : { x: bx + dx * reach, y: by + dy * reach, z: 0 });
    }
  });
  return points;
}

// The same hand as the tracker would report it, placed and turned in the frame.
export function fakeDetection({ bent = [], x = 0.5, y = 0.8, turn = 0, side = 'Right' } = {}) {
  const world = fakeHand({ bent });
  if (side === 'Left') world.forEach((p) => { p.x = -p.x; });
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return {
    world,
    handedness: side,
    image: world.map((p) => ({ x: x + 0.18 * (c * p.x + s * p.y), y: y - 0.24 * (c * p.y - s * p.x) })),
  };
}
