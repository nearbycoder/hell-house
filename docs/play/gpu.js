// WebGPU: takes the lists the Blood side writes each frame and draws them.
const FOV_NEAR = 0.04, FOV_FAR = 60, CUBE_NEAR = 0.1, CUBE_FAR = 14, SLOTS = 6;
const NO_SHADOW = 1, GLASS_ONLY = 2, NOT_IN_GLASS = 4;
const LAYERS = 20;

// ── small matrix kit, column-major, depth 0..1 ──
const mul = (a, b, o = new Float32Array(16)) => {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
};
const persp = (fovy, aspect, n, f) => {
  const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
  o[0] = t / aspect; o[5] = t; o[10] = f / (n - f); o[11] = -1; o[14] = n * f / (n - f);
  return o;
};
const ortho = (l, r, b, t, n, f) => {
  const o = new Float32Array(16);
  o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = 1 / (n - f);
  o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = n / (n - f); o[15] = 1;
  return o;
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const basis = (e, r, u, f) => new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1]);
const look = (e, f) => {
  const r = norm(cross(f, Math.abs(f[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0]));
  return basis(e, r, cross(r, f), f);
};
function invert(m) {
  const a = Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, c) => c < 4 ? m[c * 4 + r] : +(c - 4 === r)));
  for (let i = 0; i < 4; i++) {
    let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-12; for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++) if (r !== i) { const k = a[r][i]; for (let c = 0; c < 8; c++) a[r][c] -= k * a[i][c]; }
  }
  const o = new Float32Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][c + 4];
  return o;
}
const FACES = [
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
];
/** Does a box touch what this matrix can see? */
function seen(m, lo, hi) {
  let out = 63;
  for (let i = 0; i < 8 && out; i++) {
    const x = i & 1 ? hi[0] : lo[0], y = i & 2 ? hi[1] : lo[1], z = i & 4 ? hi[2] : lo[2];
    const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13];
    const Z = m[2] * x + m[6] * y + m[10] * z + m[14], W = m[3] * x + m[7] * y + m[11] * z + m[15];
    out &= (X < -W) | (X > W) << 1 | (Y < -W) << 2 | (Y > W) << 3 | (Z < 0) << 4 | (Z > W) << 5;
  }
  return !out;
}

export async function createRenderer(canvas, base, progress = () => {}) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('nogpu');
  const lim = adapter.limits;
  const dev = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: Math.min(lim.maxStorageBufferBindingSize, 1 << 27) } });
  const small = Math.min(screen.width, screen.height) < 500;
  const fmt = navigator.gpu.getPreferredCanvasFormat();
  const ctx = canvas.getContext('webgpu');
  ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque' });

  const names = ['common', 'depth', 'light', 'scene', 'air', 'bloom', 'lens', 'film'];
  const src = Object.fromEntries(await Promise.all(names.map(async n => {
    const r = await fetch(new URL(`shaders/${n}.wgsl`, base)); if (!r.ok) throw new Error(`shader ${n}: ${r.status}`);
    return [n, await r.text()];
  })));
  const mod = (label, code) => dev.createShaderModule({ label, code });
  const mDepth = mod('depth', src.depth), mScene = mod('scene', src.common + src.light + src.scene);
  const mAir = mod('air', src.common + src.light + src.air), mBloom = mod('bloom', src.bloom);
  const mLens = mod('lens', src.common + src.lens), mFilm = mod('film', src.common + src.film);

  const U = GPUBufferUsage, T = GPUTextureUsage, S = GPUShaderStage, VF = S.VERTEX | S.FRAGMENT;
  const buf = (size, usage, label) => dev.createBuffer({ size: Math.ceil(size / 4) * 4, usage: usage | U.COPY_DST, label });
  const tex2 = (w, h, format, usage, extra = {}) => dev.createTexture({ size: [Math.max(1, w), Math.max(1, h), extra.layers || 1], format, usage, mipLevelCount: extra.mips || 1 });

  // ── pictures ──
  const texSize = small ? 512 : 1024, mips = Math.log2(texSize) + 1;
  const art = tex2(texSize, texSize, 'rgba8unorm-srgb', T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT, { layers: LAYERS, mips });
  let got = 0;
  await Promise.all(Array.from({ length: LAYERS }, async (_, i) => {
    const r = await fetch(new URL(`tex/${String(i).padStart(2, '0')}.webp`, base)); if (!r.ok) throw new Error(`picture ${i}: ${r.status}`);
    const bmp = await createImageBitmap(await r.blob(), { resizeWidth: texSize, resizeHeight: texSize, resizeQuality: 'high' });
    dev.queue.copyExternalImageToTexture({ source: bmp }, { texture: art, origin: [0, 0, i] }, [texSize, texSize]);
    bmp.close(); progress(++got / LAYERS);
  }));
  const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  {
    const code = `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
      struct V { @builtin(position) p: vec4f, @location(0) u: vec2f }
      @vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1)); return V(vec4f(p, 0, 1), p * vec2f(0.5, -0.5) + 0.5); }
      @fragment fn fs(v: V) -> @location(0) vec4f { return textureSampleLevel(t, s, v.u, 0); }`;
    const m = mod('mips', code);
    const p = dev.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: 'rgba8unorm-srgb' }] } });
    const enc = dev.createCommandEncoder();
    for (let l = 0; l < LAYERS; l++) for (let k = 1; k < mips; k++) {
      const v = lv => art.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: lv, mipLevelCount: 1 });
      const ps = enc.beginRenderPass({ colorAttachments: [{ view: v(k), loadOp: 'clear', storeOp: 'store' }] });
      ps.setPipeline(p); ps.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: v(k - 1) }, { binding: 1, resource: linear }] }));
      ps.draw(3); ps.end();
    }
    dev.queue.submit([enc.finish()]);
  }
  const aniso = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
  const cmp = dev.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });

  // ── fixed-size things ──
  const cubeSize = small ? 256 : 512;
  const torchMap = tex2(1024, 1024, 'depth32float', T.TEXTURE_BINDING | T.RENDER_ATTACHMENT);
  const moonMap = tex2(2048, 2048, 'depth32float', T.TEXTURE_BINDING | T.RENDER_ATTACHMENT);
  const cubeMap = tex2(cubeSize, cubeSize, 'depth32float', T.TEXTURE_BINDING | T.RENDER_ATTACHMENT, { layers: SLOTS * 6 });
  const faceViews = Array.from({ length: SLOTS * 6 }, (_, i) => cubeMap.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  const GSIZE = 4 * 64 + 12 * 16 + 8 * 48;
  const gData = new Float32Array(GSIZE / 4), gBuf = buf(GSIZE, U.UNIFORM), gMirror = buf(GSIZE, U.UNIFORM);
  const vpBuf = buf(256 * (2 + SLOTS * 6), U.UNIFORM);
  const matBuf = buf(1024 * 64, U.STORAGE), drawBuf = buf(256 * 48, U.STORAGE), hudBuf = buf(4096 * 48, U.VERTEX);

  const L = (entries, label) => dev.createBindGroupLayout({ entries, label });
  const lDepth = L([
    { binding: 0, visibility: S.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 64 } },
    { binding: 1, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } }]);
  const lLight = L([
    { binding: 0, visibility: VF, buffer: {} },
    { binding: 1, visibility: VF, texture: { sampleType: 'depth' } },
    { binding: 2, visibility: VF, texture: { sampleType: 'depth', viewDimension: 'cube-array' } },
    { binding: 3, visibility: VF, texture: { sampleType: 'depth' } },
    { binding: 4, visibility: VF, sampler: { type: 'comparison' } }]);
  const lScene = L([
    { binding: 0, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: S.FRAGMENT, texture: { viewDimension: '2d-array' } }, { binding: 3, visibility: S.FRAGMENT, sampler: {} },
    { binding: 4, visibility: S.FRAGMENT, texture: {} }]);
  const lAir = L([{ binding: 0, visibility: S.FRAGMENT, texture: { sampleType: 'depth' } }]);

  const vbuf = [{ arrayStride: 48, attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' }, { shaderLocation: 3, offset: 32, format: 'float32x4' }] }];
  const pl = (...g) => dev.createPipelineLayout({ bindGroupLayouts: g });
  const HDR = 'rgba16float';
  const depthState = (o = {}) => ({ format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', ...o });
  const full = (m, fs, format, layout = 'auto') => dev.createRenderPipelineAsync({ label: fs, layout, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: fs, targets: [{ format }] } });
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const [pDepth, pScene, pDust, pAir, pFirst, pDown, pUp, pLens, pFilm, pHud] = await Promise.all([
    dev.createRenderPipelineAsync({ layout: pl(lDepth), vertex: { module: mDepth, buffers: vbuf }, depthStencil: depthState({ depthBias: 2, depthBiasSlopeScale: 1.5 }), primitive: { cullMode: 'none' } }),
    dev.createRenderPipelineAsync({ layout: pl(lLight, lScene), vertex: { module: mScene, entryPoint: 'vs', buffers: vbuf }, fragment: { module: mScene, entryPoint: 'fs', targets: [{ format: HDR }] }, depthStencil: depthState(), primitive: { cullMode: 'none' } }),
    dev.createRenderPipelineAsync({ layout: pl(lLight, lScene), vertex: { module: mScene, entryPoint: 'dust_vs' }, fragment: { module: mScene, entryPoint: 'dust_fs', targets: [{ format: HDR, blend: add }] }, depthStencil: depthState({ depthWriteEnabled: false }), primitive: { topology: 'triangle-strip' } }),
    full(mAir, 'fs', HDR, pl(lLight, lAir)), full(mBloom, 'first', HDR), full(mBloom, 'down', HDR),
    dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mBloom, entryPoint: 'vs' }, fragment: { module: mBloom, entryPoint: 'up', targets: [{ format: HDR, blend: add }] } }),
    full(mLens, 'fs', 'rgba8unorm'), full(mFilm, 'fs', fmt),
    dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mFilm, entryPoint: 'hud_vs', buffers: [{ arrayStride: 48, stepMode: 'instance', attributes: [0, 1, 2].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })) }] },
      fragment: { module: mFilm, entryPoint: 'hud_fs', targets: [{ format: fmt, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-strip' } }),
  ]);
  const bg = (layout, ...r) => dev.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });
  const bDepth = bg(lDepth, { buffer: vpBuf, size: 64 }, { buffer: matBuf }, { buffer: drawBuf });
  const lightBind = b => bg(lLight, { buffer: b }, torchMap.createView(), cubeMap.createView({ dimension: 'cube-array' }), moonMap.createView(), cmp);
  const bLight = lightBind(gBuf), bLightMirror = lightBind(gMirror);
  const dummy = tex2(1, 1, HDR, T.TEXTURE_BINDING);
  const sceneBind = glass => bg(lScene, { buffer: matBuf }, { buffer: drawBuf }, art.createView({ dimension: '2d-array' }), aniso, glass.createView());
  const bSceneMirror = sceneBind(dummy);

  // ── letters ──
  const cell = 128, font = 80;
  const adv = new Float32Array(192);
  const glyphs = tex2(cell * 16, cell * 12, 'rgba8unorm', T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT);
  {
    const c = new OffscreenCanvas(cell * 16, cell * 12), x = c.getContext('2d', { willReadFrequently: true });
    const layer = blur => {
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < 192; i++) {
        x.font = `${font}px "${i < 96 ? 'HH Title' : 'HH Body'}", serif`;
        const ch = String.fromCharCode(32 + i % 96), ox = (i % 16) * cell + 24, oy = Math.floor(i / 16) * cell + 92;
        adv[i] = x.measureText(ch).width / font;
        x.save(); x.beginPath(); x.rect(ox - 24, oy - 92, cell, cell); x.clip(); x.fillStyle = '#fff';
        if (blur) { x.shadowColor = '#fff'; x.shadowBlur = 16; for (let k = 0; k < 2; k++) x.fillText(ch, ox, oy); } else x.fillText(ch, ox, oy);
        x.restore();
      }
      return x.getImageData(0, 0, c.width, c.height);
    };
    const a = layer(false), b = layer(true);
    for (let i = 0; i < a.data.length; i += 4) { a.data[i + 1] = b.data[i]; a.data[i + 2] = 0; a.data[i + 3] = 255; }
    dev.queue.writeTexture({ texture: glyphs }, a.data, { bytesPerRow: c.width * 4 }, [c.width, c.height]);
  }

  // ── things sized to the window ──
  let R = null, scale = small ? 0.7 : 1, W = 0, H = 0;
  function resize() {
    W = canvas.width; H = canvas.height;
    const w = Math.max(2, Math.round(W * scale / 2) * 2), h = Math.max(2, Math.round(H * scale / 2) * 2);
    if (R && R.w === w && R.h === h) return;
    if (R) for (const t of R.all) t.destroy();
    const A = T.TEXTURE_BINDING | T.RENDER_ATTACHMENT;
    const hdr = tex2(w, h, HDR, A), depth = tex2(w, h, 'depth32float', A), air = tex2(w / 2, h / 2, HDR, A), ldr = tex2(w, h, 'rgba8unorm', A);
    const glass = tex2(w / 2, h / 2, HDR, A), glassDepth = tex2(w / 2, h / 2, 'depth32float', T.RENDER_ATTACHMENT);
    const blooms = []; for (let i = 0, bw = w >> 1, bh = h >> 1; i < 6 && bw > 4 && bh > 4; i++, bw >>= 1, bh >>= 1) blooms.push(tex2(bw, bh, HDR, A));
    const v = t => t.createView();
    R = {
      w, h, all: [hdr, depth, air, ldr, glass, glassDepth, ...blooms], hdr: v(hdr), depth: v(depth), air: v(air), ldr: v(ldr), glass: v(glass), glassDepth: v(glassDepth), blooms: blooms.map(v),
      bScene: sceneBind(glass), bAir: bg(lAir, v(depth)),
      bFirst: bg(pFirst.getBindGroupLayout(0), v(hdr), linear),
      bDown: blooms.slice(0, -1).map(b => bg(pDown.getBindGroupLayout(0), v(b), linear)),
      bUp: blooms.slice(1).map(b => bg(pUp.getBindGroupLayout(0), v(b), linear)),
      bLens: bg(pLens.getBindGroupLayout(0), { buffer: gBuf }, v(hdr), v(air), v(blooms[0]), linear, v(depth)),
      bFilm: bg(pFilm.getBindGroupLayout(0), { buffer: gBuf }, v(ldr), linear),
      bHud: dev.createBindGroup({ layout: pHud.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: gBuf } }, { binding: 2, resource: linear }, { binding: 3, resource: glyphs.createView() }] }),
    };
  }

  // ── the house, cut into blocks so only what's in view is drawn ──
  let vb, chunks = [];
  function setMesh(data, first, count) {
    const cells = new Map(), tri = 36, step = 3.2;
    for (let i = first; i < first + count; i += 3) {
      const o = i * 12; let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) { x += data[o + k * 12]; y += data[o + k * 12 + 1]; z += data[o + k * 12 + 2]; }
      const key = `${Math.floor(x / 3 / step)},${Math.floor((y / 3 + 0.2) / 3.4)},${Math.floor(z / 3 / step)}`;
      let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(o);
    }
    const out = new Float32Array(count * 12); let at = 0; chunks = [];
    for (const list of cells.values()) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], start = at;
      for (const o of list) {
        out.set(data.subarray(o, o + tri), at);
        for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const q = data[o + k * 12 + a]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; }
        at += tri;
      }
      chunks.push({ first: first + start / 12, count: (at - start) / 12, lo, hi });
    }
    vb = buf(data.byteLength, U.VERTEX, 'house');
    dev.queue.writeBuffer(vb, 0, data); dev.queue.writeBuffer(vb, first * 48, out);
  }

  const vpAll = new Float32Array(64 * (2 + SLOTS * 6));
  const slots = Array.from({ length: SLOTS }, () => ({ id: -1, age: 1e9 }));
  const moonDir = norm([-0.35, -0.55, -0.75]);
  const moonVP = (() => { const c = [2, 1, 3], e = c.map((v, i) => v - moonDir[i] * 25); return mul(ortho(-15, 15, -13, 13, 1, 50), look(e, moonDir)); })();
  let grain = 1, moonDrawn = false, frame = 0, steps = small ? 8 : 14;

  function geometry(ps, vp, draws, n, skip, only) {
    ps.setVertexBuffer(0, vb);
    for (let i = 0; i < n; i++) {
      const o = i * 12, flags = draws[o + 8];
      if (flags & skip) continue;
      if (i === 0) { for (const c of chunks) if (seen(vp, c.lo, c.hi) && (!only || only(c))) ps.draw(c.count, 1, c.first, 0); }
      else ps.draw(draws[o + 1], 1, draws[o], i);
    }
  }
  const near = (p, r) => c => { let d = 0; for (let a = 0; a < 3; a++) { const v = Math.max(c.lo[a] - p[a], 0, p[a] - c.hi[a]); d += v * v; } return d < r * r; };

  function draw(g, mats, draws, lights, hud) {
    resize(); frame++;
    const n = draws.length / 12, nl = lights.length / 12, aspect = R.w / R.h;
    const eye = [g[0], g[1], g[2]], fwd = [g[4], g[5], g[6]], right = [g[8], g[9], g[10]], up = [g[12], g[13], g[14]];
    const fovy = aspect > 1 ? g[7] : 2 * Math.atan(Math.tan(g[7] / 2) / Math.max(0.55, aspect));
    const vp = mul(persp(fovy, aspect, FOV_NEAR, FOV_FAR), basis(eye, right, up, fwd));
    const tp = [g[16], g[17], g[18]], td = [g[20], g[21], g[22]];
    const torchVP = mul(persp(1.12, 1, 0.12, 26), look(tp, td));
    const flash = g[23];
    gData.set(vp, 0); gData.set(invert(vp), 16); gData.set(torchVP, 32); gData.set(moonVP, 48);
    gData.set(g.subarray(0, 36), 64);
    gData.set([...moonDir, 0.07 + flash * 9], 100);
    gData.set([R.w, R.h, 1 / R.w, 1 / R.h], 104);
    gData.set([nl, 0, frame % 1024, steps], 108);
    // which lamp owns which shadow
    const live = []; for (let i = 0; i < nl; i++) live.push(lights[i * 12 + 7]);
    for (const s of slots) if (s.id >= 0 && !live.includes(s.id)) s.id = -1;
    const redo = [];
    for (let i = 0; i < nl; i++) {
      let k = slots.findIndex(s => s.id === live[i]);
      if (k < 0 && live[i] < 50) { k = slots.findIndex(s => s.id < 0); if (k >= 0) { slots[k].id = live[i]; slots[k].age = 1e9; } }
      gData.set(lights.subarray(i * 12, i * 12 + 8), 112 + i * 12);
      gData.set([k, 0, 0, 0], 120 + i * 12);
      if (k >= 0) { slots[k].age++; if (slots[k].age > 1e8) redo.push([k, i]); }
    }
    if (!redo.length && nl) { let b = -1; for (let i = 0; i < nl; i++) { const k = gData[120 + i * 12]; if (k >= 0 && (b < 0 || slots[k].age > slots[gData[120 + b * 12]].age)) b = i; } if (b >= 0) redo.push([gData[120 + b * 12], b]); }
    gData.set([W, H, grain, 0], 112 + 7 * 12 + 8);
    dev.queue.writeBuffer(gBuf, 0, gData);
    dev.queue.writeBuffer(matBuf, 0, mats); dev.queue.writeBuffer(drawBuf, 0, draws);
    const nh = Math.min(4096, hud.length / 12); if (nh) dev.queue.writeBuffer(hudBuf, 0, hud, 0, nh * 12);

    vpAll.set(torchVP, 0); vpAll.set(moonVP, 64);
    const cubeVP = [];
    for (const [k, i] of redo) {
      slots[k].age = 0;
      const p = [lights[i * 12], lights[i * 12 + 1], lights[i * 12 + 2]], pr = persp(Math.PI / 2, 1, CUBE_NEAR, CUBE_FAR);
      for (let f = 0; f < 6; f++) { const m = mul(pr, basis(p, ...FACES[f])); vpAll.set(m, 64 * (2 + k * 6 + f)); cubeVP.push([k * 6 + f, m, p, lights[i * 12 + 3]]); }
    }
    dev.queue.writeBuffer(vpBuf, 0, vpAll);

    const enc = dev.createCommandEncoder();
    const shadow = (view, slot, m, skip, only) => {
      const ps = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      ps.setPipeline(pDepth); ps.setBindGroup(0, bDepth, [slot * 256]); geometry(ps, m, draws, n, skip, only); ps.end();
    };
    if (g[19] > 0.01) shadow(torchMap.createView(), 0, torchVP, NO_SHADOW | GLASS_ONLY);
    if (!moonDrawn) { shadow(moonMap.createView(), 1, moonVP, NO_SHADOW | GLASS_ONLY); moonDrawn = true; }
    for (const [slot, m, p, r] of cubeVP) shadow(faceViews[slot], 2 + slot, m, NO_SHADOW | GLASS_ONLY, near(p, r));

    const scene = (color, depthView, light, bind, m, skip) => {
      const ps = enc.beginRenderPass({
        colorAttachments: [{ view: color, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      ps.setPipeline(pScene); ps.setBindGroup(0, light); ps.setBindGroup(1, bind); geometry(ps, m, draws, n, skip);
      if (!(skip & NOT_IN_GLASS)) { ps.setPipeline(pDust); ps.draw(4, small ? 200 : 500); }
      ps.end();
    };
    if (g[27] > 0.5) {
      const X = 2.475, m = mul(vp, new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * X, 0, 0, 1]));
      const q = gData.slice(); q.set(m, 0); q[109] = 1; q[64] = 2 * X - eye[0];
      q.set(mul(torchVP, new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * X, 0, 0, 1])), 32); q[80] = 2 * X - tp[0]; q[83] = -g[19]; q[84] = -td[0];
      dev.queue.writeBuffer(gMirror, 0, q);
      scene(R.glass, R.glassDepth, bLightMirror, bSceneMirror, m, NOT_IN_GLASS);
    }
    scene(R.hdr, R.depth, bLight, R.bScene, vp, GLASS_ONLY);
    const quad = (p, view, binds, load = 'clear', extra) => {
      const ps = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      ps.setPipeline(p); binds.forEach((b, i) => ps.setBindGroup(i, b)); ps.draw(3); extra?.(ps); ps.end();
    };
    quad(pAir, R.air, [bLight, R.bAir]);
    quad(pFirst, R.blooms[0], [R.bFirst]);
    R.bDown.forEach((b, i) => quad(pDown, R.blooms[i + 1], [b]));
    for (let i = R.bUp.length - 1; i >= 0; i--) quad(pUp, R.blooms[i], [R.bUp[i]], 'load');
    quad(pLens, R.ldr, [R.bLens]);
    quad(pFilm, ctx.getCurrentTexture().createView(), [R.bFilm], 'clear', ps => {
      if (!nh) return;
      ps.setPipeline(pHud); ps.setBindGroup(0, R.bHud); ps.setVertexBuffer(0, hudBuf); ps.draw(4, nh);
    });
    dev.queue.submit([enc.finish()]);
  }
  return {
    adv, setMesh, draw, device: dev,
    get scale() { return scale; }, set scale(v) { scale = v; },
    set grain(v) { grain = v; },
    get steps() { return steps; }, set steps(v) { steps = v; },
  };
}
