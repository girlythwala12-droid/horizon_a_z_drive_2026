import * as THREE from 'three';
import { findCarByKey, getDefaultCustomization } from '../data/carsAZ';
import { buildProceduralCar, updateCarLights, type CarRig } from './carBuilder';
import type { MinecraftPersonPreset } from './characterBuilder';
import type { ColliderBox } from './worldBuilder';

const POLICE_OFFICER_PRESET: MinecraftPersonPreset = {
  skin: '#e0a97d',
  hair: '#111827',
  shirt: '#1e3a8a',
  shirtAccent: '#fbbf24',
  pants: '#0f172a',
  shoes: '#09090b',
  eyes: '#1e293b',
  hasSunglasses: true,
  hasCap: true,
  capColor: '#1e3a8a',
};

interface PatrolRoutePoint {
  x: number;
  z: number;
}

interface PoliceUnit {
  id: string;
  rig: CarRig;
  redLightMesh: THREE.Mesh;
  blueLightMesh: THREE.Mesh;
  redMat: THREE.MeshBasicMaterial;
  blueMat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  patrolPoints: PatrolRoutePoint[];
  patrolIdx: number;
}

export interface PoliceStepResult {
  chasing: boolean;
  reason: string | null;
  startedEvent: string | null;
  endedEvent: 'escaped' | 'ticketed' | null;
  pushX: number;
  pushZ: number;
}

export interface PoliceManager {
  group: THREE.Group;
  units: PoliceUnit[];
  isChasing: () => boolean;
  triggerChase: (reason: string) => void;
  clearChase: () => void;
  update: (
    delta: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerSpeedKmh: number,
    isDriving: boolean,
    isCity: boolean,
    colliders: ColliderBox[],
    carHitReportReason: string | null
  ) => PoliceStepResult;
  dispose: () => void;
}

export function buildPoliceSystem(shadowTex: THREE.Texture): PoliceManager {
  const group = new THREE.Group();
  const units: PoliceUnit[] = [];
  const sharedGeos: THREE.BufferGeometry[] = [];
  const sharedMats: THREE.Material[] = [];

  const barFrameGeo = new THREE.BoxGeometry(1.18, 0.1, 0.24);
  const beaconGeo = new THREE.BoxGeometry(0.46, 0.12, 0.26);
  const whiteDoorGeo = new THREE.BoxGeometry(0.06, 0.34, 1.35);
  sharedGeos.push(barFrameGeo, beaconGeo, whiteDoorGeo);

  const barFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
  const whiteDoorMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.1 });
  sharedMats.push(barFrameMat, whiteDoorMat);

  const unitDefs: Array<{ id: string; carKey: string; pts: PatrolRoutePoint[] }> = [
    {
      id: 'cop_1',
      carKey: 'ford_mustang',
      pts: [
        { x: -144, z: -54 },
        { x: 144, z: -54 },
        { x: 144, z: -46 },
        { x: -144, z: -46 },
      ],
    },
    {
      id: 'cop_2',
      carKey: 'bmw_m4',
      pts: [
        { x: 144, z: 54 },
        { x: -144, z: 54 },
        { x: -144, z: 46 },
        { x: 144, z: 46 },
      ],
    },
    {
      id: 'cop_3',
      carKey: 'dodge_charger',
      pts: [
        { x: 4, z: -135 },
        { x: 4, z: 135 },
        { x: -4, z: 135 },
        { x: -4, z: -135 },
      ],
    },
    {
      id: 'cop_4',
      carKey: 'chevrolet_camaro',
      pts: [
        { x: 146, z: -130 },
        { x: 146, z: 135 },
        { x: 154, z: 135 },
        { x: 154, z: -130 },
      ],
    },
  ];

  for (const def of unitDefs) {
    const spec = findCarByKey(def.carKey);
    const cfg = getDefaultCustomization(spec);
    cfg.color = '#0f172a';
    cfg.finish = 'gloss';
    cfg.rimColor = '#cbd5e1';

    const rig = buildProceduralCar(spec, cfg, shadowTex, false, POLICE_OFFICER_PRESET, 'exterior');

    // Classic Black & White Police Door Markings + Roof LED Lightbar
    const barY = spec.dimensions.groundClearance + spec.dimensions.bodyHeight + spec.dimensions.cabinHeight + 0.08;
    const barFrame = new THREE.Mesh(barFrameGeo, barFrameMat);
    barFrame.position.set(0, barY, -0.05);
    rig.bodyGroup.add(barFrame);

    const redMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    const blueMat = new THREE.MeshBasicMaterial({ color: 0x1e3a8a });
    const redLightMesh = new THREE.Mesh(beaconGeo, redMat);
    redLightMesh.position.set(0.32, barY + 0.04, -0.05);
    const blueLightMesh = new THREE.Mesh(beaconGeo, blueMat);
    blueLightMesh.position.set(-0.32, barY + 0.04, -0.05);
    rig.bodyGroup.add(redLightMesh, blueLightMesh);

    const doorPanelY = spec.dimensions.groundClearance + spec.dimensions.bodyHeight * 0.56;
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(whiteDoorGeo, whiteDoorMat);
      panel.position.set(side * (spec.dimensions.width * 0.5 + 0.01), doorPanelY, -0.05);
      rig.bodyGroup.add(panel);
    }

    const start = def.pts[0];
    const next = def.pts[1];
    const rotY = Math.atan2(next.x - start.x, next.z - start.z);
    rig.root.position.set(start.x, 0, start.z);
    rig.root.rotation.y = rotY;
    group.add(rig.root);

    units.push({
      id: def.id,
      rig,
      redLightMesh,
      blueLightMesh,
      redMat,
      blueMat,
      x: start.x,
      z: start.z,
      rotY,
      speed: 13.5,
      patrolPoints: def.pts,
      patrolIdx: 1,
    });
  }

  let chasing = false;
  let chaseReason: string | null = null;
  let escapedTimer = 0;
  let bustedTimer = 0;
  let alertCooldown = 0;

  const triggerChaseInternal = (reason: string): string | null => {
    if (!chasing) {
      chasing = true;
      chaseReason = reason;
      escapedTimer = 0;
      bustedTimer = 0;
      return reason;
    }
    chaseReason = reason;
    escapedTimer = 0;
    return null;
  };

  return {
    group,
    units,
    isChasing: () => chasing,
    triggerChase: (reason: string) => {
      triggerChaseInternal(reason);
    },
    clearChase: () => {
      chasing = false;
      chaseReason = null;
      escapedTimer = 0;
      bustedTimer = 0;
    },
    update: (
      delta,
      elapsed,
      playerX,
      playerZ,
      playerSpeedKmh,
      isDriving,
      isCity,
      colliders,
      carHitReportReason
    ) => {
      group.visible = isCity;
      if (!isCity) {
        return {
          chasing: false,
          reason: null,
          startedEvent: null,
          endedEvent: null,
          pushX: 0,
          pushZ: 0,
        };
      }

      if (alertCooldown > 0) alertCooldown -= delta;
      let startedEvent: string | null = null;
      let endedEvent: 'escaped' | 'ticketed' | null = null;
      let pushX = 0;
      let pushZ = 0;

      // 1. Collision / Damage to Another Person's Car -> Driver Calls Police!
      if (carHitReportReason && alertCooldown <= 0) {
        alertCooldown = 1.2;
        startedEvent = triggerChaseInternal(carHitReportReason);
      }

      // 2. Speeding Past Any Police Cruiser (>= 95 km/h within 36m) -> Police Chase!
      if (!chasing && isDriving && playerSpeedKmh >= 95 && alertCooldown <= 0) {
        for (const u of units) {
          const dist = Math.hypot(playerX - u.x, playerZ - u.z);
          if (dist < 36) {
            startedEvent = triggerChaseInternal(`Speeding (${playerSpeedKmh} km/h) past Police Patrol!`);
            break;
          }
        }
      }

      // Determine the 2 closest police units if chasing
      let closest1Idx = 0;
      let closest2Idx = 1;
      let d1 = Infinity;
      let d2 = Infinity;
      for (let i = 0; i < units.length; i++) {
        const d = Math.hypot(playerX - units[i].x, playerZ - units[i].z);
        if (d < d1) {
          d2 = d1;
          closest2Idx = closest1Idx;
          d1 = d;
          closest1Idx = i;
        } else if (d < d2) {
          d2 = d;
          closest2Idx = i;
        }
      }

      const strobeA = Math.floor(elapsed * 9) % 2 === 0;
      const blinkTurn = Math.floor(elapsed / 0.42) % 2 === 0;

      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const isUnitChasing = chasing && (i === closest1Idx || i === closest2Idx);

        // Lightbar strobing when chasing (dim standby on patrol)
        if (isUnitChasing) {
          u.redMat.color.setHex(strobeA ? 0xff1e42 : 0x450a0a);
          u.blueMat.color.setHex(strobeA ? 0x172554 : 0x0ea5e9);
        } else {
          u.redMat.color.setHex(0x7f1d1d);
          u.blueMat.color.setHex(0x1e3a8a);
        }

        let targetX = u.patrolPoints[u.patrolIdx].x;
        let targetZ = u.patrolPoints[u.patrolIdx].z;
        let desiredSpeed = 13.5;

        if (isUnitChasing) {
          targetX = playerX;
          targetZ = playerZ;
          const distToPlayer = Math.hypot(playerX - u.x, playerZ - u.z);
          desiredSpeed = distToPlayer > 14 ? Math.min(43, 24 + distToPlayer * 0.28) : 18;
        } else {
          const distWp = Math.hypot(targetX - u.x, targetZ - u.z);
          if (distWp < 4.5) {
            u.patrolIdx = (u.patrolIdx + 1) % u.patrolPoints.length;
            targetX = u.patrolPoints[u.patrolIdx].x;
            targetZ = u.patrolPoints[u.patrolIdx].z;
          }
        }

        let desiredYaw = Math.atan2(targetX - u.x, targetZ - u.z);

        // Simple building avoidance feeler during active chase
        if (isUnitChasing) {
          const feelX = u.x + Math.sin(u.rotY) * 5.2;
          const feelZ = u.z + Math.cos(u.rotY) * 5.2;
          for (const box of colliders) {
            if (
              feelX >= box.minX - 1.2 &&
              feelX <= box.maxX + 1.2 &&
              feelZ >= box.minZ - 1.2 &&
              feelZ <= box.maxZ + 1.2
            ) {
              desiredYaw += 0.85;
              desiredSpeed = Math.min(desiredSpeed, 19);
              break;
            }
          }
        }

        let yawDiff = desiredYaw - u.rotY;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const turnAgility = isUnitChasing ? 4.4 : 2.8;
        u.rotY += yawDiff * Math.min(1, delta * turnAgility);

        u.speed += (desiredSpeed - u.speed) * Math.min(1, delta * 3.5);
        u.x += Math.sin(u.rotY) * u.speed * delta;
        u.z += Math.cos(u.rotY) * u.speed * delta;

        // World bounds & collider sliding
        u.x = Math.max(-208, Math.min(208, u.x));
        u.z = Math.max(-198, Math.min(168, u.z));

        const r = 1.65;
        for (const box of colliders) {
          const cx = Math.max(box.minX, Math.min(u.x, box.maxX));
          const cz = Math.max(box.minZ, Math.min(u.z, box.maxZ));
          const dx = u.x - cx;
          const dz = u.z - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq < r * r) {
            const dist = Math.sqrt(dSq) || 0.001;
            const overlap = r - dist;
            u.x += (dx / dist) * overlap;
            u.z += (dz / dist) * overlap;
            u.speed *= 0.6;
          }
        }

        // Physical contact with player car
        const dxP = playerX - u.x;
        const dzP = playerZ - u.z;
        const distP = Math.hypot(dxP, dzP);
        if (distP < 2.95) {
          const nx = dxP / (distP || 0.001);
          const nz = dzP / (distP || 0.001);
          const sep = 2.95 - distP;
          u.x -= nx * sep * 0.5;
          u.z -= nz * sep * 0.5;
          pushX += nx * sep * 0.6;
          pushZ += nz * sep * 0.6;
          u.speed *= 0.45;
          if (!chasing && alertCooldown <= 0) {
            alertCooldown = 1.2;
            startedEvent = triggerChaseInternal('Hit a Police Cruiser!');
          }
        }

        u.rig.root.position.set(u.x, 0, u.z);
        u.rig.root.rotation.y = u.rotY;
        for (const w of u.rig.wheels) {
          w.rotation.x += (u.speed / u.rig.wheelRadius) * delta;
        }
        updateCarLights(
          u.rig,
          { headlights: isUnitChasing ? 'high' : 'low', indicators: isUnitChasing ? 'hazard' : 'off' },
          blinkTurn,
          u.speed < 2,
          false,
          delta
        );
      }

      // 3. Check Escape or Pulled-Over Resolution
      if (chasing) {
        const nearestDist = Math.min(d1, d2);
        if (nearestDist > 125) {
          escapedTimer += delta;
          bustedTimer = 0;
          if (escapedTimer >= 5.0) {
            chasing = false;
            chaseReason = null;
            escapedTimer = 0;
            endedEvent = 'escaped';
          }
        } else {
          escapedTimer = 0;
          if (nearestDist < 7.5 && playerSpeedKmh < 3) {
            bustedTimer += delta;
            if (bustedTimer >= 2.4) {
              chasing = false;
              chaseReason = null;
              bustedTimer = 0;
              endedEvent = 'ticketed';
            }
          } else {
            bustedTimer = 0;
          }
        }
      }

      return {
        chasing,
        reason: chaseReason,
        startedEvent,
        endedEvent,
        pushX,
        pushZ,
      };
    },
    dispose: () => {
      units.forEach((u) => {
        u.rig.dispose();
        u.redMat.dispose();
        u.blueMat.dispose();
      });
      sharedGeos.forEach((g) => g.dispose());
      sharedMats.forEach((m) => m.dispose());
    },
  };
}
