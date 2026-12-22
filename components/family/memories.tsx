"use client";
import { Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, type FamilyMemorial, type Memory } from "@/lib/api";
import { FromCalls } from "./from-calls";
import { Panel, useAction, type Props } from "./shared";

/** Questions that bring small, real things back. Those are what she speaks from best. */
const IDEAS = [
  "Something she always said", "A dish she made, and when", "What made her laugh", "What she said when you were sad", "A song she sang", "A day you remember well",
  "What her hands were always doing", "What she was afraid of", "Something she taught you", "What she was proud of", "How she woke you up", "What she couldn't stand",
  "Her favourite place in the house", "A trip you took together", "What she did on Sundays", "A gift she gave you", "Who she loved to talk about", "Something she never told anyone else",
];

export function Memories({ m, set }: Props) {
  const a = useAction();
  const [text, setText] = useState("");
  const [skip, setSkip] = useState(0);
  const [find, setFind] = useState("");
  /** The last one removed, shown where it was until it is put back or another change is made. */
  const [removed, setRemoved] = useState<{ x: Memory; at: number } | null>(null);
  const path = `/m/${m.id}/memories`;
  const count = m.memories.length;
  const full = count >= m.mostMemories;
  // The newest first, so what you just wrote is right under the box.
  const list = [...m.memories].reverse();
  const rows: { x: Memory; gone: boolean }[] = list.map((x) => ({ x, gone: false }));
  if (removed) rows.splice(Math.min(removed.at, rows.length), 0, { x: removed.x, gone: true });
  const words = find.trim().toLowerCase();
  const shown = words ? rows.filter(({ x, gone }) => gone || x.text.toLowerCase().includes(words)) : rows;
  return (
    <Panel
      id="memories" title="What she remembers"
      intro={
        <>
          <p>She speaks only from what you write here, and knows it from her next answer. Small, real things are the best ones.</p>
          <p className="mt-4">On the phone with her, press star to tell a memory out loud.</p>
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
              setFind("");
              return "Saved. She knows it now.";
            });
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <Label htmlFor="memory" className="text-2xl font-semibold">{IDEAS[(count + skip) % IDEAS.length]}</Label>
          <Button type="button" variant="ghost" size="mid" className="px-3" onClick={() => setSkip(skip + 1)}>
            <RefreshCw /> Ask me something else
          </Button>
        </div>
        <Textarea id="memory" rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} className="min-h-28" />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button size="mid" type="submit" disabled={a.busy || !text.trim() || full}>{a.busy ? "Saving…" : "Add this memory"}</Button>
          <p className="text-muted-foreground tabular-nums">{count} of {m.mostMemories}</p>
        </div>
        {full && <p>Her page is full. Remove a memory to make room for another.</p>}
      </form>
      <div className="mt-2">{a.line}</div>
      {count > 8 && (
        <div className="mt-6 grid max-w-md gap-2">
          <Label htmlFor="find-memory" className="text-lg font-semibold">Find a memory</Label>
          <Input id="find-memory" type="search" value={find} placeholder="soup, summer, a name" onChange={(e) => setFind(e.target.value)} />
        </div>
      )}
      {shown.length > 0 && (
        <ul className="mt-6">
          {shown.map(({ x, gone }) =>
            gone ? (
              <RemovedMemory key={`gone-${x.id}`} x={x} path={path} onBack={(v) => (set(v), setRemoved(null))} />
            ) : (
              <OneMemory
                key={x.id} x={x} path={path} featured={m.featured} onSaved={set}
                onRemoved={(v) => {
                  setRemoved({ x, at: list.findIndex((y) => y.id === x.id) });
                  set(v);
                }}
              />
            ),
          )}
        </ul>
      )}
      {words && !shown.length && <p role="status" className="mt-6 text-xl">None of her memories has those words. Maybe it&apos;s one to add.</p>}
      {m.twilio && <FromCalls m={m} set={set} />}
    </Panel>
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
