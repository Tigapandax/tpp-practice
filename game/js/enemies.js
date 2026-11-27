// Rearguard — enemies, DRAW layer only.
// All behaviour lives in RGState.step (drone chase/explode and target
// rising/up/falling machines). This file maps state entities to meshes by
// STABLE ID (a Map keyed by id — never draw from a shrinking array by
// index, so a removed drone never hands its motion to the next one).
// Draw-time variation is seeded from the entity id; nothing here calls
// Math.random().
(function () {
  var GEO = {};
  function geo(name, make) {
    if (!GEO[name]) GEO[name] = make();
    return GEO[name];
  }
  var matCache = {};
  function lambert(color) {
    if (!matCache[color]) matCache[color] = new THREE.MeshLambertMaterial({ color: color });
    return matCache[color];
  }

  function create(scene) {
    var droneMeshes = new Map(); // id -> Group
    var targetMeshes = new Map(); // id -> Group

    function makeDrone(d) {
      var g = new THREE.Group();
      g.name = 'drone-' + d.id;
      var bodyMat = new THREE.MeshLambertMaterial({ color: 0x8b5cf6 });
      var body = new THREE.Mesh(geo('ico', function () { return new THREE.IcosahedronGeometry(0.55, 0); }), bodyMat);
      g.add(body);
      var eye = new THREE.Mesh(
        geo('eye', function () { return new THREE.SphereGeometry(0.2, 10, 8); }),
        new THREE.MeshBasicMaterial({ color: 0xff3b3b })
      );
      eye.position.set(0, 0, 0.5);
      g.add(eye);
      var ring = new THREE.Mesh(
        geo('ring', function () { return new THREE.TorusGeometry(0.62, 0.05, 8, 20); }),
        lambert(0x4c1d95)
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      g.userData.bodyMat = bodyMat;
      scene.add(g);
      return g;
    }

    function makeTarget(t) {
      var g = new THREE.Group();
      g.name = 'target-' + t.id;
      var board = new THREE.Mesh(geo('board', function () { return new THREE.BoxGeometry(1.15, 1.15, 0.08); }), lambert(0xf5f0e6));
      board.position.y = 0.6;
      g.add(board);
      var ring = new THREE.Mesh(
        geo('tring', function () { return new THREE.TorusGeometry(0.34, 0.07, 8, 24); }),
        new THREE.MeshBasicMaterial({ color: 0xe23b3b })
      );
      ring.position.set(0, 0.6, 0.06);
      g.add(ring);
      var dot = new THREE.Mesh(
        geo('dot', function () { return new THREE.CircleGeometry(0.12, 16); }),
        new THREE.MeshBasicMaterial({ color: 0xe23b3b })
      );
      dot.position.set(0, 0.6, 0.06);
      g.add(dot);
      scene.add(g);
      return g;
    }

    function sync(state) {
      var seenD = new Set(), seenT = new Set();
      state.drones.forEach(function (d) {
        seenD.add(d.id);
        var g = droneMeshes.get(d.id);
        if (!g) { g = makeDrone(d); droneMeshes.set(d.id, g); }
        g.position.set(d.x, d.y, d.z);
        g.rotation.y = d.rot;
        // hit flash: shrink-pulse from state; explode: swell + redden
        var sc = 1;
        if (d.hitFlashF > 0) sc = 0.85;
        if (d.sm.state === 'explode') {
          sc = 1 + d.sm.frames * 0.06;
          g.userData.bodyMat.color.setHex(0xff5d5d);
        }
        g.scale.setScalar(sc);
      });
      droneMeshes.forEach(function (g, id) {
        if (!seenD.has(id)) { scene.remove(g); droneMeshes.delete(id); }
      });

      state.targets.forEach(function (t) {
        seenT.add(t.id);
        var g = targetMeshes.get(t.id);
        if (!g) { g = makeTarget(t); targetMeshes.set(t.id, g); }
        g.position.set(t.x, t.yOff, t.z);
        // ring spin seeded from the id + the state's frame (deterministic)
        var seed = window.RGState.idSeed(t.id);
        g.rotation.y = seed * Math.PI * 2 + state.frame * 0.004;
      });
      targetMeshes.forEach(function (g, id) {
        if (!seenT.has(id)) { scene.remove(g); targetMeshes.delete(id); }
      });
    }

    return {
      sync: sync,
      // staging helper: the step owns spawns; stage.js injects via state
      droneCount: function () { return droneMeshes.size; },
      targetCount: function () { return targetMeshes.size; }
    };
  }

  window.RGEnemies = { create: create };
})();
