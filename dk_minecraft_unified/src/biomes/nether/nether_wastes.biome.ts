import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';

function roof(ctx: StructureContext, x: number, z: number) {
  let y = 100;
  while (y < 126 && !ctx.getBlock(x, y, z)) y++;
  return y;
}

function outpost(ctx: StructureContext, x: number, y: number, z: number) {
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) {
      levelColumn(ctx, x + i, y, z + j, 'blackstone');
      const wall = Math.max(Math.abs(i), Math.abs(j)) === 5;
      if (!wall) continue;
      const corner = Math.abs(i) === 5 && Math.abs(j) === 5;
      const gate = (i === -5 && Math.abs(j) <= 1) || (j === 5 && Math.abs(i) <= 1);
      const height = corner ? 8 : 4 + Number((i + j) % 2 === 0);
      for (let h = gate ? 4 : 1; h <= height; h++) {
        const brick = ctx.rng() < 0.12 ? 'gilded_blackstone' : 'polished_blackstone_bricks';
        ctx.setBlock(x + i, y + h, z + j, corner && h > 5 ? 'crying_obsidian' : brick);
      }
      if (corner) ctx.setBlock(x + i, y + 9, z + j, 'soul_lantern');
    }
  ctx.fillBox(x - 1, y + 1, z - 1, x + 1, y + 1, z + 1, 'gilded_blackstone');
  ctx.setBlock(x, y + 2, z, 'gold_block');
  ctx.setBlock(x + 1, y + 2, z, 'chest');
  ctx.addMarker({ type: 'bastion', x, y: y + 1, z });
  ctx.addMarker({ type: 'mob_pack', x: x - 3, y: y + 1, z: z + 3, data: { mobType: 'piglin', count: 3 } });
}

export function fixedFeature(ctx: StructureContext): boolean {
  if (ctx.dimension !== 'nether' || ctx.chunkX !== 3 || ctx.chunkZ !== 1) return false;
  outpost(ctx, 52, 45, 18);
  return true;
}

const biome: BiomeDefinition = {
  id: 'nether_wastes',
  name: '네더 황무지',
  englishName: 'Nether Wastes',
  dimension: 'nether',
  description: '용암 폭포를 지나 흑암 보루의 황금 제단을 찾는다.',
  previewColor: '#a54b37',
  landmarkCoord: { x: 48, y: 46, z: 16 },
  climate: { temperature: -0.36, humidity: 0.12, continentalness: -0.38 },
  atmosphere: {
    skyColor: '#390f0b',
    fogColor: '#872517',
    fogNear: 8,
    fogFar: 86,
    ambientColor: '#ff8d59',
    ambientIntensity: 0.73,
    sunColor: '#ffbf73',
    sunIntensity: 0.28,
    particleStyle: 'embers',
    particleColor: '#ffa53e',
    ambientSound: 'nether_wastes'
  },
  surface: {
    topBlock: 'netherrack',
    subBlock: 'netherrack',
    stoneBlock: 'netherrack',
    underwaterBlock: 'magma_block',
    baseHeight: 36,
    heightAmplitude: 21,
    fluidBlock: 'lava',
    fluidLevel: 31,
    ceilingHeight: 112,
    caveDensity: 0.24,
    ores: [
      { blockKey: 'nether_gold_ore', minY: 6, maxY: 42, veinsPerChunk: 17, veinSize: 8 },
      { blockKey: 'nether_quartz_ore', minY: 7, maxY: 44, veinsPerChunk: 21, veinSize: 9 },
      { blockKey: 'ancient_debris', minY: 8, maxY: 28, veinsPerChunk: 6, veinSize: 4 }
    ]
  },
  computeHeight(x, z, noise) {
    return 36 + 21 * Math.tanh(2.4 * noise(x / 34, z / 34)) + 3 * noise(x / 7, z / 7);
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16,
      z = ctx.chunkZ * 16;
    for (let i = 0; i < 256; i++) {
      const tx = x + (i % 16),
        tz = z + Math.floor(i / 16),
        y = ctx.getSurfaceY(tx, tz);
      if (y >= 31 && y <= 34) ctx.setBlock(tx, y, tz, ctx.rng() < 0.55 ? 'soul_sand' : 'magma_block');
    }
    const gx = x + 3 + Math.floor(ctx.rng() * 10),
      gz = z + 3 + Math.floor(ctx.rng() * 10);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const depth = Math.floor(4 - Math.hypot(i, j) - ctx.rng() * 2);
        if (depth <= 0) continue;
        const top = roof(ctx, gx + i, gz + j);
        ctx.fillBox(gx + i, top - depth, gz + j, gx + i, top - 1, gz + j, 'glowstone');
      }
    if (ctx.rng() < 0.26) {
      const fx = x + 2,
        fz = z + 12;
      ctx.fillBox(fx, Math.max(31, ctx.getSurfaceY(fx, fz) + 1), fz, fx, roof(ctx, fx, fz), fz, 'lava');
    }
    const y = ctx.getSurfaceY(x + 8, z + 8);
    if (y >= 37 && ctx.rng() < 0.06) outpost(ctx, x + 8, y, z + 8);
  },
  spawns: [
    { mobType: 'magma_cube', weight: 8, minPack: 2, maxPack: 4, maxPerArea: 14, minDifficulty: 'easy' },
    { mobType: 'piglin', weight: 2, minPack: 1, maxPack: 2, maxPerArea: 6, minDifficulty: 'easy' }
  ]
};
export default biome;
