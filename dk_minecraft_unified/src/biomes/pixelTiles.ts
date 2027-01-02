import type { BlockMaterial, CustomBlockSpec, TileSpec } from '../core/contracts';

type Brush = (color: string, x: number, y: number, width?: number, height?: number) => void;
type Pattern = (draw: Brush, rng: () => number) => void;

// Paint on an integer grid. Clip motifs that straddle the edge of the tile.
export function tile(key: string, baseColor: string, pattern: Pattern, transparent = false): TileSpec {
  return {
    key, baseColor, transparent,
    paint(ctx, size, rng) {
      const draw: Brush = (color, x, y, width = 1, height = 1) => {
        const left = Math.max(0, x), top = Math.max(0, y);
        const w = Math.min(x + width, size) - left, h = Math.min(y + height, size) - top;
        if (w <= 0 || h <= 0) return;
        ctx.fillStyle = color;
        ctx.fillRect(left, top, w, h);
      };
      if (!transparent) draw(baseColor, 0, 0, size, size);
      pattern(draw, rng);
    }
  };
}

export function flecks(draw: Brush, rng: () => number, colors: string[], count: number, width = 1, height = 1) {
  for (let i = 0; i < count; i++)
    draw(colors[i % colors.length], Math.floor(rng() * 16), Math.floor(rng() * 16), width, height);
}

export function block(
  face: TileSpec, name: string, material: BlockMaterial, hardness: number,
  options: Partial<CustomBlockSpec> = {}
): CustomBlockSpec {
  return {
    key: face.key, name, material, hardness, shape: 'cube', solid: true, opaque: true,
    lightEmission: 0, mapColor: face.baseColor,
    preferredTool: material === 'wood' ? 'axe' : material === 'leaves' ? 'shears'
      : material === 'sand' || material === 'dirt' ? 'shovel' : 'pickaxe',
    faces: { top: face.key, bottom: face.key, side: face.key },
    ...options
  };
}

export function timber(species: string, name: string, bark: string[], wood: string[]) {
  const log = tile(species + '_log', bark[1], (draw, rng) => {
    flecks(draw, rng, bark, 46, 1, 6);
    for (const x of [1, 6, 11]) {
      const y = Math.floor(rng() * 11);
      draw(bark[0], x, y, 2, 5);
      draw(bark[2], x + 1, y + 1, 1, 3);
    }
  });
  const end = tile(species + '_rings', bark[0], (draw) => {
    for (let r = 1; r <= 7; r++) {
      const shade = wood[(r + 1) % 3];
      draw(shade, r + 1, r, 14 - 2 * r, 16 - 2 * r);
      draw(shade, r, r + 1, 16 - 2 * r, 14 - 2 * r);
    }
    draw(wood[0], 7, 7, 2, 2);
  });
  const planks = tile(species + '_planks', wood[1], (draw, rng) => {
    flecks(draw, rng, wood, 26, 3);
    for (let y = 0; y < 16; y += 4) {
      const x = y % 8 ? 3 : 11;
      draw(wood[2], 0, y, 16);
      draw(wood[0], 0, y + 3, 16);
      draw(wood[0], x, y, 1, 3);
      draw(wood[2], x + 1, y + 1);
    }
  });
  return {
    tiles: [log, end, planks],
    blocks: [
      block(log, name + ' 원목', 'wood', 2, { faces: { side: log.key, top: end.key, bottom: end.key } }),
      block(planks, name + ' 판자', 'wood', 1.5)
    ]
  };
}
