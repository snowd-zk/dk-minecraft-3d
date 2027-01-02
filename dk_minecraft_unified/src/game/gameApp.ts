import * as THREE from 'three';
import {
  CORE_BLOCKS as B,
  CHUNK_HEIGHT,
  type BlockMaterial,
  type SoundKind,
  type PlayerState,
  type PlayPreset,
  type RaycastHit,
  type WorldSaveSnapshot,
  type GameMode,
  type Difficulty,
  type DimensionId,
  type BiomeDefinition,
  type Vec3,
  type GameEventMap,
  type BossBarState,
  type ArmorSlot
} from '../core/contracts';
import { createEventBus } from '../core/eventBus';
import { BlockRegistry, ItemRegistry } from '../core/registries';
import { TextureAtlasBuilder } from '../textures/atlasBuilder';
import { BiomeRegistry, DimensionRegistry } from '../world/biomeRegistry';
import { ChunkManager } from '../world/chunkManager';
import { registerDefaultDimensions } from '../biomes/dimensions';
import { registerChorusHarvest } from '../biomes/end/end_outer_islands.biome';
import { MobRegistry, registerDefaultMobs } from '../entities/mobRegistry';
import { MELEE_REACH } from '../entities/combatSystem';
import { MobManager } from '../entities/mobManager';
import { InventorySystem } from '../systems/inventorySystem';
import { FarmingAndInteractSystem } from '../systems/farmingAndInteract';
import { CraftingSystem } from '../systems/craftingSystem';
import { TradingSystem } from '../systems/tradingSystem';
import { ProfileBridge } from '../persistence/profileBridge';
import { WorldStorage } from '../persistence/worldStorage';
import { PlayerController, type CameraFocus, type PlayerInput } from '../engine/playerController';
import { PlayerModel } from '../engine/playerModel';
import type { SceneManager } from '../engine/sceneManager';
import { blocksCamera, raycastVoxel } from '../engine/raycaster';
import { BuilderSystem } from '../systems/builderSystem';
import { WeatherSystem } from '../systems/weatherSystem';
import { AchievementSystem } from '../systems/achievementSystem';
import { QuestSystem } from '../systems/questSystem';
import { safeLanding } from '../entities/shared';
import { Villager } from '../entities/mobs/villager';
import { PassiveAnimal, animals } from '../entities/mobs/passiveAnimals';

export type StartOptions = {
  name: string;
  seed: number;
  dimension: DimensionId;
  mode: GameMode;
  difficulty: Difficulty;
  preset?: PlayPreset;
  keepInventory?: boolean;
  biomeId?: string;
};
const oceanBiome = 'warm_coral_ocean';
export const presetDefaults: Record<PlayPreset, Pick<StartOptions, 'dimension' | 'mode' | 'difficulty' | 'biomeId'>> = {
  survival: { dimension: 'overworld', mode: 'survival', difficulty: 'easy' },
  ocean: { dimension: 'overworld', biomeId: oceanBiome, mode: 'survival', difficulty: 'easy' },
  builder: { dimension: 'overworld', mode: 'creative', difficulty: 'peaceful' },
  boss_rush: { dimension: 'end', mode: 'survival', difficulty: 'normal' }
};
type Save = WorldSaveSnapshot & { rings?: string[] };
type Travel = GameEventMap['dimension:request_travel'];
export const armorSlots: ArmorSlot[] = ['helmet', 'chestplate', 'leggings', 'boots'];

function materialSound(material: BlockMaterial): SoundKind {
  switch (material) {
    case 'grass':
    case 'dirt':
    case 'leaves':
      return 'step_grass';
    case 'wood':
      return 'step_wood';
    case 'nether':
      return 'step_nether';
    case 'sand':
      return 'step_sand';
    default:
      return 'step_stone';
  }
}

// Fixed features override the seed at landing pads. Match their spawn rules and atmosphere.
class LandingBiomes extends BiomeRegistry {
  anchors: { biome: BiomeDefinition; x: number; z: number; radius: number }[] = [];
  override pickBiomeAt(dim: DimensionId, x: number, z: number, seed: number) {
    for (const a of this.anchors) {
      if (dim === a.biome.dimension && Math.abs(x - a.x) <= a.radius && Math.abs(z - a.z) <= a.radius)
        return a.biome;
    }
    return super.pickBiomeAt(dim, x, z, seed);
  }
}
export class GameContent {
  readonly blocks = new BlockRegistry();
  readonly items = new ItemRegistry(this.blocks);
  readonly atlas = new TextureAtlasBuilder();
  readonly biomes = new LandingBiomes();
  readonly dimensions = new DimensionRegistry();
  readonly registry = registerDefaultMobs(new MobRegistry());
  constructor() {
    registerDefaultDimensions(this.dimensions);
    this.biomes.autoDiscover(this.blocks, this.items, this.atlas);
    for (const biome of this.biomes.listAll()) {
      const dim = this.dimensions.get(biome.dimension)!;
      const pos = biome.landmarkCoord ?? (dim.defaultBiomeId === biome.id ? dim.defaultSpawn : undefined);
      if (pos) this.biomes.anchors.push({ biome, x: pos.x, z: pos.z, radius: biome.landmarkCoord ? 12 : 32 });
    }
  }
}
const blockActions = new Map<number, string>([
  [B.CRAFTING_TABLE, '작업대 열기'],
  [B.CHEST, '상자 열기'],
  [B.FURNACE, '화로 열기'],
  [B.BED_HEAD, '잠자기'],
  [B.BED_FOOT, '잠자기'],
  [B.OAK_DOOR_BOTTOM, '문 여닫기'],
  [B.OAK_DOOR_TOP, '문 여닫기'],
  [B.OAK_FENCE_GATE, '울타리문 여닫기'],
  [B.BELL, '종 울리기'],
  [B.CAKE, '케이크 먹기'],
  [B.LEVER, '레버 작동'],
  [B.NOTE_BLOCK, '소리 내기']
]);
export function overlapsPlayer(p: PlayerState, x: number, y: number, z: number) {
  return (
    x < p.x + 0.295 &&
    x + 1 > p.x - 0.295 &&
    z < p.z + 0.295 &&
    z + 1 > p.z - 0.295 &&
    y < p.y + (p.isGliding ? 0.85 : p.isSneaking ? 1.5 : 1.8) &&
    y + 1 > p.y + 0.0001
  );
}
export class GameApp {
  readonly bus = createEventBus();
  readonly quests: QuestSystem;
  readonly builder = new BuilderSystem(this.bus, (x, y, z) => overlapsPlayer(this.player, x, y, z));
  readonly weather = new WeatherSystem(this.bus);
  readonly achievements = new AchievementSystem();
  get effectiveWeather() {
    return this.weather.getEffectiveWeather(this.biome);
  }
  get regenTimer() {
    return this.player.regenTimer ?? 0;
  }
  readonly profile = new ProfileBridge();
  readonly inv: InventorySystem;
  readonly farm: FarmingAndInteractSystem;
  readonly crafting = new CraftingSystem(this.bus);
  readonly trading = new TradingSystem(this.bus);
  readonly mobs: MobManager;
  readonly world: ChunkManager;
  readonly player: PlayerState;
  readonly controller: PlayerController;
  readonly model: PlayerModel;
  readonly slotId: string;
  readonly name: string;
  readonly rings: Set<string>;
  boss?: BossBarState;
  distance = 3;
  private nextTravel?: Travel;
  private died = false;
  private flight = 0;
  private steps = 0;
  private hunger = 0;
  private attackDelay = 0;
  private lastAttack = false;
  private heldAction?: { item: string | null; mode: 'combat' | 'mine' };
  private cameraInsideHead = false;
  private lastView?: PlayerState['cameraMode'];
  private unbreakableDelay = 0;
  private lastBiome = '';
  private queue: [number, number][] = [];
  private center = '';
  private offChorus: () => void;
  private pendingSave = Promise.resolve();
  private lastSave = 0;
  constructor(
    readonly content: GameContent,
    options: StartOptions,
    readonly storage = new WorldStorage(),
    save?: Save,
    readonly view?: SceneManager,
    private preview = false,
    connect?: (bus: GameApp['bus']) => void
  ) {
    const { blocks, items, biomes, dimensions, registry, atlas } = content;
    const preset = save ? save.playPreset ?? save.player.playPreset ?? 'survival' : options.preset ?? 'survival';
    const defaults = presetDefaults[preset];
    if (!save) {
      if (preset === 'builder') options = { ...options, mode: defaults.mode, difficulty: defaults.difficulty };
      if (preset === 'ocean') options = { ...options, dimension: defaults.dimension, biomeId: defaults.biomeId, mode: defaults.mode };
      if (preset === 'boss_rush' && options.dimension !== 'nether' && options.dimension !== 'end')
        options = { ...options, dimension: defaults.dimension, biomeId: undefined };
    }
    if (!preview) this.profile.bind(this.bus);
    this.inv = new InventorySystem(items);
    this.name = save?.name ?? options.name;
    this.slotId =
      save?.slotId ?? 'dk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
    this.rings = new Set(save?.rings);
    this.farm = new FarmingAndInteractSystem(this.bus, { blocks, items, particles: view?.particles });
    this.farm.time.dayClock = save?.dayClock ?? 0.18;
    this.farm.time.dayNumber = save?.dayNumber ?? 1;
    if (save) {
      this.inv.restore(save);
      this.farm.restoreChests(save.chests);
      this.farm.smelting.restore(save.furnaces);
    } else {
      this.inv.applyPresetLoadout(preset, this.bus);
      if (preset === 'survival') {
        this.inv.addItem('netherite_helmet');
        this.inv.addItem('bow');
        this.inv.addItem('arrow', 32);
      }
    }
    const targetBiomeId = options.biomeId && biomes.get(options.biomeId)?.dimension === options.dimension
      ? options.biomeId : undefined;
    const dimension = save?.player.dimension ?? options.dimension;
    const start = dimensions.get(dimension)!.defaultSpawn;
    this.player = {
      ...start,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: -0.18,
      hp: 20,
      maxHp: 20,
      hunger: 20,
      maxHunger: 20,
      xp: 0,
      level: 0,
      onGround: false,
      inWater: false,
      inLava: false,
      isGliding: false,
      isFlying: false,
      isSneaking: false,
      rocketBoostTimer: 0,
      hurtCooldown: 0,
      dimension,
      spawnPoint: { ...start, dimension },
      gameMode: options.mode,
      difficulty: options.difficulty,
      cameraMode: 'third_back',
      ...structuredClone(save?.player),
      playPreset: preset,
      keepInventory: save ? save.player.keepInventory ?? true : options.keepInventory ?? true,
      equipment: this.inv.equipment
    };
    const p = this.player;
    connect?.(this.bus);
    this.quests = new QuestSystem(this.bus, p, save);
    this.achievements.restore(save);
    if (!preview) this.achievements.bind(this.bus);
    this.bus.on('achievement:unlocked', ({ title, xp }) => {
      p.xp += xp;
      p.level = Math.floor(p.xp / 100);
      this.bus.emit('toast:show', { text: `🏆 업적 달성 · ${title} (+${xp} XP)`, tone: 'epic' });
      this.bus.emit('sound:play', { kind: 'level_up' });
    });
    this.mobs = new MobManager({
      registry,
      eventBus: this.bus,
      items,
      scene: view?.scene,
      particles: view?.particles,
      getHeldItemId: () => this.held,
      onPickup: (id, n) => this.inv.addItem(id, n),
      dragonDefeated: save?.dragonDefeated,
      starSeedsCollected: save?.starSeedsCollected
    });
    const adapter = this.mobs.createSpawnAdapter(
      () => (this.farm.time.isNight() ? 'night' : 'day'),
      () => p.difficulty
    );
    this.world = new ChunkManager({
      blocks,
      biomes,
      dimensions,
      dimension,
      seed: save?.seed ?? options.seed,
      scene: view?.scene,
      atlas: view ? atlas : undefined,
      mobs: {
        ...adapter,
        deferNightSpawns: true,
        spawnPack: (rule, count, pos, dim) => {
          if (this.mobs.getMobsInRadius(pos, 48, dim).length < 36) adapter.spawnPack(rule, count, pos, dim);
        }
      }
    });
    this.offChorus = registerChorusHarvest(this.bus, this.world, () => p.gameMode);
    this.model = new PlayerModel(view?.scene, view?.fpScene, items);
    this.controller = new PlayerController(p, this.world, blocks, {
      bus: this.bus,
      particles: this.mobs.particles,
      consumeRocket: () => this.consume('firework_rocket'),
      cameraObstacles: () =>
        this.mobs
          .getMobsInRadius(p, 7, p.dimension)
          .filter((m) => m.mesh?.visible)
          .map(
            ({ x, y, z, radius, height }) =>
              new THREE.Box3(
                new THREE.Vector3(x - radius, y, z - radius),
                new THREE.Vector3(x + radius, y + height, z + radius)
              )
          )
    });
    this.bus.on('dimension:request_travel', (req) => {
      this.nextTravel = req;
    });
    this.bus.on('bell:rung', (bell) => {
      for (const mob of this.mobs.getMobsInRadius(bell, 32, bell.dimension))
        if (mob instanceof Villager) mob.gatherAt(bell);
      this.mobs.particles.spawnBlockDebris({ ...bell, y: bell.y + 0.6 }, '#ffda46', 30);
      this.toast('마을 종이 울려 주민들이 광장으로 모였다.');
    });
    this.bus.on('device:activated', ({ x, y, z, noteIndex }) => {
      if (noteIndex === undefined) return;
      const names = ['도', '레', '미', '파', '솔', '라', '시', '높은 도'];
      const colors = ['#ff5366', '#ff9539', '#ffdf3d', '#83ed59', '#29e6ca', '#59aaff', '#b789ff', '#ff87ce'];
      this.mobs.particles.spawnNote({ x: x + 0.5, y: y + 1.1, z: z + 0.5 }, colors[noteIndex], p.yaw);
      this.toast('♪ ' + names[noteIndex]);
    });
    this.bus.on('bossbar:update', (bar) => (this.boss = bar));
    this.bus.on('player:damaged', () => {
      if (p.hp <= 0) this.died = true;
    });
    this.bus.on('block:broken', (e) => {
      if (e.byPlayer && e.dimension === this.world.dimension) this.world.prioritizeBreak(e.x, e.y, e.z);
      this.mobs.particles.spawnBlockDebris(
        { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 },
        blocks.get(e.blockId).mapColor
      );
    });
    this.bus.on('mob:killed', ({ byPlayer, dimension }) => {
      if (!byPlayer || dimension !== p.dimension) return;
      p.xp += 3;
      p.level = Math.floor(p.xp / 100);
    });
    this.bus.on('item:smelted', (e) => (p.xp += e.count));
    this.bus.on('item:picked', (e) => {
      if (e.itemId === 'star_seed') this.toast('별 씨앗 획득 · ' + this.mobs.starSeedsCollected.size + '개');
    });
    this.bus.on('piglin:bartered', (e) => this.toast('물물교환 성공 · ' + items.get(e.rewardItem)?.name));
    this.bus.on('villager:open_trade', (e) =>
      this.bus.emit('ui:open_modal', { modal: 'trade', profession: e.profession })
    );
    if (save) {
      this.world.importEdits(save.edits);
      this.preload(p);
      if (p.y < this.world.voidRescueY || p.hp <= 0) this.respawn();
      else this.syncMobs(0);
    } else {
      this.land({ targetDimension: dimension, targetBiomeId });
      p.spawnPoint = { dimension, x: p.x, y: p.y, z: p.z };
    }
    this.weather.update(0, this.biome);
    if (save?.weather) this.weather.setWeather(save.weather);
  }
  get held() {
    return this.inv.getSelectedStack()?.itemId ?? null;
  }
  get biome() {
    return this.world.getBiomeAt(this.player.x, this.player.z);
  }
  get busy() {
    return !!this.queue.length || [...this.world.chunks.values()].some((c) => c.dirty || c.lightDirty);
  }
  toast(text: string) {
    this.bus.emit('toast:show', { text });
  }
  private consume = (id: string, n = 1) => this.player.gameMode === 'creative' || this.inv.removeItem(id, n);
  preset(gold: boolean) {
    const inv = this.inv;
    const before = {
      hotbar: structuredClone(inv.hotbar),
      inventory: structuredClone(inv.bag),
      selectedSlot: inv.selectedSlot,
      player: structuredClone(this.player)
    };
    for (const slot of armorSlots) {
      const id = gold && slot === 'helmet' ? 'golden_helmet' : 'netherite_' + slot;
      if (inv.equipment[slot] === id) continue;
      if (this.player.gameMode === 'creative' && !inv.countItem(id)) inv.addItem(id);
      if (!inv.equipArmor(slot, id)) {
        inv.restore(before);
        this.toast('장비와 가방의 빈칸을 확인한다.');
        return false;
      }
    }
    if (gold !== inv.equipment.elytraEquipped && inv.toggleElytra() !== gold) {
      inv.restore(before);
      this.toast('겉날개와 가방의 빈칸을 확인한다.');
      return false;
    }
    return true;
  }
  private syncMobs(dt: number) {
    this.mobs.update(dt, this.world, this.content.blocks, this.player, this.farm.time.isNight());
  }
  // Preload all spire markers before the island encounter starts.
  private preload(v: Vec3) {
    const w = this.world;
    if (w.dimension === 'end' && Math.hypot(v.x, v.z) < 100) w.ensureChunksAround(0, 0, 3);
    w.ensureChunksAround(v.x, v.z, 1);
    this.center = '';
    // Make the arrival chunk the first mesh, also after same-dimension warps.
    w.ensureChunk(Math.floor(v.x / 16), Math.floor(v.z / 16));
  }
  private safeGround(v: Vec3, biomeId?: string) {
    const w = this.world;
    for (let r = 0; r <= 14; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const x = Math.floor(v.x) + i,
            z = Math.floor(v.z) + j;
          if (biomeId && w.getBiomeAt(x + 0.5, z + 0.5).id !== biomeId) continue;
          const y = w.getSurfaceY(x, z) + 1;
          if (y < 1 || y > CHUNK_HEIGHT - 2) continue;
          const floor = w.blocks.get(w.getBlock(x, y - 1, z));
          if (
            floor.contactDamage ||
            floor.liquid ||
            floor.material === 'leaves' ||
            floor.shape === 'fence' ||
            Math.abs(y - v.y) > 12
          )
            continue;
          if (!w.getBlock(x, y, z) && !w.getBlock(x, y + 1, z)) return { x: x + 0.5, y, z: z + 0.5 };
        }
    return null;
  }
  resetCamera() {
    this.controller.resetCamera();
    this.lastView = undefined;
    this.cameraInsideHead = false;
  }
  private land(req: Travel) {
    this.resetCamera();
    const w = this.world,
      p = this.player,
      dim = w.dimensions.get(req.targetDimension)!;
    const from = p.dimension;
    w.setDimension(dim.id);
    p.dimension = dim.id;
    const id = req.targetBiomeId ?? dim.defaultBiomeId;
    const home = id === dim.defaultBiomeId;
    let coord =
      req.targetPos ??
      (home && dim.id !== 'nether' ? dim.defaultSpawn : w.findBiomeCoordinates(id)) ??
      dim.defaultSpawn;
    // The landmark is on the beach. The pier extends north towards the monument.
    if (id === oceanBiome && !req.targetPos) coord = { ...coord, z: coord.z - 5 };
    this.preload(coord);
    let pos = this.safeGround(coord, req.targetPos ? undefined : id) ?? this.safeGround(coord);
    if (!pos) {
      this.preload(dim.defaultSpawn);
      pos = this.safeGround(dim.defaultSpawn);
    }
    if (!pos) {
      const { x, y, z } = dim.defaultSpawn;
      w.setBlock(x, y - 1, z, B.STONE);
      w.setBlock(x, y, z, B.AIR);
      w.setBlock(x, y + 1, z, B.AIR);
      pos = { x: Math.floor(x) + 0.5, y, z: Math.floor(z) + 0.5 };
    }
    Object.assign(p, pos, {
      vx: 0,
      vy: 0,
      vz: 0,
      isFlying: false,
      isGliding: false,
      isSneaking: false,
      rocketBoostTimer: 0,
      rocketFlight: false,
      onGround: true,
      inWater: false,
      inBoat: false,
      submerged: false,
      inLava: false,
      yaw: dim.id === 'end' ? (home ? -0.57 : -2.3) : home ? -2.55 : 0,
      pitch: dim.id === 'end' ? 0.21 : -0.14
    });
    if (id === 'soul_sand_valley' && !req.targetPos) {
      const arch = w.getMarkers('soul_fossil')[0];
      if (arch) {
        const dx = arch.x + 0.5 - p.x, dz = arch.z + 0.5 - p.z;
        p.yaw = Math.atan2(-dx, -dz);
        p.pitch = Math.atan2(arch.y + 5 - this.controller.getEyePosition().y, Math.hypot(dx, dz));
      }
    }
    this.cancelAttack();
    this.mobs.combat.clearProjectiles();
    this.bus.emit('dimension:changed', { from, to: dim.id });
    this.syncMobs(0);
    this.enterBiome();
    this.weather.update(0, this.biome);
  }
  travel(targetDimension: DimensionId, targetBiomeId?: string, targetPos?: Vec3) {
    if (
      !this.content.dimensions.has(targetDimension) ||
      (targetBiomeId && this.content.biomes.get(targetBiomeId)?.dimension !== targetDimension)
    )
      return false;
    void this.save();
    this.land({ targetDimension, targetBiomeId, targetPos });
    this.toast(this.content.dimensions.get(targetDimension)!.name + ' · ' + this.biome.name + ' 도착');
    this.bus.emit('sound:play', { kind: 'portal' });
    void this.save();
    return true;
  }
  warp(id: string) {
    const b = this.content.biomes.get(id);
    return !!b && this.travel(b.dimension, id);
  }
  resummon() {
    if (this.player.dimension !== 'end' || Math.hypot(this.player.x, this.player.z) > 90) this.travel('end');
    if (!this.mobs.resummonDragon()) {
      this.toast('엔더드래곤이 이미 있다.');
      return false;
    }
    this.syncMobs(0);
    this.toast('엔더드래곤이 다시 나타났다!');
    return true;
  }
  private respawn() {
    const p = this.player;
    this.died = false;
    this.nextTravel = undefined;
    p.hp = p.maxHp;
    p.hunger = p.maxHunger;
    p.hurtCooldown = 2;
    p.regenTimer = 0;
    p.oxygen = p.maxOxygen;
    p.waterBreathingTimer = p.fireResistanceTimer = p.nightVisionTimer = p.speedTimer = 0;
    if (!p.keepInventory) {
      const drop = (itemId: string, count = 1) =>
        this.mobs.drops.spawn(itemId, count, { x: p.x, y: p.y + 1.3, z: p.z }, p.dimension);
      for (const slots of [this.inv.hotbar, this.inv.bag]) {
        for (const stack of slots) if (stack) drop(stack.itemId, stack.count);
        slots.fill(null);
      }
      for (const slot of armorSlots) {
        const id = p.equipment[slot];
        if (id) drop(id);
        p.equipment[slot] = null;
      }
      if (p.equipment.elytraEquipped) drop('elytra');
      p.equipment.elytraEquipped = false;
    }
    this.land({ targetDimension: p.spawnPoint.dimension, targetPos: p.spawnPoint });
    this.toast(p.keepInventory ? '가방과 장비를 그대로 갖고 돌아왔다.' : '쓰러진 곳에 아이템과 장비를 떨어뜨렸다.');
    void this.save();
  }
  private enterBiome() {
    const b = this.biome;
    if (this.lastBiome !== b.id) {
      this.lastBiome = b.id;
      this.bus.emit('biome:entered', { biome: b });
    }
  }
  stream() {
    const w = this.world,
      p = this.player;
    const cx = Math.floor(p.x / 16),
      cz = Math.floor(p.z / 16),
      r = this.distance;
    const key = [cx, cz, r].join();
    if (this.center !== key) {
      this.center = key;
      const d = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz));
      for (const [k, c] of w.chunks) {
        if (d(c.cx, c.cz) <= r) continue;
        c.dispose();
        w.chunks.delete(k);
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) {
            const n = w.getChunk(c.cx + i, c.cz + j);
            if (n) n.dirty = n.lightDirty = true;
          }
      }
      this.queue = [];
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) if (!w.getChunk(cx + i, cz + j)) this.queue.push([cx + i, cz + j]);
      this.queue.sort(([x, z], [a, b]) => d(x, z) - d(a, b));
    }
    // Let the central ground render before loading distant chunks.
    const next = !w.getChunk(cx, cz)?.dirty || !this.view ? this.queue.shift() : undefined;
    if (next) w.ensureChunk(...next);
    w.ensureChunk(cx, cz);
    w.updateMeshes(6);
  }
  snapshot(): Save {
    return {
      version: 2,
      playPreset: this.player.playPreset,
      weather: this.weather.weather,
      ...this.achievements.serialize(),
      slotId: this.slotId,
      name: this.name,
      seed: this.world.seed,
      updatedAt: Date.now(),
      dayClock: this.farm.time.dayClock,
      dayNumber: this.farm.time.dayNumber,
      player: structuredClone(this.player),
      hotbar: structuredClone(this.inv.hotbar),
      inventory: structuredClone(this.inv.bag),
      selectedSlot: this.inv.selectedSlot,
      edits: this.world.exportEdits(),
      chests: this.farm.serializeChests(),
      furnaces: this.farm.smelting.serialize(),
      dragonDefeated: this.mobs.dragonDefeated,
      starSeedsCollected: [...this.mobs.starSeedsCollected],
      ...this.quests.snapshot(),
      rings: [...this.rings]
    };
  }
  save(leaving = false) {
    if (this.preview) return Promise.resolve();
    if (this.flight > 0) {
      this.profile.recordFlight(this.flight);
      this.flight = 0;
    }
    this.lastSave = performance.now();
    const s = this.snapshot();
    const key = 'dk.pending.' + this.slotId;
    if (leaving)
      try {
        localStorage.setItem(key, JSON.stringify(s));
      } catch {}
    this.pendingSave = this.pendingSave
      .then(() => this.storage.saveWorld(s))
      .then(() => {
        if (leaving)
          try {
            if (localStorage.getItem(key) === JSON.stringify(s)) localStorage.removeItem(key);
          } catch {}
      });
    return this.pendingSave;
  }
  autoSave() {
    if (performance.now() - this.lastSave >= 15000) void this.save();
  }

  aim(eyeOnly = false) {
    const origin = this.controller.getEyePosition(),
      dir = this.controller.getLookDirection();
    const hit = raycastVoxel(this.world, this.content.blocks, origin, dir, 5.5);
    const combat = this.mobs.combat;
    const item = this.content.items.get(this.held ?? '');
    const sword = item?.toolKind === 'sword';
    const mining =
      hit.hit && (!!item?.placesBlockKey || ['pickaxe', 'axe', 'shovel'].includes(item?.toolKind ?? ''));
    // A tool aimed at a block only hits a mob physically between the eyes and that block.
    const camera =
      !mining && !eyeOnly && !this.preview && this.player.cameraMode !== 'first_person' && this.view?.camera;
    const cameraRay = camera
      ? { origin: camera.position.clone(), dir: camera.getWorldDirection(new THREE.Vector3()) }
      : undefined;
    const reach = mining ? Math.min(hit.distance, MELEE_REACH) : MELEE_REACH;
    const { mob: direct, eyeDistance } = combat.targetRays(origin, dir, reach, cameraRay, !mining);
    let mob = direct;
    if (!eyeOnly && sword && !mob) {
      const solid = hit.hit && blocksCamera(this.content.blocks, hit.blockId);
      mob =
        combat.findPointBlankMob(origin, dir, solid ? Math.min(2.2, hit.distance) : 2.3) ??
        combat.findFollowUp(origin, dir);
    }
    const limit = eyeDistance ?? (hit.hit ? hit.distance : 8);
    return { origin, dir, hit, mob, cameraRay, limit, eyeDistance };
  }
  hint({ hit, mob } = this.aim()) {
    const id = this.held;
    if (id === 'trident') return this.canDash ? '급류 돌진' : '삼지창 던지기';
    if (id === 'snowball') return '눈덩이 던지기';
    if (id === 'oak_boat')
      return this.player.inBoat ? '보트에서 내리기' : this.player.inWater ? '보트 타기' : '물에서 보트 타기';
    if (id?.endsWith('_potion')) return '물약 마시기';
    if (id === 'builder_wand') return hit.hit ? '브러시 사용' : '블록을 조준하세요';
    if (mob?.type === 'villager') return mob.aiState === 'flee' ? '' : '주민 거래';
    if (mob?.type === 'piglin' && mob.aiState === 'neutral' && id === 'gold_ingot') return '피글린 물물교환';
    if (mob?.type === 'lanterntail' && (id === 'gold_nugget' || id === 'gold_ingot'))
      return '등불꼬리 진정시키기';
    if (mob instanceof PassiveAnimal) {
      if (id === 'shears' && mob.hasWool) return '양털 깎기';
      if (id === animals[mob.species].food) return '먹이 주기';
    }
    if (id === 'firework_rocket') return '로켓 가속';
    if (id === 'ender_pearl') return '진주 던지기';
    if (id === 'bow' || id === 'crossbow') return '화살 발사';
    if (id === 'flint_and_steel' && hit.blockId === B.OBSIDIAN) return '포털 점화';
    const item = this.content.items.get(id ?? '');
    if (id === 'carrot' && hit.blockId === B.FARMLAND) return '당근 심기';
    if (item?.foodRestore && this.canEat()) return '먹기';
    if (id === 'bucket') return '물·용암 담기';
    if (id?.endsWith('_bucket')) return '양동이 비우기';
    if (id === 'end_crystal_item') return '엔드 수정 설치';
    if (item?.toolKind === 'hoe' && hit.hit) return '밭 갈기';
    return blockActions.get(hit.blockId) ?? (hit.hit && item?.placesBlockKey ? '블록 설치' : '');
  }
  private canEat() {
    const p = this.player;
    return (
      this.held === 'chorus_fruit' || this.held === 'golden_apple' || p.hp < p.maxHp || p.hunger < p.maxHunger
    );
  }
  private chorusDestination() {
    const p = this.player,
      ctx = this.mobs.context();
    const width = 21,
      cells = width * width;
    const start = Math.floor(Math.random() * cells);
    // Coprime stride visits each column once, spreading early probes across the ring.
    for (let i = 0; i < cells; i++) {
      const cell = (start + i * 173) % cells;
      const x = Math.floor(p.x) + (cell % width) - 10;
      const z = Math.floor(p.z) + Math.floor(cell / width) - 10;
      const radius = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z);
      if (radius < 5 || radius > 10) continue;
      const dest = safeLanding(ctx, { x, y: p.y, z }, 2, 0, 8);
      if (
        dest &&
        dest.y >= this.world.voidRescueY &&
        Math.hypot(radius, dest.y - p.y) <= 10 &&
        !ctx.getMobsInRadius(dest, 1).length
      ) return dest;
    }
  }
  private get canDash() {
    const weather = this.effectiveWeather;
    return this.player.inWater || weather === 'rain' || weather === 'storm';
  }
  private build(hit: RaycastHit, stamp: boolean) {
    const p = this.player;
    if (p.gameMode !== 'creative' && p.playPreset !== 'builder')
      return this.toast('설정에서 크리에이티브 모드를 선택하세요.');
    if (!hit.hit) return this.toast('설치할 블록 면을 조준하세요.');
    const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    if (stamp) return this.builder.stampBlueprint(this.world, x, y, z);
    const key = this.inv.hotbar
      .map(s => s && this.content.items.get(s.itemId))
      .find(item => item?.category === 'block' && item.placesBlockKey)?.placesBlockKey;
    const block = this.content.blocks.resolveId(key ?? 'red_brick');
    return this.builder.applyBrush(this.world, x, y, z, block, p.yaw);
  }
  stampSelectedBlueprint() {
    return this.build(this.aim().hit, true);
  }
  undoBuild() {
    const undone = this.builder.undo(this.world);
    this.toast(undone ? '마지막 건축을 되돌렸습니다.' : '건축 기록이 없거나 복원할 자리에 서 있습니다.');
    return undone;
  }
  use(shift = this.player.isSneaking) {
    const { origin, dir, mob, cameraRay, hit: h } = this.aim();
    const id = this.held,
      p = this.player,
      w = this.world,
      inv = this.inv,
      combat = this.mobs.combat;
    this.model.swing();
    if (id === 'trident') return this.canDash
      ? combat.riptideDash(p, dir, this.effectiveWeather)
      : combat.throwTrident(origin, dir, this.effectiveWeather);
    if (id === 'snowball' && this.consume(id)) return combat.throwSnowball(origin, dir);
    if (id === 'oak_boat') {
      if (!p.inBoat && (!p.inWater || p.inLava)) return this.toast('물에 들어간 뒤 보트를 사용하세요.');
      p.inBoat = !p.inBoat;
      this.bus.emit('boat:toggled', { inBoat: p.inBoat });
      return this.toast(p.inBoat ? '보트에 탔습니다.' : '보트에서 내렸습니다.');
    }
    if (id?.endsWith('_potion')) {
      if (inv.drinkPotion(p, this.bus, id)) this.toast(this.content.items.get(id)!.name + ' 사용');
      return;
    }
    if (id === 'builder_wand') return this.build(h, shift);
    if (mob && combat.tryInteractMob(origin, dir, id, this.consume, { targetMob: mob, cameraRay })) {
      if (mob?.type === 'lanterntail') this.profile.recordLanternCalmed();
      return;
    }
    const item = this.content.items.get(id ?? '');
    if (id === 'firework_rocket') return this.rocket();
    if (id === 'ender_pearl' && this.consume(id)) return combat.throwEnderPearl(origin, dir);
    if (id === 'bow' || id === 'crossbow') {
      if (!this.consume('arrow')) return this.toast('화살이 필요하다.');
      return combat.fireArrow(origin, dir, item?.attackDamage);
    }
    if (id && item?.foodRestore && this.canEat() && !(id === 'carrot' && h.blockId === B.FARMLAND)) {
      const dest = id === 'chorus_fruit' ? this.chorusDestination() : undefined;
      if (id === 'chorus_fruit' && !dest) return this.toast('주변에 안전한 착지 지점이 없다. 다른 곳에서 다시 시도한다.');
      if (!this.consume(id)) return;
      if (dest) {
        this.mobs.particles.spawnBlockDebris(origin, '#c279ff', 22);
        Object.assign(p, dest, {
          vx: 0,
          vy: 0,
          vz: 0,
          onGround: true,
          isGliding: false,
          isFlying: false,
          rocketBoostTimer: 0,
          rocketFlight: false,
          inWater: false,
          inLava: false
        });
        this.resetCamera();
        this.cancelAttack();
        this.mobs.particles.spawnBlockDebris({ ...dest, y: dest.y + 1 }, '#c279ff', 28);
        this.bus.emit('sound:play', { kind: 'enderman_teleport' });
      } else if (id === 'golden_apple') {
        p.regenTimer = 12;
        this.mobs.particles.spawnBlockDebris(origin, '#ffda46', 20);
      }
      p.hunger = Math.min(p.maxHunger, p.hunger + item.foodRestore);
      p.hp = Math.min(p.maxHp, p.hp + (item.healRestore ?? 0));
      this.bus.emit('sound:play', { kind: 'eat' });
      return;
    }
    if (id === 'bucket') {
      for (let t = 0; t < h.distance; t += 0.05) {
        const v = origin.clone().addScaledVector(dir, t).floor();
        if (w.blocks.isLiquid(w.getBlock(v.x, v.y, v.z)))
          return this.farm.interactBlock(w, p, inv, v.x, v.y, v.z);
      }
    }
    if (!h.hit) return;
    const x = h.x + h.nx,
      y = h.y + h.ny,
      z = h.z + h.nz;
    const interact = () => this.farm.interactBlock(w, p, inv, h.x, h.y, h.z, { x: h.nx, y: h.ny, z: h.nz });
    if (id === 'flint_and_steel' && h.blockId === B.OBSIDIAN) {
      if (!interact()) this.toast('흑요석 틀 안쪽을 조준한다.');
      return;
    }
    if (id === 'end_crystal_item') {
      if (
        h.ny !== 1 ||
        (h.blockId !== B.OBSIDIAN && h.blockId !== B.BEDROCK) ||
        w.getBlock(x, y, z) ||
        w.getBlock(x, y + 1, z) ||
        overlapsPlayer(p, x, y, z)
      )
        return this.toast('빈 흑요석이나 기반암 위를 조준한다.');
      const pos = { x: x + 0.5, y, z: z + 0.5 };
      if (this.mobs.getMobsInRadius(pos, 1).length || !this.consume(id)) return;
      if (w.dimension === 'end' && this.mobs.dragonDefeated && Math.hypot(x, z) < 6) return this.resummon();
      this.mobs.spawnMob('end_crystal', pos, w.dimension);
      return;
    }
    const bucket = id === 'water_bucket' || id === 'lava_bucket';
    if (h.blockId === B.FARMLAND && (id === 'carrot' || id === 'wheat_seeds') && overlapsPlayer(p, x, y, z))
      return;
    if (!bucket && interact()) return;
    if (!bucket && blockActions.has(h.blockId)) {
      if (h.blockId === B.BED_HEAD || h.blockId === B.BED_FOOT) this.toast('밤에 잠을 잘 수 있다.');
      return;
    }
    if (!item?.placesBlockKey) return;
    const shape = w.blocks.getByKey(item.placesBlockKey)?.shape;
    const [dx, dz] = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0]
    ][Math.round((-p.yaw * 2) / Math.PI) & 3];
    if (
      overlapsPlayer(p, x, y, z) ||
      (shape === 'door' && overlapsPlayer(p, x, y + 1, z)) ||
      (shape === 'bed' && overlapsPlayer(p, x + dx, y, z + dz))
    )
      return this.toast('한 걸음 뒤로 이동한다.');
    return this.farm.placeBlock(w, p, inv, x, y, z);
  }
  rocket() {
    const grounded = this.player.onGround;
    if (this.controller.boostRocket()) {
      if (grounded) this.player.pitch = Math.max(0.38, this.player.pitch);
    } else if (!this.player.rocketBoostTimer) this.toast('겉날개와 폭죽 로켓을 확인한다.');
  }
  drop() {
    const id = this.held;
    if (!id || !this.inv.removeItem(id)) return;
    const { origin, dir, hit } = this.aim();
    const v = origin.addScaledVector(dir, Math.min(2.25, Math.max(0, hit.distance - 0.25)));
    this.bus.emit('item:spawn_drop', {
      itemId: id,
      count: 1,
      dimension: this.world.dimension,
      x: v.x,
      y: v.y,
      z: v.z
    });
  }
  get progress() {
    return this.farm.miningProgress;
  }
  cancelAttack() {
    this.farm.cancelMining();
  }
  private attack(dt: number, aim: ReturnType<GameApp['aim']>, tap: boolean) {
    const { origin, dir, mob, cameraRay, hit: h } = aim;
    // An incoming fireball outranks the block or mob under the crosshair.
    if (this.mobs.combat.deflectFireball(origin, dir)) {
      this.heldAction = { item: this.held, mode: 'combat' };
      this.cancelAttack();
      this.attackDelay = 0.26;
      this.model.swing();
      return;
    }
    const sword = this.content.items.get(this.held ?? '')?.toolKind === 'sword';
    // A single press cannot dig through a defeated mob or hit livestock after breaking a block.
    if (tap || this.heldAction?.item !== this.held) this.heldAction = undefined;
    if (this.heldAction?.mode === 'combat' && !mob && h.hit) return;
    if (this.heldAction?.mode === 'mine' && (mob || !h.hit)) {
      this.cancelAttack();
      return;
    }
    if (!this.heldAction) {
      if (sword && mob) this.heldAction = { item: this.held, mode: 'combat' };
      if (!sword && !mob && h.hit) this.heldAction = { item: this.held, mode: 'mine' };
    }
    if (mob || !h.hit) {
      this.cancelAttack();
      if (this.attackDelay > 0) return;
      this.attackDelay = 0.26;
      this.model.swing();
      this.mobs.combat.performMeleeAttack(origin, dir, this.held, { primaryTarget: mob, cameraRay });
      if (sword) {
        for (let i = 1; i <= 3; i++)
          this.mobs.particles.spawnBlockDebris(origin.clone().addScaledVector(dir, i), '#bcfcff', 3);
      }
    } else {
      const block = this.content.blocks.get(h.blockId);
      if (tap || this.attackDelay <= 0) {
        this.model.swing();
        this.attackDelay = 0.22;
        const point = origin.clone().addScaledVector(dir, Math.max(0, h.distance - 0.04));
        this.mobs.particles.spawnBlockDebris(point, block.mapColor, 4);
        this.bus.emit('sound:play', { kind: materialSound(block.material), pitch: 1.45 });
      } else if (this.player.gameMode === 'creative') return;
      if (block.indestructible) {
        this.cancelAttack();
        if (this.unbreakableDelay <= 0) {
          this.toast(block.name + '은 부술 수 없다.');
          this.unbreakableDelay = 1.5;
        }
        return;
      }
      this.farm.updateMining(dt, this.world, this.player, this.inv, h.x, h.y, h.z, { tap });
    }
  }
  private checkRings(prev: Vec3) {
    const p = this.player;
    if (!p.isGliding) {
      p.rocketFlight = false;
      return;
    }
    this.flight += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    if (this.flight >= 20) {
      this.profile.recordFlight(this.flight);
      this.flight = 0;
    }
    for (const m of this.world.getMarkers('sky_ring')) {
      const t = (m.z + 0.5 - prev.z) / (p.z - prev.z);
      if (!(t > 0 && t <= 1)) continue;
      if (
        Math.hypot(prev.x + t * (p.x - prev.x) - m.x - 0.5, prev.y + t * (p.y - prev.y) - m.y) <
        Number(m.data?.radius ?? 3.5)
      ) {
        this.bus.emit('ring:passed', { rocket: !!p.rocketFlight });
        if (this.rings.has(m.id)) continue;
        this.rings.add(m.id);
        this.profile.recordFlight(0, 1);
        p.xp += 10;
        this.toast('황금 링 ' + this.rings.size + '개 통과 · 경험치 +10');
        this.bus.emit('sound:play', { kind: 'level_up' });
      }
    }
  }
  tick(delta: number, input: PlayerInput = {}, attack = false, attackTap = false) {
    const dt = Math.max(0, Math.min(0.05, delta)),
      p = this.player;
    const prev = { x: p.x, y: p.y, z: p.z };
    if (this.regenTimer > 0 && p.hp > 0) {
      const before = this.regenTimer;
      p.regenTimer = Math.max(0, before - dt);
      if (p.regenTimer < 1e-8) p.regenTimer = 0;
      if (Math.ceil(p.regenTimer - 1e-8) < Math.ceil(before - 1e-8)) p.hp = Math.min(p.maxHp, p.hp + 1);
    }
    this.controller.update(dt, input);
    this.checkRings(prev);
    const meters = Math.hypot(p.x - prev.x, p.z - prev.z);
    if (p.onGround && meters < 1) {
      this.steps += meters;
      if (this.steps > 2) {
        this.steps = 0;
        const mat = this.content.blocks.get(this.world.getBlock(p.x, p.y - 0.1, p.z)).material;
        this.bus.emit('sound:play', { kind: materialSound(mat) });
      }
    }
    if (p.gameMode === 'survival' && p.difficulty !== 'peaceful') {
      this.hunger += dt * (input.sprint ? 2 : 1);
      if (this.hunger > 60) {
        p.hunger = Math.max(0, p.hunger - 1);
        this.hunger = 0;
      }
    }
    this.attackDelay -= dt;
    this.unbreakableDelay -= Math.max(0, delta);
    if (attack && !this.lastAttack && p.gameMode === 'creative') this.attackDelay = 0;
    this.lastAttack = attack;
    if (!attack) this.heldAction = undefined;
    if (p.hp <= 0) this.died = true;
    this.farm.time.update(dt, this.world, p);
    this.farm.update(dt, this.world);
    this.farm.smelting.update(dt);
    this.farm.redstone.updatePressurePlates(this.world, this.content.blocks, [
      p,
      ...this.mobs.listInDimension(p.dimension).filter((m) => m.mesh?.visible)
    ]);
    this.syncMobs(dt);
    if (this.died) {
      this.respawn();
      return;
    }
    const req = this.nextTravel;
    if (req) {
      this.nextTravel = undefined;
      this.travel(req.targetDimension, req.targetBiomeId, req.targetPos);
      return;
    }
    this.enterBiome();
    this.weather.update(dt, this.biome);
    let aim = this.aim();
    if (attack || attackTap) {
      this.attack(dt, aim, attackTap);
      const h = aim.hit;
      // Retarget the outline in the same frame as a break or a kill.
      if ((aim.mob && !aim.mob.alive) || (h.hit && this.world.getBlock(h.x, h.y, h.z) !== h.blockId))
        aim = this.aim();
    } else if (aim.mob || !aim.hit.hit) this.cancelAttack();
    else this.farm.decayMining(Math.max(0, delta), this.world, aim.hit.x, aim.hit.y, aim.hit.z);
    this.view?.setTarget(aim.mob ? null : aim.hit, this.progress);
    p.level = Math.floor(p.xp / 100);
    return aim;
  }
  render(dt: number, tickAim?: ReturnType<GameApp['aim']>) {
    if (!this.view) return tickAim;
    const view = this.view,
      p = this.player;
    this.stream();
    this.model.update(dt, p, this.held);
    this.model.fpRoot.scale.setScalar(Math.min(1, 0.45 + 0.55 * view.camera.aspect));
    let focus: CameraFocus | undefined;
    if (!this.preview && p.cameraMode === 'third_back') {
      // Never steer the camera using a target found only by its previous frame or by sword assist.
      const { origin, dir, hit, eyeDistance, limit } = tickAim ?? this.aim(true);
      const eyeHit = eyeDistance !== undefined;
      // Aim at interactable plants without lifting the arm as we walk through them.
      // An 8 m virtual focus can be behind a wall beyond mining reach.
      // Clip only that fallback ray, without extending interaction distance.
      const reach =
        eyeHit || hit.hit
          ? limit
          : raycastVoxel(this.world, this.content.blocks, origin, dir, 8, { solidOnly: true }).distance;
      focus = {
        point: origin.addScaledVector(dir, reach),
        virtual: !eyeHit && !hit.hit,
        raiseForCloseTarget: eyeHit || (hit.hit && blocksCamera(this.content.blocks, hit.blockId))
      };
    }
    if (this.lastView !== p.cameraMode) {
      this.cameraInsideHead = false;
      this.lastView = p.cameraMode;
    }
    this.controller.updateCamera(view.camera, dt, focus);
    if (this.preview) {
      this.model.root.visible = false;
      const angle = 0.65 + Math.sin(performance.now() * 0.00014) * 0.37;
      view.camera.position.set(7 + Math.sin(angle) * 26, 69, 7 - Math.cos(angle) * 26);
      view.camera.lookAt(view.camera.aspect > 1 ? 17 : 7, 64, 9);
      view.setTarget(null);
    } else if (p.cameraMode !== 'first_person') {
      const distance = view.camera.position.distanceTo(this.controller.getEyePosition());
      if (distance < 0.52) this.cameraInsideHead = true;
      else if (distance > 0.68) this.cameraInsideHead = false;
      this.model.root.visible = !this.cameraInsideHead;
    } else if (view.camera.aspect < 1) {
      this.model.fpRoot.position.x *= view.camera.aspect * 0.75;
      this.model.fpRoot.rotation.z += 0.48;
    }
    view.update(dt, this.biome, this.farm.time.dayClock, p, {
      weather: this.effectiveWeather,
      submerged: p.submerged,
      nightVision: (p.nightVisionTimer ?? 0) > 0
    });
    const fog = view.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.near = Math.min(fog.near, this.distance * 8);
      fog.far = Math.min(fog.far, this.distance * 16 + 9);
    }
    // The shoulder may move on the very frame a target dies or splits.
    // Use the new crosshair for the outline and HUD, never to steer the camera.
    const aim = this.preview ? undefined : p.cameraMode === 'first_person' ? tickAim : this.aim();
    if (aim && (!tickAim || !!aim.mob !== !!tickAim.mob))
      view.setTarget(aim.mob ? null : aim.hit, this.progress);
    view.render();
    return aim;
  }
  dispose() {
    this.offChorus();
    this.quests.dispose();
    this.achievements.dispose();
    this.profile.dispose();
    this.controller.dispose();
    this.model.dispose();
    this.mobs.dispose();
    this.world.dispose();
  }
}
