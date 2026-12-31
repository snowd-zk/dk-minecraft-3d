import * as THREE from 'three';
import type {
  DimensionId,
  DroppedItemSnapshot,
  EventBus,
  PlayerState,
  Vec3,
  WorldAccess
} from '../core/contracts';
import { ItemRegistry, type BlockRegistry } from '../core/registries';
import { above, box, distance, disposeObject } from './shared';

export interface DroppedItem extends DroppedItemSnapshot {
  dimension: DimensionId;
  mesh: THREE.Group;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  markerId?: string;
  barterable: boolean;
  fromSheep?: boolean;
}
export type Pickup = (itemId: string, count: number, markerId?: string) => boolean | void;
export class DroppedItemManager {
  private drops = new Set<DroppedItem>();
  private unsubscribe: () => void;
  constructor(
    private eventBus: EventBus,
    private scene?: THREE.Object3D,
    private items = new ItemRegistry()
  ) {
    this.unsubscribe = eventBus.on('item:spawn_drop', (p) => this.spawn(p.itemId, p.count, p, p.dimension));
  }
  spawn(itemId: string, count: number, pos: Vec3, dimension: DimensionId, vel?: Vec3): DroppedItem {
    if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Invalid drop count');
    const mesh = new THREE.Group();
    mesh.name = itemId;
    const color = new THREE.Color(this.items.get(itemId)?.iconColor ?? '#c9b9ff').getHex();
    box(mesh, color, 0.24, 0.24, 0.24);
    mesh.position.copy(pos);
    this.scene?.add(mesh);
    const drop = {
      id: mesh.uuid,
      itemId,
      count,
      dimension,
      mesh,
      ...above(pos, 0),
      age: 0,
      barterable: true,
      vx: vel?.x ?? Math.random() - 0.5,
      vy: vel?.y ?? 2,
      vz: vel?.z ?? Math.random() - 0.5
    };
    this.drops.add(drop);
    return drop;
  }
  findGold(pos: Vec3, dimension: DimensionId, canSee: (drop: Vec3) => boolean) {
    let nearest: DroppedItem | undefined;
    let range = 8;
    for (const d of this.drops) {
      if (d.dimension !== dimension || !d.barterable || d.itemId !== 'gold_ingot') continue;
      const dist = distance(d, pos);
      if (dist <= range && canSee(d)) {
        nearest = d;
        range = dist;
      }
    }
    return nearest;
  }
  takeGold(drop: DroppedItem) {
    if (!this.drops.has(drop) || !drop.barterable || drop.itemId !== 'gold_ingot') return false;
    if (--drop.count === 0) this.remove(drop);
    return true;
  }
  update(dt: number, world: WorldAccess, blocks: BlockRegistry, player: PlayerState, onPickup: Pickup) {
    const target = above(player, 0.65);
    for (const d of this.drops) {
      d.age += dt;
      if (d.age >= 300) {
        this.remove(d);
        continue;
      }
      d.mesh.visible = d.dimension === world.dimension;
      if (!d.mesh.visible) continue;
      const steps = Math.max(1, Math.ceil(dt * 60)),
        step = dt / steps;
      for (let i = 0; i < steps; i++) {
        const dist = distance(d, target);
        const vertical = Math.max(0, player.y - d.y, d.y - target.y);
        const attract =
          d.dimension === player.dimension && Math.hypot(d.x - player.x, vertical, d.z - player.z) <= 1.6;
        if (attract && dist <= 0.48) {
          if (
            (d.markerId ? onPickup(d.itemId, d.count, d.markerId) : onPickup(d.itemId, d.count)) !== false
          ) {
            this.remove(d);
            const pickup = { itemId: d.itemId, count: d.count };
            if (d.itemId === 'wool_white' || d.itemId === 'star_seed') {
              this.eventBus.emit('item:picked', {
                ...pickup,
                source: d.markerId ? 'marker' : d.fromSheep ? 'sheep' : 'drop'
              });
            } else this.eventBus.emit('item:picked', pickup);
            this.eventBus.emit('sound:play', { kind: 'pickup' });
          }
          break;
        }
        if (attract) {
          const a = Math.min(1, step * 14);
          d.vx += ((target.x - d.x) * 9 - d.vx) * a;
          d.vy += ((target.y - d.y) * 9 - d.vy) * a;
          d.vz += ((target.z - d.z) * 9 - d.vz) * a;
        } else d.vy = Math.max(-16, d.vy - 12 * step);
        const solid = (x: number, y: number, z: number) =>
          blocks.isSolid(world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
        if (!solid(d.x + d.vx * step, d.y, d.z)) d.x += d.vx * step;
        if (!solid(d.x, d.y, d.z + d.vz * step)) d.z += d.vz * step;
        if (d.vy > 0 && solid(d.x, d.y + d.vy * step + 0.13, d.z)) d.vy = 0;
        d.y += d.vy * step;
        if (d.vy <= 0 && solid(d.x, d.y - 0.13, d.z)) {
          d.y = Math.floor(d.y - 0.13) + 1.13;
          d.vy = d.vy < -0.8 ? -d.vy * 0.32 : 0;
          d.vx *= 0.6;
          d.vz *= 0.6;
        }
      }
      d.mesh.position.set(d.x, d.y + 0.035 * Math.sin(d.age * 4), d.z);
      d.mesh.rotation.set(0.22, d.age * 2, 0.12);
    }
  }
  listInDimension(dim: DimensionId) {
    return [...this.drops].filter((d) => d.dimension === dim);
  }
  private remove(d: DroppedItem) {
    this.drops.delete(d);
    disposeObject(d.mesh);
  }
  clearDimension(dim: DimensionId) {
    for (const d of this.listInDimension(dim)) this.remove(d);
  }
  dispose() {
    this.unsubscribe();
    for (const d of this.drops) this.remove(d);
  }
}
