import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Cog,
  Compass,
  Cpu,
  DoorOpen,
  Eye,
  Flame,
  Footprints,
  Home,
  Lightbulb,
  Lock,
  Map as MapIcon,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Navigation,
  ParkingSquare,
  Send,
  Users,
  Warehouse,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { UNLIMITED_MONEY_DISPLAY } from '../data/carsAZ';
import type {
  CameraView,
  CarSpec,
  ChatMessage,
  DoorState,
  GameSettings,
  IndicatorMode,
  PlayerControlMode,
  PlayMode,
  RemotePlayerData,
  SceneLocationMode,
  TelemetryState,
  VehicleLightState,
  WalkCameraMode,
  WorldPlace,
} from '../types/game';
import { MiniMapRadar } from './MiniMapRadar';

interface DrivingControlsHUDProps {
  car: CarSpec;
  telemetry: TelemetryState;
  settings: GameSettings;
  doors: DoorState;
  lights: VehicleLightState;
  handbrakeLocked: boolean;
  playMode: PlayMode;
  sceneMode: SceneLocationMode;
  playerMode: PlayerControlMode;
  walkCamMode: WalkCameraMode;
  walkCrouchLocked: boolean;
  mpConnected: boolean;
  remotePlayers: RemotePlayerData[];
  ownedPlaceIds: Set<string>;
  waypoint: WorldPlace | null;
  autoGearMode: 'P' | 'R' | 'N' | 'D';
  selfDrive: boolean;
  chatMessages: ChatMessage[];
  chatOpen: boolean;
  unreadChatCount: number;
  roomCode: string;
  playerId: string;
  isRotatedPortrait?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onToggleSelfDrive: () => void;
  onControlInput: (patch: {
    throttle?: number;
    brake?: number;
    clutch?: number;
    steer?: number;
    handbrake?: boolean;
  }) => void;
  onWalkInput: (patch: {
    moveForward?: number;
    moveRight?: number;
    sprint?: boolean;
    jump?: boolean;
    crouch?: boolean;
    dash?: boolean;
    lookYawDelta?: number;
    lookPitchDelta?: number;
  }) => void;
  onEnterExitCar: () => void;
  onEnterCity: () => void;
  onOpenOutsideGarage: () => void;
  onToggleChat: () => void;
  onSendChat: (text: string) => void;
  onToggleHandbrake: () => void;
  onCycleHeadlights: () => void;
  onToggleIndicator: (mode: Exclude<IndicatorMode, 'off'>) => void;
  onShiftManual: (dir: 1 | -1) => void;
  onSetAutoGear: (mode: 'P' | 'R' | 'N' | 'D') => void;
  onCycleCamera: () => void;
  onCycleWalkCam: () => void;
  onCenterWalkCam: () => void;
  onToggleWalkCrouch: () => void;
  onSetCamera: (cam: CameraView) => void;
  onToggleDoor: (door: keyof DoorState) => void;
  onSetAllDoors: (open: boolean) => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenSettings: () => void;
  onTogglePlayMode: () => void;
  onBuyPlace: (place: WorldPlace) => void;
  onClearWaypoint: () => void;
}

const CAMERA_LABELS: Record<CameraView, string> = {
  chase: 'Outside',
  far: 'Far Chase',
  interior: 'Inside',
  hood: 'Hood',
  orbit: 'Orbit',
};

const WALK_CAM_LABELS: Record<WalkCameraMode, string> = {
  third_person: '3rd Person',
  shoulder: 'Shoulder',
  first_person: '1st Person',
};

export const DrivingControlsHUD = memo(function DrivingControlsHUD({
  car,
  telemetry,
  settings,
  doors,
  lights,
  handbrakeLocked,
  playMode,
  sceneMode,
  playerMode,
  walkCamMode,
  walkCrouchLocked,
  mpConnected,
  remotePlayers,
  ownedPlaceIds,
  waypoint,
  autoGearMode,
  selfDrive,
  chatMessages,
  chatOpen,
  unreadChatCount,
  roomCode,
  playerId,
  isRotatedPortrait = false,
  isFullscreen = false,
  onToggleFullscreen,
  onToggleSelfDrive,
  onControlInput,
  onWalkInput,
  onEnterExitCar,
  onEnterCity,
  onOpenOutsideGarage,
  onToggleChat,
  onSendChat,
  onToggleHandbrake,
  onCycleHeadlights,
  onToggleIndicator,
  onShiftManual,
  onSetAutoGear,
  onCycleCamera,
  onCycleWalkCam,
  onCenterWalkCam,
  onToggleWalkCrouch,
  onSetCamera,
  onToggleDoor,
  onSetAllDoors,
  onOpenGarage,
  onOpenMap,
  onOpenSettings,
  onTogglePlayMode,
  onBuyPlace,
  onClearWaypoint,
}: DrivingControlsHUDProps) {
  const [doorsOpenMenu, setDoorsOpenMenu] = useState(false);
  const [cameraOpenMenu, setCameraOpenMenu] = useState(false);
  const [blinkOn, setBlinkOn] = useState(false);
  const [isWheelDragging, setIsWheelDragging] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [autoSprintActive, setAutoSprintActive] = useState(false);
  const [walkSprintLocked, setWalkSprintLocked] = useState(false);
  const [driftHandbrakeHeld, setDriftHandbrakeHeld] = useState(false);
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickKnobRef = useRef<HTMLDivElement | null>(null);
  const lookPadRef = useRef<HTMLDivElement | null>(null);
  const lookKnobRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const wheelDragging = useRef(false);
  const stickDragging = useRef(false);
  const lookPadDragging = useRef(false);
  const autoSprintRef = useRef(false);
  const wheelLastAngleRef = useRef<number | null>(null);
  const wheelDragDegRef = useRef(0);

  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatOpen, chatMessages.length]);

  useEffect(() => {
    if (lights.indicators === 'off') {
      setBlinkOn(false);
      return;
    }
    setBlinkOn(true);
    const id = window.setInterval(() => setBlinkOn((b) => !b), 420);
    return () => window.clearInterval(id);
  }, [lights.indicators]);

  const leftBlinking =
    (lights.indicators === 'left' || lights.indicators === 'hazard') && blinkOn;
  const rightBlinking =
    (lights.indicators === 'right' || lights.indicators === 'hazard') && blinkOn;

  const { ownedBusinesses, ownedHouses } = useMemo(() => {
    let biz = 0;
    let houses = 0;
    ownedPlaceIds.forEach((id) => {
      if (id.startsWith('biz_')) biz++;
      else if (id.startsWith('house_')) houses++;
    });
    return { ownedBusinesses: biz, ownedHouses: houses };
  }, [ownedPlaceIds]);

  const rpmPct = Math.min(100, Math.round((telemetry.rpm / 8200) * 100));

  const waypointDistance = waypoint
    ? Math.round(Math.hypot(waypoint.padX - telemetry.playerX, waypoint.padZ - telemetry.playerZ))
    : null;

  const MAX_WHEEL_DEG = 165;

  const wrapAngleRad = (a: number) => {
    let out = a;
    while (out > Math.PI) out -= Math.PI * 2;
    while (out < -Math.PI) out += Math.PI * 2;
    return out;
  };

  // True circular touch/drag around the steering wheel center (works cleanly at any angle & on rotated mobile)
  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = wheelRef.current;
    if (!el) return;
    wheelDragging.current = true;
    setIsWheelDragging(true);
    el.style.transition = 'none';
    el.style.transform = `rotate(${wheelDragDegRef.current}deg)`;
    el.setPointerCapture(e.pointerId);

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    wheelLastAngleRef.current = Math.hypot(dx, dy) >= 8 ? Math.atan2(dy, dx) : null;
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelDragging.current || !wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    if (Math.hypot(dx, dy) < 8) return;

    const angle = Math.atan2(dy, dx);
    if (wheelLastAngleRef.current === null) {
      wheelLastAngleRef.current = angle;
      return;
    }

    const deltaRad = wrapAngleRad(angle - wheelLastAngleRef.current);
    wheelLastAngleRef.current = angle;

    const nextDeg = Math.max(
      -MAX_WHEEL_DEG,
      Math.min(MAX_WHEEL_DEG, wheelDragDegRef.current + (deltaRad * 180) / Math.PI)
    );
    wheelDragDegRef.current = nextDeg;
    wheelRef.current.style.transform = `rotate(${nextDeg}deg)`;
    // Clockwise drag (+deg) = turn right (steer < 0); counter-clockwise drag (-deg) = turn left (steer > 0)
    onControlInput({ steer: -nextDeg / MAX_WHEEL_DEG });
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelDragging.current) return;
    wheelDragging.current = false;
    setIsWheelDragging(false);
    wheelLastAngleRef.current = null;
    wheelDragDegRef.current = 0;
    if (wheelRef.current) {
      wheelRef.current.style.transition = '';
      wheelRef.current.style.transform = 'rotate(0deg)';
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onControlInput({ steer: 0 });
  };

  const updateWalkStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = (isRotatedPortrait ? rect.height : rect.width) * 0.38 || 44;
    const rawScreenX = clientX - cx;
    const rawScreenY = clientY - cy;
    // When stage is CSS-rotated +90deg clockwise in portrait viewport, map screen coords back to local UI axes
    const rawX = isRotatedPortrait ? rawScreenY : rawScreenX;
    const rawY = isRotatedPortrait ? -rawScreenX : rawScreenY;
    const dist = Math.hypot(rawX, rawY);
    const scale = dist > maxR ? maxR / dist : 1;
    const ox = rawX * scale;
    const oy = rawY * scale;
    const normDist = Math.min(1, dist / maxR);
    const deadzone = 0.08;
    const activeFactor = normDist > deadzone ? (normDist - deadzone) / (1 - deadzone) : 0;
    const dirX = dist > 0.001 ? rawX / dist : 0;
    const dirY = dist > 0.001 ? rawY / dist : 0;
    const isOuterSprint = normDist > 0.84;
    if (stickKnobRef.current) {
      stickKnobRef.current.style.transform = `translate(${ox}px, ${oy}px)`;
    }
    if (autoSprintRef.current !== isOuterSprint) {
      autoSprintRef.current = isOuterSprint;
      setAutoSprintActive(isOuterSprint);
    }
    onWalkInput({
      moveForward: -dirY * activeFactor,
      moveRight: dirX * activeFactor,
      sprint: isOuterSprint || walkSprintLocked,
    });
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stickDragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateWalkStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickDragging.current) return;
    updateWalkStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickDragging.current) return;
    stickDragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (stickKnobRef.current) {
      stickKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    if (autoSprintRef.current) {
      autoSprintRef.current = false;
      setAutoSprintActive(false);
    }
    onWalkInput({ moveForward: 0, moveRight: 0, sprint: walkSprintLocked });
  };

  const updateLookPad = (clientX: number, clientY: number) => {
    const el = lookPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = (isRotatedPortrait ? rect.height : rect.width) * 0.38 || 28;
    const rawScreenX = clientX - cx;
    const rawScreenY = clientY - cy;
    const rawX = isRotatedPortrait ? rawScreenY : rawScreenX;
    const rawY = isRotatedPortrait ? -rawScreenX : rawScreenY;
    const dist = Math.hypot(rawX, rawY);
    const scale = dist > maxR ? maxR / dist : 1;
    const ox = rawX * scale;
    const oy = rawY * scale;
    if (lookKnobRef.current) {
      lookKnobRef.current.style.transform = `translate(${ox}px, ${oy}px)`;
    }
    onWalkInput({
      lookYawDelta: -(ox / maxR) * 1.15,
      lookPitchDelta: (oy / maxR) * 0.85,
    });
  };

  const handleLookPadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    lookPadDragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateLookPad(e.clientX, e.clientY);
  };

  const handleLookPadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookPadDragging.current) return;
    updateLookPad(e.clientX, e.clientY);
  };

  const handleLookPadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookPadDragging.current) return;
    lookPadDragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (lookKnobRef.current) {
      lookKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    onWalkInput({ lookYawDelta: 0, lookPitchDelta: 0 });
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  const nearbyPlace = telemetry.nearbyPlace;
  const insidePlace = telemetry.insidePlace;
  const nearbyOwned = nearbyPlace ? ownedPlaceIds.has(nearbyPlace.id) : false;

  const clutchPressed = telemetry.clutch > 0.2;
  const brakePressed = telemetry.brake > 0.2;
  const gasPressed = telemetry.throttle > 0.2;

  return (
    <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-1.5 sm:p-3">
      {/* TOP BAR (strictly single horizontal row — never wraps up and down) */}
      <div className="flex flex-nowrap items-start justify-between gap-1.5 sm:gap-2">
        {/* Left: Car Identity + Unlimited Money + Owned Stats */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 bg-[#0b0e14]/90 border border-white/15 rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 shadow-lg min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 pr-1.5 sm:pr-2 border-r border-white/10 min-w-0">
            <span className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-amber-500 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
              {car.letter}
            </span>
            <div className="leading-tight min-w-0">
              <div className="font-display text-[11px] sm:text-xs font-bold text-white whitespace-nowrap truncate max-w-[78px] sm:max-w-[130px]">
                {car.brand} {car.name}
              </div>
              <div className="text-[9px] sm:text-[10px] text-slate-400 whitespace-nowrap">
                {ownedBusinesses} Biz · {ownedHouses} Houses
              </div>
            </div>
          </div>

          <div
            className="text-amber-400 font-mono-num text-[10px] sm:text-xs font-bold px-0.5 whitespace-nowrap"
            title="Unlimited Money Balance"
          >
            {UNLIMITED_MONEY_DISPLAY}
          </div>
        </div>

        {/* Center Waypoint Banner (if active) */}
        {waypoint && waypointDistance !== null && (
          <div className="pointer-events-auto hidden xl:flex items-center gap-2 bg-[#0b0e14]/90 border border-cyan-400/50 rounded-lg px-2.5 py-1 text-xs shadow-lg shrink-0">
            <Navigation className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="font-semibold text-white whitespace-nowrap">{waypoint.name}</span>
            <span className="font-mono-num text-cyan-300">{waypointDistance}m</span>
            <button
              type="button"
              onClick={onClearWaypoint}
              className="text-slate-400 hover:text-white ml-1 text-[11px]"
            >
              Clear
            </button>
          </div>
        )}

        {/* Right: Quick Action Buttons */}
        <div className="pointer-events-auto flex flex-nowrap items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Enter City / Outside Garage Scene Switcher */}
          {sceneMode === 'outside_garage' ? (
            <button
              type="button"
              onClick={onEnterCity}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] sm:text-xs font-bold whitespace-nowrap shadow-lg"
              title="Drive out into the Open City World"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Enter City</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenOutsideGarage}
              className="flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg bg-[#0b0e14]/90 border border-amber-400/50 text-amber-300 hover:bg-slate-800 text-[10px] sm:text-xs font-bold whitespace-nowrap"
              title="Go to the Outside Showroom Garage"
            >
              <Warehouse className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Outside Garage</span>
            </button>
          )}

          {/* Get Out / Get In Car Button */}
          <button
            type="button"
            onClick={onEnterExitCar}
            className={`flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
              playerMode === 'walking'
                ? telemetry.nearbyCarLabel
                  ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-lg'
                  : 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                : 'bg-[#0b0e14]/90 border-white/15 text-slate-200 hover:bg-slate-800'
            }`}
            title="Get Out / Get In Car (F)"
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>
              {playerMode === 'driving'
                ? 'Get Out (F)'
                : telemetry.nearbyCarLabel
                  ? 'Get In (F)'
                  : 'On Foot'}
            </span>
          </button>

          {/* Online Chat Toggle */}
          <button
            type="button"
            onClick={onToggleChat}
            className={`relative flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
              chatOpen
                ? 'bg-cyan-500 border-cyan-300 text-slate-950 font-bold'
                : 'bg-[#0b0e14]/90 border-white/15 text-slate-200 hover:bg-slate-800'
            }`}
            title="Online Room Chat (T)"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chat</span>
            {unreadChatCount > 0 && !chatOpen && (
              <span className="px-1 py-0.2 rounded bg-amber-500 text-slate-950 text-[9px] font-bold">
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* Self-Drive Autopilot Toggle (City Driving) */}
          {sceneMode === 'city' && playerMode === 'driving' && (
            <button
              type="button"
              onClick={onToggleSelfDrive}
              className={`flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
                selfDrive
                  ? 'bg-cyan-500 border-cyan-300 text-slate-950 shadow-lg'
                  : 'bg-[#0b0e14]/90 border-white/15 text-slate-200 hover:bg-slate-800'
              }`}
              title="Toggle Autonomous Self-Drive Mode (P)"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{selfDrive ? 'Self Drive ON' : 'Self Drive'}</span>
            </button>
          )}

          {/* Play Mode Toggle */}
          <button
            type="button"
            onClick={onTogglePlayMode}
            className={`flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
              playMode === 'multiplayer'
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-[#0b0e14]/90 border-white/15 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              {playMode === 'multiplayer'
                ? `MP (${mpConnected ? remotePlayers.length + 1 : 'Connecting'})`
                : 'Single'}
            </span>
          </button>

          {/* Camera Switcher (Driving Views vs Walking 3rd / Shoulder / 1st Person) */}
          <div className="relative">
            {playerMode === 'walking' ? (
              <button
                type="button"
                onClick={onCycleWalkCam}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                title="Cycle Walking Camera (C)"
              >
                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                <span>{WALK_CAM_LABELS[walkCamMode]}</span>
              </button>
            ) : (
              <>
                <div className="flex">
                  <button
                    type="button"
                    onClick={onCycleCamera}
                    className="flex items-center gap-1 px-2 py-1.5 rounded-l-lg bg-[#0b0e14]/90 border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                    title="Cycle Camera View (C)"
                  >
                    <Camera className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{CAMERA_LABELS[settings.cameraView]}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraOpenMenu((v) => !v);
                      setDoorsOpenMenu(false);
                    }}
                    className="px-1 py-1.5 rounded-r-lg bg-[#0b0e14]/90 border-y border-r border-white/15 text-slate-300 hover:bg-slate-800"
                    aria-label="Choose Camera View"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {cameraOpenMenu && (
                  <div className="absolute right-0 mt-1.5 w-36 bg-[#0b0e14] border border-white/15 rounded-lg p-1 shadow-xl z-30">
                    {(Object.keys(CAMERA_LABELS) as CameraView[]).map((cam) => (
                      <button
                        key={cam}
                        type="button"
                        onClick={() => {
                          onSetCamera(cam);
                          setCameraOpenMenu(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-medium ${
                          settings.cameraView === cam
                            ? 'bg-cyan-500 text-slate-950 font-semibold'
                            : 'text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        {CAMERA_LABELS[cam]} View
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Doors & Big Back Door Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDoorsOpenMenu((v) => !v);
                setCameraOpenMenu(false);
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <DoorOpen className="w-3.5 h-3.5 text-amber-400" />
              <span>Doors</span>
            </button>

            {doorsOpenMenu && (
              <div className="absolute right-0 mt-1.5 w-48 bg-[#0b0e14] border border-white/15 rounded-lg p-2 shadow-xl space-y-1.5 z-30">
                <div className="text-[11px] font-semibold text-slate-400 px-1">
                  Open / Close Car Panels
                </div>
                {(
                  [
                    { key: 'left', label: 'Left Door (1)' },
                    { key: 'right', label: 'Right Door (2)' },
                    { key: 'trunk', label: 'Back Big Door (3)' },
                    { key: 'hood', label: 'Front Hood (4)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onToggleDoor(item.key)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
                      doors[item.key]
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-900 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span>{doors[item.key] ? 'Open' : 'Closed'}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    onSetAllDoors(!(doors.left && doors.right && doors.trunk && doors.hood))
                  }
                  className="w-full py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                >
                  {doors.left && doors.right && doors.trunk && doors.hood
                    ? 'Close All'
                    : 'Open All'}
                </button>
              </div>
            )}
          </div>

          {/* Menu Garage & Tuning */}
          <button
            type="button"
            onClick={onOpenGarage}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] sm:text-xs font-bold whitespace-nowrap shadow-lg"
          >
            <Car className="w-3.5 h-3.5" />
            <span>Menu Garage</span>
          </button>

          {/* Map */}
          <button
            type="button"
            onClick={onOpenMap}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <MapIcon className="w-3.5 h-3.5 text-cyan-400" />
            <span>Map</span>
          </button>

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Cog className="w-3.5 h-3.5 text-slate-300" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {/* Fullscreen Landscape Toggle */}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="flex items-center justify-center p-1.5 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-slate-200 hover:bg-slate-800"
              title="Toggle Fullscreen Landscape"
              aria-label="Toggle Fullscreen Landscape"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-slate-300" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* ONLINE ROOM CHAT DRAWER (Live WebSocket Chat) */}
      {chatOpen && (
        <div className="pointer-events-auto absolute top-14 left-2 sm:left-3 z-30 w-72 sm:w-80 bg-[#0b0e14]/95 border border-white/20 rounded-xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-slate-900/70">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-display text-xs font-bold text-white">
                Online Chat · {roomCode}
              </span>
              <span
                className={`text-[10px] font-semibold ${
                  mpConnected ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {mpConnected ? 'Live' : 'Connecting...'}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleChat}
              className="text-slate-400 hover:text-white p-0.5"
              aria-label="Close Chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            ref={chatScrollRef}
            className="modal-scroll h-40 overflow-y-auto px-2.5 py-2 space-y-1.5 text-xs"
          >
            {chatMessages.length === 0 ? (
              <div className="text-slate-400 text-[11px] py-6 text-center">
                No messages yet. Say hello to drivers online in room {roomCode}!
              </div>
            ) : (
              chatMessages.map((msg) => {
                const isMe = msg.id === playerId;
                return (
                  <div
                    key={msg.msgId}
                    className={`px-2 py-1 rounded-lg ${
                      isMe ? 'bg-cyan-500/15 border border-cyan-400/30' : 'bg-slate-800/70'
                    }`}
                  >
                    <span
                      className={`font-bold mr-1.5 ${
                        isMe ? 'text-cyan-300' : 'text-amber-400'
                      }`}
                    >
                      {msg.name}:
                    </span>
                    <span className="text-slate-100 break-words">{msg.text}</span>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSubmitChat} className="flex items-center gap-1.5 p-2 border-t border-white/10">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={140}
              placeholder="Message room..."
              className="flex-1 bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* CENTER-TOP CONTEXTUAL PROMPTS */}
      <div className="flex flex-col items-center gap-1.5 pointer-events-none">
        {telemetry.policeChasing && sceneMode === 'city' && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-red-600/95 via-[#0b0e14]/95 to-blue-600/95 border border-red-400/80 shadow-2xl animate-pulse">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="text-center">
              <div className="font-display text-xs sm:text-sm font-black tracking-wide text-white uppercase">
                POLICE PURSUIT · {telemetry.policeReason || 'Speeding / Collision'}
              </div>
              <div className="text-[10px] text-slate-200 font-medium">
                Stop beside a police car to pull over, or outrun them (&gt;125m)
              </div>
            </div>
          </div>
        )}

        {sceneMode === 'outside_garage' && playerMode === 'walking' && !telemetry.nearbyCarLabel && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-1.5 rounded-lg bg-[#0b0e14]/95 border border-amber-400/50 text-xs shadow-lg">
            <Warehouse className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-slate-100 font-medium">
              Outside Showroom Garage · Walk up to any car & press <strong className="text-amber-400">F</strong> to drive it
            </span>
          </div>
        )}

        {telemetry.nearbyCarLabel && playerMode === 'walking' && (
          <button
            type="button"
            onClick={onEnterExitCar}
            className="pointer-events-auto flex items-center gap-2 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs sm:text-sm shadow-xl"
          >
            <Car className="w-4 h-4" />
            <span>Get In {telemetry.nearbyCarLabel} (F)</span>
          </button>
        )}

        {selfDrive && sceneMode === 'city' && playerMode === 'driving' && (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-1 rounded-lg bg-[#0b0e14]/95 border border-cyan-400/60 text-xs shadow-lg">
            <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="font-display font-bold text-cyan-300 whitespace-nowrap">
              {waypoint
                ? `Self Drive → ${waypoint.name}${waypointDistance !== null ? ` (${waypointDistance}m)` : ''}`
                : 'Self Drive · Cruising City Streets'}
            </span>
            <button
              type="button"
              onClick={onToggleSelfDrive}
              className="px-2 py-0.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-[10px] whitespace-nowrap"
            >
              Take Control
            </button>
          </div>
        )}

        {telemetry.isParkedCleanly && playerMode === 'driving' && (
          <div className="flex items-center gap-2 px-3.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-display font-bold text-xs sm:text-sm shadow-lg">
            <ParkingSquare className="w-4 h-4" />
            <span>Parked Cleanly in Open Space</span>
          </div>
        )}

        {insidePlace ? (
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-[#0b0e14]/95 border border-emerald-400/50 shadow-xl">
            <Home className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="font-display text-xs sm:text-sm font-bold text-white">
                Inside {insidePlace.name} · Free Entry
              </div>
              <div className="text-[10px] text-slate-400">
                {insidePlace.subtitle}
                {ownedPlaceIds.has(insidePlace.id) ? ' · Owned by You' : ''}
              </div>
            </div>
            {!ownedPlaceIds.has(insidePlace.id) && (
              <button
                type="button"
                onClick={() => onBuyPlace(insidePlace)}
                className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap"
              >
                Buy (Unlimited)
              </button>
            )}
          </div>
        ) : (
          nearbyPlace && (
            <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0b0e14]/95 border border-white/20 shadow-xl">
              <div className="text-amber-400">
                {nearbyPlace.type === 'business' ? (
                  <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : nearbyPlace.type === 'house' ? (
                  <Home className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : nearbyPlace.type === 'garage' ? (
                  <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : nearbyPlace.type === 'landmark' ? (
                  <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-pink-400" />
                ) : (
                  <ParkingSquare className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </div>
              <div>
                <div className="font-display text-xs sm:text-sm font-bold text-white">
                  {nearbyPlace.name}
                </div>
                <div className="text-[10px] sm:text-xs text-slate-400">
                  {nearbyPlace.subtitle}
                  {(nearbyPlace.type === 'house' || nearbyPlace.type === 'business')
                    ? ' · Free to walk inside'
                    : ''}
                  {nearbyOwned ? ' · Owned by You' : ''}
                </div>
              </div>
              {nearbyPlace.type === 'garage' && (
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                >
                  Open Tuning
                </button>
              )}
              {(nearbyPlace.type === 'business' || nearbyPlace.type === 'house') &&
                !nearbyOwned && (
                  <button
                    type="button"
                    onClick={() => onBuyPlace(nearbyPlace)}
                    className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap"
                  >
                    Buy {nearbyPlace.type === 'house' ? 'House' : 'Business'} (Unlimited)
                  </button>
                )}
            </div>
          )
        )}
      </div>

      {/* BOTTOM HUD (UPGRADED ON-FOOT WALKING CONTROLS vs DRIVING COCKPIT HUD) */}
      {playerMode === 'walking' ? (
        <div className="flex items-end justify-between gap-2 sm:gap-3">
          {/* Bottom-Left: Minimap + Precision Analog Stick with Auto-Sprint Outer Ring & Live Walk Telemetry */}
          <div className="flex items-end gap-2.5 sm:gap-3 pointer-events-auto">
            {sceneMode === 'city' && (
              <div className="hidden sm:block">
                <MiniMapRadar
                  playerX={telemetry.playerX}
                  playerZ={telemetry.playerZ}
                  playerRotY={telemetry.playerRotY}
                  ownedPlaceIds={ownedPlaceIds}
                  waypoint={waypoint}
                  remotePlayers={remotePlayers}
                  onOpenFullMap={onOpenMap}
                />
              </div>
            )}

            <div className="flex flex-col items-center gap-1 select-none">
              <div
                ref={stickRef}
                onPointerDown={handleStickDown}
                onPointerMove={handleStickMove}
                onPointerUp={handleStickUp}
                onPointerCancel={handleStickUp}
                onLostPointerCapture={handleStickUp}
                className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-[#0b0e14]/88 border-2 touch-none flex items-center justify-center shadow-2xl cursor-grab active:cursor-grabbing transition-colors ${
                  autoSprintActive || telemetry.walkSprint
                    ? 'border-amber-400'
                    : 'border-white/25'
                }`}
                title="Drag to walk · Push to outer edge to Auto-Sprint (or use WASD + Shift)"
              >
                {/* Outer Auto-Sprint Boundary Ring */}
                <div
                  className={`absolute inset-2.5 rounded-full border border-dashed pointer-events-none ${
                    autoSprintActive ? 'border-amber-400/90' : 'border-white/15'
                  }`}
                />
                {/* Directional Crosshair Ticks */}
                <span className="absolute top-1.5 text-[8px] font-bold text-slate-500 pointer-events-none">
                  W
                </span>
                <span className="absolute bottom-1.5 text-[8px] font-bold text-slate-500 pointer-events-none">
                  S
                </span>
                <span className="absolute left-2 text-[8px] font-bold text-slate-500 pointer-events-none">
                  A
                </span>
                <span className="absolute right-2 text-[8px] font-bold text-slate-500 pointer-events-none">
                  D
                </span>

                <div className="w-12 h-12 rounded-full border border-white/10 pointer-events-none" />
                <div
                  ref={stickKnobRef}
                  className={`absolute w-12 h-12 rounded-full border-2 shadow-lg pointer-events-none ${
                    autoSprintActive
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 border-white'
                      : 'bg-gradient-to-b from-slate-200 to-slate-400 border-white'
                  }`}
                  style={{
                    transform: 'translate(0px, 0px)',
                  }}
                />
              </div>

              {/* Clean Live Foot Telemetry Readout */}
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num text-slate-200 bg-[#0b0e14]/90 border border-white/15 px-2.5 py-0.5 rounded">
                <span className="font-bold text-cyan-300">
                  {(telemetry.walkSpeedMps ?? 0).toFixed(1)} m/s
                </span>
                <span className="text-slate-500">·</span>
                <span
                  className={
                    telemetry.walkSprint
                      ? 'text-amber-400 font-bold'
                      : telemetry.walkCrouch
                        ? 'text-emerald-300 font-bold'
                        : telemetry.walkAirborne
                          ? 'text-cyan-300 font-bold'
                          : 'text-slate-400'
                  }
                >
                  {telemetry.walkAirborne
                    ? 'AIRBORNE'
                    : telemetry.walkCrouch
                      ? 'CROUCH'
                      : telemetry.walkSprint
                        ? 'SPRINT'
                        : 'WALK'}
                </span>
              </div>
            </div>
          </div>

          {/* Bottom-Right: Walk Camera Controls, 2D Look Pad, Crouch, Sprint Lock, Dash & Double Jump */}
          <div className="pointer-events-auto flex items-end gap-2 sm:gap-2.5 select-none">
            {telemetry.nearbyCarLabel && (
              <button
                type="button"
                onClick={onEnterExitCar}
                className="px-3.5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs sm:text-sm shadow-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <Car className="w-4 h-4" />
                <span>Drive Car</span>
              </button>
            )}

            {/* Quick Walk Camera + Center + 2D Touch Look Pad */}
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onCycleWalkCam}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[10px] font-bold text-cyan-300 hover:bg-slate-800 whitespace-nowrap"
                  title="Switch Walk Camera: 3rd Person / Shoulder / 1st Person (C)"
                >
                  <Eye className="w-3 h-3" />
                  <span>{WALK_CAM_LABELS[walkCamMode]}</span>
                </button>
                <button
                  type="button"
                  onClick={onCenterWalkCam}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0b0e14]/90 border border-white/15 text-[10px] font-bold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  title="Center Camera Behind Player (Q / R)"
                >
                  <Compass className="w-3 h-3 text-amber-400" />
                  <span>Center</span>
                </button>
              </div>

              {/* 2D Touch Look Pad */}
              <div
                ref={lookPadRef}
                onPointerDown={handleLookPadDown}
                onPointerMove={handleLookPadMove}
                onPointerUp={handleLookPadUp}
                onPointerCancel={handleLookPadUp}
                onLostPointerCapture={handleLookPadUp}
                className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-[#0b0e14]/88 border border-cyan-400/45 touch-none flex items-center justify-center shadow-lg cursor-grab active:cursor-grabbing"
                title="Drag pad to look around smoothly"
              >
                <div className="w-9 h-9 rounded-full border border-cyan-400/20 pointer-events-none" />
                <div
                  ref={lookKnobRef}
                  className="absolute w-7 h-7 rounded-full bg-cyan-400/85 border border-white shadow pointer-events-none"
                  style={{
                    transform: 'translate(0px, 0px)',
                  }}
                />
                <span className="absolute bottom-1 text-[8px] font-display font-bold text-cyan-300 pointer-events-none">
                  LOOK
                </span>
              </div>
            </div>

            {/* Crouch & Sprint Lock Toggles */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={onToggleWalkCrouch}
                className={`px-3 py-2 rounded-lg border font-display font-bold text-[11px] flex items-center justify-center gap-1 shadow transition-colors ${
                  walkCrouchLocked || telemetry.walkCrouch
                    ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                    : 'bg-[#0b0e14]/90 border-white/20 text-slate-200 hover:bg-slate-800'
                }`}
                title="Toggle Crouch (X or Left Ctrl)"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                <span>CROUCH</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !walkSprintLocked;
                  setWalkSprintLocked(next);
                  onWalkInput({ sprint: next || autoSprintRef.current });
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onWalkInput({ sprint: true });
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  onWalkInput({ sprint: walkSprintLocked || autoSprintRef.current });
                }}
                onPointerCancel={() => onWalkInput({ sprint: walkSprintLocked || autoSprintRef.current })}
                onLostPointerCapture={() => onWalkInput({ sprint: walkSprintLocked || autoSprintRef.current })}
                className={`px-3 py-2 rounded-lg border font-display font-bold text-[11px] shadow touch-none transition-colors ${
                  walkSprintLocked || telemetry.walkSprint
                    ? 'bg-amber-400 border-amber-200 text-slate-950'
                    : 'bg-[#0b0e14]/90 border-white/20 text-slate-200 hover:bg-slate-800'
                }`}
                title="Hold or Tap to Lock Sprint (Shift)"
              >
                {walkSprintLocked ? 'SPRINT ON' : 'SPRINT'}
              </button>
            </div>

            {/* Quick Dash + Double Jump */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onWalkInput({ dash: true });
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  onWalkInput({ dash: false });
                }}
                onPointerCancel={() => onWalkInput({ dash: false })}
                onLostPointerCapture={() => onWalkInput({ dash: false })}
                className={`px-4 py-2.5 rounded-xl border font-display font-bold text-xs flex items-center justify-center gap-1 shadow-lg touch-none transition-colors ${
                  telemetry.walkDashReady !== false
                    ? 'bg-cyan-500 hover:bg-cyan-400 border-cyan-200 text-slate-950'
                    : 'bg-slate-800/90 border-white/15 text-slate-400'
                }`}
                title="Quick Dash Burst (E or V)"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{telemetry.walkDashReady !== false ? 'DASH' : 'COOL'}</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onWalkInput({ jump: true });
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  onWalkInput({ jump: false });
                }}
                onPointerCancel={() => onWalkInput({ jump: false })}
                onLostPointerCapture={() => onWalkInput({ jump: false })}
                className="px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs sm:text-sm shadow-xl touch-none"
                title="Jump / Double Jump in mid-air (Space)"
              >
                JUMP · 2x
              </button>
            </div>
          </div>
        </div>
      ) : (
      <div className="flex items-end justify-between gap-2 sm:gap-3">
        {/* Bottom-Left: Minimap Radar + Lights/Indicators Strip + Realistic Steering Wheel */}
        <div className="flex items-end gap-2 sm:gap-2.5 pointer-events-auto">
          {sceneMode === 'city' && (
            <div className="hidden sm:block">
              <MiniMapRadar
                playerX={telemetry.playerX}
                playerZ={telemetry.playerZ}
                playerRotY={telemetry.playerRotY}
                ownedPlaceIds={ownedPlaceIds}
                waypoint={waypoint}
                remotePlayers={remotePlayers}
                onOpenFullMap={onOpenMap}
              />
            </div>
          )}

          <div className="flex flex-col items-start gap-1 select-none">
            {/* Compact Turn Indicators, Headlights & Drift Strip (on side above wheel) */}
            <div className="flex items-center gap-1 bg-[#0b0e14]/92 border border-white/15 rounded-lg px-1.5 py-1 shadow-lg">
              <button
                type="button"
                onClick={() => onToggleIndicator('left')}
                className={`px-1.5 py-1 rounded flex items-center justify-center transition-colors ${
                  leftBlinking
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : lights.indicators === 'left'
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                      : 'bg-slate-900/90 text-slate-400 hover:text-white'
                }`}
                title="Left Turn Indicator (J)"
                aria-label="Left Turn Indicator"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onToggleIndicator('hazard')}
                className={`px-1.5 py-1 rounded flex items-center gap-1 text-[10px] font-bold transition-colors ${
                  lights.indicators === 'hazard' && blinkOn
                    ? 'bg-rose-500 text-white'
                    : lights.indicators === 'hazard'
                      ? 'bg-rose-500/30 text-rose-300 border border-rose-400/50'
                      : 'bg-slate-900/90 text-slate-400 hover:text-rose-300'
                }`}
                title="Hazard Lights (H)"
                aria-label="Hazard Lights"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onToggleIndicator('right')}
                className={`px-1.5 py-1 rounded flex items-center justify-center transition-colors ${
                  rightBlinking
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : lights.indicators === 'right'
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                      : 'bg-slate-900/90 text-slate-400 hover:text-white'
                }`}
                title="Right Turn Indicator (K)"
                aria-label="Right Turn Indicator"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="w-px h-4 bg-white/15 mx-0.5" />

              <button
                type="button"
                onClick={onCycleHeadlights}
                className={`px-1.5 py-1 rounded flex items-center gap-1 text-[10px] font-display font-bold transition-colors ${
                  lights.headlights === 'high'
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : lights.headlights === 'low'
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                      : 'bg-slate-900/90 text-slate-400 hover:text-white'
                }`}
                title="Headlights: Off / Low / High Beam (L)"
                aria-label="Toggle Headlights"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>
                  {lights.headlights === 'high'
                    ? 'HIGH'
                    : lights.headlights === 'low'
                      ? 'LOW'
                      : 'OFF'}
                </span>
              </button>

              {(telemetry.handbrake || handbrakeLocked) && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-rose-300 text-[9px] font-display font-bold">
                  (P)
                </span>
              )}

              {telemetry.isDrifting && (
                <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/70 text-amber-300 text-[9px] font-display font-bold">
                  <Flame className="w-3 h-3" />
                  <span>DRIFT {telemetry.driftAngleDeg ?? 0}°</span>
                </span>
              )}

              {telemetry.exhaustFlame && (
                <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/30 border border-orange-400 text-orange-200 text-[9px] font-display font-bold">
                  <Flame className="w-3 h-3 text-orange-400" />
                  <span>PIPE FIRE!</span>
                </span>
              )}
            </div>

            {/* Real Round Black Leather & Silver-Center Steering Wheel (No Arrows) */}
            {settings.steeringMode !== 'tilt' && (
              <div
                ref={wheelRef}
                onPointerDown={handleWheelPointerDown}
                onPointerMove={handleWheelPointerMove}
                onPointerUp={handleWheelPointerUp}
                onPointerCancel={handleWheelPointerUp}
                onLostPointerCapture={handleWheelPointerUp}
                className="w-32 h-32 sm:w-38 sm:h-38 md:w-44 md:h-44 cursor-grab active:cursor-grabbing touch-none drop-shadow-[0_10px_22px_rgba(0,0,0,0.85)]"
                style={{
                  transform: isWheelDragging ? undefined : `rotate(${-telemetry.steerAngle * 145}deg)`,
                  transition: isWheelDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                title="Touch and drag in a circle to steer"
              >
                <svg viewBox="0 0 140 140" className="w-full h-full">
                  <defs>
                    <linearGradient id="leatherRim" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#2f3540" />
                      <stop offset="40%" stopColor="#171a21" />
                      <stop offset="100%" stopColor="#090b0f" />
                    </linearGradient>
                    <linearGradient id="silverSpoke" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#f8fafc" />
                      <stop offset="45%" stopColor="#cbd5e1" />
                      <stop offset="100%" stopColor="#64748b" />
                    </linearGradient>
                    <radialGradient id="silverHubCap" cx="42%" cy="35%" r="65%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="45%" stopColor="#cbd5e1" />
                      <stop offset="85%" stopColor="#64748b" />
                      <stop offset="100%" stopColor="#475569" />
                    </radialGradient>
                  </defs>

                  {/* Outer Black Leather Steering Rim */}
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke="url(#leatherRim)"
                    strokeWidth="16"
                  />
                  {/* Subtle Top Leather Highlight & Inner Rim Bevel */}
                  <circle
                    cx="70"
                    cy="70"
                    r="65.5"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1.2"
                  />
                  <circle
                    cx="70"
                    cy="70"
                    r="50.5"
                    fill="none"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="1"
                  />
                  {/* Fine Silver-Grey Inner Leather Stitching */}
                  <circle
                    cx="70"
                    cy="70"
                    r="53"
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="1"
                    strokeDasharray="2.5 3.5"
                  />

                  {/* Subtle Brushed Silver 12 O'Clock Alignment Ring */}
                  <rect x="66.5" y="4.5" width="7" height="15" rx="2" fill="#e2e8f0" opacity="0.9" />

                  {/* Contoured Perforated Leather Thumb Grips at 9 & 3 O'Clock */}
                  <rect x="4" y="55" width="16" height="30" rx="7" fill="#181c24" stroke="#334155" strokeWidth="1.2" />
                  <rect x="120" y="55" width="16" height="30" rx="7" fill="#181c24" stroke="#334155" strokeWidth="1.2" />

                  {/* Brushed Silver 3-Spoke Frame */}
                  <polygon points="18,62 52,64 52,76 18,78" fill="url(#silverSpoke)" stroke="#334155" strokeWidth="0.8" />
                  <polygon points="122,62 88,64 88,76 122,78" fill="url(#silverSpoke)" stroke="#334155" strokeWidth="0.8" />
                  <polygon points="61,85 79,85 76,122 64,122" fill="url(#silverSpoke)" stroke="#334155" strokeWidth="0.8" />

                  {/* Dark Recessed Spoke Trim */}
                  <polygon points="24,67 48,68 48,72 24,73" fill="#0f172a" opacity="0.55" />
                  <polygon points="116,67 92,68 92,72 116,73" fill="#0f172a" opacity="0.55" />
                  <polygon points="67,90 73,90 72,116 68,116" fill="#0f172a" opacity="0.55" />

                  {/* Realistic Silver Metallic Center Airbag Hub */}
                  <circle cx="70" cy="70" r="24" fill="#0f172a" stroke="#94a3b8" strokeWidth="2.5" />
                  <circle cx="70" cy="70" r="19" fill="url(#silverHubCap)" stroke="#e2e8f0" strokeWidth="1.2" />
                  <circle cx="70" cy="70" r="13" fill="none" stroke="#334155" strokeWidth="1.2" />
                  <text
                    x="70"
                    y="75"
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="bold"
                    fill="#0f172a"
                    fontFamily="Chakra Petch, sans-serif"
                  >
                    {car.letter}
                  </text>
                  {[0, 60, 120, 180, 240, 300].map((deg) => {
                    const rad = (deg * Math.PI) / 180;
                    return (
                      <circle
                        key={deg}
                        cx={70 + Math.cos(rad) * 21.5}
                        cy={70 + Math.sin(rad) * 21.5}
                        r="1.3"
                        fill="#e2e8f0"
                      />
                    );
                  })}
                </svg>
              </div>
            )}

            {settings.steeringMode === 'tilt' && (
              <div className="bg-[#0b0e14]/90 border border-cyan-400/40 rounded-lg px-3 py-2 flex flex-col items-center gap-1.5">
                <div className="text-[11px] font-semibold text-cyan-300">Tilt Steering Active</div>
                <div className="w-24 sm:w-28 h-2.5 bg-slate-800 rounded-full relative overflow-hidden">
                  <div
                    className="w-3 h-2.5 bg-cyan-400 rounded-full absolute top-0"
                    style={{ left: `${50 - telemetry.steerAngle * 42}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400">Tilt device or use A · D</span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Right: Side Gear Shifter + Interior-Only Speedometer + Pedals & Drift Handbrake */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 select-none">
          {/* Top-Right Cluster Row: Speedometer (ONLY in car interior) + Side Gear Shifter */}
          <div className="flex items-center gap-2">
            {/* Speedometer & RPM Cluster: ONLY visible inside the car's interior view, NEVER outside or in the center */}
            {settings.cameraView === 'interior' && (
              <div className="bg-[#0b0e14]/92 border border-white/15 rounded-xl px-2.5 py-1.5 flex items-center gap-2 shadow-xl">
                <div className="text-center min-w-[46px]">
                  <div className="font-mono-num text-xl sm:text-2xl font-bold text-white leading-none">
                    {telemetry.speedKmh}
                  </div>
                  <div className="text-[9px] font-display font-bold tracking-wider text-cyan-300 mt-0.5">
                    km/h
                  </div>
                </div>

                <div className="w-16 sm:w-20 space-y-1">
                  <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-300">
                    <span>{telemetry.rpm}</span>
                    <span className="text-amber-400">{telemetry.turboBoost.toFixed(1)}B</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden border border-white/10">
                    <div
                      className={`h-full transition-none ${
                        rpmPct > 85 ? 'bg-rose-500' : rpmPct > 65 ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${rpmPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Gear Shifter on the Right Side (NOT in the center) */}
            {settings.transmission === 'automatic' ? (
              <div className="flex items-center gap-1.5 bg-gradient-to-b from-slate-700/85 to-slate-900 p-1.5 rounded-xl border border-slate-500/40 shadow-xl">
                <div className="flex items-center gap-0.5 bg-[#090c12] px-1 py-0.5 rounded border border-white/10">
                  {(['P', 'R', 'N', 'D'] as const).map((g) => {
                    const active = autoGearMode === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onSetAutoGear(g)}
                        className={`relative w-6 h-7 rounded font-display font-bold text-xs flex flex-col items-center justify-center transition-transform ${
                          active
                            ? 'bg-gradient-to-b from-slate-200 to-slate-400 text-slate-950 shadow-md scale-105 border border-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <span>{g}</span>
                        {active && (
                          <span className="w-3 h-0.5 rounded-full bg-amber-500 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Manual H-Gate / Sequential Leather-Boot Shifter on Right Side */
              <div className="flex items-center gap-1.5 bg-gradient-to-b from-slate-700/85 to-slate-900 p-1.5 rounded-xl border border-slate-500/40 shadow-xl">
                <button
                  type="button"
                  onClick={() => onShiftManual(-1)}
                  className="w-7 h-8 rounded bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center border border-white/15"
                  title="Shift Down (Q)"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1 bg-[#090c12] px-2 py-1 rounded border border-white/10">
                  {/* Circular Leather Boot + Chrome Shift Knob */}
                  <div className="w-6 h-6 rounded-full bg-slate-900 border border-slate-600 flex items-center justify-center shadow-inner">
                    <div className="w-4 h-4 rounded-full bg-gradient-to-br from-slate-200 via-slate-400 to-slate-600 border border-white/50 flex items-center justify-center text-[9px] font-display font-bold text-slate-950">
                      {telemetry.gearLabel}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-0.5 text-[8px] font-mono-num">
                    {['1', '3', '5', 'R', '2', '4', '6', 'N'].map((slot) => (
                      <span
                        key={slot}
                        className={`w-3 h-3 rounded-xs flex items-center justify-center ${
                          telemetry.gearLabel === slot
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'text-slate-500'
                        }`}
                      >
                        {slot}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onShiftManual(1)}
                  className="w-7 h-8 rounded bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center border border-white/15"
                  title="Shift Up (E)"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Pedals & Drift Handbrake Row */}
          <div className="flex items-end gap-2 sm:gap-3">
          {/* Hold-to-Drift Rally Handbrake Lever + Park Brake Lock Toggle */}
          <div className="flex flex-col items-center gap-1 pb-1">
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDriftHandbrakeHeld(true);
                onControlInput({ handbrake: true });
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                setDriftHandbrakeHeld(false);
                onControlInput({ handbrake: false });
              }}
              onPointerCancel={() => {
                setDriftHandbrakeHeld(false);
                onControlInput({ handbrake: false });
              }}
              onLostPointerCapture={() => {
                setDriftHandbrakeHeld(false);
                onControlInput({ handbrake: false });
              }}
              className="flex flex-col items-center group touch-none"
              title="Hold Handbrake while steering & throttling to DRIFT (Space)"
              aria-label="Hold Handbrake to Drift"
            >
              <div
                className={`w-12 sm:w-14 h-16 sm:h-19 rounded-lg border-2 flex flex-col items-center justify-between p-1.5 transition-transform duration-75 shadow-xl ${
                  driftHandbrakeHeld || telemetry.handbrake
                    ? 'bg-gradient-to-b from-rose-700 via-rose-900 to-rose-950 border-rose-300 -translate-y-2 scale-105'
                    : 'bg-gradient-to-b from-slate-700 via-slate-800 to-slate-950 border-slate-400'
                }`}
              >
                <div
                  className={`w-6 h-3 rounded-t border ${
                    driftHandbrakeHeld || telemetry.handbrake
                      ? 'bg-amber-400 border-amber-200'
                      : 'bg-slate-300 border-slate-500'
                  }`}
                />
                <div className="w-2.5 flex-1 bg-gradient-to-b from-slate-950 to-slate-700 rounded-xs my-0.5" />
                <span
                  className={`text-[8px] sm:text-[9px] font-display font-bold leading-none ${
                    driftHandbrakeHeld || telemetry.handbrake ? 'text-white' : 'text-rose-300'
                  }`}
                >
                  {telemetry.isDrifting ? 'DRIFT!' : 'DRIFT HB'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onToggleHandbrake}
              className={`w-full px-1.5 py-0.5 rounded border text-[8px] font-display font-bold flex items-center justify-center gap-0.5 transition-colors ${
                handbrakeLocked
                  ? 'bg-rose-500 border-rose-200 text-white'
                  : 'bg-[#0b0e14]/90 border-white/20 text-slate-300 hover:text-white'
              }`}
              title="Toggle Parking Handbrake Lock (B)"
            >
              <Lock className="w-2.5 h-2.5" />
              <span>{handbrakeLocked ? 'LOCK ON' : 'LOCK'}</span>
            </button>
          </div>

          {/* Clutch Pedal (shown only in Manual Gear mode so Automatic has clean Left=BRAKE & Right=GAS) */}
          {settings.transmission === 'manual' && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onControlInput({ clutch: 1 });
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                onControlInput({ clutch: 0 });
              }}
              onPointerCancel={() => onControlInput({ clutch: 0 })}
              onLostPointerCapture={() => onControlInput({ clutch: 0 })}
              className="relative flex flex-col items-center touch-none pb-1"
              title="Clutch Pedal (Shift)"
              aria-label="Clutch Pedal"
            >
              <div className="w-3 h-3 bg-gradient-to-b from-slate-500 to-slate-700 rounded-t-xs border-x border-slate-400/50" />
              <div
                className="w-13 sm:w-16 h-18 sm:h-22 rounded-md border border-slate-400/70 shadow-[0_8px_16px_rgba(0,0,0,0.75)] transition-transform duration-75 relative overflow-hidden"
                style={{
                  transform: clutchPressed
                    ? 'perspective(260px) rotateX(22deg) translateY(7px) scale(0.95)'
                    : 'perspective(260px) rotateX(0deg) translateY(0px) scale(1)',
                  background: clutchPressed
                    ? 'linear-gradient(145deg, #64748b 0%, #334155 55%, #1e293b 100%)'
                    : 'linear-gradient(145deg, #e2e8f0 0%, #94a3b8 48%, #475569 100%)',
                }}
              >
                <div className="p-1.5 h-full flex flex-col justify-between items-center">
                  <div className="w-full space-y-1.5 mt-1">
                    <div className="h-1.5 rounded-full bg-slate-900/90 border-b border-white/20" />
                    <div className="h-1.5 rounded-full bg-slate-900/90 border-b border-white/20" />
                    <div className="h-1.5 rounded-full bg-slate-900/90 border-b border-white/20" />
                  </div>
                  <span className="text-[8px] font-display font-bold px-1.5 py-0.5 rounded bg-slate-950/85 text-cyan-300 border border-white/10">
                    CLUTCH
                  </span>
                </div>
              </div>
            </button>
          )}

          {/* LEFT BIG PEDAL = REAL METAL BRAKE PEDAL (Slows down & stops) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onControlInput({ brake: 1 });
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              onControlInput({ brake: 0 });
            }}
            onPointerCancel={() => onControlInput({ brake: 0 })}
            onLostPointerCapture={() => onControlInput({ brake: 0 })}
            className="relative flex flex-col items-center touch-none pb-1"
            title="Brake Pedal — Hold to Slow Down & Stop (S or Down)"
            aria-label="Brake Pedal"
          >
            {/* Steel Mounting Arm */}
            <div className="w-4 h-3.5 bg-gradient-to-r from-slate-600 via-slate-300 to-slate-600 border-x border-slate-500 rounded-t-xs shadow-inner" />
            {/* Recessed Footwell Shadow */}
            <div className="relative">
              <div className="absolute inset-0 translate-y-1.5 rounded-lg bg-black/75 blur-[2px]" />
              {/* Forged Brushed-Metal Wide Brake Plate */}
              <div
                className="relative w-16 sm:w-20 h-20 sm:h-24 rounded-lg border-2 shadow-2xl transition-transform duration-75 overflow-hidden flex flex-col justify-between p-2"
                style={{
                  transformOrigin: 'center top',
                  transform: brakePressed
                    ? 'perspective(260px) rotateX(24deg) translateY(8px) scale(0.95)'
                    : 'perspective(260px) rotateX(0deg) translateY(0px) scale(1)',
                  borderColor: brakePressed ? '#fb7185' : '#cbd5e1',
                  background: brakePressed
                    ? 'linear-gradient(155deg, #64748b 0%, #334155 55%, #1e293b 100%)'
                    : 'linear-gradient(155deg, #f1f5f9 0%, #94a3b8 45%, #475569 100%)',
                }}
              >
                {/* 4 Corner Stainless Allen Bolts */}
                <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />
                <span className="absolute bottom-1 left-1 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />
                <span className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />

                {/* Vulcanized Black Rubber Anti-Slip Brake Treads */}
                <div className="w-full space-y-1.5 mt-1.5 px-1">
                  <div className="h-2 rounded-sm bg-gradient-to-b from-slate-950 to-slate-800 border-b border-white/25 shadow-inner" />
                  <div className="h-2 rounded-sm bg-gradient-to-b from-slate-950 to-slate-800 border-b border-white/25 shadow-inner" />
                  <div className="h-2 rounded-sm bg-gradient-to-b from-slate-950 to-slate-800 border-b border-white/25 shadow-inner" />
                </div>

                <span
                  className={`mx-auto text-[9px] sm:text-[10px] font-display font-bold px-2 py-0.5 rounded border ${
                    brakePressed
                      ? 'bg-rose-600 text-white border-rose-300'
                      : 'bg-slate-950/90 text-rose-400 border-slate-600'
                  }`}
                >
                  BRAKE
                </span>
              </div>
            </div>
          </button>

          {/* RIGHT BIG PEDAL = REAL BILLET-METAL GAS / ACCELERATOR PEDAL */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onControlInput({ throttle: 1 });
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              onControlInput({ throttle: 0 });
            }}
            onPointerCancel={() => onControlInput({ throttle: 0 })}
            onLostPointerCapture={() => onControlInput({ throttle: 0 })}
            className="relative flex flex-col items-center touch-none pb-1"
            title="Gas / Accelerator — Hold to Speed Up Smoothly (W or Up)"
            aria-label="Gas Pedal"
          >
            {/* Floor-Hinged Steel Mounting Stem */}
            <div className="w-3.5 h-3 bg-gradient-to-r from-slate-600 via-slate-300 to-slate-600 border-x border-slate-500 rounded-t-xs" />
            <div className="relative">
              <div className="absolute inset-0 translate-y-2 rounded-lg bg-black/80 blur-[2px]" />
              {/* Tall Machined Aluminum Motorsport Accelerator Plate */}
              <div
                className="relative w-14 sm:w-18 h-28 sm:h-34 rounded-t-xl rounded-b-md border-2 shadow-2xl transition-transform duration-75 overflow-hidden flex flex-col justify-between items-center p-2"
                style={{
                  transformOrigin: 'center bottom',
                  transform: gasPressed
                    ? 'perspective(260px) rotateX(24deg) translateY(9px) scale(0.95)'
                    : 'perspective(260px) rotateX(0deg) translateY(0px) scale(1)',
                  borderColor: gasPressed ? '#34d399' : '#e2e8f0',
                  background: gasPressed
                    ? 'linear-gradient(160deg, #64748b 0%, #334155 55%, #1e293b 100%)'
                    : 'linear-gradient(160deg, #f8fafc 0%, #cbd5e1 35%, #64748b 85%, #475569 100%)',
                }}
              >
                {/* Brushed Aluminum Vertical Highlight */}
                <div className="pointer-events-none absolute inset-y-0 left-2 w-2 bg-white/25 skew-x-[-10deg]" />

                {/* Corner Hex Screws */}
                <span className="absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-slate-800 border border-slate-300/60" />

                {/* Drilled Racing Holes & Rubber Grip Strips */}
                <div className="flex flex-col items-center gap-2 mt-2 w-full">
                  <div className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-slate-500 shadow-inner" />
                  <div className="w-4/5 h-1.5 rounded-full bg-slate-900/90 border-b border-white/25" />
                  <div className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-slate-500 shadow-inner" />
                  <div className="w-4/5 h-1.5 rounded-full bg-slate-900/90 border-b border-white/25" />
                  <div className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-slate-500 shadow-inner" />
                </div>

                <span
                  className={`text-[9px] sm:text-[10px] font-display font-bold px-2 py-0.5 rounded border ${
                    gasPressed
                      ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                      : 'bg-slate-950/90 text-emerald-400 border-slate-600'
                  }`}
                >
                  GAS
                </span>
              </div>
            </div>
          </button>
          </div>
        </div>
      </div>
      )}
    </div>
  );
});
