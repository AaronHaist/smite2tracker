/**
 * The rank change sounds, made with Web Audio (no sound files).
 * Rank up: a deep boom and a rising whoosh, then a brass fanfare ("da-da-da-DAAA") on a
 * big major chord with a sparkle on top. Rank down: a sad trombone, "whomp whomp whomp whommmp".
 */
export function scheduleRankSound(ctx, dest, up, t0) {
  const noise = (len) => {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  };
  const env = (g, at, attack, peak, hold, release) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  };
  // A brass-like note: two detuned saws through a lowpass that opens on the attack.
  const brass = (freq, at, len, peak = 0.22, bend = 0) => {
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, at);
    f.frequency.exponentialRampToValueAtTime(freq * 6, at + 0.06);
    f.frequency.exponentialRampToValueAtTime(freq * 3, at + len);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.detune.value = det;
      o.frequency.setValueAtTime(freq, at);
      if (bend) o.frequency.exponentialRampToValueAtTime(freq * bend, at + len);
      o.connect(f);
      o.start(at);
      o.stop(at + len + 0.6);
    }
    f.connect(g).connect(dest);
    env(g, at, 0.02, peak, Math.max(0, len - 0.1), 0.5);
    return { osc: null, gain: g };
  };
  if (up) {
    // The charge: a whoosh that rises with the shaking rank.
    const w = noise(1.8);
    const wf = ctx.createBiquadFilter();
    wf.type = "bandpass";
    wf.Q.value = 3;
    wf.frequency.setValueAtTime(200, t0);
    wf.frequency.exponentialRampToValueAtTime(5000, t0 + 1.65);
    const wg = ctx.createGain();
    env(wg, t0, 1.5, 0.5, 0.1, 0.1);
    w.connect(wf).connect(wg).connect(dest);
    w.start(t0);
    const hit = t0 + 1.7;
    // The slam: a deep boom and a crack of noise.
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(140, hit);
    boom.frequency.exponentialRampToValueAtTime(38, hit + 0.8);
    const bg = ctx.createGain();
    env(bg, hit, 0.005, 1.1, 0.05, 1.1);
    boom.connect(bg).connect(dest);
    boom.start(hit);
    boom.stop(hit + 1.4);
    const crack = noise(0.5);
    const cg = ctx.createGain();
    env(cg, hit, 0.002, 0.6, 0.02, 0.35);
    crack.connect(cg).connect(dest);
    crack.start(hit);
    // The fanfare: G G G, then a held C major chord.
    const G4 = 392, C5 = 523.25, E5 = 659.25, G5 = 783.99, C4 = 261.63;
    [0, 0.14, 0.28].forEach((d) => brass(G4, hit + 0.05 + d, 0.11, 0.2));
    const big = hit + 0.47;
    [C4, C5, E5, G5].forEach((f) => brass(f, big, 1.9, 0.16));
    // Sparkle: quick bright pings on top.
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      env(g, big + 0.1 + i * 0.07, 0.01, 0.12, 0.05, 0.9);
      o.connect(g).connect(dest);
      o.start(big + 0.1 + i * 0.07);
      o.stop(big + 1.4 + i * 0.07);
    });
  } else {
    // Sad trombone, starting as the old rank falls: four notes down, the last one wobbling.
    const at = t0 + 1.45;
    const notes = [[311.13, 0, 0.42], [293.66, 0.48, 0.42], [277.18, 0.96, 0.42], [261.63, 1.44, 1.4]];
    notes.forEach(([f, d, len], i) => {
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 4;
      lp.frequency.setValueAtTime(400, at + d);
      lp.frequency.linearRampToValueAtTime(1400, at + d + 0.12);
      lp.frequency.linearRampToValueAtTime(600, at + d + len);
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * 1.03, at + d);
      o.frequency.exponentialRampToValueAtTime(f, at + d + 0.08);
      if (i === 3) {
        // The long last "whommmp" wobbles and sags.
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 6;
        depth.gain.setValueAtTime(0, at + d);
        depth.gain.linearRampToValueAtTime(10, at + d + 0.4);
        lfo.connect(depth).connect(o.frequency);
        lfo.start(at + d);
        lfo.stop(at + d + len + 0.3);
        o.frequency.setValueAtTime(f, at + d + 0.3);
        o.frequency.exponentialRampToValueAtTime(f * 0.94, at + d + len);
      }
      o.connect(lp).connect(g).connect(dest);
      env(g, at + d, 0.04, 0.9, len - 0.12, 0.18);
      o.start(at + d);
      o.stop(at + d + len + 0.3);
    });
  }
}
