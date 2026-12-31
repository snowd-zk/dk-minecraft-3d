import * as THREE from 'three';
import { CORE_BLOCKS as B, type BossBarState, type DimensionId, type Vec3 } from '../../core/contracts';
import type { HitSphere, MobData, MobHitContext, MobUpdateContext } from '../mobTypes';
import { BaseMob, above, box, distance, joint, vector } from '../shared';

export class EndCrystalEntity extends BaseMob {
  private gem = joint(this.mesh, 0, 0.9);
  readonly beam = box(this.mesh, 0xb851ff, 0.09, 0.09, 1, 0, 0, 0, 0x8e26e8);
  constructor(p: Vec3, dim: DimensionId) {
    super('end_crystal', p, dim, 1, 0.75, 1.8);
    this.floating = true;
    this.beam.visible = false;
    box(this.mesh, 0x302442, 1.2, 0.18, 1.2, 0, 0.09);
    box(this.gem, 0xff90ee, 0.62, 0.62, 0.62, 0, 0, 0, 0xd935ad);
    for (const size of [0.92, 1.17]) {
      const frame = box(this.gem, 0xffb9fb, size, size, size, 0, 0, 0, 0xd563bf);
      frame.material.wireframe = true;
      frame.rotation.y = size * 3;
    }
  }
  tether(target?: Vec3) {
    this.beam.visible = !!target && this.alive;
    if (!target) return;
    const dir = vector(target).sub(this).sub(this.gem.position);
    this.beam.scale.z = dir.length();
    this.beam.position.copy(this.gem.position).addScaledVector(dir, 0.5);
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  }
  hitSpheres() {
    return [{ ...above(this, this.gem.position.y), radius: 0.82 }];
  }
  protected think(ctx: MobUpdateContext) {
    this.gem.rotation.set(0.72, ctx.time * 1.65, 0.6);
    this.gem.position.y = 1 + 0.13 * Math.sin(ctx.time * 3);
  }
  protected died(ctx: MobHitContext) {
    this.tether();
    ctx.particles.spawnExplosion(above(this, 1));
    ctx.eventBus.emit('sound:play', { kind: 'explosion' });
  }
}

export function fountainBlocks(y: number) {
  const portal: Vec3[] = [];
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) if (x * x + z * z <= 5 && (x || z)) portal.push({ x, y, z });
  return { portal, egg: { x: 0, y: y + 4, z: 0 } };
}
const phases = ['orbit', 'dive', 'perch'];
const subtitles = ['상공 선회', '숨결 공격', '분수대 착륙'];
export class EnderDragonEntity extends BaseMob {
  readonly fountainY: number;
  phase: 1 | 2 | 3 = 1;
  private elapsed = 0;
  private angle = 0;
  private wings = [joint(this.mesh, -0.9, 0.5), joint(this.mesh, 0.9, 0.5)];
  private tips: THREE.Group[] = [];
  private neck = joint(this.mesh, 0, 0.3, 1.35);
  private head = joint(this.neck, 0, 0, 2.05);
  private tail: THREE.Group[] = [];
  private parts: [THREE.Object3D, number][] = [];
  private crystal?: EndCrystalEntity;
  constructor(p: Vec3, dim: DimensionId, data?: MobData) {
    super('ender_dragon', p, dim, 200, 2, 3);
    this.floating = true;
    this.fountainY = typeof data?.fountainY === 'number' ? data.fountainY : Math.floor(p.y) - 16;
    this.aiState = 'orbit';
    this.angle = Math.atan2(p.z, p.x);
    const hide = 0x241d32,
      horn = 0x796e89;
    box(this.mesh, hide, 2.3, 2.1, 3.6);
    box(this.neck, hide, 1.15, 1.14, 2, 0, 0, 0.9);
    box(this.head, hide, 1.8, 1.55, 1.73);
    box(this.head, 0x332740, 1.37, 0.65, 1.22, 0, -0.26, 1.02);
    this.parts.push([this.mesh, 1.75], [this.neck, 1.15], [this.head, 1.35]);
    for (const [i, s] of [-1, 1].entries()) {
      box(this.head, 0xed7dff, 0.54, 0.16, 0.09, s * 0.51, 0.15, 0.88, 0xc229ff);
      box(this.head, horn, 0.25, 0.67, 0.28, s * 0.58, 0.95, -0.47).rotation.x = -0.45;
      const wing = this.wings[i];
      box(wing, horn, 2.95, 0.25, 0.28, s * 1.45, 0, 0.5);
      box(wing, 0x403153, 2.9, 0.11, 2.48, s * 1.45, 0, -0.65);
      const tip = joint(wing, s * 2.85, 0, 0);
      this.tips.push(tip);
      box(tip, horn, 2.65, 0.18, 0.22, s * 1.31, 0, 0.48);
      for (let j = 0; j < 4; j++)
        box(tip, 0x54416a, 0.67, 0.095, 2.8 - j * 0.53, s * (0.33 + j * 0.65), 0, -0.9 + j * 0.265);
      this.parts.push(
        [tip, 1.55],
        [joint(tip, s * 1.65, 0, 0), 1.13],
        [joint(wing, s * 1.35, 0, -0.35), 1.38]
      );
      for (const z of [-1, 1]) box(this.mesh, hide, 0.45, 0.92, 0.67, s * 0.91, -1, z);
    }
    let parent = this.mesh;
    for (let i = 0; i < 6; i++) {
      const seg = joint(parent, 0, 0, i === 0 ? -1.65 : -0.86),
        w = 1.18 - i * 0.138;
      box(seg, hide, w, w, 1, 0, 0, -0.42);
      box(seg, horn, 0.16, 0.37, 0.29, 0, w * 0.54, -0.4);
      this.tail.push(seg);
      this.parts.push([seg, w * 0.78]);
      parent = seg;
    }
  }
  hitSpheres(): HitSphere[] {
    this.mesh.updateWorldMatrix(true, true);
    return this.parts.map(([obj, radius]) => ({
      ...above(obj.getWorldPosition(new THREE.Vector3()), 0),
      radius
    }));
  }
  /** Rebuild the encounter from known spires, including when loading a completed save. */
  static resummonDragon(ctx: MobUpdateContext, fountainY: number, crystals: Iterable<Vec3>) {
    const { world } = ctx;
    if (
      world.dimension !== 'end' ||
      ctx.getMobsInRadius({ x: 0, y: fountainY, z: 0 }, 128).some((m) => m.type === 'ender_dragon')
    )
      return null;
    const { portal, egg } = fountainBlocks(fountainY);
    for (const p of portal)
      if (world.getBlock(p.x, p.y, p.z) === B.END_PORTAL) world.setBlock(p.x, p.y, p.z, B.AIR);
    if (world.getBlock(0, egg.y, 0) === B.DRAGON_EGG) {
      world.setBlock(0, egg.y, 0, B.AIR);
      ctx.spawnDrop('dragon_egg', 1, egg, 'end');
    }
    for (const pos of crystals)
      if (!ctx.getMobsInRadius(pos, 0.1).some((m) => m.type === 'end_crystal'))
        ctx.spawnMob('end_crystal', pos, 'end');
    return ctx.spawnMob('ender_dragon', { x: 21, y: fountainY + 16, z: 0 }, 'end', { fountainY });
  }
  private bossBar(): BossBarState {
    return {
      visible: this.alive,
      title: '엔더드래곤',
      hp: this.hp,
      maxHp: this.maxHp,
      color: '#bc54ee',
      subtitle: subtitles[this.phase - 1]
    };
  }
  protected think(ctx: MobUpdateContext) {
    this.elapsed = (this.elapsed + ctx.dt) % 24;
    this.phase = this.elapsed < 11 ? 1 : this.elapsed < 18 ? 2 : 3;
    this.aiState = phases[this.phase - 1];
    const perched = this.phase === 3;
    this.angle += ctx.dt * (this.phase === 1 ? 0.42 : 0.22);
    const r = this.phase === 1 ? 21 : this.phase === 2 ? 10 : 0;
    const target = new THREE.Vector3(
      Math.cos(this.angle) * r,
      this.fountainY + (this.phase === 1 ? 16 + Math.sin(ctx.time) * 2 : perched ? 4 : 7),
      Math.sin(this.angle) * r
    );
    const delta = target.sub(this);
    const travel = Math.min(delta.length(), ctx.dt * (perched ? 12 : 10));
    const v = delta.normalize().multiplyScalar(travel);
    this.x += v.x;
    this.y += v.y;
    this.z += v.z;
    if (perched) {
      this.yaw = Math.atan2(ctx.player.x - this.x, ctx.player.z - this.z);
    } else if (travel > 0) this.yaw = Math.atan2(v.x, v.z);
    const beat = Math.sin(ctx.time * (perched ? 1.5 : 4));
    this.wings.forEach((w, i) => {
      w.rotation.z = (i ? 1 : -1) * (perched ? 0.36 + beat * 0.08 : beat * 0.68);
      this.tips[i].rotation.z = (i ? 1 : -1) * (0.24 * Math.cos(ctx.time * 4) - 0.26);
    });
    this.neck.rotation.x = perched ? 0.73 : 0.1 + Math.sin(ctx.time * 2) * 0.15;
    this.head.rotation.x = perched ? 0.35 : 0;
    this.tail.forEach((seg, i) => (seg.rotation.y = 0.17 * Math.sin(ctx.time * 3 - i * 0.7)));
    this.sync();
    let nearest: EndCrystalEntity | undefined;
    if (this.phase === 1) {
      for (const m of ctx.getMobsInRadius(this, 96))
        if (m instanceof EndCrystalEntity && (!nearest || distance(this, m) < distance(this, nearest)))
          nearest = m;
    }
    if (this.crystal !== nearest) this.crystal?.tether();
    this.crystal = nearest;
    if (nearest) {
      nearest.tether(this);
      this.hp = Math.min(this.maxHp, this.hp + ctx.dt * 3);
    }
    if (this.phase === 2 && this.cooldown <= 0 && ctx.difficulty !== 'peaceful') {
      const mouth = this.head.getWorldPosition(new THREE.Vector3());
      ctx.shoot('breath', mouth, above(ctx.player, 0.15), 4, this.type);
      ctx.eventBus.emit('sound:play', { kind: 'dragon_roar' });
      this.cooldown = 2.5;
    }
    ctx.eventBus.emit('bossbar:update', this.bossBar());
  }
  protected died(ctx: MobHitContext) {
    this.crystal?.tether();
    const { portal, egg } = fountainBlocks(this.fountainY);
    for (const p of portal) ctx.world.setBlock(p.x, p.y, p.z, B.END_PORTAL, 0, true);
    for (let y = this.fountainY; y < egg.y; y++) ctx.world.setBlock(0, y, 0, B.BEDROCK, 0, true);
    ctx.world.setBlock(0, egg.y, 0, B.DRAGON_EGG, 0, true);
    ctx.player.xp += 500;
    for (const color of ['#4ade80', '#facc15', '#e879f9'])
      ctx.particles.spawnBlockDebris(above(egg, 1), color, 36);
    ctx.eventBus.emit('sound:play', { kind: 'level_up' });
    ctx.eventBus.emit('bossbar:update', this.bossBar());
    ctx.eventBus.emit('dragon:defeated', egg);
  }
  dispose() {
    this.crystal?.tether();
    super.dispose();
  }
}
