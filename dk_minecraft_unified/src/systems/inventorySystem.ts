import type {
  ArmorSlot,
  EventBus,
  EquipmentState,
  InventoryStack,
  ItemId,
  WorldSaveSnapshot
} from '../core/contracts';
import { ItemRegistry } from '../core/registries';

type Slot = InventoryStack | null;
const armorSlots: ArmorSlot[] = ['helmet', 'chestplate', 'leggings', 'boots'];
const valid = (n: number) => Number.isSafeInteger(n) && n > 0;
const hidden = new Set([
  'air',
  'bed_head',
  'bed_foot',
  'oak_door_bottom',
  'oak_door_top',
  'iron_door_bottom',
  'iron_door_top',
  'wheat_crop',
  'carrot_crop',
  'redstone_dust',
  'water',
  'lava',
  'nether_portal'
]);

export class InventorySystem {
  readonly hotbar: Slot[] = Array(9).fill(null);
  readonly inventory: Slot[] = Array(27).fill(null);
  readonly equipment: EquipmentState = {
    helmet: null,
    chestplate: null,
    leggings: null,
    boots: null,
    elytraEquipped: false
  };
  selectedSlot = 0;
  constructor(readonly items = new ItemRegistry()) {}
  get bag() {
    return this.inventory;
  }
  applyDefaultStarterLoadout(bus?: EventBus) {
    this.hotbar.fill(null);
    this.inventory.fill(null);
    this.selectedSlot = 0;
    Object.assign(this.equipment, {
      helmet: 'golden_helmet',
      chestplate: 'netherite_chestplate',
      leggings: 'netherite_leggings',
      boots: 'netherite_boots',
      elytraEquipped: true
    });
    const kit: [ItemId, number][] = [
      ['netherite_sword', 1],
      ['netherite_pickaxe', 1],
      ['netherite_axe', 1],
      ['firework_rocket', 32],
      ['gold_ingot', 16],
      ['golden_apple', 8],
      ['torch', 32],
      ['red_brick', 64],
      ['flint_and_steel', 1],
      ['shears', 1],
      ['hoe', 1],
      ['crafting_table', 1],
      ['furnace', 1],
      ['bed_item', 1],
      ['chest', 1],
      ['water_bucket', 1],
      ['wheat_seeds', 8],
      ['carrot', 4],
      ['bone_meal', 4],
      ['coal', 8],
      ['oak_log', 8],
      ['redstone', 16]
    ];
    for (const [id, n] of kit) this.addItem(id, n);
    for (const key of ['netherite_armor', 'golden_helmet', 'netherite_sword'])
      bus?.emit('codex:unlocked', { key });
  }
  getCreativeCatalog() {
    return this.items.listAll().filter((i) => !hidden.has(i.id));
  }
  selectSlot(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= 9) return false;
    this.selectedSlot = index;
    return true;
  }
  getSelectedStack() {
    return this.hotbar[this.selectedSlot] ?? null;
  }
  countItem(itemId: ItemId) {
    return [...this.hotbar, ...this.inventory].reduce((n, s) => n + (s?.itemId === itemId ? s.count : 0), 0);
  }
  private commit(slots: Slot[]) {
    this.hotbar.splice(0, 9, ...slots.slice(0, 9));
    this.inventory.splice(0, 27, ...slots.slice(9));
  }
  restore(save: Pick<WorldSaveSnapshot, 'hotbar' | 'inventory' | 'selectedSlot' | 'player'>) {
    this.commit(structuredClone([...save.hotbar, ...save.inventory]));
    this.selectSlot(save.selectedSlot);
    Object.assign(this.equipment, save.player.equipment);
  }
  moveSlot(from: number, to: number) {
    if (![from, to].every((i) => Number.isInteger(i) && i >= 0 && i < 36) || from === to) return false;
    const slots = [...this.hotbar, ...this.inventory],
      a = slots[from],
      b = slots[to];
    if (!a) return false;
    if (a.itemId === b?.itemId) {
      const n = Math.min(a.count, (this.items.get(a.itemId)?.maxStack ?? 1) - b.count);
      if (n <= 0) return false;
      b.count += n;
      a.count -= n;
      if (!a.count) slots[from] = null;
    } else [slots[from], slots[to]] = [b, a];
    this.commit(slots);
    return true;
  }
  // Plan the whole exchange before touching live slots, including space freed by costs.
  exchange(costs: InventoryStack[], rewards: InventoryStack[], preview = false) {
    const slots = [...this.hotbar, ...this.inventory].map((s) => s && { ...s });
    const order = slots.map((_, i) => i);
    order.unshift(...order.splice(this.selectedSlot, 1));
    for (const { itemId, count } of costs) {
      if (!valid(count)) return false;
      let left = count;
      for (const i of order) {
        const s = slots[i];
        if (s?.itemId !== itemId) continue;
        const take = Math.min(left, s.count);
        left -= take;
        s.count -= take;
        if (!s.count) slots[i] = null;
        if (!left) break;
      }
      if (left) return false;
    }
    for (const { itemId, count } of rewards) {
      const max = this.items.get(itemId)?.maxStack;
      if (!max || !valid(count) || itemId === 'air') return false;
      let left = count;
      for (const s of slots) {
        if (s?.itemId !== itemId) continue;
        const n = Math.min(max - s.count, left);
        left -= n;
        s.count += n;
        if (!left) break;
      }
      for (const i of costs.length ? order : slots.keys()) {
        if (!left) break;
        if (slots[i]) continue;
        const n = Math.min(max, left);
        slots[i] = { itemId, count: n };
        left -= n;
      }
      if (left) return false;
    }
    if (!preview) this.commit(slots);
    return true;
  }
  addItem(itemId: ItemId, count = 1) {
    return this.exchange([], [{ itemId, count }]);
  }
  removeItem(itemId: ItemId, count = 1) {
    return this.exchange([{ itemId, count }], []);
  }
  equipArmor(slot: ArmorSlot, itemId: ItemId | null) {
    const old = this.equipment[slot];
    if (itemId !== null && (this.items.get(itemId)?.armorSlot !== slot || itemId === 'elytra')) return false;
    if (old === itemId) return true;
    if (!this.exchange(itemId ? [{ itemId, count: 1 }] : [], old ? [{ itemId: old, count: 1 }] : []))
      return false;
    this.equipment[slot] = itemId;
    return true;
  }
  toggleElytra() {
    const on = this.equipment.elytraEquipped;
    if (on ? this.addItem('elytra') : this.removeItem('elytra')) this.equipment.elytraEquipped = !on;
    return this.equipment.elytraEquipped;
  }
  getTotalArmorDefense() {
    return armorSlots.reduce((n, k) => n + (this.items.get(this.equipment[k] ?? '')?.armorDefense ?? 0), 0);
  }
  hasGoldArmor() {
    return armorSlots.some((k) => this.items.get(this.equipment[k] ?? '')?.armorMaterial === 'gold');
  }
}
