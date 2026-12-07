import type { GameScreen, RunSummary } from '../types/game';
import type { HudSnapshot } from '../game/GameEngine';
import { LEVELS } from '../game/levels';

export interface HudCallbacks {
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToLobby: () => void;
  onNextLevel: (nextLevelId: number) => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onJump: () => void;
  onSlide: () => void;
}

export class GameHUD {
  private readonly hudEl = document.getElementById('hud-screen')!;
  private readonly heartsEl = document.getElementById('hud-hearts')!;
  private readonly coinsEl = document.getElementById('hud-coins')!;
  private readonly targetCoinsEl = document.getElementById('hud-target-coins')!;
  private readonly comboEl = document.getElementById('hud-combo')!;
  private readonly levelLabelEl = document.getElementById('hud-level-label')!;
  private readonly distanceFillEl = document.getElementById('hud-distance-fill')!;
  private readonly powerupsEl = document.getElementById('hud-powerups')!;
  private readonly toastEl = document.getElementById('hud-toast')!;
  private readonly tutorialEl = document.getElementById('hud-tutorial')!;
  private readonly touchPadEl = document.getElementById('touch-pad')!;

  private readonly pauseModal = document.getElementById('pause-modal')!;
  private readonly pauseInfoEl = document.getElementById('pause-level-info')!;

  private readonly resultModal = document.getElementById('result-modal')!;
  private readonly resultTagEl = document.getElementById('result-status-tag')!;
  private readonly resultTitleEl = document.getElementById('result-title')!;
  private readonly resultStarsEl = document.getElementById('result-stars')!;
  private readonly resultRunCoinsEl = document.getElementById('result-run-coins')!;
  private readonly resultTotalCoinsEl = document.getElementById('result-total-coins')!;
  private readonly resultDistEl = document.getElementById('result-distance')!;
  private readonly resultNoteEl = document.getElementById('result-note')!;
  private readonly btnNextLevel = document.getElementById('btn-next-level') as HTMLButtonElement;

  private toastTimer = 0;
  private tutorialTimer = 0;
  private currentLevelId = 1;

  constructor(private readonly callbacks: HudCallbacks) {
    this.bindEvents();
  }

  private bindEvents(): void {
    document.getElementById('btn-pause')?.addEventListener('click', () => this.callbacks.onPause());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.callbacks.onResume());
    document.getElementById('btn-restart')?.addEventListener('click', () => this.callbacks.onRestart());
    document.getElementById('btn-pause-lobby')?.addEventListener('click', () =>
      this.callbacks.onBackToLobby()
    );
    document.getElementById('btn-retry-level')?.addEventListener('click', () =>
      this.callbacks.onRestart()
    );
    document.getElementById('btn-result-lobby')?.addEventListener('click', () =>
      this.callbacks.onBackToLobby()
    );
    this.btnNextLevel.addEventListener('click', () => {
      const nextId = Math.min(LEVELS.length, this.currentLevelId + 1);
      this.callbacks.onNextLevel(nextId);
    });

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

  showTutorial(hint?: string): void {
    clearTimeout(this.tutorialTimer);
    if (!hint) {
      this.tutorialEl.classList.add('hidden');
      return;
    }
    this.tutorialEl.textContent = hint;
    this.tutorialEl.classList.remove('hidden');
    this.tutorialTimer = window.setTimeout(() => {
      this.tutorialEl.classList.add('hidden');
    }, 5200);
  }

  showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 1500);
  }

  update(hud: HudSnapshot): void {
    this.currentLevelId = hud.levelId;
    this.heartsEl.textContent = '♥'.repeat(hud.hearts) + '♡'.repeat(Math.max(0, 3 - hud.hearts));
    this.coinsEl.textContent = String(hud.coins);
    this.targetCoinsEl.textContent = String(hud.targetCoins);
    this.levelLabelEl.textContent = `LVL ${hud.levelId} • ${hud.levelName}`;
    this.pauseInfoEl.textContent = `Level ${hud.levelId} — ${hud.levelName}`;

    const pct = Math.min(100, Math.round((hud.distanceMeters / Math.max(1, hud.targetDistance)) * 100));
    this.distanceFillEl.style.width = `${pct}%`;

    if (hud.combo >= 3) {
      this.comboEl.textContent = `${hud.combo} COMBO`;
      this.comboEl.classList.remove('hidden');
    } else {
      this.comboEl.classList.add('hidden');
    }

    const pills: string[] = [];
    if (hud.powerups.shieldCharges > 0) {
      pills.push(`<span class="pwr-pill shield">🛡️ x${hud.powerups.shieldCharges}</span>`);
    }
    if (hud.powerups.magnetRemaining > 0) {
      pills.push(`<span class="pwr-pill magnet">🧲 ${hud.powerups.magnetRemaining.toFixed(1)}s</span>`);
    }
    if (hud.powerups.multiplierRemaining > 0) {
      pills.push(`<span class="pwr-pill mult">✨ 2x ${hud.powerups.multiplierRemaining.toFixed(1)}s</span>`);
    }
    this.powerupsEl.innerHTML = pills.join('');
  }

  showResult(summary: RunSummary): void {
    this.currentLevelId = summary.levelId;
    this.resultTagEl.textContent = summary.victory ? 'MISSION COMPLETE' : 'MISSION FAILED';
    this.resultTagEl.className = `result-tag ${summary.victory ? 'win' : 'lose'}`;
    this.resultTitleEl.textContent = summary.victory ? summary.reason : 'Fallen in the Woods';

    this.resultStarsEl.textContent =
      '★'.repeat(summary.starsEarned) + '☆'.repeat(3 - summary.starsEarned);
    this.resultRunCoinsEl.textContent = `+${summary.coinsCollected + summary.bonusCoins}`;
    this.resultTotalCoinsEl.textContent = summary.totalCoinsNow.toLocaleString();
    this.resultDistEl.textContent = `${summary.distanceMeters}/${summary.targetDistance}m`;

    if (summary.victory && summary.bonusCoins > 0) {
      this.resultNoteEl.textContent = summary.targetMet
        ? `Includes +${summary.bonusCoins} Shrine Clear Bonus! Next mission ready.`
        : `Shrine cleared (+${summary.bonusCoins} bonus), collect more coins next run for 3★!`;
    } else {
      this.resultNoteEl.textContent = `${summary.reason} Your ${summary.coinsCollected} collected coins were banked to your wallet.`;
    }

    const hasNext = summary.victory && summary.levelId < LEVELS.length;
    this.btnNextLevel.classList.toggle('hidden', !hasNext);
  }
}
