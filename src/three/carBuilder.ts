import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CALIPER_COLOR_OPTIONS, RIDE_HEIGHT_OPTIONS } from '../data/carsAZ';
import type { CarSpec, CustomizationConfig, DoorState, VehicleLightState } from '../types/game';
import {
  addDoorInteriorPanel,
  buildLightweightCarInterior,
  buildRealisticCarInterior,
} from './carInteriorBuilder';
import {
  animateMinecraftPerson,
  buildMinecraftPerson,
  PLAYER_SKIN_PRESET,
  type MinecraftPersonPreset,
  type MinecraftPersonRig,
} from './characterBuilder';
import {
  getCachedBrakeRotorTexture,
  getCachedHoneycombGrilleTexture,
  getCachedLicensePlateTexture,
  getCachedTireTreadTexture,
} from './proceduralTextures';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverRig: MinecraftPersonRig | null;
  frontLeftKnuckle: THREE.Group;
  frontRightKnuckle: THREE.Group;
  wheels: THREE.Group[];
  steeringWheelMesh: THREE.Group;
  speedNeedlePivot: THREE.Group;
  rpmNeedlePivot: THREE.Group;
  hbLeverPivot: THREE.Group;
  leftDoorPivot: THREE.Group;
  rightDoorPivot: THREE.Group;
  trunkPivot: THREE.Group;
  hoodPivot: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  leftTurnMat: THREE.MeshStandardMaterial;
  rightTurnMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
  beamMeshes: THREE.Mesh[];
  frontSpotLight: THREE.SpotLight | null;
  exhaustFlameGroups: THREE.Group[];
  exhaustOuterMat: THREE.MeshBasicMaterial;
  exhaustFlameInnerMat: THREE.MeshBasicMaterial;
  exhaustLight: THREE.PointLight | null;
  interiorEyeAnchor: THREE.Object3D;
  hoodCamAnchor: THREE.Object3D;
  wheelRadius: number;
  rearStyle: CarSpec['dimensions']['rearStyle'];
  dispose: () => void;
}

/**
 * Safely merges multiple BufferGeometries into a single draw call by normalizing index/normal/uv attributes
 * and disposing the temporary intermediate geometries.
 */
function mergeNormalizedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position');
    if (!g.getAttribute('uv') && pos) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    raw.dispose();
  }
  if (normalized.length === 0) return new THREE.BufferGeometry();
  const merged = normalized.length === 1 ? normalized[0] : (mergeGeometries(normalized, false) ?? normalized[0]);
  if (merged !== normalized[0]) {
    normalized.forEach((n) => n.dispose());
  }
  return merged;
}

/**
 * Mirrors a BufferGeometry across X while preserving outward triangle winding (no negative-scale matrix needed).
 */
function mirrorGeometryX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
    if (norm) norm.setX(i, -norm.getX(i));
  }
  // Reverse triangle winding so outward normals remain front-facing
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
    const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
    pos.setXYZ(i + 1, x2, y2, z2);
    pos.setXYZ(i + 2, x1, y1, z1);
    if (norm) {
      const nx1 = norm.getX(i + 1), ny1 = norm.getY(i + 1), nz1 = norm.getZ(i + 1);
      const nx2 = norm.getX(i + 2), ny2 = norm.getY(i + 2), nz2 = norm.getZ(i + 2);
      norm.setXYZ(i + 1, nx2, ny2, nz2);
      norm.setXYZ(i + 2, nx1, ny1, nz1);
    }
    if (uv) {
      const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
      const u2 = uv.getX(i + 2), v2 = uv.getY(i + 2);
      uv.setXY(i + 1, u2, v2);
      uv.setXY(i + 2, u1, v1);
    }
  }
  pos.needsUpdate = true;
  if (norm) norm.needsUpdate = true;
  if (uv) uv.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function getPaintMaterial(
  colorHex: string,
  finish: CustomizationConfig['finish'],
  isFullDetail: boolean
): THREE.Material {
  const color = new THREE.Color(colorHex);
  if (!isFullDetail) {
    // Fast single-pass PBR shader for exterior parked/traffic/showcase cars
    switch (finish) {
      case 'matte':
        return new THREE.MeshStandardMaterial({
          color,
          roughness: 0.66,
          metalness: 0.16,
          envMapIntensity: 0.9,
        });
      case 'metallic':
        return new THREE.MeshStandardMaterial({
          color,
          roughness: 0.18,
          metalness: 0.86,
          envMapIntensity: 1.75,
        });
      case 'chrome':
        return new THREE.MeshStandardMaterial({
          color,
          roughness: 0.06,
          metalness: 0.98,
          envMapIntensity: 2.0,
        });
      case 'gloss':
      default:
        return new THREE.MeshStandardMaterial({
          color,
          roughness: 0.14,
          metalness: 0.45,
          envMapIntensity: 1.7,
        });
    }
  }

  switch (finish) {
    case 'matte':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.66,
        metalness: 0.16,
        clearcoat: 0.12,
        clearcoatRoughness: 0.52,
        envMapIntensity: 0.9,
      });
    case 'metallic':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.16,
        metalness: 0.84,
        clearcoat: 1.0,
        clearcoatRoughness: 0.025,
        reflectivity: 1.0,
        envMapIntensity: 2.0,
      });
    case 'chrome':
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.04,
        metalness: 0.98,
        clearcoat: 1.0,
        clearcoatRoughness: 0.015,
        reflectivity: 1.0,
        envMapIntensity: 2.2,
      });
    case 'gloss':
    default:
      return new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.12,
        metalness: 0.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.025,
        reflectivity: 1.0,
        envMapIntensity: 1.9,
      });
  }
}

/**
 * Smooth rounded-edge block replacement so no interior cushion, sill, spoiler, or housing has sharp blocky corners.
 */
function createRoundedBlockGeo(
  width: number,
  height: number,
  depth: number,
  bevelRadius = 0.025,
  bevelSegments = 3
): THREE.ExtrudeGeometry {
  const r = Math.min(bevelRadius, width * 0.28, height * 0.28, depth * 0.28);
  const w = Math.max(0.01, width - r * 2);
  const h = Math.max(0.01, height - r * 2);
  const d = Math.max(0.01, depth - r * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments,
    curveSegments: 8,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds curved laminated automotive glass bowed smoothly across width so reflections sweep organically.
 */
function createCurvedGlassGeo(width: number, height: number, depth: number, bow = 0.065): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, 14, 4, 1);
  const pos = geo.attributes.position;
  const hw = width * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = hw > 0 ? x / hw : 0;
    const zCurve = (1 - nx * nx) * bow;
    pos.setZ(i, pos.getZ(i) + zCurve);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function buildRoundedTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const rimR = radius * 0.62;
  const shoulderR = radius * 0.94;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -hw * 0.86),
    new THREE.Vector2(radius * 0.78, -hw * 0.98),
    new THREE.Vector2(shoulderR, -hw * 0.96),
    new THREE.Vector2(radius, -hw * 0.76),
    new THREE.Vector2(radius, hw * 0.76),
    new THREE.Vector2(shoulderR, hw * 0.96),
    new THREE.Vector2(radius * 0.78, hw * 0.98),
    new THREE.Vector2(rimR, hw * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildWheelMesh(
  baseRadius: number,
  width: number,
  config: CustomizationConfig,
  tireTreadTex: THREE.Texture,
  brakeRotorTex: THREE.Texture,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
  isFullDetail: boolean
): THREE.Group {
  const wheel = new THREE.Group();

  const radius =
    config.tireStyle === 'monster'
      ? baseRadius * 1.18
      : config.tireStyle === 'offroad'
        ? baseRadius * 1.05
        : baseRadius;

  const effWidth =
    config.tireStyle === 'drag_slick'
      ? width * 1.32
      : config.tireStyle === 'monster'
        ? width * 1.28
        : config.tireStyle === 'semislick'
          ? width * 1.15
          : config.tireStyle === 'stretched'
            ? width * 1.06
            : width;

  const tireColor =
    config.tireStyle === 'semislick' || config.tireStyle === 'drag_slick' ? 0x12151b : 0x222730;
  const tireMat = new THREE.MeshStandardMaterial({
    map: config.tireStyle === 'semislick' || config.tireStyle === 'drag_slick' ? undefined : tireTreadTex,
    color: tireColor,
    roughness: config.tireStyle === 'offroad' || config.tireStyle === 'monster' ? 0.92 : 0.68,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: config.rimColor,
    roughness: config.rimStyle === 'wire_luxury' || config.rimStyle === 'star_chrome' ? 0.08 : 0.14,
    metalness: 0.93,
    envMapIntensity: 1.75,
  });
  const calColorHex =
    CALIPER_COLOR_OPTIONS.find((c) => c.id === (config.caliperColor ?? 'red'))?.hex ?? '#dc2626';
  const caliperMat = new THREE.MeshStandardMaterial({
    color: config.turboStyle === 'nitro_biturbo' && !config.caliperColor ? 0x06b6d4 : calColorHex,
    roughness: 0.22,
    metalness: 0.62,
  });
  disposables.materials.push(tireMat, rimMat, caliperMat);

  // 1. Merge Tire + Offroad Lugs into 1 draw call
  const tireParts: THREE.BufferGeometry[] = [];
  tireParts.push(
    buildRoundedTireGeometry(radius, config.tireStyle === 'stretched' ? effWidth * 0.92 : effWidth)
  );
  if (config.tireStyle === 'offroad' || config.tireStyle === 'monster') {
    const lugCount = isFullDetail ? (config.tireStyle === 'monster' ? 20 : 16) : 12;
    const lugH = config.tireStyle === 'monster' ? 0.052 : 0.036;
    const baseLug = createRoundedBlockGeo(effWidth * 0.88, lugH, 0.078, 0.01, 1);
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const g = baseLug.clone();
      g.rotateX(-a);
      g.translate(0, Math.cos(a) * radius, Math.sin(a) * radius);
      tireParts.push(g);
    }
    baseLug.dispose();
  }
  const mergedTireGeo = mergeNormalizedGeometries(tireParts);
  disposables.geometries.push(mergedTireGeo);
  const tireMesh = new THREE.Mesh(mergedTireGeo, tireMat);
  tireMesh.castShadow = isFullDetail;
  wheel.add(tireMesh);

  if (config.tireStyle === 'whitewall' || config.tireStyle === 'drag_slick') {
    const bandColor = config.tireStyle === 'whitewall' ? 0xf8fafc : 0xf59e0b;
    const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.38 });
    disposables.materials.push(bandMat);
    const bandInner = config.tireStyle === 'whitewall' ? radius * 0.65 : radius * 0.72;
    const bandOuter = config.tireStyle === 'whitewall' ? radius * 0.80 : radius * 0.82;
    const wwOut = new THREE.RingGeometry(bandInner, bandOuter, 24);
    wwOut.rotateY(Math.PI / 2);
    wwOut.translate(effWidth * 0.48, 0, 0);
    const wwIn = new THREE.RingGeometry(bandInner, bandOuter, 24);
    wwIn.rotateY(-Math.PI / 2);
    wwIn.translate(-effWidth * 0.48, 0, 0);
    const mergedBand = mergeNormalizedGeometries([wwOut, wwIn]);
    disposables.geometries.push(mergedBand);
    wheel.add(new THREE.Mesh(mergedBand, bandMat));
  }

  const rimR =
    config.tireStyle === 'stretched'
      ? radius * 0.72
      : config.tireStyle === 'monster'
        ? radius * 0.56
        : radius * 0.64;

  // 2. Merge Concave 3D Rim (Barrel + Stepped Lips + Recessed Center Hub + Angled 3D Spokes) into 1 draw call
  const rimParts: THREE.BufferGeometry[] = [];
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, effWidth * 0.86, 26, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  rimParts.push(barrelGeo);

  const lipThick = config.rimStyle === 'deepdish' || config.tireStyle === 'stretched' ? 0.036 : 0.025;
  const lipOutGeo = new THREE.TorusGeometry(rimR * 0.96, lipThick, 10, 28);
  lipOutGeo.rotateY(Math.PI / 2);
  lipOutGeo.translate(effWidth * (config.rimStyle === 'deepdish' ? 0.46 : 0.43), 0, 0);
  rimParts.push(lipOutGeo);

  const lipInGeo = new THREE.TorusGeometry(rimR * 0.96, lipThick * 0.9, 8, 24);
  lipInGeo.rotateY(Math.PI / 2);
  lipInGeo.translate(-effWidth * 0.43, 0, 0);
  rimParts.push(lipInGeo);

  // Tapered 3D recessed center hub bell
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.25, rimR * 0.19, effWidth * 0.84, 16);
  hubGeo.rotateZ(Math.PI / 2);
  rimParts.push(hubGeo);

  const spokeOffsetOut = config.rimStyle === 'deepdish' ? effWidth * 0.22 : effWidth * 0.36;
  const spokeOffsetIn = -effWidth * 0.36;
  const dishTilt = config.rimStyle === 'deepdish' ? 0.22 : 0.14;

  const boltParts: THREE.BufferGeometry[] = [];
  const boltMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.96, roughness: 0.12 });
  disposables.materials.push(boltMat);

  if (config.rimStyle === 'wire_luxury') {
    const wireGeo = new THREE.CylinderGeometry(0.008, 0.008, rimR * 1.84, 6);
    for (let i = 0; i < 16; i++) {
      const w1 = wireGeo.clone();
      w1.rotateZ(dishTilt * 0.6);
      w1.rotateX((i / 16) * Math.PI);
      w1.translate(effWidth * 0.38, 0, 0);
      rimParts.push(w1);
    }
    wireGeo.dispose();
    const knockGeo = createRoundedBlockGeo(0.055, 0.032, rimR * 0.52, 0.01, 2);
    knockGeo.translate(effWidth * 0.45, 0, 0);
    boltParts.push(knockGeo);
  } else {
    const spokeCount =
      config.rimStyle === 'sport5' || config.rimStyle === 'star_chrome'
        ? 5
        : config.rimStyle === 'te37'
          ? 6
          : config.rimStyle === 'beadlock'
            ? 8
            : config.rimStyle === 'mesh'
              ? 10
              : config.rimStyle === 'forged'
                ? 10
                : 6;

    const spokeW =
      config.rimStyle === 'star_chrome' || config.rimStyle === 'te37'
        ? 0.064
        : config.rimStyle === 'mesh'
          ? 0.022
          : config.rimStyle === 'forged'
            ? 0.032
            : 0.042;

    // 3D tapered radial spoke extending from hub to barrel with concave dish angle
    const singleSpoke = createRoundedBlockGeo(0.038, rimR * 0.84, spokeW, 0.008, 2);
    singleSpoke.translate(0, rimR * 0.54, 0);
    singleSpoke.rotateZ(-dishTilt);

    const totalRadial = spokeCount * 2;
    for (let i = 0; i < totalRadial; i++) {
      const angle = (i / totalRadial) * Math.PI * 2;
      const sOut = singleSpoke.clone();
      sOut.rotateX(angle);
      sOut.translate(spokeOffsetOut, 0, 0);
      rimParts.push(sOut);

      const sIn = singleSpoke.clone();
      sIn.rotateZ(dishTilt * 2);
      sIn.rotateX(angle);
      sIn.translate(spokeOffsetIn, 0, 0);
      rimParts.push(sIn);
    }
    singleSpoke.dispose();

    if (config.rimStyle === 'beadlock') {
      const ringGeo = new THREE.TorusGeometry(rimR * 0.84, 0.022, 8, 22);
      ringGeo.rotateY(Math.PI / 2);
      ringGeo.translate(effWidth * 0.45, 0, 0);
      boltParts.push(ringGeo);
    } else if (config.rimStyle === 'forged') {
      const aeroRingGeo = new THREE.RingGeometry(rimR * 0.56, rimR * 0.90, 22);
      aeroRingGeo.rotateY(Math.PI / 2);
      aeroRingGeo.translate(effWidth * 0.42, 0, 0);
      rimParts.push(aeroRingGeo);
    }
  }

  const baseBolt = new THREE.CylinderGeometry(0.012, 0.012, effWidth * 0.86, 6);
  baseBolt.rotateZ(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const b = baseBolt.clone();
    b.translate(0, Math.cos(a) * rimR * 0.30, Math.sin(a) * rimR * 0.30);
    if (isFullDetail) {
      boltParts.push(b);
    } else {
      rimParts.push(b);
    }
  }
  baseBolt.dispose();

  const mergedRimGeo = mergeNormalizedGeometries(rimParts);
  disposables.geometries.push(mergedRimGeo);
  wheel.add(new THREE.Mesh(mergedRimGeo, rimMat));

  if (boltParts.length > 0) {
    const mergedBoltGeo = mergeNormalizedGeometries(boltParts);
    disposables.geometries.push(mergedBoltGeo);
    wheel.add(new THREE.Mesh(mergedBoltGeo, boltMat));
  }

  // 3. Merge Cross-Drilled Brake Rotor Disc + Faces into 1 draw call
  const discMat = new THREE.MeshStandardMaterial({
    map: brakeRotorTex,
    color: 0xcbd5e1,
    metalness: 0.88,
    roughness: 0.24,
    envMapIntensity: 1.45,
  });
  disposables.materials.push(discMat);
  const rotorParts: THREE.BufferGeometry[] = [];
  const discGeo = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.032, 22);
  discGeo.rotateZ(Math.PI / 2);
  rotorParts.push(discGeo);
  if (isFullDetail) {
    const rfOut = new THREE.CircleGeometry(rimR * 0.77, 22);
    rfOut.rotateY(Math.PI / 2);
    rfOut.translate(0.017, 0, 0);
    const rfIn = new THREE.CircleGeometry(rimR * 0.77, 22);
    rfIn.rotateY(-Math.PI / 2);
    rfIn.translate(-0.017, 0, 0);
    rotorParts.push(rfOut, rfIn);
  }
  const mergedRotorGeo = mergeNormalizedGeometries(rotorParts);
  disposables.geometries.push(mergedRotorGeo);
  wheel.add(new THREE.Mesh(mergedRotorGeo, discMat));

  // 4. Painted Brake Caliper
  const calGeo = createRoundedBlockGeo(0.072, rimR * 0.48, rimR * 0.32, 0.016, 2);
  disposables.geometries.push(calGeo);
  const cal = new THREE.Mesh(calGeo, caliperMat);
  cal.position.set(0, rimR * 0.26, rimR * 0.39);
  wheel.add(cal);

  return wheel;
}

/**
 * Builds a compound-3D sculpted fender with wheel-well cutout, S-curve tumblehome,
 * flared 3D wheel-arch blister, and tapered aerodynamic nose/tail wrap.
 */
function buildSculptedFenderGeometry(
  zStart: number,
  zEnd: number,
  wheelZ: number,
  wheelArchR: number,
  bottomY: number,
  frontTopY: number,
  backTopY: number,
  thickness: number,
  isFront: boolean
): THREE.BufferGeometry {
  const zMin = Math.min(zStart, zEnd);
  const zMax = Math.max(zStart, zEnd);
  const shape = new THREE.Shape();

  const archBack = Math.max(zMin + 0.05, wheelZ - wheelArchR);

  shape.moveTo(zMin, bottomY);
  shape.lineTo(archBack, bottomY);
  shape.absarc(wheelZ, bottomY + wheelArchR * 0.06, wheelArchR, Math.PI, 0, true);

  if (isFront) {
    shape.lineTo(zMax - 0.10, bottomY + 0.02);
    shape.quadraticCurveTo(zMax + 0.02, (bottomY + frontTopY) * 0.48, zMax - 0.06, frontTopY);
    shape.quadraticCurveTo((zMin + zMax) * 0.5, Math.max(frontTopY, backTopY) + 0.035, zMin, backTopY);
  } else {
    shape.lineTo(zMax, bottomY);
    shape.lineTo(zMax, frontTopY);
    shape.quadraticCurveTo((zMin + zMax) * 0.5, Math.max(frontTopY, backTopY) + 0.03, zMin + 0.06, backTopY);
    shape.quadraticCurveTo(zMin - 0.02, (bottomY + backTopY) * 0.52, zMin + 0.04, bottomY + 0.02);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    steps: 6,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.044,
    bevelSegments: 4,
    curveSegments: 22,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateY(-Math.PI / 2);

  // Compound-3D vertex sculpting on outer (+X) face: nose/tail taper, S-curve tumblehome & 3D arch blister
  const pos = geo.attributes.position;
  const maxTopY = Math.max(frontTopY, backTopY);
  const spanY = Math.max(0.2, maxTopY - bottomY);
  const spanZ = Math.max(0.2, zMax - zMin);
  const archY = bottomY + wheelArchR * 0.06;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const ny = Math.max(0, Math.min(1, (y - bottomY) / spanY));
    const endT = isFront
      ? Math.max(0, (z - (zMin + spanZ * 0.38)) / (spanZ * 0.62))
      : Math.max(0, ((zMax - spanZ * 0.38) - z) / (spanZ * 0.62));

    if (x > 0) {
      // Lower rocker tuck + shoulder swell + upper tumblehome curve
      const rockerTuck = ny < 0.25 ? -0.042 * Math.pow(1 - ny / 0.25, 1.5) : 0;
      const shoulderSwell = Math.sin(ny * Math.PI) * 0.036;
      const upperTumble = ny > 0.58 ? -0.058 * Math.pow((ny - 0.58) / 0.42, 1.45) : 0;

      // Tapered aerodynamic nose / rear haunch planform curve
      const planTaper = -thickness * 0.46 * Math.pow(endT, 1.75);

      // Widebody 3D wheel-arch blister flare around wheel cutout
      const dArch = Math.hypot(z - wheelZ, y - archY);
      const archDistNorm = Math.abs(dArch - wheelArchR * 1.04) / (wheelArchR * 0.36);
      const archBlister = Math.exp(-archDistNorm * archDistNorm * 1.4) * 0.056;

      x += rockerTuck + shoulderSwell + upperTumble + planTaper + archBlister;
      pos.setX(i, x);
    } else if (endT > 0.5) {
      pos.setX(i, x - thickness * 0.14 * Math.pow(endT - 0.5, 1.5));
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a convex stamped 3D steel door skin with lower aero scallop, beltline crease & tumblehome curve.
 */
function buildSculptedDoorGeometry(
  thickness: number,
  height: number,
  length: number
): THREE.BufferGeometry {
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-thickness * 0.35, -hh);
  shape.quadraticCurveTo(thickness * 0.78, -hh * 0.08, thickness * 0.38, hh * 0.72);
  shape.lineTo(thickness * 0.10, hh);
  shape.lineTo(-thickness * 0.42, hh);
  shape.lineTo(-thickness * 0.42, -hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    steps: 10,
    bevelEnabled: true,
    bevelThickness: 0.034,
    bevelSize: 0.028,
    bevelSegments: 4,
    curveSegments: 14,
  });
  geo.rotateY(Math.PI);

  // Subtle 3D longitudinal door curvature + lower aero intake scallop
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (x > 0) {
      const nt = Math.max(0, Math.min(1, -z / Math.max(0.2, length)));
      const ny = (y + hh) / Math.max(0.1, height);
      const bodyBow = Math.sin(nt * Math.PI) * 0.028;
      const lowerScallop =
        ny > 0.14 && ny < 0.58 && nt > 0.18
          ? -Math.sin(((ny - 0.14) / 0.44) * Math.PI) * Math.pow(nt, 1.3) * 0.028
          : 0;
      const upperTumble = ny > 0.65 ? -0.028 * Math.pow((ny - 0.65) / 0.35, 1.4) : 0;
      x += bodyBow + lowerScallop + upperTumble;
      pos.setX(i, x);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a compound-3D crowned hood with twin aerodynamic character creases, power bulge & tapered front nose.
 */
function buildSculptedHoodGeometry(
  hoodW: number,
  hoodLen: number,
  hDrop: number,
  hasPowerDome: boolean
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(hoodW, 0.068, hoodLen, 18, 2, 16);
  geo.translate(0, -0.034, hoodLen * 0.5);
  const pos = geo.attributes.position;
  const hw = hoodW * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, z / Math.max(0.1, hoodLen)));
    const nx = hw > 0 ? x / hw : 0;

    // Smooth bezier aerodynamic drop from windshield cowl to nose
    const bezierY =
      3 * (1 - t) * (1 - t) * t * (-0.14) +
      3 * (1 - t) * t * t * (-0.64) +
      t * t * t * (-1.0);
    const slopeY = bezierY * hDrop;

    // Lateral crown camber across hood width + tapered nose planform
    const camberY = -(nx * nx) * 0.052;
    const ridgeDist = Math.abs(Math.abs(nx) - 0.36) / 0.13;
    const twinCrease = Math.exp(-ridgeDist * ridgeDist) * 0.024 * Math.sin(t * Math.PI);
    const centerDome = hasPowerDome
      ? Math.exp(-Math.pow(nx / 0.30, 2)) * 0.042 * Math.sin(t * Math.PI * 0.92)
      : Math.exp(-Math.pow(nx / 0.45, 2)) * 0.014 * Math.sin(t * Math.PI);

    const taperScale = 1 - 0.13 * Math.pow(t, 1.55);
    const edgeRoundDrop = y > -0.01 ? camberY + (y > -0.01 ? twinCrease + centerDome : 0) : camberY * 0.7;

    pos.setXYZ(i, x * taperScale, y + slopeY + edgeRoundDrop, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function buildProceduralCar(
  spec: CarSpec,
  config: CustomizationConfig,
  shadowTex: THREE.Texture,
  enableSpotLight = false,
  driverPreset: MinecraftPersonPreset | null = PLAYER_SKIN_PRESET,
  detailLevel: 'full' | 'exterior' = 'full'
): CarRig {
  const isFullDetail = detailLevel === 'full';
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

  const d = spec.dimensions;
  const style = spec.bodyStyle ?? 'standard';
  const rideOffset = RIDE_HEIGHT_OPTIONS.find((r) => r.id === config.rideHeight)?.offset ?? 0;
  const tireExtraLift =
    config.tireStyle === 'monster'
      ? d.wheelRadius * 0.18
      : config.tireStyle === 'offroad'
        ? d.wheelRadius * 0.05
        : 0;
  const clearance = Math.max(0.08, d.groundClearance + rideOffset + tireExtraLift);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = clearance;
  root.add(bodyGroup);

  const shadowGeo = trackGeo(new THREE.PlaneGeometry(d.width * 1.44, d.length * 1.24));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.024;
  root.add(shadowPlane);

  const paintMat = trackMat(getPaintMaterial(config.color, config.finish, isFullDetail));
  const darkTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.56, metalness: 0.28 }));
  const carbonMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.28, metalness: 0.58, envMapIntensity: 1.4 }));
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.08, metalness: 0.96, envMapIntensity: 1.85 })
  );
  const glassMat = trackMat(
    isFullDetail
      ? new THREE.MeshPhysicalMaterial({
          color: 0x0f172a,
          roughness: 0.03,
          metalness: 0.14,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          clearcoat: 1.0,
          clearcoatRoughness: 0.015,
          reflectivity: 1.0,
          envMapIntensity: 1.9,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.06,
          metalness: 0.35,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          envMapIntensity: 1.7,
        })
  );
  const lensCoverMat = trackMat(
    isFullDetail
      ? new THREE.MeshPhysicalMaterial({
          color: 0xe0f2fe,
          roughness: 0.04,
          metalness: 0.1,
          transparent: true,
          opacity: 0.28,
          clearcoat: 1.0,
          envMapIntensity: 1.9,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          roughness: 0.08,
          metalness: 0.2,
          transparent: true,
          opacity: 0.32,
          envMapIntensity: 1.6,
        })
  );
  const interiorLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x191e27, roughness: 0.70, metalness: 0.06 })
  );
  const stitchAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b2228, roughness: 0.66, metalness: 0.08 })
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.1,
      roughness: 0.08,
    })
  );
  const leftTurnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.05,
      roughness: 0.18,
    })
  );
  const rightTurnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.05,
      roughness: 0.18,
    })
  );
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 1.0,
      roughness: 0.18,
    })
  );

  const halfL = d.length / 2;
  const halfW = d.width / 2;
  const hoodLen = d.length * d.hoodLengthRatio;
  const cabinLen = d.length * d.cabinLengthRatio;
  const rearLen = Math.max(0.45, d.length - hoodLen - cabinLen);

  const frontZ = halfL;
  const hoodStartZ = frontZ - hoodLen;
  const cabinRearZ = hoodStartZ - cabinLen;
  const rearZ = -halfL;
  const wheelbaseHalf = d.length * 0.31;

  // 1. Rounded Underbody Floor + Curved Side Skirts & Running Boards
  const floorGeo = trackGeo(createRoundedBlockGeo(d.width * 0.90, 0.11, d.length * 0.90, 0.03, 2));
  const floorMesh = new THREE.Mesh(floorGeo, darkTrimMat);
  floorMesh.position.y = 0.055;
  floorMesh.castShadow = isFullDetail;
  floorMesh.receiveShadow = true;
  bodyGroup.add(floorMesh);

  const sillGeo = trackGeo(createRoundedBlockGeo(0.12, d.bodyHeight * 0.44, cabinLen * 1.04, 0.035, 3));
  const skirtBladeGeo = trackGeo(createRoundedBlockGeo(0.16, 0.032, cabinLen * 1.02, 0.012, 2));
  const stepBoardGeo =
    style === 'pickup' || style === 'jeep' || style === 'luxury'
      ? trackGeo(createRoundedBlockGeo(0.15, 0.055, cabinLen * 0.92, 0.02, 2))
      : null;
  for (const side of [-1, 1]) {
    const sill = new THREE.Mesh(sillGeo, paintMat);
    sill.position.set(side * (halfW - 0.05), d.bodyHeight * 0.24, (hoodStartZ + cabinRearZ) / 2);
    sill.castShadow = isFullDetail;
    bodyGroup.add(sill);

    const skirtBlade = new THREE.Mesh(skirtBladeGeo, style === 'supercar' || config.bumperStyle === 'gt_aero' ? carbonMat : darkTrimMat);
    skirtBlade.position.set(side * (halfW - 0.015), 0.028, (hoodStartZ + cabinRearZ) / 2);
    bodyGroup.add(skirtBlade);

    if (stepBoardGeo) {
      const step = new THREE.Mesh(stepBoardGeo, darkTrimMat);
      step.position.set(side * (halfW + 0.025), 0.06, (hoodStartZ + cabinRearZ) / 2);
      bodyGroup.add(step);
    }
  }

  // Smooth Sculpted 3D Wheel-Arch Flares + Dark Inner Wheel-Well Liners (merged per material!)
  const archMat = style === 'jeep' || style === 'pickup' || style === 'cybertruck' ? darkTrimMat : paintMat;
  const archBaseGeo = new THREE.TorusGeometry(d.wheelRadius * 1.15, 0.064, 12, 26, Math.PI);
  archBaseGeo.rotateY(Math.PI / 2);
  archBaseGeo.scale(1.18, 1.0, 1.02);
  const wellBaseGeo = new THREE.CylinderGeometry(
    d.wheelRadius * 1.12,
    d.wheelRadius * 1.12,
    d.wheelWidth * 1.45,
    18,
    1,
    true,
    0,
    Math.PI
  );
  wellBaseGeo.rotateZ(Math.PI / 2);
  const linerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.95, side: THREE.DoubleSide })
  );
  const archParts: THREE.BufferGeometry[] = [];
  const linerParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const wz of [wheelbaseHalf, -wheelbaseHalf]) {
      const wellY = Math.max(0.05, d.wheelRadius - clearance + 0.03);
      const aGeo = archBaseGeo.clone();
      aGeo.translate(side * (halfW - 0.015), wellY, wz);
      archParts.push(aGeo);

      const lGeo = wellBaseGeo.clone();
      lGeo.translate(side * (halfW - d.wheelWidth * 0.72), wellY, wz);
      linerParts.push(lGeo);
    }
  }
  archBaseGeo.dispose();
  wellBaseGeo.dispose();
  const mergedArchGeo = trackGeo(mergeNormalizedGeometries(archParts));
  bodyGroup.add(new THREE.Mesh(mergedArchGeo, archMat));
  const mergedLinerGeo = trackGeo(mergeNormalizedGeometries(linerParts));
  bodyGroup.add(new THREE.Mesh(mergedLinerGeo, linerMat));

  // Compound-3D Sculpted Front Fenders
  const sideWallW = d.width * 0.21;
  const wheelArchR = d.wheelRadius * 1.14;
  const frontSlopeDrop = style === 'supercar' ? 0.68 : style === 'jeep' || style === 'van' ? 0.92 : 0.78;
  const fFenderRightGeo = trackGeo(
    buildSculptedFenderGeometry(
      hoodStartZ,
      frontZ,
      wheelbaseHalf,
      wheelArchR,
      0.06,
      d.bodyHeight * frontSlopeDrop,
      d.bodyHeight * 0.95,
      sideWallW,
      true
    )
  );
  const fFenderLeftGeo = trackGeo(mirrorGeometryX(fFenderRightGeo));
  for (const side of [-1, 1]) {
    const f = new THREE.Mesh(side === 1 ? fFenderRightGeo : fFenderLeftGeo, paintMat);
    f.position.set(side * (halfW - sideWallW / 2), 0, 0);
    f.castShadow = isFullDetail;
    f.receiveShadow = true;
    bodyGroup.add(f);
  }

  // Compound-3D Sculpted Rear Quarter Fenders + Supercar Side Air Intakes + Fender Vents
  const rearDeckDrop = style === 'supercar' ? 0.90 : style === 'jeep' ? 0.92 : 0.85;
  const rFenderRightGeo = trackGeo(
    buildSculptedFenderGeometry(
      rearZ,
      cabinRearZ,
      -wheelbaseHalf,
      wheelArchR,
      0.06,
      d.bodyHeight * 0.96,
      d.bodyHeight * rearDeckDrop,
      sideWallW,
      false
    )
  );
  const rFenderLeftGeo = trackGeo(mirrorGeometryX(rFenderRightGeo));
  const fVentGeo = trackGeo(createRoundedBlockGeo(0.035, d.bodyHeight * 0.28, 0.24, 0.01, 2));
  const fStrakeGeo = trackGeo(createRoundedBlockGeo(0.045, 0.016, 0.20, 0.005, 2));
  const sideScoopGeo =
    style === 'supercar' || spec.category === 'supercar' || spec.category === 'tuner'
      ? trackGeo(createRoundedBlockGeo(0.075, d.bodyHeight * 0.42, 0.34, 0.018, 2))
      : null;

  for (const side of [-1, 1]) {
    const rq = new THREE.Mesh(side === 1 ? rFenderRightGeo : rFenderLeftGeo, paintMat);
    rq.position.set(side * (halfW - sideWallW / 2), 0, 0);
    rq.castShadow = isFullDetail;
    rq.receiveShadow = true;
    bodyGroup.add(rq);

    // Front Fender Aero Side Vent & Chrome Strakes
    const fv = new THREE.Mesh(fVentGeo, darkTrimMat);
    fv.position.set(side * (halfW + 0.006), d.bodyHeight * 0.56, hoodStartZ + 0.16);
    bodyGroup.add(fv);
    for (const sy of [-0.04, 0.04]) {
      const st = new THREE.Mesh(fStrakeGeo, chromeMat);
      st.position.set(side * (halfW + 0.012), d.bodyHeight * 0.56 + sy, hoodStartZ + 0.16);
      bodyGroup.add(st);
    }

    // 3D Sculpted Side Air Intake Scoop ahead of Rear Wheel Arch
    if (sideScoopGeo) {
      const scoop = new THREE.Mesh(sideScoopGeo, carbonMat);
      scoop.position.set(side * (halfW + 0.018), d.bodyHeight * 0.50, cabinRearZ + 0.08);
      scoop.rotation.y = side * -0.14;
      bodyGroup.add(scoop);
    }
  }

  // Brushed Chrome Fuel Filler Door on Driver Rear Quarter
  const fuelCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.025, 14)),
    chromeMat
  );
  fuelCap.rotation.z = Math.PI / 2;
  fuelCap.position.set(halfW + 0.01, d.bodyHeight * 0.72, cabinRearZ - 0.22);
  bodyGroup.add(fuelCap);

  // Smooth Rounded Front Fascia Nose + Honeycomb Grille Detailing
  const grilleMeshTex = getCachedHoneycombGrilleTexture();
  const grilleMeshMat = trackMat(
    new THREE.MeshStandardMaterial({ map: grilleMeshTex, roughness: 0.42, metalness: 0.58 })
  );
  const noseGeo = trackGeo(
    createRoundedBlockGeo(d.width - sideWallW * 1.78, d.bodyHeight * 0.62, 0.26, 0.05, 3)
  );
  const noseMesh = new THREE.Mesh(noseGeo, grilleMeshMat);
  noseMesh.position.set(0, d.bodyHeight * 0.36, frontZ - 0.12);
  bodyGroup.add(noseMesh);

  // Smooth painted nose bridge between headlights
  const bridgeGeo = trackGeo(
    createRoundedBlockGeo(d.width - sideWallW * 1.72, d.bodyHeight * 0.16, 0.22, 0.04, 3)
  );
  const bridgeMesh = new THREE.Mesh(bridgeGeo, paintMat);
  bridgeMesh.position.set(0, d.bodyHeight * (frontSlopeDrop - 0.05), frontZ - 0.07);
  bodyGroup.add(bridgeMesh);

  const grilleW = d.width * 0.54;
  const grilleH = d.bodyHeight * 0.42;
  if (style === 'jeep') {
    const surroundGeo = trackGeo(createRoundedBlockGeo(grilleW * 1.06, grilleH * 1.12, 0.06, 0.02, 2));
    const surround = new THREE.Mesh(surroundGeo, paintMat);
    surround.position.set(0, d.bodyHeight * 0.5, frontZ + 0.005);
    bodyGroup.add(surround);

    const slotGeo = trackGeo(createRoundedBlockGeo(0.055, grilleH * 0.82, 0.07, 0.015, 2));
    for (let i = -3; i <= 3; i++) {
      const slot = new THREE.Mesh(slotGeo, darkTrimMat);
      slot.position.set(i * (grilleW * 0.12), d.bodyHeight * 0.5, frontZ + 0.015);
      bodyGroup.add(slot);
    }
  } else if (style === 'luxury') {
    const frameGeo = trackGeo(createRoundedBlockGeo(grilleW * 0.85, grilleH * 1.12, 0.065, 0.02, 2));
    const frame = new THREE.Mesh(frameGeo, chromeMat);
    frame.position.set(0, d.bodyHeight * 0.46, frontZ + 0.01);
    bodyGroup.add(frame);

    const barGeo = trackGeo(createRoundedBlockGeo(0.024, grilleH * 0.98, 0.08, 0.006, 2));
    for (let i = -4; i <= 4; i++) {
      const bar = new THREE.Mesh(barGeo, darkTrimMat);
      bar.position.set(i * 0.072, d.bodyHeight * 0.46, frontZ + 0.018);
      bodyGroup.add(bar);
    }

    const ornGeo = trackGeo(new THREE.ConeGeometry(0.025, 0.09, 10));
    const orn = new THREE.Mesh(ornGeo, chromeMat);
    orn.position.set(0, d.bodyHeight * 0.94, frontZ - 0.09);
    bodyGroup.add(orn);
  } else if (style === 'pickup' || style === 'van') {
    const slatGeo = trackGeo(createRoundedBlockGeo(grilleW, 0.045, 0.06, 0.012, 2));
    for (const yOff of [-0.08, 0, 0.08]) {
      const slat = new THREE.Mesh(slatGeo, chromeMat);
      slat.position.set(0, d.bodyHeight * 0.48 + yOff, frontZ + 0.01);
      bodyGroup.add(slat);
    }
  } else if (style !== 'cybertruck') {
    const frameGeo = trackGeo(createRoundedBlockGeo(grilleW * 0.96, grilleH * 0.72, 0.05, 0.018, 2));
    const frame = new THREE.Mesh(frameGeo, darkTrimMat);
    frame.position.set(0, d.bodyHeight * 0.42, frontZ + 0.005);
    bodyGroup.add(frame);

    const barGeo = trackGeo(createRoundedBlockGeo(grilleW * 0.90, 0.036, 0.06, 0.01, 2));
    const bar = new THREE.Mesh(barGeo, chromeMat);
    bar.position.set(0, d.bodyHeight * 0.42, frontZ + 0.015);
    bodyGroup.add(bar);
  }

  // Smooth Rounded Rear Cargo Floor, Trunk Walls, Audio Subwoofer Rack & Luggage Duffel
  const rearFloorGeo = trackGeo(createRoundedBlockGeo(d.width * 0.88, d.bodyHeight * 0.34, rearLen * 0.90, 0.04, 2));
  const rearFloor = new THREE.Mesh(rearFloorGeo, darkTrimMat);
  rearFloor.position.set(0, d.bodyHeight * 0.18, rearZ + rearLen / 2);
  bodyGroup.add(rearFloor);

  if (isFullDetail && (d.rearStyle === 'trunk' || d.rearStyle === 'hatchback' || d.rearStyle === 'decklid')) {
    const trunkWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.9 }));
    const rearWall = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(d.width * 0.72, d.bodyHeight * 0.34, 0.06, 0.02, 2)),
      trunkWallMat
    );
    rearWall.position.set(0, d.bodyHeight * 0.45, cabinRearZ + 0.04);
    bodyGroup.add(rearWall);

    // Custom Trunk Dual Subwoofer Box + Amplifier
    const subBox = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(d.width * 0.42, 0.22, 0.22, 0.025, 2)),
      trunkWallMat
    );
    subBox.position.set(-d.width * 0.14, d.bodyHeight * 0.44, rearZ + rearLen * 0.65);
    bodyGroup.add(subBox);

    const subConeGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.055, 0.03, 18));
    subConeGeo.rotateX(Math.PI / 2);
    for (const sx of [-d.width * 0.22, -d.width * 0.06]) {
      const sRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.074, 0.009, 8, 18)), chromeMat);
      sRing.position.set(sx, d.bodyHeight * 0.44, rearZ + rearLen * 0.65 - 0.115);
      bodyGroup.add(sRing);
      const sCone = new THREE.Mesh(subConeGeo, darkTrimMat);
      sCone.position.set(sx, d.bodyHeight * 0.44, rearZ + rearLen * 0.65 - 0.105);
      bodyGroup.add(sCone);
    }

    // Leather Weekend Duffel Bag in Trunk
    const bagMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c3e1e, roughness: 0.62 }));
    const duffel = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(0.32, 0.16, 0.22, 0.04, 3)),
      bagMat
    );
    duffel.position.set(d.width * 0.18, d.bodyHeight * 0.42, rearZ + rearLen * 0.48);
    duffel.rotation.y = 0.25;
    bodyGroup.add(duffel);
  }

  // 2. ULTRA-REALISTIC MODULAR AUTOMOTIVE INTERIOR (Full LOD for player car, lightweight silhouette for NPC/traffic)
  const cabinCenterZ = (hoodStartZ + cabinRearZ) / 2;
  const cabinWidth = d.width * 0.90;
  const roofY = d.bodyHeight + d.cabinHeight;
  const driverX = -cabinWidth * 0.22;

  const interiorBuilder = isFullDetail ? buildRealisticCarInterior : buildLightweightCarInterior;
  const interiorOut = interiorBuilder({
    bodyGroup,
    spec,
    config,
    hoodStartZ,
    cabinRearZ,
    cabinCenterZ,
    cabinLen,
    cabinWidth,
    roofY,
    driverX,
    darkTrimMat,
    chromeMat,
    brakeLightMat,
    createRoundedBlockGeo,
    trackGeo,
    trackMat,
    trackTex,
  });

  const {
    steeringWheelMesh,
    speedNeedlePivot,
    rpmNeedlePivot,
    hbLeverPivot,
    materials: interiorMats,
  } = interiorOut;

  const interiorEyeAnchor = new THREE.Object3D();
  interiorEyeAnchor.position.set(driverX, d.bodyHeight + d.cabinHeight * 0.54, cabinCenterZ - 0.14);
  bodyGroup.add(interiorEyeAnchor);

  const hoodCamAnchor = new THREE.Object3D();
  hoodCamAnchor.position.set(0, d.bodyHeight + 0.34, hoodStartZ - 0.05);
  bodyGroup.add(hoodCamAnchor);

  // Articulated Minecraft-Style Driver Seated Inside Cabin Behind Steering Wheel
  let driverRig: MinecraftPersonRig | null = null;
  if (driverPreset) {
    const cabinHeadroom = Math.max(0.55, roofY - 0.24);
    const driverScale = Math.min(0.76, Math.max(0.50, cabinHeadroom / 1.32));
    driverRig = buildMinecraftPerson(driverPreset, driverScale);
    driverRig.root.position.set(driverX, 0.22, cabinCenterZ - 0.14);
    animateMinecraftPerson(driverRig, 0, 0, true, 0, 1);
    bodyGroup.add(driverRig.root);
  }

  // Smooth Cambered Roof + Panoramic Tinted Glass Moonroof + Shark Fin Antenna
  const roofLen = cabinLen * 0.72;
  const tumbleTilt = style === 'jeep' || style === 'van' ? 0.06 : 0.24;
  const roofW = style === 'jeep' || style === 'van' ? cabinWidth * 0.90 : cabinWidth * 0.76;
  if (style === 'cybertruck') {
    const peakGeo = trackGeo(new THREE.ConeGeometry(cabinWidth * 0.62, d.length * 0.82, 4));
    peakGeo.rotateY(Math.PI / 4);
    peakGeo.rotateX(Math.PI / 2);
    peakGeo.scale(1.15, 0.45, 1.0);
    const peak = new THREE.Mesh(peakGeo, paintMat);
    peak.position.set(0, d.bodyHeight + d.cabinHeight * 0.42, cabinCenterZ - 0.25);
    peak.castShadow = true;
    bodyGroup.add(peak);
  } else {
    const roofShape = new THREE.Shape();
    const rHalf = roofLen / 2;
    roofShape.moveTo(-rHalf, 0);
    roofShape.bezierCurveTo(-rHalf * 0.4, 0.085, rHalf * 0.4, 0.085, rHalf, 0);
    roofShape.lineTo(rHalf * 0.94, 0.045);
    roofShape.bezierCurveTo(rHalf * 0.4, 0.135, -rHalf * 0.4, 0.135, -rHalf * 0.94, 0.045);
    roofShape.closePath();

    const roofGeo = trackGeo(
      new THREE.ExtrudeGeometry(roofShape, {
        depth: roofW,
        steps: 8,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.045,
        bevelSegments: 4,
        curveSegments: 16,
      })
    );
    roofGeo.translate(0, 0, -roofW / 2);
    roofGeo.rotateY(-Math.PI / 2);
    // Add compound-3D lateral dome crown + front/back roof plan taper
    const rPos = roofGeo.attributes.position;
    const rHalfW = Math.max(0.2, roofW * 0.5);
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const ry = rPos.getY(i);
      const rz = rPos.getZ(i);
      const nx = rx / rHalfW;
      const nz = rz / Math.max(0.2, rHalf);
      const domeDrop = -(nx * nx) * 0.048;
      const endTaper = 1 - 0.075 * (nz * nz);
      rPos.setXYZ(i, rx * endTaper, ry + domeDrop, rz);
    }
    rPos.needsUpdate = true;
    roofGeo.computeVertexNormals();

    const roofMesh = new THREE.Mesh(roofGeo, paintMat);
    roofMesh.position.set(0, roofY - 0.03, cabinCenterZ - cabinLen * 0.06);
    roofMesh.castShadow = isFullDetail;
    bodyGroup.add(roofMesh);

    if (style !== 'jeep') {
      const moonroof = new THREE.Mesh(
        trackGeo(createRoundedBlockGeo(roofW * 0.74, 0.025, roofLen * 0.54, 0.015, 2)),
        glassMat
      );
      moonroof.position.set(0, roofY + 0.078, cabinCenterZ - cabinLen * 0.02);
      bodyGroup.add(moonroof);
    }

    const finGeo = trackGeo(new THREE.ConeGeometry(0.038, 0.12, 10));
    const fin = new THREE.Mesh(finGeo, darkTrimMat);
    fin.position.set(0, roofY + 0.09, cabinRearZ + 0.24);
    fin.rotation.x = -0.35;
    bodyGroup.add(fin);
  }

  if (style === 'pickup') {
    const barZ = cabinRearZ - 0.16;
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, d.cabinHeight * 0.92, 10));
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, darkTrimMat);
      post.position.set(side * (halfW - sideWallW * 0.6), d.bodyHeight + d.cabinHeight * 0.46, barZ);
      post.rotation.x = 0.28;
      bodyGroup.add(post);
    }
    const crossGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, d.width - sideWallW * 1.1, 10));
    crossGeo.rotateZ(Math.PI / 2);
    const cross = new THREE.Mesh(crossGeo, darkTrimMat);
    cross.position.set(0, roofY - 0.04, barZ + 0.12);
    bodyGroup.add(cross);

    const lampGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14));
    lampGeo.rotateX(Math.PI / 2);
    for (const lx of [-0.24, 0.24]) {
      const lamp = new THREE.Mesh(lampGeo, headlightMat);
      lamp.position.set(lx, roofY + 0.03, barZ + 0.14);
      bodyGroup.add(lamp);
    }
  }

  if (style === 'jeep') {
    const lbGeo = trackGeo(createRoundedBlockGeo(cabinWidth * 0.82, 0.065, 0.08, 0.02, 2));
    const lb = new THREE.Mesh(lbGeo, darkTrimMat);
    lb.position.set(0, roofY + 0.065, hoodStartZ - 0.22);
    bodyGroup.add(lb);
    const lbGlowGeo = trackGeo(createRoundedBlockGeo(cabinWidth * 0.76, 0.035, 0.02, 0.008, 2));
    const lbGlow = new THREE.Mesh(lbGlowGeo, headlightMat);
    lbGlow.position.set(0, roofY + 0.065, hoodStartZ - 0.175);
    bodyGroup.add(lbGlow);
  }

  // Bowed Curved Windshield Glass + Wiper Blades
  const wsRise = d.cabinHeight;
  const wsRun = cabinLen * 0.24;
  const wsLen = Math.hypot(wsRise, wsRun);
  const wsAngle = Math.atan2(wsRun, wsRise);
  const wsGeo = trackGeo(createCurvedGlassGeo(cabinWidth * 0.88, wsLen, 0.026, 0.075));
  const wsMesh = new THREE.Mesh(wsGeo, glassMat);
  wsMesh.position.set(0, d.bodyHeight + wsRise / 2, hoodStartZ - wsRun / 2);
  wsMesh.rotation.x = -wsAngle;
  bodyGroup.add(wsMesh);

  const wiperGeo = trackGeo(createRoundedBlockGeo(0.42, 0.018, 0.02, 0.005, 2));
  for (const wx of [-cabinWidth * 0.18, cabinWidth * 0.18]) {
    const wiper = new THREE.Mesh(wiperGeo, darkTrimMat);
    wiper.position.set(wx, d.bodyHeight + 0.02, hoodStartZ - 0.03);
    wiper.rotation.z = 0.08;
    bodyGroup.add(wiper);
  }

  if (d.rearStyle === 'trunk' || d.rearStyle === 'decklid') {
    const rwRun = cabinLen * 0.24;
    const rwLen = Math.hypot(wsRise * 0.88, rwRun);
    const rwAngle = Math.atan2(rwRun, wsRise * 0.88);
    const rwGeo = trackGeo(createCurvedGlassGeo(cabinWidth * 0.82, rwLen, 0.026, -0.065));
    const rw = new THREE.Mesh(rwGeo, glassMat);
    rw.position.set(0, d.bodyHeight + wsRise * 0.48, cabinRearZ + rwRun * 0.45);
    rw.rotation.x = rwAngle;
    bodyGroup.add(rw);
  }

  // Smooth Cylindrical / Rounded A-Pillars & C-Pillars
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.042, wsLen, 10));
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, darkTrimMat);
    p.position.set(
      side * ((cabinWidth * 0.46 + roofW * 0.5) * 0.5),
      d.bodyHeight + wsRise / 2,
      hoodStartZ - wsRun / 2
    );
    p.rotation.x = -wsAngle;
    p.rotation.z = side * tumbleTilt * 0.65;
    bodyGroup.add(p);
  }

  const cPillarGeo = trackGeo(createRoundedBlockGeo(0.085, d.cabinHeight * 1.06, 0.15, 0.03, 3));
  for (const side of [-1, 1]) {
    const cp = new THREE.Mesh(cPillarGeo, paintMat);
    cp.position.set(
      side * ((cabinWidth * 0.45 + roofW * 0.5) * 0.5),
      d.bodyHeight + d.cabinHeight / 2,
      cabinRearZ + 0.08
    );
    cp.rotation.x = style === 'jeep' || style === 'van' ? 0.05 : 0.24;
    cp.rotation.z = side * tumbleTilt * 0.65;
    bodyGroup.add(cp);
  }

  // 3. Articulated Compound-3D Doors (Convex Stamped Door Skin + Teardrop Side Mirrors + Curved Tumblehome Glass)
  const doorLen = cabinLen * 0.88;
  const doorThick = 0.095;
  const sculptedDoorRightGeo = trackGeo(buildSculptedDoorGeometry(doorThick, d.bodyHeight * 0.72, doorLen));
  const sculptedDoorLeftGeo = trackGeo(mirrorGeometryX(sculptedDoorRightGeo));
  const mirrorCapGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
  mirrorCapGeo.scale(1.35, 0.72, 1.05);
  const mirrorStalkGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.11, 8));
  mirrorStalkGeo.rotateZ(Math.PI / 2);

  const buildSideDoor = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (halfW - doorThick * 0.48), d.bodyHeight * 0.55, hoodStartZ - 0.04);

    const panel = new THREE.Mesh(side === 1 ? sculptedDoorRightGeo : sculptedDoorLeftGeo, paintMat);
    panel.castShadow = isFullDetail;
    pivot.add(panel);

    if (isFullDetail) {
      addDoorInteriorPanel(
        pivot,
        side,
        doorThick,
        doorLen,
        d.bodyHeight,
        interiorMats,
        chromeMat,
        darkTrimMat,
        createRoundedBlockGeo,
        trackGeo
      );
    }

    const trimLineGeo = trackGeo(createRoundedBlockGeo(0.024, 0.045, doorLen * 0.82, 0.01, 2));
    const trimLine = new THREE.Mesh(trimLineGeo, style === 'supercar' ? carbonMat : darkTrimMat);
    trimLine.position.set(side * 0.046, -d.bodyHeight * 0.14, -doorLen * 0.5);
    pivot.add(trimLine);

    const winGeo = trackGeo(createRoundedBlockGeo(0.024, d.cabinHeight * 0.82, doorLen * 0.84, 0.008, 2));
    const win = new THREE.Mesh(winGeo, glassMat);
    win.position.set(
      -side * (Math.sin(tumbleTilt) * d.cabinHeight * 0.36),
      d.bodyHeight * 0.36 + d.cabinHeight * 0.38,
      -doorLen * 0.52
    );
    win.rotation.z = side * tumbleTilt;
    pivot.add(win);

    // Teardrop Sculpted Aerodynamic Side Mirror + Stalk
    const stalk = new THREE.Mesh(mirrorStalkGeo, darkTrimMat);
    stalk.position.set(side * 0.06, d.bodyHeight * 0.40, -0.17);
    pivot.add(stalk);

    const mirror = new THREE.Mesh(mirrorCapGeo, paintMat);
    mirror.position.set(side * 0.12, d.bodyHeight * 0.43, -0.18);
    mirror.castShadow = isFullDetail;
    pivot.add(mirror);

    const mGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.045, 12)), chromeMat);
    mGlass.scale.set(1.45, 0.78, 1);
    mGlass.position.set(side * 0.12, d.bodyHeight * 0.43, -0.248);
    mGlass.rotation.y = Math.PI;
    pivot.add(mGlass);

    // Side Mirror Amber Turn Indicator Repeater Strip (+X is left, -X is right)
    const mirrorTurnGeo = trackGeo(createRoundedBlockGeo(0.09, 0.016, 0.02, 0.004, 2));
    const mirrorTurn = new THREE.Mesh(mirrorTurnGeo, side === 1 ? leftTurnMat : rightTurnMat);
    mirrorTurn.position.set(side * 0.135, d.bodyHeight * 0.43, -0.118);
    pivot.add(mirrorTurn);

    const handleGeo = trackGeo(createRoundedBlockGeo(0.04, 0.032, 0.16, 0.012, 2));
    const handle = new THREE.Mesh(handleGeo, chromeMat);
    handle.position.set(side * 0.056, d.bodyHeight * 0.22, -doorLen * 0.78);
    pivot.add(handle);

    return pivot;
  };

  const leftDoorPivot = buildSideDoor(1);
  const rightDoorPivot = buildSideDoor(-1);
  bodyGroup.add(leftDoorPivot, rightDoorPivot);

  // 4. Articulated Compound-3D Crowned & Sculpted Aerodynamic Hood / Bonnet
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, d.bodyHeight * 0.95, hoodStartZ);
  const hoodW = d.width - sideWallW * 1.88;
  const hDrop = d.bodyHeight * (0.95 - frontSlopeDrop);
  const hasPowerDome = spec.category === 'muscle' || spec.category === 'supercar' || spec.category === 'tuner';

  const hoodPanelGeo = trackGeo(buildSculptedHoodGeometry(hoodW, hoodLen, hDrop, hasPowerDome));
  const hoodPanel = new THREE.Mesh(hoodPanelGeo, paintMat);
  hoodPanel.castShadow = isFullDetail;
  hoodPivot.add(hoodPanel);

  if (style === 'pickup' || spec.category === 'muscle') {
    const bulgeGeo = trackGeo(createRoundedBlockGeo(hoodW * 0.36, 0.042, hoodLen * 0.44, 0.02, 2));
    const bulge = new THREE.Mesh(bulgeGeo, style === 'pickup' ? darkTrimMat : paintMat);
    bulge.position.set(0, -hDrop * 0.44 + 0.042, hoodLen * 0.46);
    bulge.rotation.x = Math.atan2(hDrop, hoodLen);
    hoodPivot.add(bulge);
  }
  bodyGroup.add(hoodPivot);

  // 5. Detailed Engine Bay (Full LOD builds radiator, fans, strut brace, battery, coolant, intake & V6–V16 block)
  if (isFullDetail) {
  const bayW = d.width - sideWallW * 2.05;
  const bayBottom = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(bayW, 0.06, hoodLen * 0.88, 0.02, 2)),
    darkTrimMat
  );
  bayBottom.position.set(0, d.bodyHeight * 0.22, frontZ - hoodLen * 0.48);
  bodyGroup.add(bayBottom);

  // Radiator Core Support + Twin Electric Fans behind Grille
  const radCore = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(bayW * 0.78, d.bodyHeight * 0.38, 0.06, 0.015, 2)),
    chromeMat
  );
  radCore.position.set(0, d.bodyHeight * 0.42, frontZ - 0.18);
  bodyGroup.add(radCore);

  const fanShroudGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.016, 8, 18));
  for (const fx of [-bayW * 0.19, bayW * 0.19]) {
    const fRing = new THREE.Mesh(fanShroudGeo, darkTrimMat);
    fRing.position.set(fx, d.bodyHeight * 0.42, frontZ - 0.22);
    bodyGroup.add(fRing);
  }

  // Anodized Red/Chrome Strut Tower Brace Bar
  const strutMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.72, roughness: 0.24 }));
  const strutBar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, bayW * 0.94, 12)),
    strutMat
  );
  strutBar.rotation.z = Math.PI / 2;
  strutBar.position.set(0, d.bodyHeight * 0.76, hoodStartZ + hoodLen * 0.34);
  bodyGroup.add(strutBar);

  // Car Battery + Coolant Tank + Cold Air Intake Cone
  const batt = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.20, 0.18, 0.24, 0.015, 2)),
    darkTrimMat
  );
  batt.position.set(bayW * 0.36, d.bodyHeight * 0.38, hoodStartZ + hoodLen * 0.32);
  bodyGroup.add(batt);
  const battPlus = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.04, 0.025, 0.04, 0.005, 2)),
    strutMat
  );
  battPlus.position.set(bayW * 0.34, d.bodyHeight * 0.48, hoodStartZ + hoodLen * 0.28);
  bodyGroup.add(battPlus);

  const coolantTank = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.085, 12, 10)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, transparent: true, opacity: 0.85 }))
  );
  coolantTank.position.set(-bayW * 0.36, d.bodyHeight * 0.46, hoodStartZ + hoodLen * 0.30);
  bodyGroup.add(coolantTank);

  const intakeCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.075, 0.15, 14)),
    strutMat
  );
  intakeCone.rotation.x = Math.PI / 2;
  intakeCone.position.set(-bayW * 0.28, d.bodyHeight * 0.54, frontZ - hoodLen * 0.24);
  bodyGroup.add(intakeCone);

  const engineGroup = new THREE.Group();
  engineGroup.position.set(0, d.bodyHeight * 0.48, frontZ - hoodLen * 0.48);
  const blockColor =
    config.engineType === 'v16_quad'
      ? 0xf59e0b
      : config.engineType === 'v12_hyper'
        ? 0xdc2626
        : config.engineType === 'v10_screamer'
          ? 0xeab308
          : config.engineType === 'v8_muscle'
            ? 0x2563eb
            : config.engineType === 'v6_twin'
              ? 0x06b6d4
              : 0x64748b;
  const blockMat = trackMat(new THREE.MeshStandardMaterial({ color: blockColor, metalness: 0.78, roughness: 0.22 }));
  const headerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.9, roughness: 0.22 }));
  const blockW =
    config.engineType === 'i4_turbo'
      ? 0.34
      : config.engineType === 'v16_quad'
        ? 0.68
        : 0.56;
  const blockL =
    config.engineType === 'v16_quad'
      ? hoodLen * 0.80
      : config.engineType === 'v12_hyper'
        ? hoodLen * 0.72
        : hoodLen * 0.56;
  const blockGeo = trackGeo(createRoundedBlockGeo(blockW, 0.30, blockL, 0.04, 2));
  engineGroup.add(new THREE.Mesh(blockGeo, blockMat));

  // Brushed Oil Cap & Front Pulley Belt
  const pulley = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 16)),
    chromeMat
  );
  pulley.rotation.x = Math.PI / 2;
  pulley.position.set(0, -0.02, blockL * 0.52);
  engineGroup.add(pulley);

  const bankCount =
    config.engineType === 'v16_quad'
      ? 8
      : config.engineType === 'v12_hyper'
        ? 6
        : config.engineType === 'v10_screamer'
          ? 5
          : config.engineType === 'v8_muscle'
            ? 4
            : config.engineType === 'v6_twin'
              ? 3
              : 4;
  const runnerGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 10));
  runnerGeo.rotateZ(Math.PI / 2);
  const headerGeo = trackGeo(new THREE.TorusGeometry(0.075, 0.018, 8, 14, Math.PI));
  if (config.engineType === 'i4_turbo') {
    for (let i = 0; i < 4; i++) {
      const zOff = (i / 3 - 0.5) * (blockL * 0.75);
      const r = new THREE.Mesh(runnerGeo, chromeMat);
      r.position.set(0, 0.16, zOff);
      engineGroup.add(r);
    }
  } else {
    for (let i = 0; i < bankCount; i++) {
      const zOff = (i / Math.max(1, bankCount - 1) - 0.5) * (blockL * 0.78);
      for (const side of [-1, 1]) {
        const r = new THREE.Mesh(runnerGeo, chromeMat);
        r.position.set(side * (blockW * 0.26), 0.16, zOff);
        r.rotation.z = side * 0.32;
        engineGroup.add(r);

        const hdr = new THREE.Mesh(headerGeo, headerMat);
        hdr.position.set(side * (blockW * 0.54), 0.03, zOff);
        hdr.rotation.y = side * (Math.PI / 2);
        engineGroup.add(hdr);
      }
    }
  }
  bodyGroup.add(engineGroup);
  }

  // 6. Swappable Turbo / Supercharger / Nitrous Forced Induction
  if (config.turboStyle === 'single_big') {
    const snailGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.045, 12, 20));
    const snail = new THREE.Mesh(snailGeo, chromeMat);
    snail.position.set(0.12, d.bodyHeight * 0.52, frontZ - hoodLen * 0.22);
    bodyGroup.add(snail);
  } else if (config.turboStyle === 'twin_intercooler') {
    const icGeo = trackGeo(createRoundedBlockGeo(d.width * 0.52, 0.22, 0.12, 0.02, 2));
    const ic = new THREE.Mesh(icGeo, chromeMat);
    ic.position.set(0, d.bodyHeight * 0.32, frontZ + 0.02);
    bodyGroup.add(ic);
  } else if (config.turboStyle === 'blower') {
    const blowerGeo = trackGeo(createRoundedBlockGeo(0.32, 0.22, 0.44, 0.03, 2));
    const blower = new THREE.Mesh(blowerGeo, chromeMat);
    blower.position.set(0, 0.08, hoodLen * 0.45);
    hoodPivot.add(blower);

    const scoopGeo = trackGeo(createRoundedBlockGeo(0.28, 0.12, 0.20, 0.025, 2));
    const scoop = new THREE.Mesh(
      scoopGeo,
      trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.6, roughness: 0.3 }))
    );
    scoop.position.set(0, 0.20, hoodLen * 0.52);
    hoodPivot.add(scoop);
  } else if (config.turboStyle === 'quad_carbon' || config.turboStyle === 'nitro_biturbo') {
    const plenumGeo = trackGeo(createRoundedBlockGeo(0.48, 0.10, 0.44, 0.03, 2));
    const plenum = new THREE.Mesh(plenumGeo, carbonMat);
    plenum.position.set(0, 0.025, hoodLen * 0.45);
    hoodPivot.add(plenum);

    const turboGeo = trackGeo(new THREE.TorusGeometry(0.09, 0.036, 10, 18));
    for (const side of [-1, 1]) {
      const t = new THREE.Mesh(turboGeo, chromeMat);
      t.position.set(side * 0.22, d.bodyHeight * 0.35, frontZ + 0.03);
      bodyGroup.add(t);
    }

    if (config.turboStyle === 'nitro_biturbo') {
      const icGeo = trackGeo(createRoundedBlockGeo(d.width * 0.56, 0.24, 0.12, 0.02, 2));
      const icMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x06b6d4, metalness: 0.85, roughness: 0.16 }));
      const ic = new THREE.Mesh(icGeo, icMat);
      ic.position.set(0, d.bodyHeight * 0.32, frontZ + 0.02);
      bodyGroup.add(ic);

      const nosGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.26, 12));
      nosGeo.rotateX(Math.PI / 2);
      for (const side of [-1, 1]) {
        const nos = new THREE.Mesh(nosGeo, icMat);
        nos.position.set(side * 0.26, d.bodyHeight * 0.64, frontZ - hoodLen * 0.45);
        bodyGroup.add(nos);
      }
    }
  }

  // 7. Articulated Smooth Rear Hatch / Tailgate / Sculpted Trunk Decklid
  const trunkPivot = new THREE.Group();
  const rearInnerW = d.width - sideWallW * 1.94;

  if (d.rearStyle === 'hatchback') {
    trunkPivot.position.set(0, roofY, cabinRearZ - 0.05);
    const gateH = roofY - d.bodyHeight * 0.28;
    const hatchPanelGeo = trackGeo(createRoundedBlockGeo(rearInnerW, gateH * 0.55, 0.09, 0.035, 3));
    const hatchPanel = new THREE.Mesh(hatchPanelGeo, paintMat);
    hatchPanel.position.set(0, -gateH * 0.72, -(rearLen * 0.72));
    hatchPanel.castShadow = true;
    trunkPivot.add(hatchPanel);

    const hatchWinGeo = trackGeo(createCurvedGlassGeo(rearInnerW * 0.88, gateH * 0.46, 0.03, -0.05));
    const hatchWin = new THREE.Mesh(hatchWinGeo, glassMat);
    hatchWin.position.set(0, -gateH * 0.25, -(rearLen * 0.42));
    hatchWin.rotation.x = Math.atan2(rearLen * 0.65, gateH * 0.5);
    trunkPivot.add(hatchWin);

    if (style === 'jeep') {
      const spareTireGeo = trackGeo(buildRoundedTireGeometry(d.wheelRadius * 0.86, d.wheelWidth * 0.88));
      spareTireGeo.rotateY(Math.PI / 2);
      const spareTire = new THREE.Mesh(spareTireGeo, darkTrimMat);
      spareTire.position.set(0, -gateH * 0.68, -(rearLen * 0.86) - d.wheelWidth * 0.45);
      trunkPivot.add(spareTire);

      const spareRimGeo = trackGeo(
        new THREE.CylinderGeometry(d.wheelRadius * 0.52, d.wheelRadius * 0.52, d.wheelWidth * 0.92, 18)
      );
      spareRimGeo.rotateX(Math.PI / 2);
      const spareRim = new THREE.Mesh(spareRimGeo, chromeMat);
      spareRim.position.copy(spareTire.position);
      trunkPivot.add(spareRim);
    }
  } else if (d.rearStyle === 'tailgate') {
    trunkPivot.position.set(0, d.bodyHeight * 0.30, rearZ + 0.05);
    const gateGeo = trackGeo(createRoundedBlockGeo(rearInnerW, d.bodyHeight * 0.62, 0.09, 0.03, 3));
    const gate = new THREE.Mesh(gateGeo, paintMat);
    gate.position.set(0, d.bodyHeight * 0.31, 0);
    gate.castShadow = true;
    trunkPivot.add(gate);
  } else {
    trunkPivot.position.set(0, d.bodyHeight * 0.94, cabinRearZ);
    const deckGeo = trackGeo(createRoundedBlockGeo(rearInnerW, 0.075, rearLen * 0.92, 0.032, 3));
    const deck = new THREE.Mesh(deckGeo, paintMat);
    deck.position.set(0, 0, -rearLen * 0.46);
    deck.castShadow = true;
    trunkPivot.add(deck);

    if (style === 'supercar') {
      const slatGeo = trackGeo(createRoundedBlockGeo(rearInnerW * 0.72, 0.03, 0.08, 0.01, 2));
      for (let i = 0; i < 4; i++) {
        const s = new THREE.Mesh(slatGeo, carbonMat);
        s.position.set(0, 0.04, -rearLen * (0.24 + i * 0.16));
        s.rotation.x = 0.2;
        trunkPivot.add(s);
      }
    }
  }
  bodyGroup.add(trunkPivot);

  // 8. Wrap-Around Aerodynamic Curved Front & Rear Bumpers + Exhausts + License Plates
  const fBumpZ = frontZ + 0.07;
  const rBumpZ = rearZ - 0.07;

  if (config.bumperStyle === 'baja') {
    const bullGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.035, d.width * 0.82, 12));
    bullGeo.rotateZ(Math.PI / 2);
    const bull = new THREE.Mesh(bullGeo, darkTrimMat);
    bull.position.set(0, d.bodyHeight * 0.34, fBumpZ + 0.08);
    bodyGroup.add(bull);

    const bullTop = new THREE.Mesh(bullGeo, darkTrimMat);
    bullTop.position.set(0, d.bodyHeight * 0.58, fBumpZ + 0.05);
    bodyGroup.add(bullTop);
  } else if (config.bumperStyle === 'gt_aero') {
    const splitGeo = trackGeo(createRoundedBlockGeo(d.width * 1.04, 0.048, 0.34, 0.02, 3));
    const split = new THREE.Mesh(splitGeo, carbonMat);
    split.position.set(0, 0.05, fBumpZ + 0.06);
    bodyGroup.add(split);

    const diffGeo = trackGeo(createRoundedBlockGeo(d.width * 0.94, 0.14, 0.24, 0.03, 3));
    const diff = new THREE.Mesh(diffGeo, carbonMat);
    diff.position.set(0, 0.10, rBumpZ - 0.02);
    bodyGroup.add(diff);
  } else {
    const bMat = config.bumperStyle === 'street' ? paintMat : darkTrimMat;
    const bw = d.width * 0.49;
    const bShape = new THREE.Shape();
    bShape.moveTo(-bw, -0.17);
    bShape.lineTo(-bw * 0.92, 0.04);
    bShape.bezierCurveTo(-bw * 0.45, 0.145, bw * 0.45, 0.145, bw * 0.92, 0.04);
    bShape.lineTo(bw, -0.17);
    bShape.bezierCurveTo(bw * 0.45, -0.04, -bw * 0.45, -0.04, -bw, -0.17);
    bShape.closePath();

    const curvedBumpGeo = trackGeo(
      new THREE.ExtrudeGeometry(bShape, {
        depth: 0.19,
        bevelEnabled: true,
        bevelThickness: 0.045,
        bevelSize: 0.032,
        bevelSegments: 4,
        curveSegments: 20,
      })
    );
    curvedBumpGeo.rotateX(-Math.PI / 2);
    curvedBumpGeo.computeVertexNormals();

    const fB = new THREE.Mesh(curvedBumpGeo, bMat);
    fB.position.set(0, 0.03, frontZ + 0.04);
    fB.castShadow = isFullDetail;
    bodyGroup.add(fB);

    const chinGeo = trackGeo(createRoundedBlockGeo(d.width * 0.88, 0.038, 0.22, 0.015, 2));
    const chin = new THREE.Mesh(chinGeo, darkTrimMat);
    chin.position.set(0, 0.025, fBumpZ + 0.03);
    bodyGroup.add(chin);

    const rB = new THREE.Mesh(curvedBumpGeo, bMat);
    rB.rotation.y = Math.PI;
    rB.position.set(0, 0.06, rearZ - 0.04);
    rB.castShadow = isFullDetail;
    bodyGroup.add(rB);
  }

  // Sculpted 4-Fin Rear Aero Diffuser Strakes + Front Corner Brake Ducts (merged)
  const aeroTrimParts: THREE.BufferGeometry[] = [];
  const finBase = createRoundedBlockGeo(0.024, 0.12, 0.24, 0.008, 1);
  for (const fx of [-halfW * 0.42, -halfW * 0.16, halfW * 0.16, halfW * 0.42]) {
    const fg = finBase.clone();
    fg.translate(fx, 0.075, rBumpZ - 0.04);
    aeroTrimParts.push(fg);
  }
  finBase.dispose();
  const ductBase = createRoundedBlockGeo(0.22, 0.10, 0.08, 0.015, 1);
  for (const side of [-1, 1]) {
    const dg = ductBase.clone();
    dg.rotateY(side * 0.22);
    dg.translate(side * (halfW * 0.68), d.bodyHeight * 0.26, frontZ + 0.015);
    aeroTrimParts.push(dg);
  }
  ductBase.dispose();
  const mergedAeroGeo = trackGeo(mergeNormalizedGeometries(aeroTrimParts));
  bodyGroup.add(new THREE.Mesh(mergedAeroGeo, carbonMat));

  // Swappable Exhaust System (Dual Chrome / Quad Burnt Titanium / Center Hyper / Side Muscle Pipes)
  const exhaustStyle = config.exhaustStyle ?? (style === 'supercar' ? 'quad_ti' : 'dual');
  const tipGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.18, 16, 1, true));
  tipGeo.rotateX(Math.PI / 2);
  const burntTiMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.94, roughness: 0.14, envMapIntensity: 1.9 })
  );
  const exhaustInnerMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x05070b }));
  const innerPlugGeo = trackGeo(new THREE.CircleGeometry(0.042, 14));
  innerPlugGeo.rotateY(Math.PI);

  const exhaustFlameGroups: THREE.Group[] = [];
  const flameOuterGeo = trackGeo(new THREE.ConeGeometry(0.056, 0.58, 12, 1, true));
  flameOuterGeo.translate(0, 0.29, 0);
  flameOuterGeo.rotateX(-Math.PI / 2);
  const flameInnerGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.38, 10, 1, true));
  flameInnerGeo.translate(0, 0.19, 0);
  flameInnerGeo.rotateX(-Math.PI / 2);
  const flameCoreDiscGeo = trackGeo(new THREE.CircleGeometry(0.043, 12));
  flameCoreDiscGeo.rotateY(Math.PI);

  const exhaustOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff6b00,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const exhaustFlameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const attachExhaustFlame = (fx: number, fy: number, fz: number, yaw = 0) => {
    const fg = new THREE.Group();
    fg.position.set(fx, fy, fz);
    fg.rotation.y = yaw;
    fg.visible = false;
    const outerMesh = new THREE.Mesh(flameOuterGeo, exhaustOuterMat);
    const innerMesh = new THREE.Mesh(flameInnerGeo, exhaustFlameInnerMat);
    const boreGlow = new THREE.Mesh(flameCoreDiscGeo, exhaustFlameInnerMat);
    boreGlow.position.z = 0.02;
    fg.add(outerMesh, innerMesh, boreGlow);
    bodyGroup.add(fg);
    exhaustFlameGroups.push(fg);
  };

  if (exhaustStyle === 'side_pipes') {
    const sidePipeGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, cabinLen * 0.74, 14));
    sidePipeGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const sp = new THREE.Mesh(sidePipeGeo, chromeMat);
      sp.position.set(side * (halfW + 0.03), 0.075, cabinCenterZ);
      bodyGroup.add(sp);
      attachExhaustFlame(side * (halfW + 0.04), 0.075, cabinCenterZ - cabinLen * 0.37, side * 0.32);
    }
  } else if (exhaustStyle === 'center_hyper') {
    const surround = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(0.42, 0.15, 0.16, 0.03, 2)),
      carbonMat
    );
    surround.position.set(0, 0.14, rBumpZ - 0.04);
    bodyGroup.add(surround);
    for (const [px, py] of [
      [-0.08, 0.17],
      [0.08, 0.17],
      [-0.08, 0.10],
      [0.08, 0.10],
    ]) {
      const p = new THREE.Mesh(tipGeo, burntTiMat);
      p.position.set(px, py, rBumpZ - 0.08);
      bodyGroup.add(p);
      const bore = new THREE.Mesh(innerPlugGeo, exhaustInnerMat);
      bore.position.set(px, py, rBumpZ - 0.165);
      bodyGroup.add(bore);
      attachExhaustFlame(px, py, rBumpZ - 0.16);
    }
  } else {
    const isQuad = exhaustStyle === 'quad_ti';
    const pipeOffsets = isQuad
      ? [-halfW * 0.68, -halfW * 0.54, halfW * 0.54, halfW * 0.68]
      : [-halfW * 0.58, halfW * 0.58];
    const tipMat = isQuad ? burntTiMat : chromeMat;
    for (const px of pipeOffsets) {
      const pipe = new THREE.Mesh(tipGeo, tipMat);
      pipe.position.set(px, 0.085, rBumpZ - 0.06);
      bodyGroup.add(pipe);
      const bore = new THREE.Mesh(innerPlugGeo, exhaustInnerMat);
      bore.position.set(px, 0.085, rBumpZ - 0.145);
      bodyGroup.add(bore);
      attachExhaustFlame(px, 0.085, rBumpZ - 0.14);
    }
  }

  let exhaustLight: THREE.PointLight | null = null;
  if (isFullDetail) {
    exhaustLight = new THREE.PointLight(0xff7b1a, 0, 6.2, 2);
    exhaustLight.position.set(0, 0.18, rBumpZ - 0.35);
    bodyGroup.add(exhaustLight);
  }

  const plateTex = getCachedLicensePlateTexture(spec.region);
  const plateMat = trackMat(new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.32 }));
  const plateGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.115));
  const fPlate = new THREE.Mesh(plateGeo, plateMat);
  fPlate.position.set(0, d.bodyHeight * 0.22, fBumpZ + 0.108);
  const rPlate = new THREE.Mesh(plateGeo, plateMat);
  rPlate.position.set(0, d.bodyHeight * 0.42, rearZ - 0.025);
  rPlate.rotation.y = Math.PI;
  bodyGroup.add(fPlate, rPlate);

  // 9. Swappable Curved Spoiler / Wing / Roof Rack
  if (config.spoilerStyle === 'ducktail') {
    const duckGeo = trackGeo(createRoundedBlockGeo(d.width * 0.88, 0.12, 0.16, 0.035, 3));
    const duck = new THREE.Mesh(duckGeo, paintMat);
    duck.position.set(0, d.bodyHeight * 1.0, rearZ + 0.12);
    duck.rotation.x = 0.28;
    bodyGroup.add(duck);
  } else if (config.spoilerStyle === 'gt_wing') {
    const wingY = d.bodyHeight + 0.34;
    const strutGeo = trackGeo(createRoundedBlockGeo(0.04, 0.34, 0.16, 0.012, 2));
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(strutGeo, darkTrimMat);
      st.position.set(side * (d.width * 0.28), d.bodyHeight + 0.16, rearZ + 0.20);
      bodyGroup.add(st);
    }
    const bladeGeo = trackGeo(createRoundedBlockGeo(d.width * 1.04, 0.05, 0.28, 0.02, 3));
    const blade = new THREE.Mesh(bladeGeo, carbonMat);
    blade.position.set(0, wingY, rearZ + 0.14);
    blade.rotation.x = 0.12;
    blade.castShadow = true;
    bodyGroup.add(blade);
  } else if (config.spoilerStyle === 'roof_rack') {
    const rackGeo = trackGeo(createRoundedBlockGeo(cabinWidth * 0.88, 0.06, roofLen * 0.85, 0.02, 2));
    const rack = new THREE.Mesh(rackGeo, darkTrimMat);
    rack.position.set(0, roofY + 0.08, cabinCenterZ - cabinLen * 0.06);
    bodyGroup.add(rack);
  }

  // 10. Multi-Element Glass-Covered Projector Headlights, LED Taillights & Left/Right Turn Indicators
  if (style === 'jeep') {
    const bezelGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 20));
    bezelGeo.rotateX(Math.PI / 2);
    const roundHlGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.055, 20));
    roundHlGeo.rotateX(Math.PI / 2);
    const fTurnGeo = trackGeo(createRoundedBlockGeo(0.11, 0.05, 0.055, 0.015, 2));
    const tlGeo = trackGeo(createRoundedBlockGeo(0.24, 0.14, 0.06, 0.02, 2));
    const rTurnGeo = trackGeo(createRoundedBlockGeo(0.22, 0.045, 0.062, 0.012, 2));
    for (const side of [-1, 1]) {
      const turnMat = side === 1 ? leftTurnMat : rightTurnMat;
      const bz = new THREE.Mesh(bezelGeo, darkTrimMat);
      bz.position.set(side * (halfW * 0.68), d.bodyHeight * 0.54, frontZ + 0.004);
      const hl = new THREE.Mesh(roundHlGeo, headlightMat);
      hl.position.set(side * (halfW * 0.68), d.bodyHeight * 0.54, frontZ + 0.012);
      const fTurn = new THREE.Mesh(fTurnGeo, turnMat);
      fTurn.position.set(side * (halfW * 0.85), d.bodyHeight * 0.43, frontZ + 0.01);
      bodyGroup.add(bz, hl, fTurn);

      const tl = new THREE.Mesh(tlGeo, brakeLightMat);
      tl.position.set(side * (halfW * 0.72), d.bodyHeight * 0.58, rearZ - 0.01);
      const rTurn = new THREE.Mesh(rTurnGeo, turnMat);
      rTurn.position.set(side * (halfW * 0.72), d.bodyHeight * 0.49, rearZ - 0.012);
      bodyGroup.add(tl, rTurn);
    }
  } else if (style === 'cybertruck') {
    const barHlGeo = trackGeo(createRoundedBlockGeo(d.width * 0.92, 0.055, 0.05, 0.015, 2));
    const hlBar = new THREE.Mesh(barHlGeo, headlightMat);
    hlBar.position.set(0, d.bodyHeight * 0.72, frontZ + 0.01);
    const tlBar = new THREE.Mesh(barHlGeo, brakeLightMat);
    tlBar.position.set(0, d.bodyHeight * 0.76, rearZ - 0.01);
    bodyGroup.add(hlBar, tlBar);

    const ctTurnGeo = trackGeo(createRoundedBlockGeo(0.18, 0.045, 0.06, 0.01, 2));
    for (const side of [-1, 1]) {
      const turnMat = side === 1 ? leftTurnMat : rightTurnMat;
      const fTurn = new THREE.Mesh(ctTurnGeo, turnMat);
      fTurn.position.set(side * (halfW * 0.76), d.bodyHeight * 0.62, frontZ + 0.014);
      const rTurn = new THREE.Mesh(ctTurnGeo, turnMat);
      rTurn.position.set(side * (halfW * 0.76), d.bodyHeight * 0.67, rearZ - 0.014);
      bodyGroup.add(fTurn, rTurn);
    }
  } else {
    const housingGeo = trackGeo(createRoundedBlockGeo(0.36, 0.13, 0.055, 0.024, 3));
    const lensGeo = trackGeo(createRoundedBlockGeo(0.37, 0.135, 0.02, 0.02, 2));
    const projGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.065, 16));
    projGeo.rotateX(Math.PI / 2);
    const drlGeo = trackGeo(createRoundedBlockGeo(0.32, 0.022, 0.06, 0.008, 2));
    const turnGeo = trackGeo(createRoundedBlockGeo(0.09, 0.045, 0.06, 0.01, 2));
    const tlGeo = trackGeo(createRoundedBlockGeo(0.36, 0.085, 0.06, 0.02, 3));
    const rTurnGeo = trackGeo(createRoundedBlockGeo(0.26, 0.032, 0.062, 0.008, 2));

    for (const side of [-1, 1]) {
      const hx = side * (halfW * 0.68);
      const hy = d.bodyHeight * 0.58;
      const turnMat = side === 1 ? leftTurnMat : rightTurnMat;
      const yawWrap = side * -0.18;

      const fPod = new THREE.Group();
      fPod.position.set(hx, hy, frontZ - 0.01);
      fPod.rotation.y = yawWrap;
      fPod.add(new THREE.Mesh(housingGeo, darkTrimMat));

      const p1 = new THREE.Mesh(projGeo, headlightMat);
      p1.position.set(-side * 0.06, 0.01, 0.014);
      const p2 = new THREE.Mesh(projGeo, headlightMat);
      p2.position.set(side * 0.05, 0.01, 0.014);
      const drl = new THREE.Mesh(drlGeo, headlightMat);
      drl.position.set(0, -0.04, 0.014);
      const turn = new THREE.Mesh(turnGeo, turnMat);
      turn.position.set(side * 0.13, 0.02, 0.014);
      const lens = new THREE.Mesh(lensGeo, lensCoverMat);
      lens.position.set(0, 0, 0.036);
      fPod.add(p1, p2, drl, turn, lens);
      bodyGroup.add(fPod);

      const rPod = new THREE.Group();
      rPod.position.set(hx, d.bodyHeight * 0.66, rearZ + 0.006);
      rPod.rotation.y = side * 0.14;
      rPod.add(new THREE.Mesh(housingGeo, darkTrimMat));

      const tl = new THREE.Mesh(tlGeo, brakeLightMat);
      tl.position.set(0, 0.015, -0.014);
      const rTurn = new THREE.Mesh(rTurnGeo, turnMat);
      rTurn.position.set(side * 0.04, -0.042, -0.015);
      const tlLens = new THREE.Mesh(lensGeo, lensCoverMat);
      tlLens.position.set(0, 0, -0.036);
      rPod.add(tl, rTurn, tlLens);
      bodyGroup.add(rPod);
    }
  }

  const beamGeo = trackGeo(new THREE.ConeGeometry(1.4, 5.5, 16, 1, true));
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const beamMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * (halfW * 0.58), 0.15, frontZ + 2.8);
    beam.scale.set(1, 0.25, 1);
    root.add(beam);
    beamMeshes.push(beam);
  }

  let frontSpotLight: THREE.SpotLight | null = null;
  if (enableSpotLight) {
    frontSpotLight = new THREE.SpotLight(0xf0f9ff, 18, 48, Math.PI / 5.2, 0.55, 1.2);
    frontSpotLight.position.set(0, d.bodyHeight * 0.62, frontZ + 0.1);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, 0, frontZ + 18);
    bodyGroup.add(frontSpotLight, spotTarget);
    frontSpotLight.target = spotTarget;
  }

  // 11. 4 Articulated Concave 3D Wheels & Front Steering Knuckles
  const tireTreadTex = getCachedTireTreadTexture(8);
  const brakeRotorTex = getCachedBrakeRotorTexture();
  const trackHalf = halfW - d.wheelWidth * 0.30;
  const wheelY = d.wheelRadius;

  const frontLeftKnuckle = new THREE.Group();
  frontLeftKnuckle.position.set(trackHalf, wheelY, wheelbaseHalf);
  const frontRightKnuckle = new THREE.Group();
  frontRightKnuckle.position.set(-trackHalf, wheelY, wheelbaseHalf);

  const flWheel = buildWheelMesh(d.wheelRadius, d.wheelWidth, config, tireTreadTex, brakeRotorTex, { geometries, materials }, isFullDetail);
  const frWheel = buildWheelMesh(d.wheelRadius, d.wheelWidth, config, tireTreadTex, brakeRotorTex, { geometries, materials }, isFullDetail);
  frontLeftKnuckle.add(flWheel);
  frontRightKnuckle.add(frWheel);

  const rlWheel = buildWheelMesh(d.wheelRadius, d.wheelWidth, config, tireTreadTex, brakeRotorTex, { geometries, materials }, isFullDetail);
  rlWheel.position.set(trackHalf, wheelY, -wheelbaseHalf);
  const rrWheel = buildWheelMesh(d.wheelRadius, d.wheelWidth, config, tireTreadTex, brakeRotorTex, { geometries, materials }, isFullDetail);
  rrWheel.position.set(-trackHalf, wheelY, -wheelbaseHalf);

  root.add(frontLeftKnuckle, frontRightKnuckle, rlWheel, rrWheel);

  return {
    root,
    bodyGroup,
    driverRig,
    frontLeftKnuckle,
    frontRightKnuckle,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    steeringWheelMesh,
    speedNeedlePivot,
    rpmNeedlePivot,
    hbLeverPivot,
    leftDoorPivot,
    rightDoorPivot,
    trunkPivot,
    hoodPivot,
    brakeLightMat,
    headlightMat,
    leftTurnMat,
    rightTurnMat,
    beamMat,
    beamMeshes,
    frontSpotLight,
    exhaustFlameGroups,
    exhaustOuterMat,
    exhaustFlameInnerMat,
    exhaustLight,
    interiorEyeAnchor,
    hoodCamAnchor,
    wheelRadius: d.wheelRadius,
    rearStyle: d.rearStyle,
    dispose: () => {
      driverRig?.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export function animateCarDoors(rig: CarRig, doors: DoorState, delta: number) {
  const lambda = 9;
  const targetLeft = doors.left ? -1.12 : 0;
  const targetRight = doors.right ? 1.12 : 0;
  const targetHood = doors.hood ? -0.92 : 0;

  let targetTrunk = 0;
  if (doors.trunk) {
    if (rig.rearStyle === 'hatchback') targetTrunk = -1.25;
    else if (rig.rearStyle === 'tailgate') targetTrunk = 1.45;
    else targetTrunk = 0.95;
  }

  rig.leftDoorPivot.rotation.y = THREE.MathUtils.damp(rig.leftDoorPivot.rotation.y, targetLeft, lambda, delta);
  rig.rightDoorPivot.rotation.y = THREE.MathUtils.damp(rig.rightDoorPivot.rotation.y, targetRight, lambda, delta);
  rig.hoodPivot.rotation.x = THREE.MathUtils.damp(rig.hoodPivot.rotation.x, targetHood, lambda, delta);
  rig.trunkPivot.rotation.x = THREE.MathUtils.damp(rig.trunkPivot.rotation.x, targetTrunk, lambda, delta);
}

export function updateCarLights(
  rig: CarRig,
  lights: VehicleLightState,
  blinkOn: boolean,
  isBrakingOrHandbrake: boolean,
  handbrakeEngaged: boolean,
  delta: number
) {
  // Headlights (Off / Low / High Beams)
  if (lights.headlights === 'off') {
    rig.headlightMat.color.setHex(0x94a3b8);
    rig.headlightMat.emissiveIntensity = 0.04;
    rig.beamMat.opacity = 0;
    for (const bm of rig.beamMeshes) bm.visible = false;
    if (rig.frontSpotLight) rig.frontSpotLight.intensity = 0;
  } else if (lights.headlights === 'low') {
    rig.headlightMat.color.setHex(0xffffff);
    rig.headlightMat.emissiveIntensity = 2.2;
    rig.beamMat.opacity = 0.11;
    for (const bm of rig.beamMeshes) {
      bm.visible = true;
      bm.scale.set(1.0, 0.25, 1.0);
    }
    if (rig.frontSpotLight) {
      rig.frontSpotLight.intensity = 22;
      rig.frontSpotLight.distance = 48;
      rig.frontSpotLight.angle = Math.PI / 5.2;
    }
  } else {
    // High beams
    rig.headlightMat.color.setHex(0xffffff);
    rig.headlightMat.emissiveIntensity = 4.4;
    rig.beamMat.opacity = 0.22;
    for (const bm of rig.beamMeshes) {
      bm.visible = true;
      bm.scale.set(1.22, 0.30, 1.75);
    }
    if (rig.frontSpotLight) {
      rig.frontSpotLight.intensity = 52;
      rig.frontSpotLight.distance = 82;
      rig.frontSpotLight.angle = Math.PI / 4.2;
    }
  }

  // Turn Indicators & Hazard Lights (Front, Side Mirrors & Rear)
  const leftActive =
    (lights.indicators === 'left' || lights.indicators === 'hazard') && blinkOn;
  const rightActive =
    (lights.indicators === 'right' || lights.indicators === 'hazard') && blinkOn;

  rig.leftTurnMat.color.setHex(leftActive ? 0xfbbf24 : 0x78350f);
  rig.leftTurnMat.emissiveIntensity = leftActive ? 3.2 : 0.04;

  rig.rightTurnMat.color.setHex(rightActive ? 0xfbbf24 : 0x78350f);
  rig.rightTurnMat.emissiveIntensity = rightActive ? 3.2 : 0.04;

  // Tail / Brake Lights + Interior 3D Handbrake Lever Lift
  rig.brakeLightMat.emissiveIntensity = isBrakingOrHandbrake
    ? 2.7
    : lights.headlights !== 'off'
      ? 1.05
      : 0.45;
  const targetHbRot = handbrakeEngaged ? 0.52 : 0;
  rig.hbLeverPivot.rotation.x = THREE.MathUtils.damp(rig.hbLeverPivot.rotation.x, targetHbRot, 12, delta);
}

export function updateCarExhaustFlames(
  rig: CarRig,
  intensity: number,
  elapsed: number,
  isBlueHot = false
) {
  const active = intensity > 0.02;
  if (!active) {
    for (let i = 0; i < rig.exhaustFlameGroups.length; i++) {
      rig.exhaustFlameGroups[i].visible = false;
    }
    if (rig.exhaustLight) rig.exhaustLight.intensity = 0;
    return;
  }

  const clamped = Math.min(1.5, Math.max(0.05, intensity));
  const flicker = 0.82 + Math.sin(elapsed * 58) * 0.18 + Math.cos(elapsed * 93) * 0.12;
  rig.exhaustOuterMat.color.setHex(isBlueHot ? 0x38bdf8 : 0xff6b00);
  rig.exhaustOuterMat.opacity = Math.min(0.92, clamped * 0.85 * flicker);
  rig.exhaustFlameInnerMat.color.setHex(isBlueHot ? 0xe0f2fe : 0xfef08a);
  rig.exhaustFlameInnerMat.opacity = Math.min(0.98, clamped * 0.95);

  for (let i = 0; i < rig.exhaustFlameGroups.length; i++) {
    const fg = rig.exhaustFlameGroups[i];
    fg.visible = true;
    const phase = elapsed * 46 + i * 2.1;
    const lenScale = Math.max(0.35, clamped * (0.85 + Math.sin(phase) * 0.35));
    const widthScale = Math.max(0.6, Math.min(1.35, 0.72 + clamped * 0.38 + Math.cos(phase * 1.3) * 0.12));
    fg.scale.set(widthScale, widthScale, lenScale);
  }

  if (rig.exhaustLight) {
    rig.exhaustLight.color.setHex(isBlueHot ? 0x38bdf8 : 0xff7b1a);
    rig.exhaustLight.intensity = Math.min(14, clamped * 8.5 * flicker);
  }
}
