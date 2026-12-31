import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import type { Handles, SceneControls } from './Lounge';
import { shadowTexture } from './Lounge';
import { extension, fraction, loadRig, Rig } from '../lib/rig';
import { seatIds, seatList, preset, range } from '../control';
import { motors } from '../models';
import type { Mesh } from 'three';
import type { Zones } from '../lib/comfortEffects';

export const defaultYaw = -0.196;
export function matchCushions(rig: Rig) {
  // The bundled reference GLB uses orange to flag one seat. Match the opposite upholstery in the demo.
  const left = rig.nodes.get('seat_left') as Mesh,
    right = rig.nodes.get('seat_right') as Mesh;
  if (left?.isMesh && right?.isMesh && right.material !== left.material) {
    if (!Array.isArray(right.material)) right.material.dispose();
    right.material = left.material;
  }
  return rig;
}
export function Lights({ rig }: { rig: Rig }) {
  const shade = useMemo(shadowTexture, []);
  useEffect(() => () => shade.dispose(), [shade]);
  return (
    <>
      <hemisphereLight args={['#fff6ec', '#d2b692', 1.46]} />
      <directionalLight position={[-3, 4, 2]} intensity={1.86} color="#fff5e7" />
      <directionalLight position={[3, 2, -3]} intensity={1.3} color="#f3f8ff" />
      {createPortal(
        <mesh rotation-x={-Math.PI / 2} scale={[rig.size.x * 1.38, rig.size.z * 1.48, 1]}>
          <planeGeometry />
          <meshBasicMaterial color="#442a1c" map={shade} transparent opacity={0.39} depthWrite={false} />
        </mesh>,
        rig.root,
      )}
    </>
  );
}
export type Still = (photo: string, zones: Zones[]) => void;
export function GlbRoom({
  controls,
  handles,
  still,
}: {
  controls: React.RefObject<SceneControls>;
  handles: React.RefObject<Handles>;
  still: Still;
}) {
  const [rig, set] = useState<Rig>(),
    [error, fail] = useState<Error>();
  const config = controls.current.state.model;
  useEffect(() => {
    let active = true,
      loaded: Rig;
    fetch(config.asset)
      .then((res) => res.arrayBuffer())
      .then(loadRig)
      .then(
        (r) => {
          if (!active) return r.dispose();
          if (config.matchCushions) matchCushions(r);
          loaded = r;
          set(r);
        },
        (e) => {
          if (active) fail(e);
        },
      );
    return () => {
      active = false;
      loaded?.dispose();
    };
  }, [config.asset, config.matchCushions]);
  if (error) throw error;
  return rig ? <Runtime {...{ rig, controls, handles, still }} /> : null;
}
function Runtime({
  rig,
  controls,
  handles,
  still,
}: {
  rig: Rig;
  controls: React.RefObject<SceneControls>;
  handles: React.RefObject<Handles>;
  still: Still;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const initial = controls.current.state;
  const poses = useRef(seatList(initial).map((seat) => ({ ...seat })));
  const taken = useRef(!!initial.model.photo);
  const reduced = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useLayoutEffect(() => {
    controls.current.invalidate = invalidate;
    invalidate();
    return () => {
      controls.current.invalidate = undefined;
    };
  }, [invalidate, controls]);
  useFrame(({ camera, size, gl, scene }, dt) => {
    const { state, yaw, dragging, effects, meter } = controls.current;
    const c = state.model;
    meter.frame(performance.now());
    if (!taken.current && size.width > 1) {
      taken.current = true;
      rig.pose(
        c,
        c.seats.map(() => preset(c, 'welcome')),
        defaultYaw,
      );
      gl.render(scene, camera);
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1120, gl.domElement.width);
      canvas.height = Math.round(canvas.width * 0.75);
      canvas.getContext('2d')!.drawImage(gl.domElement, 0, 0, canvas.width, canvas.height);
      still(
        canvas.toDataURL('image/webp', 0.92),
        c.seats.map((b) => rig.zones(camera, b)),
      );
    }
    const ids = seatIds(state);
    seatList(state).forEach((seat, i) => {
      for (const k of motors) {
        const d = c.drives[k],
          p = poses.current[i];
        if (!d || p[k] === seat[k]) continue;
        const [min, max] = range(c, k),
          span = max - min;
        const joint = c.seats[i].joints[k];
        const a = extension(d, (p[k] - min) / span, joint),
          target = extension(d, (seat[k] - min) / span, joint);
        const delta = reduced || dragging ? 1 : (d.speed * Math.min(dt, 0.08)) / d.stroke;
        if (Math.abs(target - a) <= delta) p[k] = seat[k];
        else {
          p[k] = min + fraction(d, a + Math.sign(target - a) * delta, joint) * span;
          invalidate();
        }
      }
    });
    rig.pose(c, poses.current, yaw);
    c.seats.forEach((b, i) => {
      effects.zones[i] = rig.zones(camera, b);
      let previous = 0;
      for (const type of ['head', 'leg'] as const) {
        const grip = handles.current[ids[i] + type],
          j = b.joints[type === 'head' ? 'headAngle' : 'legAngle'];
        if (!grip || grip.hidden || !j) continue;
        const v = rig.project(camera, j.node, j.grip);
        const x = Math.max(22, Math.min(size.width - 22, (1 + v.x) * size.width * 0.5));
        let y = (1 - v.y) * size.height * 0.5;
        y =
          type === 'head'
            ? Math.max(30, Math.min(y, size.height * 0.74 - 44))
            : Math.max(previous + 44, Math.min(y, size.height * 0.74));
        previous = y;
        grip.style.transform = 'translate3d(' + (x - 22) + 'px,' + (y - 22) + 'px,0)';
      }
    });
    effects.refresh?.();
  });
  return (
    <>
      <Lights rig={rig} />
      <primitive
        object={rig.root}
        dispose={null}
        onPointerDown={(e) => {
          const { state, begin } = controls.current;
          for (let obj = e.object; obj; obj = obj.parent) {
            const id = rig.ids.get(obj);
            if (!id) continue;
            for (const [i, b] of state.model.seats.entries()) {
              for (const k of ['headAngle', 'legAngle'] as const)
                if (state.model.drives[k] && b.joints[k]?.node === id) {
                  e.stopPropagation();
                  begin(e.nativeEvent, seatIds(state)[i], k === 'headAngle' ? 'head' : 'leg');
                  return;
                }
            }
          }
        }}
      />
    </>
  );
}
