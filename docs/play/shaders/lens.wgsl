// The eye: air, bloom, fear, film.
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var air: texture_2d<f32>;
@group(0) @binding(3) var bloom: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var depth: texture_depth_2d;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1));
  return V(vec4f(p, 0, 1), p * vec2f(0.5, -0.5) + 0.5);
}
fn lin(z: f32) -> f32 { return 0.04 / max(1.0 - z, 0.00001); }
/// Whether to look at sixteen of the air's pixels or only four.
override WIDE = true;
fn air_at(uv: vec2f) -> vec4f {
  // the nearest of the air's bigger pixels, trusting the ones at the same distance
  let k0 = g.l[7].s.w; let sz = vec2f(textureDimensions(air)); let p = uv * g.size.xy / k0 - 0.5; let b = floor(p); let f = p - b;
  let z = lin(textureLoad(depth, vec2i(clamp(uv, vec2f(0), vec2f(0.9999)) * g.size.xy), 0));
  var s = vec4f(0); var w = 0.0;
  let lo = select(0, -1, WIDE); let hi = select(1, 2, WIDE);
  for (var y = lo; y <= hi; y++) { for (var x = lo; x <= hi; x++) {
    let c = clamp(b + vec2f(f32(x), f32(y)), vec2f(0), sz - 1.0);
    let d = lin(textureLoad(depth, vec2i(min(c * k0, g.size.xy - 1.0)), 0));
    let o = vec2f(f32(x), f32(y)) - f;
    let k = exp(-dot(o, o) * 0.55) * (0.002 + exp(-abs(d - z) / (0.04 * z + 0.02)));
    s += textureLoad(air, vec2i(c), 0) * k; w += k;
  } }
  return s / w;
}
/// Where only four are looked at, the air is smoothed at its own size first: a box as wide as the pattern its samples are scattered in.
@fragment fn soften(v: V) -> @location(0) vec4f {
  let k0 = g.l[7].s.w; let top = vec2i(textureDimensions(air)) - 1; let p = vec2i(v.pos.xy);
  let z = lin(textureLoad(depth, vec2i(min(vec2f(p) * k0, g.size.xy - 1.0)), 0));
  var s = vec4f(0); var w = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let c = clamp(p + vec2i(x, y), vec2i(0), top); let d = lin(textureLoad(depth, vec2i(min(vec2f(c) * k0, g.size.xy - 1.0)), 0));
    let k = select(1.0, 0.5, abs(x) == 2) * select(1.0, 0.5, abs(y) == 2) * (0.002 + exp(-abs(d - z) / (0.06 * z + 0.03)));
    s += textureLoad(air, c, 0) * k; w += k;
  } }
  return s / w;
}
fn aces(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0), vec3f(1)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let t = g.eye.w; let dread = g.right.w; let calm = g.misc.w; let gl = g.fx.z;
  var uv = v.uv;
  var c0 = uv - 0.5;
  let r2 = dot(c0, c0);
  // the edges swim when it's close
  let fear = smoothstep(7.0, 1.0, g.near.x) * (1.0 - calm * 0.6);
  uv += c0 * r2 * (0.03 + 0.05 * dread) * vec2f(-1.0);
  uv += vec2f(sin(uv.y * 9.0 + t * 1.7), cos(uv.x * 8.0 + t * 1.3)) * r2 * (0.004 * dread + 0.014 * fear);
  if (gl > 0.02) {
    let row = floor(uv.y * 34.0); let k = hash2(vec2f(row, floor(t * 18.0)));
    if (k < gl * 0.5) { uv.x += (hash2(vec2f(row, floor(t * 18.0) + 9.0)) - 0.5) * 0.16 * gl; }
  }
  let ca = c0 * (0.0022 + 0.004 * dread * r2 * 4.0 + 0.012 * gl + 0.006 * fear);
  var c = vec3f(textureSampleLevel(hdr, smp, uv + ca, 0).r, textureSampleLevel(hdr, smp, uv, 0).g, textureSampleLevel(hdr, smp, uv - ca, 0).b);
  let a = air_at(uv);
  c = c * mix(0.25, 1.0, a.a) + a.rgb;
  c += textureSampleLevel(bloom, smp, uv, 0).rgb * 0.085;
  // peering out between the slats
  if (g.up.w > 0.5) {
    let y = v.uv.y * 11.0 + c0.x * 0.35 + g.fwd.y * 6.0;
    let slat = smoothstep(0.62, 0.74, abs(fract(y) - 0.5) * 2.0);
    let door = smoothstep(0.012, 0.02, abs(c0.x + dot(g.fwd.xyz, vec3f(0, 0, 1)) * 0.55));
    c = mix(c, c * 0.012 + vec3f(0.0012, 0.0008, 0.0005), slat * door);
    c *= smoothstep(0.62, 0.3, abs(c0.x) + abs(c0.y) * 0.5);
  }
  let beat = 0.5 + 0.5 * sin(t * (4.0 + 5.0 * fear));
  c *= 1.0 - smoothstep(0.1, 0.62, r2 * (1.0 + 0.5 * dread + fear * (0.6 + 0.5 * beat * (1.0 - calm)))) * 0.85;
  c = aces(c * 1.35);
  let y = dot(c, vec3f(0.25, 0.65, 0.1));
  c = mix(vec3f(y), c, 0.86 - 0.35 * fear);
  c = mix(c, c * vec3f(1.12, 0.92, 0.86), 0.5 * fear + 0.2 * dread);
  if (g.near.z > 0.5) { c *= 0.35; }
  c = mix(c, vec3f(g.fx.y) * vec3f(0.95, 0.92, 0.86), clamp(g.fx.x, 0.0, 1.0));
  return vec4f(pow(c, vec3f(1.0 / 2.2)), 1);
}
