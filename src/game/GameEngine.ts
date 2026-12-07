import * as THREE from 'three';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import type {
  ActivePowerups,
  GameScreen,
  LevelConfig,
  RunSummary,
  SaveData,
} from '../types/game';
import { SoundEngine } from './audio';
import { HeroCharacter } from './character';
import { ForestWorld, isObstacleFatalOrHit } from './forestWorld';
import { calculateStars, getLevelConfig, getUpgradeBonus } from './levels';
import { LANES, generateLevelSpawns } from './spawner';
import { recordRunProgress } from './storage';

export interface HudSnapshot {
  coins: number;
  targetCoins: number;
  hearts: number;
  distanceMeters: number;
  targetDistance: number;
  combo: number;
  powerups: ActivePowerups;
  levelName: string;
  levelId: number;
}

export interface EngineCallbacks {
  onLoadProgress: (pct: number, status: string) => void;
  onScreenChange: (screen: GameScreen) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onToast: (message: string) => void;
  onRunComplete: (summary: RunSummary, updatedSave: SaveData) => void;
}

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 180);

  private readonly hemiLight = new THREE.HemisphereLight(0xbbe8cc, 0x263829, 1.15);
  private readonly dirLight = new THREE.DirectionalLight(0xfff0cc, 1.85);
  private readonly rimLight = new THREE.DirectionalLight(0x6bd4ff, 0.75);

  private readonly hero = new HeroCharacter();
  private readonly world = new ForestWorld();
  public readonly audio = new SoundEngine();

  private save: SaveData;
  private callbacks: EngineCallbacks;
  private screen: GameScreen = 'loading';
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;

  // Lobby state
  private lobbyYaw = 0.25;
  private lobbyYawVel = 0;
  private isDraggingLobby = false;
  private dragLastX = 0;

  // Active Run state
  private activeLevel: LevelConfig = getLevelConfig(1);
  private laneIndex: 0 | 1 | 2 = 1;
  private playerX = 0;
  private playerY = 0;
  private playerZ = 0;
  private velY = 0;
  private isGrounded = true;
  private slideTimer = 0;
  private jumpBufferTimer = 0;
  private fastFalling = false;
  private invulnTimer = 0;

  private hearts = 3;
  private runCoins = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private magnetTimer = 0;
  private multiplierTimer = 0;
  private shieldCharges = 0;

  // Swipe tracking
  private touchStartX = 0;
  private touchStartY = 0;
  private touchHandled = false;
  private touchActive = false;

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 2.2, 5.0);
  private camLook = new THREE.Vector3(0, 1.1, 0);
  private shakeTimer = 0;
  private victoryCamTime = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    initialSave: SaveData,
    callbacks: EngineCallbacks
  ) {
    this.save = initialSave;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.applyQualitySettings();
    this.setupLighting();
    this.scene.add(this.world.group);
    this.scene.add(this.hero.root);

    this.bindInput();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  private setupLighting(): void {
    this.scene.add(this.hemiLight);

    this.dirLight.position.set(8, 16, 10);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 55;
    const d = 14;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0008;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.rimLight.position.set(-7, 6, -10);
    this.scene.add(this.rimLight);
  }

  applyQualitySettings(): void {
    const high = this.save.settings.quality === 'high';
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    this.renderer.shadowMap.enabled = high;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.dirLight.castShadow = high;
    this.audio.setConfig(this.save.settings.sfx, this.save.settings.music);
  }

  setSaveData(save: SaveData): void {
    this.save = save;
    this.applyQualitySettings();
  }

  async init(): Promise<void> {
    this.callbacks.onLoadProgress(25, 'Loading Tanjiro 3D character...');
    try {
      await this.hero.load((pct) => {
        this.callbacks.onLoadProgress(25 + Math.round(pct * 65), 'Preparing forest shrine...');
      });
    } catch (err) {
      console.error('Failed to load sasuke.glb', err);
      this.callbacks.onLoadProgress(90, 'Character fallback active...');
    }

    this.callbacks.onLoadProgress(100, 'Ready!');
    this.enterLobby();
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  enterLobby(): void {
    this.screen = 'lobby';
    this.world.setMode('lobby');
    const level = getLevelConfig(this.save.selectedLevel);
    this.applyBiomeAtmosphere(level);

    this.hero.root.position.set(0, 0, 0);
    this.hero.root.visible = true;
    this.hero.setLean(0);
    this.hero.setFacing(this.lobbyYaw);
    this.hero.setPowerupVisuals(false, false, 0);
    this.hero.play('Idle');

    this.camPos.set(0, 1.32, 4.75);
    this.camLook.set(0, 0.58, 0);
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();

    this.callbacks.onScreenChange('lobby');
  }

  celebrateInLobby(): void {
    if (this.screen === 'lobby') {
      this.hero.play('Victory');
      window.setTimeout(() => {
        if (this.screen === 'lobby') this.hero.play('Idle');
      }, 2200);
    }
  }

  startLevel(levelId: number): void {
    this.audio.unlock();
    this.activeLevel = getLevelConfig(levelId);
    this.applyBiomeAtmosphere(this.activeLevel);

    const plan = generateLevelSpawns(this.activeLevel);
    this.world.buildLevel(
      this.activeLevel,
      plan,
      this.save.settings.quality === 'high'
    );
    this.world.setMode('run');

    // Reset player physics & state
    this.laneIndex = 1;
    this.playerX = LANES[1];
    this.playerY = 0;
    this.playerZ = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.slideTimer = 0;
    this.jumpBufferTimer = 0;
    this.fastFalling = false;
    this.invulnTimer = 0;
    this.shakeTimer = 0;

    this.hearts = 3;
    this.runCoins = 0;
    this.comboCount = 0;
    this.comboTimer = 0;

    const shieldUpgrade = getUpgradeBonus('shield', this.save.upgrades.shield);
    this.shieldCharges = shieldUpgrade.startShields;
    this.magnetTimer = 0;
    this.multiplierTimer = 0;

    this.hero.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.hero.root.visible = true;
    this.hero.setFacing(Math.PI); // Face -Z down the forest trail
    this.hero.setLean(0);
    this.hero.play('Run', true);

    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.camPos.set(0, 3.2, 5.4);
    this.camLook.set(0, 1.35, -6);

    this.screen = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud();
  }

  pause(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.callbacks.onScreenChange('paused');
  }

  resume(): void {
    if (this.screen !== 'paused') return;
    this.audio.unlock();
    this.screen = 'playing';
    this.lastTime = performance.now();
    this.callbacks.onScreenChange('playing');
  }

  // Controls
  moveLeft(): void {
    if (this.screen !== 'playing') return;
    if (this.laneIndex > 0) {
      this.laneIndex = (this.laneIndex - 1) as 0 | 1 | 2;
      this.audio.playLaneSwitch();
    }
  }

  moveRight(): void {
    if (this.screen !== 'playing') return;
    if (this.laneIndex < 2) {
      this.laneIndex = (this.laneIndex + 1) as 0 | 1 | 2;
      this.audio.playLaneSwitch();
    }
  }

  jump(): void {
    if (this.screen !== 'playing') return;
    this.jumpBufferTimer = 0.16;
  }

  slide(): void {
    if (this.screen !== 'playing') return;
    if (!this.isGrounded) {
      this.fastFalling = true;
      this.velY = Math.min(this.velY, -22);
    }
    this.slideTimer = 0.68;
    this.hero.play('Slide');
    this.audio.playSlide();
  }

  private executeJump(): void {
    const agility = getUpgradeBonus('agility', this.save.upgrades.agility);
    this.velY = 14.0 * agility.jumpBoost;
    this.isGrounded = false;
    this.slideTimer = 0;
    this.fastFalling = false;
    this.jumpBufferTimer = 0;
    this.hero.play('Jump');
    this.audio.playJump();
  }

  private applyBiomeAtmosphere(level: LevelConfig): void {
    const b = level.biome;
    this.scene.background = new THREE.Color(b.skyBottom);
    this.scene.fog = new THREE.FogExp2(b.fogColor, b.isNight ? 0.022 : 0.015);
    this.hemiLight.color.set(b.ambientColor);
    this.hemiLight.groundColor.set(b.groundTint);
    this.hemiLight.intensity = b.isNight ? 0.85 : 1.25;
    this.dirLight.color.set(b.sunColor);
    this.dirLight.intensity = b.isNight ? 1.15 : 1.9;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.screen === 'lobby') {
      this.updateLobby(dt);
    } else if (this.screen === 'playing') {
      this.updatePlaying(dt);
    } else if (this.screen === 'result') {
      this.updateResultView(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateLobby(dt: number): void {
    if (!this.isDraggingLobby) {
      this.lobbyYaw += this.lobbyYawVel * dt + dt * 0.22;
      this.lobbyYawVel *= Math.pow(0.08, dt);
    }
    this.hero.setFacing(this.lobbyYaw);
    this.hero.update(dt);
    this.world.updateVisuals(dt, this.elapsed, 0, 0, 0, 0);

    this.dirLight.position.set(5, 10, 8);
    this.dirLight.target.position.set(0, 1, 0);
    this.camera.position.lerp(this.camPos, Math.min(1, dt * 6));
    this.camera.lookAt(this.camLook);
  }

  private updateResultView(dt: number): void {
    this.victoryCamTime += dt;
    this.hero.update(dt);
    this.world.updateVisuals(dt, this.elapsed, this.playerX, this.playerY, this.playerZ, 0);

    const orbitAngle = Math.sin(this.victoryCamTime * 0.7) * 0.55;
    const targetCam = new THREE.Vector3(
      this.playerX + Math.sin(orbitAngle) * 3.6,
      this.playerY + 1.75,
      this.playerZ - Math.cos(orbitAngle) * 3.8
    );
    this.camera.position.lerp(targetCam, Math.min(1, dt * 4));
    this.camera.lookAt(this.playerX, this.playerY + 1.05, this.playerZ);
  }

  private updatePlaying(dt: number): void {
    const progress = Math.min(1, Math.abs(this.playerZ) / this.activeLevel.distanceMeters);
    const speed =
      this.activeLevel.baseSpeed +
      (this.activeLevel.maxSpeed - this.activeLevel.baseSpeed) * progress;

    // Move forward along -Z
    this.playerZ -= speed * dt;

    // Smooth lane X interpolation + agile lean
    const agility = getUpgradeBonus('agility', this.save.upgrades.agility);
    const targetX = LANES[this.laneIndex];
    const diffX = targetX - this.playerX;
    this.playerX += diffX * Math.min(1, dt * 13.5 * agility.laneSpeedBoost);
    this.hero.setLean(THREE.MathUtils.clamp(-diffX * 0.12, -0.28, 0.28));

    // Jump buffer + vertical gravity
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
      if (this.isGrounded) {
        this.executeJump();
      }
    }

    if (!this.isGrounded) {
      const grav = this.fastFalling ? -62 : -36;
      this.velY += grav * dt;
      this.playerY += this.velY * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velY = 0;
        this.isGrounded = true;
        this.fastFalling = false;
        this.hero.play(this.slideTimer > 0 ? 'Slide' : 'Run');
      }
    }

    // Slide timer
    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0 && this.isGrounded) {
        this.hero.play('Run');
      }
    }

    // Power-up & combo timers
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.multiplierTimer > 0) this.multiplierTimer = Math.max(0, this.multiplierTimer - dt);

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.hero.root.visible = Math.floor(this.invulnTimer * 16) % 2 === 0;
    } else {
      this.hero.root.visible = true;
    }

    // Update Sasuke transform & skeletal animation
    this.hero.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.hero.setRunSpeedScale(progress);
    this.hero.setPowerupVisuals(
      this.shieldCharges > 0,
      this.magnetTimer > 0,
      this.elapsed
    );
    this.hero.update(dt);

    // Passive magnet radius from Chakra Magnet upgrade + boosted radius when Magnet Orb active
    const magnetUp = getUpgradeBonus('magnet', this.save.upgrades.magnet);
    const activeMagnetRadius =
      this.magnetTimer > 0
        ? magnetUp.magnetRadius + 6.5
        : this.save.upgrades.magnet > 0
          ? magnetUp.magnetRadius
          : 1.05;

    this.world.updateVisuals(
      dt,
      this.elapsed,
      this.playerX,
      this.playerY,
      this.playerZ,
      activeMagnetRadius
    );

    // Check collisions: Coins, Powerups, Obstacles
    this.checkCoinPickups();
    this.checkPowerupPickups();
    this.checkObstacleCollisions();

    // Update directional light & chase camera
    this.dirLight.position.set(this.playerX + 8, 16, this.playerZ + 10);
    this.dirLight.target.position.set(this.playerX, 0, this.playerZ - 6);

    const isSliding = this.slideTimer > 0;
    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.28 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.22 : 0;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;

    const desiredCamPos = new THREE.Vector3(
      this.playerX * 0.62 + shakeX,
      2.95 + this.playerY * 0.55 - (isSliding ? 0.35 : 0) + shakeY,
      this.playerZ + 5.25
    );
    const desiredLook = new THREE.Vector3(
      this.playerX * 0.45,
      1.35 + this.playerY * 0.35,
      this.playerZ - 7.5
    );

    this.camPos.lerp(desiredCamPos, Math.min(1, dt * 10));
    this.camLook.lerp(desiredLook, Math.min(1, dt * 12));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    const targetFov = 58 + progress * 7 + (this.multiplierTimer > 0 ? 3 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }

    this.emitHud();

    // Check Shrine Finish Gate!
    if (this.playerZ <= -this.activeLevel.distanceMeters) {
      this.finishRun(true, 'Torii Shrine Reached!');
    }
  }

  private checkCoinPickups(): void {
    const fortune = getUpgradeBonus('multiplier', this.save.upgrades.multiplier);
    const mult = this.multiplierTimer > 0 ? 2 : 1;

    for (const c of this.world.coins) {
      if (c.collected) continue;
      const dx = Math.abs(c.x - this.playerX);
      const dy = Math.abs(c.y - (this.playerY + 0.9));
      const dz = Math.abs(c.z - this.playerZ);

      if (dx < 0.92 && dy < 1.15 && dz < 1.05) {
        c.collected = true;
        c.mesh.visible = false;

        const luckyBonus = Math.random() < fortune.coinBonusChance ? 1 : 0;
        const gained = (c.value + luckyBonus) * mult;
        this.runCoins += gained;

        this.comboCount++;
        this.comboTimer = 1.6;

        this.world.spawnCoinBurst(
          c.x,
          c.y,
          c.z,
          c.isChakra ? 0x56d8ff : 0xffd166
        );

        if (c.isChakra) {
          this.audio.playChakraCoin();
          this.callbacks.onToast(`+${gained} CHAKRA COIN!`);
        } else {
          this.audio.playCoin(this.comboCount);
        }
        this.triggerHaptic(ImpactStyle.Light);
      }
    }
  }

  private checkPowerupPickups(): void {
    const magUp = getUpgradeBonus('magnet', this.save.upgrades.magnet);
    const multUp = getUpgradeBonus('multiplier', this.save.upgrades.multiplier);

    for (const p of this.world.powerups) {
      if (p.collected) continue;
      const dx = Math.abs(p.x - this.playerX);
      const dy = Math.abs(p.y - (this.playerY + 0.95));
      const dz = Math.abs(p.z - this.playerZ);

      if (dx < 1.0 && dy < 1.25 && dz < 1.1) {
        p.collected = true;
        p.mesh.visible = false;
        this.audio.playPowerup();
        this.triggerHaptic(ImpactStyle.Medium);

        if (p.kind === 'magnet') {
          this.magnetTimer = magUp.magnetDuration;
          this.callbacks.onToast('MAGNET ORB ACTIVE!');
        } else if (p.kind === 'shield') {
          this.shieldCharges = Math.min(3, this.shieldCharges + 1);
          this.callbacks.onToast('CHAKRA SHIELD +1!');
        } else {
          this.multiplierTimer = multUp.multiplierDuration;
          this.callbacks.onToast('2x COIN SCROLL ACTIVE!');
        }
      }
    }
  }

  private checkObstacleCollisions(): void {
    if (this.invulnTimer > 0) return;
    const isSliding = this.slideTimer > 0;

    for (const obs of this.world.obstacles) {
      if (obs.hit) continue;
      const halfD = obs.spec.depth * 0.42;
      const dz = Math.abs(obs.spec.z - this.playerZ);
      if (dz > halfD + 0.34) continue;

      const halfW = obs.spec.width * 0.42;
      const dx = Math.abs(obs.currentX - this.playerX);
      if (dx > halfW + 0.28) continue;

      if (!isObstacleFatalOrHit(obs.spec.kind, this.playerY, isSliding)) {
        continue;
      }

      obs.hit = true;
      this.handleObstacleImpact(obs.spec.kind === 'chasm');
      break;
    }
  }

  private handleObstacleImpact(isChasm: boolean): void {
    this.shakeTimer = 0.28;
    this.triggerHaptic(ImpactStyle.Heavy);

    if (!isChasm && this.shieldCharges > 0) {
      this.shieldCharges--;
      this.invulnTimer = 1.25;
      this.audio.playHit(true);
      this.callbacks.onToast('SHIELD ABSORBED HIT!');
      return;
    }

    this.hearts--;
    this.comboCount = 0;
    this.audio.playHit(false);

    if (this.hearts <= 0) {
      this.finishRun(
        false,
        isChasm ? 'Fell into the forest chasm!' : 'Out of hearts — watch the hazards!'
      );
      return;
    }

    this.invulnTimer = 1.45;
    if (isChasm) {
      // Hop cleanly across the chasm after taking damage
      this.velY = 9.5;
      this.isGrounded = false;
      this.callbacks.onToast('CHASM FALL! -1 HEART');
    } else {
      this.callbacks.onToast('OUCH! -1 HEART');
    }
  }

  private finishRun(victory: boolean, reason: string): void {
    this.screen = 'result';
    this.victoryCamTime = 0;
    this.hero.root.visible = true;
    this.hero.setLean(0);

    const distanceMeters = Math.min(
      this.activeLevel.distanceMeters,
      Math.round(Math.abs(this.playerZ))
    );
    const targetMet = this.runCoins >= this.activeLevel.targetCoins;
    const starsEarned = calculateStars(
      this.runCoins,
      this.activeLevel.targetCoins,
      this.hearts,
      victory
    );
    const bonusCoins = victory ? 10 + starsEarned * 5 : 0;
    const totalEarned = this.runCoins + bonusCoins;

    if (victory) {
      this.hero.setFacing(0);
      this.hero.play('Victory');
      this.audio.playVictory();
    } else {
      this.hero.play('Idle');
    }

    this.save = recordRunProgress(
      this.save,
      this.activeLevel.id,
      totalEarned,
      starsEarned,
      victory
    );

    const summary: RunSummary = {
      levelId: this.activeLevel.id,
      levelName: this.activeLevel.name,
      victory,
      targetMet,
      coinsCollected: this.runCoins,
      bonusCoins,
      totalCoinsNow: this.save.totalCoins,
      distanceMeters,
      targetDistance: this.activeLevel.distanceMeters,
      starsEarned,
      heartsRemaining: Math.max(0, this.hearts),
      reason,
    };

    this.callbacks.onScreenChange('result');
    this.callbacks.onRunComplete(summary, this.save);
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate({
      coins: this.runCoins,
      targetCoins: this.activeLevel.targetCoins,
      hearts: Math.max(0, this.hearts),
      distanceMeters: Math.round(Math.abs(this.playerZ)),
      targetDistance: this.activeLevel.distanceMeters,
      combo: this.comboCount,
      powerups: {
        magnetRemaining: this.magnetTimer,
        shieldCharges: this.shieldCharges,
        multiplierRemaining: this.multiplierTimer,
      },
      levelName: this.activeLevel.name,
      levelId: this.activeLevel.id,
    });
  }

  private triggerHaptic(style: ImpactStyle): void {
    if (!this.save.settings.haptics) return;
    Haptics.impact({ style }).catch(() => {
      // Haptics plugin only active on native Android/iOS
    });
  }

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd, { passive: true });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
      if (this.screen === 'playing') this.pause();
      else if (this.screen === 'paused') this.resume();
      return;
    }
    if (this.screen !== 'playing') return;

    switch (e.key) {
      case 'ArrowLeft':
      case 'a':
      case 'A':
        this.moveLeft();
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        this.moveRight();
        break;
      case 'ArrowUp':
      case 'w':
      case 'W':
      case ' ':
        e.preventDefault();
        this.jump();
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        e.preventDefault();
        this.slide();
        break;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.screen === 'lobby') {
      this.isDraggingLobby = true;
      this.dragLastX = e.clientX;
      this.lobbyYawVel = 0;
    } else if (this.screen === 'playing' && e.pointerType === 'mouse') {
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.touchHandled = false;
      this.touchActive = true;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.screen === 'lobby' && this.isDraggingLobby) {
      const dx = e.clientX - this.dragLastX;
      this.dragLastX = e.clientX;
      this.lobbyYaw += dx * 0.012;
      this.lobbyYawVel = dx * 0.25;
    } else if (this.screen === 'playing' && this.touchActive && !this.touchHandled && e.pointerType === 'mouse') {
      this.evaluateSwipe(e.clientX - this.touchStartX, e.clientY - this.touchStartY);
    }
  };

  private onPointerUp = (): void => {
    this.isDraggingLobby = false;
    this.touchActive = false;
  };

  private onTouchStart = (e: TouchEvent): void => {
    this.audio.unlock();
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    this.touchStartX = t.clientX;
    this.touchStartY = t.clientY;
    this.touchHandled = false;
    this.touchActive = true;
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.screen !== 'playing' || !this.touchActive || this.touchHandled || e.touches.length === 0) {
      return;
    }
    e.preventDefault();
    const t = e.touches[0];
    this.evaluateSwipe(t.clientX - this.touchStartX, t.clientY - this.touchStartY);
  };

  private onTouchEnd = (): void => {
    this.touchActive = false;
  };

  private evaluateSwipe(dx: number, dy: number): void {
    const threshold = 24;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
    this.touchHandled = true;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) this.moveLeft();
      else this.moveRight();
    } else {
      if (dy < 0) this.jump();
      else this.slide();
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.audio.stopMusic();
    this.renderer.dispose();
  }
}
