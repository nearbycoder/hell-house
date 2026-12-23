// Light arriving at a point. Shared by surfaces, dust and air.
@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var torch_map: texture_depth_2d;
@group(0) @binding(2) var cube_map: texture_depth_cube_array;
@group(0) @binding(3) var moon_map: texture_depth_2d;
@group(0) @binding(4) var cmp: sampler_comparison;

/// How many looks at the torch's shadow across (3 by 3, 2 by 2 or 1), and whether lamps' shadows have soft edges.
override TAPS = 3;
override SOFT = true;
const CUBE_NEAR = 0.1;
const CUBE_FAR = 14.0;

fn cookie(uv: vec2f) -> f32 {
  let r = length(uv);
  if (r > 1.0) { return 0.0; }
  let ang = atan2(uv.y, uv.x);
  let rings = 0.9 + 0.1 * sin(r * 34.0) * smoothstep(0.2, 0.5, r);
  let hot = 1.0 - smoothstep(0.0, 0.42, r);
  let smudge = 0.86 + 0.14 * noise2(uv * 5.0 + 3.0) + 0.05 * sin(ang * 5.0 + r * 6.0);
  return (hot * 0.95 + 0.42 * (1.0 - smoothstep(0.35, 1.0, r))) * rings * smudge;
}
fn torch_at(p: vec3f, bias: f32, across: i32) -> f32 {
  let beam = abs(g.tp.w); // negative: bounced off the mirror, so there's no map to look in
  if (beam < 0.01) { return 0.0; }
  let q = g.torch_vp * vec4f(p, 1);
  if (q.w < 0.05) { return 0.0; }
  let s = q.xyz / q.w;
  let c = cookie(s.xy);
  if (c <= 0.0) { return 0.0; }
  let uv = s.xy * vec2f(0.5, -0.5) + 0.5;
  var lit = 0.0;
  if (g.tp.w < 0.0) { lit = 1.0; }
  else if (across <= 1) {
    lit = textureSampleCompareLevel(torch_map, cmp, uv, s.z - bias);
  } else {
    let spread = 1.6 / f32(textureDimensions(torch_map).x); let mid = f32(across - 1) * 0.5;
    for (var y = 0; y < across; y++) { for (var x = 0; x < across; x++) {
      lit += textureSampleCompareLevel(torch_map, cmp, uv + (vec2f(f32(x), f32(y)) - mid) * spread, s.z - bias);
    } }
    lit /= f32(across * across);
  }
  let d = distance(p, g.tp.xyz);
  return c * lit * beam * 125.0 / (9.0 + d * d) * exp(-d * 0.025);
}
fn lamp_shadow(slot: f32, d: vec3f, bias: f32, soft: f32) -> f32 {
  if (slot < 0) { return 1.0; }
  let a = abs(d);
  let m = max(max(a.x, max(a.y, a.z)) - bias, CUBE_NEAR);
  let ref_z = CUBE_FAR / (CUBE_FAR - CUBE_NEAR) - CUBE_FAR * CUBE_NEAR / (CUBE_FAR - CUBE_NEAR) / m;
  if (!SOFT || soft <= 0) { return textureSampleCompareLevel(cube_map, cmp, d, i32(slot), ref_z); }
  let n = normalize(d);
  let t = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9)));
  let b = cross(n, t);
  let r = soft * length(d);
  var s = textureSampleCompareLevel(cube_map, cmp, d, i32(slot), ref_z);
  s += textureSampleCompareLevel(cube_map, cmp, d + (t + b) * r, i32(slot), ref_z);
  s += textureSampleCompareLevel(cube_map, cmp, d + (t - b) * r, i32(slot), ref_z);
  s += textureSampleCompareLevel(cube_map, cmp, d + (b - t) * r, i32(slot), ref_z);
  s += textureSampleCompareLevel(cube_map, cmp, d - (t + b) * r, i32(slot), ref_z);
  return s * 0.2;
}
fn falloff(d: f32, r: f32) -> f32 {
  let k = clamp(1.0 - pow(d / r, 4.0), 0.0, 1.0);
  return k * k / (0.35 + d * d);
}
fn moon_at(p: vec3f, bias: f32) -> f32 {
  let q = g.moon_vp * vec4f(p, 1);
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { return 0.0; }
  let e = 0.7 / f32(textureDimensions(moon_map).x);
  return (textureSampleCompareLevel(moon_map, cmp, uv + vec2f(e, e), q.z - bias) + textureSampleCompareLevel(moon_map, cmp, uv + vec2f(-e, e), q.z - bias)
    + textureSampleCompareLevel(moon_map, cmp, uv + vec2f(e, -e), q.z - bias) + textureSampleCompareLevel(moon_map, cmp, uv - vec2f(e, e), q.z - bias)) * 0.25;
}
