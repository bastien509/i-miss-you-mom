"use client";
import { Check, Copy, Pencil, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallPanel } from "@/components/call-panel";
import { RingMe } from "@/components/ring-me";
import { Footer, Section } from "@/components/site-bits";
import { FIELDS } from "@/components/start-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, pretty, say, type FamilyMemorial, type Memorial, type Memory } from "@/lib/api";
import { keepLastPage } from "@/lib/last-page";
import { cn } from "@/lib/utils";

type Props = { m: FamilyMemorial; set: (m: FamilyMemorial) => void };

/** One action with its own busy and error state. */
function useAction() {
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

export function FamilyPage({ id }: { id: string }) {
  const [m, setM] = useState<FamilyMemorial | null>(null);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [gone, setGone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const key = location.hash.slice(1);
        // "#memories" and the like lead to a part of the page. A key is much longer.
        if (key.length > 20) {
          await api(`/m/${id}/open`, { body: { key } });
          setLink(location.href);
          // The key leaves the address bar, so it isn't shown to someone looking over your shoulder.
          history.replaceState(null, "", `/m/${id}`);
        }
        const v = await api<Memorial | FamilyMemorial>(`/m/${id}`);
        if (!("owner" in v)) throw new Error("This page is private. Open it with the family's private link.");
        setM(v);
        keepLastPage(id);
        if (key && key.length <= 20) requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView());
      } catch (e) {
        setError(say(e));
      }
    })();
  }, [id]);

  const open = m !== null && !gone;
  useEffect(() => {
    if (!open) return;
    // A memory told by phone, or by someone else in the family, is here when you come back to the page.
    const refresh = () => document.visibilityState === "visible" && void api<FamilyMemorial>(`/m/${id}`).then((v) => "owner" in v && setM(v)).catch(() => {});
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [id, open]);

  const top = (
    <header className="px-5 py-5 font-semibold md:px-12 md:py-7">
      <Link href="/" className="underline-offset-4 hover:underline">I miss you Mom</Link>
    </header>
  );
  if (gone || error || !m)
    return (
      <>
        {top}
        <main id="main" className="min-h-[70svh] px-5 pt-16 md:px-12">
          {gone ? (
            <Notice title="It's all deleted">Her voice copy, the photos and the memories are gone. Take good care of yourself.</Notice>
          ) : error ? (
            <Notice title="We can't open this page">{error}</Notice>
          ) : (
            <div className="grid max-w-3xl gap-6" role="status" aria-label="Loading her page">
              <div className="h-40 animate-pulse rounded-xl bg-secondary" />
              <div className="h-8 w-2/3 animate-pulse rounded-full bg-secondary" />
            </div>
          )}
        </main>
        <Footer />
      </>
    );

  const steps = [
    { name: "Photos", ok: m.photos.length > 0, to: "#photos" },
    { name: "Her voice", ok: m.hasVoice, to: "#voice" },
    { name: "Memories", ok: m.memories.length > 0, to: "#memories" },
    { name: "Her number", ok: Boolean(m.twilio), to: "#number" },
    { name: "Your phone", ok: m.phones.length > 0, to: "#phone" },
  ];
  const hero = m.photos[0];
  return (
    <>
      {top}
      <main id="main">
        <section className="grid items-end gap-10 px-5 pt-8 pb-16 md:px-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div>
            <h1 className="ml-[-0.04em] text-[clamp(4rem,14vw,12rem)] leading-[0.85] font-bold tracking-[-0.06em] break-words">{m.calledHer}</h1>
            <ol className="my-9 flex flex-wrap gap-2.5" aria-label="What is ready">
              {steps.map((s) => (
                <li key={s.name}>
                  <a href={s.to} className={cn("flex h-11 items-center gap-2 rounded-full px-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2", s.ok ? "bg-primary text-primary-foreground" : "bg-card hover:bg-secondary")}>
                    {s.ok && <Check className="size-4 stroke-3" aria-hidden />}
                    {s.name}
                    <span className="sr-only">{s.ok ? " is ready" : " is missing"}</span>
                  </a>
                </li>
              ))}
            </ol>
            <CallPanel m={m} />
          </div>
          {hero && (
            // eslint-disable-next-line @next/next/no-img-element -- private, served only to the family
            <img src={`/api/m/${m.id}/photos/${hero.id}`} alt={hero.alt} className="max-h-[70svh] w-full rounded-lg object-cover" />
          )}
        </section>
        {link && <KeepLink link={link} />}
        <Photos m={m} set={setM} />
        <Voice m={m} set={setM} />
        <Memories m={m} set={setM} />
        {m.featured && <Judges m={m} set={setM} />}
        <Names m={m} set={setM} />
        <HerNumber m={m} set={setM} />
        <Phones m={m} set={setM} />
        <Remove m={m} onGone={() => (keepLastPage(null), setGone(true))} />
      </main>
      <Footer />
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-5xl font-bold tracking-[-0.04em]">{title}</h1>
      <p className="mt-5 max-w-xl text-xl">{children}</p>
    </>
  );
}

function KeepLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="bg-primary px-5 py-12 text-primary-foreground md:px-12">
      <h2 className="text-3xl font-bold tracking-tight">Keep this private link</h2>
      <p className="mt-3 max-w-2xl">It is the only key to her page, and we can&apos;t send it again. Save it somewhere safe, and share it only with family.</p>
      <div className="mt-6 flex max-w-4xl flex-wrap gap-3">
        <Input readOnly value={link} aria-label="Your private link" className="min-w-0 flex-1 basis-72 text-foreground" onFocus={(e) => e.target.select()} />
        <Button size="mid" variant="light" className="h-12" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </section>
  );
}

function FilePick({ id, accept, multiple, disabled, onPick, children }: { id: string; accept: string; multiple?: boolean; disabled?: boolean; onPick: (f: File[]) => void; children: React.ReactNode }) {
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

function Photos({ m, set }: Props) {
  const a = useAction();
  const add = (files: File[]) =>
    a.run(async () => {
      const room = 10 - m.photos.length;
      for (const f of files.slice(0, room)) set(await api<FamilyMemorial>(`/m/${m.id}/photos`, { file: f }));
      if (files.length > room) return "Ten photos is the most this page can hold, so the rest were left out.";
    });
  const remove = (id: string) => a.run(async () => set(await api<FamilyMemorial>(`/m/${m.id}/photos/${id}`, { method: "DELETE" })));
  return (
    <Section id="photos" title="Her photos" intro={<p>Up to ten. Hidden details, such as where a photo was taken, are removed.</p>}>
      {m.photos.length > 0 && (
        <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {m.photos.map((p) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, served only to the family */}
              <img src={`/api/m/${m.id}/photos/${p.id}`} alt={p.alt} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <Button variant="light" size="icon-lg" className="absolute right-2 bottom-2 size-11 rounded-full" disabled={a.busy} aria-label="Remove this photo" onClick={() => void remove(p.id)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <FilePick id="photo-files" accept="image/jpeg,image/png,image/webp" multiple disabled={a.busy || m.photos.length >= 10} onPick={(f) => void add(f)}>
        {a.busy ? "Working…" : m.photos.length ? `Add more (${m.photos.length} of 10)` : "Choose photos"}
      </FilePick>
      {a.line}
    </Section>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Voice({ m, set }: Props) {
  const a = useAction();
  const [file, setFile] = useState<{ file: File; src: string } | null>(null);
  const [length, setLength] = useState(0);
  const [part, setPart] = useState({ start: 0, end: 0 });
  const [version, setVersion] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  const src = file?.src;
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const seconds = part.end - part.start;
  const make = () =>
    a.run(async () => {
      if (!file) return;
      const q = length ? `?start=${part.start}&end=${part.end}` : "";
      set(await api<FamilyMemorial>(`/m/${m.id}/voice${q}`, { file: file.file }));
      setFile(null);
      setVersion((n) => n + 1);
      return "Her voice is ready. You can listen above, when you feel up to it.";
    });
  const move = (k: "start" | "end", n: number) => {
    setPart((p) => (k === "start" ? { ...p, start: Math.min(n, p.end) } : { ...p, end: Math.max(n, p.start) }));
    if (player.current) player.current.currentTime = n;
  };
  return (
    <Section id="voice" title="Her voice" intro={<p>A voicemail, a voice message or a family video. Choose a part where only she is speaking, with little noise. One or two minutes is best.</p>}>
      {m.hasVoice && !file && (
        <div className="mb-8 rounded-xl bg-card p-5">
          <p className="mb-3 font-semibold">Her voice copy is ready.</p>
          {/* Never plays by itself: hearing her should always be your choice. */}
          <audio key={version} controls preload="none" src={`/api/m/${m.id}/voice/hello?v=${version}`} className="w-full" aria-label="Hear her say hello" />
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
        {file ? "Choose another recording" : m.hasVoice ? "Use a different recording" : "Choose a recording"}
      </FilePick>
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
          <Button size="big" className="justify-self-start" disabled={a.busy || (length > 0 && seconds < 20)} onClick={() => void make()}>
            {a.busy ? "Making the copy. This takes a minute…" : "Make her voice"}
          </Button>
        </div>
      )}
      <div className="mt-3">{a.line}</div>
    </Section>
  );
}

const IDEAS = ["Something she always said", "A dish she made, and when", "What made her laugh", "What she said when you were sad", "A song she sang", "A day you remember well"];

function Memories({ m, set }: Props) {
  const a = useAction();
  const [text, setText] = useState("");
  /** The last one removed, shown where it was until it is put back or another change is made. */
  const [removed, setRemoved] = useState<{ x: Memory; at: number } | null>(null);
  const path = `/m/${m.id}/memories`;
  const full = m.memories.length >= 60;
  const rows: { x: Memory; gone: boolean }[] = m.memories.map((x) => ({ x, gone: false }));
  if (removed) rows.splice(Math.min(removed.at, rows.length), 0, { x: removed.x, gone: true });
  return (
    <Section
      id="memories" title="Memories"
      intro={
        <>
          <p>She will speak only from what you write here. Short notes are fine.</p>
          <p className="mt-4">Add, change or remove one whenever you like. She knows it from her next answer.</p>
          <p className="mt-4">You can also call her number from your phone, press star, and tell a memory out loud.</p>
        </>
      }
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim())
            void a.run(async () => {
              set(await api<FamilyMemorial>(path, { body: { text } }));
              setText("");
              return "Saved. She knows it now.";
            });
        }}
      >
        <Label htmlFor="memory" className="text-xl font-semibold">{IDEAS[m.memories.length % IDEAS.length]}</Label>
        <Textarea id="memory" rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} className="min-h-28" />
        <Button size="mid" type="submit" className="justify-self-start" disabled={a.busy || !text.trim() || full}>{a.busy ? "Saving…" : "Add this memory"}</Button>
        {full && <p>Her page holds 60 memories. Remove one to make room for another.</p>}
      </form>
      <div className="mt-2">{a.line}</div>
      {rows.length > 0 && (
        <ul className="mt-6">
          {rows.map(({ x, gone }) =>
            gone ? (
              <RemovedMemory key={`gone-${x.id}`} x={x} path={path} onBack={(v) => (set(v), setRemoved(null))} />
            ) : (
              <OneMemory
                key={x.id} x={x} path={path} featured={m.featured} onSaved={set}
                onRemoved={(v) => {
                  setRemoved({ x, at: m.memories.findIndex((y) => y.id === x.id) });
                  set(v);
                }}
              />
            ),
          )}
        </ul>
      )}
    </Section>
  );
}

function RemovedMemory({ x, path, onBack }: { x: Memory; path: string; onBack: (m: FamilyMemorial) => void }) {
  const a = useAction();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <li className="border-t-2 border-border py-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <p role="status" className="text-xl text-muted-foreground">Removed. She doesn&apos;t know it anymore.</p>
        <Button ref={button} size="mid" variant="line" disabled={a.busy} onClick={() => void a.run(async () => onBack(await api<FamilyMemorial>(path, { body: { text: x.text, shared: x.shared, judges: x.judges } })))}>
          Put it back
        </Button>
      </div>
      {a.line}
    </li>
  );
}

function OneMemory({ x, path, featured, onSaved, onRemoved }: { x: Memory; path: string; featured: boolean; onSaved: (m: FamilyMemorial) => void; onRemoved: (m: FamilyMemorial) => void }) {
  const a = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const change = (to: Partial<Memory>, done?: string) => a.run(async () => (onSaved(await api<FamilyMemorial>(`${path}/${x.id}`, { method: "PATCH", body: to })), done));
  const close = () => {
    setDraft(null);
    // The keyboard goes back to where it was before the box opened.
    requestAnimationFrame(() => pencil.current?.focus());
  };
  if (draft !== null)
    return (
      <li className="border-t-2 border-border py-5">
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (draft.trim() && (await change({ text: draft }, "Saved. She knows it now."))) close();
          }}
          onKeyDown={(e) => e.key === "Escape" && close()}
        >
          <Label htmlFor={`memory-${x.id}`} className="text-lg font-semibold">Change this memory</Label>
          <Textarea
            id={`memory-${x.id}`} rows={3} maxLength={600} autoFocus value={draft} className="min-h-28"
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
          />
          <div className="flex flex-wrap gap-3">
            <Button size="mid" type="submit" disabled={a.busy || !draft.trim()}>{a.busy ? "Saving…" : "Save"}</Button>
            <Button size="mid" type="button" variant="line" disabled={a.busy} onClick={close}>Cancel</Button>
          </div>
          {a.line}
        </form>
      </li>
    );
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-4 border-t-2 border-border py-5">
      <div className="min-w-0">
        <p className="text-xl break-words">{x.text}</p>
        {x.from === "phone" && <p className="mt-1 text-base text-muted-foreground">Told by phone. Please check the words.</p>}
        {featured && (
          <div className="mt-3 grid gap-2 text-base">
            <label className="flex items-center gap-3">
              <Switch checked={x.judges !== false} disabled={a.busy} onCheckedChange={(on) => void change({ judges: on })} />
              Judges with the private link
            </label>
            <label className="flex items-center gap-3">
              <Switch checked={x.shared === true} disabled={a.busy} onCheckedChange={(on) => void change({ shared: on })} />
              Everyone, on the home page
            </label>
          </div>
        )}
        <div className="mt-1 empty:hidden [&_p]:min-h-0">{a.line}</div>
      </div>
      <div className="flex">
        <Button ref={pencil} variant="ghost" size="icon-lg" className="size-11 rounded-full" aria-label={`Change this memory: ${x.text.slice(0, 60)}`} disabled={a.busy} onClick={() => setDraft(x.text)}>
          <Pencil className="size-5" />
        </Button>
        <Button
          variant="ghost" size="icon-lg" className="size-11 rounded-full" aria-label={`Remove this memory: ${x.text.slice(0, 60)}`} disabled={a.busy}
          onClick={() => void a.run(async () => onRemoved(await api<FamilyMemorial>(`${path}/${x.id}`, { method: "DELETE" })))}
        >
          <Trash2 className="size-5" />
        </Button>
      </div>
    </li>
  );
}

function Judges({ m, set }: Props) {
  const a = useAction();
  const [copied, setCopied] = useState(false);
  const link = m.judgeKey ? `${location.origin}/judges/${m.id}#${m.judgeKey}` : "";
  const make = () => a.run(async () => (set(await api<FamilyMemorial>(`/m/${m.id}/judges`, { method: "POST" })), setCopied(false)));
  const close = () =>
    a.run(async () => {
      set(await api<FamilyMemorial>(`/m/${m.id}/judges`, { method: "DELETE" }));
      return "The link is closed. It no longer opens anything.";
    });
  return (
    <Section id="judges" title="For the judges" intro={<p>A private link where she speaks to a judge as she would to you, with the memories you allow. It can&apos;t change your page, and it doesn&apos;t show your phone number or the name she called you.</p>}>
      {link ? (
        <>
          <div className="flex max-w-3xl flex-wrap gap-3">
            <Input readOnly value={link} aria-label="The judges' link" className="min-w-0 flex-1 basis-72" onFocus={(e) => e.target.select()} />
            <Button size="mid" className="h-12" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="mt-4">{m.memories.filter((x) => x.judges !== false).length} of your {m.memories.length} memories are in it.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button size="mid" variant="line" nativeButton={false} render={<a href={link} target="_blank" rel="noreferrer" />}>See what judges see</Button>
            <Button size="mid" variant="line" disabled={a.busy} onClick={() => void close()}>Close this link</Button>
          </div>
        </>
      ) : (
        <Button size="big" disabled={a.busy} onClick={() => void make()}>Make the judges&apos; link</Button>
      )}
      <div className="mt-3">{a.line}</div>
    </Section>
  );
}

function Names({ m, set }: Props) {
  const a = useAction();
  const [v, setV] = useState({ calledHer: m.calledHer, calledYou: m.calledYou, herName: m.herName, goodbye: m.goodbye });
  const save = () =>
    a.run(async () => {
      set(await api<FamilyMemorial>(`/m/${m.id}`, { method: "PATCH", body: v }));
      return "Saved.";
    });
  return (
    <Section id="names" title="Names and goodbye">
      <form className="grid max-w-2xl gap-6" onSubmit={(e) => (e.preventDefault(), void save())}>
        {FIELDS.map((f) => (
          <div key={f.id} className="grid gap-2">
            <Label htmlFor={`n-${f.id}`} className="text-lg font-semibold">{f.label}</Label>
            <Input id={`n-${f.id}`} maxLength={f.max} required={f.required} placeholder={f.hint} value={v[f.id]} onChange={(e) => setV({ ...v, [f.id]: e.target.value })} />
          </div>
        ))}
        <Button size="mid" type="submit" className="justify-self-start" disabled={a.busy || FIELDS.every((f) => v[f.id] === m[f.id])}>Save</Button>
        {a.line}
      </form>
    </Section>
  );
}

interface Choice {
  number: string;
  name: string;
  inUse: boolean;
  taken: boolean;
}

function HerNumber({ m, set }: Props) {
  const a = useAction();
  const [sid, setSid] = useState("");
  const [token, setToken] = useState("");
  const [list, setList] = useState<Choice[] | null>(null);
  const [chosen, setChosen] = useState("");
  const pick = list?.find((n) => n.number === chosen);

  const find = () =>
    a.run(async () => {
      const { numbers } = await api<{ numbers: Choice[] }>(`/m/${m.id}/twilio/numbers`, { body: { sid, token } });
      setList(numbers);
      setChosen(numbers.find((n) => !n.inUse && !n.taken)?.number ?? "");
    });
  const connect = () =>
    a.run(async () => {
      set(await api<FamilyMemorial>(`/m/${m.id}/twilio`, { method: "PUT", body: { sid, token, number: chosen } }));
      setToken("");
      setList(null);
    });
  const disconnect = () =>
    a.run(async () => {
      const r = await api<FamilyMemorial & { twilioLeft: boolean }>(`/m/${m.id}/twilio`, { method: "DELETE" });
      set(r);
      if (r.twilioLeft) return "Disconnected here, but something is left in your Twilio account. Please check the number's settings in the Twilio console.";
    });

  if (m.twilio)
    return (
      <Section id="number" title="Her number" intro={<p>Calls run on your own Twilio account, at Twilio&apos;s prices.</p>}>
        <p className="text-4xl font-bold tracking-tight tabular-nums md:text-5xl">{pretty(m.twilio.number)}</p>
        <Button size="mid" variant="line" className="mt-6 h-auto min-h-11 py-2 whitespace-normal" disabled={a.busy} onClick={() => void disconnect()}>{a.busy ? "Disconnecting…" : "Disconnect, and give the number back"}</Button>
        {a.line}
      </Section>
    );
  return (
    <Section
      id="number" title="Her number"
      intro={
        <>
          <p>Use your own Twilio account, so the line belongs to you.</p>
          <p className="mt-4">
            In the <a className="font-semibold underline underline-offset-4" href="https://console.twilio.com" target="_blank" rel="noreferrer">Twilio console</a>, buy a phone number that can take calls. Then copy the two keys from the Account Info box on the home page.
          </p>
        </>
      }
    >
      <form className="grid max-w-2xl gap-6" onSubmit={(e) => (e.preventDefault(), void find())}>
        <div className="grid gap-2">
          <Label htmlFor="sid" className="text-lg font-semibold">Account SID</Label>
          <Input id="sid" required autoComplete="off" spellCheck={false} placeholder="AC…" value={sid} onChange={(e) => (setSid(e.target.value.trim()), setList(null))} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="token" className="text-lg font-semibold">Auth Token</Label>
          <Input id="token" type="password" required autoComplete="off" value={token} onChange={(e) => (setToken(e.target.value.trim()), setList(null))} />
          <p className="text-base text-muted-foreground">Stored encrypted, never shown again, and used only for this line.</p>
        </div>
        {!list && <Button size="mid" type="submit" className="justify-self-start" disabled={a.busy}>{a.busy ? "Looking…" : "Find my numbers"}</Button>}
      </form>
      {list && (
        <div className="mt-8 grid max-w-2xl gap-4">
          {list.length === 0 ? (
            <p className="font-medium">This account has no phone number for calls yet. Buy one in the Twilio console, then look again.</p>
          ) : (
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-lg font-semibold">Which number should she answer?</legend>
              {list.map((n) => (
                <label key={n.number} className={cn("flex min-h-14 items-center gap-4 rounded-xl border-2 px-4 py-2", chosen === n.number ? "border-foreground bg-card" : "border-border", n.taken && "opacity-60")}>
                  <input type="radio" name="number" className="size-5 accent-foreground" disabled={n.taken} checked={chosen === n.number} onChange={() => setChosen(n.number)} />
                  <span>
                    <strong className="text-xl font-semibold tabular-nums">{pretty(n.number)}</strong>
                    {(n.taken || n.inUse) && <span className="block text-base">{n.taken ? "Already used by another page here" : "In use for something else today"}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {pick?.inUse && <p className="font-medium text-destructive">This number already does something else. That will stop while she answers it, and come back if you disconnect.</p>}
          <div className="flex flex-wrap gap-3">
            {list.length > 0 && <Button size="big" disabled={a.busy || !chosen} onClick={() => void connect()}>{a.busy ? "Connecting…" : "Give her this number"}</Button>}
            <Button size="big" variant="line" disabled={a.busy} onClick={() => setList(null)}>Look again</Button>
          </div>
        </div>
      )}
      <div className="mt-3">{a.line}</div>
    </Section>
  );
}

function Phones({ m, set }: Props) {
  const a = useAction();
  const reload = useCallback(() => void api<FamilyMemorial>(`/m/${m.id}`).then(set).catch(() => {}), [m.id, set]);
  const remove = (p: string) => a.run(async () => set(await api<FamilyMemorial>(`/m/${m.id}`, { method: "PATCH", body: { phones: m.phones.filter((x) => x !== p) } })));
  return (
    <Section id="phone" title="Your phone" intro={<p>{m.featured ? "From these phones she knows you are her child. Judges use their link or their code. Everyone else is turned away kindly." : "Her line answers only the phones you add here. Everyone else is turned away kindly."}</p>}>
      {m.phones.length > 0 && (
        <ul className="mb-8 max-w-xl">
          {m.phones.map((p) => (
            <li key={p} className="flex items-center justify-between border-t-2 border-border py-3 text-xl font-semibold tabular-nums">
              {pretty(p)}
              <Button variant="ghost" size="icon-lg" className="size-11 rounded-full" aria-label={`Remove ${pretty(p)}`} disabled={a.busy} onClick={() => void remove(p)}>
                <Trash2 className="size-5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <RingMe m={m} onChecked={reload} />
      {a.line}
    </Section>
  );
}

function Remove({ m, onGone }: { m: FamilyMemorial; onGone: () => void }) {
  const a = useAction();
  const remove = () =>
    a.run(async () => {
      await api(`/m/${m.id}`, { method: "DELETE" });
      onGone();
    });
  return (
    <Section title="Let it go" intro={<p>You can delete everything whenever you are ready. There is no wrong time.</p>}>
      <Dialog>
        <DialogTrigger render={<Button variant="line" size="big" />}>
          <Trash2 /> Delete her page
        </DialogTrigger>
        <DialogContent className="gap-6 p-7 text-lg sm:max-w-lg" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="text-3xl leading-tight font-bold">Delete everything?</DialogTitle>
            <DialogDescription className="text-lg">
              Her voice copy, the photos and every memory will be deleted. This can&apos;t be undone. {m.twilio ? "Your Twilio number goes back to what it did before. " : ""}Your own files stay with you.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <Button size="mid" className="bg-destructive text-white hover:bg-destructive/85" disabled={a.busy} onClick={() => void remove()}>{a.busy ? "Deleting…" : "Delete everything"}</Button>
            <DialogClose render={<Button size="mid" variant="line" />}>Keep her page</DialogClose>
          </div>
          {a.line}
        </DialogContent>
      </Dialog>
    </Section>
  );
}
