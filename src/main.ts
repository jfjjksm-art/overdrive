import './styles.css';
import { computePlayerStats, getPartDef } from './data/content';
import { sound } from './game/audio';
import { gamepad } from './game/gamepad';
import { InputState, RaceEngine } from './game/raceEngine';
import { RaceRenderer } from './game/renderer';
import {
  checkMetaUnlocks,
  createNewRun,
  loadMetaSave,
  saveMetaSave,
} from './game/tour';
import {
  ChipDef,
  CyberEventDef,
  MetaSave,
  PartDef,
  PartSlot,
  RaceResult,
  RunState,
  TourNode,
} from './types';
import {
  ShopStock,
  createShopStock,
  pickRandomEvent,
  renderBuildModal,
  renderCodexModal,
  renderEndScreen,
  renderEventScreen,
  renderMapScreen,
  renderPitScreen,
  renderRaceDebrief,
  renderShopScreen,
  renderTitleScreen,
  updateRaceHud,
} from './ui/screens';

type AppScreen = 'title' | 'map' | 'race' | 'debrief' | 'shop' | 'pit' | 'event' | 'end';

class OverdriveApp {
  private canvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;
  private hudLayer: HTMLElement;
  private uiLayer: HTMLElement;
  private gamepadToast: HTMLElement;
  private gamepadToastTimer: number | null = null;
  private renderer: RaceRenderer;

  private meta: MetaSave;
  private selectedChassisId = 'phantom_blade';
  private selectedHeat = 0;

  private screen: AppScreen = 'title';
  private run: RunState | null = null;
  private activeNode: TourNode | null = null;
  private engine: RaceEngine | null = null;
  private shopStock: ShopStock | null = null;
  private activeEvent: CyberEventDef | null = null;
  private eventOutcome: string | null = null;
  private debriefPartHandled = false;
  private pauseModal: HTMLElement | null = null;

  private input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
    skill: false,
    reset: false,
  };

  private lastFrameTime = performance.now();
  private attractTime = 0;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
    this.hudLayer = document.getElementById('hud-layer') as HTMLElement;
    this.uiLayer = document.getElementById('ui-layer') as HTMLElement;
    this.gamepadToast = document.createElement('div');
    this.gamepadToast.className = 'gamepad-toast hidden';
    document.body.appendChild(this.gamepadToast);
    this.renderer = new RaceRenderer(this.canvas, this.overlayCanvas);

    this.meta = loadMetaSave();
    sound.setMuted(this.meta.muted);

    gamepad.onConnectionChange((connected, prompts) => {
      this.showGamepadToast(
        connected
          ? `🎮 ${prompts.familyLabel}已连接 · ${prompts.gas} 油门 / ${prompts.drift} 跳漂 / ${prompts.nitro} 氮气`
          : '🎮 手柄已断开 · 已切换回键盘鼠标操控',
        connected,
      );
      if (this.screen !== 'race') {
        this.rerenderCurrentUi();
      }
    });

    this.bindGlobalEvents();
    this.showTitle();
    requestAnimationFrame((t) => this.loop(t));
  }

  private showGamepadToast(message: string, connected: boolean) {
    this.gamepadToast.textContent = message;
    this.gamepadToast.className = `gamepad-toast ${connected ? 'connected' : 'disconnected'}`;
    if (this.gamepadToastTimer !== null) {
      window.clearTimeout(this.gamepadToastTimer);
    }
    this.gamepadToastTimer = window.setTimeout(() => {
      this.gamepadToast.classList.add('hidden');
      this.gamepadToastTimer = null;
    }, 3400);
  }

  private bindGlobalEvents() {
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('pointerdown', () => {
      gamepad.notifyKeyboardOrMouseActivity();
      sound.unlock();
    });

    window.addEventListener('keydown', (e) => {
      gamepad.notifyKeyboardOrMouseActivity();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (this.screen === 'race') e.preventDefault();
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.up = true;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.down = true;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = true;
      if (e.code === 'Space') this.input.drift = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.nitro = true;
      if (e.code === 'KeyE') this.input.skill = true;
      if (e.code === 'KeyR') this.input.reset = true;

      if (e.code === 'Escape') {
        if (this.screen === 'race' && this.engine && !this.engine.finished) {
          this.togglePause();
        } else if (this.pauseModal) {
          this.pauseModal.remove();
          this.pauseModal = null;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.input.up = false;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.input.down = false;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.input.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.input.right = false;
      if (e.code === 'Space') this.input.drift = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.input.nitro = false;
      if (e.code === 'KeyE') this.input.skill = false;
      if (e.code === 'KeyR') this.input.reset = false;
    });

    window.addEventListener('blur', () => {
      this.resetInput();
    });
  }

  private resetInput() {
    this.input.up = false;
    this.input.down = false;
    this.input.left = false;
    this.input.right = false;
    this.input.drift = false;
    this.input.nitro = false;
    this.input.skill = false;
    this.input.reset = false;
  }

  private toggleMute() {
    this.meta.muted = !this.meta.muted;
    sound.setMuted(this.meta.muted);
    saveMetaSave(this.meta);
    this.rerenderCurrentUi();
  }

  private recordChipsInCodex(chipIds: string[]) {
    let changed = false;
    for (const id of chipIds) {
      if (!this.meta.discoveredChips.includes(id)) {
        this.meta.discoveredChips.push(id);
        changed = true;
      }
    }
    if (changed) saveMetaSave(this.meta);
  }

  private showTitle() {
    this.screen = 'title';
    this.engine = null;
    sound.stopRaceAudio();
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    renderTitleScreen(
      this.uiLayer,
      this.meta,
      this.selectedChassisId,
      this.selectedHeat,
      {
        onSelectChassis: (id) => {
          this.selectedChassisId = id;
          this.showTitle();
        },
        onSelectHeat: (h) => {
          this.selectedHeat = h;
          this.showTitle();
        },
        onStartRun: () => this.startNewRun(),
        onToggleMute: () => this.toggleMute(),
        onOpenCodex: () => renderCodexModal(this.uiLayer, this.meta),
      },
    );
  }

  private startNewRun() {
    this.run = createNewRun(this.selectedChassisId, this.selectedHeat);
    this.recordChipsInCodex(this.run.chips);
    this.showMap();
  }

  private showMap() {
    if (!this.run) return;
    this.screen = 'map';
    this.engine = null;
    sound.stopRaceAudio();
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    renderMapScreen(this.uiLayer, this.run, this.meta.muted, {
      onSelectNode: (node) => this.enterNode(node),
      onOpenBuild: () => this.openBuildInspector(),
      onToggleMute: () => this.toggleMute(),
      onAbandon: () => this.finishRun(false),
    });
  }

  private enterNode(node: TourNode) {
    if (!this.run) return;
    this.activeNode = node;
    node.visited = true;
    this.run.map.currentNodeId = node.id;

    if (node.type === 'race' || node.type === 'elite' || node.type === 'boss') {
      this.startRace(node);
    } else if (node.type === 'shop') {
      this.shopStock = createShopStock(this.run);
      this.showShop();
    } else if (node.type === 'pit') {
      this.showPit();
    } else if (node.type === 'event') {
      this.activeEvent = pickRandomEvent(node.seed);
      this.eventOutcome = null;
      this.showEvent();
    }
  }

  private completeActiveNode() {
    if (!this.run || !this.activeNode) return;
    if (!this.activeNode.completed) {
      this.activeNode.completed = true;
      this.run.completedNodes++;
    }
    this.syncMaxHp();
  }

  private syncMaxHp() {
    if (!this.run) return;
    const stats = computePlayerStats(this.run);
    const diff = stats.maxHp - this.run.maxHp;
    this.run.maxHp = stats.maxHp;
    if (diff > 0) this.run.hp = Math.min(this.run.maxHp, this.run.hp + diff);
    else this.run.hp = Math.min(this.run.maxHp, this.run.hp);
  }

  private startRace(node: TourNode) {
    if (!this.run) return;
    this.screen = 'race';
    this.resetInput();
    this.engine = new RaceEngine(this.run, node);
    this.uiLayer.innerHTML = '';
    this.uiLayer.classList.add('hidden');
    delete this.hudLayer.dataset.raceInit;
    this.hudLayer.classList.remove('hidden');
    sound.unlock();
  }

  private togglePause() {
    if (!this.engine || !this.run) return;
    if (this.engine.paused) {
      this.engine.paused = false;
      this.pauseModal?.remove();
      this.pauseModal = null;
      this.uiLayer.classList.add('hidden');
    } else {
      this.engine.paused = true;
      this.resetInput();
      this.uiLayer.classList.remove('hidden');
      this.uiLayer.innerHTML = '';
      this.pauseModal = renderBuildModal(
        this.uiLayer,
        this.run,
        '竞速已暂停 // PAUSED',
        () => {
          if (this.engine) this.engine.paused = false;
          this.pauseModal = null;
          this.uiLayer.classList.add('hidden');
        },
        `
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button class="btn btn-danger btn-sm" id="btn-pause-quit">放弃本局返回车库</button>
            <button class="btn btn-primary btn-sm" id="btn-pause-resume">继续竞速</button>
          </div>
        `,
      );
      this.pauseModal.querySelector('#btn-pause-resume')?.addEventListener('click', () => {
        this.togglePause();
      });
      this.pauseModal.querySelector('#btn-pause-quit')?.addEventListener('click', () => {
        this.pauseModal?.remove();
        this.pauseModal = null;
        this.finishRun(false);
      });
    }
  }

  private showDebrief() {
    if (!this.run || !this.engine || !this.engine.result || !this.activeNode) return;
    const res = this.engine.result;

    // Wrecked or failed Boss -> immediate end of run
    if (!res.victory) {
      this.finishRun(false, res, this.activeNode);
      return;
    }

    // Won Final Boss -> Grand Prix Victory!
    if (this.activeNode.type === 'boss') {
      this.completeActiveNode();
      this.finishRun(true, res, this.activeNode);
      return;
    }

    this.completeActiveNode();
    this.screen = 'debrief';
    this.debriefPartHandled = false;
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');
    this.renderDebriefView();
  }

  private renderDebriefView() {
    if (!this.run || !this.engine?.result || !this.activeNode) return;
    renderRaceDebrief(
      this.uiLayer,
      this.run,
      this.engine.result,
      this.activeNode,
      this.debriefPartHandled,
      {
        onEquipPart: (part: PartDef) => {
          if (!this.run) return;
          this.run.parts[part.slot] = { defId: part.id, level: 1 };
          this.syncMaxHp();
          this.debriefPartHandled = true;
          this.renderDebriefView();
        },
        onSellPart: (part: PartDef) => {
          if (!this.run) return;
          this.run.credits += Math.round(part.price * 0.5);
          this.debriefPartHandled = true;
          this.renderDebriefView();
        },
        onPickChip: (chip: ChipDef | null) => {
          if (!this.run) return;
          if (chip) {
            if (!this.run.chips.includes(chip.id)) this.run.chips.push(chip.id);
            this.recordChipsInCodex([chip.id]);
          } else {
            this.run.credits += 35;
          }
          this.syncMaxHp();
          this.showMap();
        },
        onPickRevive: () => {
          if (!this.run || this.run.revives >= 2) return;
          this.run.revives = Math.min(2, this.run.revives + 1);
          this.syncMaxHp();
          this.showMap();
        },
      },
    );
  }

  private showShop() {
    if (!this.run || !this.shopStock) return;
    this.screen = 'shop';
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    renderShopScreen(this.uiLayer, this.run, this.shopStock, this.meta.muted, {
      onBuyPart: (idx) => {
        if (!this.run || !this.shopStock) return;
        const p = this.shopStock.parts[idx];
        if (!p) return;
        const curDef = getPartDef(this.run.parts[p.slot].defId);
        const netCost = Math.max(15, p.price - Math.round(curDef.price * 0.45));
        if (this.run.credits < netCost) return;
        this.run.credits -= netCost;
        this.run.parts[p.slot] = { defId: p.id, level: 1 };
        this.shopStock.parts[idx] = null;
        this.syncMaxHp();
        this.showShop();
      },
      onBuyChip: (idx) => {
        if (!this.run || !this.shopStock) return;
        const c = this.shopStock.chips[idx];
        if (!c || this.run.credits < c.price) return;
        this.run.credits -= c.price;
        if (!this.run.chips.includes(c.id)) this.run.chips.push(c.id);
        this.recordChipsInCodex([c.id]);
        this.shopStock.chips[idx] = null;
        this.syncMaxHp();
        this.showShop();
      },
      onReroll: () => {
        if (!this.run || !this.shopStock) return;
        if (this.run.credits < this.shopStock.rerollCost) return;
        this.run.credits -= this.shopStock.rerollCost;
        const nextCost = this.shopStock.rerollCost + 15;
        this.shopStock = createShopStock(this.run);
        this.shopStock.rerollCost = nextCost;
        this.showShop();
      },
      onLeave: () => {
        this.completeActiveNode();
        this.showMap();
      },
      onOpenBuild: () => this.openBuildInspector(),
      onToggleMute: () => this.toggleMute(),
      onAbandon: () => this.finishRun(false),
    });
  }

  private showPit() {
    if (!this.run) return;
    this.screen = 'pit';
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    renderPitScreen(this.uiLayer, this.run, this.meta.muted, {
      onRepair: () => {
        if (!this.run) return;
        const heal = Math.round(this.run.maxHp * 0.45);
        this.run.hp = Math.min(this.run.maxHp, this.run.hp + heal);
        this.completeActiveNode();
        this.showMap();
      },
      onUpgradePart: (slot: PartSlot) => {
        if (!this.run) return;
        if (this.run.parts[slot].level < 4) {
          this.run.parts[slot].level++;
          this.syncMaxHp();
        }
        this.completeActiveNode();
        this.showMap();
      },
      onOpenBuild: () => this.openBuildInspector(),
      onToggleMute: () => this.toggleMute(),
      onAbandon: () => this.finishRun(false),
    });
  }

  private showEvent() {
    if (!this.run || !this.activeEvent) return;
    this.screen = 'event';
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    renderEventScreen(
      this.uiLayer,
      this.run,
      this.activeEvent,
      this.eventOutcome,
      this.meta.muted,
      {
        onChoose: (idx) => {
          if (!this.run || !this.activeEvent) return;
          const choice = this.activeEvent.choices[idx];
          this.eventOutcome = choice.apply(this.run);
          this.recordChipsInCodex(this.run.chips);
          this.syncMaxHp();
          this.showEvent();
        },
        onContinue: () => {
          this.completeActiveNode();
          this.showMap();
        },
        onOpenBuild: () => this.openBuildInspector(),
        onToggleMute: () => this.toggleMute(),
        onAbandon: () => this.finishRun(false),
      },
    );
  }

  private openBuildInspector() {
    if (!this.run) return;
    this.pauseModal = renderBuildModal(
      this.uiLayer,
      this.run,
      '当前赛车构筑 // ACTIVE BUILD',
      () => {
        this.pauseModal = null;
      },
    );
  }

  private finishRun(won: boolean, lastRaceResult?: RaceResult, lastNode?: TourNode) {
    if (!this.run) {
      this.showTitle();
      return;
    }
    this.screen = 'end';
    sound.stopRaceAudio();
    this.hudLayer.classList.add('hidden');
    this.uiLayer.classList.remove('hidden');

    // Update persistent meta save
    this.meta.totalRuns++;
    this.meta.totalKOs += this.run.totalKOs;
    let heatUnlocked: number | null = null;
    if (won) {
      this.meta.totalWins++;
      if (this.meta.bestTimeSec === null || this.run.totalTime < this.meta.bestTimeSec) {
        this.meta.bestTimeSec = this.run.totalTime;
      }
      if (this.run.heat === this.meta.maxHeatUnlocked && this.meta.maxHeatUnlocked < 5) {
        this.meta.maxHeatUnlocked++;
        heatUnlocked = this.meta.maxHeatUnlocked;
      }
    }
    this.recordChipsInCodex(this.run.chips);
    const newlyUnlocked = checkMetaUnlocks(this.meta);
    saveMetaSave(this.meta);

    renderEndScreen(
      this.uiLayer,
      this.run,
      won,
      newlyUnlocked,
      heatUnlocked,
      {
        onPlayAgain: () => this.startNewRun(),
        onBackGarage: () => this.showTitle(),
      },
      lastRaceResult && lastNode ? { result: lastRaceResult, node: lastNode } : undefined,
    );
  }

  private rerenderCurrentUi() {
    if (this.screen === 'title') this.showTitle();
    else if (this.screen === 'map') this.showMap();
    else if (this.screen === 'shop') this.showShop();
    else if (this.screen === 'pit') this.showPit();
    else if (this.screen === 'event') this.showEvent();
  }

  private loop(now: number) {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.screen === 'race' && this.engine) {
      if (this.engine.paused) {
        gamepad.pollMenu(dt, this.uiLayer, {
          isPausedRace: true,
          onTogglePause: () => this.togglePause(),
        });
      } else {
        const gp = gamepad.pollRace();
        if (gp.pauseJustPressed && !this.engine.finished) {
          this.togglePause();
        }
        const mergedInput: InputState = gp.connected
          ? {
              up: this.input.up,
              down: this.input.down,
              left: this.input.left,
              right: this.input.right,
              steerAxis: gp.steerAxis,
              throttleAxis: gp.throttleAxis,
              drift: this.input.drift || gp.drift,
              nitro: this.input.nitro || gp.nitro,
              skill: this.input.skill || gp.skill,
              reset: this.input.reset || gp.reset,
            }
          : this.input;
        this.engine.update(dt, mergedInput);
      }
      this.renderer.renderRace(this.engine, dt);
      updateRaceHud(
        this.hudLayer,
        this.engine,
        this.meta.muted,
        () => this.toggleMute(),
        () => this.togglePause(),
      );
      if (this.engine.finished && this.engine.finishDelay <= 0) {
        this.showDebrief();
      }
    } else {
      gamepad.pollMenu(dt, this.uiLayer);
      this.attractTime += dt;
      this.renderer.renderBackgroundAttract(this.attractTime);
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

new OverdriveApp();
