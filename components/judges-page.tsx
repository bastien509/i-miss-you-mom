"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CallPanel } from "@/components/call-panel";
import { Portrait } from "@/components/portrait";
import { RingMe } from "@/components/ring-me";
import { Footer, Row, Section } from "@/components/site-bits";
import { Button } from "@/components/ui/button";
import { api, say, type Memorial } from "@/lib/api";
import { useCall } from "@/lib/use-call";

/** A private invitation: judges call her as her child would, with the real memories the family chose. */
export function JudgesPage({ id }: { id: string }) {
  const [m, setM] = useState<Memorial>();
  const [error, setError] = useState("");
  const started = useRef(false);
  const call = useCall(id, "judge");

  useEffect(() => {
    const load = async () => {
      try {
        const key = location.hash.slice(1);
        if (key) {
          await api(`/m/${id}/judges/open`, { body: { key } });
          history.replaceState(null, "", `/judges/${id}`);
        }
        setM(await api<Memorial>(`/m/${id}?as=judge`));
        setError("");
      } catch (e) {
        setError(say(e));
      }
    };
    if (!started.current) {
      started.current = true;
      void load();
    }
    // A link pasted into a tab that already shows this page changes only what follows the #, so nothing reloads.
    const pasted = () => location.hash.length > 21 && void load();
    addEventListener("hashchange", pasted);
    return () => removeEventListener("hashchange", pasted);
  }, [id]);

  if (error)
    return (
      <main id="main" className="min-h-svh px-5 pt-28 md:px-12">
        <h1 className="text-5xl font-bold tracking-[-0.04em]">We can&apos;t open this page</h1>
        <p className="mt-5 max-w-xl text-xl">{error}</p>
        <Button size="mid" variant="line" className="mt-8" nativeButton={false} render={<Link href="/" />}>Go to the public page</Button>
      </main>
    );
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-10 flex justify-between px-5 py-5 font-semibold text-white md:px-12 md:py-7 lg:text-foreground">
        <Link href="/" className="underline-offset-4 hover:underline">I miss you Mom</Link>
        <span className="text-white">For the judges</span>
      </header>
      <main id="main">
        <section className="grid min-h-svh grid-rows-[46svh_auto] lg:grid-cols-[minmax(0,1fr)_46vw] lg:grid-rows-1">
          <div className="lg:order-2"><Portrait /></div>
          <div className="flex flex-col justify-end px-5 pt-10 pb-10 md:px-12 lg:pt-28 lg:pb-12">
            <h1 className="text-[clamp(3rem,6.4vw,6.5rem)] leading-[0.92] font-bold tracking-[-0.05em]">For this call, she is your mother</h1>
            <p className="mt-7 mb-8 max-w-[30em] text-xl text-muted-foreground">She will speak to you as she spoke to her own child, with real memories. Say hello, and tell her about your day.</p>
            <CallPanel m={m} call={call} />
            <p className="mt-6 max-w-lg text-base text-muted-foreground">Her voice is an AI copy, made from her own recording with her family&apos;s agreement. Thank you for being gentle with it.</p>
          </div>
        </section>

        {m && m.memories.length > 0 && (
          <Section title="What she remembers" intro="Her child wrote these down. Ask her about any of them. Please keep them to yourself.">
            <ul>
              {m.memories.map((x) => (
                <li key={x.id} className="border-t-2 border-border py-6 text-2xl leading-snug font-medium">{x.text}</li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="Worth trying">
          <ol>
            <Row title="Talk over her">She stops in the middle of a word and listens. Cough, and she picks up where she was.</Row>
            <Row title="Ask about something not on the list">She won&apos;t make up a memory. She&apos;ll say she doesn&apos;t remember, and ask you to tell her.</Row>
            <Row title="Go quiet">She gives you time, the way you&apos;d want on a call like this.</Row>
            <Row title="Ask if she is real">She tells the truth, gently.</Row>
            <Row title="Say goodbye">She lets you go. She never asks you to stay.</Row>
          </ol>
        </Section>

        {m && (
          <Section id="phone" title="Let her call you" intro="Type the code Twilio sends you, and she can ring you. After that she knows your phone, with no code to type. Phones in the US and Canada only.">
            <RingMe m={m} />
          </Section>
        )}

        <Section title="Make one yourself" intro="Families can do this for their own mother, on their own Twilio account.">
          <Button size="big" nativeButton={false} render={<Link href="/yours" />}>See how it works</Button>
        </Section>
      </main>
      <Footer />
    </>
  );
}
