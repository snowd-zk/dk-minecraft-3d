import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  CORE_BLOCKS as B,
  type BlockId,
  type ChestState,
  type EventBus,
  type GameMode,
  type ItemId,
  type ToolTier,
  type PlayerState,
  type WorldAccess,
  type Vec3
} from '../core/contracts';
import { createEventBus } from '../core/eventBus';
import { BlockRegistry, ItemRegistry } from '../core/registries';
import type { ParticleSystem } from '../engine/particleSystem';
import type { ChunkManager } from '../world/chunkManager';
import type { InventorySystem } from './inventorySystem';
import { RedstoneSystem } from './redstoneSystem';
import { SmeltingSystem } from './smeltingSystem';
import { PortalAndTimeSystem } from './portalAndTimeSystem';

type Pos = [number, number, number];
type Cell = [number, number, number, BlockId];
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
];
const tiers = { none: 0, wood: 1, gold: 1, stone: 2, iron: 3, diamond: 4, netherite: 5 };
const offToolSpeed: Partial<Record<ToolTier, number>> = { iron: 1.6, diamond: 1.9, netherite: 2.2 };
const ordinaryHardness = 9; // Diamond ore and softer. Obsidian and ancient debris stay slow.
const miningGrace = 0.9;
const crop = (id: number) => id === B.WHEAT_CROP || id === B.CARROT_CROP;
const tree = (id: number) => id === B.OAK_LOG || id === B.BIRCH_LOG;
const leaves = (id: number) => id === B.OAK_LEAVES || id === B.BIRCH_LEAVES;
const grows = (id: number) => crop(id) || id === B.OAK_SAPLING;
const keyAt = (w: WorldAccess, x: number, y: number, z: number) => w.dimension + ':' + [x, y, z].join(',');
const inBounds = (p: number[]) =>
  p.slice(0, 3).every(Number.isSafeInteger) && p[1] >= 0 && p[1] < CHUNK_HEIGHT;
const doorPairs = new Map<number, number>([
  [B.OAK_DOOR_BOTTOM, B.OAK_DOOR_TOP],
  [B.IRON_DOOR_BOTTOM, B.IRON_DOOR_TOP]
]);
function pair(x: number, y: number, z: number, id: number, meta: number): Cell | null {
  const [dx, dz] = directions[meta & 3];
  if (id === B.BED_FOOT) return [x + dx, y, z + dz, B.BED_HEAD];
  if (id === B.BED_HEAD) return [x - dx, y, z - dz, B.BED_FOOT];
  for (const [lo, hi] of doorPairs) {
    if (id === lo) return [x, y + 1, z, hi];
    if (id === hi) return [x, y - 1, z, lo];
  }
  return null;
}
function available(w: WorldAccess, x: number, z: number) {
  const manager = w as Partial<ChunkManager>;
  return !manager.getChunk || !!manager.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
}
export interface InteractionOptions {
  blocks?: BlockRegistry;
  items?: ItemRegistry;
  redstone?: RedstoneSystem;
  time?: PortalAndTimeSystem;
  smelting?: SmeltingSystem;
  random?: () => number;
  particles?: Pick<ParticleSystem, 'spawnWaterSplash'>;
}
export class FarmingAndInteractSystem {
  readonly blocks: BlockRegistry;
  readonly items: ItemRegistry;
  readonly redstone: RedstoneSystem;
  readonly time: PortalAndTimeSystem;
  readonly smelting: SmeltingSystem;
  private random: () => number;
  private particles?: InteractionOptions['particles'];
  readonly chests = new Map<string, ChestState>();
  private growing = new Map<string, Pos>();
  private indexed = new WeakSet<object>();
  private elapsed = 0;
  private target = '';
  private progress = 0;
  private idle = 0;
  constructor(
    private bus: EventBus = createEventBus(),
    options: InteractionOptions = {}
  ) {
    this.blocks = options.blocks ?? new BlockRegistry();
    this.items = options.items ?? new ItemRegistry(this.blocks);
    this.redstone = options.redstone ?? new RedstoneSystem(bus);
    this.time = options.time ?? new PortalAndTimeSystem(bus);
    this.smelting = options.smelting ?? new SmeltingSystem(bus, this.items);
    this.random = options.random ?? Math.random;
    this.particles = options.particles;
  }
  getOrCreateChest(key: string) {
    if (!this.chests.has(key)) this.chests.set(key, { key, slots: Array(27).fill(null) });
    return this.chests.get(key)!;
  }
  serializeChests(): Record<string, ChestState> {
    return structuredClone(Object.fromEntries(this.chests));
  }
  restoreChests(saved: Record<string, ChestState>) {
    this.chests.clear();
    for (const [key, c] of Object.entries(structuredClone(saved))) this.chests.set(key, c);
  }
  computeMineDuration(id: BlockId, toolId: ItemId | null, mode: GameMode) {
    const block = this.blocks.get(id);
    if (!block.id || block.indestructible) return Infinity;
    if (mode === 'creative') return 0;
    const tool = this.items.get(toolId ?? '');
    const bonus = offToolSpeed[tool?.toolTier ?? 'none'] ?? 1;
    const ordinary = block.hardness <= ordinaryHardness;
    if (!tool?.toolKind || tool.toolKind !== block.preferredTool) {
      const seconds = block.hardness / (ordinary ? bonus : 1);
      // Holding a building block should still clear common terrain in a short hold.
      return block.shape === 'cube' && block.hardness <= 4 ? Math.min(2.5, seconds) : seconds;
    }
    const seconds = block.hardness / Math.min(10, tool.miningMultiplier ?? 1);
    if (ordinary && bonus > 1 && block.shape === 'cube') {
      if (tool.toolKind === 'shovel') return Math.max(0.25, seconds);
      return Math.min(0.4, seconds);
    }
    return seconds;
  }
  get miningProgress() {
    return this.progress;
  }
  cancelMining() {
    this.target = '';
    this.progress = 0;
    this.idle = 0;
  }
  decayMining(dt: number, w: WorldAccess, x: number, y: number, z: number) {
    if (!this.target) return;
    this.idle += dt;
    if (this.idle >= miningGrace - 1e-9 || this.target !== keyAt(w, x, y, z) + ':' + w.getBlock(x, y, z))
      this.cancelMining();
  }
  updateMining(
    dt: number,
    w: WorldAccess,
    p: PlayerState,
    inv: InventorySystem,
    x: number,
    y: number,
    z: number,
    options: { tap?: boolean } = {}
  ) {
    const id = w.getBlock(x, y, z),
      tool = inv.getSelectedStack()?.itemId ?? null;
    const key = keyAt(w, x, y, z) + ':' + id;
    if (this.target !== key) {
      this.cancelMining();
      this.target = key;
    }
    const seconds = this.computeMineDuration(id, tool, p.gameMode);
    if (!Number.isFinite(seconds) || !Number.isFinite(dt) || dt < 0) return 0;
    this.idle = 0;
    // A short press leaves a visible chip. Hard materials still require
    // proportional effort and cannot be skipped with four quick clicks.
    let amount = seconds ? dt / seconds : 1;
    if (options.tap && seconds > 0) {
      const chip = 0.22 / seconds;
      const ordinary = this.blocks.get(id).hardness <= ordinaryHardness;
      amount = Math.max(amount, ordinary ? Math.min(0.4, Math.max(0.25, chip)) : chip);
    }
    this.progress += amount;
    if (this.progress < 1 - 1e-9) return this.progress;
    this.cancelMining();
    return this.breakBlock(w, p, inv, x, y, z) ? 1 : 0;
  }
  private drop(w: WorldAccess, [x, y, z]: Pos, itemId: string, count = 1) {
    this.bus.emit('item:spawn_drop', {
      dimension: w.dimension,
      x: x + 0.5,
      y: y + 0.5,
      z: z + 0.5,
      itemId,
      count
    });
  }
  breakBlock(w: WorldAccess, p: PlayerState, inv: InventorySystem, x: number, y: number, z: number) {
    const pos: Pos = [x, y, z],
      id = w.getBlock(...pos),
      m = w.getMeta(...pos),
      block = this.blocks.get(id);
    if (!inBounds(pos) || !block.id || block.indestructible) return false;
    const key = keyAt(w, ...pos),
      other = pair(x, y, z, id, m);
    if (other) {
      const [a, b, c, expected] = other;
      if (!available(w, a, c) || w.getBlock(a, b, c) !== expected || (w.getMeta(a, b, c) & 3) !== (m & 3))
        return false;
      w.setBlock(a, b, c, B.AIR);
    }
    w.setBlock(...pos, B.AIR);
    this.growing.delete(key);
    if (id === B.OBSIDIAN) this.time.onBlockBroken(w, ...pos);
    if (this.redstone.isCircuit(id)) this.redstone.recomputeAround(w, this.blocks, ...pos);
    const chest = this.chests.get(key);
    const f = this.smelting.removeFurnace(key);
    this.chests.delete(key);
    for (const s of chest?.slots ?? [f?.input, f?.output, f?.fuel])
      if (s) this.drop(w, pos, s.itemId, s.count);
    const tool = this.items.get(inv.getSelectedStack()?.itemId ?? '');
    const min = block.minToolTier ?? 'none';
    const tier = tool?.toolTier ?? 'none';
    // The starter sword can collect stone and coal. Higher-tier ores still need a pickaxe.
    const harvest =
      min === 'none' ||
      (min === 'wood' && !!offToolSpeed[tier]) ||
      (tool?.toolKind === block.preferredTool && tiers[tier] >= tiers[min]);
    if (p.gameMode === 'survival' && !harvest && block.preferredTool === 'pickaxe')
      this.bus.emit('toast:show', { text: '아이템을 얻으려면 알맞은 등급의 곡괭이가 필요하다.' });
    if (p.gameMode === 'survival' && harvest) {
      let item = block.dropItem === undefined ? block.key : block.dropItem,
        count = block.dropCount ?? 1;
      if (other && !item) item = this.blocks.get(other[3]).dropItem ?? null;
      if (tool?.toolKind === 'shears' && block.shearDropItem) item = block.shearDropItem;
      if (id === B.GRAVEL && this.random() < 0.1) item = 'flint';
      if (id === B.WHEAT_CROP) {
        if (m < 3) item = 'wheat_seeds';
        else this.drop(w, pos, 'wheat_seeds', 2);
      }
      if (id === B.CARROT_CROP && m >= 3) count = 3;
      if (item) this.drop(w, pos, item, count);
    }
    if (tree(id)) this.decayLeaves(w, pos, p.gameMode === 'survival');
    const broken = { x, y, z, dimension: w.dimension, blockId: id, byPlayer: true, meta: m };
    this.bus.emit('block:broken', broken);
    if (block.codexKey && (!crop(id) || m >= 3)) this.bus.emit('codex:unlocked', { key: block.codexKey });
    this.bus.emit('sound:play', { kind: 'break' });
    return true;
  }
  private decayLeaves(w: WorldAccess, [x, y, z]: Pos, drops: boolean) {
    // Only follow the broken trunk's canopy. A nearby, disconnected hedge stays intact.
    const canopy = new Map<string, Pos>(),
      frontier: Pos[] = [[x, y, z]];
    const supported = new Set<string>(),
      roots: Pos[] = [];
    function neighbors([a, b, c]: Pos, visit: (q: Pos) => void) {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            if (i || j || k) visit([a + i, b + j, c + k]);
          }
    }
    for (let i = 0; i < frontier.length; i++) {
      const p = frontier[i];
      neighbors(p, (q) => {
        const id = w.getBlock(...q);
        if (i && tree(id) && !supported.has(p.join(','))) {
          supported.add(p.join(','));
          roots.push(p);
        }
        if (!leaves(id) || canopy.has(q.join(','))) return;
        if (Math.max(Math.abs(q[0] - x), Math.abs(q[1] - y), Math.abs(q[2] - z)) > 6) return;
        canopy.set(q.join(','), q);
        frontier.push(q);
      });
    }
    // Spread support at most three more cells from leaves touching a live log.
    let start = 0;
    for (let depth = 0; depth < 3; depth++) {
      const stop = roots.length;
      for (; start < stop; start++)
        neighbors(roots[start], (q) => {
          const key = q.join(',');
          if (!canopy.has(key) || supported.has(key)) return;
          supported.add(key);
          roots.push(q);
        });
    }
    for (const [key, q] of canopy) {
      if (supported.has(key)) continue;
      w.setBlock(...q, B.AIR);
      if (drops) {
        const roll = this.random();
        if (roll < 0.15) this.drop(w, q, roll < 0.03 ? 'apple' : 'oak_sapling');
      }
    }
  }
  absorbWater(w: WorldAccess, x: number, y: number, z: number) {
    let count = 0;
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        const radiusSquared = 9 - dx * dx - dz * dz;
        if (radiusSquared < 0) continue;
        if (!available(w, x + dx, z + dz)) w.ensureChunksAround(x + dx, z + dz, 0);
        for (let dy = -3; dy <= 3; dy++) {
          if (dy * dy > radiusSquared || w.getBlock(x + dx, y + dy, z + dz) !== B.WATER) continue;
          w.setBlock(x + dx, y + dy, z + dz, B.AIR);
          count++;
        }
      }
    if (count) {
      this.particles?.spawnWaterSplash({ x: x + 0.5, y: y + 0.75, z: z + 0.5 });
      this.bus.emit('sound:play', { kind: 'splash' });
    }
    return count;
  }
  // Coordinates refer to the empty destination cell. Yaw zero looks towards -Z.
  placeBlock(
    w: WorldAccess,
    p: PlayerState,
    inv: InventorySystem,
    x: number,
    y: number,
    z: number,
    itemId = inv.getSelectedStack()?.itemId
  ) {
    if (!itemId) return false;
    const id = this.blocks.resolveId(this.items.get(itemId)?.placesBlockKey ?? '');
    if (!id || id === B.BED_HEAD || id === B.OAK_DOOR_TOP || id === B.IRON_DOOR_TOP || id === B.NETHER_PORTAL)
      return false;
    if (crop(id) && w.getBlock(x, y - 1, z) !== B.FARMLAND) return false;
    if (id === B.OAK_SAPLING && !([B.DIRT, B.GRASS] as number[]).includes(w.getBlock(x, y - 1, z)))
      return false;
    const oriented =
      pair(x, y, z, id, 0) ||
      ['stairs', 'fence_gate', 'ladder', 'lever', 'chest', 'furnace'].includes(this.blocks.get(id).shape);
    const meta = oriented ? Math.round((-p.yaw * 2) / Math.PI) & 3 : 0;
    const cells: Cell[] = [[x, y, z, id]],
      other = pair(x, y, z, id, meta);
    if (other) cells.push(other);
    for (const cell of cells) {
      const [a, b, c] = cell;
      if (!inBounds(cell)) return false;
      if (!available(w, a, c)) w.ensureChunksAround(a, c, 0);
      const prev = w.getBlock(a, b, c);
      if (prev !== B.AIR && !(itemId === 'sponge' && prev === B.WATER)) return false;
    }
    if (cells.some(([a, , c]) => !available(w, a, c))) return false;
    const bucket = itemId === 'water_bucket' || itemId === 'lava_bucket';
    if (
      p.gameMode === 'survival' &&
      !inv.exchange([{ itemId, count: 1 }], bucket ? [{ itemId: 'bucket', count: 1 }] : [])
    )
      return false;
    for (const [a, b, c, block] of cells) w.setBlock(a, b, c, block, meta);
    if (itemId === 'sponge') this.absorbWater(w, x, y, z);
    if (grows(id)) this.trackPlant(w, x, y, z);
    if (this.redstone.isCircuit(id)) this.redstone.recomputeAround(w, this.blocks, x, y, z);
    this.bus.emit('block:placed', { x, y, z, dimension: w.dimension, blockId: id, meta });
    this.bus.emit('sound:play', { kind: 'place' });
    return true;
  }
  interactBlock(
    w: WorldAccess,
    p: PlayerState,
    inv: InventorySystem,
    x: number,
    y: number,
    z: number,
    face: Vec3 = { x: 0, y: 1, z: 0 }
  ) {
    const id = w.getBlock(x, y, z),
      key = keyAt(w, x, y, z),
      m = w.getMeta(x, y, z),
      held = inv.getSelectedStack()?.itemId;
    this.bus.emit('block:interact', { x, y, z, dimension: w.dimension, blockId: id });
    if (held?.endsWith('_potion')) return inv.drinkPotion(p, this.bus);
    if (this.blocks.get(id).key === 'sponge') {
      this.absorbWater(w, x, y, z);
      return true;
    }
    if (held === 'bucket' && (id === B.WATER || id === B.LAVA)) {
      const filled = id === B.WATER ? 'water_bucket' : 'lava_bucket';
      if (
        p.gameMode === 'survival' &&
        !inv.exchange([{ itemId: held, count: 1 }], [{ itemId: filled, count: 1 }])
      )
        return false;
      w.setBlock(x, y, z, B.AIR);
      return true;
    }
    if (
      this.items.get(held ?? '')?.toolKind === 'hoe' &&
      (id === B.DIRT || id === B.GRASS) &&
      !w.getBlock(x, y + 1, z)
    ) {
      w.setBlock(x, y, z, B.FARMLAND);
      return true;
    }
    if (held === 'bone_meal' && crop(id) && m < 3) {
      if (p.gameMode === 'survival' && !inv.removeItem(held)) return false;
      w.setMeta(x, y, z, 3);
      this.growing.delete(key);
      return true;
    }
    const dest: Pos = id === B.AIR ? [x, y, z] : [x + face.x, y + face.y, z + face.z];
    if (held === 'flint_and_steel' && (id === B.OBSIDIAN || !id))
      return this.time.ignitePortal(w, ...dest, held);
    if (
      held === 'water_bucket' ||
      held === 'lava_bucket' ||
      (id === B.FARMLAND && (held === 'carrot' || held === 'wheat_seeds'))
    )
      return this.placeBlock(w, p, inv, ...dest);
    switch (id) {
      case B.CRAFTING_TABLE:
        this.bus.emit('ui:open_modal', { modal: 'crafting' });
        break;
      case B.FURNACE:
        this.smelting.getOrCreateFurnace(key);
        this.bus.emit('ui:open_modal', { modal: 'furnace', key });
        break;
      case B.CHEST:
        this.getOrCreateChest(key);
        this.bus.emit('ui:open_modal', { modal: 'chest', key });
        this.bus.emit('sound:play', { kind: 'chest' });
        break;
      case B.BED_FOOT:
      case B.BED_HEAD: {
        if (!this.time.isNight()) return false;
        this.time.skipToMorning();
        p.spawnPoint = { dimension: w.dimension, x: x + 0.5, y: y + 1, z: z + 0.5 };
        p.hp = p.maxHp;
        this.bus.emit('player:slept', { dayNumber: this.time.dayNumber });
        this.bus.emit('sound:play', { kind: 'sleep' });
        break;
      }
      case B.OAK_DOOR_BOTTOM:
      case B.OAK_DOOR_TOP:
      case B.OAK_FENCE_GATE: {
        const q = pair(x, y, z, id, m);
        if (q) {
          const [a, b, c, expected] = q;
          if (w.getBlock(a, b, c) !== expected) return false;
          w.setMeta(a, b, c, m ^ 4);
        }
        w.setMeta(x, y, z, m ^ 4);
        this.bus.emit('sound:play', { kind: 'door' });
        break;
      }
      case B.BELL:
        this.bus.emit('bell:rung', { x: x + 0.5, y: y + 0.5, z: z + 0.5, dimension: w.dimension });
        this.bus.emit('sound:play', { kind: 'bell' });
        this.bus.emit('codex:unlocked', { key: 'village_bell' });
        break;
      case B.CAKE:
        if (p.hp >= p.maxHp && p.hunger >= p.maxHunger) return false;
        p.hp = Math.min(p.maxHp, p.hp + 2);
        p.hunger = Math.min(p.maxHunger, p.hunger + 2);
        if (m >= 6) w.setBlock(x, y, z, B.AIR);
        else w.setMeta(x, y, z, m + 1);
        this.bus.emit('sound:play', { kind: 'eat' });
        break;
      case B.LEVER:
        return this.redstone.toggleLever(w, this.blocks, x, y, z);
      case B.NOTE_BLOCK:
        return this.redstone.playNote(w, x, y, z);
      default:
        return false;
    }
    return true;
  }
  trackPlant(w: WorldAccess, x: number, y: number, z: number) {
    this.growing.set(keyAt(w, x, y, z), [x, y, z]);
  }
  private growOak(w: WorldAccess, [x, y, z]: Pos) {
    const cells: Cell[] = [];
    for (let h = 0; h <= 5; h++) {
      const r = h < 3 ? 0 : h === 3 ? 2 : 1;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
          if (r && Math.abs(a) + Math.abs(b) > r + 1) continue;
          const cell: Cell = [x + a, y + h, z + b, h < 4 && !a && !b ? B.OAK_LOG : B.OAK_LEAVES];
          if (!inBounds(cell) || !available(w, x + a, z + b) || (h && w.getBlock(x + a, y + h, z + b)))
            return false;
          cells.push(cell);
        }
    }
    for (const cell of cells) w.setBlock(...cell);
    return true;
  }
  update(dt: number, w: WorldAccess, blocks = this.blocks) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    const steps = Math.floor(this.elapsed / 10);
    if (!steps) return;
    this.elapsed %= 10;
    // WorldAccess has no enumeration method. Index generated or restored chunks once.
    const chunks = (w as Partial<ChunkManager>).chunks;
    if (chunks)
      for (const c of chunks.values()) {
        if (this.indexed.has(c)) continue;
        this.indexed.add(c);
        for (let i = 0; i < c.blocks.length; i++) {
          if (!grows(c.blocks[i])) continue;
          this.trackPlant(
            w,
            c.cx * CHUNK_SIZE + (i % CHUNK_SIZE),
            Math.floor(i / CHUNK_SIZE ** 2),
            c.cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE)
          );
        }
      }
    for (const [key, pos] of this.growing) {
      if (!key.startsWith(w.dimension + ':') || !available(w, pos[0], pos[2])) continue;
      const id = w.getBlock(...pos),
        m = w.getMeta(...pos);
      if (id === B.OAK_SAPLING) {
        if (m + steps < 3) {
          w.setMeta(...pos, m + steps);
          continue;
        }
        if (!this.growOak(w, pos)) continue;
      } else if (blocks.get(id).shape === 'crop') {
        const next = Math.min(3, m + steps);
        if (next !== m) w.setMeta(...pos, next);
        if (next < 3) continue;
      }
      this.growing.delete(key);
    }
  }
}
