// The front page. It has a torch, it can hear you scrolling, and it changes things behind your back.
import { createStage } from './stage.js';

const root = document.documentElement, $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wobble = x => { const h = n => { const s = Math.sin(n * 127.1) * 43758.5; return s - Math.floor(s); }, i = Math.floor(x), f = x - i; return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f); };
root.classList.add('js'); if (calm) root.classList.add('calm');

// ── letters and words that can be moved one at a time; screen readers get the whole line ──
const split = (el, by) => {
  const say = document.createElement('span'), show = document.createElement('span'); let n = 0; say.className = 'sr'; say.textContent = el.textContent; show.setAttribute('aria-hidden', 'true'); show.append(...el.childNodes);
  const walkIn = node => { for (const c of [...node.childNodes]) { if (c.nodeType === 1) { walkIn(c); continue; } if (c.nodeType !== 3) continue;
    const f = document.createDocumentFragment();
    for (const w of c.textContent.split(/(\s+)/)) { if (!w) continue; if (/^\s+$/.test(w)) { f.append(' '); continue; } const s = document.createElement('span'); s.className = 'w';
      if (by === 'word') { s.textContent = w; s.style.setProperty('--i', n++); } else for (const ch of w) { const l = document.createElement('span'); l.className = 'c'; l.textContent = ch; l.style.setProperty('--i', n++); s.append(l); } f.append(s); }
    c.replaceWith(f); } };
  walkIn(show); el.append(say, show); return el;
};
const title = split($('h1'), 'char'), lines = $$('.line').map(l => split(l, 'char')), scrubs = $$('.scrub').map(e => ({ el: split(e, 'word'), w: $$('.w', e), last: -1 }));
const letters = $$('.c', title).map(el => { const r = Math.random(); el.style.setProperty('--r', r.toFixed(3)); return { el, r, x: 0, y: 0 }; });
const place = () => { const on = $('.title').getBoundingClientRect(); for (const l of letters) { let x = l.el.offsetWidth / 2, y = l.el.offsetHeight / 2, e = l.el; while (e && !e.classList.contains('title')) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } l.x = x + on.left; l.y = y + on.top; } };

// ── the films ──
class Film {
  constructor(el) {
    this.el = el; this.n = +el.dataset.n; this.dir = el.dataset.film; this.stage = $('.pin', el); this.frames = Array(this.n).fill(null); this.at = 0; this.p = 0; this.started = false;
    this.focus = (el.dataset.focus || '.5 .5').split(' ').map(Number); this.zoom = +(el.dataset.zoom || 1); this.gain = +(el.dataset.gain || 1); this.calm = +(el.dataset.calm || 0); this.step = coarse && this.n > 30 ? 2 : 1;
  }
  load() {
    if (this.started) return; this.started = true; const order = [], seen = new Set(), add = i => { i = Math.min(this.n - 1, i); if (!seen.has(i)) { seen.add(i); order.push(i); } };
    for (let s = 16; s >= this.step; s >>= 1) for (let i = 0; i < this.n; i += s) add(i); add(this.n - 1);
    const next = async () => { while (order.length) { const i = order.shift(); try { const r = await fetch(new URL(`${this.dir}/${String(i).padStart(2, '0')}.webp`, import.meta.url)); this.frames[i] = await createImageBitmap(await r.blob()); } catch {} } };
    for (let k = 0; k < 5; k++) next();
  }
  /** The nearest pictures either side of where we are, and how far between them. */
  pair() { let lo = Math.floor(this.at), hi = lo + 1; while (lo >= 0 && !this.frames[lo]) lo--; while (hi < this.n && !this.frames[hi]) hi++; if (lo < 0) lo = hi; if (hi >= this.n) hi = lo; const a = this.frames[lo], b = this.frames[hi]; return a ? [a, b, hi > lo ? clamp((this.at - lo) / (hi - lo)) : 0] : null; }
}
const films = $$('[data-film]').map(e => new Film(e)), film = n => films.find(f => f.dir === n);

// ── sound, only if asked for ──
let ac = null, bus = null, tape = null, on = false; const cache = new Map(), beds = {};
const audio = n => { if (!cache.has(n)) cache.set(n, fetch(new URL(`../play/audio/${n}.mp3`, import.meta.url)).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))); return cache.get(n); };
const wake = () => { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); bus = ac.createGain(); bus.connect(ac.destination); } ac.resume(); };
const bed = (n, v) => { if (!on && !beds[n]) return; if (!beds[n]) { if (v < 0.005) return; const g = ac.createGain(); g.gain.value = 0; g.connect(bus); beds[n] = g; audio(n).then(b => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.1; s.loopEnd = b.duration - 0.25; s.connect(g); s.start(0, 0.1); }); } beds[n].gain.setTargetAtTime(v, ac.currentTime, 0.25); };
const once = async (n, v = 1, to) => { const b = await audio(n), s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = v; s.connect(g).connect(to || bus); s.start(); return s; };
const cue = (n, v) => { if (on) once(n, v); };
const ears = $$('[data-sound]');
for (const b of ears) b.onclick = () => { on = !on; wake(); bus.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, 0.25); for (const e of ears) { e.setAttribute('aria-pressed', on); e.querySelector('span').textContent = on ? 'Turn the sound off' : 'Turn the sound on'; } if (on) once('v_site', 0.9); };

// ── the torch ──
const torch = { x: innerWidth * 0.5, y: innerHeight * 0.45, tx: 0, ty: 0, held: false, on: 0, seen: -1e9 };
let noise = 0, quiet = 0, idle = 0, lastY = scrollY, out = 0;
const aim = (x, y) => { const d = Math.hypot(x - torch.tx, y - torch.ty); if (torch.held) noise = Math.min(1.5, noise + d * 0.0016); torch.tx = x; torch.ty = y; torch.held = true; torch.seen = performance.now(); idle = 0; };
addEventListener('pointermove', e => aim(e.clientX, e.clientY), { passive: true });
addEventListener('pointerdown', e => aim(e.clientX, e.clientY), { passive: true });

// ── tallies: forty strokes, eight bundles ──
const tally = $('#tally'), strokes = [];
for (let g = 0; g < 8; g++) for (let k = 0; k < 5; k++) {
  const x = (g % 4) * 118 + 14, y = Math.floor(g / 4) * 150 + 16, r = () => (Math.random() - 0.5) * 7, l = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  l.setAttribute('d', k < 4 ? `M${x + k * 21 + r()} ${y + r()}q${r()} 55 ${r()} ${108 + r()}` : `M${x - 14} ${y + 26 + r()}q45 ${28 + r()} ${98 + r()} ${52 + r()}`); l.setAttribute('pathLength', 1); tally.append(l); strokes.push(l);
}
const num = $('#num'); let shown = 0;

// ── portraits: they change while your light is elsewhere ──
const pics = $$('.portraits figure').map(f => { const [a, b] = $$('img', f); return { f, a, b, lit: 0, seen: 0, wrong: false, alt: [a.alt, b.alt] }; });

// ── tapes ──
const tapes = $$('.tapes li').map(li => {
  const q = $('p', li), b = $('button', li), wave = $('canvas', li), label = b.getAttribute('aria-label'); split(q, 'word'); const words = $$('.w', q), lead = +(b.dataset.lead || 0.3);
  const lens = words.map(w => w.textContent.length + (/[.!?]/.test(w.textContent) ? 7 : 2)), total = lens.reduce((a, c) => a + c, 0); let acc = 0; const at = lens.map(l => { const v = acc / total; acc += l; return v; });
  const me = { li, wave, words, at, lead, b, off() { li.classList.remove('on'); b.setAttribute('aria-label', label); words.forEach(w => w.classList.remove('said')); if (tape === me) tape = null; } };
  b.onclick = async () => {
    wake(); const was = tape === me, old = tape; if (old) { old.off(); try { old.src?.stop(); } catch {} } if (was) return;
    tape = me; li.classList.add('on'); b.setAttribute('aria-label', label.replace('Play', 'Stop')); me.an = ac.createAnalyser(); me.an.fftSize = 1024; me.an.connect(ac.destination); me.t0 = Infinity;
    const s = await once(b.dataset.v, 1, me.an); if (tape !== me) { s.stop(); return; } me.src = s; me.t0 = ac.currentTime; me.len = s.buffer.duration; s.onended = () => me.off();
  };
  return me;
});
function playTape(m) {
  if (!m.an) return; const t = (ac.currentTime - m.t0 - m.lead) / (m.len - m.lead - 0.35); m.words.forEach((w, i) => w.classList.toggle('said', t >= m.at[i]));
  const c = m.wave, k = Math.min(devicePixelRatio, 2); if (c.width !== Math.round(c.clientWidth * k) || c.height !== Math.round(c.clientHeight * k)) { c.width = Math.round(c.clientWidth * k); c.height = Math.round(c.clientHeight * k); }
  const d = new Float32Array(1024); m.an.getFloatTimeDomainData(d); const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#c4190f'; x.lineWidth = 1.5 * k; x.beginPath();
  for (let i = 0; i < 256; i++) { const e = Math.sin(Math.PI * i / 255); x.lineTo(i / 255 * c.width, c.height * (0.5 + d[i * 2] * 1.5 * e)); } x.stroke();
}

// ── where everything is ──
const scenes = Object.fromEntries(films.map(f => [f.dir, f])), count = $('.count'), hideSay = $('#hide-say'), bar = $('.bar'), end = $('.end'), scrawls = $$('.scrawl');
let hideText = '', said = {}, ringAt = 0, bell = 0, shake = 0, glitch = 0;
const progress = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };
const write = (el, s) => { if (hideText === s) return; hideText = s; el.classList.remove('in'); void el.offsetWidth; el.textContent = s; el.classList.add('in'); };

let stage = null, last = performance.now(), born = 0, drag = 0, coarser = 1;
const size = () => { place(); if (!stage) return; const k = Math.min(devicePixelRatio || 1, 1.5, 2200 / innerWidth) * coarser; stage.canvas.width = Math.round(innerWidth * k); stage.canvas.height = Math.round(innerHeight * k); stage.k = k; };

function tick(now) {
  requestAnimationFrame(tick); if (document.hidden) return;
  // if frames keep coming late, draw the light more coarsely
  if (stage && now - last < 300) { drag += ((now - last > 24 ? 1 : 0) - drag) * 0.02; if (drag > 0.6 && coarser > 0.45) { coarser *= 0.8; drag = 0; size(); } }
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000; last = now; const H = innerHeight, W = innerWidth;
  const moved = Math.abs(scrollY - lastY); lastY = scrollY; if (moved) idle = 0; idle += dt; noise = Math.max(0, Math.min(1.5, noise + moved * 0.0022) - dt * 1.4); quiet = noise < 0.12 ? quiet + dt : 0;

  // torch: yours if you're holding it, otherwise it wanders
  const loose = !torch.held || (coarse && now - torch.seen > 1600), sway = calm ? 0 : 1, wx = W * (0.5 + 0.2 * sway * Math.sin(t * 0.43)), wy = H * (0.46 + 0.13 * sway * Math.sin(t * 0.61 + 1));
  const e = 1 - Math.exp(-dt * (loose ? 1.6 : 9)); torch.x += ((loose ? wx : torch.tx) - torch.x) * e; torch.y += ((loose ? wy : torch.ty) - torch.y) * e;
  const age = (now - born) / 1000, strike = born ? (age < 1.3 && !calm ? (wobble(age * 23) > 0.55 ? 0.8 : 0.08) * smooth(0.05, 0.5, age) : 1) : 0;
  // it doesn't like being left alone
  const dying = idle > 22 && !calm ? (wobble(t * 9) < smooth(22, 27, idle) * 0.7 ? 0.1 : 1) : 1;
  torch.on += (strike * dying * (calm ? 1 : 0.94 + 0.06 * wobble(t * 11)) * (1 - out) - torch.on) * (1 - Math.exp(-dt * 26));

  // which film, if any, is behind this part of the page
  let live = null, top = 0, bottom = 0, best = 0;
  for (const f of films) {
    const r = f.el.getBoundingClientRect(); if (r.top < H * 3 && r.bottom > -H * 2) f.load();
    const a = f.stage.getBoundingClientRect(), v = Math.min(H, a.bottom) - Math.max(0, a.top); f.p = calm ? f.calm : progress(f.el);
    const to = f.p * (f.n - 1); f.at += (to - f.at) * (calm ? 1 : 1 - Math.exp(-dt * 11)); if (Math.abs(to - f.at) < 0.004) f.at = to;
    if (v > best) { best = v; live = f; top = a.top; bottom = a.bottom; }
  }

  // corridor
  const w = scenes.walk, open = calm ? 1 : 1 - smooth(0.03, 0.17, w.p); if (open > 0 && !calm) letters.forEach((l, i) => { const near = 1 - smooth(20, 260, Math.hypot(torch.x - l.x, torch.y - l.y)), s = near * torch.on * (torch.held ? 1 : 0.4), o = 1 - open, j = Math.floor(t * 24); l.el.style.transform = `translate(${(wobble(j + i * 9) - 0.5) * 9 * s + (l.r - 0.5) * 340 * o}px,${(wobble(j + i * 9 + 50) - 0.5) * 7 * s - (0.3 + l.r) * 190 * o}px) rotate(${(wobble(j + i * 7) - 0.5) * 5 * s + (l.r - 0.5) * 60 * o}deg)`; }); $('.title').style.cssText = `--open:${open};visibility:${open > 0.01 ? 'visible' : 'hidden'}`;
  for (const l of lines) { const at = +l.dataset.at, f = films.find(f => f.el.contains(l)), d = (f.p - at) / (f === w ? 0.075 : 0.17); l.style.setProperty('--o', smooth(-1, -0.2, d).toFixed(3)); l.style.setProperty('--x', smooth(0.55, 1, d).toFixed(3)); }
  const caught = w.p > 0.915 && live === w; if (caught && !said.caught) { said.caught = true; cue('s_scream1', 0.65); cue('s_sub', 0.8); glitch = 1; } if (w.p < 0.8) said.caught = false;
  bar.classList.toggle('in', calm ? scrollY > H * 0.8 : w.p > 0.2);

  // counting
  const cp = progress(count), n = calm ? 40 : Math.round(clamp(cp / 0.7) * 39) + 1; count.style.setProperty('--end', (calm ? 1 : smooth(0.74, 0.84, cp)).toFixed(3));
  if (n !== shown) { if (n > shown && count.getBoundingClientRect().top < 1 && cp < 0.74) { cue('s_click', 0.25); num.animate?.([{ scale: 1.035, opacity: 0.75 }, { scale: 1, opacity: 1 }], { duration: 160 }); } shown = n; num.textContent = n; strokes.forEach((s, i) => s.classList.toggle('in', i < n)); }

  // the wardrobe can tell whether you're keeping still
  const h = scenes.hide; if (live === h && !calm) {
    if (h.p > 0.9) { write(hideSay, '“There’s nobody in the wardrobe, darling. Is there?”'); if (!said.hide) { said.hide = true; cue('v_h_borrow2', 1); } }
    else if (h.p < 0.12) write(hideSay, 'Get in the wardrobe.'); else if (noise > 0.4) write(hideSay, 'It heard that.'); else if (quiet > 0.8) write(hideSay, h.p > 0.6 ? 'Don’t breathe.' : 'Good. Keep still.'); if (h.p < 0.5) said.hide = false;
  }
  const m = scenes.mirror; if (m.p > 0.13 && live === m && !said.mirror) { said.mirror = true; glitch = 0.7; cue('s_sting3', 0.4); } if (m.p < 0.05) said.mirror = false;

  // the telephone: ring, ring, and a breath
  const ringing = live === scenes.phone && best > H * 0.5; if (ringing) { ringAt += dt; shake = ringAt % 6 < 2.4 && !calm ? 1 : 0; if (on && !(bell && ringAt - bell < 12)) { bell = ringAt; ringAt = bell = 12.001; cue('s_ring', 0.35); } } else { ringAt = bell = 0; shake = 0; } end.classList.toggle('ring', !!shake);
  glitch = Math.max(0, glitch - dt * 1.7);

  // words lighting up as they're read
  for (const s of scrubs) { const r = s.el.getBoundingClientRect(); if (r.top > H * 1.1 || r.bottom < -50) continue; const v = calm ? 1 : clamp((H * 0.92 - r.top) / (H * 0.42 + r.height)), k = Math.round(v * (s.w.length + 5)); if (k !== s.last) { s.last = k; s.w.forEach((x, i) => x.classList.toggle('in', i < k)); } }
  // writing that only shows under the light
  const R = Math.max(230, Math.min(W, H) * 0.42);
  for (const s of scrawls) { const r = s.getBoundingClientRect(); if (r.top > H + 100 || r.bottom < -100) continue; s.style.setProperty('--mx', `${torch.x - r.left}px`); s.style.setProperty('--my', `${torch.y - r.top}px`); s.style.opacity = torch.on; }
  // the paintings
  for (const q of pics) {
    const r = q.f.getBoundingClientRect(); if (r.top > H || r.bottom < 0) { if (q.seen > 0.35) turn(q); q.seen = 0; continue; }
    const dx = Math.max(r.left - torch.x, 0, torch.x - r.right), dy = Math.max(r.top - torch.y, 0, torch.y - r.bottom), lit = (1 - smooth(0, R * 0.62, Math.hypot(dx, dy))) * torch.on; q.lit += (lit - q.lit) * (1 - Math.exp(-dt * 12));
    q.f.style.setProperty('--lit', q.lit.toFixed(3)); q.f.style.setProperty('--mx', `${torch.x - r.left}px`); q.f.style.setProperty('--my', `${torch.y - r.top}px`);
    if (q.lit > 0.7) q.seen += dt; else if (q.lit < 0.06 && q.seen > 0.35) { turn(q); q.seen = 0; }
  }
  if (tape) playTape(tape);

  if (on) {
    const near = live === w ? w.p : 0, hid = live === h ? h.p : 0;
    bed('l_rain', 0.2 - 0.1 * hid); bed('l_drone', 0.1 + near * 0.4 + hid * 0.3); bed('l_breath', Math.max(near > 0.3 ? near * 0.8 : 0, hid > 0.35 ? hid * 0.9 : 0)); bed('l_heart', hid * 0.7); bed('l_musicbox', cp > 0 && cp < 0.8 ? 0.22 : 0); bed('l_water', live === m ? 0.25 : 0);
  }
  if (stage) {
    const f = live, pr = f?.pair(), zoom = f ? f.zoom * (1 + (calm ? 0 : f.p * 0.05)) : 1;
    // keep the picture's edges off the screen; at the very end of the corridor, follow the face
    const vr = W / H, ar = 16 / 9, hx = Math.min(1, vr / ar) / (2.14 * zoom), hy = Math.min(1, ar / vr) / (2.14 * zoom), fx = f === w ? 0.5 + 0.22 * smooth(0.965, 1, f.p) : f?.focus[0] ?? 0.5;
    const soft = v => 110 * clamp(1 - v / 140);
    stage.draw({ scale: stage.k, t: calm ? 0 : t % 1000, x: torch.x, y: torch.y, on: torch.on, r: R * 1.25, scroll: scrollY, top: top - soft(top), bottom: bottom + soft(H - bottom), alpha: pr && best > 0 ? (0.15 + 0.85 * smooth(0, 1.2, age)) * (1 - out) : 0, a: pr?.[0], b: pr?.[1], mix: pr?.[2] || 0,
      fx: clamp(fx, hx + 0.012, 0.988 - hx), fy: clamp(f?.focus[1] ?? 0.5, hy + 0.012, 0.988 - hy), zoom, gain: f?.gain ?? 1, glitch: calm ? 0 : Math.max(glitch, caught ? 0.12 : 0), shake, look: calm ? 0 : 1 });
  }
}
function turn(q) { q.wrong = !q.wrong; q.f.classList.toggle('wrong', q.wrong); q.a.alt = q.wrong ? q.alt[1] : q.alt[0]; }
pics.forEach(q => { q.b.alt = ''; });

// ── going in ──
for (const a of $$('a.go')) a.addEventListener('click', e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button || calm) return; e.preventDefault(); root.classList.add('leaving'); cue('s_slam1', 0.6);
  const t0 = performance.now(), dim = () => { out = clamp((performance.now() - t0) / 420); if (out < 1) requestAnimationFrame(dim); else location.href = a.href; }; dim();
});
addEventListener('pageshow', () => { out = 0; root.classList.remove('leaving'); });
const name = document.title; document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Where did you go?' : name; if (ac) document.hidden ? ac.suspend() : ac.resume(); });

film('walk').load();
addEventListener('resize', size);
stage = await createStage($('#wall')); size();
const wait = new Promise(r => setTimeout(r, 2500)); await Promise.race([Promise.all([document.fonts.ready, (async () => { while (!film('walk').frames[0]) await new Promise(r => setTimeout(r, 30)); })()]), wait]);
born = performance.now(); root.classList.add('lit'); root.dataset.stage = stage.kind;
requestAnimationFrame(tick);
