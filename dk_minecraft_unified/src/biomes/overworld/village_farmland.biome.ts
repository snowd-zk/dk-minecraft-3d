import type { BiomeDefinition, StructureContext, TradeOffer } from '../../core/contracts';
import { decorateFixed, levelColumn } from '../dimensions';

function cottage(ctx: StructureContext, x: number, y: number, z: number) {
  ctx.fillBox(x - 2, y, z - 2, x + 2, y + 3, z + 2, 'oak_planks');
  ctx.fillBox(x - 1, y + 1, z - 1, x + 1, y + 3, z + 1, 'air');
  for (const s of [-2, 2]) {
    for (const t of [-2, 2]) ctx.fillBox(x + s, y, z + t, x + s, y + 3, z + t, 'oak_log');
    ctx.setBlock(x + s, y + 2, z, 'glass');
  }
  for (let dx = -3; dx <= 3; dx++) {
    const h = y + 6 - Math.abs(dx);
    ctx.fillBox(x + dx, h, z - 3, x + dx, h, z + 3, 'oak_log');
    if (h > y + 4)
      for (const dz of [-2, 2]) ctx.fillBox(x + dx, y + 4, z + dz, x + dx, h - 1, z + dz, 'birch_planks');
  }
  ctx.setBlock(x, y + 1, z + 2, 'oak_door_bottom');
  ctx.setBlock(x, y + 2, z + 2, 'oak_door_top');
  ctx.setBlock(x - 1, y + 1, z - 1, 'bed_head');
  ctx.setBlock(x - 1, y + 1, z, 'bed_foot');
  ctx.setBlock(x + 1, y + 1, z - 1, 'crafting_table');
  ctx.setBlock(x + 1, y + 1, z, 'chest');
  ctx.setBlock(x + 1, y + 2, z - 1, 'torch');
}

const professions: TradeOffer['profession'][] = ['farmer', 'shepherd', 'carpenter', 'weaponsmith'];
const biome: BiomeDefinition = {
  id: 'village_farmland',
  name: '마을과 농경지',
  englishName: 'Village Farmland',
  dimension: 'overworld',
  description: '광장의 종을 울리고 수로 옆 밭에서 밀과 당근을 수확한다.',
  previewColor: '#d9b456',
  climate: { temperature: 0.62, humidity: 0.23, continentalness: 0.36, weight: 0.8 },
  atmosphere: {
    skyColor: '#82cafa',
    fogColor: '#f1e7c2',
    fogNear: 45,
    fogFar: 138,
    ambientColor: '#fff0c9',
    ambientIntensity: 0.79,
    sunColor: '#ffecaa',
    sunIntensity: 1.12,
    ambientSound: 'overworld_day'
  },
  surface: {
    topBlock: 'grass',
    subBlock: 'dirt',
    stoneBlock: 'stone',
    baseHeight: 51,
    heightAmplitude: 2,
    caveDensity: 0.08
  },
  populateChunk(ctx) {
    if (decorateFixed(ctx)) return;
    // Stagger villages so neighboring settlements always have a stretch of meadow.
    if ((ctx.chunkX + ctx.chunkZ) % 2 !== 0) return;
    const x = ctx.chunkX * 16 + 8,
      z = ctx.chunkZ * 16 + 8,
      y = ctx.getSurfaceY(x, z);
    for (let i = -8; i <= 7; i++)
      for (let j = -8; j <= 7; j++) {
        const path = Math.abs(j) <= 1 || Math.abs(i) <= 1 || (Math.abs(i) <= 3 && j === 2);
        levelColumn(ctx, x + i, y, z + j, path ? 'dirt_path' : 'grass');
      }
    for (const dx of [-4, 3]) cottage(ctx, x + dx, y, z - 5);
    ctx.setBlock(x, y + 1, z, 'bell');
    ctx.addMarker({ type: 'village_center', x, y: y + 1, z });
    professions.forEach((profession, i) => {
      ctx.addMarker({
        type: 'villager_spawn',
        x: x + (i % 2 ? 2 : -2),
        y: y + 1,
        z: z + (i < 2 ? -1 : 1),
        data: { profession, homeX: x + (i % 2 ? 3 : -4) + 0.5, homeZ: z - 4.5 }
      });
    });
    for (let i = -6; i <= 6; i++)
      for (let j = 3; j <= 7; j++) {
        const row = z + j;
        if (i === -2 || i === 3) ctx.setBlock(x + i, y, row, 'water');
        else {
          ctx.setBlock(x + i, y, row, 'farmland', 7);
          ctx.setBlock(x + i, y + 1, row, i < 0 ? 'wheat_crop' : 'carrot_crop', ctx.rng() < 0.55 ? 3 : 2);
        }
      }
  },
  spawns: [
    ...['zombie', 'skeleton', 'creeper'].map((mobType) => ({
      mobType,
      weight: 2,
      minPack: 1,
      maxPack: 2,
      maxPerArea: 4,
      timeOfDay: 'night' as const,
      minDifficulty: 'easy' as const
    })),
    ...['sheep', 'cow', 'pig', 'chicken'].map((mobType) => ({
      mobType,
      weight: 5,
      minPack: 2,
      maxPack: 4,
      maxPerArea: 12,
      timeOfDay: 'day' as const
    }))
  ]
};
export default biome;
