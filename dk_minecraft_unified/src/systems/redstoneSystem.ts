import type { ChunkManager } from '../world/chunkManager';
import {
  CHUNK_SIZE as S,
  CORE_BLOCKS as B,
  type EventBus,
  type Vec3,
  type WorldAccess
} from '../core/contracts';
import type { BlockRegistry } from '../core/registries';

type Pos = [number, number, number];
function adjacent([x, y, z]: Pos): Pos[] {
  return [
    [x + 1, y, z],
    [x - 1, y, z],
    [x, y + 1, z],
    [x, y - 1, z],
    [x, y, z + 1],
    [x, y, z - 1]
  ];
}
const circuit = new Set<number>([
  B.LEVER,
  B.PRESSURE_PLATE,
  B.REDSTONE_DUST,
  B.REDSTONE_LAMP,
  B.IRON_DOOR_BOTTOM,
  B.IRON_DOOR_TOP,
  B.NOTE_BLOCK
]);
export class RedstoneSystem {
  private pressed = new Map<string, Pos>();
  private indexed = new WeakSet<object>();
  constructor(private bus?: EventBus) {}
  isCircuit(id: number) {
    return circuit.has(id);
  }
  toggleLever(w: WorldAccess, blocks: BlockRegistry, x: number, y: number, z: number) {
    if (w.getBlock(x, y, z) !== B.LEVER) return false;
    const m = w.getMeta(x, y, z) ^ 4;
    w.setMeta(x, y, z, m);
    this.bus?.emit('device:activated', { x, y, z, dimension: w.dimension });
    if (m & 4) this.bus?.emit('sound:play', { kind: 'redstone' });
    this.recomputeAround(w, blocks, x, y, z);
    return true;
  }
  updatePressurePlates(
    w: WorldAccess,
    blocks: BlockRegistry,
    actors: readonly (Vec3 & { dimension?: string })[]
  ) {
    const next = new Map<string, Pos>();
    const prefix = w.dimension + ':';
    // Reset plates saved while occupied, even if no actor stands there after loading.
    const chunks = (w as Partial<ChunkManager>).chunks;
    if (chunks)
      for (const chunk of chunks.values()) {
        if (this.indexed.has(chunk)) continue;
        this.indexed.add(chunk);
        for (
          let i = chunk.blocks.indexOf(B.PRESSURE_PLATE);
          i >= 0;
          i = chunk.blocks.indexOf(B.PRESSURE_PLATE, i + 1)
        ) {
          if (!chunk.meta[i]) continue;
          const p: Pos = [
            chunk.cx * S + (i % S),
            Math.floor(i / (S * S)),
            chunk.cz * S + (Math.floor(i / S) % S)
          ];
          this.pressed.set(prefix + p, p);
        }
      }
    for (const actor of actors) {
      if (actor.dimension && actor.dimension !== w.dimension) continue;
      for (const y of [Math.floor(actor.y), Math.floor(actor.y - 0.15)]) {
        const p: Pos = [Math.floor(actor.x), y, Math.floor(actor.z)];
        if (w.getBlock(...p) === B.PRESSURE_PLATE) next.set(prefix + p, p);
      }
    }
    const dirty: Pos[] = [];
    for (const [key, p] of this.pressed) {
      if (!key.startsWith(prefix) || next.has(key)) continue;
      this.pressed.delete(key);
      if (w.getBlock(...p) === B.PRESSURE_PLATE) {
        w.setMeta(...p, 0);
        dirty.push(p);
      }
    }
    for (const [key, p] of next) {
      this.pressed.set(key, p);
      if (w.getMeta(...p)) continue;
      w.setMeta(...p, 1);
      this.bus?.emit('device:activated', { x: p[0], y: p[1], z: p[2], dimension: w.dimension });
      dirty.push(p);
      this.bus?.emit('sound:play', { kind: 'redstone' });
    }
    for (const p of dirty) this.recomputeAround(w, blocks, ...p);
  }
  playNote(w: WorldAccess, x: number, y: number, z: number) {
    if (w.getBlock(x, y, z) !== B.NOTE_BLOCK) return false;
    const m = w.getMeta(x, y, z);
    w.setMeta(x, y, z, (m & 8) | ((m + 1) & 7));
    this.bus?.emit('device:activated', { x, y, z, dimension: w.dimension, noteIndex: m & 7 });
    this.bus?.emit('sound:play', { kind: 'note', noteIndex: m & 7 });
    this.bus?.emit('codex:unlocked', { key: 'note_block' });
    return true;
  }
  recomputeAround(w: WorldAccess, _blocks: BlockRegistry, x: number, y: number, z: number) {
    // Collect all fragments touching the edit, even when the wire at the origin vanished.
    const start: Pos = [x, y, z],
      queue = [start, ...adjacent(start)];
    const visited = new Set<string>(),
      dust = new Map<string, Pos>(),
      sinks = new Map<string, Pos>();
    const powered = new Set<string>();
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i],
        key = p.join(',');
      if (visited.has(key)) continue;
      visited.add(key);
      const id = w.getBlock(...p);
      if (!circuit.has(id)) continue;
      if (id === B.REDSTONE_DUST) dust.set(key, p);
      else if (id === B.LEVER || id === B.PRESSURE_PLATE) {
        const m = w.getMeta(...p);
        if (id === B.LEVER ? m & 4 : m) powered.add(key);
      } else sinks.set(key, p);
      queue.push(...adjacent(p));
    }
    // All inputs seed the same BFS. First visit gives maximum strength.
    const frontier: Pos[] = [],
      levels = new Map<string, number>();
    const touches = (p: Pos) => adjacent(p).some((q) => powered.has(q.join(',')));
    for (const [key, p] of dust)
      if (touches(p)) {
        levels.set(key, 15);
        frontier.push(p);
      }
    for (let i = 0; i < frontier.length; i++) {
      const p = frontier[i],
        level = levels.get(p.join(','))!;
      powered.add(p.join(','));
      if (level === 1) continue;
      for (const q of adjacent(p)) {
        const key = q.join(',');
        if (!dust.has(key) || levels.has(key)) continue;
        levels.set(key, level - 1);
        frontier.push(q);
      }
    }
    for (const [key, p] of dust) {
      const level = levels.get(key) ?? 0;
      if (w.getMeta(...p) !== level) w.setMeta(...p, level);
    }
    for (const p of sinks.values()) {
      const id = w.getBlock(...p),
        m = w.getMeta(...p);
      let on = touches(p),
        next = m;
      if (id === B.IRON_DOOR_BOTTOM || id === B.IRON_DOOR_TOP) {
        const bottom = id === B.IRON_DOOR_BOTTOM;
        const other: Pos = [p[0], p[1] + (bottom ? 1 : -1), p[2]];
        if (w.getBlock(...other) === (bottom ? B.IRON_DOOR_TOP : B.IRON_DOOR_BOTTOM)) on ||= touches(other);
        next = (m & 3) | (on ? 4 : 0);
        if (bottom && m !== next) this.bus?.emit('sound:play', { kind: 'door' });
      } else if (id === B.REDSTONE_LAMP) {
        next = on ? 1 : 0;
        if (on && !m) this.bus?.emit('codex:unlocked', { key: 'redstone_lamp' });
      } else if (id === B.NOTE_BLOCK) {
        // Bit 3 latches the rising edge. Low three bits retain the next pitch.
        next = (m & 7) | (on ? 8 : 0);
        if (on && !(m & 8)) {
          w.setMeta(...p, next);
          this.playNote(w, ...p);
          continue;
        }
      }
      if (m !== next) w.setMeta(...p, next);
    }
  }
}
