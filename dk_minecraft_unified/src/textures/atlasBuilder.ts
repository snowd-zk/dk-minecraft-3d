import * as THREE from 'three';
import type { ItemDefinition, ItemId, TileKey, TileSpec } from '../core/contracts';
import { BlockRegistry, ItemRegistry } from '../core/registries';
import { mulberry32 } from '../core/noise';
const grid = 64,
  size = 16;
type Context = CanvasRenderingContext2D;
function canvas(width = 16) {
  if (typeof document === 'undefined') return { width, height: width } as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = c.height = width;
  return c;
}
function texture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function tone(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.min(255, Math.max(0, ((n >> shift) & 255) + amount));
  return '#' + (0x1000000 + (channel(16) << 16) + (channel(8) << 8) + channel(0)).toString(16).slice(1);
}
function brush(ctx: Context) {
  const rect = (color: string, x: number, y: number, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const line = (color: string, x: number, y: number, a: number, b: number, weight = 1) => {
    const n = Math.max(1, Math.abs(a - x), Math.abs(b - y));
    for (let i = 0; i <= n; i++)
      rect(color, Math.round(x + ((a - x) * i) / n), Math.round(y + ((b - y) * i) / n), weight, weight);
  };
  return { rect, line };
}
function paintTile(ctx: Context, k: string, base: string, rng: () => number) {
  const { rect: r, line: l } = brush(ctx);
  const rand = (n: number) => Math.floor(rng() * n);
  const dark = tone(base, -45),
    shine = tone(base, 34);
  const grain = (c: string, range = 14, count = 106, w = 2, h = 2) => {
    r(c, 0, 0, 16, 16);
    for (let i = 0; i < count; i++)
      r(tone(c, rand(range * 2) - range), rand(16), rand(16), 1 + rand(w), 1 + rand(h));
  };
  const frame = (x: number, y: number, w: number, h: number, c = dark) => {
    r(c, x, y, w);
    r(c, x, y + h - 1, w);
    r(c, x, y, 1, h);
    r(c, x + w - 1, y, 1, h);
  };
  if (k === 'air') return;
  if (k === 'missing') {
    r('#382447', 0, 0, 16, 16);
    r('#fc72cf', 0, 0, 8, 8);
    r('#fc72cf', 8, 8, 8, 8);
    return;
  }
  if (k.includes('glass')) {
    ctx.globalAlpha = 0.32;
    r(base, 0, 0, 16, 16);
    ctx.globalAlpha = 0.86;
    frame(0, 0, 16, 16, shine);
    l('#ffffff', 2, 7, 7, 2);
    l(shine, 9, 13, 13, 9);
    return;
  }
  if (/crop_[0-3]|poppy|tall_grass|sapling|crimson_fungus|weeping_vines/.test(k)) {
    const age = k.includes('crop') ? Number(k.slice(-1)) : 3,
      leaf = age === 3 && k.includes('wheat') ? '#d7aa38' : '#589e39';
    if (k === 'weeping_vines') {
      for (let x = 2; x <= 14; x += 5) {
        r(dark, x, 0, 1, 14);
        for (let j = 0; j < 4; j++) r(j % 2 ? shine : base, x + (j % 2 ? -2 : 0), j * 4, 3, 3);
      }
      return;
    }
    if (k === 'poppy' || k === 'crimson_fungus' || k === 'oak_sapling') {
      r(k === 'oak_sapling' ? '#885030' : leaf, 7, 5, 2, 11);
      l(leaf, 7, 13, 3, 9, 2);
      l(leaf, 9, 11, 12, 8, 2);
      r(dark, 4, 3, 8, 5);
      r(base, 2, 3, 12, 3);
      r(base, 5, 1, 6, 6);
      r(shine, 4, 3, 3, 2);
      r('#ffcf4a', 8, 4, 2, 2);
      return;
    }
    for (let x = 1; x < 16; x += 3) {
      const y = 13 - age * 3 - rand(3);
      l(leaf, x, 15, x + rand(3) - 1, y);
      l('#8abb44', x, 14, x - 2, y + 2);
      if (age > 1)
        r(k.includes('carrot') ? '#ef7925' : '#ffdc63', x - 1, k.includes('carrot') ? 13 : y, 2, 3);
    }
    return;
  }
  if (/leaves/.test(k)) {
    grain(base, 26);
    for (let i = 0; i < 40; i++) ctx.clearRect(rand(16), rand(16), 1 + rand(2), 1);
    return;
  }
  if (k === 'water') ctx.globalAlpha = 0.69;
  grain(base, /netherrack|end_stone|gravel|bedrock|blackstone/.test(k) ? 29 : 14);
  if (/grass_side|nylium_side|farmland_side|dirt_path_side/.test(k)) {
    grain(k.includes('nylium') ? '#7a393d' : '#966243');
    for (let x = 0; x < 16; x++) r(tone(base, rand(32) - 16), x, 0, 1, 3 + rand(4));
  } else if (k === 'grass_top' || k === 'crimson_nylium_top' || k === 'nether_wart_block') {
    grain(base, 23, 160, 2, 3);
    for (let i = 0; i < 15; i++) r(shine, rand(16), rand(16), 2);
  } else if (k.includes('farmland')) {
    for (let x = 0; x < 16; x += 4) {
      r(dark, x, 0, 1, 16);
      r(shine, x + 1, 0, 1, 16);
    }
  } else if (/_ore|gilded_blackstone/.test(k)) {
    grain(k.startsWith('nether') ? '#803c3d' : k.startsWith('gilded') ? '#322c39' : '#89888b', 18);
    for (const [x, y] of [
      [2, 1],
      [10, 3],
      [5, 7],
      [1, 12],
      [12, 11],
      [8, 14]
    ]) {
      r(dark, x - 1, y, 4, 3);
      r(base, x, y - 1, 3, 3);
      r(shine, x, y - 1, 2);
      r(base, x - 1, y);
    }
  } else if (k.includes('log_top') || k.includes('stem_top') || k === 'ancient_debris_top') {
    const end = k.includes('log') ? '#d4ae75' : base;
    for (let i = 1; i <= 7; i++) frame(i, i, 16 - i * 2, 16 - i * 2, tone(end, i % 2 ? 8 : -23));
    r(dark, 5, 6, 4);
  } else if (/log_side|stem_side|pillar_side/.test(k)) {
    grain(base, 23, 80, 2, 7);
    for (let i = 0; i < 15; i++)
      r(k.includes('birch') ? '#474049' : dark, rand(16), rand(16), k.includes('birch') ? 3 : 1, 1 + rand(4));
  } else if (/planks|brick|debris_side/.test(k)) {
    const wood = k.includes('planks'),
      mortar = k === 'red_brick' ? '#d5bda4' : dark;
    for (let y = 0; y < 16; y += 4) {
      r(mortar, 0, y + 3, 16);
      r(shine, 0, y, 16);
      for (let x = y % 8 ? 4 : 0; x < 16; x += wood ? 16 : 8) r(mortar, x, y, 1, 4);
      if (wood) r(dark, rand(14), y + 2, 3);
    }
    if (k.includes('mossy')) for (let i = 0; i < 23; i++) r('#517638', rand(16), rand(16), 2, 2);
  } else if (/cobblestone|magma_block|glowstone|shroomlight|soul_sand|redstone_lamp/.test(k)) {
    grain(k === 'magma_block' ? '#ff872b' : dark, 22);
    for (let y = 0; y < 16; y += 4)
      for (let x = y % 8 ? -2 : 0; x < 16; x += 5) {
        r(k === 'magma_block' ? '#4e2220' : base, x, y, 4, 3);
        r(k === 'magma_block' ? '#8d3120' : shine, x + 1, y, 2);
        if (k === 'soul_sand') {
          r(dark, x + 1, y + 1);
          r(dark, x + 3, y + 1);
        }
      }
    if (k === 'redstone_lamp') {
      frame(0, 0, 16, 16, '#562f28');
      frame(3, 3, 10, 10, '#7e4836');
      r('#fff0a0', 6, 6, 4, 4);
    }
  } else if (/water|lava|portal$|gateway|obsidian|dragon_egg/.test(k)) {
    for (let i = 0; i < 23; i++) {
      const x = rand(16),
        y = rand(16),
        c = k === 'lava' ? '#ffc628' : k === 'crying_obsidian' ? '#cc43ff' : shine;
      r(c, x, y, 1 + rand(5));
      if (!k.includes('water')) r(c, x, y, 1, rand(4));
    }
    if (k.includes('portal') || k.includes('gateway')) {
      for (let i = 0; i < 12; i++) r('#fff5fa', rand(16), rand(16));
      ctx.clearRect(2, 2, 1, 2);
    }
  } else if (k.includes('wool')) {
    for (let j = 0; j < 16; j++) for (let i = j % 2; i < 16; i += 3) r(tone(base, 10), i, j);
  } else if (k === 'bookshelf') {
    for (const y of [1, 9])
      for (let x = 1; x < 16; x += 2) {
        r(['#7d2028', '#304580', '#5c833e', '#d5ad45'][rand(4)], x, y, 2, 6);
        r('#edbb6a', x, y + 1);
      }
  } else if (k.includes('crafting')) {
    frame(0, 0, 16, 16, '#533128');
    if (k.endsWith('top'))
      for (let i = 2; i <= 14; i += 4) {
        r(dark, 2, i, 13);
        r(dark, i, 2, 1, 13);
      }
    else {
      r(dark, 1, 3, 14, 2);
      r('#eee0b9', 4, 3, 2, 8);
      r('#58515a', 3, 3, 5, 3);
      r('#cdcdce', 10, 4, 2, 9);
    }
  } else if (k.includes('furnace')) {
    frame(0, 0, 16, 16);
    if (k.endsWith('front')) {
      r('#302d33', 2, 2, 12, 4);
      r('#201f25', 3, 9, 10, 5);
      r('#a94a29', 4, 12, 8, 2);
      r('#ffad42', 5, 12, 4);
    } else {
      r(dark, 0, 7, 16, 2);
      for (const x of [2, 6, 11]) r(shine, x, 3, 2, 2);
    }
  } else if (k.includes('chest') || k.includes('door')) {
    frame(0, 0, 16, 16, '#483026');
    frame(2, 2, 12, 12);
    if (k.includes('door')) {
      if (k.endsWith('top')) {
        for (const i of [3, 9]) for (const j of [3, 9]) ctx.clearRect(i, j, 4, 4);
      } else r('#ffdb65', 12, 2, 3, 3);
    } else if (!k.endsWith('top')) {
      r('#472b24', 0, 5, 16, 2);
      if (k.endsWith('front')) r('#dadce5', 7, 4, 3, 6);
    }
  } else if (k === 'note_block') {
    frame(0, 0, 16, 16);
    for (let j = 2; j < 15; j += 3) for (let i = 2; i < 15; i += 3) r('#4e3028', i, j, 2, 2);
  } else if (k.includes('bed_')) {
    r('#a3303e', 0, 6, 16, 10);
    r('#f9dbb6', 0, 5, 16);
  } else if (k === 'cake') {
    for (let i = 0; i < 12; i++) r('#d33950', rand(16), rand(16), 2, 2);
    r('#ad6836', 0, 11, 16, 5);
  } else if (/lantern|torch|end_rod|bell/.test(k)) {
    frame(0, 0, 16, 16, '#5c483e');
    r('#fff6c3', 4, 3, 8, 9);
    r(dark, 0, 14, 16, 2);
  } else if (/_block|frame/.test(k)) {
    frame(0, 0, 16, 16);
    frame(1, 1, 14, 14, shine);
    l(shine, 3, 7, 7, 3);
    r(shine, 9, 10, 3);
  } else if (/ladder|iron_bars|lever|plate|flower_pot|redstone_dust/.test(k)) {
    r(shine, 0, 1, 16, 2);
    r(dark, 0, 13, 16, 3);
  }
}
function blockIcon(ctx: Context, k: string) {
  const { rect: r, line: l } = brush(ctx);
  const keep = (x: number, y: number, w: number, h: number) => {
    ctx.clearRect(0, 0, 16, y);
    ctx.clearRect(0, y + h, 16, 16);
    ctx.clearRect(0, y, x, h);
    ctx.clearRect(x + w, y, 16, h);
  };
  if (k.endsWith('_stairs')) ctx.clearRect(8, 0, 8, 8);
  else if (k.endsWith('_slab')) keep(0, 5, 16, 8);
  else if (k === 'carpet_red' || k === 'pressure_plate') keep(0, 7, 16, 4);
  else if (k === 'torch' || k === 'end_rod') {
    keep(6, 1, 4, 6);
    r(k === 'torch' ? '#92552c' : '#eee9d6', 7, 6, 2, 9);
    r('#ffd874', 6, 5, 4, 2);
  } else if (k.endsWith('lantern') || k === 'bell') {
    keep(3, 4, 10, 10);
    r('#604343', 5, 2, 6, 2);
    r('#84757c', 7, 0, 2, 2);
    r('#4b3541', 2, 13, 12, 2);
  } else if (k === 'ladder' || k === 'iron_bars' || k.startsWith('oak_fence')) {
    ctx.clearRect(0, 0, 16, 16);
    const c = k === 'iron_bars' ? '#cdd5db' : '#b67d48';
    for (const x of [2, 11]) r(c, x, 1, 3, 14);
    for (let y = 3; y < 15; y += k === 'ladder' ? 4 : 6) r(c, 1, y, 14, 2);
  } else if (k === 'flower_pot' || k === 'cake') {
    keep(3, 6, 10, 8);
    r(k === 'cake' ? '#fffbf3' : '#76412e', 2, 5, 12, 3);
  } else if (k === 'dragon_egg') {
    keep(2, 1, 12, 14);
    for (let i = 0; i < 4; i++) {
      ctx.clearRect(2, i + 1, 4 - i, 1);
      ctx.clearRect(10 + i, i + 1, 5 - i, 1);
    }
  } else if (k === 'lever') {
    keep(2, 10, 12, 4);
    l('#9f7044', 7, 10, 11, 2, 2);
  } else if (k.includes('door')) keep(3, 0, 10, 16);
}
function itemArt(ctx: Context, item: ItemDefinition) {
  const { rect: r, line: l } = brush(ctx),
    k = item.id,
    c = item.iconColor ?? '#bac7d7';
  const edge = '#292537',
    glow = '#fff3d9',
    shadow = tone(c, -47),
    wood = '#ac6836';
  const jewel = (x: number, y: number, s: number) => {
    r(edge, x + 1, y, s - 2, s);
    r(edge, x, y + 2, s, s - 4);
    r(shadow, x + 2, y + 1, s - 4, s - 2);
    r(c, x + 1, y + 2, s - 2, s - 5);
    r(glow, x + 2, y + 2, 3);
    r(glow, x + 2, y + 3);
  };
  // Each row is a scanline. Dots leave the tile transparent.
  const sprite = (x: number, y: number, rows: string[], accents: Record<string, string> = {}) => {
    const palette: Record<string, string> = { '#': edge, c, s: shadow, h: tone(c, 44), w: glow, ...accents };
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        const pixel = row[dx];
        if (pixel !== '.') r(palette[pixel], x + dx, y + dy);
      }
    });
  };
  if (k === 'trident') {
    sprite(2, 0, [
      '.....#.....',
      '....#w#....',
      '.#..#h#..#.',
      '#w#.#c#.#w#',
      '#h#.#c#.#h#',
      '#c#.#c#.#c#',
      '#sc##c##cs#',
      '.#chhhhhc#.',
      '..##scs##..',
      '...#www#...',
      '....#c#....',
      '....#c#....',
      '....#s#....',
      '....#c#....',
      '....#h#....',
      '.....#.....'
    ]);
  } else if (k === 'builder_wand') {
    l(edge, 0, 13, 10, 3, 3);
    l('#9c5029', 1, 13, 10, 4, 2);
    l(c, 1, 13, 10, 4);
    sprite(6, 0, [
      '....##....',
      '...#wh#...',
      '..#hccc#..',
      '.#hcwttc#.',
      '#wcttttcs#',
      '#hctttbcs#',
      '.#cctbcs#.',
      '..#sccs#..',
      '.#hwss#...',
      '..#cs#....',
      '...##.....'
    ], { t: '#33ebdb', b: '#248cb1' });
    for (const [x, y] of [[3, 3], [12, 12]]) {
      r(c, x - 1, y, 3);
      r(c, x, y - 1, 1, 3);
      r(glow, x, y);
    }
  } else if (k === 'oak_boat') {
    sprite(0, 2, [
      '...##...........',
      '...#h#....####..',
      '....#h####hhhc#.',
      '....##hccsssssc#',
      '..##hc#h#sss##h#',
      '##hhss##h###hhc#',
      '#hss##hh#h#cccs#',
      '#hhhcccc#ch#ss#.',
      '.#cccssss#ch##..',
      '..#sss####chh#..',
      '...###....#cc#..',
      '...........##...'
    ]);
  } else if (k === 'turtle_helmet') {
    sprite(1, 2, [
      '....######....',
      '..##hwwhhc##..',
      '.#chssccssch#.',
      '.#hshhcccscc#.',
      '#hcshhcccsccc#',
      '#cccssssscscs#',
      '#shhccchhcccs#',
      '#ccccssssssss#',
      '#ss########ss#',
      '#cs#......#cs#',
      '#ss#......#ss#',
      '.##........##.'
    ], { h: '#98de59', w: '#d2fa81' });
  } else if (k.endsWith('_potion')) {
    sprite(2, 0, [
      '....####....',
      '....#ab#....',
      '...#abba#...',
      '...#wwwg#...',
      '....#wg#....',
      '....#wg#....',
      '...#wggg#...',
      '..#wggggg#..',
      '.#wghhhhcg#.',
      '.#whwccccs#.',
      '#wccwccccss#',
      '#wcccccccss#',
      '#gccccchsss#',
      '.#gcssssss#.',
      '..#gggggg#..',
      '...######...'
    ], { a: '#fbb668', b: '#aa5527', g: '#a2cadd', w: '#edfcff' });
  } else if (k === 'prismarine_shard') {
    sprite(2, 1, [
      '.........##.',
      '.......##h#.',
      '.....##whc#.',
      '...##whhcc#.',
      '..#hwwhccs#.',
      '..#chwccss#.',
      '.#cshhcscc#.',
      '.#cshccsc#..',
      '#hcshcss#...',
      '#hcsccs#....',
      '#ccscs#.....',
      '.#css#......',
      '..#s#.......',
      '...#........'
    ], { w: '#bbfff1' });
  } else if (k === 'heart_of_the_sea') {
    sprite(1, 1, [
      '....######....',
      '..##thhhht##..',
      '.#twwccccchh#.',
      '.#wwccssccch#.',
      '#hwccsttsccct#',
      '#hcsttwwttsch#',
      '#hcstwwtttsch#',
      '#ccssttttsscs#',
      '#cccssttssccs#',
      '#scccssssccss#',
      '.#scccccccss#.',
      '.#tsssssssst#.',
      '..##ttsstt##..',
      '....######....'
    ], { t: '#47f6df', w: '#e5ffff' });
  } else if (k === 'kelp') {
    sprite(2, 1, [
      '......##....',
      '.....#hc#...',
      '.....#hc#...',
      '.##.#hcs#...',
      '#hc##cc#..##',
      '#hcs#cs#.#h#',
      '.#hccs#.#hc#',
      '..##cs##hc#.',
      '....#cscs#..',
      '...##cs##...',
      '..#hcsc#....',
      '.#hcs#cs#...',
      '.###..#s#...',
      '.......#....'
    ]);
  } else if (k === 'ink_sac') {
    sprite(2, 1, [
      '......###...',
      '....##hcc#..',
      '...#hhcccs#.',
      '..#hwccccs#.',
      '.#hwcccccss#',
      '.#hccccssss#',
      '.#ccccsssss#',
      '..#ccssss##.',
      '..#ssss##...',
      '.#hhccs#..#.',
      '.#css##..#c#',
      '#c#c#....#s#',
      '#s##......#.',
      '.#..........'
    ], { w: '#c3bbed', s: '#302d50', h: '#777ba7' });
  } else if (k === 'snowball' || k === 'ghast_tear') {
    const widths = k === 'snowball' ? [6, 8, 10, 12, 12, 12, 12, 12, 12, 10, 8, 6]
      : [2, 4, 4, 6, 6, 8, 8, 10, 10, 10, 10, 8, 6, 4];
    const y = k === 'snowball' ? 2 : 1;
    widths.forEach((w, i) => {
      const x = 8 - w / 2;
      r('#485b7c', x, y + i, w);
      if (!i || i === widths.length - 1) return;
      r(k === 'snowball' ? '#98bde2' : '#62b6bb', x + 1, y + i, w - 2);
      if (i < widths.length - 2) r(c, x + 1, y + i, Math.max(1, w - (i < 5 ? 2 : 4)));
    });
    l('#ffffff', 5, 8, 7, 5, 2);
    r('#ffffff', 8, 10, 2);
    if (k === 'ghast_tear') {
      r('#99f4fe', 10, 3, 5);
      r('#99f4fe', 12, 1, 1, 5);
      r('#ffffff', 12, 3);
    }
  } else if (k === 'honeycomb') {
    for (const [x, y] of [[1, 1], [8, 1], [4, 7]])
      sprite(x, y, ['..###..', '.#whh#.', '#hcsch#', '#hcscs#', '#hcccs#', '.#hcs#.', '..###..'],
        { '#': '#793727', s: '#cb531b' });
    r(c, 11, 9, 2, 4);
    r(glow, 11, 11);
  } else if (k === 'tropical_fish_item') {
    sprite(0, 2, [
      '.....####.......',
      '....#hccs#......',
      '...########...##',
      '..#hhwccwcs#.#h#',
      '.#hccwccwcc##hc#',
      '#hw#cwccwccswcc#',
      '#cc#cwsswccswcs#',
      '.#ccwccswcs##cs#',
      '..#swccwss#..#s#',
      '...#######....##',
      '.....#cs#.......',
      '......##........'
    ]);
  } else if (k === 'sponge') {
    r(shadow, 1, 1, 14, 14);
    r(c, 1, 1, 12, 12);
    r('#fff1a0', 1, 1, 12, 2);
    for (const [x, y] of [[3, 3], [9, 4], [6, 7], [2, 10], [10, 10]]) {
      r('#fff1a0', x, y + 1, 2, 2);
      r('#b68922', x, y, 2, 2);
    }
  } else if (k === 'elytra') {
    for (let i = 0; i < 6; i++)
      for (const sign of [-1, 1]) {
        const x = sign < 0 ? 6 - i : 9 + i;
        r(edge, x, 1 + i, 1, 9);
        r(i % 2 ? c : shadow, x, 2 + i, 1, 6);
        r('#b6ceee', x, 2 + i);
      }
    r('#ffc94d', 7, 2, 2, 3);
  } else if (item.armorSlot) {
    const slot = item.armorSlot;
    if (slot === 'helmet') {
      r(edge, 1, 4, 14, 9);
      r(edge, 3, 2, 10, 4);
      r(c, 2, 5, 12, 7);
      r(c, 3, 3, 10, 4);
      r(shadow, 3, 7, 10, 6);
      ctx.clearRect(4, 8, 8, 6);
      r(glow, 4, 4, 6);
      r(c, 7, 7, 2, 3);
    }
    if (slot === 'chestplate') {
      r(edge, 1, 2, 14, 6);
      r(edge, 3, 7, 10, 8);
      r(c, 2, 3, 12, 4);
      r(c, 4, 6, 8, 8);
      ctx.clearRect(6, 2, 4, 3);
      r(glow, 2, 3, 3);
      r(shadow, 4, 11, 8, 2);
      r('#ffd77c', 7, 6, 2, 2);
    }
    if (slot === 'leggings' || slot === 'boots') {
      for (const x of [2, 9]) {
        const t = slot === 'boots' ? 7 : 2;
        r(edge, x, t, 5, 15 - t);
        r(c, x + 1, t + 1, 3, 13 - t);
        r(glow, x + 1, t + 1, 2);
        if (t === 7) r(shadow, x - 1, 12, 5, 2);
      }
      if (slot === 'leggings') {
        r(c, 4, 3, 8, 4);
        r(shadow, 2, 2, 12, 2);
      }
    }
  } else if (k === 'bow' || k === 'crossbow') {
    l(wood, 2, 4, 10, 4, 2);
    l(wood, 10, 4, 11, 12, 2);
    l(glow, 2, 5, 11, 13);
    if (k === 'crossbow') l(wood, 3, 12, 13, 2, 2);
  } else if (k === 'shears' || k === 'flint_and_steel') {
    jewel(1, 7, 7);
    jewel(8, 8, 7);
    l(c, 5, 9, 11, 1, 2);
    if (k === 'shears') l(shadow, 10, 9, 4, 1, 2);
  } else if (item.toolKind || k === 'stick' || k === 'arrow') {
    l(edge, 1, 12, 11, 2, 3);
    l(wood, 2, 12, 11, 3, 2);
    switch (item.toolKind) {
      case 'sword':
        l(edge, 4, 9, 12, 1, 4);
        l(c, 5, 9, 13, 1, 2);
        l(glow, 6, 8, 13, 1);
        l(edge, 2, 7, 7, 12, 2);
        l('#f2b551', 3, 7, 8, 12);
        break;
      case 'pickaxe':
      case 'hoe':
        l(edge, 4, 1, 10, 2, 3);
        l(c, 4, 1, 10, 2, 2);
        l(glow, 5, 1, 9, 1);
        if (item.toolKind === 'pickaxe') {
          l(edge, 10, 2, 13, 8, 3);
          l(c, 11, 2, 14, 8, 2);
        }
        break;
      case 'axe':
        l(edge, 6, 1, 11, 6, 5);
        l(c, 6, 1, 11, 6, 4);
        l(glow, 9, 1, 14, 6);
        r(shadow, 6, 4, 3, 3);
        break;
      default:
        if (k !== 'stick') {
          r(c, 10, 1, 5, 5);
          l(glow, 11, 1, 14, 1);
        }
    }
  } else if (k.endsWith('bucket')) {
    r(edge, 1, 3, 14, 7);
    r(edge, 3, 9, 10, 5);
    r('#bbc3cf', 2, 4, 12, 5);
    r('#98a5b9', 4, 9, 8, 4);
    r(k === 'water_bucket' ? '#3989ec' : k === 'lava_bucket' ? '#ff8424' : '#525061', 3, 4, 10, 3);
    r(glow, 4, 7, 1, 4);
  } else if (k === 'firework_rocket') {
    l(edge, 2, 10, 10, 2, 4);
    l(glow, 3, 10, 11, 2, 3);
    l(c, 6, 7, 8, 9, 2);
    r(c, 10, 1, 5, 5);
    r('#ffbe39', 1, 13, 2, 2);
  } else if (k === 'egg') {
    const widths = [4, 6, 8, 8, 10, 10, 12, 12, 12, 12, 10, 10, 8, 6];
    widths.forEach((w, i) => {
      const x = 8 - w / 2;
      r(edge, x, i + 1, w);
      if (i === 0 || i === widths.length - 1) return;
      r(shadow, x + 1, i + 1, w - 2);
      if (i < 11) r(c, x + 1, i + 1, w - (i < 5 ? 2 : 4));
    });
    r('#ffffff', 5, 5, 2, 3);
    r('#ffffff', 6, 4);
  } else if (k === 'rotten_flesh') {
    l(edge, 1, 9, 9, 1, 6);
    l(shadow, 2, 9, 9, 2, 5);
    l(c, 2, 9, 9, 2, 4);
    l('#da8c55', 3, 9, 6, 6);
    r('#da8c55', 10, 3, 3);
    r('#78833b', 7, 5, 3, 2);
    r('#a4af4d', 8, 5, 2);
    r('#78833b', 4, 11, 2, 2);
    r(edge, 9, 9, 2, 2);
  } else if (k === 'carrot') {
    for (let i = 0; i < 9; i++) r(c, 2 + i, 13 - i - Math.floor(i / 3), 1, 1 + Math.floor(i / 2));
    l('#75b741', 10, 6, 13, 1, 2);
    r('#467b38', 11, 4, 4, 2);
  } else if (k.includes('apple')) {
    jewel(2, 4, 11);
    r(c, 9, 5, 5, 6);
    r(wood, 7, 1, 2, 4);
    r('#79b841', 9, 1, 4, 2);
  } else if (k === 'bread' || k.includes('porkchop') || k.endsWith('ingot') || k === 'brick_item') {
    for (let i = 0; i < 4; i++) {
      r(edge, 1 + i, 7 - i, 11, 6);
      r(shadow, 2 + i, 8 - i, 9, 4);
    }
    r(c, 5, 4, 9, 4);
    r(c, 3, 6, 9, 3);
    r(glow, 5, 4, 7);
    if (k === 'bread') for (let x = 4; x < 12; x += 3) l(shadow, x, 6, x + 1, 8);
  } else if (k === 'diamond' || k === 'emerald' || k === 'end_crystal_item') {
    const widths =
      k === 'diamond'
        ? [6, 10, 12, 14, 14, 12, 10, 8, 6, 4, 2]
        : [6, 8, 10, 10, 10, 10, 10, 10, 10, 10, 8, 6];
    widths.forEach((w, i) => {
      r(edge, 7 - w / 2, 2 + i, w + 2);
      r(i < 3 ? tone(c, 40) : i > 8 ? shadow : c, 8 - w / 2, 2 + i, w);
    });
    l(glow, 4, 5, 7, 3);
    l(shadow, 5, 6, 7, 10);
    l(glow, 10, 6, 8, 10);
    if (k === 'end_crystal_item') {
      r('#ffddff', 5, 5, 6, 6);
      r('#bd3cbd', 6, 6, 4, 4);
    }
  } else if (k === 'chorus_fruit') {
    jewel(2, 4, 9);
    jewel(7, 8, 7);
    jewel(6, 1, 7);
    r('#fceaff', 5, 6, 2, 2);
  } else if (k === 'bone' || k === 'feather' || k === 'paper') {
    if (k === 'paper') {
      r(shadow, 2, 3, 12, 10);
      r(c, 2, 2, 11, 10);
      r(shadow, 4, 5, 7);
      r(shadow, 4, 7, 5);
    } else {
      l(shadow, 2, 11, 11, 2, 3);
      l(c, 2, 11, 11, 2, 2);
      if (k === 'bone')
        for (const [x, y] of [
          [1, 10],
          [3, 12],
          [10, 1],
          [12, 3]
        ])
          r(c, x, y, 3, 3);
      else
        for (let j = 4; j < 13; j++) {
          r(c, j, 12 - j, 1, 4);
          r(shadow, j + 1, 16 - j, 2);
        }
    }
  } else if (
    k === 'quartz' ||
    k === 'netherite_scrap' ||
    k === 'flint' ||
    k === 'coal' ||
    k === 'raw_gold' ||
    k === 'raw_iron'
  ) {
    jewel(2, 4, 10);
    jewel(6, 2, 8);
    r(shadow, 8, 8, 4, 3);
    r(c, 9, 8, 2);
  } else if (k === 'star_seed') {
    for (let i = 0; i < 7; i++) {
      r(c, 7 - i, 1 + i, 1 + i * 2);
      r(c, 7 - i, 13 - i, 1 + i * 2);
    }
    r(glow, 6, 5, 3, 4);
  } else if (k === 'wheat' || k === 'wheat_seeds' || k === 'bone_meal' || k === 'redstone') {
    for (let i = 0; i < 8; i++) {
      const x = ((i * 7) % 12) + 1,
        y = ((i * 5) % 10) + 3;
      r(shadow, x, y, 3, 3);
      r(c, x, y, 2, 2);
      if (k === 'wheat') l(c, x, y, 7, 14);
    }
  } else if (k === 'bed_item') {
    r(wood, 1, 10, 2, 4);
    r(wood, 13, 10, 2, 4);
    r('#b82137', 1, 6, 14, 5);
    r('#f64b50', 1, 5, 14, 2);
    r(glow, 1, 4, 5, 4);
  } else jewel(2, 2, 12);
}

export class TextureAtlasBuilder {
  private specs = new Map<TileKey, TileSpec>();
  private slots = new Map<TileKey, number>();
  private next = 0;
  private atlas?: THREE.CanvasTexture;
  private cracks?: THREE.CanvasTexture[];
  constructor() {
    const blocks = new BlockRegistry();
    const add = (key: string, baseColor: string) => {
      if (!this.slots.has(key))
        this.registerTile({ key, baseColor, paint: (ctx, _, rng) => paintTile(ctx, key, baseColor, rng) });
    };
    add('missing', '#fc72cf');
    for (const b of blocks.listAll()) {
      for (const k of Object.values(b.faces)) add(k, b.mapColor);
      if (b.shape === 'crop') for (let i = 0; i < 4; i++) add(b.key + '_' + i, b.mapColor);
      if (!this.slots.has(b.key)) this.slots.set(b.key, this.slots.get(b.faces.front ?? b.faces.side)!);
    }
    for (const item of new ItemRegistry(blocks).listAll())
      if (!item.iconTile && !item.id.endsWith('_door_item')) {
        this.registerTile({
          key: item.id,
          baseColor: item.iconColor ?? '#bbc3cf',
          paint: (ctx) => itemArt(ctx, item),
          transparent: true
        });
      }
  }
  registerTile(spec: TileSpec) {
    let index = this.slots.get(spec.key);
    if (index === undefined) {
      index = this.next++;
      if (index >= grid * grid) throw new RangeError('Texture atlas is full');
      this.slots.set(spec.key, index);
    }
    this.specs.set(spec.key, spec);
    if (this.atlas) {
      this.draw(this.atlas.image, spec, index);
      this.atlas.needsUpdate = true;
    }
  }
  private draw(dst: HTMLCanvasElement, spec: TileSpec, index: number) {
    const ctx = dst.getContext?.('2d');
    if (!ctx) return;
    const tile = canvas(),
      p = tile.getContext('2d');
    if (!p) return;
    const seed = Array.from(spec.key).reduce((s, c) => Math.imul(31, s) + c.charCodeAt(0), 17);
    spec.paint(p, 16, mulberry32(seed));
    const x = (index % grid) * size,
      y = Math.floor(index / grid) * size;
    ctx.clearRect(x, y, 16, 16);
    ctx.drawImage(tile, x, y);
  }
  buildAtlas(): THREE.CanvasTexture {
    if (!this.atlas) {
      const dst = canvas(size * grid);
      for (const spec of this.specs.values()) this.draw(dst, spec, this.slots.get(spec.key)!);
      this.atlas = texture(dst);
    }
    return this.atlas;
  }
  getTileUV(key: TileKey) {
    const i = this.slots.get(key) ?? 0,
      x = i % grid,
      y = Math.floor(i / grid),
      pad = 0.02 / 16;
    return {
      u0: (x + pad) / grid,
      v0: 1 - (y + 1 - pad) / grid,
      u1: (x + 1 - pad) / grid,
      v1: 1 - (y + pad) / grid
    };
  }
  getCrackTextures() {
    return (this.cracks ??= Array.from({ length: 10 }, (_, stage) => {
      const dst = canvas(32),
        ctx = dst.getContext?.('2d');
      if (ctx) {
        const { line } = brush(ctx),
          rng = mulberry32(907);
        const segments: [number, number, number, number][] = [];
        for (let i = 0; i <= stage + 1; i++) {
          const a = i * 2.4,
            x = Math.round(15 + Math.cos(a) * 8),
            y = Math.round(15 + Math.sin(a) * 8);
          segments.push(
            [15, 15, x, y],
            [x, y, Math.round(15 + Math.cos(a + 0.3) * 20), Math.round(15 + Math.sin(a + 0.3) * 20)],
            [x, y, x + Math.round(rng() * 16 - 8), y + Math.round(rng() * 16 - 8)]
          );
        }
        // Draw every rim first so branches never paint over the dark core.
        ctx.globalAlpha = 0.65;
        for (const segment of segments) line('#fff0be', ...segment, 3);
        ctx.globalAlpha = 0.96;
        for (const segment of segments) line('#1b100e', ...segment, 2);
      }
      return texture(dst);
    }));
  }
  renderItemIcon(dst: HTMLCanvasElement, id: ItemId, items: ItemRegistry, blocks: BlockRegistry) {
    if (typeof document === 'undefined') return;
    const ctx = dst.getContext('2d');
    if (!ctx) return;
    const item = items.get(id);
    ctx.clearRect(0, 0, dst.width, dst.height);
    if (!item) return;
    const tile = canvas(),
      p = tile.getContext('2d')!;
    const b = item.placesBlockKey ? blocks.getByKey(item.placesBlockKey) : undefined;
    const key = item.iconTile ?? (this.slots.has(id) ? id : (b?.faces.front ?? b?.faces.side));
    const atlas = this.buildAtlas().image;
    if (key && this.slots.has(key)) {
      const index = this.slots.get(key)!;
      p.drawImage(atlas, (index % grid) * 16, Math.floor(index / grid) * 16, 16, 16, 0, 0, 16, 16);
      if (b && item.id === b.key) blockIcon(p, b.key);
      if (b && item.id === b.key && b.opaque && b.shape === 'cube') {
        const top = this.slots.get(b.faces.top) ?? index;
        p.drawImage(atlas, (top % grid) * 16, Math.floor(top / grid) * 16, 16, 16, 0, 0, 16, 4);
        p.fillStyle = '#18102444';
        p.fillRect(12, 4, 4, 12);
      }
    } else itemArt(p, item);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tile, 0, 0, dst.width, dst.height);
  }
  dispose() {
    this.atlas?.dispose();
    this.cracks?.forEach((t) => t.dispose());
    this.atlas = this.cracks = undefined;
  }
}
