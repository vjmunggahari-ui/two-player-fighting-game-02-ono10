# EMBER FIST — Ashes of the Twin Dojos

![bounty](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)
![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/vjmunggahari-ui/two-player-fighting-game-02-ono10/rank.svg)
![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/vjmunggahari-ui/two-player-fighting-game-02-ono10/reward.svg)

A complete two-player fighting game on one keyboard, set on a floating
temple bridge at dusk. **KAIRO**, the crimson flame striker, faces **SENKA**,
the teal storm grappler. Best of 3 rounds, 99 seconds a round.

## Play

Open `game/index.html` in a browser, or run `node main.ts` to build the
dossier into `output/`.

- **P1 — KAIRO:** A/D move · W jump · F jab · G sweep · R launcher · T fireball
- **P2 — SENKA:** ←/→ move · ↑ jump · K jab · L sweep · I launcher · O fireball
- Hold away from your rival to block (chip 1). M mute, Esc pause, R rematch.
- Press **2** on the title screen for two players; Enter fights the CPU.

## The fight

- **Jab** — fast, safe, builds meter. **Sweep** — slow, unblockable, knocks
  down. **Launcher** — sends the rival airborne; follow with a jab juggle.
  **Fireball** — costs 25 meter, clashes with the rival's fireball.
- **Meter** fills on every hit taken and dealt. At 100 you ignite **Ember
  Mode** for 8 seconds: +50% damage, free fireballs, a flame aura.
- Hit-stop, trauma-squared screen shake, impact bursts, floating damage
  numbers, KO slow-mo, and synthesized WebAudio (no audio files).

## Under the hood

Pure seeded combat in `game/js/engine.js` (60 Hz fixed timestep, 8-frame
input buffer, no `Math.random` anywhere — the same match replays exactly).
Fighters are fully-drawn vector characters with parametric poses
(`fighters.js`); the dusk temple is seeded generative art (`stage.js`,
`traits.js`); effects and the HUD live in `fx.js` and `render.js`.

Screenshots are scripted real matches: `?shot=clash`, `?shot=ember`,
`?shot=ko`, `?shot=sweep` — each plays a fixed-seed match until the moment
happens, then freezes it.
