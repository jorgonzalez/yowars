# yowars

A browser lane-defence shooter prototype. You steer a squad of soldiers left and right
along a road while a horde walks down at you. The squad fires on its own.

- **Gates** come in pairs across the road. Blue ones add or multiply soldiers, red ones
  take them away. Shooting a red gate shrinks its penalty until it flips to +1
  (a ÷2 gate first becomes −1).
- **Crates** have a number to shoot down. Wooden crates give the next weapon
  (Pistol → Rifle → Shotgun → Minigun → Laser, each about 1.6× the last), then +15%
  damage upgrades; aid crates send reinforcements.
- **Obstacles** (spike strips, sweeping saw blades, pits) take every soldier standing in
  their path, so steer around them.
- **Waves** get tougher each time. Brutes take more soldiers. Bosses halt the march:
  a young boss closes waves 3, 8, 13, …, and a big one closes every fifth wave and wipes
  the squad if it reaches you. There are four: Hulk, Broodmother (hatches grunts),
  Spitter (lobs goo you can shoot down) and Charger (lunges down a lane it marks red).
  After the fourth they come back bigger and tougher, with brute escorts.

- **Three Lanes mode** (picked on the start screen) splits the road in three: an
  armory on the left, where standing on a pad charges the next weapon (longer for better
  ones), the horde, its obstacles and bosses in the centre, and a stream of +1 recruits on
  the right. Zombies that get past the squad's line break through and take soldiers
  wherever the squad is.

**Play it in your browser: <https://jorgonzalez.github.io/yowars/>**

Plain HTML, CSS and JavaScript modules with no build step and no dependencies.
Licensed under the GNU GPL v3 (see `LICENSE`).

## Install

To just play, open <https://jorgonzalez.github.io/yowars/>; nothing to install.
GitHub Pages serves the `main` branch as it is (`.nojekyll` turns off Jekyll).

To run your own copy: requirements: a modern browser. Python 3 (or any static file server) to serve the files
locally, because browsers block JavaScript modules opened straight from `file://`.

1. Get the code: `git clone https://github.com/jorgonzalez/yowars.git && cd yowars`.
2. Serve it: `python3 -m http.server 8000` (or `npm start`, which runs the same command).
3. Open <http://localhost:8000> and press **Play**.

Controls: drag a finger anywhere on the road or move the mouse to steer; arrow keys or A/D on a keyboard;
P or Escape to pause.
V, or the View button on the start and pause screens, switches between the view from above
(the default) and the view from behind the squad.

## Development

- `logic.js`: pure game rules (weapons, enemies, bosses, obstacles, gate maths, wave plans), no DOM.
- `game.js`: canvas rendering (all art is drawn in code), input and the game loop.
- `sound.js`: sound effects and music, all synthesised with WebAudio (no sound files).
- `index.html`, `style.css`: the game page, one fixed screen.
- `help.html`: how to play, linked from the top bar.
- `CHANGELOG.md`: what changed in each version.
- `tests/logic.test.js`: unit tests for `logic.js`.

Run the tests (Node 20 or newer, no install needed):

```sh
npm test
```
