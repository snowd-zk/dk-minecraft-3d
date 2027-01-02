import { raycastVoxel } from '../src/engine/raycaster';
import { PlayerController } from '../src/engine/playerController';
import { describe, expect, it, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import {
  CORE_BLOCKS as B,
  type DimensionId,
  type PlayerState,
  type Vec3,
  type WorldAccess,
  type WorldMarker
} from '../src/core/contracts';
import { BlockRegistry } from '../src/core/registries';
import { createEventBus } from '../src/core/eventBus';
import { MobManager } from '../src/entities/mobManager';
import { MobRegistry, registerDefaultMobs } from '../src/entities/mobRegistry';
import { barterRewards } from '../src/entities/mobs/piglin';
import { MagmaCube } from '../src/entities/mobs/magmaCube';
import { PassiveAnimal } from '../src/entities/mobs/passiveAnimals';
import { EndCrystalEntity, EnderDragonEntity } from '../src/entities/mobs/enderDragon';
import { BiomeRegistry } from '../src/world/biomeRegistry';
import { ChunkManager } from '../src/world/chunkManager';

const pos = (x = 0, z = 0, y = 10): Vec3 => ({ x, y, z });
const forward = { x: 0, y: 0, z: -1 };
const cleanup: MobManager[] = [];
afterEach(() => {
  for (const m of cleanup.splice(0)) m.dispose();
  vi.restoreAllMocks();
});
function setup(dim: DimensionId = 'overworld', pickup?: (id: string, n: number) => boolean) {
  const bus = createEventBus(),
    blocks = new BlockRegistry(),
    scene = new THREE.Scene();
  const mgr = new MobManager({ eventBus: bus, scene, onPickup: pickup });
  cleanup.push(mgr);
  const player: PlayerState = {
    ...pos(),
    dimension: dim,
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
    spawnPoint: { dimension: dim, ...pos(6) },
    gameMode: 'survival',
    difficulty: 'normal',
    cameraMode: 'first_person',
    equipment: {
      helmet: 'golden_helmet',
      chestplate: null,
      leggings: null,
      boots: null,
      elytraEquipped: false
    }
  };
  const edits = new Map<string, number>(),
    markers: WorldMarker[] = [];
  const world: WorldAccess = {
    dimension: dim,
    seed: 21,
    getBlock: (x, y, z) => edits.get([x, y, z].join()) ?? (y < 10 ? B.GRASS : B.AIR),
    setBlock: (x, y, z, id) => {
      edits.set([x, y, z].join(), id);
    },
    getMeta: () => 0,
    setMeta: () => {},
    getLight: () => ({ sky: 15, block: 0, combined: 15 }),
    getBiomeAt: () => {
      throw new Error('No biome required');
    },
    getSurfaceY: () => 9,
    getMarkers: (type) => markers.filter((m) => !type || m.type === type),
    addMarker: (m) => {
      const marker = { ...m, id: String(markers.length), dimension: dim };
      markers.push(marker);
      return marker;
    },
    removeMarker: (id) => {
      const i = markers.findIndex((m) => m.id === id);
      if (i >= 0) markers.splice(i, 1);
    },
    ensureChunksAround: () => {},
    findBiomeCoordinates: () => null
  };
  const tick = (dt = 0.016, night = true) => mgr.update(dt, world, blocks, player, night);
  const spawn = (type: string, p = pos(0, -2), data?: Record<string, unknown>) =>
    mgr.spawnMob(type, p, dim, data);
  const mobs = (type: string) => mgr.listInDimension(dim).filter((m) => m.type === type);
  const drops = (id: string) =>
    mgr.drops
      .listInDimension(dim)
      .filter((d) => d.itemId === id)
      .reduce((sum, d) => sum + d.count, 0);
  const interact = (item: string, p = pos(0, 0, 10.8), consume = vi.fn(() => true)) =>
    mgr.combat.tryInteractMob(p, forward, item, consume);
  tick(0);
  return { bus, blocks, scene, mgr, player, world, tick, spawn, mobs, drops, interact };
}

describe('MobRegistry and ChunkManager', () => {
  it('builds all models headlessly and accepts additional factories', () => {
    const r = registerDefaultMobs(new MobRegistry());
    expect(r.listAll()).toHaveLength(21);
    for (const def of r.listAll()) {
      const m = r.create(def.type, pos(), 'overworld');
      expect(m.type).toBe(def.type);
      expect(m.mesh?.children.length).toBeGreaterThan(0);
      m.dispose();
    }
    const def = r.get('sheep')!;
    r.register({
      ...def,
      type: 'custom',
      create: (p, d) => ({
        ...def.create(p, d),
        type: 'custom',
        update() {},
        onHit() {},
        dispose() {
          this.mesh?.clear();
        }
      })
    });
    expect(r.create('custom', pos(), 'end').type).toBe('custom');
    expect(() => r.register(def)).toThrow();
    expect(() => r.create('unknown', pos(), 'end')).toThrow();
  });
  it('directly supports a real chunk spawn adapter and peaceful filtering', () => {
    const { mgr, blocks } = setup();
    const biomes = new BiomeRegistry();
    biomes.register({
      id: 'test',
      name: '목장',
      englishName: 'Farm',
      dimension: 'overworld',
      description: '',
      previewColor: '#eee',
      climate: { temperature: 0, humidity: 0, continentalness: 0 },
      atmosphere: {
        skyColor: '#fff',
        fogColor: '#fff',
        fogNear: 2,
        fogFar: 80,
        ambientColor: '#fff',
        ambientIntensity: 1,
        sunColor: '#fff',
        sunIntensity: 1
      },
      surface: {
        topBlock: 'grass',
        subBlock: 'dirt',
        stoneBlock: 'stone',
        baseHeight: 50,
        heightAmplitude: 0,
        caveDensity: 0
      },
      spawns: [{ mobType: 'cow', weight: 1, minPack: 2, maxPack: 2, maxPerArea: 2 }]
    });
    const adapter = mgr.createSpawnAdapter(
      () => 'day',
      () => 'peaceful'
    );
    const world = new ChunkManager({ blocks, biomes, seed: 22, dimension: 'overworld', mobs: adapter });
    world.ensureChunksAround(0, 0, 0);
    expect(adapter.countNearby('cow', pos(8, 8, 51), 'overworld')).toBe(2);
    adapter.spawnPack(
      { mobType: 'zombie', weight: 1, minPack: 1, maxPack: 2, maxPerArea: 2 },
      2,
      pos(),
      'overworld'
    );
    expect(mgr.listInDimension('overworld')).toHaveLength(2);
  });
  it('handles villager professions, seed pickup, marker deduplication and cleanup', () => {
    const pickup = vi.fn(() => true);
    const { mgr, world, bus, mobs, tick, interact, scene } = setup('overworld', pickup);
    const trade = vi.fn();
    bus.on('villager:open_trade', trade);
    world.addMarker({ type: 'villager_spawn', ...pos(0, -2), data: { profession: 'carpenter' } });
    const seed = world.addMarker({ type: 'star_seed', ...pos() });
    tick(0.2);
    tick(0.1);
    expect(mobs('villager')).toHaveLength(1);
    expect(interact('', pos(mobs('villager')[0].x, 0, 11))).toBe(true);
    expect(trade).toHaveBeenCalledWith({ profession: 'carpenter', entityId: mobs('villager')[0].id });
    expect(mgr.starSeedsCollected.has(seed.id)).toBe(true);
    expect(pickup).toHaveBeenCalledTimes(1);
    mgr.dispose();
    bus.emit('item:spawn_drop', { ...pos(), itemId: 'arrow', count: 1, dimension: 'overworld' });
    expect(scene.children).toHaveLength(0);
  });
});

describe('Piglin rules', () => {
  it('uses gold armor in every slot and only detects within 14 blocks', () => {
    const { player, spawn, tick, bus } = setup('nether');
    const aggro = vi.fn();
    bus.on('piglin:aggro', aggro);
    const pig = spawn('piglin', pos(14), { variant: 'melee' });
    tick(0);
    expect(pig.aiState).toBe('neutral');
    player.equipment.helmet = null;
    player.equipment.boots = 'golden_boots';
    tick(0);
    expect(pig.aiState).toBe('neutral');
    player.equipment.boots = null;
    player.x = -0.01;
    tick(0);
    expect(pig.aiState).toBe('neutral');
    player.x = 0;
    tick(0);
    tick(0);
    expect(pig.aiState).toBe('angry');
    expect(aggro).toHaveBeenCalledTimes(1);
    expect(aggro).toHaveBeenCalledWith({ reason: 'no_gold_armor', count: 1 });
    player.equipment.helmet = 'golden_helmet';
    tick();
    expect(pig.aiState).toBe('neutral');
  });
  it('rallies only the same dimension through 32 blocks even for a lethal hit', () => {
    const { mgr, bus, spawn, tick } = setup('nether');
    const aggro = vi.fn();
    bus.on('piglin:aggro', aggro);
    const pig = spawn('piglin', pos()),
      near = spawn('piglin', pos(32)),
      far = spawn('piglin', pos(32.01));
    const other = mgr.spawnMob('piglin', pos(), 'end');
    mgr.damageMob(pig, 100);
    expect(aggro).toHaveBeenCalledWith({ reason: 'attack', count: 2 });
    tick();
    expect(near.aiState).toBe('angry');
    expect(near.vx).toBeLessThan(0);
    expect(far.aiState).toBe('neutral');
    expect(other.aiState).toBe('neutral');
  });
  it.each([B.GOLD_ORE, B.GOLD_BLOCK, B.GILDED_BLACKSTONE, B.NETHER_GOLD_ORE])(
    'checks guarded block %i and requires a witness',
    (blockId) => {
      const { spawn, bus } = setup('nether');
      const aggro = vi.fn();
      bus.on('piglin:aggro', aggro);
      const distant = spawn('piglin', pos(31));
      const e = { ...pos(), dimension: 'nether', blockId, byPlayer: true };
      bus.emit('block:broken', e);
      spawn('piglin', pos(18));
      bus.emit('block:broken', { ...e, byPlayer: false });
      bus.emit('block:broken', { ...e, blockId: B.STONE });
      bus.emit('block:broken', { ...e, dimension: 'end' });
      expect(aggro).not.toHaveBeenCalled();
      bus.emit('block:broken', e);
      expect(aggro).toHaveBeenCalledWith({ reason: 'gold_mine', count: 2 });
      expect(distant.aiState).toBe('angry');
    }
  );
  it('consumes one ingot, waits 2.5 seconds and throws one reward', () => {
    const { spawn, bus, interact, tick, drops } = setup('nether');
    const pig = spawn('piglin');
    const paid = vi.fn(() => true),
      rewards: string[] = [];
    bus.on('piglin:bartered', (e) => rewards.push(e.rewardItem));
    expect(
      interact(
        'gold_ingot',
        undefined,
        vi.fn(() => false)
      )
    ).toBe(false);
    expect(interact('gold_ingot', undefined, paid)).toBe(true);
    expect(interact('gold_ingot', undefined, paid)).toBe(false);
    expect(paid).toHaveBeenCalledTimes(1);
    expect(paid).toHaveBeenCalledWith('gold_ingot', 1);
    tick(2.49);
    expect(pig.aiState).toBe('bartering');
    expect(rewards).toHaveLength(0);
    tick(0.01);
    expect(rewards).toHaveLength(1);
    expect(barterRewards).toContain(rewards[0]);
    expect(drops(rewards[0])).toBe(1);
  });
  it('shares one thrown ingot between two bidders without double consumption', () => {
    const { spawn, bus, tick, mobs, drops } = setup('nether');
    spawn('piglin');
    spawn('piglin', pos(1, -2));
    bus.emit('item:spawn_drop', { itemId: 'gold_ingot', count: 1, dimension: 'nether', ...pos(0, -2) });
    tick();
    expect(drops('gold_ingot')).toBe(0);
    expect(mobs('piglin').filter((p) => p.aiState === 'bartering')).toHaveLength(1);
  });
});

describe('magma and the End', () => {
  it('resists lava and fire, stretches 8 slices and splits 1 → 2 → 4', () => {
    const { mgr, spawn, tick, mobs, drops, world } = setup('nether');
    world.setBlock(0, 9, -2, B.LAVA);
    const large = spawn('magma_cube');
    mgr.damageMob(large, 50, 'fire');
    mgr.damageMob(large, 50, 'lava');
    tick(0.1);
    expect(large.hp).toBe(large.maxHp);
    expect(large.mesh?.children.filter((o) => o.name.startsWith('slice-'))).toHaveLength(8);
    tick(0.3);
    tick(0.15);
    expect(large.mesh?.getObjectByName('slice-7')?.position.y).toBeGreaterThan(1);
    for (const size of [3, 2, 1]) {
      const cubes = mobs('magma_cube');
      expect(cubes).toHaveLength(2 ** (3 - size));
      for (const m of cubes) {
        expect(m).toBeInstanceOf(MagmaCube);
        expect((m as MagmaCube).size).toBe(size);
        mgr.damageMob(m, 30);
      }
    }
    expect(drops('magma_cream')).toBe(4);
  });
  it('links the nearest crystal, stops healing on destruction and safely resummons', () => {
    const { mgr, world, mobs, tick, bus, drops, player } = setup('end');
    world.addMarker({ type: 'dragon_fountain', ...pos() });
    world.addMarker({ type: 'end_crystal', ...pos(21, 1, 26) });
    world.addMarker({ type: 'end_crystal', ...pos(-20, 1, 26) });
    const win = vi.fn(),
      bar = vi.fn(),
      explode = vi.spyOn(mgr.particles, 'spawnExplosion');
    bus.on('dragon:defeated', win);
    bus.on('bossbar:update', bar);
    tick(0);
    const dragon = mobs('ender_dragon')[0] as EnderDragonEntity;
    const crystals = mobs('end_crystal') as EndCrystalEntity[];
    mgr.damageMob(dragon, 50);
    tick(0.5);
    expect(dragon.hp).toBeGreaterThan(150);
    expect(crystals.map((c) => c.beam.visible)).toEqual([true, false]);
    for (const c of crystals) mgr.damageMob(c, 1);
    expect(explode).toHaveBeenCalledTimes(2);
    const hp = dragon.hp;
    tick(0.25);
    expect(dragon.hp).toBe(hp);
    expect(bar).toHaveBeenCalledTimes(3);
    mgr.damageMob(dragon, 300);
    mgr.damageMob(dragon, 300);
    expect(win).toHaveBeenCalledTimes(1);
    expect(world.getBlock(0, 14, 0)).toBe(B.DRAGON_EGG);
    expect(world.getBlock(1, 10, 0)).toBe(B.END_PORTAL);
    expect(player.xp).toBeGreaterThan(0);
    expect(mgr.resummonDragon()?.hp).toBe(dragon.maxHp);
    expect(mgr.resummonDragon()).toBeNull();
    tick();
    expect(mobs('end_crystal')).toHaveLength(2);
    expect(mobs('ender_dragon')).toHaveLength(1);
    expect(world.getBlock(1, 10, 0)).toBe(B.AIR);
    expect(drops('dragon_egg')).toBe(1);
  });
  it('dives, launches a lingering cloud and perches within melee reach', () => {
    const { mgr, spawn, player, tick } = setup('end');
    const d = spawn('ender_dragon', pos(21, 0, 26), { fountainY: 10 }) as EnderDragonEntity;
    const breath = vi.spyOn(mgr.particles, 'spawnDragonBreath');
    for (let i = 0; i < 135; i++) tick(0.1);
    expect(d.phase).toBe(2);
    expect(breath.mock.calls.length).toBeGreaterThan(1);
    for (let i = 0; i < 75; i++) tick(0.1);
    expect(d.phase).toBe(3);
    expect(d.x).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(0);
    expect(d.hitSpheres().length).toBeGreaterThan(6);
    player.z = 5;
    tick(0.01);
    expect(mgr.combat.performMeleeAttack(pos(0, 5, 12), forward, 'netherite_sword')).toBe(1);
    expect(d.hp).toBe(192);
  });
  it('takes a direct arrow hit on a crystal and does not shoot through blocks', () => {
    const { mgr, spawn, tick, world } = setup('end');
    const c = spawn('end_crystal', pos(0, -5));
    world.setBlock(0, 11, -2, B.STONE);
    const shoot = () => {
      mgr.combat.fireArrow(pos(0, 0, 11.05), forward);
      tick(0.3);
    };
    shoot();
    expect(c.alive).toBe(true);
    world.setBlock(0, 11, -2, B.AIR);
    shoot();
    expect(c.alive).toBe(false);
  });
  it('uses eye direction, rejects water landings and drops pearls', () => {
    const { mgr, spawn, player, tick, drops, world } = setup('end');
    const e = spawn('enderman', pos(0, -8));
    player.yaw = Math.PI;
    tick(0);
    expect(e.aiState).toBe('idle');
    player.yaw = 0;
    player.pitch = Math.atan2(1.02, 8);
    tick(0);
    expect(e.aiState).toBe('angry');
    for (let x = -6; x <= 6; x++) for (let z = -14; z <= -2; z++) world.setBlock(x, 10, z, B.WATER);
    mgr.damageMob(e, 1);
    expect(e.x).toBe(0);
    expect(e.z).toBe(-8);
    mgr.damageMob(e, 50);
    expect([1, 2]).toContain(drops('ender_pearl'));
  });
});

describe('farm, loot and combat', () => {
  it('shears without damage, regrows wool only on grass, breeds once and respects cooldown', () => {
    const { mgr, world, bus, spawn, mobs, tick, drops, interact } = setup();
    const a = spawn('sheep') as PassiveAnimal;
    const hearts = vi.spyOn(mgr.particles, 'spawnHearts'),
      badge = vi.fn(),
      codex = vi.fn();
    bus.on('badge:unlocked', badge);
    bus.on('codex:unlocked', codex);
    expect(interact('shears')).toBe(true);
    expect(interact('shears')).toBe(false);
    expect(a.hp).toBe(a.maxHp);
    expect(a.hasWool).toBe(false);
    expect(drops('wool_white')).toBe(3);
    mgr.heldItemId = 'wheat';
    world.setBlock(0, 9, -2, B.DIRT);
    const ground = vi.spyOn(world, 'getBlock').mockImplementation((_x, y) => (y < 10 ? B.DIRT : B.AIR));
    tick(23);
    expect(a.hasWool).toBe(false);
    ground.mockRestore();
    world.setBlock(0, 9, -2, B.GRASS);
    tick(23);
    expect(a.hasWool).toBe(true);
    a.z = -2;
    spawn('sheep', pos(1, -2));
    expect(interact('wheat')).toBe(true);
    expect(interact('wheat', pos(1, 0, 10.8))).toBe(true);
    tick();
    tick();
    expect(mobs('sheep').filter((m) => m.isBaby)).toHaveLength(1);
    expect(hearts).toHaveBeenCalledTimes(3);
    expect(badge).toHaveBeenCalledTimes(1);
    expect(codex).toHaveBeenCalledWith({ key: 'baby_animal' });
    expect(a.breedCooldown).toBeGreaterThan(0);
    expect(interact('wheat')).toBe(false);
    mgr.damageMob(a, 1);
    expect(a.aiState).toBe('flee');
    expect(a.hurtFlashTimer).toBeGreaterThan(0);
    mgr.damageMob(a, 20);
    expect(drops('raw_mutton')).toBe(1);
    expect(drops('wool_white')).toBe(5);
    expect(mgr.items.get('raw_mutton')?.category).toBe('food');
  });
  it.each([
    ['pig', 'carrot'],
    ['cow', 'wheat'],
    ['chicken', 'wheat_seeds']
  ])('lures %s with %s at nine blocks', (type, food) => {
    const { mgr, spawn, tick } = setup();
    const animal = spawn(type, pos(9));
    mgr.heldItemId = food;
    tick(0.1);
    expect(animal.aiState).toBe('follow');
    expect(animal.x).toBeLessThan(9);
    mgr.heldItemId = null;
    tick(0.1);
    expect(animal.aiState).toBe('idle');
  });
  it('bounces, rejects pickup for a full bag, emits once on success and expires at 300 seconds', () => {
    const pickup = vi.fn(() => false);
    const { mgr, bus, drops, tick } = setup('overworld', pickup);
    const picked = vi.fn(),
      sound = vi.fn();
    bus.on('item:picked', picked);
    bus.on('sound:play', sound);
    const item = mgr.drops.spawn('gold_nugget', 1, pos(5, 0, 11), 'overworld', { x: 0, y: 0, z: 0 });
    tick(0.4);
    expect(item.vy).toBeGreaterThan(0);
    expect(item.mesh.rotation.y).toBeGreaterThan(0);
    bus.emit('item:spawn_drop', { ...pos(1.5), dimension: 'overworld', itemId: 'wheat', count: 3 });
    tick(0.6);
    expect(pickup).toHaveBeenCalled();
    expect(drops('wheat')).toBe(3);
    expect(picked).not.toHaveBeenCalled();
    pickup.mockReturnValue(true);
    tick(0.1);
    tick(0.1);
    expect(picked).toHaveBeenCalledTimes(1);
    expect(picked).toHaveBeenCalledWith({ itemId: 'wheat', count: 3 });
    expect(sound).toHaveBeenCalledWith({ kind: 'pickup' });
    expect(drops('wheat')).toBe(0);
    tick(300);
    expect(drops('gold_nugget')).toBe(0);
    expect(item.mesh.parent).toBeNull();
  });
  it('teleports a pearl throw to a supported dry cell and skips unsafe void impacts', () => {
    const { mgr, player, tick, world } = setup();
    mgr.combat.throwEnderPearl(pos(0, 0, 11.62), { x: 0, y: -0.3, z: -1 });
    tick(0.6);
    expect(player.z).toBeLessThan(-2);
    expect(player.y).toBe(10);
    const previous = player.z;
    vi.spyOn(world, 'getBlock').mockImplementation((_x, y) => (y < 10 ? B.MAGMA_BLOCK : B.AIR));
    mgr.combat.throwEnderPearl(pos(0, previous, 11.62), { x: 0, y: -0.3, z: -1 });
    tick(0.6);
    expect(player.z).toBe(previous);
  });
  it('sweeps in front, checks line of sight and uses weapon attackDamage', () => {
    const { spawn, mgr, world } = setup();
    const a = spawn('zombie'),
      b = spawn('skeleton', pos(1, -2)),
      behind = spawn('creeper', pos(0, 2));
    const arc = vi.spyOn(mgr.particles, 'spawnSwordArc');
    expect(mgr.combat.performMeleeAttack(pos(0, 0, 11), forward, 'netherite_sword')).toBe(2);
    expect(a.hp).toBe(12);
    expect(b.hp).toBe(12);
    expect(behind.hp).toBe(20);
    expect(arc).toHaveBeenCalledTimes(1);
    world.setBlock(0, 11, -1, B.STONE);
    world.setBlock(0, 10, -1, B.STONE);
    expect(mgr.combat.performMeleeAttack(pos(0, 0, 11), forward, 'iron_axe')).toBe(0);
  });
  it('calms a 28-block lantern pack with one gift', () => {
    const { spawn, mgr, drops, interact } = setup('nether');
    const tail = spawn('lanterntail'),
      ally = spawn('lanterntail', pos(28, -2)),
      far = spawn('lanterntail', pos(29, -2));
    mgr.damageMob(tail, 1);
    expect(ally.aiState).toBe('angry');
    expect(far.aiState).toBe('idle');
    expect(interact('gold_nugget')).toBe(true);
    expect(ally.aiState).toBe('idle');
    expect(drops('apple')).toBe(1);
  });
  it.each(['skeleton', 'piglin'])('%s fires an arrow and armor mitigates incoming damage', (type) => {
    const { spawn, tick, bus, player } = setup();
    player.equipment.helmet = 'iron_helmet';
    const hurt = vi.fn();
    bus.on('player:damaged', hurt);
    spawn(type, pos(0, -8), { variant: 'ranged' });
    tick(0.5);
    expect(hurt).toHaveBeenCalledTimes(1);
    expect(player.hp).toBeGreaterThan(type === 'piglin' ? 16 : 17);
    expect(player.hp).toBeLessThan(20);
  });
  it('respawns a survival player with equipment intact and prevents daylight attacks', () => {
    const { spawn, tick, player } = setup();
    spawn('zombie', pos(0, -1));
    player.hp = 1;
    tick(0.01, false);
    expect(player.hp).toBe(1);
    tick();
    expect(player.hp).toBe(20);
    expect(player.x).toBe(6);
    expect(player.equipment.helmet).toBe('golden_helmet');
  });
  it('leaves terrain intact on a creeper blast', () => {
    const { spawn, tick, world, player } = setup();
    const edits = vi.spyOn(world, 'setBlock');
    const c = spawn('creeper', pos(0, -1));
    tick(1);
    expect(c.mesh?.scale.x).toBeGreaterThan(1);
    tick(0.7);
    expect(c.alive).toBe(false);
    expect(player.hp).toBeLessThan(20);
    expect(edits).not.toHaveBeenCalled();
  });
});

describe('live biome integration', () => {
  it('loads eight spires, retains destroyed crystals on reentry and places the egg on the fountain', () => {
    const { mgr, player, bus, blocks, world: overworld } = setup();
    const biomes = new BiomeRegistry();
    biomes.autoDiscover(blocks, mgr.items);
    const end = new ChunkManager({ dimension: 'end', seed: 13, biomes, blocks });
    end.ensureChunksAround(0, 0, 3);
    const enter = () => {
      Object.assign(player, pos(0, 22, 66), { dimension: 'end' });
      bus.emit('dimension:changed', { from: 'overworld', to: 'end' });
      mgr.update(0.016, end, blocks, player, false);
    };
    const crystals = () => mgr.listInDimension('end').filter((m) => m.type === 'end_crystal');
    enter();
    expect(crystals()).toHaveLength(8);
    mgr.damageMob(crystals()[0], 1);
    player.dimension = 'overworld';
    bus.emit('dimension:changed', { from: 'end', to: 'overworld' });
    mgr.update(0.016, overworld, blocks, player, false);
    expect(crystals().every((m) => !m.mesh?.visible)).toBe(true);
    enter();
    expect(crystals()).toHaveLength(7);
    const dragons = mgr.listInDimension('end').filter((m) => m.type === 'ender_dragon');
    expect(dragons).toHaveLength(1);
    mgr.damageMob(dragons[0], 200);
    expect(end.getBlock(0, 65, 0)).toBe(B.DRAGON_EGG);
    expect(end.getBlock(0, 64, 0)).toBe(B.BEDROCK);
    expect(end.getBlock(1, 61, 0)).toBe(B.END_PORTAL);
    mgr.resummonDragon();
    expect(crystals()).toHaveLength(8);
    expect(end.getBlock(0, 65, 0)).toBe(B.AIR);
  });
  it('rolls the night table in already loaded terrain at dusk', () => {
    const { mgr, player, world, blocks } = setup();
    const biomes = new BiomeRegistry();
    biomes.autoDiscover(blocks, mgr.items);
    const plains = biomes.get('plains_sky')!;
    vi.spyOn(world, 'getBiomeAt').mockReturnValue(plains);
    mgr.createSpawnAdapter(
      () => 'night',
      () => player.difficulty
    );
    mgr.update(0.016, world, blocks, player, false);
    expect(mgr.listInDimension('overworld')).toHaveLength(0);
    mgr.update(0.016, world, blocks, player, true);
    const mobs = mgr.listInDimension('overworld');
    expect(mobs.length).toBeGreaterThan(0);
    expect(mobs.every((m) => ['zombie', 'creeper', 'skeleton'].includes(m.type))).toBe(true);
  });
});

describe('player integration', () => {
  it('advances immunity once with or without a PlayerController', () => {
    const { player, world, blocks, spawn, tick } = setup();
    const controller = new PlayerController(player, world, blocks);
    spawn('zombie', pos(0, -1));
    tick();
    expect(player.hurtCooldown).toBeCloseTo(0.6);
    controller.update(0.05, {});
    const remaining = player.hurtCooldown;
    expect(remaining).toBeLessThan(0.6);
    tick(0.05);
    expect(player.hurtCooldown).toBeCloseTo(remaining);
    tick(0.05);
    expect(player.hurtCooldown).toBeCloseTo(remaining - 0.05);
    const hp = player.hp;
    tick(1.2);
    expect(player.hp).toBeLessThan(hp);
  });
  it('requests travel to a cross-dimension spawn without clearing equipment or XP', () => {
    const { bus, player, tick, spawn } = setup('nether');
    const travel = vi.fn();
    bus.on('dimension:request_travel', travel);
    player.spawnPoint = { ...pos(8), dimension: 'overworld' };
    player.hp = 1;
    player.xp = 17;
    spawn('magma_cube', pos(0, -1));
    tick();
    expect(travel).toHaveBeenCalledWith({ targetDimension: 'overworld', targetPos: pos(8) });
    expect(player.hp).toBe(player.maxHp);
    expect(player.xp).toBe(17);
    expect(player.equipment.helmet).toBe('golden_helmet');
  });
  it('makes a manager-owned drop available for pickup only in its own dimension', () => {
    const { mgr, world, player, blocks } = setup();
    const accept = vi.fn(() => true);
    mgr.drops.spawn('emerald', 1, pos(), 'end');
    mgr.drops.update(1, world, blocks, player, accept);
    expect(accept).not.toHaveBeenCalled();
    expect(mgr.drops.listInDimension('end')[0].mesh.visible).toBe(false);
    mgr.drops.clearDimension('end');
    expect(mgr.drops.listInDimension('end')).toHaveLength(0);
  });
});

describe('melee targeting and knockback', () => {
  const eye = pos(0, 0, 11.62);
  it.each([B.TALL_GRASS, B.POPPY, B.WEEPING_VINES, B.CRIMSON_FUNGUS, B.WHEAT_CROP])(
    'sees and hits through non-solid plant %i',
    (plant) => {
      const { mgr, spawn, world, blocks } = setup();
      const origin = pos(0.5, 0.5, 11.25);
      world.setBlock(0, 11, -1, plant);
      expect(blocks.isSolid(plant)).toBe(false);
      expect(raycastVoxel(world, blocks, origin, forward, 4.2).blockId).toBe(plant);
      for (const type of ['piglin', 'enderman']) {
        const mob = spawn(type, pos(0.5, -2.5));
        expect(mgr.combat.findTargetMob(origin, forward, 4.2)?.id).toBe(mob.id);
        expect(mgr.combat.performMeleeAttack(origin, forward, 'netherite_sword')).toBe(1);
        expect(mob.hp).toBe(mob.maxHp - 8);
        mob.alive = false;
      }
    }
  );
  it.each(['enderman', 'piglin', 'zombie', 'skeleton'])('covers the shoulder and head of a %s', (type) => {
    const { mgr, spawn } = setup();
    const mob = spawn(type, pos(0.43, -4.15));
    for (const height of [mob.height * 0.65, mob.height - 0.1]) {
      const dir = { x: 0, y: height - 1.62, z: -4.15 };
      expect(mgr.combat.findTargetMob(eye, dir, 4.2)?.id).toBe(mob.id);
    }
  });
  it('prioritizes the rendered target for a single hit and interaction, even over an eye hit', () => {
    const { mgr, spawn, bus } = setup();
    const other = spawn('zombie');
    const villager = spawn('villager', pos(1.25, -3));
    const cameraRay = { origin: pos(1.25, 3, 11.62), dir: forward };
    const trade = vi.fn();
    bus.on('villager:open_trade', trade);
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, cameraRay)?.id).toBe(villager.id);
    expect(mgr.combat.tryInteractMob(eye, forward, null, () => false, { cameraRay })).toBe(true);
    expect(trade).toHaveBeenCalledWith(expect.objectContaining({ entityId: villager.id }));
    expect(mgr.combat.performMeleeAttack(eye, forward, null, { cameraRay })).toBe(1);
    expect(villager.hp).toBe(villager.maxHp - 1);
    expect(other.hp).toBe(other.maxHp);
  });
  it('honors a validated primary even when both rays have moved to another mob', () => {
    const { mgr, spawn } = setup();
    const target = spawn('piglin', pos(3, 0));
    const other = spawn('zombie');
    const hits = mgr.combat.performMeleeAttack(eye, forward, null, {
      primaryTarget: target,
      cameraRay: { origin: pos(0, 3, 11.62), dir: forward }
    });
    expect(hits).toBe(1);
    expect(target.hp).toBe(target.maxHp - 1);
    expect(other.hp).toBe(other.maxHp);
  });
  it('rechecks walls, reach and life for camera and supplied targets', () => {
    const { mgr, spawn, world } = setup();
    const m = spawn('villager', pos(1.5, -2));
    const cameraRay = { origin: pos(1.5, 2, 11.62), dir: forward };
    const attack = () =>
      mgr.combat.performMeleeAttack(eye, forward, 'netherite_sword', { primaryTarget: m, cameraRay });
    const interact = () =>
      mgr.combat.tryInteractMob(eye, forward, null, () => true, { targetMob: m, cameraRay });
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, cameraRay)?.id).toBe(m.id);
    world.setBlock(0, 11, -1, B.STONE);
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, cameraRay)).toBeUndefined();
    expect(attack()).toBe(0);
    expect(interact()).toBe(false);
    world.setBlock(0, 11, -1, B.AIR);
    world.setBlock(1, 11, 0, B.STONE);
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, cameraRay)).toBeUndefined();
    world.setBlock(1, 11, 0, B.AIR);
    m.z = 3;
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, cameraRay)).toBeUndefined();
    m.z = -5;
    expect(attack()).toBe(0);
    expect(interact()).toBe(false);
    m.z = -2;
    m.alive = false;
    expect(attack()).toBe(0);
    expect(interact()).toBe(false);
  });
  it('sweeps a close crowd across a steep pitch but skips rear and overhead mobs', () => {
    const { mgr, spawn } = setup();
    const near = spawn('zombie', pos(0.3, 0));
    const side = spawn('skeleton', pos(-1.9, -0.4));
    const front = spawn('piglin', pos(1.9, -1.2));
    const rear = spawn('creeper', pos(0, 1.5));
    const high = spawn('piglin', pos(1, 0, 13));
    const down = { x: 0, y: -6, z: -1 };
    expect(mgr.combat.findPointBlankMob(eye, down)?.id).toBe(near.id);
    expect(mgr.combat.performMeleeAttack(eye, down, 'netherite_sword')).toBe(3);
    for (const mob of [near, side, front]) expect(mob.hp).toBe(mob.maxHp - 8);
    for (const mob of [rear, high]) expect(mob.hp).toBe(mob.maxHp);
  });
  it.each(['player', 'arrow'] as const)(
    'preserves %s knockback during chase and then resumes pursuit',
    (source) => {
      const { mgr, spawn, tick, player } = setup();
      const target = spawn('zombie', pos(0, -1));
      mgr.damageMob(target, 1, source);
      expect(target.vy).toBeGreaterThan(0);
      tick(0.1);
      expect(target.z).toBeLessThan(-1.5);
      expect(target.y).toBeGreaterThan(10);
      tick(0.1);
      expect(target.z).toBeLessThan(-2);
      expect(player.hp).toBe(20);
      tick(0.08);
      expect(target.vz).toBeGreaterThan(0);
    }
  );
  it('keeps flying and anchored entities free of impulse and ignores environmental hits', () => {
    const { mgr, spawn } = setup('end');
    const dragon = spawn('ender_dragon');
    const crystal = spawn('end_crystal');
    const zombie = spawn('zombie');
    mgr.damageMob(dragon, 1);
    mgr.damageMob(crystal, 0.5, 'arrow');
    mgr.damageMob(zombie, 1, 'fire');
    for (const mob of [dragon, crystal, zombie]) {
      expect(mob.hp).toBeLessThan(mob.maxHp);
      expect([mob.vx, mob.vy, mob.vz]).toEqual([0, 0, 0]);
    }
  });
});

describe('directional melee and Enderman recovery', () => {
  const eye = pos(0, 0, 11.62);
  const cameraRay = { origin: pos(0, 3.4, 11.62), dir: forward };
  it.each([0.15, 1, 2.5])('ignores a villager %s m behind the player on both rays and in sweeps', (z) => {
    const { mgr, spawn } = setup();
    const rear = spawn('villager', pos(0, z));
    const front = spawn('enderman');
    const combat = mgr.combat;
    expect(combat.findTargetMob(eye, forward, 4.2, cameraRay)?.id).toBe(front.id);
    expect(combat.tryInteractMob(eye, forward, null, () => true, { cameraRay, targetMob: rear })).toBe(false);
    expect(
      combat.performMeleeAttack(eye, forward, 'netherite_sword', { cameraRay, primaryTarget: rear })
    ).toBe(1);
    expect(front.hp).toBe(32);
    expect(rear.hp).toBe(rear.maxHp);
    front.alive = false;
    expect(combat.findPointBlankMob(eye, forward)).toBeUndefined();
    expect(combat.performMeleeAttack(eye, forward, 'netherite_sword', { cameraRay })).toBe(0);
  });
  it('keeps a direct eye hit ahead of a padded camera hit', () => {
    const { mgr, spawn } = setup();
    const target = spawn('enderman');
    spawn('enderman', pos(1.45, -1));
    const camera = { origin: pos(1, 3, 11.62), dir: forward };
    expect(mgr.combat.findTargetMob(eye, forward, 4.2, camera)?.id).toBe(target.id);
  });
  it('does not silently assist an empty pickaxe swing next to an animal', () => {
    const { mgr, spawn } = setup();
    const sheep = spawn('sheep', pos(1, -0.6));
    expect(mgr.combat.performMeleeAttack(eye, forward, 'netherite_pickaxe')).toBe(0);
    expect(sheep.hp).toBe(sheep.maxHp);
    expect(mgr.combat.performMeleeAttack(eye, forward, 'netherite_sword')).toBe(1);
  });
  it('stops an Enderman impulse at a void edge and keeps it on the island', () => {
    const { mgr, spawn, tick, world } = setup('end');
    for (let z = -5; z <= -2; z++) for (let y = -14; y < 10; y++) world.setBlock(0, y, z, B.AIR);
    const m = spawn('enderman', pos(0.5, -0.9));
    mgr.damageMob(m, 8);
    for (let i = 0; i < 40; i++) {
      tick(0.05);
      expect(m.alive).toBe(true);
      expect(m.z).toBeGreaterThanOrEqual(-1);
      expect(m.y).toBeGreaterThanOrEqual(10);
    }
  });
  it('restarts delayed teleport on a second hit and never teleports after death', () => {
    const { mgr, spawn, tick, bus } = setup('end');
    const sounds: string[] = [];
    bus.on('sound:play', ({ kind }) => sounds.push(kind));
    const teleports = () => sounds.filter((k) => k === 'enderman_teleport').length;
    const m = spawn('enderman', pos(0, -9));
    mgr.damageMob(m, 8);
    tick(0.3);
    mgr.damageMob(m, 8);
    tick(0.4);
    expect(teleports()).toBe(0);
    tick(0.24);
    expect(teleports()).toBe(1);
    mgr.damageMob(m, 8);
    tick(0.1);
    mgr.damageMob(m, 100);
    expect(m.hp).toBe(0);
    tick(4);
    expect(teleports()).toBe(1);
  });
});

it('uses the same plant collision for a fast arrow and its target in a single physics step', () => {
  const { mgr, spawn, world, tick } = setup('nether');
  world.setBlock(0, 11, -1, B.WEEPING_VINES);
  const piglin = spawn('piglin', pos(0.5, -0.95));
  mgr.combat.fireArrow(pos(0.5, 0.3, 11.25), forward, 5);
  tick(1 / 30);
  expect(piglin.hp).toBe(piglin.maxHp);
});

it('drops follow-up targeting on a turn, obstruction, death or expiry', () => {
  const { mgr, spawn, world, tick } = setup('end');
  const eye = pos(0, 0, 11.62);
  const m = spawn('enderman', pos(0, -1.4));
  expect(mgr.combat.performMeleeAttack(eye, forward, 'netherite_sword')).toBe(1);
  tick(0.2);
  expect(mgr.combat.findFollowUp(eye, forward)?.id).toBe(m.id);
  expect(mgr.combat.findFollowUp(eye, { x: 0, y: 0, z: 1 })).toBeUndefined();
  world.setBlock(0, 11, -1, B.END_STONE);
  expect(mgr.combat.findFollowUp(eye, forward)).toBeUndefined();
  world.setBlock(0, 11, -1, B.AIR);
  tick(0.41);
  expect(mgr.combat.findFollowUp(eye, forward)).toBeUndefined();
  mgr.combat.performMeleeAttack(eye, forward, 'netherite_sword');
  mgr.damageMob(m, 100);
  expect(mgr.combat.findFollowUp(eye, forward)).toBeUndefined();
});

describe('overworld darkness and sunrise', () => {
  const monsters = ['zombie', 'skeleton', 'creeper'];
  function habitat(type: string) {
    const env = setup();
    const { world, mgr, blocks, player } = env;
    const biomes = new BiomeRegistry();
    biomes.autoDiscover(blocks, mgr.items);
    const biome = biomes.get('plains_sky')!;
    vi.spyOn(world, 'getBiomeAt').mockReturnValue({
      ...biome,
      spawns: biome.spawns.filter((r) => r.mobType === type).map((r) => ({ ...r, maxPerArea: 1 }))
    });
    mgr.createSpawnAdapter(
      () => (mgr.context().isNight ? 'night' : 'day'),
      () => player.difficulty
    );
    return env;
  }

  it.each(monsters)('allows %s only in dark cells, respecting the timer and area cap', (type) => {
    const { tick, mobs, world, player } = habitat(type);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const light = vi.spyOn(world, 'getLight');
    tick(0, false);
    expect(mobs(type)).toHaveLength(0);
    light.mockReturnValue({ sky: 15, block: 8, combined: 15 });
    tick(0);
    expect(mobs(type)).toHaveLength(0);
    light.mockReturnValue({ sky: 15, block: 7, combined: 15 });
    tick(7);
    expect(mobs(type)).toHaveLength(0);
    tick(1);
    const [mob] = mobs(type);
    expect(mob).toBeDefined();
    const r = Math.hypot(mob.x - player.x, mob.z - player.z);
    expect(r).toBeGreaterThanOrEqual(14);
    expect(r).toBeLessThanOrEqual(32);
    tick(8);
    expect(mobs(type)).toHaveLength(1);
  });

  it.each(monsters)('requires both light levels at most 7 in a daytime cave for %s', (type) => {
    const { tick, mobs, world } = habitat(type);
    vi.spyOn(world, 'getBlock').mockImplementation((_x, y) => (y < 10 || y === 14 ? B.STONE : B.AIR));
    vi.spyOn(world, 'getSurfaceY').mockReturnValue(14);
    const light = vi.spyOn(world, 'getLight');
    for (const [sky, block] of [
      [8, 7],
      [7, 8],
      [7, 7]
    ]) {
      light.mockReturnValue({ sky, block, combined: Math.max(sky, block) });
      tick(9, false);
      expect(mobs(type)).toHaveLength(sky === 7 && block === 7 ? 1 : 0);
    }
    expect(mobs(type)[0].y).toBe(10);
  });

  it.each(['skeleton', 'zombie'])('burns an exposed %s in five fire ticks and drops loot', (type) => {
    const { mgr, spawn, tick, drops, mobs, player } = setup();
    const mob = spawn(type, pos(6));
    const sparks = vi.spyOn(mgr.particles, 'spawnEmbers');
    tick(0.1);
    expect(mob.isBurning).toBe(false);
    tick(0.1, false);
    expect(mob.isBurning).toBe(true);
    expect(mob.mesh?.getObjectByName('flames')?.visible).toBe(true);
    expect(sparks).toHaveBeenCalled();
    tick(1.1, false);
    expect(mob.hp).toBe(16);
    tick(3.6, false);
    expect(mob.hp).toBe(4);
    tick(1.2, false);
    expect(player.hp).toBe(20);
    expect(mobs(type)).toHaveLength(0);
    if (type === 'skeleton') {
      expect([1, 2]).toContain(drops('arrow'));
      expect([1, 2]).toContain(drops('bone'));
    } else {
      expect(drops('rotten_flesh')).toBe(1);
      expect(mgr.items.get('rotten_flesh')?.foodRestore).toBe(2);
    }
  });

  it.each(['zombie', 'skeleton'])('sends a burning %s toward shelter instead of the player', (type) => {
    const { world, spawn, tick } = setup();
    const mob = spawn(type, pos(3.5, 0.5));
    world.setBlock(6, 13, 0, B.STONE);
    tick(0.05, false);
    expect(mob.isBurning).toBe(true);
    expect(mob.vx).toBeGreaterThan(0);
    for (let i = 0; i < 14; i++) tick(0.05, false);
    expect(mob.isBurning).toBe(false);
    expect(mob.hp).toBe(20);
    world.setBlock(6, 13, 0, B.AIR);
    tick(0.01, false);
    expect(mob.isBurning).toBe(true);
    world.setBlock(Math.floor(mob.x), 10, Math.floor(mob.z), B.WATER);
    tick(0.01, false);
    expect(mob.isBurning).toBe(false);
  });

  it('clears far monsters at dawn and outdoor survivors on sleep without loot or kills', () => {
    const { world, tick, spawn, mgr, bus } = setup();
    const killed = vi.fn();
    bus.on('mob:killed', killed);
    const far = monsters.map((t) => spawn(t, pos(23)));
    const near = monsters.map((t) => spawn(t, pos(5)));
    const cave = spawn('skeleton', pos(-5));
    world.setBlock(-5, 14, 0, B.STONE);
    tick(0, false);
    expect(far.every((m) => !m.alive)).toBe(true);
    expect(near.every((m) => m.alive)).toBe(true);
    bus.emit('player:slept', { dayNumber: 2 });
    expect(near.every((m) => !m.alive && !m.mesh?.parent)).toBe(true);
    expect(cave.alive).toBe(true);
    expect(killed).not.toHaveBeenCalled();
    expect(mgr.drops.listInDimension('overworld')).toHaveLength(0);
  });

  it('removes incoming skeleton arrows on sleep without deleting the player’s arrow', () => {
    const { mgr, bus, tick, spawn, scene, player } = setup();
    spawn('skeleton', pos(0, -8));
    for (let i = 0; i < 10; i++) tick(0.05);
    const incoming = scene.getObjectByName('arrow');
    expect(incoming).toBeDefined();
    mgr.combat.fireArrow(pos(0, 0, 11), { x: 1, y: 0, z: 0 });
    bus.emit('player:slept', { dayNumber: 2 });
    expect(incoming?.parent).toBeNull();
    expect(scene.getObjectByName('arrow')).toBeDefined();
    tick(0.5, false);
    expect(player.hp).toBe(player.maxHp);
  });

  it('warns once, swells and explodes only at close range in daylight', () => {
    const { spawn, tick, bus, player } = setup();
    const mob = spawn('creeper', pos(6));
    const sounds: string[] = [];
    bus.on('sound:play', ({ kind }) => sounds.push(kind));
    tick(2, false);
    expect(mob.isBurning).toBe(false);
    expect(mob.x).toBe(6);
    player.x = 4;
    tick(0.5, false);
    expect(mob.aiState).toBe('fuse');
    expect(mob.mesh?.scale.x).toBeGreaterThan(1);
    tick(1.2, false);
    expect(sounds.filter((s) => s === 'creeper_hiss')).toHaveLength(1);
    expect(sounds).toContain('explosion');
    expect(mob.alive).toBe(false);
  });

  it('chases after provocation even in daylight', () => {
    const { spawn, mgr, tick } = setup();
    const mob = spawn('creeper', pos(6));
    mgr.damageMob(mob, 1);
    tick(0.3, false);
    expect(mob.aiState).toBe('chase');
    expect(mob.vx).toBeLessThan(0);
  });

  it('backs away, strafes, and shoots while returning to bow range', () => {
    const { spawn, mgr, tick } = setup();
    const mob = spawn('skeleton', pos(3));
    const shoot = vi.spyOn(mgr.combat, 'shoot');
    tick(0.05);
    expect(mob.vx).toBeGreaterThan(0);
    expect(mob.vz).not.toBe(0);
    expect(shoot).not.toHaveBeenCalled();
    for (let i = 0; i < 50; i++) tick(0.05);
    expect(Math.hypot(mob.x, mob.z)).toBeGreaterThanOrEqual(7);
    expect(Math.hypot(mob.x, mob.z)).toBeLessThanOrEqual(13);
    expect(shoot).toHaveBeenCalled();
    mob.x = 16;
    tick(0.05);
    expect(mob.vx).toBeLessThan(0);
  });
});

describe('mob reactions and animal behaviour', () => {
  it('flashes, takes water damage and immediately teleports to a dry landing', () => {
    const { spawn, world, tick } = setup('end');
    const mob = spawn('enderman', pos(0.5, -2.5));
    world.setBlock(0, 10, -3, B.WATER);
    tick(0.05);
    expect(mob.hp).toBe(38);
    expect(mob.hurtFlashTimer).toBeGreaterThan(0);
    expect(Math.hypot(mob.x - 0.5, mob.z + 2.5)).toBeGreaterThan(2);
    expect(world.getBlock(Math.floor(mob.x), mob.y, Math.floor(mob.z))).toBe(B.AIR);
  });
  it('dodges the player arrow before impact while remaining vulnerable to a sword', () => {
    const { spawn, mgr, tick, player } = setup('end');
    const mob = spawn('enderman', pos(0, -4));
    const eye = pos(0, 0, 11.62);
    mgr.combat.fireArrow(eye, forward, 8);
    tick(0.05);
    expect(Math.hypot(mob.x, mob.z + 4)).toBeLessThan(0.1);
    tick(0.1);
    expect(Math.hypot(mob.x, mob.z + 4)).toBeGreaterThan(2);
    expect(mob.hp).toBe(40);
    Object.assign(player, pos(mob.x, mob.z + 2));
    mgr.combat.performMeleeAttack(pos(player.x, player.z, 11.62), forward, 'iron_sword');
    expect(mob.hp).toBeLessThan(40);
  });
  it.each([B.SOUL_LANTERN, B.SOUL_SAND])('makes an angry piglin retreat from %i', (id) => {
    const { spawn, player, world, tick } = setup('nether');
    player.equipment.helmet = null;
    const piglin = spawn('piglin', pos(4.5, 0.5), { variant: 'melee' });
    world.setBlock(2, 10, 0, id);
    tick(0.05);
    expect(piglin.aiState).toBe('flee');
    expect(piglin.vx).toBeGreaterThan(0);
    world.setBlock(2, 10, 0, B.AIR);
    tick(0.3);
    expect(piglin.aiState).toBe('angry');
    expect(piglin.vx).toBeLessThan(0);
  });
  it('walks to visible gold, picks up one ingot and throws one reward', () => {
    const { mgr, bus, spawn, drops, world, tick } = setup('nether');
    const piglin = spawn('piglin', pos(3.5, 0.5));
    const rewarded = vi.fn();
    bus.on('piglin:bartered', rewarded);
    mgr.drops.spawn('gold_ingot', 1, pos(10.5, 0.5, 10.2), 'nether', { x: 0, y: 0, z: 0 });
    for (const y of [10, 11]) world.setBlock(6, y, 0, B.STONE);
    tick(0);
    expect(piglin.aiState).toBe('neutral');
    for (const y of [10, 11]) world.setBlock(6, y, 0, B.AIR);
    tick(0.05);
    expect(piglin.aiState).toBe('seek_gold');
    expect(piglin.vx).toBeGreaterThan(0);
    expect(drops('gold_ingot')).toBe(1);
    for (let i = 0; i < 45; i++) tick(0.05);
    expect(piglin.aiState).toBe('bartering');
    expect(drops('gold_ingot')).toBe(0);
    for (let i = 0; i < 51; i++) tick(0.05);
    expect(rewarded).toHaveBeenCalledTimes(1);
  });
  it('lands on lava, jumps again and ignores fall damage', () => {
    const { spawn, mgr, tick, world } = setup('nether');
    const cube = spawn('magma_cube', pos(3, 0, 22));
    world.setBlock(3, 9, 0, B.LAVA);
    mgr.damageMob(cube, 30, 'fall');
    tick(1.3);
    expect(cube.y).toBe(10);
    tick(0.05);
    expect(cube.vy).toBeGreaterThan(0);
    expect(cube.hp).toBe(cube.maxHp);
  });
  it('uses grass only after grazing and cancels when the grass disappears', () => {
    const { world, spawn, tick } = setup();
    const sheep = spawn('sheep', pos(3, 0), { hasWool: false }) as PassiveAnimal;
    tick(0.5, false);
    expect(sheep.aiState).toBe('eating');
    expect(sheep.hasWool).toBe(false);
    expect(world.getBlock(3, 9, 0)).toBe(B.GRASS);
    world.setBlock(3, 9, 0, B.DIRT);
    tick(0, false);
    expect(sheep.hasWool).toBe(false);
    world.setBlock(3, 9, 0, B.GRASS);
    tick(1.3, false);
    expect(sheep.hasWool).toBe(false);
    tick(0.4, false);
    expect(sheep.hasWool).toBe(true);
    expect(world.getBlock(3, 9, 0)).toBe(B.DIRT);
  });
  it('caps chicken descent on every physics step and lays eggs or feathers', () => {
    const { spawn, tick, drops } = setup();
    const bird = spawn('chicken', pos(0, 0, 24));
    bird.vy = -10;
    tick(1);
    expect(bird.vy).toBeCloseTo(-2.4);
    expect(bird.y).toBeCloseTo(21.6);
    for (let i = 0; i < 151; i++) tick(1);
    expect(drops('egg') + drops('feather')).toBeGreaterThanOrEqual(1);
  });
  it('chases a villager without hurting them when the player is far away', () => {
    const { spawn, tick } = setup();
    const zombie = spawn('zombie', pos(30));
    const villager = spawn('villager', pos(37));
    tick(0.05);
    expect(zombie.vx).toBeGreaterThan(0);
    expect(villager.aiState).toBe('flee');
    for (let i = 0; i < 80; i++) tick(0.05);
    expect(villager.hp).toBe(20);
  });
  it.each(['zombie', 'creeper'])('runs home at night or when a %s approaches by day', (type) => {
    const { spawn, tick } = setup();
    const villager = spawn('villager', pos(2));
    villager.x = 7;
    tick(0.05);
    expect(villager.aiState).toBe('flee');
    expect(villager.vx).toBeLessThan(0);
    tick(0.05, false);
    expect(villager.aiState).toBe('idle');
    spawn(type, pos(13));
    tick(0.05, false);
    expect(villager.aiState).toBe('flee');
    expect(villager.vx).toBeLessThan(0);
  });
});

it('uses the light threshold for every member of a new chunk pack', () => {
  const { mgr, blocks } = setup();
  const biomes = new BiomeRegistry();
  biomes.autoDiscover(blocks, mgr.items);
  const flat = new BiomeRegistry();
  flat.register({
    ...biomes.get('plains_sky')!,
    computeHeight: () => 60,
    populateChunk: undefined,
    spawns: [{ mobType: 'zombie', minPack: 1, maxPack: 2, maxPerArea: 4, weight: 1 }]
  });
  const spawnPack = vi.fn();
  const world = new ChunkManager({
    biomes: flat,
    blocks,
    mobs: { timeOfDay: () => 'night', difficulty: () => 'normal', countNearby: () => 0, spawnPack }
  });
  const light = vi.spyOn(world, 'getLight').mockReturnValue({ sky: 15, block: 8, combined: 15 });
  world.ensureChunk(0, 0);
  expect(light).toHaveBeenCalled();
  expect(spawnPack).not.toHaveBeenCalled();
  light.mockReturnValue({ sky: 15, block: 7, combined: 15 });
  world.ensureChunk(1, 0);
  expect(spawnPack).toHaveBeenCalled();
  world.dispose();
});

it.each([B.WATER, B.OAK_LEAVES])('keeps sheltered undead safe beneath or inside block %i', (id) => {
  const { world, spawn, tick } = setup();
  const mobs = [spawn('zombie', pos(-4.5, 0.5)), spawn('skeleton', pos(4.5, 0.5))];
  for (const m of mobs) world.setBlock(Math.floor(m.x), id === B.WATER ? 10 : 13, 0, id);
  for (let i = 0; i < 130; i++) tick(0.05, false);
  for (const m of mobs) {
    expect(m.hp).toBe(20);
    expect(m.isBurning).toBe(false);
  }
});

it('escapes into nearby water and resumes pursuit after sunset', () => {
  const { world, spawn, tick } = setup();
  const zombie = spawn('zombie', pos(3.5, 0.5));
  world.setBlock(5, 10, 0, B.WATER);
  for (let i = 0; i < 20; i++) tick(0.05, false);
  expect(Math.floor(zombie.x)).toBe(5);
  expect(zombie.isBurning).toBe(false);
  tick(0.05);
  expect(zombie.vx).toBeLessThan(0);
});

it('sends villagers through their oak doorway and back to safety at night', () => {
  const { world, spawn, tick } = setup();
  for (let x = 2; x <= 6; x++) {
    world.setBlock(x, 10, 2, x === 4 ? B.OAK_DOOR_BOTTOM : B.OAK_PLANKS);
    world.setBlock(x, 11, 2, x === 4 ? B.OAK_DOOR_TOP : B.OAK_PLANKS);
  }
  const resident = spawn('villager', pos(6.5, 6.5), { homeX: 4.5, homeZ: 0.5 });
  for (let i = 0; i < 60; i++) tick(0.05);
  expect(Math.hypot(resident.x - 4.5, resident.z - 0.5)).toBeLessThan(0.25);
});

describe('biome wildlife and combat', () => {
  it('swims in water, squirts ink on impact and flops on dry ground', () => {
    const { world, spawn, tick, mgr, drops } = setup();
    const ink = vi.spyOn(mgr.particles, 'spawnInkCloud');
    for (let x = -5; x <= 5; x++)
      for (let z = -5; z <= 5; z++) for (let y = 10; y <= 11; y++) world.setBlock(x, y, z, B.WATER);
    const fish = spawn('tropical_fish'),
      squid = spawn('squid', pos(1)),
      dry = spawn('tropical_fish', pos(8));
    tick(0.1);
    expect(fish.aiState).toBe('swim');
    expect(Math.hypot(fish.x, fish.z + 2)).toBeGreaterThan(0);
    expect(dry.aiState).toBe('flop');
    expect(dry.vy).toBeGreaterThan(0);
    mgr.damageMob(squid, 1);
    tick(0.05);
    expect(ink).toHaveBeenCalledWith(squid);
    expect(squid.aiState).toBe('flee');
    expect(squid.vx).toBeGreaterThan(4);
    mgr.damageMob(fish, 10);
    mgr.damageMob(squid, 10);
    expect(drops('ink_sac')).toBe(1);
    expect(drops('tropical_fish_item')).toBe(1);
  });
  it('requires an uninterrupted 1.8 second beam with line of sight within 13 m', () => {
    const { world, spawn, tick, mgr, player, drops, bus } = setup();
    const sound = vi.fn();
    bus.on('sound:play', sound);
    for (let z = -16; z <= 0; z++) for (let y = 10; y <= 11; y++) world.setBlock(0, y, z, B.WATER);
    const m = spawn('guardian', pos(0, -8));
    const beam = m.mesh!.getObjectByName('guardian_beam')!;
    player.z = 6;
    tick(0.1);
    expect(beam.visible).toBe(false);
    player.z = 0;
    tick(1);
    expect(beam.visible).toBe(true);
    expect(beam.scale.z).toBeGreaterThan(7);
    expect(sound).toHaveBeenCalledWith({ kind: 'guardian_beam' });
    world.setBlock(0, 10, -4, B.STONE);
    tick(0.05);
    expect(beam.visible).toBe(false);
    world.setBlock(0, 10, -4, B.WATER);
    tick(1.79);
    expect(player.hp).toBe(20);
    tick(0.01);
    expect(player.hp).toBeLessThan(20);
    mgr.damageMob(m, 100);
    expect([1, 2]).toContain(drops('prismarine_shard'));
  });
  it('guards cubs, pollinates nearby flowers and retaliates when struck', () => {
    const { world, spawn, tick, mgr, drops } = setup();
    world.setBlock(-3, 10, 0, B.POPPY);
    const bear = spawn('polar_bear', pos(4)),
      bee = spawn('bee', pos(-3));
    tick();
    expect(bear.aiState).toBe('wander');
    expect(bee.aiState).toBe('pollinate');
    spawn('polar_bear', pos(2), { isBaby: true });
    mgr.damageMob(bee, 1);
    tick();
    expect(bear.aiState).toBe('charge');
    expect(bear.vx).toBeLessThan(0);
    expect(bee.aiState).toBe('sting');
    mgr.damageMob(bee, 10);
    mgr.damageMob(bear, 40);
    expect(drops('honeycomb')).toBe(1);
    expect(drops('leather')).toBe(1);
    expect(drops('tropical_fish_item')).toBe(1);
  });
  it('only fires defensive snowballs at visible hostiles and never credits their kills to the player', () => {
    const { world, spawn, tick, mgr, player, bus, drops } = setup();
    const golem = spawn('snow_golem', pos(0, 2)),
      pig = spawn('pig', pos(0, -2));
    const enemy = spawn('zombie', pos(0, -6));
    enemy.hp = 1;
    const shot = vi.spyOn(mgr.combat, 'shoot'),
      killed = vi.fn();
    bus.on('mob:killed', killed);
    world.setBlock(0, 11, -4, B.STONE);
    tick(0);
    expect(shot).not.toHaveBeenCalled();
    world.setBlock(0, 11, -4, B.AIR);
    tick(0);
    expect(shot.mock.calls[0][0]).toBe('snowball');
    mgr.combat.update(0.5);
    expect(killed).toHaveBeenCalledWith(expect.objectContaining({ mobType: 'zombie', byPlayer: false }));
    expect(pig.hp).toBe(pig.maxHp);
    expect(player.hp).toBe(20);
    mgr.damageMob(golem, 50);
    expect([2, 3, 4]).toContain(drops('snowball'));
  });
  it.each(['magma_cube', 'enderman', 'ghast', 'zombie'])(
    'knocks back %s and applies its snowball damage',
    (type) => {
      const { mgr, spawn } = setup();
      const mob = spawn(type, pos(0, -4));
      expect(mgr.combat.throwSnowball(pos(0, 0, 11), forward)).toBe(true);
      mgr.combat.update(0.3);
      expect(mob.maxHp - mob.hp).toBe(type === 'zombie' ? 1 : 4);
      expect(mob.vz).toBeLessThan(0);
    }
  );
  it('pierces two mobs once, calls lightning in storms and returns from a wall', () => {
    const { scene, world, mgr, spawn } = setup();
    const bolt = vi.spyOn(mgr.particles, 'spawnLightningBolt');
    const first = spawn('zombie', pos(0, -3)),
      second = spawn('zombie', pos(0, -5));
    const origin = pos(0, 0, 11);
    world.setBlock(0, 10, -7, B.STONE);
    mgr.combat.throwTrident(origin, forward, 'storm');
    mgr.combat.update(0.2);
    expect(first.hp).toBe(first.maxHp - 15);
    expect(second.hp).toBe(second.maxHp - 15);
    expect(bolt).toHaveBeenCalledTimes(2);
    const model = scene.getObjectByName('trident')!;
    expect(model.children.length).toBeGreaterThanOrEqual(4);
    const z = model.position.z;
    mgr.combat.update(0.1);
    expect(model.position.z).toBeGreaterThan(z);
    mgr.combat.update(0.4);
    expect(scene.getObjectByName('trident')).toBeUndefined();
    mgr.combat.throwTrident(origin, forward);
    mgr.combat.update(0.6);
    expect(first.alive).toBe(false);
    expect(bolt).toHaveBeenCalledTimes(2);
  });
  it('gates riptide on water or rainfall and respects blocking terrain', () => {
    const { mgr, player, spawn, world, bus } = setup();
    const dash = vi.fn(),
      sound = vi.fn();
    bus.on('trident:riptide', dash);
    bus.on('sound:play', sound);
    const near = spawn('zombie'),
      far = spawn('zombie', pos(0, -4));
    world.setBlock(0, 10, -3, B.STONE);
    expect(mgr.combat.riptideDash(player, forward, 'clear')).toBe(false);
    expect(mgr.combat.riptideDash(player, forward, 'rain')).toBe(true);
    expect(near.hp).toBe(near.maxHp - 9);
    expect(far.hp).toBe(far.maxHp);
    expect(player.vz).toBeLessThan(-20);
    expect(player.vy).toBeGreaterThan(0);
    player.inWater = true;
    expect(mgr.combat.riptideDash(player, forward)).toBe(true);
    expect(dash).toHaveBeenCalledTimes(2);
    expect(sound).toHaveBeenCalledWith({ kind: 'trident_riptide' });
  });
  it('reflects an approaching fireball once and kills its launcher on a direct hit', () => {
    const { bus, mgr, spawn, tick, scene, drops, player } = setup('nether');
    const reflected = vi.fn(),
      sounds = vi.fn();
    bus.on('ghast:deflected', reflected);
    bus.on('sound:play', sounds);
    const ghast = spawn('ghast', pos(0, -10));
    tick(0.01);
    expect(sounds).toHaveBeenCalledWith({ kind: 'ghast_cry' });
    expect(scene.getObjectByName('fireball')).toBeDefined();
    const eye = pos(0, 0, 11.5);
    expect(mgr.combat.deflectFireball(eye, forward)).toBe(false);
    mgr.combat.update(0.62);
    expect(mgr.combat.deflectFireball(eye, pos(0, 1, 0))).toBe(false);
    expect(mgr.combat.performMeleeAttack(eye, forward, 'iron_sword')).toBe(1);
    expect(mgr.combat.deflectFireball(eye, forward)).toBe(false);
    mgr.combat.update(0.5);
    expect(ghast.alive).toBe(false);
    expect(drops('ghast_tear')).toBe(1);
    expect(drops('gunpowder')).toBe(1);
    expect(reflected).toHaveBeenCalledOnce();
    expect(sounds).toHaveBeenCalledWith({ kind: 'explosion' });
    expect(player.hp).toBe(20);
  });
  it('explodes on player impact and respects fire resistance', () => {
    const { mgr, player } = setup('nether');
    const attack = () => {
      mgr.combat.shoot('fireball', pos(0, -5, 11), pos(0, 0, 11), 8, 'ghast');
      mgr.combat.update(0.6);
    };
    player.fireResistanceTimer = 2;
    attack();
    expect(player.hp).toBe(20);
    player.fireResistanceTimer = 0;
    attack();
    expect(player.hp).toBeLessThan(20);
  });
  it('handles each structure marker only once, including a delayed hostile spawn', () => {
    const { mgr, world, tick, player, mobs } = setup();
    for (const [i, type] of [
      'ocean_monument',
      'shipwreck',
      'igloo',
      'pyramid',
      'cherry_shrine',
      'soul_fossil'
    ].entries())
      world.addMarker({ ...pos(3 + i * 5), type });
    player.difficulty = 'peaceful';
    tick(0);
    expect(mobs('guardian')).toHaveLength(0);
    player.difficulty = 'hard';
    tick(0);
    const ids = mgr.listInDimension('overworld').map((m) => m.id);
    for (const type of [
      'guardian',
      'squid',
      'tropical_fish',
      'snow_golem',
      'polar_bear',
      'skeleton',
      'bee',
      'ghast'
    ])
      expect(mobs(type).length).toBeGreaterThan(0);
    tick(0);
    expect(mgr.listInDimension('overworld').map((m) => m.id)).toEqual(ids);
  });
  it.each([
    ['easy', 0.65],
    ['normal', 1],
    ['hard', 1.45]
  ] as const)('scales incoming damage and kill XP on %s', (difficulty, multiplier) => {
    const { mgr, player, bus, spawn } = setup();
    player.difficulty = difficulty;
    player.equipment.helmet = null;
    mgr.context().damagePlayer(10, 'zombie');
    expect(player.hp).toBeCloseTo(20 - 10 * multiplier);
    bus.on('mob:killed', () => (player.xp += 3));
    mgr.damageMob(spawn('zombie'), 100);
    expect(player.xp).toBe(difficulty === 'hard' ? 4.5 : 3);
  });
  it('rechecks dark spawn sites after 5.5 seconds on hard', () => {
    const { mgr, world, player, blocks, tick, mobs } = setup();
    const biomes = new BiomeRegistry();
    biomes.autoDiscover(blocks, mgr.items);
    vi.spyOn(world, 'getBiomeAt').mockReturnValue({
      ...biomes.get('plains_sky')!,
      spawns: [{ mobType: 'zombie', weight: 1, minPack: 1, maxPack: 1, maxPerArea: 1, minDifficulty: 'hard' }]
    });
    player.difficulty = 'hard';
    mgr.createSpawnAdapter(
      () => 'night',
      () => player.difficulty
    );
    const light = vi.spyOn(world, 'getLight').mockReturnValue({ sky: 15, block: 10, combined: 15 });
    tick(0);
    light.mockReturnValue({ sky: 15, block: 0, combined: 15 });
    tick(5.49);
    expect(mobs('zombie')).toHaveLength(0);
    tick(0.01);
    expect(mobs('zombie')).toHaveLength(1);
  });
});

it('uses the coral landmark packs without spawning a second school for each structure', () => {
  const { mgr, blocks, player } = setup();
  const biomes = new BiomeRegistry();
  biomes.autoDiscover(blocks, mgr.items);
  const w = new ChunkManager({ blocks, biomes, seed: 42 });
  const landing = w.findBiomeCoordinates('warm_coral_ocean')!;
  Object.assign(player, landing);
  w.ensureChunksAround(player.x, player.z, 1);
  const packs = w.getMarkers('mob_pack');
  expect(packs).toHaveLength(3);
  for (let i = 0; i < 2; i++) {
    mgr.update(0.05, w, blocks, player, false);
    for (const pack of packs) {
      const members = mgr.listInDimension('overworld').filter((m) => m.type === pack.data?.mobType);
      expect(members).toHaveLength(Number(pack.data?.count));
      expect(members.every((m) => m.aiState !== 'flop')).toBe(true);
    }
  }
  w.dispose();
});
