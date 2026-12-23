// The page around the game. Everything that happens in Hell House is decided in src/*.blood;
// this file carries input in, and pictures and sound out.
import { createRenderer } from './gpu.js';
import { createAudio } from './audio.js';
import { createPace, LADDER } from './pace.js';

const $ = id => document.getElementById(id);
const base = new URL('.', import.meta.url);
const canvas = $('view'), gate = $('gate'), go = $('go'), bar = $('bar'), status = $('status');
const params = new URLSearchParams(location.search);

const DETAIL = ['auto', 'low', 'medium', 'high'];
let saved = {}; try { saved = JSON.parse(localStorage.getItem('hellhouse') || '{}'); } catch {}
if (!DETAIL.includes(saved.detail)) saved.detail = 'auto';
if (params.has('detail')) saved.detail = params.get('detail');

const keys = new Set(), pad = { use: false, torch: false, esc: false, click: false };
const inp = new Float32Array(20);
let lookX = 0, lookY = 0, use = false, torch = false, esc = false, click = false, back = false, px = -1, py = -1;
let wasLocked = false, locked = false, playing = false, touch = matchMedia('(pointer: coarse)').matches;

function fail(title, text) { gate.classList.add('bad'); $('headline').textContent = title; $('warn').innerHTML = text; go.hidden = true; bar.hidden = true; status.textContent = ''; }

async function boot() {
  if (!navigator.gpu) {
    return fail('The house needs WebGPU', 'This browser can’t draw it. Try a current Chrome or Edge, Safari 26 or later, or Firefox 141 or later on Windows (145 on Mac).');
  }
  go.disabled = true;
  const part = [0, 0, 0]; const show = (i, v) => { part[i] = v; bar.style.setProperty('--p', part[0] * 0.35 + part[1] * 0.6 + part[2] * 0.05); };
  bar.hidden = false; go.hidden = true;
  try {
    await Promise.all([document.fonts.load('40px "HH Title"'), document.fonts.load('40px "HH Body"')]);
    const audioReady = createAudio(base, v => show(1, v));
    status.textContent = 'Lighting the lamps';
    // phones and small-memory machines get smaller pictures and shadows, whatever else happens
    const small = Math.min(screen.width, screen.height) < 500, lean = params.has('lean') || small || (navigator.deviceMemory ?? 8) <= 4 || saved.detail === 'low' || saved.detail === 'auto' && saved.rung >= 5;
    const rung = LADDER[saved.rung] ? saved.rung : small ? 5 : 2;
    const gpu = await createRenderer(canvas, base, { progress: v => show(0, v), tier: saved.detail !== 'auto' ? saved.detail : params.has('test') ? 'high' : LADDER[rung].tier, lean });
    gpu.device.lost.then(i => { if (i.reason !== 'destroyed') lost(i.message); });
    const res = await fetch(new URL('hellhouse.wasm', base)); if (!res.ok) throw new Error(`hellhouse.wasm: ${res.status}`);
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
    show(2, 1); status.textContent = 'Winding the clock';
    const audio = await audioReady;
    await run(gpu, audio, instance.exports, rung);
  } catch (e) {
    console.error(e);
    if (e.message === 'nogpu') fail('The house needs a graphics card', 'WebGPU is here, but it couldn’t find a GPU to use. Check that hardware acceleration is switched on in your browser’s settings.');
    else fail('The door won’t open', `Something failed while loading: ${String(e.message || e).replace(/</g, '&lt;')}. Reloading may help.`);
  }
}

let over = false;
function lost(why) {
  console.error('graphics device lost:', why); over = true;
  try { localStorage.setItem('hellhouse', JSON.stringify({ ...saved, detail: 'auto', rung: LADDER.length - 2 })); } catch {}
  document.exitPointerLock?.(); document.body.classList.remove('playing'); document.body.append(gate); gate.classList.remove('gone');
  fail('The lights went out', 'Your graphics card stopped answering. Reload the page to go back in; it will start with less detail.');
}

async function run(gpu, audio, e, rung) {
  e.__wasm_call_ctors?.();
  const world = e.hh_new();
  const box = n => { const p = e.blood_alloc(n * 4, 16) >>> 0; let v = null; return { p, n, get v() { if (!v || v.buffer !== e.memory.buffer) v = new Float32Array(e.memory.buffer, p, n); return v; } }; };
  // mesh and letter widths go across once
  const len = e.hh_mesh_len(world), mesh = box(len); e.hh_mesh(world, mesh.p, len);
  const meshData = mesh.v.slice(); e.blood_free?.(mesh.p, len * 4, 16);
  const wide = box(192); wide.v.set(gpu.adv); e.hh_font(world, wide.p, 192);
  const calmDefault = matchMedia('(prefers-reduced-motion: reduce)').matches;
  e.hh_options(world, saved.volume ?? 0.8, saved.sens ?? 1, +(saved.calm ?? calmDefault), +(saved.hunted ?? true), DETAIL.indexOf(saved.detail));
  const B = { in: box(20), g: box(64), mats: box(16 * 512), draws: box(12 * 256), lights: box(96), hud: box(12 * 4096), ev: box(8 * 128), loops: box(104), text: box(256) };
  const read = (k, b) => b.v.subarray(0, e.hh_read(world, k, b.p, b.n) || 0);
  const dec = new TextDecoder(), says = [$('caption'), $('goal'), $('prompt')], said = ['', '', ''];
  if (params.has('warp')) { const [b, x, y, z, yaw, pitch] = params.get('warp').split(',').map(Number); e.hh_warp(world, b, x, y, z, yaw, pitch); }

  let last = performance.now(), meshed = false, saveAt = 0;
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, 2560 / (innerWidth * d), Math.sqrt(3.7e6 / (innerWidth * innerHeight * d * d)));
    canvas.width = Math.max(2, Math.round(innerWidth * d * k)); canvas.height = Math.max(2, Math.round(innerHeight * d * k));
  }
  addEventListener('resize', size); size();

  function step(dt) {
    readPad();
    const k = canvas.width / innerWidth, v = B.in.v, on = (...c) => c.some(x => keys.has(x));
    v[0] = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + inp[0];
    v[1] = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) + inp[1];
    v[2] = lookX + inp[2]; v[3] = lookY + inp[3];
    v[4] = +(on('ShiftLeft', 'ShiftRight') || inp[4]); v[5] = +(on('KeyC', 'ControlLeft') || inp[5]);
    v[6] = +(use || pad.use); v[7] = +(torch || pad.torch); v[8] = +(esc || pad.esc); v[9] = +(click || pad.click);
    v[10] = px * k; v[11] = py * k; v[12] = canvas.width; v[13] = canvas.height;
    const now = new Date(); v[14] = now.getHours(); v[15] = now.getMinutes() + now.getSeconds() / 60; v[16] = +back;
    lookX = lookY = 0; use = torch = esc = click = back = false; pad.use = pad.torch = pad.esc = pad.click = false;
    e.hh_step(world, dt, B.in.p, 20);
  }
  function draw() {
    const g = read(0, B.g), draws = read(2, B.draws);
    if (!meshed) { gpu.setMesh(meshData, draws[0], draws[1]); meshed = true; }
    gpu.draw(g, read(1, B.mats), draws, read(3, B.lights), window.hh?.clean ? new Float32Array(0) : read(4, B.hud));
    return g;
  }
  const pace = createPace(gpu, () => canvas.width * canvas.height, saved.detail, rung);
  // how long the graphics card was at it, not counting the queue
  let idleFrom = 0;
  const time = t => gpu.device.queue.onSubmittedWorkDone().then(() => { const n = performance.now(), ms = n - Math.max(t, idleFrom); idleFrom = n; return ms; });
  function frame(now) {
    if (over) return;
    requestAnimationFrame(frame);
    const ms = now - last; last = now;
    if (document.hidden) return;
    step(Math.min(0.05, ms / 1000));
    const t0 = performance.now(), g = draw(); time(t0).then(pace.drew, () => {});
    audio.update(g, read(6, B.loops), B.ev.v, e.hh_read(world, 5, B.ev.p, B.ev.n));
    pace.tick(ms); pace.choose(DETAIL[g[44]] ?? 'auto');
    playing = g[28] > 0.5;
    if (playing !== wasLocked) { wasLocked = playing; document.body.classList.toggle('playing', playing); if (playing) lock(); else if (document.pointerLockElement) document.exitPointerLock(); }
    for (let i = 0; i < 3; i++) {
      const n = e.hh_text(world, i, B.text.p, 1024), s = dec.decode(new Uint8Array(e.memory.buffer, B.text.p, n));
      if (s !== said[i]) { said[i] = s; if (s) says[i].textContent = s; }
    }
    if (now > saveAt) { saveAt = now + 2000; try { localStorage.setItem('hellhouse', JSON.stringify({ volume: g[30], calm: g[31] > 0.5, sens: g[36], hunted: g[37] > 0.5, detail: DETAIL[g[44]], rung: pace.rung })); } catch {} }
  }

  if (!params.has('test')) {
    status.textContent = 'Trying the torch';
    await pace.probe(async () => { step(1 / 60); const t = performance.now(); draw(); return time(t); });
  }
  status.textContent = ''; bar.hidden = true; go.hidden = false; go.disabled = false; go.textContent = 'Knock';
  const enter = () => { audio.ctx.resume(); gate.classList.add('gone'); setTimeout(() => gate.remove(), 1600); canvas.focus(); last = performance.now(); requestAnimationFrame(frame); };
  go.onclick = enter; go.focus({ preventScroll: true });
  if (params.has('test')) {
    // for the screenshot and playthrough scripts
    gate.remove(); go.disabled = true;
    window.hh = { step, draw, gpu, pace, time, audio, keys, world, e, B, read, set: o => { ({ use = use, torch = torch, esc = esc, click = click, lookX = lookX, lookY = lookY, px = px, py = py } = o); }, warp: (...a) => e.hh_warp(world, ...a), frame, enter };
  }
}

// ── hands ──
function lock() { if (touch) return; const p = canvas.requestPointerLock?.({ unadjustedMovement: true }); p?.catch?.(() => canvas.requestPointerLock?.()?.catch?.(() => {})); }
addEventListener('keydown', ev => {
  if (ev.metaKey || !gate.classList.contains('gone')) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab', 'Slash'].includes(ev.code) || ev.ctrlKey) ev.preventDefault();
  if (ev.repeat) return; keys.add(ev.code);
  if (ev.code === 'KeyE' || ev.code === 'Enter' || ev.code === 'Space') use = true;
  if (ev.code === 'KeyF') torch = true;
  if (ev.code === 'Escape' || ev.code === 'KeyP') esc = true;
});
addEventListener('keyup', ev => keys.delete(ev.code));
document.addEventListener('mousemove', ev => {
  if (document.pointerLockElement === canvas) { if (Math.abs(ev.movementX) < 400 && Math.abs(ev.movementY) < 400) { lookX += ev.movementX; lookY += ev.movementY; } }
  else { px = ev.clientX; py = ev.clientY; }
});
canvas.addEventListener('mousedown', ev => {
  if (touch) return; px = ev.clientX; py = ev.clientY;
  if (playing) { if (document.pointerLockElement === canvas) use = true; else lock(); } else click = true;
});
document.addEventListener('pointerlockchange', () => {
  const now = document.pointerLockElement === canvas;
  if (locked && !now && playing) esc = true;
  locked = now;
});
let had = {};
function readPad() {
  const p = navigator.getGamepads?.().find?.(x => x && x.mapping === 'standard'); if (!p) { if (!touch) inp.fill(0); return; }
  const dz = v => Math.abs(v) < 0.16 ? 0 : v, b = i => p.buttons[i]?.pressed, hit = i => { const h = b(i) && !had[i]; had[i] = b(i); return h; };
  inp[0] = dz(p.axes[0]); inp[1] = -dz(p.axes[1]); inp[2] = dz(p.axes[2]) * 22; inp[3] = dz(p.axes[3]) * 16; inp[4] = +(b(10) || b(6)); inp[5] = +b(1);
  if (!playing) { if (dz(p.axes[0]) || dz(p.axes[1])) { if (px < 0) { px = innerWidth / 2; py = innerHeight * 0.65; } px += dz(p.axes[0]) * 9; py += dz(p.axes[1]) * 9; } if (hit(0)) pad.click = true; }
  else if (hit(0)) pad.use = true;
  if (hit(3) || hit(2)) pad.torch = true; if (hit(9)) pad.esc = true;
}
// fingers: left thumb walks, right thumb looks
const thumbs = {};
canvas.addEventListener('touchstart', ev => {
  ev.preventDefault(); touch = true; document.body.classList.add('touch');
  for (const t of ev.changedTouches) {
    if (!playing) { px = t.clientX; py = t.clientY; click = true; continue; }
    const side = t.clientX < innerWidth / 2 ? 'move' : 'look'; thumbs[t.identifier] = { side, x: t.clientX, y: t.clientY };
  }
}, { passive: false });
canvas.addEventListener('touchmove', ev => {
  ev.preventDefault();
  for (const t of ev.changedTouches) {
    const q = thumbs[t.identifier]; if (!q) continue;
    if (q.side === 'look') { lookX += (t.clientX - q.x) * 2.6; lookY += (t.clientY - q.y) * 2.6; q.x = t.clientX; q.y = t.clientY; }
    else { const dx = (t.clientX - q.x) / 52, dy = (t.clientY - q.y) / 52, l = Math.hypot(dx, dy), k = l > 1 ? 1 / l : 1; inp[0] = dx * k; inp[1] = -dy * k; inp[4] = +(l > 1.9); }
  }
}, { passive: false });
const lift = ev => { for (const t of ev.changedTouches) { if (thumbs[t.identifier]?.side === 'move') { inp[0] = inp[1] = inp[4] = 0; } delete thumbs[t.identifier]; } };
canvas.addEventListener('touchend', lift); canvas.addEventListener('touchcancel', lift);
for (const [id, f] of [['t-use', () => { use = true; }], ['t-torch', () => { torch = true; }], ['t-low', () => { inp[5] = inp[5] ? 0 : 1; }], ['t-esc', () => { esc = true; }]]) $(id).addEventListener('touchstart', ev => { ev.preventDefault(); f(); }, { passive: false });
canvas.addEventListener('contextmenu', ev => ev.preventDefault());

// ── leaving ──
const title = document.title; let left = 0;
document.addEventListener('visibilitychange', () => {
  keys.clear();
  if (document.hidden) { left = performance.now(); if (playing) { document.title = 'it’s still in here'; } }
  else { document.title = title; if (playing && performance.now() - left > 4000) back = true; }
});
addEventListener('blur', () => keys.clear());
boot();
