import * as THREE from 'three';
import type {
  Difficulty,
  DimensionId,
  EventBus,
  ItemId,
  MobTypeId,
  PlayerState,
  Vec3,
  WorldAccess
} from '../core/contracts';
import type { BlockRegistry, ItemRegistry } from '../core/registries';
import type { ParticleSystem } from '../engine/particleSystem';

export type MobData = Record<string, unknown>;
export type ConsumeItem = (itemId: ItemId, count: number) => boolean | void;
export type DamageSource = 'player' | 'arrow' | 'lava' | 'fire' | 'environment';
export interface HitSphere extends Vec3 {
  radius: number;
}
export interface MobUpdateContext {
  dt: number;
  world: WorldAccess;
  blocks: BlockRegistry;
  items: ItemRegistry;
  player: PlayerState;
  eventBus: EventBus;
  particles: ParticleSystem;
  spawnMob(type: MobTypeId, pos: Vec3, dimension: DimensionId, data?: MobData): MobEntity;
  spawnDrop(itemId: ItemId, count: number, pos: Vec3, dimension: DimensionId, vel?: Vec3): void;
  getMobsInRadius(pos: Vec3, radius: number): MobEntity[];
  difficulty: Difficulty;
  isNight: boolean;
  time: number;
  heldItemId: ItemId | null;
  damagePlayer(amount: number, source: string): void;
  shoot(kind: 'arrow' | 'breath', origin: Vec3, target: Vec3, damage: number, source: string): void;
  takeGold(pos: Vec3): boolean;
}
export interface MobHitContext extends MobUpdateContext {
  damage: number;
  source: DamageSource;
}
export interface MobInteractionContext extends MobUpdateContext {
  consumeItem: ConsumeItem;
}
export interface MobEntity extends Vec3 {
  id: string;
  type: MobTypeId;
  dimension: DimensionId;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  hurtFlashTimer: number;
  aiState: string;
  isBaby: boolean;
  alive: boolean;
  mesh: THREE.Group | null;
  update(ctx: MobUpdateContext): void;
  onHit(ctx: MobHitContext): void;
  onInteract?(ctx: MobInteractionContext): boolean;
  hitSpheres?(): HitSphere[];
  dispose(): void;
}
export type MobFactory = (pos: Vec3, dimension: DimensionId, data?: MobData) => MobEntity;
export interface MobDefinition {
  type: MobTypeId;
  name: string;
  hostile: boolean;
  spawnInPeaceful: boolean;
  create: MobFactory;
}
