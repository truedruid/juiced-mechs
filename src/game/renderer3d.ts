import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CasinoArenaEngine, ComboAnchor, Enemy, MapShrine } from './engine';
import type { SkinPresetId } from './launcher';
import { getActiveSquadPets } from './pets';

export type CameraPreset = 'iso' | 'chase' | 'top';

const SCALE = 0.05; // 20px = 1 Three.js unit
const MAX_FLOOR_INSTANCES = 2200;
const MAX_PROJ_INSTANCES = 600;
const MAX_PICKUP_INSTANCES = 320;
const MAX_BEAM_INSTANCES = 48;
const MAX_PARTICLE_INSTANCES = 240;
const MAX_RING_INSTANCES = 64;
const MAX_AFTERIMAGE_INSTANCES = 24;
const MAX_LIGHTNING_VERTS = 1024;

function afterDraw(gl: WebGL2RenderingContext, cb: () => void): void {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) {
    requestAnimationFrame(cb);
    return;
  }
  const poll = () => {
    const res = gl.clientWaitSync(sync, 0, 0);
    if (res === gl.ALREADY_SIGNALED || res === gl.CONDITION_SATISFIED) {
      gl.deleteSync(sync);
      requestAnimationFrame(cb);
    } else if (res === gl.WAIT_FAILED) {
      gl.deleteSync(sync);
      requestAnimationFrame(cb);
    } else {
      setTimeout(poll, 4);
    }
  };
  setTimeout(poll, 16);
}

function createDeckTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1624';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.fillRect(0, 0, 6, 6);
  ctx.fillRect(250, 0, 6, 6);
  ctx.fillRect(0, 250, 6, 6);
  ctx.fillRect(250, 250, 6, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeMat(color: number, emissive = 0x000000, emissiveIntensity = 0, metalness = 0.45, roughness = 0.42): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    metalness,
    roughness,
  });
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) m.dispose();
      } else {
        mesh.material.dispose();
      }
    }
  });
}

interface EnemyVisual {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  shadow: THREE.Mesh;
  telegraphRing?: THREE.Mesh;
  shieldDome?: THREE.Mesh;
  archetype: Enemy['archetype'];
}

export class ArenaRenderer3D {
  readonly container: HTMLElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly overlayCanvas: HTMLCanvasElement;
  readonly overlayCtx: CanvasRenderingContext2D | null;
  readonly isSoftwareGl: boolean;

  private pmremEnv: THREE.Texture;
  private deckTex: THREE.CanvasTexture;
  private floorMesh: THREE.Mesh;
  private keyLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private cameraPreset: CameraPreset = 'iso';
  private skinPreset: SkinPresetId = 'chassis_amber';
  private neonVfxEnabled = false;
  private showDamageText = false;
  private lastFrameMs = 16.7;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // Dynamic Pooled Combat PointLights (GPU only)
  private playerLight: THREE.PointLight | null = null;
  private flashLights: Array<{ light: THREE.PointLight; life: number; maxLife: number }> = [];
  private flashCursor = 0;
  private lastRingIdCount = 0;

  // Camera tracking state
  private camPos = new THREE.Vector3(22, 23, 31);
  private camLook = new THREE.Vector3(22, 0.5, 14);
  private currentFov = 46;
  private raycaster = new THREE.Raycaster();
  private ndcVec = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rayHit = new THREE.Vector3();

  // Track Corridor Visuals
  private trackGroup = new THREE.Group();
  private topRailMat: THREE.MeshStandardMaterial;
  private botRailMat: THREE.MeshStandardMaterial;
  private chevronGroup = new THREE.Group();

  // Player Visual Group
  private playerGroup = new THREE.Group();
  private playerChassisMat: THREE.MeshStandardMaterial;
  private playerVisorMat: THREE.MeshStandardMaterial;
  private playerArmPodMat: THREE.MeshStandardMaterial;
  private playerWingL: THREE.Mesh;
  private playerWingR: THREE.Mesh;
  private playerThruster: THREE.Mesh;
  private playerChargeRing: THREE.Mesh;
  private playerShadow: THREE.Mesh;
  private aimDot: THREE.Mesh;
  private aimLine: THREE.Line;
  private aimLinePositions = new Float32Array(6);

  // Dash/Jump Motion Afterimage Ring Buffer
  private afterimages: Array<{ x: number; y: number; z: number; yaw: number; life: number; maxLife: number; color: number }> = [];
  private afterimageSpawnCd = 0;
  private afterimageInstanced: THREE.InstancedMesh;

  // Pooled Object Maps
  private enemyMap = new Map<number, EnemyVisual>();
  private petMap = new Map<number, THREE.Group>();
  private anchorMap = new Map<number, { group: THREE.Group; coreMat: THREE.MeshStandardMaterial }>();
  private shrineMap = new Map<number, { group: THREE.Group; ring: THREE.Mesh }>();
  private obstacleMap = new Map<number, { group: THREE.Group; mainMat: THREE.MeshStandardMaterial; wire: THREE.LineSegments }>();
  private portalGroup = new THREE.Group();
  private portalOuterRing: THREE.Mesh;
  private portalInnerRing: THREE.Mesh;
  private steamPool: THREE.Mesh[] = [];

  // Instanced Batches
  private floorInstanced: THREE.InstancedMesh;
  private projInstanced: THREE.InstancedMesh;
  private pickupInstanced: THREE.InstancedMesh;
  private beamInstanced: THREE.InstancedMesh;
  private particleInstanced: THREE.InstancedMesh;
  private ringInstanced: THREE.InstancedMesh;

  // Dynamic Lightning Buffer
  private lightningGeom: THREE.BufferGeometry;
  private lightningPositions: Float32Array;
  private lightningLines: THREE.LineSegments;

  // Shared Geometries / Scratch Math (zero per-frame GC)
  private sharedShadowGeo = new THREE.CircleGeometry(1, 18);
  private sharedShadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  private readonly _mat4 = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _scale = new THREE.Vector3();
  private readonly _color = new THREE.Color();
  private readonly _projVec = new THREE.Vector3();

  // Loop state
  private running = false;
  private rafId = 0;
  private lastNow = 0;
  private currentBiome = '';

  constructor(container: HTMLElement) {
    this.container = container;

    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let sw = false;
    if (probeGl) {
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg
        ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
        : String(probeGl.getParameter(probeGl.RENDERER) ?? '');
      sw = /swiftshader|llvmpipe|software/i.test(rendererStr);
    }
    this.isSoftwareGl = sw;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !sw,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(sw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !sw;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.outline = 'none';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.dataset.testid = 'arena-canvas';
    container.appendChild(this.renderer.domElement);

    // Transparent 2D overlay canvas for floating damage numbers & offscreen compass arrows
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.style.position = 'absolute';
    this.overlayCanvas.style.inset = '0';
    this.overlayCanvas.style.width = '100%';
    this.overlayCanvas.style.height = '100%';
    this.overlayCanvas.style.pointerEvents = 'none';
    container.appendChild(this.overlayCanvas);
    this.overlayCtx = this.overlayCanvas.getContext('2d');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090f1a);
    this.fog = new THREE.FogExp2(0x090f1a, 0.011);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremEnv = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.pmremEnv;
    roomEnv.dispose();
    pmrem.dispose();

    const w = Math.max(320, container.clientWidth || 880);
    const h = Math.max(240, container.clientHeight || 560);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.5, 180);

    // 3-Point Lighting
    const hemi = new THREE.HemisphereLight(0xa5d8ff, 0x162032, 0.8);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.3);
    this.keyLight.position.set(36, 36, 26);
    if (!sw) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 2;
      this.keyLight.shadow.camera.far = 90;
      const d = 26;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-20, 14, -22);
    this.scene.add(rimLight);

    // Hardware GPU Selective Bloom + Dynamic Combat PointLights
    if (!sw) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.62, 0.42, 0.84);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());

      this.playerLight = new THREE.PointLight(0x38bdf8, 1.4, 9.5, 2);
      this.playerLight.position.set(0, 1.4, 0);
      this.scene.add(this.playerLight);

      for (let i = 0; i < 3; i++) {
        const fl = new THREE.PointLight(0xfde047, 0, 14, 2);
        this.scene.add(fl);
        this.flashLights.push({ light: fl, life: 0, maxLife: 0.28 });
      }
    }

    // Infinite Scrolling Deck Ground
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.deckTex = createDeckTexture(maxAniso);
    const floorGeo = new THREE.PlaneGeometry(180, 180);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.deckTex,
      roughness: 0.78,
      metalness: 0.25,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = !sw;
    this.scene.add(this.floorMesh);

    // Heist-Racer 3D Corridor Rails
    const railGeo = new THREE.BoxGeometry(160, 0.75, 0.5);
    this.topRailMat = makeMat(0x0ea5e9, 0x38bdf8, 0.9, 0.5, 0.3);
    this.botRailMat = makeMat(0x0ea5e9, 0x38bdf8, 0.9, 0.5, 0.3);
    const topRail = new THREE.Mesh(railGeo, this.topRailMat);
    const botRail = new THREE.Mesh(railGeo, this.botRailMat);
    topRail.position.set(0, 0.38, -235 * SCALE);
    botRail.position.set(0, 0.38, 235 * SCALE);
    this.trackGroup.add(topRail, botRail);

    const chevMat = makeMat(0x38bdf8, 0x38bdf8, 0.5, 0.3, 0.4);
    const chevArmGeo = new THREE.BoxGeometry(1.1, 0.06, 0.2);
    for (let i = -8; i <= 8; i++) {
      const cGroup = new THREE.Group();
      const a1 = new THREE.Mesh(chevArmGeo, chevMat);
      a1.rotation.y = Math.PI / 4;
      a1.position.z = -0.35;
      const a2 = new THREE.Mesh(chevArmGeo, chevMat);
      a2.rotation.y = -Math.PI / 4;
      a2.position.z = 0.35;
      cGroup.add(a1, a2);
      cGroup.position.set(i * 9, 0.04, 0);
      this.chevronGroup.add(cGroup);
    }
    this.trackGroup.add(this.chevronGroup);
    this.trackGroup.visible = false;
    this.scene.add(this.trackGroup);

    // Composite Player Zoid Rig (8 distinct parts)
    this.playerChassisMat = makeMat(0xf59e0b, 0x78350f, 0.18, 0.6, 0.35);
    this.playerVisorMat = makeMat(0x38bdf8, 0x38bdf8, 1.35, 0.2, 0.15);
    this.playerArmPodMat = makeMat(0xfde047, 0xfde047, 0.55, 0.55, 0.3);
    const darkTrimMat = makeMat(0x1e293b, 0x000000, 0, 0.7, 0.45);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.62, 1.05), this.playerChassisMat);
    hull.position.y = 0.62;
    hull.castShadow = !sw;

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.9, 4), this.playerChassisMat);
    nose.rotation.z = -Math.PI / 2;
    nose.rotation.x = Math.PI / 4;
    nose.position.set(0.9, 0.58, 0);
    nose.castShadow = !sw;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 0.65), this.playerVisorMat);
    visor.position.set(0.32, 0.94, 0);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.7), darkTrimMat);
    wingL.position.set(-0.22, 0.72, -0.78);
    wingL.rotation.x = 0.22;
    this.playerWingL = wingL;
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.7), darkTrimMat);
    wingR.position.set(-0.22, 0.72, 0.78);
    wingR.rotation.x = -0.22;
    this.playerWingR = wingR;

    const podL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.78, 8), this.playerArmPodMat);
    podL.rotation.z = Math.PI / 2;
    podL.position.set(0.15, 0.85, -0.68);
    const podR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.78, 8), this.playerArmPodMat);
    podR.rotation.z = Math.PI / 2;
    podR.position.set(0.15, 0.85, 0.68);

    this.playerThruster = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 8), this.playerVisorMat);
    this.playerThruster.rotation.z = Math.PI / 2;
    this.playerThruster.position.set(-0.92, 0.6, 0);

    this.playerChargeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.15, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    this.playerChargeRing.rotation.x = -Math.PI / 2;
    this.playerChargeRing.position.y = 0.12;
    this.playerChargeRing.visible = false;

    this.playerGroup.add(hull, nose, visor, wingL, wingR, podL, podR, this.playerThruster, this.playerChargeRing);
    this.scene.add(this.playerGroup);

    this.playerShadow = new THREE.Mesh(this.sharedShadowGeo, this.sharedShadowMat);
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.playerShadow.position.y = 0.03;
    this.scene.add(this.playerShadow);

    // Motion Afterimages for Dash / Plunge / Boost Jump
    const afterMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.afterimageInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 0.52, 0.95), afterMat, MAX_AFTERIMAGE_INSTANCES);
    this.afterimageInstanced.frustumCulled = false;
    this.afterimageInstanced.count = 0;
    this.scene.add(this.afterimageInstanced);

    // Aim Reticle & Laser Sight
    this.aimDot = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide })
    );
    this.aimDot.rotation.x = -Math.PI / 2;
    this.aimDot.position.y = 0.08;
    this.scene.add(this.aimDot);

    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute('position', new THREE.BufferAttribute(this.aimLinePositions, 3));
    this.aimLine = new THREE.Line(
      aimGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
    );
    this.aimLine.frustumCulled = false;
    this.scene.add(this.aimLine);

    // Extraction Portal
    this.portalOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.16, 10, 28),
      makeMat(0x10b981, 0x10b981, 1.5, 0.2, 0.2)
    );
    this.portalOuterRing.position.y = 1.65;
    this.portalInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.1, 8, 24),
      makeMat(0x38bdf8, 0x38bdf8, 1.6, 0.2, 0.2)
    );
    this.portalInnerRing.position.y = 1.65;
    const portalBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.7, 0.18, 24),
      makeMat(0x064e3b, 0x10b981, 0.6, 0.6, 0.3)
    );
    portalBase.position.y = 0.09;
    this.portalGroup.add(this.portalOuterRing, this.portalInnerRing, portalBase);
    this.portalGroup.visible = false;
    this.scene.add(this.portalGroup);

    // Steam Cloud Pool (12 billowing translucent spheres)
    const steamGeo = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        steamGeo,
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: 0x94a3b8,
          emissiveIntensity: 0.28,
          transparent: true,
          opacity: 0.28,
          roughness: 0.9,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.steamPool.push(m);
      this.scene.add(m);
    }

    // Instanced Batches
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.15,
      transparent: true,
      opacity: 0.85,
    });
    this.floorInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.07, 1), tileMat, MAX_FLOOR_INSTANCES);
    this.floorInstanced.frustumCulled = false;
    this.floorInstanced.count = 0;
    this.scene.add(this.floorInstanced);

    const projMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.3,
    });
    this.projInstanced = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0), projMat, MAX_PROJ_INSTANCES);
    this.projInstanced.frustumCulled = false;
    this.projInstanced.count = 0;
    this.scene.add(this.projInstanced);

    const pkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.5,
    });
    this.pickupInstanced = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.32, 0), pkMat, MAX_PICKUP_INSTANCES);
    this.pickupInstanced.frustumCulled = false;
    this.pickupInstanced.count = 0;
    this.scene.add(this.pickupInstanced);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.beamInstanced = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.42, 1, 10, 1, true), beamMat, MAX_BEAM_INSTANCES);
    this.beamInstanced.frustumCulled = false;
    this.beamInstanced.count = 0;
    this.scene.add(this.beamInstanced);

    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), partMat, MAX_PARTICLE_INSTANCES);
    this.particleInstanced.frustumCulled = false;
    this.particleInstanced.count = 0;
    this.scene.add(this.particleInstanced);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.ringInstanced = new THREE.InstancedMesh(new THREE.RingGeometry(0.86, 1.0, 28), ringMat, MAX_RING_INSTANCES);
    this.ringInstanced.frustumCulled = false;
    this.ringInstanced.count = 0;
    this.scene.add(this.ringInstanced);

    // Lightning LineSegments
    this.lightningGeom = new THREE.BufferGeometry();
    this.lightningPositions = new Float32Array(MAX_LIGHTNING_VERTS * 3);
    this.lightningGeom.setAttribute('position', new THREE.BufferAttribute(this.lightningPositions, 3));
    this.lightningLines = new THREE.LineSegments(
      this.lightningGeom,
      new THREE.LineBasicMaterial({ color: 0xfde047 })
    );
    this.lightningLines.frustumCulled = false;
    this.scene.add(this.lightningLines);

    this.resize();
  }

  getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  getCameraPreset(): CameraPreset {
    return this.cameraPreset;
  }

  setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  cycleCameraPreset(): CameraPreset {
    const order: CameraPreset[] = ['iso', 'chase', 'top'];
    this.cameraPreset = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    return this.cameraPreset;
  }

  setNeonVfx(enabled: boolean): void {
    this.neonVfxEnabled = enabled;
    if (!enabled) {
      if (this.playerLight) this.playerLight.intensity = 0;
      for (const fl of this.flashLights) {
        fl.life = 0;
        fl.light.intensity = 0;
      }
      this.afterimages.length = 0;
      this.afterimageInstanced.count = 0;
      this.afterimageInstanced.instanceMatrix.needsUpdate = true;
      this.playerChargeRing.visible = false;
      if (Math.abs(this.camera.fov - 46) > 0.01) {
        this.currentFov = 46;
        this.camera.fov = 46;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  setShowDamageText(enabled: boolean): void {
    this.showDamageText = enabled;
  }

  setSkinPreset(preset: SkinPresetId): void {
    this.skinPreset = preset;
    const colHex =
      preset === 'cyber_cyan'
        ? 0x0ea5e9
        : preset === 'crimson_heavy'
        ? 0xdc2626
        : preset === 'stealth_slate'
        ? 0x475569
        : 0xf59e0b;
    this.playerChassisMat.color.setHex(colHex);
  }

  getPerfStats(): { frameMs: number; fps: number; isSoftwareGl: boolean; drawCalls: number; triangles: number } {
    return {
      frameMs: Number(this.lastFrameMs.toFixed(1)),
      fps: this.lastFrameMs > 0 ? Math.min(240, Math.round(1000 / this.lastFrameMs)) : 60,
      isSoftwareGl: this.isSoftwareGl,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  resize(): void {
    const w = Math.max(320, this.container.clientWidth || 880);
    const h = Math.max(240, this.container.clientHeight || 560);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
    this.overlayCanvas.width = w;
    this.overlayCanvas.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    this.ndcVec.set(nx, ny);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit)) {
      return {
        x: this.rayHit.x / SCALE,
        y: this.rayHit.z / SCALE,
      };
    }
    return {
      x: this.camLook.x / SCALE,
      y: this.camLook.z / SCALE,
    };
  }

  startLoop(onFrame: (rawDt: number) => void): void {
    if (this.running) return;
    this.running = true;
    this.lastNow = performance.now();

    const tick = () => {
      if (!this.running) return;
      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastNow) / 1000);
      this.lastNow = now;
      onFrame(rawDt);

      if (this.isSoftwareGl) {
        const gl = this.renderer.getContext();
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
          afterDraw(gl, tick);
        } else {
          this.rafId = requestAnimationFrame(tick);
        }
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private createEnemyVisual(e: Enemy): EnemyVisual {
    const g = new THREE.Group();
    const sw = this.isSoftwareGl;
    const bodyColor =
      e.archetype === 'boss'
        ? 0xef4444
        : e.archetype === 'charger'
        ? 0xf97316
        : e.archetype === 'kiter'
        ? 0xc084fc
        : e.archetype === 'wild'
        ? 0x38bdf8
        : e.archetype === 'pylon'
        ? e.bossRefId === undefined
          ? e.breakerMat === 'water'
            ? 0x0ea5e9
            : 0xf97316
          : 0xa855f7
        : e.archetype === 'dummy'
        ? 0x64748b
        : 0xf43f5e;

    const bodyMat = makeMat(bodyColor, bodyColor, 0.22, 0.5, 0.4);
    const accentMat = makeMat(0xfde047, 0xfde047, 0.75, 0.4, 0.3);
    const darkMat = makeMat(0x0f172a, 0x000000, 0, 0.7, 0.45);
    const r = Math.max(0.45, e.radius * SCALE);

    let telegraphRing: THREE.Mesh | undefined;
    let shieldDome: THREE.Mesh | undefined;

    if (e.archetype === 'boss') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, r * 1.35, r * 1.25), bodyMat);
      torso.position.y = r * 0.9;
      torso.castShadow = !sw;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.48, 0), accentMat);
      core.position.set(0, r * 0.95, r * 0.62);
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(r * 0.25, r * 0.9, 5), accentMat);
      hornL.position.set(-r * 0.65, r * 1.75, 0);
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(r * 0.25, r * 0.9, 5), accentMat);
      hornR.position.set(r * 0.65, r * 1.75, 0);
      const podL = new THREE.Mesh(new THREE.BoxGeometry(r * 0.45, r * 0.45, r * 0.9), darkMat);
      podL.position.set(-r * 0.98, r * 1.15, 0);
      const podR = new THREE.Mesh(new THREE.BoxGeometry(r * 0.45, r * 0.45, r * 0.9), darkMat);
      podR.position.set(r * 0.98, r * 1.15, 0);
      g.add(torso, core, hornL, hornR, podL, podR);
    } else if (e.archetype === 'charger') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.65, r * 0.9, r * 1.15), bodyMat);
      hull.position.y = r * 0.65;
      hull.castShadow = !sw;
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.85, 5), accentMat);
      hornL.rotation.z = -Math.PI / 2;
      hornL.position.set(r * 1.05, r * 0.7, -r * 0.35);
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.85, 5), accentMat);
      hornR.rotation.z = -Math.PI / 2;
      hornR.position.set(r * 1.05, r * 0.7, r * 0.35);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.25, r * 0.65), darkMat);
      visor.position.set(r * 0.68, r * 0.9, 0);
      g.add(hull, hornL, hornR, visor);
    } else if (e.archetype === 'kiter') {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.68, 0), bodyMat);
      core.position.y = r * 1.15;
      core.castShadow = !sw;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, r * 0.11, 6, 18), accentMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = r * 1.15;
      const pod = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, r * 0.22, r * 0.35), darkMat);
      pod.position.y = r * 1.15;
      g.add(core, halo, pod);
    } else if (e.archetype === 'wild') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(r * 1.35, r * 0.65, r * 0.75), bodyMat);
      body.position.y = r * 0.58;
      body.castShadow = !sw;
      const earL = new THREE.Mesh(new THREE.ConeGeometry(r * 0.18, r * 0.55, 4), accentMat);
      earL.position.set(r * 0.45, r * 1.1, -r * 0.22);
      const earR = new THREE.Mesh(new THREE.ConeGeometry(r * 0.18, r * 0.55, 4), accentMat);
      earR.position.set(r * 0.45, r * 1.1, r * 0.22);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(r * 0.75, r * 0.2, r * 0.22), accentMat);
      tail.position.set(-r * 0.85, r * 0.7, 0);
      tail.rotation.z = 0.45;
      g.add(body, earL, earR, tail);
    } else if (e.archetype === 'pylon') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 1.05, r * 0.35, 10), darkMat);
      base.position.y = r * 0.18;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.75, r * 1.65, 10), bodyMat);
      tower.position.y = r * 1.0;
      tower.castShadow = !sw;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.12, 6, 16), accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = r * 1.35;
      g.add(base, tower, band);
    } else if (e.archetype === 'dummy') {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.95, 0.24, 12), darkMat);
      ped.position.y = 0.12;
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.52, r * 1.45, 10), bodyMat);
      torso.position.y = r * 0.9;
      torso.castShadow = !sw;
      const head = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 10, 8), accentMat);
      head.position.y = r * 1.85;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, 0.08, 6, 16), accentMat);
      ring.position.set(0, r * 1.05, r * 0.56);
      shieldDome = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.25, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.45 })
      );
      shieldDome.position.y = r * 1.0;
      shieldDome.visible = false;
      g.add(ped, torso, head, ring, shieldDome);
    } else {
      // Swarmer cyber-beetle
      const shell = new THREE.Mesh(new THREE.BoxGeometry(r * 1.25, r * 0.62, r * 0.95), bodyMat);
      shell.position.y = r * 0.45;
      shell.castShadow = !sw;
      const eye = new THREE.Mesh(new THREE.BoxGeometry(r * 0.28, r * 0.24, r * 0.62), accentMat);
      eye.position.set(r * 0.55, r * 0.55, 0);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(r * 0.55, r * 0.45, r * 0.18), darkMat);
      fin.position.set(-r * 0.15, r * 0.82, 0);
      g.add(shell, eye, fin);
    }

    telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(r * 1.15, r * 1.38, 20),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.06;
    telegraphRing.visible = false;
    g.add(telegraphRing);

    const shadow = new THREE.Mesh(this.sharedShadowGeo, this.sharedShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    shadow.scale.setScalar(r * 1.05);

    this.scene.add(g);
    this.scene.add(shadow);

    return {
      group: g,
      bodyMat,
      accentMat,
      shadow,
      telegraphRing,
      shieldDome,
      archetype: e.archetype,
    };
  }

  private createAnchorVisual(a: ComboAnchor): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial } {
    const g = new THREE.Group();
    const isRod = a.kind === 'conductive_spike';
    const coreColor = isRod ? 0x0284c7 : 0x7e22ce;
    const accentColor = isRod ? 0xfde047 : 0xfb923c;
    const coreMat = makeMat(coreColor, accentColor, 0.55, 0.55, 0.3);
    const bandMat = makeMat(accentColor, accentColor, 1.1, 0.3, 0.3);

    if (isRod) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.25, 6), makeMat(0x1e293b));
      base.position.y = 0.12;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.85, 6), coreMat);
      spire.position.y = 1.05;
      const coil1 = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.07, 6, 16), bandMat);
      coil1.rotation.x = Math.PI / 2;
      coil1.position.y = 0.85;
      const coil2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 16), bandMat);
      coil2.rotation.x = Math.PI / 2;
      coil2.position.y = 1.35;
      g.add(base, spire, coil1, coil2);
    } else {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.35, 12), coreMat);
      barrel.position.y = 0.68;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.22, 12), bandMat);
      band.position.y = 0.7;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 10), makeMat(0x0f172a));
      cap.position.y = 1.4;
      g.add(barrel, band, cap);
    }

    this.scene.add(g);
    return { group: g, coreMat };
  }

  private createShrineVisual(sh: MapShrine): { group: THREE.Group; ring: THREE.Mesh } {
    const g = new THREE.Group();
    const col = new THREE.Color(sh.color).getHex();
    const mat = makeMat(col, col, 0.9, 0.4, 0.3);
    const dark = makeMat(0x0f172a);

    if (sh.kind === 'VAULT') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 1.05), mat);
      box.position.y = 0.5;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 1.15), dark);
      trim.position.y = 0.5;
      const lock = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), makeMat(0xfef3c7, 0xfef3c7, 1.2));
      lock.position.y = 1.15;
      g.add(box, trim, lock);
    } else {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.3, 8), dark);
      plinth.position.y = 0.15;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat);
      gem.position.y = 1.15;
      g.add(plinth, gem);
    }

    const r = sh.radius * SCALE;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r * 0.88, r, 28),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);

    this.scene.add(g);
    return { group: g, ring };
  }

  syncAndRender(engine: CasinoArenaEngine, aimWorld: { x: number; y: number } | null, dt: number): void {
    this.lastFrameMs = this.lastFrameMs * 0.85 + Math.min(200, dt * 1000) * 0.15;
    const p = engine.player;
    const px = p.x * SCALE;
    const py = p.zHeight * SCALE;
    const pz = p.y * SCALE;

    // Biome Tint
    const biomeKey = `${engine.currentMap.biome}|${engine.currentMap.corrupted}`;
    if (biomeKey !== this.currentBiome) {
      this.currentBiome = biomeKey;
      const bgHex =
        engine.currentMap.biome === 'ASHEN_CALDERA'
          ? 0x160d12
          : engine.currentMap.biome === 'VERDANT_FEN'
          ? 0x091618
          : 0x090f1a;
      (this.scene.background as THREE.Color).setHex(bgHex);
      this.fog.color.setHex(bgHex);
    }

    // Scroll Ground & Track Corridor
    const tileStep = 4.5;
    this.floorMesh.position.set(Math.floor(px / tileStep) * tileStep, 0, Math.floor(pz / tileStep) * tileStep);
    this.keyLight.position.set(px + 18, 34, pz + 16);
    this.keyLight.target.position.set(px, 0, pz);

    this.trackGroup.visible = engine.heistMode;
    if (engine.heistMode) {
      const cy = (engine.height / 2) * SCALE;
      this.trackGroup.position.set(Math.floor(px / 9) * 9, 0, cy);
      const railHex =
        engine.heistPhase === 'EXTRACT' ? 0x10b981 : engine.heistPhase === 'HEIST_LOUD' ? 0xf97316 : 0x38bdf8;
      this.topRailMat.color.setHex(railHex);
      this.topRailMat.emissive.setHex(railHex);
      this.botRailMat.color.setHex(railHex);
      this.botRailMat.emissive.setHex(railHex);
    }

    // Update Camera with Smooth Damping & Screen Shake Trauma
    let offsetX = 0;
    let offsetY = 23;
    let offsetZ = 17.5;
    if (this.cameraPreset === 'chase') {
      offsetX = -p.facing * 4.5;
      offsetY = 13.5;
      offsetZ = 16.5;
    } else if (this.cameraPreset === 'top') {
      offsetX = 0;
      offsetY = 32;
      offsetZ = 5.5;
    }

    const shakeMag = engine.shakeTrauma > 0.01 ? engine.shakeTrauma * engine.shakeTrauma * 0.9 : 0;
    const shakeX = shakeMag > 0 ? Math.sin(engine.elapsed * 58) * shakeMag : 0;
    const shakeZ = shakeMag > 0 ? Math.cos(engine.elapsed * 47) * shakeMag : 0;

    const targetCamX = px + offsetX + shakeX;
    const targetCamY = offsetY + py * 0.35;
    const targetCamZ = pz + offsetZ + shakeZ;

    const dampLambda = Math.min(0.05, Math.max(0.001, dt));
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetCamX, 11, dampLambda);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetCamY, 11, dampLambda);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetCamZ, 11, dampLambda);
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, px, 14, dampLambda);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, 0.5 + py * 0.45, 14, dampLambda);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, pz - 0.5, 14, dampLambda);

    // Dynamic FOV Kick on Dash, Air Boost, Overdrive & Trauma (only when Neon VFX enabled)
    const targetFov = this.neonVfxEnabled
      ? 46 +
        (p.dashTimer > 0 ? 6.5 : 0) +
        (p.zHeight > 10 ? Math.min(5, p.zHeight * 0.08) : 0) +
        (engine.overdriveCharge >= 100 ? 3.0 : 0) +
        engine.shakeTrauma * 4.5
      : 46;
    const nextFov = THREE.MathUtils.damp(this.currentFov, targetFov, 10, dampLambda);
    if (Math.abs(nextFov - this.currentFov) > 0.04) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Sync Player Zoid Group + Wing Flare + Banking + Charge Aura
    const aim = aimWorld ?? { x: p.x + p.facing * 80, y: p.y };
    const aimYaw = Math.atan2(aim.y - p.y, aim.x - p.x);
    const speedMag = Math.hypot(p.vx, p.vy);
    const strafeCross = (Math.cos(aimYaw) * p.vy - Math.sin(aimYaw) * p.vx) / 260;

    this.playerGroup.position.set(px, py, pz);
    this.playerGroup.rotation.y = -aimYaw;
    this.playerGroup.rotation.x = THREE.MathUtils.clamp(strafeCross * 0.22, -0.26, 0.26);
    this.playerGroup.scale.set(p.squashX, p.squashY, p.squashX);
    if (p.isPlunging) {
      this.playerGroup.rotation.z = -0.38;
    } else if (p.dashTimer > 0) {
      this.playerGroup.rotation.z = -0.24;
    } else {
      this.playerGroup.rotation.z = -Math.min(0.14, speedMag * 0.0004);
    }

    const chargeRatio = p.chargeMax > 0 ? Math.min(1, p.chargeTime / p.chargeMax) : 0;
    const wingFlare = (p.zHeight > 8 ? 0.35 : 0) + chargeRatio * 0.28 + (p.dashTimer > 0 ? 0.22 : 0);
    this.playerWingL.rotation.x = 0.22 + wingFlare;
    this.playerWingR.rotation.x = -0.22 - wingFlare;

    const armHex =
      engine.activeArm === 'warp_spear'
        ? 0xe879f9
        : engine.activeArm === 'aegis_shield'
        ? 0x38bdf8
        : engine.activeArm === 'heavy_blade'
        ? 0xf59e0b
        : 0xfde047;
    const elemHex =
      engine.activeElemTool === 'fire'
        ? 0xf97316
        : engine.activeElemTool === 'oil'
        ? 0xc084fc
        : engine.activeElemTool === 'shock'
        ? 0xfde047
        : 0x38bdf8;
    this.playerArmPodMat.color.setHex(armHex);
    this.playerArmPodMat.emissive.setHex(armHex);
    this.playerArmPodMat.emissiveIntensity = this.neonVfxEnabled ? 0.55 : 0.25;
    this.playerVisorMat.color.setHex(elemHex);
    this.playerVisorMat.emissive.setHex(elemHex);
    this.playerVisorMat.emissiveIntensity = this.neonVfxEnabled
      ? p.dashTimer > 0 || chargeRatio >= 1
        ? 2.2
        : 1.35
      : 0.55;
    const skinEmissiveHex =
      this.skinPreset === 'cyber_cyan'
        ? 0x0369a1
        : this.skinPreset === 'crimson_heavy'
        ? 0x7f1d1d
        : this.skinPreset === 'stealth_slate'
        ? 0x1e293b
        : 0x78350f;
    this.playerChassisMat.emissive.setHex(p.invulnTimer > 0 && Math.floor(engine.elapsed * 18) % 2 === 0 ? 0xffffff : skinEmissiveHex);
    this.playerChassisMat.emissiveIntensity = p.invulnTimer > 0 ? 0.45 : this.neonVfxEnabled ? 0.18 + (engine.overdriveCharge >= 100 ? 0.22 : 0) : 0.12;
    const thrustScale = this.neonVfxEnabled
      ? p.dashTimer > 0 || p.vz > 40
        ? 1.9 + Math.sin(engine.elapsed * 40) * 0.25
        : 0.85 + Math.min(0.45, speedMag * 0.0015)
      : p.dashTimer > 0 || p.vz > 40
      ? 1.25
      : 0.8;
    this.playerThruster.scale.set(1, thrustScale, 1);

    if (this.neonVfxEnabled && chargeRatio > 0.08) {
      this.playerChargeRing.visible = true;
      const crScale = 0.75 + chargeRatio * 0.55 + (chargeRatio >= 1 ? Math.sin(engine.elapsed * 22) * 0.08 : 0);
      this.playerChargeRing.scale.setScalar(crScale);
      this.playerChargeRing.rotation.z = engine.elapsed * (3 + chargeRatio * 9);
      (this.playerChargeRing.material as THREE.MeshBasicMaterial).color.setHex(chargeRatio >= 1 ? 0xfef08a : armHex);
    } else {
      this.playerChargeRing.visible = false;
    }

    this.playerShadow.position.set(px, 0.03, pz);
    const shadowScale = Math.max(0.45, 1.0 - py * 0.07);
    this.playerShadow.scale.setScalar(p.radius * SCALE * 1.15 * shadowScale);

    // Update GPU Dynamic Combat Lights (only when Neon VFX enabled)
    if (this.neonVfxEnabled) {
      if (this.playerLight) {
        this.playerLight.position.set(px, py + 1.5, pz);
        this.playerLight.color.setHex(p.dashTimer > 0 ? 0x38bdf8 : chargeRatio >= 1 ? armHex : elemHex);
        this.playerLight.intensity = p.dashTimer > 0 ? 3.2 : 1.35 + chargeRatio * 1.5;
      }
      if (this.flashLights.length > 0) {
        if (engine.shockRings.length > this.lastRingIdCount) {
          const newest = engine.shockRings[engine.shockRings.length - 1];
          if (newest) {
            const slot = this.flashLights[this.flashCursor % this.flashLights.length];
            this.flashCursor++;
            slot.light.position.set(newest.x * SCALE, 1.6, newest.y * SCALE);
            slot.light.color.set(newest.color);
            slot.life = slot.maxLife;
          }
        }
        this.lastRingIdCount = engine.shockRings.length;
        if (engine.lightningArcs.length > 0 && Math.floor(engine.elapsed * 30) % 3 === 0) {
          const arc = engine.lightningArcs[0];
          const seg = arc.segments[0];
          if (seg) {
            const slot = this.flashLights[this.flashCursor % this.flashLights.length];
            this.flashCursor++;
            slot.light.position.set(seg.x1 * SCALE, 2.0, seg.y1 * SCALE);
            slot.light.color.setHex(0xfde047);
            slot.life = 0.16;
          }
        }
        for (const fl of this.flashLights) {
          if (fl.life > 0) {
            fl.life = Math.max(0, fl.life - dampLambda);
            fl.light.intensity = (fl.life / fl.maxLife) * 6.5;
          } else {
            fl.light.intensity = 0;
          }
        }
      }
    } else {
      if (this.playerLight) this.playerLight.intensity = 0;
      for (const fl of this.flashLights) {
        fl.life = 0;
        fl.light.intensity = 0;
      }
      this.lastRingIdCount = engine.shockRings.length;
    }

    // Motion Afterimages for Dash / Plunge / High-Speed Boost (only when Neon VFX enabled)
    let aiCount = 0;
    if (this.neonVfxEnabled) {
      this.afterimageSpawnCd -= dampLambda;
      if ((p.dashTimer > 0 || p.isPlunging || p.vz > 160 || speedMag > 330) && this.afterimageSpawnCd <= 0) {
        this.afterimageSpawnCd = 0.028;
        if (this.afterimages.length >= MAX_AFTERIMAGE_INSTANCES) this.afterimages.shift();
        this.afterimages.push({
          x: px,
          y: py + 0.6,
          z: pz,
          yaw: -aimYaw,
          life: 0.24,
          maxLife: 0.24,
          color: p.isPlunging ? 0xf59e0b : elemHex,
        });
      }
      for (let i = this.afterimages.length - 1; i >= 0; i--) {
        const a = this.afterimages[i];
        a.life -= dampLambda;
        if (a.life <= 0) {
          this.afterimages.splice(i, 1);
        }
      }
      for (let i = 0; i < this.afterimages.length && aiCount < MAX_AFTERIMAGE_INSTANCES; i++) {
        const a = this.afterimages[i];
        const f = a.life / a.maxLife;
        this._pos.set(a.x, a.y, a.z);
        this._euler.set(0, a.yaw, 0);
        this._quat.setFromEuler(this._euler);
        this._scale.setScalar(0.55 + f * 0.45);
        this._mat4.compose(this._pos, this._quat, this._scale);
        this.afterimageInstanced.setMatrixAt(aiCount, this._mat4);
        this._color.setHex(a.color).multiplyScalar(f);
        this.afterimageInstanced.setColorAt(aiCount, this._color);
        aiCount++;
      }
    } else if (this.afterimages.length > 0) {
      this.afterimages.length = 0;
    }
    this.afterimageInstanced.count = aiCount;
    this.afterimageInstanced.instanceMatrix.needsUpdate = true;
    if (this.afterimageInstanced.instanceColor) this.afterimageInstanced.instanceColor.needsUpdate = true;

    // Aim Reticle & Laser
    const ax = aim.x * SCALE;
    const az = aim.y * SCALE;
    this.aimDot.position.set(ax, 0.08, az);
    this.aimDot.rotation.z = this.neonVfxEnabled ? engine.elapsed * (chargeRatio >= 1 ? 8 : 2.2) : 0;
    this.aimDot.scale.setScalar(
      this.neonVfxEnabled
        ? chargeRatio >= 1
          ? 1.35 + Math.sin(engine.elapsed * 18) * 0.14
          : 1 + chargeRatio * 0.25
        : 0.9
    );
    (this.aimDot.material as THREE.MeshBasicMaterial).color.setHex(chargeRatio >= 1 ? 0xfef08a : armHex);
    this.aimLinePositions[0] = px;
    this.aimLinePositions[1] = py + 0.65;
    this.aimLinePositions[2] = pz;
    this.aimLinePositions[3] = ax;
    this.aimLinePositions[4] = 0.15;
    this.aimLinePositions[5] = az;
    (this.aimLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Sync Allied Pets (only when petSwarm module enabled)
    const { allies } = engine.enablePets ? getActiveSquadPets(engine.kennel) : { allies: [] };
    const activePetIds = new Set<number>();
    for (const pet of allies) {
      activePetIds.add(pet.uid);
      let pg = this.petMap.get(pet.uid);
      if (!pg) {
        pg = new THREE.Group();
        const col = new THREE.Color(pet.color).getHex();
        const pMat = makeMat(col, col, 0.45, 0.5, 0.35);
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), pMat);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 1.05), makeMat(0xe2e8f0));
        pg.add(core, wing);
        this.petMap.set(pet.uid, pg);
        this.scene.add(pg);
      }
      const pos = engine.allyPositions.get(pet.uid) ?? { x: p.x, y: p.y };
      pg.position.set(pos.x * SCALE, 0.95 + Math.sin(engine.elapsed * 4 + pet.uid) * 0.18 + py * 0.4, pos.y * SCALE);
      pg.rotation.y = engine.elapsed * 2.2 + pet.uid;
    }
    for (const [uid, pg] of this.petMap.entries()) {
      if (!activePetIds.has(uid)) {
        this.scene.remove(pg);
        disposeObject3D(pg);
        this.petMap.delete(uid);
      }
    }

    // Sync Enemies
    const activeEnemyIds = new Set<number>();
    for (const e of engine.enemies) {
      activeEnemyIds.add(e.id);
      let vis = this.enemyMap.get(e.id);
      if (!vis || vis.archetype !== e.archetype) {
        if (vis) {
          this.scene.remove(vis.group);
          this.scene.remove(vis.shadow);
          disposeObject3D(vis.group);
        }
        vis = this.createEnemyVisual(e);
        this.enemyMap.set(e.id, vis);
      }
      const ex = e.x * SCALE;
      const ey = e.zHeight * SCALE;
      const ez = e.y * SCALE;
      vis.group.position.set(ex, ey, ez);

      if (e.archetype === 'kiter' || e.archetype === 'pylon') {
        vis.group.rotation.y = engine.elapsed * 1.8;
      } else if (e.archetype !== 'dummy') {
        const yaw = Math.atan2(p.y - e.y, p.x - e.x);
        vis.group.rotation.y = -yaw;
      }

      if (e.dying) {
        const shrink = Math.max(0.05, e.koTimer / 0.26);
        vis.group.scale.setScalar(shrink);
      } else if (e.zHeight > 8) {
        vis.group.scale.set(0.92, 1.12, 0.92);
      } else {
        vis.group.scale.setScalar(1);
      }

      if (e.flashTimer > 0) {
        vis.bodyMat.emissive.setHex(0xffffff);
        vis.bodyMat.emissiveIntensity = 1.4;
      } else if (e.burnTimer > 0) {
        vis.bodyMat.emissive.setHex(0xfb923c);
        vis.bodyMat.emissiveIntensity = 0.7;
      } else if (e.wetTimer > 0) {
        vis.bodyMat.emissive.setHex(0x38bdf8);
        vis.bodyMat.emissiveIntensity = 0.55;
      } else if (e.chillTimer > 0) {
        vis.bodyMat.emissive.setHex(0x7dd3fc);
        vis.bodyMat.emissiveIntensity = 0.45;
      } else {
        vis.bodyMat.emissive.copy(vis.bodyMat.color);
        vis.bodyMat.emissiveIntensity = 0.22;
      }

      if (vis.telegraphRing) {
        const showTele =
          e.aiState === 'windup' ||
          e.aiState === 'charge' ||
          (e.archetype === 'wild' && e.hp / e.maxHp <= 0.65);
        vis.telegraphRing.visible = showTele;
        if (showTele) {
          (vis.telegraphRing.material as THREE.MeshBasicMaterial).color.setHex(
            e.archetype === 'wild' ? 0x38bdf8 : e.aiState === 'charge' ? 0xef4444 : 0xfacc15
          );
        }
      }
      if (vis.shieldDome) {
        vis.shieldDome.visible = engine.dummyConfig.shield && (e.dummyShield ?? 0) > 0;
      }

      vis.shadow.position.set(ex, 0.03, ez);
      const eShadowS = Math.max(0.35, 1.0 - ey * 0.08) * Math.max(0.45, e.radius * SCALE * 1.05);
      vis.shadow.scale.setScalar(eShadowS);
      vis.shadow.visible = !e.dying;
    }
    for (const [id, vis] of this.enemyMap.entries()) {
      if (!activeEnemyIds.has(id)) {
        this.scene.remove(vis.group);
        this.scene.remove(vis.shadow);
        disposeObject3D(vis.group);
        this.enemyMap.delete(id);
      }
    }

    // Sync Combo Anchors
    const activeAnchorIds = new Set<number>();
    for (const a of engine.comboAnchors) {
      activeAnchorIds.add(a.id);
      let vis = this.anchorMap.get(a.id);
      if (!vis) {
        vis = this.createAnchorVisual(a);
        this.anchorMap.set(a.id, vis);
      }
      vis.group.position.set(a.x * SCALE, 0, a.y * SCALE);
      vis.coreMat.emissiveIntensity = a.flashTimer > 0 ? 2.2 : 0.55 + Math.sin(engine.elapsed * 7) * 0.2;
    }
    for (const [id, vis] of this.anchorMap.entries()) {
      if (!activeAnchorIds.has(id)) {
        this.scene.remove(vis.group);
        disposeObject3D(vis.group);
        this.anchorMap.delete(id);
      }
    }

    // Sync Shrines & Vault Convoys
    const activeShrineIds = new Set<number>();
    for (const sh of engine.shrines) {
      activeShrineIds.add(sh.id);
      let vis = this.shrineMap.get(sh.id);
      if (!vis) {
        vis = this.createShrineVisual(sh);
        this.shrineMap.set(sh.id, vis);
      }
      vis.group.position.set(sh.x * SCALE, 0, sh.y * SCALE);
      vis.group.children[1].rotation.y = engine.elapsed * 1.6;
      const progScale = sh.progress > 0 ? 1 + (sh.progress / 2) * 0.25 : 1;
      vis.ring.scale.setScalar(progScale);
    }
    for (const [id, vis] of this.shrineMap.entries()) {
      if (!activeShrineIds.has(id)) {
        this.scene.remove(vis.group);
        disposeObject3D(vis.group);
        this.shrineMap.delete(id);
      }
    }

    // Sync Obstacles (Bouncy Walls & Destructible Crates)
    const activeObsIds = new Set<number>();
    for (const ob of engine.obstacles) {
      activeObsIds.add(ob.id);
      let vis = this.obstacleMap.get(ob.id);
      if (!vis) {
        const g = new THREE.Group();
        const isWall = ob.kind === 'bouncy_wall';
        const bw = ob.w * SCALE;
        const bd = ob.h * SCALE;
        const bh = isWall ? 1.5 : 1.35;
        const mainMat = makeMat(
          isWall ? 0x0f172a : 0x92400e,
          isWall ? 0x38bdf8 : 0xf59e0b,
          isWall ? 0.35 : 0.12,
          isWall ? 0.65 : 0.2,
          0.45
        );
        const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mainMat);
        box.position.y = bh / 2;
        box.castShadow = !this.isSoftwareGl;
        box.receiveShadow = !this.isSoftwareGl;

        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 0.04, bh + 0.04, bd + 0.04));
        const wire = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({ color: isWall ? 0x38bdf8 : 0xf59e0b })
        );
        wire.position.y = bh / 2;
        g.add(box, wire);
        this.scene.add(g);
        vis = { group: g, mainMat, wire };
        this.obstacleMap.set(ob.id, vis);
      }
      vis.group.position.set(ob.x * SCALE, 0, ob.y * SCALE);
      const broken = ob.hp <= 0;
      vis.group.children[0].visible = !broken;
      vis.wire.scale.y = broken ? 0.08 : 1;
      vis.wire.position.y = broken ? 0.06 : ob.kind === 'bouncy_wall' ? 0.75 : 0.675;
      if (!broken && ob.flashTimer > 0) {
        vis.mainMat.emissive.setHex(0xfde68a);
        vis.mainMat.emissiveIntensity = 1.4;
      } else {
        vis.mainMat.emissive.setHex(ob.kind === 'bouncy_wall' ? 0x38bdf8 : 0xf59e0b);
        vis.mainMat.emissiveIntensity = ob.kind === 'bouncy_wall' ? 0.35 : 0.12;
      }
    }
    for (const [id, vis] of this.obstacleMap.entries()) {
      if (!activeObsIds.has(id)) {
        this.scene.remove(vis.group);
        disposeObject3D(vis.group);
        this.obstacleMap.delete(id);
      }
    }

    // Extraction Portal
    if (engine.portalPos) {
      this.portalGroup.visible = true;
      this.portalGroup.position.set(engine.portalPos.x * SCALE, 0, engine.portalPos.y * SCALE);
      this.portalOuterRing.rotation.z = engine.elapsed * 2.2;
      this.portalInnerRing.rotation.z = -engine.elapsed * 3.8;
    } else {
      this.portalGroup.visible = false;
    }

    // Volumetric Steam Clouds
    for (let i = 0; i < this.steamPool.length; i++) {
      const m = this.steamPool[i];
      const sc = engine.steamClouds[i];
      if (sc && sc.life > 0) {
        m.visible = true;
        const rad = sc.r * SCALE * 0.68;
        m.position.set(sc.x * SCALE, rad * 0.65, sc.y * SCALE);
        m.scale.set(rad, rad * 0.62, rad);
        (m.material as THREE.MeshStandardMaterial).opacity = Math.min(0.32, (sc.life / 5.5) * 0.32);
      } else {
        m.visible = false;
      }
    }

    // Instanced Floor Grid (culled around player)
    const fg = engine.floor;
    const cs = fg.cellSize;
    const tileS = cs * SCALE * 0.96;
    const minGx = Math.floor((p.x - engine.width * 0.72) / cs);
    const maxGx = Math.ceil((p.x + engine.width * 0.72) / cs);
    const minGy = Math.floor((p.y - engine.height * 0.72) / cs);
    const maxGy = Math.ceil((p.y + engine.height * 0.72) / cs);
    const pulse = 0.5 + 0.5 * Math.sin(engine.elapsed * 9);
    const burnToggle = Math.floor(engine.elapsed * 12) % 2 === 0;

    let fCount = 0;
    this._quat.identity();
    for (const cell of fg.cells.values()) {
      if (fCount >= MAX_FLOOR_INSTANCES) break;
      if (cell.gx < minGx || cell.gx > maxGx || cell.gy < minGy || cell.gy > maxGy) continue;
      let hex = 0;
      let elev = 0.03;
      let sy = 1;
      if (cell.material === 'none') {
        if (cell.scorch <= 0.08) continue;
        hex = 0x1e293b;
        elev = 0.02;
      } else if (cell.material === 'water') {
        if (cell.shockTimer > 0) {
          hex = this.neonVfxEnabled ? (pulse > 0.5 ? 0x38bdf8 : 0xfacc15) : 0x38bdf8;
          elev = 0.05;
          sy = this.neonVfxEnabled ? 1.45 + Math.sin(engine.elapsed * 24 + cell.gx) * 0.45 : 1.05;
        } else {
          hex = 0x0ea5e9;
          sy = this.neonVfxEnabled ? 1.0 + Math.sin(engine.elapsed * 4.5 + cell.gx * 0.7 + cell.gy * 0.7) * 0.16 : 1;
        }
      } else if (cell.material === 'oil') {
        hex = 0x7e22ce;
      } else if (cell.material === 'burning_oil') {
        hex = this.neonVfxEnabled ? (burnToggle ? 0xf97316 : 0xfacc15) : 0xea580c;
        elev = 0.06;
        sy = this.neonVfxEnabled ? 1.5 + Math.sin(engine.elapsed * 20 + cell.gx * 1.9 + cell.gy * 1.3) * 0.75 : 1.1;
      }
      this._pos.set((cell.gx + 0.5) * cs * SCALE, elev, (cell.gy + 0.5) * cs * SCALE);
      this._scale.set(tileS, sy, tileS);
      this._mat4.compose(this._pos, this._quat, this._scale);
      this.floorInstanced.setMatrixAt(fCount, this._mat4);
      this._color.setHex(hex);
      this.floorInstanced.setColorAt(fCount, this._color);
      fCount++;
    }
    this.floorInstanced.count = fCount;
    this.floorInstanced.instanceMatrix.needsUpdate = true;
    if (this.floorInstanced.instanceColor) this.floorInstanced.instanceColor.needsUpdate = true;

    // Instanced Projectiles (in 3D height!)
    let pCount = 0;
    for (let i = 0; i < engine.projectiles.length && pCount < MAX_PROJ_INSTANCES; i++) {
      const pr = engine.projectiles[i];
      const yaw = Math.atan2(pr.vy, pr.vx);
      this._pos.set(pr.x * SCALE, Math.max(0.45, (pr.zHeight ?? 12) * SCALE), pr.y * SCALE);
      this._euler.set(0, -yaw, 0);
      this._quat.setFromEuler(this._euler);
      if (pr.shape === 'SPEAR' || pr.shape === 'ARROW' || pr.shape === 'BOLT') {
        this._scale.set(1.65, 0.45, 0.45);
      } else if (pr.shape === 'SHIELD') {
        this._scale.set(1.25, 0.32, 1.25);
      } else if (pr.shape === 'BLADE') {
        this._scale.set(1.9, 0.25, 2.1);
      } else {
        this._scale.set(0.85, 0.85, 0.85);
      }
      this._mat4.compose(this._pos, this._quat, this._scale);
      this.projInstanced.setMatrixAt(pCount, this._mat4);
      this._color.set(pr.color);
      this.projInstanced.setColorAt(pCount, this._color);
      pCount++;
    }
    this.projInstanced.count = pCount;
    this.projInstanced.instanceMatrix.needsUpdate = true;
    if (this.projInstanced.instanceColor) this.projInstanced.instanceColor.needsUpdate = true;

    // Instanced Pickups & Vertical PoE Loot Beams
    let pkCount = 0;
    let bCount = 0;
    this._euler.set(0, engine.elapsed * 2.5, 0);
    this._quat.setFromEuler(this._euler);
    const beamQuat = new THREE.Quaternion();
    for (let i = 0; i < engine.pickups.length && pkCount < MAX_PICKUP_INSTANCES; i++) {
      const pk = engine.pickups[i];
      const pxPos = pk.x * SCALE;
      const pzPos = pk.y * SCALE;
      const bob = 0.45 + Math.sin(engine.elapsed * 4 + pk.id) * 0.12;
      this._pos.set(pxPos, bob, pzPos);
      const s = pk.kind === 'LOOT_BEAM' ? 1.25 : pk.kind === 'EGG' ? 1.1 : 0.78;
      this._scale.set(s, pk.kind === 'EGG' ? 1.45 : s, s);
      this._mat4.compose(this._pos, this._quat, this._scale);
      this.pickupInstanced.setMatrixAt(pkCount, this._mat4);
      this._color.set(pk.color);
      this.pickupInstanced.setColorAt(pkCount, this._color);
      pkCount++;

      if (pk.kind === 'LOOT_BEAM' && bCount < MAX_BEAM_INSTANCES) {
        const tier = pk.tier || 1;
        const bh = 3.2 + tier * 1.4;
        const bw = 0.65 + tier * 0.16;
        this._pos.set(pxPos, bh / 2, pzPos);
        this._scale.set(bw, bh, bw);
        this._mat4.compose(this._pos, beamQuat, this._scale);
        this.beamInstanced.setMatrixAt(bCount, this._mat4);
        this.beamInstanced.setColorAt(bCount, this._color);
        bCount++;
      }
    }
    this.pickupInstanced.count = pkCount;
    this.pickupInstanced.instanceMatrix.needsUpdate = true;
    if (this.pickupInstanced.instanceColor) this.pickupInstanced.instanceColor.needsUpdate = true;
    this.beamInstanced.count = bCount;
    this.beamInstanced.instanceMatrix.needsUpdate = true;
    if (this.beamInstanced.instanceColor) this.beamInstanced.instanceColor.needsUpdate = true;

    // Instanced Particles with 3D Parabolic Arc & Spin
    let ptCount = 0;
    for (let i = 0; i < engine.particles.length && ptCount < MAX_PARTICLE_INSTANCES; i++) {
      const pt = engine.particles[i];
      if (!pt.active) continue;
      const frac = 1 - Math.max(0, Math.min(1, pt.life / Math.max(0.01, pt.maxLife)));
      const alphaScale = Math.max(0.18, 1 - frac) * (pt.size * 0.38);
      const arcY = 0.35 + Math.sin(frac * Math.PI) * (0.75 + (i % 3) * 0.35);
      this._pos.set(pt.x * SCALE, arcY, pt.y * SCALE);
      this._euler.set(engine.elapsed * 8 + i, engine.elapsed * 11 + i * 0.7, 0);
      this._quat.setFromEuler(this._euler);
      this._scale.setScalar(alphaScale);
      this._mat4.compose(this._pos, this._quat, this._scale);
      this.particleInstanced.setMatrixAt(ptCount, this._mat4);
      this._color.set(pt.color);
      this.particleInstanced.setColorAt(ptCount, this._color);
      ptCount++;
    }
    this.particleInstanced.count = ptCount;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;

    // Instanced Shock Rings
    let rCount = 0;
    this._euler.set(-Math.PI / 2, 0, 0);
    this._quat.setFromEuler(this._euler);
    for (let i = 0; i < engine.shockRings.length && rCount < MAX_RING_INSTANCES; i++) {
      const sr = engine.shockRings[i];
      const rad = Math.max(0.2, sr.r * SCALE);
      this._pos.set(sr.x * SCALE, 0.08, sr.y * SCALE);
      this._scale.set(rad, rad, 1);
      this._mat4.compose(this._pos, this._quat, this._scale);
      this.ringInstanced.setMatrixAt(rCount, this._mat4);
      this._color.set(sr.color);
      this.ringInstanced.setColorAt(rCount, this._color);
      rCount++;
    }
    this.ringInstanced.count = rCount;
    this.ringInstanced.instanceMatrix.needsUpdate = true;
    if (this.ringInstanced.instanceColor) this.ringInstanced.instanceColor.needsUpdate = true;

    // Dynamic 3D Lightning Arcs (connecting airborne & grounded targets!)
    let vIdx = 0;
    for (const arc of engine.lightningArcs) {
      for (const s of arc.segments) {
        if (vIdx + 4 > MAX_LIGHTNING_VERTS) break;
        const x1 = s.x1 * SCALE;
        const y1 = (s.z1 ?? 14) * SCALE;
        const z1 = s.y1 * SCALE;
        const x2 = s.x2 * SCALE;
        const y2 = (s.z2 ?? 14) * SCALE;
        const z2 = s.y2 * SCALE;
        const jx = (Math.sin(engine.elapsed * 45 + x1 + z2) * 0.35);
        const jy = 0.25 + Math.abs(Math.cos(engine.elapsed * 37 + z1)) * 0.45;
        const mx = (x1 + x2) * 0.5 + jx;
        const my = (y1 + y2) * 0.5 + jy;
        const mz = (z1 + z2) * 0.5 - jx;

        this.lightningPositions[vIdx * 3] = x1;
        this.lightningPositions[vIdx * 3 + 1] = y1;
        this.lightningPositions[vIdx * 3 + 2] = z1;
        this.lightningPositions[(vIdx + 1) * 3] = mx;
        this.lightningPositions[(vIdx + 1) * 3 + 1] = my;
        this.lightningPositions[(vIdx + 1) * 3 + 2] = mz;

        this.lightningPositions[(vIdx + 2) * 3] = mx;
        this.lightningPositions[(vIdx + 2) * 3 + 1] = my;
        this.lightningPositions[(vIdx + 2) * 3 + 2] = mz;
        this.lightningPositions[(vIdx + 3) * 3] = x2;
        this.lightningPositions[(vIdx + 3) * 3 + 1] = y2;
        this.lightningPositions[(vIdx + 3) * 3 + 2] = z2;
        vIdx += 4;
      }
    }
    this.lightningGeom.setDrawRange(0, vIdx);
    (this.lightningGeom.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Render 3D Scene (Neon Bloom & Effects gated on neonVfxEnabled; Software GL renders direct)
    if (this.neonVfxEnabled && this.composer && this.bloomPass && !this.isSoftwareGl) {
      this.bloomPass.strength = 0.62 + engine.shakeTrauma * 0.42;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Render Projected 2D Combat Text, HP Bars & Compass Markers
    this.renderOverlayLabels(engine);
  }

  private renderOverlayLabels(engine: CasinoArenaEngine): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const project = (wx: number, wy: number, wzHeight = 0): { sx: number; sy: number; visible: boolean } => {
      this._projVec.set(wx * SCALE, wzHeight * SCALE, wy * SCALE);
      this._projVec.project(this.camera);
      const sx = (this._projVec.x * 0.5 + 0.5) * w;
      const sy = (-this._projVec.y * 0.5 + 0.5) * h;
      const visible = this._projVec.z >= -1 && this._projVec.z <= 1;
      return { sx, sy, visible };
    };

    ctx.textAlign = 'center';

    if (this.showDamageText) {
      // Combo Anchor Labels
      ctx.font = '700 10px "JetBrains Mono", monospace';
      for (const a of engine.comboAnchors) {
        const pt = project(a.x, a.y, 40);
        if (!pt.visible) continue;
        ctx.fillStyle = a.kind === 'conductive_spike' ? '#38bdf8' : '#c084fc';
        ctx.fillText(a.kind === 'conductive_spike' ? 'ROD' : 'DRUM', pt.sx, pt.sy);
      }

      // Shrine & Portal Labels
      ctx.font = '700 11px "JetBrains Mono", monospace';
      for (const sh of engine.shrines) {
        const pt = project(sh.x, sh.y, 38);
        if (!pt.visible) continue;
        ctx.fillStyle = sh.color;
        ctx.fillText(sh.name, pt.sx, pt.sy);
      }
      if (engine.portalPos) {
        const pt = project(engine.portalPos.x, engine.portalPos.y, 68);
        if (pt.visible) {
          ctx.fillStyle = '#34d399';
          ctx.fillText('EXTRACT PORTAL', pt.sx, pt.sy);
        }
      }
    }

    // Damaged Enemy HP Bars (dummy labels hidden unless showDamageText is ON)
    for (const e of engine.enemies) {
      if (e.dying) continue;
      if (e.hp < e.maxHp || e.archetype === 'boss' || e.archetype === 'dummy' || (e.dummyShield ?? 0) > 0) {
        const pt = project(e.x, e.y, e.zHeight + e.radius * 1.9 + 16);
        if (!pt.visible || pt.sx < -40 || pt.sx > w + 40 || pt.sy < -20 || pt.sy > h + 20) continue;
        if (this.showDamageText && e.dummyLabel) {
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText(e.dummyLabel, pt.sx, pt.sy - 6);
        }
        const bw = e.archetype === 'boss' ? 68 : 30;
        const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillRect(pt.sx - bw / 2, pt.sy, bw, 4);
        ctx.fillStyle = e.archetype === 'boss' ? '#ef4444' : e.archetype === 'dummy' ? '#94a3b8' : '#f43f5e';
        ctx.fillRect(pt.sx - bw / 2, pt.sy, bw * ratio, 4);
        if (e.archetype === 'dummy' && engine.dummyConfig.shield && (e.dummyShield ?? 0) > 0) {
          const sr = Math.max(0, Math.min(1, (e.dummyShield ?? 0) / (e.dummyMaxShield ?? 100)));
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(pt.sx - bw / 2, pt.sy - 4, bw * sr, 2.5);
        }
      }
    }

    // Floating Damage & Reaction Texts (hidden by default; logged into left menu Combat Log)
    if (this.showDamageText) {
      ctx.font = '700 13px "JetBrains Mono", monospace';
      for (const ft of engine.floatingTexts) {
        const pt = project(ft.x, ft.y, (ft.zHeight ?? 0) + 22);
        if (!pt.visible) continue;
        const rise = (1 - ft.life / Math.max(0.01, ft.maxLife)) * 22;
        ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        ctx.fillStyle = '#020617';
        ctx.fillText(ft.text, pt.sx + 1.5, pt.sy - rise + 1.5);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, pt.sx, pt.sy - rise);
      }
      ctx.globalAlpha = 1;
    }

    // Offscreen Compass Indicators for Boss & Extraction Portal (dots always visible; text hidden unless showDamageText)
    const activeBoss = engine.enemies.find((e) => e.archetype === 'boss' && !e.dying);
    const drawCompass = (tx: number, ty: number, color: string, label: string) => {
      const pt = project(tx, ty, 20);
      if (pt.visible && pt.sx >= 24 && pt.sx <= w - 24 && pt.sy >= 24 && pt.sy <= h - 24) return;
      const ang = Math.atan2(ty - engine.player.y, tx - engine.player.x);
      const ix = w / 2 + Math.cos(ang) * Math.min(w * 0.44, w / 2 - 42);
      const iy = h / 2 + Math.sin(ang) * Math.min(h * 0.42, h / 2 - 42);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ix, iy, 6, 0, Math.PI * 2);
      ctx.fill();
      if (this.showDamageText) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText(label, ix, iy - 10);
      }
    };

    if (activeBoss) {
      drawCompass(activeBoss.x, activeBoss.y, '#ef4444', engine.heistMode ? 'GUARDIAN' : 'OVERLORD');
    }
    if (engine.portalPos) {
      drawCompass(engine.portalPos.x, engine.portalPos.y, '#10b981', 'PORTAL');
    }

    // Screen Damage / Boss Kill Flash (only when Neon VFX enabled)
    if (this.neonVfxEnabled && engine.flashAlpha > 0.01) {
      ctx.globalAlpha = engine.flashAlpha;
      ctx.fillStyle = engine.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  dispose(): void {
    this.stopLoop();
    this.pmremEnv.dispose();
    this.deckTex.dispose();
    this.sharedShadowGeo.dispose();
    this.sharedShadowMat.dispose();
    this.lightningGeom.dispose();
    (this.lightningLines.material as THREE.Material).dispose();
    (this.aimLine.material as THREE.Material).dispose();
    this.aimLine.geometry.dispose();
    disposeObject3D(this.floorMesh);
    disposeObject3D(this.trackGroup);
    disposeObject3D(this.playerGroup);
    disposeObject3D(this.portalGroup);
    disposeObject3D(this.aimDot);
    disposeObject3D(this.playerShadow);
    for (const s of this.steamPool) disposeObject3D(s);
    for (const v of this.enemyMap.values()) {
      disposeObject3D(v.group);
      disposeObject3D(v.shadow);
    }
    for (const g of this.petMap.values()) disposeObject3D(g);
    for (const a of this.anchorMap.values()) disposeObject3D(a.group);
    for (const sh of this.shrineMap.values()) disposeObject3D(sh.group);
    for (const ob of this.obstacleMap.values()) disposeObject3D(ob.group);
    disposeObject3D(this.floorInstanced);
    disposeObject3D(this.projInstanced);
    disposeObject3D(this.pickupInstanced);
    disposeObject3D(this.beamInstanced);
    disposeObject3D(this.particleInstanced);
    disposeObject3D(this.ringInstanced);
    disposeObject3D(this.afterimageInstanced);

    if (this.bloomPass) this.bloomPass.dispose();
    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlayCanvas.remove();
  }
}
