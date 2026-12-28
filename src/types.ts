export type PartSlot = 'engine' | 'tires' | 'turbo' | 'weapon' | 'armor';
export type Rarity = 'common' | 'rare' | 'epic' | 'cursed';
export type Archetype = 'drift' | 'ram' | 'emp' | 'ghost' | 'wild';
export type WeaponKind = 'autocannon' | 'arc_coil' | 'swarm_missile' | 'plasma_scatter' | 'railgun';

export interface PartStats {
  topSpeed?: number;
  accel?: number;
  turnRate?: number;
  driftControl?: number;
  nitroCap?: number;
  nitroPower?: number;
  maxHp?: number;
  ramPower?: number;
  armorDr?: number;
  weaponDmg?: number;
  weaponRate?: number;
  weaponRange?: number;
}

export interface PartDef {
  id: string;
  slot: PartSlot;
  name: string;
  code: string;
  rarity: Rarity;
  archetype: Archetype;
  weaponKind?: WeaponKind;
  desc: string;
  price: number;
  baseStats: PartStats;
  perLevelScale: number;
}

export interface InstalledPart {
  defId: string;
  level: number;
}

export interface ChipDef {
  id: string;
  name: string;
  code: string;
  rarity: Rarity;
  archetype: Archetype;
  desc: string;
  price: number;
  icon: string;
}

export type ActiveSkillId = 'phase_dash' | 'shock_ram' | 'emp_nova' | 'overclock_shift';

export interface ChassisDef {
  id: string;
  name: string;
  code: string;
  role: string;
  color: string;
  accent: string;
  desc: string;
  passiveTitle: string;
  passiveDesc: string;
  skillId: ActiveSkillId;
  skillName: string;
  skillDesc: string;
  skillCooldown: number;
  unlockHint?: string;
  baseStats: {
    topSpeed: number;
    accel: number;
    turnRate: number;
    maxHp: number;
    nitroCap: number;
    ramPower: number;
    mass: number;
  };
  startingParts: Record<PartSlot, string>;
  startingChip?: string;
}

export type MutatorId =
  | 'emp_rain'
  | 'boost_matrix'
  | 'laser_gates'
  | 'minefield'
  | 'overclock_zone'
  | 'bounty_frenzy';

export interface MutatorDef {
  id: MutatorId;
  name: string;
  code: string;
  desc: string;
  color: string;
}

export type BossId = 'neon_phantom' | 'crimson_tyrant' | 'volt_stalker';

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  code: string;
  color: string;
  accent: string;
  desc: string;
  phase2Name: string;
  phase2Desc: string;
  weaponKind: WeaponKind;
  baseHp: number;
  topSpeed: number;
  accel: number;
  ramPower: number;
  weaponDmg: number;
  weaponRate: number;
  weaponRange: number;
}

export type NodeType = 'race' | 'elite' | 'pit' | 'shop' | 'event' | 'boss';
export type BiomeId = 'sakura_canyon' | 'sunset_coast' | 'neo_tokyo';

export interface TourNode {
  id: string;
  layer: number;
  col: number;
  type: NodeType;
  biome: BiomeId;
  title: string;
  subtitle: string;
  nextIds: string[];
  mutators: MutatorId[];
  seed: number;
  laps: number;
  rivals: number;
  qualifyRank: number;
  bossId?: BossId;
  completed: boolean;
  visited: boolean;
}

export interface TourMap {
  layers: TourNode[][];
  currentNodeId: string | null;
  bossId: BossId;
}

export interface StreetBet {
  kind: 'first_place' | 'two_kos';
  wager: number;
  payout: number;
  desc: string;
}

export interface RunState {
  chassisId: string;
  heat: number;
  hp: number;
  maxHp: number;
  revives: number;
  credits: number;
  parts: Record<PartSlot, InstalledPart>;
  chips: string[];
  map: TourMap;
  completedNodes: number;
  totalKOs: number;
  totalTime: number;
  pendingExtraMutator: boolean;
  activeBet: StreetBet | null;
  seed: number;
}

export interface MetaSave {
  unlockedChassis: string[];
  maxHeatUnlocked: number;
  totalRuns: number;
  totalWins: number;
  totalKOs: number;
  bestTimeSec: number | null;
  discoveredChips: string[];
  muted: boolean;
}

export interface ComputedStats {
  topSpeed: number;
  accel: number;
  turnRate: number;
  driftControl: number;
  maxHp: number;
  nitroCap: number;
  nitroPower: number;
  ramPower: number;
  armorDr: number;
  mass: number;
  weaponKind: WeaponKind;
  weaponDmg: number;
  weaponRate: number;
  weaponRange: number;
  skillCooldown: number;
}

export interface TrackPoint {
  x: number;
  y: number;
  z: number;         // 3D elevation height
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  s: number;
  curvature: number;
  bankAngle: number; // radians, positive tilts right side down for right turn
  slope: number;     // dz/ds pitch slope
  width: number;
}

export interface BoostPad {
  s: number;
  offset: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  bankAngle: number;
  slope: number;
  length: number;
  width: number;
}

export interface JumpRamp {
  s: number;
  offset: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  bankAngle: number;
  length: number;
  width: number;
  launchVz: number;
}

export interface CornerSign {
  x: number;
  y: number;
  z: number;
  angle: number;
  turnDir: number; // +1 right turn, -1 left turn
}

export interface TrackMine {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  alive: boolean;
  respawnTimer: number;
  ownerId: string | null;
  damage: number;
  isFlame?: boolean;
}

export interface LaserGate {
  s: number;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  phase: number;
  period: number;
  activeRatio: number;
}

export interface ShortcutLane {
  startIdx: number;
  endIdx: number;
  points: { x: number; y: number; z: number }[];
  width: number;
}

export interface TrackCoin {
  id: number;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
  value: number;
}

export interface SplitGate {
  label: string;
  idx: number;
  s: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  width: number;
  bankAngle: number;
}

export interface WeaponPod {
  id: number;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  respawnTimer: number;
}

export interface RepairPod {
  id: number;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  respawnTimer: number;
}

export interface TrackData {
  biome: BiomeId;
  points: TrackPoint[];
  totalLength: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  boostPads: BoostPad[];
  ramps: JumpRamp[];
  cornerSigns: CornerSign[];
  splitGates: SplitGate[];
  coins: TrackCoin[];
  weaponPods: WeaponPod[];
  repairPods: RepairPod[];
  mines: TrackMine[];
  laserGates: LaserGate[];
  shortcuts: ShortcutLane[];
  themeHue: number;
}

export interface CarEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  isBoss: boolean;
  isElite: boolean;
  bossId?: BossId;
  chassisId?: string;
  color: string;
  accent: string;

  x: number;
  y: number;
  z: number; // 3D world height
  vx: number;
  vy: number;
  vz: number; // vertical jump/hop velocity
  airborne: boolean;
  groundZ: number;
  roadBank: number;
  roadSlope: number;

  angle: number; // travel heading
  angVel: number;
  speed: number;
  turretAngle: number;

  // Mario Kart visual & drift feel state
  visualSlipAngle: number; // extra chassis yaw when drifting
  steerVisual: number;     // -1..1 front wheel & body roll
  hopWindow: number;       // seconds remaining after Space press to lock drift direction
  driftDir: number;        // -1 left drift, +1 right drift, 0 none
  isDrifting: boolean;
  driftTime: number;
  driftCharge: number;     // 0..3
  driftTier: number;       // 0..3
  driftBoostTimer: number;
  driftSalvoAccum: number;
  driftTrailAccum: number;
  trickDone: boolean;
  trickSpin: number;       // 0..2*PI flip/spin animation
  rampCooldown: number;
  wrongWay: boolean;
  lockedTargetId: string | null;

  hp: number;
  maxHp: number;
  shield: number;
  shieldTimer: number;
  nitro: number;
  nitroCap: number;
  isNitro: boolean;

  skillCooldown: number;
  skillMaxCooldown: number;
  phaseTimer: number;
  overclockTimer: number;
  shockedTimer: number;
  hitFlashTimer: number;
  fireRateBuffTimer: number;
  spinoutTimer: number;

  weaponKind: WeaponKind;
  weaponDmg: number;
  weaponRate: number;
  weaponRange: number;
  weaponCooldown: number;
  weaponActiveTimer: number; // Blur/MK timed weapon charge (seconds left; 0 = standby)
  weaponMaxActive: number;
  aiShieldCooldown: number;
  aiNitroTimer: number;

  topSpeed: number;
  accel: number;
  turnRate: number;
  driftControl: number;
  nitroPower: number;
  ramPower: number;
  armorDr: number;
  mass: number;

  // Progress & race state
  trackIdx: number;
  trackS: number;
  lateralOffset: number;
  lap: number;
  maxCheckpoint: number;
  totalProgress: number;
  rank: number;
  finished: boolean;
  finishTime: number;
  alive: boolean;

  // AI parameters
  aiTargetOffset: number;
  aiAggression: number;
  aiSkillTimer: number;
  bossPhase2: boolean;
  bossAbilityTimer: number;
  bossTelegraphTimer: number;
  bossTelegraphLabel: string;
  bossOverheatTimer: number;
  overtakenIds: Set<string>;
}

export interface Projectile {
  id: number;
  ownerId: string;
  kind: WeaponKind | 'boss_mortar' | 'boss_orb';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  damage: number;
  life: number;
  maxLife: number;
  color: string;
  homing: boolean;
  targetId?: string;
  radius: number;
  pierce?: boolean;
  turnRate?: number;
  accelRate?: number;
}

export interface ExplosionBlast {
  x: number;
  y: number;
  z: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FirePatch {
  x: number;
  y: number;
  z: number;
  radius: number;
  ownerId: string;
  life: number;
  maxLife: number;
  damagePerSec: number;
  color: string;
}

export interface LightningStrike {
  x: number;
  y: number;
  z: number;
  radius: number;
  timer: number;
  maxTimer: number;
  struck: boolean;
  damage: number;
  ownerId: string | null;
}

export interface ArcBeam {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  ring?: boolean;
}

export interface SkidMark {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: string;
  alpha: number;
  width: number;
}

export interface FloatingText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface PickupOrb {
  x: number;
  y: number;
  z: number;
  kind: 'repair' | 'nitro' | 'credit';
  value: number;
  life: number;
}

export type DamageSourceKind =
  | 'weapon'
  | 'ram'
  | 'wall'
  | 'mine'
  | 'laser'
  | 'fire'
  | 'lightning'
  | 'unknown';

export interface DamageDirectionIndicator {
  /** World-space origin of incoming damage (used to render screen-space directional arc) */
  originX: number;
  originY: number;
  life: number;
  maxLife: number;
  intensity: number;
  color: string;
}

export interface DamageLogEntry {
  id: number;
  amount: number;
  label: string;
  icon: string;
  color: string;
  kind: 'damage' | 'shield' | 'heal';
  life: number;
  maxLife: number;
}

export interface DamageStatBucket {
  key: string;
  label: string;
  icon: string;
  color: string;
  totalDamage: number;
  hits: number;
  maxSingleHit: number;
}

export interface RaceDamageStats {
  totalDamage: number;
  totalHealed: number;
  shieldAbsorbed: number;
  breakdown: DamageStatBucket[];
  fatalHit?: {
    label: string;
    icon: string;
    amount: number;
    attackerName?: string;
  };
}

export interface RaceResult {
  victory: boolean;
  wipeout: boolean;
  bossKilled: boolean;
  playerWrecked: boolean;
  rank: number;
  totalRacers: number;
  qualifyRank: number;
  qualified: boolean;
  kos: number;
  raceTime: number;
  creditsEarned: number;
  bountyCredits: number;
  betOutcome?: { won: boolean; delta: number; desc: string };
  startHp: number;
  hpPenalty: number;
  remainingHp: number;
  revivesUsed: number;
  damageStats: RaceDamageStats;
  chipChoices: ChipDef[];
  partReward?: PartDef;
}

export interface EventChoice {
  label: string;
  sublabel: string;
  effectText: string;
  canPick?: (run: RunState) => boolean;
  apply: (run: RunState) => string;
}

export interface CyberEventDef {
  id: string;
  title: string;
  code: string;
  story: string;
  choices: EventChoice[];
}
