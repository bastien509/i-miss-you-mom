"use client";
import Image from "next/image";
import { useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** The restored photo, moving very slightly. People who prefer stillness get the still picture. */
export function Portrait() {
  const still = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative h-full overflow-hidden bg-[#2a1409]">
      <Image src="/mom/portrait.webp" alt="Mom, smiling, in a pink flowered blouse, with silver earrings and a gold necklace" fill priority sizes="(min-width: 1024px) 46vw, 100vw" className="object-cover object-[50%_30%]" />
      {!still && (
        <video src="/mom/portrait.mp4" autoPlay muted loop playsInline preload="auto" aria-hidden onPlaying={() => setPlaying(true)} className={cn("absolute inset-0 size-full object-cover object-[50%_30%] transition-opacity duration-1000", playing ? "opacity-100" : "opacity-0")} />
      )}
    </div>
  );
}
