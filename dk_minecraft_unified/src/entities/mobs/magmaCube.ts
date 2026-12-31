import type { DimensionId, Vec3 } from '../../core/contracts';
import type { MobData, MobHitContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, box, distance, joint } from '../shared';

export class MagmaCube extends BaseMob {
  readonly size: 1 | 2 | 3;
  private slices = Array.from({ length: 8 }, () => joint(this.mesh));
  private core = box(this.mesh, 0xff8e14, 0.65, 0.65, 0.65, 0, 0.5, 0, 0xff5400);
  private jumpIn = 0.35;
  constructor(p: Vec3, dim: DimensionId, data?: MobData) {
    const size = data?.size === 1 || data?.size === 2 ? data.size : 3;
    const width = [0, 0.54, 0.94, 1.48][size];
    super('magma_cube', p, dim, 2 ** (size + 1), width * 0.5, width);
    this.size = size;
    this.mesh.scale.setScalar(width);
    this.slices.forEach((slice, i) => {
      slice.name = 'slice-' + i;
      slice.position.y = (i + 0.5) / 8;
      box(slice, i % 2 ? 0x3a1317 : 0x50171c, 1, 0.115, 1);
      if (i === 4 || i === 5)
        for (const s of [-1, 1])
          box(slice, i === 5 ? 0xffbb11 : 0xff4509, 0.19, 0.112, 0.025, s * 0.26, 0, 0.508, 0xeb4400);
    });
  }
  protected immune(ctx: MobHitContext) {
    return ctx.source === 'fall' || ctx.source === 'fire' || ctx.source === 'lava';
  }
  protected think(ctx: MobUpdateContext) {
    this.jumpIn -= ctx.dt;
    if (this.grounded) {
      this.vx = this.vz = 0;
      this.aiState = 'idle';
      if (this.jumpIn <= 0) {
        this.moveTo(ctx.player, 2.9);
        this.vy = 5.6 + this.size * 0.8;
        this.jumpIn = 1.5;
        this.aiState = 'jump';
        ctx.eventBus.emit('sound:play', { kind: 'magma_jump' });
      }
    }
    const stretch =
      this.aiState === 'jump'
        ? Math.max(0, Math.sin(((1.5 - this.jumpIn) * Math.PI * 9.5) / (5.6 + this.size * 0.8)))
        : 0;
    this.slices.forEach((s, i) => (s.position.y = (i + 0.5) / 8 + i * stretch * 0.12));
    this.core.position.y = 0.5 + 0.42 * stretch;
    this.core.material.emissiveIntensity = 1 + stretch * 1.8;
    if (distance(this, ctx.player) < this.radius + 1 && this.cooldown <= 0) {
      ctx.damagePlayer(this.size + 1, this.type);
      this.cooldown = 1;
    }
  }
  protected died(ctx: MobHitContext) {
    if (this.size === 1) this.drop(ctx, 'magma_cream');
    else
      for (const s of [-1, 1]) {
        const child = ctx.spawnMob(this.type, above(this, 0.1), this.dimension, { size: this.size - 1 });
        child.vx = s * 2;
        child.vy = 3;
      }
  }
}
