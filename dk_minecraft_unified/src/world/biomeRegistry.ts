import type { BiomeDefinition, BiomeId, DimensionDefinition, DimensionId, Vec3 } from '../core/contracts';
import { CHUNK_SIZE, NETHER_LAVA_LEVEL, SEA_LEVEL } from '../core/contracts';
import { ValueNoise2D } from '../core/noise';
import type { BlockRegistry, ItemRegistry } from '../core/registries';
import type { TextureAtlasBuilder } from '../textures/atlasBuilder';

export class DimensionRegistry {
  private values = new Map<DimensionId, DimensionDefinition>();
  register(def: DimensionDefinition) {
    this.values.set(def.id, def);
  }
  get(id: DimensionId) {
    return this.values.get(id);
  }
  has(id: DimensionId) {
    return this.values.has(id);
  }
  listAll() {
    return [...this.values.values()];
  }
}
export class BiomeRegistry {
  private biomes = new Map<BiomeId, BiomeDefinition>();
  private groups = new Map<DimensionId, BiomeDefinition[]>();
  private fields: ValueNoise2D[] = [];
  register(b: BiomeDefinition, blocks?: BlockRegistry, items?: ItemRegistry, atlas?: TextureAtlasBuilder) {
    for (const tile of b.customTiles ?? []) atlas?.registerTile(tile);
    for (const spec of b.customBlocks ?? []) {
      const id = blocks?.registerCustomBlock(spec) ?? 0;
      items?.registerBlock(blocks?.get(id) ?? { ...spec, id });
    }
    for (const item of b.customItems ?? []) items?.registerCustomItem(item);
    this.biomes.set(b.id, b);
    this.groups.clear();
  }
  autoDiscover(blocks?: BlockRegistry, items?: ItemRegistry, atlas?: TextureAtlasBuilder) {
    const modules = import.meta.glob<{ default: BiomeDefinition }>('../biomes/**/*.biome.ts', {
      eager: true
    });
    const found = Object.keys(modules)
      .sort()
      .map((k) => modules[k].default);
    for (const biome of found) this.register(biome, blocks, items, atlas);
    return found;
  }
  get(id: BiomeId) {
    return this.biomes.get(id);
  }
  listAll() {
    return [...this.biomes.values()];
  }
  private group(dim: DimensionId) {
    let list = this.groups.get(dim);
    if (!list) {
      list = this.listAll().filter((b) => b.dimension === dim);
      this.groups.set(dim, list);
    }
    return list;
  }
  listByDimension(dim: DimensionId) {
    return this.group(dim).slice();
  }
  // Fixed decorations can span several climate cells. Preserve the original
  // seed-based terrain under edits and use the finished site for gameplay.
  localBiomeAt(dim: DimensionId, x: number, z: number, seed: number): BiomeDefinition {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    for (const biome of this.group(dim)) {
      const { landmarkCoord: site, landmarkChunkRadius: radius } = biome;
      if (!site || radius === undefined) continue;
      if (Math.abs(cx - Math.floor(site.x / CHUNK_SIZE)) <= radius &&
          Math.abs(cz - Math.floor(site.z / CHUNK_SIZE)) <= radius) return biome;
    }
    return this.pickBiomeAt(dim, x, z, seed);
  }
  pickBiomeAt(dim: DimensionId, x: number, z: number, seed: number): BiomeDefinition {
    const list = this.group(dim);
    if (!list.length) throw new Error('No biome registered for ' + dim);
    if (list.length === 1) return list[0];
    const center =
      dim === 'end'
        ? (list.find((b) => b.landmarkCoord?.x === 0 && b.landmarkCoord.z === 0) ??
          list.find((b) =>
            /^(the_end|end|end_main|end_center|end_central|end_island|end_main_island|central_island)$/.test(
              b.id
            )
          ))
        : undefined;
    if (center && x * x + z * z <= 160 * 160) return center;
    if (this.fields[0]?.seed !== seed)
      this.fields = [0, 1367, 3179, 8923].map((d) => new ValueNoise2D(seed + d));
    const [t, h, c, w] = this.fields;
    const temperature = t.fbm(x / 178, z / 178, 3) * 1.35,
      humidity = h.fbm(x / 142, z / 142, 3) * 1.35,
      continentalness = c.fbm(x / 230, z / 230, 3) * 1.35;
    let best = list[0],
      score = Infinity;
    for (const b of list) {
      if (b === center) continue;
      const p = b.climate;
      let d =
        (temperature - p.temperature) ** 2 +
        (humidity - p.humidity) ** 2 +
        (continentalness - p.continentalness) ** 2;
      if (p.weirdness !== undefined) d += (w.noise(x / 96, z / 96) - p.weirdness) ** 2;
      d /= Math.max(0.001, p.weight ?? 1);
      if (d < score) {
        best = b;
        score = d;
      }
    }
    return best;
  }
  findBiomeCoordinates(dim: DimensionId, id: BiomeId, seed: number, fromX = 0, fromZ = 0): Vec3 | null {
    const b = this.get(id);
    if (!b || b.dimension !== dim) return null;
    if (b.landmarkCoord) return { ...b.landmarkCoord };
    if (dim === 'end' && this.pickBiomeAt(dim, 0, 0, seed) === b && this.group(dim).length > 1) {
      fromX = 0;
      fromZ = 0;
    }
    const noise = new ValueNoise2D(seed);
    const sample = noise.noise.bind(noise);
    const check = (dx: number, dz: number) => {
      const x = Math.floor(fromX) + dx * 24,
        z = Math.floor(fromZ) + dz * 24;
      if (this.pickBiomeAt(dim, x, z, seed) !== b) return null;
      const s = b.surface;
      const h = b.computeHeight
        ? b.computeHeight(x, z, sample, seed)
        : s.baseHeight +
          s.heightAmplitude * noise.fbm(x * (s.frequency ?? 0.012), z * (s.frequency ?? 0.012));
      const level = s.fluidBlock ? (s.fluidLevel ?? (dim === 'nether' ? NETHER_LAVA_LEVEL : SEA_LEVEL)) : 0;
      return h === null || h < 0 ? null : { x, y: Math.floor(Math.max(h, level)) + 1, z };
    };
    let result = check(0, 0);
    for (let r = 1; r <= 96 && !result; r++)
      for (let i = -r; i < r && !result; i++)
        result = check(i, -r) ?? check(r, i) ?? check(-i, r) ?? check(-r, -i);
    return result;
  }
}
