import * as THREE from 'three';
import { CHUNK_HEIGHT, CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../../core/contracts';
import type { MobData, MobHitContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, box, distance, eyes, joint, vector, visible } from '../shared';

const waterAt = (ctx: MobUpdateContext, p: Vec3) =>
  ctx.world.getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === B.WATER;

abstract class Drifter extends BaseMob {
  protected floating = true;
  protected phase = Math.random() * Math.PI * 2;
  protected drift(ctx: MobUpdateContext, aquatic = false) {
    const steps = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vy, this.vz) * ctx.dt * 4));
    const dt = ctx.dt / steps;
    for (let i = 0; i < steps; i++) {
      const next = { x: this.x + this.vx * dt, y: this.y + this.vy * dt, z: this.z + this.vz * dt };
      // Slide horizontally when a dive or ascent reaches the bed or the waterline.
      const blocked = (y: number) =>
        y < 0 ||
        y + this.height >= CHUNK_HEIGHT ||
        (aquatic && !waterAt(ctx, { x: next.x, y: y + this.height / 2, z: next.z })) ||
        [y, y + this.height / 2, y + this.height - 0.01].some((level) =>
          ctx.blocks.isSolid(ctx.world.getBlock(Math.floor(next.x), Math.floor(level), Math.floor(next.z)))
        );
      if (blocked(next.y)) next.y = this.y;
      if (next.y === this.y && blocked(this.y)) {
        this.phase += Math.PI / 2;
        break;
      }
      Object.assign(this, next);
    }
  }
  protected circle(ctx: MobUpdateContext, center: Vec3, speed: number, radius: number) {
    const a = this.phase + ctx.time * 0.55;
    this.moveTo(
      { x: center.x + radius * Math.sin(a), y: center.y, z: center.z + radius * Math.cos(a) },
      speed
    );
    this.vy = THREE.MathUtils.clamp(center.y - this.y + Math.sin(a * 2) * 0.7, -speed, speed);
  }
}
abstract class Swimmer extends Drifter {
  protected think(ctx: MobUpdateContext) {
    this.floating = waterAt(ctx, this) || waterAt(ctx, above(this, this.height / 2));
    if (!this.floating) {
      this.aiState = 'flop';
      if (this.grounded || this.vy === 0) {
        this.vy = 3.8;
        this.yaw = Math.random() * 2 * Math.PI;
        this.vx = 1.5 * Math.sin(this.yaw);
        this.vz = 1.5 * Math.cos(this.yaw);
      }
      this.mesh.rotation.z = Math.sin(ctx.time * 16) * 0.7;
      return;
    }
    this.mesh.rotation.z = 0;
    this.aiState = 'swim';
    this.swim(ctx);
    this.drift(ctx, true);
  }
  protected abstract swim(ctx: MobUpdateContext): void;
}
export class TropicalFish extends Swimmer {
  private tail = joint(this.mesh, 0, 0.2, -0.29);
  constructor(p: Vec3, d: DimensionId) {
    super('tropical_fish', p, d, 4, 0.27, 0.4);
    const skin = [0xff6c34, 0x16cfcc, 0xe346a4, 0xffba21][Math.floor(Math.random() * 4)];
    box(this.mesh, skin, 0.22, 0.34, 0.58, 0, 0.2);
    for (const z of [-0.15, 0.09]) box(this.mesh, 0xfff4ce, 0.23, 0.35, 0.064, 0, 0.2, z);
    box(this.tail, 0xfcde48, 0.055, 0.31, 0.22, 0, 0, -0.11);
    eyes(this.mesh, 0.078, 0.25, 0.29);
  }
  protected swim(ctx: MobUpdateContext) {
    this.circle(ctx, this.home, 1.5, 3);
    this.tail.rotation.y = Math.sin(ctx.time * 15) * 0.65;
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'tropical_fish_item');
  }
}
function tentacles(
  root: THREE.Group,
  count: number,
  radius: number,
  y: number,
  length: number,
  color: number
) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i * 2 * Math.PI) / count;
    const arm = joint(root, radius * Math.sin(a), y, radius * Math.cos(a));
    arm.name = 'tentacle-' + i;
    arm.rotation.order = 'YXZ';
    arm.rotation.y = a;
    const h = length * (0.78 + 0.22 * Math.sin(i * 4));
    box(arm, color, length * 0.17, h, length * 0.17, 0, -h / 2);
    return arm;
  });
}
export class Squid extends Swimmer {
  private arms = tentacles(this.mesh, 8, 0.28, 0.6, 0.66, 0x59479c);
  private flee = 0;
  constructor(p: Vec3, d: DimensionId) {
    super('squid', p, d, 10, 0.42, 1.42);
    box(this.mesh, 0x433775, 0.75, 0.82, 0.75, 0, 1.01);
    eyes(this.mesh, 0.19, 0.8, 0.38, 0xf0f6ff);
  }
  protected struck(ctx: MobHitContext) {
    ctx.particles.spawnInkCloud(this);
    this.flee = 1.6;
    this.aiState = 'flee';
    this.moveTo(ctx.player, -6);
    this.vy = 0.4;
  }
  protected swim(ctx: MobUpdateContext) {
    this.arms.forEach((arm, i) => (arm.rotation.x = -0.4 + 0.35 * Math.sin(ctx.time * 6 + i * 0.5)));
    if (this.flee > 0) {
      this.flee -= ctx.dt;
      this.aiState = 'flee';
    } else this.circle(ctx, this.home, 1.1, 5);
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'ink_sac');
  }
}

export class Guardian extends Swimmer {
  private tail = joint(this.mesh, 0, 0.6, -0.53);
  private beam = box(this.mesh, 0x46ffef, 1, 1, 1, 0, 0, 0, 0x06b7cd);
  private charge = 0;
  constructor(p: Vec3, d: DimensionId) {
    super('guardian', p, d, 28, 0.6, 1.2);
    box(this.mesh, 0x193e72, 1.02, 0.96, 1.06, 0, 0.6);
    for (let i = 0; i < 8; i++) {
      const spoke = joint(this.mesh, 0, 0.6);
      spoke.rotation.z = (i * Math.PI) / 4;
      box(spoke, 0x339fb1, 0.22, 0.38, 0.6, 0, 0.54);
      box(spoke, 0xf7cb5d, 0.09, 0.26, 0.12, 0, 0.81);
    }
    box(this.mesh, 0xfeeb95, 0.67, 0.67, 0.12, 0, 0.6, 0.56).rotation.z = Math.PI / 4;
    box(this.mesh, 0x122844, 0.38, 0.45, 0.12, 0, 0.6, 0.65);
    box(this.mesh, 0x5bffff, 0.12, 0.3, 0.05, 0, 0.6, 0.73, 0x48dddd);
    box(this.tail, 0x369fb8, 0.23, 0.3, 0.66, 0, 0, -0.33);
    box(this.tail, 0x61e6bb, 0.09, 0.72, 0.23, 0, 0, -0.67);
    this.beam.name = 'guardian_beam';
    this.beam.visible = this.beam.castShadow = false;
  }
  protected think(ctx: MobUpdateContext) {
    this.beam.visible = false;
    super.think(ctx);
    if (!this.beam.visible) this.charge = 0;
  }
  protected swim(ctx: MobUpdateContext) {
    const from = above(this, 0.6),
      to = above(ctx.player, 1);
    this.tail.rotation.y = Math.sin(ctx.time * 7) * 0.5;
    const range = distance(this, ctx.player);
    if (range > 22 || ctx.player.gameMode === 'creative') {
      this.circle(ctx, this.home, 1.1, 4);
      return;
    }
    this.aiState = 'pursue';
    this.moveTo(ctx.player, 2.4, 4);
    this.vy = THREE.MathUtils.clamp(to.y - from.y, -1.5, 1.5);
    if (range > 13 || this.cooldown || !visible(ctx, from, to)) return;
    this.aiState = 'charge';
    this.vx = this.vy = this.vz = 0;
    if (!this.charge && ctx.dt > 0) ctx.eventBus.emit('sound:play', { kind: 'guardian_beam' });
    this.charge += ctx.dt;
    const local = vector(to)
      .sub(from)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.yaw);
    this.beam.position.copy(local).multiplyScalar(0.5).y += 0.6;
    const width = 0.025 + 0.09 * Math.min(1, this.charge / 1.8);
    this.beam.scale.set(width, width, local.length());
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), local.normalize());
    this.beam.visible = true;
    if (this.charge >= 1.8 - 1e-8) {
      ctx.particles.spawnHitSparks(to);
      ctx.damagePlayer(6, this.type);
      this.cooldown = 2.5;
      this.charge = 0;
      this.aiState = 'fire';
    }
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'prismarine_shard', 1 + Math.floor(Math.random() * 2));
    if (Math.random() < 0.22) this.drop(ctx, 'heart_of_the_sea');
  }
}

export class PolarBear extends BaseMob {
  private angry = 0;
  constructor(p: Vec3, d: DimensionId, data?: MobData) {
    const baby = data?.isBaby === true,
      scale = baby ? 0.54 : 1;
    super('polar_bear', p, d, baby ? 12 : 32, 0.65 * scale, 1.62 * scale);
    this.isBaby = baby;
    this.mesh.scale.setScalar(scale);
    box(this.mesh, 0xeaf4f8, 1.14, 0.9, 1.75, 0, 0.92);
    box(this.mesh, 0xf7fbff, 0.83, 0.73, 0.75, 0, 1.25, 0.92);
    box(this.mesh, 0xbfd6e3, 0.48, 0.26, 0.25, 0, 1.12, 1.38);
    box(this.mesh, 0x262a40, 0.24, 0.13, 0.08, 0, 1.21, 1.51);
    eyes(this.mesh, 0.24, 1.34, 1.3);
    for (const x of [-0.34, 0.34]) {
      box(this.mesh, 0xd9edfb, 0.2, 0.22, 0.2, x, 1.62, 0.83);
      for (const z of [-0.55, 0.55]) {
        const leg = joint(this.mesh, x, 0.56, z);
        box(leg, 0xdbe8f2, 0.4, 0.57, 0.44, 0, -0.28);
        this.legs.push(leg);
      }
    }
  }
  protected struck(ctx: MobHitContext) {
    if (ctx.source !== 'player' && ctx.source !== 'arrow') return;
    this.angry = 12;
    if (this.isBaby)
      for (const m of ctx.getMobsInRadius(this, 12)) if (m instanceof PolarBear && !m.isBaby) m.angry = 12;
  }
  protected think(ctx: MobUpdateContext) {
    this.angry = Math.max(0, this.angry - ctx.dt);
    if (
      !this.isBaby &&
      ctx
        .getMobsInRadius(this, 10)
        .some((m) => m.type === this.type && m.isBaby && distance(m, ctx.player) < 5)
    )
      this.angry = 5;
    if (this.angry && ctx.difficulty !== 'peaceful' && ctx.player.gameMode === 'survival') {
      this.aiState = this.isBaby ? 'flee' : 'charge';
      if (this.isBaby) this.moveTo(ctx.player, -3);
      else this.chase(ctx, 4.6, 6);
    } else {
      this.aiState = 'wander';
      this.wander(ctx, 0.95);
    }
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'tropical_fish_item');
    this.drop(ctx, 'leather');
  }
}

export class SnowGolem extends BaseMob {
  constructor(p: Vec3, d: DimensionId) {
    super('snow_golem', p, d, 14, 0.45, 1.95);
    box(this.mesh, 0xe6faff, 0.98, 0.76, 0.98, 0, 0.38);
    box(this.mesh, 0xffffff, 0.74, 0.63, 0.74, 0, 1.07);
    box(this.mesh, 0xed7a22, 0.69, 0.59, 0.68, 0, 1.67);
    box(this.mesh, 0x649455, 0.13, 0.16, 0.14, 0, 2);
    box(this.mesh, 0xe13554, 0.81, 0.16, 0.8, 0, 1.29);
    for (const s of [-1, 1]) {
      box(this.mesh, 0xffb942, 0.12, 0.6, 0.71, 0.16 * s, 1.67);
      box(this.mesh, 0x89502e, 0.09, 0.75, 0.09, s * 0.62, 1.25).rotation.z = -s * 1.1;
    }
    eyes(this.mesh, 0.16, 1.75, 0.37);
  }
  protected think(ctx: MobUpdateContext) {
    if (this.cooldown) return;
    const from = above(this, 1.5);
    const target = ctx
      .getMobsInRadius(this, 14)
      .filter((m) => ctx.isHostile(m.type))
      .sort((a, b) => distance(a, this) - distance(b, this))
      .find((m) => visible(ctx, from, above(m, m.height / 2)));
    this.aiState = target ? 'defend' : 'idle';
    if (!target) return;
    this.moveTo(target, 0);
    ctx.shoot('snowball', from, above(target, target.height / 2), 1, this.type);
    this.cooldown = 1.1;
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'snowball', 2 + Math.floor(Math.random() * 3));
  }
}

export class Bee extends Drifter {
  private wings: THREE.Group[] = [];
  private angry = 0;
  private scan = 0;
  private flower?: Vec3;
  constructor(p: Vec3, d: DimensionId) {
    super('bee', p, d, 8, 0.35, 0.56);
    box(this.mesh, 0xffbd26, 0.51, 0.47, 0.78, 0, 0.27);
    for (const s of [-1, 1]) {
      box(this.mesh, 0x422438, 0.53, 0.48, 0.14, 0, 0.27, s * 0.15);
      const wing = joint(this.mesh, s * 0.12, 0.5);
      box(wing, 0xcffbfe, 0.51, 0.04, 0.32, s * 0.25);
      this.wings.push(wing);
    }
    eyes(this.mesh, 0.16, 0.3, 0.39);
  }
  private findFlower(ctx: MobUpdateContext) {
    const base = vector(this).floor();
    for (let y = -3; y <= 1; y++)
      for (let x = -4; x <= 4; x++)
        for (let z = -4; z <= 4; z++) {
          const b = ctx.blocks.get(ctx.world.getBlock(base.x + x, base.y + y, base.z + z));
          if (b.id === B.POPPY || b.key === 'pink_petals' || b.key.endsWith('_flower'))
            return { x: base.x + x + 0.5, y: base.y + y + 0.95, z: base.z + z + 0.5 };
        }
  }
  protected struck(ctx: MobHitContext) {
    if (ctx.source === 'player' || ctx.source === 'arrow') this.angry = 8;
  }
  protected think(ctx: MobUpdateContext) {
    this.wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (0.55 + Math.sin(ctx.time * 42) * 0.55)));
    if ((this.angry -= ctx.dt) > 0 && ctx.player.gameMode === 'survival' && ctx.difficulty !== 'peaceful') {
      this.aiState = 'sting';
      this.chase(ctx, 3.8, 3);
      this.vy = THREE.MathUtils.clamp(ctx.player.y + 1 - this.y, -3, 3);
    } else {
      if ((this.scan -= ctx.dt) <= 0) {
        this.scan = 2;
        this.flower = this.findFlower(ctx);
      }
      this.aiState = this.flower ? 'pollinate' : 'wander';
      this.circle(ctx, this.flower ?? above(this.home, 1.2), 1.3, this.flower ? 0.45 : 4);
    }
    this.drift(ctx);
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'honeycomb');
  }
}

export class Ghast extends Drifter {
  private arms = tentacles(this.mesh, 9, 1, 0.62, 1.52, 0xb6cedf);
  constructor(p: Vec3, d: DimensionId) {
    super('ghast', p, d, 24, 1.5, 3);
    // A floating porcelain bell with a luminous core and a scalloped rim.
    for (const [y, w, h] of [
      [0.8, 3, 0.44],
      [1.59, 2.6, 1.16],
      [2.45, 2, 0.56],
      [2.85, 1.2, 0.3]
    ])
      box(this.mesh, 0xf0f7ff, w, h, w, 0, y);
    box(this.mesh, 0x7052a8, 2.7, 0.21, 2.7, 0, 1.17);
    box(this.mesh, 0x653583, 0.84, 0.84, 0.23, 0, 1.72, 1.31).rotation.z = Math.PI / 4;
    box(this.mesh, 0xffab45, 0.5, 0.5, 0.21, 0, 1.72, 1.4, 0xff5d21).rotation.z = Math.PI / 4;
    for (const s of [-1, 1])
      box(this.mesh, 0x473464, 0.31, 0.1, 0.15, s * 0.86, 1.8, 1.3).rotation.z = s * 0.35;
  }
  protected think(ctx: MobUpdateContext) {
    this.arms.forEach((arm, i) => (arm.rotation.x = -0.26 + Math.sin(ctx.time * 3 + i) * 0.32));
    const from = above(this, 1.7),
      to = above(ctx.player, 1.1);
    if (distance(this, ctx.player) <= 32 && ctx.player.gameMode === 'survival' && visible(ctx, from, to)) {
      this.aiState = 'aim';
      this.moveTo(ctx.player, 1.6, 14);
      this.vy = Math.sin(ctx.time) * 0.5;
      if (!this.cooldown) {
        ctx.eventBus.emit('sound:play', { kind: 'ghast_cry' });
        ctx.shoot('fireball', from, to, 8, this.type);
        this.cooldown = 4;
      }
    } else {
      this.aiState = 'float';
      this.circle(ctx, above(this.home, 2), 1.1, 6);
    }
    this.drift(ctx);
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'ghast_tear');
    this.drop(ctx, 'gunpowder');
  }
}
