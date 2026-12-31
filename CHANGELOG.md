# Changelog

Versions are `major.minor.patch`, set in `package.json` (`version`) and shown at the
foot of the help page (`help.html`). Each change adds an entry under `## Unreleased`;
a release turns it into a numbered, dated section.

## 0.10.0 - 2026-12-30

- New optional view from behind the squad: the road tilts into the distance and the horde
  comes over a hill crest. Switch with the View button on the start and pause screens, or
  with V at any time; the choice is remembered. The view from above stays the default, and
  the rules are the same in both.

## 0.9.7 - 2026-12-26

- Before a boss fight the road keeps rolling until every obstacle, gate and crate has left
  the screen. A saw or pit the squad had already passed used to stop right at its feet.

## 0.9.6 - 2026-12-26

- Touch steering is calmer: the squad moves three quarters as far as the finger, and
  starts from where it stands instead of jumping to the finger. The mouse is unchanged.

## 0.9.5 - 2026-12-26

- When the squad is overrun, the game-over screen waits 2.5 seconds before it appears,
  so the end of the run can be seen and a stray tap or key does not start a new game.

## 0.9.4 - 2026-12-24

- The bosses of waves 3 and 5 walk 1.3× faster, the pace bosses have at wave 6, so they
  come down the road instead of lingering.

## 0.9.3 - 2026-12-24

- Bosses start walking faster from wave 6 instead of wave 11 (×1.3 at wave 6, +0.3 a
  wave, at most ×3.5). The wave 8 young Broodmother now gets about a third of the way
  down the road instead of staying at the top.

## 0.9.2 - 2026-12-24

- The pause screen no longer shows a "Three Lanes" button, which threw the paused run
  away and started a new game. A CSS rule for overlay buttons overrode `hidden`.

## 0.9.1 - 2026-12-24

- New music: chords, an arpeggio, a melody in every second section and drum fills; a
  darker, faster boss theme with toms; a calm tune on the start screen.
- A shared reverb gives bosses, thunder and the music some space, and effects pan left
  or right with where they happen on the road.
- Thunder after each lightning flash, and rain and wind sounds that follow the weather
  and go quiet while paused.

## 0.9.0 - 2026-12-24

- Weather that follows the time of day: dust by day, glinting pollen in the afternoon,
  falling leaves at dusk, rain with splashes and lightning at night, drifting mist at dawn.
  It fades in and out as the light changes, and never affects the rules.
- Hits throw small sparks and make zombies jolt; the squad kicks up dust when it runs sideways.

## 0.8.3 - 2026-12-24

- Three Lanes: shots only reach the horde while the squad stands in the centre lane.
  From a side lane they stop at the divider and pass zombies by. Before, a squad with
  the shotgun could sit in the recruits lane and clear the horde from the side, and win
  without doing anything else.

## 0.8.2 - 2026-12-24

- Banners shrink to fit the screen, so long ones such as "Young broodmother down" are
  no longer cut off at the edges.

## 0.8.1 - 2026-12-24

- From wave 11, bosses walk faster each wave (×1.3 at wave 11, +0.3 a wave, at most ×3),
  so late bosses press down the road instead of dying near the top of the screen.
  Waves 1–10 are unchanged.

## 0.8.0 - 2026-12-24

- New game mode, **Three Lanes**, picked on the start screen next to Classic:
  - Armory lane (left): stand on the pad to charge the next weapon. Rifle 6 s,
    Shotgun 12 s, Minigun 20 s, Laser 30 s, then damage upgrades from 32 s. Charge is
    kept when you leave; the next two pads wait above.
  - Horde lane (centre): a much bigger horde, with spikes, saws and narrow pits. Boss
    waves bring the boss halfway through, with the horde still coming. Zombies stay in
    this lane, and any that get past the squad's line break through and take soldiers.
  - Recruits lane (right): a steady stream of +1 soldiers, faster each wave.
  - Its own best score (`yowars.best.lanes`), its own ground, lane labels in wave 1.
- The start and game-over screens offer both modes; a paused or saved run keeps its mode.

## 0.7.1 - 2026-12-24

- Weapons come in at a steadier pace: at most one weapon crate a wave, and each weapon
  is out from a set wave (rifle 1, shotgun 2, minigun 4, laser 6). Before that, a
  weapon crate gives +15% damage. The Minigun and Laser could come by waves 3–4,
  sometimes in the same wave.
- Bosses give you time: a boss waits until the last gate, obstacle and crate have
  passed, so the road has stopped when it comes, then stands roaring for a moment
  before it advances. Young bosses walk slower, the wave 3 one comes without a horde
  and is a little less tough.

## 0.7.0 - 2026-12-24

Better sounds, all synthesised in the browser (new `sound.js`, no sound files):

- Every weapon has its own shot: pistol crack, rifle snap, shotgun boom, minigun
  rattle and laser zap. There was no gunfire sound before.
- Hits, kills and bites sound wet and heavy, and the horde groans now and then.
- Gates chime when good and buzz when bad, red gates tick as they are shot and flip
  with a rising note; crates knock and splinter, aid chimes and upgrades power up;
  saws grind, spikes and pits crush, a dodge whooshes.
- Each boss roars on arrival in its own pitch; the Hulk stomps, the Spitter spits,
  the Broodmother spawns with a squelch, the Charger growls before charging, and a
  boss going down explodes into a fanfare. Waves start with a horn; game over plays
  a falling tune.
- Quiet drum-and-bass music during play, faster with a lead in boss fights.
- The sound button cycles: Sound on, No music, Sound off.

## 0.6.0 - 2026-12-24

- Bosses put up a fight: a boss gets at least enough health to last about 9 seconds
  against the squad's full fire (5 for a young boss), and hordes of grunts and runners
  keep coming while it is alive. Big boss fights went from about 3.5 s to 13 s.
- Late waves are fairer: how many soldiers a bite takes grows 1.2x a wave up to wave 10
  and only 1.07x after, so big squads are no longer torn apart around wave 12.

## 0.5.1 - 2026-12-24

- Keyboard steering feels direct: the squad moves at a steady speed while an arrow
  key (or A/D) is held and stops the moment it is released, instead of sliding on.

## 0.5.0 - 2026-12-24

More graphics:

- Time of day: every two waves the light moves from midday to a golden afternoon,
  dusk, night and dawn. At dusk and night the road darkens; the squad carries a
  lantern and a flashlight beam, muzzle flashes, gates, spit and blasts light up
  their surroundings, and the horde's red eyes glow in the dark.
- Soldiers lean into sideways moves, new soldiers pop into the formation, and
  passing a blue gate gives a blue flash.
- Crates bob gently; weapon crates pulse with an orange glow.
- The Hulk's steps shake the screen and crack the road; bosses arrive in a cloud of
  dust.
- Lane arrows, a zebra crossing and puddles on the road.
- Banners pop in, and the road keeps moving behind the start and game-over screens.

## 0.4.1 - 2026-12-24

- From wave 7 on, blue + gates and aid crates give more soldiers: 12% more for each
  wave past 6 (+12% at wave 7, +36% at wave 9), up to 1.8 times. It is easier to
  recover from losses against the tougher late waves; waves 1 to 6 are unchanged.

## 0.4.0 - 2026-12-24

Better graphics:

- Enemies tip over and fade when they fall; lost soldiers are thrown off the squad.
- Each weapon has its own look on the soldiers, its own muzzle flash colour, and
  ejected shell casings (the Laser has none).
- Soldiers have mixed skin tones and helmet shades, and the leader carries a flag.
- Three colour variants for each kind of zombie, and a swaying walk.
- The roadside has wrecked cars, road signs, sandbags and dead trees that hang over
  the road; tyre tracks on the road and drifting dust.
- A red flash at the screen edges when soldiers are lost, splintering crates,
  shimmering and crackling gates, and a shockwave with a moment of slow motion when a
  boss goes down.
- A wave progress bar along the top, marked when the wave ends with a boss.

## 0.3.0 - 2026-12-23

First version in the repository: a browser lane-defence shooter prototype.

- Steer a squad up a desert road while it fires on its own at a horde coming down.
- Blue gates add or multiply soldiers, red gates take them away; shooting a red gate
  shrinks it until it turns into +1 (a ÷2 gate first becomes −1).
- Wooden crates give the next weapon (Pistol, Rifle, Shotgun, Minigun, Laser), each
  about 1.6 times stronger than the last; after the Laser they give +15% damage.
  Aid crates send reinforcements.
- Obstacles (spike strips, sweeping saws, pits) take every soldier in their path.
- Four bosses (Hulk, Broodmother, Spitter, Charger) close every fifth wave, with young
  versions in between; they return bigger and tougher each lap.
- The game page is one fixed screen; how to play is on its own page, and a run left
  for it waits paused.
