// Rearguard — game shell: renderer, input collection, fixed-rate loop.
// Architecture (raea Layer 1): input is collected into a PLAIN object each
// frame; the pure step RGState.step(state, input) advances the game at a
// fixed 60 steps/s (accumulator, delays in frames); every frame the scene
// is DRAWN from the state — meshes never hold state. Sound/HUD cue on the
// step's per-frame events and on game-machine transitions.
(function () {
  var MAG = 12;
  var STEP = 1 / 60;

  var renderer, scene, camera;
  var character, camCtl, enemies;
  var state = window.RGState.initialState();
  var keys = {};
  var firing = false, aiming = false;
  var mouseDX = 0, mouseDY = 0, wheelAcc = 0;
  var edges = {}; // one-shot edges, consumed by the next step
  var tracers = []; // draw-side only: {line, lifeF}
  var clock = new THREE.Clock();
  var acc = 0;
  var prevGame = 'menu';

  function init() {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // r149: outputEncoding, not outputColorSpace (r152+)
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.65;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('app').appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 300);
    window.RGWorld.build(scene);
    character = window.RGCharacter.create(scene);
    camCtl = window.RGThirdPersonCamera.create(camera);
    enemies = window.RGEnemies.create(scene);

    bindInput();
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    renderer.setAnimationLoop(tick);
  }

  function bindInput() {
    window.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (e.code === 'KeyR') edges.reloadEdge = true;
      if (e.code === 'Space') { edges.jumpEdge = true; e.preventDefault(); }
      if (e.code === 'Escape' && state.gameSm.state === 'playing') edges.pauseEdge = true;
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });
    document.addEventListener('mousemove', function (e) {
      if (document.pointerLockElement !== renderer.domElement) return;
      mouseDX += e.movementX;
      mouseDY += e.movementY;
    });
    document.addEventListener('wheel', function (e) {
      if (state.gameSm.state !== 'playing') return;
      wheelAcc += Math.sign(e.deltaY);
    }, { passive: true });
    renderer.domElement.addEventListener('mousedown', function (e) {
      if (state.gameSm.state !== 'playing') return;
      if (e.button === 0) firing = true;
      if (e.button === 2) aiming = true;
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button === 0) firing = false;
      if (e.button === 2) aiming = false;
    });
    renderer.domElement.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('pointerlockchange', function () {
      if (state.gameSm.state === 'playing' && document.pointerLockElement !== renderer.domElement) {
        edges.pauseEdge = true;
      }
    });
    document.getElementById('screen-start').addEventListener('click', function () { startGame(); });
    document.getElementById('screen-pause').addEventListener('click', function () { resumeGame(); });
    document.getElementById('screen-end').addEventListener('click', function () { startGame(); });
  }

  function lockPointer() {
    try {
      var p = renderer.domElement.requestPointerLock();
      if (p && p.catch) p.catch(function () { /* pointer lock unavailable */ });
    } catch (e) { /* headless */ }
  }

  function startGame() {
    window.RGSound.unlock();
    firing = false; aiming = false;
    edges.startEdge = true;
    lockPointer();
  }

  function resumeGame() {
    if (state.gameSm.state !== 'paused') return;
    edges.resumeEdge = true;
    lockPointer();
  }

  // Build the plain input snapshot for one step. Edges + mouse deltas are
  // consumed by the first substep and cleared.
  function buildInput(first) {
    var stage = window.RGGame.stage;
    var fwd = 0, strafe = 0;
    if (stage) {
      fwd = stage.fwd || 0; strafe = stage.strafe || 0;
    } else {
      strafe = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
      fwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    }
    var input = {
      fwd: fwd, strafe: strafe,
      sprint: !!(keys['ShiftLeft'] || keys['ShiftRight']),
      jumpEdge: first && !!edges.jumpEdge,
      reloadEdge: first && !!edges.reloadEdge,
      fireHeld: firing, aimHeld: aiming,
      mouseDX: first ? mouseDX : 0,
      mouseDY: first ? mouseDY : 0,
      wheel: first ? wheelAcc : 0,
      startEdge: first && !!edges.startEdge,
      pauseEdge: first && !!edges.pauseEdge,
      resumeEdge: first && !!edges.resumeEdge
    };
    if (first) {
      edges = {};
      mouseDX = 0; mouseDY = 0; wheelAcc = 0;
    }
    return input;
  }

  // Events from the step -> SFX / HUD / tracers (transition cues only).
  function handleEvents(events) {
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      switch (ev.type) {
        case 'shot':
          character.flashMuzzle();
          window.RGSound.shot(window.RGState.idSeed(state.frame));
          addTracer(character.muzzleWorld(), new THREE.Vector3(ev.ex, ev.ey, ev.ez));
          break;
        case 'hit':
          window.RGHud.hitmarker();
          window.RGSound.hit(window.RGState.idSeed(ev.id || 1));
          break;
        case 'targetHit':
          window.RGHud.hitmarker();
          window.RGSound.hit(0.7);
          break;
        case 'droneDie':
          window.RGHud.hitmarker();
          window.RGSound.droneDie();
          break;
        case 'targetPop':
          window.RGSound.targetPop();
          break;
        case 'explode':
          window.RGSound.explode();
          break;
        case 'hurt':
          window.RGHud.damage();
          window.RGSound.hurt();
          break;
        case 'land':
          window.RGSound.land();
          break;
        case 'reload':
          window.RGSound.reload();
          break;
        case 'dryFire':
          window.RGSound.dryFire();
          break;
        case 'wave':
          window.RGSound.wave();
          break;
        case 'win':
          window.RGSound.win();
          break;
        case 'lose':
          window.RGSound.lose();
          break;
      }
    }
  }

  // Game-machine transitions -> screens (menu/playing/paused/won/over).
  function handleGameTransition(prev, next) {
    if (prev === next) return;
    var p = state.player;
    if (next === 'playing') {
      window.RGHud.showScreen(null);
      window.RGHud.showHud(true);
      if (prev === 'menu' || prev === 'won' || prev === 'over') window.RGSound.wave();
    } else if (next === 'paused') {
      firing = false; aiming = false;
      window.RGHud.showScreen('screen-pause');
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (next === 'menu') {
      window.RGHud.showHud(false);
      window.RGHud.showScreen('screen-start');
    } else if (next === 'won' || next === 'over') {
      firing = false; aiming = false;
      if (document.pointerLockElement) document.exitPointerLock();
      window.RGHud.showHud(false);
      var acc = p.shots > 0 ? Math.round(p.hits / p.shots * 100) : 0;
      window.RGHud.endScreen(next === 'won', {
        score: p.score, waves: next === 'won' ? 5 : p.wave, accuracy: acc,
        time: state.elapsedF / 60, shots: p.shots, hits: p.hits
      });
    }
  }

  function addTracer(from, to) {
    var geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    var line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 }));
    scene.add(line);
    tracers.push({ line: line, lifeF: 4 });
  }

  function updateHud() {
    var p = state.player;
    var gs = state.gameSm.state;
    window.RGHud.update({
      score: p.score, wave: p.wave, time: state.elapsedF / 60,
      hp: p.hp, ammo: p.ammo, mag: MAG,
      // no wave banner over the end screens
      bannerF: (gs === 'won' || gs === 'over') ? 0 : state.bannerF, banner: state.banner
    });
  }

  function tick() {
    var dt = Math.min(0.1, clock.getDelta());
    acc += dt;
    var n = 0;
    while (acc >= STEP && n < 5) {
      var input = buildInput(n === 0);
      var prevGame = state.gameSm.state;
      state = window.RGState.step(state, input);
      handleEvents(state.events);
      handleGameTransition(prevGame, state.gameSm.state);
      acc -= STEP;
      n++;
    }
    if (n === 5) acc = 0; // spiral guard: drop backlog, never spiral

    // Draw everything from the state, every frame.
    character.draw(state.player);
    enemies.sync(state);
    camCtl.apply(state);
    window.RGSound.tick(state.frame);
    window.RGHud.tick();
    updateHud();

    for (var i = tracers.length - 1; i >= 0; i--) {
      tracers[i].lifeF -= 1;
      if (tracers[i].lifeF <= 0) {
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
    setState: function (s) { state = s; },
    get player() { return state.player; },
    get camYaw() { return state.player.camYaw; },
    get camPitch() { return state.player.camPitch; },
    get camDist() { return state.player.camDist; },
    get aiming() { return state.player.aiming; },
    set aiming(v) { aiming = v; },
    stage: null, // staging override {fwd, strafe} set by stage.js
    character: null,
    enemies: null,
    camCtl: null,
    scene: null,
    camera: null,
    startGame: startGame,
    resumeGame: resumeGame,
    debugSpawnDrone: function (x, z, y) {
      state = window.RGState.debugSpawnDrone(state, x, z, y);
    },
    debugSetCam: function (yaw, pitch, dist) {
      state = window.RGState.debugSetCam(state, yaw, pitch, dist);
    },
    debugSetPlayer: function (x, z) {
      state = window.RGState.debugSetPlayer(state, x, z);
    },
    debugEnd: function (won) {
      state = window.RGState.debugEnd(state, won);
      var p = state.player;
      var acc = p.shots > 0 ? Math.round(p.hits / p.shots * 100) : 0;
      window.RGHud.showHud(false);
      window.RGHud.endScreen(won, {
        score: p.score, waves: won ? 5 : p.wave, accuracy: acc,
        time: state.elapsedF / 60, shots: p.shots, hits: p.hits
      });
    }
  };

  init();
  window.RGGame.character = character;
  window.RGGame.enemies = enemies;
  window.RGGame.camCtl = camCtl;
  window.RGGame.scene = scene;
  window.RGGame.camera = camera;
})();
