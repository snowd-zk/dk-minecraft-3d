import * as THREE from 'three';
import { CHUNK_HEIGHT, CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../core/contracts';
import { raycastVoxel } from '../engine/raycaster';
import type { MobEntity, MobHitContext, MobUpdateContext } from './mobTypes';

export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const above = (p: Vec3, h: number) => ({ x: p.x, y: p.y + h, z: p.z });
export const vector = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
export function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function box(
  parent: THREE.Object3D,
  color: number,
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  emissive = 0
) {
  const obj = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color, emissive })
  );
  obj.position.set(x, y, z);
  obj.castShadow = true;
  parent.add(obj);
  return obj;
}
export function disposeObject(root: THREE.Object3D) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) mat.dispose();
    }
  });
  root.clear();
}
export function eyes(
  head: THREE.Object3D,
  separation: number,
  y: number,
  z: number,
  color = 0x241c23,
  glow = false
) {
  for (const sign of [-1, 1])
    box(head, color, 0.085, 0.075, 0.035, sign * separation, y, z, glow ? color : 0);
}
export function angerSign(parent: THREE.Object3D, h: number) {
  const g = joint(parent, 0, h + 0.24, 0);
  box(g, 0xff5533, 0.09, 0.28, 0.09, 0, 0.2, 0, 0xff2605);
  box(g, 0xff5533, 0.09, 0.09, 0.09, 0, -0.045, 0, 0xff2605);
  g.visible = false;
  return g;
}
export function visible(ctx: MobUpdateContext, a: Vec3, b: Vec3) {
  return !raycastVoxel(ctx.world, ctx.blocks, a, vector(b).sub(a), distance(a, b), { solidOnly: true }).hit;
}
// Search around the impact height. A surface query alone would land on cave roofs.
export function safeLanding(ctx: MobUpdateContext, p: Vec3, height = 2, radius = 2, depth = 5): Vec3 | null {
  const { world, blocks } = ctx;
  const offsets = [0, 1, -1, 2, ...Array.from({ length: depth - 1 }, (_, i) => -2 - i)];
  for (let ring = 0; ring <= radius; ring++)
    for (let dx = -ring; dx <= ring; dx++)
      for (let dz = -ring; dz <= ring; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const x = Math.floor(p.x) + dx,
          z = Math.floor(p.z) + dz;
        for (const offset of offsets) {
          const feet = Math.floor(p.y) + offset;
          if (feet < 1 || feet + height > CHUNK_HEIGHT) continue;
          const floor = blocks.get(world.getBlock(x, feet - 1, z));
          if (!floor.solid || floor.contactDamage || floor.liquid || floor.shape !== 'cube') continue;
          let free = true;
          for (let j = 0; j < height; j++) {
            const block = blocks.get(world.getBlock(x, feet + j, z));
            if (block.solid || block.liquid || block.contactDamage || block.shape === 'portal') {
              free = false;
              break;
            }
          }
          if (free) return { x: x + 0.5, y: feet, z: z + 0.5 };
        }
      }
  return null;
}

export abstract class BaseMob implements MobEntity {
  readonly mesh = new THREE.Group();
  readonly id = this.mesh.uuid;
  x: number;
  y: number;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  hp: number;
  alive = true;
  isBaby = false;
  aiState = 'idle';
  hurtFlashTimer = 0;
  protected cooldown = 0;
  protected grounded = false;
  protected legs: THREE.Group[] = [];
  protected stride = 0;
  protected floating = false;
  protected terminalSpeed = 18;
  private knockbackTimer = 0;
  private turnIn = 0;
  private flash = new Map<THREE.MeshLambertMaterial, number>();
  readonly home: Vec3;

  constructor(
    readonly type: string,
    p: Vec3,
    readonly dimension: DimensionId,
    readonly maxHp: number,
    public radius: number,
    public height: number
  ) {
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.home = above(p, 0);
    this.hp = maxHp;
    this.mesh.name = type;
    this.sync();
  }
  protected sync() {
    this.mesh.position.copy(this);
    this.mesh.rotation.y = this.yaw;
  }
  protected abstract think(ctx: MobUpdateContext): void;
  protected died(_ctx: MobHitContext) {}
  protected struck(_ctx: MobHitContext) {}
  protected immune(_ctx: MobHitContext) {
    return false;
  }
  onHit(ctx: MobHitContext) {
    if (!this.alive || !(ctx.damage > 0) || this.immune(ctx)) return;
    this.hp = Math.max(0, this.hp - ctx.damage);
    this.hurtFlashTimer = 0.24;
    this.mesh.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshLambertMaterial) {
        if (!this.flash.has(o.material)) this.flash.set(o.material, o.material.emissive.getHex());
        o.material.emissive.setHex(0xcb2922);
      }
    });
    this.struck(ctx);
    this.alive = this.hp > 0;
    if (this.alive && !this.floating && (ctx.source === 'player' || ctx.source === 'arrow')) {
      const dx = this.x - ctx.player.x,
        dz = this.z - ctx.player.z,
        len = Math.hypot(dx, dz);
      this.vx = 6 * (len ? dx / len : -Math.sin(ctx.player.yaw));
      this.vz = 6 * (len ? dz / len : -Math.cos(ctx.player.yaw));
      this.vy = Math.max(this.vy, 2.4);
      this.grounded = false;
      this.knockbackTimer = 0.22;
    }
    ctx.particles.spawnHitSparks(above(this, this.height * 0.5));
    ctx.eventBus.emit('sound:play', { kind: 'hit' });
    ctx.eventBus.emit('mob:damaged', { mobType: this.type, amount: ctx.damage, remainingHp: this.hp });
    if (!this.alive) {
      this.mesh.visible = false;
      this.died(ctx);
      ctx.eventBus.emit('mob:killed', {
        mobType: this.type,
        ...above(this, 0),
        dimension: this.dimension,
        byPlayer: ctx.source === 'player' || ctx.source === 'arrow'
      });
    }
  }
  knockback(direction: Vec3) {
    this.vx = direction.x * 6;
    this.vz = direction.z * 6;
    this.vy = Math.max(2.4, direction.y * 6);
    this.grounded = false;
    this.knockbackTimer = 0.22;
  }
  protected drop(ctx: MobUpdateContext, id: string, count = 1, velocity?: Vec3) {
    ctx.spawnDrop(id, count, above(this, 0.45), this.dimension, velocity);
  }
  protected moveTo(p: Vec3, speed: number, stop = 0) {
    const dx = p.x - this.x,
      dz = p.z - this.z;
    const len = Math.hypot(dx, dz);
    if (len > 0) this.yaw = Math.atan2(dx, dz);
    const scale = len > stop ? speed / len : 0;
    this.vx = dx * scale;
    this.vz = dz * scale;
  }
  protected wander(ctx: MobUpdateContext, speed = 1, range = 8) {
    this.turnIn -= ctx.dt;
    if (distance(this, this.home) > range) {
      this.moveTo(this.home, speed);
      this.turnIn = 0;
    } else if (this.turnIn <= 0) {
      this.turnIn = 1 + Math.random() * 3;
      this.yaw = Math.random() * Math.PI * 2;
      const v = Math.random() < 0.4 ? 0 : speed;
      this.vx = Math.sin(this.yaw) * v;
      this.vz = Math.cos(this.yaw) * v;
    }
  }
  protected chase(ctx: MobUpdateContext, speed: number, damage: number, ranged = false) {
    const p = ctx.player,
      d = distance(this, p);
    const from = above(this, this.height * 0.72),
      to = above(p, 1);
    const sight = d < (ranged ? 18 : 2.1) && visible(ctx, from, to);
    this.moveTo(p, speed, ranged && sight ? 10 : 1);
    if (sight && this.cooldown <= 0) {
      this.cooldown = ranged ? 2.1 : 1.1;
      if (ranged) ctx.shoot('arrow', from, to, damage, this.type);
      else ctx.damagePlayer(damage, this.type);
    }
  }
  private physics(ctx: MobUpdateContext) {
    const { blocks, world } = ctx;
    const solid = (x: number, y: number, z: number) => {
      const id = world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
      if (this.type === 'villager' && (id === B.OAK_DOOR_BOTTOM || id === B.OAK_DOOR_TOP)) return false;
      return blocks.isSolid(id);
    };
    const clear = (x: number, y: number, z: number) => {
      for (let j = Math.floor(y); j < y + this.height - 0.001; j++) if (solid(x, j, z)) return false;
      return true;
    };
    const steps = Math.max(1, Math.ceil(ctx.dt * 45)),
      dt = ctx.dt / steps;
    // Endermen cannot teleport to safety until their knockback has finished.
    const guardEdge = this.type === 'enderman' && this.knockbackTimer > 0;
    for (let i = 0; i < steps; i++) {
      const x = this.x + this.vx * dt,
        z = this.z + this.vz * dt;
      if (clear(x, this.y, z)) {
        if (
          (!this.grounded && !guardEdge) ||
          solid(x, this.y - 0.1, z) ||
          solid(x, this.y - 1.1, z) ||
          (guardEdge && solid(x, Math.floor(this.y) - 2, z)) ||
          this.type === 'magma_cube' ||
          (this.aiState === 'flee' &&
            (this.type === 'zombie' || this.type === 'skeleton') &&
            world.getBlock(Math.floor(x), Math.floor(this.y - 0.1), Math.floor(z)) === B.WATER)
        ) {
          this.x = x;
          this.z = z;
        }
      } else if (this.grounded && solid(x, this.y, z) && clear(x, this.y + 1, z)) {
        this.y++;
        this.x = x;
        this.z = z;
      }
      this.vy = Math.max(-this.terminalSpeed, this.vy - 19 * dt);
      const y = this.y + this.vy * dt;
      const below = world.getBlock(Math.floor(this.x), Math.floor(y), Math.floor(this.z));
      this.grounded =
        this.vy <= 0 && (blocks.isSolid(below) || (this.type === 'magma_cube' && below === B.LAVA));
      if (this.grounded) {
        this.y = Math.floor(y) + 1;
        this.vy = 0;
      } else if (this.vy > 0 && solid(this.x, y + this.height, this.z)) this.vy = 0;
      else this.y = y;
    }
    const block = blocks.get(world.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)));
    const floor = blocks.get(
      world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.01), Math.floor(this.z))
    );
    const hazard = block.contactDamage ? block : floor;
    if (hazard.contactDamage && this.hurtFlashTimer <= 0)
      this.onHit({
        ...ctx,
        source: hazard.id === B.LAVA ? 'lava' : 'fire',
        damage: hazard.contactDamage * 0.5
      });
    if (this.y < -12) this.alive = false;
  }
  update(ctx: MobUpdateContext) {
    if (!this.alive) return;
    this.cooldown = Math.max(0, this.cooldown - ctx.dt);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - ctx.dt);
    if (!this.hurtFlashTimer && this.flash.size) {
      this.flash.forEach((color, m) => m.emissive.setHex(color));
      this.flash.clear();
    }
    // Let collision physics resolve the impulse before AI can steer or attack again.
    if (this.knockbackTimer > 0) {
      const dt = Math.min(ctx.dt, this.knockbackTimer);
      this.physics({ ...ctx, dt });
      this.knockbackTimer -= dt;
      if (!this.knockbackTimer) {
        this.vx = this.vz = 0;
        this.turnIn = 0;
      }
      ctx = { ...ctx, dt: ctx.dt - dt };
    }
    if (this.alive && !this.knockbackTimer) {
      this.think(ctx);
      if (!this.floating && this.alive) this.physics(ctx);
    }
    const speed = Math.hypot(this.vx, this.vz);
    this.stride += ctx.dt * speed * 4;
    this.legs.forEach(
      (leg, i) => (leg.rotation.x = (i % 2 ? 1 : -1) * Math.sin(this.stride) * Math.min(0.6, speed * 0.4))
    );
    this.sync();
  }
  dispose() {
    this.alive = false;
    this.flash.clear();
    disposeObject(this.mesh);
  }
}
