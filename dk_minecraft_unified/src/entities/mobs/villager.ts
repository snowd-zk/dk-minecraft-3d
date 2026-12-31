import type { DimensionId, TradeOffer, Vec3 } from '../../core/contracts';
import type { MobData, MobInteractionContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, box, eyes, joint } from '../shared';

const jobs: TradeOffer['profession'][] = ['farmer', 'shepherd', 'carpenter', 'weaponsmith'];
export class Villager extends BaseMob {
  readonly profession: TradeOffer['profession'];
  constructor(p: Vec3, dim: DimensionId, data?: MobData) {
    super('villager', p, dim, 20, 0.38, 1.95);
    this.profession =
      jobs.find((job) => job === data?.profession) ?? jobs[Math.floor(Math.random() * jobs.length)];
    const color = [0xefbb46, 0xe7e3cd, 0xb55e36, 0x445263][jobs.indexOf(this.profession)];
    box(this.mesh, 0x774833, 0.62, 0.93, 0.43, 0, 0.91, 0);
    box(this.mesh, color, 0.48, 0.78, 0.06, 0, 0.9, 0.228);
    box(this.mesh, 0xbe805e, 0.56, 0.61, 0.51, 0, 1.59, 0);
    eyes(this.mesh, 0.13, 1.63, 0.26, 0x205331);
    box(this.mesh, 0x55372a, 0.41, 0.06, 0.05, 0, 1.7, 0.26);
    box(this.mesh, 0xae6745, 0.135, 0.28, 0.18, 0, 1.49, 0.32);
    box(this.mesh, color, 0.62, 0.15, 0.56, 0, 1.87, 0);
    if (this.profession === 'farmer') box(this.mesh, color, 0.86, 0.07, 0.75, 0, 1.81, 0);
    box(this.mesh, 0x55372a, 0.76, 0.21, 0.22, 0, 1.07, 0.32);
    for (const s of [-1, 1]) {
      const leg = joint(this.mesh, s * 0.15, 0.54);
      box(leg, 0x473331, 0.24, 0.54, 0.25, 0, -0.27, 0);
      this.legs.push(leg);
    }
  }
  onInteract(ctx: MobInteractionContext) {
    ctx.eventBus.emit('villager:open_trade', { profession: this.profession, entityId: this.id });
    return true;
  }
  protected think(ctx: MobUpdateContext) {
    this.wander(ctx, 0.85, 6);
  }
}
