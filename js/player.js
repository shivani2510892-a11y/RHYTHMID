// Plays beats (synthesised) and songs together, scheduled on the audio clock.
export function createPlayer() {
  let ctx;
  let timer;
  let nodes = [];
  let noise;
  let filter;   // all music passes through this, so it can be muffled
  let level;

  const context = () => {
    if (!ctx) {
      ctx = new AudioContext();
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 18000;
      level = ctx.createGain();
      filter.connect(level).connect(ctx.destination);
    }
    ctx.resume();
    return ctx;
  };

  function envelope(source, when, volume, length, through = source) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + length);
    through.connect(gain).connect(filter);
    source.start(when);
    source.stop(when + length);
    nodes.push(source);
    source.onended = () => { nodes = nodes.filter((n) => n !== source); };
  }

  function tone(freq, when, volume, length, type = 'sine', endFreq) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, when + length);
    envelope(osc, when, volume, length);
  }

  function hiss(when, volume, length, cutoff) {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });
    }
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = cutoff;
    source.connect(filter);
    envelope(source, when, volume, length, filter);
  }

  function step(bar, i, when, length) {
    if (bar.kick[i] === 'x') tone(130, when, 0.5, 0.18, 'sine', 45);
    if (bar.snare[i] === 'x') hiss(when, 0.2, 0.12, 1500);
    if (bar.hat[i] === 'x') hiss(when, 0.09, 0.05, 7000);
    if (bar.notes[i]) tone(440 * 2 ** ((bar.notes[i] - 69) / 12), when, 0.13, length * 2.5, 'triangle');
  }

  function stop() {
    clearInterval(timer);
    nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } });
    nodes = [];
  }

  /**
   * Start a beat and/or a song `delay` seconds from now.
   * `offset` is where in the song the first beat lands.
   */
  function play({ beat, song, offset = 0, delay = 0.05, speed = 1, duration = Infinity, loop = true }) {
    stop();
    context();
    setClarity(1);
    const start = ctx.currentTime + delay;
    if (song) {
      const source = ctx.createBufferSource();
      source.buffer = song;
      source.playbackRate.value = speed;
      const gain = ctx.createGain();
      gain.gain.value = 0.7;
      source.connect(gain).connect(filter);
      source.start(start, offset);
      if (Number.isFinite(duration)) source.stop(start + duration);
      nodes.push(source);
    }
    if (!beat) return;
    const length = 60 / (beat.bpm * speed) / 4;
    const total = beat.bars.length * 16;
    let next = 0;
    const schedule = () => {
      while (start + next * length < ctx.currentTime + 0.2 && next * length < duration && (loop || next < total)) {
        step(beat.bars[Math.floor(next / 16) % beat.bars.length], next % 16, start + next * length, length);
        next++;
      }
    };
    schedule();
    timer = setInterval(schedule, 50);
  }

  /** 1 is clear; 0 sounds like music heard from another room. */
  function setClarity(clarity) {
    if (!ctx) return;
    filter.frequency.setTargetAtTime(250 * (18000 / 250) ** clarity, ctx.currentTime, 0.08);
    level.gain.setTargetAtTime(0.45 + 0.55 * clarity, ctx.currentTime, 0.08);
  }

  return {
    setClarity,
    play,
    stop,
    decode: (buffer) => context().decodeAudioData(buffer),
  };
}
