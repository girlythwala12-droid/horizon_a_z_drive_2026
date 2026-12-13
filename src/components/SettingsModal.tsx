import { Cog, Compass, Sun, Users, Volume2, VolumeX, X } from 'lucide-react';
import type { GameSettings, PlayMode, SteeringMode, TransmissionMode } from '../types/game';

interface SettingsModalProps {
  settings: GameSettings;
  playMode: PlayMode;
  playerName: string;
  roomCode: string;
  tiltStatus: string;
  onUpdateSettings: (next: GameSettings) => void;
  onChangePlayMode: (mode: PlayMode) => void;
  onChangePlayerName: (name: string) => void;
  onChangeRoomCode: (room: string) => void;
  onEnableTiltSensor: () => void;
  onCalibrateTilt: () => void;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  playMode,
  playerName,
  roomCode,
  tiltStatus,
  onUpdateSettings,
  onChangePlayMode,
  onChangePlayerName,
  onChangeRoomCode,
  onEnableTiltSensor,
  onCalibrateTilt,
  onClose,
}: SettingsModalProps) {
  const setTransmission = (transmission: TransmissionMode) =>
    onUpdateSettings({ ...settings, transmission });

  const setSteering = (steeringMode: SteeringMode) => {
    onUpdateSettings({ ...settings, steeringMode });
    if (steeringMode === 'tilt') {
      onEnableTiltSensor();
    }
  };

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="w-full max-w-2xl max-h-[94%] bg-[#0f141e] border border-white/15 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#0b0e14] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <Cog className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              Driving &amp; Game Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 flex-1 overflow-y-auto modal-scroll">
          {/* Transmission: Automatic vs Manual Gear */}
          <div>
            <h3 className="text-xs font-semibold text-slate-300 mb-2">
              Gear Transmission
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTransmission('automatic')}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  settings.transmission === 'automatic'
                    ? 'bg-amber-500/15 border-amber-400 text-white'
                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="font-display font-bold text-sm">Automatic Gear</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  P · R · N · D auto-shifting for effortless cruising
                </div>
              </button>
              <button
                type="button"
                onClick={() => setTransmission('manual')}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  settings.transmission === 'manual'
                    ? 'bg-amber-500/15 border-amber-400 text-white'
                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="font-display font-bold text-sm">Manual Gear + Clutch</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  R · N · 1–6 shifting with full Clutch pedal control
                </div>
              </button>
            </div>
          </div>

          {/* Steering Mode: Steering Wheel, Arrows, Tilt */}
          <div>
            <h3 className="text-xs font-semibold text-slate-300 mb-2">
              Steering Controls
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'wheel', label: 'Round Steering Wheel', desc: 'Touch & drag in a circle to steer' },
                  { id: 'tilt', label: 'Tilt Sensor', desc: 'Gyroscope tilt steering (mobile)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSteering(opt.id)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    settings.steeringMode === opt.id
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div className="font-display font-bold text-sm">{opt.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>

            {settings.steeringMode === 'tilt' && (
              <div className="mt-2.5 p-3 rounded-lg bg-slate-900 border border-cyan-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>{tiltStatus}</span>
                </div>
                <button
                  type="button"
                  onClick={onCalibrateTilt}
                  className="px-3 py-1.5 rounded bg-cyan-500 text-slate-950 text-xs font-semibold shrink-0"
                >
                  Calibrate Zero
                </button>
              </div>
            )}
          </div>

          {/* Play Mode: Single Player vs Multiplayer */}
          <div>
            <h3 className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-400" />
              <span>Single Player or Multiplayer</span>
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangePlayMode('single')}
                className={`p-3 rounded-lg border text-left ${
                  playMode === 'single'
                    ? 'bg-emerald-500/15 border-emerald-400 text-white'
                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="font-display font-bold text-sm">Single Player</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Open world with AI cruising traffic &amp; parked cars
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChangePlayMode('multiplayer')}
                className={`p-3 rounded-lg border text-left ${
                  playMode === 'multiplayer'
                    ? 'bg-emerald-500/15 border-emerald-400 text-white'
                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="font-display font-bold text-sm">Multiplayer</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Live WebSocket lobby with other drivers
                </div>
              </button>
            </div>

            {playMode === 'multiplayer' && (
              <div className="grid grid-cols-2 gap-3 mt-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Driver Name</label>
                  <input
                    type="text"
                    value={playerName}
                    maxLength={14}
                    onChange={(e) => onChangePlayerName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Lobby Room</label>
                  <input
                    type="text"
                    value={roomCode}
                    maxLength={12}
                    onChange={(e) => onChangeRoomCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-xs text-white font-mono-num focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Environment & Sound */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  soundEnabled: !settings.soundEnabled,
                })
              }
              className="p-3 rounded-lg border border-white/10 bg-slate-900/70 hover:bg-slate-800 flex items-center justify-between text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
                <span>Engine &amp; Effects Sound</span>
              </span>
              <span className="text-slate-400">
                {settings.soundEnabled ? 'On' : 'Muted'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  timeOfDay: settings.timeOfDay === 'day' ? 'sunset' : 'day',
                })
              }
              className="p-3 rounded-lg border border-white/10 bg-slate-900/70 hover:bg-slate-800 flex items-center justify-between text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-400" />
                <span>Sky Lighting</span>
              </span>
              <span className="text-slate-400 capitalize">{settings.timeOfDay}</span>
            </button>
          </div>

          {/* Keyboard Quick Reference */}
          <div className="p-3 rounded-lg bg-[#0b0e14] border border-white/10 text-xs text-slate-400">
            <span className="font-semibold text-slate-200">Keyboard Shortcuts:</span>{' '}
            W/S or Up/Down = Accelerate/Brake · A/D or Left/Right = Steer · Shift = Clutch · Space = Handbrake · B = Handbrake Lock · P = Self Drive · L = Headlights · J/K/H = Indicators · E/Q = Shift Gear · C = Camera · G = Menu Garage · M = Map
          </div>
        </div>

        <div className="px-5 py-3 bg-[#0b0e14] border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm"
          >
            Back to Road
          </button>
        </div>
      </div>
    </div>
  );
}
