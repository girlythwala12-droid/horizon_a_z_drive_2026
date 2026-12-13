import * as THREE from 'three';

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.86)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.14)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a realistic 2:1 Equirectangular Sky + Sun + Clouds + Horizon Haze map
 * used for both scene.background AND PMREMGenerator real-world car reflections.
 */
export function createSkyEquirectTexture(isSunset: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.52);
  if (isSunset) {
    skyGrad.addColorStop(0, '#172d4d');
    skyGrad.addColorStop(0.42, '#546b9e');
    skyGrad.addColorStop(0.76, '#f59e6c');
    skyGrad.addColorStop(1, '#fde0b6');
  } else {
    skyGrad.addColorStop(0, '#16539e');
    skyGrad.addColorStop(0.38, '#3f8ad4');
    skyGrad.addColorStop(0.78, '#9fd3f6');
    skyGrad.addColorStop(1, '#e8f4fc');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.52);

  // Lower hemisphere (warm asphalt & green terrain bounce so side doors reflect the real world)
  const gndGrad = ctx.createLinearGradient(0, h * 0.5, 0, h);
  if (isSunset) {
    gndGrad.addColorStop(0, '#b58874');
    gndGrad.addColorStop(0.24, '#433d45');
    gndGrad.addColorStop(1, '#1b2028');
  } else {
    gndGrad.addColorStop(0, '#a2b7c7');
    gndGrad.addColorStop(0.18, '#415244');
    gndGrad.addColorStop(0.55, '#2b313a');
    gndGrad.addColorStop(1, '#191d24');
  }
  ctx.fillStyle = gndGrad;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);

  // Bright Sun Disc & Atmospheric Bloom aligned with directional key light
  const sunX = w * 0.68;
  const sunY = isSunset ? h * 0.40 : h * 0.24;
  const halo = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 160);
  if (isSunset) {
    halo.addColorStop(0, 'rgba(255, 252, 236, 1)');
    halo.addColorStop(0.10, 'rgba(255, 214, 138, 0.96)');
    halo.addColorStop(0.36, 'rgba(251, 146, 60, 0.48)');
    halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
  } else {
    halo.addColorStop(0, 'rgba(255, 255, 248, 1)');
    halo.addColorStop(0.07, 'rgba(255, 250, 224, 0.94)');
    halo.addColorStop(0.28, 'rgba(255, 245, 200, 0.30)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h * 0.52);

  // Multi-layered realistic cumulus clouds across the upper sky
  const cloudBanks = [
    [95, 118, 125, 28], [245, 148, 145, 34], [420, 112, 132, 26],
    [575, 158, 160, 34], [790, 124, 148, 30], [935, 152, 118, 25],
    [155, 192, 108, 20], [485, 198, 138, 22], [745, 192, 118, 20],
    [335, 174, 115, 21], [860, 188, 110, 19],
  ];
  for (const [cx, cy, rx, ry] of cloudBanks) {
    for (let puff = 0; puff < 6; puff++) {
      const px = cx + (puff - 2.5) * (rx * 0.24);
      const py = cy + Math.sin(puff * 1.7) * (ry * 0.32);
      const pr = ry * (0.9 + (puff % 3) * 0.28);
      const cg = ctx.createRadialGradient(px, py - pr * 0.25, 2, px, py, pr * 2.15);
      if (isSunset) {
        cg.addColorStop(0, 'rgba(255, 236, 214, 0.78)');
        cg.addColorStop(0.55, 'rgba(248, 172, 128, 0.36)');
        cg.addColorStop(1, 'rgba(251, 146, 60, 0)');
      } else {
        cg.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
        cg.addColorStop(0.52, 'rgba(232, 244, 255, 0.44)');
        cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 2.15, pr * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Draws realistic branching asphalt cracks onto a 2D canvas context.
 */
function paintAsphaltCracks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  crackColor: string,
  tarColor: string,
  count: number
) {
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let c = 0; c < count; c++) {
    let x = 24 + rand() * (w - 48);
    let y = rand() * h;
    let angle = rand() * Math.PI * 2;
    const steps = 10 + Math.floor(rand() * 16);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle sealed tar repair border
    ctx.strokeStyle = tarColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const pts: [number, number][] = [[x, y]];
    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 1.1;
      const len = 8 + rand() * 14;
      x += Math.cos(angle) * len;
      y += Math.sin(angle) * len;
      pts.push([x, y]);
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Fine dark crack fissure inside
    ctx.strokeStyle = crackColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    // Small fork branch
    if (pts.length > 5 && rand() > 0.35) {
      const [bx, by] = pts[Math.floor(pts.length * 0.5)];
      let ba = angle + (rand() > 0.5 ? 0.7 : -0.7);
      let fx = bx;
      let fy = by;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      for (let k = 0; k < 5; k++) {
        ba += (rand() - 0.5) * 0.8;
        fx += Math.cos(ba) * (6 + rand() * 9);
        fy += Math.sin(ba) * (6 + rand() * 9);
        ctx.lineTo(fx, fy);
      }
      ctx.stroke();
    }
  }
}

/**
 * Dark grey realistic asphalt with aggregate grain, tire wear, jagged cracks, and crisp road lines.
 */
export function createRoadTexture(
  maxAnisotropy: number,
  includeLaneLines = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep weathered dark grey tarmac
  ctx.fillStyle = '#252a32';
  ctx.fillRect(0, 0, 512, 512);

  if (includeLaneLines) {
    const laneCenters = [72, 188, 324, 440];
    for (const lx of laneCenters) {
      const tGrad = ctx.createLinearGradient(lx - 28, 0, lx + 28, 0);
      tGrad.addColorStop(0, 'rgba(18, 21, 26, 0)');
      tGrad.addColorStop(0.28, 'rgba(16, 19, 24, 0.36)');
      tGrad.addColorStop(0.5, 'rgba(18, 21, 26, 0.06)');
      tGrad.addColorStop(0.72, 'rgba(16, 19, 24, 0.36)');
      tGrad.addColorStop(1, 'rgba(18, 21, 26, 0)');
      ctx.fillStyle = tGrad;
      ctx.fillRect(lx - 28, 0, 56, 512);
    }
  }

  // Fine stone aggregate mineral speckle
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Jagged asphalt cracks & tar repair seams
  paintAsphaltCracks(ctx, 512, 512, '#0d1014', 'rgba(17, 20, 26, 0.55)', 11);

  if (includeLaneLines) {
    // Crisp outer white shoulder lines
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(14, 0, 8, 512);
    ctx.fillRect(490, 0, 8, 512);

    // Double amber-yellow center divider
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(246, 0, 6, 512);
    ctx.fillRect(260, 0, 6, 512);

    // Dashed white lane markings
    ctx.fillStyle = '#e2e8f0';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(130, y, 6, 34);
      ctx.fillRect(376, y, 6, 34);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Matching grayscale asphalt bump map (grain + crack indentations) for real sunlight relief.
 */
export function createAsphaltBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 15000; i++) {
    const v = 90 + Math.floor(Math.random() * 85);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  paintAsphaltCracks(ctx, 512, 512, '#141414', '#404040', 11);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9aa3af';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4000; i++) {
    const v = 132 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // Subtle weathered concrete stains
  for (let i = 0; i < 10; i++) {
    const grad = ctx.createRadialGradient(
      Math.random() * 256,
      Math.random() * 256,
      2,
      Math.random() * 256,
      Math.random() * 256,
      28
    );
    grad.addColorStop(0, 'rgba(65, 72, 84, 0.14)');
    grad.addColorStop(1, 'rgba(65, 72, 84, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }

  // Concrete paving slab joints
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.65)';
  ctx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSidewalkBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3600; i++) {
    const v = 120 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.strokeStyle = '#202020';
  ctx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGrassTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#386335';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 55; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 24 + Math.random() * 48;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const warm = i % 3 === 0;
    g.addColorStop(0, warm ? 'rgba(96, 130, 58, 0.38)' : 'rgba(38, 78, 40, 0.38)');
    g.addColorStop(1, 'rgba(56, 99, 53, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const gVal = 78 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${Math.floor(gVal * 0.56)}, ${gVal}, ${Math.floor(gVal * 0.50)})`;
    ctx.fillRect(x, y, 2, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBrickTexture(
  baseHex: string,
  mortarHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 512, 512);

  const baseColor = new THREE.Color(baseHex);
  const rows = 16;
  const cols = 8;
  const rowH = 512 / rows;
  const colW = 512 / cols;
  const mortar = 4;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW / 2);
    for (let c = -1; c <= cols; c++) {
      const shade = 0.82 + Math.random() * 0.34;
      const cr = Math.min(255, Math.round(baseColor.r * 255 * shade));
      const cg = Math.min(255, Math.round(baseColor.g * 255 * shade));
      const cb = Math.min(255, Math.round(baseColor.b * 255 * shade));
      const bx = c * colW + offset + mortar / 2;
      const by = r * rowH + mortar / 2;
      const bw = colW - mortar;
      const bh = rowH - mortar;
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle kilned mineral grain inside brick
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(bx + 3, by + bh - 4, bw - 6, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBrickBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#282828'; // Recessed mortar
  ctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 8;
  const rowH = 512 / rows;
  const colW = 512 / cols;
  const mortar = 4;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW / 2);
    for (let c = -1; c <= cols; c++) {
      const v = 185 + Math.floor(Math.random() * 50);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(
        c * colW + offset + mortar / 2,
        r * rowH + mortar / 2,
        colW - mortar,
        rowH - mortar
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createConcreteTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(baseHex);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4500; i++) {
    const f = 0.85 + Math.random() * 0.3;
    ctx.fillStyle = `rgb(${Math.min(255, Math.round(base.r * 255 * f))},${Math.min(255, Math.round(base.g * 255 * f))},${Math.min(255, Math.round(base.b * 255 * f))})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 2;
  for (let y = 64; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createWoodDoorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5a2812';
  ctx.fillRect(0, 0, 128, 256);

  // Vertical wood grain streaks
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 16, 6, 0.35)' : 'rgba(130, 62, 28, 0.25)';
    ctx.fillRect(Math.random() * 128, 0, 2, 256);
  }

  // Carved recessed panels
  ctx.strokeStyle = '#331407';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 20, 38, 92);
  ctx.strokeRect(72, 20, 38, 92);
  ctx.strokeRect(18, 134, 38, 98);
  ctx.strokeRect(72, 134, 38, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRoofTileTexture(tileHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(tileHex);
  ctx.fillStyle = tileHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 10;
  const cols = 10;
  const rh = 256 / rows;
  const cw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = 0.82 + Math.random() * 0.32;
      ctx.fillStyle = `rgb(${Math.min(255, Math.round(base.r * 255 * s))},${Math.min(255, Math.round(base.g * 255 * s))},${Math.min(255, Math.round(base.b * 255 * s))})`;
      ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 3);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(0, (r + 1) * rh - 2, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c402c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 460; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 2 + Math.random() * 4;
    const h = 14 + Math.random() * 40;
    ctx.fillStyle = i % 2 === 0 ? '#3a2618' : '#7a583f';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBarkBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 460; i++) {
    const v = i % 2 === 0 ? 35 : 195;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 14 + Math.random() * 40);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createLeafCanopyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#255c2a';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const angle = Math.random() * Math.PI * 2;
    const tone = Math.random();
    ctx.fillStyle =
      tone < 0.28
        ? '#1a441f'
        : tone < 0.72
          ? '#357a39'
          : '#68ad44';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Alpha-cutout feathered palm frond silhouette so coastal palm trees look lush and real.
 */
export function createPalmFrondAlphaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 512);

  // Central tapered spine stem
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 505);
  ctx.lineTo(128, 12);
  ctx.stroke();

  // Individual feathered pinnate leaflets radiating left & right
  const count = 24;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = 480 - t * 445;
    const reach = Math.sin(t * Math.PI * 0.92 + 0.15) * 110 + 18;
    for (const side of [-1, 1]) {
      ctx.fillStyle = i % 2 === 0 ? '#4d7c0f' : '#65a30d';
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * reach * 0.55, y - 24, 128 + side * reach, y - 42);
      ctx.quadraticCurveTo(128 + side * reach * 0.45, y - 8, 128, y + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBuildingFacadeTexture(
  baseHex: string,
  windowTint: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 1024);

  // Concrete aggregate texture across facade cladding
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(Math.random() * 512, Math.random() * 1024, 2, 2);
  }

  const cols = 8;
  const rows = 18;
  const padX = 14;
  const padY = 18;
  const cellW = (512 - padX * 2) / cols;
  const cellH = (1024 - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(0, padY + r * cellH - 3, 512, 6);

    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 4;
      const wy = padY + r * cellH + 5;
      const ww = cellW - 8;
      const wh = cellH - 12;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(wx - 3, wy + wh + 1, ww + 6, 3);

      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      const lit = (r * 7 + c * 11) % 3 !== 0;
      if (lit) {
        grad.addColorStop(0, windowTint);
        grad.addColorStop(0.55, '#6489a8');
        grad.addColorStop(1, '#1e293b');
      } else {
        grad.addColorStop(0, '#365573');
        grad.addColorStop(1, '#0f172a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Diagonal glass sky reflection streak
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + ww * 0.48, wy);
      ctx.lineTo(wx, wy + wh * 0.68);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(203, 213, 225, 0.36)';
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.52, ww, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFacadeBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c8c8c8'; // Raised cladding wall
  ctx.fillRect(0, 0, 512, 1024);

  const cols = 8;
  const rows = 18;
  const padX = 14;
  const padY = 18;
  const cellW = (512 - padX * 2) / cols;
  const cellH = (1024 - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#e5e5e5';
    ctx.fillRect(0, padY + r * cellH - 3, 512, 6);
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 4;
      const wy = padY + r * cellH + 5;
      const ww = cellW - 8;
      const wh = cellH - 12;
      ctx.fillStyle = '#383838'; // Recessed glass pane
      ctx.fillRect(wx, wy, ww, wh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDashboardClusterTexture(carName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 184);

  const drawDial = (cx: number, cy: number, r: number, color: string, label: string, ticks: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();

    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI * 0.78 + (i / ticks) * Math.PI * 1.44;
      const inner = r * 0.78;
      const outer = r * 0.92;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.strokeStyle = i >= ticks - 2 ? '#ef4444' : '#e2e8f0';
      ctx.lineWidth = i % 2 === 0 ? 2.5 : 1.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.56);
  };

  drawDial(110, 96, 72, '#38bdf8', 'KM/H', 10);
  drawDial(402, 96, 72, '#f59e0b', 'RPM x1000', 8);

  ctx.fillStyle = '#111827';
  ctx.fillRect(200, 26, 112, 140);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.strokeRect(200, 26, 112, 140);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(carName.slice(0, 14).toUpperCase(), 256, 46);

  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('D', 256, 94);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px sans-serif';
  ctx.fillText('FUEL  86%', 256, 128);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(220, 140, 62, 6);
  ctx.fillStyle = '#334155';
  ctx.fillRect(282, 140, 10, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createInfotainmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1322';
  ctx.fillRect(0, 0, 256, 144);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  for (let i = 24; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 144);
    ctx.stroke();
  }
  for (let j = 24; j < 144; j += 32) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(256, j);
    ctx.stroke();
  }

  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(42, 120);
  ctx.lineTo(116, 120);
  ctx.lineTo(116, 54);
  ctx.lineTo(205, 54);
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(116, 78, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('NAV  •  HORIZON CITY  •  24°C', 12, 15);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLicensePlateTexture(region: 'sa' | 'usa' | 'global'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);

  const stripeColor = region === 'sa' ? '#15803d' : region === 'usa' ? '#1d4ed8' : '#0f172a';
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, 0, 256, 12);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const plateText = region === 'sa' ? 'HRZ 01 GP' : region === 'usa' ? 'CAL 777A' : 'HORIZON 1';
  ctx.fillText(plateText, 128, 39);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(
  title: string,
  subtitle: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 14, 12, 100);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.slice(0, 22), 40, 48);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '20px sans-serif';
  ctx.fillText(subtitle.slice(0, 32), 40, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameplateTexture(label: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(11, 14, 20, 0.85)';
  ctx.fillRect(4, 8, 248, 48);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 8, 248, 48);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 16), 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTireTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181b21';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#0d0f13';
  for (const gx of [72, 118, 138, 184]) {
    ctx.fillRect(gx, 0, 6, 256);
  }
  ctx.strokeStyle = '#0d0f13';
  ctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 16) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(72, y + 8);
    ctx.moveTo(236, y);
    ctx.lineTo(184, y + 8);
    ctx.stroke();
  }

  for (let i = 0; i < 1600; i++) {
    const v = 24 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHoneycombGrilleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  const step = 16;
  for (let y = 0; y <= 128; y += step) {
    for (let x = 0; x <= 128; x += step) {
      const ox = (Math.floor(y / step) % 2) * (step / 2);
      ctx.strokeRect(x + ox - 5, y - 5, 10, 10);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  return tex;
}

export function createWaterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = 14 + Math.random() * 34;
    const ry = 4 + Math.random() * 9;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(186, 230, 253, 0.24)' : 'rgba(14, 165, 233, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 8);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRoadArrowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';

  ctx.beginPath();
  ctx.moveTo(64, 24);
  ctx.lineTo(106, 102);
  ctx.lineTo(80, 102);
  ctx.lineTo(80, 232);
  ctx.lineTo(48, 232);
  ctx.lineTo(48, 102);
  ctx.lineTo(22, 102);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCloudSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const puffs: [number, number, number, number, number][] = [
    [128, 66, 72, 34, 0.85],
    [82, 72, 54, 28, 0.72],
    [174, 72, 54, 28, 0.72],
    [108, 48, 46, 26, 0.78],
    [150, 50, 44, 24, 0.74],
    [52, 80, 36, 18, 0.45],
    [204, 80, 36, 18, 0.45],
  ];
  for (const [cx, cy, rx, ry, alpha] of puffs) {
    const g = ctx.createRadialGradient(cx, cy - ry * 0.25, 2, cx, cy, rx);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.55, `rgba(241, 248, 255, ${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  grad.addColorStop(0, 'rgba(255, 255, 250, 1)');
  grad.addColorStop(0.14, 'rgba(255, 248, 214, 0.96)');
  grad.addColorStop(0.35, 'rgba(255, 224, 150, 0.48)');
  grad.addColorStop(0.68, 'rgba(255, 210, 130, 0.14)');
  grad.addColorStop(1, 'rgba(255, 200, 120, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createQuiltedLeatherTexture(baseHex: string, stitchHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle leather grain
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // Diamond quilting shadow + contrast stitching
  const step = 32;
  ctx.lineWidth = 2;
  for (let offset = -256; offset <= 512; offset += step) {
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 256, 256);
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset - 256, 256);
    ctx.stroke();

    ctx.strokeStyle = stitchHex;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 256, 256);
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset - 256, 256);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  return tex;
}

export function createWoodGrainTexture(baseHex = '#5c2d14'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);

  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.14) * 14;
    ctx.strokeStyle = y % 6 === 0 ? 'rgba(24, 10, 4, 0.36)' : 'rgba(180, 105, 50, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) {
      ctx.lineTo(x, y + Math.sin((x + wave) * 0.045) * 4.5);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createCarbonWeaveTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f1218';
  ctx.fillRect(0, 0, 128, 128);

  const cell = 8;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x / cell + y / cell) % 2) === 0;
      ctx.fillStyle = diag ? '#242b36' : '#141820';
      ctx.fillRect(x, y, cell - 1, cell - 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function createBrakeRotorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, 256, 256);

  // Concentric brushed steel rings
  for (let r = 42; r < 124; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(30, 41, 59, 0.25)' : 'rgba(248, 250, 252, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross-drilled cooling vents & radial slots
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 58);
    ctx.lineTo(128 + Math.cos(a + 0.2) * 116, 128 + Math.sin(a + 0.2) * 116);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    for (let rad = 64; rad <= 108; rad += 18) {
      const ha = a + 0.1;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(ha) * rad, 128 + Math.sin(ha) * rad, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sharedCarTexCache = new Map<string, THREE.CanvasTexture>();

export function getCachedTireTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const key = `tire_${maxAnisotropy}`;
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createTireTreadTexture(maxAnisotropy);
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedBrakeRotorTexture(): THREE.CanvasTexture {
  const key = 'brake_rotor';
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createBrakeRotorTexture();
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedHoneycombGrilleTexture(): THREE.CanvasTexture {
  const key = 'honeycomb_grille';
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createHoneycombGrilleTexture();
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedLicensePlateTexture(region: 'sa' | 'usa' | 'global'): THREE.CanvasTexture {
  const key = `plate_${region}`;
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createLicensePlateTexture(region);
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedInfotainmentTexture(): THREE.CanvasTexture {
  const key = 'infotainment';
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createInfotainmentTexture();
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedWoodGrainTexture(baseHex = '#5c2d14'): THREE.CanvasTexture {
  const key = `wood_${baseHex}`;
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createWoodGrainTexture(baseHex);
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedCarbonWeaveTexture(): THREE.CanvasTexture {
  const key = 'carbon_weave';
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createCarbonWeaveTexture();
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

export function getCachedQuiltedLeatherTexture(baseHex: string, stitchHex: string): THREE.CanvasTexture {
  const key = `quilt_${baseHex}_${stitchHex}`;
  let tex = sharedCarTexCache.get(key);
  if (!tex) {
    tex = createQuiltedLeatherTexture(baseHex, stitchHex);
    sharedCarTexCache.set(key, tex);
  }
  return tex;
}

