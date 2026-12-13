import * as THREE from 'three';

export interface MinecraftPersonPreset {
  skin: string;
  hair: string;
  shirt: string;
  shirtAccent: string;
  pants: string;
  shoes: string;
  eyes: string;
  hasSunglasses?: boolean;
  hasCap?: boolean;
  capColor?: string;
}

export const PLAYER_SKIN_PRESET: MinecraftPersonPreset = {
  skin: '#e0a97d',
  hair: '#2b1b12',
  shirt: '#0284c7',
  shirtAccent: '#f59e0b',
  pants: '#1e293b',
  shoes: '#f8fafc',
  eyes: '#1d4ed8',
  hasCap: true,
  capColor: '#f59e0b',
};

export const NPC_SKIN_PRESETS: MinecraftPersonPreset[] = [
  { skin: '#f1c29b', hair: '#4a2c18', shirt: '#dc2626', shirtAccent: '#f8fafc', pants: '#1e3a8a', shoes: '#0f172a', eyes: '#0f766e' },
  { skin: '#8d5524', hair: '#111827', shirt: '#10b981', shirtAccent: '#ecfdf5', pants: '#334155', shoes: '#f8fafc', eyes: '#1e293b' },
  { skin: '#c68642', hair: '#1c1917', shirt: '#f59e0b', shirtAccent: '#111827', pants: '#0f172a', shoes: '#64748b', eyes: '#3b2f2f', hasSunglasses: true },
  { skin: '#ffdbac', hair: '#d97706', shirt: '#7c3aed', shirtAccent: '#ede9fe', pants: '#1e293b', shoes: '#e2e8f0', eyes: '#2563eb' },
  { skin: '#6f4225', hair: '#09090b', shirt: '#f8fafc', shirtAccent: '#06b6d4', pants: '#1e293b', shoes: '#18181b', eyes: '#1c1917' },
  { skin: '#e0ac69', hair: '#78350f', shirt: '#ec4899', shirtAccent: '#fce7f3', pants: '#312e81', shoes: '#f8fafc', eyes: '#15803d' },
  { skin: '#d2996c', hair: '#18181b', shirt: '#0f766e', shirtAccent: '#99f6e4', pants: '#27272a', shoes: '#3f3f46', eyes: '#1e293b', hasCap: true, capColor: '#06b6d4' },
  { skin: '#f5cba7', hair: '#eab308', shirt: '#2563eb', shirtAccent: '#dbeafe', pants: '#475569', shoes: '#0f172a', eyes: '#0369a1' },
  { skin: '#5c3317', hair: '#171717', shirt: '#ea580c', shirtAccent: '#ffedd5', pants: '#172554', shoes: '#f1f5f9', eyes: '#1c1917' },
  { skin: '#e8be94', hair: '#991b1b', shirt: '#334155', shirtAccent: '#f59e0b', pants: '#0f172a', shoes: '#1e293b', eyes: '#1d4ed8', hasSunglasses: true },
  { skin: '#a5694f', hair: '#111827', shirt: '#65a30d', shirtAccent: '#ecfccb', pants: '#1e293b', shoes: '#475569', eyes: '#0f172a' },
  { skin: '#fad4b4', hair: '#52525b', shirt: '#0f172a', shirtAccent: '#e2e8f0', pants: '#18181b', shoes: '#09090b', eyes: '#334155' },
];

export interface MinecraftPersonRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  dispose: () => void;
}

function createPixelFaceTexture(preset: MinecraftPersonPreset): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = preset.skin;
  ctx.fillRect(0, 0, 8, 8);

  // Hair fringe across top rows
  ctx.fillStyle = preset.hair;
  ctx.fillRect(0, 0, 8, 2);
  ctx.fillRect(0, 2, 1, 2);
  ctx.fillRect(7, 2, 1, 2);

  if (preset.hasSunglasses) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(1, 3, 2, 2);
    ctx.fillRect(5, 3, 2, 2);
    ctx.fillRect(3, 3, 2, 1);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(1, 3, 1, 1);
    ctx.fillRect(5, 3, 1, 1);
  } else {
    // Classic Minecraft 2px wide eyes (white sclera + colored iris)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(1, 3, 1, 1);
    ctx.fillRect(6, 3, 1, 1);
    ctx.fillStyle = preset.eyes;
    ctx.fillRect(2, 3, 1, 1);
    ctx.fillRect(5, 3, 1, 1);
  }

  // Nose & mouth
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(3, 4, 2, 1);
  ctx.fillStyle = 'rgba(110,48,30,0.55)';
  ctx.fillRect(3, 6, 2, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPixelShirtTexture(preset: MinecraftPersonPreset): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 12;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = preset.shirt;
  ctx.fillRect(0, 0, 8, 12);

  // Collar / V-neck skin notch
  ctx.fillStyle = preset.skin;
  ctx.fillRect(3, 0, 2, 1);

  // Accent stripe or tie / pocket
  ctx.fillStyle = preset.shirtAccent;
  ctx.fillRect(3, 2, 2, 7);
  ctx.fillRect(0, 9, 8, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildMinecraftPerson(
  preset: MinecraftPersonPreset = PLAYER_SKIN_PRESET,
  scale = 1,
  castShadows = true
): MinecraftPersonRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: preset.skin, roughness: 0.85 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: preset.hair, roughness: 0.9 }));
  const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: preset.shirt, roughness: 0.8 }));
  const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: preset.pants, roughness: 0.85 }));
  const shoesMat = trackMat(new THREE.MeshStandardMaterial({ color: preset.shoes, roughness: 0.7 }));

  const faceTex = trackTex(createPixelFaceTexture(preset));
  const faceMat = trackMat(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.82 }));
  const shirtTex = trackTex(createPixelShirtTexture(preset));
  const shirtFrontMat = trackMat(new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.78 }));

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Legs (0.23 x 0.68 x 0.23, hip pivot at y = 0.68)
  const legGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.56, 0.22));
  legGeo.translate(0, -0.28, 0);
  const shoeGeo = trackGeo(new THREE.BoxGeometry(0.23, 0.13, 0.26));
  shoeGeo.translate(0, -0.615, 0.015);

  const makeLeg = (xOff: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.68, 0);
    const upper = new THREE.Mesh(legGeo, pantsMat);
    upper.castShadow = castShadows;
    const shoe = new THREE.Mesh(shoeGeo, shoesMat);
    shoe.castShadow = castShadows;
    pivot.add(upper, shoe);
    bodyPivot.add(pivot);
    return pivot;
  };

  const leftLegPivot = makeLeg(0.115);
  const rightLegPivot = makeLeg(-0.115);

  // Torso (0.46 x 0.66 x 0.24, centered at y = 1.01)
  const torsoGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.66, 0.24));
  const torso = new THREE.Mesh(torsoGeo, [
    shirtMat,
    shirtMat,
    shirtMat,
    pantsMat,
    shirtFrontMat,
    shirtMat,
  ]);
  torso.position.set(0, 1.01, 0);
  torso.castShadow = castShadows;
  bodyPivot.add(torso);

  // Arms (0.20 x 0.64 x 0.20, shoulder pivot at y = 1.30)
  const sleeveGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.34, 0.20));
  sleeveGeo.translate(0, -0.14, 0);
  const forearmGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.32, 0.19));
  forearmGeo.translate(0, -0.46, 0);

  const makeArm = (xOff: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 1.30, 0);
    const sleeve = new THREE.Mesh(sleeveGeo, shirtMat);
    sleeve.castShadow = castShadows;
    const arm = new THREE.Mesh(forearmGeo, skinMat);
    arm.castShadow = castShadows;
    pivot.add(sleeve, arm);
    bodyPivot.add(pivot);
    return pivot;
  };

  const leftArmPivot = makeArm(0.34);
  const rightArmPivot = makeArm(-0.34);

  // Head (0.46 x 0.46 x 0.46, neck pivot at y = 1.34)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.34, 0);
  const headGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.46, 0.46));
  headGeo.translate(0, 0.23, 0);
  const headMesh = new THREE.Mesh(headGeo, [
    hairMat,
    hairMat,
    hairMat,
    skinMat,
    faceMat,
    hairMat,
  ]);
  headMesh.castShadow = castShadows;
  headPivot.add(headMesh);

  if (preset.hasCap) {
    const capMat = trackMat(
      new THREE.MeshStandardMaterial({ color: preset.capColor || '#f59e0b', roughness: 0.65 })
    );
    const capCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.49, 0.14, 0.49)), capMat);
    capCrown.position.set(0, 0.43, 0);
    const capBrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.05, 0.24)), capMat);
    capBrim.position.set(0, 0.36, 0.32);
    headPivot.add(capCrown, capBrim);
  }

  bodyPivot.add(headPivot);

  return {
    root,
    bodyPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export function animateMinecraftPerson(
  rig: MinecraftPersonRig,
  speed: number,
  elapsed: number,
  isSeated: boolean,
  steerAngle = 0,
  delta = 0.016,
  opts?: { isCrouching?: boolean; isAirborne?: boolean; isDashing?: boolean }
) {
  const k = Math.min(1, delta * 15);
  if (isSeated) {
    // Seated driver pose facing +Z: legs bent forward onto pedals, arms reaching onto steering wheel
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, -0.52, k);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, 0, k);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, -1.42, k);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, -1.42, k);

    const steerTilt = -steerAngle * 0.25;
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -1.05 + steerTilt, k);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, -1.05 - steerTilt, k);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, -0.14, k);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, 0.14, k);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, steerAngle * 0.24, k);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, 0.04, k);
    return;
  }

  const isCrouching = Boolean(opts?.isCrouching);
  const isAirborne = Boolean(opts?.isAirborne);
  const isDashing = Boolean(opts?.isDashing);

  if (isDashing) {
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, -0.14, k);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, 0.32, k);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, 0.72, k);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, -0.68, k);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -0.9, k);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, 0.85, k);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.22, k);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.22, k);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, -0.24, k);
    return;
  }

  if (isAirborne) {
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, -0.04, k);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, 0.08, k);
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, -0.45, k);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, 0.35, k);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, -0.78, k);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, 0.45, k);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, 0.32, k);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, -0.32, k);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, -0.06, k);
    return;
  }

  rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, isCrouching ? 0.14 : 0.06, k);
  rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, isCrouching ? -0.14 : -0.06, k);

  if (speed > 0.25) {
    const strideFreq = (isCrouching ? 4.8 : 5.8) + speed * 0.68;
    const phase = elapsed * strideFreq;
    const swing = Math.min(0.92, (isCrouching ? 0.22 : 0.28) + speed * 0.085);
    const s = Math.sin(phase) * swing;
    rig.leftLegPivot.rotation.x = s;
    rig.rightLegPivot.rotation.x = -s;
    rig.leftArmPivot.rotation.x = -s * 0.88;
    rig.rightArmPivot.rotation.x = s * 0.88;
    const crouchY = isCrouching ? -0.22 : 0;
    const sprintLean = isCrouching ? 0.22 : speed > 7.5 ? 0.14 : 0.04;
    rig.bodyPivot.position.y = crouchY + Math.abs(Math.cos(phase)) * (isCrouching ? 0.028 : 0.06);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, sprintLean, k);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, Math.sin(phase * 0.5) * 0.06, k);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, -sprintLean * 0.6, k);
  } else {
    // Gentle idle breathing (or crouch stance)
    const idle = Math.sin(elapsed * 2.1);
    const crouchY = isCrouching ? -0.24 : 0;
    const crouchLean = isCrouching ? 0.20 : 0;
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, isCrouching ? -0.25 : 0, k);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, isCrouching ? 0.25 : 0, k);
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, idle * 0.05, k);
    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, -idle * 0.05, k);
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, crouchY, k);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, crouchLean, k);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, Math.sin(elapsed * 0.8) * 0.14, k);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, -crouchLean * 0.6, k);
  }
}
