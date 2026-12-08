import './styles/main.css';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { GameEngine } from './game/GameEngine';
import {
  loadSaveData,
  purchaseUpgrade,
  setSelectedCharacter,
  updateSettings,
} from './game/storage';
import { GameHUD } from './ui/GameHUD';
import { LobbyUI } from './ui/LobbyUI';
import type { GameScreen } from './types/game';

async function bootstrap(): Promise<void> {
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const loadingScreen = document.getElementById('loading-screen')!;
  const loadingBar = document.getElementById('loading-bar')!;
  const loadingStatus = document.getElementById('loading-status')!;

  let save = loadSaveData();
  let currentScreen: GameScreen = 'loading';

  let engine: GameEngine;
  let lobbyUI: LobbyUI;
  let hud: GameHUD;

  const beginRun = () => {
    hud.showTutorialCue(save.totalRuns === 0);
    engine.startInfiniteRun();
  };

  hud = new GameHUD({
    onPause: () => engine.pause(),
    onResume: () => engine.resume(),
    onRestart: beginRun,
    onBackToLobby: () => engine.enterLobby(),
    onMoveLeft: () => engine.moveLeft(),
    onMoveRight: () => engine.moveRight(),
    onJump: () => engine.jump(),
    onSlide: () => engine.slide(),
  });
  hud.setTouchButtonsVisible(save.settings.touchButtons);

  lobbyUI = new LobbyUI(save, {
    onSelectCharacter: (charId) => {
      save = setSelectedCharacter(save, charId);
      lobbyUI.render(save);
      void engine.selectCharacter(charId);
    },
    onStartRun: beginRun,
    onBuyUpgrade: (id) => {
      const res = purchaseUpgrade(save, id);
      if (res.success) {
        save = res.save;
        engine.setSaveData(save);
        engine.audio.playPowerup();
        engine.celebrateInLobby();
        lobbyUI.render(save);
      }
    },
    onUpdateSettings: (partial) => {
      save = updateSettings(save, partial);
      engine.setSaveData(save);
      hud.setTouchButtonsVisible(save.settings.touchButtons);
      lobbyUI.render(save);
    },
    onClickSound: () => engine.audio.playClick(),
  });

  engine = new GameEngine(canvas, save, {
    onLoadProgress: (pct, status) => {
      loadingBar.style.width = `${pct}%`;
      loadingStatus.textContent = status;
    },
    onScreenChange: (screen) => {
      currentScreen = screen;
      loadingScreen.classList.toggle('hidden', screen !== 'loading');
      lobbyUI.setVisible(screen === 'lobby');
      hud.setScreen(screen);
    },
    onHudUpdate: (snapshot) => {
      hud.update(snapshot);
    },
    onToast: (msg) => {
      hud.showToast(msg);
    },
    onRunComplete: (summary, updatedSave) => {
      save = updatedSave;
      lobbyUI.render(save);
      hud.showResult(summary);
    },
  });

  App.addListener('backButton', () => {
    if (currentScreen === 'playing') {
      engine.pause();
    } else if (currentScreen === 'paused' || currentScreen === 'result') {
      engine.enterLobby();
    } else {
      App.exitApp().catch(() => {});
    }
  }).catch(() => {});

  await engine.init();
  SplashScreen.hide().catch(() => {});
}

void bootstrap();
