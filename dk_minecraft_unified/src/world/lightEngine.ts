import { CHUNK_SIZE as S, CHUNK_HEIGHT as H } from '../core/contracts';
import type { BlockRegistry } from '../core/registries';
import type { ChunkManager } from './chunkManager';
import { Chunk } from './chunk';

// A light level of 15 reaches at most 14 cells. A one-chunk halo makes
// boundary lighting independent of build order, even when a torch is removed.
const W = S * 3,
  row = W * W;
const offsets = [1, -1, W, -W, row, -row];
export class LightEngine {
  private light = new Uint8Array(row * H);
  private neighbors = new Array<Chunk | undefined>(9);
  private sources = new WeakMap<Chunk, number[]>();
  invalidate(chunk: Chunk) {
    this.sources.delete(chunk);
  }
  computeChunkLighting(chunk: Chunk, manager: ChunkManager, blocks: BlockRegistry, hasSkyLight: boolean) {
    const light = this.light,
      queue: number[] = [];
    light.fill(0);
    chunk.skyLight.fill(0);
    if (hasSkyLight)
      for (let col = 0; col < S * S; col++) {
        let sky = 15;
        for (let i = (H - 1) * S * S + col; i >= 0; i -= S * S) {
          const id = chunk.blocks[i];
          if (id) {
            const b = blocks.get(id);
            if (b.opaque) break;
            if (b.liquid || b.material === 'leaves') sky = Math.max(0, sky - 1);
          }
          chunk.skyLight[i] = sky;
        }
      }
    this.invalidate(chunk);
    for (let n = 0; n < 9; n++) {
      const dx = n % 3,
        dz = Math.floor(n / 3);
      const c = (this.neighbors[n] =
        n === 4 ? chunk : manager.getChunk(chunk.cx + dx - 1, chunk.cz + dz - 1));
      if (!c) continue;
      let sources = this.sources.get(c);
      if (!sources) {
        sources = [];
        for (let i = 0; i < c.blocks.length; i++)
          if (c.blocks[i] && blocks.get(c.blocks[i]).lightEmission > 0) sources.push(i);
        this.sources.set(c, sources);
      }
      for (const i of sources) {
        const p = (i >> 8) * row + (((i >> 4) & 15) + dz * S) * W + (i & 15) + dx * S;
        light[p] = Math.min(15, blocks.get(c.blocks[i]).lightEmission);
        queue.push(p);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q],
        level = light[i] - 1;
      if (level < 1) continue;
      for (const offset of offsets) {
        const p = i + offset;
        if (p < 0 || p >= light.length || light[p] >= level) continue;
        const x = p % W,
          z = Math.floor(p / W) % W;
        if (
          (offset === 1 && !x) ||
          (offset === -1 && x === W - 1) ||
          (offset === W && !z) ||
          (offset === -W && z === W - 1)
        )
          continue;
        const c = this.neighbors[(x >> 4) + (z >> 4) * 3];
        if (!c || blocks.isOpaque(c.blocks[Chunk.index(x & 15, Math.floor(p / row), z & 15)])) continue;
        light[p] = level;
        queue.push(p);
      }
    }
    for (let y = 0; y < H; y++)
      for (let z = 0; z < S; z++) {
        const start = y * row + (z + S) * W + S;
        chunk.blockLight.set(light.subarray(start, start + S), Chunk.index(0, y, z));
      }
    chunk.lightDirty = false;
    chunk.dirty = true;
  }
}
