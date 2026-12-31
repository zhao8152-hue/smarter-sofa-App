import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const cols = 4,
  frames = 36,
  fps = 24,
  width = 512,
  height = 220;

// One screen-blended sprite per tick. The animation is independent of the
// sofa's WebGL render loop and is unmounted before the seat starts moving.
export default function VoiceLight({ pace }: { pace: number }) {
  const speed = useRef(pace);
  useLayoutEffect(() => {
    speed.current = pace;
  }, [pace]);
  const surface = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ctx = surface.current?.getContext('2d', { alpha: false });
    if (!ctx) return;
    const sheet = new Image();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frameId = 0,
      previous = -1;
    let last = performance.now(),
      elapsed = 0;
    function draw(now: number) {
      elapsed += Math.max(0, now - last) * speed.current;
      last = now;
      const frame = reduced.matches ? 0 : Math.floor((elapsed * fps) / 1000) % frames;
      if (frame !== previous) {
        ctx!.drawImage(
          sheet,
          (frame % cols) * width,
          Math.floor(frame / cols) * height,
          width,
          height,
          0,
          0,
          width,
          height,
        );
        previous = frame;
      }
      if (!reduced.matches) frameId = requestAnimationFrame(draw);
    }
    const play = () => {
      cancelAnimationFrame(frameId);
      if (!sheet.complete || !sheet.naturalWidth) return;
      draw(performance.now());
      setReady(true);
    };
    sheet.onload = play;
    sheet.decoding = 'async';
    sheet.src = './effects/voice.webp';
    reduced.addEventListener('change', play);
    return () => {
      sheet.onload = null;
      cancelAnimationFrame(frameId);
      reduced.removeEventListener('change', play);
    };
  }, []);
  return (
    <div className="voice-light" aria-hidden data-ready={ready}>
      <canvas ref={surface} width={width} height={height} />
    </div>
  );
}
