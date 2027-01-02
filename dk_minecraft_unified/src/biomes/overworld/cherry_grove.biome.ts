import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed } from '../dimensions';
import { clearing, site, type Floor } from '../landscape';
import { block, flecks, tile, timber } from '../pixelTiles';

const cherry = timber('cherry', '벚나무', ['#3b2431', '#5c3743', '#8f5361'], ['#bb6e79', '#edacb4', '#ffd4d2']);
const leaves = tile('cherry_leaves', '#dc739d', (draw, rng) => {
  flecks(draw, rng, ['#9c4e72', '#f395b5', '#af607a'], 42, 3, 2);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 4; col++) {
      const x = col * 4 + Math.floor(rng() * 3), y = row * 4 + Math.floor(rng() * 2);
      draw('#ffacc7', x, y + 1, 4, 2);
      draw('#ffd9e4', x + 1, y, 2, 4);
      draw('#ffeff2', x, y + 1, 2);
      draw('#ed859d', x + 2, y + 2);
    }
});
const petals = tile('pink_petals', '#ffb7d5', (draw) => {
  for (const [x, y] of [[2, 2], [10, 1], [6, 6], [1, 11], [11, 10]]) {
    draw('#df709c', x, y + 1, 3, 2);
    draw('#ffb7d5', x + 1, y, 3, 2);
    draw('#fff0f3', x + 2, y, 1, 2);
  }
}, true);
const hive = tile('beehive_block', '#b27132', (draw, rng) => {
  for (let y = 0; y < 16; y += 4) {
    draw('#e9a74e', 0, y, 16, 3);
    draw('#ffda76', 0, y, 16);
  }
  flecks(draw, rng, ['#fabe56', '#cd883f'], 22, 2);
  draw('#8d4921', 3, 6, 10, 5);
  draw('#422420', 4, 7, 8, 3);
  draw('#ffbe23', 9, 10, 2, 4);
  draw('#ffed86', 10, 11, 1, 2);
});
const landing = { x: 184, y: 57, z: 111 };

function shrine(ctx: StructureContext, x: number, y: number, z: number) {
  ctx.fillBox(x - 4, y, z - 4, x + 4, y, z + 4, 'cherry_planks');
  for (const dx of [-3, 3])
    for (const dz of [-3, 3]) {
      ctx.fillBox(x + dx, y + 1, z + dz, x + dx, y + 5, z + dz, 'cherry_log');
      ctx.setBlock(x + dx, y + 4, z + dz + Math.sign(dz), 'golden_lantern');
    }
  // Each course faces outward. Close the gap between successive rings with pink boards.
  for (let r = 5; r >= 1; r--) {
    const h = y + 10 - r;
    ctx.fillBox(x - r + 1, h, z - r + 1, x + r - 1, h, z + r - 1, 'cherry_planks');
    for (const s of [-1, 1]) {
      ctx.fillBox(x - r, h, z + s * r, x + r, h, z + s * r, 'oak_stairs', s > 0 ? 0 : 2);
      ctx.fillBox(x + s * r, h, z - r + 1, x + s * r, h, z + r - 1, 'oak_stairs', s > 0 ? 3 : 1);
    }
  }
  ctx.setBlock(x, y + 10, z, 'golden_lantern');
  ctx.fillBox(x, y + 3, z, x, y + 4, z, 'oak_fence');
  ctx.setBlock(x, y + 2, z, 'bell');
  for (const side of [-1, 1]) {
    ctx.fillBox(x + side * 3, y + 1, z - 2, x + side * 3, y + 1, z + 2, 'oak_stairs', side > 0 ? 1 : 3);
    ctx.setBlock(x + side * 2, y + 1, z + 4, petals.key);
  }
  ctx.addMarker({ type: 'cherry_shrine', x, y: y + 2, z });
}

function grove(ctx: StructureContext, x: number, z: number, floor: Floor) {
  for (const dx of [-5, 0, 5])
    for (const dz of [-5, 0, 5]) {
      if ((dx || dz) && ctx.rng() < 0.42) continue;
      const tx = x + dx, tz = z + dz, y = floor(tx, tz);
      if (ctx.getBlock(tx, y, tz) !== ctx.resolveBlockId('grass')) continue;
      ctx.placeTree(tx, y + 1, tz, 'cherry');
      if ((!dx && !dz || ctx.rng() < 0.1) && ctx.getBlock(tx, y + 3, tz) === ctx.resolveBlockId('cherry_log'))
        ctx.setBlock(tx, y + 3, tz + 1, hive.key);
    }
  for (let i = 0; i < 88; i++) {
    const tx = x - 8 + Math.floor(ctx.rng() * 16), tz = z - 8 + Math.floor(ctx.rng() * 16);
    const y = floor(tx, tz);
    if (!ctx.getBlock(tx, y + 1, tz) && ctx.getBlock(tx, y, tz) === ctx.resolveBlockId('grass'))
      ctx.setBlock(tx, y + 1, tz, ctx.rng() < 0.12 ? 'poppy' : petals.key);
  }
}

export function fixedFeature(ctx: StructureContext) {
  return clearing(ctx, 'overworld', landing, 'grass', shrine, grove);
}

const biome: BiomeDefinition = {
  id: 'cherry_grove', name: '벚꽃 숲', englishName: 'Cherry Grove', dimension: 'overworld',
  description: '벚꽃이 흩날리는 숲에서 벌집을 찾고 정자의 종을 울린다.',
  previewColor: '#f4a7c4', landmarkCoord: landing,
  landmarkChunkRadius: 1,
  climate: { temperature: 0.25, humidity: 0.55, continentalness: 0.4, weirdness: 0.55, weight: 1.15 },
  atmosphere: {
    skyColor: '#91d9ff', horizonColor: '#fff1f4', fogColor: '#ffe3ef', fogNear: 32, fogFar: 128,
    ambientColor: '#fff3f6', ambientIntensity: 0.82, sunColor: '#ffe9c7', sunIntensity: 1.08,
    particleStyle: 'petals', particleColor: '#ffb7d5', ambientSound: 'forest'
  },
  customTiles: [...cherry.tiles, leaves, petals, hive],
  customBlocks: [
    ...cherry.blocks, block(leaves, '벚나무 잎', 'leaves', 0.2),
    block(petals, '분홍 꽃잎', 'leaves', 0.1, { shape: 'carpet', solid: false, opaque: false }),
    block(hive, '벌집', 'wood', 0.6, { dropItem: 'honeycomb' })
  ],
  surface: {
    topBlock: 'grass', subBlock: 'dirt', stoneBlock: 'stone', baseHeight: 56, heightAmplitude: 8,
    frequency: 0.018, fluidBlock: 'water', fluidLevel: 42, underwaterBlock: 'sand',
    ores: [{ blockKey: 'coal_ore', minY: 10, maxY: 42, veinsPerChunk: 7, veinSize: 5 }]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16 + 8, z = ctx.chunkZ * 16 + 8;
    if (ctx.chunkX % 4 === 0 && ctx.chunkZ % 4 === 0)
      site(ctx, x, ctx.getSurfaceY(x, z), z, 'grass', shrine);
    else grove(ctx, x, z, ctx.getSurfaceY);
  },
  spawns: [
    { mobType: 'bee', weight: 9, minPack: 2, maxPack: 4, maxPerArea: 16, timeOfDay: 'day' },
    { mobType: 'sheep', weight: 4, minPack: 2, maxPack: 4, maxPerArea: 10 },
    { mobType: 'pig', weight: 3, minPack: 2, maxPack: 3, maxPerArea: 8 }
  ]
};
export default biome;
