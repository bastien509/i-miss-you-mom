"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, pretty, type FamilyMemorial } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Panel, useAction, type Props } from "./shared";

interface Choice {
  number: string;
  name: string;
  inUse: boolean;
  taken: boolean;
}

export function HerNumber({ m, set }: Props) {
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
      <Panel id="number" title="Her number" intro={<p>Calls run on your own Twilio account, at Twilio&apos;s prices.</p>}>
        <p className="text-4xl font-bold tracking-tight tabular-nums md:text-5xl">{pretty(m.twilio.number)}</p>
        <Button size="mid" variant="line" className="mt-6 h-auto min-h-11 py-2 whitespace-normal" disabled={a.busy} onClick={() => void disconnect()}>{a.busy ? "Disconnecting…" : "Disconnect, and give the number back"}</Button>
        {a.line}
      </Panel>
    );
  return (
    <Panel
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
    </Panel>
  );
}
