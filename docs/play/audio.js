// Web Audio: beds that never stop, sounds that come from places, and the voices.
const LOOP = 8;

export async function createAudio(base, progress = () => {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const list = await (await fetch(new URL('audio/sounds.json', base))).json();
  const voices = await (await fetch(new URL('audio/voices.json', base))).json();
  const names = [...list.loops.map(n => `l_${n}`), ...list.shots.map(n => `s_${n}`), ...voices];
  const store = new Map(); let got = 0;
  const load = async n => {
    try {
      const r = await fetch(new URL(`audio/${n}.mp3`, base)); if (!r.ok) throw new Error(r.status);
      store.set(n, await ctx.decodeAudioData(await r.arrayBuffer()));
    } catch (e) { console.warn('missing sound', n, e.message); }
    progress(++got / names.length);
  };
  const queue = [...names];
  await Promise.all(Array.from({ length: 10 }, async () => { while (queue.length) await load(queue.shift()); }));

  const master = ctx.createGain(); master.gain.value = 0;
  const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.2;
  // whatever happens, it never leaves here louder than the speakers can take
  const trim = ctx.createGain(); trim.gain.value = 0.8;
  const soft = ctx.createWaveShaper(); soft.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i / 1024 - 1) * 1.6, a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); });
  const into = ctx.createGain(); into.gain.value = 1 / 1.6;
  master.connect(squash).connect(trim).connect(into).connect(soft).connect(ctx.destination);
  const hush = ctx.createBiquadFilter(); hush.type = 'lowpass'; hush.frequency.value = 20000; hush.connect(master);
  // two rooms: a wooden one and a stone one
  const wet = [[0.9, 2600], [3.2, 1700]].map(([secs, top]) => {
    const n = Math.floor(ctx.sampleRate * secs), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; const a = 1 - Math.exp(-6.283 * top / ctx.sampleRate); for (let i = 0; i < n; i++) { lp += a * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-6.9 * i / n); } }
    const conv = ctx.createConvolver(); conv.buffer = ir; const g = ctx.createGain(); g.gain.value = 0; conv.connect(g).connect(hush); return { conv, g };
  });
  const send = ctx.createGain(); wet.forEach(w => send.connect(w.conv));

  const place = (x, y, z, near = 1, roll = 1.15) => new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: near, rolloffFactor: roll, maxDistance: 60, positionX: x, positionY: y, positionZ: z });
  const cut = m => 20000 * Math.pow(0.018, Math.min(1, Math.max(0, m)));
  const lp = m => new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cut(m), Q: 0.3 });

  const loops = list.loops.map((n, i) => {
    const b = store.get(`l_${n}`); if (!b) return null;
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + list.secs[i];
    const f = lp(0), g = ctx.createGain(); g.gain.value = 0; s.connect(f).connect(g);
    s.start(0, 0.1 + Math.random() * list.secs[i]);
    return { s, f, g, p: null };
  });
  const live = new Set(); let voice = null;

  function shot(name, gain, rate, at, muffle, kind) {
    const b = store.get(name); if (!b) return;
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate || 1;
    const g = ctx.createGain(); g.gain.value = gain * (1 - 0.35 * muffle); let end = s.connect(lp(muffle)).connect(g);
    if (at) end = end.connect(place(...at, kind === 'voice' ? 1.6 : 1.3, kind === 'voice' ? 0.7 : 1.1));
    end.connect(hush);
    const w = ctx.createGain(); w.gain.value = at ? 0.8 : kind === 'voice' ? 0.12 : 0.25; end.connect(w).connect(send);
    const node = { s, g }; live.add(node); s.onended = () => { live.delete(node); if (voice === node) voice = null; };
    s.start(); if (kind === 'voice') voice = node;
    return node;
  }
  const stop = (n, secs = 0.12) => { if (!n) return; const t = ctx.currentTime; n.g.gain.cancelScheduledValues(t); n.g.gain.setTargetAtTime(0, t, secs / 3); n.s.stop(t + secs + 0.05); };

  function update(g, loopData, ev, count) {
    const t = ctx.currentTime, L = ctx.listener, set = (p, v, k = 0.03) => p.setTargetAtTime(v, t, k);
    if (L.positionX) {
      set(L.positionX, g[0]); set(L.positionY, g[1]); set(L.positionZ, g[2]);
      set(L.forwardX, g[4]); set(L.forwardY, g[5]); set(L.forwardZ, g[6]); set(L.upX, g[12]); set(L.upY, g[13]); set(L.upZ, g[14]);
    } else { L.setPosition(g[0], g[1], g[2]); L.setOrientation(g[4], g[5], g[6], g[12], g[13], g[14]); }
    const paused = g[34] > 0.5;
    set(master.gain, g[30] * (paused ? 0.25 : 1), 0.1); set(hush.frequency, paused ? 380 : g[15] > 0.5 ? 1500 : 20000, 0.08);
    const w = g[29]; set(wet[0].g.gain, 0.7 * (1 - w) + 0.1, 0.3); set(wet[1].g.gain, w * w * 1.5, 0.3);
    loops.forEach((l, i) => {
      if (!l) return; const o = i * LOOP;
      if (!l.p) {
        const three = loopData[o + 5] > 0.5; if (!three && loopData[o] === 0) return;
        l.p = three ? place(0, 0, 0, 1.1, 1.3) : l.g; if (three) { l.g.connect(l.p); const s = ctx.createGain(); s.gain.value = 0.5; l.p.connect(s).connect(send); }
        l.p.connect(hush); l.three = three;
      }
      set(l.g.gain, loopData[o], 0.25); set(l.s.playbackRate, loopData[o + 1] || 1, 0.3);
      if (l.three) { set(l.p.positionX, loopData[o + 2], 0.05); set(l.p.positionY, loopData[o + 3], 0.05); set(l.p.positionZ, loopData[o + 4], 0.05); set(l.f.frequency, cut(loopData[o + 6]), 0.15); }
    });
    for (let i = 0; i < count; i += 8) {
      const [kind, id, gain, rate, x, y, z, m] = ev.subarray(i, i + 8);
      if (kind === 4) { stop(voice); voice = null; } else if (kind === 5) { for (const n of live) if (n !== voice) stop(n); }
      else if (kind >= 2) { stop(voice); shot(voices[id], gain, rate, kind === 3 ? [x, y, z] : null, m, 'voice'); }
      else shot(`s_${list.shots[id]}`, gain, rate, kind === 1 ? [x, y, z] : null, m, 'shot');
    }
  }
  return { ctx, update, out: soft, missing: names.filter(n => !store.has(n)) };
}
