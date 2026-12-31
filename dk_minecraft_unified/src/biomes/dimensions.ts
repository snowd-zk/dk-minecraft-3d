import type { DimensionDefinition, StructureContext } from '../core/contracts';
import type { DimensionRegistry } from '../world/biomeRegistry';

export const DIMENSIONS: DimensionDefinition[] = [
  {
    id: 'overworld',
    name: '오버월드',
    englishName: 'Overworld',
    hasDayNightCycle: true,
    hasSkyLight: true,
    hasCeiling: false,
    voidRescueY: -12,
    defaultSpawn: { x: 0, y: 54, z: 0 },
    defaultBiomeId: 'plains_sky',
    baseAtmosphere: {
      skyColor: '#79bfff',
      horizonColor: '#fbeed5',
      fogColor: '#cae5ff',
      fogNear: 42,
      fogFar: 150,
      ambientColor: '#fff6e5',
      ambientIntensity: 0.75,
      sunColor: '#fff1bf',
      sunIntensity: 1.1,
      ambientSound: 'overworld_day'
    }
  },
  {
    id: 'nether',
    name: '네더',
    englishName: 'Nether',
    hasDayNightCycle: false,
    hasSkyLight: false,
    hasCeiling: true,
    ceilingY: 112,
    voidRescueY: -8,
    defaultSpawn: { x: 0, y: 44, z: 0 },
    defaultBiomeId: 'crimson_forest',
    baseAtmosphere: {
      skyColor: '#3d101b',
      fogColor: '#822724',
      fogNear: 6,
      fogFar: 80,
      ambientColor: '#ff9270',
      ambientIntensity: 0.72,
      sunColor: '#ffb381',
      sunIntensity: 0.25,
      ambientSound: 'nether_wastes',
      particleStyle: 'ash'
    }
  },
  {
    id: 'end',
    name: '엔드',
    englishName: 'The End',
    hasDayNightCycle: false,
    hasSkyLight: true,
    hasCeiling: false,
    voidRescueY: 8,
    defaultSpawn: { x: 0, y: 66, z: 22 },
    defaultBiomeId: 'end_central_island',
    baseAtmosphere: {
      skyColor: '#100d1d',
      fogColor: '#30233f',
      fogNear: 48,
      fogFar: 146,
      ambientColor: '#e6d4ff',
      ambientIntensity: 0.8,
      sunColor: '#fff9cf',
      sunIntensity: 0.52,
      ambientSound: 'end_void',
      particleStyle: 'end_dust'
    }
  }
];

export function registerDefaultDimensions(registry: DimensionRegistry): void {
  for (const dimension of DIMENSIONS) registry.register(dimension);
}

// Climate selects the chunk owner independently of fixed warp coordinates.
// Look up optional features only at decoration time, after plugin initialization.
type Plugin = { fixedFeature?: (ctx: StructureContext) => boolean };
export function decorateFixed(ctx: StructureContext): boolean {
  const modules = import.meta.glob<Plugin>('./**/*.biome.ts', { eager: true });
  for (const plugin of Object.values(modules)) {
    if (plugin.fixedFeature?.(ctx)) return true;
  }
  return false;
}

// Bring one column to the requested floor, including shores and underwater sites.
export function levelColumn(ctx: StructureContext, x: number, y: number, z: number, block: string) {
  const ground = ctx.getSurfaceY(x, z);
  if (ground > y) ctx.fillBox(x, y + 1, z, x, ground, z, 'air');
  ctx.fillBox(x, Math.min(ground, y), z, x, y, z, block);
}
