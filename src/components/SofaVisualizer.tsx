import Lounge from './Lounge';
import { useState } from 'react';
import { Posture } from './Posture';
import { changeSeats, seatAt, seatIds, seatLabel } from '../control';
import { t } from '../i18n';
import type { ModelConfig } from '../types';
import type { TabProps } from './UI';
type Props = Pick<TabProps, 'state' | 'setState'> & { modelConfig?: ModelConfig };
function detectWebGL(): { supported: boolean; isMobile: boolean; isLowEnd: boolean } {
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return { supported: false, isMobile, isLowEnd: true };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
    const isLowEnd =
      isMobile ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.hardwareConcurrency <= 4 ||
      /Mali-[TG4]|Adreno [345]\d{0,2}|PowerVR|Apple GPU|SwiftShader/i.test(renderer);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isMobile, isLowEnd };
  } catch {
    return { supported: false, isMobile, isLowEnd: true };
  }
}

// ---------- 2D 回退视图 ----------

function SofaFallback2D({ state }: Props) {
  return (
    <div className="fallback">
      {seatIds(state).map((side) => {
        const seat = seatAt(state, side);
        return (
          <div key={side}>
            <Posture back={seat.headAngle} leg={seat.legAngle} />
            {seatLabel(state, side)} · {seat.headAngle}° / {seat.legAngle}°
          </div>
        );
      })}
    </div>
  );
}

export default function SofaVisualizer({ state, setState, modelConfig }: Props) {
  const [info] = useState(detectWebGL);
  if (!info.supported)
    return (
      <>
        <small className="fallback-info">{t(state.language, 'basicView')}</small>
        <SofaFallback2D state={state} setState={setState} />
      </>
    );
  return (
    <Lounge
      still={(photo, zones) =>
        setState((s) =>
          s.activeModelId === modelConfig.id ? { ...s, model: { ...s.model, photo, zones } } : s,
        )
      }
      compact={info.isLowEnd}
      state={state}
      modelConfig={modelConfig}
      onMove={(side, type, angle) =>
        setState((s) =>
          s.selection === 'both' || s.selection === side
            ? changeSeats(s, modelConfig, { [type === 'head' ? 'headAngle' : 'legAngle']: angle })
            : s,
        )
      }
    />
  );
}
