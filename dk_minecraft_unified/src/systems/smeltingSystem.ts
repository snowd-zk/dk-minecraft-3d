import type { EventBus, FurnaceState, SmeltRecipe } from '../core/contracts';
import { ItemRegistry } from '../core/registries';

const conversions: [string, string, number][] = [
  ['clay_ball', 'brick_item', 0.3],
  ['sand', 'glass', 0.1],
  ['raw_iron', 'iron_ingot', 0.7],
  ['iron_ore', 'iron_ingot', 0.7],
  ['raw_gold', 'gold_ingot', 1],
  ['gold_ore', 'gold_ingot', 1],
  ['nether_gold_ore', 'gold_ingot', 1],
  ['ancient_debris', 'netherite_scrap', 2],
  ['cobblestone', 'stone', 0.1],
  ['raw_porkchop', 'cooked_porkchop', 0.35],
  ['oak_log', 'coal', 0.15],
  ['netherrack', 'nether_brick', 0.1]
];
export const SMELT_RECIPES: SmeltRecipe[] = conversions.map(([input, output, xp]) => ({
  input,
  output,
  xp,
  cookSeconds: 10,
  outputCount: 1
}));
export class SmeltingSystem {
  readonly recipes = SMELT_RECIPES;
  readonly furnaces = new Map<string, FurnaceState>();
  private lastInputs = new Map<string, string>();
  constructor(
    private bus?: EventBus,
    private items = new ItemRegistry()
  ) {}
  getOrCreateFurnace(key: string): FurnaceState {
    if (!this.furnaces.has(key))
      this.furnaces.set(key, {
        key,
        input: null,
        fuel: null,
        output: null,
        burnTime: 0,
        burnTimeMax: 0,
        cookProgress: 0,
        cookTimeTotal: 10
      });
    return this.furnaces.get(key)!;
  }
  removeFurnace(key: string) {
    const f = this.furnaces.get(key);
    this.furnaces.delete(key);
    this.lastInputs.delete(key);
    return f;
  }
  serialize(): Record<string, FurnaceState> {
    return structuredClone(Object.fromEntries(this.furnaces));
  }
  restore(saved: Record<string, FurnaceState>) {
    this.furnaces.clear();
    this.lastInputs.clear();
    for (const [key, f] of Object.entries(structuredClone(saved))) {
      this.furnaces.set(key, f);
      if (f.input) this.lastInputs.set(key, f.input.itemId);
    }
  }
  update(dt: number) {
    if (!(dt > 0 && Number.isFinite(dt))) return;
    for (const f of this.furnaces.values()) this.tick(f, dt);
  }
  // Use seconds for both timers. Split long frames at fuel and recipe boundaries.
  private tick(f: FurnaceState, remaining: number) {
    while (remaining > 0) {
      const r = this.recipes.find((r) => r.input === f.input?.itemId);
      if (!r || !f.input || f.input.count < 1) {
        f.cookProgress = 0;
        f.burnTime = Math.max(0, f.burnTime - remaining);
        return;
      }
      if (this.lastInputs.has(f.key) && this.lastInputs.get(f.key) !== r.input) f.cookProgress = 0;
      this.lastInputs.set(f.key, r.input);
      f.cookTimeTotal = r.cookSeconds;
      if (
        f.output &&
        (f.output.itemId !== r.output ||
          f.output.count + r.outputCount > (this.items.get(r.output)?.maxStack ?? 64))
      ) {
        f.burnTime = Math.max(0, f.burnTime - remaining);
        return;
      }
      if (f.burnTime <= 0) {
        const seconds = f.fuel && this.items.get(f.fuel.itemId)?.fuelSeconds;
        if (!f.fuel || f.fuel.count < 1 || !seconds) return;
        f.burnTime = f.burnTimeMax = seconds;
        if (--f.fuel.count === 0)
          f.fuel = f.fuel.itemId === 'lava_bucket' ? { itemId: 'bucket', count: 1 } : null;
      }
      const step = Math.min(remaining, f.burnTime, Math.max(0, r.cookSeconds - f.cookProgress));
      f.burnTime -= step;
      remaining -= step;
      f.cookProgress += step;
      if (f.cookProgress + 1e-9 < r.cookSeconds) continue;
      f.cookProgress = 0;
      if (--f.input.count === 0) f.input = null;
      f.output = { itemId: r.output, count: (f.output?.count ?? 0) + r.outputCount };
      this.bus?.emit('item:smelted', {
        itemId: r.output,
        count: r.outputCount,
        dimension: f.key.includes(':') ? f.key.split(':')[0] : undefined
      });
    }
  }
}
