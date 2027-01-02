import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  CORE_BLOCKS as B,
  type BlockId,
  type EventBus,
  type WorldAccess
} from '../core/contracts';

export type BrushMode = 'single' | 'floor_3x3' | 'wall_3x3';
export type BlueprintId = 'cabin' | 'lighthouse' | 'tower' | 'bridge';
export const BLUEPRINTS = [
  { id: 'cabin', name: '숲속 오두막', description: '창과 출입구가 있는 참나무 집', size: '7×6×7' },
  { id: 'lighthouse', name: '바닷가 등대', description: '붉은 띠와 유리 등실이 있는 등대', size: '5×11×5' },
  { id: 'tower', name: '돌 전망대', description: '사다리와 성가퀴가 있는 석재 탑', size: '5×9×5' },
  { id: 'bridge', name: '나무 다리', description: '울타리 난간을 두른 아홉 칸 다리', size: '3×2×9' }
] as const satisfies readonly { id: BlueprintId; name: string; description: string; size: string }[];

type Cell = [x: number, y: number, z: number, id: BlockId, meta: number];
type Edit = { world: WorldAccess; dimension: string; before: Cell[] };
const protectedBlocks = new Set<number>([
  B.BEDROCK,
  B.END_PORTAL,
  B.END_GATEWAY,
  B.END_PORTAL_FRAME,
  B.NETHER_PORTAL,
  B.CHEST,
  B.FURNACE,
  B.BED_FOOT,
  B.BED_HEAD,
  B.OAK_DOOR_BOTTOM,
  B.OAK_DOOR_TOP,
  B.IRON_DOOR_BOTTOM,
  B.IRON_DOOR_TOP
]);

function design(
  id: BlueprintId,
  put: (x: number, y: number, z: number, block: number, meta?: number) => void
) {
  if (id === 'bridge') {
    for (let z = -4; z <= 4; z++)
      for (let x = -1; x <= 1; x++) {
        put(x, 0, z, B.OAK_PLANKS);
        if (x) put(x, 1, z, B.OAK_FENCE);
      }
    return;
  }
  const cabin = id === 'cabin',
    tower = id === 'tower';
  const radius = cabin ? 3 : 2,
    top = cabin ? 5 : tower ? 8 : 10;
  for (let x = -radius; x <= radius; x++)
    for (let z = -radius; z <= radius; z++) {
      const side = Math.max(Math.abs(x), Math.abs(z)) === radius;
      const corner = Math.abs(x) === radius && Math.abs(z) === radius;
      for (let y = 0; y <= top; y++) {
        let block: BlockId = B.AIR;
        if (!y) block = cabin ? B.OAK_PLANKS : B.STONE_BRICK;
        else if (y === top) {
          if (!tower || (side && (x + z) % 2 === 0)) block = tower ? B.STONE_BRICK : B.RED_BRICK;
        } else if (tower && y === top - 1 && (x !== 0 || z !== -1)) block = B.STONE_BRICK;
        else if (!x && z === radius && y <= 2) block = B.AIR;
        else if (side) {
          if (cabin) block = corner ? B.OAK_LOG : y === 2 && (!x || !z) ? B.GLASS : B.OAK_PLANKS;
          else if (tower) block = y === 5 && (!x || !z) ? B.GLASS : B.STONE_BRICK;
          else block = y >= 8 ? B.GLASS : y % 3 === 0 ? B.RED_BRICK : B.QUARTZ_BLOCK;
        } else if (!cabin && !x && z === -1) block = B.LADDER;
        else if (!x && !z && y === top - 1) block = cabin ? B.GOLDEN_LANTERN : B.GLOWSTONE;
        put(x, y, z, block);
      }
    }
}
export class BuilderSystem {
  brush: BrushMode = 'single';
  blueprint: BlueprintId = 'cabin';
  private history: Edit[] = [];
  constructor(
    private bus?: EventBus,
    private overlapsPlayer?: (x: number, y: number, z: number) => boolean
  ) {}
  private obstructed(cells: Cell[]) {
    return cells.some(([x, y, z, id]) => id !== B.AIR && this.overlapsPlayer?.(x, y, z));
  }
  private apply(world: WorldAccess, cells: Cell[], blueprint?: BlueprintId) {
    if (cells.some(([x, y, z]) => ![x, y, z].every(Number.isSafeInteger) || y < 0 || y >= CHUNK_HEIGHT))
      return 0;
    if (this.obstructed(cells)) {
      this.bus?.emit('toast:show', { text: '건축 영역에서 벗어난 뒤 다시 설치하세요.' });
      return 0;
    }
    // Load each destination chunk before reading its original metadata.
    const chunks = new Set<string>();
    for (const [x, , z] of cells) {
      const key = Math.floor(x / CHUNK_SIZE) + ',' + Math.floor(z / CHUNK_SIZE);
      if (chunks.has(key)) continue;
      chunks.add(key);
      world.ensureChunksAround(x, z, 0);
    }
    const before: Cell[] = [];
    let placed = 0;
    for (const [x, y, z, block, meta] of cells) {
      const prev = world.getBlock(x, y, z),
        oldMeta = world.getMeta(x, y, z);
      if (protectedBlocks.has(prev) || (prev === block && meta === oldMeta)) continue;
      before.push([x, y, z, prev, oldMeta]);
      world.setBlock(x, y, z, block, meta);
      if (block !== B.AIR) {
        placed++;
        if (!blueprint)
          this.bus?.emit('block:placed', { x, y, z, blockId: block, meta, dimension: world.dimension });
      }
    }
    if (!before.length) return 0;
    this.history.push({ world, dimension: world.dimension, before });
    if (this.history.length > 10) this.history.shift();
    if (blueprint && placed) this.bus?.emit('builder:stamped', { blueprint, blocks: placed });
    this.bus?.emit('sound:play', { kind: 'wand_build' });
    return placed;
  }
  // Center floors on the target. Walls rise from it perpendicular to player yaw.
  applyBrush(world: WorldAccess, x: number, y: number, z: number, block: BlockId, yaw = 0) {
    if (!Number.isInteger(block) || block <= 0 || block > 65535 || protectedBlocks.has(block)) return 0;
    const cells: Cell[] = [];
    if (this.brush === 'single') cells.push([x, y, z, block, 0]);
    else
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          if (this.brush === 'floor_3x3') cells.push([x + i, y, z + j, block, 0]);
          else if (Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)))
            cells.push([x, y + j + 1, z + i, block, 0]);
          else cells.push([x + i, y + j + 1, z, block, 0]);
        }
    return this.apply(world, cells);
  }
  stampBlueprint(world: WorldAccess, x: number, y: number, z: number, id: BlueprintId = this.blueprint) {
    const cells: Cell[] = [];
    // A nine-block span can reach back into the player even from four blocks away.
    // Move the near end one block forward, keeping both rails intact.
    if (id === 'bridge') {
      for (const side of [-1, 1]) {
        if (this.overlapsPlayer?.(x, y, z + side * 4)) {
          z -= side;
          break;
        }
      }
    }
    design(id, (dx, dy, dz, block, meta = 0) => cells.push([x + dx, y + dy, z + dz, block, meta]));
    return this.apply(world, cells, id);
  }
  undo(world: WorldAccess) {
    const edit = this.history.at(-1);
    if (!edit || edit.world !== world || edit.dimension !== world.dimension) return false;
    if (this.obstructed(edit.before)) return false;
    this.history.pop();
    for (const cell of edit.before) world.setBlock(...cell);
    return true;
  }
}
