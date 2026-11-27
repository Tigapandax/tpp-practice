// Rearguard — PURE GAME STATE (raea Layer 1).
// The whole game is a fold: step(state, input) -> newState. Plain numbers in
// world units, no meshes, no THREE, no Math.random, no wall-clock timers.
// Delays are FRAMES (60 steps/s). Randomness is a seeded RNG whose seed
// lives in the state. Collisions are arithmetic (centre distance vs sum of
// radii / overlapping boxes per axis). Hits are flags on the state for the
// frame they happen, so sound/events cue on them. Draw-time variation is
// seeded from the entity id: ((id*9301+49297)%233280)/233280.
// This file runs in the browser AND in Node (auto-player simulation).
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.RGState = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FPS = 60, DT = 1 / FPS;
  var MAG = 12, RELOAD_F = 66, FIRE_F = 10; // 1.1s, 0.16s in frames
  var WALK = 6, SPRINT = 9.5, JUMP_V = 8.5, GRAV = 24;
  var PLAYER_R = 0.5, DRONE_R = 0.8, DRONE_DMG = 12, CONTACT_D = 1.4;

  var WAVES = [
    { targets: 5, drones: 2 },
    { targets: 6, drones: 4 },
    { targets: 7, drones: 6 },
    { targets: 8, drones: 8 },
    { targets: 9, drones: 10 }
  ];

  // ---- Yard layout: single source of truth (plain data). world.js draws
  // from this table; the step collides against it. -------------------------
  var YARD = 35;
  var STANDS = [
    { x: -26, z: -22 }, { x: -8, z: -26 }, { x: 12, z: -24 }, { x: 26, z: -18 },
    { x: 28, z: 2 }, { x: 24, z: 22 }, { x: 6, z: 26 }, { x: -12, z: 24 },
    { x: -26, z: 14 }, { x: -28, z: -6 }
  ];
  var CRATES = [
    { x: -12, z: -10, s: 2.4, h: 2.4 }, { x: 10, z: -14, s: 2.0, h: 2.0 },
    { x: -18, z: 8, s: 2.8, h: 2.8 }, { x: 14, z: 10, s: 2.4, h: 2.4 },
    { x: -6, z: 16, s: 2.0, h: 2.0 }, { x: 20, z: -4, s: 3.0, h: 2.2 },
    { x: -24, z: -20, s: 2.2, h: 2.2 }, { x: 4, z: -24, s: 2.6, h: 2.6 },
    { x: 24, z: 20, s: 2.2, h: 2.2 }, { x: -2, z: 2, s: 1.8, h: 1.8 },
    { x: 16, z: -20, s: 2.2, h: 2.2 }, { x: -22, z: -14, s: 2.4, h: 2.4 }
  ];
  var BARREL_CLUSTERS = [
    [[-16, -2], [-15, -1.2], [-16.9, -1.1]],
    [[18, 16], [19, 16.8], [17.2, 17]],
    [[-8, -20], [-7, -20.9], [-9, -20.8]],
    [[22, 8], [22.9, 8.8], [21.2, 8.9]],
    [[10, 28], [11, 28.9], [9.1, 28.8]]
  ];
  var SANDBAGS = [{ z: -8, x0: -16, x1: -8 }, { z: 20, x0: 8, x1: 16 }];
  var TREES = [{ x: -29, z: -28 }, { x: 29, z: 28 }, { x: 29, z: -28 }];
  var LAMPS = [{ x: -18, z: -34.6 }, { x: 18, z: -34.6 }, { x: -18, z: 34.6 }, { x: 18, z: 34.6 }];
  var BANNERS = [{ x: -10, z: -34.6 }, { x: 10, z: -34.6 }, { x: -10, z: 34.6 }, { x: 10, z: 34.6 }];
  var TOWER = { x: -28, z: 28 };
  var SHED = { x: 28, z: -26 };

  // 3D AABB colliders {minX,maxX,minY,maxY,minZ,maxZ} built from the layout.
  function buildColliders() {
    var out = [];
    function box(cx, cz, w, h, d) {
      out.push({ minX: cx - w / 2, maxX: cx + w / 2, minY: 0, maxY: h, minZ: cz - d / 2, maxZ: cz + d / 2 });
    }
    var t = 0.8, h = 2.6;
    box(0, -YARD - t / 2, YARD * 2 + t * 2, h, t);
    box(0, YARD + t / 2, YARD * 2 + t * 2, h, t);
    box(-YARD - t / 2, 0, t, h, YARD * 2);
    box(YARD + t / 2, 0, t, h, YARD * 2);
    CRATES.forEach(function (c) { box(c.x, c.z, c.s, c.h, c.s); });
    BARREL_CLUSTERS.forEach(function (cl) {
      cl.forEach(function (p) { box(p[0], p[1], 0.9, 1.1, 0.9); });
    });
    SANDBAGS.forEach(function (s) { box((s.x0 + s.x1) / 2, s.z, s.x1 - s.x0 + 1, 0.8, 0.6); });
    TREES.forEach(function (p) {
      box(p.x, p.z, 0.64, 3.2, 0.64);
      out.push({ minX: p.x - 2.3, maxX: p.x + 2.3, minY: 2.6, maxY: 6.2, minZ: p.z - 2.3, maxZ: p.z + 2.3 });
    });
    LAMPS.concat(BANNERS).forEach(function (p) { box(p.x, p.z, 0.4, 5, 0.4); });
    box(TOWER.x, TOWER.z, 3.4, 6.1, 3.4);
    box(SHED.x, SHED.z, 4.2, 2.6, 3.2);
    box(-2.2, 34.9, 0.6, 4.6, 0.6);
    box(2.2, 34.9, 0.6, 4.6, 0.6);
    return out;
  }
  var COLLIDERS = buildColliders();
  var LAYOUT = {
    YARD: YARD, STANDS: STANDS, CRATES: CRATES, BARREL_CLUSTERS: BARREL_CLUSTERS,
    SANDBAGS: SANDBAGS, TREES: TREES, LAMPS: LAMPS, BANNERS: BANNERS,
    TOWER: TOWER, SHED: SHED, COLLIDERS: COLLIDERS
  };

  // ---- helpers ------------------------------------------------------------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function idSeed(id) { return ((id * 9301 + 49297) % 233280) / 233280; }
  // mulberry32, one step: returns [value, newSeed]
  function nextRand(seed) {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return [((t ^ t >>> 14) >>> 0) / 4294967296, seed];
  }
  function lerpAngle(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // Push a circle (x,z,r) out of every AABB collider (2D footprint).
  function resolveCircle(x, z, r) {
    for (var i = 0; i < COLLIDERS.length; i++) {
      var c = COLLIDERS[i];
      var nx = clamp(x, c.minX, c.maxX), nz = clamp(z, c.minZ, c.maxZ);
      var dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-6) {
          var d = Math.sqrt(d2);
          x = nx + dx / d * r; z = nz + dz / d * r;
        } else {
          var px = Math.min(x - c.minX, c.maxX - x), pz = Math.min(z - c.minZ, c.maxZ - z);
          if (px < pz) x = (x - c.minX < c.maxX - x) ? c.minX - r : c.maxX + r;
          else z = (z - c.minZ < c.maxZ - z) ? c.minZ - r : c.maxZ + r;
        }
      }
    }
    x = clamp(x, -YARD + 0.6, YARD - 0.6);
    z = clamp(z, -YARD + 0.6, YARD - 0.6);
    return { x: x, z: z };
  }

  // Ray vs AABB (slab test). Returns nearest t >= 0, or Infinity.
  function rayAABB(ox, oy, oz, dx, dy, dz, b) {
    var tmin = 0, tmax = Infinity;
    var o = [ox, oy, oz], d = [dx, dy, dz];
    var mn = [b.minX, b.minY, b.minZ], mx = [b.maxX, b.maxY, b.maxZ];
    for (var i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return Infinity; }
      else {
        var t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
        if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  }
  // Ray vs sphere. Returns nearest t >= 0, or Infinity.
  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    var lx = cx - ox, ly = cy - oy, lz = cz - oz;
    var tca = lx * dx + ly * dy + lz * dz;
    if (tca < 0) return Infinity;
    var d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    var r2 = r * r;
    if (d2 > r2) return Infinity;
    return tca - Math.sqrt(r2 - d2);
  }

  // ---- state machines -----------------------------------------------------
  // Generic guard-polled machine (raea shape, translated to plain JS):
  // defs[state] = { always:[{to,when}], after:{frames:to}, tick, entry }.
  // At most ONE transition per step; innermost (interrupt) guards first.
  // Actions return a NEW context, never mutate.
  function smStart(state) { return { state: state, frames: 0 }; }
  function smStep(sm, defs, ctx, env) {
    var cur = defs[sm.state] || {};
    var trans = null;
    var i, g;
    // 1. interrupt guards (checked first, from any state)
    if (defs.__interrupt) {
      for (i = 0; i < defs.__interrupt.length; i++) {
        g = defs.__interrupt[i];
        if (g.when(ctx, env)) { trans = g.to; break; }
      }
    }
    // 2. this state's guards, in order
    if (!trans && cur.always) {
      for (i = 0; i < cur.always.length; i++) {
        if (cur.always[i].when(ctx, env)) { trans = cur.always[i].to; break; }
      }
    }
    if (trans) {
      var next = { state: trans, frames: 0 };
      var out = ctx;
      var nd = defs[trans] || {};
      if (nd.entry) out = nd.entry(out, env);
      return { sm: next, ctx: out };
    }
    // 3. tick of the active state
    var out2 = cur.tick ? cur.tick(ctx, env) : ctx;
    var frames = sm.frames + 1;
    // 4. frame-delay transition
    if (cur.after) {
      var keys = Object.keys(cur.after);
      for (i = 0; i < keys.length; i++) {
        if (frames >= parseInt(keys[i], 10)) {
          var to = cur.after[keys[i]];
          var nd2 = defs[to] || {};
          var out3 = nd2.entry ? nd2.entry(out2, env) : out2;
          return { sm: { state: to, frames: 0 }, ctx: out3 };
        }
      }
    }
    return { sm: { state: sm.state, frames: frames }, ctx: out2 };
  }

  // Player locomotion machine: idle / run / air / land / hurt.
  // Aim is an input modifier (not a parallel machine): pose reads sm + aiming.
  var playerDefs = {
    __interrupt: [{ to: 'hurt', when: function (p, env) { return env.damaged && p.sm.state !== 'hurt'; } }],
    idle: {
      tick: function (p, env) { return moveTick(p, env, 0); },
      always: [
        { to: 'air', when: function (p, env) { return env.jumpEdge && p.grounded; } },
        { to: 'run', when: function (p, env) { return env.moving; } }
      ]
    },
    run: {
      tick: function (p, env) { return moveTick(p, env, env.sprint ? SPRINT : WALK); },
      always: [
        { to: 'air', when: function (p, env) { return env.jumpEdge && p.grounded; } },
        { to: 'idle', when: function (p, env) { return !env.moving; } }
      ]
    },
    air: {
      entry: function (p) { return Object.assign({}, p, { vy: JUMP_V, grounded: false }); },
      tick: function (p, env) {
        var q = Object.assign({}, p);
        q.vy -= GRAV * DT;
        q.y += q.vy * DT;
        // air control: keep drifting in the input direction at walk speed
        if (env.moving) {
          var r = resolveCircle(q.x + env.mx * WALK * DT, q.z + env.mz * WALK * DT, PLAYER_R);
          q.x = r.x; q.z = r.z;
          q.moveSpeed = WALK;
        }
        return q;
      },
      always: [{ to: 'land', when: function (p) { return p.y <= 0 && p.vy < 0; } }]
    },
    land: {
      entry: function (p) { return Object.assign({}, p, { y: 0, vy: 0, grounded: true, moveSpeed: 0 }); },
      after: { 12: 'idle' }
    },
    hurt: {
      entry: function (p) { return Object.assign({}, p, { moveSpeed: 0 }); },
      after: { 20: 'idle' }
    }
  };
  function moveTick(p, env, speed) {
    var q = Object.assign({}, p);
    q.aiming = env.aimHeld;
    // phase always advances (slow at rest, so idle breathing moves)
    q.phase += DT * (speed > 0 ? (2.2 + speed * 1.55) : 0.9);
    // aiming (or just fired) turns the body to the camera even standing still
    if (env.aimHeld) q.yaw = lerpAngle(q.yaw, env.faceYaw, Math.min(1, DT * 12));
    if (speed > 0) {
      var r = resolveCircle(q.x + env.mx * speed * DT, q.z + env.mz * speed * DT, PLAYER_R);
      q.x = r.x; q.z = r.z;
      q.moveSpeed = speed;
      // face movement unless aiming/firing (handled by caller via faceYaw)
      q.yaw = lerpAngle(q.yaw, env.faceYaw, Math.min(1, DT * 12));
    } else {
      q.moveSpeed = 0;
    }
    return q;
  }

  // Drone machine: chase -> explode (18f) -> gone.
  var droneDefs = {
    chase: {
      tick: function (d, env) {
        var q = Object.assign({}, d);
        var dx = env.px - q.x, dz = env.pz - q.z;
        var dist = Math.sqrt(dx * dx + dz * dz) || 1;
        q.x += dx / dist * q.speed * DT;
        q.z += dz / dist * q.speed * DT;
        q.bob += DT * 3;
        q.y = 1.7 + Math.sin(q.bob) * 0.25;
        q.rot += DT * 2.2;
        if (q.hitFlashF > 0) q.hitFlashF -= 1;
        return q;
      },
      always: [{ to: 'explode', when: function (d, env) {
        var dx = env.px - d.x, dz = env.pz - d.z;
        return Math.sqrt(dx * dx + dz * dz) < CONTACT_D;
      } }]
    },
    explode: { after: { 18: 'gone' } },
    gone: {}
  };
  // Target machine: rising (12f) -> up -> falling (12f) -> gone.
  var targetDefs = {
    rising: {
      tick: function (t) { var q = Object.assign({}, t); q.yOff = -1.1 + 1.1 * (q.sm.frames + 1) / 12; return q; },
      after: { 12: 'up' }
    },
    up: {
      tick: function (t) { var q = Object.assign({}, t); q.yOff = 0; return q; },
      always: [{ to: 'falling', when: function (t) { return t.sm.frames >= t.upFrames; } }]
    },
    falling: {
      tick: function (t) { var q = Object.assign({}, t); q.yOff = -1.1 * (q.sm.frames + 1) / 12; return q; },
      after: { 12: 'gone' }
    },
    gone: {}
  };

  // ---- camera pose (pure arithmetic; camera.js only copies it) ------------
  function cameraPose(p) {
    var fwdX = Math.sin(p.camYaw), fwdZ = Math.cos(p.camYaw);
    var rightX = Math.cos(p.camYaw), rightZ = -Math.sin(p.camYaw);
    var cp = Math.cos(p.camPitch), sp = Math.sin(p.camPitch);
    var dist = p.aiming ? Math.min(p.camDist, 3.2) : p.camDist;
    var hx = p.x, hy = p.y + 1.62, hz = p.z;
    var dx = hx - fwdX * cp * dist + rightX * 0.75;
    var dy = hy + sp * dist + 0.35;
    var dz = hz - fwdZ * cp * dist + rightZ * 0.75;
    // pull in on the nearest AABB hit along head -> desired
    var vx = dx - hx, vy = dy - hy, vz = dz - hz;
    var full = Math.sqrt(vx * vx + vy * vy + vz * vz);
    var useLen = full;
    if (full > 0.01) {
      var ux = vx / full, uy = vy / full, uz = vz / full;
      var best = Infinity;
      for (var i = 0; i < COLLIDERS.length; i++) {
        var t = rayAABB(hx, hy, hz, ux, uy, uz, COLLIDERS[i]);
        if (t < best) best = t;
      }
      if (best < full) useLen = Math.max(1.1, best - 0.35);
    }
    var k = full > 0.01 ? useLen / full : 1;
    var px = hx + vx * k, py = Math.max(0.55, hy + vy * k), pz = hz + vz * k;
    return {
      x: px, y: py, z: pz,
      lookX: hx + fwdX * 3, lookY: hy + 0.25, lookZ: hz + fwdZ * 3,
      fov: p.aiming ? 52 : 70
    };
  }

  // ---- run construction ----------------------------------------------------
  function freshPlayer() {
    return {
      x: 0, z: 16, y: 0, vy: 0, hp: 100, ammo: MAG, score: 0, wave: 1,
      shots: 0, hits: 0, yaw: Math.PI, camYaw: Math.PI, camPitch: 0.28,
      camDist: 5.2, phase: 0, moveSpeed: 0, grounded: true, aiming: false,
      lastShotF: -1000,
      sm: smStart('idle'), reloadF: 0, fireF: 0, dmgF: 0
    };
  }
  function freshCam(p) {
    var pose = cameraPose(p);
    return {
      x: pose.x, y: pose.y, z: pose.z, snap: true, fov: pose.fov,
      lookX: pose.lookX, lookY: pose.lookY, lookZ: pose.lookZ
    };
  }
  function buildQueue(wave, rng) {
    var w = WAVES[Math.min(wave - 1, WAVES.length - 1)];
    var stands = STANDS.map(function (s, i) { return i; });
    for (var i = stands.length - 1; i > 0; i--) {
      var r = nextRand(rng.seed); rng.seed = r[1];
      var j = Math.floor(r[0] * (i + 1));
      var t = stands[i]; stands[i] = stands[j]; stands[j] = t;
    }
    var q = [];
    for (var k = 0; k < w.targets; k++) q.push({ kind: 'target', stand: stands[k % stands.length] });
    for (var d = 0; d < w.drones; d++) q.push({ kind: 'drone' });
    // interleave (seeded shuffle)
    for (var m = q.length - 1; m > 0; m--) {
      var r2 = nextRand(rng.seed); rng.seed = r2[1];
      var j2 = Math.floor(r2[0] * (m + 1));
      var t2 = q[m]; q[m] = q[j2]; q[j2] = t2;
    }
    return q;
  }
  function initialState() {
    var p = freshPlayer();
    return {
      frame: 0, seed: 20261127, nextId: 1,
      gameSm: smStart('menu'),
      player: p, cam: freshCam(p),
      drones: [], targets: [], queue: [], spawnF: 0, waveActive: false,
      wonFlag: false, elapsedF: 0,
      banner: null, bannerF: 0,
      events: []
    };
  }
  function resetRun(s) {
    var p = freshPlayer();
    var rng = { seed: s.seed };
    var q = buildQueue(1, rng);
    return Object.assign({}, s, {
      player: p, cam: freshCam(p),
      drones: [], targets: [], queue: q, spawnF: 24, waveActive: true,
      wonFlag: false, elapsedF: 0, seed: rng.seed,
      banner: { text: 'WAVE 1' }, bannerF: 108
    });
  }

  // ---- shooting: arithmetic raycast in the step ---------------------------
  function shoot(s, cx) {
    var p = s.player;
    var pose = cameraPose(p);
    var ox = pose.x, oy = pose.y, oz = pose.z;
    var dx = pose.lookX - ox, dy = pose.lookY - oy, dz = pose.lookZ - oz;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= len; dy /= len; dz /= len;
    var best = Infinity, hitKind = null, hitId = -1;
    var i, t;
    for (i = 0; i < s.drones.length; i++) {
      var d = s.drones[i];
      if (d.sm.state === 'explode' || d.sm.state === 'gone') continue;
      t = raySphere(ox, oy, oz, dx, dy, dz, d.x, d.y, d.z, DRONE_R);
      if (t < best) { best = t; hitKind = 'drone'; hitId = d.id; }
    }
    for (i = 0; i < s.targets.length; i++) {
      var tg = s.targets[i];
      if (tg.sm.state === 'gone') continue;
      var b = {
        minX: tg.x - 0.6, maxX: tg.x + 0.6,
        minY: tg.yOff + 0.02, maxY: tg.yOff + 1.18,
        minZ: tg.z - 0.1, maxZ: tg.z + 0.1
      };
      t = rayAABB(ox, oy, oz, dx, dy, dz, b);
      if (t < best) { best = t; hitKind = 'target'; hitId = tg.id; }
    }
    for (i = 0; i < COLLIDERS.length; i++) {
      t = rayAABB(ox, oy, oz, dx, dy, dz, COLLIDERS[i]);
      if (t < best) { best = t; hitKind = null; hitId = -1; }
    }
    var ex, ey, ez;
    if (best === Infinity) { ex = ox + dx * 80; ey = oy + dy * 80; ez = oz + dz * 80; }
    else { ex = ox + dx * best; ey = oy + dy * best; ez = oz + dz * best; }
    return { hitKind: hitKind, hitId: hitId, ex: ex, ey: ey, ez: ez };
  }

  // ---- the playing tick (game machine 'playing' state) ---------------------
  function tickPlaying(s, input, cx) {
    var p = Object.assign({}, s.player);
    var drones = s.drones, targets = s.targets;
    var queue = s.queue, spawnF = s.spawnF;
    var waveActive = s.waveActive;
    var elapsedF = s.elapsedF + 1;
    var bannerF = s.bannerF > 0 ? s.bannerF - 1 : 0;

    // camera orbit / zoom (input deltas are plain numbers)
    p.camYaw -= (input.mouseDX || 0) * 0.0023;
    p.camPitch = clamp(p.camPitch + (input.mouseDY || 0) * 0.002, 0.06, 1.05);
    if (input.wheel) p.camDist = clamp(p.camDist + input.wheel * 0.6, 3, 7);
    p.aiming = !!input.aimHeld;
    if (p.fireF > 0) p.fireF -= 1;
    if (p.reloadF > 0) {
      p.reloadF -= 1;
      if (p.reloadF === 0) { p.ammo = MAG; cx.events.push({ type: 'reloadDone' }); }
    }
    if (p.dmgF > 0) p.dmgF -= 1;
    if (input.reloadEdge && p.reloadF <= 0 && p.ammo < MAG) {
      p.reloadF = RELOAD_F;
      cx.events.push({ type: 'reload' });
    }

    // shooting (hitscan, arithmetic — see shoot())
    if (input.fireHeld && p.fireF <= 0 && p.reloadF <= 0) {
      if (p.ammo <= 0) {
        p.fireF = 15;
        cx.events.push({ type: 'dryFire' });
      } else {
        p.ammo -= 1; p.shots += 1; p.fireF = FIRE_F; p.lastShotF = s.frame;
        p.camPitch = Math.min(1.05, p.camPitch + 0.014);
        var probe = Object.assign({}, s, { player: p });
        var res = shoot(probe, cx);
        cx.events.push({ type: 'shot', ex: res.ex, ey: res.ey, ez: res.ez, hitKind: res.hitKind, hitId: res.hitId });
        if (res.hitKind === 'drone') {
          p.hits += 1;
          drones = drones.map(function (d) {
            if (d.id !== res.hitId) return d;
            var q = Object.assign({}, d, { hp: d.hp - 1, hitFlashF: 4 });
            return q;
          });
          var dead = drones.filter(function (d) { return d.id === res.hitId && d.hp <= 0; });
          if (dead.length) {
            drones = drones.filter(function (d) { return d.id !== res.hitId; });
            p.score += 150;
            cx.events.push({ type: 'droneDie', id: res.hitId });
          } else {
            p.score += 25;
            cx.events.push({ type: 'hit', id: res.hitId });
          }
        } else if (res.hitKind === 'target') {
          p.hits += 1;
          targets = targets.filter(function (t) { return t.id !== res.hitId; });
          p.score += 100;
          cx.events.push({ type: 'targetHit', id: res.hitId });
        }
      }
    }

    // drones: machine step (chase -> explode on contact)
    var damaged = false;
    var nextDrones = [];
    for (var i = 0; i < drones.length; i++) {
      var d = drones[i];
      var before = d.sm.state;
      var r = smStep(d.sm, droneDefs, d, { px: p.x, pz: p.z });
      var d2 = r.ctx;
      if (before !== 'explode' && r.sm.state === 'explode') {
        damaged = true;
        cx.events.push({ type: 'explode', x: d2.x, z: d2.z, id: d2.id });
      }
      if (r.sm.state !== 'gone') nextDrones.push(Object.assign({}, d2, { sm: r.sm }));
    }
    drones = nextDrones;
    if (damaged && p.dmgF <= 0) {
      p.hp -= DRONE_DMG;
      p.dmgF = 36;
      cx.events.push({ type: 'hurt' });
    }

    // targets: machine step (rising -> up -> falling -> gone)
    var nextTargets = [];
    for (var j = 0; j < targets.length; j++) {
      var tg = targets[j];
      var tr = smStep(tg.sm, targetDefs, tg, null);
      if (tr.sm.state !== 'gone') nextTargets.push(Object.assign({}, tr.ctx, { sm: tr.sm }));
    }
    targets = nextTargets;

    // player locomotion machine (movement physics live in its tick)
    var fwdX = Math.sin(p.camYaw), fwdZ = Math.cos(p.camYaw);
    var rightX = Math.cos(p.camYaw), rightZ = -Math.sin(p.camYaw);
    var ix = input.strafe || 0, iz = input.fwd || 0;
    var mx = rightX * ix + fwdX * iz, mz = rightZ * ix + fwdZ * iz;
    var mlen = Math.sqrt(mx * mx + mz * mz);
    if (mlen > 0.01) { mx /= mlen; mz /= mlen; }
    var moving = mlen > 0.01;
    var faceYaw;
    if (p.aiming || (s.frame - p.lastShotF) < 36) faceYaw = p.camYaw;
    else if (moving) faceYaw = Math.atan2(mx, mz);
    else faceYaw = p.yaw;
    var pr = smStep(p.sm, playerDefs, p, {
      moving: moving, sprint: !!input.sprint, jumpEdge: !!input.jumpEdge,
      damaged: damaged && p.dmgF === 36, mx: mx, mz: mz, faceYaw: faceYaw, aimHeld: p.aiming
    });
    p = pr.ctx; p.sm = pr.sm;
    // hurt entry from a same-frame explosion is applied above via damaged;
    // landing sound cues on the transition into 'land'
    if (pr.sm.state === 'land' && s.player.sm.state !== 'land') cx.events.push({ type: 'land' });

    // wave director: staggered spawns from the queue (frames, not seconds)
    if (waveActive && queue.length > 0) {
      spawnF -= 1;
      if (spawnF <= 0) {
        var next = queue[0];
        queue = queue.slice(1);
        if (next.kind === 'drone') {
          var a = nextRand(cx.rng.seed); cx.rng.seed = a[1];
          var b = nextRand(cx.rng.seed); cx.rng.seed = b[1];
          var ang = a[0] * Math.PI * 2;
          var id = s.nextId; cx.nextId = id + 1;
          drones = drones.concat([{
            id: id, x: Math.cos(ang) * 30, z: Math.sin(ang) * 30, y: 1.7,
            hp: 2, speed: 3.4 + b[0] * 1.2, bob: idSeed(id) * 6, rot: 0,
            hitFlashF: 0, sm: smStart('chase')
          }]);
        } else {
          var st = STANDS[next.stand];
          var tid = s.nextId; cx.nextId = tid + 1;
          targets = targets.concat([{
            id: tid, x: st.x, z: st.z, yOff: -1.1, upFrames: 270,
            sm: smStart('rising')
          }]);
          cx.events.push({ type: 'targetPop', id: tid });
        }
        spawnF = 42;
      }
    }

    // wave cleared?
    var wonFlag = false;
    if (waveActive && queue.length === 0 && drones.length === 0 && targets.length === 0) {
      if (p.wave >= 5) {
        wonFlag = true;
      } else {
        p = Object.assign({}, p, { wave: p.wave + 1 });
        queue = buildQueue(p.wave, cx.rng);
        spawnF = 24; waveActive = true;
        cx.events.push({ type: 'wave', wave: p.wave });
        bannerF = 108;
        var banner = { text: 'WAVE ' + p.wave };
        return finishPlaying(s, p, drones, targets, queue, spawnF, waveActive,
          elapsedF, bannerF, banner, wonFlag, cx);
      }
    }
    return finishPlaying(s, p, drones, targets, queue, spawnF, waveActive,
      elapsedF, bannerF, s.banner, wonFlag, cx);
  }
  function finishPlaying(s, p, drones, targets, queue, spawnF, waveActive,
    elapsedF, bannerF, banner, wonFlag, cx) {
    return Object.assign({}, s, {
      player: p, drones: drones, targets: targets, queue: queue,
      spawnF: spawnF, waveActive: waveActive, elapsedF: elapsedF,
      bannerF: bannerF, banner: banner, wonFlag: wonFlag,
      seed: cx.rng.seed, nextId: cx.nextId
    });
  }

  // ---- game machine: menu / playing / paused / won / over ------------------
  var gameDefs = {
    menu: {
      tick: function (s, env) {
        // slow menu orbit, in frames (draw reads camYaw from state)
        var p = Object.assign({}, s.player, { camYaw: s.player.camYaw + 0.002 });
        return Object.assign({}, s, { player: p });
      },
      always: [{ to: 'playing', when: function (s, env) { return !!env.input.startEdge; } }]
    },
    playing: {
      entry: function (s, env) {
        // entering from menu/won/over (re)starts a fresh run
        if (env.from === 'menu' || env.from === 'won' || env.from === 'over') {
          var r = resetRun(s);
          r.events = s.events;
          return r;
        }
        return s; // resume from pause keeps the run
      },
      tick: function (s, env) { return tickPlaying(s, env.input, env.cx); },
      always: [
        { to: 'paused', when: function (s, env) { return !!env.input.pauseEdge; } },
        { to: 'won', when: function (s) { return s.wonFlag; } },
        { to: 'over', when: function (s) { return s.player.hp <= 0; } }
      ]
    },
    paused: {
      always: [{ to: 'playing', when: function (s, env) { return !!env.input.resumeEdge; } }]
    },
    won: {
      entry: function (s) { s.events.push({ type: 'win' }); return s; },
      always: [{ to: 'playing', when: function (s, env) { return !!env.input.startEdge; } }]
    },
    over: {
      entry: function (s) { s.events.push({ type: 'lose' }); return s; },
      always: [{ to: 'playing', when: function (s, env) { return !!env.input.startEdge; } }]
    }
  };

  function step(s, input) {
    input = input || {};
    var cx = { events: [], rng: { seed: s.seed }, nextId: s.nextId };
    var s0 = Object.assign({}, s, { frame: s.frame + 1, events: cx.events });
    var from = s0.gameSm.state;
    // game machine step; its ctx IS the whole state
    var g = smStep(s0.gameSm, gameDefs, s0, { input: input, from: from, cx: cx });
    var out = g.ctx;
    out.gameSm = g.sm;
    out.events = cx.events;
    out.seed = cx.rng.seed;
    out.nextId = cx.nextId;
    // camera pose (smoothed inside the fold; snap on transitions)
    var pose = cameraPose(out.player);
    var snap = g.sm.state !== from || out.cam.snap;
    var k = snap ? 1 : Math.min(1, 7 * DT);
    out.cam = {
      x: out.cam.x + (pose.x - out.cam.x) * k,
      y: out.cam.y + (pose.y - out.cam.y) * k,
      z: out.cam.z + (pose.z - out.cam.z) * k,
      snap: false,
      fov: pose.fov,
      lookX: pose.lookX, lookY: pose.lookY, lookZ: pose.lookZ
    };
    if (snap) { out.cam.x = pose.x; out.cam.y = pose.y; out.cam.z = pose.z; }
    return out;
  }

  // ---- debug / staging helpers (pure; used by stage.js only) --------------
  function debugSpawnDrone(s, x, z, y) {
    var id = s.nextId;
    var d = {
      id: id, x: x, z: z, y: y || 1.7, hp: 2, speed: 0,
      bob: idSeed(id) * 6, rot: 0, hitFlashF: 0, sm: smStart('chase')
    };
    return Object.assign({}, s, { drones: s.drones.concat([d]), nextId: id + 1 });
  }
  function debugSetCam(s, yaw, pitch, dist) {
    var p = Object.assign({}, s.player, { camYaw: yaw, camPitch: pitch, camDist: dist });
    var pose = cameraPose(p);
    return Object.assign({}, s, {
      player: p,
      cam: { x: pose.x, y: pose.y, z: pose.z, snap: true, fov: pose.fov, lookX: pose.lookX, lookY: pose.lookY, lookZ: pose.lookZ }
    });
  }
  function debugSetPlayer(s, x, z) {
    var p = Object.assign({}, s.player, { x: x, z: z });
    return Object.assign({}, s, { player: p });
  }
  function debugEnd(s, won) {
    return Object.assign({}, s, {
      gameSm: { state: won ? 'won' : 'over', frames: 0 },
      events: [{ type: won ? 'win' : 'lose' }]
    });
  }

  return {
    FPS: FPS, DT: DT, MAG: MAG, WAVES: WAVES, LAYOUT: LAYOUT,
    COLLIDERS: COLLIDERS, YARD: YARD,
    initialState: initialState, step: step, resetRun: resetRun,
    cameraPose: cameraPose, resolveCircle: resolveCircle,
    idSeed: idSeed, smStart: smStart,
    debugSpawnDrone: debugSpawnDrone, debugSetCam: debugSetCam,
    debugSetPlayer: debugSetPlayer, debugEnd: debugEnd
  };
});
