// Auto-player simulation for Rearguard (Node, same pure step as the browser).
// Aimer bot: closed-loop aim — each frame it reads the state's camera pose,
// compares the actual shot-ray direction with the direction to the nearest
// entity, and corrects camYaw/camPitch proportionally (like a human using
// the crosshair). Idle bot: stands still, never fires (losable?).
const RG = require('../game/js/state.js');

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function nearestTarget(s) {
  const p = s.player;
  let best = null, bd = Infinity;
  for (const d of s.drones) {
    if (d.sm.state === 'explode' || d.sm.state === 'gone') continue;
    const dx = d.x - p.x, dz = d.z - p.z, dist = Math.hypot(dx, dz);
    if (dist < bd) { bd = dist; best = { x: d.x, y: d.y, z: d.z, kind: 'drone' }; }
  }
  for (const t of s.targets) {
    if (t.sm.state === 'gone') continue;
    const dx = t.x - p.x, dz = t.z - p.z, dist = Math.hypot(dx, dz);
    if (dist < bd) { bd = dist; best = { x: t.x, y: t.yOff + 0.6, z: t.z, kind: 'target' }; }
  }
  return best;
}

function runBot(mode, maxFrames) {
  let s = RG.initialState();
  s = RG.step(s, { startEdge: true });
  let frames = 0;
  const log = [];
  let prevWave = 1;
  while (frames < maxFrames) {
    const p = s.player;
    const input = { fwd: 0, strafe: 0, sprint: false, fireHeld: false, aimHeld: false };
    if (mode === 'aimer' && s.gameSm.state === 'playing') {
      const t = nearestTarget(s);
      if (t) {
        const pose = RG.cameraPose(p);
        const dx = pose.lookX - pose.x, dy = pose.lookY - pose.y, dz = pose.lookZ - pose.z;
        const dl = Math.hypot(dx, dy, dz);
        const dirYaw = Math.atan2(dx / dl, dz / dl);
        const dirPitch = Math.asin(dy / dl);
        const ex = t.x - pose.x, ey = t.y - pose.y, ez = t.z - pose.z;
        const el = Math.hypot(ex, ey, ez);
        const desYaw = Math.atan2(ex / el, ez / el);
        const desPitch = Math.asin(ey / el);
        const yawErr = wrap(desYaw - dirYaw);
        const pitchErr = desPitch - dirPitch;
        // camYaw -= mouseDX*0.0023 ; camPitch += mouseDY*0.002
        input.mouseDX = Math.max(-1500, Math.min(1500, -yawErr / 0.0023 * 0.7));
        input.mouseDY = Math.max(-1500, Math.min(1500, -pitchErr / 0.002 * 0.7));
        input.aimHeld = true;
        input.fireHeld = Math.abs(yawErr) < 0.02 && Math.abs(pitchErr) < 0.02;
      }
      if (p.ammo === 0 && p.reloadF <= 0) input.reloadEdge = true;
    }
    const before = s.gameSm.state;
    s = RG.step(s, input);
    frames++;
    if (s.gameSm.state !== before) log.push(`f${frames}: ${before} -> ${s.gameSm.state} (wave ${s.player.wave}, hp ${s.player.hp}, score ${s.player.score})`);
    if (s.player.wave !== prevWave) { log.push(`f${frames}: WAVE ${s.player.wave} (hp ${s.player.hp}, score ${s.player.score})`); prevWave = s.player.wave; }
    if (s.gameSm.state === 'won' || s.gameSm.state === 'over') break;
  }
  return { mode, frames, game: s.gameSm.state, wave: s.player.wave, hp: s.player.hp, score: s.player.score, shots: s.player.shots, hits: s.player.hits, log };
}

for (const mode of ['aimer', 'idle']) {
  const r = runBot(mode, 60 * 600);
  console.log(`\n== ${mode} ==`);
  console.log(`frames=${r.frames} (${(r.frames / 60).toFixed(1)}s) game=${r.game} wave=${r.wave} hp=${r.hp} score=${r.score} shots=${r.shots} hits=${r.hits} acc=${r.shots ? Math.round(r.hits / r.shots * 100) : 0}%`);
  r.log.slice(0, 20).forEach(l => console.log('  ' + l));
  if (r.log.length > 20) console.log(`  ... (${r.log.length - 20} more transitions)`);
}
