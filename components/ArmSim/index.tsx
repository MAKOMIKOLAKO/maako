"use client";

import dynamic from "next/dynamic";
import { memo, useEffect, useState } from "react";
import type { Telemetry } from "./controller";
import { prefetchArmBinary } from "./prefetch";

export type { Telemetry } from "./controller";

// three.js + the scene load only when the arm is actually shown
const ArmScene = dynamic(() => import("./ArmScene"), { ssr: false });

const ArmSim = memo(function ArmSim({
  onTelemetry,
  onError,
}: {
  onTelemetry: (t: Telemetry) => void;
  onError: () => void;
}) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    // Overlap the model binary download with the async three.js chunk download
    prefetchArmBinary().catch(() => {});

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return (
    <div
      className="relative h-60 w-full sm:h-72 touch-pan-y"
      role="img"
      aria-label="Simulated SO-101 robot arm picking up and placing a cube"
    >
      <ArmScene reducedMotion={reducedMotion} onTelemetry={onTelemetry} onError={onError} />
    </div>
  );
});

export default ArmSim;
