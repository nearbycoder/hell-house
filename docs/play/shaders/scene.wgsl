@group(1) @binding(0) var<storage, read> mats: array<mat4x4f>;
@group(1) @binding(1) var<storage, read> draws: array<Draw>;
@group(1) @binding(2) var tex: texture_2d_array<f32>;
@group(1) @binding(3) var samp: sampler;
@group(1) @binding(4) var glass: texture_2d<f32>;

struct V {
  @builtin(position) @invariant pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) mat: f32,
  @location(4) @interpolate(flat) d: u32,
  @location(5) seed: f32,
  @location(6) lp: vec3f,
  @location(7) @interpolate(flat) soft: f32,
}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) m: vec4f, @builtin(instance_index) i: u32) -> V {
  let dr = draws[i];
  let base = u32(dr.a.z);
  var mm = mats[base];
  if (m.w > 0) {
    let a = mats[base + u32(m.y)]; let b = mats[base + u32(m.z)];
    mm = a * (1 - m.w) + b * m.w;
  }
  var o: V;
  let q = mm * vec4f(p, 1);
  o.wp = q.xyz;
  o.n = (mm * vec4f(n, 0)).xyz;
  o.pos = g.vp * vec4f(q.xyz, 1);
  o.uv = uv;
  o.mat = select(m.x, dr.a.w, dr.a.w >= 0);
  o.d = i;
  o.seed = select(m.z, m.y, m.w > 0);
  o.lp = p;
  o.soft = select(0.0, 1.0, m.w > 0);
  return o;
}

/// The same places as above, and nothing else about them.
@vertex fn fore_vs(@location(0) p: vec3f, @location(3) m: vec4f, @builtin(instance_index) i: u32) -> @builtin(position) @invariant vec4f {
  let base = u32(draws[i].a.z);
  var mm = mats[base];
  if (m.w > 0) {
    let a = mats[base + u32(m.y)]; let b = mats[base + u32(m.z)];
    mm = a * (1 - m.w) + b * m.w;
  }
  let q = mm * vec4f(p, 1);
  return g.vp * vec4f(q.xyz, 1);
}
@fragment fn fore_fs() -> @location(0) vec4f { return vec4f(0); }

/// Octaves of grime.
override GRIME = 4;
fn grime_at(p0: vec2f) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0; var w = 0.0;
  for (var i = 0; i < GRIME; i++) { s += a * noise2(p); w += a; p = p * 2.03 + 17.1; a *= 0.5; }
  return s * 0.9375 / w;
}
fn lamp_i(id: f32) -> f32 {
  for (var i = 0; i < i32(g.count.x); i++) { if (g.l[i].c.w == id) { return max(g.l[i].c.x, g.l[i].c.z); } }
  return 0.0;
}
fn seg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let h = clamp(dot(p - a, b - a) / dot(b - a, b - a), 0.0, 1.0);
  return length(p - a - (b - a) * h);
}
/// Somebody stood outside, for the length of one flash.
fn figure(p: vec2f) -> f32 {
  let head = length((p - vec2f(0, 1.95)) * vec2f(1.25, 1)) - 0.12;
  let neck = seg(p, vec2f(0, 1.5), vec2f(0, 1.9)) - 0.035;
  let body = max(abs(p.x) - 0.13 - (1.6 - p.y) * 0.13, max(p.y - 1.62, -p.y));
  let arm = seg(vec2f(abs(p.x), p.y), vec2f(0.17, 1.5), vec2f(0.34, 0.55)) - 0.025;
  return min(min(head, neck), min(body, arm));
}
fn night(wp: vec3f, n: vec3f, flash: f32, t: f32) -> vec3f {
  let side = abs(n.z) > 0.5;
  let s = select(wp.z, wp.x, side);
  let q = vec2f(s, wp.y);
  // rain on the pane
  var wet = vec2f(0);
  var glint = 0.0;
  for (var k = 0.0; k < 2.0; k += 1.0) {
    let sc = vec2f(16.0 + k * 11.0, 3.4 + k * 2.0);
    let c0 = floor(q.x * sc.x);
    let fall = t * (0.35 + hash1(c0 + k * 40.0) * 0.8) + hash1(c0 * 1.7) * 9.0;
    let y = q.y * sc.y + fall;
    let c = vec2f(c0, floor(y));
    let f = vec2f(fract(q.x * sc.x) - 0.5 - (hash2(c) - 0.5) * 0.5, fract(y) - 0.3);
    let drop = smoothstep(0.2, 0.05, length(f * vec2f(1.0, 2.4)));
    let trail = smoothstep(0.12, 0.0, abs(f.x)) * smoothstep(0.0, 0.7, f.y) * 0.35;
    wet += f * drop * 0.5;
    glint += drop + trail;
  }
  let o = q + wet * 0.3;
  let sky = 0.35 + 0.65 * fbm2(o * vec2f(0.5, 0.9) + vec2f(t * 0.03, 0));
  // bare trees against it
  var tree = 0.0;
  for (var k = 0.0; k < 2.0; k += 1.0) {
    let w = 1.9 + k * 0.9; let c0 = floor(o.x / w + k * 0.37); let r = hash1(c0 + k * 31.0 + 2.0);
    let y = o.y + 0.6 + k * 0.4;
    var p = vec2f((fract(o.x / w + k * 0.37) - 0.5) * w + (r - 0.5) * 0.7 + sin(y * 1.7 + r * 9.0) * 0.07 + sin(t * 0.8 + r * 6.0) * 0.012 * y, y);
    var d = abs(p.x) - 0.075 / (1.0 + y * 0.45);
    for (var j = 0; j < 5; j++) {
      let h = 1.1 + f32(j) * 0.75 + hash1(c0 + f32(j)) * 0.4; let sgn = select(-1.0, 1.0, hash1(c0 * 3.0 + f32(j) * 1.7 + k) > 0.5);
      let q = vec2f(p.x * sgn, p.y - h); let up = 0.55 + 0.4 * r + sin(q.x * 9.0 + f32(j)) * 0.12;
      if (q.x > 0.0) { d = min(d, abs(q.y - q.x * up) * 0.8 - 0.022 * max(0.0, 1.0 - q.x * 1.15));
        d = min(d, abs(q.y - 0.12 - q.x * up * 2.1) * 0.5 - 0.011 * max(0.0, 1.0 - q.x * 1.9)); }
    }
    tree = max(tree, smoothstep(0.012, -0.004, d) * (1.0 - k * 0.35));
  }
  var c = mix(vec3f(0.0065, 0.009, 0.014), vec3f(0.0008), tree) * sky;
  c += vec3f(0.75, 0.86, 1.1) * flash * sky * mix(2.6, 0.12, tree);
  if (flash > 0.05) {
    let cell = floor(s / 3.1);
    if (hash2(vec2f(cell, floor(t / 7.0))) > 0.8) {
      let base = select(3.45, 0.0, wp.y < 3.2);
      c = mix(vec3f(0.004), c, smoothstep(-0.01, 0.03, figure(vec2f(s - (cell + 0.5) * 3.1, wp.y - base + 0.1))));
    }
  }
  return c + vec3f(0.05, 0.07, 0.1) * glint * (0.05 + flash * 6.0);
}
fn tally(uv: vec2f) -> f32 {
  let s = uv * vec2f(3.4, 3.8);
  let c = floor(s); let f = fract(s) + (vec2f(noise2(s * 9.0), noise2(s * 9.0 + 40.0)) - 0.5) * 0.05;
  if (hash2(c) > 0.84) { return 0.0; }
  let n = select(4, i32(hash2(c + 5.0) * 5.0), hash2(c + 9.0) > 0.92);
  var d = 1.0;
  for (var i = 0; i < n; i++) {
    let x = 0.2 + f32(i) * 0.17 + (hash2(c + f32(i)) - 0.5) * 0.05;
    d = min(d, seg(f, vec2f(x, 0.2), vec2f(x + (hash2(c - f32(i)) - 0.5) * 0.08, 0.78)));
  }
  if (n == 4) { d = min(d, seg(f, vec2f(0.1, 0.3), vec2f(0.86, 0.68))); }
  return smoothstep(0.026, 0.008, d) * (0.35 + 0.65 * noise2(uv * 60.0));
}

struct Surf { c: vec3f, rough: f32, spec: f32, e: vec3f, bump: f32, layer: i32, scale: f32 }

@fragment fn fs(v: V, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let dx = dpdx(v.uv); let dy = dpdy(v.uv);
  let px = dpdx(v.wp); let py = dpdy(v.wp);
  let in_glass = g.count.y > 0.5;
  if (in_glass && v.wp.x > 2.46) { discard; }
  let t = g.eye.w; let dread = g.right.w; let flash = g.td.w;
  let dr = draws[v.d];
  let mat = i32(v.mat + 0.5);
  var n = normalize(v.n);
  let view = normalize(g.eye.xyz - v.wp);
  if (dot(n, view) < 0 && !in_glass) { n = -n; }
  let ghost = dr.c.y;
  if (ghost > 0 && noise3(v.wp * 26.0) * 0.6 + noise3(v.wp * 7.0 - vec3f(0, t * 0.3, 0)) * 0.45 < ghost) { discard; }

  var s = Surf(vec3f(0.5), 0.85, 0.04, vec3f(0), 0.0, -1, 1.0);
  switch (mat) {
    case 0: { s.layer = 0; s.scale = 0.62; s.bump = 0.35; }
    case 1: { s.layer = 1; s.scale = 0.7; s.bump = 0.3; }
    case 2: { s.layer = 2; s.scale = 0.55; s.rough = 0.48; s.bump = 0.8; }
    case 3: { s.layer = 3; s.scale = 1.1; s.rough = 0.38; s.bump = 0.3; }
    case 4: { s.layer = 4; s.scale = 0.36; s.bump = 0.9; }
    case 5, 30: { s.layer = 5; s.scale = 0.85; s.rough = 0.72; s.bump = 1.7; }
    case 6: { s.layer = 6; s.scale = 0.6; s.rough = 0.55; s.bump = 1.6; }
    case 7: { s.layer = 7; s.scale = 0.36; s.rough = 0.98; s.bump = 0.6; }
    case 8: { s.layer = 8; s.scale = 0.8; s.rough = 0.95; s.bump = 0.7; }
    case 9: { s.layer = 9; s.scale = 0.75; s.rough = 0.2; s.bump = 0.9; }
    case 10, 11, 12, 13, 14, 15, 16, 17, 18, 19: { s.layer = mat; s.rough = 0.42; s.bump = 0.25; }
    case 50, 51, 52, 53, 54, 55, 56, 57, 58, 59: { s.layer = mat - 30; s.rough = 0.42; s.bump = 0.25; }
    default: {}
  }
  let pic = (mat >= 10 && mat < 20) || mat >= 50;
  var uv = v.uv;
  if (mat <= 1) {
    // the walls breathe, a little, when you're frightened
    let b = smoothstep(0.35, 1.0, dread) * 0.02;
    uv += vec2f(sin(v.wp.y * 2.3 + t * 1.1), cos((v.wp.x + v.wp.z) * 1.7 + t * 0.9)) * b;
  }
  if (s.layer >= 0) {
    let k = s.scale; let suv = uv * vec2f(k, -k);
    let gx = dx * vec2f(k, -k); let gy = dy * vec2f(k, -k);
    let flat_uv = select(suv, uv, pic);
    let fx = select(gx, dx, pic); let fy = select(gy, dy, pic);
    s.c = textureSampleGrad(tex, samp, flat_uv, s.layer, fx, fy).rgb;
    let h0 = dot(s.c, vec3f(0.33));
    let e = max(length(fx) + length(fy), 0.0012);
    let hu = dot(textureSampleGrad(tex, samp, flat_uv + vec2f(e, 0), s.layer, fx, fy).rgb, vec3f(0.33));
    let hv = dot(textureSampleGrad(tex, samp, flat_uv + vec2f(0, e), s.layer, fx, fy).rgb, vec3f(0.33));
    // a frame for the bumps, from how the texture lies on the screen
    let r1 = cross(py, n); let r2 = cross(n, px);
    let tt = r1 * fx.x + r2 * fy.x; let bb = r1 * fx.y + r2 * fy.y;
    let inv = 1.0 / sqrt(max(max(dot(tt, tt), dot(bb, bb)), 1e-20));
    let grad = vec2f(hu - h0, hv - h0) / (e * 60.0) * s.bump * 2.2;
    n = normalize(n - (tt * grad.x + bb * grad.y) * inv);
    s.rough = clamp(s.rough + (0.35 - h0) * 0.35, 0.12, 1.0);
  }
  let grime = grime_at(v.wp.xz * 0.9 + v.wp.y * vec2f(0.7, 1.3));
  switch (mat) {
    case 0, 1: {
      s.c *= select(vec3f(0.62, 0.6, 0.5), vec3f(0.62, 0.54, 0.46), mat == 1) * (0.45 + 0.8 * grime);
      // damp climbing from the skirting, and running down from the ceiling
      let up = fract((v.wp.y + 3.4) / 3.4) * 3.4;
      s.c *= 0.55 + 0.45 * smoothstep(0.2, 1.3, up + grime * 0.6);
      s.c *= 1.0 - 0.5 * smoothstep(2.2, 3.0, up + noise2(vec2f((v.wp.x + v.wp.z) * 5.0, 0.0)) * 0.7);
      // there are faces in the stains
      let k = smoothstep(0.38, 0.95, dread);
      if (k > 0) {
        let c = floor(v.uv * vec2f(0.8, 0.62)); let f = fract(v.uv * vec2f(0.8, 0.62));
        let face = textureSampleLevel(tex, samp, vec2f(f.x, 1.0 - f.y), 19, 2.0).rgb;
        let edge = smoothstep(0.0, 0.25, f.x) * smoothstep(1.0, 0.75, f.x) * smoothstep(0.0, 0.2, f.y) * smoothstep(1.0, 0.8, f.y);
        if (hash2(c + 3.0) > 0.72) { s.c *= mix(1.0, 0.25 + 1.6 * face.r, k * edge * 0.75); }
      }
    }
    case 2: { s.c *= 0.8 * (0.5 + 0.8 * grime); s.spec = 0.05; }
    case 3: { s.c *= 0.62; s.spec = 0.05; }
    case 4: { s.c *= vec3f(0.42, 0.4, 0.36) * (0.5 + 0.8 * grime); }
    case 5, 30: {
      s.c *= 0.85;
      let wet = smoothstep(0.45, 0.7, fbm2(vec2f((v.wp.x + v.wp.z) * 1.4, v.wp.y * 0.35 + 3.0)));
      s.rough = mix(s.rough, 0.22, wet); s.c *= 1.0 - 0.45 * wet;
      if (mat == 30) { s.c = mix(s.c, vec3f(0.72, 0.7, 0.64), tally(v.uv) * 0.85); }
    }
    case 6: {
      let pool = smoothstep(0.5, 0.62, fbm2(v.wp.xz * 0.8 + 4.0));
      s.rough = mix(s.rough, 0.04, pool); s.c *= 1.0 - 0.5 * pool; s.spec = mix(0.04, 0.1, pool);
      let r = vec2f(noise2(v.wp.xz * 9.0 + t * 0.8), noise2(v.wp.xz * 9.0 - t * 0.7)) - 0.5;
      n = normalize(mix(n, vec3f(r.x * 0.03, 1, r.y * 0.03), pool));
    }
    case 7: { s.c *= vec3f(0.55, 0.42, 0.42) * (0.5 + 0.7 * grime); s.spec = 0.02; }
    case 8: {
      // sheets, a grey wool blanket, a patchwork quilt, mattress ticking
      let lum = dot(s.c, vec3f(0.33));
      if (v.seed < 0.1) { s.c *= vec3f(0.5, 0.475, 0.41) * (0.55 + 0.6 * grime); }
      else if (v.seed < 0.4) {
        s.c = vec3f(0.085, 0.08, 0.072) * (0.5 + lum) * (0.75 + 0.4 * noise2(v.uv * 160.0));
      } else if (v.seed < 0.6) {
        let q = v.uv * 6.0; let cell = floor(q); let f = fract(q) - 0.5; let h = hash2(cell + 5.0);
        var c = mix(vec3f(0.2, 0.05, 0.045), vec3f(0.05, 0.075, 0.12), step(0.3, h)); c = mix(c, vec3f(0.24, 0.2, 0.13), step(0.55, h)); c = mix(c, vec3f(0.07, 0.1, 0.06), step(0.8, h));
        let dots = smoothstep(0.35, 0.25, length(fract(q * 4.0) - 0.5)) * step(0.5, hash2(cell + 9.0));
        s.c = mix(c, vec3f(0.3, 0.27, 0.2), dots * 0.5) * (0.4 + 0.9 * lum) * (0.6 + 0.4 * smoothstep(0.5, 0.44, max(abs(f.x), abs(f.y))));
      } else {
        s.c = mix(vec3f(0.34, 0.31, 0.24), vec3f(0.04, 0.05, 0.075), smoothstep(0.55, 0.6, abs(fract(v.uv.x * 22.0) - 0.5) * 2.0) * 0.8) * (0.3 + lum) * (0.35 + 0.8 * grime);
      }
      s.spec = 0.02;
    }
    case 9: { s.c *= vec3f(0.62, 0.66, 0.6) * (0.55 + 0.6 * grime); }
    case 10, 11, 12, 13, 14, 15, 16: { s.c *= 0.8; }
    case 50, 51, 52, 53, 54, 55, 57: { s.c *= 0.8; }
    case 18, 56: { s.c *= 0.6; s.rough = 0.8; }
    // paler than the wall it's pinned to, so you can't miss it
    case 17, 58, 59: { s.c = mix(s.c, vec3f(dot(s.c, vec3f(0.33))), 0.55) * vec3f(0.8, 0.8, 0.78); s.rough = 0.9; }
    case 20: { s.c = vec3f(0.045, 0.042, 0.04) + vec3f(0.05, 0.02, 0.008) * smoothstep(0.42, 0.85, noise3(v.wp * 9.0) * 0.5 + noise3(v.wp * 31.0) * 0.3 + noise3(v.wp * 90.0) * 0.25); s.rough = 0.45; s.spec = 0.25; }
    case 21: { s.c = vec3f(0.3, 0.2, 0.07) * (0.5 + 0.7 * noise3(v.wp * 22.0)); s.rough = 0.3; s.spec = 0.5; }
    case 22: { return vec4f(night(v.wp, v.n, flash, t), 1); }
    case 23: {
      let h = clamp(v.lp.y / 0.055, 0.0, 1.0);
      return vec4f(mix(vec3f(0.6, 0.9, 3.0), mix(vec3f(16, 8.5, 2.6), vec3f(9, 2.6, 0.3), h), smoothstep(0.0, 0.25, h)), 1);
    }
    case 24: { s.c = vec3f(0.002); s.spec = 0.0; }
    case 25: {
      var dark = 1.0;
      // what the dress covers isn't there
      if (v.lp.y > 0.5 && v.lp.y < 1.76 && abs(v.lp.x) < 0.2 - smoothstep(1.6, 1.76, v.lp.y) * 0.03) { discard; }
      let veins = abs(noise3(v.lp * 19.0) - 0.5) + abs(noise3(v.lp * 43.0) - 0.5) * 0.5;
      s.c = vec3f(0.42, 0.4, 0.38) * (0.6 + 0.5 * noise3(v.lp * 31.0));
      s.c = mix(vec3f(0.19, 0.12, 0.14), s.c, smoothstep(0.0, 0.09, veins));
      s.c *= mix(vec3f(0.12, 0.1, 0.1), vec3f(1), smoothstep(0.55, 1.25, v.lp.y));
      // fingers are black to the second knuckle
      s.c *= mix(0.12, 1.0, smoothstep(0.7, 1.0, v.lp.y));
      if (v.lp.y > 2.0 && v.lp.z > 0.0) {
        let f = vec2f(0.527 + v.lp.x * 3.3, 0.47 - (v.lp.y - 2.2) * 2.6);
        let face = textureSampleLevel(tex, samp, f, 19, 1.0).rgb;
        let on = smoothstep(0.0, 0.035, v.lp.z) * smoothstep(2.012, 2.045, v.lp.y);
        s.c = mix(s.c, face * 0.95, on);
        // nothing shines inside the mouth
        dark = mix(1.0, smoothstep(0.03, 0.22, face.g), on);
        s.c *= mix(0.3, 1.0, dark);
      }
      s.rough = mix(1.0, 0.36, dark); s.spec = 0.06 * dark;
    }
    case 26: {
      s.c = vec3f(0.33, 0.3, 0.25) * (0.35 + 0.8 * fbm2(v.uv * vec2f(6.0, 2.0) + v.lp.xy * 3.0));
      let weave = noise2(vec2f(atan2(v.lp.x, v.lp.z) * 60.0, v.lp.y * 20.0));
      s.c *= 0.8 + 0.3 * weave;
      if (v.soft > 0.5) {
        s.c *= mix(vec3f(0.2, 0.14, 0.12), vec3f(1), smoothstep(0.1, 0.9, v.lp.y + weave * 0.2));
        // blood, or rust, from the mouth down
        let run = smoothstep(0.14, 0.0, abs(v.lp.x + (noise2(vec2f(v.lp.y * 5.0, 2.0)) - 0.5) * 0.12)) * smoothstep(0.7, 1.7, v.lp.y) * step(0.0, v.lp.z);
        s.c = mix(s.c, vec3f(0.05, 0.006, 0.004), run * 0.85);
        let hem = noise2(vec2f(atan2(v.lp.x, v.lp.z) * 9.0, v.lp.y * 2.5)) * 0.42 + noise2(vec2f(atan2(v.lp.x, v.lp.z) * 28.0, v.lp.y * 5.0)) * 0.14;
        if (v.lp.y < hem - 0.02) { discard; }
      }
      s.rough = 0.95; s.spec = 0.02;
    }
    case 27: { s.c = vec3f(0.5, 0.48, 0.42) * (0.55 + 0.5 * noise3(v.wp * 8.0)); s.rough = 0.16; }
    case 28: { let k = max(dr.b.w, lamp_i(11.0) * step(v.wp.y, 0.0)); s.c = vec3f(0.3); s.e = vec3f(9, 7, 4.2) * k; s.rough = 0.1; }
    case 29: {
      let on = lamp_i(3.0);
      let px2 = floor(v.uv * vec2f(150, 110));
      let nz = hash2(px2 + floor(t * 24.0) * 17.3);
      let roll = 0.7 + 0.3 * sin(v.uv.y * 9.0 + t * 5.0);
      let f = textureSampleLevel(tex, samp, vec2f(v.uv.x * 0.8 + 0.1 + (hash1(floor(v.uv.y * 40.0) + floor(t * 12.0)) - 0.5) * 0.05, v.uv.y), 19, 2.0).r;
      let peek = smoothstep(0.55, 0.9, noise2(vec2f(t * 0.6, 3.0)));
      s.c = vec3f(0.02); s.rough = 0.08;
      s.e = vec3f(0.6, 0.78, 1.0) * mix(nz * 0.8, nz * f * 2.2, peek * 0.85) * roll * on * 1.6;
    }
    case 31: {
      if (in_glass || g.fx.w < 0.5) { s.c = vec3f(0.01); s.rough = 0.05; s.spec = 0.3; }
      else {
        let m = textureSampleLevel(glass, samp, v.pos.xy * g.size.zw, 0.0).rgb;
        let age = smoothstep(0.55, 0.8, fbm2(v.uv * 5.0)) + smoothstep(0.32, 0.5, length(v.uv - 0.5)) * 0.5;
        return vec4f(m * vec3f(0.82, 0.88, 0.84) * (1.0 - 0.7 * clamp(age, 0.0, 1.0)), 1);
      }
    }
    case 32: {
      s.c = vec3f(0.5, 0.44, 0.32) * (0.7 + 0.4 * noise2(v.uv * 50.0));
      let line = fract(v.uv.y * 95.0); let word = noise2(vec2f(v.uv.x * 260.0, floor(v.uv.y * 95.0) * 7.0));
      s.c *= 1.0 - 0.75 * step(abs(line - 0.5), 0.16 + 0.1 * word) * step(0.35, noise2(vec2f(v.uv.x * 90.0, floor(v.uv.y * 95.0))));
    }
    case 33: {
      let k = v.seed;
      s.c = mix(mix(vec3f(0.14, 0.03, 0.02), vec3f(0.03, 0.06, 0.04), step(0.4, k)), vec3f(0.1, 0.07, 0.04), step(0.7, k)) * (0.6 + k);
      let band = step(abs(fract(v.wp.y * 7.0 + k) - 0.5), 0.05);
      s.c = mix(s.c, vec3f(0.3, 0.2, 0.07), band * 0.6); s.rough = 0.6;
    }
    case 35: {
      let f = fbm2(vec2f(v.wp.z * 9.0, v.wp.y * 7.0 - t * 0.5)); let k = lamp_i(12.0);
      let bar = step(0.35, fract(v.wp.z * 9.0));
      return vec4f(vec3f(5.5, 1.1, 0.12) * pow(f, 2.2) * k * bar * 2.6 + vec3f(0.002), 1);
    }
    case 36: {
      if (noise2(vec2f(v.uv.x * 11.0 + v.seed, v.uv.y * 2.0)) < v.uv.y * 0.75 - 0.05) { discard; }
      s.c = vec3f(0.014, 0.012, 0.012); s.rough = 0.3; s.spec = 0.05;
    }
    case 37: { s.c = mix(vec3f(0.05, 0.055, 0.03), vec3f(0.1, 0.05, 0.02), noise3(v.wp * 9.0)); s.rough = 0.06; s.spec = 0.09; }
    case 38: {
      let rim = pow(1.0 - abs(dot(n, view)), 2.0);
      var c = vec3f(0.1, 0.011, 0.012);
      if (v.seed > 0.1) { c = vec3f(0.022, 0.05, 0.028); }
      if (v.seed > 0.6) { c = vec3f(0.03, 0.04, 0.07); }
      if (v.seed > 0.4 && v.seed < 0.6) {
        // leather, cracked where it's been sat on
        let crack = smoothstep(0.0, 0.1, abs(noise3(v.wp * 58.0) - 0.5) + 0.05 * noise3(v.wp * 9.0));
        s.c = vec3f(0.075, 0.032, 0.016) * (0.5 + 0.7 * noise3(v.wp * 7.0)) * (0.72 + 0.28 * crack); s.rough = 0.5; s.spec = 0.04;
      } else {
        // the nap lies in patches, and is worn through on the edges
        let nap = noise3(v.wp * 5.0) * 0.6 + noise3(v.wp * 17.0) * 0.4;
        s.c = c * (0.3 + 0.75 * nap + rim * 1.2) * (0.86 + 0.28 * noise2(v.uv * 420.0)); s.rough = 1.0; s.spec = 0.01;
      }
    }
    case 39: {
      let p = v.uv - 0.5; let r = length(p); let a = atan2(p.x, -p.y) / 6.2831853 * 12.0;
      s.c = vec3f(0.55, 0.49, 0.36) * (0.75 + 0.3 * noise2(v.uv * 12.0));
      let hour = step(abs(fract(a + 0.5) - 0.5), 0.09) * step(0.34, r) * step(r, 0.44);
      let ring = step(abs(r - 0.46), 0.008) + step(abs(r - 0.32), 0.004);
      s.c = mix(s.c, vec3f(0.01), clamp(hour + ring, 0.0, 1.0)); s.rough = 0.25;
    }
    case 41: {
      let worn = smoothstep(0.42, 0.68, noise3(v.wp * 34.0) * 0.6 + noise3(v.wp * 120.0) * 0.4);
      s.c = mix(vec3f(0.27, 0.165, 0.052), vec3f(0.05, 0.022, 0.012), worn) * (0.6 + 0.5 * noise3(v.wp * 11.0)); s.rough = 0.38 + 0.3 * worn; s.spec = mix(0.4, 0.05, step(0.5, worn));
    }
    case 42: {
      let old = noise3(v.wp * 13.0) * 0.6 + noise3(v.wp * 47.0) * 0.4;
      s.c = mix(vec3f(0.27, 0.105, 0.05), vec3f(0.05, 0.035, 0.025), smoothstep(0.35, 0.7, old)); s.rough = 0.3 + 0.25 * old; s.spec = 0.4;
    }
    case 43: {
      // coal breaks flat: every face is black until it catches you
      let fn_ = normalize(cross(px, py)); let face = select(-fn_, fn_, dot(fn_, view) > 0.0);
      let chip = floor(v.wp * 34.0);
      n = normalize(face + (vec3f(hash1(dot(chip, vec3f(1.0, 57.0, 113.0))), hash1(dot(chip, vec3f(71.0, 3.0, 29.0))), hash1(dot(chip, vec3f(13.0, 91.0, 7.0)))) - 0.5) * 0.7);
      s.c = vec3f(0.0035, 0.0035, 0.004); s.rough = 0.38; s.spec = 0.02;
    }
    case 44: {
      // the silver has gone; it only remembers shapes
      let rot = smoothstep(0.45, 0.8, noise3(v.wp * 6.0) * 0.6 + noise3(v.wp * 27.0) * 0.3 + noise3(v.wp * 90.0) * 0.12);
      s.c = mix(vec3f(0.004, 0.005, 0.006), vec3f(0.02, 0.016, 0.011), rot); s.rough = 0.1 + 0.25 * rot; s.spec = 0.05;
    }
    case 40: { return vec4f(vec3f(3.2, 2.7, 2.1) * lamp_i(13.0) * (0.35 + 0.25 * v.uv.y) + vec3f(0.001), 1); }
    default: {}
  }
  s.c *= dr.b.xyz;

  // ── light ──
  let nv = max(dot(n, view), 0.02);
  let geo = normalize(v.n) * sign(dot(normalize(v.n), view) + 0.0001);
  let at = v.wp + geo * 0.012;
  var c = s.e;
  let f0 = mix(vec3f(s.spec), s.c, step(0.2, s.spec));
  // torch
  let tl = g.tp.xyz - v.wp; let td = normalize(tl);
  let tn = dot(n, td);
  if (tn > 0 && mat != 28) {
    let k = torch_at(at, 0.0006, TAPS);
    if (k > 0) { c += shade(s, f0, n, view, td, tn, nv) * k * vec3f(1.0, 0.87, 0.68); }
  }
  // lamps
  for (var i = 0; i < i32(g.count.x); i++) {
    let l = g.l[i]; let d = l.p.xyz - v.wp; let len = length(d);
    if (len > l.p.w) { continue; }
    let ld = d / len; let nl = dot(n, ld);
    if (nl <= 0) { continue; }
    let fall = falloff(len, l.p.w);
    if (fall * max(l.c.x, max(l.c.y, l.c.z)) < 0.0003) { continue; }
    let sh = lamp_shadow(l.s.x, at - l.p.xyz, 0.045, 0.012);
    c += shade(s, f0, n, view, ld, nl, nv) * l.c.xyz * fall * sh * 4.2;
  }
  // moon, and lightning
  let ml = -g.moon.xyz; let mn = dot(n, ml);
  if (mn > 0) { c += shade(s, f0, n, view, ml, mn, nv) * vec3f(0.55, 0.72, 1.0) * g.moon.w * moon_at(at, 0.0009); }
  // what little there is besides: the torch's bounce, and eyes getting used to it
  let hemi = 0.6 + 0.4 * n.y;
  let de = distance(v.wp, g.eye.xyz);
  c += s.c * (vec3f(0.017, 0.0205, 0.027) * mix(2.6, 1.0, clamp(abs(g.tp.w) * 2.0, 0.0, 1.0)) * hemi * (1.0 + flash * 9.0 * step(-0.3, v.wp.y)) + vec3f(0.05, 0.043, 0.034) * abs(g.tp.w) / (1.0 + de * de * 0.22));
  return vec4f(max(c, vec3f(0)), 1);
}
fn shade(s: Surf, f0: vec3f, n: vec3f, v: vec3f, l: vec3f, nl: f32, nv: f32) -> vec3f {
  let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a = max(s.rough * s.rough, 0.004); let a2 = a * a;
  let q = nh * nh * (a2 - 1.0) + 1.0;
  let d = a2 / (3.14159 * q * q);
  let k = (s.rough + 1.0) * (s.rough + 1.0) / 8.0;
  let vis = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  let f = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0) * (1.0 - s.rough * 0.8);
  return (s.c * 0.3183 + min(d, 60.0) * vis * f) * nl;
}

// ── dust, hanging in whatever light there is ──
struct D { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec3f }
@vertex fn dust_vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> D {
  let id = f32(k); let t = g.eye.w;
  let box = vec3f(5.0, 3.0, 5.0);
  let r = vec3f(hash1(id), hash1(id + 0.37), hash1(id + 0.71));
  let drift = vec3f(sin(t * 0.13 + id) * 0.3, -t * 0.02 * (0.3 + r.x) + sin(t * 0.21 + id * 3.0) * 0.1, cos(t * 0.11 + id * 2.0) * 0.3);
  let p = g.eye.xyz + (fract(r + (drift - g.eye.xyz) / box) - 0.5) * box;
  var b = torch_at(p, 0.0, 1) * vec3f(1, 0.88, 0.7);
  for (var j = 0; j < i32(g.count.x); j++) {
    let l = g.l[j]; b += l.c.xyz * falloff(distance(p, l.p.xyz), l.p.w) * 0.25 * lamp_shadow(l.s.x, p - l.p.xyz, 0.05, 0.0);
  }
  b += vec3f(0.6, 0.75, 1) * g.moon.w * moon_at(p, 0.0) * 0.3;
  let c = vec2f(f32(i & 1u) * 2.0 - 1.0, f32((i >> 1u) & 1u) * 2.0 - 1.0);
  let size = 0.0012 + 0.0026 * r.y * r.y;
  var o: D;
  o.pos = g.vp * vec4f(p + (g.right.xyz * c.x + g.up.xyz * c.y) * size, 1);
  o.q = c;
  o.c = b * 0.1 * smoothstep(0.25, 0.7, distance(p, g.eye.xyz));
  return o;
}
@fragment fn dust_fs(d: D) -> @location(0) vec4f { return vec4f(d.c * max(0.0, 1.0 - dot(d.q, d.q)), 0); }
