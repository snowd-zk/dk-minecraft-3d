import type { WorldAccess, Vec3, RaycastHit } from '../core/contracts';
import type { BlockRegistry } from '../core/registries';
import { shapeBoxes } from '../world/chunkMesher';

// Carpet supports feet in the physics registry, but shouldn't stop a camera.
export function blocksCamera(blocks: BlockRegistry, id: number) {
  return blocks.isSolid(id) && blocks.get(id).shape !== 'carpet';
}

export function raycastVoxel(
  world: WorldAccess,
  blocks: BlockRegistry,
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  options?: { solidOnly?: boolean }
): RaycastHit {
  const miss: RaycastHit = {
    hit: false,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    blockId: 0,
    distance: maxDist
  };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (!len || !Number.isFinite(len + maxDist + origin.x + origin.y + origin.z) || maxDist < 0) return miss;
  const o = [origin.x, origin.y, origin.z],
    d = [dir.x / len, dir.y / len, dir.z / len];
  const cell = o.map(Math.floor),
    step = d.map(Math.sign),
    delta = d.map((a) => Math.abs(1 / a));
  const next = d.map((a, i) => (a ? (cell[i] + Number(a > 0) - o[i]) / a : Infinity));
  let travel = 0;
  while (travel <= maxDist) {
    const [x, y, z] = cell,
      id = world.getBlock(x, y, z);
    if (id && !blocks.isLiquid(id) && (!options?.solidOnly || blocksCamera(blocks, id))) {
      let hit: RaycastHit | undefined;
      for (const box of shapeBoxes(blocks.get(id), world.getMeta(x, y, z), world, x, y, z, blocks)) {
        let near = -Infinity,
          far = Infinity,
          axis = -1;
        for (let i = 0; i < 3; i++) {
          const lo = cell[i] + box[i] - o[i],
            hi = cell[i] + box[i + 3] - o[i];
          if (!d[i]) {
            if (lo > 0 || hi < 0) {
              far = -Infinity;
              break;
            }
            continue;
          }
          const a = lo / d[i],
            b = hi / d[i];
          if (Math.min(a, b) > near) {
            near = Math.min(a, b);
            axis = i;
          }
          far = Math.min(far, Math.max(a, b));
        }
        if (far <= 0 || near > far || near > maxDist || near >= (hit?.distance ?? Infinity)) continue;
        const normal = [0, 0, 0];
        if (near >= 0) normal[axis] = -step[axis];
        hit = {
          hit: true,
          x,
          y,
          z,
          nx: normal[0],
          ny: normal[1],
          nz: normal[2],
          blockId: id,
          distance: Math.max(0, near)
        };
      }
      if (hit) return hit;
    }
    travel = Math.min(...next);
    for (let i = 0; i < 3; i++)
      if (next[i] === travel) {
        cell[i] += step[i];
        next[i] += delta[i];
      }
  }
  return miss;
}
