// Rearguard — the yard (threejs skill: shared geometry/materials,
// InstancedMesh for repeats, one shadowed directional light, tight frustum).
// Layout data lives in RGState.LAYOUT (plain numbers, single source of
// truth); this file only DRAWS it. Solid props join colliders (player,
// arithmetic in the step) AND obstacleMeshes (kept for the camera raycast
// fallback in camera.js — the step's own pull-in uses the same AABBs).
// r149: renderer.outputEncoding = THREE.sRGBEncoding (outputColorSpace is
// r152+). No addons, no ES modules, no network.
(function () {
  var YARD = 35;

  // Toon materials: one shared MeshToonMaterial per colour (threejs
  // materials + line-art-animation palette). RGToon.toon() caches.
  function lambert(color) { return window.RGToon.toon(color); }
  var basicCache = {};
  function basic(color, extra) {
    var key = color + '|' + JSON.stringify(extra || {});
    if (!basicCache[key]) {
      var m = new THREE.MeshBasicMaterial({ color: color });
      if (extra) for (var k in extra) m[k] = extra[k];
      m.fog = false;
      basicCache[key] = m;
    }
    return basicCache[key];
  }

  // One shared unit geometry per shape, scaled per mesh (threejs-geometry).
  var GEO = {};
  function geo(name, make) {
    if (!GEO[name]) GEO[name] = make();
    return GEO[name];
  }
  function unitBox() { return geo('box', function () { return new THREE.BoxGeometry(1, 1, 1); }); }
  function unitCyl() { return geo('cyl', function () { return new THREE.CylinderGeometry(0.5, 0.5, 1, 12); }); }
  function unitSphere() { return geo('sph', function () { return new THREE.SphereGeometry(0.5, 12, 9); }); }
  function unitCone() { return geo('cone', function () { return new THREE.ConeGeometry(0.5, 1, 8); }); }
  function unitCircle() { return geo('circ', function () { return new THREE.CircleGeometry(0.5, 20); }); }
  function unitPlane() { return geo('plane', function () { return new THREE.PlaneGeometry(1, 1); }); }

  var colliders, obstacleMeshes;
  var dummy = null; // Object3D for InstancedMesh matrices, created in build

  function mesh(geoObj, mat, x, y, z, parent, castShadow) {
    var m = new THREE.Mesh(geoObj, mat);
    m.position.set(x, y, z);
    if (castShadow) m.castShadow = true;
    parent.add(m);
    return m;
  }
  // Box from the shared unit cube, scaled — mesh + camera obstacle + AABB.
  function solidBox(w, h, d, color, x, z, parent) {
    var m = mesh(unitBox(), lambert(color), x, h / 2, z, parent, true);
    m.scale.set(w, h, d);
    obstacleMeshes.push(m);
    return m;
  }
  function solidCyl(r, h, color, x, z, parent, seg) {
    var g = seg ? geo('cyl' + seg, function () { return new THREE.CylinderGeometry(0.5, 0.5, 1, seg); }) : unitCyl();
    var m = mesh(g, lambert(color), x, h / 2, z, parent, true);
    m.scale.set(r * 2, h, r * 2);
    obstacleMeshes.push(m);
    return m;
  }
  function flatDisc(r, color, x, z, y, parent) {
    var m = mesh(unitCircle(), lambert(color), x, y, z, parent, false);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(r * 2, r * 2, 1);
    m.receiveShadow = true;
    return m;
  }

  // Seeded RNG (same seed as the old build, so the scatter is identical).
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // InstancedMesh helper: N copies of one geometry/material, matrices set
  // from a list of {x,y,z,ry,sx,sy,sz}. (threejs-geometry InstancedMesh.)
  function instanced(geoObj, mat, list, parent, shadow) {
    var im = new THREE.InstancedMesh(geoObj, mat, list.length);
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      dummy.scale.set(p.sx || 1, p.sy || 1, p.sz || 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    if (shadow) { im.castShadow = true; }
    im.receiveShadow = true;
    parent.add(im);
    return im;
  }

  function build(scene) {
    var L = window.RGState.LAYOUT;
    colliders = L.COLLIDERS;
    obstacleMeshes = [];
    dummy = new THREE.Object3D();
    scene.background = new THREE.Color(0xf3ead6);
    scene.fog = new THREE.Fog(0xf3ead6, 45, 110);

    // Lighting (threejs-lighting): hemisphere fill + ONE directional sun
    // with shadows. Tight frustum on the yard, 2048 map. No bloom, no
    // shadowed point lights.
    var hemi = new THREE.HemisphereLight(0xfff6e0, 0x8a7a5e, 0.45);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xffe0b3, 0.7);
    sun.position.set(30, 45, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 120;
    sun.shadow.camera.left = -40;
    sun.shadow.camera.right = 40;
    sun.shadow.camera.top = 40;
    sun.shadow.camera.bottom = -40;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);

    // ---- Sky: sun disc + halo + cloud clusters (fog:false, stay bright)
    var sunDisc = mesh(unitCircle(), basic(0xf5c96a), -70, 42, -60, scene, false);
    sunDisc.scale.set(12, 12, 1);
    sunDisc.lookAt(0, 2, 0);
    var halo = mesh(unitCircle(), basic(0xffc266, { transparent: true, opacity: 0.5 }), -70.6, 42.4, -60.6, scene, false);
    halo.scale.set(20, 20, 1);
    halo.lookAt(0, 2, 0);
    var cloudCols = [[-45, 28, -55, 4.5], [30, 32, -60, 5], [55, 26, 20, 4], [-55, 30, 30, 5.5], [10, 34, 60, 4.5], [-20, 27, 55, 4]];
    cloudCols.forEach(function (c) {
      var grp = new THREE.Group();
      var sizes = [c[3], c[3] * 0.65, c[3] * 0.5];
      var offs = [[0, 0, 0], [c[3] * 0.8, -0.4, c[3] * 0.3], [-c[3] * 0.7, -0.3, -c[3] * 0.2]];
      for (var i = 0; i < 3; i++) {
        var s = mesh(unitSphere(), basic(0xf5f2e8), offs[i][0], offs[i][1], offs[i][2], grp, false);
        s.scale.set(sizes[i] * 2, sizes[i] * 0.9, sizes[i] * 2);
      }
      grp.position.set(c[0], c[1], c[2]);
      scene.add(grp);
    });

    // ---- Ground
    var ground = mesh(unitPlane(), lambert(0xdccda6), 0, 0, 0, scene, false);
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(YARD * 2 + 40, YARD * 2 + 40, 1);
    ground.receiveShadow = true;
    var pad = flatDisc(9, 0xd8c9a3, 0, 0, 0.01, scene);

    // keep-clear circles for scatter (stands, spawn, staged drones, solids)
    var keepClear = [];
    L.STANDS.forEach(function (p) { keepClear.push({ x: p.x, z: p.z, r: 2.2 }); });
    keepClear.push({ x: 0, z: 16, r: 3 });
    keepClear.push({ x: 0, z: -2, r: 2 });
    keepClear.push({ x: -4, z: 2, r: 2 });
    function markSolid(x, z, r) { keepClear.push({ x: x, z: z, r: r }); }
    function blocked(x, z, padR) {
      for (var i = 0; i < keepClear.length; i++) {
        var c = keepClear[i], dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz < (c.r + padR) * (c.r + padR)) return true;
      }
      return false;
    }
    function inAimCorridor(x, z) { return x > -2.5 && x < 5.5 && z > -4.5 && z < 13; }

    var rng = mulberry32(20261127);

    // Dirt patches — InstancedMesh (was 12 separate meshes)
    var patchCols = [0xbfa87e, 0xcbb98f, 0xb09a72];
    var patchList = [];
    var placed = 0, guard = 0;
    while (placed < 12 && guard++ < 200) {
      var px = (rng() * 2 - 1) * 30, pz = (rng() * 2 - 1) * 30;
      if (blocked(px, pz, 2.5) || inAimCorridor(px, pz)) continue;
      patchList.push({ x: px, y: 0.015, z: pz, rx: -Math.PI / 2, sx: (2 + rng() * 3) * 2, sy: (2 + rng() * 3) * 2, sz: 1 });
      placed++;
    }
    // one InstancedMesh per colour (3 draw calls for 12 patches)
    patchCols.forEach(function (col, ci) {
      var sub = patchList.filter(function (p, i) { return i % 3 === ci; });
      if (sub.length) instanced(unitCircle(), lambert(col), sub, scene, false);
    });
    // Worn path — one InstancedMesh of discs (was ~30 separate meshes)
    var pathList = [];
    for (var pz2 = 33; pz2 >= 0; pz2 -= 2.4) {
      pathList.push({ x: Math.sin(pz2 * 0.35) * 1.3, y: 0.02, z: pz2, rx: -Math.PI / 2, sx: 2.8, sy: 2.8, sz: 1 });
    }
    for (var pi = 0; pi <= 8; pi++) {
      var t = pi / 8;
      pathList.push({ x: 2 + t * 24, y: 0.02, z: -2 - t * 22, rx: -Math.PI / 2, sx: 2.6, sy: 2.6, sz: 1 });
    }
    instanced(unitCircle(), lambert(0xc4b28c), pathList, scene, false);

    // ---- Perimeter fence: low walls + posts + top rails
    var wallH = 2.6, wallT = 0.8;
    var walls = [
      { w: YARD * 2 + wallT * 2, d: wallT, x: 0, z: -YARD - wallT / 2 },
      { w: YARD * 2 + wallT * 2, d: wallT, x: 0, z: YARD + wallT / 2 },
      { w: wallT, d: YARD * 2, x: -YARD - wallT / 2, z: 0 },
      { w: wallT, d: YARD * 2, x: YARD + wallT / 2, z: 0 }
    ];
    walls.forEach(function (s) {
      var m = mesh(unitBox(), lambert(0x9a8a6a), s.x, wallH / 2, s.z, scene, true);
      m.scale.set(s.w, wallH, s.d);
      obstacleMeshes.push(m);
    });
    // Fence posts — InstancedMesh (was 44 separate meshes)
    var postList = [];
    for (var i = -YARD; i <= YARD; i += 7) {
      postList.push({ x: i, y: 1.7, z: -YARD - 0.2, sx: 0.5, sy: 3.4, sz: 0.5 });
      postList.push({ x: i, y: 1.7, z: YARD + 0.2, sx: 0.5, sy: 3.4, sz: 0.5 });
      postList.push({ x: -YARD - 0.2, y: 1.7, z: i, sx: 0.5, sy: 3.4, sz: 0.5 });
      postList.push({ x: YARD + 0.2, y: 1.7, z: i, sx: 0.5, sy: 3.4, sz: 0.5 });
    }
    instanced(unitBox(), lambert(0x8a7a5e), postList, scene, false);
    var rail;
    rail = mesh(unitBox(), lambert(0x5c4f3d), 0, 2.72, -YARD - 0.4, scene, false); rail.scale.set(YARD * 2 + 1.6, 0.22, 0.22);
    rail = mesh(unitBox(), lambert(0x5c4f3d), 0, 2.72, YARD + 0.4, scene, false); rail.scale.set(YARD * 2 + 1.6, 0.22, 0.22);
    rail = mesh(unitBox(), lambert(0x5c4f3d), -YARD - 0.4, 2.72, 0, scene, false); rail.scale.set(0.22, 0.22, YARD * 2);
    rail = mesh(unitBox(), lambert(0x5c4f3d), YARD + 0.4, 2.72, 0, scene, false); rail.scale.set(0.22, 0.22, YARD * 2);
    // South gate arch (visual anchor, posts solid)
    var gatePostL = mesh(unitBox(), lambert(0x6b5a3a), -2.2, 2.3, 34.9, scene, true); gatePostL.scale.set(0.6, 4.6, 0.6);
    var gatePostR = mesh(unitBox(), lambert(0x6b5a3a), 2.2, 2.3, 34.9, scene, true); gatePostR.scale.set(0.6, 4.6, 0.6);
    var archBeam = mesh(unitBox(), lambert(0x6b5a3a), 0, 4.7, 34.9, scene, true); archBeam.scale.set(5.6, 0.5, 0.7);
    var sign = mesh(unitBox(), lambert(0xd9a441), 0, 3.9, 34.85, scene, false); sign.scale.set(2.0, 0.8, 0.12);
    [gatePostL, gatePostR, archBeam, sign].forEach(function (m) { obstacleMeshes.push(m); });

    // ---- Crates (shared unit box + cached materials)
    var crateColors = [0xb08d55, 0x9c8460, 0xa89468];
    L.CRATES.forEach(function (c, ci) {
      var m = mesh(unitBox(), lambert(crateColors[ci % 3]), c.x, c.h / 2, c.z, scene, true);
      m.scale.set(c.s, c.h, c.s);
      var band = mesh(unitBox(), lambert(0xc9b78d), c.x, c.h - 0.25, c.z, scene, false);
      band.scale.set(c.s + 0.06, 0.18, c.s + 0.06);
      obstacleMeshes.push(m);
      markSolid(c.x, c.z, c.s / 2 + 0.8);
    });
    // Second-layer crates on four stacks (visual top boxes)
    function topBox(w, h, d, color, x, y, z, rotY) {
      var m = mesh(unitBox(), lambert(color), x, y, z, scene, true);
      m.scale.set(w, h, d);
      if (rotY) m.rotation.y = rotY;
      obstacleMeshes.push(m);
      return m;
    }
    topBox(1.6, 1.6, 1.6, 0x9c8460, -12, 2.4 + 0.8, -10, 0.3);
    topBox(1.5, 1.5, 1.5, 0xa89468, 14, 2.4 + 0.75, 10, -0.35);
    topBox(1.8, 1.8, 1.8, 0xb08d55, -18, 2.8 + 0.9, 8, -0.25);
    topBox(1.6, 1.6, 1.6, 0x9c8460, 20, 2.2 + 0.8, -4, 0.45);
    topBox(1.4, 1.4, 1.4, 0xa89468, 16, 2.2 + 0.7, -20, 0.5);
    topBox(1.5, 1.5, 1.5, 0xb08d55, -22, 2.4 + 0.75, -14, -0.4);

    // ---- Barrel clusters (solid)
    var barrelCols = [0x9c4a32, 0x6b7a3a, 0x5a6a7a, 0xc9962e];
    L.BARREL_CLUSTERS.forEach(function (cl, ci) {
      cl.forEach(function (p, bi) {
        solidCyl(0.45, 1.1, barrelCols[(ci + bi) % barrelCols.length], p[0], p[1], scene);
      });
      markSolid(cl[0][0], cl[0][1], 1.8);
    });

    // ---- Sandbag lines (solid, low)
    var bagCols = [0xb09a6a, 0x9a8a5e, 0xa89468];
    L.SANDBAGS.forEach(function (s) {
      var n = Math.round((s.x1 - s.x0) / 1.0);
      for (var i = 0; i <= n; i++) {
        var bx = s.x0 + i * 1.0;
        var b1 = mesh(unitBox(), lambert(bagCols[i % 3]), bx, 0.16, s.z, scene, false);
        b1.scale.set(0.95, 0.32, 0.5);
        obstacleMeshes.push(b1);
        if (i < n) {
          var b2 = mesh(unitBox(), lambert(bagCols[(i + 1) % 3]), bx + 0.5, 0.48, s.z, scene, false);
          b2.scale.set(0.95, 0.32, 0.5);
          obstacleMeshes.push(b2);
        }
      }
      markSolid((s.x0 + s.x1) / 2, s.z, (s.x1 - s.x0) / 2 + 1);
    });

    // ---- Trees (solid trunks) + bushes (soft, non-solid)
    var treeCols = [0x5a7a45, 0x6b8a4a, 0x4a6a3a];
    L.TREES.forEach(function (p, ti) {
      solidCyl(0.32, 3.2, 0x7a5a3a, p.x, p.z, scene, 8);
      var f1 = mesh(unitSphere(), lambert(treeCols[ti % 3]), p.x, 4.0, p.z, scene, true);
      f1.scale.set(4.6, 4.6, 4.6);
      var f2 = mesh(unitSphere(), lambert(treeCols[(ti + 1) % 3]), p.x + 0.9, 4.9, p.z + 0.4, scene, true);
      f2.scale.set(3.2, 3.2, 3.2);
      var f3 = mesh(unitSphere(), lambert(treeCols[(ti + 2) % 3]), p.x - 0.8, 4.6, p.z - 0.5, scene, true);
      f3.scale.set(2.6, 2.6, 2.6);
      obstacleMeshes.push(f1, f2, f3);
      markSolid(p.x, p.z, 1.2);
    });
    [[-31, 2, 1.1], [31, -12, 1.2], [2, -32, 1.0], [-12, 32, 1.3], [22, 32, 0.9], [-32, 20, 1.1]].forEach(function (b, bi) {
      var bush = mesh(unitSphere(), lambert(treeCols[bi % 3]), b[0], 0.55, b[1], scene, false);
      bush.scale.set(b[2] * 2, b[2] * 1.5, b[2] * 2);
    });

    // ---- Lamp posts: 4 tall corners + 4 mid-edge (solid, glow spheres)
    [[-32, -32], [32, -32], [-32, 32], [32, 32]].forEach(function (p) {
      var pole = mesh(unitCyl(), lambert(0x2a2a2a), p[0], 3.5, p[1], scene, false);
      pole.scale.set(0.24, 7, 0.32);
      var lamp = mesh(unitSphere(), basic(0xffe9a8), p[0], 7.1, p[1], scene, false);
      lamp.scale.set(0.9, 0.9, 0.9);
      obstacleMeshes.push(pole, lamp);
    });
    L.LAMPS.forEach(function (p) {
      var dz = p.z < 0 ? -1 : 1;
      var pole2 = mesh(unitCyl(), lambert(0x2a2a2a), p.x, 2.5, p.z, scene, false);
      pole2.scale.set(0.22, 5, 0.28);
      var glow = mesh(unitSphere(), basic(0xffe9a8), p.x, 5.0, p.z + dz * 0.35, scene, false);
      glow.scale.set(0.76, 0.76, 0.76);
      var shade = mesh(unitCone(), lambert(0x2a2a2a), p.x, 5.35, p.z + dz * 0.35, scene, false);
      shade.scale.set(1.0, 0.35, 1.0);
      obstacleMeshes.push(pole2, glow, shade);
      markSolid(p.x, p.z, 0.8);
    });

    // ---- Banners on poles along the fences (solid poles, DoubleSide flags)
    var bannerCols = [0xb23a2e, 0x2a8a70, 0xd9a441, 0x7a5a9c];
    L.BANNERS.forEach(function (p, bi) {
      var dz2 = p.z < 0 ? -1 : 1;
      var pole3 = mesh(unitCyl(), lambert(0x5c5344), p.x, 2.1, p.z, scene, false);
      pole3.scale.set(0.18, 4.2, 0.22);
      var flagMat = lambert(bannerCols[bi]);
      flagMat.side = THREE.DoubleSide;
      var flag = mesh(unitPlane(), flagMat, p.x, 3.1, p.z + dz2 * 0.15, scene, false);
      flag.scale.set(0.9, 1.7, 1);
      obstacleMeshes.push(pole3, flag);
      markSolid(p.x, p.z, 0.8);
    });

    // ---- Watchtower, NW corner (solid)
    var tx = L.TOWER.x, tz = L.TOWER.z;
    var legCols = 0x6b5a3a;
    var towerMeshes = [];
    [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]].forEach(function (o) {
      var leg = mesh(unitBox(), lambert(legCols), tx + o[0], 2.2, tz + o[1], scene, true);
      leg.scale.set(0.32, 4.4, 0.32);
      towerMeshes.push(leg);
    });
    function towerBox(w, h, d, color, x, y, z) {
      var m = mesh(unitBox(), lambert(color), x, y, z, scene, true);
      m.scale.set(w, h, d);
      towerMeshes.push(m);
      return m;
    }
    towerBox(3.4, 0.3, 3.4, 0x8a7a5e, tx, 4.55, tz);
    towerBox(3.4, 0.55, 0.08, 0x5c4f3d, tx, 5.05, tz - 1.66);
    towerBox(3.4, 0.55, 0.08, 0x5c4f3d, tx, 5.05, tz + 1.66);
    towerBox(0.08, 0.55, 3.4, 0x5c4f3d, tx - 1.66, 5.05, tz);
    towerBox(0.08, 0.55, 3.4, 0x5c4f3d, tx + 1.66, 5.05, tz);
    [[-1.55, -1.55], [1.55, -1.55], [-1.55, 1.55], [1.55, 1.55]].forEach(function (o) {
      towerBox(0.14, 1.3, 0.14, legCols, tx + o[0], 5.35, tz + o[1]);
    });
    towerBox(3.9, 0.16, 3.9, 0x8a4a32, tx, 6.1, tz);
    towerBox(0.5, 4.4, 0.08, 0xc9b78d, tx, 2.2, tz + 1.62);
    for (var r = 0; r < 6; r++) towerBox(0.5, 0.08, 0.12, 0x5c4f3d, tx, 0.5 + r * 0.7, tz + 1.66);
    towerMeshes.forEach(function (m) { obstacleMeshes.push(m); });
    markSolid(tx, tz, 3);

    // ---- Shed, SE corner (solid)
    var sx = L.SHED.x, sz = L.SHED.z;
    solidBox(4.2, 2.6, 3.2, 0x7a6a4a, sx, sz, scene);
    var shedRoof = mesh(unitBox(), lambert(0x8a4a32), sx, 2.95, sz, scene, true);
    shedRoof.scale.set(4.9, 0.18, 3.9);
    shedRoof.rotation.x = 0.28;
    obstacleMeshes.push(shedRoof);
    var door = mesh(unitBox(), lambert(0x4a3524), sx, 0.95, sz + 1.62, scene, false);
    door.scale.set(1.0, 1.9, 0.06);
    var win = mesh(unitBox(), lambert(0xffd27a), sx + 2.12, 1.7, sz, scene, false);
    win.scale.set(0.06, 0.8, 0.8);
    obstacleMeshes.push(win);
    markSolid(sx, sz, 3.2);

    // ---- Target stands — InstancedMesh (was 10 separate meshes)
    var standList = L.STANDS.map(function (p) {
      return { x: p.x, y: 0.55, z: p.z, sx: 0.36, sy: 1.1, sz: 0.44 };
    });
    instanced(unitCyl(), lambert(0x5c5344), standList, scene, false);

    // ---- Scatter: grass tufts + small rocks — InstancedMesh
    var tuftCols = [0x6b8a4a, 0x7a9a55, 0x5a7a40];
    var tuftLists = [[], [], []];
    var placedT = 0, guardT = 0;
    while (placedT < 48 && guardT++ < 400) {
      var tx2 = (rng() * 2 - 1) * 33, tz2 = (rng() * 2 - 1) * 33;
      if (blocked(tx2, tz2, 1.0) || inAimCorridor(tx2, tz2)) continue;
      tuftLists[placedT % 3].push({ x: tx2, y: 0.25, z: tz2, sx: 0.28, sy: 0.5, sz: 0.28 });
      placedT++;
    }
    tuftLists.forEach(function (list, i) {
      if (list.length) instanced(unitCone(), lambert(tuftCols[i]), list, scene, false);
    });
    var rockCols = [0x9a958c, 0x8a8578];
    var rockGeo = geo('dodec', function () { return new THREE.DodecahedronGeometry(0.5, 0); });
    var rockLists = [[], []];
    var placedR = 0, guardR = 0;
    while (placedR < 12 && guardR++ < 200) {
      var rx = (rng() * 2 - 1) * 33, rz = (rng() * 2 - 1) * 33;
      if (blocked(rx, rz, 1.0) || inAimCorridor(rx, rz)) continue;
      rockLists[placedR % 2].push({ x: rx, y: 0.15, z: rz, ry: rng() * Math.PI, sx: 0.7 + rng() * 0.6, sy: 0.42 + rng() * 0.36, sz: 0.7 + rng() * 0.6 });
      placedR++;
    }
    rockLists.forEach(function (list, i) {
      if (list.length) instanced(rockGeo, lambert(rockCols[i]), list, scene, false);
    });

    // Distant hills silhouette (outside the fence, visual only)
    for (var h = 0; h < 8; h++) {
      var ang = h / 8 * Math.PI * 2 + 0.35;
      var hill = mesh(unitSphere(), lambert(0x8a97a8), Math.cos(ang) * 62, -1, Math.sin(ang) * 62, scene, false);
      hill.scale.set((18 + (h % 3) * 6) * 2, (18 + (h % 3) * 6) * 0.64, (18 + (h % 3) * 6) * 2);
    }

    // Toon outlines (line-art-animation: pen ~1.4% of figure height).
    // Post-pass over the solid props: BackSide ink hull, scale padded by
    // a fixed 0.05 m so the line weight is constant across prop sizes.
    obstacleMeshes.forEach(function (m) {
      if (!m.isMesh || !m.material || !m.material.isMeshToonMaterial) return;
      var t = m.geometry && m.geometry.type;
      if (t !== 'BoxGeometry' && t !== 'CylinderGeometry' && t !== 'SphereGeometry' &&
          t !== 'DodecahedronGeometry' && t !== 'IcosahedronGeometry') return;
      window.RGToon.inkPad(m, 0.05, scene);
    });

    window.RGWorld.colliders = colliders;
    window.RGWorld.obstacleMeshes = obstacleMeshes;
  }

  function resolveCircle(x, z, r) { return window.RGState.resolveCircle(x, z, r); }

  window.RGWorld = {
    YARD: YARD,
    build: build,
    colliders: null,
    obstacleMeshes: [],
    standPositions: window.RGState.LAYOUT.STANDS,
    resolveCircle: resolveCircle
  };
})();
