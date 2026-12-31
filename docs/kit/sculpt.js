// SCULPT: any smooth solid from a distance function. sdf(x,y,z) < 0 is inside, in metres.
import * as THREE from 'three';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, len = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
export const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); }, smax = (a, b, k) => -smin(-a, -b, k);   // soft join, soft cut: smax(body, -tool, k)
export const rbox = (x, y, z, a, b, c, r) => { const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r; return len(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; };   // half sizes a b c, corner radius r
export const caps = (x, y, z, A, B, ra, rb) => { const X = B[0] - A[0], Y = B[1] - A[1], Z = B[2] - A[2], p = x - A[0], q = y - A[1], s = z - A[2], h = clamp((p * X + q * Y + s * Z) / (X * X + Y * Y + Z * Z)); return len(p - X * h, q - Y * h, s - Z * h) - mix(ra, rb, h); };   // limb from A to B
export const ell = (x, y, z, a, b, c) => { const k = len(x / a, y / b, z / c), g = len(x / a / a, y / b / b, z / c / c); return g < 1e-9 ? -Math.min(a, b, c) : k * (k - 1) / g; };
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440670441) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const N = 32, M = N - 1, TABLE = new Float32Array(N * N * N); for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) TABLE[x + N * (y + N * z)] = h3(x, y, z);   // repeats every 32 steps, about ten times faster than hashing
export function noise(x, y, z) {   // 0..1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const a = i & M, b = i + 1 & M, c = (j & M) * N, d = (j + 1 & M) * N, e = (k & M) * N * N, f = (k + 1 & M) * N * N, T = TABLE;
  const p = T[a + c + e], q = T[a + d + e], r = T[a + c + f], s = T[a + d + f], P = p + (T[b + c + e] - p) * u, Q = q + (T[b + d + e] - q) * u, R = r + (T[b + c + f] - r) * u, S = s + (T[b + d + f] - s) * u, l = P + (Q - P) * v;
  return l + (R + (S - R) * v - l) * w;
}
export function sculpt(sdf, lo, hi, cell) {          // cell = detail in metres: 0.015 person, 0.025 car, 0.1 rock. Closed surface, normals from the shape itself
  const n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cell) + 1), [X, Y, Z] = n, V = new Float32Array(X * Y * Z), at = (i, j, k) => i + X * (j + Y * k);
  const B = 6, R = B * cell * 1.5;                    // blocks far from the surface are skipped, that makes it about ten times faster
  for (let K = 0; K < Z; K += B) for (let Q = 0; Q < Y; Q += B) for (let U = 0; U < X; U += B) {
    const m = sdf(lo[0] + (U + B / 2) * cell, lo[1] + (Q + B / 2) * cell, lo[2] + (K + B / 2) * cell), far = Math.abs(m) > R;
    for (let k = K; k < Math.min(K + B, Z); k++) for (let j = Q; j < Math.min(Q + B, Y); j++) for (let i = U; i < Math.min(U + B, X); i++) V[at(i, j, k)] = far ? m : sdf(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  const id = new Int32Array(X * Y * Z).fill(-1), P = [], I = [];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const o = at(i, j, k), q0 = V[o] < 0; if (q0 === V[o + 1] < 0 && q0 === V[o + X] < 0 && q0 === V[o + X + 1] < 0 && q0 === V[o + X * Y] < 0 && q0 === V[o + X * Y + 1] < 0 && q0 === V[o + X * Y + X] < 0 && q0 === V[o + X * Y + X + 1] < 0) continue;
    let c = 0, x = 0, y = 0, z = 0; const v = (a, b, d) => V[at(i + a, j + b, k + d)];
    for (const [a, b] of EDGES) { const p = v(...a), q = v(...b); if (p < 0 !== q < 0) { const t = p / (p - q); x += mix(a[0], b[0], t); y += mix(a[1], b[1], t); z += mix(a[2], b[2], t); c++; } }
    if (c) { id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell); }
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const s = V[at(i, j, k)] < 0;
    if (s !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
    if (s !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
    if (s !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
  }
  const No = new Float32Array(P.length), e = cell * .35;
  for (let q = 0; q < P.length; q += 3) for (let r = 0; r < 2; r++) {      // one step onto the true surface, then the normal. Four samples in the corners of a tetrahedron give the slope
    const x = P[q], y = P[q + 1], z = P[q + 2], s1 = sdf(x + e, y - e, z - e), s2 = sdf(x - e, y - e, z + e), s3 = sdf(x - e, y + e, z - e), s4 = sdf(x + e, y + e, z + e); let a = s1 - s2 - s3 + s4, b = -s1 - s2 + s3 + s4, c = -s1 + s2 - s3 + s4; const l = len(a, b, c) || 1; a /= l; b /= l; c /= l;
    if (!r) { const d = clamp((s1 + s2 + s3 + s4) / 4, -cell * .5, cell * .5); P[q] -= a * d; P[q + 1] -= b * d; P[q + 2] -= c * d; } else No.set([a, b, c], q);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(No, 3)); g.setIndex(I); return g;
}
const EDGES = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) EDGES.push([[a & 1, a >> 1 & 1, a >> 2], [(a | b) & 1, (a | b) >> 1 & 1, (a | b) >> 2]]);
