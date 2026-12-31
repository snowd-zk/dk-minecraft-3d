import { CORE_BLOCKS as B, type DimensionId, type Vec3 } from '../../core/contracts';
import type { MobData, MobHitContext, MobInteractionContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, box, distance, eyes, joint, visible } from '../shared';

export const animals = {
  sheep: { name: '양', food: 'wheat', skin: 0xd8be9e, hp: 8, meat: 'raw_mutton' },
  pig: { name: '돼지', food: 'carrot', skin: 0xf6a3a8, hp: 10, meat: 'raw_porkchop' },
  cow: { name: '소', food: 'wheat', skin: 0x754f41, hp: 10, meat: 'raw_beef' },
  chicken: { name: '닭', food: 'wheat_seeds', skin: 0xf8f6e8, hp: 4, meat: 'raw_chicken' }
};
type Species = keyof typeof animals;
export class PassiveAnimal extends BaseMob {
  hasWool = false;
  loveTimer = 0;
  breedCooldown = 0;
  private flee = 0;
  private grazing = 0;
  private layIn = 0;
  private wings: ReturnType<typeof joint>[] = [];
  private wool = joint(this.mesh);
  private head = joint(this.mesh);
  constructor(
    readonly species: Species,
    p: Vec3,
    dimension: DimensionId,
    data?: MobData
  ) {
    const { skin, hp } = animals[species];
    const chicken = species === 'chicken';
    const scale = (data?.isBaby === true ? 0.52 : 1) * (chicken ? 0.72 : 1);
    super(species, p, dimension, hp, 0.48 * scale, (data?.isBaby ? 1.4 : 1.12) * scale);
    this.isBaby = data?.isBaby === true;
    this.mesh.scale.setScalar(scale);
    box(this.mesh, skin, 0.6, 0.52, 0.88, 0, 0.63, 0);
    this.head.position.set(0, this.isBaby ? 1.03 : 0.88, 0.49);
    if (this.isBaby) this.head.scale.setScalar(0.84 / 0.52);
    box(this.head, skin, 0.43, 0.42, 0.42);
    eyes(this.head, 0.14, 0.045, 0.213);
    if (species === 'sheep') {
      this.hasWool = data?.hasWool !== false;
      box(this.wool, 0xf9f8f3, 0.76, 0.68, 1.04, 0, 0.68, -0.04);
      box(this.wool, 0xe8e5df, 0.46, 0.25, 0.4, 0, 1.02, 0.42);
      box(this.head, 0xcaa193, 0.2, 0.11, 0.05, 0, -0.09, 0.22);
    } else if (chicken) {
      box(this.head, 0xffb21e, 0.22, 0.12, 0.17, 0, -0.055, 0.28);
      box(this.head, 0xc93322, 0.12, 0.14, 0.22, 0, 0.25, 0);
      this.terminalSpeed = 2.4;
      this.layIn = 90 + Math.random() * 60;
      for (const s of [-1, 1]) {
        const wing = joint(this.mesh, s * 0.33, 0.86, -0.06);
        this.wings.push(wing);
        box(wing, 0xe7e2d7, 0.12, 0.36, 0.58, 0, -0.18, 0);
      }
    } else {
      box(this.head, 0xf18f99, 0.27, 0.16, 0.1, 0, -0.09, 0.235);
      for (const s of [-1, 1]) {
        box(this.head, 0x763f44, 0.04, 0.05, 0.02, s * 0.065, -0.09, 0.29);
        if (species === 'cow') {
          box(this.head, 0xe8d6b7, 0.09, 0.19, 0.1, s * 0.21, 0.23, 0);
          box(this.mesh, 0xf7eee5, 0.62, 0.29, 0.32, 0, 0.75, s * 0.21);
        } else box(this.head, skin, 0.12, 0.14, 0.1, s * 0.15, 0.215, 0.02);
      }
    }
    this.wool.visible = this.hasWool;
    for (const z of chicken ? [0] : [-0.28, 0.28])
      for (const s of [-1, 1]) {
        const leg = joint(this.mesh, s * 0.19, 0.4, z);
        box(leg, chicken ? 0xe69c25 : skin, 0.14, 0.4, 0.14, 0, -0.2, 0);
        box(leg, chicken ? 0xffbf22 : 0x563c31, 0.145, 0.08, 0.16, 0, -0.36, 0.01);
        this.legs.push(leg);
      }
    if (this.legs.length === 4) [this.legs[2], this.legs[3]] = [this.legs[3], this.legs[2]];
  }
  onInteract(ctx: MobInteractionContext) {
    if (this.isBaby) return false;
    if (ctx.heldItemId === 'shears' && this.hasWool) {
      this.wool.visible = this.hasWool = false;
      this.grazing = 0;
      this.drop(ctx, 'wool_white', 3);
      ctx.eventBus.emit('sound:play', { kind: 'shear' });
      return true;
    }
    if (
      ctx.heldItemId !== animals[this.species].food ||
      this.loveTimer > 0 ||
      this.breedCooldown > 0 ||
      ctx.consumeItem(ctx.heldItemId, 1) === false
    )
      return false;
    this.loveTimer = 30;
    ctx.particles.spawnHearts(above(this, this.height));
    return true;
  }
  protected struck() {
    this.flee = 2.6;
    this.aiState = 'flee';
  }
  protected died(ctx: MobHitContext) {
    if (this.isBaby) return;
    if (this.hasWool) this.drop(ctx, 'wool_white', 2);
    this.drop(ctx, animals[this.species].meat);
    if (this.species === 'cow') this.drop(ctx, 'leather');
    if (this.species === 'chicken') this.drop(ctx, 'feather');
  }
  update(ctx: MobUpdateContext) {
    super.update(ctx);
    this.wings.forEach((wing, i) => {
      wing.rotation.z = this.vy < 0 ? (i ? 1 : -1) * (1.12 + 0.68 * Math.sin(ctx.time * 38)) : 0;
    });
  }
  protected think(ctx: MobUpdateContext) {
    this.loveTimer = Math.max(0, this.loveTimer - ctx.dt);
    this.breedCooldown = Math.max(0, this.breedCooldown - ctx.dt);
    if (this.species === 'chicken' && !this.isBaby && (this.layIn -= ctx.dt) <= 0) {
      this.drop(ctx, Math.random() < 0.8 ? 'egg' : 'feather');
      this.layIn = 90 + Math.random() * 60;
    }
    if (this.species === 'sheep' && !this.hasWool && this.flee <= 0 && !this.loveTimer) {
      const x = Math.floor(this.x),
        y = Math.floor(this.y - 0.01),
        z = Math.floor(this.z);
      if (ctx.world.getBlock(x, y, z) === B.GRASS) {
        this.aiState = 'eating';
        this.vx = this.vz = 0;
        this.grazing += ctx.dt;
        const tilt = Math.min(1, this.grazing * 4);
        this.head.rotation.x = tilt * (1.1 + 0.12 * Math.sin(ctx.time * 13));
        this.head.position.y = 0.88 - 0.53 * tilt;
        if (this.grazing < 1.6 - 1e-8) return;
        ctx.world.setBlock(x, y, z, B.DIRT);
        this.wool.visible = this.hasWool = true;
        ctx.particles.spawnBlockDebris(above(this, 0.12), '#85ab4b', 4);
      }
    }
    if (this.grazing) {
      this.grazing = 0;
      this.head.position.y = this.isBaby ? 1.03 : 0.88;
    }
    const mate =
      this.loveTimer > 0 &&
      ctx
        .getMobsInRadius(this, 8)
        .find(
          (m): m is PassiveAnimal =>
            m !== this && m instanceof PassiveAnimal && m.type === this.type && m.loveTimer > 0 && m.flee <= 0
        );
    if ((this.flee -= ctx.dt) > 0) {
      this.moveTo(ctx.player, -3.8);
      this.yaw += Math.PI;
    } else if (mate) {
      this.aiState = 'love';
      this.moveTo(mate, 1.8, 0.85);
      if (distance(this, mate) < 1.6 && visible(ctx, above(this, 0.45), above(mate, 0.45))) {
        this.loveTimer = mate.loveTimer = 0;
        this.breedCooldown = mate.breedCooldown = 60;
        const baby = ctx.spawnMob(this.type, above(this, 0), this.dimension, { isBaby: true });
        ctx.particles.spawnHearts(above(baby, baby.height));
        ctx.eventBus.emit('badge:unlocked', {
          key: 'baby_animal',
          title: '아기 동물 탄생',
          desc: '동물 두 마리에게 먹이를 주었다.'
        });
        ctx.eventBus.emit('codex:unlocked', { key: 'baby_animal' });
      }
    } else if (ctx.heldItemId === animals[this.species].food && distance(this, ctx.player) <= 9) {
      this.aiState = 'follow';
      this.moveTo(ctx.player, 2.2, 1.25);
    } else {
      this.aiState = 'idle';
      this.wander(ctx);
    }
    this.head.rotation.x = this.aiState === 'follow' ? -0.18 : Math.sin(ctx.time * 2) * 0.09;
  }
}
