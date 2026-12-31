import type { BiomeDefinition, CustomBlockSpec, StructureContext, TileSpec } from '../../core/contracts';
import { decorateFixed } from '../dimensions';

function tile(key: string, baseColor: string, accent: string, stripe: number): TileSpec {
  return {
    key,
    baseColor,
    paint(ctx, size, rng) {
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = accent;
      for (let i = 0; i < 24; i++) {
        const x = Math.floor(rng() * size),
          y = Math.floor(rng() * size);
        ctx.fillRect(x, y, stripe === 1 ? 2 : 1, stripe);
      }
      if (key === 'ember_lantern') {
        ctx.fillStyle = '#ffb638';
        ctx.fillRect(2, 2, size - 4, size - 4);
        ctx.fillStyle = '#fff9b0';
        ctx.fillRect(6, 3, 4, 10);
        ctx.fillRect(3, 6, 10, 4);
      }
    }
  };
}
const cap = tile('ember_cap', '#b83121', '#ffad55', 1);
const stem = tile('ember_stem', '#714341', '#d17e56', 6);
const basalt = tile('ember_basalt', '#37334a', '#5d5473', 9);
const lantern = tile('ember_lantern', '#542038', '#a53c28', 2);

function cube(key: string, name: string, texture: TileSpec, lightEmission = 0): CustomBlockSpec {
  return {
    key,
    name,
    material: texture === basalt ? 'stone' : 'nether',
    shape: 'cube',
    solid: true,
    opaque: true,
    hardness: texture === basalt ? 4 : 1.2,
    preferredTool: texture === basalt ? 'pickaxe' : 'axe',
    lightEmission,
    mapColor: texture.baseColor,
    faces: { top: texture.key, bottom: texture.key, side: texture.key }
  };
}

function mushroom(ctx: StructureContext, x: number, y: number, z: number) {
  const top = y + 8 + Math.floor(ctx.rng() * 7);
  ctx.fillBox(x, y + 1, z, x, top, z, 'ember_stem_block');
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      const r = Math.hypot(i, j);
      if (r > 3.6) continue;
      const h = top + 1 - Math.floor(r / 1.5);
      ctx.fillBox(x + i, h, z + j, x + i, h + 1, z + j, 'ember_cap_block');
      if (r === 2) ctx.setBlock(x + i, h - 1, z + j, 'ember_lantern_block');
    }
}

const biome: BiomeDefinition = {
  id: 'emberland_depths',
  name: '불씨 지대 심층부',
  englishName: 'Emberland Depths',
  dimension: 'nether',
  description: '붉은갓 버섯과 육각 현무암 기둥 사이에서 별 씨앗을 찾는다.',
  previewColor: '#e06934',
  climate: { temperature: 0.58, humidity: -0.52, continentalness: 0.4, weight: 0.95 },
  atmosphere: {
    skyColor: '#261329',
    fogColor: '#623247',
    fogNear: 12,
    fogFar: 92,
    ambientColor: '#ffaf88',
    ambientIntensity: 0.69,
    sunColor: '#ffbc82',
    sunIntensity: 0.31,
    particleStyle: 'embers',
    particleColor: '#ffdf81',
    ambientSound: 'cavern'
  },
  customTiles: [cap, stem, basalt, lantern],
  customBlocks: [
    cube('ember_cap_block', '불씨 버섯 갓', cap, 3),
    cube('ember_stem_block', '불씨 버섯 자루', stem),
    cube('basalt_pillar', '현무암 기둥', basalt),
    { ...cube('ember_lantern_block', '불씨 등불', lantern, 15), dropItem: 'ember_shard' }
  ],
  customItems: [
    {
      id: 'ember_shard',
      name: '불씨 조각',
      category: 'material',
      maxStack: 64,
      iconTile: lantern.key,
      fuelSeconds: 24
    }
  ],
  surface: {
    topBlock: 'blackstone',
    subBlock: 'basalt_pillar',
    stoneBlock: 'netherrack',
    ceilingHeight: 112,
    baseHeight: 43,
    heightAmplitude: 9,
    frequency: 0.028,
    caveDensity: 0.32,
    fluidLevel: 31,
    fluidBlock: 'lava'
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    const x = ctx.chunkX * 16,
      z = ctx.chunkZ * 16;
    const y = ctx.getSurfaceY(x + 4, z + 5);
    if (y > 31) mushroom(ctx, x + 4, y, z + 5);
    const top = ctx.getSurfaceY(x + 11, z + 11) + 5 + Math.floor(ctx.rng() * 10);
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        // Rasterize the six edges of a hexagon on the voxel grid.
        if (Math.abs(i) + 2 * Math.abs(j) > 6) continue;
        const tx = x + 11 + i,
          tz = z + 11 + j;
        ctx.fillBox(tx, ctx.getSurfaceY(tx, tz), tz, tx, top, tz, 'basalt_pillar');
      }
    if (ctx.rng() < 0.35) {
      const sy = ctx.getSurfaceY(x + 5, z + 12);
      if (sy <= 31) return;
      ctx.setBlock(x + 5, sy + 1, z + 12, 'ember_lantern_block');
      ctx.addMarker({ type: 'star_seed', x: x + 5, y: sy + 2, z: z + 12, data: { itemId: 'star_seed' } });
    }
  },
  spawns: [
    { mobType: 'lanterntail', weight: 7, minPack: 1, maxPack: 3, maxPerArea: 10 },
    { mobType: 'magma_cube', weight: 2, minPack: 1, maxPack: 2, maxPerArea: 5, minDifficulty: 'easy' }
  ]
};
export default biome;
