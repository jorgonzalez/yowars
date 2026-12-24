import test from 'node:test';
import assert from 'node:assert/strict';
import { shotsReachHorde, inHordeLane, bossPace, WEAPON_WAVE, weaponCap, crateGives, squadDps, bossHp, bossHorde, BOSS_MIN_FIGHT, keyVelocity, KEY_SPEED, gainScale, gateNeed, weaponDps, WEAPON_BOOST, obstacleLoss, ROAD_L, ROAD_R, bossFor, BOSSES, isBossWave, scaleBite, firepower, applyGate, improveGate, gateLabel, isGood, volley, wavePlan, scaleHp, WEAPONS, MAX_SQUAD, MAX_SHOOTERS } from '../logic.js';

test('gates apply their operation and stay in range', () => {
  assert.equal(applyGate(5, '+', 3), 8);
  assert.equal(applyGate(5, '-', 9), 0);
  assert.equal(applyGate(6, 'x', 2), 12);
  assert.equal(applyGate(7, '/', 2), 3);
  assert.equal(applyGate(800, 'x', 2), MAX_SQUAD);
  assert.throws(() => applyGate(1, '?', 1));
});

test('shooting a penalty gate shrinks it and flips it to +1', () => {
  assert.deepEqual(improveGate({ op: '-', v: 3 }), { op: '-', v: 2 });
  assert.deepEqual(improveGate({ op: '-', v: 1 }), { op: '+', v: 1 });
  assert.deepEqual(improveGate({ op: '+', v: 4 }), { op: '+', v: 4 });
  assert.deepEqual(improveGate({ op: 'x', v: 2 }), { op: 'x', v: 2 });
  assert.equal(gateLabel({ op: 'x', v: 2 }), '×2');
});

test('volley damage follows squad firepower past the drawn cap', () => {
  const w = WEAPONS[0];
  assert.deepEqual(volley(0, w), { shooters: 0, dmg: 0 });
  const small = volley(10, w), big = volley(100, w);
  assert.ok(Math.abs(small.shooters * small.dmg - firepower(10) * w.dmg) < 1e-9);
  assert.equal(big.shooters, MAX_SHOOTERS);
  assert.ok(Math.abs(big.shooters * big.dmg - firepower(100) * w.dmg) < 1e-9);
  assert.ok(firepower(100) > firepower(50) && firepower(100) < 2 * firepower(50), 'more soldiers help, with diminishing returns');
});

test('wave plans are repeatable, ordered and fair', () => {
  for (let wave = 1; wave <= 12; wave++) {
    const a = wavePlan(wave, 42), b = wavePlan(wave, 42);
    assert.deepEqual(a, b);
    for (let i = 1; i < a.length; i++) assert.ok(a[i].t >= a[i - 1].t);
    for (const g of a.filter(e => e.kind === 'gate')) assert.ok(isGood(g.left) || isGood(g.right), 'every gate pair has a good side');
    assert.equal(a.some(e => e.kind === 'boss'), wave % 5 === 0 || wave % 5 === 3);
    assert.ok(a.some(e => e.kind === 'crate'));
  }
});

test('enemies get tougher each wave', () => {
  assert.ok(scaleHp('grunt', 5) > scaleHp('grunt', 1));
  assert.ok(scaleBite('grunt', 10) > scaleBite('grunt', 1));
});

test('bosses rotate, and come back bigger and tougher each lap', () => {
  const big = [5, 10, 15, 20].map(bossFor);
  assert.deepEqual(big.map(b => b.id), BOSSES.map(b => b.id));
  assert.ok(big.every(b => !b.mini && b.bite === Infinity));
  const first = bossFor(5), again = bossFor(25);
  assert.equal(again.id, first.id);
  assert.ok(again.r > first.r && again.hp > first.hp && again.escorts > first.escorts);
  assert.equal(again.name, 'Hulk II');
});

test('young bosses come between big ones and preview the next', () => {
  assert.ok(isBossWave(3) && isBossWave(5) && !isBossWave(4));
  const young = bossFor(8), next = bossFor(10);
  assert.ok(young.mini && young.id === next.id);
  assert.ok(young.r < next.r && young.hp < next.hp && Number.isFinite(young.bite));
});

test('obstacles take the soldiers inside their width', () => {
  assert.equal(obstacleLoss(10, 200, 50, 40), 0, 'far away: nobody lost');
  assert.equal(obstacleLoss(10, 200, 200, 300), 10, 'covers the squad: everyone lost');
  const part = obstacleLoss(40, 200, 230, 40);
  assert.ok(part > 0 && part < 40, 'clipping the edge loses part of the squad');
  assert.equal(obstacleLoss(500, 200, 200, 300), 500, 'whole squad lost even past the drawn cap');
  assert.equal(obstacleLoss(0, 200, 200, 300), 0);
});

test('obstacles stay on the road and away from gates', () => {
  for (let wave = 1; wave <= 10; wave++) {
    const plan = wavePlan(wave, 7);
    const gates = plan.filter(e => e.kind === 'gate').map(e => e.t);
    for (const o of plan.filter(e => e.kind === 'obstacle')) {
      assert.ok(o.x - o.w / 2 >= ROAD_L - 0.01 && o.x + o.w / 2 <= ROAD_R + 0.01);
      assert.ok(gates.every(g => Math.abs(g - o.t) >= 1.8));
    }
  }
});

test('every weapon is clearly stronger than the one before', () => {
  for (let i = 1; i < WEAPONS.length; i++) {
    const ratio = weaponDps(WEAPONS[i]) / weaponDps(WEAPONS[i - 1]);
    assert.ok(ratio >= 1.5, `${WEAPONS[i].name} is only ${ratio.toFixed(2)}x ${WEAPONS[i - 1].name}`);
  }
});

test('damage upgrades multiply volley damage', () => {
  const w = WEAPONS.at(-1);
  assert.ok(Math.abs(volley(30, w, 2).dmg / volley(30, w, 0).dmg - WEAPON_BOOST ** 2) < 1e-9);
});

test('every red gate improves when shot enough, a divider more slowly', () => {
  for (const g of [{ op: '-', v: 3 }, { op: '-', v: 1 }, { op: '/', v: 2 }]) {
    const next = improveGate(g);
    assert.notDeepEqual(next, g, `${gateLabel(g)} must change`);
  }
  assert.deepEqual(improveGate({ op: '/', v: 2 }), { op: '-', v: 1 });
  assert.equal(gateNeed(4, { op: '/', v: 2 }), 3 * gateNeed(4, { op: '-', v: 2 }));
});

test('troop gains grow a little from wave 7 on, and only from there', () => {
  for (let w = 1; w <= 6; w++) assert.equal(gainScale(w), 1);
  assert.ok(gainScale(7) > 1 && gainScale(7) < 1.2);
  for (let w = 7; w < 20; w++) assert.ok(gainScale(w + 1) >= gainScale(w));
  assert.equal(gainScale(30), 1.8);
  const aid = w => wavePlan(w, 3).filter(e => e.kind === 'crate').map(e => e.amount);
  assert.ok(aid(9).every(a => a === Math.round((3 + 9 * 2) * gainScale(9))));
});

test('keyboard steering reaches its speed quickly and stops on release', () => {
  let v = 0;
  for (let i = 0; i < 6; i++) v = keyVelocity(v, 1, 1 / 60);   // 0.1 s held
  assert.ok(v > KEY_SPEED * 0.85 && v <= KEY_SPEED);
  for (let i = 0; i < 60; i++) v = keyVelocity(v, 1, 1 / 60);
  assert.ok(v <= KEY_SPEED, 'never faster than the key speed');
  assert.equal(keyVelocity(v, 0, 1 / 60), 0, 'released: no slide');
  assert.ok(keyVelocity(KEY_SPEED, -1, 1 / 60) < KEY_SPEED, 'turning round slows first');
});

test('bosses last against a big squad, and bring hordes', () => {
  const dps = squadDps(600, WEAPONS.length - 1, 6);
  assert.equal(bossHp(100, dps, false), Math.round(dps * BOSS_MIN_FIGHT.big));
  assert.equal(bossHp(100, dps, true), Math.round(dps * BOSS_MIN_FIGHT.mini));
  assert.equal(bossHp(1e9, dps, false), 1e9, 'never below the normal boss health');
  assert.equal(bossHorde(3, true), null, 'the first young boss comes alone');
  const big = bossHorde(10, false), young = bossHorde(10, true);
  assert.ok(big.count > young.count && big.every < young.every);
  assert.ok(bossHorde(20, false).count > bossHorde(5, false).count);
});

test('bites grow more slowly after wave 10', () => {
  assert.ok(Math.abs(scaleBite('grunt', 10) - 1.2 ** 9) < 1e-9);
  const r = scaleBite('grunt', 12) / scaleBite('grunt', 11);
  assert.ok(r > 1 && r < 1.1);
});

test('weapons unlock by wave, and a wave has at most one weapon crate', () => {
  assert.equal(weaponCap(1), 1); assert.equal(weaponCap(2), 2);
  assert.equal(weaponCap(3), 2); assert.equal(weaponCap(4), 3);
  assert.equal(weaponCap(6), WEAPONS.length - 1);
  assert.equal(crateGives(2, 3), 'boost', 'no minigun in wave 3');
  assert.equal(crateGives(2, 4), 'next');
  assert.equal(crateGives(WEAPONS.length - 1, 30), 'boost');
  for (let wave = 1; wave <= 15; wave++)
    for (let seed = 1; seed <= 20; seed++)
      assert.ok(wavePlan(wave, seed).filter(e => e.kind === 'crate' && e.reward === 'weapon').length <= 1);
  assert.equal(WEAPON_WAVE.length, WEAPONS.length);
});

import { LANES, FIELD, laneOf, armoryTime, ARMORY_TIME, recruitEvery, lanesPlan } from '../logic.js';

test('three lanes: lanes, armory times and recruits', () => {
  assert.equal(laneOf(LANES.armory[0] + 10), 'armory');
  assert.equal(laneOf((LANES.horde[0] + LANES.horde[1]) / 2), 'horde');
  assert.equal(laneOf(LANES.recruits[1] - 10), 'recruits');
  assert.ok(FIELD[0] <= LANES.armory[0] && FIELD[1] >= LANES.recruits[1]);
  for (let wi = 1; wi < WEAPONS.length - 1; wi++) assert.ok(armoryTime(wi, 0) > armoryTime(wi - 1, 0), 'better weapons take longer');
  assert.ok(armoryTime(WEAPONS.length - 1, 0) > ARMORY_TIME.at(-1));
  assert.ok(armoryTime(WEAPONS.length - 1, 3) > armoryTime(WEAPONS.length - 1, 0));
  assert.ok(recruitEvery(10) < recruitEvery(1) && recruitEvery(99) >= 0.3);
});

test('three lanes: everything in the plan stays in the centre lane', () => {
  const [L, R] = LANES.horde;
  for (let wave = 1; wave <= 15; wave++) for (let seed = 1; seed <= 10; seed++) {
    const plan = lanesPlan(wave, seed);
    assert.ok(!plan.some(e => e.kind === 'gate' || e.kind === 'crate'));
    for (const e of plan) {
      if (e.kind === 'obstacle') assert.ok(e.x - e.w / 2 - e.sweep >= L - 0.01 && e.x + e.w / 2 + e.sweep <= R + 0.01, `obstacle in lane, wave ${wave}`);
      else assert.ok(e.x >= L && e.x <= R);
    }
    assert.equal(plan.some(e => e.kind === 'boss'), isBossWave(wave));
    const boss = plan.find(e => e.kind === 'boss');
    if (boss) assert.ok(plan.some(e => e.kind === 'enemies' && e.t > boss.t), 'the horde keeps coming after the boss');
  }
});

test('bosses walk 1.3x from wave 3 and faster each wave from wave 6', () => {
  for (let w = 1; w <= 2; w++) assert.equal(bossPace(w), 1);
  for (let w = 3; w <= 6; w++) assert.equal(bossPace(w), 1.3);
  assert.equal(bossFor(3).walk, BOSSES[0].walk * 1.15 * 1.3);
  assert.ok(bossPace(10) > bossPace(8) && bossPace(8) > bossPace(6) && bossPace(6) > 1);
  assert.equal(bossPace(40), 3.5);
  assert.equal(bossFor(15).walk, BOSSES[2].walk * bossPace(15));
  assert.equal(bossFor(5).walk, BOSSES[0].walk * 1.3);
});

test('Three Lanes: only a squad in the centre lane can hit the horde', () => {
  assert.equal(shotsReachHorde(200), true);
  assert.equal(shotsReachHorde(340), false);
  assert.equal(shotsReachHorde(60), false);
  assert.equal(inHordeLane(200), true);
  assert.equal(inHordeLane(LANES.horde[1] + 1), false);
  assert.equal(inHordeLane(LANES.armory[1]), false);
});
