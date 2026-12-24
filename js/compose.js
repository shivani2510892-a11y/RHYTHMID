// Makes beats from a described scene or from lyrics. Rule-based and pure.

// A bar is 16 steps. Drum rows are strings ('x' = hit); notes are MIDI numbers (0 = rest).
const SCENES = {
  calm: { words: ['calm', 'peace', 'meditat', 'sleep', 'gentle', 'river', 'morning', 'sunrise', 'temple'], bpm: 70, kick: [0], snare: [], hat: [4, 12], scale: [60, 62, 64, 67, 69], density: 0.3 },
  festive: { words: ['festiv', 'wedding', 'celebrat', 'party', 'happy', 'joy', 'diwali', 'holi', 'dance'], bpm: 120, kick: [0, 3, 8, 11], snare: [4, 12, 14], hat: [0, 2, 4, 6, 8, 10, 12, 14], scale: [60, 64, 67, 69, 72], density: 0.6 },
  battle: { words: ['battle', 'war', 'fight', 'power', 'storm', 'warrior', 'anger', 'chase'], bpm: 140, kick: [0, 2, 8, 10, 11], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 13, 14, 15], scale: [57, 60, 62, 63, 64], density: 0.5 },
  rain: { words: ['rain', 'monsoon', 'sea', 'ocean', 'forest', 'nature', 'wind'], bpm: 85, kick: [0, 10], snare: [12], hat: [1, 3, 6, 7, 9, 13, 15], scale: [62, 64, 67, 69, 71], density: 0.45 },
  longing: { words: ['sad', 'long', 'miss', 'lonely', 'farewell', 'night', 'moon', 'love'], bpm: 75, kick: [0, 7], snare: [8], hat: [2, 6, 10, 14], scale: [57, 60, 62, 64, 65], density: 0.4 },
};

export const SCENE_NAMES = Object.keys(SCENES);

/** Small repeatable random generator, so the same seed gives the same beat. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7);
const row = (hits) => Array.from({ length: 16 }, (_, i) => (hits.includes(i) ? 'x' : '.')).join('');

export function sceneFor(text) {
  const lower = text.toLowerCase();
  return SCENE_NAMES.find((name) => SCENES[name].words.some((w) => new RegExp(`\\b${w}`).test(lower)))
    ?? SCENE_NAMES[hash(lower) % SCENE_NAMES.length];
}

/** A two-bar beat for a described scene. Another seed gives a similar, not identical, beat. */
export function beatFromScene(description, seed = 1) {
  const name = sceneFor(description);
  const scene = SCENES[name];
  const next = random(hash(description.toLowerCase()) + seed * 7919);
  const vary = (hits, add, drop) => row(Array.from({ length: 16 }, (_, i) => i)
    .filter((i) => (hits.includes(i) ? i === 0 || next() > drop : next() < add)));
  const bar = () => ({
    kick: vary(scene.kick, 0.04, 0.15),
    snare: vary(scene.snare, 0.03, 0.1),
    hat: vary(scene.hat, 0.08, 0.2),
    notes: Array.from({ length: 16 }, (_, i) => (i % 2 === 0 && next() < scene.density
      ? scene.scale[Math.floor(next() * scene.scale.length)] : 0)),
  });
  return { bpm: scene.bpm, scene: name, bars: [bar(), bar()] };
}

/** Rough syllable split that works for English and romanised Indian languages. */
export function syllables(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return [];
  if (w.length > 3 && /[^aeiouyl]e$/.test(w)) w = w.slice(0, -1); // silent final e
  return w.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$|[^aeiouy](?=[^aeiouy]))?/g) ?? [w];
}

const VOWEL_NOTE = { a: 60, e: 64, i: 67, o: 62, u: 57, y: 69 };

/** One bar per lyric line: each syllable becomes a tune note, spread over the bar. */
export function beatFromLyrics(lyrics, bpm = 90) {
  const lines = lyrics.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 16);
  const bars = lines.map((line) => {
    const parts = line.split(/\s+/).flatMap((word) => syllables(word).map((s, i) => ({ s, stress: i === 0 })))
      .slice(0, 16);
    if (!parts.length) return null;
    const notes = Array(16).fill(0);
    const stressed = [];
    parts.forEach((p, i) => {
      const step = Math.floor((i * 16) / parts.length);
      notes[step] = VOWEL_NOTE[p.s.match(/[aeiouy]/)?.[0] ?? 'a'];
      if (p.stress) stressed.push(step);
    });
    return {
      text: line,
      syllables: parts.length,
      kick: row([0, 8, ...stressed.filter((s) => s % 4 === 0)]),
      snare: row([4, 12]),
      hat: row(stressed),
      notes,
    };
  }).filter(Boolean);
  return bars.length ? { bpm, bars } : null;
}

const isRow = (r) => typeof r === 'string' && /^[x.]{16}$/.test(r);

export function isValidBeat(b) {
  return Boolean(b) && Number.isFinite(b.bpm) && b.bpm >= 30 && b.bpm <= 200
    && Array.isArray(b.bars) && b.bars.length >= 1 && b.bars.length <= 16
    && b.bars.every((bar) => bar && isRow(bar.kick) && isRow(bar.snare) && isRow(bar.hat)
      && Array.isArray(bar.notes) && bar.notes.length === 16
      && bar.notes.every((n) => Number.isInteger(n) && n >= 0 && n <= 100));
}
