// Sculpts the detective from smooth volumes and writes public/detective.bin.
// Run with: npm run bake
import fs from 'fs';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';
const { hypot, min, max, abs, sin, cos, exp, atan2, sqrt, floor, PI, sign } = Math;
const cl = (x, a, b) => (x < a ? a : x > b ? b : x),
  sst = (a, b, x) => {
    x = cl((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  },
  g2 = (x, w) => exp(-(x * x) / (w * w));
const su = (a, b, k) => {
    const h = max(k - abs(a - b), 0) / k;
    return min(a, b) - h * h * k * 0.25;
  },
  sx = (a, b, k) => -su(-a, -b, k);
const cap = (x, y, z, a, b, ra, rb = ra) => {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2],
    px = x - a[0],
    py = y - a[1],
    pz = z - a[2],
    t = cl((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};
const el = (x, y, z, c, r) => {
  const a = (x - c[0]) / r[0],
    b = (y - c[1]) / r[1],
    d = (z - c[2]) / r[2],
    k = hypot(a, b, d),
    q = hypot(a / r[0], b / r[1], d / r[2]);
  return q < 1e-6 ? -min(...r) : (k * (k - 1)) / q;
};
const bx = (x, y, z, c, h, r) => {
  const a = abs(x - c[0]) - h[0] + r,
    b = abs(y - c[1]) - h[1] + r,
    d = abs(z - c[2]) - h[2] + r;
  return hypot(max(a, 0), max(b, 0), max(d, 0)) + min(max(a, b, d), 0) - r;
};
const h3 = (x, y, z) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 - 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const n3 = (x, y, z) => {
  const i = floor(x),
    j = floor(y),
    k = floor(z);
  let a = x - i,
    b = y - j,
    c = z - k;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  c = c * c * (3 - 2 * c);
  const L = (p, q, t) => p + (q - p) * t;
  return (
    L(
      L(L(h3(i, j, k), h3(i + 1, j, k), a), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b),
      L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b),
      c,
    ) - 0.5
  );
};
// ---- rest joints
export const J = { S: [0.186, 1.418, 0.006], D: [0.5, -0.866, 0], LU: 0.285, LF: 0.255 };
const E0 = [J.S[0] + J.D[0] * J.LU, J.S[1] + J.D[1] * J.LU, J.S[2]],
  W0 = [E0[0] + J.D[0] * J.LF, E0[1] + J.D[1] * J.LF, J.S[2]];
const P = [
  [0.4, 0.268, 0.238],
  [0.5, 0.258, 0.226],
  [0.65, 0.238, 0.204],
  [0.8, 0.214, 0.178],
  [0.93, 0.19, 0.154],
  [1.0, 0.172, 0.138],
  [1.05, 0.162, 0.129],
  [1.1, 0.168, 0.133],
  [1.2, 0.183, 0.144],
  [1.3, 0.195, 0.15],
  [1.38, 0.188, 0.138],
  [1.44, 0.15, 0.112],
  [1.49, 0.085, 0.08],
  [1.6, 0.05, 0.05],
];
const T = [];
for (let i = 0; i <= 400; i++) {
  const y = 0.4 + i * 0.003;
  let k = 0;
  while (k < P.length - 2 && y > P[k + 1][0]) k++;
  const a = P[max(k - 1, 0)],
    b = P[k],
    c = P[k + 1],
    d = P[min(k + 2, P.length - 1)],
    h = c[0] - b[0],
    t = cl((y - b[0]) / h, 0, 1);
  T.push(
    [1, 2].map((j) => {
      const m0 = ((c[j] - a[j]) / (c[0] - a[0] || 1)) * h,
        m1 = ((d[j] - b[j]) / (d[0] - b[0] || 1)) * h;
      return (
        (2 * t ** 3 - 3 * t * t + 1) * b[j] +
        (t ** 3 - 2 * t * t + t) * m0 +
        (3 * t * t - 2 * t ** 3) * c[j] +
        (t ** 3 - t * t) * m1
      );
    }),
  );
}
const pr = (y, j) => {
  const f = cl((y - 0.4) / 0.003, 0, 399.99),
    i = floor(f);
  return T[i][j] + (T[i + 1][j] - T[i][j]) * (f - i);
};
const armT = (x, y, z) => (abs(x) - J.S[0]) * J.D[0] + (y - J.S[1]) * J.D[1];
let M = 0;
const coat = (x, y, z, mat) => {
  const ax = abs(x),
    an = atan2(x, z),
    fr = z < 0,
    s = cl((1.02 - y) / 0.56, 0, 1);
  let F =
    (y < 1.03
      ? (0.002 + 0.0235 * s) *
        (0.62 * cos(an * 7 + 0.8 + 1.3 * sin(y * 3.1)) +
          0.36 * cos(an * 12 + 2.1 - y * 2.6) +
          0.95 * n3(cos(an) * 2.6 + 9, y * 1.4, sin(an) * 2.6))
      : 0) +
    0.0045 * cos(an * 31 + 3 * sin(an * 5)) * g2(y - 1.02, 0.055) +
    0.0035 * cos(an * 26 + 2 * sin(an * 3)) * g2(y - 1.1, 0.045);
  const rx = pr(y, 0) + F,
    rz = pr(y, 1) + F,
    k = Math.pow(Math.pow(abs(x / rx), 2.35) + Math.pow(abs((z - 0.006) / rz), 2.35), 1 / 2.35);
  let d = (k - 1) * min(rx, rz) * 0.88,
    m = 0;
  d = su(d, cap(ax, y, z, [0, 1.468, 0.012], [0.18, 1.418, 0.008], 0.056, 0.0615), 0.06);
  // back: tension folds, yoke, seam, vent
  const bk = sst(-0.01, 0.05, z);
  d -=
    0.0045 *
    bk *
    sin((y + ax * 1.15) * 58 + 2.5 * n3(x * 9, y * 9, 1)) *
    sst(1.07, 1.12, y) *
    sst(1.27, 1.2, y) *
    sst(0.03, 0.1, ax);
  d -= 0.01 * n3(x * 8, y * 4.5 + ax * 5, z * 8) * sst(1.5, 1.4, y);
  const ye = 1.248 - 0.018 * cos(ax * 17);
  if (!fr || ax > 0.09) {
    const q = sst(ye - 0.003, ye + 0.002, y) * (fr ? sst(0.09, 0.1, ax) : 1) * sst(0.215, 0.2, ax);
    d -= 0.0065 * q;
  }
  if (!fr) {
    d += 0.0028 * g2(x, 0.0028) * (y > 0.86 && y < ye ? 1 : 0);
    if (y < 0.86) {
      d -= 0.005 * sst(-0.002, 0.002, x) * sst(0.09, 0.02, x);
      d = max(d, (0.0045 + 0.016 * sst(0.8, 0.4, y)) * sst(0.87, 0.8, y) - abs(x + 0.001));
    }
  }
  // front: overlap, lapels, shirt, tie, buttons, pockets
  if (fr) {
    const V = max(0, (y - 1.235) * 0.4);
    d -= 0.005 * sst(0.052, 0.048, x) * sst(1.3, 1.27, y) * (x > -0.1 ? 1 : 0);
    const LW = V + 0.083 * sst(1.19, 1.33, y),
      inn = y > 1.225 ? sst(V + 0.004, V - 0.01, ax) : 0;
    d += 0.015 * inn;
    const tw = 0.017 + 0.01 * sst(1.45, 1.25, y);
    d -= 0.007 * inn * sst(tw + 0.004, tw - 0.004, ax);
    if (y > 1.235 && ax < V - 0.003) m = ax < tw ? 3 : 2;
    d -=
      0.0085 *
      (1 - inn) *
      sst(LW + 0.005, LW - 0.004, ax) *
      sst(1.19, 1.21, y) *
      (1 - g2(y - 1.384, 0.006) * sst(V + 0.04, V + 0.048, ax));
    for (const by of [1.16, 0.96, 0.84])
      for (const bxx of [-0.062, 0.062]) {
        const r = hypot(x - bxx, y - by);
        if (r < 0.0135) {
          d -= 0.0055 * sst(0.0135, 0.011, r);
          m = 4;
        }
      }
    const px = (ax - 0.128) * 0.96 + (y - 0.9) * 0.28,
      py = (y - 0.9) * 0.96 - (ax - 0.128) * 0.28;
    if (abs(px) < 0.024 && abs(py) < 0.075) d -= 0.0055;
  }
  // epaulettes
  if (ax > 0.075 && ax < 0.185 && abs(z - 0.008) < 0.024 * sst(0.06, 0.1, ax) && y > 1.4) {
    d -= 0.005;
    if (hypot(ax - 0.088, z - 0.008) < 0.008) {
      d -= 0.004;
      m = 4;
    }
  }
  // sleeves
  const t = armT(x, y, z);
  let a = su(cap(ax, y, z, J.S, E0, 0.0635, 0.0535), cap(ax, y, z, E0, W0, 0.0535, 0.0475), 0.022);
  const ph = atan2(z - J.S[2], (ax - J.S[0]) * 0.866 + (y - J.S[1]) * 0.5);
  const rg = (q) => {
    const w = abs(sin(q));
    return 1 - w * w * (3 - 2 * w);
  };
  a -=
    0.0085 *
      rg(t * 30 + 1.5 * sin(ph * 1.0 + 0.4) + 4 * n3(x * 6, y * 6, z * 6)) *
      g2(t - 0.29, 0.075) *
      (0.35 + 0.65 * (0.5 + 0.5 * cos(ph - 2.4))) +
    0.0055 * rg(t * 36 - 1.2 * sin(ph) + 5 * n3(x * 7, y * 7, z * 7 + 5)) * g2(t - 0.44, 0.045) +
    0.006 *
      rg(t * 17 + 1.1 * sin(ph + 2) + 3 * n3(x * 5, y * 5, z * 5)) *
      g2(t - 0.1, 0.06) *
      (0.5 + 0.5 * cos(ph + 0.4));
  a -= 0.012 * n3(x * 9, y * 6, z * 9);
  if (t > 0.475) a -= 0.006 * sst(0.475, 0.48, t);
  if (abs(t - 0.452) < 0.011) a -= 0.005;
  a = max(a, t - 0.542);
  a = max(a, -max(cap(ax, y, z, E0, W0, 0.05, 0.041), 0.5 - t));
  const sm = d < a ? m : 0;
  d = su(d, a, 0.034);
  d += 0.0025 * g2(hypot(ax - J.S[0] - 0.012, (y - 1.36) * 0.35) - 0.045 * 0 - abs(t) * 0, 0.0001);
  m = sm;
  // shell, hem
  if (y < 0.99) d = sx(d, -(d + 0.013), 0.004);
  d = sx(d, 0.398 + 0.007 * cos(an * 7 + 0.8) - y, 0.006);
  d = max(d, y - 1.505);
  // collar
  const af = abs(atan2(x, -(z - 0.004))),
    top = 1.592 - 0.03 * sst(1.9, 0.7, af) + 0.012 * g2(af - 0.72, 0.16),
    rc = 0.084 + max(y - 1.45, 0) * 0.3 + 0.006 * cos(an * 3 + 0.5) * sst(1.47, 1.56, y);
  let c = max(
    abs(hypot(x, (z - 0.004) * 1.02) - rc) - 0.0065,
    1.4 - y,
    y - top,
    (0.5 + max(0, 1.53 - y) * 3 - af) * 0.085,
  );
  c -= 0.0025;
  if (c < d) m = 0;
  d = su(d, c, 0.02);
  // belt
  const bw = max(abs(y - 1.05) - 0.0225, abs(d0(x, z) - 0.0135) - 0.0045) - 0.0015;
  if (bw < d) {
    d = bw;
    m = 1;
  }
  const bu = max(
    bx(x, y, z, [0, 1.05, -0.15], [0.031, 0.031, 0.012], 0.005),
    -bx(x, y, z, [0, 1.05, -0.15], [0.021, 0.021, 0.05], 0.003),
  );
  if (bu < d) {
    d = bu;
    m = 5;
  }
  for (const lx of [-0.1, 0.1]) {
    const l = max(abs(x - lx) - 0.007, abs(y - 1.05) - 0.032, abs(d0(x, z) - 0.018) - 0.006);
    if (l < d && z > 0) {
      d = l;
      m = 0;
    }
  }
  if (mat) M = m;
  return d;
};
const d0 = (x, z) => {
  const rx = pr(1.05, 0),
    rz = pr(1.05, 1),
    k = Math.pow(Math.pow(abs(x / rx), 2.35) + Math.pow(abs((z - 0.006) / rz), 2.35), 1 / 2.35);
  return (k - 1) * min(rx, rz);
};
const legs = (x, y, z, mat) => {
  const X = abs(x),
    c = 0.1;
  let d = su(
    cap(X, y, z, [0.094, 0.95, 0], [0.1, 0.5, -0.004], 0.09, 0.069),
    cap(X, y, z, [0.1, 0.5, -0.004], [0.1, 0.09, 0.012], 0.069, 0.06),
    0.02,
  );
  d = max(d, 0.002 - X);
  d -= 0.0035 * g2(X - c, 0.007) * (z < 0 ? 1 : 0.8);
  d -=
    0.0045 * sin(y * 80 + 3 * sin(atan2(X - c, z) + 1) + 6 * n3(x * 9, y * 9, z * 9)) * g2(y - 0.13, 0.05) +
    0.006 * sin(y * 70 + 1.6 * sin(atan2(X - c, z))) * g2(y - 0.5, 0.07);
  d -= 0.01 * n3(x * 10, y * 7, z * 10);
  d = sx(d, 0.066 + 0.012 * sst(0.02, -0.06, z) - y, 0.005);
  d = max(d, y - 0.95);
  let m = 14;
  let u = su(
    el(X, y, z, [0.1, 0.058, 0.045], [0.037, 0.05, 0.046]),
    cap(X, y, z, [0.1, 0.062, 0.03], [0.103, 0.036, -0.085], 0.036, 0.033),
    0.03,
  );
  u = su(u, el(X, y, z, [0.105, 0.034, -0.118], [0.041, 0.029, 0.07]), 0.03);
  u = max(u, 0.012 - y);
  u -= 0.0025 * sst(-0.1, -0.104, z) * sst(0.02, 0.03, y) * (z > -0.17 ? 1 : 0);
  const w = 0.04 + 0.007 * sst(0, -0.1, z) - 0.004 * g2(z + 0.02, 0.04),
    o = hypot(max(abs(X - 0.102) - w + 0.03, 0), max(abs(z + 0.048) - 0.142 + 0.03, 0)) - 0.03;
  let q = max(o, y - 0.019, -y);
  q = max(q, z > 0.03 || z < -0.03 ? -1 : 0.009 - y);
  if (u < d) {
    d = u;
    m = 6;
  }
  if (q < d) {
    d = q;
    m = 7;
  }
  if (mat) M = m;
  return d;
};
const head = (x, y, z, mat) => {
  const X = abs(x);
  let d = el(x, y, z, [0, 1.688, 0.012], [0.075, 0.1, 0.094]);
  d = su(d, el(x, y, z, [0, 1.622, -0.028], [0.055, 0.062, 0.062]), 0.04);
  d = su(d, el(x, y, z, [0, 1.585, -0.068], [0.024, 0.019, 0.021]), 0.03);
  d = su(d, cap(X, y, z, [0.03, 1.6, -0.04], [0.055, 1.635, 0.01], 0.018), 0.03);
  d = su(d, el(X, y, z, [0.043, 1.655, -0.052], [0.022, 0.016, 0.022]), 0.025);
  d = su(d, cap(x, y, z, [0, 1.688, -0.086], [0, 1.65, -0.108], 0.008, 0.011), 0.014);
  d = su(d, el(X, y, z, [0.01, 1.648, -0.098], [0.008, 0.007, 0.01]), 0.008);
  d = su(d, cap(X, y, z, [0, 1.7, -0.084], [0.04, 1.699, -0.068], 0.01), 0.015);
  d = sx(d, -el(X, y, z, [0.03, 1.681, -0.094], [0.017, 0.01, 0.016]), 0.012);
  const ey = el(X, y, z, [0.029, 1.681, -0.0745], [0.0118, 0.0108, 0.0118]);
  d = su(d, ey, 0.0015);
  d = su(d, max(el(X, y, z, [0.029, 1.6815, -0.0742], [0.0138, 0.0126, 0.0136]), 1.6838 - y), 0.003);
  d = su(d, max(el(X, y, z, [0.029, 1.68, -0.0738], [0.0134, 0.012, 0.0132]), y - 1.6765), 0.004);
  const br =
    cap(X, y, z, [0.013, 1.6985, -0.0905], [0.043, 1.7035, -0.0725], 0.0042, 0.0026) +
    0.0016 * n3(X * 260, y * 120, z * 120);
  d = su(d, el(x, y, z, [0, 1.618, -0.086], [0.021, 0.0065, 0.01]), 0.006);
  d += 0.002 * g2(y - 1.6185, 0.0018) * (X < 0.022 && z < -0.08 ? 1 : 0);
  d = su(
    d,
    max(
      el(X, y, z, [0.078, 1.668, 0.014], [0.01, 0.029, 0.018]),
      -el(X, y, z, [0.0905, 1.67, 0.008], [0.008, 0.019, 0.0105]),
    ),
    0.012,
  );
  d = su(d, cap(x, y, z, [0, 1.44, 0.022], [0, 1.62, 0.012], 0.058, 0.054), 0.03);
  let m = 8;
  if (br < d) {
    d = br;
    m = 10;
  } else if (ey < 0.0012 && y < 1.6838 && y > 1.6765) m = hypot(X - 0.0285, y - 1.6805) < 0.0052 ? 16 : 15;
  const hl = 1.575 + 0.09 * sst(0.03, -0.03, z);
  const er = X > 0.055 ? sst(0.021, 0.036, hypot(z - 0.012, (y - 1.668) * 0.72)) : 1,
    fz = sst(-0.047, -0.034, z);
  if (y > hl && z > -0.047 && er > 0.01) {
    const e = sst(hl, hl + 0.03, y) * er * fz;
    d -=
      0.0075 * e +
      0.0028 * e * n3(x * 60, y * 16, z * 60) +
      0.0055 * e * n3(x * 26, y * 11, z * 26) -
      0.004 * sst(1.66, 1.6, y);
    if (e > 0.22) m = 10;
  }
  // fedora
  const a = 0.1,
    yy = (y - 1.742) * cos(a) - z * sin(a) * -1 * -1,
    zz = z * cos(a) + (y - 1.742) * sin(a);
  const by = 0.02 * (x / 0.15) ** 2 + (zz < 0 ? -0.031 * (zz / 0.17) ** 2 : 0.02 * (zz / 0.17) ** 2),
    kb = hypot(x / 0.142, (zz - 0.002) / 0.17);
  let b = max(abs(yy - by) - 0.0032, (kb - 1) * 0.142);
  b = min(b, hypot(yy - by, (kb - 1) * 0.142) - 0.0048);
  const tp = cl(yy / 0.12, 0, 1),
    rx = 0.0865 - 0.021 * tp + 0.003 * sin(tp * PI),
    rz = 0.108 - 0.021 * tp;
  let c = (hypot(x / rx, (zz - 0.004) / rz) - 1) * rx * 0.95;
  const lid =
    0.116 - 0.04 * g2(x, 0.028) * sst(0.088, 0.03, abs(zz + 0.004)) + 0.01 * sst(0.02, -0.075, zz) - 0.09 * max(0, zz);
  c = sx(c, yy - lid, 0.018);
  c = sx(c, -el(X, yy, zz, [0.083, 0.092, -0.07], [0.042, 0.044, 0.058]), 0.024);
  c = max(c, -0.004 - yy);
  c -= 0.004 * n3(x * 16, y * 16, z * 16);
  let h = su(b, c, 0.01),
    hm = 11;
  const rb = max(c - 0.0035, abs(yy - 0.02) - 0.0165);
  if (rb < h) {
    h = rb;
    hm = 12;
  }
  const bow = min(
    bx(x, yy, zz, [-0.092, 0.02, 0.004], [0.007, 0.0135, 0.024], 0.004),
    bx(x, yy, zz, [-0.094, 0.02, 0.004], [0.008, 0.015, 0.005], 0.003),
  );
  if (bow < h) {
    h = bow;
    hm = 12;
  }
  if (h < d) {
    d = h;
    m = hm;
  }
  if (mat) M = m;
  return d;
};
// hands: local u along the arm, s to the thumb side (front), n to the palm (body side)
const fk = (cr) =>
  [
    [0.03, 0.92],
    [0.01, 1],
    [-0.01, 0.95],
    [-0.029, 0.78],
  ].map(([s, l]) => {
    let u = 0.09,
      n = 0.002,
      a = 0;
    const p = [[u, s, n]];
    [0.041, 0.026, 0.021].forEach((L, i) => {
      a += cr[i];
      u += cos(a) * L * l;
      n += sin(a) * L * l;
      p.push([u, s * (1 - 0.05 * i), n]);
    });
    return p;
  });
const FR = fk([0.42, 0.62, 0.42]),
  FG = fk([1.45, 1.5, 0.9]);
const hand = (x, y, z, mat) => {
  const R = x > 0,
    X = abs(x),
    px = X - W0[0],
    py = y - W0[1],
    u = px * 0.5 - py * 0.866,
    s = -(z - J.S[2]),
    n = -(px * 0.866 + py * 0.5),
    F = R ? FG : FR;
  let d = bx(u, s, n, [0.052, 0, 0], [0.044, 0.041, 0.0155], 0.0145);
  d = su(d, cap(u, s, n, [-0.03, 0, 0], [0.02, 0, 0], 0.027), 0.02);
  d = su(d, el(u, s, n, [0.035, 0.026, 0.012], [0.028, 0.016, 0.014]), 0.012);
  for (const p of F) {
    let f = 9;
    for (let i = 0; i < 3; i++) f = min(f, cap(u, s, n, p[i], p[i + 1], 0.0108 - 0.0007 * i, 0.0101 - 0.0007 * i));
    d = su(d, f, 0.006);
  }
  const th = R
    ? [
        [0.03, 0.034, 0.01],
        [0.062, 0.05, 0.028],
        [0.09, 0.036, 0.046],
      ]
    : [
        [0.03, 0.034, 0.008],
        [0.062, 0.056, 0.016],
        [0.092, 0.062, 0.024],
      ];
  d = su(d, su(cap(u, s, n, th[0], th[1], 0.0135, 0.0115), cap(u, s, n, th[1], th[2], 0.0115, 0.0095), 0.006), 0.01);
  for (const q of [0.03, 0.01, -0.01, -0.029]) d -= 0.0016 * g2(hypot(u - 0.088, s - q), 0.008) * (n < 0 ? 1 : 0);
  d -= 0.0022 * sin(u * 260 + 4 * sin(s * 60)) * g2(u - 0.008, 0.02);
  d += 0.0014 * g2(abs(s - 0.02) * 0.5 + abs(s) * 0.0, 0.0016) * (n < 0 && u > 0.02 && u < 0.08 ? 1 : 0);
  if (mat) M = 13;
  return d;
};
const PART = [
  { f: coat, h: 0.0043, b: [-0.56, 0.37, -0.33, 0.56, 1.63, 0.33] },
  { f: legs, h: 0.005, b: [-0.23, -0.01, -0.24, 0.23, 0.97, 0.13] },
  { f: head, h: 0.0031, b: [-0.17, 1.42, -0.21, 0.17, 1.9, 0.21] },
  { f: hand, h: 0.0026, b: [-0.62, 0.74, -0.12, -0.4, 1.02, 0.12] },
  { f: hand, h: 0.0026, b: [0.4, 0.74, -0.12, 0.62, 1.02, 0.12] },
];
const COL = {
    0: '6b4a2c',
    1: '5a3d22',
    2: 'cfcabd',
    3: '3c1512',
    4: '20140c',
    5: 'a88a52',
    6: '1c100a',
    7: '0a0807',
    8: '9a6a4c',
    9: '6d4a38',
    10: '16100c',
    11: '35302c',
    12: '0d0c0c',
    13: '1a110c',
    14: '20242a',
    15: '8f897e',
    16: '140d09',
  },
  RO = {
    0: 0.86,
    1: 0.5,
    2: 0.8,
    3: 0.6,
    4: 0.3,
    5: 0.28,
    6: 0.3,
    7: 0.6,
    8: 0.55,
    9: 0.65,
    10: 0.77,
    11: 0.92,
    12: 0.5,
    13: 0.42,
    14: 0.88,
    15: 0.2,
    16: 0.12,
  };
const lin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const mix2 = (A, B, t) => {
  const m = {};
  for (const [k, w] of A) m[k] = (m[k] || 0) + w * (1 - t);
  for (const [k, w] of B) m[k] = (m[k] || 0) + w * t;
  return Object.entries(m).map(([k, w]) => [+k, w]);
};
// bones 0 hips 1 spine 2 chest 3 neck 4 head | R 5 up 6 fore 7 hand | L 8 9 10 | R 11 thigh 12 shin 13 foot | L 14 15 16
const skin = (pi, x, y, z) => {
  const R = x > 0;
  if (pi == 0) {
    const t = armT(x, y, z),
      ax = abs(x),
      rx = pr(y, 0),
      rz = pr(y, 1),
      dT = (hypot(x / rx, z / rz) - 1) * min(rx, rz),
      dA = min(cap(ax, y, z, J.S, E0, 0.064, 0.058), cap(ax, y, z, E0, W0, 0.058, 0.05)),
      m = sst(-0.035, 0.045, dT - dA) * sst(-0.07, 0.085, t);
    let B = y > 1.2 ? mix2([[1, 1]], [[2, 1]], sst(1.14, 1.3, y)) : mix2([[0, 1]], [[1, 1]], sst(1.0, 1.12, y));
    if (y < 0.95) {
      const q = sst(0.95, 0.52, y) * 0.8,
        r = sst(-0.11, 0.11, x);
      B = mix2(
        [[0, 1]],
        [
          [11, r],
          [14, 1 - r],
        ],
        q,
      );
    }
    if (y > 1.5) B = mix2(B, [[3, 1]], 0.35 * sst(1.5, 1.58, y));
    if (m > 0 && y > 0.9) {
      const o = R ? 5 : 8,
        f = sst(J.LU - 0.055, J.LU + 0.055, t);
      B = mix2(
        B,
        [
          [o, 1 - f],
          [o + 1, f],
        ],
        m,
      );
    }
    return B;
  }
  if (pi == 1) {
    const o = R ? 11 : 14;
    if (y < 0.12 && (M == 6 || M == 7)) return [[o + 2, 1]];
    const k = sst(0.57, 0.43, y),
      f = sst(0.115, 0.075, y) * 0.6;
    return mix2(
      [
        [o, 1 - k],
        [o + 1, k],
      ],
      [[o + 2, 1]],
      f,
    );
  }
  if (pi == 2)
    return M >= 11 ? [[4, 1]] : mix2([[2, 1]], mix2([[3, 1]], [[4, 1]], sst(1.53, 1.6, y)), sst(1.45, 1.52, y));
  return [[R ? 7 : 10, 1]];
};
const QK = +(process.env.QK || 1);
const mesh = (pi) => {
  const { f, b } = PART[pi],
    h = PART[pi].h * QK,
    N = [0, 1, 2].map((i) => Math.ceil((b[i + 3] - b[i]) / h) + 1),
    [nx, ny, nz] = N,
    G = new Float32Array(nx * ny * nz).fill(1),
    B = 8,
    id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k += B)
    for (let j = 0; j < ny; j += B)
      for (let i = 0; i < nx; i += B) {
        const c = f(b[0] + (i + 3.5) * h, b[1] + (j + 3.5) * h, b[2] + (k + 3.5) * h);
        const far = abs(c) > h * B * 0.9 * 1.55 + 0.012;
        for (let r = k; r < min(k + B, nz); r++)
          for (let q = j; q < min(j + B, ny); q++)
            for (let p = i; p < min(i + B, nx); p++)
              G[id(p, q, r)] = far ? c : f(b[0] + p * h, b[1] + q * h, b[2] + r * h);
      }
  const V = new Int32Array(nx * ny * nz).fill(-1),
    pos = [],
    idx = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let c = 0,
          x = 0,
          y = 0,
          z = 0,
          mk = 0;
        const g = [];
        for (let q = 0; q < 8; q++) {
          const v = G[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
          g.push(v);
          if (v < 0) mk |= 1 << q;
        }
        if (mk == 0 || mk == 255) continue;
        for (let q = 0; q < 8; q++)
          for (const e of [1, 2, 4])
            if (!(q & e)) {
              const r = q | e;
              if (g[q] < 0 != g[r] < 0) {
                const t = g[q] / (g[q] - g[r]);
                x += (q & 1) + (e == 1 ? t : 0);
                y += ((q >> 1) & 1) + (e == 2 ? t : 0);
                z += (q >> 2) + (e == 4 ? t : 0);
                c++;
              }
            }
        V[id(i, j, k)] = pos.length / 3;
        pos.push(b[0] + (i + x / c) * h, b[1] + (j + y / c) * h, b[2] + (k + z / c) * h);
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = G[id(i, j, k)] < 0;
        const Q = (a, b, c, d, fl) => {
          if (a < 0 || b < 0 || c < 0 || d < 0) return;
          fl ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
        };
        if (s != G[id(i + 1, j, k)] < 0)
          Q(V[id(i, j - 1, k - 1)], V[id(i, j, k - 1)], V[id(i, j, k)], V[id(i, j - 1, k)], s);
        if (s != G[id(i, j + 1, k)] < 0)
          Q(V[id(i - 1, j, k - 1)], V[id(i - 1, j, k)], V[id(i, j, k)], V[id(i, j, k - 1)], s);
        if (s != G[id(i, j, k + 1)] < 0)
          Q(V[id(i - 1, j - 1, k)], V[id(i, j - 1, k)], V[id(i, j, k)], V[id(i - 1, j, k)], s);
      }
  const n = pos.length / 3,
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 4),
    si = new Uint8Array(n * 4),
    sw = new Float32Array(n * 4),
    e = h * 0.55,
    all = (x, y, z) => {
      let d = 9;
      for (let q = 0; q < 3; q++)
        if (q == pi || (y > PART[q].b[1] - 0.1 && y < PART[q].b[4] + 0.1)) d = min(d, PART[q].f(x, y, z));
      return d;
    };
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2],
      a,
      B2,
      c,
      l;
    for (let it = 0; it < 2; it++) {
      a = f(x + e, y, z) - f(x - e, y, z);
      B2 = f(x, y + e, z) - f(x, y - e, z);
      c = f(x, y, z + e) - f(x, y, z - e);
      l = hypot(a, B2, c) || 1;
      a /= l;
      B2 /= l;
      c /= l;
      if (it == 0) {
        const g = l / (2 * e),
          dd = cl(f(x, y, z) / max(g, 0.4), -h * 0.5, h * 0.5);
        x -= a * dd;
        y -= B2 * dd;
        z -= c * dd;
      }
    }
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    nor.set([a, B2, c], i * 3);
    let ao = 0,
      wt = 1,
      ts = 0;
    for (const r of [0.008, 0.02, 0.045, 0.09]) {
      ao += wt * cl(all(x + a * r, y + B2 * r, z + c * r) / r, 0, 1);
      ts += wt;
      wt *= 0.8;
    }
    ao = ao / ts;
    f(x - a * 0.001, y - B2 * 0.001, z - c * 0.001, 1);
    const m = M,
      H0 = COL[m],
      sb =
        m == 8
          ? cl(
              sst(1.648, 1.628, y) * sst(-0.012, -0.04, z) +
                sst(0.03, 0.012, abs(x)) * g2(y - 1.634, 0.009) * (z < -0.07 ? 1 : 0),
              0,
              1,
            ) *
            (y > 1.555 ? 1 : 0) *
            (0.62 + 0.5 * n3(x * 300, y * 300, z * 300))
          : 0,
      H =
        sb > 0.01
          ? [0, 2, 4]
              .map((q) =>
                Math.round(parseInt(H0.substr(q, 2), 16) * (1 - sb) + parseInt('3a2a22'.substr(q, 2), 16) * sb)
                  .toString(16)
                  .padStart(2, '0'),
              )
              .join('')
          : H0,
      v = 1 + 0.18 * n3(x * 30, y * 18, z * 30) + (m == 0 ? 0.1 * n3(x * 6, y * 3, z * 6) : 0);
    const ed = 0.42 + 0.58 * sst(0.05, 0.85, ao);
    col.set([0, 2, 4].map((q) => lin(parseInt(H.substr(q, 2), 16)) * v * ed).concat(RO[m]), i * 4);
    const W = skin(pi, x, y, z)
        .filter((q) => q[1] > 0.003)
        .sort((p, q) => q[1] - p[1])
        .slice(0, 4),
      t = W.reduce((p, q) => p + q[1], 0);
    W.forEach((q, j) => {
      si[i * 4 + j] = q[0];
      sw[i * 4 + j] = q[1] / t;
    });
  }
  return { pos: new Float32Array(pos), nor, col, si, sw, idx: new Uint32Array(idx) };
};

// ---- make it light: fewer triangles, small numbers, meshopt compression
const KEEP = [46000, 11000, 26000, 7000, 7000]; // triangles kept: coat, legs, head, left hand, right hand
async function pack(parts) {
  const { MeshoptSimplifier: S } = await import('meshoptimizer/simplifier');
  const { MeshoptEncoder: E } = await import('meshoptimizer/encoder');
  await S.ready;
  await E.ready;
  const head = [],
    blobs = [];
  parts.forEach((p, part) => {
    const n = p.pos.length / 3,
      at = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      at.set(p.nor.subarray(i * 3, i * 3 + 3), i * 7);
      at.set(p.col.subarray(i * 4, i * 4 + 4), i * 7 + 3);
    }
    const [ix, err] = S.simplifyWithAttributes(
      p.idx,
      p.pos,
      3,
      at,
      7,
      [0.35, 0.35, 0.35, 1.2, 1.2, 1.2, 0.8],
      null,
      KEEP[part] * 3,
      1,
    );
    const [map, m] = E.reorderMesh(ix, true, false);
    const lo = [0, 1, 2].map((a) => {
      let v = 9;
      for (let i = a; i < p.pos.length; i += 3) v = min(v, p.pos[i]);
      return v;
    });
    const hi = [0, 1, 2].map((a) => {
      let v = -9;
      for (let i = a; i < p.pos.length; i += 3) v = max(v, p.pos[i]);
      return v;
    });
    const size = max(...hi.map((h, a) => h - lo[a])),
      buf = new Uint8Array(m * 24),
      dv = new DataView(buf.buffer);
    for (let i = 0; i < n; i++) {
      const j = map[i];
      if (j === 0xffffffff) continue;
      const o = j * 24;
      for (let a = 0; a < 3; a++) {
        dv.setUint16(o + a * 2, Math.round(((p.pos[i * 3 + a] - lo[a]) / size) * 65535), true);
        dv.setInt8(o + 8 + a, Math.round(cl(p.nor[i * 3 + a], -1, 1) * 127));
        buf[o + 12 + a] = Math.round(sqrt(cl(p.col[i * 4 + a], 0, 1)) * 255); // square root keeps dark colours smooth
      }
      buf[o + 11] = Math.round(p.col[i * 4 + 3] * 255);
      let left = 255;
      for (let a = 3; a >= 0; a--) {
        const w = a ? Math.round(p.sw[i * 4 + a] * 255) : left;
        left -= w;
        buf[o + 20 + a] = w;
        buf[o + 16 + a] = p.si[i * 4 + a];
      }
    }
    const vb = E.encodeVertexBuffer(buf, m, 24),
      ib = E.encodeIndexBuffer(new Uint8Array(ix.buffer, ix.byteOffset, ix.byteLength), ix.length, 4);
    head.push({ verts: m, indices: ix.length, lo, size, vb: vb.length, ib: ib.length });
    blobs.push(vb, ib);
    console.log('part', part, p.idx.length / 3, '->', ix.length / 3, 'triangles, error', err.toFixed(5));
  });
  let json = JSON.stringify(head);
  json = json.padEnd(Math.ceil(json.length / 4) * 4);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(json.length);
  return Buffer.concat([len, Buffer.from(json), ...blobs]);
}
if (isMainThread) {
  const out = fileURLToPath(new URL('../public/detective.bin', import.meta.url));
  const parts = await Promise.all(
    PART.map(
      (_, i) =>
        new Promise((r, j) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: i });
          w.on('message', r);
          w.on('error', j);
        }),
    ),
  );
  const file = await pack(parts);
  fs.writeFileSync(out, file);
  console.log('detective.bin', Math.round(file.length / 1024), 'KB');
} else parentPort.postMessage(mesh(workerData));
