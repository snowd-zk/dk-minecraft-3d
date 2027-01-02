import type { BiomeDefinition, StructureContext } from '../../core/contracts';
import { decorateFixed } from '../dimensions';
import { clearing, site, terrace, type Floor } from '../landscape';
import { block, flecks, tile } from '../pixelTiles';

const soil = tile('soul_soil', '#51413e', (draw, rng) => {
  flecks(draw, rng, ['#392f34', '#66514a', '#705851'], 65, 3, 2);
  for (let x = 0; x < 16; x++) {
    const offset = Math.round(Math.sin(x * Math.PI / 8) * 2);
    draw('#322830', x, 4 + offset, 1, 2);
    draw('#846558', x, 3 + offset);
    draw('#392d35', x, 11 - offset);
  }
});
const bone = tile('bone_block', '#e6ddbe', (draw, rng) => {
  flecks(draw, rng, ['#d4caa9', '#fff9da', '#baaf96'], 38, 1, 5);
  for (const y of [0, 14]) {
    draw('#c4b79a', 0, y, 16);
    draw('#f8f1d4', 0, y + 1, 16);
  }
});
const marrow = tile('bone_marrow', '#c6b996', (draw, rng) => {
  draw('#fff4cc', 1, 1, 14, 14);
  draw('#decfa8', 3, 3, 10, 10);
  draw('#b7a480', 5, 5, 6, 6);
  flecks(draw, rng, ['#f9edc8', '#af9b7a'], 34, 2);
});
const flame = tile('soul_fire_block', '#44f7ff', (draw) => {
  for (const [x, height] of [[3, 10], [8, 16], [12, 12]]) {
    for (let i = 0; i < height; i++) {
      const r = Math.floor(4 * (1 - i / height));
      const bend = x + Math.round(1.6 * Math.sin(i / 2 + x));
      draw('#0874bf', bend - r, 15 - i, 2 * r + 1);
      if (r) draw('#04e5ec', bend - r + 1, 15 - i, 2 * r - 1);
      if (r > 1) draw('#caffff', bend, 15 - i, 2);
    }
  }
}, true);
const landing = { x: 112, y: 46, z: -96 };

function fossil(ctx: StructureContext, x: number, y: number, z: number) {
  // The backbone joins four pairs of tapering ribs. Keep the passage underneath open.
  ctx.fillBox(x, y + 10, z - 6, x, y + 10, z + 6, bone.key);
  for (const dz of [-5, -2, 1, 4]) {
    const radius = dz === -5 || dz === 4 ? 5 : 6;
    ctx.fillBox(x - 1, y + 10, z + dz, x + 1, y + 11, z + dz, bone.key);
    for (const s of [-1, 1]) {
      const edge = x + radius * s;
      ctx.fillBox(edge - s, y, z + dz, edge - s, y + 3, z + dz, bone.key);
      ctx.fillBox(edge, y + 3, z + dz, edge, y + 7, z + dz, bone.key);
      ctx.fillBox(edge - s, y + 7, z + dz, edge - s, y + 9, z + dz, bone.key);
      ctx.fillBox(edge - 2 * s, y + 9, z + dz, x + s, y + 10, z + dz, bone.key);
      ctx.setBlock(x + s * 3, y + 1, z + dz, flame.key);
    }
  }
  ctx.addMarker({ type: 'soul_fossil', x, y: y + 1, z });
  // Regular night-monster rolls only run in the Overworld.
  ctx.addMarker({ type: 'mob_pack', x, y: y + 1, z: z + 3, data: { mobType: 'skeleton', count: 2 } });
}

function valley(ctx: StructureContext, x: number, z: number, floor: Floor) {
  const lake = (ctx.chunkX + ctx.chunkZ) % 3 === 0;
  const lavaY = Math.max(31, floor(x, z) - 1);
  for (let i = -8; i < 8; i++)
    for (let j = -8; j < 8; j++) {
      const tx = x + i, tz = z + j, y = floor(tx, tz);
      if (Math.hypot(tx - landing.x, tz - landing.z) < 4) continue;
      const patch = ctx.noise2D(tx / 6, tz / 6);
      if (lake && i * i + 1.6 * j * j < 19 + patch * 5) {
        terrace(ctx, tx, lavaY, tz, 'blackstone', floor);
        ctx.setBlock(tx, lavaY, tz, 'lava');
      } else if (y > 31) {
        ctx.setBlock(tx, y, tz, patch < 0 ? 'soul_sand' : soil.key);
        if (patch > 0.28 && ctx.rng() < 0.23) ctx.setBlock(tx, y + 1, tz, flame.key);
      }
    }
  const height = 8 + Math.floor(ctx.rng() * 12);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const tx = x + 5 + i, tz = z - 5 + j;
      const top = Math.max(32, floor(tx, tz)) + height - 3 * (Math.abs(i) + Math.abs(j));
      ctx.fillBox(tx, floor(tx, tz), tz, tx, top, tz, 'blackstone');
    }
}

export function fixedFeature(ctx: StructureContext) {
  return clearing(ctx, 'nether', landing, soil.key, (ctx, x, y, z) => {
    fossil(ctx, x, y, z);
    ctx.fillBox(x - 2, y - 9, z, x, y - 9, z, 'ancient_debris');
  }, valley);
}

const biome: BiomeDefinition = {
  id: 'soul_sand_valley', name: '영혼 모래 골짜기', englishName: 'Soul Sand Valley', dimension: 'nether',
  description: '푸른 불꽃을 따라 거대한 뼈 아치를 지나고 흑암 기둥 밑에서 고대 잔해를 찾는다.',
  previewColor: '#4c798a', landmarkCoord: landing,
  landmarkChunkRadius: 1,
  climate: { temperature: -0.45, humidity: -0.55, continentalness: 0.35, weight: 1.2 },
  atmosphere: {
    skyColor: '#1a3240', fogColor: '#254252', fogNear: 8, fogFar: 82,
    ambientColor: '#87d7e5', ambientIntensity: 0.69, sunColor: '#9de9ff', sunIntensity: 0.25,
    particleStyle: 'ash', particleColor: '#83dae9', ambientSound: 'nether_wastes'
  },
  customTiles: [soil, bone, marrow, flame],
  customBlocks: [
    block(soil, '영혼 흙', 'dirt', 0.6),
    block(bone, '뼈 블록', 'stone', 2, {
      dropItem: 'bone', dropCount: 3, faces: { top: marrow.key, bottom: marrow.key, side: bone.key }
    }),
    block(flame, '영혼 불꽃', 'nether', 0, {
      shape: 'cross', solid: false, opaque: false, lightEmission: 12, contactDamage: 2, dropItem: null
    })
  ],
  surface: {
    topBlock: 'soul_sand', subBlock: 'soul_soil', subDepth: 5, stoneBlock: 'netherrack',
    baseHeight: 41, heightAmplitude: 17, detailAmplitude: 2, frequency: 0.029, ceilingHeight: 112,
    fluidBlock: 'lava', fluidLevel: 31, caveDensity: 0.24,
    ores: [{ blockKey: 'ancient_debris', minY: 8, maxY: 26, veinsPerChunk: 4, veinSize: 3 }]
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16 + 8, z = ctx.chunkZ * 16 + 8;
    if (ctx.chunkX % 4 === 0 && ctx.chunkZ % 4 === 0)
      site(ctx, x, Math.max(32, ctx.getSurfaceY(x, z)), z, soil.key, fossil);
    else valley(ctx, x, z, ctx.getSurfaceY);
  },
  spawns: [
    { mobType: 'ghast', weight: 3, minPack: 1, maxPack: 1, maxPerArea: 3, minDifficulty: 'easy' },
    { mobType: 'skeleton', weight: 8, minPack: 2, maxPack: 4, maxPerArea: 10, minDifficulty: 'easy' },
    { mobType: 'enderman', weight: 2, minPack: 1, maxPack: 2, maxPerArea: 4, minDifficulty: 'easy' }
  ]
};
export default biome;
