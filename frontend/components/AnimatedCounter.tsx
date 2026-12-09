"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

export function AnimatedCounter({
  value,
  suffix = "",
  duration = 800,
}: {
  value: number;
  suffix?: string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);

  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      return;
    }
    const start = 0;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round((start + (value - start) * eased) * 10) / 10;
      setDisplay(Number.isInteger(value) ? Math.round(current) : current);
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduce]);

  return (
    <span>
      {display}
      {suffix}
    </span>
  );
}
