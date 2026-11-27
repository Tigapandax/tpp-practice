// Rearguard — synthesised WebAudio sound effects, no audio files.
(function () {
  var ctx = null;
  function ac() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, dur, type, vol, slideTo) {
    var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), c.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(c.destination);
    o.start(); o.stop(c.currentTime + dur);
  }
  function noise(dur, vol, lowpass) {
    var c = ac(); if (!c) return;
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass || 1200;
    var g = c.createGain(); g.gain.setValueAtTime(vol || 0.2, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start();
  }
  window.RGSound = {
    unlock: function () { ac(); },
    shot: function () { noise(0.09, 0.22, 2600); tone(190, 0.08, 'square', 0.10, 60); },
    dryFire: function () { tone(1200, 0.04, 'square', 0.05); },
    reload: function () { tone(500, 0.06, 'square', 0.07); setTimeout(function () { tone(750, 0.06, 'square', 0.07); }, 160); },
    hit: function () { tone(880, 0.06, 'sine', 0.14, 660); },
    targetPop: function () { tone(520, 0.1, 'triangle', 0.12, 980); },
    droneDie: function () { noise(0.22, 0.2, 900); tone(320, 0.2, 'sawtooth', 0.10, 50); },
    explode: function () { noise(0.4, 0.3, 500); tone(90, 0.35, 'sine', 0.22, 30); },
    hurt: function () { tone(140, 0.18, 'sawtooth', 0.16, 70); },
    wave: function () { tone(440, 0.12, 'triangle', 0.12); setTimeout(function () { tone(660, 0.16, 'triangle', 0.12); }, 130); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.22, 'triangle', 0.13); }, i * 140); }); },
    lose: function () { [400, 340, 280, 190].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, 'sawtooth', 0.10); }, i * 160); }); }
  };
})();
