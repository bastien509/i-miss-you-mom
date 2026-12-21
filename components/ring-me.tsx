"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { about, api, say, when, type Memorial, type Planned } from "@/lib/api";

const soon = () => {
  const d = new Date(Date.now() + 3_600_000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** "Mom calls you": check the phone with a code, then choose now or a time. */
export function RingMe({ m, onChecked }: { m: Memorial; onChecked?: () => void }) {
  const [step, setStep] = useState<"phone" | "code" | "choose">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pass, setPass] = useState("");
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [at, setAt] = useState(soon);
  const [weekly, setWeekly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      await fn();
    } catch (e) {
      setError(say(e));
    } finally {
      setBusy(false);
    }
  };
  const send = (channel: "sms" | "call") =>
    run(async () => {
      await api(about(m, "phone/code"), { body: { phone, channel } });
      setStep("code");
      setNote(channel === "call" ? "We're calling you with the code." : "We sent you a code by text message.");
    });
  const check = () =>
    run(async () => {
      const r = await api<{ pass: string; planned: Planned | null }>(about(m, "phone/check"), { body: { phone, code } });
      setPass(r.pass);
      setPlanned(r.planned);
      setStep("choose");
      onChecked?.();
    });
  const ring = (body: object, done: string) =>
    run(async () => {
      const r = await api<{ planned?: Planned; stopped?: boolean }>(about(m, "ring"), { body: { pass, ...body } });
      if (r.planned) setPlanned(r.planned);
      if ("stop" in body) setPlanned(null);
      setNote(done);
    });

  return (
    <div className="max-w-xl">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
          {step === "phone" && (
            <form onSubmit={(e) => (e.preventDefault(), void send("sms"))} className="grid gap-4">
              <Label htmlFor="ring-phone" className="text-lg font-semibold">Your phone number</Label>
              <Input id="ring-phone" type="tel" autoComplete="tel" required placeholder="+1 914 555 0123" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <div className="flex flex-wrap gap-3">
                <Button size="mid" type="submit" disabled={busy || !m.ready}>{busy ? "Sending…" : "Text me a code"}</Button>
                <Button size="mid" variant="line" type="button" disabled={busy || !m.ready || !phone} onClick={() => void send("call")}>Call me with the code</Button>
              </div>
              {!m.ready && <p className="text-muted-foreground">This opens as soon as her line does.</p>}
            </form>
          )}
          {step === "code" && (
            <form onSubmit={(e) => (e.preventDefault(), void check())} className="grid gap-4">
              <Label htmlFor="ring-code" className="text-lg font-semibold">The code we sent to {phone}</Label>
              <Input id="ring-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="max-w-52 text-2xl tracking-[0.2em]" />
              <div className="flex flex-wrap gap-3">
                <Button size="mid" type="submit" disabled={busy || code.length < 4}>{busy ? "Checking…" : "Check the code"}</Button>
                <Button size="mid" variant="line" type="button" onClick={() => (setStep("phone"), setCode(""), setNote(""))}>Change the number</Button>
              </div>
            </form>
          )}
          {step === "choose" && (
            <div className="grid gap-6">
              {planned && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4">
                  <p className="font-medium">{planned.weekly ? "Every week from " : ""}{when(planned.at)}</p>
                  <Button size="mid" variant="line" disabled={busy} onClick={() => void ring({ stop: true }, "That call is cancelled.")}>Cancel it</Button>
                </div>
              )}
              <Button size="big" variant="call" className="justify-self-start" disabled={busy} onClick={() => void ring({}, "Your phone will ring in a few seconds.")}>Call me now</Button>
              <form className="grid gap-4 border-t border-border pt-6" onSubmit={(e) => (e.preventDefault(), void ring({ at: new Date(at).getTime(), weekly }, "It's set. She'll call you then."))}>
                <Label htmlFor="ring-at" className="text-lg font-semibold">Or choose a day and time</Label>
                <Input id="ring-at" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} className="max-w-72" />
                <label className="flex items-center gap-3"><Switch checked={weekly} onCheckedChange={setWeekly} /> Every week at this time</label>
                <Button size="mid" variant="line" type="submit" className="justify-self-start" disabled={busy}>Set the call</Button>
              </form>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <p aria-live="polite" className="mt-4 min-h-7 font-medium">{error ? <span className="text-destructive">{error}</span> : note}</p>
    </div>
  );
}
