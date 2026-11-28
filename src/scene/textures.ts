import * as THREE from 'three';
import { TableSurfaceId } from '../types/puzzle';

const surfaceTextureCache = new Map<TableSurfaceId, THREE.CanvasTexture>();
let backingTextureCache: THREE.CanvasTexture | null = null;

/**
 * Generates crisp procedural CanvasTextures for tabletop surfaces so there are
 * zero external network asset dependencies and instant load times.
 */
export function getTableSurfaceTexture(surface: TableSurfaceId): THREE.CanvasTexture {
  const existing = surfaceTextureCache.get(surface);
  if (existing) return existing;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (surface === 'oak') {
    // Warm honey-oak wooden planks with realistic organic grain
    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(0, 0, size, size);

    const plankCount = 6;
    const plankH = size / plankCount;
    const tones = ['#8f623e', '#845736', '#966945', '#7e5232', '#8c603d', '#865938'];

    for (let p = 0; p < plankCount; p++) {
      const y0 = p * plankH;
      ctx.fillStyle = tones[p % tones.length];
      ctx.fillRect(0, y0, size, plankH);

      // Grain streaks
      for (let i = 0; i < 140; i++) {
        const gy = y0 + (i / 140) * plankH;
        const alpha = 0.04 + ((i * 37 + p * 19) % 10) * 0.008;
        ctx.strokeStyle = i % 2 === 0 ? `rgba(42, 22, 10, ${alpha})` : `rgba(218, 175, 128, ${alpha * 0.7})`;
        ctx.lineWidth = 1 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 0; x <= size; x += 64) {
          const wave = Math.sin(x * 0.008 + p * 2.1 + i * 0.25) * 4.5;
          ctx.lineTo(x, gy + wave);
        }
        ctx.stroke();
      }

      // Plank seam
      ctx.fillStyle = 'rgba(35, 18, 8, 0.42)';
      ctx.fillRect(0, y0, size, 2.5);
    }
  } else if (surface === 'felt') {
    // Cozy deep forest-teal puzzle felt mat with soft woven fibers
    ctx.fillStyle = '#1f4239';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 18000; i++) {
      const x = (i * 193) % size;
      const y = (i * 571 + Math.floor(i / 200) * 17) % size;
      const len = 4 + (i % 7);
      const ang = (i * 1.7) % (Math.PI * 2);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(8,22,18,0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  } else {
    // Soft warm Carrara white marble with subtle grey-gold veining
    ctx.fillStyle = '#e7e4df';
    ctx.fillRect(0, 0, size, size);

    // Subtle cloud mottling
    for (let i = 0; i < 45; i++) {
      const cx = (i * 223) % size;
      const cy = (i * 389) % size;
      const rad = 110 + (i % 5) * 55;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
      g.addColorStop(0, 'rgba(180, 174, 166, 0.14)');
      g.addColorStop(1, 'rgba(231, 228, 223, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Delicate veins
    for (let v = 0; v < 14; v++) {
      ctx.strokeStyle = v % 3 === 0 ? 'rgba(130, 125, 118, 0.22)' : 'rgba(165, 152, 134, 0.16)';
      ctx.lineWidth = 1.2 + (v % 3) * 0.9;
      ctx.beginPath();
      let vx = (v * 97) % size;
      let vy = 0;
      ctx.moveTo(vx, vy);
      for (let step = 0; step < 32; step++) {
        vy += size / 32;
        vx += Math.sin(step * 0.65 + v * 1.4) * 26 + Math.cos(step * 1.3 + v) * 10;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  surfaceTextureCache.set(surface, tex);
  return tex;
}

/**
 * Generates a subtle matte blue-grey puzzle cardboard backing texture so
 * face-down pieces are immediately distinguishable from face-up pieces.
 */
export function getCardboardBackingTexture(): THREE.CanvasTexture {
  if (backingTextureCache) return backingTextureCache;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, size, size);

  // Subtle geometric diamond watermark pattern
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.08)';
  ctx.lineWidth = 1.5;
  const step = 32;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + step / 2, y + 4);
      ctx.lineTo(x + step - 4, y + step / 2);
      ctx.lineTo(x + step / 2, y + step - 4);
      ctx.lineTo(x + 4, y + step / 2);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Recycled cardboard speckle
  for (let i = 0; i < 600; i++) {
    const sx = (i * 97) % size;
    const sy = (i * 173) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15, 23, 42, 0.14)' : 'rgba(241, 245, 249, 0.07)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  backingTextureCache = tex;
  return tex;
}
