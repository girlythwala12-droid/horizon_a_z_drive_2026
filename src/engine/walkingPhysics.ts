import type { ColliderBox } from '../three/worldBuilder';
import type { WorldPlace } from '../types/game';

/**
 * Checks whether world (x, z) lies inside the walkable interior floor of a house or business,
 * properly transforming into the building's local space using `place.rotY`.
 */
export function isPointInsidePlace(x: number, z: number, place: WorldPlace): boolean {
  if (place.type !== 'house' && place.type !== 'business') return false;
  const dx = x - place.x;
  const dz = z - place.z;
  const c = Math.cos(place.rotY);
  const s = Math.sin(place.rotY);
  // Inverse rotation by rotY around Y (matching Three.js right-handed rotation.y)
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  const halfW = place.width * 0.5 - 0.35;
  const halfD = place.depth * 0.5 - 0.35;
  return Math.abs(localX) <= halfW && Math.abs(localZ) <= halfD;
}

export class WalkingPhysics {
  public x = 0;
  public y = 0;
  public z = -4;
  public rotY = 0;
  public vx = 0;
  public vz = 0;
  public vy = 0;
  public speed = 0;
  public isGrounded = true;
  public isCrouching = false;
  public isSprinting = false;
  public isDashing = false;
  public crouchFactor = 0;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpsRemaining = 2;
  private prevJumpHeld = false;
  private prevDashHeld = false;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = 1;

  constructor(x = 0, z = -4, rotY = 0) {
    this.x = x;
    this.z = z;
    this.rotY = rotY;
  }

  public get dashReady(): boolean {
    return this.dashCooldown <= 0;
  }

  public teleport(x: number, z: number, rotY = 0) {
    this.x = x;
    this.y = 0;
    this.z = z;
    this.rotY = rotY;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.speed = 0;
    this.isGrounded = true;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isDashing = false;
    this.crouchFactor = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpsRemaining = 2;
    this.dashTimer = 0;
    this.dashCooldown = 0;
  }

  public step(
    dt: number,
    moveForward: number,
    moveRight: number,
    sprint: boolean,
    jump: boolean,
    cameraYaw: number,
    colliders: ColliderBox[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    crouch = false,
    dash = false
  ) {
    const delta = Math.min(dt, 0.05);
    const inputLen = Math.hypot(moveForward, moveRight);
    const normFwd = inputLen > 1 ? moveForward / inputLen : moveForward;
    const normRight = inputLen > 1 ? moveRight / inputLen : moveRight;

    const sinC = Math.sin(cameraYaw);
    const cosC = Math.cos(cameraYaw);
    // Forward = (sinC, cosC), Right = (-cosC, sinC) in Three.js Y-up right-handed coords
    const worldDirX = sinC * normFwd - cosC * normRight;
    const worldDirZ = cosC * normFwd + sinC * normRight;
    const rawMag = Math.hypot(worldDirX, worldDirZ);
    const mag = Math.min(1, rawMag);
    const dirX = rawMag > 0.001 ? worldDirX / rawMag : Math.sin(this.rotY);
    const dirZ = rawMag > 0.001 ? worldDirZ / rawMag : Math.cos(this.rotY);

    // Crouch vs Walk vs Sprint
    this.isCrouching = crouch && !sprint;
    this.crouchFactor += ((this.isCrouching ? 1 : 0) - this.crouchFactor) * Math.min(1, delta * 14);
    this.isSprinting = sprint && mag > 0.15 && !this.isCrouching;

    const maxSpeed = this.isCrouching ? 3.2 : this.isSprinting ? 10.6 : 6.1;

    // Quick Dash / Dodge Roll impulse
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - delta);
    const dashEdge = dash && !this.prevDashHeld;
    this.prevDashHeld = dash;
    if (dashEdge && this.dashCooldown <= 0) {
      this.dashTimer = 0.21;
      this.dashCooldown = 0.85;
      this.dashDirX = dirX;
      this.dashDirZ = dirZ;
      this.rotY = Math.atan2(dirX, dirZ);
    }

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - delta);
      this.isDashing = true;
      this.vx = this.dashDirX * 16.5;
      this.vz = this.dashDirZ * 16.5;
    } else {
      this.isDashing = false;
      const targetVx = mag > 0.04 ? dirX * mag * maxSpeed : 0;
      const targetVz = mag > 0.04 ? dirZ * mag * maxSpeed : 0;
      const accelRate = mag > 0.04 ? (this.isGrounded ? 26 : 11) : (this.isGrounded ? 28 : 4);
      const blend = Math.min(1, delta * accelRate);
      this.vx += (targetVx - this.vx) * blend;
      this.vz += (targetVz - this.vz) * blend;

      if (mag > 0.05) {
        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.rotY += diff * Math.min(1, delta * 24);
      }
    }

    this.speed = Math.hypot(this.vx, this.vz);

    // Coyote time + Jump Buffer + Double Jump!
    if (this.isGrounded) {
      this.coyoteTimer = 0.13;
      this.jumpsRemaining = 2;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
    }

    const jumpEdge = jump && !this.prevJumpHeld;
    this.prevJumpHeld = jump;
    if (jumpEdge) {
      this.jumpBufferTimer = 0.13;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - delta);
    }

    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0) {
        this.vy = 7.2;
        this.isGrounded = false;
        this.coyoteTimer = 0;
        this.jumpsRemaining = 1;
        this.jumpBufferTimer = 0;
      } else if (this.jumpsRemaining > 0) {
        this.vy = 6.5;
        this.isGrounded = false;
        this.jumpsRemaining = 0;
        this.jumpBufferTimer = 0;
      }
    }

    // Gravity & landing
    this.vy -= 20.5 * delta;
    this.y += this.vy * delta;
    if (this.y <= 0) {
      this.y = 0;
      this.vy = 0;
      this.isGrounded = true;
    }

    let nextX = this.x + this.vx * delta;
    let nextZ = this.z + this.vz * delta;

    nextX = Math.max(bounds.minX, Math.min(bounds.maxX, nextX));
    nextZ = Math.max(bounds.minZ, Math.min(bounds.maxZ, nextZ));

    const personRadius = 0.42;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const box = colliders[i];
        const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
        const dx = nextX - closestX;
        const dz = nextZ - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < personRadius * personRadius) {
          const dist = Math.sqrt(distSq);
          let nx = 0;
          let nz = 0;
          let overlap = 0;
          if (dist > 0.0001) {
            nx = dx / dist;
            nz = dz / dist;
            overlap = personRadius - dist;
          } else {
            const toLeft = Math.abs(nextX - box.minX);
            const toRight = Math.abs(box.maxX - nextX);
            const toTop = Math.abs(nextZ - box.minZ);
            const toBottom = Math.abs(box.maxZ - nextZ);
            const minFace = Math.min(toLeft, toRight, toTop, toBottom);
            if (minFace === toLeft) { nx = -1; overlap = personRadius + toLeft; }
            else if (minFace === toRight) { nx = 1; overlap = personRadius + toRight; }
            else if (minFace === toTop) { nz = -1; overlap = personRadius + toTop; }
            else { nz = 1; overlap = personRadius + toBottom; }
          }
          nextX += nx * overlap;
          nextZ += nz * overlap;
          const vDotN = this.vx * nx + this.vz * nz;
          if (vDotN < 0) {
            this.vx -= nx * vDotN;
            this.vz -= nz * vDotN;
          }
        }
      }
    }

    if (!Number.isFinite(nextX) || !Number.isFinite(nextZ) || !Number.isFinite(this.vx) || !Number.isFinite(this.vz) || !Number.isFinite(this.y)) {
      this.teleport(0, -4, 0);
    } else {
      this.x = nextX;
      this.z = nextZ;
    }
  }
}
