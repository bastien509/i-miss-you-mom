"use client";
import { LifeBuoy, Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { pretty, type Memorial } from "@/lib/api";
import { useCall } from "@/lib/use-call";
import { cn } from "@/lib/utils";

const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.25 } };

/** The two ways to reach her: a real phone, or this page. */
export function CallPanel({ m }: { m: Memorial | null | undefined }) {
  const call = useCall(m?.id ?? "", m?.as);
  const busy = call.status === "connecting" || call.status === "live";
  const who = call.live?.status === "live" ? call.live.speaking : null;

  return (
    <div className="min-h-44" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {busy ? (
          <motion.div key="busy" {...fade} className="max-w-xl">
            <p className="flex items-center gap-3 text-2xl font-semibold">
              <span className={cn("size-3 shrink-0 rounded-full bg-call transition-transform duration-300", who === "her" && "scale-150", call.status === "connecting" && "animate-pulse")} />
              {call.status === "connecting" ? "Calling…" : who === "her" ? `${m?.calledHer} is speaking` : who === "you" ? "She's listening" : who ? "The line is open. Take your time." : "One moment…"}
            </p>
            <p className="mt-3 min-h-14 text-xl text-muted-foreground">{call.live?.caption}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button variant="destructive" size="big" className="bg-destructive text-white hover:bg-destructive/85" onClick={call.hangUp}>
                <PhoneOff /> Hang up
              </Button>
              <Button variant="line" size="big" onClick={call.mute} aria-pressed={call.muted}>
                {call.muted ? <MicOff /> : <Mic />} {call.muted ? "Unmute" : "Mute"}
              </Button>
              <Button variant="line" size="big" onClick={() => call.press("0")}>
                <LifeBuoy /> I need help
              </Button>
            </div>
            <div className="mt-4 flex gap-2" role="group" aria-label="Phone keys">
              {["1", "2", "*", "#"].map((k) => (
                <button key={k} onClick={() => call.press(k)} className="size-11 rounded-full bg-card text-lg font-semibold transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Press ${k === "*" ? "star" : k === "#" ? "pound" : k}`}>
                  {k}
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="idle" {...fade}>
            {m === undefined ? (
              <div className="h-14 w-72 animate-pulse rounded-full bg-secondary" />
            ) : m?.ready && m.number ? (
              <>
                {m.as ? (
                  // A judge's phone is only known after a check, so the browser comes first here.
                  <div className="flex flex-wrap gap-3">
                    <Button variant="call" size="big" onClick={call.start}>
                      <Mic /> {call.status === "ended" ? "Talk again" : "Talk with her now"}
                    </Button>
                    <Button variant="line" size="big" nativeButton={false} render={<a href="#phone" />}>
                      <Phone /> Use my phone
                    </Button>
                  </div>
                ) : (
                <div className="flex flex-wrap gap-3">
                  <Button variant="call" size="big" nativeButton={false} render={<a href={`tel:${m.number}`} />}>
                    <Phone /> Call {pretty(m.number)}
                  </Button>
                  {m.browser && (
                    <Button variant="line" size="big" onClick={call.start}>
                      {call.status === "ended" ? "Talk again" : "Talk in the browser"}
                    </Button>
                  )}
                </div>
                )}
                {call.status === "ended" && !call.error && <p className="mt-4 text-xl font-medium">The call has ended. Be gentle with yourself today.</p>}
              </>
            ) : (
              <>
                <Button variant="call" size="big" disabled>
                  <Phone /> Her line opens soon
                </Button>
                <p className="mt-3 text-muted-foreground">{m && !m.featured ? "It opens as soon as her page has her voice and her number." : "Her voice and her number are still being prepared."}</p>
              </>
            )}
            {call.error && (
              <p role="alert" className="mt-4 max-w-lg font-medium text-destructive">
                {call.error}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
