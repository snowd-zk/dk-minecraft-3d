import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';

function trainingGround(ctx: StructureContext) {
  for (let x = -2; x <= 15; x++) {
    for (let z = -2; z <= 14; z++) levelColumn(ctx, x, 53, z, 'grass');
  }
  // Open lookout with a ladder hatch and a gap in the rail facing the course.
  for (const x of [4, 10])
    for (const z of [3, 9]) {
      ctx.fillBox(x, 54, z, x, 65, z, 'red_brick');
      ctx.setBlock(x, 66, z, 'torch');
    }
  ctx.fillBox(4, 64, 3, 10, 64, 9, 'red_brick');
  ctx.fillBox(7, 54, 3, 7, 63, 3, 'red_brick');
  ctx.fillBox(7, 54, 4, 7, 64, 4, 'ladder');
  for (const side of [0, 6]) {
    ctx.fillBox(4 + side, 65, 4, 4 + side, 65, 8, 'oak_fence');
    ctx.fillBox(5, 65, 3 + side, 9, 65, 3 + side, 'oak_fence');
  }
  ctx.setBlock(7, 65, 9, 'air');
  // Two missing lintel blocks let the player finish the frame.
  ctx.fillBox(11, 54, 3, 14, 54, 3, 'obsidian');
  for (const x of [11, 14]) ctx.fillBox(x, 55, 3, x, 58, 3, 'obsidian');
  ctx.addMarker({ type: 'portal_ruin', x: 12, y: 55, z: 3 });
}

export function fixedFeature(ctx: StructureContext): boolean {
  if (ctx.dimension !== 'overworld' || ctx.chunkX !== 0 || ctx.chunkZ < 0 || ctx.chunkZ > 4) return false;
  if (ctx.chunkZ === 0) trainingGround(ctx);
  const index = ctx.chunkZ;
  const x = [7, 10, 7, 5, 8][index],
    y = 72 + index * 4,
    z = 14 + index * 16;
  for (let dx = -4; dx <= 4; dx++)
    for (let dy = -4; dy <= 4; dy++) {
      const radius = Math.hypot(dx, dy);
      if (radius < 4.5) ctx.setBlock(x + dx, y + dy, z, radius >= 3.5 ? 'gold_block' : 'air');
    }
  ctx.addMarker({ type: 'sky_ring', x, y, z, data: { index, radius: 3.5 } });
  return index === 0;
}

const biome: BiomeDefinition = {
  id: 'plains_sky',
  name: '하늘 초원',
  englishName: 'Sky Plains',
  dimension: 'overworld',
  description: '벽돌 전망대에서 출발해 황금 링 다섯 개를 통과한다.',
  previewColor: '#91c759',
  climate: { temperature: 0.12, humidity: 0.08, continentalness: -0.35, weight: 1.15 },
  atmosphere: {
    skyColor: '#73bdff',
    horizonColor: '#fff4cf',
    fogColor: '#cfebff',
    fogNear: 58,
    fogFar: 166,
    ambientColor: '#fff6da',
    ambientIntensity: 0.8,
    sunColor: '#fff3ce',
    sunIntensity: 1.18,
    ambientSound: 'overworld_day'
  },
  surface: {
    topBlock: 'grass',
    subBlock: 'dirt',
    stoneBlock: 'stone',
    underwaterBlock: 'sand',
    fluidBlock: 'water',
    fluidLevel: 42,
    baseHeight: 51,
    heightAmplitude: 4,
    caveDensity: 0.14,
    ores: [
      { blockKey: 'coal_ore', minY: 8, maxY: 46, veinsPerChunk: 10, veinSize: 7 },
      { blockKey: 'iron_ore', minY: 6, maxY: 38, veinsPerChunk: 7, veinSize: 5 },
      { blockKey: 'gold_ore', minY: 4, maxY: 24, veinsPerChunk: 3, veinSize: 4 }
    ]
  },
  computeHeight(x, z, noise) {
    const river = Math.abs(Math.sin((x - 42 + 15 * noise(z / 52, 8)) / 41));
    return Math.min(51 + 4 * noise(x / 42, z / 42), 38 + 44 * river);
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    for (let i = 0; i < 256; i++) {
      const x = ctx.chunkX * 16 + (i % 16),
        z = ctx.chunkZ * 16 + Math.floor(i / 16);
      const y = ctx.getSurfaceY(x, z);
      if (y < 42 || Math.hypot(x, z) < 4) continue;
      if (y <= 44) ctx.setBlock(x, y, z, 'sand');
      else if (ctx.rng() < 0.13) ctx.setBlock(x, y + 1, z, ctx.rng() < 0.17 ? 'poppy' : 'tall_grass');
    }
  },
  spawns: [
    ...['sheep', 'cow', 'pig', 'chicken'].map((mobType) => ({
      mobType,
      weight: 5,
      minPack: 2,
      maxPack: 4,
      maxPerArea: 12,
      timeOfDay: 'day' as const
    })),
    ...['zombie', 'skeleton', 'creeper'].map((mobType) => ({
      mobType,
      weight: 2,
      minPack: 1,
      maxPack: 2,
      maxPerArea: 5,
      timeOfDay: 'night' as const,
      minDifficulty: 'easy' as const
    }))
  ]
};
export default biome;
