import { ENGINE_OPTIONS, TIRE_OPTIONS, TURBO_OPTIONS } from '../data/carsAZ';
import { PARKING_BAYS, WORLD_PLACES } from '../data/worldMap';
import type { ColliderBox } from '../three/worldBuilder';
import type {
  CarSpec,
  CustomizationConfig,
  GameSettings,
  TelemetryState,
} from '../types/game';

export interface ControlInputs {
  throttle: number; // 0..1
  brake: number; // 0..1
  clutch: number; // 0..1
  steer: number; // -1..1 (positive = left, negative = right)
  handbrake: boolean;
}

export class DrivingPhysics {
  public x = 0;
  public z = 12;
  public rotY = 0; // 0 = facing +Z
  public speed = 0; // m/s signed (positive = forward)
  public lateralVel = 0;
  public rpm = 950;
  public turboBoost = 0;
  public autoGearMode: 'P' | 'R' | 'N' | 'D' = 'D';
  public manualGear = 1; // -1 = R, 0 = N, 1..6
  public wheelSpin = 0;
  public smoothSteer = 0;
  public pitchTilt = 0;
  public rollTilt = 0;
  private smoothThrottle = 0;

  private gearRatios = [0, 3.2, 2.2, 1.65, 1.28, 1.0, 0.82];

  public teleport(x: number, z: number, rotY = 0) {
    this.x = x;
    this.z = z;
    this.rotY = rotY;
    this.speed = 0;
    this.lateralVel = 0;
    this.rpm = 950;
  }

  public shiftManual(dir: 1 | -1): boolean {
    const next = Math.max(-1, Math.min(6, this.manualGear + dir));
    if (next !== this.manualGear) {
      this.manualGear = next;
      return true;
    }
    return false;
  }

  public step(
    dt: number,
    inputs: ControlInputs,
    car: CarSpec,
    config: CustomizationConfig,
    settings: GameSettings,
    colliders: ColliderBox[]
  ): TelemetryState {
    const delta = Math.min(dt, 0.05);

    const engineBonus = ENGINE_OPTIONS.find((e) => e.id === config.engineType);
    const turboBonus = TURBO_OPTIONS.find((t) => t.id === config.turboStyle);
    const tireBonus = TIRE_OPTIONS.find((t) => t.id === config.tireStyle);

    const topKmh = Math.max(205, car.topSpeedKmh) + (engineBonus?.speedBonus ?? 0) + (turboBonus?.boostBonus ?? 0) * 0.6;
    const maxSpeedMs = topKmh / 3.6;
    // Progressive throttle ramp so holding gas builds speed smoothly & steadily up to 200+ km/h
    const throttleRate = inputs.throttle > this.smoothThrottle ? 2.8 : 6.5;
    this.smoothThrottle += (inputs.throttle - this.smoothThrottle) * Math.min(1, delta * throttleRate);

    const speedRatioNow = Math.abs(this.speed) / Math.max(1, maxSpeedMs);
    const baseAccel =
      5.4 +
      (car.accel / 100) * 5.6 +
      (engineBonus?.accelBonus ?? 0) * 0.14 +
      (turboBonus?.boostBonus ?? 0) * 0.1;
    // Slightly higher low-end pull, tapering smoothly as velocity climbs toward top speed
    const accelPower = baseAccel * (1.05 - speedRatioNow * 0.42);
    const gripFactor = 0.72 + ((car.handling + (tireBonus?.gripBonus ?? 0)) / 100) * 0.55;

    // Smooth steering response
    const speedSteerScale = Math.max(0.38, 1 - Math.abs(this.speed) / (maxSpeedMs * 1.35));
    const targetSteer = inputs.steer * 0.56 * speedSteerScale;
    this.smoothSteer += (targetSteer - this.smoothSteer) * Math.min(1, delta * 10);

    // Determine effective gear & drive force
    let driveForce = 0;
    let gearLabel = 'D';
    let gearIndex = 1;
    const clutchDisengaged = settings.transmission === 'manual' && inputs.clutch > 0.65;

    if (settings.transmission === 'automatic') {
      gearLabel = this.autoGearMode;
      if (this.autoGearMode === 'P') {
        driveForce = 0;
        this.speed *= Math.max(0, 1 - delta * 8);
      } else if (this.autoGearMode === 'N') {
        driveForce = 0;
      } else if (this.autoGearMode === 'R') {
        if (this.smoothThrottle > 0.01) {
          driveForce = -this.smoothThrottle * accelPower * 0.58;
        }
        if (inputs.brake > 0) {
          const brakeDecel = inputs.brake * 28 * delta;
          if (Math.abs(this.speed) <= brakeDecel) this.speed = 0;
          else this.speed -= Math.sign(this.speed) * brakeDecel;
          driveForce = 0;
        }
      } else {
        // Automatic 'D': Gas accelerates forward; Brake slows down smoothly and stops at 0 km/h
        if (this.smoothThrottle > 0.01 && !clutchDisengaged) {
          driveForce = this.smoothThrottle * accelPower;
        }
        if (inputs.brake > 0) {
          driveForce = 0;
          if (this.speed > 0) {
            this.speed = Math.max(0, this.speed - inputs.brake * 28 * delta);
          } else if (this.speed < 0) {
            this.speed = Math.min(0, this.speed + inputs.brake * 28 * delta);
          }
        }
      }
      if (this.autoGearMode === 'D' && this.speed > 0.5) {
        const autoIdx = Math.min(6, Math.max(1, Math.ceil((this.speed / maxSpeedMs) * 6)));
        gearLabel = `D${autoIdx}`;
        gearIndex = autoIdx;
      }
    } else {
      // Manual transmission (-1 = R, 0 = N, 1..6)
      gearIndex = this.manualGear;
      gearLabel = this.manualGear === -1 ? 'R' : this.manualGear === 0 ? 'N' : String(this.manualGear);

      if (inputs.brake > 0) {
        const brakeDecel = inputs.brake * 34 * delta;
        if (Math.abs(this.speed) <= brakeDecel) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * brakeDecel;
      }

      if (!clutchDisengaged && this.manualGear !== 0 && inputs.throttle > 0) {
        if (this.manualGear === -1) {
          driveForce = -inputs.throttle * accelPower * 0.68;
        } else {
          const ratio = this.gearRatios[this.manualGear] || 1;
          const gearCap = maxSpeedMs * (this.manualGear / 6) * 1.08;
          // Clutch slip assist at low speed while still rewarding smooth clutch launches
          const clutchScale = 1 - inputs.clutch * 0.7;
          if (this.speed < gearCap) {
            driveForce = inputs.throttle * accelPower * (0.58 + ratio * 0.24) * clutchScale;
          }
        }
      }
    }

    // Handbrake: initiates smooth rear-wheel drift when moving & steering, or firm parking/emergency brake when straight/slow
    const isHandbrakeDrift =
      inputs.handbrake &&
      Math.abs(this.speed) > 4.0 &&
      (Math.abs(inputs.steer) > 0.08 || Math.abs(this.lateralVel) > 1.8);

    if (inputs.handbrake) {
      if (isHandbrakeDrift) {
        driveForce *= 0.85;
        const driftScrub = (inputs.throttle > 0.25 ? 2.4 : 6.2) * delta;
        if (Math.abs(this.speed) <= driftScrub) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * driftScrub;
      } else {
        driveForce *= 0.18;
        const hbDecel = 28 * delta;
        if (Math.abs(this.speed) <= hbDecel) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * hbDecel;
      }
    }

    // Integrate longitudinal speed + natural engine-braking coast when gas is released
    this.speed += driveForce * delta;
    if (inputs.throttle < 0.05 && inputs.brake < 0.05 && !inputs.handbrake && Math.abs(this.speed) > 0.02) {
      const coastDecel = (2.15 + Math.abs(this.speed) * 0.045) * delta;
      if (Math.abs(this.speed) <= coastDecel) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * coastDecel;
    } else {
      const drag = 0.14 + Math.abs(this.speed) * 0.0025;
      this.speed *= Math.max(0, 1 - drag * delta);
    }
    this.speed = Math.max(-maxSpeedMs * 0.35, Math.min(maxSpeedMs, this.speed));

    // Steering kinematics & drift slip (handbrake swings rear out for controlled high-angle slides)
    const speedFactor = Math.abs(this.speed) > 0.25 ? Math.sign(this.speed) : 0;
    const baseTurnRate = this.smoothSteer * 2.85 * Math.min(1, Math.abs(this.speed) / 8) * speedFactor;
    const turnRate = isHandbrakeDrift ? baseTurnRate * 1.55 : baseTurnRate;
    this.rotY += turnRate * delta;

    // Lateral drift velocity (sustain slide during handbrake or throttle power-slide)
    const isPowerSlide = !inputs.handbrake && inputs.throttle > 0.25 && Math.abs(this.lateralVel) > 2.2;
    const driftGrip = isHandbrakeDrift
      ? 1.35
      : inputs.handbrake
        ? 2.2
        : isPowerSlide
          ? 3.8 * gripFactor
          : 8.5 * gripFactor;
    const slipGain = isHandbrakeDrift ? 0.42 : isPowerSlide ? 0.18 : 0.08;
    this.lateralVel += turnRate * this.speed * slipGain;
    this.lateralVel *= Math.max(0, 1 - driftGrip * delta);

    const carRadius = Math.max(car.dimensions.width, car.dimensions.length) * 0.34;
    const sinY = Math.sin(this.rotY);
    const cosY = Math.cos(this.rotY);
    const subSteps = Math.abs(this.speed) * delta > carRadius * 0.55 ? 2 : 1;
    const subDelta = delta / subSteps;

    let nextX = this.x;
    let nextZ = this.z;

    for (let s = 0; s < subSteps; s++) {
      nextX += (sinY * this.speed + cosY * this.lateralVel) * subDelta;
      nextZ += (cosY * this.speed - sinY * this.lateralVel) * subDelta;

      // World perimeter & ocean shoreline clamp
      nextX = Math.max(-212, Math.min(212, nextX));
      nextZ = Math.max(-205, Math.min(173, nextZ));

      // 2-pass AABB wall-slide resolution so corners never wedge or dead-stop
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < colliders.length; i++) {
          const box = colliders[i];
          const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
          const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
          const dx = nextX - closestX;
          const dz = nextZ - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < carRadius * carRadius) {
            const dist = Math.sqrt(distSq);
            let nx = 0;
            let nz = 0;
            let overlap = 0;
            if (dist > 0.0001) {
              nx = dx / dist;
              nz = dz / dist;
              overlap = carRadius - dist;
            } else {
              // Deep inside box fallback: push out along nearest face
              const toLeft = Math.abs(nextX - box.minX);
              const toRight = Math.abs(box.maxX - nextX);
              const toTop = Math.abs(nextZ - box.minZ);
              const toBottom = Math.abs(box.maxZ - nextZ);
              const minFace = Math.min(toLeft, toRight, toTop, toBottom);
              if (minFace === toLeft) { nx = -1; overlap = carRadius + toLeft; }
              else if (minFace === toRight) { nx = 1; overlap = carRadius + toRight; }
              else if (minFace === toTop) { nz = -1; overlap = carRadius + toTop; }
              else { nz = 1; overlap = carRadius + toBottom; }
            }
            nextX += nx * overlap;
            nextZ += nz * overlap;

            const velX = sinY * this.speed + cosY * this.lateralVel;
            const velZ = cosY * this.speed - sinY * this.lateralVel;
            const vDotN = velX * nx + velZ * nz;
            if (vDotN < 0) {
              const slidX = (velX - nx * vDotN * 1.15) * 0.94;
              const slidZ = (velZ - nz * vDotN * 1.15) * 0.94;
              this.speed = slidX * sinY + slidZ * cosY;
              this.lateralVel = (slidX * cosY - slidZ * sinY) * 0.9;
            }
          }
        }
      }
    }

    if (!Number.isFinite(nextX) || !Number.isFinite(nextZ) || !Number.isFinite(this.speed) || !Number.isFinite(this.lateralVel) || !Number.isFinite(this.rotY)) {
      this.x = 0;
      this.z = 12;
      this.speed = 0;
      this.lateralVel = 0;
      this.rotY = 0;
    } else {
      this.x = nextX;
      this.z = nextZ;
    }

    // Visual wheel spin & suspension body roll/pitch
    this.wheelSpin += (this.speed / car.dimensions.wheelRadius) * delta;
    const targetRoll = -turnRate * Math.min(1, Math.abs(this.speed) / 18) * 0.055;
    const targetPitch = -(driveForce * 0.0022) + (inputs.brake * 0.032);
    this.rollTilt += (targetRoll - this.rollTilt) * Math.min(1, delta * 9);
    this.pitchTilt += (targetPitch - this.pitchTilt) * Math.min(1, delta * 9);

    // RPM & Turbo Boost calculation
    const speedRatio = Math.abs(this.speed) / Math.max(1, maxSpeedMs);
    let targetRpm = 900;
    if (clutchDisengaged || gearLabel === 'N' || gearLabel === 'P') {
      targetRpm = 900 + inputs.throttle * 6600;
    } else if (settings.transmission === 'manual' && this.manualGear >= 1) {
      const gearSpan = 1 / 6;
      const gearMin = (this.manualGear - 1) * gearSpan * 0.85;
      const localRatio = Math.max(0, Math.min(1.15, (speedRatio - gearMin) / (gearSpan * 1.15)));
      targetRpm = 1100 + localRatio * 6700 + inputs.throttle * 600;
    } else {
      const cycle = (speedRatio * 5.2) % 1;
      targetRpm = 1100 + (Math.abs(this.speed) > 1 ? cycle * 5600 : 0) + inputs.throttle * 1100;
    }
    if (isHandbrakeDrift && inputs.throttle > 0.2) {
      targetRpm = Math.max(targetRpm, 5200 + inputs.throttle * 2100);
    }
    this.rpm += (Math.min(8200, targetRpm) - this.rpm) * Math.min(1, delta * 12);

    const maxBoost = turboBonus?.maxBar ?? 0;
    const targetBoost = inputs.throttle > 0.35 && this.rpm > 2600 ? maxBoost * inputs.throttle : 0;
    this.turboBoost += (targetBoost - this.turboBoost) * Math.min(1, delta * 6);

    // Check parking alignment in open parking bays
    let isParkedCleanly = false;
    const speedKmh = Math.abs(this.speed) * 3.6;
    if (speedKmh < 3.5) {
      for (const bay of PARKING_BAYS) {
        if (bay.occupied) continue;
        const dBay = Math.hypot(this.x - bay.x, this.z - bay.z);
        if (dBay < 2.2) {
          isParkedCleanly = true;
          break;
        }
      }
    }

    // Check nearby interactive place (Business, House, Garage, Parking Lot)
    let nearbyPlace = null;
    let bestDist = 11.5;
    for (const place of WORLD_PLACES) {
      const dist = Math.hypot(this.x - place.padX, this.z - place.padZ);
      if (dist < bestDist) {
        bestDist = dist;
        nearbyPlace = place;
      }
    }

    const driftAngleDeg =
      Math.abs(this.speed) > 3.0
        ? Math.round(
            Math.min(
              75,
              (Math.atan2(Math.abs(this.lateralVel), Math.max(2, Math.abs(this.speed))) * 180) / Math.PI
            )
          )
        : 0;
    const isDrifting = Math.abs(this.speed) > 3.5 && (driftAngleDeg >= 10 || isHandbrakeDrift);

    return {
      speedKmh: Math.round(speedKmh),
      rpm: Math.round(this.rpm),
      gearLabel,
      gearIndex,
      clutch: inputs.clutch,
      brake: inputs.brake,
      throttle: inputs.throttle,
      handbrake: inputs.handbrake,
      steerAngle: this.smoothSteer / 0.56,
      turboBoost: Number(this.turboBoost.toFixed(2)),
      isParkedCleanly,
      nearbyPlace,
      insidePlace: null,
      nearbyCarId: null,
      nearbyCarLabel: null,
      playerMode: 'driving',
      policeChasing: false,
      policeReason: null,
      playerX: this.x,
      playerZ: this.z,
      playerRotY: this.rotY,
      isDrifting,
      driftAngleDeg,
    };
  }
}
