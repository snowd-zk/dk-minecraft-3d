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
interface Hooks {
  bus?: EventBus;
  particles?: ParticleSystem;
  consumeRocket?: () => boolean;
  voidRescueY?: number;
}
const clamp = THREE.MathUtils.clamp;
const radius = 0.295,
  epsilon = 0.00001;
export class PlayerController {
  private keys = new Set<string>();
  private prev: PlayerInput = {};
  private arm = 0;
  private jumpAge = 1;
  private detach?: () => void;
  constructor(
    readonly state: PlayerState,
    readonly world: WorldAccess & { readonly voidRescueY?: number },
    readonly blocks: BlockRegistry,
    private hooks: Hooks = {}
  ) {}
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
      p.cameraMode === 'first_person'
        ? 'third_back'
        : p.cameraMode === 'third_back'
          ? 'third_front'
          : 'first_person';
    this.arm = 0;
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
  private environment(dt: number) {
    const p = this.state;
    p.inWater = p.inLava = false;
    let damage = 0,
      source = '';
    for (let i = Math.floor(p.x - radius); i <= Math.floor(p.x + radius); i++)
      for (let k = Math.floor(p.z - radius); k <= Math.floor(p.z + radius); k++)
        for (let j = Math.floor(p.y - 0.025); j <= Math.floor(p.y + this.height - 0.05); j++) {
          const b = this.blocks.get(this.world.getBlock(i, j, k));
          if (b.id === B.LAVA) p.inLava = true;
          if (b.id === B.WATER) p.inWater = true;
          if ((b.contactDamage ?? 0) > damage) {
            damage = b.contactDamage!;
            source = b.key;
          }
        }
    p.hurtCooldown = Math.max(0, p.hurtCooldown - dt);
    if (damage && p.hurtCooldown <= 0 && p.gameMode === 'survival') {
      p.hp = Math.max(0, p.hp - damage * 0.5);
      p.hurtCooldown = 0.5;
      this.hooks.bus?.emit('player:damaged', { amount: damage * 0.5, source });
    }
    if (p.inWater || p.inLava || !this.wings) {
      p.isGliding = false;
      p.rocketBoostTimer = 0;
    }
  }
  update(delta: number, input: PlayerInput = this.readInput()) {
    const p = this.state,
      dt = clamp(delta, 0, 0.15);
    if (!dt) return;
    this.environment(dt);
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
      const speed =
        (p.isFlying
          ? 10
          : p.inLava
            ? 1.4
            : p.inWater
              ? 2.7
              : p.isSneaking
                ? 1.55
                : input.sprint
                  ? 6.7
                  : 4.5) / Math.max(1, Math.hypot(f, r));
      const a = 1 - Math.exp(-(p.onGround ? 23 : 9) * dt),
        s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      p.vx += ((r * c - f * s) * speed - p.vx) * a;
      p.vz += ((-f * c - r * s) * speed - p.vz) * a;
      if (p.isFlying) p.vy += (9 * (Number(!!input.jump) - Number(!!input.sneak)) - p.vy) * a;
      else if (liquid) p.vy += ((input.jump ? 3 : input.sneak ? -3 : -0.85) - p.vy) * a;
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
    if (p.y < (this.hooks.voidRescueY ?? this.world.voidRescueY ?? -5)) {
      let ground = this.world.getSurfaceY(p.x, p.z);
      if (ground < 0 && p.spawnPoint.dimension === this.world.dimension) {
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
  updateCamera(camera: THREE.PerspectiveCamera, dt = 1 / 60) {
    const p = this.state,
      eye = this.getEyePosition(),
      dir = this.getLookDirection();
    if (p.cameraMode === 'first_person') {
      camera.position.copy(eye);
      camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      this.arm = 0;
    } else {
      const sign = p.cameraMode === 'third_back' ? -1 : 1;
      const boom = dir.clone().multiplyScalar(sign),
        range = p.isGliding ? 4.55 : 3.45;
      let limit = range;
      for (const [dx, dy, dz] of [
        [0, 0, 0],
        [0.14, 0, 0],
        [-0.14, 0, 0],
        [0, 0.14, 0],
        [0, -0.14, 0],
        [0, 0, 0.14],
        [0, 0, -0.14]
      ]) {
        const hit = raycastVoxel(
          this.world,
          this.blocks,
          { x: eye.x + dx, y: eye.y + dy, z: eye.z + dz },
          boom,
          range
        );
        if (hit.hit) limit = Math.min(limit, Math.max(0.02, hit.distance - 0.15));
      }
      this.arm = !this.arm ? limit : Math.min(limit, THREE.MathUtils.damp(this.arm, limit, 11, dt));
      camera.position.copy(eye).addScaledVector(boom, this.arm);
      camera.lookAt(eye);
    }
    camera.fov = THREE.MathUtils.damp(
      camera.fov,
      72 + (p.isGliding ? Math.min(15, 0.58 * Math.hypot(p.vx, p.vy, p.vz)) : 0),
      7,
      dt
    );
    camera.updateProjectionMatrix();
  }
  dispose() {
    this.detach?.();
  }
}
