// Smooths edges, adds grain, and writes the words.
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var ldr: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var glyphs: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1));
  return V(vec4f(p, 0, 1), p * vec2f(0.5, -0.5) + 0.5);
}
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(ldr, smp, uv, 0).rgb; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let e = g.size.zw;
  let m = tap(v.uv);
  let nw = luma(tap(v.uv + vec2f(-1, -1) * e)); let ne = luma(tap(v.uv + vec2f(1, -1) * e));
  let sw = luma(tap(v.uv + vec2f(-1, 1) * e)); let se = luma(tap(v.uv + vec2f(1, 1) * e));
  let l = luma(m); let lo = min(l, min(min(nw, ne), min(sw, se))); let hi = max(l, max(max(nw, ne), max(sw, se)));
  var d = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  let k = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008));
  d = clamp(d * k, vec2f(-8), vec2f(8)) * e;
  let a = 0.5 * (tap(v.uv + d * (1.0 / 3.0 - 0.5)) + tap(v.uv + d * (2.0 / 3.0 - 0.5)));
  let b = a * 0.5 + 0.25 * (tap(v.uv - d * 0.5) + tap(v.uv + d * 0.5));
  let lb = luma(b);
  var c = select(b, a, lb < lo || lb > hi);
  let n = hash2(floor(v.pos.xy / max(1.0, g.size.y / 1080.0)) + fract(g.eye.w * 7.13) * 619.0) - 0.5;
  c += g.l[7].s.z * n * (0.05 + 0.035 * g.right.w) * (1.0 - 0.6 * luma(c)) * (1.0 - g.fx.x * 0.6);
  return vec4f(c, 1);
}
struct H { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) k: vec4f, @location(2) @interpolate(flat) solid: f32 }
@vertex fn hud_vs(@builtin(vertex_index) i: u32, @location(0) r: vec4f, @location(1) t: vec4f, @location(2) k: vec4f) -> H {
  let c = vec2f(f32(i & 1u), f32(i >> 1u));
  let p = (r.xy + r.zw * c) / g.l[7].s.xy;
  return H(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0, 1), t.xy + t.zw * c, k, select(0.0, 1.0, t.x < 0.0));
}
@fragment fn hud_fs(h: H) -> @location(0) vec4f {
  let s = textureSampleLevel(glyphs, smp, h.uv, 0);
  if (h.solid > 0.5) { return vec4f(h.k.rgb * h.k.a, h.k.a); }
  // a little ink bleed, and a dark halo so words can be read over anything
  let a = smoothstep(0.32, 0.62, s.r) * (0.86 + 0.14 * noise2(h.pos.xy * 0.35));
  let halo = s.g * 0.75 * step(0.3, h.k.r);
  let o = max(a, halo) * h.k.a;
  return vec4f(h.k.rgb * a * h.k.a, o);
}
