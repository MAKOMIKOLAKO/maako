"use client";

import { useCallback, useRef, useState } from "react";
import { heroLinks } from "@/lib/content";
import ArmSim, { type Telemetry } from "@/components/ArmSim";

export default function Hero() {
  // false when WebGL2 is missing or the model fails to load; the sim and
  // its telemetry are then left out rather than showing a broken canvas
  const [armAvailable, setArmAvailable] = useState(true);
  const cycleRef = useRef<HTMLSpanElement>(null);
  const phaseRef = useRef<HTMLSpanElement>(null);
  const errRef = useRef<HTMLSpanElement>(null);

  const handleTelemetry = useCallback((t: Telemetry) => {
    const cycleText = `cycle ${String(t.cycles).padStart(4, "0")}`;
    if (cycleRef.current && cycleRef.current.textContent !== cycleText) {
      cycleRef.current.textContent = cycleText;
    }
    const phaseText = `task: ${phaseLabel(t.phase)}`;
    if (phaseRef.current && phaseRef.current.textContent !== phaseText) {
      phaseRef.current.textContent = phaseText;
    }
    const errText = `track err: ${t.trackingErrorMm.toFixed(1)} mm`;
    if (errRef.current && errRef.current.textContent !== errText) {
      errRef.current.textContent = errText;
    }
  }, []);

  const handleError = useCallback(() => {
    setArmAvailable(false);
  }, []);

  return (
    <section
      id="hero"
      className="min-h-[92vh] flex flex-col justify-center gap-10 py-24"
    >
      <div className="flex items-center justify-between font-mono text-xs text-muted">
        <span className="flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-status-live" />
          system: online
        </span>
        {armAvailable && <span ref={cycleRef}>cycle 0000</span>}
      </div>

      <div>
        <h1 className="text-[26px] sm:text-[32px] font-medium tracking-tight text-graphite">
          maako fangajei
        </h1>
        <p className="mt-2 text-secondary text-base sm:text-lg">
          machine learning · robot learning · embedded systems
        </p>
      </div>

      {armAvailable && (
        <>
          <ArmSim onTelemetry={handleTelemetry} onError={handleError} />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-secondary">
            <span>system: so-101 · 5-dof</span>
            <span ref={phaseRef} className="min-w-[9.5rem]">
              task: loading
            </span>
            <span ref={errRef} className="min-w-[8.5rem] tabular-nums">
              track err: 0.0 mm
            </span>
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs">
        {heroLinks.map((link) => {
          const isExternal = !link.href.startsWith("mailto:");
          return (
            <a
              key={link.label}
              href={link.href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent focus-visible:decoration-accent outline-none"
            >
              {link.label}
            </a>
          );
        })}
      </div>
    </section>
  );
}

function phaseLabel(phase: Telemetry["phase"]): string {
  return phase === "teleop" ? "teleop (cursor)" : phase;
}
