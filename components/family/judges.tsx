"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type FamilyMemorial } from "@/lib/api";
import { Panel, useAction, type Props } from "./shared";

export function Judges({ m, set }: Props) {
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
    <Panel id="judges" title="For the judges" intro={<p>A private link where she speaks to a judge as she would to you, with the memories you allow. It can&apos;t change your page, and it doesn&apos;t show your phone number or the name she called you.</p>}>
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
    </Panel>
  );
}
