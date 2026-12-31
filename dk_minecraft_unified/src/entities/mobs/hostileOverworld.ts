import { isExposedToSky } from '../../world/nightSpawning';
import { CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../../core/contracts';
import type { MobHitContext, MobInteractionContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, angerSign, box, distance, eyes, joint, visible } from '../shared';

export class NightMonster extends BaseMob {
  private fuse = 0;
  private provokedUntil = 0;
  private arms: ReturnType<typeof joint>[] = [];
  private draw = 0;
  private flames = joint(this.mesh);
  private burnTime = 0;
  private sparkAt = 0;
  private searchAt = 0;
  private shelter?: Vec3;
  get isBurning() {
    return this.flames.visible;
  }
  private fuseFlash = box(this.mesh, 0xffffff, 0.65, 0.65, 0.65, 0, 1.47, 0, 0xffffff);
  constructor(type: 'skeleton' | 'zombie' | 'creeper', p: Vec3, dim: DimensionId) {
    super(type, p, dim, 20, 0.36, 1.83);
    const bone = type === 'skeleton',
      creeper = type === 'creeper';
    const color = bone ? 0xdad6ca : creeper ? 0x73b949 : 0x618450;
    this.flames.visible = this.fuseFlash.visible = false;
    this.flames.name = 'flames';
    if (!creeper) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const tongue = joint(this.flames, 0.38 * Math.sin(a), 0.08, 0.34 * Math.cos(a));
        tongue.rotation.y = a;
        // Anchor both tapered layers at the feet so the flame tips can flicker independently.
        for (const inner of [false, true]) {
          const color = inner ? 0xffcc24 : 0xff5908;
          const h = inner ? 0.65 : 1.22;
          const f = box(tongue, color, inner ? 0.22 : 0.34, h, 0.12, 0, h / 2, inner ? 0.055 : 0, color);
          const vertices = f.geometry.getAttribute('position');
          for (let j = 0; j < vertices.count; j++)
            if (vertices.getY(j) > 0) vertices.setX(j, vertices.getX(j) * 0.22 + 0.06);
          f.castShadow = false;
          f.material.transparent = true;
          f.material.opacity = inner ? 0.92 : 0.66;
          f.material.depthWrite = false;
        }
      }
    }
    box(this.mesh, color, 0.61, 0.61, 0.61, 0, 1.47);
    eyes(this.mesh, 0.16, 1.52, 0.31);
    box(this.mesh, 0x28222a, 0.22, 0.08, 0.04, 0, 1.32, 0.31);
    if (creeper) {
      box(this.mesh, 0x223320, 0.12, 0.15, 0.04, 0, 1.39, 0.31);
      box(this.mesh, color, 0.49, 0.83, 0.39, 0, 0.8);
      for (const z of [-0.22, 0.22])
        for (const s of [-1, 1]) {
          const leg = joint(this.mesh, s * 0.14, 0.42, z);
          box(leg, 0x518b3d, 0.25, 0.42, 0.29, 0, -0.21);
          this.legs.push(leg);
        }
    } else {
      box(this.mesh, bone ? color : 0x25828a, bone ? 0.14 : 0.52, 0.64, 0.28, 0, 0.89);
      if (bone) for (let i = 0; i < 4; i++) box(this.mesh, color, 0.49, 0.065, 0.32, 0, 0.79 + i * 0.12);
      for (const s of [-1, 1]) {
        const leg = joint(this.mesh, s * 0.13, 0.6);
        box(leg, bone ? color : 0x39467c, bone ? 0.12 : 0.24, 0.6, 0.22, 0, -0.3);
        const arm = joint(this.mesh, s * 0.34, 1.1);
        this.arms.push(arm);
        box(arm, color, bone ? 0.12 : 0.2, 0.16, 0.7, 0, 0, 0.28);
        this.legs.push(leg);
        if (bone)
          box(this.mesh, 0x8b542b, 0.07, 0.47, 0.08, 0.34, 1.1 + s * 0.2, 0.64).rotation.x = -s * 0.48;
      }
    }
  }
  protected struck(ctx: MobHitContext) {
    if (this.type === 'creeper' && (ctx.source === 'player' || ctx.source === 'arrow'))
      this.provokedUntil = ctx.time + 10;
  }
  private inSun(ctx: MobUpdateContext, p: Vec3) {
    return (
      !ctx.isNight &&
      this.dimension === 'overworld' &&
      ctx.world.getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) !== B.WATER &&
      ctx.world.getBlock(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) !== B.WATER &&
      isExposedToSky(ctx.world, ctx.blocks, p)
    );
  }
  private findShelter(ctx: MobUpdateContext) {
    const { world, blocks } = ctx;
    let best: Vec3 | undefined;
    let nearest = 8;
    for (let dx = -8; dx <= 8; dx++) {
      for (let dz = -8; dz <= 8; dz++) {
        const x = Math.floor(this.x) + dx,
          z = Math.floor(this.z) + dz;
        for (const dy of [0, -1, 1]) {
          const y = Math.floor(this.y) + dy;
          const p = { x: x + 0.5, y, z: z + 0.5 };
          const d = distance(this, p);
          if (d > nearest) continue;
          const feet = world.getBlock(x, y, z);
          const floor = blocks.get(world.getBlock(x, y - 1, z));
          if (floor.contactDamage || (feet !== B.WATER && !floor.solid)) continue;
          if (feet === B.LAVA || blocks.isSolid(feet) || blocks.isSolid(world.getBlock(x, y + 1, z)))
            continue;
          if (this.inSun(ctx, p) || !visible(ctx, above(this, 1.4), above(p, 1.4))) continue;
          best = p;
          nearest = d;
        }
      }
    }
    return best;
  }
  private extinguish() {
    this.flames.visible = false;
    this.burnTime = 0;
    this.shelter = undefined;
    this.searchAt = 0;
  }
  private escapeSun(ctx: MobUpdateContext) {
    this.aiState = 'flee';
    this.flames.visible = true;
    this.flames.children.forEach((f, i) => {
      f.scale.y = 1 + 0.33 * Math.sin(ctx.time * 21 + 2 * i);
      f.rotation.z = 0.14 * Math.sin(ctx.time * 11 + i);
    });
    if (ctx.time >= this.sparkAt) {
      ctx.particles.spawnEmbers(above(this, 1.35));
      this.sparkAt = ctx.time + 0.16;
    }
    this.burnTime += ctx.dt;
    while (this.alive && this.burnTime >= 1.2 - 1e-8) {
      this.burnTime -= 1.2;
      this.onHit({ ...ctx, source: 'fire', damage: 4 });
    }
    if (!this.alive) return;
    if (ctx.time >= this.searchAt) {
      this.shelter = this.findShelter(ctx);
      this.searchAt = ctx.time + 0.8;
    }
    if (this.shelter) this.moveTo(this.shelter, 3.6, 0.1);
    else this.vx = this.vz = 0;
  }
  private aimBow(ctx: MobUpdateContext, d: number) {
    const from = above(this, 1.32),
      to = above(ctx.player, 1);
    if (d > 13 || !visible(ctx, from, to)) {
      this.draw = 0;
      this.moveTo(ctx.player, 2.6);
      return;
    }
    this.aiState = 'strafe';
    this.moveTo(ctx.player, d < 5 ? -3.1 : d < 7 ? -1.9 : 0);
    const step = Math.sin(ctx.time * 2 + 1) >= 0 ? 1.55 : -1.55;
    this.vx += Math.cos(this.yaw) * step;
    this.vz -= Math.sin(this.yaw) * step;
    if (this.cooldown <= 0) {
      this.draw += ctx.dt;
      if (this.draw >= 0.45) {
        ctx.shoot('arrow', from, to, 3, this.type);
        this.draw = 0;
        this.cooldown = 1.65;
      }
    }
  }
  private updateCreeper(ctx: MobUpdateContext, d: number) {
    const close = d < 2.8 && visible(ctx, above(this, 1), above(ctx.player, 1));
    if (close || (d <= 24 && (ctx.isNight || ctx.time < this.provokedUntil))) {
      this.aiState = close ? 'fuse' : 'chase';
      this.moveTo(ctx.player, 2.6, 1.35);
    } else {
      this.aiState = 'idle';
      this.vx = this.vz = 0;
    }
    if (close) {
      if (!this.fuse && ctx.dt > 0) ctx.eventBus.emit('sound:play', { kind: 'creeper_hiss' });
      this.fuse += ctx.dt;
    } else this.fuse = Math.max(0, this.fuse - ctx.dt * 2);
    this.mesh.scale.setScalar(1 + this.fuse * 0.18);
    this.fuseFlash.visible = this.fuse > 0 && Math.sin(this.fuse * 28) > 0;
    if (this.fuse >= 1.6 - 1e-8) {
      ctx.particles.spawnExplosion(this);
      ctx.eventBus.emit('sound:play', { kind: 'explosion' });
      ctx.damagePlayer(Math.max(1, 8 - d * 2), this.type);
      this.onHit({ ...ctx, damage: this.hp, source: 'environment' });
    }
  }
  protected think(ctx: MobUpdateContext) {
    const d = distance(this, ctx.player);
    if (this.type === 'creeper') return this.updateCreeper(ctx, d);
    if (this.inSun(ctx, this)) {
      this.draw = 0;
      return this.escapeSun(ctx);
    }
    this.extinguish();
    this.aiState = 'chase';
    if (d <= 24) {
      if (this.type === 'skeleton') this.aimBow(ctx, d);
      else this.chase(ctx, 2.4, 3);
    } else {
      this.draw = 0;
      const villager =
        this.type === 'zombie' && ctx.getMobsInRadius(this, 16).find((m) => m.type === 'villager');
      if (villager) this.moveTo(villager, 2.2, 1.4);
      else {
        this.aiState = 'idle';
        this.wander(ctx, 0.65);
      }
    }
    // Keep the shelter once reached, even when the player is standing just outside.
    if (
      !ctx.isNight &&
      this.inSun(ctx, {
        x: this.x + this.vx * ctx.dt,
        y: this.y,
        z: this.z + this.vz * ctx.dt
      })
    )
      this.vx = this.vz = 0;
  }
  update(ctx: MobUpdateContext) {
    super.update(ctx);
    if (this.isBurning && (!this.alive || !this.inSun(ctx, this))) this.extinguish();
    if (!this.alive) return;
    this.arms.forEach((arm, i) => {
      if (this.type === 'zombie') arm.rotation.x = 0.08 + (i ? 1 : -1) * Math.sin(this.stride) * 0.12;
      else {
        arm.rotation.x = this.aiState === 'strafe' ? -0.18 : 0.25;
        if (!i) arm.scale.z = 1 - this.draw * 0.85;
      }
    });
  }
  protected died(ctx: MobHitContext) {
    if (this.type === 'skeleton') {
      this.drop(ctx, 'bone', 1 + Math.floor(Math.random() * 2));
      this.drop(ctx, 'arrow', 1 + Math.floor(Math.random() * 2));
    } else if (this.type === 'zombie') {
      this.drop(ctx, 'rotten_flesh');
      if (Math.random() < 0.04) this.drop(ctx, Math.random() < 0.5 ? 'carrot' : 'iron_ingot');
    }
    if (this.type === 'creeper' && ctx.source !== 'environment') this.drop(ctx, 'gunpowder');
  }
}

export class LanternTail extends BaseMob {
  private sign = angerSign(this.mesh, 1.48);
  private tail = joint(this.mesh, 0, 0.48, -0.23);
  private lamp = box(this.tail, 0xffc737, 0.27, 0.34, 0.26, 0, 0.6, -0.51, 0xf89500);
  private anger = 0;
  constructor(p: Vec3, dim: DimensionId) {
    super('lanterntail', p, dim, 12, 0.38, 1.42);
    box(this.mesh, 0xc65a32, 0.51, 0.59, 0.49, 0, 0.67);
    box(this.mesh, 0xf47e35, 0.67, 0.52, 0.53, 0, 1.11);
    box(this.mesh, 0xffdc99, 0.37, 0.22, 0.16, 0, 1, 0.31);
    box(this.mesh, 0x38282c, 0.14, 0.1, 0.05, 0, 1.07, 0.4);
    eyes(this.mesh, 0.18, 1.17, 0.27);
    for (const s of [-1, 1]) {
      box(this.mesh, 0x793f37, 0.18, 0.23, 0.16, s * 0.22, 1.41);
      const leg = joint(this.mesh, s * 0.15, 0.41);
      box(leg, 0x653237, 0.18, 0.41, 0.23, 0, -0.205);
      this.legs.push(leg);
    }
    box(this.tail, 0xbd5727, 0.16, 0.64, 0.16, 0, 0.24, -0.29).rotation.x = -0.8;
    for (const y of [0.42, 0.78]) box(this.tail, 0x59403c, 0.3, 0.065, 0.29, 0, y, -0.51);
  }
  private signal(ctx: MobUpdateContext, angry: boolean) {
    for (const m of ctx.getMobsInRadius(this, 28))
      if (m instanceof LanternTail) {
        m.anger = angry ? 18 : 0;
        m.sign.visible = angry;
        m.aiState = angry ? 'angry' : 'idle';
        m.vx = m.vz = 0;
      }
  }
  protected struck(ctx: MobHitContext) {
    if (ctx.source === 'player' || ctx.source === 'arrow') this.signal(ctx, true);
  }
  onInteract(ctx: MobInteractionContext) {
    const id = ctx.heldItemId;
    if ((id !== 'gold_nugget' && id !== 'gold_ingot') || ctx.consumeItem(id, 1) === false) return false;
    this.signal(ctx, false);
    ctx.particles.spawnHearts(above(this, 1.5));
    this.drop(ctx, id === 'gold_ingot' ? 'golden_apple' : 'apple');
    return true;
  }
  protected think(ctx: MobUpdateContext) {
    const angry = (this.anger -= ctx.dt) > 0;
    this.tail.rotation.y = Math.sin(ctx.time * (angry ? 13 : 3)) * 0.42;
    this.lamp.material.color.setHex(angry ? 0xff3622 : 0xffc737);
    this.sign.visible = angry;
    if (angry) this.chase(ctx, 4, 2);
    else {
      this.aiState = 'idle';
      this.wander(ctx, 1.4);
    }
  }
}
