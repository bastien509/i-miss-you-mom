"use client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, type FamilyMemorial } from "@/lib/api";
import { FilePick, Panel, useAction, type Props } from "./shared";

export function Photos({ m, set }: Props) {
  const a = useAction();
  const add = (files: File[]) =>
    a.run(async () => {
      const room = 10 - m.photos.length;
      for (const f of files.slice(0, room)) set(await api<FamilyMemorial>(`/m/${m.id}/photos`, { file: f }));
      if (files.length > room) return "Ten photos is the most this page can hold, so the rest were left out.";
    });
  const remove = (id: string) => a.run(async () => set(await api<FamilyMemorial>(`/m/${m.id}/photos/${id}`, { method: "DELETE" })));
  return (
    <Panel id="photos" title="Her photos" intro={<p>Up to ten. Hidden details, such as where a photo was taken, are removed.</p>}>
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
    </Panel>
  );
}
