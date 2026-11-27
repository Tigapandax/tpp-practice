// Rearguard — deterministic ?shot= staging for headless screenshots.
// Pointer Lock cannot run headless, so each shot sets a fixed scene state
// (player pose, camera angle, enemies injected into the pure state) and
// signals window.__ready. Staging touches STATE only, never meshes.
(function () {
  function ready(delay) {
    setTimeout(function () { window.__ready = true; }, delay || 900);
  }

  function apply(shot) {
    var G = window.RGGame;
    if (shot === 'start') {
      // menu state: title screen over the yard, character idle at spawn
      G.debugSetCam(Math.PI + 0.6, 0.3, 6.5);
      ready(1000);
      return;
    }
    if (shot === 'play') {
      G.startGame();
      // let the start edge run through the step, then stage the scene
      setTimeout(function () {
        G.debugSetPlayer(0, 10);
        G.debugSetCam(Math.PI + 0.45, 0.3, 5.4);
        G.stage = { fwd: 1, strafe: 0 }; // frozen walk gait for the shot
        G.debugSpawnDrone(-8, 0, 1.7); // off the walk path, so it never explodes
        ready(2600);
      }, 400);
      return;
    }
    if (shot === 'aim') {
      G.startGame();
      setTimeout(function () {
        G.debugSetPlayer(2, 8);
        G.debugSetCam(Math.PI + 0.15, 0.22, 3.4);
        G.aiming = true;
        G.stage = { fwd: 0, strafe: 0 };
        G.debugSpawnDrone(0, -2, 1.7);
        ready(2600);
      }, 400);
      return;
    }
    if (shot === 'end') {
      G.startGame();
      setTimeout(function () {
        G.debugEnd(true);
        window.RGHud.endScreen(true, { score: 1420, waves: 5, accuracy: 68, time: 161, shots: 87, hits: 59 });
        G.debugSetCam(Math.PI + 0.95, 0.3, 6);
        ready(900);
      }, 400);
      return;
    }
    ready(500);
  }

  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  if (shot) {
    setTimeout(function () { apply(shot); }, 400);
  } else {
    window.__ready = true;
  }
})();
