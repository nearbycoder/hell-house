// Times the real game, pass by pass, from the busiest corners of the house.
// usage: NODE_PATH=... node tools/bench.mjs [--w 1600 --h 900] [--detail low] [--lean] [--mp 0.58] [--throttle 6] [--shots DIR (pictures only)] [--only foyer1,cor1] [--quick] [--json FILE]
import fs from 'node:fs'; import { serve, launch } from './shoot.mjs';
const arg = {}; process.argv.slice(2).forEach((a, i, l) => { if (a.startsWith('--')) arg[a.slice(2)] = l[i + 1] && !l[i + 1].startsWith('--') ? l[i + 1] : true; });
const U = 3.4, C = -3.2;
const A = (n, x, y, z, tx, ty, tz, beat = y < -1 ? 14 : 11) => ({ n, warp: [beat, x, y, z, Math.atan2(tx - x, -(tz - z)), Math.atan2(ty - (y + 1.6), Math.hypot(tx - x, tz - z))] });
const spots = [
  A('foyer1', 2.2, 0, 8.4, -2, 1.8, 1), A('foyer3', 2.3, 0, 0.6, -2, 2, 8), A('gallery', 2.6, U, 0.5, -3, 4.8, 5), A('study', 3.6, 0, 8.6, 8, 1, 3.4), A('drawing', -3.6, 0, 8.5, -9, 1, 2.4),
  A('kitchen', 2.6, 0, -0.6, -2.5, 1, -6), A('corridor', 7.8, U, 0, -9, 4.8, -0.2), A('corridor2', -8.9, U, -0.3, 8, 4.8, 0), A('parents', -8.8, U, 1.4, -3.5, 4.4, 6.8),
  A('bath', 2.1, U, -1.8, -2, 4.2, -6, 9), A('mirror', 1.55, U, -4, 2.5, 4.9, -4, 9), A('nora', 3.7, U, 5.6, 8, 4.2, 1.2), A('chase', 12, 0, 0, 0, 0, 0, 0),
  A('cellar', 13.6, C, -0.4, 8.5, -2, -7.6), A('tunnel', 11.1, C, 0.6, 11.1, -2, 7), A('furnace', 11.1, C, 7.6, 8, -2, 13),
].map(s => s.n === 'chase' ? { n: 'chase', warp: [12, 6.9, U, -0.2, -1.571, 0.05], secs: 14 } : s).filter(s => !arg.only || arg.only.split(',').includes(s.n));
const [s, url] = await serve(), b = await launch({ args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--hide-scrollbars'] });
const stop = setTimeout(() => { console.log('took too long'); b.process().kill(); process.exit(1); }, 170000);
const p = await b.newPage(); await p.setViewport({ width: +(arg.w || 1600), height: +(arg.h || 900) });
p.on('pageerror', e => console.log('error', e.message)); p.on('console', m => ['error', 'warn'].includes(m.type()) && console.log(m.text().slice(0, 600)));
// GPUs run passes on top of each other, so a stopwatch on each one lies. Instead, leave one out and see how much sooner the frame is done.
await p.evaluateOnNewDocument(() => {
  const T = window.T = { count: false, off: '', verts: {}, draws: {} }, begin = GPUCommandEncoder.prototype.beginRenderPass, E = GPURenderPassEncoder.prototype;
  GPUCommandEncoder.prototype.beginRenderPass = function (d) {
    const ps = begin.call(this, d); ps.__n = d.label || '?';
    if (T.off === `${ps.__n} pixels`) ps.setScissorRect(0, 0, 1, 1);
    return ps;
  };
  for (const k of ['draw', 'drawIndexed']) { const was = E[k]; E[k] = function (n, ...r) { if (T.count) { T.verts[this.__n] = (T.verts[this.__n] || 0) + n * (r[0] ?? 1); T.draws[this.__n] = (T.draws[this.__n] || 0) + 1; } if (T.off !== this.__n) was.call(this, n, ...r); }; }
});
const cdp = await p.createCDPSession(); if (arg.throttle) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +arg.throttle });
const t0 = Date.now(); await p.goto(`${url}/play/?test${arg.detail ? `&detail=${arg.detail}` : ''}${arg.lean ? '&lean' : ''}`); await p.waitForFunction('window.hh', { timeout: 90000 }); const load = Date.now() - t0;
if (arg.mp) await p.evaluate(mp => { hh.gpu.cap = mp * 1e6; }, +arg.mp);
const rows = [];
if (arg.shots) {
  // the same frames every time, so two versions can be compared pixel for pixel
  fs.mkdirSync(arg.shots, { recursive: true });
  for (const q of spots) {
    await p.evaluate(async q => { hh.clean = true; hh.gpu.grain = 0; hh.warp(...q.warp); for (let i = 0; i < (q.secs || 0.5) * 60; i++) hh.step(1 / 60); for (let i = 0; i < 48; i++) { hh.step(1 / 60); hh.draw(); } await hh.gpu.device.queue.onSubmittedWorkDone(); }, q);
    await p.screenshot({ path: `${arg.shots}/${q.n}.png` });
  }
  clearTimeout(stop); b.process().kill(); process.exit(0);
}
for (const q of spots) {
  rows.push(await p.evaluate(async (q, quick) => {
    const dev = hh.gpu.device, T = window.T, N = quick ? 60 : 40; hh.clean = true; hh.gpu.grain = 0; hh.warp(...q.warp);
    for (let i = 0; i < (q.secs || 0.5) * 60; i++) hh.step(1 / 60);
    for (let i = 0; i < 16; i++) { hh.step(1 / 60); hh.draw(); } await dev.queue.onSubmittedWorkDone();
    const run = async () => { let step = 0, draw = 0; const a = performance.now(); for (let i = 0; i < N; i++) { const t = performance.now(); hh.step(1 / 60); const u = performance.now(); hh.draw(); step += u - t; draw += performance.now() - u; } await dev.queue.onSubmittedWorkDone(); return { all: (performance.now() - a) / N, step: step / N, draw: draw / N }; };
    const best = async () => { let b; for (let i = 0; i < 3; i++) { const r = await run(); if (!b || r.all < b.all) b = r; } return b; };
    // GPUs idle slowly and take a while to wake, so give it a run-up
    for (const a = performance.now(); performance.now() - a < 350;) await run();
    T.count = true; T.verts = {}; T.draws = {}; await run(); T.count = false;
    const whole = await best(), pass = {};
    for (const n of quick ? [] : ['torch shadow', 'lamp shadow', 'depth', 'mirror', 'scene', 'scene pixels', 'air', 'bloom', 'lens', 'film']) if (T.draws[n.replace(' pixels', '')]) { T.off = n; pass[n] = whole.all - (await best()).all; T.off = ''; }
    const per = o => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, n / N]));
    return { n: q.n, ...whole, pass, verts: per(T.verts), draws: per(T.draws) };
  }, q, !!arg.quick));
}
const names = ['torch shadow', 'lamp shadow', 'depth', 'mirror', 'scene', 'scene pixels', 'air', 'bloom', 'lens', 'film'], f = (v, w = 7, d = 2) => (v === undefined ? '' : v.toFixed(d)).padStart(w);
console.log(`loaded in ${load} ms`); console.log('ms saved without'.padEnd(16), names.map(n => n.replace(' shadow', '').replace('scene ', '').slice(0, 6).padStart(7)).join(''), '  whole    step    draw   kverts  draws');
for (const r of rows) console.log(r.n.padEnd(16), names.map(n => f(r.pass[n])).join(''), f(r.all), f(r.step), f(r.draw), f(Object.values(r.verts).reduce((a, c) => a + c, 0) / 1000, 8, 0), f(Object.values(r.draws).reduce((a, c) => a + c, 0), 6, 0));
const mean = g => rows.reduce((a, r) => a + (g(r) || 0), 0) / rows.length;
console.log('mean'.padEnd(16), names.map(n => f(mean(r => r.pass[n]))).join(''), f(mean(r => r.all)), f(mean(r => r.step)), f(mean(r => r.draw)), f(mean(r => Object.values(r.verts).reduce((a, c) => a + c, 0) / 1000), 8, 0));
if (arg.json) fs.writeFileSync(arg.json, JSON.stringify({ load, rows }, null, 1));
clearTimeout(stop); b.process().kill(); process.exit(0);
