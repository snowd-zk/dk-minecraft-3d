import { CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../../core/contracts';
import type { MobHitContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, box, distance, joint, safeLanding, vector, visible } from '../shared';

export class Enderman extends BaseMob {
  private jaw = box(this.mesh, 0x17131e, 0.54, 0.15, 0.55, 0, 2.43);
  private teleportIn = 2;
  private waterDamageAt = 0;
  constructor(p: Vec3, dim: DimensionId) {
    super('enderman', p, dim, 40, 0.35, 2.96);
    box(this.mesh, 0x100d16, 0.48, 0.91, 0.29, 0, 1.98);
    box(this.mesh, 0x100d16, 0.55, 0.46, 0.55, 0, 2.72);
    for (const s of [-1, 1]) {
      box(this.mesh, 0xf190ff, 0.19, 0.057, 0.025, s * 0.16, 2.64, 0.28, 0xce38ff);
      box(this.mesh, 0x0c0911, 0.137, 1.93, 0.14, s * 0.32, 1.43, 0);
      const leg = joint(this.mesh, s * 0.13, 1.56);
      box(leg, 0x100c16, 0.15, 1.56, 0.15, 0, -0.78);
      this.legs.push(leg);
    }
  }
  private teleport(ctx: MobUpdateContext) {
    this.teleportIn = 3;
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < 24; i++) {
      const angle = start + (i * Math.PI) / 6;
      const radius = i < 12 ? 5 : 10;
      const p = safeLanding(
        ctx,
        { x: this.x + Math.sin(angle) * radius, y: this.y, z: this.z + Math.cos(angle) * radius },
        3,
        1
      );
      if (!p) continue;
      ctx.particles.spawnBlockDebris(this, '#bb64fd');
      Object.assign(this, p, { vx: 0, vy: 0, vz: 0 });
      this.sync();
      ctx.particles.spawnBlockDebris(this, '#bb64fd');
      ctx.eventBus.emit('sound:play', { kind: 'enderman_teleport' });
      return true;
    }
    return false;
  }
  dodgeArrow(ctx: MobUpdateContext) {
    this.aiState = 'angry';
    return this.teleport(ctx);
  }
  private escapeWater(ctx: MobUpdateContext) {
    if (!this.alive || ctx.time < this.waterDamageAt) return false;
    for (let y = Math.floor(this.y); y < this.y + this.height; y++) {
      if (ctx.world.getBlock(Math.floor(this.x), y, Math.floor(this.z)) !== B.WATER) continue;
      this.onHit({ ...ctx, source: 'water', damage: 2 });
      if (this.alive && !this.teleport(ctx)) this.waterDamageAt = ctx.time + 0.5;
      return true;
    }
    return false;
  }
  update(ctx: MobUpdateContext) {
    if (this.escapeWater(ctx)) return;
    super.update(ctx);
    this.escapeWater(ctx);
  }
  protected struck(ctx: MobHitContext) {
    if (this.hp > 0 && (ctx.source === 'player' || ctx.source === 'arrow')) {
      this.aiState = 'angry';
      // Resolve the hit where it landed. Distant targets can teleport again during pursuit.
      this.teleportIn = 0.4;
    }
  }
  protected think(ctx: MobUpdateContext) {
    const p = ctx.player;
    const eye = above(p, p.isGliding ? 0.58 : p.isSneaking ? 1.34 : 1.62),
      target = above(this, 2.64);
    const look = {
      x: -Math.sin(p.yaw) * Math.cos(p.pitch),
      y: Math.sin(p.pitch),
      z: -Math.cos(p.yaw) * Math.cos(p.pitch)
    };
    if (
      distance(eye, target) < 32 &&
      vector(target).sub(eye).normalize().dot(look) > 0.995 &&
      visible(ctx, eye, target)
    )
      this.aiState = 'angry';
    if (this.aiState === 'angry') {
      this.jaw.position.y = 2.26 + Math.sin(ctx.time * 38) * 0.065;
      if ((this.teleportIn -= ctx.dt) <= 0 && distance(this, p) > 4) this.teleport(ctx);
      this.chase(ctx, 4.5, 5);
    } else this.wander(ctx, 0.85);
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'ender_pearl', 1 + Math.floor(Math.random() * 2));
  }
}
