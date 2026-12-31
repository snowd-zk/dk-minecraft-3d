import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';

function clearing(ctx: StructureContext, x: number, y: number, z: number) {
  for (let i = -4; i <= 4; i++)
    for (let j = -3; j <= 3; j++) {
      levelColumn(ctx, x + i, y, z + j, i < 0 ? 'oak_planks' : 'grass');
      if (i >= 0 && (i === 0 || i === 4 || Math.abs(j) === 3))
        ctx.setBlock(x + i, y + 1, z + j, i === 2 && j === 3 ? 'oak_fence_gate' : 'oak_fence');
    }
  for (const i of [-4, -1])
    for (const j of [-3, 3]) ctx.fillBox(x + i, y + 1, z + j, x + i, y + 3, z + j, 'oak_log');
  ctx.fillBox(x - 4, y + 4, z - 3, x - 1, y + 4, z + 3, 'birch_planks');
  ctx.setBlock(x - 3, y + 1, z - 2, 'crafting_table');
  ctx.setBlock(x - 2, y + 1, z - 2, 'chest');
  ctx.setBlock(x - 3, y + 1, z + 2, 'torch');
}

const biome: BiomeDefinition = {
  id: 'oak_birch_forest',
  name: '참나무와 자작나무 숲',
  englishName: 'Oak and Birch Forest',
  dimension: 'overworld',
  description: '숲속 작업대에서 통나무를 가공하고 울타리 안에 가축을 모은다.',
  previewColor: '#388452',
  climate: { temperature: -0.3, humidity: 0.68, continentalness: 0.08 },
  atmosphere: {
    skyColor: '#8cbfe6',
    fogColor: '#a9ceaf',
    fogNear: 22,
    fogFar: 96,
    ambientColor: '#e0ffce',
    ambientIntensity: 0.7,
    sunColor: '#ffeab4',
    sunIntensity: 0.96,
    particleStyle: 'fireflies',
    particleColor: '#fff49a',
    ambientSound: 'forest'
  },
  surface: {
    topBlock: 'grass',
    subBlock: 'dirt',
    stoneBlock: 'stone',
    baseHeight: 51,
    heightAmplitude: 6,
    frequency: 0.026,
    caveDensity: 0.16,
    underwaterBlock: 'sand',
    fluidBlock: 'water',
    fluidLevel: 42,
    ores: [
      { blockKey: 'coal_ore', minY: 8, maxY: 42, veinsPerChunk: 8, veinSize: 7 },
      { blockKey: 'iron_ore', minY: 5, maxY: 32, veinsPerChunk: 5, veinSize: 5 }
    ]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16,
      z = ctx.chunkZ * 16;
    const y = ctx.getSurfaceY(x + 8, z + 8);
    const camp = y > 43 && ctx.rng() < 0.23;
    if (camp) clearing(ctx, x + 8, y, z + 8);
    // One jittered trunk per 4×4 cell. Keep the animal pen open.
    for (let i = 0; i < 16; i++) {
      const tx = x + 4 * (i % 4) + 1 + Math.floor(ctx.rng() * 2);
      const tz = z + 4 * Math.floor(i / 4) + 1 + Math.floor(ctx.rng() * 2);
      if (camp && Math.abs(tx - x - 8) <= 6 && Math.abs(tz - z - 8) <= 5) continue;
      const floor = ctx.getSurfaceY(tx, tz);
      if (floor > 42 && ctx.rng() < 0.76)
        ctx.placeTree(tx, floor + 1, tz, ctx.rng() < 0.42 ? 'birch' : 'oak');
    }
    for (let i = 0; i < 36; i++) {
      const tx = x + Math.floor(ctx.rng() * 16),
        tz = z + Math.floor(ctx.rng() * 16);
      const floor = ctx.getSurfaceY(tx, tz);
      if (camp && Math.abs(tx - x - 8) <= 4 && Math.abs(tz - z - 8) <= 3) continue;
      if (floor > 42 && !ctx.getBlock(tx, floor + 1, tz))
        ctx.setBlock(tx, floor + 1, tz, ctx.rng() < 0.24 ? 'poppy' : 'tall_grass');
    }
  },
  spawns: [
    ...['sheep', 'pig', 'cow', 'chicken'].map((mobType) => ({
      mobType,
      weight: 8,
      minPack: 3,
      maxPack: 6,
      maxPerArea: 18,
      timeOfDay: 'day' as const
    })),
    ...['zombie', 'skeleton', 'creeper'].map((mobType) => ({
      mobType,
      weight: 2,
      minPack: 1,
      maxPack: 3,
      maxPerArea: 6,
      timeOfDay: 'night' as const,
      minDifficulty: 'easy' as const
    }))
  ]
};
export default biome;
