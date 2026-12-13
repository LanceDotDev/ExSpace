import * as THREE from 'three';

export interface ProceduralTextureSet {
  hullAlbedo: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Industrial Spacecraft Hull Plating Albedo
  const hullCanvas = document.createElement('canvas');
  hullCanvas.width = 512;
  hullCanvas.height = 512;
  const ctx = hullCanvas.getContext('2d')!;

  ctx.fillStyle = '#475161';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed armor variation
  for (let i = 0; i < 420; i++) {
    const y = (i * 19) % 512;
    const alpha = 0.03 + ((i * 7) % 10) * 0.005;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(10,15,24,${alpha})`;
    ctx.fillRect(0, y, 512, 2);
  }

  // Armor panel grid seams
  ctx.strokeStyle = '#252c38';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Secondary bevel highlight along panel edges
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
  ctx.lineWidth = 1.5;
  for (let x = 4; x < 512; x += 128) {
    for (let y = 4; y < 512; y += 128) {
      ctx.strokeRect(x, y, 120, 120);
      // Corner rivets
      ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.fillRect(x + 6, y + 6, 3, 3);
      ctx.fillRect(x + 111, y + 6, 3, 3);
      ctx.fillRect(x + 6, y + 111, 3, 3);
      ctx.fillRect(x + 111, y + 111, 3, 3);
    }
  }

  // Subtle hazard stripe accent on one edge
  ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
  ctx.fillRect(10, 244, 108, 6);

  const hullAlbedo = new THREE.CanvasTexture(hullCanvas);
  hullAlbedo.colorSpace = THREE.SRGBColorSpace;
  hullAlbedo.wrapS = THREE.RepeatWrapping;
  hullAlbedo.wrapT = THREE.RepeatWrapping;
  hullAlbedo.anisotropy = maxAnisotropy;

  // 2. Matching Bump / Micro-relief Texture (linear space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 4;
  for (let x = 0; x <= 512; x += 128) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 512);
    bCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(512, y);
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
