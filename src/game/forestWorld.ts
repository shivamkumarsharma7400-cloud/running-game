import * as THREE from 'three';
import type { BiomePalette, LevelConfig, ObstacleKind, PowerupKind } from '../types/game';
import {
  createBarkTexture,
  createCoinFaceTexture,
  createForestTrailTexture,
  createSoftGlowTexture,
} from './textures';
import {
  LANES,
  LANE_WIDTH,
  type LevelSpawnPlan,
  type SpawnedObstacleSpec,
} from './spawner';

export interface ActiveObstacle {
  spec: SpawnedObstacleSpec;
  mesh: THREE.Object3D;
  currentX: number;
  hit: boolean;
}

export interface ActiveCoin {
  x: number;
  y: number;
  z: number;
  value: number;
  isChakra: boolean;
  mesh: THREE.Mesh;
  collected: boolean;
  magnetized: boolean;
}

export interface ActivePowerup {
  kind: PowerupKind;
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
}

export class ForestWorld {
  public readonly group = new THREE.Group();
  public readonly lobbyGroup = new THREE.Group();
  public readonly runGroup = new THREE.Group();

  public obstacles: ActiveObstacle[] = [];
  public coins: ActiveCoin[] = [];
  public powerups: ActivePowerup[] = [];

  private readonly barkTex = createBarkTexture();
  private readonly goldCoinTex = createCoinFaceTexture(false);
  private readonly chakraCoinTex = createCoinFaceTexture(true);
  private readonly glowTex = createSoftGlowTexture();

  private trailTex: THREE.CanvasTexture | null = null;
  private fireflies: THREE.Points | null = null;
  private lobbyRuneRing: THREE.Mesh | null = null;
  private burstParticles: {
    points: THREE.Points;
    velocities: Float32Array;
    life: number;
    maxLife: number;
  }[] = [];

  // Shared geometries for fast instancing/pooling
  private readonly coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 18);
  private readonly trunkMat = new THREE.MeshStandardMaterial({
    map: this.barkTex,
    roughness: 0.9,
  });

  constructor() {
    this.coinGeo.rotateX(Math.PI / 2);
    this.group.add(this.lobbyGroup);
    this.group.add(this.runGroup);
    this.buildLobbyClearing();
  }

  private buildLobbyClearing(): void {
    // Mossy stone shrine pedestal
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x303835, roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b544f, roughness: 0.7 });

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 0.36, 32), baseMat);
    pedestal.position.y = -0.18;
    pedestal.receiveShadow = true;
    this.lobbyGroup.add(pedestal);

    const upperRim = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.55, 0.12, 32), trimMat);
    upperRim.position.y = -0.02;
    upperRim.receiveShadow = true;
    this.lobbyGroup.add(upperRim);

    const runeMat = new THREE.MeshBasicMaterial({
      color: 0xffb74d,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rune = new THREE.Mesh(new THREE.RingGeometry(1.22, 1.38, 48), runeMat);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.05;
    this.lobbyRuneRing = rune;
    this.lobbyGroup.add(rune);

    // Forest meadow surrounding the shrine clearing
    const meadow = new THREE.Mesh(
      new THREE.CircleGeometry(28, 36),
      new THREE.MeshStandardMaterial({ color: 0x1d4226, roughness: 0.95 })
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -0.35;
    meadow.receiveShadow = true;
    this.lobbyGroup.add(meadow);

    // Ring of background trees & two glowing stone lanterns
    const treeGeo = new THREE.CylinderGeometry(0.24, 0.38, 6.5, 8);
    const canopyGeo = new THREE.ConeGeometry(2.0, 4.4, 7);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x245c34, roughness: 0.88 });

    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const dist = 7.2 + (i % 3) * 2.4;
      // Leave camera front view clear (+Z)
      if (Math.cos(ang - Math.PI / 2) > 0.72) continue;

      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;

      const trunk = new THREE.Mesh(treeGeo, this.trunkMat);
      trunk.position.set(x, 2.9, z);
      trunk.castShadow = true;
      this.lobbyGroup.add(trunk);

      const canopy1 = new THREE.Mesh(canopyGeo, foliageMat);
      canopy1.position.set(x, 5.2, z);
      canopy1.castShadow = true;
      this.lobbyGroup.add(canopy1);

      const canopy2 = new THREE.Mesh(canopyGeo, foliageMat);
      canopy2.scale.setScalar(0.75);
      canopy2.position.set(x, 7.2, z);
      this.lobbyGroup.add(canopy2);
    }

    for (const side of [-2.6, 2.6]) {
      const lantern = this.createStoneLantern('#ffae42');
      lantern.position.set(side, -0.35, -2.2);
      this.lobbyGroup.add(lantern);
    }
  }

  private createStoneLantern(glowHex: string): THREE.Group {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x525759, roughness: 0.9 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: glowHex,
      emissive: glowHex,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.35, 0.32), stoneMat);
    post.position.y = 0.68;
    post.castShadow = true;
    g.add(post);

    const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), glowMat);
    chamber.position.y = 1.52;
    g.add(chamber);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.36, 4), stoneMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.9;
    roof.castShadow = true;
    g.add(roof);

    return g;
  }

  setMode(mode: 'lobby' | 'run'): void {
    this.lobbyGroup.visible = mode === 'lobby';
    this.runGroup.visible = mode === 'run';
  }

  buildLevel(level: LevelConfig, plan: LevelSpawnPlan, highQuality: boolean): void {
    this.clearRunGroup();

    const biome = level.biome;
    this.trailTex?.dispose();
    this.trailTex = createForestTrailTexture(biome.groundTint, biome.grassTint);
    this.trailTex.repeat.set(1, 1);

    // Build trail segments leaving physical gaps at chasms
    const chasms = plan.obstacles
      .filter((o) => o.kind === 'chasm')
      .sort((a, b) => b.z - a.z); // descending z (from 0 toward -distance)

    const trailMat = new THREE.MeshStandardMaterial({
      map: this.trailTex,
      roughness: 0.92,
    });
    const sideGrassMat = new THREE.MeshStandardMaterial({
      color: biome.grassTint,
      roughness: 0.95,
    });

    const trackWidth = LANE_WIDTH * 3.45;
    const startZ = 14;
    const endZ = -(level.distanceMeters + 40);

    let cursorZ = startZ;
    const segments: { zStart: number; zEnd: number }[] = [];
    for (const ch of chasms) {
      const gapFront = ch.z + ch.depth * 0.5;
      const gapBack = ch.z - ch.depth * 0.5;
      if (cursorZ > gapFront) {
        segments.push({ zStart: cursorZ, zEnd: gapFront });
      }
      cursorZ = gapBack;
    }
    if (cursorZ > endZ) {
      segments.push({ zStart: cursorZ, zEnd: endZ });
    }

    for (const seg of segments) {
      const len = seg.zStart - seg.zEnd;
      if (len <= 0.1) continue;
      const midZ = (seg.zStart + seg.zEnd) * 0.5;
      const segTex = this.trailTex.clone();
      segTex.needsUpdate = true;
      segTex.repeat.set(1, Math.max(1, len / 10));

      const geo = new THREE.BoxGeometry(trackWidth, 0.5, len);
      const mat = new THREE.MeshStandardMaterial({ map: segTex, roughness: 0.92 });
      const slab = new THREE.Mesh(geo, mat);
      slab.position.set(0, -0.25, midZ);
      slab.receiveShadow = true;
      this.runGroup.add(slab);
    }

    // Side forest floor banks extending wide so horizon feels lush
    const totalLen = startZ - endZ;
    const midTotalZ = (startZ + endZ) * 0.5;
    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(new THREE.PlaneGeometry(46, totalLen), sideGrassMat);
      bank.rotation.x = -Math.PI / 2;
      bank.position.set(side * (trackWidth * 0.5 + 23), -0.05, midTotalZ);
      bank.receiveShadow = true;
      this.runGroup.add(bank);
    }

    // Instanced flanking forest trees & rocks for high FPS on Android
    this.buildInstancedForest(level.distanceMeters, biome, trackWidth, highQuality);

    // Finish Torii Shrine Gate at -distanceMeters
    const shrine = this.buildToriiGate(biome.lanternGlow);
    shrine.position.set(0, 0, -level.distanceMeters);
    this.runGroup.add(shrine);

    // Spawn obstacles, coins, powerups
    for (const spec of plan.obstacles) {
      const mesh = this.createObstacleMesh(spec, biome);
      this.runGroup.add(mesh);
      this.obstacles.push({
        spec,
        mesh,
        currentX: LANES[spec.laneIndex],
        hit: false,
      });
    }

    const goldMat = new THREE.MeshStandardMaterial({
      map: this.goldCoinTex,
      roughness: 0.25,
      metalness: 0.72,
      emissive: 0x553400,
      emissiveIntensity: 0.35,
    });
    const chakraMat = new THREE.MeshStandardMaterial({
      map: this.chakraCoinTex,
      roughness: 0.18,
      metalness: 0.65,
      emissive: 0x0b75b8,
      emissiveIntensity: 0.85,
    });

    for (const c of plan.coins) {
      const mesh = new THREE.Mesh(this.coinGeo, c.isChakra ? chakraMat : goldMat);
      mesh.position.set(c.x, c.y, c.z);
      if (c.isChakra) mesh.scale.setScalar(1.22);
      mesh.castShadow = highQuality;
      this.runGroup.add(mesh);
      this.coins.push({
        x: c.x,
        y: c.y,
        z: c.z,
        value: c.value,
        isChakra: c.isChakra,
        mesh,
        collected: false,
        magnetized: false,
      });
    }

    for (const p of plan.powerups) {
      const mesh = this.createPowerupMesh(p.kind);
      mesh.position.set(p.x, p.y, p.z);
      this.runGroup.add(mesh);
      this.powerups.push({
        kind: p.kind,
        x: p.x,
        y: p.y,
        z: p.z,
        mesh,
        collected: false,
      });
    }

    // Floating forest fireflies / pollen particles
    this.buildFireflies(level.distanceMeters, biome, highQuality);
    trailMat.dispose();
  }

  private buildInstancedForest(
    distanceMeters: number,
    biome: BiomePalette,
    trackWidth: number,
    highQuality: boolean
  ): void {
    const rows = Math.floor(distanceMeters / 7.5);
    const treeCount = rows * 4;

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 7.5, 7);
    const canopyGeo = new THREE.ConeGeometry(2.3, 5.2, 7);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: biome.foliageTint,
      roughness: 0.88,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, this.trunkMat, treeCount);
    const canopiesLow = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    const canopiesHigh = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    trunks.castShadow = highQuality;
    canopiesLow.castShadow = highQuality;

    const dummy = new THREE.Object3D();
    let idx = 0;

    for (let r = 0; r < rows; r++) {
      const z = 8 - r * 7.5;
      for (const side of [-1, 1]) {
        for (let layer = 0; layer < 2; layer++) {
          const jitter = Math.sin(r * 13.7 + side * 4.1 + layer * 9.3);
          const x = side * (trackWidth * 0.5 + 2.5 + layer * 4.2 + Math.abs(jitter) * 2.2);
          const scale = 0.85 + Math.abs(jitter) * 0.55;

          dummy.position.set(x, 3.6 * scale, z + jitter * 1.6);
          dummy.scale.set(scale, scale, scale);
          dummy.rotation.y = jitter * Math.PI;
          dummy.updateMatrix();
          trunks.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(x, 6.2 * scale, z + jitter * 1.6);
          dummy.scale.set(scale, scale, scale);
          dummy.updateMatrix();
          canopiesLow.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(x, 8.6 * scale, z + jitter * 1.6);
          dummy.scale.set(scale * 0.72, scale * 0.78, scale * 0.72);
          dummy.updateMatrix();
          canopiesHigh.setMatrixAt(idx, dummy.matrix);

          idx++;
        }
      }
    }

    this.runGroup.add(trunks, canopiesLow, canopiesHigh);

    // Roadside stone lanterns every 45m
    for (let m = 30; m < distanceMeters - 20; m += 45) {
      const side = (m / 45) % 2 === 0 ? -1 : 1;
      const lantern = this.createStoneLantern(biome.lanternGlow);
      lantern.position.set(side * (trackWidth * 0.5 + 0.9), 0, -m);
      this.runGroup.add(lantern);
    }
  }

  private buildToriiGate(glowHex: string): THREE.Group {
    const g = new THREE.Group();
    const vermilion = new THREE.MeshStandardMaterial({ color: 0xb82921, roughness: 0.55 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.7 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: glowHex,
      emissiveIntensity: 0.8,
      metalness: 0.7,
      roughness: 0.25,
    });

    for (const sx of [-3.6, 3.6]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 5.4, 12), vermilion);
      pillar.position.set(sx, 2.7, 0);
      pillar.castShadow = true;
      g.add(pillar);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.55, 12), darkTrim);
      base.position.set(sx, 0.28, 0);
      g.add(base);
    }

    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.42, 0.65), darkTrim);
    kasagi.position.set(0, 5.35, 0);
    g.add(kasagi);

    const nuki = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.34, 0.45), vermilion);
    nuki.position.set(0, 4.4, 0);
    g.add(nuki);

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.5), goldMat);
    plaque.position.set(0, 4.85, 0);
    g.add(plaque);

    return g;
  }

  private createObstacleMesh(spec: SpawnedObstacleSpec, biome: BiomePalette): THREE.Object3D {
    const g = new THREE.Group();
    const x = LANES[spec.laneIndex];
    g.position.set(x, 0, spec.z);

    if (spec.kind === 'log') {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.45, spec.width, 10),
        this.trunkMat
      );
      log.rotation.z = Math.PI / 2;
      log.position.y = 0.43;
      log.castShadow = true;
      g.add(log);

      const moss = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width * 0.7, 0.16, 0.45),
        new THREE.MeshStandardMaterial({ color: biome.grassTint, roughness: 0.9 })
      );
      moss.position.y = 0.82;
      g.add(moss);
    } else if (spec.kind === 'spikes') {
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0x3b261d, roughness: 0.75 });
      const tipMat = new THREE.MeshStandardMaterial({
        color: 0xd94b3d,
        emissive: 0x59120c,
        emissiveIntensity: 0.5,
      });
      for (const ox of [-0.55, 0, 0.55]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 6), spikeMat);
        cone.position.set(ox, 0.48, 0);
        cone.castShadow = true;
        g.add(cone);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 6), tipMat);
        tip.position.set(ox, 0.86, 0);
        g.add(tip);
      }
    } else if (spec.kind === 'branch') {
      // Side wooden posts + high overhanging log/beam (clear space underneath for sliding!)
      const postMat = this.trunkMat;
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 7), postMat);
      postL.position.set(-1.02, 1.25, 0);
      const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 7), postMat);
      postR.position.set(1.02, 1.25, 0);
      g.add(postL, postR);

      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.65, 0.7), postMat);
      beam.position.y = 1.72;
      beam.castShadow = true;
      g.add(beam);

      const warning = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.14, 0.74),
        new THREE.MeshStandardMaterial({
          color: 0xff9f1c,
          emissive: 0x8c4400,
          emissiveIntensity: 0.55,
        })
      );
      warning.position.y = 1.38;
      g.add(warning);
    } else if (spec.kind === 'boulder') {
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x5b615e, roughness: 0.92 });
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.12, 1), rockMat);
      rock.scale.set(0.88, 1.15, 0.88);
      rock.position.y = 1.05;
      rock.castShadow = true;
      g.add(rock);

      const mossCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.75, 10, 8),
        new THREE.MeshStandardMaterial({ color: biome.grassTint, roughness: 0.95 })
      );
      mossCap.scale.set(1.1, 0.45, 1.0);
      mossCap.position.y = 1.85;
      g.add(mossCap);
    } else if (spec.kind === 'roller') {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.6, 12),
        this.trunkMat
      );
      roller.rotation.z = Math.PI / 2;
      roller.position.y = 0.46;
      roller.castShadow = true;
      g.add(roller);

      const bandMat = new THREE.MeshStandardMaterial({
        color: 0xe63946,
        emissive: 0x7a121b,
        emissiveIntensity: 0.6,
      });
      for (const ox of [-0.55, 0, 0.55]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.06, 6, 14), bandMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(ox, 0.46, 0);
        g.add(ring);
      }
    } else if (spec.kind === 'chasm') {
      // Dark pit warning markers on broken bridge edges
      const plankMat = new THREE.MeshStandardMaterial({ color: 0x473020, roughness: 0.9 });
      const warnMat = new THREE.MeshStandardMaterial({
        color: 0xffb703,
        emissive: 0x7a4f00,
        emissiveIntensity: 0.5,
      });
      for (const zEdge of [spec.depth * 0.5 - 0.15, -spec.depth * 0.5 + 0.15]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.2, 0.3), plankMat);
        beam.position.set(0, -0.02, zEdge);
        g.add(beam);
      }
      for (const sx of [-LANE_WIDTH * 1.45, LANE_WIDTH * 1.45]) {
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.22), warnMat);
        marker.position.set(sx, 0.32, spec.depth * 0.5 - 0.15);
        g.add(marker);
      }
    }

    return g;
  }

  private createPowerupMesh(kind: PowerupKind): THREE.Group {
    const g = new THREE.Group();
    const colorMap: Record<PowerupKind, number> = {
      magnet: 0xffb703,
      shield: 0x4cc9f0,
      multiplier: 0xc77dff,
    };
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: colorMap[kind],
        emissive: colorMap[kind],
        emissiveIntensity: 0.9,
        roughness: 0.15,
        metalness: 0.4,
      })
    );
    g.add(core);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.045, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })
    );
    g.add(halo);
    return g;
  }

  private buildFireflies(distanceMeters: number, biome: BiomePalette, highQuality: boolean): void {
    const count = highQuality ? 220 : 100;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.6 + Math.random() * 4.5;
      positions[i * 3 + 2] = 6 - Math.random() * (distanceMeters + 20);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: biome.isNight ? 0x72efdd : 0xfff3b0,
      size: biome.isNight ? 0.38 : 0.26,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(geo, mat);
    this.runGroup.add(this.fireflies);
  }

  spawnCoinBurst(x: number, y: number, z: number, colorHex: number): void {
    const count = 12;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      const ang = (i / count) * Math.PI * 2;
      velocities[i * 3] = Math.cos(ang) * (1.8 + Math.random() * 1.4);
      velocities[i * 3 + 1] = 1.5 + Math.random() * 2.5;
      velocities[i * 3 + 2] = Math.sin(ang) * (1.8 + Math.random() * 1.4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: colorHex,
      size: 0.34,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.runGroup.add(points);
    this.burstParticles.push({ points, velocities, life: 0, maxLife: 0.42 });
  }

  updateVisuals(dt: number, elapsed: number, playerX: number, playerY: number, playerZ: number, magnetRadius: number): void {
    if (this.lobbyGroup.visible && this.lobbyRuneRing) {
      this.lobbyRuneRing.rotation.z = elapsed * 0.4;
      const mat = this.lobbyRuneRing.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.5 + Math.sin(elapsed * 2.4) * 0.2;
    }

    if (!this.runGroup.visible) return;

    // Spin & magnetize coins
    for (const c of this.coins) {
      if (c.collected) continue;
      c.mesh.rotation.y = elapsed * 3.4 + c.z * 0.15;
      c.mesh.position.y = c.y + Math.sin(elapsed * 4.2 + c.z) * 0.08;

      if (magnetRadius > 0) {
        const dx = playerX - c.x;
        const dy = playerY + 0.9 - c.y;
        const dz = playerZ - c.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < magnetRadius * magnetRadius) {
          c.magnetized = true;
        }
      }
      if (c.magnetized) {
        const pull = Math.min(1, dt * 13);
        c.x += (playerX - c.x) * pull;
        c.y += (playerY + 0.9 - c.y) * pull;
        c.z += (playerZ - c.z) * pull;
        c.mesh.position.set(c.x, c.y, c.z);
      }
    }

    // Spin powerups
    for (const p of this.powerups) {
      if (p.collected) continue;
      p.mesh.rotation.y = elapsed * 2.5;
      p.mesh.position.y = p.y + Math.sin(elapsed * 3.8 + p.z) * 0.14;
    }

    // Update moving spiked rollers
    for (const obs of this.obstacles) {
      if (obs.spec.kind === 'roller') {
        const phase = (obs.spec.movePhase ?? 0) + elapsed * (obs.spec.moveSpeed ?? 1.8);
        obs.currentX = Math.sin(phase) * LANE_WIDTH;
        obs.mesh.position.x = obs.currentX;
        obs.mesh.rotation.x -= dt * 6;
      }
    }

    // Update burst particles
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const b = this.burstParticles[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.runGroup.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        this.burstParticles.splice(i, 1);
        continue;
      }
      const posAttr = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let j = 0; j < posAttr.count; j++) {
        posAttr.setXYZ(
          j,
          posAttr.getX(j) + b.velocities[j * 3] * dt,
          posAttr.getY(j) + b.velocities[j * 3 + 1] * dt,
          posAttr.getZ(j) + b.velocities[j * 3 + 2] * dt
        );
        b.velocities[j * 3 + 1] -= 9.5 * dt;
      }
      posAttr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = 1 - b.life / b.maxLife;
    }

    if (this.fireflies) {
      this.fireflies.position.y = Math.sin(elapsed * 1.4) * 0.18;
    }
  }

  private clearRunGroup(): void {
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    this.burstParticles = [];
    this.fireflies = null;

    while (this.runGroup.children.length > 0) {
      const child = this.runGroup.children[0];
      this.runGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry && (obj as THREE.Mesh).geometry !== this.coinGeo) {
          // Dispose dynamically created geometries safely
          const geo = (obj as THREE.Mesh).geometry;
          if (geo.type !== 'CylinderGeometry' && geo.type !== 'ConeGeometry') {
            geo.dispose();
          }
        }
      });
    }
  }
}

export function isObstacleFatalOrHit(
  kind: ObstacleKind,
  playerY: number,
  isSliding: boolean
): boolean {
  if (kind === 'log' || kind === 'spikes' || kind === 'roller') {
    return playerY < 0.78;
  }
  if (kind === 'branch') {
    // Must slide (height < 1.15) to pass cleanly underneath!
    return !isSliding && playerY < 1.85;
  }
  if (kind === 'boulder') {
    return playerY < 2.1;
  }
  if (kind === 'chasm') {
    return playerY < 0.24;
  }
  return true;
}
