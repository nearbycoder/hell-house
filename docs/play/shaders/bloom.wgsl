@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1));
  return V(vec4f(p, 0, 1), p * vec2f(0.5, -0.5) + 0.5);
}
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0).rgb; }
@fragment fn first(v: V) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0); var w = 0.0;
  for (var i = 0; i < 4; i++) {
    let s = tap(v.uv + (vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0) * e);
    let k = 1.0 / (1.0 + max(s.r, max(s.g, s.b))); c += s * k; w += k;
  }
  c /= w; let m = max(c.r, max(c.g, c.b));
  return vec4f(c * smoothstep(0.25, 1.4, m), 1);
}
@fragment fn down(v: V) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src));
  return vec4f((tap(v.uv) * 4.0 + tap(v.uv + e) + tap(v.uv - e) + tap(v.uv + vec2f(e.x, -e.y)) + tap(v.uv + vec2f(-e.x, e.y))) / 8.0, 1);
}
@fragment fn up(v: V) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src));
  let c = tap(v.uv + vec2f(e.x, 0)) + tap(v.uv - vec2f(e.x, 0)) + tap(v.uv + vec2f(0, e.y)) + tap(v.uv - vec2f(0, e.y));
  let d = tap(v.uv + e) + tap(v.uv - e) + tap(v.uv + vec2f(e.x, -e.y)) + tap(v.uv + vec2f(-e.x, e.y));
  return vec4f((tap(v.uv) * 4.0 + c * 2.0 + d) / 16.0 * 0.9, 1);
}
