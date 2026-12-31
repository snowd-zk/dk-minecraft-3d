import type { ChunkManager } from '../world/chunkManager';
import {
  CHUNK_SIZE,
  CORE_BLOCKS as B,
  type EventBus,
  type WorldAccess,
  type Vec3,
  type ItemId
} from '../core/contracts';

export const DAY_CYCLE_SECONDS = 480;
const presets = { dawn: 0, noon: 0.25, sunset: 0.5, midnight: 0.75 };
type Pos = [number, number, number];
type Frame = { inside: Pos[]; border: Pos[] };

function frameAt(w: WorldAccess, [x, y, z]: Pos, axis: number, fill: number): Frame | null {
  const pos = (u: number, v: number): Pos => [x + (axis ? 0 : u), y + v, z + (axis ? u : 0)];
  const edge = (du: number, dv: number) => {
    for (let n = 1; n <= 8; n++) {
      const id = w.getBlock(...pos(n * du, n * dv));
      if (id === B.OBSIDIAN) return n;
      if (id !== fill) break;
    }
    return 0;
  };
  const l = edge(-1, 0),
    r = edge(1, 0),
    b = edge(0, -1),
    t = edge(0, 1);
  if (!l || !r || !b || !t || l + r < 3 || l + r > 9 || b + t < 4 || b + t > 9) return null;
  const frame: Frame = { inside: [], border: [] };
  for (let u = -l; u <= r; u++)
    for (let v = -b; v <= t; v++) {
      const border = u === -l || u === r || v === -b || v === t;
      const p = pos(u, v);
      if (w.getBlock(...p) !== (border ? B.OBSIDIAN : fill)) return null;
      (border ? frame.border : frame.inside).push(p);
    }
  return frame;
}
export class PortalAndTimeSystem {
  dayClock = presets.dawn;
  dayNumber = 1;
  private dwell = 0;
  private latched = false;
  private active = new Map<string, Frame>();
  constructor(private bus?: EventBus) {}
  isNight() {
    return this.dayClock >= 0.5;
  }
  setTimePreset(preset: keyof typeof presets) {
    this.dayClock = presets[preset];
  }
  skipToMorning() {
    this.dayNumber++;
    this.setTimePreset('dawn');
  }
  ignitePortal(w: WorldAccess, x: number, y: number, z: number, tool: ItemId = 'flint_and_steel') {
    if (tool !== 'flint_and_steel' || w.getBlock(x, y, z) !== B.AIR) return false;
    for (const axis of [0, 1]) {
      const frame = frameAt(w, [x, y, z], axis, B.AIR);
      if (!frame) continue;
      for (const p of frame.inside) w.setBlock(...p, B.NETHER_PORTAL, axis);
      this.active.set(w.dimension + ':' + frame.inside[0], frame);
      this.bus?.emit('sound:play', { kind: 'portal' });
      this.bus?.emit('codex:unlocked', { key: 'obsidian_portal' });
      return true;
    }
    return false;
  }
  // Derive the affected rectangle from the blocks so this also works after a reload.
  onBlockBroken(w: WorldAccess, x: number, y: number, z: number) {
    let removed = 0;
    for (const axis of [0, 1])
      for (let du = -1; du <= 1; du++)
        for (let dv = -1; dv <= 1; dv++) {
          const p: Pos = [x + (axis ? 0 : du), y + dv, z + (axis ? du : 0)];
          if (
            w.getBlock(...p) !== B.NETHER_PORTAL ||
            w.getMeta(...p) !== axis ||
            frameAt(w, p, axis, B.NETHER_PORTAL)
          )
            continue;
          const queue = [p];
          for (let i = 0; i < queue.length; i++) {
            const q = queue[i];
            if (w.getBlock(...q) !== B.NETHER_PORTAL || w.getMeta(...q) !== axis) continue;
            w.setBlock(...q, B.AIR);
            removed++;
            const [a, b, c] = q;
            for (const d of [-1, 1]) queue.push([a, b + d, c], [a + (axis ? 0 : d), b, c + (axis ? d : 0)]);
          }
        }
    return removed;
  }
  update(dt: number, world?: WorldAccess, player?: Vec3) {
    if (!Number.isFinite(dt) || dt < 0) return;
    const raw = this.dayClock + dt / DAY_CYCLE_SECONDS;
    const quarter = Math.round(raw * 4) / 4;
    const value = Math.abs(raw - quarter) < 1e-12 ? quarter : raw;
    this.dayNumber += Math.floor(value);
    this.dayClock = value % 1;
    if (!world) return;
    for (const [key, f] of this.active) {
      if (!key.startsWith(world.dimension + ':')) continue;
      // Unloaded chunks also read as air. Do not collapse a valid portal across a streaming boundary.
      const chunks = world as Partial<ChunkManager>;
      if (
        chunks.getChunk &&
        f.border.some(([x, , z]) => !chunks.getChunk!(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)))
      )
        continue;
      const missing = f.border.find((p) => world.getBlock(...p) !== B.OBSIDIAN);
      if (missing) {
        this.active.delete(key);
        this.onBlockBroken(world, ...missing);
      }
    }
    if (!player) return;
    const x = Math.floor(player.x),
      y = Math.floor(player.y),
      z = Math.floor(player.z);
    let id = world.getBlock(x, y, z);
    if (id === B.AIR && world.getBlock(x, y - 1, z) === B.END_PORTAL) id = B.END_PORTAL;
    if (id !== B.NETHER_PORTAL && id !== B.END_PORTAL && id !== B.END_GATEWAY) {
      this.dwell = 0;
      this.latched = false;
      return;
    }
    if (this.latched) return;
    if (id === B.NETHER_PORTAL) {
      this.dwell += dt;
      if (this.dwell + 1e-9 < 1.2) return;
    }
    this.latched = true;
    this.dwell = 0;
    const targetDimension =
      id === B.NETHER_PORTAL
        ? world.dimension === 'nether'
          ? 'overworld'
          : 'nether'
        : id === B.END_GATEWAY
          ? 'end'
          : world.dimension === 'end'
            ? 'overworld'
            : 'end';
    this.bus?.emit(
      'dimension:request_travel',
      id === B.END_GATEWAY ? { targetDimension, targetBiomeId: 'end_outer_islands' } : { targetDimension }
    );
  }
}
