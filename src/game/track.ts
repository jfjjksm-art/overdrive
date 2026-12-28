import {
  BiomeId,
  BoostPad,
  CornerSign,
  JumpRamp,
  LaserGate,
  MutatorId,
  RepairPod,
  ShortcutLane,
  SplitGate,
  TrackCoin,
  TrackData,
  TrackMine,
  TrackPoint,
  WeaponPod,
} from '../types';

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function getBankedHeight(pt: TrackPoint, lateralOffset: number): number {
  return pt.z - lateralOffset * Math.sin(pt.bankAngle);
}

export function generateTrack(
  seed: number,
  mutators: MutatorId[],
  isBoss = false,
  biome: BiomeId = 'sakura_canyon',
  layer = 0,
): TrackData {
  const rng = createRng(seed);
  // Sweeping Mario Kart style circuit with wide flowing bends & long speedways
  const ctrlCount = isBoss ? 14 : 11 + Math.floor(rng() * 3);
  const baseRx = isBoss ? 1920 : 1680 + rng() * 240;
  const baseRy = isBoss ? 1420 : 1220 + rng() * 240;

  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const pz1 = rng() * Math.PI * 2;
  const pz2 = rng() * Math.PI * 2;
  const a2 = 0.13 + rng() * 0.12;
  const a3 = 0.09 + rng() * 0.11;
  const a4 = 0.04 + rng() * 0.06;

  const ctrl: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < ctrlCount; i++) {
    const theta = (i / ctrlCount) * Math.PI * 2;
    const wave =
      1 +
      a2 * Math.cos(2 * theta + p1) +
      a3 * Math.sin(3 * theta + p2) +
      a4 * Math.cos(4 * theta + p3) +
      (rng() - 0.5) * 0.12;
    const clampedWave = Math.max(0.62, Math.min(1.38, wave));

    // Smooth undulating 3D roller-coaster elevation (kept flatter near start/finish theta=0)
    const startFlatten = Math.min(1, Math.sin(theta * 0.5) * 1.35);
    const zWave =
      (78 +
        52 * Math.sin(2 * theta + pz1) +
        34 * Math.cos(3 * theta + pz2)) *
        startFlatten +
      26;

    ctrl.push({
      x: Math.cos(theta) * baseRx * clampedWave,
      y: Math.sin(theta) * baseRy * clampedWave,
      z: zWave,
    });
  }

  // Dense raw spline sampling
  const rawPts: { x: number; y: number; z: number }[] = [];
  const subSteps = 26;
  for (let i = 0; i < ctrlCount; i++) {
    const p0 = ctrl[(i - 1 + ctrlCount) % ctrlCount];
    const p1c = ctrl[i];
    const p2c = ctrl[(i + 1) % ctrlCount];
    const p3c = ctrl[(i + 2) % ctrlCount];
    for (let k = 0; k < subSteps; k++) {
      const t = k / subSteps;
      rawPts.push({
        x: catmullRom(p0.x, p1c.x, p2c.x, p3c.x, t),
        y: catmullRom(p0.y, p1c.y, p2c.y, p3c.y, t),
        z: catmullRom(p0.z, p1c.z, p2c.z, p3c.z, t),
      });
    }
  }

  // Compute cumulative arc length
  const cumLen: number[] = [0];
  for (let i = 1; i <= rawPts.length; i++) {
    const a = rawPts[i - 1];
    const b = rawPts[i % rawPts.length];
    cumLen.push(cumLen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const totalLength = cumLen[rawPts.length];

  // Uniformly resample into N points
  const N = 280;
  const sampled: { x: number; y: number; z: number; s: number }[] = [];
  let rawIdx = 0;
  for (let i = 0; i < N; i++) {
    const targetS = (i / N) * totalLength;
    while (rawIdx < rawPts.length - 1 && cumLen[rawIdx + 1] < targetS) {
      rawIdx++;
    }
    const segLen = Math.max(0.001, cumLen[rawIdx + 1] - cumLen[rawIdx]);
    const frac = (targetS - cumLen[rawIdx]) / segLen;
    const a = rawPts[rawIdx];
    const b = rawPts[(rawIdx + 1) % rawPts.length];
    sampled.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      z: a.z + (b.z - a.z) * frac,
      s: targetS,
    });
  }

  // Compute tangents, normals, raw curvature & slope
  const ds = totalLength / N;
  const rawCurv: number[] = [];
  for (let i = 0; i < N; i++) {
    const prev = sampled[(i - 1 + N) % N];
    const curr = sampled[i];
    const next = sampled[(i + 1) % N];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const dAngle = Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y);
    rawCurv.push(dAngle / ds);
  }

  // Smooth banking angle from local average curvature so transitions feel silky in 3D
  const smoothBank: number[] = [];
  for (let i = 0; i < N; i++) {
    let acc = 0;
    const win = 5;
    for (let k = -win; k <= win; k++) {
      acc += rawCurv[(i + k + N) % N];
    }
    const avgCurv = acc / (win * 2 + 1);
    smoothBank.push(Math.max(-0.24, Math.min(0.24, avgCurv * 110)));
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const baseHalfWidth = isBoss ? 124 : 114;
  const points: TrackPoint[] = [];

  for (let i = 0; i < N; i++) {
    const prev = sampled[(i - 1 + N) % N];
    const curr = sampled[i];
    const next = sampled[(i + 1) % N];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;
    const curvature = rawCurv[i];
    const slope = (next.z - prev.z) / (2 * ds);
    const width = baseHalfWidth + Math.min(24, Math.abs(curvature) * 14000);

    minX = Math.min(minX, curr.x - width - 180);
    maxX = Math.max(maxX, curr.x + width + 180);
    minY = Math.min(minY, curr.y - width - 180);
    maxY = Math.max(maxY, curr.y + width + 180);

    points.push({
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      nx,
      ny,
      s: curr.s,
      curvature,
      bankAngle: smoothBank[i],
      slope,
      width,
    });
  }

  // Holographic Corner Warning Signs along outside of sharp bends!
  const cornerSigns: CornerSign[] = [];
  for (let i = 6; i < N - 6; i += 5) {
    const p = points[i];
    if (Math.abs(p.curvature) > 0.00095) {
      const turnDir = p.curvature > 0 ? 1 : -1;
      // Outer edge is opposite turnDir: right turn (+1) -> outer is left (-nx, -ny)
      const outerSide = -turnDir;
      const lat = outerSide * (p.width + 18);
      cornerSigns.push({
        x: p.x + p.nx * lat,
        y: p.y + p.ny * lat,
        z: getBankedHeight(p, lat),
        angle: Math.atan2(p.ty, p.tx),
        turnDir,
      });
    }
  }

  // Risk Shortcut lanes across sharp bends
  const shortcuts: ShortcutLane[] = [];
  const usedIdx = new Set<number>();
  for (let i = 28; i < N - 28; i += 14) {
    const p = points[i];
    if (Math.abs(p.curvature) > 0.00125 && shortcuts.length < 2 && !usedIdx.has(Math.floor(i / 45))) {
      const startIdx = (i - 12 + N) % N;
      const endIdx = (i + 12) % N;
      const pA = points[startIdx];
      const pB = points[endIdx];
      const chordDist = Math.hypot(pB.x - pA.x, pB.y - pA.y);
      const midX = (pA.x + pB.x) * 0.5;
      const midY = (pA.y + pB.y) * 0.5;
      const apexDist = Math.hypot(midX - p.x, midY - p.y);
      if (chordDist > 360 && chordDist < 1050 && apexDist > 85 && apexDist < 400) {
        const lanePts: { x: number; y: number; z: number }[] = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          lanePts.push({
            x: pA.x + (pB.x - pA.x) * t,
            y: pA.y + (pB.y - pA.y) * t,
            z: pA.z + (pB.z - pA.z) * t + Math.sin(t * Math.PI) * 6,
          });
        }
        shortcuts.push({
          startIdx,
          endIdx,
          points: lanePts,
          width: 48,
        });
        usedIdx.add(Math.floor(i / 45));
      }
    }
  }

  // 3D Jump Ramps on straightaways / gentle bends!
  const ramps: JumpRamp[] = [];
  const rampCount = 4;
  for (let i = 0; i < rampCount; i++) {
    const baseIdx = Math.floor(((i + 0.35) / rampCount) * N);
    // Find locally flattest curvature nearby
    let bestI = baseIdx;
    let bestC = Infinity;
    for (let d = -10; d <= 10; d++) {
      const ci = (baseIdx + d + N) % N;
      if (ci < 14 || ci > N - 14) continue;
      if (Math.abs(points[ci].curvature) < bestC) {
        bestC = Math.abs(points[ci].curvature);
        bestI = ci;
      }
    }
    const pt = points[bestI];
    const offset = (i % 2 === 0 ? -1 : 1) * pt.width * 0.28;
    ramps.push({
      s: pt.s,
      offset,
      x: pt.x + pt.nx * offset,
      y: pt.y + pt.ny * offset,
      z: getBankedHeight(pt, offset),
      angle: Math.atan2(pt.ty, pt.tx),
      bankAngle: pt.bankAngle,
      length: 68,
      width: 44,
      launchVz: 255,
    });
  }

  // Boost pads
  const hasBoostMatrix = mutators.includes('boost_matrix');
  const boostCount = hasBoostMatrix ? 14 : 7;
  const boostPads: BoostPad[] = [];
  for (let i = 0; i < boostCount; i++) {
    const idx = Math.floor(((i + 0.55) / boostCount) * N) % N;
    if (idx < 10 || idx > N - 10) continue;
    const pt = points[idx];
    const offset = (rng() - 0.5) * pt.width * 1.05;
    boostPads.push({
      s: pt.s,
      offset,
      x: pt.x + pt.nx * offset,
      y: pt.y + pt.ny * offset,
      z: getBankedHeight(pt, offset),
      angle: Math.atan2(pt.ty, pt.tx),
      bankAngle: pt.bankAngle,
      slope: pt.slope,
      length: 84,
      width: 38,
    });
  }

  // Hazard Mines (spaced fairly, lighter on Stage 1)
  const hasMinefield = mutators.includes('minefield');
  const mines: TrackMine[] = [];
  let mineId = 1;
  const mineCount = hasMinefield ? 14 : isBoss ? 5 : layer === 0 ? 2 : 3;
  for (let i = 0; i < mineCount; i++) {
    const segSpan = (N - 36) / Math.max(1, mineCount);
    const idx = Math.floor(20 + i * segSpan + rng() * segSpan * 0.72) % N;
    const pt = points[idx];
    const offset = (rng() - 0.5) * pt.width * 1.15;
    mines.push({
      id: mineId++,
      x: pt.x + pt.nx * offset,
      y: pt.y + pt.ny * offset,
      z: getBankedHeight(pt, offset),
      radius: 17,
      alive: true,
      respawnTimer: 0,
      ownerId: null,
      damage: 12,
    });
  }
  for (const sc of shortcuts) {
    const mid = sc.points[Math.floor(sc.points.length / 2)];
    mines.push({
      id: mineId++,
      x: mid.x,
      y: mid.y,
      z: mid.z,
      radius: 17,
      alive: true,
      respawnTimer: 0,
      ownerId: null,
      damage: 14,
    });
  }

  // Low Laser Tripwire Gates (jumpable with Space!)
  const hasLasers = mutators.includes('laser_gates');
  const laserGates: LaserGate[] = [];
  const gateCount = hasLasers ? 5 : isBoss ? 3 : 0;
  for (let i = 0; i < gateCount; i++) {
    const idx = Math.floor(((i + 0.6) / Math.max(1, gateCount)) * (N - 34) + 20) % N;
    const pt = points[idx];
    const halfSpan = pt.width * 0.98;
    laserGates.push({
      s: pt.s,
      x1: pt.x - pt.nx * halfSpan,
      y1: pt.y - pt.ny * halfSpan,
      z1: getBankedHeight(pt, -halfSpan),
      x2: pt.x + pt.nx * halfSpan,
      y2: pt.y + pt.ny * halfSpan,
      z2: getBankedHeight(pt, halfSpan),
      phase: rng() * 4.5,
      period: 4.0 + rng() * 1.2,
      activeRatio: 0.46,
    });
  }

  // 3 Dramatic Overhead SPLIT Checkpoint Gates (SPLIT 01, SPLIT 02, SPLIT 03)
  const splitGates: SplitGate[] = [0.25, 0.5, 0.75].map((frac, idx) => {
    const ptIdx = Math.floor(frac * N) % N;
    const pt = points[ptIdx];
    return {
      label: `SPLIT 0${idx + 1}`,
      idx: ptIdx,
      s: pt.s,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      angle: Math.atan2(pt.ty, pt.tx),
      width: pt.width,
      bankAngle: pt.bankAngle,
    };
  });

  // Floating Golden Hexagonal Coin Arcs along corners & straights (Mario Kart style!)
  const coins: TrackCoin[] = [];
  let coinId = 1;
  const clusterCount = 6;
  for (let c = 0; c < clusterCount; c++) {
    const startIdx = Math.floor(((c + 0.14) / clusterCount) * N);
    const sideChoice = c % 2 === 0 ? -0.34 : 0.34;
    for (let k = 0; k < 5; k++) {
      const idx = (startIdx + k * 2) % N;
      if (idx < 5 || idx > N - 5) continue;
      const pt = points[idx];
      // Hug inside of curves automatically for inviting racing line
      const curveBias = Math.abs(pt.curvature) > 0.0008 ? Math.sign(pt.curvature) * 0.42 : sideChoice;
      const lat = pt.width * curveBias;
      coins.push({
        id: coinId++,
        x: pt.x + pt.nx * lat,
        y: pt.y + pt.ny * lat,
        z: getBankedHeight(pt, lat) + 12,
        collected: false,
        respawnTimer: 0,
        value: 5,
      });
    }
  }

  // Blur / Mario Kart style Rows of Glowing Weapon Charge Prisms!
  // Placed cleanly starting past Turn 1 so start-line traffic spreads out before weapon fights begin.
  const weaponPods: WeaponPod[] = [];
  let podId = 1;
  const rowCount = isBoss ? 10 : 8;
  for (let r = 0; r < rowCount; r++) {
    const idx = Math.floor(((r + 0.32) / rowCount) * (N - 22) + 18) % N;
    const pt = points[idx];
    const laneCount = r % 2 === 0 ? 3 : 2;
    for (let j = 0; j < laneCount; j++) {
      const frac = laneCount === 3 ? (j - 1) * 0.56 : (j === 0 ? -0.45 : 0.45);
      const lat = pt.width * frac;
      weaponPods.push({
        id: podId++,
        x: pt.x + pt.nx * lat,
        y: pt.y + pt.ny * lat,
        z: getBankedHeight(pt, lat) + 14,
        alive: true,
        respawnTimer: 0,
      });
    }
  }

  // Random Trackside Green-Cross Repair Orbs (4 regular, 5 on Boss tracks for 3-lap sustain!)
  const repairPods: RepairPod[] = [];
  let repairId = 1;
  const repairCount = isBoss ? 5 : 4;
  for (let r = 0; r < repairCount; r++) {
    const baseFrac = (r + 0.25 + rng() * 0.55) / repairCount;
    const idx = Math.floor(14 + baseFrac * (N - 26)) % N;
    const pt = points[idx];
    let lat = (rng() - 0.5) * pt.width * 1.1;
    let rx = pt.x + pt.nx * lat;
    let ry = pt.y + pt.ny * lat;
    // Keep repair orb safely separated from any mine
    for (const m of mines) {
      if (Math.hypot(rx - m.x, ry - m.y) < 70) {
        lat = -lat || pt.width * 0.45;
        rx = pt.x + pt.nx * lat;
        ry = pt.y + pt.ny * lat;
        break;
      }
    }
    repairPods.push({
      id: repairId++,
      x: rx,
      y: ry,
      z: getBankedHeight(pt, lat) + 14,
      alive: true,
      respawnTimer: 0,
    });
  }

  const themeHues =
    biome === 'sakura_canyon'
      ? [338, 192]
      : biome === 'sunset_coast'
        ? [28, 345]
        : [190, 208, 332];
  const themeHue = themeHues[Math.floor(rng() * themeHues.length)];

  return {
    biome,
    points,
    totalLength,
    bounds: { minX, maxX, minY, maxY },
    boostPads,
    ramps,
    cornerSigns,
    splitGates,
    coins,
    weaponPods,
    repairPods,
    mines,
    laserGates,
    shortcuts,
    themeHue,
  };
}

export interface TrackProjection {
  idx: number;
  point: TrackPoint;
  s: number;
  lateralOffset: number;
  surfaceZ: number;
  distSq: number;
}

export function projectToTrack(
  track: TrackData,
  x: number,
  y: number,
  hintIdx?: number,
): TrackProjection {
  const pts = track.points;
  const N = pts.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx !== undefined) {
    const window = 28;
    for (let d = -window; d <= window; d++) {
      const i = (hintIdx + d + N) % N;
      const p = pts[i];
      const dx = x - p.x;
      const dy = y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    if (bestDistSq > 480 * 480) {
      for (let i = 0; i < N; i++) {
        const p = pts[i];
        const dx = x - p.x;
        const dy = y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }
  } else {
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      const dx = x - p.x;
      const dy = y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
  }

  const pt = pts[bestIdx];
  const nextPt = pts[(bestIdx + 1) % N];
  const rx = x - pt.x;
  const ry = y - pt.y;
  const lateralOffset = rx * pt.nx + ry * pt.ny;
  const along = rx * pt.tx + ry * pt.ty;
  const segLen = track.totalLength / N;
  const frac = Math.max(0, Math.min(1, along / segLen));
  const interpZ = pt.z + (nextPt.z - pt.z) * frac;
  const surfaceZ = interpZ - lateralOffset * Math.sin(pt.bankAngle);
  const s = (pt.s + along + track.totalLength) % track.totalLength;

  return {
    idx: bestIdx,
    point: pt,
    s,
    lateralOffset,
    surfaceZ,
    distSq: bestDistSq,
  };
}

export function getShortcutHeight(track: TrackData, x: number, y: number): number | null {
  for (const sc of track.shortcuts) {
    const a = sc.points[0];
    const b = sc.points[sc.points.length - 1];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / lenSq));
    const px = a.x + vx * t;
    const py = a.y + vy * t;
    if (Math.hypot(x - px, y - py) <= sc.width) {
      return a.z + (b.z - a.z) * t + Math.sin(t * Math.PI) * 6;
    }
  }
  return null;
}

export function sampleTrackAtS(track: TrackData, s: number): TrackPoint {
  const N = track.points.length;
  const normS = ((s % track.totalLength) + track.totalLength) % track.totalLength;
  const idx = Math.floor((normS / track.totalLength) * N) % N;
  return track.points[idx];
}
