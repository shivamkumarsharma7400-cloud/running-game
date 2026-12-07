import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CharacterAnimState } from '../types/game';

export class HeroCharacter {
  public readonly root = new THREE.Group();
  private readonly modelGroup = new THREE.Group();
  private readonly shieldMesh: THREE.Mesh;
  private readonly magnetRing: THREE.Mesh;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<CharacterAnimState, THREE.AnimationAction>();
  private currentState: CharacterAnimState = 'Idle';
  private loaded = false;

  constructor() {
    this.root.add(this.modelGroup);

    // Translucent Chakra Shield aura around Sasuke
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

    // Subtle glowing ground ring for Magnet power-up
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

  async load(onProgress?: (pct: number) => void): Promise<void> {
    if (this.loaded) return;
    const loader = new GLTFLoader();

    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        loader.load(
          './models/tanjiro.glb',
          resolve,
          (evt) => {
            if (evt.total > 0 && onProgress) {
              onProgress(Math.min(1, evt.loaded / evt.total));
            }
          },
          reject
        );
      }
    );

    const scene = gltf.scene;
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // prevent skinned mesh culling during jumps/slides
      }
    });

    // Normalize Sasuke height to ~1.82 game units standing cleanly on y=0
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

    this.modelGroup.add(scene);

    // Setup skeletal animation clips exported from Blender
    this.mixer = new THREE.AnimationMixer(scene);
    const clipNames: CharacterAnimState[] = ['Idle', 'Run', 'Jump', 'Slide', 'Victory'];

    for (const clip of gltf.animations) {
      const matched = clipNames.find((n) => clip.name.toLowerCase().includes(n.toLowerCase()));
      if (matched) {
        const action = this.mixer.clipAction(clip);
        if (matched === 'Jump' || matched === 'Slide') {
          action.setLoop(THREE.LoopRepeat, Infinity);
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        this.actions.set(matched, action);
      }
    }

    this.play('Idle', true);
    this.loaded = true;
  }

  play(state: CharacterAnimState, immediate = false): void {
    if (this.currentState === state && !immediate) return;
    const prev = this.actions.get(this.currentState);
    const next = this.actions.get(state) ?? this.actions.get('Idle');
    this.currentState = state;

    if (!next) return;
    next.reset();
    next.enabled = true;
    if (state === 'Run') {
      next.timeScale = 1.35;
    } else {
      next.timeScale = 1.0;
    }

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
    const runAct = this.actions.get('Run');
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
    if (this.mixer) {
      this.mixer.update(dt);
    }
  }
}
