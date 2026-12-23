// Opens the real game in headless Chrome and photographs it.
// usage: NODE_PATH=<dir with puppeteer-core> node tools/shoot.mjs OUT_DIR SHOTS.json
// SHOTS: [{ "name", "warp": [beat, x, y, z, yaw, pitch], "secs": 2, "use"?: press E at, "caught"?: seconds after it gets you }]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(path.join(process.env.NODE_PATH || process.cwd(), 'x.js'));
const pup = require('puppeteer-core');
const root = path.resolve(import.meta.dirname, '../docs');
const mime = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', mp3: 'audio/mpeg', woff2: 'font/woff2', svg: 'image/svg+xml', wgsl: 'text/plain', css: 'text/css' };
export const serve = () => new Promise(ok => { const s = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); } });
}).listen(0, '127.0.0.1', () => ok([s, `http://127.0.0.1:${s.address().port}`])); });
export const launch = (o = {}) => pup.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--hide-scrollbars'], defaultViewport: { width: 1600, height: 900 }, ...o });
if (process.argv[1] === import.meta.filename) {
  const [out, list] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const shots = JSON.parse(fs.readFileSync(list)); const [s, url] = await serve(); const b = await launch(); const p = await b.newPage();
  const seen = new Set(); const say = t => { if (!seen.has(t)) { seen.add(t); console.log(t.slice(0, 1500)); } };
  p.on('console', m => say(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => say(`[error] ${e.message}`));
  await p.goto(`${url}/play/?test`);
  try { await p.waitForFunction('window.hh', { timeout: 40000 }); } catch { console.log('never loaded:', await p.evaluate(() => document.body.innerText)); await b.close(); process.exit(1); }
  await p.evaluate(() => { hh.gpu.device.addEventListener('uncapturederror', e => console.error('GPU', e.error.message)); });
  for (const q of shots) {
    const t = await p.evaluate(async q => {
      hh.clean = q.clean; hh.warp(...q.warp); hh.keys.clear(); for (const k of q.keys || []) hh.keys.add(k);
      if (q.caught !== undefined) { hh.step(1 / 60); hh.draw(); for (let i = 0; i < 7200 && hh.read(0, hh.B.g)[38] < 1; i++) hh.step(1 / 60); q.secs = q.caught; }
      const n = Math.round((q.secs ?? 1.5) * 60);
      for (let i = 0; i < n; i++) { if (q.use && i === Math.round(q.use * 60)) hh.set({ use: true }); hh.step(1 / 60); if (n - i < 14) hh.draw(); }
      await hh.gpu.device.queue.onSubmittedWorkDone(); const t0 = performance.now(); for (let i = 0; i < 10; i++) hh.draw(); await hh.gpu.device.queue.onSubmittedWorkDone(); const ms = (performance.now() - t0) / 10;
      hh.draw(); return ms;
    }, q);
    await p.screenshot({ path: `${out}/${q.name}.png` }); console.log(q.name, t.toFixed(1), 'ms/frame');
  }
  await b.close(); s.close();
}
