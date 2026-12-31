// Sample once per microphone tap. No recognition result is ever generated
// for a silent or unintelligible attempt.
export type VoiceStep = {
  phase:
    | 'waiting'
    | 'prompt'
    | 'listening'
    | 'recognizing'
    | 'processing'
    | 'heard'
    | 'silence'
    | 'unclear'
    | 'done';
  ms: number;
};

export function planVoice(random = Math.random): VoiceStep[] {
  const scenario = random();
  const between = (low: number, high: number) => Math.round(low + random() * (high - low));
  const silent = scenario >= 0.88 && scenario < 0.94;
  const unclear = scenario >= 0.94;
  const lateStart = scenario >= 0.68 && scenario < 0.8;
  const slow = scenario >= 0.8 && scenario < 0.88;
  const steps: VoiceStep[] = [];

  if (lateStart || silent) {
    const pause = silent ? between(6500, 8500) : between(3000, 5300);
    steps.push({ phase: 'waiting', ms: 2200 }, { phase: 'prompt', ms: pause - 2200 });
  } else {
    steps.push({ phase: 'waiting', ms: between(300, 1200) });
  }
  if (silent) return [...steps, { phase: 'silence', ms: 3000 }];

  steps.push({ phase: 'listening', ms: between(800, 1650) });
  if (slow || unclear) {
    const delay = unclear ? between(5500, 7500) : between(2700, 4900);
    steps.push({ phase: 'recognizing', ms: 2000 }, { phase: 'processing', ms: delay - 2000 });
  } else {
    steps.push({ phase: 'recognizing', ms: between(450, 1450) });
  }
  if (unclear) return [...steps, { phase: 'unclear', ms: 3000 }];
  return [...steps, { phase: 'heard', ms: between(1000, 1450) }, { phase: 'done', ms: 2000 }];
}
