// yowars sound: every effect and the music are synthesised with WebAudio, no sound files.
// createSound() returns { unlock, play(name, opts), music(mode, intensity), setLevel(level) }.
// level: 'all' (effects and music), 'fx' (effects only) or 'off'.

const NOTE = n => 440 * 2 ** ((n - 69) / 12); // MIDI note number to Hz

export function createSound(level = 'all') {
  let ac = null, out = null, fxBus = null, musicBus = null, noiseBuf = null;
  const last = {};
  let mul = 1; // per-effect loudness, set by play()

  function unlock() {
    try {
      if (!ac) {
        ac = new AudioContext();
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
        out = ac.createGain(); out.gain.value = 0.9;
        out.connect(comp).connect(ac.destination);
        fxBus = ac.createGain(); fxBus.connect(out);
        musicBus = ac.createGain(); musicBus.gain.value = 0.55; musicBus.connect(out);
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      ac.resume?.();
    } catch { ac = null; }
  }
  const ready = () => ac && level !== 'off' && ac.state !== 'suspended';

  // A tone: frequency f gliding to `to`, with a quick attack and an exponential decay.
  function tone({ f, to, d = 0.15, type = 'sine', v = 0.1, at = 0, attack = 0.004, bus = fxBus, vib = 0, lp }) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * mul, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    let node = o;
    if (lp) { const f2 = ac.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; node = node.connect(f2); }
    if (vib) {
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = vib; lg.gain.value = f * 0.06; l.connect(lg).connect(o.frequency);
      l.start(t); l.stop(t + d);
    }
    node.connect(g).connect(bus);
    o.start(t); o.stop(t + d + 0.02);
  }
  // Filtered noise: the base of shots, hits, crashes and whooshes.
  function noise({ d = 0.1, v = 0.1, type = 'lowpass', f = 1000, to, q = 1, at = 0, attack = 0.002, bus = fxBus }) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * mul, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }
  const chord = (notes, opts) => notes.forEach((n, i) => tone({ f: NOTE(n), ...opts, at: (opts.at || 0) + i * (opts.step || 0) }));
  const r = (a, b) => a + Math.random() * (b - a);

  const FX = {
    // Weapons: one shot sound per volley.
    pistol:  () => { noise({ d: 0.07, v: 0.16, type: 'bandpass', f: 2200, to: 700, q: 0.8 }); tone({ f: 190, to: 70, d: 0.08, type: 'triangle', v: 0.12 }); },
    rifle:   () => { noise({ d: 0.06, v: 0.15, type: 'highpass', f: 1600 }); tone({ f: 240, to: 90, d: 0.06, type: 'square', v: 0.05 }); },
    shotgun: () => { noise({ d: 0.28, v: 0.32, type: 'lowpass', f: 2600, to: 180 }); tone({ f: 110, to: 38, d: 0.22, type: 'sine', v: 0.3 }); },
    minigun: () => { noise({ d: 0.035, v: 0.12, type: 'bandpass', f: r(2400, 3200), q: 1.4 }); tone({ f: 150, to: 80, d: 0.035, type: 'square', v: 0.035 }); },
    laser:   () => { tone({ f: r(1500, 1700), to: 260, d: 0.16, type: 'sawtooth', v: 0.06, lp: 3500 }); tone({ f: 3000, to: 900, d: 0.09, type: 'sine', v: 0.04 }); },
    // The horde.
    hit:   () => noise({ d: 0.05, v: 0.07, type: 'lowpass', f: r(500, 900) }),
    kill:  () => { noise({ d: 0.14, v: 0.14, type: 'bandpass', f: r(500, 800), to: 160, q: 2 }); tone({ f: r(150, 200), to: 60, d: 0.12, type: 'triangle', v: 0.08 }); },
    groan: () => { const f = r(75, 120); tone({ f, to: f * r(0.6, 0.8), d: r(0.6, 1.1), type: 'sawtooth', v: 0.05, attack: 0.15, vib: r(5, 8), lp: 700 }); },
    bite:  ({ big } = {}) => { noise({ d: 0.2, v: big ? 0.3 : 0.18, type: 'lowpass', f: 1400, to: 200 }); tone({ f: 90, to: 40, d: 0.25, type: 'sine', v: big ? 0.3 : 0.16 }); },
    // Three Lanes.
    recruit:    () => tone({ f: 880, to: 1320, d: 0.09, type: 'triangle', v: 0.05 }),
    armoryTick: () => tone({ f: 520, d: 0.06, type: 'square', v: 0.025, lp: 2000 }),
    // Gates, crates, obstacles.
    gateGood: () => chord([72, 76, 79, 84], { d: 0.35, type: 'triangle', v: 0.09, step: 0.06 }),
    gateBad:  () => { chord([64, 61], { d: 0.3, type: 'square', v: 0.05, step: 0.12, lp: 1800 }); tone({ f: 110, to: 70, d: 0.4, type: 'sawtooth', v: 0.06, lp: 600 }); },
    gateTick: () => tone({ f: 1300, d: 0.04, type: 'sine', v: 0.025 }),
    gateFlip: () => tone({ f: 600, to: 1200, d: 0.12, type: 'triangle', v: 0.07 }),
    knock:    () => noise({ d: 0.05, v: 0.08, type: 'bandpass', f: r(650, 850), q: 3 }),
    crateBreak: () => { noise({ d: 0.25, v: 0.22, type: 'bandpass', f: 1200, to: 300, q: 1.2 }); noise({ d: 0.08, v: 0.15, type: 'bandpass', f: 600, q: 4, at: 0.04 }); },
    aid:      () => chord([67, 71, 74, 79, 83], { d: 0.4, type: 'sine', v: 0.08, step: 0.05 }),
    upgrade:  () => { tone({ f: 200, to: 1200, d: 0.4, type: 'sawtooth', v: 0.05, lp: 2500 }); chord([60, 64, 67, 72], { d: 0.6, type: 'square', v: 0.035, at: 0.3, lp: 2200 }); },
    whoosh:   () => noise({ d: 0.3, v: 0.1, type: 'bandpass', f: 400, to: 2500, q: 1.5, attack: 0.1 }),
    saw:      () => { tone({ f: 1800, to: 900, d: 0.4, type: 'sawtooth', v: 0.06, vib: 30, lp: 4000 }); noise({ d: 0.3, v: 0.2, type: 'highpass', f: 2500 }); },
    crush:    () => { noise({ d: 0.4, v: 0.3, type: 'lowpass', f: 900, to: 80 }); tone({ f: 70, to: 30, d: 0.4, type: 'sine', v: 0.3 }); },
    // Bosses.
    roar: ({ mini, id } = {}) => {
      const f = (mini ? 95 : 58) * ({ hulk: 0.9, brood: 1.15, spitter: 1.3, charger: 1 }[id] || 1);
      tone({ f, to: f * 0.6, d: 1.3, type: 'sawtooth', v: 0.14, attack: 0.12, vib: 7, lp: 900 });
      tone({ f: f * 1.5, to: f * 0.8, d: 1.2, type: 'sawtooth', v: 0.08, attack: 0.15, vib: 5.5, lp: 700 });
      noise({ d: 1.2, v: 0.12, type: 'lowpass', f: 500, to: 120, attack: 0.1 });
      tone({ f: 45, to: 30, d: 1.4, type: 'sine', v: 0.25 });
    },
    stomp:  () => { tone({ f: 70, to: 32, d: 0.3, type: 'sine', v: 0.4 }); noise({ d: 0.18, v: 0.12, type: 'lowpass', f: 300 }); },
    spit:   () => { noise({ d: 0.25, v: 0.16, type: 'bandpass', f: 300, to: 1800, q: 3 }); tone({ f: 300, to: 700, d: 0.15, type: 'sine', v: 0.06 }); },
    spawn:  () => { for (let i = 0; i < 4; i++) noise({ d: 0.1, v: 0.1, type: 'bandpass', f: r(200, 500), q: 5, at: i * 0.07 }); },
    windup: () => tone({ f: 60, to: 160, d: 0.9, type: 'sawtooth', v: 0.1, attack: 0.3, vib: 9, lp: 800 }),
    charge: () => { tone({ f: 120, to: 50, d: 0.6, type: 'sawtooth', v: 0.14, lp: 1000 }); noise({ d: 0.7, v: 0.16, type: 'lowpass', f: 800, to: 150 }); },
    bossDown: () => {
      noise({ d: 1.6, v: 0.4, type: 'lowpass', f: 2000, to: 60 });
      tone({ f: 80, to: 25, d: 1.5, type: 'sine', v: 0.45 });
      chord([60, 64, 67, 72], { d: 0.25, type: 'square', v: 0.05, step: 0.13, at: 0.5, lp: 2500 });
      chord([60, 67, 72, 76], { d: 1, type: 'triangle', v: 0.08, at: 1.05 });
    },
    // Waves and the end.
    wave:  () => { tone({ f: NOTE(55), d: 0.15, type: 'square', v: 0.05, lp: 1500 }); tone({ f: NOTE(62), d: 0.4, type: 'square', v: 0.05, at: 0.14, lp: 1500 }); noise({ d: 0.12, v: 0.12, type: 'lowpass', f: 400 }); },
    over:  () => { chord([67, 63, 60, 55], { d: 0.5, type: 'triangle', v: 0.1, step: 0.28 }); tone({ f: 55, to: 35, d: 1.6, type: 'sawtooth', v: 0.06, at: 0.84, lp: 400 }); },
  };
  // Loudness trims: narrow filtered noise loses most of its energy, so those get more.
  const VOL = { pistol: 3, rifle: 2.5, minigun: 5, laser: 4, hit: 8, kill: 3.5, knock: 10, gateTick: 3, gateFlip: 6,
    crateBreak: 6, spit: 7, spawn: 7, whoosh: 3, charge: 2, gateBad: 1.6 };
  // Minimum gap between two plays of the same effect, so big volleys don't turn into noise.
  const GAP = { recruit: 0.05, hit: 0.04, kill: 0.05, knock: 0.05, gateTick: 0.06, bite: 0.08, minigun: 0.06, rifle: 0.06, spawn: 0.3 };

  function play(name, opts) {
    if (!ready() || !FX[name]) return;
    const t = ac.currentTime;
    if (t - (last[name] ?? -1) < (GAP[name] ?? 0.02)) return;
    last[name] = t;
    mul = VOL[name] ?? 1;
    try { FX[name](opts); } catch { /* audio refused */ }
    mul = 1;
  }

  // Music: a quiet drum-and-bass loop in A minor, scheduled a little ahead of time.
  // mode 'play' runs it; anything else lets it fall silent. intensity 1 is the boss fight.
  const BASS = [45, 45, 48, 45, 50, 48, 43, 44];
  const LEAD = [69, null, 72, null, 74, 72, 76, null, 74, null, 72, 69, 67, null, 69, null];
  let next = 0, step = 0;
  function music(mode, intensity = 0) {
    if (!ready() || level !== 'all' || mode !== 'play') { next = 0; return; }
    const bpm = intensity ? 150 : 118, s16 = 60 / bpm / 4, now = ac.currentTime;
    if (!next || next < now - 0.2) next = now + 0.05;
    while (next < now + 0.12) {
      const at = next - now, i = step % 16, bar = Math.floor(step / 16);
      const mb = { bus: musicBus, at };
      if (i % 4 === 0) { tone({ f: 110, to: 40, d: 0.16, type: 'sine', v: 0.5, ...mb }); }
      if (i === 4 || i === 12) noise({ d: 0.12, v: intensity ? 0.22 : 0.14, type: 'bandpass', f: 1800, q: 0.7, ...mb });
      if (i % 2 === 1 || intensity) noise({ d: 0.03, v: i % 4 === 2 ? 0.08 : 0.05, type: 'highpass', f: 7000, ...mb });
      if (i % 2 === 0) tone({ f: NOTE(BASS[(bar * 2 + (i >> 3)) % 8] - (i % 8 === 6 ? -12 : 0)), d: s16 * 1.8, type: 'sawtooth', v: 0.12, lp: intensity ? 900 : 600, ...mb });
      if (intensity && LEAD[i] != null) tone({ f: NOTE(LEAD[i] + (bar % 2 ? 3 : 0)), d: s16 * 1.6, type: 'square', v: 0.035, lp: 2000, ...mb });
      next += s16; step++;
    }
  }

  return {
    unlock,
    play,
    music,
    setLevel(l) { level = l; if (l === 'off') next = 0; },
    get level() { return level; },
  };
}
