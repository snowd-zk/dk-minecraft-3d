import * as THREE from 'three';
import type { ItemId, Vec3 } from '../core/contracts';
import { raycastVoxel } from '../engine/raycaster';
import type { ConsumeItem, HitSphere, MobEntity, MobUpdateContext } from './mobTypes';
import { above, box, distance, disposeObject, safeLanding, vector, visible } from './shared';

type ProjectileKind = 'arrow' | 'breath' | 'ender_pearl';
interface Projectile {
  kind: ProjectileKind;
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  damage: number;
  source: string;
  life: number;
}
interface Cloud {
  pos: Vec3;
  life: number;
  next: number;
}
function spheres(m: MobEntity): HitSphere[] {
  if (m.hitSpheres) return m.hitSpheres();
  const n = Math.max(1, Math.ceil(m.height / m.radius));
  const r = Math.min(m.radius, m.height / 2);
  return Array.from({ length: n }, (_, i) => ({
    ...above(m, r + (i * (m.height - 2 * r)) / Math.max(1, n - 1)),
    radius: r
  }));
}
function entry(ray: THREE.Ray, s: HitSphere) {
  const center = vector(s);
  if (ray.origin.distanceToSquared(center) <= s.radius ** 2) return 0;
  const hit = ray.intersectSphere(new THREE.Sphere(center, s.radius), new THREE.Vector3());
  return hit ? hit.distanceTo(ray.origin) : Infinity;
}
function trace(ctx: MobUpdateContext, ray: THREE.Ray, reach: number) {
  let nearest: MobEntity | undefined;
  let limit = raycastVoxel(ctx.world, ctx.blocks, ray.origin, ray.direction, reach).distance;
  for (const m of ctx.getMobsInRadius(ray.origin, reach + 10)) {
    for (const s of spheres(m)) {
      const t = entry(ray, s);
      if (t < limit) {
        limit = t;
        nearest = m;
      }
    }
  }
  return nearest;
}
export class CombatSystem {
  private shots = new Set<Projectile>();
  private clouds = new Set<Cloud>();
  constructor(
    private context: () => MobUpdateContext,
    private scene?: THREE.Object3D
  ) {}
  performMeleeAttack(origin: Vec3, dir: Vec3, heldItemId: ItemId | null = this.context().heldItemId) {
    const ctx = this.context(),
      ray = new THREE.Ray(vector(origin), vector(dir).normalize());
    if (!ray.direction.lengthSq()) return 0;
    const weapon = ctx.items.get(heldItemId ?? '');
    const sword = weapon?.toolKind === 'sword';
    const damage = weapon?.attackDamage ?? 1;
    const reach = 3.8;
    const primary = trace(ctx, ray, reach);
    if (weapon?.toolKind === 'shears' && primary?.type === 'sheep')
      return this.tryInteractMob(origin, dir, heldItemId, () => false) ? 1 : 0;
    ctx.eventBus.emit('sound:play', { kind: 'sword_swing' });
    if (sword) ctx.particles.spawnSwordArc(origin, Math.atan2(-dir.x, -dir.z));
    const hits = new Set<MobEntity>();
    if (primary) hits.add(primary);
    if (sword) {
      for (const m of ctx.getMobsInRadius(origin, reach + 10)) {
        if (m === primary) continue;
        for (const s of spheres(m)) {
          const v = vector(s).sub(origin),
            len = v.length();
          if (len > reach + s.radius || v.normalize().dot(ray.direction) < Math.cos(Math.PI / 3)) continue;
          if (Math.abs(v.y - ray.direction.y) * len > s.radius + 0.6) continue;
          if (visible(ctx, origin, s)) {
            hits.add(m);
            break;
          }
        }
      }
    }
    for (const m of hits) m.onHit({ ...ctx, damage, source: 'player' });
    return hits.size;
  }
  tryInteractMob(origin: Vec3, dir: Vec3, heldItemId: ItemId | null, consumeItem: ConsumeItem) {
    const ctx = this.context(),
      ray = new THREE.Ray(vector(origin), vector(dir).normalize());
    if (!ray.direction.lengthSq()) return false;
    return trace(ctx, ray, 4.5)?.onInteract?.({ ...ctx, heldItemId, consumeItem }) ?? false;
  }
  private launch(
    kind: ProjectileKind,
    origin: Vec3,
    velocity: THREE.Vector3,
    damage: number,
    source: string
  ) {
    if (!velocity.lengthSq()) return false;
    const mesh = new THREE.Group();
    mesh.name = kind;
    mesh.position.copy(origin);
    if (kind === 'arrow') {
      box(mesh, 0x965f30, 0.045, 0.045, 0.78);
      box(mesh, 0xced2d2, 0.095, 0.095, 0.14, 0, 0, 0.37);
      box(mesh, 0xfaf4e1, 0.15, 0.05, 0.17, 0, 0, -0.33);
      this.context().eventBus.emit('sound:play', { kind: 'bow' });
    } else {
      const pearl = kind === 'ender_pearl';
      const size = pearl ? 0.24 : 0.52;
      box(mesh, pearl ? 0x22b2a1 : 0xc044ed, size, size, size, 0, 0, 0, pearl ? 0x085456 : 0x9922e1);
    }
    mesh.lookAt(vector(origin).add(velocity));
    this.scene?.add(mesh);
    this.shots.add({ kind, mesh, velocity, damage, source, life: 8 });
    return true;
  }
  fireArrow(origin: Vec3, dir: Vec3, damage?: number) {
    const ctx = this.context();
    const weapon = ctx.heldItemId === 'crossbow' ? 'crossbow' : 'bow';
    damage ??= ctx.items.get(weapon)?.attackDamage ?? 5;
    return this.launch('arrow', origin, vector(dir).normalize().multiplyScalar(32), damage, 'player');
  }
  throwEnderPearl(origin: Vec3, dir: Vec3) {
    return this.launch('ender_pearl', origin, vector(dir).normalize().multiplyScalar(20), 0, 'player');
  }
  shoot(kind: 'arrow' | 'breath', origin: Vec3, target: Vec3, damage: number, source: string) {
    const v = vector(target).sub(origin);
    if (kind === 'arrow') v.y += 3 * (v.length() / 22) ** 2;
    return this.launch(
      kind,
      origin,
      v.normalize().multiplyScalar(kind === 'arrow' ? 22 : 14),
      damage,
      source
    );
  }
  private step(ctx: MobUpdateContext, shot: Projectile, dt: number) {
    const { kind, mesh, velocity, source, damage } = shot;
    const p = mesh.position;
    velocity.y -= dt * (kind === 'arrow' ? 6 : kind === 'breath' ? 0 : 14);
    const ray = new THREE.Ray(p, velocity.clone().normalize());
    const len = velocity.length() * dt;
    const hit = raycastVoxel(ctx.world, ctx.blocks, p, ray.direction, len);
    if (source === 'player' && kind === 'arrow') {
      const m = trace(ctx, ray, len);
      if (m) {
        m.onHit({ ...ctx, damage, source: 'arrow' });
        return true;
      }
    } else if (source !== 'player') {
      const player = ctx.player;
      const t = Math.min(...[0.37, 0.94, 1.48].map((y) => entry(ray, { ...above(player, y), radius: 0.4 })));
      if (t < hit.distance) {
        if (kind === 'arrow') {
          ctx.damagePlayer(damage, source);
          return true;
        }
        hit.hit = true;
        hit.distance = t;
      }
    }
    p.addScaledVector(ray.direction, hit.distance);
    if (!hit.hit) {
      if (kind === 'arrow') mesh.lookAt(p.clone().add(velocity));
      else mesh.rotation.y += dt * 6;
      return false;
    }
    if (kind === 'ender_pearl') {
      const landing = safeLanding(ctx, {
        x: p.x + hit.nx * 0.05,
        y: p.y + hit.ny * 0.05,
        z: p.z + hit.nz * 0.05
      });
      if (landing) {
        Object.assign(ctx.player, landing, {
          vx: 0,
          vy: 0,
          vz: 0,
          isGliding: false,
          inWater: false,
          inLava: false,
          onGround: true
        });
        ctx.particles.spawnBlockDebris(landing, '#27dac6');
        ctx.eventBus.emit('sound:play', { kind: 'enderman_teleport' });
      }
    } else if (kind === 'breath') {
      const pos = above(p, 0.08);
      for (let i = 0; i <= 16; i++) {
        const y = Math.floor(p.y) - i;
        if (ctx.blocks.isSolid(ctx.world.getBlock(Math.floor(p.x), y, Math.floor(p.z)))) {
          pos.y = y + 1.08;
          break;
        }
      }
      this.clouds.add({ pos, life: 5, next: 0 });
      ctx.particles.spawnDragonBreath(pos);
      if (distance(pos, ctx.player) < 3) ctx.damagePlayer(damage, source);
    }
    return true;
  }
  update(dt: number) {
    const ctx = this.context();
    for (const shot of this.shots) {
      let remaining = Math.min(dt, shot.life);
      shot.life -= dt;
      while (remaining > 0 && this.shots.has(shot)) {
        const step = Math.min(remaining, 1 / 30);
        if (this.step(ctx, shot, step)) {
          this.shots.delete(shot);
          disposeObject(shot.mesh);
          break;
        }
        remaining -= step;
      }
      if (shot.life <= 0 && this.shots.delete(shot)) disposeObject(shot.mesh);
    }
    for (const cloud of this.clouds) {
      if ((cloud.life -= dt) <= 0) {
        this.clouds.delete(cloud);
        continue;
      }
      if ((cloud.next -= dt) <= 0) {
        cloud.next = 0.2;
        ctx.particles.spawnDragonBreath(cloud.pos);
        if (distance(cloud.pos, ctx.player) < 3) ctx.damagePlayer(2, 'dragon_breath');
      }
    }
  }
  clearProjectiles() {
    for (const shot of this.shots) disposeObject(shot.mesh);
    this.shots.clear();
    this.clouds.clear();
  }
  dispose() {
    this.clearProjectiles();
  }
}
