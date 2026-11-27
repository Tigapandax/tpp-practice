# Rearguard — Third-Person Yard Defense

A browser third-person shooter built with Three.js. You are the rearguard of a fenced yard overrun by rusher drones and pop-up targets — hold the line through 5 waves.

The camera sits over your shoulder: you always see your character, the mouse orbits the camera around them, and the camera pulls in instead of clipping through walls and crates.

> **Rebuilt 28 Nov 2026 on the raea-3d + threejs skills** (commit: see git log).
> The game is the same; the architecture is new — a pure state fold
> (`js/state.js`: `step(state, input) -> newState`, plain numbers, no meshes,
> no `Math.random`, delays in frames), one state machine per entity
> (player idle/run/air/land/hurt, drone chase/explode, target
> rising/up/falling, game menu/playing/paused/won/over), collisions and the
> hitscan as arithmetic in the step, camera pose computed in the step,
> `InstancedMesh` for grass/rocks/fence posts/stands/dirt/path, one shared
> material per colour, one shadowed directional light (2048 map, tight
> frustum), sound on transitions only. Same features, same ornaments,
> same controls. The old build (27 Nov, commits `8ae3773` + `bf3d649`) is
> still in git history.

## Play it

```bash
cd game && python3 -m http.server 8123
# open http://127.0.0.1:8123/index.html in desktop Chrome, then click to play
```

No build step, no network at runtime. Three.js r149 is vendored locally under `game/vendor/`.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move (relative to the camera) |
| Mouse | Orbit the camera (Pointer Lock) |
| Click | Shoot (hitscan) |
| Right mouse (hold) | Aim — tighter camera, zoomed FOV |
| R | Reload (12-round mag) |
| Shift | Sprint |
| Space | Jump |
| Scroll wheel | Zoom the camera in / out |
| Esc | Pause |

## The game

- **5 waves** in a fenced 70×70 m yard. Each wave mixes pop-up target boards (+100 when shot) and rusher drones that float in from the gates and beeline for you — 2 hits to kill (+25 first hit, +150 kill), and they explode on contact for 12 damage.
- **Clear a wave to advance.** Clear wave 5 to win. Health 0 means the yard is overrun.
- **HUD:** score, wave, timer, health bar, ammo, crosshair, hitmarker, damage vignette, wave banners.
- **Character:** a humanoid built from Three.js primitives with procedural walk/run/idle/jump animation — no external models or assets.
- **Camera:** over-shoulder follow with raycast collision — it pulls in when a crate or wall would block the view, and never clips through the world.
- **Environment:** a dressed yard — barrel clusters, stacked crates, sandbag lines, trees and bushes, lamp posts, fence banners, a watchtower and a shed, dirt patches, a worn path, grass tufts, rocks, clouds and a dusk sun. All solid props are collidable for the player and the camera; sightlines and movement lanes stay open.
- **Audio:** synthesised WebAudio sound effects (shots, hits, explosions, waves). No audio files.
- **Screenshots:** `game/screenshots/` holds 4 real renders (title, gameplay, over-shoulder aim, win screen), staged deterministically with `?shot=start|play|aim|end`.

## Structure

```
game/
  index.html          game shell, HUD and screens
  vendor/three.min.js Three.js r149, official release build (vendored)
  js/
    state.js          PURE game state: step(state, input), state machines,
                      seeded RNG, arithmetic collisions + hitscan, camera
                      pose, yard layout data. Runs in Node too (sim).
    main.js           renderer, input, fixed 60 steps/s loop, draw from state
    world.js          yard, fence, crates, target stands, collision
    character.js      primitive humanoid + procedural animation (pose from state)
    camera.js         over-shoulder follow (pose copied from state)
    enemies.js        drone/target mesh pool, keyed by stable entity id
    hud.js            DOM HUD, banners, hitmarker, vignette
    audio.js          synthesised WebAudio SFX (frame-scheduled, no timers)
    stage.js          deterministic ?shot= staging for screenshots
  screenshots/        4 real renders of the game
tools/
  auto-player.js      Node simulation: closed-loop aimer bot + idle bot
                      (node tools/auto-player.js)
```

## Toon demo — `game-toon/`

A visual-only variant of the same game, built 28 Nov 2026 to see the
line-art-animation style on the 3D game. Gameplay code is untouched
(`state.js`, `stage.js`, `camera.js`, `audio.js`, `hud.js` are byte-identical
to `game/`); only the look changed. Play it on port 8124:

```bash
cd game-toon && python3 -m http.server 8124
# open http://127.0.0.1:8124/index.html in desktop Chrome
```

What changed (`js/toon.js` + re-skinned `world.js` / `character.js` /
`enemies.js` / `main.js` / `index.html`):

- **Toon shading:** every lit surface is a `MeshToonMaterial` with a 3-step
  gradient map (90 / 165 / 255, NearestFilter) — flat colour bands, no
  smooth shading. `NoToneMapping` (the rebuild's ACES 0.65 washed the
  scene out; first toon pass blew the ground to white because hemi 1.0 +
  sun 1.25 ≈ 2× light — now hemi 0.45 + sun 0.7 ≈ 1.0 total).
- **Ink outlines:** inverted-hull (BackSide ink mesh) — relative scale on
  character/drone/target parts, fixed 0.05 m pad on world props so the pen
  weight (~0.025 m per side, ≈1.4% of the 1.9 m character) stays constant
  whatever the prop size. Applied by a post-pass over `obstacleMeshes`
  (closed solids only; planes, circles, torus and unlit glow skipped).
- **Palette** (line-art-animation `style.md`): ink `#1c1c1c`, paper
  `#fdfcf8`, warm paper sky `#f3ead6`, two flat muted accents used
  sparingly — muted red `#b23a2e` (cap, banners, targets, wave text) and
  indigo `#3a4a7a` (jacket, drones). HUD restyled to paper panels with ink
  borders; screens are clean paper cards (0.9 opacity).
- **Honest limits:** hull outlines vary a little with part size and can
  pinch on sharp box corners — visible on some crate edges if you look for
  it. The toon bands are soft (the yard is evenly lit, so most faces sit
  in the top band). The toon *engine* (raea) is not involved — this is the
  line-art look translated to vanilla Three.js r149.

## Honest limits

- Live play with a real mouse (Pointer Lock) has not been playtested — headless browsers can't lock the pointer. Mouse-look, shooting and wave flow are verified by code, the auto-player simulation and the same render path the screenshots use.
- Wave balance was checked by simulation, not by a human: a closed-loop aimer bot wins all 5 waves in ~70 s (hp 88, score 6175, 51% accuracy, 136 shots / 69 hits) and an idle bot that never fires loses on wave 3 in ~48 s. So the game is winnable AND losable, but human balance (drone speed/damage, wave sizes) is still untested — expect a tuning pass after a human plays a full round.
- r149 note, found by testing: with `outputEncoding = sRGBEncoding` + ACES tone mapping the scene blew out to near-white at exposure 1.0; the build ships at exposure 0.65, which restores the dusk look. Don't raise it without re-checking a screenshot.

## License

MIT — see [LICENSE](LICENSE).
