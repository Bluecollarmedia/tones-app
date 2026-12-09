import { useEffect, useRef } from 'react';
import { engine } from './audio/engine';

/** Calls `fn(audioTime)` every animation frame, so visuals stay locked to the sound. */
export function useAudioClock(fn: (t: number) => void, active = true): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      ref.current(engine.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}
