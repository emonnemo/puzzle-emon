export interface CropAreaPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProcessedPuzzleImage {
  blob: Blob;
  objectUrl: string;
  thumbnailDataUrl: string;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Crops the uploaded image to the selected pixel rectangle, scales to a
 * GPU-friendly maximum dimension (2048px) preserving aspect ratio, and returns
 * a crisp JPEG blob + thumbnail data URL for saved-puzzle cards.
 */
export async function renderCroppedImage(
  imageSrc: string,
  crop: CropAreaPixels,
  maxDimension = 2048
): Promise<ProcessedPuzzleImage> {
  const image = await loadImage(imageSrc);

  const scale = Math.min(1, maxDimension / Math.max(crop.width, crop.height));
  const outWidth = Math.max(64, Math.round(crop.width * scale));
  const outHeight = Math.max(64, Math.round(crop.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas context');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outWidth,
    outHeight
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode cropped puzzle image'));
      },
      'image/jpeg',
      0.92
    );
  });

  // Generate small thumbnail for resume gallery
  const thumbMax = 360;
  const thumbScale = Math.min(1, thumbMax / Math.max(outWidth, outHeight));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(32, Math.round(outWidth * thumbScale));
  thumbCanvas.height = Math.max(32, Math.round(outHeight * thumbScale));
  const thumbCtx = thumbCanvas.getContext('2d');
  if (thumbCtx) {
    thumbCtx.imageSmoothingEnabled = true;
    thumbCtx.imageSmoothingQuality = 'high';
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }

  return {
    blob,
    objectUrl: URL.createObjectURL(blob),
    thumbnailDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.8),
    width: outWidth,
    height: outHeight,
  };
}

/**
 * Generates a rich procedural cozy illustration on an HTMLCanvasElement so users
 * can test or play immediately even before uploading their own photo.
 */
export function generateStarterArtwork(variant: 'sunset' | 'botanical' | 'coastal'): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 1400;
  const ctx = canvas.getContext('2d')!;

  if (variant === 'sunset') {
    const sky = ctx.createLinearGradient(0, 0, 0, 900);
    sky.addColorStop(0, '#1f234a');
    sky.addColorStop(0.35, '#8f3b5b');
    sky.addColorStop(0.7, '#e67e51');
    sky.addColorStop(1, '#f7c873');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1400, 1400);

    // Sun glow
    const sunGrad = ctx.createRadialGradient(700, 620, 40, 700, 620, 420);
    sunGrad.addColorStop(0, '#fff7d6');
    sunGrad.addColorStop(0.35, '#ffd479');
    sunGrad.addColorStop(1, 'rgba(247,200,115,0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(700, 620, 420, 0, Math.PI * 2);
    ctx.fill();

    // Distant mountain ranges
    const drawMountain = (yBase: number, amp: number, freq: number, phase: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 1400);
      for (let x = 0; x <= 1400; x += 20) {
        const y =
          yBase -
          Math.sin(x * freq + phase) * amp -
          Math.cos(x * freq * 2.1 + phase * 1.7) * (amp * 0.45);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(1400, 1400);
      ctx.closePath();
      ctx.fill();
    };

    drawMountain(760, 140, 0.0045, 0.4, '#6d395e');
    drawMountain(860, 120, 0.006, 2.1, '#4b294d');
    drawMountain(960, 90, 0.0075, 4.2, '#2c1c3b');

    // Lake reflection
    const lake = ctx.createLinearGradient(0, 960, 0, 1400);
    lake.addColorStop(0, '#c8685c');
    lake.addColorStop(0.45, '#593259');
    lake.addColorStop(1, '#1c1733');
    ctx.fillStyle = lake;
    ctx.fillRect(0, 980, 1400, 420);

    // Shimmering water ripples
    ctx.fillStyle = 'rgba(255, 224, 150, 0.45)';
    for (let i = 0; i < 45; i++) {
      const y = 1000 + i * 9;
      const w = Math.max(40, 320 - i * 5 + Math.sin(i * 1.9) * 45);
      ctx.fillRect(700 - w / 2 + Math.sin(i) * 18, y, w, 3.5);
    }

    // Foreground pine silhouettes
    ctx.fillStyle = '#141022';
    for (let i = 0; i < 18; i++) {
      const tx = i * 85 - 20;
      const h = 160 + ((i * 73) % 180);
      const base = 1400;
      ctx.beginPath();
      ctx.moveTo(tx, base - h);
      ctx.lineTo(tx - 48, base);
      ctx.lineTo(tx + 48, base);
      ctx.closePath();
      ctx.fill();
    }

    // Floating lanterns
    for (let i = 0; i < 24; i++) {
      const lx = 120 + ((i * 179) % 1160);
      const ly = 130 + ((i * 131) % 520);
      const r = 8 + (i % 4) * 4;
      const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 3.2);
      lg.addColorStop(0, '#fff9d6');
      lg.addColorStop(0.4, 'rgba(255,190,90,0.75)');
      lg.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (variant === 'botanical') {
    const bg = ctx.createLinearGradient(0, 0, 1400, 1400);
    bg.addColorStop(0, '#132a24');
    bg.addColorStop(0.5, '#1d4037');
    bg.addColorStop(1, '#0e1f1c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1400, 1400);

    const palette = ['#e86f51', '#f4a261', '#e9c46a', '#2a9d8f', '#8ab17d', '#d95d79', '#f6e7cb'];
    // Lush overlapping botanical leaves and blooms with high local detail for great puzzling
    for (let i = 0; i < 56; i++) {
      const cx = 100 + ((i * 239) % 1200);
      const cy = 100 + ((i * 317) % 1200);
      const angle = (i * 1.13) % (Math.PI * 2);
      const rx = 55 + (i % 5) * 28;
      const ry = 22 + (i % 4) * 14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = i % 3 === 0 ? '#2f6f5e' : i % 3 === 1 ? '#458b6e' : '#1f4f42';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 231, 203, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.lineTo(rx, 0);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < 28; i++) {
      const fx = 110 + ((i * 293) % 1180);
      const fy = 110 + ((i * 197) % 1180);
      const petals = 6 + (i % 4);
      const radius = 38 + (i % 5) * 16;
      const color = palette[i % palette.length];
      ctx.save();
      ctx.translate(fx, fy);
      for (let p = 0; p < petals; p++) {
        ctx.rotate((Math.PI * 2) / petals);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(radius * 0.55, 0, radius * 0.55, radius * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#241a14';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8df8b';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Coastal Mediterranean village mosaic
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, '#1d6fa3');
    sky.addColorStop(0.6, '#5cb3db');
    sky.addColorStop(1, '#d7eef7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1400, 750);

    // Sea
    const sea = ctx.createLinearGradient(0, 740, 0, 1400);
    sea.addColorStop(0, '#1282a2');
    sea.addColorStop(0.5, '#0b5d80');
    sea.addColorStop(1, '#083c59');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 740, 1400, 660);

    // Cliffside colorful houses
    const houseColors = ['#f6ede0', '#f0a783', '#f4c977', '#e57b65', '#c8dde6', '#e9d2b5'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 7; col++) {
        const hx = 60 + col * 190 + (row % 2) * 45;
        const hy = 340 + row * 125 + Math.sin(col * 1.2) * 35;
        const hw = 145;
        const hh = 140;
        ctx.fillStyle = houseColors[(row * 7 + col) % houseColors.length];
        ctx.fillRect(hx, hy, hw, hh);
        // Terracotta roof
        ctx.fillStyle = '#b94e34';
        ctx.beginPath();
        ctx.moveTo(hx - 10, hy);
        ctx.lineTo(hx + hw / 2, hy - 38);
        ctx.lineTo(hx + hw + 10, hy);
        ctx.closePath();
        ctx.fill();
        // Blue shuttered windows
        ctx.fillStyle = '#1b4965';
        ctx.fillRect(hx + 24, hy + 30, 32, 46);
        ctx.fillRect(hx + 86, hy + 30, 32, 46);
      }
    }

    // Sailboats on the bay
    for (let i = 0; i < 6; i++) {
      const bx = 180 + i * 210;
      const by = 980 + (i % 3) * 110;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(bx, by - 95);
      ctx.lineTo(bx + 52, by - 12);
      ctx.lineTo(bx, by - 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d1495b';
      ctx.beginPath();
      ctx.moveTo(bx - 35, by - 8);
      ctx.lineTo(bx + 62, by - 8);
      ctx.lineTo(bx + 44, by + 16);
      ctx.lineTo(bx - 20, by + 16);
      ctx.closePath();
      ctx.fill();
    }
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}
