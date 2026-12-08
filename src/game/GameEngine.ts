import * as THREE from 'three';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import type {
  ActivePowerups,
  BiomePalette,
  CharacterId,
  GameScreen,
  RunSummary,
  SaveData,
} from '../types/game';
import { SoundEngine } from './audio';
import { HeroCharacter } from './character';
import { ForestWorld, isObstacleFatalOrHit } from './forestWorld';
import { ZONES, getDifficultyAtDistance, getUpgradeBonus } from './levels';
import { LANES } from './spawner';
import { recordInfiniteRun } from './storage';

export interface HudSnapshot {
  coins: number;
  hearts: number;
  distanceMeters: number;
  bestDistance: number;
  speedMps: number;
  zoneName: string;
  zoneId: number;
  combo: number;
  powerups: ActivePowerups;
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
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 210);

  private readonly hemiLight = new THREE.HemisphereLight(0xbbe8cc, 0x263829, 1.2);
  private readonly dirLight = new THREE.DirectionalLight(0xfff0cc, 1.85);
  private readonly rimLight = new THREE.DirectionalLight(0x6bd4ff, 0.72);
  private readonly fog = new THREE.FogExp2(0x8db39a, 0.013);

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
  private lobbyYaw = 0.28;
  private lobbyYawVel = 0;
  private isDraggingLobby = false;
  private dragLastX = 0;

  // Active Infinite Run state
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
  private footstepDustTimer = 0;

  private hearts = 3;
  private runCoins = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private magnetTimer = 0;
  private multiplierTimer = 0;
  private shieldCharges = 0;
  private currentZoneId = 1;
  private shownHints = new Set<string>();

  // Swipe tracking
  private touchStartX = 0;
  private touchStartY = 0;
  private touchHandled = false;
  private touchActive = false;

  // Camera smoothing
  private camPos = new THREE.Vector3(0.65, 1.38, 4.45);
  private camLook = new THREE.Vector3(0, 0.78, 0);
  private shakeTimer = 0;
  private resultCamTime = 0;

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
    this.renderer.toneMappingExposure = 1.12;

    this.scene.fog = this.fog;
    this.applyQualitySettings();
    this.setupLighting();
    this.scene.add(this.world.group);
    this.scene.add(this.hero.root);

    this.bindInput();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.exposeDebugTelemetry();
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
    this.callbacks.onLoadProgress(25, 'Preparing character...');
    try {
      await this.hero.load(this.save.selectedCharacter, (pct) => {
        this.callbacks.onLoadProgress(25 + Math.round(pct * 68), 'Building forest trail...');
      });
    } catch (err) {
      console.error('Failed to load character GLB', err);
      this.callbacks.onLoadProgress(92, 'Finalizing scene...');
    }

    // Silently preload the alternate character so Lobby switching is instant
    this.hero.preload(this.save.selectedCharacter === 'tanjiro' ? 'sasuke' : 'tanjiro');

    this.callbacks.onLoadProgress(100, 'Ready');
    this.enterLobby();
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  async selectCharacter(id: CharacterId): Promise<void> {
    await this.hero.load(id);
    if (this.screen === 'lobby') {
      this.hero.play('Victory', true);
      window.setTimeout(() => {
        if (this.screen === 'lobby' && this.hero.getActiveId() === id) {
          this.hero.play('Idle');
        }
      }, 1500);
    }
  }

  enterLobby(): void {
    this.screen = 'lobby';
    this.world.setMode('lobby');
    this.applyBiomeImmediate(ZONES[0].biome);

    this.hero.root.position.set(0, 0, 0);
    this.hero.root.visible = true;
    this.hero.setLean(0);
    this.hero.setFacing(this.lobbyYaw);
    this.hero.setPowerupVisuals(false, false, 0);
    this.hero.play('Idle');

    // Clean three-quarter hero showcase framing above bottom dock
    this.camPos.set(0.65, 1.38, 4.45);
    this.camLook.set(0, 0.72, 0);
    this.camera.fov = 45;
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

  startInfiniteRun(): void {
    this.audio.unlock();
    this.applyBiomeImmediate(ZONES[0].biome);
    this.world.resetInfiniteTrack(this.save.settings.quality === 'high');
    this.world.setMode('run');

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
    this.footstepDustTimer = 0;

    this.hearts = 3;
    this.runCoins = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.currentZoneId = 1;
    this.shownHints.clear();

    const shieldUpgrade = getUpgradeBonus('shield', this.save.upgrades.shield);
    this.shieldCharges = shieldUpgrade.startShields;
    this.magnetTimer = 0;
    this.multiplierTimer = 0;

    this.hero.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.hero.root.visible = true;
    this.hero.setFacing(Math.PI);
    this.hero.setLean(0);
    this.hero.play('Run', true);

    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.camPos.set(0, 3.15, 5.4);
    this.camLook.set(0, 1.35, -6);

    this.screen = 'playing';
    this.callbacks.onScreenChange('playing');
    this.emitHud(13.0, ZONES[0].name, 1);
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
    this.world.spawnBurst(this.playerX, 0.22, this.playerZ, 0xb8a88c, 5, false);
  }

  private executeJump(): void {
    const agility = getUpgradeBonus('agility', this.save.upgrades.agility);
    this.velY = 14.1 * agility.jumpBoost;
    this.isGrounded = false;
    this.slideTimer = 0;
    this.fastFalling = false;
    this.jumpBufferTimer = 0;
    this.hero.play('Jump');
    this.audio.playJump();
    this.world.spawnBurst(this.playerX, 0.12, this.playerZ, 0xc9b99b, 5, false);
  }

  private applyBiomeImmediate(b: BiomePalette): void {
    this.fog.color.set(b.fogColor);
    this.fog.density = b.isNight ? 0.02 : 0.013;
    this.hemiLight.color.set(b.ambientColor);
    this.hemiLight.groundColor.set(b.groundTint);
    this.hemiLight.intensity = b.isNight ? 0.88 : 1.25;
    this.dirLight.color.set(b.sunColor);
    this.dirLight.intensity = b.isNight ? 1.15 : 1.9;
    this.world.blendBiomeColors(b, 10);
  }

  private blendAtmosphere(b: BiomePalette, dt: number): void {
    const t = Math.min(1, dt * 1.6);
    this.fog.color.lerp(new THREE.Color(b.fogColor), t);
    const targetDens = b.isNight ? 0.02 : 0.013;
    this.fog.density += (targetDens - this.fog.density) * t;
    this.hemiLight.color.lerp(new THREE.Color(b.ambientColor), t);
    this.hemiLight.groundColor.lerp(new THREE.Color(b.groundTint), t);
    this.hemiLight.intensity += ((b.isNight ? 0.88 : 1.25) - this.hemiLight.intensity) * t;
    this.dirLight.color.lerp(new THREE.Color(b.sunColor), t);
    this.dirLight.intensity += ((b.isNight ? 1.15 : 1.9) - this.dirLight.intensity) * t;
    this.world.blendBiomeColors(b, dt);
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
      this.lobbyYaw += this.lobbyYawVel * dt + dt * 0.2;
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
    this.resultCamTime += dt;
    this.hero.update(dt);
    this.world.updateVisuals(dt, this.elapsed, this.playerX, this.playerY, this.playerZ, 0);

    const orbitAngle = Math.sin(this.resultCamTime * 0.7) * 0.45;
    const targetCam = new THREE.Vector3(
      this.playerX + Math.sin(orbitAngle) * 3.8,
      this.playerY + 1.75,
      this.playerZ + Math.cos(orbitAngle) * 3.8
    );
    this.camera.position.lerp(targetCam, Math.min(1, dt * 4));
    this.camera.lookAt(this.playerX, this.playerY + 1.0, this.playerZ);
  }

  private updatePlaying(dt: number): void {
    const meters = Math.abs(this.playerZ);
    const diff = getDifficultyAtDistance(meters);

    // Smoothly announce new Zones & blend biome atmosphere
    if (diff.zone.id !== this.currentZoneId) {
      this.currentZoneId = diff.zone.id;
      this.callbacks.onToast(`${diff.zone.name.toUpperCase()}`);
      this.audio.playPowerup();
    }
    this.blendAtmosphere(diff.zone.biome, dt);

    // Contextual first-time cues for newly introduced obstacles
    if (meters >= 160 && !this.shownHints.has('branch')) {
      this.shownHints.add('branch');
      this.callbacks.onToast('LOW BRANCHES AHEAD • SWIPE DOWN TO SLIDE');
    } else if (meters >= 1620 && !this.shownHints.has('chasm')) {
      this.shownHints.add('chasm');
      this.callbacks.onToast('BROKEN BRIDGES AHEAD • SWIPE UP TO LEAP');
    }

    // Advance forward along -Z
    this.playerZ -= diff.speed * dt;
    this.world.ensureChunksAround(this.playerZ, this.save.settings.quality === 'high');

    // Smooth lane switching + athletic turn lean
    const agility = getUpgradeBonus('agility', this.save.upgrades.agility);
    const targetX = LANES[this.laneIndex];
    const diffX = targetX - this.playerX;
    this.playerX += diffX * Math.min(1, dt * 13.5 * agility.laneSpeedBoost);
    this.hero.setLean(THREE.MathUtils.clamp(-diffX * 0.12, -0.28, 0.28));

    // Jump buffer & gravity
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
        this.world.spawnBurst(this.playerX, 0.1, this.playerZ, 0xb8a88c, 5, false);
      }
    } else if (this.slideTimer <= 0) {
      // Subtle sprint dust puffs
      this.footstepDustTimer += dt;
      if (this.footstepDustTimer > 0.24) {
        this.footstepDustTimer = 0;
        if (this.save.settings.quality === 'high') {
          this.world.spawnBurst(this.playerX, 0.08, this.playerZ + 0.25, 0xa89578, 2, false);
        }
      }
    }

    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0 && this.isGrounded) {
        this.hero.play('Run');
      }
    }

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

    this.hero.root.position.set(this.playerX, this.playerY, this.playerZ);
    const speedFactor = THREE.MathUtils.clamp((diff.speed - 13) / 19, 0, 1);
    this.hero.setRunSpeedScale(speedFactor);
    this.hero.setPowerupVisuals(
      this.shieldCharges > 0,
      this.magnetTimer > 0,
      this.elapsed
    );
    this.hero.update(dt);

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

    this.checkCoinPickups();
    this.checkPowerupPickups();
    this.checkObstacleCollisions();

    this.dirLight.position.set(this.playerX + 8, 16, this.playerZ + 10);
    this.dirLight.target.position.set(this.playerX, 0, this.playerZ - 6);

    const isSliding = this.slideTimer > 0;
    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.28 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * 0.22 : 0;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;

    const desiredCamPos = new THREE.Vector3(
      this.playerX * 0.62 + shakeX,
      2.95 + this.playerY * 0.52 - (isSliding ? 0.38 : 0) + shakeY,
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

    const targetFov = 58 + speedFactor * 9 + (this.multiplierTimer > 0 ? 3 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }

    this.emitHud(diff.speed, diff.zone.name, diff.zone.id);
  }

  private checkCoinPickups(): void {
    const fortune = getUpgradeBonus('multiplier', this.save.upgrades.multiplier);
    const mult = this.multiplierTimer > 0 ? 2 : 1;

    for (const c of this.world.getActiveCoins()) {
      if (c.collected) continue;
      const dx = Math.abs(c.x - this.playerX);
      const dy = Math.abs(c.y - (this.playerY + 0.9));
      const dz = Math.abs(c.z - this.playerZ);

      if (dx < 0.94 && dy < 1.18 && dz < 1.08) {
        c.collected = true;
        c.mesh.visible = false;

        const luckyBonus = Math.random() < fortune.coinBonusChance ? 1 : 0;
        const gained = (c.value + luckyBonus) * mult;
        this.runCoins += gained;

        this.comboCount++;
        this.comboTimer = 1.6;

        this.world.spawnBurst(
          c.x,
          c.y,
          c.z,
          c.isChakra ? 0x56d8ff : 0xffd166,
          10
        );

        if (c.isChakra) {
          this.audio.playChakraCoin();
          this.callbacks.onToast(`+${gained} CHAKRA COIN`);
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

    for (const p of this.world.getActivePowerups()) {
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
          this.callbacks.onToast('MAGNET ORB ACTIVE');
        } else if (p.kind === 'shield') {
          this.shieldCharges = Math.min(3, this.shieldCharges + 1);
          this.callbacks.onToast('WATER SHIELD +1');
        } else {
          this.multiplierTimer = multUp.multiplierDuration;
          this.callbacks.onToast('2X COIN SCROLL ACTIVE');
        }
      }
    }
  }

  private checkObstacleCollisions(): void {
    if (this.invulnTimer > 0) return;
    const isSliding = this.slideTimer > 0;

    for (const obs of this.world.getActiveObstacles()) {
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
      this.callbacks.onToast('SHIELD ABSORBED HIT');
      return;
    }

    this.hearts--;
    this.comboCount = 0;
    this.audio.playHit(false);

    if (this.hearts <= 0) {
      this.finishRun(
        isChasm ? 'Fell into the forest chasm' : 'Knocked down by forest hazards'
      );
      return;
    }

    this.invulnTimer = 1.45;
    if (isChasm) {
      this.velY = 9.5;
      this.isGrounded = false;
      this.callbacks.onToast('CHASM FALL • -1 HEART');
    } else {
      this.callbacks.onToast('HAZARD HIT • -1 HEART');
    }
  }

  private finishRun(reason: string): void {
    this.screen = 'result';
    this.resultCamTime = 0;
    this.hero.root.visible = true;
    this.hero.setLean(0);

    const distanceMeters = Math.round(Math.abs(this.playerZ));
    const diff = getDifficultyAtDistance(distanceMeters);
    const bonusCoins = Math.floor(distanceMeters / 100) * 5;
    const totalEarned = this.runCoins + bonusCoins;

    this.hero.setFacing(0);
    this.hero.play(distanceMeters >= 200 ? 'Victory' : 'Idle');
    if (distanceMeters >= 200) {
      this.audio.playVictory();
    }

    const recorded = recordInfiniteRun(
      this.save,
      totalEarned,
      distanceMeters,
      diff.zone.id
    );
    this.save = recorded.save;

    const summary: RunSummary = {
      coinsCollected: this.runCoins,
      bonusCoins,
      totalCoinsNow: this.save.totalCoins,
      distanceMeters,
      bestDistance: this.save.bestDistance,
      isNewRecord: recorded.isNewRecord,
      zoneReached: diff.zone,
      reason,
    };

    this.callbacks.onScreenChange('result');
    this.callbacks.onRunComplete(summary, this.save);
  }

  private emitHud(speedMps: number, zoneName: string, zoneId: number): void {
    this.callbacks.onHudUpdate({
      coins: this.runCoins,
      hearts: Math.max(0, this.hearts),
      distanceMeters: Math.round(Math.abs(this.playerZ)),
      bestDistance: this.save.bestDistance,
      speedMps,
      zoneName,
      zoneId,
      combo: this.comboCount,
      powerups: {
        magnetRemaining: this.magnetTimer,
        shieldCharges: this.shieldCharges,
        multiplierRemaining: this.multiplierTimer,
      },
    });
  }

  private triggerHaptic(style: ImpactStyle): void {
    if (!this.save.settings.haptics) return;
    Haptics.impact({ style }).catch(() => {});
  }

  private exposeDebugTelemetry(): void {
    (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
      getState: () => ({
        screen: this.screen,
        selectedCharacter: this.hero.getActiveId(),
        laneIndex: this.laneIndex,
        playerX: Number(this.playerX.toFixed(2)),
        playerY: Number(this.playerY.toFixed(2)),
        playerZ: Number(this.playerZ.toFixed(2)),
        distanceMeters: Math.round(Math.abs(this.playerZ)),
        hearts: this.hearts,
        runCoins: this.runCoins,
        zoneId: this.currentZoneId,
        activeObstacles: this.world.getActiveObstacles().length,
        activeCoins: this.world.getActiveCoins().filter((c) => !c.collected).length,
      }),
      getUpcomingObstacles: () =>
        this.world
          .getActiveObstacles()
          .filter((o) => !o.hit && o.spec.z < this.playerZ && o.spec.z > this.playerZ - 24)
          .sort((a, b) => b.spec.z - a.spec.z)
          .map((o) => ({
            kind: o.spec.kind,
            laneIndex: o.spec.laneIndex,
            x: Number(o.currentX.toFixed(2)),
            dist: Number((this.playerZ - o.spec.z).toFixed(2)),
          })),
      getSceneStats: () => ({
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      }),
    };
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
    } else if (
      this.screen === 'playing' &&
      this.touchActive &&
      !this.touchHandled &&
      e.pointerType === 'mouse'
    ) {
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
    if (
      this.screen !== 'playing' ||
      !this.touchActive ||
      this.touchHandled ||
      e.touches.length === 0
    ) {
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
