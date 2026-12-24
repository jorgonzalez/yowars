// yowars sound: every effect and the music are synthesised with WebAudio, no sound files.
// createSound() returns { unlock, play(name, opts), music(mode, intensity), ambience(rain, wind), setLevel(level) }.
// play's opts.x (0-400, the playfield's x) pans an effect left or right.
// level: 'all' (effects and music), 'fx' (effects only) or 'off'.

const NOTE = n => 440 * 2 ** ((n - 69) / 12); // MIDI note number to Hz

export function createSound(level = 'all') {
  let ac = null, out = null, fxBus = null, musicBus = null, noiseBuf = null, wet = null;
  const last = {};
  let mul = 1, cur = null, curRv = 0; // per-effect loudness, output and reverb send, set by play()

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
        // A shared reverb: a generated, decaying stereo noise burst as the room.
        const len = Math.round(ac.sampleRate * 1.9), ir = ac.createBuffer(2, len, ac.sampleRate);
        for (let c = 0; c < 2; c++) {
          const ch = ir.getChannelData(c);
          for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
        }
        const conv = ac.createConvolver(); conv.buffer = ir;
        wet = ac.createGain(); wet.gain.value = 0.32;
        wet.connect(conv).connect(out);
      }
      ac.resume?.();
    } catch { ac = null; }
  }
  const ready = () => ac && level !== 'off' && ac.state !== 'suspended';

  // A tone: frequency f gliding to `to`, with a quick attack and an exponential decay.
  function send(g, rv) { if (rv > 0 && wet) { const s = ac.createGain(); s.gain.value = rv; g.connect(s).connect(wet); } }
  function tone({ f, to, d = 0.15, type = 'sine', v = 0.1, at = 0, attack = 0.004, bus = cur || fxBus, vib = 0, lp, rv = curRv }) {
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
    send(g, rv);
    o.start(t); o.stop(t + d + 0.02);
  }
  // Filtered noise: the base of shots, hits, crashes and whooshes.
  function noise({ d = 0.1, v = 0.1, type = 'lowpass', f = 1000, to, q = 1, at = 0, attack = 0.002, bus = cur || fxBus, rv = curRv }) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * mul, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl).connect(g).connect(bus);
    send(g, rv);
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
    // Weather: thunder rolls in a moment after the flash.
    thunder: ({ at = 0 } = {}) => {
      noise({ d: 0.5, v: 0.22, type: 'highpass', f: 1200, at, attack: 0.01 });
      noise({ d: 3.2, v: 0.5, type: 'lowpass', f: 420, to: 55, at: at + 0.05, attack: 0.25 });
      noise({ d: 2.2, v: 0.25, type: 'lowpass', f: 900, to: 120, at: at + 0.4, attack: 0.4 });
      tone({ f: 46, to: 28, d: 2.8, type: 'sine', v: 0.3, at, attack: 0.3 });
    },
    // Waves and the end.
    wave:  () => { tone({ f: NOTE(55), d: 0.15, type: 'square', v: 0.05, lp: 1500 }); tone({ f: NOTE(62), d: 0.4, type: 'square', v: 0.05, at: 0.14, lp: 1500 }); noise({ d: 0.12, v: 0.12, type: 'lowpass', f: 400 }); },
    over:  () => { chord([67, 63, 60, 55], { d: 0.5, type: 'triangle', v: 0.1, step: 0.28 }); tone({ f: 55, to: 35, d: 1.6, type: 'sawtooth', v: 0.06, at: 0.84, lp: 400 }); },
  };
  // Loudness trims: narrow filtered noise loses most of its energy, so those get more.
  const VOL = { pistol: 3, rifle: 2.5, minigun: 5, laser: 4, hit: 8, kill: 3.5, knock: 10, gateTick: 3, gateFlip: 6,
    crateBreak: 6, spit: 7, thunder: 0.6, recruit: 3, spawn: 7, whoosh: 3, charge: 2, gateBad: 1.6 };
  // Minimum gap between two plays of the same effect, so big volleys don't turn into noise.
  // Reverb send per effect: big, distant sounds get the most room.
  const REV = { roar: 0.5, bossDown: 0.5, stomp: 0.3, thunder: 0.7, wave: 0.35, gateGood: 0.3, gateBad: 0.25, aid: 0.3,
    upgrade: 0.35, over: 0.55, groan: 0.45, crush: 0.25, saw: 0.15, charge: 0.3, windup: 0.3, spit: 0.2, spawn: 0.25, shotgun: 0.12, kill: 0.08 };
  const GAP = { recruit: 0.05, hit: 0.04, kill: 0.05, knock: 0.05, gateTick: 0.06, bite: 0.08, minigun: 0.06, rifle: 0.06, spawn: 0.3 };

  function play(name, opts) {
    if (!ready() || !FX[name]) return;
    const t = ac.currentTime;
    if (t - (last[name] ?? -1) < (GAP[name] ?? 0.02)) return;
    last[name] = t;
    mul = VOL[name] ?? 1; curRv = REV[name] ?? 0;
    try {
      if (opts?.x != null && ac.createStereoPanner) {
        cur = ac.createStereoPanner();
        cur.pan.value = Math.max(-0.8, Math.min(0.8, (opts.x / 200 - 1) * 0.8));
        cur.connect(fxBus);
      }
      FX[name](opts);
    } catch { /* audio refused */ }
    mul = 1; cur = null; curRv = 0;
  }

  // Ambience: rain and wind beds that follow the weather; 0..1 each, eased.
  let amb = null;
  function ambience(rain = 0, wind = 0) {
    if (!ac || ac.state === 'suspended') return;
    if (!amb) {
      const bed = (type, f, q) => {
        const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
        s.connect(fl).connect(g).connect(fxBus); s.start();
        return { fl, g };
      };
      amb = { hiss: bed('bandpass', 3200, 0.35), drum: bed('lowpass', 500, 0.7), wind: bed('bandpass', 500, 2.2), ph: 0 };
    }
    const on = level === 'off' ? 0 : 1, t = ac.currentTime;
    amb.hiss.g.gain.setTargetAtTime(0.04 * rain * on, t, 0.6);
    amb.drum.g.gain.setTargetAtTime(0.035 * rain * on, t, 0.6);
    amb.ph += 0.016;
    amb.wind.fl.frequency.setTargetAtTime(380 + 260 * Math.sin(amb.ph * 0.7) + 120 * Math.sin(amb.ph * 1.9), t, 0.3);
    amb.wind.g.gain.setTargetAtTime(0.22 * wind * on * (0.6 + 0.4 * Math.sin(amb.ph * 0.45)), t, 0.4);
  }

  // Music, in A minor and scheduled a little ahead of time.
  // title: a slow pad and arpeggio. play: drums, bass, pad and arpeggio, with a lead melody
  // in every second eight-bar section and a fill each fourth bar. Boss fight (intensity 1):
  // faster, with a harmonic-minor turn (Am F E Am), driving bass, toms and its own lead.
  const PROG = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]], ROOT = [45, 41, 48, 43];
  const PROG_B = [[57, 60, 64], [53, 57, 60], [52, 56, 59], [57, 60, 64]], ROOT_B = [45, 41, 40, 45];
  // Lead lines as indexes into the chord's tones an octave up (3 and 4 are the next octave).
  const MEL = [2, null, 1, 0, null, 1, 2, null, 3, null, 2, 1, 0, null, 1, null];
  const MEL_B = [0, 1, 2, 3, 4, null, 3, 2, 3, null, 2, 1, 2, null, 0, null];
  const ARP = [0, 1, 2, 3, 4, 3, 2, 1];
  let next = 0, step = 0, mode0 = '', boss0 = 0;
  function music(mode, intensity = 0) {
    if (!ready() || level !== 'all' || (mode !== 'play' && mode !== 'title')) { next = 0; return; }
    const title = mode === 'title', boss = !title && intensity ? 1 : 0;
    if (mode !== mode0 || boss !== boss0) { step = 0; mode0 = mode; boss0 = boss; }
    const bpm = title ? 84 : boss ? 148 : 116, s16 = 60 / bpm / 4, now = ac.currentTime;
    if (!next || next < now - 0.2) next = now + 0.05;
    while (next < now + 0.12) {
      const at = next - now, i = step % 16, bar = Math.floor(step / 16), ci = bar % 4;
      const chord = (boss ? PROG_B : PROG)[ci], root = (boss ? ROOT_B : ROOT)[ci], tones = [...chord, chord[0] + 12, chord[1] + 12];
      const mb = { bus: musicBus, at }, partB = Math.floor(bar / 8) % 2 === 1;
      // Pad: two slightly detuned saws per chord note, swelling over the bar.
      if (i === 0) for (const n of chord) for (const det of [-7, 7])
        tone({ f: NOTE(n) * 2 ** (det / 1200), d: s16 * 16 * 1.05, type: 'sawtooth', v: title ? 0.045 : 0.014, attack: title ? 0.7 : 0.3, lp: title ? 850 : boss ? 1700 : 1150, rv: 0.55, ...mb });
      // Arpeggio.
      if (title ? i % 2 === 0 : true) {
        const n = tones[ARP[(title ? i / 2 : i) % 8]] + (title ? 12 : 0);
        tone({ f: NOTE(n), d: s16 * (title ? 3 : 1.4), type: 'triangle', v: title ? 0.075 : boss ? 0.02 : 0.024, rv: 0.35, ...mb });
      }
      if (!title) {
        // Drums.
        const kick = boss ? i % 4 === 0 || i === 14 : i === 0 || i === 8 || (partB && i === 10);
        if (kick) { tone({ f: 130, to: 42, d: 0.2, type: 'sine', v: 0.55, ...mb }); noise({ d: 0.012, v: 0.08, type: 'highpass', f: 3000, ...mb }); }
        const fill = ci === 3 && i >= 13;
        if (i === 4 || i === 12 || fill) {
          const sv = (boss ? 0.24 : 0.16) * (fill && i !== 12 ? 0.7 : 1);
          noise({ d: 0.13, v: sv, type: 'bandpass', f: 1900, q: 0.7, rv: 0.2, ...mb });
          tone({ f: 210, to: 130, d: 0.07, type: 'triangle', v: 0.06, ...mb });
        }
        if (boss || i % 2 === 0) noise({ d: i === 14 && !boss ? 0.14 : 0.03, v: i % 4 === 2 ? 0.08 : 0.045, type: 'highpass', f: 7500, ...mb });
        if (i === 0 && bar % 8 === 0 && bar > 0) noise({ d: 1.3, v: 0.09, type: 'highpass', f: 5200, rv: 0.4, ...mb });
        if (boss && ci === 3 && i >= 8 && i % 2 === 0) tone({ f: [196, 165, 131, 110][(i - 8) / 2], to: 70, d: 0.22, type: 'sine', v: 0.22, ...mb });
        // Bass: eighths in play, driving sixteenths with octave jumps in a boss fight.
        if (boss || i % 2 === 0) {
          const up = boss ? i % 4 === 2 : i % 8 === 6;
          tone({ f: NOTE(root + (up ? 12 : 0)), d: s16 * (boss ? 0.9 : 1.8), type: 'sawtooth', v: boss ? 0.11 : 0.12, lp: boss ? 950 : 620, ...mb });
        }
        // Lead.
        const li = (boss ? MEL_B : partB ? MEL : [])[i];
        if (li != null) tone({ f: NOTE(tones[li] + 12), d: s16 * (boss ? 1.3 : 1.9), type: boss ? 'sawtooth' : 'square', v: boss ? 0.028 : 0.026, lp: boss ? 2600 : 2200, rv: 0.35, ...mb });
      }
      next += s16; step++;
    }
  }

  return {
    unlock,
    play,
    music,
    ambience,
    setLevel(l) { level = l; if (l === 'off') next = 0; },
    get level() { return level; },
  };
}
