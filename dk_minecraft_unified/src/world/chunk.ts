import type * as THREE from 'three';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H, type WorldMarker } from '../core/contracts';
const length = S * S * H;
export class Chunk {
  readonly blocks = new Uint16Array(length);
  readonly meta = new Uint8Array(length);
  readonly skyLight = new Uint8Array(length);
  readonly blockLight = new Uint8Array(length);
  dirty = true;
  lightDirty = true;
  opaqueMesh: THREE.Mesh | null = null;
  translucentMesh: THREE.Mesh | null = null;
  markers: WorldMarker[] = [];
  constructor(
    readonly cx: number,
    readonly cz: number
  ) {}
  static index(x: number, y: number, z: number) {
    return (y * S + z) * S + x;
  }
  index(x: number, y: number, z: number) {
    return Chunk.index(x, y, z);
  }
  private inside(x: number, y: number, z: number) {
    return x >= 0 && x < S && z >= 0 && z < S && y >= 0 && y < H;
  }
  getBlock(x: number, y: number, z: number) {
    if (!this.inside(x, y, z)) return 0;
    return this.blocks[this.index(x, y, z)] ?? 0;
  }
  setBlock(x: number, y: number, z: number, id: number, meta = 0) {
    if (!this.inside(x, y, z)) return;
    const i = this.index(x, y, z);
    this.blocks[i] = id;
    this.meta[i] = meta;
    this.dirty = this.lightDirty = true;
  }
  dispose() {
    for (const m of [this.opaqueMesh, this.translucentMesh])
      if (m) {
        m.removeFromParent();
        m.geometry.dispose();
      }
    this.opaqueMesh = this.translucentMesh = null;
  }
}
