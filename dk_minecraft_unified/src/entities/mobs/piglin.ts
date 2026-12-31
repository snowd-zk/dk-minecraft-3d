import { CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../../core/contracts';
import type { MobData, MobHitContext, MobInteractionContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, angerSign, box, distance, eyes, joint, vector } from '../shared';

export const barterRewards = [
  'ender_pearl',
  'crying_obsidian',
  'magma_cream',
  'soul_lantern',
  'firework_rocket',
  'obsidian',
  'quartz'
];
export function triggerPiglinPackAggro(ctx: MobUpdateContext, origin: Vec3, reason: 'attack' | 'gold_mine') {
  if (ctx.difficulty === 'peaceful') return;
  let count = 0;
  for (const mob of ctx.getMobsInRadius(origin, 32)) {
    if (mob instanceof Piglin) {
      mob.enrage();
      count++;
    }
  }
  if (count) {
    ctx.eventBus.emit('piglin:aggro', { count, reason });
    ctx.eventBus.emit('sound:play', { kind: 'piglin_angry' });
  }
  return count;
}
// Closest cells first. A piglin checks the area a few times per second.
const nearby: Vec3[] = [];
for (let x = -6; x <= 6; x++)
  for (let y = -6; y <= 6; y++)
    for (let z = -6; z <= 6; z++) if (x * x + y * y + z * z <= 36) nearby.push({ x, y, z });
const lengthSq = (v: Vec3) => v.x * v.x + v.y * v.y + v.z * v.z;
nearby.sort((a, b) => lengthSq(a) - lengthSq(b));

export class Piglin extends BaseMob {
  readonly variant: 'ranged' | 'melee';
  private ears = [joint(this.mesh, -0.38, 1.75), joint(this.mesh, 0.38, 1.75)];
  private sign = angerSign(this.mesh, 2);
  private left = joint(this.mesh, 0.41, 1.31);
  private right = joint(this.mesh, -0.41, 1.31);
  private gold = box(this.left, 0xffca24, 0.29, 0.14, 0.17, 0, -0.62, 0.09, 0x8a5100);
  private anger = 0;
  private barterTime = 0;
  private checkSoulAt = 0;
  private threat?: Vec3;
  private avoidSoul(ctx: MobUpdateContext) {
    if (ctx.time >= this.checkSoulAt) {
      this.checkSoulAt = ctx.time + 0.25;
      this.threat = undefined;
      for (const offset of nearby) {
        const x = Math.floor(this.x) + offset.x;
        const y = Math.floor(this.y) + offset.y;
        const z = Math.floor(this.z) + offset.z;
        const id = ctx.world.getBlock(x, y, z);
        if (id === B.SOUL_LANTERN || id === B.SOUL_SAND) {
          this.threat = { x: x + 0.5, y, z: z + 0.5 };
          break;
        }
      }
    }
    if (!this.threat) return false;
    this.aiState = 'flee';
    this.sign.visible = false;
    this.moveTo(this.threat, -3.8);
    if (!this.vx && !this.vz) this.vz = -3.8;
    return true;
  }
  constructor(p: Vec3, dim: DimensionId, data?: MobData) {
    super('piglin', p, dim, 16, 0.42, 1.93);
    this.variant =
      data?.variant === 'ranged' || data?.variant === 'melee'
        ? data.variant
        : Math.random() < 0.35
          ? 'ranged'
          : 'melee';
    this.aiState = 'neutral';
    this.gold.visible = false;
    box(this.mesh, 0x613931, 0.61, 0.77, 0.37, 0, 1, 0);
    box(this.mesh, 0x38262c, 0.63, 0.14, 0.38, 0, 0.76, 0);
    box(this.mesh, 0xeeb639, 0.16, 0.15, 0.05, 0, 0.76, 0.21);
    box(this.mesh, 0xd69678, 0.67, 0.57, 0.55, 0, 1.64, 0);
    box(this.mesh, 0xb26258, 0.33, 0.21, 0.17, 0, 1.56, 0.33);
    eyes(this.mesh, 0.21, 1.71, 0.28);
    for (const [i, s] of [-1, 1].entries()) {
      box(this.mesh, 0x652f2b, 0.05, 0.06, 0.02, s * 0.085, 1.55, 0.42);
      box(this.mesh, 0xfff2d2, 0.065, 0.18, 0.08, s * 0.18, 1.49, 0.34);
      box(this.ears[i], 0xc17967, 0.2, 0.32, 0.13, s * 0.045, -0.1, 0);
      const leg = joint(this.mesh, s * 0.16, 0.65);
      box(leg, 0x483036, 0.24, 0.65, 0.25, 0, -0.325);
      this.legs.push(leg);
    }
    for (const arm of [this.left, this.right]) box(arm, 0xc68363, 0.2, 0.62, 0.23, 0, -0.3, 0);
    if (this.variant === 'melee') {
      box(this.right, 0x915824, 0.07, 0.08, 0.36, 0, -0.55, 0.12);
      box(this.right, 0xe69813, 0.12, 0.36, 0.08, 0, -0.55, 0.26);
      box(this.right, 0xffdb43, 0.09, 0.15, 0.68, 0, -0.55, 0.62);
    } else {
      box(this.right, 0x784326, 0.14, 0.18, 0.72, 0, -0.6, 0.2);
      box(this.right, 0x58535a, 0.95, 0.075, 0.13, 0, -0.6, 0.46);
      for (const s of [-1, 1])
        box(this.right, 0xf3dbad, 0.49, 0.02, 0.02, s * 0.22, -0.58, 0.36).rotation.y = -s * 0.42;
    }
  }
  enrage() {
    this.anger = 24;
    this.aiState = 'angry';
    this.sign.visible = true;
    this.gold.visible = false;
  }
  protected struck(ctx: MobHitContext) {
    if (ctx.source === 'player' || ctx.source === 'arrow') triggerPiglinPackAggro(ctx, this, 'attack');
  }
  private barter() {
    this.aiState = 'bartering';
    this.gold.visible = true;
    this.barterTime = 2.5;
    this.vx = this.vz = 0;
  }
  private hostile(ctx: MobUpdateContext) {
    const armored = Object.values(ctx.player.equipment).some(
      (id) => typeof id === 'string' && ctx.items.get(id)?.armorMaterial === 'gold'
    );
    return (
      ctx.difficulty !== 'peaceful' && (this.anger > 0 || (!armored && distance(this, ctx.player) <= 14))
    );
  }
  onInteract(ctx: MobInteractionContext) {
    if (
      this.aiState !== 'neutral' ||
      this.hostile(ctx) ||
      ctx.heldItemId !== 'gold_ingot' ||
      ctx.consumeItem('gold_ingot', 1) === false
    )
      return false;
    this.barter();
    return true;
  }
  protected think(ctx: MobUpdateContext) {
    this.ears.forEach((ear, i) => (ear.rotation.z = (i ? 1 : -1) * (0.42 + 0.22 * Math.sin(ctx.time * 6))));
    this.left.rotation.x = this.gold.visible ? -1.9 : 0;
    this.right.rotation.x = this.cooldown > 0.75 ? -0.85 : 0;
    this.anger = Math.max(0, this.anger - ctx.dt);
    if (this.aiState === 'bartering') {
      this.moveTo(ctx.player, 0);
      if ((this.barterTime -= ctx.dt) <= 1e-8) {
        const rewardItem = barterRewards[Math.floor(Math.random() * barterRewards.length)];
        const v = vector(ctx.player).sub(this).normalize().multiplyScalar(3);
        v.y = 2.8;
        this.drop(ctx, rewardItem, 1, v);
        this.gold.visible = false;
        this.aiState = 'neutral';
        ctx.eventBus.emit('piglin:bartered', { rewardItem, count: 1 });
        ctx.eventBus.emit('sound:play', { kind: 'piglin_barter' });
      }
      return;
    }
    if (this.avoidSoul(ctx)) return;
    const hostile = this.hostile(ctx);
    this.sign.visible = hostile;
    if (hostile) {
      if (this.aiState !== 'angry') ctx.eventBus.emit('piglin:aggro', { count: 1, reason: 'no_gold_armor' });
      this.aiState = 'angry';
      this.chase(ctx, 3.45, 4, this.variant === 'ranged');
    } else {
      this.aiState = 'neutral';
      const gold = ctx.findGold(this);
      if (gold) {
        if (distance(this, gold) > 1.8) {
          this.aiState = 'seek_gold';
          this.moveTo(gold, 2.5);
        } else if (ctx.takeGold(gold)) this.barter();
      } else this.wander(ctx, 1.1);
    }
  }
  protected died(ctx: MobHitContext) {
    this.drop(ctx, 'gold_ingot');
    this.drop(ctx, Math.random() < 0.12 ? 'golden_apple' : 'cooked_porkchop');
  }
}
