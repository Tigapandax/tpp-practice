// Rearguard — the player character: a humanoid built from Three.js
// primitives. ONE pose source per joint per frame (raea characters):
// draw(state) computes every joint rotation from the state machine leaf,
// frames-in-state, walk phase and aim flag — never mixing sources, never
// reading wall-clock time. Squash on land, gun barrel aligned to the view
// direction (verified in the aim screenshot). The character faces +Z;
// the camera sits behind at -Z.
(function () {
  // Toon look: shared MeshToonMaterial per colour (RGToon.toon caches).
  function lambert(color) { return window.RGToon.toon(color); }
  function ink(mesh, t) { return window.RGToon.ink(mesh, t); }

  function limb(w, h, d, color, px, py, pz) {
    var pivot = new THREE.Group();
    pivot.position.set(px, py, pz);
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(0, -h / 2, 0);
    pivot.add(m);
    ink(m, 0.09); // thin limb: relative scale gives ~0.01 m per side
    return { pivot: pivot, mesh: m };
  }

  function create(scene) {
    var group = new THREE.Group();
    var skin = 0xd9a066, jacket = 0x3a4a7a, pants = 0x4a4a55, boots = 0x2a2a2a, capC = 0xb23a2e;

    var legL = limb(0.2, 0.85, 0.22, pants, -0.14, 0.92, 0);
    var legR = limb(0.2, 0.85, 0.22, pants, 0.14, 0.92, 0);
    var bootL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.34), lambert(boots));
    bootL.position.set(0, -0.86, 0.05); legL.pivot.add(bootL);
    ink(bootL, 0.15);
    var bootR = bootL.clone(); legR.pivot.add(bootR);
    ink(bootR, 0.15);
    group.add(legL.pivot); group.add(legR.pivot);

    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.34), lambert(jacket));
    torso.position.set(0, 1.28, 0);
    group.add(torso); ink(torso, 0.045);
    var belt = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.36), lambert(0x1c1c1c));
    belt.position.set(0, 0.96, 0);
    group.add(belt); ink(belt, 0.05);
    var vest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.38), lambert(0x2e3a5c));
    vest.position.set(0, 1.32, 0);
    group.add(vest); ink(vest, 0.05);

    var head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), lambert(skin));
    head.position.set(0, 1.74, 0);
    group.add(head); ink(head, 0.07);
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.09, 12), lambert(capC));
    cap.position.set(0, 1.88, 0);
    group.add(cap); ink(cap, 0.07);
    var brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.18), lambert(capC));
    brim.position.set(0, 1.85, 0.22);
    group.add(brim); ink(brim, 0.09);

    var armL = limb(0.16, 0.62, 0.18, jacket, -0.38, 1.52, 0);
    var armR = limb(0.16, 0.62, 0.18, jacket, 0.38, 1.52, 0);
    group.add(armL.pivot); group.add(armR.pivot);

    // Gun held in the right hand, barrel along local +Z (character forward).
    // The gun group is rotated +90° about X so its +Z runs down the arm
    // (-Y); when the arm raises to aim, the barrel points forward.
    var gun = new THREE.Group();
    var gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.5), lambert(0x2a2a2a));
    gun.add(gunBody); ink(gunBody, 0.3);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), lambert(0x3a3a3a));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, 0.38);
    gun.add(barrel); ink(barrel, 0.4);
    var sight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.1), lambert(0x1c1c1c));
    sight.position.set(0, 0.1, 0.1);
    gun.add(sight); ink(sight, 0.5);
    var muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.02, 0.56);
    gun.add(muzzle);
    var flash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.34),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    flash.position.set(0, 0.02, 0.62);
    gun.add(flash);
    gun.position.set(0, -0.64, 0.12);
    gun.rotation.x = Math.PI / 2;
    armR.pivot.add(gun);

    scene.add(group);

    var flashF = 0;
    var tmpV = new THREE.Vector3();

    // Single pose function: every joint is written from state each frame.
    function draw(p) {
      var leaf = p.sm.state, inState = p.sm.frames;
      var swing = Math.min(0.85, p.moveSpeed * 0.14);
      var s = Math.sin(p.phase);
      var legLx = 0, legRx = 0, armLx = 0, armRx = 0, armLz = 0, torsoX = 0, torsoY = 1.28;
      var squash = 1;

      if (leaf === 'air') {
        legLx = -0.55; legRx = 0.45;
        armLx = -0.5; armRx = -0.5;
      } else if (leaf === 'land') {
        // squash on land, easing out over the 12-frame land state
        var k = 1 - inState / 12;
        squash = 1 - 0.3 * k;
        legLx = -0.25 * k; legRx = 0.25 * k;
      } else if (leaf === 'hurt') {
        // flinch: lean back, arms up (frames-in-state drives the ease)
        var hk = inState < 6 ? inState / 6 : 1 - (inState - 6) / 14;
        torsoX = -0.18 * hk;
        armLx = -0.9 * hk; armRx = -0.9 * hk;
      } else if (p.moveSpeed > 0.4) {
        legLx = s * swing; legRx = -s * swing;
        armLx = -s * swing * 0.8; armRx = s * swing * 0.8;
        torsoX = Math.min(0.14, p.moveSpeed * 0.014);
        // body bob from the walk phase (not wall-clock time)
        torsoY = 1.28 + Math.abs(Math.cos(p.phase)) * 0.03;
      } else {
        // idle: gentle breathing from the walk phase (phase advances slowly
        // even at rest because the step keeps it moving at 2.2 rad/s)
        torsoY = 1.28 + Math.sin(p.phase * 0.45) * 0.012;
      }

      if (p.aiming) {
        // aim pose overrides the arms only — legs keep their gait
        armRx = -1.45; armLx = -0.9; armLz = 0.55;
      }

      legL.pivot.rotation.x = legLx;
      legR.pivot.rotation.x = legRx;
      armL.pivot.rotation.set(armLx, 0, armLz);
      armR.pivot.rotation.set(armRx, 0, 0);
      torso.rotation.x = torsoX;
      torso.position.y = torsoY;
      group.scale.set(1 + (1 - squash) * 0.12, squash, 1 + (1 - squash) * 0.12);
      group.position.set(p.x, p.y, p.z);
      group.rotation.y = p.yaw;

      if (flashF > 0) {
        flashF -= 1;
        if (flashF <= 0) flash.material.opacity = 0;
        else flash.rotation.z = p.phase * 2.1; // deterministic, from state
      }
    }

    return {
      group: group,
      draw: draw,
      flashMuzzle: function () { flash.material.opacity = 0.95; flashF = 4; },
      muzzleWorld: function () { muzzle.getWorldPosition(tmpV); return tmpV.clone(); },
      headWorld: function () {
        tmpV.set(0, 1.62, 0);
        return group.localToWorld(tmpV.clone());
      }
    };
  }

  window.RGCharacter = { create: create };
})();
