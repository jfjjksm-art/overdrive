import {
  BOSSES,
  computePlayerStats,
  getChassisDef,
} from '../data/content';
import {
  BossId,
  MetaSave,
  MutatorId,
  NodeType,
  RunState,
  TourMap,
  TourNode,
} from '../types';
import { createRng } from './track';

const META_KEY = 'overdrive_meta_save_v1';

const ALL_MUTATORS: MutatorId[] = [
  'emp_rain',
  'boost_matrix',
  'laser_gates',
  'minefield',
  'overclock_zone',
  'bounty_frenzy',
];

const RACE_NAMES = [
  '新东京高架环线',
  '霓虹深渊发卡道',
  '旧港区工业走廊',
  '数据中心云端环道',
  '黑市霓虹地下环',
  '赤道磁轨测试场',
  '星环货运高速路',
  '荒坂废弃竞速场',
];

export function loadMetaSave(): MetaSave {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MetaSave>;
      return {
        unlockedChassis:
          Array.isArray(parsed.unlockedChassis) && parsed.unlockedChassis.length >= 2
            ? parsed.unlockedChassis
            : ['phantom_blade', 'anvil_breaker'],
        maxHeatUnlocked: typeof parsed.maxHeatUnlocked === 'number' ? parsed.maxHeatUnlocked : 0,
        totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
        totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : 0,
        totalKOs: typeof parsed.totalKOs === 'number' ? parsed.totalKOs : 0,
        bestTimeSec: typeof parsed.bestTimeSec === 'number' ? parsed.bestTimeSec : null,
        discoveredChips: Array.isArray(parsed.discoveredChips) ? parsed.discoveredChips : [],
        muted: Boolean(parsed.muted),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    unlockedChassis: ['phantom_blade', 'anvil_breaker'],
    maxHeatUnlocked: 0,
    totalRuns: 0,
    totalWins: 0,
    totalKOs: 0,
    bestTimeSec: null,
    discoveredChips: [],
    muted: false,
  };
}

export function saveMetaSave(meta: MetaSave) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore quota errors
  }
}

export function checkMetaUnlocks(meta: MetaSave): string[] {
  const newlyUnlocked: string[] = [];
  if (!meta.unlockedChassis.includes('volt_viper') && (meta.totalKOs >= 6 || meta.totalRuns >= 1)) {
    meta.unlockedChassis.push('volt_viper');
    newlyUnlocked.push('电弧游侠 · VOLT VIPER');
  }
  if (!meta.unlockedChassis.includes('zero_specter') && meta.totalWins >= 1) {
    meta.unlockedChassis.push('zero_specter');
    newlyUnlocked.push('幽灵零号 · ZERO SPECTER');
  }
  return newlyUnlocked;
}

function pickMutators(rng: () => number, count: number): MutatorId[] {
  const pool = [...ALL_MUTATORS];
  const res: MutatorId[] = [];
  while (res.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    res.push(pool.splice(idx, 1)[0]);
  }
  return res;
}

export function generateTourMap(seed: number, heat: number): TourMap {
  const rng = createRng(seed);
  const bossIds: BossId[] = ['neon_phantom', 'crimson_tyrant', 'volt_stalker'];
  const bossId = bossIds[Math.floor(rng() * bossIds.length)];
  const bossDef = BOSSES[bossId];

  // 7 layers total: quick 5-8 minute Grand Prix!
  // L0: Opening Race (1 node)
  // L1: Branch (2 nodes: Race / Event or Shop)
  // L2: Branch (3 nodes: Elite / Race / Shop)
  // L3: Mid-tour Rest & Risk (2 nodes: Pit Stop / Event)
  // L4: Escalation (3 nodes: Elite / Race / Black Market)
  // L5: Final Prep (2 nodes: Pit Stop / Black Market)
  // L6: FINAL BOSS — 1v1 Cyber Ace Duel (1 node)
  const layerTemplates: NodeType[][] = [
    ['race'],
    ['race', 'event'],
    ['elite', 'race', 'shop'],
    ['pit', 'event'],
    ['elite', 'race', 'shop'],
    ['pit', 'shop'],
    ['boss'],
  ];

  // Shuffle internal columns slightly for freshness
  const layers: TourNode[][] = layerTemplates.map((types, layerIdx) => {
    const shuffled = layerIdx === 0 || layerIdx === 6 ? types : [...types].sort(() => rng() - 0.5);
    return shuffled.map((type, col) => {
      const id = `L${layerIdx}_C${col}`;
      const nodeSeed = Math.floor(rng() * 1e9);
      let title = '';
      let subtitle = '';
      let mutators: MutatorId[] = [];
      let laps = 2;
      let rivals = 4;
      let qualifyRank = 3;

      const biomePool: ('sakura_canyon' | 'sunset_coast' | 'neo_tokyo')[] = [
        'sakura_canyon',
        'sunset_coast',
        'neo_tokyo',
      ];
      let biome: 'sakura_canyon' | 'sunset_coast' | 'neo_tokyo' =
        layerIdx === 0
          ? 'sakura_canyon'
          : type === 'boss'
            ? bossId === 'crimson_tyrant'
              ? 'sunset_coast'
              : bossId === 'volt_stalker'
                ? 'sakura_canyon'
                : 'neo_tokyo'
            : biomePool[(layerIdx + col) % biomePool.length];

      const biomeTrackNames: Record<'sakura_canyon' | 'sunset_coast' | 'neo_tokyo', string[]> = {
        sakura_canyon: ['樱花浮空峡谷', '云海绯樱高架', '天穹瀑布环道'],
        sunset_coast: ['落日黄金海岸', '暮光环岛公路', '赤道日落高架'],
        neo_tokyo: ['雨夜新东京环线', '霓虹深渊发卡道', '黑市云端走廊'],
      };

      if (type === 'race') {
        const names = biomeTrackNames[biome];
        title = names[Math.floor(rng() * names.length)];
        const mCount = layerIdx === 0 ? (heat >= 2 ? 1 : 0) : 1 + (heat >= 4 ? 1 : 0);
        mutators = pickMutators(rng, mCount);
        rivals = layerIdx === 0 ? 4 : 5;
        qualifyRank = 3;
        subtitle = `${laps} 圈 · ${rivals + 1} 车混战 · 前 ${qualifyRank} 晋级`;
      } else if (type === 'elite') {
        title = '精英赏金赛';
        mutators = pickMutators(rng, heat >= 3 ? 2 : 1);
        rivals = 4;
        laps = 2;
        qualifyRank = 2;
        subtitle = `精英武装敌车 · 必掉稀有芯片 · 前 ${qualifyRank} 晋级`;
      } else if (type === 'pit') {
        title = '地下维修站';
        subtitle = '修复车体耐久 或 强化升级部件';
      } else if (type === 'shop') {
        title = '黑市改装商';
        subtitle = '选购部件与超频芯片 · 出售旧件';
      } else if (type === 'event') {
        title = '赛博未知信号';
        subtitle = '高风险街头赌局与神秘改装事件';
      } else if (type === 'boss') {
        title = `王牌死斗：${bossDef.name}`;
        mutators = pickMutators(rng, heat >= 2 ? 2 : 1);
        laps = 3;
        rivals = 1;
        qualifyRank = 1;
        subtitle = `1v1 · 3 圈竞速或击毁王牌 · ${bossDef.code}`;
      }

      return {
        id,
        layer: layerIdx,
        col,
        type,
        biome,
        title,
        subtitle,
        nextIds: [],
        mutators,
        seed: nodeSeed,
        laps,
        rivals,
        qualifyRank,
        bossId: type === 'boss' ? bossId : undefined,
        completed: false,
        visited: false,
      };
    });
  });

  // Connect adjacent layers cleanly so every node has >= 1 outgoing and >= 1 incoming edge
  for (let l = 0; l < layers.length - 1; l++) {
    const curr = layers[l];
    const next = layers[l + 1];
    const incoming = new Set<string>();

    curr.forEach((node, idx) => {
      if (next.length === 1) {
        node.nextIds.push(next[0].id);
        incoming.add(next[0].id);
      } else if (curr.length === 1) {
        next.forEach((n) => {
          node.nextIds.push(n.id);
          incoming.add(n.id);
        });
      } else {
        // Connect to closest 1 or 2 nodes in next layer
        const ratio = idx / Math.max(1, curr.length - 1);
        const targetPos = ratio * (next.length - 1);
        const primary = Math.round(targetPos);
        node.nextIds.push(next[primary].id);
        incoming.add(next[primary].id);

        // Add a secondary adjacent branch
        const alt = targetPos >= primary ? Math.min(next.length - 1, primary + 1) : Math.max(0, primary - 1);
        if (alt !== primary && !node.nextIds.includes(next[alt].id)) {
          node.nextIds.push(next[alt].id);
          incoming.add(next[alt].id);
        }
      }
    });

    // Guarantee every next node is reachable
    next.forEach((n, nIdx) => {
      if (!incoming.has(n.id)) {
        const nearest = Math.min(curr.length - 1, Math.round((nIdx / Math.max(1, next.length - 1)) * (curr.length - 1)));
        curr[nearest].nextIds.push(n.id);
      }
    });
  }

  return {
    layers,
    currentNodeId: null,
    bossId,
  };
}

export function createNewRun(chassisId: string, heat: number): RunState {
  const chassis = getChassisDef(chassisId);
  const seed = Math.floor(Math.random() * 1e9);
  const parts = {
    engine: { defId: chassis.startingParts.engine, level: 1 },
    tires: { defId: chassis.startingParts.tires, level: 1 },
    turbo: { defId: chassis.startingParts.turbo, level: 1 },
    weapon: { defId: chassis.startingParts.weapon, level: 1 },
    armor: { defId: chassis.startingParts.armor, level: 1 },
  };
  const chips = chassis.startingChip ? [chassis.startingChip] : [];
  const run: RunState = {
    chassisId,
    heat,
    hp: 100,
    maxHp: 100,
    revives: 0,
    credits: 65,
    parts,
    chips,
    map: generateTourMap(seed, heat),
    completedNodes: 0,
    totalKOs: 0,
    totalTime: 0,
    pendingExtraMutator: false,
    activeBet: null,
    seed,
  };
  const stats = computePlayerStats(run);
  run.maxHp = stats.maxHp;
  run.hp = stats.maxHp;
  return run;
}

export function getNodeById(map: TourMap, id: string): TourNode | undefined {
  for (const layer of map.layers) {
    for (const node of layer) {
      if (node.id === id) return node;
    }
  }
  return undefined;
}

export function getSelectableNodeIds(map: TourMap): Set<string> {
  if (!map.currentNodeId) {
    return new Set(map.layers[0].map((n) => n.id));
  }
  const curr = getNodeById(map, map.currentNodeId);
  if (!curr) return new Set();
  return new Set(curr.nextIds);
}
