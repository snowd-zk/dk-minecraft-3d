import { CORE_BLOCKS as B, type EventBus, type SharedProfileV1 } from '../core/contracts';

export const PROFILE_KEY = 'dk_mc_profile_v1';
// Keep the launcher's identifiers independent of the unified registry names.
export const TROPHIES = [
  {
    key: 'theme1_sky_knight',
    title: '하늘의 네더라이트 기사',
    desc: '겉날개 활공으로 하늘 황금 링 3개 통과'
  },
  {
    key: 'theme1_brick_architect',
    title: '네더라이트 벽돌 건축가',
    desc: '테마 1에서 벽돌 전망대 건축 달성'
  },
  { key: 'theme2_lumberjack', title: '숲속 벌목꾼 목수', desc: '참나무 원목 벌목 후 작업대 지상 설치' },
  {
    key: 'theme2_cozy_cabin',
    title: '숲속 오두막 침대 마스터',
    desc: '양털 침대를 조합해 밤잠 자고 아침 맞이'
  },
  {
    key: 'theme3_master_smelter',
    title: '광산 대장장이 제련사',
    desc: '동굴 광석을 캐고 화로에서 벽돌·주괴 제련'
  },
  {
    key: 'theme3_mansion_builder',
    title: '2층 벽돌 저택 건축가',
    desc: '계단 지붕·유리창·사다리로 2층 저택 건축'
  },
  {
    key: 'theme4_happy_farmer',
    title: '행복한 농장 & 아기 동물',
    desc: '작물 3회 수확 및 아기 동물 탄생 성공'
  },
  {
    key: 'theme4_village_hero',
    title: '평화 마을 안식처 수호자',
    desc: '주민 거래 및 마을 안식처 하루 생존 완주'
  },
  {
    key: 'theme5_redstone_genius',
    title: '레드스톤 천재 발명가',
    desc: '발판·레버로 자동문과 피아노 회로 작동'
  },
  { key: 'theme5_nether_explorer', title: '네더 차원 정복자', desc: '네더에서 고대 잔해로 네더라이트 완성' },
  {
    key: 'theme6_enderman_hunter',
    title: '네더라이트 엔더 사냥꾼',
    desc: '네더라이트 검으로 엔더맨 사냥 및 엔드 수정 파괴'
  },
  {
    key: 'theme6_dragon_slayer',
    title: '엔드 바이옴 드래곤 정복자',
    desc: '엔더드래곤을 물리치고 전설의 드래곤 알 획득'
  },
  {
    key: 'theme7_lantern_friend',
    title: '등불꼬리 마을의 용사',
    desc: '등불꼬리 3마리와 겨뤄 이기고 화난 무리 달래기'
  },
  { key: 'theme7_star_glider', title: '별씨앗 비행사', desc: '활공으로 별씨앗 12개 모두 수집' },
  {
    key: 'theme8_piglin_hunter',
    title: '진홍빛 숲 피글린 사냥꾼',
    desc: '피글린 무리의 집단 반격을 네더라이트 검으로 제압 및 사냥 성공'
  },
  {
    key: 'theme8_magma_slayer',
    title: '네더 황무지 마그마 정복자',
    desc: '분열하는 마그마 큐브를 토벌하고 마그마 크림 획득'
  }
] as const;
export const CODEX_KEYS = [
  'netherite_armor',
  'elytra_flight',
  'firework_rocket',
  'red_brick',
  'oak_log',
  'oak_planks',
  'crafting_table',
  'wool',
  'shears',
  'bed',
  'oak_door',
  'oak_fence',
  'chest',
  'coal_ore',
  'furnace',
  'clay_brick',
  'iron_ingot',
  'glass_window',
  'torch',
  'brick_stairs',
  'water_bucket',
  'wheat',
  'bread',
  'baby_animal',
  'emerald',
  'village_bell',
  'obsidian_portal',
  'glowstone',
  'ancient_debris',
  'netherite_ingot',
  'redstone_lamp',
  'note_block',
  'netherite_sword',
  'end_stone',
  'ender_pearl',
  'end_crystal',
  'purpur_block',
  'dragon_egg',
  'golden_helmet',
  'crimson_nylium',
  'shroomlight',
  'piglin_barter',
  'magma_cream',
  'gilded_blackstone'
] as const;
type Stats = Record<string, number>;
type Flags = Record<string, boolean>;
interface LauncherProfile {
  version: number;
  updatedAt: string;
  stats: Stats;
  themesPlayed: Flags;
  unlocked: Flags;
  badges: Flags;
}
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const aliases: Record<string, string> = {
  elytra: 'elytra_flight',
  netherite_helmet: 'netherite_armor',
  netherite_chestplate: 'netherite_armor',
  netherite_leggings: 'netherite_armor',
  netherite_boots: 'netherite_armor',
  birch_log: 'oak_log',
  birch_planks: 'oak_planks',
  wool_white: 'wool',
  wool_red: 'wool',
  bed_item: 'bed',
  bed_foot: 'bed',
  bed_head: 'bed',
  oak_door_item: 'oak_door',
  oak_door_bottom: 'oak_door',
  oak_door_top: 'oak_door',
  oak_fence_gate: 'oak_fence',
  coal: 'coal_ore',
  brick_item: 'clay_brick',
  glass: 'glass_window',
  glass_pane: 'glass_window',
  water: 'water_bucket',
  wheat_crop: 'wheat',
  bell: 'village_bell',
  nether_portal: 'obsidian_portal',
  end_crystal_item: 'end_crystal',
  crimson_stem: 'crimson_nylium'
};
const blockKeys = new Map(Object.entries(B).map(([key, id]) => [Number(id), key.toLowerCase()]));
const codex = new Set<string>(CODEX_KEYS);
const initial: Stats = {
  blocksPlaced: 0,
  logsChopped: 0,
  woolCollected: 0,
  cropsHarvested: 0,
  oresMined: 0,
  itemsSmelted: 0,
  itemsCrafted: 0,
  bedsSlept: 0,
  flightMeters: 0,
  redstoneTriggered: 0,
  endermenSlain: 0,
  crystalsDestroyed: 0,
  dragonsDefeated: 0,
  piglinsHunted: 0,
  piglinBarters: 0,
  magmaCubesSlain: 0
};
const statKeys: Record<keyof SharedProfileV1['stats'], string> = {
  blocksPlaced: 'blocksPlaced',
  logsChopped: 'logsChopped',
  farmHarvested: 'cropsHarvested',
  oresMined: 'oresMined',
  itemsCrafted: 'itemsCrafted',
  flyDistanceMeters: 'flightMeters',
  redstoneTriggered: 'redstoneTriggered',
  endermenSlain: 'endermenSlain',
  dragonsSlain: 'dragonsDefeated',
  piglinsSlain: 'piglinsHunted',
  magmaCubesSlain: 'magmaCubesSlain',
  sleeps: 'bedsSlept',
  barters: 'piglinBarters'
};
function local() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
function parse(raw: string | null): LauncherProfile {
  const p: Partial<LauncherProfile> = raw ? (JSON.parse(raw) ?? {}) : {};
  return {
    ...p,
    version: 1,
    updatedAt: p.updatedAt ?? '',
    stats: { ...initial, ...p.stats },
    themesPlayed: { ...p.themesPlayed },
    badges: { ...p.badges },
    unlocked: { ...p.unlocked, netherite_armor: true }
  };
}
type TrophyKey = (typeof TROPHIES)[number]['key'];
const earned: Record<TrophyKey, (s: Stats, u: Flags) => boolean> = {
  theme1_sky_knight: (s) => s.skyRingsPassed >= 3,
  theme1_brick_architect: (s) => s.blocksPlaced >= 10,
  theme2_lumberjack: (s) => s.logsChopped >= 2 && s.tablesPlaced >= 1,
  theme2_cozy_cabin: (s) => s.bedsSlept >= 1,
  theme3_master_smelter: (s) => s.oresMined >= 3 && s.itemsSmelted >= 2,
  theme3_mansion_builder: (s) => s.mansionParts >= 10,
  theme4_happy_farmer: (s) => s.cropsHarvested >= 3 && s.animalsBred >= 1,
  theme4_village_hero: (s) => s.villagerTrades >= 1 && s.bedsSlept >= 1,
  theme5_redstone_genius: (s) => s.redstoneTriggered >= 1,
  theme5_nether_explorer: (_, u) => !!u.netherite_ingot,
  theme6_enderman_hunter: (s) => s.endermenSlain >= 2 && s.crystalsDestroyed >= 1,
  theme6_dragon_slayer: (s) => s.dragonsDefeated >= 1,
  theme7_lantern_friend: (s) => s.lanternBoutsWon >= 3 && s.lanternCalmed >= 1,
  theme7_star_glider: (s) => s.starSeedsFound >= 12,
  theme8_piglin_hunter: (s) => s.piglinsHunted >= 3,
  theme8_magma_slayer: (s, u) => s.magmaCubesSlain >= 3 && !!u.magma_cream
};
export class ProfileBridge {
  private cached = parse(null);
  private off: (() => void)[] = [];
  private bus?: EventBus;
  private storage?: StorageLike;
  constructor(bus?: EventBus, storage: StorageLike | undefined = local()) {
    this.storage = storage;
    this.cached = this.read();
    if (bus) this.bind(bus);
  }
  private read() {
    try {
      return this.storage ? parse(this.storage.getItem(PROFILE_KEY)) : this.cached;
    } catch {
      return this.cached;
    }
  }
  getProfile(): SharedProfileV1 {
    const p = this.read();
    const stats = Object.fromEntries(
      Object.entries(statKeys).map(([field, key]) => [field, p.stats[key] ?? 0])
    ) as SharedProfileV1['stats'];
    return {
      version: 1,
      stats,
      codex: { ...p.unlocked },
      badges: { ...p.badges },
      themesPlayed: { ...p.themesPlayed }
    };
  }
  get profile() {
    return this.getProfile();
  }
  // Each event represents a delta. Read the latest disk object before every write,
  // preserving extension fields and counters from other themes, including resets.
  private merge(delta: Stats = {}, keys: string[] = [], badge?: string, theme?: string) {
    const p = this.read();
    let changed = false;
    const unlock = (flags: Flags, key: string) => {
      if (flags[key] === true) return;
      flags[key] = true;
      changed = true;
    };
    for (const [key, n] of Object.entries(delta)) {
      if (!(n > 0 && Number.isFinite(n))) continue;
      p.stats[key] = (Number(p.stats[key]) || 0) + n;
      changed = true;
    }
    for (const raw of keys) {
      const key = aliases[raw] ?? raw;
      if (codex.has(key)) unlock(p.unlocked, key);
    }
    if (badge && (badge.startsWith('achievement_') || TROPHIES.some((t) => t.key === badge)))
      unlock(p.badges, badge);
    if (theme) unlock(p.themesPlayed, theme);
    if (!changed) return;
    const awards = TROPHIES.filter((t) => !p.badges[t.key] && earned[t.key](p.stats, p.unlocked));
    for (const t of awards) unlock(p.badges, t.key);
    p.updatedAt = new Date().toISOString();
    this.cached = p;
    try {
      this.storage?.setItem(PROFILE_KEY, JSON.stringify(p));
    } catch {
      this.storage = undefined;
    }
    for (const t of awards) this.bus?.emit('badge:unlocked', { ...t });
  }
  markThemePlayed(theme: 't1' | 't2' | 't3' | 't4' | 't5' | 't6' | 't7' | 't8') {
    this.merge({}, [], undefined, theme);
  }
  recordFlight(meters: number, rings = 0) {
    this.merge({ flightMeters: meters, skyRingsPassed: rings }, ['elytra_flight']);
  }
  recordLanternCalmed() {
    this.merge({ lanternCalmed: 1 });
  }
  recordCrystalDestroyed() {
    this.merge({ crystalsDestroyed: 1 }, ['end_crystal']);
  }
  bind(bus: EventBus) {
    this.dispose();
    this.bus = bus;
    this.off = [
      bus.on('block:placed', ({ blockId: id }) => {
        const key = blockKeys.get(id) ?? '';
        const stats: Stats = { blocksPlaced: 1 };
        if (id === B.CRAFTING_TABLE) stats.tablesPlaced = 1;
        if (['brick_stairs', 'brick_slab', 'red_brick', 'glass', 'glass_pane', 'ladder'].includes(key))
          stats.mansionParts = 1;
        this.merge(stats, [key]);
      }),
      bus.on('block:broken', (e) => {
        if (!e.byPlayer) return;
        const key = blockKeys.get(e.blockId) ?? '';
        const stats: Stats = { blocksBroken: 1 };
        if (key.endsWith('_log') || key === 'crimson_stem') stats.logsChopped = 1;
        if (key.endsWith('_ore') || key === 'ancient_debris') stats.oresMined = 1;
        if (key.endsWith('_crop')) {
          if ('meta' in e && typeof e.meta === 'number' && e.meta < 3) {
            this.merge(stats);
            return;
          }
          stats.cropsHarvested = 1;
        }
        this.merge(stats, [key]);
      }),
      bus.on('item:crafted', ({ itemId }) => this.merge({ itemsCrafted: 1 }, [itemId])),
      bus.on('item:smelted', ({ itemId, count }) => this.merge({ itemsSmelted: count }, ['furnace', itemId])),
      bus.on('item:picked', (event) => {
        const { itemId, count } = event;
        const traded = 'source' in event && event.source === 'villager';
        this.merge(
          {
            villagerTrades: traded ? 1 : 0,
            starSeedsFound: itemId === 'star_seed' ? count : 0,
            woolCollected: itemId.startsWith('wool_') ? count : 0
          },
          [itemId]
        );
      }),
      bus.on('mob:killed', ({ mobType }) => {
        switch (mobType) {
          case 'enderman':
            this.merge({ endermenSlain: 1 }, ['ender_pearl']);
            break;
          case 'end_crystal':
            this.recordCrystalDestroyed();
            break;
          case 'piglin':
            this.merge({ piglinsHunted: 1 });
            break;
          case 'magma_cube':
            this.merge({ magmaCubesSlain: 1 }, ['magma_cream']);
            break;
          case 'lanterntail':
            this.merge({ lanternBoutsWon: 1 });
            break;
        }
      }),
      bus.on('piglin:bartered', ({ rewardItem }) =>
        this.merge({ piglinBarters: 1 }, ['piglin_barter', rewardItem])
      ),
      bus.on('dragon:defeated', () => this.merge({ dragonsDefeated: 1 }, ['dragon_egg'])),
      bus.on('player:slept', () => this.merge({ bedsSlept: 1 }, ['bed'])),
      bus.on('codex:unlocked', ({ key }) =>
        this.merge(
          { animalsBred: key === 'baby_animal' ? 1 : 0, portalsLit: key === 'obsidian_portal' ? 1 : 0 },
          [key]
        )
      ),
      bus.on('achievement:unlocked', ({ id }) => {
        if (/^[a-z0-9_]+$/i.test(id)) this.merge({}, [], 'achievement_' + id);
      }),
      bus.on('badge:unlocked', ({ key }) => this.merge({}, [], key)),
      bus.on('sound:play', ({ kind }) => {
        if (kind === 'redstone') this.merge({ redstoneTriggered: 1 });
        if (kind === 'rocket') this.merge({}, ['firework_rocket']);
        if (kind === 'elytra') this.merge({}, ['elytra_flight']);
        if (kind === 'shear') this.merge({}, ['shears', 'wool']);
      })
    ];
  }
  dispose() {
    for (const off of this.off) off();
    this.off = [];
    this.bus = undefined;
  }
}
