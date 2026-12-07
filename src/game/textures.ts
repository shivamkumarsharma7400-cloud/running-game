import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createForestTrailTexture(groundHex: string, grassHex: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Outer mossy verge
  ctx.fillStyle = grassHex;
  ctx.fillRect(0, 0, 512, 512);

  // Central beaten dirt trail
  const grad = ctx.createLinearGradient(64, 0, 448, 0);
  grad.addColorStop(0, grassHex);
  grad.addColorStop(0.12, groundHex);
  grad.addColorStop(0.5, groundHex);
  grad.addColorStop(0.88, groundHex);
  grad.addColorStop(1, grassHex);
  ctx.fillStyle = grad;
  ctx.fillRect(48, 0, 416, 512);

  // Subtle lane stone / foot-worn tracks (3 lanes)
  ctx.fillStyle = 'rgba(255, 240, 210, 0.06)';
  for (const cx of [144, 256, 368]) {
    ctx.fillRect(cx - 28, 0, 56, 512);
  }

  // Organic pebbles & moss flecks
  for (let i = 0; i < 650; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * 512;
    const py = Math.abs(y) * 512;
    const r = 1.5 + (i % 4);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(0, 0, 0, 0.14)'
        : i % 3 === 1
          ? 'rgba(255, 245, 220, 0.07)'
          : 'rgba(65, 115, 65, 0.18)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBarkTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#3b281d';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(20,12,8,0.45)' : 'rgba(95,68,48,0.28)';
    ctx.fillRect(x, 0, 4, 256);
  }
  for (let i = 0; i < 120; i++) {
    const x = (i * 37) % 256;
    const y = (i * 83) % 256;
    ctx.fillStyle = 'rgba(18, 10, 6, 0.35)';
    ctx.fillRect(x, y, 3, 22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCoinFaceTexture(isChakra = false): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx - 24, cy - 24, 16, cx, cy, 124);
  if (isChakra) {
    grad.addColorStop(0, '#c8ffff');
    grad.addColorStop(0.55, '#29d8ff');
    grad.addColorStop(1, '#1c6bd6');
  } else {
    grad.addColorStop(0, '#fff6b3');
    grad.addColorStop(0.5, '#f5bc2c');
    grad.addColorStop(1, '#b8720a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Outer raised rim ring
  ctx.strokeStyle = isChakra ? '#e8ffff' : '#ffe680';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 106, 0, Math.PI * 2);
  ctx.stroke();

  // Inner embossed shinobi square / shuriken emblem
  ctx.strokeStyle = isChakra ? '#0b356e' : '#8f5204';
  ctx.lineWidth = 10;
  ctx.strokeRect(cx - 32, cy - 32, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftGlowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
