import type { SaveData, UpgradeId } from '../types/game';
import { LEVELS, UPGRADES, getLevelConfig, getUpgradeCost } from '../game/levels';

export interface LobbyCallbacks {
  onSelectLevel: (levelId: number) => void;
  onStartMission: (levelId: number) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onUpdateSettings: (partial: Partial<SaveData['settings']>) => void;
  onClickSound: () => void;
}

export class LobbyUI {
  private readonly lobbyEl = document.getElementById('lobby-screen')!;
  private readonly totalCoinsEl = document.getElementById('lobby-total-coins')!;
  private readonly levelStripEl = document.getElementById('level-strip')!;
  private readonly levelNumEl = document.getElementById('lobby-level-num')!;
  private readonly levelStarsEl = document.getElementById('lobby-level-stars')!;
  private readonly levelNameEl = document.getElementById('lobby-level-name')!;
  private readonly levelDescEl = document.getElementById('lobby-level-desc')!;
  private readonly levelTargetEl = document.getElementById('lobby-level-target')!;
  private readonly levelBestEl = document.getElementById('lobby-level-best')!;

  private readonly shopModal = document.getElementById('shop-modal')!;
  private readonly shopCoinsEl = document.getElementById('shop-total-coins')!;
  private readonly shopListEl = document.getElementById('shop-list')!;

  private readonly settingsModal = document.getElementById('settings-modal')!;
  private readonly setSfx = document.getElementById('set-sfx') as HTMLInputElement;
  private readonly setMusic = document.getElementById('set-music') as HTMLInputElement;
  private readonly setHaptics = document.getElementById('set-haptics') as HTMLInputElement;
  private readonly setButtons = document.getElementById('set-buttons') as HTMLInputElement;
  private readonly setQuality = document.getElementById('set-quality') as HTMLSelectElement;

  private save: SaveData;

  constructor(initialSave: SaveData, private readonly callbacks: LobbyCallbacks) {
    this.save = initialSave;
    this.bindEvents();
    this.render(initialSave);
  }

  private bindEvents(): void {
    document.getElementById('btn-play')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.callbacks.onStartMission(this.save.selectedLevel);
    });

    document.getElementById('btn-shop')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.openShop();
    });

    document.getElementById('btn-close-shop')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.shopModal.classList.add('hidden');
    });

    document.getElementById('btn-settings')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.openSettings();
    });

    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.callbacks.onUpdateSettings({
        sfx: this.setSfx.checked,
        music: this.setMusic.checked,
        haptics: this.setHaptics.checked,
        touchButtons: this.setButtons.checked,
        quality: this.setQuality.value === 'balanced' ? 'balanced' : 'high',
      });
      this.settingsModal.classList.add('hidden');
    });
  }

  setVisible(visible: boolean): void {
    this.lobbyEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.shopModal.classList.add('hidden');
      this.settingsModal.classList.add('hidden');
    }
  }

  render(save: SaveData): void {
    this.save = save;
    this.totalCoinsEl.textContent = save.totalCoins.toLocaleString();
    this.shopCoinsEl.textContent = save.totalCoins.toLocaleString();

    this.renderLevelStrip();
    this.renderSelectedLevelCard();
    if (!this.shopModal.classList.contains('hidden')) {
      this.renderShopItems();
    }
  }

  private renderLevelStrip(): void {
    this.levelStripEl.innerHTML = '';
    for (const lvl of LEVELS) {
      const unlocked = lvl.id <= this.save.unlockedLevel;
      const selected = lvl.id === this.save.selectedLevel;
      const prog = this.save.levels[lvl.id];
      const stars = prog?.stars ?? 0;

      const chip = document.createElement('button');
      chip.className = `level-chip${selected ? ' selected' : ''}${!unlocked ? ' locked' : ''}`;
      chip.disabled = !unlocked;
      chip.innerHTML = `
        <span class="chip-num">${unlocked ? `L${lvl.id}` : '🔒'}</span>
        <span class="chip-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
      `;
      chip.title = unlocked ? `${lvl.name}` : `Complete Level ${lvl.id - 1} to unlock`;
      chip.addEventListener('click', () => {
        if (!unlocked) return;
        this.callbacks.onClickSound();
        this.callbacks.onSelectLevel(lvl.id);
      });
      this.levelStripEl.appendChild(chip);

      if (selected) {
        requestAnimationFrame(() => {
          chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        });
      }
    }
  }

  private renderSelectedLevelCard(): void {
    const lvl = getLevelConfig(this.save.selectedLevel);
    const prog = this.save.levels[lvl.id];
    const stars = prog?.stars ?? 0;
    const best = prog?.bestCoins ?? 0;

    this.levelNumEl.textContent = `LEVEL ${lvl.id} • ${lvl.biome.name.toUpperCase()}`;
    this.levelStarsEl.textContent = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
    this.levelNameEl.textContent = lvl.name;
    this.levelDescEl.textContent = lvl.subtitle;
    this.levelTargetEl.textContent = `Target: ${lvl.targetCoins} Coins • ${lvl.distanceMeters}m`;
    this.levelBestEl.textContent = `Best: ${best} Coins`;
  }

  private openShop(): void {
    this.renderShopItems();
    this.shopModal.classList.remove('hidden');
  }

  private renderShopItems(): void {
    this.shopListEl.innerHTML = '';
    for (const def of UPGRADES) {
      const curLvl = this.save.upgrades[def.id] ?? 0;
      const isMax = curLvl >= def.maxLevel;
      const cost = getUpgradeCost(def, curLvl);
      const canAfford = !isMax && this.save.totalCoins >= cost;

      const row = document.createElement('div');
      row.className = 'shop-item';
      row.innerHTML = `
        <div class="shop-item-icon">${def.icon}</div>
        <div class="shop-item-info">
          <div class="shop-item-title">
            <span>${def.name}</span>
            <span class="shop-lvl">Lv ${curLvl}/${def.maxLevel}</span>
          </div>
          <p>${def.description}</p>
          <div class="upgrade-pips">
            ${Array.from({ length: def.maxLevel }, (_, i) => `<span class="pip ${i < curLvl ? 'filled' : ''}"></span>`).join('')}
          </div>
        </div>
        <button class="shop-buy-btn ${isMax ? 'maxed' : ''}" ${!canAfford ? 'disabled' : ''}>
          ${isMax ? 'MAXED' : `● ${cost}`}
        </button>
      `;

      const btn = row.querySelector('button')!;
      btn.addEventListener('click', () => {
        if (!canAfford) return;
        this.callbacks.onBuyUpgrade(def.id);
      });

      this.shopListEl.appendChild(row);
    }
  }

  private openSettings(): void {
    this.setSfx.checked = this.save.settings.sfx;
    this.setMusic.checked = this.save.settings.music;
    this.setHaptics.checked = this.save.settings.haptics;
    this.setButtons.checked = this.save.settings.touchButtons;
    this.setQuality.value = this.save.settings.quality;
    this.settingsModal.classList.remove('hidden');
  }
}
