import type { ControlInputs } from './drivingPhysics';
import type { ColliderBox } from '../three/worldBuilder';
import type { IndicatorMode, WorldPlace } from '../types/game';

const GRID_XS = [-150, 0, 150] as const;
const GRID_ZS = [-140, -50, 50, 145] as const;

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function nearestIndex(val: number, arr: readonly number[]): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(val - arr[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface SelfDriveResult {
  inputs: ControlInputs;
  autoIndicator: IndicatorMode;
  arrivedAtWaypoint: boolean;
}

export class SelfDriveNavigator {
  private cruiseIx = 1; // x = 0 (Grand Central Way)
  private cruiseIz = 1; // z = -50 (Horizon Blvd)
  private prevIx = 1;
  private prevIz = 2; // came from z = 50
  private stuckTimer = 0;
  private reverseTimer = 0;

  public reset(x: number, z: number) {
    this.cruiseIx = nearestIndex(x, GRID_XS);
    this.cruiseIz = nearestIndex(z, GRID_ZS);
    this.prevIx = this.cruiseIx;
    this.prevIz = Math.min(GRID_ZS.length - 1, this.cruiseIz + 1);
    this.stuckTimer = 0;
    this.reverseTimer = 0;
  }

  private pickNextCruiseNode() {
    const neighbors: Array<{ ix: number; iz: number; weight: number }> = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const dirX = Math.sign(this.cruiseIx - this.prevIx);
    const dirZ = Math.sign(this.cruiseIz - this.prevIz);

    for (const [dx, dz] of dirs) {
      const nx = this.cruiseIx + dx;
      const nz = this.cruiseIz + dz;
      if (nx < 0 || nx >= GRID_XS.length || nz < 0 || nz >= GRID_ZS.length) continue;
      // Avoid immediate U-turn unless dead end
      const isUTurn = nx === this.prevIx && nz === this.prevIz;
      const isStraight = dx === dirX && dz === dirZ;
      neighbors.push({
        ix: nx,
        iz: nz,
        weight: isUTurn ? 0.05 : isStraight ? 1.8 : 1.0,
      });
    }

    if (neighbors.length === 0) return;
    let total = 0;
    for (const n of neighbors) total += n.weight;
    let r = Math.random() * total;
    let chosen = neighbors[0];
    for (const n of neighbors) {
      r -= n.weight;
      if (r <= 0) {
        chosen = n;
        break;
      }
    }
    this.prevIx = this.cruiseIx;
    this.prevIz = this.cruiseIz;
    this.cruiseIx = chosen.ix;
    this.cruiseIz = chosen.iz;
  }

  public compute(
    dt: number,
    x: number,
    z: number,
    rotY: number,
    speedMs: number,
    waypoint: WorldPlace | null,
    colliders: ColliderBox[]
  ): SelfDriveResult {
    const delta = Math.min(dt, 0.05);

    // 1. Determine target coordinate (GPS Waypoint or City Street Cruise Node)
    let targetX: number = GRID_XS[this.cruiseIx];
    let targetZ: number = GRID_ZS[this.cruiseIz];
    let isApproachingFinalStop = false;

    if (waypoint) {
      const distWp = Math.hypot(waypoint.padX - x, waypoint.padZ - z);
      if (distWp < 32) {
        targetX = waypoint.padX;
        targetZ = waypoint.padZ;
        isApproachingFinalStop = true;
        if (distWp < 4.5) {
          return {
            inputs: {
              throttle: 0,
              brake: 1,
              clutch: 0,
              steer: 0,
              handbrake: Math.abs(speedMs) < 1.2,
            },
            autoIndicator: 'off',
            arrivedAtWaypoint: true,
          };
        }
      } else {
        // Navigate via nearest street grid toward waypoint
        const carIx = nearestIndex(x, GRID_XS);
        const carIz = nearestIndex(z, GRID_ZS);
        const wpIx = nearestIndex(waypoint.padX, GRID_XS);
        const wpIz = nearestIndex(waypoint.padZ, GRID_ZS);

        const distToCurGrid = Math.hypot(GRID_XS[carIx] - x, GRID_ZS[carIz] - z);
        let nextIx = carIx;
        let nextIz = carIz;

        if (distToCurGrid < 16) {
          if (carIx !== wpIx) nextIx += Math.sign(wpIx - carIx);
          else if (carIz !== wpIz) nextIz += Math.sign(wpIz - carIz);
        }
        targetX = GRID_XS[nextIx];
        targetZ = GRID_ZS[nextIz];
      }
    } else {
      const distNode = Math.hypot(targetX - x, targetZ - z);
      if (distNode < 14) {
        this.pickNextCruiseNode();
        targetX = GRID_XS[this.cruiseIx];
        targetZ = GRID_ZS[this.cruiseIz];
      }
    }

    // Apply right-hand lane offset when cruising along avenues
    const dxRaw = targetX - x;
    const dzRaw = targetZ - z;
    const distToTarget = Math.hypot(dxRaw, dzRaw) || 1;
    if (!isApproachingFinalStop && distToTarget > 10) {
      const dirX = dxRaw / distToTarget;
      const dirZ = dzRaw / distToTarget;
      // Right-hand side perpendicular vector in (X, Z) when forward is (dirX, dirZ)
      const rightX = -dirZ;
      const rightZ = dirX;
      targetX += rightX * 3.4;
      targetZ += rightZ * 3.4;
    }

    // 2. Check stuck / reverse recovery
    if (this.reverseTimer > 0) {
      this.reverseTimer -= delta;
      return {
        inputs: {
          throttle: 0,
          brake: 0.7,
          clutch: 0,
          steer: -0.75,
          handbrake: false,
        },
        autoIndicator: 'hazard',
        arrivedAtWaypoint: false,
      };
    }

    if (Math.abs(speedMs) < 0.7) {
      this.stuckTimer += delta;
      if (this.stuckTimer > 1.8) {
        this.stuckTimer = 0;
        this.reverseTimer = 1.1;
      }
    } else {
      this.stuckTimer = 0;
    }

    // 3. Heading & obstacle feeler steering
    const desiredRotY = Math.atan2(targetX - x, targetZ - z);
    const angleErr = normalizeAngle(desiredRotY - rotY);

    let obstacleBias = 0;
    let obstacleSlow = false;
    const sinY = Math.sin(rotY);
    const cosY = Math.cos(rotY);
    const rightX = -cosY;
    const rightZ = sinY;

    for (const lookDist of [6.5, 12.5]) {
      const probeX = x + sinY * lookDist;
      const probeZ = z + cosY * lookDist;
      for (const box of colliders) {
        const pad = 2.4;
        if (
          probeX >= box.minX - pad &&
          probeX <= box.maxX + pad &&
          probeZ >= box.minZ - pad &&
          probeZ <= box.maxZ + pad
        ) {
          obstacleSlow = true;
          const cx = (box.minX + box.maxX) * 0.5;
          const cz = (box.minZ + box.maxZ) * 0.5;
          const relRight = (cx - x) * rightX + (cz - z) * rightZ;
          // If obstacle is on the right, steer left (+); if on the left, steer right (-)
          obstacleBias += relRight >= 0 ? 0.85 : -0.85;
          break;
        }
      }
    }

    const steer = Math.max(-1, Math.min(1, angleErr * 1.45 + obstacleBias));

    // 4. Adaptive speed controller (56 km/h cruise, slows down into corners & stops smoothly at waypoint)
    const turnIntensity = Math.min(1, Math.abs(angleErr) / 0.85);
    let desiredSpeedMs = 15.5 * (1 - turnIntensity * 0.52);
    if (obstacleSlow) desiredSpeedMs = Math.min(desiredSpeedMs, 7.5);
    if (isApproachingFinalStop) {
      desiredSpeedMs = Math.min(desiredSpeedMs, Math.max(3.5, distToTarget * 0.5));
    }

    let throttle = 0;
    let brake = 0;
    if (speedMs < desiredSpeedMs - 0.6) {
      throttle = Math.min(0.75, 0.25 + (desiredSpeedMs - speedMs) * 0.12);
    } else if (speedMs > desiredSpeedMs + 1.5) {
      brake = Math.min(0.65, (speedMs - desiredSpeedMs) * 0.12);
    }

    const autoIndicator: IndicatorMode =
      angleErr > 0.36 ? 'left' : angleErr < -0.36 ? 'right' : 'off';

    return {
      inputs: {
        throttle,
        brake,
        clutch: 0,
        steer,
        handbrake: false,
      },
      autoIndicator,
      arrivedAtWaypoint: false,
    };
  }
}
