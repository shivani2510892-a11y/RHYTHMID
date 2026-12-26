import { FINGERS, PASS_SCORE } from './score.js';
import {
  toFrameHands, compareHands, frameAt, beatSeconds, makeLesson, createPerformance,
  summarise, isValidLesson, clarityFor,
} from './session.js';
import { MASTERY_SCORE, passOn, familyOf, beatHands, describeDrift, measureDrift, posesOf } from './lineage.js';
import { makeQuiz } from './quiz.js';
import { drawPose } from './draw.js';
import { beatFromScene } from './compose.js';
import { createSound } from './sound.js';
import { startCamera } from './camera.js';
import { drawScene, drawShapes, matchColour } from './draw.js';
import { loadLessons, saveLessons, loadRuns, saveRuns, loadStarterLessons } from './store.js';
import { currentUser, signOut } from './auth.js';
import { createPlayer } from './player.js';
import { initMusic } from './music-ui.js';

if (!currentUser()) location.replace('login.html');

const COUNT_IN = 4;
const HOLD_MS = 700;

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('overlay').getContext('2d');
const sound = createSound();
const player = createPlayer();

let lessons = loadLessons();
let starters = [];
let runs = loadRuns();
let cameraState = 'off';   // off | loading | on
let activity = null;       // what the studio is doing: record, learn or perform
let hands = [];            // latest hands seen by the camera
let lastRun = null;        // { lesson, options } for "Perform again"
let lastSpoken = 0;

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function show(view) {
  player.stop();
  $('tabs').hidden = view !== 'home';
  cancelAnimationFrame(lapse);
  for (const id of ['home', 'music', 'studio', 'results', 'tree', 'quiz', 'settings']) $(id).hidden = id !== view;
}

function message(text) {
  $('message').textContent = text;
  $('message').hidden = !text;
}

function meters(fingers) {
  [...$('fingers').children].forEach((card, f) => {
    const bar = card.querySelector('b');
    bar.style.width = `${Math.round((fingers?.[f] ?? 0) * 100)}%`;
    bar.style.background = matchColour(fingers?.[f] ?? 0);
  });
}

/** The worst match of each finger across the teacher's hands. */
const fingerMatches = (comparison) => FINGERS.map((_, f) => Math.min(...comparison.hands.map((h) => h.fingers[f].match)));

function hint(text, speak = false) {
  if ($('hint').textContent !== text) $('hint').textContent = text;
  const now = performance.now();
  if (speak && $('speak').checked && now - lastSpoken > 3500) {
    lastSpoken = now;
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }
}

const timeline = (box, count) => box.replaceChildren(...Array.from({ length: count }, () => element('i')));
const markBeat = (index) => [...$('timeline').children].forEach((c, i) => c.classList.toggle('now', i === index));

// ---------- Studio ----------

async function openStudio(title, next) {
  message('');
  sound.unlock();
  show('studio');
  $('title').textContent = title;
  $('score').textContent = '–';
  $('big').textContent = '';
  $('timeline').replaceChildren();
  meters(null);
  const request = { kind: 'waiting' };
  activity = request;
  if (cameraState !== 'on') {
    hint('Loading the camera and hand tracker. Allow camera access when asked.');
    if (cameraState === 'loading') { pending = { request, next }; return; }
    cameraState = 'loading';
    pending = { request, next };
    try {
      await startCamera(video, see);
      cameraState = 'on';
    } catch (error) {
      cameraState = 'off';
      hint(`Could not start: ${error.message}. Check your connection and camera permission, then try again.`);
      return;
    }
    ({ next } = pending);
    if (activity !== pending.request) return;
  }
  next();
}
let pending = null;

function leave() {
  activity = null;
  speechSynthesis.cancel();
  renderHome();
  show('home');
}

// ---------- Teach ----------

/** Start the lesson's backing music so its first beat lands after the count-in. */
function backing(track, { delay, duration, speed = 1, skip = 0 }) {
  if (!track) return;
  if (track.type === 'beat') {
    player.play({ beat: track.beat, delay, duration, speed });
    return;
  }
  const song = music.songBuffer(track.songId);
  if (!song) {
    message(`The song “${track.name}” is not on this device, so you will hear ticks only.`);
    return;
  }
  const mine = activity;
  song.then((buffer) => {
    // Decoding takes a moment, so only start if we are still on the same activity.
    if (activity !== mine) return;
    const wait = mine.start - performance.now() / 1000;
    player.play({ song: buffer, offset: track.offset + skip + Math.max(0, -wait) * speed, delay: Math.max(0, wait), duration, speed });
  });
}

function record({ name, bpm, beats, track, parent }) {
  openStudio(`${parent ? 'Passing on' : 'Teaching'}: ${name}`, () => {
    const gap = 60 / bpm;
    timeline($('timeline'), beats);
    hint(parent ? 'From memory: perform the phrase as you would teach it.' : 'Get ready. Show one movement on each tick.');
    activity = {
      kind: 'record', name, bpm, beats, gap, track, parent,
      start: performance.now() / 1000 + COUNT_IN * gap,
      tick: -COUNT_IN, frames: [], thumb: '',
    };
    backing(track, { delay: COUNT_IN * gap, duration: beats * gap });
  });
}

function snapshot() {
  if (!video.videoWidth) return '';
  const small = element('canvas', { width: 160, height: 120 });
  small.getContext('2d').drawImage(video, 0, 0, 160, 120);
  return small.toDataURL('image/jpeg', 0.7);
}

function tickRecord(a, t) {
  const beat = Math.floor(t / a.gap);
  while (a.tick <= Math.min(beat, a.beats - 1)) {
    if (!a.track || a.tick < 0) sound.tick(a.tick === 0);
    markBeat(a.tick);
    a.tick++;
  }
  $('big').textContent = t < 0 ? Math.ceil(-t / a.gap) : '';
  if (t >= 0) {
    hint('Recording…');
    if (!a.thumb && hands.length) a.thumb = snapshot();
  }
  if (t < (a.beats - 1) * a.gap + 0.3) return;

  activity = null;
  player.stop();
  let lesson = makeLesson(a);
  if (!lesson) {
    hint('I could not see your hands on every beat. Go back and try again in better light.');
    return;
  }
  lesson.thumb = a.thumb;
  if (a.track) lesson.track = a.track;
  lesson.teacher = currentUser().name;
  if (a.parent) lesson = passOn(a.parent, lesson, lesson.teacher);
  lessons.push(lesson);
  const saved = saveLessons(lessons);
  leave();
  if (!saved) message('This browser is out of space. Export the lesson now to keep it.');
  else if (a.parent) message(`Passed on. ${describeDrift(lesson.lineage.at(-1), lesson.free)}`);
  else message(`Saved “${lesson.name}”. Now try learning it.`);
  $('teach').reset();
  $('bpm').disabled = false;
  if (a.parent) showTree(lesson);
}

// ---------- Learn step by step ----------

function learn(lesson) {
  openStudio(`Learning: ${lesson.name}`, () => {
    timeline($('timeline'), lesson.beats);
    activity = { kind: 'learn', lesson, step: 0, holdFrom: null, beat: 0, nextNote: 0 };
    markBeat(0);
  });
}

const stepTarget = (a) => frameAt(a.lesson.frames, a.step * beatSeconds(a.lesson)).hands;

function tickLearn(a, now) {
  if (!hands.length) {
    a.holdFrom = null;
    meters(null);
    $('score').textContent = '–';
    hint('Show your hand and copy the ghost.');
    return;
  }
  const comparison = compareHands(hands, stepTarget(a), a.lesson.free);
  const matches = fingerMatches(comparison);
  meters(matches);
  $('score').textContent = comparison.score;

  // Five beats, one per finger, then a short rest.
  if (now >= a.nextNote) {
    const finger = a.beat++ % 7;
    if (finger < 5) sound.finger(finger, matches[finger]);
    a.nextNote = now + 0.26;
  }

  if (comparison.score < PASS_SCORE) {
    a.holdFrom = null;
    const worst = matches.indexOf(Math.min(...matches));
    const advice = comparison.hands.map((h) => h.fingers[worst].hint).find(Boolean);
    teacherSays(a, matches[worst] < 0.8 ? worst : null, now);
    if (advice) hint(`${FINGERS[worst]} finger: ${advice}.`, true);
    else if (comparison.hands.some((h) => h.place < 0.8)) hint('Move your hand onto the ghost.', true);
    else hint('Turn your hand to point the same way.', true);
    return;
  }
  a.slip = null;
  hint('That’s it. Hold…');
  a.holdFrom ??= now;
  if (now - a.holdFrom < HOLD_MS / 1000) return;

  sound.success();
  $('timeline').children[a.step].classList.add('done');
  a.step++;
  a.holdFrom = null;
  a.nextNote = now + 1;
  if (a.step < a.lesson.beats) {
    markBeat(a.step);
    return;
  }
  const { lesson } = a;
  activity = null;
  hint('You have learned every beat. Go back and press Perform.');
  $('big').textContent = '✓';
  $('title').textContent = `Learned: ${lesson.name}`;
}

// ---------- Perform in time ----------

function perform(lesson, options = {}) {
  lastRun = { lesson, options };
  const { speed = 1, from = 0, to = lesson.beats } = options;
  openStudio(`Performing: ${lesson.name}${speed < 1 ? ` (${speed}× speed)` : ''}`, () => begin(lesson, { speed, from, to, loop: options.loop }));
}

function begin(lesson, options) {
  const run = createPerformance(lesson, options);
  timeline($('timeline'), options.to - options.from);
  hint(options.loop ? `Looping beats ${options.from + 1}–${options.to}. Press Back to stop.` : 'Follow the ghost. Hit each shape on the tick.');
  activity = {
    kind: 'perform', lesson, options, run,
    start: performance.now() / 1000 + COUNT_IN * run.gap,
    tick: -COUNT_IN, clarity: 1,
  };
  // Lessons without music get a gentle beat, so the hands always have something to control.
  backing(lesson.track ?? { type: 'beat', beat: { ...beatFromScene('calm'), bpm: lesson.bpm } }, {
    delay: COUNT_IN * run.gap,
    duration: (options.to - options.from) * run.gap,
    speed: options.speed,
    skip: options.from * beatSeconds(lesson),
  });
}

function tickPerform(a, t) {
  const { run, options, lesson } = a;
  const count = options.to - options.from;
  const beat = Math.floor(t / run.gap);
  while (a.tick <= Math.min(beat, count - 1)) {
    if (!lesson.track || a.tick < 0) sound.tick(a.tick === 0);
    markBeat(a.tick);
    a.tick++;
  }
  $('big').textContent = t < 0 ? Math.ceil(-t / run.gap) : '';

  for (const result of run.due(t)) {
    const matches = fingerMatches(result);
    meters(matches);
    sound.roll(matches);
    $('score').textContent = result.score;
    $('timeline').children[result.beat - options.from].classList.add(result.grade);
  }
  if (!run.done) return;

  if (options.loop) {
    const summary = summarise(run.results, lesson.free);
    begin(lesson, options);
    hint(`Last loop: ${summary.score}. ${summary.tips[0]}`);
    return;
  }
  activity = null;
  player.stop();
  showResults(lesson, options, run.results);
}

// ---------- Results ----------

function showResults(lesson, options, results) {
  const summary = summarise(results, lesson.free);
  const full = options.from === 0 && options.to === lesson.beats && options.speed === 1;
  if (full) {
    runs.push({ lessonId: lesson.id, score: summary.score, at: Date.now() });
    saveRuns(runs);
  }
  show('results');
  $('resultTitle').textContent = lesson.name;
  $('total').textContent = summary.score;
  const { perfect, good, miss } = summary.counts;
  $('counts').textContent = `${perfect} perfect · ${good} good · ${miss} missed`;
  $('resultTimeline').replaceChildren(...results.map((r) => element('i', { className: r.grade, title: `Beat ${r.beat + 1}: ${r.score}` })));
  $('tips').replaceChildren(...summary.tips.map((tip) => element('li', {}, tip)));
  $('accuracy').replaceChildren(...summary.fingers.map(({ name, match }) => {
    const bar = element('b');
    bar.style.width = `${Math.round(match * 100)}%`;
    bar.style.background = matchColour(match);
    const style = lesson.free?.[FINGERS.indexOf(name)];
    return element('div', { className: 'meter' }, style ? `${name} (free)` : name, element('i', {}, bar));
  }));
  const scored = summary.fingers.map((f, i) => (lesson.free?.[i] ? 2 : f.match));
  const weakest = scored.indexOf(Math.min(...scored));
  const clip = scored[weakest] < 0.9 ? lesson.voice?.[weakest] : '';
  $('hear').hidden = !clip;
  $('hear').textContent = `Hear your teacher on the ${FINGERS[weakest].toLowerCase()} finger`;
  $('hear').onclick = () => playClip(clip);
  const { from, to } = summary.weakest;
  $('loop').textContent = `Loop beats ${from + 1}–${to} at half speed`;
  $('loop').onclick = () => perform(lesson, { speed: 0.5, from, to, loop: true });

  const history = runs.filter((r) => r.lessonId === lesson.id).slice(-12);
  if (!history.length) {
    $('chart').replaceChildren(element('p', { className: 'note' }, 'Full-speed runs of the whole phrase appear here.'));
    return;
  }
  const bars = element('div', { className: 'bars' }, ...history.map((r) => {
    const bar = element('div', { title: `${r.score}` });
    bar.style.height = `${r.score}%`;
    return bar;
  }));
  $('chart').replaceChildren(bars, element('p', { className: 'note' }, `First ${history[0].score}, latest ${history.at(-1).score}.`));
}

// ---------- Family tree ----------

function showTree(lesson) {
  show('tree');
  $('treeTitle').textContent = `Family tree: ${lesson.name}`;
  const family = familyOf(lesson, [...starters, ...lessons]);
  $('generations').replaceChildren(...family.map((node) => {
    const bar = element('b');
    bar.style.width = `${node.similarity}%`;
    const item = element('li', {},
      element('strong', {}, `Generation ${node.depth + 1}: ${node.teacher}`),
      element('span', { className: 'note' }, node.depth ? `${node.similarity}% like the original. ${describeDrift(node, lesson.free)}` : 'The original.'),
      element('i', { className: 'track' }, bar));
    item.style.marginLeft = `${Math.min(node.depth, 6) * 24}px`;
    return item;
  }));
  const origin = lesson.origin;
  const latest = beatHands(lesson);
  const { beat } = measureDrift(latest, origin, lesson.free);
  $('lapse').onclick = () => timeLapse(lesson, beat);
  $('lapseName').textContent = '';
  $('compareNote').textContent = `Beat ${beat + 1} changed most. Purple is the original, pink is ${lesson.teacher}.`;
  drawShapes($('shapes').getContext('2d'), origin[beat][0], latest[beat][0]);
}

// ---------- Teacher's voice and teacher notes ----------

let speaking = null;
function playClip(clip) {
  speaking?.pause();
  speaking = new Audio(clip);
  speaking.play().catch(() => message('This browser would not play the recording.'));
}

/** If the same finger stays wrong for a while, play what the teacher said about it. */
function teacherSays(a, finger, now) {
  if (finger === null || a.slip?.finger !== finger) {
    a.slip = finger === null ? null : { finger, since: now };
    return;
  }
  const clip = a.lesson.voice?.[finger];
  if (clip && now - a.slip.since > 1.5 && now - (a.spokeAt ?? -10) > 6) {
    a.spokeAt = now;
    playClip(clip);
  }
}

async function recordClip(button) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
    const chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    button.textContent = 'Speak now…';
    await new Promise((resolve) => setTimeout(resolve, 4000));
    recorder.stop();
    await stopped;
    const reader = new FileReader();
    const read = new Promise((resolve) => { reader.onload = () => resolve(reader.result); });
    reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }));
    return await read;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

function showSettings(lesson) {
  message('');
  show('settings');
  $('settingsTitle').textContent = `Teacher notes: ${lesson.name}`;
  lesson.free ??= [false, false, false, false, false];
  lesson.voice ??= ['', '', '', '', ''];
  const save = () => {
    if (!saveLessons(lessons)) message('This browser is out of space, so the change was not saved.');
    showSettings(lesson);
  };
  $('rules').replaceChildren(...FINGERS.map((name, f) => {
    const kind = element('button', {
      textContent: lesson.free[f] ? 'Free: personal style' : 'Sacred: must be exact',
      onclick: () => {
        if (!lesson.free[f] && lesson.free.filter((v) => !v).length === 1) {
          message('At least one finger has to stay sacred.');
          return;
        }
        lesson.free[f] = !lesson.free[f];
        save();
      },
    });
    const row = element('li', {}, element('strong', { className: 'info' }, name), kind,
      element('button', {
        textContent: lesson.voice[f] ? 'Re-record' : 'Record 4 s correction',
        onclick: async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          try {
            lesson.voice[f] = await recordClip(button);
            save();
          } catch (error) {
            message(`Could not record: ${error.message}`);
            button.disabled = false;
          }
        },
      }));
    if (lesson.voice[f]) {
      row.append(
        element('button', { textContent: 'Play', onclick: () => playClip(lesson.voice[f]) }),
        element('button', { textContent: '×', ariaLabel: `Delete ${name} recording`, onclick: () => { lesson.voice[f] = ''; save(); } }),
      );
    }
    return row;
  }));
}

// ---------- Spot the Mistake ----------

function startQuiz(lesson) {
  message('');
  show('quiz');
  $('quizTitle').textContent = `Spot the mistake: ${lesson.name}`;
  const questions = makeQuiz(posesOf(beatHands(lesson)), lesson.free);
  let index = 0;
  let right = 0;
  const ask = () => {
    const q = questions[index];
    drawPose($('truth').getContext('2d'), q.pose);
    drawPose($('copy').getContext('2d'), q.changed, '#db2777');
    $('verdict').textContent = `Question ${index + 1} of ${questions.length}. Which finger is different?`;
    $('next').hidden = true;
    $('choices').replaceChildren(...FINGERS.map((name, f) => element('button', {
      textContent: name,
      disabled: Boolean(lesson.free?.[f]),
      onclick: () => {
        const correct = f === q.finger;
        if (correct) right++;
        $('verdict').textContent = correct ? 'Yes, that one.' : `It was the ${FINGERS[q.finger].toLowerCase()} finger.`;
        [...$('choices').children].forEach((b) => { b.disabled = true; });
        $('next').hidden = false;
        $('next').textContent = index === questions.length - 1 ? 'See score' : 'Next';
      },
    })));
  };
  $('next').onclick = () => {
    index++;
    if (index < questions.length) return ask();
    $('verdict').textContent = `You spotted ${right} of ${questions.length}.`;
    $('choices').replaceChildren(element('button', { textContent: 'Play again', className: 'primary', onclick: () => startQuiz(lesson) }));
    $('next').hidden = true;
  };
  ask();
}

// ---------- Drift time-lapse ----------

let lapse = 0;
/** Morph one beat's hand shape through every generation that led to this lesson. */
function timeLapse(lesson, beat) {
  cancelAnimationFrame(lapse);
  const stages = lesson.lineage.filter((n) => n.poses?.[beat]);
  if (stages.length < 2) {
    $('lapseName').textContent = 'This lesson was passed on with an older version, so there is nothing to replay.';
    return;
  }
  const HOLD = 700;
  const MOVE = 1100;
  const start = performance.now();
  const frame = () => {
    const elapsed = performance.now() - start;
    const i = Math.min(Math.floor(elapsed / (HOLD + MOVE)), stages.length - 1);
    const next = stages[Math.min(i + 1, stages.length - 1)];
    const t = Math.min(1, Math.max(0, (elapsed - i * (HOLD + MOVE) - HOLD) / MOVE));
    const pose = stages[i].poses[beat].map((p, j) => p.map((v, k) => v + (next.poses[beat][j][k] - v) * t));
    drawShapes($('shapes').getContext('2d'), { pose: stages[0].poses[beat] }, { pose });
    const at = t > 0.5 ? i + 1 : i;
    $('lapseName').textContent = `Generation ${lesson.lineage.indexOf(stages[at]) + 1}: ${stages[at].teacher}`;
    if (i < stages.length - 1) lapse = requestAnimationFrame(frame);
  };
  frame();
}

// ---------- Camera frames and clock ----------

function see(detected) {
  hands = toFrameHands(detected);
  const a = activity;
  const now = performance.now() / 1000;
  if (a?.kind === 'record') {
    const t = now - a.start;
    const last = a.frames.at(-1);
    if (t >= 0 && (!last || t - last.t >= 1 / 11)) a.frames.push({ t: Math.round(t * 1000) / 1000, hands });
  } else if (a?.kind === 'perform') {
    a.run.add(now - a.start, hands);
  }
}

/** Advance the current activity and redraw. */
function step() {
  const a = activity;
  const now = performance.now() / 1000;
  let ghost = [];
  if (a?.kind === 'record') {
    tickRecord(a, now - a.start);
  } else if (a?.kind === 'learn') {
    ghost = stepTarget(a);
    tickLearn(a, now);
  } else if (a?.kind === 'perform') {
    const t = Math.max(0, now - a.start);
    const lessonTime = a.options.from * beatSeconds(a.lesson) + t * a.options.speed;
    ghost = frameAt(a.lesson.frames, lessonTime, 0.5)?.hands ?? [];
    tickPerform(a, now - a.start);
  }
  const comparison = ghost.length && hands.length ? compareHands(hands, ghost, activity?.lesson?.free) : null;
  if (activity?.kind === 'perform') {
    const wanted = !$('control').checked || now < activity.start ? 1 : clarityFor(comparison?.score ?? 0);
    activity.clarity += (wanted - activity.clarity) * 0.15;
    player.setClarity(activity.clarity);
    $('clarity').style.width = `${Math.round(activity.clarity * 100)}%`;
  }
  drawScene(canvas, { hands, ghost, comparison });
}

function loop() {
  if (!$('studio').hidden) step();
  requestAnimationFrame(loop);
}

// ---------- Home ----------

function renderHome() {
  const all = [...starters, ...lessons];
  $('lessons').replaceChildren(...all.map((lesson) => {
    const best = Math.max(0, ...runs.filter((r) => r.lessonId === lesson.id).map((r) => r.score));
    const picture = lesson.thumb
      ? element('img', { src: lesson.thumb, alt: '' })
      : element('span', { className: 'blank' });
    const info = element('div', { className: 'info' },
      element('strong', {}, lesson.name),
      element('span', { className: 'note' },
        `${lesson.beats} beats · ${lesson.bpm} a minute · ${lesson.hands === 2 ? 'two hands' : 'one hand'}${best ? ` · best ${best}` : ''}${lesson.lineage ? ` · generation ${lesson.lineage.length} · by ${lesson.teacher}` : ''}`));
    const item = element('li', {}, picture, info,
      element('button', { textContent: 'Learn', onclick: () => learn(lesson) }),
      element('button', { textContent: 'Perform', className: 'primary', onclick: () => perform(lesson) }));
    const ready = best >= MASTERY_SCORE;
    item.append(element('button', {
      textContent: 'Pass it on',
      disabled: !ready,
      title: ready ? 'Record it from memory for the next learner' : `Score ${MASTERY_SCORE} or more in Perform to unlock`,
      onclick: () => record({
        name: lesson.name, bpm: lesson.bpm, beats: lesson.beats, parent: lesson,
        track: lesson.track,
      }),
    }));
    item.append(element('button', { textContent: 'Spot the mistake', onclick: () => startQuiz(lesson) }));
    // Only the original teacher's lesson can be changed; later generations inherit it.
    if (!lesson.builtIn && !lesson.lineage) {
      item.append(element('button', { textContent: 'Teacher notes', onclick: () => showSettings(lesson) }));
    }
    if (lesson.lineage) item.append(element('button', { textContent: 'Family tree', onclick: () => showTree(lesson) }));
    if (!lesson.builtIn) {
      item.append(element('button', {
        textContent: '×',
        ariaLabel: `Delete ${lesson.name}`,
        onclick: () => {
          if (!confirm(`Delete “${lesson.name}”? This cannot be undone.`)) return;
          lessons = lessons.filter((l) => l.id !== lesson.id);
          saveLessons(lessons);
          renderHome();
        },
      }));
    }
    return item;
  }));
  if (!all.length) $('lessons').append(element('li', { className: 'note' }, 'No lessons yet. Teach your first phrase, or import one.'));
  $('export').disabled = !lessons.length;
  $('report').disabled = !runs.length;
}

function exportLessons() {
  const blob = new Blob([JSON.stringify({ app: 'rhythmid', lessons })], { type: 'application/json' });
  const link = element('a', { href: URL.createObjectURL(blob), download: 'rhythmid-lessons.json' });
  link.click();
  URL.revokeObjectURL(link.href);
}

async function importLessons(file) {
  try {
    const data = JSON.parse(await file.text());
    const known = new Set(lessons.map((l) => l.id));
    const added = data.lessons.filter((l) => isValidLesson(l) && !known.has(l.id));
    lessons.push(...added);
    const saved = saveLessons(lessons);
    renderHome();
    message(saved ? `Imported ${added.length} new lesson(s).` : 'Imported, but this browser could not save them.');
  } catch {
    message('That file is not a Rhythmid lesson file.');
  }
}

// ---------- Start up ----------

$('fingers').replaceChildren(...FINGERS.map((name) => element('div', {}, name, element('i', {}, element('b')))));
$('teach').onsubmit = (event) => {
  event.preventDefault();
  const name = $('name').value.trim();
  const track = music.track($('track').value);
  // Fast music gets one movement every two beats.
  const bpm = track ? (track.bpm > 90 ? track.bpm / 2 : track.bpm) : Number($('bpm').value);
  if (name) record({ name, bpm, beats: Number($('beats').value), track: track?.track });
};
$('leave').onclick = leave;
$('done').onclick = leave;
$('treeDone').onclick = leave;
$('quizDone').onclick = leave;
$('settingsDone').onclick = leave;
$('again').onclick = () => perform(lastRun.lesson, lastRun.options);
$('import').onclick = () => $('file').click();
$('export').onclick = exportLessons;
$('file').onchange = (event) => {
  if (event.target.files[0]) importLessons(event.target.files[0]);
  event.target.value = '';
};

const music = initMusic({ player, message });
$('track').onchange = () => { $('bpm').disabled = $('track').value !== ''; };

function openTab(id) {
  message('');
  show(id);
  for (const tab of $('tabs').querySelectorAll('button')) tab.classList.toggle('primary', tab.dataset.tab === id);
  if (id === 'home') renderHome();
}
for (const tab of $('tabs').querySelectorAll('button')) tab.onclick = () => openTab(tab.dataset.tab);

$('who').textContent = currentUser()?.name ?? '';
$('signout').onclick = () => {
  signOut();
  location.href = 'index.html';
};

$('report').onclick = () => {
  const names = new Map([...starters, ...lessons].map((l) => [l.id, l.name]));
  // Quote every cell and defuse text a spreadsheet would read as a formula.
  const cell = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`;
  const rows = [['Student', 'Lesson', 'Date', 'Score'], ...runs.map((r) => [
    currentUser().name, names.get(r.lessonId) ?? 'Deleted lesson', new Date(r.at).toISOString().slice(0, 10), r.score])];
  const blob = new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
  const link = element('a', { href: URL.createObjectURL(blob), download: 'rhythmid-progress.csv' });
  link.click();
  URL.revokeObjectURL(link.href);
};

renderHome();
loadStarterLessons().then((list) => { starters = list; renderHome(); });
loop();

// Lets the app be exercised without a camera (see README).
window.rhythmid = { see, step, fakeCamera: () => { cameraState = 'on'; } };
