import type { GameScreen, RunSummary } from '../types/game';
import type { HudSnapshot } from '../game/GameEngine';
import {
  COIN_SVG,
  HEART_EMPTY_SVG,
  HEART_FULL_SVG,
  MAGNET_SVG,
  MULTIPLIER_SVG,
  SHIELD_SVG,
} from './icons';

export interface HudCallbacks {
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToLobby: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onJump: () => void;
  onSlide: () => void;
}

export class GameHUD {
  private readonly hudEl = document.getElementById('hud-screen')!;
  private readonly heartsEl = document.getElementById('hud-hearts')!;
  private readonly coinsEl = document.getElementById('hud-coins')!;
  private readonly comboEl = document.getElementById('hud-combo')!;
  private readonly distanceEl = document.getElementById('hud-distance')!;
  private readonly zoneEl = document.getElementById('hud-zone')!;
  private readonly powerupsEl = document.getElementById('hud-powerups')!;
  private readonly toastEl = document.getElementById('hud-toast')!;
  private readonly tutorialEl = document.getElementById('hud-tutorial')!;
  private readonly touchPadEl = document.getElementById('touch-pad')!;

  private readonly pauseModal = document.getElementById('pause-modal')!;
  private readonly pauseInfoEl = document.getElementById('pause-run-info')!;

  private readonly resultModal = document.getElementById('result-modal')!;
  private readonly resultBadgeEl = document.getElementById('result-badge')!;
  private readonly resultTitleEl = document.getElementById('result-title')!;
  private readonly resultSubEl = document.getElementById('result-subtitle')!;
  private readonly resultDistEl = document.getElementById('result-distance')!;
  private readonly resultRunCoinsEl = document.getElementById('result-run-coins')!;
  private readonly resultTotalCoinsEl = document.getElementById('result-total-coins')!;
  private readonly resultNoteEl = document.getElementById('result-note')!;

  private toastTimer = 0;
  private tutorialTimer = 0;
  private lastHeartCount = -1;

  constructor(private readonly callbacks: HudCallbacks) {
    const coinSlot = document.getElementById('hud-coin-icon');
    if (coinSlot) coinSlot.innerHTML = COIN_SVG;
    this.bindEvents();
  }

  private bindEvents(): void {
    document.getElementById('btn-pause')?.addEventListener('click', () => this.callbacks.onPause());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.callbacks.onResume());
    document.getElementById('btn-restart')?.addEventListener('click', () => this.callbacks.onRestart());
    document.getElementById('btn-pause-lobby')?.addEventListener('click', () =>
      this.callbacks.onBackToLobby()
    );
    document.getElementById('btn-retry-run')?.addEventListener('click', () =>
      this.callbacks.onRestart()
    );
    document.getElementById('btn-result-lobby')?.addEventListener('click', () =>
      this.callbacks.onBackToLobby()
    );

    const bindTouch = (id: string, action: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        action();
      });
    };
    bindTouch('touch-left', () => this.callbacks.onMoveLeft());
    bindTouch('touch-right', () => this.callbacks.onMoveRight());
    bindTouch('touch-jump', () => this.callbacks.onJump());
    bindTouch('touch-slide', () => this.callbacks.onSlide());
  }

  setTouchButtonsVisible(visible: boolean): void {
    this.touchPadEl.classList.toggle('hidden', !visible);
  }

  setScreen(screen: GameScreen): void {
    this.hudEl.classList.toggle('hidden', screen !== 'playing' && screen !== 'paused');
    this.pauseModal.classList.toggle('hidden', screen !== 'paused');
    this.resultModal.classList.toggle('hidden', screen !== 'result');
  }

  showTutorialCue(show: boolean): void {
    clearTimeout(this.tutorialTimer);
    if (!show) {
      this.tutorialEl.classList.add('hidden');
      return;
    }
    this.tutorialEl.classList.remove('hidden');
    this.tutorialTimer = window.setTimeout(() => {
      this.tutorialEl.classList.add('hidden');
    }, 3600);
  }

  showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 1700);
  }

  update(hud: HudSnapshot): void {
    if (this.lastHeartCount !== hud.hearts) {
      this.lastHeartCount = hud.hearts;
      this.heartsEl.innerHTML =
        HEART_FULL_SVG.repeat(hud.hearts) + HEART_EMPTY_SVG.repeat(Math.max(0, 3 - hud.hearts));
    }

    this.coinsEl.textContent = hud.coins.toLocaleString();
    this.distanceEl.textContent = `${hud.distanceMeters.toLocaleString()} m`;
    this.zoneEl.textContent = hud.zoneName;
    this.pauseInfoEl.textContent = `${hud.distanceMeters.toLocaleString()} m • ${hud.zoneName}`;

    if (hud.combo >= 3) {
      this.comboEl.textContent = `${hud.combo}x`;
      this.comboEl.classList.remove('hidden');
    } else {
      this.comboEl.classList.add('hidden');
    }

    const pills: string[] = [];
    if (hud.powerups.shieldCharges > 0) {
      pills.push(`<span class="pwr-pill shield">${SHIELD_SVG}<span>${hud.powerups.shieldCharges}</span></span>`);
    }
    if (hud.powerups.magnetRemaining > 0) {
      pills.push(`<span class="pwr-pill magnet">${MAGNET_SVG}<span>${hud.powerups.magnetRemaining.toFixed(1)}s</span></span>`);
    }
    if (hud.powerups.multiplierRemaining > 0) {
      pills.push(`<span class="pwr-pill mult">${MULTIPLIER_SVG}<span>2x ${hud.powerups.multiplierRemaining.toFixed(1)}s</span></span>`);
    }
    this.powerupsEl.innerHTML = pills.join('');
  }

  showResult(summary: RunSummary): void {
    this.resultBadgeEl.classList.toggle('hidden', !summary.isNewRecord);
    this.resultTitleEl.textContent = summary.isNewRecord ? 'New Record!' : 'Run Complete';
    this.resultSubEl.textContent = `Reached ${summary.zoneReached.name} • ${summary.reason}`;

    this.resultDistEl.textContent = `${summary.distanceMeters.toLocaleString()} m`;
    this.resultRunCoinsEl.textContent = `+${(summary.coinsCollected + summary.bonusCoins).toLocaleString()}`;
    this.resultTotalCoinsEl.textContent = summary.totalCoinsNow.toLocaleString();

    if (summary.bonusCoins > 0) {
      this.resultNoteEl.textContent = `Includes +${summary.bonusCoins} distance milestone bonus banked to wallet.`;
    } else {
      this.resultNoteEl.textContent = `Best distance: ${summary.bestDistance.toLocaleString()} m`;
    }
  }
}
