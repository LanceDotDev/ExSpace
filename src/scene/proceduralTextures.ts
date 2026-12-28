import * as THREE from 'three';

export interface ProceduralTextureSet {
  hullAlbedo: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  weaponAlbedo: THREE.CanvasTexture;
  weaponBump: THREE.CanvasTexture;
  driveAlbedo: THREE.CanvasTexture;
  driveBump: THREE.CanvasTexture;
  tankAlbedo: THREE.CanvasTexture;
  tankBump: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHullTextures(maxAnisotropy: number) {
  const size = 1024;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  // Base industrial slate armor matching blueprint sheets
  ctx.fillStyle = '#6d798a';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Varied interlocking armor plate shades (non-uniform blueprint panel layout)
  const step = 256;
  const shades = ['#687485', '#768294', '#616d7e', '#7b8799', '#6e7a8c', '#5f6a7b'];
  let idx = 0;
  for (let gx = 0; gx < size; gx += step) {
    for (let gy = 0; gy < size; gy += step) {
      ctx.fillStyle = shades[(idx * 3 + (gx / step)) % shades.length];
      ctx.fillRect(gx, gy, step, step);
      idx++;

      // Subtle sub-plates with slight height offset in bump map
      const inset = 22;
      ctx.fillStyle = 'rgba(20, 28, 40, 0.08)';
      ctx.fillRect(gx + inset, gy + inset, step - inset * 2, step - inset * 2);
      bCtx.fillStyle = '#929292';
      bCtx.fillRect(gx + inset, gy + inset, step - inset * 2, step - inset * 2);

      // Chamfer inner panel border highlight (top-left light, bottom-right shadow)
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 5, gy + 5, step - 10, step - 10);
      ctx.strokeStyle = 'rgba(15, 23, 36, 0.28)';
      ctx.strokeRect(gx + 8, gy + 8, step - 16, step - 16);
    }
  }

  // Fine directional brushed alloy streaks & subtle micrometeoroid scuffing
  for (let i = 0; i < 900; i++) {
    const y = (i * 29) % size;
    const x = (i * 97) % size;
    const len = 80 + ((i * 53) % 320);
    const alpha = 0.018 + ((i * 13) % 7) * 0.005;
    ctx.fillStyle = i % 2 === 0 ? `rgba(241,245,249,${alpha})` : `rgba(10,16,26,${alpha * 1.25})`;
    ctx.fillRect(x, y, len, 1.5);
  }

  // Subtle vertical grime/AO gradients near major bulkhead seams
  for (let p = 0; p < size; p += step) {
    const gH = ctx.createLinearGradient(0, p, 0, p + 26);
    gH.addColorStop(0, 'rgba(15, 23, 36, 0.26)');
    gH.addColorStop(1, 'rgba(15, 23, 36, 0)');
    ctx.fillStyle = gH;
    ctx.fillRect(0, p, size, 26);

    const gV = ctx.createLinearGradient(p, 0, p + 22, 0);
    gV.addColorStop(0, 'rgba(15, 23, 36, 0.18)');
    gV.addColorStop(1, 'rgba(15, 23, 36, 0)');
    ctx.fillStyle = gV;
    ctx.fillRect(p, 0, 22, size);
  }

  // Recessed armored inspection hatches & louvered vent strips
  const drawHatch = (hx: number, hy: number, hw: number, hh: number) => {
    ctx.fillStyle = '#566273';
    ctx.fillRect(hx, hy, hw, hh);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(hx, hy, hw, hh);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx + 3, hy + 3, hw - 6, hh - 6);
    // Corner rivets
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(hx + 6, hy + 6, 4, 4);
    ctx.fillRect(hx + hw - 10, hy + 6, 4, 4);
    ctx.fillRect(hx + 6, hy + hh - 10, 4, 4);
    ctx.fillRect(hx + hw - 10, hy + hh - 10, 4, 4);

    bCtx.strokeStyle = '#161616';
    bCtx.lineWidth = 5;
    bCtx.strokeRect(hx, hy, hw, hh);
    bCtx.fillStyle = '#a0a0a0';
    bCtx.fillRect(hx + 6, hy + 6, 5, 5);
    bCtx.fillRect(hx + hw - 11, hy + 6, 5, 5);
    bCtx.fillRect(hx + 6, hy + hh - 11, 5, 5);
    bCtx.fillRect(hx + hw - 11, hy + hh - 11, 5, 5);
  };

  drawHatch(46, 54, 108, 72);
  drawHatch(556, 308, 128, 76);
  drawHatch(300, 792, 118, 86);
  drawHatch(810, 560, 124, 68);

  // Subtle recessed panel seams + rivets across 128px grid
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  bCtx.strokeStyle = '#151515';
  bCtx.lineWidth = 7;
  for (let p = 0; p <= size; p += step) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(p, 0); bCtx.lineTo(p, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, p); bCtx.lineTo(size, p); bCtx.stroke();
  }

  ctx.strokeStyle = '#313c4d';
  ctx.lineWidth = 2;
  bCtx.strokeStyle = '#363636';
  bCtx.lineWidth = 3;
  for (let p = 128; p < size; p += step) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(p, 0); bCtx.lineTo(p, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, p); bCtx.lineTo(size, p); bCtx.stroke();
  }

  // Fastener rivet rows around plate edges
  for (let gx = 0; gx < size; gx += 128) {
    for (let gy = 0; gy < size; gy += 128) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
      bCtx.fillStyle = '#c2c2c2';
      for (const ox of [10, 44, 84, 114]) {
        ctx.fillRect(gx + ox, gy + 10, 3.5, 3.5);
        ctx.fillRect(gx + ox, gy + 114, 3.5, 3.5);
        bCtx.fillRect(gx + ox, gy + 10, 4, 4);
        bCtx.fillRect(gx + ox, gy + 114, 4, 4);
      }
    }
  }

  // Faint blueprint industrial warning stencil accents & lock tabs
  ctx.fillStyle = 'rgba(217, 119, 6, 0.58)';
  ctx.fillRect(28, 224, 52, 8);
  ctx.fillRect(540, 480, 62, 8);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('A-02', 164, 96);
  ctx.fillText('LOCK', 694, 352);
  ctx.fillText('NO STEP', 822, 650);

  return {
    hullAlbedo: configureTexture(albedo, true, maxAnisotropy),
    hullBump: configureTexture(bump, false, maxAnisotropy),
  };
}

function createWeaponTextures(maxAnisotropy: number) {
  const size = 512;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  // Darker gunmetal alloy matching Rotary PDC / Gatling Dome blueprints
  ctx.fillStyle = '#4a5565';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Armored quadrant panels with recessed bolt wells
  const step = 128;
  const shades = ['#475262', '#525e70', '#414b59', '#576376'];
  for (let gx = 0; gx < size; gx += step) {
    for (let gy = 0; gy < size; gy += step) {
      ctx.fillStyle = shades[((gx + gy) / step) % shades.length];
      ctx.fillRect(gx, gy, step, step);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 3, gy + 3, step - 6, step - 6);
      ctx.strokeStyle = '#18202c';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx, gy, step, step);

      bCtx.strokeStyle = '#1a1a1a';
      bCtx.lineWidth = 4;
      bCtx.strokeRect(gx, gy, step, step);

      // Corner socket bolts
      ctx.fillStyle = '#94a3b8';
      bCtx.fillStyle = '#c8c8c8';
      for (const [bx, by] of [[9, 9], [115, 9], [9, 115], [115, 115]]) {
        ctx.beginPath();
        ctx.arc(gx + bx, gy + by, 3.2, 0, Math.PI * 2);
        ctx.fill();
        bCtx.beginPath();
        bCtx.arc(gx + bx, gy + by, 3.6, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Louvered cooling radiator slots (seen on back of Rotary PDC & sides of Gatling Dome)
  for (let vy = 152; vy < 236; vy += 11) {
    ctx.fillStyle = '#1c2430';
    ctx.fillRect(148, vy, 88, 5);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
    ctx.fillRect(148, vy + 5, 88, 1.5);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(148, vy, 88, 6);
  }
  for (let vy = 280; vy < 364; vy += 11) {
    ctx.fillStyle = '#1c2430';
    ctx.fillRect(276, vy, 88, 5);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(276, vy, 88, 6);
  }

  // Subtle metallic wear streaks along edges
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % size;
    const y = (i * 37) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(226,232,240,0.035)' : 'rgba(10,14,22,0.05)';
    ctx.fillRect(x, y, 42 + (i % 60), 1.5);
  }

  // Faint amber breech alignment tick marks
  ctx.fillStyle = 'rgba(217, 119, 6, 0.72)';
  ctx.fillRect(24, 110, 26, 6);
  ctx.fillRect(408, 366, 26, 6);

  return {
    weaponAlbedo: configureTexture(albedo, true, maxAnisotropy),
    weaponBump: configureTexture(bump, false, maxAnisotropy),
  };
}

function createDriveTextures(maxAnisotropy: number) {
  const size = 512;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  // Dark heat-treated titanium-tungsten base
  ctx.fillStyle = '#2e3847';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Horizontal thermal expansion ribs & manifold baffle bands
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#3a4658' : '#26303d';
    ctx.fillRect(0, y, size, 16);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.fillRect(0, y, size, 2);
    ctx.fillStyle = 'rgba(5, 8, 15, 0.45)';
    ctx.fillRect(0, y + 16, size, 3);

    bCtx.fillStyle = y % 64 === 0 ? '#a8a8a8' : '#585858';
    bCtx.fillRect(0, y, size, 16);
    bCtx.fillStyle = '#1f1f1f';
    bCtx.fillRect(0, y + 16, size, 3);
  }

  // Vertical structural reinforcing strakes
  for (let x = 0; x < size; x += 128) {
    ctx.fillStyle = 'rgba(15, 23, 36, 0.35)';
    ctx.fillRect(x, 0, 12, size);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.18)';
    ctx.fillRect(x + 12, 0, 2, size);
    bCtx.fillStyle = '#bcbcbc';
    bCtx.fillRect(x, 0, 12, size);
  }

  // Subtle plasma heat-bluing soot gradient along nozzle skirt band
  const soot = ctx.createLinearGradient(0, size * 0.55, 0, size);
  soot.addColorStop(0, 'rgba(30, 58, 138, 0)');
  soot.addColorStop(0.6, 'rgba(30, 41, 59, 0.25)');
  soot.addColorStop(1, 'rgba(12, 16, 26, 0.58)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, size * 0.55, size, size * 0.45);

  return {
    driveAlbedo: configureTexture(albedo, true, maxAnisotropy),
    driveBump: configureTexture(bump, false, maxAnisotropy),
  };
}

function createTankTextures(maxAnisotropy: number) {
  const size = 512;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  // Cryo silver insulation shell
  ctx.fillStyle = '#c0cad8';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Welded equatorial straps and ribbed cryogenic foil bands
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = '#a4b1c2';
    ctx.fillRect(0, y, size, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(0, y + 8, size, 3);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.28)';
    ctx.fillRect(0, y - 2, size, 2);

    bCtx.fillStyle = '#c2c2c2';
    bCtx.fillRect(0, y, size, 8);
    bCtx.fillStyle = '#2c2c2c';
    bCtx.fillRect(0, y - 2, size, 2);
  }
  for (let x = 0; x < size; x += 128) {
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 3;
    bCtx.beginPath(); bCtx.moveTo(x, 0); bCtx.lineTo(x, size); bCtx.stroke();
  }

  return {
    tankAlbedo: configureTexture(albedo, true, maxAnisotropy),
    tankBump: configureTexture(bump, false, maxAnisotropy),
  };
}

function createHazardStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c97a16';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#1f2630';
  const stripeW = 32;
  for (let i = -size; i < size * 2; i += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripeW, 0);
    ctx.lineTo(i + stripeW - size, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }

  // Slight industrial weathering glaze
  ctx.fillStyle = 'rgba(15, 23, 36, 0.16)';
  ctx.fillRect(0, 0, size, size);

  return configureTexture(canvas, true, maxAnisotropy);
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const { hullAlbedo, hullBump } = createHullTextures(maxAnisotropy);
  const { weaponAlbedo, weaponBump } = createWeaponTextures(maxAnisotropy);
  const { driveAlbedo, driveBump } = createDriveTextures(maxAnisotropy);
  const { tankAlbedo, tankBump } = createTankTextures(maxAnisotropy);
  const hazardStripe = createHazardStripeTexture(maxAnisotropy);

  // Radial Soft Thruster / Star Glow Sprite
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
    weaponAlbedo,
    weaponBump,
    driveAlbedo,
    driveBump,
    tankAlbedo,
    tankBump,
    hazardStripe,
    glowSprite,
    dispose: () => {
      hullAlbedo.dispose();
      hullBump.dispose();
      weaponAlbedo.dispose();
      weaponBump.dispose();
      driveAlbedo.dispose();
      driveBump.dispose();
      tankAlbedo.dispose();
      tankBump.dispose();
      hazardStripe.dispose();
      glowSprite.dispose();
    },
  };
}
