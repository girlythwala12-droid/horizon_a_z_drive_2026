import { memo, useEffect, useRef } from 'react';
import { CITY_BUILDINGS, PARKING_BAYS, ROAD_NETWORK, WORLD_PLACES } from '../data/worldMap';
import type { RemotePlayerData, WorldPlace } from '../types/game';

interface MiniMapRadarProps {
  playerX: number;
  playerZ: number;
  playerRotY: number;
  ownedPlaceIds: Set<string>;
  waypoint: WorldPlace | null;
  remotePlayers: RemotePlayerData[];
  onOpenFullMap: () => void;
}

export const MiniMapRadar = memo(function MiniMapRadar({
  playerX,
  playerZ,
  playerRotY,
  ownedPlaceIds,
  waypoint,
  remotePlayers,
  onOpenFullMap,
}: MiniMapRadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRenderRef = useRef<{
    x: number;
    z: number;
    rot: number;
    owned: Set<string>;
    wp: WorldPlace | null;
    rp: RemotePlayerData[];
  } | null>(null);

  useEffect(() => {
    const prev = lastRenderRef.current;
    if (
      prev &&
      prev.owned === ownedPlaceIds &&
      prev.wp === waypoint &&
      prev.rp === remotePlayers &&
      Math.hypot(playerX - prev.x, playerZ - prev.z) < 0.35 &&
      Math.abs(playerRotY - prev.rot) < 0.03
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    lastRenderRef.current = {
      x: playerX,
      z: playerZ,
      rot: playerRotY,
      owned: ownedPlaceIds,
      wp: waypoint,
      rp: remotePlayers,
    };

    const size = 152;
    const half = size / 2;
    const scale = 0.85; // pixels per meter

    ctx.clearRect(0, 0, size, size);

    // Background circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Rotate & translate around player heading
    ctx.translate(half, half);
    ctx.rotate(playerRotY);
    ctx.translate(-playerX * scale, -playerZ * scale);

    // Sandy beach & Ocean zone
    ctx.fillStyle = '#9a8458';
    ctx.fillRect(-300 * scale, 168 * scale, 600 * scale, 18 * scale);
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(-300 * scale, 185 * scale, 600 * scale, 140 * scale);

    // City building footprints
    ctx.fillStyle = '#1e293b';
    for (const bld of CITY_BUILDINGS) {
      ctx.fillRect(
        (bld.x - bld.width / 2) * scale,
        (bld.z - bld.depth / 2) * scale,
        bld.width * scale,
        bld.depth * scale
      );
    }

    // Draw road segments with lanes
    for (const seg of ROAD_NETWORK) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) + seg.width;
      const cx = ((seg.x1 + seg.x2) / 2) * scale;
      const cz = ((seg.z1 + seg.z2) / 2) * scale;
      const angle = Math.atan2(dx, dz);

      ctx.save();
      ctx.translate(cx, cz);
      ctx.rotate(-angle);

      const rw = seg.width * scale;
      const rl = len * scale;

      ctx.fillStyle = '#334155';
      ctx.fillRect(-rw / 2, -rl / 2, rw, rl);

      // Center yellow line
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-1, -rl / 2, 2, rl);

      // Dashed white lane dividers
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (const offset of [-rw * 0.25, rw * 0.25]) {
        ctx.beginPath();
        ctx.moveTo(offset, -rl / 2);
        ctx.lineTo(offset, rl / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Parking bays
    for (const bay of PARKING_BAYS) {
      ctx.fillStyle = bay.occupied ? '#64748b' : '#10b981';
      ctx.fillRect(bay.x * scale - 1.5, bay.z * scale - 2.2, 3, 4.4);
    }

    // World Place Gadgets (Businesses, Houses, Garages, Parking)
    for (const place of WORLD_PLACES) {
      const px = place.x * scale;
      const pz = place.z * scale;
      const owned = ownedPlaceIds.has(place.id);
      ctx.fillStyle = owned ? '#10b981' : place.accentColor;
      ctx.beginPath();
      ctx.arc(px, pz, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e14';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Remote Multiplayer Players
    for (const rp of remotePlayers) {
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(rp.x * scale, rp.z * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // GPS Waypoint Line
    if (waypoint) {
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(playerX * scale, playerZ * scale);
      ctx.lineTo(waypoint.padX * scale, waypoint.padZ * scale);
      ctx.stroke();
    }

    ctx.restore();

    // Player center directional chevron
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Outer bezel ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [playerX, playerZ, playerRotY, ownedPlaceIds, waypoint, remotePlayers]);

  return (
    <button
      type="button"
      onClick={onOpenFullMap}
      title="Open Lane & Place GPS Map (M)"
      className="group relative flex flex-col items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-full"
    >
      <canvas
        ref={canvasRef}
        width={152}
        height={152}
        className="w-[116px] h-[116px] sm:w-[136px] sm:h-[136px] rounded-full shadow-lg"
      />
      <span className="mt-1 px-2 py-0.5 text-[11px] font-medium tracking-wide bg-[#0b0e14]/90 border border-white/15 rounded text-slate-200 group-hover:border-cyan-400 transition-colors">
        Map (M)
      </span>
    </button>
  );
});
