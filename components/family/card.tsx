"use client";
import { Check, Copy, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CallPanel } from "@/components/call-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pretty, type FamilyMemorial } from "@/lib/api";
import type { Call } from "@/lib/use-call";
import { cn } from "@/lib/utils";

const some = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Her page, as a contact: her face, her name, a way to call, and everything about her one tap away. */
export function HerCard({ m, call, link, from }: { m: FamilyMemorial; call: Call; link: string; from: string }) {
  // Coming back from a screen, the keyboard is on the tile that led there.
  useEffect(() => {
    if (from) document.getElementById(`to-${from}`)?.focus();
  }, [from]);

  const face = m.photos[0];
  const last = m.memories.at(-1);
  const missing = [
    { to: "voice", name: "her voice", ok: m.hasVoice },
    { to: "memories", name: "a few memories", ok: m.memories.length > 0 },
    { to: "number", name: "her number", ok: Boolean(m.twilio) },
    { to: "phones", name: "your phone", ok: m.phones.length > 0 },
  ].filter((x) => !x.ok);
  return (
    <>
      <section className="grid gap-x-10 gap-y-7 px-5 pb-10 md:px-12 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center lg:gap-x-14">
        {face ? (
          // eslint-disable-next-line @next/next/no-img-element -- private, served only to the family
          <img src={`/api/m/${m.id}/photos/${face.id}`} alt={face.alt} className="size-36 rounded-full object-cover object-[50%_20%] md:size-56 lg:size-64" />
        ) : (
          <span aria-hidden className="grid size-36 place-items-center rounded-full bg-rasp text-6xl font-bold text-primary-foreground md:size-56 md:text-8xl lg:size-64">{m.calledHer.slice(0, 1)}</span>
        )}
        <div className="min-w-0">
          <h1 className="ml-[-0.03em] text-[clamp(3.5rem,11vw,9rem)] leading-[0.88] font-bold tracking-[-0.055em] break-words">{m.calledHer}</h1>
          {m.herName && <p className="mt-3 text-2xl text-muted-foreground">{m.herName}</p>}
          {missing.length === 0 || m.ready ? (
            <div className="mt-6"><CallPanel m={m} call={call} compact /></div>
          ) : (
            <p className="mt-5 max-w-2xl text-lg">
              Before she can answer, her page needs{" "}
              {missing.map((x, i) => (
                <span key={x.to}>
                  {i > 0 && (i === missing.length - 1 ? " and " : ", ")}
                  <a href={`#${x.to}`} className="font-semibold underline underline-offset-4">{x.name}</a>
                </span>
              ))}
              . Take your time.
            </p>
          )}
        </div>
      </section>
      {link && <KeepLink link={link} />}
      <nav aria-label="Everything about her" className={cn("px-5 pb-20 md:px-12", link ? "pt-10" : "pt-2")}>
        <ul className="grid auto-rows-[minmax(9.5rem,auto)] grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Tile to="memories" title="What she remembers" big>
            <span className="text-7xl leading-none font-bold tracking-[-0.05em] tabular-nums md:text-8xl">{m.memories.length}</span>
            {last && <span className="mt-4 line-clamp-2 max-w-md text-lg text-background">{last.text}</span>}
            <span className="mt-6 inline-flex h-11 items-center gap-2 self-start rounded-full bg-background px-5 text-base font-semibold text-foreground transition-colors group-hover:bg-card">
              <Plus className="size-5" aria-hidden /> Add a memory
            </span>
          </Tile>
          <Tile to="voice" title="Her voice" strong={m.spareVoice === "new"}>{m.spareVoice === "new" ? "A new copy is waiting" : m.hasVoice ? "Listen or update" : "Not added yet"}</Tile>
          <Tile to="photos" title="Photos">{m.photos.length ? `${m.photos.length} of 10` : "Not added yet"}</Tile>
          <Tile to="names" title="Names and goodbye">{[m.calledHer, m.calledYou].filter(Boolean).join(" and ")}</Tile>
          <Tile to="phones" title="Who can call her">{m.phones.length ? some(m.phones.length, "phone", "phones") : "Nobody yet"}</Tile>
          <Tile to="number" title="Her number" wide={m.featured ? "half" : "row"}>{m.twilio ? pretty(m.twilio.number) : "Not connected yet"}</Tile>
          {m.featured && <Tile to="judges" title="For the judges" wide="half">{m.judgeKey ? `Link open, ${some(m.memories.filter((x) => x.judges !== false).length, "memory", "memories")}` : "Closed"}</Tile>}
        </ul>
        <p className="mt-10">
          <a id="to-remove" href="#remove" className="font-semibold underline underline-offset-4">Delete her page</a>
        </p>
      </nav>
    </>
  );
}

function Tile({ to, title, big, wide, strong, children }: { to: string; title: string; big?: boolean; wide?: "half" | "row"; strong?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn(big && "col-span-2 row-span-2", wide && "col-span-2", wide === "row" && "md:col-span-4")}>
      <a
        id={`to-${to}`} href={`#${to}`}
        className={cn(
          "group flex h-full flex-col justify-between gap-6 rounded-2xl p-5 transition-colors focus-visible:outline-3 focus-visible:outline-offset-3 md:p-6",
          big ? "bg-primary text-primary-foreground hover:bg-[color-mix(in_oklch,var(--primary),white_7%)]" : "bg-card hover:bg-popover",
          strong && "outline-2 outline-foreground",
        )}
      >
        <span className="text-xl leading-tight font-semibold md:text-2xl">{title}</span>
        {big ? <span className="flex flex-col">{children}</span> : <span className="text-base break-words text-muted-foreground tabular-nums md:text-lg">{children}</span>}
      </a>
    </li>
  );
}

function KeepLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="bg-primary px-5 py-10 text-primary-foreground md:px-12">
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
