// A smaller pass: light caught in the air (rgb) and darkness gathered in corners (a).
override CORNERS = 10;
@group(1) @binding(0) var depth: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0, 1);
}
fn world(px: vec2f, z: f32) -> vec3f {
  let ndc = vec2f(px.x * g.size.z * 2.0 - 1.0, 1.0 - px.y * g.size.w * 2.0);
  let q = g.ivp * vec4f(ndc, z, 1); return q.xyz / q.w;
}
fn at(px: vec2f) -> vec3f {
  let c = clamp(px, vec2f(0), g.size.xy - 1.0);
  return world(c + 0.5, textureLoad(depth, vec2i(c), 0));
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let px = floor(pos.xy) * g.l[7].s.w;
  let p = at(px);
  let e = g.eye.xyz;
  let jit = fract(52.9829189 * fract(dot(pos.xy + g.count.z * 5.588238, vec2f(0.06711056, 0.00583715))));
  // corners
  let a = at(px + vec2f(2, 0)) - p; let a2 = p - at(px - vec2f(2, 0));
  let b = at(px + vec2f(0, 2)) - p; let b2 = p - at(px - vec2f(0, 2));
  let ex = select(a2, a, dot(a, a) < dot(a2, a2)); let ey = select(b2, b, dot(b, b) < dot(b2, b2));
  let n = normalize(cross(ey, ex));
  let dist = distance(p, e);
  let rad = clamp(0.42 * g.size.y / (dist * 1.4), 6.0, 160.0);
  var occ = 0.0;
  for (var i = 0; i < CORNERS; i++) {
    let r = (f32(i) + jit) / f32(CORNERS); let an = (f32(i) + jit) * 2.399963;
    let q = at(px + vec2f(cos(an), sin(an)) * r * rad) - p;
    let l = dot(q, q);
    occ += max(dot(q, n) - 0.012 * dist - 0.004, 0.0) / (l + 0.02) * smoothstep(0.7, 0.1, l);
  }
  let ao = clamp(1.0 - occ * 0.85 / f32(CORNERS), 0.0, 1.0);
  // air
  let steps = i32(g.count.w);
  let far = min(dist, 13.0);
  let dir = (p - e) / dist;
  let ds = far / f32(steps);
  let deep = smoothstep(0.0, -2.5, g.eye.y);
  // only lamps this line of sight passes near
  var on = 0u;
  for (var j = 0; j < i32(g.count.x); j++) {
    let m = g.l[j].p.xyz - e; let c = g.l[j].c.xyz;
    if (distance(m, dir * clamp(dot(m, dir), 0.0, far)) < g.l[j].p.w && max(c.x, max(c.y, c.z)) > 0.002) { on |= 1u << u32(j); }
  }
  var s = vec3f(0);
  for (var i = 0; i < steps; i++) {
    let q = e + dir * ds * (f32(i) + jit);
    let mist = 0.35 + 1.1 * noise3(q * vec3f(0.9, 1.6, 0.9) + vec3f(g.eye.w * 0.07, -g.eye.w * 0.03, g.eye.w * 0.05));
    var low = 1.0;
    if (deep > 0) { low += deep * 1.8 * smoothstep(-1.6, -3.1, q.y); }
    var li = vec3f(1, 0.86, 0.68) * torch_at(q, 0.0, 1) * 0.012 * smoothstep(0.2, 1.6, distance(q, e));
    for (var j = 0; j < i32(g.count.x); j++) {
      if ((on & (1u << u32(j))) == 0u) { continue; }
      let l = g.l[j]; let d = q - l.p.xyz; let len = length(d);
      if (len < l.p.w) { li += l.c.xyz * falloff(len, l.p.w) * 0.1 * lamp_shadow(l.s.x, d, 0.06, 0.0); }
    }
    li += vec3f(0.55, 0.72, 1.0) * g.moon.w * moon_at(q, 0.0) * 0.1;
    s += li * mist * low * ds;
  }
  return vec4f(s * 0.16, ao);
}
