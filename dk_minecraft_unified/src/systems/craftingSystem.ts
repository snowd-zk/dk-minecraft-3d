import type { CraftingRecipe, EventBus, ItemId, InventoryStack } from '../core/contracts';
import { ItemRegistry } from '../core/registries';
import { biomeMaterials, type InventorySystem } from './inventorySystem';

const names = new ItemRegistry();
const planks = ['oak_planks', 'birch_planks', 'crimson_planks', 'cherry_planks', 'spruce_planks'];
const groups: Record<string, string[]> = { oak_planks: planks, wool_white: ['wool_white', 'wool_red'] };
const shapeless = new Set(['netherite_ingot', 'firework_rocket', 'flint_and_steel']);
export const RECIPES: CraftingRecipe[] = [];
type Grid = CraftingRecipe['grid'];
function ingredients(grid: Grid) {
  const counts = new Map<ItemId, number>();
  for (const id of grid.flat()) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return Array.from(counts, ([itemId, count]) => ({ itemId, count }));
}
// One pattern supplies the display, material bill and the manual matcher.
function add(
  category: CraftingRecipe['category'],
  itemId: string,
  count: number,
  pattern: string,
  ...keys: string[]
) {
  const rows = pattern.split('/');
  const size = Math.max(2, rows.length, ...rows.map((r) => r.length));
  const grid = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      const c = rows[y]?.[x];
      return !c || c === '.' ? null : keys[Number(c) - 1];
    })
  );
  RECIPES.push({
    id: itemId,
    name: names.get(itemId)?.name ?? biomeMaterials[itemId] ?? itemId,
    category,
    requiresTable: size === 3,
    grid,
    ingredients: ingredients(grid),
    result: { itemId, count }
  });
}
const wood = planks[0],
  iron = 'iron_ingot',
  gold = 'gold_ingot',
  stick = 'stick',
  rock = 'cobblestone',
  brick = 'red_brick';
['oak_log', 'birch_log', 'crimson_stem', 'cherry_log', 'spruce_log'].forEach((id, i) =>
  add('basic', planks[i], 4, '1', id)
);
add('basic', stick, 4, '1/1', wood);
add('basic', 'crafting_table', 1, '11/11', wood);
add('basic', 'furnace', 1, '111/1.1/111', rock);
add('basic', 'torch', 4, '1/2', 'coal', stick);
add('basic', 'bone_meal', 3, '1', 'bone');
add('basic', 'gold_ingot', 1, '111/111/111', 'gold_nugget');
add('basic', 'netherite_ingot', 1, '111/122/22.', 'netherite_scrap', gold);
add('furniture', 'bed_item', 1, '111/222', 'wool_white', wood);
add('furniture', 'oak_door_item', 3, '11/11/11', wood);
add('furniture', 'iron_door_item', 3, '11/11/11', iron);
add('furniture', 'chest', 1, '111/1.1/111', wood);
add('furniture', 'oak_fence', 3, '121/121', wood, stick);
add('furniture', 'oak_fence_gate', 1, '121/121', stick, wood);
add('furniture', 'ladder', 3, '1.1/111/1.1', stick);
add('furniture', 'golden_lantern', 1, '111/121/111', 'gold_nugget', 'torch');
add('furniture', 'soul_lantern', 1, '111/121/131', 'iron_ingot', 'torch', 'soul_sand');
// DK's registry has paper and leather, but no book, milk, egg or eye item.
add('furniture', 'bookshelf', 1, '111/232/111', wood, 'paper', 'leather');
add('furniture', 'flower_pot', 1, '1.1/.1.', 'brick_item');
add('building', brick, 1, '11/11', 'brick_item');
add('building', 'stone_brick', 4, '11/11', 'stone');
add('building', 'brick_stairs', 4, '1../11./111', brick);
add('building', 'oak_stairs', 4, '1../11./111', wood);
add('building', 'brick_slab', 6, '111', brick);
add('building', 'stone_slab', 6, '111', 'stone');
add('building', 'glass_pane', 16, '111/111', 'glass');
add('building', 'carpet_red', 3, '11', 'wool_red');
add('building', 'quartz_block', 1, '11/11', 'quartz');
add('building', 'end_stone_brick', 4, '11/11', 'end_stone');
add('building', 'gold_block', 1, '111/111/111', gold);
add('building', 'diamond_block', 1, '111/111/111', 'diamond');
add('tools', 'shears', 1, '.1/1.', iron);
add('tools', 'flint_and_steel', 1, '1./.2', iron, 'flint');
add('tools', 'bucket', 1, '1.1/.1.', iron);
add('food', 'bread', 1, '111', 'wheat');
add('food', 'cake', 1, '11/11', 'wheat');
add('food', 'golden_apple', 1, '111/121/111', gold, 'apple');
add('basic', 'firework_rocket', 3, '1/2', 'paper', 'gunpowder');
add('redstone', 'lever', 1, '1/2', stick, rock);
add('redstone', 'pressure_plate', 1, '11', 'stone');
add('redstone', 'redstone_lamp', 1, '.1./121/.1.', 'redstone', 'glowstone');
add('redstone', 'note_block', 1, '111/121/111', wood, 'redstone');
add('combat', 'end_crystal_item', 1, '111/121/131', 'glass', 'ender_pearl', 'magma_cream');
add('combat', 'trident', 1, '111/.2./.3.', 'prismarine_shard', 'heart_of_the_sea', stick);
add('combat', 'turtle_helmet', 1, '111/2.2', 'prismarine_shard', 'kelp');
add('tools', 'oak_boat', 1, '1.1/111', wood);
add('tools', 'builder_wand', 1, '..1/.2./3..', 'diamond', gold, stick);
add('food', 'water_breathing_potion', 1, '12/33', 'kelp', 'tropical_fish_item', 'glass');
add('food', 'fire_resistance_potion', 1, '12/33', 'magma_cream', gold, 'glass');
add('food', 'night_vision_potion', 1, '12/33', 'carrot', 'ink_sac', 'glass');
add('food', 'swiftness_potion', 1, '12/33', 'feather', 'honeycomb', 'glass');
add('building', 'sponge', 1, '121/212/121', 'kelp', 'wool_white');
add('building', 'sea_lantern', 1, '121/232/121', 'prismarine_shard', 'glass', 'glowstone');
add('building', 'prismarine_bricks', 4, '11/11', 'prismarine_shard');
add('building', 'sandstone', 1, '11/11', 'sand');
const materials = { wood, stone: rock, iron, golden: gold, diamond: 'diamond', netherite: 'netherite_ingot' };
for (const [tier, id] of Object.entries(materials)) {
  add('combat', tier + '_sword', 1, '1/1/2', id, stick);
  add('tools', tier + '_pickaxe', 1, '111/.2./.2.', id, stick);
  add('tools', tier + '_axe', 1, '11/12/.2', id, stick);
  add('tools', tier + '_shovel', 1, '1/2/2', id, stick);
  add('tools', tier + '_hoe', 1, '11/.2/.2', id, stick);
  if (tier === 'wood' || tier === 'stone') continue;
  add('combat', tier + '_helmet', 1, '111/1.1', id);
  add('combat', tier + '_chestplate', 1, '1.1/111/111', id);
  add('combat', tier + '_leggings', 1, '111/1.1/1.1', id);
  add('combat', tier + '_boots', 1, '1.1/1.1', id);
}
function trim(grid: Grid) {
  const rows = grid.map((r) => r.slice());
  while (rows.length && rows[0].every((x) => x === null)) rows.shift();
  while (rows.length && rows.at(-1)!.every((x) => x === null)) rows.pop();
  if (!rows.length) return [];
  while (rows.every((r) => r[0] === null)) rows.forEach((r) => r.shift());
  while (rows.every((r) => r.at(-1) === null)) rows.forEach((r) => r.pop());
  return rows;
}
function bill(recipe: CraftingRecipe, inv: InventorySystem) {
  const result: InventoryStack[] = [];
  for (const { itemId, count } of recipe.ingredients) {
    let needed = count;
    for (const id of groups[itemId] ?? [itemId]) {
      const n = Math.min(needed, inv.countItem(id));
      if (n) result.push({ itemId: id, count: n });
      needed -= n;
    }
    if (needed) return null;
  }
  return result;
}
export class CraftingSystem {
  readonly recipes = RECIPES;
  constructor(private bus?: EventBus) {}
  listRecipes(nearTable: boolean) {
    return RECIPES.filter((r) => nearTable || !r.requiresTable);
  }
  private execute(id: string, inventory: InventorySystem, nearTable: boolean, preview: boolean, grid?: Grid) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe || (!nearTable && recipe.requiresTable)) return false;
    const costs = grid ? ingredients(grid) : bill(recipe, inventory);
    if (!costs || !inventory.exchange(costs, [recipe.result], preview)) return false;
    if (!preview) {
      this.bus?.emit('item:crafted', { recipeId: recipe.id, ...recipe.result });
      this.bus?.emit('sound:play', { kind: 'craft' });
    }
    return true;
  }
  canCraft(id: string, inventory: InventorySystem, nearTable: boolean) {
    return this.execute(id, inventory, nearTable, true);
  }
  craft(id: string, inventory: InventorySystem, nearTable: boolean) {
    return this.execute(id, inventory, nearTable, false);
  }
  craftGrid(grid: Grid, inventory: InventorySystem, nearTable: boolean) {
    const recipe = this.matchGrid(grid);
    return !!recipe && this.execute(recipe.id, inventory, nearTable, false, grid);
  }
  matchGrid(grid: (ItemId | null)[][]): CraftingRecipe | null {
    if (![2, 3].includes(grid.length) || grid.some((r) => r.length !== grid.length)) return null;
    const input = trim(grid);
    if (!input.length) return null;
    for (const r of this.listRecipes(grid.length === 3)) {
      if (shapeless.has(r.id)) {
        const ids = input.flat().filter(Boolean).sort();
        const expected = r.grid.flat().filter(Boolean).sort();
        if (ids.length === expected.length && ids.every((id, i) => id === expected[i])) return r;
        continue;
      }
      const shape = trim(r.grid);
      if (shape.length !== input.length || shape[0].length !== input[0].length) continue;
      for (const flip of [false, true]) {
        if (
          shape.every((row, y) =>
            row.every((id, x) => {
              const got = input[y][flip ? row.length - 1 - x : x];
              return id === got || !!(id && got && groups[id]?.includes(got));
            })
          )
        )
          return r;
      }
    }
    return null;
  }
}
