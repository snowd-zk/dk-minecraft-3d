import type * as THREE from 'three';
import {
  CORE_BLOCKS as B,
  DIFFICULTY_RANK,
  type DimensionId,
  type EventBus,
  type PlayerState,
  type Vec3,
  type WorldAccess
} from '../core/contracts';
import { createEventBus } from '../core/eventBus';
import { ItemRegistry, type BlockRegistry } from '../core/registries';
import { ParticleSystem } from '../engine/particleSystem';
import { canSpawnNightMonster, isExposedToSky, isNightMonster } from '../world/nightSpawning';
import type { SpawnAdapter } from '../world/chunkManager';
import { CombatSystem } from './combatSystem';
import { DroppedItemManager, type Pickup } from './droppedItem';
import { MobRegistry, registerDefaultMobs } from './mobRegistry';
import type { DamageSource, MobData, MobEntity, MobUpdateContext } from './mobTypes';
import { EnderDragonEntity } from './mobs/enderDragon';
import { Piglin, triggerPiglinPackAggro } from './mobs/piglin';
import { above, distance, safeLanding, visible } from './shared';

const encounters: Record<string, readonly [string, number, number, MobData?][]> = {
  ocean_monument: [
    ['guardian', 0, 1],
    ['guardian', 3, 1]
  ],
  shipwreck: [
    ['tropical_fish', 1, 1],
    ['squid', -2, 1]
  ],
  igloo: [
    ['snow_golem', 0, 0],
    ['polar_bear', 3, 0],
    ['polar_bear', 4, 0, { isBaby: true }]
  ],
  pyramid: [['skeleton', 0, 0]],
  cherry_shrine: [
    ['bee', -1, 2],
    ['bee', 1, 2]
  ],
  soul_fossil: [['ghast', 0, 5]]
};
const aquatic = new Set(['guardian', 'tropical_fish', 'squid']);
export interface MobManagerOptions {
  registry?: MobRegistry;
  eventBus?: EventBus;
  items?: ItemRegistry;
  scene?: THREE.Object3D;
  particles?: ParticleSystem;
  getHeldItemId?: () => string | null;
  /** Return false when inventory is full. Without a callback, drops stay in the world. */
  onPickup?: Pickup;
  dragonDefeated?: boolean;
  starSeedsCollected?: Iterable<string>;
}

export class MobManager {
  readonly registry: MobRegistry;
  readonly eventBus: EventBus;
  readonly items: ItemRegistry;
  readonly particles: ParticleSystem;
  readonly drops: DroppedItemManager;
  /** The manager owns combat and advances projectiles in update(). */
  readonly combat: CombatSystem;
  readonly starSeedsCollected: Set<string>;
  dragonDefeated: boolean;
  heldItemId: string | null = null;
  private mobs = new Set<MobEntity>();
  private handled = new Set<string>();
  private crystals = new Map<string, Vec3>();
  private fountainY?: number;
  private ctx?: MobUpdateContext;
  private activeDimension?: DimensionId;
  private time = 0;
  private nextNightSpawn = 0;
  private lastNight?: boolean;
  private submerged = false;
  private adapter?: SpawnAdapter;
  private hadBossBar = false;
  private lastHurtCooldown?: number;
  private pendingGround = new Set<MobEntity>();
  private subscriptions: (() => void)[] = [];
  constructor(private options: MobManagerOptions = {}) {
    this.registry = options.registry ?? registerDefaultMobs(new MobRegistry());
    this.eventBus = options.eventBus ?? createEventBus();
    this.items = options.items ?? new ItemRegistry();
    for (const [id, name] of [
      ['raw_mutton', '생 양고기'],
      ['raw_beef', '생 소고기'],
      ['raw_chicken', '생 닭고기']
    ]) {
      if (!this.items.get(id))
        this.items.registerCustomItem({
          id,
          name,
          category: 'food',
          foodRestore: 2,
          maxStack: 64,
          iconColor: '#e18b89'
        });
    }
    this.particles = options.particles ?? new ParticleSystem(options.scene);
    this.starSeedsCollected = new Set(options.starSeedsCollected);
    this.dragonDefeated = options.dragonDefeated ?? false;
    this.drops = new DroppedItemManager(this.eventBus, options.scene, this.items);
    this.combat = new CombatSystem(() => this.context(), options.scene);
    this.subscriptions.push(
      this.eventBus.on('block:broken', (p) => {
        const ctx = this.ctx;
        if (
          !ctx ||
          !p.byPlayer ||
          ctx.world.dimension !== p.dimension ||
          ctx.player.dimension !== p.dimension ||
          !ctx.blocks.get(p.blockId).piglinGuardedGold
        )
          return;
        const witnesses = this.getMobsInRadius(p, 18, p.dimension).filter((m) => m instanceof Piglin);
        if (witnesses.length) triggerPiglinPackAggro(ctx, p, 'gold_mine');
      }),
      this.eventBus.on('mob:killed', ({ dimension, byPlayer }) => {
        const player = this.ctx?.player;
        // GameApp already awards 3 XP per kill. Apply only the hard-mode bonus.
        if (player?.difficulty === 'hard' && byPlayer && player.dimension === dimension) {
          player.xp += 1.5;
          player.level = Math.floor(player.xp / 100);
        }
      }),
      this.eventBus.on('player:slept', () => {
        const ctx = this.ctx;
        if (!ctx || ctx.world.dimension !== 'overworld') return;
        for (const m of this.listInDimension('overworld'))
          if (isNightMonster(m.type) && isExposedToSky(ctx.world, ctx.blocks, m)) this.remove(m);
        this.combat.clearArrowsFrom('skeleton');
        this.nextNightSpawn = this.time + 8;
        this.lastNight = false;
      }),
      this.eventBus.on('dragon:defeated', () => {
        this.dragonDefeated = true;
        this.hadBossBar = false;
        this.combat.clearProjectiles();
      }),
      this.eventBus.on('dimension:changed', (e) => this.switchDimension(e.to))
    );
  }
  private switchDimension(dim: DimensionId) {
    if (this.activeDimension === dim) return;
    if (this.activeDimension === 'end') this.hideBossBar();
    this.activeDimension = dim;
    this.submerged = false;
    this.lastNight = undefined;
    this.combat.clearProjectiles();
    this.ctx = undefined;
    this.lastHurtCooldown = undefined;
    for (const m of this.mobs) if (m.mesh) m.mesh.visible = m.alive && m.dimension === dim;
  }
  private hideBossBar() {
    this.eventBus.emit('bossbar:update', {
      visible: false,
      title: '엔더드래곤',
      hp: 0,
      maxHp: 200,
      color: '#bc54ee'
    });
    this.hadBossBar = false;
  }
  context() {
    if (!this.ctx) throw new Error('Call MobManager.update before combat');
    return this.ctx;
  }
  spawnMob(type: string, p: Vec3, dim: DimensionId, data?: MobData): MobEntity {
    const m = this.registry.create(type, p, dim, data);
    this.mobs.add(m);
    if (m.mesh) {
      m.mesh.visible = this.activeDimension === undefined || dim === this.activeDimension;
      this.options.scene?.add(m.mesh);
    }
    if (m instanceof EnderDragonEntity) this.fountainY = m.fountainY;
    if (type === 'end_crystal' && dim === 'end') {
      const location = above(p, 0);
      this.crystals.set([p.x, p.y, p.z].join(), location);
    }
    return m;
  }
  listInDimension(dim: DimensionId) {
    return [...this.mobs].filter((m) => m.alive && m.dimension === dim);
  }
  getMobsInRadius(pos: Vec3, radius: number, dim: DimensionId = this.context().world.dimension) {
    return this.listInDimension(dim).filter((m) => distance(m, pos) <= radius);
  }
  damageMob(m: MobEntity, damage: number, source: DamageSource = 'player') {
    const ctx = this.context();
    if (m.dimension === ctx.world.dimension && this.mobs.has(m) && m.alive)
      m.onHit({ ...ctx, damage, source });
  }
  createSpawnAdapter(
    getTimeOfDay: SpawnAdapter['timeOfDay'],
    getDifficulty: SpawnAdapter['difficulty']
  ): SpawnAdapter {
    const countNearby: SpawnAdapter['countNearby'] = (type, p, dim) =>
      this.getMobsInRadius(p, 32, dim).filter((m) => m.type === type).length;
    this.adapter = {
      timeOfDay: getTimeOfDay,
      difficulty: getDifficulty,
      countNearby,
      spawnPack: (rule, count, pos, dim) => {
        const def = this.registry.get(rule.mobType);
        const difficulty = getDifficulty();
        if (
          !def ||
          (!def.spawnInPeaceful && difficulty === 'peaceful') ||
          DIFFICULTY_RANK[difficulty] < DIFFICULTY_RANK[rule.minDifficulty ?? 'peaceful']
        )
          return;
        const max = Math.min(count, rule.maxPack, rule.maxPerArea - countNearby(def.type, pos, dim));
        for (let i = 0; i < max; i++) {
          const m = this.spawnMob(
            def.type,
            { x: pos.x + (i % 2), y: pos.y, z: pos.z + Math.floor(i / 2) },
            dim
          );
          if (i && !aquatic.has(m.type) && m.type !== 'bee' && m.type !== 'ghast') this.pendingGround.add(m);
        }
      }
    };
    return this.adapter;
  }
  private remove(m: MobEntity) {
    this.pendingGround.delete(m);
    m.dispose();
    this.mobs.delete(m);
  }
  private spawnAtNight(ctx: MobUpdateContext) {
    const { world, player, blocks, difficulty, isNight } = ctx;
    const adapter = this.adapter;
    if (!adapter || world.dimension !== 'overworld' || difficulty === 'peaceful') return;
    if (this.lastNight === isNight && this.time < this.nextNightSpawn) return;
    this.lastNight = isNight;
    this.nextNightSpawn = this.time + (isNight && difficulty === 'hard' ? 5.5 : 7 + Math.random() * 2);
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < 12; i++) {
      const a = start + (i * Math.PI) / 6;
      const radius = 15 + Math.random() * (isNight ? 16 : 6);
      const x = Math.floor(player.x + Math.sin(a) * radius);
      const z = Math.floor(player.z + Math.cos(a) * radius);
      // Sample cave floors at player height as well as the highest surface.
      const levels = isNight ? [world.getSurfaceY(x, z) + 1] : [];
      for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4]) levels.push(Math.floor(player.y) + offset);
      for (const y of levels) {
        const p = { x: x + 0.5, y, z: z + 0.5 };
        if (
          Math.abs(y - player.y) > 8 ||
          distance(p, player) > (isNight ? 32 : 22) ||
          !canSpawnNightMonster(world, blocks, p, isNight)
        )
          continue;
        const rules = world
          .getBiomeAt(x, z)
          .spawns.filter(
            (r) =>
              isNightMonster(r.mobType) &&
              r.weight > 0 &&
              r.timeOfDay !== 'day' &&
              (!r.surfaceOnly || y === world.getSurfaceY(x, z) + 1) &&
              DIFFICULTY_RANK[difficulty] >= DIFFICULTY_RANK[r.minDifficulty ?? 'peaceful'] &&
              adapter.countNearby(r.mobType, player, world.dimension) + r.minPack <= r.maxPerArea &&
              adapter.countNearby(r.mobType, p, world.dimension) + r.minPack <= r.maxPerArea
          );
        let roll = Math.random() * rules.reduce((sum, r) => sum + r.weight, 0);
        const rule = rules.find((r) => (roll -= r.weight) < 0);
        if (!rule) continue;
        for (let j = 0; j < rule.minPack; j++) {
          const spot = { ...p, x: p.x + (j % 2), z: p.z + Math.floor(j / 2) };
          const d = distance(spot, player);
          if (d >= 14 && d <= (isNight ? 32 : 22) && canSpawnNightMonster(world, blocks, spot, isNight))
            adapter.spawnPack(rule, 1, spot, world.dimension);
        }
        return;
      }
    }
  }
  private markers(ctx: MobUpdateContext) {
    const { world, blocks, isNight, difficulty } = ctx;
    const markers = world.getMarkers();
    for (const m of markers) {
      if (m.dimension !== world.dimension) continue;
      const key = m.dimension + '/' + m.id;
      if (this.handled.has(key)) continue;
      const pos = { x: Math.floor(m.x) + 0.5, y: m.y, z: Math.floor(m.z) + 0.5 };
      if (Object.hasOwn(encounters, m.type)) {
        let handled = false;
        for (const [type, dx, dy, data] of encounters[m.type]) {
          // Prefer the biome's authored pack over a fallback at the landmark.
          if (
            markers.some(
              (pack) =>
                pack.dimension === m.dimension &&
                pack.type === 'mob_pack' &&
                pack.data?.mobType === type &&
                distance(pack, m) <= 28
            )
          ) {
            handled = true;
            continue;
          }
          const def = this.registry.get(type);
          if (!def || (difficulty === 'peaceful' && !def.spawnInPeaceful)) continue;
          let spot = { ...pos, x: pos.x + dx, y: pos.y + dy };
          if (aquatic.has(type)) {
            for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7, 8]) {
              const y = Math.floor(spot.y) + offset;
              if (world.getBlock(Math.floor(spot.x), y, Math.floor(spot.z)) === B.WATER) {
                spot.y = y;
                break;
              }
            }
          } else if (type !== 'ghast' && type !== 'bee') spot = safeLanding(ctx, spot) ?? spot;
          this.spawnMob(type, spot, m.dimension, data);
          handled = true;
        }
        if (!handled) continue;
      } else if (m.type === 'villager_spawn') this.spawnMob('villager', pos, m.dimension, m.data);
      else if (m.type === 'star_seed') {
        if (this.starSeedsCollected.has(m.id)) continue;
        if (!this.drops.listInDimension(m.dimension).some((d) => d.markerId === m.id))
          this.drops.spawn('star_seed', 1, pos, m.dimension, { x: 0, y: 0, z: 0 }).markerId = m.id;
        continue;
      } else if (m.type === 'mob_pack' && typeof m.data?.mobType === 'string') {
        const type = m.data.mobType,
          def = this.registry.get(type);
        if (!def || (!def.spawnInPeaceful && difficulty === 'peaceful')) continue;
        const count = typeof m.data.count === 'number' ? m.data.count : 1;
        let spawned = false;
        for (let i = 0; i < count; i++) {
          const p = { ...pos, x: pos.x + i };
          if (isNightMonster(type) && !canSpawnNightMonster(world, blocks, p, isNight)) continue;
          this.spawnMob(type, p, m.dimension, m.data);
          spawned = true;
        }
        if (!spawned) continue;
      } else if (m.dimension === 'end' && m.type === 'end_crystal') {
        this.crystals.set([pos.x, pos.y, pos.z].join(), pos);
        if (!this.dragonDefeated) this.spawnMob('end_crystal', pos, 'end');
      } else if (m.dimension === 'end' && m.type === 'dragon_fountain') {
        this.fountainY = m.y;
        if (!this.dragonDefeated && !this.listInDimension('end').some((e) => e.type === 'ender_dragon'))
          this.summon(m.y);
      }
      this.handled.add(key);
    }
  }
  private summon(y: number) {
    return this.spawnMob('ender_dragon', { x: 21, y: y + 16, z: 0 }, 'end', { fountainY: y });
  }
  resummonDragon() {
    const { world } = this.context();
    if (world.dimension !== 'end' || this.fountainY === undefined || !this.dragonDefeated) return null;
    const dragon = EnderDragonEntity.resummonDragon(this.context(), this.fountainY, this.crystals.values());
    if (dragon) {
      this.combat.clearProjectiles();
      this.dragonDefeated = false;
    }
    return dragon;
  }
  private damagePlayer(p: PlayerState, amount: number, source: string) {
    if (p.gameMode === 'creative' || p.difficulty === 'peaceful' || p.hurtCooldown > 0 || p.hp <= 0) return;
    if ((p.fireResistanceTimer ?? 0) > 0 && (source === 'ghast' || source === 'fireball')) return;
    let armor = 0;
    for (const id of Object.values(p.equipment))
      if (typeof id === 'string') armor += this.items.get(id)?.armorDefense ?? 0;
    const damage =
      amount *
      ((p.regenTimer ?? 0) > 0 ? 0.5 : 1) *
      (1 - Math.min(20, armor) * 0.04) *
      { easy: 0.65, normal: 1, hard: 1.45 }[p.difficulty];
    p.hp = Math.max(0, p.hp - damage);
    p.hurtCooldown = 0.6;
    this.eventBus.emit('player:damaged', { amount: damage, source });
    this.eventBus.emit('sound:play', { kind: 'hurt' });
  }
  private respawn(p: PlayerState) {
    const target = p.spawnPoint;
    Object.assign(p, {
      hp: p.maxHp,
      hunger: p.maxHunger,
      hurtCooldown: 2,
      vx: 0,
      vy: 0,
      vz: 0,
      isGliding: false,
      isFlying: false,
      inLava: false,
      inWater: false
    });
    if (target.dimension === p.dimension) Object.assign(p, above(target, 0));
    else
      this.eventBus.emit('dimension:request_travel', {
        targetDimension: target.dimension,
        targetPos: above(target, 0)
      });
  }
  update(dt: number, world: WorldAccess, blocks: BlockRegistry, player: PlayerState, isNight: boolean) {
    if (world.dimension !== player.dimension || dt < 0 || !Number.isFinite(dt)) return;
    const dim = world.dimension;
    this.switchDimension(dim);
    // PlayerController normally decrements this counter before update.
    // In a headless loop without a controller, advance it only if unchanged.
    if (player.hurtCooldown === this.lastHurtCooldown && player.hurtCooldown > 0)
      player.hurtCooldown = Math.max(0, player.hurtCooldown - dt);
    this.time += dt;
    const ctx: MobUpdateContext = {
      dt,
      world,
      blocks,
      player,
      isNight,
      difficulty: player.difficulty,
      time: this.time,
      heldItemId: this.options.getHeldItemId ? this.options.getHeldItemId() : this.heldItemId,
      eventBus: this.eventBus,
      items: this.items,
      particles: this.particles,
      spawnMob: (type, p, d, data) => this.spawnMob(type, p, d, data),
      spawnDrop: (item, count, p, d, vel) => {
        const drop = this.drops.spawn(item, count, p, d, vel);
        drop.barterable = false;
        if (item === 'wool_white') drop.fromSheep = true;
      },
      getMobsInRadius: (p, r) =>
        this.getMobsInRadius(p, r, dim).filter(
          (m) => player.difficulty !== 'peaceful' || this.registry.get(m.type)?.spawnInPeaceful
        ),
      damagePlayer: (amount, source) => this.damagePlayer(player, amount, source),
      isHostile: (type) => this.registry.get(type)?.hostile ?? false,
      shoot: (...args) => this.combat.shoot(...args),
      findGold: (p) => this.drops.findGold(p, dim, (drop) => visible(ctx, above(p, 1.5), above(drop, 0.1))),
      takeGold: (drop) => this.drops.takeGold(drop)
    };
    this.ctx = ctx;
    if (player.submerged && !this.submerged) this.eventBus.emit('codex:unlocked', { key: 'underwater_dive' });
    this.submerged = !!player.submerged;
    this.markers(ctx);
    this.spawnAtNight(ctx);
    const onIsland = dim === 'end' && Math.hypot(player.x, player.z) <= 100;
    if (!onIsland && this.hadBossBar) this.hideBossBar();
    for (const m of [...this.mobs]) {
      if (
        !m.alive ||
        (!isNight &&
          dim === 'overworld' &&
          m.dimension === dim &&
          isNightMonster(m.type) &&
          distance(m, player) > 22)
      ) {
        this.remove(m);
        continue;
      }
      if (m.dimension !== dim) continue;
      const enabled = player.difficulty !== 'peaceful' || this.registry.get(m.type)?.spawnInPeaceful;
      const boss = m.type === 'ender_dragon' || m.type === 'end_crystal';
      const nearby = boss ? onIsland : distance(m, player) <= 64;
      if (nearby && m.type === 'ender_dragon') this.hadBossBar = true;
      if (m.mesh) m.mesh.visible = !!enabled && nearby;
      if (enabled && nearby) {
        if (this.pendingGround.delete(m)) {
          const landing = safeLanding(ctx, m, Math.ceil(m.height));
          if (landing) Object.assign(m, landing);
        }
        m.update(ctx);
      }
    }
    this.combat.update(dt);
    this.drops.update(dt, world, blocks, player, (id, n, markerId) => {
      if (!this.options.onPickup || this.options.onPickup(id, n) === false) return false;
      if (markerId) this.starSeedsCollected.add(markerId);
      return true;
    });
    if (!this.options.particles) this.particles.update(dt, player);
    this.lastHurtCooldown = player.hurtCooldown;
    if (player.hp <= 0) {
      this.respawn(player);
      this.lastHurtCooldown = player.hurtCooldown;
    }
  }
  dispose() {
    this.subscriptions.forEach((off) => off());
    this.subscriptions = [];
    this.combat.dispose();
    this.drops.dispose();
    for (const m of this.mobs) m.dispose();
    this.mobs.clear();
    this.pendingGround.clear();
    this.handled.clear();
    this.crystals.clear();
    if (!this.options.particles) this.particles.dispose();
    this.ctx = undefined;
  }
}
