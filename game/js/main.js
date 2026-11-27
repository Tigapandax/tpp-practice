// Rearguard — game core: renderer, state machine, input, camera-relative
// movement, hitscan shooting, waves and scoring. Vanilla JS + Three.js r149.
(function () {
  var MAG = 12, RELOAD_TIME = 1.1, FIRE_CD = 0.16;
  var WALK_SPEED = 6, SPRINT_SPEED = 9.5, JUMP_V = 8.5, GRAVITY = 24;

  var renderer, scene, camera;
  var character, camCtl, enemies;
  var state = 'menu'; // menu | playing | paused | over
  var keys = {};
  var camYaw = Math.PI, camPitch = 0.28, camDist = 5.2;
  var aiming = false, firing = false, lastFiredAt = -10;
  var fireTimer = 0, reloadTimer = 0, dmgCooldown = 0, elapsed = 0;

  var player = {
    pos: null, velY: 0, grounded: true, hp: 100,
    ammo: MAG, score: 0, wave: 1, shots: 0, hits: 0
  };
  var moveDir = { x: 0, z: 0 };
  var moveSpeed = 0;
  var tracers = [];
  var raycaster = new THREE.Raycaster();
  var screenCenter = new THREE.Vector2(0, 0);
  var clock = new THREE.Clock();

  function lerpAngle(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function init() {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.getElementById('app').appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 300);
    window.RGWorld.build(scene);
    character = window.RGCharacter.create(scene);
    camCtl = window.RGThirdPersonCamera.create(camera);
    enemies = window.RGEnemies.create(scene);

    player.pos = new THREE.Vector3(0, 0, 16);
    character.group.position.copy(player.pos);
    character.setYaw(camYaw);

    bindInput();
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Idle menu backdrop: character standing in the yard, slow orbit.
    camCtl.snap();
    renderer.setAnimationLoop(tick);
  }

  function bindInput() {
    window.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (e.code === 'KeyR') startReload();
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });
    document.addEventListener('mousemove', function (e) {
      if (document.pointerLockElement !== renderer.domElement) return;
      camYaw -= e.movementX * 0.0023;
      camPitch = Math.max(0.06, Math.min(1.05, camPitch + e.movementY * 0.002));
    });
    document.addEventListener('wheel', function (e) {
      if (state !== 'playing') return;
      camDist = Math.max(3, Math.min(7, camDist + Math.sign(e.deltaY) * 0.6));
    }, { passive: true });
    renderer.domElement.addEventListener('mousedown', function (e) {
      if (state !== 'playing') return;
      if (e.button === 0) firing = true;
      if (e.button === 2) aiming = true;
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button === 0) firing = false;
      if (e.button === 2) aiming = false;
    });
    renderer.domElement.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('pointerlockchange', function () {
      if (state === 'playing' && document.pointerLockElement !== renderer.domElement) pauseGame();
    });
    document.getElementById('screen-start').addEventListener('click', function () { startGame(); });
    document.getElementById('screen-pause').addEventListener('click', function () { resumeGame(); });
    document.getElementById('screen-end').addEventListener('click', function () { startGame(); });
  }

  function lockPointer() {
    try {
      var p = renderer.domElement.requestPointerLock();
      // Headless / denied: requestPointerLock returns a rejected promise in
      // newer Chrome — swallow it so it never surfaces as a page error.
      if (p && p.catch) p.catch(function () { /* pointer lock unavailable */ });
    } catch (e) { /* headless */ }
  }

  function startGame() {
    window.RGSound.unlock();
    enemies.clearAll();
    player.pos.set(0, 0, 16);
    player.velY = 0; player.grounded = true;
    player.hp = 100; player.ammo = MAG; player.score = 0;
    player.wave = 1; player.shots = 0; player.hits = 0;
    elapsed = 0; reloadTimer = 0; firing = false; aiming = false;
    camYaw = Math.PI; camPitch = 0.28; camDist = 5.2;
    character.setYaw(camYaw);
    camCtl.unsnap();
    state = 'playing';
    window.RGHud.showScreen(null);
    window.RGHud.showHud(true);
    window.RGHud.banner('WAVE 1');
    window.RGSound.wave();
    enemies.startWave(1, player.pos);
    lockPointer();
    updateHud();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    firing = false; aiming = false;
    window.RGHud.showScreen('screen-pause');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    window.RGHud.showScreen(null);
    lockPointer();
  }

  function endGame(won) {
    state = 'over';
    firing = false; aiming = false;
    if (document.pointerLockElement) document.exitPointerLock();
    window.RGHud.showHud(false);
    var acc = player.shots > 0 ? Math.round(player.hits / player.shots * 100) : 0;
    window.RGHud.endScreen(won, { score: player.score, waves: won ? 5 : player.wave, accuracy: acc, time: elapsed, shots: player.shots, hits: player.hits });
    if (won) window.RGSound.win(); else window.RGSound.lose();
  }

  function startReload() {
    if (state !== 'playing' || reloadTimer > 0 || player.ammo === MAG) return;
    reloadTimer = RELOAD_TIME;
    window.RGSound.reload();
  }

  function shoot() {
    if (reloadTimer > 0) return;
    if (player.ammo <= 0) { window.RGSound.dryFire(); fireTimer = 0.25; return; }
    player.ammo -= 1;
    player.shots += 1;
    fireTimer = FIRE_CD;
    lastFiredAt = performance.now() / 1000;
    character.flashMuzzle();
    window.RGSound.shot();
    camPitch = Math.min(1.05, camPitch + 0.014);

    raycaster.setFromCamera(screenCenter, camera);
    var targets = enemies.shootables().concat(window.RGWorld.obstacleMeshes);
    var hits = raycaster.intersectObjects(targets, false);
    var end = new THREE.Vector3();
    if (hits.length > 0) end.copy(hits[0].point);
    else { raycaster.ray.at(80, end); }
    addTracer(character.muzzleWorld(), end);

    if (hits.length > 0) {
      var h = hits[0];
      var ud = h.object.userData;
      if (ud && ud.kind === 'drone') {
        player.hits += 1;
        player.score += enemies.hitDrone(ud.ref);
        window.RGHud.hitmarker();
        window.RGSound.hit();
      } else if (ud && ud.kind === 'target') {
        player.hits += 1;
        player.score += enemies.hitTarget(ud.ref);
        window.RGHud.hitmarker();
        window.RGSound.hit();
      }
    }
    updateHud();
  }

  function addTracer(from, to) {
    var geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    var line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 }));
    scene.add(line);
    tracers.push({ line: line, life: 0.07 });
  }

  function onPlayerHit(dmg) {
    if (dmgCooldown > 0 || state !== 'playing') return;
    dmgCooldown = 0.6;
    player.hp -= dmg;
    window.RGHud.damage();
    window.RGSound.hurt();
    updateHud();
    if (player.hp <= 0) { player.hp = 0; endGame(false); }
  }

  function updateHud() {
    window.RGHud.update({ score: player.score, wave: player.wave, time: elapsed, hp: player.hp, ammo: player.ammo, mag: MAG });
  }

  function tick() {
    var dt = Math.min(0.05, clock.getDelta());
    if (state === 'playing') {
      elapsed += dt;
      if (fireTimer > 0) fireTimer -= dt;
      if (reloadTimer > 0) { reloadTimer -= dt; if (reloadTimer <= 0) player.ammo = MAG; }
      if (dmgCooldown > 0) dmgCooldown -= dt;
      if (firing && fireTimer <= 0) shoot();

      // Camera-relative movement
      var fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
      var rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
      var ix = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
      var iz = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      var mx = rightX * ix + fwdX * iz;
      var mz = rightZ * ix + fwdZ * iz;
      var len = Math.hypot(mx, mz);
      var sprinting = keys['ShiftLeft'] || keys['ShiftRight'];
      var speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
      if (len > 0.01) {
        mx /= len; mz /= len;
        var res = window.RGWorld.resolveCircle(player.pos.x + mx * speed * dt, player.pos.z + mz * speed * dt, 0.5);
        player.pos.x = res.x; player.pos.z = res.z;
        moveDir.x = mx; moveDir.z = mz;
        moveSpeed = speed;
      } else {
        moveSpeed = 0;
      }
      // Staged screenshot mode: freeze the character's gait (see stage.js).
      if (window.RGGame.stage && window.RGGame.stage.moveSpeed != null) moveSpeed = window.RGGame.stage.moveSpeed;
      // Jump / gravity
      if (keys['Space'] && player.grounded) { player.velY = JUMP_V; player.grounded = false; }
      player.velY -= GRAVITY * dt;
      player.pos.y += player.velY * dt;
      if (player.pos.y <= 0) { player.pos.y = 0; player.velY = 0; player.grounded = true; }

      // Character faces aim direction while aiming/firing, else movement dir
      var now = performance.now() / 1000;
      var faceYaw;
      if (aiming || now - lastFiredAt < 0.6) faceYaw = camYaw;
      else if (moveSpeed > 0.4) faceYaw = Math.atan2(moveDir.x, moveDir.z);
      else faceYaw = character.getYaw();
      character.setYaw(lerpAngle(character.getYaw(), faceYaw, Math.min(1, dt * 12)));
      character.group.position.copy(player.pos);
      character.update(dt, moveSpeed, aiming, player.grounded);

      enemies.update(dt, player.pos, onPlayerHit);
      if (enemies.waveDone()) {
        if (player.wave >= 5) { endGame(true); }
        else {
          player.wave += 1;
          window.RGHud.banner('WAVE ' + player.wave);
          window.RGSound.wave();
          enemies.startWave(player.wave, player.pos);
        }
      }

      // Aim FOV: zoom in slightly while aiming
      var targetFov = aiming ? 52 : 70;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
        camera.updateProjectionMatrix();
      }
      updateHud();
    }

    // Camera always follows (menu backdrop orbits slowly)
    var headPos = character.headWorld();
    if (state === 'menu') {
      var t = performance.now() * 0.00012;
      camCtl.update(dt, headPos, Math.PI + Math.sin(t) * 0.7, 0.3, 6.5, false);
    } else {
      camCtl.update(dt, headPos, camYaw, camPitch, camDist, aiming);
    }

    // Tracer fade
    for (var i = tracers.length - 1; i >= 0; i--) {
      tracers[i].life -= dt;
      if (tracers[i].life <= 0) {
        scene.remove(tracers[i].line);
        tracers[i].line.geometry.dispose();
        tracers.splice(i, 1);
      }
    }

    renderer.render(scene, camera);
  }

  window.RGGame = {
    init: init,
    get state() { return state; },
    set state(s) { state = s; },
    player: player,
    get camYaw() { return camYaw; },
    set camYaw(v) { camYaw = v; },
    get camPitch() { return camPitch; },
    set camPitch(v) { camPitch = v; },
    get camDist() { return camDist; },
    set camDist(v) { camDist = v; },
    get aiming() { return aiming; },
    set aiming(v) { aiming = v; },
    character: null, // set in init below
    enemies: null,
    camCtl: null,
    scene: null,
    camera: null,
    startGame: startGame,
    updateHud: updateHud
  };

  init();
  window.RGGame.character = character;
  window.RGGame.enemies = enemies;
  window.RGGame.camCtl = camCtl;
  window.RGGame.scene = scene;
  window.RGGame.camera = camera;
})();
