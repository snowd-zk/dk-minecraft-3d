import type { DimensionId, Vec3 } from '../../core/contracts';
import type { MobHitContext, MobInteractionContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, angerSign, box, distance, eyes, joint, visible } from '../shared';

export class NightMonster extends BaseMob {
  private fuse = 0;
  private fuseFlash = box(this.mesh, 0xffffff, 0.65, 0.65, 0.65, 0, 1.47, 0, 0xffffff);
  constructor(type: 'skeleton' | 'zombie' | 'creeper', p: Vec3, dim: DimensionId) {
    super(type, p, dim, 20, 0.36, 1.83);
    const bone = type === 'skeleton',
      creeper = type === 'creeper';
    const color = bone ? 0xdad6ca : creeper ? 0x73b949 : 0x618450;
    this.fuseFlash.visible = false;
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
        box(this.mesh, color, bone ? 0.12 : 0.2, 0.16, 0.7, s * 0.34, 1.1, 0.28);
        this.legs.push(leg);
        if (bone)
          box(this.mesh, 0x8b542b, 0.07, 0.47, 0.08, 0.34, 1.1 + s * 0.2, 0.64).rotation.x = -s * 0.48;
      }
    }
  }
  protected think(ctx: MobUpdateContext) {
    const d = distance(this, ctx.player);
    if (!ctx.isNight || d > 24) {
      this.aiState = 'idle';
      this.fuse = 0;
      this.mesh.scale.setScalar(1);
      this.fuseFlash.visible = false;
      this.wander(ctx, 0.65);
      return;
    }
    this.aiState = 'chase';
    if (this.type !== 'creeper') {
      this.chase(ctx, 2.4, 3, this.type === 'skeleton');
      return;
    }
    this.moveTo(ctx.player, 2.6, 1.35);
    if (d < 2.8 && visible(ctx, above(this, 1), above(ctx.player, 1))) {
      this.aiState = 'fuse';
      this.fuse += ctx.dt;
    } else this.fuse = Math.max(0, this.fuse - ctx.dt * 2);
    this.mesh.scale.setScalar(1 + this.fuse * 0.18);
    this.fuseFlash.visible = this.fuse > 0 && Math.sin(this.fuse * 28) > 0;
    if (this.fuse >= 1.6) {
      ctx.particles.spawnExplosion(this);
      ctx.eventBus.emit('sound:play', { kind: 'explosion' });
      ctx.damagePlayer(Math.max(1, 8 - d * 2), this.type);
      this.onHit({ ...ctx, damage: this.hp, source: 'environment' });
    }
  }
  protected died(ctx: MobHitContext) {
    if (this.type === 'skeleton') {
      this.drop(ctx, 'bone');
      this.drop(ctx, 'arrow');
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
