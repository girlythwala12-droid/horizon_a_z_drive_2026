import * as THREE from 'three';
import { findCarByKey, getDefaultCustomization } from '../data/carsAZ';
import type { CarSpec, CustomizationConfig } from '../types/game';
import { buildProceduralCar, type CarRig } from './carBuilder';
import {
  animateMinecraftPerson,
  buildMinecraftPerson,
  NPC_SKIN_PRESETS,
  type MinecraftPersonRig,
} from './characterBuilder';
import {
  createConcreteTexture,
  createSidewalkTexture,
  createSignTexture,
} from './proceduralTextures';
import type { ColliderBox } from './worldBuilder';

export interface ShowcaseCarEntry {
  id: string;
  spec: CarSpec;
  x: number;
  z: number;
  rotY: number;
  rig: CarRig;
  hidden: boolean;
  configKey: string;
}

export interface GarageNpcEntry {
  rig: MinecraftPersonRig;
  baseX: number;
  baseZ: number;
  walkRadius: number;
  baseRotY: number;
  phase: number;
}

export interface OutsideGarageHandles {
  group: THREE.Group;
  colliders: ColliderBox[];
  showcaseCars: ShowcaseCarEntry[];
  npcs: GarageNpcEntry[];
  exitGateZ: number;
  update: (elapsed: number, delta: number) => void;
  rebuildShowcaseCarColors: (customByLetter: Record<string, CustomizationConfig>) => void;
  dispose: () => void;
}

interface BayDef {
  id: string;
  carId: string;
  x: number;
  z: number;
  rotY: number;
  padColor: number;
}

const SHOWCASE_BAYS: BayDef[] = [
  // Left Showroom Row (angled toward central aisle)
  { id: 'sg_1', carId: 'bugatti_chiron', x: -13.5, z: -12.5, rotY: Math.PI * 0.34, padColor: 0x38bdf8 },
  { id: 'sg_2', carId: 'ferrari_sf90', x: -13.5, z: -4.2, rotY: Math.PI * 0.34, padColor: 0xf43f5e },
  { id: 'sg_3', carId: 'lamborghini_aventador', x: -13.5, z: 4.2, rotY: Math.PI * 0.34, padColor: 0xf59e0b },
  { id: 'sg_4', carId: 'porsche_911_gt3', x: -13.5, z: 12.5, rotY: Math.PI * 0.34, padColor: 0xa855f7 },
  // Right Showroom Row (angled toward central aisle)
  { id: 'sg_5', carId: 'bmw_m4', x: 13.5, z: -12.5, rotY: -Math.PI * 0.34, padColor: 0x10b981 },
  { id: 'sg_6', carId: 'toyota_hilux', x: 13.5, z: -4.2, rotY: -Math.PI * 0.34, padColor: 0xe2e8f0 },
  { id: 'sg_7', carId: 'jeep_wrangler', x: 13.5, z: 4.2, rotY: -Math.PI * 0.34, padColor: 0x84cc16 },
  { id: 'sg_8', carId: 'ford_mustang', x: 13.5, z: 12.5, rotY: -Math.PI * 0.34, padColor: 0x2563eb },
];

export function buildOutsideGarage(
  maxAnisotropy: number,
  shadowTex: THREE.Texture,
  customByLetter: Record<string, CustomizationConfig>
): OutsideGarageHandles {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const showcaseCars: ShowcaseCarEntry[] = [];
  const npcs: GarageNpcEntry[] = [];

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

  const floorTex = trackTex(createConcreteTexture('#232934', maxAnisotropy));
  floorTex.repeat.set(10, 9);
  const concreteTex = trackTex(createConcreteTexture('#3b4454', maxAnisotropy));
  concreteTex.repeat.set(4, 2);
  const apronTex = trackTex(createSidewalkTexture(maxAnisotropy));
  apronTex.repeat.set(8, 6);

  // Outer Scenic Apron & Driveway leading out toward the city
  const apronMat = trackMat(new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.88 }));
  const apron = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(180, 180)), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);

  // Polished Epoxy Showroom Floor (54m x 46m)
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.24,
      metalness: 0.18,
      envMapIntensity: 1.25,
    })
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(54, 0.14, 46)), floorMat);
  floor.position.set(0, -0.06, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Center Drive-Out Runway Strips
  const stripeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const centerLaneMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  const runway = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.5, 42)), centerLaneMat);
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.014, 0.5);
  group.add(runway);

  const lineGeo = trackGeo(new THREE.PlaneGeometry(0.18, 40));
  lineGeo.rotateX(-Math.PI / 2);
  for (const lx of [-4.75, 4.75]) {
    const line = new THREE.Mesh(lineGeo, stripeMat);
    line.position.set(lx, 0.018, 0.5);
    group.add(line);
  }

  // Structural Walls & Steel Architecture (open panoramic glass sides + high roof)
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.65, metalness: 0.2 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.34 }));
  const glassWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    })
  );

  // Back wall (-Z)
  const backLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(54, 2.2, 0.8)), wallMat);
  backLower.position.set(0, 1.1, -22.6);
  backLower.castShadow = true;
  group.add(backLower);

  const backGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(52, 6.2, 0.2)), glassWallMat);
  backGlass.position.set(0, 5.3, -22.6);
  group.add(backGlass);

  // Side walls (low concrete base + clear panoramic glass)
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.8, 1.8, 46)), wallMat);
    base.position.set(side * 26.6, 0.9, 0);
    base.castShadow = true;
    group.add(base);

    const sideGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 6.6, 45)), glassWallMat);
    sideGlass.position.set(side * 26.6, 5.1, 0);
    group.add(sideGlass);
  }

  // Front wall (+Z) with 14m Wide Open Exit Portal in the middle (x in [-7, +7])
  for (const side of [-1, 1]) {
    const frontWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20, 8.6, 0.8)), wallMat);
    frontWing.position.set(side * 17, 4.3, 22.6);
    frontWing.castShadow = true;
    group.add(frontWing);
  }
  const frontHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 2.4, 0.9)), steelMat);
  frontHeader.position.set(0, 7.4, 22.6);
  group.add(frontHeader);

  // Glowing Exit Gate Portal Sign
  const exitSignTex = trackTex(createSignTexture('EXIT TO CITY GAME  ^', 'DRIVE THROUGH OR TAP ENTER CITY', '#10b981'));
  const exitSignMat = trackMat(new THREE.MeshBasicMaterial({ map: exitSignTex }));
  const exitSign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.6, 1.9)), exitSignMat);
  exitSign.position.set(0, 7.35, 22.1);
  exitSign.rotation.y = Math.PI;
  group.add(exitSign);

  const exitPadMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.32 })
  );
  const exitPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(12.5, 4.2)), exitPadMat);
  exitPad.rotation.x = -Math.PI / 2;
  exitPad.position.set(0, 0.02, 20.6);
  group.add(exitPad);

  // Back Wall Horizon A-Z Showroom Banner
  const heroSignTex = trackTex(
    createSignTexture('HORIZON A–Z PRIVATE GARAGE', 'WALK UP TO ANY CAR & PRESS F TO DRIVE', '#f59e0b')
  );
  const heroSignMat = trackMat(new THREE.MeshBasicMaterial({ map: heroSignTex }));
  const heroSign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(18, 3.2)), heroSignMat);
  heroSign.position.set(0, 5.2, -22.1);
  group.add(heroSign);

  // Steel Roof Trusses & Skylight Ribbing (keeping center airy & bright)
  const trussGeo = trackGeo(new THREE.BoxGeometry(54, 0.45, 0.55));
  const ledMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const ledGeo = trackGeo(new THREE.BoxGeometry(14, 0.14, 0.42));
  for (let tz = -16; tz <= 16; tz += 8) {
    const truss = new THREE.Mesh(trussGeo, steelMat);
    truss.position.set(0, 8.7, tz);
    group.add(truss);

    for (const lx of [-13.5, 13.5]) {
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(lx, 8.42, tz);
      group.add(led);
    }
  }

  // Mechanic Equipment: Red Tool Chests, Tire Racks & 2-Post Hydraulic Lift
  const toolRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 }));
  const rubberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 }));
  const yellowLiftMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 }));

  for (const tx of [-22.5, 22.5]) {
    const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 1.35, 1.0)), toolRedMat);
    chest.position.set(tx, 0.68, -19.8);
    chest.castShadow = true;
    group.add(chest);

    const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.05, 1.1)), steelMat);
    bench.position.set(tx * 0.62, 0.52, -21.0);
    group.add(bench);
  }

  // Stacked spare racing tires near back corners
  const spareTireGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18));
  for (const sx of [-24.2, 24.2]) {
    for (let st = 0; st < 4; st++) {
      const tMesh = new THREE.Mesh(spareTireGeo, rubberMat);
      tMesh.position.set(sx, 0.15 + st * 0.31, -18.2);
      group.add(tMesh);
    }
  }

  // Yellow 2-Post Lift frame in back-left service corner
  for (const lp of [-21.8, -18.2]) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 4.2, 0.32)), yellowLiftMat);
    post.position.set(lp, 2.1, -19.2);
    group.add(post);
  }

  // Perimeter Wall Colliders (leaving front exit gate x in [-7, +7] wide open)
  colliders.push(
    { minX: -27.5, maxX: -26.0, minZ: -23.5, maxZ: 23.5 },
    { minX: 26.0, maxX: 27.5, minZ: -23.5, maxZ: 23.5 },
    { minX: -27.5, maxX: 27.5, minZ: -23.5, maxZ: -22.0 },
    { minX: -27.5, maxX: -7.0, minZ: 22.0, maxZ: 23.5 },
    { minX: 7.0, maxX: 27.5, minZ: 22.0, maxZ: 23.5 }
  );

  // Illuminated Display Pads + 8 Distinct Showcase Cars
  const padGeo = trackGeo(new THREE.CylinderGeometry(3.1, 3.25, 0.08, 32));
  const ringGeo = trackGeo(new THREE.RingGeometry(2.85, 3.05, 36));
  ringGeo.rotateX(-Math.PI / 2);
  const padBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.6 })
  );

  const buildCarForBay = (bay: BayDef, customMap: Record<string, CustomizationConfig>) => {
    const spec = findCarByKey(bay.carId);
    const cfg = customMap[spec.id] || customMap[spec.letter] || getDefaultCustomization(spec);
    const configKey = JSON.stringify(cfg);
    // Unoccupied showroom display cars use exterior LOD for fast frame times
    const rig = buildProceduralCar(spec, cfg, shadowTex, false, null, 'exterior');
    rig.root.position.set(bay.x, 0.08, bay.z);
    rig.root.rotation.y = bay.rotY;
    group.add(rig.root);
    return { spec, rig, configKey };
  };

  for (const bay of SHOWCASE_BAYS) {
    const pad = new THREE.Mesh(padGeo, padBaseMat);
    pad.position.set(bay.x, 0.04, bay.z);
    pad.receiveShadow = true;
    group.add(pad);

    const glowRingMat = trackMat(
      new THREE.MeshBasicMaterial({ color: bay.padColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    const glowRing = new THREE.Mesh(ringGeo, glowRingMat);
    glowRing.position.set(bay.x, 0.085, bay.z);
    group.add(glowRing);

    const { spec, rig, configKey } = buildCarForBay(bay, customByLetter);
    showcaseCars.push({
      id: bay.id,
      spec,
      x: bay.x,
      z: bay.z,
      rotY: bay.rotY,
      rig,
      hidden: false,
      configKey,
    });
  }

  // Showroom Mechanics & Visitors (Minecraft-style people working inside the outside garage)
  const npcDefs = [
    { x: -19.8, z: -17.0, walkRadius: 1.8, rotY: 0.4, presetIdx: 6, phase: 0.2 },
    { x: 7.4, z: -9.0, walkRadius: 3.2, rotY: -0.9, presetIdx: 9, phase: 1.8 },
    { x: -7.2, z: 7.8, walkRadius: 2.6, rotY: 1.1, presetIdx: 2, phase: 3.4 },
  ];
  for (const nd of npcDefs) {
    const rig = buildMinecraftPerson(NPC_SKIN_PRESETS[nd.presetIdx % NPC_SKIN_PRESETS.length], 1.0, false);
    rig.root.position.set(nd.x, 0, nd.z);
    rig.root.rotation.y = nd.rotY;
    group.add(rig.root);
    npcs.push({
      rig,
      baseX: nd.x,
      baseZ: nd.z,
      walkRadius: nd.walkRadius,
      baseRotY: nd.rotY,
      phase: nd.phase,
    });
  }

  return {
    group,
    colliders,
    showcaseCars,
    npcs,
    exitGateZ: 20.5,
    update: (elapsed: number, delta: number) => {
      for (const npc of npcs) {
        const t = elapsed * 0.45 + npc.phase;
        const nx = npc.baseX + Math.sin(t) * npc.walkRadius;
        const nz = npc.baseZ + Math.cos(t * 0.7) * (npc.walkRadius * 0.6);
        const dx = nx - npc.rig.root.position.x;
        const dz = nz - npc.rig.root.position.z;
        const moveDist = Math.hypot(dx, dz);
        const spd = delta > 0 ? moveDist / delta : 0;
        npc.rig.root.position.set(nx, 0, nz);
        if (moveDist > 0.002) {
          npc.rig.root.rotation.y = Math.atan2(dx, dz);
        }
        animateMinecraftPerson(npc.rig, Math.min(2.6, spd), elapsed, false, 0, delta);
      }
    },
    rebuildShowcaseCarColors: (customMap: Record<string, CustomizationConfig>) => {
      for (let i = 0; i < showcaseCars.length; i++) {
        const entry = showcaseCars[i];
        const bay = SHOWCASE_BAYS[i];
        const cfg = customMap[entry.spec.id] || customMap[entry.spec.letter] || getDefaultCustomization(entry.spec);
        const nextKey = JSON.stringify(cfg);
        if (nextKey === entry.configKey) continue;

        const wasHidden = entry.hidden;
        group.remove(entry.rig.root);
        entry.rig.dispose();
        const { rig, configKey } = buildCarForBay(bay, customMap);
        rig.root.visible = !wasHidden;
        entry.rig = rig;
        entry.configKey = configKey;
      }
    },
    dispose: () => {
      showcaseCars.forEach((sc) => sc.rig.dispose());
      npcs.forEach((n) => n.rig.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
