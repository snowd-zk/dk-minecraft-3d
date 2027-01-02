import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed } from '../dimensions';
import { clearing, site, terrace, type Floor } from '../landscape';
import { block, flecks, tile } from '../pixelTiles';

const sandstone = tile('sandstone', '#e8cd8e', (draw, rng) => {
  for (const y of [0, 5, 11]) {
    draw('#f9e3a4', 0, y, 16);
    draw('#c69e62', 0, y + 4, 16);
    draw('#d3af72', y === 5 ? 3 : 12, y, 1, 4);
  }
  flecks(draw, rng, ['#f6dfa1', '#d6b473', '#ebd59a'], 48, 2);
});
const carved = tile('chiseled_sandstone', '#b5844b', (draw) => {
  draw('#ffe9ad', 1, 1, 14, 14);
  draw('#deb875', 2, 2, 12, 12);
  for (let y = 3; y <= 12; y++) {
    const inset = Math.min(y - 3, 12 - y) + 1;
    draw('#a5673b', 8 - inset, y, inset * 2);
    if (inset > 2) draw('#ffde88', 10 - inset, y, inset * 2 - 4);
  }
  for (const x of [3, 11]) for (const y of [3, 11]) draw('#bd8043', x, y, 2, 2);
});
const cactus = tile('cactus_block', '#448d42', (draw, rng) => {
  for (let x = 0; x < 16; x += 4) {
    draw('#246137', x, 0, 1, 16);
    draw('#82b84d', x + 1, 0, 1, 16);
    for (let y = 0; y < 16; y += 6) {
      const tip = y + Math.floor(rng() * 4);
      draw('#234c2d', x + 1, tip + 1, 2);
      draw('#ffe7a7', x + 2, tip);
    }
  }
});
const crown = tile('cactus_crown', '#336d36', (draw) => {
  for (let i = 1; i <= 6; i += 2) {
    draw('#8fbf52', i, i, 16 - 2 * i, 16 - 2 * i);
    draw('#549b49', i + 1, i + 1, 14 - 2 * i, 14 - 2 * i);
  }
  draw('#d6db69', 7, 7, 2, 2);
});
const landing = { x: 184, y: 54, z: -129 };

function pyramid(ctx: StructureContext, x: number, y: number, z: number) {
  for (let h = 0; h <= 7; h++) {
    const r = 7 - h;
    ctx.fillBox(x - r, y + h, z - r, x + r, y + h, z + r, h === 7 ? carved.key : sandstone.key);
  }
  // Cut the entrance and the vault out of the stepped shell.
  ctx.fillBox(x - 3, y + 1, z - 3, x + 3, y + 3, z + 3, 'air');
  ctx.fillBox(x - 1, y + 1, z + 3, x + 1, y + 3, z + 7, 'air');
  for (const s of [-1, 1]) {
    const tx = x + s * 4;
    ctx.fillBox(tx - 1, y + 1, z + 4, tx + 1, y + 7, z + 6, 'sandstone');
    ctx.fillBox(tx - 1, y + 7, z + 4, tx + 1, y + 7, z + 6, carved.key);
    ctx.fillBox(tx, y + 2, z + 6, tx, y + 5, z + 6, carved.key);
    ctx.fillBox(tx - 1, y + 4, z + 6, tx + 1, y + 4, z + 6, carved.key);
    ctx.setBlock(tx, y + 4, z + 6, 'gold_block');
    ctx.setBlock(tx, y + 8, z + 5, 'torch');
    ctx.fillBox(x + s * 2, y + 1, z + 5, x + s * 2, y + 4, z + 5, carved.key);
    ctx.setBlock(x + s * 2, y + 1, z - 2, 'gold_block');
    ctx.setBlock(x + s * 2, y + 2, z - 2, 'torch');
    ctx.setBlock(x + s * 2, y + 1, z, 'chest');
  }
  ctx.fillBox(x - 2, y + 4, z + 5, x + 2, y + 4, z + 5, carved.key);
  ctx.fillBox(x - 1, y, z - 1, x + 1, y, z + 1, carved.key);
  ctx.setBlock(x, y + 1, z - 2, 'diamond_block');
  ctx.setBlock(x, y + 1, z, 'pressure_plate');
  ctx.addMarker({ type: 'pyramid', x, y: y + 1, z });
}

function dunes(ctx: StructureContext, x: number, z: number, floor: Floor) {
  const oasis = (ctx.chunkX - ctx.chunkZ) % 4 === 0;
  if (oasis) {
    const y = floor(x, z);
    for (let i = -6; i <= 6; i++)
      for (let j = -5; j <= 5; j++) {
        const r = i * i + 1.6 * j * j + 3 * ctx.noise2D((x + i) / 4, (z + j) / 4);
        if (r > 36) continue;
        terrace(ctx, x + i, y, z + j, r <= 16 ? 'sand' : 'grass', floor);
        if (r <= 16) {
          const bottom = y - (r < 8 ? 2 : 1);
          ctx.setBlock(x + i, bottom, z + j, 'sand');
          ctx.fillBox(x + i, bottom + 1, z + j, x + i, y, z + j, 'water');
        }
      }
    for (const side of [-1, 1]) {
      const tx = x + side * 3, tz = z - side * 4;
      terrace(ctx, tx, y, tz, 'grass', floor);
      ctx.placeTree(tx, y + 1, tz, 'palm');
    }
  }
  for (let i = 0; i < 5; i++) {
    const dx = Math.floor(ctx.rng() * 14) - 7, dz = Math.floor(ctx.rng() * 14) - 7;
    if (oasis && Math.hypot(dx, dz) <= 6) continue;
    const tx = x + dx, tz = z + dz, y = floor(tx, tz);
    if (ctx.getBlock(tx, y + 1, tz) || ctx.getBlock(tx, y, tz) !== ctx.resolveBlockId('sand')) continue;
    ctx.fillBox(tx, y + 1, tz, tx, y + 2 + Math.floor(ctx.rng() * 3), tz, cactus.key);
  }
}

export function fixedFeature(ctx: StructureContext) {
  return clearing(ctx, 'overworld', landing, 'sand', pyramid, dunes);
}

const biome: BiomeDefinition = {
  id: 'desert_pyramid', name: '사막 피라미드 오아시스', englishName: 'Desert Pyramid', dimension: 'overworld',
  description: '야자수 그늘에서 쉬고 쌍둥이 탑을 지나 피라미드의 보물실을 찾는다.',
  previewColor: '#e6c873', landmarkCoord: landing,
  landmarkChunkRadius: 1,
  climate: { temperature: 0.9, humidity: -0.85, continentalness: 0.15, weight: 1.2 },
  atmosphere: {
    skyColor: '#86cdf2', horizonColor: '#ffe8ad', fogColor: '#ffdfa1', fogNear: 46, fogFar: 142,
    ambientColor: '#ffebc6', ambientIntensity: 0.87, sunColor: '#ffe391', sunIntensity: 1.38,
    ambientSound: 'overworld_day'
  },
  customTiles: [sandstone, carved, cactus, crown],
  customBlocks: [
    block(sandstone, '사암', 'stone', 1.2), block(carved, '조각된 사암', 'stone', 1.3),
    block(cactus, '선인장', 'leaves', 0.4, {
      contactDamage: 2, faces: { side: cactus.key, top: crown.key, bottom: crown.key }
    })
  ],
  surface: {
    topBlock: 'sand', subBlock: 'sandstone', subDepth: 6, stoneBlock: 'stone',
    baseHeight: 53, heightAmplitude: 10, detailAmplitude: 1.4, frequency: 0.032,
    ores: [{ blockKey: 'gold_ore', minY: 5, maxY: 34, veinsPerChunk: 6, veinSize: 4 }]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16 + 8, z = ctx.chunkZ * 16 + 8;
    if (ctx.chunkX % 4 === 0 && ctx.chunkZ % 4 === 0)
      site(ctx, x, ctx.getSurfaceY(x, z), z, 'sand', pyramid);
    else dunes(ctx, x, z, ctx.getSurfaceY);
  },
  spawns: ['zombie', 'skeleton', 'creeper'].map((mobType) => ({
    mobType, weight: 4, minPack: 1, maxPack: 3, maxPerArea: 6, timeOfDay: 'night', minDifficulty: 'easy'
  }))
};
export default biome;
