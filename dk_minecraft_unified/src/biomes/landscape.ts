import type { DimensionId, StructureContext, Vec3 } from '../core/contracts';
import { CHUNK_SIZE, SEA_LEVEL } from '../core/contracts';
import { levelColumn } from './dimensions';

type Builder = (ctx: StructureContext, x: number, y: number, z: number) => void;

// getSurfaceY sees only raw terrain. Keep the finished floor for trees on graded slopes.
export type Floor = (x: number, z: number) => number;

export function terrace(
  ctx: StructureContext, x: number, y: number, z: number, surface: string, floor?: Floor
) {
  if (floor) {
    // A lake may cut back into a slope just raised by clearing().
    const previous = floor(x, z);
    if (previous > y) ctx.fillBox(x, y + 1, z, x, previous, z, 'air');
    ctx.fillBox(x, Math.min(previous, y), z, x, y, z, surface);
  } else levelColumn(ctx, x, y, z, surface);
  if (ctx.dimension === 'overworld' && y < SEA_LEVEL)
    ctx.fillBox(x, y + 1, z, x, SEA_LEVEL, z, 'air');
}

export function site(ctx: StructureContext, x: number, y: number, z: number, surface: string, build: Builder) {
  for (let i = x - 7; i <= x + 7; i++)
    for (let j = z - 7; j <= z + 7; j++) terrace(ctx, i, y, j, surface);
  build(ctx, x, y, z);
}

// Grade the eight surrounding chunks back to the local terrain at the outer edge.
export function clearing(
  ctx: StructureContext, dimension: DimensionId, landing: Vec3, surface: string, build: Builder,
  surround: (ctx: StructureContext, x: number, z: number, floor: Floor) => void
) {
  if (ctx.dimension !== dimension) return false;
  const cx = ctx.chunkX * CHUNK_SIZE + 8, cz = ctx.chunkZ * CHUNK_SIZE + 8;
  const centerX = Math.floor(landing.x / CHUNK_SIZE) * CHUNK_SIZE + 8;
  const centerZ = Math.floor(landing.z / CHUNK_SIZE) * CHUNK_SIZE + 8;
  const dx = cx - centerX, dz = cz - centerZ;
  if (Math.max(Math.abs(dx), Math.abs(dz)) > CHUNK_SIZE) return false;
  const y = landing.y - 1;
  const floor: Floor = (x, z) => {
    const distance = Math.max(Math.abs(x - centerX), Math.abs(z - centerZ));
    const blend = Math.max(0, (distance - 11) / 13);
    return Math.round(y + (ctx.getSurfaceY(x, z) - y) * blend);
  };
  for (let x = cx - 8; x < cx + 8; x++)
    for (let z = cz - 8; z < cz + 8; z++) terrace(ctx, x, floor(x, z), z, surface);
  if (!dx && !dz) build(ctx, cx, y, cz);
  else surround(ctx, cx, cz, floor);
  return true;
}
