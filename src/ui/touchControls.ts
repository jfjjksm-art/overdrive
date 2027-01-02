import { getChassisDef } from '../data/content';
import { sound } from '../game/audio';
import { InputState, RaceEngine } from '../game/raceEngine';

const PREFS_KEY = 'overdrive_mobile_prefs_v2';

export interface MobilePrefs {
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

export function isForceLandscapeActive(): boolean {
  return typeof document !== 'undefined' && document.body.classList.contains('force-landscape');
}

export function getLogicalViewportSize(): { width: number; height: number } {
  const vw = window.innerWidth;
  const vh = Math.max(1, window.innerHeight);
  if (isForceLandscapeActive()) {
    return { width: vh, height: vw };
  }
  return { width: vw, height: vh };
}

export function loadMobilePrefs(): MobilePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MobilePrefs>;
      return {
        haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : true,
        forceTouchUi: typeof parsed.forceTouchUi === 'boolean' ? parsed.forceTouchUi : false,
      };
    }
  } catch {
    // Ignore storage failures
  }
  return { haptics: true, forceTouchUi: false };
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
  private raceScreenActive = false;
  private controlsActive = false;
  private visible = false;

  // Virtual analog joystick pointer state
  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private joySteer = 0; // -1..1 continuous analog steering
  private readonly joyMaxRadius = 46;
  private readonly joyDeadzone = 0.1;

  // Independent multi-touch action buttons
  private actionPointers = new Map<number, 'drift' | 'nitro' | 'skill' | 'brake'>();

  // Cached DOM nodes
  private joyZone: HTMLElement | null = null;
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;
  private joyLeftInd: HTMLElement | null = null;
  private joyRightInd: HTMLElement | null = null;
  private driftBtn: HTMLElement | null = null;
  private driftSub: HTMLElement | null = null;
  private nitroBtn: HTMLElement | null = null;
  private nitroFill: HTMLElement | null = null;
  private nitroPctEl: HTMLElement | null = null;
  private skillBtn: HTMLElement | null = null;
  private skillNameEl: HTMLElement | null = null;
  private skillCdEl: HTMLElement | null = null;
  private brakeBtn: HTMLElement | null = null;

  private lastDriftTier = 0;

  public touchInput: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    steer: 0,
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
    this.syncBodyClasses();
    this.updateVisibility();
  }

  /** Tracks whether we are inside a race screen (including pause) so forced-landscape stays locked cleanly */
  public setInRaceScreen(inRace: boolean) {
    this.raceScreenActive = inRace;
    this.syncBodyClasses();
    this.updateVisibility();
  }

  public syncBodyClasses() {
    const touchOn = this.isTouchMode();
    const compact = isCompactViewport();
    const physicalPortrait = window.innerHeight > window.innerWidth;
    // Once inside a race on a portrait screen, force landscape immediately!
    const forceLandscape = this.raceScreenActive && physicalPortrait;

    document.body.classList.toggle('is-touch', touchOn);
    document.body.classList.toggle('is-mobile-layout', touchOn || compact);
    document.body.classList.toggle('force-landscape', forceLandscape);
    document.body.classList.toggle('is-portrait', physicalPortrait && !forceLandscape);
    document.body.classList.toggle('is-landscape', !physicalPortrait || forceLandscape);
  }

  public setRaceActive(active: boolean) {
    this.controlsActive = active;
    if (!active) {
      this.reset();
    }
    this.updateVisibility();
  }

  public updateVisibility() {
    const shouldShow = this.controlsActive && (this.isTouchMode() || isCompactViewport());
    this.visible = shouldShow;
    this.container.classList.toggle('hidden', !shouldShow);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public reset() {
    this.joyPointerId = null;
    this.joySteer = 0;
    this.actionPointers.clear();
    this.lastDriftTier = 0;
    this.updateJoystickVisual(0, 0, false);
    this.recomputeInput();
  }

  public getEffectiveInput(keyboard: InputState): InputState {
    // Auto-accelerate is always active on mobile touch layout unless braking
    const autoGas = this.visible && !this.touchInput.down && !keyboard.down;
    const kbDigital = (keyboard.right ? 1 : 0) - (keyboard.left ? 1 : 0);
    const effectiveSteer = kbDigital !== 0 ? kbDigital : this.joySteer;

    return {
      up: keyboard.up || autoGas,
      down: keyboard.down || this.touchInput.down,
      left: keyboard.left || this.joySteer < -0.22,
      right: keyboard.right || this.joySteer > 0.22,
      steer: effectiveSteer,
      drift: keyboard.drift || this.touchInput.drift,
      nitro: keyboard.nitro || this.touchInput.nitro,
      skill: keyboard.skill || this.touchInput.skill,
      reset: keyboard.reset,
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
        <div class="touch-joy-zone" id="touch-joy-zone" aria-label="虚拟摇杆方向控制">
          <div class="touch-joy-base" id="touch-joy-base">
            <span class="touch-joy-ind touch-joy-ind-l" id="touch-joy-ind-l">◀</span>
            <span class="touch-joy-ind touch-joy-ind-r" id="touch-joy-ind-r">▶</span>
            <div class="touch-joy-axis"></div>
            <div class="touch-joy-knob" id="touch-joy-knob"></div>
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

          <button type="button" class="touch-circle-btn touch-drift-btn" id="touch-drift-btn" data-touch-action="drift" data-tier="0">
            <span class="touch-btn-label">漂移</span>
            <span class="touch-btn-sub" id="touch-drift-sub">起跳 / 漂移</span>
          </button>
        </div>
      </div>
    `;

    this.joyZone = this.container.querySelector('#touch-joy-zone');
    this.joyBase = this.container.querySelector('#touch-joy-base');
    this.joyKnob = this.container.querySelector('#touch-joy-knob');
    this.joyLeftInd = this.container.querySelector('#touch-joy-ind-l');
    this.joyRightInd = this.container.querySelector('#touch-joy-ind-r');
    this.driftBtn = this.container.querySelector('#touch-drift-btn');
    this.driftSub = this.container.querySelector('#touch-drift-sub');
    this.nitroBtn = this.container.querySelector('#touch-nitro-btn');
    this.nitroFill = this.container.querySelector('#touch-nitro-fill');
    this.nitroPctEl = this.container.querySelector('#touch-nitro-pct');
    this.skillBtn = this.container.querySelector('#touch-skill-btn');
    this.skillNameEl = this.container.querySelector('#touch-skill-name');
    this.skillCdEl = this.container.querySelector('#touch-skill-cd');
    this.brakeBtn = this.container.querySelector('#touch-brake-btn');
  }

  private updateJoystickFromClient(clientX: number, clientY: number) {
    const screenDx = clientX - this.joyCenterX;
    const screenDy = clientY - this.joyCenterY;

    // Account for 90deg clockwise forced-landscape CSS stage rotation
    const rotated = isForceLandscapeActive();
    const localDx = rotated ? screenDy : screenDx;
    const localDy = rotated ? -screenDx : screenDy;

    const dist = Math.hypot(localDx, localDy);
    const clampedDist = Math.min(this.joyMaxRadius, dist);
    const scale = dist > 0.001 ? clampedDist / dist : 0;
    const kx = localDx * scale;
    const ky = localDy * scale;

    // Smooth analog horizontal steering with deadzone + slight precision curve
    const rawX = kx / this.joyMaxRadius; // -1..1
    const absX = Math.abs(rawX);
    if (absX <= this.joyDeadzone) {
      this.joySteer = 0;
    } else {
      const normalized = (absX - this.joyDeadzone) / (1 - this.joyDeadzone);
      this.joySteer = Math.sign(rawX) * Math.pow(normalized, 1.12);
    }

    this.updateJoystickVisual(kx, ky, true);
    this.recomputeInput();
  }

  private updateJoystickVisual(kx: number, ky: number, active: boolean) {
    if (this.joyBase) {
      this.joyBase.classList.toggle('active', active);
    }
    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
      this.joyKnob.classList.toggle('active', active);
    }
    if (this.joyLeftInd) {
      this.joyLeftInd.classList.toggle('lit', this.joySteer < -0.15);
    }
    if (this.joyRightInd) {
      this.joyRightInd.classList.toggle('lit', this.joySteer > 0.15);
    }
  }

  private bindEvents() {
    // Virtual analog gamepad thumbstick
    if (this.joyZone && this.joyBase) {
      this.joyZone.addEventListener('pointerdown', (e) => {
        if (this.joyPointerId !== null) return;
        e.preventDefault();
        sound.unlock();
        try {
          this.joyZone!.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.joyPointerId = e.pointerId;
        const rect = this.joyBase!.getBoundingClientRect();
        this.joyCenterX = rect.left + rect.width * 0.5;
        this.joyCenterY = rect.top + rect.height * 0.5;
        this.vibrate(8);
        this.updateJoystickFromClient(e.clientX, e.clientY);
      });

      this.joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        e.preventDefault();
        this.updateJoystickFromClient(e.clientX, e.clientY);
      });

      const releaseJoy = (e: PointerEvent) => {
        if (e.pointerId !== this.joyPointerId) return;
        this.joyPointerId = null;
        this.joySteer = 0;
        this.updateJoystickVisual(0, 0, false);
        this.recomputeInput();
      };
      this.joyZone.addEventListener('pointerup', releaseJoy);
      this.joyZone.addEventListener('pointercancel', releaseJoy);
      this.joyZone.addEventListener('lostpointercapture', releaseJoy);
    }

    // Bind action buttons with independent multi-touch pointer capture
    const bindAction = (
      el: HTMLElement | null,
      action: 'drift' | 'nitro' | 'skill' | 'brake',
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

    // Prevent long-press context menus on touch controls
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private recomputeInput() {
    let drift = false;
    let nitro = false;
    let skill = false;
    let brake = false;
    for (const act of this.actionPointers.values()) {
      if (act === 'drift') drift = true;
      else if (act === 'nitro') nitro = true;
      else if (act === 'skill') skill = true;
      else if (act === 'brake') brake = true;
    }

    this.touchInput.steer = this.joySteer;
    this.touchInput.left = this.joySteer < -0.22;
    this.touchInput.right = this.joySteer > 0.22;
    this.touchInput.drift = drift;
    this.touchInput.nitro = nitro;
    this.touchInput.skill = skill;
    this.touchInput.down = brake;

    this.driftBtn?.classList.toggle('pressed', drift);
    this.nitroBtn?.classList.toggle('pressed', nitro);
    this.skillBtn?.classList.toggle('pressed', skill);
    this.brakeBtn?.classList.toggle('pressed', brake);
  }
}
