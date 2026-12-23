// Films the walk down the corridor for the front page.
// usage: NODE_PATH=... node tools/film.mjs OUT_DIR FRAMES
import fs from 'node:fs'; import { serve, launch } from './shoot.mjs';
const [out, count = '40'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const [s, url] = await serve(), b = await launch(), p = await b.newPage();
p.on('pageerror', e => console.log(e.message));
await p.goto(`${url}/play/?test`); await p.waitForFunction('window.hh', { timeout: 40000 });
// first find out how far away it is at every moment, then stop at even distances
const far = await p.evaluate(() => { hh.clean = true; hh.warp(12, 6.9, 3.4, -0.2, -1.571, 0.05); const d = []; for (let i = 0; i < 3000; i++) { hh.step(1 / 60); const g = hh.read(0, hh.B.g); d.push(g[38] > 0 ? -1 : g[32]); if (g[38] > 0) break; } return d; });
const hit = far.indexOf(-1), from = far.findIndex(d => d < 9.2), n = +count, late = 4, pick = [from - 40];
const top = far[from], end = 1.3; for (let k = 1; k < n - late; k++) { const w = top + (end - top) * (k / (n - late - 1)); let i = pick.at(-1) + 1; while (i < hit - 1 && far[i] > w) i++; pick.push(i); }
for (const t of [8, 16, 26, 44]) pick.push(hit + t);
console.log('frames', pick.length, 'from', pick[0], 'to', pick.at(-1), 'caught at', hit);
await p.evaluate(() => { hh.warp(12, 6.9, 3.4, -0.2, -1.571, 0.05); hh.at = 0; });
for (let k = 0; k < pick.length; k++) {
  await p.evaluate(async i => { while (hh.at < i) { hh.step(1 / 60); hh.at++; if (i - hh.at < 9) hh.draw(); } hh.draw(); await hh.gpu.device.queue.onSubmittedWorkDone(); }, pick[k]);
  await p.screenshot({ path: `${out}/${String(k).padStart(2, '0')}.webp`, type: 'webp', quality: 72 });
}
await b.close(); s.close();
