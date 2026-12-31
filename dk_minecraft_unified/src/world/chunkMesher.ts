import * as THREE from 'three';
import { CORE_BLOCKS as B, type BlockDefinition, type WorldAccess } from '../core/contracts';
import type { BlockRegistry } from '../core/registries';
import type { TextureAtlasBuilder } from '../textures/atlasBuilder';
import { Chunk } from './chunk';

type Box = [number, number, number, number, number, number];
type Triple = [number, number, number];
const cube: Box[] = [[0, 0, 0, 1, 1, 1]];
const directions: Triple[] = [
  [1, 0, 0],
  [0, 0, 1],
  [-1, 0, 0],
  [0, 0, -1]
];
// Coordinates use sixteenths. Bits 0..1 rotate towards +Z, -X, -Z, +X.
// Bit 2 opens doors/gates or raises slabs/stairs. Crops use the low two bits for growth.
export function shapeBoxes(
  b: BlockDefinition,
  m: number,
  world: WorldAccess,
  x: number,
  y: number,
  z: number,
  registry: BlockRegistry
): Box[] {
  const parts: Box[] = [];
  let turns = 0;
  const active = !!(m & 4);
  const add = (a: number, h: number, c: number, d: number, k: number, f: number) => {
    for (let t = 0; t < turns; t++) [a, c, d, f] = [16 - f, a, 16 - c, d];
    parts.push([a / 16, h / 16, c / 16, d / 16, k / 16, f / 16]);
  };
  switch (b.shape) {
    case 'cube':
    case 'furnace':
      return cube;
    case 'liquid':
      add(0, 0, 0, 16, world.getBlock(x, y + 1, z) === b.id ? 16 : 14 - Math.min(7, m & 7), 16);
      break;
    case 'slab':
      add(0, active ? 8 : 0, 0, 16, active ? 16 : 8, 16);
      break;
    case 'stairs':
      turns = m & 3;
      add(0, active ? 8 : 0, 0, 16, active ? 16 : 8, 16);
      add(0, active ? 0 : 8, 0, 16, active ? 8 : 16, 8);
      break;
    case 'fence':
    case 'pane':
    case 'iron_bars': {
      const fence = b.shape === 'fence',
        bars = b.shape === 'iron_bars',
        r = fence ? 2 : 1;
      add(8 - r, 0, 8 - r, 8 + r, 16, 8 + r);
      const links = directions.map(([dx, , dz]) => {
        const n = registry.get(world.getBlock(x + dx, y, z + dz));
        return n.opaque || n.shape === b.shape || (fence && n.shape === 'fence_gate');
      });
      for (turns = 0; turns < 4; turns++)
        if (links[turns] || (!fence && !links.some(Boolean))) {
          if (fence || bars) {
            for (const h of fence ? [5, 11] : [1, 13]) add(8 + r, h, 7, 16, h + (bars ? 2 : 3), 9);
            if (bars) add(12, 0, 7, 14, 16, 9);
          } else add(9, 0, 7, 16, 16, 9);
        }
      break;
    }
    case 'fence_gate':
      turns = m & 3;
      for (const i of [0, 14]) add(i, 2, 6, i + 2, 16, 10);
      for (const j of [5, 11])
        if (active) {
          add(0, j, 8, 2, j + 3, 15);
          add(14, j, 8, 16, j + 3, 15);
        } else add(2, j, 7, 14, j + 3, 9);
      break;
    case 'door':
      turns = m & 3;
      if (active) add(0, 0, 0, 3, 16, 16);
      else add(0, 0, 0, 16, 16, 3);
      break;
    case 'bed':
      turns = m & 3;
      add(0, 3, 0, 16, 9, 16);
      for (const a of [1, 12]) add(a, 0, 1, a + 3, 3, 4);
      if (b.id === B.BED_HEAD) add(1, 9, 1, 15, 11, 6);
      break;
    case 'torch':
      add(7, 0, 7, 9, 9, 9);
      add(6, 9, 6, 10, 12, 10);
      break;
    case 'lantern':
      add(4, 1, 4, 12, 10, 12);
      add(5, 10, 5, 11, 12, 11);
      add(7, 12, 7, 9, 15, 9);
      add(3, 0, 3, 13, 1, 13);
      break;
    case 'ladder':
      turns = m & 3;
      for (const a of [2, 12]) add(a, 0, 0, a + 2, 16, 2);
      for (let i = 1; i < 16; i += 4) add(4, i, 0, 12, i + 2, 2);
      break;
    case 'chest':
      turns = m & 3;
      add(1, 0, 1, 15, 10, 15);
      add(1, 10, 1, 15, 14, 15);
      add(7, 7, 15, 9, 12, 16);
      break;
    case 'carpet':
      add(0, 0, 0, 16, 1, 16);
      break;
    case 'plate':
      add(1, 0, 1, 15, m ? 0.5 : 1.2, 15);
      break;
    case 'lever':
      turns = m & 3;
      add(5, 0, 4, 11, 3, 12);
      for (let j = 0; j < 4; j++) {
        const q = (active ? 1 : -1) * j;
        add(7, 3 + 2 * j, 7 + q, 9, 5 + 2 * j, 9 + q);
      }
      break;
    case 'redstone_dust':
      add(6, 0, 6, 10, 0.35, 10);
      for (turns = 0; turns < 4; turns++) {
        const [dx, , dz] = directions[turns],
          neighbor = registry.get(world.getBlock(x + dx, y, z + dz));
        if (neighbor.material === 'redstone' || neighbor.shape === 'plate') add(10, 0, 7, 16, 0.3, 9);
      }
      break;
    case 'bell':
      add(5, 3, 5, 11, 11, 11);
      add(3, 2, 3, 13, 5, 13);
      add(7, 11, 7, 9, 16, 9);
      add(6, 0, 6, 10, 2, 10);
      break;
    case 'cake':
      add(1 + Math.min(6, m) * 2, 0, 1, 15, 8, 15);
      break;
    case 'flower_pot':
      add(5, 0, 5, 11, 4, 11);
      for (turns = 0; turns < 4; turns++) add(4, 4, 4, 11, 7, 5);
      break;
    case 'dragon_egg':
      for (const [h, r, k] of [
        [0, 4, 2],
        [2, 6, 7],
        [7, 5, 11],
        [11, 4, 14],
        [14, 2, 16]
      ])
        add(8 - r, h, 8 - r, 8 + r, k, 8 + r);
      break;
    case 'end_rod':
      add(6, 0, 6, 10, 2, 10);
      add(7, 2, 7, 9, 16, 9);
      break;
    case 'portal':
      turns = m & 1;
      if (b.id === B.END_PORTAL) add(0, 10, 0, 16, 11, 16);
      else add(0, 0, 7, 16, 16, 9);
      break;
    case 'crop':
    case 'cross':
      add(1, 0, 1, 15, b.shape === 'crop' ? 4 + 4 * (m & 3) : 16, 15);
      break;
  }
  return parts;
}

class Batch {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  finish(material: THREE.Material, c: Chunk, solid: boolean) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['color', this.colors, 3],
      ['uv', this.uv, 2]
    ] as const)
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.position.set(c.cx * 16, 0, c.cz * 16);
    mesh.castShadow = solid;
    mesh.receiveShadow = true;
    return mesh;
  }
  triangles(offset: number, flip = false) {
    for (const i of flip ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3]) this.indices.push(i + offset);
  }
}
// Outward normal, texture-right and texture-up. Their cross product gives CCW winding.
const faces: [Triple, Triple, Triple, number][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0], 0.79],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 0.73],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1], 1],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1], 0.53],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0], 0.88],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 0.83]
];
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1]
];
export class ChunkMesher {
  buildChunkMeshes(
    c: Chunk,
    w: WorldAccess,
    blocks: BlockRegistry,
    atlas: TextureAtlasBuilder,
    opaque: THREE.Material,
    translucent: THREE.Material
  ) {
    const solid = new Batch(),
      alpha = new Batch(),
      ox = c.cx * 16,
      oz = c.cz * 16;
    const get = (x: number, y: number, z: number) =>
      y < 0 || y >= 128
        ? 0
        : x >= ox && x < ox + 16 && z >= oz && z < oz + 16
          ? c.blocks[Chunk.index(x - ox, y, z - oz)]
          : w.getBlock(x, y, z);
    const occludes = (x: number, y: number, z: number) => blocks.isOpaque(get(x, y, z));
    for (let index = 0; index < c.blocks.length; index++) {
      const id = c.blocks[index];
      if (!id) continue;
      const x = index & 15,
        y = index >> 8,
        z = (index >> 4) & 15,
        wx = x + ox,
        wz = z + oz,
        m = c.meta[index],
        b = blocks.get(id);
      if (
        b.opaque &&
        x > 0 &&
        x < 15 &&
        z > 0 &&
        z < 15 &&
        y > 0 &&
        y < 127 &&
        blocks.isOpaque(c.blocks[index - 1]) &&
        blocks.isOpaque(c.blocks[index + 1]) &&
        blocks.isOpaque(c.blocks[index - 16]) &&
        blocks.isOpaque(c.blocks[index + 16]) &&
        blocks.isOpaque(c.blocks[index - 256]) &&
        blocks.isOpaque(c.blocks[index + 256])
      )
        continue;
      const batch =
        b.liquid ||
        b.shape === 'liquid' ||
        b.shape === 'portal' ||
        (b.material === 'glass' && !b.opaque) ||
        (!b.opaque && b.shape === 'cube' && b.material !== 'leaves')
          ? alpha
          : solid;
      const own = Math.max(c.skyLight[index], c.blockLight[index], b.lightEmission);
      if (b.shape === 'cross' || b.shape === 'crop') {
        const tile = b.shape === 'crop' && [26, 27].includes(id) ? b.key + '_' + (m & 3) : b.faces.side;
        const { u0, u1, v0, v1 } = atlas.getTileUV(tile);
        const l = 0.19 + (0.81 * own) / 15;
        for (const dx of [-1, 1])
          for (const dz of [-1, 1]) {
            const start = batch.p.length / 3;
            for (const [a, h] of corners) {
              batch.p.push(x + 0.5 + a * dx * 0.45, y + (1 + h) * 0.5, z + 0.5 + a * dz * 0.45);
              batch.n.push(-dz * 0.707, 0, dx * 0.707);
              batch.uv.push(a > 0 ? u1 : u0, h > 0 ? v1 : v0);
              batch.colors.push(l, l, l);
            }
            batch.triangles(start);
          }
        continue;
      }
      const parts = shapeBoxes(b, m, w, wx, y, wz, blocks);
      for (const box of parts)
        for (const [n, u, v, shade] of faces) {
          const [nx, ny, nz] = n,
            axis = nx ? 0 : ny ? 1 : 2,
            positive = nx + ny + nz > 0;
          const edge = box[axis + (positive ? 3 : 0)],
            outer = edge === (positive ? 1 : 0);
          const ax = wx + nx,
            ay = y + ny,
            az = wz + nz;
          const neighbor = get(ax, ay, az);
          if (outer && blocks.isOpaque(neighbor)) continue;
          if (outer && neighbor === id) {
            if (b.shape === 'cube' || b.shape === 'portal') continue;
            if (b.shape === 'liquid' && (ny !== 0 || (w.getMeta(ax, ay, az) & 7) <= (m & 7))) continue;
          }
          if (
            !outer &&
            parts.some(
              (other) =>
                other !== box &&
                other[axis + (positive ? 0 : 3)] === edge &&
                [0, 1, 2].every((i) => i === axis || (other[i] <= box[i] && other[i + 3] >= box[i + 3]))
            )
          )
            continue;
          const front = directions[((m & 3) + 1) % 4];
          const tile =
            ny > 0
              ? b.faces.top
              : ny < 0
                ? b.faces.bottom
                : nx === front[0] && nz === front[2]
                  ? (b.faces.front ?? b.faces.side)
                  : b.faces.side;
          const { u0, u1, v0, v1 } = atlas.getTileUV(tile);
          const light =
            ax >= ox && ax < ox + 16 && az >= oz && az < oz + 16 && ay >= 0 && ay < 128
              ? index + nx + ny * 256 + nz * 16
              : -1;
          const adjacent =
            light < 0 ? w.getLight(ax, ay, az) : { sky: c.skyLight[light], block: c.blockLight[light] };
          const level = Math.max(own, adjacent.sky, adjacent.block);
          const warm = Math.max(0, adjacent.block - adjacent.sky) / 15;
          const start = batch.p.length / 3,
            brightness = [];
          for (const [a, h] of corners) {
            const position = (i: number) => box[i + (n[i] + a * u[i] + h * v[i] > 0 ? 3 : 0)];
            batch.p.push(x + position(0), y + position(1), z + position(2));
            batch.n.push(nx, ny, nz);
            batch.uv.push(a > 0 ? u1 : u0, h > 0 ? v1 : v0);
            const side1 = occludes(ax + a * u[0], ay + a * u[1], az + a * u[2]),
              side2 = occludes(ax + h * v[0], ay + h * v[1], az + h * v[2]);
            const corner = occludes(
              ax + a * u[0] + h * v[0],
              ay + a * u[1] + h * v[1],
              az + a * u[2] + h * v[2]
            );
            const ao = side1 && side2 ? 3 : Number(side1) + Number(side2) + Number(corner);
            const intensity = Math.max(
              b.lightEmission / 15,
              (0.16 + (0.84 * level) / 15) * shade * (1 - 0.16 * ao)
            );
            batch.colors.push(intensity, intensity * (1 - 0.09 * warm), intensity * (1 - 0.22 * warm));
            brightness.push(intensity);
          }
          batch.triangles(start, brightness[0] + brightness[2] > brightness[1] + brightness[3]);
        }
    }
    c.dispose();
    c.opaqueMesh = solid.finish(opaque, c, true);
    c.translucentMesh = alpha.finish(translucent, c, false);
    c.dirty = false;
  }
}
