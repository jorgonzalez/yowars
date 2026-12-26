// Pure game rules for yowars: no DOM, no canvas, so they can be unit-tested with node.

export const W = 400, H = 700;            // logical playfield size
export const ROAD_L = 40, ROAD_R = 360;   // road edges
export const SQUAD_Y = 610;               // where the squad stands
export const ROAD_SPEED = 70;             // px/s the road scrolls; everything on it moves with it
export const MAX_SHOOTERS = 24;           // bullets drawn per volley; damage is scaled up past this
export const MAX_SQUAD = 999;
export const START_SQUAD = 8;

// Each weapon is clearly stronger than the one before (see weaponDps and its test).
export const WEAPONS = [
  { id: 'pistol',  name: 'Pistol',  rate: 2.5, dmg: 1,   pellets: 1, spread: 0.03, speed: 560, pierce: 0, color: '#ffe08a' },
  { id: 'rifle',   name: 'Rifle',   rate: 4,   dmg: 1.05, pellets: 1, spread: 0.04, speed: 680, pierce: 0, color: '#ffd05a' },
  { id: 'shotgun', name: 'Shotgun', rate: 1.7, dmg: 1.2, pellets: 5, spread: 0.26, speed: 560, pierce: 0, color: '#ffb347' },
  { id: 'minigun', name: 'Minigun', rate: 12,  dmg: 1.1, pellets: 1, spread: 0.08, speed: 720, pierce: 0, color: '#fff1a8' },
  { id: 'laser',   name: 'Laser',   rate: 7,   dmg: 2.6, pellets: 1, spread: 0,    speed: 900, pierce: 2, color: '#7ee8ff' },
];

// Once the squad has the last weapon, each further weapon crate adds a damage upgrade.
export const WEAPON_BOOST = 1.15;

// Rough damage per second of one soldier, counting that spread pellets miss more and
// that piercing shots can hit more than one enemy.
export function weaponDps(w) {
  return w.rate * w.dmg * w.pellets * (w.pellets > 1 ? 0.75 : 1) * (1 + w.pierce * 0.25);
}

// walk is the speed over the ground; on screen an enemy moves at road speed + walk,
// so it always comes down towards the squad.
export const ENEMIES = {
  grunt:  { hp: 3,  walk: 26, r: 11, bite: 1, score: 10 },
  runner: { hp: 2,  walk: 60, r: 9,  bite: 1, score: 15 },
  brute:  { hp: 16, walk: 14, r: 17, bite: 5, score: 50 },
};

// A big boss closes every fifth wave; a smaller "young" one closes waves 3, 8, 13, ...
// and previews the next big boss. They rotate, and each lap they come back bigger,
// tougher and with brute escorts.
export const BOSSES = [
  { id: 'hulk',    name: 'Hulk',        hp: 500, walk: 16, r: 40, ability: null },
  { id: 'brood',   name: 'Broodmother', hp: 520, walk: 12, r: 44, ability: 'spawn',  every: 2.4 },
  { id: 'spitter', name: 'Spitter',     hp: 480, walk: 11, r: 40, ability: 'spit',   every: 1.6 },
  { id: 'charger', name: 'Charger',     hp: 560, walk: 9,  r: 42, ability: 'charge', every: 4.5 },
];

export const isBossWave = wave => wave % 5 === 0 || wave % 5 === 3;

// From wave 6 bosses walk faster each wave (x1.3, x1.6, ... up to x3.5), so they
// press down the road instead of dying near the top of the screen. The bosses of waves
// 3 and 5 already get x1.3 (the user found them a bit slow).
export const bossPace = wave => Math.min(3.5, Math.max(wave >= 3 ? 1.3 : 1, 1 + 0.3 * Math.max(0, wave - 5)));

export function bossFor(wave) {
  const mini = wave % 5 !== 0;
  const i = mini ? Math.floor(wave / 5) : wave / 5 - 1;
  const b = BOSSES[i % BOSSES.length], lap = Math.floor(i / BOSSES.length);
  const k = mini ? 0.3 : 1 + lap * 0.6;
  return {
    ...b, mini, lap,
    name: mini ? `Young ${b.name.toLowerCase()}` : lap ? `${b.name} ${'I'.repeat(lap + 1)}` : b.name,
    r: mini ? Math.round(b.r * 0.6) : Math.min(b.r + lap * 8, 64),
    hp: Math.round(b.hp * k * 1.45 ** (wave - 1)),
    walk: b.walk * (mini ? 1.15 : 1) * bossPace(wave),
    bite: mini ? Math.ceil(scaleBite('brute', wave) * 3) : Infinity,
    score: Math.round(600 * (mini ? 0.4 : 1 + lap)),
    every: b.every ? b.every * (mini ? 1.4 : 1) / (1 + lap * 0.25) : 0,
    brood: 2 + lap,
    escorts: mini ? 0 : lap + (wave >= 10 ? 1 : 0),
  };
}

// Damage per second of the whole squad.
export const squadDps = (n, wi, boost = 0) => weaponDps(WEAPONS[wi]) * WEAPON_BOOST ** boost * firepower(n);

// A boss gets at least enough health to stand up to the squad's full fire for a while
// (9 s for a big boss, 5 s for a young one), so a huge squad cannot erase it at once.
export const BOSS_MIN_FIGHT = { big: 9, mini: 5 };
export function bossHp(base, dps, mini) {
  return Math.max(base, Math.round(dps * (mini ? BOSS_MIN_FIGHT.mini : BOSS_MIN_FIGHT.big)));
}

// While a boss is alive, hordes of small attackers keep coming and soak up fire.
export function bossHorde(wave, mini) {
  if (mini && wave < 6) return null;   // the first young boss (wave 3) comes alone
  return { every: mini ? 3.6 : 2.8, count: (mini ? 1 : 3) + Math.floor(wave / 3), runners: wave >= 4 };
}

// Hits a red gate needs before it improves one step; a divider takes three times as many.
export const gateNeed = (wave, g) => (6 + wave * 2) * (g?.op === '/' ? 3 : 1);
// Bullet damage a boss's spit blob takes before it bursts.
export const spitHp = wave => Math.round(2 * 1.25 ** (wave - 1));

export function scaleHp(type, wave) {
  return Math.round(ENEMIES[type].hp * 1.5 ** (wave - 1));
}

// Soldiers one enemy takes on contact grows each wave, so a big squad still feels the horde.
export function scaleBite(type, wave) {
  if (!ENEMIES[type]) throw new Error('unknown enemy ' + type);
  // Grows 1.2x a wave up to wave 10, then only 1.07x: past that, big squads were torn apart.
  return ENEMIES[type].bite * 1.2 ** (Math.min(wave, 10) - 1) * 1.07 ** Math.max(0, wave - 10);
}

export function applyGate(n, op, v) {
  let r;
  if (op === '+') r = n + v;
  else if (op === '-') r = n - v;
  else if (op === 'x') r = n * v;
  else if (op === '/') r = Math.floor(n / v);
  else throw new Error('unknown gate op ' + op);
  return Math.max(0, Math.min(MAX_SQUAD, r));
}

export const isGood = g => g.op === '+' || g.op === 'x';

// One step of improvement once a red gate half has soaked up enough fire:
// a divider becomes -1, a penalty shrinks and finally flips to +1. Blue gates stay as they are.
export function improveGate(g) {
  if (g.op === '/') return { op: '-', v: 1 };
  if (g.op === '-') return g.v > 1 ? { op: '-', v: g.v - 1 } : { op: '+', v: 1 };
  return { op: g.op, v: g.v };
}

export function gateLabel(g) {
  return (g.op === 'x' ? '×' : g.op === '/' ? '÷' : g.op) + g.v;
}

// Squad firepower grows with every soldier, with diminishing returns so huge squads
// cannot outgrow the horde forever.
export const SQUAD_POWER = 0.85;
export const firepower = n => n > 0 ? n ** SQUAD_POWER : 0;

// How many bullets to draw per volley, and the damage each carries so the volley's
// total damage is the squad's firepower.
export function volley(n, w, boost = 0) {
  const shooters = Math.max(0, Math.min(n, MAX_SHOOTERS));
  return { shooters, dmg: shooters ? w.dmg * WEAPON_BOOST ** boost * firepower(n) / shooters : 0 };
}

// Squad formation: a sunflower spiral, flattened a little in depth.
export const SPACING = 6.4, MAX_DRAWN = 60;
export function slot(i) {
  if (!i) return [0, 0];
  const r = SPACING * Math.sqrt(i), a = i * 2.39996;
  return [Math.cos(a) * r, Math.sin(a) * r * 0.75];
}
export const squadRadius = n => SPACING * Math.sqrt(Math.max(1, Math.min(n, MAX_DRAWN))) + 8;

// Obstacles ride on the road. When one reaches the squad, every soldier standing inside
// its width is lost: a narrow one clips the squad, a wide one can take all of it.
export const OBSTACLES = {
  spikes: { minW: 50,  maxW: 130, h: 24 },
  saw:    { minW: 46,  maxW: 46,  h: 46, sweep: 90 },
  pit:    { minW: 140, maxW: 200, h: 60 },
};

// Soldiers lost when an obstacle spanning [ox - ow/2, ox + ow/2] passes a squad of n at x.
export function obstacleLoss(n, x, ox, ow) {
  const drawn = Math.min(n, MAX_DRAWN);
  if (!drawn) return 0;
  let inside = 0;
  for (let i = 0; i < drawn; i++) if (Math.abs(x + slot(i)[0] - ox) < ow / 2 + 3) inside++;
  return inside === drawn ? n : Math.round(n * inside / drawn);
}

// Touch steering: how far the squad moves for each unit the finger drags. Below 1 is calmer;
// at 0.75 a drag from the middle to the edge of the screen still spans the road.
export const TOUCH_GAIN = 0.75;

// Keyboard steering: the squad moves at a steady speed while a key is held, reaching it
// within about a tenth of a second, and stops the moment no key is held (no slide).
export const KEY_SPEED = 300;
export function keyVelocity(v, dir, dt) {
  if (!dir) return 0;
  return v + (dir * KEY_SPEED - v) * Math.min(1, dt * 25);
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// From wave 7 on, blue + gates and aid crates give a little more each wave (12% per wave
// past 6, up to 1.8x), so a squad that took losses can recover against the tougher horde.
export const gainScale = wave => Math.min(1.8, 1 + 0.12 * Math.max(0, wave - 6));

function pickGate(r, wave, good) {
  const k = r();
  if (good) return k < 0.1 && wave >= 3 ? { op: 'x', v: 2 } : { op: '+', v: Math.round((2 + Math.floor(r() * (2 + wave))) * gainScale(wave)) };
  return k < 0.15 && wave >= 3 ? { op: '/', v: 2 } : { op: '-', v: 1 + Math.floor(r() * (1 + wave * 2)) };
}

// The timeline of one wave: enemy groups, gate pairs, crates, and a closing boss or brute group.
// The wave from which each weapon can come out of a crate (pistol, rifle, shotgun,
// minigun, laser). Before that, a weapon crate gives a damage upgrade instead.
export const WEAPON_WAVE = [1, 1, 2, 4, 6];
export const weaponCap = wave => WEAPON_WAVE.reduce((c, w, i) => (w <= wave ? i : c), 0);
export const crateGives = (wi, wave) => (wi < Math.min(weaponCap(wave), WEAPONS.length - 1) ? 'next' : 'boost');

export function wavePlan(wave, seed) {
  const r = rng(seed * 31 + wave * 7919);
  const ev = [];
  const len = 24 + Math.min(wave * 2, 20);
  const gap = Math.max(0.5, 1.5 - wave * 0.08);
  const span = ROAD_R - ROAD_L - 60;
  const mid = (ROAD_L + ROAD_R) / 2;

  for (let t = 1.5; t < len; t += gap * (0.6 + r() * 0.8)) {
    const k = r();
    const type = wave >= 3 && k < 0.1 ? 'brute' : wave >= 2 && k < 0.35 ? 'runner' : 'grunt';
    const count = type === 'brute' ? 1 : 1 + Math.floor(r() * Math.min(3 + wave, 10));
    ev.push({ t, kind: 'enemies', type, count, x: ROAD_L + 30 + r() * span });
  }
  for (let t = 4; t < len - 2; t += 6.5 + r() * 2.5) {
    const goodLeft = r() < 0.5, both = r() < 0.25;
    ev.push({ t, kind: 'gate', left: pickGate(r, wave, goodLeft || both), right: pickGate(r, wave, !goodLeft || both) });
  }
  const gateTimes = ev.filter(e => e.kind === 'gate').map(e => e.t);
  for (let t = 6; t < len - 1; t += Math.max(3.5, 7 - wave * 0.3) + r() * 3) {
    if (gateTimes.some(g => Math.abs(g - t) < 1.8)) continue;
    const k = r();
    const type = k < 0.45 ? 'spikes' : wave >= 2 && k < 0.75 ? 'saw' : wave >= 3 ? 'pit' : 'spikes';
    const o = OBSTACLES[type], w = Math.round(o.minW + r() * (o.maxW - o.minW) * Math.min(1, 0.3 + wave * 0.14));
    const edge = type === 'pit' && r() < 0.5;   // half the pits hug one edge of the road
    const x = edge ? (r() < 0.5 ? ROAD_L + w / 2 : ROAD_R - w / 2)
      : ROAD_L + w / 2 + (type === 'saw' ? o.sweep : 0) + r() * (ROAD_R - ROAD_L - w - (type === 'saw' ? 2 * o.sweep : 0));
    ev.push({ t, kind: 'obstacle', type, x, w });
  }
  let weaponCrate = false;   // at most one weapon crate a wave
  for (let t = 8; t < len; t += 8 + r() * 4) {
    const reward = !weaponCrate && r() < 0.45 ? 'weapon' : 'aid';
    if (reward === 'weapon') weaponCrate = true;
    const hp = Math.round((reward === 'weapon' ? 14 : 8) * 1.3 ** (wave - 1));
    ev.push({ t, kind: 'crate', reward, hp, amount: Math.round((3 + wave * 2) * gainScale(wave)), x: ROAD_L + 40 + r() * (span - 20) });
  }
  ev.push(isBossWave(wave)
    ? { t: len + 2, kind: 'boss', x: mid }
    : { t: len + 1, kind: 'enemies', type: wave >= 2 ? 'brute' : 'grunt', count: wave >= 2 ? 1 + Math.floor(wave / 3) : 6, x: mid });
  return ev.sort((a, b) => a.t - b.t);
}

// ---------- Three Lanes mode ----------
// Left: the armory, where standing still charges the next weapon. Centre: the horde, its
// obstacles and bosses. Right: a steady stream of +1 recruits. The squad steers across all three.
export const LANES = { armory: [14, 104], horde: [114, 286], recruits: [296, 386] };
export const FIELD = [14, 386];
export const laneOf = x => (x < (LANES.armory[1] + LANES.horde[0]) / 2 ? 'armory'
  : x > (LANES.horde[1] + LANES.recruits[0]) / 2 ? 'recruits' : 'horde');

// Seconds of standing in the armory to collect the next weapon; better weapons take longer.
// Index is the weapon being collected. After the Laser, each damage upgrade takes longer still.
export const ARMORY_TIME = [0, 6, 12, 20, 30];
export const armoryTime = (wi, boost) =>
  wi < WEAPONS.length - 1 ? ARMORY_TIME[wi + 1] : 32 + 4 * boost;

// Seconds between two +1 recruits; they come a little faster each wave.
export const recruitEvery = wave => Math.max(0.3, 0.75 - 0.03 * (wave - 1));
export const RECRUIT_WALK = 40;
// Only a squad standing in the centre lane can hurt the horde. Its shots from a side lane
// stop at the centre lane's divider and pass zombies by, so leaving lets the horde through.
export const shotsReachHorde = squadX => laneOf(squadX) === 'horde';
export const inHordeLane = x => x > LANES.horde[0] && x < LANES.horde[1];

// A crowded centre lane: more and bigger groups than Classic, obstacles in the lane only,
// and on boss waves the boss arrives halfway through, in the middle of the horde.
export function lanesPlan(wave, seed) {
  const r = rng(seed * 131 + wave * 7907);
  const ev = [];
  const [L, R] = LANES.horde, w = R - L, mid = (L + R) / 2;
  const len = 28 + Math.min(wave * 2, 20);
  const gap = Math.max(0.4, 1.6 - wave * 0.09);
  for (let t = 1.5; t < len; t += gap * (0.6 + r() * 0.8)) {
    const k = r();
    const type = wave >= 3 && k < 0.1 ? 'brute' : wave >= 2 && k < 0.38 ? 'runner' : 'grunt';
    const count = type === 'brute' ? 1 : 1 + Math.floor(r() * Math.min(1 + wave * 2, 14));
    ev.push({ t, kind: 'enemies', type, count, x: L + 24 + r() * (w - 48) });
  }
  for (let t = 5; t < len - 1; t += Math.max(3, 6.5 - wave * 0.3) + r() * 3) {
    const k = r();
    const type = k < 0.5 ? 'spikes' : wave >= 2 && k < 0.8 ? 'saw' : wave >= 3 ? 'pit' : 'spikes';
    const ow = Math.round(type === 'spikes' ? 50 + r() * 50 : type === 'saw' ? OBSTACLES.saw.minW : 70 + r() * 40);
    const sweep = type === 'saw' ? 45 : 0;
    ev.push({ t, kind: 'obstacle', type, w: ow, sweep, x: L + ow / 2 + sweep + r() * (w - ow - 2 * sweep) });
  }
  if (isBossWave(wave)) ev.push({ t: len * 0.55, kind: 'boss', x: mid });
  ev.push({ t: len + 1, kind: 'enemies', type: wave >= 2 ? 'brute' : 'grunt', count: wave >= 2 ? 1 + Math.floor(wave / 3) : 6, x: mid });
  return ev.sort((a, b) => a.t - b.t);
}
