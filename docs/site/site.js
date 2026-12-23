// It walks when you scroll.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const walk = document.getElementById('walk'), film = document.getElementById('film'), hear = document.getElementById('hear');
const N = 40, frames = Array(N).fill(null), ctx = film.getContext('2d'), lines = [...document.querySelectorAll('.line')];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
let shown = -1, ticking = false, sound = null, p = 0;

function paint(i) {
  let k = i; while (k >= 0 && !frames[k]) k--;
  if (k < 0 || k === shown) return; shown = k;
  const f = frames[k]; if (film.width !== f.width) { film.width = f.width; film.height = f.height; }
  ctx.drawImage(f, 0, 0); walk.classList.add('ready');
}
function update() {
  ticking = false;
  p = clamp(-walk.getBoundingClientRect().top / (walk.offsetHeight - innerHeight));
  paint(Math.round(p * (N - 1)));
  const open = 1 - clamp((p - 0.04) / 0.12);
  walk.style.setProperty('--open', open); walk.style.setProperty('--shown', open > 0 ? 'visible' : 'hidden');
  for (const l of lines) { const at = +l.style.getPropertyValue('--at'), d = (p - at) / 0.085; l.style.setProperty('--o', clamp(1.4 - Math.abs(d) * 1.6)); }
  sound?.(p);
}
const later = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };

if (!still) {
  addEventListener('scroll', later, { passive: true }); addEventListener('resize', later); update();
  const load = async i => { try { const r = await fetch(new URL(`walk/${String(i).padStart(2, '0')}.webp`, import.meta.url)); frames[i] = await createImageBitmap(await r.blob()); if (Math.round(p * (N - 1)) >= i) { shown = -1; later(); } } catch {} };
  // a few spread through first, so an early scroll still has something to show
  const order = [0, 8, 16, 24, 32, 39]; for (let i = 0; i < N; i++) if (!order.includes(i)) order.push(i);
  const next = async () => { while (order.length) await load(order.shift()); }; next(); next(); next(); next();
}

// ── sound, only if asked for ──
let ac = null, bus = null, tape = null; const cache = new Map();
const audio = n => { if (!cache.has(n)) cache.set(n, fetch(new URL(`../play/audio/${n}.mp3`, import.meta.url)).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))); return cache.get(n); };
const wake = () => { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); bus = ac.createGain(); bus.connect(ac.destination); } ac.resume(); };
const loop = async (n, v = 0) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = await audio(n); s.loop = true; s.loopStart = 0.1; s.loopEnd = s.buffer.duration - 0.25; g.gain.value = v; s.connect(g).connect(bus); s.start(); return g; };
const once = async (n, v = 1) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = await audio(n); g.gain.value = v; s.connect(g).connect(ac.destination); s.start(); return s; };
hear.onclick = async () => {
  const on = hear.getAttribute('aria-pressed') !== 'true'; hear.setAttribute('aria-pressed', on); hear.textContent = on ? 'Turn the sound off' : 'Turn the sound on'; wake();
  bus.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, 0.3);
  if (on && !sound) {
    once('v_site', 0.9);
    const [rain, drone, breath] = await Promise.all([loop('l_rain', 0.25), loop('l_drone'), loop('l_breath')]); let done = false; audio('s_scream1');
    sound = q => { const t = ac.currentTime, away = clamp((scrollY - walk.offsetHeight + innerHeight) / innerHeight), k = 1 - away;
      drone.gain.setTargetAtTime((0.12 + q * 0.45) * (0.35 + 0.65 * k), t, 0.2); breath.gain.setTargetAtTime(q > 0.3 ? (q - 0.3) * 1.1 * k : 0, t, 0.2); rain.gain.setTargetAtTime(0.25 - 0.12 * q, t, 0.2);
      if (q > 0.9 && !done && hear.getAttribute('aria-pressed') === 'true') { done = true; once('s_scream1', 0.7); } if (q < 0.6) done = false; };
    update();
  }
};

// ── tapes ──
for (const li of document.querySelectorAll('.tapes li')) {
  const b = li.querySelector('button'), label = b.getAttribute('aria-label');
  b.onclick = async () => {
    wake(); const was = tape?.li === li; if (tape) { try { tape.s?.stop(); } catch {} tape.off(); }
    if (was) return;
    const me = { li, off() { li.classList.remove('on'); b.setAttribute('aria-label', label); if (tape === me) tape = null; } }; tape = me;
    li.classList.add('on'); b.setAttribute('aria-label', label.replace('Play', 'Stop'));
    const s = await once(b.dataset.v); if (tape !== me) { s.stop(); return; } me.s = s; s.onended = () => me.off();
  };
}

// ── the paintings change when you aren't looking ──
const pic = document.getElementById('portrait'); let seen = false;
new Image().src = pic.dataset.other;
new IntersectionObserver(([e]) => {
  if (e.isIntersecting) { if (e.intersectionRatio > 0.5) seen = true; }
  else if (seen) { seen = false; const a = pic.src; pic.src = pic.dataset.other; pic.dataset.other = a; pic.alt = pic.src.includes('_x') ? 'The same portrait. He has no eyes, and his mouth is open much too wide.' : 'A cracked oil portrait of a severe, grey-bearded man in a black coat.'; }
}, { threshold: [0, 0.6] }).observe(pic);

// ── the telephone ──
if (!still) new IntersectionObserver(([e]) => { document.body.classList.toggle('ring', e.isIntersecting); if (e.isIntersecting && hear.getAttribute('aria-pressed') === 'true') once('s_ring', 0.35); }, { threshold: 0.6 }).observe(document.querySelector('.end'));

const title = document.title;
document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Where did you go?' : title; if (ac) document.hidden ? ac.suspend() : ac.resume(); });
