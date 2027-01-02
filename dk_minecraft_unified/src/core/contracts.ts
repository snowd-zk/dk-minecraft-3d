/**
 * DK Minecraft Unified 3D — Shared Type Contracts & Canonical IDs
 *
 * All core engine, biome plugin, entity, gameplay system, persistence, and UI
 * modules import shared types and IDs exclusively from this contract file.
 * Adding a new biome requires only dropping a `*.biome.ts` file under `src/biomes/`.
 */

export type DimensionId = 'overworld' | 'nether' | 'end' | (string & {});
export type BiomeId = string;
export type BlockId = number;
export type BlockKey = string;
export type ItemId = string;
export type TileKey = string;
export type MobTypeId = string;

export type GameMode = 'survival' | 'creative';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';
export const DIFFICULTY_RANK: Record<Difficulty, number> = { peaceful: 0, easy: 1, normal: 2, hard: 3 };
export type PlayPreset = 'survival' | 'ocean' | 'builder' | 'boss_rush';
export type WeatherKind = 'clear' | 'rain' | 'snow' | 'storm';
export type CameraMode = 'third_back' | 'first_person' | 'third_front';
export type ArmorSlot = 'helmet' | 'chestplate' | 'leggings' | 'boots';
export type ToolKind =
  'none' | 'axe' | 'pickaxe' | 'shovel' | 'hoe' | 'sword' | 'shears' | 'flint_and_steel' | 'trident' | 'wand';
export type ToolTier = 'none' | 'wood' | 'stone' | 'iron' | 'gold' | 'diamond' | 'netherite';
export type ArmorMaterial =
  'none' | 'leather' | 'iron' | 'gold' | 'diamond' | 'netherite' | 'elytra' | 'turtle';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;
export const SEA_LEVEL = 42;
export const NETHER_LAVA_LEVEL = 31;
export const DYNAMIC_BLOCK_START_ID = 200;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Canonical built-in block numeric IDs (Uint16-backed; custom biome blocks allocate >= 200). */
export const CORE_BLOCKS = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  COBBLESTONE: 4,
  BEDROCK: 5,
  SAND: 6,
  GRAVEL: 7,
  CLAY: 8,
  WATER: 9,

  OAK_LOG: 10,
  OAK_LEAVES: 11,
  OAK_PLANKS: 12,
  BIRCH_LOG: 13,
  BIRCH_LEAVES: 14,
  BIRCH_PLANKS: 15,
  RED_BRICK: 16,
  STONE_BRICK: 17,
  MOSSY_STONE_BRICK: 18,
  GLASS: 19,
  GLASS_PANE: 20,
  BOOKSHELF: 21,
  WOOL_WHITE: 22,
  WOOL_RED: 23,
  FARMLAND: 24,
  DIRT_PATH: 25,
  WHEAT_CROP: 26,
  CARROT_CROP: 27,
  OAK_SAPLING: 28,
  TALL_GRASS: 29,
  POPPY: 30,

  COAL_ORE: 31,
  IRON_ORE: 32,
  GOLD_ORE: 33,
  DIAMOND_ORE: 34,
  GOLD_BLOCK: 35,
  DIAMOND_BLOCK: 36,
  QUARTZ_BLOCK: 37,
  AMETHYST_BLOCK: 38,

  CRAFTING_TABLE: 40,
  FURNACE: 41,
  CHEST: 42,
  BED_HEAD: 43,
  BED_FOOT: 44,
  OAK_DOOR_BOTTOM: 45,
  OAK_DOOR_TOP: 46,
  IRON_DOOR_BOTTOM: 47,
  IRON_DOOR_TOP: 48,
  OAK_FENCE: 49,
  OAK_FENCE_GATE: 50,
  TORCH: 51,
  SOUL_LANTERN: 52,
  GOLDEN_LANTERN: 53,
  LADDER: 54,
  BRICK_STAIRS: 55,
  OAK_STAIRS: 56,
  BRICK_SLAB: 57,
  STONE_SLAB: 58,
  CARPET_RED: 59,
  FLOWER_POT: 60,
  CAKE: 61,
  BELL: 62,

  OBSIDIAN: 65,
  CRYING_OBSIDIAN: 66,
  NETHER_PORTAL: 67,
  END_PORTAL: 68,
  END_PORTAL_FRAME: 69,
  END_GATEWAY: 70,
  REDSTONE_DUST: 71,
  LEVER: 72,
  PRESSURE_PLATE: 73,
  REDSTONE_LAMP: 74,
  NOTE_BLOCK: 75,

  NETHERRACK: 80,
  CRIMSON_NYLIUM: 81,
  CRIMSON_STEM: 82,
  CRIMSON_PLANKS: 83,
  NETHER_WART_BLOCK: 84,
  SHROOMLIGHT: 85,
  WEEPING_VINES: 86,
  CRIMSON_FUNGUS: 87,
  BLACKSTONE: 88,
  POLISHED_BLACKSTONE_BRICKS: 89,
  GILDED_BLACKSTONE: 90,
  NETHER_GOLD_ORE: 91,
  NETHER_QUARTZ_ORE: 92,
  ANCIENT_DEBRIS: 93,
  MAGMA_BLOCK: 94,
  LAVA: 95,
  GLOWSTONE: 96,
  SOUL_SAND: 97,
  NETHER_BRICK: 98,

  END_STONE: 105,
  END_STONE_BRICK: 106,
  PURPUR_BLOCK: 107,
  PURPUR_PILLAR: 108,
  CHORUS_PLANT: 109,
  CHORUS_FLOWER: 110,
  IRON_BARS: 111,
  MAGENTA_GLASS: 112,
  END_ROD: 113,
  DRAGON_EGG: 114
} as const;

export type CoreBlockName = keyof typeof CORE_BLOCKS;

export type BlockRenderShape =
  | 'cube'
  | 'cross'
  | 'liquid'
  | 'slab'
  | 'stairs'
  | 'fence'
  | 'fence_gate'
  | 'door'
  | 'bed'
  | 'torch'
  | 'lantern'
  | 'ladder'
  | 'chest'
  | 'furnace'
  | 'carpet'
  | 'plate'
  | 'lever'
  | 'redstone_dust'
  | 'crop'
  | 'pane'
  | 'bell'
  | 'cake'
  | 'flower_pot'
  | 'dragon_egg'
  | 'end_rod'
  | 'iron_bars'
  | 'portal';

export type BlockMaterial =
  | 'air'
  | 'dirt'
  | 'grass'
  | 'wood'
  | 'stone'
  | 'metal'
  | 'glass'
  | 'wool'
  | 'sand'
  | 'leaves'
  | 'liquid'
  | 'nether'
  | 'end'
  | 'redstone';

export interface TileSpec {
  key: TileKey;
  /** Optional base hex tint used for fallback or minimap color */
  baseColor: string;
  /** Procedural 16x16 canvas painter */
  paint: (ctx: CanvasRenderingContext2D, size: number, rng: () => number) => void;
  /** Whether tile contains alpha cutout or translucent pixels */
  transparent?: boolean;
  /** Optional animated frame count (e.g. water/lava/portal shimmer) */
  animated?: boolean;
}

export interface BlockFaces {
  top: TileKey;
  bottom: TileKey;
  side: TileKey;
  front?: TileKey;
}

export interface BlockDefinition {
  id: BlockId;
  key: BlockKey;
  name: string;
  material: BlockMaterial;
  shape: BlockRenderShape;
  solid: boolean;
  opaque: boolean;
  liquid?: boolean;
  climbable?: boolean;
  indestructible?: boolean;
  /** Base mining time in seconds by hand */
  hardness: number;
  preferredTool?: ToolKind;
  minToolTier?: ToolTier;
  /** Emitted block light level (0..15) */
  lightEmission: number;
  /** Whether block counts as gold-valued for Piglin anger rules */
  piglinGuardedGold?: boolean;
  /** Damage per second on contact (e.g. lava, magma) */
  contactDamage?: number;
  /** Item dropped when mined; defaults to block's own item key */
  dropItem?: ItemId | null;
  dropCount?: number;
  /** Optional alternate drop when mined with shears */
  shearDropItem?: ItemId;
  /** Map color hex for minimap & previews */
  mapColor: string;
  faces: BlockFaces;
  /** Whether interacting (right click / context button) triggers a handler */
  interactive?: boolean;
  /** Optional codex unlock key for dk_mc_profile_v1 */
  codexKey?: string;
}

/** Custom block declaration authored inside a BiomeDefinition plugin (ID assigned automatically). */
export type CustomBlockSpec = Omit<BlockDefinition, 'id'>;

export type ItemCategory =
  | 'block'
  | 'tool'
  | 'weapon'
  | 'armor'
  | 'food'
  | 'material'
  | 'redstone'
  | 'special';

export interface ItemDefinition {
  id: ItemId;
  name: string;
  category: ItemCategory;
  maxStack: number;
  /** If placeable, links to block key (resolved via BlockRegistry) */
  placesBlockKey?: BlockKey;
  /** Tile key used to render inventory/hotbar icon, or custom icon key */
  iconTile?: TileKey;
  iconColor?: string;
  toolKind?: ToolKind;
  toolTier?: ToolTier;
  miningMultiplier?: number;
  attackDamage?: number;
  armorSlot?: ArmorSlot;
  armorMaterial?: ArmorMaterial;
  armorDefense?: number;
  /** True for chestplate elytra or combined netherite+elytra */
  enablesElytra?: boolean;
  /** True if item restores hunger/HP when eaten */
  foodRestore?: number;
  healRestore?: number;
  /** True if fuel in furnace (seconds of burn time) */
  fuelSeconds?: number;
  codexKey?: string;
}

export interface InventoryStack {
  itemId: ItemId;
  count: number;
}

export interface EquipmentState {
  helmet: ItemId | null;
  chestplate: ItemId | null;
  leggings: ItemId | null;
  boots: ItemId | null;
  /** Dedicated wing toggle/slot so Netherite Chestplate + 3D Elytra can be worn together as in DK themes */
  elytraEquipped: boolean;
}

export interface ClimateParams {
  /** -1 (frozen) to +1 (scorching) */
  temperature: number;
  /** -1 (arid) to +1 (lush/wet) */
  humidity: number;
  /** -1 (ocean/basin) to +1 (highland/peaks) */
  continentalness: number;
  /** -1 to +1 extra axis for rare/special biomes */
  weirdness?: number;
  /** Selection radius / priority weight (default 1.0) */
  weight?: number;
}

export interface BiomeAtmosphere {
  skyColor: string;
  horizonColor?: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  /** Optional ambient particle style */
  particleStyle?:
    'none' | 'spores_crimson' | 'ash' | 'embers' | 'end_dust' | 'fireflies' | 'snow' | 'petals' | 'bubbles';
  particleColor?: string;
  ambientSound?: 'overworld_day' | 'forest' | 'cavern' | 'nether_wastes' | 'crimson_forest' | 'end_void';
}

export interface OreRule {
  blockKey: BlockKey;
  minY: number;
  maxY: number;
  veinsPerChunk: number;
  veinSize: number;
  replaceBlockKey?: BlockKey;
}

export interface BiomeSurfaceConfig {
  topBlock: BlockKey;
  subBlock: BlockKey;
  subDepth?: number;
  underwaterBlock?: BlockKey;
  stoneBlock: BlockKey;
  fluidBlock?: BlockKey;
  fluidLevel?: number;
  baseHeight: number;
  heightAmplitude: number;
  detailAmplitude?: number;
  frequency?: number;
  caveDensity?: number;
  /** Optional nether-style roof ceiling height (e.g. 112) */
  ceilingHeight?: number;
  ores?: OreRule[];
}

export interface MobSpawnRule {
  mobType: MobTypeId;
  weight: number;
  minPack: number;
  maxPack: number;
  maxPerArea: number;
  timeOfDay?: 'any' | 'day' | 'night';
  minDifficulty?: Difficulty;
  surfaceOnly?: boolean;
  aquatic?: boolean;
}

export interface WorldMarker {
  id: string;
  type:
    | 'village_center'
    | 'villager_spawn'
    | 'end_crystal'
    | 'dragon_fountain'
    | 'end_gateway'
    | 'bastion'
    | 'sky_ring'
    | 'portal_ruin'
    | 'star_seed'
    | 'mob_pack'
    | 'ocean_monument'
    | 'shipwreck'
    | 'igloo'
    | 'pyramid'
    | 'cherry_shrine'
    | 'soul_fossil'
    | (string & {});
  dimension: DimensionId;
  x: number;
  y: number;
  z: number;
  data?: Record<string, unknown>;
}

export interface StructureContext {
  readonly dimension: DimensionId;
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly worldSeed: number;
  readonly rng: () => number;
  noise2D(x: number, z: number): number;
  noise3D(x: number, y: number, z: number): number;
  resolveBlockId(key: BlockKey): BlockId;
  getBlock(wx: number, wy: number, wz: number): BlockId;
  setBlock(wx: number, wy: number, wz: number, block: BlockId | BlockKey, meta?: number): void;
  setMeta(wx: number, wy: number, wz: number, meta: number): void;
  getSurfaceY(wx: number, wz: number): number;
  fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    block: BlockId | BlockKey,
    meta?: number
  ): void;
  placeTree(
    wx: number,
    wy: number,
    wz: number,
    kind: 'oak' | 'birch' | 'crimson_fungus' | 'ember_cap' | 'spruce' | 'cherry' | 'palm'
  ): void;
  addMarker(marker: Omit<WorldMarker, 'id' | 'dimension'>): void;
}

/**
 * Self-contained Biome Plugin Contract.
 * Drop any `*.biome.ts` exporting `default: BiomeDefinition` into `src/biomes/`
 * and it is auto-discovered with zero edits to the core engine.
 */
export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  englishName: string;
  description: string;
  dimension: DimensionId;
  /** Hex color shown on minimap and biome explorer UI */
  previewColor: string;
  /** Optional teleport/warp hint coordinates if biome prefers a landmark region */
  landmarkCoord?: Vec3;
  /** Apply this climate and spawn table to the landmark chunk and this many rings around it. */
  landmarkChunkRadius?: number;
  climate: ClimateParams;
  atmosphere: BiomeAtmosphere;
  surface: BiomeSurfaceConfig;
  /** Optional custom procedural tiles registered automatically into TextureAtlas */
  customTiles?: TileSpec[];
  /** Optional custom blocks registered automatically into BlockRegistry */
  customBlocks?: CustomBlockSpec[];
  /** Optional custom items registered automatically into ItemRegistry */
  customItems?: ItemDefinition[];
  /** Optional custom height override for special dimensions (e.g. End islands) */
  computeHeight?: (wx: number, wz: number, noise2D: (x: number, z: number) => number, seed: number) => number | null;
  /** Optional chunk decoration & structure generation hook */
  populateChunk?: (ctx: StructureContext) => void;
  /** Declarative mob spawn rules resolved via MobRegistry */
  spawns: MobSpawnRule[];
}

export interface DimensionDefinition {
  id: DimensionId;
  name: string;
  englishName: string;
  hasDayNightCycle: boolean;
  hasSkyLight: boolean;
  hasCeiling: boolean;
  ceilingY?: number;
  voidRescueY: number;
  defaultSpawn: Vec3;
  defaultBiomeId: BiomeId;
  baseAtmosphere: BiomeAtmosphere;
}

export interface RaycastHit {
  hit: boolean;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  blockId: BlockId;
}

export interface WorldAccess {
  readonly dimension: DimensionId;
  readonly seed: number;
  getBlock(x: number, y: number, z: number): BlockId;
  setBlock(x: number, y: number, z: number, blockId: BlockId, meta?: number, markUserEdit?: boolean): void;
  getMeta(x: number, y: number, z: number): number;
  setMeta(x: number, y: number, z: number, meta: number): void;
  getLight(x: number, y: number, z: number): { sky: number; block: number; combined: number };
  getBiomeAt(x: number, z: number): BiomeDefinition;
  getSurfaceY(x: number, z: number): number;
  getMarkers(type?: WorldMarker['type']): WorldMarker[];
  addMarker(marker: Omit<WorldMarker, 'id' | 'dimension'>): WorldMarker;
  removeMarker(id: string): void;
  ensureChunksAround(x: number, z: number, radiusChunks?: number): void;
  findBiomeCoordinates(biomeId: BiomeId, fromX?: number, fromZ?: number): Vec3 | null;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  hunger: number;
  maxHunger: number;
  xp: number;
  level: number;
  onGround: boolean;
  inWater: boolean;
  /** Eye-level water, independent of wading or floating in a boat. */
  submerged?: boolean;
  oxygen?: number;
  maxOxygen?: number;
  waterBreathingTimer?: number;
  fireResistanceTimer?: number;
  nightVisionTimer?: number;
  speedTimer?: number;
  inBoat?: boolean;
  keepInventory?: boolean;
  playPreset?: PlayPreset;
  inLava: boolean;
  isGliding: boolean;
  isFlying: boolean;
  isSneaking: boolean;
  rocketBoostTimer: number;
  hurtCooldown: number;
  regenTimer?: number;
  rocketFlight?: boolean;
  dimension: DimensionId;
  spawnPoint: { dimension: DimensionId; x: number; y: number; z: number };
  gameMode: GameMode;
  difficulty: Difficulty;
  cameraMode: CameraMode;
  equipment: EquipmentState;
}

export interface CraftingRecipe {
  id: string;
  name: string;
  category: 'basic' | 'tools' | 'furniture' | 'building' | 'redstone' | 'combat' | 'food';
  requiresTable: boolean;
  /** Compact 2x2 or 3x3 visual grid pattern for the crafting UI */
  grid: (ItemId | null)[][];
  ingredients: { itemId: ItemId; count: number }[];
  result: InventoryStack;
}

export interface SmeltRecipe {
  input: ItemId;
  output: ItemId;
  outputCount: number;
  cookSeconds: number;
  xp: number;
}

export interface FurnaceState {
  key: string;
  input: InventoryStack | null;
  fuel: InventoryStack | null;
  output: InventoryStack | null;
  burnTime: number;
  burnTimeMax: number;
  cookProgress: number;
  cookTimeTotal: number;
}

export interface ChestState {
  key: string;
  slots: (InventoryStack | null)[];
}

export interface TradeOffer {
  id: string;
  profession: 'farmer' | 'shepherd' | 'carpenter' | 'weaponsmith';
  cost: InventoryStack;
  reward: InventoryStack;
  label: string;
}

export interface BossBarState {
  visible: boolean;
  title: string;
  hp: number;
  maxHp: number;
  color: string;
  subtitle?: string;
}

export interface DroppedItemSnapshot {
  id: string;
  itemId: ItemId;
  count: number;
  x: number;
  y: number;
  z: number;
}

export interface SharedProfileV1 {
  version: number;
  themesPlayed: Record<string, boolean>;
  badges: Record<string, boolean>;
  codex: Record<string, boolean>;
  stats: {
    blocksPlaced: number;
    logsChopped: number;
    farmHarvested: number;
    oresMined: number;
    itemsCrafted: number;
    flyDistanceMeters: number;
    redstoneTriggered: number;
    endermenSlain: number;
    dragonsSlain: number;
    piglinsSlain: number;
    magmaCubesSlain: number;
    sleeps: number;
    barters: number;
  };
}

export interface WorldSaveSnapshot {
  version: number;
  slotId: string;
  name: string;
  seed: number;
  updatedAt: number;
  dayNumber: number;
  dayClock: number;
  player: PlayerState;
  hotbar: (InventoryStack | null)[];
  inventory: (InventoryStack | null)[];
  selectedSlot: number;
  /** Per-dimension user block edits encoded as "x,y,z" -> [blockId, meta] */
  edits: Record<string, Record<string, [number, number]>>;
  chests: Record<string, ChestState>;
  furnaces: Record<string, FurnaceState>;
  dragonDefeated: boolean;
  starSeedsCollected: string[];
  playPreset?: PlayPreset;
  weather?: WeatherKind;
  achievements?: string[];
  stats?: Record<string, number>;
  completedQuests?: string[];
  questProgress?: { id: string; count: number };
}

export type SoundKind =
  | 'step_grass'
  | 'step_stone'
  | 'step_wood'
  | 'step_sand'
  | 'step_nether'
  | 'break'
  | 'place'
  | 'pickup'
  | 'craft'
  | 'sword_swing'
  | 'hit'
  | 'hurt'
  | 'bow'
  | 'rocket'
  | 'elytra'
  | 'portal'
  | 'door'
  | 'chest'
  | 'bell'
  | 'sleep'
  | 'eat'
  | 'shear'
  | 'piglin_snort'
  | 'piglin_angry'
  | 'piglin_barter'
  | 'magma_jump'
  | 'enderman_teleport'
  | 'dragon_roar'
  | 'creeper_hiss'
  | 'explosion'
  | 'level_up'
  | 'redstone'
  | 'note'
  | 'splash'
  | 'bubbles'
  | 'trident_throw'
  | 'trident_riptide'
  | 'potion'
  | 'thunder'
  | 'guardian_beam'
  | 'ghast_cry'
  | 'fireball'
  | 'wand_build';

export interface GameEventMap {
  'weather:changed': { weather: WeatherKind };
  'potion:drank': { itemId: ItemId };
  'trident:riptide': Vec3;
  'ghast:deflected': Vec3;
  'builder:stamped': { blueprint: string; blocks: number };
  'achievement:unlocked': {
    id: string;
    title: string;
    tier: 'bronze' | 'silver' | 'gold' | 'legendary';
    xp: number;
  };
  'boat:toggled': { inBoat: boolean };
  'block:broken': { x: number; y: number; z: number; blockId: BlockId; dimension: DimensionId; byPlayer: boolean; meta?: number };
  'block:placed': { x: number; y: number; z: number; blockId: BlockId; meta: number; dimension: DimensionId };
  'block:interact': { x: number; y: number; z: number; blockId: BlockId; dimension: DimensionId };
  'item:spawn_drop': { itemId: ItemId; count: number; x: number; y: number; z: number; dimension: DimensionId };
  'item:picked': { itemId: ItemId; count: number; source?: 'villager' | 'sheep' | 'marker' | 'drop' };
  'ring:passed': { rocket: boolean };
  'bell:rung': Vec3 & { dimension: DimensionId };
  'device:activated': Vec3 & { dimension: DimensionId; noteIndex?: number };
  'item:crafted': { recipeId: string; itemId: ItemId; count: number };
  'item:smelted': { itemId: ItemId; count: number; dimension?: DimensionId };
  'mob:killed': { byPlayer?: boolean; mobType: MobTypeId; x: number; y: number; z: number; dimension: DimensionId };
  'mob:damaged': { mobType: MobTypeId; amount: number; remainingHp: number };
  'piglin:aggro': { count: number; reason: 'attack' | 'gold_mine' | 'no_gold_armor' };
  'piglin:bartered': { rewardItem: ItemId; count: number };
  'dragon:defeated': { x: number; y: number; z: number };
  'bossbar:update': BossBarState;
  'dimension:request_travel': { targetDimension: DimensionId; targetPos?: Vec3; targetBiomeId?: BiomeId };
  'dimension:changed': { from: DimensionId; to: DimensionId };
  'biome:entered': { biome: BiomeDefinition };
  'player:damaged': { amount: number; source: string };
  'player:slept': { dayNumber: number };
  'villager:open_trade': { profession: TradeOffer['profession']; entityId: string };
  'ui:open_modal': { modal: 'crafting' | 'furnace' | 'chest' | 'trade' | 'inventory' | 'biomes' | 'settings' | 'guide'; key?: string; profession?: TradeOffer['profession'] };
  'badge:unlocked': { key: string; title: string; desc: string };
  'codex:unlocked': { key: string };
  'toast:show': { text: string; tone?: 'info' | 'success' | 'warn' | 'epic' };
  'sound:play': { kind: SoundKind; pitch?: number; noteIndex?: number };
}

export interface EventBus {
  on<K extends keyof GameEventMap>(event: K, handler: (payload: GameEventMap[K]) => void): () => void;
  off<K extends keyof GameEventMap>(event: K, handler: (payload: GameEventMap[K]) => void): void;
  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void;
}
