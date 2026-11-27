// Rearguard — the yard: fenced 70x70 m arena, crates for cover, target stands.
// Decoration pass: barrels, crate stacks, sandbags, trees, lamps, banners,
// watchtower, shed, ground variation, sky. Everything is built from
// Three.js primitives. No external assets.
// Solid props join colliders (player) AND obstacleMeshes (camera raycast +
// shooting), so the camera never clips through them and the player can't
// walk through them. Flat ground detail stays non-solid.
(function () {
  var YARD = 35; // half-size of the yard
  var colliders = [];   // {minX,maxX,minZ,maxZ} AABBs, for player + camera raycast targets
  var obstacleMeshes = [];
  var standPositions = [
    { x: -26, z: -22 }, { x: -8, z: -26 }, { x: 12, z: -24 }, { x: 26, z: -18 }, { x: 28, z: 2 },
    { x: 24, z: 22 }, { x: 6, z: 26 }, { x: -12, z: 24 }, { x: -26, z: 14 }, { x: -28, z: -6 }
  ];

  function lambert(color) { return new THREE.MeshLambertMaterial({ color: color }); }
  function basic(color, extra) {
    var m = new THREE.MeshBasicMaterial({ color: color });
    if (extra) for (var k in extra) m[k] = extra[k];
    m.fog = false;
    return m;
  }

  // Seeded RNG: the scatter layout is identical on every run.
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function box(w, h, d, color, x, y, z, parent) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // Solid box: mesh + camera obstacle + player AABB collider.
  function solidBox(w, h, d, color, x, z, parent) {
    var m = box(w, h, d, color, x, h / 2, z, parent);
    obstacleMeshes.push(m);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    return m;
  }

  // Solid cylinder (barrels, trunks): mesh + obstacle + AABB collider.
  function solidCyl(r, h, color, x, z, parent) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), lambert(color));
    m.position.set(x, h / 2, z);
    parent.add(m);
    obstacleMeshes.push(m);
    colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
    return m;
  }

  // Visual-only box on top of a solid prop (e.g. a second-layer crate):
  // blocks the camera + shots, but needs no extra player collider.
  function topBox(w, h, d, color, x, y, z, parent, rotY) {
    var m = box(w, h, d, color, x, y, z, parent);
    if (rotY) m.rotation.y = rotY;
    obstacleMeshes.push(m);
    return m;
  }

  // Flat ground decal (circle or plane), non-solid.
  function flat(geo, color, x, z, y, parent) {
    var m = new THREE.Mesh(geo, lambert(color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // Keep-clear circles for scatter placement: stands, spawn, staged drones,
  // plus every solid prop as it is placed.
  var keepClear = [];
  standPositions.forEach(function (p) { keepClear.push({ x: p.x, z: p.z, r: 2.2 }); });
  keepClear.push({ x: 0, z: 16, r: 3 });   // player spawn
  keepClear.push({ x: 0, z: -2, r: 2 });   // aim-shot drone
  keepClear.push({ x: -4, z: 2, r: 2 });   // play-shot drone
  function markSolid(x, z, r) { keepClear.push({ x: x, z: z, r: r }); }
  function blocked(x, z, pad) {
    for (var i = 0; i < keepClear.length; i++) {
      var c = keepClear[i];
      var dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < (c.r + pad) * (c.r + pad)) return true;
    }
    return false;
  }
  // The staged aim shot's sightline corridor: keep it free of tall clutter.
  function inAimCorridor(x, z) { return x > -2.5 && x < 5.5 && z > -4.5 && z < 13; }

  function build(scene) {
    scene.background = new THREE.Color(0x1b2a4a);
    scene.fog = new THREE.Fog(0x1b2a4a, 45, 110);

    var hemi = new THREE.HemisphereLight(0xbfd4ff, 0x3a2f22, 0.95);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xffe0b3, 1.1);
    sun.position.set(30, 45, 18);
    scene.add(sun);

    // ---- Sky: sun disc + halo + cloud clusters (fog:false so they stay bright)
    var sunDisc = new THREE.Mesh(new THREE.CircleGeometry(6, 24), basic(0xffe9a8));
    sunDisc.position.set(-70, 42, -60);
    sunDisc.lookAt(0, 2, 0);
    scene.add(sunDisc);
    var halo = new THREE.Mesh(new THREE.CircleGeometry(10, 24), basic(0xffc266, { transparent: true, opacity: 0.5 }));
    halo.position.set(-70.6, 42.4, -60.6); // behind the disc, so the bright disc draws on top
    halo.lookAt(0, 2, 0);
    scene.add(halo);
    var cloudCols = [[-45, 28, -55, 4.5], [30, 32, -60, 5], [55, 26, 20, 4], [-55, 30, 30, 5.5], [10, 34, 60, 4.5], [-20, 27, 55, 4]];
    cloudCols.forEach(function (c) {
      var grp = new THREE.Group();
      var sizes = [c[3], c[3] * 0.65, c[3] * 0.5];
      var offs = [[0, 0, 0], [c[3] * 0.8, -0.4, c[3] * 0.3], [-c[3] * 0.7, -0.3, -c[3] * 0.2]];
      for (var i = 0; i < 3; i++) {
        var s = new THREE.Mesh(new THREE.SphereGeometry(sizes[i], 10, 8), basic(0xf5f2e8));
        s.scale.y = 0.45;
        s.position.set(offs[i][0], offs[i][1], offs[i][2]);
        grp.add(s);
      }
      grp.position.set(c[0], c[1], c[2]);
      scene.add(grp);
    });

    // ---- Ground — pale yard with a darker dirt ring and a centre pad
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(YARD * 2 + 40, YARD * 2 + 40), lambert(0x8a7f63));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    var pad = new THREE.Mesh(new THREE.CircleGeometry(9, 40), lambert(0x6f6a55));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.01;
    scene.add(pad);

    // Dirt patches (seeded scatter, flat)
    var rng = mulberry32(20261127);
    var patchCols = [0x6b5a3a, 0x7a6a48, 0x5f5138];
    var placed = 0, guard = 0;
    while (placed < 12 && guard++ < 200) {
      var px = (rng() * 2 - 1) * 30, pz = (rng() * 2 - 1) * 30;
      if (blocked(px, pz, 2.5) || inAimCorridor(px, pz)) continue;
      flat(new THREE.CircleGeometry(2 + rng() * 3, 20), patchCols[placed % 3], px, pz, 0.015, scene);
      placed++;
    }
    // Worn path: spawn -> centre, plus a branch to the shed
    var pz2;
    for (pz2 = 33; pz2 >= 0; pz2 -= 2.4) {
      flat(new THREE.CircleGeometry(1.4, 14), 0x8a7a55, Math.sin(pz2 * 0.35) * 1.3, pz2, 0.02, scene);
    }
    for (var pi = 0; pi <= 8; pi++) {
      var t = pi / 8;
      flat(new THREE.CircleGeometry(1.3, 14), 0x8a7a55, 2 + t * 24, -2 - t * 22, 0.02, scene);
    }

    // ---- Perimeter fence: low walls + posts, all collidable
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
    // Fence posts (visual only) + top rails
    for (var i = -YARD; i <= YARD; i += 7) {
      box(0.5, 3.4, 0.5, 0x77694f, i, 1.7, -YARD - 0.2, scene);
      box(0.5, 3.4, 0.5, 0x77694f, i, 1.7, YARD + 0.2, scene);
      box(0.5, 3.4, 0.5, 0x77694f, -YARD - 0.2, 1.7, i, scene);
      box(0.5, 3.4, 0.5, 0x77694f, YARD + 0.2, 1.7, i, scene);
    }
    box(YARD * 2 + 1.6, 0.22, 0.22, 0x4a3f30, 0, 2.72, -YARD - 0.4, scene);
    box(YARD * 2 + 1.6, 0.22, 0.22, 0x4a3f30, 0, 2.72, YARD + 0.4, scene);
    box(0.22, 0.22, YARD * 2, 0x4a3f30, -YARD - 0.4, 2.72, 0, scene);
    box(0.22, 0.22, YARD * 2, 0x4a3f30, YARD + 0.4, 2.72, 0, scene);
    // South gate arch (visual anchor, posts solid)
    var gatePostL = box(0.6, 4.6, 0.6, 0x5c4632, -2.2, 2.3, 34.9, scene);
    var gatePostR = box(0.6, 4.6, 0.6, 0x5c4632, 2.2, 2.3, 34.9, scene);
    var archBeam = box(5.6, 0.5, 0.7, 0x5c4632, 0, 4.7, 34.9, scene);
    var sign = box(2.0, 0.8, 0.12, 0xd9a441, 0, 3.9, 34.85, scene);
    [gatePostL, gatePostR, archBeam, sign].forEach(function (m) { obstacleMeshes.push(m); });
    colliders.push({ minX: -2.55, maxX: -1.85, minZ: 34.6, maxZ: 35.2 });
    colliders.push({ minX: 1.85, maxX: 2.55, minZ: 34.6, maxZ: 35.2 });

    // ---- Crates — cover + camera collision. Positions chosen so no spawn is boxed in.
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
      box(c.s + 0.06, 0.18, c.s + 0.06, 0x6b5a3a, c.x, c.h - 0.25, c.z, scene);
      obstacleMeshes.push(m);
      colliders.push({ minX: c.x - c.s / 2, maxX: c.x + c.s / 2, minZ: c.z - c.s / 2, maxZ: c.z + c.s / 2 });
      markSolid(c.x, c.z, c.s / 2 + 0.8);
    });
    // Second-layer crates on four existing stacks (visual top boxes)
    topBox(1.6, 1.6, 1.6, 0x8f7a56, -12, 2.4 + 0.8, -10, scene, 0.3);
    topBox(1.5, 1.5, 1.5, 0x9c8a5e, 14, 2.4 + 0.75, 10, scene, -0.35);
    topBox(1.8, 1.8, 1.8, 0xa08050, -18, 2.8 + 0.9, 8, scene, -0.25);
    topBox(1.6, 1.6, 1.6, 0x8f7a56, 20, 2.2 + 0.8, -4, scene, 0.45);
    // Two new stacked pairs
    solidBox(2.2, 2.2, 2.2, 0xa08050, 16, -20, scene);
    topBox(1.4, 1.4, 1.4, 0x9c8a5e, 16, 2.2 + 0.7, -20, scene, 0.5);
    markSolid(16, -20, 2.2);
    solidBox(2.4, 2.4, 2.4, 0x8f7a56, -22, -14, scene);
    topBox(1.5, 1.5, 1.5, 0xa08050, -22, 2.4 + 0.75, -14, scene, -0.4);
    markSolid(-22, -14, 2.2);

    // ---- Barrel clusters (solid)
    var barrelCols = [0x9c4a32, 0x6b7a3a, 0x5a6a7a, 0xc9962e];
    var clusters = [
      [[-16, -2], [-15, -1.2], [-16.9, -1.1]],
      [[18, 16], [19, 16.8], [17.2, 17]],
      [[-8, -20], [-7, -20.9], [-9, -20.8]],
      [[22, 8], [22.9, 8.8], [21.2, 8.9]],
      [[10, 28], [11, 28.9], [9.1, 28.8]]
    ];
    clusters.forEach(function (cl, ci) {
      cl.forEach(function (p, bi) {
        solidCyl(0.45, 1.1, barrelCols[(ci + bi) % barrelCols.length], p[0], p[1], scene);
      });
      markSolid(cl[0][0], cl[0][1], 1.8);
    });

    // ---- Sandbag lines (solid, low) — one AABB per line, meshes block camera
    var bagCols = [0xb09a6a, 0x9a8a5e, 0xa89468];
    function sandbagLine(z, x0, x1) {
      var n = Math.round((x1 - x0) / 1.0);
      for (var i = 0; i <= n; i++) {
        var bx = x0 + i * 1.0;
        var b1 = box(0.95, 0.32, 0.5, bagCols[i % 3], bx, 0.16, z, scene);
        obstacleMeshes.push(b1);
        if (i < n) {
          var b2 = box(0.95, 0.32, 0.5, bagCols[(i + 1) % 3], bx + 0.5, 0.48, z, scene);
          obstacleMeshes.push(b2);
        }
      }
      colliders.push({ minX: x0 - 0.5, maxX: x1 + 0.5, minZ: z - 0.3, maxZ: z + 0.3 });
      markSolid((x0 + x1) / 2, z, (x1 - x0) / 2 + 1);
    }
    sandbagLine(-8, -16, -8);
    sandbagLine(20, 8, 16);

    // ---- Trees (solid trunks) + bushes (soft, non-solid)
    var treeCols = [0x3f6b2f, 0x4a7a35, 0x35592a];
    [[-29, -28], [29, 28], [29, -28]].forEach(function (p, ti) {
      solidCyl(0.32, 3.2, 0x6b4a2f, p[0], p[1], scene);
      var f1 = new THREE.Mesh(new THREE.SphereGeometry(2.3, 10, 8), lambert(treeCols[ti % 3]));
      f1.position.set(p[0], 4.0, p[1]); scene.add(f1); obstacleMeshes.push(f1);
      var f2 = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), lambert(treeCols[(ti + 1) % 3]));
      f2.position.set(p[0] + 0.9, 4.9, p[1] + 0.4); scene.add(f2); obstacleMeshes.push(f2);
      var f3 = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), lambert(treeCols[(ti + 2) % 3]));
      f3.position.set(p[0] - 0.8, 4.6, p[1] - 0.5); scene.add(f3); obstacleMeshes.push(f3);
      markSolid(p[0], p[1], 1.2);
    });
    [[-31, 2, 1.1], [31, -12, 1.2], [2, -32, 1.0], [-12, 32, 1.3], [22, 32, 0.9], [-32, 20, 1.1]].forEach(function (b, bi) {
      var bush = new THREE.Mesh(new THREE.SphereGeometry(b[2], 10, 8), lambert(treeCols[bi % 3]));
      bush.scale.y = 0.75;
      bush.position.set(b[0], 0.55, b[1]);
      scene.add(bush);
    });

    // ---- Lamp posts: 4 original corners + 4 mid-edge (solid, glow spheres)
    [[-32, -32], [32, -32], [-32, 32], [32, 32]].forEach(function (p) {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), lambert(0x3c3a35));
      pole.position.set(p[0], 3.5, p[1]);
      scene.add(pole);
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), basic(0xffe9a8));
      lamp.position.set(p[0], 7.1, p[1]);
      scene.add(lamp);
      obstacleMeshes.push(pole, lamp);
    });
    [[-18, -34.6, -1], [18, -34.6, -1], [-18, 34.6, 1], [18, 34.6, 1]].forEach(function (p) {
      var pole2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5, 8), lambert(0x3c3a35));
      pole2.position.set(p[0], 2.5, p[1]);
      scene.add(pole2);
      var glow = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), basic(0xffe9a8));
      glow.position.set(p[0], 5.0, p[1] + p[2] * 0.35);
      scene.add(glow);
      var shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.35, 10), lambert(0x2f2d2a));
      shade.position.set(p[0], 5.35, p[1] + p[2] * 0.35);
      scene.add(shade);
      obstacleMeshes.push(pole2, glow, shade);
      colliders.push({ minX: p[0] - 0.2, maxX: p[0] + 0.2, minZ: p[1] - 0.2, maxZ: p[1] + 0.2 });
      markSolid(p[0], p[1], 0.8);
    });

    // ---- Banners on poles along the fences (solid poles, DoubleSide flags)
    var bannerCols = [0xc0392b, 0x1f8a70, 0xe6b800, 0x7a4a9c];
    [[-10, -34.6, -1], [10, -34.6, -1], [-10, 34.6, 1], [10, 34.6, 1]].forEach(function (p, bi) {
      var pole3 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.2, 8), lambert(0x4a4438));
      pole3.position.set(p[0], 2.1, p[1]);
      scene.add(pole3);
      var flagMat = lambert(bannerCols[bi]);
      flagMat.side = THREE.DoubleSide;
      var flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7), flagMat);
      flag.position.set(p[0], 3.1, p[1] + p[2] * 0.15);
      scene.add(flag);
      obstacleMeshes.push(pole3, flag);
      colliders.push({ minX: p[0] - 0.2, maxX: p[0] + 0.2, minZ: p[1] - 0.2, maxZ: p[1] + 0.2 });
      markSolid(p[0], p[1], 0.8);
    });

    // ---- Watchtower, NW corner (solid)
    var tx = -28, tz = 28;
    var legCols = 0x5c4632;
    var towerMeshes = [];
    [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]].forEach(function (o) {
      towerMeshes.push(box(0.32, 4.4, 0.32, legCols, tx + o[0], 2.2, tz + o[1], scene));
    });
    towerMeshes.push(box(3.4, 0.3, 3.4, 0x77694f, tx, 4.55, tz, scene));
    towerMeshes.push(box(3.4, 0.55, 0.08, 0x4a3f30, tx, 5.05, tz - 1.66, scene));
    towerMeshes.push(box(3.4, 0.55, 0.08, 0x4a3f30, tx, 5.05, tz + 1.66, scene));
    towerMeshes.push(box(0.08, 0.55, 3.4, 0x4a3f30, tx - 1.66, 5.05, tz, scene));
    towerMeshes.push(box(0.08, 0.55, 3.4, 0x4a3f30, tx + 1.66, 5.05, tz, scene));
    [[-1.55, -1.55], [1.55, -1.55], [-1.55, 1.55], [1.55, 1.55]].forEach(function (o) {
      towerMeshes.push(box(0.14, 1.3, 0.14, legCols, tx + o[0], 5.35, tz + o[1], scene));
    });
    towerMeshes.push(box(3.9, 0.16, 3.9, 0x8a4a32, tx, 6.1, tz, scene));
    towerMeshes.push(box(0.5, 4.4, 0.08, 0x6b5a3a, tx, 2.2, tz + 1.62, scene)); // ladder
    for (var r = 0; r < 6; r++) {
      towerMeshes.push(box(0.5, 0.08, 0.12, 0x4a3f30, tx, 0.5 + r * 0.7, tz + 1.66, scene));
    }
    towerMeshes.forEach(function (m) { obstacleMeshes.push(m); });
    colliders.push({ minX: tx - 1.7, maxX: tx + 1.7, minZ: tz - 1.7, maxZ: tz + 1.7 });
    markSolid(tx, tz, 3);

    // ---- Shed, SE corner (solid)
    var sx = 28, sz = -26;
    var shed = solidBox(4.2, 2.6, 3.2, 0x7a6a4a, sx, sz, scene);
    var shedRoof = box(4.9, 0.18, 3.9, 0x8a4a32, sx, 2.95, sz, scene);
    shedRoof.rotation.x = 0.28;
    obstacleMeshes.push(shedRoof);
    box(1.0, 1.9, 0.06, 0x4a3524, sx, 0.95, sz + 1.62, scene); // door, south face
    var win = box(0.06, 0.8, 0.8, 0xffd27a, sx + 2.12, 1.7, sz, scene); // window, east face
    obstacleMeshes.push(win);
    markSolid(sx, sz, 3.2);

    // ---- Target stands — 10 fixed posts around the yard where boards pop up
    standPositions.forEach(function (p) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.1, 8), lambert(0x4a4438));
      post.position.set(p.x, 0.55, p.z);
      scene.add(post);
    });

    // ---- Scatter: grass tufts + small rocks (non-solid, seeded)
    var tuftCols = [0x5a7a3a, 0x6b8a42, 0x4a6a30];
    var placedT = 0, guardT = 0;
    while (placedT < 48 && guardT++ < 400) {
      var tx2 = (rng() * 2 - 1) * 33, tz2 = (rng() * 2 - 1) * 33;
      if (blocked(tx2, tz2, 1.0) || inAimCorridor(tx2, tz2)) continue;
      var tuft = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 5), lambert(tuftCols[placedT % 3]));
      tuft.position.set(tx2, 0.25, tz2);
      scene.add(tuft);
      placedT++;
    }
    var rockCols = [0x8a8a86, 0x75756f];
    var placedR = 0, guardR = 0;
    while (placedR < 12 && guardR++ < 200) {
      var rx = (rng() * 2 - 1) * 33, rz = (rng() * 2 - 1) * 33;
      if (blocked(rx, rz, 1.0) || inAimCorridor(rx, rz)) continue;
      var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + rng() * 0.3, 0), lambert(rockCols[placedR % 2]));
      rock.scale.y = 0.6;
      rock.rotation.y = rng() * Math.PI;
      rock.position.set(rx, 0.15, rz);
      scene.add(rock);
      placedR++;
    }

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
