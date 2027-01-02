import { CORE_BLOCKS as B, SEA_LEVEL, type BiomeDefinition, type StructureContext } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';
import { block, flecks, tile } from '../pixelTiles';

function coral(key: string, base: string, rim: string, shadow: string, heart: string) {
  return tile(key, base, (draw, rng) => {
    flecks(draw, rng, [rim, shadow], 36);
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) {
        const x = col * 5 + ((row + col) % 2), y = row * 5 + Math.floor(rng() * 2);
        draw(shadow, x + 1, y + 1, 3, 4);
        draw(rim, x, y + 1, 5, 2);
        draw(rim, x + 1, y, 3, 4);
        draw(heart, x + 1, y + 1, 2, 2);
        draw(shadow, x + 2, y + 2);
      }
  });
}

const pink = coral('coral_pink', '#da466d', '#ff96a7', '#b42856', '#8d224e');
const blue = coral('coral_blue', '#3654ca', '#76bdff', '#163e96', '#20256e');
const yellow = coral('coral_yellow', '#f2a42d', '#fff178', '#cd7020', '#973c18');
const kelp = tile('kelp_block', '#539631', (draw) => {
  for (let y = 0; y < 16; y++) {
    const x = 7 + Math.round(Math.sin(y * Math.PI / 8));
    draw('#246037', x, y, 2);
    draw('#90be3c', x, y);
    if (y % 3 !== 1) continue;
    const sign = y % 2 ? 1 : -1;
    for (let i = 1; i <= 5; i++) {
      const top = y - Math.floor(i * i / 8);
      draw('#2a7040', x + i * sign, top, 2, 2);
      draw(i > 3 ? '#c2db4e' : '#73b641', x + i * sign, top, 2);
    }
  }
}, true);
const lantern = tile('sea_lantern', '#83d7c8', (draw) => {
  for (const [i, color] of ['#467f83', '#84cbba', '#b0edcf', '#e7fff5'].entries())
    draw(color, i, i, 16 - 2 * i, 16 - 2 * i);
  for (let y = 4; y < 12; y++) {
    const inset = Math.min(Math.abs(7 - y), Math.abs(8 - y));
    draw('#ffffff', 4 + inset, y, 8 - 2 * inset);
  }
  for (const x of [1, 13]) for (const y of [1, 13]) draw('#e3fff8', x, y, 2, 2);
});
const prismarine = tile('prismarine', '#48998d', (draw, rng) => {
  for (let y = 0; y < 16; y += 4)
    for (let x = y % 8 ? -3 : 0; x < 16; x += 6) {
      draw('#285e70', x, y, 5, 3);
      draw(rng() < 0.5 ? '#71bdac' : '#489c9e', x, y, 5, 2);
      draw('#9ad5bb', x + 1, y, 3);
    }
  flecks(draw, rng, ['#53af9b', '#377780'], 18);
});
const bricks = tile('prismarine_bricks', '#34766f', (draw, rng) => {
  for (let y = 0; y < 16; y += 4)
    for (let x = y % 8 ? -4 : 0; x < 16; x += 8) {
      draw('#5ca896', x, y, 7, 3);
      draw('#a2d7bb', x, y, 7);
      draw('#85cbb1', x, y, 1, 3);
      draw('#498c89', x + 4, y + 2, 3);
    }
  flecks(draw, rng, ['#6cb7a4', '#45958a'], 16);
});
const sponge = tile('sponge', '#e8ca47', (draw, rng) => {
  flecks(draw, rng, ['#ffe779', '#cda834'], 38, 2);
  for (const [x, y] of [[1, 2], [8, 0], [12, 4], [5, 6], [0, 10], [9, 11], [14, 13], [4, 13]]) {
    draw('#fff08a', x, y + 1, 3, 3);
    draw('#be9127', x, y, 3, 3);
    draw('#886020', x + 1, y, 2, 2);
  }
});

const landing = { x: -120, y: 44, z: -120 };

function pier(ctx: StructureContext) {
  const { x, z } = landing;
  ctx.fillBox(x - 1, 43, z - 8, x + 1, 43, z - 1, 'oak_planks');
  ctx.fillBox(x - 2, 43, z - 8, x + 2, 43, z - 6, 'oak_planks');
  for (const dx of [-2, 2])
    for (const dz of [-8, -4]) {
      ctx.fillBox(x + dx, 26, z + dz, x + dx, 44, z + dz, 'oak_log');
      ctx.setBlock(x + dx, 45, z + dz, dz === -8 ? 'sea_lantern' : 'torch');
    }
  ctx.setBlock(x - 1, 44, z - 3, 'chest');
  ctx.addMarker({ type: 'mob_pack', x: x - 6, y: 39, z: z - 6, data: { mobType: 'tropical_fish', count: 6 } });
  ctx.addMarker({ type: 'mob_pack', x: x + 5, y: 39, z: z - 6, data: { mobType: 'squid', count: 2 } });
}

function monument(ctx: StructureContext, x: number, y: number, z: number) {
  for (let tier = 0; tier <= 6; tier++) {
    const radius = 7 - tier;
    ctx.fillBox(x - radius, y + tier, z - radius, x + radius, y + tier, z + radius,
      tier % 2 ? 'prismarine_bricks' : 'prismarine');
  }
  // Flood the chamber and leave a three-block-wide passage facing the pier.
  ctx.fillBox(x - 2, y + 1, z - 2, x + 2, y + 4, z + 2, 'water');
  ctx.fillBox(x - 1, y + 1, z + 2, x + 1, y + 3, z + 7, 'water');
  ctx.fillBox(x - 1, y + 1, z - 1, x + 1, y + 1, z, 'gold_block');
  ctx.setBlock(x, y + 2, z, 'sea_lantern');
  ctx.setBlock(x, y + 7, z, 'sea_lantern');
  for (const dx of [-5, 5])
    for (const dz of [-5, 5]) {
      ctx.fillBox(x + dx, y + 1, z + dz, x + dx, y + 5, z + dz, 'prismarine_bricks');
      for (const dy of [4, 6]) ctx.setBlock(x + dx, y + dy, z + dz, 'sea_lantern');
    }
  ctx.addMarker({ type: 'ocean_monument', x, y: y + 1, z });
  ctx.addMarker({ type: 'mob_pack', x: x - 1, y: y + 3, z: z + 6, data: { mobType: 'guardian', count: 3 } });
}

function shipwreck(ctx: StructureContext, x: number, y: number, z: number) {
  for (let i = -6; i <= 6; i++) {
    const width = Math.min(3, 7 - Math.abs(i));
    ctx.fillBox(x + i, y, z - width + 1, x + i, y, z + width - 1, 'oak_planks');
    for (const side of [-1, 1]) {
      if (side === 1 && i >= 1 && i <= 3) continue;
      const edge = z + side * width;
      ctx.fillBox(x + i, y, edge, x + i, y + (width === 3 ? 2 : 3), edge,
        i % 3 ? 'oak_planks' : 'oak_log');
      if (i < -3) ctx.setBlock(x + i, y + 4, edge, 'oak_fence');
    }
  }
  for (const dx of [-6, 6]) ctx.fillBox(x + dx, y, z, x + dx, y + 3, z, 'oak_log');
  ctx.fillBox(x - 1, y + 1, z, x - 1, y + 8, z, 'oak_log');
  ctx.fillBox(x - 1, y + 6, z - 3, x - 1, y + 6, z + 3, 'oak_fence');
  ctx.fillBox(x - 1, y + 4, z - 2, x - 1, y + 5, z - 1, 'wool_white');
  ctx.setBlock(x - 1, y + 5, z + 1, 'wool_white');
  ctx.setBlock(x + 2, y + 1, z, 'chest');
  ctx.setBlock(x + 3, y + 1, z, 'gold_block');
  ctx.addMarker({ type: 'shipwreck', x: x + 2, y: y + 1, z });
}

function reef(ctx: StructureContext, x: number, y: number, z: number) {
  if (y > 37 || ctx.getBlock(x, y + 1, z) !== B.WATER) return;
  const patch = ctx.noise2D(x / 5, z / 5);
  if (patch < -0.18 && ctx.rng() < 0.46) {
    const height = Math.min(SEA_LEVEL - y - 2, 3 + Math.floor(ctx.rng() * 8));
    ctx.fillBox(x, y + 1, z, x, y + height, z, 'kelp_block');
  } else if (patch > 0.12 && ctx.rng() < 0.68) {
    const key = [pink, blue, yellow][Math.floor(ctx.rng() * 3)].key;
    const height = 1 + Math.floor(3 * patch * ctx.rng());
    ctx.fillBox(x, y + 1, z, x, y + height, z, key);
    if (ctx.rng() < 0.07) ctx.setBlock(x, y + height + 1, z, 'sponge');
  }
}

// Every chunk owns its part of the bay. No neighbor can overwrite a mast or a flooded hallway.
export function fixedFeature(ctx: StructureContext): boolean {
  if (ctx.dimension !== 'overworld') return false;
  const cx = ctx.chunkX * 16 + 8, cz = ctx.chunkZ * 16 + 8;
  const dx = cx - landing.x, dz = cz - landing.z;
  if (Math.max(Math.abs(dx), Math.abs(dz)) > 32) return false;
  const temple = dx === 0 && dz === -16, wreck = dx === 16 && dz === 0;
  for (let x = cx - 8; x < cx + 8; x++)
    for (let z = cz - 8; z < cz + 8; z++) {
      const distance = Math.hypot(x - landing.x, z - landing.z);
      const shore = Math.hypot(x - landing.x, (z - landing.z - 2) * 0.85);
      const blend = Math.min(1, Math.max(0, (distance - 25) / 14));
      const ground = ctx.getSurfaceY(x, z);
      const bed = 29 + 3 * ctx.noise2D(x / 8, z / 8);
      const floor = temple || wreck ? 28 : Math.floor(Math.max(43 - Math.max(0, shore - 3) * 3, bed + (ground - bed) * blend));
      levelColumn(ctx, x, floor, z, 'sand');
      if (floor < SEA_LEVEL) ctx.fillBox(x, floor + 1, z, x, SEA_LEVEL, z, 'water');
      if (!temple && !wreck && distance > 9) reef(ctx, x, floor, z);
    }
  if (dx === 0 && dz === 0) pier(ctx);
  if (temple) monument(ctx, cx, 28, cz);
  if (wreck) shipwreck(ctx, cx, 28, cz);
  return true;
}

const biome: BiomeDefinition = {
  id: 'warm_coral_ocean',
  name: '산호초 바다',
  englishName: 'Warm Coral Ocean',
  dimension: 'overworld',
  description: '부두에서 랜턴을 따라 해저 신전으로 잠수하고 침몰선의 보물을 찾는다.',
  previewColor: '#2ea8c7',
  landmarkCoord: landing,
  landmarkChunkRadius: 1,
  climate: { temperature: 0.65, humidity: 0.85, continentalness: -0.75, weight: 1.35 },
  atmosphere: {
    skyColor: '#62d7fa', horizonColor: '#fff1bd', fogColor: '#91e5eb', fogNear: 48, fogFar: 158,
    ambientColor: '#dcfffa', ambientIntensity: 0.9, sunColor: '#fff3c9', sunIntensity: 1.2,
    particleStyle: 'bubbles', particleColor: '#c9ffff', ambientSound: 'overworld_day'
  },
  customTiles: [pink, blue, yellow, kelp, lantern, prismarine, bricks, sponge],
  customBlocks: [
    block(pink, '분홍 산호', 'stone', 1), block(blue, '파랑 산호', 'stone', 1),
    block(yellow, '노랑 산호', 'stone', 1),
    block(kelp, '해저 다시마', 'leaves', 0.1, { shape: 'cross', solid: false, opaque: false, dropItem: 'kelp' }),
    block(lantern, '바다 랜턴', 'glass', 0.4, { lightEmission: 15 }),
    block(prismarine, '프리즈머린', 'stone', 1.5), block(bricks, '프리즈머린 벽돌', 'stone', 1.8),
    block(sponge, '스펀지', 'wool', 0.6, { preferredTool: 'hoe' })
  ],
  surface: {
    topBlock: 'sand', underwaterBlock: 'sand', subBlock: 'gravel', stoneBlock: 'stone',
    fluidBlock: 'water', fluidLevel: 42, baseHeight: 28, heightAmplitude: 7, frequency: 0.024,
    ores: [{ blockKey: 'iron_ore', minY: 5, maxY: 20, veinsPerChunk: 5, veinSize: 4 }]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const cx = ctx.chunkX * 16 + 8, cz = ctx.chunkZ * 16 + 8;
    // Repeat the landmarks in open water, away from mixed shoreline chunks.
    if (ctx.chunkX % 4 === 0 && ctx.chunkZ % 2 === 0 &&
        [-7, 0, 7].every(i => [-7, 0, 7].every(j => ctx.getBlock(cx + i, 33, cz + j) === B.WATER))) {
      for (let x = cx - 7; x <= cx + 7; x++)
        for (let z = cz - 7; z <= cz + 7; z++) {
          levelColumn(ctx, x, 28, z, 'sand');
          ctx.fillBox(x, 29, z, x, SEA_LEVEL, z, 'water');
        }
      if (ctx.chunkZ % 4 === 0) monument(ctx, cx, 28, cz);
      else shipwreck(ctx, cx, 28, cz);
      return;
    }
    for (let x = cx - 8; x < cx + 8; x++)
      for (let z = cz - 8; z < cz + 8; z++) reef(ctx, x, ctx.getSurfaceY(x, z), z);
  },
  spawns: [
    { mobType: 'tropical_fish', aquatic: true, weight: 16, minPack: 4, maxPack: 8, maxPerArea: 32 },
    { mobType: 'squid', aquatic: true, weight: 4, minPack: 1, maxPack: 3, maxPerArea: 8 },
    { mobType: 'guardian', aquatic: true, weight: 1, minPack: 1, maxPack: 1, maxPerArea: 4, minDifficulty: 'easy' }
  ]
};
export default biome;
