import { BuilderSystem, BLUEPRINTS } from '../src/systems/builderSystem';
import { WeatherSystem } from '../src/systems/weatherSystem';
import { AchievementSystem, ACHIEVEMENTS } from '../src/systems/achievementSystem';
import { QUESTS, STORY_CHAPTERS, QuestSystem } from '../src/systems/questSystem';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CORE_BLOCKS as B, type PlayerState, type WorldSaveSnapshot } from '../src/core/contracts';
import { createEventBus } from '../src/core/eventBus';
import { BlockRegistry, ItemRegistry } from '../src/core/registries';
import { BiomeRegistry } from '../src/world/biomeRegistry';
import { ChunkManager } from '../src/world/chunkManager';
import { TextureAtlasBuilder } from '../src/textures/atlasBuilder';
import { InventorySystem } from '../src/systems/inventorySystem';
import { CraftingSystem, RECIPES } from '../src/systems/craftingSystem';
import { SmeltingSystem, SMELT_RECIPES } from '../src/systems/smeltingSystem';
import { TradingSystem, TRADE_OFFERS } from '../src/systems/tradingSystem';
import { PortalAndTimeSystem, DAY_CYCLE_SECONDS } from '../src/systems/portalAndTimeSystem';
import { FarmingAndInteractSystem } from '../src/systems/farmingAndInteract';
import { WorldStorage } from '../src/persistence/worldStorage';
import { ProfileBridge, PROFILE_KEY, CODEX_KEYS, TROPHIES } from '../src/persistence/profileBridge';

function make() {
  const bus = createEventBus(),
    blocks = new BlockRegistry(),
    items = new ItemRegistry(blocks),
    biomes = new BiomeRegistry();
  for (const dimension of ['overworld', 'nether', 'end'])
    biomes.register({
      dimension,
      id: dimension,
      name: dimension,
      englishName: dimension,
      description: '',
      previewColor: '#111111',
      atmosphere: {
        skyColor: '#ffffff',
        fogColor: '#ffffff',
        fogNear: 1,
        fogFar: 64,
        ambientColor: '#ffffff',
        ambientIntensity: 1,
        sunColor: '#ffffff',
        sunIntensity: 1
      },
      surface: {
        baseHeight: 42,
        heightAmplitude: 0,
        topBlock: 'grass',
        subBlock: 'dirt',
        stoneBlock: 'stone'
      },
      climate: { temperature: 0, humidity: 0, continentalness: 0 },
      spawns: []
    });
  const w = new ChunkManager({ blocks, biomes, structureRadius: 0 });
  const inv = new InventorySystem(items),
    game = new FarmingAndInteractSystem(bus, { items, blocks, random: () => 0.1 });
  const p: PlayerState = {
    x: 3.5,
    y: 80,
    z: 5.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    hp: 4,
    maxHp: 20,
    hunger: 12,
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
    dimension: w.dimension,
    spawnPoint: { dimension: w.dimension, x: 0, y: 43, z: 0 },
    gameMode: 'survival',
    difficulty: 'easy',
    cameraMode: 'first_person',
    equipment: inv.equipment
  };
  return { bus, blocks, items, w, inv, p, game, rs: game.redstone, time: game.time, smelt: game.smelting };
}
afterEach(() => vi.unstubAllGlobals());
describe('inventory, crafting and trading', () => {
  it('starts with the exact equipment, hotbar, bag and independent wings', () => {
    const inv = new InventorySystem();
    inv.applyDefaultStarterLoadout();
    expect(inv.equipment).toEqual({
      helmet: 'golden_helmet',
      chestplate: 'netherite_chestplate',
      leggings: 'netherite_leggings',
      boots: 'netherite_boots',
      elytraEquipped: true
    });
    expect(inv.hotbar.map((s) => [s?.itemId, s?.count])).toEqual([
      ['netherite_sword', 1],
      ['netherite_pickaxe', 1],
      ['netherite_axe', 1],
      ['firework_rocket', 32],
      ['gold_ingot', 16],
      ['golden_apple', 8],
      ['torch', 32],
      ['red_brick', 64],
      ['flint_and_steel', 1]
    ]);
    expect(inv.inventory).toHaveLength(27);
    for (const id of ['hoe', 'shears', 'crafting_table', 'furnace', 'bed_item'])
      expect(inv.countItem(id)).toBe(1);
    expect(inv.getTotalArmorDefense()).toBe(19);
    expect(inv.hasGoldArmor()).toBe(true);
    expect(inv.toggleElytra()).toBe(false);
    expect(inv.countItem('elytra')).toBe(1);
    expect(inv.toggleElytra()).toBe(true);
    expect(inv.equipment.chestplate).toBe('netherite_chestplate');
    inv.addItem('netherite_helmet');
    expect(inv.equipArmor('boots', 'netherite_helmet')).toBe(false);
    expect(inv.equipArmor('helmet', 'netherite_helmet')).toBe(true);
    expect(inv.countItem('golden_helmet')).toBe(1);
    expect(inv.hasGoldArmor()).toBe(false);
    expect(inv.getTotalArmorDefense()).toBe(20);
    expect(inv.getCreativeCatalog().some((i) => i.id === 'bed_item')).toBe(true);
    expect(inv.selectSlot(9)).toBe(false);
    inv.moveSlot(9, 2);
    inv.selectSlot(2);
    expect(inv.getSelectedStack()?.itemId).toBe('shears');
  });
  it('rejects invalid amounts, partial purchases and overflowing crafting results', () => {
    const inv = new InventorySystem(),
      craft = new CraftingSystem();
    for (const n of [0, -1, 1.1, Infinity, NaN]) expect(inv.addItem('stone', n)).toBe(false);
    expect(inv.addItem('missing')).toBe(false);
    expect(inv.addItem('stone', 64 * 36 + 1)).toBe(false);
    expect(inv.countItem('stone')).toBe(0);
    inv.addItem('oak_log', 2);
    inv.addItem('wheat', 8);
    inv.addItem('stone', 64 * 34);
    expect(inv.removeItem('stone', 64 * 35)).toBe(false);
    expect(craft.canCraft('oak_planks', inv, false)).toBe(false);
    expect(craft.craft('oak_planks', inv, false)).toBe(false);
    const market = new TradingSystem();
    expect(market.executeTrade(market.listOffers('farmer')[0].id, inv)).toBe(false);
    expect(inv.countItem('wheat')).toBe(8);
    expect(inv.countItem('oak_log')).toBe(2);
  });
  it('matches every registered recipe with its own grid and consumes the exact bill', () => {
    const craft = new CraftingSystem();
    expect(RECIPES.length).toBeGreaterThanOrEqual(45);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    for (const r of RECIPES) {
      const inv = new InventorySystem();
      expect(craft.matchGrid(r.grid)?.id, r.id).toBe(r.id);
      for (const s of r.ingredients) expect(inv.addItem(s.itemId, s.count), r.id).toBe(true);
      expect(craft.canCraft(r.id, inv, false)).toBe(!r.requiresTable);
      expect(craft.craft(r.id, inv, true), r.id).toBe(true);
      expect(inv.countItem(r.result.itemId)).toBe(r.result.count);
      for (const s of r.ingredients) expect(inv.countItem(s.itemId)).toBe(0);
    }
  });
  it('supports offset, mirror, mixed planks and shapeless grids but enforces table and holes', () => {
    const bus = createEventBus(),
      craft = new CraftingSystem(bus),
      inv = new InventorySystem(),
      fn = vi.fn();
    bus.on('item:crafted', fn);
    inv.addItem('oak_log');
    expect(
      craft.craftGrid(
        [
          [null, null],
          [null, 'oak_log']
        ],
        inv,
        false
      )
    ).toBe(true);
    expect(craft.craft('crafting_table', inv, false)).toBe(true);
    const P = 'birch_planks',
      S = 'stick';
    const axe = [
      [null, P, P],
      [null, S, P],
      [null, S, null]
    ];
    inv.addItem(P, 3);
    inv.addItem(S, 2);
    expect(craft.craftGrid(axe, inv, false)).toBe(false);
    expect(craft.craftGrid(axe, inv, true)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(
      craft.matchGrid([
        [P, null],
        [null, P]
      ])
    ).toBeNull();
    expect(
      craft.matchGrid([
        [P, 'crimson_planks'],
        ['oak_planks', P]
      ])?.id
    ).toBe('crafting_table');
    expect(
      craft.matchGrid([
        [P, P, P],
        [null, null, null],
        [P, P, P]
      ])
    ).toBeNull();
    const a = 'netherite_scrap',
      b = 'gold_ingot';
    expect(
      craft.matchGrid([
        [a, b, a],
        [b, null, b],
        [a, b, a]
      ])?.id
    ).toBe('netherite_ingot');
  });
  it('exchanges all four professions’ offers exactly once with a funded inventory', () => {
    const trades = new TradingSystem();
    expect(new Set(TRADE_OFFERS.map((o) => o.profession)).size).toBe(4);
    for (const o of trades.offers) {
      const inv = new InventorySystem();
      expect(trades.executeTrade(o.id, inv)).toBe(false);
      inv.addItem(o.cost.itemId, o.cost.count);
      expect(trades.executeTrade(o.id, inv)).toBe(true);
      expect(inv.countItem(o.cost.itemId)).toBe(0);
      expect(inv.countItem(o.reward.itemId)).toBe(o.reward.count);
    }
  });
});
describe('furnaces', () => {
  it('retains partial progress and burns only the elapsed fuel across a save', () => {
    const bus = createEventBus(),
      system = new SmeltingSystem(bus),
      fn = vi.fn();
    bus.on('item:smelted', fn);
    const f = system.getOrCreateFurnace('nether:1,2,3');
    f.fuel = { itemId: 'coal', count: 2 };
    f.input = { itemId: 'raw_gold', count: 3 };
    system.update(4.25);
    expect(f.cookProgress).toBe(4.25);
    const saved = system.serialize(),
      resumed = new SmeltingSystem(bus);
    resumed.restore(saved);
    resumed.update(26.75);
    const r = resumed.getOrCreateFurnace(f.key);
    expect(r.output).toEqual({ itemId: 'gold_ingot', count: 3 });
    expect(r.input).toBeNull();
    expect(r.burnTime).toBe(49);
    expect(r.fuel?.count).toBe(1);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(saved[f.key]).toEqual(f);
  });
  it('handles all conversions, full output, short fuel and bucket return', () => {
    const s = new SmeltingSystem();
    for (const r of SMELT_RECIPES) {
      const f = s.getOrCreateFurnace(r.input);
      f.input = { itemId: r.input, count: 1 };
      f.fuel = { itemId: 'stick', count: 2 };
      f.output = { itemId: r.output, count: 64 };
    }
    s.update(99);
    for (const f of s.furnaces.values()) {
      expect(f.fuel?.count).toBe(2);
      f.output = null;
    }
    s.update(10);
    for (const r of SMELT_RECIPES)
      expect(s.getOrCreateFurnace(r.input).output).toEqual({ itemId: r.output, count: 1 });
    const f = s.getOrCreateFurnace('spare');
    f.fuel = { itemId: 'lava_bucket', count: 1 };
    f.input = { itemId: 'sand', count: 1 };
    s.update(6);
    f.input = { itemId: 'clay_ball', count: 1 };
    s.update(4);
    expect(f.output).toBeNull();
    expect(f.fuel?.itemId).toBe('bucket');
    expect(f.cookProgress).toBe(4);
  });
});
describe('mining', () => {
  it.each([
    [B.GRASS, 'netherite_shovel', 'dirt'],
    [B.OAK_LOG, 'netherite_axe', 'oak_log'],
    [B.STONE, 'netherite_pickaxe', 'cobblestone'],
    [B.RED_BRICK, 'netherite_pickaxe', 'red_brick'],
    [B.COAL_ORE, 'netherite_pickaxe', 'coal']
  ] as const)('holds on block %i with %s until it drops %s', (id, tool, drop) => {
    const { bus, game, w, p, inv } = make();
    const drops = vi.fn();
    bus.on('item:spawn_drop', drops);
    inv.addItem(tool);
    w.setBlock(2, 80, 4, id);
    expect(game.updateMining(0.05, w, p, inv, 2, 80, 4)).toBeGreaterThan(0);
    expect(w.getBlock(2, 80, 4)).toBe(id);
    for (let i = 1; i < 8 && w.getBlock(2, 80, 4); i++)
      game.updateMining(0.05, w, p, inv, 2, 80, 4);
    expect(w.getBlock(2, 80, 4)).toBe(B.AIR);
    expect(game.miningProgress).toBe(0);
    expect(drops).toHaveBeenCalledOnce();
    expect(drops).toHaveBeenCalledWith(expect.objectContaining({ itemId: drop, count: 1 }));
  });
  it('accelerates high-tier off-tools without trivializing obsidian or rare ore drops', () => {
    const { game, w, inv, p, bus } = make();
    const drops = vi.fn();
    bus.on('item:spawn_drop', drops);
    for (const [tool, speed] of [['iron_axe', 1.6], ['diamond_shovel', 1.9], ['netherite_sword', 2.2]] as const)
      expect(game.computeMineDuration(B.RED_BRICK, tool, 'survival')).toBeCloseTo(4 / speed);
    inv.addItem('netherite_sword');
    w.setBlock(2, 80, 4, B.OBSIDIAN);
    for (let i = 0; i < 4; i++) game.updateMining(0.05, w, p, inv, 2, 80, 4, { tap: true });
    expect(game.miningProgress).toBeCloseTo(0.88 / 45);
    w.setBlock(2, 80, 4, B.DIAMOND_ORE);
    game.decayMining(0.01, w, 2, 80, 4);
    expect(game.miningProgress).toBe(0);
    game.breakBlock(w, p, inv, 2, 80, 4);
    expect(drops).not.toHaveBeenCalled();
  });
  it('finishes an edited mesh first even if streaming touches another chunk and lighting exceeds budget', () => {
    const { blocks, w } = make();
    const atlas = new TextureAtlasBuilder();
    const world = new ChunkManager({ blocks, biomes: w.biomes, atlas });
    const edited = world.ensureChunk(0, 0);
    const other = world.ensureChunk(1, 0);
    for (const id of [B.RED_BRICK, B.AIR]) {
      world.setBlock(15, 47, 4, id);
      world.ensureChunk(1, 0);
      expect(world.updateMeshes(0)).toBe(0);
      expect(world.updateMeshes(Number.MIN_VALUE)).toBe(1);
      expect(edited.dirty).toBe(false);
      expect(other.dirty).toBe(true);
    }
    world.dispose();
    atlas.dispose();
  });
});
describe('world interactions', () => {
  it('validates both cells before paying, sleeps once and returns one bed from the head', () => {
    const { bus, w, inv, p, game, time } = make(),
      drops = vi.fn(),
      slept = vi.fn();
    bus.on('item:spawn_drop', drops);
    bus.on('player:slept', slept);
    inv.addItem('bed_item');
    w.setBlock(4, 80, 3, B.STONE);
    expect(game.placeBlock(w, p, inv, 4, 80, 4)).toBe(false);
    expect(w.getBlock(4, 80, 4)).toBe(B.AIR);
    expect(inv.countItem('bed_item')).toBe(1);
    w.setBlock(4, 80, 3, B.AIR);
    expect(game.placeBlock(w, p, inv, 4, 80, 4)).toBe(true);
    expect(w.getBlock(4, 80, 3)).toBe(B.BED_HEAD);
    expect(game.interactBlock(w, p, inv, 4, 80, 4)).toBe(false);
    time.setTimePreset('midnight');
    expect(game.interactBlock(w, p, inv, 4, 80, 3)).toBe(true);
    expect(slept).toHaveBeenCalledWith({ dayNumber: 2 });
    expect(time.isNight()).toBe(false);
    expect(p.hp).toBe(20);
    expect(p.spawnPoint).toMatchObject({ dimension: 'overworld', x: 4.5, z: 3.5 });
    expect(game.breakBlock(w, p, inv, 4, 80, 3)).toBe(true);
    expect(w.getBlock(4, 80, 4)).toBe(B.AIR);
    expect(w.getBlock(4, 80, 3)).toBe(B.AIR);
    expect(drops).toHaveBeenCalledOnce();
    expect(drops).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'bed_item', count: 1 }));
  });
  it('rotates the door, rejects out-of-height placement and toggles both halves', () => {
    const { bus, w, inv, p, game } = make(),
      fn = vi.fn();
    bus.on('item:spawn_drop', fn);
    inv.addItem('oak_door_item');
    p.yaw = -Math.PI / 2;
    expect(game.placeBlock(w, p, inv, 3, 127, 2)).toBe(false);
    expect(game.placeBlock(w, p, inv, 3, 80, 2)).toBe(true);
    expect(w.getBlock(3, 81, 2)).toBe(B.OAK_DOOR_TOP);
    game.interactBlock(w, p, inv, 3, 81, 2);
    for (const y of [80, 81]) expect(w.getMeta(3, y, 2)).toBe(5);
    game.breakBlock(w, p, inv, 3, 81, 2);
    for (const y of [80, 81]) expect(w.getBlock(3, y, 2)).toBe(B.AIR);
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'oak_door_item' }));
  });
  it('opens furniture, persists 27 slots, rings the bell and consumes cake', () => {
    const { bus, w, inv, p, game } = make(),
      modal = vi.fn(),
      sound = vi.fn(),
      codex = vi.fn();
    bus.on('ui:open_modal', modal);
    bus.on('sound:play', sound);
    bus.on('codex:unlocked', codex);
    for (const [i, id] of [B.CRAFTING_TABLE, B.FURNACE, B.CHEST, B.BELL, B.CAKE].entries()) {
      w.setBlock(i, 80, 4, id);
      expect(game.interactBlock(w, p, inv, i, 80, 4)).toBe(true);
    }
    expect(modal.mock.calls.map(([e]) => e.modal)).toEqual(['crafting', 'furnace', 'chest']);
    const key = 'overworld:2,80,4',
      c = game.getOrCreateChest(key);
    expect(c.slots).toHaveLength(27);
    c.slots[26] = { itemId: 'diamond', count: 2 };
    const copy = game.serializeChests();
    c.slots[26] = null;
    game.restoreChests(copy);
    expect(game.getOrCreateChest(key).slots[26]?.count).toBe(2);
    expect(sound).toHaveBeenCalledWith({ kind: 'chest' });
    expect(codex).toHaveBeenCalledWith({ key: 'village_bell' });
    expect([p.hp, p.hunger]).toEqual([6, 14]);
  });
  it('times mining, checks tier, decays isolated leaves and keeps supported leaves', () => {
    const { bus, w, inv, p, game } = make(),
      drops = vi.fn();
    bus.on('item:spawn_drop', drops);
    expect(game.computeMineDuration(B.STONE, null, 'creative')).toBe(0);
    expect(game.computeMineDuration(B.STONE, 'netherite_pickaxe', 'survival')).toBeCloseTo(0.4);
    w.setBlock(2, 80, 4, B.DIAMOND_ORE);
    game.breakBlock(w, p, inv, 2, 80, 4);
    expect(drops).not.toHaveBeenCalled();
    inv.addItem('netherite_axe');
    w.setBlock(2, 80, 4, B.OAK_LOG);
    w.setBlock(2, 81, 4, B.OAK_LEAVES);
    w.setBlock(6, 80, 4, B.OAK_LOG);
    w.setBlock(6, 81, 4, B.OAK_LEAVES);
    expect(game.updateMining(0.15, w, p, inv, 2, 80, 4)).toBeCloseTo(0.5);
    expect(game.updateMining(0.15, w, p, inv, 2, 80, 4)).toBe(1);
    expect(w.getBlock(2, 81, 4)).toBe(0);
    expect(w.getBlock(6, 81, 4)).toBe(B.OAK_LEAVES);
    expect(drops.mock.calls.map(([e]) => e.itemId).sort()).toEqual(['oak_log', 'oak_sapling']);
  });
  it('tills, plants, grows, fertilizes, harvests, grows a tree and exchanges both buckets', () => {
    const { bus, w, inv, p, game, blocks } = make(),
      profile = new ProfileBridge(bus);
    inv.addItem('hoe');
    inv.addItem('wheat_seeds');
    inv.addItem('bone_meal');
    w.setBlock(4, 79, 4, B.GRASS);
    game.interactBlock(w, p, inv, 4, 79, 4);
    expect(w.getBlock(4, 79, 4)).toBe(B.FARMLAND);
    inv.selectSlot(1);
    game.interactBlock(w, p, inv, 4, 79, 4);
    game.update(10, w, blocks);
    expect(w.getMeta(4, 80, 4)).toBe(1);
    inv.selectSlot(2);
    game.interactBlock(w, p, inv, 4, 80, 4);
    expect(w.getMeta(4, 80, 4)).toBe(3);
    game.breakBlock(w, p, inv, 4, 80, 4);
    expect(profile.profile.stats.farmHarvested).toBe(1);
    inv.addItem('carrot');
    game.placeBlock(w, p, inv, 4, 80, 4, 'carrot');
    w.setBlock(10, 79, 8, B.DIRT);
    inv.addItem('oak_sapling');
    game.placeBlock(w, p, inv, 10, 80, 8, 'oak_sapling');
    game.update(30, w, blocks);
    expect(w.getMeta(4, 80, 4)).toBe(3);
    expect(w.getBlock(10, 80, 8)).toBe(B.OAK_LOG);
    expect(w.getBlock(10, 85, 8)).toBe(B.OAK_LEAVES);
    for (const [item, id] of [
      ['water_bucket', B.WATER],
      ['lava_bucket', B.LAVA]
    ] as const) {
      inv.addItem(item);
      inv.selectSlot(1);
      expect(game.interactBlock(w, p, inv, 5, 80, 4)).toBe(true);
      expect(w.getBlock(5, 80, 4)).toBe(id);
      expect(inv.countItem('bucket')).toBe(1);
      game.interactBlock(w, p, inv, 5, 80, 4);
      expect(w.getBlock(5, 80, 4)).toBe(0);
      expect(inv.removeItem(item)).toBe(true);
    }
  });
});
describe('redstone', () => {
  it('attenuates across a chunk boundary, handles competing sources and clears split wires', () => {
    const { rs, w, blocks, p, inv, game } = make();
    w.setBlock(0, 80, 2, B.LEVER);
    for (let i = 1; i <= 16; i++) w.setBlock(i, 80, 2, B.REDSTONE_DUST);
    w.setBlock(15, 80, 3, B.REDSTONE_LAMP);
    game.interactBlock(w, p, inv, 0, 80, 2);
    for (let i = 1; i <= 16; i++) expect(w.getMeta(i, 80, 2)).toBe(16 - i);
    expect(w.getMeta(15, 80, 3)).toBe(1);
    w.setBlock(17, 80, 2, B.LEVER);
    rs.toggleLever(w, blocks, 17, 80, 2);
    expect(w.getMeta(15, 80, 2)).toBe(14);
    game.breakBlock(w, p, inv, 7, 80, 2);
    expect(w.getMeta(8, 80, 2)).toBe(7);
    rs.toggleLever(w, blocks, 17, 80, 2);
    expect(w.getMeta(8, 80, 2)).toBe(0);
    expect(w.getMeta(15, 80, 3)).toBe(0);
    expect(w.getMeta(6, 80, 2)).toBe(10);
  });
  it('powers both door cells and plays the eight notes on rising edges only', () => {
    const { rs, w, bus, blocks } = make(),
      notes: number[] = [];
    bus.on('sound:play', (e) => {
      if (e.kind === 'note') notes.push(e.noteIndex!);
    });
    w.setBlock(1, 80, 2, B.PRESSURE_PLATE);
    w.setBlock(2, 80, 2, B.REDSTONE_DUST);
    w.setBlock(2, 80, 3, B.NOTE_BLOCK);
    w.setBlock(3, 80, 2, B.IRON_DOOR_BOTTOM, 3);
    w.setBlock(3, 81, 2, B.IRON_DOOR_TOP, 3);
    const actor = { x: 1.1, y: 80.08, z: 2.1 };
    for (let i = 0; i < 9; i++) {
      rs.updatePressurePlates(w, blocks, [actor, actor]);
      rs.updatePressurePlates(w, blocks, [actor]);
      rs.recomputeAround(w, blocks, 2, 80, 3);
      for (const y of [80, 81]) expect(w.getMeta(3, y, 2)).toBe(7);
      rs.updatePressurePlates(w, blocks, []);
      for (const y of [80, 81]) expect(w.getMeta(3, y, 2)).toBe(3);
    }
    expect(notes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });
});
function frame(w: ChunkManager, width = 4, height = 5, axis = 0) {
  for (let a = 0; a < width; a++)
    for (let b = 0; b < height; b++)
      if (!a || !b || a === width - 1 || b === height - 1)
        w.setBlock(2 + (axis ? 0 : a), 80 + b, 2 + (axis ? a : 0), B.OBSIDIAN);
}
describe('portals and time', () => {
  it('lights a 4×5 frame, waits for uninterrupted contact and collapses after mining a corner', () => {
    const { w, p, game, time, bus, inv } = make(),
      travel = vi.fn();
    bus.on('dimension:request_travel', travel);
    frame(w);
    inv.addItem('flint_and_steel');
    expect(game.interactBlock(w, p, inv, 3, 80, 2)).toBe(true);
    for (let i = 1; i <= 2; i++)
      for (let j = 1; j <= 3; j++) expect(w.getBlock(2 + i, 80 + j, 2)).toBe(B.NETHER_PORTAL);
    const inside = { x: 3, y: 81, z: 2 };
    time.update(1.1, w, inside);
    time.update(0.1, w, p);
    time.update(1.1, w, inside);
    expect(travel).not.toHaveBeenCalled();
    time.update(0.1, w, inside);
    time.update(3, w, inside);
    expect(travel).toHaveBeenCalledOnce();
    expect(travel).toHaveBeenCalledWith({ targetDimension: 'nether' });
    game.breakBlock(w, p, inv, 2, 80, 2);
    expect(w.getBlock(4, 83, 2)).toBe(0);
    expect(w.getBlock(5, 84, 2)).toBe(B.OBSIDIAN);
  });
  it('validates all edges, opposite axis and saved frames without a cached portal', () => {
    const { w, time } = make();
    frame(w, 10, 10, 1);
    expect(time.ignitePortal(w, 2, 88, 10, 'stick')).toBe(false);
    w.setBlock(2, 82, 4, B.DIRT);
    expect(time.ignitePortal(w, 2, 88, 10)).toBe(false);
    w.setBlock(2, 82, 4, B.AIR);
    expect(time.ignitePortal(w, 2, 88, 10)).toBe(true);
    w.setBlock(2, 84, 2, B.AIR);
    expect(new PortalAndTimeSystem().onBlockBroken(w, 2, 84, 2)).toBe(64);
    for (const [a, b] of [
      [3, 5],
      [4, 4],
      [11, 5],
      [4, 11]
    ]) {
      const other = make().w;
      frame(other, a, b);
      expect(time.ignitePortal(other, 3, 81, 2)).toBe(false);
    }
  });
  it('travels back from the Nether, enters and leaves the End, then targets the outer islands', () => {
    const { bus, time, w } = make(),
      travel = vi.fn(),
      at = { x: 4, y: 80, z: 4 };
    bus.on('dimension:request_travel', travel);
    for (const [from, id, target] of [
      ['nether', B.NETHER_PORTAL, 'overworld'],
      ['overworld', B.END_PORTAL, 'end'],
      ['end', B.END_PORTAL, 'overworld'],
      ['end', B.END_GATEWAY, 'end']
    ] as const) {
      w.setDimension(from);
      w.setBlock(4, 80, 4, id);
      time.update(1.2, w, at);
      expect(travel).toHaveBeenLastCalledWith(expect.objectContaining({ targetDimension: target }));
      time.update(0, w, { ...at, x: 8 });
    }
    expect(travel).toHaveBeenLastCalledWith({ targetDimension: 'end', targetBiomeId: 'end_outer_islands' });
  });
  it('tracks dawn, noon, sunset and midnight across multiple days', () => {
    const t = new PortalAndTimeSystem();
    expect(DAY_CYCLE_SECONDS).toBe(480);
    t.setTimePreset('noon');
    t.update(120);
    expect(t.dayClock).toBe(0.5);
    expect(t.isNight()).toBe(true);
    t.update(1200);
    expect(t.dayNumber).toBe(4);
    expect(t.dayClock).toBe(0);
  });
});
function fakeStorage() {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (i: number) => Array.from(values.keys())[i] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => values.clear()
  };
}
function snapshot(slotId: string, updatedAt: number): WorldSaveSnapshot {
  const { p, w, inv, game, smelt } = make();
  inv.applyDefaultStarterLoadout();
  inv.selectSlot(5);
  game.getOrCreateChest('overworld:2,80,2').slots[0] = { itemId: 'clay_ball', count: 9 };
  smelt.getOrCreateFurnace('nether:2,80,2').burnTime = 19;
  w.setBlock(8, 80, 7, B.WHEAT_CROP, 2);
  return {
    version: 1,
    slotId,
    name: slotId,
    seed: w.seed,
    updatedAt,
    dayNumber: 5,
    dayClock: 0.75,
    player: p,
    hotbar: inv.hotbar,
    inventory: inv.inventory,
    selectedSlot: inv.selectedSlot,
    edits: w.exportEdits(),
    chests: game.serializeChests(),
    furnaces: smelt.serialize(),
    dragonDefeated: true,
    starSeedsCollected: ['first']
  };
}
describe('world storage and launcher synchronization', () => {
  it.each(['memory', 'local', 'denied'])('saves separate immutable snapshots in %s mode', async (mode) => {
    vi.stubGlobal('indexedDB', undefined);
    const storage = fakeStorage();
    if (mode === 'denied')
      storage.setItem = () => {
        throw new Error('quota');
      };
    vi.stubGlobal('localStorage', mode === 'memory' ? undefined : storage);
    const db = new WorldStorage(),
      a = snapshot('a', 50),
      b = snapshot('b', 100);
    await db.saveWorld(a);
    await db.saveWorld(b);
    a.hotbar[0] = null;
    const fresh = new WorldStorage();
    expect((await fresh.listWorlds()).map((s) => s.slotId)).toEqual(['b', 'a']);
    const loaded = (await fresh.loadWorld('a'))!;
    expect(loaded.hotbar[0]?.itemId).toBe('netherite_sword');
    const { inv, w, game } = make();
    inv.restore(loaded);
    w.importEdits(loaded.edits);
    w.ensureChunksAround(8, 7, 0);
    game.restoreChests(loaded.chests);
    game.smelting.restore(loaded.furnaces);
    expect(w.getMeta(8, 80, 7)).toBe(2);
    expect(inv.getSelectedStack()?.itemId).toBe('golden_apple');
    expect(game.getOrCreateChest('overworld:2,80,2').slots[0]?.count).toBe(9);
    expect(game.smelting.getOrCreateFurnace('nether:2,80,2').burnTime).toBe(19);
    loaded.player.hp = 0;
    expect((await db.loadWorld('a'))?.player.hp).toBe(4);
    await fresh.deleteWorld('a');
    expect(await db.loadWorld('a')).toBeNull();
    expect(await db.loadWorld('b')).toEqual(b);
    await db.deleteWorld('b');
  });
  it('merges event deltas over concurrent themes, preserves foreign fields and respects reset', () => {
    const ls = fakeStorage(),
      bus = createEventBus(),
      other = createEventBus();
    ls.setItem(
      PROFILE_KEY,
      JSON.stringify({
        stats: { logsChopped: 5, itemsCrafted: 1, custom: 77 },
        themesPlayed: { t8: true },
        unlocked: { golden_helmet: true },
        badges: { theme8_piglin_hunter: true },
        external: { v: 42 }
      })
    );
    const a = new ProfileBridge(bus, ls),
      b = new ProfileBridge(other, ls);
    const log = { dimension: 'overworld', x: 0, y: 2, z: 4, blockId: B.OAK_LOG, byPlayer: true };
    bus.emit('block:broken', log);
    other.emit('block:broken', log);
    bus.emit('block:broken', { ...log, byPlayer: false });
    bus.emit('block:placed', { ...log, meta: 0, blockId: B.CRAFTING_TABLE });
    bus.emit('item:crafted', { itemId: 'oak_planks', recipeId: 'oak_planks', count: 4 });
    other.emit('item:smelted', { itemId: 'brick_item', count: 2 });
    bus.emit('piglin:bartered', { rewardItem: 'quartz', count: 1 });
    bus.emit('player:slept', { dayNumber: 2 });
    other.emit('dragon:defeated', { x: 0, y: 0, z: 0 });
    const stored = JSON.parse(ls.getItem(PROFILE_KEY)!);
    expect(stored).toMatchObject({
      version: 1,
      stats: {
        logsChopped: 7,
        custom: 77,
        itemsCrafted: 2,
        itemsSmelted: 2,
        piglinBarters: 1,
        bedsSlept: 1,
        dragonsDefeated: 1
      },
      themesPlayed: { t8: true },
      external: { v: 42 },
      unlocked: { golden_helmet: true, netherite_armor: true, oak_log: true, clay_brick: true },
      badges: { theme2_lumberjack: true, theme8_piglin_hunter: true, theme6_dragon_slayer: true }
    });
    expect(stored.codex).toBeUndefined();
    expect(a.profile.stats).toMatchObject({ sleeps: 1, dragonsSlain: 1, barters: 1 });
    expect(b.profile.codex.piglin_barter).toBe(true);
    ls.clear();
    bus.emit('block:broken', log);
    expect(a.profile.stats.logsChopped).toBe(1);
    a.dispose();
    bus.emit('block:broken', log);
    expect(a.profile.stats.logsChopped).toBe(1);
  });
  it('accepts all 44 codex and 16 trophy keys, emits automatic awards only once', () => {
    const bus = createEventBus(),
      profile = new ProfileBridge(bus, fakeStorage()),
      awards = vi.fn();
    bus.on('badge:unlocked', awards);
    for (let i = 0; i < 4; i++)
      bus.emit('mob:killed', { mobType: 'piglin', x: 0, y: 0, z: 0, dimension: 'nether' });
    expect(awards).toHaveBeenCalledOnce();
    expect(profile.profile.stats.piglinsSlain).toBe(4);
    expect(profile.profile.badges.theme8_piglin_hunter).toBe(true);
    for (const key of CODEX_KEYS) bus.emit('codex:unlocked', { key });
    for (const t of TROPHIES) bus.emit('badge:unlocked', t);
    expect(Object.keys(profile.profile.codex)).toHaveLength(44);
    expect(Object.keys(profile.profile.badges)).toHaveLength(16);
  });
});

describe('reload and integration boundaries', () => {
  it('releases a saved pressure plate when only a different dimension is occupied', () => {
    const { w, rs, blocks } = make();
    w.setBlock(4, 80, 2, B.PRESSURE_PLATE, 1);
    w.setBlock(5, 80, 2, B.REDSTONE_DUST, 15);
    w.setBlock(6, 80, 2, B.REDSTONE_LAMP, 1);
    rs.updatePressurePlates(w, blocks, [{ dimension: 'end', x: 4.5, y: 80, z: 2.5 }]);
    for (const x of [4, 5, 6]) expect(w.getMeta(x, 80, 2)).toBe(0);
  });
  it('keeps a streamed portal intact and detects actual frame edits on the next tick', () => {
    const { w, time } = make();
    for (let x = 14; x <= 17; x++)
      for (let y = 80; y <= 84; y++)
        if (x === 14 || x === 17 || y === 80 || y === 84) w.setBlock(x, y, 7, B.OBSIDIAN);
    expect(time.ignitePortal(w, 15, 81, 7)).toBe(true);
    const chunk = w.getChunk(1, 0)!;
    w.chunks.delete('1,0');
    time.update(1, w);
    expect(w.getBlock(15, 81, 7)).toBe(B.NETHER_PORTAL);
    w.chunks.set('1,0', chunk);
    w.setBlock(17, 82, 7, B.AIR);
    time.update(1, w);
    expect(w.getBlock(15, 81, 7)).toBe(B.AIR);
  });
  it('grows a crop restored from world edits and avoids harvesting unripe crops', () => {
    const { w, p, inv, game, bus } = make(),
      bridge = new ProfileBridge(bus, fakeStorage());
    w.setBlock(5, 80, 5, B.WHEAT_CROP, 1);
    w.setBlock(6, 80, 5, B.CARROT_CROP, 0);
    game.breakBlock(w, p, inv, 6, 80, 5);
    expect(bridge.profile.stats.farmHarvested).toBe(0);
    game.update(20, w);
    expect(w.getMeta(5, 80, 5)).toBe(3);
    game.breakBlock(w, p, inv, 5, 80, 5);
    expect(bridge.profile.stats.farmHarvested).toBe(1);
  });
  it('earns every trophy through gameplay signals without injecting badge awards', () => {
    const { bus, inv } = make(),
      bridge = new ProfileBridge(bus, fakeStorage());
    inv.applyDefaultStarterLoadout(bus);
    bridge.recordFlight(42, 3);
    const point = { x: 1, y: 1, z: 1, dimension: 'overworld' };
    const mine = (blockId: number) => bus.emit('block:broken', { ...point, blockId, byPlayer: true });
    const place = (blockId: number) => bus.emit('block:placed', { ...point, blockId, meta: 0 });
    const kill = (mobType: string) => bus.emit('mob:killed', { ...point, mobType });
    for (let i = 0; i < 10; i++) place(B.RED_BRICK);
    mine(B.OAK_LOG);
    mine(B.BIRCH_LOG);
    place(B.CRAFTING_TABLE);
    const market = new TradingSystem(bus);
    inv.addItem('wheat', 3);
    market.executeTrade(market.listOffers('farmer')[0].id, inv);
    bus.emit('player:slept', { dayNumber: 3 });
    for (let i = 0; i < 3; i++) {
      mine(B.COAL_ORE);
      mine(B.WHEAT_CROP);
      for (const mob of ['magma_cube', 'piglin', 'lanterntail', 'enderman']) kill(mob);
    }
    kill('end_crystal');
    bridge.recordLanternCalmed();
    bus.emit('item:picked', { itemId: 'star_seed', count: 12 });
    bus.emit('codex:unlocked', { key: 'baby_animal' });
    bus.emit('sound:play', { kind: 'redstone' });
    bus.emit('item:smelted', { itemId: 'iron_ingot', count: 2 });
    bus.emit('item:crafted', { recipeId: 'netherite_ingot', itemId: 'netherite_ingot', count: 1 });
    bus.emit('dragon:defeated', point);
    expect(Object.keys(bridge.profile.badges).sort()).toEqual(TROPHIES.map((t) => t.key).sort());
    expect(bridge.profile.codex).toMatchObject({
      golden_helmet: true,
      netherite_sword: true,
      elytra_flight: true
    });
  });
});

it('rebuilds a broken seam before secondary edits even with a tiny frame budget', () => {
  const { blocks, w } = make();
  const atlas = new TextureAtlasBuilder();
  const world = new ChunkManager({ blocks, biomes: w.biomes, atlas });
  const mined = world.ensureChunk(0, 0);
  const exposed = world.ensureChunk(1, 0);
  const canopy = world.ensureChunk(0, 1);
  world.setBlock(16, 80, 15, B.STONE);
  world.setBlock(15, 80, 15, B.OAK_LOG);
  world.updateMeshes(Infinity);
  world.setBlock(15, 80, 15, B.AIR);
  world.setBlock(15, 81, 16, B.AIR);
  world.prioritizeBreak(15, 80, 15);
  expect(world.updateMeshes(Number.MIN_VALUE)).toBe(2);
  expect(mined.dirty).toBe(false);
  expect(exposed.dirty).toBe(false);
  expect(canopy.dirty).toBe(true);
  world.dispose();
  atlas.dispose();
});

describe('story progression', () => {
  it('completes 24 ordered quests once across seven chapters and restores partial and final progress', () => {
    const { bus, p, game, w, inv, rs, blocks } = make();
    expect(STORY_CHAPTERS).toHaveLength(7);
    expect(QUESTS).toHaveLength(24);
    expect(QUESTS.slice(0, 15).map((q) => q.id)).toEqual([
      'logs',
      'table',
      'wool',
      'bed',
      'ore',
      'smelt',
      'farm',
      'trade',
      'ring',
      'circuit',
      'nether',
      'barter',
      'hunt',
      'seed',
      'dragon'
    ]);
    let quests = new QuestSystem(bus, p);
    const celebrations: string[] = [];
    let levels = 0;
    bus.on('sound:play', (e) => {
      if (e.kind === 'level_up') levels++;
    });
    bus.on('toast:show', (e) => {
      if (e.tone === 'success') celebrations.push(e.text);
    });
    const at = { x: 2, y: 80, z: 2, dimension: 'overworld' };
    const mine = (blockId: number, meta = 0, byPlayer = true) =>
      bus.emit('block:broken', { ...at, blockId, meta, byPlayer });
    const place = () => bus.emit('block:placed', { ...at, blockId: B.CRAFTING_TABLE, meta: 0 });
    const resume = () => {
      const save = structuredClone(quests.snapshot());
      quests.dispose();
      quests = new QuestSystem(bus, p, save);
    };
    place();
    mine(B.OAK_LOG, 0, false);
    mine(B.OAK_LOG);
    mine(B.BIRCH_LOG);
    resume();
    expect(quests.getProgressSummary()).toMatchObject({ completed: 0, count: 2 });
    mine(B.BIRCH_LOG);
    expect(quests.getCurrentQuest()?.id).toBe('table');
    place();
    bus.emit('item:picked', { itemId: 'wool_white', count: 3, source: 'drop' });
    expect(quests.getCurrentQuest()?.id).toBe('wool');
    bus.emit('item:picked', { itemId: 'wool_white', count: 3, source: 'sheep' });
    bus.emit('player:slept', { dayNumber: 2 });
    const bed = { itemId: 'bed_item', recipeId: 'bed_item', count: 1 };
    bus.emit('item:crafted', bed);
    resume();
    bus.emit('item:crafted', bed);
    expect(quests.getProgressSummary()).toMatchObject({ completed: 3, count: 1 });
    bus.emit('player:slept', { dayNumber: 3 });
    for (const ore of [B.COAL_ORE, B.GOLD_ORE, B.DIAMOND_ORE]) mine(ore);
    const f = game.smelting.getOrCreateFurnace('overworld:3,80,4');
    f.input = { itemId: 'sand', count: 1 };
    f.fuel = { itemId: 'coal', count: 1 };
    game.smelting.update(10);
    mine(B.WHEAT_CROP, 2);
    expect(quests.getCurrentQuest()?.id).toBe('farm');
    mine(B.CARROT_CROP, 3);
    inv.addItem('wheat', 3);
    expect(new TradingSystem(bus).executeTrade('farmer_wheat_emerald', inv)).toBe(true);
    bus.emit('ring:passed', { rocket: false });
    expect(quests.getCurrentQuest()?.id).toBe('ring');
    bus.emit('ring:passed', { rocket: true });
    w.setBlock(2, 80, 2, B.LEVER);
    rs.toggleLever(w, blocks, 2, 80, 2);
    w.setBlock(5, 80, 2, B.PRESSURE_PLATE);
    for (let i = 0; i < 4; i++) rs.updatePressurePlates(w, blocks, [{ x: 5, y: 80, z: 2 }]);
    expect(quests.getProgressSummary().count).toBe(2);
    w.setBlock(9, 80, 2, B.NOTE_BLOCK);
    rs.playNote(w, 9, 80, 2);
    p.dimension = 'nether';
    bus.emit('dimension:changed', { from: 'overworld', to: 'nether' });
    bus.emit('piglin:bartered', { rewardItem: 'obsidian', count: 2 });
    const nether = { ...at, dimension: 'nether' };
    bus.emit('mob:killed', { ...nether, mobType: 'piglin', byPlayer: false });
    for (const mobType of ['piglin', 'magma_cube', 'magma_cube'])
      bus.emit('mob:killed', { ...nether, mobType });
    bus.emit('item:picked', { itemId: 'star_seed', count: 1, source: 'drop' });
    expect(quests.getCurrentQuest()?.id).toBe('seed');
    bus.emit('item:picked', { itemId: 'star_seed', count: 1, source: 'marker' });
    p.dimension = 'end';
    const crystal = { ...at, mobType: 'end_crystal', dimension: 'end' };
    bus.emit('mob:killed', { ...crystal, x: 200 });
    bus.emit('dragon:defeated', at);
    expect(quests.getProgressSummary()).toMatchObject({ completed: 14, count: 0 });
    bus.emit('mob:killed', crystal);
    bus.emit('mob:killed', crystal);
    resume();
    expect(quests.getProgressSummary().count).toBe(1);
    bus.emit('dragon:defeated', at);
    resume();
    bus.emit('dragon:defeated', at);
    expect(quests.getCurrentQuest()?.id).toBe('ocean_visit');
    const visit = (id: string) =>
      bus.emit('biome:entered', { biome: { ...w.getBiomeAt(0, 0), dimension: p.dimension, id } });
    p.dimension = 'overworld';
    visit('warm_coral_ocean');
    bus.emit('potion:drank', { itemId: 'water_breathing_potion' });
    bus.emit('mob:killed', { ...at, mobType: 'guardian', byPlayer: false });
    expect(quests.getCurrentQuest()?.id).toBe('guardian_slay');
    bus.emit('mob:killed', { ...at, mobType: 'guardian', byPlayer: true });
    resume();
    visit('frozen_peaks');
    visit('desert_pyramid');
    visit('cherry_grove');
    bus.emit('item:crafted', { itemId: 'swiftness_potion', recipeId: 'swiftness_potion', count: 1 });
    visit('soul_sand_valley');
    expect(quests.getCurrentQuest()?.id).toBe('soul_valley');
    p.dimension = 'nether';
    visit('soul_sand_valley');
    bus.emit('ghast:deflected', at);
    resume();
    expect(quests.getCurrentQuest()).toBeUndefined();
    expect(quests.getProgressSummary()).toMatchObject({
      completed: 24,
      percent: 100,
      completedQuests: QUESTS.map((q) => q.id)
    });
    expect(p.xp).toBe(QUESTS.reduce((sum, q) => sum + q.xp, 0));
    expect(celebrations).toHaveLength(24);
    expect(levels).toBe(24);
  });
  it('accepts a birth instead of a mature crop', () => {
    const { p, bus } = make();
    const quests = new QuestSystem(bus, p, { completedQuests: QUESTS.slice(0, 6).map((q) => q.id) });
    bus.emit('codex:unlocked', { key: 'baby_animal' });
    expect(quests.getCurrentQuest()?.id).toBe('trade');
  });
});

it.each(['memory', 'local', 'blocked'])(
  'batch deletes selected slots and pending copies in %s mode',
  async (mode) => {
    const db = new WorldStorage(),
      ls = fakeStorage();
    vi.stubGlobal(
      'indexedDB',
      mode === 'blocked'
        ? {
            open: () => {
              throw Error('blocked');
            }
          }
        : undefined
    );
    vi.stubGlobal('localStorage', mode === 'memory' ? undefined : ls);
    for (const id of ['one', 'two', 'three']) {
      await db.saveWorld(snapshot(id, 1));
      globalThis.localStorage?.setItem('dk.pending.' + id, id);
    }
    await db.deleteWorlds([]);
    expect(await db.listWorlds()).toHaveLength(3);
    await db.deleteWorlds(['one', 'three', 'one', 'absent']);
    expect(await db.loadWorld('one')).toBeNull();
    expect((await db.listWorlds()).map((s) => s.slotId)).toEqual(['two']);
    expect(ls.getItem('dk.pending.one')).toBeNull();
    expect(ls.getItem('dk.pending.three')).toBeNull();
    if (mode !== 'memory') expect(ls.getItem('dk.pending.two')).toBe('two');
    await db.deleteWorld('two');
    expect(ls.getItem('dk.pending.two')).toBeNull();
  }
);

it('recovers valid pending worlds independently of malformed, mismatched and stale entries', async () => {
  const ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('indexedDB', undefined);
  const db = new WorldStorage();
  await db.saveWorld(snapshot('original', 20));
  ls.setItem('dk.pending.broken', '{');
  ls.setItem('dk.pending.alias', JSON.stringify(snapshot('original', 90)));
  ls.setItem('dk.pending.original', JSON.stringify(snapshot('original', 10)));
  ls.setItem('dk.pending.valid', JSON.stringify(snapshot('valid', 30)));
  await db.recoverPending();
  expect((await db.listWorlds()).map((w) => [w.slotId, w.updatedAt])).toEqual([
    ['valid', 30],
    ['original', 20]
  ]);
  expect(ls.getItem('dk.pending.valid')).toBeNull();
  expect(ls.getItem('dk.pending.original')).toBeNull();
  await db.deleteWorlds(['valid', 'original']);
  await db.recoverPending();
  expect(await db.listWorlds()).toEqual([]);
});

describe('expansion systems', () => {
  it.each([8, 13, 15])('resumes the v1 story at %i missions and keeps the expansion playable', (n) => {
    const { bus, p, w } = make();
    p.dimension = n === 8 ? 'overworld' : n === 13 ? 'nether' : 'end';
    const quests = new QuestSystem(bus, p, {
      version: 1,
      completedQuests: QUESTS.slice(0, n).map((q) => q.id)
    });
    expect(quests.getCurrentQuest()?.id).toBe(QUESTS[n].id);
    if (n !== 15) return;
    const save = quests.snapshot();
    expect(quests.getProgressSummary().percent).toBe(100);
    quests.dispose();
    const next = new QuestSystem(bus, p, { version: 1, ...structuredClone(save) });
    expect(next.getCurrentQuest()?.id).toBe('ocean_visit');
    p.dimension = 'overworld';
    bus.emit('biome:entered', { biome: { ...w.getBiomeAt(0, 0), id: 'warm_coral_ocean' } });
    bus.emit('codex:unlocked', { key: 'underwater_dive' });
    expect(next.getProgressSummary()).toMatchObject({ completed: 17, total: 24 });
    expect(next.snapshot().completedQuests).toEqual(QUESTS.slice(0, 17).map((q) => q.id));
  });
  it('applies all brushes and restores metadata, boundaries and ten operations', () => {
    const { bus, w } = make();
    const b = new BuilderSystem(bus);
    w.setBlock(15, 80, 15, B.OAK_STAIRS, 3);
    b.brush = 'floor_3x3';
    expect(b.applyBrush(w, 15, 80, 15, B.GLASS)).toBe(9);
    expect(w.getBlock(16, 80, 16)).toBe(B.GLASS);
    expect(b.undo(make().w)).toBe(false);
    expect(b.undo(w)).toBe(true);
    expect(w.getBlock(15, 80, 15)).toBe(B.OAK_STAIRS);
    expect(w.getMeta(15, 80, 15)).toBe(3);
    b.brush = 'wall_3x3';
    expect(b.applyBrush(w, 5, 80, 5, B.STONE, Math.PI / 2)).toBe(9);
    expect(w.getBlock(5, 82, 4)).toBe(B.STONE);
    expect(b.applyBrush(w, 5, 127, 5, B.STONE)).toBe(0);
    expect(b.undo(w)).toBe(true);
    b.brush = 'single';
    for (let x = 0; x < 11; x++) expect(b.applyBrush(w, x, 80, 2, B.STONE)).toBe(1);
    for (let i = 0; i < 10; i++) expect(b.undo(w)).toBe(true);
    expect(b.undo(w)).toBe(false);
    expect(w.getBlock(0, 80, 2)).toBe(B.STONE);
    expect(w.getBlock(1, 80, 2)).toBe(B.AIR);
  });
  it.each(BLUEPRINTS)('stamps and reverses the entire $id blueprint', ({ id }) => {
    const { bus, w } = make();
    const stamped = vi.fn(),
      sounds = vi.fn(),
      b = new BuilderSystem(bus);
    bus.on('builder:stamped', stamped);
    bus.on('sound:play', sounds);
    b.blueprint = id;
    w.setBlock(5, 80, 5, B.BEDROCK);
    const blocks = b.stampBlueprint(w, 5, 80, 5);
    expect(blocks).toBeGreaterThan(20);
    expect(w.getBlock(5, 80, 5)).toBe(B.BEDROCK);
    expect(stamped).toHaveBeenCalledWith({ blueprint: id, blocks });
    expect(sounds).toHaveBeenCalledWith({ kind: 'wand_build' });
    expect(b.undo(w)).toBe(true);
    expect(w.getBlock(5, 80, 6)).toBe(B.AIR);
    expect(stamped).toHaveBeenCalledTimes(1);
  });
  it('cycles local weather, suppresses desert and dimension precipitation and emits thunder', () => {
    const { w, bus } = make();
    const weather = new WeatherSystem(bus, () => 0.25);
    const b = w.getBiomeAt(0, 0),
      change = vi.fn(),
      sound = vi.fn();
    bus.on('weather:changed', change);
    bus.on('sound:play', sound);
    expect(weather.update(100, b)).toBe('rain');
    expect(weather.update(75, b)).toBe('storm');
    expect(sound).toHaveBeenCalledWith({ kind: 'thunder' });
    expect(weather.update(1, { ...b, climate: { ...b.climate, temperature: -0.3 } })).toBe('snow');
    expect(change).toHaveBeenLastCalledWith({ weather: 'snow' });
    expect(weather.getEffectiveWeather({ ...b, id: 'desert_pyramid' })).toBe('clear');
    for (const dimension of ['nether', 'end']) expect(weather.update(10, { ...b, dimension })).toBe('clear');
    expect(sound).toHaveBeenCalledOnce();
    weather.setWeather('clear');
    expect(weather.update(0, b)).toBe('clear');
  });
  it('awards all 28 achievements once, including partial save progress and rank changes', () => {
    const { bus, p, w } = make();
    const system = new AchievementSystem(p).bind(bus);
    const awards = vi.fn();
    bus.on('achievement:unlocked', awards);
    expect(ACHIEVEMENTS).toHaveLength(28);
    expect(
      ['explore', 'ocean', 'combat', 'builder', 'master'].map(
        (c) => ACHIEVEMENTS.filter((a) => a.category === c).length
      )
    ).toEqual([6, 5, 7, 5, 5]);
    const ranks = new Set([system.getRankTitle()]);
    bus.on('achievement:unlocked', () => ranks.add(system.getRankTitle()));
    const pt = { x: 0, y: 80, z: 0, dimension: 'overworld' };
    const kill = (mobType: string) => bus.emit('mob:killed', { ...pt, mobType, byPlayer: true });
    kill('skeleton');
    system.restore(structuredClone(system.serialize()));
    system.bind(bus);
    kill('skeleton');
    expect(awards).not.toHaveBeenCalled();
    kill('skeleton');
    expect(awards).toHaveBeenCalledOnce();
    for (const id of [
      'frozen_peaks',
      'cherry_grove',
      'desert_pyramid',
      'warm_coral_ocean',
      'soul_sand_valley'
    ])
      bus.emit('biome:entered', { biome: { ...w.getBiomeAt(0, 0), id } });
    bus.emit('dimension:changed', { from: 'overworld', to: 'nether' });
    bus.emit('boat:toggled', { inBoat: true });
    bus.emit('potion:drank', { itemId: 'water_breathing_potion' });
    bus.emit('trident:riptide', pt);
    for (const type of ['guardian', 'zombie', 'magma_cube', 'magma_cube', 'magma_cube', 'enderman', 'ghast'])
      kill(type);
    bus.emit('ghast:deflected', pt);
    bus.emit('dragon:defeated', pt);
    bus.emit('block:placed', { ...pt, blockId: B.RED_BRICK, meta: 0 });
    bus.emit('builder:stamped', { blueprint: 'lighthouse', blocks: 100 });
    for (let i = 0; i < 5; i++) bus.emit('device:activated', pt);
    bus.emit('item:smelted', { itemId: 'glass', count: 5 });
    for (const itemId of ['night_vision_potion', 'trident'])
      bus.emit('item:crafted', { itemId, recipeId: itemId, count: 1 });
    for (let i = 0; i < 3; i++) bus.emit('ring:passed', { rocket: true });
    const save = structuredClone(system.serialize());
    system.restore(save);
    kill('zombie');
    expect(system.getSummary()).toMatchObject({ unlocked: 28, total: 28, percent: 100 });
    expect(ranks.size).toBe(6);
    expect(awards).toHaveBeenCalledTimes(28);
    const rewards = { bronze: 20, silver: 40, gold: 75, legendary: 150 };
    expect(p.xp).toBe(ACHIEVEMENTS.reduce((sum, a) => sum + rewards[a.tier], 0));
    expect(p.level).toBe(Math.floor(p.xp / 100));
    system.dispose();
  });
  it('preserves launcher badges, counters and extension fields on repeated achievement events', () => {
    const { bus } = make(),
      storage = fakeStorage(),
      bridge = new ProfileBridge(bus, storage);
    storage.setItem(
      PROFILE_KEY,
      JSON.stringify({ badges: { legacy: true }, stats: { flightMeters: 9 }, other: 17 })
    );
    for (let i = 0; i < 2; i++)
      bus.emit('achievement:unlocked', { id: 'diver', title: '잠수', tier: 'silver', xp: 40 });
    expect(JSON.parse(storage.getItem(PROFILE_KEY)!)).toMatchObject({
      badges: { legacy: true, achievement_diver: true },
      stats: { flightMeters: 9 },
      other: 17
    });
    bridge.dispose();
  });
  it('switches between four distinct loadouts without stale slots or equipment', () => {
    const { inv, bus } = make();
    inv.applyPresetLoadout('ocean', bus);
    expect(inv.equipment.helmet).toBe('turtle_helmet');
    expect(inv.countItem('trident')).toBe(1);
    expect(inv.countItem('oak_boat')).toBe(1);
    inv.selectSlot(5);
    inv.applyPresetLoadout('builder', bus);
    expect(inv.getSelectedStack()?.itemId).toBe('builder_wand');
    expect(inv.countItem('oak_boat')).toBe(0);
    inv.applyPresetLoadout('boss_rush', bus);
    expect(inv.countItem('end_crystal_item')).toBe(4);
    expect(inv.countItem('builder_wand')).toBe(0);
    expect(inv.getTotalArmorDefense()).toBe(20);
    inv.applyPresetLoadout('survival', bus);
    expect(inv.countItem('end_crystal_item')).toBe(0);
    expect(inv.equipment.helmet).toBe('golden_helmet');
  });
  it('registers all fourteen new recipes and consumes each potion exactly once', () => {
    const { inv, p, bus, w, game } = make(),
      drank = vi.fn();
    bus.on('potion:drank', drank);
    const effects = {
      water_breathing_potion: 'waterBreathingTimer',
      fire_resistance_potion: 'fireResistanceTimer',
      night_vision_potion: 'nightVisionTimer',
      swiftness_potion: 'speedTimer'
    } as const;
    expect(RECIPES.map((r) => r.id)).toEqual(
      expect.arrayContaining([
        'trident',
        'oak_boat',
        'turtle_helmet',
        'builder_wand',
        'sponge',
        'sea_lantern',
        'prismarine_bricks',
        'cherry_planks',
        'spruce_planks',
        'sandstone',
        ...Object.keys(effects)
      ])
    );
    for (const [id, timer] of Object.entries(effects)) {
      inv.addItem(id);
      expect(game.interactBlock(w, p, inv, 1, 80, 1)).toBe(true);
      expect(p[timer]).toBeGreaterThan(0);
      expect(inv.countItem(id)).toBe(0);
      expect(inv.drinkPotion(p, bus)).toBe(false);
    }
    expect(drank).toHaveBeenCalledTimes(4);
  });
  it('uses the dynamic sponge id for placement and repeat absorption in a radius-three sphere', () => {
    const { blocks, items, w, p, inv, bus } = make();
    const { id: unused, ...base } = blocks.get(B.WOOL_WHITE);
    const sponge = blocks.registerCustomBlock({ ...base, key: 'sponge', name: '스펀지' });
    items.registerBlock(blocks.get(sponge));
    const particles = { spawnWaterSplash: vi.fn() },
      sound = vi.fn();
    const game = new FarmingAndInteractSystem(bus, { items, blocks, particles });
    bus.on('sound:play', sound);
    inv.addItem('sponge');
    for (const x of [15, 16, 18, 19]) w.setBlock(x, 80, 5, B.WATER);
    w.setBlock(18, 81, 5, B.WATER);
    w.setBlock(14, 80, 5, B.LAVA);
    expect(game.placeBlock(w, p, inv, 15, 80, 5)).toBe(true);
    expect(w.getBlock(15, 80, 5)).toBe(sponge);
    expect(w.getBlock(18, 80, 5)).toBe(B.AIR);
    expect(w.getBlock(19, 80, 5)).toBe(B.WATER);
    expect(w.getBlock(18, 81, 5)).toBe(B.WATER);
    expect(w.getBlock(14, 80, 5)).toBe(B.LAVA);
    w.setBlock(15, 83, 5, B.WATER);
    expect(game.interactBlock(w, p, inv, 15, 80, 5)).toBe(true);
    expect(w.getBlock(15, 83, 5)).toBe(B.AIR);
    expect(sound).toHaveBeenCalledWith({ kind: 'splash' });
    expect(particles.spawnWaterSplash).toHaveBeenCalledTimes(2);
  });
});
