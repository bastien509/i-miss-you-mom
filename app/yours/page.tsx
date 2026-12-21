import type { Metadata } from "next";
import Link from "next/link";
import { StartForm } from "@/components/start-form";
import { Footer } from "@/components/site-bits";

export const metadata: Metadata = { title: "Make it yours", description: "Make a private page and a phone line with your own mother's voice." };

export default function Yours() {
  return (
    <>
      <header className="flex justify-between px-5 py-5 font-semibold md:px-12 md:py-7"><Link href="/" className="underline-offset-4 hover:underline">I miss you Mom</Link></header>
      <main id="main" className="grid gap-x-12 gap-y-10 px-5 pt-10 pb-24 md:px-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:pt-20">
        <div>
          <h1 className="text-5xl leading-[0.95] font-bold tracking-[-0.04em] md:text-7xl">Tell us about her</h1>
          <p className="mt-6 max-w-md text-xl text-muted-foreground">Take your time. You can change all of this later, and stop whenever you want. Your page is private from the first minute.</p>
          <p className="mt-6 max-w-md">You will need photos of her, a recording of her voice, and a <a className="font-semibold underline underline-offset-4" href="https://www.twilio.com/try-twilio" rel="noreferrer" target="_blank">Twilio account</a> with a phone number. You can add them one at a time.</p>
        </div>
        <StartForm />
      </main>
      <Footer />
    </>
  );
}
