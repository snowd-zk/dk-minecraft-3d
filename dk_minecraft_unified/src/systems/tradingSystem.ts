import type { EventBus, TradeOffer } from '../core/contracts';
import { ItemRegistry } from '../core/registries';
import type { InventorySystem } from './inventorySystem';

type Profession = TradeOffer['profession'];
const market: Record<Profession, [string, number, string, number][]> = {
  farmer: [
    ['wheat', 3, 'emerald', 2],
    ['carrot', 3, 'emerald', 2],
    ['emerald', 1, 'bread', 3],
    ['emerald', 2, 'cake', 1],
    ['emerald', 1, 'bone_meal', 6],
    ['emerald', 4, 'golden_apple', 1]
  ],
  shepherd: [
    ['wool_white', 4, 'emerald', 1],
    ['wool_red', 4, 'emerald', 1],
    ['emerald', 2, 'shears', 1],
    ['emerald', 1, 'wool_red', 3],
    ['emerald', 2, 'bed_item', 1],
    ['emerald', 1, 'carpet_red', 4]
  ],
  carpenter: [
    ['oak_log', 2, 'emerald', 2],
    ['birch_log', 2, 'emerald', 2],
    ['emerald', 1, 'oak_planks', 8],
    ['emerald', 1, 'oak_door_item', 2],
    ['emerald', 1, 'chest', 1],
    ['emerald', 2, 'bookshelf', 1]
  ],
  weaponsmith: [
    ['coal', 8, 'emerald', 1],
    ['iron_ingot', 3, 'emerald', 1],
    ['emerald', 3, 'iron_sword', 1],
    ['emerald', 4, 'iron_pickaxe', 1],
    ['emerald', 6, 'golden_helmet', 1],
    ['emerald', 14, 'diamond_sword', 1]
  ]
};
const items = new ItemRegistry();
export const TRADE_OFFERS: TradeOffer[] = (Object.keys(market) as Profession[]).flatMap((profession) =>
  market[profession].map(([a, n, b, m]) => ({
    profession,
    id: profession + '_' + a + '_' + b,
    cost: { itemId: a, count: n },
    reward: { itemId: b, count: m },
    label: items.get(a)!.name + ' ×' + n + ' → ' + items.get(b)!.name + ' ×' + m
  }))
);
export class TradingSystem {
  readonly offers = TRADE_OFFERS;
  constructor(private bus?: EventBus) {}
  listOffers(profession: Profession) {
    return this.offers.filter((o) => o.profession === profession);
  }
  executeTrade(offerId: string, inventory: InventorySystem) {
    const o = this.offers.find((o) => o.id === offerId);
    if (!o || !inventory.exchange([o.cost], [o.reward])) return false;
    this.bus?.emit('codex:unlocked', { key: 'emerald' });
    const picked = { ...o.reward, source: 'villager' as const };
    this.bus?.emit('item:picked', picked);
    return true;
  }
}
