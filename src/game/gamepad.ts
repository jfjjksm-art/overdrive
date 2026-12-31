import { sound } from './audio';

export type InputMode = 'keyboard' | 'gamepad';
export type GamepadFamily = 'xbox' | 'playstation' | 'switch';

export interface GamepadPrompts {
  family: GamepadFamily;
  familyLabel: string;
  gas: string;
  brake: string;
  drift: string;
  nitro: string;
  skill: string;
  reset: string;
  pause: string;
  confirm: string;
  back: string;
}

export interface GamepadRaceSnapshot {
  connected: boolean;
  anyActive: boolean;
  steerAxis: number; // -1..1
  throttleAxis: number; // -0.55..1
  drift: boolean;
  nitro: boolean;
  skill: boolean;
  reset: boolean;
  pauseJustPressed: boolean;
}

const PROMPTS_BY_FAMILY: Record<GamepadFamily, GamepadPrompts> = {
  xbox: {
    family: 'xbox',
    familyLabel: 'Xbox 手柄',
    gas: 'RT',
    brake: 'LT',
    drift: 'RB / A',
    nitro: 'B / X',
    skill: 'LB / Y',
    reset: 'View / L3',
    pause: 'Menu',
    confirm: 'A',
    back: 'B',
  },
  playstation: {
    family: 'playstation',
    familyLabel: 'PlayStation 手柄',
    gas: 'R2',
    brake: 'L2',
    drift: 'R1 / ×',
    nitro: '○ / □',
    skill: 'L1 / △',
    reset: 'Share / L3',
    pause: 'Options',
    confirm: '×',
    back: '○',
  },
  switch: {
    family: 'switch',
    familyLabel: 'Switch Pro 手柄',
    gas: 'ZR',
    brake: 'ZL',
    drift: 'R / B',
    nitro: 'A / Y',
    skill: 'L / X',
    reset: '- / L3',
    pause: '+',
    confirm: 'A',
    back: 'B',
  },
};

const FOCUSABLE_SELECTOR = [
  'button:not(:disabled)',
  '.clickable',
  '.chassis-card:not(.locked)',
  '.map-node.selectable',
].join(', ');

function detectFamily(id: string): GamepadFamily {
  const lower = id.toLowerCase();
  if (lower.includes('xbox') || lower.includes('xinput') || lower.includes('045e')) {
    return 'xbox';
  }
  if (
    lower.includes('nintendo') ||
    lower.includes('pro controller') ||
    lower.includes('joy-con') ||
    lower.includes('057e')
  ) {
    return 'switch';
  }
  if (
    lower.includes('dualsense') ||
    lower.includes('dualshock') ||
    lower.includes('playstation') ||
    lower.includes('054c') ||
    lower.includes('wireless controller')
  ) {
    return 'playstation';
  }
  return 'xbox';
}

function applyStickCurve(raw: number, deadzone = 0.14): number {
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const norm = Math.min(1, (abs - deadzone) / (1 - deadzone));
  return Math.sign(raw) * Math.pow(norm, 1.32);
}

function btnPressed(gp: Gamepad, idx: number, threshold = 0.5): boolean {
  const b = gp.buttons[idx];
  if (!b) return false;
  return b.pressed || b.value >= threshold;
}

function btnValue(gp: Gamepad, idx: number): number {
  const b = gp.buttons[idx];
  if (!b) return 0;
  return typeof b.value === 'number' ? b.value : b.pressed ? 1 : 0;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none';
}

export class GamepadManager {
  public connected = false;
  public activeMode: InputMode = 'keyboard';
  public family: GamepadFamily = 'xbox';
  public deviceName = '';

  private activeIndex: number | null = null;
  private prevPause = false;
  private prevConfirm = false;
  private prevBack = false;
  private prevLb = false;
  private prevRb = false;
  private prevMenuDir: 'up' | 'down' | 'left' | 'right' | null = null;
  private menuRepeatTimer = 0;

  private focusedEl: HTMLElement | null = null;
  private rumbleUntil = 0;
  private rumblePriority = 0;
  private connectionListeners: Array<(connected: boolean, prompts: GamepadPrompts, name: string) => void> = [];

  constructor() {
    if (typeof window === 'undefined') return;

    window.addEventListener('gamepadconnected', (e) => {
      const gp = (e as GamepadEvent).gamepad;
      this.handleConnected(gp);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      const gp = (e as GamepadEvent).gamepad;
      if (this.activeIndex === gp.index) {
        this.activeIndex = null;
        this.connected = false;
        this.deviceName = '';
        this.activeMode = 'keyboard';
        this.clearFocus();
        // Check if another gamepad is still attached
        const fallback = this.findGamepad();
        if (fallback) {
          this.handleConnected(fallback);
        } else {
          this.emitConnectionChange(false);
        }
      }
    });
  }

  public get prompts(): GamepadPrompts {
    return PROMPTS_BY_FAMILY[this.family];
  }

  public get isGamepadMode(): boolean {
    return this.connected && this.activeMode === 'gamepad';
  }

  public onConnectionChange(
    cb: (connected: boolean, prompts: GamepadPrompts, name: string) => void,
  ) {
    this.connectionListeners.push(cb);
  }

  private emitConnectionChange(connected: boolean) {
    for (const cb of this.connectionListeners) {
      cb(connected, this.prompts, this.deviceName);
    }
  }

  private handleConnected(gp: Gamepad) {
    const changed = !this.connected || this.activeIndex !== gp.index;
    this.activeIndex = gp.index;
    this.connected = true;
    this.family = detectFamily(gp.id || '');
    this.deviceName = (gp.id || this.prompts.familyLabel).replace(/\s*\(.*?\)\s*/g, ' ').trim();
    if (!this.deviceName) this.deviceName = this.prompts.familyLabel;
    this.activeMode = 'gamepad';
    if (changed) {
      this.emitConnectionChange(true);
      this.rumble(0.2, 0.35, 110);
    }
  }

  public notifyKeyboardOrMouseActivity() {
    if (this.activeMode !== 'keyboard') {
      this.activeMode = 'keyboard';
    }
    this.clearFocus();
  }

  public clearFocus() {
    if (this.focusedEl) {
      this.focusedEl.classList.remove('gp-focus');
      this.focusedEl = null;
    }
  }

  private findGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this.activeIndex !== null) {
      const current = pads[this.activeIndex];
      if (current && current.connected) return current;
    }

    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (gp && gp.connected) {
        this.handleConnected(gp);
        return gp;
      }
    }

    if (this.connected) {
      this.connected = false;
      this.activeIndex = null;
      this.deviceName = '';
      this.activeMode = 'keyboard';
      this.clearFocus();
      this.emitConnectionChange(false);
    }
    return null;
  }

  public pollRace(): GamepadRaceSnapshot {
    const gp = this.findGamepad();
    if (!gp) {
      this.prevPause = false;
      return {
        connected: false,
        anyActive: false,
        steerAxis: 0,
        throttleAxis: 0,
        drift: false,
        nitro: false,
        skill: false,
        reset: false,
        pauseJustPressed: false,
      };
    }

    // Left stick X + D-Pad left/right
    const stickX = applyStickCurve(gp.axes[0] ?? 0, 0.14);
    const dpadSteer = (btnPressed(gp, 15) ? 1 : 0) - (btnPressed(gp, 14) ? 1 : 0);
    const steerAxis = Math.abs(dpadSteer) > Math.abs(stickX) ? dpadSteer : stickX;

    // Analog RT (7) / LT (6) triggers + D-Pad Up (12) / Down (13) backup
    const rt = Math.max(btnValue(gp, 7), btnPressed(gp, 12) ? 1 : 0);
    const lt = Math.max(btnValue(gp, 6), btnPressed(gp, 13) ? 1 : 0);
    const gas = rt > 0.08 ? rt : 0;
    const brake = lt > 0.08 ? lt : 0;
    let throttleAxis = 0;
    if (gas > 0 && brake <= gas) {
      throttleAxis = gas;
    } else if (brake > 0) {
      throttleAxis = -brake * 0.55;
    }

    // Face & bumper mapping (Switch swaps A/B physically in standard layout? Keep standard indices consistent)
    const drift = btnPressed(gp, 5) || btnPressed(gp, 0); // RB/R1 or A/Cross
    const nitro = btnPressed(gp, 1) || btnPressed(gp, 2); // B/Circle or X/Square
    const skill = btnPressed(gp, 4) || btnPressed(gp, 3); // LB/L1 or Y/Triangle
    const reset = btnPressed(gp, 8) || btnPressed(gp, 10); // View/Share or L3
    const pauseNow = btnPressed(gp, 9); // Menu/Options/+
    const pauseJustPressed = pauseNow && !this.prevPause;
    this.prevPause = pauseNow;

    // Sync menu edge states so entering pause modal doesn't double-fire confirm/back
    this.prevConfirm = btnPressed(gp, 0);
    this.prevBack = btnPressed(gp, 1);

    const anyActive =
      Math.abs(steerAxis) > 0.1 ||
      Math.abs(throttleAxis) > 0.1 ||
      drift ||
      nitro ||
      skill ||
      reset ||
      pauseNow;

    if (anyActive) {
      this.activeMode = 'gamepad';
      sound.unlock();
    }

    return {
      connected: true,
      anyActive,
      steerAxis,
      throttleAxis,
      drift,
      nitro,
      skill,
      reset,
      pauseJustPressed,
    };
  }

  public pollMenu(
    dt: number,
    uiLayer: HTMLElement,
    options?: {
      isPausedRace?: boolean;
      onTogglePause?: () => void;
    },
  ) {
    const gp = this.findGamepad();
    if (!gp) {
      this.prevMenuDir = null;
      this.prevConfirm = false;
      this.prevBack = false;
      this.prevPause = false;
      this.prevLb = false;
      this.prevRb = false;
      return;
    }

    const sx = gp.axes[0] ?? 0;
    const sy = gp.axes[1] ?? 0;
    let dir: 'up' | 'down' | 'left' | 'right' | null = null;
    if (btnPressed(gp, 12) || sy < -0.52) dir = 'up';
    else if (btnPressed(gp, 13) || sy > 0.52) dir = 'down';
    else if (btnPressed(gp, 14) || sx < -0.52) dir = 'left';
    else if (btnPressed(gp, 15) || sx > 0.52) dir = 'right';

    const confirmNow = btnPressed(gp, 0);
    const backNow = btnPressed(gp, 1);
    const pauseNow = btnPressed(gp, 9);
    const lbNow = btnPressed(gp, 4);
    const rbNow = btnPressed(gp, 5);

    const confirmPressed = confirmNow && !this.prevConfirm;
    const backPressed = backNow && !this.prevBack;
    const pausePressed = pauseNow && !this.prevPause;
    const lbPressed = lbNow && !this.prevLb;
    const rbPressed = rbNow && !this.prevRb;

    this.prevConfirm = confirmNow;
    this.prevBack = backNow;
    this.prevPause = pauseNow;
    this.prevLb = lbNow;
    this.prevRb = rbNow;

    const anyPressed = Boolean(dir || confirmNow || backNow || pauseNow || lbNow || rbNow);
    if (anyPressed) {
      this.activeMode = 'gamepad';
      sound.unlock();
    }

    if (this.activeMode !== 'gamepad') {
      this.prevMenuDir = dir;
      return;
    }

    // Pause button closes pause modal or starts run on title screen
    if (pausePressed) {
      if (options?.isPausedRace && options.onTogglePause) {
        this.clearFocus();
        options.onTogglePause();
        return;
      }
      const startBtn = uiLayer.querySelector('#btn-start-run') as HTMLElement | null;
      if (startBtn && isElementVisible(startBtn)) {
        this.rumbleUiTick();
        startBtn.click();
        return;
      }
    }

    const focusables = this.collectFocusables(uiLayer);
    if (focusables.length === 0) {
      this.clearFocus();
      this.prevMenuDir = dir;
      return;
    }

    // Ensure valid focus when in gamepad menu mode
    if (!this.focusedEl || !focusables.includes(this.focusedEl)) {
      const initial = this.pickInitialFocusable(focusables);
      this.setFocus(initial);
    }

    // Directional navigation with initial delay + smooth repeat
    if (dir) {
      let shouldMove = false;
      if (dir !== this.prevMenuDir) {
        shouldMove = true;
        this.menuRepeatTimer = 0.28;
      } else {
        this.menuRepeatTimer -= dt;
        if (this.menuRepeatTimer <= 0) {
          shouldMove = true;
          this.menuRepeatTimer = 0.13;
        }
      }
      if (shouldMove && this.focusedEl) {
        const next = this.findNextSpatial(this.focusedEl, focusables, dir);
        if (next && next !== this.focusedEl) {
          this.setFocus(next);
          sound.playUiClick(false);
          this.rumbleUiTick();
        }
      }
    } else {
      this.menuRepeatTimer = 0;
    }
    this.prevMenuDir = dir;

    // LB / RB linear step through interactive elements
    if ((lbPressed || rbPressed) && this.focusedEl) {
      const idx = focusables.indexOf(this.focusedEl);
      const nextIdx = (idx + (rbPressed ? 1 : -1) + focusables.length) % focusables.length;
      if (nextIdx !== idx) {
        this.setFocus(focusables[nextIdx]);
        sound.playUiClick(false);
        this.rumbleUiTick();
      }
    }

    // Confirm (A / Cross)
    if (confirmPressed && this.focusedEl && isElementVisible(this.focusedEl)) {
      this.rumble(0.05, 0.22, 42);
      this.focusedEl.click();
      return;
    }

    // Back / Cancel (B / Circle)
    if (backPressed) {
      const backCandidates = [
        '#btn-close-modal',
        '#btn-close-codex',
        '#btn-pause-resume',
        '#btn-leave-shop',
        '#btn-leave-pit',
        '#btn-event-next',
        '#btn-end-garage',
      ];
      const scope = this.getActiveScope(uiLayer);
      for (const sel of backCandidates) {
        const btn = scope.querySelector(sel) as HTMLElement | null;
        if (btn && isElementVisible(btn)) {
          this.rumbleUiTick();
          btn.click();
          return;
        }
      }
    }
  }

  private getActiveScope(uiLayer: HTMLElement): HTMLElement {
    const modals = uiLayer.querySelectorAll<HTMLElement>('.modal-backdrop');
    if (modals.length > 0) {
      return modals[modals.length - 1];
    }
    return uiLayer;
  }

  private collectFocusables(uiLayer: HTMLElement): HTMLElement[] {
    const scope = this.getActiveScope(uiLayer);
    const list = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    return list.filter((el) => isElementVisible(el));
  }

  private pickInitialFocusable(focusables: HTMLElement[]): HTMLElement {
    const preferred =
      focusables.find((el) => el.id === 'btn-start-run') ||
      focusables.find((el) => el.classList.contains('map-node') && el.classList.contains('selectable')) ||
      focusables.find((el) => el.dataset.pickChip !== undefined) ||
      focusables.find((el) => el.classList.contains('btn-primary')) ||
      focusables.find((el) => el.classList.contains('choice-btn')) ||
      focusables[0];
    return preferred;
  }

  private setFocus(el: HTMLElement) {
    if (this.focusedEl && this.focusedEl !== el) {
      this.focusedEl.classList.remove('gp-focus');
    }
    this.focusedEl = el;
    el.classList.add('gp-focus');
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    } catch {
      // ignore unsupported scroll options
    }
  }

  private findNextSpatial(
    current: HTMLElement,
    candidates: HTMLElement[],
    dir: 'up' | 'down' | 'left' | 'right',
  ): HTMLElement | null {
    const curRect = current.getBoundingClientRect();
    const cx = curRect.left + curRect.width * 0.5;
    const cy = curRect.top + curRect.height * 0.5;

    let best: HTMLElement | null = null;
    let bestScore = Infinity;

    for (const el of candidates) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width * 0.5;
      const ey = r.top + r.height * 0.5;
      const dx = ex - cx;
      const dy = ey - cy;

      let primary = 0;
      let ortho = 0;
      if (dir === 'right') {
        if (dx <= 6) continue;
        primary = dx;
        ortho = Math.abs(dy);
      } else if (dir === 'left') {
        if (dx >= -6) continue;
        primary = -dx;
        ortho = Math.abs(dy);
      } else if (dir === 'down') {
        if (dy <= 6) continue;
        primary = dy;
        ortho = Math.abs(dx);
      } else {
        if (dy >= -6) continue;
        primary = -dy;
        ortho = Math.abs(dx);
      }

      const score = primary + ortho * 2.35;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) return best;

    // Gentle wrap fallback along linear list if nothing found in that half-plane
    const idx = candidates.indexOf(current);
    if (idx === -1) return candidates[0] || null;
    const step = dir === 'right' || dir === 'down' ? 1 : -1;
    return candidates[(idx + step + candidates.length) % candidates.length];
  }

  // === HAPTIC RUMBLE FEEDBACK ===
  public rumble(strong: number, weak: number, durationMs: number) {
    if (!this.connected) return;
    const gp = this.findGamepad();
    if (!gp) return;

    const now = performance.now();
    const strength = Math.max(strong, weak * 0.7);
    if (now < this.rumbleUntil && strength < this.rumblePriority * 0.85) {
      return;
    }

    const actuator = gp.vibrationActuator as
      | {
          playEffect?: (
            type: string,
            params: {
              startDelay: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            },
          ) => Promise<unknown>;
          pulse?: (value: number, duration: number) => Promise<unknown>;
        }
      | undefined;

    if (!actuator) return;
    this.rumbleUntil = now + durationMs * 0.82;
    this.rumblePriority = strength;

    try {
      if (typeof actuator.playEffect === 'function') {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.round(durationMs),
          strongMagnitude: Math.max(0, Math.min(1, strong)),
          weakMagnitude: Math.max(0, Math.min(1, weak)),
        });
      } else if (typeof actuator.pulse === 'function') {
        void actuator.pulse(Math.max(0, Math.min(1, strength)), Math.round(durationMs));
      }
    } catch {
      // Ignore unsupported browser rumble errors
    }
  }

  public rumbleHit(damage: number) {
    const intensity = Math.min(1, 0.35 + damage / 32);
    this.rumble(intensity * 0.85, intensity * 0.55, 130 + Math.min(110, damage * 4));
  }

  public rumbleShield() {
    this.rumble(0.14, 0.5, 85);
  }

  public rumbleExplosion() {
    this.rumble(0.95, 0.82, 300);
  }

  public rumbleBoost(tier = 1) {
    const s = Math.min(0.65, 0.22 + tier * 0.14);
    this.rumble(s, Math.min(0.75, s + 0.22), 115 + tier * 25);
  }

  public rumbleBump() {
    this.rumble(0.32, 0.28, 85);
  }

  public rumbleSkill() {
    this.rumble(0.68, 0.65, 220);
  }

  public rumbleUiTick() {
    this.rumble(0, 0.12, 28);
  }
}

export const gamepad = new GamepadManager();
