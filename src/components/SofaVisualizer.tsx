import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { AppState, SeatState, ModelConfig, ModelNodeMap } from '../types';
import { cn } from '../lib/utils';
import { Canvas, useFrame, ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Environment, ContactShadows, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { t } from '../i18n';

interface Props {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  modelConfig?: ModelConfig;
}

// ---------- 节点自动匹配 ----------

/** 用于识别节点角色的关键词映射 */
const ROLE_KEYWORDS: Record<string, string[]> = {
  backrest: ['backrest', 'back_rest', 'back', '靠背', '背部', '椅背'],
  legrest: ['legrest', 'leg_rest', 'leg', '腿托', '脚踏', '搁脚', '脚托'],
  seat: ['seat', '坐垫', '座垫', '座位', '椅面'],
  armrest: ['armrest', 'arm_rest', 'arm', '扶手', '肘托'],
  back_panel: ['back_panel', 'panel', '背板', '后板', '后背板'],
};

/** 检测节点名是否匹配某个角色 */
function matchRole(nodeName: string, role: string): boolean {
  const lower = nodeName.toLowerCase();
  const keywords = ROLE_KEYWORDS[role];
  if (!keywords) return false;
  return keywords.some(kw => lower.includes(kw));
}

/** 检测节点名的左右方位 */
function detectSide(nodeName: string): 'left' | 'right' | null {
  const lower = nodeName.toLowerCase();
  // 常见左右标识
  const leftPatterns = [/left/, /_l\b/, /\bleft\b/, /左/, /l$/, /^l_/];
  const rightPatterns = [/right/, /_r\b/, /\bright\b/, /右/, /r$/, /^r_/];
  for (const p of leftPatterns) { if (p.test(lower)) return 'left'; }
  for (const p of rightPatterns) { if (p.test(lower)) return 'right'; }
  return null;
}

/**
 * 从 GLTF 节点中自动匹配出各部件名称
 * 优先级：配置文件 > 关键词自动匹配
 */
function resolveNodeMap(
  gltfNodes: Record<string, THREE.Object3D>,
  configNodes?: ModelNodeMap,
): ModelNodeMap {
  const result: ModelNodeMap = {};

  // 收集所有 Mesh 节点名
  const meshNames: string[] = [];
  for (const [name, obj] of Object.entries(gltfNodes)) {
    if ((obj as THREE.Mesh).isMesh) {
      meshNames.push(name);
    }
  }

  // 如果已有配置文件映射，先使用
  if (configNodes) {
    // 验证配置中的节点名是否在 GLTF 中真实存在
    for (const [key, value] of Object.entries(configNodes)) {
      if (value && meshNames.includes(value)) {
        (result as any)[key] = value;
      }
    }
    // 如果配置已经提供了所有必需节点，直接返回
    const required = ['backrest_left', 'backrest_right', 'legrest_left', 'legrest_right'];
    if (required.every(r => (result as any)[r])) return result;
  }

  // 自动匹配：对每个未找到的节点角色，扫描 Mesh 节点名
  const roles = Object.keys(ROLE_KEYWORDS);
  for (const role of roles) {
    const sides: ['left', 'right'] = ['left', 'right'];
    for (const side of sides) {
      const key = `${role}_${side}` as keyof ModelNodeMap;
      if ((result as any)[key]) continue; // 已有配置

      // 找同时匹配 role 和 side 的节点
      const matched = meshNames.filter(name => {
        if ((result as any)[key]) return false;
        // 跳过已被其他角色匹配的节点
        for (const [, mappedName] of Object.entries(result)) {
          if (mappedName === name) return false;
        }
        return matchRole(name, role) && detectSide(name) === side;
      });

      if (matched.length > 0) {
        // 取最匹配的一个（名称最短的通常是最直接的）
        matched.sort((a, b) => a.length - b.length);
        (result as any)[key] = matched[0];
      }
    }
  }

  return result;
}

// ---------- 枢轴点计算 ----------

interface SeatPivotData {
  backPivot: THREE.Vector3;
  legPivot: THREE.Vector3;
  backOffset: THREE.Vector3;
  legOffset: THREE.Vector3;
  backPanelOffset: THREE.Vector3;
  backIndicatorPos: [number, number, number];
  legIndicatorPos: [number, number, number];
}

/** 根据节点映射表从 GLTF 中提取几何体 */
function extractGeometries(gltfNodes: Record<string, THREE.Object3D>, nodeMap: ModelNodeMap) {
  const geos: Record<string, THREE.BufferGeometry> = {};
  for (const [key, nodeName] of Object.entries(nodeMap)) {
    if (!nodeName) continue;
    const node = gltfNodes[nodeName];
    if (node && (node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      geos[key] = (mesh.geometry as THREE.BufferGeometry).clone();
    }
  }
  return geos;
}

/** 从几何体计算座椅枢轴点 */
function computeSeatPivots(
  backGeo: THREE.BufferGeometry,
  legGeo: THREE.BufferGeometry,
  backPanelGeo: THREE.BufferGeometry | null,
  seatGeo: THREE.BufferGeometry | null,
): SeatPivotData {
  backGeo.computeBoundingBox();
  legGeo.computeBoundingBox();
  if (seatGeo) seatGeo.computeBoundingBox();

  const backBox = backGeo.boundingBox!;
  const legBox = legGeo.boundingBox!;
  const seatBox = seatGeo?.boundingBox ?? null;

  const backCenter = new THREE.Vector3();
  backBox.getCenter(backCenter);

  // 靠背枢轴：底部中心
  const backPivot = new THREE.Vector3(backCenter.x, backBox.min.y, backCenter.z);
  const backOffset = backPivot.clone().negate();

  const legCenter = new THREE.Vector3();
  legBox.getCenter(legCenter);

  // 腿托枢轴：坐垫前下角（从侧视图看即坐垫左下边）
  const legPivotY = seatBox ? seatBox.min.y : legBox.min.y;
  const legPivotZ = seatBox ? seatBox.max.z : legBox.min.z;
  const legPivot = new THREE.Vector3(legCenter.x, legPivotY, legPivotZ);
  const legOffset = legPivot.clone().negate();

  const backPanelOffset = backPivot.clone().negate();

  const backIndicatorPos: [number, number, number] = [
    backCenter.x + backOffset.x,
    backCenter.y + backOffset.y,
    backCenter.z + backOffset.z,
  ];

  const legIndicatorPos: [number, number, number] = [
    legCenter.x + legOffset.x,
    legCenter.y + legOffset.y,
    legCenter.z + legOffset.z,
  ];

  return { backPivot, legPivot, backOffset, legOffset, backPanelOffset, backIndicatorPos, legIndicatorPos };
}

// ---------- 指示点动画 ----------

const IndicatorDot = React.memo(({ position, isDragging }: { position: [number, number, number], isDragging: boolean }) => {
  const outer1Ref = useRef<THREE.Mesh>(null);
  const outer2Ref = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);

  const coreR = 0.01;
  const midR = 0.018;
  const outerR = 0.026;

  useFrame((_, delta) => {
    timeRef.current += delta;
    const t = timeRef.current;
    const speed = isDragging ? 15 : 3;
    if (outer1Ref.current) {
      const scale1 = isDragging ? 1.5 + 0.1 * Math.sin(t * speed) : 1.2 + 0.2 * Math.sin(t * speed);
      outer1Ref.current.scale.set(scale1, scale1, scale1);
      (outer1Ref.current.material as THREE.MeshBasicMaterial).opacity = isDragging ? 0.8 : 0.5 + 0.2 * Math.sin(t * speed);
    }
    if (outer2Ref.current) {
      const scale2 = isDragging ? 2.2 + 0.2 * Math.sin(t * speed - 1) : 1.8 + 0.3 * Math.sin(t * speed - 1);
      outer2Ref.current.scale.set(scale2, scale2, scale2);
      (outer2Ref.current.material as THREE.MeshBasicMaterial).opacity = isDragging ? 0.5 : 0.2 + 0.1 * Math.sin(t * speed - 1);
    }
  });

  return (
    <group position={position}>
      <mesh renderOrder={3}>
        <sphereGeometry args={[coreR, 24, 24]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={1} depthTest={false} />
      </mesh>
      <mesh ref={outer1Ref} renderOrder={2}>
        <sphereGeometry args={[midR, 24, 24]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.6} depthTest={false} />
      </mesh>
      <mesh ref={outer2Ref} renderOrder={1}>
        <sphereGeometry args={[outerR, 24, 24]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthTest={false} />
      </mesh>
    </group>
  );
});
IndicatorDot.displayName = 'IndicatorDot';

// ---------- GLB 座椅组件 ----------

const GLBSeat = React.memo(({
  side,
  seatData,
  isSelected,
  onAngleChange,
  geometries,
  pivots,
  seatConfig,
}: {
  side: 'left' | 'right';
  seatData: SeatState;
  isSelected: boolean;
  onAngleChange: (type: 'head' | 'leg', angle: number) => void;
  geometries: Record<string, THREE.BufferGeometry>;
  pivots: SeatPivotData;
  seatConfig?: { headAngleRange?: [number, number]; legAngleRange?: [number, number] };
}) => {
  const backGroupRef = useRef<THREE.Group>(null);
  const backTranslateRef = useRef<THREE.Group>(null);
  const legGroupRef = useRef<THREE.Group>(null);
  const legTranslateRef = useRef<THREE.Group>(null);
  const seatRef = useRef<THREE.Group>(null);

  const [dragInfo, setDragInfo] = useState<{ type: 'head' | 'leg', startY: number, startAngle: number } | null>(null);
  const onAngleChangeRef = useRef(onAngleChange);
  onAngleChangeRef.current = onAngleChange;

  const prefix = side;
  const backGeo = geometries[`backrest_${prefix}`];
  const backPanelGeo = geometries[`back_panel_${prefix}`];
  const legGeo = geometries[`legrest_${prefix}`];
  const seatGeo = geometries[`seat_${prefix}`];
  const armrestGeo = geometries[`armrest_${prefix}`];

  // 从配置读取角度范围
  const maxHeadAngle = seatConfig?.headAngleRange?.[1] ?? 60;
  const maxLegAngle = seatConfig?.legAngleRange?.[1] ?? 90;

  useEffect(() => {
    if (!dragInfo) return;
    const handlePointerMove = (e: PointerEvent) => {
      e.preventDefault();
      const dy = dragInfo.startY - e.clientY;
      const deltaAngle = dragInfo.type === 'head' ? -dy * 0.6 : dy * 0.6;
      let newAngle = dragInfo.startAngle + deltaAngle;
      const max = dragInfo.type === 'head' ? maxHeadAngle : maxLegAngle;
      newAngle = Math.max(0, Math.min(newAngle, max));
      onAngleChangeRef.current(dragInfo.type, Math.round(newAngle));
    };
    const handlePointerUp = () => {
      setDragInfo(null);
      document.body.style.cursor = 'auto';
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      document.body.style.cursor = 'auto';
    };
  }, [dragInfo, maxHeadAngle, maxLegAngle]);

  const handlePointerDown = useCallback((e: ThreeEvent<PointerEvent>, type: 'head' | 'leg') => {
    if (!isSelected) return;
    e.stopPropagation();
    try { (e.target as any).setPointerCapture?.(e.pointerId); } catch {}
    document.body.style.cursor = 'ns-resize';
    setDragInfo({
      type,
      startY: e.clientY,
      startAngle: type === 'head' ? seatData.headAngle : seatData.legAngle
    });
  }, [isSelected, seatData.headAngle, seatData.legAngle]);

  useFrame((_, delta) => {
    const headRad = seatData.headAngle * (Math.PI / 180);
    const legRad = seatData.legAngle * (Math.PI / 180);

    const targetBackRot = -headRad;
    const backTranslateY = -(seatData.headAngle / maxHeadAngle) * 0.12;
    const backTranslateZ = (seatData.headAngle / maxHeadAngle) * 0.05;

    const targetLegRot = -legRad;
    const legTranslateY = (seatData.legAngle / maxLegAngle) * 0.08;
    const seatTranslateZ = -(seatData.legAngle / maxLegAngle) * 0.03;

    if (backGroupRef.current) {
      backGroupRef.current.rotation.x = THREE.MathUtils.damp(backGroupRef.current.rotation.x, targetBackRot, 4, delta);
    }
    if (backTranslateRef.current) {
      const pos = backTranslateRef.current.position;
      pos.y = THREE.MathUtils.damp(pos.y, backTranslateY, 4, delta);
      pos.z = THREE.MathUtils.damp(pos.z, backTranslateZ, 4, delta);
    }
    if (legGroupRef.current) {
      legGroupRef.current.rotation.x = THREE.MathUtils.damp(legGroupRef.current.rotation.x, targetLegRot, 4, delta);
    }
    if (legTranslateRef.current) {
      const pos = legTranslateRef.current.position;
      pos.y = THREE.MathUtils.damp(pos.y, legTranslateY, 4, delta);
    }
    if (seatRef.current) {
      const pos = seatRef.current.position;
      pos.z = THREE.MathUtils.damp(pos.z, seatTranslateZ, 4, delta);
    }
  });

  const mainColor = isSelected ? '#E87040' : '#C4A080';
  const accentColor = isSelected ? '#F4A261' : '#D4B996';
  const seatColor = isSelected ? '#D4622E' : '#B89070';

  return (
    <group>
      {armrestGeo && (
        <mesh geometry={armrestGeo}>
          <meshStandardMaterial color={mainColor} metalness={0.02} roughness={0.7} />
        </mesh>
      )}
      <group ref={seatRef}>
        {seatGeo && (
          <mesh geometry={seatGeo}>
            <meshStandardMaterial color={seatColor} metalness={0.02} roughness={0.7} />
          </mesh>
        )}
        <group ref={backTranslateRef}>
          <group ref={backGroupRef} position={pivots.backPivot} onPointerDown={(e) => handlePointerDown(e, 'head')}>
            {backGeo && (
              <mesh position={pivots.backOffset} geometry={backGeo}>
                <meshStandardMaterial color={mainColor} metalness={0.02} roughness={0.7} />
              </mesh>
            )}
            {backPanelGeo && (
              <mesh position={pivots.backPanelOffset} geometry={backPanelGeo}>
                <meshStandardMaterial color={accentColor} metalness={0.02} roughness={0.7} />
              </mesh>
            )}
            {isSelected && (
              <IndicatorDot position={pivots.backIndicatorPos} isDragging={dragInfo?.type === 'head'} />
            )}
          </group>
        </group>
        <group ref={legTranslateRef}>
          <group ref={legGroupRef} position={pivots.legPivot} onPointerDown={(e) => handlePointerDown(e, 'leg')}>
            {legGeo && (
              <mesh position={pivots.legOffset} geometry={legGeo}>
                <meshStandardMaterial color={mainColor} metalness={0.02} roughness={0.7} />
              </mesh>
            )}
            {isSelected && (
              <IndicatorDot position={pivots.legIndicatorPos} isDragging={dragInfo?.type === 'leg'} />
            )}
          </group>
        </group>
      </group>
    </group>
  );
});
GLBSeat.displayName = 'GLBSeat';

// ---------- WebGL 检测 ----------

function detectWebGL(): { supported: boolean; isMobile: boolean; isLowEnd: boolean } {
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isMobile, isLowEnd: true };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
    const isLowEnd = isMobile || /Mali-[TG4]|Adreno [345]\d{0,2}|PowerVR|Apple GPU|SwiftShader/i.test(renderer);
    return { supported: true, isMobile, isLowEnd };
  } catch {
    return { supported: false, isMobile, isLowEnd: true };
  }
}

// ---------- 2D 回退视图 ----------

function SofaFallback2D({ state, setState }: Props) {
  const currentSeat = state.selection === 'right' ? state.rightSeat : state.leftSeat;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-b from-slate-100 to-slate-50">
      <div className="w-full max-w-[280px]">
        <svg viewBox="0 0 320 200" className="w-full mb-4">
          <rect x="10" y="50" width="30" height="100" rx="8" fill="#E87040" />
          <rect x="280" y="50" width="30" height="100" rx="8" fill="#E87040" />
          <rect x="135" y="55" width="50" height="90" rx="6" fill="#C45520" />
          <rect x="45" y="90" width="85" height="30" rx="6" fill={state.selection === 'left' || state.selection === 'both' ? '#D4622E' : '#C4A080'} />
          <rect x="190" y="90" width="85" height="30" rx="6" fill={state.selection === 'right' || state.selection === 'both' ? '#D4622E' : '#C4A080'} />
          <rect x="45" y="20" width="85" height="75" rx="8" fill={state.selection === 'left' || state.selection === 'both' ? '#E87040' : '#C4A080'}
            transform={`rotate(${-currentSeat.headAngle * 0.5}, 45, 95)`} />
          <rect x="190" y="20" width="85" height="75" rx="8" fill={state.selection === 'right' || state.selection === 'both' ? '#E87040' : '#C4A080'}
            transform={`rotate(${-currentSeat.headAngle * 0.5}, 190, 95)`} />
          <rect x="45" y="118" width="85" height="20" rx="4" fill={state.selection === 'left' || state.selection === 'both' ? '#E87040' : '#C4A080'}
            transform={`rotate(${currentSeat.legAngle * 0.4}, 45, 118)`} />
          <rect x="190" y="118" width="85" height="20" rx="4" fill={state.selection === 'right' || state.selection === 'both' ? '#E87040' : '#C4A080'}
            transform={`rotate(${currentSeat.legAngle * 0.4}, 190, 118)`} />
        </svg>
        <p className="text-xs text-slate-400 text-center">{t(state.language, 'basicView')}</p>
      </div>
    </div>
  );
}

// ---------- 3D 场景 ----------

interface SceneProps {
  state: AppState;
  handleAngleChange: (seat: 'left' | 'right', type: 'head' | 'leg', angle: number) => void;
  webglInfo: { isLowEnd: boolean };
  modelConfig: ModelConfig;
}

function SofaScene({ state, handleAngleChange, webglInfo, modelConfig }: SceneProps) {
  // 动态构建 GLB URL
  const glbUrl = `./models/${state.activeModelId}.glb`;
  const gltf = useGLTF(glbUrl);

  // 节点映射 + 几何体提取
  const { geometries, leftPivots, rightPivots } = useMemo(() => {
    const nodeMap = resolveNodeMap(gltf.nodes, modelConfig.nodes);
    const geos = extractGeometries(gltf.nodes, nodeMap);

    const leftBackGeo = geos['backrest_left'];
    const leftLegGeo = geos['legrest_left'];
    const leftBackPanelGeo = geos['back_panel_left'] || null;
    const leftSeatGeo = geos['seat_left'] || null;
    const rightBackGeo = geos['backrest_right'];
    const rightLegGeo = geos['legrest_right'];
    const rightBackPanelGeo = geos['back_panel_right'] || null;
    const rightSeatGeo = geos['seat_right'] || null;

    const leftPivots = (leftBackGeo && leftLegGeo)
      ? computeSeatPivots(leftBackGeo, leftLegGeo, leftBackPanelGeo, leftSeatGeo) : null;
    const rightPivots = (rightBackGeo && rightLegGeo)
      ? computeSeatPivots(rightBackGeo, rightLegGeo, rightBackPanelGeo, rightSeatGeo) : null;

    return { geometries: geos, leftPivots, rightPivots };
  }, [gltf, modelConfig.nodes]);

  if (!leftPivots || !rightPivots) return null;

  const { scale, position } = modelConfig;

  return (
    <>
      <Environment resolution={webglInfo.isLowEnd ? 128 : 256} frames={1}>
        <group rotation={[-Math.PI / 2, 0, 0]}>
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 5, -9]} scale={[10, 10, 1]} color="#ffeedd" />
          <Lightformer intensity={1.5} rotation-y={Math.PI / 2} position={[-5, 1, -1]} scale={[20, 2, 1]} color="#ffddbb" />
          <Lightformer intensity={1.5} rotation-y={Math.PI / 2} position={[5, 1, -1]} scale={[20, 2, 1]} color="#ffddbb" />
          <Lightformer form="ring" color="#ffcc99" intensity={3} scale={10} position={[0, 5, 0]} rotation-x={Math.PI / 2} />
        </group>
      </Environment>

      <ambientLight intensity={0.8} color="#fff5e6" />
      <directionalLight position={[5, 10, 5]} intensity={1.5} color="#ffeedd" />
      <pointLight position={[-3, 4, -2]} intensity={0.8} color="#ffcc88" />

      <group scale={[scale, scale, scale]} position={position as [number, number, number]}>
        <GLBSeat
          side="left"
          seatData={state.leftSeat}
          isSelected={state.selection === 'left' || state.selection === 'both'}
          onAngleChange={(type, angle) => handleAngleChange('left', type, angle)}
          geometries={geometries}
          pivots={leftPivots}
          seatConfig={modelConfig.seatConfig}
        />
        <GLBSeat
          side="right"
          seatData={state.rightSeat}
          isSelected={state.selection === 'right' || state.selection === 'both'}
          onAngleChange={(type, angle) => handleAngleChange('right', type, angle)}
          geometries={geometries}
          pivots={rightPivots}
          seatConfig={modelConfig.seatConfig}
        />
      </group>

      <ContactShadows
        position={[0, -0.8, 0]}
        opacity={0.35}
        scale={10}
        blur={2}
        far={4}
        frames={webglInfo.isLowEnd ? 20 : 40}
        resolution={webglInfo.isLowEnd ? 128 : 256}
      />

      <OrbitControls
        makeDefault
        minPolarAngle={Math.PI / 2.8}
        maxPolarAngle={Math.PI / 2.8}
        minAzimuthAngle={Math.PI / 4}
        maxAzimuthAngle={Math.PI / 4}
        enableZoom={false}
        enablePan={false}
        enableRotate={false}
      />
    </>
  );
}

// ---------- 主导出组件 ----------

export default function SofaVisualizer({ state, setState, modelConfig: _modelConfig }: Props) {
  // 确保 modelConfig 有默认值
  const modelConfig = _modelConfig ?? {
    name: 'default',
    scale: 3,
    position: [0, 0.2, 0] as [number, number, number],
    camera: { position: [4, 2.5, 6] as [number, number, number], fov: 40 },
    nodes: {},
  };
  const [webglInfo] = useState(() => detectWebGL());

  const handleAngleChange = useCallback((seat: 'left' | 'right', type: 'head' | 'leg', angle: number) => {
    setState(prev => {
      const isBoth = prev.selection === 'both';
      const attr = type === 'head' ? 'headAngle' : 'legAngle';
      const newState = { ...prev };
      if (seat === 'left' || isBoth) newState.leftSeat = { ...newState.leftSeat, [attr]: angle };
      if (seat === 'right' || isBoth) newState.rightSeat = { ...newState.rightSeat, [attr]: angle };
      return newState;
    });
  }, [setState]);

  if (!webglInfo.supported) {
    return <SofaFallback2D state={state} setState={setState} />;
  }

  const dpr: [number, number] = webglInfo.isLowEnd ? [1, 1] : [1, 1.5];
  const antialias = !webglInfo.isMobile;

  // 从模型配置获取相机参数
  const cameraPos = modelConfig.camera?.position ?? [4, 2.5, 6];
  const cameraFov = modelConfig.camera?.fov ?? 40;

  return (
    <div className="relative w-full h-full flex flex-col pt-2 min-h-[220px]">
      <div className="absolute top-0 left-2 z-50 flex flex-col gap-1.5 pointer-events-auto">
         {(['left', 'right', 'both'] as const).map(s => (
          <button
            key={s}
            onClick={() => setState(prev => ({ ...prev, selection: s }))}
            className={cn(
              "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all border shadow-sm",
              state.selection === s
                ? "bg-slate-900 text-white border-slate-900 shadow-md scale-105"
                : "bg-white/90 text-slate-500 border-slate-200 backdrop-blur-md hover:bg-white active:scale-95"
            )}
          >
            {t(state.language, s === 'left' ? 'leftSeat' : s === 'right' ? 'rightSeat' : 'bothSeats')}
          </button>
        ))}
      </div>

      <div className="absolute inset-x-0 bottom-0 top-0 z-10 pointer-events-auto" style={{ touchAction: 'none' }}>
        <Canvas
          camera={{ position: cameraPos as [number, number, number], fov: cameraFov }}
          gl={{
            antialias,
            alpha: true,
            powerPreference: 'high-performance',
            failIfMajorPerformanceCaveat: false,
          }}
          dpr={dpr}
          performance={{ min: 0.5 }}
        >
          <React.Suspense fallback={null}>
            <SofaScene
              state={state}
              handleAngleChange={handleAngleChange}
              webglInfo={webglInfo}
              modelConfig={modelConfig}
            />
          </React.Suspense>
        </Canvas>
      </div>
    </div>
  );
}
