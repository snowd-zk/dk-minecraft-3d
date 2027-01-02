import { CORE_BLOCKS as B, DYNAMIC_BLOCK_START_ID } from './contracts';
import type {
  BlockDefinition,
  BlockId,
  BlockKey,
  BlockMaterial,
  BlockRenderShape,
  CustomBlockSpec,
  ItemDefinition,
  ItemId,
  ToolKind,
  ToolTier,
  ArmorSlot,
  ArmorMaterial
} from './contracts';

type Row = [string, string, BlockMaterial, BlockRenderShape?, number?, string?];
// Name, map tint, material, shape, emission, shared texture
const catalog: Record<(typeof B)[keyof typeof B], Row> = {
  0: ['공기', 'ffffff', 'air'],
  1: ['잔디', '79b64b', 'grass'],
  2: ['흙', '966243', 'dirt'],
  3: ['돌', '89888b', 'stone'],
  4: ['조약돌', '717276', 'stone'],
  5: ['기반암', '38373c', 'stone'],
  6: ['모래', 'ead7a2', 'sand'],
  7: ['자갈', '928884', 'sand'],
  8: ['점토', 'a0abba', 'dirt'],
  9: ['물', '398cdd', 'liquid', 'liquid'],
  10: ['참나무 원목', '795536', 'wood'],
  11: ['참나무 잎', '427837', 'leaves'],
  12: ['참나무 판자', 'bd9057', 'wood'],
  13: ['자작나무 원목', 'e4dfd2', 'wood'],
  14: ['자작나무 잎', '78a64b', 'leaves'],
  15: ['자작나무 판자', 'dfc188', 'wood'],
  16: ['벽돌', 'af5946', 'stone'],
  17: ['석재 벽돌', '82838a', 'stone'],
  18: ['이끼 낀 석재 벽돌', '69795b', 'stone'],
  19: ['유리', 'b1e8ee', 'glass'],
  20: ['유리판', 'b1e8ee', 'glass', 'pane', 0, 'glass'],
  21: ['책장', '956441', 'wood'],
  22: ['하얀 양털', 'eeeef1', 'wool'],
  23: ['빨간 양털', 'c53b39', 'wool'],
  24: ['경작지', '75472d', 'dirt'],
  25: ['흙길', 'bc954c', 'dirt'],
  26: ['밀 작물', 'dfb334', 'grass', 'crop'],
  27: ['당근 작물', 'ed762b', 'grass', 'crop'],
  28: ['참나무 묘목', '519540', 'leaves', 'cross'],
  29: ['키 큰 풀', '89b647', 'grass', 'cross'],
  30: ['양귀비', 'f34048', 'grass', 'cross'],
  31: ['석탄 광석', '343338', 'stone'],
  32: ['철 광석', 'deb49c', 'stone'],
  33: ['금 광석', 'ffcd48', 'stone'],
  34: ['다이아몬드 광석', '53efdb', 'stone'],
  35: ['금 블록', 'faca29', 'metal'],
  36: ['다이아몬드 블록', '4fded2', 'metal'],
  37: ['석영 블록', 'ece6df', 'stone'],
  38: ['자수정 블록', '9966cb', 'stone'],
  40: ['작업대', 'b07844', 'wood'],
  41: ['화로', '656569', 'stone', 'furnace'],
  42: ['상자', 'c78836', 'wood', 'chest'],
  43: ['침대 머리', 'f4eada', 'wool', 'bed'],
  44: ['침대 발치', 'b93242', 'wool', 'bed'],
  45: ['참나무 문', 'ac7439', 'wood', 'door'],
  46: ['참나무 문 상단', 'ac7439', 'wood', 'door'],
  47: ['철문', 'bdc4ce', 'metal', 'door'],
  48: ['철문 상단', 'bdc4ce', 'metal', 'door'],
  49: ['참나무 울타리', 'b2854c', 'wood', 'fence', 0, 'oak_planks'],
  50: ['울타리 문', 'a67b47', 'wood', 'fence_gate', 0, 'oak_planks'],
  51: ['횃불', 'ffbb38', 'wood', 'torch', 14],
  52: ['영혼 랜턴', '48f9eb', 'metal', 'lantern', 15],
  53: ['금빛 랜턴', 'ffd752', 'metal', 'lantern', 15],
  54: ['사다리', 'aa7545', 'wood', 'ladder'],
  55: ['벽돌 계단', 'af5946', 'stone', 'stairs', 0, 'red_brick'],
  56: ['참나무 계단', 'bd9057', 'wood', 'stairs', 0, 'oak_planks'],
  57: ['벽돌 반 블록', 'af5946', 'stone', 'slab', 0, 'red_brick'],
  58: ['돌 반 블록', '89888b', 'stone', 'slab', 0, 'stone'],
  59: ['빨간 양탄자', 'c53b39', 'wool', 'carpet', 0, 'wool_red'],
  60: ['화분', 'ac5840', 'stone', 'flower_pot'],
  61: ['케이크', 'fbe5cc', 'wool', 'cake'],
  62: ['종', 'ebb436', 'metal', 'bell'],
  65: ['흑요석', '241838', 'stone'],
  66: ['우는 흑요석', '57218e', 'stone', 'cube', 10],
  67: ['차원 장막', '923ee0', 'glass', 'portal', 12],
  68: ['별빛 차원문', '132337', 'glass', 'portal', 12],
  69: ['별빛 문틀', '46716d', 'end'],
  70: ['별빛 관문', '22113a', 'glass', 'portal', 12],
  71: ['레드스톤 가루', 'e63027', 'redstone', 'redstone_dust'],
  72: ['레버', '93633d', 'redstone', 'lever'],
  73: ['압력판', '85868a', 'stone', 'plate'],
  74: ['레드스톤 램프', 'ffae45', 'redstone', 'cube', 15],
  75: ['소리 블록', '975533', 'wood'],
  80: ['네더랙', '803c3d', 'nether'],
  81: ['진홍빛 네사체', 'b21c3c', 'nether'],
  82: ['진홍빛 자루', '732047', 'wood'],
  83: ['진홍빛 판자', '893f63', 'wood'],
  84: ['사마귀 블록', 'aa1325', 'nether'],
  85: ['버섯불', 'ff954d', 'nether', 'cube', 15],
  86: ['늘어진 덩굴', 'ec324c', 'leaves', 'cross'],
  87: ['진홍빛 버섯', 'd22f46', 'grass', 'cross'],
  88: ['흑암', '322c39', 'stone'],
  89: ['윤나는 흑암 벽돌', '3c3745', 'stone'],
  90: ['금박 흑암', 'e9af38', 'stone'],
  91: ['네더 금 광석', 'efb338', 'nether'],
  92: ['네더 석영 광석', 'eee2ce', 'nether'],
  93: ['고대 잔해', '795148', 'metal'],
  94: ['마그마 블록', 'ce4e1e', 'nether', 'cube', 3],
  95: ['용암', 'ff6e18', 'liquid', 'liquid', 15],
  96: ['발광석', 'ffd779', 'glass', 'cube', 15],
  97: ['영혼 모래', '60483c', 'sand'],
  98: ['네더 벽돌', '4c2530', 'nether'],
  105: ['엔드 돌', 'dfdfab', 'end'],
  106: ['엔드 돌 벽돌', 'd5d49a', 'end'],
  107: ['퍼퍼 블록', 'b67da9', 'end'],
  108: ['퍼퍼 기둥', 'bb8fb8', 'end'],
  109: ['후렴초', '693f72', 'end'],
  110: ['후렴화', 'b68eb8', 'end'],
  111: ['철창', 'a6afbd', 'metal', 'iron_bars'],
  112: ['자홍색 유리', 'd46ec8', 'glass'],
  113: ['엔드 막대', 'fff6da', 'end', 'end_rod', 12],
  114: ['용의 알', '241933', 'end', 'dragon_egg']
};
const stats: Record<BlockMaterial, [number, ToolKind]> = {
  air: [0, 'none'],
  stone: [4, 'pickaxe'],
  metal: [6, 'pickaxe'],
  nether: [1.2, 'pickaxe'],
  end: [3, 'pickaxe'],
  redstone: [0.5, 'pickaxe'],
  glass: [0.45, 'none'],
  grass: [0.8, 'shovel'],
  dirt: [0.7, 'shovel'],
  wood: [3, 'axe'],
  sand: [0.6, 'shovel'],
  wool: [1, 'shears'],
  leaves: [0.25, 'shears'],
  liquid: [Infinity, 'none']
};
const drops: Record<number, ItemId | null> = {
  0: null,
  1: 'dirt',
  3: 'cobblestone',
  5: null,
  8: 'clay_ball',
  9: null,
  11: 'oak_sapling',
  14: 'stick',
  19: null,
  20: null,
  24: 'dirt',
  25: 'dirt',
  26: 'wheat',
  27: 'carrot',
  29: 'wheat_seeds',
  31: 'coal',
  32: 'raw_iron',
  33: 'raw_gold',
  34: 'diamond',
  43: null,
  44: 'bed_item',
  45: 'oak_door_item',
  46: null,
  47: 'iron_door_item',
  48: null,
  67: null,
  68: null,
  69: null,
  70: null,
  71: 'redstone',
  91: 'gold_ingot',
  92: 'quartz',
  95: null,
  109: 'chorus_fruit',
  112: null
};
const hardness: Record<number, number> = {
  31: 6,
  32: 6,
  33: 8,
  34: 9,
  65: 45,
  66: 45,
  93: 35,
  51: 0.1,
  71: 0.1
};
const tier: Record<number, ToolTier> = {
  3: 'wood',
  4: 'wood',
  31: 'wood',
  32: 'stone',
  33: 'iron',
  34: 'iron',
  35: 'iron',
  36: 'iron',
  65: 'diamond',
  66: 'diamond',
  93: 'diamond'
};
function coreBlock(key: string, id: number): BlockDefinition {
  const [name, color, material, shape = 'cube', lightEmission = 0, tile = key] =
    catalog[id as keyof typeof catalog];
  const solid =
    !['liquid', 'torch', 'ladder', 'cross', 'crop', 'lever', 'redstone_dust', 'portal', 'plate'].includes(
      shape
    ) && id !== 0;
  const opaque =
    solid &&
    (shape === 'cube' || shape === 'furnace') &&
    material !== 'leaves' &&
    (material !== 'glass' || id === 96);
  const indestructible = [5, 9, 67, 68, 69, 70, 95].includes(id);
  const faces: BlockDefinition['faces'] = { top: tile, bottom: tile, side: tile };
  if ([1, 10, 13, 24, 25, 40, 41, 42, 81, 82, 93, 108].includes(id)) {
    faces.top = key + '_top';
    faces.side = key + '_side';
    faces.bottom = [1, 24, 25].includes(id) ? 'dirt' : id === 81 ? 'netherrack' : faces.top;
  }
  if ([40, 41, 42].includes(id)) faces.front = key + '_front';
  if (id === 21) faces.top = faces.bottom = 'oak_planks';
  if (shape === 'crop') faces.top = faces.side = faces.bottom = key + '_3';
  return {
    id,
    key,
    name,
    material,
    shape,
    solid,
    opaque,
    indestructible,
    liquid: shape === 'liquid',
    climbable: id === 54 || id === 86,
    hardness: indestructible
      ? Infinity
      : (hardness[id] ?? (shape === 'crop' || shape === 'cross' ? 0.1 : stats[material][0])),
    preferredTool: stats[material][1],
    minToolTier: tier[id] ?? 'none',
    lightEmission,
    piglinGuardedGold: [35, 90, 91, 33].includes(id),
    contactDamage: id === 95 ? 8 : id === 94 ? 2 : 0,
    dropItem: id in drops ? drops[id] : key,
    dropCount: id === 8 ? 4 : 1,
    shearDropItem: material === 'leaves' || id === 29 ? key : undefined,
    mapColor: '#' + color,
    faces,
    interactive: [40, 41, 42, 43, 44, 45, 46, 47, 48, 50, 61, 62, 69, 72, 73, 75, 114].includes(id),
    codexKey: key
  };
}
export class BlockRegistry {
  private ids: BlockDefinition[] = [];
  private keys = new Map<string, BlockDefinition>();
  private next = DYNAMIC_BLOCK_START_ID;
  constructor() {
    for (const [key, id] of Object.entries(B)) this.add(coreBlock(key.toLowerCase(), id));
  }
  private add(def: BlockDefinition) {
    this.ids[def.id] = def;
    this.keys.set(def.key, def);
  }
  registerCustomBlock(spec: CustomBlockSpec): BlockId {
    const old = this.getByKey(spec.key);
    if (old) return old.id;
    if (this.next > 65535) throw new RangeError('Uint16 block capacity exceeded');
    const id = this.next++;
    this.add({ ...spec, id });
    return id;
  }
  get(id: BlockId) {
    return this.ids[id] ?? this.ids[0];
  }
  getByKey(key: BlockKey) {
    return this.keys.get(key) ?? this.keys.get(key.toLowerCase());
  }
  resolveId(key: BlockKey) {
    return this.getByKey(key)?.id ?? B.AIR;
  }
  listAll() {
    return this.ids.filter(Boolean);
  }
  isSolid(id: BlockId) {
    return this.get(id).solid;
  }
  isOpaque(id: BlockId) {
    return this.get(id).opaque;
  }
  isLiquid(id: BlockId) {
    return !!this.get(id).liquid || this.get(id).shape === 'liquid';
  }
  isClimbable(id: BlockId) {
    return !!this.get(id).climbable;
  }
}

const equipment: Record<string, [string, ArmorMaterial, string, number[], number]> = {
  wood: ['나무', 'none', '#cb9858', [], 2],
  stone: ['돌', 'none', '#96989f', [], 4],
  iron: ['철', 'iron', '#cfdae0', [2, 6, 5, 2], 6],
  golden: ['황금', 'gold', '#ffcc34', [2, 5, 3, 1], 9],
  diamond: ['다이아몬드', 'diamond', '#51e6df', [3, 8, 6, 3], 8],
  netherite: ['네더라이트', 'netherite', '#72647a', [3, 8, 6, 3], 10]
};
const slots: ArmorSlot[] = ['helmet', 'chestplate', 'leggings', 'boots'];
const ingredients: Record<string, [string, string, number?]> = {
  gold_ingot: ['금괴', 'ffcb29'],
  iron_ingot: ['철괴', 'd1d6db'],
  netherite_ingot: ['네더라이트 주괴', '73647b'],
  netherite_scrap: ['네더라이트 파편', '895748'],
  diamond: ['다이아몬드', '47e9ec'],
  emerald: ['에메랄드', '36d96f'],
  coal: ['석탄', '373344', 80],
  stick: ['막대기', 'b58147', 5],
  raw_iron: ['철 원석', 'dbbfa1'],
  raw_gold: ['금 원석', 'ffc543'],
  clay_ball: ['점토 덩이', 'a5b6cd'],
  brick_item: ['벽돌 조각', 'd27556'],
  quartz: ['석영', 'fff0ed'],
  magma_cream: ['마그마 크림', 'fca120'],
  arrow: ['화살', 'e7dcca'],
  wheat: ['밀', 'faca50'],
  bone_meal: ['뼛가루', 'ebe8de'],
  string: ['실', 'eceafa'],
  leather: ['가죽', 'b66b43'],
  flint: ['부싯돌', '515362'],
  gunpowder: ['화약', '686570'],
  gold_nugget: ['금 조각', 'ffd54c'],
  paper: ['종이', 'fff6df'],
  egg: ['달걀', 'fff4d8'],
  feather: ['깃털', 'edecef'],
  bone: ['뼈', 'e6ddca'],
  prismarine_shard: ['프리즈머린 조각', '4ec5ad'],
  heart_of_the_sea: ['바다의 심장', '288bde'],
  ink_sac: ['먹물', '48456b'],
  honeycomb: ['벌집 조각', 'ffa82b'],
  ghast_tear: ['가스트의 눈물', 'cdf2ef']
};
export class ItemRegistry {
  private items = new Map<ItemId, ItemDefinition>();
  constructor(blocks = new BlockRegistry()) {
    for (const block of blocks.listAll()) this.registerBlock(block);
    for (const [prefix, [title, armorMaterial, iconColor, defense, speed]] of Object.entries(equipment)) {
      if (defense.length)
        slots.forEach((armorSlot, i) =>
          this.registerCustomItem({
            id: prefix + '_' + armorSlot,
            name: title + ' ' + ['투구', '흉갑', '레깅스', '부츠'][i],
            category: 'armor',
            maxStack: 1,
            armorSlot,
            armorMaterial,
            iconColor,
            armorDefense: defense[i]
          })
        );
      const kinds: ToolKind[] = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe'];
      kinds.forEach((toolKind, i) =>
        this.registerCustomItem({
          id: prefix + '_' + toolKind,
          name: title + ' ' + ['검', '곡괭이', '도끼', '삽', '괭이'][i],
          category: i ? 'tool' : 'weapon',
          maxStack: 1,
          iconColor,
          toolKind,
          toolTier: prefix === 'golden' ? 'gold' : (prefix as ToolTier),
          miningMultiplier: speed,
          attackDamage:
            (prefix === 'golden' ? 0 : Math.min(4, Math.floor(speed / 2) - 1)) + [4, 2, 4, 2, 1][i]
        })
      );
    }
    for (const [id, [name, color, fuelSeconds]] of Object.entries(ingredients))
      this.registerCustomItem({
        id,
        name,
        iconColor: '#' + color,
        category: 'material',
        maxStack: 64,
        fuelSeconds
      });
    const food: Record<string, [string, number, string, number?]> = {
      rotten_flesh: ['썩은 살점', 2, '986146', 0],
      apple: ['사과', 4, 'ef3938'],
      golden_apple: ['황금 사과', 4, 'ffca27', 8],
      bread: ['빵', 5, 'd89137'],
      raw_porkchop: ['생 돼지고기', 3, 'f89093'],
      cooked_porkchop: ['구운 돼지고기', 8, 'b25833'],
      chorus_fruit: ['후렴과', 4, 'b782bc'],
      carrot: ['당근', 3, 'ff8628'],
      kelp: ['다시마', 2, '67ae45'],
      tropical_fish_item: ['열대어', 3, 'ff843c']
    };
    for (const [id, [name, foodRestore, color, healRestore]] of Object.entries(food))
      this.registerCustomItem({
        id,
        name,
        category: 'food',
        maxStack: 64,
        iconColor: '#' + color,
        foodRestore,
        healRestore: healRestore ?? 1,
        placesBlockKey: id === 'carrot' ? 'carrot_crop' : undefined
      });
    const special: Record<string, [string, Partial<ItemDefinition>?]> = {
      trident: ['삼지창', { category: 'weapon', toolKind: 'trident', attackDamage: 9, iconColor: '#36c9c2' }],
      builder_wand: ['건축 지팡이', { category: 'tool', toolKind: 'wand', iconColor: '#f5c747' }],
      oak_boat: ['참나무 보트', { iconColor: '#b7854b' }],
      turtle_helmet: [
        '거북 등딱지 투구',
        {
          category: 'armor',
          armorSlot: 'helmet',
          armorMaterial: 'turtle',
          armorDefense: 2,
          iconColor: '#3ea357'
        }
      ],
      water_breathing_potion: ['수중 호흡 물약', { category: 'food', maxStack: 16, iconColor: '#39a7ff' }],
      fire_resistance_potion: ['화염 저항 물약', { category: 'food', maxStack: 16, iconColor: '#ff7b29' }],
      night_vision_potion: ['야간 투시 물약', { category: 'food', maxStack: 16, iconColor: '#6663ff' }],
      swiftness_potion: ['신속 물약', { category: 'food', maxStack: 16, iconColor: '#7be6ff' }],
      snowball: ['눈덩이', { maxStack: 16, iconColor: '#e6f6ff' }],
      elytra: [
        '겉날개',
        {
          category: 'armor',
          armorMaterial: 'elytra',
          armorSlot: 'chestplate',
          enablesElytra: true,
          iconColor: '#8679b5'
        }
      ],
      hoe: ['괭이', { category: 'tool', toolKind: 'hoe', toolTier: 'iron', miningMultiplier: 5 }],
      shears: ['가위', { category: 'tool', toolKind: 'shears', miningMultiplier: 8 }],
      flint_and_steel: ['부싯돌과 부시', { category: 'tool', toolKind: 'flint_and_steel' }],
      bow: ['활', { category: 'weapon', attackDamage: 5 }],
      crossbow: ['쇠뇌', { category: 'weapon', attackDamage: 8 }],
      firework_rocket: ['폭죽 로켓', { maxStack: 64, iconColor: '#fc484b' }],
      ender_pearl: ['엔더 진주', { maxStack: 16, iconColor: '#2ebaae' }],
      redstone: [
        '레드스톤',
        { category: 'redstone', placesBlockKey: 'redstone_dust', maxStack: 64, iconColor: '#eb2028' }
      ],
      wheat_seeds: ['밀 씨앗', { placesBlockKey: 'wheat_crop', maxStack: 64, iconColor: '#85bb48' }],
      end_crystal_item: ['엔드 수정', { maxStack: 64, iconColor: '#f189fa' }],
      water_bucket: ['물 양동이', { placesBlockKey: 'water' }],
      lava_bucket: ['용암 양동이', { placesBlockKey: 'lava', fuelSeconds: 1000 }],
      bucket: ['양동이', { maxStack: 16 }],
      star_seed: ['별 씨앗', { maxStack: 64, iconColor: '#ffe476' }],
      bed_item: ['침대', { placesBlockKey: 'bed_foot' }],
      oak_door_item: ['참나무 문', { placesBlockKey: 'oak_door_bottom', maxStack: 64 }],
      iron_door_item: ['철문', { placesBlockKey: 'iron_door_bottom', maxStack: 64 }]
    };
    for (const [id, [name, def]] of Object.entries(special))
      this.registerCustomItem({ id, name, category: 'special', maxStack: 1, ...def });
    // A biome can supply the actual block and its face tile before or after item setup.
    if (!this.items.has('sponge'))
      this.registerCustomItem({
        id: 'sponge',
        name: '스펀지',
        category: 'block',
        maxStack: 64,
        iconColor: '#edcf55',
        placesBlockKey: 'sponge'
      });
  }
  registerBlock(b: BlockDefinition) {
    if (this.items.has(b.key) && b.key !== 'sponge') return;
    this.registerCustomItem({
      id: b.key,
      name: b.name,
      category: b.material === 'redstone' ? 'redstone' : 'block',
      maxStack: 64,
      placesBlockKey: b.key,
      iconTile: b.faces.front ?? b.faces.side,
      iconColor: b.mapColor,
      fuelSeconds: b.material === 'wood' ? 15 : undefined
    });
  }
  registerCustomItem(def: ItemDefinition) {
    this.items.set(def.id, { codexKey: def.id, ...def });
  }
  get(id: ItemId) {
    return this.items.get(id);
  }
  listAll() {
    return Array.from(this.items.values());
  }
  findByBlockKey(key: BlockKey) {
    return this.listAll().find((i) => i.placesBlockKey === key || i.placesBlockKey === key.toLowerCase());
  }
}
