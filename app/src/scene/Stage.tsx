/** One 3D scene, kept alive across the entry page and the walkthrough so moving between them is a camera move. */
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { BlockScene } from "./scene";

let scene: BlockScene | null = null;
let failed = false;
const subs = new Set<() => void>();
const set = (s: BlockScene | null) => { scene = s; subs.forEach((f) => f()); };

/** The scene, once loaded. Null without WebGL: pages must read well without it. */
export const useScene = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => scene);
export const sceneFailed = () => failed;

export function Stage() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true, made: BlockScene | undefined;
    import("./scene").then(({ BlockScene }) => {
      if (!live) return;
      try { set((made = new BlockScene(ref.current!))); } catch (e) { failed = true; console.warn("[codepin] no WebGL", e); }
    });
    return () => { live = false; made?.dispose(); if (made) set(null); };
  }, []);
  return <canvas ref={ref} className="stage" aria-hidden="true" />;
}
