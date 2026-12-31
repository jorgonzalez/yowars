import {
  W, H, ROAD_L, ROAD_R, SQUAD_Y, ROAD_SPEED, WEAPONS, ENEMIES, OBSTACLES, MAX_DRAWN,
  scaleHp, scaleBite, bossFor, spitHp, gateNeed, START_SQUAD, applyGate, improveGate, gateLabel,
  isGood, volley, wavePlan, slot, squadRadius, obstacleLoss, rng, isBossWave, TOUCH_GAIN, keyVelocity, squadDps, bossHp, bossHorde, crateGives,
  LANES, FIELD, laneOf, shotsReachHorde, inHordeLane, armoryTime, recruitEvery, RECRUIT_WALK, lanesPlan,
} from './logic.js';
import { createSound } from './sound.js';

{
  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  const MID = (ROAD_L + ROAD_R) / 2;
  const GATE_H = 30, TILE_H = 512;
  const FONT = '"Black Ops One", Impact, sans-serif';
  const OUT = '#16111a';
  const hot = window.claude?.hot;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  };

  // Best score per mode: Classic keeps the original key.
  const BEST_KEY = { classic: 'yowars.best', lanes: 'yowars.best.lanes' };
  const bests = { classic: +store.get(BEST_KEY.classic) || 0, lanes: +store.get(BEST_KEY.lanes) || 0 };
  const MODE_NAME = { classic: 'Classic', lanes: 'Three Lanes' };
  // Sound level: all (effects and music), fx (effects only) or off. The old muted key stays.
  const snd = createSound(store.get('yowars.muted') === '1' ? 'off' : store.get('yowars.music') === '0' ? 'fx' : 'all');
  let S, scale = 1, last = 0, drag = null;
  const keys = {};
  const seed = (Math.random() * 1e6) | 0;

  function fresh(saved = {}) {
    return {
      kind: saved.kind === 'lanes' ? 'lanes' : 'classic', recruits: [], recruitT: 0.5, charge: 0,
      wave: saved.wave || 1, n: saved.n || START_SQUAD, wi: saved.wi || 0, boost: saved.boost || 0, score: saved.score || 0,
      x: MID, tx: MID, enemies: [], bullets: [], gates: [], crates: [], obstacles: [], spits: [],
      parts: [], floats: [], decals: [], corpses: [], fallen: [], props: [], rings: [], propNext: 0,
      hurt: 0, slow: 0, vx: 0, shown: Math.min(saved.n || START_SQUAD, MAX_DRAWN), popT: new Array(MAX_DRAWN).fill(0),
      light: lightOf(phaseFor(saved.wave || 1)),
      plan: [], pi: 0, t: 0, fireT: 0, scroll: 0, roadV: ROAD_SPEED,
      mode: 'title', banner: null, clearT: 0, shake: 0, time: 0, muzzle: 0,
    };
  }

  // The light changes every two waves: midday, golden afternoon, dusk, night, dawn.
  const PHASES = [
    { name: 'day',   tint: [0, 0, 0, 0],          dark: 0,    darkC: [10, 14, 40], say: 'a new day' },
    { name: 'gold',  tint: [255, 170, 60, 0.12],  dark: 0,    darkC: [10, 14, 40], say: 'afternoon' },
    { name: 'dusk',  tint: [255, 80, 70, 0.14],   dark: 0.38, darkC: [50, 20, 70], say: 'dusk falls' },
    { name: 'night', tint: [40, 60, 140, 0.1],    dark: 0.66, darkC: [6, 10, 34],  say: 'night falls' },
    { name: 'dawn',  tint: [255, 150, 170, 0.12], dark: 0.18, darkC: [60, 40, 90], say: 'dawn' },
  ];
  const phaseFor = wave => PHASES[Math.floor((Math.max(1, wave) - 1) / 2) % PHASES.length];
  const lightOf = p => ({ dark: p.dark, darkC: [...p.darkC], tint: [...p.tint] });
  const easeOutBack = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

  const weaponName = () => WEAPONS[S.wi].name + (S.boost ? ` +${S.boost}` : '');
  const drawnCount = () => Math.min(S.n, MAX_DRAWN);
  const radius = () => squadRadius(S.n);
  const lanes = () => S?.kind === 'lanes';
  // The squad's bounds: the road in Classic, all three lanes in Three Lanes.
  const clampX = (x, r) => { const [l, rt] = lanes() ? FIELD : [ROAD_L, ROAD_R]; return Math.max(l + r, Math.min(rt - r, x)); };
  // The horde's bounds: in Three Lanes it never leaves the centre lane.
  const clampE = (x, r) => lanes() ? Math.max(LANES.horde[0] + r, Math.min(LANES.horde[1] - r, x)) : clampX(x, r);

  // ---------- sound ----------
  const sfx = (name, opts) => snd.play(name, opts);
  const unlockAudio = () => snd.unlock();

  // ---------- painting helpers ----------
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const fs = g => { g.fill(); g.stroke(); };
  const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
  const oval = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
  const tri = (g, a, b, c) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.closePath(); };
  function makeCanvas(w, h, res) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * res); c.height = Math.ceil(h * res);
    const g = c.getContext('2d'); g.scale(res, res);
    return [c, g];
  }
  function sprite(w, h, res, paint) {
    const [c, g] = makeCanvas(w, h, res);
    g.translate(w / 2, h / 2); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = OUT; g.lineWidth = 1.3;
    paint(g);
    return { c, w, h };
  }
  const blit = (s, x, y, k = 1) => ctx.drawImage(s.c, x - s.w * k / 2, y - s.h * k / 2, s.w * k, s.h * k);
  const shadow = (x, y, rx, ry) => { ctx.fillStyle = 'rgba(0,0,0,0.3)'; oval(ctx, x, y, rx, ry); ctx.fill(); };
  // maxW, when given, shrinks the font until the text fits that width.
  function glowText(text, x, y, size, fill = '#fff', stroke = 'rgba(20,14,24,0.75)', maxW = 0) {
    ctx.font = `${size}px ${FONT}`;
    if (maxW) { const w = ctx.measureText(text).width; if (w > maxW) { size = Math.floor(size * maxW / w); ctx.font = `${size}px ${FONT}`; } }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, size / 5); ctx.strokeStyle = stroke; ctx.strokeText(text, x, y);
    ctx.fillStyle = fill; ctx.fillText(text, x, y);
  }

  // ---------- view from behind the squad ----------
  // The rules stay on the flat 400x700 road; only drawing is projected. The squad's row keeps
  // scale 1, so steering is the same in both views. The road comes over a crest at CAM.crest:
  // whatever is beyond it is drawn before the ground, sunk, and so climbs into sight.
  let behind = store.get('yowars.view') === 'behind'; // from above unless the player chose otherwise
  const CAM = { hor: -188, row: 575, d: 483, crest: 20 };
  const depthAt = y => CAM.d / (CAM.d + SQUAD_Y - y);
  const rowAt = y => CAM.hor + (CAM.row - CAM.hor) * depthAt(y);
  const CREST_Y = rowAt(CAM.crest);
  // A road point on screen, with its scale.
  const pr = (x, y) => { if (!behind) return [x, y, 1]; const k = depthAt(y); return [W / 2 + (x - W / 2) * k, rowAt(y), k]; };
  let beyond = false; // drawing what is still behind the crest
  // Run fn, which draws around (x, y) in road coordinates, at its place in the current view.
  // foot: how far below y the thing touches the ground; pow < 1 shrinks it less with distance;
  // flat squashes it onto the road.
  function at(x, y, fn, { foot = 0, pow = 1, flat = false } = {}) {
    if (!behind) return fn();
    const fy = y + foot;
    if ((fy < CAM.crest) !== beyond) return;
    const [X, Y, k] = pr(x, Math.max(fy, CAM.crest)), s = k ** pow;
    const sink = Math.max(0, CAM.crest - fy) * 1.1;
    ctx.save(); ctx.translate(X, Y + sink); ctx.scale(s, flat ? s * Math.min(0.85, 1.58 * k) : s); ctx.translate(-x, -fy);
    fn();
    ctx.restore();
  }
  const FAR = 0.8; // enemies, gates and crates shrink a little less than the road, to stay readable

  // ---------- sprites ----------
  // Soldiers are seen from behind: helmet, backpack, the squad's weapon pointing up the road.
  const SKINS = ['#f1c7a0', '#d9a47a', '#b07a52', '#7a5236'];
  const HELMS = ['#2b5aa8', '#34629e', '#234d94'];
  const GUNS = {
    pistol:  { len: 7,  w: 2.4, c: '#262a31' },
    rifle:   { len: 11, w: 2.6, c: '#262a31' },
    shotgun: { len: 10, w: 3.4, c: '#3a2a22', stock: '#8a5a32' },
    minigun: { len: 12, w: 4.6, c: '#1f2228', barrels: true },
    laser:   { len: 12, w: 3.4, c: '#2b3e52', glow: '#7ee8ff' },
  };
  function paintSoldier(g, step, lead, v, gun) {
    const b = step ? 1.3 : -1.3, G = GUNS[gun];
    const suit = lead ? '#e8662c' : '#3b74d1', dark = lead ? '#a9441a' : '#244a8c', helm = lead ? '#7a2e10' : HELMS[v % 3];
    g.fillStyle = '#1b2b4d'; rr(g, -4.6, 3 + b * 0.5, 3.8, 7, 1.4); fs(g); rr(g, 0.8, 3 - b * 0.5, 3.8, 7, 1.4); fs(g);
    g.fillStyle = '#2a2320'; rr(g, -4.9, 8.6 + b * 0.5, 4.4, 2.6, 1); fs(g); rr(g, 0.5, 8.6 - b * 0.5, 4.4, 2.6, 1); fs(g);
    g.fillStyle = suit; rr(g, -6.2, -5.5, 12.4, 10, 3.2); fs(g);
    g.fillStyle = dark; rr(g, -4.2, -4, 8.4, 7.2, 2); fs(g);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-3.4, -3.4, 6.8, 1.3);
    g.fillStyle = '#c9b48a'; rr(g, -3, 1.4, 6, 1.6, 0.6); g.fill();
    g.fillStyle = suit; rr(g, -8, -5, 3, 6, 1.4); fs(g); rr(g, 4.6, -8.5, 3, 7, 1.4); fs(g);
    g.fillStyle = G.c; rr(g, 6.3 - G.w / 2, -6 - G.len, G.w, G.len, 0.8); fs(g);
    if (G.stock) { g.fillStyle = G.stock; g.fillRect(5, -9.5, 2.6, 3); }
    if (G.barrels) {
      g.strokeStyle = '#6a707b'; g.lineWidth = 0.6;
      for (const dx of [-1.2, 0, 1.2]) { g.beginPath(); g.moveTo(6.3 + dx, -17.5); g.lineTo(6.3 + dx, -9); g.stroke(); }
      g.strokeStyle = OUT; g.lineWidth = 1.3;
    }
    if (G.glow) { g.shadowColor = G.glow; g.shadowBlur = 5; g.fillStyle = G.glow; g.fillRect(5.4, -17.4, 1.8, 3.4); g.shadowBlur = 0; }
    else { g.fillStyle = '#4a505b'; g.fillRect(5.5, -4 - G.len, 1.6, 2); }
    g.fillStyle = SKINS[v % 4]; g.fillRect(-1.6, -6.4, 3.2, 1.6);
    g.fillStyle = helm; disc(g, 0, -9.5, 5.2); fs(g);
    g.fillStyle = 'rgba(255,255,255,0.32)'; oval(g, -1.6, -11, 2.3, 1.4); g.fill();
  }
  const solCache = {};
  const soldierSprite = (step, lead, v, gun) =>
    solCache[`${step}${lead ? 1 : 0}${v}${gun}`] ||= sprite(20, 38, 4, g => paintSoldier(g, step, lead, v, gun));
  const variant = i => (i * 7) % 6;

  const ZPAL = {
    grunt: [
      { skin: '#a397bd', shade: '#7f7399', cloth: '#6d3b4f', pants: '#3a3446' },
      { skin: '#9fb0b8', shade: '#7a8b94', cloth: '#4a5a7a', pants: '#33313d' },
      { skin: '#b5a58f', shade: '#8f7f6a', cloth: '#7a6a4a', pants: '#3d3530' },
    ],
    runner: [
      { skin: '#b9a6b4', shade: '#8f7c8b', cloth: '#b0602f', pants: '#463a4e' },
      { skin: '#a8b0a0', shade: '#848c7c', cloth: '#a8323a', pants: '#3a3446' },
      { skin: '#c0aea0', shade: '#9a887a', cloth: '#c08a2a', pants: '#2e2a36' },
    ],
    brute: [
      { skin: '#8f83a8', shade: '#6a5f84', cloth: '#4f2b5e', pants: '#2d2638' },
      { skin: '#8a95a0', shade: '#66717c', cloth: '#2f3f4f', pants: '#262a30' },
      { skin: '#a08a80', shade: '#7a645a', cloth: '#5e2a22', pants: '#2d2422' },
    ],
  };
  // The horde faces the camera, arms reaching for the squad.
  function paintZombie(g, type, f, flash, pv) {
    const p = ZPAL[type][pv], F = c => flash ? '#ffffff' : c, sw = [-2, 0, 2, 0][f];
    g.fillStyle = F(p.pants); rr(g, -5.2, 3 + sw * 0.5, 4.2, 9, 1.6); fs(g); rr(g, 1, 3 - sw * 0.5, 4.2, 9, 1.6); fs(g);
    g.fillStyle = F(p.cloth);
    g.beginPath(); g.moveTo(-8, -5); g.lineTo(8, -5); g.lineTo(7.5, 6); g.lineTo(5, 4.5); g.lineTo(3, 7);
    g.lineTo(0, 5); g.lineTo(-2.5, 7.5); g.lineTo(-5, 5); g.lineTo(-7.5, 6.5); g.closePath(); fs(g);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(1.5, -4, 5.5, 8);
    g.fillStyle = 'rgba(120,20,30,0.6)'; oval(g, -3, 0, 2.2, 1.5); g.fill();
    g.fillStyle = F(p.skin);
    rr(g, -11, -4, 3.6, 12 + sw, 1.8); fs(g); rr(g, 7.4, -4, 3.6, 12 - sw, 1.8); fs(g);
    disc(g, -9.2, 8.5 + sw, 2.1); fs(g); disc(g, 9.2, 8.5 - sw, 2.1); fs(g);
    disc(g, 0, -10.5, 6.4); fs(g);
    g.fillStyle = F(p.shade); g.beginPath(); g.arc(0, -10.5, 6.4, -Math.PI / 2, Math.PI / 2); g.fill();
    g.fillStyle = F('#2a1e2a'); tri(g, [-4, -15.5], [-2, -18.5], [0, -16]); g.fill(); tri(g, [0, -16.5], [2.5, -18.8], [3.6, -15.2]); g.fill();
    if (type === 'brute') {
      g.fillStyle = F('#e8dcc4');
      tri(g, [-5, -14], [-10, -21], [-2, -16]); fs(g); tri(g, [5, -14], [10, -21], [2, -16]); fs(g);
    }
    g.shadowColor = '#ff2d3d'; g.shadowBlur = flash ? 0 : 4;
    g.fillStyle = flash ? '#ff9aa2' : '#ff2d3d'; g.fillRect(-3.8, -11.8, 2.6, 2.4); g.fillRect(1.2, -11.8, 2.6, 2.4);
    g.shadowBlur = 0;
    g.fillStyle = '#2a1218'; rr(g, -2.6, -7.6, 5.2, 2.2, 1); g.fill();
    g.fillStyle = '#efe6d2'; g.fillRect(-1.8, -7.6, 1, 1); g.fillRect(0.6, -7.6, 1, 1);
  }
  const zCache = {};
  const zSprite = (type, f, fl, pv = 0) => zCache[type + f + fl + pv] ||= sprite(32, 42, 4, g => paintZombie(g, type, f, fl, pv));

  function paintCrate(g, aid) {
    g.fillStyle = aid ? '#eee7da' : '#b8783a'; rr(g, -18, -18, 36, 36, 3); fs(g);
    if (aid) {
      g.strokeStyle = '#cfc5b3'; g.lineWidth = 2; g.strokeRect(-14, -14, 28, 28);
      g.strokeStyle = OUT; g.lineWidth = 1.3;
      g.fillStyle = '#e33a3f'; rr(g, -4.5, -13, 9, 26, 1.5); fs(g); rr(g, -13, -4.5, 26, 9, 1.5); fs(g);
      g.fillStyle = '#e33a3f'; g.fillRect(-3.8, -3.8, 7.6, 7.6);
    } else {
      g.strokeStyle = '#86501f'; g.lineWidth = 1.6;
      for (const y of [-6, 6]) { g.beginPath(); g.moveTo(-17, y); g.lineTo(17, y); g.stroke(); }
      g.strokeStyle = 'rgba(255,225,180,0.28)'; g.lineWidth = 0.8;
      for (const y of [-14, -10, -2, 2, 10, 14]) { g.beginPath(); g.moveTo(-16, y); g.bezierCurveTo(-6, y - 1.5, 4, y + 1.5, 16, y); g.stroke(); }
      g.strokeStyle = OUT; g.lineWidth = 1.3;
      g.fillStyle = '#9a6230'; g.save(); g.rotate(Math.PI / 4); rr(g, -24, -3, 48, 6, 1); fs(g); g.restore();
    }
    for (const [x, y] of [[-18, -18], [11, -18], [-18, 11], [11, 11]]) {
      g.fillStyle = '#6b707a'; rr(g, x, y, 7, 7, 1.5); fs(g);
      g.fillStyle = '#d3d6dc'; disc(g, x + 3.5, y + 3.5, 1); g.fill();
    }
  }
  const CRATE = { wood: sprite(40, 40, 4, g => paintCrate(g, false)), aid: sprite(40, 40, 4, g => paintCrate(g, true)) };

  // ---------- bosses (drawn as vectors each frame, they are big) ----------
  const BOSS_PAINT = {
    hulk(g, sw) {
      g.fillStyle = '#2d2638'; rr(g, -11, 6 + sw * 0.4, 8, 13, 3); fs(g); rr(g, 3, 6 - sw * 0.4, 8, 13, 3); fs(g);
      g.fillStyle = '#8f83a8'; oval(g, 0, -1, 19, 13); fs(g);
      g.fillStyle = '#4f2b5e'; rr(g, -14, -4, 28, 11, 5); fs(g);
      g.fillStyle = '#2a1e22'; g.fillRect(-14, 4, 28, 3);
      g.fillStyle = 'rgba(0,0,0,0.2)'; oval(g, 7, 0, 10, 10); g.fill();
      g.fillStyle = '#e8dcc4'; tri(g, [-19, -6], [-23, -15], [-13, -10]); fs(g); tri(g, [19, -6], [23, -15], [13, -10]); fs(g);
      g.fillStyle = '#8f83a8'; rr(g, -25, -6, 8, 20 + sw, 4); fs(g); rr(g, 17, -6, 8, 20 - sw, 4); fs(g);
      disc(g, -21, 15 + sw, 5.5); fs(g); disc(g, 21, 15 - sw, 5.5); fs(g);
      disc(g, 0, -14, 7); fs(g);
      g.fillStyle = '#6a5f84'; g.beginPath(); g.arc(0, -14, 7, -Math.PI / 2, Math.PI / 2); g.fill();
      g.fillStyle = '#e8dcc4';
      g.beginPath(); g.moveTo(-5, -19); g.quadraticCurveTo(-13, -22, -12, -29); g.lineTo(-2, -20); g.closePath(); fs(g);
      g.beginPath(); g.moveTo(5, -19); g.quadraticCurveTo(13, -22, 12, -29); g.lineTo(2, -20); g.closePath(); fs(g);
      eyes(g, [[-4, -15.5], [1.4, -15.5]], 2.6, 2.4);
      g.fillStyle = '#2a1218'; rr(g, -4, -10.8, 8, 3, 1); g.fill();
      g.strokeStyle = 'rgba(70,10,25,0.65)'; g.beginPath(); g.moveTo(-8, -7); g.lineTo(-2, -1); g.moveTo(3, -6); g.lineTo(8, 0); g.stroke(); g.strokeStyle = OUT;
    },
    brood(g, sw, t) {
      g.fillStyle = '#3a3446';
      [[-13, 7], [-6, 10], [1, 10], [8, 7]].forEach(([x, y], i) => { rr(g, x, y + (i % 2 ? sw : -sw) * 0.5, 4.5, 9, 2); fs(g); });
      g.fillStyle = '#a487a8'; rr(g, -23, -4, 5, 14 + sw, 2.5); fs(g); rr(g, 18, -4, 5, 14 - sw, 2.5); fs(g);
      g.fillStyle = '#a487a8'; oval(g, 0, 0, 19, 16); fs(g);
      g.fillStyle = 'rgba(0,0,0,0.18)'; oval(g, 6, 3, 12, 11); g.fill();
      [[-9, -3, 4], [6, -6, 3.4], [-2, 6, 3.8], [10, 5, 3], [-12, 7, 2.6], [3, -1, 2.4], [-5, -9, 2.4]].forEach(([x, y, r], i) => {
        g.shadowColor = '#ffcf5a'; g.shadowBlur = 4 + 3 * Math.sin(t * 2 + i);
        g.fillStyle = '#ffcf5a'; disc(g, x, y, r); fs(g); g.shadowBlur = 0;
        g.fillStyle = '#fff3c0'; disc(g, x - r * 0.3, y - r * 0.3, r * 0.35); g.fill();
      });
      g.fillStyle = '#b49ab8'; disc(g, 0, -16, 7.5); fs(g);
      eyes(g, [[-4.5, -18.5], [-0.7, -19.6], [3, -18.5], [-3, -15.5], [1.6, -15.5]], 1.8, 1.8);
      g.fillStyle = '#2a1218'; rr(g, -3, -12.6, 6, 2.2, 1); g.fill();
    },
    spitter(g, sw, t, e) {
      g.fillStyle = '#e6c25a';
      [[-8, -12, 6], [8, -12, 6], [0, -16, 5]].forEach(([x, y, r], i) => {
        g.shadowColor = '#ffb21f'; g.shadowBlur = 5 + 3 * Math.sin(t * 3 + i); disc(g, x, y, r); fs(g); g.shadowBlur = 0;
      });
      g.fillStyle = '#3a3446'; rr(g, -8, 5 + sw * 0.4, 6, 12, 2.5); fs(g); rr(g, 2, 5 - sw * 0.4, 6, 12, 2.5); fs(g);
      g.fillStyle = '#9c9ab0'; oval(g, 0, -2, 14, 11); fs(g);
      g.fillStyle = 'rgba(0,0,0,0.2)'; oval(g, 5, -1, 8, 8); g.fill();
      g.fillStyle = '#9c9ab0'; rr(g, -18, -3, 4, 13 + sw, 2); fs(g); rr(g, 14, -3, 4, 13 - sw, 2); fs(g);
      rr(g, -5, 2, 10, 8, 4); fs(g);
      oval(g, 0, 11, 8.5, 7); fs(g);
      const charge = e.boss.every ? 1 - Math.max(0, e.abT) / e.boss.every : 0;
      g.shadowColor = '#ffb21f'; g.shadowBlur = 4 + charge * 10;
      g.fillStyle = charge > 0.7 ? '#ffe27a' : '#ff9d1f'; oval(g, 0, 13.5, 5, 2.6 + charge * 1.6); fs(g); g.shadowBlur = 0;
      eyes(g, [[-4.6, 7.5], [2.2, 7.5]], 2.4, 2);
    },
    charger(g, sw, t, e) {
      g.fillStyle = '#2d2638'; rr(g, -12, 4 + sw * 0.5, 8, 14, 3); fs(g); rr(g, 4, 4 - sw * 0.5, 8, 14, 3); fs(g);
      g.fillStyle = '#7d7390'; rr(g, -23, -4, 7, 16 + sw, 3); fs(g); rr(g, 16, -4, 7, 16 - sw, 3); fs(g);
      oval(g, 0, -2, 18, 13); fs(g);
      for (const x of [-16, -5, 6]) {
        g.fillStyle = '#6f6a7a'; rr(g, x, -14 + (x === -5 ? -2 : 0), 10, 9, 2); fs(g);
        g.fillStyle = '#a7a2b3'; g.fillRect(x + 1.5, -12.5 + (x === -5 ? -2 : 0), 7, 1.4);
        g.fillStyle = '#d6d2de'; disc(g, x + 2.5, -7.5 + (x === -5 ? -2 : 0), 0.9); g.fill(); disc(g, x + 7.5, -7.5 + (x === -5 ? -2 : 0), 0.9); g.fill();
      }
      g.fillStyle = '#cfc6b4'; g.beginPath(); g.moveTo(-12, 1); g.quadraticCurveTo(0, 24, 12, 1); g.closePath(); fs(g);
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.moveTo(0, 2); g.quadraticCurveTo(6, 18, 12, 1); g.closePath(); g.fill();
      g.fillStyle = '#efe6d2'; tri(g, [-3.2, 13], [3.2, 13], [0, 25]); fs(g);
      eyes(g, [[-7, 3.5], [3.4, 3.5]], 3.6, 1.6, e.wind > 0 ? '#ffffff' : '#ff2d3d');
    },
  };
  function eyes(g, list, w, h, c = '#ff2d3d') {
    g.shadowColor = c; g.shadowBlur = 5; g.fillStyle = c;
    for (const [x, y] of list) g.fillRect(x, y, w, h);
    g.shadowBlur = 0;
  }
  // The lane a boss is about to charge down.
  function drawChargeLane(e) {
    if (!(e.wind > 0)) return;
    ctx.fillStyle = `rgba(255,40,60,${0.12 + 0.1 * Math.sin(S.time * 30)})`;
    if (!behind) { ctx.fillRect(e.tx - e.r, e.y, e.r * 2, SQUAD_Y + 30 - e.y); return; }
    const y0 = Math.max(CAM.crest, e.y), y1 = SQUAD_Y + 30;
    ctx.beginPath();
    for (const [x, y] of [[e.tx - e.r, y0], [e.tx + e.r, y0], [e.tx + e.r, y1], [e.tx - e.r, y1]]) { const [X, Y] = pr(x, y); ctx.lineTo(X, Y); }
    ctx.closePath(); ctx.fill();
  }
  function drawBoss(e) {
    const s = e.r / 20, sw = Math.sin(e.ph) * 2.5;
    if (!behind) drawChargeLane(e);
    shadow(e.x, e.y + e.r * 0.85, e.r * 0.95, e.r * 0.3);
    ctx.save();
    ctx.translate(e.x + (e.wind > 0 ? (Math.random() - 0.5) * 3 : 0), e.y);
    ctx.scale(s, s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
    BOSS_PAINT[e.boss.id](ctx, sw, S.time, e);
    if (e.flash > 0) { ctx.globalAlpha = 0.18; ctx.fillStyle = '#fff'; oval(ctx, 0, -2, 22, 22); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  // ---------- ground: one pre-painted tile that scrolls ----------
  function buildGround() {
    const [c, g] = makeCanvas(W, TILE_H, 2), r = rng(7);
    const wrap = (y, fn) => { for (const o of [-TILE_H, 0, TILE_H]) fn(y + o); };
    g.fillStyle = '#d8b072'; g.fillRect(0, 0, W, TILE_H);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = ['#c99f62', '#e6c58c', '#b98f56', '#dcb77c'][i % 4];
      g.fillRect(r() * W, r() * TILE_H, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    g.strokeStyle = 'rgba(150,105,55,0.4)'; g.lineWidth = 1.2;
    for (let i = 0; i < 36; i++) {
      const x = i % 2 ? 6 + r() * 24 : W - 30 + r() * 24, y = r() * TILE_H, rad = 6 + r() * 6;
      wrap(y, yy => { g.beginPath(); g.arc(x, yy, rad, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); });
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (let y = 24; y < TILE_H; y += 48 + r() * 40) {
      for (const side of [0, 1]) {
        if (r() < 0.35) continue;
        const x = side ? W - 19 + (r() - 0.5) * 12 : 19 + (r() - 0.5) * 12, k = r(), yy0 = y + (r() - 0.5) * 20;
        wrap(yy0, yy => prop(g, k, x, yy));
      }
    }
    g.fillStyle = '#34303a'; g.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, TILE_H);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = ['#2b2830', '#3d3943', '#29262d', '#433f4a'][i % 4];
      g.fillRect(ROAD_L + r() * (ROAD_R - ROAD_L), r() * TILE_H, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    for (let i = 0; i < 8; i++) {
      const x = ROAD_L + 14 + r() * 260, y = r() * TILE_H, w = 30 + r() * 50, h = 20 + r() * 40;
      wrap(y, yy => { g.fillStyle = 'rgba(0,0,0,0.13)'; rr(g, x, yy, w, h, 6); g.fill(); });
    }
    for (let i = 0; i < 6; i++) {
      const x = ROAD_L + 30 + r() * 240, y = r() * TILE_H, rx = 8 + r() * 10;
      wrap(y, yy => { g.fillStyle = 'rgba(10,6,14,0.22)'; oval(g, x, yy, rx, rx * 0.55); g.fill(); });
    }
    g.strokeStyle = 'rgba(12,8,16,0.5)'; g.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      const pts = [[ROAD_L + 14 + r() * 280, r() * TILE_H]];
      for (let k = 0; k < 4; k++) pts.push([pts[k][0] + (r() - 0.5) * 22, pts[k][1] + 4 + r() * 10]);
      wrap(0, o => { g.beginPath(); pts.forEach(([x, y], k) => k ? g.lineTo(x, y + o) : g.moveTo(x, y + o)); g.stroke(); });
    }
    g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 5;
    for (const lane of [ROAD_L + 72, ROAD_R - 72]) for (const dx of [-11, 11]) {
      g.beginPath();
      for (let y = 0; y <= TILE_H; y += 8) g.lineTo(lane + dx + Math.sin(y / TILE_H * Math.PI * 4 + lane) * 7, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ROAD_L + 7, 0, 4, TILE_H); g.fillRect(ROAD_R - 11, 0, 4, TILE_H);
    for (let y = 0; y < TILE_H; y += 16) {
      g.fillStyle = (y / 16) % 2 ? '#ece2cf' : '#c8362e';
      g.fillRect(ROAD_L, y, 7, 16); g.fillRect(ROAD_R - 7, y, 7, 16);
    }
    g.fillStyle = 'rgba(236,226,207,0.7)';
    for (let y = 16; y < TILE_H; y += 64) g.fillRect(MID - 3, y, 6, 32);
    g.fillStyle = 'rgba(236,226,207,0.42)';
    for (const [ax, ay] of [[(ROAD_L + MID) / 2, 120], [(MID + ROAD_R) / 2, 390]]) {
      g.fillRect(ax - 3, ay, 6, 26);
      g.beginPath(); g.moveTo(ax - 10, ay + 2); g.lineTo(ax, ay - 12); g.lineTo(ax + 10, ay + 2); g.closePath(); g.fill();
    }
    for (let x = ROAD_L + 14; x < ROAD_R - 20; x += 22) g.fillRect(x, 250, 12, 30);
    for (const [px, py, rx] of [[ROAD_L + 60, 60, 16], [ROAD_R - 90, 200, 12], [ROAD_L + 120, 455, 20]]) {
      g.fillStyle = 'rgba(55,72,100,0.45)'; oval(g, px, py, rx, rx * 0.45); g.fill();
      g.strokeStyle = 'rgba(200,220,255,0.28)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(px - rx * 0.2, py - 1, rx * 0.6, rx * 0.2, 0, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    }
    return c;
  }
  function prop(g, k, x, y) {
    g.strokeStyle = OUT; g.lineWidth = 1.2;
    g.fillStyle = 'rgba(0,0,0,0.25)'; oval(g, x + 2, y + 6, 10, 3.5); g.fill();
    if (k < 0.35) {
      g.fillStyle = '#9b8a76'; oval(g, x, y, 9, 6.5); fs(g);
      g.fillStyle = '#c3b39d'; oval(g, x - 2.5, y - 2.5, 3.5, 2); g.fill();
    } else if (k < 0.6) {
      g.strokeStyle = '#7a5a32'; g.lineWidth = 1.4;
      for (let a = -2.6; a <= -0.5; a += 0.35) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + Math.cos(a) * 11, y + 4 + Math.sin(a) * 11); g.stroke(); }
      g.strokeStyle = '#a77f48';
      for (let a = -2.3; a <= -0.8; a += 0.5) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + Math.cos(a) * 7, y + 4 + Math.sin(a) * 7); g.stroke(); }
    } else if (k < 0.8) {
      g.fillStyle = '#a2452a'; rr(g, x - 6, y - 8, 12, 15, 2); fs(g);
      g.fillStyle = '#5e2716'; g.fillRect(x - 6, y - 4, 12, 1.6); g.fillRect(x - 6, y + 2, 12, 1.6);
      g.fillStyle = '#c45a36'; oval(g, x, y - 8, 6, 2.4); fs(g);
    } else {
      for (const dy of [3, -2]) {
        g.fillStyle = '#26232a'; oval(g, x, y + dy, 9, 4.5); fs(g);
        g.fillStyle = '#4a4550'; oval(g, x, y + dy, 4.5, 2); g.fill();
      }
    }
  }
  const GROUND = buildGround();
  function buildLanesGround() {
    const [c, g] = makeCanvas(W, TILE_H, 2), r = rng(11);
    g.fillStyle = '#d8b072'; g.fillRect(0, 0, W, TILE_H);
    const paint = ([l, rt], base, specks) => {
      g.fillStyle = base; g.fillRect(l, 0, rt - l, TILE_H);
      for (let i = 0; i < 500; i++) { g.fillStyle = specks[i % specks.length]; g.fillRect(l + r() * (rt - l), r() * TILE_H, 1 + r() * 1.5, 1 + r() * 1.5); }
    };
    paint(LANES.armory, '#5a4636', ['#4c3a2c', '#6a5442', '#544032']);
    paint(LANES.horde, '#34303a', ['#2c2831', '#3d3944', '#302c36']);
    paint(LANES.recruits, '#3a4a44', ['#33423c', '#43544d', '#36463f']);
    g.fillStyle = 'rgba(236,226,207,0.6)';
    const mid = (LANES.horde[0] + LANES.horde[1]) / 2;
    for (let y = 16; y < TILE_H; y += 64) g.fillRect(mid - 3, y, 6, 30);
    for (const x of [LANES.armory[1], LANES.horde[0] - 7, LANES.horde[1], LANES.recruits[0] - 7]) for (let y = 0; y < TILE_H; y += 16) {
      g.fillStyle = (y / 16) % 2 ? '#ece2cf' : '#c8362e'; g.fillRect(x, y, 7, 16);
    }
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(LANES.horde[0], 0, 4, TILE_H); g.fillRect(LANES.horde[1] - 4, 0, 4, TILE_H);
    return c;
  }
  const GROUND_LANES = buildLanesGround();
  const VIGNETTE = (() => {
    const [c, g] = makeCanvas(W, H, 1);
    const rad = g.createRadialGradient(W / 2, H * 0.55, H * 0.3, W / 2, H * 0.55, H * 0.78);
    rad.addColorStop(0, 'rgba(10,6,14,0)'); rad.addColorStop(1, 'rgba(10,6,14,0.5)');
    g.fillStyle = rad; g.fillRect(0, 0, W, H);
    const haze = g.createLinearGradient(0, 0, 0, 140);
    haze.addColorStop(0, 'rgba(255,190,120,0.22)'); haze.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = haze; g.fillRect(0, 0, W, 140);
    return c;
  })();

  const HURT = (() => {
    const [c, g] = makeCanvas(W, H, 1);
    const rad = g.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.72);
    rad.addColorStop(0, 'rgba(255,30,50,0)'); rad.addColorStop(1, 'rgba(255,30,50,0.85)');
    g.fillStyle = rad; g.fillRect(0, 0, W, H);
    return c;
  })();
  const DUST = Array.from({ length: 22 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.5, a: 0.05 + Math.random() * 0.12, vx: -6 - Math.random() * 12 }));

  // ---------- weather ----------
  // Each light phase has its own air: dust by day, pollen in the afternoon, leaves at dusk,
  // rain and lightning at night, mist at dawn. Amounts ease in and out with the light.
  // Weather is only drawn; it never touches the rules.
  const WEATHER_OF = { day: 'dust', gold: 'pollen', dusk: 'leaves', night: 'rain', dawn: 'mist' };
  const WX = { amt: { dust: 1, pollen: 0, leaves: 0, rain: 0, mist: 0 }, flash: 0, boltT: 4, bolt: null, splash: [] };
  const RAIN = Array.from({ length: 120 }, () => ({ x: Math.random() * (W + 120), y: Math.random() * H, l: 9 + Math.random() * 12, v: 560 + Math.random() * 260 }));
  const LEAF_C = ['#c8642a', '#e0952f', '#9a4a22', '#d8b040', '#b5532b'];
  const LEAVES = Array.from({ length: 24 }, () => ({ x: Math.random() * W, y: Math.random() * H, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 5, sw: Math.random() * 6, s: 4.5 + Math.random() * 3, c: LEAF_C[(Math.random() * LEAF_C.length) | 0] }));
  const POLLEN = Array.from({ length: 30 }, () => ({ x: Math.random() * W, y: Math.random() * H, ph: Math.random() * 6, r: 1.2 + Math.random() * 1.6 }));
  const MIST = Array.from({ length: 7 }, (_, i) => ({ x: Math.random() * W, y: (i + 0.5) * H / 7, w: 180 + Math.random() * 160, h: 50 + Math.random() * 40, vx: (i % 2 ? -1 : 1) * (5 + Math.random() * 9) }));
  const MIST_IMG = (() => {
    const [c, g] = makeCanvas(64, 64, 1), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(236,230,246,0.5)'); r.addColorStop(0.6, 'rgba(236,230,246,0.2)'); r.addColorStop(1, 'rgba(236,230,246,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return c;
  })();
  function makeBolt() {
    const pts = [[40 + Math.random() * (W - 80), -10]];
    while (pts.at(-1)[1] < 170 + Math.random() * 120) { const [x, y] = pts.at(-1); pts.push([x + (Math.random() - 0.5) * 46, y + 14 + Math.random() * 22]); }
    return pts;
  }
  function moveWeather(dt, road) {
    const want = WEATHER_OF[phaseFor(S.wave).name], k = Math.min(1, dt * 0.45), A = WX.amt;
    for (const key in A) A[key] += ((key === want ? 1 : 0) - A[key]) * k;
    for (const d of DUST) d.a0 ??= d.a;
    for (const d of DUST) d.a = d.a0 * (0.25 + 0.75 * A.dust);
    if (A.rain > 0.02) {
      for (const d of RAIN) {
        d.y += d.v * dt + road; d.x -= d.v * 0.2 * dt;
        if (d.y > H + 10) {
          d.y -= H + 40; d.x = Math.random() * (W + 120);
          if (WX.splash.length < 36 && Math.random() < A.rain) WX.splash.push({ x: Math.random() * W, y: 40 + Math.random() * (H - 40), t: 0 });
        }
      }
      // Lightning: a bright flicker, a bolt over the verges, and thunder a moment later.
      if (A.rain > 0.7 && (WX.boltT -= dt) <= 0) {
        WX.boltT = 6 + Math.random() * 8; WX.flash = 1; WX.bolt = makeBolt();
        sfx('thunder', { at: 0.25 + Math.random() * 0.6 });
      }
    }
    for (const p of WX.splash) { p.t += dt; p.y += road; }
    WX.splash = WX.splash.filter(p => p.t < 0.32);
    WX.flash = Math.max(0, WX.flash - dt * 2.2);
    if (WX.flash === 0) WX.bolt = null;
    if (A.leaves > 0.02) for (const l of LEAVES) {
      l.y += road * 0.8 + 26 * dt; l.x += (Math.sin(S.time * 1.6 + l.sw) * 26 - 12) * dt; l.rot += l.vr * dt;
      if (l.y > H + 10) { l.y = -10; l.x = Math.random() * (W + 40); }
      if (l.x < -10) l.x += W + 20;
    }
    if (A.pollen > 0.02) for (const p of POLLEN) {
      p.y += road * 0.5 + 5 * dt; p.x += Math.sin(S.time * 0.9 + p.ph) * 9 * dt;
      if (p.y > H + 5) { p.y = -5; p.x = Math.random() * W; }
    }
    if (A.mist > 0.02) for (const m of MIST) {
      m.x += m.vx * dt; m.y += road * 0.7;
      if (m.y - m.h > H) m.y = -m.h;
      if (m.x - m.w / 2 > W) m.x = -m.w / 2; else if (m.x + m.w / 2 < 0) m.x = W + m.w / 2;
    }
  }
  // Under the night layer: leaves (they darken with dusk).
  function drawWeatherLow() {
    const A = WX.amt;
    if (A.leaves > 0.02) {
      ctx.strokeStyle = 'rgba(40,20,10,0.5)'; ctx.lineWidth = 0.6;
      for (const l of LEAVES) {
        ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot); ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(l.rot * 1.3)));
        ctx.globalAlpha = 0.9 * A.leaves; ctx.fillStyle = l.c;
        ctx.beginPath(); ctx.ellipse(0, 0, l.s, l.s * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }
  // Over the night layer: rain, splashes, mist, pollen glints and the lightning flash.
  function drawWeatherHigh() {
    const A = WX.amt;
    if (A.mist > 0.02) {
      ctx.globalAlpha = A.mist;
      for (const m of MIST) ctx.drawImage(MIST_IMG, m.x - m.w / 2, m.y - m.h / 2, m.w, m.h);
      ctx.globalAlpha = 1;
    }
    if (A.pollen > 0.02) {
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ffe2a0';
      for (const p of POLLEN) { ctx.globalAlpha = A.pollen * (0.3 + 0.5 * (0.5 + 0.5 * Math.sin(S.time * 3 + p.ph * 4))); disc(ctx, p.x, p.y, p.r); ctx.fill(); }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    if (A.rain > 0.02) {
      ctx.strokeStyle = 'rgba(190,210,255,1)'; ctx.lineWidth = 1.1; ctx.globalAlpha = 0.36 * A.rain;
      ctx.beginPath();
      for (const d of RAIN) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + d.l * 0.2, d.y - d.l); }
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (const p of WX.splash) {
        if (behind && p.y < CREST_Y) continue;
        const k = p.t / 0.32; ctx.globalAlpha = (1 - k) * 0.45 * A.rain;
        ctx.strokeStyle = '#cfe0ff'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 1.5 + k * 6, 0.6 + k * 2.2, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (WX.flash > 0) {
      const f = WX.flash * (0.65 + 0.35 * Math.sin(WX.flash * 40));
      if (WX.bolt && WX.flash > 0.45) {
        ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
        for (const [lw, a] of [[6, 0.25], [2, 0.9]]) {
          ctx.strokeStyle = `rgba(210,225,255,${a})`; ctx.lineWidth = lw; ctx.beginPath();
          WX.bolt.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 0.28 * f; ctx.fillStyle = '#dfe8ff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    }
  }

  // Roadside set pieces ride on the verges; dead trees overhang the road in front of the action.
  const PROP_KINDS = ['car', 'sign', 'sandbags', 'tree', 'tree', 'car'];
  // A dead tree seen from above: limbs that fork twice, reaching mostly over the road.
  const treeCache = {};
  function treeSprite(side, n) {
    return treeCache[`${side}${n}`] ||= sprite(120, 120, 3, g => {
      const r = rng(n * 131 + (side > 0 ? 7 : 0));
      const limb = (x, y, a, L, w, d) => {
        const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L;
        g.strokeStyle = '#2e2118'; g.lineWidth = w + 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = '#5a4230'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        if (d > 0) for (const t of [-1, 1]) limb(x2, y2, a + t * (0.35 + r() * 0.3), L * (0.55 + r() * 0.15), w * 0.62, d - 1);
      };
      const face = side < 0 ? 0 : Math.PI;
      for (let i = 0; i < 6; i++) limb(0, 0, face + (i - 2.5) * 0.55 + (r() - 0.5) * 0.3, 22 + r() * 12, 4.5, 2);
      g.fillStyle = '#4a3626'; g.strokeStyle = OUT; g.lineWidth = 1.3; disc(g, 0, 0, 7.5); g.fill(); g.stroke();
      g.strokeStyle = '#6b5038'; g.lineWidth = 1; disc(g, 0, 0, 4.5); g.stroke();
    });
  }
  function makeProp(y) {
    const side = Math.random() < 0.5 ? -1 : 1, kind = PROP_KINDS[(Math.random() * PROP_KINDS.length) | 0];
    const x = kind === 'tree' ? (side < 0 ? 22 : W - 22) : side < 0 ? 16 + Math.random() * 6 : W - 16 - Math.random() * 6;
    return { kind, side, x, y, rot: (Math.random() - 0.5) * 0.6, k: Math.random(), n: (Math.random() * 8) | 0 };
  }
  function seedProps() {
    S.props = [];
    if (lanes()) return;
    for (let y = -40; y < H; y += 130 + Math.random() * 120) S.props.push(makeProp(y));
    S.propNext = 140 + Math.random() * 160;
  }

  // ---------- spawning ----------
  function addEnemy(type, x, y) {
    const d = ENEMIES[type], hp = scaleHp(type, S.wave);
    S.enemies.push({
      type, x: clampE(x, d.r), y, hp, maxHp: hp, r: d.r, bite: scaleBite(type, S.wave), score: d.score, pv: (Math.random() * 3) | 0,
      walk: d.walk * (1 + Math.min(S.wave, 15) * 0.03), flash: 0, ph: Math.random() * 6,
    });
  }

  function spawn(ev) {
    if (ev.kind === 'enemies') {
      for (let i = 0; i < ev.count; i++)
        addEnemy(ev.type, ev.x + ((i % 3) - 1) * 26 + (Math.random() - 0.5) * 10, -20 - Math.floor(i / 3) * 28 - Math.random() * 8);
    } else if (ev.kind === 'boss') {
      const b = bossFor(S.wave), hp = bossHp(b.hp, squadDps(S.n, S.wi, S.boost), b.mini);
      S.hordeT = 1.5;
      S.enemies.push({
        type: 'boss', boss: b, mini: b.mini, x: ev.x, y: -b.r * 1.3, hp, maxHp: hp, r: b.r, walk: b.walk,
        bite: b.bite, score: b.score, flash: 0, ph: 0, abT: b.every || 0, wind: 0, charging: 0, tx: ev.x, enterT: 1.6,
      });
      for (let i = 0; i < b.escorts; i++) addEnemy('brute', ev.x + (i % 2 ? 1 : -1) * (b.r + 26 + Math.floor(i / 2) * 22), -b.r - 10);
      S.banner = { text: b.name, sub: b.mini ? 'mini boss' : 'boss', t: 2.4 };
      for (let i = 0; i < 26; i++) puff(ev.x + (Math.random() - 0.5) * b.r * 3, 8 + Math.random() * 20, '#d8b072', 2, 70);
      S.shake = Math.min(0.4, S.shake + 0.25);
      sfx('roar', { mini: b.mini, id: b.id, x: ev.x });
    } else if (ev.kind === 'gate') {
      S.gates.push({ y: -GATE_H, used: false, left: { ...ev.left, hits: 0, flash: 0 }, right: { ...ev.right, hits: 0, flash: 0 } });
    } else if (ev.kind === 'crate') {
      S.crates.push({ x: ev.x, y: -30, hp: ev.hp, maxHp: ev.hp, reward: ev.reward, amount: ev.amount, flash: 0 });
    } else if (ev.kind === 'obstacle') {
      const o = OBSTACLES[ev.type];
      S.obstacles.push({ type: ev.type, cx: ev.x, x: ev.x, w: ev.w, h: o.h, sweep: ev.sweep ?? (o.sweep || 0), y: -o.h, used: false, ph: Math.random() * 6, spin: 0 });
    }
  }

  function startWave() {
    S.plan = (lanes() ? lanesPlan : wavePlan)(S.wave, seed);
    S.pi = 0; S.t = 0; S.clearT = 0;
    S.banner = { text: `Wave ${S.wave}`, t: 1.6 };
    sfx('wave');
    if (S.wave > 1 && phaseFor(S.wave) !== phaseFor(S.wave - 1)) S.banner.sub = phaseFor(S.wave).say;
  }

  // ---------- effects ----------
  function puff(x, y, c, k = 6, sp = 90, glow = false) {
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2, s = sp * (0.3 + Math.random());
      S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.3, c, size: 2 + Math.random() * 2.5, glow });
    }
  }
  const float = (x, y, text, c) => S.floats.push({ x, y, text, c, life: 1.1 });
  function splat(x, y, r, c = '#4b2a45') {
    const drops = Array.from({ length: 5 }, () => [(Math.random() - 0.5) * r * 2.4, (Math.random() - 0.5) * r * 1.4, r * (0.15 + Math.random() * 0.25)]);
    S.decals.push({ x, y, r, c, rot: Math.random() * 3, drops });
    if (S.decals.length > 80) S.decals.shift();
  }
  function crack(x, y, r) {
    const lines = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, pts = [[0, 0]];
      for (let k = 0; k < 3; k++) {
        const [px, py] = pts[k], b = a + (Math.random() - 0.5) * 0.9;
        pts.push([px + Math.cos(b) * r * 0.35, py + Math.sin(b) * r * 0.2]);
      }
      lines.push(pts);
    }
    S.decals.push({ crack: true, x, y, r, lines });
    if (S.decals.length > 80) S.decals.shift();
  }
  function loseSoldiers(loss, color = '#ff4d5a') {
    if (loss <= 0) return;
    const k = Math.min(loss, 14), drawn = drawnCount();
    for (let i = 0; i < k; i++) {
      const [ox, oy] = slot((Math.random() * drawn) | 0);
      S.fallen.push({ x: S.x + ox, y: SQUAD_Y + oy, vx: (ox >= 0 ? 1 : -1) * (40 + Math.random() * 90), vz: 120 + Math.random() * 110, z: 0, rot: 0, vr: (Math.random() - 0.5) * 16, t: 0, v: variant(i + 3) });
    }
    S.hurt = Math.min(0.55, S.hurt + 0.22 + loss / 80);
    S.n -= loss;
    S.shake = Math.min(0.45, S.shake + 0.12 + Math.min(0.2, loss / 40));
    puff(S.x, SQUAD_Y, color, 10 + Math.min(20, loss), 120);
    float(S.x, SQUAD_Y - radius() - 18, `-${loss}`, '#ff6b74');
    sfx('bite', { big: loss > 10 });
  }

  // ---------- combat ----------
  function fire() {
    const w = WEAPONS[S.wi], { shooters, dmg } = volley(S.n, w, S.boost), side = lanes() && !shotsReachHorde(S.x);
    for (let i = 0; i < shooters; i++) {
      const [ox, oy] = slot(i);
      for (let p = 0; p < w.pellets; p++) {
        const fan = w.pellets > 1 ? (p / (w.pellets - 1) - 0.5) * w.spread * 2 : 0;
        const a = -Math.PI / 2 + fan + (Math.random() - 0.5) * w.spread * (w.pellets > 1 ? 0.3 : 1);
        S.bullets.push({
          x: S.x + ox + 6.3, side, y: SQUAD_Y + oy - 23 - Math.random() * 4,
          vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
          dmg, pierce: w.pierce, color: w.color, laser: w.id === 'laser', seen: null,
        });
      }
    }
    if (w.id !== 'laser') {
      for (let i = 0; i < Math.min(shooters, 5); i++) {
        const [ox, oy] = slot(i);
        S.parts.push({ x: S.x + ox + 8, y: SQUAD_Y + oy - 12, vx: 40 + Math.random() * 60, vy: -20 - Math.random() * 40, life: 0.45, c: '#e6b14a', size: 2, casing: true, rot: Math.random() * 3, vr: 18 });
      }
    }
    S.muzzle = 0.05;
    sfx(w.id);
  }

  function killEnemy(e) {
    S.score += e.score;
    if (e.type === 'boss') {
      puff(e.x, e.y, '#ffb347', 50, 240, true);
      puff(e.x, e.y, '#b9a7d9', 40, 180);
      splat(e.x, e.y, e.r * 1.1, '#3a1d33');
      S.rings.push({ x: e.x, y: e.y, r: e.r, life: 0.7, max: e.r * 6 }, { x: e.x, y: e.y, r: e.r * 0.5, life: 0.9, max: e.r * 4 });
      S.slow = 0.9;
      S.banner = { text: `${e.boss.name} down`, t: 1.8 };
      S.shake = 0.6;
      sfx('bossDown', { x: e.x });
    } else {
      puff(e.x, e.y, '#b9a7d9', 10, 110);
      splat(e.x, e.y + 4, e.r * 0.9);
      S.corpses.push({ type: e.type, pv: e.pv, x: e.x, y: e.y, r: e.r, dir: Math.random() < 0.5 ? -1 : 1, t: 0 });
      sfx('kill', { x: e.x });
    }
  }

  // A new weapon, or a damage upgrade once it is not available.
  function upgrade(next, x, y) {
    if (next) {
      S.wi++;
      float(x, y, WEAPONS[S.wi].name + '!', '#ffb347');
      S.banner = { text: WEAPONS[S.wi].name, sub: 'new weapon', t: 1.3 };
    } else {
      S.boost++;
      float(x, y, 'Damage +15%', '#ffb347');
      S.banner = { text: weaponName(), sub: 'damage upgrade', t: 1.3 };
    }
  }
  function breakCrate(c) {
    c.dead = true;
    puff(c.x, c.y, c.reward === 'aid' ? '#ffffff' : '#c98a4a', 14, 150);
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, sp = 90 + Math.random() * 140;
      S.parts.push({ x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.55 + Math.random() * 0.25, c: c.reward === 'aid' ? '#eee7da' : '#b8783a', size: 3, plank: true, rot: a, vr: (Math.random() - 0.5) * 20 });
    }
    S.rings.push({ x: c.x, y: c.y, r: 10, life: 0.35, max: 50 });
    if (c.reward === 'weapon') upgrade(crateGives(S.wi, S.wave) === 'next', c.x, c.y);
    else {
      S.n = applyGate(S.n, '+', c.amount);
      float(c.x, c.y, `+${c.amount} aid`, '#ffffff');
    }
    sfx('crateBreak', { x: c.x });
    sfx(c.reward === 'aid' ? 'aid' : 'upgrade');
  }

  // Returns true when the bullet is used up. Obstacles do not stop bullets.
  function hit(b) {
    for (const p of S.spits) {
      const dx = b.x - p.x, dy = b.y - p.y;
      if (p.dead || dx * dx + dy * dy > (p.r + 3) ** 2) continue;
      if ((p.hp -= b.dmg) <= 0) { p.dead = true; puff(p.x, p.y, '#ffcf5a', 10, 100, true); }
      return true;
    }
    for (const g of S.gates) {
      if (g.used || b.y < g.y - GATE_H / 2 || b.y > g.y + GATE_H / 2) continue;
      const h = b.x < MID ? g.left : g.right;
      h.flash = 0.06;
      if (!isGood(h)) sfx('gateTick', { x: b.x });
      if (!isGood(h) && ++h.hits >= gateNeed(S.wave, h)) {
        h.hits = 0;
        Object.assign(h, improveGate(h));
        sfx('gateFlip', { x: b.x });
        puff(b.x, g.y, isGood(h) ? '#9cc9ff' : '#ffc9cd', 8, 80, true);
      }
      return true;
    }
    for (const c of S.crates) {
      if (c.dead || Math.abs(b.x - c.x) > 20 || Math.abs(b.y - c.y) > 20) continue;
      c.hp -= b.dmg; c.flash = 0.06; sfx('knock', { x: c.x });
      if (c.hp <= 0) breakCrate(c);
      return true;
    }
    if (b.side) return false;
    for (const e of S.enemies) {
      if (e.hp <= 0 || b.seen?.has(e)) continue;
      const dx = b.x - e.x, dy = b.y - e.y;
      if (dx * dx + dy * dy > (e.r + 3) ** 2) continue;
      e.hp -= b.dmg; e.flash = 0.06; e.kick = 0.08;
      if (Math.random() < 0.3) S.parts.push({ x: b.x, y: e.y + e.r * 0.4, vx: (Math.random() - 0.5) * 140, vy: 30 + Math.random() * 70, life: 0.16, c: e.boss ? '#ffe9a0' : '#ffd38a', size: 1.6, glow: true });
      if (e.hp > 0) sfx('hit', { x: e.x });
      if (e.type === 'boss' && Math.random() < 0.3) puff(b.x, b.y, '#ffe9a0', 2, 80, true);
      if (e.hp <= 0) killEnemy(e);
      if (b.pierce > 0) { b.pierce--; (b.seen ||= new Set()).add(e); return false; }
      return true;
    }
    return false;
  }

  // Boss abilities; returns the walk speed for this frame.
  function bossAct(e, dt) {
    const b = e.boss;
    // On arrival a boss stands at the top for a moment, roaring, before it advances.
    if (e.enterT > 0) {
      if (e.y < e.r * 0.9) return b.walk * 2.5;
      e.enterT -= dt;
      return 0;
    }
    if (b.id === 'hulk' && e.y > 0) {
      e.stompT = (e.stompT ?? 0.8) - dt;
      if (e.stompT <= 0) {
        e.stompT = 0.85;
        S.shake = Math.min(0.35, S.shake + (b.mini ? 0.06 : 0.12));
        crack(e.x + (Math.random() - 0.5) * e.r, e.y + e.r * 0.85, e.r * 0.8);
        puff(e.x, e.y + e.r * 0.85, '#cbb48a', 6, 70);
        sfx('stomp', { x: e.x });
      }
    }
    if (b.ability === 'charge') {
      if (e.wind > 0) {
        e.wind -= dt;
        if (e.wind <= 0) { e.charging = 0.7; sfx('charge', { x: e.x }); }
        return 0;
      }
      if (e.charging > 0) { e.charging = Math.max(0, e.charging - dt); return e.walk * 16; }
    }
    if (!b.ability || e.y < 0) return e.walk;
    e.abT -= dt;
    if (e.abT > 0) return e.walk;
    e.abT = b.every;
    if (b.ability === 'spawn') {
      for (let i = 0; i < b.brood; i++) addEnemy('grunt', e.x + (i % 2 ? 1 : -1) * e.r * (0.8 + Math.random() * 0.4), e.y + e.r * 0.3);
      puff(e.x, e.y, '#ffcf5a', 10, 90, true);
      sfx('spawn', { x: e.x });
    } else if (b.ability === 'spit') {
      const sy = e.y + e.r * 0.65, dy = SQUAD_Y - sy, T = Math.max(0.7, dy / 210);
      S.spits.push({ x: e.x, y: sy, vx: (S.x - e.x) / T, vy: dy / T, hp: spitHp(S.wave), r: 7 + (b.mini ? 0 : 2), dead: false });
      sfx('spit', { x: e.x });
    } else if (b.ability === 'charge') {
      e.wind = 0.9; e.tx = S.x;
      sfx('windup', { x: e.x });
    }
    return e.walk;
  }

  // Three Lanes: recruits walk down the right lane, the armory charges on the left.
  function updateLanes(dt, road, rad) {
    if ((S.recruitT -= dt) <= 0) {
      S.recruitT += recruitEvery(S.wave);
      const [l, r] = LANES.recruits;
      S.recruits.push({ x: l + 14 + Math.random() * (r - l - 28), y: -20, v: (Math.random() * 6) | 0, ph: Math.random() * 6 });
    }
    for (const c of S.recruits) {
      c.y += road + RECRUIT_WALK * dt; c.ph += dt * 8;
      if (!c.got && Math.abs(c.y - SQUAD_Y) < rad * 0.75 + 8 && Math.abs(c.x - S.x) < rad + 6) {
        c.got = true; S.n = applyGate(S.n, '+', 1);
        float(c.x, c.y - 16, '+1', '#9cc9ff'); sfx('recruit', { x: c.x });
      }
    }
    S.recruits = S.recruits.filter(c => !c.got && c.y < H + 30);
    if (laneOf(S.x) === 'armory') {
      const need = armoryTime(S.wi, S.boost), before = Math.floor(S.charge);
      S.charge += dt;
      if (Math.floor(S.charge) > before && S.charge < need) sfx('armoryTick');
      if (S.charge >= need) {
        S.charge = 0;
        upgrade(S.wi < WEAPONS.length - 1, ARMORY_X, SQUAD_Y - 40);
        S.rings.push({ x: ARMORY_X, y: SQUAD_Y, r: 20, life: 0.5, max: 70, c: '#ffb347' });
        sfx('upgrade');
      }
    }
    S.breachT = Math.max(0, (S.breachT || 0) - dt);
  }
  const ARMORY_X = (LANES.armory[0] + LANES.armory[1]) / 2;

  // Roadside props and dust; also used to keep the title screen moving.
  function moveScenery(dt, road) {
    for (const p of S.props) p.y += road;
    S.props = S.props.filter(p => p.y < H + 90);
    if (road > 0 && !lanes() && (S.propNext -= road) <= 0) { S.props.push(makeProp(-70)); S.propNext = 140 + Math.random() * 180; }
    for (const d of DUST) {
      d.x += d.vx * dt; d.y += road * 0.6 + 5 * dt;
      if (d.x < -5) d.x += W + 10;
      if (d.y > H + 5) d.y -= H + 10;
    }
  }
  function idle(dt) {
    S.time += dt;
    const road = 30 * dt;
    S.scroll += road;
    moveScenery(dt, road);
    moveWeather(dt, road);
  }

  // ---------- update ----------
  function update(dt) {
    S.time += dt; S.t += dt;
    // A boss waits until the last gate, obstacle and crate have left the screen, so the road stops as it
    // arrives and never leaves a passed saw or pit lying at the squad's feet.
    const roadBusy = () => S.gates.length || S.obstacles.length || S.crates.length;
    while (S.pi < S.plan.length && S.plan[S.pi].t <= S.t && !(S.plan[S.pi].kind === 'boss' && roadBusy())) {
      const ev = S.plan[S.pi++];
      // In Three Lanes the horde keeps coming during a boss fight, but no new obstacles.
      if (!(lanes() && ev.kind === 'obstacle' && S.enemies.some(e => e.boss))) spawn(ev);
    }

    // Now and then someone in the horde groans.
    if (S.enemies.length && (S.groanT = (S.groanT ?? 2) - dt) <= 0) { S.groanT = 1.5 + Math.random() * 3.5; sfx('groan', { x: S.enemies[0].x }); }

    // Hordes of small attackers keep coming while a boss is alive.
    const bossOn = S.enemies.find(e => e.boss);
    if (bossOn && (S.hordeT -= dt) <= 0) {
      const h = bossHorde(S.wave, bossOn.mini) || { every: 99, count: 0 };
      S.hordeT = h.every;
      for (let i = 0; i < h.count; i++)
        addEnemy(h.runners && i % 3 === 2 ? 'runner' : 'grunt', ...[lanes() ? LANES.horde : [ROAD_L, ROAD_R]].map(([l, r]) => l + 20 + Math.random() * (r - l - 40)), -20 - Math.random() * 50);
    }

    // The squad halts for a boss fight once nothing is left on the road.
    const halt = S.enemies.some(e => e.boss) && !roadBusy();
    S.roadV += ((halt ? 0 : ROAD_SPEED) - S.roadV) * Math.min(1, dt * 1.6);
    const road = S.roadV * dt;
    S.scroll += road;

    const rad = radius();
    const dir = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0);
    const px = S.x;
    if (dir || S.kv) {
      // Keys move the squad directly and stop it on release; the pointer target follows.
      S.kv = keyVelocity(S.kv || 0, dir, dt);
      S.x = clampX(S.x + S.kv * dt, rad);
      S.tx = S.x;
    } else {
      S.tx = clampX(S.tx, rad);
      S.x = clampX(S.x + (S.tx - S.x) * Math.min(1, dt * 14), rad);
    }
    if (dt > 0) S.vx += ((S.x - px) / dt - S.vx) * Math.min(1, dt * 10);
    // Feet kick up dust when the squad runs sideways.
    if (Math.abs(S.vx) > 80 && Math.random() < dt * 30) {
      const side = S.vx > 0 ? -1 : 1, rr2 = rad * (0.4 + Math.random() * 0.6);
      S.parts.push({ x: S.x + side * rr2, y: SQUAD_Y + 6 + Math.random() * rad * 0.5, vx: side * (20 + Math.random() * 30), vy: -8 - Math.random() * 14, life: 0.45, c: 'rgba(214,196,160,0.55)', size: 5 + Math.random() * 4, soft: true });
    }
    const shownNow = drawnCount();
    for (let i = S.shown; i < shownNow; i++) S.popT[i] = 0.32;
    S.shown = shownNow;
    for (let i = 0; i < MAX_DRAWN; i++) if (S.popT[i] > 0) S.popT[i] = Math.max(0, S.popT[i] - dt);
    const ph = phaseFor(S.wave), lk = Math.min(1, dt * 0.6), L = S.light;
    L.dark += (ph.dark - L.dark) * lk;
    for (let i = 0; i < 3; i++) L.darkC[i] += (ph.darkC[i] - L.darkC[i]) * lk;
    for (let i = 0; i < 4; i++) L.tint[i] += (ph.tint[i] - L.tint[i]) * lk;

    S.fireT -= dt;
    if (S.fireT <= 0) { fire(); S.fireT += 1 / WEAPONS[S.wi].rate; }
    S.muzzle = Math.max(0, S.muzzle - dt);

    for (const b of S.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.side && inHordeLane(b.x)) {
        b.dead = true;
        if (Math.random() < 0.15) S.parts.push({ x: b.x, y: b.y, vx: (b.x < W / 2 ? -1 : 1) * (30 + Math.random() * 50), vy: -20 + Math.random() * 40, life: 0.2, c: b.color, size: 2 });
      } else if (b.y < -20 || b.x < 0 || b.x > W || hit(b)) b.dead = true;
    }
    S.bullets = S.bullets.filter(b => !b.dead);

    for (const e of S.enemies) {
      e.flash = Math.max(0, e.flash - dt); if (e.kick > 0) e.kick -= dt;
      const walk = e.boss ? bossAct(e, dt) : e.walk;
      e.y += road + walk * dt;
      e.ph += dt * (e.boss ? 3 + e.walk * 0.15 : 4 + e.walk * 0.14);
      const goal = e.charging > 0 ? e.tx : S.x;
      if (e.y > 100 || e.charging > 0) {
        const lat = (e.charging > 0 ? 220 : e.boss ? 20 : 24 + e.walk * 0.6) * dt;
        e.x += Math.sign(goal - e.x) * Math.min(Math.abs(goal - e.x), lat);
      }
      e.x = clampE(e.x, e.r * 0.6);
      const reach = rad * 0.75;
      if (e.hp > 0 && e.y + e.r * 0.8 > SQUAD_Y - reach && e.y - e.r < SQUAD_Y + reach && Math.abs(e.x - S.x) < rad + e.r * 0.6) {
        loseSoldiers(Math.min(S.n, Math.max(1, Math.ceil(e.bite * e.hp / e.maxHp))));
        e.gone = true;
        splat(e.x, e.y, e.r * 0.8, '#5a1f2c');
      }
      if (lanes() && e.hp > 0 && !e.gone && e.y - e.r > SQUAD_Y + 24) {
        const loss = Math.min(S.n, e.boss ? (e.mini ? e.bite : S.n) : Math.max(1, Math.ceil(e.bite * e.hp / e.maxHp)));
        e.gone = true;
        S.breachT = 0.5;
        float(e.x, SQUAD_Y + 30, 'breach!', '#ff6b74');
        loseSoldiers(loss);
      }
      if (e.y > H + 60) e.gone = true;
    }
    if (lanes()) updateLanes(dt, road, rad);
    S.enemies = S.enemies.filter(e => e.hp > 0 && !e.gone);

    for (const p of S.spits) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.dead) continue;
      if (p.y > SQUAD_Y - rad * 0.5 && Math.abs(p.x - S.x) < rad + p.r) {
        p.dead = true;
        loseSoldiers(Math.min(S.n, Math.ceil(scaleBite('brute', S.wave))), '#ffcf5a');
        puff(p.x, p.y, '#ffcf5a', 14, 120, true);
      } else if (p.y > SQUAD_Y + 20) { p.dead = true; splat(p.x, p.y, 10, '#8a6a1c'); }
    }
    S.spits = S.spits.filter(p => !p.dead);

    for (const g of S.gates) {
      g.y += road;
      for (const h of [g.left, g.right]) h.flash = Math.max(0, h.flash - dt);
      if (!g.used && g.y >= SQUAD_Y) {
        g.used = true;
        const h = S.x < MID ? g.left : g.right, before = S.n;
        S.n = applyGate(S.n, h.op, h.v);
        const diff = S.n - before;
        float(S.x, SQUAD_Y - rad - 18, (diff >= 0 ? '+' : '') + diff, isGood(h) ? '#9cc9ff' : '#ff6b74');
        if (isGood(h)) { sfx('gateGood'); S.rings.push({ x: S.x, y: SQUAD_Y, r: rad, life: 0.45, max: rad + 46, c: '#9cc9ff' }); }
        else sfx('gateBad');
      }
    }
    S.gates = S.gates.filter(g => g.y < H + 40);

    for (const o of S.obstacles) {
      o.y += road; o.ph += dt; o.spin += dt * 14;
      if (o.type === 'saw') o.x = o.cx + Math.sin(o.ph * 1.6) * o.sweep;
      if (!o.used && o.y >= SQUAD_Y) {
        o.used = true;
        const loss = obstacleLoss(S.n, S.x, o.x, o.w);
        if (loss) { sfx(o.type === 'saw' ? 'saw' : 'crush'); loseSoldiers(loss, o.type === 'saw' ? '#ffe9a0' : '#ff4d5a'); }
        else sfx('whoosh');
      }
    }
    S.obstacles = S.obstacles.filter(o => o.y < H + o.h);

    for (const c of S.crates) { c.y += road; c.flash = Math.max(0, c.flash - dt); }
    S.crates = S.crates.filter(c => !c.dead && c.y < H + 40);

    for (const d of S.decals) d.y += road;
    S.decals = S.decals.filter(d => d.y < H + 40);

    for (const c of S.corpses) { c.y += road; c.t += dt; }
    S.corpses = S.corpses.filter(c => c.t < 0.65);
    for (const f of S.fallen) {
      f.t += dt; f.y += road; f.z = Math.max(0, f.z + f.vz * dt); f.vz -= 620 * dt;
      if (f.z > 0) { f.x += f.vx * dt; f.rot += f.vr * dt; }
    }
    S.fallen = S.fallen.filter(f => f.t < 1.1);
    for (const r of S.rings) { r.life -= dt; r.r += (r.max - r.r) * Math.min(1, dt * 7); }
    S.rings = S.rings.filter(r => r.life > 0);
    moveScenery(dt, road);
    moveScenery(dt, 0);
    moveWeather(dt, road);
    S.hurt = Math.max(0, S.hurt - dt * 1.3);

    for (const p of S.parts) { p.x += p.vx * dt; p.y += p.vy * dt + road; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; if (p.vr) p.rot += p.vr * dt; }
    S.parts = S.parts.filter(p => p.life > 0);
    for (const f of S.floats) { f.y -= 40 * dt; f.life -= dt; }
    S.floats = S.floats.filter(f => f.life > 0);
    if (S.banner && (S.banner.t -= dt) <= 0) S.banner = null;
    S.shake = Math.max(0, S.shake - dt);

    if (S.n <= 0) return gameOver();

    if (S.pi >= S.plan.length && !S.enemies.length && !S.spits.length) {
      S.clearT += dt;
      if (S.clearT > 1.4) {
        S.score += 100 * S.wave;
        S.wave++;
        startWave();
      }
    }
  }

  // For the view from behind: sand far beyond the verges, and the sky over the crest.
  const SAND_W = 1040;
  const SAND = (() => {
    const [c, g] = makeCanvas(SAND_W, TILE_H, 1.5), r = rng(23);
    g.fillStyle = '#d8b072'; g.fillRect(0, 0, SAND_W, TILE_H);
    for (let i = 0; i < 4200; i++) {
      g.fillStyle = ['#c99f62', '#e6c58c', '#b98f56', '#dcb77c'][i % 4];
      g.fillRect(r() * SAND_W, r() * TILE_H, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
      const x = r() * SAND_W, y = 14 + r() * (TILE_H - 28), rad = 6 + r() * 8;
      g.strokeStyle = 'rgba(150,105,55,0.4)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(x, y, rad, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      if (i % 4 === 0) prop(g, r() * 0.6, x, y);
    }
    return c;
  })();
  const SKY = (() => {
    const [c, g] = makeCanvas(W + 40, CREST_Y + 24, 2), r = rng(5), base = CREST_Y + 24;
    const sky = g.createLinearGradient(0, 0, 0, base);
    sky.addColorStop(0, '#5f9fc4'); sky.addColorStop(0.6, '#b9cfc6'); sky.addColorStop(1, '#f0d09a');
    g.fillStyle = sky; g.fillRect(0, 0, W + 40, base);
    for (const [col, h, step] of [['#cda880', 46, 62], ['#b48a66', 30, 44]]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(-10, base);
      for (let x = -10; x < W + 60; x += step) { const t = base - 22 - h * (0.35 + r() * 0.65); g.lineTo(x + 8, t); g.lineTo(x + step * 0.7, t + 2); g.lineTo(x + step * 0.85, base - 20); }
      g.lineTo(W + 60, base); g.fill();
    }
    return c;
  })();
  function drawTiltedGround() {
    const step = 1.5, tile = lanes() ? GROUND_LANES : GROUND;
    const roadY = Y => SQUAD_Y + CAM.d - CAM.d * (CAM.row - CAM.hor) / (Y - CAM.hor);
    for (let Y = CREST_Y; Y < H + 12; Y += step) {
      const y = roadY(Y), k = depthAt(y), v = (((y - S.scroll) % TILE_H) + TILE_H) % TILE_H;
      const h = Math.min(roadY(Y + step) - y, TILE_H - v);
      ctx.drawImage(SAND, 0, v * 1.5, SAND.width, h * 1.5, W / 2 - SAND_W / 2 * k, Y, SAND_W * k, step + 0.7);
      ctx.drawImage(tile, 0, v * 2, W * 2, h * 2, W / 2 * (1 - k), Y, W * k, step + 0.7);
    }
    // Dust in the distance softens the crest.
    const haze = ctx.createLinearGradient(0, CREST_Y, 0, CREST_Y + 90);
    haze.addColorStop(0, 'rgba(236,204,150,0.6)'); haze.addColorStop(1, 'rgba(236,204,150,0)');
    ctx.fillStyle = haze; ctx.fillRect(-20, CREST_Y, W + 40, 90);
  }
  const deadTrees = {};
  function deadTree(n) {
    return deadTrees[n] ||= sprite(130, 170, 3, g => {
      const r = rng(n * 97 + 3), lines = [];
      const limb = (x, y, a, L, w, d) => {
        const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L;
        lines.push([x, y, x2, y2, w]);
        if (d > 0) for (const t of [-1, 1]) limb(x2, y2, a + t * (0.3 + r() * 0.35), L * (0.6 + r() * 0.18), w * 0.62, d - 1);
      };
      limb(0, 80, -Math.PI / 2 + (r() - 0.5) * 0.2, 42, 9, 4);
      for (const [c, extra] of [[OUT, 2.4], ['#5a4230', 0]]) for (const [x, y, x2, y2, w] of lines) {
        g.strokeStyle = c; g.lineWidth = w + extra; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
      }
    });
  }
  // Roadside pieces that stand up: trees and wrecked cars; signs and sandbags work as they are.
  function drawStandingProp(p) {
    const { x, y } = p;
    if (p.kind === 'tree') { shadow(x + 8, y, 24, 5); blit(deadTree(p.n), x, y - 80); return; }
    if (p.kind !== 'car') return drawProp(p, false);
    ctx.save(); ctx.translate(x, y); ctx.scale(1.25, 1.25); ctx.rotate(p.rot * 0.15);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
    shadow(0, 1, 19, 4);
    ctx.fillStyle = '#1e1c22'; for (const wx of [-13, 7]) { rr(ctx, wx, -7, 6, 8, 2); ctx.fill(); }
    const c = p.k < 0.5 ? ['#8a3f2a', '#6e2f1f'] : ['#4f5f6e', '#3d4a57'];
    ctx.fillStyle = c[1]; ctx.beginPath(); ctx.moveTo(-12, -15); ctx.lineTo(-8, -26); ctx.lineTo(8, -26); ctx.lineTo(12, -15); ctx.closePath(); fs(ctx);
    ctx.fillStyle = '#2a2d36'; ctx.beginPath(); ctx.moveTo(-9, -16); ctx.lineTo(-6.5, -24); ctx.lineTo(6.5, -24); ctx.lineTo(9, -16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c[0]; rr(ctx, -15, -16, 30, 12, 3); fs(ctx);
    ctx.fillStyle = '#c43a2e'; ctx.fillRect(-13, -13, 5, 3); ctx.fillRect(8, -13, 5, 3);
    ctx.fillStyle = '#d6d2de'; ctx.fillRect(-4, -10, 8, 3.5);
    ctx.restore();
  }
  // Everything that stands on the road, far to near.
  function drawStanding() {
    const list = [];
    const add = (o, foot, x, fn, pow = 1) => list.push([o.y + foot, () => at(x, o.y, () => fn(o), { foot, pow })]);
    for (const p of S.props) add(p, 0, p.x, drawStandingProp);
    for (const g of S.gates) add(g, GATE_H / 2, MID, drawGate);
    for (const o of S.obstacles) if (o.type !== 'pit') add(o, 8, o.x, drawObstacle);
    for (const c of S.crates) add(c, 20, c.x, drawCrate, FAR);
    for (const e of S.enemies) add(e, e.r * 0.9, e.x, drawEnemy, FAR);
    if (lanes()) for (const c of S.recruits) add(c, 5, c.x, drawRecruit);
    if (!beyond) list.push([SQUAD_Y, () => at(S.x, SQUAD_Y, drawSquad)]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, fn] of list) fn();
  }
  function drawTiltedWorld() {
    ctx.drawImage(SKY, -20, 0, W + 40, CREST_Y + 24);
    beyond = true; drawStanding(); beyond = false;
    drawTiltedGround();
    drawDecals();
    if (lanes()) drawArmory();
    for (const o of S.obstacles) if (o.type === 'pit') at(o.x, o.y, () => drawObstacle(o), { flat: true });
    S.enemies.forEach(drawChargeLane);
    drawCorpses();
    drawStanding();
    drawFallen();
    drawBullets();
    drawParts();
    drawRings();
  }

  // ---------- drawing ----------
  function drawGround() {
    const off = S.scroll % TILE_H;
    for (let y = off - TILE_H; y < H; y += TILE_H) ctx.drawImage(lanes() ? GROUND_LANES : GROUND, 0, y, W, TILE_H);
  }

  function drawDecal(d) {
    if (d.crack) {
      ctx.globalAlpha = 0.7; ctx.strokeStyle = '#0e0a12'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (const pts of d.lines) { ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(d.x + x, d.y + y) : ctx.moveTo(d.x + x, d.y + y)); ctx.stroke(); }
      return;
    }
    ctx.globalAlpha = 0.55; ctx.fillStyle = d.c;
    oval(ctx, d.x, d.y, d.r, d.r * 0.55, d.rot); ctx.fill();
    for (const [dx, dy, r] of d.drops) { disc(ctx, d.x + dx, d.y + dy, r); ctx.fill(); }
  }
  function drawDecals() {
    for (const d of S.decals) at(d.x, d.y, () => drawDecal(d), { flat: true });
    ctx.globalAlpha = 1;
  }

  // Colour of the hour, and at dusk and night a dark layer with lights cut out of it:
  // the squad's lantern and flashlight beam, muzzle flashes, gates, spit and blasts.
  const [LC, LG] = makeCanvas(W, H, 0.5);
  function drawLight() {
    const L = S.light;
    if (L.tint[3] > 0.005) { ctx.fillStyle = `rgba(${L.tint.slice(0, 3).map(Math.round)},${L.tint[3]})`; ctx.fillRect(0, 0, W, H); }
    if (L.dark < 0.02) return;
    LG.globalCompositeOperation = 'source-over'; LG.clearRect(0, 0, W, H);
    LG.fillStyle = `rgba(${L.darkC.map(Math.round)},${L.dark * (1 - 0.75 * WX.flash)})`; LG.fillRect(0, 0, W, H);
    LG.globalCompositeOperation = 'destination-out';
    const light = (rx, ry, r0, a = 1) => {
      const [x, y, k] = pr(rx, ry), r = r0 * k;
      const g = LG.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      LG.fillStyle = g; LG.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    const rad = radius(), sx = S.x, sy = SQUAD_Y - 14;
    if (S.n > 0) {
      LG.save(); LG.beginPath();
      for (const [x, y] of [[sx - rad * 0.5, sy], [sx - 125, sy - 340], [sx + 125, sy - 340], [sx + rad * 0.5, sy]]) LG.lineTo(...pr(x, y).slice(0, 2));
      LG.closePath(); LG.clip();
      const [bx, by] = pr(sx, sy), beam = LG.createRadialGradient(bx, by, 10, bx, by, 370);
      beam.addColorStop(0, 'rgba(0,0,0,0.95)'); beam.addColorStop(1, 'rgba(0,0,0,0)');
      LG.fillStyle = beam; LG.fillRect(0, 0, W, H); LG.restore();
      light(sx, SQUAD_Y, rad + 60, 0.9);
      if (S.muzzle > 0) light(sx, SQUAD_Y - 30, rad + 45, 0.45);
    }
    for (const g of S.gates) if (!g.used) { light((ROAD_L + MID) / 2, g.y, 75, 0.65); light((MID + ROAD_R) / 2, g.y, 75, 0.65); }
    for (const p of S.spits) light(p.x, p.y, 42, 0.85);
    let n = 0;
    for (const p of S.parts) if (p.glow && n++ < 40) light(p.x, p.y, 16, 0.5);
    for (const r of S.rings) light(r.x, r.y, r.r + 20, Math.min(0.7, r.life));
    for (const e of S.enemies) if (e.boss && e.boss.id === 'spitter') light(e.x, e.y + e.r * 0.6, e.r * 0.8, 0.5);
    ctx.drawImage(LC, 0, 0, W, H);
    // Red eyes still glow in the dark.
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, L.dark * 1.4); ctx.fillStyle = '#ff2d3d';
    for (const e of S.enemies) {
      if (e.boss) continue;
      const k = e.r / 11, ey = e.y - 2 - 10.6 * k;
      at(e.x, e.y, () => { disc(ctx, e.x - 2.5 * k, ey, 1.7 * k); ctx.fill(); disc(ctx, e.x + 2.5 * k, ey, 1.7 * k); ctx.fill(); }, { foot: e.r * 0.9, pow: FAR });
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }

  function drawCorpses() {
    for (const c of S.corpses) at(c.x, c.y, () => {
      const p = Math.min(1, c.t / 0.22), fade = 1 - Math.max(0, (c.t - 0.3) / 0.35);
      ctx.save(); ctx.globalAlpha = fade;
      ctx.translate(c.x, c.y + c.r * 0.6); ctx.rotate(c.dir * p * 1.35); ctx.scale(1, 1 - p * 0.25);
      blit(zSprite(c.type, 1, 0, c.pv), 0, -c.r * 0.6 - 2, c.r / 11);
      ctx.restore();
    }, { foot: c.r * 0.9, pow: FAR });
  }

  function drawFallen() {
    for (const f of S.fallen) at(f.x, f.y, () => {
      ctx.globalAlpha = 1 - Math.max(0, (f.t - 0.75) / 0.35);
      shadow(f.x, f.y + 5, 6, 2.5);
      ctx.save(); ctx.translate(f.x, f.y - 6 - f.z * 0.35); ctx.rotate(f.rot);
      blit(soldierSprite(0, false, f.v, WEAPONS[S.wi].id), 0, 0);
      ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  function drawProp(p, front) {
    const { x, y } = p;
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (p.kind === 'tree') {
      const img = treeSprite(p.side, p.n);
      ctx.save();
      if (!front) {
        // The tree's shadow falls on the ground, offset down and right.
        ctx.globalAlpha = 0.22; ctx.filter = 'brightness(0)';
        ctx.translate(x + 9, y + 12); ctx.rotate(p.rot); ctx.scale(1, 0.8); blit(img, 0, 0);
      } else { ctx.translate(x, y); ctx.rotate(p.rot); blit(img, 0, 0); }
      ctx.restore();
      return;
    }
    if (front) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
    if (p.kind === 'car') {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; rr(ctx, -12, -21, 30, 50, 8); ctx.fill();
      ctx.fillStyle = '#1e1c22';
      for (const [wx, wy] of [[-15, -15], [11, -15], [-15, 11], [11, 11]]) { rr(ctx, wx, wy, 5, 10, 2); ctx.fill(); }
      ctx.fillStyle = p.k < 0.5 ? '#8a3f2a' : '#4f5f6e'; rr(ctx, -13, -23, 26, 48, 7); fs(ctx);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; rr(ctx, 2, -21, 10, 44, 5); ctx.fill();
      ctx.fillStyle = '#2a2d36'; rr(ctx, -10, -14, 20, 9, 3); fs(ctx); rr(ctx, -10, 9, 20, 7, 3); fs(ctx);
      ctx.fillStyle = p.k < 0.5 ? '#6e2f1f' : '#3d4a57'; rr(ctx, -9, -4, 18, 12, 3); fs(ctx);
      ctx.strokeStyle = 'rgba(220,230,240,0.5)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-6, -13); ctx.lineTo(-1, -9); ctx.lineTo(3, -12); ctx.moveTo(-1, -9); ctx.lineTo(1, -6); ctx.stroke();
      ctx.fillStyle = 'rgba(120,60,20,0.55)'; oval(ctx, -6, 14, 3, 2); ctx.fill(); oval(ctx, 7, -18, 2.4, 1.6); ctx.fill();
    } else if (p.kind === 'sign') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-1, 2, 14, 3);
      ctx.fillStyle = '#7c8391'; rr(ctx, -1.5, -2, 3, 8, 1); fs(ctx);
      ctx.fillStyle = '#2f6fd6'; rr(ctx, -11, -16, 22, 15, 2); fs(ctx);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, -8.5); ctx.lineTo(5, -8.5); ctx.moveTo(1, -12.5); ctx.lineTo(5, -8.5); ctx.lineTo(1, -4.5); ctx.stroke();
    } else {
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45, bx = Math.cos(a) * 14 * -p.side, by = Math.sin(a) * 16;
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; oval(ctx, bx + 2, by + 3, 8, 5, a); ctx.fill();
        ctx.fillStyle = i % 2 ? '#b39a6a' : '#a68d5e'; oval(ctx, bx, by, 8, 5, a); fs(ctx);
        ctx.strokeStyle = 'rgba(70,50,30,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(bx - 4, by); ctx.lineTo(bx + 4, by); ctx.stroke();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
      }
    }
    ctx.restore();
  }

  function drawGate(g) {
    const top = g.y - GATE_H / 2;
    ctx.globalAlpha = g.used ? 0.25 : 1;
    for (const [h, x0, x1] of [[g.left, ROAD_L, MID], [g.right, MID, ROAD_R]]) {
      const good = isGood(h), c = good ? [47, 140, 255] : [255, 59, 74], col = a => `rgba(${c},${a})`;
      const gr = ctx.createLinearGradient(0, top, 0, top + GATE_H);
      gr.addColorStop(0, col(h.flash ? 0.9 : 0.72)); gr.addColorStop(1, col(0.15));
      ctx.fillStyle = gr; ctx.fillRect(x0 + 5, top, x1 - x0 - 10, GATE_H);
      ctx.save(); ctx.beginPath(); ctx.rect(x0 + 5, top, x1 - x0 - 10, GATE_H); ctx.clip();
      ctx.strokeStyle = col(0.32); ctx.lineWidth = 2;
      for (let x = x0 - 40 + (S.time * 30) % 14; x < x1 + 10; x += 14) { ctx.beginPath(); ctx.moveTo(x, top + GATE_H); ctx.lineTo(x + GATE_H, top); ctx.stroke(); }
      const span = x1 - x0 + 80, sx = x0 - 40 + (S.time * 110 + (x0 > ROAD_L ? span / 2 : 0)) % span;
      const band = ctx.createLinearGradient(sx - 18, 0, sx + 18, 0);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,0.32)'); band.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = band; ctx.fillRect(sx - 18, top, 36, GATE_H);
      ctx.restore();
      if (!g.used && Math.random() < 0.75) {
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col(0.85); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x0 + 6, top - 6);
        for (let x = x0 + 14; x < x1 - 6; x += 9) ctx.lineTo(x, top - 6 + (Math.random() - 0.5) * 7);
        ctx.lineTo(x1 - 6, top - 6); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.shadowColor = col(1); ctx.shadowBlur = 10;
      ctx.fillStyle = good ? '#cfe6ff' : '#ffc9cd'; ctx.fillRect(x0 + 5, top, x1 - x0 - 10, 3);
      ctx.shadowBlur = 0;
      glowText(gateLabel(h), (x0 + x1) / 2, g.y + 1, 26);
      if (!good && h.hits > 0 && !g.used) {
        const cx = (x0 + x1) / 2;
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(cx - 24, top + GATE_H - 6, 48, 3.5);
        ctx.fillStyle = '#fff'; ctx.fillRect(cx - 24, top + GATE_H - 6, 48 * h.hits / gateNeed(S.wave, h), 3.5);
      }
    }
    for (const x of [ROAD_L + 1, MID - 4, ROAD_R - 9]) {
      const m = ctx.createLinearGradient(x, 0, x + 8, 0);
      m.addColorStop(0, '#eef0f4'); m.addColorStop(1, '#7c8391');
      ctx.fillStyle = m; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
      rr(ctx, x, top - 8, 8, GATE_H + 16, 2); fs(ctx);
      ctx.fillStyle = Math.sin(S.time * 6 + x) > 0 ? '#ffd24a' : '#8a6a1c';
      disc(ctx, x + 4, top - 8, 3); fs(ctx);
    }
    ctx.globalAlpha = 1;
  }

  function drawObstacle(o) {
    ctx.globalAlpha = o.used ? 0.6 : 1;
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2;
    if (o.type === 'spikes') {
      shadow(o.x, o.y + 9, o.w / 2 + 4, 5);
      ctx.fillStyle = '#3b3640'; rr(ctx, x0, o.y, o.w, 9, 2); fs(ctx);
      ctx.save(); ctx.beginPath(); ctx.rect(x0, o.y, o.w, 9); ctx.clip();
      ctx.fillStyle = '#ffd24a';
      for (let x = x0 - 10; x < x1; x += 14) { ctx.beginPath(); ctx.moveTo(x, o.y + 9); ctx.lineTo(x + 7, o.y); ctx.lineTo(x + 13, o.y); ctx.lineTo(x + 6, o.y + 9); ctx.fill(); }
      ctx.restore();
      const n = Math.max(3, Math.round(o.w / 13));
      for (let i = 0; i < n; i++) {
        const sx = x0 + (i + 0.5) * o.w / n;
        const m = ctx.createLinearGradient(sx - 5, 0, sx + 5, 0);
        m.addColorStop(0, '#f2f4f7'); m.addColorStop(1, '#6f7684');
        ctx.fillStyle = m; tri(ctx, [sx - 5.5, o.y + 1], [sx + 5.5, o.y + 1], [sx, o.y - 15]); fs(ctx);
      }
    } else if (o.type === 'saw') {
      const lx0 = o.cx - o.sweep - o.w / 2, lx1 = o.cx + o.sweep + o.w / 2;
      ctx.fillStyle = '#2a262e'; rr(ctx, lx0, o.y - 3, lx1 - lx0, 6, 3); fs(ctx);
      ctx.fillStyle = '#ffd24a'; ctx.fillRect(lx0 + 2, o.y - 1, lx1 - lx0 - 4, 2);
      shadow(o.x + 3, o.y + 6, o.w / 2, 6);
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.spin);
      const R = o.w / 2;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2, b = a + Math.PI / 16;
        ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(b) * R * 0.8, Math.sin(b) * R * 0.8);
      }
      ctx.closePath();
      const m = ctx.createRadialGradient(-R * 0.3, -R * 0.3, 2, 0, 0, R);
      m.addColorStop(0, '#ffffff'); m.addColorStop(1, '#8b92a0');
      ctx.fillStyle = m; fs(ctx);
      ctx.fillStyle = '#c43a2e'; disc(ctx, 0, 0, R * 0.3); fs(ctx);
      ctx.fillStyle = '#2a262e'; for (let i = 0; i < 3; i++) { const a = i * 2.09; disc(ctx, Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, 2.6); ctx.fill(); }
      ctx.restore();
    } else {
      const h = o.h;
      ctx.fillStyle = '#8b6b44'; rr(ctx, x0 - 4, o.y - h / 2 - 4, o.w + 8, h + 8, 18); fs(ctx);
      const g = ctx.createLinearGradient(0, o.y - h / 2, 0, o.y + h / 2);
      g.addColorStop(0, '#000000'); g.addColorStop(1, '#2a1f18');
      ctx.fillStyle = g; rr(ctx, x0, o.y - h / 2, o.w, h, 14); ctx.fill();
      ctx.fillStyle = '#6e5234';
      for (let i = 0; i < 9; i++) { const rx = x0 + (i + 0.5) * o.w / 9; disc(ctx, rx, o.y - h / 2 - 2 + (i % 2) * 2, 3 + (i % 3)); fs(ctx); }
      ctx.fillStyle = 'rgba(255,120,40,0.18)'; oval(ctx, o.x, o.y + h * 0.15, o.w * 0.35, h * 0.2); ctx.fill();
      for (const sx of [x0 + 10, x1 - 10]) {
        ctx.fillStyle = '#5a4a36'; ctx.fillRect(sx - 1, o.y - h / 2 - 22, 2, 16);
        ctx.fillStyle = '#ffd24a'; tri(ctx, [sx, o.y - h / 2 - 34], [sx - 8, o.y - h / 2 - 20], [sx + 8, o.y - h / 2 - 20]); fs(ctx);
        ctx.fillStyle = OUT; ctx.fillRect(sx - 1, o.y - h / 2 - 30, 2, 5); ctx.fillRect(sx - 1, o.y - h / 2 - 24, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCrate(c) {
    const aid = c.reward === 'aid', bob = Math.sin(S.time * 3 + c.x * 0.05) * 2;
    shadow(c.x + 2, c.y + 20, 21 - bob, 5);
    ctx.save(); ctx.translate(0, bob - 1);
    if (!aid) { ctx.shadowColor = '#ff8a1f'; ctx.shadowBlur = 9 + 6 * Math.sin(S.time * 5); }
    blit(aid ? CRATE.aid : CRATE.wood, c.x, c.y);
    ctx.shadowBlur = 0;
    if (c.flash) { ctx.globalAlpha = 0.45; ctx.fillStyle = '#fff'; ctx.fillRect(c.x - 18, c.y - 18, 36, 36); ctx.globalAlpha = 1; }
    ctx.fillStyle = 'rgba(20,14,24,0.85)'; rr(ctx, c.x - 17, c.y + 13, 34, 17, 8.5); ctx.fill();
    ctx.font = `14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff'; ctx.fillText(Math.ceil(c.hp), c.x, c.y + 22);
    const tag = aid ? `+${c.amount} aid` : crateGives(S.wi, S.wave) === 'next' ? WEAPONS[S.wi + 1].name : 'Damage +15%';
    ctx.font = `13px ${FONT}`;
    const w = ctx.measureText(tag).width + 16;
    ctx.fillStyle = aid ? '#e33a3f' : '#ff8a1f'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    rr(ctx, c.x - w / 2, c.y - 42, w, 19, 9.5); fs(ctx);
    tri(ctx, [c.x - 5, c.y - 24], [c.x + 5, c.y - 24], [c.x, c.y - 19]); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(tag, c.x, c.y - 32);
    ctx.restore();
  }

  function drawEnemy(e) {
    if (e.type === 'boss') return drawBoss(e);
    shadow(e.x, e.y + e.r * 0.95, e.r * 0.85, e.r * 0.3);
    const kick = e.kick > 0 ? e.kick / 0.08 : 0;
    ctx.save(); ctx.translate(e.x, e.y - 2 - kick * 2.2); ctx.rotate(Math.sin(e.ph * 0.5) * (e.type === 'runner' ? 0.12 : 0.07));
    if (kick) ctx.scale(1 + kick * 0.08, 1 - kick * 0.08);
    blit(zSprite(e.type, Math.floor(e.ph) % 4, e.flash > 0 ? 1 : 0, e.pv), 0, 0, e.r / 11);
    ctx.restore();
    if (e.type === 'brute' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(e.x - 16, e.y - e.r - 16, 32, 4);
      ctx.fillStyle = '#ff5a1f'; ctx.fillRect(e.x - 16, e.y - e.r - 16, 32 * e.hp / e.maxHp, 4);
    }
  }

  // The armory: the pad being charged at the squad's line, the next two waiting above it.
  function drawArmory() {
    const pads = [];
    for (let k = 0; k < 3; k++) {
      const wi = Math.min(WEAPONS.length - 1, S.wi + 1 + k), atMax = S.wi + 1 + k > WEAPONS.length - 1;
      const boost = atMax ? S.boost + (S.wi + 1 + k) - (WEAPONS.length - 1) - 1 : 0;
      const secs = atMax ? armoryTime(WEAPONS.length - 1, boost) : armoryTime(wi - 1, 0);
      pads.push({ name: atMax ? 'Damage +15%' : WEAPONS[wi].name, secs, y: SQUAD_Y - 4 - k * 150 });
    }
    const on = laneOf(S.x) === 'armory';
    pads.forEach((p, k) => at(ARMORY_X, p.y, () => {
      const x = ARMORY_X, y = p.y, active = k === 0;
      ctx.globalAlpha = active ? 1 : 0.6;
      ctx.fillStyle = active && on ? 'rgba(255,170,60,0.22)' : 'rgba(255,138,31,0.1)';
      rr(ctx, x - 38, y - 36, 76, 72, 14); ctx.fill();
      ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(255,170,90,0.75)'; ctx.lineWidth = 2; rr(ctx, x - 38, y - 36, 76, 72, 14); ctx.stroke(); ctx.setLineDash([]);
      blit(CRATE.wood, x, y - 2, 0.85);
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; disc(ctx, x, y - 2, 29); ctx.stroke();
      if (active && S.charge > 0) {
        ctx.strokeStyle = '#ffb347'; ctx.beginPath();
        ctx.arc(x, y - 2, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, S.charge / p.secs)); ctx.stroke();
      }
      // The squad stands on the active pad, so its name goes below, with the timer.
      const ty = active ? y + 44 : y - 43;
      ctx.font = `12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = Math.min(84, ctx.measureText(p.name).width + 14);
      ctx.fillStyle = '#ff8a1f'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; rr(ctx, x - w / 2, ty - 9, w, 18, 9); fs(ctx);
      ctx.fillStyle = '#fff'; ctx.fillText(p.name, x, ty, 80);
      const label = active && S.charge > 0 ? `${S.charge.toFixed(1)} / ${p.secs}s` : `${p.secs}s`;
      glowText(label, x, active ? y + 62 : y + 46, 13, active && S.charge > 0 ? '#ffe39a' : '#f3e6d4');
      ctx.globalAlpha = 1;
    }));
  }
  function drawRecruit(c) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; oval(ctx, c.x, c.y + 5, 6.5, 2.6); ctx.fill();
    blit(soldierSprite(Math.floor(c.ph) % 2, false, c.v, 'pistol'), c.x, c.y - 6);
    ctx.fillStyle = '#3d7be0'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; rr(ctx, c.x - 11, c.y - 34, 22, 14, 7); fs(ctx);
    ctx.font = `11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('+1', c.x, c.y - 27);
  }
  function drawLaneLabels() {
    if (S.wave !== 1 || S.t > 7) return;
    ctx.globalAlpha = Math.min(1, (7 - S.t) / 1.5);
    for (const [[l, r], t, c] of [[LANES.armory, 'ARMORY', '#ffb347'], [LANES.horde, 'HORDE', '#ff6b74'], [LANES.recruits, 'RECRUITS', '#9cc9ff']]) {
      const x = (l + r) / 2, y = behind ? 300 : 44;
      at(x, y, () => { ctx.fillStyle = 'rgba(20,14,24,0.75)'; rr(ctx, x - 40, y - 10, 80, 20, 10); ctx.fill(); glowText(t, x, y, 12, c); }, { pow: 0.5 });
    }
    ctx.globalAlpha = 1;
  }

  function drawSquad() {
    const k = drawnCount(), list = [];
    for (let i = 0; i < k; i++) { const [ox, oy] = slot(i); list.push([S.x + ox, SQUAD_Y + oy, i]); }
    list.sort((a, b) => a[1] - b[1]);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (const [x, y] of list) { oval(ctx, x, y + 5, 6.5, 2.6); ctx.fill(); }
    const moving = S.roadV > 5, gun = WEAPONS[S.wi].id;
    // Soldiers lean into a sideways move, and new ones pop into the formation.
    const lean = Math.max(-0.22, Math.min(0.22, S.vx / 700));
    for (const [x, y, i] of list) {
      const spr = soldierSprite(moving ? Math.floor(S.time * 8 + i * 0.37) % 2 : 0, i === 0, variant(i), gun);
      const pop = S.popT[i] > 0 ? easeOutBack(1 - S.popT[i] / 0.32) : 1;
      if (Math.abs(lean) < 0.01 && pop === 1) { blit(spr, x, y - 6); continue; }
      ctx.save(); ctx.translate(x, y + 5); ctx.rotate(lean); ctx.scale(pop, pop); blit(spr, 0, -11); ctx.restore();
    }
    // The leader carries the squad's flag.
    const fx = S.x - 5, ftop = SQUAD_Y - 36;
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.fillStyle = '#d6d2de'; ctx.fillRect(fx - 0.8, ftop, 1.6, 30);
    ctx.fillStyle = '#ff5a1f'; ctx.beginPath(); ctx.moveTo(fx, ftop);
    for (let k = 1; k <= 4; k++) ctx.lineTo(fx - k * 4, ftop + Math.sin(S.time * 7 - k) * 1.8);
    for (let k = 4; k >= 1; k--) ctx.lineTo(fx - k * 4, ftop + 9 + Math.sin(S.time * 7 - k) * 1.8);
    ctx.lineTo(fx, ftop + 9); ctx.closePath(); fs(ctx);
    if (S.muzzle > 0) {
      ctx.globalCompositeOperation = 'lighter';
      // Flash only some of the guns each shot, small, so the squad stays visible.
      const wcol = WEAPONS[S.wi].color, big = gun === 'shotgun' ? 1.3 : 1;
      for (let i = 0; i < Math.min(k, 24); i++) {
        if (Math.random() > 0.45) continue;
        const [ox, oy] = slot(i), mx = S.x + ox + 6.3, my = SQUAD_Y + oy - 26;
        ctx.fillStyle = wcol; ctx.globalAlpha = 0.35; disc(ctx, mx, my, (2.4 + Math.random() * 1.2) * big); ctx.fill();
        ctx.globalAlpha = 0.9; ctx.fillStyle = '#fffbe8'; disc(ctx, mx, my, 0.9 * big); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    const label = String(S.n), y = SQUAD_Y - radius() - 16;
    ctx.font = `18px ${FONT}`;
    const w = ctx.measureText(label).width + 20;
    ctx.fillStyle = '#ff5a1f'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
    rr(ctx, S.x - w / 2, y - 12, w, 24, 12); fs(ctx);
    tri(ctx, [S.x - 5, y + 11], [S.x + 5, y + 11], [S.x, y + 17]); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(label, S.x, y + 1);
  }

  function drawBullets() {
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    for (const b of S.bullets) {
      const len = b.laser ? 0.04 : 0.016, [x, y, k] = pr(b.x, b.y), [tx, ty] = pr(b.x - b.vx * len, b.y - b.vy * len);
      ctx.strokeStyle = b.color; ctx.globalAlpha = 0.35; ctx.lineWidth = (b.laser ? 6 : 4.5) * k;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = (b.laser ? 2 : 1.5) * k;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
    }
    for (const p of S.spits) at(p.x, p.y, () => {
      ctx.fillStyle = 'rgba(255,170,30,0.35)'; disc(ctx, p.x, p.y, p.r * 1.8); ctx.fill();
      ctx.fillStyle = '#ffcf5a'; disc(ctx, p.x, p.y, p.r); ctx.fill();
      ctx.fillStyle = '#fff6c8'; disc(ctx, p.x - 2, p.y - 2, p.r * 0.4); ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawParts() {
    for (const p of S.parts) at(p.x, p.y, () => {
      ctx.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
      ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.c;
      if (p.casing || p.plank) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.plank) { ctx.strokeStyle = OUT; ctx.lineWidth = 0.8; ctx.fillRect(-5, -1.5, 10, 3); ctx.strokeRect(-5, -1.5, 10, 3); }
        else ctx.fillRect(-0.8, -1.6, 1.6, 3.2);
        ctx.restore();
      } else if (p.soft) { ctx.globalAlpha = Math.min(1, p.life * 2); disc(ctx, p.x, p.y, p.size * (1.4 - p.life)); ctx.fill(); }
      else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }

  function drawRings() {
    for (const r of S.rings) at(r.x, r.y, () => {
      ctx.globalAlpha = Math.min(1, r.life * 2); ctx.strokeStyle = r.c || '#fff3d6'; ctx.lineWidth = 3;
      disc(ctx, r.x, r.y, r.r); ctx.stroke();
    }, { flat: true });
    ctx.globalAlpha = 1;
  }
  // The road seen from above.
  function drawFlatWorld() {
    drawGround();
    if (lanes()) { drawArmory(); S.recruits.forEach(drawRecruit); }
    S.props.forEach(p => drawProp(p, false));
    drawDecals();
    drawCorpses();
    S.obstacles.filter(o => o.type === 'pit').forEach(drawObstacle);
    S.gates.forEach(drawGate);
    S.obstacles.filter(o => o.type !== 'pit').forEach(drawObstacle);
    S.crates.forEach(drawCrate);
    [...S.enemies].sort((a, b) => a.y - b.y).forEach(drawEnemy);
    drawFallen();
    drawSquad();
    drawBullets();
    drawParts();
    drawRings();
    S.props.forEach(p => drawProp(p, true));
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake * 18, (Math.random() - 0.5) * S.shake * 18);
    if (behind) drawTiltedWorld(); else drawFlatWorld();
    drawWeatherLow();
    for (const d of DUST) { ctx.fillStyle = `rgba(255,236,205,${d.a})`; disc(ctx, d.x, d.y, d.r); ctx.fill(); }
    drawLight();
    drawWeatherHigh();
    if (lanes()) {
      drawLaneLabels();
      if (S.breachT > 0) { ctx.globalAlpha = S.breachT; ctx.fillStyle = '#ff3340'; ctx.fillRect(LANES.horde[0], H - 8, LANES.horde[1] - LANES.horde[0], 8); ctx.globalAlpha = 1; }
    }
    for (const f of S.floats) at(f.x, f.y, () => { ctx.globalAlpha = Math.min(1, f.life * 2); glowText(f.text, f.x, f.y, 20, f.c); }, { pow: 0.5 });
    ctx.globalAlpha = 1;
    ctx.drawImage(VIGNETTE, -20, -20, W + 40, H + 40);
    if (S.hurt > 0) { ctx.globalAlpha = S.hurt; ctx.drawImage(HURT, -20, -20, W + 40, H + 40); ctx.globalAlpha = 1; }
    const boss = S.enemies.find(e => e.type === 'boss');
    const end = S.plan.at(-1)?.t;
    if (!boss && end && S.mode !== 'title') {
      const bw = ROAD_R - ROAD_L - 40, x0 = ROAD_L + 20;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; rr(ctx, x0, 10, bw, 7, 3.5); ctx.fill();
      ctx.fillStyle = '#ff8a1f'; rr(ctx, x0 + 1, 11, Math.max(0, (bw - 2) * Math.min(1, S.t / end)), 5, 2.5); ctx.fill();
      if (isBossWave(S.wave)) { ctx.fillStyle = '#ff3340'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; disc(ctx, x0 + bw + 6, 13.5, 6); fs(ctx); glowText('!', x0 + bw + 6, 14, 11); }
    }
    if (boss) {
      const bw = ROAD_R - ROAD_L - 20;
      glowText(boss.boss.name, W / 2, 16, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(ctx, ROAD_L + 10, 27, bw, 12, 6); ctx.fill();
      ctx.fillStyle = '#ff3340'; rr(ctx, ROAD_L + 12, 29, Math.max(0, (bw - 4) * boss.hp / boss.maxHp), 8, 4); ctx.fill();
    }
    if (S.banner) {
      S.banner.d ??= S.banner.t;
      const age = S.banner.d - S.banner.t, pop = age < 0.25 ? 0.5 + 0.5 * easeOutBack(age / 0.25) : 1;
      ctx.save(); ctx.translate(W / 2, H * 0.36); ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, S.banner.t * 2);
      glowText(S.banner.text, 0, 0, S.banner.text.length > 12 ? 34 : 42, undefined, undefined, W - 36);
      if (S.banner.sub) glowText(S.banner.sub, 0, 34, 16, '#ffb347', undefined, W - 36);
      ctx.restore();
    }
  }

  // ---------- HUD and overlays ----------
  const hudEls = { wave: $('hWave'), squad: $('hSquad'), weapon: $('hWeapon'), score: $('hScore'), best: $('hBest') };
  function hud() {
    const v = { wave: S.wave, squad: S.n, weapon: weaponName(), score: S.score, best: Math.max(bests[S.kind], S.score) };
    for (const k in v) if (hudEls[k].textContent !== String(v[k])) hudEls[k].textContent = v[k];
  }

  const ov = $('overlay');
  function showOverlay(kind) {
    const t = {
      title: ['Hold the road', 'Classic: steer through the right gates and shoot crates. Three Lanes: weapons on the left, recruits on the right, the horde in the middle.', 'Classic', 'Three Lanes'],
      paused: ['Paused', `${MODE_NAME[S.kind]} · wave ${S.wave} · ${S.n} soldiers · ${weaponName()}`, 'Resume'],
      over: ['Overrun', `${MODE_NAME[S.kind]}: you reached wave ${S.wave} with ${S.score} points. Best: ${bests[S.kind]}.`, 'Classic', 'Three Lanes'],
    }[kind];
    $('ovTitle').textContent = t[0]; $('ovText').textContent = t[1]; $('ovBtn').textContent = t[2];
    $('ovBtn2').hidden = !t[3]; if (t[3]) $('ovBtn2').textContent = t[3];
    ov.hidden = false;
    $('ovBtn').focus({ preventScroll: true });
  }

  function play(kind = 'classic') {
    unlockAudio();
    if (S.mode === 'paused') { if (!S.plan.length) startWave(); }
    else { S = fresh({ kind }); seedProps(); startWave(); }
    S.mode = 'play'; ov.hidden = true; last = 0;
  }
  function pause() {
    if (S.mode !== 'play') return;
    S.mode = 'paused'; showOverlay('paused');
  }
  const OVER_DELAY = 2.5; // seconds between being overrun and the game-over screen
  let overWait = 0;
  function gameOver() {
    S.mode = 'over';
    if (S.score > bests[S.kind]) { bests[S.kind] = S.score; store.set(BEST_KEY[S.kind], S.score); }
    sfx('over');
    // Let the defeat sink in before offering another run (the user found it too sudden).
    overWait = OVER_DELAY;
  }

  // ---------- input ----------
  const toGameX = e => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) / r.width * W; };
  // The mouse points at the spot to stand on. A finger drags the squad from where it is, by
  // TOUCH_GAIN of its own movement, so putting it down never makes the squad jump.
  cv.addEventListener('pointerdown', e => {
    if (!S) return;
    cv.setPointerCapture?.(e.pointerId);
    if (e.pointerType === 'mouse') S.tx = toGameX(e);
    else drag = { id: e.pointerId, x: toGameX(e) };
  });
  cv.addEventListener('pointermove', e => {
    if (!S) return;
    const x = toGameX(e);
    if (e.pointerType === 'mouse') S.tx = x;
    else if (drag?.id === e.pointerId) { S.tx = clampX(S.tx + (x - drag.x) * TOUCH_GAIN, radius()); drag.x = x; }
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (drag?.id === e.pointerId) drag = null; });
  addEventListener('keydown', e => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(k)) { keys[k] = true; e.preventDefault(); }
    // The game page never scrolls: swallow the keys that would move it.
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(k) || (k === ' ' && e.target === document.body)) e.preventDefault();
    if (k === 'v' && !e.repeat) switchView();
    if ((k === 'p' || k === 'Escape') && S?.mode === 'play') pause();
  });
  addEventListener('keyup', e => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S) pause(); });
  $('ovBtn').addEventListener('click', () => play('classic'));
  $('ovBtn2').addEventListener('click', () => play('lanes'));
  $('pauseBtn').addEventListener('click', () => S.mode === 'play' ? pause() : S.mode === 'paused' && play());
  // The view: from behind the squad or from above. V switches at any time.
  const viewBtn = $('viewBtn');
  const paintView = () => { viewBtn.textContent = behind ? 'View: from behind' : 'View: from above'; };
  function switchView() { behind = !behind; store.set('yowars.view', behind ? 'behind' : 'above'); paintView(); }
  viewBtn.addEventListener('click', switchView);
  paintView();
  const soundBtn = $('soundBtn');
  const LEVELS = { all: ['Sound on', 'true'], fx: ['No music', 'mixed'], off: ['Sound off', 'false'] };
  const paintSound = () => { const [t, p] = LEVELS[snd.level]; soundBtn.textContent = t; soundBtn.setAttribute('aria-pressed', p); };
  soundBtn.addEventListener('click', () => {
    const l = { all: 'fx', fx: 'off', off: 'all' }[snd.level];
    snd.setLevel(l);
    store.set('yowars.muted', l === 'off' ? '1' : '0');
    store.set('yowars.music', l === 'all' ? '1' : '0');
    unlockAudio(); paintSound();
  });
  paintSound();

  // Fit the 4:7 playfield into whatever space the window leaves under the top bar.
  const stage = $('stage'), screenEl = $('screen');
  function resize() {
    const box = stage.getBoundingClientRect(), pad = 16;
    const w = Math.max(160, Math.min(box.width - pad, (box.height - pad) * W / H));
    screenEl.style.width = `${Math.floor(w)}px`;
    screenEl.style.height = `${Math.floor(w * H / W)}px`;
    const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    scale = cv.width / W;
  }
  const resizeObs = new ResizeObserver(resize);
  resizeObs.observe(stage);

  function loop(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    // A boss going down plays in slow motion for a moment.
    if (S.mode === 'play') { update(S.slow > 0 ? dt * 0.35 : dt); S.slow = Math.max(0, S.slow - dt); }
    else if (S.mode === 'over' && overWait > 0) {
      // The road and the horde hold still; only the weather goes on.
      moveWeather(dt, 0);
      overWait -= dt;
      if (overWait <= 0) showOverlay('over');
    }
    else if (S.mode === 'title' || S.mode === 'over') idle(dt);
    draw();
    hud();
    snd.music(S.mode, S.enemies.some(e => e.boss) ? 1 : 0);
    // Rain and wind follow the weather; they fall silent while paused.
    const live = S.mode === 'play' || S.mode === 'title';
    snd.ambience(live ? WX.amt.rain : 0, live ? WX.amt.leaves + WX.amt.mist * 0.5 : 0);
    requestAnimationFrame(loop);
  }

  // Read-only handle for the headless balance bots in .tmp/smoke.mjs.
  globalThis.yowarsDebug = { get state() { return S; }, get weather() { return WX; } };

  // Keep a run going across a republish: restore wave, squad, weapon and score into a paused game.
  hot?.snapshot?.(() => S && (S.mode === 'play' || S.mode === 'paused') ? { wave: S.wave, n: S.n, wi: S.wi, boost: S.boost, score: S.score, kind: S.kind } : {});

  // A run left for the help page (or another tab load) comes back paused.
  const session = {
    get() { try { const v = JSON.parse(sessionStorage.getItem('yowars.run')); sessionStorage.removeItem('yowars.run'); return v; } catch { return null; } },
    set(v) { try { sessionStorage.setItem('yowars.run', JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };
  addEventListener('pagehide', () => {
    if (S && (S.mode === 'play' || S.mode === 'paused')) session.set({ wave: S.wave, n: S.n, wi: S.wi, boost: S.boost, score: S.score, kind: S.kind });
  });

  function start(data) {
    if (!data?.wave) data = session.get() || data;
    S = fresh(data?.wave ? data : {});
    seedProps();
    resize();
    if (data?.wave) { S.mode = 'paused'; showOverlay('paused'); } else showOverlay('title');
    requestAnimationFrame(loop);
  }
  document.fonts?.load(`20px ${FONT}`).catch(() => {});
  hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
