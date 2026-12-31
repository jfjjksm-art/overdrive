import {
  BOSSES,
  computePlayerStats,
  getChassisDef,
  pickRandomChips,
  pickRandomParts,
} from '../data/content';
import {
  ArcBeam,
  BossId,
  CarEntity,
  DamageDirectionIndicator,
  DamageLogEntry,
  DamageSourceKind,
  DamageStatBucket,
  ExplosionBlast,
  FirePatch,
  FloatingText,
  LightningStrike,
  MutatorId,
  Particle,
  PickupOrb,
  Projectile,
  RaceDamageStats,
  RaceResult,
  RunState,
  SkidMark,
  TourNode,
  TrackData,
  WeaponKind,
} from '../types';
import { sound } from './audio';
import { gamepad } from './gamepad';
import {
  generateTrack,
  getBankedHeight,
  getShortcutHeight,
  projectToTrack,
  sampleTrackAtS,
} from './track';

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  steerAxis?: number;
  throttleAxis?: number;
  drift: boolean;
  nitro: boolean;
  skill: boolean;
  reset: boolean;
}

interface DamageMeta {
  source?: DamageSourceKind;
  originX?: number;
  originY?: number;
  isDot?: boolean;
  statKey?: string;
  statLabel?: string;
  statIcon?: string;
  statColor?: string;
}

const DAMAGE_SOURCE_META: Record<DamageSourceKind, { label: string; icon: string; color: string }> = {
  weapon: { label: '敌车火力', icon: '💥', color: '#ff3b5c' },
  ram: { label: '车体互撞', icon: '💢', color: '#ff7a00' },
  wall: { label: '护栏刮擦', icon: '🧱', color: '#f59e0b' },
  mine: { label: '赛道地雷', icon: '💣', color: '#ff9500' },
  laser: { label: '激光绊线', icon: '⚡', color: '#ff2a5f' },
  fire: { label: '火焰灼烧', icon: '🔥', color: '#ff5232' },
  lightning: { label: '电磁雷击', icon: '🌩️', color: '#38bdf8' },
  unknown: { label: '车体受损', icon: '⚠️', color: '#94a3b8' },
};

const PROJECTILE_STAT_META: Record<string, { key: string; label: string; icon: string; color: string }> = {
  autocannon: { key: 'weapon:autocannon', label: '敌车机炮', icon: '💥', color: '#ff5c7a' },
  swarm_missile: { key: 'weapon:swarm_missile', label: '蜂群追踪导弹', icon: '🚀', color: '#ff3b5c' },
  plasma_scatter: { key: 'weapon:plasma_scatter', label: '等离子霰弹', icon: '🔥', color: '#ff7a00' },
  arc_coil: { key: 'weapon:arc_coil', label: '电弧线圈', icon: '⚡', color: '#38bdf8' },
  railgun: { key: 'weapon:railgun', label: '磁轨狙击炮', icon: '💠', color: '#ff2a78' },
  boss_orb: { key: 'weapon:boss_skill', label: 'Boss 技能弹幕', icon: '👑', color: '#ff2a78' },
  boss_mortar: { key: 'weapon:boss_skill', label: 'Boss 技能弹幕', icon: '👑', color: '#ff6b00' },
};

const RIVAL_NAMES = [
  'KRAKEN-04',
  'VORTEX-9',
  'SHADE-X',
  'PULSE-77',
  'RONIN-K',
  'COBALT-3',
  'SPECTRA',
  'APEX-ZERO',
];

const RIVAL_PALETTES = [
  { color: '#ff3b7f', accent: '#ffe64d' },
  { color: '#ff7a00', accent: '#ff2a5f' },
  { color: '#c084fc', accent: '#00f0ff' },
  { color: '#f43f5e', accent: '#38bdf8' },
  { color: '#facc15', accent: '#ff5232' },
];

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

export class RaceEngine {
  public track: TrackData;
  public cars: CarEntity[] = [];
  public player!: CarEntity;
  public bossCar: CarEntity | null = null;
  public projectiles: Projectile[] = [];
  public firePatches: FirePatch[] = [];
  public lightningStrikes: LightningStrike[] = [];
  public arcBeams: ArcBeam[] = [];
  public particles: Particle[] = [];
  public skidMarks: SkidMark[] = [];
  public floatingTexts: FloatingText[] = [];
  public pickups: PickupOrb[] = [];

  public run: RunState;
  public node: TourNode;
  public activeMutators: MutatorId[];

  public countdown = 2.6;
  public lastCountdownInt = 3;
  public raceTime = 0;
  public paused = false;
  public finished = false;
  public finishDelay = 0;
  public result: RaceResult | null = null;

  public timeScale = 1;
  public slowMoTimer = 0;
  public hitstopTimer = 0;
  public shakeAmount = 0;

  public bannerText = '';
  public bannerColor = '#00f0ff';
  public bannerTimer = 0;

  public raceKOs = 0;
  public bountyCredits = 0;
  public coinsCollected = 0;
  public coinPopTimer = 0;
  public lastCoinGain = 0;
  public empRainTimer = 2.2;

  // Player Hull & Damage Feedback Telemetry
  public startHp = 100;
  public playerTrailHp = 100;
  public playerTrailDelay = 0;
  public playerDamageFlash = 0;
  public playerShieldFlash = 0;
  public playerHealFlash = 0;
  public playerHitShakeTimer = 0;
  public playerLastHitAmount = 0;
  public playerLastHitTimer = 0;
  public playerLastHitLabel = '';
  public damageIndicators: DamageDirectionIndicator[] = [];
  public damageFeed: DamageLogEntry[] = [];
  public explosions: ExplosionBlast[] = [];
  public revivesUsed = 0;
  public playerBossSlipstream = false;
  public bossGapMeters = 0; // positive = Boss ahead of player, negative = player ahead of Boss
  public bossTauntSpeaker = '';
  public bossTauntText = '';
  public bossTauntTimer = 0;

  private nextProjId = 1;
  private nextMineId = 500;
  private nextDamageLogId = 1;
  private playerHitSfxCooldown = 0;
  private playerRamDmgCooldown = 0;
  private bossIntroPlayed = false;
  private bossOverheatTauntPlayed = false;
  private bossTauntCooldown = 0;
  private bossWasAhead = true;
  private lowHpBeepTimer = 0.8;
  private playerDotAccum = 0;
  private playerDotFlushTimer = 0;
  private playerDotSource: DamageSourceKind = 'fire';
  private playerDotColor = '#ff5232';
  private playerDotOrigin: { x: number; y: number } | null = null;
  private playerDotStatKey = 'fire';
  private damageStatBuckets = new Map<string, DamageStatBucket>();
  private totalPlayerDamageTaken = 0;
  private totalPlayerHealed = 0;
  private totalPlayerShieldAbsorbed = 0;
  private lastFatalHit: RaceDamageStats['fatalHit'] = undefined;
  private driftWasPressed = false;
  private nitroWasPressed = false;
  private skillWasPressed = false;
  private resetWasPressed = false;
  private wallHitCooldown = new Map<string, number>();
  private laserHitCooldown = new Map<string, number>();
  private laserJumpCooldown = new Map<string, number>();

  constructor(run: RunState, node: TourNode) {
    this.run = run;
    this.node = node;
    this.activeMutators = [...node.mutators];
    if (run.pendingExtraMutator) {
      const pool: MutatorId[] = [
        'emp_rain',
        'laser_gates',
        'minefield',
        'overclock_zone',
      ].filter((m) => !this.activeMutators.includes(m as MutatorId)) as MutatorId[];
      if (pool.length > 0) {
        this.activeMutators.push(pool[Math.floor(Math.random() * pool.length)]);
      }
      run.pendingExtraMutator = false;
    }

    this.track = generateTrack(
      node.seed,
      this.activeMutators,
      node.type === 'boss',
      node.biome,
      node.layer,
    );
    this.spawnCars();
    this.startHp = Math.round(this.player.hp);
    this.playerTrailHp = this.player.hp;
  }

  public spawnExplosionBlast(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    color = '#ff5500',
    life = 0.48,
  ) {
    this.explosions.push({ x, y, z, maxRadius, color, life, maxLife: life });
    if (this.explosions.length > 10) this.explosions.shift();
  }

  public hasChip(id: string): boolean {
    return this.run.chips.includes(id);
  }

  private spawnCars() {
    const stats = computePlayerStats(this.run);
    const chassis = getChassisDef(this.run.chassisId);
    const overclockGlobal = this.activeMutators.includes('overclock_zone');
    const heatScale = 1 + this.run.heat * 0.065;
    const hpLayerScale = 1 + this.node.layer * 0.11;
    const dmgLayerScale = 1 + this.node.layer * 0.10;
    const speedLayerScale = 1 + this.node.layer * 0.042;
    const rateLayerScale = 1 + this.node.layer * 0.045;

    const totalCars = this.node.type === 'boss' ? 2 : this.node.rivals + 1;
    const startPt = this.track.points[0];
    const startAngle = Math.atan2(startPt.ty, startPt.tx);

    const placeOnGrid = (gridSlot: number) => {
      const row = Math.floor(gridSlot / 2);
      const col = gridSlot % 2 === 0 ? -1 : 1;
      const sBack = this.track.totalLength - 76 - row * 72;
      const pt = sampleTrackAtS(this.track, sBack);
      const lateral = col * 38;
      const z = getBankedHeight(pt, lateral);
      return {
        x: pt.x + pt.nx * lateral,
        y: pt.y + pt.ny * lateral,
        z,
        angle: Math.atan2(pt.ty, pt.tx),
        s: pt.s,
        bank: pt.bankAngle,
        slope: pt.slope,
      };
    };

    const playerSlot = this.node.type === 'boss' ? 1 : totalCars - 1;
    const pPos = placeOnGrid(playerSlot);

    this.player = {
      id: 'player',
      name: chassis.name,
      isPlayer: true,
      isBoss: false,
      isElite: false,
      chassisId: chassis.id,
      color: chassis.color,
      accent: chassis.accent,
      x: pPos.x,
      y: pPos.y,
      z: pPos.z,
      vx: 0,
      vy: 0,
      vz: 0,
      airborne: false,
      groundZ: pPos.z,
      roadBank: pPos.bank,
      roadSlope: pPos.slope,
      angle: pPos.angle,
      angVel: 0,
      speed: 0,
      turretAngle: pPos.angle,
      visualSlipAngle: 0,
      steerVisual: 0,
      hopWindow: 0,
      driftDir: 0,
      isDrifting: false,
      driftTime: 0,
      driftCharge: 0,
      driftTier: 0,
      driftBoostTimer: 0,
      driftSalvoAccum: 0,
      driftTrailAccum: 0,
      trickDone: false,
      trickSpin: 0,
      rampCooldown: 0,
      wrongWay: false,
      lockedTargetId: null,
      hp: Math.min(this.run.hp, stats.maxHp),
      maxHp: stats.maxHp,
      shield: 0,
      shieldTimer: 0,
      nitro: stats.nitroCap * 0.65,
      nitroCap: stats.nitroCap,
      isNitro: false,
      skillCooldown: 0,
      skillMaxCooldown: stats.skillCooldown,
      phaseTimer: 0,
      overclockTimer: 0,
      shockedTimer: 0,
      hitFlashTimer: 0,
      fireRateBuffTimer: 0,
      spinoutTimer: 0,
      weaponKind: stats.weaponKind,
      weaponDmg: stats.weaponDmg,
      weaponRate: stats.weaponRate * (overclockGlobal ? 1.3 : 1),
      weaponRange: stats.weaponRange * 1.18, // generous 3D chase visibility range
      weaponCooldown: 0.35,
      weaponActiveTimer: 0,
      weaponMaxActive: 12,
      aiShieldCooldown: 0,
      aiNitroTimer: 0,
      topSpeed: stats.topSpeed * 1.12 * (overclockGlobal ? 1.15 : 1),
      accel: stats.accel * 1.15 * (overclockGlobal ? 1.12 : 1),
      turnRate: stats.turnRate * 0.46, // calibrated silky Mario Kart 3D yaw rate
      driftControl: stats.driftControl,
      nitroPower: stats.nitroPower,
      ramPower: stats.ramPower,
      armorDr: stats.armorDr,
      mass: stats.mass,
      trackIdx: this.track.points.length - 4,
      trackS: pPos.s,
      lateralOffset: 0,
      lap: 1,
      maxCheckpoint: 0,
      totalProgress: -100,
      rank: totalCars,
      finished: false,
      finishTime: 0,
      alive: true,
      aiTargetOffset: 0,
      aiAggression: 0,
      aiSkillTimer: 0,
      bossPhase2: false,
      bossAbilityTimer: 0,
      bossTelegraphTimer: 0,
      bossTelegraphLabel: '',
      bossOverheatTimer: 0,
      overtakenIds: new Set(),
    };
    this.cars.push(this.player);

    if (this.node.type === 'boss' && this.node.bossId) {
      const bDef = BOSSES[this.node.bossId];
      const bPos = placeOnGrid(0);
      const boss: CarEntity = {
        id: 'boss',
        name: bDef.name,
        isPlayer: false,
        isBoss: true,
        isElite: true,
        bossId: bDef.id,
        color: bDef.color,
        accent: bDef.accent,
        x: bPos.x,
        y: bPos.y,
        z: bPos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        airborne: false,
        groundZ: bPos.z,
        roadBank: bPos.bank,
        roadSlope: bPos.slope,
        angle: bPos.angle,
        angVel: 0,
        speed: 0,
        turretAngle: bPos.angle,
        visualSlipAngle: 0,
        steerVisual: 0,
        hopWindow: 0,
        driftDir: 0,
        isDrifting: false,
        driftTime: 0,
        driftCharge: 0,
        driftTier: 0,
        driftBoostTimer: 0,
        driftSalvoAccum: 0,
        driftTrailAccum: 0,
        trickDone: false,
        trickSpin: 0,
        rampCooldown: 0,
        wrongWay: false,
        lockedTargetId: null,
        hp: Math.round(bDef.baseHp * heatScale),
        maxHp: Math.round(bDef.baseHp * heatScale),
        shield: 0,
        shieldTimer: 0,
        nitro: 100,
        nitroCap: 100,
        isNitro: false,
        skillCooldown: 0,
        skillMaxCooldown: 8,
        phaseTimer: 0,
        overclockTimer: 0,
        shockedTimer: 0,
        hitFlashTimer: 0,
        fireRateBuffTimer: 0,
        spinoutTimer: 0,
        weaponKind: bDef.weaponKind,
        weaponDmg: bDef.weaponDmg * heatScale,
        weaponRate: bDef.weaponRate * (overclockGlobal ? 1.25 : 1),
        weaponRange: bDef.weaponRange * 1.12,
        weaponCooldown: 1.1,
        weaponActiveTimer: 0,
        weaponMaxActive: 12,
        aiShieldCooldown: 0,
        aiNitroTimer: 0,
        topSpeed: bDef.topSpeed * 1.12 * (overclockGlobal ? 1.12 : 1) * (1 + this.run.heat * 0.025),
        accel: bDef.accel * 1.12 * (overclockGlobal ? 1.1 : 1),
        turnRate: 2.5,
        driftControl: 1.2,
        nitroPower: 1.22,
        ramPower: bDef.ramPower,
        armorDr: 0.08,
        mass: bDef.id === 'crimson_tyrant' ? 1.55 : 1.15,
        trackIdx: this.track.points.length - 3,
        trackS: bPos.s,
        lateralOffset: 0,
        lap: 1,
        maxCheckpoint: 0,
        totalProgress: -50,
        rank: 1,
        finished: false,
        finishTime: 0,
        alive: true,
        aiTargetOffset: 0,
        aiAggression: 0.85,
        aiSkillTimer: 4.5,
        bossPhase2: false,
        bossAbilityTimer: 4.8,
        bossTelegraphTimer: 0,
        bossTelegraphLabel: '',
        bossOverheatTimer: 0,
        overtakenIds: new Set(),
      };
      this.bossCar = boss;
      this.cars.push(boss);
    } else {
      const rivalWeapons: WeaponKind[] = [
        'autocannon',
        'arc_coil',
        'swarm_missile',
        'plasma_scatter',
      ];
      const isEliteRace = this.node.type === 'elite';
      for (let i = 0; i < this.node.rivals; i++) {
        const pos = placeOnGrid(i);
        const pal = RIVAL_PALETTES[i % RIVAL_PALETTES.length];
        const eliteUnit = isEliteRace && i < 2;
        const baseHp = (eliteUnit ? 315 : 215) * hpLayerScale * heatScale;
        const baseSpeed =
          (496 + (i % 3) * 19 + (eliteUnit ? 28 : 0)) *
          speedLayerScale *
          (1 + this.run.heat * 0.025) *
          (overclockGlobal ? 1.13 : 1);
        const wKind = rivalWeapons[(i + this.node.layer) % rivalWeapons.length];

        this.cars.push({
          id: `rival_${i}`,
          name: eliteUnit
            ? `★ ${RIVAL_NAMES[i % RIVAL_NAMES.length]}`
            : RIVAL_NAMES[i % RIVAL_NAMES.length],
          isPlayer: false,
          isBoss: false,
          isElite: eliteUnit,
          color: eliteUnit ? '#ff2a5f' : pal.color,
          accent: pal.accent,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx: 0,
          vy: 0,
          vz: 0,
          airborne: false,
          groundZ: pos.z,
          roadBank: pos.bank,
          roadSlope: pos.slope,
          angle: pos.angle || startAngle,
          angVel: 0,
          speed: 0,
          turretAngle: pos.angle,
          visualSlipAngle: 0,
          steerVisual: 0,
          hopWindow: 0,
          driftDir: 0,
          isDrifting: false,
          driftTime: 0,
          driftCharge: 0,
          driftTier: 0,
          driftBoostTimer: 0,
          driftSalvoAccum: 0,
          driftTrailAccum: 0,
          trickDone: false,
          trickSpin: 0,
          rampCooldown: 0,
          wrongWay: false,
          lockedTargetId: null,
          hp: Math.round(baseHp),
          maxHp: Math.round(baseHp),
          shield: 0,
          shieldTimer: 0,
          nitro: 60,
          nitroCap: 100,
          isNitro: false,
          skillCooldown: 0,
          skillMaxCooldown: 12,
          phaseTimer: 0,
          overclockTimer: 0,
          shockedTimer: 0,
          hitFlashTimer: 0,
          fireRateBuffTimer: 0,
          spinoutTimer: 0,
          weaponKind: wKind,
          weaponDmg: (eliteUnit ? 7.8 : 5.2) * dmgLayerScale * heatScale,
          weaponRate: (eliteUnit ? 1.35 : 0.95) * rateLayerScale * (overclockGlobal ? 1.25 : 1),
          weaponRange: eliteUnit ? 330 : 275 + this.node.layer * 10,
          weaponCooldown: 1.2 + Math.random() * 0.8,
          weaponActiveTimer: 0,
          weaponMaxActive: 12,
          aiShieldCooldown: 0,
          aiNitroTimer: 0,
          topSpeed: baseSpeed,
          accel: 545 * speedLayerScale,
          turnRate: 2.5,
          driftControl: 1.0,
          nitroPower: eliteUnit ? 1.24 : 1.2,
          ramPower: eliteUnit ? 1.15 : 0.85,
          armorDr: eliteUnit ? 0.08 : 0,
          mass: eliteUnit ? 1.2 : 0.95,
          trackIdx: this.track.points.length - 4,
          trackS: pos.s,
          lateralOffset: 0,
          lap: 1,
          maxCheckpoint: 0,
          totalProgress: -90 + i * 5,
          rank: i + 1,
          finished: false,
          finishTime: 0,
          alive: true,
          aiTargetOffset: (i % 2 === 0 ? -1 : 1) * (18 + (i % 3) * 16),
          aiAggression: eliteUnit ? 0.82 : 0.45 + this.node.layer * 0.06 + (i % 3) * 0.12,
          aiSkillTimer: 2.6 + Math.random() * 3.4,
          bossPhase2: false,
          bossAbilityTimer: 0,
          bossTelegraphTimer: 0,
          bossTelegraphLabel: '',
          bossOverheatTimer: 0,
          overtakenIds: new Set(),
        });
      }
    }
  }

  public showBanner(text: string, color = '#00f0ff', duration = 2.0) {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  public showBossTaunt(speaker: string, text: string, duration = 3.2) {
    this.bossTauntSpeaker = speaker;
    this.bossTauntText = text;
    this.bossTauntTimer = duration;
  }

  public spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    speedMin = 40,
    speedMax = 240,
    size = 4,
    life = 0.5,
  ) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const l = life * (0.6 + Math.random() * 0.6);
      this.particles.push({
        x,
        y,
        z: z + Math.random() * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 35 + Math.random() * 140,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        alpha: 1,
        life: l,
        maxLife: l,
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  public spawnShockwave(x: number, y: number, z: number, radius: number, color: string, life = 0.36) {
    this.particles.push({
      x,
      y,
      z: z + 4,
      vx: radius,
      vy: 0,
      vz: 0,
      size: 6,
      color,
      alpha: 0.95,
      life,
      maxLife: life,
      ring: true,
    });
  }

  public addFloatingText(x: number, y: number, z: number, text: string, color: string, scale = 1) {
    this.floatingTexts.push({
      x,
      y,
      z: z + 24,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  public update(rawDt: number, input: InputState) {
    if (this.paused) return;

    const clampedDt = Math.min(0.05, rawDt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= clampedDt;
      return;
    }

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= clampedDt;
      if (this.slowMoTimer <= 0) {
        this.timeScale = 1;
      }
    }

    const dt = clampedDt * this.timeScale;

    if (this.bannerTimer > 0) this.bannerTimer -= clampedDt;
    this.shakeAmount = Math.max(0, this.shakeAmount - clampedDt * 28);
    this.updatePlayerFeedback(clampedDt);

    // Pre-race countdown
    if (this.countdown > 0) {
      this.countdown -= clampedDt;
      const cInt = Math.ceil(this.countdown);
      if (cInt < this.lastCountdownInt && cInt > 0) {
        this.lastCountdownInt = cInt;
        sound.playCountdown(false);
        this.showBanner(`${cInt}`, '#ffe64d', 0.85);
      }
      if (this.countdown <= 0) {
        sound.playCountdown(true);
        // Mario Kart Rocket Start bonus if holding throttle right at GO!
        if (input.up) {
          this.player.vx = Math.cos(this.player.angle) * 280;
          this.player.vy = Math.sin(this.player.angle) * 280;
          this.player.driftBoostTimer = 0.7;
          sound.playBoost(1.25);
          this.showBanner('ROCKET START // 弹射起步!', '#39ff9e', 1.3);
        } else {
          this.showBanner('OVERDRIVE!', '#00f0ff', 1.1);
        }
        sound.startRaceAudio(this.node.type === 'boss');
      }
      return;
    }

    if (!this.finished) {
      this.raceTime += dt;
    } else {
      this.finishDelay -= clampedDt;
    }

    for (const [k, v] of this.wallHitCooldown) {
      if (v - dt <= 0) this.wallHitCooldown.delete(k);
      else this.wallHitCooldown.set(k, v - dt);
    }

    // Update cars
    for (const car of this.cars) {
      if (!car.alive) continue;
      this.updateCarTimers(car, dt);
      if (car.isPlayer && !this.finished) {
        this.updatePlayerControl(car, input, dt);
      } else {
        this.updateAiControl(car, dt);
      }
      this.integrateCarPhysics(car, dt);
      this.updateCarTrackProgress(car, dt);
      if (!this.finished) {
        this.updateCarWeapon(car, dt);
      }
    }

    // Car-to-car collisions
    this.resolveCarCollisions();

    // Hazards & Mutators (including 3D Jump Ramps!)
    if (!this.finished) {
      this.updateMutatorsAndHazards(dt);
    }

    this.updateProjectiles(dt);
    this.updateFirePatches(dt);
    this.updateLightningStrikes(dt);
    this.updatePickups(dt);
    this.updateVfx(dt);
    this.updateRankings();

    // Boss Duel Telemetry, Cyber Taunts & Phase 2
    if (this.bossTauntTimer > 0) this.bossTauntTimer = Math.max(0, this.bossTauntTimer - dt);
    if (this.bossTauntCooldown > 0) this.bossTauntCooldown = Math.max(0, this.bossTauntCooldown - dt);

    if (this.bossCar && this.bossCar.alive && this.player.alive) {
      const gapUnits = this.bossCar.totalProgress - this.player.totalProgress;
      this.bossGapMeters = Math.round(gapUnits / 10);

      if (!this.bossIntroPlayed && this.raceTime > 0.8 && !this.finished) {
        this.bossIntroPlayed = true;
        const introLines: Record<BossId, string> = {
          neon_phantom: '能跟上我的霓虹尾迹，才配谈冠军！',
          crimson_tyrant: '敢撞上来吗？我会把你碾成赛道废铁！',
          volt_stalker: '轨道雷暴已锁定全场——无处可逃！',
        };
        this.showBossTaunt(this.bossCar.name, introLines[this.bossCar.bossId!], 3.8);
      }

      if (!this.finished && this.raceTime > 6.0 && this.bossTauntCooldown <= 0) {
        if (this.bossWasAhead && gapUnits < -65) {
          this.bossWasAhead = false;
          this.bossTauntCooldown = 11;
          this.showBossTaunt(this.bossCar.name, '有点意思……竟然敢超我的车！', 3.0);
        } else if (!this.bossWasAhead && gapUnits > 110) {
          this.bossWasAhead = true;
          this.bossTauntCooldown = 11;
          this.showBossTaunt(this.bossCar.name, '怎么，这么快就只看得到我尾灯了？', 3.0);
        }
      }

      if (!this.bossCar.bossPhase2) {
        if (
          this.bossCar.hp <= this.bossCar.maxHp * 0.52 ||
          this.player.lap >= this.node.laps ||
          this.bossCar.lap >= this.node.laps
        ) {
          this.triggerBossPhase2(this.bossCar);
        }
      }
    } else {
      this.playerBossSlipstream = false;
    }

    if (!this.finished) {
      this.checkRaceCompletion();
    }

    if (this.player.alive && !this.finished) {
      sound.updateDriving(
        this.player.speed / Math.max(1, this.player.topSpeed),
        this.player.isDrifting && !this.player.airborne,
        this.player.isNitro || this.player.driftBoostTimer > 0,
      );
      if (this.player.lap >= this.node.laps) {
        sound.setIntense(true);
      }
    } else {
      sound.updateDriving(0, false, false);
    }
  }

  private updateCarTimers(car: CarEntity, dt: number) {
    if (car.skillCooldown > 0) car.skillCooldown = Math.max(0, car.skillCooldown - dt);
    if (car.phaseTimer > 0) car.phaseTimer = Math.max(0, car.phaseTimer - dt);
    if (car.overclockTimer > 0) car.overclockTimer = Math.max(0, car.overclockTimer - dt);
    if (car.shieldTimer > 0) {
      car.shieldTimer = Math.max(0, car.shieldTimer - dt);
      if (car.shieldTimer <= 0) car.shield = 0;
    }
    if (car.shockedTimer > 0) car.shockedTimer = Math.max(0, car.shockedTimer - dt);
    if (car.hitFlashTimer > 0) car.hitFlashTimer = Math.max(0, car.hitFlashTimer - dt);
    if (car.driftBoostTimer > 0) car.driftBoostTimer = Math.max(0, car.driftBoostTimer - dt);
    if (car.fireRateBuffTimer > 0) car.fireRateBuffTimer = Math.max(0, car.fireRateBuffTimer - dt);
    if (car.spinoutTimer > 0) car.spinoutTimer = Math.max(0, car.spinoutTimer - dt);
    if (car.hopWindow > 0) car.hopWindow = Math.max(0, car.hopWindow - dt);
    if (car.rampCooldown > 0) car.rampCooldown = Math.max(0, car.rampCooldown - dt);
    if (car.trickSpin > 0) car.trickSpin = Math.max(0, car.trickSpin - dt * 11.5);
    if (car.weaponActiveTimer > 0) car.weaponActiveTimer = Math.max(0, car.weaponActiveTimer - dt);
    if (car.aiShieldCooldown > 0) car.aiShieldCooldown = Math.max(0, car.aiShieldCooldown - dt);
    if (car.aiNitroTimer > 0) car.aiNitroTimer = Math.max(0, car.aiNitroTimer - dt);
    if (!car.isPlayer) {
      car.isNitro = car.aiNitroTimer > 0;
    }
  }

  private updatePlayerControl(car: CarEntity, input: InputState, dt: number) {
    const digitalSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const analogSteer = input.steerAxis ?? 0;
    const steerInput = Math.max(
      -1,
      Math.min(1, Math.abs(digitalSteer) >= Math.abs(analogSteer) ? digitalSteer : analogSteer),
    );

    const digitalThrottle = input.up ? 1 : input.down ? -0.55 : 0;
    const analogThrottle = input.throttleAxis ?? 0;
    const throttle = Math.max(
      -0.55,
      Math.min(
        1,
        Math.abs(digitalThrottle) >= Math.abs(analogThrottle) ? digitalThrottle : analogThrottle,
      ),
    );

    // Optional instant track-alignment recovery [R]
    if (input.reset && !this.resetWasPressed) {
      const pt = this.track.points[car.trackIdx];
      car.x = pt.x;
      car.y = pt.y;
      car.z = pt.z + 10;
      car.angle = Math.atan2(pt.ty, pt.tx);
      car.vx = pt.tx * 220;
      car.vy = pt.ty * 220;
      car.vz = 0;
      car.isDrifting = false;
      car.driftDir = 0;
      car.driftCharge = 0;
      car.driftTier = 0;
      this.addFloatingText(car.x, car.y, car.z, '赛道回正', '#00f0ff', 1.0);
    }
    this.resetWasPressed = input.reset;

    // Smooth visual steer for front wheels & body lean
    car.steerVisual += (steerInput - car.steerVisual) * Math.min(1, dt * 12);

    // Active Skill [E] / [LB/Y]
    if (input.skill && !this.skillWasPressed && car.skillCooldown <= 0) {
      this.activatePlayerSkill(car);
    }
    this.skillWasPressed = input.skill;

    // Nitro [Shift] / [B/X]
    const wantsNitro = input.nitro && (car.nitro > 4 || car.overclockTimer > 0);
    if (wantsNitro && !this.nitroWasPressed) {
      sound.playBoost(1.0);
      gamepad.rumbleBoost(1);
      if (this.hasChip('nitro_discharge')) {
        this.spawnShockwave(car.x, car.y, car.z, 175, '#00f0ff', 0.35);
        for (const other of this.cars) {
          if (other.id === car.id || !other.alive) continue;
          const dx = other.x - car.x;
          const dy = other.y - car.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 175 && dist > 1) {
            other.vx += (dx / dist) * 280;
            other.vy += (dy / dist) * 280;
            other.shockedTimer = Math.max(other.shockedTimer, 2.0);
            this.dealDamage(car, other, 16, '#00f0ff');
          }
        }
      }
    }
    this.nitroWasPressed = wantsNitro;
    car.isNitro = wantsNitro;

    if (car.isNitro) {
      if (car.overclockTimer <= 0) {
        car.nitro = Math.max(0, car.nitro - 27 * dt);
      }
      if (this.hasChip('phase_nitro')) {
        car.phaseTimer = Math.max(car.phaseTimer, 0.14);
      }
      const bx = car.x - Math.cos(car.angle) * 24;
      const by = car.y - Math.sin(car.angle) * 24;
      this.particles.push({
        x: bx + (Math.random() - 0.5) * 10,
        y: by + (Math.random() - 0.5) * 10,
        z: car.z + 6,
        vx: -Math.cos(car.angle) * 220 + (Math.random() - 0.5) * 50,
        vy: -Math.sin(car.angle) * 220 + (Math.random() - 0.5) * 50,
        vz: 15 + Math.random() * 35,
        size: 5 + Math.random() * 4,
        color: this.hasChip('phase_nitro') ? '#39ff9e' : '#00f0ff',
        alpha: 0.9,
        life: 0.24,
        maxLife: 0.24,
      });
    } else {
      car.nitro = Math.min(car.nitroCap, car.nitro + 3.5 * dt);
    }

    // === MARIO KART HOP-AND-LOCK DRIFT SYSTEM ===
    const driftJustPressed = input.drift && !this.driftWasPressed;
    this.driftWasPressed = input.drift;

    if (driftJustPressed) {
      if (car.airborne && car.z - car.groundZ > 26 && !car.trickDone) {
        // Mid-air Jump Trick (off 3D jump ramps)!
        car.trickDone = true;
        car.trickSpin = Math.PI * 2;
        sound.playTrick();
        gamepad.rumbleBoost(2);
        this.spawnParticles(car.x, car.y, car.z, 18, '#ffe64d', 80, 260, 4.5, 0.45);
        this.addFloatingText(car.x, car.y, car.z, 'AIR TRICK!', '#ffe64d', 1.25);
      } else if (!car.airborne) {
        // Mario Kart Hop (clears low laser tripwires & ground mines!)
        car.vz = 195;
        car.airborne = true;
        car.hopWindow = 0.24;
        sound.playHop();
      }
    }

    // Engage locked drift if Space / RB / A is held while steering at speed
    if (input.drift && car.speed > 170) {
      if (!car.isDrifting && Math.abs(steerInput) > 0.2) {
        car.isDrifting = true;
        car.driftDir = Math.sign(steerInput); // LOCKED direction (-1 Left or +1 Right)
        car.driftTime = 0;
        car.driftCharge = 0;
        car.driftTier = 0;
        car.driftSalvoAccum = 0;
        car.driftTrailAccum = 0;
      }

      if (car.isDrifting) {
        car.driftTime += dt;
        // Steering INTO the drift charges mini-turbo faster (continuous analog + digital!)
        const intoDrift = steerInput * car.driftDir; // -1 counter-steer .. +1 tight apex
        const inputChargeBonus = 0.98 + intoDrift * 0.4;
        const chargeSpeed =
          (this.run.chassisId === 'phantom_blade' ? 1.3 : 1.0) *
          (this.hasChip('perpetual_slide') ? 1.3 : 1.0) *
          car.driftControl *
          inputChargeBonus;
        car.driftCharge = Math.min(3.1, car.driftCharge + dt * 1.15 * chargeSpeed);

        const prevTier = car.driftTier;
        car.driftTier =
          car.driftCharge >= 2.45 ? 3 : car.driftCharge >= 1.55 ? 2 : car.driftCharge >= 0.72 ? 1 : 0;

        if (car.driftTier > prevTier) {
          sound.playUiClick(car.driftTier >= 2);
          gamepad.rumble(0.12 + car.driftTier * 0.06, 0.26, 55);
        }

        // Charge nitro while drifting
        const nitroRate = this.hasChip('perpetual_slide') ? 26 : 16;
        car.nitro = Math.min(car.nitroCap, car.nitro + nitroRate * dt);

        // Emit bright colored tire sparks in 3D when grounded
        if (!car.airborne && car.driftTier >= 1) {
          const sparkCol =
            car.driftTier === 3 ? '#ffe64d' : car.driftTier === 2 ? '#ff4d2e' : '#00f0ff';
          const fx = Math.cos(car.angle + car.visualSlipAngle);
          const fy = Math.sin(car.angle + car.visualSlipAngle);
          const rx = -fy;
          const ry = fx;
          for (const side of [-1, 1]) {
            if (Math.random() < 0.75) {
              this.particles.push({
                x: car.x - fx * 18 + rx * side * 10,
                y: car.y - fy * 18 + ry * side * 10,
                z: car.z + 3,
                vx: -fx * (120 + Math.random() * 140) + rx * side * 40,
                vy: -fy * (120 + Math.random() * 140) + ry * side * 40,
                vz: 45 + Math.random() * 85,
                size: 3 + car.driftTier * 1.1,
                color: sparkCol,
                alpha: 1,
                life: 0.25,
                maxLife: 0.25,
              });
            }
          }
        }

        // Flame Wake chip
        if (this.hasChip('flame_wake') && !car.airborne) {
          car.driftTrailAccum += dt;
          if (car.driftTrailAccum >= 0.14) {
            car.driftTrailAccum = 0;
            this.firePatches.push({
              x: car.x - Math.cos(car.angle) * 20,
              y: car.y - Math.sin(car.angle) * 20,
              z: car.z,
              radius: 28,
              ownerId: car.id,
              life: 2.8,
              maxLife: 2.8,
              damagePerSec: 26,
              color: '#ff4500',
            });
          }
        }

        // Drift Salvo chip
        if (this.hasChip('drift_salvo')) {
          car.driftSalvoAccum += dt;
          if (car.driftSalvoAccum >= 0.55) {
            car.driftSalvoAccum = 0;
            this.fireHomingSalvo(car, 2, 13, '#ff3b7f');
          }
        }
      }
    } else if (car.isDrifting) {
      // Drift Released -> Unleash Mario Kart Mini-Turbo!
      const tier = car.driftTier;
      if (tier >= 1) {
        const boostBonus = this.hasChip('thermal_spool') ? 1.38 : 1.0;
        const boostImpulse = (130 + tier * 58) * boostBonus;
        car.vx += Math.cos(car.angle) * boostImpulse;
        car.vy += Math.sin(car.angle) * boostImpulse;
        car.driftBoostTimer = tier === 3 ? 1.55 : tier === 2 ? 1.05 : 0.65;
        car.nitro = Math.min(car.nitroCap, car.nitro + tier * 10);
        if (tier === 3) {
          car.weaponActiveTimer = Math.min(car.weaponMaxActive, car.weaponActiveTimer + 3.0);
        }
        sound.playBoost(1 + tier * 0.16);
        gamepad.rumbleBoost(tier);
        this.shakeAmount = Math.max(this.shakeAmount, 3 + tier * 2);
        this.spawnParticles(
          car.x,
          car.y,
          car.z + 6,
          14 + tier * 8,
          tier === 3 ? '#ffe64d' : tier === 2 ? '#ff4d2e' : '#00f0ff',
          90,
          290,
          4.5,
          0.45,
        );
        this.addFloatingText(
          car.x,
          car.y,
          car.z + 10,
          tier === 3 ? 'ULTRA OVERDRIVE! +3s武装' : tier === 2 ? 'SUPER MINI-TURBO!' : 'MINI-TURBO!',
          tier === 3 ? '#ffe64d' : tier === 2 ? '#ff6b2b' : '#00f0ff',
          tier === 3 ? 1.3 : 1.05,
        );

        if (this.hasChip('thermal_spool')) {
          car.fireRateBuffTimer = 3.2;
          car.weaponActiveTimer = Math.min(car.weaponMaxActive, car.weaponActiveTimer + 1.5);
        }
        if (this.run.chassisId === 'phantom_blade' && tier >= 2) {
          this.fireHomingSalvo(car, 2, 16, '#00f0ff');
        }
        if (this.hasChip('apex_shockwave')) {
          const rad = 155 + tier * 32;
          const dmg = 18 + tier * 12;
          this.spawnShockwave(car.x, car.y, car.z, rad, '#ff3b7f', 0.4);
          this.shakeAmount = Math.max(this.shakeAmount, 8);
          for (const other of this.cars) {
            if (other.id === car.id || !other.alive) continue;
            const d = Math.hypot(other.x - car.x, other.y - car.y);
            if (d < rad && d > 1) {
              other.vx += ((other.x - car.x) / d) * 320;
              other.vy += ((other.y - car.y) / d) * 320;
              this.dealDamage(car, other, dmg, '#ff3b7f');
            }
          }
        }
      }
      car.isDrifting = false;
      car.driftDir = 0;
      car.driftCharge = 0;
      car.driftTier = 0;
      car.driftTime = 0;
    }

    // === STEERING & TRAVEL HEADING ===
    const speedFactor = Math.min(1, car.speed / 130 + 0.35);
    const baseTurn = car.turnRate * speedFactor;

    if (car.isDrifting) {
      // Mario Kart Locked Drift Curve (continuous analog + exact digital match!)
      const intoDrift = steerInput * car.driftDir; // -1 wide outer .. +1 tight inner apex
      const curveFactor =
        intoDrift >= 0 ? 0.56 + intoDrift * 0.48 : 0.56 + intoDrift * 0.42;
      car.angVel = car.driftDir * baseTurn * curveFactor;

      const targetSlip =
        car.driftDir *
        (0.28 + (intoDrift >= 0 ? intoDrift * 0.12 : intoDrift * 0.09));
      car.visualSlipAngle += (targetSlip - car.visualSlipAngle) * Math.min(1, dt * 11);
    } else {
      car.angVel = steerInput * baseTurn * (car.airborne ? 0.55 : 1.0);
      car.visualSlipAngle += (0 - car.visualSlipAngle) * Math.min(1, dt * 12);
    }

    if (car.spinoutTimer > 0) {
      car.angVel += 4.2;
    }

    car.angle = wrapAngle(car.angle + car.angVel * dt);

    // Slipstream Siphon check + Built-in Boss Duel Chase Slipstream
    let slipstreamBonus = 1.0;
    this.playerBossSlipstream = false;
    if (this.hasChip('slipstream_siphon')) {
      for (const other of this.cars) {
        if (other.id === car.id || !other.alive) continue;
        const dx = other.x - car.x;
        const dy = other.y - car.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 45 && dist < 260) {
          const forwardDot = (dx * Math.cos(car.angle) + dy * Math.sin(car.angle)) / dist;
          if (forwardDot > 0.85) {
            car.nitro = Math.min(car.nitroCap, car.nitro + 22 * dt);
            slipstreamBonus = 1.14;
            break;
          }
        }
      }
    }

    if (this.bossCar && this.bossCar.alive && !this.finished && car.speed > 200) {
      const bossLead = this.bossCar.totalProgress - car.totalProgress;
      if (bossLead > 55 && bossLead < 680) {
        this.playerBossSlipstream = true;
        slipstreamBonus = Math.max(slipstreamBonus, this.hasChip('slipstream_siphon') ? 1.2 : 1.14);
        car.nitro = Math.min(car.nitroCap, car.nitro + 14 * dt);
        if (Math.random() < 0.25) {
          this.particles.push({
            x: car.x + Math.cos(car.angle) * 26 + (Math.random() - 0.5) * 18,
            y: car.y + Math.sin(car.angle) * 26 + (Math.random() - 0.5) * 18,
            z: car.z + 6 + Math.random() * 6,
            vx: -Math.cos(car.angle) * 140,
            vy: -Math.sin(car.angle) * 140,
            vz: 4,
            size: 2.6,
            color: '#38bdf8',
            alpha: 0.72,
            life: 0.18,
            maxLife: 0.18,
          });
        }
      }
    }

    const reaperActive = this.hasChip('reaper_protocol') && car.hp < car.maxHp * 0.5;
    const speedCapMult =
      (car.isNitro ? car.nitroPower : 1) *
      (car.driftBoostTimer > 0 ? 1.26 : 1) *
      (car.shockedTimer > 0 ? 0.78 : 1) *
      (reaperActive ? 1.12 : 1) *
      slipstreamBonus;

    const effectiveAccel =
      car.accel *
      (car.isNitro ? 1.55 : 1) *
      (car.driftBoostTimer > 0 ? 1.4 : 1) *
      (this.playerBossSlipstream ? 1.14 : 1);

    if (throttle > 0) {
      car.vx += Math.cos(car.angle) * effectiveAccel * throttle * dt;
      car.vy += Math.sin(car.angle) * effectiveAccel * throttle * dt;
    } else if (throttle < 0) {
      car.vx += Math.cos(car.angle) * effectiveAccel * 0.65 * throttle * dt;
      car.vy += Math.sin(car.angle) * effectiveAccel * 0.65 * throttle * dt;
    }

    const maxSpd = car.topSpeed * speedCapMult;
    const curSpd = Math.hypot(car.vx, car.vy);
    if (curSpd > maxSpd) {
      const blend = Math.max(maxSpd, curSpd - (curSpd - maxSpd) * Math.min(1, dt * 4.5));
      car.vx = (car.vx / curSpd) * blend;
      car.vy = (car.vy / curSpd) * blend;
    }
  }

  private activatePlayerSkill(car: CarEntity) {
    const chassis = getChassisDef(this.run.chassisId);
    car.skillCooldown = car.skillMaxCooldown;
    sound.playSkill();
    gamepad.rumbleSkill();
    this.shakeAmount = Math.max(this.shakeAmount, 7);

    if (chassis.skillId === 'phase_dash') {
      const steps = 6;
      const dashDist = 195;
      for (let i = 0; i < steps; i++) {
        const px = car.x + Math.cos(car.angle) * (dashDist * (i / steps));
        const py = car.y + Math.sin(car.angle) * (dashDist * (i / steps));
        this.firePatches.push({
          x: px,
          y: py,
          z: car.z,
          radius: 30,
          ownerId: car.id,
          life: 2.6,
          maxLife: 2.6,
          damagePerSec: 32,
          color: '#00f0ff',
        });
      }
      car.x += Math.cos(car.angle) * dashDist;
      car.y += Math.sin(car.angle) * dashDist;
      car.vx = Math.cos(car.angle) * Math.max(car.speed, car.topSpeed * 1.28);
      car.vy = Math.sin(car.angle) * Math.max(car.speed, car.topSpeed * 1.28);
      car.phaseTimer = 1.25;
      this.spawnShockwave(car.x, car.y, car.z, 95, '#00f0ff', 0.35);
      this.addFloatingText(car.x, car.y, car.z, '相位突刺!', '#00f0ff', 1.2);
    } else if (chassis.skillId === 'shock_ram') {
      car.shield = 55;
      car.shieldTimer = 3.2;
      car.nitro = Math.min(car.nitroCap, car.nitro + 30);
      this.spawnShockwave(car.x, car.y, car.z, 135, '#ff9500', 0.4);
      this.addFloatingText(car.x, car.y, car.z, '震荡护盾!', '#ff9500', 1.2);
    } else if (chassis.skillId === 'emp_nova') {
      const rad = 300;
      this.spawnShockwave(car.x, car.y, car.z, rad, '#00e1ff', 0.48);
      this.addFloatingText(car.x, car.y, car.z, '磁暴新星!', '#00e1ff', 1.25);
      for (const other of this.cars) {
        if (other.id === car.id || !other.alive) continue;
        const d = Math.hypot(other.x - car.x, other.y - car.y);
        if (d <= rad) {
          other.shockedTimer = Math.max(other.shockedTimer, 3.8);
          this.dealDamage(car, other, 38, '#00e1ff');
          this.arcBeams.push({
            x1: car.x,
            y1: car.y,
            z1: car.z + 12,
            x2: other.x,
            y2: other.y,
            z2: other.z + 12,
            color: '#00e1ff',
            life: 0.3,
            maxLife: 0.3,
            width: 3.5,
          });
        }
      }
      for (const m of this.track.mines) {
        if (m.alive && Math.hypot(m.x - car.x, m.y - car.y) <= rad) {
          m.alive = false;
          m.respawnTimer = 14;
          this.spawnParticles(m.x, m.y, m.z, 10, '#00e1ff', 40, 160, 3, 0.35);
        }
      }
    } else if (chassis.skillId === 'overclock_shift') {
      car.overclockTimer = 3.2;
      car.phaseTimer = 3.2;
      car.fireRateBuffTimer = 3.2;
      car.weaponActiveTimer = Math.max(car.weaponActiveTimer, 4.0);
      car.nitro = car.nitroCap;
      this.spawnShockwave(car.x, car.y, car.z, 145, '#39ff9e', 0.45);
      this.addFloatingText(car.x, car.y, car.z, '时间膨胀! +武装', '#39ff9e', 1.25);
    }
  }

  private updateAiControl(car: CarEntity, dt: number) {
    const N = this.track.points.length;
    const lookAheadSteps = car.isBoss ? 11 : 9;
    const targetIdx = (car.trackIdx + lookAheadSteps) % N;
    const targetPt = this.track.points[targetIdx];
    const aheadCurv = this.track.points[(car.trackIdx + 6) % N].curvature;

    const gapToPlayer = this.player.alive ? this.player.totalProgress - car.totalProgress : 0;

    car.aiSkillTimer -= dt;
    if (car.aiSkillTimer <= 0) {
      car.aiSkillTimer = 2.0 + Math.random() * 2.2;
      car.aiTargetOffset = (Math.random() - 0.5) * targetPt.width * 1.05;

      // Straightaway AI Nitro burst (Boss NEVER spams nitro once 16M+ ahead or while overheated!)
      if (
        !this.finished &&
        this.raceTime > 3.5 &&
        car.aiNitroTimer <= 0 &&
        Math.abs(aheadCurv) < 0.00055 &&
        (car.isBoss ? gapToPlayer > -160 && car.bossOverheatTimer <= 0 : gapToPlayer > -260)
      ) {
        const nitroChance = car.isBoss
          ? 0.52
          : car.isElite
            ? 0.56
            : Math.min(0.62, 0.36 + this.node.layer * 0.045);
        if (Math.random() < nitroChance) {
          car.aiNitroTimer = car.isBoss ? 1.15 : 1.35;
        }
      }
    }

    let aimX = targetPt.x + targetPt.nx * car.aiTargetOffset;
    let aimY = targetPt.y + targetPt.ny * car.aiTargetOffset;

    // Contest & steal Weapon Charge Prisms when unarmed
    if (car.weaponActiveTimer <= 0 && this.raceTime > 2.5) {
      let bestPodDist = 270;
      let bestPod: { x: number; y: number } | null = null;
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      for (const pod of this.track.weaponPods) {
        if (!pod.alive) continue;
        const dx = pod.x - car.x;
        const dy = pod.y - car.y;
        const d = Math.hypot(dx, dy);
        if (d < bestPodDist && d > 12) {
          const forwardDot = (dx * fx + dy * fy) / d;
          if (forwardDot > 0.35) {
            bestPodDist = d;
            bestPod = pod;
          }
        }
      }
      if (bestPod) {
        aimX = aimX * 0.38 + bestPod.x * 0.62;
        aimY = aimY * 0.38 + bestPod.y * 0.62;
      }
    }

    if ((car.bossId === 'crimson_tyrant' || car.aiAggression > 0.72) && this.player.alive) {
      const distP = Math.hypot(this.player.x - car.x, this.player.y - car.y);
      if (distP < 220 && distP > 30) {
        aimX = aimX * 0.58 + this.player.x * 0.42;
        aimY = aimY * 0.58 + this.player.y * 0.42;
      }
    }

    for (const m of this.track.mines) {
      if (!m.alive || m.ownerId === car.id) continue;
      const d = Math.hypot(m.x - car.x, m.y - car.y);
      if (d < 95 && d > 1) {
        aimX += ((car.x - m.x) / d) * 75;
        aimY += ((car.y - m.y) / d) * 75;
      }
    }

    const desiredAngle = Math.atan2(aimY - car.y, aimX - car.x);
    let diff = wrapAngle(desiredAngle - car.angle);
    if (car.spinoutTimer > 0) diff += 4.2 * dt;
    const maxTurn = car.turnRate * 1.35 * dt;
    const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff));
    car.angle = wrapAngle(car.angle + appliedTurn);
    car.steerVisual += (Math.max(-1, Math.min(1, diff * 2.5)) - car.steerVisual) * Math.min(1, dt * 8);

    car.isDrifting = Math.abs(aheadCurv) > 0.0011 && car.speed > 280;
    const targetSlip = car.isDrifting ? Math.sign(aheadCurv) * 0.28 : 0;
    car.visualSlipAngle += (targetSlip - car.visualSlipAngle) * Math.min(1, dt * 8);

    let paceMult = 1.0;
    if (this.player.alive && !this.finished) {
      if (car.isBoss) {
        // Dynamic Close-Quarters Boss Duel Pacing: NEVER vanishes out of sight, ALWAYS stays interactive!
        if (gapToPlayer < -540) paceMult = 0.68;
        else if (gapToPlayer < -360) paceMult = 0.77;
        else if (gapToPlayer < -210) paceMult = 0.87;
        else if (gapToPlayer > 620) paceMult = 1.22;
        else if (gapToPlayer > 260) paceMult = 1.13;
      } else {
        // Mid/late stage rivals maintain lively racing pressure
        if (gapToPlayer > 480) paceMult = Math.min(1.2, 1.1 + this.node.layer * 0.022);
        else if (gapToPlayer < -950) paceMult = 0.9;
      }
    }
    const curveSlow = Math.abs(aheadCurv) > 0.0017 ? 0.85 : Math.abs(aheadCurv) > 0.0011 ? 0.93 : 1.0;
    const shockSlow = car.shockedTimer > 0 ? 0.74 : 1.0;
    const bossBoost = car.isBoss && car.bossPhase2 ? 1.05 : 1.0;
    const overheatSlow = car.isBoss && car.bossOverheatTimer > 0 ? 0.88 : 1.0;
    const nitroBoost = car.isNitro ? car.nitroPower : 1.0;

    const targetSpeed =
      car.topSpeed * paceMult * curveSlow * shockSlow * bossBoost * overheatSlow * nitroBoost;
    const accel = car.accel * (car.isNitro ? 1.4 : 1);
    car.vx += Math.cos(car.angle) * accel * dt;
    car.vy += Math.sin(car.angle) * accel * dt;

    if (car.isNitro && Math.random() < 0.45) {
      const bx = car.x - Math.cos(car.angle) * 24;
      const by = car.y - Math.sin(car.angle) * 24;
      this.particles.push({
        x: bx,
        y: by,
        z: car.z + 6,
        vx: -Math.cos(car.angle) * 190,
        vy: -Math.sin(car.angle) * 190,
        vz: 18,
        size: 4.5,
        color: car.accent,
        alpha: 0.85,
        life: 0.2,
        maxLife: 0.2,
      });
    }

    const spd = Math.hypot(car.vx, car.vy);
    if (spd > targetSpeed) {
      const newSpd = spd - (spd - targetSpeed) * Math.min(1, dt * 4);
      car.vx = (car.vx / spd) * newSpd;
      car.vy = (car.vy / spd) * newSpd;
    }

    if (car.isBoss && !this.finished && this.player.alive) {
      this.updateBossAbilities(car, dt);
    }
  }

  private triggerBossPhase2(boss: CarEntity) {
    boss.bossPhase2 = true;
    boss.bossOverheatTimer = 0;
    boss.weaponActiveTimer = Math.max(boss.weaponActiveTimer, 5.5);
    const def = BOSSES[boss.bossId!];
    sound.playSkill();
    sound.setIntense(true);
    this.shakeAmount = 14;
    this.spawnShockwave(boss.x, boss.y, boss.z, 260, def.color, 0.6);
    this.showBanner(`⚠️ 王牌二阶段狂暴：${def.phase2Name}！`, def.color, 2.8);
    this.showBossTaunt(boss.name, '好戏才刚刚开始——全功率解放！', 3.4);
    this.addFloatingText(boss.x, boss.y, boss.z + 18, def.phase2Name, def.color, 1.35);
  }

  private updateBossAbilities(boss: CarEntity, dt: number) {
    // 1. Overheat Break Window (Boss slows 12% and takes +40% damage after each signature skill!)
    if (boss.bossOverheatTimer > 0) {
      boss.bossOverheatTimer = Math.max(0, boss.bossOverheatTimer - dt);
      if (Math.random() < 0.55) {
        this.particles.push({
          x: boss.x + (Math.random() - 0.5) * 20,
          y: boss.y + (Math.random() - 0.5) * 20,
          z: boss.z + 14,
          vx: (Math.random() - 0.5) * 40,
          vy: (Math.random() - 0.5) * 40,
          vz: 55 + Math.random() * 45,
          size: 5.2,
          color: Math.random() < 0.45 ? '#ffe64d' : '#e2e8f0',
          alpha: 0.78,
          life: 0.36,
          maxLife: 0.36,
        });
      }
    }

    if (boss.bossId === 'neon_phantom' && (boss.isDrifting || boss.bossPhase2)) {
      boss.driftTrailAccum += dt;
      if (boss.driftTrailAccum >= 0.25) {
        boss.driftTrailAccum = 0;
        this.firePatches.push({
          x: boss.x - Math.cos(boss.angle) * 24,
          y: boss.y - Math.sin(boss.angle) * 24,
          z: boss.z,
          radius: 24,
          ownerId: boss.id,
          life: 1.9,
          maxLife: 1.9,
          damagePerSec: 18,
          color: '#00f0ff',
        });
      }
    }

    const p2 = boss.bossPhase2;

    // 2. Active Ability Telegraph -> Execute -> Trigger Overheat Break!
    if (boss.bossTelegraphTimer > 0) {
      boss.bossTelegraphTimer -= dt;
      if (Math.random() < 0.65) {
        this.particles.push({
          x: boss.x + (Math.random() - 0.5) * 34,
          y: boss.y + (Math.random() - 0.5) * 34,
          z: boss.z + 14,
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60,
          vz: 50,
          size: 4.2,
          color: boss.accent,
          alpha: 0.9,
          life: 0.24,
          maxLife: 0.24,
        });
      }
      if (boss.bossTelegraphTimer > 0) return;

      boss.bossTelegraphLabel = '';
      if (boss.bossId === 'neon_phantom') {
        if (p2) {
          // Duel-range stylish blink inside player's forward sightline (never escapes off the map!)
          this.spawnParticles(boss.x, boss.y, boss.z, 18, '#00f0ff', 60, 220, 4, 0.4);
          const desiredS = Math.min(
            this.player.trackS + 210,
            Math.max(boss.trackS + 40, this.player.trackS + 125),
          );
          const blinkPt = sampleTrackAtS(this.track, desiredS);
          const lat = (Math.random() - 0.5) * 68;
          boss.x = blinkPt.x + blinkPt.nx * lat;
          boss.y = blinkPt.y + blinkPt.ny * lat;
          boss.z = getBankedHeight(blinkPt, lat);
          boss.angle = Math.atan2(blinkPt.ty, blinkPt.tx);
        }
        this.spawnShockwave(boss.x, boss.y, boss.z, 115, '#ff2a78', 0.38);
        const baseA = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        const halfSpread = p2 ? 2 : 1;
        for (let k = -halfSpread; k <= halfSpread; k++) {
          const a = baseA + k * 0.22;
          this.projectiles.push({
            id: this.nextProjId++,
            ownerId: boss.id,
            kind: 'boss_orb',
            x: boss.x,
            y: boss.y,
            z: boss.z + 10,
            vx: Math.cos(a) * 510,
            vy: Math.sin(a) * 510,
            vz: 0,
            angle: a,
            damage: 11,
            life: 1.45,
            maxLife: 1.45,
            color: '#ff2a78',
            homing: false,
            radius: 7,
          });
        }
        sound.playShot('railgun');
      } else if (boss.bossId === 'crimson_tyrant') {
        this.track.mines.push({
          id: this.nextMineId++,
          x: boss.x - Math.cos(boss.angle) * 32,
          y: boss.y - Math.sin(boss.angle) * 32,
          z: boss.z,
          radius: 19,
          alive: true,
          respawnTimer: 999,
          ownerId: boss.id,
          damage: 16,
          isFlame: true,
        });
        if (p2) {
          boss.vx += Math.cos(boss.angle) * 145;
          boss.vy += Math.sin(boss.angle) * 145;
          this.spawnShockwave(boss.x, boss.y, boss.z, 150, '#ff3344', 0.42);
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + boss.angle;
            this.projectiles.push({
              id: this.nextProjId++,
              ownerId: boss.id,
              kind: 'boss_mortar',
              x: boss.x,
              y: boss.y,
              z: boss.z + 10,
              vx: Math.cos(a) * 380,
              vy: Math.sin(a) * 380,
              vz: 0,
              angle: a,
              damage: 11,
              life: 1.4,
              maxLife: 1.4,
              color: '#ff6b00',
              homing: false,
              radius: 8,
            });
          }
          sound.playBoost(0.8);
        }
      } else if (boss.bossId === 'volt_stalker') {
        const strikeCount = p2 ? 3 : 1;
        for (let i = 0; i < strikeCount; i++) {
          const aheadS = this.player.trackS + 195 + i * 125;
          const pt = sampleTrackAtS(this.track, aheadS);
          const lat = (Math.random() - 0.5) * pt.width * 1.0;
          this.lightningStrikes.push({
            x: pt.x + pt.nx * lat,
            y: pt.y + pt.ny * lat,
            z: getBankedHeight(pt, lat),
            radius: 54,
            timer: 1.2 + i * 0.28,
            maxTimer: 1.2 + i * 0.28,
            struck: false,
            damage: 16,
            ownerId: boss.id,
          });
        }
        if (p2) this.fireHomingSalvo(boss, 1, 10, '#ffe64d');
      }

      // Open a rewarding 2.8s Overheat Break Window after every signature attack!
      boss.bossOverheatTimer = 2.8;
      boss.bossAbilityTimer = p2 ? 5.6 : 6.8;
      this.spawnShockwave(boss.x, boss.y, boss.z, 125, '#ffe64d', 0.42);
      this.addFloatingText(boss.x, boss.y, boss.z + 24, '💥 过热破防! 承伤+40%', '#ffe64d', 1.3);
      if (!this.bossOverheatTauntPlayed || this.bossTauntTimer <= 0) {
        this.bossOverheatTauntPlayed = true;
        this.showBossTaunt(boss.name, '啧，核心过热了……别趁机靠近！', 2.8);
      }
      return;
    }

    // 3. Countdown to next Telegraphed Signature Skill (paused while overheated)
    if (boss.bossOverheatTimer > 0) return;
    boss.bossAbilityTimer -= dt;
    if (boss.bossAbilityTimer > 0) return;

    // Periodic natural Boss weapon overcharge in addition to stealing track prisms
    if (boss.weaponActiveTimer <= 0.5 && Math.random() < (p2 ? 0.6 : 0.45)) {
      boss.weaponActiveTimer = Math.max(boss.weaponActiveTimer, p2 ? 4.8 : 3.8);
      this.addFloatingText(boss.x, boss.y, boss.z + 16, '王牌武装充能!', boss.accent, 1.0);
    }

    // Start 1.05s Skill Telegraph so player can read & dodge!
    boss.bossTelegraphTimer = 1.05;
    if (boss.bossId === 'neon_phantom') {
      boss.bossTelegraphLabel = p2 ? '⚡ 相位闪现弹幕蓄力！' : '💠 高能等离子扇射蓄力！';
    } else if (boss.bossId === 'crimson_tyrant') {
      boss.bossTelegraphLabel = p2 ? '🔥 熔核迫击风暴蓄力！' : '💣 烈焰爆雷投掷预警！';
    } else {
      boss.bossTelegraphLabel = p2 ? '🌩️ 轨道雷暴矩阵锁定！' : '🌩️ 轨道雷击预警！';
    }
    this.spawnShockwave(boss.x, boss.y, boss.z, 130, boss.accent, 0.4);
    this.addFloatingText(boss.x, boss.y, boss.z + 22, '⚠️ 大招蓄力!', '#ffe64d', 1.2);
    sound.playUiClick(true);
  }

  private integrateCarPhysics(car: CarEntity, dt: number) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;

    const vForward = car.vx * fx + car.vy * fy;
    const vLateral = car.vx * rx + car.vy * ry;

    // Mario Kart tight tracking grip: velocity follows heading cleanly with ZERO unwanted boat-slide!
    const isRain = this.activeMutators.includes('emp_rain');
    let grip = car.isDrifting ? 11.5 * car.driftControl : 16.5;
    if (isRain) grip *= 0.78;

    const newLateral = vLateral * Math.exp(-grip * dt);
    const forwardDrag =
      car.isDrifting && !(car.isPlayer && this.hasChip('perpetual_slide')) ? 0.34 : 0.24;
    const newForward = vForward * Math.exp(-forwardDrag * dt);

    car.vx = fx * newForward + rx * newLateral;
    car.vy = fy * newForward + ry * newLateral;

    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.speed = Math.hypot(car.vx, car.vy);

    // Project to 3D banked road surface (or shortcut bridge)
    const proj = projectToTrack(this.track, car.x, car.y, car.trackIdx);
    const shortcutZ = getShortcutHeight(this.track, car.x, car.y);
    const groundZ = shortcutZ !== null ? shortcutZ : proj.surfaceZ;
    car.groundZ = groundZ;
    car.roadBank += ((shortcutZ !== null ? 0 : proj.point.bankAngle) - car.roadBank) * Math.min(1, dt * 10);
    car.roadSlope += (proj.point.slope - car.roadSlope) * Math.min(1, dt * 10);

    // 3D Vertical Hop & Jump Physics
    if (car.airborne) {
      car.vz -= 1050 * dt;
      car.z += car.vz * dt;
      if (car.z <= groundZ && car.vz <= 0) {
        car.z = groundZ;
        car.vz = 0;
        car.airborne = false;
        // Award Air Trick landing boost!
        if (car.trickDone) {
          car.trickDone = false;
          car.driftBoostTimer = Math.max(car.driftBoostTimer, 0.95);
          car.nitro = Math.min(car.nitroCap, car.nitro + 24);
          car.weaponActiveTimer = Math.min(car.weaponMaxActive, car.weaponActiveTimer + 3.0);
          car.vx += Math.cos(car.angle) * 160;
          car.vy += Math.sin(car.angle) * 160;
          sound.playBoost(1.3);
          this.spawnShockwave(car.x, car.y, car.z, 90, '#ffe64d', 0.35);
          this.addFloatingText(car.x, car.y, car.z, 'TRICK BOOST! +3s武装', '#ffe64d', 1.2);
        }
      }
    } else {
      car.z = groundZ;
      car.vz = 0;
    }

    // Wrong-way detection for player HUD
    if (car.isPlayer) {
      const fwdDot = fx * proj.point.tx + fy * proj.point.ty;
      car.wrongWay = fwdDot < -0.32 && car.speed > 55;
    }

    // Smooth Wall-Gliding Guardrails (never gets stuck!)
    const maxLat = proj.point.width - 15;
    if (Math.abs(proj.lateralOffset) > maxLat && shortcutZ === null) {
      const sign = Math.sign(proj.lateralOffset);
      const excess = Math.abs(proj.lateralOffset) - maxLat;
      car.x -= proj.point.nx * sign * excess;
      car.y -= proj.point.ny * sign * excess;

      // Project velocity along forward tangent + slight inward rebound
      const vOut = car.vx * proj.point.nx * sign + car.vy * proj.point.ny * sign;
      const vTan = car.vx * proj.point.tx + car.vy * proj.point.ty;
      if (vOut > 0) {
        const hasSlingshot = car.isPlayer && this.hasChip('wall_slingshot');
        // Wall scraping no longer damages hull HP — primary penalty is speed loss & rhythm break!
        const impactRatio = Math.min(1, Math.max(0, (vOut - 35) / 260));
        const slowMult = hasSlingshot ? 0.92 : 0.84 - impactRatio * 0.26;
        const preservedFwd = hasSlingshot
          ? Math.max(vTan * 0.92, Math.min(car.speed * 0.9, car.topSpeed))
          : Math.max(80, vTan * slowMult);
        const rebound = -Math.min(72, vOut * 0.34);
        car.vx = proj.point.tx * preservedFwd + proj.point.nx * sign * rebound;
        car.vy = proj.point.ty * preservedFwd + proj.point.ny * sign * rebound;

        // Gently guide nose back toward road direction & prevent nose-diving past 48 deg into the barrier!
        const roadAngle = Math.atan2(proj.point.ty, proj.point.tx);
        const relAngle = wrapAngle(car.angle - roadAngle);
        const clampedRel = Math.max(-0.84, Math.min(0.84, relAngle * 0.72));
        car.angle = wrapAngle(roadAngle + clampedRel);

        if (vOut > 85 && !this.wallHitCooldown.has(car.id)) {
          this.wallHitCooldown.set(car.id, 0.5);
          this.spawnParticles(car.x, car.y, car.z + 6, 12, '#ffaa00', 70, 230, 3.5, 0.35);
          if (car.isPlayer) {
            sound.playImpact(vOut > 200);
            gamepad.rumbleBump();
            this.shakeAmount = Math.max(this.shakeAmount, Math.min(8, vOut * 0.025));
            if (hasSlingshot) {
              car.nitro = Math.min(car.nitroCap, car.nitro + 18);
              car.vx += proj.point.tx * 175;
              car.vy += proj.point.ty * 175;
              this.addFloatingText(car.x, car.y, car.z, '弹射加速! +N2O', '#ffe64d', 1.0);
            } else {
              if (vOut > 135) {
                car.driftCharge *= 0.45;
                this.addFloatingText(car.x, car.y, car.z + 8, '撞墙减速', '#ffaa00', 0.9);
              }
            }
          }
        }
      }
    }
  }

  private updateCarTrackProgress(car: CarEntity, _dt: number) {
    const proj = projectToTrack(this.track, car.x, car.y, car.trackIdx);
    const prevS = car.trackS;
    car.trackIdx = proj.idx;
    car.trackS = proj.s;
    car.lateralOffset = proj.lateralOffset;

    const quarter = Math.floor((proj.s / this.track.totalLength) * 4);
    if (quarter === car.maxCheckpoint + 1) {
      car.maxCheckpoint = quarter;
    }

    if (
      prevS > this.track.totalLength * 0.72 &&
      proj.s < this.track.totalLength * 0.28 &&
      car.maxCheckpoint >= 2
    ) {
      car.lap++;
      car.maxCheckpoint = 0;
      if (car.isPlayer && !car.finished) {
        if (car.lap <= this.node.laps) {
          sound.playBoost(1.25);
          this.showBanner(
            car.lap === this.node.laps
              ? 'FINAL LAP // 最终圈！'
              : `LAP ${car.lap} / ${this.node.laps}`,
            car.lap === this.node.laps ? '#ff2a78' : '#00f0ff',
            1.6,
          );
        }
      }
      if (car.lap > this.node.laps && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
      }
    }

    const effectiveLap =
      car.lap === 1 && car.maxCheckpoint === 0 && proj.s > this.track.totalLength * 0.75 ? 0 : car.lap;
    car.totalProgress = effectiveLap * this.track.totalLength + proj.s;
  }

  private updateCarWeapon(car: CarEntity, dt: number) {
    // Track nearest living target inside forward ±70° combat cone (or close side-by-side <130)
    // Rivals also engage each other instead of 4v1 tunnel-visioning the player!
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    let bestTarget: CarEntity | null = null;
    let bestDist = car.weaponRange;
    for (const other of this.cars) {
      if (other.id === car.id || !other.alive || other.phaseTimer > 0) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d < bestDist && d > 1) {
        const forwardDot = (dx * fx + dy * fy) / d;
        if (forwardDot > 0.34 || d < 130) {
          bestDist = d;
          bestTarget = other;
        }
      }
    }

    car.lockedTargetId = bestTarget ? bestTarget.id : null;
    if (bestTarget) {
      car.turretAngle = Math.atan2(bestTarget.y - car.y, bestTarget.x - car.x);
    }

    car.weaponCooldown = Math.max(0, car.weaponCooldown - dt);
    // Start-line 4s ceasefire + Blur/Mario Kart timed Weapon Charge Prism gate
    if (this.raceTime < 4.0 || car.weaponActiveTimer <= 0 || car.weaponCooldown > 0 || !bestTarget) {
      return;
    }

    const aimAngle = car.turretAngle;
    const rateMult =
      (car.fireRateBuffTimer > 0 ? 1.38 : 1) * (car.overclockTimer > 0 ? 1.25 : 1);
    car.weaponCooldown = 1 / Math.max(0.25, car.weaponRate * rateMult);
    if (!car.isPlayer && car.weaponKind === 'swarm_missile') {
      // Prevent rival homing-missile spam
      car.weaponCooldown *= 1.9;
    }

    const dmg = this.computeAttackDamage(car, bestTarget, car.weaponDmg);
    const col = car.isPlayer ? car.color : car.accent;

    if (car.isPlayer) sound.playShot(car.weaponKind);

    if (car.weaponKind === 'autocannon') {
      const lead = bestDist / 840;
      const lx = bestTarget.x + bestTarget.vx * lead * 0.45;
      const ly = bestTarget.y + bestTarget.vy * lead * 0.45;
      const a = Math.atan2(ly - car.y, lx - car.x) + (Math.random() - 0.5) * 0.045;
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: car.id,
        kind: 'autocannon',
        x: car.x + Math.cos(a) * 20,
        y: car.y + Math.sin(a) * 20,
        z: car.z + 11,
        vx: Math.cos(a) * 860 + car.vx * 0.2,
        vy: Math.sin(a) * 860 + car.vy * 0.2,
        vz: ((bestTarget.z - car.z) / Math.max(0.15, lead)) * 0.8,
        angle: a,
        damage: dmg,
        life: 0.72,
        maxLife: 0.72,
        color: col,
        homing: car.isPlayer && this.hasChip('smart_munitions'),
        targetId: bestTarget.id,
        radius: 5.5,
      });
    } else if (car.weaponKind === 'arc_coil') {
      this.arcBeams.push({
        x1: car.x,
        y1: car.y,
        z1: car.z + 12,
        x2: bestTarget.x,
        y2: bestTarget.y,
        z2: bestTarget.z + 12,
        color: '#00f0ff',
        life: 0.2,
        maxLife: 0.2,
        width: 3.5,
      });
      bestTarget.shockedTimer = Math.max(bestTarget.shockedTimer, 2.2);
      const arcMeta = PROJECTILE_STAT_META.arc_coil;
      this.dealDamage(car, bestTarget, dmg, '#00f0ff', {
        source: 'weapon',
        originX: car.x,
        originY: car.y,
        statKey: arcMeta.key,
        statLabel: arcMeta.label,
        statIcon: arcMeta.icon,
        statColor: arcMeta.color,
      });
      this.tryArcChain(car, bestTarget, dmg * 0.65, true);
    } else if (car.weaponKind === 'swarm_missile') {
      this.fireHomingSalvo(car, car.isPlayer ? 2 : 1, dmg, col, bestTarget);
    } else if (car.weaponKind === 'plasma_scatter') {
      const pellets = car.isPlayer || car.isBoss ? 5 : 3;
      for (let i = 0; i < pellets; i++) {
        const spread = (i - (pellets - 1) / 2) * 0.14;
        const a = aimAngle + spread;
        this.projectiles.push({
          id: this.nextProjId++,
          ownerId: car.id,
          kind: 'plasma_scatter',
          x: car.x + Math.cos(a) * 20,
          y: car.y + Math.sin(a) * 20,
          z: car.z + 10,
          vx: Math.cos(a) * 720 + car.vx * 0.2,
          vy: Math.sin(a) * 720 + car.vy * 0.2,
          vz: 0,
          angle: a,
          damage: dmg,
          life: 0.44,
          maxLife: 0.44,
          color: '#ff9500',
          homing: false,
          radius: 6,
        });
      }
    } else if (car.weaponKind === 'railgun') {
      const beamLen = car.weaponRange;
      const ex = car.x + Math.cos(aimAngle) * beamLen;
      const ey = car.y + Math.sin(aimAngle) * beamLen;
      this.arcBeams.push({
        x1: car.x,
        y1: car.y,
        z1: car.z + 12,
        x2: ex,
        y2: ey,
        z2: bestTarget.z + 12,
        color: car.isPlayer ? '#39ff9e' : '#ff2a78',
        life: 0.26,
        maxLife: 0.26,
        width: 5.5,
      });
      const railMeta = PROJECTILE_STAT_META.railgun;
      for (const other of this.cars) {
        if (other.id === car.id || !other.alive || other.phaseTimer > 0) continue;
        const d = pointToSegmentDist(other.x, other.y, car.x, car.y, ex, ey);
        if (d < 26) {
          this.dealDamage(car, other, dmg, car.isPlayer ? '#39ff9e' : '#ff2a78', {
            source: 'weapon',
            originX: car.x,
            originY: car.y,
            statKey: railMeta.key,
            statLabel: railMeta.label,
            statIcon: railMeta.icon,
            statColor: railMeta.color,
          });
          this.spawnParticles(other.x, other.y, other.z + 8, 12, '#39ff9e', 50, 200, 3.5, 0.35);
          this.tryArcChain(car, other, dmg * 0.5, false);
        }
      }
    }
  }

  private fireHomingSalvo(
    car: CarEntity,
    count: number,
    dmg: number,
    color: string,
    preferredTarget?: CarEntity,
  ) {
    let target: CarEntity | null = preferredTarget && preferredTarget.alive ? preferredTarget : null;
    if (!target) {
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      let bestD = car.isPlayer ? 580 : 420;
      for (const o of this.cars) {
        if (o.id === car.id || !o.alive || o.phaseTimer > 0) continue;
        const dx = o.x - car.x;
        const dy = o.y - car.y;
        const d = Math.hypot(dx, dy);
        if (d < bestD && d > 1) {
          if (!car.isPlayer) {
            const fwdDot = (dx * fx + dy * fy) / d;
            if (fwdDot < 0.1 && d > 160) continue;
          }
          bestD = d;
          target = o;
        }
      }
    }
    if (!target) return;

    const isPlayerShot = car.isPlayer;
    const initSpeed = isPlayerShot ? 440 : 385;
    const life = isPlayerShot ? 1.65 : 1.25;
    const turnRate = isPlayerShot ? 6.2 : 2.35;
    const accelRate = isPlayerShot ? 180 : 55;

    for (let i = 0; i < count; i++) {
      const side = count === 1 ? 0 : i % 2 === 0 ? -1 : 1;
      const launchAngle = car.angle + side * 0.58;
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: car.id,
        kind: 'swarm_missile',
        x: car.x + Math.cos(launchAngle) * 16,
        y: car.y + Math.sin(launchAngle) * 16,
        z: car.z + 14,
        vx: Math.cos(launchAngle) * initSpeed + car.vx * 0.28,
        vy: Math.sin(launchAngle) * initSpeed + car.vy * 0.28,
        vz: 68,
        angle: launchAngle,
        damage: dmg,
        life,
        maxLife: life,
        color,
        homing: true,
        targetId: target.id,
        radius: 6.5,
        turnRate,
        accelRate,
      });
    }
  }

  private computeAttackDamage(attacker: CarEntity, target: CarEntity, base: number): number {
    let dmg = base;
    if (attacker.isPlayer) {
      if (this.hasChip('velocity_overclock')) {
        const ratio = Math.min(1, attacker.speed / Math.max(1, attacker.topSpeed));
        dmg *= 1 + ratio * 0.45;
      }
      if (this.hasChip('smart_munitions') && target.totalProgress > attacker.totalProgress) {
        dmg *= 1.3;
      }
      if (this.hasChip('reaper_protocol') && attacker.hp < attacker.maxHp * 0.5) {
        dmg *= 1.55;
      }
    }
    return dmg;
  }

  private tryArcChain(attacker: CarEntity, hitTarget: CarEntity, dmg: number, guaranteed: boolean) {
    if (!attacker.isPlayer && !guaranteed) return;
    const chance =
      (guaranteed ? 1 : 0) +
      (attacker.isPlayer && this.hasChip('arc_cascade') ? 0.4 : 0) +
      (attacker.isPlayer && this.run.chassisId === 'volt_viper' ? 0.25 : 0);
    if (chance <= 0 || Math.random() > chance) return;

    let nearest: CarEntity | null = null;
    let bestD = 240;
    for (const o of this.cars) {
      if (o.id === attacker.id || o.id === hitTarget.id || !o.alive) continue;
      const d = Math.hypot(o.x - hitTarget.x, o.y - hitTarget.y);
      if (d < bestD) {
        bestD = d;
        nearest = o;
      }
    }
    if (nearest) {
      this.arcBeams.push({
        x1: hitTarget.x,
        y1: hitTarget.y,
        z1: hitTarget.z + 12,
        x2: nearest.x,
        y2: nearest.y,
        z2: nearest.z + 12,
        color: '#00f0ff',
        life: 0.22,
        maxLife: 0.22,
        width: 2.8,
      });
      nearest.shockedTimer = Math.max(nearest.shockedTimer, 2.0);
      const arcMeta = PROJECTILE_STAT_META.arc_coil;
      this.dealDamage(attacker, nearest, dmg, '#00f0ff', {
        source: 'weapon',
        originX: hitTarget.x,
        originY: hitTarget.y,
        statKey: arcMeta.key,
        statLabel: arcMeta.label,
        statIcon: arcMeta.icon,
        statColor: arcMeta.color,
      });
    }
  }

  private resolveCarCollisions() {
    const minDist = 35;
    for (let i = 0; i < this.cars.length; i++) {
      const a = this.cars[i];
      if (!a.alive || a.phaseTimer > 0) continue;
      for (let j = i + 1; j < this.cars.length; j++) {
        const b = this.cars[j];
        if (!b.alive || b.phaseTimer > 0) continue;
        if (Math.abs(a.z - b.z) > 26) continue; // Allow jumping OVER rivals!

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist && dist > 0.01) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;
          a.x -= nx * overlap * (b.mass / totalMass);
          a.y -= ny * overlap * (b.mass / totalMass);
          b.x += nx * overlap * (a.mass / totalMass);
          b.y += ny * overlap * (a.mass / totalMass);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const closing = rvx * nx + rvy * ny;
          if (closing < 0) {
            const impulse = (-1.65 * closing) / totalMass;
            a.vx -= nx * impulse * b.mass;
            a.vy -= ny * impulse * b.mass;
            b.vx += nx * impulse * a.mass;
            b.vy += ny * impulse * a.mass;

            const impactSpeed = -closing;
            if (impactSpeed > 60) {
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;
              const mz = (a.z + b.z) * 0.5 + 8;
              this.spawnParticles(mx, my, mz, 14, '#ffaa00', 80, 260, 4, 0.35);

              const aFwd = a.vx * nx + a.vy * ny;
              const bFwd = -(b.vx * nx + b.vy * ny);
              const launchGrace = this.raceTime < 4.0 ? 0.35 : 1.0;
              const baseRam = Math.min(48, (impactSpeed - 38) * 0.14) * launchGrace;

              // Only the player's active skill shield grants 2x ram power (AI emergency shield is defensive only!)
              const aShieldBoost = a.isPlayer && a.shieldTimer > 0 ? 2.0 : 1.0;
              const bShieldBoost = b.isPlayer && b.shieldTimer > 0 ? 2.0 : 1.0;
              const aPassive = a.isPlayer && this.run.chassisId === 'anvil_breaker' ? 1.4 : 1.0;

              let dmgToB = this.computeAttackDamage(
                a,
                b,
                baseRam * a.ramPower * aShieldBoost * aPassive * (aFwd > bFwd ? 1.25 : 0.75),
              );
              let dmgToA = this.computeAttackDamage(
                b,
                a,
                baseRam * b.ramPower * bShieldBoost * (bFwd > aFwd ? 1.15 : 0.55),
              );

              // Soften incoming ram damage to player and enforce cooldown against multi-frame pack rubs
              if (b.isPlayer) dmgToB = Math.min(14, dmgToB * 0.55);
              if (a.isPlayer) dmgToA = Math.min(14, dmgToA * 0.55);

              if (dmgToB >= 3 && (!b.isPlayer || this.playerRamDmgCooldown <= 0)) {
                if (b.isPlayer) this.playerRamDmgCooldown = 0.75;
                this.dealDamage(a, b, dmgToB, '#ff9500', {
                  source: 'ram',
                  originX: a.x,
                  originY: a.y,
                });
                if (a.isPlayer) {
                  let vampRatio = this.run.chassisId === 'anvil_breaker' ? 0.12 : 0;
                  if (this.hasChip('vampiric_bumper')) vampRatio += 0.18;
                  if (vampRatio > 0) {
                    const heal = Math.min(18, Math.round(dmgToB * vampRatio));
                    if (heal > 0) {
                      a.hp = Math.min(a.maxHp, a.hp + heal);
                      this.recordPlayerHeal(heal, '撞击吸血');
                      this.addFloatingText(a.x, a.y, a.z + 10, `+${heal} HP`, '#39ff9e', 0.95);
                    }
                  }
                  if (this.hasChip('siege_ram') && impactSpeed > 125) {
                    b.spinoutTimer = 0.65;
                  }
                }
              }
              if (dmgToA >= 3 && (!a.isPlayer || this.playerRamDmgCooldown <= 0)) {
                if (a.isPlayer) this.playerRamDmgCooldown = 0.75;
                this.dealDamage(b, a, dmgToA, '#ff5232', {
                  source: 'ram',
                  originX: b.x,
                  originY: b.y,
                });
              }

              if (a.isPlayer || b.isPlayer) {
                sound.playImpact(impactSpeed > 160);
                this.shakeAmount = Math.max(this.shakeAmount, Math.min(12, impactSpeed * 0.045));
                if (impactSpeed > 180) this.hitstopTimer = 0.032;
              }
            }
          }
        }
      }
    }
  }

  private recordPlayerDamageStat(
    key: string,
    label: string,
    icon: string,
    color: string,
    amount: number,
    countHit = true,
  ) {
    this.totalPlayerDamageTaken += amount;
    let bucket = this.damageStatBuckets.get(key);
    if (!bucket) {
      bucket = { key, label, icon, color, totalDamage: 0, hits: 0, maxSingleHit: 0 };
      this.damageStatBuckets.set(key, bucket);
    }
    bucket.totalDamage += amount;
    if (countHit) {
      bucket.hits += 1;
      bucket.maxSingleHit = Math.max(bucket.maxSingleHit, amount);
    }
  }

  private updatePlayerFeedback(dt: number) {
    if (this.playerDamageFlash > 0) {
      this.playerDamageFlash = Math.max(0, this.playerDamageFlash - dt * 2.5);
    }
    if (this.playerShieldFlash > 0) {
      this.playerShieldFlash = Math.max(0, this.playerShieldFlash - dt * 3.0);
    }
    if (this.playerHealFlash > 0) {
      this.playerHealFlash = Math.max(0, this.playerHealFlash - dt * 2.4);
    }
    if (this.playerHitShakeTimer > 0) {
      this.playerHitShakeTimer = Math.max(0, this.playerHitShakeTimer - dt);
    }
    if (this.playerHitSfxCooldown > 0) {
      this.playerHitSfxCooldown = Math.max(0, this.playerHitSfxCooldown - dt);
    }
    if (this.playerRamDmgCooldown > 0) {
      this.playerRamDmgCooldown = Math.max(0, this.playerRamDmgCooldown - dt);
    }
    if (this.playerLastHitTimer > 0) {
      this.playerLastHitTimer = Math.max(0, this.playerLastHitTimer - dt);
      if (this.playerLastHitTimer <= 0) {
        this.playerLastHitAmount = 0;
        this.playerLastHitLabel = '';
      }
    }

    // Delayed white/red HP trail bar catches down smoothly after brief pause
    if (this.player) {
      if (this.player.hp >= this.playerTrailHp) {
        this.playerTrailHp = this.player.hp;
        this.playerTrailDelay = 0;
      } else if (this.playerTrailDelay > 0) {
        this.playerTrailDelay = Math.max(0, this.playerTrailDelay - dt);
      } else {
        const catchSpeed = Math.max(24, this.player.maxHp * 0.55);
        this.playerTrailHp = Math.max(this.player.hp, this.playerTrailHp - catchSpeed * dt);
      }
    }

    // Flush aggregated continuous DoT (e.g. fire patches) cleanly every ~0.26s
    if (this.playerDotAccum > 0) {
      this.playerDotFlushTimer -= dt;
      if (this.playerDotFlushTimer <= 0 || this.playerDotAccum >= 8 || !this.player?.alive) {
        const amt = this.playerDotAccum;
        const src = this.playerDotSource;
        const col = this.playerDotColor;
        const orig = this.playerDotOrigin;
        const statKey = this.playerDotStatKey;
        this.playerDotAccum = 0;
        this.playerDotOrigin = null;
        const bucket = this.damageStatBuckets.get(statKey);
        if (bucket) {
          bucket.hits += 1;
          bucket.maxSingleHit = Math.max(bucket.maxSingleHit, amt);
        }
        if (amt >= 0.6) {
          this.emitPlayerDamageCallout(amt, src, col, orig, true);
        }
      }
    }

    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      this.damageIndicators[i].life -= dt;
      if (this.damageIndicators[i].life <= 0) {
        this.damageIndicators.splice(i, 1);
      }
    }

    for (let i = this.damageFeed.length - 1; i >= 0; i--) {
      this.damageFeed[i].life -= dt;
      if (this.damageFeed[i].life <= 0) {
        this.damageFeed.splice(i, 1);
      }
    }

    // Subtle cockpit warning beep when hull drops below 30%
    if (this.countdown <= 0 && !this.finished && this.player?.alive) {
      const hpRatio = this.player.hp / Math.max(1, this.player.maxHp);
      if (hpRatio < 0.3) {
        this.lowHpBeepTimer -= dt;
        if (this.lowHpBeepTimer <= 0) {
          sound.playLowHpBeep();
          this.lowHpBeepTimer = 2.6;
        }
      } else {
        this.lowHpBeepTimer = 0.5;
      }
    }
  }

  private pushDamageFeed(
    kind: 'damage' | 'shield' | 'heal',
    amount: number,
    label: string,
    icon: string,
    color: string,
  ) {
    const rounded = Math.max(1, Math.round(amount));
    const head = this.damageFeed[0];
    if (head && head.kind === kind && head.label === label && head.life > head.maxLife - 0.55) {
      head.amount += rounded;
      head.life = head.maxLife;
      return;
    }
    this.damageFeed.unshift({
      id: this.nextDamageLogId++,
      amount: rounded,
      label,
      icon,
      color,
      kind,
      life: 2.1,
      maxLife: 2.1,
    });
    if (this.damageFeed.length > 3) {
      this.damageFeed.length = 3;
    }
  }

  private emitPlayerDamageCallout(
    amount: number,
    source: DamageSourceKind,
    color: string,
    origin: { x: number; y: number } | null,
    fromDot = false,
    customLabel?: string,
    customIcon?: string,
  ) {
    const rounded = Math.max(1, Math.round(amount));
    const meta = DAMAGE_SOURCE_META[source] || DAMAGE_SOURCE_META.unknown;
    const label = customLabel || meta.label;
    const icon = customIcon || meta.icon;

    if (this.playerLastHitTimer > 0.55) {
      this.playerLastHitAmount += rounded;
    } else {
      this.playerLastHitAmount = rounded;
    }
    this.playerLastHitTimer = 1.3;
    this.playerLastHitLabel = label;
    this.playerHitShakeTimer = 0.24;

    const severity = Math.min(1, Math.max(0.18, amount / Math.max(1, this.player.maxHp * 0.22)));
    this.playerDamageFlash = Math.min(1, Math.max(this.playerDamageFlash, 0.36 + severity * 0.64));
    this.shakeAmount = Math.max(this.shakeAmount, 3.0 + severity * 7.5);

    if (this.playerHitSfxCooldown <= 0) {
      sound.playPlayerHit(severity);
      gamepad.rumbleHit(amount);
      this.playerHitSfxCooldown = fromDot ? 0.22 : 0.11;
    }

    if (origin) {
      this.damageIndicators.push({
        originX: origin.x,
        originY: origin.y,
        life: 0.85,
        maxLife: 0.85,
        intensity: severity,
        color: source === 'lightning' ? '#38bdf8' : source === 'fire' ? '#ff6a00' : '#ff2a5f',
      });
      if (this.damageIndicators.length > 5) {
        this.damageIndicators.shift();
      }
    }

    this.pushDamageFeed('damage', rounded, label, icon, '#ff3b5c');

    const suffix = fromDot ? ` ${icon}` : '';
    this.addFloatingText(
      this.player.x + (Math.random() - 0.5) * 22,
      this.player.y + (Math.random() - 0.5) * 22,
      this.player.z + 16,
      `-${rounded}${suffix}`,
      '#ff3b5c',
      amount >= 18 ? 1.25 : amount >= 8 ? 1.05 : 0.92,
    );
    void color;
  }

  private recordPlayerHeal(amount: number, label: string) {
    const rounded = Math.round(amount);
    if (rounded <= 0) return;
    this.totalPlayerHealed += rounded;
    this.playerHealFlash = Math.min(1, Math.max(this.playerHealFlash, 0.55));
    this.playerTrailHp = Math.max(this.playerTrailHp, this.player.hp);
    this.pushDamageFeed('heal', rounded, label, '💚', '#39ff9e');
  }

  public dealDamage(
    attacker: CarEntity | null,
    target: CarEntity,
    rawAmount: number,
    color: string,
    meta?: DamageMeta,
  ) {
    if (!target.alive || rawAmount <= 0) return;
    if (target.phaseTimer > 0 && attacker !== null) return;

    const isDot = !!meta?.isDot;
    const source: DamageSourceKind = meta?.source ?? (attacker ? 'weapon' : 'unknown');
    const srcDefaults = DAMAGE_SOURCE_META[source] || DAMAGE_SOURCE_META.unknown;
    const statKey = meta?.statKey ?? source;
    const statLabel = meta?.statLabel ?? srcDefaults.label;
    const statIcon = meta?.statIcon ?? srcDefaults.icon;
    const statColor = meta?.statColor ?? srcDefaults.color;
    const origin =
      meta?.originX !== undefined && meta?.originY !== undefined
        ? { x: meta.originX, y: meta.originY }
        : attacker
          ? { x: attacker.x, y: attacker.y }
          : null;

    let amount = rawAmount;
    const isBossBreakHit = target.isBoss && target.bossOverheatTimer > 0 && !!attacker?.isPlayer;
    if (attacker && !attacker.isPlayer && !target.isPlayer) {
      amount *= 0.25;
    }
    if (target.shockedTimer > 0 && attacker?.isPlayer && this.hasChip('static_vuln')) {
      amount *= 1.3;
    }
    if (isBossBreakHit) {
      amount *= 1.4;
    }
    amount *= 1 - target.armorDr;
    // Do NOT clamp fractional per-frame DoT up to 1.0 (fixes 60–144 FPS fire-patch melt!)
    amount = isDot ? Math.max(0.01, amount) : Math.max(1, amount);

    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
      if (target.isPlayer) {
        this.totalPlayerShieldAbsorbed += absorbed;
        this.playerShieldFlash = Math.min(1, Math.max(this.playerShieldFlash, 0.55));
        if (!isDot && absorbed >= 1) {
          if (this.playerHitSfxCooldown <= 0) {
            sound.playShieldHit();
            gamepad.rumbleShield();
            this.playerHitSfxCooldown = 0.1;
          }
          this.pushDamageFeed('shield', absorbed, '护盾吸收', '🛡️', '#00f0ff');
          if (amount <= 0) {
            this.addFloatingText(
              target.x + (Math.random() - 0.5) * 18,
              target.y + (Math.random() - 0.5) * 18,
              target.z + 14,
              `护盾 -${Math.round(absorbed)}`,
              '#00f0ff',
              0.92,
            );
          }
        }
      }
      if (amount <= 0) {
        this.spawnParticles(target.x, target.y, target.z + 10, 6, '#00f0ff', 40, 140, 3, 0.25);
        return;
      }
    }

    target.hp -= amount;
    target.hitFlashTimer = 0.14;

    if (target.isPlayer) {
      this.playerTrailDelay = 0.36;
      if (isDot) {
        this.recordPlayerDamageStat(statKey, statLabel, statIcon, statColor, amount, false);
        this.playerDotAccum += amount;
        this.playerDotSource = source;
        this.playerDotColor = color;
        this.playerDotStatKey = statKey;
        if (origin) this.playerDotOrigin = origin;
        if (this.playerDotFlushTimer <= 0) {
          this.playerDotFlushTimer = 0.26;
        }
        this.playerDamageFlash = Math.max(this.playerDamageFlash, 0.26);
      } else {
        this.recordPlayerDamageStat(statKey, statLabel, statIcon, statColor, amount, true);
        this.emitPlayerDamageCallout(amount, source, color, origin, false, statLabel, statIcon);
      }
    }

    if (attacker?.isPlayer && this.hasChip('static_vuln')) {
      target.shockedTimer = Math.max(target.shockedTimer, 3.0);
    }

    // Rival / Boss Emergency Energy Shield below 60% HP (disabled during Boss Overheat Break!)
    if (
      !target.isPlayer &&
      target.alive &&
      target.hp > 0 &&
      target.hp < target.maxHp * 0.6 &&
      target.shield <= 0 &&
      target.aiShieldCooldown <= 0 &&
      target.bossOverheatTimer <= 0
    ) {
      target.shield = target.isBoss ? 80 : target.isElite ? 70 : 55;
      target.shieldTimer = 3.2;
      target.aiShieldCooldown = 15;
      if (Math.hypot(target.x - this.player.x, target.y - this.player.y) < 520 || target.isBoss) {
        sound.playShieldUp();
        this.spawnShockwave(target.x, target.y, target.z, 55, '#00f0ff', 0.3);
        this.addFloatingText(target.x, target.y, target.z + 16, '护盾启动! SHIELD', '#00f0ff', 1.0);
      }
    }

    if (target.isPlayer && this.hasChip('reactive_plating') && amount >= 3) {
      this.spawnShockwave(target.x, target.y, target.z, 135, '#ff9500', 0.3);
      for (const o of this.cars) {
        if (o.id === target.id || !o.alive) continue;
        if (Math.hypot(o.x - target.x, o.y - target.y) < 135) {
          this.dealDamage(target, o, 22, '#ff9500');
        }
      }
    }

    if (!target.isPlayer && attacker?.isPlayer && (amount >= 6 || isBossBreakHit)) {
      this.addFloatingText(
        target.x + (Math.random() - 0.5) * 18,
        target.y + (Math.random() - 0.5) * 18,
        target.z + 14,
        isBossBreakHit ? `💥 破防 -${Math.round(amount)}` : `-${Math.round(amount)}`,
        isBossBreakHit ? '#ffe64d' : color,
        isBossBreakHit ? 1.22 : amount > 24 ? 1.15 : 0.9,
      );
    }

    if (target.hp <= 0) {
      if (target.isPlayer) {
        this.lastFatalHit = {
          label: statLabel,
          icon: statIcon,
          amount: Math.max(1, Math.round(isDot ? Math.max(amount, this.playerDotAccum) : amount)),
          attackerName: attacker?.name,
        };
      }
      this.handleCarDestroyed(attacker, target);
    }
  }

  private handleCarDestroyed(attacker: CarEntity | null, victim: CarEntity) {
    // Player Emergency Revive Core intercepts fatal blow!
    if (victim.isPlayer && this.run.revives > 0) {
      this.run.revives--;
      this.revivesUsed++;
      this.lastFatalHit = undefined;

      const reviveHp = Math.max(1, Math.round(victim.maxHp * 0.6));
      victim.alive = true;
      victim.hp = reviveHp;
      victim.shield = 45;
      victim.shieldTimer = 3.5;
      victim.phaseTimer = 3.0;
      victim.shockedTimer = 0;
      victim.spinoutTimer = 0;
      victim.nitro = Math.min(victim.nitroCap, victim.nitro + 45);

      // Clear nearby incoming enemy projectiles & push nearby rivals away
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        if (pr.ownerId !== victim.id && Math.hypot(pr.x - victim.x, pr.y - victim.y) < 280) {
          this.projectiles.splice(i, 1);
        }
      }
      for (const o of this.cars) {
        if (o.id === victim.id || !o.alive) continue;
        const dx = o.x - victim.x;
        const dy = o.y - victim.y;
        const d = Math.hypot(dx, dy);
        if (d < 220 && d > 1) {
          o.vx += (dx / d) * 320;
          o.vy += (dy / d) * 320;
          o.shockedTimer = Math.max(o.shockedTimer, 1.5);
        }
      }

      sound.playSkill();
      sound.playShieldUp();
      gamepad.rumbleSkill();
      this.timeScale = 0.35;
      this.slowMoTimer = 0.24;
      this.shakeAmount = 14;
      this.spawnExplosionBlast(victim.x, victim.y, victim.z, 58, '#39ff9e', 0.48);
      this.spawnShockwave(victim.x, victim.y, victim.z, 195, '#39ff9e', 0.52);
      this.spawnShockwave(victim.x, victim.y, victim.z, 140, '#ffe64d', 0.4);
      this.spawnParticles(victim.x, victim.y, victim.z + 12, 40, '#39ff9e', 80, 360, 5.5, 0.7);
      this.spawnParticles(victim.x, victim.y, victim.z + 12, 24, '#ffe64d', 60, 300, 4.5, 0.55);
      this.recordPlayerHeal(reviveHp, '应急复活核心');
      this.addFloatingText(victim.x, victim.y, victim.z + 20, `🔋 复活! +${reviveHp} HP`, '#39ff9e', 1.45);
      this.showBanner('🔋 应急复活核心启动 // REVIVED! (+60% HP · 3s 无敌)', '#39ff9e', 2.4);
      return;
    }

    victim.alive = false;
    victim.hp = 0;
    sound.playExplosion();
    gamepad.rumbleExplosion();
    this.shakeAmount = 18;
    this.spawnExplosionBlast(victim.x, victim.y, victim.z, 64, '#ff4500', 0.56);
    this.spawnParticles(victim.x, victim.y, victim.z + 10, 46, victim.color, 60, 420, 6, 0.75);
    this.spawnParticles(victim.x, victim.y, victim.z + 10, 24, '#ffe64d', 40, 290, 4.5, 0.55);
    this.spawnShockwave(victim.x, victim.y, victim.z, 155, '#ff3b5c', 0.5);

    if (victim.isPlayer) {
      this.showBanner('车体毁损 // WRECKED', '#ff2a5f', 2.4);
      this.finishRace(true);
      return;
    }

    this.timeScale = 0.28;
    this.slowMoTimer = 0.34;
    this.raceKOs++;
    this.run.totalKOs++;

    const bountyMult =
      (this.activeMutators.includes('bounty_frenzy') ? 2 : 1) *
      (this.hasChip('golden_turbo') ? 1.4 : 1);
    const baseBounty = victim.isBoss ? 120 : victim.isElite ? 55 : 35;
    let earned = Math.round(baseBounty * bountyMult);

    if (this.hasChip('scrap_harvester')) {
      earned += 45;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 20);
      this.recordPlayerHeal(20, '击毁掠夺');
      this.addFloatingText(this.player.x, this.player.y, this.player.z + 14, '+20 HP 掠夺!', '#39ff9e', 1.1);
    }

    this.bountyCredits += earned;
    this.player.nitro = Math.min(this.player.nitroCap, this.player.nitro + 35);

    this.addFloatingText(
      victim.x,
      victim.y,
      victim.z + 16,
      victim.isBoss ? '王牌击毁! KO!' : `KO! +$${earned}`,
      '#ffe64d',
      1.35,
    );
    if (!victim.isBoss) {
      this.showBanner(`击毁 ${victim.name}！赏金 +${earned} 币`, '#ffe64d', 1.4);
    }

    if (this.activeMutators.includes('bounty_frenzy')) {
      this.pickups.push({
        x: victim.x,
        y: victim.y,
        z: victim.z,
        kind: 'repair',
        value: 20,
        life: 14,
      });
    }

    if (this.hasChip('chain_detonation')) {
      const blastRad = 230;
      this.spawnShockwave(victim.x, victim.y, victim.z, blastRad, '#00f0ff', 0.45);
      for (const other of this.cars) {
        if (other.id === victim.id || other.id === this.player.id || !other.alive) continue;
        if (Math.hypot(other.x - victim.x, other.y - victim.y) <= blastRad) {
          this.dealDamage(this.player, other, 65, '#00f0ff');
        }
      }
    }
  }

  private updateMutatorsAndHazards(dt: number) {
    // 3D Jump Ramps!
    for (const ramp of this.track.ramps) {
      for (const car of this.cars) {
        if (!car.alive || car.rampCooldown > 0) continue;
        if (Math.hypot(car.x - ramp.x, car.y - ramp.y) < 42 && car.speed > 180) {
          car.vz = ramp.launchVz;
          car.airborne = true;
          car.rampCooldown = 1.0;
          car.trickDone = false;
          car.vx += Math.cos(ramp.angle) * 125;
          car.vy += Math.sin(ramp.angle) * 125;
          car.nitro = Math.min(car.nitroCap, car.nitro + 12);
          if (car.isPlayer) {
            sound.playBoost(1.15);
            gamepad.rumbleBoost(1);
            const trickKey = gamepad.isGamepadMode ? gamepad.prompts.drift : 'Space';
            this.addFloatingText(car.x, car.y, car.z + 18, `飞跃跳台! 按 ${trickKey} 特技!`, '#00f0ff', 1.05);
          }
        }
      }
    }

    // Boost pads
    for (const pad of this.track.boostPads) {
      for (const car of this.cars) {
        if (!car.alive || car.airborne) continue;
        if (Math.hypot(car.x - pad.x, car.y - pad.y) < 40) {
          car.vx += Math.cos(pad.angle) * 220 * dt * 7;
          car.vy += Math.sin(pad.angle) * 220 * dt * 7;
          car.nitro = Math.min(car.nitroCap, car.nitro + 36 * dt);
          if (car.isPlayer && car.driftBoostTimer <= 0) {
            car.driftBoostTimer = 0.55;
            sound.playBoost(1.22);
            gamepad.rumbleBoost(1);
          }
        }
      }
    }

    // Floating Golden Hexagonal Coins
    if (this.coinPopTimer > 0) this.coinPopTimer = Math.max(0, this.coinPopTimer - dt);
    for (const coin of this.track.coins) {
      if (coin.collected) {
        coin.respawnTimer -= dt;
        if (coin.respawnTimer <= 0) coin.collected = false;
        continue;
      }
      if (this.player.alive && Math.hypot(this.player.x - coin.x, this.player.y - coin.y) < 36) {
        coin.collected = true;
        coin.respawnTimer = 18;
        const mult = this.hasChip('golden_turbo') ? 1.4 : 1.0;
        const gain = Math.round(coin.value * mult);
        this.coinsCollected += gain;
        this.bountyCredits += gain;
        this.lastCoinGain = gain;
        this.coinPopTimer = 1.1;
        this.player.nitro = Math.min(this.player.nitroCap, this.player.nitro + 5);
        this.player.vx += Math.cos(this.player.angle) * 28;
        this.player.vy += Math.sin(this.player.angle) * 28;
        sound.playCoin();
        this.spawnParticles(coin.x, coin.y, coin.z, 8, '#ffe64d', 40, 140, 3.2, 0.35);
      }
    }

    // Track Weapon Charge Prisms (Blur / Mario Kart timed arming — contested by rivals!)
    for (const pod of this.track.weaponPods) {
      if (!pod.alive) {
        pod.respawnTimer -= dt;
        if (pod.respawnTimer <= 0) pod.alive = true;
        continue;
      }
      for (const car of this.cars) {
        if (!car.alive) continue;
        if (Math.abs(car.z - pod.z) > 45) continue;
        if (Math.hypot(car.x - pod.x, car.y - pod.y) < 48) {
          pod.alive = false;
          pod.respawnTimer = 8.5;
          if (car.isPlayer) {
            car.weaponActiveTimer = Math.min(car.weaponMaxActive, car.weaponActiveTimer + 7.5);
            car.nitro = Math.min(car.nitroCap, car.nitro + 10);
            sound.playWeaponArm();
            this.spawnShockwave(pod.x, pod.y, pod.z, 72, '#ff2a78', 0.34);
            this.spawnParticles(pod.x, pod.y, pod.z + 8, 16, '#ff2a78', 60, 210, 4, 0.4);
            this.addFloatingText(car.x, car.y, car.z + 18, '武装激活! +7.5s', '#ff2a78', 1.2);
          } else {
            car.weaponActiveTimer = Math.min(car.weaponMaxActive, car.weaponActiveTimer + 6.0);
            car.aiNitroTimer = Math.max(car.aiNitroTimer, 0.8);
            this.spawnParticles(pod.x, pod.y, pod.z + 8, 12, '#ff2a78', 50, 180, 3.5, 0.35);
            if (Math.hypot(car.x - this.player.x, car.y - this.player.y) < 380) {
              this.addFloatingText(car.x, car.y, car.z + 18, '敌车抢夺武装!', '#ff6b9d', 0.95);
            }
          }
          break;
        }
      }
    }

    // Random Trackside Green-Cross Repair Orbs
    for (const rp of this.track.repairPods) {
      if (!rp.alive) {
        rp.respawnTimer -= dt;
        if (rp.respawnTimer <= 0) rp.alive = true;
        continue;
      }
      if (
        this.player.alive &&
        Math.abs(this.player.z - rp.z) < 48 &&
        Math.hypot(this.player.x - rp.x, this.player.y - rp.y) < 48
      ) {
        rp.alive = false;
        rp.respawnTimer = 20;
        if (this.player.hp < this.player.maxHp - 0.5) {
          const healAmt = Math.max(18, Math.round(this.player.maxHp * 0.16));
          const before = this.player.hp;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
          const actual = Math.max(1, Math.round(this.player.hp - before));
          this.recordPlayerHeal(actual, '绿色维修球');
          this.spawnShockwave(rp.x, rp.y, rp.z, 76, '#39ff9e', 0.36);
          this.spawnParticles(rp.x, rp.y, rp.z + 10, 20, '#39ff9e', 60, 210, 4.2, 0.45);
          this.addFloatingText(this.player.x, this.player.y, this.player.z + 18, `+${actual} HP ✚`, '#39ff9e', 1.25);
          sound.playBoost(1.35);
          gamepad.rumble(0.1, 0.38, 95);
        } else {
          this.player.nitro = Math.min(this.player.nitroCap, this.player.nitro + 25);
          this.spawnShockwave(rp.x, rp.y, rp.z, 64, '#00f5ff', 0.3);
          this.spawnParticles(rp.x, rp.y, rp.z + 10, 14, '#39ff9e', 50, 170, 3.6, 0.35);
          this.addFloatingText(this.player.x, this.player.y, this.player.z + 18, '满血转化 +25 N2O', '#00f5ff', 1.1);
          sound.playCoin();
        }
      }
    }

    // Mines (jumpable when high airborne!)
    for (const m of this.track.mines) {
      if (!m.alive) {
        m.respawnTimer -= dt;
        if (m.respawnTimer <= 0) m.alive = true;
        continue;
      }
      for (const car of this.cars) {
        if (!car.alive || car.phaseTimer > 0 || car.id === m.ownerId) continue;
        if (car.z - m.z > 12) continue; // Hopped / jumped clean over mine!
        if (Math.hypot(car.x - m.x, car.y - m.y) < m.radius + 17) {
          m.alive = false;
          m.respawnTimer = 14;
          this.spawnExplosionBlast(m.x, m.y, m.z, 54, m.isFlame ? '#ff3300' : '#ff5500', 0.48);
          this.spawnShockwave(m.x, m.y, m.z, 78, '#fff099', 0.28);
          this.spawnShockwave(m.x, m.y, m.z, 142, '#ff3b14', 0.46);
          this.spawnParticles(m.x, m.y, m.z + 10, 22, '#fff099', 80, 340, 5.2, 0.42);
          this.spawnParticles(m.x, m.y, m.z + 8, 34, m.isFlame ? '#ff3300' : '#ff5500', 70, 310, 5.6, 0.62);
          this.spawnParticles(m.x, m.y, m.z + 12, 16, '#2a1816', 35, 165, 7.2, 0.72);
          if (car.isPlayer || Math.hypot(m.x - this.player.x, m.y - this.player.y) < 480) {
            sound.playExplosion();
          }
          if (car.isPlayer) {
            gamepad.rumbleExplosion();
            this.shakeAmount = Math.max(this.shakeAmount, 15);
            this.addFloatingText(car.x, car.y, car.z + 22, '💥 地雷爆破!', '#ff4500', 1.25);
          }
          const owner = m.ownerId ? this.cars.find((c) => c.id === m.ownerId) || null : null;
          this.dealDamage(owner, car, m.damage, '#ff4500', {
            source: 'mine',
            originX: m.x,
            originY: m.y,
            statKey: m.isFlame ? 'mine:boss_flame' : 'mine',
            statLabel: m.isFlame ? 'Boss 烈焰爆雷' : '赛道地雷',
            statIcon: '💣',
            statColor: m.isFlame ? '#ff3300' : '#ff5500',
          });
          car.vx *= 0.72;
          car.vy *= 0.72;
          break;
        }
      }
    }

    // Low Laser Tripwire Gates (press Space / RB / A to hop cleanly over active beams for +12 N2O!)
    for (const [k, v] of this.laserHitCooldown) {
      if (v - dt <= 0) this.laserHitCooldown.delete(k);
      else this.laserHitCooldown.set(k, v - dt);
    }
    for (const [k, v] of this.laserJumpCooldown) {
      if (v - dt <= 0) this.laserJumpCooldown.delete(k);
      else this.laserJumpCooldown.set(k, v - dt);
    }
    for (let gateIdx = 0; gateIdx < this.track.laserGates.length; gateIdx++) {
      const gate = this.track.laserGates[gateIdx];
      const cycle = ((this.raceTime + gate.phase) % gate.period) / gate.period;
      const active = cycle < gate.activeRatio;
      if (!active) continue;
      for (const car of this.cars) {
        if (!car.alive || car.phaseTimer > 0) continue;
        const d = pointToSegmentDist(car.x, car.y, gate.x1, gate.y1, gate.x2, gate.y2);
        if (d >= 20) continue;

        const jumpedOver = car.airborne && (car.z - car.groundZ > 3.5 || car.vz > 40);
        if (jumpedOver) {
          if (car.isPlayer) {
            const jumpKey = `${car.id}:${gateIdx}`;
            if (!this.laserJumpCooldown.has(jumpKey)) {
              this.laserJumpCooldown.set(jumpKey, 1.4);
              this.laserHitCooldown.set(car.id, 0.35);
              car.nitro = Math.min(car.nitroCap, car.nitro + 12);
              this.spawnParticles(car.x, car.y, car.z + 4, 14, '#00f5ff', 50, 190, 3.6, 0.35);
              this.addFloatingText(car.x, car.y, car.z + 18, '⚡ 跃过激光! +12 N2O', '#00f5ff', 1.15);
              sound.playBoost(1.25);
              gamepad.rumbleBoost(1);
            }
          }
          continue;
        }

        if (d < 16 && !this.laserHitCooldown.has(car.id)) {
          this.laserHitCooldown.set(car.id, 0.9);
          this.dealDamage(null, car, 12, '#ff2a5f', {
            source: 'laser',
            originX: (gate.x1 + gate.x2) * 0.5,
            originY: (gate.y1 + gate.y2) * 0.5,
          });
          car.shockedTimer = Math.max(car.shockedTimer, 0.65);
          this.spawnParticles(car.x, car.y, car.z + 10, 14, '#ff2a5f', 60, 220, 3.5, 0.35);
          if (car.isPlayer) {
            sound.playImpact(true);
            this.shakeAmount = Math.max(this.shakeAmount, 9);
          }
        }
      }
    }

    // EMP Rain strikes
    if (this.activeMutators.includes('emp_rain')) {
      this.empRainTimer -= dt;
      if (this.empRainTimer <= 0) {
        this.empRainTimer = 2.4 + Math.random() * 1.4;
        const aheadS = this.player.trackS + 230 + Math.random() * 340;
        const pt = sampleTrackAtS(this.track, aheadS);
        const lat = (Math.random() - 0.5) * pt.width * 1.25;
        this.lightningStrikes.push({
          x: pt.x + pt.nx * lat,
          y: pt.y + pt.ny * lat,
          z: getBankedHeight(pt, lat),
          radius: 54,
          timer: 1.25,
          maxTimer: 1.25,
          struck: false,
          damage: 18,
          ownerId: null,
        });
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.homing && p.targetId) {
        const tgt = this.cars.find((c) => c.id === p.targetId && c.alive);
        if (tgt) {
          const desired = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          const curA = Math.atan2(p.vy, p.vx);
          const diff = wrapAngle(desired - curA);
          const tr = p.turnRate ?? 6.2;
          const ar = p.accelRate ?? 180;
          const turn = Math.max(-tr * dt, Math.min(tr * dt, diff));
          const spd = Math.hypot(p.vx, p.vy);
          const newA = curA + turn;
          p.vx = Math.cos(newA) * (spd + ar * dt);
          p.vy = Math.sin(newA) * (spd + ar * dt);
          p.angle = newA;
          p.vz += ((tgt.z + 10 - p.z) * 5.5 - p.vz) * Math.min(1, dt * 8);
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // Gently hug road surface for non-homing shots so projectiles never clip underground on hills
      if (!p.homing) {
        const proj = projectToTrack(this.track, p.x, p.y);
        p.z += (proj.surfaceZ + 11 - p.z) * Math.min(1, dt * 10);
      }

      if (p.kind === 'swarm_missile' && Math.random() < 0.65) {
        this.particles.push({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: (Math.random() - 0.5) * 30,
          vy: (Math.random() - 0.5) * 30,
          vz: 10,
          size: 3.5,
          color: p.color,
          alpha: 0.75,
          life: 0.22,
          maxLife: 0.22,
        });
      }

      let hit = false;
      for (const car of this.cars) {
        if (!car.alive || car.id === p.ownerId || car.phaseTimer > 0) continue;
        if (Math.hypot(car.x - p.x, car.y - p.y) < 22 + p.radius) {
          const owner = this.cars.find((c) => c.id === p.ownerId) || null;
          const pMeta = PROJECTILE_STAT_META[p.kind];
          this.dealDamage(owner, car, p.damage, p.color, {
            source: 'weapon',
            originX: owner ? owner.x : p.x,
            originY: owner ? owner.y : p.y,
            ...(pMeta
              ? { statKey: pMeta.key, statLabel: pMeta.label, statIcon: pMeta.icon, statColor: pMeta.color }
              : {}),
          });
          this.spawnParticles(p.x, p.y, p.z, 8, p.color, 40, 160, 3.2, 0.25);
          if (owner) this.tryArcChain(owner, car, p.damage * 0.6, false);
          hit = true;
          break;
        }
      }
      if (hit && !p.pierce) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateFirePatches(dt: number) {
    for (let i = this.firePatches.length - 1; i >= 0; i--) {
      const fp = this.firePatches[i];
      fp.life -= dt;
      if (fp.life <= 0) {
        this.firePatches.splice(i, 1);
        continue;
      }
      for (const car of this.cars) {
        if (!car.alive || car.id === fp.ownerId || car.phaseTimer > 0 || car.z - fp.z > 20) continue;
        if (Math.hypot(car.x - fp.x, car.y - fp.y) < fp.radius + 14) {
          const owner = this.cars.find((c) => c.id === fp.ownerId) || null;
          this.dealDamage(owner, car, fp.damagePerSec * dt, fp.color, {
            source: 'fire',
            originX: fp.x,
            originY: fp.y,
            isDot: true,
          });
        }
      }
    }
  }

  private updateLightningStrikes(dt: number) {
    for (let i = this.lightningStrikes.length - 1; i >= 0; i--) {
      const ls = this.lightningStrikes[i];
      ls.timer -= dt;
      if (ls.timer <= 0 && !ls.struck) {
        ls.struck = true;
        this.spawnShockwave(ls.x, ls.y, ls.z, ls.radius, '#38bdf8', 0.35);
        this.spawnParticles(ls.x, ls.y, ls.z + 10, 18, '#38bdf8', 50, 240, 4, 0.4);
        this.arcBeams.push({
          x1: ls.x,
          y1: ls.y,
          z1: ls.z + 260,
          x2: ls.x,
          y2: ls.y,
          z2: ls.z,
          color: '#38bdf8',
          life: 0.26,
          maxLife: 0.26,
          width: 6,
        });
        sound.playShot('arc_coil');
        const owner = ls.ownerId ? this.cars.find((c) => c.id === ls.ownerId) || null : null;
        for (const car of this.cars) {
          if (!car.alive || car.phaseTimer > 0 || car.id === ls.ownerId) continue;
          if (Math.hypot(car.x - ls.x, car.y - ls.y) <= ls.radius + 10) {
            this.dealDamage(owner, car, ls.damage, '#38bdf8', {
              source: 'lightning',
              originX: ls.x,
              originY: ls.y,
              statKey: ls.ownerId ? 'lightning:boss' : 'lightning',
              statLabel: ls.ownerId ? 'Boss 轨道雷击' : '电磁雷暴',
              statIcon: '🌩️',
              statColor: '#38bdf8',
            });
            car.shockedTimer = Math.max(car.shockedTimer, 1.8);
          }
        }
        this.lightningStrikes.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const orb = this.pickups[i];
      orb.life -= dt;
      if (orb.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (this.player.alive && Math.hypot(this.player.x - orb.x, this.player.y - orb.y) < 46) {
        if (orb.kind === 'repair') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + orb.value);
          this.recordPlayerHeal(orb.value, '赛道维修球');
          this.addFloatingText(this.player.x, this.player.y, this.player.z + 14, `+${orb.value} HP`, '#39ff9e', 1.1);
          sound.playBoost(1.3);
        }
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateVfx(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (!p.ring) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vz -= 260 * dt;
        p.vx *= Math.exp(-3.0 * dt);
        p.vy *= Math.exp(-3.0 * dt);
      }
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.arcBeams.length - 1; i >= 0; i--) {
      this.arcBeams[i].life -= dt;
      if (this.arcBeams[i].life <= 0) this.arcBeams.splice(i, 1);
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].life -= dt;
      if (this.explosions[i].life <= 0) this.explosions.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.z += 38 * dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private updateRankings() {
    const sorted = [...this.cars].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((c, idx) => {
      c.rank = idx + 1;
    });

    if (this.player.alive && this.raceTime > 2.0) {
      for (const other of this.cars) {
        if (other.id === this.player.id || !other.alive) continue;
        const ahead = this.player.totalProgress > other.totalProgress + 45;
        if (ahead && !this.player.overtakenIds.has(other.id)) {
          this.player.overtakenIds.add(other.id);
          const hasReset = this.hasChip('overtake_reset');
          const isSpecter = this.run.chassisId === 'zero_specter';
          if (hasReset || isSpecter) {
            const nitroGain = (hasReset ? 30 : 0) + (isSpecter ? 22 : 0);
            const cdGain = (hasReset ? 2.5 : 0) + (isSpecter ? 2.0 : 0);
            this.player.nitro = Math.min(this.player.nitroCap, this.player.nitro + nitroGain);
            this.player.skillCooldown = Math.max(0, this.player.skillCooldown - cdGain);
            this.addFloatingText(this.player.x, this.player.y, this.player.z + 14, '超车充能!', '#39ff9e', 1.05);
          }
        } else if (this.player.totalProgress < other.totalProgress - 80) {
          this.player.overtakenIds.delete(other.id);
        }
      }
    }
  }

  private checkRaceCompletion() {
    const aliveRivals = this.cars.filter((c) => !c.isPlayer && c.alive);
    if (aliveRivals.length === 0) {
      this.showBanner(
        this.node.type === 'boss' ? '王牌击毁 // VICTORY!' : '清场完胜 // WIPEOUT x2!',
        '#ffe64d',
        2.5,
      );
      this.finishRace(false, true);
      return;
    }

    if (this.player.finished) {
      this.showBanner(
        this.player.rank === 1 ? '冠军冲线 // 1ST PLACE!' : `完赛 // 第 ${this.player.rank} 名`,
        this.player.rank <= this.node.qualifyRank ? '#39ff9e' : '#ff9500',
        2.2,
      );
      this.finishRace(false, false);
    }
  }

  private finishRace(playerWrecked: boolean, wipeout = false) {
    if (this.finished) return;
    this.finished = true;
    this.finishDelay = 1.45;
    sound.stopRaceAudio();

    const bossKilled = this.node.type === 'boss' && wipeout;
    const rank = wipeout ? 1 : this.player.rank;
    const qualified = !playerWrecked && (wipeout || rank <= this.node.qualifyRank);

    const goldenMult = this.hasChip('golden_turbo') ? 1.4 : 1.0;
    let baseReward = 0;
    if (!playerWrecked) {
      if (this.node.type === 'boss') baseReward = qualified ? 220 : 0;
      else if (this.node.type === 'elite') baseReward = rank === 1 ? 120 : rank === 2 ? 95 : 55;
      else baseReward = rank === 1 ? 95 : rank === 2 ? 75 : rank === 3 ? 60 : 35;
      if (wipeout && this.node.type !== 'boss') this.bountyCredits *= 2;
    }
    const creditsEarned = Math.round(baseReward * goldenMult);

    let betOutcome: RaceResult['betOutcome'];
    if (this.run.activeBet && !playerWrecked) {
      const bet = this.run.activeBet;
      const won = bet.kind === 'first_place' ? rank === 1 || wipeout : this.raceKOs >= 2;
      betOutcome = { won, delta: won ? bet.payout : 0, desc: bet.desc };
      if (won) this.run.credits += bet.payout;
      this.run.activeBet = null;
    }

    if (this.playerDotAccum > 0) {
      const bucket = this.damageStatBuckets.get(this.playerDotStatKey);
      if (bucket) {
        bucket.hits += 1;
        bucket.maxSingleHit = Math.max(bucket.maxSingleHit, this.playerDotAccum);
      }
      this.playerDotAccum = 0;
    }

    let hpPenalty = 0;
    let remainingHp = Math.max(0, Math.round(this.player.hp));
    if (!playerWrecked && !qualified) {
      if (this.node.type === 'boss') {
        hpPenalty = remainingHp;
        remainingHp = 0;
      } else {
        hpPenalty = Math.round(this.player.maxHp * 0.34);
        remainingHp = Math.max(0, remainingHp - hpPenalty);
      }
      if (hpPenalty > 0) {
        const penLabel = this.node.type === 'boss' ? '未击败王牌淘汰' : '未达晋级线惩罚';
        this.recordPlayerDamageStat('penalty', penLabel, '🚨', '#ff9500', hpPenalty, true);
        if (remainingHp <= 0 && !this.lastFatalHit) {
          this.lastFatalHit = { label: penLabel, icon: '🚨', amount: hpPenalty };
        }
      }
    }

    if (!playerWrecked && !qualified && this.node.type !== 'boss' && remainingHp <= 0 && this.run.revives > 0) {
      this.run.revives = Math.max(0, this.run.revives - 1);
      this.revivesUsed += 1;
      remainingHp = Math.max(1, Math.round(this.player.maxHp * 0.5));
      this.totalPlayerHealed += remainingHp;
      this.lastFatalHit = undefined;
    }

    if (remainingHp > 0 && this.hasChip('nano_swarm')) {
      const before = remainingHp;
      remainingHp = Math.min(this.player.maxHp, remainingHp + 15);
      this.totalPlayerHealed += remainingHp - before;
    }

    const finalWrecked = playerWrecked || remainingHp <= 0;
    const victory = !finalWrecked && (this.node.type !== 'boss' || qualified);

    const breakdown: DamageStatBucket[] = [...this.damageStatBuckets.values()]
      .filter((b) => b.totalDamage >= 0.5)
      .map((b) => ({
        ...b,
        totalDamage: Math.max(1, Math.round(b.totalDamage)),
        hits: Math.max(1, b.hits),
        maxSingleHit: Math.max(1, Math.round(b.maxSingleHit)),
      }))
      .sort((a, b) => b.totalDamage - a.totalDamage);

    const damageStats: RaceDamageStats = {
      totalDamage: Math.round(this.totalPlayerDamageTaken),
      totalHealed: Math.round(this.totalPlayerHealed),
      shieldAbsorbed: Math.round(this.totalPlayerShieldAbsorbed),
      breakdown,
      fatalHit: finalWrecked ? this.lastFatalHit : undefined,
    };

    this.run.hp = remainingHp;
    this.run.credits += creditsEarned + this.bountyCredits;
    this.run.totalTime += this.raceTime;

    const chipChoices = victory
      ? pickRandomChips(this.run, 3, this.node.type === 'elite' || this.node.type === 'boss')
      : [];
    const partReward =
      victory && (this.node.type === 'elite' || rank === 1)
        ? pickRandomParts(this.run, 1, this.node.type === 'elite' ? 'rare' : undefined)[0]
        : undefined;

    this.result = {
      victory,
      wipeout,
      bossKilled,
      playerWrecked: finalWrecked,
      rank,
      totalRacers: this.cars.length,
      qualifyRank: this.node.qualifyRank,
      qualified,
      kos: this.raceKOs,
      raceTime: this.raceTime,
      creditsEarned,
      bountyCredits: this.bountyCredits,
      betOutcome,
      startHp: this.startHp,
      hpPenalty,
      remainingHp,
      revivesUsed: this.revivesUsed,
      damageStats,
      chipChoices,
      partReward,
    };
  }
}
