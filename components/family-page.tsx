"use client";
import { PhoneOff } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HerCard } from "@/components/family/card";
import { Judges } from "@/components/family/judges";
import { Memories } from "@/components/family/memories";
import { Names } from "@/components/family/names";
import { HerNumber } from "@/components/family/number";
import { Phones } from "@/components/family/phones";
import { Photos } from "@/components/family/photos";
import { Remove } from "@/components/family/remove";
import type { Props } from "@/components/family/shared";
import { Voice } from "@/components/family/voice";
import { Footer } from "@/components/site-bits";
import { Button } from "@/components/ui/button";
import { api, say, type FamilyMemorial, type Memorial } from "@/lib/api";
import { keepLastPage } from "@/lib/last-page";
import { useCall } from "@/lib/use-call";

const SCREENS: Record<string, (p: Props) => React.ReactNode> = { memories: Memories, voice: Voice, photos: Photos, names: Names, phones: Phones, number: HerNumber, judges: Judges };

/** Each screen has its own address, so the phone's back button works and a screen can be kept as a bookmark. */
const onHash = (change: () => void) => {
  addEventListener("hashchange", change);
  return () => removeEventListener("hashchange", change);
};
function useScreen() {
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1), () => "");
  const screen = hash === "remove" || hash in SCREENS ? hash : "";
  const [seen, setSeen] = useState({ now: screen, before: "" });
  if (seen.now !== screen) setSeen({ now: screen, before: seen.now });
  return { screen, from: seen.before };
}

export function FamilyPage({ id }: { id: string }) {
  const [m, setM] = useState<FamilyMemorial | null>(null);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [gone, setGone] = useState(false);
  const started = useRef(false);
  const { screen, from } = useScreen();
  // Lives here, so a call in the browser goes on while the family changes a memory.
  const call = useCall(id);

  useEffect(() => {
    const load = async () => {
      try {
        const key = location.hash.slice(1);
        // "#memories" and the like lead to a screen. A key is much longer.
        if (key.length > 20) {
          await api(`/m/${id}/open`, { body: { key } });
          setLink(location.href);
          // The key leaves the address bar, so it isn't shown to someone looking over your shoulder.
          history.replaceState(null, "", `/m/${id}`);
        }
        const v = await api<Memorial | FamilyMemorial>(`/m/${id}`);
        if (!("owner" in v)) throw new Error("This page is private. Open it with the family's private link.");
        setError("");
        setM(v);
        keepLastPage(id);
      } catch (e) {
        setError(say(e));
      }
    };
    if (!started.current) {
      started.current = true;
      void load();
    }
    // The private link pasted into a tab that already shows this page changes only what follows the #, so nothing reloads.
    const pasted = () => location.hash.length > 21 && void load();
    addEventListener("hashchange", pasted);
    return () => removeEventListener("hashchange", pasted);
  }, [id]);

  const open = m !== null && !gone;
  useEffect(() => {
    if (!open) return;
    // A memory told by phone, or by someone else in the family, is here when you come back to the page.
    const refresh = () => document.visibilityState === "visible" && void api<FamilyMemorial>(`/m/${id}`).then((v) => "owner" in v && setM(v)).catch(() => {});
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [id, open]);

  const Screen = SCREENS[screen];
  const talking = call.status === "connecting" || call.status === "live";
  return (
    <MotionConfig reducedMotion="user">
      <header className="px-5 py-5 font-semibold md:px-12 md:py-7">
        <Link href="/" className="underline-offset-4 hover:underline">I miss you Mom</Link>
      </header>
      <main id="main" className="min-h-[70svh]">
        {gone ? (
          <Notice title="It's all deleted">Her voice copy, the photos and the memories are gone. Take good care of yourself.</Notice>
        ) : error ? (
          <Notice title="We can't open this page">{error}</Notice>
        ) : !m ? (
          <div className="grid gap-8 px-5 md:px-12" role="status" aria-label="Loading her page">
            <div className="flex items-center gap-8">
              <div className="size-36 animate-pulse rounded-full bg-secondary md:size-56" />
              <div className="h-20 w-1/2 animate-pulse rounded-2xl bg-secondary" />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-38 animate-pulse rounded-2xl bg-secondary" />)}
            </div>
          </div>
        ) : (
          <motion.div key={screen} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
            {Screen ? (
              <Screen m={m} set={setM} />
            ) : screen === "remove" ? (
              <Remove
                m={m}
                onGone={() => {
                  keepLastPage(null);
                  setGone(true);
                }}
              />
            ) : (
              <HerCard m={m} call={call} link={link} from={from} />
            )}
          </motion.div>
        )}
      </main>
      {screen && talking && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-call px-5 py-3 text-white md:px-12">
          <p role="status" className="font-semibold">{call.status === "connecting" ? "Calling…" : `You're on the line with ${m?.calledHer}`}</p>
          <Button size="mid" variant="light" onClick={call.hangUp}>
            <PhoneOff /> Hang up
          </Button>
        </div>
      )}
      <Footer />
    </MotionConfig>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-5 pt-16 md:px-12">
      <h1 className="text-5xl font-bold tracking-[-0.04em]">{title}</h1>
      <p className="mt-5 max-w-xl text-xl">{children}</p>
    </div>
  );
}
