// WebGPU: takes the lists the Blood side writes each frame and draws them.
const FOV_NEAR = 0.04, FOV_FAR = 60, CUBE_NEAR = 0.1, CUBE_FAR = 14, SLOTS = 6;
const NO_SHADOW = 1, GLASS_ONLY = 2, NOT_IN_GLASS = 4;
const LAYERS = 30;
/** What each level of detail does. `air` is how many times smaller the haze is drawn, `faces` how many sides of lamps' shadows may be redrawn a frame. */
export const TIERS = {
  high: { TAPS: 3, SOFT: true, GRIME: 4, CORNERS: 10, WIDE: true, air: 2, glass: 2, steps: 14, faces: 6, dust: 500, dance: true },
  medium: { TAPS: 2, SOFT: true, GRIME: 3, CORNERS: 8, WIDE: false, air: 3, glass: 2, steps: 10, faces: 4, dust: 350, dance: false },
  low: { TAPS: 1, SOFT: false, GRIME: 2, CORNERS: 5, WIDE: false, air: 4, glass: 2, steps: 7, faces: 2, dust: 150, dance: false },
};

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

/** The part of a w by h picture a box covers, or nothing if it's out of sight. */
function inView({ lo, hi }, m, w, h) {
  if (!seen(m, lo, hi)) return null;
  let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? hi[0] : lo[0], y = i & 2 ? hi[1] : lo[1], z = i & 4 ? hi[2] : lo[2], W = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (W < 0.05) return [0, 0, w, h];
    const X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / W, Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / W;
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
  }
  const at = (v, n, up) => Math.max(0, Math.min(n, up ? Math.ceil((v * 0.5 + 0.5) * n) + 2 : Math.floor((v * 0.5 + 0.5) * n) - 2));
  const l = at(x0, w), r = at(x1, w, 1), t = at(-y1, h), b = at(-y0, h, 1);
  return r > l && b > t ? [l, t, r - l, b - t] : null;
}

export async function createRenderer(canvas, base, { progress = () => {}, tier: first = 'high', lean = false } = {}) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('nogpu');
  const lim = adapter.limits;
  const thin = lean && adapter.features.has('rg11b10ufloat-renderable');
  const dev = await adapter.requestDevice({ requiredFeatures: thin ? ['rg11b10ufloat-renderable'] : [], requiredLimits: { maxStorageBufferBindingSize: Math.min(lim.maxStorageBufferBindingSize, 1 << 27) } });
  const fmt = navigator.gpu.getPreferredCanvasFormat();
  const ctx = canvas.getContext('webgpu');
  ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque' });

  const names = ['common', 'depth', 'light', 'scene', 'air', 'bloom', 'lens', 'film'];
  const src = Object.fromEntries(await Promise.all(names.map(async n => {
    const r = await fetch(new URL(`shaders/${n}.wgsl`, base)); if (!r.ok) throw new Error(`shader ${n}: ${r.status}`);
    return [n, await r.text()];
  })));
  const mod = (label, code) => dev.createShaderModule({ label, code });
  const mDepth = mod('depth', src.depth), mTorn = mod('torn', src.common + src.light + src.scene);
  // a shader that might throw a pixel away has to be run for every hidden surface too, so only torn things get one
  const mScene = mod('scene', src.common + src.light + src.scene.replaceAll('discard;', ''));
  const mAir = mod('air', src.common + src.light + src.air), mBloom = mod('bloom', src.bloom);
  const mLens = mod('lens', src.common + src.lens), mFilm = mod('film', src.common + src.film);

  const U = GPUBufferUsage, T = GPUTextureUsage, S = GPUShaderStage, VF = S.VERTEX | S.FRAGMENT;
  const buf = (size, usage, label) => dev.createBuffer({ size: Math.ceil(size / 4) * 4, usage: usage | U.COPY_DST, label });
  const tex2 = (w, h, format, usage, extra = {}) => dev.createTexture({ size: [Math.max(1, w), Math.max(1, h), extra.layers || 1], format, usage, mipLevelCount: extra.mips || 1 });

  // ── pictures ──
  const texSize = lean ? 512 : 1024, mips = Math.log2(texSize) + 1;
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
  const aniso = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: lean ? 4 : 8 });
  const cmp = dev.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });

  // ── fixed-size things ──
  const cubeSize = lean ? 256 : 512, torchSize = lean ? 768 : 1024, moonSize = lean ? 1024 : 2048;
  const torchMap = tex2(torchSize, torchSize, 'depth32float', T.TEXTURE_BINDING | T.RENDER_ATTACHMENT);
  const moonMap = tex2(moonSize, moonSize, 'depth32float', T.TEXTURE_BINDING | T.RENDER_ATTACHMENT);
  // each lamp's shadows, twice: the house on its own, which never changes, and a copy with whatever is moving drawn over it
  const [cubeMap, stillMap] = [T.TEXTURE_BINDING | T.COPY_DST, T.COPY_SRC].map(u => tex2(cubeSize, cubeSize, 'depth32float', u | T.RENDER_ATTACHMENT, { layers: SLOTS * 6 }));
  const facesOf = m => Array.from({ length: SLOTS * 6 }, (_, i) => m.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  const liveFaces = facesOf(cubeMap), stillFaces = facesOf(stillMap), torchView = torchMap.createView(), moonView = moonMap.createView();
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

  const place = { arrayStride: 20, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 3, offset: 12, format: 'float16x4' }] };
  const vbuf = [place, { arrayStride: 16, attributes: [{ shaderLocation: 1, offset: 0, format: 'snorm16x4' }, { shaderLocation: 2, offset: 8, format: 'float32x2' }] }];
  const pl = (...g) => dev.createPipelineLayout({ bindGroupLayouts: g });
  const HDR = thin ? 'rg11b10ufloat' : 'rgba16float', AIR = 'rgba16float';
  const depthState = (o = {}) => ({ format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', ...o });
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const lLens = L([{ binding: 0, visibility: S.FRAGMENT, buffer: {} }, ...[1, 2, 3].map(binding => ({ binding, visibility: S.FRAGMENT, texture: {} })), { binding: 4, visibility: S.FRAGMENT, sampler: {} }, { binding: 5, visibility: S.FRAGMENT, texture: { sampleType: 'depth' } }]);
  const full = (m, fs, format, layout = 'auto', constants = {}, blend) => dev.createRenderPipelineAsync({ label: fs, layout, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: fs, constants, targets: [{ format, blend }] } });
  const surface = (module, constants) => dev.createRenderPipelineAsync({ layout: pl(lLight, lScene), vertex: { module, entryPoint: 'vs', buffers: vbuf }, fragment: { module, entryPoint: 'fs', constants, targets: [{ format: HDR }] }, depthStencil: depthState(), primitive: { cullMode: 'none' } });
  // the pipelines that differ between levels of detail are made when a level is first wanted
  const made = {};
  const make = name => made[name] ??= (async ({ TAPS, SOFT, GRIME, CORNERS, WIDE }) => {
    const [pSolid, pTorn, pAir, pLens, pSoft] = await Promise.all([surface(mScene, { TAPS, SOFT, GRIME }), surface(mTorn, { TAPS, SOFT, GRIME }), full(mAir, 'fs', AIR, pl(lLight, lAir), { CORNERS }), full(mLens, 'fs', 'rgba8unorm', pl(lLens), { WIDE }), WIDE ? null : full(mLens, 'soften', AIR, pl(lLens))]);
    return { pSolid, pTorn, pAir, pLens, pSoft };
  })(TIERS[name]);
  let tier = first, kit = TIERS[tier], { pSolid, pTorn, pAir, pLens, pSoft } = {}, wanted = first;
  const [now0, pDepth, pFore, pDust, pFirst, pDown, pUp, pFilm, pHud] = await Promise.all([
    make(first),
    dev.createRenderPipelineAsync({ layout: pl(lDepth), vertex: { module: mDepth, buffers: [place] }, depthStencil: depthState({ depthBias: 2, depthBiasSlopeScale: 1.5 }), primitive: { cullMode: 'none' } }),
    // where things are, before what they look like: a hair further off, so the real thing always wins
    dev.createRenderPipelineAsync({ layout: pl(lLight, lScene), vertex: { module: mScene, entryPoint: 'fore_vs', buffers: [place] }, fragment: { module: mScene, entryPoint: 'fore_fs', targets: [{ format: HDR, writeMask: 0 }] }, depthStencil: depthState({ depthBias: 8 }), primitive: { cullMode: 'none' } }),
    dev.createRenderPipelineAsync({ layout: pl(lLight, lScene), vertex: { module: mScene, entryPoint: 'dust_vs' }, fragment: { module: mScene, entryPoint: 'dust_fs', targets: [{ format: HDR, blend: add }] }, depthStencil: depthState({ depthWriteEnabled: false }), primitive: { topology: 'triangle-strip' } }),
    full(mBloom, 'first', HDR), full(mBloom, 'down', HDR), full(mBloom, 'up', HDR, 'auto', {}, add), full(mFilm, 'fs', fmt),
    dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mFilm, entryPoint: 'hud_vs', buffers: [{ arrayStride: 48, stepMode: 'instance', attributes: [0, 1, 2].map(i => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })) }] },
      fragment: { module: mFilm, entryPoint: 'hud_fs', targets: [{ format: fmt, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-strip' } }),
  ]);
  ({ pSolid, pTorn, pAir, pLens, pSoft } = now0);
  /** Change the level of detail. The old one keeps drawing until the new one is ready. */
  async function setTier(name) {
    if (name === wanted) return; wanted = name;
    const q = await make(name); if (wanted !== name) return;
    ({ pSolid, pTorn, pAir, pLens, pSoft } = q); tier = name; kit = TIERS[name];
  }
  const bg = (layout, ...r) => dev.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });
  const bDepth = bg(lDepth, { buffer: vpBuf, size: 64 }, { buffer: matBuf }, { buffer: drawBuf });
  const lightBind = b => bg(lLight, { buffer: b }, torchView, cubeMap.createView({ dimension: 'cube-array' }), moonView, cmp);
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
  let R = null, cap = 4e6, W = 0, H = 0;
  function resize() {
    W = canvas.width; H = canvas.height;
    const scale = Math.min(1, Math.sqrt(cap / (W * H))), w = Math.max(2, Math.round(W * scale / 2) * 2), h = Math.max(2, Math.round(H * scale / 2) * 2), airy = kit.air;
    if (R && R.w === w && R.h === h && R.airy === airy) return;
    if (R) for (const t of R.all) t.destroy();
    const A = T.TEXTURE_BINDING | T.RENDER_ATTACHMENT;
    const hdr = tex2(w, h, HDR, A), depth = tex2(w, h, 'depth32float', A), [air, soft] = [0, 1].map(() => tex2(Math.ceil(w / airy), Math.ceil(h / airy), AIR, A)), ldr = tex2(w, h, 'rgba8unorm', A);
    const gw = Math.ceil(w / kit.glass), gh = Math.ceil(h / kit.glass), glass = tex2(gw, gh, HDR, A), glassDepth = tex2(gw, gh, 'depth32float', T.RENDER_ATTACHMENT);
    const blooms = []; for (let i = 0, bw = w >> 1, bh = h >> 1; i < 6 && bw > 4 && bh > 4; i++, bw >>= 1, bh >>= 1) blooms.push(tex2(bw, bh, HDR, A));
    const v = t => t.createView();
    R = {
      w, h, gw, gh, airy, all: [hdr, depth, air, soft, ldr, glass, glassDepth, ...blooms], hdr: v(hdr), depth: v(depth), air: v(air), soft: v(soft), ldr: v(ldr), glass: v(glass), glassDepth: v(glassDepth), blooms: blooms.map(v),
      bScene: sceneBind(glass), bAir: bg(lAir, v(depth)),
      bFirst: bg(pFirst.getBindGroupLayout(0), v(hdr), linear),
      bDown: blooms.slice(0, -1).map(b => bg(pDown.getBindGroupLayout(0), v(b), linear)),
      bUp: blooms.slice(1).map(b => bg(pUp.getBindGroupLayout(0), v(b), linear)),
      bLens: [air, soft].map(a => bg(lLens, { buffer: gBuf }, v(hdr), v(a), v(blooms[0]), linear, v(depth))),
      bFilm: bg(pFilm.getBindGroupLayout(0), { buffer: gBuf }, v(ldr), linear),
      bHud: dev.createBindGroup({ layout: pHud.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: gBuf } }, { binding: 2, resource: linear }, { binding: 3, resource: glyphs.createView() }] }),
    };
  }

  // ── the house, cut into blocks so only what's in view is drawn ──
  let vbPlace, vbLook, ib, parts, chunks = [], mesh;
  const half = new Float32Array(1), bits = new Uint32Array(half.buffer);
  const f16 = v => { half[0] = v; const x = bits[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | e << 10 | x >>> 13 & 1023; };
  const grow = () => ({ lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
  const reach = (b, x, y, z) => { const { lo, hi } = b; if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z; };
  function setMesh(data, first, count) {
    const total = data.length / 12, order = new Uint32Array(total), cells = new Map(), step = 3.2;
    for (let i = 0; i < total; i++) order[i] = i;
    for (let i = first; i < first + count; i += 3) {
      const o = i * 12, at = k => (data[o + k] + data[o + k + 12] + data[o + k + 24]) / 3;
      const key = Math.floor(at(0) / step) + 50 + (Math.floor((at(1) + 0.2) / 3.4) + 50) * 100 + (Math.floor(at(2) / step) + 50) * 10000;
      let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(i);
    }
    let at = first; chunks = [];
    for (const list of cells.values()) {
      const b = grow(), start = at;
      for (const i of list) for (let k = 0; k < 3; k++) { const o = (i + k) * 12; order[at++] = i + k; reach(b, data[o], data[o + 1], data[o + 2]); }
      chunks.push({ first: start, count: at - start, ...b, away: 0 });
    }
    // corners that are the same in every way are stored, and worked out, once
    const raw = new Uint32Array(data.buffer, data.byteOffset, data.length), size = 1 << 21, table = new Int32Array(size).fill(-1), index = new Uint32Array(total), from = new Uint32Array(total); let n = 0;
    for (let i = 0; i < total; i++) {
      const o = order[i] * 12; let h = 2166136261; for (let k = 0; k < 12; k++) h = Math.imul(h ^ raw[o + k], 16777619) ^ h >>> 15;
      for (h = (h ^ h >>> 13) & size - 1; ; h = h + 1 & size - 1) {
        const j = table[h]; if (j < 0) { table[h] = n; from[n] = o; index[i] = n++; break; }
        const q = from[j]; let same = true; for (let k = 0; k < 12; k++) if (raw[q + k] !== raw[o + k]) { same = false; break; }
        if (same) { index[i] = j; break; }
      }
    }
    const a = new ArrayBuffer(n * 20), af = new Float32Array(a), ah = new Uint16Array(a), b = new ArrayBuffer(n * 16), bf = new Float32Array(b), bs = new Int16Array(b);
    for (let i = 0; i < n; i++) {
      const o = from[i];
      for (let k = 0; k < 3; k++) { af[i * 5 + k] = data[o + k]; bs[i * 8 + k] = Math.round(Math.max(-1, Math.min(1, data[o + 3 + k])) * 32767); }
      for (let k = 0; k < 4; k++) ah[i * 10 + 6 + k] = f16(data[o + 8 + k]);
      bf[i * 4 + 2] = data[o + 6]; bf[i * 4 + 3] = data[o + 7];
    }
    vbPlace = buf(a.byteLength, U.VERTEX, 'house, places'); vbLook = buf(b.byteLength, U.VERTEX, 'house, looks'); ib = buf(index.byteLength, U.INDEX, 'house, corners');
    dev.queue.writeBuffer(vbPlace, 0, a); dev.queue.writeBuffer(vbLook, 0, b); dev.queue.writeBuffer(ib, 0, index);
    mesh = { a: af, h: ah, index }; parts = new Map();
  }
  /** What a movable thing takes up, bone by bone, and whether it has holes in it. */
  function part(first, count) {
    let q = parts.get(first); if (q) return q;
    parts.set(first, q = { bones: new Map(), torn: false });
    const add = (b, i) => { let c = q.bones.get(b); if (!c) q.bones.set(b, c = grow()); reach(c, mesh.a[i * 5], mesh.a[i * 5 + 1], mesh.a[i * 5 + 2]); };
    const num = h => { const e = h >> 10 & 31; return e ? (1 + (h & 1023) / 1024) * 2 ** (e - 15) : 0; };
    for (let k = first; k < first + count; k++) {
      const i = mesh.index[k], h = i * 10 + 6;
      if (mesh.h[h + 3]) { add(num(mesh.h[h + 1]), i); add(num(mesh.h[h + 2]), i); q.torn = true; } else add(0, i);
    }
    return q;
  }

  const vpAll = new Float32Array(64 * (2 + SLOTS * 6)), cubeProj = persp(Math.PI / 2, 1, CUBE_NEAR, CUBE_FAR);
  const slots = Array.from({ length: SLOTS }, () => ({ id: -1, at: [0, 0, 0], r: 0, born: 0, vp: [], drawn: new Array(6).fill(-1), age: new Array(6).fill(0) }));
  const moonDir = norm([-0.35, -0.55, -0.75]);
  const moonVP = (() => { const c = [2, 1, 3], e = c.map((v, i) => v - moonDir[i] * 25); return mul(ortho(-15, 15, -13, 13, 1, 50), look(e, moonDir)); })();
  let grain = 1, moonDrawn = false, frame = 0, foremost = true;

  function geometry(ps, vp, draws, n, skip, { only, shadow, solid, glassAt, fore } = {}) {
    ps.setVertexBuffer(0, vbPlace); if (!shadow && !fore) ps.setVertexBuffer(1, vbLook); ps.setIndexBuffer(ib, 'uint32');
    const torn = []; let torn_ = false;
    const use = t => { if (!shadow && !fore && t !== torn_) ps.setPipeline((torn_ = t) ? pTorn : pSolid); };
    // the house itself, nearest first, so what's behind a wall costs nothing
    if (!(draws[8] & skip)) for (const c of chunks) if (seen(vp, c.lo, c.hi) && (!only || only(c))) {
      if (glassAt && c.hi[0] > glassAt) { if (c.lo[0] < glassAt) torn.push(c.count, c.first, 0); continue; }
      ps.drawIndexed(c.count, 1, c.first, 0, 0);
    }
    if (!solid) for (let i = 1; i < n; i++) {
      const o = i * 12; if (draws[o + 8] & skip) continue;
      if (!shadow && (glassAt || part(draws[o], draws[o + 1]).torn)) torn.push(draws[o + 1], draws[o], i); else ps.drawIndexed(draws[o + 1], 1, draws[o], 0, i);
    }
    if (fore) return;
    use(true); for (let i = 0; i < torn.length; i += 3) ps.drawIndexed(torn[i], 1, torn[i + 1], 0, torn[i + 2]);
  }
  const near = (p, r) => c => { let d = 0; for (let a = 0; a < 3; a++) { const v = Math.max(c.lo[a] - p[a], 0, p[a] - c.hi[a]); d += v * v; } return d < r * r; };

  /** Stand at a lamp and look every way from it. */
  function aim(k, lights, i, fresh) {
    const s = slots[k]; s.at = [...lights.subarray(i * 12, i * 12 + 3)]; s.r = lights[i * 12 + 3]; s.drawn.fill(-1); s.born = frame; fresh.push(k);
    s.vp = FACES.map(f => mul(cubeProj, basis(s.at, ...f))); s.vp.forEach((m, f) => vpAll.set(m, 64 * (2 + k * 6 + f)));
  }
  /** Which sides of which lamps have something in front of them that has shifted since they were last drawn, longest-waiting first. */
  function moved(mats, draws, n) {
    const things = [];
    for (let i = 1; i < n; i++) {
      const o = i * 12; if (draws[o + 8] & (NO_SHADOW | GLASS_ONLY)) continue;
      const b = grow(); let sig = i * 7919;
      for (const [bone, c] of part(draws[o], draws[o + 1]).bones) {
        const m = (draws[o + 2] + bone) * 16; if (m + 16 > mats.length) continue;
        for (let k = 0; k < 15; k++) sig = Math.imul(sig, 31) + Math.round(mats[m + k] * 300) | 0;
        for (let k = 0; k < 8; k++) { const x = k & 1 ? c.hi[0] : c.lo[0], y = k & 2 ? c.hi[1] : c.lo[1], z = k & 4 ? c.hi[2] : c.lo[2]; reach(b, mats[m] * x + mats[m + 4] * y + mats[m + 8] * z + mats[m + 12], mats[m + 1] * x + mats[m + 5] * y + mats[m + 9] * z + mats[m + 13], mats[m + 2] * x + mats[m + 6] * y + mats[m + 10] * z + mats[m + 14]); }
      }
      things.push({ i, sig, ...b });
    }
    const out = [];
    slots.forEach((s, k) => {
      if (s.id < 0) return;
      const close = near(s.at, s.r), here = things.filter(close);
      for (let f = 0; f < 6; f++) {
        const list = [], m = s.vp[f]; let sig = 0;
        for (const q of here) if (seen(m, q.lo, q.hi)) { list.push(q.i); sig = Math.imul(sig, 31) + q.sig | 0; }
        sig = sig >>> 0; if (sig !== s.drawn[f]) out.push({ k, f, list, sig, age: s.drawn[f] < 0 ? -1 : s.age[f] });
      }
    });
    return out.sort((a, b) => a.age - b.age);
  }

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
    gData.set([nl, 0, frame % 1024, kit.steps], 108);
    // which lamp owns which shadow
    const live = []; for (let i = 0; i < nl; i++) live.push(lights[i * 12 + 7]);
    for (const s of slots) if (s.id >= 0 && !live.includes(s.id)) s.id = -1;
    const fresh = [];
    for (let i = 0; i < nl; i++) {
      const p = [lights[i * 12], lights[i * 12 + 1], lights[i * 12 + 2]];
      let k = slots.findIndex(s => s.id === live[i]);
      if (k < 0 && live[i] < 50) { k = slots.findIndex(s => s.id < 0); if (k >= 0) slots[k].id = live[i], slots[k].r = 0; }
      // flames dance a centimetre or so; the shadows needn't be drawn again for that
      const s = slots[k]; if (s && (s.r !== lights[i * 12 + 3] || Math.hypot(p[0] - s.at[0], p[1] - s.at[1], p[2] - s.at[2]) > 0.04)) aim(k, lights, i, fresh);
      gData.set(lights.subarray(i * 12, i * 12 + 8), 112 + i * 12);
      gData.set([k, 0, 0, 0], 120 + i * 12);
    }
    gData.set([W, H, grain, R.airy], 112 + 7 * 12 + 8);
    dev.queue.writeBuffer(gBuf, 0, gData);
    dev.queue.writeBuffer(matBuf, 0, mats); dev.queue.writeBuffer(drawBuf, 0, draws);
    const nh = Math.min(4096, hud.length / 12); if (nh) dev.queue.writeBuffer(hudBuf, 0, hud, 0, nh * 12);

    vpAll.set(torchVP, 0); vpAll.set(moonVP, 64);
    // the nearest flame's shadows tremble with it, where there's power to spare
    if (kit.dance && !fresh.length) { let k = -1; slots.forEach((s, i) => { if (s.id >= 0 && (k < 0 || s.born < slots[k].born)) k = i; }); const i = k < 0 ? -1 : live.indexOf(slots[k].id); if (i >= 0) aim(k, lights, i, fresh); }
    const redo = moved(mats, draws, n).slice(0, Math.max(kit.faces, fresh.length * 6));
    dev.queue.writeBuffer(vpBuf, 0, vpAll);

    for (const c of chunks) { let d = 0; for (let a = 0; a < 3; a++) d += Math.max(c.lo[a] - eye[a], 0, eye[a] - c.hi[a]) ** 2; c.away = d; }
    chunks.sort((a, b) => a.away - b.away);
    const enc = dev.createCommandEncoder();
    const shadow = (label, view, slot, m, only, solid) => {
      const ps = enc.beginRenderPass({ label, colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      ps.setPipeline(pDepth); ps.setBindGroup(0, bDepth, [slot * 256]); geometry(ps, m, draws, n, NO_SHADOW | GLASS_ONLY, { only, solid, shadow: true }); ps.end();
    };
    if (g[19] > 0.01) shadow('torch shadow', torchView, 0, torchVP);
    if (!moonDrawn) { shadow('moon shadow', moonView, 1, moonVP); moonDrawn = true; }
    for (const k of fresh) for (let f = 0; f < 6; f++) shadow('still shadow', stillFaces[k * 6 + f], 2 + k * 6 + f, slots[k].vp[f], near(slots[k].at, slots[k].r), true);
    for (const { k, f, list, sig } of redo) {
      const i = k * 6 + f; slots[k].drawn[f] = sig; slots[k].age[f] = frame;
      enc.copyTextureToTexture({ texture: stillMap, origin: [0, 0, i] }, { texture: cubeMap, origin: [0, 0, i] }, [cubeSize, cubeSize]);
      if (!list.length) continue;
      const ps = enc.beginRenderPass({ label: 'lamp shadow', colorAttachments: [], depthStencilAttachment: { view: liveFaces[i], depthLoadOp: 'load', depthStoreOp: 'store' } });
      ps.setPipeline(pDepth); ps.setBindGroup(0, bDepth, [(2 + i) * 256]); ps.setVertexBuffer(0, vbPlace); ps.setIndexBuffer(ib, 'uint32');
      for (const d of list) ps.drawIndexed(draws[d * 12 + 1], 1, draws[d * 12], 0, d); ps.end();
    }

    const scene = (label, color, depthView, light, bind, m, skip, glassAt, pane) => {
      const ps = enc.beginRenderPass({ label,
        colorAttachments: [{ view: color, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      if (pane) ps.setScissorRect(...pane);
      ps.setBindGroup(0, light); ps.setBindGroup(1, bind);
      if (foremost) { ps.setPipeline(pFore); geometry(ps, m, draws, n, skip, { glassAt, fore: true }); }
      ps.setPipeline(pSolid); geometry(ps, m, draws, n, skip, { glassAt });
      if (!(skip & NOT_IN_GLASS)) { ps.setPipeline(pDust); ps.draw(4, kit.dust); }
      ps.end();
    };
    const pane = g[27] > 0.5 && inView(part(draws[24], draws[25]).bones.get(0), vp, R.gw, R.gh);
    if (pane) {
      const X = 2.475, m = mul(vp, new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * X, 0, 0, 1]));
      const q = gData.slice(); q.set(m, 0); q[109] = 1; q[64] = 2 * X - eye[0];
      q.set(mul(torchVP, new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * X, 0, 0, 1])), 32); q[80] = 2 * X - tp[0]; q[83] = -g[19]; q[84] = -td[0];
      dev.queue.writeBuffer(gMirror, 0, q);
      scene('mirror', R.glass, R.glassDepth, bLightMirror, bSceneMirror, m, NOT_IN_GLASS, 2.46, pane);
    }
    scene('scene', R.hdr, R.depth, bLight, R.bScene, vp, GLASS_ONLY);
    const quad = (label, p, view, binds, load = 'clear', extra) => {
      const ps = enc.beginRenderPass({ label, colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      ps.setPipeline(p); binds.forEach((b, i) => ps.setBindGroup(i, b)); ps.draw(3); extra?.(ps); ps.end();
    };
    quad('air', pAir, R.air, [bLight, R.bAir]);
    quad('bloom', pFirst, R.blooms[0], [R.bFirst]);
    R.bDown.forEach((b, i) => quad('bloom', pDown, R.blooms[i + 1], [b]));
    for (let i = R.bUp.length - 1; i >= 0; i--) quad('bloom', pUp, R.blooms[i], [R.bUp[i]], 'load');
    if (pSoft) quad('air', pSoft, R.soft, [R.bLens[0]]);
    quad('lens', pLens, R.ldr, [R.bLens[pSoft ? 1 : 0]]);
    quad('film', pFilm, ctx.getCurrentTexture().createView(), [R.bFilm], 'clear', ps => {
      if (!nh) return;
      ps.setPipeline(pHud); ps.setBindGroup(0, R.bHud); ps.setVertexBuffer(0, hudBuf); ps.draw(4, nh);
    });
    dev.queue.submit([enc.finish()]);
  }
  return {
    adv, setMesh, draw, device: dev,
/** The most pixels to draw the house with; words are always sharp. */
    get cap() { return cap; }, set cap(v) { cap = v; },
    get size() { return R ? [R.w, R.h] : [0, 0]; },
    get tier() { return tier; }, setTier,
    set foremost(v) { foremost = v; },
    set grain(v) { grain = v; },
  };
}
