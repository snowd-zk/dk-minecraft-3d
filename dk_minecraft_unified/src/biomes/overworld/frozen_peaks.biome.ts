import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed } from '../dimensions';
import { clearing, site, terrace, type Floor } from '../landscape';
import { block, flecks, tile, timber } from '../pixelTiles';

const spruce = timber('spruce', '가문비나무', ['#342623', '#513b30', '#715843'], ['#563922', '#896040', '#ae8256']);
const needles = tile('spruce_leaves', '#1c5044', (draw, rng) => {
  flecks(draw, rng, ['#123e37', '#32715a'], 50, 2, 3);
  for (let x = 0; x < 16; x += 5)
    for (let y = 0; y < 16; y += 5) {
      const tip = y + Math.floor(rng() * 3);
      draw('#153e34', x + 2, tip, 1, 4);
      for (let i = 0; i < 3; i++) draw(i ? '#438567' : '#94be9f', x + 2 - i, tip + i, 1 + 2 * i);
    }
});
const snow = tile('snow_block', '#eff9ff', (draw, rng) => {
  flecks(draw, rng, ['#d6ebfa', '#ffffff', '#e3f4ff'], 42, 3);
  for (const [x, y] of [[3, 5], [11, 11]]) {
    draw('#c1deef', x - 1, y + 1, 3);
    draw('#fff', x - 1, y, 3);
    draw('#fff', x, y - 1, 1, 3);
  }
});
function glacier(key: string, base: string, packed: boolean) {
  return tile(key, base, (draw, rng) => {
    draw(packed ? base : '#8bcfffad', 0, 0, 16, 16);
    flecks(draw, rng, packed ? ['#6aa5df', '#94c8f1'] : ['#bbecff99', '#74aff088'], 32, 3);
    for (let y = 0; y < 16; y++) {
      const x = (24 - y + (packed ? Math.floor(y / 4) * 2 : 0)) % 16;
      draw('#d9faff', x, y, 2);
      draw('#ffffff', (x + 9) % 16, y);
      if (packed) draw('#518bd1', (x + 4) % 16, y, 2);
    }
  }, !packed);
}
const ice = glacier('ice_block', '#96d7ff', false);
const packed = glacier('packed_ice', '#81b8ea', true);
const landing = { x: -152, y: 69, z: 127 };

function igloo(ctx: StructureContext, x: number, y: number, z: number) {
  ctx.fillBox(x - 3, y, z - 3, x + 3, y, z + 3, 'spruce_planks');
  for (const [layer, radius] of [4.5, 4.5, 4, 3.3, 2.3].entries())
    for (let dx = -4; dx <= 4; dx++)
      for (let dz = -4; dz <= 4; dz++) {
        const r = Math.hypot(dx, dz);
        if (r > radius || (layer < 4 && r < radius - 1.3)) continue;
        const window = layer === 1 && Math.abs(dx) === 4 && Math.abs(dz) <= 1;
        ctx.setBlock(x + dx, y + layer + 1, z + dz, window ? 'ice_block' : 'snow_block');
      }
  ctx.fillBox(x - 1, y + 1, z + 4, x + 1, y + 3, z + 6, 'snow_block');
  ctx.fillBox(x, y + 1, z + 3, x, y + 2, z + 6, 'air');
  ctx.setBlock(x - 2, y + 1, z - 1, 'bed_head');
  ctx.setBlock(x - 2, y + 1, z, 'bed_foot');
  ctx.setBlock(x + 2, y + 1, z - 1, 'furnace');
  ctx.setBlock(x + 2, y + 1, z, 'crafting_table');
  ctx.setBlock(x + 2, y + 2, z, 'torch');
  ctx.fillBox(x, y + 1, z - 1, x, y + 1, z + 2, 'carpet_red');
  ctx.addMarker({ type: 'igloo', x, y: y + 1, z });
}

function slopes(ctx: StructureContext, x: number, z: number, floor: Floor) {
  const lake = (ctx.chunkX + ctx.chunkZ) % 3 === 0;
  if (lake) {
    const y = floor(x, z);
    for (let i = -5; i <= 5; i++)
      for (let j = -4; j <= 4; j++) {
        const r = i * i + 1.6 * j * j + 4 * ctx.noise2D((x + i) / 3, (z + j) / 3);
        if (r <= 26) terrace(ctx, x + i, y, z + j, r < 16 ? 'packed_ice' : 'ice_block', floor);
      }
  }
  for (const dx of [-5, 4])
    for (const dz of [-5, 4]) {
      const tx = x + dx, tz = z + dz;
      if (ctx.rng() < 0.8) ctx.placeTree(tx, floor(tx, tz) + 1, tz, 'spruce');
    }
}

export function fixedFeature(ctx: StructureContext) {
  return clearing(ctx, 'overworld', landing, 'snow_block', igloo, slopes);
}

const biome: BiomeDefinition = {
  id: 'frozen_peaks', name: '설원 빙하 봉우리', englishName: 'Frozen Peaks', dimension: 'overworld',
  description: '눈 덮인 가문비나무 사이로 얼음 호수를 지나 이글루의 화로에서 몸을 녹인다.',
  previewColor: '#d9eff7', landmarkCoord: landing,
  landmarkChunkRadius: 1,
  climate: { temperature: -0.85, humidity: 0.25, continentalness: 0.6, weight: 1.2 },
  atmosphere: {
    skyColor: '#9ad6f7', horizonColor: '#effaff', fogColor: '#d9eff7', fogNear: 25, fogFar: 110,
    ambientColor: '#e0f1ff', ambientIntensity: 0.85, sunColor: '#fffbf1', sunIntensity: 1.1,
    particleStyle: 'snow', particleColor: '#ffffff', ambientSound: 'overworld_day'
  },
  customTiles: [snow, ice, packed, ...spruce.tiles, needles],
  customBlocks: [
    block(snow, '눈 블록', 'dirt', 0.3, { dropItem: 'snowball', dropCount: 4 }),
    block(ice, '얼음', 'glass', 0.5, { opaque: false }), block(packed, '꽁꽁 언 얼음', 'stone', 1),
    ...spruce.blocks, block(needles, '가문비나무 잎', 'leaves', 0.2)
  ],
  surface: {
    topBlock: 'snow_block', subBlock: 'packed_ice', subDepth: 4, stoneBlock: 'stone',
    baseHeight: 71, heightAmplitude: 24, detailAmplitude: 3, frequency: 0.026,
    ores: [{ blockKey: 'iron_ore', minY: 10, maxY: 55, veinsPerChunk: 9, veinSize: 6 }]
  },
  populateChunk(ctx) {
    const x = ctx.chunkX * 16 + 8, z = ctx.chunkZ * 16 + 8;
    // Grade high snow before the sky course paints its rings. Keep spruce crowns out of the flight path.
    const course = ctx.chunkX === 0 && ctx.chunkZ >= 1 && ctx.chunkZ <= 4;
    if (course) {
      for (let i = x - 8; i < x + 8; i++)
        for (let j = z - 8; j < z + 8; j++) {
          const limit = 62 + Math.floor(j / 4);
          if (ctx.getSurfaceY(i, j) > limit) terrace(ctx, i, limit, j, snow.key);
        }
    }
    if (decorateFixed(ctx) || course) return;
    if (ctx.chunkX % 4 === 0 && ctx.chunkZ % 4 === 0)
      site(ctx, x, ctx.getSurfaceY(x, z), z, 'snow_block', igloo);
    else slopes(ctx, x, z, ctx.getSurfaceY);
  },
  spawns: [
    { mobType: 'polar_bear', weight: 4, minPack: 1, maxPack: 2, maxPerArea: 5 },
    { mobType: 'snow_golem', weight: 2, minPack: 1, maxPack: 2, maxPerArea: 4 },
    ...['skeleton', 'zombie'].map((mobType) => ({
      mobType, weight: 3, minPack: 1, maxPack: 3, maxPerArea: 6,
      timeOfDay: 'night' as const, minDifficulty: 'easy' as const
    }))
  ]
};
export default biome;
