import { pivotHeight } from './playerPose';
import * as THREE from 'three';
import type { PlayerState, ArmorSlot, ItemId } from '../core/contracts';
import { ItemRegistry } from '../core/registries';
type Finish = string | THREE.MeshStandardMaterial;

export class PlayerModel {
  readonly root = new THREE.Group();
  readonly fpRoot = new THREE.Group();
  private geo = new THREE.BoxGeometry();
  private palette = new Map<string, THREE.MeshStandardMaterial>();
  private pivot = this.group(this.root, 0, 0.92, 0);
  private head = this.group(this.pivot, 0, 0.46, 0);
  private arms = [-1, 1].map((s) => this.group(this.pivot, 0.37 * s, 0.37, 0));
  private legs = [-1, 1].map((s) => this.group(this.pivot, 0.134 * s, -0.16, 0));
  private wings = [-1, 1].map((s) => this.group(this.pivot, 0.066 * s, 0.41, 0.21));
  private sockets = [this.group(this.arms[1], 0, -0.54, -0.16), this.group(this.fpRoot, 0, 0.1, -0.18)];
  private slots: ArmorSlot[] = ['helmet', 'chestplate', 'leggings', 'boots'];
  private armor = this.slots.map(() => new THREE.MeshStandardMaterial({ metalness: 0.16, roughness: 0.53 }));
  private layers = this.slots.map(() => [] as THREE.Mesh[]);
  private phase = 0;
  private time = 0;
  private attack = 0;
  private held: ItemId | null = null;
  private group(parent: THREE.Object3D, x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  private box(
    parent: THREE.Object3D,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number
  ) {
    let material: THREE.MeshStandardMaterial;
    if (typeof finish === 'string') {
      if (!this.palette.has(finish))
        this.palette.set(finish, new THREE.MeshStandardMaterial({ color: finish, roughness: 0.72 }));
      material = this.palette.get(finish)!;
    } else material = finish;
    const mesh = new THREE.Mesh(this.geo, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  constructor(
    scene?: THREE.Object3D,
    fpScene?: THREE.Object3D,
    private items = new ItemRegistry()
  ) {
    scene?.add(this.root);
    fpScene?.add(this.fpRoot);
    this.fpRoot.visible = false;
    const skin = '#ce895c',
      hair = '#382936',
      shirt = '#178286',
      trim = '#aaa1bc',
      seam = '#2e273d';
    const plate = (
      slot: number,
      parent: THREE.Group,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      accent?: string
    ) => {
      this.layers[slot].push(this.box(parent, accent ?? this.armor[slot], x, y, z, w, h, d));
    };
    this.box(this.head, skin, 0, 0.215, 0, 0.46, 0.46, 0.46);
    this.box(this.head, hair, 0, 0.4, 0, 0.48, 0.14, 0.48);
    this.box(this.head, hair, 0, 0.22, 0.185, 0.48, 0.32, 0.1);
    this.box(this.head, '#8e493a', 0, 0.085, -0.237, 0.112, 0.032, 0.021);
    this.box(this.pivot, shirt, 0, 0.135, 0, 0.48, 0.61, 0.27);
    plate(0, this.head, 0, 0.47, 0, 0.56, 0.13, 0.55);
    plate(0, this.head, 0, 0.38, 0, 0.59, 0.075, 0.59);
    plate(0, this.head, 0, 0.217, 0.224, 0.55, 0.29, 0.09);
    plate(0, this.head, 0, 0.354, -0.298, 0.11, 0.09, 0.04, '#ffefaf');
    plate(1, this.pivot, 0, 0.13, 0, 0.55, 0.59, 0.354);
    plate(1, this.pivot, 0, 0.27, -0.19, 0.42, 0.19, 0.04);
    plate(1, this.pivot, 0, 0.17, -0.22, 0.085, 0.095, 0.022, '#74eff4');
    plate(2, this.pivot, 0, -0.14, 0, 0.563, 0.1, 0.37);
    plate(2, this.pivot, 0, -0.14, -0.198, 0.115, 0.085, 0.036, '#f6be4d');
    for (const [i, s] of [-1, 1].entries()) {
      const arm = this.arms[i],
        leg = this.legs[i];
      this.box(this.head, '#ffedcf', s * 0.111, 0.205, -0.234, 0.115, 0.055, 0.016);
      this.box(this.head, '#254751', s * 0.092, 0.205, -0.246, 0.049, 0.057, 0.013);
      this.box(this.head, hair, s * 0.11, 0.275, -0.24, 0.13, 0.024, 0.019);
      plate(0, this.head, s * 0.244, 0.217, 0, 0.066, 0.29, 0.54);
      plate(0, this.head, s * 0.208, 0.24, -0.25, 0.065, 0.2, 0.046);
      plate(0, this.head, s * 0.15, 0.404, -0.299, 0.145, 0.024, 0.018, '#fff1b0');
      this.box(arm, skin, 0, -0.265, 0, 0.216, 0.692, 0.22);
      this.box(arm, shirt, 0, -0.074, 0, 0.226, 0.34, 0.24);
      plate(1, arm, s * 0.02, -0.065, 0, 0.298, 0.34, 0.35);
      plate(1, arm, s * 0.02, 0.085, 0, 0.31, 0.055, 0.366, trim);
      plate(1, arm, s * 0.02, -0.195, 0, 0.303, 0.049, 0.36, seam);
      plate(1, this.pivot, s * 0.13, 0.24, -0.22, 0.187, 0.045, 0.025, trim);
      this.box(leg, '#3c4468', 0, -0.38, 0, 0.243, 0.75, 0.245);
      plate(2, leg, 0, -0.239, 0, 0.262, 0.452, 0.29);
      plate(2, leg, 0, -0.394, -0.144, 0.21, 0.119, 0.054, trim);
      plate(3, leg, 0, -0.594, -0.023, 0.265, 0.317, 0.332);
      plate(3, leg, 0, -0.5, 0.001, 0.278, 0.07, 0.335, trim);
      plate(3, leg, 0, -0.72, -0.041, 0.276, 0.077, 0.38, seam);
      // Overlapping stepped feathers have depth and an independent shoulder hinge.
      const wing = this.wings[i];
      for (let j = 0; j < 9; j++) {
        const len = 0.81 + 0.5 * Math.sin((j + 1) * 0.32) - 0.034 * j;
        const x = s * (0.036 + j * 0.066),
          z = 0.014 * j,
          offset = j * 0.037;
        this.box(wing, seam, x, -len / 2 - offset, z, 0.073, len, 0.081);
        this.box(
          wing,
          j % 3 === 0 ? '#766995' : '#544e77',
          x,
          -len / 2 - offset + 0.018,
          z + 0.027,
          0.062,
          len - 0.083,
          0.063
        );
        this.box(wing, j < 2 ? '#c4d7ff' : '#a197ca', x, -offset - 0.077, z + 0.04, 0.063, 0.084, 0.053);
        this.box(wing, '#9986c1', x, -len - offset + 0.105, z + 0.03, 0.062, 0.044, 0.061);
      }
    }
    this.box(this.pivot, '#edb244', 0, 0.37, 0.256, 0.146, 0.134, 0.108);
    plate(1, this.pivot, 0, 0.055, 0.179, 0.45, 0.07, 0.021, trim);
    for (const s of [-1, 1]) {
      plate(1, this.pivot, 0.195 * s, 0.088, -0.19, 0.108, 0.082, 0.04, '#514658');
      plate(2, this.pivot, 0.18 * s, -0.165, -0.193, 0.105, 0.045, 0.025, '#9584a3');
      plate(0, this.head, 0.172 * s, 0.408, 0.29, 0.115, 0.04, 0.018, '#ffde74');
    }
    this.box(this.fpRoot, skin, 0, -0.15, 0, 0.22, 0.57, 0.23);
    this.box(this.fpRoot, shirt, 0, -0.4, 0, 0.238, 0.27, 0.26);
    plate(1, this.fpRoot, 0, -0.375, 0, 0.25, 0.31, 0.28);
    this.sockets[0].rotation.set(-0.65, 0.47, -0.17);
    this.sockets[1].rotation.set(0.48, 0.3, -0.32);
    this.sockets[1].scale.setScalar(0.85);
    this.sockets[1].position.set(0.01, 0.11, -0.09);
  }
  setHeldItem(id: ItemId | null) {
    if (this.held === id) return;
    this.held = id;
    for (const g of this.sockets) {
      g.clear();
      if (!id) continue;
      const item = this.items.get(id),
        color = item?.iconColor ?? '#938a9e',
        edge = '#382c44';
      if (item?.toolKind || id === 'bow' || id === 'crossbow') {
        this.box(g, '#764728', 0, 0.045, 0, 0.062, 0.43, 0.067);
        this.box(g, edge, 0, -0.16, 0, 0.088, 0.08, 0.089);
        if (item?.toolKind === 'sword') {
          this.box(g, edge, 0, 0.192, 0, 0.087, 0.086, 0.366);
          this.box(g, '#e9b44a', 0, 0.205, 0, 0.1, 0.072, 0.092);
          this.box(g, color, 0, 0.54, 0, 0.065, 0.63, 0.127);
          this.box(g, '#d0c1ed', 0, 0.556, -0.06, 0.07, 0.61, 0.025);
          this.box(g, color, 0, 0.877, 0, 0.058, 0.073, 0.069);
        } else if (id.endsWith('bow')) {
          for (let i = -3; i <= 3; i++)
            this.box(g, '#975b2d', 0, i * 0.107, Math.abs(i) * 0.045, 0.067, 0.13, 0.088);
          this.box(g, '#e6dbbc', 0, 0, 0.164, 0.015, 0.7, 0.018);
        } else {
          this.box(g, '#815538', 0, 0.4, 0, 0.059, 0.46, 0.061);
          const pick = item?.toolKind === 'pickaxe';
          this.box(g, color, 0, 0.561, 0, 0.095, 0.123, pick ? 0.42 : 0.245);
          if (pick) for (const s of [-1, 1]) this.box(g, color, 0, 0.492, s * 0.22, 0.083, 0.115, 0.084);
          else this.box(g, color, 0, 0.49, -0.124, 0.086, 0.238, 0.132);
        }
      } else {
        this.box(g, color, 0, 0.045, -0.07, 0.282, 0.28, 0.28);
        this.box(
          g,
          new THREE.Color(color).multiplyScalar(1.3).getStyle(),
          0,
          0.175,
          -0.07,
          0.283,
          0.032,
          0.282
        );
      }
    }
  }
  swing() {
    this.attack = 0.25;
  }
  update(dt: number, p: PlayerState, held: ItemId | null = this.held) {
    this.setHeldItem(held);
    this.time += dt;
    const speed = Math.hypot(p.vx, p.vz);
    this.phase += speed * dt * 2.45;
    this.attack = Math.max(0, this.attack - dt);
    const swing = Math.sin(this.attack * Math.PI * 4),
      walk = Math.sin(this.phase) * Math.min(0.72, speed * 0.14) * (p.onGround ? 1 : 0.15);
    this.root.visible = p.cameraMode !== 'first_person';
    this.fpRoot.visible = !this.root.visible;
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = p.yaw;
    this.pivot.position.y = pivotHeight(p);
    this.pivot.rotation.x = p.isGliding ? p.pitch - Math.PI / 2 : p.isSneaking ? -0.25 : 0;
    this.head.rotation.x = p.isGliding ? 1.22 : p.pitch * 0.85;
    this.slots.forEach((slot, i) => {
      const id = p.equipment[slot];
      for (const m of this.layers[i]) m.visible = !!id && id !== 'elytra';
      this.armor[i].color.set(id ? (this.items.get(id)?.iconColor ?? '#6f627d') : '#ffffff');
      this.armor[i].emissive.copy(this.armor[i].color).multiplyScalar(id === 'golden_helmet' ? 0.34 : 0.095);
    });
    this.arms[0].rotation.x = p.isGliding ? -0.45 : walk;
    this.arms[1].rotation.x = (p.isGliding ? -0.45 : -walk) + (held ? 0.22 : 0) + swing * 1.5;
    this.legs[0].rotation.x = -walk;
    this.legs[1].rotation.x = walk;
    this.wings.forEach((wing, i) => {
      wing.visible = p.equipment.elytraEquipped || p.equipment.chestplate === 'elytra';
      const active = p.isGliding || p.isFlying;
      wing.rotation.z = THREE.MathUtils.damp(
        wing.rotation.z,
        (i ? 1 : -1) * (active ? 1.24 + p.pitch * 0.15 + 0.04 * Math.sin(this.time * 6) : 0.11),
        10,
        dt
      );
      wing.rotation.x = active ? -0.23 - p.pitch * 0.18 : -0.12;
    });
    this.fpRoot.position.set(0.445 - 0.22 * swing, -0.405 + 0.044 * walk, -0.79 - 0.17 * swing);
    this.fpRoot.rotation.set(-0.77 - 0.88 * swing, -0.37, -0.26 + swing * 0.6);
  }
  dispose() {
    this.root.removeFromParent();
    this.fpRoot.removeFromParent();
    this.geo.dispose();
    for (const mat of [...this.armor, ...this.palette.values()]) mat.dispose();
  }
}
