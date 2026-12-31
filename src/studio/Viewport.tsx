import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { Rotate3d } from 'lucide-react';
import { overhead, homePitch, type StudioView } from './navigation';
import * as T from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { Rig } from './binding';
import type { Role } from '../lib/rig';

export function StudioMark() {
  return (
    <svg viewBox="0 0 36 32" width="31" height="28" fill="currentColor" aria-hidden="true">
      <path d="M3 9.2 16.6 2a3 3 0 0 1 2.8 0L33 9.2l-5.5 3L18 7.3l-9.6 5z" />
      <path d="m2 12.3 5 2.6v4.9l11 5.8 11-5.8v-4.9l5-2.6v10.4L18 31 2 22.7z" />
      <path d="m9.8 16.6 8.2-4.3 8.2 4.3-8.2 4.3z" />
    </svg>
  );
}

export function PartSymbol({ role }: { role: Role }) {
  const paths = {
    neckAngle: 'M4 6.7 3.5 5Q3 3 5 2.8l2.2-.3Q9 2.4 9.2 4l.4 1.9z',
    headAngle: 'M4.3 8.4 9.9 7.5 11.3 14 6 15z',
    waistAngle: 'M7.5 12.1 11.2 11.5 12 14.4 8 15z',
    seat: 'M6.1 16.4 17.3 15.1Q19 15 19 16.7v1.6H7z',
    legAngle: 'M19 18.4 22 21.8 20.2 23 17 19.6z',
    arm: 'M10 12.4h7.2q1.1 0 1.1 1.1v.7L10.8 15z',
  };
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 25 25"
      stroke="currentColor"
      strokeWidth="1.25"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <g opacity=".45">
        <path d="M9 19v2h7v-2" />
        {(['neckAngle', 'headAngle', 'seat', 'legAngle'] as const).map((id) => (
          <path key={id} d={paths[id]} />
        ))}
      </g>
      <path d={paths[role]} fill="currentColor" fillOpacity=".45" strokeWidth="1.45" />
    </svg>
  );
}

export function ViewControls({
  view,
  editing,
  orbitOnly,
}: {
  view: StudioView;
  editing: boolean;
  orbitOnly: boolean;
}) {
  const { yaw, pitch, zoom } = useSyncExternalStore(view.subscribe, view.get);
  const angle = Math.round((yaw * 180) / Math.PI);
  const level = Math.round((pitch * 180) / Math.PI);
  const flat = Math.abs(pitch - homePitch) < 0.01;
  return (
    <>
      <Axes yaw={yaw} pitch={pitch} />
      <div className="st-navigation-tip">
        <span>{editing && !orbitOnly ? '中键或 Alt 拖动旋转' : '拖动旋转'} · 右键平移 · 滚轮缩放</span>
        <span>{editing && !orbitOnly ? '点右上角环绕图标旋转' : '单指旋转'} · 双指平移或缩放</span>
      </div>
      <div className="st-yaw" data-pitch={level} data-zoom={zoom.toFixed(3)}>
        <button aria-pressed={flat && angle === 0} onClick={() => view.turn(0)}>
          正面
        </button>
        <button aria-pressed={flat && Math.abs(angle) === 90} onClick={() => view.turn(-Math.PI / 2)}>
          侧面
        </button>
        <button aria-pressed={flat && Math.abs(angle) === 180} onClick={() => view.turn(Math.PI)}>
          背面
        </button>
        <button aria-pressed={level === 90} onClick={() => view.turn(0, overhead)}>
          俯视
        </button>
        <i />
        <Rotate3d size={16} />
        <input
          type="range"
          aria-label="旋转模型"
          min={-180}
          max={180}
          value={angle}
          onChange={(e) => view.rotate((+e.target.value * Math.PI) / 180, pitch)}
        />
        <output>{angle}°</output>
        <button
          className="st-fit"
          title="居中并还原缩放"
          aria-label="居中并还原缩放"
          onClick={() => view.turn(yaw, pitch)}
        >
          {Math.round(zoom * 100)}%
        </button>
      </div>
    </>
  );
}
function Axes({ yaw, pitch }: { yaw: number; pitch: number }) {
  const sin = Math.sin(pitch);
  const axes = [
    { label: 'X', color: '#e18976', x: Math.cos(yaw) * 21, y: -Math.sin(yaw) * sin * 21 },
    { label: 'Y', color: '#a4c494', x: 0, y: -Math.cos(pitch) * 21 },
    { label: 'Z', color: '#83ace2', x: Math.sin(yaw) * 21, y: Math.cos(yaw) * sin * 21 },
  ];
  return (
    <svg className="st-axes" viewBox="-34 -34 68 68" aria-hidden="true">
      {axes
        .filter(({ x, y }) => Math.hypot(x, y) > 5)
        .map(({ label, x, y, color }) => (
          <g key={label} stroke={color}>
            <line x2={x} y2={y} strokeWidth="1.5" />
            <circle cx={x} cy={y} r="2" fill={color} />
            <text
              x={x * 1.36}
              y={y * 1.44}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="10"
              fontWeight="600"
              fill={color}
              stroke="none"
            >
              {label}
            </text>
          </g>
        ))}
      <circle r="3" fill="#dadbd9" />
    </svg>
  );
}

// Derivative-based line widths keep the reference grid fine on high DPI displays.
export function Ground({ rig, grid }: { rig: Rig; grid: boolean }) {
  const base = useMemo(() => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(15, 15),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { grid: { value: 1 } },
        vertexShader:
          'varying vec2 pos;varying vec2 screen;void main(){pos=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);screen=gl_Position.xy;}',
        fragmentShader: `varying vec2 pos;varying vec2 screen;
 uniform float grid;
 void main(){
 vec2 q=pos*4.;
 vec2 cell=abs(fract(q-.5)-.5)/max(fwidth(q),vec2(.0001));
 float line=1.-smoothstep(.03,.86,min(cell.x,cell.y));
 float soft=1.-smoothstep(1.15,4.8,length(pos*vec2(.82,1.14)));
 float drop=1.-smoothstep(.24,1.39,length(pos*vec2(.8,1.26)));
 vec2 edge=abs(screen*gl_FragCoord.w);
 float fade=1.-smoothstep(.68,1.,max(edge.x,edge.y));
 gl_FragColor=vec4(vec3(.85),grid*line*.14*soft*(1.-drop)*fade);
 }`,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.raycast = () => {};
    return mesh;
  }, []);
  useLayoutEffect(
    () => () => {
      base.geometry.dispose();
      base.material.dispose();
    },
    [base],
  );
  useFrame(() => {
    base.position.y = rig.root.position.y - 0.005;
    base.material.uniforms.grid.value = Number(grid);
  });
  return <primitive object={base} />;
}

export function Selection({ object, tag }: { object?: T.Object3D; tag: React.RefObject<HTMLDivElement> }) {
  const { size } = useThree();
  const point = useMemo(() => new T.Vector3(), []);
  const box = useMemo(() => new T.Box3(), []);
  useLayoutEffect(() => {
    if (!object) return;
    const outlines: { shell: T.Mesh; host: T.Mesh }[] = [];
    const shader = new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: { scale: { value: new T.Vector2(3.5 / size.width, 3.5 / size.height) } },
      vertexShader: `uniform vec2 scale;
 void main(){
 vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
 vec3 n=normalMatrix*normal;
 p.xy+=n.xy/max(length(n.xy),0.0001)*scale*p.w;
 gl_Position=p;
 }`,
      fragmentShader: 'void main(){gl_FragColor=vec4(1.,.68,.24,.96);}',
    });
    object.traverse((o) => {
      if (
        !(o instanceof T.Mesh) ||
        o instanceof T.SkinnedMesh ||
        o instanceof T.InstancedMesh ||
        !o.geometry.attributes.normal
      )
        return;
      const shell = new T.Mesh(o.geometry, shader);
      shell.raycast = () => {};
      shell.renderOrder = 2;
      outlines.push({ shell, host: o });
    });
    for (const { host, shell } of outlines) host.add(shell);
    return () => {
      for (const { shell } of outlines) shell.removeFromParent();
      shader.dispose();
    };
  }, [object, size.width, size.height]);
  useFrame(({ camera }) => {
    const el = tag.current;
    if (!el || !object) return;
    box.setFromObject(object);
    if (box.isEmpty()) {
      el.hidden = true;
      return;
    }
    box.getCenter(point);
    point.y = box.min.y + (box.max.y - box.min.y) * 0.59;
    point.project(camera);
    const x = ((1 + point.x) * size.width) / 2,
      y = ((1 - point.y) * size.height) / 2;
    el.hidden = x < 0 || x > size.width || y < 0 || y > size.height;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.dataset.right = String(x < 90 || (x > size.width / 2 && x < size.width - 90));
    el.dataset.lower = String(y < 90);
    el.style.setProperty(
      '--length',
      Math.min(size.width * 0.19, 155, Math.max(8, Math.min(x, size.width - x) - 78)) + 'px',
    );
  });
  return null;
}
