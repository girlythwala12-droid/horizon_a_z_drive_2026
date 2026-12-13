import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProceduralSoundEngine } from './audio/soundEngine';
import { DrivingControlsHUD } from './components/DrivingControlsHUD';
import { GameViewport, type NearbyCarTarget, type WalkControlInputs } from './components/GameViewport';
import { GarageModal } from './components/GarageModal';
import { LaneMapModal } from './components/LaneMapModal';
import { SettingsModal } from './components/SettingsModal';
import { findCarByKey, getDefaultCustomization, UNLIMITED_MONEY_DISPLAY } from './data/carsAZ';
import { DrivingPhysics, type ControlInputs } from './engine/drivingPhysics';
import { WalkingPhysics } from './engine/walkingPhysics';
import { MultiplayerClient } from './network/multiplayerClient';
import type {
  CameraView,
  CarSpec,
  ChatMessage,
  CustomizationConfig,
  DoorState,
  GameSettings,
  HeadlightMode,
  IndicatorMode,
  PlayerControlMode,
  PlayMode,
  RemotePlayerData,
  SceneLocationMode,
  TelemetryState,
  VehicleLightState,
  WalkCameraMode,
  WorldPlace,
} from './types/game';

const STORAGE_KEY = 'horizon_az_save_v1';

interface SavedProgress {
  carLetter: string;
  customByLetter: Record<string, CustomizationConfig>;
  ownedPlaceIds: string[];
  settings: GameSettings;
  playerName: string;
  roomCode: string;
}

const DEFAULT_SETTINGS: GameSettings = {
  transmission: 'automatic',
  steeringMode: 'wheel',
  cameraView: 'chase',
  soundEnabled: true,
  timeOfDay: 'day',
};

function loadProgress(): Partial<SavedProgress> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<SavedProgress>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const saved = useRef(loadProgress()).current;
  const initialCar = findCarByKey(saved.carLetter);

  const [selectedCar, setSelectedCar] = useState<CarSpec>(initialCar);
  const [customByLetter, setCustomByLetter] = useState<Record<string, CustomizationConfig>>(
    saved.customByLetter || {}
  );
  const [ownedPlaceIds, setOwnedPlaceIds] = useState<Set<string>>(
    () => new Set(saved.ownedPlaceIds || [])
  );
  const [settings, setSettings] = useState<GameSettings>(() => {
    const loaded = saved.settings ? { ...DEFAULT_SETTINGS, ...saved.settings } : DEFAULT_SETTINGS;
    if ((loaded.steeringMode as string) === 'arrows') {
      loaded.steeringMode = 'wheel';
    }
    return loaded;
  });
  const [doors, setDoors] = useState<DoorState>({
    left: false,
    right: false,
    trunk: false,
    hood: false,
  });
  const [lights, setLights] = useState<VehicleLightState>({
    headlights: 'low',
    indicators: 'off',
  });
  const [handbrakeLocked, setHandbrakeLocked] = useState(false);

  const [playMode, setPlayMode] = useState<PlayMode>('single');
  const [sceneMode, setSceneMode] = useState<SceneLocationMode>('outside_garage');
  const [playerMode, setPlayerMode] = useState<PlayerControlMode>('walking');
  const [walkCamMode, setWalkCamMode] = useState<WalkCameraMode>('third_person');
  const [walkCrouchLocked, setWalkCrouchLocked] = useState(false);
  const [hasActiveCarInGarage, setHasActiveCarInGarage] = useState(false);
  const [activeBayCarId, setActiveBayCarId] = useState<string | null>(null);

  const [playerName, setPlayerName] = useState(
    saved.playerName || `Driver-${Math.floor(100 + Math.random() * 899)}`
  );
  const [roomCode, setRoomCode] = useState(saved.roomCode || 'HORIZON1');
  const [mpConnected, setMpConnected] = useState(false);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerData[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const [waypoint, setWaypoint] = useState<WorldPlace | null>(null);
  const [autoGearMode, setAutoGearMode] = useState<'P' | 'R' | 'N' | 'D'>('D');
  const [selfDrive, setSelfDrive] = useState(false);

  const [activeModal, setActiveModal] = useState<'none' | 'garage' | 'map' | 'settings'>('none');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [tiltStatus, setTiltStatus] = useState('Tilt sensor ready (works on mobile or use A/D)');
  const [viewportSize, setViewportSize] = useState(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    return {
      vw: vv?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280),
      vh: vv?.height ?? (typeof window !== 'undefined' ? window.innerHeight : 720),
    };
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [telemetry, setTelemetry] = useState<TelemetryState>({
    speedKmh: 0,
    rpm: 950,
    gearLabel: 'D',
    gearIndex: 1,
    clutch: 0,
    brake: 0,
    throttle: 0,
    handbrake: false,
    steerAngle: 0,
    turboBoost: 0,
    isParkedCleanly: false,
    nearbyPlace: null,
    insidePlace: null,
    nearbyCarId: null,
    nearbyCarLabel: null,
    playerMode: 'walking',
    policeChasing: false,
    policeReason: null,
    playerX: 0,
    playerZ: -4,
    playerRotY: 0,
    walkSpeedMps: 0,
    walkSprint: false,
    walkCrouch: false,
    walkAirborne: false,
    walkDashReady: true,
    isDrifting: false,
    driftAngleDeg: 0,
  });

  const customization = useMemo(
    () =>
      customByLetter[selectedCar.id] ||
      customByLetter[selectedCar.letter] ||
      getDefaultCustomization(selectedCar),
    [customByLetter, selectedCar]
  );

  const physicsRef = useRef<DrivingPhysics>(new DrivingPhysics());
  const walkPhysicsRef = useRef<WalkingPhysics>(new WalkingPhysics(0, -4, 0));
  const soundRef = useRef<ProceduralSoundEngine>(new ProceduralSoundEngine());
  const controlInputsRef = useRef<ControlInputs>({
    throttle: 0,
    brake: 0,
    clutch: 0,
    steer: 0,
    handbrake: false,
  });
  const touchInputsRef = useRef<Partial<ControlInputs>>({});
  const walkInputsRef = useRef<WalkControlInputs>({
    moveForward: 0,
    moveRight: 0,
    sprint: false,
    jump: false,
    crouch: false,
    dash: false,
    lookYawDelta: 0,
    lookPitchDelta: 0,
    centerCamTrigger: 0,
  });
  const touchWalkRef = useRef<Partial<WalkControlInputs>>({});
  const nearbyCarTargetRef = useRef<NearbyCarTarget | null>(null);

  const keysPressedRef = useRef<Set<string>>(new Set());
  const handbrakeLockedRef = useRef<boolean>(false);
  const walkCrouchLockedRef = useRef<boolean>(false);
  const walkCenterTriggerRef = useRef<number>(0);
  const selfDriveRef = useRef<boolean>(false);
  const playerModeRef = useRef<PlayerControlMode>(playerMode);
  const sceneModeRef = useRef<SceneLocationMode>(sceneMode);
  const playModeRef = useRef<PlayMode>(playMode);
  const chatOpenRef = useRef<boolean>(chatOpen);
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const tiltZeroGammaRef = useRef<number>(0);
  const lastTiltGammaRef = useRef<number>(0);

  playerModeRef.current = playerMode;
  sceneModeRef.current = sceneMode;
  playModeRef.current = playMode;
  chatOpenRef.current = chatOpen;

  const playerIdRef = useRef(
    `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  );
  const mpClientRef = useRef<MultiplayerClient | null>(null);

  useEffect(() => {
    const updateSize = () => {
      const vv = window.visualViewport;
      const vw = Math.round(vv?.width ?? window.innerWidth);
      const vh = Math.round(vv?.height ?? window.innerHeight);
      setViewportSize((prev) => (prev.vw === vw && prev.vh === vh ? prev : { vw, vh }));
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };
    const updateFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      updateSize();
    };
    const preventPageBounce = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.modal-scroll')) return;
      e.preventDefault();
    };

    updateSize();
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    window.visualViewport?.addEventListener('scroll', updateSize);
    document.addEventListener('fullscreenchange', updateFs);
    document.addEventListener('touchmove', preventPageBounce, { passive: false });
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
      window.visualViewport?.removeEventListener('scroll', updateSize);
      document.removeEventListener('fullscreenchange', updateFs);
      document.removeEventListener('touchmove', preventPageBounce);
    };
  }, []);

  const isPortraitViewport = viewportSize.vh > viewportSize.vw;

  const handleToggleFullscreenLandscape = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (orientation: 'landscape') => Promise<void>;
        };
        await orient?.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Orientation lock or fullscreen may be restricted in iframe/iOS; sideways 90deg CSS stage remains active
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Debounced save to localStorage so slider drags never block main thread
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload: SavedProgress = {
          carLetter: selectedCar.id,
          customByLetter,
          ownedPlaceIds: Array.from(ownedPlaceIds),
          settings,
          playerName,
          roomCode,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [selectedCar.id, customByLetter, ownedPlaceIds, settings, playerName, roomCode]);

  // Sync sound setting
  useEffect(() => {
    soundRef.current.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Unlock audio on first user interaction
  useEffect(() => {
    const unlock = () => soundRef.current.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Sync combined keyboard + touch inputs into controlInputsRef and walkInputsRef
  const syncControlInputs = useCallback(() => {
    const keys = keysPressedRef.current;
    const touch = touchInputsRef.current;
    const touchWalk = touchWalkRef.current;

    const kbForward = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const kbBack = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const kbShift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const kbLeft = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
    const kbRight = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
    const kbSpace = keys.has('Space');
    const kbDash = keys.has('KeyE') || keys.has('KeyV');

    const kbMoveForward = kbForward - kbBack;
    const kbMoveRight = kbRight - kbLeft;

    walkInputsRef.current = {
      moveForward:
        kbMoveForward !== 0
          ? kbMoveForward
          : Math.max(-1, Math.min(1, touchWalk.moveForward ?? 0)),
      moveRight:
        kbMoveRight !== 0
          ? kbMoveRight
          : Math.max(-1, Math.min(1, touchWalk.moveRight ?? 0)),
      sprint: kbShift || Boolean(touchWalk.sprint),
      jump: kbSpace || Boolean(touchWalk.jump),
      crouch: walkCrouchLockedRef.current || Boolean(touchWalk.crouch),
      dash: kbDash || Boolean(touchWalk.dash),
      lookYawDelta: touchWalk.lookYawDelta ?? 0,
      lookPitchDelta: touchWalk.lookPitchDelta ?? 0,
      centerCamTrigger: walkCenterTriggerRef.current,
    };

    if (playerModeRef.current === 'walking') {
      controlInputsRef.current = {
        throttle: 0,
        brake: 1,
        clutch: 0,
        steer: 0,
        handbrake: true,
      };
      return;
    }

    const kbSteer = kbLeft - kbRight;
    controlInputsRef.current = {
      throttle: Math.max(kbForward, touch.throttle ?? 0),
      brake: Math.max(kbBack, touch.brake ?? 0),
      clutch: Math.max(kbShift ? 1 : 0, touch.clutch ?? 0),
      steer: kbSteer !== 0 ? kbSteer : (touch.steer ?? 0),
      handbrake: kbSpace || Boolean(touch.handbrake) || handbrakeLockedRef.current,
    };
  }, []);

  const clearAllHeldInputs = useCallback(() => {
    keysPressedRef.current.clear();
    touchInputsRef.current = {};
    touchWalkRef.current = {};
    syncControlInputs();
  }, [syncControlInputs]);

  useEffect(() => {
    if (activeModal !== 'none') {
      clearAllHeldInputs();
    }
  }, [activeModal, clearAllHeldInputs]);

  const handleTouchControlInput = useCallback(
    (patch: Partial<ControlInputs>) => {
      soundRef.current.unlock();
      if (
        selfDriveRef.current &&
        ((patch.throttle ?? 0) > 0 ||
          (patch.brake ?? 0) > 0 ||
          Math.abs(patch.steer ?? 0) > 0.1 ||
          patch.handbrake)
      ) {
        selfDriveRef.current = false;
        setSelfDrive(false);
        showToast('Self Drive disengaged · Manual Control');
      }
      touchInputsRef.current = { ...touchInputsRef.current, ...patch };
      syncControlInputs();
    },
    [showToast, syncControlInputs]
  );

  const handleWalkInput = useCallback(
    (patch: Partial<WalkControlInputs>) => {
      soundRef.current.unlock();
      touchWalkRef.current = { ...touchWalkRef.current, ...patch };
      syncControlInputs();
    },
    [syncControlInputs]
  );

  const handleEnterExitCar = useCallback(() => {
    soundRef.current.unlock();
    if (playerModeRef.current === 'driving') {
      if (selfDriveRef.current) {
        selfDriveRef.current = false;
        setSelfDrive(false);
      }
      touchInputsRef.current = {};
      const p = physicsRef.current;
      const exitX = p.x - Math.cos(p.rotY) * 2.15;
      const exitZ = p.z + Math.sin(p.rotY) * 2.15;
      walkPhysicsRef.current.teleport(exitX, exitZ, p.rotY);
      playerModeRef.current = 'walking';
      setPlayerMode('walking');
      soundRef.current.playDoorLatch();
      syncControlInputs();
      showToast('Stepped out of car · Walking mode');
      return;
    }

    const target = nearbyCarTargetRef.current;
    if (!target) {
      showToast('Walk close to any car to get in');
      return;
    }

    if (target.id !== 'player_car') {
      setSelectedCar(target.spec);
      setActiveBayCarId(target.id);
      if (sceneModeRef.current === 'outside_garage') {
        setHasActiveCarInGarage(true);
      }
      physicsRef.current.teleport(target.x, target.z, target.rotY);
    }

    touchWalkRef.current = {};
    playerModeRef.current = 'driving';
    setPlayerMode('driving');
    soundRef.current.playDoorLatch();
    soundRef.current.playEngineStart();
    syncControlInputs();
    showToast(`Entered ${target.spec.brand} ${target.spec.name}`);
  }, [showToast, syncControlInputs]);

  const handleEnterCityFromGarage = useCallback(() => {
    soundRef.current.unlock();
    setSceneMode('city');
    sceneModeRef.current = 'city';
    setActiveBayCarId(null);

    if (playerModeRef.current === 'driving') {
      physicsRef.current.teleport(0, 12, 0);
      soundRef.current.playEngineStart();
      showToast('Entered Horizon City · Drive anywhere!');
    } else {
      physicsRef.current.teleport(0, 12, 0);
      walkPhysicsRef.current.teleport(3.2, 12, 0);
      showToast('Entered Horizon City · Walk or get in your car!');
    }
    syncControlInputs();
  }, [showToast, syncControlInputs]);

  const handleOpenOutsideGarage = useCallback(() => {
    soundRef.current.unlock();
    if (selfDriveRef.current) {
      selfDriveRef.current = false;
      setSelfDrive(false);
    }
    soundRef.current.setPoliceSiren(false);
    setSceneMode('outside_garage');
    sceneModeRef.current = 'outside_garage';
    playerModeRef.current = 'walking';
    setPlayerMode('walking');
    setHasActiveCarInGarage(false);
    setActiveBayCarId(null);
    touchInputsRef.current = {};
    touchWalkRef.current = {};
    physicsRef.current.teleport(0, -14, 0);
    walkPhysicsRef.current.teleport(0, -4, 0);
    syncControlInputs();
    showToast('Returned to Outside Showroom Garage');
  }, [showToast, syncControlInputs]);

  const handleToggleChat = useCallback(() => {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadChatCount(0);
      return next;
    });
  }, []);

  const handlePoliceAlert = useCallback(
    (reason: string) => {
      showToast(`POLICE ALERT: ${reason}`);
    },
    [showToast]
  );

  const handlePoliceCleared = useCallback(
    (outcome: 'escaped' | 'ticketed') => {
      showToast(
        outcome === 'escaped'
          ? 'Escaped Police Pursuit!'
          : 'Pulled over by Police · Warning issued ($0)'
      );
    },
    [showToast]
  );

  const handleShiftManual = useCallback((dir: 1 | -1) => {
    if (physicsRef.current.shiftManual(dir)) {
      soundRef.current.playShiftClick();
    }
  }, []);

  const handleSetAutoGear = useCallback((mode: 'P' | 'R' | 'N' | 'D') => {
    physicsRef.current.autoGearMode = mode;
    setAutoGearMode(mode);
    soundRef.current.playShiftClick();
  }, []);

  const handleCycleCamera = useCallback(() => {
    const order: CameraView[] = ['chase', 'far', 'interior', 'hood', 'orbit'];
    setSettings((prev) => {
      const idx = order.indexOf(prev.cameraView);
      const next = order[(idx + 1) % order.length];
      return { ...prev, cameraView: next };
    });
  }, []);

  const handleCycleWalkCam = useCallback(() => {
    const order: WalkCameraMode[] = ['third_person', 'shoulder', 'first_person'];
    setWalkCamMode((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  }, []);

  const handleCenterWalkCam = useCallback(() => {
    walkCenterTriggerRef.current += 1;
    syncControlInputs();
  }, [syncControlInputs]);

  const handleToggleWalkCrouch = useCallback(() => {
    setWalkCrouchLocked((prev) => {
      const next = !prev;
      walkCrouchLockedRef.current = next;
      syncControlInputs();
      return next;
    });
  }, [syncControlInputs]);

  const handleToggleDoor = useCallback((door: keyof DoorState) => {
    soundRef.current.playDoorLatch();
    setDoors((prev) => ({ ...prev, [door]: !prev[door] }));
  }, []);

  const handleSetAllDoors = useCallback((open: boolean) => {
    soundRef.current.playDoorLatch();
    setDoors({ left: open, right: open, trunk: open, hood: open });
  }, []);

  const handleToggleHandbrake = useCallback(() => {
    soundRef.current.unlock();
    soundRef.current.playSwitchClick();
    setHandbrakeLocked((prev) => {
      const next = !prev;
      handbrakeLockedRef.current = next;
      syncControlInputs();
      return next;
    });
  }, [syncControlInputs]);

  const handleCycleHeadlights = useCallback(() => {
    soundRef.current.unlock();
    soundRef.current.playSwitchClick();
    const order: HeadlightMode[] = ['off', 'low', 'high'];
    setLights((prev) => {
      const next = order[(order.indexOf(prev.headlights) + 1) % order.length];
      return { ...prev, headlights: next };
    });
  }, []);

  const handleToggleIndicator = useCallback((mode: Exclude<IndicatorMode, 'off'>) => {
    soundRef.current.unlock();
    soundRef.current.playSwitchClick();
    setLights((prev) => ({
      ...prev,
      indicators: prev.indicators === mode ? 'off' : mode,
    }));
  }, []);

  const handleToggleSelfDrive = useCallback(() => {
    soundRef.current.unlock();
    soundRef.current.playSwitchClick();
    if (playerModeRef.current === 'walking' || sceneModeRef.current === 'outside_garage') {
      showToast('Get inside a car in Horizon City to use Self Drive');
      return;
    }
    setSelfDrive((prev) => {
      const next = !prev;
      selfDriveRef.current = next;
      if (next) {
        if (handbrakeLockedRef.current) {
          handbrakeLockedRef.current = false;
          setHandbrakeLocked(false);
        }
        physicsRef.current.autoGearMode = 'D';
        setAutoGearMode('D');
        soundRef.current.playEngineStart();
        showToast(
          waypoint
            ? `Self Drive engaged → ${waypoint.name}`
            : 'Self Drive engaged · Cruising City Streets'
        );
      } else {
        showToast('Self Drive disengaged · Manual Control');
      }
      syncControlInputs();
      return next;
    });
  }, [showToast, syncControlInputs, waypoint]);

  const handleSelfDriveArrived = useCallback(() => {
    selfDriveRef.current = false;
    setSelfDrive(false);
    showToast('Self Drive arrived at destination!');
  }, [showToast]);

  const handleRevEngineInGarage = useCallback(() => {
    soundRef.current.unlock();
    soundRef.current.playEngineStart();
    soundRef.current.playExhaustBackfire(1.2);
    physicsRef.current.rpm = 7600;
    physicsRef.current.turboBoost = 1.1;
  }, []);

  // Keyboard Listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      soundRef.current.unlock();

      // Ignore key auto-repeat on discrete one-shot toggles so holding a key never flickers or jams state
      if (
        e.repeat &&
        (e.code === 'KeyF' ||
          e.code === 'KeyT' ||
          e.code === 'KeyC' ||
          e.code === 'KeyM' ||
          e.code === 'KeyG' ||
          e.code === 'Escape' ||
          e.code === 'KeyE' ||
          e.code === 'KeyQ' ||
          e.code === 'Digit1' ||
          e.code === 'Digit2' ||
          e.code === 'Digit3' ||
          e.code === 'Digit4' ||
          e.code === 'KeyL' ||
          e.code === 'KeyJ' ||
          e.code === 'KeyK' ||
          e.code === 'KeyH' ||
          e.code === 'KeyB' ||
          e.code === 'KeyP' ||
          e.code === 'KeyX' ||
          e.code === 'ControlLeft' ||
          e.code === 'KeyR')
      ) {
        return;
      }

      if (e.code === 'KeyF') {
        handleEnterExitCar();
        return;
      }
      if (e.code === 'KeyT') {
        handleToggleChat();
        return;
      }
      if (e.code === 'KeyC') {
        if (playerModeRef.current === 'walking') {
          handleCycleWalkCam();
        } else {
          handleCycleCamera();
        }
        return;
      }
      if (e.code === 'KeyM') {
        setActiveModal((m) => (m === 'map' ? 'none' : 'map'));
        return;
      }
      if (e.code === 'KeyG') {
        setActiveModal((m) => (m === 'garage' ? 'none' : 'garage'));
        return;
      }
      if (e.code === 'Escape') {
        if (chatOpenRef.current) setChatOpen(false);
        setActiveModal('none');
        return;
      }

      if (playerModeRef.current === 'driving') {
        if (e.code === 'KeyE') {
          if (settings.transmission === 'manual') handleShiftManual(1);
          else {
            const order: ('P' | 'R' | 'N' | 'D')[] = ['P', 'R', 'N', 'D'];
            const next = order[Math.min(3, order.indexOf(autoGearMode) + 1)];
            handleSetAutoGear(next);
          }
          return;
        }
        if (e.code === 'KeyQ') {
          if (settings.transmission === 'manual') handleShiftManual(-1);
          else {
            const order: ('P' | 'R' | 'N' | 'D')[] = ['P', 'R', 'N', 'D'];
            const next = order[Math.max(0, order.indexOf(autoGearMode) - 1)];
            handleSetAutoGear(next);
          }
          return;
        }
        if (e.code === 'Digit1') {
          handleToggleDoor('left');
          return;
        }
        if (e.code === 'Digit2') {
          handleToggleDoor('right');
          return;
        }
        if (e.code === 'Digit3') {
          handleToggleDoor('trunk');
          return;
        }
        if (e.code === 'Digit4') {
          handleToggleDoor('hood');
          return;
        }
        if (e.code === 'KeyL') {
          handleCycleHeadlights();
          return;
        }
        if (e.code === 'KeyJ') {
          handleToggleIndicator('left');
          return;
        }
        if (e.code === 'KeyK') {
          handleToggleIndicator('right');
          return;
        }
        if (e.code === 'KeyH') {
          handleToggleIndicator('hazard');
          return;
        }
        if (e.code === 'KeyB') {
          handleToggleHandbrake();
          return;
        }
        if (e.code === 'KeyP') {
          handleToggleSelfDrive();
          return;
        }

        if (
          selfDriveRef.current &&
          (e.code === 'KeyW' ||
            e.code === 'KeyS' ||
            e.code === 'KeyA' ||
            e.code === 'KeyD' ||
            e.code === 'ArrowUp' ||
            e.code === 'ArrowDown' ||
            e.code === 'ArrowLeft' ||
            e.code === 'ArrowRight' ||
            e.code === 'Space')
        ) {
          selfDriveRef.current = false;
          setSelfDrive(false);
          showToast('Self Drive disengaged · Manual Control');
        }
      } else {
        if (e.code === 'KeyX' || e.code === 'ControlLeft') {
          handleToggleWalkCrouch();
          return;
        }
        if (e.code === 'KeyQ' || e.code === 'KeyR') {
          handleCenterWalkCam();
          return;
        }
      }

      keysPressedRef.current.add(e.code);
      syncControlInputs();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
      syncControlInputs();
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearAllHeldInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllHeldInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllHeldInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    autoGearMode,
    clearAllHeldInputs,
    handleCenterWalkCam,
    handleCycleCamera,
    handleCycleWalkCam,
    handleCycleHeadlights,
    handleEnterExitCar,
    handleSetAutoGear,
    handleShiftManual,
    handleToggleChat,
    handleToggleDoor,
    handleToggleHandbrake,
    handleToggleIndicator,
    handleToggleSelfDrive,
    handleToggleWalkCrouch,
    settings.transmission,
    showToast,
    syncControlInputs,
  ]);

  // DeviceOrientation Tilt Steering Listener
  useEffect(() => {
    if (settings.steeringMode !== 'tilt') return;

    const handleOrient = (ev: DeviceOrientationEvent) => {
      const val = ev.beta ?? ev.gamma ?? 0;
      lastTiltGammaRef.current = val;
      const deltaAngle = val - tiltZeroGammaRef.current;
      const steer = Math.max(-1, Math.min(1, -deltaAngle / 28));
      touchInputsRef.current.steer = Math.abs(steer) < 0.06 ? 0 : steer;
      syncControlInputs();
    };

    window.addEventListener('deviceorientation', handleOrient);
    return () => {
      window.removeEventListener('deviceorientation', handleOrient);
      touchInputsRef.current.steer = 0;
      syncControlInputs();
    };
  }, [settings.steeringMode, syncControlInputs]);

  const handleEnableTiltSensor = async () => {
    const DevOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        setTiltStatus(
          res === 'granted'
            ? 'Gyroscope active — tilt device to steer'
            : 'Gyroscope permission denied — use Wheel or A/D'
        );
      } catch {
        setTiltStatus('Tilt sensor unavailable — use Wheel or A/D');
      }
    } else {
      setTiltStatus('Tilt sensor active on mobile, or use Wheel & A/D');
    }
  };

  const handleCalibrateTilt = () => {
    tiltZeroGammaRef.current = lastTiltGammaRef.current;
    showToast('Tilt zero angle calibrated');
  };

  // Persistent WebSocket Connection (powers both Online Chat and Multiplayer)
  const buildLocalMpPayload = useCallback(
    (t?: TelemetryState): RemotePlayerData => ({
      id: playerIdRef.current,
      name: playerName.trim() || 'Driver',
      room: roomCode.trim() || 'HORIZON1',
      x: t ? t.playerX : physicsRef.current.x,
      y: 0,
      z: t ? t.playerZ : physicsRef.current.z,
      rotY: t ? t.playerRotY : physicsRef.current.rotY,
      speed: t ? t.speedKmh : 0,
      steer: t ? t.steerAngle : 0,
      carLetter: selectedCar.id,
      color: customization.color,
      rimColor: customization.rimColor,
      finish: customization.finish,
      rimStyle: customization.rimStyle,
      tireStyle: customization.tireStyle,
      bumperStyle: customization.bumperStyle,
      turboStyle: customization.turboStyle,
      spoilerStyle: customization.spoilerStyle,
      engineType: customization.engineType,
      rideHeight: customization.rideHeight,
      interiorTheme: customization.interiorTheme,
      steeringWheelStyle: customization.steeringWheelStyle,
      exhaustStyle: customization.exhaustStyle,
      caliperColor: customization.caliperColor,
      doors,
      lights,
      playerMode,
      chatOnly: playMode === 'single',
    }),
    [customization, doors, lights, playMode, playerMode, playerName, roomCode, selectedCar.id]
  );

  useEffect(() => {
    seenChatIdsRef.current.clear();
    setChatMessages([]);
    setUnreadChatCount(0);

    const client = new MultiplayerClient({
      onInit: (list, history) => {
        setRemotePlayers(playModeRef.current === 'multiplayer' ? list : []);
        if (history && history.length > 0) {
          for (const msg of history) {
            seenChatIdsRef.current.add(msg.msgId);
          }
          setChatMessages(history);
        }
      },
      onPlayerJoined: (p) => {
        if (playModeRef.current !== 'multiplayer' || p.chatOnly) return;
        setRemotePlayers((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p]));
        showToast(`${p.name} joined room ${p.room}`);
      },
      onPlayerState: (p) => {
        if (playModeRef.current !== 'multiplayer') return;
        if (p.chatOnly) {
          setRemotePlayers((prev) => prev.filter((x) => x.id !== p.id));
          return;
        }
        setRemotePlayers((prev) => {
          const idx = prev.findIndex((x) => x.id === p.id);
          if (idx === -1) return [...prev, p];
          const copy = prev.slice();
          copy[idx] = p;
          return copy;
        });
      },
      onPlayerLeft: (id) => {
        setRemotePlayers((prev) => prev.filter((x) => x.id !== id));
      },
      onChat: (msg) => {
        if (seenChatIdsRef.current.has(msg.msgId)) return;
        seenChatIdsRef.current.add(msg.msgId);
        setChatMessages((prev) => [...prev.slice(-49), msg]);
        if (!chatOpenRef.current && msg.id !== playerIdRef.current) {
          setUnreadChatCount((c) => c + 1);
        }
      },
      onStatusChange: (ok) => setMpConnected(ok),
    });

    mpClientRef.current = client;
    client.connect(buildLocalMpPayload());

    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
    // Reconnect socket only when roomCode changes
  }, [roomCode]);

  useEffect(() => {
    if (playMode !== 'multiplayer') {
      setRemotePlayers((prev) => (prev.length === 0 ? prev : []));
    }
    mpClientRef.current?.sendState(buildLocalMpPayload());
  }, [playMode, playerMode, playerName, selectedCar.id, buildLocalMpPayload]);

  const handleBroadcastPlayerState = useCallback(
    (t: TelemetryState) => {
      mpClientRef.current?.sendState(buildLocalMpPayload(t));
    },
    [buildLocalMpPayload]
  );

  const handleSendChat = useCallback((text: string) => {
    mpClientRef.current?.sendChat(text);
  }, []);

  const handleBuyPlace = useCallback(
    (place: WorldPlace) => {
      if (ownedPlaceIds.has(place.id)) return;
      soundRef.current.playPurchaseChime();
      setOwnedPlaceIds((prev) => {
        const next = new Set(prev);
        next.add(place.id);
        return next;
      });
      showToast(`Purchased ${place.name}! (${UNLIMITED_MONEY_DISPLAY})`);
    },
    [ownedPlaceIds, showToast]
  );

  const handleTeleportToPlace = useCallback(
    (place: WorldPlace) => {
      setSceneMode('city');
      sceneModeRef.current = 'city';
      playerModeRef.current = 'driving';
      setPlayerMode('driving');
      setActiveBayCarId(null);
      physicsRef.current.teleport(place.padX, place.padZ, place.rotY);
      syncControlInputs();
      showToast(`Arrived at ${place.name}`);
    },
    [showToast, syncControlInputs]
  );

  const handleSelectCar = useCallback(
    (car: CarSpec) => {
      soundRef.current.unlock();
      soundRef.current.playEngineStart();
      setSelectedCar(car);
      if (sceneModeRef.current === 'outside_garage') {
        setHasActiveCarInGarage(true);
      }
      showToast(`Switched to [${car.letter}] ${car.brand} ${car.name}`);
    },
    [showToast]
  );

  const handleUpdateCustomization = useCallback(
    (next: CustomizationConfig) => {
      setCustomByLetter((prev) => ({
        ...prev,
        [selectedCar.id]: next,
      }));
    },
    [selectedCar.id]
  );

  const handleSetCamera = useCallback((cam: CameraView) => {
    setSettings((s) => ({ ...s, cameraView: cam }));
  }, []);

  const handleOpenGarage = useCallback(() => {
    if (sceneModeRef.current === 'outside_garage') {
      setHasActiveCarInGarage(true);
    }
    setActiveModal('garage');
  }, []);

  const handleOpenMap = useCallback(() => setActiveModal('map'), []);
  const handleOpenSettings = useCallback(() => setActiveModal('settings'), []);
  const handleCloseModal = useCallback(() => setActiveModal('none'), []);
  const handleTogglePlayMode = useCallback(() => {
    setPlayMode((m) => (m === 'single' ? 'multiplayer' : 'single'));
  }, []);
  const handleClearWaypoint = useCallback(() => setWaypoint(null), []);

  const availW = isPortraitViewport ? viewportSize.vh : viewportSize.vw;
  const availH = isPortraitViewport ? viewportSize.vw : viewportSize.vh;
  const stageW = Math.round(Math.min(availW, (availH * 16) / 9));
  const stageH = Math.round(Math.min(availH, (availW * 9) / 16));

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05070b]">
      {/* Strict 16:9 Landscape-Only Stage (rotates 90deg sideways automatically when phone is upright) */}
      <div
        className="absolute top-1/2 left-1/2 overflow-hidden bg-[#0b0e14] shadow-2xl"
        style={{
          width: `${stageW}px`,
          height: `${stageH}px`,
          transform: isPortraitViewport
            ? 'translate(-50%, -50%) rotate(90deg)'
            : 'translate(-50%, -50%)',
          transformOrigin: 'center center',
        }}
      >
        <GameViewport
          car={selectedCar}
          customization={customization}
          customByLetter={customByLetter}
          doors={doors}
          lights={lights}
          settings={settings}
          playMode={playMode}
          sceneMode={sceneMode}
          playerMode={playerMode}
          walkCamMode={walkCamMode}
          isRotatedPortrait={isPortraitViewport}
          hasActiveCarInGarage={hasActiveCarInGarage}
          activeBayCarId={activeBayCarId}
          selfDrive={selfDrive}
          garageOpen={activeModal === 'garage'}
          ownedPlaceIds={ownedPlaceIds}
          waypoint={waypoint}
          remotePlayers={remotePlayers}
          physicsRef={physicsRef}
          walkPhysicsRef={walkPhysicsRef}
          controlInputsRef={controlInputsRef}
          walkInputsRef={walkInputsRef}
          nearbyCarTargetRef={nearbyCarTargetRef}
          soundRef={soundRef}
          onTelemetry={setTelemetry}
          onBroadcastPlayerState={handleBroadcastPlayerState}
          onSelfDriveArrived={handleSelfDriveArrived}
          onAutoExitGarageToCity={handleEnterCityFromGarage}
          onPoliceAlert={handlePoliceAlert}
          onPoliceCleared={handlePoliceCleared}
        />

        <DrivingControlsHUD
          car={selectedCar}
          telemetry={telemetry}
          settings={settings}
          doors={doors}
          lights={lights}
          handbrakeLocked={handbrakeLocked}
          playMode={playMode}
          sceneMode={sceneMode}
          playerMode={playerMode}
          walkCamMode={walkCamMode}
          walkCrouchLocked={walkCrouchLocked}
          mpConnected={mpConnected}
          remotePlayers={remotePlayers}
          ownedPlaceIds={ownedPlaceIds}
          waypoint={waypoint}
          autoGearMode={autoGearMode}
          selfDrive={selfDrive}
          chatMessages={chatMessages}
          chatOpen={chatOpen}
          unreadChatCount={unreadChatCount}
          roomCode={roomCode}
          playerId={playerIdRef.current}
          isRotatedPortrait={isPortraitViewport}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreenLandscape}
          onToggleSelfDrive={handleToggleSelfDrive}
          onControlInput={handleTouchControlInput}
          onWalkInput={handleWalkInput}
          onEnterExitCar={handleEnterExitCar}
          onEnterCity={handleEnterCityFromGarage}
          onOpenOutsideGarage={handleOpenOutsideGarage}
          onToggleChat={handleToggleChat}
          onSendChat={handleSendChat}
          onToggleHandbrake={handleToggleHandbrake}
          onCycleHeadlights={handleCycleHeadlights}
          onToggleIndicator={handleToggleIndicator}
          onShiftManual={handleShiftManual}
          onSetAutoGear={handleSetAutoGear}
          onCycleCamera={handleCycleCamera}
          onCycleWalkCam={handleCycleWalkCam}
          onCenterWalkCam={handleCenterWalkCam}
          onToggleWalkCrouch={handleToggleWalkCrouch}
          onSetCamera={handleSetCamera}
          onToggleDoor={handleToggleDoor}
          onSetAllDoors={handleSetAllDoors}
          onOpenGarage={handleOpenGarage}
          onOpenMap={handleOpenMap}
          onOpenSettings={handleOpenSettings}
          onTogglePlayMode={handleTogglePlayMode}
          onBuyPlace={handleBuyPlace}
          onClearWaypoint={handleClearWaypoint}
        />

        {/* Toast Notification */}
        {toastMsg && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#0b0e14]/95 border border-amber-400/60 text-xs font-semibold text-white shadow-xl pointer-events-none">
            {toastMsg}
          </div>
        )}

        {activeModal === 'garage' && (
          <GarageModal
            selectedCar={selectedCar}
            customization={customization}
            doors={doors}
            onSelectCar={handleSelectCar}
            onUpdateCustomization={handleUpdateCustomization}
            onToggleDoor={handleToggleDoor}
            onSetAllDoors={handleSetAllDoors}
            onRevEngine={handleRevEngineInGarage}
            onClose={handleCloseModal}
          />
        )}

        {activeModal === 'map' && (
          <LaneMapModal
            playerX={telemetry.playerX}
            playerZ={telemetry.playerZ}
            ownedPlaceIds={ownedPlaceIds}
            waypoint={waypoint}
            remotePlayers={remotePlayers}
            onSetWaypoint={setWaypoint}
            onBuyPlace={handleBuyPlace}
            onTeleportToPlace={handleTeleportToPlace}
            onClose={handleCloseModal}
          />
        )}

        {activeModal === 'settings' && (
          <SettingsModal
            settings={settings}
            playMode={playMode}
            playerName={playerName}
            roomCode={roomCode}
            tiltStatus={tiltStatus}
            onUpdateSettings={setSettings}
            onChangePlayMode={setPlayMode}
            onChangePlayerName={setPlayerName}
            onChangeRoomCode={setRoomCode}
            onEnableTiltSensor={handleEnableTiltSensor}
            onCalibrateTilt={handleCalibrateTilt}
            onClose={handleCloseModal}
          />
        )}
      </div>
    </div>
  );
}
