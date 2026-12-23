// Films scenes from the real game for the front page. The page adds its own grain, so this leaves it out.
// usage: NODE_PATH=... node tools/film.mjs OUT_DIR [scene ...]
import fs from 'node:fs'; import { serve, launch } from './shoot.mjs';
const FAR = 32, CAUGHT = 38;
const scenes = {
  // it comes down the corridor, and doesn't stop
  walk: { warp: [12, 6.9, 3.4, -0.2, -1.571, 0.05], secs: 30, pick(far, hit) {
    const from = far.findIndex(d => d < 9.2), top = far[from], end = 1.3, out = [from - 40], n = 66;
    for (let k = 1; k < n; k++) { const w = top + (end - top) * k / (n - 1); let i = out.at(-1) + 1; while (i < hit - 1 && far[i] > w) i++; out.push(i); }
    return [...out, hit + 5, hit + 10, hit + 16, hit + 24, hit + 34, hit + 44]; } },
  // from inside the wardrobe
  hide: { warp: [12, 4.75, 3.4, 2.0, -1.571, -0.05], secs: 58, use: 60, pick(far) { const from = far.findIndex((d, i) => i > 600 && d < 3.4), n = 44, end = Math.min(far.length - 1, from + 25 * 60); return Array.from({ length: n }, (_, k) => Math.round(from + 180 + (end - from - 180) * k / (n - 1))); } },
  // the mirror: first the room, then not only the room
  mirror: { warp: [9, 1.55, 3.4, -4.0, 1.571, -0.06], secs: 8, pick: () => [3, 12, 20, ...Array.from({ length: 25 }, (_, k) => 26 + Math.round(k * 15.5))] },
  phone: { warp: [4, 7.02, 0, 5.3, 1.5, -1.02], secs: 3, view: [2560, 1440], clip: { x: 440, y: 230, width: 1600, height: 900 }, pick: () => [150] },
};
const [out, ...only] = process.argv.slice(2); const [s, url] = await serve(), b = await launch();
await Promise.all(Object.entries(scenes).filter(([n]) => !only.length || only.includes(n)).map(async ([name, c]) => {
  const dir = `${out}/${name}`; fs.mkdirSync(dir, { recursive: true });
  const p = await b.newPage(); p.on('pageerror', e => console.log(name, e.message));
  if (c.view) await p.setViewport({ width: c.view[0], height: c.view[1] });
  await p.goto(`${url}/play/?test`); await p.waitForFunction('window.hh', { timeout: 40000 });
  const start = () => p.evaluate(w => { hh.clean = true; hh.gpu.grain = 0; hh.warp(...w); hh.at = 0; }, c.warp);
  await start();
  const far = await p.evaluate((n, use, F, C) => { const d = []; for (let i = 0; i < n; i++) { if (i === use) hh.set({ use: true }); hh.step(1 / 60); const g = hh.read(0, hh.B.g); if (g[C] > 0) break; d.push(g[F]); } return d; }, c.secs * 60, c.use ?? -1, FAR, CAUGHT);
  const pick = c.pick(far, far.length); await start();
  for (let k = 0; k < pick.length; k++) {
    await p.evaluate(async (i, use) => { while (hh.at < i) { if (hh.at === use) hh.set({ use: true }); hh.step(1 / 60); hh.at++; if (i - hh.at < 9) hh.draw(); } hh.draw(); await hh.gpu.device.queue.onSubmittedWorkDone(); }, pick[k], c.use ?? -1);
    await p.bringToFront(); await p.screenshot({ path: `${dir}/${String(k).padStart(2, '0')}.webp`, type: 'webp', quality: 68, clip: c.clip });
  }
  console.log(name, pick.length, 'frames'); await p.close();
}));
s.close(); s.closeAllConnections(); b.process().kill();
