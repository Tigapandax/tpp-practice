// Rearguard TOON demo — ink & paper look (line-art-animation skill).
// Palette from references/style.md: ink #1c1c1c (never pure black), paper
// #fdfcf8 / #fdfdfc, pen ~1.4% of figure height, one or two flat muted
// accents used sparingly (muted red, indigo), no gradients on objects
// (gradients only for sky/light). Three.js side (threejs skill):
// MeshToonMaterial + a 3-step gradient map (DataTexture, NearestFilter)
// for flat colour bands, and inverted-hull outlines (BackSide ink mesh,
// slightly scaled) — cheap and r149-compatible. No post-processing, no
// addons, no ES modules, no network.
(function () {
  var INK = 0x1c1c1c;
  var PAPER = 0xfdfcf8;
  var PAPER_SKY = 0xf3ead6;
  var ACCENT_RED = 0xb23a2e;   // muted red — parasol/lantern/targets
  var ACCENT_INDIGO = 0x3a4a7a; // indigo — jacket, drones

  // 3-step toon gradient: shadow / mid / lit. NearestFilter keeps the
  // bands hard (a linear filter would smooth them back into Lambert).
  var gradientMap = (function () {
    var data = new Uint8Array([90, 165, 255]);
    var tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  })();

  var toonCache = {};
  function toon(color) {
    if (!toonCache[color]) {
      toonCache[color] = new THREE.MeshToonMaterial({ color: color, gradientMap: gradientMap });
    }
    return toonCache[color];
  }

  var outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

  // Inverted-hull outline: a BackSide ink copy of the mesh, scaled up by
  // (1 + t) about the mesh's own centre, added as a sibling so it tracks
  // pivots/poses automatically. t is a RELATIVE scale, so the absolute pen
  // weight grows with the part — thin limbs need a bigger t than big
  // boxes. Rule of thumb for our ~1.9 m character (pen ~1.4% of height
  // = ~0.027 m): torso t 0.045, thin limbs t 0.09, crates t 0.03.
  // Honest limit: hull thickness varies with part size, and sharp
  // box corners can pinch or flare — check the screenshots.
  function ink(mesh, t) {
    var o = new THREE.Mesh(mesh.geometry, outlineMat);
    o.position.copy(mesh.position);
    o.rotation.copy(mesh.rotation);
    o.scale.copy(mesh.scale).multiplyScalar(1 + (t === undefined ? 0.04 : t));
    o.castShadow = false;
    o.receiveShadow = false;
    if (mesh.parent) mesh.parent.add(o);
    return o;
  }

  // inkPad: same hull, but the outline scale is the mesh scale plus a
  // FIXED pad in world units (0.05 m total = ~0.025 m per side). Use for
  // unit-geometry meshes scaled to size (crates, walls, barrels): the
  // pen weight then stays constant whatever the prop size. (ink() above
  // is for real-dimension geometries — character parts, gun, drones.)
  function inkPad(mesh, pad, parent) {
    var o = new THREE.Mesh(mesh.geometry, outlineMat);
    var p = pad === undefined ? 0.05 : pad;
    o.position.copy(mesh.position);
    o.rotation.copy(mesh.rotation);
    o.scale.set(mesh.scale.x + p, mesh.scale.y + p, mesh.scale.z + p);
    o.castShadow = false;
    o.receiveShadow = false;
    (parent || mesh.parent || null).add(o);
    return o;
  }

  window.RGToon = {
    INK: INK,
    PAPER: PAPER,
    PAPER_SKY: PAPER_SKY,
    ACCENT_RED: ACCENT_RED,
    ACCENT_INDIGO: ACCENT_INDIGO,
    gradientMap: gradientMap,
    toon: toon,
    ink: ink,
    inkPad: inkPad
  };
})();
