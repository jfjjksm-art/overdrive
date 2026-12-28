import {
  Archetype,
  BossDef,
  BossId,
  ChassisDef,
  ChipDef,
  ComputedStats,
  CyberEventDef,
  MutatorDef,
  MutatorId,
  PartDef,
  PartSlot,
  Rarity,
  RunState,
} from '../types';

export const SLOT_LABELS: Record<PartSlot, string> = {
  engine: '引擎核心',
  tires: '竞速轮胎',
  turbo: '氮气涡轮',
  weapon: '车载武装',
  armor: '车架护甲',
};

export const ARCHETYPE_LABELS: Record<Archetype, { name: string; color: string }> = {
  drift: { name: '漂移过载', color: '#ff3b7f' },
  ram: { name: '重装撞击', color: '#ff9500' },
  emp: { name: '电磁火力', color: '#00f0ff' },
  ghost: { name: '幽灵极速', color: '#39ff9e' },
  wild: { name: '黑市奇物', color: '#ffe64d' },
};

export const RARITY_COLORS: Record<Rarity, { border: string; label: string; bg: string }> = {
  common: { border: '#64748b', label: '标准', bg: 'rgba(100,116,139,0.14)' },
  rare: { border: '#00d8ff', label: '稀有', bg: 'rgba(0,216,255,0.14)' },
  epic: { border: '#ff3b7f', label: '史诗', bg: 'rgba(255,59,127,0.16)' },
  cursed: { border: '#ff5232', label: '高危非法', bg: 'rgba(255,82,50,0.18)' },
};

export const PARTS: PartDef[] = [
  // ENGINES
  {
    id: 'eng_stock',
    slot: 'engine',
    name: '脉冲 V6 引擎',
    code: 'ENG-V6',
    rarity: 'common',
    archetype: 'wild',
    desc: '均衡稳定的赛博入门引擎，提供扎实加速。',
    price: 60,
    baseStats: { topSpeed: 28, accel: 42 },
    perLevelScale: 0.22,
  },
  {
    id: 'eng_drift_rotary',
    slot: 'engine',
    name: '赤炎转子核心',
    code: 'ENG-ROTARY',
    rarity: 'rare',
    archetype: 'drift',
    desc: '高转速转子引擎，大幅增强加速与弯道漂移控制。',
    price: 105,
    baseStats: { topSpeed: 36, accel: 78, driftControl: 0.14 },
    perLevelScale: 0.22,
  },
  {
    id: 'eng_diesel_titan',
    slot: 'engine',
    name: '泰坦核聚变缸',
    code: 'ENG-TITAN',
    rarity: 'rare',
    archetype: 'ram',
    desc: '沉重狂暴的工业推进器，兼顾车体耐久与冲撞动能。',
    price: 110,
    baseStats: { topSpeed: 24, accel: 58, maxHp: 22, ramPower: 0.2 },
    perLevelScale: 0.22,
  },
  {
    id: 'eng_hyperion',
    slot: 'engine',
    name: '赫利俄斯超频核',
    code: 'ENG-HYPER',
    rarity: 'epic',
    archetype: 'ghost',
    desc: '黑市顶级高极速引擎，将直道速度推向危险边缘。',
    price: 165,
    baseStats: { topSpeed: 74, accel: 82 },
    perLevelScale: 0.24,
  },

  // TIRES
  {
    id: 'tire_street',
    slot: 'tires',
    name: '霓虹街胎',
    code: 'TR-ST',
    rarity: 'common',
    archetype: 'wild',
    desc: '转向流畅的街头胎，适合常规赛道走线。',
    price: 55,
    baseStats: { turnRate: 0.22, driftControl: 0.08 },
    perLevelScale: 0.2,
  },
  {
    id: 'tire_slick_drift',
    slot: 'tires',
    name: '热熔漂移光头胎',
    code: 'TR-DRIFT',
    rarity: 'rare',
    archetype: 'drift',
    desc: '专为大角度甩尾调校，漂移更快蓄满且极速出弯。',
    price: 100,
    baseStats: { turnRate: 0.36, driftControl: 0.26, topSpeed: 12 },
    perLevelScale: 0.2,
  },
  {
    id: 'tire_mag_claw',
    slot: 'tires',
    name: '磁吸锯齿重胎',
    code: 'TR-CLAW',
    rarity: 'rare',
    archetype: 'ram',
    desc: '磁轨吸附力极强，抗撞击不打滑，提升冲撞威力。',
    price: 105,
    baseStats: { turnRate: 0.28, ramPower: 0.18, maxHp: 14 },
    perLevelScale: 0.2,
  },
  {
    id: 'tire_phase_glide',
    slot: 'tires',
    name: '磁悬浮相位胎',
    code: 'TR-PHASE',
    rarity: 'epic',
    archetype: 'ghost',
    desc: '半悬浮转向系统，极速与灵巧操控兼得。',
    price: 155,
    baseStats: { turnRate: 0.48, topSpeed: 32, driftControl: 0.22 },
    perLevelScale: 0.22,
  },

  // TURBOS
  {
    id: 'turbo_basic',
    slot: 'turbo',
    name: '双级氮气罐',
    code: 'TB-N2O',
    rarity: 'common',
    archetype: 'wild',
    desc: '标准氮气增压，提供可靠直道爆发。',
    price: 60,
    baseStats: { nitroCap: 20, nitroPower: 0.08 },
    perLevelScale: 0.2,
  },
  {
    id: 'turbo_afterburn',
    slot: 'turbo',
    name: '烈焰后燃涡轮',
    code: 'TB-BURN',
    rarity: 'rare',
    archetype: 'drift',
    desc: '强劲推进涡轮，强化漂移与氮气联动爆发力。',
    price: 110,
    baseStats: { nitroCap: 35, nitroPower: 0.18, accel: 28 },
    perLevelScale: 0.22,
  },
  {
    id: 'turbo_emp_spool',
    slot: 'turbo',
    name: '电容增压涡轮',
    code: 'TB-VOLT',
    rarity: 'rare',
    archetype: 'emp',
    desc: '将涡轮动能转化为武器超频能量，加快武器射速。',
    price: 115,
    baseStats: { nitroCap: 25, nitroPower: 0.12, weaponRate: 0.45 },
    perLevelScale: 0.22,
  },
  {
    id: 'turbo_singularity',
    slot: 'turbo',
    name: '奇点幽灵喷口',
    code: 'TB-ZERO',
    rarity: 'epic',
    archetype: 'ghost',
    desc: '海量氮气容量与骇人瞬时推力，极速流核心。',
    price: 165,
    baseStats: { nitroCap: 60, nitroPower: 0.28, topSpeed: 24 },
    perLevelScale: 0.24,
  },

  // WEAPONS
  {
    id: 'wpn_autocannon',
    slot: 'weapon',
    name: '脉冲机炮塔',
    code: 'WPN-PULSE',
    rarity: 'common',
    archetype: 'emp',
    weaponKind: 'autocannon',
    desc: '拾取赛道武装棱柱后激活：前方自动索敌连射霓虹弹，持续压制敌车护盾。',
    price: 75,
    baseStats: { weaponDmg: 8, weaponRate: 3.1, weaponRange: 305 },
    perLevelScale: 0.22,
  },
  {
    id: 'wpn_arc_coil',
    slot: 'weapon',
    name: '高压电弧线圈',
    code: 'WPN-ARC',
    rarity: 'rare',
    archetype: 'emp',
    weaponKind: 'arc_coil',
    desc: '武装激活时瞬发追踪闪电链，命中使敌车感电减速并跳电打击邻近目标。',
    price: 120,
    baseStats: { weaponDmg: 13, weaponRate: 1.75, weaponRange: 275 },
    perLevelScale: 0.24,
  },
  {
    id: 'wpn_swarm',
    slot: 'weapon',
    name: '蜂群追踪导弹巢',
    code: 'WPN-SWARM',
    rarity: 'rare',
    archetype: 'drift',
    weaponKind: 'swarm_missile',
    desc: '武装激活时自动齐射追踪微型导弹，甩尾过弯也能精准收割残血敌车。',
    price: 125,
    baseStats: { weaponDmg: 11, weaponRate: 1.3, weaponRange: 385 },
    perLevelScale: 0.24,
  },
  {
    id: 'wpn_scatter',
    slot: 'weapon',
    name: '等离子霰射炮',
    code: 'WPN-SCAT',
    rarity: 'rare',
    archetype: 'ram',
    weaponKind: 'plasma_scatter',
    desc: '武装激活时近距扇形喷射 5 发高能等离子弹，贴身破盾与缠斗毁伤极高。',
    price: 120,
    baseStats: { weaponDmg: 6.5, weaponRate: 1.15, weaponRange: 225 },
    perLevelScale: 0.24,
  },
  {
    id: 'wpn_railgun',
    slot: 'weapon',
    name: '霓虹磁轨狙击炮',
    code: 'WPN-RAIL',
    rarity: 'epic',
    archetype: 'ghost',
    weaponKind: 'railgun',
    desc: '武装激活时发射超远穿透磁轨光束，单发破盾爆发极高，直道狙杀利器。',
    price: 175,
    baseStats: { weaponDmg: 34, weaponRate: 0.85, weaponRange: 455 },
    perLevelScale: 0.25,
  },

  // ARMOR
  {
    id: 'arm_carbon',
    slot: 'armor',
    name: '轻量化碳纤车壳',
    code: 'ARM-LITE',
    rarity: 'common',
    archetype: 'ghost',
    desc: '轻巧耐撞的标准车架，不拖慢极速。',
    price: 55,
    baseStats: { maxHp: 20, armorDr: 0.06, topSpeed: 10 },
    perLevelScale: 0.2,
  },
  {
    id: 'arm_spiked_bull',
    slot: 'armor',
    name: '荆棘破城保险杠',
    code: 'ARM-RAM',
    rarity: 'rare',
    archetype: 'ram',
    desc: '前装合金破甲撞角，大幅提高撞击杀伤与正面承伤。',
    price: 115,
    baseStats: { maxHp: 45, armorDr: 0.14, ramPower: 0.35 },
    perLevelScale: 0.22,
  },
  {
    id: 'arm_faraday',
    slot: 'armor',
    name: '法拉第充能护甲',
    code: 'ARM-EMP',
    rarity: 'rare',
    archetype: 'emp',
    desc: '抗电磁护盾车壳，降低所受伤害并强化车载火力。',
    price: 115,
    baseStats: { maxHp: 35, armorDr: 0.15, weaponDmg: 4 },
    perLevelScale: 0.22,
  },
  {
    id: 'arm_aegis',
    slot: 'armor',
    name: '宙斯盾复合重甲',
    code: 'ARM-AEGIS',
    rarity: 'epic',
    archetype: 'ram',
    desc: '军工级高耐久装甲，让你在刀山火海中硬扛到底。',
    price: 165,
    baseStats: { maxHp: 85, armorDr: 0.24, ramPower: 0.22 },
    perLevelScale: 0.24,
  },
];

export const CHIPS: ChipDef[] = [
  // DRIFT ARCHETYPE
  {
    id: 'flame_wake',
    name: '烈焰尾迹',
    code: 'DRF-01',
    rarity: 'common',
    archetype: 'drift',
    desc: '漂移时在地面留下灼烧等离子火带，持续烫伤后方追车。',
    price: 85,
    icon: '🔥',
  },
  {
    id: 'apex_shockwave',
    name: '出弯震爆',
    code: 'DRF-02',
    rarity: 'rare',
    archetype: 'drift',
    desc: '蓄力漂移释放瞬间爆发大范围脉冲冲击波，重创并弹开周边敌车。',
    price: 120,
    icon: '💥',
  },
  {
    id: 'drift_salvo',
    name: '甩尾齐射',
    code: 'DRF-03',
    rarity: 'epic',
    archetype: 'drift',
    desc: '持续漂移每 0.55 秒自动向最近敌车发射 2 枚追踪微型导弹。',
    price: 155,
    icon: '🚀',
  },
  {
    id: 'thermal_spool',
    name: '热熔涡轮',
    code: 'DRF-04',
    rarity: 'common',
    archetype: 'drift',
    desc: '漂移出弯爆发更强，且出弯后 3 秒内武器射速 +35%。',
    price: 85,
    icon: '🌡️',
  },
  {
    id: 'perpetual_slide',
    name: '无限侧滑',
    code: 'DRF-05',
    rarity: 'rare',
    archetype: 'drift',
    desc: '漂移期间几乎不损失速度，且氮气充能速率 +55%。',
    price: 115,
    icon: '🌀',
  },

  // RAM ARCHETYPE
  {
    id: 'vampiric_bumper',
    name: '吸血保险杠',
    code: 'RAM-01',
    rarity: 'rare',
    archetype: 'ram',
    desc: '每次高速撞击敌车，按造成伤害的 18% 修复自身耐久。',
    price: 120,
    icon: '🩸',
  },
  {
    id: 'wall_slingshot',
    name: '护栏弹射器',
    code: 'RAM-02',
    rarity: 'common',
    archetype: 'ram',
    desc: '撞击赛道护栏免疫减速，反而回复 18% 氮气并向前弹射加速！',
    price: 90,
    icon: '⚡',
  },
  {
    id: 'siege_ram',
    name: '破甲冲角',
    code: 'RAM-03',
    rarity: 'rare',
    archetype: 'ram',
    desc: '撞击伤害 +65%，且猛撞可令敌车短时失控打转。',
    price: 120,
    icon: '🦏',
  },
  {
    id: 'reactive_plating',
    name: '爆裂反伤甲',
    code: 'RAM-04',
    rarity: 'common',
    archetype: 'ram',
    desc: '每次受到伤害时向外释放反击冲击波，对近身敌车造成 22 点伤害。',
    price: 85,
    icon: '🛡️',
  },
  {
    id: 'scrap_harvester',
    name: '赏金收割机',
    code: 'RAM-05',
    rarity: 'epic',
    archetype: 'ram',
    desc: '每击毁一台敌车，立刻恢复 20 点车体耐久并额外掠夺 45 赛博币。',
    price: 150,
    icon: '⚙️',
  },

  // EMP / FIREPOWER ARCHETYPE
  {
    id: 'arc_cascade',
    name: '高压跳电',
    code: 'EMP-01',
    rarity: 'rare',
    archetype: 'emp',
    desc: '任意武器命中时 40% 概率触发连锁闪电，跳电打击附近另一台敌车。',
    price: 125,
    icon: '⛓️',
  },
  {
    id: 'chain_detonation',
    name: '过载殉爆',
    code: 'EMP-02',
    rarity: 'epic',
    archetype: 'emp',
    desc: '被击毁的敌车引发巨型 EMP 殉爆，对周围 220 范围内敌车造成 65 点范围伤害！',
    price: 155,
    icon: '☢️',
  },
  {
    id: 'twin_overclock',
    name: '双联超频器',
    code: 'EMP-03',
    rarity: 'rare',
    archetype: 'emp',
    desc: '所有车载武器射速 +35%，索敌射程 +20%。',
    price: 120,
    icon: '🎯',
  },
  {
    id: 'static_vuln',
    name: '感电易伤',
    code: 'EMP-04',
    rarity: 'common',
    archetype: 'emp',
    desc: '武器命中给敌车施加 3 秒「感电」，使其承受的所有武器与撞击伤害 +30%。',
    price: 90,
    icon: '🔋',
  },
  {
    id: 'smart_munitions',
    name: '智能制导弹头',
    code: 'EMP-05',
    rarity: 'common',
    archetype: 'emp',
    desc: '所有弹药附带微追踪修正，且对排位领先于你的敌车伤害 +30%。',
    price: 90,
    icon: '🛰️',
  },

  // GHOST / SPEED ARCHETYPE
  {
    id: 'overtake_reset',
    name: '超车重置',
    code: 'GHT-01',
    rarity: 'rare',
    archetype: 'ghost',
    desc: '每次超越一名敌车，立即恢复 30% 氮气并缩短主动技能冷却 2.5 秒。',
    price: 120,
    icon: '💨',
  },
  {
    id: 'phase_nitro',
    name: '相位氮气',
    code: 'GHT-02',
    rarity: 'epic',
    archetype: 'ghost',
    desc: '开启氮气期间进入半透明相位状态：免疫敌方子弹与地雷，且可穿模超越敌车！',
    price: 160,
    icon: '👻',
  },
  {
    id: 'velocity_overclock',
    name: '极速狂热',
    code: 'GHT-03',
    rarity: 'rare',
    archetype: 'ghost',
    desc: '车速越快火力越猛：高速行驶时至多获得 +45% 武器与撞击增伤。',
    price: 115,
    icon: '🏎️',
  },
  {
    id: 'nitro_discharge',
    name: '氮气脉冲环',
    code: 'GHT-04',
    rarity: 'common',
    archetype: 'ghost',
    desc: '按下氮气瞬间释放电磁环，击退并减速身旁 150 范围内的敌车。',
    price: 85,
    icon: '💠',
  },
  {
    id: 'slipstream_siphon',
    name: '尾流虹吸',
    code: 'GHT-05',
    rarity: 'common',
    archetype: 'ghost',
    desc: '紧贴敌车后方追击时自动高速充能氮气，并额外获得极速加成。',
    price: 85,
    icon: '🌪️',
  },

  // WILD & CURSED
  {
    id: 'illegal_core',
    name: '非法超频核',
    code: 'CRS-01',
    rarity: 'cursed',
    archetype: 'wild',
    desc: '极速 +18%、全伤害 +35%，但承受的所有伤害增加 22%。',
    price: 95,
    icon: '☠️',
  },
  {
    id: 'golden_turbo',
    name: '黄金涡轮',
    code: 'WLD-01',
    rarity: 'rare',
    archetype: 'wild',
    desc: '赛博币获取 +40%；每持有 100 赛博币，武器伤害额外提升 +10%（上限 +50%）。',
    price: 110,
    icon: '🪙',
  },
  {
    id: 'nano_swarm',
    name: '纳米维修群',
    code: 'WLD-02',
    rarity: 'common',
    archetype: 'wild',
    desc: '每场竞速结束后自动修复 15 点车体耐久。',
    price: 90,
    icon: '🔧',
  },
  {
    id: 'reaper_protocol',
    name: '死神契约',
    code: 'CRS-02',
    rarity: 'cursed',
    archetype: 'wild',
    desc: '当车体耐久低于 50% 时进入濒死狂暴：伤害 +55%，极速 +12%。',
    price: 100,
    icon: '🩸',
  },
];

export const CHASSIS: ChassisDef[] = [
  {
    id: 'phantom_blade',
    name: '影刃 V-09',
    code: 'PHANTOM BLADE',
    role: '漂移刺客',
    color: '#00f0ff',
    accent: '#ff2a78',
    desc: '极致弯道手感与漂移爆发，适合大角度甩尾拉爆氮气与追尾火力。',
    passiveTitle: '完美出弯齐射',
    passiveDesc: '漂移蓄能速度 +30%；每次触发满蓄力漂移加速时自动发射 2 枚追踪弹。',
    skillId: 'phase_dash',
    skillName: '相位突刺',
    skillDesc: '向前瞬移冲刺并获得 1.2 秒无敌相位，沿途留下灼烧尾迹。',
    skillCooldown: 9,
    baseStats: {
      topSpeed: 465,
      accel: 540,
      turnRate: 3.15,
      maxHp: 115,
      nitroCap: 100,
      ramPower: 1.0,
      mass: 1.0,
    },
    startingParts: {
      engine: 'eng_drift_rotary',
      tires: 'tire_slick_drift',
      turbo: 'turbo_basic',
      weapon: 'wpn_autocannon',
      armor: 'arm_carbon',
    },
    startingChip: 'flame_wake',
  },
  {
    id: 'anvil_breaker',
    name: '铁砧 MK-IV',
    code: 'ANVIL BREAKER',
    role: '重装撞击者',
    color: '#ff9500',
    accent: '#ff3838',
    desc: '重甲高血量武装战车，把赛道变成碰碰车屠宰场，靠撞毁对手发家致富。',
    passiveTitle: '粉碎吸能',
    passiveDesc: '碰撞敌车伤害 +40%，且撞击时按伤害的 12% 回复车体耐久。',
    skillId: 'shock_ram',
    skillName: '震荡护盾',
    skillDesc: '展开 3.2 秒动能护盾：抵挡伤害、碰撞伤害翻倍并弹飞所有敌车。',
    skillCooldown: 11,
    baseStats: {
      topSpeed: 442,
      accel: 495,
      turnRate: 2.85,
      maxHp: 155,
      nitroCap: 95,
      ramPower: 1.45,
      mass: 1.45,
    },
    startingParts: {
      engine: 'eng_diesel_titan',
      tires: 'tire_street',
      turbo: 'turbo_basic',
      weapon: 'wpn_scatter',
      armor: 'arm_spiked_bull',
    },
    startingChip: 'wall_slingshot',
  },
  {
    id: 'volt_viper',
    name: '电弧游侠',
    code: 'VOLT VIPER',
    role: '电磁炮塔战车',
    color: '#00e1ff',
    accent: '#ffe64d',
    desc: '高射速远程电磁压制平台，靠高压电弧与连锁爆炸轻松清场完胜。',
    passiveTitle: '电弧超载',
    passiveDesc: '武器射程 +20%，所有攻击自带 25% 额外跳电连锁概率。',
    skillId: 'emp_nova',
    skillName: '磁暴新星',
    skillDesc: '释放 280 半径巨型电磁风暴，重创并感电减速范围内所有敌车与地雷。',
    skillCooldown: 10,
    baseStats: {
      topSpeed: 455,
      accel: 525,
      turnRate: 3.05,
      maxHp: 120,
      nitroCap: 105,
      ramPower: 0.95,
      mass: 1.05,
    },
    startingParts: {
      engine: 'eng_stock',
      tires: 'tire_street',
      turbo: 'turbo_emp_spool',
      weapon: 'wpn_arc_coil',
      armor: 'arm_faraday',
    },
    startingChip: 'static_vuln',
    unlockHint: '累计击毁 6 台敌车或完成 1 局游戏解锁',
  },
  {
    id: 'zero_specter',
    name: '幽灵零号',
    code: 'ZERO SPECTER',
    role: '相位极速型',
    color: '#39ff9e',
    accent: '#00f0ff',
    desc: '极限直道速度与相位穿模，专精超车循环与无伤幽灵流。',
    passiveTitle: '幽灵超频',
    passiveDesc: '每次超越对手回复 22% 氮气并减少主动技能冷却 2 秒。',
    skillId: 'overclock_shift',
    skillName: '时间膨胀',
    skillDesc: '3.2 秒内进入幽灵相位态（免疫碰撞与火力），无限氮气且射速 +45%！',
    skillCooldown: 13,
    baseStats: {
      topSpeed: 492,
      accel: 565,
      turnRate: 3.25,
      maxHp: 98,
      nitroCap: 120,
      ramPower: 0.85,
      mass: 0.88,
    },
    startingParts: {
      engine: 'eng_hyperion',
      tires: 'tire_phase_glide',
      turbo: 'turbo_basic',
      weapon: 'wpn_railgun',
      armor: 'arm_carbon',
    },
    startingChip: 'velocity_overclock',
    unlockHint: '赢得 1 次大奖赛冠军解锁',
  },
];

export const MUTATORS: Record<MutatorId, MutatorDef> = {
  emp_rain: {
    id: 'emp_rain',
    name: '电磁暴雨',
    code: 'EMP RAIN',
    desc: '路面湿滑漂移更狂野，赛道随机落下预警落雷！',
    color: '#38bdf8',
  },
  boost_matrix: {
    id: 'boost_matrix',
    name: '加速矩阵',
    code: 'BOOST MATRIX',
    desc: '赛道遍布高能加速带，全员进入极限狂飙。',
    color: '#39ff9e',
  },
  laser_gates: {
    id: 'laser_gates',
    name: '扫描激光绊线',
    code: 'LASER TRIPWIRES',
    desc: '周期性激活的低矮红色激光绊线，按 [Space] 腾空跃过可躲避并获氮气奖励！',
    color: '#ff2a5f',
  },
  minefield: {
    id: 'minefield',
    name: '轨道地雷阵',
    code: 'MINEFIELD',
    desc: '弯道与捷径散布近炸高爆地雷，撞击即炸或将敌车撞向雷区！',
    color: '#ff9500',
  },
  overclock_zone: {
    id: 'overclock_zone',
    name: '全员超频区',
    code: 'OVERCLOCK',
    desc: '所有车辆极速 +15%、武器射速 +30%，火力全开大混战！',
    color: '#ffe64d',
  },
  bounty_frenzy: {
    id: 'bounty_frenzy',
    name: '黑市悬赏令',
    code: 'BOUNTY x2',
    desc: '击毁敌车赏金翻倍，且击毁后会爆出耐久修复光球！',
    color: '#ff6b9d',
  },
};

export const BOSSES: Record<BossId, BossDef> = {
  neon_phantom: {
    id: 'neon_phantom',
    name: '霓虹幽灵',
    title: '地下极速传说 · 王牌 01',
    code: 'NEON PHANTOM',
    color: '#00f0ff',
    accent: '#ff2a78',
    desc: '以神出鬼没的极限漂移与磁轨狙击闻名，大招后核心过热露出破绽。',
    phase2Name: '全息相位狂暴',
    phase2Desc: '在视野内相位切线并释放扇形高能弹幕，大招后短暂过热破防！',
    weaponKind: 'railgun',
    baseHp: 460,
    topSpeed: 525,
    accel: 585,
    ramPower: 1.15,
    weaponDmg: 13,
    weaponRate: 1.05,
    weaponRange: 400,
  },
  crimson_tyrant: {
    id: 'crimson_tyrant',
    name: '赤红暴君',
    title: '角斗赛道霸主 · 王牌 02',
    code: 'CRIMSON TYRANT',
    color: '#ff3344',
    accent: '#ffaa00',
    desc: '重甲武装战车，擅长近身压迫与烈焰爆雷，喷发迫击风暴后会过热降速。',
    phase2Name: '熔核风暴狂暴',
    phase2Desc: '蓄力喷发环形火焰迫击弹，躲开后可趁其过热全力集火！',
    weaponKind: 'plasma_scatter',
    baseHp: 540,
    topSpeed: 510,
    accel: 560,
    ramPower: 1.5,
    weaponDmg: 9,
    weaponRate: 1.25,
    weaponRange: 270,
  },
  volt_stalker: {
    id: 'volt_stalker',
    name: '雷霆猎手',
    title: '赏金猎人首领 · 王牌 03',
    code: 'VOLT STALKER',
    color: '#ffe64d',
    accent: '#00e5ff',
    desc: '装备高能电弧塔，擅长预警轨道雷击封锁路线，雷击后引擎短暂过载。',
    phase2Name: '轨道雷暴矩阵',
    phase2Desc: '连续预警召唤轨道雷击与追踪导弹，躲过即可趁过热窗口反杀！',
    weaponKind: 'arc_coil',
    baseHp: 490,
    topSpeed: 518,
    accel: 575,
    ramPower: 1.2,
    weaponDmg: 10,
    weaponRate: 1.55,
    weaponRange: 330,
  },
};

export function getPartDef(id: string): PartDef {
  return PARTS.find((p) => p.id === id) || PARTS[0];
}

export function getChipDef(id: string): ChipDef {
  return CHIPS.find((c) => c.id === id) || CHIPS[0];
}

export function getChassisDef(id: string): ChassisDef {
  return CHASSIS.find((c) => c.id === id) || CHASSIS[0];
}

export function computePlayerStats(run: RunState): ComputedStats {
  const chassis = getChassisDef(run.chassisId);
  let topSpeed = chassis.baseStats.topSpeed;
  let accel = chassis.baseStats.accel;
  let turnRate = chassis.baseStats.turnRate;
  let driftControl = 1.0;
  let maxHp = chassis.baseStats.maxHp;
  let nitroCap = chassis.baseStats.nitroCap;
  let nitroPower = 1.34;
  let ramPower = chassis.baseStats.ramPower;
  let armorDr = 0;
  const mass = chassis.baseStats.mass;

  let weaponKind = getPartDef(run.parts.weapon.defId).weaponKind || 'autocannon';
  let weaponDmg = 10;
  let weaponRate = 2.0;
  let weaponRange = 280;

  const slots: PartSlot[] = ['engine', 'tires', 'turbo', 'weapon', 'armor'];
  for (const slot of slots) {
    const inst = run.parts[slot];
    const def = getPartDef(inst.defId);
    const mult = 1 + (inst.level - 1) * def.perLevelScale;
    const s = def.baseStats;
    if (s.topSpeed) topSpeed += s.topSpeed * mult;
    if (s.accel) accel += s.accel * mult;
    if (s.turnRate) turnRate += s.turnRate * mult;
    if (s.driftControl) driftControl += s.driftControl * mult;
    if (s.nitroCap) nitroCap += s.nitroCap * mult;
    if (s.nitroPower) nitroPower += s.nitroPower * mult;
    if (s.maxHp) maxHp += s.maxHp * mult;
    if (s.ramPower) ramPower += s.ramPower * mult;
    if (s.armorDr) armorDr += s.armorDr * mult;

    if (slot === 'weapon') {
      weaponKind = def.weaponKind || 'autocannon';
      weaponDmg = (s.weaponDmg || 10) * mult;
      weaponRate = (s.weaponRate || 2.0) * (1 + (inst.level - 1) * 0.1);
      weaponRange = (s.weaponRange || 280) * (1 + (inst.level - 1) * 0.06);
    } else {
      if (s.weaponDmg) weaponDmg += s.weaponDmg * mult;
      if (s.weaponRate) weaponRate += s.weaponRate * mult;
      if (s.weaponRange) weaponRange += s.weaponRange * mult;
    }
  }

  // Chassis passives
  if (chassis.id === 'volt_viper') {
    weaponRange *= 1.2;
  }

  // Chip stat modifiers
  const hasChip = (id: string) => run.chips.includes(id);
  if (hasChip('twin_overclock')) {
    weaponRate *= 1.35;
    weaponRange *= 1.2;
  }
  if (hasChip('illegal_core')) {
    topSpeed *= 1.18;
    weaponDmg *= 1.35;
    ramPower *= 1.35;
    armorDr -= 0.22;
  }
  if (hasChip('siege_ram')) {
    ramPower *= 1.65;
  }
  if (hasChip('golden_turbo')) {
    const bonus = Math.min(0.5, Math.floor(run.credits / 100) * 0.1);
    weaponDmg *= 1 + bonus;
  }

  armorDr = Math.max(-0.35, Math.min(0.6, armorDr));

  return {
    topSpeed: Math.round(topSpeed),
    accel: Math.round(accel),
    turnRate,
    driftControl,
    maxHp: Math.round(maxHp),
    nitroCap: Math.round(nitroCap),
    nitroPower,
    ramPower,
    armorDr,
    mass,
    weaponKind,
    weaponDmg,
    weaponRate,
    weaponRange: Math.round(weaponRange),
    skillCooldown: chassis.skillCooldown,
  };
}

export function pickRandomChips(run: RunState, count: number, preferRare = false): ChipDef[] {
  const unowned = CHIPS.filter((c) => !run.chips.includes(c.id));
  const pool = unowned.length >= count ? [...unowned] : [...CHIPS];
  const weighted: ChipDef[] = [];
  for (const c of pool) {
    const w =
      preferRare
        ? c.rarity === 'epic'
          ? 5
          : c.rarity === 'rare'
            ? 4
            : c.rarity === 'cursed'
              ? 3
              : 1
        : c.rarity === 'common'
          ? 5
          : c.rarity === 'rare'
            ? 4
            : c.rarity === 'epic'
              ? 2
              : 2;
    for (let i = 0; i < w; i++) weighted.push(c);
  }
  const chosen: ChipDef[] = [];
  const used = new Set<string>();
  let guard = 0;
  while (chosen.length < count && guard < 200) {
    guard++;
    const pick = weighted[Math.floor(Math.random() * weighted.length)];
    if (pick && !used.has(pick.id)) {
      used.add(pick.id);
      chosen.push(pick);
    }
  }
  return chosen;
}

export function pickRandomParts(run: RunState, count: number, minRarity?: Rarity): PartDef[] {
  const ownedIds = new Set(Object.values(run.parts).map((p) => p.defId));
  let pool = PARTS.filter((p) => !ownedIds.has(p.id));
  if (minRarity === 'rare') {
    const filtered = pool.filter((p) => p.rarity === 'rare' || p.rarity === 'epic');
    if (filtered.length >= count) pool = filtered;
  } else if (minRarity === 'epic') {
    const filtered = pool.filter((p) => p.rarity === 'epic');
    if (filtered.length >= count) pool = filtered;
  }
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export const CYBER_EVENTS: CyberEventDef[] = [
  {
    id: 'street_bet',
    title: '地下盘口对赌',
    code: 'EVENT // SYNDICATE BET',
    story: '霓虹巷尾的庄家递来一枚加密筹码：“下一站赛道，敢不敢押自己稳拿冠军或连爆两车？赢了我翻倍返你赛博币。”',
    choices: [
      {
        label: '押注下站夺冠（投入 60 赛博币）',
        sublabel: '下一场竞速获得第 1 名或清场，赢得 160 赛博币',
        effectText: '-60 赛博币 → 胜出奖励 +160 赛博币',
        canPick: (run) => run.credits >= 60 && !run.activeBet,
        apply: (run) => {
          run.credits -= 60;
          run.activeBet = {
            kind: 'first_place',
            wager: 60,
            payout: 160,
            desc: '下站夺冠（第 1 名或清场）赢取 160 赛博币',
          };
          return '已签下夺冠对赌协议！下一场拿下第 1 名或清场即可收割 160 赛博币。';
        },
      },
      {
        label: '押注下站至少击毁 2 车（投入 50 赛博币）',
        sublabel: '下一场竞速击毁 ≥2 台敌车，赢得 150 赛博币',
        effectText: '-50 赛博币 → 达标奖励 +150 赛博币',
        canPick: (run) => run.credits >= 50 && !run.activeBet,
        apply: (run) => {
          run.credits -= 50;
          run.activeBet = {
            kind: 'two_kos',
            wager: 50,
            payout: 150,
            desc: '下站击毁至少 2 台敌车赢取 150 赛博币',
          };
          return '已签下赏金猎杀协议！下一场爆掉至少 2 台对手就能进账 150 赛博币。';
        },
      },
      {
        label: '拒绝赌局，顺手搜刮路边零件',
        sublabel: '稳妥离开，捡到少量赛博币',
        effectText: '+35 赛博币',
        apply: (run) => {
          run.credits += 35;
          return '你礼貌拒绝了庄家，在黑市角落淘到 35 赛博币的废料。';
        },
      },
    ],
  },
  {
    id: 'illegal_surgeon',
    title: '地下超频诊所',
    code: 'EVENT // RIPPER GARAGE',
    story: '一名戴着焊接面罩的疯狂技师拦住你的赛车：“不用钱，让我拆一块你的装甲板做实验，我把压箱底的高危芯片直接焊进你的中控台！”',
    choices: [
      {
        label: '接受非法焊装（损耗 25 车体耐久）',
        sublabel: '获得 1 枚史诗或高危超频芯片',
        effectText: '-25 HP → 随机史诗/高危芯片',
        canPick: (run) => run.hp > 28,
        apply: (run) => {
          run.hp = Math.max(1, run.hp - 25);
          const pool = CHIPS.filter(
            (c) => (c.rarity === 'epic' || c.rarity === 'cursed') && !run.chips.includes(c.id),
          );
          const chip =
            pool.length > 0
              ? pool[Math.floor(Math.random() * pool.length)]
              : pickRandomChips(run, 1, true)[0];
          if (chip && !run.chips.includes(chip.id)) run.chips.push(chip.id);
          return `火花四溅！耐久减少 25，你获得了超频芯片【${chip.name}】：${chip.desc}`;
        },
      },
      {
        label: '付费请他做全车强化维护（花费 75 赛博币）',
        sublabel: '恢复 45% 耐久并随机升级 1 个现有部件',
        effectText: '-75 赛博币 → +45% HP & 随机部件 +1 级',
        canPick: (run) => run.credits >= 75,
        apply: (run) => {
          run.credits -= 75;
          const heal = Math.round(run.maxHp * 0.45);
          run.hp = Math.min(run.maxHp, run.hp + heal);
          const slots: PartSlot[] = ['engine', 'tires', 'turbo', 'weapon', 'armor'];
          const upgradable = slots.filter((s) => run.parts[s].level < 4);
          if (upgradable.length > 0) {
            const slot = upgradable[Math.floor(Math.random() * upgradable.length)];
            run.parts[slot].level++;
            const def = getPartDef(run.parts[slot].defId);
            return `车体修复 +${heal} HP，并且【${def.name}】升级至 Lv.${run.parts[slot].level}！`;
          }
          return `车体修复 +${heal} HP！所有部件均已满级。`;
        },
      },
      {
        label: '迅速驶离',
        sublabel: '无损失离开',
        effectText: '无变化',
        apply: () => '你一脚油门离开了这家可疑的地下车库。',
      },
    ],
  },
  {
    id: 'prototype_wreck',
    title: '报废军用原型车',
    code: 'EVENT // MILITARY WRECK',
    story: '高速高架下停着一台冒着蓝烟的军用截击车残骸，它的武器模块和纳米修复液居然都完好无损。',
    choices: [
      {
        label: '拆解并安装原型稀有部件',
        sublabel: '随机获得一件稀有/史诗部件直接替换对应槽位（Lv.2）',
        effectText: '装备 1 件 Lv.2 稀有/史诗部件',
        apply: (run) => {
          const cand = pickRandomParts(run, 1, 'rare')[0] || PARTS[Math.floor(Math.random() * PARTS.length)];
          run.parts[cand.slot] = { defId: cand.id, level: 2 };
          const stats = computePlayerStats(run);
          const hpDiff = Math.max(0, stats.maxHp - run.maxHp);
          run.maxHp = stats.maxHp;
          run.hp = Math.min(run.maxHp, run.hp + hpDiff);
          return `你成功拆装了【${cand.name} Lv.2】（${SLOT_LABELS[cand.slot]}）！`;
        },
      },
      {
        label: '抽取纳米修复剂与能量电池',
        sublabel: '立刻回复 40% 最大耐久并获得 55 赛博币',
        effectText: '+40% HP & +55 赛博币',
        apply: (run) => {
          const heal = Math.round(run.maxHp * 0.4);
          run.hp = Math.min(run.maxHp, run.hp + heal);
          run.credits += 55;
          return `车体耐久恢复 +${heal}，同时回收了价值 55 赛博币的电池模组。`;
        },
      },
    ],
  },
  {
    id: 'data_smuggler',
    title: '黑网数据走私客',
    code: 'EVENT // DATA SMUGGLER',
    story: '一辆全黑厢式车与你并排行驶，车窗降下一半：“帮我把这份加密黑箱带过下一站检查点，定金立刻打给你——不过安保系统会往赛道加码危险陷阱。”',
    choices: [
      {
        label: '接单！拿走 135 赛博币',
        sublabel: '下一场竞速额外叠加 1 个随机高危环境词条',
        effectText: '+135 赛博币（下站 +1 环境变异）',
        apply: (run) => {
          run.credits += 135;
          run.pendingExtraMutator = true;
          return '135 赛博币已到账！但下一站赛道安保将额外激活一项危险变异。';
        },
      },
      {
        label: '要求用稀有超频芯片抵账',
        sublabel: '获得 1 枚随机稀有芯片，同时下站增加 1 个环境变异',
        effectText: '获得 1 枚芯片（下站 +1 环境变异）',
        apply: (run) => {
          const chip = pickRandomChips(run, 1, true)[0];
          if (chip && !run.chips.includes(chip.id)) run.chips.push(chip.id);
          run.pendingExtraMutator = true;
          return `对方扔来芯片【${chip.name}】！下一站赛道将额外激活一项环境变异。`;
        },
      },
      {
        label: '不惹麻烦，继续赶路',
        sublabel: '回复 15 车体耐久',
        effectText: '+15 HP',
        apply: (run) => {
          run.hp = Math.min(run.maxHp, run.hp + 15);
          return '你放慢车速甩开了走私车，顺便让车载自检修复了 15 点耐久。';
        },
      },
    ],
  },
  {
    id: 'neon_roulette',
    title: '霓虹黑箱轮盘',
    code: 'EVENT // BLACKBOX ROULETTE',
    story: '黑市自动贩卖机闪烁着刺眼红光：投币启动黑箱抽取，可能吐出顶级军用神装，也可能让你的电容短路。',
    choices: [
      {
        label: '投币赌一把！（花费 65 赛博币）',
        sublabel: '75% 概率获得 2 枚超频芯片或全部件升级；25% 触发电击损失 20 HP',
        effectText: '-65 赛博币 → 高风险高回报',
        canPick: (run) => run.credits >= 65,
        apply: (run) => {
          run.credits -= 65;
          const roll = Math.random();
          if (roll < 0.45) {
            const chips = pickRandomChips(run, 2, true);
            chips.forEach((c) => {
              if (!run.chips.includes(c.id)) run.chips.push(c.id);
            });
            return `大奖！黑箱吐出两枚超频芯片：【${chips.map((c) => c.name).join('】、【')}】！`;
          } else if (roll < 0.78) {
            const slots: PartSlot[] = ['engine', 'tires', 'turbo', 'weapon', 'armor'];
            let upgraded = 0;
            slots.forEach((s) => {
              if (run.parts[s].level < 4 && upgraded < 2) {
                run.parts[s].level++;
                upgraded++;
              }
            });
            const stats = computePlayerStats(run);
            run.maxHp = stats.maxHp;
            return `超级强化！你的 ${upgraded} 个车载部件直接升了 1 级！`;
          } else {
            run.hp = Math.max(1, run.hp - 20);
            const chip = pickRandomChips(run, 1, false)[0];
            if (chip && !run.chips.includes(chip.id)) run.chips.push(chip.id);
            return `滋啦——高压反噬扣除 20 HP，但你强行撬出了芯片【${chip.name}】！`;
          }
        },
      },
      {
        label: '强行拆机拿走备用部件升级模块',
        sublabel: '稳定升级当前武器 +1 级（若已满级则获 80 赛博币）',
        effectText: '武器 +1 级（或 +80 币）',
        apply: (run) => {
          if (run.parts.weapon.level < 4) {
            run.parts.weapon.level++;
            const def = getPartDef(run.parts.weapon.defId);
            return `你撬开后盖，将【${def.name}】强化至 Lv.${run.parts.weapon.level}！`;
          }
          run.credits += 80;
          return '武器已满级，你拆下核心卖了 80 赛博币。';
        },
      },
    ],
  },
];
