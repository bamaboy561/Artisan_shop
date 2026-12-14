import { useEffect, useRef, useState } from "react";

// Общая цель и исключения для отдельных фасадов. При смене цели
// начинаем с текущего кадра, в том числе при быстром повторном клике.
type Pose = { all: number; parts: Record<string, number> };
const closed: Pose = { all: 0, parts: {} };

export function useFrontMotion(duration: number) {
  const [target, setTarget] = useState(closed);
  const [pose, setPose] = useState(closed);
  const current = useRef(closed);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const start = performance.now();
    const keys = new Set([...Object.keys(from.parts), ...Object.keys(target.parts)]);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame: number;
    const tick = (now: number) => {
      const p = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      const mix = (a: number, b: number) => a + (b - a) * (1 - (1 - p) ** 3);
      const parts: Record<string, number> = {};
      for (const key of keys) {
        parts[key] = mix(from.parts[key] ?? from.all, target.parts[key] ?? target.all);
      }
      current.current = p === 1 ? target : { all: mix(from.all, target.all), parts };
      setPose(current.current);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return {
    target, pose,
    setDoorsOpen: (open: boolean) => setTarget(open ? { all: 1, parts: {} } : closed),
    toggleFront: (key: string) => setTarget((old) => ({
      ...old,
      parts: { ...old.parts, [key]: 1 - (old.parts[key] ?? old.all) },
    })),
  };
}
