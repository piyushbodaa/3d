"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CodevemberDay } from "../days";
import { TextMotion, inTurn, rise, riseBig } from "./motion";

export const LOAD_ORDER = ["swap", "engine", "scene", "shaders", "done"] as const;
export type LoadStep = (typeof LOAD_ORDER)[number];

const STEPS: Record<LoadStep, { to: number; seconds: number; label: string }> = {
  swap: { to: 0, seconds: 0, label: "Preparing habitat" },
  engine: { to: 0.3, seconds: 6, label: "Starting WebGPU renderer" },
  scene: { to: 0.55, seconds: 5, label: "Weaving silk & habitat" },
  shaders: { to: 0.94, seconds: 14, label: "Compiling TSL shaders" },
  done: { to: 1, seconds: 0.3, label: "Ready" }
};

export function Loader({ day, step }: { day: CodevemberDay; step: LoadStep }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const { to, seconds, label } = STEPS[step];

  return (
    <TextMotion>
      <div
        className={`cv-loader ${step === "done" ? "cv-loader-done" : ""}`}
        aria-hidden={step === "done"}
        style={{ "--cv-accent": day.accent } as React.CSSProperties}
      >
        <header className="cv-bar">
          <Link className="cv-mark" href="/" prefetch={false}>
            Arachnida Indica
          </Link>
        </header>
        <motion.div variants={inTurn(0.08)} initial="hidden" animate="show" style={{ textAlign: "center" }}>
          <motion.p className="cv-title-day" variants={rise}>
            Specimen {String(day.day).padStart(2, "0")} · <em>{day.species}</em>
          </motion.p>
          <motion.p className="cv-loader-word" variants={riseBig}>
            {day.word}
          </motion.p>
          <motion.p className="cv-loader-sub" variants={rise}>
            {day.commonName} · {day.region}
          </motion.p>
        </motion.div>
        <div className="cv-loader-track" role="progressbar" aria-label={label}>
          <span style={{ transform: `scaleX(${armed ? to : 0})`, transitionDuration: `${seconds}s`, background: day.accent }} />
        </div>
        <p className="cv-loader-label">
          <i className="cv-spinner" aria-hidden="true" />
          <span key={label}>{label}</span>
        </p>
      </div>
    </TextMotion>
  );
}
