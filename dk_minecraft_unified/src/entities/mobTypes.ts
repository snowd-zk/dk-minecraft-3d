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
import type { DroppedItem } from './droppedItem';
import type { ParticleSystem } from '../engine/particleSystem';

export type MobData = Record<string, unknown>;
export type ConsumeItem = (itemId: ItemId, count: number) => boolean | void;
export type DamageSource = 'player' | 'arrow' | 'lava' | 'fire' | 'fall' | 'water' | 'environment';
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
  isHostile(type: MobTypeId): boolean;
  shoot(
    kind: 'arrow' | 'breath' | 'snowball' | 'fireball',
    origin: Vec3,
    target: Vec3,
    damage: number,
    source: string
  ): void;
  findGold(pos: Vec3): DroppedItem | undefined;
  takeGold(drop: DroppedItem): boolean;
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
  isBurning?: boolean;
  isBaby: boolean;
  alive: boolean;
  mesh: THREE.Group | null;
  update(ctx: MobUpdateContext): void;
  onHit(ctx: MobHitContext): void;
  onInteract?(ctx: MobInteractionContext): boolean;
  knockback?(direction: Vec3): void;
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
