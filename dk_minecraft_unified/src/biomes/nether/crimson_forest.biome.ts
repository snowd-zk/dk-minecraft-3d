import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';

function fungus(ctx: StructureContext, x: number, y: number, z: number) {
  const crown = y + 9 + Math.floor(ctx.rng() * 6);
  ctx.fillBox(x, y + 1, z, x, crown, z, 'crimson_stem');
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      const r = Math.hypot(i, j);
      if (r > 3.3) continue;
      const h = crown - Number(r > 2.5);
      ctx.fillBox(x + i, h, z + j, x + i, crown + Number(r < 2.5), z + j, 'nether_wart_block');
      if (r === 2 || ctx.rng() < 0.08) ctx.setBlock(x + i, h, z + j, 'shroomlight');
      if (r >= 3 && (i === 0 || ctx.rng() < 0.34))
        ctx.fillBox(x + i, h - 2 - Math.floor(ctx.rng() * 5), z + j, x + i, h - 1, z + j, 'weeping_vines');
    }
}

// Keep the landing pads clear even when the seed selects a different climate.
export function fixedFeature(ctx: StructureContext): boolean {
  if (ctx.dimension !== 'nether' || ctx.chunkZ !== 0) return false;
  if (ctx.chunkX === 0) {
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) levelColumn(ctx, x, 43, z, 'crimson_nylium');
    return true;
  }
  if (ctx.chunkX !== -2) return false;
  for (let x = -32; x <= -17; x++)
    for (let z = -3; z <= 15; z++) {
      levelColumn(ctx, x, 45, z, 'crimson_nylium');
      if (z > 2 && ctx.rng() < 0.12) ctx.setBlock(x, 46, z, 'crimson_fungus');
    }
  fungus(ctx, -29, 45, 5);
  fungus(ctx, -21, 45, 10);
  ctx.fillBox(-30, 45, 11, -28, 45, 13, 'lava');
  return true;
}

const biome: BiomeDefinition = {
  id: 'crimson_forest',
  name: '진홍빛 숲',
  englishName: 'Crimson Forest',
  dimension: 'nether',
  description: '늘어진 덩굴 아래에서 버섯불을 찾고 피글린과 만난다.',
  previewColor: '#b7284b',
  landmarkCoord: { x: -24, y: 46, z: 0 },
  climate: { temperature: 0.25, humidity: 0.64, continentalness: -0.24 },
  atmosphere: {
    skyColor: '#450f23',
    fogColor: '#8e1c37',
    fogNear: 5,
    fogFar: 74,
    ambientColor: '#ff7593',
    ambientIntensity: 0.76,
    sunColor: '#ff8965',
    sunIntensity: 0.27,
    particleStyle: 'spores_crimson',
    particleColor: '#ff7796',
    ambientSound: 'crimson_forest'
  },
  surface: {
    topBlock: 'crimson_nylium',
    subBlock: 'netherrack',
    stoneBlock: 'netherrack',
    baseHeight: 43,
    heightAmplitude: 10,
    frequency: 0.024,
    ceilingHeight: 112,
    fluidBlock: 'lava',
    fluidLevel: 31,
    caveDensity: 0.19,
    ores: [
      { blockKey: 'nether_gold_ore', minY: 7, maxY: 40, veinsPerChunk: 9, veinSize: 6 },
      { blockKey: 'nether_quartz_ore', minY: 5, maxY: 40, veinsPerChunk: 12, veinSize: 7 },
      { blockKey: 'ancient_debris', minY: 8, maxY: 28, veinsPerChunk: 3, veinSize: 3 }
    ]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16,
      z = ctx.chunkZ * 16;
    for (let i = 0; i < 256; i++) {
      const tx = x + (i % 16),
        tz = z + Math.floor(i / 16),
        y = ctx.getSurfaceY(tx, tz);
      if (y <= 31) continue;
      if (ctx.noise2D(tx / 9, tz / 9) < -0.68) ctx.setBlock(tx, y, tz, 'lava');
      else if (ctx.rng() < 0.1) ctx.setBlock(tx, y + 1, tz, 'crimson_fungus');
    }
    for (const dx of [4, 11])
      for (const dz of [4, 11]) {
        const y = ctx.getSurfaceY(x + dx, z + dz);
        if (ctx.getBlock(x + dx, y, z + dz) === ctx.resolveBlockId('crimson_nylium') && ctx.rng() < 0.78)
          fungus(ctx, x + dx, y, z + dz);
      }
  },
  spawns: [
    { mobType: 'piglin', weight: 9, minPack: 2, maxPack: 4, maxPerArea: 16, minDifficulty: 'easy' },
    { mobType: 'magma_cube', weight: 1, minPack: 1, maxPack: 2, maxPerArea: 4, minDifficulty: 'easy' }
  ]
};
export default biome;
