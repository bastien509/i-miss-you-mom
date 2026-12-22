"use client";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api, type FamilyMemorial } from "@/lib/api";
import { Confirm } from "./confirm";
import { useAction, type Props } from "./shared";

interface Person {
  phone: string;
  profile: string | null;
  items: { id: string; content: string; occurredAt: string }[];
}
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" });
const ending = (phone: string) => `Your phone ending in ${phone.slice(-4)}`;

/** What she remembers from calls, kept in the family's own Twilio account. */
export function FromCalls({ m, set }: Props) {
  const a = useAction();
  const [loaded, setLoaded] = useState<Person[] | null>(null);
  const on = m.remember.on && m.remember.ready;
  const people = on ? loaded : null;
  const load = useCallback(() => {
    if (on) void api<{ people: Person[] }>(`/m/${m.id}/remember`).then((r) => setLoaded(r.people), () => setLoaded([]));
  }, [m.id, on]);
  useEffect(load, [load]);

  const turn = (value: boolean) =>
    a.run(async () => {
      set(await api<FamilyMemorial>(`/m/${m.id}/remember`, { body: { on: value } }));
      return value ? "On. From your next call, she remembers your news." : "Off. She won't keep anything new. What she already knows stays until you delete it.";
    });
  const forget = (p: Person, id: string) =>
    a.run(async () => {
      await api(`/m/${m.id}/remember/${p.profile}/${id}`, { method: "DELETE" });
      load();
      return "Forgotten.";
    });
  const count = people?.reduce((n, p) => n + p.items.length, 0) ?? 0;
  return (
    <section aria-labelledby="from-calls" className="mt-16 border-t-2 border-foreground pt-10">
      <h2 id="from-calls" className="text-3xl font-bold tracking-tight">From your calls</h2>
      <p className="mt-4 max-w-2xl text-lg">
        She can remember the news you tell her on the phone, like a new job or a trip, and ask how it went next time.
      </p>
      <ul className="mt-4 grid max-w-2xl list-disc gap-1 pl-6 text-muted-foreground">
        <li>After the call, Twilio&apos;s AI picks only everyday news from what you said. Her own words are never sent.</li>
        <li>Our code then removes anything about health, money, faith, politics, addresses or other people&apos;s private lives.</li>
        <li>Nothing at all is kept from a call where you needed help, or asked her to forget something.</li>
        <li>Then the call&apos;s words are deleted from Twilio. Only the news stays, in your own Twilio account, until you delete it here.</li>
        {m.featured && <li>Judges&apos; calls are remembered too, so they can try it, and forgotten after 7 days.</li>}
      </ul>
      <label className="mt-6 flex w-fit items-center gap-4 text-xl font-semibold">
        <Switch checked={m.remember.on} disabled={a.busy} onCheckedChange={(v) => void turn(v)} />
        Let her remember our calls
      </label>
      <div className="mt-2">{a.line}</div>
      {on && people && (
        <div className="mt-6 grid gap-8">
          {people.map((p) => (
            <div key={p.phone}>
              <h3 className="text-xl font-semibold">{ending(p.phone)}</h3>
              {p.items.length ? (
                <ul className="mt-2">
                  {p.items.map((x) => (
                    <li key={x.id} className="grid grid-cols-[1fr_auto] items-center gap-4 border-t-2 border-border py-4">
                      <div>
                        <p className="text-xl">{x.content}</p>
                        <p className="mt-1 text-base text-muted-foreground">Told on {day(x.occurredAt)}</p>
                      </div>
                      <Button variant="ghost" size="icon-lg" className="size-11 rounded-full" disabled={a.busy} aria-label={`Forget: ${x.content.slice(0, 60)}`} onClick={() => void forget(p, x.id)}>
                        <Trash2 className="size-5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-muted-foreground">Nothing yet. Call her and tell her your news.</p>
              )}
            </div>
          ))}
          {count > 0 && (
            <div>
              <Confirm
                ask="Forget everything from calls" title="Forget everything from calls?" yes="Forget everything" no="Keep it"
                onYes={() => a.run(async () => (set(await api<FamilyMemorial>(`/m/${m.id}/remember`, { method: "DELETE" })), "Everything from calls is deleted, in Twilio too."))}
              >
                Every fact she kept from calls is deleted from your Twilio account, and remembering is turned off. The memories you wrote on this page stay.
              </Confirm>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
