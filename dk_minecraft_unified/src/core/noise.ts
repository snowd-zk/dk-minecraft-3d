export function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2i(x: number, z: number, seed: number): number {
  let n = (Math.imul(x, 0x1f123bb5) + Math.imul(z, 0x5f356495) + Math.imul(seed, 0x9e3779b1)) | 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
export function hash3i(x: number, y: number, z: number, seed: number): number {
  return hash2i(x, z, seed + Math.imul(y, 0x27d4eb2d));
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function plane(i: number, k: number, u: number, v: number, seed: number) {
  return (
    mix(
      mix(hash2i(i, k, seed), hash2i(i + 1, k, seed), u),
      mix(hash2i(i, k + 1, seed), hash2i(i + 1, k + 1, seed), u),
      v
    ) /
      2147483648 -
    1
  );
}
export class ValueNoise2D {
  constructor(readonly seed: number) {}
  noise(x: number, z: number) {
    const i = Math.floor(x),
      k = Math.floor(z);
    return plane(i, k, fade(x - i), fade(z - k), this.seed);
  }
  sample(x: number, z: number) {
    return this.noise(x, z);
  }
  fbm(x: number, z: number, octaves = 4, lacunarity = 2, gain = 0.5) {
    let total = 0,
      norm = 0,
      a = 1;
    for (let i = 0; i < octaves; i++) {
      total += this.noise(x, z) * a;
      norm += a;
      x *= lacunarity;
      z *= lacunarity;
      a *= gain;
    }
    return norm ? total / norm : 0;
  }
}
export class ValueNoise3D {
  constructor(readonly seed: number) {}
  noise(x: number, y: number, z: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      u = fade(x - i),
      v = fade(z - k);
    return mix(
      plane(i, k, u, v, this.seed + Math.imul(j, 0x27d4eb2d)),
      plane(i, k, u, v, this.seed + Math.imul(j + 1, 0x27d4eb2d)),
      fade(y - j)
    );
  }
  sample(x: number, y: number, z: number) {
    return this.noise(x, y, z);
  }
  fbm3(x: number, y: number, z: number, octaves = 3) {
    let total = 0,
      norm = 0,
      a = 1;
    for (let i = 0; i < octaves; i++) {
      total += this.noise(x, y, z) * a;
      norm += a;
      x *= 2;
      y *= 2;
      z *= 2;
      a *= 0.5;
    }
    return norm ? total / norm : 0;
  }
}
