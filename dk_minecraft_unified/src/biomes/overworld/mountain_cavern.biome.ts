import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed } from '../dimensions';

function mineshaft(ctx: StructureContext, x: number, y: number, z: number) {
  // Walk down one block at a time to meet the 3D cave network.
  for (let step = 0; step < 14; step++) {
    const floor = y - step,
      row = z - step;
    for (let dx = -2; dx <= 2; dx++) {
      const roof = step <= 3 ? Math.max(floor + 4, ctx.getSurfaceY(x + dx, row)) : floor + 4;
      ctx.fillBox(x + dx, floor + 1, row, x + dx, roof, row, 'air');
      ctx.setBlock(x + dx, floor, row, 'cobblestone');
    }
    if (step % 5 === 0) {
      for (const dx of [-2, 2]) {
        ctx.fillBox(x + dx, floor + 1, row, x + dx, floor + 3, row, 'oak_log');
        ctx.setBlock(x + dx / 2, floor + 1, row, 'torch');
      }
      ctx.fillBox(x - 2, floor + 4, row, x + 2, floor + 4, row, 'oak_log');
    }
  }
  ctx.fillBox(x - 4, y - 13, z - 19, x + 4, y - 8, z - 14, 'air');
  ctx.setBlock(x - 3, y - 13, z - 16, 'torch');
  ctx.fillBox(x - 4, y - 14, z - 19, x + 4, y - 14, z - 14, 'stone');
  ctx.fillBox(x - 2, y - 13, z - 20, x + 2, y - 11, z - 20, 'iron_ore');
}

const biome: BiomeDefinition = {
  id: 'mountain_cavern',
  name: '산악 동굴',
  englishName: 'Mountain Cavern',
  dimension: 'overworld',
  description: '호숫가에서 점토를 모으고 횃불을 따라 광산에 들어간다.',
  previewColor: '#898b88',
  climate: { temperature: -0.46, humidity: -0.28, continentalness: 0.7 },
  atmosphere: {
    skyColor: '#92b6dd',
    fogColor: '#bbc9d9',
    fogNear: 38,
    fogFar: 145,
    ambientColor: '#d6e3fa',
    ambientIntensity: 0.58,
    sunColor: '#fff4de',
    sunIntensity: 1.1,
    ambientSound: 'cavern'
  },
  surface: {
    topBlock: 'grass',
    subBlock: 'dirt',
    subDepth: 2,
    stoneBlock: 'stone',
    underwaterBlock: 'clay',
    fluidBlock: 'water',
    fluidLevel: 42,
    baseHeight: 59,
    heightAmplitude: 24,
    caveDensity: 0.64,
    ores: [
      { blockKey: 'coal_ore', minY: 8, maxY: 54, veinsPerChunk: 19, veinSize: 10 },
      { blockKey: 'iron_ore', minY: 5, maxY: 44, veinsPerChunk: 16, veinSize: 8 },
      { blockKey: 'gold_ore', minY: 4, maxY: 28, veinsPerChunk: 10, veinSize: 6 },
      { blockKey: 'diamond_ore', minY: 3, maxY: 17, veinsPerChunk: 7, veinSize: 4 }
    ]
  },
  computeHeight(x, z, noise) {
    const ridge = 59 + 24 * noise(x / 38, z / 38) + 3 * noise(x / 9, z / 9);
    const lake = 36 + 80 * Math.abs(noise(x / 65 + 17, z / 65));
    return Math.min(ridge, lake);
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16,
      z = ctx.chunkZ * 16;
    for (let i = 0; i < 256; i++) {
      const tx = x + (i % 16),
        tz = z + Math.floor(i / 16),
        y = ctx.getSurfaceY(tx, tz);
      if (y <= 43) ctx.fillBox(tx, y - 2, tz, tx, y, tz, 'clay');
      if (y > 67) ctx.setBlock(tx, y, tz, 'stone');
    }
    const y = ctx.getSurfaceY(x + 8, z + 13);
    if (y >= 48 && ctx.rng() < 0.26) mineshaft(ctx, x + 8, y, z + 13);
  },
  spawns: [
    { mobType: 'sheep', weight: 4, minPack: 2, maxPack: 4, maxPerArea: 9, timeOfDay: 'day' },
    {
      mobType: 'skeleton',
      weight: 3,
      minPack: 1,
      maxPack: 2,
      maxPerArea: 6,
      timeOfDay: 'night',
      minDifficulty: 'easy'
    },
    {
      mobType: 'zombie',
      weight: 3,
      minPack: 1,
      maxPack: 3,
      maxPerArea: 7,
      timeOfDay: 'night',
      minDifficulty: 'easy'
    }
  ]
};
export default biome;
