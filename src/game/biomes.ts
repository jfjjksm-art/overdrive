import * as THREE from 'three';
import { BiomeId } from '../types';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  code: string;
  badgeColor: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  cloudColor: string;
  cloudTint: string;
  sunDir: [number, number, number];
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunLightColor: number;
  sunLightIntensity: number;
  rimLightColor: number;
  rimLightIntensity: number;
  roadBase: string;
  roadLane: string;
  roadDash: string;
  roadSideLine: string;
  curbLeftColor: number;
  curbRightColor: number;
  railLeftColor: number;
  railRightColor: number;
  roadRoughness: number;
  roadMetalness: number;
  roadClearcoat: number;
  roadEnvIntensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  ambientParticleColor: number;
  ambientParticleCount: number;
  abyssColor: number;
}

export const BIOME_CONFIGS: Record<BiomeId, BiomeConfig> = {
  sakura_canyon: {
    id: 'sakura_canyon',
    name: '樱花浮空峡谷',
    code: 'SAKURA SKY CANYON',
    badgeColor: '#ff7eb6',
    skyTop: '#0b56d6',
    skyMid: '#3aa6ff',
    skyHorizon: '#c8eeff',
    sunColor: '#fff4c9',
    cloudColor: '#ffffff',
    cloudTint: '#a3d2ff',
    sunDir: [0.46, 0.62, -0.63],
    fogColor: 0x89ceff,
    fogDensity: 0.000085, // Crisp high-contrast daylight visibility!
    hemiSky: 0x87d4ff,
    hemiGround: 0x3b2634,
    hemiIntensity: 0.82,
    sunLightColor: 0xfff5dd,
    sunLightIntensity: 2.45,
    rimLightColor: 0xff6fb5,
    rimLightIntensity: 0.65,
    roadBase: '#495b78',
    roadLane: '#5b7194',
    roadDash: '#ffffff',
    roadSideLine: '#f8fafc',
    curbLeftColor: 0xe85a1c,
    curbRightColor: 0xe85a1c,
    railLeftColor: 0xff9b42,
    railRightColor: 0xff5ca0,
    roadRoughness: 0.14,
    roadMetalness: 0.34,
    roadClearcoat: 1.0,
    roadEnvIntensity: 1.55,
    bloomStrength: 0.24,  // Delicate selective glow — ZERO whiteout flare!
    bloomThreshold: 0.98,
    ambientParticleColor: 0xffa6d2,
    ambientParticleCount: 220,
    abyssColor: 0x15568c,
  },
  sunset_coast: {
    id: 'sunset_coast',
    name: '落日黄金海岸',
    code: 'SUNSET SOLAR COAST',
    badgeColor: '#ffaa44',
    skyTop: '#1d1854',
    skyMid: '#c43e6f',
    skyHorizon: '#ffb85c',
    sunColor: '#ffe082',
    cloudColor: '#ffd4a3',
    cloudTint: '#7a2f63',
    sunDir: [0.22, 0.28, -0.93],
    fogColor: 0xcc6562,
    fogDensity: 0.00013,
    hemiSky: 0xff9d70,
    hemiGround: 0x261338,
    hemiIntensity: 0.85,
    sunLightColor: 0xffc070,
    sunLightIntensity: 2.25,
    rimLightColor: 0x29c5ff,
    rimLightIntensity: 0.78,
    roadBase: '#33374d',
    roadLane: '#454a66',
    roadDash: '#ffe08a',
    roadSideLine: '#ffdfb0',
    curbLeftColor: 0xf06d22,
    curbRightColor: 0xe8316d,
    railLeftColor: 0xffc440,
    railRightColor: 0x00d9ff,
    roadRoughness: 0.14,
    roadMetalness: 0.38,
    roadClearcoat: 1.0,
    roadEnvIntensity: 1.75,
    bloomStrength: 0.34,
    bloomThreshold: 0.92,
    ambientParticleColor: 0xffd275,
    ambientParticleCount: 190,
    abyssColor: 0x1c315e,
  },
  neo_tokyo: {
    id: 'neo_tokyo',
    name: '雨夜新东京都市',
    code: 'NEON RAIN NEO-TOKYO',
    badgeColor: '#00f0ff',
    skyTop: '#050a1c',
    skyMid: '#101d42',
    skyHorizon: '#381752',
    sunColor: '#ff2a78',
    cloudColor: '#28396e',
    cloudTint: '#0e1530',
    sunDir: [-0.3, 0.38, -0.87],
    fogColor: 0x0d1530,
    fogDensity: 0.00022,
    hemiSky: 0x4bc0ff,
    hemiGround: 0x220d36,
    hemiIntensity: 0.85,
    sunLightColor: 0x8ccfff,
    sunLightIntensity: 1.45,
    rimLightColor: 0xff2a78,
    rimLightIntensity: 1.15,
    roadBase: '#151e33',
    roadLane: '#202d4a',
    roadDash: '#47f3ff',
    roadSideLine: '#d8f3ff',
    curbLeftColor: 0x00c2eb,
    curbRightColor: 0xe8246e,
    railLeftColor: 0x00e5ff,
    railRightColor: 0xff2a78,
    roadRoughness: 0.11,
    roadMetalness: 0.44,
    roadClearcoat: 1.0,
    roadEnvIntensity: 2.0,
    bloomStrength: 0.48,
    bloomThreshold: 0.84,
    ambientParticleColor: 0x67e8f9,
    ambientParticleCount: 240,
    abyssColor: 0x040812,
  },
};

export function createSkyDomeMesh(cfg: BiomeConfig): THREE.Mesh {
  const geo = new THREE.SphereGeometry(3600, 32, 24);
  const sunVec = new THREE.Vector3(...cfg.sunDir).normalize();

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(cfg.skyTop) },
      uMid: { value: new THREE.Color(cfg.skyMid) },
      uHorizon: { value: new THREE.Color(cfg.skyHorizon) },
      uSunColor: { value: new THREE.Color(cfg.sunColor) },
      uCloudColor: { value: new THREE.Color(cfg.cloudColor) },
      uCloudTint: { value: new THREE.Color(cfg.cloudTint) },
      uSunDir: { value: sunVec },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform vec3 uCloudTint;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.04 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.25, 1.0);

        vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.24, h));
        col = mix(col, uTop, smoothstep(0.22, 0.72, h));

        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float sunHalo = pow(sunDot, 12.0) * 0.35 + pow(sunDot, 120.0) * 0.85;
        float sunDisc = smoothstep(0.9968, 0.9985, sunDot) * 1.1;
        col += uSunColor * (sunHalo + sunDisc);

        // Crisp, fluffy high-contrast cumulus clouds!
        if (dir.y > 0.015) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.4 + vec2(uTime * 0.01, uTime * 0.004);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.4 + vec2(4.2, -3.1));
          float cloudDensity = smoothstep(0.45, 0.67, c1 * 0.72 + c2 * 0.28);
          float horizonFade = smoothstep(0.015, 0.14, dir.y) * smoothstep(0.92, 0.36, dir.y);
          float litEdge = smoothstep(0.32, 0.72, c2) * 0.55 + 0.45;
          vec3 cloudShade = mix(uCloudTint, uCloudColor, litEdge);
          col = mix(col, cloudShade, cloudDensity * horizonFade * 0.92);
        } else {
          col = mix(uHorizon * 0.55, uHorizon, smoothstep(-0.22, 0.02, dir.y));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function buildBiomeEnvMap(
  renderer: THREE.WebGLRenderer,
  cfg: BiomeConfig,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const sky = createSkyDomeMesh(cfg);
  sky.scale.setScalar(0.08);
  envScene.add(sky);

  // Vivid horizon reflection panels so the wet clearcoat road mirrors pink sakura blossoms, azure sky & neon accents!
  const accentColors =
    cfg.id === 'sakura_canyon'
      ? [0xff5eb0, 0x32b8ff, 0xff8ec8, 0x4ad658, 0xff7a33, 0xffffff]
      : cfg.id === 'sunset_coast'
        ? [0xffc85c, 0xff4d7e, 0x38d8ff, 0xff9438, 0xffe49e, 0xd83b7a]
        : [0x00f0ff, 0xff2a78, 0x38bdf8, 0xffaa00, 0x00f0ff, 0xd946ef];

  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 34),
      new THREE.MeshBasicMaterial({
        color: accentColors[i % accentColors.length],
        side: THREE.DoubleSide,
      }),
    );
    panel.position.set(Math.cos(ang) * 115, 18 + (i % 3) * 14, Math.sin(ang) * 115);
    panel.lookAt(0, 12, 0);
    envScene.add(panel);
  }

  const rt = pmrem.fromScene(envScene, 0.015);
  pmrem.dispose();
  return rt.texture;
}

export function createRoadTextures(cfg: BiomeConfig): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const dc = document.createElement('canvas');
  dc.width = 512;
  dc.height = 512;
  const g = dc.getContext('2d')!;

  g.fillStyle = cfg.roadBase;
  g.fillRect(0, 0, 512, 512);

  // High-contrast wet roadway sheen + darker outer gutters for crisp lane readability!
  const laneGrad = g.createLinearGradient(0, 0, 512, 0);
  laneGrad.addColorStop(0, 'rgba(6, 12, 24, 0.36)');
  laneGrad.addColorStop(0.14, 'rgba(255,255,255,0.04)');
  laneGrad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  laneGrad.addColorStop(0.86, 'rgba(255,255,255,0.04)');
  laneGrad.addColorStop(1, 'rgba(6, 12, 24, 0.36)');
  g.fillStyle = laneGrad;
  g.fillRect(38, 0, 436, 512);

  // Subtle dark rubber tire-track channels
  g.fillStyle = 'rgba(8, 16, 30, 0.14)';
  g.fillRect(130, 0, 54, 512);
  g.fillRect(328, 0, 54, 512);

  // Micro-asphalt speed streaks
  for (let i = 0; i < 1400; i++) {
    const gx = (i * 89) % 512;
    const gy = (i * 211) % 512;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(6,12,24,0.09)';
    g.fillRect(gx, gy, 2, 18);
  }

  // Rumble curbs
  const stripes = 4;
  const sh = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    if (cfg.id === 'sakura_canyon') {
      g.fillStyle = i % 2 === 0 ? '#eb591a' : '#fff5eb';
    } else if (cfg.id === 'sunset_coast') {
      g.fillStyle = i % 2 === 0 ? '#ff7c29' : '#2d1c3d';
    } else {
      g.fillStyle = i % 2 === 0 ? '#00d9ff' : '#18243b';
    }
    g.fillRect(0, i * sh, 20, sh);
    if (cfg.id === 'neo_tokyo') {
      g.fillStyle = i % 2 === 0 ? '#ff2a78' : '#261430';
    }
    g.fillRect(492, i * sh, 20, sh);
  }

  // Crisp outer solid lane markings
  g.fillStyle = cfg.roadSideLine;
  g.globalAlpha = 0.88;
  g.fillRect(30, 0, 6, 512);
  g.fillRect(476, 0, 6, 512);

  // Bold dashed center lane divider
  g.fillStyle = cfg.roadDash;
  g.globalAlpha = 0.94;
  g.fillRect(250, 32, 12, 178);
  g.fillRect(250, 288, 12, 178);
  g.globalAlpha = 1;

  const map = new THREE.CanvasTexture(dc);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  // High-contrast Wet Puddle Roughness Map (puddles mirror vividly, surrounding tarmac stays rich!)
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 256;
  const rg = rc.getContext('2d')!;
  rg.fillStyle = '#5a5a5a';
  rg.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 42; i++) {
    const px = 28 + ((i * 53) % 200);
    const py = (i * 97) % 256;
    const rx = 20 + (i % 5) * 9;
    const ry = 40 + (i % 4) * 16;
    const pGrad = rg.createRadialGradient(px, py, 2, px, py, ry);
    pGrad.addColorStop(0, '#0a0a0a'); // crystal mirror puddle!
    pGrad.addColorStop(1, 'rgba(90,90,90,0)');
    rg.fillStyle = pGrad;
    rg.beginPath();
    rg.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    rg.fill();
  }
  rg.fillStyle = '#999999';
  rg.fillRect(0, 0, 22, 256);
  rg.fillRect(234, 0, 22, 256);

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bc = document.createElement('canvas');
  bc.width = 256;
  bc.height = 256;
  const bg = bc.getContext('2d')!;
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, 256, 256);
  bg.fillStyle = '#606060';
  bg.fillRect(0, 126, 256, 3);
  for (let i = 0; i < 650; i++) {
    bg.fillStyle = i % 2 === 0 ? '#8e8e8e' : '#707070';
    bg.fillRect((i * 47) % 256, (i * 83) % 256, 2, 7);
  }
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

export function createRockCliffTexture(isSakura: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  // Rich warm earthy layered sedimentary cliff face (high contrast vs sky!)
  g.fillStyle = isSakura ? '#4e3533' : '#5e3839';
  g.fillRect(0, 0, 256, 256);

  const bands = isSakura
    ? ['#3a2526', '#62443e', '#462d2c', '#735047', '#352225']
    : ['#42242a', '#7c473e', '#522c30', '#965743', '#361d24'];

  for (let y = 0; y < 256; y += 16) {
    g.fillStyle = bands[(y / 16) % bands.length];
    g.fillRect(0, y, 256, 14 + (y % 5));
    // Dark ambient-occluded rock crevice lines
    g.fillStyle = 'rgba(15, 8, 12, 0.45)';
    g.fillRect(0, y, 256, 3);
  }

  // Faceted rock cracks & highlights
  for (let i = 0; i < 90; i++) {
    const x = (i * 71) % 256;
    const y = (i * 43) % 256;
    g.fillStyle = i % 3 === 0 ? 'rgba(255, 225, 200, 0.08)' : 'rgba(12, 6, 10, 0.28)';
    g.fillRect(x, y, 18 + (i % 24), 5 + (i % 9));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPetalSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);

  // Soft delicate tilted oval blossom petal / ember spark!
  g.save();
  g.translate(32, 32);
  g.rotate(-0.45);
  const grad = g.createRadialGradient(0, 0, 4, 0, 0, 26);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.55, 'rgba(255, 220, 240, 0.9)');
  grad.addColorStop(1, 'rgba(255, 180, 220, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(0, 0, 24, 13, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSplitBannerTexture(label: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;

  g.fillStyle = '#0d1528';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = accent;
  g.lineWidth = 8;
  g.strokeRect(4, 4, 504, 120);

  g.fillStyle = accent;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(24 + i * 24, 24);
    g.lineTo(40 + i * 24, 64);
    g.lineTo(24 + i * 24, 104);
    g.lineTo(14 + i * 24, 104);
    g.lineTo(30 + i * 24, 64);
    g.lineTo(14 + i * 24, 24);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(488 - i * 24, 24);
    g.lineTo(472 - i * 24, 64);
    g.lineTo(488 - i * 24, 104);
    g.lineTo(498 - i * 24, 104);
    g.lineTo(482 - i * 24, 64);
    g.lineTo(498 - i * 24, 24);
    g.closePath();
    g.fill();
  }

  g.font = 'italic 900 56px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(label, 256, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#18141c';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#ff3842';
  for (let x = -64; x < 320; x += 48) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 24, 0);
    g.lineTo(x + 48, 64);
    g.lineTo(x + 24, 64);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWaterfallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(130, 225, 255, 0.25)');
  grad.addColorStop(0.5, 'rgba(215, 248, 255, 0.85)');
  grad.addColorStop(1, 'rgba(130, 225, 255, 0.25)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);

  g.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < 24; i++) {
    const x = (i * 19) % 120;
    const y = (i * 43) % 240;
    g.fillRect(x, y, 4 + (i % 3) * 2, 34 + (i % 4) * 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBillboardTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(4, 4, 248, 120);
  g.font = 'italic 900 36px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fg;
  g.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
