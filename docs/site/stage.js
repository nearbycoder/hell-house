// The page's back wall. One canvas behind everything: scenes filmed in the game, and between them the
// house's own wallpaper, all lit by a torch that follows you. WebGPU if there is any, plain canvas if not.
const WGSL = /* wgsl */`
struct U { res: vec4f, torch: vec4f, rect: vec4f, film: vec4f, fx: vec4f }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var b: texture_2d<f32>;
@group(0) @binding(3) var paper: texture_2d<f32>;
@group(0) @binding(4) var s: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0, 1); }
fn h2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn n2(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let k = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2f(1, 0)), k.x), mix(h2(i + vec2f(0, 1)), h2(i + vec2f(1, 1)), k.x), k.y); }
fn fbm(p0: vec2f) -> f32 { var p = p0; var v = 0.0; var k = 0.5; for (var i = 0; i < 4; i++) { v += k * n2(p); p = p * 2.03 + 11.7; k *= 0.5; } return v; }
fn beam(p: vec2f) -> f32 {
  let d = (p - u.torch.xy) / u.torch.w; let r = length(d * vec2f(1.0, 1.06));
  let hot = 1.0 - smoothstep(0.0, 0.55, r); let ring = 0.93 + 0.07 * sin(r * 30.0) * smoothstep(0.25, 0.5, r);
  return (hot * 0.75 + 0.5 * (1.0 - smoothstep(0.35, 1.0, r))) * ring * (0.9 + 0.1 * n2(d * 5.0)) * u.torch.z;
}
fn wall(p: vec2f) -> vec3f {
  let q = (p + vec2f(0, u.res.z)) / 820.0; let e = 1.6 / 820.0;
  let breathe = vec2f(sin(q.y * 5.0 + u.res.w * 0.8), cos(q.x * 4.0 + u.res.w * 0.6)) * 0.0022;
  let t = q + breathe;
  let c = textureSampleLevel(paper, s, t, 0.0).rgb; let l = dot(c, vec3f(0.33));
  let g = vec2f(dot(textureSampleLevel(paper, s, t + vec2f(e, 0), 0.0).rgb, vec3f(0.33)) - l, dot(textureSampleLevel(paper, s, t + vec2f(0, e), 0.0).rgb, vec3f(0.33)) - l);
  let n = normalize(vec3f(-g * 5.5, 1.0));
  let to = vec3f(u.torch.xy - p, u.torch.w * 0.42); let lit = max(dot(n, normalize(to)), 0.0);
  let grime = fbm(q * 2.3 + 4.0); let run = fbm(vec2f(q.x * 9.0, q.y * 0.7));
  var k = c * vec3f(0.62, 0.6, 0.48) * (0.3 + 0.9 * grime) * (0.55 + 0.6 * run);
  let spec = pow(max(normalize(to + vec3f(0, 0, u.torch.w * 0.6)).z * lit, 0.0), 24.0) * 0.05;
  return k * (0.045 + lit * beam(p) * 1.75 * vec3f(1.0, 0.9, 0.72)) + spec * beam(p);
}
fn pic(uv: vec2f) -> vec3f { return mix(textureSampleLevel(a, s, uv, 0.0).rgb, textureSampleLevel(b, s, uv, 0.0).rgb, u.rect.w); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy; let time = u.res.w; let gl = u.fx.x;
  let edge = 90.0 * u.fx.w;
  let inside = smoothstep(u.rect.x - edge, u.rect.x + edge * 0.2, p.y) * smoothstep(u.rect.y + edge, u.rect.y - edge * 0.2, p.y) * u.rect.z;
  var c = vec3f(0);
  if (inside < 0.999) { c = wall(p); }
  if (inside > 0.001) {
    let ar = 16.0 / 9.0; let vr = u.res.x / u.res.y; var k = vec2f(1); if (vr > ar) { k.y = ar / vr; } else { k.x = vr / ar; }
    let look = (u.torch.xy / u.res.xy - 0.5) * u.fx.z;
    var v = vec2f(p.x / u.res.x, (p.y - mix(0.0, u.rect.x, 0.35)) / u.res.y) - 0.5;
    let r2 = dot(v, v);
    v += vec2f(sin(v.y * 7.0 + time * 0.9), cos(v.x * 6.0 + time * 0.7)) * 0.0018;
    v += vec2f(sin(time * 71.0), sin(time * 83.0)) * u.fx.y * 0.006;
    var uv = u.film.xy + v * k / (u.film.z * 1.07) + look * 0.02;
    uv = clamp(uv, vec2f(0.01), vec2f(0.99));
    if (gl > 0.01) { let row = floor(p.y / u.res.y * 46.0); if (h2(vec2f(row, floor(time * 19.0))) < gl * 0.55) { uv.x += (h2(vec2f(row, floor(time * 19.0) + 5.0)) - 0.5) * 0.2 * gl; } }
    let ca = v * (0.0025 + 0.012 * r2 + 0.02 * gl);
    var f = vec3f(pic(uv + ca).r, pic(uv).g, pic(uv - ca).b);
    f = f * u.film.w * (0.78 + 0.85 * beam(p)) * (1.0 - smoothstep(0.16, 0.6, r2) * 0.7);
    c = mix(c, f, inside);
  }
  c += (h2(floor(p / max(1.0, u.fx.w)) + fract(time * 7.13) * 517.0) - 0.5) * (0.055 + 0.08 * gl) * (0.35 + 0.65 * sqrt(max(c.g, 0.0)));
  return vec4f(max(c, vec3f(0)), 1);
}`;

export async function createStage(canvas) {
  let gpu = null; try { gpu = await onGpu(canvas); } catch (e) { console.info('plain canvas:', e.message); }
  if (gpu) return gpu;
  // a canvas that has asked for one kind of context can't have another
  const c = canvas.cloneNode(); canvas.replaceWith(c); return plain(c);
}
async function onGpu(canvas) {
  const adapter = await navigator.gpu?.requestAdapter(); if (!adapter) throw new Error('no WebGPU here');
  const dev = await adapter.requestDevice(), ctx = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device: dev, format, alphaMode: 'opaque' });
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT;
  const tex = (w, h) => dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage });
  const put = (t, src, w, h) => dev.queue.copyExternalImageToTexture({ source: src }, { texture: t }, [w, h]);
  const paper = tex(1024, 1024);
  fetch(new URL('../play/tex/00.webp', import.meta.url)).then(r => r.blob()).then(createImageBitmap).then(b => put(paper, b, 1024, 1024)).catch(() => {});
  const T = [tex(1600, 900), tex(1600, 900)], held = [null, null];
  const module = dev.createShaderModule({ code: WGSL });
  const pipe = await dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format }] } });
  const buf = dev.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), data = new Float32Array(20);
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  const bind = [0, 1].map(k => dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ buffer: buf }, T[k].createView(), T[1 - k].createView(), paper.createView(), smp].map((resource, binding) => ({ binding, resource })) }));
  let first = 0;
  return {
    kind: 'webgpu', canvas,
    draw(q) {
      if (q.a) {
        // walking forwards or back, one of the two pictures is usually already there
        if (held[first] !== q.a && held[1 - first] === q.a) first = 1 - first;
        if (held[first] !== q.a) { put(T[first], q.a, 1600, 900); held[first] = q.a; }
        if (held[1 - first] !== q.b) { put(T[1 - first], q.b, 1600, 900); held[1 - first] = q.b; }
      }
      const k = q.scale;
      data.set([canvas.width, canvas.height, q.scroll * k, q.t, q.x * k, q.y * k, q.on, q.r * k, q.top * k, q.bottom * k, held[0] ? q.alpha : 0, q.mix, q.fx, q.fy, q.zoom, q.gain, q.glitch, q.shake, q.look, k]);
      dev.queue.writeBuffer(buf, 0, data);
      const enc = dev.createCommandEncoder(), ps = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] });
      ps.setPipeline(pipe); ps.setBindGroup(0, bind[first]); ps.draw(3); ps.end(); dev.queue.submit([enc.finish()]);
    },
  };
}
function plain(canvas) {
  const x = canvas.getContext('2d');
  return {
    kind: '2d', canvas,
    draw(q) {
      const W = canvas.width, H = canvas.height, k = q.scale; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#070605'; x.fillRect(0, 0, W, H);
      if (q.a && q.alpha) {
        const z = Math.max(W / 1600, H / 900) * q.zoom * 1.07, w = 1600 * z, h = 900 * z, ox = Math.min(0, Math.max(W - w, W / 2 - q.fx * w)), oy = Math.min(0, Math.max(H - h, H / 2 - q.fy * h)) + q.top * k * 0.35;
        x.save(); x.beginPath(); x.rect(0, q.top * k, W, (q.bottom - q.top) * k); x.clip(); x.globalAlpha = q.alpha; x.filter = `brightness(${q.gain})`; x.drawImage(q.a, ox, oy, w, h); if (q.mix > 0.02) { x.globalAlpha = q.alpha * q.mix; x.drawImage(q.b, ox, oy, w, h); } x.restore();
      }
      const g = x.createRadialGradient(q.x * k, q.y * k, 0, q.x * k, q.y * k, q.r * k); g.addColorStop(0, `rgba(255,225,170,${0.13 * q.on})`); g.addColorStop(1, 'rgba(255,225,170,0)');
      x.globalAlpha = 1; x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(0, 0, W, H);
    },
  };
}
