"use client";

import { useEffect, useRef } from "react";
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { ARM_JOINTS, GRIPPER_JOINT, buildChain } from "./kinematics";
import {
  ANGLE_MAX,
  ArmController,
  CUBE_SIZE,
  PAN_X,
  R_MAX,
  R_MIN,
  type Telemetry,
} from "./controller";
import { buildArmObject, loadArm } from "./model";

// URDF base frame is Z-up; three is Y-up. base (x, y, z) -> world (x, z, -y)
const BASE_TO_WORLD = new Euler(-Math.PI / 2, 0, 0);

const TRAIL_POINTS = 140;
const POINTER_IDLE_MS = 1800;
const TELEMETRY_MS = 200;

type Palette = {
  paper: string;
  graphite: string;
  accent: string;
  line: string;
  printed: string;
};

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) =>
    css.getPropertyValue(name).trim() || fallback;
  return {
    paper: v("--color-paper", "#f6f4ee"),
    graphite: v("--color-graphite", "#1b1a17"),
    accent: v("--color-accent", "#3e6e96"),
    // the line token carries alpha; the grid shader wants an opaque base
    line: v("--color-secondary", "#6b6960"),
    // printed parts: a shade below the paper so the silhouette reads
    printed: v("--color-card-hover", "#e9e6da"),
  };
}

// --- table: fading grid plus the reachable band, drawn in a shader ---------
const tableVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy; // base-frame table coordinates (metres)
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const tableFragment = /* glsl */ `
  uniform vec3 uLine;
  uniform vec3 uAccent;
  uniform float uPanX;
  uniform float uRMin;
  uniform float uRMax;
  uniform float uAngleMax;
  varying vec2 vPos;

  float gridLine(vec2 p, float spacing, float width) {
    vec2 g = abs(fract(p / spacing - 0.5) - 0.5) * spacing;
    vec2 aa = fwidth(p) * 1.2;
    vec2 l = 1.0 - smoothstep(vec2(width) - aa, vec2(width) + aa, g);
    return max(l.x, l.y);
  }

  void main() {
    float d = length(vPos - vec2(0.12, 0.0));
    float fade = 1.0 - smoothstep(0.12, 0.34, d);
    float grid = gridLine(vPos, 0.025, 0.00025) * 0.22 * fade;

    // reachable band: annulus sector about the pan axis
    vec2 rel = vPos - vec2(uPanX, 0.0);
    float r = length(rel);
    float a = abs(atan(rel.y, rel.x));
    float aaR = fwidth(r) * 1.2;
    float inside = smoothstep(uRMin - aaR, uRMin + aaR, r) *
                   (1.0 - smoothstep(uRMax - aaR, uRMax + aaR, r)) *
                   (1.0 - smoothstep(uAngleMax - 0.01, uAngleMax + 0.01, a));
    float edge = (1.0 - smoothstep(0.0, aaR * 1.5, abs(r - uRMin))) +
                 (1.0 - smoothstep(0.0, aaR * 1.5, abs(r - uRMax)));
    edge *= 1.0 - smoothstep(uAngleMax - 0.01, uAngleMax + 0.01, a);
    // dashed outline: modulate the arcs by angle
    edge *= step(0.5, fract(a * r / 0.006));

    vec3 col = uLine;
    float alpha = grid;
    alpha = max(alpha, inside * 0.05);
    col = mix(col, uAccent, inside);
    alpha = max(alpha, edge * 0.45);
    gl_FragColor = vec4(col, alpha);
  }
`;

const CAM_AZIMUTH = (-58 * Math.PI) / 180;
const CAM_ELEVATION = (26 * Math.PI) / 180;
const CAM_TARGET = new Vector3(0.11, 0.105, 0);

function updateCamera(camera: PerspectiveCamera, width: number, height: number) {
  const aspect = width / Math.max(1, height);
  camera.aspect = aspect;
  // three-quarter side view so the links read in profile; pull back on
  // narrow (phone) canvases where the workspace has to fit the width
  const distance = aspect < 1.8 ? 1.18 : 0.9;
  const h = distance * Math.cos(CAM_ELEVATION);
  camera.position.set(
    CAM_TARGET.x + h * Math.cos(CAM_AZIMUTH),
    CAM_TARGET.y + distance * Math.sin(CAM_ELEVATION),
    CAM_TARGET.z - h * Math.sin(CAM_AZIMUTH)
  );
  camera.lookAt(CAM_TARGET);
  camera.updateProjectionMatrix();
}

export type ArmSceneProps = {
  reducedMotion: boolean;
  onTelemetry: (t: Telemetry) => void;
  onError: () => void;
};

export default function ArmScene({ reducedMotion, onTelemetry, onError }: ArmSceneProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const reducedMotionRef = useRef(reducedMotion);
  const onTelemetryRef = useRef(onTelemetry);
  const onErrorRef = useRef(onError);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    onTelemetryRef.current = onTelemetry;
    onErrorRef.current = onError;
    syncLoopRef.current?.();
  }, [reducedMotion, onTelemetry, onError]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let disposed = false;
    let rafId = 0;
    let renderer: WebGLRenderer | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let io: IntersectionObserver | null = null;
    let ro: ResizeObserver | null = null;
    const disposables: { dispose(): void }[] = [];

    let isVisible = true;
    let isDocVisible = !document.hidden;
    let lastFrameTime = 0;

    // Pre-allocated teleop pointer state (zero allocations on pointermove)
    const pointerGoal = new Vector3();
    let pointerActive = false;
    let pointerAt = 0;
    let cachedRect: DOMRect | null = null;

    const invalidateRect = () => {
      cachedRect = null;
    };

    const raycaster = new Raycaster();
    const tablePlane = new Plane(new Vector3(0, 1, 0), 0);
    const rayHit = new Vector3();
    const ndc = new Vector2();

    let onPointerMove: ((e: PointerEvent) => void) | null = null;
    let onPointerLeave: (() => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;

    loadArm()
      .then((arm) => {
        if (disposed) {
          for (const parts of arm.geometries.values()) {
            for (const p of parts) p.geometry.dispose();
          }
          return;
        }

        const palette = readPalette();
        canvas = document.createElement("canvas");
        canvas.className = "block h-full w-full";

        try {
          renderer = new WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: "low-power",
          });
        } catch (err) {
          console.warn("arm sim unavailable:", err);
          onErrorRef.current();
          return;
        }
        wrap.appendChild(canvas);

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = SRGBColorSpace;
        renderer.toneMapping = ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;

        const scene = new Scene();
        const width = wrap.clientWidth || 1;
        const height = wrap.clientHeight || 1;
        const camera = new PerspectiveCamera(24, width / height, 0.01, 5);
        renderer.setSize(width, height, false);
        updateCamera(camera, width, height);

        // Lighting (identical to original scene)
        const hemi = new HemisphereLight("#ffffff", palette.printed, 1.7);
        scene.add(hemi);

        const dir = new DirectionalLight("#ffffff", 2.1);
        dir.position.set(0.25, 0.9, 0.45);
        dir.castShadow = true;
        dir.shadow.mapSize.set(512, 512);
        dir.shadow.camera.left = -0.35;
        dir.shadow.camera.right = 0.35;
        dir.shadow.camera.top = 0.35;
        dir.shadow.camera.bottom = -0.35;
        dir.shadow.camera.near = 0.1;
        dir.shadow.camera.far = 2;
        dir.shadow.bias = -0.0005;
        dir.shadow.normalBias = 0.002;
        scene.add(dir);

        // Root group converting URDF Z-up to Three.js Y-up
        const root = new Group();
        root.rotation.copy(BASE_TO_WORLD);
        root.matrixAutoUpdate = false;
        root.updateMatrix();
        scene.add(root);

        // Arm meshes & materials
        const matPrinted = new MeshStandardMaterial({
          flatShading: true,
          metalness: 0,
          color: palette.printed,
          roughness: 0.85,
        });
        const matServo = new MeshStandardMaterial({
          flatShading: true,
          metalness: 0,
          color: palette.graphite,
          roughness: 0.55,
        });
        disposables.push(matPrinted, matServo);
        for (const parts of arm.geometries.values()) {
          for (const p of parts) disposables.push(p.geometry);
        }

        const armObj = buildArmObject(arm, {
          "3d_printed": matPrinted,
          sts3215: matServo,
        });
        root.add(armObj.base);

        // Resolve joint pivots once instead of Map.get() every frame
        const armPivots = ARM_JOINTS.map((name) => armObj.pivots.get(name));
        const jawPivot = armObj.pivots.get(GRIPPER_JOINT);

        // TCP trail
        const trailGeo = new BufferGeometry();
        const trailArr = new Float32Array(TRAIL_POINTS * 3);
        const trailAttr = new BufferAttribute(trailArr, 3);
        trailGeo.setAttribute("position", trailAttr);
        trailGeo.setDrawRange(0, 0);
        const trailMat = new LineBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: 0.35,
        });
        const trailLine = new Line(trailGeo, trailMat);
        trailLine.frustumCulled = false;
        trailLine.matrixAutoUpdate = false;
        trailLine.updateMatrix();
        root.add(trailLine);
        disposables.push(trailGeo, trailMat);

        // Cube
        const cubeGeo = new BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
        const cubeMat = new MeshStandardMaterial({
          color: palette.accent,
          roughness: 0.6,
          flatShading: true,
        });
        const cubeMesh = new Mesh(cubeGeo, cubeMat);
        cubeMesh.castShadow = true;
        root.add(cubeMesh);
        disposables.push(cubeGeo, cubeMat);

        // Place target ring
        const targetGeo = new RingGeometry(CUBE_SIZE * 0.72, CUBE_SIZE * 0.8, 48);
        const targetMat = new MeshBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        const targetMesh = new Mesh(targetGeo, targetMat);
        root.add(targetMesh);
        disposables.push(targetGeo, targetMat);

        // Teleop cursor ring
        const cursorGeo = new RingGeometry(0.006, 0.0075, 32);
        const cursorMat = new MeshBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        });
        const cursorMesh = new Mesh(cursorGeo, cursorMat);
        cursorMesh.visible = false;
        root.add(cursorMesh);
        disposables.push(cursorGeo, cursorMat);

        // Table grid shader + shadow catcher
        const planeGeo = new PlaneGeometry(0.9, 0.9);
        const tableMat = new ShaderMaterial({
          vertexShader: tableVertex,
          fragmentShader: tableFragment,
          transparent: true,
          depthWrite: false,
          uniforms: {
            uLine: { value: new Color(palette.line) },
            uAccent: { value: new Color(palette.accent) },
            uPanX: { value: PAN_X },
            uRMin: { value: R_MIN },
            uRMax: { value: R_MAX },
            uAngleMax: { value: ANGLE_MAX },
          },
        });
        const tableMesh = new Mesh(planeGeo, tableMat);
        tableMesh.renderOrder = -1;
        tableMesh.matrixAutoUpdate = false;
        tableMesh.updateMatrix();
        root.add(tableMesh);

        const shadowMat = new ShadowMaterial({
          opacity: 0.14,
          color: palette.graphite,
        });
        const shadowMesh = new Mesh(planeGeo, shadowMat);
        shadowMesh.position.set(0, 0, 0.0005);
        shadowMesh.receiveShadow = true;
        shadowMesh.matrixAutoUpdate = false;
        shadowMesh.updateMatrix();
        root.add(shadowMesh);
        disposables.push(planeGeo, tableMat, shadowMat);

        // Controller
        const controller = new ArmController(buildChain(arm.manifest.joints));
        if (reducedMotionRef.current) {
          for (let i = 0; i < 120; i++) controller.step(1 / 60);
        }

        let trailCount = 0;
        let lastTelemetry = 0;

        const applyStateAndRender = (now: number, dt: number, advance: boolean) => {
          if (advance) {
            const live = pointerActive && now - pointerAt < POINTER_IDLE_MS;
            controller.setTeleop(live ? pointerGoal : null);
            controller.step(Math.min(dt, 1 / 30));
          }

          for (let i = 0; i < 5; i++) {
            const pv = armPivots[i];
            if (pv) pv.node.quaternion.setFromAxisAngle(pv.axis, controller.q[i]);
          }
          if (jawPivot) {
            jawPivot.node.quaternion.setFromAxisAngle(jawPivot.axis, controller.gripper);
          }

          cubeMesh.position.copy(controller.cube.position);
          cubeMesh.quaternion.copy(controller.cube.quaternion);

          targetMesh.position.set(controller.placeTarget.x, controller.placeTarget.y, 0.0008);
          targetMesh.visible = controller.phase !== "teleop";

          const showCursor = controller.phase === "teleop";
          cursorMesh.visible = showCursor;
          if (showCursor) {
            cursorMesh.position.set(controller.reference.x, controller.reference.y, 0.0008);
          }

          let tcp: Vector3 | undefined;
          if (advance) {
            tcp = controller.measuredTcp();
            if (trailCount < TRAIL_POINTS) trailCount++;
            trailArr.copyWithin(3, 0, (TRAIL_POINTS - 1) * 3);
            trailArr[0] = tcp.x;
            trailArr[1] = tcp.y;
            trailArr[2] = tcp.z;
            trailAttr.needsUpdate = true;
            trailGeo.setDrawRange(0, trailCount);
          }

          renderer!.render(scene, camera);

          if (!advance || now - lastTelemetry > TELEMETRY_MS) {
            lastTelemetry = now;
            onTelemetryRef.current(controller.telemetry(tcp));
          }
        };

        const stopLoop = () => {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          lastFrameTime = 0;
        };

        const tick = (now: number) => {
          if (disposed || !isVisible || !isDocVisible || reducedMotionRef.current) {
            rafId = 0;
            lastFrameTime = 0;
            return;
          }
          const dt = lastFrameTime ? (now - lastFrameTime) / 1000 : 1 / 60;
          lastFrameTime = now;
          applyStateAndRender(now, dt, true);
          rafId = requestAnimationFrame(tick);
        };

        const syncLoop = () => {
          if (disposed) return;
          if (reducedMotionRef.current) {
            stopLoop();
            applyStateAndRender(performance.now(), 0, false);
          } else if (isVisible && isDocVisible) {
            if (!rafId) {
              lastFrameTime = 0;
              rafId = requestAnimationFrame(tick);
            }
          } else {
            stopLoop();
          }
        };

        renderOnceRef.current = () => applyStateAndRender(performance.now(), 0, false);
        syncLoopRef.current = syncLoop;

        // Resize handling
        ro = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry || !renderer) return;
          const w = Math.max(1, Math.round(entry.contentRect.width));
          const h = Math.max(1, Math.round(entry.contentRect.height));
          cachedRect = null;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(w, h, false);
          updateCamera(camera, w, h);
          if (reducedMotionRef.current) {
            applyStateAndRender(performance.now(), 0, false);
          }
        });
        ro.observe(wrap);

        // Pause rendering while hero is off-screen
        io = new IntersectionObserver(([entry]) => {
          isVisible = entry.isIntersecting;
          syncLoop();
        });
        io.observe(wrap);

        // Pause rendering when tab is hidden
        onVisibilityChange = () => {
          isDocVisible = !document.hidden;
          syncLoop();
        };
        document.addEventListener("visibilitychange", onVisibilityChange);

        // Teleop pointer listeners
        onPointerMove = (e: PointerEvent) => {
          if (reducedMotionRef.current || e.pointerType === "touch") return;
          if (!cachedRect) cachedRect = wrap.getBoundingClientRect();
          ndc.set(
            ((e.clientX - cachedRect.left) / cachedRect.width) * 2 - 1,
            -((e.clientY - cachedRect.top) / cachedRect.height) * 2 + 1
          );
          raycaster.setFromCamera(ndc, camera);
          if (!raycaster.ray.intersectPlane(tablePlane, rayHit)) return;
          // world (x, y, z) -> base (x, -z, y)
          pointerGoal.set(rayHit.x, -rayHit.z, rayHit.y);
          pointerActive = true;
          pointerAt = performance.now();
        };
        onPointerLeave = () => {
          pointerActive = false;
        };
        wrap.addEventListener("pointermove", onPointerMove, { passive: true });
        wrap.addEventListener("pointerleave", onPointerLeave, { passive: true });
        window.addEventListener("scroll", invalidateRect, { passive: true });

        // Render initial frame immediately and start loop if motion allowed
        applyStateAndRender(performance.now(), 0, false);
        syncLoop();
      })
      .catch((err) => {
        if (!disposed) {
          console.warn("arm sim unavailable:", err);
          onErrorRef.current();
        }
      });

    return () => {
      disposed = true;
      renderOnceRef.current = null;
      syncLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
      ro?.disconnect();
      if (onVisibilityChange) {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (onPointerMove) wrap.removeEventListener("pointermove", onPointerMove);
      if (onPointerLeave) wrap.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", invalidateRect);
      for (const d of disposables) d.dispose();
      renderer?.dispose();
      if (canvas && canvas.parentNode === wrap) wrap.removeChild(canvas);
    };
  }, []);

  return <div ref={wrapRef} className="absolute inset-0" />;
}
