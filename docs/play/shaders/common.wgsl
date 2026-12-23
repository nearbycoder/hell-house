struct Light { p: vec4f, c: vec4f, s: vec4f }
struct Globals {
  vp: mat4x4f, ivp: mat4x4f, torch_vp: mat4x4f, moon_vp: mat4x4f,
  eye: vec4f,    // xyz, time
  fwd: vec4f,    // xyz, field of view
  right: vec4f,  // xyz, dread
  up: vec4f,     // xyz, hiding
  tp: vec4f,     // torch position, beam
  td: vec4f,     // torch direction, lightning
  fx: vec4f,     // fade, fade is white, glitch, mirror in use
  misc: vec4f,   // playing, wetness, volume, calm
  near: vec4f,   // distance to it, feet height, paused, beat
  moon: vec4f,   // direction, strength
  size: vec4f,   // width, height, 1/width, 1/height
  count: vec4f,  // lights, in the mirror pass, frame, air steps
  l: array<Light, 8>,
}
// g.l[7] is never a lamp: its last row carries the window's width and height, grain, and how many times smaller the air is drawn
struct Draw { a: vec4f, b: vec4f, c: vec4f } // first count base override | tint glow | flags ghost

fn hash1(n: f32) -> f32 { return fract(sin(n * 127.1) * 43758.547); }
fn hash2(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn hash3(p: vec3f) -> f32 {
  var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn noise2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), u.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), u.x), u.y);
}
fn noise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash3(i), hash3(i + vec3f(1, 0, 0)), u.x), mix(hash3(i + vec3f(0, 1, 0)), hash3(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash3(i + vec3f(0, 0, 1)), hash3(i + vec3f(1, 0, 1)), u.x), mix(hash3(i + vec3f(0, 1, 1)), hash3(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm2(p0: vec2f) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < 4; i++) { s += a * noise2(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
