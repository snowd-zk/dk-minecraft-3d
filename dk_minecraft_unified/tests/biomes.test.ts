import { registerChorusHarvest } from '../src/biomes/end/end_outer_islands.biome';
import { block, tile } from '../src/biomes/pixelTiles';
import { createEventBus } from '../src/core/eventBus';
import { describe, expect, it } from 'vitest';
import { DIMENSIONS, registerDefaultDimensions } from '../src/biomes/dimensions';
import { CORE_BLOCKS as B, type BiomeDefinition, type DimensionId } from '../src/core/contracts';
import { mulberry32, ValueNoise2D } from '../src/core/noise';
import { BlockRegistry, ItemRegistry } from '../src/core/registries';
import { TextureAtlasBuilder } from '../src/textures/atlasBuilder';
import { BiomeRegistry, DimensionRegistry } from '../src/world/biomeRegistry';
import { ChunkManager } from '../src/world/chunkManager';

const ids = {
  overworld: [
    'mountain_cavern', 'oak_birch_forest', 'plains_sky', 'village_farmland',
    'warm_coral_ocean', 'frozen_peaks', 'desert_pyramid', 'cherry_grove'
  ],
  nether: ['crimson_forest', 'emberland_depths', 'nether_wastes', 'soul_sand_valley'],
  end: ['end_central_island', 'end_outer_islands']
};

function setup() {
  const blocks = new BlockRegistry(),
    items = new ItemRegistry(blocks),
    atlas = new TextureAtlasBuilder();
  const biomes = new BiomeRegistry(),
    dimensions = new DimensionRegistry();
  registerDefaultDimensions(dimensions);
  const found = biomes.autoDiscover(blocks, items, atlas);
  function world(dimension: DimensionId, seed = 1, only?: string) {
    const registry = only ? new BiomeRegistry() : biomes;
    if (only) registry.register(biomes.get(only)!);
    return new ChunkManager({ dimension, dimensions, biomes: registry, blocks, seed });
  }
  return { blocks, items, atlas, biomes, dimensions, found, world };
}

describe('biome plugins', () => {
  it('discovers each file exactly once and resolves the fourteen built-in IDs by dimension', () => {
    const { dimensions, found, biomes, blocks } = setup();
    const files = Object.keys(import.meta.glob('../src/biomes/**/*.biome.ts'));
    expect(dimensions.listAll().map((d) => d.id)).toEqual(Object.keys(ids));
    expect(found).toHaveLength(files.length);
    expect(biomes.listAll()).toHaveLength(files.length);
    const baseline = new Set(Object.values(ids).flat());
    expect(found.filter((b) => baseline.has(b.id))).toHaveLength(14);
    for (const [dim, expected] of Object.entries(ids)) {
      expect(biomes.listByDimension(dim).map((b) => b.id)).toEqual(expect.arrayContaining(expected));
      expect(expected).toContain(dimensions.get(dim)!.defaultBiomeId);
    }
    for (const b of found) {
      expect(files).toContain(`../src/biomes/${b.dimension}/${b.id}.biome.ts`);
      if (b.computeHeight) {
        const noise = new ValueNoise2D(42);
        for (const offset of [-250, -52, -1, 0, 1, 52, 224, 260]) {
          const height = b.computeHeight(offset, 0, noise.noise.bind(noise), 42);
          expect(height === null || Number.isFinite(height)).toBe(true);
        }
      }
      const s = b.surface;
      for (const key of [
        s.topBlock,
        s.subBlock,
        s.stoneBlock,
        s.fluidBlock,
        s.underwaterBlock,
        ...(s.ores ?? []).map((o) => o.blockKey)
      ])
        if (key) expect(blocks.getByKey(key)).toBeDefined();
      for (const rule of b.spawns) {
        expect(rule.weight).toBeGreaterThan(0);
        expect(rule.minPack).toBeLessThanOrEqual(rule.maxPack);
        expect(rule.maxPack).toBeLessThanOrEqual(rule.maxPerArea);
      }
    }
  });

  it('registers Emberland blocks, atlas faces, block items and fuel without ID collisions', () => {
    const { blocks, items, atlas, biomes } = setup();
    const ember = biomes.get('emberland_depths')!;
    const keys = ['ember_cap_block', 'ember_stem_block', 'basalt_pillar', 'ember_lantern_block'];
    const allocated = keys.map((k) => blocks.resolveId(k));
    expect(new Set(allocated).size).toBe(4);
    for (const id of allocated) {
      expect(id).toBeGreaterThanOrEqual(200);
      const block = blocks.get(id);
      expect(items.findByBlockKey(block.key)?.placesBlockKey).toBe(block.key);
      for (const tile of Object.values(block.faces)) {
        expect(ember.customTiles?.some((t) => t.key === tile)).toBe(true);
        expect(atlas.getTileUV(tile)).not.toEqual(atlas.getTileUV('missing'));
      }
    }
    expect(items.get('ember_shard')?.fuelSeconds).toBe(24);
    expect(blocks.getByKey('ember_lantern_block')?.dropItem).toBe('ember_shard');
    biomes.autoDiscover(blocks, items, atlas);
    expect(keys.map((k) => blocks.resolveId(k))).toEqual(allocated);
    atlas.dispose();
  });

  it.each(DIMENSIONS)('generates finite terrain and a clear landing in $id', (d) => {
    const { world, blocks } = setup();
    for (const seed of [1, 42, 2026]) {
      const w = world(d.id, seed);
      const { x, y, z } = d.defaultSpawn;
      const chunk = w.ensureChunk(Math.floor(x / 16), Math.floor(z / 16));
      expect(chunk.blocks.some((id) => id !== B.AIR)).toBe(true);
      expect(chunk.blocks.every((id) => blocks.get(id).id === id)).toBe(true);
      expect(blocks.isSolid(w.getBlock(x, y - 1, z))).toBe(true);
      expect(w.getBlock(x, y, z)).toBe(B.AIR);
      expect(w.getBlock(x, y + 1, z)).toBe(B.AIR);
      for (let i = 0; i < 16; i++) expect(Number.isFinite(w.getSurfaceY(x + i, z))).toBe(true);
      for (const m of chunk.markers) expect([m.x, m.y, m.z].every(Number.isFinite)).toBe(true);
      w.dispose();
    }
  });

  it('keeps eight crystals, cages, fountain and gateway stable across chunk load orders', () => {
    const { world } = setup();
    const w = world('end'),
      reversed = world('end');
    w.ensureChunksAround(0, 0, 3);
    for (const c of [...w.chunks.values()].reverse()) reversed.ensureChunk(c.cx, c.cz);
    const crystals = w.getMarkers('end_crystal');
    expect(crystals).toHaveLength(8);
    expect(new Set(crystals.map((m) => m.id)).size).toBe(8);
    expect(crystals.filter((m) => m.data?.caged)).toHaveLength(2);
    for (const { x, y, z, data } of crystals) {
      expect(Math.round(Math.hypot(x, z))).toBe(34);
      expect(w.getBlock(x, y - 2, z)).toBe(B.OBSIDIAN);
      if (data?.caged) expect(w.getBlock(x + 2, y, z)).toBe(B.IRON_BARS);
    }
    expect(w.getMarkers('dragon_fountain')).toHaveLength(1);
    expect(w.getBlock(0, 64, 0)).toBe(B.BEDROCK);
    expect(w.getMarkers('end_gateway')).toMatchObject([{ x: 44, z: 0 }]);
    expect(w.getBlock(44, w.getMarkers('end_gateway')[0].y, 0)).toBe(B.END_GATEWAY);
    for (const c of w.chunks.values()) {
      const other = reversed.getChunk(c.cx, c.cz)!;
      expect(c.markers).toEqual(other.markers);
      expect(c.blocks.every((value, i) => value === other.blocks[i])).toBe(true);
    }
  });

  it('keeps the void open and generates a floating city, chorus plants and a ship across the seam', () => {
    const w = setup().world('end');
    expect(w.getBiomeAt(160, 0).id).toBe('end_central_island');
    expect(w.getBiomeAt(161, 0).id).toBe('end_outer_islands');
    expect(w.getSurfaceY(52, 0)).toBeGreaterThan(0);
    for (const x of [53, 120, 160, 260]) expect(w.getSurfaceY(x, 0)).toBe(-1);
    expect(w.findBiomeCoordinates('end_outer_islands')).toEqual({ x: 224, y: 68, z: 0 });
    w.ensureChunksAround(224, 0, 1);
    expect(w.getBlock(224, 67, 0)).toBe(B.END_STONE);
    expect(w.getBlock(224, 68, 0)).toBe(B.AIR);
    expect(w.getBlock(224, 0, 0)).toBe(B.AIR);
    expect(w.getBlock(232, 80, 8)).toBe(B.GOLD_BLOCK);
    expect(w.getBlock(242, 85, 8)).toBe(B.CHEST);
    for (const id of [B.CHORUS_PLANT, B.CHORUS_FLOWER, B.PURPUR_PILLAR, B.MAGENTA_GLASS, B.END_ROD])
      expect([...w.chunks.values()].some((c) => c.blocks.includes(id))).toBe(true);
  });

  it('harvests a generated chorus tree from its root in creative mode without drops', () => {
    const w = setup().world('end');
    w.ensureChunksAround(224, 0, 1);
    const bus = createEventBus(),
      drops: string[] = [];
    bus.on('item:spawn_drop', (e) => drops.push(e.itemId));
    const stop = registerChorusHarvest(bus, w, () => 'creative');
    let cut = false;
    for (let x = 212; x < 236 && !cut; x++)
      for (let z = -10; z <= 10 && !cut; z++) {
        if (w.getBlock(x, 67, z) !== B.END_STONE || w.getBlock(x, 68, z) !== B.CHORUS_PLANT) continue;
        expect(w.getBlock(x, 69, z)).toBe(B.CHORUS_PLANT);
        w.setBlock(x, 68, z, B.AIR);
        bus.emit('block:broken', { dimension: 'end', x, y: 68, z, blockId: B.CHORUS_PLANT, byPlayer: true });
        for (let y = 69; y <= 75; y++) expect(w.getBlock(x, y, z)).toBe(B.AIR);
        cut = true;
      }
    expect(cut).toBe(true);
    expect(drops).toEqual([]);
    stop();
  });

  it('harvests only detached chorus branches and releases the event listener', () => {
    const w = setup().world('end');
    w.ensureChunk(14, 0);
    const bus = createEventBus(),
      drops: string[] = [];
    bus.on('item:spawn_drop', (e) => drops.push(e.itemId));
    const stop = registerChorusHarvest(bus, w, () => 'survival');
    for (let x = 224; x <= 227; x++)
      for (let z = 0; z <= 2; z++) for (let y = 68; y <= 73; y++) w.setBlock(x, y, z, B.AIR);
    for (let y = 68; y <= 71; y++) w.setBlock(225, y, 1, B.CHORUS_PLANT);
    w.setBlock(226, 71, 1, B.CHORUS_PLANT);
    w.setBlock(226, 72, 1, B.CHORUS_FLOWER);
    const cut = (y: number) => {
      w.setBlock(225, y, 1, B.AIR);
      bus.emit('block:broken', {
        dimension: 'end',
        x: 225,
        y,
        z: 1,
        blockId: B.CHORUS_PLANT,
        byPlayer: true
      });
    };
    cut(70);
    expect(w.getBlock(225, 69, 1)).toBe(B.CHORUS_PLANT);
    expect(w.getBlock(226, 72, 1)).toBe(B.AIR);
    expect(drops.sort()).toEqual(['chorus_flower', 'chorus_fruit', 'chorus_fruit']);
    stop();
    cut(68);
    expect(w.getBlock(225, 69, 1)).toBe(B.CHORUS_PLANT);
  });

  it('places the course, ruin and Nether landmarks even when the owner climate changes', () => {
    const { world } = setup();
    for (const seed of [1, 42, 2026]) {
      const w = world('overworld', seed);
      for (let i = 0; i < 5; i++) w.ensureChunk(0, i);
      expect(w.getMarkers('portal_ruin')).toHaveLength(1);
      expect(w.getBlock(11, 58, 3)).toBe(B.OBSIDIAN);
      expect(w.getBlock(12, 58, 3)).toBe(B.AIR);
      expect(w.getMarkers('sky_ring').map((m) => m.y)).toEqual([72, 76, 80, 84, 88]);
      for (const { x, y, z } of w.getMarkers('sky_ring')) {
        expect(w.getBlock(x, y, z)).toBe(B.AIR);
        expect(w.getBlock(x, y + 4, z)).toBe(B.GOLD_BLOCK);
      }
      w.setDimension('nether');
      for (const id of ['crimson_forest', 'nether_wastes']) {
        const { x, y, z } = w.findBiomeCoordinates(id)!;
        w.ensureChunk(Math.floor(x / 16), Math.floor(z / 16));
        expect(w.getBlock(x, y, z)).toBe(B.AIR);
        expect(w.getBlock(x, y - 1, z)).toBe(id === 'crimson_forest' ? B.CRIMSON_NYLIUM : B.BLACKSTONE);
      }
      expect(w.getMarkers('bastion')).toHaveLength(1);
      expect(w.getBlock(52, 47, 18)).toBe(B.GOLD_BLOCK);
      expect(w.getBlock(-24, 120, 0)).toBe(B.NETHERRACK);
    }
  });

  it('creates houses, four professions and irrigated crops in a climate-selected village', () => {
    const w = setup().world('overworld');
    const p = w.findBiomeCoordinates('village_farmland')!;
    expect(w.getBiomeAt(p.x, p.z).id).toBe('village_farmland');
    w.ensureChunksAround(p.x, p.z, 2);
    const center = w.getMarkers('village_center')[0];
    expect(center).toBeDefined();
    const { x, y, z } = center;
    const c = w.getChunk(Math.floor(x / 16), Math.floor(z / 16))!;
    expect(c.markers.filter((m) => m.type === 'villager_spawn').map((m) => m.data?.profession)).toEqual([
      'farmer',
      'shepherd',
      'carpenter',
      'weaponsmith'
    ]);
    expect(w.getBlock(x, y, z)).toBe(B.BELL);
    for (const id of [
      B.BED_HEAD,
      B.BED_FOOT,
      B.OAK_DOOR_TOP,
      B.OAK_DOOR_BOTTOM,
      B.GLASS,
      B.CHEST,
      B.CRAFTING_TABLE,
      B.FARMLAND,
      B.WHEAT_CROP,
      B.CARROT_CROP,
      B.WATER
    ])
      expect(c.blocks.includes(id)).toBe(true);
  });

  it('populates both forest species, the mine, Nether formations and star seeds', () => {
    const { world, blocks } = setup();
    const cases: [string, string, number[]][] = [
      ['overworld', 'oak_birch_forest', [B.BIRCH_LOG, B.OAK_LOG, B.CRAFTING_TABLE, B.OAK_FENCE]],
      ['overworld', 'mountain_cavern', [B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE, B.TORCH, B.CLAY]],
      ['nether', 'crimson_forest', [B.CRIMSON_STEM, B.SHROOMLIGHT, B.WEEPING_VINES, B.CRIMSON_FUNGUS]],
      ['nether', 'nether_wastes', [B.LAVA, B.GLOWSTONE, B.MAGMA_BLOCK, B.SOUL_SAND, B.ANCIENT_DEBRIS]],
      [
        'nether',
        'emberland_depths',
        ['ember_cap_block', 'ember_stem_block', 'basalt_pillar', 'ember_lantern_block'].map((k) =>
          blocks.resolveId(k)
        )
      ]
    ];
    for (const [dim, id, expected] of cases) {
      const w = world(dim, 42, id);
      w.ensureChunksAround(128, 128, 2);
      for (const block of expected)
        expect(
          [...w.chunks.values()].some((c) => c.blocks.includes(block)),
          id + ' ' + blocks.get(block).key
        ).toBe(true);
      if (id === 'emberland_depths') expect(w.getMarkers('star_seed').length).toBeGreaterThan(0);
      w.dispose();
    }
  });

  it('selects and locates a runtime fifteenth biome, generates its terrain and calls its spawn adapter', () => {
    const { blocks, dimensions, biomes, items, atlas } = setup();
    const seed = 221,
      x = 88,
      z = -88;
    const sample = (offset: number, scale: number) =>
      new ValueNoise2D(seed + offset).fbm(x / scale, z / scale, 3) * 1.35;
    const blossom = tile('peach_blossom_test', '#ffbcaa', draw => draw('#fff0de', 4, 4, 8, 8));
    const test: BiomeDefinition = {
      ...biomes.get('plains_sky')!,
      id: 'peach_grove_test',
      name: '복숭아꽃 숲 시험',
      englishName: 'Test Peach Grove',
      customTiles: [blossom],
      customBlocks: [block(blossom, '복숭아꽃 시험 블록', 'leaves', 0.3)],
      landmarkCoord: undefined,
      climate: {
        temperature: sample(0, 178),
        humidity: sample(1367, 142),
        continentalness: sample(3179, 230)
      },
      surface: {
        topBlock: 'wool_red',
        subBlock: 'dirt',
        stoneBlock: 'stone',
        baseHeight: 58,
        heightAmplitude: 0
      },
      computeHeight: () => 58,
      populateChunk(ctx) {
        ctx.setBlock(ctx.chunkX * 16 + 9, 59, ctx.chunkZ * 16 + 8, 'poppy');
        ctx.setBlock(ctx.chunkX * 16 + 10, 59, ctx.chunkZ * 16 + 8, blossom.key);
      },
      spawns: [{ mobType: 'sheep', weight: 1, minPack: 2, maxPack: 2, maxPerArea: 6 }]
    };
    const before = biomes.listByDimension('overworld');
    const count = biomes.listAll().length;
    const beforeIds = blocks.listAll().map(b => b.id);
    biomes.register(test, blocks, items, atlas);
    const blossomId = blocks.resolveId(blossom.key);
    expect(blossomId).toBeGreaterThanOrEqual(200);
    expect(beforeIds).not.toContain(blossomId);
    expect(items.findByBlockKey(blossom.key)?.iconTile).toBe(blossom.key);
    expect(atlas.getTileUV(blossom.key)).not.toEqual(atlas.getTileUV('missing'));
    expect(biomes.listAll()).toHaveLength(count + 1);
    expect(biomes.listByDimension('overworld')).toHaveLength(before.length + 1);
    expect(biomes.pickBiomeAt('overworld', x, z, seed)).toBe(test);
    const packs: string[] = [];
    const w = new ChunkManager({
      blocks,
      dimensions,
      biomes,
      seed,
      mobs: {
        timeOfDay: () => 'day',
        difficulty: () => 'peaceful',
        countNearby: () => 0,
        spawnPack: (rule, count) => packs.push(rule.mobType + count)
      }
    });
    expect(w.findBiomeCoordinates(test.id, x - 24, z)?.y).toBe(59);
    const p = w.findBiomeCoordinates(test.id)!;
    expect(w.getBiomeAt(p.x, p.z)).toBe(test);
    w.ensureChunk(5, -6);
    expect(w.getBlock(x, 58, z)).toBe(B.WOOL_RED);
    expect(w.getBlock(x + 1, 59, z)).toBe(B.POPPY);
    expect(w.getBlock(x + 2, 59, z)).toBe(blossomId);
    expect(packs).toEqual(['sheep2']);
    w.dispose();
    atlas.dispose();
  });
});

const additions = [
  {
    id: 'warm_coral_ocean', dimension: 'overworld', marker: 'ocean_monument',
    mobs: ['tropical_fish', 'squid', 'guardian'],
    keys: ['coral_pink', 'coral_blue', 'coral_yellow', 'kelp_block', 'sea_lantern', 'prismarine', 'prismarine_bricks', 'sponge']
  },
  {
    id: 'frozen_peaks', dimension: 'overworld', marker: 'igloo',
    mobs: ['polar_bear', 'snow_golem', 'skeleton', 'zombie'],
    keys: ['snow_block', 'ice_block', 'packed_ice', 'spruce_log', 'spruce_leaves', 'spruce_planks']
  },
  {
    id: 'desert_pyramid', dimension: 'overworld', marker: 'pyramid',
    mobs: ['zombie', 'skeleton', 'creeper'],
    keys: ['sandstone', 'chiseled_sandstone', 'cactus_block']
  },
  {
    id: 'cherry_grove', dimension: 'overworld', marker: 'cherry_shrine',
    mobs: ['bee', 'sheep', 'pig'],
    keys: ['cherry_log', 'cherry_leaves', 'cherry_planks', 'pink_petals', 'beehive_block']
  },
  {
    id: 'soul_sand_valley', dimension: 'nether', marker: 'soul_fossil',
    mobs: ['ghast', 'skeleton', 'enderman'],
    keys: ['soul_soil', 'bone_block', 'soul_fire_block']
  }
];

function expectBlocks(w: ChunkManager, keys: string[]) {
  for (const key of keys) {
    const id = w.blocks.resolveId(key);
    expect(id, key).toBeGreaterThan(0);
    expect([...w.chunks.values()].some(c => c.blocks.includes(id)), key).toBe(true);
  }
}

describe('new biome terrain and landmarks', () => {
  it('registers unique blocks, items and painted 16×16 faces for every addition', () => {
    const { blocks, items, atlas, biomes, found } = setup();
    const specs = found.flatMap(b => b.customBlocks ?? []);
    const allocated = specs.map(b => blocks.resolveId(b.key));
    expect(new Set(allocated).size).toBe(specs.length);
    expect(Math.min(...allocated)).toBeGreaterThanOrEqual(200);
    const tiles = found.flatMap(b => b.customTiles ?? []);
    expect(new Set(tiles.map(t => t.key)).size).toBe(tiles.length);
    for (const { id, keys, mobs, dimension } of additions) {
      const def = biomes.get(id)!;
      expect(def.customBlocks!.map(b => b.key).sort()).toEqual([...keys].sort());
      expect(def.spawns.map(s => s.mobType).sort()).toEqual([...mobs].sort());
      for (const rule of def.spawns) {
        if (dimension === 'overworld' && ['skeleton', 'zombie', 'creeper'].includes(rule.mobType))
          expect(rule).toMatchObject({ timeOfDay: 'night', minDifficulty: 'easy' });
      }
      for (const key of keys) {
        const block = blocks.getByKey(key)!;
        expect(items.findByBlockKey(key)?.placesBlockKey).toBe(key);
        if (block.dropItem) expect(items.get(block.dropItem), key).toBeDefined();
        for (const face of Object.values(block.faces)) {
          expect(def.customTiles!.some(tile => tile.key === face), face).toBe(true);
          expect(atlas.getTileUV(face)).not.toEqual(atlas.getTileUV('missing'));
        }
      }
      for (const tile of def.customTiles!) {
        const pixels = new Map<number, string>();
        const canvas = {
          fillStyle: '',
          fillRect(x: number, y: number, width: number, height: number) {
            if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || x + width > 16 || y + height > 16)
              throw new Error('Invalid tile bounds for ' + tile.key);
            for (let i = x; i < x + width; i++)
              for (let j = y; j < y + height; j++) pixels.set(i + 16 * j, this.fillStyle);
          }
        };
        tile.paint(canvas as unknown as CanvasRenderingContext2D, 16, mulberry32(42));
        expect(new Set(pixels.values()).size, tile.key).toBeGreaterThanOrEqual(3);
        if (!tile.transparent) expect(pixels.size, tile.key).toBe(256);
      }
    }
    biomes.autoDiscover(blocks, items, atlas);
    expect(specs.map(b => blocks.resolveId(b.key))).toEqual(allocated);
    atlas.dispose();
  });

  it('keeps the original sky rings clear above snowy terrain', () => {
    const { world } = setup();
    for (const seed of [1, 2, 42, 2026]) {
      const w = world('overworld', seed, 'frozen_peaks');
      for (let i = 0; i < 5; i++) w.ensureChunk(0, i);
      expect(w.getMarkers('sky_ring')).toHaveLength(5);
      for (const { x, y, z } of w.getMarkers('sky_ring')) {
        for (let dx = -4; dx <= 4; dx++)
          for (let dy = -4; dy <= 4; dy++) {
            const radius = Math.hypot(dx, dy);
            if (radius < 4.5)
              expect(w.getBlock(x + dx, y + dy, z)).toBe(radius < 3.5 ? B.AIR : B.GOLD_BLOCK);
          }
      }
      w.dispose();
    }
  });

  it('preserves light, collision, drops and damage on custom blocks', () => {
    const { blocks } = setup();
    const expected = {
      kelp_block: { shape: 'cross', solid: false, dropItem: 'kelp' },
      sea_lantern: { lightEmission: 15 },
      snow_block: { dropItem: 'snowball', dropCount: 4 },
      cactus_block: { contactDamage: 2 },
      pink_petals: { shape: 'carpet' },
      beehive_block: { dropItem: 'honeycomb' },
      bone_block: { dropItem: 'bone', dropCount: 3 },
      soul_fire_block: { shape: 'cross', solid: false, lightEmission: 12, contactDamage: 2 }
    };
    for (const [key, props] of Object.entries(expected)) expect(blocks.getByKey(key)).toMatchObject(props);
  });

  it.each(additions)('populates $id outside fixed warp regions', ({ id, dimension, keys, marker }) => {
    const w = setup().world(dimension, 42, id);
    w.ensureChunksAround(328, 328, 2);
    expectBlocks(w, keys);
    expect(w.getMarkers(marker).length).toBeGreaterThan(0);
    if (id === 'warm_coral_ocean') expect(w.getMarkers('shipwreck').length).toBeGreaterThan(0);
    if (id === 'soul_sand_valley') expectBlocks(w, ['soul_sand', 'blackstone', 'lava', 'ancient_debris']);
    w.dispose();
  });

  it.each(additions)('keeps the landing clear and builds $marker across climates', ({ id, dimension, marker }) => {
    const { world, blocks } = setup();
    for (const seed of [1, 42, 2026]) {
      const w = world(dimension, seed);
      const p = w.findBiomeCoordinates(id)!;
      w.ensureChunksAround(p.x, p.z, 1);
      expect(blocks.isSolid(w.getBlock(p.x, p.y - 1, p.z))).toBe(true);
      expect(w.getBlock(p.x, p.y, p.z)).toBe(B.AIR);
      expect(w.getBlock(p.x, p.y + 1, p.z)).toBe(B.AIR);
      expect(w.getMarkers(marker)).toHaveLength(1);
      const { x, y, z } = w.getMarkers(marker)[0];
      if (marker === 'igloo') {
        expect(w.getBlock(x, y, z)).toBe(B.CARPET_RED);
        expect(w.getBlock(x, y, z + 5)).toBe(B.AIR);
        expectBlocks(w, ['bed_head', 'bed_foot', 'furnace', 'crafting_table', 'torch', 'packed_ice', 'spruce_log']);
      } else if (marker === 'pyramid') {
        expect(w.getBlock(x, y, z)).toBe(B.PRESSURE_PLATE);
        expect(w.getBlock(x, y, z + 5)).toBe(B.AIR);
        for (const s of [-1, 1]) expect(w.getBlock(x + 4 * s, y + 3, z + 6)).toBe(B.GOLD_BLOCK);
        expectBlocks(w, ['water', 'oak_log', 'oak_leaves', 'chest', 'diamond_block', 'cactus_block']);
      } else if (marker === 'cherry_shrine') {
        expect(w.getBlock(x, y, z)).toBe(B.BELL);
        expectBlocks(w, ['golden_lantern', 'oak_stairs', 'cherry_log', 'cherry_leaves', 'beehive_block', 'pink_petals']);
      } else if (marker === 'soul_fossil') {
        expect(p).toEqual({ x: 112, y: 46, z: -96 });
        expect(w.getBlock(x, y + 9, z)).toBe(blocks.resolveId('bone_block'));
        expect(w.getMarkers('mob_pack')).toMatchObject([{ data: { mobType: 'skeleton', count: 2 } }]);
        expect(w.getBlock(x, y, z)).toBe(B.AIR);
        expectBlocks(w, ['soul_sand', 'soul_soil', 'soul_fire_block', 'blackstone', 'lava', 'ancient_debris']);
      } else {
        expect(p).toEqual({ x: -120, y: 44, z: -120 });
        expect(w.getBlock(p.x, 43, p.z)).toBe(B.SAND);
        expect(w.getBlock(p.x, 43, p.z - 8)).toBe(B.OAK_PLANKS);
        expect(w.getBlock(p.x - 1, 44, p.z - 3)).toBe(B.CHEST);
        expect(w.getBlock(p.x + 2, 45, p.z - 4)).toBe(B.TORCH);
        expect(w.getBlock(p.x + 2, 45, p.z - 8)).toBe(blocks.resolveId('sea_lantern'));
        expect(w.getBlock(p.x, 42, p.z - 9)).toBe(B.WATER);
        expect(w.getBlock(x, y, z)).toBe(B.GOLD_BLOCK);
        expect(w.getBlock(x + 5, y + 5, z - 5)).toBe(blocks.resolveId('sea_lantern'));
        expect(w.getMarkers('shipwreck')).toHaveLength(1);
        const ship = w.getMarkers('shipwreck')[0];
        expect(w.getBlock(ship.x, ship.y, ship.z)).toBe(B.CHEST);
        expect(w.getBlock(ship.x, ship.y - 1, ship.z)).toBe(B.OAK_PLANKS);
        expect(w.getBlock(ship.x + 1, ship.y, ship.z)).toBe(B.GOLD_BLOCK);
        const packs = w.getMarkers('mob_pack');
        expect(packs.map(m => m.data)).toEqual(expect.arrayContaining([
          { mobType: 'guardian', count: 3 }, { mobType: 'tropical_fish', count: 6 }, { mobType: 'squid', count: 2 }
        ]));
        for (const pack of packs) expect(w.getBlock(pack.x, pack.y, pack.z)).toBe(B.WATER);
      }
      w.dispose();
    }
  });
});
