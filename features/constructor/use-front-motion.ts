import { useEffect, useRef, useState } from "react";
import {
  closed,
  travel,
  holdStopped,
  type Pose,
  type MotionModel,
  type Contact,
} from "./front-stop";

export function useFrontMotion(duration: number, model: MotionModel) {
  const [target, setTarget] = useState(closed);
  const [frame, setFrame] = useState({
    pose: closed,
    reports: [] as Contact[],
    model,
  });
  const current = useRef(closed);
  const previous = useRef(model);
  useEffect(() => {
    const changed = previous.current !== model;
    previous.current = model;
    if (changed) current.current = closed;
    const from = current.current;
    if (!changed && from === target) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // With sliding doors, retract drawers before moving doors back over them.
    const retract =
      target.all === 0 &&
      !Object.keys(target.parts).length &&
      Object.keys(from.parts).some(
        (k) => k.startsWith("slide/") && from.parts[k] !== 0,
      ) &&
      Object.keys(from.parts).some(
        (k) =>
          (k.includes("/section-") || k.includes("/tray-")) &&
          from.parts[k] > 0,
      );
    const first: Pose = retract
      ? {
          all: 0,
          parts: Object.fromEntries(
            Object.entries(from.parts).filter(([k]) => k.startsWith("slide/")),
          ),
        }
      : target;
    let id: number;
    const animate = (goal: Pose) => {
      const advance = travel(current.current, goal, model);
      const start = performance.now();
      const tick = (now: number) => {
        const p =
          reduced || changed
            ? 1
            : Math.min(1, Math.max(0, (now - start) / duration));
        const result = advance(1 - (1 - p) ** 3);
        current.current =
          p === 1 && !result.reports.length ? goal : result.pose;
        setFrame({ ...result, model });
        if (p < 1) id = requestAnimationFrame(tick);
        else if (goal !== target && !result.reports.length) animate(target);
      };
      id = requestAnimationFrame(tick);
    };
    animate(first);
    return () => cancelAnimationFrame(id);
  }, [model, target, duration]);
  const held = (old: Pose) =>
    frame.model === model ? holdStopped(old, frame.pose, frame.reports) : old;
  return {
    pose: frame.model === model ? frame.pose : closed,
    contacts: frame.model === model ? frame.reports : [],
    target,
    setDoorsOpen: (open: boolean) =>
      setTarget({ all: open ? 1 : 0, parts: {} }),
    moveSlides: (shifts: number[]) =>
      setTarget((old) => ({
        ...old,
        parts: {
          ...held(old).parts,
          ...Object.fromEntries(shifts.map((v, i) => ["slide/" + i, v])),
        },
      })),
    toggleFront: (key: string) =>
      setTarget((old) => ({
        ...old,
        parts: {
          ...held(old).parts,
          [key]: (old.parts[key] ?? old.all) > 0 ? 0 : 1,
        },
      })),
  };
}
