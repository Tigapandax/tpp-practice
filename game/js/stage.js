// Rearguard — deterministic ?shot= staging for headless screenshots.
// Pointer Lock cannot run headless, so each shot sets a fixed scene state
// (player pose, camera angle, enemies) and signals window.__ready.
(function () {
  function ready(delay) {
    setTimeout(function () { window.__ready = true; }, delay || 900);
  }

  function placeDrone(x, z, y) {
    // startWave(1) queues spawns; poll until a drone exists, then pin it
    // in place (speed 0) so the staged frame is deterministic.
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      var found = null;
      window.RGGame.enemies.shootables().forEach(function (m) {
        if (!found && m.userData.kind === 'drone') found = m.userData.ref;
      });
      if (found || tries > 16) {
        clearInterval(iv);
        if (found) {
          found.position.set(x, y || 1.7, z);
          found.userData.speed = 0;
        }
      }
    }, 300);
  }

  function apply(shot) {
    var G = window.RGGame;
    if (shot === 'start') {
      // menu state: title screen over the yard, character idle at spawn
      G.camYaw = Math.PI + 0.6;
      ready(1000);
      return;
    }
    if (shot === 'play') {
      G.startGame();
      G.player.pos.set(0, 0, 10);
      G.camYaw = Math.PI + 0.45;
      G.camPitch = 0.3;
      G.camDist = 5.4;
      G.stage = { moveSpeed: 6 };
      // a drone mid-yard, pinned in place for a busy frame
      placeDrone(-4, 2, 1.7);
      ready(2600);
      return;
    }
    if (shot === 'aim') {
      G.startGame();
      G.player.pos.set(2, 0, 8);
      G.camYaw = Math.PI + 0.15;
      G.camPitch = 0.22;
      G.camDist = 3.4;
      G.aiming = true;
      G.stage = { moveSpeed: 0 };
      placeDrone(0, -2, 1.7);
      ready(2600);
      return;
    }
    if (shot === 'end') {
      G.startGame();
      G.state = 'over';
      G.camYaw = Math.PI + 0.95;
      G.camPitch = 0.3;
      G.camDist = 6;
      window.RGHud.showHud(false);
      window.RGHud.endScreen(true, { score: 1420, waves: 5, accuracy: 68, time: 161, shots: 87, hits: 59 });
      ready(900);
      return;
    }
    ready(500);
  }

  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  if (shot) {
    // let the first frames render, then stage
    setTimeout(function () { apply(shot); }, 400);
  } else {
    window.__ready = true;
  }
})();
