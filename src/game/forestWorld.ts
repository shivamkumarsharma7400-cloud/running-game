import * as THREE from 'three';
import type { BiomePalette, ObstacleKind, PowerupKind } from '../types/game';
import {
  createBarkTexture,
  createCoinFaceTexture,
  createForestTrailTexture,
  createSoftGlowTexture,
} from './textures';
import { ZONES } from './levels';
import {
  LANES,
  LANE_WIDTH,
  generateChunkSpawns,
  type SpawnedObstacleSpec,
} from './spawner';

export const CHUNK_LENGTH = 30;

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

interface ForestChunk {
  index: number;
  group: THREE.Group;
  obstacles: ActiveObstacle[];
  coins: ActiveCoin[];
  powerups: ActivePowerup[];
}

export class ForestWorld {
  public readonly group = new THREE.Group();
  public readonly lobbyGroup = new THREE.Group();
  public readonly runGroup = new THREE.Group();

  private chunks = new Map<number, ForestChunk>();

  private readonly barkTex = createBarkTexture();
  private readonly goldCoinTex = createCoinFaceTexture(false);
  private readonly chakraCoinTex = createCoinFaceTexture(true);
  private readonly glowTex = createSoftGlowTexture();
  private readonly trailTex = createForestTrailTexture('#4f3f30', '#2b5b34');

  // Shared biome-reactive materials (smoothly interpolated during infinite run)
  private readonly trailMat: THREE.MeshStandardMaterial;
  private readonly grassMat: THREE.MeshStandardMaterial;
  private readonly foliageMat: THREE.MeshStandardMaterial;
  private readonly foliageAccentMat: THREE.MeshStandardMaterial;
  private readonly bambooMat: THREE.MeshStandardMaterial;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly trunkMat: THREE.MeshStandardMaterial;
  private readonly goldCoinMat: THREE.MeshStandardMaterial;
  private readonly chakraCoinMat: THREE.MeshStandardMaterial;

  // Shared geometries
  private readonly coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 18);
  private readonly trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 7.6, 8);
  private readonly cedarTierGeo = new THREE.ConeGeometry(2.1, 3.6, 8);
  private readonly broadleafGeo = new THREE.DodecahedronGeometry(1.75, 1);
  private readonly bambooGeo = new THREE.CylinderGeometry(0.085, 0.11, 7.2, 6);
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
  private readonly postGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.95, 6);

  // Sky Dome & Particles
  private readonly skyUniforms = {
    uTopColor: { value: new THREE.Color('#244b48') },
    uBottomColor: { value: new THREE.Color('#a7cbb0') },
  };
  private readonly skyDome: THREE.Mesh;
  private fireflies: THREE.Points | null = null;
  private lobbyFireflies: THREE.Points | null = null;
  private lobbyRuneRing: THREE.Mesh | null = null;

  private burstParticles: {
    points: THREE.Points;
    velocities: Float32Array;
    life: number;
    maxLife: number;
  }[] = [];

  constructor() {
    this.coinGeo.rotateX(Math.PI / 2);
    this.trailTex.repeat.set(1, 3);

    this.trailMat = new THREE.MeshStandardMaterial({
      map: this.trailTex,
      roughness: 0.92,
    });
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0x2b5b34,
      roughness: 0.95,
    });
    this.foliageMat = new THREE.MeshStandardMaterial({
      color: 0x265c36,
      roughness: 0.88,
    });
    this.foliageAccentMat = new THREE.MeshStandardMaterial({
      color: 0x397c48,
      roughness: 0.85,
    });
    this.bambooMat = new THREE.MeshStandardMaterial({
      color: 0x3c8a4b,
      roughness: 0.65,
    });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xffb347,
      emissiveIntensity: 1.75,
      roughness: 0.25,
    });
    this.trunkMat = new THREE.MeshStandardMaterial({
      map: this.barkTex,
      roughness: 0.92,
    });
    this.goldCoinMat = new THREE.MeshStandardMaterial({
      map: this.goldCoinTex,
      roughness: 0.22,
      metalness: 0.72,
      emissive: 0x5c3800,
      emissiveIntensity: 0.35,
    });
    this.chakraCoinMat = new THREE.MeshStandardMaterial({
      map: this.chakraCoinTex,
      roughness: 0.16,
      metalness: 0.65,
      emissive: 0x0b75b8,
      emissiveIntensity: 0.9,
    });

    // Atmospheric Sky Gradient Dome
    const skyGeo = new THREE.SphereGeometry(155, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uBottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y * 1.35 + 0.12, 0.0, 1.0);
          vec3 col = mix(uBottomColor, uTopColor, pow(h, 0.75));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(this.skyDome);

    this.group.add(this.lobbyGroup);
    this.group.add(this.runGroup);

    this.buildLobbyClearing();
    this.buildRunFireflies();
  }

  private buildLobbyClearing(): void {
    // Mossy stone shrine deck
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x333b37, roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4d5752, roughness: 0.72 });

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.05, 0.34, 32), stoneMat);
    pedestal.position.y = -0.17;
    pedestal.receiveShadow = true;
    this.lobbyGroup.add(pedestal);

    const upperRim = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.54, 0.1, 32), trimMat);
    upperRim.position.y = -0.02;
    upperRim.receiveShadow = true;
    this.lobbyGroup.add(upperRim);

    const runeMat = new THREE.MeshBasicMaterial({
      color: 0xffc864,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rune = new THREE.Mesh(new THREE.RingGeometry(1.24, 1.34, 48), runeMat);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.045;
    this.lobbyRuneRing = rune;
    this.lobbyGroup.add(rune);

    const meadow = new THREE.Mesh(
      new THREE.CircleGeometry(36, 36),
      this.grassMat
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -0.34;
    meadow.receiveShadow = true;
    this.lobbyGroup.add(meadow);

    // Organic background grove (pushed nicely back so Tanjiro stands unobstructed)
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      // Clear front camera arc (+Z)
      if (Math.sin(ang) > 0.32 && Math.abs(Math.cos(ang)) < 0.88) continue;
      const dist = 7.8 + (i % 4) * 2.6;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;

      if (i % 3 === 0) {
        const cluster = this.createBambooCluster(1.0 + (i % 2) * 0.2);
        cluster.position.set(x, -0.34, z);
        this.lobbyGroup.add(cluster);
      } else {
        const tree = this.createOrganicTree(i % 2 === 0 ? 'cedar' : 'broadleaf', 0.9 + (i % 3) * 0.18, true);
        tree.position.set(x, -0.34, z);
        tree.rotation.y = i * 1.1;
        this.lobbyGroup.add(tree);
      }
    }

    for (const [lx, lz] of [
      [-2.5, -2.1],
      [2.5, -2.1],
    ]) {
      const lantern = this.createStoneLantern();
      lantern.position.set(lx, -0.34, lz);
      this.lobbyGroup.add(lantern);
    }

    // Gentle floating lobby fireflies
    const count = 75;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 11;
      pos[i * 3 + 1] = 0.4 + Math.random() * 3.6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 9 - 1.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: 0xffe49e,
      size: 0.24,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lobbyFireflies = new THREE.Points(geo, mat);
    this.lobbyGroup.add(this.lobbyFireflies);
  }

  private createOrganicTree(
    style: 'cedar' | 'broadleaf',
    scale: number,
    castShadow: boolean
  ): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
    trunk.position.y = 3.6;
    trunk.castShadow = castShadow;
    g.add(trunk);

    if (style === 'cedar') {
      const tiers = [
        { y: 4.2, s: 1.05, r: 0.1, mat: this.foliageMat },
        { y: 5.9, s: 0.85, r: 0.9, mat: this.foliageAccentMat },
        { y: 7.4, s: 0.62, r: 1.7, mat: this.foliageMat },
      ];
      for (const t of tiers) {
        const cone = new THREE.Mesh(this.cedarTierGeo, t.mat);
        cone.position.y = t.y;
        cone.scale.set(t.s, t.s * 0.95, t.s * 0.92);
        cone.rotation.y = t.r;
        cone.rotation.z = (t.r - 0.8) * 0.04;
        cone.castShadow = castShadow;
        g.add(cone);
      }
    } else {
      const blobs = [
        { x: 0, y: 6.7, z: 0, s: 1.25, mat: this.foliageMat },
        { x: 0.95, y: 5.9, z: 0.45, s: 0.85, mat: this.foliageAccentMat },
        { x: -0.85, y: 6.1, z: -0.4, s: 0.9, mat: this.foliageAccentMat },
      ];
      for (const b of blobs) {
        const crown = new THREE.Mesh(this.broadleafGeo, b.mat);
        crown.position.set(b.x, b.y, b.z);
        crown.scale.setScalar(b.s);
        crown.castShadow = castShadow;
        g.add(crown);
      }
    }

    g.scale.setScalar(scale);
    return g;
  }

  private createBambooCluster(scale: number): THREE.Group {
    const g = new THREE.Group();
    const offsets = [
      [0, 0],
      [0.32, 0.22],
      [-0.28, 0.18],
    ];
    offsets.forEach(([ox, oz], idx) => {
      const stalk = new THREE.Mesh(this.bambooGeo, this.bambooMat);
      stalk.position.set(ox, 3.5, oz);
      stalk.rotation.z = (idx - 1) * 0.05;
      stalk.rotation.x = (idx % 2 === 0 ? 1 : -1) * 0.03;
      g.add(stalk);
    });
    g.scale.setScalar(scale);
    return g;
  }

  private createStoneLantern(): THREE.Group {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x525759, roughness: 0.9 });

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.35, 0.32), stoneMat);
    post.position.y = 0.68;
    post.castShadow = true;
    g.add(post);

    const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), this.lanternGlowMat);
    chamber.position.y = 1.52;
    g.add(chamber);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.36, 4), stoneMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.9;
    roof.castShadow = true;
    g.add(roof);

    return g;
  }

  private buildRunFireflies(): void {
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.5 + Math.random() * 4.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: 0xfff3b0,
      size: 0.28,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(geo, mat);
    this.runGroup.add(this.fireflies);
  }

  setMode(mode: 'lobby' | 'run'): void {
    this.lobbyGroup.visible = mode === 'lobby';
    this.runGroup.visible = mode === 'run';
  }

  resetInfiniteTrack(highQuality: boolean): void {
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.clearBursts();

    // Build initial chunks (-1 behind camera .. +6 ahead)
    for (let idx = -1; idx <= 6; idx++) {
      this.spawnChunk(idx, highQuality);
    }
  }

  ensureChunksAround(playerZ: number, highQuality: boolean): void {
    const currentChunk = Math.max(0, Math.floor(Math.abs(playerZ) / CHUNK_LENGTH));
    const minKeep = currentChunk - 1;
    const maxKeep = currentChunk + 6;

    for (const [idx, chunk] of this.chunks) {
      if (idx < minKeep) {
        this.disposeChunk(chunk);
        this.chunks.delete(idx);
      }
    }

    for (let idx = minKeep; idx <= maxKeep; idx++) {
      if (!this.chunks.has(idx)) {
        this.spawnChunk(idx, highQuality);
      }
    }
  }

  private spawnChunk(chunkIndex: number, highQuality: boolean): void {
    const group = new THREE.Group();
    const zStart = -chunkIndex * CHUNK_LENGTH;
    const zEnd = zStart - CHUNK_LENGTH;
    const trackWidth = LANE_WIDTH * 3.45;

    // Behind-camera buffer chunk (-1) has plain safe ground + trees
    if (chunkIndex < 0) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(trackWidth, 0.5, CHUNK_LENGTH), this.trailMat);
      slab.position.set(0, -0.25, (zStart + zEnd) * 0.5);
      slab.receiveShadow = true;
      group.add(slab);
      this.populateChunkFoliage(group, chunkIndex, zStart, trackWidth, highQuality);
      this.runGroup.add(group);
      this.chunks.set(chunkIndex, { index: chunkIndex, group, obstacles: [], coins: [], powerups: [] });
      return;
    }

    const plan = generateChunkSpawns(chunkIndex, CHUNK_LENGTH);

    // Trail slab(s) with chasm cutout if present
    const chasm = plan.obstacles.find((o) => o.kind === 'chasm');
    if (chasm) {
      const gapFront = chasm.z + chasm.depth * 0.5;
      const gapBack = chasm.z - chasm.depth * 0.5;
      const len1 = zStart - gapFront;
      const len2 = gapBack - zEnd;
      if (len1 > 0.1) {
        const s1 = new THREE.Mesh(new THREE.BoxGeometry(trackWidth, 0.5, len1), this.trailMat);
        s1.position.set(0, -0.25, (zStart + gapFront) * 0.5);
        s1.receiveShadow = true;
        group.add(s1);
      }
      if (len2 > 0.1) {
        const s2 = new THREE.Mesh(new THREE.BoxGeometry(trackWidth, 0.5, len2), this.trailMat);
        s2.position.set(0, -0.25, (gapBack + zEnd) * 0.5);
        s2.receiveShadow = true;
        group.add(s2);
      }
    } else {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(trackWidth, 0.5, CHUNK_LENGTH), this.trailMat);
      slab.position.set(0, -0.25, (zStart + zEnd) * 0.5);
      slab.receiveShadow = true;
      group.add(slab);
    }

    // Side forest floor banks
    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(new THREE.PlaneGeometry(48, CHUNK_LENGTH), this.grassMat);
      bank.rotation.x = -Math.PI / 2;
      bank.position.set(side * (trackWidth * 0.5 + 24), -0.04, (zStart + zEnd) * 0.5);
      bank.receiveShadow = true;
      group.add(bank);
    }

    this.populateChunkFoliage(group, chunkIndex, zStart, trackWidth, highQuality);

    // Spawn a grand Torii Shrine Gate when crossing a Zone start boundary
    const metersStart = chunkIndex * CHUNK_LENGTH;
    const metersEnd = metersStart + CHUNK_LENGTH;
    const crossedZone = ZONES.find(
      (z) => z.startMeters > 0 && z.startMeters >= metersStart && z.startMeters < metersEnd
    );
    if (crossedZone) {
      const gate = this.buildToriiGate();
      gate.position.set(0, 0, -crossedZone.startMeters);
      group.add(gate);
    }

    const activeObstacles: ActiveObstacle[] = [];
    for (const spec of plan.obstacles) {
      const mesh = this.createObstacleMesh(spec);
      group.add(mesh);
      activeObstacles.push({
        spec,
        mesh,
        currentX: LANES[spec.laneIndex],
        hit: false,
      });
    }

    const activeCoins: ActiveCoin[] = [];
    for (const c of plan.coins) {
      const mesh = new THREE.Mesh(this.coinGeo, c.isChakra ? this.chakraCoinMat : this.goldCoinMat);
      mesh.position.set(c.x, c.y, c.z);
      if (c.isChakra) mesh.scale.setScalar(1.22);
      mesh.castShadow = highQuality;
      group.add(mesh);
      activeCoins.push({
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

    const activePowerups: ActivePowerup[] = [];
    for (const p of plan.powerups) {
      const mesh = this.createPowerupMesh(p.kind);
      mesh.position.set(p.x, p.y, p.z);
      group.add(mesh);
      activePowerups.push({
        kind: p.kind,
        x: p.x,
        y: p.y,
        z: p.z,
        mesh,
        collected: false,
      });
    }

    this.runGroup.add(group);
    this.chunks.set(chunkIndex, {
      index: chunkIndex,
      group,
      obstacles: activeObstacles,
      coins: activeCoins,
      powerups: activePowerups,
    });
  }

  private populateChunkFoliage(
    group: THREE.Group,
    chunkIndex: number,
    zStart: number,
    trackWidth: number,
    highQuality: boolean
  ): void {
    // Organic staggered trees, bamboo clusters, roadside wooden posts, and mossy rocks
    for (let r = 0; r < 4; r++) {
      const z = zStart - 3.5 - r * 7.5;
      for (const side of [-1, 1]) {
        const seed = Math.sin(chunkIndex * 31.7 + r * 11.3 + side * 5.9);
        const xBase = side * (trackWidth * 0.5 + 2.4 + Math.abs(seed) * 2.5);
        const scale = 0.85 + Math.abs(seed) * 0.45;

        if ((chunkIndex + r) % 4 === 0 && side === 1) {
          const bamboo = this.createBambooCluster(scale);
          bamboo.position.set(xBase, 0, z + seed * 1.4);
          group.add(bamboo);
        } else {
          const style = (chunkIndex + r + (side > 0 ? 1 : 0)) % 3 === 0 ? 'broadleaf' : 'cedar';
          const tree = this.createOrganicTree(style, scale, highQuality);
          tree.position.set(xBase, 0, z + seed * 1.6);
          tree.rotation.y = seed * Math.PI;
          group.add(tree);
        }

        // Far depth tree layer
        const farTree = this.createOrganicTree('cedar', 1.15 + Math.abs(seed) * 0.4, false);
        farTree.position.set(side * (trackWidth * 0.5 + 7.2 + Math.abs(seed) * 3.5), 0, z - seed * 2);
        farTree.rotation.y = seed * 2.5;
        group.add(farTree);

        // Trailside wooden boundary posts & mossy rocks
        const post = new THREE.Mesh(this.postGeo, this.trunkMat);
        post.position.set(side * (trackWidth * 0.5 + 0.25), 0.46, z);
        group.add(post);

        if (r % 2 === 1) {
          const rock = new THREE.Mesh(this.rockGeo, this.grassMat);
          rock.position.set(side * (trackWidth * 0.5 + 0.9), 0.22, z - 2.1);
          rock.scale.set(1.1, 0.65, 0.9);
          rock.rotation.y = seed * 2;
          group.add(rock);
        }
      }
    }

    // One glowing stone lantern per chunk alternating sides
    const lSide = chunkIndex % 2 === 0 ? -1 : 1;
    const lantern = this.createStoneLantern();
    lantern.position.set(lSide * (trackWidth * 0.5 + 0.95), 0, zStart - CHUNK_LENGTH * 0.5);
    group.add(lantern);
  }

  private buildToriiGate(): THREE.Group {
    const g = new THREE.Group();
    const vermilion = new THREE.MeshStandardMaterial({ color: 0xb82921, roughness: 0.55 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.7 });

    for (const sx of [-3.7, 3.7]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 5.4, 12), vermilion);
      pillar.position.set(sx, 2.7, 0);
      pillar.castShadow = true;
      g.add(pillar);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.55, 12), darkTrim);
      base.position.set(sx, 0.28, 0);
      g.add(base);
    }

    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.42, 0.65), darkTrim);
    kasagi.position.set(0, 5.35, 0);
    g.add(kasagi);

    const nuki = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.34, 0.45), vermilion);
    nuki.position.set(0, 4.4, 0);
    g.add(nuki);

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.92, 0.5), this.lanternGlowMat);
    plaque.position.set(0, 4.85, 0);
    g.add(plaque);

    return g;
  }

  private createObstacleMesh(spec: SpawnedObstacleSpec): THREE.Object3D {
    const g = new THREE.Group();
    g.position.set(LANES[spec.laneIndex], 0, spec.z);

    if (spec.kind === 'log') {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.45, spec.width, 10),
        this.trunkMat
      );
      log.rotation.z = Math.PI / 2;
      log.position.y = 0.43;
      log.castShadow = true;
      g.add(log);

      const moss = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.7, 0.14, 0.42), this.grassMat);
      moss.position.y = 0.82;
      g.add(moss);
    } else if (spec.kind === 'spikes') {
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0x3b261d, roughness: 0.75 });
      const tipMat = new THREE.MeshStandardMaterial({
        color: 0xd94b3d,
        emissive: 0x59120c,
        emissiveIntensity: 0.55,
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
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 7), this.trunkMat);
      postL.position.set(-1.02, 1.25, 0);
      const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 7), this.trunkMat);
      postR.position.set(1.02, 1.25, 0);
      g.add(postL, postR);

      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.65, 0.7), this.trunkMat);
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

      const mossCap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), this.grassMat);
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
        emissiveIntensity: 0.65,
      });
      for (const ox of [-0.55, 0, 0.55]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.06, 6, 14), bandMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(ox, 0.46, 0);
        g.add(ring);
      }
    } else if (spec.kind === 'chasm') {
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

  blendBiomeColors(target: BiomePalette, dt: number): void {
    const t = Math.min(1, dt * 1.8);
    this.skyUniforms.uTopColor.value.lerp(new THREE.Color(target.skyTop), t);
    this.skyUniforms.uBottomColor.value.lerp(new THREE.Color(target.skyBottom), t);
    this.grassMat.color.lerp(new THREE.Color(target.grassTint), t);
    this.foliageMat.color.lerp(new THREE.Color(target.foliageTint), t);
    this.foliageAccentMat.color.lerp(new THREE.Color(target.foliageAccent), t);
    this.lanternGlowMat.color.lerp(new THREE.Color(target.lanternGlow), t);
    this.lanternGlowMat.emissive.lerp(new THREE.Color(target.lanternGlow), t);
    if (this.fireflies) {
      const fm = this.fireflies.material as THREE.PointsMaterial;
      fm.color.lerp(new THREE.Color(target.isNight ? 0x72efdd : 0xfff3b0), t);
    }
  }

  getActiveObstacles(): ActiveObstacle[] {
    const out: ActiveObstacle[] = [];
    for (const chunk of this.chunks.values()) {
      for (const o of chunk.obstacles) out.push(o);
    }
    return out;
  }

  getActiveCoins(): ActiveCoin[] {
    const out: ActiveCoin[] = [];
    for (const chunk of this.chunks.values()) {
      for (const c of chunk.coins) out.push(c);
    }
    return out;
  }

  getActivePowerups(): ActivePowerup[] {
    const out: ActivePowerup[] = [];
    for (const chunk of this.chunks.values()) {
      for (const p of chunk.powerups) out.push(p);
    }
    return out;
  }

  spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 10,
    additive = true
  ): void {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = x + (Math.random() - 0.5) * 0.25;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      const ang = (i / count) * Math.PI * 2;
      velocities[i * 3] = Math.cos(ang) * (additive ? 1.6 + Math.random() * 1.4 : 0.7);
      velocities[i * 3 + 1] = additive ? 1.4 + Math.random() * 2.2 : 0.65 + Math.random() * 0.6;
      velocities[i * 3 + 2] = Math.sin(ang) * (additive ? 1.6 + Math.random() * 1.4 : 0.7);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: colorHex,
      size: additive ? 0.32 : 0.22,
      transparent: true,
      opacity: additive ? 1 : 0.45,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.runGroup.add(points);
    this.burstParticles.push({
      points,
      velocities,
      life: 0,
      maxLife: additive ? 0.42 : 0.3,
    });
  }

  updateVisuals(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    magnetRadius: number
  ): void {
    this.skyDome.position.set(playerX, 0, playerZ);

    if (this.lobbyGroup.visible) {
      if (this.lobbyRuneRing) {
        this.lobbyRuneRing.rotation.z = elapsed * 0.35;
        (this.lobbyRuneRing.material as THREE.MeshBasicMaterial).opacity =
          0.45 + Math.sin(elapsed * 2.2) * 0.18;
      }
      if (this.lobbyFireflies) {
        this.lobbyFireflies.position.y = Math.sin(elapsed * 1.3) * 0.16;
      }
    }

    if (!this.runGroup.visible) return;

    for (const chunk of this.chunks.values()) {
      for (const c of chunk.coins) {
        if (c.collected) continue;
        c.mesh.rotation.y = elapsed * 3.5 + c.z * 0.15;
        c.mesh.position.y = c.y + Math.sin(elapsed * 4.2 + c.z) * 0.08;

        if (magnetRadius > 0) {
          const dx = playerX - c.x;
          const dy = playerY + 0.9 - c.y;
          const dz = playerZ - c.z;
          if (dx * dx + dy * dy + dz * dz < magnetRadius * magnetRadius) {
            c.magnetized = true;
          }
        }
        if (c.magnetized) {
          const pull = Math.min(1, dt * 14);
          c.x += (playerX - c.x) * pull;
          c.y += (playerY + 0.9 - c.y) * pull;
          c.z += (playerZ - c.z) * pull;
          c.mesh.position.set(c.x, c.y, c.z);
        }
      }

      for (const p of chunk.powerups) {
        if (p.collected) continue;
        p.mesh.rotation.y = elapsed * 2.6;
        p.mesh.position.y = p.y + Math.sin(elapsed * 3.8 + p.z) * 0.14;
      }

      for (const obs of chunk.obstacles) {
        if (obs.spec.kind === 'roller') {
          const phase = (obs.spec.movePhase ?? 0) + elapsed * (obs.spec.moveSpeed ?? 1.8);
          obs.currentX = Math.sin(phase) * LANE_WIDTH;
          obs.mesh.position.x = obs.currentX;
          obs.mesh.rotation.x -= dt * 6;
        }
      }
    }

    if (this.fireflies) {
      this.fireflies.position.z = playerZ - 35;
      this.fireflies.position.y = Math.sin(elapsed * 1.4) * 0.18;
    }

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
  }

  private clearBursts(): void {
    for (const b of this.burstParticles) {
      this.runGroup.remove(b.points);
      b.points.geometry.dispose();
      (b.points.material as THREE.Material).dispose();
    }
    this.burstParticles = [];
  }

  private disposeChunk(chunk: ForestChunk): void {
    this.runGroup.remove(chunk.group);
    chunk.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (
        mesh.geometry &&
        mesh.geometry !== this.coinGeo &&
        mesh.geometry !== this.trunkGeo &&
        mesh.geometry !== this.cedarTierGeo &&
        mesh.geometry !== this.broadleafGeo &&
        mesh.geometry !== this.bambooGeo &&
        mesh.geometry !== this.rockGeo &&
        mesh.geometry !== this.postGeo
      ) {
        mesh.geometry.dispose();
      }
    });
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
