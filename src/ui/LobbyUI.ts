import type { CharacterId, SaveData, UpgradeId } from '../types/game';
import { UPGRADES, ZONES, getUpgradeCost } from '../game/levels';
import { COIN_SVG, getUpgradeIconSvg } from './icons';

export interface LobbyCallbacks {
  onSelectCharacter: (id: CharacterId) => void;
  onStartRun: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onUpdateSettings: (partial: Partial<SaveData['settings']>) => void;
  onClickSound: () => void;
}

export class LobbyUI {
  private readonly lobbyEl = document.getElementById('lobby-screen')!;
  private readonly totalCoinsEl = document.getElementById('lobby-total-coins')!;
  private readonly bestDistEl = document.getElementById('lobby-best-dist')!;
  private readonly bestCoinsEl = document.getElementById('lobby-best-coins')!;
  private readonly highestZoneEl = document.getElementById('lobby-highest-zone')!;
  private readonly zoneSubEl = document.getElementById('lobby-zone-sub')!;
  private readonly btnTanjiro = document.getElementById('char-btn-tanjiro')!;
  private readonly btnSasuke = document.getElementById('char-btn-sasuke')!;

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
    const lobbyCoinIcon = document.getElementById('lobby-coin-icon');
    const shopCoinIcon = document.getElementById('shop-coin-icon');
    if (lobbyCoinIcon) lobbyCoinIcon.innerHTML = COIN_SVG;
    if (shopCoinIcon) shopCoinIcon.innerHTML = COIN_SVG;

    this.bindEvents();
    this.render(initialSave);
  }

  private bindEvents(): void {
    this.btnTanjiro.addEventListener('click', () => {
      if (this.save.selectedCharacter === 'tanjiro') return;
      this.callbacks.onClickSound();
      this.callbacks.onSelectCharacter('tanjiro');
    });

    this.btnSasuke.addEventListener('click', () => {
      if (this.save.selectedCharacter === 'sasuke') return;
      this.callbacks.onClickSound();
      this.callbacks.onSelectCharacter('sasuke');
    });

    document.getElementById('btn-play')?.addEventListener('click', () => {
      this.callbacks.onClickSound();
      this.callbacks.onStartRun();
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
    this.bestDistEl.textContent = `${save.bestDistance.toLocaleString()} m`;
    this.bestCoinsEl.textContent = `${save.bestRunCoins.toLocaleString()}`;

    this.btnTanjiro.classList.toggle('active', save.selectedCharacter === 'tanjiro');
    this.btnSasuke.classList.toggle('active', save.selectedCharacter === 'sasuke');

    const zone = ZONES[Math.min(ZONES.length - 1, Math.max(0, save.highestZone - 1))];
    this.highestZoneEl.textContent = zone.name;
    this.zoneSubEl.textContent = save.totalRuns > 0 ? `Endless • ${zone.name}` : 'Endless Forest';

    if (!this.shopModal.classList.contains('hidden')) {
      this.renderShopItems();
    }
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
        <div class="shop-item-icon">${getUpgradeIconSvg(def.id)}</div>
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
          ${isMax ? 'MAXED' : `${COIN_SVG}<span>${cost}</span>`}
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
