import {
  CORE_BLOCKS as B,
  type BiomeDefinition,
  type EventBus,
  type GameMode,
  type StructureContext,
  type Vec3,
  type WorldAccess
} from '../../core/contracts';

// The game owns the event bus. Unsubscribe when the active world is disposed.
export function registerChorusHarvest(bus: EventBus, world: WorldAccess, mode: () => GameMode) {
  const directions = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1]
  ];
  const neighbors = ({ x, y, z }: Vec3) => directions.map(([a, b, c]) => ({ x: x + a, y: y + b, z: z + c }));
  const chorus = (id: number) => id === B.CHORUS_PLANT || id === B.CHORUS_FLOWER;
  return bus.on('block:broken', (event) => {
    if (!event.byPlayer || event.dimension !== 'end' || world.dimension !== 'end' || !chorus(event.blockId))
      return;
    const seen = new Set<string>();
    for (const start of neighbors(event)) {
      const queue = [start],
        part: Vec3[] = [];
      let rooted = false;
      for (let i = 0; i < queue.length; i++) {
        const p = queue[i],
          { x, y, z } = p;
        const key = [x, y, z].join(',');
        if (seen.has(key) || !chorus(world.getBlock(x, y, z))) continue;
        seen.add(key);
        part.push(p);
        if (world.getBlock(x, y - 1, z) === B.END_STONE) rooted = true;
        queue.push(...neighbors(p));
      }
      if (rooted) continue;
      for (const { x, y, z } of part) {
        const id = world.getBlock(x, y, z);
        world.setBlock(x, y, z, B.AIR);
        if (mode() === 'survival')
          bus.emit('item:spawn_drop', {
            x: x + 0.5,
            y: y + 0.5,
            z: z + 0.5,
            dimension: 'end',
            count: 1,
            itemId: id === B.CHORUS_PLANT ? 'chorus_fruit' : 'chorus_flower'
          });
      }
    }
  });
}

function city(ctx: StructureContext, x: number, y: number, z: number) {
  ctx.fillBox(x - 4, y - 1, z - 4, x + 4, y - 1, z + 4, 'end_stone_brick');
  for (let floor = 0; floor < 3; floor++) {
    const base = y + 6 * floor,
      r = floor === 1 ? 4 : 3;
    ctx.fillBox(x - r - 1, base, z - r - 1, x + r + 1, base, z + r + 1, 'purpur_block');
    for (const side of [-r, r]) {
      for (const t of [-r, r])
        ctx.fillBox(x + side, base + 1, z + t, x + side, base + 5, z + t, 'purpur_pillar');
      ctx.fillBox(x - r + 1, base + 1, z + side, x + r - 1, base + 5, z + side, 'magenta_glass');
      ctx.fillBox(x + side, base + 1, z - r + 1, x + side, base + 5, z + r - 1, 'magenta_glass');
      ctx.setBlock(x + side, base + 1, z + r + 1, 'end_rod');
    }
    ctx.fillBox(x - 1, base + 1, z - r, x + 1, base + 3, z - r, 'air');
  }
  ctx.fillBox(x - 2, y + 1, z + 1, x - 2, y + 17, z + 1, 'ladder');
  for (let i = 0; i < 4; i++) {
    const r = 4 - i;
    ctx.fillBox(x - r, y + 18 + i, z - r, x + r, y + 18 + i, z + r, 'purpur_block');
  }
  ctx.fillBox(x, y + 22, z, x, y + 24, z, 'end_rod');
  ctx.setBlock(x, y + 13, z, 'gold_block');
  ctx.setBlock(x, y + 14, z, 'chest');
}

function ship(ctx: StructureContext, x: number, y: number, z: number) {
  for (let i = -7; i <= 7; i++) {
    const beam = Math.min(3, 7 - Math.abs(i));
    ctx.fillBox(x + i, y - 2, z, x + i, y, z, 'purpur_pillar');
    ctx.fillBox(
      x + i,
      y - 1,
      z - Math.max(0, beam - 1),
      x + i,
      y - 1,
      z + Math.max(0, beam - 1),
      'purpur_block'
    );
    ctx.fillBox(x + i, y, z - beam, x + i, y, z + beam, 'end_stone_brick');
    for (const s of [-1, 1]) ctx.setBlock(x + i, y + 1, z + s * beam, 'purpur_block');
  }
  ctx.fillBox(x, y + 1, z, x, y + 10, z, 'purpur_pillar');
  ctx.fillBox(x, y + 4, z - 3, x, y + 8, z + 3, 'magenta_glass');
  ctx.setBlock(x, y + 11, z, 'end_rod');
  ctx.setBlock(x - 4, y + 1, z, 'chest');
  ctx.setBlock(x - 5, y + 1, z, 'gold_block');
  ctx.setBlock(x + 7, y + 2, z, 'end_rod');
}

const biome: BiomeDefinition = {
  id: 'end_outer_islands',
  name: '엔드 외곽 제도',
  englishName: 'Outer End Islands',
  dimension: 'end',
  description: '후렴초 숲 너머의 엔드 시티와 공중 함선을 탐험한다.',
  previewColor: '#ae81bc',
  landmarkCoord: { x: 224, y: 68, z: 0 },
  climate: { temperature: -0.24, humidity: -0.62, continentalness: 0.35 },
  atmosphere: {
    skyColor: '#171122',
    fogColor: '#493656',
    fogNear: 44,
    fogFar: 148,
    ambientColor: '#e9ceff',
    ambientIntensity: 0.86,
    sunColor: '#ffedcc',
    sunIntensity: 0.54,
    particleStyle: 'end_dust',
    particleColor: '#f7cdff',
    ambientSound: 'end_void'
  },
  surface: {
    topBlock: 'end_stone',
    subBlock: 'end_stone',
    stoneBlock: 'end_stone',
    baseHeight: 67,
    heightAmplitude: 7,
    caveDensity: 0
  },
  computeHeight(x, z, noise) {
    if (Math.hypot(x, z) <= 160) return null;
    const r = Math.hypot(x - 224, z);
    if (r <= 17) return 67;
    if (r <= 30) return 67 - (r - 17) * 0.52 + noise(x / 8, z / 8);
    if (r <= 44) return null;
    const field = noise(x / 38, z / 38) + 0.23 * noise(x / 11, z / 11);
    return field < 0.13 ? null : 60 + 9 * field + 4 * noise(x / 21, z / 21);
  },
  populateChunk(ctx) {
    if (ctx.chunkX === 14 && ctx.chunkZ === 0) {
      city(ctx, 232, 67, 8);
      ship(ctx, 246, 84, 8);
    }
    // Keep neighboring crowns apart so each tree can be harvested independently.
    for (let i = 0; i < 16; i++) {
      if (ctx.rng() < 0.3) continue;
      const x = ctx.chunkX * 16 + 2 + (i % 4) * 4;
      const z = ctx.chunkZ * 16 + 1 + 4 * Math.floor(i / 4) + Math.floor(ctx.rng() * 2);
      if (Math.hypot(x - 224, z) < 5 || (Math.abs(x - 232) <= 6 && Math.abs(z - 8) <= 6)) continue;
      const y = ctx.getSurfaceY(x, z);
      if (y < 0 || ctx.getBlock(x, y + 1, z)) continue;
      const top = y + 3 + Math.floor(ctx.rng() * 5);
      ctx.fillBox(x, y + 1, z, x, top, z, 'chorus_plant');
      ctx.setBlock(x, top + 1, z, 'chorus_flower');
      for (const dx of [-1, 1]) {
        ctx.fillBox(x + dx, top - 1, z, x + dx, top, z, 'chorus_plant');
        ctx.setBlock(x + dx, top + 1, z, 'chorus_flower');
      }
    }
  },
  spawns: [{ mobType: 'enderman', weight: 9, minPack: 1, maxPack: 3, maxPerArea: 14, minDifficulty: 'easy' }]
};
export default biome;
