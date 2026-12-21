"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { api, type FamilyMemorial } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Confirm } from "./confirm";
import { FilePick, Panel, useAction, type Props } from "./shared";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function Voice({ m, set }: Props) {
  const a = useAction();
  const [file, setFile] = useState<{ file: File; src: string } | null>(null);
  const [length, setLength] = useState(0);
  const [part, setPart] = useState({ start: 0, end: 0 });
  const [version, setVersion] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  const src = file?.src;
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const seconds = part.end - part.start;
  const path = `/m/${m.id}/voice`;
  const change = (send: () => Promise<FamilyMemorial>, done: string) =>
    a.run(async () => {
      set(await send());
      setVersion((n) => n + 1);
      return done;
    });
  const make = () =>
    a.run(async () => {
      if (!file) return;
      const q = length ? `?start=${part.start}&end=${part.end}` : "";
      set(await api<FamilyMemorial>(`${path}${q}`, { file: file.file }));
      setFile(null);
      setVersion((n) => n + 1);
      return m.hasVoice ? "The new copy is ready. Listen to both, when you feel up to it." : "Her voice is ready. You can listen, when you feel up to it.";
    });
  const move = (k: "start" | "end", n: number) => {
    setPart((p) => (k === "start" ? { ...p, start: Math.min(n, p.end) } : { ...p, end: Math.max(n, p.start) }));
    if (player.current) player.current.currentTime = n;
  };
  const isNew = m.spareVoice === "new";
  return (
    <Panel
      id="voice" title="Her voice"
      intro={
        <>
          <p>A voicemail, a voice message or a family video. Choose a part where only she is speaking, with little noise. One or two minutes is best.</p>
          {m.hasVoice && <p className="mt-4">Found a better recording? Try it. She keeps the voice she has until you have heard the new one and chosen it.</p>}
        </>
      }
    >
      {m.hasVoice && !file && (
        <div className="mb-8 grid gap-4">
          <Copy title="How she sounds on the phone now">
            {/* Never plays by itself: hearing her should always be your choice. */}
            <audio key={`now-${version}`} controls preload="none" src={`/api${path}/hello?v=${version}`} className="w-full" aria-label="Hear her voice now" />
          </Copy>
          {m.spareVoice && (
            <Copy title={isNew ? "The new copy" : "The voice from before"} strong={isNew}>
              <audio key={`spare-${version}`} controls preload="none" src={`/api${path}/hello?copy=spare&v=${version}`} className="w-full" aria-label={isNew ? "Hear the new copy" : "Hear the voice from before"} />
              <div className="mt-4 flex flex-wrap gap-3">
                <Button size="mid" disabled={a.busy} onClick={() => void change(() => api<FamilyMemorial>(`${path}/swap`, { method: "POST" }), "Done. She speaks with this voice from the next call. The other one is kept here.")}>
                  {isNew ? "Use this voice" : "Go back to this voice"}
                </Button>
                <Confirm
                  ask="Delete this copy" title="Delete this copy of her voice?" yes="Delete this copy" no="Keep it"
                  onYes={() => change(() => api<FamilyMemorial>(`${path}/spare`, { method: "DELETE" }), "That copy is deleted. The voice she uses is still here.")}
                >
                  The voice she uses on the phone stays as it is. This copy can&apos;t be brought back without the recording.
                </Confirm>
              </div>
            </Copy>
          )}
        </div>
      )}
      <FilePick
        id="voice-file" accept="audio/*,video/*" disabled={a.busy}
        onPick={([f]) => {
          if (!f) return;
          setLength(0);
          setFile({ file: f, src: URL.createObjectURL(f) });
        }}
      >
        {file ? "Choose another recording" : m.hasVoice ? "Try a new recording" : "Choose a recording"}
      </FilePick>
      {m.spareVoice && !file && <p className="max-w-xl text-muted-foreground">There is room for two copies. A new one takes the place of the copy she isn&apos;t using.</p>}
      {file && (
        <div className="mt-6 grid max-w-2xl gap-5">
          <p className="font-medium break-all">{file.file.name}</p>
          <video
            ref={player} src={file.src} controls className={cn("w-full rounded-lg", file.file.type.startsWith("audio") ? "h-14" : "max-h-72")}
            onLoadedMetadata={(e) => {
              const d = Number.isFinite(e.currentTarget.duration) ? Math.floor(e.currentTarget.duration) : 0;
              setLength(d);
              setPart({ start: 0, end: Math.min(d, 120) });
            }}
          />
          {length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(["start", "end"] as const).map((k) => (
                <Label key={k} className="grid gap-2 text-lg">
                  <span>
                    {k === "start" ? "Start at" : "Stop at"} <strong className="tabular-nums">{clock(part[k])}</strong>
                  </span>
                  <input type="range" min={0} max={length} value={part[k]} className="h-11 w-full accent-foreground" onChange={(e) => move(k, Number(e.target.value))} />
                </Label>
              ))}
              <p className={cn("sm:col-span-2", seconds < 20 && "font-medium text-destructive")}>
                {seconds < 20 ? "Choose at least 20 seconds." : `${clock(Math.min(seconds, 180))} of her voice${seconds > 180 ? ". Three minutes is the most we use" : ""}.`}
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button size="big" disabled={a.busy || (length > 0 && seconds < 20)} onClick={() => void make()}>
              {a.busy ? "Making the copy. This takes a minute…" : m.hasVoice ? "Make a new copy" : "Make her voice"}
            </Button>
            <Button size="big" variant="line" disabled={a.busy} onClick={() => setFile(null)}>Cancel</Button>
          </div>
        </div>
      )}
      <div className="mt-3">{a.line}</div>
    </Panel>
  );
}

function Copy({ title, strong, children }: { title: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-xl bg-card p-5", strong && "outline-2 outline-foreground")}>
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </div>
  );
}
