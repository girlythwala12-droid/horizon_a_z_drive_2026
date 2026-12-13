import * as THREE from 'three';
import { WORLD_PLACES } from '../data/worldMap';
import type { WorldPlace } from '../types/game';
import {
  animateMinecraftPerson,
  buildMinecraftPerson,
  NPC_SKIN_PRESETS,
  type MinecraftPersonRig,
} from './characterBuilder';

interface CityNpc {
  rig: MinecraftPersonRig;
  waypoints: Array<{ x: number; z: number }>;
  wpIndex: number;
  waitTimer: number;
  speed: number;
  idleYaw: number;
  phase: number;
}

export interface CityNpcManager {
  group: THREE.Group;
  count: number;
  update: (elapsed: number, delta: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

function placeLocalToWorld(place: WorldPlace, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(place.rotY);
  const s = Math.sin(place.rotY);
  return {
    x: place.x + lx * c + lz * s,
    z: place.z - lx * s + lz * c,
  };
}

export function buildCityNpcs(): CityNpcManager {
  const group = new THREE.Group();
  const npcs: CityNpc[] = [];
  let presetCursor = 0;

  const spawnNpc = (
    waypoints: Array<{ x: number; z: number }>,
    speed: number,
    idleYaw = 0,
    scale = 1
  ) => {
    const preset = NPC_SKIN_PRESETS[presetCursor % NPC_SKIN_PRESETS.length];
    presetCursor++;
    const rig = buildMinecraftPerson(preset, scale, false);
    const start = waypoints[0];
    rig.root.position.set(start.x, 0, start.z);
    rig.root.rotation.y = idleYaw;
    group.add(rig.root);

    npcs.push({
      rig,
      waypoints,
      wpIndex: waypoints.length > 1 ? 1 : 0,
      waitTimer: (presetCursor % 4) * 0.65,
      speed,
      idleYaw,
      phase: presetCursor * 0.9,
    });
  };

  // 1. Residents inside EVERY House + Staff/Shoppers inside EVERY Business + Mechanics in Garages
  for (const place of WORLD_PLACES) {
    const hw = place.width * 0.5;
    const hd = place.depth * 0.5;

    if (place.type === 'house') {
      // Resident 1: strolling between living area & doorway foyer
      spawnNpc(
        [
          placeLocalToWorld(place, -hw * 0.25, hd * 0.25),
          placeLocalToWorld(place, hw * 0.1, hd * 0.15),
          placeLocalToWorld(place, -hw * 0.1, -hd * 0.12),
        ],
        1.35,
        place.rotY
      );
      // Resident 2: kitchen / dining room
      spawnNpc(
        [
          placeLocalToWorld(place, hw * 0.28, -hd * 0.12),
          placeLocalToWorld(place, hw * 0.18, hd * 0.28),
        ],
        1.2,
        place.rotY + Math.PI
      );
      // Resident 3 (for larger villas/mansions): front lounge or yard stroll
      if (place.width >= 18) {
        spawnNpc(
          [
            placeLocalToWorld(place, -hw * 0.35, -hd * 0.25),
            placeLocalToWorld(place, hw * 0.35, -hd * 0.25),
          ],
          1.4,
          place.rotY
        );
      }
    } else if (place.type === 'business') {
      // Staff behind counter facing front entrance
      spawnNpc(
        [
          placeLocalToWorld(place, -hw * 0.22, -hd * 0.34),
          placeLocalToWorld(place, 0, -hd * 0.34),
        ],
        0.9,
        place.rotY
      );
      // Customer 1 browsing inside
      spawnNpc(
        [
          placeLocalToWorld(place, -hw * 0.24, hd * 0.18),
          placeLocalToWorld(place, hw * 0.22, hd * 0.18),
          placeLocalToWorld(place, hw * 0.24, -hd * 0.08),
        ],
        1.5,
        place.rotY + 1.2
      );
      // Customer 2 near front aisle / seating
      spawnNpc(
        [
          placeLocalToWorld(place, hw * 0.26, hd * 0.26),
          placeLocalToWorld(place, -hw * 0.1, hd * 0.3),
        ],
        1.35,
        place.rotY - 0.8
      );
    } else if (place.type === 'garage') {
      spawnNpc(
        [
          placeLocalToWorld(place, -hw * 0.26, -hd * 0.1),
          placeLocalToWorld(place, -hw * 0.12, hd * 0.2),
        ],
        1.3,
        place.rotY
      );
      spawnNpc(
        [
          placeLocalToWorld(place, hw * 0.25, hd * 0.15),
          placeLocalToWorld(place, hw * 0.12, -hd * 0.15),
        ],
        1.4,
        place.rotY + Math.PI
      );
    }
  }

  // 2. Outdoor Pedestrians across Sidewalks, Parks, Pier, Mall & Plazas
  const outdoorRoutes: Array<{ pts: Array<[number, number]>; speed: number }> = [
    // Grand Central Way sidewalks
    { pts: [[11.4, -36], [11.4, 34]], speed: 1.8 },
    { pts: [[-11.4, 34], [-11.4, -36]], speed: 1.75 },
    { pts: [[11.4, -124], [11.4, -64]], speed: 1.9 },
    { pts: [[-11.4, -66], [-11.4, -124]], speed: 1.7 },
    { pts: [[11.4, 66], [11.4, 130]], speed: 1.85 },
    { pts: [[-11.4, 128], [-11.4, 66]], speed: 1.8 },
    // Horizon Blvd sidewalks
    { pts: [[-132, -61.2], [-18, -61.2]], speed: 1.85 },
    { pts: [[18, -38.8], [132, -38.8]], speed: 1.9 },
    // Metro Parkway sidewalks
    { pts: [[-132, 38.8], [-22, 38.8]], speed: 1.7 },
    { pts: [[20, 61.2], [130, 61.2]], speed: 1.8 },
    // Central Botanical Park fountain stroll
    { pts: [[-130, -28], [-114, -28], [-114, -15], [-130, -15]], speed: 1.55 },
    { pts: [[-116, -18], [-128, -26]], speed: 1.45 },
    // SunCoast Yacht Pier & Boardwalk
    { pts: [[-122, 162], [-110, 162], [-110, 178], [-122, 178]], speed: 1.5 },
    { pts: [[-58, 134], [-30, 134]], speed: 1.6 },
    // Horizon Grand Mall Promenade
    { pts: [[166, 22], [166, 42]], speed: 1.7 },
    { pts: [[168, 40], [168, 24]], speed: 1.65 },
    // Dealership & Customs plaza
    { pts: [[22, -11], [46, -11]], speed: 1.65 },
    { pts: [[-38, -11], [-18, -11]], speed: 1.6 },
    // Parking lots pedestrians
    { pts: [[20, 24], [46, 24]], speed: 1.55 },
    { pts: [[-86, 24], [-62, 24]], speed: 1.55 },
  ];

  for (const r of outdoorRoutes) {
    spawnNpc(
      r.pts.map(([x, z]) => ({ x, z })),
      r.speed,
      0
    );
  }

  return {
    group,
    count: npcs.length,
    update: (elapsed: number, delta: number, playerX: number, playerZ: number) => {
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        const curPos = npc.rig.root.position;
        const distSq =
          (curPos.x - playerX) * (curPos.x - playerX) +
          (curPos.z - playerZ) * (curPos.z - playerZ);
        const isNear = distSq < 7225; // 85m visibility & animation radius
        npc.rig.root.visible = isNear;

        // Move smoothly along waypoints
        if (npc.waypoints.length > 1) {
          if (npc.waitTimer > 0) {
            npc.waitTimer -= delta;
            if (isNear) {
              animateMinecraftPerson(npc.rig, 0, elapsed + npc.phase, false, 0, delta);
            }
            continue;
          }

          const target = npc.waypoints[npc.wpIndex];
          const dx = target.x - curPos.x;
          const dz = target.z - curPos.z;
          const dist = Math.hypot(dx, dz);

          if (dist < 0.25) {
            npc.wpIndex = (npc.wpIndex + 1) % npc.waypoints.length;
            npc.waitTimer = 0.8 + ((i * 17) % 15) * 0.12;
            if (isNear) {
              animateMinecraftPerson(npc.rig, 0, elapsed + npc.phase, false, 0, delta);
            }
          } else {
            const stepDist = Math.min(dist, npc.speed * delta);
            curPos.x += (dx / dist) * stepDist;
            curPos.z += (dz / dist) * stepDist;
            if (isNear) {
              const targetYaw = Math.atan2(dx, dz);
              let diff = targetYaw - npc.rig.root.rotation.y;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              npc.rig.root.rotation.y += diff * Math.min(1, delta * 10);

              animateMinecraftPerson(npc.rig, npc.speed, elapsed + npc.phase, false, 0, delta);
            }
          }
        } else if (isNear) {
          animateMinecraftPerson(npc.rig, 0, elapsed + npc.phase, false, 0, delta);
        }
      }
    },
    dispose: () => {
      npcs.forEach((n) => n.rig.dispose());
    },
  };
}
