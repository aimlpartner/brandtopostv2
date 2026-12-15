"use client";

import { useEffect, useState } from "react";

export interface SimProgressBarProps {
  durationMs: number;
  paused: boolean;
  cycleKey: string;
}

export function SimProgressBar({
  durationMs,
  paused,
  cycleKey,
}: SimProgressBarProps) {
  const [armedKey, setArmedKey] = useState<string>("");
  const armed = armedKey === cycleKey;

  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setArmedKey(cycleKey);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [cycleKey]);

  return (
    <span
      aria-hidden="true"
      className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#0D9488] via-[#F59E0B] to-[#F43F5E] pointer-events-none"
      style={{
        transformOrigin: "left",
        transform: armed ? "scaleX(1)" : "scaleX(0)",
        transition:
          armed && !paused ? `transform ${durationMs}ms linear` : "none",
      }}
    />
  );
}
