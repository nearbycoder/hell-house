// Looks for surfaces that would flicker: two flat faces in the same plane, overlapping, with nothing in front.
// Reads the finished mesh out of the game itself. usage: node tools/flicker.mjs [how many to list]
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const { instance: { exports: e } } = await WebAssembly.instantiate(fs.readFileSync(`${root}/docs/play/hellhouse.wasm`), {});
e.__wasm_call_ctors?.();
const world = e.hh_new(), box = n => e.blood_alloc(n * 4, 16) >>> 0, floats = (p, n) => new Float32Array(e.memory.buffer, p, n);
const n = e.hh_mesh_len(world), pm = box(n), pd = box(6000), pi = box(20);
e.hh_mesh(world, pm, n); floats(pi, 20).fill(0); e.hh_step(world, 1 / 60, pi, 20); e.hh_read(world, 2, pd, 6000);
const mesh = floats(pm, n), draws = floats(pd, 6000), part = k => [draws[k * 12], draws[k * 12 + 1]];
const rooms = [...fs.readFileSync(`${root}/src/furnish.blood`, 'utf8').matchAll(/Room \{ id: \w+, b: bx\(([^)]*)\)/g)].map(m => m[1].split(',').map(Number));
const NAMES = { 0: 'paper', 1: 'nursery paper', 2: 'boards', 3: 'wood', 4: 'plaster', 5: 'brick', 6: 'stone', 7: 'rug', 8: 'cloth', 9: 'tiles', 30: 'tally' };
const textured = m => m < 20 || m === 30, XYZ = [0, 1, 2];

function check(name, [first, count], indoors) {
  const quads = [], solids = [], at = i => mesh.subarray((first + i) * 12, (first + i) * 12 + 12), same = (u, v) => XYZ.every(k => u[k] === v[k]);
  for (let i = 0; i + 6 <= count;) {
    const v = XYZ.concat(3, 4, 5).map(k => at(i + k)), a = XYZ.findIndex(x => Math.abs(v[0][3 + x]) > 0.9999);
    if (a < 0 || !same(v[0], v[3]) || !same(v[2], v[4]) || v.some(q => q[a] !== v[0][a])) { i += 3; continue; }
    // the round base of a jar or a candlestick isn't a flat face, and nobody sees under it
    if (v.some(q => XYZ.some(k => k !== a && !XYZ.concat(3, 4, 5).some(t => t !== k && v[t][k] === q[k] && v[t] !== q)))) { i += 6; continue; }
    quads.push({ i, a, s: Math.sign(v[0][3 + a]), c: v[0][a], lo: XYZ.map(k => Math.min(...v.map(q => q[k]))), hi: XYZ.map(k => Math.max(...v.map(q => q[k]))), mat: v[0][8], v }); i += 6;
  }
  for (let k = 0; k < quads.length; k++) {
    const g = quads.slice(k, k + 6), key = g.map(q => q.a * 2 + (q.s > 0)).join();
    if (g.length === 6 && [...key.split(',')].sort().join() === '0,1,2,3,4,5' && g[5].i - g[0].i === 30) { const f = k => g.find(q => q.a * 2 + (q.s > 0) === k).c; solids.push({ lo: [f(0), f(2), f(4)], hi: [f(1), f(3), f(5)] }); }
    // walls and floors are only their two broad sides
    const [p, q] = g; if (q && q.i - p.i === 6 && p.a === q.a && p.s < 0 && q.s > 0 && q.c - p.c < 0.36 && XYZ.every(k => k === p.a || Math.abs(p.lo[k] - q.lo[k]) + Math.abs(p.hi[k] - q.hi[k]) < 1e-4)) solids.push({ lo: p.lo, hi: q.hi });
  }
  const open = P => !solids.some(b => XYZ.every(k => P[k] > b.lo[k] + 1e-4 && P[k] < b.hi[k] - 1e-4)) && (!indoors || P[1] > -3.45 && rooms.some(r => XYZ.every(k => P[k] > r[k] && P[k] < r[k + 3])));
  const uv = (q, P) => { const [A, B, , , , D] = q.v, f = X => { const d = XYZ.map(k => X[k] - A[k]); return d.reduce((t, x, k) => t + x * (P[k] - A[k]), 0) / d.reduce((t, x) => t + x * x, 0); }, s = f(B), t = f(D); return [6, 7].map(k => A[k] + (B[k] - A[k]) * s + (D[k] - A[k]) * t); };
  const planes = {}; for (const q of quads) for (const r of [Math.floor(q.c * 1000), Math.floor(q.c * 1000) + 1]) (planes[q.a + ':' + r] ??= []).push(q);
  const out = [], done = new Set();
  for (const g of Object.values(planes)) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const A = g[i], B = g[j], id = A.i + ':' + B.i; if (done.has(id) || Math.abs(A.c - B.c) > 6e-4) continue; done.add(id);
    const o = XYZ.filter(k => k !== A.a), lo = o.map(k => Math.max(A.lo[k], B.lo[k])), w = o.map((k, t) => Math.min(A.hi[k], B.hi[k]) - lo[t]); if (w[0] < 0.004 || w[1] < 0.004) continue;
    let seen = 0, differ = false;
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
      const P = [0, 0, 0]; P[A.a] = A.c; P[o[0]] = lo[0] + w[0] * (x + 0.5) / 5; P[o[1]] = lo[1] + w[1] * (y + 0.5) / 5;
      for (const s of A.s === B.s ? [A.s] : [1, -1]) { const Q = [...P]; Q[A.a] += s * 0.0008; if (!open(Q)) continue; seen++; if (A.mat !== B.mat) differ = true; else if (textured(A.mat)) { const p = uv(A, P), q = uv(B, P); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.002) differ = true; } }
    }
    if (seen && differ) out.push({ cm2: w[0] * w[1] * seen / 25 * 1e4, text: `${name}: ${NAMES[A.mat] ?? A.mat} and ${NAMES[B.mat] ?? B.mat}, facing ${A.s > 0 ? '+' : '-'}${'xyz'[A.a]} at ${A.c.toFixed(3)}, ${o.map((k, t) => `${'xyz'[k]} ${lo[t].toFixed(3)}..${(lo[t] + w[t]).toFixed(3)}`).join(', ')}` });
  }
  return out;
}
const found = [...check('house', part(0), true), ...Array.from({ length: 9 }, (_, k) => check(`door ${k}`, part(3 + k), false)).flat()].sort((a, b) => b.cm2 - a.cm2);
for (const f of found.slice(0, +(process.argv[2] || 40))) console.log(`${f.cm2.toFixed(0).padStart(6)} cm² ${f.text}`);
console.log(found.length ? `${found.length} places would flicker` : 'nothing would flicker'); process.exit(found.length ? 1 : 0);
