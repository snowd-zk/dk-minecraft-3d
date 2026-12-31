import { CHUNK_HEIGHT, type Vec3, type WorldAccess } from '../core/contracts';
import type { BlockRegistry } from '../core/registries';

export const isNightMonster = (type: string) =>
  type === 'zombie' || type === 'skeleton' || type === 'creeper';

export function isExposedToSky(world: WorldAccess, blocks: BlockRegistry, pos: Vec3) {
  const x = Math.floor(pos.x),
    z = Math.floor(pos.z);
  for (let y = Math.floor(pos.y + 1.8); y < CHUNK_HEIGHT; y++) {
    const id = world.getBlock(x, y, z);
    if (!id) continue;
    const b = blocks.get(id);
    if (b.opaque || (b.solid && b.material === 'leaves')) return false;
  }
  return true;
}

export function canSpawnNightMonster(world: WorldAccess, blocks: BlockRegistry, p: Vec3, night: boolean) {
  if (world.dimension !== 'overworld') return false;
  const x = Math.floor(p.x),
    y = Math.floor(p.y),
    z = Math.floor(p.z);
  if (y < 1 || y + 1 >= CHUNK_HEIGHT || world.getBlock(x, y, z) || world.getBlock(x, y + 1, z)) return false;
  const ground = blocks.get(world.getBlock(x, y - 1, z));
  if (!ground.solid || ground.contactDamage || ground.material === 'leaves') return false;
  const light = world.getLight(x, y, z);
  return light.block <= 7 && (night || (light.sky <= 7 && !isExposedToSky(world, blocks, p)));
}
