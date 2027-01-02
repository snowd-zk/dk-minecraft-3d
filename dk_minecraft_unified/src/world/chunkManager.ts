import * as THREE from 'three';
import {
  CHUNK_HEIGHT as H,
  CHUNK_SIZE as S,
  CORE_BLOCKS as B,
  DIFFICULTY_RANK as rank,
  SEA_LEVEL,
  NETHER_LAVA_LEVEL
} from '../core/contracts';
import type {
  Difficulty,
  MobSpawnRule,
  BiomeDefinition,
  BiomeId,
  BlockId,
  BlockKey,
  DimensionId,
  StructureContext,
  WorldAccess,
  WorldMarker,
  WorldSaveSnapshot,
  Vec3
} from '../core/contracts';
import { ValueNoise2D, ValueNoise3D, mulberry32, hash2i } from '../core/noise';
import { BlockRegistry } from '../core/registries';
import type { TextureAtlasBuilder } from '../textures/atlasBuilder';
import { BiomeRegistry, DimensionRegistry } from './biomeRegistry';
import { canSpawnNightMonster, isNightMonster } from './nightSpawning';
import { Chunk } from './chunk';
import { LightEngine } from './lightEngine';
import { ChunkMesher } from './chunkMesher';

type Edits = WorldSaveSnapshot['edits'];
type Write = [number, number];
type Decoration = { writes: Map<string, Map<number, Write>>; markers: WorldMarker[] };
type Terrain = { blocks: Uint16Array; heights: Int16Array; biomes: Set<BiomeDefinition> };
/** The entity layer owns live counts and creates the pack. Called once per loaded chunk. */
export interface SpawnAdapter {
  /** GameApp rolls these near the player on a timer instead of once per streamed chunk. */
  deferNightSpawns?: boolean;
  timeOfDay: () => 'day' | 'night';
  difficulty: () => Difficulty;
  countNearby: (mobType: string, position: Vec3, dimension: DimensionId) => number;
  spawnPack: (rule: MobSpawnRule, count: number, position: Vec3, dimension: DimensionId) => void;
}
export interface ChunkManagerOptions {
  mobs?: SpawnAdapter;
  /** Origin chunks to replay for large structures. One covers adjacent trees. */
  structureRadius?: number;
  blocks: BlockRegistry;
  biomes: BiomeRegistry;
  dimensions?: DimensionRegistry;
  dimension?: DimensionId;
  seed?: number;
  maxChunks?: number;
  scene?: THREE.Object3D;
  atlas?: TextureAtlasBuilder;
  materialOpaque?: THREE.Material;
  materialTranslucent?: THREE.Material;
}
const key = (cx: number, cz: number) => cx + ',' + cz;
const sector = (x: number) => Math.floor(x / S);
const local = (x: number, y: number, z: number) => Chunk.index(Math.floor(x) & 15, y, Math.floor(z) & 15);
const column = (x: number, z: number) => (Math.floor(x) & 15) + (Math.floor(z) & 15) * S;
const cache = <T>(map: Map<string, T>, k: string, value: T, max: number) => {
  map.delete(k);
  map.set(k, value);
  if (map.size > max) map.delete(map.keys().next().value!);
  return value;
};
function placeBiomeTree(
  ctx: StructureContext,
  x: number,
  y: number,
  z: number,
  kind: 'spruce' | 'cherry' | 'palm'
) {
  const log = ctx.resolveBlockId(kind + '_log') || B.OAK_LOG;
  const leaves = ctx.resolveBlockId(kind + '_leaves') || B.OAK_LEAVES;
  const h = (kind === 'spruce' ? 7 : 5) + Math.floor(ctx.rng() * 2);
  if (y < 0 || y + h + 1 >= H) return;
  const bend = kind === 'palm' ? (ctx.rng() < 0.5 ? -1 : 1) : 0;
  const trunk: Vec3[] = [];
  let cx = x;
  for (let j = 0; j < h; j++) {
    trunk.push({ x: cx, y: y + j, z });
    if (bend && (j === 1 || j === 3)) {
      cx += bend;
      trunk.push({ x: cx, y: y + j, z });
    }
  }
  // Check the entire trunk first so an obstruction cannot leave a floating crown.
  if (trunk.some((p) => ctx.getBlock(p.x, p.y, p.z))) return;
  for (const p of trunk) ctx.setBlock(p.x, p.y, p.z, log);

  const put = (dx: number, dy: number, dz: number, id = leaves) => {
    if (!ctx.getBlock(cx + dx, y + h + dy, z + dz)) ctx.setBlock(cx + dx, y + h + dy, z + dz, id);
  };
  if (kind === 'palm') {
    put(0, 0, 0);
    put(0, 1, 0);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const length = dx && dz ? 2 : 3;
        for (let i = 1; i <= length; i++) put(dx * i, 0, dz * i);
        put(dx * length, -1, dz * length);
      }
    return;
  }
  if (kind === 'cherry') {
    for (const side of [-1, 1]) {
      put(side, -2, 0, log);
      put(side * 2, -1, 0, log);
    }
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        const d = dx * dx + dz * dz;
        if (d > 13) continue;
        put(dx, -1, dz);
        put(dx, 0, dz);
        if (d <= 6) put(dx, 1, dz);
        if (d >= 9 && ctx.rng() < 0.35) put(dx, -2, dz);
      }
    return;
  }
  const snow =
    ctx.resolveBlockId('snow_layer') || ctx.resolveBlockId('snow') || ctx.resolveBlockId('snow_block');
  const frosted = ctx.resolveBlockId('snowy_spruce_leaves') || leaves;
  // Work down from the tip, leaving snow only on exposed branches.
  for (const [level, radius] of [0, 1, 1, 2, 1, 3].entries())
    for (let dx = -radius; dx <= radius; dx++)
      for (let dz = -radius; dz <= radius; dz++) {
        if (dx * dx + dz * dz > radius * radius + 1 || ctx.getBlock(cx + dx, y + h - level, z + dz)) continue;
        const exposed = !ctx.getBlock(cx + dx, y + h - level + 1, z + dz);
        put(dx, -level, dz, exposed ? frosted : leaves);
        if (snow && exposed) put(dx, 1 - level, dz, snow);
      }
}

export class ChunkManager implements WorldAccess {
  dimension: DimensionId;
  seed: number;
  readonly chunks = new Map<string, Chunk>();
  readonly maxChunks: number;
  readonly blocks: BlockRegistry;
  readonly biomes: BiomeRegistry;
  readonly dimensions: DimensionRegistry;
  private terrain = new Map<string, Terrain>();
  private decorations = new Map<string, Decoration>();
  private edits: Edits = Object.create(null);
  private byChunk = new Map<string, Map<number, Write>>();
  private indexEdit(x: number, y: number, z: number, id: number, m: number) {
    const k = key(sector(x), sector(z));
    let chunk = this.byChunk.get(k);
    if (!chunk) this.byChunk.set(k, (chunk = new Map()));
    chunk.set(local(x, y, z), [id, m]);
  }
  private reindex() {
    this.byChunk.clear();
    for (const [pos, [id, m]] of Object.entries(this.edits[this.dimension] ?? {})) {
      const [x, y, z] = pos.split(',').map(Number);
      this.indexEdit(x, y, z, id, m);
    }
  }
  private removed = new Set<string>();
  private markerIndex = 0;
  private userMarkers = new Map<string, WorldMarker[]>();
  private light = new LightEngine();
  private mesher = new ChunkMesher();
  private editedChunks = new Set<Chunk>();
  private brokenChunks = new Set<Chunk>();
  private noise: ValueNoise2D;
  private caves: ValueNoise3D;
  private options: ChunkManagerOptions;
  private owned: THREE.Material[] = [];
  constructor(options: ChunkManagerOptions);
  constructor(
    blocks: BlockRegistry,
    biomes: BiomeRegistry,
    dimensions?: DimensionRegistry,
    seed?: number,
    dimension?: DimensionId,
    maxChunks?: number
  );
  constructor(
    options: ChunkManagerOptions | BlockRegistry,
    biomes?: BiomeRegistry,
    dimensions?: DimensionRegistry,
    seed = 1,
    dimension: DimensionId = 'overworld',
    maxChunks = 196
  ) {
    const o = (this.options =
      options instanceof BlockRegistry
        ? { blocks: options, biomes: biomes!, dimensions, seed, dimension, maxChunks }
        : { ...options });
    this.blocks = o.blocks;
    this.biomes = o.biomes;
    this.dimensions = o.dimensions ?? new DimensionRegistry();
    this.dimension = o.dimension ?? 'overworld';
    this.seed = o.seed ?? 1;
    this.maxChunks = Math.max(1, Math.floor(o.maxChunks ?? 196));
    this.noise = new ValueNoise2D(this.seed);
    this.caves = new ValueNoise3D(this.seed ^ 0x9ab7);
    if (o.atlas && (!o.materialOpaque || !o.materialTranslucent)) {
      const map = o.atlas.buildAtlas();
      if (!o.materialOpaque)
        this.owned.push(
          (o.materialOpaque = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.45 }))
        );
      if (!o.materialTranslucent)
        this.owned.push(
          (o.materialTranslucent = new THREE.MeshLambertMaterial({
            map,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            alphaTest: 0.02
          }))
        );
    }
  }
  getChunk(cx: number, cz: number) {
    return this.chunks.get(key(cx, cz));
  }
  getBiomeAt(x: number, z: number) {
    return this.biomes.localBiomeAt(this.dimension, x, z, this.seed);
  }
  private terrainBiomeAt(x: number, z: number) {
    return this.biomes.pickBiomeAt(this.dimension, x, z, this.seed);
  }
  getSpawnRulesAt(x: number, z: number) {
    return this.getBiomeAt(x, z).spawns;
  }
  private spawn(c: Chunk, adapter: SpawnAdapter) {
    const random = mulberry32(hash2i(c.cx, c.cz, this.seed ^ 0x1a73));
    const time = adapter.timeOfDay(),
      difficulty = adapter.difficulty();
    for (let attempt = 0; attempt < 6; attempt++) {
      const x = c.cx * S + Math.floor(random() * S),
        z = c.cz * S + Math.floor(random() * S);
      const ground = this.getSurfaceY(x, z);
      const feet = this.getBlock(x, ground + 1, z);
      const water = feet === B.WATER;
      if (
        ground < 0 ||
        ground >= H - 2 ||
        (feet !== B.AIR && !water) ||
        this.blocks.get(this.getBlock(x, ground, z)).contactDamage
      )
        continue;
      const point = { x: x + 0.5, y: ground + 1, z: z + 0.5 };
      const rules = this.getSpawnRulesAt(x, z).filter(
        (r) =>
          !!r.aquatic === water &&
          r.weight > 0 &&
          (!r.timeOfDay || r.timeOfDay === 'any' || r.timeOfDay === time) &&
          rank[difficulty] >= rank[r.minDifficulty ?? 'peaceful'] &&
          (!isNightMonster(r.mobType) ||
            (!adapter.deferNightSpawns &&
              difficulty !== 'peaceful' &&
              canSpawnNightMonster(this, this.blocks, point, time === 'night')))
      );
      let draw = random() * rules.reduce((n, r) => n + r.weight, 0);
      const rule = rules.find((r) => (draw -= r.weight) < 0);
      if (!rule) continue;
      const available = rule.maxPerArea - adapter.countNearby(rule.mobType, point, this.dimension);
      if (available < rule.minPack) continue;
      const count =
        rule.minPack + Math.floor(random() * (Math.min(available, rule.maxPack) - rule.minPack + 1));
      // The spawn adapter lays packs out in pairs. Check every swimmer,
      // including the second block of headroom and chunk boundaries.
      if (water) {
        let fits = true;
        for (let i = 0; i < count; i++) {
          const px = x + (i % 2), pz = z + Math.floor(i / 2);
          if (this.getBlock(px, ground + 1, pz) !== B.WATER || this.getBlock(px, ground + 2, pz) !== B.WATER) {
            fits = false;
            break;
          }
        }
        if (!fits) continue;
      }
      if (isNightMonster(rule.mobType)) {
        for (let i = 0; i < count; i++) {
          const p = { ...point, x: point.x + (i % 2), z: point.z + Math.floor(i / 2) };
          if (canSpawnNightMonster(this, this.blocks, p, time === 'night'))
            adapter.spawnPack(rule, 1, p, this.dimension);
        }
      } else adapter.spawnPack(rule, count, point, this.dimension);
      return;
    }
  }
  get voidRescueY() {
    return this.dimensions.get(this.dimension)?.voidRescueY ?? -5;
  }
  get hasSkyLight() {
    return this.dimensions.get(this.dimension)?.hasSkyLight ?? this.dimension === 'overworld';
  }
  private sample = (x: number, z: number) => this.noise.noise(x, z);
  private height(b: BiomeDefinition, x: number, z: number) {
    if (b.computeHeight) return b.computeHeight(x, z, this.sample, this.seed);
    const s = b.surface,
      f = s.frequency ?? 0.012;
    return (
      s.baseHeight +
      s.heightAmplitude * this.noise.fbm(x * f, z * f, 4) +
      (s.detailAmplitude ?? 0) * this.noise.noise(x * f * 5, z * f * 5)
    );
  }
  private raw(cx: number, cz: number): Terrain {
    const k = key(cx, cz),
      old = this.terrain.get(k),
      limit = this.maxChunks + 48;
    if (old) return cache(this.terrain, k, old, limit);
    const blocks = new Uint16Array(H * S * S),
      heights = new Int16Array(S * S).fill(-1),
      biomes = new Set<BiomeDefinition>();
    const def = this.dimensions.get(this.dimension);
    const lattice = Array.from({ length: 4 }, (_, i) =>
      this.terrainBiomeAt(cx * S + (i % 2) * S, cz * S + Math.floor(i / 2) * S)
    );
    const id = (s: BlockKey) => this.blocks.resolveId(s);
    const smooth = (n: number) => n * n * (3 - 2 * n);
    for (let z = 0; z < S; z++)
      for (let x = 0; x < S; x++) {
        const wx = cx * S + x,
          wz = cz * S + z,
          b = this.terrainBiomeAt(wx, wz),
          s = b.surface;
        biomes.add(b);
        let h = this.height(b, wx, wz);
        if (h === null || h < 0) continue;
        // Interpolate terrain functions at the same coordinates. Preserve explicit void edges.
        if (!b.computeHeight && lattice.some((other) => other !== b)) {
          const u = smooth(x / S),
            v = smooth(z / S),
            original = h;
          const sample = (i: number) =>
            lattice[i] === b ? original : (this.height(lattice[i], wx, wz) ?? original);
          h = (1 - v) * ((1 - u) * sample(0) + u * sample(1)) + v * ((1 - u) * sample(2) + u * sample(3));
        }
        const roof =
          s.ceilingHeight ??
          (def?.hasCeiling || this.dimension === 'nether' ? (def?.ceilingY ?? 112) : undefined);
        const top = (heights[column(x, z)] = Math.max(
          0,
          Math.min(H - 2, Math.floor(h), roof === undefined ? H - 2 : roof - 4)
        ));
        const fluid = s.fluidBlock ? id(s.fluidBlock) : 0,
          level = fluid
            ? (s.fluidLevel ?? (this.dimension === 'nether' ? NETHER_LAVA_LEVEL : SEA_LEVEL))
            : -1;
        const surface = id(top < level && s.underwaterBlock ? s.underwaterBlock : s.topBlock),
          sub = id(s.subBlock),
          stone = id(s.stoneBlock);
        const density = Math.min(1, Math.max(0, s.caveDensity ?? 0.14));
        const floating =
          this.dimension === 'end' ||
          (b.computeHeight !== undefined && this.dimension !== 'overworld' && !roof);
        const bottom = floating
          ? Math.max(1, top - 7 - Math.round(6 * (1 + this.sample(wx / 20, wz / 20))))
          : 0;
        for (let y = bottom; y <= top; y++) {
          let value = y === 0 ? B.BEDROCK : y === top ? surface : y >= top - (s.subDepth ?? 3) ? sub : stone;
          if (
            density &&
            y > 3 &&
            y < top - 3 &&
            this.caves.fbm3(wx / 17, y / 10, wz / 17, 2) > 0.67 - density * 0.78
          )
            value = fluid === B.LAVA && y <= level ? fluid : 0;
          blocks[local(x, y, z)] = value;
        }
        for (let y = top + 1; y <= Math.min(H - 1, level); y++) blocks[local(x, y, z)] = fluid;
        if (roof !== undefined) {
          const base = Math.max(top + 3, Math.floor(roof + this.sample(wx / 13, wz / 13) * 7));
          for (let y = base; y < H; y++) blocks[local(x, y, z)] = y === H - 1 ? B.BEDROCK : stone;
        }
      }
    const rng = mulberry32(hash2i(cx, cz, this.seed ^ 1919));
    for (const b of biomes)
      for (const rule of b.surface.ores ?? []) {
        const ore = id(rule.blockKey),
          replace = id(rule.replaceBlockKey ?? b.surface.stoneBlock);
        if (!ore || !replace) continue;
        for (let j = 0; j < rule.veinsPerChunk; j++) {
          let x = Math.floor(rng() * S),
            z = Math.floor(rng() * S),
            y = rule.minY + Math.floor(rng() * (rule.maxY - rule.minY + 1));
          if (this.terrainBiomeAt(cx * S + x, cz * S + z) !== b) continue;
          for (let t = 0; t < rule.veinSize; t++) {
            if (y >= 0 && y < H && blocks[local(x, y, z)] === replace) blocks[local(x, y, z)] = ore;
            const step = Math.floor(rng() * 6);
            x = Math.max(0, Math.min(15, x + Number(step === 0) - Number(step === 1)));
            z = Math.max(0, Math.min(15, z + Number(step === 2) - Number(step === 3)));
            y = Math.max(rule.minY, Math.min(rule.maxY, y + Number(step === 4) - Number(step === 5)));
          }
        }
      }
    return cache(this.terrain, k, { blocks, heights, biomes }, limit);
  }
  // Each decorator reads immutable terrain plus its own writes, never partially loaded neighbors.
  private decorate(cx: number, cz: number): Decoration {
    const k = key(cx, cz),
      previous = this.decorations.get(k),
      limit = this.maxChunks + 64;
    if (previous) return cache(this.decorations, k, previous, limit);
    const result: Decoration = { writes: new Map(), markers: [] };
    const raw = (x: number, z: number) => this.raw(sector(x), sector(z));
    const get = (x: number, y: number, z: number) =>
      result.writes.get(key(sector(x), sector(z)))?.get(local(x, y, z));
    const resolve = (v: number | string) => (typeof v === 'number' ? v : this.blocks.resolveId(v));
    const set: StructureContext['setBlock'] = (x, y, z, v, m = 0) => {
      if (y < 0 || y >= H) return;
      const target = key(sector(x), sector(z));
      let map = result.writes.get(target);
      if (!map) result.writes.set(target, (map = new Map()));
      map.set(local(x, Math.floor(y), z), [resolve(v), m]);
    };
    const rng = mulberry32(hash2i(cx, cz, this.seed ^ 0x4c02));
    const ctx: StructureContext = {
      dimension: this.dimension,
      chunkX: cx,
      chunkZ: cz,
      worldSeed: this.seed,
      rng,
      noise2D: this.sample,
      noise3D: this.caves.noise.bind(this.caves),
      resolveBlockId: resolve,
      getBlock: (x, y, z) => get(x, y, z)?.[0] ?? raw(x, z).blocks[local(x, y, z)] ?? 0,
      setBlock: set,
      setMeta: (x, y, z, m) => set(x, y, z, ctx.getBlock(x, y, z), m),
      getSurfaceY: (x, z) => raw(x, z).heights[column(x, z)],
      fillBox: (a, b, c, d, e, f, v, m) => {
        for (let x = Math.min(a, d); x <= Math.max(a, d); x++)
          for (let z = Math.min(c, f); z <= Math.max(c, f); z++)
            for (let y = Math.min(b, e); y <= Math.max(b, e); y++) set(x, y, z, v, m);
      },
      placeTree: (x, y, z, kind) => {
        if (kind === 'spruce' || kind === 'cherry' || kind === 'palm')
          return placeBiomeTree(ctx, x, y, z, kind);
        const fungus = kind === 'crimson_fungus' || kind === 'ember_cap',
          birch = kind === 'birch';
        const trunk = fungus ? B.CRIMSON_STEM : birch ? B.BIRCH_LOG : B.OAK_LOG;
        const leaf = fungus ? B.NETHER_WART_BLOCK : birch ? B.BIRCH_LEAVES : B.OAK_LEAVES;
        const h = 4 + Math.floor(rng() * 3);
        for (let j = 0; j < h; j++) set(x, y + j, z, trunk);
        for (let j = -2; j <= 1; j++)
          for (let u = -2; u <= 2; u++)
            for (let v = -2; v <= 2; v++) {
              if (u * u + v * v > (j === 1 ? 1 : 6) || ctx.getBlock(x + u, y + h + j, z + v)) continue;
              set(x + u, y + h + j, z + v, fungus && rng() < 0.14 ? B.SHROOMLIGHT : leaf);
            }
      },
      addMarker: (m) => {
        result.markers.push({
          ...m,
          dimension: this.dimension,
          id: [this.dimension, k, result.markers.length, m.type].join(':')
        });
      }
    };
    // A chunk has one structure owner, even when climate boundaries cross it.
    this.terrainBiomeAt(cx * S + S / 2, cz * S + S / 2).populateChunk?.(ctx);
    return cache(this.decorations, k, result, limit);
  }
  private markNeighbors(cx: number, cz: number) {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const c = this.getChunk(cx + dx, cz + dz);
        if (c) c.dirty = c.lightDirty = true;
      }
  }
  ensureChunk(cx: number, cz: number) {
    const k = key(cx, cz),
      old = this.chunks.get(k);
    if (old) return cache(this.chunks, k, old, this.maxChunks);
    const c = new Chunk(cx, cz);
    c.blocks.set(this.raw(cx, cz).blocks);
    // Replay adjacent origins in fixed order to retain trees crossing chunk seams.
    if (this.biomes.listByDimension(this.dimension).some((b) => b.populateChunk)) {
      const r = Math.max(1, Math.floor(this.options.structureRadius ?? 1));
      for (let i = cx - r; i <= cx + r; i++)
        for (let j = cz - r; j <= cz + r; j++) {
          const d = this.decorate(i, j);
          if (i === cx && j === cz) c.markers = d.markers.filter((m) => !this.removed.has(m.id));
          d.writes.get(k)?.forEach(([id, m], p) => {
            c.blocks[p] = id;
            c.meta[p] = m;
          });
        }
    }
    for (const m of this.userMarkers.get(this.dimension) ?? [])
      if (sector(m.x) === cx && sector(m.z) === cz) c.markers.push(m);
    this.byChunk.get(k)?.forEach(([id, m], p) => {
      c.blocks[p] = id;
      c.meta[p] = m;
    });
    if (this.chunks.size >= this.maxChunks) {
      const first = this.chunks.values().next().value!;
      this.chunks.delete(key(first.cx, first.cz));
      this.editedChunks.delete(first);
      this.brokenChunks.delete(first);
      first.dispose();
      this.markNeighbors(first.cx, first.cz);
    }
    this.chunks.set(k, c);
    this.markNeighbors(cx, cz);
    if (this.options.mobs) this.spawn(c, this.options.mobs);
    return c;
  }
  ensureChunksAround(x: number, z: number, radiusChunks = 3) {
    const r = Math.max(0, Math.min(Math.ceil(Math.sqrt(this.maxChunks)), Math.floor(radiusChunks))),
      coords: [number, number][] = [];
    const cx = sector(x),
      cz = sector(z);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) coords.push([dx, dz]);
    coords.sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d);
    const keep = coords.slice(0, this.maxChunks);
    // Touch survivors before allocating so a pan does not evict the overlap.
    for (const [a, b] of keep) if (this.getChunk(cx + a, cz + b)) this.ensureChunk(cx + a, cz + b);
    for (const [a, b] of keep.reverse()) this.ensureChunk(cx + a, cz + b);
  }
  getBlock(x: number, y: number, z: number) {
    if (y < 0 || y >= H) return 0;
    return this.getChunk(sector(x), sector(z))?.blocks[local(x, Math.floor(y), z)] ?? 0;
  }
  getMeta(x: number, y: number, z: number) {
    return this.getChunk(sector(x), sector(z))?.meta[local(x, Math.floor(y), z)] ?? 0;
  }
  setBlock(x: number, y: number, z: number, id: BlockId, meta = 0, markUserEdit = true) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (y < 0 || y >= H) return;
    const c = this.ensureChunk(sector(x), sector(z));
    c.setBlock(Math.floor(x) & 15, y, Math.floor(z) & 15, id, meta);
    this.light.invalidate(c);
    this.markNeighbors(c.cx, c.cz);
    this.editedChunks.delete(c);
    this.editedChunks.add(c);
    if (markUserEdit) {
      (this.edits[this.dimension] ??= Object.create(null))[[x, y, z].join(',')] = [id, meta & 255];
      this.indexEdit(x, y, z, id, meta & 255);
    }
  }
  setMeta(x: number, y: number, z: number, m: number) {
    this.ensureChunk(sector(x), sector(z));
    this.setBlock(x, y, z, this.getBlock(x, y, z), m);
  }
  getLight(x: number, y: number, z: number) {
    const c = this.getChunk(sector(x), sector(z)),
      i = local(x, Math.floor(y), z);
    // Spawning and a freshly placed torch can both precede the next mesh rebuild.
    if (c?.lightDirty) this.light.computeChunkLighting(c, this, this.blocks, this.hasSkyLight);
    const sky = c?.skyLight[i] ?? (y >= 0 && this.hasSkyLight ? 15 : 0),
      block = c?.blockLight[i] ?? 0;
    return { sky, block, combined: Math.max(sky, block) };
  }
  getSurfaceY(x: number, z: number) {
    const c = this.getChunk(sector(x), sector(z));
    if (!c) return this.raw(sector(x), sector(z)).heights[column(x, z)];
    const def = this.dimensions.get(this.dimension);
    const roof =
      this.terrainBiomeAt(x, z).surface.ceilingHeight ??
      (def?.hasCeiling || this.dimension === 'nether' ? (def?.ceilingY ?? 112) : undefined);
    const ceiling =
      roof === undefined
        ? H - 1
        : Math.max(
            this.raw(c.cx, c.cz).heights[column(x, z)],
            Math.floor(roof + this.sample(Math.floor(x) / 13, Math.floor(z) / 13) * 7) - 1
          );
    for (let y = Math.min(H - 1, ceiling); y >= 0; y--)
      if (this.blocks.isSolid(c.blocks[local(x, y, z)])) return y;
    return -1;
  }
  getMarkers(type?: WorldMarker['type']) {
    return [...this.chunks.values()].flatMap((c) => c.markers.filter((m) => !type || type === m.type));
  }
  addMarker(m: Omit<WorldMarker, 'id' | 'dimension'>) {
    const marker = { ...m, id: this.dimension + ':user:' + this.markerIndex++, dimension: this.dimension };
    this.ensureChunk(sector(m.x), sector(m.z)).markers.push(marker);
    const list = this.userMarkers.get(this.dimension) ?? [];
    list.push(marker);
    this.userMarkers.set(this.dimension, list);
    return marker;
  }
  removeMarker(id: string) {
    this.removed.add(id);
    const list = this.userMarkers.get(this.dimension);
    if (list)
      this.userMarkers.set(
        this.dimension,
        list.filter((m) => m.id !== id)
      );
    for (const c of this.chunks.values()) c.markers = c.markers.filter((m) => m.id !== id);
  }
  findBiomeCoordinates(id: BiomeId, fromX = 0, fromZ = 0): Vec3 | null {
    const p = this.biomes.findBiomeCoordinates(this.dimension, id, this.seed, fromX, fromZ);
    if (!p || this.biomes.get(id)?.landmarkCoord) return p;
    return { ...p, y: Math.max(this.getSurfaceY(p.x, p.z) + 1, p.y) };
  }
  private reset() {
    for (const c of this.chunks.values()) c.dispose();
    this.chunks.clear();
    this.editedChunks.clear();
    this.brokenChunks.clear();
    this.terrain.clear();
    this.decorations.clear();
  }
  setDimension(dim: DimensionId, seed = this.seed) {
    if (dim === this.dimension && seed === this.seed) return;
    this.reset();
    // Edits belong to the save slot across dimension-specific seeds. importEdits({}) starts a fresh layer.
    this.dimension = dim;
    this.seed = seed;
    this.reindex();
    this.noise = new ValueNoise2D(seed);
    this.caves = new ValueNoise3D(seed ^ 0x9ab7);
  }
  exportEdits(): Edits {
    return structuredClone(this.edits);
  }
  importEdits(edits: Edits) {
    const previous = [...this.chunks.values()];
    this.reset();
    this.edits = Object.assign(Object.create(null), structuredClone(edits));
    this.reindex();
    this.removed.clear();
    this.userMarkers.clear();
    for (const c of previous) this.ensureChunk(c.cx, c.cz);
  }
  // Secondary edits (e.g. decaying leaves) must not delay the mined cell or
  // the newly exposed faces in adjacent chunks at a seam.
  prioritizeBreak(x: number, y: number, z: number) {
    const include = (a: number, b: number) => {
      const c = this.getChunk(sector(a), sector(b));
      if (c) this.brokenChunks.add(c);
    };
    include(x, z);
    for (const d of [-1, 1]) {
      if (sector(x + d) !== sector(x) && this.getBlock(x + d, y, z)) include(x + d, z);
      if (sector(z + d) !== sector(z) && this.getBlock(x, y, z + d)) include(x, z + d);
    }
  }
  updateMeshes(budgetMs = 5) {
    if (budgetMs <= 0) return 0;
    const start = performance.now(),
      o = this.options;
    let built = 0;
    // Streaming touches the camera chunk every frame, independently of the edit order.
    // Finish the newest edit (including seam lighting) before budgeting background work.
    const pending = new Set([
      ...this.brokenChunks,
      ...[...this.editedChunks].reverse(),
      ...[...this.chunks.values()].reverse()
    ]);
    for (const c of pending) {
      const immediate = this.brokenChunks.delete(c) || (built === 0 && this.editedChunks.has(c));
      if (this.getChunk(c.cx, c.cz) !== c) {
        this.editedChunks.delete(c);
        continue;
      }
      if (!immediate && performance.now() - start >= budgetMs) break;
      this.editedChunks.delete(c);
      if (!c.dirty && !c.lightDirty) continue;
      if (c.lightDirty) this.light.computeChunkLighting(c, this, this.blocks, this.hasSkyLight);
      if (!o.atlas || !o.materialOpaque || !o.materialTranslucent) {
        c.dirty = false;
        continue;
      }
      // A boundary face reads light from the neighboring cell. Finish those
      // columns first, resuming on the next frame when the budget runs out.
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]) {
        if (!immediate && performance.now() - start >= budgetMs) return built;
        const other = this.getChunk(c.cx + dx, c.cz + dz);
        if (other?.lightDirty) this.light.computeChunkLighting(other, this, this.blocks, this.hasSkyLight);
      }
      if (!immediate && performance.now() - start >= budgetMs) break;
      this.mesher.buildChunkMeshes(c, this, this.blocks, o.atlas, o.materialOpaque, o.materialTranslucent);
      for (const mesh of [c.opaqueMesh, c.translucentMesh]) if (mesh) o.scene?.add(mesh);
      built++;
    }
    return built;
  }
  dispose() {
    this.reset();
    this.owned.forEach((m) => m.dispose());
    this.owned = [];
  }
}
