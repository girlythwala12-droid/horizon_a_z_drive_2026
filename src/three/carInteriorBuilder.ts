import * as THREE from 'three';
import { INTERIOR_THEMES } from '../data/carsAZ';
import type { CarSpec, CustomizationConfig } from '../types/game';
import {
  createDashboardClusterTexture,
  getCachedCarbonWeaveTexture,
  getCachedInfotainmentTexture,
  getCachedQuiltedLeatherTexture,
  getCachedWoodGrainTexture,
} from './proceduralTextures';

export interface InteriorBuildContext {
  bodyGroup: THREE.Group;
  spec: CarSpec;
  config: CustomizationConfig;
  hoodStartZ: number;
  cabinRearZ: number;
  cabinCenterZ: number;
  cabinLen: number;
  cabinWidth: number;
  roofY: number;
  driverX: number;
  darkTrimMat: THREE.Material;
  chromeMat: THREE.Material;
  brakeLightMat: THREE.Material;
  createRoundedBlockGeo: (w: number, h: number, d: number, r?: number, segs?: number) => THREE.ExtrudeGeometry;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
}

export interface InteriorMaterialsBundle {
  primaryLeatherMat: THREE.MeshStandardMaterial;
  quiltedLeatherMat: THREE.MeshStandardMaterial;
  secondaryLeatherMat: THREE.MeshStandardMaterial;
  trimInlayMat: THREE.Material;
  ambientLedMat: THREE.MeshBasicMaterial;
  stitchColorMat: THREE.MeshStandardMaterial;
}

export interface InteriorRigOutputs {
  steeringWheelMesh: THREE.Group;
  speedNeedlePivot: THREE.Group;
  rpmNeedlePivot: THREE.Group;
  hbLeverPivot: THREE.Group;
  materials: InteriorMaterialsBundle;
}

export function createInteriorMaterials(
  config: CustomizationConfig,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T
): InteriorMaterialsBundle {
  const theme =
    INTERIOR_THEMES.find((t) => t.id === (config.interiorTheme ?? 'obsidian')) ?? INTERIOR_THEMES[0];

  const primaryLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.primaryHex,
      roughness: 0.58,
      metalness: 0.05,
    })
  );

  const quiltedTex = getCachedQuiltedLeatherTexture(theme.primaryHex, theme.stitchHex);
  const quiltedLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: quiltedTex,
      roughness: 0.54,
      metalness: 0.06,
    })
  );

  const secondaryLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.secondaryHex,
      roughness: 0.68,
      metalness: 0.06,
    })
  );

  const stitchColorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.stitchHex,
      roughness: 0.38,
      metalness: 0.25,
    })
  );

  const ambientLedMat = trackMat(new THREE.MeshBasicMaterial({ color: theme.ambientHex }));

  let trimInlayMat: THREE.Material;
  if (theme.inlayType === 'wood') {
    const woodTex = getCachedWoodGrainTexture('#613016');
    trimInlayMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: woodTex,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 0.95,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.5,
      })
    );
  } else if (theme.inlayType === 'carbon') {
    const carbonTex = getCachedCarbonWeaveTexture();
    trimInlayMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: carbonTex,
        roughness: 0.22,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.4,
      })
    );
  } else if (theme.inlayType === 'gold') {
    trimInlayMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        roughness: 0.2,
        metalness: 0.9,
        envMapIntensity: 1.7,
      })
    );
  } else {
    trimInlayMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.22,
        metalness: 0.88,
        envMapIntensity: 1.6,
      })
    );
  }

  return {
    primaryLeatherMat,
    quiltedLeatherMat,
    secondaryLeatherMat,
    trimInlayMat,
    ambientLedMat,
    stitchColorMat,
  };
}

export function buildRealisticCarInterior(ctx: InteriorBuildContext): InteriorRigOutputs {
  const {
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
  } = ctx;
  const d = spec.dimensions;
  const mats = createInteriorMaterials(config, trackMat, trackTex);

  const carpetMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.95, metalness: 0.02 })
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.85, metalness: 0.05 })
  );

  // 1. Plush Cabin Floor Carpet & Ribbed Floor Mats
  const cabinFloor = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.92, 0.035, cabinLen * 0.92, 0.015, 2)),
    carpetMat
  );
  cabinFloor.position.set(0, 0.115, cabinCenterZ);
  cabinFloor.receiveShadow = true;
  bodyGroup.add(cabinFloor);

  const matGeo = trackGeo(createRoundedBlockGeo(cabinWidth * 0.34, 0.016, 0.56, 0.008, 2));
  const heelGeo = trackGeo(createRoundedBlockGeo(0.18, 0.018, 0.12, 0.004, 2));
  for (const side of [-1, 1]) {
    const fMat = new THREE.Mesh(matGeo, rubberMat);
    fMat.position.set(side * cabinWidth * 0.24, 0.135, hoodStartZ - 0.56);
    bodyGroup.add(fMat);

    const heel = new THREE.Mesh(heelGeo, chromeMat);
    heel.position.set(side * cabinWidth * 0.24, 0.138, hoodStartZ - 0.44);
    bodyGroup.add(heel);
  }

  // 2. Sculpted Multi-Tier Dashboard + Decorative Wood/Carbon/Gold Inlay + Ambient Light Strip
  const dashUpper = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.93, 0.13, 0.48, 0.045, 3)),
    mats.secondaryLeatherMat
  );
  dashUpper.position.set(0, d.bodyHeight * 0.81, hoodStartZ - 0.24);
  bodyGroup.add(dashUpper);

  const dashMid = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.91, 0.11, 0.42, 0.03, 3)),
    mats.primaryLeatherMat
  );
  dashMid.position.set(0, d.bodyHeight * 0.70, hoodStartZ - 0.23);
  bodyGroup.add(dashMid);

  const dashInlay = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.89, 0.055, 0.032, 0.01, 2)),
    mats.trimInlayMat
  );
  dashInlay.position.set(0, d.bodyHeight * 0.73, hoodStartZ - 0.44);
  bodyGroup.add(dashInlay);

  // Glowing Ambient LED Light Pipe under Dashboard Inlay
  const dashLed = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.86, 0.01, 0.016, 0.004, 2)),
    mats.ambientLedMat
  );
  dashLed.position.set(0, d.bodyHeight * 0.695, hoodStartZ - 0.445);
  bodyGroup.add(dashLed);

  const dashLower = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.90, 0.21, 0.32, 0.035, 3)),
    mats.secondaryLeatherMat
  );
  dashLower.position.set(0, d.bodyHeight * 0.56, hoodStartZ - 0.20);
  bodyGroup.add(dashLower);

  // Passenger Glovebox Door + Chrome Latch Handle
  const glovebox = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(cabinWidth * 0.34, 0.15, 0.025, 0.01, 2)),
    mats.primaryLeatherMat
  );
  glovebox.position.set(-driverX * 0.98, d.bodyHeight * 0.60, hoodStartZ - 0.365);
  bodyGroup.add(glovebox);

  const gloveLatch = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.08, 0.018, 0.028, 0.005, 2)),
    chromeMat
  );
  gloveLatch.position.set(-driverX * 0.98 + 0.08, d.bodyHeight * 0.64, hoodStartZ - 0.378);
  bodyGroup.add(gloveLatch);

  // Instrument Binnacle Hood + Gauge Cluster Screen + Live Needles
  const binnacleHood = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.48, 0.19, 0.20, 0.048, 3)),
    mats.secondaryLeatherMat
  );
  binnacleHood.position.set(driverX, d.bodyHeight * 0.89, hoodStartZ - 0.37);
  bodyGroup.add(binnacleHood);

  const clusterTex = trackTex(createDashboardClusterTexture(spec.name));
  const clusterMat = trackMat(new THREE.MeshBasicMaterial({ map: clusterTex }));
  const clusterScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.42, 0.145)), clusterMat);
  clusterScreen.position.set(driverX, d.bodyHeight * 0.885, hoodStartZ - 0.472);
  clusterScreen.rotation.y = Math.PI;
  bodyGroup.add(clusterScreen);

  const needleGeo = trackGeo(new THREE.BoxGeometry(0.007, 0.046, 0.004));
  needleGeo.translate(0, 0.021, 0);
  const needleMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf97316 }));

  const speedNeedlePivot = new THREE.Group();
  speedNeedlePivot.position.set(driverX + 0.118, d.bodyHeight * 0.885, hoodStartZ - 0.476);
  speedNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
  bodyGroup.add(speedNeedlePivot);

  const rpmNeedlePivot = new THREE.Group();
  rpmNeedlePivot.position.set(driverX - 0.118, d.bodyHeight * 0.885, hoodStartZ - 0.476);
  rpmNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
  bodyGroup.add(rpmNeedlePivot);

  // Floating Center Infotainment Screen + Climate Control Panel
  const infoBezel = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.36, 0.21, 0.038, 0.015, 2)),
    chromeMat
  );
  infoBezel.position.set(0, d.bodyHeight * 0.87, hoodStartZ - 0.43);
  infoBezel.rotation.x = -0.14;
  bodyGroup.add(infoBezel);

  const infoTex = getCachedInfotainmentTexture();
  const infoMat = trackMat(new THREE.MeshBasicMaterial({ map: infoTex }));
  const infoScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.33, 0.18)), infoMat);
  infoScreen.position.set(0, d.bodyHeight * 0.87, hoodStartZ - 0.452);
  infoScreen.rotation.y = Math.PI;
  infoScreen.rotation.x = 0.14;
  bodyGroup.add(infoScreen);

  // Climate Control Module with Dual Chrome Knobs & Buttons
  const hvacPanel = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.28, 0.085, 0.032, 0.01, 2)),
    darkTrimMat
  );
  hvacPanel.position.set(0, d.bodyHeight * 0.68, hoodStartZ - 0.44);
  hvacPanel.rotation.x = -0.18;
  bodyGroup.add(hvacPanel);

  const dialGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.026, 0.025, 16));
  dialGeo.rotateX(Math.PI / 2);
  for (const dx of [-0.09, 0.09]) {
    const dial = new THREE.Mesh(dialGeo, chromeMat);
    dial.position.set(dx, d.bodyHeight * 0.68, hoodStartZ - 0.456);
    bodyGroup.add(dial);
  }
  const acLed = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.09, 0.022)),
    mats.ambientLedMat
  );
  acLed.rotation.y = Math.PI;
  acLed.position.set(0, d.bodyHeight * 0.685, hoodStartZ - 0.458);
  bodyGroup.add(acLed);

  // 4 Detailed Turbine Air Vents with Chrome Rings & Louver Blades
  const ventRingGeo = trackGeo(new THREE.TorusGeometry(0.04, 0.009, 10, 20));
  const ventBackGeo = trackGeo(new THREE.CircleGeometry(0.038, 16));
  const ventLouverGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.008, 0.012));
  for (const vx of [-cabinWidth * 0.39, -0.09, 0.09, cabinWidth * 0.39]) {
    const vz = hoodStartZ - 0.445;
    const vy = d.bodyHeight * 0.74;
    const vent = new THREE.Mesh(ventRingGeo, chromeMat);
    vent.position.set(vx, vy, vz);
    bodyGroup.add(vent);

    const vBack = new THREE.Mesh(ventBackGeo, darkTrimMat);
    vBack.rotation.y = Math.PI;
    vBack.position.set(vx, vy, vz + 0.004);
    bodyGroup.add(vBack);

    const louver = new THREE.Mesh(ventLouverGeo, chromeMat);
    louver.position.set(vx, vy, vz - 0.002);
    bodyGroup.add(louver);
  }

  // Push-to-Start Ignition Button with Chrome Bezel
  const startRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.022, 0.005, 8, 16)),
    chromeMat
  );
  startRing.position.set(driverX + 0.21, d.bodyHeight * 0.73, hoodStartZ - 0.45);
  bodyGroup.add(startRing);

  const startBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 14)),
    brakeLightMat
  );
  startBtn.rotation.x = Math.PI / 2;
  startBtn.position.set(driverX + 0.21, d.bodyHeight * 0.73, hoodStartZ - 0.448);
  bodyGroup.add(startBtn);

  // 3. Center Tunnel Console (Side Knee Bolsters, Trim Plate, Cupholders, Phone Charger, Shifter, iDrive, Handbrake, Armrest)
  const consoleBase = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.32, 0.27, cabinLen * 0.72, 0.04, 3)),
    mats.secondaryLeatherMat
  );
  consoleBase.position.set(0, 0.24, cabinCenterZ);
  bodyGroup.add(consoleBase);

  const consoleTopPlate = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.24, 0.025, cabinLen * 0.56, 0.01, 2)),
    mats.trimInlayMat
  );
  consoleTopPlate.position.set(0, 0.375, cabinCenterZ + 0.08);
  bodyGroup.add(consoleTopPlate);

  // Padded Knee Bolsters along console sides
  const kneeGeo = trackGeo(createRoundedBlockGeo(0.045, 0.14, 0.42, 0.02, 2));
  for (const side of [-1, 1]) {
    const knee = new THREE.Mesh(kneeGeo, mats.primaryLeatherMat);
    knee.position.set(side * 0.165, 0.29, hoodStartZ - 0.54);
    bodyGroup.add(knee);
  }

  // Wireless Phone Tray + Smartphone
  const phoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.15, metalness: 0.7 }));
  const phone = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.085, 0.012, 0.16, 0.005, 2)),
    phoneMat
  );
  phone.position.set(0.04, 0.392, hoodStartZ - 0.44);
  phone.rotation.y = 0.06;
  bodyGroup.add(phone);

  // Dual Recessed Cupholders
  const cupRingGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.007, 8, 18));
  cupRingGeo.rotateX(Math.PI / 2);
  const cupWellGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.034, 0.03, 14));
  for (const cz of [cabinCenterZ + 0.06, cabinCenterZ + 0.16]) {
    const cup = new THREE.Mesh(cupRingGeo, chromeMat);
    cup.position.set(-0.045, 0.392, cz);
    bodyGroup.add(cup);
    const well = new THREE.Mesh(cupWellGeo, darkTrimMat);
    well.position.set(-0.045, 0.378, cz);
    bodyGroup.add(well);
  }

  // iDrive Rotary Dial
  const iDrive = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.026, 18)),
    chromeMat
  );
  iDrive.position.set(0.045, 0.398, cabinCenterZ + 0.04);
  bodyGroup.add(iDrive);

  // Leather Shift Boot + Machined Stem + Contoured Knob
  const shiftBoot = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.058, 0.095, 14)),
    mats.primaryLeatherMat
  );
  shiftBoot.position.set(-0.03, 0.42, hoodStartZ - 0.62);
  bodyGroup.add(shiftBoot);

  const stick = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.15, 12)),
    chromeMat
  );
  stick.position.set(-0.03, 0.49, hoodStartZ - 0.62);
  stick.rotation.x = -0.14;
  bodyGroup.add(stick);

  const knobMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.03, 16, 14)),
    mats.trimInlayMat
  );
  knobMesh.position.set(-0.03, 0.57, hoodStartZ - 0.64);
  bodyGroup.add(knobMesh);

  // Animated 3D Handbrake Lever + Chrome Release Button
  const hbLeverPivot = new THREE.Group();
  hbLeverPivot.position.set(0.075, 0.395, cabinCenterZ + 0.10);
  const hbLever = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.032, 0.034, 0.21, 0.012, 2)),
    mats.primaryLeatherMat
  );
  hbLever.position.set(0, 0.022, -0.075);
  hbLever.rotation.x = -0.18;
  hbLeverPivot.add(hbLever);
  const hbBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 10)),
    chromeMat
  );
  hbBtn.rotation.x = Math.PI / 2;
  hbBtn.position.set(0, 0.005, -0.185);
  hbLeverPivot.add(hbBtn);
  bodyGroup.add(hbLeverPivot);

  // Plush Center Storage Armrest
  const armrest = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.25, 0.09, 0.36, 0.035, 3)),
    mats.quiltedLeatherMat
  );
  armrest.position.set(0, 0.42, cabinCenterZ - 0.20);
  bodyGroup.add(armrest);

  // 4. Aluminum Sport Pedals (Clutch, Brake, Throttle) + Footrest Dead Pedal
  const pedalGeo = trackGeo(createRoundedBlockGeo(0.062, 0.115, 0.016, 0.006, 2));
  for (const [px, py] of [
    [driverX - 0.115, 0.19],
    [driverX - 0.02, 0.20],
    [driverX + 0.075, 0.17],
  ]) {
    const pedal = new THREE.Mesh(pedalGeo, chromeMat);
    pedal.position.set(px, py, hoodStartZ - 0.30);
    pedal.rotation.x = -0.45;
    bodyGroup.add(pedal);
  }
  const deadPedal = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.07, 0.16, 0.02, 0.008, 2)),
    chromeMat
  );
  deadPedal.position.set(driverX + 0.17, 0.22, hoodStartZ - 0.26);
  deadPedal.rotation.x = -0.58;
  bodyGroup.add(deadPedal);

  // 5. Rearview Mirror, Dual Sun Visors, Headliner Frame, Panoramic Glass Moonroof & Dome Light
  const rvStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.012, 0.08, 8)), darkTrimMat);
  rvStem.position.set(0, roofY - 0.06, hoodStartZ - cabinLen * 0.17);
  rvStem.rotation.x = 0.4;
  bodyGroup.add(rvStem);

  const rvMirror = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.24, 0.068, 0.026, 0.012, 2)),
    darkTrimMat
  );
  rvMirror.position.set(0, roofY - 0.11, hoodStartZ - cabinLen * 0.19);
  bodyGroup.add(rvMirror);

  const rvGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.22, 0.052)), chromeMat);
  rvGlass.rotation.y = Math.PI;
  rvGlass.position.set(0, roofY - 0.11, hoodStartZ - cabinLen * 0.19 - 0.015);
  bodyGroup.add(rvGlass);

  const visorGeo = trackGeo(createRoundedBlockGeo(0.32, 0.095, 0.02, 0.008, 2));
  for (const side of [-1, 1]) {
    const visor = new THREE.Mesh(visorGeo, mats.secondaryLeatherMat);
    visor.position.set(side * (cabinWidth * 0.24), roofY - 0.065, hoodStartZ - cabinLen * 0.18);
    visor.rotation.x = 0.35;
    bodyGroup.add(visor);
  }

  // Overhead Dome Console & Ambient Dome Light
  const domeConsole = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.22, 0.032, 0.16, 0.012, 2)),
    darkTrimMat
  );
  domeConsole.position.set(0, roofY - 0.018, hoodStartZ - cabinLen * 0.26);
  bodyGroup.add(domeConsole);

  const domeLamp = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.11, 0.012, 0.055, 0.004, 2)),
    mats.ambientLedMat
  );
  domeLamp.position.set(0, roofY - 0.032, hoodStartZ - cabinLen * 0.26);
  bodyGroup.add(domeLamp);

  // 6. Steering Column, Indicator/Wiper Stalks, Paddle Shifters & 4 Swappable Steering Wheels
  const colShroud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.20, 14)),
    darkTrimMat
  );
  colShroud.rotation.x = Math.PI / 2 - 0.32;
  colShroud.position.set(driverX, d.bodyHeight * 0.77, hoodStartZ - 0.44);
  bodyGroup.add(colShroud);

  const stalkGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.01, 0.12, 8));
  stalkGeo.rotateZ(Math.PI / 2);
  for (const sSide of [-1, 1]) {
    const stalk = new THREE.Mesh(stalkGeo, darkTrimMat);
    stalk.position.set(driverX + sSide * 0.095, d.bodyHeight * 0.79, hoodStartZ - 0.47);
    stalk.rotation.y = sSide * 0.22;
    bodyGroup.add(stalk);
  }

  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.position.set(driverX, d.bodyHeight * 0.80, hoodStartZ - 0.54);
  steeringWheelMesh.rotation.x = -0.32;

  const swStyle = config.steeringWheelStyle ?? 'sport_d';
  const wheelRimMat =
    swStyle === 'luxury_wood'
      ? trackMat(
          new THREE.MeshPhysicalMaterial({
            map: getCachedWoodGrainTexture('#683214'),
            roughness: 0.12,
            clearcoat: 0.95,
          })
        )
      : swStyle === 'gt_carbon'
        ? trackMat(
            new THREE.MeshPhysicalMaterial({
              map: getCachedCarbonWeaveTexture(),
              roughness: 0.2,
              clearcoat: 0.85,
            })
          )
        : mats.secondaryLeatherMat;

  const rimRadius = swStyle === 'drift_deep' ? 0.185 : 0.198;
  const rimTube = swStyle === 'luxury_wood' ? 0.022 : 0.027;
  const dishOffset = swStyle === 'drift_deep' ? -0.055 : 0;

  if (swStyle === 'sport_d') {
    // Perforated D-shaped sport wheel (arc + flat bottom bar)
    const dArc = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rimRadius, rimTube, 14, 32, Math.PI * 1.48)),
      wheelRimMat
    );
    dArc.rotation.z = -Math.PI * 0.24;
    steeringWheelMesh.add(dArc);

    const flatBottom = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(rimRadius * 1.38, rimTube * 2.0, rimTube * 2.0, 0.015, 2)),
      wheelRimMat
    );
    flatBottom.position.y = -rimRadius * 0.72;
    steeringWheelMesh.add(flatBottom);
  } else {
    const swRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rimRadius, rimTube, 14, 36)),
      wheelRimMat
    );
    swRing.position.z = dishOffset;
    steeringWheelMesh.add(swRing);
  }

  // Top 12-o'clock Centering Marker or GT Shift LED Bar
  if (swStyle === 'gt_carbon') {
    const ledBar = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(0.11, 0.016, 0.022, 0.005, 2)),
      mats.ambientLedMat
    );
    ledBar.position.set(0, rimRadius, 0.014);
    steeringWheelMesh.add(ledBar);
  } else {
    const topMark = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rimRadius, rimTube + 0.002, 10, 10, 0.22)),
      mats.stitchColorMat
    );
    topMark.rotation.z = Math.PI / 2 - 0.11;
    topMark.position.z = dishOffset;
    steeringWheelMesh.add(topMark);
  }

  const colHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.048, 0.15, 14)),
    darkTrimMat
  );
  colHub.rotation.x = Math.PI / 2;
  colHub.position.z = 0.075;
  steeringWheelMesh.add(colHub);

  // Horizontal & Vertical Spokes + Brushed Metal Paddle Shifters
  const spokeMat = swStyle === 'luxury_wood' ? chromeMat : mats.trimInlayMat;
  const swHorizSpoke = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(rimRadius * 1.82, 0.032, 0.018, 0.006, 2)),
    spokeMat
  );
  swHorizSpoke.position.z = dishOffset * 0.5;
  steeringWheelMesh.add(swHorizSpoke);

  const swBotSpoke = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.038, rimRadius * 0.84, 0.018, 0.006, 2)),
    spokeMat
  );
  swBotSpoke.position.set(0, -rimRadius * 0.42, dishOffset * 0.5);
  steeringWheelMesh.add(swBotSpoke);

  // Left & Right Steering Paddle Shifters
  const paddleGeo = trackGeo(createRoundedBlockGeo(0.032, 0.105, 0.012, 0.005, 2));
  for (const pSide of [-1, 1]) {
    const paddle = new THREE.Mesh(paddleGeo, chromeMat);
    paddle.position.set(pSide * 0.115, 0.025, 0.036);
    paddle.rotation.z = -pSide * 0.12;
    steeringWheelMesh.add(paddle);
  }

  const swCenterGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.062, 0.036, 18));
  swCenterGeo.rotateX(Math.PI / 2);
  steeringWheelMesh.add(new THREE.Mesh(swCenterGeo, mats.secondaryLeatherMat));
  const swCapGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 14));
  swCapGeo.rotateX(Math.PI / 2);
  steeringWheelMesh.add(new THREE.Mesh(swCapGeo, mats.stitchColorMat));

  bodyGroup.add(steeringWheelMesh);

  // 7. Diamond-Quilted Ergonomic Front Bucket Seats + Diagonal Seatbelts + Full Rear Bench Seats
  const seatBaseGeo = trackGeo(createRoundedBlockGeo(0.43, 0.115, 0.48, 0.045, 3));
  const seatPadGeo = trackGeo(createRoundedBlockGeo(0.28, 0.05, 0.42, 0.02, 2));
  const seatBackGeo = trackGeo(createRoundedBlockGeo(0.40, 0.56, 0.11, 0.045, 3));
  const backInsertGeo = trackGeo(createRoundedBlockGeo(0.25, 0.46, 0.045, 0.018, 2));
  const bolsterGeo = trackGeo(createRoundedBlockGeo(0.092, 0.52, 0.16, 0.035, 3));
  const headrestGeo = trackGeo(createRoundedBlockGeo(0.22, 0.16, 0.10, 0.04, 3));
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 8));

  for (const side of [-1, 1]) {
    const sx = side * cabinWidth * 0.22;
    const sb = new THREE.Mesh(seatBaseGeo, mats.secondaryLeatherMat);
    sb.position.set(sx, 0.195, cabinCenterZ - 0.03);
    bodyGroup.add(sb);

    const sPad = new THREE.Mesh(seatPadGeo, mats.quiltedLeatherMat);
    sPad.position.set(sx, 0.235, cabinCenterZ - 0.02);
    bodyGroup.add(sPad);

    const sback = new THREE.Mesh(seatBackGeo, mats.secondaryLeatherMat);
    sback.position.set(sx, 0.46, cabinCenterZ - 0.24);
    sback.rotation.x = -0.15;
    bodyGroup.add(sback);

    const sInsert = new THREE.Mesh(backInsertGeo, mats.quiltedLeatherMat);
    sInsert.position.set(sx, 0.47, cabinCenterZ - 0.20);
    sInsert.rotation.x = -0.15;
    bodyGroup.add(sInsert);

    for (const bSide of [-1, 1]) {
      const bol = new THREE.Mesh(bolsterGeo, mats.primaryLeatherMat);
      bol.position.set(sx + bSide * 0.18, 0.45, cabinCenterZ - 0.20);
      bol.rotation.x = -0.15;
      bodyGroup.add(bol);
    }

    for (const pOff of [-0.055, 0.055]) {
      const post = new THREE.Mesh(postGeo, chromeMat);
      post.position.set(sx + pOff, 0.73, cabinCenterZ - 0.28);
      bodyGroup.add(post);
    }

    const hr = new THREE.Mesh(headrestGeo, mats.primaryLeatherMat);
    hr.position.set(sx, 0.81, cabinCenterZ - 0.28);
    bodyGroup.add(hr);

    // Diagonal Accent Seatbelt Strap from B-pillar shoulder anchor across seat
    const belt = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(0.036, 0.56, 0.014, 0.004, 2)),
      mats.stitchColorMat
    );
    belt.position.set(sx + side * 0.05, 0.49, cabinCenterZ - 0.16);
    belt.rotation.z = side * 0.34;
    belt.rotation.x = -0.15;
    bodyGroup.add(belt);
  }

  // Full Rear Bench Seats (when cabin length has space behind front seats)
  if (cabinLen >= 1.58) {
    const rearSeatZ = cabinRearZ + 0.36;
    const rearCushion = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(cabinWidth * 0.84, 0.12, 0.42, 0.04, 3)),
      mats.quiltedLeatherMat
    );
    rearCushion.position.set(0, 0.20, rearSeatZ + 0.05);
    bodyGroup.add(rearCushion);

    const rearBack = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(cabinWidth * 0.84, 0.48, 0.12, 0.04, 3)),
      mats.quiltedLeatherMat
    );
    rearBack.position.set(0, 0.43, rearSeatZ - 0.15);
    rearBack.rotation.x = -0.16;
    bodyGroup.add(rearBack);

    for (const side of [-1, 1]) {
      const rHead = new THREE.Mesh(headrestGeo, mats.primaryLeatherMat);
      rHead.position.set(side * cabinWidth * 0.24, 0.72, rearSeatZ - 0.19);
      bodyGroup.add(rHead);
    }

    const rearArmrest = new THREE.Mesh(
      trackGeo(createRoundedBlockGeo(0.18, 0.08, 0.28, 0.025, 2)),
      mats.primaryLeatherMat
    );
    rearArmrest.position.set(0, 0.33, rearSeatZ + 0.02);
    bodyGroup.add(rearArmrest);
  }

  return {
    steeringWheelMesh,
    speedNeedlePivot,
    rpmNeedlePivot,
    hbLeverPivot,
    materials: mats,
  };
}

export function addDoorInteriorPanel(
  pivot: THREE.Group,
  side: -1 | 1,
  doorThick: number,
  doorLen: number,
  bodyHeight: number,
  mats: InteriorMaterialsBundle,
  chromeMat: THREE.Material,
  darkTrimMat: THREE.Material,
  createRoundedBlockGeo: (w: number, h: number, d: number, r?: number, segs?: number) => THREE.ExtrudeGeometry,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
) {
  const innerX = -side * (doorThick * 0.48);

  // Main Sculpted Leather Door Card
  const doorCard = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.032, bodyHeight * 0.66, doorLen * 0.92, 0.012, 2)),
    mats.secondaryLeatherMat
  );
  doorCard.position.set(innerX, -0.02, -doorLen / 2);
  pivot.add(doorCard);

  // Diamond-Quilted Center Door Insert
  const doorQuilt = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.022, bodyHeight * 0.34, doorLen * 0.66, 0.01, 2)),
    mats.quiltedLeatherMat
  );
  doorQuilt.position.set(innerX - side * 0.01, 0.02, -doorLen * 0.5);
  pivot.add(doorQuilt);

  // Trim Inlay Molding + Ambient LED Strip
  const doorInlay = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.022, 0.036, doorLen * 0.80, 0.008, 2)),
    mats.trimInlayMat
  );
  doorInlay.position.set(innerX - side * 0.014, bodyHeight * 0.16, -doorLen * 0.5);
  pivot.add(doorInlay);

  const doorLed = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.014, 0.01, doorLen * 0.76, 0.004, 2)),
    mats.ambientLedMat
  );
  doorLed.position.set(innerX - side * 0.018, bodyHeight * 0.135, -doorLen * 0.5);
  pivot.add(doorLed);

  // Padded Armrest Pull Handle
  const doorArmrest = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.068, 0.055, doorLen * 0.50, 0.022, 2)),
    mats.primaryLeatherMat
  );
  doorArmrest.position.set(innerX - side * 0.022, -0.02, -doorLen * 0.48);
  pivot.add(doorArmrest);

  // Chrome Interior Door Latch Handle
  const innerHandle = new THREE.Mesh(
    trackGeo(createRoundedBlockGeo(0.02, 0.026, 0.11, 0.008, 2)),
    chromeMat
  );
  innerHandle.position.set(innerX - side * 0.018, bodyHeight * 0.16, -doorLen * 0.72);
  pivot.add(innerHandle);

  // Metallic Premium Speaker Grille near front-bottom corner
  const spkRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.016, 18)),
    chromeMat
  );
  spkRing.rotation.z = Math.PI / 2;
  spkRing.position.set(innerX - side * 0.014, -bodyHeight * 0.16, -doorLen * 0.24);
  pivot.add(spkRing);

  const spkCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.018, 16)),
    darkTrimMat
  );
  spkCone.rotation.z = Math.PI / 2;
  spkCone.position.set(innerX - side * 0.015, -bodyHeight * 0.16, -doorLen * 0.24);
  pivot.add(spkCone);
}

/**
 * Lightweight 7-mesh cabin silhouette used for background NPC traffic, parked cars, and police cruisers
 * so all cars show realistic seats, dash, and steering wheel through glass without geometry bloat.
 */
export function buildLightweightCarInterior(ctx: InteriorBuildContext): InteriorRigOutputs {
  const {
    bodyGroup,
    spec,
    config,
    hoodStartZ,
    cabinRearZ,
    cabinCenterZ,
    cabinLen,
    cabinWidth,
    driverX,
    darkTrimMat,
    chromeMat,
    trackGeo,
    trackMat,
  } = ctx;
  const d = spec.dimensions;
  const theme =
    INTERIOR_THEMES.find((t) => t.id === (config.interiorTheme ?? 'obsidian')) ?? INTERIOR_THEMES[0];

  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({ color: theme.primaryHex, roughness: 0.65, metalness: 0.05 })
  );
  const dashMat = trackMat(
    new THREE.MeshStandardMaterial({ color: theme.secondaryHex, roughness: 0.72, metalness: 0.05 })
  );
  const ambientLedMat = trackMat(new THREE.MeshBasicMaterial({ color: theme.ambientHex }));

  const mats: InteriorMaterialsBundle = {
    primaryLeatherMat: seatMat,
    quiltedLeatherMat: seatMat,
    secondaryLeatherMat: dashMat,
    trimInlayMat: chromeMat,
    ambientLedMat,
    stitchColorMat: seatMat,
  };

  // Dash + Center Console
  const dash = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabinWidth * 0.90, d.bodyHeight * 0.42, 0.42)),
    dashMat
  );
  dash.position.set(0, d.bodyHeight * 0.68, hoodStartZ - 0.22);
  bodyGroup.add(dash);

  const consoleMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.22, cabinLen * 0.68)),
    dashMat
  );
  consoleMesh.position.set(0, 0.22, cabinCenterZ - 0.06);
  bodyGroup.add(consoleMesh);

  // Two Front Bucket Seats + Rear Bench Silhouette
  const baseGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.12, 0.46));
  const backGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.56, 0.12));
  const frontSeatZ = cabinCenterZ - cabinLen * 0.06;
  for (const sx of [driverX, -driverX]) {
    const sBase = new THREE.Mesh(baseGeo, seatMat);
    sBase.position.set(sx, 0.21, frontSeatZ + 0.08);
    const sBack = new THREE.Mesh(backGeo, seatMat);
    sBack.position.set(sx, 0.50, frontSeatZ - 0.16);
    sBack.rotation.x = -0.18;
    bodyGroup.add(sBase, sBack);
  }

  if (cabinLen > 1.75) {
    const rearBench = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cabinWidth * 0.80, 0.48, 0.42)),
      seatMat
    );
    rearBench.position.set(0, 0.42, cabinRearZ + 0.36);
    bodyGroup.add(rearBench);
  }

  // Simple Steering Wheel
  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.position.set(driverX, d.bodyHeight * 0.82, hoodStartZ - 0.56);
  steeringWheelMesh.rotation.x = -0.34;
  const swRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.022, 8, 18)), darkTrimMat);
  steeringWheelMesh.add(swRing);
  bodyGroup.add(steeringWheelMesh);

  return {
    steeringWheelMesh,
    speedNeedlePivot: new THREE.Group(),
    rpmNeedlePivot: new THREE.Group(),
    hbLeverPivot: new THREE.Group(),
    materials: mats,
  };
}

