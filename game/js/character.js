// Rearguard — the player character: a humanoid built from Three.js primitives.
// Procedural walk/run/idle/jump animation, no external models or assets.
// The character faces local +Z. The camera sits behind at -Z.
(function () {
  function lambert(color) { return new THREE.MeshLambertMaterial({ color: color }); }

  function limb(w, h, d, color, px, py, pz) {
    var pivot = new THREE.Group();
    pivot.position.set(px, py, pz);
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(0, -h / 2, 0);
    pivot.add(m);
    return { pivot: pivot, mesh: m };
  }

  function create(scene) {
    var group = new THREE.Group();
    var skin = 0xd9a066, jacket = 0x2e6f6a, pants = 0x3a3f4a, boots = 0x2a2118, capC = 0xc96f2e;

    // Legs — pivots at the hips (y 0.92)
    var legL = limb(0.2, 0.85, 0.22, pants, -0.14, 0.92, 0);
    var legR = limb(0.2, 0.85, 0.22, pants, 0.14, 0.92, 0);
    var bootL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.34), lambert(boots));
    bootL.position.set(0, -0.86, 0.05); legL.pivot.add(bootL);
    var bootR = bootL.clone(); legR.pivot.add(bootR);
    group.add(legL.pivot); group.add(legR.pivot);

    // Torso
    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.34), lambert(jacket));
    torso.position.set(0, 1.28, 0);
    group.add(torso);
    var belt = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.36), lambert(0x22242a));
    belt.position.set(0, 0.96, 0);
    group.add(belt);
    var vest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.38), lambert(0x24403d));
    vest.position.set(0, 1.32, 0);
    group.add(vest);

    // Head + cap
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), lambert(skin));
    head.position.set(0, 1.74, 0);
    group.add(head);
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.09, 12), lambert(capC));
    cap.position.set(0, 1.88, 0);
    group.add(cap);
    var brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.18), lambert(capC));
    brim.position.set(0, 1.85, 0.22);
    group.add(brim);

    // Arms — pivots at the shoulders (y 1.52)
    var armL = limb(0.16, 0.62, 0.18, jacket, -0.38, 1.52, 0);
    var armR = limb(0.16, 0.62, 0.18, jacket, 0.38, 1.52, 0);
    group.add(armL.pivot); group.add(armR.pivot);

    // Gun held in the right hand, pointing local +Z (character forward)
    var gun = new THREE.Group();
    var gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.5), lambert(0x23262c));
    gun.add(gunBody);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), lambert(0x3a3e45));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, 0.38);
    gun.add(barrel);
    var sight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.1), lambert(0x111214));
    sight.position.set(0, 0.1, 0.1);
    gun.add(sight);
    var muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.02, 0.56);
    gun.add(muzzle);
    // muzzle flash quad (hidden unless firing)
    var flash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    flash.position.set(0, 0.02, 0.62);
    gun.add(flash);
    gun.position.set(0, -0.64, 0.12);
    // Barrel along the gun's local +Z; rotate it so +Z points down the arm
    // (arm -Y). When the arm raises to aim, the barrel points forward.
    gun.rotation.x = Math.PI / 2;
    armR.pivot.add(gun);

    scene.add(group);

    var phase = 0;
    var flashTimer = 0;
    var tmpV = new THREE.Vector3();

    function setAimPose(aiming) {
      if (aiming) {
        // right arm raised forward, gun level; left arm braced across the chest
        armR.pivot.rotation.set(-1.45, 0, 0);
        armL.pivot.rotation.set(-0.9, 0, 0.55);
      } else {
        armR.pivot.rotation.set(0, 0, 0);
        armL.pivot.rotation.set(0, 0, 0);
      }
    }

    return {
      group: group,
      setYaw: function (yaw) { group.rotation.y = yaw; },
      getYaw: function () { return group.rotation.y; },
      flashMuzzle: function () { flash.material.opacity = 0.95; flashTimer = 0.06; },
      muzzleWorld: function () { muzzle.getWorldPosition(tmpV); return tmpV.clone(); },
      headWorld: function () {
        tmpV.set(0, 1.62, 0);
        return group.localToWorld(tmpV.clone());
      },
      update: function (dt, moveSpeed, aiming, grounded) {
        phase += dt * (2.2 + moveSpeed * 1.55);
        var swing = Math.min(0.85, moveSpeed * 0.14);
        if (!grounded) {
          // tucked legs mid-jump, arms slightly out
          legL.pivot.rotation.x = -0.55; legR.pivot.rotation.x = 0.45;
          if (!aiming) { armL.pivot.rotation.x = -0.5; armR.pivot.rotation.x = -0.5; }
        } else if (moveSpeed > 0.4) {
          var s = Math.sin(phase);
          legL.pivot.rotation.x = s * swing;
          legR.pivot.rotation.x = -s * swing;
          if (!aiming) {
            armL.pivot.rotation.x = -s * swing * 0.8;
            armR.pivot.rotation.x = s * swing * 0.8;
          }
          // slight forward lean while running
          torso.rotation.x = Math.min(0.14, moveSpeed * 0.014);
        } else {
          // idle: legs straight, gentle breathing
          legL.pivot.rotation.x = 0; legR.pivot.rotation.x = 0;
          torso.rotation.x = 0;
          var b = Math.sin(performance.now() * 0.002) * 0.012;
          torso.position.y = 1.28 + b;
          if (!aiming) { armL.pivot.rotation.x = 0; armR.pivot.rotation.x = 0; }
        }
        if (aiming) setAimPose(true); else if (!grounded || moveSpeed <= 0.4) setAimPose(false);
        if (flashTimer > 0) {
          flashTimer -= dt;
          if (flashTimer <= 0) flash.material.opacity = 0;
          else flash.rotation.z = Math.random() * Math.PI;
        }
      }
    };
  }

  window.RGCharacter = { create: create };
})();
