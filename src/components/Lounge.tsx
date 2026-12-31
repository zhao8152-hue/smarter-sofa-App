import { GlbRoom, type Still } from './RigView';
import type { Side } from '../types';
import { seatAt, seatIds, seatLabel, supported } from '../control';
import ComfortEffects from './ComfortEffects';
import { hasComfort, type Band, type Projection } from '../lib/comfortEffects';
import { LegDrive } from '../lib/legDrive';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useLoader, useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as T from 'three';
import { AppState, ModelConfig } from '../types';
import { ChevronUp, ChevronDown, Rotate3D, Check, RotateCcw } from 'lucide-react';
import { JointMotion } from '../lib/jointMotion';
import { DragMeter } from '../lib/dragMeter';
import { range } from '../control';
import { t } from '../i18n';
import { buildSofa, leatherMaps, legGrip, positionSeat } from '../lib/upholstery';

const sides = ['left', 'right'] as const;
const parts = ['head', 'leg'] as const;

type Part = (typeof parts)[number];
export type Handles = Record<string, HTMLDivElement | null>;
const keyOf = (type: Part) => (type === 'head' ? 'headAngle' : 'legAngle');
type Move = (side: Side, part: 'head' | 'leg', angle: number) => void;
const homeYaw = -0.196;
interface Props {
  still: Still;
  compact: boolean;
  state: AppState;
  onMove: Move;
  modelConfig: ModelConfig;
}
type Drag = {
  x: number;
  y: number;
  start: number;
  side: Side;
  type: 'head' | 'leg' | null;
  rotation: number;
  id: number;
  threshold: number;
  started: boolean;
};

export function shadowTexture() {
  const size = 128,
    data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs(((i % size) - 63.5) / 64),
      z = Math.abs((Math.floor(i / size) - 63.5) / 64);
    const r = (x ** 6 + z ** 6) ** (1 / 6);
    data.set([255, 255, 255, Math.round(255 * (1 - T.MathUtils.smoothstep(r, 0.54, 0.99)))], 4 * i);
  }
  const texture = new T.DataTexture(data, size, size);
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface SceneControls {
  effects: Projection;
  meter: DragMeter;
  state: AppState;
  yaw: number;
  dragging: boolean;
  begin: (e: PointerEvent, side: Side, type: Part | null) => void;
  invalidate?: () => void;
}
function Room({
  compact,
  controls,
  handles,
}: {
  compact: boolean;
  controls: React.RefObject<SceneControls>;
  handles: React.RefObject<Handles>;
}) {
  const hide = useLoader(T.TextureLoader, './lounge.webp');
  const assets = useMemo(() => {
    const maps = leatherMaps(compact),
      shadow = shadowTexture();
    const { group, seats } = buildSofa(maps, hide, compact);
    return { group, seats, shadow, maps };
  }, [hide, compact]);
  const { group, seats, shadow } = assets;
  const root = useRef<T.Group>(null);
  const screen = useMemo(() => new T.Vector3(), []);
  const initial = controls.current.state;
  // Reproject only on actual WebGL frames. The lightweight effects layer
  // reuses these seat-specific anchors while the model is stationary.
  function band(object: T.Object3D, y: number, z: number, half: number): Band {
    object.localToWorld(screen.set(-half, y, z)).project(camera);
    const left = 500 * (screen.x + 1),
      top = 375 * (1 - screen.y);
    object.localToWorld(screen.set(half, y, z)).project(camera);
    const dx = (500 * (screen.x + 1) - left) / 2,
      dy = (375 * (1 - screen.y) - top) / 2;
    return { x: left + dx, y: top + dy, dx, dy };
  }
  const camera = useThree((s) => s.camera);
  const pose = useRef(
    [initial.leftSeat, initial.rightSeat].map((s) => ({
      back: new JointMotion(s.headAngle),
      foot: new LegDrive(s.legAngle),
    })),
  );
  const invalidate = useThree((s) => s.invalidate);
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useEffect(() => {
    controls.current.invalidate = invalidate;
    invalidate();
    return () => {
      controls.current.invalidate = undefined;
      group.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      shadow.dispose();
      assets.maps.map.dispose();
      assets.maps.normalMap.dispose();
    };
  }, [assets, invalidate, controls]);
  useFrame(({ size: viewport }, delta) => {
    const { state, yaw, meter } = controls.current;
    meter.frame(performance.now());
    const step = reduced ? 1 : 1 - Math.exp(-Math.min(0.07, delta) * 9);
    const approach = (n: number, goal: number, precision = 0.08) => {
      if (Math.abs(goal - n) < precision) return goal;
      invalidate();
      return T.MathUtils.lerp(n, goal, step);
    };
    root.current!.rotation.y = approach(root.current!.rotation.y, yaw, 0.003);
    [state.leftSeat, state.rightSeat].forEach((s, i) => {
      const v = pose.current[i];
      const back = v.back.advance(s.headAngle, delta, controls.current.dragging, reduced);
      const leg = v.foot.advance(s.legAngle, delta, controls.current.dragging, reduced);
      if (back !== s.headAngle || Math.abs(leg - s.legAngle) > 0.00001) invalidate();
      positionSeat(seats[i], back, leg);
      if (hasComfort(s)) {
        const cushion = band(seats[i].seat, 0.108, 0.19, 0.347);
        seats[i].seat.localToWorld(screen.set(0, 0.105, 0.37)).project(camera);
        const depth = { x: 500 * (1 + screen.x) - cushion.x, y: 375 * (1 - screen.y) - cushion.y };
        controls.current.effects.zones[i] = {
          top: band(seats[i].back, 0.49, 0.105, 0.35),
          lumbar: band(seats[i].back, 0.13, 0.14, 0.35),
          cushion,
          depth,
        };
      }
      // Project each moving hinge's local anchor after interpolation. DOM handles
      // retain a constant hit area regardless of zoom, viewport or pixel ratio.
      let previousY = 0;
      for (const type of parts) {
        const handle = handles.current[sides[i] + type];
        if (!handle || handle.hidden) continue;
        if (type === 'head') seats[i].back.localToWorld(screen.set(0, 0.245, 0.143));
        else seats[i].foot.localToWorld(screen.set(...legGrip));
        screen.project(camera);
        let y = ((1 - screen.y) * viewport.height) / 2;
        // Keep both touch targets accessible when fully reclined on small phones.
        if (type === 'head') {
          y = Math.min(y, viewport.height * 0.74 - 44);
          previousY = y;
        } else y = Math.max(previousY + 44, Math.min(y, viewport.height * 0.74));
        const x = ((screen.x + 1) * viewport.width) / 2;
        handle.style.transform = 'translate3d(' + (x - 22).toFixed(1) + 'px,' + (y - 22).toFixed(1) + 'px,0)';
      }
    });
    controls.current.effects.refresh?.();
  });
  function start(e: ThreeEvent<PointerEvent>) {
    e.stopPropagation();
    let obj: T.Object3D | null = e.object;
    let type: Drag['type'] = null,
      side: Drag['side'] = 'left';
    while (obj) {
      if (obj.name === 'right') side = 'right';
      if (obj.name.startsWith('backrest_')) type = 'head';
      if (obj.name.startsWith('legrest_') || obj.name === 'knee_wrap') type = 'leg';
      obj = obj.parent;
    }
    controls.current.begin(e.nativeEvent, side, type);
  }
  return (
    <>
      {!compact && (
        <Environment resolution={128} frames={1}>
          <Lightformer
            intensity={3.1}
            position={[4, 3, 1]}
            rotation-y={-Math.PI / 2}
            scale={[4, 5, 1]}
            color="#fff6e5"
          />
          <Lightformer intensity={0.81} position={[-4, 3, 3]} rotation-y={Math.PI / 2} scale={[4, 3, 1]} />
          <Lightformer intensity={1.5} position={[0, 4, -2]} rotation-x={Math.PI / 2} scale={[8, 2, 1]} />
        </Environment>
      )}
      <hemisphereLight args={['#fff5e9', '#c29774', compact ? 1.47 : 1.16]} />
      <directionalLight
        castShadow={!compact}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-1.65}
        shadow-camera-right={1.65}
        shadow-camera-top={1.65}
        shadow-camera-bottom={-1.65}
        shadow-normalBias={0.009}
        shadow-bias={-0.0003}
        shadow-radius={3}
        position={[4, 3, 2]}
        intensity={2.7}
        color="#fff3db"
      />
      <directionalLight position={[-3, 2, -4]} intensity={1.58} color="#ffe6cd" />
      <group ref={root} scale={0.972} onPointerDown={start}>
        <primitive object={group} />
        <mesh rotation-x={-Math.PI / 2} position={[-0.11, 0.001, -0.035]}>
          <planeGeometry args={[3.4, 1.8]} />
          <meshBasicMaterial map={shadow} color="#482207" transparent opacity={0.74} depthWrite={false} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0]}>
          <planeGeometry args={[2.55, 1.1]} />
          <meshBasicMaterial map={shadow} color="#1d0d04" transparent opacity={0.93} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}

export default function Lounge({ still, state, onMove, modelConfig, compact }: Props) {
  const sides = seatIds(state);
  const surface = useRef<HTMLDivElement>(null);
  const meter = useMemo(() => new DragMeter(), []);
  useEffect(() => {
    // Some touch browsers consume the next tap to cancel a fling. Only opt
    // out on drag targets, never on the controls or the surrounding page.
    const el = surface.current!;
    function preventFling(e: TouchEvent) {
      if (e.cancelable && e.target instanceof Element && e.target.closest('.turn-plane,canvas,.grip'))
        e.preventDefault();
    }
    el.addEventListener('touchstart', preventFling, { passive: false });
    return () => el.removeEventListener('touchstart', preventFling);
  }, []);
  const [yaw, setYaw] = useState(homeYaw);
  const [rotating, setRotating] = useState(false);
  const [active, setActive] = useState<Pick<Drag, 'side' | 'type'> | null>(null);
  const drag = useRef<Drag | null>(null);
  const handles = useRef<Handles>({});
  const { language: l, selection, locked, connected } = state;
  const enabled = connected && !locked;
  const isSelected = (side: Side) => enabled && (selection === 'both' || selection === side);
  const label = (side: Side, type: Part) =>
    seatLabel(state, side) + ' · ' + t(l, type === 'head' ? 'back' : 'leg');
  const angle = (side: Side, type: Part) => seatAt(state, side)[keyOf(type)];

  // The gesture mode is explicit. Neither diagonal travel nor crossing another
  // surface can turn an adjustment into a camera gesture mid-drag.
  function begin(e: PointerEvent, side: Side, type: Part | null, handle = false) {
    if (drag.current || e.button !== 0 || !e.isPrimary) return;
    if (!rotating && (!type || !isSelected(side))) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      side,
      type: rotating ? null : type,
      start: type ? angle(side, type) : 0,
      rotation: yaw,
      started: false,
      threshold: e.pointerType === 'touch' ? (handle ? 5 : 8) : 3,
    };
    if (handle) setActive({ side, type });
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const distance = d.type ? e.clientY - d.y : e.clientX - d.x;
    if (!d.started) {
      if (Math.abs(distance) < d.threshold) return;
      d.started = true;
      if (d.type) setActive({ side: d.side, type: d.type });
    }
    if (!d.type) {
      const target = T.MathUtils.clamp(d.rotation + distance * 0.006, -1.12, 1.12);
      if (yaw !== target) {
        meter.changed(performance.now());
        setYaw(target);
      }
      return;
    }
    if (!isSelected(d.side)) return;
    const [min, max] = range(modelConfig, keyOf(d.type));
    const next = T.MathUtils.clamp(
      Math.round(d.start + distance * (d.type === 'head' ? 0.55 : -0.72)),
      min,
      max,
    );
    if (next !== angle(d.side, d.type)) {
      meter.changed(performance.now());
      onMove(d.side, d.type, next);
    }
  }
  useEffect(() => {
    function stop(e?: Event) {
      if (e instanceof PointerEvent && drag.current?.id !== e.pointerId) return;
      meter.end();
      drag.current = null;
      setActive(null);
    }
    stop();
    const events = ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'];
    for (const name of events) window.addEventListener(name, stop);
    return () => {
      for (const name of events) window.removeEventListener(name, stop);
    };
  }, [selection, enabled, rotating, meter]);

  // Publish the latest pose to the render loop without reconciling lights,
  // meshes and the WebGL canvas on every pointer move.
  const effects = useMemo<Projection>(() => ({ zones: [] }), []);
  const controls = useRef<SceneControls>({ state, yaw, begin, meter, dragging: false, effects });
  useLayoutEffect(() => {
    const c = controls.current;
    c.begin = begin;
    c.dragging = active !== null;
    c.state = state;
    c.yaw = yaw;
  });
  useLayoutEffect(() => {
    controls.current.invalidate?.();
  }, [
    yaw,
    rotating,
    enabled,
    selection,
    state.leftSeat,
    state.rightSeat,
    state.middleSeat,
    state.middle2Seat,
  ]);

  const canvas = useMemo(
    () => (
      <Canvas
        shadows={compact ? false : 'percentage'}
        flat
        camera={{ position: [0, 1.65, 9.0], fov: 12.42, near: 0.1, far: 30 }}
        frameloop="demand"
        onCreated={({ camera }) => camera.lookAt(0, 0.522, 0)}
        dpr={[1, compact ? 1.35 : 2]}
        gl={{ antialias: true, alpha: true }}
      >
        {modelConfig.engine === 'glb' ? (
          <GlbRoom still={still} controls={controls} handles={handles} />
        ) : (
          <Room compact={compact} controls={controls} handles={handles} />
        )}
      </Canvas>
    ),
    [compact, modelConfig.id],
  );
  return (
    <div ref={surface} className="lounge" onPointerMove={move}>
      <img src="./room.webp" alt="" draggable={false} />
      {canvas}
      <ComfortEffects state={state} projection={effects} />
      <button className="turn-mode" aria-pressed={rotating} onClick={() => setRotating((v) => !v)}>
        {rotating ? <Check size={17} /> : <Rotate3D size={18} />}
        {t(l, rotating ? 'turnDone' : 'turn')}
      </button>
      {rotating ? (
        <div
          className="turn-plane"
          onPointerDown={(e) => begin(e.nativeEvent, 'left', null)}
          role="slider"
          tabIndex={0}
          aria-label={t(l, 'turn')}
          aria-valuemin={-64}
          aria-valuemax={64}
          aria-valuenow={Math.round((yaw * 180) / Math.PI)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setRotating(false);
            if (e.key === 'Home') setYaw(homeYaw);
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              setYaw((v) => T.MathUtils.clamp(v + (e.key === 'ArrowLeft' ? -0.1 : 0.1), -1.12, 1.12));
            }
          }}
        />
      ) : null}
      {rotating ? (
        <button className="turn-reset" onClick={() => setYaw(homeYaw)}>
          <RotateCcw size={14} />
          {t(l, 'turnReset')}
        </button>
      ) : (
        enabled && (
          <small className="drag-tip">
            {active?.type ? (
              <>
                {selection === 'both'
                  ? seatLabel(state, 'both') + ' · ' + t(l, active.type === 'head' ? 'back' : 'leg')
                  : label(active.side, active.type)}
                <b>{angle(active.side, active.type)}°</b>
              </>
            ) : (
              t(l, 'drag')
            )}
          </small>
        )
      )}
      {sides.map((side) =>
        parts
          .filter((type) => supported(modelConfig, keyOf(type)))
          .map((type) => {
            const id = side + type;
            const value = angle(side, type);
            const [min, max] = range(modelConfig, keyOf(type));
            const up = type === 'head' ? value > min : value < max;
            const down = type === 'head' ? value < max : value > min;
            return (
              <div
                key={id}
                className="grip"
                hidden={rotating || !isSelected(side)}
                ref={(el) => {
                  handles.current[id] = el;
                }}
                role="slider"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label={label(side, type)}
                aria-valuemin={min}
                aria-valuemax={max}
                aria-valuenow={value}
                aria-valuetext={value + '°'}
                data-active={active?.type === type && active.side === side}
                onPointerDown={(e) => begin(e.nativeEvent, side, type, true)}
                onKeyDown={(e) => {
                  const keys: Record<string, number> = {
                    ArrowUp: value + 1,
                    ArrowRight: value + 1,
                    ArrowDown: value - 1,
                    ArrowLeft: value - 1,
                    Home: min,
                    End: max,
                  };
                  if (Object.hasOwn(keys, e.key)) {
                    e.preventDefault();
                    onMove(side, type, keys[e.key]);
                  }
                }}
              >
                {up && <ChevronUp className="above" size={15} />}
                <span />
                {down && <ChevronDown className="below" size={15} />}
              </div>
            );
          }),
      )}
    </div>
  );
}
