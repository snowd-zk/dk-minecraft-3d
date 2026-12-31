import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
  CORE_BLOCKS as B,
  type BiomeDefinition,
  type PlayerState,
  type CustomBlockSpec
} from '../src/core/contracts';
import { createEventBus } from '../src/core/eventBus';
import { hash2i, hash3i, mulberry32, ValueNoise2D, ValueNoise3D } from '../src/core/noise';
import { BlockRegistry, ItemRegistry } from '../src/core/registries';
import { BiomeRegistry, DimensionRegistry } from '../src/world/biomeRegistry';
import { Chunk } from '../src/world/chunk';
import { ChunkManager } from '../src/world/chunkManager';
import { LightEngine } from '../src/world/lightEngine';
import { ChunkMesher, shapeBoxes } from '../src/world/chunkMesher';
import { TextureAtlasBuilder } from '../src/textures/atlasBuilder';
import { raycastVoxel } from '../src/engine/raycaster';
import { PlayerController } from '../src/engine/playerController';
import { PlayerModel } from '../src/engine/playerModel';
import { SceneManager } from '../src/engine/sceneManager';
import { SoundEngine } from '../src/audio/soundEngine';

const atmosphere = {
  skyColor: '#88bbff',
  fogColor: '#eeeedd',
  fogNear: 12,
  fogFar: 100,
  ambientColor: '#ffffff',
  ambientIntensity: 1,
  sunColor: '#ffebca',
  sunIntensity: 1
};
function land(id = 'hills', dimension = 'overworld', temperature = 0): BiomeDefinition {
  return {
    id,
    dimension,
    name: id,
    englishName: id,
    description: '',
    previewColor: '#8899aa',
    atmosphere,
    climate: { temperature, humidity: 0, continentalness: 0 },
    surface: {
      baseHeight: 45,
      heightAmplitude: 0,
      topBlock: 'grass',
      subBlock: 'dirt',
      stoneBlock: 'stone',
      caveDensity: 0
    },
    spawns: []
  };
}
function make(b = land(), maxChunks = 12, seed = 221) {
  const blocks = new BlockRegistry(),
    biomes = new BiomeRegistry();
  biomes.register(b, blocks);
  return new ChunkManager({ blocks, biomes, maxChunks, seed, dimension: b.dimension });
}
const custom: CustomBlockSpec = {
  key: 'rose_gem',
  name: '장미석',
  shape: 'cube',
  solid: true,
  opaque: true,
  hardness: 3,
  material: 'stone',
  lightEmission: 8,
  mapColor: '#aa1122',
  faces: { top: 'rose', bottom: 'rose', side: 'rose' }
};
function player(): PlayerState {
  return {
    x: 5.5,
    y: 46,
    z: 6.5,
    yaw: 0,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: 20,
    maxHp: 20,
    hunger: 20,
    maxHunger: 20,
    xp: 0,
    level: 1,
    onGround: true,
    inWater: false,
    inLava: false,
    isGliding: false,
    isFlying: false,
    isSneaking: false,
    rocketBoostTimer: 0,
    hurtCooldown: 0,
    dimension: 'overworld',
    spawnPoint: { dimension: 'overworld', x: 5, y: 46, z: 6 },
    gameMode: 'survival',
    difficulty: 'easy',
    cameraMode: 'third_back',
    equipment: {
      helmet: 'golden_helmet',
      chestplate: 'netherite_chestplate',
      leggings: 'netherite_leggings',
      boots: 'netherite_boots',
      elytraEquipped: true
    }
  };
}
describe('core', () => {
  it('repeats seeded samples across negative lattice boundaries', () => {
    const a = mulberry32(11),
      b = mulberry32(11);
    for (let n = 0; n < 80; n++) expect(a()).toEqual(b());
    expect(hash2i(-12, 4, 55)).not.toEqual(hash2i(-12, 4, 56));
    expect(hash3i(1, 2, 3, 4)).not.toEqual(hash3i(1, 3, 3, 4));
    const n = new ValueNoise2D(2),
      c = new ValueNoise3D(2);
    expect(n.noise(-1.0001, 1)).toBeCloseTo(n.noise(-0.9999, 1), 5);
    expect(c.noise(0.12, -0.9999, 2)).toBeCloseTo(c.noise(0.12, -1.0001, 2), 5);
    expect(n.fbm(-2.4, 11, 5, 2, 0.5)).toEqual(new ValueNoise2D(2).fbm(-2.4, 11, 5, 2, 0.5));
    expect(c.fbm3(-1.2, -2, 4, 3)).toEqual(new ValueNoise3D(2).fbm3(-1.2, -2, 4, 3));
    expect(c.fbm3(1, 2, 3, 4)).not.toEqual(new ValueNoise3D(3).fbm3(1, 2, 3, 4));
  });
  it('unsubscribes listeners without disturbing the current dispatch', () => {
    const bus = createEventBus(),
      fn = vi.fn();
    bus.on('sound:play', () => bus.off('sound:play', fn));
    bus.on('sound:play', fn);
    bus.emit('sound:play', { kind: 'bell' });
    bus.emit('sound:play', { kind: 'note' });
    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith({ kind: 'bell' });
  });
  it('covers all canonical ids and drops, preserving reserved gaps', () => {
    const blocks = new BlockRegistry(),
      items = new ItemRegistry(),
      atlas = new TextureAtlasBuilder();
    expect(blocks.listAll().map((b) => b.id)).toEqual(Object.values(B));
    for (const [name, id] of Object.entries(B)) {
      const b = blocks.get(id);
      expect(blocks.getByKey(name)).toBe(b);
      expect(items.findByBlockKey(b.key)).toBeDefined();
      if (b.dropItem) expect(items.get(b.dropItem)).toBeDefined();
      for (const tile of Object.values(b.faces))
        expect(atlas.getTileUV(tile)).not.toEqual(atlas.getTileUV('missing'));
    }
    expect(
      blocks
        .listAll()
        .filter((b) => b.piglinGuardedGold)
        .map((b) => b.id)
    ).toEqual([33, 35, 90, 91]);
    expect(items.get('elytra')?.enablesElytra).toBe(true);
    expect(items.get('netherite_pickaxe')?.toolTier).toBe('netherite');
  });
  it('registers biome tiles, blocks and items idempotently and exposes spawn rules', () => {
    const b = land(),
      r = new BiomeRegistry(),
      blocks = new BlockRegistry(),
      items = new ItemRegistry(),
      atlas = new TextureAtlasBuilder();
    const before = atlas.getTileUV('grass_top');
    b.customBlocks = [custom];
    b.customTiles = [{ key: 'rose', baseColor: '#ff0033', paint: () => {} }];
    b.customItems = [{ id: 'petal', category: 'material', name: '꽃잎', maxStack: 16, iconTile: 'rose' }];
    b.spawns = [{ mobType: 'bird', weight: 2, minPack: 1, maxPack: 2, maxPerArea: 4 }];
    b.surface.topBlock = 'rose_gem';
    r.register(b, blocks, items, atlas);
    r.register(b, blocks, items, atlas);
    expect(blocks.registerCustomBlock(custom)).toBe(200);
    expect(blocks.registerCustomBlock({ ...custom, key: 'other' })).toBe(201);
    expect(items.get('petal')?.maxStack).toBe(16);
    expect(items.findByBlockKey('rose_gem')?.id).toBe('rose_gem');
    expect(atlas.getTileUV('rose')).not.toEqual(atlas.getTileUV('missing'));
    expect(atlas.getTileUV('grass_top')).toEqual(before);
    expect(atlas.buildAtlas().minFilter).toBe(THREE.NearestFilter);
    expect(atlas.getCrackTextures()).toHaveLength(10);
    const world = new ChunkManager({ blocks, biomes: r });
    world.ensureChunksAround(0, 0, 0);
    expect(world.getBlock(2, 45, 3)).toBe(200);
    expect(world.getSpawnRulesAt(1, 2)).toEqual(b.spawns);
    expect(
      new BiomeRegistry().autoDiscover(new BlockRegistry(), new ItemRegistry(), new TextureAtlasBuilder())
    ).toBeInstanceOf(Array);
  });
  it('selects by climate, isolates dimensions and resolves hint or spiral', () => {
    const r = new BiomeRegistry(),
      d = new DimensionRegistry();
    const center = land('end_main', 'end'),
      outer = land('isles', 'end');
    center.landmarkCoord = { x: 0, y: 64, z: 0 };
    for (const b of [outer, center, land('cold', 'overworld', -0.6), land('warm', 'overworld', 0.6)])
      r.register(b);
    d.register({
      id: 'end',
      name: '별',
      englishName: 'Stars',
      hasDayNightCycle: false,
      hasCeiling: false,
      hasSkyLight: false,
      voidRescueY: -8,
      defaultSpawn: center.landmarkCoord,
      defaultBiomeId: center.id,
      baseAtmosphere: atmosphere
    });
    expect(d.has('end')).toBe(true);
    expect(r.pickBiomeAt('end', 5, 0, 49)).toBe(center);
    expect(r.pickBiomeAt('end', 1000, 0, 49)).toBe(outer);
    expect(r.findBiomeCoordinates('end', center.id, 9)).toEqual(center.landmarkCoord);
    expect(r.findBiomeCoordinates('overworld', center.id, 9)).toBeNull();
    for (const id of ['cold', 'warm']) {
      const p = r.findBiomeCoordinates('overworld', id, 93, -17, 31)!;
      expect(r.pickBiomeAt('overworld', p.x, p.z, 93).id).toBe(id);
    }
  });
});
describe('world', () => {
  it('carves repeatable caves, leaves ore veins and respects the roof and explicit void', () => {
    const b = land();
    b.surface.caveDensity = 0.58;
    b.surface.ores = [{ blockKey: 'diamond_ore', minY: 4, maxY: 22, veinSize: 7, veinsPerChunk: 20 }];
    const chunk = make(b).ensureChunk(-1, 1);
    expect(chunk.blocks).toHaveLength(32768);
    expect(chunk.blocks.slice(5 * 256, 30 * 256)).toContain(0);
    expect(chunk.blocks).toContain(B.DIAMOND_ORE);
    expect(chunk.blocks.every((id, i) => id !== B.DIAMOND_ORE || (i >= 4 * 256 && i < 23 * 256))).toBe(true);
    const replica = make(b).ensureChunk(-1, 1);
    expect(chunk.blocks.every((id, i) => replica.blocks[i] === id)).toBe(true);
    const nether = make(land('ash', 'nether')).ensureChunk(0, 0);
    expect(nether.getBlock(3, 127, 8)).toBe(B.BEDROCK);
    const end = land('isle', 'end');
    end.computeHeight = (x) => (x > 5 ? null : 64);
    const isle = make(end).ensureChunk(0, 0);
    expect(isle.getBlock(3, 64, 0)).toBe(B.GRASS);
    expect(isle.getBlock(3, 1, 0)).toBe(0);
    expect(isle.getBlock(9, 64, 0)).toBe(0);
  });
  it('replays cross-border decoration independent of load order and keeps marker identities stable', () => {
    const b = land();
    b.populateChunk = (ctx) => {
      if (ctx.chunkX || ctx.chunkZ) return;
      ctx.fillBox(15, 46, 0, 17, 46, 1, 'oak_planks', 2);
      ctx.setMeta(16, 46, 0, 7);
      ctx.addMarker({ type: 'village_center', x: 15, y: 47, z: 0 });
    };
    const w = make(b, 2);
    w.ensureChunk(1, 0);
    expect(w.getMeta(16, 46, 0)).toBe(7);
    w.ensureChunk(0, 0);
    const m = w.getMarkers('village_center')[0];
    expect(m.dimension).toBe('overworld');
    w.ensureChunk(4, 3);
    w.ensureChunk(4, 4);
    w.ensureChunk(0, 0);
    w.ensureChunk(1, 0);
    expect(w.getMarkers()).toEqual([m]);
    expect(w.getBlock(16, 46, 0)).toBe(B.OAK_PLANKS);
    w.removeMarker(m.id);
    expect(w.getMarkers()).toHaveLength(0);
  });
  it('evicts the least recently used chunk, disposes buffers, and reapplies per-dimension edits', () => {
    const w = make(land(), 2);
    w.biomes.register(land('ash', 'nether'));
    w.ensureChunksAround(-0.1, -0.5, 0);
    const c = w.getChunk(-1, -1)!;
    c.opaqueMesh = new THREE.Mesh();
    const dispose = vi.spyOn(c.opaqueMesh.geometry, 'dispose');
    w.setBlock(-1, 45, -1, 0);
    w.setBlock(-1, 46, -1, B.CHEST, 2);
    w.setMeta(-1, 46, -1, 3);
    w.ensureChunk(0, 0);
    w.ensureChunk(1, 0);
    expect(dispose).toHaveBeenCalledOnce();
    w.ensureChunk(-1, -1);
    expect(w.getMeta(-1, 46, -1)).toBe(3);
    w.setDimension('nether');
    w.setBlock(-1, 46, -1, B.GLOWSTONE);
    const edits = w.exportEdits();
    w.setDimension('overworld');
    w.ensureChunk(-1, -1);
    expect(w.getBlock(-1, 45, -1)).toBe(0);
    w.setBlock(-1, 46, -1, B.DIRT);
    w.importEdits(edits);
    expect(w.getBlock(-0.25, 46, -0.4)).toBe(B.CHEST);
    expect(edits.nether['-1,46,-1']).toEqual([B.GLOWSTONE, 0]);
    expect(w.chunks.size).toBeLessThanOrEqual(2);
  });
  it('propagates 15 levels across a seam, stops at opaque cells and removes stale light', () => {
    const w = make(),
      a = w.ensureChunk(0, 0),
      b = w.ensureChunk(1, 0),
      light = new LightEngine();
    w.setBlock(15, 58, 4, B.GLOWSTONE);
    w.setBlock(17, 58, 4, B.STONE);
    light.computeChunkLighting(b, w, w.blocks, true);
    expect(w.getLight(16, 58, 4)).toEqual({ sky: 15, block: 14, combined: 15 });
    expect(w.getLight(17, 58, 4).block).toBe(0);
    expect(w.getLight(17, 57, 4).sky).toBe(0);
    light.computeChunkLighting(a, w, w.blocks, false);
    expect(w.getLight(15, 58, 4)).toEqual({ sky: 0, block: 15, combined: 15 });
    expect(w.getLight(1, 58, 4).block).toBe(1);
    expect(w.getLight(0, 58, 4).block).toBe(0);
    w.setBlock(15, 58, 4, B.AIR);
    light.computeChunkLighting(b, w, w.blocks, false);
    expect(w.getLight(16, 58, 4).combined).toBe(0);
  });
  it('culls shared faces and emits finite, textured geometry for every shape', () => {
    const w = make(),
      c = w.ensureChunk(0, 0),
      m = new ChunkMesher(),
      atlas = new TextureAtlasBuilder(),
      mat = new THREE.MeshBasicMaterial();
    c.blocks.fill(0);
    c.setBlock(4, 6, 4, B.STONE);
    c.setBlock(4, 6, 5, B.STONE);
    m.buildChunkMeshes(c, w, w.blocks, atlas, mat, mat);
    expect(c.opaqueMesh?.geometry.index?.count).toBe(60);
    for (const b of w.blocks.listAll()) {
      c.setBlock((b.id % 12) + 1, 12, Math.floor(b.id / 12) + 1, b.id, 5);
      expect(shapeBoxes(b, 5, w, 0, 0, 0, w.blocks).length).toBeGreaterThan(0);
    }
    m.buildChunkMeshes(c, w, w.blocks, atlas, mat, mat);
    for (const mesh of [c.opaqueMesh, c.translucentMesh]) {
      expect(mesh).toBeTruthy();
      for (const attribute of Object.values(mesh!.geometry.attributes))
        expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
    c.dispose();
    expect(c.opaqueMesh).toBeNull();
  });
  it('passes camera rays through decorations without changing interaction hits', () => {
    const w = make();
    const origin = { x: 0.5, y: 60.01, z: 0.5 },
      dir = { x: 0, y: 0, z: 1 };
    w.setBlock(0, 60, 2, B.STONE);
    for (const id of [
      B.TALL_GRASS,
      B.POPPY,
      B.WEEPING_VINES,
      B.CRIMSON_FUNGUS,
      B.TORCH,
      B.WHEAT_CROP,
      B.CARROT_CROP,
      B.OAK_SAPLING,
      B.CARPET_RED,
      B.REDSTONE_DUST,
      B.PRESSURE_PLATE,
      B.LEVER
    ]) {
      w.setBlock(0, 60, 1, id);
      expect(raycastVoxel(w, w.blocks, origin, dir, 3).blockId).toBe(id);
      expect(raycastVoxel(w, w.blocks, origin, dir, 3, { solidOnly: true })).toMatchObject({
        hit: true,
        blockId: B.STONE,
        z: 2,
        distance: 1.5
      });
    }
  });
  it('raycasts in metric units through water, partial blocks and negative coordinates', () => {
    const w = make();
    w.setBlock(-2, 60, 2, B.STONE);
    w.setBlock(-1, 60, 2, B.STONE_SLAB);
    w.setBlock(0, 60, 2, B.WATER);
    const cast = (y: number, max = 4) =>
      raycastVoxel(w, w.blocks, { x: 1.5, y, z: 2.5 }, { x: -5, y: 0, z: 0 }, max);
    expect(cast(60.75)).toMatchObject({ hit: true, x: -2, nx: 1, distance: 2.5 });
    expect(cast(60.25)).toMatchObject({ hit: true, x: -1, nx: 1, distance: 1.5 });
    expect(cast(60.75, 2).hit).toBe(false);
    expect(raycastVoxel(w, w.blocks, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 5).hit).toBe(false);
  });
});
describe('runtime', () => {
  it('steps onto a slab, stops at a wall and clamps a rear camera', () => {
    const w = make(),
      p = player(),
      control = new PlayerController(p, w, w.blocks);
    w.ensureChunk(0, 0);
    w.setBlock(5, 46, 5, B.STONE_SLAB);
    w.setBlock(5, 46, 4, B.STONE);
    w.setBlock(5, 47, 4, B.STONE);
    for (let i = 0; i < 32; i++) control.update(1 / 60, { forward: 1 });
    expect(p.y).toBeCloseTo(46.5, 2);
    expect(p.z).toBeGreaterThanOrEqual(5.29);
    w.setBlock(5, 48, 6, B.STONE);
    const camera = new THREE.PerspectiveCamera();
    control.updateCamera(camera);
    expect(camera.position.z).toBeLessThan(6);
  });
  it('prevents sneaking over edges and applies contact damage with cooldown', () => {
    const w = make(),
      p = player(),
      control = new PlayerController(p, w, w.blocks);
    w.ensureChunk(0, 0);
    p.y = 51;
    w.setBlock(5, 50, 6, B.STONE);
    for (let i = 0; i < 90; i++) control.update(1 / 60, { sneak: true, forward: 1 });
    expect(p.y).toBeCloseTo(51, 2);
    expect(p.z).toBeGreaterThan(5.69);
    p.z = 6.5;
    w.setBlock(5, 51, 6, B.LAVA);
    control.update(1 / 60);
    control.update(1 / 60);
    expect(p.inLava).toBe(true);
    expect(p.hp).toBe(16);
    w.setBlock(5, 51, 6, B.WATER);
    control.update(0.1, { jump: true });
    expect(p.inWater).toBe(true);
    expect(p.vy).toBeGreaterThan(0);
  });
  it('gates boosts, gains speed in a dive, flies in creative and rescues the player', () => {
    const w = make(),
      p = player(),
      consumeRocket = vi.fn(() => true);
    const ctrl = new PlayerController(p, w, w.blocks, { consumeRocket });
    w.ensureChunk(0, 0);
    p.y = 94;
    p.onGround = false;
    p.pitch = -0.6;
    ctrl.update(0.1, { jump: true });
    expect(p.isGliding).toBe(true);
    const before = p.vz;
    ctrl.update(0.1);
    expect(p.vz).toBeLessThan(before);
    p.pitch = 0.6;
    ctrl.update(0.1, { rocket: true });
    ctrl.update(0.1, { rocket: true });
    expect(p.vy).toBeGreaterThan(0);
    expect(consumeRocket).toHaveBeenCalledOnce();
    p.gameMode = 'creative';
    ctrl.update(0.1, { toggleFlight: true, jump: true });
    expect(p.isFlying).toBe(true);
    p.y = -10;
    p.isFlying = false;
    ctrl.update(1 / 60);
    expect(p.y).toBeGreaterThan(46);
  });
  it('updates and disposes both camera passes, effects and audio in Node', () => {
    const scene = new SceneManager(),
      model = new PlayerModel(scene.scene, scene.fpScene),
      audio = new SoundEngine(),
      p = player();
    expect(scene.renderer).toBeNull();
    model.swing();
    model.update(0.05, p, 'netherite_sword');
    expect(model.root.visible).toBe(true);
    p.cameraMode = 'first_person';
    model.update(0.05, p, 'oak_log');
    expect(model.fpRoot.visible).toBe(true);
    scene.particles.spawnExplosion(p);
    scene.update(0.05, land(), 0.8, p);
    scene.render();
    expect(scene.particles.mesh.count).toBeGreaterThan(0);
    scene.particles.update(5);
    expect(scene.particles.mesh.count).toBe(0);
    audio.play('rocket');
    audio.playNote(7);
    audio.dispose();
    model.dispose();
    scene.dispose();
  });
});
describe('streaming integration', () => {
  it('dispatches eligible biome packs once per load, with a live area cap', () => {
    const b = land(),
      biomes = new BiomeRegistry(),
      blocks = new BlockRegistry();
    b.spawns = [
      {
        mobType: 'bird',
        weight: 2,
        minPack: 2,
        maxPack: 6,
        maxPerArea: 5,
        timeOfDay: 'day',
        minDifficulty: 'easy',
        surfaceOnly: true
      }
    ];
    biomes.register(b);
    const spawnPack = vi.fn();
    let day = true,
      total = 3;
    const world = new ChunkManager({
      blocks,
      biomes,
      mobs: {
        spawnPack,
        countNearby: () => total,
        difficulty: () => 'normal',
        timeOfDay: () => (day ? 'day' : 'night')
      }
    });
    world.ensureChunk(0, 0);
    world.ensureChunk(0, 0);
    expect(spawnPack).toHaveBeenCalledWith(b.spawns[0], 2, expect.objectContaining({ y: 46 }), 'overworld');
    day = false;
    world.ensureChunk(0, 1);
    total = 5;
    day = true;
    world.ensureChunk(1, 0);
    expect(spawnPack).toHaveBeenCalledOnce();
  });
  it('defers work on zero budget, rebuilds seams and frees old GPU geometry', () => {
    const blocks = new BlockRegistry(),
      biomes = new BiomeRegistry(),
      atlas = new TextureAtlasBuilder(),
      scene = new THREE.Scene();
    biomes.register(land());
    const world = new ChunkManager({ blocks, biomes, scene, atlas });
    const left = world.ensureChunk(0, 0),
      right = world.ensureChunk(1, 0);
    world.setBlock(15, 47, 5, B.TORCH);
    expect(world.updateMeshes(0)).toBe(0);
    expect(world.updateMeshes(Infinity)).toBe(2);
    expect(right.blockLight[right.index(0, 47, 5)]).toBe(13);
    const destroy = vi.spyOn(left.opaqueMesh!.geometry, 'dispose');
    world.setBlock(15, 47, 5, B.AIR);
    world.updateMeshes(Infinity);
    expect(world.getLight(16, 47, 5).block).toBe(0);
    expect(destroy).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(2);
    world.dispose();
    atlas.dispose();
    expect(scene.children).toHaveLength(0);
  });
  it('smooths a height discontinuity without a vertical seam at the chunk edge', () => {
    const a = land('low'),
      b = land('high');
    a.surface.baseHeight = 24;
    b.surface.baseHeight = 55;
    const w = make(a);
    w.biomes.register(b);
    vi.spyOn(w.biomes, 'pickBiomeAt').mockImplementation((_d, x) => (x < 9 ? a : b));
    const heights = Array.from({ length: 19 }, (_, x) => w.getSurfaceY(x, 2));
    expect(heights[0]).toBe(24);
    expect(heights[16]).toBe(55);
    expect(heights.slice(1).every((h, i) => Math.abs(h - heights[i]) <= 3)).toBe(true);
  });
});

it('keeps the rear horizon level through full turns, walls, corners, flight and close aim', () => {
  const w = make(),
    p = player();
  w.ensureChunk(0, 0);
  const controller = new PlayerController(p, w, w.blocks);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 300);
  const horizontal = new THREE.Vector3();
  for (const scenario of ['open', 'wall', 'corner']) {
    for (let y = 46; y < 51; y++)
      for (let k = 2; k < 11; k++) {
        if (scenario !== 'open') w.setBlock(k, y, 7, B.STONE);
        if (scenario === 'corner') w.setBlock(6, y, k, B.STONE);
      }
    for (camera.aspect of [1280 / 800, 1024 / 768, 390 / 844])
      for (p.isGliding of [false, true])
        for (const close of [false, true])
          for (p.pitch of [-1.48, -1.4, -0.9, -0.35, 0, 0.35, 0.9, 1.4, 1.48])
            for (let step = 0; step <= 24; step++) {
              p.yaw = (step * Math.PI) / 12;
              const point = controller
                .getEyePosition()
                .addScaledVector(controller.getLookDirection(), close ? 0.42 : 8);
              controller.updateCamera(camera, 1 / 60, { point, raiseForCloseTarget: close, virtual: !close });
              camera.updateMatrixWorld();
              horizontal.setFromMatrixColumn(camera.matrixWorld, 0);
              expect(Math.abs(horizontal.y)).toBeLessThan(1e-4);
              expect(camera.fov).toBeLessThanOrEqual(90);
            }
  }
  controller.dispose();
  w.dispose();
}, 15000);

it('keeps the front camera level and facing the player while turning next to a wall', () => {
  const w = make(), p = player();
  const ctrl = new PlayerController(p, w, w.blocks);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 300);
  const right = new THREE.Vector3();
  p.cameraMode = 'third_front';
  for (let x = 0; x < 14; x++)
    for (let y = 46; y <= 51; y++) w.setBlock(x, y, 7, B.STONE);
  for (camera.aspect of [1280 / 800, 1024 / 768, 390 / 844])
    for (p.isGliding of [false, true])
      for (p.pitch of [-1.35, -0.8, 0, 0.8, 1.35])
        for (let step = 0; step <= 36; step++) {
          p.yaw = step * Math.PI / 18;
          p.x = 6 + 3 * Math.sin(p.yaw);
          ctrl.updateCamera(camera);
          camera.updateMatrixWorld();
          right.setFromMatrixColumn(camera.matrixWorld, 0);
          expect(Math.abs(right.y)).toBeLessThan(1e-4);
          expect(camera.position.distanceTo(ctrl.getEyePosition())).toBeGreaterThan(0.68);
          expect(Math.abs(ctrl.getEyePosition().project(camera).y)).toBeLessThan(1);
        }
  ctrl.dispose();
  w.dispose();
});
