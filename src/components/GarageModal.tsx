import {
  Armchair,
  Check,
  DoorOpen,
  Gauge,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  BUMPER_OPTIONS,
  CALIPER_COLOR_OPTIONS,
  CARS_A_TO_Z,
  ENGINE_OPTIONS,
  EXHAUST_OPTIONS,
  FINISH_OPTIONS,
  INTERIOR_THEMES,
  PAINT_COLORS,
  RIDE_HEIGHT_OPTIONS,
  RIM_COLORS,
  RIM_OPTIONS,
  SPOILER_OPTIONS,
  STEERING_WHEEL_OPTIONS,
  TIRE_OPTIONS,
  TURBO_OPTIONS,
  UNLIMITED_MONEY_DISPLAY,
  getDefaultCustomization,
} from '../data/carsAZ';
import type { CarSpec, CustomizationConfig, DoorState } from '../types/game';

interface GarageModalProps {
  selectedCar: CarSpec;
  customization: CustomizationConfig;
  doors: DoorState;
  onSelectCar: (car: CarSpec) => void;
  onUpdateCustomization: (next: CustomizationConfig) => void;
  onToggleDoor: (door: keyof DoorState) => void;
  onSetAllDoors: (open: boolean) => void;
  onRevEngine?: () => void;
  onClose: () => void;
}

type GarageTab = 'cars' | 'paint' | 'wheels' | 'engine' | 'aero' | 'interior';
type CarFilter = 'all' | 'sa' | 'usa' | 'exotic' | 'offroad';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function GarageModal({
  selectedCar,
  customization,
  doors,
  onSelectCar,
  onUpdateCustomization,
  onToggleDoor,
  onSetAllDoors,
  onRevEngine,
  onClose,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>('cars');
  const [searchQuery, setSearchQuery] = useState('');
  const [carFilter, setCarFilter] = useState<CarFilter>('all');
  const [activeLetter, setActiveLetter] = useState<string>('ALL');

  const filteredCars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CARS_A_TO_Z.filter((car) => {
      if (activeLetter !== 'ALL' && car.letter !== activeLetter) return false;
      if (carFilter === 'sa' && car.region !== 'sa') return false;
      if (carFilter === 'usa' && car.region !== 'usa') return false;
      if (carFilter === 'exotic' && car.category !== 'supercar' && car.category !== 'hypercar') {
        return false;
      }
      if (
        carFilter === 'offroad' &&
        car.category !== 'truck' &&
        car.category !== 'offroad' &&
        car.category !== 'suv'
      ) {
        return false;
      }
      if (q) {
        const hay = `${car.brand} ${car.name} ${car.category} ${car.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeLetter, carFilter, searchQuery]);

  const update = (patch: Partial<CustomizationConfig>) => {
    onUpdateCustomization({ ...customization, ...patch });
  };

  const engineBonus = ENGINE_OPTIONS.find((e) => e.id === customization.engineType);
  const turboBonus = TURBO_OPTIONS.find((t) => t.id === customization.turboStyle);
  const tireBonus = TIRE_OPTIONS.find((t) => t.id === customization.tireStyle);

  const effTopSpeed = Math.round(
    selectedCar.topSpeedKmh + (engineBonus?.speedBonus ?? 0) + (turboBonus?.boostBonus ?? 0) * 0.6
  );
  const effAccel = Math.min(
    100,
    Math.round(selectedCar.accel + (engineBonus?.accelBonus ?? 0) * 0.4 + (turboBonus?.boostBonus ?? 0) * 0.25)
  );
  const effHandling = Math.min(100, selectedCar.handling + (tireBonus?.gripBonus ?? 0));

  return (
    <div className="absolute inset-0 z-50 flex items-stretch justify-between p-1.5 sm:p-3 pointer-events-none">
      {/* Left Docked Menu Garage Panel (leaves Right side open to inspect live 3D rotating car!) */}
      <div className="pointer-events-auto w-[62%] sm:w-[58%] max-w-2xl h-full bg-[#0f141e]/94 border border-white/15 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-[#0b0e14] border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-base flex items-center justify-center shrink-0">
              {selectedCar.letter}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  Menu Garage · {selectedCar.brand} {selectedCar.name}
                </h2>
                <span className="font-mono-num text-[11px] text-amber-400 font-bold whitespace-nowrap">
                  {UNLIMITED_MONEY_DISPLAY}
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                {engineBonus?.badge ?? 'V6'} · Top {effTopSpeed} km/h · Accel {effAccel} · Grip {effHandling}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
            aria-label="Close Menu Garage"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1 px-3 py-2 bg-[#0d111a] border-b border-white/10 overflow-x-auto">
          {(
            [
              { id: 'cars', label: `Cars (${CARS_A_TO_Z.length})`, icon: Sparkles },
              { id: 'paint', label: 'Colors & Paint', icon: Palette },
              { id: 'wheels', label: 'Wheels & Rims', icon: RotateCcw },
              { id: 'engine', label: 'Engines V6–V16 & Turbos', icon: Gauge },
              { id: 'aero', label: 'Bumpers & Aero', icon: Wrench },
              { id: 'interior', label: 'Interior & Parts', icon: Armchair },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  tab === item.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto modal-scroll p-3 space-y-3">
          {tab === 'cars' && (
            <div className="space-y-2.5">
              {/* Search & Region Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Bugatti, Hilux, Jeep, Golf..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'sa', label: 'South Africa' },
                      { id: 'usa', label: 'America' },
                      { id: 'exotic', label: 'Super/Hyper' },
                      { id: 'offroad', label: '4x4 & Bakkies' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCarFilter(f.id)}
                      className={`px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-semibold transition-colors ${
                        carFilter === f.id
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 border border-white/10 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* A-Z Quick Jump Strip */}
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setActiveLetter('ALL')}
                  className={`px-2 h-6 rounded font-display font-bold text-[11px] transition-colors ${
                    activeLetter === 'ALL'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 border border-white/10 hover:border-amber-400/60 hover:text-white'
                  }`}
                >
                  ALL
                </button>
                {ALPHABET.map((letter) => {
                  const active = activeLetter === letter;
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => setActiveLetter(active ? 'ALL' : letter)}
                      className={`w-6 h-6 rounded font-display font-bold text-[11px] transition-colors ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 border border-white/10 hover:border-amber-400/60 hover:text-white'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>

              {/* A-Z Car Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredCars.map((car) => {
                  const active = car.id === selectedCar.id;
                  const regionLabel =
                    car.region === 'sa' ? 'South Africa' : car.region === 'usa' ? 'America' : 'Global';
                  const regionColor =
                    car.region === 'sa'
                      ? 'text-emerald-400'
                      : car.region === 'usa'
                        ? 'text-sky-400'
                        : 'text-slate-400';
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => onSelectCar(car)}
                      className={`text-left p-2.5 rounded-lg border transition-colors ${
                        active
                          ? 'bg-amber-500/15 border-amber-400'
                          : 'bg-slate-900/70 border-white/10 hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded font-display font-bold text-sm flex items-center justify-center shrink-0 text-slate-950"
                            style={{ backgroundColor: car.defaultColor }}
                          >
                            {car.letter}
                          </span>
                          <div className="min-w-0">
                            <div className="font-display text-xs sm:text-sm font-bold text-white truncate">
                              {car.brand} {car.name}
                            </div>
                            <div className="text-[10px] text-slate-400 capitalize truncate">
                              {car.category} · <span className={regionColor}>{regionLabel}</span>
                            </div>
                          </div>
                        </div>
                        {active && <Check className="w-4 h-4 text-amber-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{car.description}</p>
                      <div className="mt-1.5 pt-1.5 border-t border-white/5 flex items-center justify-between text-[10px] font-mono-num text-slate-300">
                        <span>{car.topSpeedKmh} km/h</span>
                        <span>Accel {car.accel}</span>
                        <span className="text-emerald-400">Unlocked</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredCars.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-400">
                  No matching cars found. Clear search or switch filter to view all {CARS_A_TO_Z.length} vehicles.
                </div>
              )}
            </div>
          )}

          {tab === 'paint' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-300">24 Factory &amp; Custom Paint Colors</h3>
                <label className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 text-xs text-slate-200 cursor-pointer hover:border-amber-400">
                  <span>Custom Color</span>
                  <input
                    type="color"
                    value={customization.color}
                    onChange={(e) => update({ color: e.target.value })}
                    className="w-6 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                    aria-label="Pick Custom Paint Color"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {PAINT_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => update({ color: c.hex })}
                    className={`p-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] transition-colors ${
                      customization.color.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-amber-400 bg-slate-800 text-white'
                        : 'border-white/10 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span className="truncate">{c.name}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">Surface Finish</h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => update({ finish: f.id })}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                          customization.finish === f.id
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-slate-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => onUpdateCustomization(getDefaultCustomization(selectedCar))}
                    className="w-full py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-white/10"
                  >
                    Reset to Factory Spec
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'wheels' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">8 Rim Styles</h3>
                  <div className="space-y-1.5">
                    {RIM_OPTIONS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => update({ rimStyle: r.id })}
                        className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between text-xs ${
                          customization.rimStyle === r.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="font-semibold">{r.label}</span>
                        <span className="text-[11px] text-slate-400">{r.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">7 Wheel &amp; Tire Kinds</h3>
                  <div className="space-y-1.5">
                    {TIRE_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => update({ tireStyle: t.id })}
                        className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between text-xs ${
                          customization.tireStyle === t.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-left">
                          <div className="font-semibold">{t.label}</div>
                          <div className="text-[10px] text-slate-400">{t.desc}</div>
                        </div>
                        <span className="font-mono-num text-[11px] text-emerald-400 shrink-0">
                          {t.gripBonus >= 0 ? `+${t.gripBonus}` : t.gripBonus} Grip
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-300">Rim Color</h3>
                  <label className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 border border-white/15 text-[11px] text-slate-200 cursor-pointer">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={customization.rimColor}
                      onChange={(e) => update({ rimColor: e.target.value })}
                      className="w-5 h-4 bg-transparent border-0 p-0 cursor-pointer"
                      aria-label="Pick Custom Rim Color"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {RIM_COLORS.map((rc) => (
                    <button
                      key={rc.hex}
                      type="button"
                      onClick={() => update({ rimColor: rc.hex })}
                      className={`p-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] ${
                        customization.rimColor.toLowerCase() === rc.hex.toLowerCase()
                          ? 'border-amber-400 bg-slate-800 text-white'
                          : 'border-white/10 bg-slate-900/70 text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: rc.hex }}
                      />
                      <span className="truncate">{rc.name.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">Suspension Ride Height</h3>
                <div className="grid grid-cols-4 gap-2">
                  {RIDE_HEIGHT_OPTIONS.map((rh) => (
                    <button
                      key={rh.id}
                      type="button"
                      onClick={() => update({ rideHeight: rh.id })}
                      className={`py-2 rounded-lg border text-xs font-semibold ${
                        customization.rideHeight === rh.id
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      {rh.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'engine' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-lg px-3 py-2">
                <div className="text-[11px] text-slate-300">
                  Open hood to inspect your <span className="text-amber-400 font-semibold">V6 / V8 / V10 / V12 / V16</span> block &amp; Turbos live in 3D!
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleDoor('hood')}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                      doors.hood ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    {doors.hood ? 'Close Hood' : 'Open Hood'}
                  </button>
                  {onRevEngine && (
                    <button
                      type="button"
                      onClick={onRevEngine}
                      className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold"
                    >
                      Rev Sound
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    Engine Swaps (I4 · V6 · V8 · V10 · V12 · V16)
                  </h3>
                  <div className="space-y-1.5">
                    {ENGINE_OPTIONS.map((eng) => (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => {
                          update({ engineType: eng.id });
                          onRevEngine?.();
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                          customization.engineType === eng.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-400 font-display font-bold text-[10px] shrink-0">
                            {eng.badge}
                          </span>
                          <span className="font-semibold truncate">{eng.label}</span>
                        </div>
                        <span className="font-mono-num text-[11px] text-cyan-400 shrink-0">
                          +{eng.speedBonus} km/h
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    Turbos &amp; Forced Induction
                  </h3>
                  <div className="space-y-1.5">
                    {TURBO_OPTIONS.map((tb) => (
                      <button
                        key={tb.id}
                        type="button"
                        onClick={() => {
                          update({ turboStyle: tb.id });
                          onRevEngine?.();
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                          customization.turboStyle === tb.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-left min-w-0">
                          <div className="font-semibold truncate">{tb.label}</div>
                          <div className="text-[10px] text-slate-400 truncate">{tb.desc}</div>
                        </div>
                        <span className="font-mono-num text-[11px] text-amber-400 shrink-0">
                          {tb.maxBar > 0 ? `${tb.maxBar}B` : 'NA'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'aero' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">Front &amp; Rear Bumpers</h3>
                <div className="space-y-1.5">
                  {BUMPER_OPTIONS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => update({ bumperStyle: b.id })}
                      className={`w-full px-3 py-2.5 rounded-lg border text-left text-xs font-semibold ${
                        customization.bumperStyle === b.id
                          ? 'bg-amber-500/15 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">Spoilers &amp; Roof Gear</h3>
                <div className="space-y-1.5">
                  {SPOILER_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => update({ spoilerStyle: s.id })}
                      className={`w-full px-3 py-2.5 rounded-lg border text-left text-xs font-semibold ${
                        customization.spoilerStyle === s.id
                          ? 'bg-amber-500/15 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'interior' && (() => {
            const defSpec = getDefaultCustomization(selectedCar);
            const activeInterior = customization.interiorTheme ?? defSpec.interiorTheme ?? 'obsidian';
            const activeWheel = customization.steeringWheelStyle ?? defSpec.steeringWheelStyle ?? 'sport_d';
            const activeExhaust = customization.exhaustStyle ?? defSpec.exhaustStyle ?? 'dual';
            const activeCaliper = customization.caliperColor ?? defSpec.caliperColor ?? 'red';
            return (
              <div className="space-y-4">
                {/* Quick Cabin & Trunk Inspect Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-lg px-3 py-2">
                  <div className="text-[11px] text-slate-300">
                    Open doors &amp; back hatch to inspect quilted leather seats, speakers, and trunk audio in 3D, or switch camera to <span className="text-amber-400 font-semibold">Inside</span>!
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleDoor('left')}
                      className={`px-2 py-1 rounded text-[11px] font-semibold ${
                        doors.left ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white hover:bg-slate-700'
                      }`}
                    >
                      {doors.left ? 'Close L Door' : 'Open L Door'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleDoor('trunk')}
                      className={`px-2 py-1 rounded text-[11px] font-semibold ${
                        doors.trunk ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white hover:bg-slate-700'
                      }`}
                    >
                      {doors.trunk ? 'Close Back' : 'Open Back'}
                    </button>
                  </div>
                </div>

                {/* Interior Leather & Trim Themes */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    Cabin Upholstery, Stitching &amp; Dash Trim
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {INTERIOR_THEMES.map((theme) => {
                      const active = activeInterior === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => update({ interiorTheme: theme.id })}
                          className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                            active
                              ? 'bg-amber-500/15 border-amber-400 text-white'
                              : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="w-6 h-6 rounded-md border-2 shrink-0 flex items-center justify-center"
                              style={{
                                backgroundColor: theme.primaryHex,
                                borderColor: theme.stitchHex,
                              }}
                            >
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: theme.ambientHex }}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{theme.label}</div>
                              <div className="text-[10px] text-slate-400 capitalize">
                                {theme.inlayType} dash trim · LED cabin glow
                              </div>
                            </div>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Steering Wheel & Exhaust Systems */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-300 mb-2">Steering Wheel Style</h3>
                    <div className="space-y-1.5">
                      {STEERING_WHEEL_OPTIONS.map((sw) => (
                        <button
                          key={sw.id}
                          type="button"
                          onClick={() => update({ steeringWheelStyle: sw.id })}
                          className={`w-full px-2.5 py-2 rounded-lg border text-left text-xs ${
                            activeWheel === sw.id
                              ? 'bg-amber-500/15 border-amber-400 text-white'
                              : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <div className="font-semibold">{sw.label}</div>
                          <div className="text-[10px] text-slate-400">{sw.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-300 mb-2">Exhaust System</h3>
                    <div className="space-y-1.5">
                      {EXHAUST_OPTIONS.map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => {
                            update({ exhaustStyle: ex.id });
                            onRevEngine?.();
                          }}
                          className={`w-full px-2.5 py-2 rounded-lg border text-left text-xs ${
                            activeExhaust === ex.id
                              ? 'bg-amber-500/15 border-amber-400 text-white'
                              : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <div className="font-semibold">{ex.label}</div>
                          <div className="text-[10px] text-slate-400">{ex.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Brake Caliper Finish */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    Performance Brake Calipers (Cross-Drilled Rotors)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {CALIPER_COLOR_OPTIONS.map((cal) => (
                      <button
                        key={cal.id}
                        type="button"
                        onClick={() => update({ caliperColor: cal.id })}
                        className={`p-2 rounded-lg border flex items-center gap-2 text-[11px] font-semibold transition-colors ${
                          activeCaliper === cal.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: cal.hex }}
                        />
                        <span className="truncate">{cal.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div className="px-3 sm:px-4 py-2.5 bg-[#0b0e14] border-t border-white/10 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-400 truncate">
            Balance: <span className="font-mono-num text-amber-400 font-semibold">{UNLIMITED_MONEY_DISPLAY}</span> · Everything Free
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs sm:text-sm shrink-0 transition-colors"
          >
            Drive Now
          </button>
        </div>
      </div>

      {/* Right Live 3D Showroom Floating Panel Controls */}
      <div className="pointer-events-auto self-end flex flex-wrap items-center justify-end gap-1.5 bg-[#0b0e14]/90 border border-white/15 rounded-xl p-2 shadow-2xl">
        <button
          type="button"
          onClick={() => onToggleDoor('left')}
          className={`px-2 py-1 text-[11px] rounded border transition-colors ${
            doors.left ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold' : 'bg-slate-900 text-slate-200 border-white/10'
          }`}
        >
          L Door
        </button>
        <button
          type="button"
          onClick={() => onToggleDoor('right')}
          className={`px-2 py-1 text-[11px] rounded border transition-colors ${
            doors.right ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold' : 'bg-slate-900 text-slate-200 border-white/10'
          }`}
        >
          R Door
        </button>
        <button
          type="button"
          onClick={() => onToggleDoor('trunk')}
          className={`px-2 py-1 text-[11px] rounded border transition-colors ${
            doors.trunk ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold' : 'bg-slate-900 text-slate-200 border-white/10'
          }`}
        >
          Back Door
        </button>
        <button
          type="button"
          onClick={() => onToggleDoor('hood')}
          className={`px-2 py-1 text-[11px] rounded border transition-colors ${
            doors.hood ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold' : 'bg-slate-900 text-slate-200 border-white/10'
          }`}
        >
          Hood
        </button>
        <button
          type="button"
          onClick={() => onSetAllDoors(!(doors.left && doors.right && doors.trunk && doors.hood))}
          className="px-2 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 flex items-center gap-1"
        >
          <DoorOpen className="w-3.5 h-3.5" />
          <span>All</span>
        </button>
      </div>
    </div>
  );
}
