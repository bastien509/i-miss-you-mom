"use client";
import { useEffect, useState } from "react";
import { Section } from "@/components/site-bits";
import { api, type Memorial } from "@/lib/api";

let once: Promise<Memorial | null> | null = null;
/** undefined while loading, null when there is nothing to show. */
function useFeatured() {
  const [m, setM] = useState<Memorial | null | undefined>();
  useEffect(() => {
    let on = true;
    (once ??= api<Memorial | null>("/featured").catch(() => null)).then((v) => on && setM(v));
    return () => void (on = false);
  }, []);
  return m;
}
export function HomeMemories() {
  const m = useFeatured();
  if (!m?.memories.length) return null;
  return (
    <Section title="What her family kept" intro="These are real. She only ever speaks from memories like these.">
      <ul className="grid gap-8">
        {m.memories.map((x) => (
          <li key={x.id} className="border-t-2 border-border pt-6 text-2xl leading-snug font-medium md:text-3xl">{x.text}</li>
        ))}
      </ul>
    </Section>
  );
}
