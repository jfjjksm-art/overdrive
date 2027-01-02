import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BiomeId, CarEntity, TrackData } from '../types';
import {
  BIOME_CONFIGS,
  BiomeConfig,
  buildBiomeEnvMap,
  createBillboardTexture,
  createHazardStripeTexture,
  createPetalSpriteTexture,
  createRoadTextures,
  createRockCliffTexture,
  createSkyDomeMesh,
  createSplitBannerTexture,
  createWaterfallTexture,
} from './biomes';
import { RaceEngine, wrapAngle } from './raceEngine';
import { getBankedHeight } from './track';

const TRAIL_SEGMENTS = 18;
const SCARF_SEGMENTS = 12;

interface RibbonTrail {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  history: THREE.Vector3[];
  initialized: boolean;
}

interface CarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  turret: THREE.Group;
  turretBarrelMat: THREE.MeshBasicMaterial;
  frontWheels: THREE.Object3D[];
  flames: THREE.Mesh[];
  sparks: THREE.Mesh[];
  reactorCore: THREE.Mesh;
  sonicRing: THREE.Mesh;
  shadowDecal: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  auraRing: THREE.Mesh;
  bossBeacon?: THREE.Mesh;
  bossCrown?: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  trimMat: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
  trails: RibbonTrail[];
  scarfMesh: THREE.Mesh;
  scarfGeo: THREE.BufferGeometry;
  scarfMat: THREE.MeshBasicMaterial;
}

interface LaserVisual {
  beamGroup: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  glowMat: THREE.MeshBasicMaterial;
  emitterMat: THREE.MeshStandardMaterial;
}

export class RaceRenderer {
  private glCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private hudCtx: CanvasRenderingContext2D;
  private dpr = 1;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private raceScene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Dynamic lights adjusted per biome
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private skyDome: THREE.Mesh | null = null;
  private currentEnvMap: THREE.Texture | null = null;
  private activeBiome: BiomeId = 'sakura_canyon';

  // Dynamic race groups
  private trackGroup: THREE.Group | null = null;
  private carRigs = new Map<string, CarRig>();
  private mineMeshes = new Map<number, THREE.Group>();
  private coinMeshes = new Map<number, THREE.Mesh>();
  private weaponPodMeshes = new Map<number, THREE.Group>();
  private repairPodMeshes = new Map<number, THREE.Group>();
  private laserVisuals: LaserVisual[] = [];
  private activeTrackRef: TrackData | null = null;

  // Ambient drifting petals / embers / rain particles
  private ambientPoints: THREE.Points | null = null;
  private ambientBaseOffsets: Float32Array = new Float32Array(0);

  // Reusable dynamic pools
  private projPool: THREE.Mesh[] = [];
  private particlePool: THREE.Mesh[] = [];
  private ringPool: THREE.Mesh[] = [];
  private beamPool: THREE.Line[] = [];
  private firePool: THREE.Mesh[] = [];
  private strikePool: THREE.Group[] = [];
  private pickupPool: THREE.Group[] = [];
  private explosionPool: THREE.Group[] = [];

  // Shared geometries & animated textures
  private boostTex: THREE.CanvasTexture;
  private rampTex: THREE.CanvasTexture;
  private buildingTex: THREE.CanvasTexture;
  private hazardTex: THREE.CanvasTexture;
  private waterfallTex: THREE.CanvasTexture;
  private signRightTex: THREE.CanvasTexture;
  private signLeftTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private petalTex: THREE.CanvasTexture;
  private sphereGeo: THREE.SphereGeometry;
  private ringGeo: THREE.RingGeometry;
  private fireGeo: THREE.CircleGeometry;
  private coinGeo: THREE.CylinderGeometry;
  private prismCoreGeo: THREE.OctahedronGeometry;
  private prismCageGeo: THREE.BoxGeometry;

  // Spring chase camera state
  private camYaw = 0;
  private camRoll = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInitialized = false;
  private currentFov = 63;

  private projVec = new THREE.Vector3();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();

  constructor(glCanvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement) {
    this.glCanvas = glCanvas;
    this.hudCanvas = hudCanvas;
    const ctx = hudCanvas.getContext('2d');
    if (!ctx) throw new Error('Overlay 2D context unavailable');
    this.hudCtx = ctx;

    this.renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x060a16, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.raceScene = new THREE.Scene();
    this.raceScene.background = new THREE.Color(0x060a16);
    this.raceScene.fog = new THREE.FogExp2(0x9bd7ff, 0.00018);

    this.camera = new THREE.PerspectiveCamera(
      63,
      window.innerWidth / Math.max(1, window.innerHeight),
      2,
      5500,
    );

    // Three-point arcade directional lighting with real-time soft shadow map
    this.hemiLight = new THREE.HemisphereLight(0x99dcff, 0x4b3b4e, 1.05);
    this.raceScene.add(this.hemiLight);

    const isMobileGpu =
      (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      Math.min(window.innerWidth, window.innerHeight) <= 560;

    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 2.3);
    this.sunLight.castShadow = true;
    const shadowRes = isMobileGpu ? 512 : 1024;
    this.sunLight.shadow.mapSize.width = shadowRes;
    this.sunLight.shadow.mapSize.height = shadowRes;
    this.sunLight.shadow.camera.near = 40;
    this.sunLight.shadow.camera.far = 1600;
    const sc = 420;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0006;
    this.raceScene.add(this.sunLight);
    this.raceScene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xff8ec4, 0.8);
    this.rimLight.position.set(-400, 260, -400);
    this.raceScene.add(this.rimLight);

    // Selective HDR UnrealBloom Post-Processing Composer!
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.raceScene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, Math.max(1, window.innerHeight)),
      isMobileGpu ? 0.36 : 0.45, // strength
      0.38, // radius
      0.86, // threshold (keeps crisp daylight sky sharp while HDR energy glows!)
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Build shared procedural textures once
    this.boostTex = this.createChevronTexture('#00f5ff', '#073545', 3);
    this.rampTex = this.createChevronTexture('#ffe64d', '#142742', 4);
    this.buildingTex = this.createBuildingTexture();
    this.hazardTex = createHazardStripeTexture();
    this.waterfallTex = createWaterfallTexture();
    this.signRightTex = this.createSignTexture(1);
    this.signLeftTex = this.createSignTexture(-1);
    this.shadowTex = this.createShadowTexture();
    this.petalTex = createPetalSpriteTexture();

    this.sphereGeo = new THREE.SphereGeometry(1, 8, 6);
    this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.fireGeo = new THREE.CircleGeometry(1, 14);
    this.fireGeo.rotateX(-Math.PI / 2);
    this.coinGeo = new THREE.CylinderGeometry(8.5, 8.5, 3.0, 6);
    this.coinGeo.rotateX(Math.PI / 2);
    this.prismCoreGeo = new THREE.OctahedronGeometry(11.5, 0);
    this.prismCageGeo = new THREE.BoxGeometry(19.5, 19.5, 19.5);

    this.initDynamicPools();
    this.resize();
  }

  public resize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const isMobile =
      document.body.classList.contains('is-mobile-layout') ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      Math.min(w, h) <= 560;
    this.dpr = Math.min(isMobile ? 1.35 : 1.75, window.devicePixelRatio || 1);

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.hudCanvas.width = Math.floor(w * this.dpr);
    this.hudCanvas.height = Math.floor(h * this.dpr);
    this.hudCanvas.style.width = `${w}px`;
    this.hudCanvas.style.height = `${h}px`;
  }

  private createChevronTexture(color: string, bg: string, count: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 256);

    g.strokeStyle = color;
    g.lineWidth = 22;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const step = 256 / count;
    for (let i = -1; i <= count; i++) {
      const y = i * step + step * 0.5;
      g.beginPath();
      g.moveTo(28, y + 34);
      g.lineTo(128, y - 24);
      g.lineTo(228, y + 34);
      g.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBuildingTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0a1022';
    g.fillRect(0, 0, 128, 256);
    for (let y = 10; y < 250; y += 14) {
      const lit = (y * 17) % 4 !== 0;
      if (!lit) continue;
      const col = y % 42 === 10 ? '#ff2a78' : y % 28 === 10 ? '#00f0ff' : '#7dd3fc';
      g.fillStyle = col;
      g.globalAlpha = 0.35 + ((y * 13) % 10) * 0.05;
      g.fillRect(10, y, 108, 5);
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSignTexture(turnDir: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(12, 16, 30, 0.92)';
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = turnDir > 0 ? '#ff9f1c' : '#00f0ff';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 248, 120);

    g.strokeStyle = turnDir > 0 ? '#ffe64d' : '#38f8ff';
    g.lineWidth = 14;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const cx = 56 + i * 72;
      g.beginPath();
      if (turnDir > 0) {
        g.moveTo(cx - 20, 28);
        g.lineTo(cx + 22, 64);
        g.lineTo(cx - 20, 100);
      } else {
        g.moveTo(cx + 20, 28);
        g.lineTo(cx - 22, 64);
        g.lineTo(cx + 20, 100);
      }
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 60);
    grad.addColorStop(0, 'rgba(6, 10, 22, 0.72)');
    grad.addColorStop(0.65, 'rgba(6, 10, 22, 0.35)');
    grad.addColorStop(1, 'rgba(6, 10, 22, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private initDynamicPools() {
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
      const m = new THREE.Mesh(this.sphereGeo, mat);
      m.visible = false;
      this.raceScene.add(m);
      this.projPool.push(m);
    }

    for (let i = 0; i < 160; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const m = new THREE.Mesh(this.sphereGeo, mat);
      m.visible = false;
      this.raceScene.add(m);
      this.particlePool.push(m);
    }

    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const m = new THREE.Mesh(this.ringGeo, mat);
      m.visible = false;
      this.raceScene.add(m);
      this.ringPool.push(m);
    }

    for (let i = 0; i < 18; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 1 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.raceScene.add(line);
      this.beamPool.push(line);
    }

    for (let i = 0; i < 65; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const m = new THREE.Mesh(this.fireGeo, mat);
      m.visible = false;
      this.raceScene.add(m);
      this.firePool.push(m);
    }

    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        }),
      );
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.3, 300, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      pillar.position.y = 150;
      g.add(ring, pillar);
      g.visible = false;
      this.raceScene.add(g);
      this.strikePool.push(g);
    }

    for (let i = 0; i < 12; i++) {
      const m = this.createRepairCrossMesh();
      m.visible = false;
      this.raceScene.add(m);
      this.pickupPool.push(m);
    }

    // 3D Expanding Fireball Explosion Pool (for dramatic mine & car detonations)
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(0xfff5c0).multiplyScalar(2.4),
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        }),
      );
      const fire = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(0xff4a14).multiplyScalar(1.9),
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      );
      const smoke = new THREE.Mesh(
        this.sphereGeo,
        new THREE.MeshBasicMaterial({
          color: 0x261412,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
        }),
      );
      g.add(core, fire, smoke);
      g.visible = false;
      this.raceScene.add(g);
      this.explosionPool.push(g);
    }
  }

  private createRepairCrossMesh(): THREE.Group {
    const g = new THREE.Group();
    const crossMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x2dff8a,
      emissiveIntensity: 1.45,
      metalness: 0.15,
      roughness: 0.18,
    });
    const crossGroup = new THREE.Group();
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(15.5, 4.8, 4.8), crossMat);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 15.5, 4.8), crossMat);
    crossGroup.add(hBar, vBar);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(12.2, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x22ff88,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
    );

    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x22ff88).multiplyScalar(1.4),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    ring.scale.setScalar(18);
    ring.position.y = -12.6;

    g.add(crossGroup, orb, ring);
    return g;
  }

  private clearRaceSceneObjects() {
    if (this.trackGroup) {
      this.raceScene.remove(this.trackGroup);
      this.trackGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          const geo = (obj as THREE.Mesh).geometry;
          if (
            geo !== this.sphereGeo &&
            geo !== this.ringGeo &&
            geo !== this.fireGeo &&
            geo !== this.coinGeo &&
            geo !== this.prismCoreGeo &&
            geo !== this.prismCageGeo
          ) {
            geo.dispose();
          }
        }
      });
      this.trackGroup = null;
    }
    if (this.skyDome) {
      this.raceScene.remove(this.skyDome);
      this.skyDome.geometry.dispose();
      this.skyDome = null;
    }
    if (this.ambientPoints) {
      this.raceScene.remove(this.ambientPoints);
      this.ambientPoints.geometry.dispose();
      this.ambientPoints = null;
    }
    if (this.currentEnvMap) {
      this.currentEnvMap.dispose();
      this.currentEnvMap = null;
    }
    for (const rig of this.carRigs.values()) {
      this.raceScene.remove(rig.root);
      this.raceScene.remove(rig.shadowDecal);
      for (const tr of rig.trails) {
        this.raceScene.remove(tr.mesh);
        tr.geo.dispose();
      }
      rig.scarfGeo.dispose();
    }
    this.carRigs.clear();
    this.mineMeshes.clear();
    this.coinMeshes.clear();
    this.weaponPodMeshes.clear();
    this.repairPodMeshes.clear();
    this.laserVisuals = [];
    this.camInitialized = false;
  }

  private applyBiomeAtmosphere(cfg: BiomeConfig) {
    this.activeBiome = cfg.id;
    this.raceScene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;

    this.sunLight.color.setHex(cfg.sunLightColor);
    this.sunLight.intensity = cfg.sunLightIntensity;
    this.rimLight.color.setHex(cfg.rimLightColor);
    this.rimLight.intensity = cfg.rimLightIntensity;

    this.bloomPass.strength = cfg.bloomStrength;
    this.bloomPass.threshold = cfg.bloomThreshold;

    // Sky Dome + PMREM reflective cubemap
    this.skyDome = createSkyDomeMesh(cfg);
    this.raceScene.add(this.skyDome);

    this.currentEnvMap = buildBiomeEnvMap(this.renderer, cfg);
    this.raceScene.environment = this.currentEnvMap;

    // Ambient floating blossom petals / embers / rain around the camera
    const count = cfg.ambientParticleCount;
    const pos = new Float32Array(count * 3);
    this.ambientBaseOffsets = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ox = (Math.random() - 0.5) * 900;
      const oy = Math.random() * 260 - 20;
      const oz = (Math.random() - 0.5) * 900;
      this.ambientBaseOffsets[i * 3] = ox;
      this.ambientBaseOffsets[i * 3 + 1] = oy;
      this.ambientBaseOffsets[i * 3 + 2] = oz;
      pos[i * 3] = ox;
      pos[i * 3 + 1] = oy;
      pos[i * 3 + 2] = oz;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      color: cfg.ambientParticleColor,
      map: this.petalTex,
      size: cfg.id === 'sakura_canyon' ? 9.5 : cfg.id === 'sunset_coast' ? 7.5 : 5.5,
      transparent: true,
      opacity: 0.9,
      alphaTest: 0.05,
      depthWrite: false,
    });
    this.ambientPoints = new THREE.Points(pGeo, pMat);
    this.ambientPoints.frustumCulled = false;
    this.raceScene.add(this.ambientPoints);
  }

  private buildTrackScene(engine: RaceEngine) {
    this.clearRaceSceneObjects();
    this.activeTrackRef = engine.track;

    const track = engine.track;
    const cfg = BIOME_CONFIGS[track.biome];
    this.applyBiomeAtmosphere(cfg);

    const group = new THREE.Group();
    const pts = track.points;
    const N = pts.length;

    // 1. Build Glossy Wet-Sheen 3D Banked Road Deck + Chunky Beveled Raised Curbs + Under-deck Slab
    const roadPos: number[] = [];
    const roadUvs: number[] = [];
    const roadIdx: number[] = [];

    const curbPosL: number[] = [];
    const curbIdxL: number[] = [];
    const curbPosR: number[] = [];
    const curbIdxR: number[] = [];

    const slabPos: number[] = [];
    const slabIdx: number[] = [];

    const leftRailPts: THREE.Vector3[] = [];
    const rightRailPts: THREE.Vector3[] = [];

    for (let i = 0; i <= N; i++) {
      const p = pts[i % N];
      const w = p.width;
      const lx = p.x - p.nx * w;
      const ly = p.y - p.ny * w;
      const lz = getBankedHeight(p, -w);

      const rx = p.x + p.nx * w;
      const ry = p.y + p.ny * w;
      const rz = getBankedHeight(p, w);

      // Glossy road deck
      roadPos.push(lx, lz, ly, rx, rz, ry);
      const vCoord = (i / N) * (track.totalLength / 170);
      roadUvs.push(0, vCoord, 1, vCoord);

      // Chunky raised beveled terracotta/neon curbs (width 11, height 9) flanking road
      const cw = 11;
      const ch = 9.5;
      const lOutX = p.x - p.nx * (w + cw);
      const lOutY = p.y - p.ny * (w + cw);
      const lOutZ = getBankedHeight(p, -(w + cw));
      curbPosL.push(lx, lz, ly, lx, lz + ch, ly, lOutX, lOutZ + ch, lOutY, lOutX, lOutZ - 6, lOutY);

      const rOutX = p.x + p.nx * (w + cw);
      const rOutY = p.y + p.ny * (w + cw);
      const rOutZ = getBankedHeight(p, w + cw);
      curbPosR.push(rx, rz, ry, rx, rz + ch, ry, rOutX, rOutZ + ch, rOutY, rOutX, rOutZ - 6, rOutY);

      // Thick viaduct bridge underside slab
      slabPos.push(lOutX, lOutZ - 4, lOutY, lOutX, lOutZ - 26, lOutY, rOutX, rOutZ - 4, rOutY, rOutX, rOutZ - 26, rOutY);

      if (i < N) {
        const b = i * 2;
        roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

        const cb = i * 4;
        // Left curb inner wall, top face, outer wall
        curbIdxL.push(
          cb, cb + 1, cb + 4, cb + 1, cb + 5, cb + 4,
          cb + 1, cb + 2, cb + 5, cb + 2, cb + 6, cb + 5,
          cb + 2, cb + 3, cb + 6, cb + 3, cb + 7, cb + 6,
        );
        // Right curb inner wall, top face, outer wall
        curbIdxR.push(
          cb, cb + 4, cb + 1, cb + 1, cb + 4, cb + 5,
          cb + 1, cb + 5, cb + 2, cb + 2, cb + 5, cb + 6,
          cb + 2, cb + 6, cb + 3, cb + 3, cb + 6, cb + 7,
        );

        const sb = i * 4;
        slabIdx.push(
          sb, sb + 4, sb + 1, sb + 1, sb + 4, sb + 5,
          sb + 2, sb + 3, sb + 6, sb + 3, sb + 7, sb + 6,
          sb + 1, sb + 5, sb + 3, sb + 3, sb + 5, sb + 7,
        );

        leftRailPts.push(new THREE.Vector3(lOutX, lOutZ + ch + 3.5, lOutY));
        rightRailPts.push(new THREE.Vector3(rOutX, rOutZ + ch + 3.5, rOutY));
      }
    }

    const { map: roadMap, roughnessMap, bumpMap } = createRoadTextures(cfg);
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIdx);
    roadGeo.computeVertexNormals();
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadMap,
      roughnessMap,
      bumpMap,
      bumpScale: 0.45,
      roughness: cfg.roadRoughness,
      metalness: cfg.roadMetalness,
      clearcoat: cfg.roadClearcoat,
      clearcoatRoughness: 0.08,
      envMapIntensity: cfg.roadEnvIntensity,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    const makeCurbMesh = (posArr: number[], idxArr: number[], colHex: number) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setIndex(idxArr);
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    group.add(makeCurbMesh(curbPosL, curbIdxL, cfg.curbLeftColor));
    group.add(makeCurbMesh(curbPosR, curbIdxR, cfg.curbRightColor));

    const slabGeo = new THREE.BufferGeometry();
    slabGeo.setAttribute('position', new THREE.Float32BufferAttribute(slabPos, 3));
    slabGeo.setIndex(slabIdx);
    slabGeo.computeVertexNormals();
    const slabMat = new THREE.MeshStandardMaterial({
      color: cfg.id === 'sakura_canyon' ? 0xdbe6f4 : cfg.id === 'sunset_coast' ? 0x3a2e46 : 0x0e162b,
      roughness: 0.65,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(slabGeo, slabMat));

    // Sleek energy accent rails running along raised curbs (vibrant without whiteout!)
    const railBoost = cfg.id === 'neo_tokyo' ? 1.3 : 0.98;
    const leftCurve = new THREE.CatmullRomCurve3(leftRailPts, true);
    const rightCurve = new THREE.CatmullRomCurve3(rightRailPts, true);
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(leftCurve, 260, 1.15, 5, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.railLeftColor).multiplyScalar(railBoost) }),
      ),
    );
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(rightCurve, 260, 1.15, 5, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.railRightColor).multiplyScalar(railBoost) }),
      ),
    );

    // 2. Red-and-Black Striped Hazard Barriers along sharp corner outer edges!
    const hazMat = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.4 });
    const hazGeo = new THREE.BoxGeometry(32, 13, 4);
    for (let i = 4; i < N - 4; i += 4) {
      const p = pts[i];
      if (Math.abs(p.curvature) > 0.00105) {
        const outerSide = p.curvature > 0 ? -1 : 1;
        const lat = outerSide * (p.width + 6);
        const hMesh = new THREE.Mesh(hazGeo, hazMat);
        hMesh.position.set(p.x + p.nx * lat, getBankedHeight(p, lat) + 12, p.y + p.ny * lat);
        hMesh.rotation.y = -Math.atan2(p.ty, p.tx);
        hMesh.castShadow = true;
        group.add(hMesh);
      }
    }

    // 3. Elevated Highway Viaduct Pillars
    const pillarGeo = new THREE.BoxGeometry(28, 420, 28);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: cfg.id === 'sakura_canyon' ? 0xcad9ec : 0x162038,
      roughness: 0.7,
    });
    for (let i = 0; i < N; i += 14) {
      const p = pts[i];
      const pil = new THREE.Mesh(pillarGeo, pillarMat);
      pil.position.set(p.x, p.z - 224, p.y);
      group.add(pil);
    }

    // 4. Grand Start/Finish Archway + 3 Iconic SPLIT 01 / 02 / 03 Overhead Arches!
    const buildArchway = (
      x: number,
      y: number,
      z: number,
      angle: number,
      width: number,
      label: string,
      frameColor: number,
      accentHex: string,
    ) => {
      const arch = new THREE.Group();
      arch.position.set(x, z, y);
      arch.rotation.y = -angle;

      const legMat = new THREE.MeshStandardMaterial({
        color: frameColor,
        roughness: 0.35,
        metalness: 0.45,
      });
      const legGeo = new THREE.BoxGeometry(16, 102, 14);
      const legL = new THREE.Mesh(legGeo, legMat);
      legL.position.set(0, 48, -width - 10);
      legL.rotation.x = 0.14; // sleek angled legs like the X post SPLIT 02 gate!
      legL.castShadow = true;

      const legR = new THREE.Mesh(legGeo, legMat);
      legR.position.set(0, 48, width + 10);
      legR.rotation.x = -0.14;
      legR.castShadow = true;

      // Top crossbar + luminous LED banner sign facing oncoming racers (-X)!
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(18, 20, width * 2 + 12), legMat);
      topBar.position.set(0, 96, 0);
      topBar.castShadow = true;

      const bannerTex = createSplitBannerTexture(label, accentHex);
      const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });
      const signFront = new THREE.Mesh(new THREE.PlaneGeometry(118, 28), bannerMat);
      signFront.rotation.y = -Math.PI / 2;
      signFront.position.set(-10.5, 96, 0);

      const signBack = new THREE.Mesh(new THREE.PlaneGeometry(118, 28), bannerMat);
      signBack.rotation.y = Math.PI / 2;
      signBack.position.set(10.5, 96, 0);

      const glowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(20, 3, width * 2 + 16),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(accentHex).multiplyScalar(1.6) }),
      );
      glowStrip.position.set(0, 85, 0);

      arch.add(legL, legR, topBar, signFront, signBack, glowStrip);
      return arch;
    };

    const sp = pts[0];
    const startAng = Math.atan2(sp.ty, sp.tx);
    const startArch = buildArchway(sp.x, sp.y, sp.z, startAng, sp.width, 'OVERDRIVE', 0x16223a, '#00f0ff');
    // Checkered road line
    const checkCanvas = document.createElement('canvas');
    checkCanvas.width = 64;
    checkCanvas.height = 512;
    const cg = checkCanvas.getContext('2d')!;
    for (let r = 0; r < 16; r++) {
      for (let c = 0; c < 2; c++) {
        cg.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
        cg.fillRect(c * 32, r * 32, 32, 32);
      }
    }
    const checkTex = new THREE.CanvasTexture(checkCanvas);
    const checkStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(24, sp.width * 2),
      new THREE.MeshBasicMaterial({ map: checkTex, side: THREE.DoubleSide }),
    );
    checkStrip.rotation.x = -Math.PI / 2;
    checkStrip.position.y = 0.8;
    startArch.add(checkStrip);
    group.add(startArch);

    for (const sg of track.splitGates) {
      const gateArch = buildArchway(
        sg.x,
        sg.y,
        sg.z,
        sg.angle,
        sg.width,
        sg.label,
        cfg.id === 'sakura_canyon' ? 0xd93a32 : cfg.id === 'sunset_coast' ? 0xf56a2c : 0x1b2640,
        cfg.id === 'sakura_canyon' ? '#00f0ff' : cfg.id === 'sunset_coast' ? '#ffe64d' : '#ff2a78',
      );
      group.add(gateArch);
    }

    // 5. Holographic Corner Warning Signs
    const signGeo = new THREE.PlaneGeometry(46, 22);
    const poleGeo = new THREE.CylinderGeometry(1.6, 1.6, 26, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    for (const sign of track.cornerSigns) {
      const sg = new THREE.Group();
      sg.position.set(sign.x, sign.z, sign.y);
      sg.rotation.y = -sign.angle - Math.PI * 0.5;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 13;
      const panel = new THREE.Mesh(
        signGeo,
        new THREE.MeshBasicMaterial({
          map: sign.turnDir > 0 ? this.signRightTex : this.signLeftTex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.94,
        }),
      );
      panel.position.y = 31;
      sg.add(pole, panel);
      group.add(sg);
    }

    // 6. 3D Shortcut Bridges
    for (const sc of track.shortcuts) {
      const a = sc.points[0];
      const b = sc.points[sc.points.length - 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(len, 6, sc.width * 1.65),
        new THREE.MeshStandardMaterial({
          color: 0x2a1d14,
          emissive: 0xff8800,
          emissiveIntensity: 0.45,
          roughness: 0.4,
        }),
      );
      bridge.position.set((a.x + b.x) * 0.5, (a.z + b.z) * 0.5 - 1.5, (a.y + b.y) * 0.5);
      bridge.rotation.y = -ang;
      bridge.receiveShadow = true;
      group.add(bridge);
    }

    // 7. 3D Jump Ramps
    const rampMat = new THREE.MeshBasicMaterial({
      map: this.rampTex,
      color: new THREE.Color(0xffffff).multiplyScalar(1.2),
      side: THREE.DoubleSide,
    });
    const rampSideMat = new THREE.MeshStandardMaterial({
      color: 0x0f2544,
      emissive: 0x00d8ff,
      emissiveIntensity: 0.8,
    });
    for (const r of track.ramps) {
      const rg = new THREE.Group();
      rg.position.set(r.x, r.z, r.y);
      rg.rotation.order = 'YXZ';
      rg.rotation.y = -r.angle;
      rg.rotation.x = r.bankAngle;

      const deck = new THREE.Mesh(new THREE.PlaneGeometry(r.length, r.width), rampMat);
      deck.rotation.x = -Math.PI / 2;
      deck.rotation.z = -Math.PI / 2;
      const wedgeGroup = new THREE.Group();
      wedgeGroup.rotation.z = 0.24;
      wedgeGroup.position.set(0, 8.5, 0);
      wedgeGroup.add(deck);

      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(r.length, 4.5, 2.8), rampSideMat);
      const sideL = sideBar.clone();
      sideL.position.set(0, 0, -r.width * 0.5);
      const sideR = sideBar.clone();
      sideR.position.set(0, 0, r.width * 0.5);
      wedgeGroup.add(sideL, sideR);

      rg.add(wedgeGroup);
      group.add(rg);
    }

    // 8. 3D Luminous Cyan Boost Pads
    const boostMat = new THREE.MeshBasicMaterial({
      map: this.boostTex,
      color: new THREE.Color(0x90ffff).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    for (const pad of track.boostPads) {
      const pg = new THREE.Group();
      pg.position.set(pad.x, pad.z + 1.1, pad.y);
      pg.rotation.order = 'YXZ';
      pg.rotation.y = -pad.angle;
      pg.rotation.x = pad.bankAngle;
      pg.rotation.z = Math.atan(pad.slope);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pad.width, pad.length), boostMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.PI / 2;
      pg.add(mesh);
      group.add(pg);
    }

    // 9. Spinning Golden Hexagonal Coins!
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffaa00,
      emissiveIntensity: 1.1,
      metalness: 0.85,
      roughness: 0.18,
    });
    for (const coin of track.coins) {
      const cm = new THREE.Mesh(this.coinGeo, coinMat);
      cm.position.set(coin.x, coin.z, coin.y);
      cm.castShadow = true;
      group.add(cm);
      this.coinMeshes.set(coin.id, cm);
    }

    // 9B. Blur / Mario Kart Style Glowing Weapon Charge Prisms!
    const prismCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff2a78,
      emissive: 0xff1e7a,
      emissiveIntensity: 1.35,
      metalness: 0.45,
      roughness: 0.14,
    });
    const prismCageMat = new THREE.MeshBasicMaterial({
      color: 0xffe64d,
      wireframe: true,
      transparent: true,
      opacity: 0.92,
    });
    const prismRingMat = new THREE.MeshBasicMaterial({
      color: 0xff2a78,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    for (const pod of track.weaponPods) {
      const pg = new THREE.Group();
      pg.position.set(pod.x, pod.z, pod.y);

      const core = new THREE.Mesh(this.prismCoreGeo, prismCoreMat);
      core.castShadow = true;
      const cage = new THREE.Mesh(this.prismCageGeo, prismCageMat);
      const ring = new THREE.Mesh(this.ringGeo, prismRingMat);
      ring.scale.setScalar(18);
      ring.position.y = -12.6;

      pg.add(core, cage, ring);
      group.add(pg);
      this.weaponPodMeshes.set(pod.id, pg);
    }

    // 9C. Glowing Green-Cross Medical Repair Orbs along the track
    for (const rp of track.repairPods) {
      const rg = this.createRepairCrossMesh();
      rg.position.set(rp.x, rp.z, rp.y);
      group.add(rg);
      this.repairPodMeshes.set(rp.id, rg);
    }

    // 10. 3D Low Jumpable Laser Tripwire Gates (aligned precisely to banked road!)
    const bollardBaseGeo = new THREE.CylinderGeometry(4.2, 5.4, 13, 8);
    const bollardCapGeo = new THREE.CylinderGeometry(3.2, 4.0, 3.2, 8);
    const bollardBaseMat = new THREE.MeshStandardMaterial({
      color: 0x161c2c,
      metalness: 0.72,
      roughness: 0.3,
    });
    const upVec = new THREE.Vector3(0, 1, 0);
    for (const gate of track.laserGates) {
      const v1 = new THREE.Vector3(gate.x1, gate.z1, gate.y1);
      const v2 = new THREE.Vector3(gate.x2, gate.z2, gate.y2);
      const mid = v1.clone().add(v2).multiplyScalar(0.5);
      const dir = v2.clone().sub(v1);
      const span3D = Math.max(1, dir.length());
      const qBeam = new THREE.Quaternion().setFromUnitVectors(upVec, dir.clone().normalize());

      const emitterMat = new THREE.MeshStandardMaterial({
        color: 0x2a1020,
        emissive: 0xff2a5f,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      });

      const p1 = new THREE.Group();
      p1.position.set(gate.x1, gate.z1, gate.y1);
      const b1 = new THREE.Mesh(bollardBaseGeo, bollardBaseMat);
      b1.position.y = 6.5;
      const c1 = new THREE.Mesh(bollardCapGeo, emitterMat);
      c1.position.y = 14.2;
      p1.add(b1, c1);

      const p2 = new THREE.Group();
      p2.position.set(gate.x2, gate.z2, gate.y2);
      const b2 = new THREE.Mesh(bollardBaseGeo, bollardBaseMat);
      b2.position.y = 6.5;
      const c2 = new THREE.Mesh(bollardCapGeo, emitterMat);
      c2.position.y = 14.2;
      p2.add(b2, c2);
      group.add(p1, p2);

      const coreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xfff0f5).multiplyScalar(1.55),
        transparent: true,
        opacity: 0.95,
      });
      const glowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff174f).multiplyScalar(1.75),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });

      const beamGroup = new THREE.Group();
      const coreGeo = new THREE.CylinderGeometry(0.85, 0.85, span3D, 8);
      const haloGeo = new THREE.CylinderGeometry(2.5, 2.5, span3D, 8);

      const beamLow = new THREE.Mesh(coreGeo, coreMat);
      beamLow.position.set(mid.x, mid.y + 4.0, mid.z);
      beamLow.quaternion.copy(qBeam);

      const beamHigh = new THREE.Mesh(coreGeo, coreMat);
      beamHigh.position.set(mid.x, mid.y + 8.2, mid.z);
      beamHigh.quaternion.copy(qBeam);

      const beamHalo = new THREE.Mesh(haloGeo, glowMat);
      beamHalo.position.set(mid.x, mid.y + 6.1, mid.z);
      beamHalo.quaternion.copy(qBeam);

      beamGroup.add(beamLow, beamHigh, beamHalo);
      group.add(beamGroup);
      this.laserVisuals.push({ beamGroup, coreMat, glowMat, emitterMat });
    }

    // 11. RICH LAYERED BIOME LANDSCAPE DRESSING!
    this.buildBiomeLandscape(group, track, cfg);

    this.trackGroup = group;
    this.raceScene.add(group);

    for (const car of engine.cars) {
      this.createCarRig(car);
    }
  }

  private buildBiomeLandscape(group: THREE.Group, track: TrackData, cfg: BiomeConfig) {
    const pts = track.points;
    const N = pts.length;
    const b = track.bounds;

    // Abyssal ocean / canyon floor far below
    const floorMat =
      cfg.id === 'sunset_coast' || cfg.id === 'sakura_canyon'
        ? new THREE.MeshPhysicalMaterial({
            color: cfg.abyssColor,
            roughness: 0.14,
            metalness: 0.35,
            clearcoat: 1.0,
            envMapIntensity: 1.6,
          })
        : new THREE.MeshBasicMaterial({ color: cfg.abyssColor });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(11000, 11000), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -210;
    group.add(floor);

    const dummy = new THREE.Object3D();

    if (cfg.id === 'sakura_canyon' || cfg.id === 'sunset_coast') {
      const isSakura = cfg.id === 'sakura_canyon';

      // A. Rich Striated Earthy Cliffs with Lush Emerald Grass Caps flanking BOTH sides of the track!
      const cliffCount = 115;
      const cliffGeo = new THREE.CylinderGeometry(0.84, 1.18, 1, 9);
      const rockTex = createRockCliffTexture(isSakura);
      const cliffMat = new THREE.MeshStandardMaterial({
        map: rockTex,
        roughness: 0.92,
        flatShading: true,
      });
      const capGeo = new THREE.CylinderGeometry(0.92, 0.88, 0.2, 9);
      const capMat = new THREE.MeshStandardMaterial({
        color: isSakura ? 0x3ec946 : 0xd98a3c,
        roughness: 0.72,
        flatShading: true,
      });
      const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffCount);
      const capInst = new THREE.InstancedMesh(capGeo, capMat, cliffCount);
      cliffInst.castShadow = true;
      cliffInst.receiveShadow = true;
      capInst.receiveShadow = true;

      // Gnarled branching tree trunks + Lush 5-puff vibrant Sakura Cherry Blossom crowns!
      const treeMax = 140;
      const trunkGeo = new THREE.CylinderGeometry(3.0, 6.2, 36, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3d221c, roughness: 0.92 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeMax * 2);

      const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
      const canopyMat1 = new THREE.MeshStandardMaterial({
        color: isSakura ? 0xff5fa8 : 0xff9338,
        emissive: isSakura ? 0x450d28 : 0x3a1406,
        emissiveIntensity: 0.2,
        roughness: 0.68,
        flatShading: true,
      });
      const canopyMat2 = new THREE.MeshStandardMaterial({
        color: isSakura ? 0xffa8d6 : 0x32a85c,
        emissive: isSakura ? 0x380f24 : 0x0a2614,
        emissiveIntensity: 0.16,
        roughness: 0.68,
        flatShading: true,
      });
      const canopyInst1 = new THREE.InstancedMesh(canopyGeo, canopyMat1, treeMax * 4);
      const canopyInst2 = new THREE.InstancedMesh(canopyGeo, canopyMat2, treeMax * 4);

      // Dense flowering foreground bushes hugging BOTH curbs!
      const bushMax = 240;
      const bushMat = new THREE.MeshStandardMaterial({
        color: isSakura ? 0x2ca84a : 0x3e9658,
        roughness: 0.78,
        flatShading: true,
      });
      const bushInst = new THREE.InstancedMesh(canopyGeo, bushMat, bushMax);

      let ci = 0;
      let ti = 0;
      let c1i = 0;
      let c2i = 0;
      let bi = 0;

      for (let i = 0; i < N && ci < cliffCount; i += 2) {
        const p = pts[i];
        const side = i % 4 === 0 ? -1 : 1;
        const hash = Math.abs(Math.sin(i * 19.37 + track.themeHue) * 43758.5453) % 1;
        const offsetDist = p.width + 78 + hash * 165;
        const cx = p.x + p.nx * side * offsetDist;
        const cy = p.y + p.ny * side * offsetDist;

        let overlaps = false;
        for (let k = 0; k < N; k += 5) {
          const op = pts[k];
          if ((cx - op.x) ** 2 + (cy - op.y) ** 2 < (op.width + 60) ** 2) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        const rad = 52 + hash * 68;
        const topY = p.z + (hash > 0.35 ? 18 + hash * 82 : -8);
        const height = topY + 230;
        dummy.position.set(cx, topY - height * 0.5, cy);
        dummy.rotation.set(0, hash * Math.PI * 2, 0);
        dummy.scale.set(rad, height, rad * (0.85 + hash * 0.35));
        dummy.updateMatrix();
        cliffInst.setMatrixAt(ci, dummy.matrix);

        dummy.position.set(cx, topY + 4, cy);
        dummy.scale.set(rad * 1.05, 20, rad * (0.88 + hash * 0.35));
        dummy.updateMatrix();
        capInst.setMatrixAt(ci, dummy.matrix);
        ci++;

        // Add lush multi-branch Sakura Blossom Tree leaning gracefully toward the track!
        if (ti + 2 <= treeMax * 2) {
          const tx = cx - p.nx * side * (rad * 0.34);
          const ty = cy - p.ny * side * (rad * 0.34);
          // Main trunk leaning slightly toward road
          dummy.position.set(tx, topY + 20, ty);
          dummy.rotation.set(0, -Math.atan2(p.ny * side, p.nx * side), 0.22);
          dummy.scale.set(1.05, 1.05 + hash * 0.45, 1.05);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(ti++, dummy.matrix);

          // Secondary spreading bough
          dummy.position.set(tx - p.nx * side * 12, topY + 32, ty - p.ny * side * 12);
          dummy.rotation.set(0.25, hash * 6, -0.45);
          dummy.scale.set(0.65, 0.72, 0.65);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(ti++, dummy.matrix);

          // 5 overlapping irregular sakura blossom puffs for full painterly silhouette!
          const puffOffsets: [number, number, number, number][] = [
            [0, 42, 0, 22],
            [-18, 38, 12, 18],
            [17, 36, -11, 17],
            [-12, 48, -14, 15],
            [12, 46, 15, 16],
          ];
          puffOffsets.forEach(([ox, oy, oz, baseR], pIdx) => {
            const ps = (baseR + hash * 7) * (pIdx === 0 ? 1.15 : 0.95);
            dummy.position.set(tx + ox, topY + oy + hash * 6, ty + oz);
            dummy.rotation.set(0, hash * 5 + pIdx, 0);
            dummy.scale.set(ps * 1.25, ps * 0.68, ps * 1.15);
            dummy.updateMatrix();
            if (pIdx % 2 === 0 && c1i < canopyInst1.count) canopyInst1.setMatrixAt(c1i++, dummy.matrix);
            else if (c2i < canopyInst2.count) canopyInst2.setMatrixAt(c2i++, dummy.matrix);
          });
        }
      }

      // Lush roadside emerald bushes & vibrant pink flowering clusters right along BOTH curbs!
      for (let i = 0; i < N && bi < bushMax; i++) {
        const p = pts[i];
        const side = i % 2 === 0 ? -1 : 1;
        const hash = Math.abs(Math.sin(i * 41.13) * 43758.5453) % 1;
        if (hash < 0.22) continue;
        const lat = side * (p.width + 24 + hash * 22);
        const bx = p.x + p.nx * lat;
        const by = p.y + p.ny * lat;
        const bz = getBankedHeight(p, lat);
        dummy.position.set(bx, bz + 5, by);
        dummy.rotation.set(0, hash * 6, 0);
        const bs = 11 + hash * 11;
        dummy.scale.set(bs * 1.35, bs * 0.78, bs * 1.1);
        dummy.updateMatrix();
        bushInst.setMatrixAt(bi++, dummy.matrix);

        if (hash > 0.5 && c1i < canopyInst1.count) {
          dummy.position.set(bx, bz + 12, by);
          dummy.scale.set(bs * 0.95, bs * 0.62, bs * 0.95);
          dummy.updateMatrix();
          canopyInst1.setMatrixAt(c1i++, dummy.matrix);
        }
      }

      cliffInst.count = ci;
      capInst.count = ci;
      trunkInst.count = ti;
      canopyInst1.count = c1i;
      canopyInst2.count = c2i;
      bushInst.count = bi;
      cliffInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      trunkInst.instanceMatrix.needsUpdate = true;
      canopyInst1.instanceMatrix.needsUpdate = true;
      canopyInst2.instanceMatrix.needsUpdate = true;
      bushInst.instanceMatrix.needsUpdate = true;

      group.add(cliffInst, capInst, trunkInst, canopyInst1, canopyInst2, bushInst);

      // B. Ornate White-and-Blue Multi-Arch Viaduct Bridges & Translucent Glowing Crystal Spires in Skyline!
      const bridgeMat = new THREE.MeshStandardMaterial({
        color: isSakura ? 0xf1f5ff : 0xffe4cc,
        roughness: 0.4,
        metalness: 0.15,
      });
      const crystalMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(isSakura ? 0xffbb55 : 0x00f0ff).multiplyScalar(1.45),
        transparent: true,
        opacity: 0.85,
      });
      const waterfallMat = new THREE.MeshBasicMaterial({
        map: this.waterfallTex,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      for (let m = 0; m < 6; m++) {
        const idx = Math.floor(((m + 0.25) / 6) * N);
        const p = pts[idx];
        const side = m % 2 === 0 ? 1 : -1;
        const dist = p.width + 260;
        const mx = p.x + p.nx * side * dist;
        const my = p.y + p.ny * side * dist;

        // Multi-arch scenic viaduct monument
        const viaduct = new THREE.Group();
        viaduct.position.set(mx, p.z - 20, my);
        viaduct.rotation.y = -Math.atan2(p.ty, p.tx);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(280, 14, 24), bridgeMat);
        deck.position.y = 58;
        viaduct.add(deck);
        for (let a = -2; a <= 2; a++) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(16, 175, 22), bridgeMat);
          col.position.set(a * 56, -24, 0);
          viaduct.add(col);
          if (a < 2) {
            const archRing = new THREE.Mesh(new THREE.TorusGeometry(24, 5, 6, 12, Math.PI), bridgeMat);
            archRing.position.set(a * 56 + 28, 34, 0);
            viaduct.add(archRing);
          }
        }
        group.add(viaduct);

        // Glowing Golden/Cyan Energy Crystal Spire towering beside the viaduct!
        const spire = new THREE.Mesh(new THREE.OctahedronGeometry(32, 0), crystalMat);
        spire.scale.set(0.8, 4.8, 0.8);
        spire.position.set(mx + p.tx * 150, p.z + 110, my + p.ty * 150);
        group.add(spire);

        // Cascading Animated Waterfall ribbon for Sakura Sky Canyon!
        if (isSakura) {
          const wf = new THREE.Mesh(new THREE.PlaneGeometry(42, 260), waterfallMat);
          wf.position.set(mx - p.tx * 95, p.z - 60, my - p.ty * 95);
          wf.lookAt(p.x, p.z - 60, p.y);
          group.add(wf);
        }
      }
    } else {
      // C. NEON RAIN NEO-TOKYO — Ultra-Dense Illuminated Cyberpunk Metropolis + Holo Billboards!
      const towerCount = 190;
      const towerGeo = new THREE.BoxGeometry(1, 1, 1);
      const towerMat = new THREE.MeshStandardMaterial({
        map: this.buildingTex,
        roughness: 0.45,
        metalness: 0.45,
      });
      const inst = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
      const spanX = b.maxX - b.minX + 1600;
      const spanY = b.maxY - b.minY + 1600;
      let placed = 0;
      let attempts = 0;
      while (placed < towerCount && attempts < 1100) {
        attempts++;
        const hash1 = Math.abs(Math.sin(attempts * 12.9898) * 43758.5453) % 1;
        const hash2 = Math.abs(Math.sin(attempts * 78.233) * 43758.5453) % 1;
        const tx = b.minX - 800 + hash1 * spanX;
        const ty = b.minY - 800 + hash2 * spanY;

        let tooClose = false;
        for (let i = 0; i < N; i += 4) {
          const p = pts[i];
          if ((tx - p.x) ** 2 + (ty - p.y) ** 2 < 235 * 235) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const tw = 65 + ((attempts * 31) % 95);
        const td = 65 + ((attempts * 47) % 95);
        const th = 260 + ((attempts * 83) % 520);
        dummy.position.set(tx, th * 0.5 - 220, ty);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(tw, th, td);
        dummy.updateMatrix();
        inst.setMatrixAt(placed, dummy.matrix);
        placed++;
      }
      inst.count = placed;
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);

      // Luminous Floating Holographic Neon Billboards along trackside
      const billLabels: [string, string, string][] = [
        ['OVERDRIVE', '#081229', '#00f0ff'],
        ['NITRO GP', '#26081a', '#ff2a78'],
        ['APEX 2099', '#1e1606', '#ffe64d'],
      ];
      for (let i = 0; i < 10; i++) {
        const pt = pts[Math.floor(((i + 0.1) / 10) * N)];
        const side = i % 2 === 0 ? -1 : 1;
        const [txt, bg, fg] = billLabels[i % billLabels.length];
        const bMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(110, 54),
          new THREE.MeshBasicMaterial({
            map: createBillboardTexture(txt, bg, fg),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        );
        const lat = side * (pt.width + 78);
        bMesh.position.set(pt.x + pt.nx * lat, pt.z + 75, pt.y + pt.ny * lat);
        bMesh.rotation.y = -Math.atan2(pt.ty, pt.tx) + side * 0.4;
        group.add(bMesh);
      }
    }
  }

  private createRibbonTrail(colorHex: number): RibbonTrail {
    const verts = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.raceScene.add(mesh);

    const history: THREE.Vector3[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS; i++) history.push(new THREE.Vector3());
    return { mesh, geo, mat, history, initialized: false };
  }

  private createCarRig(car: CarEntity): CarRig {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const scale = car.isBoss ? 1.32 : car.isElite ? 1.12 : 1.0;
    bodyPivot.scale.setScalar(scale);

    const baseColor = new THREE.Color(car.color);
    const accentColor = new THREE.Color(car.accent);

    // Rich high-contrast automotive metallic paint (vivid crimson-red accent for Phantom Blade on bright tracks!)
    const paintColor =
      car.isPlayer && car.chassisId === 'phantom_blade'
        ? new THREE.Color(0xe62e4d)
        : baseColor;
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      emissive: paintColor,
      emissiveIntensity: 0.06,
      metalness: 0.48,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    });
    const chassisDarkMat = new THREE.MeshStandardMaterial({
      color: 0x182032,
      metalness: 0.65,
      roughness: 0.3,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdbe6f2,
      metalness: 0.85,
      roughness: 0.16,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: car.isPlayer ? 0xeef6ff : baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.28,
      metalness: 0.6,
      roughness: 0.2,
    });
    const accentMat = new THREE.MeshBasicMaterial({
      color: accentColor,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1629,
      emissive: accentColor,
      emissiveIntensity: 0.2,
      metalness: 0.85,
      roughness: 0.06,
      clearcoat: 1.0,
    });

    const isHeavy = car.chassisId === 'anvil_breaker' || car.bossId === 'crimson_tyrant';
    const isNeedle = car.chassisId === 'zero_specter' || car.bossId === 'neon_phantom';

    // 1. Sculpted Aerodynamic Curved Fuselage
    const mainPod = new THREE.Mesh(new THREE.SphereGeometry(12, 20, 14), bodyMat);
    mainPod.scale.set(isNeedle ? 1.85 : 1.52, isHeavy ? 0.62 : 0.54, isHeavy ? 0.96 : 0.84);
    mainPod.position.set(1, 7.6, 0);
    mainPod.castShadow = true;
    bodyPivot.add(mainPod);

    // Sleek lower metallic chassis belly
    const lowerDeck = new THREE.Mesh(
      new THREE.CapsuleGeometry(isHeavy ? 8.2 : 6.8, isNeedle ? 22 : 18, 6, 12),
      chassisDarkMat,
    );
    lowerDeck.rotation.z = Math.PI / 2;
    lowerDeck.scale.set(1, 1, 1.15);
    lowerDeck.position.set(1, 4.6, 0);
    lowerDeck.castShadow = true;
    bodyPivot.add(lowerDeck);

    // Curved glossy cockpit bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(7.2, 16, 12), glassMat);
    canopy.scale.set(1.45, 0.72, 0.85);
    canopy.position.set(2.5, 11.4, 0);
    bodyPivot.add(canopy);

    // Chrome side air-intake fenders
    const fenderGeo = new THREE.CapsuleGeometry(2.6, 13, 6, 8);
    fenderGeo.rotateZ(Math.PI / 2);
    const fenderL = new THREE.Mesh(fenderGeo, chromeMat);
    fenderL.position.set(2, 6.2, isHeavy ? -10.2 : -8.8);
    const fenderR = new THREE.Mesh(fenderGeo, chromeMat);
    fenderR.position.set(2, 6.2, isHeavy ? 10.2 : 8.8);
    bodyPivot.add(fenderL, fenderR);

    // Crisp Glowing Rear Reactor Core (focal point without blowing out!)
    const reactorRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, 1.15, 8, 18), chromeMat);
    reactorRing.rotation.y = Math.PI / 2;
    reactorRing.position.set(-16.2, 7.6, 0);
    const reactorCore = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 12, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x00e5ff).multiplyScalar(1.22) }),
    );
    reactorCore.position.set(-16.0, 7.6, 0);
    bodyPivot.add(reactorRing, reactorCore);

    // Curved Sculpted Rear Spoiler Wing
    const wingArc = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.2, 8, 18, Math.PI), bodyMat);
    wingArc.rotation.y = Math.PI / 2;
    wingArc.position.set(-13.5, 9.2, 0);
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.2, 22), trimMat);
    wingBlade.position.set(-15.5, 15.6, 0);
    wingBlade.rotation.z = 0.14;
    bodyPivot.add(wingArc, wingBlade);

    // 4 Illuminated Sci-Fi Hover-Wheel Pods
    const wheelGeo = new THREE.CylinderGeometry(4.6, 4.6, 4.2, 16);
    wheelGeo.rotateX(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f1626, roughness: 0.75 });
    const glowRingGeo = new THREE.TorusGeometry(3.2, 0.7, 8, 16);
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00d9ff).multiplyScalar(1.18),
    });

    const frontWheels: THREE.Object3D[] = [];
    const wheelPositions: [number, number, boolean][] = [
      [11.5, -10.8, true],
      [11.5, 10.8, true],
      [-11.5, -11.4, false],
      [-11.5, 11.4, false],
    ];
    for (const [wx, wz, isFront] of wheelPositions) {
      const wg = new THREE.Group();
      wg.position.set(wx, 4.6, wz);
      const tire = new THREE.Mesh(wheelGeo, wheelMat);
      tire.castShadow = true;
      const hubOuter = new THREE.Mesh(glowRingGeo, glowRingMat);
      hubOuter.position.z = wz > 0 ? 2.2 : -2.2;
      wg.add(tire, hubOuter);
      bodyPivot.add(wg);
      if (isFront) frontWheels.push(wg);
    }

    // Twin Rear Thruster Plume Cones (clean azure translucent glow!)
    const coneGeo = new THREE.ConeGeometry(2.4, 14, 10);
    coneGeo.rotateZ(Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x18c4ff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const flameL = new THREE.Mesh(coneGeo, flameMat);
    flameL.position.set(-21.5, 5.2, -5.6);
    const flameR = new THREE.Mesh(coneGeo, flameMat);
    flameR.position.set(-21.5, 5.2, 5.6);
    bodyPivot.add(flameL, flameR);

    // Rear Tire Drift Spark Cores
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00d9ff).multiplyScalar(1.25),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const sparkL = new THREE.Mesh(this.sphereGeo, sparkMat);
    sparkL.position.set(-14, 3.2, -12.0);
    sparkL.visible = false;
    const sparkR = new THREE.Mesh(this.sphereGeo, sparkMat);
    sparkR.position.set(-14, 3.2, 12.0);
    sparkR.visible = false;
    bodyPivot.add(sparkL, sparkR);

    // Translucent Sonic-Boom Wind Ring around vehicle at high boost speed!
    const sonicRing = new THREE.Mesh(
      new THREE.TorusGeometry(17.5, 0.55, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xa6f2ff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    sonicRing.rotation.y = Math.PI / 2;
    sonicRing.position.set(-4, 8.5, 0);
    sonicRing.visible = false;
    bodyPivot.add(sonicRing);

    // Dynamic Flowing Turquoise Energy Scarf fluttering prominently behind cockpit!
    const scarfVerts = new Float32Array(SCARF_SEGMENTS * 2 * 3);
    const scarfIdx: number[] = [];
    for (let i = 0; i < SCARF_SEGMENTS - 1; i++) {
      const a = i * 2;
      scarfIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const scarfGeo = new THREE.BufferGeometry();
    scarfGeo.setAttribute('position', new THREE.BufferAttribute(scarfVerts, 3));
    scarfGeo.setIndex(scarfIdx);
    const scarfMat = new THREE.MeshBasicMaterial({
      color: car.isPlayer ? 0x10e2cf : accentColor,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });
    const scarfMesh = new THREE.Mesh(scarfGeo, scarfMat);
    scarfMesh.frustumCulled = false;
    bodyPivot.add(scarfMesh);

    // Sleek Roof Auto-Turret (glows brightly when Weapon Charge Prism is active!)
    const turret = new THREE.Group();
    turret.position.set(-2, 14.5, 0);
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.0, 2.2, 10), chromeMat);
    const turretBarrelMat = accentMat;
    const tBarrel = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.6, 2.0), turretBarrelMat);
    tBarrel.position.set(4.8, 0.4, 0);
    turret.add(tBase, tBarrel);
    bodyPivot.add(turret);

    // Kinetic / Energy Shield Sphere
    const shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(26, 16, 12),
      new THREE.MeshBasicMaterial({
        color: car.isPlayer ? 0xff9500 : 0x00f0ff,
        transparent: true,
        opacity: 0.34,
        wireframe: true,
      }),
    );
    shieldMesh.position.y = 8;
    shieldMesh.visible = false;
    bodyPivot.add(shieldMesh);

    // Boss Permanent Aura Ring (pulses brighter in Phase 2, glows amber-gold during Overheat Break!)
    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(24, 30, 24),
      new THREE.MeshBasicMaterial({
        color: baseColor.clone().multiplyScalar(1.3),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 1.6;
    auraRing.visible = car.isBoss;
    bodyPivot.add(auraRing);

    // Boss Sky Beacon Pillar & Floating Cyber Crown Halo (attached to upright root so visible over hills/bends!)
    let bossBeacon: THREE.Mesh | undefined;
    let bossCrown: THREE.Mesh | undefined;
    if (car.isBoss) {
      bossBeacon = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 5.6, 220, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: baseColor.clone().multiplyScalar(1.45),
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      bossBeacon.position.y = 112;
      root.add(bossBeacon);

      bossCrown = new THREE.Mesh(
        new THREE.TorusGeometry(9.5, 1.35, 8, 6),
        new THREE.MeshBasicMaterial({
          color: accentColor.clone().multiplyScalar(1.5),
          transparent: true,
          opacity: 0.92,
        }),
      );
      bossCrown.rotation.x = Math.PI / 2;
      bossCrown.position.y = 28;
      root.add(bossCrown);
    }

    // Grounded Contact Shadow Decal directly on the road!
    const shadowDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(46 * scale, 28 * scale),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    shadowDecal.rotation.x = -Math.PI / 2;
    this.raceScene.add(shadowDecal);

    // Twin 3D Continuous Thruster Energy Ribbon Trails (Player + Boss get full ribbon trails!)
    const trails: RibbonTrail[] = [];
    if (car.isPlayer || car.isBoss) {
      const trCol = car.isPlayer ? 0x16b8ff : baseColor.getHex();
      trails.push(this.createRibbonTrail(trCol), this.createRibbonTrail(trCol));
    }

    this.raceScene.add(root);
    const rig: CarRig = {
      root,
      bodyPivot,
      turret,
      turretBarrelMat,
      frontWheels,
      flames: [flameL, flameR],
      sparks: [sparkL, sparkR],
      reactorCore,
      sonicRing,
      shadowDecal,
      shieldMesh,
      auraRing,
      bossBeacon,
      bossCrown,
      bodyMat,
      trimMat: new THREE.MeshBasicMaterial({ color: baseColor }),
      baseColor: paintColor,
      trails,
      scarfMesh,
      scarfGeo,
      scarfMat,
    };
    this.carRigs.set(car.id, rig);
    return rig;
  }

  private updateRibbonTrail(
    trail: RibbonTrail,
    emitterWorldPos: THREE.Vector3,
    rightX: number,
    rightZ: number,
    width: number,
    colorHex: number,
    visible: boolean,
  ) {
    trail.mesh.visible = visible;
    if (!visible) return;

    if (!trail.initialized) {
      for (let i = 0; i < TRAIL_SEGMENTS; i++) trail.history[i].copy(emitterWorldPos);
      trail.initialized = true;
    } else {
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
        trail.history[i].copy(trail.history[i - 1]);
      }
      trail.history[0].copy(emitterWorldPos);
    }

    const posAttr = trail.geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const pt = trail.history[i];
      const taper = (1 - i / (TRAIL_SEGMENTS - 1)) * width;
      posAttr.setXYZ(i * 2, pt.x - rightX * taper, pt.y, pt.z - rightZ * taper);
      posAttr.setXYZ(i * 2 + 1, pt.x + rightX * taper, pt.y, pt.z + rightZ * taper);
    }
    posAttr.needsUpdate = true;
    trail.mat.color.setHex(colorHex);
  }

  private updateScarf(rig: CarRig, car: CarEntity, time: number) {
    const pos = rig.scarfGeo.attributes.position as THREE.BufferAttribute;
    const speedRatio = Math.min(1.5, car.speed / 380);
    const waveFreq = 12 + speedRatio * 14;
    const len = 16 + speedRatio * 14;

    for (let i = 0; i < SCARF_SEGMENTS; i++) {
      const t = i / (SCARF_SEGMENTS - 1);
      const x = -11 - t * len;
      const swayZ =
        Math.sin(time * waveFreq - t * 4.5) * (1.8 + t * 5.2) -
        car.steerVisual * t * 6.5 -
        car.visualSlipAngle * t * 12;
      const flutterY = 12.8 + Math.cos(time * waveFreq * 0.8 - t * 3.8) * (0.8 + t * 2.2) + t * 1.5;
      const halfW = (1 - t * 0.65) * 2.2;
      pos.setXYZ(i * 2, x, flutterY + halfW * 0.2, swayZ - halfW);
      pos.setXYZ(i * 2 + 1, x, flutterY - halfW * 0.2, swayZ + halfW);
    }
    pos.needsUpdate = true;
  }

  private ensureMineMeshes(engine: RaceEngine) {
    if (!this.trackGroup) return;
    for (const m of engine.track.mines) {
      let mesh = this.mineMeshes.get(m.id);
      if (!mesh) {
        mesh = new THREE.Group();

        // Heavy dark-steel grounded mine body (unmistakably distinct from floating collectible prisms!)
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(m.radius * 0.62, m.radius * 0.82, 7.2, 14),
          new THREE.MeshStandardMaterial({
            color: 0x161922,
            metalness: 0.72,
            roughness: 0.34,
          }),
        );
        body.position.y = 3.8;
        body.castShadow = true;

        // 8 outward crimson-tipped danger spikes around mine rim
        const spikeMat = new THREE.MeshStandardMaterial({
          color: 0x261218,
          emissive: m.isFlame ? 0xff3b00 : 0xff173b,
          emissiveIntensity: 1.5,
          metalness: 0.5,
          roughness: 0.3,
        });
        const spikeGeo = new THREE.ConeGeometry(2.4, 7.8, 6);
        const spikesGroup = new THREE.Group();
        spikesGroup.position.y = 4.6;
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          const sp = new THREE.Mesh(spikeGeo, spikeMat);
          const rDist = m.radius * 0.76;
          sp.position.set(Math.cos(ang) * rDist, 0.8, Math.sin(ang) * rDist);
          sp.rotation.z = -Math.PI * 0.42;
          sp.rotation.y = -ang;
          spikesGroup.add(sp);
        }

        // Top blinking high-intensity crimson LED detonator dome
        const beaconMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(m.isFlame ? 0xff3300 : 0xff1438).multiplyScalar(2.2),
        });
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(5.0, 12, 8), beaconMat);
        beacon.position.y = 8.4;

        // Ground crimson danger disc filling trigger radius
        const dangerFill = new THREE.Mesh(
          this.fireGeo,
          new THREE.MeshBasicMaterial({
            color: m.isFlame ? 0xff2a00 : 0xff1136,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          }),
        );
        dangerFill.scale.setScalar(m.radius + 5);
        dangerFill.position.y = 1.0;

        // Pulsing neon red outer hazard perimeter ring
        const ring = new THREE.Mesh(
          this.ringGeo,
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(m.isFlame ? 0xff3300 : 0xff1a40).multiplyScalar(1.8),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88,
            depthWrite: false,
          }),
        );
        ring.scale.setScalar(m.radius + 6);
        ring.position.y = 1.45;

        mesh.add(body, spikesGroup, beacon, dangerFill, ring);
        mesh.position.set(m.x, m.z, m.y);
        this.trackGroup.add(mesh);
        this.mineMeshes.set(m.id, mesh);
      }
      mesh.visible = m.alive;
      if (m.alive) {
        const pulse = 0.5 + 0.5 * Math.sin(engine.raceTime * 11 + m.id * 1.7);
        const beacon = mesh.children[2] as THREE.Mesh;
        beacon.scale.setScalar(0.85 + pulse * 0.42);
        const ring = mesh.children[4] as THREE.Mesh;
        ring.scale.setScalar(m.radius + 4.5 + pulse * 4.5);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + pulse * 0.4;
      }
    }
  }

  public renderBackgroundAttract(time: number) {
    this.renderer.setClearColor(0x060a16, 1);
    this.renderer.clear();

    const ctx = this.hudCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.38,
      40,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78,
    );
    grad.addColorStop(0, '#132445');
    grad.addColorStop(0.55, '#091020');
    grad.addColorStop(1, '#04070f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const yBase = h * (0.28 + k * 0.24);
      for (let x = -40; x <= w + 40; x += 24) {
        const y =
          yBase +
          Math.sin(x * 0.0045 + time * (0.9 + k * 0.35) + k * 2) * (44 + k * 14) +
          Math.cos(x * 0.009 - time * 0.6) * 18;
        if (x === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        k === 0
          ? 'rgba(0, 240, 255, 0.16)'
          : k === 1
            ? 'rgba(255, 110, 180, 0.14)'
            : 'rgba(255, 195, 60, 0.12)';
      ctx.lineWidth = k === 0 ? 3 : 2;
      ctx.stroke();
    }

    for (let i = 0; i < 18; i++) {
      const seed = i * 97.3;
      const speed = 180 + (i % 5) * 90;
      const sx = ((seed * 41 + time * speed) % (w + 300)) - 150;
      const sy = (seed * 19) % h;
      const len = 60 + (i % 4) * 35;
      const lg = ctx.createLinearGradient(sx - len, sy, sx, sy);
      const c = i % 3 === 0 ? '0, 240, 255' : i % 3 === 1 ? '255, 120, 185' : '255, 210, 60';
      lg.addColorStop(0, `rgba(${c}, 0)`);
      lg.addColorStop(1, `rgba(${c}, 0.38)`);
      ctx.strokeStyle = lg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - len, sy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  public renderRace(engine: RaceEngine, dt = 0.016) {
    if (this.activeTrackRef !== engine.track) {
      this.buildTrackScene(engine);
    }

    const cfg = BIOME_CONFIGS[engine.track.biome];

    // Animate sky clouds, scrolling boost pads, jump ramps, waterfalls & coins
    if (this.skyDome) {
      (this.skyDome.material as THREE.ShaderMaterial).uniforms.uTime.value = engine.raceTime;
      this.skyDome.position.copy(this.camera.position);
    }
    this.boostTex.offset.y = -(engine.raceTime * 2.6) % 1;
    this.rampTex.offset.y = -(engine.raceTime * 3.0) % 1;
    this.waterfallTex.offset.y = (engine.raceTime * 0.9) % 1;

    // Spin floating golden hexagonal coins
    for (const coin of engine.track.coins) {
      const cm = this.coinMeshes.get(coin.id);
      if (!cm) continue;
      cm.visible = !coin.collected;
      if (!coin.collected) {
        cm.rotation.y = engine.raceTime * 3.2 + coin.id * 0.5;
        cm.position.y = coin.z + Math.sin(engine.raceTime * 4.5 + coin.id) * 2.2;
      }
    }

    // Animate Blur / Mario Kart Weapon Charge Prisms
    for (const pod of engine.track.weaponPods) {
      const pg = this.weaponPodMeshes.get(pod.id);
      if (!pg) continue;
      pg.visible = pod.alive;
      if (pod.alive) {
        const hover = Math.sin(engine.raceTime * 4.2 + pod.id * 0.9) * 3.2;
        const core = pg.children[0];
        const cage = pg.children[1];
        const ring = pg.children[2];
        core.position.y = hover;
        core.rotation.y = engine.raceTime * 2.8 + pod.id;
        core.rotation.x = engine.raceTime * 1.6;
        cage.position.y = hover;
        cage.rotation.y = -engine.raceTime * 1.9 + pod.id;
        cage.rotation.z = engine.raceTime * 1.1;
        ring.scale.setScalar(17 + Math.sin(engine.raceTime * 6 + pod.id) * 2.2);
      }
    }

    // Animate Green-Cross Medical Repair Orbs
    for (const rp of engine.track.repairPods) {
      const rg = this.repairPodMeshes.get(rp.id);
      if (!rg) continue;
      rg.visible = rp.alive;
      if (rp.alive) {
        const hover = Math.sin(engine.raceTime * 3.8 + rp.id * 1.3) * 3.0;
        const cross = rg.children[0];
        const orb = rg.children[1];
        const ring = rg.children[2];
        cross.position.y = hover;
        cross.rotation.y = engine.raceTime * 2.6 + rp.id;
        orb.position.y = hover;
        ring.scale.setScalar(18 + Math.sin(engine.raceTime * 5 + rp.id) * 2.4);
      }
    }

    // Update ambient drifting sakura petals / sunset embers / rain around player!
    if (this.ambientPoints) {
      const pos = this.ambientPoints.geometry.attributes.position as THREE.BufferAttribute;
      const count = cfg.ambientParticleCount;
      const px = engine.player.x;
      const py = engine.player.z;
      const pz = engine.player.y;
      const t = engine.raceTime;
      for (let i = 0; i < count; i++) {
        const bx = this.ambientBaseOffsets[i * 3];
        const by = this.ambientBaseOffsets[i * 3 + 1];
        const bz = this.ambientBaseOffsets[i * 3 + 2];
        const fallSpeed = cfg.id === 'neo_tokyo' ? 220 : 28;
        const driftX = cfg.id === 'sakura_canyon' ? Math.sin(t * 1.4 + i) * 32 : 0;
        const yOff = ((by - t * fallSpeed) % 260 + 260) % 260 - 20;
        pos.setXYZ(i, px + bx + driftX, py + yOff, pz + bz);
      }
      pos.needsUpdate = true;
    }

    // Keep real-time Directional Shadow Frustum centered on player for crisp high-contrast shadows!
    const [sdx, sdy, sdz] = cfg.sunDir;
    this.sunLight.position.set(
      engine.player.x + sdx * 650,
      engine.player.z + sdy * 650,
      engine.player.y + sdz * 650,
    );
    this.sunLight.target.position.set(engine.player.x, engine.player.z, engine.player.y);

    // Update Low Laser Tripwires & Mines
    engine.track.laserGates.forEach((gate, idx) => {
      const vis = this.laserVisuals[idx];
      if (!vis) return;
      const cycle = ((engine.raceTime + gate.phase) % gate.period) / gate.period;
      const active = cycle < gate.activeRatio;
      const warning = !active && cycle > 0.78;
      vis.beamGroup.visible = active || warning;
      if (active) {
        vis.coreMat.color.setHex(0xfff0f5).multiplyScalar(1.6);
        vis.coreMat.opacity = 0.96;
        vis.glowMat.color.setHex(0xff174f).multiplyScalar(1.8);
        vis.glowMat.opacity = 0.46 + Math.sin(engine.raceTime * 28) * 0.08;
        vis.emitterMat.emissive.setHex(0xff174f);
        vis.emitterMat.emissiveIntensity = 1.8;
      } else if (warning) {
        vis.coreMat.color.setHex(0xffb800).multiplyScalar(1.3);
        vis.coreMat.opacity = 0.3 + 0.22 * Math.sin(engine.raceTime * 34);
        vis.glowMat.color.setHex(0xff7b00).multiplyScalar(1.1);
        vis.glowMat.opacity = 0.14;
        vis.emitterMat.emissive.setHex(0xffaa00);
        vis.emitterMat.emissiveIntensity = 1.4;
      } else {
        vis.emitterMat.emissive.setHex(0x1e293b);
        vis.emitterMat.emissiveIntensity = 0.35;
      }
    });
    this.ensureMineMeshes(engine);

    // Update 3D Curved Hero Cars + Continuous Ribbon Trails + Flowing Scarves + Sonic Rings!
    for (const car of engine.cars) {
      const rig = this.carRigs.get(car.id);
      if (!rig) continue;
      rig.root.visible = car.alive;
      rig.shadowDecal.visible = car.alive;
      if (!car.alive) {
        for (const tr of rig.trails) tr.mesh.visible = false;
        continue;
      }

      rig.root.position.set(car.x, car.z, car.y);
      rig.bodyPivot.rotation.order = 'YXZ';

      const totalYaw = -(car.angle + car.visualSlipAngle) + car.trickSpin;
      rig.bodyPivot.rotation.y = totalYaw;

      const lean = -car.steerVisual * 0.1 - (car.isDrifting ? car.driftDir * 0.08 : 0);
      rig.bodyPivot.rotation.x = car.roadBank + lean;

      const boostPitch = car.isNitro || car.driftBoostTimer > 0 ? 0.065 : 0;
      const airPitch = car.airborne
        ? Math.max(-0.22, Math.min(0.28, car.vz * 0.0011))
        : Math.atan(car.roadSlope);
      rig.bodyPivot.rotation.z = airPitch + boostPitch;

      // Grounded Contact Shadow Decal on road surface
      const alt = Math.max(0, car.z - car.groundZ);
      const sFade = Math.max(0.15, 1 - alt / 160);
      rig.shadowDecal.position.set(car.x, car.groundZ + 0.65, car.y);
      rig.shadowDecal.rotation.z = car.angle + car.visualSlipAngle;
      rig.shadowDecal.scale.setScalar(sFade);
      (rig.shadowDecal.material as THREE.MeshBasicMaterial).opacity = 0.72 * sFade;

      // Front wheel steering
      for (const fw of rig.frontWheels) {
        fw.rotation.y = -car.steerVisual * 0.45;
      }

      // Roof turret aiming & armed glow feedback
      rig.turret.rotation.y = -(car.turretAngle - (car.angle + car.visualSlipAngle));
      const isArmed = car.weaponActiveTimer > 0 && engine.raceTime >= 4.0;
      if (isArmed) {
        const pulse = 1.2 + Math.sin(engine.raceTime * 16) * 0.25;
        rig.turretBarrelMat.color.setHex(car.isPlayer ? 0xff2a78 : 0xff6b2b).multiplyScalar(pulse);
      } else {
        rig.turretBarrelMat.color.setHex(0x475569);
      }

      // Hit flash & Ghost Phase transparency (crisp warm flash without blinding bloom washout!)
      if (car.hitFlashTimer > 0) {
        rig.bodyMat.emissive.setHex(0xff7040);
        rig.bodyMat.emissiveIntensity = 0.45;
      } else {
        rig.bodyMat.emissive.copy(rig.baseColor);
        rig.bodyMat.emissiveIntensity = car.isBoss && car.bossPhase2 ? 0.35 : 0.06;
      }
      rig.bodyMat.transparent = car.phaseTimer > 0;
      rig.bodyMat.opacity = car.phaseTimer > 0 ? 0.45 : 1.0;

      // Twin exhaust flame cones (vibrant translucent cyan/gold — ZERO whiteout flare!)
      const speedNorm = Math.min(1.4, car.speed / 420);
      const isBoosting = car.isNitro || car.driftBoostTimer > 0;
      const showFlame = car.speed > 90 || isBoosting;
      for (const fl of rig.flames) {
        fl.visible = showFlame;
        if (showFlame) {
          const s = (isBoosting ? 1.2 : 0.55 + speedNorm * 0.4) + Math.random() * 0.25;
          fl.scale.set(s, isBoosting ? 0.92 : 0.72, isBoosting ? 0.92 : 0.72);
          (fl.material as THREE.MeshBasicMaterial).color.setHex(
            car.driftBoostTimer > 0 && !car.isNitro ? 0xffb830 : 0x18c4ff,
          );
        }
      }

      // Subtle translucent sonic-boom wind ring at high boost speeds!
      rig.sonicRing.visible = isBoosting || car.speed > 470;
      if (rig.sonicRing.visible) {
        const pulse = 0.94 + Math.sin(engine.raceTime * 22) * 0.1;
        rig.sonicRing.scale.setScalar(pulse);
      }

      // Update flowing scarf ribbon
      this.updateScarf(rig, car, engine.raceTime);

      // Update Continuous 3D Twin Thruster Ribbon Trails (sleek electric azure — no nuclear white glare!)
      if (rig.trails.length === 2) {
        const heading = car.angle + car.visualSlipAngle;
        const fx = Math.cos(heading);
        const fy = Math.sin(heading);
        const rx = -fy;
        const ry = fx;
        const trailCol =
          car.driftBoostTimer > 0 && !car.isNitro
            ? 0xffb830
            : car.isPlayer
              ? 0x16b8ff
              : rig.baseColor.getHex();
        const trailW = isBoosting ? 3.2 : 2.1;
        const showTrail = car.speed > 120;

        this.tmpV1.set(car.x - fx * 20 - rx * 6.2, car.z + 4.8, car.y - fy * 20 - ry * 6.2);
        this.tmpV2.set(car.x - fx * 20 + rx * 6.2, car.z + 4.8, car.y - fy * 20 + ry * 6.2);
        this.updateRibbonTrail(rig.trails[0], this.tmpV1, rx, ry, trailW, trailCol, showTrail);
        this.updateRibbonTrail(rig.trails[1], this.tmpV2, rx, ry, trailW, trailCol, showTrail);
      }

      // Mario Kart 3-tier rear tire sparks
      const showSparks = car.isDrifting && !car.airborne && car.driftTier >= 1;
      for (const sp of rig.sparks) {
        sp.visible = showSparks;
        if (showSparks) {
          const s = (2.2 + car.driftTier * 1.1) * (0.85 + Math.random() * 0.4);
          sp.scale.setScalar(s);
          const colHex =
            car.driftTier === 3 ? 0xffe64d : car.driftTier === 2 ? 0xff4d2e : 0x00d9ff;
          (sp.material as THREE.MeshBasicMaterial).color.setHex(colHex).multiplyScalar(1.25);
        }
      }

      rig.shieldMesh.visible = car.shieldTimer > 0;
      if (car.shieldTimer > 0) rig.shieldMesh.rotation.y += dt * 3;
      if (car.isBoss) {
        const isOverheat = car.bossOverheatTimer > 0;
        const isTelegraph = car.bossTelegraphTimer > 0;
        const t = engine.raceTime;
        const auraMat = rig.auraRing.material as THREE.MeshBasicMaterial;
        rig.auraRing.visible = true;
        if (isOverheat) {
          auraMat.color.setHex(0xffe64d).multiplyScalar(1.45);
          auraMat.opacity = 0.58 + Math.sin(t * 24) * 0.25;
          rig.auraRing.scale.setScalar(1.12 + Math.sin(t * 16) * 0.14);
        } else if (isTelegraph) {
          auraMat.color.set(car.accent).multiplyScalar(1.7);
          auraMat.opacity = 0.85;
          rig.auraRing.scale.setScalar(1.22 + Math.sin(t * 28) * 0.22);
        } else {
          auraMat.color.copy(rig.baseColor).multiplyScalar(car.bossPhase2 ? 1.55 : 1.25);
          auraMat.opacity = car.bossPhase2 ? 0.78 : 0.48;
          rig.auraRing.scale.setScalar(1 + Math.sin(t * (car.bossPhase2 ? 10 : 5)) * 0.1);
        }

        if (rig.bossBeacon) {
          const bMat = rig.bossBeacon.material as THREE.MeshBasicMaterial;
          if (isOverheat) {
            bMat.color.setHex(0xffe64d).multiplyScalar(1.5);
            bMat.opacity = 0.28 + Math.sin(t * 20) * 0.12;
          } else if (isTelegraph) {
            bMat.color.set(car.accent).multiplyScalar(1.8);
            bMat.opacity = 0.42 + Math.sin(t * 26) * 0.12;
          } else {
            bMat.color.copy(rig.baseColor).multiplyScalar(car.bossPhase2 ? 1.6 : 1.3);
            bMat.opacity = car.bossPhase2 ? 0.28 : 0.2;
          }
          rig.bossBeacon.scale.set(
            isTelegraph ? 1.45 : 1.0,
            1.0,
            isTelegraph ? 1.45 : 1.0,
          );
        }

        if (rig.bossCrown) {
          rig.bossCrown.rotation.z = t * (isOverheat ? 6.5 : isTelegraph ? 8.5 : 2.8);
          rig.bossCrown.position.y = 28 + Math.sin(t * 4.5) * 2.5;
          const cMat = rig.bossCrown.material as THREE.MeshBasicMaterial;
          if (isOverheat) {
            cMat.color.setHex(0xffe64d).multiplyScalar(1.7);
          } else if (isTelegraph) {
            cMat.color.setHex(0xff2a5f).multiplyScalar(1.8);
          } else {
            cMat.color.set(car.accent).multiplyScalar(1.45);
          }
        }
      } else {
        rig.auraRing.visible = false;
      }
    }

    this.syncDynamicPools(engine);
    this.updateChaseCamera(engine, dt);

    // Render with HDR Selective UnrealBloom Composer!
    this.composer.render();

    // Render 2D Tactical Overlay
    this.renderOverlay(engine);
  }

  private syncDynamicPools(engine: RaceEngine) {
    for (let i = 0; i < this.projPool.length; i++) {
      const m = this.projPool[i];
      const p = engine.projectiles[i];
      if (!p) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(p.x, p.z, p.y);
      m.scale.setScalar(p.radius * 0.8);
      (m.material as THREE.MeshBasicMaterial).color.set(p.color).multiplyScalar(1.22);
    }

    let pIdx = 0;
    let rIdx = 0;
    for (const pt of engine.particles) {
      if (pt.ring) {
        if (rIdx >= this.ringPool.length) continue;
        const rm = this.ringPool[rIdx++];
        rm.visible = true;
        const prog = 1 - pt.life / pt.maxLife;
        rm.position.set(pt.x, pt.z + 2, pt.y);
        rm.scale.setScalar(Math.max(8, pt.vx * prog));
        const mat = rm.material as THREE.MeshBasicMaterial;
        mat.color.set(pt.color).multiplyScalar(1.18);
        mat.opacity = Math.max(0, pt.alpha * 0.85);
      } else {
        if (pIdx >= this.particlePool.length) continue;
        const pm = this.particlePool[pIdx++];
        pm.visible = true;
        pm.position.set(pt.x, pt.z + 2.8, pt.y);
        pm.scale.setScalar(pt.size * 0.42);
        const mat = pm.material as THREE.MeshBasicMaterial;
        mat.color.set(pt.color).multiplyScalar(1.12);
        mat.opacity = Math.max(0, pt.alpha * 0.88);
      }
    }
    for (let i = pIdx; i < this.particlePool.length; i++) this.particlePool[i].visible = false;
    for (let i = rIdx; i < this.ringPool.length; i++) this.ringPool[i].visible = false;

    for (let i = 0; i < this.beamPool.length; i++) {
      const line = this.beamPool[i];
      const b = engine.arcBeams[i];
      if (!b) {
        line.visible = false;
        continue;
      }
      line.visible = true;
      const pos = line.geometry.attributes.position as THREE.BufferAttribute;
      const jagged = b.width <= 4;
      for (let k = 0; k < 5; k++) {
        const t = k / 4;
        const j = jagged && k > 0 && k < 4 ? 14 : 0;
        pos.setXYZ(
          k,
          b.x1 + (b.x2 - b.x1) * t + (Math.random() - 0.5) * j,
          b.z1 + (b.z2 - b.z1) * t + (Math.random() - 0.5) * j,
          b.y1 + (b.y2 - b.y1) * t + (Math.random() - 0.5) * j,
        );
      }
      pos.needsUpdate = true;
      const mat = line.material as THREE.LineBasicMaterial;
      mat.color.set(b.color).multiplyScalar(1.3);
      mat.opacity = Math.max(0, b.life / b.maxLife);
    }

    for (let i = 0; i < this.firePool.length; i++) {
      const fm = this.firePool[i];
      const fp = engine.firePatches[i];
      if (!fp) {
        fm.visible = false;
        continue;
      }
      fm.visible = true;
      fm.position.set(fp.x, fp.z + 2.4, fp.y);
      fm.scale.setScalar(fp.radius);
      const mat = fm.material as THREE.MeshBasicMaterial;
      mat.color.set(fp.color).multiplyScalar(1.15);
      mat.opacity = 0.65 * (fp.life / fp.maxLife);
    }

    for (let i = 0; i < this.strikePool.length; i++) {
      const sg = this.strikePool[i];
      const ls = engine.lightningStrikes[i];
      if (!ls) {
        sg.visible = false;
        continue;
      }
      sg.visible = true;
      const prog = 1 - ls.timer / ls.maxTimer;
      sg.position.set(ls.x, ls.z + 1.5, ls.y);
      sg.children[0].scale.setScalar(ls.radius);
      sg.children[1].scale.set(
        ls.radius * (0.3 + prog * 0.7),
        1,
        ls.radius * (0.3 + prog * 0.7),
      );
    }

    for (let i = 0; i < this.pickupPool.length; i++) {
      const pm = this.pickupPool[i];
      const orb = engine.pickups[i];
      if (!orb) {
        pm.visible = false;
        continue;
      }
      pm.visible = true;
      const hover = Math.sin(engine.raceTime * 5 + i) * 3.2;
      pm.position.set(orb.x, orb.z + 14, orb.y);
      pm.children[0].position.y = hover;
      pm.children[0].rotation.y = engine.raceTime * 3.0;
      pm.children[1].position.y = hover;
    }

    // 3D Expanding Fireball & Smoke Explosion Blasts
    for (let i = 0; i < this.explosionPool.length; i++) {
      const eg = this.explosionPool[i];
      const ex = engine.explosions[i];
      if (!ex) {
        eg.visible = false;
        continue;
      }
      eg.visible = true;
      const t = 1 - Math.max(0, ex.life / ex.maxLife); // 0 -> 1
      const easeOut = 1 - Math.pow(1 - t, 3);
      const coreMesh = eg.children[0] as THREE.Mesh;
      const fireMesh = eg.children[1] as THREE.Mesh;
      const smokeMesh = eg.children[2] as THREE.Mesh;

      eg.position.set(ex.x, ex.z + 10 + t * 18, ex.y);

      // Blinding white-yellow flash core spikes immediately then collapses
      const coreScale = Math.max(0.01, ex.maxRadius * 0.62 * Math.sin(Math.min(1, t * 2.2) * Math.PI));
      coreMesh.scale.setScalar(coreScale);
      (coreMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 2.1);

      // Fiery orange-red blast fireball expands rapidly and fades
      const fireScale = Math.max(0.01, ex.maxRadius * (0.28 + easeOut * 0.85));
      fireMesh.scale.set(fireScale, fireScale * 0.85, fireScale);
      const fireMat = fireMesh.material as THREE.MeshBasicMaterial;
      fireMat.color.set(ex.color).multiplyScalar(1.7);
      fireMat.opacity = Math.max(0, (1 - t) * 0.9);

      // Expanding dark smoke cloud lingers slightly longer and rises
      const smokeScale = Math.max(0.01, ex.maxRadius * (0.35 + easeOut * 1.15));
      smokeMesh.position.y = t * 14;
      smokeMesh.scale.set(smokeScale, smokeScale * 0.78, smokeScale);
      (smokeMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.55);
    }
  }

  private updateChaseCamera(engine: RaceEngine, dt: number) {
    const p = engine.player;
    const speedRatio = Math.min(1.4, p.speed / Math.max(1, p.topSpeed));

    if (!this.camInitialized) {
      this.camYaw = p.angle;
      const fx = Math.cos(p.angle);
      const fy = Math.sin(p.angle);
      this.camPos.set(p.x - fx * 108, p.z + 48, p.y - fy * 108);
      this.camLook.set(p.x + fx * 100, p.z + 18, p.y + fy * 100);
      this.camInitialized = true;
    }

    const yawDiff = wrapAngle(p.angle - this.camYaw);
    const yawSmooth = 1 - Math.exp(-(p.isDrifting ? 6.0 : 8.8) * dt);
    this.camYaw = wrapAngle(this.camYaw + yawDiff * yawSmooth);

    const countdownOffset = engine.countdown > 0 ? (engine.countdown / 2.6) * 0.36 : 0;
    const viewYaw = this.camYaw + countdownOffset;

    const fx = Math.cos(viewYaw);
    const fy = Math.sin(viewYaw);
    const aspect = this.camera.aspect || 1.77;
    const portraitFactor = Math.max(0, Math.min(1, (1.15 - aspect) / 0.65));
    const boostPull = p.isNitro ? 14 : p.driftBoostTimer > 0 ? 9 : 0;
    const dist = 94 + speedRatio * 12 + boostPull + portraitFactor * 22;
    // Dynamic crest elevation tracking: lifts slightly on downhill crests for dramatic arcade sightlines!
    const crestLift = Math.max(-8, Math.min(20, -p.roadSlope * 65));
    const height = 40 + speedRatio * 4 + (p.airborne ? 6 : 0) + crestLift + portraitFactor * 10;

    const shakeX = (Math.random() - 0.5) * engine.shakeAmount * 0.4;
    const shakeY = (Math.random() - 0.5) * engine.shakeAmount * 0.4;

    const desiredPosX = p.x - fx * dist + shakeX;
    const desiredPosY = Math.max(p.groundZ + 18, p.z + height) + shakeY;
    const desiredPosZ = p.y - fy * dist;

    const posSmooth = 1 - Math.exp(-12 * dt);
    this.camPos.x += (desiredPosX - this.camPos.x) * posSmooth;
    this.camPos.y += (desiredPosY - this.camPos.y) * posSmooth;
    this.camPos.z += (desiredPosZ - this.camPos.z) * posSmooth;

    const lookFwd = 105 + portraitFactor * 16;
    const desiredLookX = p.x + Math.cos(p.angle) * lookFwd;
    const desiredLookY = p.z + 15 + p.roadSlope * 62;
    const desiredLookZ = p.y + Math.sin(p.angle) * lookFwd;

    const lookSmooth = 1 - Math.exp(-15 * dt);
    this.camLook.x += (desiredLookX - this.camLook.x) * lookSmooth;
    this.camLook.y += (desiredLookY - this.camLook.y) * lookSmooth;
    this.camLook.z += (desiredLookZ - this.camLook.z) * lookSmooth;

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Subtle cinematic banking roll matching road cant!
    const targetRoll = -p.roadBank * 0.24 - (p.isDrifting ? p.driftDir * 0.03 : 0);
    this.camRoll += (targetRoll - this.camRoll) * Math.min(1, dt * 6);
    this.camera.rotateZ(this.camRoll);

    const baseFov = 63 + portraitFactor * 20;
    const targetFov =
      baseFov +
      speedRatio * 7 +
      (p.isNitro ? 10 : 0) +
      (p.driftBoostTimer > 0 ? 7 : 0);
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 7);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private projectWorld(
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
  ): { x: number; y: number; visible: boolean } {
    this.projVec.set(wx, wz, wy);
    this.projVec.project(this.camera);
    const visible = this.projVec.z >= -1 && this.projVec.z <= 1;
    return {
      x: (this.projVec.x * 0.5 + 0.5) * w,
      y: (-this.projVec.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  private renderOverlay(engine: RaceEngine) {
    const ctx = this.hudCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const p = engine.player;

    const isMobileUi = document.body.classList.contains('is-mobile-layout');
    const isPortrait = h > w;

    if (p.isNitro || p.driftBoostTimer > 0) {
      this.drawSpeedLines(ctx, w, h, p.isNitro ? '#00f0ff' : '#ffe64d', engine.raceTime);
    }

    if (engine.activeMutators.includes('emp_rain')) {
      this.drawRainOverlay(ctx, w, h, engine.raceTime);
    }

    this.drawDamageFeedbackOverlay(ctx, engine, w, h);

    // Crisp nearby mine hazard warning badge so mines ahead are never mistaken for pickups
    if (p.alive) {
      const fx = Math.cos(p.angle);
      const fy = Math.sin(p.angle);
      for (const m of engine.track.mines) {
        if (!m.alive) continue;
        const dx = m.x - p.x;
        const dy = m.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 390 || dist < 18) continue;
        const fwd = dx * fx + dy * fy;
        if (fwd < 25) continue;
        const scr = this.projectWorld(m.x, m.y, m.z + 24, w, h);
        if (!scr.visible || scr.x < 10 || scr.x > w - 10 || scr.y < 10 || scr.y > h - 10) continue;
        const alpha = Math.min(1, (390 - dist) / 140);
        const pulse = 0.8 + 0.2 * Math.sin(engine.raceTime * 14 + m.id);
        ctx.save();
        ctx.globalAlpha = alpha * pulse;
        ctx.translate(scr.x, scr.y);
        // Red warning triangle
        ctx.fillStyle = '#ff173b';
        ctx.strokeStyle = '#090b14';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(11, 5);
        ctx.lineTo(-11, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('!', 0, 2);
        ctx.fillStyle = '#050814';
        ctx.fillText('地雷', 1, 16);
        ctx.fillStyle = '#ff4d6d';
        ctx.fillText('地雷', 0, 15);
        ctx.restore();
      }

      // Upcoming low laser tripwire jump prompt
      for (const gate of engine.track.laserGates) {
        const cycle = ((engine.raceTime + gate.phase) % gate.period) / gate.period;
        const active = cycle < gate.activeRatio;
        const warning = !active && cycle > 0.78;
        if (!active && !warning) continue;
        const mx = (gate.x1 + gate.x2) * 0.5;
        const my = (gate.y1 + gate.y2) * 0.5;
        const mz = (gate.z1 + gate.z2) * 0.5;
        const dx = mx - p.x;
        const dy = my - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 440 || dist < 14) continue;
        const fwd = dx * fx + dy * fy;
        if (fwd < 18) continue;
        const scr = this.projectWorld(mx, my, mz + 22, w, h);
        if (!scr.visible || scr.x < 40 || scr.x > w - 40 || scr.y < 20 || scr.y > h - 20) continue;

        const alpha = Math.min(1, (440 - dist) / 140);
        const bob = Math.sin(engine.raceTime * 12) * 3.5;
        const label = isMobileUi
          ? active
            ? '⬆️ 点【漂移】跳过激光'
            : '⚡ 激光将激活 · 点【漂移】跳'
          : active
            ? '⬆️ [Space] 跳过激光'
            : '⚡ 激光即将激活 · [Space] 跳';
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(scr.x, scr.y + bob);
        ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
        const tw = ctx.measureText(label).width;
        const pw = tw + 18;
        const ph = 24;
        ctx.fillStyle = active ? 'rgba(34, 6, 18, 0.88)' : 'rgba(36, 22, 4, 0.86)';
        ctx.strokeStyle = active ? '#ff2a5f' : '#ffaa00';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 12);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = active ? '#fff0f5' : '#fde68a';
        ctx.fillText(label, 0, 0.5);
        ctx.restore();
      }
    }

    if (engine.playerBossSlipstream && !p.isNitro && p.driftBoostTimer <= 0) {
      this.drawSpeedLines(ctx, w, h, '#38bdf8', engine.raceTime);
    }

    // 3D-Projected Enemy HP Bars, Target Lock-On Reticle & Always-On Boss Tracker
    for (const car of engine.cars) {
      if (car.isPlayer || !car.alive) continue;
      const dist = Math.hypot(car.x - p.x, car.y - p.y);
      if (!car.isBoss && dist > 950) continue;

      const scr = this.projectWorld(car.x, car.y, car.z + 25, w, h);
      const onScreen =
        scr.visible && scr.x >= 44 && scr.x <= w - 44 && scr.y >= 52 && scr.y <= h - 52;

      if (car.isBoss && !onScreen) {
        // Bulletproof camera-local-space offscreen directional Boss tracker pill!
        const camLocal = this.tmpV1
          .set(car.x, car.z + 25, car.y)
          .applyMatrix4(this.camera.matrixWorldInverse);
        let vx = camLocal.x;
        let vy = -camLocal.y;
        if (camLocal.z >= 0) {
          // Behind camera: push toward lower/side edge so player knows Boss is behind or beside
          vy = Math.max(vy, 45);
        }
        const vLen = Math.hypot(vx, vy) || 1;
        vx /= vLen;
        vy /= vLen;
        const padX = isMobileUi ? 68 : 92;
        const topPad = isMobileUi ? 96 : 108;
        const botPad = isMobileUi ? (isPortrait ? 248 : 148) : 118;
        const halfW = Math.max(40, w * 0.5 - padX);
        const halfH = Math.max(40, h * 0.5 - Math.max(topPad, botPad));
        const scaleEdge = Math.min(
          halfW / Math.max(0.001, Math.abs(vx)),
          halfH / Math.max(0.001, Math.abs(vy)),
        );
        const ex = Math.max(padX, Math.min(w - padX, w * 0.5 + vx * scaleEdge));
        const ey = Math.max(topPad, Math.min(h - botPad, h * 0.5 + vy * scaleEdge));
        const ang = Math.atan2(vy, vx);
        const gapM = engine.bossGapMeters;
        const gapText =
          gapM > 4 ? `前方 ${gapM}M` : gapM < -4 ? `后方 ${Math.abs(gapM)}M` : `${Math.round(dist / 10)}M`;
        const isBreak = car.bossOverheatTimer > 0;
        const isTele = car.bossTelegraphTimer > 0;
        const accent = isBreak ? '#ffe64d' : isTele ? '#ff2a5f' : car.color;
        const tagText = isBreak
          ? `💥 ${car.name} 破防 · ${gapText}`
          : isTele
            ? `⚠️ ${car.name} 蓄力 · ${gapText}`
            : `👑 ${car.name} · ${gapText}`;

        ctx.save();
        ctx.translate(ex, ey);
        // Directional chevron pointing straight toward Boss
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(10, -7);
        ctx.lineTo(10, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
        const tw = ctx.measureText(tagText).width;
        const pw = tw + 16;
        const ph = 22;
        ctx.fillStyle = 'rgba(7, 11, 24, 0.88)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 11);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(tagText, 0, 0.5);
        ctx.restore();
        continue;
      }

      if (!scr.visible || scr.x < -60 || scr.x > w + 60 || scr.y < -60 || scr.y > h + 60) continue;

      const isLocked = p.lockedTargetId === car.id;
      const playerArmed = p.weaponActiveTimer > 0 && engine.raceTime >= 4.0;
      const barW = car.isBoss ? 82 : 48;
      const barH = car.isBoss ? 6.5 : 4.5;
      const hpRatio = Math.max(0, car.hp / car.maxHp);
      ctx.fillStyle = 'rgba(5, 8, 18, 0.85)';
      ctx.fillRect(scr.x - barW * 0.5, scr.y - 16, barW, barH);
      ctx.fillStyle =
        car.isBoss && car.bossOverheatTimer > 0
          ? '#ffe64d'
          : car.isBoss
            ? car.color
            : hpRatio > 0.4
              ? '#ff3b7f'
              : '#ff9500';
      ctx.fillRect(scr.x - barW * 0.5, scr.y - 16, barW * hpRatio, barH);

      if (car.shield > 0) {
        const shieldMax = car.isBoss ? 80 : car.isElite ? 70 : 55;
        const shRatio = Math.max(0, Math.min(1, car.shield / shieldMax));
        ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
        ctx.fillRect(scr.x - barW * 0.5, scr.y - 21, barW, 3.5);
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(scr.x - barW * 0.5, scr.y - 21, barW * shRatio, 3.5);
      }

      if (car.isBoss || car.isElite || isLocked) {
        const nameY = car.shield > 0 ? scr.y - 26 : scr.y - 21;
        const label = car.isBoss ? `👑 ${car.name} · ${Math.round(dist / 10)}M` : car.name;
        ctx.font = car.isBoss
          ? '900 12px "Segoe UI", system-ui, sans-serif'
          : '800 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#050814';
        ctx.fillText(label, scr.x + 1, nameY + 1);
        ctx.fillStyle = isLocked ? (playerArmed ? '#ff2a78' : '#e2e8f0') : car.color;
        ctx.fillText(label, scr.x, nameY);

        if (car.isBoss && (car.bossOverheatTimer > 0 || car.bossTelegraphTimer > 0)) {
          const badgeTxt =
            car.bossOverheatTimer > 0
              ? `💥 过热破防 +40% 伤 (${car.bossOverheatTimer.toFixed(1)}s)`
              : `⚠️ ${car.bossTelegraphLabel || '大招蓄力！'}`;
          const badgeCol = car.bossOverheatTimer > 0 ? '#ffe64d' : '#ff2a5f';
          ctx.save();
          ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
          const bw = ctx.measureText(badgeTxt).width + 14;
          const by = nameY - 20;
          ctx.fillStyle = 'rgba(8, 12, 24, 0.88)';
          ctx.strokeStyle = badgeCol;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(scr.x - bw * 0.5, by - 10, bw, 20, 10);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = badgeCol;
          ctx.fillText(badgeTxt, scr.x, by + 0.5);
          ctx.restore();
        }
      }

      if (isLocked) {
        const centerScr = this.projectWorld(car.x, car.y, car.z + 10, w, h);
        const r = Math.max(18, Math.min(44, 7200 / Math.max(120, dist)));
        const pulse = playerArmed ? 1 + Math.sin(engine.raceTime * 16) * 0.09 : 1;
        ctx.save();
        ctx.translate(centerScr.x, centerScr.y);
        ctx.strokeStyle = playerArmed ? '#ff2a78' : 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = playerArmed ? 2.8 : 1.8;
        if (!playerArmed) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        const br = r * pulse;
        const cLen = br * 0.42;
        ctx.moveTo(-br, -br + cLen); ctx.lineTo(-br, -br); ctx.lineTo(-br + cLen, -br);
        ctx.moveTo(br - cLen, -br); ctx.lineTo(br, -br); ctx.lineTo(br, -br + cLen);
        ctx.moveTo(br, br - cLen); ctx.lineTo(br, br); ctx.lineTo(br - cLen, br);
        ctx.moveTo(-br + cLen, br); ctx.lineTo(-br, br); ctx.lineTo(-br, br - cLen);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = '800 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        const lockLabel = playerArmed
          ? `LOCK · ARMED ${Math.round(dist / 10)}M`
          : engine.raceTime < 4.0
            ? 'LOCK · 停火保护'
            : 'LOCK · 待机';
        ctx.fillStyle = '#050814';
        ctx.fillText(lockLabel, 1, br + 14);
        ctx.fillStyle = playerArmed ? '#ff2a78' : 'rgba(226, 232, 240, 0.85)';
        ctx.fillText(lockLabel, 0, br + 13);
        ctx.restore();
      }
    }

    // Floating Combat / Drift / Trick Callouts
    for (const ft of engine.floatingTexts) {
      const scr = this.projectWorld(ft.x, ft.y, ft.z, w, h);
      if (!scr.visible) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      const scaleMul = isMobileUi ? 0.84 : 1;
      ctx.font = `italic 900 ${Math.round(18 * ft.scale * scaleMul)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05070e';
      ctx.fillText(ft.text, scr.x + 2, scr.y + 2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, scr.x, scr.y);
      ctx.restore();
    }

    this.drawRearThreatRadar(ctx, engine, w, h, isMobileUi, isPortrait);

    // Mario Kart Drift Charge Bar (stacked cleanly above bottom-center Hull Dock & Rear Radar)
    if (p.alive && p.isDrifting) {
      const barW = isMobileUi ? 132 : 148;
      const bx = w * 0.5 - barW * 0.5;
      const by = isMobileUi ? (isPortrait ? h - 268 : h - 108) : h - 122;
      const prog = Math.min(1, p.driftCharge / 2.5);
      const col =
        p.driftTier === 3
          ? '#ffe64d'
          : p.driftTier === 2
            ? '#ff5522'
            : p.driftTier === 1
              ? '#00f0ff'
              : '#cbd5e1';
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 22, 0.85)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx - 4, by - 4, barW + 8, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, barW * prog, 10);
      ctx.font = 'italic 900 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05070e';
      const tierTxt =
        p.driftTier === 3
          ? 'ULTRA OVERDRIVE!'
          : p.driftTier === 2
            ? 'SUPER MINI-TURBO'
            : p.driftTier === 1
              ? 'MINI-TURBO READY'
              : 'DRIFT CHARGING...';
      ctx.fillText(tierTxt, w * 0.5 + 1, by - 8);
      ctx.fillStyle = col;
      ctx.fillText(tierTxt, w * 0.5, by - 9);
      ctx.restore();
    }

    if (p.alive && p.wrongWay) {
      ctx.save();
      const wwText = isMobileUi
        ? '⚠️ 逆行 // 点左侧【回正】复位'
        : '⚠️ 逆行 // WRONG WAY（按 R 一键回正）';
      const wwSize = isMobileUi ? Math.max(16, Math.min(22, Math.floor(w * 0.05))) : 28;
      ctx.font = `italic 900 ${wwSize}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05070e';
      ctx.fillText(wwText, w * 0.5 + 2, h * 0.24 + 2);
      ctx.fillStyle = '#ff2a5f';
      ctx.fillText(wwText, w * 0.5, h * 0.24);
      ctx.restore();
    }

    this.drawMinimap(ctx, engine, w, h, isMobileUi, isPortrait);
  }

  private drawDamageFeedbackOverlay(
    ctx: CanvasRenderingContext2D,
    engine: RaceEngine,
    w: number,
    h: number,
  ) {
    const p = engine.player;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const innerR = Math.min(w, h) * 0.3;
    const outerR = Math.hypot(cx, cy) * 1.05;

    // 1. Low-HP persistent crimson heartbeat vignette (< 35% HP)
    const hpRatio = p.alive ? Math.max(0, p.hp / Math.max(1, p.maxHp)) : 0;
    if (p.alive && hpRatio < 0.35) {
      const danger = (0.35 - hpRatio) / 0.35; // 0..1
      const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.001 * (4.8 + danger * 5.2));
      const alpha = (0.14 + danger * 0.28) * pulse;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, innerR * 0.9, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(255, 24, 68, 0)');
      grad.addColorStop(0.68, `rgba(255, 24, 68, ${(alpha * 0.32).toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 18, 56, ${alpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 2. Instant damage hit crimson flash + crisp inner perimeter rim
    if (engine.playerDamageFlash > 0.01) {
      const f = engine.playerDamageFlash;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, innerR * 0.78, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(255, 20, 60, 0)');
      grad.addColorStop(0.62, `rgba(255, 20, 60, ${(f * 0.22).toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 16, 56, ${(f * 0.62).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = `rgba(255, 42, 95, ${(f * 0.85).toFixed(3)})`;
      ctx.lineWidth = 4 + f * 6;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.restore();
    }

    // 3. Shield absorption cyan edge shimmer
    if (engine.playerShieldFlash > 0.01) {
      const f = engine.playerShieldFlash;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(0, 240, 255, 0)');
      grad.addColorStop(1, `rgba(0, 240, 255, ${(f * 0.34).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 4. Heal emerald edge glow
    if (engine.playerHealFlash > 0.01) {
      const f = engine.playerHealFlash;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(57, 255, 158, 0)');
      grad.addColorStop(1, `rgba(57, 255, 158, ${(f * 0.24).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 5. Directional damage arcs oriented relative to player heading
    if (p.alive && engine.damageIndicators.length > 0) {
      const fx = Math.cos(p.angle);
      const fy = Math.sin(p.angle);
      const rx = -fy;
      const ry = fx;
      const ringR = Math.min(w, h) * 0.22;
      const ringCy = h * 0.52;

      for (const ind of engine.damageIndicators) {
        const dx = ind.originX - p.x;
        const dy = ind.originY - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) continue;
        const fwd = dx * fx + dy * fy;
        const right = dx * rx + dy * ry;
        const screenAngle = Math.atan2(-fwd, right);
        const alpha = Math.min(1, (ind.life / ind.maxLife) * 1.25) * (0.65 + ind.intensity * 0.35);
        const arcSpan = 0.26 + ind.intensity * 0.14;

        ctx.save();
        ctx.translate(cx, ringCy);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ind.color;
        ctx.shadowColor = ind.color;
        ctx.shadowBlur = 14;
        ctx.lineCap = 'round';
        ctx.lineWidth = 4 + ind.intensity * 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, screenAngle - arcSpan, screenAngle + arcSpan);
        ctx.stroke();

        // Outward directional chevron pointer
        const tipR = ringR + 14;
        const baseR = ringR + 3;
        const tx = Math.cos(screenAngle) * tipR;
        const ty = Math.sin(screenAngle) * tipR;
        const lx = Math.cos(screenAngle - 0.08) * baseR;
        const ly = Math.sin(screenAngle - 0.08) * baseR;
        const rx2 = Math.cos(screenAngle + 0.08) * baseR;
        const ry2 = Math.sin(screenAngle + 0.08) * baseR;
        ctx.fillStyle = ind.color;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(lx, ly);
        ctx.lineTo(rx2, ry2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private drawRearThreatRadar(
    ctx: CanvasRenderingContext2D,
    engine: RaceEngine,
    w: number,
    h: number,
    isMobileUi = false,
    isPortrait = false,
  ) {
    const p = engine.player;
    if (!p.alive) return;
    const fx = Math.cos(p.angle);
    const fy = Math.sin(p.angle);
    const rx = -fy;
    const ry = fx;

    for (const car of engine.cars) {
      if (car.isPlayer || car.isBoss || !car.alive) continue;
      const dx = car.x - p.x;
      const dy = car.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 340 || dist < 10) continue;
      const fwdDot = (dx * fx + dy * fy) / dist;
      if (fwdDot > -0.15) continue;

      const sideDot = (dx * rx + dy * ry) / dist;
      const spread = isMobileUi ? (isPortrait ? Math.min(132, w * 0.34) : Math.min(180, w * 0.24)) : Math.min(260, w * 0.28);
      const ix = w * 0.5 + sideDot * spread;
      const iy = isMobileUi ? (isPortrait ? h - 242 : h - 84) : h - 88;
      const urgency = 1 - dist / 340;

      ctx.save();
      ctx.translate(ix, iy);
      ctx.fillStyle = '#ff6b2b';
      ctx.globalAlpha = 0.6 + urgency * 0.4;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(-12, -6);
      ctx.lineTo(12, -6);
      ctx.closePath();
      ctx.fill();
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`后方 ${Math.round(dist / 10)}M`, 0, -10);
      ctx.restore();
    }
  }

  private drawSpeedLines(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    color: string,
    time: number,
  ) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.36,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.66,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(
      1,
      color === '#00f0ff'
        ? 'rgba(0, 240, 255, 0.22)'
        : color === '#38bdf8'
          ? 'rgba(56, 189, 248, 0.16)'
          : 'rgba(255, 230, 77, 0.2)',
    );
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.42;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.hypot(cx, cy);
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + Math.sin(time * 24 + i) * 0.03;
      const r1 = maxR * (0.64 + ((time * 3.8 + i * 0.17) % 0.18));
      const r2 = maxR;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRainOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 225, 255, 0.24)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 48; i++) {
      const rx = ((i * 197 + time * 440) % (w + 100)) - 50;
      const ry = ((i * 131 + time * 900) % (h + 100)) - 50;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 10, ry + 26);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawMinimap(
    ctx: CanvasRenderingContext2D,
    engine: RaceEngine,
    w: number,
    h: number,
    isMobileUi = false,
    isPortrait = false,
  ) {
    let mapSize = Math.min(148, Math.max(114, w * 0.125));
    let ox = w - mapSize - 18;
    let oy = h - mapSize - 74; // sits cleanly above the bold italic arcade speedometer on desktop

    if (isMobileUi) {
      mapSize = isPortrait ? Math.min(82, Math.max(68, w * 0.2)) : Math.min(88, Math.max(72, h * 0.22));
      const topRightEl = document.querySelector('#hud-layer .hud-top-right') as HTMLElement | null;
      if (topRightEl) {
        const rect = topRightEl.getBoundingClientRect();
        ox = Math.max(8, Math.min(w - mapSize - 8, rect.right - mapSize));
        oy = Math.max(48, rect.bottom + 6);
      } else {
        ox = w - mapSize - 10;
        oy = 54;
      }
    }

    const b = engine.track.bounds;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanY = Math.max(1, b.maxY - b.minY);
    const scale = (mapSize - (isMobileUi ? 14 : 22)) / Math.max(spanX, spanY);
    const cx = ox + mapSize * 0.5;
    const cy = oy + mapSize * 0.5;
    const midX = (b.minX + b.maxX) * 0.5;
    const midY = (b.minY + b.maxY) * 0.5;

    const toMini = (x: number, y: number) => ({
      x: cx + (x - midX) * scale,
      y: cy + (y - midY) * scale,
    });

    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 24, 0.72)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(ox, oy, mapSize, mapSize, 10);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    engine.track.points.forEach((p, idx) => {
      const mp = toMini(p.x, p.y);
      if (idx === 0) ctx.moveTo(mp.x, mp.y);
      else ctx.lineTo(mp.x, mp.y);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 170, 0, 0.72)';
    ctx.lineWidth = 2;
    for (const sc of engine.track.shortcuts) {
      const a = toMini(sc.points[0].x, sc.points[0].y);
      const e = toMini(sc.points[sc.points.length - 1].x, sc.points[sc.points.length - 1].y);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
    }

    // Laser tripwire crossbars on minimap
    ctx.lineWidth = 2.4;
    for (const gate of engine.track.laserGates) {
      const cycle = ((engine.raceTime + gate.phase) % gate.period) / gate.period;
      const active = cycle < gate.activeRatio;
      const warning = !active && cycle > 0.78;
      ctx.strokeStyle = active ? '#ff2a5f' : warning ? '#ffaa00' : 'rgba(255, 42, 95, 0.3)';
      const a = toMini(gate.x1, gate.y1);
      const bPt = toMini(gate.x2, gate.y2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(bPt.x, bPt.y);
      ctx.stroke();
    }

    const sPt = toMini(engine.track.points[0].x, engine.track.points[0].y);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sPt.x - 3, sPt.y - 3, 6, 6);

    ctx.fillStyle = '#ff2a78';
    for (const pod of engine.track.weaponPods) {
      if (!pod.alive) continue;
      const mp = toMini(pod.x, pod.y);
      ctx.fillRect(mp.x - 1.5, mp.y - 1.5, 3, 3);
    }

    // Mines as crisp dark-red hazard dots on minimap
    ctx.fillStyle = '#ff1e3c';
    for (const m of engine.track.mines) {
      if (!m.alive) continue;
      const mp = toMini(m.x, m.y);
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Green-Cross Repair Orbs as unmistakable green '+' icons on minimap
    ctx.fillStyle = '#39ff9e';
    for (const rp of engine.track.repairPods) {
      if (!rp.alive) continue;
      const mp = toMini(rp.x, rp.y);
      ctx.fillRect(mp.x - 3.5, mp.y - 1.2, 7, 2.4);
      ctx.fillRect(mp.x - 1.2, mp.y - 3.5, 2.4, 7);
    }
    for (const orb of engine.pickups) {
      if (orb.kind !== 'repair') continue;
      const mp = toMini(orb.x, orb.y);
      ctx.fillRect(mp.x - 3.5, mp.y - 1.2, 7, 2.4);
      ctx.fillRect(mp.x - 1.2, mp.y - 3.5, 2.4, 7);
    }

    for (const car of engine.cars) {
      if (!car.alive) continue;
      const mp = toMini(car.x, car.y);
      ctx.fillStyle = car.isPlayer ? '#00f0ff' : car.isBoss ? '#ff2a5f' : '#ff9500';
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, car.isPlayer ? 4.8 : car.isBoss ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
