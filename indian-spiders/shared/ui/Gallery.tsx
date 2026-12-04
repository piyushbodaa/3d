"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BASE_PATH, dayHref, days, daySlug, promptDayFor } from "../days";
import { GithubIcon, REPO } from "./github";
import { SETTLE, TextMotion, inTurn, rise, riseBig } from "./motion";

const pad = (day: number) => String(day).padStart(2, "0");

export function Gallery() {
  const [promptDay, setPromptDay] = useState<number | undefined>();
  useEffect(() => setPromptDay(promptDayFor(new Date())), []);

  return (
    <TextMotion>
      <main className="cv-gallery">
        <motion.header className="cv-gallery-head" variants={inTurn(0.09, 0.05)} initial={false} animate="show">
          <motion.div className="cv-gallery-top" variants={rise}>
            <span className="cv-kicker">
              <a href="https://www.piyushbodaa.com/3d" style={{ color: "inherit", textDecoration: "none" }}>
                PIYUSHBODAA.COM / 3D
              </a>{" "}
              · INDIAN ARACHNOLOGY · WEBGPU
            </span>
            <a className="cv-mark cv-github" href={REPO} target="_blank" rel="noreferrer">
              Source
              <GithubIcon size={14} />
            </a>
          </motion.div>
          <motion.h1 variants={riseBig}>Arachnida Indica</motion.h1>
          <motion.p variants={rise}>
            Six iconic spiders of the Indian subcontinent. Each card pairs a field-guide poster with a stylized
            procedural 3D simulation built from geometric segments, live silk physics, and synthesised forest audio—pluck
            golden monsoon silk, coax a sapphire tarantula from her Andhra teak hollow, or guide a Wayanad jewel
            jumper&apos;s dragline leap.
          </motion.p>
        </motion.header>

        <motion.ol className="cv-grid" variants={inTurn(0.055, 0.22)} initial={false} animate="show">
          {days.map((day) => {
            const open = day.live;
            const featured = day.day === promptDay;
            const classes = `cv-card ${open ? "cv-card-open" : ""} ${featured ? "cv-card-today" : ""}`;
            const body = (
              <>
                {day.live ? (
                  <span className="cv-card-image">
                    <Image
                      src={`${BASE_PATH}/posters/${daySlug(day)}.jpg`}
                      alt={day.posterAlt}
                      fill
                      sizes="(max-width: 780px) 100vw, 420px"
                      priority={day.day <= 2}
                    />
                  </span>
                ) : null}
                <div className="cv-card-top">
                  <span className="cv-card-number">
                    <i style={{ background: day.accent }} aria-hidden="true" />
                    Specimen {pad(day.day)} · {day.family}
                  </span>
                  <span className="cv-card-badge" style={{ color: day.accent }}>
                    {featured ? "Featured · " : ""}
                    {day.status}
                  </span>
                </div>
                <div className="cv-card-bottom">
                  <span className="cv-card-binomial">
                    <em>{day.species}</em> · {day.commonName}
                  </span>
                  <span className="cv-card-word">{day.word}</span>
                  <span className="cv-card-region">{day.region}</span>
                  <p className="cv-card-blurb">{day.blurb}</p>
                  <span className="cv-card-cta">Open procedural 3D model →</span>
                </div>
              </>
            );
            return (
              <motion.li
                key={day.day}
                variants={rise}
                whileHover={open ? { y: -5 } : undefined}
                transition={SETTLE}
                style={{ "--cv-accent": day.accent } as React.CSSProperties}
              >
                {open ? (
                  <Link className={classes} href={dayHref(day)} prefetch={false}>
                    {body}
                  </Link>
                ) : (
                  <div className={classes}>{body}</div>
                )}
              </motion.li>
            );
          })}
        </motion.ol>
      </main>
    </TextMotion>
  );
}
