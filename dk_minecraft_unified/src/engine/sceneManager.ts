import * as THREE from 'three';
import type { BiomeDefinition, RaycastHit, Vec3 } from '../core/contracts';
import { mulberry32 } from '../core/noise';
import { TextureAtlasBuilder } from '../textures/atlasBuilder';
import { ParticleSystem } from './particleSystem';

export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly fpScene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.05, 650);
  readonly fpCamera = new THREE.PerspectiveCamera(68, 1, 0.02, 12);
  readonly renderer: THREE.WebGLRenderer | null;
  readonly particles = new ParticleSystem(this.scene);
  readonly sun = new THREE.DirectionalLight(0xfff3dc, 1.6);
  readonly moon = new THREE.DirectionalLight(0xa6baff, 0.2);
  readonly ambient = new THREE.HemisphereLight(0xe9f5ff, 0x8d8496, 1);
  private fog = new THREE.Fog(0xc2defa, 28, 115);
  private sky = new THREE.Mesh(
    new THREE.SphereGeometry(470, 28, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x69adf5) },
        horizon: { value: new THREE.Color(0xc2defa) }
      },
      vertexShader:
        'varying float altitude; void main(){altitude=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'varying float altitude; uniform vec3 topColor; uniform vec3 horizon;void main(){gl_FragColor=vec4(mix(horizon,topColor,smoothstep(-0.04,0.6,altitude)),1.0);\n#include <colorspace_fragment>\n}'
    })
  );
  private clouds = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.77, depthWrite: false }),
    46
  );
  private stars = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      size: 1.24,
      color: 0xedecff,
      fog: false,
      transparent: true,
      depthWrite: false
    })
  );
  private solar = new THREE.Mesh(
    new THREE.BoxGeometry(16, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffedb5, fog: false })
  );
  private lunar = new THREE.Mesh(
    new THREE.BoxGeometry(12, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xd0dbfc, fog: false })
  );
  private outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.007, 1.007, 1.007)),
    new THREE.LineBasicMaterial({ color: 0x261f2f })
  );
  private cracks = new THREE.Mesh(
    new THREE.BoxGeometry(1.004, 1.004, 1.004),
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    })
  );
  private elapsed = 0;
  private initialized = false;
  private ownedAtlas: boolean;
  readonly atlas: TextureAtlasBuilder;
  constructor(canvas?: HTMLCanvasElement, atlas?: TextureAtlasBuilder) {
    this.atlas = atlas ?? new TextureAtlasBuilder();
    this.ownedAtlas = !atlas;
    this.renderer =
      typeof document === 'undefined'
        ? null
        : new THREE.WebGLRenderer({
            canvas,
            antialias: false,
            alpha: false,
            powerPreference: 'high-performance'
          });
    if (this.renderer) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;
      this.resize(canvas?.clientWidth || window.innerWidth, canvas?.clientHeight || window.innerHeight);
    }
    this.scene.fog = this.fog;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    Object.assign(this.sun.shadow.camera, { left: -33, right: 33, top: 33, bottom: -33, near: 1, far: 175 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.033;
    this.sun.shadow.bias = -0.0002;
    const fpLight = new THREE.DirectionalLight(0xfff1df, 1.95);
    fpLight.position.set(-3, 6, 3);
    this.fpScene.add(new THREE.AmbientLight(0xffffff, 1.3), fpLight);
    this.sky.renderOrder = -10;
    this.cracks.renderOrder = 2;
    this.outline.visible = this.cracks.visible = false;
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      this.moon,
      this.moon.target,
      this.ambient,
      this.clouds,
      this.stars,
      this.solar,
      this.lunar,
      this.outline,
      this.cracks
    );
    const rng = mulberry32(170),
      points: number[] = [];
    for (let i = 0; i < 1150; i++) {
      const a = rng() * Math.PI * 2,
        h = rng() * 2 - 1,
        r = Math.sqrt(1 - h * h);
      points.push(Math.cos(a) * r * 315, h * 315, Math.sin(a) * r * 315);
    }
    this.stars.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const obj = new THREE.Object3D();
    for (let i = 0; i < this.clouds.count; i++) {
      obj.position.set(rng() * 260 - 130, rng() * 4, rng() * 260 - 130);
      obj.scale.set(9 + rng() * 26, 1 + rng() * 3, 6 + rng() * 14);
      obj.updateMatrix();
      this.clouds.setMatrixAt(i, obj.matrix);
    }
  }
  resize(width: number, height: number, dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio) {
    for (const c of [this.camera, this.fpCamera]) {
      c.aspect = Math.max(width, 1) / Math.max(height, 1);
      c.updateProjectionMatrix();
    }
    this.renderer?.setPixelRatio(Math.min(dpr, 1.75));
    this.renderer?.setSize(width, height, false);
  }
  setTarget(hit: RaycastHit | null, progress = 0) {
    this.outline.visible = !!hit?.hit;
    this.cracks.visible = !!hit?.hit && progress > 0;
    if (!hit?.hit) return;
    this.outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.cracks.position.copy(this.outline.position);
    if (this.cracks.visible) {
      const map = this.atlas.getCrackTextures()[Math.min(9, Math.floor(progress * 10))];
      if (this.cracks.material.map !== map) {
        this.cracks.material.map = map;
        this.cracks.material.needsUpdate = true;
      }
    }
  }
  // dayClock is a fraction of the day. Sunrise is 0 and noon is 0.25.
  update(dt: number, biome: BiomeDefinition, dayClock = 0.25, player: Vec3 = this.camera.position) {
    const a = biome.atmosphere,
      nether = biome.dimension === 'nether',
      end = biome.dimension === 'end',
      cycle = !nether && !end;
    const t = this.initialized ? 1 - Math.exp(-2.6 * dt) : 1;
    this.initialized = true;
    this.elapsed += dt;
    const angle = dayClock * 2 * Math.PI,
      s = Math.sin(angle),
      day = cycle ? THREE.MathUtils.smoothstep(s, -0.2, 0.25) : 1;
    const sky = this.sky.material.uniforms,
      night = new THREE.Color('#0b1028');
    const tint = (c: string) => new THREE.Color(c).lerp(night, 1 - day);
    sky.topColor.value.lerp(tint(a.skyColor), t);
    sky.horizon.value.lerp(tint(a.horizonColor ?? a.fogColor), t);
    this.fog.color.lerp(tint(a.fogColor), t);
    this.fog.near += (a.fogNear - this.fog.near) * t;
    this.fog.far += (a.fogFar - this.fog.far) * t;
    this.ambient.color.lerp(new THREE.Color(a.ambientColor), t);
    this.ambient.intensity += (a.ambientIntensity * (0.36 + 0.64 * day) - this.ambient.intensity) * t;
    this.sun.color.lerp(new THREE.Color(a.sunColor), t);
    this.sun.intensity += (a.sunIntensity * day - this.sun.intensity) * t;
    this.moon.intensity += ((cycle ? (1 - day) * 0.53 : 0) - this.moon.intensity) * t;
    const axis = cycle
      ? new THREE.Vector3(Math.cos(angle), s, 0.27).normalize()
      : new THREE.Vector3(0.3, 0.95, -0.42).normalize();
    const center = new THREE.Vector3(player.x, player.y, player.z);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(axis, 81);
    this.moon.target.position.copy(center);
    this.moon.position.copy(center).addScaledVector(axis, -81);
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    this.solar.position.copy(this.camera.position).addScaledVector(axis, 235);
    this.lunar.position.copy(this.camera.position).addScaledVector(axis, -235);
    this.solar.visible = cycle && s > -0.03;
    this.lunar.visible = cycle && s < 0.03;
    this.stars.material.opacity = end ? 0.8 : nether ? 0 : 1 - day;
    this.clouds.visible = cycle;
    this.clouds.material.color.copy(tint('#ffffff'));
    this.clouds.position.set(center.x + Math.sin(this.elapsed * 0.012) * 18, 108, center.z);
    this.particles.update(dt, player, a);
  }
  render() {
    const r = this.renderer;
    if (!r) return;
    r.info.reset();
    r.clear();
    r.render(this.scene, this.camera);
    r.clearDepth();
    r.render(this.fpScene, this.fpCamera);
  }
  dispose() {
    this.particles.dispose();
    this.sun.shadow.dispose();
    for (const obj of [
      this.sky,
      this.stars,
      this.solar,
      this.lunar,
      this.clouds,
      this.outline,
      this.cracks
    ]) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
    this.clouds.dispose();
    if (this.ownedAtlas) this.atlas.dispose();
    this.scene.clear();
    this.fpScene.clear();
    this.renderer?.dispose();
  }
}
