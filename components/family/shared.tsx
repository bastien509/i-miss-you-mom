"use client";
import { ArrowLeft, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { say, type FamilyMemorial } from "@/lib/api";

export type Props = { m: FamilyMemorial; set: (m: FamilyMemorial) => void };

/** One action with its own busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setError("");
    setDone("");
    let ok = true;
    try {
      setDone((await fn()) ?? "");
    } catch (e) {
      ok = false;
      setError(say(e));
    }
    setBusy(false);
    return ok;
  };
  const line = (
    <p aria-live="polite" className="min-h-7 font-medium">
      {error ? <span className="text-destructive">{error}</span> : done}
    </p>
  );
  return { busy, run, line };
}

/** One part of her page, on a screen of its own. */
export function Panel({ title, intro, children }: { id: string; title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section className="px-5 pb-24 md:px-12">
      <a href="#" className="-ml-2 mb-6 inline-flex h-11 items-center gap-2 rounded-full px-2 text-lg font-semibold underline-offset-4 hover:underline focus-visible:outline-2">
        <ArrowLeft className="size-5" aria-hidden /> Back to her card
      </a>
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <h1 ref={top} tabIndex={-1} className="text-5xl leading-none font-bold tracking-[-0.04em] outline-none xl:text-6xl">{title}</h1>
          {intro && <div className="mt-5 max-w-md text-muted-foreground">{intro}</div>}
        </div>
        <div>{children}</div>
      </div>
    </section>
  );
}

export function FilePick({ id, accept, multiple, disabled, onPick, children }: { id: string; accept: string; multiple?: boolean; disabled?: boolean; onPick: (f: File[]) => void; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <input
        id={id} type="file" accept={accept} multiple={multiple} disabled={disabled} className="peer sr-only"
        onChange={(e) => {
          onPick([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <label htmlFor={id} className="inline-flex h-14 cursor-pointer items-center gap-3 rounded-full border-2 border-foreground px-7 text-lg font-semibold transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 hover:bg-foreground hover:text-background">
        <Upload className="size-5" aria-hidden />
        {children}
      </label>
    </div>
  );
}
