// Rearguard — enemies: rusher drones that hunt the player and pop-up target
// boards worth points. Wave director staggers spawns so fights stay readable.
(function () {
  var WAVES = [
    { targets: 5, drones: 2 },
    { targets: 6, drones: 4 },
    { targets: 7, drones: 6 },
    { targets: 8, drones: 8 },
    { targets: 9, drones: 10 }
  ];

  function lambert(color) { return new THREE.MeshLambertMaterial({ color: color }); }

  function create(scene) {
    var drones = [];
    var targets = [];
    var queue = []; // pending spawns: {kind, at}
    var spawnTimer = 0;
    var waveActive = false;
    var tmpV = new THREE.Vector3();

    function spawnDrone() {
      // spawn at a random fence gate, away from the player is handled by main
      var ang = Math.random() * Math.PI * 2;
      var r = 30;
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), lambert(0x8b5cf6));
      g.add(body);
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
      eye.position.set(0, 0, 0.5);
      g.add(eye);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 20), lambert(0x4c1d95));
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      g.position.set(Math.cos(ang) * r, 1.7, Math.sin(ang) * r);
      g.userData = { kind: 'drone', hp: 2, speed: 3.4 + Math.random() * 1.2, bob: Math.random() * 6 };
      body.userData = { kind: 'drone', ref: g };
      eye.userData = { kind: 'drone', ref: g };
      scene.add(g);
      drones.push(g);
      return g;
    }

    function spawnTarget(stand) {
      var g = new THREE.Group();
      var board = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 0.08), lambert(0xf5f0e6));
      board.position.y = 0.6;
      g.add(board);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 8, 24), new THREE.MeshBasicMaterial({ color: 0xe23b3b }));
      ring.position.set(0, 0.6, 0.06);
      g.add(ring);
      var dot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: 0xe23b3b }));
      dot.position.set(0, 0.6, 0.06);
      g.add(dot);
      board.userData = { kind: 'target', ref: g };
      ring.userData = { kind: 'target', ref: g };
      dot.userData = { kind: 'target', ref: g };
      g.position.set(stand.x, 0, stand.z);
      g.userData = { kind: 'target', life: 4.5, up: 0 };
      scene.add(g);
      targets.push(g);
      window.RGSound.targetPop();
      return g;
    }

    function removeDrone(g) {
      scene.remove(g);
      drones.splice(drones.indexOf(g), 1);
    }
    function removeTarget(g) {
      scene.remove(g);
      targets.splice(targets.indexOf(g), 1);
    }

    return {
      waves: WAVES,
      // Staging helper (?shot= screenshots): spawn a drone immediately at a
      // fixed spot, pinned in place — deterministic, no spawn-queue timing.
      spawnDroneAt: function (x, z, y) {
        var g = spawnDrone();
        g.position.set(x, y || 1.7, z);
        g.userData.speed = 0;
        return g;
      },
      startWave: function (n, playerPos) {
        var w = WAVES[Math.min(n - 1, WAVES.length - 1)];
        queue = [];
        var stands = window.RGWorld.standPositions.slice();
        // shuffle stands
        for (var i = stands.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = stands[i]; stands[i] = stands[j]; stands[j] = t;
        }
        for (var k = 0; k < w.targets; k++) queue.push({ kind: 'target', stand: stands[k % stands.length] });
        for (var d = 0; d < w.drones; d++) queue.push({ kind: 'drone' });
        // interleave so targets and drones arrive mixed
        queue.sort(function () { return Math.random() - 0.5; });
        spawnTimer = 0.4;
        waveActive = true;
      },
      update: function (dt, playerPos, onPlayerHit) {
        // staggered spawns
        if (waveActive && queue.length > 0) {
          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            var next = queue.shift();
            if (next.kind === 'drone') spawnDrone();
            else spawnTarget(next.stand);
            spawnTimer = 0.7;
          }
        }
        // drones hunt the player
        for (var i = drones.length - 1; i >= 0; i--) {
          var g = drones[i];
          tmpV.set(playerPos.x - g.position.x, 0, playerPos.z - g.position.z);
          var dist = tmpV.length();
          if (dist < 1.4) {
            onPlayerHit(12, g.position);
            window.RGSound.explode();
            removeDrone(g);
            continue;
          }
          tmpV.normalize();
          g.position.x += tmpV.x * g.userData.speed * dt;
          g.position.z += tmpV.z * g.userData.speed * dt;
          g.userData.bob += dt * 3;
          g.position.y = 1.7 + Math.sin(g.userData.bob) * 0.25;
          g.rotation.y += dt * 2.2;
        }
        // targets rise, live a few seconds, then drop
        for (var t = targets.length - 1; t >= 0; t--) {
          var tg = targets[t];
          tg.userData.life -= dt;
          if (tg.userData.life < 0.6) tg.position.y = -Math.min(1.1, (0.6 - tg.userData.life) * 2.2);
          else if (tg.userData.up < 1) { tg.userData.up = Math.min(1, tg.userData.up + dt * 2.5); tg.position.y = (tg.userData.up - 1) * 0; }
          if (tg.userData.life <= 0) removeTarget(tg);
        }
      },
      shootables: function () {
        var list = [];
        drones.forEach(function (g) { g.children.forEach(function (c) { if (c.userData.kind) list.push(c); }); });
        targets.forEach(function (g) { g.children.forEach(function (c) { if (c.userData.kind) list.push(c); }); });
        return list;
      },
      hitDrone: function (g) {
        g.userData.hp -= 1;
        // flash: shrink-pulse the body so the hit reads
        g.scale.setScalar(0.85);
        setTimeout(function () { g.scale.setScalar(1); }, 70);
        if (g.userData.hp <= 0) {
          window.RGSound.droneDie();
          removeDrone(g);
          return 150; // kill score
        }
        return 25; // first-hit score
      },
      hitTarget: function (g) {
        window.RGSound.droneDie();
        removeTarget(g);
        return 100;
      },
      aliveCount: function () { return drones.length + targets.length + queue.length; },
      waveDone: function () { return waveActive && queue.length === 0 && drones.length === 0 && targets.length === 0; },
      clearAll: function () {
        while (drones.length) removeDrone(drones[0]);
        while (targets.length) removeTarget(targets[0]);
        queue = [];
        waveActive = false;
      }
    };
  }

  window.RGEnemies = { create: create };
})();
