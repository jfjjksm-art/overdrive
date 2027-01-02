import { getChassisDef } from '../data/content';
import { sound } from '../game/audio';
import { InputState, RaceEngine } from '../game/raceEngine';

const PREFS_KEY = 'overdrive_mobile_prefs_v1';

export interface MobilePrefs {
  autoAccel: boolean;
  haptics: boolean;
  forceTouchUi: boolean;
}

export function detectTouchCapability(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || hasTouch;
}

export function isCompactViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= 920 || window.innerHeight <= 540;
}

export function loadMobilePrefs(): MobilePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MobilePrefs>;
      return {
        autoAccel: typeof parsed.autoAccel === 'boolean' ? parsed.autoAccel : true,
        haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : true,
        forceTouchUi: typeof parsed.forceTouchUi === 'boolean' ? parsed.forceTouchUi : false,
      };
    }
  } catch {
    // Ignore storage failures
  }
  return { autoAccel: true, haptics: true, forceTouchUi: false };
}

export function saveMobilePrefs(prefs: MobilePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage failures
  }
}

export class TouchControls {
  private container: HTMLElement;
  private prefs: MobilePrefs;
  private touchDetected: boolean;
  private active = false;
  private visible = false;

  // Multi-touch state tracked per pointerId so thumb-sliding never drops inputs
  private steerPointers = new Map<number, 'left' | 'right'>();
  private actionPointers = new Map<number, 'drift' | 'nitro' | 'skill' | 'brake' | 'gas' | 'reset'>();

  // Cached DOM nodes
  private steerZone: HTMLElement | null = null;
  private leftPad: HTMLElement | null = null;
  private rightPad: HTMLElement | null = null;
  private driftBtn: HTMLElement | null = null;
  private driftSub: HTMLElement | null = null;
  private nitroBtn: HTMLElement | null = null;
  private nitroFill: HTMLElement | null = null;
  private nitroPctEl: HTMLElement | null = null;
  private skillBtn: HTMLElement | null = null;
  private skillNameEl: HTMLElement | null = null;
  private skillCdEl: HTMLElement | null = null;
  private brakeBtn: HTMLElement | null = null;
  private gasBtn: HTMLElement | null = null;
  private resetBtn: HTMLElement | null = null;
  private autoAccelPill: HTMLButtonElement | null = null;

  private lastDriftTier = 0;

  public touchInput: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
    skill: false,
    reset: false,
  };

  constructor(container: HTMLElement, prefs: MobilePrefs) {
    this.container = container;
    this.prefs = prefs;
    this.touchDetected = detectTouchCapability();
    this.syncBodyClasses();
    this.mountDom();
    this.bindEvents();
  }

  public getPrefs(): MobilePrefs {
    return this.prefs;
  }

  public isTouchMode(): boolean {
    return this.touchDetected || this.prefs.forceTouchUi;
  }

  public notifyTouchSeen() {
    if (!this.touchDetected) {
      this.touchDetected = true;
      this.syncBodyClasses();
      this.updateVisibility();
    }
  }

  public setPrefs(partial: Partial<MobilePrefs>) {
    this.prefs = { ...this.prefs, ...partial };
    saveMobilePrefs(this.prefs);
    this.syncAutoAccelUi();
    this.syncBodyClasses();
    this.updateVisibility();
  }

  public syncBodyClasses() {
    const touchOn = this.isTouchMode();
    const compact = isCompactViewport();
    const portrait = window.innerHeight > window.innerWidth;
    document.body.classList.toggle('is-touch', touchOn);
    document.body.classList.toggle('is-mobile-layout', touchOn || compact);
    document.body.classList.toggle('is-portrait', portrait);
    document.body.classList.toggle('is-landscape', !portrait);
  }

  public setRaceActive(active: boolean) {
    this.active = active;
    if (!active) {
      this.reset();
    }
    this.updateVisibility();
  }

  public updateVisibility() {
    const shouldShow = this.active && (this.isTouchMode() || isCompactViewport());
    this.visible = shouldShow;
    this.container.classList.toggle('hidden', !shouldShow);
    this.syncAutoAccelUi();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public reset() {
    this.steerPointers.clear();
    this.actionPointers.clear();
    this.lastDriftTier = 0;
    this.recomputeInput();
  }

  public getEffectiveInput(keyboard: InputState): InputState {
    const autoGas =
      this.visible &&
      this.prefs.autoAccel &&
      !this.touchInput.down &&
      !keyboard.down;
    return {
      up: keyboard.up || this.touchInput.up || autoGas,
      down: keyboard.down || this.touchInput.down,
      left: keyboard.left || this.touchInput.left,
      right: keyboard.right || this.touchInput.right,
      drift: keyboard.drift || this.touchInput.drift,
      nitro: keyboard.nitro || this.touchInput.nitro,
      skill: keyboard.skill || this.touchInput.skill,
      reset: keyboard.reset || this.touchInput.reset,
    };
  }

  public syncRaceState(engine: RaceEngine) {
    if (!this.visible) return;
    const p = engine.player;
    const chassis = getChassisDef(engine.run.chassisId);

    // 1. Drift / Hop / Air-Trick dynamic button state
    if (this.driftBtn && this.driftSub) {
      const tier = p.isDrifting ? p.driftTier : 0;
      if (tier > this.lastDriftTier && tier > 0) {
        this.vibrate(tier >= 3 ? 22 : 12);
      }
      this.lastDriftTier = tier;

      this.driftBtn.dataset.tier = `${tier}`;
      const canTrick = p.airborne && p.z - p.groundZ > 24 && !p.trickDone;
      this.driftBtn.classList.toggle('trick-ready', canTrick);
      if (canTrick) {
        this.driftSub.textContent = '点按特技!';
      } else if (tier === 3) {
        this.driftSub.textContent = 'ULTRA 松手!';
      } else if (tier === 2) {
        this.driftSub.textContent = 'SUPER 蓄力';
      } else if (tier === 1) {
        this.driftSub.textContent = 'MINI 就绪';
      } else {
        this.driftSub.textContent = '起跳 / 漂移';
      }
    }

    // 2. Nitro gauge fill & ready pulse
    if (this.nitroBtn && this.nitroFill && this.nitroPctEl) {
      const pct = Math.max(0, Math.min(100, (p.nitro / Math.max(1, p.nitroCap)) * 100));
      this.nitroFill.style.height = `${pct.toFixed(0)}%`;
      this.nitroPctEl.textContent = `${Math.round(pct)}%`;
      this.nitroBtn.classList.toggle('ready', pct >= 25 || p.overclockTimer > 0);
      this.nitroBtn.classList.toggle('boosting', p.isNitro);
    }

    // 3. Chassis active skill readiness & cooldown
    if (this.skillBtn && this.skillNameEl && this.skillCdEl) {
      const ready = p.skillCooldown <= 0;
      this.skillBtn.classList.toggle('ready', ready);
      this.skillBtn.classList.toggle('cooling', !ready);
      const shortName = chassis.skillName.length > 4 ? chassis.skillName.slice(0, 4) : chassis.skillName;
      this.skillNameEl.textContent = shortName;
      this.skillCdEl.textContent = ready ? '就绪' : `${p.skillCooldown.toFixed(1)}s`;
    }

    // 4. Wrong-way / stuck reset highlight
    if (this.resetBtn) {
      const needsReset = p.alive && (p.wrongWay || (engine.countdown <= 0 && engine.raceTime > 3 && p.speed < 35));
      this.resetBtn.classList.toggle('urgent', needsReset);
    }
  }

  private vibrate(ms: number) {
    if (!this.prefs.haptics) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // iOS / unsupported browsers silently ignore
    }
  }

  private mountDom() {
    this.container.innerHTML = `
      <div class="touch-left-cluster">
        <div class="touch-left-utils">
          <button type="button" class="touch-mini-btn" id="touch-reset-btn" data-touch-action="reset">↺ 回正</button>
          <button type="button" class="touch-mini-btn" id="touch-auto-btn">自动油门: 开</button>
        </div>
        <div class="touch-steer-zone" id="touch-steer-zone" aria-label="方向控制区">
          <div class="touch-steer-pad" id="touch-steer-left">
            <span class="touch-arrow">◀</span>
            <span class="touch-pad-sub">左转</span>
          </div>
          <div class="touch-steer-divider"></div>
          <div class="touch-steer-pad" id="touch-steer-right">
            <span class="touch-arrow">▶</span>
            <span class="touch-pad-sub">右转</span>
          </div>
        </div>
      </div>

      <div class="touch-right-cluster">
        <div class="touch-action-grid">
          <button type="button" class="touch-circle-btn touch-nitro-btn" id="touch-nitro-btn" data-touch-action="nitro">
            <span class="touch-nitro-fill" id="touch-nitro-fill"></span>
            <span class="touch-btn-label">氮气</span>
            <span class="touch-btn-sub mono" id="touch-nitro-pct">65%</span>
          </button>

          <button type="button" class="touch-circle-btn touch-skill-btn" id="touch-skill-btn" data-touch-action="skill">
            <span class="touch-btn-label" id="touch-skill-name">技能</span>
            <span class="touch-btn-sub mono" id="touch-skill-cd">就绪</span>
          </button>

          <button type="button" class="touch-pill-btn touch-brake-btn" id="touch-brake-btn" data-touch-action="brake">
            <span>刹车</span>
          </button>

          <button type="button" class="touch-pill-btn touch-gas-btn hidden" id="touch-gas-btn" data-touch-action="gas">
            <span>油门</span>
          </button>

          <button type="button" class="touch-circle-btn touch-drift-btn" id="touch-drift-btn" data-touch-action="drift" data-tier="0">
            <span class="touch-btn-label">漂移</span>
            <span class="touch-btn-sub" id="touch-drift-sub">起跳 / 漂移</span>
          </button>
        </div>
      </div>
    `;

    this.steerZone = this.container.querySelector('#touch-steer-zone');
    this.leftPad = this.container.querySelector('#touch-steer-left');
    this.rightPad = this.container.querySelector('#touch-steer-right');
    this.driftBtn = this.container.querySelector('#touch-drift-btn');
    this.driftSub = this.container.querySelector('#touch-drift-sub');
    this.nitroBtn = this.container.querySelector('#touch-nitro-btn');
    this.nitroFill = this.container.querySelector('#touch-nitro-fill');
    this.nitroPctEl = this.container.querySelector('#touch-nitro-pct');
    this.skillBtn = this.container.querySelector('#touch-skill-btn');
    this.skillNameEl = this.container.querySelector('#touch-skill-name');
    this.skillCdEl = this.container.querySelector('#touch-skill-cd');
    this.brakeBtn = this.container.querySelector('#touch-brake-btn');
    this.gasBtn = this.container.querySelector('#touch-gas-btn');
    this.resetBtn = this.container.querySelector('#touch-reset-btn');
    this.autoAccelPill = this.container.querySelector('#touch-auto-btn');
    this.syncAutoAccelUi();
  }

  private syncAutoAccelUi() {
    if (this.autoAccelPill) {
      this.autoAccelPill.textContent = this.prefs.autoAccel ? '⚡ 自动油门: 开' : '手动油门';
      this.autoAccelPill.classList.toggle('active', this.prefs.autoAccel);
    }
    if (this.gasBtn) {
      this.gasBtn.classList.toggle('hidden', this.prefs.autoAccel);
    }
    const grid = this.container.querySelector('.touch-action-grid');
    grid?.classList.toggle('manual-gas', !this.prefs.autoAccel);
  }

  private bindEvents() {
    // Unified left/right steering pad with seamless thumb sliding
    if (this.steerZone) {
      const resolveSide = (clientX: number): 'left' | 'right' => {
        const rect = this.steerZone!.getBoundingClientRect();
        return clientX < rect.left + rect.width * 0.5 ? 'left' : 'right';
      };

      this.steerZone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sound.unlock();
        try {
          this.steerZone!.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        const side = resolveSide(e.clientX);
        this.steerPointers.set(e.pointerId, side);
        this.vibrate(8);
        this.recomputeInput();
      });

      this.steerZone.addEventListener('pointermove', (e) => {
        if (!this.steerPointers.has(e.pointerId)) return;
        e.preventDefault();
        const side = resolveSide(e.clientX);
        if (this.steerPointers.get(e.pointerId) !== side) {
          this.steerPointers.set(e.pointerId, side);
          this.vibrate(6);
          this.recomputeInput();
        }
      });

      const releaseSteer = (e: PointerEvent) => {
        if (this.steerPointers.delete(e.pointerId)) {
          this.recomputeInput();
        }
      };
      this.steerZone.addEventListener('pointerup', releaseSteer);
      this.steerZone.addEventListener('pointercancel', releaseSteer);
      this.steerZone.addEventListener('lostpointercapture', releaseSteer);
    }

    // Bind action buttons with independent multi-touch pointer capture
    const bindAction = (
      el: HTMLElement | null,
      action: 'drift' | 'nitro' | 'skill' | 'brake' | 'gas' | 'reset',
      hapticMs: number,
    ) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sound.unlock();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.actionPointers.set(e.pointerId, action);
        if (hapticMs > 0) this.vibrate(hapticMs);
        this.recomputeInput();
      });
      const release = (e: PointerEvent) => {
        if (this.actionPointers.delete(e.pointerId)) {
          this.recomputeInput();
        }
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    };

    bindAction(this.driftBtn, 'drift', 12);
    bindAction(this.nitroBtn, 'nitro', 14);
    bindAction(this.skillBtn, 'skill', 16);
    bindAction(this.brakeBtn, 'brake', 8);
    bindAction(this.gasBtn, 'gas', 8);
    bindAction(this.resetBtn, 'reset', 12);

    this.autoAccelPill?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sound.playUiClick();
      this.setPrefs({ autoAccel: !this.prefs.autoAccel });
    });

    // Prevent long-press context menus on touch controls
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private recomputeInput() {
    let left = false;
    let right = false;
    for (const side of this.steerPointers.values()) {
      if (side === 'left') left = true;
      else right = true;
    }

    let drift = false;
    let nitro = false;
    let skill = false;
    let brake = false;
    let gas = false;
    let reset = false;
    for (const act of this.actionPointers.values()) {
      if (act === 'drift') drift = true;
      else if (act === 'nitro') nitro = true;
      else if (act === 'skill') skill = true;
      else if (act === 'brake') brake = true;
      else if (act === 'gas') gas = true;
      else if (act === 'reset') reset = true;
    }

    this.touchInput.left = left;
    this.touchInput.right = right;
    this.touchInput.drift = drift;
    this.touchInput.nitro = nitro;
    this.touchInput.skill = skill;
    this.touchInput.down = brake;
    this.touchInput.up = gas;
    this.touchInput.reset = reset;

    this.leftPad?.classList.toggle('pressed', left);
    this.rightPad?.classList.toggle('pressed', right);
    this.driftBtn?.classList.toggle('pressed', drift);
    this.nitroBtn?.classList.toggle('pressed', nitro);
    this.skillBtn?.classList.toggle('pressed', skill);
    this.brakeBtn?.classList.toggle('pressed', brake);
    this.gasBtn?.classList.toggle('pressed', gas);
    this.resetBtn?.classList.toggle('pressed', reset);
  }
}
