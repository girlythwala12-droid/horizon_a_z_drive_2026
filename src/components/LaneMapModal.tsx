import { Building2, Compass, Home, MapPin, Navigation, ParkingSquare, Wrench, X } from 'lucide-react';
import { useState } from 'react';
import { findCarByKey, UNLIMITED_MONEY_DISPLAY } from '../data/carsAZ';
import {
  CITY_BUILDINGS,
  DISTRICT_ZONES,
  PARKING_BAYS,
  ROAD_NETWORK,
  WORLD_PLACES,
} from '../data/worldMap';
import type { PlaceType, RemotePlayerData, WorldPlace } from '../types/game';

interface LaneMapModalProps {
  playerX: number;
  playerZ: number;
  ownedPlaceIds: Set<string>;
  waypoint: WorldPlace | null;
  remotePlayers: RemotePlayerData[];
  onSetWaypoint: (place: WorldPlace | null) => void;
  onBuyPlace: (place: WorldPlace) => void;
  onTeleportToPlace: (place: WorldPlace) => void;
  onClose: () => void;
}

export function LaneMapModal({
  playerX,
  playerZ,
  ownedPlaceIds,
  waypoint,
  remotePlayers,
  onSetWaypoint,
  onBuyPlace,
  onTeleportToPlace,
  onClose,
}: LaneMapModalProps) {
  const [filter, setFilter] = useState<'all' | PlaceType>('all');
  const [selected, setSelected] = useState<WorldPlace | null>(waypoint || WORLD_PLACES[0]);

  const toPctX = (x: number) => ((x + 230) / 460) * 100;
  const toPctZ = (z: number) => ((z + 220) / 440) * 100;

  const visiblePlaces = WORLD_PLACES.filter((p) => filter === 'all' || p.type === filter);

  const renderPlaceIcon = (type: PlaceType) => {
    switch (type) {
      case 'business':
        return <Building2 className="w-3.5 h-3.5" />;
      case 'house':
        return <Home className="w-3.5 h-3.5" />;
      case 'parking':
        return <ParkingSquare className="w-3.5 h-3.5" />;
      case 'garage':
        return <Wrench className="w-3.5 h-3.5" />;
      case 'landmark':
        return <MapPin className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="w-full max-w-6xl h-[94%] bg-[#0f141e] border border-white/15 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-nowrap items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-[#0b0e14]">
          <div className="flex items-center gap-2 shrink-0">
            <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-sm sm:text-lg font-bold tracking-wide text-white whitespace-nowrap">
                Open World Lane &amp; Place Map
              </h2>
              <p className="hidden md:block text-xs text-slate-400">
                Districts · Multi-lane avenues · Landmarks · Parking · Businesses · Houses · Garages
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-white/10 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All Places' },
                { id: 'landmark', label: 'Landmarks' },
                { id: 'business', label: 'Businesses' },
                { id: 'house', label: 'Houses' },
                { id: 'parking', label: 'Parking' },
                { id: 'garage', label: 'Garages' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 sm:p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors shrink-0"
            aria-label="Close Map"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Main Map + Inspector (side-by-side landscape split) */}
        <div className="flex-1 flex flex-row min-h-0">
          {/* Interactive SVG Lane Map */}
          <div className="relative flex-1 bg-[#14221b] overflow-hidden border-r border-white/10">
            {/* Sandy Beach & Coastal Ocean Band */}
            <div
              className="absolute left-0 right-0 bg-[#8b7a58]/45 border-t border-amber-200/30"
              style={{ top: `${toPctZ(168)}%`, bottom: `${100 - toPctZ(184)}%` }}
            />
            <div
              className="absolute left-0 right-0 bottom-0 bg-[#075985]/85 border-t-2 border-amber-200/45"
              style={{ top: `${toPctZ(184)}%` }}
            >
              <span className="absolute left-4 top-2 text-xs font-medium text-sky-200/85">
                SunCoast Marina Bay
              </span>
            </div>

            {/* District Watermark Labels */}
            {DISTRICT_ZONES.map((dist) => (
              <div
                key={dist.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none text-[10px] sm:text-xs font-display font-bold uppercase tracking-widest text-white/25 whitespace-nowrap"
                style={{ left: `${toPctX(dist.x)}%`, top: `${toPctZ(dist.z)}%` }}
              >
                {dist.name}
              </div>
            ))}

            {/* SVG Multi-Lane Road Grid + Building Footprints + Waypoint Line */}
            <svg
              viewBox="-230 -220 460 440"
              className="absolute inset-0 w-full h-full pointer-events-none"
              preserveAspectRatio="none"
            >
              {/* District Shaded Zones */}
              {DISTRICT_ZONES.map((dist) => (
                <rect
                  key={`rect-${dist.id}`}
                  x={dist.x - dist.width / 2}
                  y={dist.z - dist.depth / 2}
                  width={dist.width}
                  height={dist.depth}
                  rx={6}
                  fill={dist.tint}
                />
              ))}

              {/* City Building & Property Footprints */}
              {CITY_BUILDINGS.map((bld) => (
                <rect
                  key={bld.id}
                  x={bld.x - bld.width / 2}
                  y={bld.z - bld.depth / 2}
                  width={bld.width}
                  height={bld.depth}
                  rx={1.5}
                  fill="#1e293b"
                  stroke="#475569"
                  strokeWidth={0.8}
                />
              ))}

              {ROAD_NETWORK.map((seg) => (
                <g key={seg.id}>
                  {/* Road asphalt */}
                  <line
                    x1={seg.x1}
                    y1={seg.z1}
                    x2={seg.x2}
                    y2={seg.z2}
                    stroke="#283140"
                    strokeWidth={seg.width}
                    strokeLinecap="square"
                  />
                  {/* Center double yellow */}
                  <line
                    x1={seg.x1}
                    y1={seg.z1}
                    x2={seg.x2}
                    y2={seg.z2}
                    stroke="#f59e0b"
                    strokeWidth={1.2}
                  />
                  {/* Lane dividers */}
                  {seg.x1 === seg.x2 ? (
                    <>
                      <line
                        x1={seg.x1 - seg.width * 0.25}
                        y1={seg.z1}
                        x2={seg.x2 - seg.width * 0.25}
                        y2={seg.z2}
                        stroke="#cbd5e1"
                        strokeWidth={0.6}
                        strokeDasharray="4 4"
                      />
                      <line
                        x1={seg.x1 + seg.width * 0.25}
                        y1={seg.z1}
                        x2={seg.x2 + seg.width * 0.25}
                        y2={seg.z2}
                        stroke="#cbd5e1"
                        strokeWidth={0.6}
                        strokeDasharray="4 4"
                      />
                    </>
                  ) : (
                    <>
                      <line
                        x1={seg.x1}
                        y1={seg.z1 - seg.width * 0.25}
                        x2={seg.x2}
                        y2={seg.z2 - seg.width * 0.25}
                        stroke="#cbd5e1"
                        strokeWidth={0.6}
                        strokeDasharray="4 4"
                      />
                      <line
                        x1={seg.x1}
                        y1={seg.z1 + seg.width * 0.25}
                        x2={seg.x2}
                        y2={seg.z2 + seg.width * 0.25}
                        stroke="#cbd5e1"
                        strokeWidth={0.6}
                        strokeDasharray="4 4"
                      />
                    </>
                  )}
                </g>
              ))}

              {/* Parking Bays */}
              {PARKING_BAYS.map((bay) => (
                <rect
                  key={bay.id}
                  x={bay.x - 1.5}
                  y={bay.z - 2.2}
                  width={3}
                  height={4.4}
                  fill={bay.occupied ? '#64748b' : '#10b981'}
                />
              ))}

              {/* Active GPS Waypoint Line */}
              {waypoint && (
                <line
                  x1={playerX}
                  y1={playerZ}
                  x2={waypoint.padX}
                  y2={waypoint.padZ}
                  stroke="#06b6d4"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
              )}
            </svg>

            {/* Road Street Name Labels */}
            {ROAD_NETWORK.map((seg) => (
              <div
                key={`lbl-${seg.id}`}
                className="absolute text-[10px] font-medium text-slate-300/80 pointer-events-none -translate-x-1/2 -translate-y-1/2 bg-slate-950/60 px-1.5 rounded"
                style={{
                  left: `${toPctX((seg.x1 + seg.x2) / 2)}%`,
                  top: `${toPctZ((seg.z1 + seg.z2) / 2)}%`,
                }}
              >
                {seg.name}
              </div>
            ))}

            {/* Place Gadget Pins */}
            {visiblePlaces.map((place) => {
              const isSelected = selected?.id === place.id;
              const isOwned = ownedPlaceIds.has(place.id);
              return (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => setSelected(place)}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold shadow-md transition-transform ${
                    isSelected ? 'scale-110 ring-2 ring-white z-20' : 'hover:scale-105 z-10'
                  }`}
                  style={{
                    left: `${toPctX(place.x)}%`,
                    top: `${toPctZ(place.z)}%`,
                    backgroundColor: isOwned ? '#064e3b' : '#0f172a',
                    borderColor: isOwned ? '#10b981' : place.accentColor,
                    color: '#f8fafc',
                  }}
                >
                  <span style={{ color: isOwned ? '#34d399' : place.accentColor }}>
                    {renderPlaceIcon(place.type)}
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">{place.name}</span>
                </button>
              );
            })}

            {/* Remote Multiplayer Players */}
            {remotePlayers.map((rp) => {
              const rpCar = findCarByKey(rp.carLetter);
              return (
                <div
                  key={rp.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-rose-500 border-2 border-white z-20"
                  style={{ left: `${toPctX(rp.x)}%`, top: `${toPctZ(rp.z)}%` }}
                  title={`${rp.name} (${rpCar.brand} ${rpCar.name})`}
                />
              );
            })}

            {/* Player Pin */}
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-amber-400 border-2 border-slate-950 shadow-lg z-30"
              style={{ left: `${toPctX(playerX)}%`, top: `${toPctZ(playerZ)}%` }}
              title="Your Car"
            />
          </div>

          {/* Right Inspector & Quick Place Directory */}
          <div className="w-56 sm:w-64 md:w-80 shrink-0 bg-[#0b0e14] p-2.5 sm:p-4 flex flex-col gap-2.5 overflow-y-auto modal-scroll">
            {selected && (
              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-white/10 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400 capitalize">
                      {renderPlaceIcon(selected.type)}
                      <span>{selected.type}</span>
                      {ownedPlaceIds.has(selected.id) && (
                        <span className="text-emerald-400">· Owned</span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-white mt-0.5">
                      {selected.name}
                    </h3>
                    <p className="text-xs text-slate-400">{selected.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs border-t border-white/10 pt-2">
                  <span className="text-slate-400">Distance from Car</span>
                  <span className="font-mono-num font-semibold text-cyan-300">
                    {Math.round(Math.hypot(selected.padX - playerX, selected.padZ - playerZ))}m
                  </span>
                </div>

                {selected.price > 0 && (
                  <div className="flex items-center justify-between text-xs pt-1 gap-2">
                    <span className="text-slate-400">Price</span>
                    <span className="font-mono-num font-bold text-amber-400">
                      ${selected.price.toLocaleString()}
                    </span>
                  </div>
                )}

                {selected.incomePerMin && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Revenue</span>
                    <span className="font-mono-num text-emerald-400">
                      +${selected.incomePerMin.toLocaleString()}/min
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSetWaypoint(waypoint?.id === selected.id ? null : selected)
                    }
                    className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>{waypoint?.id === selected.id ? 'Clear GPS' : 'Set GPS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onTeleportToPlace(selected);
                      onClose();
                    }}
                    className="px-3 py-2 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-white/10 transition-colors"
                  >
                    Drive Here
                  </button>
                </div>

                {(selected.type === 'business' || selected.type === 'house') &&
                  !ownedPlaceIds.has(selected.id) && (
                    <button
                      type="button"
                      onClick={() => onBuyPlace(selected)}
                      className="w-full py-2 text-xs font-bold rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors"
                    >
                      Buy {selected.type === 'house' ? 'House' : 'Business'} ({UNLIMITED_MONEY_DISPLAY})
                    </button>
                  )}
              </div>
            )}

            <div className="text-xs font-semibold text-slate-400 pt-1">
              All Places ({visiblePlaces.length})
            </div>
            <div className="space-y-1.5 overflow-y-auto pr-1">
              {visiblePlaces.map((p) => {
                const owned = ownedPlaceIds.has(p.id);
                return (
                  <button
                    key={`list-${p.id}`}
                    type="button"
                    onClick={() => setSelected(p)}
                    className={`w-full text-left px-3 py-2 rounded-md border flex items-center justify-between gap-2 text-xs transition-colors ${
                      selected?.id === p.id
                        ? 'bg-slate-800 border-cyan-400/60 text-white'
                        : 'bg-slate-900/60 border-white/5 text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span style={{ color: owned ? '#34d399' : p.accentColor }}>
                        {renderPlaceIcon(p.type)}
                      </span>
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="text-[11px] font-mono-num shrink-0 text-slate-400">
                      {owned ? 'Owned' : p.price > 0 ? `$${Math.round(p.price / 1000)}k` : p.type}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
