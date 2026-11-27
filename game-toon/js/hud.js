// Rearguard — HUD: DOM score/wave/timer/health/ammo, crosshair, hitmarker,
// damage vignette and wave banners. Opaque panels over the 3D (raea: never
// partly-transparent page elements over 3D where it matters). Flash
// timings are counted in FRAMES via tick(), called once per rendered frame.
(function () {
  function el(id) { return document.getElementById(id); }
  var hitF = 0, dmgF = 0;

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  window.RGHud = {
    showHud: function (show) {
      el('hud').style.display = show ? 'block' : 'none';
      el('crosshair').style.display = show ? 'block' : 'none';
    },
    update: function (s) {
      el('hud-score').textContent = s.score;
      el('hud-wave').textContent = 'WAVE ' + s.wave + ' / 5';
      el('hud-timer').textContent = fmtTime(s.time);
      el('hud-hp').textContent = Math.max(0, Math.round(s.hp));
      var fill = el('healthfill');
      fill.style.width = Math.max(0, s.hp) + '%';
      fill.style.background = s.hp > 50 ? 'linear-gradient(90deg,#37d67a,#a3e635)' :
        s.hp > 25 ? 'linear-gradient(90deg,#f5a623,#ffd166)' : 'linear-gradient(90deg,#e23b3b,#ff7a7a)';
      el('hud-ammo').textContent = s.ammo + ' / ' + s.mag;
      var b = el('banner');
      if (s.bannerF > 0 && s.banner) {
        b.textContent = s.banner.text;
        b.style.display = 'block';
      } else {
        b.style.display = 'none';
      }
    },
    tick: function () {
      if (hitF > 0) { hitF -= 1; if (hitF <= 0) el('hitmarker').style.display = 'none'; }
      if (dmgF > 0) { dmgF -= 1; if (dmgF <= 0) el('vignette').style.display = 'none'; }
    },
    hitmarker: function () {
      el('hitmarker').style.display = 'block';
      hitF = 7; // ~120ms at 60fps
    },
    damage: function () {
      el('vignette').style.display = 'block';
      dmgF = 16; // ~260ms at 60fps
    },
    showScreen: function (name) {
      ['screen-start', 'screen-pause', 'screen-end'].forEach(function (id) {
        el(id).style.display = id === name ? 'flex' : 'none';
      });
    },
    endScreen: function (won, stats) {
      el('end-title').textContent = won ? 'YOU WIN' : 'OVERRUN';
      el('end-sub').textContent = won ? 'The yard is yours. All 5 waves cleared.' : 'The drones took the yard. Try again.';
      el('end-stats').innerHTML =
        'Score <b>' + stats.score + '</b> &nbsp;·&nbsp; Waves <b>' + stats.waves + '/5</b><br>' +
        'Accuracy <b>' + stats.accuracy + '%</b> &nbsp;·&nbsp; Time <b>' + fmtTime(stats.time) + '</b><br>' +
        'Shots <b>' + stats.shots + '</b> &nbsp;·&nbsp; Hits <b>' + stats.hits + '</b>';
      this.showScreen('screen-end');
    }
  };
})();
