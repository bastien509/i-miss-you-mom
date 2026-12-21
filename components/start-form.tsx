"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, say } from "@/lib/api";

export const FIELDS = [
  { id: "calledHer", label: "What did you call her?", hint: "Mom, Mama, Mommy…", max: 30, required: true },
  { id: "calledYou", label: "What did she call you?", hint: "Your name, or the name only she used", max: 30, required: false },
  { id: "herName", label: "Her first name", hint: "", max: 60, required: false },
  { id: "goodbye", label: "How did she say goodbye?", hint: "The words she used when you hung up", max: 160, required: false },
] as const;

export function StartForm() {
  const router = useRouter();
  const [v, setV] = useState<Record<string, string>>({});
  const [rights, setRights] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rights || !adult) return setError("Please confirm both statements to continue.");
    setBusy(true);
    setError("");
    try {
      const r = await api<{ id: string; key: string }>("/memorials", { body: { ...v, rights, adult } });
      router.push(`/m/${r.id}#${r.key}`);
    } catch (e) {
      setError(say(e));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid max-w-2xl gap-7">
      {FIELDS.map((f) => (
        <div key={f.id} className="grid gap-2">
          <Label htmlFor={f.id} className="text-xl font-semibold">{f.label}{!f.required && <span className="text-base font-normal text-muted-foreground">Optional</span>}</Label>
          <Input id={f.id} required={f.required} maxLength={f.max} placeholder={f.hint} value={v[f.id] ?? ""} onChange={(e) => setV({ ...v, [f.id]: e.target.value })} />
        </div>
      ))}
      <fieldset className="grid gap-4 border-t-2 border-border pt-7">
        <legend className="sr-only">Two promises</legend>
        <label className="flex gap-4"><Checkbox aria-label="She was my mother, or I speak for her family, and I have the right to use her voice and photos" className="mt-0.5" checked={rights} onCheckedChange={(x) => setRights(x === true)} /><span>She was my mother, or I speak for her family. I have the right to use her voice and her photos, and her family would agree with this.</span></label>
        <label className="flex gap-4"><Checkbox aria-label="I am 18 or older and I understand this is an AI copy" className="mt-0.5" checked={adult} onCheckedChange={(x) => setAdult(x === true)} /><span>I am 18 or older. I understand that this is an AI copy of her voice, and not her.</span></label>
      </fieldset>
      <div>
        <Button size="big" type="submit" disabled={busy}>{busy ? "Making her page…" : "Make her page"}</Button>
        <p role="alert" className="mt-4 min-h-7 font-medium text-destructive">{error}</p>
      </div>
    </form>
  );
}
