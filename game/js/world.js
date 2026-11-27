// Rearguard — the yard: fenced 70x70 m arena, crates for cover, target stands.
// Everything is built from Three.js primitives. No external assets.
(function () {
  var YARD = 35; // half-size of the yard
  var colliders = [];   // {minX,maxX,minZ,maxZ} AABBs, for player + camera raycast targets
  var obstacleMeshes = [];
  var standPositions = [
    { x: -26, z: -22 }, { x: -8, z: -26 }, { x: 12, z: -24 }, { x: 26, z: -18 }, { x: 28, z: 2 },
    { x: 24, z: 22 }, { x: 6, z: 26 }, { x: -12, z: 24 }, { x: -26, z: 14 }, { x: -28, z: -6 }
  ];

  function lambert(color) { return new THREE.MeshLambertMaterial({ color: color }); }

  function box(w, h, d, color, x, y, z, parent) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function build(scene) {
    scene.background = new THREE.Color(0x1b2a4a);
    scene.fog = new THREE.Fog(0x1b2a4a, 45, 110);

    var hemi = new THREE.HemisphereLight(0xbfd4ff, 0x3a2f22, 0.95);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xffe0b3, 1.1);
    sun.position.set(30, 45, 18);
    scene.add(sun);

    // Ground — pale yard with a darker dirt ring and a centre pad
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(YARD * 2 + 40, YARD * 2 + 40), lambert(0x8a7f63));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    var pad = new THREE.Mesh(new THREE.CircleGeometry(9, 40), lambert(0x6f6a55));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.01;
    scene.add(pad);

    // Perimeter fence: low walls + posts, all collidable
    var wallMat = lambert(0x5c5344);
    var wallH = 2.6, wallT = 0.8;
    var walls = [
      { w: YARD * 2 + wallT * 2, d: wallT, x: 0, z: -YARD - wallT / 2 },
      { w: YARD * 2 + wallT * 2, d: wallT, x: 0, z: YARD + wallT / 2 },
      { w: wallT, d: YARD * 2, x: -YARD - wallT / 2, z: 0 },
      { w: wallT, d: YARD * 2, x: YARD + wallT / 2, z: 0 }
    ];
    walls.forEach(function (s) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(s.w, wallH, s.d), wallMat);
      m.position.set(s.x, wallH / 2, s.z);
      scene.add(m);
      obstacleMeshes.push(m);
      colliders.push({ minX: s.x - s.w / 2, maxX: s.x + s.w / 2, minZ: s.z - s.d / 2, maxZ: s.z + s.d / 2 });
    });
    // Fence posts (visual only)
    for (var i = -YARD; i <= YARD; i += 7) {
      box(0.5, 3.4, 0.5, 0x77694f, i, 1.7, -YARD - 0.2, scene);
      box(0.5, 3.4, 0.5, 0x77694f, i, 1.7, YARD + 0.2, scene);
      box(0.5, 3.4, 0.5, 0x77694f, -YARD - 0.2, 1.7, i, scene);
      box(0.5, 3.4, 0.5, 0x77694f, YARD + 0.2, 1.7, i, scene);
    }

    // Crates — cover + camera collision. Positions chosen so no spawn is boxed in.
    var crateDefs = [
      { x: -12, z: -10, s: 2.4, h: 2.4 }, { x: 10, z: -14, s: 2.0, h: 2.0 },
      { x: -18, z: 8, s: 2.8, h: 2.8 }, { x: 14, z: 10, s: 2.4, h: 2.4 },
      { x: -6, z: 16, s: 2.0, h: 2.0 }, { x: 20, z: -4, s: 3.0, h: 2.2 },
      { x: -24, z: -20, s: 2.2, h: 2.2 }, { x: 4, z: -24, s: 2.6, h: 2.6 },
      { x: 24, z: 20, s: 2.2, h: 2.2 }, { x: -2, z: 2, s: 1.8, h: 1.8 }
    ];
    var crateColors = [0xa08050, 0x8f7a56, 0x9c8a5e];
    crateDefs.forEach(function (c, i) {
      var m = box(c.s, c.h, c.s, crateColors[i % crateColors.length], c.x, c.h / 2, c.z, scene);
      // lid stripe so crates read as crates, not plain cubes
      box(c.s + 0.06, 0.18, c.s + 0.06, 0x6b5a3a, c.x, c.h - 0.25, c.z, scene);
      obstacleMeshes.push(m);
      colliders.push({ minX: c.x - c.s / 2, maxX: c.x + c.s / 2, minZ: c.z - c.s / 2, maxZ: c.z + c.s / 2 });
    });

    // Target stands — 10 fixed posts around the yard where boards pop up
    standPositions.forEach(function (p) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.1, 8), lambert(0x4a4438));
      post.position.set(p.x, 0.55, p.z);
      scene.add(post);
    });

    // Corner floodlight poles (visual framing)
    [[-32, -32], [32, -32], [-32, 32], [32, 32]].forEach(function (p) {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), lambert(0x3c3a35));
      pole.position.set(p[0], 3.5, p[1]);
      scene.add(pole);
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
      lamp.position.set(p[0], 7.1, p[1]);
      scene.add(lamp);
    });

    // Distant hills silhouette (outside the fence, visual only)
    for (var h = 0; h < 8; h++) {
      var ang = h / 8 * Math.PI * 2 + 0.35;
      var hill = new THREE.Mesh(new THREE.SphereGeometry(18 + (h % 3) * 6, 12, 8), lambert(0x2c3a55));
      hill.scale.y = 0.32;
      hill.position.set(Math.cos(ang) * 62, -1, Math.sin(ang) * 62);
      scene.add(hill);
    }
  }

  // Push a circle (x,z,r) out of every AABB collider. Returns corrected {x,z}.
  function resolveCircle(x, z, r) {
    for (var i = 0; i < colliders.length; i++) {
      var c = colliders[i];
      var nx = Math.max(c.minX, Math.min(x, c.maxX));
      var nz = Math.max(c.minZ, Math.min(z, c.maxZ));
      var dx = x - nx, dz = z - nz;
      var d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-6) {
          var d = Math.sqrt(d2);
          x = nx + dx / d * r;
          z = nz + dz / d * r;
        } else {
          // centre inside the box: push out along the smallest penetration axis
          var px = Math.min(x - c.minX, c.maxX - x);
          var pz = Math.min(z - c.minZ, c.maxZ - z);
          if (px < pz) x = (x - c.minX < c.maxX - x) ? c.minX - r : c.maxX + r;
          else z = (z - c.minZ < c.maxZ - z) ? c.minZ - r : c.maxZ + r;
        }
      }
    }
    // Yard bounds (inside the fence)
    x = Math.max(-YARD + 0.6, Math.min(YARD - 0.6, x));
    z = Math.max(-YARD + 0.6, Math.min(YARD - 0.6, z));
    return { x: x, z: z };
  }

  window.RGWorld = {
    YARD: YARD,
    build: build,
    colliders: colliders,
    obstacleMeshes: obstacleMeshes,
    standPositions: standPositions,
    resolveCircle: resolveCircle
  };
})();
