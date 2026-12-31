import type { BiomeDefinition, StructureContext } from '../../core/contracts';

function fountain(ctx: StructureContext) {
  for (let x = -4; x <= 4; x++)
    for (let z = -4; z <= 4; z++) {
      const r = Math.hypot(x, z);
      if (r <= 4.25) ctx.fillBox(x, 59, z, x, r > 3.2 ? 61 : 60, z, 'bedrock');
    }
  ctx.fillBox(0, 61, 0, 0, 64, 0, 'bedrock');
  for (const s of [-1, 1]) {
    ctx.setBlock(s * 3, 61, 0, 'torch');
    ctx.setBlock(0, 61, s * 3, 'torch');
  }
  ctx.addMarker({ type: 'dragon_fountain', x: 0, y: 61, z: 0 });
}

function spire(ctx: StructureContext, x: number, z: number, index: number) {
  const y = ctx.getSurfaceY(x, z) + [23, 31, 27, 37, 25, 34, 29, 39][index];
  const radius = index % 2 ? 3 : 2;
  for (let i = -radius; i <= radius; i++)
    for (let j = -radius; j <= radius; j++) {
      if (Math.hypot(i, j) > radius + 0.25) continue;
      ctx.fillBox(x + i, ctx.getSurfaceY(x + i, z + j), z + j, x + i, y - 1, z + j, 'obsidian');
    }
  ctx.setBlock(x, y, z, 'bedrock');
  const caged = index === 1 || index === 5;
  if (caged) {
    for (const s of [-2, 2]) {
      ctx.fillBox(x + s, y, z - 2, x + s, y + 3, z + 2, 'iron_bars');
      ctx.fillBox(x - 2, y, z + s, x + 2, y + 3, z + s, 'iron_bars');
    }
    ctx.fillBox(x - 2, y + 4, z - 2, x + 2, y + 4, z + 2, 'iron_bars');
  }
  ctx.addMarker({ type: 'end_crystal', x, y: y + 1, z, data: { index, caged } });
}

const biome: BiomeDefinition = {
  id: 'end_central_island',
  name: '엔드 본섬',
  englishName: 'Central End Island',
  dimension: 'end',
  description: '흑요석 기둥 여덟 개와 기반암 분수대가 있는 본섬이다.',
  previewColor: '#e2dfa0',
  landmarkCoord: { x: 0, y: 65, z: 0 },
  climate: { temperature: 0, humidity: 0, continentalness: 0 },
  atmosphere: {
    skyColor: '#0e0a18',
    fogColor: '#291f3e',
    fogNear: 52,
    fogFar: 155,
    ambientColor: '#ebd5ff',
    ambientIntensity: 0.84,
    sunColor: '#fffacc',
    sunIntensity: 0.53,
    particleStyle: 'end_dust',
    particleColor: '#d594ff',
    ambientSound: 'end_void'
  },
  surface: {
    topBlock: 'end_stone',
    subBlock: 'end_stone',
    stoneBlock: 'end_stone',
    baseHeight: 65,
    heightAmplitude: 3,
    caveDensity: 0
  },
  computeHeight(x, z, noise) {
    const r = Math.hypot(x, z);
    if (r > 52) return null;
    if (r <= 5) return 60;
    if (r < 15) return 60 + (r - 5) / 2;
    if (Math.hypot(x, z - 22) <= 4) return 65;
    return 65 + 2 * noise(x / 13, z / 13) - Math.max(0, r - 39) * 0.64;
  },
  populateChunk(ctx) {
    const owns = (x: number, z: number) =>
      Math.floor(x / 16) === ctx.chunkX && Math.floor(z / 16) === ctx.chunkZ;
    if (owns(0, 0)) fountain(ctx);
    for (let index = 0; index < 8; index++) {
      const a = (index * Math.PI) / 4;
      const x = Math.round(34 * Math.cos(a)),
        z = Math.round(34 * Math.sin(a));
      if (owns(x, z)) spire(ctx, x, z, index);
    }
    if (owns(44, 0)) {
      const y = ctx.getSurfaceY(44, 0) + 2;
      for (const s of [-1, 1]) {
        ctx.fillBox(43, y + s, 0, 45, y + s, 0, 'bedrock');
        ctx.fillBox(44, y + s, -1, 44, y + s, 1, 'bedrock');
        ctx.setBlock(44, y + 2 * s, 0, 'bedrock');
      }
      ctx.setBlock(44, y, 0, 'end_gateway');
      ctx.addMarker({ type: 'end_gateway', x: 44, y, z: 0, data: { targetBiomeId: 'end_outer_islands' } });
    }
  },
  spawns: [{ mobType: 'enderman', weight: 10, minPack: 1, maxPack: 4, maxPerArea: 18, minDifficulty: 'easy' }]
};
export default biome;
