import * as THREE from 'three';
import { findCarByKey, getDefaultCustomization } from '../data/carsAZ';
import {
  CITY_BUILDINGS,
  PARKING_BAYS,
  ROAD_NETWORK,
  WORLD_PLACES,
} from '../data/worldMap';
import type { CarSpec } from '../types/game';
import { buildProceduralCar, type CarRig } from './carBuilder';
import { buildCityNpcs } from './npcManager';
import {
  createAsphaltBumpTexture,
  createBarkBumpTexture,
  createBarkTexture,
  createBrickBumpTexture,
  createBrickTexture,
  createBuildingFacadeTexture,
  createConcreteTexture,
  createFacadeBumpTexture,
  createGrassTerrainTexture,
  createLeafCanopyTexture,
  createPalmFrondAlphaTexture,
  createRoadArrowTexture,
  createRoadTexture,
  createRoofTileTexture,
  createSidewalkBumpTexture,
  createSidewalkTexture,
  createSignTexture,
  createWaterTexture,
  createWoodDoorTexture,
} from './proceduralTextures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlacePadVisual {
  placeId: string;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  lastOwned?: boolean;
}

export interface ParkedBayCarEntry {
  id: string;
  spec: CarSpec;
  x: number;
  z: number;
  rotY: number;
  rig: CarRig;
  hidden: boolean;
}

export interface WorldHandles {
  group: THREE.Group;
  colliders: ColliderBox[];
  padVisuals: Map<string, PlacePadVisual>;
  interiorRoofs: Map<string, THREE.Object3D[]>;
  parkedBayCars: ParkedBayCarEntry[];
  waypointBeacon: THREE.Group;
  waterTex: THREE.CanvasTexture;
  updateNpcs: (elapsed: number, delta: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

/**
 * Gently perturbs icosahedron vertices so tree foliage looks naturally irregular instead of rigid balls.
 */
function createOrganicCrownGeometry(radius: number): THREE.IcosahedronGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wobble = 1 + 0.14 * Math.sin(x * 2.1 + y * 1.7) * Math.cos(z * 2.3);
    pos.setXYZ(i, x * wobble, y * (0.94 + 0.12 * Math.sin(x + z)), z * wobble);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Arched feathered palm frond geometry drooping gracefully outward.
 */
function createArchedPalmFrondGeometry(width: number, length: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 2, 10);
  geo.translate(0, length / 2, 0);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = Math.max(0, z / length);
    // Graceful upward arch near stem, then natural downward droop toward frond tip
    const archY = Math.sin(t * Math.PI * 0.85) * 0.48 - t * t * 1.25;
    pos.setY(i, pos.getY(i) + archY);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function buildOpenWorld(
  maxAnisotropy: number,
  shadowTex: THREE.Texture
): WorldHandles {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const padVisuals = new Map<string, PlacePadVisual>();
  const interiorRoofs = new Map<string, THREE.Object3D[]>();
  const parkedBayCars: ParkedBayCarEntry[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const carDisposables: (() => void)[] = [];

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

  // Shared Photo-Realistic Texture Maps & Bump Maps
  const grassTex = trackTex(createGrassTerrainTexture(maxAnisotropy));
  const sidewalkBaseTex = trackTex(createSidewalkTexture(maxAnisotropy));
  const sidewalkBumpBaseTex = trackTex(createSidewalkBumpTexture(maxAnisotropy));
  const asphaltBumpBaseTex = trackTex(createAsphaltBumpTexture(maxAnisotropy));
  const plainAsphaltTex = trackTex(createRoadTexture(maxAnisotropy, false));
  const concreteWallTex = trackTex(createConcreteTexture('#475569', maxAnisotropy));
  const darkConcreteTex = trackTex(createConcreteTexture('#1e293b', maxAnisotropy));
  const stonePlinthTex = trackTex(createConcreteTexture('#686259', maxAnisotropy));
  const woodDoorTex = trackTex(createWoodDoorTexture(maxAnisotropy));
  const brickBumpTex = trackTex(createBrickBumpTexture(maxAnisotropy));
  brickBumpTex.repeat.set(3, 2);
  const facadeBumpTex = trackTex(createFacadeBumpTexture(maxAnisotropy));

  // 1. Expansive Natural Terrain (960m x 960m)
  const groundGeo = trackGeo(new THREE.PlaneGeometry(960, 960));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  // Coastal Marina Ocean along z > 188
  const waterTex = trackTex(createWaterTexture(maxAnisotropy));
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(960, 320));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0x38bdf8,
      roughness: 0.12,
      metalness: 0.35,
      envMapIntensity: 1.5,
    })
  );
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.set(0, 0.015, 348);
  group.add(ocean);

  const foamGeo = trackGeo(new THREE.PlaneGeometry(960, 3.6));
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 })
  );
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.set(0, 0.022, 191.5);
  group.add(foam);

  // Sandy Coastal Beach Strip
  const sandTex = trackTex(createConcreteTexture('#d6c39c', maxAnisotropy));
  sandTex.repeat.set(36, 4);
  const beachGeo = trackGeo(new THREE.PlaneGeometry(960, 26));
  beachGeo.rotateX(-Math.PI / 2);
  const beachMat = trackMat(new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.96 }));
  const beach = new THREE.Mesh(beachGeo, beachMat);
  beach.position.set(0, 0.02, 180);
  beach.receiveShadow = true;
  group.add(beach);

  // Paved Concrete Downtown & Commercial Urban Block Plazas (with Bump Map)
  const plazaTex = trackTex(sidewalkBaseTex.clone());
  plazaTex.needsUpdate = true;
  plazaTex.repeat.set(14, 10);
  const plazaBump = trackTex(sidewalkBumpBaseTex.clone());
  plazaBump.needsUpdate = true;
  plazaBump.repeat.set(14, 10);
  const plazaMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      bumpMap: plazaBump,
      bumpScale: 0.035,
      color: 0xb8c2cc,
      roughness: 0.88,
    })
  );
  const urbanBlocks: [number, number, number, number][] = [
    [-75, -95, 124, 68],
    [75, -95, 124, 68],
    [-75, 0, 124, 78],
    [75, 0, 124, 78],
    [75, 98, 124, 74],
  ];
  for (const [bx, bz, bw, bd] of urbanBlocks) {
    const plaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(bw, bd)), plazaMat);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(bx, 0.018, bz);
    plaza.receiveShadow = true;
    group.add(plaza);
  }

  // Smooth Rolling Grassy Horizon Hills (Organic Dome Profiles — Zero Triangular Cones!)
  const hillGrassTex = trackTex(grassTex.clone());
  hillGrassTex.needsUpdate = true;
  hillGrassTex.repeat.set(4, 3);
  const hillMat = trackMat(
    new THREE.MeshStandardMaterial({ map: hillGrassTex, color: 0x9fc298, roughness: 0.94 })
  );
  const hillGeo = trackGeo(new THREE.SphereGeometry(58, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const hillPositions: [number, number, number][] = [
    [-290, -260, 1.4],
    [-190, -280, 1.2],
    [-80, -290, 1.6],
    [40, -285, 1.3],
    [160, -280, 1.5],
    [275, -240, 1.4],
    [-295, -120, 1.3],
    [-295, 20, 1.5],
    [-285, 130, 1.1],
    [295, -100, 1.4],
    [295, 30, 1.2],
    [285, 130, 1.1],
  ];
  for (const [hx, hz, hs] of hillPositions) {
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(hx, -2, hz);
    hill.scale.set(hs * 1.45, hs * 0.42, hs * 1.45);
    hill.receiveShadow = true;
    group.add(hill);
  }

  // 2. Multi-Lane Dark Grey Cracked Asphalt Road Network + Bump Maps
  const baseRoadTex = trackTex(createRoadTexture(maxAnisotropy, true));
  for (const seg of ROAD_NETWORK) {
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const len = Math.hypot(dx, dz) + seg.width;
    const angle = Math.atan2(dx, dz);
    const repY = Math.max(1, Math.round(len / 24));

    const texClone = baseRoadTex.clone();
    texClone.needsUpdate = true;
    texClone.repeat.set(1, repY);
    trackTex(texClone);

    const bumpClone = asphaltBumpBaseTex.clone();
    bumpClone.needsUpdate = true;
    bumpClone.repeat.set(1, repY);
    trackTex(bumpClone);

    const roadMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: texClone,
        bumpMap: bumpClone,
        bumpScale: 0.045,
        roughness: 0.78,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const roadGeo = trackGeo(new THREE.PlaneGeometry(seg.width, len));
    roadGeo.rotateX(-Math.PI / 2);

    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set((seg.x1 + seg.x2) / 2, 0.035, (seg.z1 + seg.z2) / 2);
    roadMesh.rotation.y = angle;
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    const swRepY = Math.max(1, Math.round(len / 8));
    const sidewalkTex = trackTex(sidewalkBaseTex.clone());
    sidewalkTex.needsUpdate = true;
    sidewalkTex.repeat.set(1, swRepY);
    const sidewalkBump = trackTex(sidewalkBumpBaseTex.clone());
    sidewalkBump.needsUpdate = true;
    sidewalkBump.repeat.set(1, swRepY);

    const curbMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: sidewalkTex,
        bumpMap: sidewalkBump,
        bumpScale: 0.035,
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    const curbGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.16, len));
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    for (const side of [-1, 1]) {
      const offset = side * (seg.width / 2 + 1.2);
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(
        (seg.x1 + seg.x2) / 2 + cosA * offset,
        0.08,
        (seg.z1 + seg.z2) / 2 - sinA * offset
      );
      curb.rotation.y = angle;
      curb.receiveShadow = true;
      group.add(curb);
    }
  }

  // Cracked Asphalt Intersection Pads + Zebra Crosswalks + 3-Lens Traffic Signals
  const interTex = trackTex(plainAsphaltTex.clone());
  interTex.needsUpdate = true;
  interTex.repeat.set(1, 1);
  const interBump = trackTex(asphaltBumpBaseTex.clone());
  interBump.needsUpdate = true;
  interBump.repeat.set(1, 1);
  const interMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: interTex,
      bumpMap: interBump,
      bumpScale: 0.045,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const crossStripeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }));
  const crossStripeGeo = trackGeo(new THREE.PlaneGeometry(0.9, 2.6));
  crossStripeGeo.rotateX(-Math.PI / 2);

  const tlPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.34 }));
  const tlGreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  const tlRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const tlAmberMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const tlOffMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x111827 }));
  const tlPoleGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 10));
  const tlArmGeo = trackGeo(new THREE.BoxGeometry(5.2, 0.18, 0.18));
  const tlBoxGeo = trackGeo(new THREE.BoxGeometry(0.42, 1.15, 0.36));
  const tlLensGeo = trackGeo(new THREE.CircleGeometry(0.11, 12));

  const xs = [-150, 0, 150];
  const zs = [-140, -50, 50, 145];
  const interGeo = trackGeo(new THREE.PlaneGeometry(20, 20));
  interGeo.rotateX(-Math.PI / 2);
  for (const ix of xs) {
    for (const iz of zs) {
      const pad = new THREE.Mesh(interGeo, interMat);
      pad.position.set(ix, 0.042, iz);
      pad.receiveShadow = true;
      group.add(pad);

      for (let s = -3; s <= 3; s++) {
        for (const dz of [-10.8, 10.8]) {
          const st = new THREE.Mesh(crossStripeGeo, crossStripeMat);
          st.position.set(ix + s * 2.1, 0.052, iz + dz);
          group.add(st);
        }
        for (const dx of [-10.8, 10.8]) {
          const st = new THREE.Mesh(crossStripeGeo, crossStripeMat);
          st.position.set(ix + dx, 0.052, iz + s * 2.1);
          st.rotation.y = Math.PI / 2;
          group.add(st);
        }
      }

      if (ix === 0 || Math.abs(iz) === 50) {
        const cornerX = ix + 11.5;
        const cornerZ = iz + 11.5;
        const post = new THREE.Mesh(tlPoleGeo, tlPoleMat);
        post.position.set(cornerX, 3.1, cornerZ);
        group.add(post);

        const arm = new THREE.Mesh(tlArmGeo, tlPoleMat);
        arm.position.set(cornerX - 2.4, 5.9, cornerZ);
        group.add(arm);

        const head = new THREE.Mesh(tlBoxGeo, tlPoleMat);
        head.position.set(cornerX - 3.6, 5.4, cornerZ);
        group.add(head);

        const isGreen = iz === -50;
        const lRed = new THREE.Mesh(tlLensGeo, isGreen ? tlOffMat : tlRedMat);
        lRed.position.set(cornerX - 3.6, 5.72, cornerZ + 0.19);
        const lAmb = new THREE.Mesh(tlLensGeo, isGreen ? tlOffMat : tlAmberMat);
        lAmb.position.set(cornerX - 3.6, 5.4, cornerZ + 0.19);
        const lGrn = new THREE.Mesh(tlLensGeo, isGreen ? tlGreenMat : tlOffMat);
        lGrn.position.set(cornerX - 3.6, 5.08, cornerZ + 0.19);
        group.add(lRed, lAmb, lGrn);
      }
    }
  }

  // Painted Highway Asphalt Arrows & Steel Highway Guardrails
  const arrowTex = trackTex(createRoadArrowTexture());
  const arrowMat = trackMat(
    new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false })
  );
  const arrowGeo = trackGeo(new THREE.PlaneGeometry(2.4, 4.8));
  arrowGeo.rotateX(-Math.PI / 2);
  const arrowCoords: [number, number, number][] = [
    [4, -22, 0], [4, 78, 0], [-4, -76, Math.PI], [-4, 24, Math.PI],
    [-26, -54, Math.PI / 2], [26, -46, -Math.PI / 2],
    [-26, 46, Math.PI / 2], [26, 54, -Math.PI / 2],
  ];
  for (const [ax, az, aRot] of arrowCoords) {
    const ar = new THREE.Mesh(arrowGeo, arrowMat);
    ar.position.set(ax, 0.048, az);
    ar.rotation.y = aRot;
    group.add(ar);
  }

  const railMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.35 })
  );
  const railBeamGeo = trackGeo(new THREE.BoxGeometry(108, 0.24, 0.14));
  const railPostGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.8, 0.14));
  for (const gx of [-75, 75]) {
    for (const gz of [-152, 158]) {
      const beam = new THREE.Mesh(railBeamGeo, railMat);
      beam.position.set(gx, 0.62, gz);
      group.add(beam);
      for (let p = -48; p <= 48; p += 16) {
        const post = new THREE.Mesh(railPostGeo, railMat);
        post.position.set(gx + p, 0.4, gz);
        group.add(post);
      }
    }
  }

  // Overhead Highway Route Gantry Signs
  const gantryConfigs = [
    { x: 0, z: -96, title: 'HIGHLAND HILLS  ^', sub: 'FINANCIAL DOWNTOWN  |  CUSTOMS' },
    { x: 0, z: 98, title: 'SUNCOAST MARINA  v', sub: 'YACHT PIER  |  GRAND MALL  >' },
  ];
  for (const g of gantryConfigs) {
    const gTex = trackTex(createSignTexture(g.title, g.sub, '#10b981'));
    const gMat = trackMat(new THREE.MeshBasicMaterial({ map: gTex }));
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 7.6, 10)), tlPoleMat);
      col.position.set(g.x + side * 10.8, 3.8, g.z);
      group.add(col);
    }
    const truss = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22.2, 0.45, 0.45)), tlPoleMat);
    truss.position.set(g.x, 7.4, g.z);
    group.add(truss);
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.5, 2.2, 0.3)),
      [tlPoleMat, tlPoleMat, tlPoleMat, tlPoleMat, gMat, gMat]
    );
    board.position.set(g.x, 6.8, g.z);
    group.add(board);
  }

  // Sleek Curved-Hull Moored Luxury Yachts in SunCoast Marina Bay
  const hullMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.18, envMapIntensity: 1.45 })
  );
  const deckMat = trackMat(new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0xc27844, roughness: 0.65 }));
  const yachtGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.06, metalness: 0.45, envMapIntensity: 1.65 })
  );
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.9, -7.2);
  hullShape.lineTo(1.9, -7.2);
  hullShape.quadraticCurveTo(2.3, 1.5, 0, 7.8);
  hullShape.quadraticCurveTo(-2.3, 1.5, -1.9, -7.2);
  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.7,
      bevelEnabled: true,
      bevelThickness: 0.2,
      bevelSize: 0.15,
      bevelSegments: 3,
      curveSegments: 16,
    })
  );
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.computeVertexNormals();

  const yachtPositions: [number, number, number][] = [
    [-125, 224, 0.35],
    [-40, 232, -0.2],
    [65, 222, 0.15],
  ];
  for (const [yx, yz, yRot] of yachtPositions) {
    const yacht = new THREE.Group();
    yacht.position.set(yx, 0.1, yz);
    yacht.rotation.y = yRot;
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.05;
    const deck = new THREE.Mesh(hullGeo, deckMat);
    deck.scale.set(0.88, 0.12, 0.90);
    deck.position.y = 1.78;
    const cabin = new THREE.Mesh(hullGeo, hullMat);
    cabin.scale.set(0.70, 0.78, 0.44);
    cabin.position.set(0, 1.9, -1.2);
    const bridgeWin = new THREE.Mesh(hullGeo, yachtGlassMat);
    bridgeWin.scale.set(0.64, 0.35, 0.34);
    bridgeWin.position.set(0, 2.35, -0.5);
    yacht.add(hull, deck, cabin, bridgeWin);
    group.add(yacht);
  }

  // 3. Cracked Asphalt Parking Lots + Marked Bays + Parked NPC Cars
  const lotTex = trackTex(plainAsphaltTex.clone());
  lotTex.needsUpdate = true;
  lotTex.repeat.set(3, 3);
  const lotBump = trackTex(asphaltBumpBaseTex.clone());
  lotBump.needsUpdate = true;
  lotBump.repeat.set(3, 3);
  const lotMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: lotTex,
      bumpMap: lotBump,
      bumpScale: 0.04,
      roughness: 0.84,
    })
  );
  const whiteLineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
  const openBayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.25,
    })
  );

  for (const place of WORLD_PLACES) {
    if (place.type !== 'parking') continue;
    const lotGeo = trackGeo(new THREE.PlaneGeometry(place.width, place.depth));
    lotGeo.rotateX(-Math.PI / 2);
    const lotMesh = new THREE.Mesh(lotGeo, lotMat);
    lotMesh.position.set(place.x, 0.04, place.z);
    lotMesh.receiveShadow = true;
    group.add(lotMesh);
  }

  const bayLineGeo = trackGeo(new THREE.PlaneGeometry(0.14, 5.4));
  bayLineGeo.rotateX(-Math.PI / 2);
  const bayFillGeo = trackGeo(new THREE.PlaneGeometry(3.2, 5.2));
  bayFillGeo.rotateX(-Math.PI / 2);

  for (const bay of PARKING_BAYS) {
    const bayGroup = new THREE.Group();
    bayGroup.position.set(bay.x, 0.05, bay.z);
    bayGroup.rotation.y = bay.rotY;

    const leftLine = new THREE.Mesh(bayLineGeo, whiteLineMat);
    leftLine.position.set(-1.75, 0, 0);
    const rightLine = new THREE.Mesh(bayLineGeo, whiteLineMat);
    rightLine.position.set(1.75, 0, 0);
    bayGroup.add(leftLine, rightLine);

    if (!bay.occupied) {
      const openFill = new THREE.Mesh(bayFillGeo, openBayMat);
      openFill.position.y = 0.005;
      bayGroup.add(openFill);
    } else {
      const npcSpec = findCarByKey(bay.npcLetter);
      const npcCfg = getDefaultCustomization(npcSpec);
      if (bay.npcColor) npcCfg.color = bay.npcColor;
      const npcRig = buildProceduralCar(npcSpec, npcCfg, shadowTex, false, null, 'exterior');
      npcRig.root.position.set(bay.x, 0, bay.z);
      npcRig.root.rotation.y = bay.rotY;
      group.add(npcRig.root);
      carDisposables.push(npcRig.dispose);
      parkedBayCars.push({
        id: bay.id,
        spec: npcSpec,
        x: bay.x,
        z: bay.z,
        rotY: bay.rotY,
        rig: npcRig,
        hidden: false,
      });

      colliders.push({
        minX: bay.x - 1.3,
        maxX: bay.x + 1.3,
        minZ: bay.z - 2.3,
        maxZ: bay.z + 2.3,
      });
    }

    group.add(bayGroup);
  }

  // 4. Realistic Multi-Tiered City Skyline Buildings (Bump-Mapped Concrete, Brick & Glass)
  const facadeDark = trackTex(createBuildingFacadeTexture('#2b3648', '#a5d8ff', maxAnisotropy));
  const facadeWarm = trackTex(createBuildingFacadeTexture('#685648', '#fde68a', maxAnisotropy));
  const redBrickTex = trackTex(createBrickTexture('#8c4333', '#cbc5be', maxAnisotropy));
  redBrickTex.repeat.set(3, 2);
  const sandstoneBrickTex = trackTex(createBrickTexture('#bca68e', '#dfd9d0', maxAnisotropy));
  sandstoneBrickTex.repeat.set(3, 2);
  const slateRoofTex = trackTex(createRoofTileTexture('#334155', maxAnisotropy));
  slateRoofTex.repeat.set(4, 4);
  const terracottaRoofTex = trackTex(createRoofTileTexture('#8a3c28', maxAnisotropy));
  terracottaRoofTex.repeat.set(4, 4);

  const roofCapMat = trackMat(new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.78 }));
  const stonePodiumMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sandstoneBrickTex,
      bumpMap: brickBumpTex,
      bumpScale: 0.055,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const parapetMat = trackMat(
    new THREE.MeshStandardMaterial({ map: concreteWallTex, roughness: 0.58, metalness: 0.25 })
  );
  const hvacMat = trackMat(
    new THREE.MeshStandardMaterial({ map: concreteWallTex, color: 0x94a3b8, roughness: 0.45, metalness: 0.48 })
  );
  const lobbyGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.06,
      metalness: 0.42,
      envMapIntensity: 1.7,
      emissive: 0x0369a1,
      emissiveIntensity: 0.22,
    })
  );

  for (const b of CITY_BUILDINGS) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);

    const repX = Math.max(1, Math.round(b.width / 10));
    const repY = Math.max(1, Math.round(b.height / 14));
    const tex = (b.style === 'tower' ? facadeDark : facadeWarm).clone();
    tex.needsUpdate = true;
    tex.repeat.set(repX, repY);
    trackTex(tex);

    const bump = facadeBumpTex.clone();
    bump.needsUpdate = true;
    bump.repeat.set(repX, repY);
    trackTex(bump);

    const bMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.08,
        roughness: 0.22,
        metalness: 0.52,
        envMapIntensity: 1.55,
      })
    );

    const podiumH = Math.min(4.8, b.height * 0.18);
    const podiumMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(b.width + 0.8, podiumH, b.depth + 0.8)),
      stonePodiumMat
    );
    podiumMesh.position.y = podiumH / 2;
    podiumMesh.castShadow = true;
    podiumMesh.receiveShadow = true;
    bGroup.add(podiumMesh);

    const lobbyGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(b.width * 0.76, podiumH * 0.72, b.depth + 0.94)),
      lobbyGlassMat
    );
    lobbyGlass.position.y = podiumH * 0.42;
    bGroup.add(lobbyGlass);

    const canopy = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(b.width * 0.44, 0.28, 2.1)),
      parapetMat
    );
    canopy.position.set(0, podiumH * 0.82, b.depth / 2 + 1.1);
    bGroup.add(canopy);

    const shaftH = b.height - podiumH;
    // Chamfered architectural skyscraper corners (smooth beveled silhouette instead of sharp boxy corners)
    const cw = b.width * 0.5 - 0.55;
    const cd = b.depth * 0.5 - 0.55;
    const towerShape = new THREE.Shape();
    towerShape.moveTo(-cw, -b.depth * 0.5);
    towerShape.lineTo(cw, -b.depth * 0.5);
    towerShape.quadraticCurveTo(b.width * 0.5, -b.depth * 0.5, b.width * 0.5, -cd);
    towerShape.lineTo(b.width * 0.5, cd);
    towerShape.quadraticCurveTo(b.width * 0.5, b.depth * 0.5, cw, b.depth * 0.5);
    towerShape.lineTo(-cw, b.depth * 0.5);
    towerShape.quadraticCurveTo(-b.width * 0.5, b.depth * 0.5, -b.width * 0.5, cd);
    towerShape.lineTo(-b.width * 0.5, -cd);
    towerShape.quadraticCurveTo(-b.width * 0.5, -b.depth * 0.5, -cw, -b.depth * 0.5);

    const shaftGeo = trackGeo(
      new THREE.ExtrudeGeometry(towerShape, {
        depth: shaftH,
        bevelEnabled: false,
        curveSegments: 6,
      })
    );
    shaftGeo.rotateX(-Math.PI / 2);
    // Normalize UVs smoothly around perimeter so glass/concrete window grids map cleanly
    const uvAttr = shaftGeo.attributes.uv;
    const posAttr = shaftGeo.attributes.position;
    for (let u = 0; u < uvAttr.count; u++) {
      const px = posAttr.getX(u);
      const py = posAttr.getY(u);
      const pz = posAttr.getZ(u);
      uvAttr.setXY(u, (px + pz) / Math.max(8, b.width), py / Math.max(10, shaftH));
    }
    uvAttr.needsUpdate = true;

    const shaftMesh = new THREE.Mesh(shaftGeo, [bMat, roofCapMat]);
    shaftMesh.position.y = podiumH;
    shaftMesh.castShadow = true;
    shaftMesh.receiveShadow = true;
    bGroup.add(shaftMesh);

    const ledge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(b.width + 0.5, 0.45, b.depth + 0.5)),
      parapetMat
    );
    ledge.position.y = b.height + 0.22;
    bGroup.add(ledge);

    const pentW = b.width * 0.55;
    const pentD = b.depth * 0.55;
    const pentH = b.style === 'tower' ? 3.8 : 2.1;
    const pent = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(pentW, pentH, pentD)),
      parapetMat
    );
    pent.position.y = b.height + pentH / 2 + 0.4;
    pent.castShadow = true;
    bGroup.add(pent);

    const hvac = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.2, 1.1, 1.8)),
      hvacMat
    );
    hvac.position.set(b.width * 0.22, b.height + 0.95, -b.depth * 0.2);
    bGroup.add(hvac);

    if (b.style === 'tower' && b.height >= 36) {
      const spire = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.08, 0.24, 6.5, 10)),
        hvacMat
      );
      spire.position.y = b.height + pentH + 3.6;
      bGroup.add(spire);
    }

    group.add(bGroup);

    colliders.push({
      minX: b.x - b.width / 2 - 0.4,
      maxX: b.x + b.width / 2 + 0.4,
      minZ: b.z - b.depth / 2 - 0.4,
      maxZ: b.z + b.depth / 2 + 0.4,
    });
  }

  // 5. Realistic Textured Brick Houses, Glass Storefronts, Concrete Garages & Landmarks
  const houseBrickRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: redBrickTex,
      bumpMap: brickBumpTex,
      bumpScale: 0.065,
      roughness: 0.84,
      metalness: 0.02,
    })
  );
  const houseBrickSandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sandstoneBrickTex,
      bumpMap: brickBumpTex,
      bumpScale: 0.06,
      roughness: 0.8,
      metalness: 0.02,
    })
  );
  const tileRoofRedMat = trackMat(
    new THREE.MeshStandardMaterial({ map: terracottaRoofTex, roughness: 0.72, metalness: 0.06 })
  );
  const tileRoofSlateMat = trackMat(
    new THREE.MeshStandardMaterial({ map: slateRoofTex, roughness: 0.65, metalness: 0.14 })
  );
  const woodDoorMat = trackMat(new THREE.MeshStandardMaterial({ map: woodDoorTex, roughness: 0.55 }));
  const leafTex = trackTex(createLeafCanopyTexture(maxAnisotropy));

  // Shared Interior Materials for Walkable Houses & Businesses
  const interiorWoodFloorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0xc9966b, roughness: 0.58 })
  );
  const interiorTileFloorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: sidewalkBaseTex, color: 0xe2e8f0, roughness: 0.42, metalness: 0.08 })
  );
  const interiorRugMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.92 })
  );
  const sofaMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 })
  );
  const cushionMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72 })
  );
  const tableWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0x78350f, roughness: 0.55 })
  );
  const counterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.12 })
  );
  const screenGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  const ceilingLightMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
  );
  const clearWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    })
  );

  const pushLocalCollider = (
    place: (typeof WORLD_PLACES)[number],
    lx1: number,
    lx2: number,
    lz1: number,
    lz2: number
  ) => {
    const c = Math.cos(place.rotY);
    const s = Math.sin(place.rotY);
    const corners: [number, number][] = [
      [lx1, lz1],
      [lx2, lz1],
      [lx1, lz2],
      [lx2, lz2],
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lx, lz] of corners) {
      const wx = place.x + lx * c + lz * s;
      const wz = place.z - lx * s + lz * c;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
    colliders.push({ minX, maxX, minZ, maxZ });
  };

  for (const place of WORLD_PLACES) {
    if (place.type === 'parking') continue;

    const pGroup = new THREE.Group();
    pGroup.position.set(place.x, 0, place.z);
    pGroup.rotation.y = place.rotY;

    const w = place.width;
    const d = place.depth;
    const roofObjs: THREE.Object3D[] = [];

    if (place.type === 'house') {
      const isMansion = place.id.includes('zenith') || place.id.includes('hilltop');
      const isCabin = place.id.includes('pine') || place.id.includes('cottage');

      const stonePlinthMat = trackMat(
        new THREE.MeshStandardMaterial({ map: stonePlinthTex, roughness: 0.88 })
      );
      const wallMat = isCabin || place.id.includes('villa') ? houseBrickRedMat : houseBrickSandMat;
      const roofMat = isCabin || place.id.includes('villa') ? tileRoofRedMat : tileRoofSlateMat;
      const trimWhiteMat = trackMat(
        new THREE.MeshStandardMaterial({ map: sidewalkBaseTex, color: 0xf1f5f9, roughness: 0.55 })
      );
      const shrubMat = trackMat(
        new THREE.MeshStandardMaterial({ map: leafTex, color: 0x84cc16, roughness: 0.88 })
      );

      const h = isMansion ? 6.4 : 4.7;
      const t = 0.42;
      const doorX = w * 0.06;
      const doorW = 3.0;
      const doorH = 3.1;

      // Flush walkable interior hardwood floor (no step-blocker at doorway)
      const floorMesh = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w - 0.1, 0.12, d - 0.1)),
        interiorWoodFloorMat
      );
      floorMesh.position.y = 0.06;
      floorMesh.receiveShadow = true;
      pGroup.add(floorMesh);

      // Exterior base trim strip around foundation
      const porchStep = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(doorW + 1.2, 0.1, 1.5)),
        stonePlinthMat
      );
      porchStep.position.set(doorX, 0.05, d / 2 + 0.72);
      pGroup.add(porchStep);

      // Back wall (-Z)
      const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, t)), wallMat);
      backWall.position.set(0, h / 2, -d / 2 + t / 2);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      pGroup.add(backWall);

      // Left & Right hollow walls with clear see-through window bands
      for (const side of [-1, 1]) {
        const wx = side * (w / 2 - t / 2);
        const lowWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t, 1.1, d)), wallMat);
        lowWall.position.set(wx, 0.55, 0);
        pGroup.add(lowWall);

        const topWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t, h - 3.2, d)), wallMat);
        topWall.position.set(wx, 3.2 + (h - 3.2) / 2, 0);
        pGroup.add(topWall);

        for (const wz of [-d * 0.34, d * 0.34]) {
          const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t, 2.1, d * 0.32)), wallMat);
          pillar.position.set(wx, 2.15, wz);
          pGroup.add(pillar);
        }
        const sideGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.1, d * 0.36)), clearWindowMat);
        sideGlass.position.set(wx, 2.15, 0);
        pGroup.add(sideGlass);
      }

      // Front wall (+Z) with OPEN walkable doorway at doorX
      const leftSpan = (doorX - doorW / 2) - (-w / 2);
      if (leftSpan > 0.2) {
        const frontLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(leftSpan, h, t)), wallMat);
        frontLeft.position.set(-w / 2 + leftSpan / 2, h / 2, d / 2 - t / 2);
        frontLeft.castShadow = true;
        pGroup.add(frontLeft);
      }

      const rightStart = doorX + doorW / 2;
      const rightSpan = w / 2 - rightStart;
      if (rightSpan > 0.2) {
        const rc = rightStart + rightSpan / 2;
        const fLow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rightSpan, 1.1, t)), wallMat);
        fLow.position.set(rc, 0.55, d / 2 - t / 2);
        const fHigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rightSpan, h - 3.3, t)), wallMat);
        fHigh.position.set(rc, 3.3 + (h - 3.3) / 2, d / 2 - t / 2);
        const fGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rightSpan * 0.86, 2.2, 0.14)), clearWindowMat);
        fGlass.position.set(rc, 2.2, d / 2 - t / 2);
        const fSill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rightSpan * 0.9, 0.14, 0.52)), stonePlinthMat);
        fSill.position.set(rc, 1.12, d / 2 - t / 2);
        pGroup.add(fLow, fHigh, fGlass, fSill);
      }

      // Header above open front doorway
      const doorHeader = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(doorW + 0.1, h - doorH, t)),
        wallMat
      );
      doorHeader.position.set(doorX, doorH + (h - doorH) / 2, d / 2 - t / 2);
      pGroup.add(doorHeader);

      // Door Frame & Swung-Open Wooden Front Door (free entry without buying!)
      const leftJamb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, doorH, 0.48)), trimWhiteMat);
      leftJamb.position.set(doorX - doorW / 2 + 0.08, doorH / 2, d / 2 - t / 2);
      const rightJamb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, doorH, 0.48)), trimWhiteMat);
      rightJamb.position.set(doorX + doorW / 2 - 0.08, doorH / 2, d / 2 - t / 2);
      pGroup.add(leftJamb, rightJamb);

      const doorLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 2.75, 0.12)), woodDoorMat);
      doorLeaf.position.set(doorX - doorW / 2 + 0.42, 1.45, d / 2 - 0.85);
      doorLeaf.rotation.y = 1.15;
      pGroup.add(doorLeaf);

      // Decorative Garage Door on left exterior facade
      const gDoorW = Math.max(2.6, leftSpan * 0.65);
      const gDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(gDoorW, 2.85, 0.18)), parapetMat);
      gDoor.position.set(-w * 0.25, 1.55, d / 2 + 0.04);
      pGroup.add(gDoor);

      // Front Porch Canopy & Columns
      const porchCanopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(doorW + 1.4, 0.24, 2.2)), roofMat);
      porchCanopy.position.set(doorX, 3.35, d / 2 + 1.0);
      pGroup.add(porchCanopy);

      const colGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 12));
      for (const cx of [doorX - doorW / 2 - 0.2, doorX + doorW / 2 + 0.2]) {
        const col = new THREE.Mesh(colGeo, trimWhiteMat);
        col.position.set(cx, 1.65, d / 2 + 1.85);
        pGroup.add(col);
      }

      // Shrubs outside right window
      const shrubGeo = trackGeo(createOrganicCrownGeometry(0.56));
      for (const sx of [w * 0.28, w * 0.4]) {
        const sh = new THREE.Mesh(shrubGeo, shrubMat);
        sh.position.set(sx, 0.44, d / 2 + 0.65);
        sh.scale.set(1.05, 0.82, 0.88);
        pGroup.add(sh);
      }

      // Driveway
      const driveMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w * 0.9, 10)), lotMat);
      driveMesh.rotation.x = -Math.PI / 2;
      driveMesh.position.set(0, 0.038, d / 2 + 5);
      pGroup.add(driveMesh);

      // Furnished Living Room, Dining & Kitchen Interior
      const rug = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(Math.min(4.8, w * 0.32), 0.04, Math.min(3.4, d * 0.28))),
        interiorRugMat
      );
      rug.position.set(-w * 0.22, 0.14, 0.2);
      pGroup.add(rug);

      const sofaBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.1, 0.55, 1.1)), sofaMat);
      sofaBase.position.set(-w * 0.24, 0.39, -d * 0.08);
      const sofaBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.1, 0.95, 0.28)), sofaMat);
      sofaBack.position.set(-w * 0.24, 0.62, -d * 0.08 - 0.42);
      const pillowL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.38, 0.28)), cushionMat);
      pillowL.position.set(-w * 0.24 - 0.95, 0.78, -d * 0.08 - 0.18);
      const coffeeTable = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.42, 0.95)), tableWoodMat);
      coffeeTable.position.set(-w * 0.24, 0.33, 1.05);
      pGroup.add(sofaBase, sofaBack, pillowL, coffeeTable);

      const tvStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.62, 0.58)), tableWoodMat);
      tvStand.position.set(-w * 0.24, 0.43, -d * 0.38);
      const tvScreen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 1.15, 0.1)), screenGlowMat);
      tvScreen.position.set(-w * 0.24, 1.38, -d * 0.4);
      pGroup.add(tvStand, tvScreen);

      // Kitchen Counter + Dining Table on Right Side
      const kitchenCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.34, 0.96, 0.9)), counterMat);
      kitchenCounter.position.set(w * 0.25, 0.6, -d * 0.38);
      const diningTable = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.78, 1.3)), tableWoodMat);
      diningTable.position.set(w * 0.26, 0.51, 0.2);
      pGroup.add(kitchenCounter, diningTable);

      for (const cz of [-0.75, 1.15]) {
        const chair = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.85, 0.56)), cushionMat);
        chair.position.set(w * 0.26, 0.54, cz);
        pGroup.add(chair);
      }

      // Roof & Upper Floors (placed in roofObjs so walking inside hides them smoothly!)
      if (isMansion) {
        const upper = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.72, 3.0, d * 0.85)),
          houseBrickSandMat
        );
        upper.position.set(w * 0.1, h + 1.5, -d * 0.04);
        upper.castShadow = true;
        pGroup.add(upper);
        roofObjs.push(upper);

        const upperRoof = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.80, 0.48, d * 0.96)),
          roofMat
        );
        upperRoof.position.set(w * 0.1, h + 3.2, 0);
        pGroup.add(upperRoof);
        roofObjs.push(upperRoof);
      }

      const ceilingPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, 0.22, d + 0.2)), roofMat);
      ceilingPanel.position.y = h + 0.11;
      pGroup.add(ceilingPanel);
      roofObjs.push(ceilingPanel);

      const hipGeo = trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.78, isMansion ? 2.4 : 3.2, 4));
      hipGeo.rotateY(Math.PI / 4);
      const hipRoof = new THREE.Mesh(hipGeo, roofMat);
      hipRoof.position.y = (isMansion ? h + 3.5 : h + 0.15) + (isMansion ? 1.15 : 1.55);
      hipRoof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      hipRoof.castShadow = true;
      pGroup.add(hipRoof);
      roofObjs.push(hipRoof);

      const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.6, 1.1)), houseBrickRedMat);
      chimney.position.set(-w * 0.28, h + 1.6, -d * 0.2);
      pGroup.add(chimney);
      roofObjs.push(chimney);

      // Perimeter Wall Colliders (Front doorway [doorX - doorW/2, doorX + doorW/2] left completely OPEN!)
      pushLocalCollider(place, -w / 2, w / 2, -d / 2, -d / 2 + t);
      pushLocalCollider(place, -w / 2, -w / 2 + t, -d / 2, d / 2);
      pushLocalCollider(place, w / 2 - t, w / 2, -d / 2, d / 2);
      if (leftSpan > 0.2) {
        pushLocalCollider(place, -w / 2, doorX - doorW / 2, d / 2 - t, d / 2);
      }
      if (rightSpan > 0.2) {
        pushLocalCollider(place, doorX + doorW / 2, w / 2, d / 2 - t, d / 2);
      }
    } else if (place.type === 'business') {
      const bH = 6.8;
      const t = 0.42;
      const facadeMat = houseBrickRedMat;
      const trimMat = parapetMat;
      const doorW = 3.4;
      const doorH = 3.2;

      const dxPad = place.padX - place.x;
      const dzPad = place.padZ - place.z;
      const padLocalZ = dxPad * Math.sin(place.rotY) + dzPad * Math.cos(place.rotY);
      const hasRearEntrance = padLocalZ < 0;

      // Polished Interior Tile Floor
      const bizFloor = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w - 0.1, 0.12, d - 0.1)),
        interiorTileFloorMat
      );
      bizFloor.position.y = 0.06;
      bizFloor.receiveShadow = true;
      pGroup.add(bizFloor);

      // Side Walls with panoramic glass windows
      for (const side of [-1, 1]) {
        const wx = side * (w / 2 - t / 2);
        const lowS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t, 1.1, d)), facadeMat);
        lowS.position.set(wx, 0.55, 0);
        const topS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t, bH - 3.6, d)), facadeMat);
        topS.position.set(wx, 3.6 + (bH - 3.6) / 2, 0);
        const glassS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.5, d * 0.72)), clearWindowMat);
        glassS.position.set(wx, 2.35, 0);
        pGroup.add(lowS, topS, glassS);
      }

      // Front Storefront Wall (+Z) with wide open center entrance
      const wingW = (w - doorW) / 2;
      for (const side of [-1, 1]) {
        const cx = side * (doorW / 2 + wingW / 2);
        const lowF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingW, 0.85, t)), facadeMat);
        lowF.position.set(cx, 0.425, d / 2 - t / 2);
        const topF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingW, bH - 3.8, t)), facadeMat);
        topF.position.set(cx, 3.8 + (bH - 3.8) / 2, d / 2 - t / 2);
        const winF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingW * 0.88, 2.95, 0.14)), clearWindowMat);
        winF.position.set(cx, 2.32, d / 2 - t / 2);
        pGroup.add(lowF, topF, winF);
      }
      const frontHeader = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(doorW + 0.2, bH - doorH, t)),
        facadeMat
      );
      frontHeader.position.set(0, doorH + (bH - doorH) / 2, d / 2 - t / 2);
      pGroup.add(frontHeader);

      // Back Wall (-Z): either solid or open rear double doorway if pad is on -Z side
      if (hasRearEntrance) {
        for (const side of [-1, 1]) {
          const cx = side * (doorW / 2 + wingW / 2);
          const backWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingW, bH, t)), facadeMat);
          backWing.position.set(cx, bH / 2, -d / 2 + t / 2);
          pGroup.add(backWing);
        }
        const backHeader = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(doorW + 0.2, bH - doorH, t)),
          facadeMat
        );
        backHeader.position.set(0, doorH + (bH - doorH) / 2, -d / 2 + t / 2);
        pGroup.add(backHeader);
      } else {
        const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, bH, t)), facadeMat);
        backWall.position.set(0, bH / 2, -d / 2 + t / 2);
        backWall.castShadow = true;
        pGroup.add(backWall);
      }

      // Canopy overhang
      const canopy = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 1.4, 0.45, 3.6)),
        trackMat(
          new THREE.MeshStandardMaterial({
            map: concreteWallTex,
            color: place.accentColor,
            roughness: 0.32,
            metalness: 0.35,
          })
        )
      );
      canopy.position.set(0, 4.45, d / 2 + 1.7);
      canopy.castShadow = true;
      pGroup.add(canopy);

      const pColGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 4.3, 12));
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(pColGeo, trimMat);
        col.position.set(side * (w * 0.46), 2.15, d / 2 + 3.1);
        pGroup.add(col);
      }

      // Business Interior Furnishings (Service Counter, Screens, Customer Seating)
      const mainCounter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.36, 1.05, 1.05)), counterMat);
      mainCounter.position.set(-w * 0.14, 0.62, -d * 0.22);
      const posTerminal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 0.42, 0.12)), screenGlowMat);
      posTerminal.position.set(-w * 0.14, 1.32, -d * 0.22);
      pGroup.add(mainCounter, posTerminal);

      // Customer Bistro / Lounge Tables on Right Side
      for (const tz of [-d * 0.16, d * 0.18]) {
        const tableTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16)), tableWoodMat);
        tableTop.position.set(w * 0.26, 0.82, tz);
        const tableLeg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.78, 10)), trimMat);
        tableLeg.position.set(w * 0.26, 0.41, tz);
        pGroup.add(tableTop, tableLeg);
      }

      // Display Shelf against Left Wall
      const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 2.2, d * 0.44)), tableWoodMat);
      shelf.position.set(-w / 2 + 0.85, 1.2, 0.4);
      pGroup.add(shelf);

      if (place.id === 'biz_fuel') {
        const pumpBodyMat = trackMat(
          new THREE.MeshStandardMaterial({ map: sidewalkBaseTex, color: 0xf8fafc, roughness: 0.35 })
        );
        const pumpAccentMat = trackMat(
          new THREE.MeshStandardMaterial({ map: concreteWallTex, color: 0x06b6d4, roughness: 0.3 })
        );
        for (const px of [-4.5, 4.5]) {
          const island = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.25, 1.4)), trimMat);
          island.position.set(px, 0.12, d / 2 + 3.0);
          const pump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 1.9, 0.6)), pumpBodyMat);
          pump.position.set(px, 1.15, d / 2 + 3.0);
          const pumpTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.0, 0.35, 0.7)), pumpAccentMat);
          pumpTop.position.set(px, 2.2, d / 2 + 3.0);
          pGroup.add(island, pump, pumpTop);
        }
      }

      // Roof Slab, Crown & HVAC (hidden automatically when player walks inside!)
      const bizRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, 0.35, d + 0.2)), roofCapMat);
      bizRoof.position.y = bH + 0.15;
      pGroup.add(bizRoof);
      roofObjs.push(bizRoof);

      const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.8, 0.6, d + 0.8)), trimMat);
      crown.position.y = bH + 0.45;
      pGroup.add(crown);
      roofObjs.push(crown);

      const bizHvac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.1, 2.0)), trimMat);
      bizHvac.position.set(-w * 0.25, bH + 1.0, -d * 0.15);
      pGroup.add(bizHvac);
      roofObjs.push(bizHvac);

      const lightStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.5, 0.08, 0.35)), ceilingLightMat);
      lightStrip.position.set(0, bH - 0.1, 0);
      pGroup.add(lightStrip);
      roofObjs.push(lightStrip);

      // Perimeter Wall Colliders leaving Front (+Z) & optional Rear (-Z) doorways unobstructed!
      pushLocalCollider(place, -w / 2, -w / 2 + t, -d / 2, d / 2);
      pushLocalCollider(place, w / 2 - t, w / 2, -d / 2, d / 2);
      pushLocalCollider(place, -w / 2, -doorW / 2, d / 2 - t, d / 2);
      pushLocalCollider(place, doorW / 2, w / 2, d / 2 - t, d / 2);
      if (hasRearEntrance) {
        pushLocalCollider(place, -w / 2, -doorW / 2, -d / 2, -d / 2 + t);
        pushLocalCollider(place, doorW / 2, w / 2, -d / 2, -d / 2 + t);
      } else {
        pushLocalCollider(place, -w / 2, w / 2, -d / 2, -d / 2 + t);
      }
    } else if (place.type === 'garage') {
      const gH = 6.4;
      const wallMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: darkConcreteTex,
          bumpMap: brickBumpTex,
          bumpScale: 0.04,
          roughness: 0.65,
          metalness: 0.25,
        })
      );
      const steelMat = parapetMat;
      const accentMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.35,
          roughness: 0.35,
        })
      );

      const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, gH, 0.8)), wallMat);
      backWall.position.set(0, gH / 2, -d * 0.45);
      backWall.castShadow = true;
      pGroup.add(backWall);

      for (const side of [-1, 1]) {
        const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.8, gH, d)), wallMat);
        sideWall.position.set(side * (w / 2 - 0.4), gH / 2, 0);
        sideWall.castShadow = true;
        pGroup.add(sideWall);
      }

      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6)), steelMat);
      roof.position.set(0, gH + 0.3, 0);
      roof.castShadow = true;
      pGroup.add(roof);

      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.8, 0.5, 0.6)), accentMat);
      trim.position.set(0, gH - 0.2, d / 2 + 0.2);
      pGroup.add(trim);

      const divider = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, gH, 1.2)), steelMat);
      divider.position.set(0, gH / 2, d / 2 - 0.5);
      pGroup.add(divider);

      const liftPostGeo = trackGeo(new THREE.BoxGeometry(0.28, 3.8, 0.28));
      for (const lx of [-w * 0.28, -w * 0.12, w * 0.12, w * 0.28]) {
        const post = new THREE.Mesh(liftPostGeo, accentMat);
        post.position.set(lx, 1.9, -0.5);
        pGroup.add(post);
      }

      // Open front bays — only collide on back & side walls
      pushLocalCollider(place, -w / 2, w / 2, -d * 0.48, -d * 0.4);
      pushLocalCollider(place, -w / 2, -w / 2 + 0.8, -d / 2, d / 2);
      pushLocalCollider(place, w / 2 - 0.8, w / 2, -d / 2, d / 2);
    } else if (place.type === 'landmark') {
      if (place.id === 'landmark_mall') {
        const mallTex = trackTex(createBuildingFacadeTexture('#334155', '#f472b6', maxAnisotropy));
        const mallMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: mallTex,
            bumpMap: facadeBumpTex,
            bumpScale: 0.075,
            roughness: 0.28,
            metalness: 0.35,
            envMapIntensity: 1.5,
          })
        );
        const atriumGlass = trackMat(
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.08, metalness: 0.45 })
        );
        const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 8.2, d)), mallMat);
        body.position.y = 4.1;
        body.castShadow = true;
        pGroup.add(body);
        const dome = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(w * 0.34, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
          atriumGlass
        );
        dome.scale.set(1.2, 0.45, 1.0);
        dome.position.y = 8.2;
        pGroup.add(dome);
      } else if (place.id === 'landmark_pier') {
        const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0xa16236, roughness: 0.85 }));
        const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.72, 0.45, d * 1.9)), woodMat);
        deck.position.set(0, 0.9, -d * 0.35);
        deck.castShadow = true;
        pGroup.add(deck);
        const pavilion = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.55, 3.6, d * 0.5)),
          houseBrickSandMat
        );
        pavilion.position.set(0, 2.7, 0);
        pGroup.add(pavilion);
      } else if (place.id === 'landmark_park') {
        const stoneMat = trackMat(
          new THREE.MeshStandardMaterial({ map: sidewalkBaseTex, bumpMap: sidewalkBumpBaseTex, bumpScale: 0.04, roughness: 0.8 })
        );
        const waterMat = trackMat(
          new THREE.MeshStandardMaterial({ map: waterTex, color: 0x38bdf8, roughness: 0.1, metalness: 0.3 })
        );
        const plaza = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(w * 0.46, w * 0.48, 0.3, 28)), stoneMat);
        plaza.position.y = 0.15;
        pGroup.add(plaza);
        const basin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.2, 4.4, 0.8, 24)), stoneMat);
        basin.position.y = 0.6;
        pGroup.add(basin);
        const water = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.8, 3.8, 0.85, 24)), waterMat);
        water.position.y = 0.62;
        pGroup.add(water);
        const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.9, 3.4, 16)), stoneMat);
        spire.position.y = 2.0;
        pGroup.add(spire);
      } else {
        const deckMat = trackMat(
          new THREE.MeshStandardMaterial({ map: concreteWallTex, roughness: 0.65 })
        );
        const platform = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.86, 1.4, d * 0.8)), deckMat);
        platform.position.y = 0.7;
        platform.castShadow = true;
        pGroup.add(platform);
        const canopy = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.65, 0.4, d * 0.55)),
          trackMat(new THREE.MeshStandardMaterial({ map: concreteWallTex, color: 0xec4899, roughness: 0.38 }))
        );
        canopy.position.y = 5.4;
        pGroup.add(canopy);
      }

      const cosR = Math.abs(Math.cos(place.rotY));
      const sinR = Math.abs(Math.sin(place.rotY));
      const effW = w * cosR + d * sinR;
      const effD = w * sinR + d * cosR;
      colliders.push({
        minX: place.x - effW / 2,
        maxX: place.x + effW / 2,
        minZ: place.z - effD / 2,
        maxZ: place.z + effD / 2,
      });
    }

    const signTex = trackTex(createSignTexture(place.name, place.subtitle, place.accentColor));
    const signMat = trackMat(new THREE.MeshBasicMaterial({ map: signTex }));
    const signW = Math.min(16, w * 0.9);
    const signY = place.type === 'house' ? 8.8 : 9.6;
    const signBoard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(signW, 3.2, 0.35)),
      [facadeBoxMat(), facadeBoxMat(), facadeBoxMat(), facadeBoxMat(), signMat, signMat]
    );
    signBoard.position.set(0, signY, 0);
    pGroup.add(signBoard);

    const signPoleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 3.2, 8));
    for (const spx of [-signW * 0.34, signW * 0.34]) {
      const sp = new THREE.Mesh(signPoleGeo, parapetMat);
      sp.position.set(spx, signY - 2.4, 0);
      pGroup.add(sp);
      if (place.type === 'house' || place.type === 'business') {
        roofObjs.push(sp);
      }
    }
    if (place.type === 'house' || place.type === 'business') {
      roofObjs.push(signBoard);
      interiorRoofs.set(place.id, roofObjs);
    }

    group.add(pGroup);

    const ringGeo = trackGeo(new THREE.RingGeometry(2.6, 3.4, 32));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: place.accentColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(place.padX, 0.06, place.padZ);
    group.add(ringMesh);
    padVisuals.set(place.id, { placeId: place.id, ringMesh, ringMat });
  }

  function facadeBoxMat() {
    return trackMat(new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.7 }));
  }

  // 6. Realistic Organic Broadleaf Trees + Curved Feathered Coastal Palm Trees
  const treePoints: [number, number][] = [];
  for (let i = 0; i < 160; i++) {
    const angle = (i / 160) * Math.PI * 2;
    const rad = 205 + (i % 5) * 14;
    const tx = Math.cos(angle) * rad;
    const tz = Math.sin(angle) * rad * 0.82;
    if (tz > 165) continue;
    treePoints.push([tx, tz]);
  }
  const parkTrees: [number, number][] = [
    [-22, 24], [-42, 24], [-22, 82], [-56, -24], [62, 24], [84, -40],
    [-128, -24], [-128, 82], [128, 24], [128, -24], [-100, 122], [80, 122],
    [-10, -162], [20, -162], [-96, -162], [110, -162],
    [-68, 72], [-88, 72], [-68, 102], [-88, 102],
  ];
  treePoints.push(...parkTrees);

  const barkTex = trackTex(createBarkTexture(maxAnisotropy));
  const barkBumpTex = trackTex(createBarkBumpTexture(maxAnisotropy));
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.44, 3.6, 10));
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: barkTex,
      bumpMap: barkBumpTex,
      bumpScale: 0.08,
      roughness: 0.92,
    })
  );

  const branchGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.19, 1.9, 8));
  branchGeo.translate(0, 0.95, 0);

  const foliageCrownGeo = trackGeo(createOrganicCrownGeometry(2.15));
  const foliageSubGeo = trackGeo(createOrganicCrownGeometry(1.55));
  const canopyMat = trackMat(
    new THREE.MeshStandardMaterial({ map: leafTex, color: 0xffffff, roughness: 0.84 })
  );

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePoints.length);
  const branchLInst = new THREE.InstancedMesh(branchGeo, trunkMat, treePoints.length);
  const branchRInst = new THREE.InstancedMesh(branchGeo, trunkMat, treePoints.length);
  const crownInst = new THREE.InstancedMesh(foliageCrownGeo, canopyMat, treePoints.length);
  const subCrownAInst = new THREE.InstancedMesh(foliageSubGeo, canopyMat, treePoints.length);
  const subCrownBInst = new THREE.InstancedMesh(foliageSubGeo, canopyMat, treePoints.length);

  trunkInst.castShadow = true;
  crownInst.castShadow = true;
  subCrownAInst.castShadow = true;
  subCrownBInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  treePoints.forEach(([tx, tz], i) => {
    const s = 0.85 + ((i * 37) % 30) / 100;
    const yaw = (i * 1.1) % (Math.PI * 2);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.5 * s, tz);
    dummy.rotation.set(0.38, yaw, 0.52);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    branchLInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.7 * s, tz);
    dummy.rotation.set(-0.35, yaw, -0.48);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    branchRInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 5.1 * s, tz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(s * 1.08, s * 0.92, s * 1.08);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx + cosY * 1.25 * s, 4.35 * s, tz - sinY * 1.25 * s);
    dummy.rotation.set(0, yaw + 1.0, 0);
    dummy.scale.set(s * 1.02, s * 0.88, s * 1.02);
    dummy.updateMatrix();
    subCrownAInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx - cosY * 1.15 * s, 4.45 * s, tz + sinY * 1.15 * s);
    dummy.rotation.set(0, yaw + 2.2, 0);
    dummy.scale.set(s * 0.96, s * 0.86, s * 0.96);
    dummy.updateMatrix();
    subCrownBInst.setMatrixAt(i, dummy.matrix);

    cColor.setHSL(0.30 + ((i % 7) - 3) * 0.012, 0.56, 0.74 + (i % 4) * 0.06);
    crownInst.setColorAt(i, cColor);
    subCrownAInst.setColorAt(i, cColor);
    subCrownBInst.setColorAt(i, cColor);
  });

  for (const inst of [trunkInst, branchLInst, branchRInst, crownInst, subCrownAInst, subCrownBInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // Coastal Palm Trees with Curved Trunks & Arched Alpha-Cutout Feathered Fronds
  const palmPositions: [number, number][] = [];
  for (let px = -175; px <= 175; px += 25) {
    if (Math.abs(px) < 16 || Math.abs(px - 150) < 16 || Math.abs(px + 150) < 16) continue;
    palmPositions.push([px, 166]);
  }
  const palmCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.25, 2.3, 0),
    new THREE.Vector3(0.55, 4.7, 0.1),
    new THREE.Vector3(0.75, 6.8, 0.15),
  ]);
  const palmTrunkGeo = trackGeo(new THREE.TubeGeometry(palmCurveL, 10, 0.24, 8, false));
  const palmFrondGeo = trackGeo(createArchedPalmFrondGeometry(1.75, 3.6));
  const palmAlphaTex = trackTex(createPalmFrondAlphaTexture(maxAnisotropy));
  const palmFrondMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: palmAlphaTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.72,
    })
  );

  for (const [px, pz] of palmPositions) {
    const palm = new THREE.Group();
    palm.position.set(px, 0, pz);
    palm.rotation.y = (px % 4 === 0 ? 0.3 : -0.3) + (px * 0.05);
    const pt = new THREE.Mesh(palmTrunkGeo, trunkMat);
    pt.castShadow = true;
    palm.add(pt);
    for (let f = 0; f < 7; f++) {
      const frond = new THREE.Mesh(palmFrondGeo, palmFrondMat);
      frond.position.set(0.75, 6.75, 0.15);
      frond.rotation.y = (f / 7) * Math.PI * 2;
      frond.rotation.x = 0.08 + (f % 2) * 0.12;
      frond.castShadow = true;
      palm.add(frond);
    }
    group.add(palm);
  }

  // 7. Instanced Streetlamps
  const lampPositions: [number, number][] = [];
  for (let x = -180; x <= 180; x += 45) {
    if (Math.abs(x) < 12 || Math.abs(x - 150) < 12 || Math.abs(x + 150) < 12) continue;
    lampPositions.push([x, -61], [x, 61], [x, 156]);
  }
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.16, 6.2, 10));
  poleGeo.translate(0, 3.1, 0);
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.28 }));
  const lampCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.0, 0),
    new THREE.Vector3(0, 6.55, 0.35),
    new THREE.Vector3(0, 6.72, 1.05),
    new THREE.Vector3(0, 6.45, 1.65),
  ]);
  const lampArmGeo = trackGeo(new THREE.TubeGeometry(lampCurve, 10, 0.065, 8, false));
  const bulbGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.30, 0.14, 14));
  bulbGeo.scale(1.0, 1.0, 1.45);
  bulbGeo.translate(0, 6.38, 1.68);
  const bulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 1.8,
    })
  );

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const armInst = new THREE.InstancedMesh(lampArmGeo, poleMat, lampPositions.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);
  lampPositions.forEach(([lx, lz], i) => {
    const faceDir = lz > 0 ? Math.PI : 0;
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, faceDir, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    armInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  for (const inst of [poleInst, armInst, bulbInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // 8. GPS Waypoint Beacon
  const waypointBeacon = new THREE.Group();
  waypointBeacon.visible = false;
  const beamGeo = trackGeo(new THREE.CylinderGeometry(1.1, 1.1, 46, 16, 1, true));
  beamGeo.translate(0, 23, 0);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  waypointBeacon.add(new THREE.Mesh(beamGeo, beamMat));
  group.add(waypointBeacon);

  // 9. Citywide Minecraft-Style NPC Population (Inside Houses, Businesses, Garages & Streets)
  const npcManager = buildCityNpcs();
  group.add(npcManager.group);

  return {
    group,
    colliders,
    padVisuals,
    interiorRoofs,
    parkedBayCars,
    waypointBeacon,
    waterTex,
    updateNpcs: npcManager.update,
    dispose: () => {
      npcManager.dispose();
      carDisposables.forEach((fn) => fn());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
