import * as THREE from 'three';

export interface ProceduralTextureSet {
  hullAlbedo: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Crisp Blueprint Slate-Grey Hull Armor Plating (1024x1024)
  const size = 1024;
  const hullCanvas = document.createElement('canvas');
  hullCanvas.width = size;
  hullCanvas.height = size;
  const ctx = hullCanvas.getContext('2d')!;

  ctx.fillStyle = '#6c7788';
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal panel variation per armor plate (matching blueprint slate panels)
  const step = 256;
  const panelShades = ['#697586', '#727e90', '#636f80', '#778395'];
  let idx = 0;
  for (let gx = 0; gx < size; gx += step) {
    for (let gy = 0; gy < size; gy += step) {
      ctx.fillStyle = panelShades[idx % panelShades.length];
      ctx.fillRect(gx, gy, step, step);
      idx++;
    }
  }

  // Fine brushed directional grain
  for (let i = 0; i < 650; i++) {
    const y = (i * 23) % size;
    const alpha = 0.02 + ((i * 11) % 7) * 0.004;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(12,18,28,${alpha})`;
    ctx.fillRect(0, y, size, 2);
  }

  // Primary & secondary recessed panel seams
  ctx.strokeStyle = '#252d3a';
  ctx.lineWidth = 4;
  for (let p = 0; p <= size; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  ctx.strokeStyle = '#333d4d';
  ctx.lineWidth = 2;
  for (let p = 128; p < size; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Bevel edge highlights & corner fastener rivets
  for (let gx = 0; gx < size; gx += 128) {
    for (let gy = 0; gy < size; gy += 128) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 4, gy + 4, 120, 120);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.fillRect(gx + 9, gy + 9, 4, 4);
      ctx.fillRect(gx + 115, gy + 9, 4, 4);
      ctx.fillRect(gx + 9, gy + 115, 4, 4);
      ctx.fillRect(gx + 115, gy + 115, 4, 4);
    }
  }

  const hullAlbedo = new THREE.CanvasTexture(hullCanvas);
  hullAlbedo.colorSpace = THREE.SRGBColorSpace;
  hullAlbedo.wrapS = THREE.RepeatWrapping;
  hullAlbedo.wrapT = THREE.RepeatWrapping;
  hullAlbedo.anisotropy = maxAnisotropy;

  // 2. Matching Bump / Micro-relief Texture (linear space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  bCtx.strokeStyle = '#181818';
  bCtx.lineWidth = 6;
  for (let p = 0; p <= size; p += step) {
    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(size, p);
    bCtx.stroke();
  }
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 3;
  for (let p = 128; p < size; p += step) {
    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(size, p);
    bCtx.stroke();
  }

  const hullBump = new THREE.CanvasTexture(bumpCanvas);
  hullBump.colorSpace = THREE.NoColorSpace;
  hullBump.wrapS = THREE.RepeatWrapping;
  hullBump.wrapT = THREE.RepeatWrapping;
  hullBump.anisotropy = maxAnisotropy;

  // 3. Radial Soft Thruster / Star Glow Sprite
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const grad = gCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(180,235,255,0.85)');
  grad.addColorStop(0.65, 'rgba(56,189,248,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  gCtx.fillStyle = grad;
  gCtx.fillRect(0, 0, 128, 128);

  const glowSprite = new THREE.CanvasTexture(glowCanvas);
  glowSprite.colorSpace = THREE.SRGBColorSpace;

  return {
    hullAlbedo,
    hullBump,
    glowSprite,
    dispose: () => {
      hullAlbedo.dispose();
      hullBump.dispose();
      glowSprite.dispose();
    },
  };
}
