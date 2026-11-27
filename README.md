# Rearguard — Third-Person Yard Defense

A browser third-person shooter built with Three.js. You are the rearguard of a fenced yard overrun by rusher drones and pop-up targets — hold the line through 5 waves.

The camera sits over your shoulder: you always see your character, the mouse orbits the camera around them, and the camera pulls in instead of clipping through walls and crates.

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
    main.js           game loop, input, movement, shooting, waves
    world.js          yard, fence, crates, target stands, collision
    character.js      primitive humanoid + procedural animation
    camera.js         over-shoulder follow + collision
    enemies.js        rusher drones, pop-up targets, wave director
    hud.js            DOM HUD, banners, hitmarker, vignette
    audio.js          synthesised WebAudio SFX
    stage.js          deterministic ?shot= staging for screenshots
  screenshots/        4 real renders of the game
```

## Honest limits

- Live play with a real mouse (Pointer Lock) has not been playtested — headless browsers can't lock the pointer. Mouse-look, shooting and wave flow are verified by code and the same render path the screenshots use.
- Wave balance (drone speed/damage, wave sizes) is untested in live play — no auto-player simulation was built for this one. Expect a tuning pass after a human plays a full round.

## License

MIT — see [LICENSE](LICENSE).
