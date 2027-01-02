import * as THREE from 'three';
import type { Vec3, BiomeAtmosphere, WeatherKind } from '../core/contracts';
type P = {
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  gravity: number;
  size: number;
  life: number;
  total: number;
  drift: number;
  effect?: 'rain' | 'snow' | 'bolt';
};
const ambient = {
  spores_crimson: ['#f2647b', 0.28],
  ash: ['#b8aaa6', -0.45],
  embers: ['#ff8a20', 1.2],
  end_dust: ['#de94ff', 0.18],
  fireflies: ['#fcff72', 0.09],
  petals: ['#ffadc6', -0.75],
  snow: ['#edfaff', -1.35],
  bubbles: ['#90f6ff', 1.15]
} as const;
const rnd = () => Math.random() - 0.5;
export class ParticleSystem {
  readonly mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private particles: P[] = [];
  private transform = new THREE.Object3D();
  private time = 0;
  private credit = 0;
  private weatherCredit = 0;
  constructor(
    scene?: THREE.Object3D,
    readonly capacity = 1200
  ) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene?.add(this.mesh);
  }
  private emit(
    p: Vec3,
    color: string,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    gravity = 0,
    drift = 0,
    effect?: P['effect']
  ) {
    if (this.particles.length >= this.capacity) this.particles.shift();
    this.particles.push({
      pos: new THREE.Vector3(p.x, p.y, p.z),
      color: new THREE.Color(color).multiplyScalar(0.88 + Math.random() * 0.22),
      velocity: new THREE.Vector3(vx, vy, vz),
      size,
      life,
      total: life,
      gravity,
      drift,
      effect
    });
  }
  private burst(
    p: Vec3,
    c: string,
    count: number,
    speed: number,
    gravity: number,
    size: number,
    life: number
  ) {
    for (let i = 0; i < count; i++)
      this.emit(
        p,
        c,
        rnd() * speed,
        (rnd() + 0.25) * speed,
        rnd() * speed,
        size * (0.65 + Math.random()),
        life * (0.7 + Math.random() * 0.5),
        gravity
      );
  }
  spawnBlockDebris(p: Vec3, color: string, count = 14) {
    this.burst(p, color, count, 5, 11, 0.075, 0.62);
  }
  spawnWaterSplash(p: Vec3) {
    this.burst(p, '#4fbdf7', 14, 4, 9, 0.07, 0.56);
    this.burst(p, '#cffaff', 9, 5, 10, 0.045, 0.45);
  }
  spawnBubbles(p: Vec3) {
    for (let i = 0; i < 9; i++)
      this.emit(
        p,
        i % 3 ? '#70dfef' : '#dbffff',
        rnd(),
        0.7 + Math.random(),
        rnd(),
        0.035 + Math.random() * 0.05,
        0.6 + Math.random(),
        -0.3,
        0.35
      );
  }
  spawnInkCloud(p: Vec3) {
    this.burst(p, '#12132c', 36, 1.6, 0.36, 0.32, 2.1);
    this.burst(p, '#30294c', 16, 2.5, 0.5, 0.19, 1.45);
  }
  spawnLightningBolt(p: Vec3) {
    let x = p.x,
      z = p.z;
    for (let i = 0; i < 42; i++) {
      this.emit(
        { x, y: p.y + i * 0.55, z },
        i % 4 ? '#f6ffff' : '#b6ccff',
        0,
        0,
        0,
        0.23,
        0.21,
        0,
        0,
        'bolt'
      );
      if (i % 4 === 3) {
        const dx = rnd() * 1.6;
        for (let j = 1; j <= 4; j++)
          this.emit(
            { x: x + (dx * j) / 4, y: p.y + i * 0.55, z },
            '#d9eaff',
            0,
            0,
            0,
            0.21,
            0.21,
            0,
            0,
            'bolt'
          );
        x += dx;
        z += rnd() * 0.28;
      }
    }
  }
  spawnEmbers(p: Vec3) {
    for (const color of ['#ff7711', '#ffdf47'])
      this.emit(p, color, rnd(), 1.5 + Math.random(), rnd(), 0.062, 0.54, 0.6);
  }
  spawnRocketTrail(p: Vec3) {
    this.burst(p, '#ff9632', 3, 1.6, 1, 0.065, 0.43);
    this.burst(p, '#fff2ac', 2, 1, 2, 0.04, 0.65);
  }
  spawnHearts(p: Vec3, right: Vec3 = { x: 1, y: 0, z: 0 }) {
    const rows = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
    rows.forEach((row, j) =>
      [...row].forEach((b, i) => {
        if (b === '1')
          this.emit(
            {
              x: p.x + right.x * (i - 3) * 0.055,
              y: p.y + (6 - j) * 0.055,
              z: p.z + right.z * (i - 3) * 0.055
            },
            j === 1 && i === 1 ? '#ffe2e7' : '#ff365a',
            0,
            0.86,
            0,
            0.058,
            1.15
          );
      })
    );
  }
  spawnNote(p: Vec3, color: string, yaw: number) {
    const rows = ['00111', '00101', '00100', '00100', '11100', '11000'];
    rows.forEach((row, j) =>
      [...row].forEach((bit, i) => {
        if (bit !== '1') return;
        const dx = (i - 2) * 0.08;
        this.emit(
          { x: p.x + dx * Math.cos(yaw), y: p.y + (5 - j) * 0.08, z: p.z - dx * Math.sin(yaw) },
          color,
          0,
          1.1,
          0,
          0.085,
          1
        );
      })
    );
  }
  spawnHitSparks(p: Vec3) {
    this.burst(p, '#ffe785', 12, 6, 4, 0.043, 0.25);
  }
  spawnSwordArc(p: Vec3, yaw: number) {
    for (let i = -7; i <= 7; i++) {
      const a = yaw + i * 0.15;
      this.emit(
        { x: p.x - Math.sin(a) * 1.4, y: p.y - i * 0.045, z: p.z - Math.cos(a) * 1.4 },
        '#e3ffff',
        -Math.sin(a),
        0,
        -Math.cos(a),
        0.09,
        0.16 + i * 0.006
      );
    }
  }
  spawnExplosion(p: Vec3) {
    this.burst(p, '#ffb148', 42, 10, 6, 0.18, 0.75);
    this.burst(p, '#968891', 34, 6, -1, 0.25, 1.15);
  }
  spawnDragonBreath(p: Vec3, dir: Vec3 = { x: 0, y: 0, z: 0 }) {
    for (let i = 0; i < 14; i++)
      this.emit(
        p,
        i % 3 ? '#b341ed' : '#ff83ea',
        dir.x * 4 + rnd() * 3,
        dir.y * 4 + Math.random(),
        dir.z * 4 + rnd() * 3,
        0.13,
        1 + Math.random(),
        0.4,
        1
      );
  }
  update(dt: number, player?: Vec3, atmosphere?: BiomeAtmosphere, weather: WeatherKind = 'clear') {
    this.time += dt;
    const style = atmosphere?.particleStyle;
    const precipitation = weather === 'storm' ? 'rain' : weather;
    if (player && precipitation !== 'clear') {
      const snow = precipitation === 'snow';
      this.weatherCredit += Math.min(dt, 0.2) * (snow ? 110 : weather === 'storm' ? 650 : 370);
      while (this.weatherCredit >= 1) {
        this.weatherCredit--;
        const height = 2 + Math.random() * 10;
        const speed = snow ? 1.8 + Math.random() : 17 + Math.random() * 6;
        this.emit(
          { x: player.x + rnd() * 22, y: player.y + height, z: player.z + rnd() * 22 },
          snow ? '#ffffff' : '#98c9ff',
          snow ? rnd() : 1.7,
          -speed,
          0,
          snow ? 0.07 + Math.random() * 0.04 : 0.023,
          (height + 2) / speed,
          0,
          snow ? 0.65 : 0,
          precipitation
        );
      }
    }
    if (player && style && style !== 'none' && !(style === 'snow' && precipitation === 'snow')) {
      const [color, up] = ambient[style];
      this.credit += Math.min(dt, 0.2) * (style === 'snow' ? 64 : 21);
      while (this.credit >= 1) {
        this.credit--;
        this.emit(
          {
            x: player.x + rnd() * 21,
            y: player.y + 2 + (up < 0 ? 4 : 0) + rnd() * 9,
            z: player.z + rnd() * 21
          },
          atmosphere?.particleColor ?? color,
          rnd() * 0.36,
          up,
          rnd() * 0.36,
          style === 'petals' ? 0.085 : 0.046,
          3 + Math.random() * 2,
          0,
          style === 'fireflies' ? 1.3 : 0.5
        );
      }
    }
    let count = 0;
    for (const p of this.particles) {
      if ((p.effect === 'rain' || p.effect === 'snow') && p.effect !== precipitation) continue;
      // Precipitation is created during this update, even after a long frame.
      const step =
        p.life === p.total && (p.effect === 'rain' || p.effect === 'snow') ? Math.min(dt, 0.1) : dt;
      p.life -= step;
      if (p.life <= 0) continue;
      p.velocity.y -= p.gravity * step;
      p.pos.addScaledVector(p.velocity, step);
      p.pos.x += Math.sin(this.time * 2 + p.pos.z) * p.drift * step;
      const obj = this.transform;
      obj.position.copy(p.pos);
      const size = p.size * Math.min(1, (3 * p.life) / p.total);
      if (p.effect === 'rain' || p.effect === 'bolt') {
        obj.rotation.set(0, 0, p.effect === 'rain' ? 0.09 : 0);
        obj.scale.set(size, p.effect === 'rain' ? size * 21 : 0.62, size);
      } else {
        obj.rotation.set(p.life * 3, p.pos.x, p.life * 2);
        obj.scale.setScalar(size);
      }
      obj.updateMatrix();
      this.mesh.setMatrixAt(count, obj.matrix);
      this.mesh.setColorAt(count, p.color);
      this.particles[count++] = p;
    }
    this.mesh.count = this.particles.length = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  dispose() {
    this.particles = [];
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
