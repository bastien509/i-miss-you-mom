"use client";
import { Trash2 } from "lucide-react";
import { useCallback } from "react";
import { RingMe } from "@/components/ring-me";
import { Button } from "@/components/ui/button";
import { api, pretty, type FamilyMemorial } from "@/lib/api";
import { Panel, useAction, type Props } from "./shared";

export function Phones({ m, set }: Props) {
  const a = useAction();
  const reload = useCallback(() => void api<FamilyMemorial>(`/m/${m.id}`).then(set).catch(() => {}), [m.id, set]);
  const remove = (p: string) => a.run(async () => set(await api<FamilyMemorial>(`/m/${m.id}`, { method: "PATCH", body: { phones: m.phones.filter((x) => x !== p) } })));
  return (
    <Panel id="phones" title="Who can call her" intro={<p>{m.featured ? "From these phones she knows you are her child. Judges use their link or their code. Everyone else is turned away kindly." : "Her line answers only the phones you add here. Everyone else is turned away kindly."}</p>}>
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
    </Panel>
  );
}
