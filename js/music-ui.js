// The "Music lab" tab: find the beat of a song, or make a new beat.
import { detectBeats } from './beat.js';
import { beatFromScene, beatFromLyrics } from './compose.js';
import { loadBeats, saveBeats } from './store.js';
import { listSongs, saveSong, deleteSong } from './songs.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const ROWS = [['kick', 'Low drum'], ['snare', 'Clap'], ['hat', 'Shaker'], ['notes', 'Tune']];

/** A plain click on every beat, for checking a detected tempo by ear. */
const clickTrack = (bpm) => ({
  bpm,
  bars: [{ kick: '................', snare: '................', hat: 'x...x...x...x...', notes: Array(16).fill(0) }],
});

export function initMusic({ player, message }) {
  let beats = loadBeats();
  let songs = [];
  let current = null;   // beat being edited
  let bar = 0;
  let over = null;      // song the current beat was matched to
  let seed = 1;
  let taps = [];
  const buffers = new Map();

  function songBuffer(id) {
    const song = songs.find((s) => s.id === id);
    if (!song) return null;
    if (!buffers.has(id)) buffers.set(id, song.blob.arrayBuffer().then(player.decode));
    return buffers.get(id);
  }

  /** Fill the "Music" and "Match to" menus. */
  function refreshMenus() {
    const fill = (select, first, options) => {
      const chosen = select.value;
      select.replaceChildren(new Option(first, ''), ...options.map(([v, l]) => new Option(l, v)));
      if (options.some(([v]) => v === chosen)) select.value = chosen;
    };
    const songOptions = songs.map((s) => [`song:${s.id}`, `${s.name} (${s.bpm})`]);
    fill($('track'), 'Ticks only', [...beats.map((b) => [`beat:${b.id}`, `Beat: ${b.name}`]), ...songOptions]);
    fill($('over'), 'My own tempo (90)', songOptions);
    $('bpm').disabled = $('track').value !== '';
  }

  /** What a lesson needs to know about the chosen music. */
  function track(value) {
    const [type, id] = value.split(':');
    if (type === 'beat') {
      const found = beats.find((b) => b.id === id);
      return found && { bpm: found.bpm, track: { type, beat: { bpm: found.bpm, bars: found.bars } } };
    }
    const song = songs.find((s) => s.id === id);
    return song && { bpm: song.bpm, track: { type: 'song', songId: id, name: song.name, offset: song.offset, bpm: song.bpm } };
  }

  // ---------- Beat finder ----------

  async function analyse(blob, name) {
    $('found').textContent = 'Listening…';
    try {
      const buffer = await player.decode(await blob.arrayBuffer());
      const left = buffer.getChannelData(0);
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
      const mono = left.slice(0, buffer.sampleRate * 90).map((v, i) => (v + right[i]) / 2);
      const found = detectBeats(mono, buffer.sampleRate);
      if (!found) {
        $('found').textContent = 'I could not find a steady beat. Try a clearer or longer clip.';
        return;
      }
      const song = { id: crypto.randomUUID(), name, blob, bpm: found.bpm, offset: found.offset };
      buffers.set(song.id, Promise.resolve(buffer));
      songs.push(song);
      $('found').textContent = `${found.bpm} beats a minute (${found.confidence > 0.5 ? 'clear pulse' : 'check it by ear'})`;
      await saveSong(song).catch(() => message('This song could not be saved and will be gone after a reload.'));
      renderSongs();
    } catch {
      $('found').textContent = 'That file could not be read as audio.';
    }
  }

  function renderSongs() {
    $('songs').replaceChildren(...songs.map((song) => {
      const retune = (factor) => {
        const bpm = song.bpm * factor;
        if (bpm < 40 || bpm > 200) return;
        song.bpm = bpm;
        saveSong(song).catch(() => {});
        renderSongs();
      };
      return make('li', {},
        make('span', { className: 'info' }, `${song.name} · ${song.bpm}`),
        make('button', {
          textContent: 'Check',
          title: 'Play with a click on each beat',
          onclick: async () => player.play({ song: await songBuffer(song.id), offset: song.offset, beat: clickTrack(song.bpm), duration: 15 }),
        }),
        make('button', { textContent: '½', title: 'Halve the tempo', onclick: () => retune(0.5) }),
        make('button', { textContent: '×2', title: 'Double the tempo', onclick: () => retune(2) }),
        make('button', {
          textContent: '×',
          ariaLabel: `Delete ${song.name}`,
          onclick: async () => {
            if (!confirm(`Delete “${song.name}”? Lessons using it will play ticks only.`)) return;
            await deleteSong(song.id).catch(() => {});
            songs = songs.filter((s) => s !== song);
            renderSongs();
          },
        }));
    }));
    refreshMenus();
  }

  async function listen() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
      recorder.start();
      $('listen').disabled = true;
      $('found').textContent = 'Recording 10 seconds… play or clap your rhythm.';
      await new Promise((resolve) => setTimeout(resolve, 10000));
      recorder.stop();
      await stopped;
      await analyse(new Blob(chunks, { type: recorder.mimeType }), 'Mic recording');
    } catch (error) {
      $('found').textContent = `Could not use the microphone: ${error.message}`;
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      $('listen').disabled = false;
    }
  }

  function tap() {
    const now = performance.now();
    if (taps.length && now - taps.at(-1) > 2000) taps = [];
    taps = [...taps, now].slice(-8);
    $('found').textContent = taps.length < 4
      ? 'Keep tapping…'
      : `${Math.round((60000 * (taps.length - 1)) / (taps.at(-1) - taps[0]))} beats a minute (tapped)`;
  }

  // ---------- Beat maker ----------

  async function playCurrent() {
    if (!current) return;
    const song = over ? await songBuffer(over.id) : null;
    player.play({ beat: current, song, offset: over?.offset, duration: 30 });
  }

  function edit(beat, info) {
    current = beat;
    bar = 0;
    $('beatInfo').textContent = info;
    $('play').disabled = $('keep').disabled = false;
    renderGrid();
    playCurrent();
  }

  function renderGrid() {
    $('bars').replaceChildren(...current.bars.map((_, i) => make('button', {
      textContent: i + 1,
      className: i === bar ? 'primary' : '',
      onclick: () => { bar = i; renderGrid(); },
    })));
    const data = current.bars[bar];
    $('grid').replaceChildren(...ROWS.flatMap(([key, label]) => [
      make('span', {}, label),
      ...Array.from({ length: 16 }, (_, i) => {
        const on = key === 'notes' ? data.notes[i] > 0 : data[key][i] === 'x';
        return make('button', {
          className: on ? 'on' : '',
          ariaLabel: `${label}, step ${i + 1}`,
          ariaPressed: String(on),
          onclick: () => {
            if (key === 'notes') data.notes[i] = on ? 0 : 64;
            else data[key] = data[key].slice(0, i) + (on ? '.' : 'x') + data[key].slice(i + 1);
            renderGrid();
            playCurrent();
          },
        });
      }),
    ]));
  }

  function fromScene(nextSeed) {
    const description = $('scene').value.trim();
    if (!description) {
      $('scene').focus();
      return;
    }
    seed = nextSeed;
    over = null;
    const { scene, ...beat } = beatFromScene(description, seed);
    edit({ ...beat, name: `${description} ${seed > 1 ? seed : ''}`.trim() },
      `${scene} style · ${beat.bpm} beats a minute · version ${seed}`);
  }

  function fromLyrics() {
    over = songs.find((s) => `song:${s.id}` === $('over').value) ?? null;
    const beat = beatFromLyrics($('lyrics').value, over?.bpm ?? 90);
    if (!beat) {
      $('lyrics').focus();
      return;
    }
    edit({ ...beat, name: beat.bars[0].text.slice(0, 30) },
      `${beat.bars.length} bar(s) from your lyrics · ${beat.bpm} beats a minute${over ? ` · over ${over.name}` : ''}`);
  }

  function renderBeats() {
    $('beatList').replaceChildren(...beats.map((beat) => make('li', {},
      make('span', { className: 'info' }, `${beat.name} · ${beat.bpm}`),
      make('button', {
        textContent: 'Open',
        onclick: () => { over = null; edit(structuredClone(beat), `${beat.name} · ${beat.bpm} beats a minute`); },
      }),
      make('button', {
        textContent: '×',
        ariaLabel: `Delete ${beat.name}`,
        onclick: () => {
          if (!confirm(`Delete “${beat.name}”?`)) return;
          beats = beats.filter((b) => b.id !== beat.id);
          saveBeats(beats);
          renderBeats();
        },
      }))));
    refreshMenus();
  }

  $('pickSong').onclick = () => $('songFile').click();
  $('songFile').onchange = (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 20e6) message('Please choose a song under 20 MB.');
    else analyse(file, file.name.replace(/\.[^.]+$/, ''));
  };
  $('listen').onclick = listen;
  $('tap').onclick = tap;
  $('fromScene').onclick = () => fromScene(1);
  $('vary').onclick = () => fromScene(seed + 1);
  $('fromLyrics').onclick = fromLyrics;
  $('play').onclick = playCurrent;
  $('stopBeat').onclick = () => player.stop();
  $('keep').onclick = () => {
    const saved = { ...structuredClone(current), id: crypto.randomUUID() };
    beats.push(saved);
    message(saveBeats(beats) ? `Saved “${saved.name}”. Pick it under Music when you teach a phrase.` : 'This browser is out of space.');
    renderBeats();
  };

  renderBeats();
  listSongs().then((list) => { songs = list; renderSongs(); }).catch(() => {});

  return { track, songBuffer };
}
