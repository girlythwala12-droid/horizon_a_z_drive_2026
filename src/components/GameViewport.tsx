import { memo, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ProceduralSoundEngine } from '../audio/soundEngine';
import { ENGINE_OPTIONS, findCarByKey, getDefaultCustomization } from '../data/carsAZ';
import { WORLD_PLACES } from '../data/worldMap';
import { DrivingPhysics, type ControlInputs } from '../engine/drivingPhysics';
import { SelfDriveNavigator } from '../engine/selfDriveAI';
import { isPointInsidePlace, WalkingPhysics } from '../engine/walkingPhysics';
import {
  animateCarDoors,
  buildProceduralCar,
  updateCarExhaustFlames,
  updateCarLights,
  type CarRig,
} from '../three/carBuilder';
import {
  animateMinecraftPerson,
  buildMinecraftPerson,
  PLAYER_SKIN_PRESET,
} from '../three/characterBuilder';
import { buildOutsideGarage, type OutsideGarageHandles } from '../three/garageBuilder';
import {
  createCloudSpriteTexture,
  createContactShadowTexture,
  createNameplateTexture,
  createSkyEquirectTexture,
  createSunGlowTexture,
} from '../three/proceduralTextures';
import { buildPoliceSystem } from '../three/policeManager';
import { buildOpenWorld, type ColliderBox, type WorldHandles } from '../three/worldBuilder';
import type {
  CarSpec,
  CustomizationConfig,
  DoorState,
  GameSettings,
  PlayerControlMode,
  PlayMode,
  RemotePlayerData,
  SceneLocationMode,
  TelemetryState,
  VehicleLightState,
  WalkCameraMode,
  WorldPlace,
} from '../types/game';

export interface WalkControlInputs {
  moveForward: number;
  moveRight: number;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
  dash: boolean;
  lookYawDelta?: number;
  lookPitchDelta?: number;
  centerCamTrigger?: number;
}

export interface NearbyCarTarget {
  id: string;
  spec: CarSpec;
  x: number;
  z: number;
  rotY: number;
}

interface GameViewportProps {
  car: CarSpec;
  customization: CustomizationConfig;
  customByLetter: Record<string, CustomizationConfig>;
  doors: DoorState;
  lights: VehicleLightState;
  settings: GameSettings;
  playMode: PlayMode;
  sceneMode: SceneLocationMode;
  playerMode: PlayerControlMode;
  walkCamMode?: WalkCameraMode;
  isRotatedPortrait?: boolean;
  hasActiveCarInGarage: boolean;
  activeBayCarId: string | null;
  selfDrive: boolean;
  garageOpen: boolean;
  ownedPlaceIds: Set<string>;
  waypoint: WorldPlace | null;
  remotePlayers: RemotePlayerData[];
  physicsRef: React.MutableRefObject<DrivingPhysics>;
  walkPhysicsRef: React.MutableRefObject<WalkingPhysics>;
  controlInputsRef: React.MutableRefObject<ControlInputs>;
  walkInputsRef: React.MutableRefObject<WalkControlInputs>;
  nearbyCarTargetRef: React.MutableRefObject<NearbyCarTarget | null>;
  soundRef: React.MutableRefObject<ProceduralSoundEngine>;
  onTelemetry: (t: TelemetryState) => void;
  onBroadcastPlayerState: (t: TelemetryState) => void;
  onSelfDriveArrived?: () => void;
  onAutoExitGarageToCity?: () => void;
  onPoliceAlert?: (reason: string) => void;
  onPoliceCleared?: (outcome: 'escaped' | 'ticketed') => void;
}

interface TrafficCar {
  rig: CarRig;
  axis: 'x' | 'z';
  lanePos: number;
  dir: 1 | -1;
  pos: number;
  speed: number;
}

interface RemoteCarEntry {
  data: RemotePlayerData;
  rig: CarRig;
  nameSprite: THREE.Sprite;
  nameTex: THREE.CanvasTexture;
  targetX: number;
  targetZ: number;
  targetRotY: number;
}

const _camDesired = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _tempVec = new THREE.Vector3();
const _smokeMat4 = new THREE.Matrix4();
const _smokePos = new THREE.Vector3();
const _smokeQuat = new THREE.Quaternion();
const _smokeScale = new THREE.Vector3();

export const GameViewport = memo(function GameViewport({
  car,
  customization,
  customByLetter,
  doors,
  lights,
  settings,
  playMode,
  sceneMode,
  playerMode,
  walkCamMode = 'third_person',
  isRotatedPortrait = false,
  hasActiveCarInGarage,
  activeBayCarId,
  selfDrive,
  garageOpen,
  ownedPlaceIds,
  waypoint,
  remotePlayers,
  physicsRef,
  walkPhysicsRef,
  controlInputsRef,
  walkInputsRef,
  nearbyCarTargetRef,
  soundRef,
  onTelemetry,
  onBroadcastPlayerState,
  onSelfDriveArrived,
  onAutoExitGarageToCity,
  onPoliceAlert,
  onPoliceCleared,
}: GameViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const carRef = useRef(car);
  const customRef = useRef(customization);
  const customByLetterRef = useRef(customByLetter);
  const doorsRef = useRef(doors);
  const lightsRef = useRef(lights);
  const settingsRef = useRef(settings);
  const playModeRef = useRef(playMode);
  const sceneModeRef = useRef(sceneMode);
  const playerModeRef = useRef(playerMode);
  const walkCamModeRef = useRef(walkCamMode);
  const isRotatedPortraitRef = useRef(isRotatedPortrait);
  const hasActiveCarInGarageRef = useRef(hasActiveCarInGarage);
  const activeBayCarIdRef = useRef(activeBayCarId);
  const selfDriveRef = useRef(selfDrive);
  const garageOpenRef = useRef(garageOpen);
  const ownedRef = useRef(ownedPlaceIds);
  const waypointRef = useRef(waypoint);
  const remoteListRef = useRef(remotePlayers);
  const onTelemetryRef = useRef(onTelemetry);
  const onBroadcastRef = useRef(onBroadcastPlayerState);
  const onSelfDriveArrivedRef = useRef(onSelfDriveArrived);
  const onAutoExitGarageToCityRef = useRef(onAutoExitGarageToCity);
  const onPoliceAlertRef = useRef(onPoliceAlert);
  const onPoliceClearedRef = useRef(onPoliceCleared);

  carRef.current = car;
  customRef.current = customization;
  customByLetterRef.current = customByLetter;
  doorsRef.current = doors;
  lightsRef.current = lights;
  settingsRef.current = settings;
  playModeRef.current = playMode;
  sceneModeRef.current = sceneMode;
  playerModeRef.current = playerMode;
  walkCamModeRef.current = walkCamMode;
  isRotatedPortraitRef.current = isRotatedPortrait;
  hasActiveCarInGarageRef.current = hasActiveCarInGarage;
  activeBayCarIdRef.current = activeBayCarId;
  selfDriveRef.current = selfDrive;
  garageOpenRef.current = garageOpen;
  ownedRef.current = ownedPlaceIds;
  waypointRef.current = waypoint;
  remoteListRef.current = remotePlayers;
  onTelemetryRef.current = onTelemetry;
  onBroadcastRef.current = onBroadcastPlayerState;
  onSelfDriveArrivedRef.current = onSelfDriveArrived;
  onAutoExitGarageToCityRef.current = onAutoExitGarageToCity;
  onPoliceAlertRef.current = onPoliceAlert;
  onPoliceClearedRef.current = onPoliceCleared;

  const rebuildPlayerCarFnRef = useRef<(() => void) | null>(null);
  const rebuildGarageCarsFnRef = useRef<(() => void) | null>(null);
  const updateSkyFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    rebuildPlayerCarFnRef.current?.();
  }, [car, customization]);

  useEffect(() => {
    rebuildGarageCarsFnRef.current?.();
  }, [customByLetter]);

  useEffect(() => {
    updateSkyFnRef.current?.();
  }, [settings.timeOfDay]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    let activeSkyEquirect: THREE.CanvasTexture | null = null;
    let activeEnvMap: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.15,
      650
    );
    camera.position.set(0, 1.8, -5.0);

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.08;
    orbitControls.minDistance = 2.6;
    orbitControls.maxDistance = 16;
    orbitControls.maxPolarAngle = Math.PI * 0.47;
    orbitControls.enabled = false;

    // 3-Point Outdoor Sunlight Rig
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x3b4d32, 0.92);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.25);
    sunLight.position.set(95, 115, -60);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 260;
    const d = 34;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.025;
    sunLight.shadow.radius = 2.0;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.62);
    rimLight.position.set(-70, 50, 80);
    scene.add(rimLight);

    const sunGlowTex = createSunGlowTexture();
    const sunSpriteMat = new THREE.SpriteMaterial({
      map: sunGlowTex,
      color: 0xfff8dc,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(64, 64, 1);
    scene.add(sunSprite);

    const cloudTex = createCloudSpriteTexture();
    const cloudMat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false,
    });
    const clouds: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; speed: number }> = [];
    for (let c = 0; c < 22; c++) {
      const sp = new THREE.Sprite(cloudMat);
      const angle = (c / 22) * Math.PI * 2 + (c % 3) * 0.2;
      const radius = 140 + (c % 4) * 42;
      const cx = Math.cos(angle) * radius;
      const cz = Math.sin(angle) * radius;
      const cy = 62 + (c % 5) * 9;
      const wScale = 44 + (c % 4) * 14;
      sp.scale.set(wScale, wScale * 0.48, 1);
      sp.position.set(cx, cy, cz);
      scene.add(sp);
      clouds.push({
        sprite: sp,
        baseX: cx,
        baseY: cy,
        baseZ: cz,
        speed: 1.2 + (c % 3) * 0.5,
      });
    }

    const applySkyMood = () => {
      const isSunset = settingsRef.current.timeOfDay === 'sunset';
      if (activeSkyEquirect) activeSkyEquirect.dispose();
      if (activeEnvMap) activeEnvMap.dispose();

      activeSkyEquirect = createSkyEquirectTexture(isSunset);
      activeEnvMap = pmremGenerator.fromEquirectangular(activeSkyEquirect).texture;
      scene.background = activeSkyEquirect;
      scene.environment = activeEnvMap;

      const fogColor = isSunset ? 0xf3a678 : 0xc6e6fb;
      scene.fog = new THREE.Fog(fogColor, 65, 290);
      if (isSunset) {
        sunLight.color.setHex(0xfb923c);
        sunLight.intensity = 1.95;
        hemiLight.color.setHex(0xfde68a);
        hemiLight.groundColor.setHex(0x3b2f4a);
        sunSpriteMat.color.setHex(0xffb470);
        cloudMat.color.setHex(0xffd7b8);
      } else {
        sunLight.color.setHex(0xfffbeb);
        sunLight.intensity = 2.25;
        hemiLight.color.setHex(0xbfe8ff);
        hemiLight.groundColor.setHex(0x3f5e36);
        sunSpriteMat.color.setHex(0xfff8dc);
        cloudMat.color.setHex(0xffffff);
      }
    };
    applySkyMood();
    updateSkyFnRef.current = applySkyMood;

    // Build Both Open City World AND Dedicated Outside Showroom Garage
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    const world: WorldHandles = buildOpenWorld(maxAniso, shadowTex);
    scene.add(world.group);

    const outsideGarage: OutsideGarageHandles = buildOutsideGarage(
      maxAniso,
      shadowTex,
      customByLetterRef.current
    );
    scene.add(outsideGarage.group);

    rebuildGarageCarsFnRef.current = () => {
      outsideGarage.rebuildShowcaseCarColors(customByLetterRef.current);
    };

    // Build Player Car (with visible Minecraft-style driver seated inside)
    let playerRig: CarRig = buildProceduralCar(carRef.current, customRef.current, shadowTex, !isSoftwareGl);
    scene.add(playerRig.root);

    // Build On-Foot Minecraft-style Player Character
    const playerPersonRig = buildMinecraftPerson(PLAYER_SKIN_PRESET, 1.0);
    playerPersonRig.root.visible = false;
    scene.add(playerPersonRig.root);

    rebuildPlayerCarFnRef.current = () => {
      const prevPos = playerRig.root.position.clone();
      const prevRot = playerRig.root.rotation.y;
      scene.remove(playerRig.root);
      playerRig.dispose();
      playerRig = buildProceduralCar(carRef.current, customRef.current, shadowTex, !isSoftwareGl);
      playerRig.root.position.copy(prevPos);
      playerRig.root.rotation.y = prevRot;
      scene.add(playerRig.root);
    };

    // Build Single-Player Cruising Traffic Cars along 4-lane city roads
    const trafficCars: TrafficCar[] = [];
    const trafficSpecs = [
      { letter: 'toyota_hilux', axis: 'x' as const, lanePos: -46, dir: 1 as const, start: -120, speed: 12 },
      { letter: 'vw_golf_gti', axis: 'x' as const, lanePos: -54, dir: -1 as const, start: 90, speed: 14 },
      { letter: 'jeep_wrangler', axis: 'x' as const, lanePos: 54, dir: 1 as const, start: -60, speed: 11 },
      { letter: 'ford_mustang', axis: 'z' as const, lanePos: 4, dir: 1 as const, start: -130, speed: 13 },
      { letter: 'lamborghini_urus', axis: 'z' as const, lanePos: -4, dir: -1 as const, start: 100, speed: 15 },
      { letter: 'bmw_m4', axis: 'z' as const, lanePos: 146, dir: 1 as const, start: -90, speed: 12 },
    ];
    for (const tc of trafficSpecs) {
      const spec = findCarByKey(tc.letter);
      const rig = buildProceduralCar(spec, getDefaultCustomization(spec), shadowTex, false, PLAYER_SKIN_PRESET, 'exterior');
      scene.add(rig.root);
      trafficCars.push({
        rig,
        axis: tc.axis,
        lanePos: tc.lanePos,
        dir: tc.dir,
        pos: tc.start,
        speed: tc.speed,
      });
    }

    const remoteEntries = new Map<string, RemoteCarEntry>();

    // Build City Police Patrol & Pursuit Cruisers
    const police = buildPoliceSystem(shadowTex);
    scene.add(police.group);

    // Pooled Zero-GC Rear Tire Drift Smoke (1 single InstancedMesh draw call)
    const SMOKE_COUNT = 44;
    const smokeGeo = new THREE.IcosahedronGeometry(0.32, 0);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_COUNT);
    smokeMesh.frustumCulled = false;
    scene.add(smokeMesh);
    const smokePool = Array.from({ length: SMOKE_COUNT }, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.75,
    }));
    _smokeScale.set(0, 0, 0);
    _smokePos.set(0, -10, 0);
    _smokeMat4.compose(_smokePos, _smokeQuat, _smokeScale);
    for (let i = 0; i < SMOKE_COUNT; i++) {
      smokeMesh.setMatrixAt(i, _smokeMat4);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    let smokeCursor = 0;
    let smokeEmitTimer = 0;
    let smokeHadActive = false;

    // Drag-to-look 2D orbit yaw + pitch while walking on foot
    let walkCamYaw = 0;
    let walkCamPitch = 0.22;
    let lastCenterTrigger = 0;
    let draggingLook = false;
    let lastLookX = 0;
    let lastLookY = 0;

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerModeRef.current === 'walking' && !garageOpenRef.current) {
        draggingLook = true;
        lastLookX = e.clientX;
        lastLookY = e.clientY;
      }
    };
    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!draggingLook) return;
      const rawDx = e.clientX - lastLookX;
      const rawDy = e.clientY - lastLookY;
      lastLookX = e.clientX;
      lastLookY = e.clientY;
      const dx = isRotatedPortraitRef.current ? rawDy : rawDx;
      const dy = isRotatedPortraitRef.current ? -rawDx : rawDy;
      walkCamYaw -= dx * 0.0075;
      walkCamPitch = Math.max(-0.35, Math.min(0.75, walkCamPitch + dy * 0.0055));
    };
    const onCanvasPointerUp = () => {
      draggingLook = false;
    };
    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    const selfDriveNav = new SelfDriveNavigator();
    let prevSelfDrive = false;
    let arrivedNotified = false;
    let garageOrbitAngle = 0.6;
    let frameId = 0;
    let uiEmitTimer = 0;
    let mpEmitTimer = 0;
    let lastBlinkState = false;
    let lastInsidePlaceId: string | null = null;
    let garageExitCooldown = 0;
    let carHitCooldown = 0;
    let wasWalking = false;
    let prevSceneMode: SceneLocationMode = sceneModeRef.current;
    let exhaustFlameTimer = 0;
    let exhaustFlamePeak = 0;
    let exhaustSoundCooldown = 0;
    let prevExhaustGear = -99;
    let prevExhaustThrottle = 0;
    let prevExhaustRpm = 950;
    let disposed = false;

    const dynamicGarageColliders: ColliderBox[] = [];
    const dynamicCityColliders: ColliderBox[] = [];

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const syncRemoteCars = (delta: number, isCity: boolean) => {
      const activeList = playModeRef.current === 'multiplayer' && isCity ? remoteListRef.current : [];
      if (activeList.length === 0 && remoteEntries.size === 0) return;
      const activeIds = new Set(activeList.map((r) => r.id));

      for (const [id, entry] of remoteEntries.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(entry.rig.root);
          entry.rig.dispose();
          entry.nameTex.dispose();
          entry.nameSprite.material.dispose();
          remoteEntries.delete(id);
        }
      }

      for (const rp of activeList) {
        let entry = remoteEntries.get(rp.id);
        if (
          !entry ||
          entry.data.carLetter !== rp.carLetter ||
          entry.data.color !== rp.color ||
          entry.data.finish !== rp.finish ||
          entry.data.rimStyle !== rp.rimStyle ||
          entry.data.rimColor !== rp.rimColor ||
          entry.data.tireStyle !== rp.tireStyle ||
          entry.data.bumperStyle !== rp.bumperStyle ||
          entry.data.turboStyle !== rp.turboStyle ||
          entry.data.engineType !== rp.engineType ||
          entry.data.spoilerStyle !== rp.spoilerStyle ||
          entry.data.rideHeight !== rp.rideHeight ||
          entry.data.interiorTheme !== rp.interiorTheme ||
          entry.data.steeringWheelStyle !== rp.steeringWheelStyle ||
          entry.data.exhaustStyle !== rp.exhaustStyle ||
          entry.data.caliperColor !== rp.caliperColor
        ) {
          if (entry) {
            scene.remove(entry.rig.root);
            entry.rig.dispose();
            entry.nameTex.dispose();
            entry.nameSprite.material.dispose();
          }
          const spec = findCarByKey(rp.carLetter);
          const defCfg = getDefaultCustomization(spec);
          const cfg = {
            ...defCfg,
            color: rp.color,
            finish: rp.finish,
            rimStyle: rp.rimStyle,
            rimColor: rp.rimColor ?? defCfg.rimColor,
            tireStyle: rp.tireStyle,
            bumperStyle: rp.bumperStyle,
            turboStyle: rp.turboStyle,
            engineType: rp.engineType ?? defCfg.engineType,
            spoilerStyle: rp.spoilerStyle,
            rideHeight: rp.rideHeight ?? defCfg.rideHeight,
            interiorTheme: rp.interiorTheme ?? defCfg.interiorTheme,
            steeringWheelStyle: rp.steeringWheelStyle ?? defCfg.steeringWheelStyle,
            exhaustStyle: rp.exhaustStyle ?? defCfg.exhaustStyle,
            caliperColor: rp.caliperColor ?? defCfg.caliperColor,
          };
          const rig = buildProceduralCar(spec, cfg, shadowTex, false, PLAYER_SKIN_PRESET, 'exterior');
          rig.root.position.set(rp.x, rp.y, rp.z);
          rig.root.rotation.y = rp.rotY;

          const nameTex = createNameplateTexture(rp.name, '#06b6d4');
          const spriteMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true });
          const nameSprite = new THREE.Sprite(spriteMat);
          nameSprite.position.set(0, 2.35, 0);
          nameSprite.scale.set(2.4, 0.6, 1);
          rig.root.add(nameSprite);

          scene.add(rig.root);
          entry = {
            data: rp,
            rig,
            nameSprite,
            nameTex,
            targetX: rp.x,
            targetZ: rp.z,
            targetRotY: rp.rotY,
          };
          remoteEntries.set(rp.id, entry);
        } else {
          entry.data = rp;
          entry.targetX = rp.x;
          entry.targetZ = rp.z;
          entry.targetRotY = rp.rotY;
        }

        entry.rig.root.position.x = THREE.MathUtils.damp(entry.rig.root.position.x, entry.targetX, 10, delta);
        entry.rig.root.position.z = THREE.MathUtils.damp(entry.rig.root.position.z, entry.targetZ, 10, delta);
        entry.rig.root.rotation.y = entry.targetRotY;
        animateCarDoors(entry.rig, rp.doors, delta);
        const remoteBlink = Math.floor(clock.getElapsedTime() / 0.42) % 2 === 0;
        updateCarLights(
          entry.rig,
          rp.lights ?? { headlights: 'low', indicators: 'off' },
          remoteBlink,
          rp.speed < 0.5,
          false,
          delta
        );
      }
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const blinkOn = Math.floor(elapsed / 0.42) % 2 === 0;

      const isGarageScene = sceneModeRef.current === 'outside_garage';
      const isWalking = playerModeRef.current === 'walking';
      const physics = physicsRef.current;
      const walkPhysics = walkPhysicsRef.current;

      world.group.visible = !isGarageScene;
      outsideGarage.group.visible = isGarageScene;
      sunSprite.visible = !isGarageScene;
      for (const cl of clouds) cl.sprite.visible = !isGarageScene;

      const playerRefX = isWalking ? walkPhysics.x : physics.x;
      const playerRefZ = isWalking ? walkPhysics.z : physics.z;

      // Update showcase & parked bay car visibility (hide whichever car player is currently driving + distance-cull far parked cars)
      for (const sc of outsideGarage.showcaseCars) {
        sc.rig.root.visible = sc.id !== activeBayCarIdRef.current;
      }
      for (const bc of world.parkedBayCars) {
        if (isGarageScene || bc.id === activeBayCarIdRef.current) {
          bc.rig.root.visible = false;
        } else {
          const dx = bc.x - playerRefX;
          const dz = bc.z - playerRefZ;
          bc.rig.root.visible = dx * dx + dz * dz < 24025; // 155m cull radius
        }
      }

      if (garageExitCooldown > 0) garageExitCooldown -= delta;

      // Build active colliders list
      let activeColliders: ColliderBox[];
      if (isGarageScene) {
        dynamicGarageColliders.length = 0;
        for (const c of outsideGarage.colliders) dynamicGarageColliders.push(c);
        for (const sc of outsideGarage.showcaseCars) {
          if (sc.rig.root.visible) {
            dynamicGarageColliders.push({
              minX: sc.x - 1.35,
              maxX: sc.x + 1.35,
              minZ: sc.z - 2.15,
              maxZ: sc.z + 2.15,
            });
          }
        }
        if (isWalking && hasActiveCarInGarageRef.current) {
          dynamicGarageColliders.push({
            minX: physics.x - 1.25,
            maxX: physics.x + 1.25,
            minZ: physics.z - 2.15,
            maxZ: physics.z + 2.15,
          });
        }
        activeColliders = dynamicGarageColliders;
      } else {
        if (isWalking) {
          dynamicCityColliders.length = 0;
          for (const c of world.colliders) dynamicCityColliders.push(c);
          dynamicCityColliders.push({
            minX: physics.x - 1.25,
            maxX: physics.x + 1.25,
            minZ: physics.z - 2.15,
            maxZ: physics.z + 2.15,
          });
          activeColliders = dynamicCityColliders;
        } else {
          activeColliders = world.colliders;
        }
      }

      const isSelfDriveActive = !isWalking && !isGarageScene && selfDriveRef.current && !garageOpenRef.current;
      if (isSelfDriveActive && !prevSelfDrive) {
        selfDriveNav.reset(physics.x, physics.z);
        arrivedNotified = false;
      }
      prevSelfDrive = isSelfDriveActive;

      let activeInputs = controlInputsRef.current;
      let autoIndicator = lightsRef.current.indicators;

      if (garageOpenRef.current || isWalking) {
        activeInputs = { throttle: 0, brake: 1, clutch: 0, steer: 0, handbrake: true };
      } else if (isSelfDriveActive) {
        const sd = selfDriveNav.compute(
          delta,
          physics.x,
          physics.z,
          physics.rotY,
          physics.speed,
          waypointRef.current,
          activeColliders
        );
        activeInputs = sd.inputs;
        if (lightsRef.current.indicators === 'off' && sd.autoIndicator !== 'off') {
          autoIndicator = sd.autoIndicator;
        }
        if (sd.arrivedAtWaypoint && !arrivedNotified) {
          arrivedNotified = true;
          onSelfDriveArrivedRef.current?.();
        } else if (!sd.arrivedAtWaypoint) {
          arrivedNotified = false;
        }
      }

      if (blinkOn !== lastBlinkState) {
        lastBlinkState = blinkOn;
        if (autoIndicator !== 'off' && !isWalking) {
          soundRef.current.playIndicatorTick(blinkOn);
        }
      }

      // Step Car Physics (parked cleanly if walking, active if driving)
      const telemetry = physics.step(
        delta,
        activeInputs,
        carRef.current,
        customRef.current,
        settingsRef.current,
        activeColliders
      );

      // Keep car inside garage bounds until driving straight out the exit gate (+Z >= 20.5)
      if (isGarageScene && !isWalking && hasActiveCarInGarageRef.current) {
        physics.x = Math.max(-24.5, Math.min(24.5, physics.x));
        physics.z = Math.max(-20.5, Math.min(24, physics.z));
        if (physics.z >= outsideGarage.exitGateZ && Math.abs(physics.x) <= 7.2 && garageExitCooldown <= 0) {
          garageExitCooldown = 1.5;
          onAutoExitGarageToCityRef.current?.();
        }
      }

      // Step Walking Physics & Person Animation if on foot
      let insidePlace: WorldPlace | null = null;
      if ((isWalking && !wasWalking) || sceneModeRef.current !== prevSceneMode) {
        walkCamYaw = walkPhysics.rotY;
      }
      wasWalking = isWalking;
      prevSceneMode = sceneModeRef.current;

      if (isWalking && !garageOpenRef.current) {
        const wi = walkInputsRef.current;
        if (wi.lookYawDelta) {
          walkCamYaw += wi.lookYawDelta * delta * 2.8;
        }
        if (wi.lookPitchDelta) {
          walkCamPitch = Math.max(-0.35, Math.min(0.75, walkCamPitch + wi.lookPitchDelta * delta * 2.0));
        }
        if (wi.centerCamTrigger && wi.centerCamTrigger !== lastCenterTrigger) {
          lastCenterTrigger = wi.centerCamTrigger;
          walkCamYaw = walkPhysics.rotY;
          walkCamPitch = 0.20;
        }

        walkPhysics.step(
          delta,
          wi.moveForward,
          wi.moveRight,
          wi.sprint,
          wi.jump,
          walkCamYaw,
          activeColliders,
          isGarageScene
            ? { minX: -25.6, maxX: 25.6, minZ: -21.6, maxZ: 21.8 }
            : { minX: -212, maxX: 212, minZ: -205, maxZ: 175 },
          wi.crouch,
          wi.dash
        );
        // Only gently center camera when walking nearly straight forward so diagonal/strafe directions stay exact
        if (!draggingLook && !wi.lookYawDelta && wi.moveForward > 0.5 && Math.abs(wi.moveRight) < 0.12) {
          let diff = walkPhysics.rotY - walkCamYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          walkCamYaw += diff * Math.min(1, delta * 2.2);
        }

        const isFirstPersonWalk = walkCamModeRef.current === 'first_person';
        playerPersonRig.root.visible = !isFirstPersonWalk;
        playerPersonRig.root.position.set(walkPhysics.x, walkPhysics.y, walkPhysics.z);
        playerPersonRig.root.rotation.y = walkPhysics.rotY;
        animateMinecraftPerson(
          playerPersonRig,
          walkPhysics.speed,
          elapsed,
          false,
          0,
          delta,
          {
            isCrouching: walkPhysics.isCrouching,
            isAirborne: !walkPhysics.isGrounded,
            isDashing: walkPhysics.isDashing,
          }
        );
      } else {
        playerPersonRig.root.visible = false;
      }

      // Show or hide active player car mesh (in Outside Garage, only visible once player enters/owns one or in garage modal)
      const showPlayerCar = !isGarageScene || hasActiveCarInGarageRef.current || garageOpenRef.current;
      playerRig.root.visible = showPlayerCar;
      playerRig.root.position.set(physics.x, 0, physics.z);
      playerRig.root.rotation.y = physics.rotY;
      playerRig.bodyGroup.rotation.z = physics.rollTilt;
      playerRig.bodyGroup.rotation.x = physics.pitchTilt;
      playerRig.frontLeftKnuckle.rotation.y = physics.smoothSteer;
      playerRig.frontRightKnuckle.rotation.y = physics.smoothSteer;
      playerRig.steeringWheelMesh.rotation.z = -physics.smoothSteer * 2.2;

      const camMode = settingsRef.current.cameraView;
      if (playerRig.driverRig) {
        // Seated Minecraft driver visible inside car whenever driving & not in 1st-person interior view
        playerRig.driverRig.root.visible = !isWalking && (camMode !== 'interior' || garageOpenRef.current);
        animateMinecraftPerson(
          playerRig.driverRig,
          physics.speed,
          elapsed,
          true,
          physics.smoothSteer,
          delta
        );
      }

      const speedNorm = Math.min(1, telemetry.speedKmh / 320);
      const rpmNorm = Math.min(1, Math.max(0, (telemetry.rpm - 800) / 7600));
      playerRig.speedNeedlePivot.rotation.z = -2.1 + speedNorm * 4.2;
      playerRig.rpmNeedlePivot.rotation.z = -2.1 + rpmNorm * 4.2;

      for (const w of playerRig.wheels) {
        w.rotation.x = physics.wheelSpin;
      }

      const isBrakingOrHb = activeInputs.brake > 0.1 || activeInputs.handbrake;
      updateCarLights(
        playerRig,
        { headlights: lightsRef.current.headlights, indicators: autoIndicator },
        blinkOn,
        isBrakingOrHb,
        activeInputs.handbrake,
        delta
      );
      animateCarDoors(playerRig, doorsRef.current, delta);

      // Exhaust Pipe Flame & Backfire Triggers (gear shifts, high-RPM lift-off, redline & garage revs)
      if (exhaustSoundCooldown > 0) exhaustSoundCooldown -= delta;
      if (exhaustFlameTimer > 0) exhaustFlameTimer = Math.max(0, exhaustFlameTimer - delta);

      const shiftedAtSpeed =
        !isWalking &&
        showPlayerCar &&
        prevExhaustGear !== -99 &&
        telemetry.gearIndex !== prevExhaustGear &&
        (telemetry.rpm > 2400 || telemetry.speedKmh > 18);
      const liftOffOverrun =
        showPlayerCar &&
        prevExhaustThrottle > 0.4 &&
        activeInputs.throttle < 0.18 &&
        prevExhaustRpm > 3200;
      const garageRevSpike =
        garageOpenRef.current && physics.rpm - prevExhaustRpm > 1200;

      if (shiftedAtSpeed || liftOffOverrun || garageRevSpike) {
        exhaustFlameTimer = Math.max(exhaustFlameTimer, liftOffOverrun || garageRevSpike ? 0.52 : 0.3);
        exhaustFlamePeak = liftOffOverrun || garageRevSpike ? 1.3 : 1.1;
        if (exhaustSoundCooldown <= 0 && !garageRevSpike) {
          exhaustSoundCooldown = 0.24;
          soundRef.current.playExhaustBackfire(liftOffOverrun ? 1.2 : 0.95);
        }
      }

      const redlineIntensity =
        !isWalking && showPlayerCar && activeInputs.throttle > 0.55 && telemetry.rpm > 5900
          ? 0.65 + ((telemetry.rpm - 5900) / 2400) * 0.55
          : 0;
      if (redlineIntensity > 0.85 && prevExhaustRpm <= 6400 && exhaustSoundCooldown <= 0) {
        exhaustSoundCooldown = 0.38;
        soundRef.current.playExhaustBackfire(1.05);
      }

      prevExhaustGear = telemetry.gearIndex;
      prevExhaustThrottle = activeInputs.throttle;
      prevExhaustRpm = telemetry.rpm;

      const burstIntensity =
        exhaustFlameTimer > 0 ? exhaustFlamePeak * Math.min(1, exhaustFlameTimer / 0.18) : 0;
      const flameIntensity = showPlayerCar ? Math.max(burstIntensity, redlineIntensity) : 0;
      const isBlueHotFlame =
        customRef.current.exhaustStyle === 'quad_ti' ||
        customRef.current.exhaustStyle === 'center_hyper' ||
        customRef.current.turboStyle === 'nitro_biturbo' ||
        customRef.current.turboStyle === 'quad_carbon';
      updateCarExhaustFlames(playerRig, flameIntensity, elapsed, isBlueHotFlame);
      const isExhaustFiring = flameIntensity > 0.08;

      // Rear Tire Drift Smoke Update (Zero-GC Pooled InstancedMesh)
      const isTireSmoking =
        !isWalking &&
        showPlayerCar &&
        (Boolean(telemetry.isDrifting) || (activeInputs.handbrake && Math.abs(physics.speed) > 4.0));
      if (isTireSmoking) {
        smokeEmitTimer += delta;
        if (smokeEmitTimer >= 0.036) {
          smokeEmitTimer = 0;
          const sinC = Math.sin(physics.rotY);
          const cosC = Math.cos(physics.rotY);
          const rearDist = carRef.current.dimensions.length * 0.33;
          const halfTrack = carRef.current.dimensions.width * 0.37;
          for (let side = -1; side <= 1; side += 2) {
            const p = smokePool[smokeCursor];
            smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
            p.active = true;
            p.age = 0;
            p.maxAge = 0.65 + (smokeCursor % 4) * 0.08;
            p.x = physics.x - sinC * rearDist + cosC * (halfTrack * side);
            p.y = 0.24;
            p.z = physics.z - cosC * rearDist - sinC * (halfTrack * side);
            p.vx = -sinC * 1.4 + (Math.random() - 0.5) * 1.1;
            p.vy = 0.9 + Math.random() * 0.7;
            p.vz = -cosC * 1.4 + (Math.random() - 0.5) * 1.1;
          }
        }
      }

      let anySmokeActive = false;
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const p = smokePool[i];
        if (!p.active) continue;
        p.age += delta;
        if (p.age >= p.maxAge) {
          p.active = false;
          _smokePos.set(0, -10, 0);
          _smokeScale.set(0, 0, 0);
          _smokeMat4.compose(_smokePos, _smokeQuat, _smokeScale);
          smokeMesh.setMatrixAt(i, _smokeMat4);
          continue;
        }
        anySmokeActive = true;
        p.x += p.vx * delta;
        p.y += p.vy * delta;
        p.z += p.vz * delta;
        const lifeT = p.age / p.maxAge;
        const sc = lifeT < 0.35 ? 0.55 + lifeT * 3.1 : Math.max(0.01, (1 - lifeT) * 2.55);
        _smokePos.set(p.x, p.y, p.z);
        _smokeScale.set(sc, sc * 0.78, sc);
        _smokeMat4.compose(_smokePos, _smokeQuat, _smokeScale);
        smokeMesh.setMatrixAt(i, _smokeMat4);
      }
      if (anySmokeActive || smokeHadActive) {
        smokeMesh.instanceMatrix.needsUpdate = true;
        smokeHadActive = anySmokeActive;
      }

      // Engine Sound (idles softly when parked/walking)
      const engPitch =
        ENGINE_OPTIONS.find((e) => e.id === customRef.current.engineType)?.pitchMult ?? 1;
      const slipAmt = isWalking
        ? 0
        : Math.abs(physics.lateralVel) / 4.2 +
          (telemetry.isDrifting ? 0.55 : 0) +
          (activeInputs.handbrake && Math.abs(physics.speed) > 3 ? 0.6 : 0);
      soundRef.current.update(
        isWalking ? 0 : telemetry.rpm,
        engPitch,
        isWalking ? 0 : telemetry.turboBoost,
        slipAmt,
        isWalking ? 0 : activeInputs.throttle,
        customRef.current.engineType
      );

      // Update City vs Outside Garage NPCs & Environment
      const activePX = isWalking ? walkPhysics.x : physics.x;
      const activePZ = isWalking ? walkPhysics.z : physics.z;

      if (isGarageScene) {
        outsideGarage.update(elapsed, delta);
      } else {
        world.waterTex.offset.x = (elapsed * 0.015) % 1;
        world.waterTex.offset.y = Math.sin(elapsed * 0.4) * 0.02;
        world.updateNpcs(elapsed, delta, activePX, activePZ);

        for (const [placeId, visual] of world.padVisuals.entries()) {
          const isOwned = ownedRef.current.has(placeId);
          if (visual.lastOwned !== isOwned) {
            visual.lastOwned = isOwned;
            visual.ringMat.color.setHex(isOwned ? 0x10b981 : 0xf59e0b);
          }
          visual.ringMesh.scale.setScalar(1 + Math.sin(elapsed * 2.5) * 0.04);
        }

        if (waypointRef.current) {
          world.waypointBeacon.visible = true;
          world.waypointBeacon.position.set(waypointRef.current.padX, 0, waypointRef.current.padZ);
        } else {
          world.waypointBeacon.visible = false;
        }
      }

      // Check whether walking player is inside ANY House or Business + hide that building's roof cleanly!
      if (!isGarageScene && isWalking) {
        for (const place of WORLD_PLACES) {
          if (isPointInsidePlace(walkPhysics.x, walkPhysics.z, place)) {
            insidePlace = place;
            break;
          }
        }
      }
      const nextInsideId = insidePlace ? insidePlace.id : null;
      if (nextInsideId !== lastInsidePlaceId) {
        if (lastInsidePlaceId) {
          const prevRoofs = world.interiorRoofs.get(lastInsidePlaceId);
          prevRoofs?.forEach((o) => {
            o.visible = true;
          });
        }
        if (nextInsideId) {
          const curRoofs = world.interiorRoofs.get(nextInsideId);
          curRoofs?.forEach((o) => {
            o.visible = false;
          });
        }
        lastInsidePlaceId = nextInsideId;
      }

      // Update nearby place (works both driving and walking!)
      let nearbyPlace: WorldPlace | null = insidePlace;
      if (!nearbyPlace && !isGarageScene) {
        let bestDist = 11.5;
        for (const place of WORLD_PLACES) {
          const dist = Math.hypot(activePX - place.padX, activePZ - place.padZ);
          if (dist < bestDist) {
            bestDist = dist;
            nearbyPlace = place;
          }
        }
      }

      // Check nearest enterable car when walking on foot!
      let nearbyCarId: string | null = null;
      let nearbyCarLabel: string | null = null;
      let nextNearbyTarget: NearbyCarTarget | null = null;
      if (isWalking) {
        let bestCarDist = 3.8;
        if (!isGarageScene || hasActiveCarInGarageRef.current) {
          const dPlayerCar = Math.hypot(walkPhysics.x - physics.x, walkPhysics.z - physics.z);
          if (dPlayerCar < bestCarDist) {
            bestCarDist = dPlayerCar;
            nearbyCarId = 'player_car';
            nearbyCarLabel = `${carRef.current.brand} ${carRef.current.name}`;
            nextNearbyTarget = {
              id: 'player_car',
              spec: carRef.current,
              x: physics.x,
              z: physics.z,
              rotY: physics.rotY,
            };
          }
        }
        if (isGarageScene) {
          for (const sc of outsideGarage.showcaseCars) {
            if (!sc.rig.root.visible) continue;
            const dCar = Math.hypot(walkPhysics.x - sc.x, walkPhysics.z - sc.z);
            if (dCar < bestCarDist) {
              bestCarDist = dCar;
              nearbyCarId = sc.id;
              nearbyCarLabel = `${sc.spec.brand} ${sc.spec.name}`;
              nextNearbyTarget = {
                id: sc.id,
                spec: sc.spec,
                x: sc.x,
                z: sc.z,
                rotY: sc.rotY,
              };
            }
          }
        } else {
          for (const bc of world.parkedBayCars) {
            if (!bc.rig.root.visible) continue;
            const dCar = Math.hypot(walkPhysics.x - bc.x, walkPhysics.z - bc.z);
            if (dCar < bestCarDist) {
              bestCarDist = dCar;
              nearbyCarId = bc.id;
              nearbyCarLabel = `${bc.spec.brand} ${bc.spec.name}`;
              nextNearbyTarget = {
                id: bc.id,
                spec: bc.spec,
                x: bc.x,
                z: bc.z,
                rotY: bc.rotY,
              };
            }
          }
        }
      }
      nearbyCarTargetRef.current = nextNearbyTarget;

      // Update Single-Player Traffic Cars (city only)
      const showTraffic = playModeRef.current === 'single' && !isGarageScene;
      for (const tc of trafficCars) {
        tc.rig.root.visible = showTraffic;
        if (!showTraffic) continue;
        tc.pos += tc.dir * tc.speed * delta;
        if (tc.pos > 185) tc.pos = -185;
        if (tc.pos < -185) tc.pos = 185;
        if (tc.axis === 'x') {
          tc.rig.root.position.set(tc.pos, 0, tc.lanePos);
          tc.rig.root.rotation.y = tc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          tc.rig.root.position.set(tc.lanePos, 0, tc.pos);
          tc.rig.root.rotation.y = tc.dir > 0 ? 0 : Math.PI;
        }
        for (const w of tc.rig.wheels) {
          w.rotation.x += (tc.speed / tc.rig.wheelRadius) * delta;
        }
      }

      syncRemoteCars(delta, !isGarageScene);

      // Detect touching / colliding with another person's car (traffic, parked bay, or multiplayer) -> calls police!
      if (carHitCooldown > 0) carHitCooldown -= delta;
      let carHitReportReason: string | null = null;

      if (!isGarageScene && !isWalking) {
        for (const tc of trafficCars) {
          if (!tc.rig.root.visible) continue;
          const tx = tc.rig.root.position.x;
          const tz = tc.rig.root.position.z;
          const dx = physics.x - tx;
          const dz = physics.z - tz;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.75) {
            const nx = dx / (dist || 0.001);
            const nz = dz / (dist || 0.001);
            const sep = 2.75 - dist;
            physics.x += nx * sep * 0.7;
            physics.z += nz * sep * 0.7;
            physics.speed *= 0.65;
            if (carHitCooldown <= 0) {
              carHitCooldown = 1.6;
              carHitReportReason = 'Driver called the Police after car collision!';
            }
          }
        }

        for (const bc of world.parkedBayCars) {
          if (!bc.rig.root.visible) continue;
          const dx = physics.x - bc.x;
          const dz = physics.z - bc.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.7) {
            const nx = dx / (dist || 0.001);
            const nz = dz / (dist || 0.001);
            const sep = 2.7 - dist;
            physics.x += nx * sep * 0.7;
            physics.z += nz * sep * 0.7;
            physics.speed *= 0.65;
            if (carHitCooldown <= 0) {
              carHitCooldown = 1.6;
              carHitReportReason = 'Parked car owner called the Police!';
            }
          }
        }

        if (playModeRef.current === 'multiplayer') {
          for (const re of remoteEntries.values()) {
            const rx = re.rig.root.position.x;
            const rz = re.rig.root.position.z;
            const dx = physics.x - rx;
            const dz = physics.z - rz;
            const dist = Math.hypot(dx, dz);
            if (dist < 2.75) {
              const nx = dx / (dist || 0.001);
              const nz = dz / (dist || 0.001);
              const sep = 2.75 - dist;
              physics.x += nx * sep * 0.6;
              physics.z += nz * sep * 0.6;
              physics.speed *= 0.65;
              if (carHitCooldown <= 0) {
                carHitCooldown = 1.6;
                carHitReportReason = `${re.data.name} called the Police after car contact!`;
              }
            }
          }
        }
      }

      if (isGarageScene && police.isChasing()) {
        police.clearChase();
      }
      const policeRes = police.update(
        delta,
        elapsed,
        physics.x,
        physics.z,
        telemetry.speedKmh,
        !isWalking && !isGarageScene,
        !isGarageScene,
        world.colliders,
        carHitReportReason
      );

      if (policeRes.pushX !== 0 || policeRes.pushZ !== 0) {
        physics.x += policeRes.pushX;
        physics.z += policeRes.pushZ;
      }
      playerRig.root.position.set(physics.x, 0, physics.z);

      soundRef.current.setPoliceSiren(policeRes.chasing && !isGarageScene);
      if (policeRes.startedEvent) {
        onPoliceAlertRef.current?.(policeRes.startedEvent);
      }
      if (policeRes.endedEvent) {
        onPoliceClearedRef.current?.(policeRes.endedEvent);
      }

      // Keep sun shadow frustum centered near active player
      const isSunsetNow = settingsRef.current.timeOfDay === 'sunset';
      sunLight.position.set(
        activePX + 95,
        isSunsetNow ? 52 : 115,
        activePZ - 60
      );
      sunLight.target.position.set(activePX, 0, activePZ);
      if (!isGarageScene) {
        sunSprite.position.set(
          activePX + 210,
          isSunsetNow ? 92 : 210,
          activePZ - 135
        );
        for (const cl of clouds) {
          const drift = ((elapsed * cl.speed) % 440) - 220;
          cl.sprite.position.set(activePX + cl.baseX + drift * 0.35, cl.baseY, activePZ + cl.baseZ);
        }
      }

      const setCamFov = (target: number, speed = 6) => {
        const nextFov = THREE.MathUtils.damp(camera.fov, target, speed, delta);
        if (Math.abs(nextFov - camera.fov) > 0.015) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
      };

      // Camera Choreography (Garage Modal Orbit + 3 Walking Modes + 5 Driving Views)
      if (garageOpenRef.current) {
        orbitControls.enabled = false;
        garageOrbitAngle += delta * 0.34;
        const orbDist = 4.45;
        const camX = physics.x + Math.sin(physics.rotY + garageOrbitAngle) * orbDist;
        const camZ = physics.z + Math.cos(physics.rotY + garageOrbitAngle) * orbDist;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camX, 8, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.5, 8, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camZ, 8, delta);

        const fwdX = physics.x - camera.position.x;
        const fwdZ = physics.z - camera.position.z;
        const fwdLen = Math.hypot(fwdX, fwdZ) || 1;
        const rightX = -fwdZ / fwdLen;
        const rightZ = fwdX / fwdLen;
        _camLookTarget.set(physics.x - rightX * 1.35, 0.72, physics.z - rightZ * 1.35);
        camera.lookAt(_camLookTarget);
        setCamFov(46, 6);
      } else if (isWalking) {
        orbitControls.enabled = false;
        const sinW = Math.sin(walkCamYaw);
        const cosW = Math.cos(walkCamYaw);
        const isIndoor = insidePlace !== null;
        const wMode = walkCamModeRef.current;
        const crouchEyeDrop = walkPhysics.crouchFactor * 0.36;

        if (wMode === 'first_person') {
          const eyeY = walkPhysics.y + 1.58 - crouchEyeDrop;
          _camDesired.set(walkPhysics.x, eyeY, walkPhysics.z);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 22, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 22, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 22, delta);

          const lookVert = Math.sin(walkCamPitch) * -8;
          _camLookTarget.set(
            camera.position.x + sinW * 8,
            eyeY + lookVert,
            camera.position.z + cosW * 8
          );
          camera.lookAt(_camLookTarget);
          setCamFov(walkPhysics.isSprinting || walkPhysics.isDashing ? 74 : 68, 8);
        } else {
          const isShoulder = wMode === 'shoulder';
          const distBack = isIndoor ? (isShoulder ? 1.55 : 2.15) : (isShoulder ? 1.95 : 3.45);
          const shoulderSide = isShoulder ? 0.48 : 0;
          const pitchLift = Math.sin(walkCamPitch) * distBack * 0.72;
          const heightUp = (isIndoor ? 2.1 : 1.78) - crouchEyeDrop * 0.6 + pitchLift;

          // Right vector perpendicular to (sinW, cosW) is (-cosW, sinW)
          _camDesired.set(
            walkPhysics.x - sinW * distBack - cosW * shoulderSide,
            Math.max(walkPhysics.y + 0.45, walkPhysics.y + heightUp),
            walkPhysics.z - cosW * distBack + sinW * shoulderSide
          );
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 14, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 14, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 14, delta);

          _camLookTarget.set(
            walkPhysics.x + sinW * 1.8 - cosW * (shoulderSide * 0.4),
            walkPhysics.y + 1.24 - crouchEyeDrop - Math.sin(walkCamPitch) * 1.2,
            walkPhysics.z + cosW * 1.8 + sinW * (shoulderSide * 0.4)
          );
          camera.lookAt(_camLookTarget);
          const baseFov = isIndoor ? 58 : isShoulder ? 56 : 53;
          setCamFov(baseFov + (walkPhysics.isSprinting || walkPhysics.isDashing ? 5 : 0), 8);
        }
      } else if (camMode === 'orbit') {
        orbitControls.enabled = true;
        orbitControls.target.set(physics.x, 0.9, physics.z);
        orbitControls.update();
        setCamFov(55, 6);
      } else {
        orbitControls.enabled = false;
        const sinY = Math.sin(physics.rotY);
        const cosY = Math.cos(physics.rotY);

        if (camMode === 'interior') {
          playerRig.interiorEyeAnchor.getWorldPosition(_camDesired);
          camera.position.copy(_camDesired);
          _camLookTarget.set(
            _camDesired.x + sinY * 12,
            _camDesired.y - 0.72,
            _camDesired.z + cosY * 12
          );
          camera.lookAt(_camLookTarget);
          setCamFov(76, 8);
        } else if (camMode === 'hood') {
          playerRig.hoodCamAnchor.getWorldPosition(_camDesired);
          camera.position.copy(_camDesired);
          _camLookTarget.set(
            _camDesired.x + sinY * 16,
            _camDesired.y - 0.3,
            _camDesired.z + cosY * 16
          );
          camera.lookAt(_camLookTarget);
          setCamFov(68 + Math.min(10, telemetry.speedKmh * 0.04), 8);
        } else {
          const distBack = camMode === 'far' ? 5.65 : 3.72;
          const heightUp = camMode === 'far' ? 2.25 : 1.54;
          _camDesired.set(
            physics.x - sinY * distBack,
            heightUp,
            physics.z - cosY * distBack
          );
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 10, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 10, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 10, delta);

          _tempVec.set(physics.x + sinY * 2.1, 0.88, physics.z + cosY * 2.1);
          camera.lookAt(_tempVec);
          const targetFov = (camMode === 'far' ? 51 : 47) + Math.min(7, telemetry.speedKmh * 0.032);
          setCamFov(targetFov, 6);
        }
      }

      renderer.render(scene, camera);

      uiEmitTimer += delta;
      const shouldEmitUi = uiEmitTimer >= 0.08;
      mpEmitTimer += delta;
      const shouldEmitMp = mpEmitTimer >= 0.06 && playModeRef.current === 'multiplayer';

      if (shouldEmitUi || shouldEmitMp) {
        const fullTelemetry: TelemetryState = {
          ...telemetry,
          nearbyPlace,
          insidePlace,
          nearbyCarId,
          nearbyCarLabel,
          playerMode: playerModeRef.current,
          policeChasing: policeRes.chasing,
          policeReason: policeRes.reason,
          playerX: activePX,
          playerZ: activePZ,
          playerRotY: isWalking ? walkPhysics.rotY : physics.rotY,
          walkSpeedMps: isWalking ? Math.round(walkPhysics.speed * 10) / 10 : 0,
          walkSprint: walkPhysics.isSprinting,
          walkCrouch: walkPhysics.isCrouching,
          walkAirborne: !walkPhysics.isGrounded,
          walkDashReady: walkPhysics.dashReady,
          exhaustFlame: isExhaustFiring,
        };

        if (shouldEmitUi) {
          uiEmitTimer = 0;
          onTelemetryRef.current(fullTelemetry);
        }
        if (shouldEmitMp) {
          mpEmitTimer = 0;
          onBroadcastRef.current(fullTelemetry);
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      orbitControls.dispose();
      playerRig.dispose();
      playerPersonRig.dispose();
      trafficCars.forEach((tc) => tc.rig.dispose());
      remoteEntries.forEach((re) => {
        re.rig.dispose();
        re.nameTex.dispose();
        re.nameSprite.material.dispose();
      });
      soundRef.current.setPoliceSiren(false);
      police.dispose();
      scene.remove(smokeMesh);
      smokeGeo.dispose();
      smokeMat.dispose();
      outsideGarage.dispose();
      world.dispose();
      shadowTex.dispose();
      sunGlowTex.dispose();
      sunSpriteMat.dispose();
      cloudTex.dispose();
      cloudMat.dispose();
      if (activeSkyEquirect) activeSkyEquirect.dispose();
      if (activeEnvMap) activeEnvMap.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="absolute inset-0 z-0 bg-[#0b0e14]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b0e14] text-white p-6">
          <div className="max-w-md text-center space-y-2">
            <h2 className="font-display text-xl font-bold">3D Graphics Context Paused</h2>
            <p className="text-sm text-slate-400">
              Your browser temporarily paused WebGL rendering. Reload the page to restore the 3D world.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
