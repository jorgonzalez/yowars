# Changelog

Versions are `major.minor.patch`, set in `package.json` (`version`) and shown at the
foot of the help page (`help.html`). Each change adds an entry under `## Unreleased`;
a release turns it into a numbered, dated section.

## 0.3.0 - 2026-12-23

First version in the repository: a browser lane-defence shooter prototype.

- Steer a squad up a desert road while it fires on its own at a horde coming down.
- Blue gates add or multiply soldiers, red gates take them away; shooting a red gate
  shrinks it until it turns into +1 (a ÷2 gate first becomes −1).
- Wooden crates give the next weapon (Pistol, Rifle, Shotgun, Minigun, Laser), each
  about 1.6 times stronger than the last; after the Laser they give +20% damage.
  Aid crates send reinforcements.
- Obstacles (spike strips, sweeping saws, pits) take every soldier in their path.
- Four bosses (Hulk, Broodmother, Spitter, Charger) close every fifth wave, with young
  versions in between; they return bigger and tougher each lap.
- The game page is one fixed screen; how to play is on its own page, and a run left
  for it waits paused.
