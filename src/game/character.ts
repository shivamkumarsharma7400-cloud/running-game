import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CharacterAnimState, CharacterId } from '../types/game';
import { getCharacterConfig } from './levels';

interface LoadedRig {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<CharacterAnimState, THREE.AnimationAction>;
}

export class HeroCharacter {
  public readonly root = new THREE.Group();
  private readonly modelGroup = new THREE.Group();
  private readonly shieldMesh: THREE.Mesh;
  private readonly magnetRing: THREE.Mesh;

  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<CharacterId, LoadedRig>();
  private readonly inflight = new Map<CharacterId, Promise<LoadedRig>>();

  private activeId: CharacterId = 'tanjiro';
  private activeRig: LoadedRig | null = null;
  private currentState: CharacterAnimState = 'Idle';

  constructor() {
    this.root.add(this.modelGroup);

    const shieldGeo = new THREE.SphereGeometry(1.15, 24, 18);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x56d8ff,
      emissive: 0x2673ff,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.28,
      roughness: 0.15,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.y = 0.95;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    const ringGeo = new THREE.RingGeometry(0.7, 0.92, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.magnetRing = new THREE.Mesh(ringGeo, ringMat);
    this.magnetRing.position.y = 0.04;
    this.magnetRing.visible = false;
    this.root.add(this.magnetRing);
  }

  getActiveId(): CharacterId {
    return this.activeId;
  }

  async load(id: CharacterId, onProgress?: (pct: number) => void): Promise<void> {
    this.activeId = id;
    const rig = await this.ensureRigLoaded(id, onProgress);
    if (this.activeId !== id) return;
    this.activateRig(rig);
  }

  preload(id: CharacterId): void {
    if (!this.cache.has(id) && !this.inflight.has(id)) {
      void this.ensureRigLoaded(id).catch(() => {});
    }
  }

  private async ensureRigLoaded(
    id: CharacterId,
    onProgress?: (pct: number) => void
  ): Promise<LoadedRig> {
    const existing = this.cache.get(id);
    if (existing) return existing;

    const pending = this.inflight.get(id);
    if (pending) return pending;

    const cfg = getCharacterConfig(id);
    const promise = new Promise<LoadedRig>((resolve, reject) => {
      this.loader.load(
        cfg.modelPath,
        (gltf) => {
          const scene = gltf.scene;
          scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.frustumCulled = false;
            }
          });

          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          box.getSize(size);
          const targetHeight = 1.82;
          const scale = size.y > 0.01 ? targetHeight / size.y : 0.5;
          scene.scale.setScalar(scale);

          scene.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(scene);
          scene.position.y -= scaledBox.min.y;
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          scene.position.x -= center.x;
          scene.position.z -= center.z;

          const wrapper = new THREE.Group();
          wrapper.add(scene);
          wrapper.visible = false;
          this.modelGroup.add(wrapper);

          const mixer = new THREE.AnimationMixer(scene);
          const actions = new Map<CharacterAnimState, THREE.AnimationAction>();
          const clipNames: CharacterAnimState[] = ['Idle', 'Run', 'Jump', 'Slide', 'Victory'];

          for (const clip of gltf.animations) {
            const matched = clipNames.find((n) =>
              clip.name.toLowerCase().includes(n.toLowerCase())
            );
            if (matched) {
              const action = mixer.clipAction(clip);
              action.setLoop(THREE.LoopRepeat, Infinity);
              actions.set(matched, action);
            }
          }

          const rig: LoadedRig = { group: wrapper, mixer, actions };
          this.cache.set(id, rig);
          this.inflight.delete(id);
          resolve(rig);
        },
        (evt) => {
          if (evt.total > 0 && onProgress) {
            onProgress(Math.min(1, evt.loaded / evt.total));
          }
        },
        (err) => {
          this.inflight.delete(id);
          reject(err);
        }
      );
    });

    this.inflight.set(id, promise);
    return promise;
  }

  private activateRig(rig: LoadedRig): void {
    for (const cached of this.cache.values()) {
      cached.group.visible = false;
    }
    this.activeRig = rig;
    rig.group.visible = true;
    this.play(this.currentState, true);
  }

  play(state: CharacterAnimState, immediate = false): void {
    if (this.currentState === state && !immediate) return;
    const rig = this.activeRig;
    const prev = rig?.actions.get(this.currentState);
    const next = rig?.actions.get(state) ?? rig?.actions.get('Idle');
    this.currentState = state;

    if (!next) return;
    next.reset();
    next.enabled = true;
    next.timeScale = state === 'Run' ? 1.35 : 1.0;

    if (immediate || !prev || prev === next) {
      prev?.stop();
      next.play();
    } else {
      next.play();
      prev.crossFadeTo(next, 0.14, true);
    }
  }

  setFacing(radiansY: number): void {
    this.modelGroup.rotation.y = radiansY;
  }

  setLean(tiltZ: number): void {
    this.modelGroup.rotation.z = tiltZ;
  }

  setRunSpeedScale(speedFactor: number): void {
    const runAct = this.activeRig?.actions.get('Run');
    if (runAct && this.currentState === 'Run') {
      runAct.timeScale = 1.2 + speedFactor * 0.45;
    }
  }

  setPowerupVisuals(shieldActive: boolean, magnetActive: boolean, elapsed: number): void {
    this.shieldMesh.visible = shieldActive;
    if (shieldActive) {
      const pulse = 1 + Math.sin(elapsed * 6) * 0.04;
      this.shieldMesh.scale.setScalar(pulse);
      this.shieldMesh.rotation.y = elapsed * 1.4;
    }

    this.magnetRing.visible = magnetActive;
    if (magnetActive) {
      const s = 1 + Math.sin(elapsed * 8) * 0.12;
      this.magnetRing.scale.setScalar(s);
    }
  }

  update(dt: number): void {
    if (this.activeRig) {
      this.activeRig.mixer.update(dt);
    }
  }
}
