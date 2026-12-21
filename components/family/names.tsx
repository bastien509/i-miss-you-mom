"use client";
import { useState } from "react";
import { FIELDS } from "@/components/start-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type FamilyMemorial } from "@/lib/api";
import { Panel, useAction, type Props } from "./shared";

export function Names({ m, set }: Props) {
  const a = useAction();
  const [v, setV] = useState({ calledHer: m.calledHer, calledYou: m.calledYou, herName: m.herName, goodbye: m.goodbye });
  const save = () =>
    a.run(async () => {
      set(await api<FamilyMemorial>(`/m/${m.id}`, { method: "PATCH", body: v }));
      return "Saved.";
    });
  return (
    <Panel id="names" title="Names and goodbye">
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
    </Panel>
  );
}
