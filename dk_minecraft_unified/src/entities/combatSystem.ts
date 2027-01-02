import * as THREE from 'three';
import type { ItemId, Vec3, WeatherKind, PlayerState } from '../core/contracts';
import { raycastVoxel } from '../engine/raycaster';
import type { ConsumeItem, HitSphere, MobEntity, MobUpdateContext } from './mobTypes';
import { Enderman } from './mobs/enderman';
import { above, box, distance, disposeObject, safeLanding, vector, visible } from './shared';

type RangedKind = Parameters<MobUpdateContext['shoot']>[0];
type ProjectileKind = RangedKind | 'ender_pearl' | 'trident';
const gravity: Record<ProjectileKind, number> = {
  arrow: 6,
  breath: 0,
  ender_pearl: 14,
  trident: 3,
  snowball: 8,
  fireball: 0
};
const snowWeak = new Set(['magma_cube', 'enderman', 'ghast']);
interface Projectile {
  kind: ProjectileKind;
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  damage: number;
  source: string;
  life: number;
  trident?: { storm: boolean; hit: Set<MobEntity>; outbound: number };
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
function entry(ray: THREE.Ray, s: HitSphere, radius = s.radius) {
  const center = vector(s);
  if (ray.origin.distanceToSquared(center) <= radius ** 2) return 0;
  const hit = ray.intersectSphere(new THREE.Sphere(center, radius), new THREE.Vector3());
  return hit ? hit.distanceTo(ray.origin) : Infinity;
}

export const MELEE_REACH = 4.2;
const MELEE_PAD = 0.22;
type CameraRay = { origin: Vec3; dir: Vec3 };

// Use the player's horizontal heading even when the shoulder camera looks down or back.
function behind(eye: Vec3, dir: Vec3, point: Vec3) {
  return (point.x - eye.x) * dir.x + (point.z - eye.z) * dir.z < -1e-8;
}

function reachable(ctx: MobUpdateContext, eye: Vec3, dir: Vec3, m: MobEntity, reach: number) {
  if (!m.alive || m.hp <= 0 || m.dimension !== ctx.world.dimension) return false;
  // Dragon parts can be within reach even when the body is several blocks away.
  if (m.hitSpheres)
    return m
      .hitSpheres()
      .some((s) => !behind(eye, dir, s) && distance(eye, s) <= reach + s.radius && visible(ctx, eye, s));
  if (behind(eye, dir, m)) return false;
  const y = THREE.MathUtils.clamp(eye.y, m.y + 0.05, m.y + m.height - 0.05);
  const body = { x: m.x, y, z: m.z };
  return distance(eye, body) <= reach + m.radius && visible(ctx, eye, body);
}

function trace(
  ctx: MobUpdateContext,
  ray: THREE.Ray,
  reach: number,
  melee?: { eye: Vec3; dir: Vec3; pad: number; camera: boolean },
  eligible?: (m: MobEntity) => boolean
) {
  if (!ray.direction.lengthSq()) return;
  const range = reach + (melee ? distance(melee.eye, ray.origin) : 0);
  const wall = raycastVoxel(ctx.world, ctx.blocks, ray.origin, ray.direction, range, { solidOnly: !!melee });
  let best: { mob: MobEntity; distance: number; padded: boolean } | undefined;
  for (const m of ctx.getMobsInRadius(ray.origin, range + 10)) {
    if (eligible && !eligible(m)) continue;
    let exact = Infinity,
      padded = Infinity;
    for (const s of spheres(m)) {
      if (melee && behind(melee.eye, melee.dir, s)) continue;
      exact = Math.min(exact, entry(ray, s));
      if (melee?.pad && !m.hitSpheres) {
        const radius = Math.max(0.5, s.radius + melee.pad);
        padded = Math.min(padded, entry(ray, s, radius));
      }
    }
    // A glancing assist must never steal a direct hit on another mob.
    const assisted = exact > range || (wall.hit && exact >= wall.distance);
    const t = assisted ? padded : exact;
    if (t > range || (wall.hit && t >= wall.distance) || (melee?.camera && t <= 0)) continue;
    if (assisted && best && !best.padded) continue;
    if (best?.padded === assisted && best.distance <= t) continue;
    if (melee && !reachable(ctx, melee.eye, melee.dir, m, reach)) continue;
    best = { mob: m, distance: t, padded: assisted };
  }
  return best;
}

function bearing(origin: Vec3, dir: Vec3, m: Vec3) {
  const dx = m.x - origin.x,
    dz = m.z - origin.z;
  const len = Math.hypot(dx, dz);
  const horizontal = Math.hypot(dir.x, dir.z);
  const dot = len && horizontal ? (dx * dir.x + dz * dir.z) / (len * horizontal) : 0;
  return { len, dot };
}

function pointBlank(origin: Vec3, m: MobEntity, len: number, dot: number) {
  return (
    len <= 2.3 &&
    (dot >= 0.15 || (len <= 1.35 && dot >= -1e-8)) &&
    origin.y >= m.y - 0.5 &&
    origin.y <= m.y + m.height + 0.5
  );
}

function inSwordSweep(ctx: MobUpdateContext, origin: Vec3, dir: Vec3, m: MobEntity) {
  // Preserve per-part reach and visibility for the dragon and crystals.
  if (m.hitSpheres) {
    return m.hitSpheres().some((s) => {
      const v = vector(s).sub(origin),
        len = v.length();
      return (
        !behind(origin, dir, s) &&
        len <= MELEE_REACH + s.radius &&
        v.normalize().dot(dir) >= 0.5 &&
        Math.abs(v.y - dir.y) * len <= s.radius + 0.6 &&
        visible(ctx, origin, s)
      );
    });
  }
  const { len, dot } = bearing(origin, dir, m);
  const y = origin.y + (len * dir.y) / Math.max(0.001, Math.hypot(dir.x, dir.z));
  const inArc = dot >= (len < 2.2 ? 0.15 : 0.5) && y >= m.y - 0.6 && y <= m.y + m.height + 0.6;
  return (inArc || pointBlank(origin, m, len, dot)) && reachable(ctx, origin, dir, m, MELEE_REACH);
}

export class CombatSystem {
  private lastSweep?: { time: number; targets: Set<MobEntity> };
  private shots = new Set<Projectile>();
  private clouds = new Set<Cloud>();
  constructor(
    private context: () => MobUpdateContext,
    private scene?: THREE.Object3D
  ) {}
  targetRays(origin: Vec3, dir: Vec3, reach: number, cameraRay?: CameraRay, allowPadding = true) {
    const ctx = this.context();
    const pad = allowPadding ? MELEE_PAD : 0;
    const eye = trace(ctx, new THREE.Ray(vector(origin), vector(dir).normalize()), reach, {
      eye: origin,
      dir,
      pad,
      camera: false
    });
    const camera =
      cameraRay &&
      trace(ctx, new THREE.Ray(vector(cameraRay.origin), vector(cameraRay.dir).normalize()), reach, {
        eye: origin,
        dir,
        pad,
        camera: true
      });
    // Camera-only hits must not drive the next frame's shoulder convergence.
    const target = camera && (!camera.padded || !eye || eye.padded) ? camera : eye;
    return { mob: target?.mob, eyeDistance: eye?.distance };
  }
  findTargetMob(origin: Vec3, dir: Vec3, reach: number, cameraRay?: CameraRay) {
    return this.targetRays(origin, dir, reach, cameraRay).mob;
  }
  private resolveTarget(origin: Vec3, dir: Vec3, reach: number, target?: MobEntity, cameraRay?: CameraRay) {
    if (target && reachable(this.context(), origin, dir, target, reach)) return target;
    return this.findTargetMob(origin, dir, reach, cameraRay);
  }
  findPointBlankMob(origin: Vec3, dir: Vec3, maxDistance = 2.3) {
    const ctx = this.context();
    let nearest: MobEntity | undefined;
    for (const m of ctx.getMobsInRadius(origin, MELEE_REACH)) {
      const { len, dot } = bearing(origin, dir, m);
      if (
        len > maxDistance ||
        !pointBlank(origin, m, len, dot) ||
        !reachable(ctx, origin, dir, m, MELEE_REACH)
      )
        continue;
      maxDistance = len;
      nearest = m;
    }
    return nearest;
  }
  // Keep the last victims selectable during recoil, only while a sweep could still hit them.
  findFollowUp(origin: Vec3, dir: Vec3) {
    const ctx = this.context();
    if (!this.lastSweep) return;
    for (const m of ctx.getMobsInRadius(origin, MELEE_REACH + 10)) {
      if (this.lastSweep.targets.has(m) && inSwordSweep(ctx, origin, dir, m)) return m;
    }
  }
  performMeleeAttack(
    origin: Vec3,
    dir: Vec3,
    heldItemId: ItemId | null = this.context().heldItemId,
    options?: { primaryTarget?: MobEntity; cameraRay?: CameraRay }
  ) {
    const ctx = this.context(),
      direction = vector(dir).normalize();
    if (!direction.lengthSq()) return 0;
    const weapon = ctx.items.get(heldItemId ?? '');
    const sword = weapon?.toolKind === 'sword';
    const damage = weapon?.attackDamage ?? 1;
    const primary =
      this.resolveTarget(origin, dir, MELEE_REACH, options?.primaryTarget, options?.cameraRay) ??
      (sword ? this.findPointBlankMob(origin, dir) : undefined);
    if (weapon?.toolKind === 'shears' && primary?.type === 'sheep')
      return this.tryInteractMob(origin, dir, heldItemId, () => false, { targetMob: primary }) ? 1 : 0;
    ctx.eventBus.emit('sound:play', { kind: 'sword_swing' });
    if (sword) ctx.particles.spawnSwordArc(origin, Math.atan2(-dir.x, -dir.z));
    const hits = new Set<MobEntity>();
    if (primary) hits.add(primary);
    if (sword) {
      for (const m of ctx.getMobsInRadius(origin, MELEE_REACH + 10)) {
        if (m === primary) continue;
        if (inSwordSweep(ctx, origin, direction, m)) hits.add(m);
      }
    }
    if (sword && hits.size) this.lastSweep = { time: ctx.time, targets: hits };
    for (const m of hits) m.onHit({ ...ctx, damage, source: 'player' });
    return hits.size + Number(this.deflectFireball(origin, direction));
  }
  tryInteractMob(
    origin: Vec3,
    dir: Vec3,
    heldItemId: ItemId | null,
    consumeItem: ConsumeItem,
    options?: { targetMob?: MobEntity; cameraRay?: CameraRay }
  ) {
    const ctx = this.context();
    if (!vector(dir).lengthSq()) return false;
    const target = this.resolveTarget(origin, dir, 4.5, options?.targetMob, options?.cameraRay);
    return target?.onInteract?.({ ...ctx, heldItemId, consumeItem }) ?? false;
  }
  deflectFireball(origin: Vec3, dir: Vec3) {
    const ctx = this.context();
    const forward = vector(dir).normalize();
    let nearest: Projectile | undefined;
    let range = 4.5;
    for (const shot of this.shots) {
      if (shot.kind !== 'fireball' || shot.source === 'player') continue;
      const delta = shot.mesh.position.clone().sub(origin);
      if (
        delta.length() > range ||
        delta.dot(forward) <= 0 ||
        delta.dot(shot.velocity) >= 0 ||
        !visible(ctx, origin, shot.mesh.position)
      )
        continue;
      nearest = shot;
      range = delta.length();
    }
    if (!nearest) return false;
    nearest.source = 'player';
    nearest.damage = 30;
    nearest.velocity.copy(forward).multiplyScalar(24);
    nearest.life = 5;
    ctx.particles.spawnHitSparks(nearest.mesh.position);
    ctx.eventBus.emit('ghast:deflected', above(nearest.mesh.position, 0));
    ctx.eventBus.emit('sound:play', { kind: 'fireball' });
    return true;
  }
  throwTrident(origin: Vec3, dir: Vec3, weather: WeatherKind = 'clear') {
    return this.launch('trident', origin, vector(dir).normalize().multiplyScalar(32), 9, 'player', weather);
  }
  throwSnowball(origin: Vec3, dir: Vec3) {
    return this.launch('snowball', origin, vector(dir).normalize().multiplyScalar(23), 1, 'player');
  }
  riptideDash(player: PlayerState, dir: Vec3, weather: WeatherKind = 'clear') {
    if (!player.inWater && weather !== 'rain' && weather !== 'storm') return false;
    const ctx = this.context(),
      v = vector(dir).normalize();
    if (!v.lengthSq() || player.dimension !== ctx.world.dimension) return false;
    player.vx = v.x * 36;
    player.vy = v.y * 28 + 4;
    player.vz = v.z * 36;
    player.onGround = false;
    const start = above(player, 0.9);
    const ray = new THREE.Ray(vector(start), v);
    const reach = raycastVoxel(ctx.world, ctx.blocks, start, v, 4.5, { solidOnly: true }).distance;
    for (const m of ctx.getMobsInRadius(start, 10)) {
      if (
        spheres(m).some(
          (s) => !behind(start, v, s) && entry(ray, s, s.radius + 0.7) <= reach && visible(ctx, start, s)
        )
      )
        m.onHit({ ...ctx, damage: 9, source: 'player' });
    }
    ctx.particles.spawnWaterSplash(start);
    ctx.eventBus.emit('trident:riptide', above(player, 0));
    ctx.eventBus.emit('sound:play', { kind: 'trident_riptide' });
    return true;
  }
  private launch(
    kind: ProjectileKind,
    origin: Vec3,
    velocity: THREE.Vector3,
    damage: number,
    source: string,
    weather: WeatherKind = 'clear'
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
    } else if (kind === 'trident') {
      box(mesh, 0x207989, 0.075, 0.075, 1.6);
      box(mesh, 0x41dacb, 0.54, 0.09, 0.1, 0, 0, 0.67);
      for (const i of [-1, 0, 1])
        box(mesh, 0x81fff7, 0.064, 0.064, i ? 0.45 : 0.65, i * 0.24, 0, 0.89, 0x167475);
      this.context().eventBus.emit('sound:play', { kind: 'trident_throw' });
    } else if (kind === 'snowball') {
      box(mesh, 0xe6faff, 0.22, 0.22, 0.22);
    } else if (kind === 'fireball') {
      box(mesh, 0xff8724, 0.55, 0.55, 0.55, 0, 0, 0, 0xee4a09);
      box(mesh, 0xffda48, 0.46, 0.46, 0.64, 0, 0, 0, 0xf59118).rotation.x = Math.PI / 4;
      this.context().eventBus.emit('sound:play', { kind: 'fireball' });
    } else {
      const pearl = kind === 'ender_pearl';
      const size = pearl ? 0.24 : 0.52;
      box(mesh, pearl ? 0x22b2a1 : 0xc044ed, size, size, size, 0, 0, 0, pearl ? 0x085456 : 0x9922e1);
    }
    mesh.lookAt(vector(origin).add(velocity));
    this.scene?.add(mesh);
    const trident =
      kind === 'trident'
        ? { storm: weather === 'storm', hit: new Set<MobEntity>(), outbound: 1.6 }
        : undefined;
    this.shots.add({ kind, mesh, velocity, damage, source, life: 8, trident });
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
  shoot(kind: RangedKind, origin: Vec3, target: Vec3, damage: number, source: string) {
    const v = vector(target).sub(origin);
    const speed = { arrow: 22, breath: 14, fireball: 10, snowball: 23 }[kind];
    v.y += (gravity[kind] / 2) * (v.length() / speed) ** 2;
    return this.launch(kind, origin, v.normalize().multiplyScalar(speed), damage, source);
  }
  private step(ctx: MobUpdateContext, shot: Projectile, dt: number) {
    const { kind, mesh, velocity, source, damage } = shot;
    const p = mesh.position;
    if (shot.trident && shot.trident.outbound <= 0) {
      // Loyalty flies back through terrain without a second damage pass.
      const hand = vector(above(ctx.player, 1.25));
      if (p.distanceTo(hand) <= dt * 38 + 0.3) return true;
      mesh.lookAt(hand);
      p.addScaledVector(hand.sub(p).normalize(), dt * 38);
      return false;
    }
    velocity.y -= dt * gravity[kind];
    const ray = new THREE.Ray(p, velocity.clone().normalize());
    const len = velocity.length() * dt;
    const hit = raycastVoxel(ctx.world, ctx.blocks, p, ray.direction, len);
    if (shot.trident) {
      const t = shot.trident;
      t.outbound -= dt;
      // Keep a short piercing window after the first hit, counting each victim once.
      for (;;) {
        const victim = trace(ctx, ray, len, undefined, (m) => !t.hit.has(m))?.mob;
        if (!victim) break;
        t.hit.add(victim);
        if (t.storm) {
          ctx.particles.spawnLightningBolt(victim);
          ctx.eventBus.emit('sound:play', { kind: 'thunder' });
        }
        victim.onHit({ ...ctx, damage: damage + (t.storm ? 6 : 0), source: 'player' });
        t.outbound = Math.min(t.outbound, 0.18);
      }
      p.addScaledVector(ray.direction, hit.distance);
      mesh.lookAt(p.clone().add(velocity));
      if (hit.hit) {
        ctx.particles.spawnHitSparks(p);
        t.outbound = 0;
      }
      return false;
    }
    if (kind === 'snowball' || (kind === 'fireball' && source === 'player')) {
      const target = trace(ctx, ray, len, undefined, (m) => source === 'player' || ctx.isHostile(m.type));
      if (target) {
        const m = target.mob;
        hit.hit = true;
        hit.distance = target.distance;
        const bonus = kind === 'snowball' && snowWeak.has(m.type) ? 3 : 0;
        m.onHit({ ...ctx, damage: damage + bonus, source: source === 'player' ? 'player' : 'environment' });
        if (kind === 'snowball' && m.alive) m.knockback?.(ray.direction);
      }
    } else if (source === 'player' && kind === 'arrow') {
      const m = trace(ctx, ray, len)?.mob;
      if (m && !(m instanceof Enderman && m.dodgeArrow(ctx))) {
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
      if (kind === 'fireball') ctx.particles.spawnEmbers(p);
      if (kind === 'arrow') mesh.lookAt(p.clone().add(velocity));
      else mesh.rotation.y += dt * 6;
      return false;
    }
    if (kind === 'fireball') {
      ctx.particles.spawnExplosion(p);
      ctx.eventBus.emit('sound:play', { kind: 'explosion' });
      const chest = above(ctx.player, 1);
      if (
        source !== 'player' &&
        distance(chest, p) <= 3 &&
        visible(ctx, p.clone().addScaledVector(ray.direction, -0.01), chest)
      )
        ctx.damagePlayer(damage, source);
    } else if (kind === 'snowball') {
      ctx.particles.spawnBlockDebris(p, '#e0f9ff', 6);
    } else if (kind === 'ender_pearl') {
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
    if (this.lastSweep && ctx.time - this.lastSweep.time > 0.6) this.lastSweep = undefined;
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
  clearArrowsFrom(source: string) {
    for (const shot of this.shots) {
      if (shot.kind !== 'arrow' || shot.source !== source) continue;
      this.shots.delete(shot);
      disposeObject(shot.mesh);
    }
  }
  clearProjectiles() {
    for (const shot of this.shots) disposeObject(shot.mesh);
    this.lastSweep = undefined;
    this.shots.clear();
    this.clouds.clear();
  }
  dispose() {
    this.clearProjectiles();
  }
}
