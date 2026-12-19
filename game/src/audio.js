// Procedural WebAudio: radial engine hum, scoop rush, drop whoosh. No assets.
export function makeAudio() {
  let ctx = null, engine = null, muted = false;
  function ensure() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sawtooth"; osc.frequency.value = 62; gain.gain.value = 0.0;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.value = 420;
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start();
      engine = { osc, gain };
    } catch { ctx = null; }
  }
  function noiseBurst(seconds, freq, level) {
    if (!ctx || muted) return;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass"; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = level;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }
  return {
    unlock() { ensure(); if (ctx && ctx.state === "suspended") ctx.resume(); },
    toggleMute() { muted = !muted; return muted; },
    update(throttle, scooping) {
      if (!engine) return;
      engine.osc.frequency.value = 52 + throttle * 58;
      engine.gain.gain.value = muted ? 0 : 0.028 + throttle * 0.03 + (scooping ? 0.02 : 0);
    },
    drop() { noiseBurst(0.9, 700, 0.16); },
    splash() { noiseBurst(0.5, 1400, 0.12); },
    alarm() { noiseBurst(0.25, 1900, 0.08); },
  };
}
