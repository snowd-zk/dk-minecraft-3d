import { pivotHeight } from './playerPose';
import * as THREE from 'three';
import {
  CORE_BLOCKS as B,
  type CameraMode,
  type EventBus,
  type PlayerState,
  type Vec3,
  type WorldAccess
} from '../core/contracts';
import type { BlockRegistry } from '../core/registries';
import { shapeBoxes } from '../world/chunkMesher';
import { raycastVoxel } from './raycaster';
import type { ParticleSystem } from './particleSystem';

export interface PlayerInput {
  forward?: number;
  right?: number;
  jump?: boolean;
  sneak?: boolean;
  sprint?: boolean;
  rocket?: boolean;
  toggleFlight?: boolean;
}
export interface CameraFocus {
  point: THREE.Vector3;
  raiseForCloseTarget: boolean;
  virtual?: boolean;
}
interface Hooks {
  bus?: EventBus;
  particles?: ParticleSystem;
  consumeRocket?: () => boolean;
  cameraObstacles?: () => THREE.Box3[];
  voidRescueY?: number;
}
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
// Leave a little room beyond the 0.68 m visibility recovery threshold.
const minArm = 0.7;
const radius = 0.295,
  epsilon = 0.00001;
const lensOffsets = [
  [0, 0, 0],
  [0.11, 0, 0],
  [-0.11, 0, 0],
  [0, 0.11, 0],
  [0, -0.11, 0],
  [0, 0, 0.11],
  [0, 0, -0.11]
].map(([x, y, z]) => new THREE.Vector3(x, y, z));
export class PlayerController {
  private keys = new Set<string>();
  private prev: PlayerInput = {};
  private arm = 0;
  private cameraMode?: CameraMode;
  private cameraOffset = new THREE.Vector3();
  private jumpAge = 1;
  private drowningTime = 0;
  private detach?: () => void;
  constructor(
    readonly state: PlayerState,
    readonly world: WorldAccess & { readonly voidRescueY?: number },
    readonly blocks: BlockRegistry,
    private hooks: Hooks = {}
  ) {
    state.maxOxygen ??= 20;
    state.oxygen ??= state.maxOxygen;
  }
  attach(target: Window = window) {
    this.detach?.();
    const down = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))
      )
        return;
      if (!e.repeat && e.code === 'KeyF') this.boostRocket();
      if (!e.repeat && e.code === 'F5') {
        e.preventDefault();
        this.cycleCamera();
      }
      this.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const clear = () => this.keys.clear();
    const mouse = (e: MouseEvent) => {
      if (target.document.pointerLockElement) this.look(-e.movementX * 0.0022, -e.movementY * 0.0022);
    };
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', clear);
    target.addEventListener('mousemove', mouse);
    this.detach = () => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', clear);
      target.removeEventListener('mousemove', mouse);
      clear();
    };
    return this.detach;
  }
  private readInput(): PlayerInput {
    const held = (code: string) => this.keys.has(code);
    return {
      forward: +held('KeyW') - +held('KeyS'),
      right: +held('KeyD') - +held('KeyA'),
      jump: held('Space'),
      sneak: held('ShiftLeft') || held('ShiftRight'),
      sprint: held('ControlLeft')
    };
  }
  look(yawDelta: number, pitchDelta: number) {
    this.state.yaw += yawDelta;
    this.state.pitch = clamp(this.state.pitch + pitchDelta, -1.54, 1.54);
  }
  getLookDirection() {
    const { pitch: p, yaw: y } = this.state;
    return new THREE.Vector3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
  }
  getEyePosition() {
    const p = this.state;
    return new THREE.Vector3(p.x, p.y + (p.isGliding ? 0.58 : p.isSneaking ? 1.34 : 1.62), p.z);
  }
  cycleCamera(): CameraMode {
    const p = this.state;
    p.cameraMode =
      p.cameraMode === 'third_back'
        ? 'first_person'
        : p.cameraMode === 'first_person'
          ? 'third_front'
          : 'third_back';
    return p.cameraMode;
  }
  private get wings() {
    return this.state.equipment.elytraEquipped || this.state.equipment.chestplate === 'elytra';
  }
  boostRocket() {
    const p = this.state;
    if (!this.wings || p.inWater || p.inLava || p.rocketBoostTimer > 0) return false;
    if (p.gameMode === 'survival' && this.hooks.consumeRocket && !this.hooks.consumeRocket()) return false;
    p.isFlying = false;
    p.onGround = false;
    p.isGliding = true;
    p.rocketBoostTimer = 1.5;
    p.rocketFlight = true;
    p.vy = Math.max(5, p.vy);
    this.hooks.bus?.emit('sound:play', { kind: 'rocket' });
    return true;
  }
  private get height() {
    return this.state.isGliding ? 0.85 : this.state.isSneaking ? 1.5 : 1.8;
  }
  private collides(x: number, y: number, z: number, height = this.height) {
    for (let i = Math.floor(x - radius + epsilon); i <= Math.floor(x + radius - epsilon); i++)
      for (let k = Math.floor(z - radius + epsilon); k <= Math.floor(z + radius - epsilon); k++)
        for (let j = Math.floor(y + epsilon); j <= Math.floor(y + height - epsilon); j++) {
          const b = this.blocks.get(this.world.getBlock(i, j, k));
          if (!b.solid) continue;
          if (b.shape === 'cube' || b.shape === 'furnace') return true;
          for (const [a, h, c, d, t, f] of shapeBoxes(
            b,
            this.world.getMeta(i, j, k),
            this.world,
            i,
            j,
            k,
            this.blocks
          )) {
            if (
              x + radius > i + a + epsilon &&
              x - radius < i + d - epsilon &&
              y + height > j + h + epsilon &&
              y < j + t - epsilon &&
              z + radius > k + c + epsilon &&
              z - radius < k + f - epsilon
            )
              return true;
          }
        }
    return false;
  }
  private move(axis: 'x' | 'y' | 'z', amount: number) {
    const p = this.state;
    if (!amount) return;
    const start = p[axis],
      grounded = p.onGround;
    const test = (t: number) => {
      p[axis] = start + amount * t;
      return this.collides(p.x, p.y, p.z);
    };
    if (test(1)) {
      if (grounded && axis !== 'y' && !p.isFlying && !p.isGliding) {
        const y = p.y;
        for (let i = 1; i <= 10; i++) {
          const step = i / 16;
          if (this.collides(axis === 'x' ? start : p.x, y + step, axis === 'z' ? start : p.z)) break;
          if (!this.collides(p.x, y + step, p.z)) {
            p.y = y + step;
            return;
          }
        }
      }
      let min = 0,
        max = 1;
      for (let n = 0; n < 10; n++) {
        const t = (min + max) / 2;
        if (test(t)) max = t;
        else min = t;
      }
      p[axis] = start + amount * min;
      if (axis === 'y') {
        if (amount < 0) {
          p.onGround = true;
          p.isGliding = false;
          p.rocketBoostTimer = 0;
        }
        p.vy = 0;
      } else if (axis === 'x') p.vx = 0;
      else p.vz = 0;
    } else if (axis === 'y') p.onGround = false;
    if (axis !== 'y' && grounded && p.isSneaking && !p.isFlying && !this.collides(p.x, p.y - 0.56, p.z))
      p[axis] = start;
  }
  private glide(dt: number, forward: number, right: number) {
    const p = this.state;
    p.yaw -= right * 1.45 * dt;
    const d = this.getLookDirection(),
      speed = Math.hypot(p.vx, p.vz),
      pull = Math.max(0, d.y),
      dive = Math.max(0, -d.y);
    if (p.rocketBoostTimer > 0) {
      const a = 1 - Math.exp(-7.5 * dt);
      p.vx += (d.x * 21.5 - p.vx) * a;
      p.vz += (d.z * 21.5 - p.vz) * a;
      p.vy += (d.y * 21.5 + 1.8 - p.vy) * a;
      p.rocketBoostTimer = Math.max(0, p.rocketBoostTimer - dt);
      this.hooks.particles?.spawnRocketTrail({ x: p.x - d.x * 0.6, y: p.y + 0.4, z: p.z - d.z * 0.6 });
      return;
    }
    p.vy += (-21 * (0.22 + 0.78 * d.y * d.y) + speed * pull * 2.15) * dt;
    p.vy *= Math.exp(-0.9 * dt);
    const h = Math.max(speed * (1 - 0.16 * dt), 7.2 + Math.max(0, forward) * 3.8),
      turn = 1 - Math.exp(-4.8 * dt);
    const bleed = 1 - 0.85 * dt * pull;
    p.vx = (p.vx * (1 - turn) - Math.sin(p.yaw) * (h * turn + 22 * dive * dt)) * bleed;
    p.vz = (p.vz * (1 - turn) - Math.cos(p.yaw) * (h * turn + 22 * dive * dt)) * bleed;
  }
  private breathe(dt: number) {
    const p = this.state;
    const eye = this.getEyePosition();
    p.submerged = this.world.getBlock(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z)) === B.WATER;
    const max = p.maxOxygen ?? 20;
    const oxygen = clamp(p.oxygen ?? max, 0, max);
    if (!p.submerged || p.gameMode !== 'survival' || p.difficulty === 'peaceful') {
      p.oxygen = Math.min(max, oxygen + dt * 8);
      this.drowningTime = 0;
      return;
    }
    const protection = Math.max(0, p.waterBreathingTimer ?? 0);
    if (protection > 0) this.drowningTime = 0;
    if (protection > 0 && protection >= dt - 1e-8) return;
    const elapsed = dt - protection;
    const rate = (p.difficulty === 'hard' ? 1.35 : 1) / (p.equipment.helmet === 'turtle_helmet' ? 3 : 1);
    const remaining = oxygen - elapsed * rate;
    p.oxygen = remaining < 1e-8 ? 0 : remaining;
    // Only the fraction of the frame spent without oxygen counts towards damage.
    this.drowningTime = p.oxygen > 0 ? 0 : this.drowningTime + Math.max(0, -remaining / rate);
    if (this.drowningTime >= 1 - 1e-8 && p.hp > 0) {
      this.drowningTime = Math.max(0, this.drowningTime - 1);
      p.hp = Math.max(0, p.hp - 2);
      this.hooks.bus?.emit('player:damaged', { amount: 2, source: 'drowning' });
    }
  }
  private environment(dt: number) {
    const p = this.state;
    const wasInWater = p.inWater;
    let surface = -Infinity;
    p.inWater = p.inLava = false;
    let damage = 0,
      source = '';
    // A swept collision can stop up to 0.16 / 1024 m short of a solid face.
    const contact = radius + 0.0002;
    for (let i = Math.floor(p.x - contact); i <= Math.floor(p.x + contact); i++)
      for (let k = Math.floor(p.z - contact); k <= Math.floor(p.z + contact); k++)
        for (let j = Math.floor(p.y - 0.025); j <= Math.floor(p.y + this.height - 0.05); j++) {
          const b = this.blocks.get(this.world.getBlock(i, j, k));
          if (b.key !== 'cactus_block' &&
              (i > p.x + radius || i + 1 <= p.x - radius || k > p.z + radius || k + 1 <= p.z - radius))
            continue;
          if (b.id === B.LAVA) p.inLava = true;
          if (b.id === B.WATER) {
            p.inWater = true;
            if (p.inBoat) surface = Math.max(surface, j + (14 - (this.world.getMeta(i, j, k) & 7)) / 16);
          }
          if ((p.fireResistanceTimer ?? 0) > 0 && (b.id === B.LAVA || b.id === B.MAGMA_BLOCK)) continue;
          if ((b.contactDamage ?? 0) > damage) {
            damage = b.contactDamage!;
            source = b.key;
          }
        }
    if (p.inWater && !wasInWater) {
      this.hooks.particles?.spawnWaterSplash(p);
      this.hooks.bus?.emit('sound:play', { kind: 'splash' });
    }
    p.hurtCooldown = Math.max(0, p.hurtCooldown - dt);
    if (damage && p.hurtCooldown <= 0 && p.gameMode === 'survival') {
      if ((p.regenTimer ?? 0) > 0) damage *= 0.5;
      p.hp = Math.max(0, p.hp - damage * 0.5);
      p.hurtCooldown = 0.5;
      this.hooks.bus?.emit('player:damaged', { amount: damage * 0.5, source });
    }
    if (p.inWater || p.inLava || !this.wings) {
      p.isGliding = false;
      p.rocketBoostTimer = 0;
    }
    return surface;
  }
  update(delta: number, input: PlayerInput = this.readInput()) {
    const p = this.state,
      dt = clamp(delta, 0, 0.15);
    if (!dt) return;
    const surface = this.environment(dt);
    if (p.inBoat && (!p.inWater || p.inLava || input.jump || input.sneak || input.toggleFlight)) {
      p.inBoat = false;
      this.hooks.bus?.emit('boat:toggled', { inBoat: false });
    }
    if (p.inBoat) p.isFlying = false;
    this.jumpAge += dt;
    const jump = input.jump && !this.prev.jump,
      liquid = p.inWater || p.inLava;
    if (p.gameMode !== 'creative') p.isFlying = false;
    else if ((input.toggleFlight && !this.prev.toggleFlight) || (jump && this.jumpAge < 0.3)) {
      p.isFlying = !p.isFlying;
      p.vy = 0;
      p.isGliding = false;
      p.onGround = false;
      p.rocketBoostTimer = 0;
    }
    if (jump) {
      this.jumpAge = 0;
      if (p.onGround && !p.isFlying) {
        p.vy = 7.7;
        p.onGround = false;
      } else if (!p.isFlying && this.wings && !liquid) {
        p.isGliding = !p.isGliding;
        p.rocketBoostTimer = 0;
        if (p.isGliding) this.hooks.bus?.emit('sound:play', { kind: 'elytra' });
      }
    }
    if (input.rocket && !this.prev.rocket) this.boostRocket();
    this.prev = { ...input };
    p.isSneaking = (!!input.sneak && !p.isFlying) || (p.isSneaking && this.collides(p.x, p.y, p.z, 1.8));
    const f = clamp(input.forward ?? 0, -1, 1),
      r = clamp(input.right ?? 0, -1, 1);
    if (p.isGliding) this.glide(dt, f, r);
    else {
      const floor = this.blocks.get(
        this.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.025), Math.floor(p.z))
      );
      const walking = !liquid && !p.isFlying && floor.solid;
      const onIce = walking && floor.key.includes('ice');
      const terrain =
        walking && floor.id === B.SOUL_SAND ? (p.equipment.boots === 'netherite_boots' ? 0.95 : 0.62) : 1;
      const baseSpeed = p.isFlying
        ? 10
        : p.inLava
          ? 1.4
          : p.inWater
            ? 2.7 * (p.inBoat ? 2.4 : 1)
            : p.isSneaking
              ? 1.55
              : input.sprint
                ? 6.7
                : 4.5;
      const speed =
        (baseSpeed * terrain * ((p.speedTimer ?? 0) > 0 ? 1.42 : 1)) / Math.max(1, Math.hypot(f, r));
      const friction = onIce ? (f || r ? 4 : 0.85) : p.onGround ? 23 : 9;
      const a = 1 - Math.exp(-friction * dt),
        s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      p.vx += ((r * c - f * s) * speed - p.vx) * a;
      p.vz += ((-f * c - r * s) * speed - p.vz) * a;
      if (p.isFlying) p.vy += (9 * (Number(!!input.jump) - Number(!!input.sneak)) - p.vy) * a;
      else if (p.inBoat) {
        p.onGround = false;
        p.vy = clamp(((surface - p.y) * (1 - Math.exp(-10 * dt))) / dt, -4, 5);
      } else if (liquid) p.vy += ((input.jump ? 3 : input.sneak ? -3 : -0.85) - p.vy) * a;
      else if (
        this.blocks.isClimbable(this.world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z)))
      )
        p.vy = input.jump || f > 0 ? 3 : input.sneak ? 0 : -1.5;
      else p.vy = Math.max(-46, p.vy - 22 * dt);
    }
    const steps = Math.max(
      1,
      Math.ceil((Math.max(Math.abs(p.vx), Math.abs(p.vy), Math.abs(p.vz)) * dt) / 0.16)
    );
    for (let i = 0; i < steps; i++) {
      this.move('x', (p.vx * dt) / steps);
      this.move('z', (p.vz * dt) / steps);
      this.move('y', (p.vy * dt) / steps);
    }
    this.breathe(dt);
    for (const key of [
      'waterBreathingTimer',
      'fireResistanceTimer',
      'nightVisionTimer',
      'speedTimer'
    ] as const) {
      const time = (p[key] ?? 0) - dt;
      p[key] = time < 1e-8 ? 0 : time;
    }
    const rescueY = this.hooks.voidRescueY ?? this.world.voidRescueY ?? -5;
    if (p.y < rescueY) {
      let ground = this.world.getSurfaceY(p.x, p.z);
      if (ground + 1 < rescueY && p.spawnPoint.dimension !== this.world.dimension && this.hooks.bus) {
        // The End has no ground between islands. Return to its default island
        // instead of repeatedly launching from below the rescue threshold.
        this.hooks.bus.emit('dimension:request_travel', { targetDimension: this.world.dimension });
        return;
      }
      if ((ground < 0 || ground + 1 < rescueY) && p.spawnPoint.dimension === this.world.dimension) {
        p.x = p.spawnPoint.x;
        p.z = p.spawnPoint.z;
        ground = p.spawnPoint.y - 1;
        this.world.ensureChunksAround(p.x, p.z, 1);
      }
      p.y = Math.max(4, ground + 2);
      p.vx = p.vz = 0;
      p.vy = 10;
      p.onGround = false;
      p.isGliding = this.wings;
      p.rocketBoostTimer = this.wings ? 0.85 : 0;
      p.pitch = Math.max(0.36, p.pitch);
    }
  }
  // Sweep the lens as well as its center. Every shoulder and transition uses the
  // same collision volume, so sliding around a corner can't put the lens inside it.
  private cameraLimit(eye: THREE.Vector3, boom: THREE.Vector3, range: number) {
    let limit = range;
    const start = new THREE.Vector3();
    for (const offset of lensOffsets) {
      start.copy(eye).add(offset);
      const hit = raycastVoxel(this.world, this.blocks, start, boom, limit + 0.09, { solidOnly: true });
      if (hit.hit) limit = Math.min(limit, Math.max(0.02, hit.distance - 0.09));
    }
    return limit;
  }

  private thirdPerson(camera: THREE.PerspectiveCamera, dt: number, focus?: CameraFocus) {
    const p = this.state,
      eye = this.getEyePosition(),
      dir = this.getLookDirection();
    const back = p.cameraMode === 'third_back';
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const up = new THREE.Vector3().crossVectors(right, dir);
    // The pitched up vector belongs only to the boom. At a pole the projected
    // world up vanishes, so use the yaw axis to define the horizon there.
    const lensUp = (forward: THREE.Vector3) => {
      if (Math.abs(forward.y) <= 0.998) return WORLD_UP;
      const horizontal = forward.clone().cross(WORLD_UP);
      if (horizontal.lengthSq() < 1e-20) horizontal.copy(right).multiplyScalar(back ? 1 : -1);
      return horizontal.normalize().cross(forward);
    };
    const axis = dir.clone().multiplyScalar(back ? -1 : 1);
    const torso = new THREE.Vector3(p.x, p.y + pivotHeight(p), p.z);
    const obstacles = this.hooks.cameraObstacles?.() ?? [];
    const center = eye.clone().lerp(torso, 0.5);
    const ray = new THREE.Ray(torso);
    const point = new THREE.Vector3();
    let target = back && focus ? focus.point : center;
    // Match lookAt's basis. Include the body's actual pivot, with room below
    // it for the belt and touch controls. A negative depth cannot be fixed by FOV.
    const framing = (position: THREE.Vector3, sight: THREE.Vector3) => {
      const forward = sight.clone().normalize();
      const horizontal = forward.clone().cross(lensUp(forward)).normalize();
      const vertical = horizontal.clone().cross(forward);
      const slope = (point: THREE.Vector3, margin: number) => {
        const delta = point.clone().sub(position);
        const depth = delta.dot(forward);
        if (depth <= camera.near + 0.08) return Infinity;
        return (
          Math.max(Math.abs(delta.dot(horizontal)) / camera.aspect, Math.abs(delta.dot(vertical))) /
          (depth * margin)
        );
      };
      return Math.max(slope(eye, 0.78), slope(torso, camera.aspect < 0.85 ? 0.47 : 0.57));
    };
    const range = p.isGliding ? 4.55 : 3.45;
    const reach = eye.distanceTo(target);
    // Work in look space so the spring follows yaw and pitch without input lag.
    const probe = (offset: THREE.Vector3, maxLength = range) => {
      const boom = axis
        .clone()
        .multiplyScalar(offset.z)
        .addScaledVector(right, offset.x)
        .addScaledVector(up, offset.y)
        .normalize();
      // At the pitch limit a straight downward arm would run through the torso.
      boom.y = Math.max(boom.y, -Math.hypot(boom.x, boom.z));
      boom.normalize();
      const limit = this.cameraLimit(eye, boom, maxLength);
      let length = this.arm
        ? Math.min(limit, Math.max(minArm, THREE.MathUtils.damp(this.arm, limit, 11, dt)))
        : limit;
      const position = eye.clone().addScaledVector(boom, length);
      const sight = target.clone().sub(position);
      let slope = framing(position, sight);
      // Damping can leave the torso behind the near plane even though the
      // destination is safe. Move out immediately when that improves framing.
      if (slope > 1 && length < limit) {
        const end = eye.clone().addScaledVector(boom, limit);
        const endSlope = framing(end, target.clone().sub(end));
        if (endSlope < slope) {
          length = limit;
          position.copy(end);
          sight.subVectors(target, end);
          slope = endSlope;
        }
      }
      const bodyRay = torso.clone().sub(position);
      const bodyClear =
        Number.isFinite(slope) &&
        !raycastVoxel(this.world, this.blocks, position, bodyRay, bodyRay.length(), { solidOnly: true }).hit;
      // Prefer a clear shoulder without letting a crowd force first person.
      ray.direction.copy(bodyRay).normalize().negate();
      const obscured = obstacles.some(
        (box) => ray.intersectBox(box, point) && point.distanceToSquared(torso) < bodyRay.lengthSq()
      );
      // Stop just before the eye-ray hit face, including for block edges and mobs.
      const clear =
        !back ||
        !focus ||
        !raycastVoxel(this.world, this.blocks, position, sight, sight.length() - 1e-5, { solidOnly: true })
          .hit;
      // In look space the helmet is roughly a 0.60 m cube. Test the line at
      // its front face so easing into a near target doesn't cross the helmet.
      const span = length * Math.max(Math.abs(offset.x), Math.abs(offset.y));
      const clearsHelmet = span * (reach - 0.3) > 0.3 * (reach + length * offset.z);
      return { offset, limit, length, position, clear, clearsHelmet, bodyClear, obscured, slope };
    };

    const down = THREE.MathUtils.smoothstep(-p.pitch, 0.35, 1.1);
    const near = focus?.raiseForCloseTarget ? 1 - THREE.MathUtils.smoothstep(reach, 0.45, 1.45) : 0;
    const side = back && focus ? Math.min(0.44, 0.3 * camera.aspect) + 0.26 * down : 0;
    const lift = back && focus ? (camera.aspect < 0.85 ? 0.4 : 0.24) + 0.4 * down + 2.05 * near : 0;
    const shoulder = (x: number, y: number, z = 1) => new THREE.Vector3(x, y, z).normalize();
    let best = probe(shoulder(side, lift));
    // Prefer a smaller shoulder and then an overhead view to zooming into a wall.
    const usable = (c: typeof best) => c.bodyClear && c.length >= minArm;
    const preferred = (c: typeof best) => usable(c) && c.clear && !c.obscured;
    const choose = (c: typeof best) => {
      if (!c.bodyClear) return;
      if (usable(c) !== usable(best)) {
        if (usable(c)) best = c;
        return;
      }
      if (preferred(c) !== preferred(best)) {
        if (preferred(c)) best = c;
        return;
      }
      if ((c.slope <= 1) !== (best.slope <= 1)) {
        if (c.slope <= 1) best = c;
        return;
      }
      // Avoid an extreme wide angle when a comparable, clearer view exists.
      const score = (v: typeof best) => v.limit / Math.max(1, v.slope);
      if (!best.bodyClear || score(c) > score(best) + 0.05) best = c;
    };
    const consider = (offset: THREE.Vector3) => {
      if (preferred(best) && best.limit >= range && best.slope <= 1) return;
      const candidate = probe(offset);
      choose(candidate);
      // A long corridor sightline can hit a ledge the shorter eye ray misses.
      if (!preferred(best) && candidate.length > minArm) choose(probe(offset, minArm));
    };
    if (back && focus && (!preferred(best) || best.limit < range || best.slope > 1)) {
      consider(shoulder(side * 0.45, lift + 0.12));
      consider(shoulder(0, lift + 0.26));
      consider(shoulder(-side, lift));
      if (near > 0) {
        consider(shoulder(lift, 0));
        consider(shoulder(-lift, 0));
      }
      consider(shoulder(side, 0));
      consider(shoulder(-side, 0));
      consider(shoulder(0, 0));
    }
    // Looking up or down in a one-block-wide passage can leave only the
    // world-aligned corridor open, diagonally between the look-space probes.
    const tryCorridor = () => {
      for (const component of ['x', 'z', 'y'] as const) {
        const sign = axis[component] < 0 ? -1 : 1;
        if (component === 'y' && sign < 0) continue;
        consider(shoulder(right[component] * sign, up[component] * sign, axis[component] * sign));
      }
    };
    // For a centered view, slide along the wall before swinging around it.
    if (!focus && !usable(best)) tryCorridor();
    // Against a wall or under a low ceiling, try the free directions around
    // the head before allowing the boom to collapse into the helmet.
    for (const slope of [0.7, 1.1, 1.8, 3, 6]) {
      if (preferred(best) && best.limit >= 1.5 && best.slope <= 1) break;
      if (camera.aspect < 1) consider(shoulder(0, slope));
      consider(shoulder(slope, 0));
      consider(shoulder(-slope, 0));
      if (camera.aspect >= 1) consider(shoulder(0, slope));
    }
    if (!preferred(best) || best.limit < 1.5 || best.slope > 1) tryCorridor();
    const tryBothEnds = () => {
      for (const sign of [-1, 1]) {
        for (const component of ['x', 'z'] as const) {
          consider(shoulder(right[component] * sign, up[component] * sign, axis[component] * sign));
        }
      }
    };
    if (best.slope > 1) tryBothEnds();

    // At the end of a covered passage the only free side may be in front
    // of the player. Look back at the body if the aim point is behind the lens.
    if (!usable(best)) {
      const original = target;
      const previous = best;
      target = center;
      tryBothEnds();
      if (!usable(best)) {
        best = previous;
        target = original;
      }
    }
    if (this.arm) {
      const offset = this.cameraOffset
        .clone()
        .lerp(best.offset, 1 - Math.exp(-14 * dt))
        .normalize();
      for (let i = 0; i < 4 && offset.distanceToSquared(best.offset) > 1e-6; i++) {
        const slide = probe(offset, best.limit);
        // Slide as far as possible without crossing a wall or losing the target.
        if (
          slide.clear &&
          slide.bodyClear &&
          !slide.obscured &&
          slide.slope <= Math.max(1, best.slope) &&
          slide.length >= Math.min(minArm, best.length) &&
          slide.length >= best.length - 0.05 &&
          (!best.clearsHelmet || slide.clearsHelmet)
        ) {
          best = slide;
          break;
        }
        offset.lerp(best.offset, 0.5).normalize();
      }
    }
    // With no interactable target, move the convergence point along the
    // eye ray instead of using a near-180° lens beside a wall. Never move
    // a real block or mob off the crosshair.
    if (focus?.virtual && target === focus.point && best.slope > 1) {
      const candidate = new THREE.Vector3();
      const sight = new THREE.Vector3();
      for (let distance = reach * 0.8; distance >= 0.5; distance *= 0.8) {
        candidate.copy(eye).addScaledVector(dir, distance);
        sight.subVectors(candidate, best.position);
        const slope = framing(best.position, sight);
        if (slope >= best.slope) continue;
        if (
          raycastVoxel(this.world, this.blocks, best.position, sight, sight.length(), { solidOnly: true }).hit
        )
          continue;
        target = candidate.clone();
        best.slope = slope;
        if (slope <= 1) break;
      }
    }
    this.cameraOffset.copy(best.offset);
    this.arm = best.length;
    camera.position.copy(best.position);
    camera.up.copy(lensUp(target.clone().sub(camera.position).normalize()));
    camera.lookAt(target);
    camera.up.set(0, 1, 0);
    return Number.isFinite(best.slope) ? THREE.MathUtils.radToDeg(2 * Math.atan(best.slope)) : 72;
  }

  resetCamera() {
    this.cameraMode = undefined;
    this.arm = 0;
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt = 1 / 60, focus?: CameraFocus) {
    const p = this.state;
    if (this.cameraMode !== p.cameraMode) {
      this.arm = 0;
      camera.fov = 72;
      this.cameraMode = p.cameraMode;
    }
    let minFov = 0;
    if (p.cameraMode === 'first_person') {
      camera.position.copy(this.getEyePosition());
      camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
    } else {
      minFov = this.thirdPerson(camera, dt, focus);
    }
    camera.fov = THREE.MathUtils.damp(
      camera.fov,
      72 + (p.isGliding ? Math.min(15, 0.58 * Math.hypot(p.vx, p.vy, p.vz)) : 0),
      7,
      dt
    );
    // Ease the last few degrees toward a 90° ceiling.
    const bounded = minFov <= 86 ? minFov : 86 + 4 * Math.tanh((minFov - 86) / 4);
    camera.fov = Math.max(camera.fov, bounded);
    camera.updateProjectionMatrix();
  }
  dispose() {
    this.detach?.();
  }
}
