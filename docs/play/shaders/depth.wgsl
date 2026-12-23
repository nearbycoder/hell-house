// Depth from a light: the torch, the moon, or one face of a lamp's cube.
struct Draw { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(0) var<uniform> vp: mat4x4f;
@group(0) @binding(1) var<storage, read> mats: array<mat4x4f>;
@group(0) @binding(2) var<storage, read> draws: array<Draw>;
@vertex fn vs(@location(0) p: vec3f, @location(3) m: vec4f, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let base = u32(draws[i].a.z);
  var q = mats[base] * vec4f(p, 1);
  if (m.w > 0) { q = mats[base + u32(m.y)] * vec4f(p, 1) * (1 - m.w) + mats[base + u32(m.z)] * vec4f(p, 1) * m.w; }
  return vp * vec4f(q.xyz, 1);
}
