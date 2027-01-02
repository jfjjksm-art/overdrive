import {
  ARCHETYPE_LABELS,
  BOSSES,
  CHASSIS,
  CHIPS,
  CYBER_EVENTS,
  MUTATORS,
  RARITY_COLORS,
  SLOT_LABELS,
  computePlayerStats,
  getChassisDef,
  getChipDef,
  getPartDef,
  pickRandomChips,
  pickRandomParts,
} from '../data/content';
import { sound } from '../game/audio';
import { RaceEngine } from '../game/raceEngine';
import { getSelectableNodeIds } from '../game/tour';
import {
  ChipDef,
  CyberEventDef,
  MetaSave,
  PartDef,
  PartSlot,
  RaceResult,
  RunState,
  TourNode,
} from '../types';

export interface ShopStock {
  parts: (PartDef | null)[];
  chips: (ChipDef | null)[];
  rerollCost: number;
}

export function createShopStock(run: RunState): ShopStock {
  return {
    parts: pickRandomParts(run, 3),
    chips: pickRandomChips(run, 3, run.completedNodes >= 3),
    rerollCost: 30,
  };
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ms}`;
}

export function renderTopBarHtml(run: RunState, muted: boolean, showBuildBtn = true): string {
  const chassis = getChassisDef(run.chassisId);
  const hpPct = Math.max(0, Math.min(100, (run.hp / Math.max(1, run.maxHp)) * 100));
  const hpClass = hpPct < 35 ? 'low' : hpPct < 60 ? 'mid' : '';
  const segPct = Math.max(4, (25 / Math.max(25, run.maxHp)) * 100);
  const hpColor = hpPct < 35 ? '#ff3b5c' : hpPct < 60 ? '#ffaa00' : '#39ff9e';
  const hpWarnTag =
    hpPct < 35
      ? `<span class="hp-status-pill critical">🚨 耐久危急</span>`
      : hpPct < 60
        ? `<span class="hp-status-pill warn">⚠️ 残血继承</span>`
        : '';
  return `
    <div class="run-topbar">
      <div class="run-metrics">
        <div class="metric-item">
          <span class="role-tag" style="color:${chassis.color};border:1px solid ${chassis.color}44;">${chassis.name}</span>
          <span class="tag-badge mono" style="background:rgba(255,170,0,0.14);color:#ffaa00;">HEAT ${run.heat}</span>
        </div>
        <div class="metric-item metric-hp">
          <span class="metric-label">车体耐久</span>
          <div class="hp-bar-inline ${hpClass}">
            <div class="hp-bar-fill ${hpClass}" style="width:${hpPct}%"></div>
            <div class="hp-bar-ticks" style="background-size:${segPct.toFixed(3)}% 100%;"></div>
          </div>
          <span class="metric-val" style="color:${hpColor}">${Math.round(run.hp)}/${run.maxHp} <small style="opacity:0.78;font-size:0.74rem;">(${Math.round(hpPct)}%)</small></span>
          ${hpWarnTag}
        </div>
        <div class="metric-item">
          <span class="metric-label">赛博币</span>
          <span class="metric-val" style="color:#ffe64d">$${run.credits}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">复活核心</span>
          <span class="metric-val" style="color:${run.revives > 0 ? '#39ff9e' : '#64748b'}">🔋 ×${run.revives}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">芯片</span>
          <span class="metric-val" style="color:#00f0ff">${run.chips.length}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">击毁 KO</span>
          <span class="metric-val" style="color:#ff3b7f">${run.totalKOs}</span>
        </div>
        ${
          run.activeBet
            ? `<span class="tag-badge" style="background:rgba(255,170,0,0.18);color:#ffaa00;">对赌进行中：${run.activeBet.desc}</span>`
            : ''
        }
      </div>
      <div class="run-topbar-actions">
        ${showBuildBtn ? `<button class="btn btn-sm" data-action="open-build">车库构筑</button>` : ''}
        <button class="btn btn-sm" data-action="toggle-mute">${muted ? '🔇 已静音' : '🔊 音效开'}</button>
        <button class="btn btn-sm btn-danger" data-action="abandon-run">放弃本局</button>
      </div>
    </div>
  `;
}

export function renderTitleScreen(
  container: HTMLElement,
  meta: MetaSave,
  selectedChassisId: string,
  selectedHeat: number,
  callbacks: {
    onSelectChassis: (id: string) => void;
    onSelectHeat: (h: number) => void;
    onStartRun: () => void;
    onToggleMute: () => void;
    onOpenCodex: () => void;
  },
) {
  const heatCards = [0, 1, 2, 3, 4, 5]
    .map((h) => {
      const unlocked = h <= meta.maxHeatUnlocked;
      return `<button class="heat-pill ${selectedHeat === h ? 'active' : ''}" data-heat="${h}" ${!unlocked ? 'disabled' : ''} title="${unlocked ? `热力等级 ${h}` : `通关热力 ${h - 1} 后解锁`}">HEAT ${h}${!unlocked ? ' 🔒' : ''}</button>`;
    })
    .join('');

  const chassisHtml = CHASSIS.map((ch) => {
    const unlocked = meta.unlockedChassis.includes(ch.id);
    const selected = ch.id === selectedChassisId;
    const spdPct = Math.min(100, Math.round(((ch.baseStats.topSpeed - 380) / 140) * 100));
    const hpPct = Math.min(100, Math.round((ch.baseStats.maxHp / 170) * 100));
    const ramPct = Math.min(100, Math.round((ch.baseStats.ramPower / 1.6) * 100));

    return `
      <div class="chassis-card ${selected ? 'selected' : ''} ${!unlocked ? 'locked' : ''}" data-chassis="${ch.id}">
        <div class="chassis-head">
          <div>
            <div class="chassis-name" style="color:${ch.color}">${ch.name}</div>
            <div class="chassis-code">${ch.code}</div>
          </div>
          <span class="role-tag" style="color:${ch.accent}">${ch.role}</span>
        </div>
        <p style="font-size:0.83rem;color:#cbd5e1;line-height:1.45;">${ch.desc}</p>
        <div class="stat-rows">
          <div class="stat-row"><span>极速</span><div class="stat-track"><div class="stat-fill" style="width:${spdPct}%;background:#00f0ff;"></div></div><span class="mono">${ch.baseStats.topSpeed}</span></div>
          <div class="stat-row"><span>耐久</span><div class="stat-track"><div class="stat-fill" style="width:${hpPct}%;background:#39ff9e;"></div></div><span class="mono">${ch.baseStats.maxHp}</span></div>
          <div class="stat-row"><span>撞击</span><div class="stat-track"><div class="stat-fill" style="width:${ramPct}%;background:#ff9500;"></div></div><span class="mono">${Math.round(ch.baseStats.ramPower * 100)}%</span></div>
        </div>
        <div class="trait-block">
          <div><strong>被动 · ${ch.passiveTitle}</strong>：${ch.passiveDesc}</div>
          <div style="margin-top:6px;"><strong>主动技能 · ${ch.skillName}</strong>：${ch.skillDesc}</div>
        </div>
        ${
          !unlocked
            ? `<div class="tag-badge" style="background:rgba(255,59,92,0.16);color:#ff8fa3;align-self:flex-start;">🔒 ${ch.unlockHint || '待解锁'}</div>`
            : ''
        }
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="screen">
      <div class="brand-header">
        <div>
          <h1 class="brand-title">OVERDRIVE</h1>
          <div class="brand-sub">3D 追尾赛博肉鸽武装漂移竞速 · 马车式起跳漂移 · 飞跃特技 · 1v1 王牌死斗</div>
        </div>
        <div class="title-header-meta">
          <span class="tag-badge mono" style="background:rgba(255,255,255,0.06);color:#cbd5e1;">胜场 ${meta.totalWins} / 总局数 ${meta.totalRuns}</span>
          <span class="tag-badge mono" style="background:rgba(255,59,127,0.14);color:#ff6b9d;">累计 KO ${meta.totalKOs}</span>
          ${meta.bestTimeSec !== null ? `<span class="tag-badge mono" style="background:rgba(0,240,255,0.12);color:#00f0ff;">最快通关 ${formatTime(meta.bestTimeSec)}</span>` : ''}
          <button class="btn btn-sm" id="btn-codex">芯片图鉴 (${meta.discoveredChips.length}/${CHIPS.length})</button>
          <button class="btn btn-sm" id="btn-mute-title">${meta.muted ? '🔇 已静音' : '🔊 音效开'}</button>
        </div>
      </div>

      <div>
        <div class="panel-title">选择出战车架 // SELECT CHASSIS</div>
        <div class="chassis-grid">${chassisHtml}</div>
      </div>

      <div class="launch-bar">
        <div>
          <div class="panel-title" style="margin-bottom:6px;">热力难度等级 // HEAT LEVEL（每级提升敌车火力与环境危险）</div>
          <div class="heat-selector">${heatCards}</div>
        </div>
        <div class="launch-actions">
          <div class="controls-hint controls-hint-desktop">
            <div>操控：<span class="mono" style="color:#f8fafc;">WASD / 方向键</span> 驾驶 · <span class="mono" style="color:#00f0ff;">Space</span> 起跳锁向漂移 / 空中特技</div>
            <div>武装：<span class="mono" style="color:#ffe64d;">Shift</span> 氮气 · <span class="mono" style="color:#ff2a78;">E</span> 技能 · <span class="mono" style="color:#ff5ca8;">拾取赛道菱形充能块</span> 激活前向武装</div>
          </div>
          <div class="controls-hint controls-hint-mobile">
            <div>触控：<span class="mono" style="color:#f8fafc;">进入赛道自动强制横屏</span> · <span class="mono" style="color:#00f0ff;">左下摇杆转向</span>（全程自动油门）· <span class="mono" style="color:#00f0ff;">右下漂移/起跳</span></div>
            <div>武装：<span class="mono" style="color:#ffe64d;">氮气</span> / <span class="mono" style="color:#ff2a78;">主动技能</span> / 刹车独立按键 · 拾取赛道菱形充能块激活前向火力</div>
          </div>
          <button class="btn btn-primary" id="btn-start-run">启动大奖赛 · OVERDRIVE</button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLElement>('.chassis-card:not(.locked)').forEach((el) => {
    el.addEventListener('click', () => {
      sound.playUiClick();
      callbacks.onSelectChassis(el.dataset.chassis!);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.heat-pill:not(:disabled)').forEach((el) => {
    el.addEventListener('click', () => {
      sound.playUiClick();
      callbacks.onSelectHeat(Number(el.dataset.heat));
    });
  });

  container.querySelector('#btn-start-run')?.addEventListener('click', () => {
    sound.playUiClick(true);
    callbacks.onStartRun();
  });
  container.querySelector('#btn-mute-title')?.addEventListener('click', () => {
    callbacks.onToggleMute();
  });
  container.querySelector('#btn-codex')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onOpenCodex();
  });
}

export function renderMapScreen(
  container: HTMLElement,
  run: RunState,
  muted: boolean,
  callbacks: {
    onSelectNode: (node: TourNode) => void;
    onOpenBuild: () => void;
    onToggleMute: () => void;
    onAbandon: () => void;
  },
) {
  const selectable = getSelectableNodeIds(run.map);
  const bossDef = BOSSES[run.map.bossId];
  const boardW = 960;
  const boardH = 336;

  // Compute node positions
  const posMap = new Map<string, { x: number; y: number }>();
  const layerCount = run.map.layers.length;
  run.map.layers.forEach((layer, lIdx) => {
    const x = 82 + (lIdx / (layerCount - 1)) * (boardW - 170);
    layer.forEach((node, cIdx) => {
      const y =
        layer.length === 1
          ? boardH * 0.5
          : 52 + (cIdx / (layer.length - 1)) * (boardH - 104);
      posMap.set(node.id, { x, y });
    });
  });

  // Build SVG connecting edges
  let linesSvg = '';
  for (const layer of run.map.layers) {
    for (const node of layer) {
      const from = posMap.get(node.id)!;
      for (const nextId of node.nextIds) {
        const to = posMap.get(nextId)!;
        const activeEdge =
          (run.map.currentNodeId === node.id && selectable.has(nextId)) ||
          (node.completed && run.map.layers[node.layer + 1]?.some((n) => n.id === nextId && n.visited));
        linesSvg += `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="${activeEdge ? '#00f0ff' : 'rgba(148,163,184,0.25)'}" stroke-width="${activeEdge ? 3 : 2}" ${activeEdge ? '' : 'stroke-dasharray="6 5"'} />`;
      }
    }
  }

  const iconFor: Record<string, string> = {
    race: '🏁',
    elite: '💀',
    pit: '🔧',
    shop: '🛒',
    event: '⚡',
    boss: '👑',
  };

  const shortSubFor: Record<string, string> = {
    pit: '修复 / 升级部件',
    shop: '黑市选购 / 刷新',
    event: '高危随机抉择',
    elite: '精英 · 必掉稀有',
    boss: '1v1 王牌死斗',
  };

  const biomeBadge: Record<string, { label: string; color: string }> = {
    sakura_canyon: { label: '🌸 樱花峡谷', color: '#ff8cc6' },
    sunset_coast: { label: '🌅 落日海岸', color: '#ffbb55' },
    neo_tokyo: { label: '🌃 雨夜新东京', color: '#38f2ff' },
  };

  let nodesHtml = '';
  for (const layer of run.map.layers) {
    for (const node of layer) {
      const pos = posMap.get(node.id)!;
      const isSel = selectable.has(node.id);
      const isCurr = run.map.currentNodeId === node.id;
      const mutTags = node.mutators
        .map((m) => `<span style="color:${MUTATORS[m].color};font-size:0.64rem;display:block;">• ${MUTATORS[m].name}</span>`)
        .join('');
      const subLabel = node.type === 'race' ? `第 ${node.layer + 1} 站 · 前${node.qualifyRank}晋级` : shortSubFor[node.type] || `第 ${node.layer + 1} 站`;
      const isRaceType = node.type === 'race' || node.type === 'elite' || node.type === 'boss';
      const bTag = isRaceType
        ? `<span style="color:${biomeBadge[node.biome]?.color || '#00f0ff'};font-size:0.64rem;font-weight:700;display:block;margin-top:2px;">${biomeBadge[node.biome]?.label || ''}</span>`
        : '';
      nodesHtml += `
        <div class="map-node ${isSel ? 'selectable' : ''} ${node.completed ? 'completed' : ''} ${isCurr ? 'current' : ''} ${node.type === 'boss' ? 'boss-node' : ''}"
          style="left:${pos.x}px;top:${pos.y}px;"
          data-node-id="${node.id}">
          <div class="node-icon">${iconFor[node.type]}</div>
          <div class="node-title">${node.title}</div>
          <div class="node-sub">${subLabel}</div>
          ${bTag}
          ${mutTags}
        </div>
      `;
    }
  }

  const stats = computePlayerStats(run);
  const wpnDef = getPartDef(run.parts.weapon.defId);

  const chipPills =
    run.chips.length === 0
      ? '<span style="color:#64748b;font-size:0.84rem;">暂未装载超频芯片</span>'
      : run.chips
          .map((id) => {
            const c = getChipDef(id);
            const arch = ARCHETYPE_LABELS[c.archetype];
            return `<span class="chip-pill" title="${c.desc}" style="border-color:${arch.color}55;"><span>${c.icon}</span><span>${c.name}</span></span>`;
          })
          .join('');

  const hpPct = Math.max(0, Math.min(100, (run.hp / Math.max(1, run.maxHp)) * 100));
  const mapHpBanner =
    hpPct < 55
      ? `
        <div class="hull-alert-banner ${hpPct < 35 ? 'critical' : 'warn'}">
          <span>${hpPct < 35 ? '🚨 耐久危急警告' : '⚠️ 残血继承提醒'}：当前车体耐久仅剩 <strong>${Math.round(run.hp)} / ${run.maxHp} (${Math.round(hpPct)}%)</strong>，将直接带入下一关卡！建议优先留意 🔧 维修站或稳健走位。</span>
        </div>
      `
      : '';

  container.innerHTML = `
    <div class="screen">
      ${renderTopBarHtml(run, muted)}

      <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;">
        <div>
          <h2 style="font-size:1.35rem;font-weight:900;letter-spacing:0.06em;">巡回大奖赛路线图 // GRAND PRIX ROUTE</h2>
          <p style="font-size:0.84rem;color:#94a3b8;margin-top:3px;">点击高亮节点出发！车体耐久跨关卡继承，请合理规划维修站回血、黑市改装与精英风险。</p>
        </div>
        <div class="mono" style="font-size:0.82rem;color:#00f0ff;">
          极速 ${stats.topSpeed} · 武装：${wpnDef.name} Lv.${run.parts.weapon.level}
        </div>
      </div>

      ${mapHpBanner}

      <div class="map-scroll-hint">← 左右滑动路线图查看全部关卡，点击高亮节点出发 →</div>

      <div class="map-shell" id="map-shell">
        <div class="map-board">
          <svg class="map-svg" viewBox="0 0 ${boardW} ${boardH}">${linesSvg}</svg>
          ${nodesHtml}
        </div>
      </div>

      <div class="map-footer-grid">
        <div class="panel-box">
          <div class="panel-title">已装载超频芯片 (${run.chips.length}) // OVERCLOCK CHIPS</div>
          <div class="chip-strip">${chipPills}</div>
        </div>
        <div class="panel-box" style="border-color:${bossDef.color}66;">
          <div class="panel-title" style="color:${bossDef.color};">终点王牌情报 // FINAL ACE INTEL</div>
          <div style="font-size:1.05rem;font-weight:800;">${bossDef.name} <span class="mono" style="font-size:0.78rem;color:#94a3b8;">${bossDef.code}</span></div>
          <p style="font-size:0.82rem;color:#cbd5e1;margin-top:6px;line-height:1.45;">${bossDef.desc}</p>
          <div style="font-size:0.78rem;color:${bossDef.accent};margin-top:6px;">二阶段狂暴【${bossDef.phase2Name}】：${bossDef.phase2Desc}</div>
        </div>
      </div>
    </div>
  `;

  bindTopBarActions(container, callbacks);

  // Auto-scroll horizontal tour map to center the next selectable node on narrow mobile screens
  const mapShell = container.querySelector<HTMLElement>('#map-shell');
  const firstSelectable = container.querySelector<HTMLElement>('.map-node.selectable');
  if (mapShell && firstSelectable) {
    requestAnimationFrame(() => {
      const targetLeft = firstSelectable.offsetLeft - mapShell.clientWidth * 0.5;
      mapShell.scrollLeft = Math.max(0, targetLeft);
    });
  }

  container.querySelectorAll<HTMLElement>('.map-node.selectable').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.nodeId!;
      for (const layer of run.map.layers) {
        const found = layer.find((n) => n.id === id);
        if (found) {
          sound.playUiClick(true);
          callbacks.onSelectNode(found);
          return;
        }
      }
    });
  });
}

export function renderShopScreen(
  container: HTMLElement,
  run: RunState,
  stock: ShopStock,
  muted: boolean,
  callbacks: {
    onBuyPart: (idx: number) => void;
    onBuyChip: (idx: number) => void;
    onReroll: () => void;
    onLeave: () => void;
    onOpenBuild: () => void;
    onToggleMute: () => void;
    onAbandon: () => void;
  },
) {
  const partsHtml = stock.parts
    .map((p, idx) => {
      if (!p) {
        return `<div class="item-card" style="opacity:0.4;justify-content:center;align-items:center;min-height:130px;">已售罄</div>`;
      }
      const rar = RARITY_COLORS[p.rarity];
      const curInst = run.parts[p.slot];
      const curDef = getPartDef(curInst.defId);
      const tradeIn = Math.round(curDef.price * 0.45);
      const netCost = Math.max(15, p.price - tradeIn);
      const canAfford = run.credits >= netCost;
      return `
        <div class="item-card" style="border-color:${rar.border}66;">
          <div class="item-header">
            <span class="item-name">${p.name}</span>
            <span class="tag-badge" style="background:${rar.bg};color:${rar.border};">${SLOT_LABELS[p.slot]} · ${rar.label}</span>
          </div>
          <div class="item-desc">${p.desc}</div>
          <div style="font-size:0.74rem;color:#94a3b8;">替换当前：${curDef.name} Lv.${curInst.level}（旧件折抵 $${tradeIn}）</div>
          <div class="item-footer">
            <span class="mono" style="color:#ffe64d;font-weight:800;">净价 $${netCost}</span>
            <button class="btn btn-sm ${canAfford ? 'btn-amber' : ''}" data-buy-part="${idx}" ${!canAfford ? 'disabled' : ''}>购买换装</button>
          </div>
        </div>
      `;
    })
    .join('');

  const chipsHtml = stock.chips
    .map((c, idx) => {
      if (!c) {
        return `<div class="item-card" style="opacity:0.4;justify-content:center;align-items:center;min-height:130px;">已售罄</div>`;
      }
      const rar = RARITY_COLORS[c.rarity];
      const arch = ARCHETYPE_LABELS[c.archetype];
      const canAfford = run.credits >= c.price;
      return `
        <div class="item-card" style="border-color:${rar.border}66;">
          <div class="item-header">
            <span class="item-name">${c.icon} ${c.name}</span>
            <span class="tag-badge" style="background:${arch.color}22;color:${arch.color};">${arch.name}</span>
          </div>
          <div class="item-desc">${c.desc}</div>
          <div class="item-footer">
            <span class="mono" style="color:#ffe64d;font-weight:800;">$${c.price}</span>
            <button class="btn btn-sm ${canAfford ? 'btn-primary' : ''}" data-buy-chip="${idx}" ${!canAfford ? 'disabled' : ''}>安装芯片</button>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="screen">
      ${renderTopBarHtml(run, muted)}
      <div class="shop-header">
        <div>
          <h2 style="font-size:1.45rem;font-weight:900;">黑市改装商 // BLACK MARKET GARAGE</h2>
          <p style="font-size:0.84rem;color:#94a3b8;margin-top:3px;">换装部件会自动折价回收旧件；超频芯片无上限叠加，构筑你的毁灭流派！</p>
        </div>
        <div class="shop-actions">
          <button class="btn btn-amber" id="btn-reroll" ${run.credits < stock.rerollCost ? 'disabled' : ''}>刷新货架 ($${stock.rerollCost})</button>
          <button class="btn btn-primary" id="btn-leave-shop">离开黑市 → 返回路线图</button>
        </div>
      </div>

      <div>
        <div class="panel-title">车载部件货架 // HARDWARE MODULES</div>
        <div class="cards-row">${partsHtml}</div>
      </div>

      <div>
        <div class="panel-title">超频芯片货架 // OVERCLOCK CHIPS</div>
        <div class="cards-row">${chipsHtml}</div>
      </div>
    </div>
  `;

  bindTopBarActions(container, callbacks);
  container.querySelectorAll<HTMLButtonElement>('[data-buy-part]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick(true);
      callbacks.onBuyPart(Number(btn.dataset.buyPart));
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-buy-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick(true);
      callbacks.onBuyChip(Number(btn.dataset.buyChip));
    });
  });
  container.querySelector('#btn-reroll')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onReroll();
  });
  container.querySelector('#btn-leave-shop')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onLeave();
  });
}

export function renderPitScreen(
  container: HTMLElement,
  run: RunState,
  muted: boolean,
  callbacks: {
    onRepair: () => void;
    onUpgradePart: (slot: PartSlot) => void;
    onOpenBuild: () => void;
    onToggleMute: () => void;
    onAbandon: () => void;
  },
) {
  const healAmt = Math.round(run.maxHp * 0.45);
  const slots: PartSlot[] = ['engine', 'tires', 'turbo', 'weapon', 'armor'];
  const upgradeCards = slots
    .map((slot) => {
      const inst = run.parts[slot];
      const def = getPartDef(inst.defId);
      const maxed = inst.level >= 4;
      return `
        <div class="item-card ${!maxed ? 'clickable' : ''}" data-upg-slot="${slot}" style="${maxed ? 'opacity:0.45;' : ''}">
          <div class="item-header">
            <span class="item-name">${def.name}</span>
            <span class="tag-badge mono" style="background:rgba(0,240,255,0.14);color:#00f0ff;">Lv.${inst.level} ${maxed ? 'MAX' : `→ Lv.${inst.level + 1}`}</span>
          </div>
          <div style="font-size:0.76rem;color:#94a3b8;">${SLOT_LABELS[slot]}</div>
          <div class="item-desc">${def.desc}</div>
          <div class="item-footer">
            <span style="color:#39ff9e;">${maxed ? '已达最高超频等级' : `全属性提升 +${Math.round(def.perLevelScale * 100)}%`}</span>
            ${!maxed ? `<span class="mono" style="color:#00f0ff;font-weight:800;">免费强化</span>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="screen">
      ${renderTopBarHtml(run, muted)}
      <div>
        <h2 style="font-size:1.45rem;font-weight:900;">地下维修站 // UNDERGROUND PIT STOP</h2>
        <p style="font-size:0.86rem;color:#94a3b8;margin-top:4px;">维修站时间有限：选择 <strong>全车纳米维修</strong>，或者挑选 <strong>1 件已装部件免费超频升级</strong>！</p>
      </div>

      <div class="panel-box pit-repair-box" style="border-color:rgba(57,255,158,0.45);">
        <div>
          <div style="font-size:1.1rem;font-weight:800;color:#39ff9e;">方案一：纳米车体紧急维修</div>
          <div style="font-size:0.84rem;color:#cbd5e1;margin-top:4px;">立刻恢复 <strong>+${healAmt} 点</strong> 车体耐久（当前 ${Math.round(run.hp)} / ${run.maxHp}），同时清理车体暗伤。</div>
        </div>
        <button class="btn btn-primary" id="btn-pit-repair" style="background:#39ff9e;border-color:#39ff9e;">立即维修 (+${healAmt} HP)</button>
      </div>

      <div>
        <div class="panel-title">方案二：挑选一件已装部件免费超频升级 (+1 Lv)</div>
        <div class="cards-row">${upgradeCards}</div>
      </div>
    </div>
  `;

  bindTopBarActions(container, callbacks);
  container.querySelector('#btn-pit-repair')?.addEventListener('click', () => {
    sound.playUiClick(true);
    callbacks.onRepair();
  });
  container.querySelectorAll<HTMLElement>('.item-card.clickable[data-upg-slot]').forEach((el) => {
    el.addEventListener('click', () => {
      sound.playUiClick(true);
      callbacks.onUpgradePart(el.dataset.upgSlot as PartSlot);
    });
  });
}

export function renderEventScreen(
  container: HTMLElement,
  run: RunState,
  eventDef: CyberEventDef,
  outcomeText: string | null,
  muted: boolean,
  callbacks: {
    onChoose: (idx: number) => void;
    onContinue: () => void;
    onOpenBuild: () => void;
    onToggleMute: () => void;
    onAbandon: () => void;
  },
) {
  const choicesHtml = eventDef.choices
    .map((c, idx) => {
      const enabled = c.canPick ? c.canPick(run) : true;
      return `
        <button class="choice-btn" data-choice="${idx}" ${!enabled ? 'disabled' : ''}>
          <div>
            <div style="font-weight:800;font-size:0.98rem;">${c.label}</div>
            <div style="font-size:0.8rem;color:#94a3b8;margin-top:3px;">${c.sublabel}</div>
          </div>
          <span class="tag-badge mono" style="background:rgba(0,240,255,0.12);color:#00f0ff;">${c.effectText}</span>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="screen">
      ${renderTopBarHtml(run, muted)}
      <div class="panel-box" style="max-width:780px;margin:20px auto;width:100%;display:flex;flex-direction:column;gap:16px;">
        <div class="mono" style="font-size:0.78rem;color:#ffaa00;letter-spacing:0.1em;">${eventDef.code}</div>
        <h2 style="font-size:1.55rem;font-weight:900;">${eventDef.title}</h2>
        <div class="event-story">${eventDef.story}</div>
        ${
          outcomeText
            ? `
              <div style="padding:14px 16px;background:rgba(57,255,158,0.1);border:1px solid rgba(57,255,158,0.4);border-radius:8px;font-size:0.95rem;line-height:1.5;">
                ${outcomeText}
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button class="btn btn-primary" id="btn-event-next">继续巡回赛 →</button>
              </div>
            `
            : `<div class="choice-list">${choicesHtml}</div>`
        }
      </div>
    </div>
  `;

  bindTopBarActions(container, callbacks);
  container.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUiClick(true);
      callbacks.onChoose(Number(btn.dataset.choice));
    });
  });
  container.querySelector('#btn-event-next')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onContinue();
  });
}

export function renderRaceDebrief(
  container: HTMLElement,
  run: RunState,
  result: RaceResult,
  node: TourNode,
  partHandled: boolean,
  callbacks: {
    onEquipPart: (part: PartDef) => void;
    onSellPart: (part: PartDef) => void;
    onPickChip: (chip: ChipDef | null) => void;
    onPickRevive: () => void;
  },
) {
  const headline = result.bossKilled
    ? '王牌击毁 // ACE ELIMINATED'
    : result.wipeout
      ? '清场完胜 // WIPEOUT x2'
      : result.qualified
        ? `成功晋级 // 第 ${result.rank} 名`
        : '带伤强行晋级 // QUALIFY PENALTY';

  const headlineColor = result.wipeout || result.bossKilled ? '#ffe64d' : result.qualified ? '#39ff9e' : '#ff9500';

  const chipsHtml = result.chipChoices
    .map((c, idx) => {
      const rar = RARITY_COLORS[c.rarity];
      const arch = ARCHETYPE_LABELS[c.archetype];
      return `
        <div class="item-card clickable" data-pick-chip="${idx}" style="border-color:${rar.border}88;">
          <div class="item-header">
            <span class="item-name">${c.icon} ${c.name}</span>
            <span class="tag-badge" style="background:${arch.color}22;color:${arch.color};">${arch.name}</span>
          </div>
          <div class="item-desc">${c.desc}</div>
          <div class="item-footer">
            <span class="tag-badge" style="background:${rar.bg};color:${rar.border};">${rar.label}</span>
            <span class="mono" style="color:#00f0ff;font-weight:800;">选择安装 →</span>
          </div>
        </div>
      `;
    })
    .join('');

  const partBlock =
    result.partReward && !partHandled
      ? `
        <div class="panel-box" style="border-color:#ffaa0066;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <div class="mono" style="font-size:0.74rem;color:#ffaa00;">额外战利品掉落 · ${SLOT_LABELS[result.partReward.slot]}</div>
            <div style="font-size:1.05rem;font-weight:800;margin-top:2px;">${result.partReward.name}</div>
            <div style="font-size:0.82rem;color:#cbd5e1;margin-top:2px;">${result.partReward.desc}</div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-amber btn-sm" id="btn-equip-drop">替换装备</button>
            <button class="btn btn-sm" id="btn-sell-drop">拆解换 $${Math.round(result.partReward.price * 0.5)}</button>
          </div>
        </div>
      `
      : '';

  const curHp = Math.round(run.hp);
  const hpPct = Math.max(0, Math.min(100, (curHp / Math.max(1, run.maxHp)) * 100));
  const hpClass = hpPct < 35 ? 'low' : hpPct < 60 ? 'mid' : '';
  const hpColor = hpPct < 35 ? '#ff3b5c' : hpPct < 60 ? '#ffaa00' : '#39ff9e';
  const hpDelta = result.remainingHp - result.startHp;
  const deltaStr = hpDelta === 0 ? '无损' : hpDelta > 0 ? `+${hpDelta} HP` : `${hpDelta} HP`;
  const deltaColor = hpDelta < 0 ? '#ff3b5c' : hpDelta > 0 ? '#39ff9e' : '#94a3b8';
  const segPct = Math.max(4, (25 / Math.max(25, run.maxHp)) * 100);
  const reviveFull = run.revives >= 2;

  container.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div>
          <div class="mono" style="font-size:0.78rem;color:#94a3b8;">${node.title} · 赛后结算</div>
          <h2 style="font-size:1.65rem;font-weight:900;color:${headlineColor};margin-top:4px;">${headline}</h2>
        </div>

        <div class="result-grid">
          <div class="result-tile"><div class="result-tile-label">最终名次</div><div class="result-tile-val">#${result.rank} / ${result.totalRacers}</div></div>
          <div class="result-tile"><div class="result-tile-label">击毁敌车 KO</div><div class="result-tile-val" style="color:#ff3b7f;">${result.kos}</div></div>
          <div class="result-tile"><div class="result-tile-label">总计赛博币</div><div class="result-tile-val" style="color:#ffe64d;">+$${result.creditsEarned + result.bountyCredits}</div></div>
          <div class="result-tile"><div class="result-tile-label">本场耐久变化</div><div class="result-tile-val" style="color:${deltaColor};">${deltaStr}</div></div>
        </div>

        <div class="debrief-hull-box ${hpPct < 35 ? 'critical' : hpPct < 60 ? 'warn' : ''}">
          <div class="debrief-hull-head">
            <span>🛡️ 车体耐久（跨关继承）</span>
            <span class="mono" style="color:${hpColor};font-weight:900;">
              ${result.startHp} → ${curHp} / ${run.maxHp} (${Math.round(hpPct)}%)
            </span>
          </div>
          <div class="debrief-hull-track">
            <div class="hp-bar-fill ${hpClass}" style="width:${hpPct}%;"></div>
            <div class="hp-bar-ticks" style="background-size:${segPct.toFixed(3)}% 100%;"></div>
          </div>
          <div class="debrief-hull-note">
            ${
              hpPct < 35
                ? '🚨 警告：当前耐久极低且会直接继承至下一关！建议领取下方【应急复活核心】或优先前往维修站。'
                : hpPct < 60
                  ? '⚠️ 提示：剩余耐久将继承至下一关，赛道上可拾取 ✚ 绿色维修球回血，也可在下方选择复活核心保底。'
                  : '✓ 剩余耐久将完整带入下一关卡（每格刻度代表 25 点耐久）。'
            }
          </div>
        </div>

        ${
          result.revivesUsed > 0
            ? `<div style="font-size:0.85rem;color:#6ee7b7;padding:8px 12px;background:rgba(16,185,129,0.14);border:1px solid rgba(57,255,158,0.45);border-radius:6px;">🔋 本关已消耗 ${result.revivesUsed} 枚应急复活核心触发免死复活（剩余持有：×${run.revives}）。</div>`
            : ''
        }

        ${renderDamageStatsHtml(result)}

        ${
          result.hpPenalty > 0
            ? `<div style="font-size:0.85rem;color:#ff9500;padding:8px 12px;background:rgba(255,149,0,0.12);border-radius:6px;">⚠️ 未进入前 ${result.qualifyRank} 名晋级线！强行突破安保防线损失了 ${result.hpPenalty} 点车体耐久。</div>`
            : ''
        }
        ${
          result.betOutcome
            ? `<div style="font-size:0.85rem;color:${result.betOutcome.won ? '#39ff9e' : '#ff3b5c'};padding:8px 12px;background:rgba(255,255,255,0.05);border-radius:6px;">
                🎲 地下对赌${result.betOutcome.won ? `大获全胜！赢得 +$${result.betOutcome.delta} 赛博币` : '失败，押金没收'}（${result.betOutcome.desc}）
              </div>`
            : ''
        }

        ${partBlock}

        <div>
          <div class="panel-title">战利品三选一：安装 1 枚超频芯片 或 领取下方复活道具</div>
          <div class="cards-row">${chipsHtml}</div>
        </div>

        <div class="debrief-alt-bar">
          <button class="btn btn-revive" id="btn-pick-revive" ${reviveFull ? 'disabled' : ''}>
            <span class="btn-revive-title">🔋 领取【应急复活核心】+1（当前 ${run.revives}/2${reviveFull ? ' · 已满' : ''}）</span>
            <span class="btn-revive-sub">代替芯片奖励 · 爆车时自动免死复活，回复 60% 耐久 + 45 护盾 + 3秒无敌</span>
          </button>
          <button class="btn btn-sm" id="btn-skip-chip">🪙 跳过奖励，改拿 +35 赛博币</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-equip-drop')?.addEventListener('click', () => {
    sound.playUiClick(true);
    callbacks.onEquipPart(result.partReward!);
  });
  container.querySelector('#btn-sell-drop')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onSellPart(result.partReward!);
  });
  container.querySelectorAll<HTMLElement>('[data-pick-chip]').forEach((el) => {
    el.addEventListener('click', () => {
      sound.playUiClick(true);
      callbacks.onPickChip(result.chipChoices[Number(el.dataset.pickChip)]);
    });
  });
  container.querySelector('#btn-pick-revive')?.addEventListener('click', () => {
    if (run.revives >= 2) return;
    sound.playUiClick(true);
    callbacks.onPickRevive();
  });
  container.querySelector('#btn-skip-chip')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onPickChip(null);
  });
}

function renderDamageStatsHtml(result: RaceResult, stageMeta?: { title: string; maxHp: number }): string {
  const stats = result.damageStats;
  const totalBucketDmg = stats.breakdown.reduce((acc, b) => acc + b.totalDamage, 0);
  const denom = Math.max(1, totalBucketDmg);

  const summaryPills = [
    `<span class="dmg-stat-pill dmg">总扣血 <strong>-${stats.totalDamage} HP</strong></span>`,
    stats.shieldAbsorbed > 0
      ? `<span class="dmg-stat-pill shield">🛡️ 护盾抵挡 <strong>${stats.shieldAbsorbed}</strong></span>`
      : '',
    stats.totalHealed > 0
      ? `<span class="dmg-stat-pill heal">💚 本场回血 <strong>+${stats.totalHealed} HP</strong></span>`
      : '',
    result.revivesUsed > 0
      ? `<span class="dmg-stat-pill revive">🔋 触发复活 <strong>×${result.revivesUsed}</strong></span>`
      : '',
    stageMeta
      ? `<span class="dmg-stat-pill entry">入场 <strong>${result.startHp}</strong> → 结算 <strong>${result.remainingHp}/${stageMeta.maxHp}</strong></span>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const fatalBanner = stats.fatalHit
    ? `
      <div class="dmg-fatal-strip">
        ☠️ 致命一击：<strong>${stats.fatalHit.icon} ${stats.fatalHit.label}</strong>（<strong>-${stats.fatalHit.amount} HP</strong>${stats.fatalHit.attackerName ? ` · 来自 ${stats.fatalHit.attackerName}` : ''}）
      </div>
    `
    : '';

  const rowsHtml =
    stats.breakdown.length === 0
      ? `<div class="dmg-stat-empty">✨ 本关完美无伤（0 点耐久损失）</div>`
      : stats.breakdown
          .map((b, idx) => {
            const sharePct = Math.round((b.totalDamage / denom) * 100);
            const barW = Math.max(4, Math.min(100, (b.totalDamage / denom) * 100));
            return `
              <div class="dmg-stat-row ${idx === 0 ? 'top-cause' : ''}">
                <div class="dmg-stat-row-top">
                  <div class="dmg-stat-name">
                    <span>${b.icon}</span>
                    <strong>${b.label}</strong>
                    <span class="dmg-stat-meta mono">${b.hits} 次 · 单次最高 -${b.maxSingleHit}</span>
                  </div>
                  <div class="dmg-stat-val mono">
                    <strong style="color:${b.color};">-${b.totalDamage} HP</strong>
                    <span class="dmg-stat-pct">${sharePct}%</span>
                  </div>
                </div>
                <div class="dmg-stat-bar-track">
                  <div class="dmg-stat-bar-fill" style="width:${barW.toFixed(1)}%;background:${b.color};"></div>
                </div>
              </div>
            `;
          })
          .join('');

  return `
    <div class="dmg-stats-card">
      <div class="dmg-stats-head">
        <div class="dmg-stats-title">📊 ${stageMeta ? `${stageMeta.title} · ` : ''}本关扣血原因统计</div>
        <div class="dmg-stats-pills">${summaryPills}</div>
      </div>
      ${fatalBanner}
      <div class="dmg-stats-list">${rowsHtml}</div>
    </div>
  `;
}

export function renderEndScreen(
  container: HTMLElement,
  run: RunState,
  won: boolean,
  newlyUnlocked: string[],
  heatUnlocked: number | null,
  callbacks: { onPlayAgain: () => void; onBackGarage: () => void },
  lastRace?: { result: RaceResult; node: TourNode },
) {
  const chassis = getChassisDef(run.chassisId);
  const chipPills = run.chips
    .map((id) => {
      const c = getChipDef(id);
      return `<span class="chip-pill">${c.icon} ${c.name}</span>`;
    })
    .join('');

  const lastStageBreakdown = lastRace
    ? renderDamageStatsHtml(lastRace.result, {
        title: `第 ${lastRace.node.layer + 1} 站「${lastRace.node.title}」`,
        maxHp: run.maxHp,
      })
    : '';

  container.innerHTML = `
    <div class="screen screen-centered">
      <div class="modal-card" style="max-width:740px;border-color:${won ? '#39ff9e' : '#ff3b5c'};">
        <div class="mono" style="font-size:0.82rem;color:${won ? '#39ff9e' : '#ff3b5c'};letter-spacing:0.12em;">
          ${won ? 'GRAND PRIX CHAMPION // 巡回赛冠军' : 'CHASSIS DESTROYED // 爆车淘汰'}
        </div>
        <h2 style="font-size:2rem;font-weight:900;">${won ? '制霸赛博巡回赛！' : '车体彻底解体'}</h2>
        <p style="font-size:0.9rem;color:#cbd5e1;">
          ${won ? `你驾驶【${chassis.name}】在 HEAT ${run.heat} 难度下击败终点赛博王牌，夺得 OVERDRIVE 冠军！` : `你的【${chassis.name}】在第 ${run.completedNodes + 1} 站折戟沉沙。对照下方扣血统计看看主要失血点吧！`}
        </p>

        <div class="result-grid">
          <div class="result-tile"><div class="result-tile-label">通关进度</div><div class="result-tile-val">${run.completedNodes} / 7 站</div></div>
          <div class="result-tile"><div class="result-tile-label">本局击毁 KO</div><div class="result-tile-val" style="color:#ff3b7f;">${run.totalKOs}</div></div>
          <div class="result-tile"><div class="result-tile-label">总竞速用时</div><div class="result-tile-val" style="color:#00f0ff;">${formatTime(run.totalTime)}</div></div>
          <div class="result-tile"><div class="result-tile-label">芯片构筑数</div><div class="result-tile-val" style="color:#ffe64d;">${run.chips.length}</div></div>
        </div>

        ${lastStageBreakdown}

        ${
          newlyUnlocked.length > 0 || heatUnlocked !== null
            ? `
              <div style="padding:12px 14px;background:rgba(0,240,255,0.12);border:1px solid #00f0ff;border-radius:8px;">
                <div style="font-weight:800;color:#00f0ff;margin-bottom:4px;">🔓 局外新解锁！</div>
                ${newlyUnlocked.map((u) => `<div style="font-size:0.86rem;">• 新出战车架：<strong>${u}</strong></div>`).join('')}
                ${heatUnlocked !== null ? `<div style="font-size:0.86rem;">• 新难度等级：<strong>HEAT ${heatUnlocked}</strong></div>` : ''}
              </div>
            `
            : ''
        }

        <div>
          <div class="panel-title">本局最终芯片构筑</div>
          <div class="chip-strip">${chipPills || '<span style="color:#64748b;">无芯片</span>'}</div>
        </div>

        <div style="display:flex;gap:12px;justify-content:flex-end;margin-top:6px;">
          <button class="btn" id="btn-end-garage">返回车库选择</button>
          <button class="btn btn-primary" id="btn-end-again">立刻再来一局</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-end-garage')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onBackGarage();
  });
  container.querySelector('#btn-end-again')?.addEventListener('click', () => {
    sound.playUiClick(true);
    callbacks.onPlayAgain();
  });
}

export function renderBuildModal(
  container: HTMLElement,
  run: RunState,
  title: string,
  onClose: () => void,
  extraFooterHtml = '',
) {
  const stats = computePlayerStats(run);
  const slots: PartSlot[] = ['engine', 'tires', 'turbo', 'weapon', 'armor'];
  const partsHtml = slots
    .map((s) => {
      const inst = run.parts[s];
      const def = getPartDef(inst.defId);
      const rar = RARITY_COLORS[def.rarity];
      return `
        <div class="item-card" style="border-color:${rar.border}55;">
          <div class="item-header">
            <span class="item-name">${def.name}</span>
            <span class="tag-badge mono" style="background:rgba(0,240,255,0.12);color:#00f0ff;">Lv.${inst.level}</span>
          </div>
          <div style="font-size:0.74rem;color:#94a3b8;">${SLOT_LABELS[s]} · ${rar.label}</div>
          <div class="item-desc">${def.desc}</div>
        </div>
      `;
    })
    .join('');

  const chipsHtml =
    run.chips.length === 0
      ? '<p style="color:#64748b;font-size:0.86rem;">尚未装载任何超频芯片。</p>'
      : run.chips
          .map((id) => {
            const c = getChipDef(id);
            const arch = ARCHETYPE_LABELS[c.archetype];
            return `
              <div class="item-card" style="border-color:${arch.color}44;">
                <div class="item-header">
                  <span class="item-name">${c.icon} ${c.name}</span>
                  <span class="tag-badge" style="background:${arch.color}22;color:${arch.color};">${arch.name}</span>
                </div>
                <div class="item-desc">${c.desc}</div>
              </div>
            `;
          })
          .join('');

  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  overlay.innerHTML = `
    <div class="modal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <h2 style="font-size:1.35rem;font-weight:900;">${title}</h2>
        <button class="btn btn-sm" id="btn-close-modal">关闭<span class="desktop-only"> (ESC)</span></button>
      </div>
      <div class="result-grid">
        <div class="result-tile"><div class="result-tile-label">极速</div><div class="result-tile-val" style="color:#00f0ff;">${stats.topSpeed}</div></div>
        <div class="result-tile"><div class="result-tile-label">最大耐久</div><div class="result-tile-val" style="color:#39ff9e;">${stats.maxHp}</div></div>
        <div class="result-tile"><div class="result-tile-label">武器伤害/射速</div><div class="result-tile-val" style="color:#ff3b7f;">${Math.round(stats.weaponDmg)} / ${stats.weaponRate.toFixed(1)}s</div></div>
        <div class="result-tile"><div class="result-tile-label">冲撞倍率</div><div class="result-tile-val" style="color:#ff9500;">${Math.round(stats.ramPower * 100)}%</div></div>
      </div>
      <div>
        <div class="panel-title">5 大核心部件槽</div>
        <div class="cards-row">${partsHtml}</div>
      </div>
      <div>
        <div class="panel-title">已装超频芯片 (${run.chips.length})</div>
        <div class="cards-row">${chipsHtml}</div>
      </div>
      ${extraFooterHtml}
    </div>
  `;
  container.appendChild(overlay);
  overlay.querySelector('#btn-close-modal')?.addEventListener('click', () => {
    sound.playUiClick();
    overlay.remove();
    onClose();
  });
  return overlay;
}

export function renderCodexModal(container: HTMLElement, meta: MetaSave) {
  const cards = CHIPS.map((c) => {
    const seen = meta.discoveredChips.includes(c.id);
    const arch = ARCHETYPE_LABELS[c.archetype];
    return `
      <div class="item-card" style="opacity:${seen ? 1 : 0.45};border-color:${seen ? arch.color + '55' : 'var(--border-subtle)'};">
        <div class="item-header">
          <span class="item-name">${seen ? `${c.icon} ${c.name}` : '🔒 未发现芯片'}</span>
          <span class="tag-badge" style="background:${arch.color}22;color:${arch.color};">${arch.name}</span>
        </div>
        <div class="item-desc">${seen ? c.desc : '在巡回赛中获得该芯片即可解锁图鉴条目。'}</div>
      </div>
    `;
  }).join('');

  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  overlay.innerHTML = `
    <div class="modal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <h2 style="font-size:1.35rem;font-weight:900;">超频芯片图鉴 (${meta.discoveredChips.length}/${CHIPS.length})</h2>
        <button class="btn btn-sm" id="btn-close-codex">关闭</button>
      </div>
      <div class="cards-row">${cards}</div>
    </div>
  `;
  container.appendChild(overlay);
  overlay.querySelector('#btn-close-codex')?.addEventListener('click', () => {
    sound.playUiClick();
    overlay.remove();
  });
}

export function updateRaceHud(
  hudEl: HTMLElement,
  engine: RaceEngine,
  muted: boolean,
  onToggleMute: () => void,
  onPause: () => void,
) {
  const p = engine.player;
  const chassis = getChassisDef(engine.run.chassisId);
  const aliveRivals = engine.cars.filter((c) => !c.isPlayer && c.alive).length;
  const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
  const nitroPct = Math.max(0, Math.min(100, (p.nitro / Math.max(1, p.nitroCap)) * 100));
  const kmh = Math.round(p.speed * 0.56);

  // Precise millisecond arcade stopwatch (0:48.133)
  const mins = Math.floor(engine.raceTime / 60);
  const secs = Math.floor(engine.raceTime % 60);
  const ms = Math.floor((engine.raceTime % 1) * 1000);
  const timerStr = `${mins}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;

  // Overall lap progress % for top-center gold bar
  const totalRaceDist = engine.track.totalLength * engine.node.laps;
  const completedDist = Math.max(0, (Math.min(p.lap, engine.node.laps) - 1) * engine.track.totalLength + p.trackS);
  const racePct = Math.max(0, Math.min(100, (completedDist / Math.max(1, totalRaceDist)) * 100));

  const mutPills = engine.activeMutators
    .map((m) => `<span class="mutator-pill" style="color:${MUTATORS[m].color};border-color:${MUTATORS[m].color}55;">${MUTATORS[m].name}</span>`)
    .join('');

  const hasBoss = Boolean(engine.bossCar && engine.bossCar.alive);
  hudEl.classList.toggle('is-boss-race', hasBoss);

  const bossBar =
    engine.bossCar && engine.bossCar.alive
      ? (() => {
          const b = engine.bossCar;
          const bPct = Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100));
          const isOverheat = b.bossOverheatTimer > 0;
          const isTelegraph = b.bossTelegraphTimer > 0;
          const barCls = isOverheat ? 'overheat' : isTelegraph ? 'telegraph' : b.bossPhase2 ? 'phase2' : '';
          const gapM = engine.bossGapMeters;
          const gapHtml =
            gapM > 4
              ? `<span class="boss-gap-pill ahead">领先你 ${gapM}M</span>`
              : gapM < -4
                ? `<span class="boss-gap-pill behind">后方紧逼 ${Math.abs(gapM)}M</span>`
                : `<span class="boss-gap-pill neck">🔥 并驾齐驱</span>`;
          const stateHtml = isOverheat
            ? `<span class="boss-state-pill break">💥 过热破防 +40% 伤 (${b.bossOverheatTimer.toFixed(1)}s)</span>`
            : isTelegraph
              ? `<span class="boss-state-pill tele">⚠️ ${b.bossTelegraphLabel || '大招蓄力中！'}</span>`
              : b.bossPhase2
                ? `<span class="boss-state-pill p2">🔥 二阶段狂暴</span>`
                : '';
          const slipHtml = engine.playerBossSlipstream
            ? `<div class="boss-slipstream-pill">💨 咬住尾流 · 极速 +14% & 充氮气</div>`
            : '';
          return `
            <div class="boss-hud-stack">
              <div class="boss-hud-bar ${barCls}">
                <div class="boss-hud-head">
                  <div class="boss-hud-title">
                    <span style="color:${b.color};">👑 ${b.name}</span>
                    ${gapHtml}
                    ${stateHtml}
                  </div>
                  <span class="mono">${Math.max(0, Math.round(b.hp))} / ${b.maxHp}</span>
                </div>
                <div class="boss-hp-track">
                  <div class="boss-hp-fill ${isOverheat ? 'overheat' : ''}" style="width:${bPct}%"></div>
                  <div class="boss-hp-p2-mark" title="二阶段阈值"></div>
                </div>
              </div>
              ${slipHtml}
            </div>
          `;
        })()
      : '';

  const skillReady = p.skillCooldown <= 0;
  const skillHtml = skillReady
    ? `<span class="skill-badge">[E] ${chassis.skillName} 就绪</span>`
    : `<span class="skill-badge cooling">[E] ${p.skillCooldown.toFixed(1)}s</span>`;

  if (!hudEl.dataset.raceInit) {
    hudEl.dataset.raceInit = '1';
    hudEl.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-coin-row">
          <div class="hud-coin-box">
            <span class="hud-coin-hex">⬡</span>
            <span class="hud-coin-val" id="hud-credits">0</span>
            <span class="hud-coin-pop" id="hud-coin-pop"></span>
          </div>
          <div class="hud-rank-inline"><span id="hud-rank-num">1</span><small id="hud-rank-tot">/5</small></div>
        </div>
        <div class="hud-boost-track"><div class="hud-boost-fill" id="hud-nitro-fill" style="width:65%;"></div></div>
        <div class="hud-meta-strip">
          <span style="color:#00f5ff;">BOOST <span class="mono" id="hud-nitro-txt">65%</span></span>
          <span>存活 <strong id="hud-rivals" style="color:#ff528e;">4</strong> · KO <strong id="hud-kos" style="color:#ffe64d;">0</strong></span>
        </div>
      </div>

      <div class="hud-top-center">
        <div class="hud-timer-box">
          <div class="hud-stopwatch" id="hud-time">0:00.000</div>
          <div class="hud-progress-track"><div class="hud-progress-fill" id="hud-prog-fill" style="width:0%;"></div></div>
          <div class="hud-progress-meta">LAP <span id="hud-lap">1/2</span><span class="hud-node-title"> · ${engine.node.title}</span></div>
        </div>
        <div class="hud-mutators" id="hud-mutators"></div>
        <div id="hud-boss-wrap"></div>
      </div>

      <div class="hud-top-right">
        <button class="btn btn-sm hud-icon-btn" id="hud-mute-btn" aria-label="静音切换">${muted ? '🔇' : '🔊'}</button>
        <button class="btn btn-sm hud-icon-btn" id="hud-pause-btn" aria-label="暂停游戏">⏸<span class="desktop-only"> 暂停 [ESC]</span></button>
      </div>

      <div class="boss-taunt-anchor" id="hud-boss-taunt"></div>

      <div class="hud-banner" id="hud-banner"></div>

      <div class="hud-bottom-left">
        <div class="hud-bar-row">
          <div class="hud-weapon-meta standby" id="hud-wpn-meta">
            <span id="hud-wpn-label">⬦ 武装待机 — 拾取充能块</span>
            <span class="mono" id="hud-wpn-txt">STANDBY</span>
          </div>
          <div class="hud-bar-track"><div class="hud-bar-fill hud-weapon-fill" id="hud-wpn-fill" style="width:0%;"></div></div>
        </div>
        <div class="hud-controls-row">
          <div id="hud-skill-wrap"></div>
          <span class="mono" style="font-size:0.72rem;color:#94a3b8;">R 回正</span>
        </div>
        <div class="hud-key-hints">WASD 驾驶 · Space 跳漂 · Shift 氮气 · ✚ 绿球回血 · ⚠️ 躲红雷</div>
      </div>

      <div class="hud-hp-dock-wrap">
        <div class="hud-entry-hp-pill" id="hud-entry-hp-pill"></div>
        <div class="hud-dmg-feed" id="hud-dmg-feed"></div>
        <div class="hud-hp-dock" id="hud-hp-dock">
          <div class="hud-hp-head">
            <div class="hud-hp-title-group">
              <span class="hud-hp-label" id="hud-hp-label">HULL 车体耐久</span>
              <span class="hud-revive-pill hidden" id="hud-revive-pill">🔋 复活 ×1</span>
              <span class="hud-shield-pill hidden" id="hud-shield-pill">🛡️ +0</span>
            </div>
            <div class="hud-hp-num-group">
              <span class="hud-hp-hit-pop" id="hud-hp-hit-pop"></span>
              <span class="hud-hp-cur mono" id="hud-hp-cur">100</span>
              <span class="hud-hp-max mono" id="hud-hp-max">/100</span>
              <span class="hud-hp-pct mono" id="hud-hp-pct">100%</span>
            </div>
          </div>
          <div class="hud-hp-track">
            <div class="hud-hp-trail" id="hud-hp-trail" style="width:100%;"></div>
            <div class="hud-hp-fill" id="hud-hp-fill" style="width:100%;"></div>
            <div class="hud-shield-fill" id="hud-shield-fill" style="width:0%;"></div>
            <div class="hud-hp-ticks" id="hud-hp-ticks"></div>
          </div>
        </div>
      </div>

      <div class="hud-speed-arcade">
        <span class="hud-speed-num" id="hud-kmh">0</span>
        <span class="hud-speed-unit">KM/H</span>
      </div>
    `;
    hudEl.querySelector('#hud-mute-btn')?.addEventListener('click', onToggleMute);
    hudEl.querySelector('#hud-pause-btn')?.addEventListener('click', onPause);
  }

  const q = (id: string) => hudEl.querySelector(id) as HTMLElement | null;
  const creditsEl = q('#hud-credits');
  if (creditsEl) creditsEl.textContent = `${engine.run.credits + engine.bountyCredits}`;
  const coinPop = q('#hud-coin-pop');
  if (coinPop) {
    coinPop.textContent = engine.coinPopTimer > 0 ? `+${engine.lastCoinGain}` : '';
  }
  const rankNum = q('#hud-rank-num');
  if (rankNum) {
    rankNum.textContent = `#${p.rank}`;
    rankNum.style.color = p.rank <= engine.node.qualifyRank ? '#00f5ff' : '#ff3b5c';
  }
  const rankTot = q('#hud-rank-tot');
  if (rankTot) rankTot.textContent = `/${engine.cars.length}`;
  const lapEl = q('#hud-lap');
  if (lapEl) lapEl.textContent = `${Math.min(p.lap, engine.node.laps)}/${engine.node.laps}`;
  const rivEl = q('#hud-rivals');
  if (rivEl) rivEl.textContent = `${aliveRivals}`;
  const kosEl = q('#hud-kos');
  if (kosEl) kosEl.textContent = `${engine.raceKOs}`;
  const timeEl = q('#hud-time');
  if (timeEl) timeEl.textContent = timerStr;
  const progEl = q('#hud-prog-fill');
  if (progEl) progEl.style.width = `${racePct}%`;

  const mutEl = q('#hud-mutators');
  if (mutEl && mutEl.dataset.set !== mutPills) {
    mutEl.dataset.set = mutPills;
    mutEl.innerHTML = mutPills;
  }
  const bossWrap = q('#hud-boss-wrap');
  if (bossWrap && bossWrap.dataset.last !== bossBar) {
    bossWrap.dataset.last = bossBar;
    bossWrap.innerHTML = bossBar;
  }
  const bossTauntEl = q('#hud-boss-taunt');
  if (bossTauntEl) {
    if (engine.bossCar && engine.bossCar.alive && engine.bossTauntTimer > 0 && engine.bossTauntText) {
      const bCol = engine.bossCar.color;
      const tauntKey = `${engine.bossTauntSpeaker}:${engine.bossTauntText}`;
      if (bossTauntEl.dataset.key !== tauntKey) {
        bossTauntEl.dataset.key = tauntKey;
        bossTauntEl.innerHTML = `
          <div class="boss-taunt-bar" style="border-left-color:${bCol};">
            <div class="boss-taunt-speaker" style="color:${bCol};">📡 ${engine.bossTauntSpeaker}</div>
            <div class="boss-taunt-line">「${engine.bossTauntText}」</div>
          </div>
        `;
      }
      bossTauntEl.style.opacity = `${Math.min(1, engine.bossTauntTimer / 0.45).toFixed(2)}`;
    } else if (bossTauntEl.dataset.key) {
      bossTauntEl.dataset.key = '';
      bossTauntEl.innerHTML = '';
      bossTauntEl.style.opacity = '0';
    }
  }
  const muteBtn = q('#hud-mute-btn');
  if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';

  const banner = q('#hud-banner');
  if (banner) {
    if (engine.bannerTimer > 0 && engine.bannerText) {
      banner.textContent = engine.bannerText;
      banner.style.color = engine.bannerColor;
      banner.style.opacity = `${Math.min(1, engine.bannerTimer * 2)}`;
    } else {
      banner.textContent = '';
    }
  }

  // Primary Bottom-Center Hull & Damage Feedback Dock
  const hpCur = Math.max(0, Math.round(p.hp));
  const trailPct = Math.max(hpPct, Math.min(100, (engine.playerTrailHp / Math.max(1, p.maxHp)) * 100));
  const shieldPct = Math.max(0, Math.min(100, (p.shield / Math.max(1, p.maxHp)) * 100));
  const hpCritical = p.alive && hpPct < 35;
  const hpMid = !hpCritical && hpPct < 60;
  const hpColor = hpCritical ? '#ff3b5c' : hpMid ? '#ffaa00' : '#39ff9e';

  const hpDock = q('#hud-hp-dock');
  if (hpDock) {
    hpDock.classList.toggle('hit', engine.playerHitShakeTimer > 0);
    hpDock.classList.toggle('critical', hpCritical);
    hpDock.classList.toggle('shielded', p.shield > 0);
    hpDock.classList.toggle('healed', engine.playerHealFlash > 0.15);
  }

  const hpLabel = q('#hud-hp-label');
  if (hpLabel) {
    hpLabel.textContent = hpCritical ? '⚠️ 耐久危急 HULL CRITICAL' : 'HULL 车体耐久';
    hpLabel.style.color = hpCritical ? '#ff4d6d' : '#cbd5e1';
  }

  const revivePill = q('#hud-revive-pill');
  if (revivePill) {
    if (engine.run.revives > 0) {
      revivePill.classList.remove('hidden');
      revivePill.textContent = `🔋 复活 ×${engine.run.revives}`;
    } else {
      revivePill.classList.add('hidden');
    }
  }

  const shieldPill = q('#hud-shield-pill');
  if (shieldPill) {
    if (p.shield > 0) {
      shieldPill.classList.remove('hidden');
      shieldPill.textContent = `🛡️ 护盾 +${Math.round(p.shield)}`;
    } else {
      shieldPill.classList.add('hidden');
    }
  }

  const hpHitPop = q('#hud-hp-hit-pop');
  if (hpHitPop) {
    if (engine.playerLastHitTimer > 0 && engine.playerLastHitAmount > 0) {
      hpHitPop.textContent = `-${engine.playerLastHitAmount}`;
      hpHitPop.style.opacity = `${Math.min(1, engine.playerLastHitTimer * 1.4)}`;
    } else {
      hpHitPop.textContent = '';
      hpHitPop.style.opacity = '0';
    }
  }

  const hpCurEl = q('#hud-hp-cur');
  if (hpCurEl) {
    hpCurEl.textContent = `${hpCur}`;
    hpCurEl.style.color = hpColor;
  }
  const hpMaxEl = q('#hud-hp-max');
  if (hpMaxEl) hpMaxEl.textContent = `/${p.maxHp}`;
  const hpPctEl = q('#hud-hp-pct');
  if (hpPctEl) {
    hpPctEl.textContent = `${Math.round(hpPct)}%`;
    hpPctEl.style.color = hpColor;
  }

  const hpTrail = q('#hud-hp-trail');
  if (hpTrail) hpTrail.style.width = `${trailPct}%`;

  const hpFill = q('#hud-hp-fill');
  if (hpFill) {
    hpFill.style.width = `${hpPct}%`;
    hpFill.className = `hud-hp-fill${hpCritical ? ' critical' : hpMid ? ' mid' : ''}`;
  }

  const shieldFill = q('#hud-shield-fill');
  if (shieldFill) shieldFill.style.width = `${shieldPct}%`;

  const hpTicks = q('#hud-hp-ticks');
  if (hpTicks) {
    const segPct = Math.max(4, (25 / Math.max(25, p.maxHp)) * 100);
    const segStr = `${segPct.toFixed(3)}% 100%`;
    if (hpTicks.dataset.seg !== segStr) {
      hpTicks.dataset.seg = segStr;
      hpTicks.style.backgroundSize = segStr;
    }
  }

  // Entry HP inheritance notice during countdown + opening 2.8s
  const entryPill = q('#hud-entry-hp-pill');
  if (entryPill) {
    const showEntry = engine.countdown > 0 || engine.raceTime < 2.8;
    if (showEntry && engine.damageFeed.length === 0) {
      const startPct = Math.round((engine.startHp / Math.max(1, p.maxHp)) * 100);
      const cls =
        startPct < 35
          ? 'critical'
          : startPct < 65
            ? 'warn'
            : 'info';
      const msg =
        engine.startHp < p.maxHp
          ? `${startPct < 35 ? '🚨 残血入场' : '⚠️ 承接上关耐久'}：${engine.startHp}/${p.maxHp} (${startPct}%)`
          : engine.node.layer === 0
            ? `🛡️ 总耐久 ${p.maxHp} HP（每格 25 · 跨关继承）`
            : `✓ 满耐久入场 ${p.maxHp}/${p.maxHp}（跨关继承）`;
      entryPill.className = `hud-entry-hp-pill ${cls}`;
      entryPill.textContent = msg;
      entryPill.style.opacity = engine.raceTime > 2.0 ? `${Math.max(0, (2.8 - engine.raceTime) / 0.8)}` : '1';
    } else {
      entryPill.style.opacity = '0';
      entryPill.textContent = '';
    }
  }

  // Live compact damage / shield / heal feed chips right above the HP dock
  const dmgFeedEl = q('#hud-dmg-feed');
  if (dmgFeedEl) {
    const feedKey = engine.damageFeed
      .map((e) => `${e.id}:${e.amount}:${Math.round(e.life * 8)}`)
      .join('|');
    if (dmgFeedEl.dataset.key !== feedKey) {
      dmgFeedEl.dataset.key = feedKey;
      dmgFeedEl.innerHTML = engine.damageFeed
        .map((e) => {
          const alpha = Math.max(0, Math.min(1, (e.life / e.maxLife) * 1.6));
          const sign = e.kind === 'heal' ? '+' : '-';
          return `<span class="hud-dmg-chip ${e.kind}" style="opacity:${alpha.toFixed(2)};">${e.icon} <strong>${sign}${e.amount}</strong> ${e.label}</span>`;
        })
        .join('');
    }
  }

  // Live Weapon Charge Prism Bar
  const wpnMeta = q('#hud-wpn-meta');
  const wpnLabel = q('#hud-wpn-label');
  const wpnTxt = q('#hud-wpn-txt');
  const wpnFill = q('#hud-wpn-fill');
  if (wpnMeta && wpnLabel && wpnTxt && wpnFill) {
    if (engine.countdown <= 0 && engine.raceTime < 4.0) {
      const rem = Math.max(0, 4.0 - engine.raceTime);
      wpnMeta.className = 'hud-weapon-meta standby';
      wpnLabel.textContent = '🛡️ 发车停火保护';
      wpnTxt.textContent = `${rem.toFixed(1)}s`;
      wpnFill.className = 'hud-bar-fill hud-weapon-fill ceasefire';
      wpnFill.style.width = `${(rem / 4.0) * 100}%`;
    } else if (p.weaponActiveTimer > 0) {
      const wPct = Math.max(0, Math.min(100, (p.weaponActiveTimer / Math.max(1, p.weaponMaxActive)) * 100));
      wpnMeta.className = 'hud-weapon-meta armed';
      wpnLabel.textContent = '⚡ 武装激活 ARMED';
      wpnTxt.textContent = `${p.weaponActiveTimer.toFixed(1)}s`;
      wpnFill.className = 'hud-bar-fill hud-weapon-fill';
      wpnFill.style.width = `${wPct}%`;
    } else {
      wpnMeta.className = 'hud-weapon-meta standby';
      wpnLabel.textContent = '⬦ 武装待机 — 拾取赛道菱形充能块';
      wpnTxt.textContent = 'STANDBY';
      wpnFill.className = 'hud-bar-fill hud-weapon-fill';
      wpnFill.style.width = '0%';
    }
  }

  const nitroTxt = q('#hud-nitro-txt');
  if (nitroTxt) nitroTxt.textContent = `${Math.round(nitroPct)}%`;
  const nitroFill = q('#hud-nitro-fill');
  if (nitroFill) nitroFill.style.width = `${nitroPct}%`;
  const kmhEl = q('#hud-kmh');
  if (kmhEl) kmhEl.textContent = `${kmh}`;
  const skillWrap = q('#hud-skill-wrap');
  if (skillWrap) skillWrap.innerHTML = skillHtml;
}

function bindTopBarActions(
  container: HTMLElement,
  callbacks: { onOpenBuild: () => void; onToggleMute: () => void; onAbandon: () => void },
) {
  container.querySelector('[data-action="open-build"]')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onOpenBuild();
  });
  container.querySelector('[data-action="toggle-mute"]')?.addEventListener('click', () => {
    callbacks.onToggleMute();
  });
  container.querySelector('[data-action="abandon-run"]')?.addEventListener('click', () => {
    sound.playUiClick();
    callbacks.onAbandon();
  });
}

export function pickRandomEvent(seed: number): CyberEventDef {
  return CYBER_EVENTS[Math.abs(seed) % CYBER_EVENTS.length];
}
